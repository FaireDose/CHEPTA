// Measured heats of salt solutions beside the calculated ones, as tables (proposal 0035, step E5): node validation/ion_heats_table.mjs
// The tables of docs/decisions/2026-12-30-11-electrolyte-heats.md and docs/models/electrolytes.md come from here.
import { capacities, dilution, measuredHeats, neutralisation, phiL, spread } from "../test/helpers/heats.js";

const TOP = { NaCl: 6, KCl: 5, NaOH: 8, KOH: 8, HCl: 8, HNO3: 8, H2SO4: 7, CaCl2: 6.6, Na2SO4: 3, MgCl2: 6, "(NH4)2SO4": 6, Na2CO3: 3 };
const f = (v, n = 2) => v.toFixed(n);
console.log("Heat of dilution to very much water, 25 °C, kJ/mol\n| Salt | to mol/kg | Points | Largest heat | Average difference | Largest |\n|---|---|---|---|---|---|");
for (const s of ["HCl", "HNO3", "H2SO4", "NaOH", "KOH", "NaCl", "KCl", "CaCl2", "Na2SO4", "Na2CO3", "NaHCO3", "(NH4)2SO4", "MgCl2", "K2SO4", "NH4Cl", "NH4NO3", "NaNO3", "KNO3", "NaBr", "KBr", "LiCl", "LiBr", "HBr", "LiOH", "LiNO3", "CH3COONa", "CH3COOK"]) {
  let rows; try { rows = dilution(s, TOP[s] ?? 8); } catch (e) { console.log(`| ${s} | ${e.message.slice(0, 80)}`); continue; }
  const d = spread(rows); console.log(`| ${s} | ${f(Math.max(...rows.map(r => r.m)), 1)} | ${d.n} | ${f(d.size, 1)} | ${f(d.average)} | ${f(d.largest)} |`);
}
const cv = measuredHeats().find(q => q.source_id === "craig-vinal-1940" && q.what === "dilution"), zero = phiL("H2SO4", 0.1388, 298.15) / 1000;
const cvr = cv.rows.map(([m, v]) => ({ m, value: v * 4.184, calculated: phiL("H2SO4", m, 298.15) / 1000 - zero })), c = spread(cvr);
console.log(`| H2SO4, Craig and Vinal 1940, not fitted | 6.9 | ${c.n} | ${f(c.size, 1)} | ${f(c.average)} | ${f(c.largest)} |`);
console.log("\nHeat capacity of the solution, J/(g K)\n| Salt | °C | to mol/kg | Points | Average difference | Largest |\n|---|---|---|---|---|---|");
for (const s of ["NaCl", "HCl", "NaOH", "KOH", "HNO3", "H2SO4", "CaCl2", "Na2SO4", "KCl", "NaBr", "LiCl", "K2CO3", "KHCO3", "Mg(NO3)2"]) {
  const rows = capacities(s, TOP[s] ?? 9), d = spread(rows, true), T = rows.map(r => r.T_K - 273.15);
  console.log(`| ${s} | ${f(Math.min(...T), 0)} to ${f(Math.max(...T), 0)} | ${f(Math.max(...rows.map(r => r.m)), 1)} | ${d.n} | ${f(d.average, 2)} % | ${f(d.largest, 1)} % |`);
}
console.log("\nHeat of neutralisation, kJ/mol\n| Acid + base | mol of water each | °C | Measured | Calculated |\n|---|---|---|---|---|");
for (const r of neutralisation()) console.log(`| ${r.acid} + ${r.base} | ${r.water_acid}, ${r.water_base} | ${f(r.T_K - 273.15, 1)} | ${f(r.value)} | ${f(r.calculated)} |`);
