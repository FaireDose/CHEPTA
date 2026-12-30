/**
 * Viscosity of a liquid mixture (layer 1): the one place where CHEPTA mixes liquid viscosities.
 *
 *   ln mu = sum_i x_i ln mu_i + sum_(i<j) (phi_i + phi_j)^2 D_ij
 *
 * mu_i the pure liquids' records at the temperature, x mole and phi volume fractions. D_ij is the excess of the pair's own binary mixture, at the
 * proportion the two have to each other:
 *
 *   D = z (1 - z) (A + C (1 - 2 z) + E (1 - 2 z)^2) exp(b (1000/T - 1000/298.15)),   z = k x_j / (x_i + k x_j)
 *
 * with k the ratio of the pure molar volumes, so z is the volume fraction of the second one. Where the parts come from:
 *  - the first sum and one number per pair, D = x_1 x_2 G_12, is the Grunberg-Nissan equation, as written in Ornok et al., J. Appl. Sci.
 *    Process Eng. 11(2) (2024) 153, eq. (1) (open access, https://publisher.unimas.my/ojs/index.php/JASPE/article/view/6493). The volume
 *    fraction, the two terms more and the temperature are this project's: with water one number is far from enough;
 *  - A, C, E and b are fitted to measured mixtures (src/data/liquid-viscosity.json, written by validation/liquid_viscosity_fit.mjs);
 *  - water with a component that was never measured: one set of numbers for all, D proportional to the molar volume of the other
 *    component ("general" in the data file), tested on systems that the fit had not seen;
 *  - two components without water that were not measured, or that the first sum already describes: D = 0, the rule used before.
 * How far each is from measured values stands in the data file and is given back with the result.
 * The share of a pair in a mixture of three and more, squared, was chosen on measured mixtures of three without water; those with water
 * were calculated afterwards. Also tried: volume and mass fractions, cube roots, Eyring's equation with the activity model's excess Gibbs energy, the equations of
 * AIOMFAC-VISC: docs/decisions/2026-12-30-04-liquid-mixture-viscosity.md.
 * Outside the measured temperatures D goes on with its own equation: it fades as the liquid gets hotter and never changes its sign.
 * Not for salts in water, nor for a dissolved gas above its critical temperature (it has no liquid viscosity).
 */
import DATA from "../data/liquid-viscosity.json" with { type: "json" };
import { fail } from "../util/errors.js";
import { pure } from "./pure.js";

export const LIQUID_VISCOSITY = DATA;
/** Pairs in which both are above this mole fraction decide how sure the result is; below it a component counts for its sum only. */
const COUNTS = 0.01;
/** An excess of the general rule below this (3 % of the viscosity) does not make the result unsure. */
const SEEN = 0.03;
/** Kelvin outside the measured temperatures from which the result says so (as for the pairs of activity models, RANGE_MARGIN_K). */
export const VISCOSITY_MARGIN_K = 10;

/** The excess D of a pair: p = [A, C, E, b], k the ratio of molar volumes, x the mole fraction of the second one in the pair alone. */
export function viscosityExcess(p, k, x, T) {
  const z = k * x / (1 - x + k * x), u = 1 - 2 * z;
  return z * (1 - z) * (p[0] + p[1] * u + p[2] * u * u) * Math.exp(p[3] * (1000 / T - 1000 / 298.15));
}
/** The numbers of water with a component never measured: ratio, the other's molar volume over water's, held in the range that was tested. */
export function generalWater(ratio, g = DATA.general) {
  const s = Math.min(Math.max(ratio, g.ratio[0]), g.ratio[1]) / 4;
  return [g.p[0] * s, g.p[1] * s, 0, g.p[2]];
}
/** How far the general rule may be off where its excess is d: the whole range, or 8 % and 1.5 times d where that is less (9 of 10 held, as in the whole
 * range: validation/liquid_viscosity_fit.mjs). A little of something in water is then not called uncertain. */
export const generalRange = (d, r = DATA.general.range) => { const e = 0.08 + 1.5 * Math.abs(d); return [Math.max(r[0], Math.exp(-e)), Math.min(r[1], Math.exp(e))]; };
/** A pair's record { a, b, k, p, T: [least, most], x: [least, most] (mole fraction of b), n, error: [mean, p95, max] in % }, or null. */
export const viscosityPair = (a, b) => DATA.pairs[`${a}|${b}`] ?? DATA.pairs[`${b}|${a}`] ?? null;

/**
 * The viscosity (Pa s) of a liquid of components `ids` with mole fractions x (any scale) at T (K); mu and V: functions (i) → the pure
 * liquid's viscosity (Pa s) and molar volume (any one unit; asked only for three and more components, and for water with a component
 * never measured).
 * → { mu, kind, how, range: [low, high], unsure, pairs }: kind "pure", "fitted" (every pair that counts was measured), "general" (water with a
 *   component never measured, or outside what was measured) or "logarithms"; range: the measured value lies between low and high times mu
 *   in 9 of 10 cases; unsure: that range is wide (below 0.7 or above 1.4); pairs: the names of the pairs that make it "general".
 */
export function liquidMixtureViscosity(ids, x, T, { mu, V }) {
  const on = ids.map((_, i) => i).filter(i => x[i] > 1e-12), sum = on.reduce((a, i) => a + x[i], 0);
  if (!on.length || !(T > 0)) throw fail("BAD_INPUT", "Liquid viscosity: give a composition and a temperature.");
  let ln = 0, general = false, fitted = false, plain = false, beyond = 1;
  const pairs = [];
  for (const i of on) ln += x[i] / sum * Math.log(mu(i));
  let widest = null;
  const phi = on.length > 2 ? x.map((v, i) => (on.includes(i) ? v * V(i) : 0)) : null, all = phi?.reduce((a, v) => a + v, 0);
  const count = r => { if (!widest || r[1] / r[0] > widest[1] / widest[0]) widest = r; };
  on.forEach((i, m) => on.slice(m + 1).forEach(j => {
    const wet = ids[i] === "water" || ids[j] === "water", rec = viscosityPair(ids[i], ids[j]), share = phi ? ((phi[i] + phi[j]) / all) ** 2 : 1;
    const counts = x[i] / sum > COUNTS && x[j] / sum > COUNTS;
    if (rec) {
      const b = rec.b === ids[j] ? j : i, xb = x[b] / (x[i] + x[j]);
      ln += share * viscosityExcess(rec.p, rec.k, xb, T);
      if (!counts) return;
      if (xb < rec.x[0] - 0.1 || xb > rec.x[1] + 0.1) { general = true; pairs.push(`${ids[i]} + ${ids[j]} (measured only at other compositions)`); count(DATA.general.range); return; }
      fitted = true; count(rec.range); count(DATA.another[wet ? "water" : "other"]);
      if (T < rec.T[0] - VISCOSITY_MARGIN_K || T > rec.T[1] + VISCOSITY_MARGIN_K) beyond = Math.max(beyond, DATA.beyond[wet ? "water" : "other"][rec.T[1] - rec.T[0] < 15 ? "narrow" : "wide"]);
    } else if (wet) {
      const w = ids[i] === "water" ? i : j, o = w === i ? j : i, k = V(o) / V(w), d = share * viscosityExcess(generalWater(k), k, x[o] / (x[i] + x[j]), T);
      ln += d;
      if (Math.abs(d) > SEEN) { general = true; pairs.push(`${ids[i]} + ${ids[j]}`); count(generalRange(d)); }
    } else if (counts) { plain = true; count(DATA.logarithms.range); }
  }));
  if (on.length > 2 && widest) count(DATA.several[on.some(i => ids[i] === "water") ? "water" : "other"]);
  if (beyond > 1) widest = [widest[0] / beyond, widest[1] * beyond];
  const kind = on.length < 2 ? "pure" : general ? "general" : fitted ? "fitted" : "logarithms";
  const range = widest ?? [1, 1], pct = !widest ? "one component and traces" : `9 of 10 measured values lie between ${+range[0].toFixed(2)} and ${+range[1].toFixed(2)} times it`;
  const how = kind === "pure" ? "the component's record"
    : kind === "fitted" ? `fitted to measured mixtures${plain ? ", the pairs never measured by adding logarithms" : ""}${beyond > 1 ? ", outside the measured temperatures" : ""} (${pct})`
      : kind === "general" ? `the general rule for water with something never measured (${pct})`
        : `logarithms added by mole fraction (${pct})`;
  return { mu: Math.exp(ln), kind, how, range, unsure: range[0] < 0.7 || range[1] > 1.4, pairs };
}

/** The same for a system (its components and the user's own data) with the pure liquids' records; who: for the error of a component without a record. */
export function liquidViscosityOf(sys, x, T, who = "Liquid viscosity") {
  const of = i => pure(sys.ids[i], { userData: sys.userData });
  const get = (i, name, what) => { const c = of(i); try { return c.property(name, T); } catch (e) { e.message = `${who}: the liquid's viscosity needs the ${what} of ${c.name}: ${e.message}`; throw e; } };
  return liquidMixtureViscosity(sys.ids, x, T, { mu: i => get(i, "liquidViscosity", "viscosity"), V: i => of(i).MW / get(i, "liquidDensity", "density") });
}
