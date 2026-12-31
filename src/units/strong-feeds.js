/**
 * Strong acid and caustic with their heat only (src/thermo/electrolyte/strong.js) at the units (layer 4; decision 2026-12-30-13): which units take such a
 * stream, the mixer's warning when dilution comes near boiling, and the pump's volume flow from a measured density.
 */
import { heatOnly, nearBoiling, refuseStrong, NEAR_BOILING_K } from "../thermo/electrolyte/strong.js";
import { isCheptaError } from "../util/errors.js";

/** Units in which nothing evaporates, or that do not recalculate the stream. */
const TAKES = new Set(["feed", "mixer", "splitter", "product", "pump", "valve", "heater", "hx"]);
const flows = list => list.filter(s => s?.F_kmol_h > 0 && heatOnly(s));

/** Before a unit is calculated: refuses a strong stream where a vapour could form. */
export function checkStrong(u, inlets) {
  if (!TAKES.has(u.type) && flows(Object.values(inlets).flat()).length) throw refuseStrong(u.label);
}

/** The mixer with a strong inlet: a warning when the outlet boils or nearly does. [] for every other mixer. */
export function dilutionWarnings(sys, inlets, out) {
  if (!flows(inlets).length || heatOnly(out) || !(out.F_kmol_h > 0)) return [];   // a strong outlet warns by itself
  if (out.VF > 0) return [{ code: "NEAR_BOILING", message: `The heat of dilution boils the water: ${+(100 * out.VF).toPrecision(3)} mol % of the outlet is vapour at ${(out.T_K - 273.15).toFixed(1)} °C.`, remedy: "Use colder feeds, more water or a cooler, unless this is meant." }];
  let boil;
  try { boil = sys.bubbleT(out.z, out.P_kPa).T; } catch (e) { if (!isCheptaError(e)) throw e; return []; }
  return out.T_K > boil - NEAR_BOILING_K ? [{ code: "NEAR_BOILING", message: nearBoiling("The mixed stream", out.T_K, boil, out.P_kPa) }] : [];
}

/** Volume flow of a strong stream in m3/s from its measured density, or null for every other stream. */
export function strongVolume(s) {
  const q = heatOnly(s);
  return q ? { m3_s: s.mass_kg_h / q.density_kg_m3 / 3600, density: q.density_kg_m3 } : null;
}
