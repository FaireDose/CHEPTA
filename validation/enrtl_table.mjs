/**
 * Electrolyte NRTL beside Pitzer, against measured values (proposal 0035, step E11): the tables of docs/decisions/2026-12-31-01-electrolyte-nrtl.md.
 *   node validation/enrtl_table.mjs [flash|heats|strong|crystals] [--all]
 */
import { readFileSync } from "node:fs";
import { calculate, deviation, measuredBrines, solution, useModel } from "../test/helpers/brines.js";
import * as H from "../test/helpers/heats.js";
import * as C from "./salt_crystals_table.mjs";
import { componentRecord, findComponent } from "../src/thermo/components.js";
import { strongHeat } from "../src/thermo/electrolyte/strong.js";

const f = (v, n = 1) => (Number.isFinite(v) ? v.toFixed(n) : "-"), W = 1 / 0.018015268, MMHG = 101.325 / 760;
const both = fn => ["PITZER", "ENRTL"].map(m => { useModel(m); C.useModel(m); return fn(m); });
const read = n => JSON.parse(readFileSync(new URL(`./data/electrolytes/${n}.json`, import.meta.url)));
const spread = v => ({ n: v.length, avg: v.reduce((a, x) => a + Math.abs(x), 0) / v.length, max: v.reduce((a, x) => (Math.abs(x) > Math.abs(a) ? x : a), 0) });

/** Pressures and boiling points of strong_pressures.json: [{ salt, use, what, t, m, w, pw, pa, cw, ca } or { ..., T, calc }] in mm Hg and °C, with the electrolyte NRTL model. */
export function strong(model = "ENRTL") {
  useModel(model);
  const out = [];
  for (const s of read("strong_pressures").sets) for (const r of s.rows) {
    const M = componentRecord(findComponent(s.salt)).MW, x0 = r[0];
    const m = s.columns[0] === "mol_kg" ? x0 : s.columns[0] === "x" ? x0 / (1 - x0) * W : s.columns[0].startsWith("g_per") ? 10 * x0 / M : 1000 * x0 / (100 - x0) / M;
    const { sys, z } = solution({ [s.salt]: m }, []), row = { salt: s.salt, use: s.use, m, percent: 100 * m * M / (1000 + m * M) };
    if (s.what.startsWith("boiling")) {
      const T = s.columns[1] === "T_K" ? r[1] : 373.124 + r[1] * z[1];
      try { row.calc = sys.bubbleT(z, 101.325).T - 273.15; } catch (e) { row.refused = e.message; }
      out.push({ ...row, what: "boiling", T: T - 273.15 });
    } else {
      try { const b = sys.bubbleP(z, r[1] + 273.15); row.cw = b.P * b.y[0] / MMHG; row.ca = b.P * b.y[1] / MMHG; } catch (e) { row.refused = e.message; }
      out.push({ ...row, what: "pressure", t: r[1], pw: r[2], pa: r[3] });
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const want = process.argv.slice(2).filter(a => !a.startsWith("--")), all = process.argv.includes("--all"), on = k => !want.length || want.includes(k);
  if (on("flash")) {
    console.log("| Measured set | Points | Pitzer: average, largest % | Electrolyte NRTL |\n|---|---|---|---|");
    for (const s of measuredBrines().sets.filter(q => q.what !== "other")) {
      const [p, e] = both(() => deviation(calculate(s)));
      console.log(`| ${s.name} | ${s.rows.length} | ${f(p.average, 2)}, ${f(p.largest)} (${p.n}) | ${f(e.average, 2)}, ${f(e.largest)} (${e.n}) |`);
    }
  }
  if (on("heats")) {
    console.log("\n| Heat of dilution, 25 °C, kJ/mol | to mol/kg | largest heat | Pitzer: average, largest | Electrolyte NRTL |\n|---|---|---|---|---|");
    const TOP = { NaCl: 6, KCl: 5, NaOH: 8, KOH: 8, HCl: 8, HNO3: 8, H2SO4: 7, CaCl2: 6.6, Na2SO4: 3, MgCl2: 6, "(NH4)2SO4": 6, Na2CO3: 3 };
    for (const [s, top] of Object.entries(TOP)) { const [p, e] = both(() => H.spread(H.dilution(s, top))); console.log(`| ${s} | ${top} | ${f(e.size)} | ${f(p.average, 2)}, ${f(p.largest, 2)} | ${f(e.average, 2)}, ${f(e.largest, 2)} |`); }
    console.log("\n| Heat capacity of the solution | Points | Pitzer: average, largest % | Electrolyte NRTL |\n|---|---|---|---|");
    for (const s of ["NaCl", "HCl", "NaOH", "KOH", "HNO3", "H2SO4", "CaCl2", "Na2SO4", "NaBr", "LiCl", "K2CO3", "KHCO3", "Mg(NO3)2"]) { const [p, e] = both(() => H.spread(H.capacities(s, TOP[s] ?? 9), true)); console.log(`| ${s} | ${e.n} | ${f(p.average, 2)}, ${f(p.largest)} | ${f(e.average, 2)}, ${f(e.largest)} |`); }
    const [p, e] = both(() => spread(H.neutralisation().map(r => r.calculated - r.value))); console.log(`\nHeat of neutralisation, ${p.n} values near 59 kJ/mol: Pitzer ${f(p.avg, 2)}, ${f(p.max, 2)}; electrolyte NRTL ${f(e.avg, 2)}, ${f(e.max, 2)} kJ/mol`);
    console.log("\nEnthalpy against the measured table (heat only), J/g\n| | % | °C | Pitzer | Electrolyte NRTL |\n|---|---|---|---|---|");
    for (const [id, ws] of [["nitric-acid", [30, 36, 40, 43]], ["nitric-acid", [50, 60, 69]], ["hydrogen-chloride", [20, 30, 37]], ["sodium-hydroxide", [30, 40, 50]], ["potassium-hydroxide", [40, 50]], ["sulfuric-acid", [40, 60, 72]]]) for (const w of ws) for (const t of [25, 60, 90]) {
      const v = both(m => { const q = strongHeat(id), M = componentRecord(id).MW, { sys, z } = solution({ [id]: w / (100 - w) / M * 1000 }, []); try { if (m === "PITZER" && w > q.hot_from_percent) return NaN; return sys.enthalpy("liquid", t + 273.15, 3000, z) / (z[0] / W * 1000 + z[1] * M) - q.table(w, t + 273.15); } catch { return NaN; } });
      console.log(`| ${id} | ${w} | ${t} | ${f(v[0])} | ${f(v[1])} |`);
    }
  }
  if (on("strong")) {
    const rows = strong();
    console.log("\n| Strong solution | to % by mass | °C | Points | Pressure of water: average, largest % | of the acid | Boiling point at 1 atm: average, largest K |\n|---|---|---|---|---|---|---|");
    for (const s of [...new Set(rows.map(r => r.salt))]) for (const use of ["fitted", "held back"]) {
      const q = rows.filter(r => r.salt === s && r.use === use && !r.refused), P = q.filter(r => r.what === "pressure"), B = q.filter(r => r.what === "boiling"), a = P.filter(r => r.pa);
      if (!q.length) continue;
      const w = P.length ? spread(P.map(r => 100 * (r.cw / r.pw - 1))) : null, g = a.length ? spread(a.map(r => 100 * (r.ca / r.pa - 1))) : null, b = B.length ? spread(B.map(r => r.calc - r.T)) : null, t = P.length ? P.map(r => r.t) : B.map(r => r.T);
      console.log(`| ${s}, ${use} | ${f(Math.max(...q.map(r => r.percent)))} | ${f(Math.min(...t), 0)} to ${f(Math.max(...t), 0)} | ${q.length} | ${w ? `${f(w.avg)}, ${f(w.max)}` : "-"} | ${g ? `${f(g.avg)}, ${f(g.max)}` : "-"} | ${b ? `${f(b.avg)}, ${f(b.max)}` : "-"} |`);
    }
    if (all) for (const r of rows) console.log(r.what === "boiling" ? `${r.salt} ${f(r.percent)} % boils at ${f(r.T)}, calculated ${f(r.calc)}` : `${r.salt} ${f(r.percent)} % ${r.t} °C water ${r.pw} ${f(r.cw, 2)}${r.pa ? ` acid ${r.pa} ${f(r.ca, 2)}` : ""}`, r.refused ?? "");
  }
  if (on("crystals")) {
    const [p, e] = both(() => C.pure()), solids = [...new Set(p.map(r => r.solid))];
    console.log("\n| Solubility of | Points | Pitzer: average, largest % | Electrolyte NRTL |\n|---|---|---|---|");
    for (const s of solids) { const g = v => { const q = v.filter(r => r.solid === s && r.d !== null); return `${f(spread(q.map(r => r.d)).avg)}, ${f(spread(q.map(r => r.d)).max)} (${q.length})`; }; console.log(`| ${s} | ${p.filter(r => r.solid === s).length} | ${g(p)} | ${g(e)} |`); }
  }
}
