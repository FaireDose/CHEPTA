/**
 * Strong acid and caustic with their heat only (src/thermo/electrolyte/strong.js) at the units (layer 4; decision 2026-12-30-13): which units take such a
 * stream, the mixer's warning when dilution comes near boiling.
 */
import { heatOnly, nearBoiling, refuseStrong, strongHeat, strongPart, NEAR_BOILING_K } from "../thermo/electrolyte/strong.js";
import { isCheptaError } from "../util/errors.js";

/** Units in which nothing evaporates, or that do not recalculate the stream. */
const TAKES = new Set(["feed", "mixer", "splitter", "product", "pump", "pipe", "valve", "heater", "hx"]);
/** Units that mix their inlets first: they take a strong stream when the mixture is no longer one (37 % HCl and 50 % NaOH into a tank with water). */
const MIXES = new Set(["cstr", "pfr", "conversion-reactor", "yield-reactor", "equilibrium-reactor"]);
const flows = list => list.filter(s => s?.F_kmol_h > 0 && heatOnly(s));

/**
 * Before a unit is calculated: refuses a strong stream where a vapour could form. model: the method of a unit that reads its inlets itself (a column), which may know
 * more than that of the stream: 30 % HCl in a flowsheet with Pitzer, into a column with electrolyte NRTL.
 */
export function checkStrong(u, inlets, sys, model = null) {
  const all = Object.values(inlets).flat(), strong = flows(all).filter(s => { const p = model && strongPart(sys.ids, s.z, model); return !model || (p && p.percent > strongHeat(p.id, model).ion_to_percent); });
  if (TAKES.has(u.type) || !strong.length) return;
  if (MIXES.has(u.type)) {
    const n = sys.ids.map((_, i) => all.reduce((a, s) => a + s.flows[i], 0)), F = n.reduce((a, v) => a + v, 0);
    if (!strongPart(sys.ids, n.map(v => v / F), sys.model)) return;
  }
  throw refuseStrong(u.label);
}

/** The mixer with a strong inlet: a warning when the outlet boils or nearly does. [] for every other mixer. */
export function dilutionWarnings(sys, inlets, out) {
  if (!flows(inlets).length || heatOnly(out) || !(out.F_kmol_h > 0)) return [];   // a strong outlet warns by itself
  if (out.VF > 0) return [{ code: "NEAR_BOILING", message: `The heat of dilution boils the water: ${+(100 * out.VF).toPrecision(3)} mol % of the outlet is vapour at ${(out.T_K - 273.15).toFixed(1)} °C.`, remedy: "Use colder feeds, more water or a cooler, unless this is meant." }];
  let boil;
  try { boil = sys.bubbleT(out.z, out.P_kPa).T; } catch (e) { if (!isCheptaError(e)) throw e; return []; }
  return out.T_K > boil - NEAR_BOILING_K ? [{ code: "NEAR_BOILING", message: nearBoiling("The mixed stream", out.T_K, boil, out.P_kPa) }] : [];
}
