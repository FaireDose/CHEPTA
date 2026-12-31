/**
 * How ions act on dissolved SO2 (decision 2026-12-31-06): the lambda numbers of Na+, K+, NH4+, H+ and Cl- with SO2 for src/data/pitzer.json, used by both ion models.
 *   node validation/so2_salts.mjs            the fit, with what it did not see
 *   node validation/so2_salts.mjs --write    validation/data/electrolytes/so2_salting.json, read by validation/python/sulfites.py
 * Every second measured solubility of SO2 in a salt solution (sulfite_measured.json, SO2_over_salt) is fitted. SO4-2 is the reference: only sums over a salt can be
 * measured, so its number is zero by choice. ln p changes by 2 sum m lambda, so the step from the shipped numbers is a linear least-squares problem; repeated, it stays.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { ionLiquid } from "../src/thermo/electrolyte/liquid.js";
import { quietly } from "../src/util/ranges.js";

const data = JSON.parse(readFileSync(new URL("data/electrolytes/sulfite_measured.json", import.meta.url), "utf8")).SO2_over_salt;
const shipped = JSON.parse(readFileSync(new URL("../src/data/pitzer.json", import.meta.url), "utf8")).lambda;
const IONS = ["Na+", "K+", "NH4+", "H+", "Cl-"], W = 1 / 0.018015268, SO2 = 64.0638, MW = { Na2SO4: 142.0412, KCl: 74.5513, NaCl: 58.4428, "(NH4)2SO4": 132.1395, HCl: 36.4609 };
const liquid = new Map();
const of = salt => { if (!liquid.has(salt)) liquid.set(salt, ionLiquid(["water", salt === "(NH4)2SO4" ? "ammonium-sulfate" : { Na2SO4: "sodium-sulfate", KCl: "potassium-chloride", NaCl: "sodium-chloride", HCl: "hydrogen-chloride" }[salt], "sulfur-dioxide"], null, "PITZER")); return liquid.get(salt); };
import { system as createSystem } from "../src/index.js";
/** mol of salt per kg of water in M mol per litre at 25 °C, by the density of the salt solution */
const molality = (salt, M) => { const sys = createSystem({ components: ["water", of(salt).ids[1]], model: "PITZER" }); let m = M; for (let i = 0; i < 30; i++) { const x = m / (m + W); m = M / (quietly(() => sys.solution(298.15, [1 - x, x])).rho / 1000 - M * MW[salt] / 1000); } return m; };
const rows = [];
for (const [salt, d] of Object.entries(data)) if (MW[salt]) d.rows.forEach((r, k) => {
  let T, m, g, ref = null;   // g of SO2 per kg of water; ref: the same author's value without salt, where only the ratio is used
  if (salt === "NaCl" || salt === "(NH4)2SO4") { T = 298.15; m = molality(salt, r[0]); const per = L => L * 101.325 / (8.314462618 * T) * SO2; g = per(r[1]) * m / r[0]; ref = per(d.without_salt) / 0.99705; }
  else if (salt === "HCl") { T = r[0]; m = 10 * r[1] / (100 - r[1]) / MW.HCl * 100; g = 1000 * r[2] / (100 - r[2]) / (1 - r[1] / 100); const o = d.without_salt[r[0]]; ref = 1000 * o / (100 - o); }
  else { T = r[0] + 273.15; m = 10 * r[1] / MW[salt]; g = 10 * r[2]; }
  const p = (mm, gg) => quietly(() => of(salt).evaluate(T, [W, mm, gg / SO2])), e = p(m, g), off = e.lnp[2] - (ref === null ? Math.log(101.325) : p(0, ref).lnp[2]);
  rows.push({ salt, label: `${r[0]} ${r[1]}`, fit: k % (d.every ?? 1) === 0, off, m: IONS.map(id => { const i = e.solver.sys.species.indexOf(id); return i < 0 ? 0 : e.solution.molality[i]; }) });
});
const F = rows.filter(r => r.fit), n = IONS.length, A = IONS.map((_, i) => [...IONS.map((__, j) => F.reduce((s, r) => s + 4 * r.m[i] * r.m[j], 0)), F.reduce((s, r) => s - 2 * r.m[i] * r.off, 0)]);
for (let c = 0; c < n; c++) for (let i = 0; i < n; i++) if (i !== c) { const f = A[i][c] / A[c][c]; for (let j = c; j <= n; j++) A[i][j] -= f * A[c][j]; }
const step = A.map((r, i) => r[n] / r[i]), now = IONS.map(id => shipped.find(l => l.species.includes(id) && l.species.includes("SO2"))?.lambda[0] ?? 0), next = now.map((v, i) => +(v + step[i]).toFixed(5));
console.log(Object.fromEntries(IONS.map((id, i) => [id, [now[i], next[i]]])));
for (const salt of Object.keys(MW)) for (const fit of [true, false]) {
  const v = rows.filter(r => r.salt === salt && r.fit === fit), a = v.map(r => 100 * Math.expm1(r.off)), b = v.map(r => 100 * Math.expm1(r.off + 2 * r.m.reduce((s, m, i) => s + m * step[i], 0))), f = x => `${(x.reduce((s, q) => s + Math.abs(q), 0) / x.length).toFixed(1)} / ${Math.max(...x.map(Math.abs)).toFixed(1)}`;
  if (v.length) console.log(salt.padEnd(10), fit ? "fitted" : "test  ", v.length, "pressure of SO2 off by, %: shipped", f(a), " after this step", f(b));
}
if (process.argv.includes("--write")) writeFileSync(new URL("data/electrolytes/so2_salting.json", import.meta.url), JSON.stringify({ about: "Made by validation/so2_salts.mjs --write: lambda of SO2 with these ions, mol/kg based, SO4-2 taken as zero", lambda: Object.fromEntries(IONS.map((id, i) => [id, next[i]])) }, null, 1) + "\n");
