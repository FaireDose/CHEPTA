// Salts, acids and bases in the flash and in flowsheets (proposal 0035, step E4). Compared with measured sets that no fit used
// (validation/data/electrolytes/flash_measured.json, each with its source) and with a second calculation in Python
// (validation/fixtures/ion_flash.json, made by validation/python/reference_flash.py). The method is "PITZER" on purpose: docs/METHOD_SELECTION.md, rule 5.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { measuredBrines, calculate, deviation, solution, MW_WATER } from "./helpers/brines.js";
import { system } from "../src/system.js";
import { stream } from "../src/stream/stream.js";
import { createSystem } from "../src/thermo/system.js";
import { pure } from "../src/thermo/pure.js";
import { pieces } from "../src/util/interpolate.js";
import { findComponent, listComponents, componentRecord } from "../src/thermo/components.js";
import { cannotDescribe } from "../src/thermo/method-scope.js";
import { flashSolution, flashSolutionText, streamIons } from "../src/equilibrium/solution-flash.js";
import { runFlowsheet } from "../src/flowsheet/document.js";
import { checkReaction } from "../src/reactions/reaction.js";
import { projectOf, readProject, stateFromProject, checkProject } from "../src/ui/project.js";
import { run } from "../src/api/dispatcher.js";
import { withRangePolicy } from "../src/util/ranges.js";

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} (allowed ${tol})`);
const refused = (fn, code, words) => assert.throws(fn, e => { assert.equal(e.code, code, e.message); assert.match(e.message, words); return true; });
const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const sets = new Map(measuredBrines().sets.map(s => [s.name, calculate(s)]));
const from = start => [...sets].find(([n]) => n.startsWith(start))[1];

test("vapour pressures and boiling points of brines, caustic and sulfuric acid against measured values", () => {
  // name, average and largest deviation allowed in %, rounded up from what came out on 2026-12-30. Step E5 (temperature terms fitted to measured heats) made KOH, NaOH
  // and HCl better, and CaCl2 (2.4 to 2.7, values of 1918) and H2SO4 (0.5 to 0.7) a little worse: docs/decisions/2026-12-30-11-electrolyte-heats.md
  for (const [name, average, largest] of [["NaCl, vapour pressure", 0.25, 0.8], ["NaCl with Na2SO4", 0.15, 0.4], ["NaCl, boiling brine", 0.25, 0.6], ["KOH, vapour", 1.6, 6.6], ["NaOH, vapour", 1.2, 9.5], ["CaCl2, vapour", 2.7, 13.5],
    ["H2SO4", 0.8, 1.2], ["HCl, total", 0.9, 2.7], ["CO2 over KCl", 5.5, 10.5], ["Salting out of CO2", 3.7, 8.5], ["NaOH, lowering", 7.8, 18]]) {
    const d = deviation(from(name));
    assert.ok(d.average <= average && Math.abs(d.largest) <= largest, `${name}: ${d.average.toFixed(2)} % on average, ${d.largest.toFixed(1)} % at most`);
  }
  // the lowering of the vapour pressure by NaOH up to 200 degC is a small difference: against the pressure itself it is within 2 % at 120 degC
  const water = solution({}), hot = from("NaOH, lowering").filter(p => p.T_K < 394);
  for (const p of hot) { const P = water.sys.bubbleP(water.z, p.T_K).P; near((P - p.calculated) / (P - p.value), 1, 0.02, "NaOH at 120 °C"); }
});

test("the acids and ammonia over their solutions: how far off, as the warnings say", () => {
  const hcl = from("HCl, boiling").find(p => p.m["hydrogen-chloride"] === 5.282737);
  near(hcl.calculated / hcl.value, 0.92, 0.03, "HCl at 107 °C and 5.3 mol/kg (1.8 before step E5)"); near(hcl.T_calculated, hcl.T_K, 0.6, "its boiling point");
  const r = solution({ HCl: 5.3 }), b = r.sys.bubbleT(r.z, 101.325); assert.ok(b.warnings.some(w => /0\.85 to 1\.05 times the measured one/.test(w)));
  assert.match(from("HCl, boiling").find(p => p.m["hydrogen-chloride"] > 8.4).refused, /^OUT_OF_RANGE.*not beyond both/);
  for (const p of from("HNO3").slice(0, 2)) near(p.calculated / p.value, 1, 0.06, "HNO3 at 107 °C, fitted since step E5");
  near(deviation(from("NH3 in water")).mean, -10, 0.5, "NH3, 10 % by mass");
  const salted = from("NH3 with NaOH"); assert.ok(salted.every(p => p.calculated < p.value));
  const a = solution({ ammonia: 2, NaOH: 2 }); assert.ok(a.sys.flash({ z: a.z, T: 320, P: 101.325 }).warnings.some(w => /drives Ammonia out of the water is not in the ion data/.test(w)));
  const s = solution({ ammonia: 20 }); refused(() => s.sys.bubbleP(s.z, 320), "OUT_OF_RANGE", /at most 15 mol\/kg/);
});

test("other substances: methanol in brine, the evidence behind the limit of 1 mol %", () => {
  const p = from("Methanol"), strong = p.filter(q => q.m > 4);
  assert.ok(p.every(q => q.x > 0.028 && q.x < 0.045));
  const water = p.reduce((a, q) => a + Math.abs(q.water), 0) / p.length;
  assert.ok(water < 0.025, `three times the limit moves the pressure of water by ${(100 * water).toFixed(1)} % on average`);
  assert.ok(strong.length >= 4 && strong.every(q => q.methanol < -0.19 && q.methanol > -0.5), "its own pressure: up to half too low over 5 mol/kg NaCl");
  assert.ok(p.every(q => Math.abs(q.calculated / q.value - 1) < 0.15), "3 to 4 mol %: up to 15 % in the total pressure, so 1 mol % about 5 %");
  const e = solution({ NaCl: 2, ethanol: 0.4 }); assert.ok(e.sys.flash({ z: e.z, T: 330, P: 101.325 }).warnings.some(w => /That the salt drives it out is not calculated/.test(w)));
  const much = solution({ NaCl: 2, ethanol: 2 }); refused(() => much.sys.flash({ z: much.z, T: 330, P: 101.325 }), "NOT_AVAILABLE", /Ethanol is 3\.\d+ mol % of the stream/);
  const sugar = solution({ NaCl: 1, glucose: 0.3 }); refused(() => sugar.sys.flash({ z: sugar.z, P: 101.325, VF: 0.7 }), "OUT_OF_RANGE", /as molecules/);
  const oil = solution({ NaCl: 1, benzene: 0.1 }); refused(() => oil.sys.flash({ z: oil.z, T: 300, P: 101.325 }), "PHASE_SPLIT", /second liquid.*step E11/);
});

test("the second calculation in Python: boiling points and flashes", () => {
  const f = read("validation/fixtures/ion_flash.json");   // made before crystals: they are switched off here. With them: test/salt-crystals.test.js
  for (const c of f.boiling) {
    const { sys, z } = solution(c.molality), r = sys.flash({ z, P: c.P_kPa, VF: 0 }), what = JSON.stringify(c.molality);
    near(r.T, c.T_K, 0.004, what); near(r.phases[0].aqueous.pH, c.pH, 1e-4, `${what}, pH`);   // water's vapour pressure: CoolProp there, the record here
  }
  for (const c of f.flash) {
    const { sys, z } = solution(c.molality, []), r = sys.flash({ z, T: c.T_K, P: c.P_kPa }), k = ["H2O", ...Object.keys(c.molality)], n = 1 / MW_WATER + Object.values(c.molality).reduce((a, b) => a + b), V = r.phases[0];
    k.forEach((q, i) => { if (c.vapour[q]) near(n * V.fraction * V.composition[i] / c.vapour[q], 1, 2.5e-3, `${JSON.stringify(c.molality)}, ${q} in the vapour`); });
  }
});

test("every kind of flash gives the same state, over the range", () => {
  let n = 0;
  for (const m of [{}, { NaCl: 1e-6 }, { NaCl: 3 }, { NaOH: 4, CO2: 3 }, { NaOH: 2, CO2: 2, nitrogen: 20 }, { HCl: 4 }, { ammonia: 5, nitrogen: 3 }, { nitrogen: 60 }, { CO2: 60 }, { "acetic acid": 0.2, NaCl: 1 }]) {
    const { sys, z } = solution(m);
    for (let T = 280; T < 470; T += 38) for (const P of [10, 101.325, 600]) {
      let r;
      try { r = sys.flash({ z, T, P }, { entropy: true }); } catch (e) { assert.equal(e.code, "OUT_OF_RANGE", e.stack); continue; }   // boiled to dryness
      z.forEach((v, i) => near(r.phases.reduce((a, p) => a + p.fraction * p.composition[i], 0), v, 1e-14, "material"));
      const same = spec => { const q = sys.flash({ z, ...spec }); n++; near(q.T, T, 1e-5, `${JSON.stringify(m)} ${T} K ${P} kPa ${Object.keys(spec)}`); near(q.P / P, 1, 1e-7, "P"); near(q.VF, r.VF, 1e-6, "VF"); };
      same({ P, H: r.H_J_mol });
      // (beside dry salt the vapour fraction does not say the temperature)
      if (r.VF > 1e-3 && r.VF < 0.999 && r.phases.some(p => p.type === "liquid")) { same({ P, VF: r.VF }); same({ T, VF: r.VF }); if (n % 5 === 0) same({ P, S: r.S_J_molK }); }
    }
  }
  assert.ok(n > 120, `${n} flashes`);
});

test("pure water: as with every other method; one boiling temperature", () => {
  const a = system({ components: ["water"], model: "PITZER" }), b = system({ components: ["water"], model: "NRTL" });
  near(a.bubbleT([1], 101.325).T, b.bubbleT([1], 101.325).T, 1e-7, "boiling point");
  for (const spec of [{ T: 320, P: 101.325 }, { T: 420, P: 101.325 }, { P: 101.325, H: -20000 }, { P: 50, VF: 0.4 }]) { const p = a.flash({ z: [1], ...spec }), q = b.flash({ z: [1], ...spec }); near(p.T, q.T, 1e-6, "T"); near(p.VF, q.VF, 1e-7, "VF"); near(p.H_J_mol, q.H_J_mol, 1e-3, "H"); }
  const one = createSystem({ components: ["water"], model: "ideal" }), w = pure("water"), range = { from: 273.15, to: 473.15, width: 10 };
  for (const f of [T => Math.log(one.psat(T)[0]), T => one.enthalpy("liquid", T, 101.325, [1]), T => w.hIdealGas(T)]) { const g = pieces(f, range); for (let T = 274; T < 473; T += 7.3) near(g(T), f(T), 1e-9, `polynomial at ${T} K`); }
});

test("one mixture written with other salts is the same mixture; the ions on request", () => {
  const a = solution({ NaCl: 1, KNO3: 1 }), b = solution({ KCl: 1, NaNO3: 1 });
  for (const spec of [{ P: 101.325, VF: 0.3 }, { T: 350, P: 101.325 }, { P: 60, H: -30000 }]) {
    const p = a.sys.flash({ z: a.z, ...spec }), q = b.sys.flash({ z: b.z, ...spec });
    near(p.T, q.T, 1e-9, "T"); near(p.VF, q.VF, 1e-12, "VF"); near(p.H_J_mol, q.H_J_mol, 1e-7, "H"); near(p.phases.at(-1).aqueous.pH, q.phases.at(-1).aqueous.pH, 1e-9, "pH");
  }
  const s = stream(a.sys, { flow_kmol_h: { water: 100, NaCl: 2, KNO3: 1 }, T_K: 330, P_kPa: 101.325 }), ions = streamIons(a.sys, s), m = Object.fromEntries(ions.species.map(q => [q.id, q.molality]));
  near(m["Na+"], 2 / (100 * MW_WATER), 1e-7, "Na+"); near(m["Cl-"], m["Na+"], 1e-7, "Cl-"); near(m["K+"] * 2, m["Na+"], 1e-7, "K+");
  assert.equal(ions.pH, s.phases[0].aqueous.pH); assert.match(ions.solids, /Crystals of the salts are looked for/);
  assert.ok(!s.warnings.some(w => /[Hh]eats? /.test(w)), "the heats are calculated");
  refused(() => streamIons(system({ components: ["water", "ethanol"], model: "NRTL" }), s), "NOT_AVAILABLE", /salts in water/);
});

test("heat capacities against measured ones", () => {   // more: test/electrolyte-heats.test.js
  for (const [name, average, largest] of [["Heat capacity of NaCl", 0.1, 0.2], ["Heat capacity of KOH", 0.5, 0.9], ["Heat capacity of Na2SO4", 0.25, 0.7], ["Heat capacity of CaCl2", 2.5, 12]]) {
    const d = deviation(from(name)); assert.ok(d.n > 2 && d.average <= average && Math.abs(d.largest) <= largest, `${name}: ${d.average.toFixed(2)}, ${d.largest.toFixed(1)}`);
  }
  const k = solution({ KH2PO4: 1 }); assert.ok(k.sys.flash({ z: k.z, T: 320, P: 101.325 }).warnings.some(w => /heat capacity of phosphoric acid and its ions is not in the data/.test(w)));
});

test("salts as components: found by name, formula and CAS number, and refused where a molecule is needed", () => {
  assert.equal(findComponent("caustic soda"), "sodium-hydroxide"); assert.equal(findComponent("7647-14-5"), "sodium-chloride"); assert.equal(findComponent("KNO3"), "salt:KNO3"); assert.equal(findComponent("salt:KNO3"), "salt:KNO3");
  near(componentRecord("salt:KNO3").MW, 101.103, 0.002, "KNO3");
  assert.equal(listComponents({ electrolytes: true }).length, listComponents().length + 13);
  refused(() => pure("NaCl"), "NOT_AVAILABLE", /falls apart into ions/);
  refused(() => checkReaction({ id: "n", stoichiometry: { NaOH: -1, HCl: -1, NaCl: 1, water: 1 }, phase: "liquid" }), "NOT_AVAILABLE", /in water/);   // reactors with salts since step E7: test/ion-reactions.test.js
  assert.throws(() => findComponent("unobtainium"), /Unknown component/);
});

test("what is refused, in everyday words", () => {
  const salt = system({ components: ["water", "NaCl", "ethanol", "nitrogen"], model: "PITZER" });
  assert.equal(salt.flash({ z: [0, 1, 0, 0], T: 300, P: 100 }).phases[0].crystal, "NaCl", "a dry salt, since step E8");
  const caustic = system({ components: ["water", "NaOH"], model: "PITZER" }); refused(() => caustic.flash({ z: [0, 1], T: 300, P: 100 }), "OUT_OF_RANGE", /known up to 52\.6 %/);   // (a feed to 52.6 % since decision 2026-12-30-13)
  assert.equal(salt.flash({ z: [0, 0, 0, 1], T: 300, P: 100 }).VF, 1);
  assert.deepEqual(salt.flash({ z: [0.9, 0.1, 0, 0], T: 400, P: 101.325 }).phases.map(p => p.type), ["vapour", "solid"], "boiled dry, since step E8");
  const potash = solution({ KOH: 6 }); refused(() => potash.sys.flash({ z: potash.z, T: 460, P: 101.325 }), "OUT_OF_RANGE", /so much water would leave/);
  refused(() => salt.flash({ z: [0.95, 0.05, 0, 0], T: 260, P: 101.325 }), "OUT_OF_RANGE", /0 to 200 °C/);
  refused(() => salt.flash({ z: [0.95, 0.05, 0, 0], P: 101.325, VF: 0.96 }), "BAD_INPUT", /Sodium chloride stays in the liquid/);
  refused(() => salt.txy(101.325), "NOT_AVAILABLE", /T-x-y diagram is not available/);
  refused(() => system({ components: ["water", "NaCl"], model: "PITZER", vapour: "PR" }), "NOT_AVAILABLE", /ideal-gas vapour/);
  refused(() => system({ components: ["ethanol", "NaCl"], model: "PITZER" }), "BAD_INPUT", /needs water/);
  const soda = solution({ NaHCO3: 0.5 }); refused(() => soda.sys.flash({ z: soda.z, P: 101.325, VF: 0.1 }), "NOT_AVAILABLE", /give off Carbon dioxide.*Na2CO3 \+ CO2 \+ H2O/);
  const written = solution({ Na2CO3: 0.25, CO2: 0.25 }); assert.ok(written.sys.flash({ z: written.z, P: 101.325, VF: 0.1 }).phases[0].composition[2] > 0.01, "the same atoms with CO2 named");
  assert.match(cannotDescribe("PITZER", system({ components: ["water", "mdea", "carbon dioxide"], model: "PITZER" }), [90, 5, 5]).reason, /step E6/);
  const hot = solution({ KOH: 5 }); withRangePolicy({ strictRanges: true }, () => refused(() => hot.sys.flash({ z: hot.z, P: 101.325, VF: 0 }), "OUT_OF_RANGE", /strict range mode/));
});

// ---- flowsheets ------------------------------------------------------------------------------------------------------------
const S = (id, a, b) => ({ id, from: a.includes(".") ? a : `${a}.out`, to: b.includes(".") ? b : `${b}.in` }), B = (id, type, spec) => ({ id, type, ...(spec ? { spec } : {}) });
const closed = r => { for (const v of Object.values(r.balance.material_kmol_h)) near(v, 0, 1e-6, "material"); near(r.balance.energy_kW, 0, 1e-5, "energy"); };

test("a flowsheet of brine: feed, mixer, pump, heater, drum, splitter, valve and a recycle", () => {
  const r = runFlowsheet({ components: ["water", "NaCl"], thermo: { model: "PITZER" }, blocks: [B("F", "feed", { flow_kg_h: { water: 900, NaCl: 100 }, T_K: 298.15, P_kPa: 150 }), B("M", "mixer"), B("P", "pump", { P_kPa: 200, efficiency: 0.7 }),
    B("H", "heater", { T_K: 370, dP_kPa: 0 }), B("D", "flash", { P_kPa: 50, VF: 0.3 }), B("X", "splitter", { fractions: ["rest", 0.3] }), B("V", "valve", { P_kPa: 45 }), B("P1", "product"), B("P2", "product")],
  streams: [S("S1", "F", "M"), S("S2", "M", "P"), S("S3", "P", "H"), S("S4", "H", "D"), S("STEAM", "D.vapour", "P1"), S("S6", "D.liquid", "X"), S("S7", "X", "V"), S("R", "X", "M"), S("S8", "V", "P2")] });
  closed(r);
  assert.equal(r.streams.STEAM.flow_kmol_h["sodium-chloride"], 0, "no salt in the steam"); assert.ok(r.streams.S8.VF > 0, "the valve flashes"); assert.ok(r.streams.S6.phases[0].aqueous.pH > 5);
  near(r.streams.S7.flow_kmol_h["sodium-chloride"], 100 / 58.4428, 1e-6, "all the salt leaves");
});

test("the example: brine in an evaporator, its boiling-point rise beside the U.S. Geological Survey's table", () => {
  const project = read("examples/brine-evaporator.chepta.json"), r = runFlowsheet(readProject(project).flowsheet ?? project.flowsheet);
  closed(r);
  // Haas 1976, tables 1 and 17: 25 % NaCl has 0.950 bar at 105 °C and 1.128 bar at 110 °C, water 1.013 bar at 100 °C
  const T = 105 + 5 * Math.log(1.01325 / 0.95) / Math.log(1.128 / 0.95);
  near(r.streams.BRINE.T_K - 273.15, T, 0.1, "boiling point of 25 % brine"); near(r.blocks.find?.(b => b.id === "EV1")?.state.BPR_K[0] ?? r.blocks.EV1.state.BPR_K[0], T - 100, 0.1, "boiling-point rise");
  near(r.streams.STEAM.mass_kg_h, 6000, 1e-3, "steam"); near(r.streams.WARM.T_K, 318.15, 1e-6, "the feed is heated by the product");
});

const PZ = { method: { model: "PITZER" } };
const beside = (model, own = {}, salt = true) => ({ components: ["ethanol", "water", ...(salt ? ["NaCl"] : [])], thermo: { model }, blocks: [B("F", "feed", { flow_kmol_h: { water: 60, ethanol: 40 }, T_K: 330, P_kPa: 101.325 }),
  B("C", "column", { mode: "rigorous", stages: 12, feed_stage: 7, P_kPa: 101.325, reflux_ratio: 2, distillate_kmol_h: 42, condenser: "total" }), B("D", "product"), B("B", "product"),
  ...(salt ? [B("G", "feed", { flow_kmol_h: { water: 90, NaCl: 6 }, T_K: 300, P_kPa: 101.325, ...PZ }), B("E", "evaporator", { P_kPa: [60, 20], steam_P_kPa: 200, product_mass_fraction: { NaCl: 0.24 }, ...PZ }), B("P2", "product"), B("P3", "product"), B("P4", "product")] : [])],
streams: [S("a", "F", "C"), S("d", "C.distillate", "D"), S("b", "C.bottoms", "B"), ...(salt ? [S("c", "G", "E"), S("e", "E.product", "P2"), S("f", "E.vapour", "P3"), S("g", "E.condensate", "P4")] : [])], ...own });

test("a salt section in Pitzer beside a column in NRTL or Peng–Robinson: the column gives the digits it gives without salts", () => {
  for (const model of ["NRTL", "PR"]) {
    const with_ = runFlowsheet(beside(model)), without = runFlowsheet(beside(model, {}, false));
    closed(with_);
    for (const id of ["a", "d", "b"]) { near(with_.streams[id].T_K, without.streams[id].T_K, 1e-9, `${model} ${id}`); near(with_.streams[id].H_kW, without.streams[id].H_kW, 1e-6, `${model} ${id}`); }
    assert.ok(with_.streams.e.phases[0].aqueous && with_.streams.e.method.model === "PITZER");
  }
  // every activity model and equation of state: the flash of the molecules alone
  for (const [model, extra] of [["NRTL", {}], ["UNIQUAC", {}], ["WILSON", {}], ["MOD-UNIFAC-2", {}], ["ideal", {}], ["PR", {}], ["SRK", { mixing: "MHV1" }]]) {
    const a = system({ components: ["ethanol", "water", "NaCl"], model, ...extra }), b = system({ components: ["ethanol", "water"], model, ...extra }), p = a.flash({ z: [0.4, 0.6, 0], T: 354, P: 101.325 }), q = b.flash({ z: [0.4, 0.6], T: 354, P: 101.325 });
    assert.equal(p.H_J_mol, q.H_J_mol, model); assert.deepEqual(p.phases.map(x => x.composition.slice(0, 2)), q.phases.map(x => x.composition), model); assert.ok(p.phases.every(x => x.composition.length === 3 && x.composition[2] === 0));
    refused(() => a.flash({ z: [0.4, 0.5, 0.1], T: 354, P: 101.325 }), "NOT_AVAILABLE", /Sodium chloride is a salt.*knows whole molecules only/);
  }
});

test("a salt where it cannot go is refused before the solve, naming the unit and what to do", () => {
  const say = f => { let e; try { runFlowsheet(f); } catch (x) { e = x; } assert.ok(e, "refused"); return e.message; };
  const one = (model, type, spec, comps = ["water", "NaCl"], flows = { water: 90, NaCl: 5 }) => ({ components: comps, thermo: { model }, blocks: [B("F", "feed", { flow_kmol_h: flows, T_K: 320, P_kPa: 101.325 }), B("U", type, spec), B("P", "product")], streams: [S("s", "F", "U"), S("p", type === "column" ? "U.distillate" : "U", "P")] });
  assert.match(say(one("NRTL", "heater", { T_K: 330 })), /Heater \/ cooler U: .*Sodium chloride is a salt.*use the method for salts in water in this unit/s);
  assert.match(say(one("PITZER", "column", {})), /Column U: Pitzer \(salts in water\) does not work in this unit yet: distillation, absorption and stripping with salts come later/);
  assert.match(say(one("PITZER", "gibbs-reactor", {})), /U: .*count them twice.*use a mixer, or an equilibrium reactor/s);   // the other reactors calculate since step E7: test/ion-reactions.test.js
  assert.match(say(one("PITZER", "heater", { T_K: 330 }, ["water", "NaCl", "ethanol"], { water: 90, NaCl: 5, ethanol: 5 })), /Ethanol is 5 mol % of the stream/);
});

test("brine inside calculated tubes: calculated with the density, viscosity and heat conductivity of the solution, or with the person's own values", () => {
  const go = properties => runFlowsheet({ components: ["water", "NaCl"], thermo: { model: "PITZER" },
    blocks: [{ id: "A", type: "feed", spec: { flow_kmol_h: { water: 1000, NaCl: 50 }, T_K: 300, P_kPa: 400 } }, { id: "P", type: "product" },
      { id: "H", type: "heater", spec: { T_K: 350, sizing: { utility: { kind: "steam", P_kPa: 400 }, arrangement: "shell-and-tube", U: { film: { utility: { h: 8000 }, wall: { material: "stainless-304" },
        process: { tubeSide: { tubes: { D_i_m: 0.0157, D_o_m: 0.01905, per_pass: 28, passes: 4 }, ...(properties ? { properties } : {}) } } } } } } }],
    streams: [{ id: "1", from: "A.out", to: "H.in" }, { id: "2", from: "H.out", to: "P.in" }] });
  // since decision 2026-12-31-04; before, it was refused without the person's own values. 14 % NaCl, 27 to 77 °C
  const area = r => r.blocks.H.sizing.area_m2, own = go({ rho_kg_m3: 1100, mu_Pa_s: 0.0009, k_W_mK: 0.6 }), calculated = go(null);
  assert.ok(area(calculated) > 0 && Math.abs(area(calculated) / area(own) - 1) < 0.15, `${area(calculated)} beside ${area(own)}`);
  assert.ok(JSON.stringify(go({ rho_kg_m3: 1100, mu_Pa_s: 0.0009, k_W_mK: 0.6 })).includes("area_m2"));   // the three values are round numbers, not data
});

test("a project with salts: format 15, saved and opened; the request, the text and the assistant's tool", () => {
  const project = read("examples/brine-evaporator.chepta.json"), check = checkProject(project); assert.ok(check.ok, JSON.stringify(check.problems));
  const again = projectOf(stateFromProject(readProject(project))); assert.equal(again.fugacity_project, 15); assert.equal(again.flowsheet.thermo.model, "PITZER");
  assert.equal(checkProject({ ...project, fugacity_project: 14 }).ok, false);
  const r = flashSolution({ molality: { NaCl: 5 }, P_kPa: 101.325, VF: 0 }); near(r.boiling_point_rise_K, 5.91, 0.02, "boiling-point rise of 5 mol/kg NaCl");
  assert.match(flashSolutionText(r), /boils 5\.9\d K above pure water[\s\S]*pH 5\.79[\s\S]*Na\+/);
  const q = run({ capability: "flash_solution", input: { molality: { NaOH: 3, CO2: 2 }, T_K: 363.15, P_kPa: 101.325 } }); assert.equal(q.outcome, "ok"); near(q.value.liquid.pH, 9.07, 0.01, "pH"); assert.ok(q.qualifications.warnings.length);
  assert.equal(run({ capability: "flash_solution", input: { molality: { NaCl: 3 }, T_K: 400, P_kPa: 101.325 } }).outcome, "ok"); assert.equal(run({ capability: "flash_solution", input: { molality: { NaCl: 3 }, T_K: 400 } }).outcome, "invalid_input");
});
