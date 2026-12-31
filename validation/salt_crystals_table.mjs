/**
 * Solubilities of salts: calculated by CHEPTA against measured ones (proposal 0035, step E8).
 *   node validation/salt_crystals_table.mjs            the tables of docs/decisions/2026-12-30-12-salt-crystals.md
 *   node validation/salt_crystals_table.mjs --all      every single value
 * Data: validation/data/electrolytes/solubility_measured.json. "used": in the fit of the solubility constant; "held back": in no fit.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as CHEPTA from "../src/index.js";

export const measured = JSON.parse(readFileSync(new URL("./data/electrolytes/solubility_measured.json", import.meta.url)));
const MW = { NaCl: 58.443, KCl: 74.551, NH4Cl: 53.491, CaCl2: 110.98, Na2SO4: 142.04, K2SO4: 174.26, "(NH4)2SO4": 132.14, CaSO4: 136.14, Na2CO3: 105.988, NaHCO3: 84.007, KNO3: 101.10, NaNO3: 84.995 };
const NW = 55.50844, percent = (a, b) => 100 * (a / b - 1);
/** Measured value in mol of the dry salt per kg of water. */
export function molality(salt, unit, row) {
  const v = row[1];
  if (unit.startsWith("mass percent")) return v / (100 - v) / MW[salt] * 1000;
  if (unit.startsWith("g of")) return v * 10 / MW[salt];
  if (unit.startsWith("mmol per litre")) return v / (1000 * row[2] - v * MW[salt] / 1000);
  return v;
}
const systems = new Map();
let MODEL = "PITZER";
/** The ion model of the calculations that follow: "PITZER" (the default) or "ENRTL". */
export const useModel = m => { MODEL = m; systems.clear(); };
const system = salts => { const k = salts.join(); if (!systems.has(k)) systems.set(k, CHEPTA.system({ components: ["water", ...salts], model: MODEL })); return systems.get(k); };
/** The solution left (mol per kg of water, by salt) and the crystals of a mixture stirred at t °C. */
export function stirred(amounts, t_C) {
  const salts = Object.keys(amounts), sys = system(salts), n = [NW, ...Object.values(amounts)], total = n.reduce((a, b) => a + b, 0);
  const r = sys.flash({ z: n.map(v => v / total), T: t_C + 273.15, P: 1000 }), L = r.phases.find(p => p.type === "liquid"), kg = L.composition[0] / NW;
  return { m: Object.fromEntries(salts.map((s, i) => [s, L.composition[i + 1] / kg])), crystals: r.phases.filter(p => p.type === "solid").map(p => p.crystal) };
}
/** Solubility of a salt beside a fixed molality of others: the amount at which its crystal is just in equilibrium. */
export function solubility(salt, others, t_C, guess) {
  // a little more than dissolves: the crystal takes water away, so the others are put in until their molality in the solution is right
  const want = { ...others }, put = { ...others };
  let r = null;
  for (let k = 0; k < 40; k++) {
    r = stirred({ [salt]: guess * 1.04, ...put }, t_C);
    if (!r.crystals.length) { guess *= 1.1; continue; }
    let off = 0;
    for (const s of Object.keys(want)) { const f = want[s] / r.m[s]; off = Math.max(off, Math.abs(f - 1)); put[s] *= f; }
    if (off < 1e-9) break;
  }
  return { m: r.m[salt], crystals: r.crystals };
}
const stats = v => ({ n: v.length, avg: v.reduce((a, x) => a + Math.abs(x), 0) / v.length, max: v.reduce((a, x) => Math.max(a, Math.abs(x)), 0) });

/** Every measured solubility in pure water: [{ solid, salt, use, source, t, m, calc, crystal, d }] */
export function pure() {
  const out = [], add = (solid, salt, use, source, t, m) => {
    let calc = null, crystals = [], why = null;
    try { ({ m: calc, crystals } = solubility(salt, {}, t, m)); } catch (e) { why = e.message; }
    out.push({ solid, salt, use, source, t, m, calc, crystal: crystals.join(" + "), d: calc === null ? null : percent(calc, m), why });
  };
  for (const s of measured.tables) for (const r of s.rows) add(s.solid, s.salt, s.use, s.source, r[0], molality(s.salt, s.unit, r));
  for (const s of measured.archive) for (const r of s.rows) add(s.solid, s.solid.split(" ")[0], s.use, s.doi, r[0], r[1]);
  return out;
}
/** Mixtures: the first salt's solubility beside the measured amount of the other, or both where both crystals are there. */
export function mixtures() {
  const out = [];
  const [hcl, hot, ...rest] = measured.mixtures;
  for (const [a, b] of hcl.rows) if (a > 0) { const c = solubility("NaCl", { HCl: a }, 25, b); out.push({ set: "NaCl in HCl, 25 °C", t: 25, other: a, m: b, calc: c.m, d: percent(c.m, b), crystal: c.crystals.join(" + ") }); }
  const both = (set, t, x, y, a, b) => {
    const r = stirred({ [a]: x * 1.15, [b]: y * 1.15 }, t);
    for (const [s, m] of [[a, x], [b, y]]) out.push({ set, t, salt: s, m, calc: r.m[s], d: percent(r.m[s], m), crystal: r.crystals.join(" + ") });
  };
  for (const [t, x, y] of hot.rows) try { both("NaCl and KCl together, 0 to 100 °C", t, x * 10 / MW.NaCl, y * 10 / MW.KCl, "NaCl", "KCl"); } catch (e) { out.push({ set: "NaCl and KCl together, 0 to 100 °C", t, why: e.message }); }
  for (const s of rest) for (const [t, x, y, solids] of s.rows) {
    const [a, b] = s.salts, set = `${a} with ${b} (ThermoML)`;
    if (!(x > 0 && y > 0)) continue;
    try {
      const both1 = solids.includes("+") || solids.includes("?");
      if (both1) continue;
      const one = solids.startsWith("NaCl") ? "NaCl" : solids.startsWith("KCl") ? "KCl" : "Na2SO4", other = one === a ? b : a, m = one === a ? x : y, o = one === a ? y : x;
      if (measured.archive_left_out[s.doi]) continue;
      const c = solubility(one, { [other]: o }, t, m);
      out.push({ set: `${one} beside ${other}, ${t} °C`, group: set, doi: s.doi, t, other: o, m, calc: c.m, d: percent(c.m, m), crystal: c.crystals.join(" + ") });
    } catch (e) { out.push({ set, t, m: x, why: e.message }); }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rows = pure(), f = (v, d = 1) => (v === null || v === undefined ? "-" : v.toFixed(d));
  if (process.argv.includes("--all")) for (const r of [...rows, ...mixtures()]) console.log(r.set ?? r.solid, r.use ?? "", f(r.t, 2), f(r.other, 3), f(r.m, 4), f(r.calc, 4), `${f(r.d, 2)} %`, r.crystal ?? "", r.why?.slice(0, 90) ?? "", r.source ?? r.doi ?? "");
  console.log("\nSolubility in water, difference from measured values, %");
  console.log(`${"crystal".padEnd(16)}${"used: °C".padEnd(14)}n   avg  max   held back: °C      n   avg  max   refused`);
  for (const solid of new Set(rows.map(r => r.solid))) {
    const all = rows.filter(r => r.solid === solid), other = all.filter(r => r.d !== null && r.crystal !== solid.replace(" ", "·")), of = all.filter(r => !other.includes(r)), part = use => { const v = of.filter(r => (r.use === "fit") === use && r.d !== null); if (!v.length) return "-".padEnd(31); const s = stats(v.map(r => r.d)), t = v.map(r => r.t); return `${`${Math.min(...t).toFixed(0)} to ${Math.max(...t).toFixed(0)}`.padEnd(14)}${String(s.n).padEnd(4)}${s.avg.toFixed(1).padEnd(5)}${s.max.toFixed(1).padEnd(6)}`; };
    console.log(solid.padEnd(16) + part(true) + "  " + part(false) + "  " + `${of.filter(r => r.d === null).length}${other.length ? `; ${other.length} where another crystal is the stable one` : ""}`);
  }
  console.log("\nMixtures, none used in a fit");
  const mix = mixtures();
  for (const set of new Set(mix.map(r => r.set))) { const v = mix.filter(r => r.set === set && r.d !== undefined), s = v.length ? stats(v.map(r => r.d)) : { n: 0, avg: NaN, max: NaN }; console.log(`${set.padEnd(44)}${String(s.n).padEnd(5)}${s.avg.toFixed(1).padEnd(6)}${s.max.toFixed(1)}   refused ${mix.filter(r => r.set === set && r.why).length}`); }
}
