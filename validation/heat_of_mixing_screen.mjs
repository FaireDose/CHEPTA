// Heats of mixing of CHEPTA's default NRTL pairs at 25 °C, two comparisons:
//   1. with Modified UNIFAC 2.0 (a prediction): a warning sign that says where to look, not a proof;
//   2. both of them with the measured heats in validation/data/*_HE_*.json.
// Most NRTL pairs were fitted to boiling data, which say little about heat (decision 2027-01-01-01).
// Run: node validation/heat_of_mixing_screen.mjs [--limit 1000] [--rows 40]
import { readFileSync, readdirSync } from "node:fs";
import { system } from "../src/index.js";

const arg = (name, d) => { const i = process.argv.indexOf(name); return i < 0 ? d : Number(process.argv[i + 1]); };
const LIMIT = arg("--limit", 1000), ROWS = arg("--rows", 40);
const at = f => new URL(`../${f}`, import.meta.url);
const heats = (i, j, model) => {
  const s = system({ components: [i, j], model });
  return [0.2, 0.5, 0.8].map(x => s.excessEnthalpy([1 - x, x], 298.15));
};

const file = JSON.parse(readFileSync(at("src/data/binaries.json"), "utf8"));
const pairs = (Array.isArray(file) ? file : Object.values(file).find(Array.isArray)).filter(p => p.model === "NRTL" && p.default);
const out = [], not = [];
for (const p of pairs) {
  try {
    const a = heats(p.i, p.j, "NRTL"), b = heats(p.i, p.j, "MOD-UNIFAC-2");
    const d = Math.max(...a.map((v, k) => Math.abs(v - b[k])));
    if (Number.isFinite(d)) out.push({ pair: `${p.i} + ${p.j}`, d, a, b }); else not.push(p);
  } catch { not.push(p); }
}
out.sort((x, y) => y.d - x.d);
// All differences zero would mean that both names gave the same model.
if (!out.some(o => o.d > 1)) throw new Error("The two models give the same numbers: one of the names is not what it seems.");
const f = v => v.map(x => x.toFixed(0)).join(" / ");
console.log(`${pairs.length} default NRTL pairs, ${out.length} compared (${not.length} without groups for Modified UNIFAC 2.0).`);
console.log(`More than ${LIMIT} J/mol apart: ${out.filter(o => o.d > LIMIT).length}. Heat of mixing at 25 °C in J/mol, x(second) = 0.2 / 0.5 / 0.8:\n`);
console.log("| Pair | Largest difference | NRTL | Modified UNIFAC 2.0 |\n|---|---:|---|---|");
for (const o of out.slice(0, ROWS)) console.log(`| ${o.pair} | ${o.d.toFixed(0)} | ${f(o.a)} | ${f(o.b)} |`);

console.log("\nAgainst measured heats, mean distance in J/mol:\n\n| File | Points | Largest heat | NRTL | Modified UNIFAC 2.0 |\n|---|---:|---:|---:|---:|");
for (const name of readdirSync(at("validation/data/")).filter(n => /_HE_.*\.json$/.test(n))) {
  const d = JSON.parse(readFileSync(at(`validation/data/${name}`), "utf8"));
  const col = re => (d.columns ?? []).findIndex(c => re.test(c));
  const ix = col(/^x/), it = col(/^T/), ih = col(/^h/i), rows = d.rows ?? d.points ?? [];
  const J = /kJ/.test(d.columns?.[ih] ?? "") ? 1000 : 1;
  const miss = model => {
    try {
      const s = system({ components: d.components, model });
      const e = rows.map(r => Math.abs(s.excessEnthalpy([r[ix], 1 - r[ix]], it < 0 ? d.T_K : r[it]) - J * r[ih]));
      return (e.reduce((a, b) => a + b, 0) / e.length).toFixed(0);
    } catch { return "-"; }
  };
  console.log(`| ${name} | ${rows.length} | ${Math.max(...rows.map(r => J * Math.abs(r[ih]))).toFixed(0)} | ${miss("NRTL")} | ${miss("MOD-UNIFAC-2")} |`);
}
