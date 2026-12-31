/**
 * Strong acids and caustic with their heat only (decision 2026-12-30-13): water with one of H2SO4, HCl, HNO3, NaOH or KOH, stronger than the ion model
 * allows. The enthalpy comes from measured heats (src/data/strong-solutions.json, made by validation/python/strong_solutions.py), on the zeros of the ion model
 * (src/thermo/electrolyte/enthalpy.js), so such a stream can be mixed with any other one. It has no pH, no boiling point and no vapour.
 *
 * Per mol of acid or base with n mol of water:   H = n H_water(T) + H0 + L(w) + C(w) (T - T0) + S(w) (T - T0)^2 / 2
 *
 * No step where the table hands over to the ion model. The ion model ends beyond its own data and is there up to 12 J/g off the measured heats. Its value at that
 * strength is kept, and the difference fades out over the next `fade_percent` % by mass (a cubic with zero slope at both ends).
 *
 * Hot and rather strong: above 75 °C (HCl, HNO3, H2SO4; `hot_K`) the ion model already ends at a lower strength. In between, the enthalpy is the ion model's at `hot_K`
 * plus the heat capacity of the table, reached over 2 % by mass, so there is no step there either.
 *
 * Boiling is not calculated. Old measured vapour pressures (International Critical Tables 1928) only decide when a strong stream is refused because it would boil, or
 * gets a warning because it is near.
 */
import data from "../../data/strong-solutions.json" with { type: "json" };
import { ionLiquid } from "./liquid.js";
import { densityAlone, saltAlone, shownProperties, solutionProperties } from "./solution.js";
import { componentRecord } from "../components.js";
import { pieces } from "../../util/interpolate.js";
import { fail, failRange } from "../../util/errors.js";

const T0 = 298.15, W = componentRecord("water").MW, TRACE = 1e-9, HOT_RAMP = 2;
export const NEAR_BOILING_K = 10;
/**
 * Where the table takes over from each ion model. Electrolyte NRTL goes on by itself to the end of the tables of HCl, NaOH and KOH, so only two are left; it needs no
 * lower limit when hot.
 */
const HANDOVER = { "sulfuric-acid": 73, "nitric-acid": 70 };
const limitsOf = (id, model) => {
  if (model !== "ENRTL") return data[id];
  const w = HANDOVER[id];
  return w ? { ...data[id], ion_to_percent: w, hot_from_percent: w, ramp_from_percent: w, hot_K: data.T_K[1] } : null;
};
const [T_LOW, T_HIGH] = data.T_K, C = T => `${(T - 273.15).toFixed(1)} °C`;
export const STRONG_IDS = Object.keys(data).filter(k => data[k].heat);

/** A monotone cubic through rows [x, y1, y2 ...]: x → [y1, y2 ...] (F. N. Fritsch, R. E. Carlson, SIAM J. Numer. Anal. 17 (1980) 238; harmonic mean of the slopes). */
function cubic(rows) {
  const n = rows.length, slope = (i, k) => (rows[i + 1][k] - rows[i][k]) / (rows[i + 1][0] - rows[i][0]);
  const m = rows.map((r, i) => r.map((_, k) => {
    if (!k) return 0;
    if (i === 0) return slope(0, k);
    if (i === n - 1) return slope(n - 2, k);
    const a = slope(i - 1, k), b = slope(i, k), ha = r[0] - rows[i - 1][0], hb = rows[i + 1][0] - r[0];
    return a * b > 0 ? 3 * (ha + hb) / ((2 * hb + ha) / a + (hb + 2 * ha) / b) : 0;
  }));
  return x => {
    let i = 0;
    while (i < n - 2 && x > rows[i + 1][0]) i++;
    const h = rows[i + 1][0] - rows[i][0], t = Math.min(1, Math.max(0, (x - rows[i][0]) / h)), u = 1 - t;
    return rows[i].slice(1).map((y, j) => { const k = j + 1; return y * u * u * (1 + 2 * t) + rows[i + 1][k] * t * t * (3 - 2 * t) + h * t * u * (u * m[i][k] - t * m[i + 1][k]); });
  };
}
/** Straight lines between rows, held at the ends. */
function line(rows, x) {
  let i = 0;
  while (i < rows.length - 2 && x > rows[i + 1][0]) i++;
  const t = Math.min(1, Math.max(0, (x - rows[i][0]) / (rows[i + 1][0] - rows[i][0])));
  return rows[i].slice(1).map((y, k) => y + t * (rows[i + 1][k + 1] - y));
}
const smooth = x => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

const made = new Map();
/** The heat of one acid or base: { h(w, T), pressure(w, T), boiling(w, P), density(w, T) }, w in % by mass, h in J/g, kPa, K, kg/m3. */
export function strongHeat(id, model = "PITZER") {
  if (made.has(id + model)) return made.get(id + model);
  const d = limitsOf(id, model), liq = ionLiquid(["water", id], null, model), at = cubic(d.heat);
  const H0 = d.from_pure_liquid ? 0 : liq.standard(1).h(T0), mol = w => [(100 - w) / 100 / W, w / 100 / d.MW];   // mol in 1 g
  const table = (w, T) => { const [nw, ns] = mol(w), [L, Cp, S] = at(w), x = T - T0; return (nw > 0 ? nw * liq.standard(0).h(T) : 0) + ns * (H0 + L + Cp * x + S * x * x / 2); };
  const ion = (w, T) => { liq.reset(); return liq.enthalpy(liq.evaluate(T, mol(w), { slopes: "T" })); };
  // what the table must be moved by at the handover, by temperature
  const gap = pieces(T => ion(d.ion_to_percent, T) - table(d.ion_to_percent, T), { from: T_LOW, to: T_HIGH, width: 20 });
  function h(w, T) {
    if (w >= d.ion_to_percent) {
      const f = 1 - smooth((w - d.ion_to_percent) / data.fade_percent);
      return table(w, T) + (f > 0 ? f * gap(Math.min(T, d.hot_K)) : 0);
    }
    if (T <= d.hot_K) return ion(w, T);
    const r = smooth((w - d.ramp_from_percent) / HOT_RAMP), a = ion(w, d.hot_K);
    return a + (r < 1 ? (1 - r) * (ion(w, T) - a) : 0) + (r > 0 ? r * (table(w, T) - table(w, d.hot_K)) : 0);
  }
  const out = { ...d, id, h, table, pressure: (w, T) => { const [A, B] = line(d.boiling, w); return 10 ** (A - B / T); }, boiling: (w, P) => { const [A, B] = line(d.boiling, w); return B / (A - Math.log10(P)); },
    density: (w, T) => densityAlone(id, w, T) };
  made.set(id + model, out);
  return out;
}

/** The strong acid or base of a composition { i, id, percent }, or null: water with one of the five and nothing else, above what the ion model allows when hot. */
export function strongPart(ids, z, model = "PITZER") {
  const iw = ids.indexOf("water"), here = z.map((v, i) => i).filter(i => i !== iw && z[i] > TRACE);
  if (here.length !== 1 || !STRONG_IDS.includes(ids[here[0]])) return null;
  const i = here[0], d = limitsOf(ids[i], model);
  if (!d || (ids[i] === "hydrogen-chloride" && !(z[iw] > 0))) return null;   // dry hydrogen chloride is a gas
  const a = z[i] * d.MW, percent = 100 * a / (a + (z[iw] ?? 0) * W);
  return percent > d.hot_from_percent ? { i, id: ids[i], percent } : null;
}
/** What a stream with its heat only cannot do, with the way out. */
export const HEAT_ONLY = "Strong acid or caustic, heat only: boiling, pH and fumes are not calculated";
export const DILUTE_FIRST = "Dilute it in a mixer first";
const limits = () => STRONG_IDS.map(k => `${data[k].formula} ${data[k].ion_to_percent.toFixed(0)} %`).join(", ");
export const refuseStrong = what => fail("NOT_AVAILABLE", `${what} cannot take strong acid or caustic: only its heat is known, not its vapour. What to do: ${DILUTE_FIRST.toLowerCase()}, to below ${limits()} by mass.`);

/**
 * The flash of such a stream: a liquid at T, or at the enthalpy H (J/mol), P in kPa. Refused: outside the table, and where it would boil.
 * @returns the result of src/equilibrium/flash.js; its liquid carries aqueous.heat_only
 */
export function strongFlash(ids, names, z, { T, P, H }, model = "PITZER") {
  const s = strongPart(ids, z, model), q = strongHeat(s.id, model), w = s.percent, name = names[s.i], iw = ids.indexOf("water");
  if (w > q.max_percent * (1 + 1e-9)) throw failRange("OUT_OF_RANGE", `${name}, ${w.toFixed(1)} % by mass: its heat is known up to ${q.max_percent} %. What to do: give a weaker feed.`);
  const grams = z[s.i] * q.MW + (z[iw] ?? 0) * W, h = t => q.h(w, t) * grams;
  const where = `${name}, ${w.toFixed(1)} % by mass`, boil = q.boiling(w, P);
  const hot = t => failRange("OUT_OF_RANGE", `${where}, ${t}: it would boil (at about ${(boil - 273.15).toFixed(0)} °C at ${+P.toPrecision(4)} kPa), and the vapour of strong acid and caustic is not calculated. What to do: colder feeds, more water, a cooler before it, or a higher pressure.`);
  if (H !== undefined) {
    const lo = h(T_LOW), hi = h(T_HIGH);
    if (H < lo - 1e-6) throw failRange("OUT_OF_RANGE", `${where}: colder than 0 °C at this enthalpy; its heat is known from 0 to 120 °C.`);
    if (H > hi + 1e-6) { if (boil < T_HIGH) throw hot("above 120 °C"); throw failRange("OUT_OF_RANGE", `${where}: hotter than 120 °C at this enthalpy; its heat is known from 0 to 120 °C. What to do: colder feeds, more water, or a cooler between two mixers.`); }
    // the enthalpy rises with the temperature: false position kept inside a bracket (Illinois)
    let a = T_LOW, b = T_HIGH, fa = lo - H, fb = hi - H, side = 0;
    T = a;
    for (let k = 0; k < 200 && fa < 0 && b - a > 1e-11; k++) {
      T = fb > 0 ? (a * fb - b * fa) / (fb - fa) : b;
      const f = h(T) - H;
      if (Math.abs(f) < 1e-8) break;
      if (f < 0) { a = T; fa = f; if (side === -1) fb /= 2; side = -1; } else { b = T; fb = f; if (side === 1) fa /= 2; side = 1; }
    }
  } else if (T < T_LOW - 1e-9 || T > T_HIGH + 1e-9) throw boil < T ? hot(C(T)) : failRange("OUT_OF_RANGE", `${where}, ${C(T)}: its heat is known from 0 to 120 °C.`);
  if (T > boil) throw hot(C(T));
  const Hm = h(T), warnings = [`${HEAT_ONLY}. ${DILUTE_FIRST} for those.`, "Solids are not looked for: strong caustic and sulfuric acid can freeze at room temperature or a little below."];
  if (T > boil - NEAR_BOILING_K) warnings.push(nearBoiling(where, T, boil, P));
  if (q.heat_capacity_assumed) warnings.push(`${name}: ${q.heat_capacity}, an estimate, likely within ${q.heat_capacity_error_percent} %.`);
  else if (Math.abs(T - T0) > 15) warnings.push(`${where}: ${q.heat_capacity}; at ${C(T)} it is an extrapolation, likely within ${q.heat_capacity_error_percent} %.`);
  return { spec: H !== undefined ? "PH" : "TP", T, P, VF: 0, H_J_mol: Hm, iterations: 0, warnings, sources: [{ pair: [name, "Water"], set: "strong solution, heat only", tier: "databank", source: "src/data/strong-solutions.json", source_ids: q.source_ids }],
    phases: [{ type: "liquid", name: "liquid", fraction: 1, composition: z.slice(), h_J_mol: Hm, aqueous: { pH: null, ionic_strength_mol_kg: null, water_activity: null, ...shownProperties(solutionProperties(saltAlone(s.id, w), T)), heat_only: { component: s.id, name, percent: w, density_kg_m3: q.density(w, T) } } }] };
}
export const nearBoiling = (where, T, boil, P) => `${where}: ${C(T)} is close to its boiling point (about ${(boil - 273.15).toFixed(0)} °C at ${+P.toPrecision(4)} kPa). Diluting strong acid or caustic can boil the water: use colder feeds, more water or a cooler.`;

/** What a stream says about its strength, { component, name, percent, density_kg_m3 }, or null for every other stream. */
export const heatOnly = st => st?.phases?.find(p => p.aqueous?.heat_only)?.aqueous.heat_only ?? null;
