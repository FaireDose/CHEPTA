/**
 * A component above its critical temperature, dilute in an activity-model liquid (proposal 0033): the
 * hypothetical-liquid convention, within an envelope, with a warning; outside the envelope a refusal.
 *
 * The convention (as the open DWSIM source does for a component without a Henry's law constant, GPL-3.0, commit
 * 1abf72d: PropertyPackage.vb, AUX_HVAPi, "If Tr >= 1 Then Return 0.0#", and AUX_PVAPi, the vapour-pressure equation
 * evaluated at any T; ActivityCoefficientBase.vb, DW_CalcEnthalpy, the liquid H = H_id - H_vap (+ H_excess)):
 *   - fugacity in the liquid f_i = x_i gamma_i P_i^sat(T), with P_i^sat the vapour-pressure record continued above
 *     the critical temperature (system.js, correlations.js: the equation itself where it stays finite and rising),
 *     so that gamma_i^inf P_i^sat(T) acts as the Henry's law constant of i in the solvent;
 *   - liquid enthalpy of pure i above T_c: h_IG,i(T), the heat of vaporization taken as 0 at and above T_c (the
 *     DIPPR 106 record goes to 0 at T_c, so the enthalpy is continuous there), joined to the liquid enthalpy below.
 *
 * The envelope (proposal 0033, section "Operating envelope"; the maintainer decides the two numbers):
 *   - an activity model (ideal, NRTL, UNIQUAC, Wilson) with an ideal-gas vapour (a cubic vapour needs the saturated
 *     vapour's fugacity coefficient, which does not exist above T_c: refused as before);
 *   - every supercritical component at most TR_MAX_SUPERCRITICAL times its critical temperature: in the ethane + water
 *     check against IAPWS G7-04 (proposal 0033) gamma^inf P^sat / H stays at 0.79-1.00 of its value at T_c from T_c
 *     to 1.2 T_c (it moves as much, 1.33-2.02, between 0.9 T_c and T_c, where nothing is continued), and is 1.14, 1.80
 *     and 2.67 times it at 1.3, 1.4 and 1.47 T_c (Wilson; NRTL alike);
 *   - the supercritical components together at most DILUTE_X_MAX in mole fraction of the liquid: a gas dissolved in
 *     a subcritical solvent, where Henry's law's dilute form holds;
 *   - not in the strict range mode, which refuses every continued record (src/util/ranges.js).
 * Inside, each liquid that holds such a component carries a warning that names it; outside, the engine refuses with
 * the reason and what to do. No open measured data check the result: it is a convention, not data.
 */
import { failRange } from "../util/errors.js";
import { strictRanges } from "../util/ranges.js";

/** The largest summed mole fraction of supercritical components in an activity-model liquid (proposal 0033). */
export const DILUTE_X_MAX = 0.05;
/** The largest T / T_c of a supercritical component in an activity-model liquid (proposal 0033). */
export const TR_MAX_SUPERCRITICAL = 1.2;

const fmt = v => (v >= 1e-3 ? v.toFixed(4) : v.toExponential(2));

/**
 * Check the liquid x at T against the envelope; return the warning, or throw the refusal.
 * @param {object} a  { comps, idx: indices of the supercritical components present, x, T, model, implied: i => kPa }
 */
export function supercriticalLiquidNote({ comps, idx, x, T, model, implied }) {
  const what = idx.map(i => `${comps[i].name} (critical temperature ${comps[i].Tc_K} K)`).join(", ");
  const where = `${what} ${idx.length > 1 ? "are" : "is"} above ${idx.length > 1 ? "their" : "its"} critical temperature at ${T.toFixed(2)} K`;
  const remedy = "Use Peng-Robinson or SRK (with the gE rule MHV1 for a polar liquid), or keep the liquid below the critical temperature.";
  if (strictRanges()) {
    throw failRange("OUT_OF_RANGE", `${where}: a liquid can hold it only as a hypothetical liquid, with its vapour-pressure curve continued above the critical temperature (proposal 0033), and the strict range mode refuses every continued record. ${remedy}`);
  }
  const hot = idx.filter(i => T > TR_MAX_SUPERCRITICAL * comps[i].Tc_K + 1e-9);
  if (hot.length) {
    throw failRange("OUT_OF_RANGE", `${hot.map(i => comps[i].name).join(", ")}: at ${T.toFixed(2)} K, more than ${TR_MAX_SUPERCRITICAL} times ${hot.length > 1 ? "their" : "its"} critical temperature (${hot.map(i => `${(TR_MAX_SUPERCRITICAL * comps[i].Tc_K).toFixed(2)} K`).join(", ")}), so the ${modelName(model)} liquid cannot hold ${hot.length > 1 ? "them" : "it"}: the hypothetical-liquid convention (proposal 0033) continues the vapour-pressure curve only up to that temperature. ${remedy}`);
  }
  const sum = idx.reduce((s, i) => s + x[i], 0);
  if (sum > DILUTE_X_MAX + 1e-12) {
    throw failRange("OUT_OF_RANGE", `${where}, and the liquid holds ${fmt(sum)} of ${idx.length > 1 ? "them" : "it"} in mole fraction, more than the dilute limit ${DILUTE_X_MAX} of the hypothetical-liquid convention (proposal 0033): a gas dissolved in a liquid is described only dilute. ${remedy}`);
  }
  const h = idx.map(i => `${comps[i].name} about ${(implied(i) / 1000).toPrecision(3)} MPa`).join(", ");
  return `${where}: it is dissolved in the ${modelName(model)} liquid as a hypothetical liquid (proposal 0033): its vapour-pressure curve continued above the critical temperature, its heat of vaporization 0 there, with its ${modelName(model)} activity coefficient. This is a convention for a dilute gas (here ${fmt(sum)} in mole fraction, the limit ${DILUTE_X_MAX}; up to ${TR_MAX_SUPERCRITICAL} T_c), not data: no open measurement checks it. The Henry's law constant it implies, gamma at infinite dilution times the continued vapour pressure: ${h}.`;
}

function modelName(m) {
  return m === "ideal" ? "ideal-solution" : m === "WILSON" ? "Wilson" : m;
}
