/**
 * Sodium sulfite and bisulfite with sulfur dioxide: the engine against the measured values (decision 2026-12-31-06).
 *   node validation/sulfites_table.mjs            both ion models side by side, what the fit used and what it did not
 *   node validation/sulfites_table.mjs --rows     every value
 * Measured values: validation/data/electrolytes/sulfite_measured.json. The fit (validation/python/sulfites.py) leaves H+ out; here it is in.
 */
import { readFileSync } from "node:fs";
import { ionLiquid } from "../src/thermo/electrolyte/liquid.js";
import { CRYSTALS, crystalFor, crystalFunctions } from "../src/thermo/electrolyte/crystals.js";
import { quietly } from "../src/util/ranges.js";
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop());

export const measured = JSON.parse(readFileSync(new URL("data/electrolytes/sulfite_measured.json", import.meta.url), "utf8"));
const W = 1 / 0.018015268, MMHG = 0.1333224, K0 = 273.15, IDS = ["water", "sodium-hydroxide", "sulfur-dioxide", "sodium-sulfate", "sodium-chloride"];
const MW = { Na2SO3: 126.0418, Na2S2O5: 190.1046, Na2SO4: 142.0412, SO2: 64.0638, NaHSO3: 104.0609, NaOH: 39.9971 };

/** ln of the pressures of water and SO2 (kPa), pH and the liquid; amounts per kg of water put in with NaOH, SO2 and Na2SO4 */
export function liquids(model) {
  const all = ionLiquid(IDS, null, model), salt = ionLiquid(["water", "sodium-chloride"], null, model), fn = new Map(CRYSTALS.map(c => [c.id, [c, crystalFunctions(crystalFor(c, model), all.heatOf)]]));
  const at = (T, l) => quietly(() => all.evaluate(T, [l.water, l.NaOH ?? 0, l.SO2 ?? 0, l.Na2SO4 ?? 0, 0]));
  return { at, pSO2: (T, l) => Math.exp(at(T, l).lnp[2]), lnaw: (T, l) => at(T, l).lnaw, pH: (T, l) => at(T, l).solution.pH, nacl: m => quietly(() => salt.evaluate(298.15, [W, m])).lnaw,
    /** how many per cent too much (+) or too little (-) of the salts the model dissolves: the amount x(1+e) that it calls saturated */
    solubility(id, T, l) {
      const [c, f] = fn.get(id), off = k => { const e = at(T, { ...l, NaOH: (l.free ?? 0) + (l.NaOH - (l.free ?? 0)) * k, SO2: l.SO2 * k }); return quietly(() => all.product(e, c.ions, c.water).value - f.lnK(T)); };
      let a = 0.4, b = 1.6; if (off(b) < 0) return NaN;
      for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (off(m) > 0) b = m; else a = m; }
      return 100 * (a - 1);
    } };
}
/** mass percent of Na2SO3 and Na2S2O5 as NaOH, SO2 and water */
const mixed = (a, b) => { const s3 = a / MW.Na2SO3, s5 = b / MW.Na2S2O5; return { water: (100 - a - b) / 18.015268 - s3, NaOH: 2 * s3 + 2 * s5, SO2: s3 + 2 * s5 }; };
// NaOH + SO2 give water: 2 NaOH + SO2 = Na2SO3 + H2O, 2 NaOH + 2 SO2 = Na2S2O5 + H2O
const perKg = l => { const w = l.water / W; return Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v / w])); };
const mix = (a, b) => { const l = mixed(a, b); l.water = (100 - a - b) / 18.015268 - a / MW.Na2SO3 - b / MW.Na2S2O5; return perKg(l); };
const ratio = (S, C, so4) => perKg({ water: 100 - C / 2, NaOH: C, SO2: S, Na2SO4: so4 ? so4[0] / MW.Na2SO4 / (so4[1] / 18.015268) * 100 : 0 });

/** [{ name, use, rows: [[label, difference in % or in pH]], unit }] */
export function compare(model) {
  const E = liquids(model), out = [], d = measured, put = (name, rows, unit = "%") => {
    for (const use of ["fit", "test"]) { const r = rows.filter(x => (x[2] ? "fit" : "test") === use); if (r.length) out.push({ name, use, unit, rows: r.map(x => x.slice(0, 2)) }); }
  };
  const used = (set, k) => set.use === "fit" && k % (set.every ?? 1) === 0, pct = (c, m) => 100 * (c / m - 1);
  let s = d.isopiestic_25C.Na2SO3;
  put("activity of water, Na2SO3, 25 °C", s.rows.map(([n, m], k) => [`${m}`, pct(Math.exp(E.lnaw(298.15, perKg({ water: W - m, NaOH: 2 * m, SO2: m }))), Math.exp(E.nacl(n))), used(s, k)]));
  s = d.NaHSO3_25C.pressures;
  const bis = m => ({ water: W, NaOH: m, SO2: m });
  put("pressure of water, NaHSO3, 25 °C", s.rows.map(([m, p], k) => [`${m}`, pct(Math.exp(E.lnaw(298.15, bis(m))), p / s.water_alone_mmHg), used(s, k)]));
  put("pressure of SO2, NaHSO3, 25 °C", s.rows.map(([m, , p], k) => [`${m}`, pct(E.pSO2(298.15, bis(m)), p * MMHG), s.use_SO2 === "fit" && used(s, k)]));
  s = d.NaHSO3_25C.pH;
  put("pH of NaHSO3, 25 °C, to 7 mol/kg", s.rows.map(([m, v]) => [`${m}`, E.pH(298.15, bis(m)) - v, false]), "pH");
  s = d.SO2_pressure.reason;
  for (const q of s.series) put(`SO2 over sulfite, Reason 2001`, q.rows.map(([r, p]) => [`series ${q.name}, ${q.t_C} °C, S/C ${r}`, pct(E.pSO2(q.t_C + K0, ratio(r * q.C, q.C, q.Na2SO4)), p * MMHG), used(q, 0)]));
  for (const q of s.temperature) put(`SO2 over sulfite, Reason 2001`, q.rows.map(([t, p]) => [`series ${q.name}, ${t} °C`, pct(E.pSO2(t + K0, ratio(q.S_over_C * q.C, q.C, q.Na2SO4)), p * MMHG), false]));
  s = d.SO2_pressure.johnstone;
  put("SO2 over sulfite, Johnstone 1938", s.rows.flatMap((r, k) => [90, 70, 50, 35].map((t, i) => r[2 + i] && [`S ${r[0]} C ${r[1]}, ${t} °C`, pct(E.pSO2(t + K0, ratio(r[0], r[1])), r[2 + i] * MMHG), used(s, k)]).filter(Boolean)));
  s = d.SO2_over_salt.water;
  put("SO2 in water, 1 atm, 20 to 50 °C", s.rows.map(([t, g]) => [`${t} °C`, pct(E.pSO2(t + K0, { water: W, SO2: 10 * g / MW.SO2 }), 101.325), false]));
  s = d.SO2_over_salt.Na2SO4;
  put("SO2 in Na2SO4 solution, 1 atm, 20 to 50 °C", s.rows.map(([t, n, g]) => [`${t} °C, ${n} g`, pct(E.pSO2(t + K0, { water: W, Na2SO4: 10 * n / MW.Na2SO4, SO2: 10 * g / MW.SO2 }), 101.325), false]));
  s = d.SO2_over_salt.NaHSO3;
  put("SO2 in NaHSO3 solution, 1 atm, 20 to 60 °C", s.rows.map(([t, n, g, b]) => { const na = b / MW.SO2, so2 = g / MW.SO2; return [`${t} °C, ${n} mol/L`, pct(E.pSO2(t + K0, perKg({ water: (100 - g - na * MW.NaOH) / 18.015268, NaOH: na, SO2: so2 })), 101.325), false]; }));
  s = d.SO2_over_salt["NaHSO3, hot"];
  // litres to kg of water: the density of water at that temperature, 0.958 to 0.943 kg/l from 100 to 120 °C, taken as 0.95
  put("SO2 over 0.3 mol/L NaHSO3, 100 to 120 °C", s.rows.map(([T, , p, m]) => [`${T} K`, pct(E.pSO2(T, { water: W, NaOH: 0.3 / 0.95, SO2: (0.3 + m) / 0.95 }), p * 101.325), false]));
  const id = c => c.replace(" ", "·"), solid = (name, c, t, l, f) => [`${name} ${t} °C`, E.solubility(id(c), Math.max(t, 0.01) + K0, l), f];
  for (const q of d.solubility.tables) put(`${q.solid}, in water`, q.rows.map(([t, w], k) => solid(q.original.split(" ")[0], q.solid, t, q.solid === "Na2S2O5" ? mix(0, w) : mix(w, 0), used(q, k))));
  for (const q of d.solubility.both) for (const c of ["Na2SO3 7H2O", "Na2SO3", "Na2S2O5"]) put(`${c}, beside the other salt`, q.rows.filter(r => r[2] === c).map((r, k) => solid(`${r[0]} + ${r[1]} %,`, c, q.t_C, mix(r[0], r[1]), used(q, k))));
  for (const c of ["Na2SO3 7H2O", "Na2SO3"]) {
    let k = -1;
    put(`${c}, in water`, d.solubility.in_NaOH[c].filter(r => r[0] === 0).map(([, m, T]) => solid(`${m}`, c, +(T - K0).toFixed(2), perKg({ water: W - m, NaOH: 2 * m, SO2: m }), false)));
    const caustic = d.solubility.in_NaOH[c].filter(r => r[0] > 0).map(r => [r, model === "PITZER" && ++k % 2 === 0]);
    for (const [label, take] of [["3 to 15 %", x => x < 0.18], ["20 and 30 %", x => x >= 0.18]]) put(`${c}, in caustic of ${label}`, caustic.filter(([r]) => take(r[0])).map(([[x, m, T], f]) => { const kg = 1 - x, n = x * 1000 / MW.NaOH / kg, s3 = m / kg; return solid(`${m} in ${100 * x} % NaOH`, c, +(T - K0).toFixed(2), { ...perKg({ water: W - s3, NaOH: n + 2 * s3, SO2: s3 }), free: n / (1 - s3 / W) }, f); }));
  }
  const by = new Map();
  for (const r of out) { const k = `${r.name}|${r.use}`; if (by.has(k)) by.get(k).rows.push(...r.rows); else by.set(k, r); }
  return [...by.values()].map(r => { const v = r.rows.map(x => x[1]).filter(Number.isFinite), a = v.map(Math.abs); return { ...r, n: r.rows.length, lost: r.rows.length - v.length, average: a.reduce((x, y) => x + y, 0) / a.length, largest: v.reduce((x, y) => (Math.abs(y) > Math.abs(x) ? y : x), 0), mean: v.reduce((x, y) => x + y, 0) / v.length }; });
}
if (isMain) {
  const [P, N] = ["PITZER", "ENRTL"].map(compare), f = r => (r ? `${r.average.toFixed(r.unit === "pH" ? 2 : 1).padStart(6)} ${r.largest.toFixed(r.unit === "pH" ? 2 : 1).padStart(7)} ${r.mean.toFixed(r.unit === "pH" ? 2 : 1).padStart(7)}${r.lost ? ` (${r.lost} lost)` : ""}` : "");
  console.log("Difference in %, calculated less measured: average, largest, mean            Pitzer                 electrolyte NRTL");
  for (const use of ["test", "fit"]) { console.log(use === "test" ? "Not used in the fit" : "Used in the fit"); for (const n of [...new Set([...P, ...N].map(r => r.name))]) { const a = P.find(r => r.name === n && r.use === use), b = N.find(r => r.name === n && r.use === use); if (a || b) console.log(`  ${n.padEnd(46)} ${String((a ?? b).n).padStart(3)} ${f(a).padEnd(22)}  | ${f(b)}`); } }
  if (process.argv.includes("--rows")) for (const [m, T] of [["PITZER", P], ["ENRTL", N]]) for (const r of T) for (const [l, v] of r.rows) console.log(m, r.use, r.name, "|", l, "|", v.toFixed(2));
}
