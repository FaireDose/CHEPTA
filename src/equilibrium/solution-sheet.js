/**
 * One solution, everything asked at once (proposal 0035, step E10): pH and ions (ph.js), how near each crystal is, density and viscosity. No flowsheet, no vapour:
 * everything is taken as dissolved, and a crystal that would fall out is shown by its saturation above 1. Nothing new is calculated here: each part is the one the
 * streams of a flowsheet have. Amounts: mol per kg of water, or % by mass of the whole solution.
 */
import { solutionPH } from "./ph.js";
import { dissolved } from "./speciation.js";
import { CRYSTALS, crystalFor, crystalFunctions } from "../thermo/electrolyte/crystals.js";
import { dissolvedSalts, shownProperties, solutionProperties } from "../thermo/electrolyte/solution.js";
import { ionLiquid } from "../thermo/electrolyte/liquid.js";
import { ionParameters } from "../thermo/electrolyte/own-pairs.js";
import { species as speciesRecord } from "../thermo/electrolyte/ions.js";
import { checkUserData } from "../thermo/user-data.js";
import { fail, isCheptaError } from "../util/errors.js";

/** kg per mol of what a name puts into the water. */
export const molarMassOf = name => Object.entries(dissolved(name).species).reduce((a, [s, nu]) => a + nu * speciesRecord(s).MW / 1000, 0);

/** mol per kg of water from % by mass of the solution; the rest is water. */
export function molalityFromPercent(percent) {
  const list = Object.entries(percent), sum = list.reduce((a, [, w]) => a + Number(w), 0);
  if (!list.every(([, w]) => Number(w) >= 0 && Number.isFinite(Number(w)))) throw fail("BAD_INPUT", "Every percentage must be zero or more.");
  if (!(sum < 100)) throw fail("BAD_INPUT", `The substances add up to ${+sum.toPrecision(4)} % by mass, so no water is left. What to do: give less; the rest up to 100 % is water.`);
  return Object.fromEntries(list.map(([k, w]) => [k, Number(w) / 100 / molarMassOf(k) / (1 - sum / 100)]));
}

/**
 * @param {{ T_K?: number, molality?: Object<string, number>, mass_percent?: Object<string, number>, model?: string, userData?: object }} spec
 * @returns {object} what solutionPH gives, and saturation [{ crystal, name, times }] (1: saturated), density_kg_m3, viscosity_Pa_s, conductivity_W_mK, property_notes, own_pairs
 */
export function solutionSheet({ T_K = 298.15, molality, mass_percent, model = "PITZER", userData = null } = {}) {
  if ((molality == null) === (mass_percent == null)) throw fail("BAD_INPUT", "Give the solution either as mol per kg of water (molality) or as % by mass (mass_percent).");
  const ud = checkUserData(userData), m = molality ?? molalityFromPercent(mass_percent), parameters = ionParameters(model, ud);
  const r = solutionPH({ T_K, molality: m, model, parameters }), at = new Map(r.species.map(s => [s.id, s]));
  const liq = ionLiquid(["water"], null, model), lnW = Math.log(r.water_activity), saturation = [], heavy = s => s !== "H+" && s !== "OH-";
  for (const c of CRYSTALS) {
    if (!Object.keys(c.ions).every(s => at.get(s)?.molality > 1e-9)) continue;
    const lnQ = Object.entries(c.ions).reduce((a, [s, nu]) => a + nu * Math.log(at.get(s).activity), 0) + (c.water ?? 0) * lnW;
    saturation.push({ crystal: c.id, name: c.name, times: Math.exp(lnQ - crystalFunctions(crystalFor(c, model), liq.heatOf).lnK(T_K)) });
  }
  saturation.sort((a, b) => b.times - a.times);
  let properties = {};
  if (r.species.some(s => heavy(s.id) && s.molality > 0)) try { properties = shownProperties(solutionProperties({ salts: dissolvedSalts(r.species.map(s => [s.id, s.molality * r.water_left_kg])), water_kg: r.water_left_kg }, T_K)); } catch (e) { if (!isCheptaError(e)) throw e; }
  const warnings = r.warnings.slice();
  for (const s of saturation.filter(q => q.times > 1 + 1e-6).slice(0, 1)) warnings.unshift({ code: "saturated", message: `${s.crystal} would fall out: the solution holds ${+s.times.toPrecision(3)} times its solubility product. The pH and the ions below are those with everything dissolved. A flowsheet stream gives how much falls out.` });
  return { ...r, ...(mass_percent ? { mass_percent: { ...mass_percent } } : {}), saturation, ...properties, warnings,
    own_pairs: (ud?.ionPairs ?? []).filter(p => p.model === model && at.get(p.pair.cation)?.molality > 1e-6 && at.get(p.pair.anion)?.molality > 1e-6).map(p => ({ pair: p.key, source: p.source.name })) };
}
