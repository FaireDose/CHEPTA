// Salts in water with methanol and ethanol, electrolyte NRTL (decision 2026-12-31-05): against a second calculation in Python (validation/fixtures/enrtl_alcohol.json, made by
// validation/python/reference_enrtl_alcohol.py), measured values, its two limits (no salt, no alcohol) and itself. The method is "ENRTL" on purpose: docs/METHOD_SELECTION.md, rule 5.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ionModel } from "../src/thermo/electrolyte/model.js";
import { alcoholPairs } from "../src/thermo/electrolyte/alcohols.js";
import { system } from "../src/system.js";
import { runFlowsheet } from "../src/flowsheet/document.js";

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} (allowed ${tol})`);
const refused = (fn, code, words) => assert.throws(fn, e => { assert.equal(e.code, code, e.message); assert.match(e.message, words); return true; });
const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const MW = { methanol: 0.03204186, ethanol: 0.04606844 }, W = 0.018015268, R = 8.314462618;
const share = v => { const s = v.reduce((a, b) => a + b, 0); return v.map(x => x / s); };
/** Water, alcohols (mole fractions without the salt) and salts (mol per kg of water and alcohol) as a system and its composition. */
function mix(x, m, model = "ENRTL") {
  const s = Object.keys(x), w = 1 - Object.values(x).reduce((a, b) => a + b, 0), kg = w * W + s.reduce((a, k) => a + x[k] * MW[k], 0);
  return { sys: system({ components: ["water", ...s, ...Object.keys(m)], model }), z: share([w, ...Object.values(x), ...Object.values(m).map(v => v * kg)]), kg };
}
const liquidOf = r => r.phases.find(p => p.type === "liquid");

test("the second calculation in Python: activities, heats and boiling points", () => {
  const f = read("validation/fixtures/enrtl_alcohol.json");
  assert.ok(f.cases.length >= 8);
  for (const c of f.cases) {
    const s = Object.keys(c.x), w = 1 - Object.values(c.x).reduce((a, b) => a + b, 0), kg = w * W + s.reduce((a, k) => a + c.x[k] * MW[k], 0), ions = Object.keys(c.ions), what = `${c.salt} with ${s.join(" and ")}`;
    const m = [...s.map(k => c.x[k] / (w * W)), ...ions.map(i => c.ions[i] * c.m * kg / (w * W))], r = ionModel("ENRTL", [...s.map(k => `solvent ${k}`), ...ions]).evaluate(c.T_K, m, { derivatives: true });
    const activity = i => r.lnGamma[i] + Math.log(m[i]);
    near(r.lnWater, c.ln_water, 2e-5, `${what}, water`);
    s.forEach((k, i) => near(activity(i), c.ln_alcohol[k], 2e-5, `${what}, ${k}`));
    near(ions.reduce((a, i, k) => a + c.ions[i] * activity(s.length + k), 0), c.ln_salt, 3e-4, `${what}, the salt`);
    let h = w * r.dlnWater_dT; m.forEach((v, i) => { h += v * w * W * r.dlnGamma_dT[i]; });
    near(-R * c.T_K ** 2 * h, c.heat, 0.2, `${what}, heat, J/mol`);
  }
  for (const b of f.boiling_101kPa) { const { sys, z } = mix(b.x, { [b.salt]: b.m }); near(sys.flash({ z, P: 101.325, VF: 0 }).T, b.T_K, 0.01, `${b.salt}, boiling point`); }
});

test("the derivatives, Gibbs-Duhem, and no jump where the alcohol disappears", () => {
  const ids = ["solvent ethanol", "Na+", "K+", "Cl-", "SO4-2"], M = ionModel("ENRTL", ids), plain = ionModel("ENRTL", ids.slice(1)), m = [30, 1.5, 0.6, 1.3, 0.4], T = 330, a = M.evaluate(T, m, { derivatives: true });
  for (let j = 0; j < 5; j++) {
    const h = 1e-5 * m[j], p = M.evaluate(T, m.map((v, i) => (i === j ? v + h : v))), q = M.evaluate(T, m.map((v, i) => (i === j ? v - h : v)));
    for (let i = 0; i < 5; i++) near(a.dlnGamma_dm[i][j], (p.lnGamma[i] - q.lnGamma[i]) / 2 / h, 1e-6, `${ids[i]} by ${ids[j]}`);
    near(1 + m.reduce((s, v, i) => s + v * a.dlnGamma_dm[i][j], 0) + a.dlnWater_dm[j] / W, 0, 1e-9, `Gibbs-Duhem by ${ids[j]}`);
  }
  const p = M.evaluate(T + 0.02, m), q = M.evaluate(T - 0.02, m);
  for (let i = 0; i < 5; i++) near(a.dlnGamma_dT[i], (p.lnGamma[i] - q.lnGamma[i]) / 0.04, 1e-6, `${ids[i]} by the temperature`);
  const b = M.evaluate(T, [1e-9, ...m.slice(1)]), c = plain.evaluate(T, m.slice(1));
  near(b.lnWater, c.lnWater, 1e-9, "water without alcohol"); c.lnGamma.forEach((v, i) => near(b.lnGamma[i + 1], v, 1e-8, `${ids[i + 1]} without alcohol`));
});

test("without salt it is CHEPTA's NRTL pair: the same flash, enthalpy and azeotrope", () => {
  for (const al of ["ethanol", "methanol"]) {
    const a = system({ components: ["water", al, "NaCl"], model: "ENRTL" }), b = system({ components: ["water", al], model: "NRTL" });
    for (const x of [0.02, 0.3, 0.883, 0.97]) for (const given of [{ P: 101.325, VF: 0 }, { P: 101.325, VF: 0.4 }, { P: 101.325, VF: 1 }, { P: 101.325, T: 300 }]) {
      const p = a.flash({ z: [1 - x, x, 0], ...given }), q = b.flash({ z: [1 - x, x], ...given });
      near(p.T, q.T, 1e-5, `${al} ${x}, T`); near(p.VF, q.VF, 1e-6, `${al} ${x}, vapour`); near(p.H_J_mol, q.H_J_mol, 0.05, `${al} ${x}, enthalpy`);
    }
  }
});

test("no jump at the old limit of 1 mol % of alcohol", () => {
  for (const [salt, n] of [["NaCl", 0.05], ["NaCl", 0.12], ["KNO3", 0.03], ["HCl", 0.05]]) for (const al of ["ethanol", "methanol"]) {
    const s = system({ components: ["water", al, salt], model: "ENRTL" }), at = x => { const r = s.flash({ z: share([1 - x, x, n]), P: 101.325, VF: 0.001 }); return [r.T, r.phases.find(p => p.type === "vapour").composition[1]]; };
    const [a, b, c] = [0.0098, 0.00999, 0.01001].map(at);
    for (const k of [0, 1]) near(c[k] - b[k], (b[k] - a[k]) * 2e-5 / 1.9e-4, k ? 1e-4 : 3e-3, `${salt} with ${al}, ${k ? "vapour" : "boiling point"}`);
  }
});

test("measured values: average errors of pressure and vapour, and what the salt does", () => {
  const { sets } = read("validation/data/electrolytes/salts_with_alcohol.json"), mean = a => a.reduce((s, v) => s + Math.abs(v), 0) / a.length;
  const limits = { je049783k: [0.05, 0.03], mishima1987: [0.04, 0.035], matsuyama1995: [0.06, 0.025], magalhaes2014: [0.03, 0.07], ohe1971: [0.055, 0.032] };
  for (const s of sets.filter(q => limits[q.source] && (q.kind === "vle" || q.kind === "vle4"))) {
    const four = s.kind === "vle4", P = [], Y = [], id = s.salt === "KCH3COO" ? "CH3COOK" : s.salt === "NaCH3COO" ? "CH3COONa" : s.salt;
    for (const r of s.rows) {
      const { sys, z } = four ? mix({ methanol: r[1], ethanol: r[2] }, { [id]: r[3] }) : mix({ [s.alcohol]: r[1] }, { [id]: r[2] }), b = sys.bubbleP(z, r[0]);
      P.push(Math.log(b.P / r[four ? 4 : 3])); Y.push(b.y[four ? 2 : 1] - r[four ? 6 : 4]);
    }
    assert.ok(mean(P) < limits[s.source][0] && mean(Y) < limits[s.source][1], `${s.source}: ln P ${mean(P).toFixed(4)}, y ${mean(Y).toFixed(4)}`);
  }
});

test("NaCl and KCl fall out when ethanol is added, near the measured solubility", () => {
  // je049782s (ThermoML): 298 K; mol per kg of water and ethanol
  for (const [salt, T, x, m] of [["NaCl", 298.15, 0.01942, 5.521], ["NaCl", 298.1, 0.08996, 3.95], ["NaCl", 323.25, 0.08996, 4.183], ["KCl", 298.15, 0.041641, 3.629]]) {
    const { sys, z } = mix({ ethanol: x }, { [salt]: 1.5 * m }), l = liquidOf(sys.flash({ z, T, P: 101.325 })).composition;
    near(Math.log(l[2] / (l[0] * W + l[1] * MW.ethanol) / m), 0, 0.06, `${salt} beside ${x} ethanol at ${T} K`);
  }
  // 100 mol of water with 10 of NaCl and 60 of ethanol in a mixer: nearly half of the salt falls out (the mixer is 14 °C warmer than before 2027-01-01, when the pair had no heats)
  const r = runFlowsheet({ components: ["water", "ethanol", "NaCl"], thermo: { model: "ENRTL" }, blocks: [{ id: "B", type: "feed", spec: { flow_kmol_h: { water: 100, NaCl: 10 }, T_K: 298.15, P_kPa: 101.325 } },
    { id: "E", type: "feed", spec: { flow_kmol_h: { ethanol: 60 }, T_K: 298.15, P_kPa: 101.325 } }, { id: "M", type: "mixer" }, { id: "P", type: "product" }],
  streams: [{ id: "1", from: "B.out", to: "M.in" }, { id: "2", from: "E.out", to: "M.in" }, { id: "3", from: "M.out", to: "P.in" }] });
  const s = system({ components: ["water", "ethanol", "NaCl"], model: "ENRTL" }).flash({ z: share([100, 60, 10]), T: r.streams["3"].T_K, P: 101.325 }), solid = s.phases.find(p => p.type === "solid");
  assert.ok(solid.fraction * 170 / 10 > 0.25 && solid.fraction * 170 / 10 < 0.8, `${solid.fraction * 17} of the salt`);
  assert.ok(s.warnings.some(w => /one measured set finds/.test(w)) && !s.warnings.some(w => /heat of mixing/.test(w)));
  const cold = system({ components: ["water", "methanol", "NaCl"], model: "ENRTL" }).flash({ z: share([100, 60, 1]), T: 298.15, P: 101.325 });
  assert.ok(cold.warnings.some(w => /heat of mixing water with methanol/.test(w)), "the methanol pair still has no heats");
});

test("found again from its enthalpy, and the heat capacity stays physical", () => {
  for (const [x, m] of [[{ ethanol: 0.3 }, { NaCl: 1 }], [{ methanol: 0.4 }, { CaCl2: 1 }], [{ ethanol: 0.2, methanol: 0.1 }, { KCl: 0.5 }], [{ ethanol: 0.8 }, { CH3COOK: 0.4 }]]) {
    const { sys, z } = mix(x, m);
    for (const given of [{ T: 300 }, { VF: 0 }, { VF: 0.3 }]) { const a = sys.flash({ z, P: 101.325, ...given }), b = sys.flash({ z, P: 101.325, H: a.H_J_mol }); near(b.T, a.T, 1e-4, JSON.stringify([x, m, given])); near(b.VF, a.VF, 1e-5, "vapour"); }
    const M = z.reduce((s, v, i) => s + v * sys.MW[i], 0);
    for (let T = 285; T < 370; T += 10) { const cp = (sys.enthalpy("liquid", T + 1, 101.325, z) - sys.enthalpy("liquid", T - 1, 101.325, z)) / 2 / M; assert.ok(cp > 1.8 && cp < 4.6, `heat capacity ${cp} at ${T} K`); }
  }
});

test("no flash and no refusal takes long, and vapour with strong salt is found again", () => {
  // once 3 to 90 s: searches that got nowhere went on (kmol of salt per 1000 kg of water and alcohol). 0.1 to 0.8 s now; 6 s leaves room for a loaded machine
  const cases = [["Na2SO4", 4.63, { ethanol: 0.071 }, 297.2], ["Na2CO3", 2.49, { ethanol: 0.463 }, 359.3], ["Na2CO3", 1.18, { methanol: 0.829 }, 349], ["Na2SO4", 3.29, { ethanol: 0.221 }, 310.7], ["Na2CO3", 2.99, { ethanol: 0.096 }, 282],
    ["NaOH", 2.53, { ethanol: 0.478 }, 359.7], ["MgCl2", 1.34, { ethanol: 0.2 }, 363.15], ["CaCl2", 0.39, { ethanol: 0.917 }, 357.15]];
  let found = 0;
  for (const [salt, m, x, T] of cases) {
    const { sys, z } = mix(x, { [salt]: m }), what = `${salt} ${m}, ${JSON.stringify(x)}, ${T} K`;
    const timed = given => { const t = performance.now(); try { return sys.flash({ z, P: 101.325, ...given }); } catch (e) { assert.ok(e.code, e.stack); return null; } finally { const s = (performance.now() - t) / 1000; assert.ok(s < 6, `${what}, ${Object.keys(given)}: ${s.toFixed(1)} s`); } };
    const a = timed({ T }); if (!a) continue;
    found++;
    const b = timed({ H: a.H_J_mol }); assert.ok(b, `${what}: from its enthalpy`); near(b.T, T, 1e-3, what); near(b.VF, a.VF, 1e-4, `${what}, vapour`);
    if (a.VF > 0 && liquidOf(a)) { const c = timed({ VF: a.VF }); assert.ok(c, `${what}: from its vapour fraction`); near(c.T, T, 1e-3, `${what}, by VF`); }
  }
  assert.ok(found >= 6, `${found} calculate`);
});

test("one answer where the equations of strong CaCl2 have two: more heat is always hotter and drier", () => {
  const { sys, z } = mix({ ethanol: 0.625 }, { CaCl2: 0.36 }); let last = null;
  for (let T = 354; T <= 366; T++) { const r = sys.flash({ z, T, P: 101.325 }), x = liquidOf(r).composition; if (last) assert.ok(r.VF > last.VF && r.VF - last.VF < 0.1 && r.H_J_mol > last.H_J_mol, `${T} K`); assert.ok(x[1] / (x[0] + x[1]) > 0.2, "ethanol stays in the liquid"); last = r; }
});

test("potassium acetate and CaCl2 take the azeotrope of ethanol and water away, as measured", () => {
  // Matsuyama 1995, Table 1: at 298.15 K and 90 mol % ethanol the vapour stays richer than the liquid from 5 % by mass on
  for (const ws of [0.05, 0.1, 0.15]) { const { sys, z } = mix({ ethanol: 0.9 }, { CH3COOK: ws / (1 - ws) / 0.098142 }); assert.ok(sys.bubbleP(z, 298.15).y[1] > 0.915, `${ws}`); }
  const { sys, z } = mix({ ethanol: 0.9 }, { CaCl2: 1 }); assert.ok(sys.bubbleP(z, 351).y[1] > 0.93);
});

test("a column with CaCl2 passes the azeotrope that it cannot pass without", () => {
  const doc = read("examples/ethanol-calcium-chloride.chepta.json").flowsheet, r = runFlowsheet(doc), d = r.streams.TOP.flow_kmol_h, b = r.streams.BACK.flow_kmol_h, purity = d.ethanol / (d.ethanol + d.water);
  assert.ok(purity > 0.96 && purity < 0.985, `${purity}`); assert.equal(d["calcium-chloride"], 0);   // measured at total reflux with 20 to 25 % CaCl2: 96.5 to 97.2 mol % (Hashitani 1968, Table 4)
  near(b["calcium-chloride"], 3, 1e-9, "the salt comes back");
  const none = structuredClone(doc); none.blocks.find(q => q.id === "SALT").spec.flow_kmol_h["calcium-chloride"] = 0; none.blocks.find(q => q.id === "E1").spec.T_K = 368;
  const p = runFlowsheet(none).streams.TOP.flow_kmol_h; assert.ok(p.ethanol / (p.ethanol + p.water) < 0.86, "without the salt it stays below the azeotrope");
});

test("what it cannot do: refused, with what to do", () => {
  const go = (x, m, T = 298.15, P = 101.325) => { const { sys, z } = mix(x, m); return sys.flash({ z, T, P }); };
  refused(() => go({ ethanol: 0.08 }, { KNO3: 1 }), "OUT_OF_RANGE", /no measured values of K\+ with NO3- with Ethanol.*Known salts with ethanol: .*NaCl.*What to do/s);
  assert.ok(go({ ethanol: 0.04 }, { KNO3: 1 }).warnings.some(w => /is an estimate from a similar salt/.test(w)));
  refused(() => go({ ethanol: 0.9 }, { NH4Cl: 0.01 }), "OUT_OF_RANGE", /ammonium chloride dissolves beside 90 mol % of ethanol is not in the data/);
  refused(() => go({ ethanol: 0.15 }, { "(NH4)2SO4": 2 }), "PHASE_SPLIT", /split into two.*What to do/);          // measured: two liquids (je400453b)
  assert.equal(go({ ethanol: 0.05 }, { "(NH4)2SO4": 0.5 }).phases.length, 1);
  refused(() => go({ ethanol: 0.05 }, { CaCl2: 6.2 }, 315), "OUT_OF_RANGE", /known as one liquid at every composition/);   // no ethanol vapour far below its boiling point
  refused(() => go({ ethanol: 0.3 }, { NaCl: 0.5, CO2: 0.3 }), "OUT_OF_RANGE", /carbon dioxide.*beside 30 mol % of ethanol/s);
  const w = go({ ethanol: 0.3 }, { NaCl: 0.5 }); assert.equal(liquidOf(w).aqueous.pH, null); assert.match(liquidOf(w).aqueous.pH_note, /no pH/);
  // Pitzer keeps its 1 mol % and names the method that takes this mixture
  const { sys, z } = mix({ ethanol: 0.1 }, { NaCl: 1 }, "PITZER"); refused(() => sys.flash({ z, T: 300, P: 101.325 }), "NOT_AVAILABLE", /Electrolyte NRTL/);
});

test("one place says how far each salt goes; every pair has its numbers, range and source", () => {
  for (const p of alcoholPairs()) {
    assert.ok(p.x_max > 0 && p.x_max <= 1 && p.I_max > 0 && p.T_K.length === 2 && p.source_ids.length, `${p.salt} ${p.alcohol}`);
    for (const k of ["tau_sca", "tau_cas", "t1", "t2"]) assert.ok(p[k].every(Number.isFinite), `${p.salt} ${k}`);
  }
  const known = new Set(Object.keys(read("src/data/sources.json").sources));
  for (const p of alcoholPairs()) for (const id of p.source_ids) assert.ok(known.has(id), id);
  for (const a of Object.values(read("src/data/enrtl-alcohol.json").solvents)) for (const id of a.eps_source_ids) assert.ok(known.has(id), id);
});
