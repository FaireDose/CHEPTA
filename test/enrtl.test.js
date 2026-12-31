// Electrolyte NRTL with bound water (proposal 0035, step E11): against a second calculation in Python (validation/fixtures/enrtl.json, made by
// validation/python/reference_enrtl.py), measured values that no fit used, and itself. The method is "ENRTL" on purpose: docs/METHOD_SELECTION.md, rule 5.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ionModel } from "../src/thermo/electrolyte/model.js";
import { species } from "../src/thermo/electrolyte/ions.js";
import { system } from "../src/system.js";
import { runFlowsheet } from "../src/flowsheet/document.js";
import { cannotDescribe, unitNotYet } from "../src/thermo/method-scope.js";
import { strongHeat } from "../src/thermo/electrolyte/strong.js";
import { flashSolution } from "../src/equilibrium/solution-flash.js";
import { saltSolubility } from "../src/equilibrium/salt-solubility.js";
import { run } from "../src/api/dispatcher.js";
import { projectOf, readProject, stateFromProject } from "../src/ui/project.js";
import { modelPicker, kindChoice, columnMethod } from "../src/ui/model-picker.js";
import { calculate, deviation, measuredBrines, solution, useModel } from "./helpers/brines.js";
import { dilution, neutralisation, spread } from "./helpers/heats.js";
import { strong } from "../validation/enrtl_table.mjs";

useModel("ENRTL");
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} (allowed ${tol})`);
const refused = (fn, code, words) => assert.throws(fn, e => { assert.equal(e.code, code, e.message); assert.match(e.message, words); return true; });
const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const MW = 0.018015268, R = 8.314462618, gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** ln of the activity of one mole of a neutral pair of ions. */
const pairActivity = (ids, m, r, c, a) => { const i = ids.indexOf(c), j = ids.indexOf(a), zc = species(c).charge, za = -species(a).charge, g = gcd(zc, za); return za / g * (r.lnGamma[i] + Math.log(m[i])) + zc / g * (r.lnGamma[j] + Math.log(m[j])); };

test("the second calculation in Python: activities, heats and boiling points", () => {
  const f = read("validation/fixtures/enrtl.json");
  for (const c of f.solutions) {
    const ids = Object.keys(c.molality), m = Object.values(c.molality), r = ionModel("ENRTL", ids).evaluate(c.T_K, m, { derivatives: true }), what = `${JSON.stringify(c.molality)} at ${c.T_K} K`;
    near(r.lnWater, c.ln_water, 2e-6, `${what}, water`);
    for (const [k, v] of Object.entries(c.ln_pairs)) near(pairActivity(ids, m, r, ...k.split(" ")), v, 6e-5, `${what}, ${k}`);
    near(-R * c.T_K ** 2 * (m.reduce((s, v, i) => s + v * r.dlnGamma_dT[i], 0) + r.dlnWater_dT / MW), c.heat_J_kg, 12, `${what}, heat, J per kg of water`);
  }
  for (const b of f.boiling) { const { sys, z } = solution({ [b.salt]: b.molality }, []), r = sys.bubbleT(z, 101.325); near(r.T, b.T_K, 0.003, `${b.salt} ${b.molality}`); near(r.y[1], b.y_acid, 3e-5, `${b.salt} ${b.molality}, vapour`); }
});

test("exact derivatives, the Gibbs-Duhem equation, and activity coefficients of 1 in very dilute water whatever the ions", () => {
  for (const [ids, m, T] of [[["H+", "Cl-"], [16, 16], 298.15], [["Na+", "OH-"], [25, 25], 410], [["Ca+2", "Cl-"], [6, 12], 320], [["Na+", "K+", "Cl-", "SO4-2"], [2, 3, 3, 1], 330], [["H+", "Na+", "HSO4-", "SO4-2", "Cl-"], [9, 1, 5, 2, 1], 350],
    [["Na+", "Mg+2", "Cl-", "CO2"], [2, 1, 4, 0.1], 310], [["H+", "NO3-", "Cl-"], [20, 16, 4], 380]]) {
    const M = ionModel("ENRTL", ids), r = M.evaluate(T, m, { derivatives: true }), what = ids.join();
    ids.forEach((_, j) => {
      const d = m[j] * 1e-4, at = s => M.evaluate(T, m.map((v, k) => (k === j ? v + s * d : v))), a = at(1), b = at(-1);
      ids.forEach((__, i) => { near((a.lnGamma[i] - b.lnGamma[i]) / (2 * d), r.dlnGamma_dm[i][j], 1e-6 * (1 + Math.abs(r.dlnGamma_dm[i][j])), `${what}, ${i} by ${j}`); near(r.dlnGamma_dm[i][j], r.dlnGamma_dm[j][i], 1e-12, `${what}, symmetric`); });
      near((a.lnWater - b.lnWater) / (2 * d), r.dlnWater_dm[j], 1e-7, `${what}, water by ${j}`);
      near(ids.reduce((s, __, i) => s + m[i] * r.dlnGamma_dm[i][j], 1) + r.dlnWater_dm[j] / MW, 0, 1e-9, `${what}, Gibbs-Duhem`);
    });
    const a = M.evaluate(T + 0.02, m), b = M.evaluate(T - 0.02, m);
    ids.forEach((_, i) => near((a.lnGamma[i] - b.lnGamma[i]) / 0.04, r.dlnGamma_dT[i], 1e-7, `${what}, ${i} by T`)); near((a.lnWater - b.lnWater) / 0.04, r.dlnWater_dT, 1e-7, `${what}, water by T`);
    M.evaluate(T, m.map(v => v * 1e-10)).lnGamma.forEach(v => near(v, 0, 1e-3, `${what}, dilute`));
  }
});

test("the measured activities at 25 °C, to the strongest solution of each table", () => {
  const t = read("validation/data/electrolytes/strong_activity_25C.json").salts;
  for (const [salt, water, gamma] of [["HCl", 0.7, 2.5], ["HNO3", 0.7, 4.2], ["NaOH", 2, 4.2], ["KOH", 0.15, 0.8], ["LiCl", 1.2, 3.8], ["CaCl2", 1, 6.6], ["H2SO4", 3.5, 3.1], ["NaNO3", 2.4, 8.7], ["NH4NO3", 0.8, 2.8]]) for (const [m, phi, g] of t[salt].rows) {
    const { sys, z } = solution({ [salt]: m }, []), a = sys.aqueous(298.15, z), nu = { H2SO4: 3, CaCl2: 3 }[salt] ?? 2, of = id => a.species.find(s => s.id === id)?.activity ?? 0;
    near(Math.log(a.water_activity), -nu * m * MW * phi, water / 100, `${salt} ${m} mol/kg, water`);
    if (salt === "H2SO4" && m < 0.5) continue;   // the dilute part, where HSO4- splits: docs/models/electrolytes.md
    const p = { HCl: ["H+", "Cl-"], HNO3: ["H+", "NO3-"], NaOH: ["Na+", "OH-"], KOH: ["K+", "OH-"], LiCl: ["Li+", "Cl-"], NaNO3: ["Na+", "NO3-"], NH4NO3: ["NH4+", "NO3-"] }[salt];
    const lng = p ? Math.log(of(p[0]) * of(p[1])) / 2 - Math.log(m) : salt === "CaCl2" ? (Math.log(of("Ca+2")) + 2 * Math.log(of("Cl-")) - Math.log(4)) / 3 - Math.log(m) : (Math.log(of("SO4-2")) + 2 * Math.log(of("H+")) - Math.log(4)) / 3 - Math.log(m);
    near(lng, Math.log(g), gamma / 100, `${salt} ${m} mol/kg, activity coefficient`);
  }
});

test("hot strong acid and caustic: vapour pressures, boiling points and azeotropes that no fit used", () => {
  const rows = strong().filter(r => r.use === "held back" && !r.refused), of = (s, what) => rows.filter(r => r.salt === s && r.what === what);
  const d = v => ({ average: v.reduce((a, x) => a + Math.abs(x), 0) / v.length, largest: Math.max(...v.map(Math.abs)) });
  // per cent of the pressure of water and of the acid: average, largest (rounded up from what came out on 2026-12-31)
  for (const [s, n, top, w1, w2, a1, a2] of [["HCl", 26, 99, 1.2, 3, 6.3, 32], ["HNO3", 20, 38, 8, 26, 13, 30], ["KOH", 15, 99, 3.5, 12, 0, 0], ["H2SO4", 20, 24, 3.4, 20, 0, 0], ["NaOH", 20, 20.1, 4, 15, 0, 0]]) {
    const q = of(s, "pressure").filter(r => r.m <= top), w = d(q.map(r => 100 * (r.cw / r.pw - 1)));
    assert.ok(q.length >= n, `${s}: ${q.length} points`); assert.ok(w.average <= w1 && w.largest <= w2, `${s}, water: ${w.average.toFixed(2)}, ${w.largest.toFixed(1)}`);
    if (a1) { const g = d(q.map(r => 100 * (r.ca / r.pa - 1))); assert.ok(g.average <= a1 && g.largest <= a2, `${s}, acid: ${g.average.toFixed(2)}, ${g.largest.toFixed(1)}`); }
  }
  // boiling points at 1 atm, K. NaOH of 49 %: 2.7 too high; 58 % H2SO4: 3.6. KCl of 37 %, KNO3 of 34 %, sodium acetate of 29 %: beyond the compared strength, where Pitzer's limit now holds (0.34, 0.4, 1.0)
  for (const [s, most] of [["HNO3", 1], ["NaOH", 3], ["KOH", 1.5], ["H2SO4", 4], ["NaCl", 0.2], ["KCl", 0.2], ["MgCl2", 0.5], ["Na2SO4", 0.2], ["NH4Cl", 0.2], ["Na2CO3", 0.85], ["KNO3", 1], ["CH3COONa", 1]]) for (const r of of(s, "boiling").filter(q => s !== "KOH" || q.m < 20)) near(r.calc, r.T, s === "KCl" && r.m > 6 ? 0.4 : most, `${s} ${r.percent.toFixed(1)} % boils`);
  // azeotropes at 1 atm. HCl: between the measured 6.82 mol/kg (x 0.1094, y 0.1014) and 7.16 (0.1143, 0.1251) at 108.55 °C, so 20.2 %; HNO3: 67.7 % and 122 °C between the rows of the table of 1928
  for (const [s, M, lo0, hi0, w, dw, T, dT] of [["HCl", 36.4609, 15, 25, 20.2, 0.3, 108.55, 0.15], ["HNO3", 63.0128, 60, 69.9, 67.7, 1.4, 122, 0.6]]) {
    let lo = lo0, hi = hi0, b = null;
    for (let k = 0; k < 30; k++) { const c = (lo + hi) / 2, { sys, z } = solution({ [s]: 1000 * c / (100 - c) / M }, []); b = sys.bubbleT(z, 101.325); if (b.y[1] < z[1]) lo = c; else hi = c; }
    near(lo, w, dw, `${s}, azeotrope, % by mass`); near(b.T - 273.15, T, dT, `${s}, azeotrope, °C`);
  }
});

test("weaker solutions: the measured sets of the Pitzer method, and heats", () => {
  const sets = new Map(measuredBrines().sets.map(s => [s.name, s]));
  for (const [name, average, largest] of [["NaCl, vapour pressure", 0.2, 0.7], ["NaCl with Na2SO4", 0.12, 0.4], ["NaCl, boiling brine", 0.3, 0.7], ["KOH, vapour", 1.7, 6.8], ["CaCl2, vapour", 2.7, 14], ["H2SO4", 1, 2], ["HCl, total", 1, 3], ["Salting out of CO2", 3.8, 8.5], ["CO2 over KCl", 5.6, 10.5]]) {
    const d = deviation(calculate([...sets].find(([n]) => n.startsWith(name))[1])); assert.ok(d.average <= average && Math.abs(d.largest) <= largest, `${name}: ${d.average.toFixed(2)}, ${d.largest.toFixed(1)}`);
  }
  for (const [s, top, average] of [["NaCl", 6, 0.05], ["HCl", 8, 0.1], ["NaOH", 8, 0.12], ["KOH", 8, 0.12], ["HNO3", 8, 0.3], ["H2SO4", 7, 0.5], ["CaCl2", 6.6, 0.5]]) { const d = spread(dilution(s, top)); assert.ok(d.average <= average, `heat of dilution of ${s}: ${d.average.toFixed(3)} kJ/mol`); }
  for (const r of neutralisation()) near(r.calculated, r.value, 0.4, `${r.acid} + ${r.base}, kJ/mol`);
});

test("strong solutions keep a sensible heat capacity, and nitric acid of 36 to 48 % its measured heat when hot", () => {
  for (const [s, ms] of [["HNO3", [8, 16, 29, 37]], ["NaOH", [8, 15, 25, 29]], ["H2SO4", [7, 14, 20, 27]], ["HCl", [10, 16]]]) for (const m of ms) for (const T of [285, 320, 360, 400]) {
    const { sys, z } = solution({ [s]: m }, []), g = z[0] * 18.015 + z[1] * sys.MW[1], cp = (sys.enthalpy("liquid", T + 0.5, 3000, z) - sys.enthalpy("liquid", T - 0.5, 3000, z)) / g;
    assert.ok(cp > 1.7 && cp < 4.1, `${s} ${m} mol/kg at ${T} K: ${cp.toFixed(2)} J/(g K)`);
  }
  // the table of strong feeds: measured heats of dilution and heat capacities at 25 °C (the Pitzer method is up to 25 J/g off: decision 2026-12-30-13)
  const q = strongHeat("nitric-acid");
  for (const w of [36, 40, 44, 48]) for (const t of [60, 75]) { const { sys, z } = solution({ HNO3: 1000 * w / (100 - w) / 63.0128 }, []), g = z[0] * 18.015268 + z[1] * 63.0128; near(sys.enthalpy("liquid", t + 273.15, 3000, z) / g, q.table(w, t + 273.15), 8, `HNO3 ${w} % at ${t} °C, J/g`); }
});

test("the heat capacity of every two salts together stays between 1.5 and 4.3 J/(g K), so an enthalpy has one temperature", () => {
  const salts = ["HCl", "HNO3", "H2SO4", "NaOH", "KOH", "NaCl", "KCl", "NaNO3", "KNO3", "Na2SO4", "K2SO4", "Na2CO3", "NaHCO3", "CaCl2", "K2CO3", "KHCO3", "LiCl", "MgCl2", "NH4Cl", "NH4NO3", "(NH4)2SO4", "Mg(NO3)2", "MgSO4", "NaBr", "KBr", "HBr", "LiNO3"];
  let n = 0;
  salts.forEach((a, i) => salts.slice(i + 1).forEach(b => {
    const sys = system({ components: ["water", a, b], model: "ENRTL", solids: [] });
    for (const g of [[450, 450], [450, 250], [250, 450], [100, 100]]) for (const T of [285, 330, 360]) {
      const v = [1000, ...g].map((x, k) => x / sys.MW[k]), t = v.reduce((x, y) => x + y), z = v.map(x => x / t); let cp;
      try { cp = (sys.flash({ z, T: T + 0.5, P: 2000 }).H_J_mol - sys.flash({ z, T: T - 0.5, P: 2000 }).H_J_mol) * t / (1000 + g[0] + g[1]); } catch (e) { assert.ok(["OUT_OF_RANGE", "MISSING_DATA", "NOT_AVAILABLE"].includes(e.code), e.stack); continue; }
      n++; assert.ok(cp > 1.5 && cp < 4.3, `${a} ${g[0]} + ${b} ${g[1]} in 1000 water at ${T} K: ${cp.toFixed(2)}`);
    }
  }));
  assert.ok(n > 2500, `${n} states`);
  // one enthalpy had two temperatures here: 337.77 and 316.45 K
  const s = system({ components: ["water", "HNO3", "KNO3"], model: "ENRTL" }), v = [1000, 269.386, 367.004].map((x, k) => x / s.MW[k]), t = v.reduce((x, y) => x + y), z = v.map(x => x / t);
  near(s.flash({ z, P: 200, H: s.flash({ z, T: 337.767, P: 200 }).H_J_mol }).T, 337.767, 1e-5, "HNO3 + KNO3 from H");
});

test("every flash of a strong solution is found again from its enthalpy, vapour fraction and entropy", () => {
  let n = 0;
  for (const m of [{ HCl: 7 }, { HCl: 16 }, { HNO3: 15 }, { HNO3: 29 }, { NaOH: 25 }, { KOH: 18 }, { H2SO4: 20 }, { H2SO4: 26 }, { HCl: 8, HNO3: 4 }, { NaOH: 12, NaCl: 1 }, { NaOH: 12, HCl: 3 }]) for (const T of [300, 360, 395]) for (const P of [20, 101.325]) {
    const { sys, z } = solution(m); let r;
    try { r = sys.flash({ z, T, P }, { entropy: true }); } catch (e) { assert.equal(e.code, "OUT_OF_RANGE", e.stack); continue; }
    z.forEach((v, i) => near(r.phases.reduce((a, p) => a + p.fraction * p.composition[i], 0), v, 1e-13, "material"));
    const same = spec => { const q = sys.flash({ z, ...spec }), what = `${JSON.stringify(m)} ${T} K ${P} kPa ${Object.keys(spec)}`; n++; near(q.T, T, 1e-4, what); near(q.VF, r.VF, 1e-6, `${what}, VF`); };
    same({ P, H: r.H_J_mol });
    if (r.VF > 1e-3 && r.VF < 0.999) { same({ P, VF: r.VF }); same({ T, VF: r.VF }); }
  }
  assert.ok(n > 60, `${n} flashes`);
});

test("random mixtures beside Pitzer: none refused that Pitzer calculates, close to it, found again from the enthalpy; a mixer of strong acid and caustic is quick", () => {
  let q = 7, n = 0;
  const rnd = () => { q = (q + 0x6d2b79f5) | 0; let t = Math.imul(q ^ (q >>> 15), 1 | q); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const beside = (components, grams, spec, model) => { const sys = system({ components, model }), v = grams.map((g, i) => g / sys.MW[i]), t = v.reduce((a, b) => a + b), z = v.map(x => x / t); let r = null; try { r = sys.flash({ z, ...spec }); } catch (e) { assert.equal(e.code, "OUT_OF_RANGE", e.stack); return { e }; } return { r, sys, z }; };
  const CO2 = ["water", "NaOH", "CO2", "Na2CO3", "NaHCO3"], cases = [[65.28, 312.82, 366.41], [132.29, 181.47, 349.11], [147.5, 201.41, 363.66], [66.39, 212.64, 350.41], [174.42, 356.66, 351.49], [173.55, 377.95, 342.17]].map(([a, b, T]) => [CO2, [1000, a, b, 0, 0], { T, P: 200 }]);
  for (let i = 0; i < 12; i++) cases.push([CO2, [1000, 20 + 180 * rnd(), 20 + 380 * rnd(), 0, 0], { T: 298 + 70 * rnd(), P: 200 }],
    [["water", "HCl", "NaOH", "NaCl"], [1000, 300 * rnd(), 300 * rnd(), 200 * rnd()], { T: 290 + 110 * rnd(), P: 101.325 }], [["water", "NaCl", "KCl", "Na2SO4"], [1000, 300 * rnd(), 200 * rnd(), 200 * rnd()], { T: 290 + 100 * rnd(), P: 101.325 }],
    [["water", "H2SO4", "HCl", "NaCl"], [1000, 250 * rnd(), 150 * rnd(), 150 * rnd()], { T: 290 + 90 * rnd(), P: 101.325 }], [["water", "KOH", "CO2", "K2CO3", "KHCO3"], [1000, 20 + 150 * rnd(), 20 + 300 * rnd(), 0, 0], { T: 298 + 70 * rnd(), P: 200 }]);
  for (const [ids, g, spec] of cases) {
    const what = `${ids.join()} ${g.map(v => v.toFixed(1))} ${spec.T.toFixed(2)} K`, p = beside(ids, g, spec, "PITZER"), e = beside(ids, g, spec, "ENRTL");
    if (p.r) assert.ok(e.r, `${what}: only Pitzer answers. ${e.e?.message}`);
    if (p.r && ids === CO2) near(e.r.VF, p.r.VF, 0.004, `${what}, vapour`);
    for (const x of [p, e]) if (x.r) { n++; near(x.sys.flash({ z: x.z, P: spec.P, H: x.r.H_J_mol }).T, spec.T, 1e-3, `${what}, from H, ${x.sys.model}`); }
  }
  assert.ok(n > 115, `${n} flashes`);
  // 37 % HCl and 50 % NaOH
  for (const model of ["PITZER", "ENRTL"]) {
    const s = system({ components: ["water", "HCl", "NaOH", "NaCl"], model }), M = s.MW, A = [63 / M[0], 37 / M[1], 0, 0], B = [40 / M[0], 0, 40 / M[2], 0], sum = v => v.reduce((a, b) => a + b), h = v => s.flash({ z: v.map(x => x / sum(v)), T: 298.15, P: 101.325 }).H_J_mol * sum(v);
    const N = sum(A) + sum(B), z = A.map((v, i) => (v + B[i]) / N), H = (h(A) + h(B)) / N, t = performance.now(), r = s.flash({ z, P: 101.325, H }), ms = performance.now() - t;
    near(r.T, model === "ENRTL" ? 381.69630 : 381.74304, 1e-4, `${model}, the mixer`); assert.deepEqual(r.phases.map(p => p.type), ["vapour", "liquid", "solid"]); assert.ok(ms < 500, `${model}: ${ms.toFixed(0)} ms (it was 2 to 3 s)`);
  }
});

test("one mixture written with other salts, crystals, and where the heat-only table takes over", () => {
  const a = solution({ NaCl: 1, KNO3: 1 }), b = solution({ KCl: 1, NaNO3: 1 });
  for (const spec of [{ P: 101.325, VF: 0.3 }, { P: 60, H: -30000 }]) { const p = a.sys.flash({ z: a.z, ...spec }), q = b.sys.flash({ z: b.z, ...spec }); near(p.T, q.T, 1e-9, "T"); near(p.H_J_mol, q.H_J_mol, 1e-7, "H"); }
  for (const [s, T, measured, tol] of [["NaCl", 298.15, 6.15, 0.05], ["Na2SO4", 333.15, 3.19, 0.05], ["KCl", 323.15, 5.72, 0.1]]) near(saltSolubility(s, T, { model: "ENRTL" }).mol_kg, measured, tol, `${s} dissolves, mol/kg`);
  assert.equal(saltSolubility("Na2SO4", 288.15, { model: "ENRTL" }).crystal, "Na2SO4·10H2O");
  // sulfuric acid: the ion model to 73 %, above it the heat only, without a step
  const h = w => { const m = 1000 * w / (100 - w) / 98.0785, { sys, z } = solution({ H2SO4: m }), r = sys.flash({ z, T: 330, P: 101.325 }); return [r.H_J_mol / (z[0] * 18.015268 + z[1] * 98.0785), r]; };
  const [h1, r1] = h(72.999), [h2, r2] = h(73.001); near(h1, h2, 0.15, "J/g at the handover"); assert.ok(Number.isFinite(r1.phases[0].aqueous.pH)); assert.ok(r2.phases[0].aqueous.heat_only); assert.ok(h(98)[1].phases[0].aqueous.heat_only);
  refused(() => h(98) && solution({ H2SO4: 200 }).sys.flash({ z: solution({ H2SO4: 200 }).z, P: 101.325, VF: 0 }), "NOT_AVAILABLE", /heat only/);
});

test("refused: too strong, a pair without numbers, a third substance, a second liquid, columns; and no method takes the place of another", () => {
  refused(() => solution({ LiCl: 27 }).sys.flash({ z: solution({ LiCl: 27 }).z, T: 298.15, P: 101.325 }), "OUT_OF_RANGE", /Electrolyte NRTL: too concentrated.*compared with measured values up to 19/);
  refused(() => solution({ CaCl2: 1, HNO3: 2 }).sys.flash({ z: solution({ CaCl2: 1, HNO3: 2 }).z, T: 298.15, P: 101.325 }), "MISSING_DATA", /Electrolyte NRTL: no numbers for Ca\+2 with NO3-/);
  // methanol and ethanol are solvents of this method since decision 2026-12-31-05 (test/salts-with-alcohol.test.js); every other molecule keeps its 1 mol %
  const e = solution({ NaCl: 1, acetone: 5 }); refused(() => e.sys.flash({ z: e.z, T: 320, P: 101.325 }), "NOT_AVAILABLE", /Acetone is 8\.\d+ mol % of the stream, and Electrolyte NRTL \(salts in water\) describes water with salts/);
  assert.match(cannotDescribe("ENRTL", e.sys, e.z).reason, /at most 1 mol % of another substance/);
  assert.match(cannotDescribe("NRTL", e.sys, e.z).reason, /Sodium chloride is a salt/);
  const pitzer = system({ components: ["water", "HCl"], model: "PITZER" }), hcl = solution({ HCl: 16 });
  refused(() => pitzer.flash({ z: hcl.z, P: 101.325, VF: 0 }), "NOT_AVAILABLE", /heat only/);
  assert.equal(hcl.sys.model, "ENRTL"); assert.ok(hcl.sys.flash({ z: hcl.z, P: 101.325, VF: 0 }).T > 320);
  const warm = solution({ HNO3: 20 }), w = warm.sys.flash({ z: warm.z, P: 101.325, VF: 0 }).warnings; assert.ok(w.some(t => /the pressure of HNO3 over strong acid is 1\d % off/.test(t))); assert.ok(!w.some(t => /Pitzer/.test(t)));
  const mix = solution({ NaHSO4: 2 }); assert.ok(mix.sys.flash({ z: mix.z, T: 298.15, P: 101.325 }).warnings.some(t => /Na\+ with HSO4- follow the Pitzer model/.test(t)));
});

const B = (id, type, spec) => ({ id, type, spec }), S = (id, from, to) => ({ id, from, to });
test("the example: hydrogen chloride boiled out of 37 % acid, with its recycle; and one unit with a method of its own", () => {
  const doc = read("examples/hydrogen-chloride-from-acid.chepta.json"), out = method => { const r = runFlowsheet({ ...doc.flowsheet, ...(method ? { solver: { method } } : {}) }); return { r, kg: k => { const f = r.streams[k].flow_kmol_h; return { water: f.water * 18.015268, hcl: f["hydrogen-chloride"] * 36.4609 }; } }; };
  const { r, kg } = out(), direct = out("direct");
  near(kg("HCL").hcl + kg("WEAK").hcl, 370, 0.01, "HCl, kg/h"); near(kg("HCL").water + kg("WEAK").water, 630, 0.01, "water, kg/h");
  near(kg("HCL").hcl, 155.6, 0.5, "HCl gas, kg/h"); near(100 * kg("WEAK").hcl / (kg("WEAK").hcl + kg("WEAK").water), 25.4, 0.1, "acid left, % by mass");
  near(kg("HCL").hcl, direct.kg("HCL").hcl, 0.02, "direct substitution");
  const heat = r.streams.FEED.H_kW + r.blocks.B1.duty_kW + r.blocks.C1.duty_kW - r.streams.HCL.H_kW - r.streams.WEAK.H_kW; near(heat, 0, 0.05, "energy balance, kW");
  // the strong part in electrolyte NRTL, the rest in Pitzer: flows and heat cross the border unchanged
  const f = runFlowsheet({ components: ["water", "NaOH"], thermo: { model: "PITZER" }, blocks: [B("F", "feed", { flow_kg_h: { water: 850, NaOH: 150 }, T_K: 298.15, P_kPa: 101.325 }),
    B("E", "flash", { T_K: 412, P_kPa: 101.325, method: { model: "ENRTL" } }), B("V", "product"), B("L", "product")], streams: [S("feed", "F.out", "E.in"), S("steam", "E.vapour", "V.in"), S("strong", "E.liquid", "L.in")] });
  const s = f.streams.strong, w = 100 * 150 / s.mass_kg_h; assert.ok(w > 45 && w < 49, `${w.toFixed(1)} % NaOH`); assert.equal(s.method.model, "ENRTL");
  near(f.streams.feed.H_kW + f.blocks.E.duty_kW - f.streams.steam.H_kW - s.H_kW, 0, 1e-6, "energy at the border, kW");
  assert.match(unitNotYet("ENRTL", "extraction").reason, /^Electrolyte NRTL \(salts in water\) does not work in this unit yet/);
});

test("projects, requests and the screen's lists", () => {
  const doc = read("examples/hydrogen-chloride-from-acid.chepta.json"), again = projectOf(stateFromProject(readProject(doc))); assert.equal(again.fugacity_project, 15); assert.equal(again.flowsheet.thermo.model, "ENRTL");
  assert.throws(() => readProject({ ...doc, fugacity_project: 14 }), /need format 15/);
  const r = run({ capability: "flash_solution", input: { molality: { HCl: 16 }, P_kPa: 101.325, VF: 0, model: "ENRTL" } }); assert.equal(r.outcome, "ok"); assert.equal(r.value.model, "ENRTL"); assert.equal(r.reproduction.method.model, "ENRTL");
  assert.notEqual(run({ capability: "flash_solution", input: { molality: { HCl: 16 }, P_kPa: 101.325, VF: 0 } }).outcome, "ok");
  assert.equal(run({ capability: "flash_solution", input: { molality: { HCl: 1 }, P_kPa: 101.325, VF: 0, model: "NRTL" } }).outcome, "invalid_input");
  assert.equal(run({ capability: "solution_ph", input: { molality: { NaOH: 20 }, model: "ENRTL" } }).value.model, "ENRTL");
  assert.equal(run({ capability: "salt_crystals", input: { molality: { NaCl: 7 }, model: "ENRTL" } }).value.model, "ENRTL");
  assert.equal(flashSolution({ molality: { NaCl: 1 }, P_kPa: 101.325, VF: 0 }).model, "PITZER");
  assert.deepEqual(columnMethod("ENRTL", null), { model: "ENRTL" }); assert.equal(kindChoice("ions", "ideal").model, "PITZER"); assert.equal(typeof modelPicker, "function");
});
