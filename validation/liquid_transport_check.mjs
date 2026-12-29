// How far the mixing rules for liquids are from measured mixtures, with CHEPTA's records of the pure liquids (proposal 0031, step B1).
//   node validation/liquid_transport_check.mjs                 the conductivity rules on validation/data/transport/liquid_conductivity.json
//   node validation/liquid_transport_check.mjs VISCOSITY.json  the logarithmic viscosity rule (file: liquid_transport_data.py --viscosity)
// The rules beside Li's: Vredeveld's power law (Ramos-Pallares 2017, eq. 2.75), Filippov and Jamieson with their default constants (Le et al.
// 2026, eqs. 1-2, two components only for Jamieson), and a mole-fraction average.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { pure } from "../src/thermo/pure.js";
import { liLiquidConductivity } from "../src/thermo/liquid-conductivity.js";

const each = (w, f) => w.reduce((s, a, i) => s + f(a, i), 0);
export const RULES = {
  Li: ({ v, k }) => liLiquidConductivity(v, k),
  "power law": ({ w, k }) => 1 / Math.sqrt(each(w, (a, i) => a / k[i] ** 2)),
  Filippov: ({ w, k }) => each(w, (a, i) => a * k[i] - each(w, (b, j) => (j > i ? 0.72 * a * b * Math.abs(k[i] - k[j]) : 0))),
  Jamieson: ({ w, k }) => { if (k.length > 2) return NaN; const h = k[0] > k[1] ? 0 : 1; return w[0] * k[0] + w[1] * k[1] - (k[h] - k[1 - h]) * (1 - Math.sqrt(w[h])) * w[h]; },
  "mole average": ({ x, k }) => each(x, (a, i) => a * k[i]),
};

/** The mixtures of the stored sets: { set, T, x, w, v (volumes), k (pure), measured }; the pure liquids are left out. */
export function mixtures(sets) {
  return sets.flatMap(set => {
    const P = set.components.map(id => pure(id)), MW = P.map(p => p.MW);
    return set.rows.flatMap(row => {
      const T = row[0], f = row.slice(1, -1); f.push(1 - f.reduce((a, b) => a + b, 0));
      const s = each(f, (a, i) => (set.basis === "mass" ? a / MW[i] : a * MW[i]));
      const x = set.basis === "mass" ? f.map((a, i) => a / MW[i] / s) : f, w = set.basis === "mass" ? f : f.map((a, i) => a * MW[i] / s);
      if (x.some(v => v > 0.9999)) return [];
      return [{ set, T, x, w, v: w.map((a, i) => a / P[i].property("liquidDensity", T)), k: P.map(p => p.property("liquidThermalConductivity", T)), measured: row.at(-1) }];
    });
  });
}
export function spread(d) {
  const a = d.filter(Number.isFinite).map(Math.abs).sort((p, q) => p - q);
  return { n: a.length, mean: a.reduce((s, v) => s + v, 0) / a.length, p95: a[Math.floor(0.95 * (a.length - 1))], max: a.at(-1) };
}
const text = d => { const s = spread(d); return `n ${s.n}, mean ${s.mean.toFixed(1)} %, 95 of 100 within ${s.p95.toFixed(1)} %, worst ${s.max.toFixed(1)} %`; };

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2]) {
    const ratio = { "with water": [], "without water": [] };
    for (const s of JSON.parse(readFileSync(process.argv[2])).sets) {
      const P = s.components.map(id => pure(id)), MW = P.map(p => p.MW);
      for (const row of s.rows) {
        const f = row.slice(1, -1); f.push(1 - f.reduce((a, b) => a + b, 0));
        const n = each(f, (a, i) => a / MW[i]), x = s.basis === "mass" ? f.map((a, i) => a / MW[i] / n) : f;
        if (x.some(v => v > 0.999)) continue;
        try { const r = row.at(-1) / Math.exp(each(x, (v, i) => v * Math.log(P[i].property("liquidViscosity", row[0])))); if (Number.isFinite(r)) ratio[s.components.includes("water") ? "with water" : "without water"].push(r); } catch { /* a component without a viscosity record */ }
      }
    }
    for (const [name, a] of Object.entries(ratio)) { a.sort((p, q) => p - q); console.log(`${name}: ${a.length} values; measured viscosity over the rule's: ${[0.05, 0.25, 0.5, 0.75, 0.95].map(p => `${100 * p} % ${a[Math.floor(p * (a.length - 1))].toFixed(2)}`).join(", ")}`); }
  } else {
    const all = mixtures(JSON.parse(readFileSync(new URL("data/transport/liquid_conductivity.json", import.meta.url))).sets);
    const dev = (m, r) => 100 * (RULES[r](m) / m.measured - 1);
    for (const kind of ["thermoml", "article"]) for (const water of [true, false]) {
      const part = all.filter(m => m.set.kind === kind && m.set.components.includes("water") === water);
      console.log(`${kind}, ${water ? "with" : "without"} water`);
      for (const r of Object.keys(RULES)) console.log(`  ${r}: ${text(part.map(m => dev(m, r)))}`);
    }
    for (const water of [true, false]) console.log(`Li, all ${water ? "with" : "without"} water: ${text(all.filter(m => m.set.components.includes("water") === water).map(m => dev(m, "Li")))}`);
    for (const name of [...new Set(all.map(m => m.set.components.join(" + ")))]) console.log(`Li, ${name}: ${text(all.filter(m => m.set.components.join(" + ") === name).map(m => dev(m, "Li")))}`);
  }
}
