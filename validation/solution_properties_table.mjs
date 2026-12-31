/**
 * Density, viscosity and heat conductivity of salt solutions as the engine calculates them, against measured values that no fit used (decision 2026-12-31-04).
 *
 *   node validation/solution_properties_table.mjs            the table per solution, the mixtures, and the scan for unphysical values
 *   node validation/solution_properties_table.mjs --short    totals only
 *
 * Which values were fitted: validation/data/electrolytes/solution_properties_tests.json, written by validation/python/solution_properties.py --write.
 */
import { readFileSync } from "node:fs";
import { dissolvedSalts, solutionProperties, saltAlone, volumeOf, viscosityOf } from "../src/thermo/electrolyte/solution.js";
import { findSalt, listSpecies, species } from "../src/thermo/electrolyte/ions.js";
import { pure } from "../src/thermo/pure.js";
import { quietly } from "../src/util/ranges.js";

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url)));
const tests = read("data/electrolytes/solution_properties_tests.json");
const water = pure("water"), muW = T => quietly(() => water.property("liquidViscosity", T));

/** The solution of { "Na+|Cl-": mass fraction, ... } with sulfuric acid and a sulfate as hydrogen sulfate: what is in the water. */
export function recipe(W) {
  const n = {};
  let w = 0;
  for (const [key, f] of Object.entries(W)) {
    const [c, a] = key.split("|");
    w += f;
    if (!a) { n[c] = (n[c] ?? 0) + 1000 * f / species(c).MW; continue; }
    const m = 1000 * f / (species(c).MW / species(c).charge - species(a).MW / species(a).charge);   // mol of charge in 1 kg
    n[c] = (n[c] ?? 0) + m / species(c).charge; n[a] = (n[a] ?? 0) - m / species(a).charge;
  }
  const h = Math.min(n["H+"] ?? 0, n["SO4-2"] ?? 0);
  if (h > 0) { n["H+"] -= h; n["SO4-2"] -= h; n["HSO4-"] = (n["HSO4-"] ?? 0) + h; }
  return { salts: dissolvedSalts(Object.entries(n)), water_kg: 1 - w };
}
/** Each measured value against the engine: { q, W, t, off (%), inside }. */
export function compare() {
  return tests.rows.map(([q, key, w, t, v]) => {
    const keys = key.split(" + "), W = Object.fromEntries(keys.map((k, i) => [k, w[i]])), r = recipe(W), T = t + 273.15;
    const x = q === "rho" ? volumeOf(r.salts, r.water_kg, T) : viscosityOf(r.salts, r.water_kg, T);
    return { q, key, total: w.reduce((a, b) => a + b, 0), t, off: 100 * ((q === "rho" ? x.kg_m3 : x.mu / muW(T)) / v - 1), inside: !x.beyond };
  });
}
const stat = v => { const a = v.map(x => Math.abs(x.off)).sort((p, q) => p - q), worst = v.reduce((p, q) => (Math.abs(q.off) > Math.abs(p.off) ? q : p)); return { n: v.length, mean: a.reduce((p, q) => p + q, 0) / v.length, p90: a[Math.floor(0.9 * (a.length - 1))], worst }; };
export { stat };

/** All pairs of the salts on the list, 0 to 90 % by mass, 0 to 200 °C: positive, finite, and no jump between neighbours. */
export function scan(names, { steps = 30, temperatures = [0, 20, 60, 100, 150, 200] } = {}) {
  const bad = [];
  let points = 0, jump = 0;
  for (let i = 0; i < names.length; i++) for (let j = i; j < names.length; j++) for (const t of temperatures) for (const share of i === j ? [1] : [0.1, 0.5, 0.9]) {
    let last = null;
    const A = findSalt(names[i]), B = findSalt(names[j]);
    for (let k = 0; k <= steps; k++) {
      const w = 0.9 * k / steps, n = {};
      for (const [s, f] of [[A, share], [B, 1 - share]]) for (const [ion, nu] of Object.entries(s.ions)) n[ion] = (n[ion] ?? 0) + nu * 1000 * w * f / s.MW;
      const h = Math.min(n["H+"] ?? 0, n["OH-"] ?? 0); if (h > 0) { n["H+"] -= h; n["OH-"] -= h; }
      const p = solutionProperties({ salts: dissolvedSalts(Object.entries(n)), water_kg: 1 - w + h * 0.018015 }, t + 273.15), where = `${names[i]} ${share} + ${names[j]}, ${(100 * w).toFixed(0)} %, ${t} °C`;
      points++;
      if (!(p.rho > 700 && p.rho < 3000)) bad.push(`${where}: density ${p.rho.toFixed(0)}`);
      if (!(p.mu > 5e-5 && p.mu < 100)) bad.push(`${where}: viscosity ${p.mu}`);
      if (!(p.k > 0.1 && p.k < 0.8)) bad.push(`${where}: heat conductivity ${p.k}`);
      if (last) { const d = Math.abs(p.rho / last.rho - 1); jump = Math.max(jump, d); if (d > 0.08) bad.push(`${where}: the density jumps by ${(100 * d).toFixed(0)} %`); if (Math.abs(Math.log(p.mu / last.mu)) > 1.2) bad.push(`${where}: the viscosity jumps ${(p.mu / last.mu).toFixed(1)} times`); if (t < 101 && p.rho < last.rho * 0.99 && !names[i].match(/acid|chloride/)) bad.push(`${where}: the density falls`); }
      last = p;
    }
  }
  return { points, bad, jump };
}

if (process.argv[1]?.endsWith("solution_properties_table.mjs")) {
  const all = compare(), name = k => k.split(" + ").map(x => tests.names[x]).join(" + "), pct = v => v.toFixed(2).padStart(7), say = x => (x ? `${String(x.n).padStart(4)} ${pct(x.mean)} ${pct(x.p90)} ${pct(x.worst.off)}  (${(100 * x.worst.total).toFixed(0)} %, ${x.worst.t.toFixed(0)} °C)`.padEnd(48) : "-".padEnd(48));
  for (const [q, what] of [["rho", "density"], ["mu", "viscosity"]]) {
    const mine = all.filter(x => x.q === q);
    if (!process.argv.includes("--short")) {
      console.log(`\n${what}, % off: values, mean, 9 of 10 within, largest (strength, temperature) | the same where the engine warns that it extrapolates`);
      for (const k of [...new Set(mine.map(x => x.key))].sort((a, b) => a.includes(" + ") - b.includes(" + ") || name(a).localeCompare(name(b)))) {
        const v = mine.filter(x => x.key === k), a = v.filter(x => x.inside), b = v.filter(x => !x.inside);
        console.log(name(k).padEnd(40), say(a.length && stat(a)), "|", say(b.length && stat(b)));
      }
    }
    for (const [label, f] of [["alone", x => !x.key.includes(" + ")], ["mixtures", x => x.key.includes(" + ")]]) for (const inside of [true, false]) { const v = mine.filter(x => f(x) && x.inside === inside); console.log(`${what}, ${label}, ${inside ? "no warning" : "with a warning"}:`.padEnd(48), say(v.length && stat(v))); }
  }
  const s = scan(["NaCl", "KCl", "NaOH", "KOH", "HCl", "H2SO4", "HNO3", "Na2SO4", "Na2CO3", "NaHCO3", "CaCl2", "(NH4)2SO4", "disodium-terephthalate"]);
  console.log(`\nscan: ${s.points} mixtures of two, 0 to 90 %, 0 to 200 °C; largest step of the density in 3 %: ${(100 * s.jump).toFixed(1)} %; unphysical: ${s.bad.length}`);
  for (const b of s.bad.slice(0, 40)) console.log("  ", b);
}
