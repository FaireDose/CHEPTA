// Strong acid and caustic as feeds, with their heat only (decision 2026-12-30-13): against published heats that the tables do not use, a second calculation in
// Python (validation/fixtures/strong_feeds.json, made by validation/python/reference_strong_feeds.py), and what is refused. Method "PITZER": METHOD_SELECTION.md, rule 5.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { system } from "../src/system.js";
import { stream } from "../src/stream/stream.js";
import { runUnit } from "../src/units/units.js";
import { runFlowsheet } from "../src/flowsheet/document.js";
import { readProject } from "../src/ui/project.js";
import { strongHeat, STRONG_IDS, heatOnly } from "../src/thermo/electrolyte/strong.js";
import { flashSolution, flashSolutionText } from "../src/equilibrium/solution-flash.js";

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} (allowed ${tol})`);
const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const B = (id, type, spec = {}) => ({ id, type, spec }), S = (id, from, to) => ({ id, from: from.includes(".") ? from : `${from}.out`, to: to.includes(".") ? to : `${to}.in` });
const sys = (...c) => system({ components: ["water", ...c], model: "PITZER" });
const st = (s, kg, T = 298.15, P = 101.325) => stream(s, { flow_kg_h: kg, T_K: T, P_kPa: P });
const mix = (s, ...list) => runUnit("mixer", { sys: s, inlets: { in: list } });
const W = 18.01528;

test("dilution and neutralisation: the second calculation in Python, and published heats", () => {
  // allowed against the published values, K: they are of 1908, 1929 and 1982; Thomsen's heats of acids are 4 to 6 % below today's
  const allowed = { "Thomsen 1908": 4.1, "NBS tables 1982; 98 % acid: Thomsen": 1.2, "NBS tables 1982, ICT 1929": 1, "Barton 2007, 142 degF": 1 };
  const seen = new Set();
  for (const c of read("validation/fixtures/strong_feeds.json").cases) {
    const salts = [...new Set(c.parts.map(p => p[0]).filter(k => k !== "H2O"))], s = sys(...salts);
    const out = mix(s, ...c.parts.map(([k, w, g, T]) => st(s, k === "H2O" ? { water: g } : { water: g * (1 - w / 100), [k]: g * w / 100 }, T))).outlets.out;
    near(out.T_K, c.T_K, c.name.includes("45 %") ? 1.3 : 0.06, `${c.name}, Python`);   // 45 %: the ion model's own difference at the handover is kept
    for (const p of c.published) { near(out.T_K - 273.15, p.T_C, allowed[p.source], `${c.name}, ${p.source}`); seen.add(p.source); }
  }
  assert.equal(seen.size, 4);
});

test("the order of mixing does not change the final temperature", () => {
  const s = sys("H2SO4", "NaOH"), a = st(s, { water: 2, H2SO4: 98 }), b = st(s, { water: 80, NaOH: 80 }), w = st(s, { water: 1500 }), to = (...l) => mix(s, ...l).outlets.out;
  const T = [to(a, b, w), to(to(a, w), b), to(to(b, w), a)].map(x => x.T_K);
  near(T[1], T[0], 1e-6, "acid first"); near(T[2], T[0], 1e-6, "caustic first");
});

test("no step where the table hands over to the ion model, and the enthalpy rises with the temperature", () => {
  for (const id of STRONG_IDS) {
    const q = strongHeat(id), s = sys(id);
    const at = (w, T) => { const n = w / 100 / q.MW, m = (1 - w / 100) / W, r = s.flash({ z: [m / (n + m), n / (n + m)], T, P: 3000 }); return { h: r.H_J_mol * (n + m), strong: !!r.phases[0].aqueous.heat_only }; };
    for (const T of [278.15, 298.15, 333.15, 368.15]) {
      let last = null, crossed = 0;
      for (let w = q.hot_from_percent - 1; w < q.ion_to_percent + 1; w += 0.05) {
        const a = at(w, T);
        if (last && a.strong !== last.strong) { crossed++; const next = at(w + 0.05, T).h - a.h; assert.ok(Math.abs(a.h - last.h - next) < 0.35, `${q.formula} at ${w.toFixed(2)} %, ${T} K: a step of ${(a.h - last.h - next).toFixed(2)} J/g`); }
        last = a;
      }
      assert.ok(crossed >= 1, `${q.formula} at ${T} K`);
    }
    for (let w = q.ion_to_percent; w <= q.max_percent; w += 2) for (let T = 274; T < 392; T += 9) assert.ok(q.h(w, T + 1) - q.h(w, T) > 0.8, `${q.formula} ${w} % at ${T} K`);
  }
});

test("a state is found again from its enthalpy; 100 % sulfuric acid is a feed", () => {
  for (const [k, w, T] of [["H2SO4", 98, 310], ["H2SO4", 100, 298.15], ["H2SO4", 60, 350], ["HCl", 37, 300], ["HNO3", 65, 330], ["NaOH", 50, 320], ["KOH", 45, 290]]) {
    const s = sys(k), a = st(s, { water: 100 - w, [k]: w }, T), b = stream(s, { flow_kg_h: { water: 100 - w, [k]: w }, P_kPa: 101.325, H_kW: a.H_kW });
    near(b.T_K, T, 1e-6, `${w} % ${k}`); near(heatOnly(a).percent, w, 1e-6, k);
  }
  assert.ok(st(sys("KOH"), { water: 55, KOH: 45 }).warnings.some(w => /not measured in a free source.*estimate/.test(w)), "the assumed heat capacity of KOH is named");
  near(sys("H2SO4").enthalpy("liquid", 298.15, 101.325, [0, 1]), 0, 1e-6, "pure liquid H2SO4 at 25 °C is the zero");
});

test("inside the ion model's range nothing changes: no table, no new warning", () => {
  for (const [k, w] of [["H2SO4", 40], ["HCl", 24], ["NaOH", 32], ["KOH", 40], ["HNO3", 43]]) {
    const s = sys(k), a = st(s, { water: 100 - w, [k]: w });
    assert.equal(heatOnly(a), null); assert.ok(a.phases[0].aqueous.pH != null && !a.warnings.some(x => /heat only/.test(x)));
  }
});

test("refused: a vapour, a drum, an evaporator, too strong, a second salt, two strong feeds without water, near and above boiling", () => {
  const s = sys("H2SO4", "NaOH", "NaCl"), acid = st(s, { water: 2, H2SO4: 98 }), base = st(s, { water: 50, NaOH: 50 });
  const no = (f, re, what) => assert.throws(f, e => { assert.match(e.message, re, what); assert.ok(["NOT_AVAILABLE", "OUT_OF_RANGE"].includes(e.code), e.code); return true; });
  no(() => s.flash({ z: acid.z, P: 101.325, VF: 0 }), /heat only.*Dilute it/, "boiling point");
  no(() => s.flash({ z: acid.z, P: 101.325, S: 10 }), /heat only/, "entropy");
  no(() => s.aqueous(298.15, acid.z), /pH/, "pH");
  no(() => runUnit("flash", { sys: s, inlets: { in: acid }, spec: { P_kPa: 10, duty_kW: 0 } }), /Flash drum cannot take strong acid.*dilute it/, "drum");
  no(() => runUnit("evaporator", { sys: s, inlets: { in: acid }, spec: { P_kPa: 20, steam_P_kPa: 300, steam_kg_h: 10 } }), /Evaporator cannot take/, "evaporator");
  no(() => runUnit("heater", { sys: s, inlets: { in: acid }, spec: { VF: 0.1 } }), /heat only/, "heater with a vapour fraction");
  no(() => mix(s, acid, base), /too strong for the ion model.*add water/, "two strong feeds");
  no(() => st(s, { water: 2, H2SO4: 98, NaCl: 1 }), /alone in water/, "a second salt");
  no(() => st(s, { water: 45, NaOH: 55 }), /known up to 52\.6 %/, "too strong");
  no(() => st(sys("HCl"), { water: 63, HCl: 37 }, 343.15), /would boil/, "hot hydrochloric acid");
  no(() => st(s, { water: 50, NaOH: 50 }, 400), /0 to 120 °C/, "too hot");
  no(() => mix(s, acid, st(s, { water: 118 })), /would boil/, "acid with too little water");
  const close = mix(s, acid, st(s, { water: 170 }));
  assert.equal(close.warnings[0].code, "NEAR_BOILING"); assert.match(close.warnings[0].message, /close to its boiling point/);
  assert.equal(mix(s, acid, st(s, { water: 880 })).warnings, undefined);
});

test("pump, valve, splitter, heater and exchanger take a strong stream; the pump uses its density", () => {
  const c = ["water", "H2SO4"], r = runFlowsheet({ components: c, thermo: { model: "PITZER" }, blocks: [B("F", "feed", { flow_kg_h: { water: 20, H2SO4: 980 }, T_K: 298.15, P_kPa: 101.325 }), B("P", "pump", { P_kPa: 400 }), B("H", "heater", { T_K: 323.15 }),
    B("V", "valve", { P_kPa: 110 }), B("X", "splitter", { fractions: [0.5, "rest"] }), B("W", "feed", { flow_kg_h: { water: 1000 }, T_K: 293.15, P_kPa: 200 }), B("E", "hx", { T_hot_out_K: 308.15 }), B("A", "product"), B("D", "product"), B("K", "product")],
  streams: [S("1", "F", "P"), S("2", "P", "H"), S("3", "H", "V"), S("4", "V", "X"), S("5", "X", "E.hot"), S("6", "E.hot", "A"), S("7", "X", "D"), S("8", "W", "E.cold"), S("9", "E.cold", "K")] });
  const rho = 1831.0;   // International Critical Tables 3, page 57: 1.8310 at 98 %, 25 °C
  near(r.blocks.P.state.volume_m3_h, 1000 / rho, 1e-3, "volume flow"); assert.match(r.blocks.P.notes[0], /density of the solution, 1831 kg/); assert.equal(r.blocks.P.warnings, undefined);
  near(r.blocks.H.duty_kW, 1000 / 3600 * 1.44 * 25, 0.4, "heating 98 % acid by 25 K, 1.44 J/(g K)");
  near(r.balance.energy_kW, 0, 1e-6, "balance"); assert.ok(r.extrapolations.some(e => /heat only/.test(e.short)));
});

test("a recycle with 98 % acid and 50 % caustic closes; three convergence methods agree", () => {
  const sheet = method => ({ components: ["water", "H2SO4", "NaOH"], thermo: { model: "PITZER" }, solver: { method }, blocks: [B("F", "feed", { flow_kg_h: { water: 9000, NaOH: 20 }, T_K: 293.15, P_kPa: 200 }), B("A", "feed", { flow_kg_h: { water: 10, H2SO4: 490 }, T_K: 298.15, P_kPa: 200 }),
    B("N", "feed", { flow_kg_h: { water: 380, NaOH: 380 }, T_K: 298.15, P_kPa: 200 }), B("M", "mixer"), B("M2", "mixer"), B("C", "heater", { duty_kW: -200 }), B("X", "splitter", { fractions: ["rest", 0.5] }), B("Z", "product")],
  streams: [S("w", "F", "M"), S("a", "A", "M"), S("m", "M", "M2"), S("n", "N", "M2"), S("h", "M2", "C"), S("c", "C", "X"), S("z", "X", "Z"), { ...S("r", "X", "M"), tear: true, guess: { flow_kg_h: { water: 10000 }, T_K: 300, P_kPa: 200 } }] });
  let first = null;
  for (const method of ["direct", "wegstein", "broyden"]) {
    const r = runFlowsheet(sheet(method)), kW = id => r.streams[id].H_kW;
    near(kW("z") - kW("w") - kW("a") - kW("n"), -200, 0.05, `${method}: energy, kW`); near(r.streams.z.mass_kg_h, 10280, 0.01, `${method}: mass`);
    first ??= r.streams.z.T_K; near(r.streams.z.T_K, first, 1e-3, method);
  }
});

test("example: waste water, 98 % acid and 50 % caustic with a cooler", () => {
  const r = runFlowsheet(readProject(read("examples/strong-acid-caustic-neutralisation.chepta.json")).flowsheet);
  // by hand from the NBS tables: 9.99 kmol/h acid, 19.88 kmol/h caustic, 2 NaOH + H2SO4 = Na2SO4 + 2 H2O; formation enthalpies kJ/mol: 98 % acid -817.8, 50 % caustic (2.2 H2O)
  // -449.6, Na2SO4 in 62 H2O -1392.5, water -285.83; and the heat that brings 10 t/h of water from 20 to 35 °C
  const n = 19.8764 / 2, heat = n * (1392.5 + 2 * 285.83 - 817.8 - 2 * 449.6) / 3.6, keep = (10000 * 15 * 4.18 + 2590 * 10 * 2) / 3600;
  near(-r.blocks.C1.duty_kW, heat - keep, 0.05 * heat, "duty of the cooler, kW");
  assert.ok(r.streams.NEUTRAL.T_K > r.streams.ACIDIC.T_K && r.streams.ACIDIC.T_K > 293.15);
});

test("the assistant's flash_solution: heat and density of a strong solution, no pH", () => {
  const r = flashSolution({ molality: { NaOH: 25 }, T_K: 313.15, P_kPa: 101.325 });
  assert.equal(r.liquid.pH, null); near(r.liquid.heat_only.density_kg_m3, 1511, 5, "density"); assert.match(flashSolutionText(r), /Heat only: density/);
});
