// A design of heat exchangers between streams (proposal 0031, step A5; src/flowsheet/heat-network.js): two printed networks, an independent calculation by slices
// (validation/python/reference_heat_network.py -> validation/fixtures/heat-network.json), the balance of every design, a real flowsheet beside its solution with the
// exchanger drawn in, wrong designs, and the request, the assistant and the command line. Methods (docs/METHOD_SELECTION.md): hydrocarbons with Peng-Robinson.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runFlowsheet, utilityTargets, evaluateNetwork, todaysNetwork, heatNetworkText, exchangerArea } from "../src/index.js";
import { run } from "../src/api/dispatcher.js";
import { resultSummary } from "../src/api/mcp.js";

const read = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url)));
const ref = read("validation/fixtures/heat-network.json"), project = read("examples/heat-targets-benzene-toluene.chepta.json"), K = 273.15;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const st = (id, kind, CP_kW_K, a, b) => ({ id, kind, CP_kW_K, T_supply_K: a + K, T_target_K: b + K });
const refused = (f, reason, text) => assert.throws(f, e => { assert.equal(e.code, "BAD_INPUT", e.stack); assert.equal(e.details.reason, reason, e.message); assert.match(e.message, text); return true; });

/** What holds for every design: heat in = heat out, each stream adds up, and all heating above the least is misplaced heat. */
function balances(d) {
  const scale = d.streams.reduce((a, s) => a + s.duty_kW, 0), net = d.streams.reduce((a, s) => a + (s.kind === "cold" ? 1 : -1) * s.duty_kW, 0), m = d.misplaced;
  near(d.remaining.hot_utility_kW - d.remaining.cold_utility_kW, net, 1e-8 * scale, "net heat");
  near(d.remaining.hot_utility_kW - d.targets.hot_utility_kW, m.across_pinch_kW + m.mixing_kW + m.heating_below_kW + m.cooling_above_kW, 1e-5 * scale, "misplaced heat");
  for (const s of d.streams) near(s.exchanged_kW + s.utility_kW + s.left_kW, s.duty_kW, 1e-8 * scale, `${s.id} adds up`);
  for (const x of d.exchangers.filter(q => q.kind === "exchanger")) for (const k of ["hot", "cold"]) {
    const b = x.bands[k]; near(b.from.T_K, x[k].T_in_K, 1e-6, "band"); near(b.to.T_K, x[k].T_out_K, 1e-6, "band");
    near(b.share * Math.abs(b.from.H_kW - b.to.H_kW), x.duty_kW, 1e-6 * scale, `${x.id}: its part of the ${k} curve is its duty`);
  }
}

const nptel = { dTmin_K: 10, streams: [st("1", "hot", 3, 200, 65), st("2", "hot", 6, 90, 30), st("3", "cold", 3.5, 30, 142), st("4", "cold", 4, 25, 130)] };
const nptelDesign = { splits: [{ id: "A", stream: "2", branches: [4 / 6, 2 / 6] }, { id: "B", stream: "3", branches: [1.5 / 3.5, 2 / 3.5] }], exchangers: [
  { id: "X2", hot: "1", cold: "4", duty_kW: 113, cold_after: "Y2" }, { id: "X1", hot: "1", cold: "3", duty_kW: 217, hot_after: "X2", cold_after: "B" }, { id: "H", cold: "4", utility: "hot", cold_after: "X2" },
  { id: "Y1", hot: "1", cold: "3", duty_kW: 75, hot_after: "X1", cold_after: "B.1" }, { id: "Y2", hot: "2", cold: "4", duty_kW: 220, hot_after: "A.1" },
  { id: "Y3", hot: "2", cold: "3", duty_kW: 100, hot_after: "A.2", cold_after: "B.2" }, { id: "C", hot: "2", utility: "cold", hot_after: "A" }] };
const matchesReference = (d, r, U = null) => { for (const u of r.units) {
  const x = d.exchangers.find(q => q.id === u.id); [x.hot.T_in_K, x.hot.T_out_K, x.cold.T_in_K, x.cold.T_out_K].forEach((T, i) => near(T, u.T[i], 1e-6, `${u.id}, temperature ${i}`));
  near(x.dT_min_K, u.dT_min_K, 1e-6, `${u.id}, closest`); near(x.cross_pinch_kW, u.cross_pinch_kW, 1e-3 * u.duty_kW, `${u.id}, across the pinch`); if (U) near(x.area_m2 / u.area_m2, 1, 1e-3, `${u.id}, area`);
} };

test("printed network with split streams, NPTEL module 5 lecture 28, Fig. 5.23: every printed duty and temperature, 87 and 40 kW, 7 units", () => {
  const d = evaluateNetwork(nptel, nptelDesign); balances(d); matchesReference(d, ref.printed.nptel);
  near(d.remaining.hot_utility_kW, 87, 1e-9, "heating"); near(d.remaining.cold_utility_kW, 40, 1e-9, "cooling"); near(d.targets.hot_utility_kW, 87, 1e-9, "least");
  const x = id => d.exchangers.find(q => q.id === id), C = T => +(T - K).toFixed(2);
  assert.deepEqual([C(x("X2").hot.T_out_K), C(x("X2").cold.T_out_K), C(x("Y2").hot.T_out_K), C(x("Y3").hot.T_out_K)], [162.33, 108.25, 35, 40]);
  near(x("C").hot.T_in_K - K, 36.66, 0.01, "printed inlet of the cooler, 36.66"); assert.deepEqual([x("H").duty_kW, x("C").duty_kW].map(v => +v.toFixed(9)), [87, 40]);
  assert.deepEqual(d.units, { count: 7, exchangers: 5, heaters: 1, coolers: 1, usual: { fewest: 5, with_least_heating: 7 } });   // printed: 7 units, "4+2-1" = 5
  assert.deepEqual(d.warnings, []); assert.deepEqual(d.uncovered, []);
});

test("printed network, Mann (1999), Example 2.1, Fig. 3.12: 1505 and 1375 kW, 7 units; what is not placed is found", () => {
  const streams = [st("H1", "hot", 20, 185, 55), st("H2", "hot", 40, 135, 75), st("C1", "cold", 30, 50, 185), st("C2", "cold", 15, 70, 142)];
  const d = evaluateNetwork({ dTmin_K: 20, streams }, { exchangers: [{ id: "E2", hot: "H1", cold: "C1", duty_kW: 1000, cold_after: "E3", U: 500 }, { id: "E1", hot: "H1", cold: "C2", duty_kW: 675, hot_after: "E2", U: 500 }, { id: "E3", hot: "H2", cold: "C1", T_hot_out_K: 86.25 + K, U: 500 }] });
  balances(d); matchesReference(d, ref.printed.mann, 500); near(d.remaining.hot_utility_kW, 1505, 1e-6, "heating"); near(d.remaining.cold_utility_kW, 1375, 1e-6, "cooling"); assert.deepEqual([d.units.count, d.units.usual.with_least_heating], [7, 7]);
  assert.deepEqual(d.uncovered.map(u => [u.stream, +u.duty_kW.toFixed(6)]), [["H1", 925], ["H2", 450], ["C1", 1100], ["C2", 405]]);
});

test("eighty random designs on curves that bend and boil, with and without a split, against the independent calculation by slices", () => {
  let crossed = 0, across = 0;
  for (const [i, c] of ref.random.entries()) {
    const bad = c.expected.units.filter(u => u.cross).map(u => u.id), network = { ...c.network, exchangers: c.network.exchangers.map(x => ({ ...x, U: 500 })) };
    if (bad.length) { crossed++; assert.throws(() => evaluateNetwork(c, network), e => e.details.reason === "TEMPERATURE_CROSS" && bad.includes(e.details.exchanger), `case ${i}`); continue; }
    const d = evaluateNetwork(c, network), scale = c.streams.flatMap(s => s.segments).reduce((a, g) => a + g.duty_kW, 0);
    balances(d); matchesReference(d, c.expected, 500); near(d.remaining.hot_utility_kW, c.expected.heating_kW, 1e-9 * scale, `case ${i}, heating`); near(d.remaining.cold_utility_kW, c.expected.cooling_kW, 1e-9 * scale, `case ${i}, cooling`);
    near(d.targets.hot_utility_kW, c.expected.targets.hot, 1e-9 * scale, `case ${i}, least`); if (d.misplaced.across_pinch_kW) across++;
    for (const x of d.exchangers) assert.equal(x.warnings.length, x.dT_min_K < c.dTmin_K - 0.05 ? 1 : 0);
  }
  assert.ok(crossed >= 3 && across >= 5, `${crossed} crossed, ${across} across the pinch`);
});

test("two real n-butane streams, one condensing and one boiling, against CoolProp: they come closest inside the exchanger", () => {
  const row = (id, F, P, T1, T2) => [[{ id: `F${id}`, type: "feed", spec: { flow_kmol_h: { butane: F }, T_K: T1, P_kPa: P } }, { id: `E${id}`, type: "heater", spec: { T_K: T2 } }, { id: `P${id}`, type: "product" }], [{ id: `S${id}a`, from: `F${id}.out`, to: `E${id}.in` }, { id: `S${id}b`, from: `E${id}.out`, to: `P${id}.in` }]];
  const rows = [row(1, 100, 500, 290, 340), row(2, 60, 1000, 400, 330)], t = utilityTargets(runFlowsheet({ components: ["butane"], thermo: { model: "PR" }, blocks: rows.flatMap(r => r[0]), streams: rows.flatMap(r => r[1]) }));
  const d = evaluateNetwork(t, { exchangers: [{ id: "X1", hot: "E2:hot", cold: "E1:cold", duty_kW: 380, U: 500 }] }), x = d.exchangers[0], r = ref.butane.units[0]; balances(d);
  [x.hot.T_in_K, x.hot.T_out_K, x.cold.T_in_K, x.cold.T_out_K].forEach((T, i) => near(T, r.T[i], 0.3, `temperature ${i}`)); near(x.dT_min_K, r.dT_min_K, 0.3, "closest"); near(x.area_m2 / r.area_m2, 1, 0.01, "area");
  // an outlet at the boiling point does not say how much boils
  refused(() => evaluateNetwork(t, { exchangers: [{ id: "X1", hot: "E2:hot", cold: "E1:cold", T_cold_out_K: x.cold.T_out_K }] }), "OUTLET", /X1: .*long stretch/);
});

test("the smallest difference lies inside: a boiling point between the ends is not missed", () => {
  const cold = { id: "C", kind: "cold", segments: [{ T_from_K: 300, T_to_K: 350, duty_kW: 50 }, { T_from_K: 350, T_to_K: 350, duty_kW: 100 }] }, hot = Tb => ({ id: "H", kind: "hot", T_supply_K: 450, T_target_K: Tb, duty_kW: 150 });
  const one = Tb => evaluateNetwork({ streams: [hot(Tb), cold] }, { exchangers: [{ id: "X1", hot: "H", cold: "C", duty_kW: 150 }] });
  const d = one(310); near(d.exchangers[0].dT_min_K, 310 + 140 / 3 - 350, 1e-9, "at the boiling point"); assert.ok(d.exchangers[0].dT_min_at.inside); near(d.exchangers[0].dT_min_at.q_kW, 100, 1e-9, "after 100 kW"); assert.match(d.warnings[0].message, /X1: only 6\.6667 K .*inside.*at most/);
  // ends 5 K apart and more, and a cross inside
  refused(() => evaluateNetwork({ streams: [{ ...hot(305), T_supply_K: 420 }, cold] }, { exchangers: [{ id: "X1", hot: "H", cold: "C", duty_kW: 150 }] }), "TEMPERATURE_CROSS", /X1: the temperatures cross inside/);
});

test("the area is that of the unit model's exchanger; U also from a service; the largest duty keeps the smallest difference", () => {
  const streams = [st("H", "hot", 2, 150, 60), st("C", "cold", 3, 20, 90)], d = evaluateNetwork({ dTmin_K: 10, streams }, { exchangers: [{ id: "X1", hot: "H", cold: "C", duty_kW: 150, U: { service: "steam-water-oil" } }] }), x = d.exchangers[0];
  const side = (a, b, CP) => ({ utility: { kind: "fluid", T_in_K: a, T_out_K: b, cp_J_kgK: CP * 1000 } }), u = exchangerArea(null, { hot: side(x.hot.T_in_K, x.hot.T_out_K, 2), cold: side(x.cold.T_in_K, x.cold.T_out_K, 3), duty_kW: 150, U: { service: "steam-water-oil" } });
  near(x.area_m2 / u.area_m2, 1, 1e-9, "area"); assert.equal(x.U_W_m2K, u.U_W_m2K);
  assert.equal(x.largest_duty_kW, 180);   // all heat of the hot stream; it can use it: 20 K are left at its cold end
  const e = evaluateNetwork({ dTmin_K: 50, streams }, { exchangers: [{ id: "X1", hot: "H", cold: "C", duty_kW: 100 }] }).exchangers[0], again = evaluateNetwork({ dTmin_K: 50, streams }, { exchangers: [{ id: "X1", hot: "H", cold: "C", duty_kW: e.largest_duty_kW }] });
  near(again.exchangers[0].dT_min_K, 50, 1e-6, "at the largest duty"); assert.deepEqual(again.warnings, []);
  // a cooler that takes the rest gives way
  assert.equal(evaluateNetwork({ dTmin_K: 10, streams }, { exchangers: [{ id: "X1", hot: "H", cold: "C", duty_kW: 100 }, { id: "K1", hot: "H", utility: "cold", hot_after: "X1" }] }).exchangers[0].largest_duty_kW, 180);
});

const t0 = utilityTargets(runFlowsheet(project));
test("a real flowsheet: the condenser and the bottoms heat the feed, and the plant reaches the least heating", () => {
  const design = { exchangers: [{ id: "X1", hot: "T1:condenser", cold: "E1:cold", duty_kW: 400.3 }, { id: "X2", hot: "E3:hot", cold: "E1:cold", duty_kW: 144, cold_after: "X1" }] };
  const d = evaluateNetwork(t0, design); balances(d); assert.deepEqual(d.warnings, []);
  near(d.today.hot_utility_kW, t0.current.hot_kW, 1e-9, "today"); near(d.remaining.hot_utility_kW, t0.current.hot_kW - 544.3, 1e-6, "every kW exchanged is a kW less"); near(d.remaining.hot_utility_kW, d.targets.hot_utility_kW, 1, "least");
  assert.equal(d.units.exchangers, 2); assert.deepEqual(evaluateNetwork(JSON.parse(JSON.stringify(t0)), design), d);   // also from saved targets
  assert.match(heatNetworkText(d), /heating +3144 +2600 +2599/);
});

test("the same exchanger drawn in the flowsheet and solved gives the same duty and temperatures", () => {
  const d = evaluateNetwork(t0, { exchangers: [{ id: "X1", hot: "E3:hot", cold: "E1:cold", duty_kW: 250 }] }), x = d.exchangers[0];
  const fs = structuredClone(project.flowsheet); fs.blocks.push({ id: "X1", type: "hx", spec: { duty_kW: 250 } });
  fs.streams = fs.streams.filter(s => !["S1", "S4"].includes(s.id)).concat([{ id: "S1", from: "F1.out", to: "X1.cold" }, { id: "S1b", from: "X1.cold", to: "E1.in" }, { id: "S4", from: "T1.bottoms", to: "X1.hot" }, { id: "S4b", from: "X1.hot", to: "E3.in" }]);
  Object.assign(fs.streams.find(s => s.id === "S2"), { tear: true, guess: { flow_kmol_h: { benzene: 100, toluene: 100 }, T_K: 371, P_kPa: 120 } });
  const r = runFlowsheet(fs), t = utilityTargets(r); near(r.streams.S1b.T_K, x.cold.T_out_K, 0.03, "feed"); near(r.streams.S4b.T_K, x.hot.T_out_K, 0.03, "bottoms"); near(r.blocks.X1.sizing.dT_min_K, x.dT_min_K, 0.05, "closest");
  near(t.current.hot_kW, d.remaining.hot_utility_kW, 0.5, "heating"); near(t.current.cold_kW, d.remaining.cold_utility_kW, 0.5, "cooling");
  // the exchangers of today are the design to start from
  const now = evaluateNetwork(t); balances(now); assert.deepEqual(todaysNetwork(t).exchangers.map(q => q.id), ["X1"]); near(now.remaining.hot_utility_kW, t.current.hot_kW, 1e-6, "today"); assert.match(now.notes[0], /has today/);
  assert.match(evaluateNetwork(t, { exchangers: [] }).notes.join(" "), /X1 \(250 kW\)/);
});

test("wrong designs are refused, the exchanger named", () => {
  const S = { dTmin_K: 10, streams: [st("H", "hot", 2, 150, 60), st("G", "hot", 1, 140, 40), st("C", "cold", 3, 20, 90), { id: "R", kind: "hot", included: false, reason: "a reactor", segments: [] }] }, go = (exchangers, splits) => () => evaluateNetwork(S, { exchangers, ...(splits ? { splits } : {}) }), x = (id, more) => ({ id, hot: "H", cold: "C", duty_kW: 20, ...more });
  refused(go([x("X1", { hot: "Q" })]), "UNKNOWN_STREAM", /X1: there is no hot stream "Q"\. There are: H, G/); refused(go([x("X1", { hot: "R" })]), "LEFT_OUT", /X1: .*a reactor/); refused(go([x("X1", { hot: "C" })]), "WRONG_SIDE", /X1: C is a cold stream/);
  refused(go([x("X1", { duty_kW: 181 })]), "TOO_MUCH", /X1: it moves 181 kW, and H has only 180 kW left/); refused(go([x("X1", { duty_kW: 100 }), x("X2", { duty_kW: 90, hot_after: "X1", cold_after: "X1" })]), "TOO_MUCH", /X2: it moves 90 kW, and H has only 80 kW/);
  refused(go([x("X1"), x("X2")]), "ORDER", /X1 and X2 are both the first on H/); refused(go([x("X1", { hot_after: "X2" }), x("X2", { hot_after: "X1", cold_after: "X1" })]), "ORDER", /X1: the order along H goes in a circle/);
  refused(go([x("X1", { hot_after: "X9" })]), "ORDER", /X9, and there is no exchanger/); refused(go([x("X1", { cold: "C" }), { id: "K", hot: "G", utility: "cold", hot_after: "X1" }]), "ORDER", /K: it stands after X1, which is not on the stream G/);
  // two in a row in counterflow is no circle; two outlets that wait for each other is one
  const series = [x("X1", { cold_after: "X2" }), x("X2", { hot_after: "X1" })]; assert.equal(go(series)().exchangers.length, 2);
  refused(go([x("X1", { duty_kW: undefined, T_cold_out_K: 330, cold_after: "X2" }), x("X2", { duty_kW: undefined, T_hot_out_K: 390, hot_after: "X1" })]), "CIRCLE", /X1 and X2 wait for each other/);
  refused(go([x("X1", { T_hot_out_K: 400 })]), "DUTY", /X1/); refused(go([x("X1", { duty_kW: -1 })]), "DUTY", /above 0/); refused(go([x("X1", { duty_kW: undefined, T_hot_out_K: 300 })]), "OUTLET", /X1: H is at 150\.0 °C .*60\.0 °C/); refused(go([x("X1", { hotAfter: null })]), "UNKNOWN_KEY", /hotAfter/);
  refused(go([{ id: "K", hot: "H", utility: "cold" }, x("X1", { hot_after: "K" })]), "DUTY", /K: without duty_kW it takes the rest/); refused(go([{ id: "K", hot: "H", utility: "hot" }]), "UTILITY", /K/); refused(go([x("X1", { U: -5 })]), "U", /X1/);
  refused(go([x("X1")], [{ id: "S", stream: "H", branches: [0.5, 0.4] }]), "SHARES", /S: branches/); refused(go([x("X1")], [{ id: "S", stream: "C", branches: [0.5, 0.5], after: "X1" }, { id: "T", stream: "C", branches: [0.5, 0.5], after: "S.1" }]), "ORDER", /T: a split inside a branch/);
  refused(go([x("X1", { hot_after: "S.1", duty_kW: 60 })], [{ id: "S", stream: "H", branches: [0.3, 0.7] }]), "TOO_MUCH", /branch S\.1\) has only 54 kW/);
  for (const bad of [{}, { exchangers: [{}] }, { exchangers: [x("X1"), x("X1")] }, { exchangers: [], extra: 1 }]) refused(() => evaluateNetwork(S, bad), "NETWORK", /Heat network/);
  assert.throws(() => evaluateNetwork(null), /first argument/); assert.throws(() => evaluateNetwork(S, { exchangers: [] }, { mode: 1 }), /only option/);
});

test("a saved design after the flowsheet changed: what lost its stream is taken out with what stands after it, and nothing moves", () => {
  const S = { dTmin_K: 10, streams: [st("H", "hot", 2, 150, 60), st("G", "hot", 1, 140, 40), st("C", "cold", 3, 20, 90), st("D", "cold", 1, 20, 60)] };
  const design = { exchangers: [{ id: "X0", hot: "G", cold: "D", duty_kW: 30 }, { id: "X1", hot: "H", cold: "D", duty_kW: 5, cold_after: "X0" }, { id: "X2", hot: "H", cold: "C", duty_kW: 50, hot_after: "X1" }, { id: "X3", hot: "G", cold: "C", duty_kW: 20, hot_after: "X0", cold_after: "X2" }, { id: "X4", hot: "H", utility: "cold", hot_after: "S" }], splits: [{ id: "S", stream: "H", branches: [0.5, 0.5], after: "X2" }] };
  const full = evaluateNetwork(S, design, { on_problem: "unplaced" }); assert.deepEqual(full.unplaced, []); assert.deepEqual(full, evaluateNetwork(S, design));
  const gone = evaluateNetwork({ ...S, streams: S.streams.map(s => (s.id === "H" ? { ...s, id: "H9" } : s)) }, design, { on_problem: "unplaced" }); balances(gone);
  assert.deepEqual(gone.exchangers.map(q => q.id), ["X0"]); const same = ({ largest_duty_kW: _room, ...x }) => x; assert.deepEqual(same(gone.exchangers[0]), same(full.exchangers[0]));   // its neighbours left room, nothing else changed assert.deepEqual(new Set(gone.unplaced.map(q => q.id)), new Set(["X1", "X2", "X3", "X4", "S"])); assert.ok(gone.unplaced.some(q => /X3: it stands after X2/.test(q.message)));
  assert.match(heatNetworkText(gone), /could give +210\n[^]*Not placed:\n[^]* {2}X1: there is no hot stream "H"/);
  assert.throws(() => evaluateNetwork(S, { exchangers: [{}] }, { on_problem: "unplaced" }), /needs an id/);
});

test("request, assistant and command line give the same numbers, also from the targets of an earlier answer", () => {
  const network = { exchangers: [{ id: "X1", hot: "E3:hot", cold: "E1:cold", duty_kW: 250, U: 400 }] }, r = run({ capability: "heat_network", input: { project, network } }), d = evaluateNetwork(t0, network), plain = v => JSON.parse(JSON.stringify(v));
  assert.equal(r.outcome, "ok", r.error?.message); assert.deepEqual(plain(r.value.exchangers), plain(d.exchangers)); assert.ok(r.checks.material_kmol_h < 1e-3);
  const again = run({ capability: "heat_network", input: { targets: plain(t0), network } }); assert.equal(again.outcome, "ok", again.error?.message); assert.deepEqual(plain(again.value), plain(d));
  assert.match(resultSummary(again), /^heat_network: ok\.\nkW +today +this design +least possible\nheating +3144 +2894 +2599/);
  const bad = run({ capability: "heat_network", input: { targets: plain(t0), network: { exchangers: [{ ...network.exchangers[0], duty_kW: 900 }] } } }); assert.equal(bad.outcome, "invalid_input"); assert.equal(bad.error.where[0].exchanger, "X1"); assert.match(resultSummary(bad), /X1: it moves 900 kW/);
  assert.equal(run({ capability: "heat_network", input: { project, targets: plain(t0) } }).outcome, "invalid_input"); assert.equal(run({ capability: "heat_network", input: { targets: plain(t0), dTmin_K: 5, network: { ...network, dTmin_K: 6 } } }).outcome, "invalid_input");
  assert.equal(run({ capability: "heat_network", input: { targets: plain(t0) } }).value.units.exchangers, 0);
  const dir = mkdtempSync(join(tmpdir(), "chepta-net-")), file = join(dir, "design.json"); writeFileSync(file, JSON.stringify({ network }));
  try {
    const cli = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL("../bin/chepta.mjs", import.meta.url)), "heat", fileURLToPath(new URL("../examples/heat-targets-benzene-toluene.chepta.json", import.meta.url)), ...a], { encoding: "utf8" });
    const c = cli("--network", file); assert.equal(c.status, 0, c.stderr); assert.equal(c.stdout, heatNetworkText(r.value));
    writeFileSync(file, JSON.stringify({ exchangers: [{ ...network.exchangers[0], hot: "E9:hot" }] })); const e = cli("--network", file); assert.equal(e.status, 2); assert.match(e.stderr, /X1: there is no hot stream "E9:hot"/);
  } finally { rmSync(dir, { recursive: true }); }
});
