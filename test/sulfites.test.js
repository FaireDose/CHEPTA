/**
 * Sulfur dioxide in caustic, sulfite and bisulfite (decision 2026-12-31-06): both ion models against measured values that no fit used, the crystals, the limits, a column and
 * the example. The measured values and the comparison: validation/sulfites_table.mjs; the second calculation in Python: test/electrolyte-flash.test.js and test/ion-columns.test.js.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { system, runFlowsheet, streamIons, saltSolubility, solutionPH } from "../src/index.js";
import { quietly } from "../src/util/ranges.js";
import { compare } from "../validation/sulfites_table.mjs";

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} (allowed ${tol})`), W = 1000 / 18.015268;
const liquid = (amounts, model = "PITZER", solids) => { const ids = ["water", ...Object.keys(amounts)], n = [W, ...Object.values(amounts)], F = n.reduce((a, b) => a + b, 0); return { sys: system({ components: ids, model, ...(solids ? { solids } : {}) }), z: n.map(v => v / F), F, ids }; };

test("measured values that no fit used: average and largest difference, both methods", () => {
  // [average, largest] allowed for Pitzer and for electrolyte NRTL, %; pH in pH units. Rounded up from what came out on 2026-12-31
  const allowed = { "activity of water, Na2SO3, 25 °C": [0.2, 0.3, 0.2, 0.4], "pressure of water, NaHSO3, 25 °C": [0.5, 0.7, 0.5, 0.7], "pH of NaHSO3, 25 °C, to 7 mol/kg": [0.15, 0.2, 0.13, 0.25], "SO2 over sulfite, Reason 2001": [6, 21, 5, 23],
    "SO2 over sulfite, Johnstone 1938": [23, 50, 27, 54], "SO2 in water, 1 atm, 20 to 50 °C": [3, 4, 3, 4], "SO2 in Na2SO4 solution, 1 atm, 20 to 50 °C": [2, 4, 4, 7], "SO2 in NaHSO3 solution, 1 atm, 20 to 60 °C": [18, 55, 18, 56],
    "Na2SO3 7H2O, in water": [3, 9, 4, 8], "Na2SO3, in water": [2, 4, 7, 8], "Na2SO3 7H2O, beside the other salt": [5, 10, 4, 10], "Na2S2O5, beside the other salt": [4, 9, 5, 9], "Na2SO3, beside the other salt": [8, 32, 12, 42],
    "Na2SO3 7H2O, in caustic of 3 to 15 %": [4, 10, 25, 46], "Na2SO3, in caustic of 3 to 15 %": [2, 5, 9, 24], "Na2SO3, in caustic of 20 and 30 %": [8, 37, 55, 62] };
  for (const [k, model] of [[0, "PITZER"], [2, "ENRTL"]]) {
    const rows = compare(model).filter(r => r.use === "test");
    for (const [name, limits] of Object.entries(allowed)) { const r = rows.find(q => q.name === name); assert.ok(r && !r.lost, name); assert.ok(r.average <= limits[k] && Math.abs(r.largest) <= limits[k + 1], `${model}, ${name}: ${r.average.toFixed(2)} on average, ${r.largest.toFixed(2)} at most`); }
  }
});

test("crystals: which one falls out, and the change of Na2SO3 near 33.4 °C", () => {
  const at = t => saltSolubility("Na2SO3", t + 273.15);
  assert.equal(at(25).crystal, "Na2SO3·7H2O"); assert.equal(at(50).crystal, "Na2SO3");
  let lo = 28, hi = 40; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (at(m).crystal === "Na2SO3") hi = m; else lo = m; }
  near(lo, 33.4, 1.5, "change of the crystal, °C");   // 33.4 °C: IUPAC Solubility Data Series 26, page 2
  const s = liquid({ NaHSO3: 9 }), r = s.sys.flash({ z: s.z, T: 298.15, P: 101.325 }), c = r.phases.find(p => p.type === "solid");
  assert.equal(c.crystal, "Na2S2O5");
  // 39.75 % of Na2S2O5 at 25 °C (Arii, the same volume, page 44): 3.471 mol per kg of all water
  const L = r.phases.find(p => p.type === "liquid"), na = L.composition[2] ?? L.composition[1], water = L.composition[0]; near(na / 2 / ((water + na / 2) * 0.018015268), 3.471, 0.07, "Na2S2O5 in the solution, mol/kg");
  // material: a mole of the crystal here is NaHSO3 less half a water
  s.z.forEach((v, i) => near(r.phases.reduce((a, p) => a + p.fraction * p.composition[i], 0), v, 1e-12, s.ids[i]));
});

test("one solution written in three ways gives one answer", () => {
  const T = 330, ways = [{ a: { NaOH: 4, SO2: 3 }, water: W }, { a: { Na2SO3: 2, SO2: 1 }, water: W + 2 }, { a: { Na2SO3: 1, NaHSO3: 2 }, water: W + 1 }];   // 4 NaOH + 3 SO2 = 2 Na2SO3 + SO2 + 2 H2O = Na2SO3 + 2 NaHSO3 + H2O
  const got = ways.map(({ a, water }) => { const ids = ["water", ...Object.keys(a)], n = [water, ...Object.values(a)], F = n.reduce((x, y) => x + y, 0), r = system({ components: ids, model: "PITZER" }).flash({ z: n.map(v => v / F), T, P: 500 }); return [r.phases[0].aqueous.pH, r.H_J_mol * F]; });
  for (const g of got.slice(1)) { near(g[0], got[0][0], 1e-7, "pH"); near(g[1], got[0][1], 0.5, "enthalpy, J"); }
});

test("no jump and one temperature for one enthalpy: SO2 into 3 mol/kg caustic, 10 to 90 °C, both methods", () => {
  for (const model of ["PITZER", "ENRTL"]) for (const T of [283.15, 323.15, 363.15]) {
    let last = null;
    for (let s = 0.05; s <= 3.3; s += 0.05) {
      const { sys, z } = liquid({ NaOH: 3, SO2: s }, model, []), r = quietly(() => sys.flash({ z, T, P: 2000 })), pH = r.phases[0].aqueous.pH;
      // 3 units in one step at 1.5 mol of SO2, where the caustic is used up
      if (last !== null) assert.ok(pH < last + 1e-9 && last - pH < 3.5, `${model} ${T} K, ${s.toFixed(2)} mol SO2: pH ${last} to ${pH}`);
      last = pH;
      const cp = (sys.enthalpy("liquid", T + 1, 2000, z) - sys.enthalpy("liquid", T - 1, 2000, z)) / 2 / z.reduce((a, v, i) => a + v * sys.MW[i], 0);
      assert.ok(cp > 2.8 && cp < 4.3, `${model} ${T} K, ${s.toFixed(2)}: ${cp} J/(g K)`);
      if (Math.abs(s % 0.5) < 0.01) near(quietly(() => sys.flash({ z, P: 2000, H: r.H_J_mol })).T, T, 1e-6, "found again");
    }
  }
});

test("electrolyte NRTL says that crystals of sulfite beside strong caustic come out too early; Pitzer has no need to", () => {
  const notes = model => { const { sys, z } = liquid({ NaOH: 6, Na2SO3: 2 }, model), r = sys.flash({ z, T: 313.15, P: 101.325 }); assert.ok(r.phases.some(p => p.crystal === "Na2SO3")); return r.warnings.filter(w => /beside caustic comes out too low/.test(w)).length; };
  assert.equal(notes("ENRTL"), 1); assert.equal(notes("PITZER"), 0);
});

test("limits: potassium sulfite is refused by name, too strong is refused, SO2 in water is calculated to 2 mol/kg", () => {
  assert.throws(() => { const { sys, z } = liquid({ KOH: 1, SO2: 0.8 }); sys.flash({ z, T: 300, P: 101.325 }); }, e => e.code === "MISSING_DATA" && /K\+ with HSO3-/.test(e.message));
  assert.throws(() => { const { sys, z } = liquid({ Na2SO3: 9 }, "PITZER", []); sys.flash({ z, T: 300, P: 101.325 }); }, e => e.code === "OUT_OF_RANGE");
  const a = solutionPH({ molality: { SO2: 1 } }); near(a.pH, 0.9, 0.12, "pH of 1 mol/kg SO2"); assert.deepEqual(a.pairs_without_numbers, []);
  near(a.species.find(s => s.id === "HSO3-").molality, 0.1416, 0.012, "ions in 1 mol/kg of SO2 (Goldberg and Parker 1985, Table 1: 14.0 % of it)");
});

test("the example: flue gas with 2000 ppm of SO2, caustic with circulating liquid, pH 6.5 as the target", () => {
  const p = JSON.parse(readFileSync(new URL("../examples/sulfur-dioxide-scrubber.chepta.json", import.meta.url))), r = runFlowsheet(p.flowsheet), out = r.streams.GASOUT.flow_kmol_h, bleed = r.streams.PURGE, sys = system({ components: p.flowsheet.components, model: "PITZER" });
  assert.ok(r.designSpecs[0].met); near(streamIons(sys, bleed).pH, 6.5, 0.0015, "pH");
  near(out["sulfur-dioxide"], 0.0144, 0.001, "SO2 left, kmol/h"); near(r.designSpecs[0].varied.value, 266.9, 2, "caustic of 50 %, kg/h");
  near(out["sulfur-dioxide"] + bleed.flow_kmol_h["sulfur-dioxide"], 2, 5e-5, "sulfur in = out"); near(bleed.flow_kmol_h["sodium-hydroxide"], r.streams.CAUSTIC.flow_kmol_h["sodium-hydroxide"], 5e-5, "sodium in = out");
  const w = r.blocks.ABS.warnings.filter(q => q.code === "SLOW_REACTION").map(q => q.message).join(" ");
  assert.match(w, /Oxygen turns dissolved sulfite and bisulfite into sulfate\. That is not calculated/); assert.match(w, /Carbon dioxide reacts slowly/);
});
