/** Measured heats of validation/data/electrolytes/heats_measured.json, calculated with the property method: used by test/electrolyte-heats.test.js and validation/ion_heats_table.mjs. */
import { readFileSync } from "node:fs";
import { solution, usedModel, MW_WATER } from "./brines.js";
import { ionLiquid } from "../../src/thermo/electrolyte/liquid.js";
import { componentRecord, findComponent } from "../../src/thermo/components.js";

const CAL = 4.184, W = 1 / MW_WATER, P = 1500;   // kPa: high enough to keep every solution liquid
export const measuredHeats = () => JSON.parse(readFileSync(new URL("../../validation/data/electrolytes/heats_measured.json", import.meta.url))).sets;
/** Enthalpy in J of 1 kg of water with m (mol of each salt). */
export function heat(m, T) {
  const s = solution(m), n = W + Object.values(m).reduce((a, b) => a + b, 0);
  return n * s.sys.enthalpy("liquid", T, P, s.z);
}
const liquids = new Map();
/** Heat content of a salt at m mol/kg above that at infinite dilution (fully split, no H+ taken from water), J/mol. */
export function phiL(salt, m, T) {
  const k = usedModel() + salt, l = liquids.get(k) ?? ionLiquid(["water", findComponent(salt)], null, usedModel());
  liquids.set(k, l);
  return (heat({ [salt]: m }, T) - W * l.standard(0).h(T)) / m - l.standard(1).h(T);
}
export const cp = (m, T) => (heat(m, T + 0.5) - heat(m, T - 0.5));   // J/K with 1 kg of water
export const mass = m => 1 + Object.entries(m).reduce((a, [k, v]) => a + v * componentRecord(findComponent(k)).MW / 1000, 0);   // kg

/** Every measured heat of dilution as { salt, T_K, m, value, calculated } in kJ/mol; heat capacities of solutions in J/(g K). top: the largest strength used */
export function dilution(salt, top = Infinity) {
  const out = [];
  for (const s of measuredHeats().filter(q => q.salt === salt)) {
    if (s.what === "phi_L") for (const [m, v] of s.rows) out.push({ m, value: v * CAL / 1000 });
    if (s.what === "dfH") for (const [n, v] of s.rows) out.push({ m: W / n, value: v - s.infinite_dilution });
  }
  return out.filter(r => r.m >= 0.05 && r.m <= top).map(r => ({ ...r, T_K: 298.15, calculated: phiL(salt, r.m, 298.15) / 1000 }));
}
/** Measured heat capacities. apparent ones are turned into those of the solution with the water of this method. */
export function capacities(salt, top = Infinity, T_max = 470) {
  const out = [];
  for (const s of measuredHeats().filter(q => q.salt === salt)) {
    const add = (T_K, m, value) => { if (m > 0 && m <= top && T_K <= T_max) out.push({ T_K, m, value, calculated: cp({ [salt]: m }, T_K) / mass({ [salt]: m }) / 1000 }); };
    const water = T => cp({}, T);
    for (const r of s.rows ?? []) {
      if (s.what === "phi_Cp") add(s.T_K, r[0], (water(s.T_K) + r[0] * r[1] * CAL) / mass({ [salt]: r[0] }) / 1000);
      if (s.what === "phi_Cp_T") add(r[0], r[1], (water(r[0]) + r[1] * r[2]) / mass({ [salt]: r[1] }) / 1000);
      if (s.what === "cp_T") add(r[0], r[1], r[2] * (W + r[1]) / mass({ [salt]: r[1] }) / 1000);
      if (s.what === "cp_g") add(s.T_K, r[0], r[1] * CAL);
    }
  }
  return out;
}
/** Heat given off by 1 mol of acid with 1 mol of base, kJ. */
export function neutralisation() {
  const out = [];
  for (const s of measuredHeats().filter(q => q.what === "neutralisation")) for (const [base, na, nb, t, v] of s.rows) {
    const acid = s.salt.split(" ")[0], T = t + 273.15, kg = n => n * MW_WATER;
    const part = (salt, n) => kg(n) * (heat({ [salt]: 1 / kg(n) }, T));
    out.push({ acid, base, water_acid: na, water_base: nb, T_K: T, value: v * CAL / 1000, calculated: (part(acid, na) + part(base, nb) - kg(na + nb) * heat({ [acid]: 1 / kg(na + nb), [base]: 1 / kg(na + nb) }, T)) / 1000 });
  }
  return out;
}
export function spread(rows, relative = false) {
  const d = rows.map(r => (relative ? 100 * (r.calculated / r.value - 1) : r.calculated - r.value));
  return { n: d.length, average: d.reduce((a, v) => a + Math.abs(v), 0) / d.length, largest: d.reduce((a, v) => (Math.abs(v) > Math.abs(a) ? v : a), 0), size: Math.max(...rows.map(r => Math.abs(r.value))) };
}
