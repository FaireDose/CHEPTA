/**
 * The solubility constants of the crystals for the electrolyte NRTL model (proposal 0035, step E11): src/data/enrtl-crystals.json.
 *   node validation/enrtl_crystals.mjs            every crystal with its deviations
 *   node validation/enrtl_crystals.mjs --write
 * The heat of dissolving and the heat capacities are those of src/data/salt-crystals.json (measured). Only ln K at 25 °C and, where the points ask for it, its
 * activity correction are found again, because the activities at saturation differ a little between the ion models. Fitted to the same measured solubilities ("used").
 */
import { readFileSync, writeFileSync } from "node:fs";
import { ionLiquid } from "../src/thermo/electrolyte/liquid.js";
import { CRYSTALS, crystalFunctions } from "../src/thermo/electrolyte/crystals.js";
import { quietly } from "../src/util/ranges.js";
import { measured, molality } from "./salt_crystals_table.mjs";

const SULFITES = Object.fromEntries(JSON.parse(readFileSync(new URL("data/electrolytes/sulfite_fit.json", import.meta.url), "utf8")).crystals.map(c => [c.id, c.lnK0_enrtl]));
// no number of this model tells how OH- and SO3-2 act on each other (validation/sulfites_table.mjs: 14 % off on average in 3 to 15 % NaOH, 51 % in 20 and 30 %)
const BESIDE = { ion: "OH-", above_mol_kg: 1, text: "beside caustic comes out too low: by 14 % on average in 3 to 15 % NaOH, by half in 20 to 30 %. Pitzer is closer (2 and 7 %)" };
const T0 = 298.15, R = 8.314462618, W = 1 / 0.018015268, out = {};
const REACH = { KNO3: 318.15 };   // K: Pitzer's model ends at 30 °C (4.7 mol/kg); this one answers to the next point (7.4 mol/kg)
/** Least squares with one to three columns. */
function least(A, y) {
  const k = A[0].length, M = Array.from({ length: k }, (_, i) => [...Array.from({ length: k }, (__, j) => A.reduce((s, r) => s + r[i] * r[j], 0)), A.reduce((s, r, q) => s + r[i] * y[q], 0)]);
  for (let c = 0; c < k; c++) for (let i = 0; i < k; i++) if (i !== c) { const f = M[i][c] / M[c][c]; for (let j = c; j <= k; j++) M[i][j] -= f * M[c][j]; }
  return M.map((r, i) => r[k] / r[i]);
}
for (const c of CRYSTALS) {
  if (c.tier === "estimate") continue;
  if (SULFITES[c.id]) { out[c.id] = { lnK0: SULFITES[c.id], ...(c.salt === "sodium-sulfite" ? { beside: BESIDE } : {}) }; continue; }   // fitted with their ion pairs (validation/python/sulfites.py)
  const liq = ionLiquid(["water", c.salt], null, "ENRTL"), bare = crystalFunctions({ ...c, activity_correction: undefined }, liq.heatOf);
  const rows = measured.tables.filter(t => t.solid === c.id.replace("·", " ") && t.use === "fit").flatMap(t => t.rows.map(r => [r[0] + 273.15, molality(t.salt, t.unit, r)]))
    .concat(measured.archive.filter(a => a.solid === c.id.replace("·", " ") && a.use === "fit").flatMap(a => a.rows.map(r => [r[0] + 273.15, r[1]]))).filter(([T]) => T > c.T_K[0] - 0.6 && T < (REACH[c.id] ?? c.T_K[1]) + 0.6);
  const nu = Object.values(c.ions).reduce((a, b) => a + b, 0);
  const need = rows.map(([T, m]) => quietly(() => liq.product(liq.evaluate(T, [W, m]), c.ions, c.water).value - bare.lnK(T)));
  const col = T => [1, -(1 / T - 1 / T0) / R, (T0 / T - 1 + Math.log(T / T0)) / R], span = Math.max(...rows.map(r => r[0])) - Math.min(...rows.map(r => r[0]));
  const k = rows.length >= 8 && span > 40 ? 3 : rows.length >= 4 && span > 15 ? 2 : 1;
  const p = least(rows.map(([T]) => col(T).slice(0, k)), need), off = rows.map(([T], i) => 100 * (need[i] - col(T).slice(0, k).reduce((a, v, j) => a + v * p[j], 0)) / nu);
  out[c.id] = { lnK0: +(c.lnK0 + p[0]).toFixed(5), ...(k > 1 ? { activity_correction: p.slice(1).map(v => +v.toFixed(3)) } : {}) };
  console.log(c.id.padEnd(14), rows.length, "points", span.toFixed(0), "K", JSON.stringify(out[c.id]), "ln K off by", Math.max(...off.map(Math.abs)).toFixed(2), "% per ion at most; Pitzer's", c.lnK0, JSON.stringify(c.activity_correction ?? []));
}
if (process.argv.includes("--write")) {
  const about = "The solubility constants of the crystals of salt-crystals.json for the electrolyte NRTL model, made by validation/enrtl_crystals.mjs from the same measured solubilities; everything else of a crystal stands there. lnK0 at 25 degC; activity_correction as there.";
  writeFileSync(new URL("../src/data/enrtl-crystals.json", import.meta.url), `{\n  "_about": ${JSON.stringify(about)},\n${Object.entries(out).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n}\n`);
}
