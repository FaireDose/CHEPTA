// Heats of salts, acids and bases in water (proposal 0035, step E5): against measured heats (validation/data/electrolytes/heats_measured.json, each with
// its source), a second calculation in Python by another way (validation/fixtures/ion_heats.json, made by validation/python/reference_electrolyte_heats.py)
// and published examples. The method is "PITZER" on purpose: docs/METHOD_SELECTION.md, rule 5. All tables: node validation/ion_heats_table.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { capacities, dilution, measuredHeats, neutralisation, phiL, spread } from "./helpers/heats.js";
import { solution, MW_WATER } from "./helpers/brines.js";
import { system } from "../src/system.js";
import { capacityIntegrals, dissociationReactions, dissociation } from "../src/thermo/electrolyte/ions.js";
import { ionLiquid } from "../src/thermo/electrolyte/liquid.js";
import { runFlowsheet } from "../src/flowsheet/document.js";
import { readProject } from "../src/ui/project.js";

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} (allowed ${tol})`);
const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const W = 1 / MW_WATER, B = (id, type, spec = {}) => ({ id, type, spec }), S = (id, from, to) => ({ id, from: from.includes(".") ? from : `${from}.out`, to: `${to}.in` });
/** J of amounts n (mol, water first) at T. */
const total = (sys, n, T, P = 1500) => { const s = n.reduce((a, b) => a + b, 0); return s * sys.enthalpy("liquid", T, P, n.map(v => v / s)); };

test("heats of dilution at 25 °C against measured ones", () => {
  // salt, largest strength, average and largest difference allowed, kJ/mol. NaCl, KCl, LiCl, LiBr, NaHCO3 and Na2SO4 were not fitted
  for (const [salt, top, average, largest] of [["HCl", 8, 0.02, 0.03], ["HNO3", 8, 0.04, 0.06], ["H2SO4", 7, 0.16, 0.38], ["NaOH", 8, 0.05, 0.06], ["KOH", 8, 0.06, 0.11], ["NaCl", 6, 0.05, 0.06], ["KCl", 5, 0.06, 0.11],
    ["CaCl2", 6.6, 0.24, 0.5], ["Na2SO4", 3, 0.41, 0.84], ["Na2CO3", 3, 0.12, 0.32], ["NaHCO3", 1.5, 0.03, 0.04], ["(NH4)2SO4", 6, 0.2, 0.6], ["MgCl2", 6, 0.1, 0.35], ["NaNO3", 6, 0.05, 0.07], ["KNO3", 3, 0.02, 0.03], ["NH4NO3", 8, 0.08, 0.13], ["LiCl", 8, 0.16, 0.22]]) {
    const d = spread(dilution(salt, top));
    assert.ok(d.n > 3 && d.average <= average && Math.abs(d.largest) <= largest, `${salt}: ${d.average.toFixed(3)} kJ/mol on average, ${d.largest.toFixed(3)} at most`);
  }
  const cv = measuredHeats().find(q => q.source_id === "craig-vinal-1940" && q.what === "dilution"), zero = phiL("H2SO4", 0.1388, 298.15);   // another table, not fitted
  for (const [m, v] of cv.rows) near((phiL("H2SO4", m, 298.15) - zero) / 1000, 4.184 * v, 0.62, `H2SO4 at ${m} mol/kg, Craig and Vinal`);
});

test("heat capacities of the solutions against measured ones, 5 to 190 °C", () => {
  for (const [salt, top, average, largest] of [["NaCl", 6, 0.2, 0.8], ["HCl", 8, 0.7, 3.9], ["NaOH", 8, 0.5, 3.2], ["KOH", 6.1, 1.1, 9.5], ["H2SO4", 7, 2, 3.2], ["CaCl2", 6.6, 1.9, 5.5], ["Na2SO4", 3, 0.3, 2.8], ["K2CO3", 1, 0.35, 1.8], ["KHCO3", 1, 0.15, 0.8], ["Mg(NO3)2", 2, 0.1, 0.8]]) {
    const d = spread(capacities(salt, top), true);
    assert.ok(d.n > 5 && d.average <= average && Math.abs(d.largest) <= largest, `${salt}: ${d.average.toFixed(2)} % on average, ${d.largest.toFixed(1)} % at most, ${d.n} values`);
  }
});

test("the heat of a strong acid with a strong base, 15 to 32 °C, against 18 measured values", () => {
  for (const r of neutralisation()) near(r.calculated, r.value, 0.27, `${r.acid} with ${r.base} at ${(r.T_K - 273.15).toFixed(1)} °C, kJ/mol`);
});

test("the second calculation in Python: temperatures after mixing, heats at 25 and 75 °C", () => {
  for (const c of read("validation/fixtures/ion_heats.json").cases) {
    const ids = [...new Set(c.parts.flatMap(p => Object.keys(p.n)))].filter(x => x !== "H2O"), sys = system({ components: ["water", ...ids], model: "PITZER" });
    const list = c.parts.map(p => [p.n.H2O, ...ids.map(i => p.n[i] ?? 0)]), all = list.reduce((a, b) => a.map((x, i) => x + b[i])), n = all.reduce((a, b) => a + b, 0);
    const r = sys.flash({ z: all.map(v => v / n), P: 500, H: c.parts.reduce((a, p, i) => a + total(sys, list[i], p.T_K), 0) / n });
    near(r.T, c.T_K, 0.01, c.name);
    for (const t of [25, 75]) near((list.reduce((a, v) => a + total(sys, v, t + 273.15), 0) - total(sys, all, t + 273.15)) / 1000, c.heat_kJ[t], 0.003, `${c.name}, heat at ${t} °C`);
  }
});

test("one basis: a mixture written with other salts has the same enthalpy and entropy", () => {
  const at = (m, T, f) => { const q = solution(m), n = W + Object.values(m).reduce((a, b) => a + b, 0); return { q, n, v: n * q.sys[f]("liquid", T, 101.325, q.z) }; };
  for (const T of [280, 298.15, 350, 440]) for (const f of ["enthalpy", "entropy"]) {
    const tol = f === "enthalpy" ? 1e-4 : 1e-2;   // J and J/K of about 58 mol
    near(at({ NaCl: 1, KNO3: 1 }, T, f).v, at({ KCl: 1, NaNO3: 1 }, T, f).v, tol, `NaCl + KNO3, ${f} at ${T} K`);
    // the water that acid and base make counts as water: 1 HCl + 1 NaOH in W of water is 1 NaCl in W + 1
    const s = system({ components: ["water", "NaCl"], model: "PITZER" }), n = W + 2;
    near(at({ HCl: 1, NaOH: 1 }, T, f).v, n * s[f]("liquid", T, 101.325, [(W + 1) / n, 1 / n]), tol, `HCl + NaOH, ${f} at ${T} K`);
    const c = system({ components: ["water", "Na2CO3", "carbon-dioxide"], model: "PITZER" }), k = W + 1.5;   // 2 NaHCO3 = Na2CO3 + CO2 + H2O
    near(at({ NaHCO3: 1 }, T, f).v, k * c[f]("liquid", T, 101.325, [(W + 0.5) / k, 0.5 / k, 0.5 / k]), 3 * tol, `NaHCO3, ${f} at ${T} K`);
  }
});

test("the enthalpy fits the phase equilibrium and its own slopes", () => {
  const liq = ionLiquid(["water", "sodium-hydroxide", "carbon-dioxide", "ammonia"]), l = [W, 2, 1.2, 0.3], T = 330, e = liq.evaluate(T, l, { slopes: true }), R = 8.314462618;
  l.forEach((v, i) => {   // the partial molar enthalpy is the slope of the enthalpy by the amount
    const d = 1e-4 * v, up = l.slice(), down = l.slice(); up[i] += d; down[i] -= d;
    near((liq.enthalpy(liq.evaluate(T, up, { slopes: "T" })) - liq.enthalpy(liq.evaluate(T, down, { slopes: "T" }))) / (2 * d), e.h[i], 1, `slope by ${liq.ids[i]}`);
  });
  // what evaporates takes R T^2 dln p/dT with it
  for (const i of [2, 3]) near(liq.hGas(i, T) - e.h[i], R * T * T * e.dlnp_dT[i], 0.5, `heat of evaporation of ${liq.ids[i]}`);
  // every reaction: the enthalpies of its species differ by its own heat
  const h = [280, 298.15, 340].map(t => { const a = capacityIntegrals([10, 2e5, 3e4], t), g = capacityIntegrals([10, 2e5, 3e4], t + 0.01); return ((g.h - a.h) / 0.01) / t - (g.s - a.s) / 0.01; });
  h.forEach(v => near(v, 0, 1e-4, "Cp dT and Cp/T dT belong together"));
  for (const r of dissociationReactions()) assert.ok(Number.isFinite(dissociation(r.id, 320).dH_J_mol), r.id);
});

test("evaporation above a strong solution takes more heat than from water", () => {
  const { sys, z } = solution({ NaOH: 8 }), b = sys.flash({ z, P: 101.325, VF: 0 }), d = 1e-3, v = sys.flash({ z, P: 101.325, VF: d }), w = system({ components: ["water"], model: "PITZER" });
  const heat = (sys.flash({ z, T: b.T + 2, P: 400 }).H_J_mol - b.H_J_mol) / 2;   // J/(mol K) of the liquid
  const latent = (v.H_J_mol - b.H_J_mol - heat * (v.T - b.T)) / d, pure = w.enthalpy("vapour", b.T, 101.325, [1]) - w.enthalpy("liquid", b.T, 400, [1]);
  assert.ok(latent - pure > 800 && latent - pure < 4000, `8 mol/kg NaOH: ${(latent - pure).toFixed(0)} J/mol more than pure water at the same temperature`);
});

test("example: HCl and NaOH in a cup, 22.0 to 28.9 °C (OpenStax, Chemistry 2e, example 5.5)", () => {
  // 50.0 mL of each at 1.00 mol/L; densities near 1 g/mL, so 1 L of solution holds about 0.98 kg of water in both: 1.02 mol/kg
  const m = 1.02, sys = system({ components: ["water", "HCl", "NaOH"], model: "PITZER" }), n = 2 * W + 2 * m;
  const T = sys.flash({ z: [2 * W / n, m / n, m / n], P: 101.325, H: (total(sys, [W, m, 0], 295.15) + total(sys, [W, 0, m], 295.15)) / n }).T - 273.15;
  near(T, 28.9, 0.35, "highest temperature");
});

test("example: sulfuric acid diluted and neutralised, beside a calculation by hand from published tables", () => {
  const r = runFlowsheet(readProject(read("examples/acid-dilution-neutralisation.chepta.json")).flowsheet), t = id => r.streams[id].T_K - 273.15;
  // dilution, 10 to 30 mol of water per mol of acid: Craig and Vinal 1940, Table 1 (2.28 - 0.95 kcal/mol) and Table 2 (0.8767 cal/(g K) at 15.36 %)
  const n = 352.5 / 98.0785, dilute = 25 + (2.28 - 0.95) * 1000 * n / (2295 * 0.8767);
  near(t("DILUTE"), dilute, 0.1, "after the dilution");
  // neutralisation: enthalpies of formation of the NBS tables (between two rows where needed) and the measured heat capacity of 1.1 mol/kg Na2SO4 at 51 °C
  const Q = (1393.24 + 2 * 285.83 - 885.983 - 2 * 469.23) * n, cp = 3.683, hot = 25 + ((dilute - 25) * 2295 * 0.8767 * 4.184 + Q * 1000) / (3732.5 * cp);
  assert.ok(Math.abs(t("SALT") - hot) < 0.7, `after the neutralisation: ${t("SALT")} against ${hot}`);
  assert.ok(r.blocks.C1.duty_kW < -120 && r.blocks.C1.duty_kW > -130, `${r.blocks.C1.duty_kW} kW`);
});

test("a flowsheet with dilution, neutralisation, a flash and a recycle closes its balances; three convergence methods agree", () => {
  const sheet = method => ({ components: ["water", "HCl", "NaOH", "NaCl"], thermo: { model: "PITZER" }, solver: { method }, blocks: [B("F", "feed", { flow_kmol_h: { water: 100, NaOH: 6 }, T_K: 298.15, P_kPa: 101.325 }),
    B("A", "feed", { flow_kmol_h: { water: 40, HCl: 5 }, T_K: 298.15, P_kPa: 101.325 }), B("M", "mixer"), B("H", "heater", { duty_kW: 900 }), B("D", "flash", { P_kPa: 50, duty_kW: 0 }), B("X", "splitter", { fractions: ["rest", 0.4] }), B("P1", "product"), B("P2", "product")],
  streams: [S("f", "F", "M"), S("a", "A", "M"), S("m", "M", "H"), S("h", "H", "D"), S("v", "D.vapour", "P1"), S("l", "D.liquid", "X"), S("p", "X", "P2"), { ...S("r", "X", "M"), tear: true, guess: { flow_kmol_h: { water: 80, HCl: 3, NaOH: 4 }, T_K: 350, P_kPa: 50 } }] });
  let first = null;
  for (const method of ["direct", "wegstein", "broyden"]) {
    let r;
    try { r = runFlowsheet(sheet(method)); } catch (e) { assert.fail(`${method}: ${e.message}`); }
    const kW = id => r.streams[id].H_kW;
    near(kW("v") + kW("p") - kW("f") - kW("a"), 900, 0.05, `${method}: energy, kW`);
    first ??= r; near(r.streams.v.F_kmol_h, first.streams.v.F_kmol_h, 1e-2, `${method}: vapour`); near(r.streams.l.T_K, first.streams.l.T_K, 1e-3, `${method}: temperature`);
  }
});

test("the border to another method: acids that both sides know keep their enthalpy", () => {
  const PZ = { method: { model: "PITZER" } };
  for (const flow of [{ water: 100, "acetic-acid": 0.8 }, { water: 100, "formic-acid": 0.5 }, { water: 100, "citric-acid": 0.6 }, { water: 100, "carbon-dioxide": 0.02 }, { water: 100, "succinic-acid": 0.5 }]) {
    const r = runFlowsheet({ components: Object.keys(flow), thermo: { model: "NRTL" }, blocks: [B("F", "feed", { flow_kmol_h: flow, T_K: 320, P_kPa: 300 }), B("V", "valve", { dP_kPa: 0, ...PZ }), B("W", "valve", { dP_kPa: 0 }), B("P", "product")], streams: [S("a", "F", "V"), S("b", "V", "W"), S("c", "W", "P")] });
    const who = Object.keys(flow)[1], [a, b, c] = ["a", "b", "c"].map(k => r.streams[k]);
    near(b.h_J_mol, a.h_J_mol, 1e-3, `${who}: into the salt section`); near(c.h_J_mol, a.h_J_mol, 1e-3, `${who}: and out of it`); near(c.T_K, a.T_K, 1e-4, `${who}: the same temperature again`);
    near(b.T_K, a.T_K, 1.2, `${who}: the two methods differ little in temperature`);
  }
});
