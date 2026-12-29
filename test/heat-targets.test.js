// The least heating and cooling of a flowsheet (proposal 0031, steps A1 and A2; src/flowsheet/heat-targets.js): two open worked examples, an independent
// calculation (validation/python/reference_heat_targets.py -> validation/fixtures/heat-targets.json), limiting cases, the energy balance, and flowsheets with
// every kind of heated block. Methods (docs/METHOD_SELECTION.md): hydrocarbons with Peng-Robinson; ethanol + water near 1 atm with NRTL and an ideal-gas vapour.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runFlowsheet, system, stream, solveFlowsheet, utilityTargets, problemTable, heatTargetsText } from "../src/index.js";
import { run } from "../src/api/dispatcher.js";
import { resultSummary } from "../src/api/mcp.js";
import { flowsheetUtilities } from "../src/cost/utilities.js";

const read = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url)));
const ref = read("validation/fixtures/heat-targets.json"), K = 273.15;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const straight = (kind, CP_kW_K, Ts, Tt) => ({ kind, CP_kW_K, T_supply_K: Ts + K, T_target_K: Tt + K });
const code = (c, m) => e => e.code === c && (m == null || m.test(e.message));
/** What holds for every answer: the net heat is that of the plant, and all heat above the target is misplaced heat. */
function balances(t, scale = t.current.hot_kW + t.current.cold_kW) {
  near(t.hot_utility_kW - t.cold_utility_kW, t.current.hot_kW - t.current.cold_kW, 1e-9 * scale, "net heat");
  const wrong = t.blocks.reduce((a, b) => a + (b.duty_kW > 0 ? b.below_pinch_kW : b.above_pinch_kW), 0) + t.matches.reduce((a, m) => a + m.cross_pinch_kW, 0);
  near(wrong, t.current.excess_hot_kW, 3e-6 * scale, "misplaced heat");
  for (const s of t.streams.filter(q => q.included)) near(s.segments.reduce((a, g) => a + g.duty_kW, 0), s.duty_kW, 1e-9 * s.duty_kW, `${s.id}: its pieces add up`);
  near(t.composite.hot.at(-1)?.[0] ?? 0, t.streams.filter(s => s.included && s.kind === "hot").reduce((a, s) => a + s.duty_kW, 0), 1e-9 * scale, "hot curve");
}

test("worked example, Northwestern wiki: 2900 kW and 600 kW, shifted pinch 90 °C at 20 K", () => {
  const t = problemTable([straight("hot", 40, 180, 40), straight("hot", 30, 150, 60), straight("cold", 60, 30, 180), straight("cold", 20, 80, 160)], { dTmin_K: 20 });
  near(t.hot_utility_kW, 2900, 1e-9, "heating"); near(t.cold_utility_kW, 600, 1e-9, "cooling");
  near(t.pinch.T_shifted_K - K, 90, 1e-9, "pinch"); near(t.pinch.T_hot_K - K, 100, 1e-9, "hot"); near(t.pinch.T_cold_K - K, 80, 1e-9, "cold");
  near(ref.northwestern.hot, 2900, 1e-9, "reference");
  // the curves touch at the pinch: one heat, 20 K apart
  const at = (c, T) => { const i = c.findIndex(p => p[1] >= T), [a, b] = [c[i - 1], c[i]]; return a[0] + (b[0] - a[0]) * (T - a[1]) / (b[1] - a[1]); };
  near(at(t.composite.hot, t.pinch.T_hot_K), at(t.composite.cold, t.pinch.T_cold_K), 1e-9, "the curves touch");
  assert.equal(t.grand[0][0], t.hot_utility_kW); assert.equal(t.grand.at(-1)[0], t.cold_utility_kW); assert.equal(Math.min(...t.grand.map(p => p[0])), 0);
});

test("worked example, Linnhoff et al. as printed by Westphalen and Wolf Maciel (1999), Table 1: 20 and 60 MJ/h, 85 °C at 10 K, the default", () => {
  const t = problemTable([straight("cold", 2000, 20, 135), straight("hot", 3000, 170, 60), straight("cold", 4000, 80, 140), straight("hot", 1500, 150, 30)]);
  assert.equal(t.dTmin_K, 10);
  near(t.hot_utility_kW, 20000, 1e-8, "heating"); near(t.cold_utility_kW, 60000, 1e-8, "cooling"); near(t.pinch.T_shifted_K - K, 85, 1e-9, "pinch");
});

test("sixty random sets of streams, with loads at one temperature, against the independent calculation", () => {
  let pinched = 0, plain = 0;
  for (const [i, c] of ref.random.entries()) {
    const t = problemTable(c.streams, { dTmin_K: c.dTmin_K }), scale = c.streams.reduce((a, s) => a + s.duty_kW, 0);
    near(t.hot_utility_kW, c.targets.hot, 1e-9 * scale, `case ${i}, heating`); near(t.cold_utility_kW, c.targets.cold, 1e-9 * scale, `case ${i}, cooling`);
    if (c.targets.pinch_shifted != null) { near(t.pinch.T_shifted_K, c.targets.pinch_shifted, 1e-9, `case ${i}, pinch`); pinched++; } else plain++;
  }
  assert.ok(pinched > 10 && plain > 5, `${pinched} with a pinch, ${plain} without`);
});

test("limiting cases: one stream, two that just meet, a smaller difference, a pinch at a boiling substance", () => {
  const h = { kind: "hot", T_supply_K: 400, T_target_K: 350, duty_kW: 100 }, c = { kind: "cold", T_supply_K: 340, T_target_K: 390, duty_kW: 100 };
  const only = problemTable([h]);
  assert.deepEqual([only.hot_utility_kW, only.cold_utility_kW, only.pinch, only.threshold], [0, 100, null, "cooling only"]);
  assert.equal(problemTable([c]).threshold, "heating only");
  const meet = problemTable([h, c], { dTmin_K: 10 });
  near(meet.hot_utility_kW, 0, 1e-10, "just met"); near(meet.cold_utility_kW, 0, 1e-10, "just met");
  // loads at one temperature: 100 kW of condensing at 360 K heat 150 kW of boiling at 350 K when 10 K are enough, and none of it at 10.001 K
  const boil = [{ kind: "hot", T_supply_K: 360, T_target_K: 360, duty_kW: 100 }, { kind: "cold", T_supply_K: 350, T_target_K: 350, duty_kW: 150 }];
  assert.deepEqual([10, 10.001].map(dTmin_K => problemTable(boil, { dTmin_K }).hot_utility_kW), [50, 150]);
  // a smaller difference never needs more, and the net heat stays
  const set = [straight("hot", 3, 170, 60), straight("hot", 1.5, 150, 30), straight("cold", 2, 20, 135), straight("cold", 4, 80, 140)];
  let last = Infinity;
  for (const dTmin_K of [40, 20, 10, 5, 1, 0]) { const t = problemTable(set, { dTmin_K }); assert.ok(t.hot_utility_kW <= last + 1e-12); last = t.hot_utility_kW; near(t.hot_utility_kW - t.cold_utility_kW, -40, 1e-9, "net"); }
});

const HC = ["hydrogen", "methane", "ethane", "propane", "isobutane", "butane"];
/** Heaters and coolers in a row of their own: [{ id, flow, P, T1, T2 }]. */
const lines = (components, thermo, rows) => ({ components, thermo, blocks: rows.flatMap(r => [{ id: `F-${r.id}`, type: "feed", spec: { flow_kmol_h: r.flow, T_K: r.T1, P_kPa: r.P } }, { id: r.id, type: "heater", spec: { T_K: r.T2, ...(r.dP ? { dP_kPa: r.dP } : {}) } }, { id: `P-${r.id}`, type: "product" }]),
  streams: rows.flatMap(r => [{ id: `${r.id}-in`, from: `F-${r.id}.out`, to: `${r.id}.in` }, { id: `${r.id}-out`, from: `${r.id}.out`, to: `P-${r.id}.in` }]) });

test("Westphalen and Wolf Maciel, Table 2: real hydrocarbon mixtures, against an independent Peng-Robinson; the article's numbers stand beside it", () => {
  const rows = ref.table2.streams.map((s, i) => ({ id: `E${i + 1}`, P: s.P_kPa, T1: s.Ts_C + K, T2: s.Tt_C + K, flow: Object.fromEntries(HC.map((c, k) => [c, s.z[k] * s.F_kmol_h])) }));
  const t = utilityTargets(runFlowsheet(lines(HC, { model: "PR" }, rows))), kJ_h = v => v * 3600, r = ref.table2;
  ref.table2.streams.forEach((s, i) => near(kJ_h(t.streams[i].duty_kW) / s.duty_kJ_h, 1, 0.01, `duty of stream ${i + 1}`));
  // the target is a small difference of large duties (980 000 kJ/h in all): compared on that scale, 0.2 %
  near(kJ_h(t.hot_utility_kW), r.reference_kJ_h.hot, 2000, "heating"); near(kJ_h(t.cold_utility_kW), r.reference_kJ_h.cold, 2000, "cooling");
  near(kJ_h(t.hot_utility_kW), r.printed_kJ_h.hot, 2000, "the article's heating"); near(kJ_h(t.cold_utility_kW), r.printed_kJ_h.cold, 2000, "the article's cooling");
  near(t.pinch.T_shifted_K - K, 85, 0.1, "pinch: \"remained at the same temperature\"");
  balances(t);
});

test("a pure substance boils at one temperature: n-butane against CoolProp; and a finer curve changes nothing", () => {
  const doc = lines(["butane"], { model: "PR" }, [{ id: "E1", flow: { butane: 100 }, P: 500, T1: 290, T2: 340 }, { id: "E2", flow: { butane: 60 }, P: 1000, T1: 400, T2: 330 }]);
  const r = runFlowsheet(doc), t = utilityTargets(r), fine = utilityTargets(r, { curve_K: 0.005 });
  t.streams.forEach((s, i) => near(s.duty_kW / ref.butane.duties_kW[i], 1, 0.01, s.id));
  near(t.hot_utility_kW, ref.butane.targets.hot, 0.01 * ref.butane.duties_kW[0], "heating"); assert.equal(t.cold_utility_kW, 0);
  near(t.hot_utility_kW, fine.hot_utility_kW, 1e-3 * t.streams[0].duty_kW, "finer curve");
  const flat = t.streams[0].segments.filter(g => Math.abs(g.T_to_K - g.T_from_K) < 0.05).reduce((a, g) => a + g.duty_kW, 0);
  assert.ok(flat > 0.5 * t.streams[0].duty_kW, "most of the heat is taken at the boiling point");
});

test("a pressure drop: the curve ends at the solved outlet", () => {
  const t = utilityTargets(runFlowsheet(lines(["ethanol", "water"], { model: "NRTL", vapour: "ideal" }, [{ id: "E1", flow: { ethanol: 40, water: 60 }, P: 151, dP: 50, T1: 300, T2: 380 }])));
  near(t.streams[0].T_target_K, 380, 0.01, "outlet"); balances(t);
});

const project = read("examples/heat-targets-benzene-toluene.chepta.json");
test("a column with a feed heater and two product coolers: what it uses, what would be enough, what stands on the wrong side", () => {
  const r = runFlowsheet(project), t = utilityTargets(r), st = r.blocks.T1.state;
  balances(t); assert.deepEqual(t.warnings, []);
  near(t.current.hot_kW, r.blocks.E1.duty_kW + st.reboiler_kW, 1e-9, "heating now"); near(t.current.cold_kW, st.condenser_kW - r.blocks.E2.duty_kW - r.blocks.E3.duty_kW, 1e-9, "cooling now");
  assert.ok(t.current.excess_hot_kW > 500 && t.pinch);
  const c = t.streams.find(s => s.id === "T1:condenser"), b = t.streams.find(s => s.id === "T1:reboiler");
  near(c.T_supply_K, r.blocks.T1.profile[1].T_K, 0.05, "vapour of stage 2"); near(c.T_target_K, st.T_distillate_K, 0.05, "condensed"); near(b.T_supply_K, r.blocks.T1.profile.at(-2).T_K, 0.05, "liquid of the last tray"); near(b.T_target_K, st.T_bottoms_K, 0.05, "bottoms");
  assert.match(t.blocks.find(x => x.id === "E1").note, /heats below the pinch/); assert.match(t.blocks.find(x => x.id === "E3").note, /cools above the pinch/); assert.equal(t.blocks.find(x => x.id === "T1-reboiler").note, null);
  assert.match(heatTargetsText(t), /^This plant uses 3144 kW of heating; 2599 kW would be enough\./);
});

test("the target can be reached: feed heated by the hot bottoms, as the pinch says, uses that much less", () => {
  const fs = structuredClone(project.flowsheet), t0 = utilityTargets(runFlowsheet(fs));
  // the bottoms heat the feed first, with an approach of 10 K; what is left stays with E1 and E3
  fs.blocks.push({ id: "X1", type: "hx", spec: { dTmin_K: 10 } });
  fs.streams = fs.streams.filter(s => !["S1", "S4"].includes(s.id)).concat([{ id: "S1", from: "F1.out", to: "X1.cold" }, { id: "S1b", from: "X1.cold", to: "E1.in" }, { id: "S4", from: "T1.bottoms", to: "X1.hot" }, { id: "S4b", from: "X1.hot", to: "E3.in" }]);
  Object.assign(fs.streams.find(s => s.id === "S2"), { tear: true, guess: { flow_kmol_h: { benzene: 100, toluene: 100 }, T_K: 371, P_kPa: 120 } });
  const r = runFlowsheet(fs), t = utilityTargets(r), saved = t0.current.hot_kW - t.current.hot_kW;
  balances(t); assert.equal(t.matches.length, 1); near(t.matches[0].duty_kW, r.blocks.X1.state.duty_kW, 1e-9, "duty"); near(t.matches[0].dT_min_K, 10, 0.01, "approach");
  near(saved, t.matches[0].duty_kW, 0.5, "every kW exchanged is a kW less of steam");
  // the target belongs to the process, not to its exchangers
  near(t.hot_utility_kW, t0.hot_utility_kW, 0.5, "target"); assert.ok(t.current.hot_kW > t.hot_utility_kW);
  // asked for more room than X1 has, the plant is better than its target, and the answer says why
  const wide = utilityTargets(r, { dTmin_K: 60 }); balances(wide); assert.match(wide.notes.join(" "), /X1 works with 10 K/);
});

test("the duties are those of the cost engine, by the same names", () => {
  for (const p of [project, ...["tpa-recrystallization", "evaporator-citric-acid", "extraction-acetic-acid", "crystallizer-succinic-acid", "flowsheet-recycle", "design-spec-ethyl-acetate"].map(f => read(`examples/${f}.chepta.json`))]) {
    const r = runFlowsheet(p), t = utilityTargets(r), u = flowsheetUtilities(p, r); balances(t);
    assert.deepEqual(t.blocks.map(b => [b.id, Math.abs(b.duty_kW)]).sort(), [...u.uses, ...u.undecided].map(x => [x.id, Math.abs(x.duty_kW)]).sort());
  }
});

test("a reboiler that would have to cool is named by the cost engine, and counted as cooling by the targets", () => {
  const r = JSON.parse(JSON.stringify(runFlowsheet(project))), st = r.blocks.T1.state; st.reboiler_kW = -50;
  const u = flowsheetUtilities(project, r).undecided.find(x => x.id === "T1-reboiler"); assert.equal(u.duty_kW, -50); assert.match(u.reason, /would have to cool/);
  const b = utilityTargets(r, { project }).blocks.find(x => x.id === "T1-reboiler"); assert.equal(b.duty_kW, -50);
});

test("other columns: the shortcut, a partial condenser, a pumparound and a heated stage, and a column with its own method", () => {
  const T1 = project.flowsheet.blocks.find(b => b.id === "T1").spec;
  const specs = { shortcut: { mode: "shortcut", light_key: "benzene", heavy_key: "toluene", recovery_light_key_in_distillate: 0.99, recovery_heavy_key_in_bottoms: 0.99, reflux_over_minimum: 1.3, condenser: "total", P_kPa: 120 },
    partial: { ...T1, condenser: "partial" }, pumparound: { ...T1, pumparounds: [{ from_stage: 5, to_stage: 3, flow_kmol_h: 50, return_T_K: 340 }] }, own: { ...T1, method: { model: "SRK" } } };
  for (const [name, spec] of Object.entries(specs)) {
    const fs = structuredClone(project.flowsheet); fs.blocks.find(b => b.id === "T1").spec = spec;
    const t = utilityTargets(runFlowsheet(fs)); balances(t); assert.deepEqual(t.warnings, [], name);
    if (name === "pumparound") assert.ok(t.streams.some(s => s.id === "T1:pumparound1" && s.kind === "hot" && s.T_supply_K > s.T_target_K));
  }
});

test("reactors stay out unless they are taken in; blocks can be left out; heat given to another block counts on both sides or on neither", () => {
  const fs = { components: ["ethanol", "water"], thermo: { model: "NRTL", vapour: "ideal" },
    blocks: [{ id: "F1", type: "feed", spec: { flow_kmol_h: { ethanol: 40, water: 60 }, T_K: 370, P_kPa: 101.325 } }, { id: "E1", type: "heater", spec: { T_K: 320 } }, { id: "P1", type: "product" },
      { id: "F2", type: "feed", spec: { flow_kmol_h: { water: 300 }, T_K: 290, P_kPa: 101.325 } }, { id: "E2", type: "heater", spec: {} }, { id: "E3", type: "heater", spec: { T_K: 350 } }, { id: "P2", type: "product" }],
    streams: [{ id: "S1", from: "F1.out", to: "E1.in" }, { id: "S2", from: "E1.out", to: "P1.in" }, { id: "S3", from: "F2.out", to: "E2.in" }, { id: "S4", from: "E2.out", to: "E3.in" }, { id: "S5", from: "E3.out", to: "P2.in" }],
    energyStreams: [{ id: "Q1", from: "E1", to: "E2" }] };
  const r = runFlowsheet({ ...fs, blocks: fs.blocks.map(b => (b.id === "F2" ? { ...b, spec: { ...b.spec, flow_kmol_h: { water: 1200 } } } : b)) }), t = utilityTargets(r); balances(t);
  assert.deepEqual(t.matches.map(m => [m.id, m.hot, m.cold]), [["Q1", "E1:hot", "E2:cold"]]); assert.deepEqual(t.blocks.map(b => b.id), ["E3"]);
  const less = utilityTargets(r, { exclude: ["E1"] }); assert.match(less.streams.find(s => s.id === "E2:cold").reason, /exchanges heat with E1/); assert.equal(less.matches.length, 0); balances(less);

  const methanol = { components: ["carbon-dioxide", "hydrogen", "methanol", "water"], thermo: { model: "PR" }, reactions: [{ id: "R", stoichiometry: { "carbon-dioxide": -1, hydrogen: -3, methanol: 1, water: 1 }, phase: "vapour" }],
    blocks: [{ id: "F1", type: "feed", spec: { flow_kmol_h: { "carbon-dioxide": 100, hydrogen: 300 }, T_K: 320, P_kPa: 5000 } }, { id: "E1", type: "heater", spec: { T_K: 500 } }, { id: "R1", type: "conversion-reactor", spec: { reactions: [{ reaction: "R", key: "carbon-dioxide", conversion: 0.2 }], T_K: 500 } }, { id: "P1", type: "product" }],
    streams: [{ id: "S1", from: "F1.out", to: "E1.in" }, { id: "S2", from: "E1.out", to: "R1.in" }, { id: "S3", from: "R1.out", to: "P1.in" }] };
  const m = runFlowsheet(methanol), out = utilityTargets(m), taken = utilityTargets(m, { include: ["R1"] });
  assert.ok(out.left_out.cold_kW > 0); assert.match(out.notes.join(" "), /R1 \(.*heat of reaction/); assert.equal(out.current.cold_kW, 0);
  balances(taken); near(taken.current.cold_kW, -m.blocks.R1.duty_kW, 1e-9, "R1"); assert.ok(taken.hot_utility_kW < out.hot_utility_kW, "the reactor's heat warms its feed");
});

test("wrong input is refused with a code; a saved result needs its project", () => {
  const r = runFlowsheet(project), saved = JSON.parse(JSON.stringify(r));
  assert.throws(() => utilityTargets(saved), code("BAD_INPUT", /saved or copied/));
  assert.equal(utilityTargets(saved, { project }).hot_utility_kW, utilityTargets(r).hot_utility_kW);
  assert.throws(() => utilityTargets(saved, { project: { ...project, flowsheet: { ...project.flowsheet, blocks: [...project.flowsheet.blocks, { id: "E9", type: "heater" }] } } }), code("BAD_INPUT", /E9/));
  assert.throws(() => utilityTargets(r, { dTmin_K: -1 }), code("BAD_INPUT", /dTmin_K/)); assert.throws(() => utilityTargets(r, { dTmin: 5 }), code("BAD_INPUT", /unknown option/));
  assert.throws(() => utilityTargets(r, { exclude: ["E7"] }), code("BAD_INPUT", /E7/)); assert.throws(() => utilityTargets(r, { exclude: ["E1"], include: ["E1"] }), code("BAD_INPUT", /both|exclude and in include/));
  assert.throws(() => utilityTargets(r, { exclude: ["E1", "E2", "E3", "T1"] }), e => e.code === "BAD_INPUT" && e.details.reason === "NO_STREAMS");
  assert.throws(() => utilityTargets({}), code("BAD_INPUT")); assert.throws(() => problemTable([]), e => e.details?.reason === "NO_STREAMS");
  assert.throws(() => problemTable([{ kind: "hot", T_supply_K: 300, T_target_K: 400, duty_kW: 1 }]), code("BAD_INPUT", /cool down/)); assert.throws(() => problemTable([{ kind: "warm" }]), code("BAD_INPUT"));
  // solved with a property package made by hand, as a notebook does
  const sys = system({ components: ["benzene", "toluene"], model: "PR" }); assert.equal(utilityTargets(solveFlowsheet(sys, project.flowsheet)).hot_utility_kW, utilityTargets(r).hot_utility_kW);
  assert.ok(stream(sys, { flow_kmol_h: { benzene: 1 }, T_K: 300, P_kPa: 100 }).H_kW < 0);
});

test("request, assistant and command line give the same numbers; the answer is plain data", () => {
  const t = utilityTargets(runFlowsheet(project), { dTmin_K: 15 }), r = run({ capability: "heat_targets", input: { project, dTmin_K: 15 } });
  assert.equal(r.outcome, "ok", r.error?.message); assert.deepEqual(JSON.parse(JSON.stringify(r.value)), JSON.parse(JSON.stringify(t))); assert.ok(r.checks.material_kmol_h < 1e-3); assert.ok(!Object.values(r.value).some(v => typeof v === "function"));
  assert.match(resultSummary(r), /^heat_targets: ok\. This plant uses .* would be enough/);
  assert.equal(run({ capability: "heat_targets", input: { project, exclude: ["nothing"] } }).outcome, "invalid_input");
  const cli = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL("../bin/chepta.mjs", import.meta.url)), "heat", fileURLToPath(new URL("../examples/heat-targets-benzene-toluene.chepta.json", import.meta.url)), ...a], { encoding: "utf8" });
  const text = cli("--dt-min", "15"); assert.equal(text.status, 0, text.stderr); assert.equal(text.stdout, heatTargetsText(t));
  const json = cli("--dt-min", "15", "--format", "json", "--leave-out", "E2"); assert.equal(JSON.parse(json.stdout).value.streams.find(s => s.block === "E2").reason, "left out by you");
  assert.equal(cli("--leave-out", "XX").status, 2); assert.equal(cli("--dt-min", "ten").status, 1);
});
