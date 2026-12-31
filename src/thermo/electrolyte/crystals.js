/**
 * Crystals of salts, with or without water in them (proposal 0035, step E8): when one is in equilibrium with a solution, and its heat.
 *
 *   crystal = its ions + w H2O        K(T) = product of the activities of the ions (molality scale) and of water to the power w
 *
 * Numbers: src/data/salt-crystals.json, made by validation/python/salt_solubility.py from measured solubilities. ln K0 and the heat of dissolving are
 * those at 25 degC; the change of K with temperature follows from the heat of dissolving and the heat capacities of the crystal and of the dissolved
 * ions, so solubility, heat and the ion model belong together:
 *   h_c(T) = h_d(T0) - dH0 + Cp (T - T0),   d ln K / dT = (h_d - h_c) / (R T^2),   h_d: the ions and water at infinite dilution (enthalpy.js)
 * `activity_correction` adds a small term to ln K only, where the ion model is off at saturation: it corrects activities, so no heat goes with it.
 *
 * An organic acid that falls out when its salt is acidified is not calculated: its measured solubility is that in pure water, and how much less dissolves beside
 * a salt is in no open data here (decision 2026-12-30-12). The answer names such an acid instead.
 */
import data from "../../data/salt-crystals.json" with { type: "json" };
import own from "../../data/enrtl-crystals.json" with { type: "json" };
import { pieces } from "../../util/interpolate.js";
import { quietly } from "../../util/ranges.js";
import { findSalt, species } from "./ions.js";

const R = 8.314462618, T0 = 298.15;
export const CRYSTALS = Object.freeze(data.crystals.map(c => Object.freeze(c)));
export const NO_CRYSTAL = Object.freeze(data.not_calculated);
/** A crystal is looked for at every temperature of the ion model; an answer with one further than this (K) from the temperatures of its measured solubilities is refused. */
export const CRYSTAL_MARGIN_K = 60;

export const DOUBLE_SALTS = Object.freeze(data.double_salts);
/** A crystal with the solubility constant that belongs to an ion model ("PITZER", "ENRTL"); beside: { ion, above_mol_kg, text }, where that model is known to be off. */
export const crystalFor = (c, model) => (model === "ENRTL" && own[c.id] ? { ...c, activity_correction: undefined, ...own[c.id] } : c);
/** The crystals of one salt, by any name of it. */
export const crystalsOfSalt = id => CRYSTALS.filter(c => c.salt === id || c.salt === `salt:${id}` || c.salt === findSalt(id)?.id);
/**
 * The functions of temperature of a crystal: { lnK(T), dlnK_dT(T), h(T), g(T) }, J/mol of the formula with its water. Kept as polynomials.
 * @param {object} c  a record of salt-crystals.json
 * @param {(species: string) => ({ h: Function, g: Function })} heatOf  the dissolved species (and "H2O") at infinite dilution
 */
export function crystalFunctions(c, heatOf) {
  const parts = Object.entries({ ...c.ions, ...(c.water ? { H2O: c.water } : {}) }).map(([s, nu]) => [heatOf(s), nu]);
  const sum = (f, T) => quietly(() => parts.reduce((a, [x, nu]) => a + nu * x[f](T), 0));
  const h0 = sum("h", T0) - c.dH0_J_mol, [a = 0, b = 0] = c.activity_correction ?? [], h = T => h0 + c.Cp_J_molK * (T - T0);
  // van 't Hoff's equation with the enthalpies themselves (Simpson's rule), because water's Gibbs energy here is that of a vapour taken as an ideal gas, some 70 J/mol beside its enthalpy
  const slope = T => (sum("h", T) - h(T)) / (R * T * T);
  const own = T => { const n = 24, d = (T - T0) / n; let v = slope(T0) + slope(T); for (let k = 1; k < n; k++) v += (k % 2 ? 4 : 2) * slope(T0 + k * d); return c.lnK0 + v * d / 3; };
  const range = { from: 273.15, to: 473.15, width: 20 }, plain = pieces(own, range), g = T => R * T * plain(T) + sum("g", T);
  const lnK = pieces(T => own(T) - a / R * (1 / T - 1 / T0) + b / R * (T0 / T - 1 + Math.log(T / T0)), range);
  return { lnK, dlnK_dT: T => (lnK(Math.min(T + 0.05, 473.15)) - lnK(Math.max(T - 0.05, 273.15))) / (Math.min(T + 0.05, 473.15) - Math.max(T - 0.05, 273.15)), h, g, Cp: () => c.Cp_J_molK };
}

/**
 * What to say about crystals that CHEPTA cannot look for, from the molality of each species: main ions without a crystal in the data, and double salts.
 * @param {(id: string) => number} m  mol per kg of water
 * @param {boolean} falling  whether crystals are there: double salts matter then only
 * @returns {string[]}
 */
export function crystalGaps(species_, m, falling) {
  const main = species_.filter(s => m(s) > 0.1), z = s => species(s).charge, out = [];
  const pairs = main.filter(s => z(s) > 0 && s !== "H+").flatMap(c => main.filter(a => z(a) < 0 && a !== "HSO4-").map(a => [c, a]));
  const none = pairs.filter(([c, a]) => !CRYSTALS.some(k => k.ions[c] && k.ions[a]));
  if (none.length) out.push(`Crystals of ${none.map(p => p.join(" with ")).join("; ")} are not looked for: CHEPTA has no solubility for them that its ion model could use, so above that solubility the answer is a solution in which they stay dissolved`);
  if (falling) for (const d of DOUBLE_SALTS) if (d.ions.every(s => main.includes(s))) out.push(`A crystal of two salts (${d.name}) can form in place of the single salts here; it is not calculated`);
  return out;
}
