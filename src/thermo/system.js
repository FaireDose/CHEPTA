import { methodAdvice, pressureAdvice, mhv1Advice, gasPolarPairs } from "./method-advice.js";
import { vapourPressure } from "./psat.js";
import { noVapourPressureMessage } from "./components.js";
import { nrtl } from "./activity/nrtl.js";
import { uniquac } from "./activity/uniquac.js";
import { wilson } from "./activity/wilson.js";
import { modUnifac } from "./activity/mod-unifac.js";
import { estimatePair, ESTIMATED_SET } from "./activity/estimate-pairs.js";
import modUnifacTables from "../data/mod-unifac-2.json" with { type: "json" };
import { dimerK, monomerPressure, dimerSplit } from "./vapour.js";
import { createEosSystem, EOS_MODELS, mhv1Availability } from "./eos/system.js";
import { listComponents, findComponent, componentRecord } from "./components.js";
import { checkUserData, userDataUsed } from "./user-data.js";
import { selection, choosePair, describePair, pairWarnings, sourceEntry, lnTerms } from "./library.js";
import { createCubicVapour } from "./gamma-phi-vapour.js";
import { activityPhaseMethods } from "./enthalpy.js";
import { fail, failRange } from "../util/errors.js";
import { strictRanges, withRangePolicy, quietly, collectExtrapolations, extrapolationMessage, noteExtrapolation } from "../util/ranges.js";
import { evaluate } from "./correlations.js";
import { pure } from "./pure.js";
import { henry, henryInfo, HENRY_GASES } from "./henry.js";

export const MODELS = ["NRTL", "UNIQUAC", "WILSON", "MOD-UNIFAC-2", "ideal"];
/** Display names of the model keys that are not names themselves. */
const MODEL_NAMES = { "MOD-UNIFAC-2": "Mod. UNIFAC 2.0", WILSON: "Wilson", PITZER: "Pitzer", ENRTL: "Electrolyte NRTL" };
/** The activity models that can describe two liquids (Wilson cannot: proposal 0016). */
export const TWO_LIQUID_MODELS = ["NRTL", "UNIQUAC", "MOD-UNIFAC-2"];
/** A model key as people read it: "Mod. UNIFAC 2.0" for "MOD-UNIFAC-2"; other keys unchanged. */
export const modelName = m => MODEL_NAMES[m] ?? m;
/** Modified UNIFAC 2.0 (predicted from groups): the source every one of its pairs cites. */
export const MOD_UNIFAC_SOURCE = `Modified UNIFAC 2.0 (Hayer, Hasse and Jirasek, Ind. Eng. Chem. Res. 64 (2025) 10304; arXiv:2412.12962, CC BY 4.0): predicted from the functional groups, not fitted to data of the pair`;
export { EOS_MODELS, listComponents, findComponent };

/**
 * Build a thermodynamic system: components + liquid activity model + vapour model.
 *
 * @param {object} cfg
 * @param {string[]} cfg.components  names, ids, aliases or CAS numbers
 * @param {"NRTL"|"UNIQUAC"|"WILSON"|"MOD-UNIFAC-2"|"ideal"} [cfg.model="NRTL"]  "MOD-UNIFAC-2": Modified UNIFAC 2.0,
 *        every pair predicted from the groups of the components (tier "predicted"); "WILSON": the Wilson equation
 *        (proposal 0016), one liquid only
 * @param {"estimate"|"ideal"|"refuse"} [cfg.missingPairs="estimate"]  a pair with no stored set of the model:
 *        "estimate" regresses the model's b_ij, b_ji to Modified UNIFAC 2.0 (tier "predicted", set
 *        "estimated-mod-unifac-2", with a warning; ideal where Modified UNIFAC 2.0 has no groups for a component);
 *        "ideal" treats it as ideal; "refuse" throws MISSING_DATA. The strict range mode (strictRanges, src/util/ranges.js)
 *        makes the default "refuse", as before 2026-11-13 (decision 2026-11-13-05)
 * @param {boolean} [cfg.allowMissingPairs=false]  treat pairs without parameters as ideal (missingPairs: "ideal")
 * @param {boolean} [cfg.association=true]         use the chemical theory for dimerizing acids
 * @param {number[]|((T:number)=>number[])} [cfg.psat]  override pure vapour pressures (kPa),
 *        e.g. with the pure-component values measured alongside an isothermal data set
 * @param {Object<string,string>} [cfg.sets]  parameter set per pair, e.g. { "acetone+chloroform": "chemsep" }
 *        (pair in any order, any component name); see CHEPTA.library.sets()
 * @param {string[]} [cfg.prefer]  tiers in order of preference for every pair, e.g. ["fitted", "databank"];
 *        without sets or prefer each pair uses its default set
 * @param {"ideal"|"PR"|"SRK"} [cfg.vapour="ideal"]  vapour model of an activity-coefficient system:
 *        ideal gas, or a Peng-Robinson or SRK vapour with phi_sat and the Poynting correction
 *        (gamma-phi-vapour.js); its k_ij come from the databank (or cfg.kij)
 * @param {object} [cfg.userData]  the user's own data (proposal 0012, user-data.js): property records, components,
 *        pair sets and groups put over the databank for this system only; info.userData lists what it uses
 */
/** The temperatures where every Henry component's equation holds: [the highest Tmin, the lowest Tmax], K. */
function henryRange(gases) {
  const r = gases.map(g => henryInfo(g, "water"));
  return [Math.max(...r.map(x => x.Tmin_K)), Math.min(...r.map(x => x.Tmax_K))];
}

/** The activity models in which a gas with a Henry's law constant in water is a Henry component (proposal 0017). */
export const HENRY_MODELS = ["NRTL", "UNIQUAC", "WILSON", "ideal"];
/** The vapour pressure (kPa) a nonvolatile component is given in an activity-model system: effectively zero. */
export const NV_PSAT_KPA = 1e-20;

/**
 * What to do with a pair that has no stored set of the model (decision 2026-11-13-05): cfg.missingPairs ("estimate",
 * "ideal", "refuse"); allowMissingPairs: true is "ideal"; otherwise "estimate", or "refuse" in the strict range mode.
 */
export function missingPairsMode(cfg) {
  const m = cfg.missingPairs;
  if (m != null) {
    if (!["estimate", "ideal", "refuse"].includes(m)) throw fail("BAD_INPUT", `missingPairs must be "estimate", "ideal" or "refuse" (got ${JSON.stringify(m)}).`);
    return m;
  }
  if (cfg.allowMissingPairs) return "ideal";
  return strictRanges() ? "refuse" : "estimate";
}

export function createSystem(cfg) {
  const model = (cfg.model || "NRTL").toUpperCase() === "IDEAL" ? "ideal" : (cfg.model || "NRTL").toUpperCase();
  const isEos = EOS_MODELS.includes(model);
  if (!MODELS.includes(model) && !isEos) throw fail("BAD_INPUT", `Unknown model "${cfg.model}". Use one of: ${MODELS.join(", ")}, or an equation of state: ${EOS_MODELS.join(", ")}.`);
  if (cfg.mixing != null && !isEos) throw fail("BAD_INPUT", `mixing: "${typeof cfg.mixing === "string" ? cfg.mixing : cfg.mixing?.rule}" is a mixing rule of an equation of state (SRK or PR + gE (MHV1)); ${modelName(model)} is an activity model and has none. Use model "PR" or "SRK" with it.`);
  const vapourModel = cfg.vapour == null ? (isEos ? model : "ideal") : String(cfg.vapour).toUpperCase() === "IDEAL" ? "ideal" : String(cfg.vapour).toUpperCase();
  if (vapourModel !== "ideal" && !EOS_MODELS.includes(vapourModel)) {
    throw fail("BAD_INPUT", `Unknown vapour model "${cfg.vapour}". Use "ideal", ${EOS_MODELS.map(m => `"${m}"`).join(" or ")}.`);
  }
  if (isEos && vapourModel !== model) {
    throw fail("BAD_INPUT", `Model "${model}" describes both phases; the vapour option is for activity-coefficient models (${MODELS.join(", ")}).`);
  }
  // one component is allowed with every model: a pure substance heated, compressed or boiled (its activity coefficient
  // is 1, so the activity models reduce to the pure component's vapour pressure and enthalpies)
  if (!Array.isArray(cfg.components) || cfg.components.length < 1) throw fail("BAD_INPUT", "Give at least one component.");
  const ud = checkUserData(cfg.userData);
  const ids = cfg.components.map(k => findComponent(k, ud));
  if (new Set(ids).size !== ids.length) throw fail("BAD_INPUT", "A component appears twice.");
  const solids = ids.map(id => componentRecord(id, ud)).filter(c => c.class === "solid");
  if (solids.length) throw fail("BAD_INPUT", `${solids.map(c => c.name).join(", ")}: an inert solid takes no part in the phase equilibrium; build the system with CHEPTA.system(), which passes inert solids through as a phase of their own.`);
  const sel = selection(cfg, ud); // checked for every model, so that a typo never passes silently
  if (isEos) return createEosSystem(ids, { ...cfg, model, userData: ud }, sel); // Peng-Robinson / SRK: see eos/system.js
  const comps = ids.map(id => componentRecord(id, ud));
  // above about 10 bar with a light gas and a polar liquid: the gE rule (MHV1), named only where it would run
  const gasPolar = gasPolarPairs(ids, comps.map(c => c.name), comps.map(c => c.formula));
  let mhv1Avail = null;
  const mhv1Availability_ = () => (mhv1Avail ??= mhv1Availability(ids, comps, sel, ud));
  // nonvolatile components (proposal 0009, step 5): no vapour pressure; they stay in the liquid (NV_PSAT_KPA below)
  const nonvolatile = comps.map(c => c.class === "nonvolatile");
  // Henry components (proposal 0017; the maintainer, 2026-11-04): in an activity model with water, a gas that has a
  // Henry's law constant in water (src/data/henry.json) dissolves by f_i = H_i x_i (the unsymmetric convention, its
  // activity coefficient at infinite dilution taken as 1); water keeps Raoult's law. cfg.henry: false turns it off
  // Water must be the only other component (CHEPTA's constants are for pure water); with another liquid the gases are
  // treated as before (their vapour pressure), and an absorber refuses them with the reason (src/units/columns/column.js)
  const henryCandidate = ids.map(id => cfg.henry !== false && HENRY_MODELS.includes(model) && ids.includes("water") && id !== "water" && HENRY_GASES.includes(id));
  const henryGas = ids.every((id, i) => id === "water" || henryCandidate[i]) ? henryCandidate : ids.map(() => false);
  const henryOn = henryGas.some(Boolean);
  if (henryOn) {
    const gasNames = comps.filter((_, i) => henryGas[i]).map(c => c.name).join(", ");
    if (vapourModel !== "ideal") throw fail("NOT_AVAILABLE", `${gasNames}: Henry's law components (proposal 0017) are built with an ideal-gas vapour; use vapour: "ideal".`);
  }
  // the light gases (they boil below 25 °C and have no UNIQUAC data: hydrogen, carbon monoxide, ...): an activity model
  // describes liquids, so its errors about them say which method to use (docs/METHOD_SELECTION.md, step 1)
  const gases = comps.filter((c, i) => c.Tb_K != null && c.Tb_K < 298.15 && !c.uniquac && c.class !== "nonvolatile" && !henryGas[i]);
  const gasHint = gases.length ? ` ${gases.map(c => c.name).join(", ")} ${gases.length === 1 ? "is a gas" : "are gases"} at room temperature: an activity model (NRTL, UNIQUAC, Modified UNIFAC 2.0) describes liquids, so use Peng–Robinson or SRK, as gas-phase reactors and synthesis loops are simulated.` : "";
  for (const [k, c] of comps.entries()) {
    if (henryGas[k]) continue;   // a Henry component needs no vapour pressure, pairs or groups
    // a liquid without an open vapour pressure (vapourPressure_missing, 2026-10-20) is accepted: activity coefficients,
    // liquid-liquid and solid-liquid equilibria do not need it; psat() below refuses it with the reason
    if (!c.vapourPressure && !cfg.psat && c.class !== "nonvolatile" && !c.vapourPressure_missing) {
      throw fail("MISSING_DATA", `${c.name} has no vapour-pressure record, so it cannot be used with activity-coefficient models. Use an equation of state for gases.`);
    }
    if (model === "UNIQUAC" && !c.uniquac) throw fail("MISSING_DATA", `${c.name} has no UNIQUAC r and q.${gasHint}`);
    if (model === "MOD-UNIFAC-2" && !c.modUnifac?.groups) {
      throw fail("MISSING_DATA", `${c.name} has no Modified UNIFAC 2.0 groups${c.modUnifac?.note ? ` (${c.modUnifac.note.replace(/^no Modified UNIFAC 2\.0 groups: /, "")})` : ""}.${gasHint}`);
    }
  }
  const n = ids.length;
  const useAssoc = cfg.association !== false;

  // ---- interaction parameters
  // a pair with no stored set (decision 2026-11-13-05): estimated from Modified UNIFAC 2.0 by default; ideal on request;
  // refused in the strict range mode or on request, as before 2026-11-13
  const missingMode = missingPairsMode(cfg);
  const zeros = () => Array.from({ length: n }, () => new Array(n).fill(0));
  const a = zeros(), b = zeros(), c = zeros(), alpha = zeros();   // c: the optional ln T term
  const pairs = [], missing = [], missingIds = [], estimated = [], idealPairs = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (model === "ideal" || henryGas[i] || henryGas[j]) continue;
    if (model === "MOD-UNIFAC-2") {
      pairs.push({ pair: [comps[i].name, comps[j].name], source: MOD_UNIFAC_SOURCE, tier: "predicted", T_range_K: null,
        set: "mod-unifac-2.0", default: true, chosenBy: "model", source_ids: ["hayer2025-mod-unifac-2"],
        sources: [sourceEntry("hayer2025-mod-unifac-2")].filter(Boolean), valid: null, alternatives: [] });
      continue;
    }
    const choice = choosePair(model, ids[i], ids[j], sel, ud?.pairs ?? []);
    if (!choice) { missing.push([comps[i].name, comps[j].name]); missingIds.push([ids[i], ids[j], i, j]); continue; }
    const p = choice.chosen.params;
    const [aij, aji, bij, bji] = choice.flipped ? [p.a_ji, p.a_ij, p.b_ji, p.b_ij] : [p.a_ij, p.a_ji, p.b_ij, p.b_ji];
    a[i][j] = aij; a[j][i] = aji; b[i][j] = bij; b[j][i] = bji;
    [c[i][j], c[j][i]] = lnTerms(p, choice.flipped);
    alpha[i][j] = alpha[j][i] = p.alpha ?? 0.3;
    pairs.push(describePair(choice, [comps[i].name, comps[j].name]));
  }
  // a light gas without Modified UNIFAC 2.0 groups (it boils below 25 °C, or has no boiling point and a critical
  // temperature below 400 K: carbon dioxide; and is no Henry component) with a missing pair stays refused: the activity
  // model is the wrong method for it (docs/METHOD_SELECTION.md, step 1), and nothing open estimates the pair
  const isGas = (c, i) => !henryGas[i] && c.class !== "nonvolatile" && !c.modUnifac?.groups
    && (c.Tb_K != null ? c.Tb_K < 298.15 : c.Tc_K != null && c.Tc_K < 400);
  const gasIds = new Set(ids.filter((_, i) => isGas(comps[i], i)));
  const gasMissing = missingIds.filter(m => gasIds.has(m[0]) || gasIds.has(m[1]));
  if (missing.length && (missingMode === "refuse" || (missingMode === "estimate" && gasMissing.length))) {
    const list = missing.map(m => m.join(" + ")).join("; ");
    const key = ids => `"${ids.join("+")}"`;
    const keys = missingIds.map(m => key(m.slice(0, 2))).join(", ");
    // a light gas the gas hint above does not name (no boiling point: carbon dioxide): name the methods for it (decided
    // 2026-11-13, decision 2026-11-13-05)
    const unnamed = gasMissing.length ? [...new Set(gasMissing.flatMap(m => [m[2], m[3]]).filter(k => gasIds.has(ids[k]) && !gases.includes(comps[k])))] : [];
    const lightGas = unnamed.length ? ` ${unnamed.map(k => comps[k].name).join(", ")} ${unnamed.length > 1 ? "are gases" : "is a gas"} without Modified UNIFAC 2.0 groups, so the pair cannot be estimated: use Peng–Robinson or SRK${ids.includes("water") ? ", or Henry's law with water as the only solvent (the default for gases with a Henry's law constant)" : ""}.` : "";
    const why = strictRanges() && cfg.missingPairs == null ? " (The strict range mode, strictRanges, refuses to estimate a missing pair; without it the pair is estimated from Modified UNIFAC 2.0, with a warning.)" : "";
    throw fail("MISSING_DATA", `No ${modelName(model)} parameters for: ${list}. Add ${missing.length > 1 ? "their" : "the pair's"} ${modelName(model)} parameters as your own data, with their source (My data; in a project or a request: user_data.pairs[${keys}] = { ${model}: { ${model === "WILSON" ? "a_ij, a_ji, " : ""}b_ij, b_ji${model === "NRTL" ? ", alpha" : ""} }, source: { name } }), or choose another method (Modified UNIFAC 2.0 predicts every pair whose groups it has). A program calling system() itself may pass allowMissingPairs: true to treat ${missing.length > 1 ? "these pairs" : "the pair"} as ideal.${why}${gasHint}${lightGas}`,
      { missing_pairs: missingIds.map(m => m.slice(0, 2).join("+")) });
  }
  for (const [idI, idJ, i, j] of missingIds) {
    const names = [comps[i].name, comps[j].name];
    const noGroups = [comps[i], comps[j]].filter(c => !c.modUnifac?.groups);
    if (missingMode === "ideal" || noGroups.length) {
      // ideal: zero interaction (NRTL tau = 0, UNIQUAC tau = 1, Wilson Lambda = 1)
      idealPairs.push(names);
      if (missingMode !== "ideal") {
        estimated.push({ pair: names, ids: [idI, idJ], ideal: true,
          warning: `${names.join(" + ")}: no ${modelName(model)} parameters, and Modified UNIFAC 2.0 cannot estimate them (${noGroups.map(c => c.name).join(" and ")} ${noGroups.length > 1 ? "have" : "has"} no groups): the pair is taken as IDEAL (no interaction), which can be far off. Give the pair's parameters as your own data (My data), or choose another method.` });
      }
      continue;
    }
    const e = estimatePair(model, [comps[i], comps[j]], modUnifacTables);
    b[i][j] = e.b_ij; b[j][i] = e.b_ji;
    if (model === "NRTL") alpha[i][j] = alpha[j][i] = e.alpha;
    const split = e.two_liquids
      ? (model === "WILSON"
        ? ` Modified UNIFAC 2.0 predicts two liquids for this pair at ${e.two_liquids.T_K} K (from x(${names[0]}) about ${e.two_liquids.x_from} to ${e.two_liquids.x_to}), which Wilson cannot give: use NRTL or UNIQUAC.`
        : ` Two liquids predicted from an estimate, not checked against data (at ${e.two_liquids.T_K} K, from x(${names[0]}) about ${e.two_liquids.x_from} to ${e.two_liquids.x_to}).`)
      : "";
    // where the model cannot follow Modified UNIFAC 2.0 closely (strongly nonideal pairs), say how closely it does
    const fitNote = e.rms_ln_gamma > 0.1 ? ` The estimate follows Modified UNIFAC 2.0 within ${e.rms_ln_gamma} in ln gamma (root mean square; at most ${e.max_ln_gamma}).` : "";
    const warning = `${names.join(" + ")}: no measured ${modelName(model)} parameters; estimated from Modified UNIFAC 2.0 (predicted, not data).${split}${fitNote}`;
    const params = { b_ij: e.b_ij, b_ji: e.b_ji, ...(model === "NRTL" ? { alpha: e.alpha } : {}) };
    const est = { method: "Modified UNIFAC 2.0", T_K: e.T_K, x: e.x, rms_ln_gamma: e.rms_ln_gamma, max_ln_gamma: e.max_ln_gamma, params,
      two_liquids: e.two_liquids };
    pairs.push({ pair: names, tier: "predicted", T_range_K: null, set: ESTIMATED_SET, default: true, chosenBy: "estimate",
      source: `Estimated when the system was built: ${modelName(model)} b_ij, b_ji regressed to the activity coefficients of ${MOD_UNIFAC_SOURCE.replace(/: predicted from.*$/, "")} at ${e.T_K.join(", ")} K and x = 0.001-0.999 (root-mean-square deviation in ln gamma ${e.rms_ln_gamma}); not stored as data`,
      source_ids: ["hayer2025-mod-unifac-2"], sources: [sourceEntry("hayer2025-mod-unifac-2")].filter(Boolean), valid: null, alternatives: [],
      estimated: est, warning,
      ...(e.two_liquids && model !== "WILSON" ? { two_liquids: { evidence: "predicted-unvalidated" } } : {}) });
    estimated.push({ pair: names, ids: [idI, idJ], ideal: false, warning, estimate: est });
  }
  // missing pairs: NRTL with zero tau is ideal; UNIQUAC with tau = 1 keeps only the combinatorial term; Wilson with
  // Lambda = 1 is ideal
  let gammas;
  if (model === "NRTL") { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && !alpha[i][j]) alpha[i][j] = 0.3; gammas = nrtl({ a, b, c, alpha }); }
  else if (model === "MOD-UNIFAC-2") gammas = modUnifac({ groups: comps.map(c => c.modUnifac.groups), tables: modUnifacTables });
  else if (model === "WILSON") gammas = wilson({ a, b, c });
  else if (model === "UNIQUAC") gammas = uniquac({ a, b, c, r: comps.map(c => c.uniquac.r), q: comps.map(c => c.uniquac.q), qp: comps.map(c => c.uniquac.qp ?? c.uniquac.q) });
  else gammas = () => new Array(n).fill(1);
  // with Henry components water is the only solvent: its activity coefficient is 1 (Raoult's law, the solvent's
  // convention), and each gas's is 1 at infinite dilution (the dilute solution of Henry's law)
  if (henryOn) gammas = () => new Array(n).fill(1);

  const assoc = comps.map(c => (useAssoc && c.association && c.association.type === "dimer") ? c.association : null);
  if (vapourModel !== "ideal" && assoc.some(Boolean)) {
    throw fail("NOT_AVAILABLE", `${comps.filter((_, i) => assoc[i]).map(c => c.name).join(", ")} dimerizes in the vapour (chemical theory); combining it with a ${vapourModel} vapour is not available. Use vapour: "ideal".`);
  }
  const cubicVapour = vapourModel === "ideal" ? null : createCubicVapour(ids, comps, vapourModel, { ...cfg, userData: ud });

  /**
   * Vapour pressures, kPa. cfg.psat can override them (array in kPa, or a function of T). A nonvolatile component
   * has none: NV_PSAT_KPA, far below anything measurable, keeps its K-value finite for the flash (its mole fraction in
   * the vapour stays below 1e-20) while it stays, for every practical purpose, in the liquid.
   */
  const vpRecs = comps.map(c => {
    const vp = c.vapourPressure;
    return vp && vp.equation === "DIPPR101" && Number.isFinite(vp.Tmin_K) && Number.isFinite(vp.Tmax_K)
      ? { equation: "DIPPR101", units: "Pa", coefficients: { A: vp.A, B: vp.B, C: vp.C, D: vp.D, E: vp.E }, Tmin_K: vp.Tmin_K, Tmax_K: vp.Tmax_K } : null;
  });
  const psat = cfg.psat
    ? (typeof cfg.psat === "function" ? cfg.psat : () => cfg.psat.slice())
    : T => comps.map((c, i) => {
      if (nonvolatile[i]) return NV_PSAT_KPA;
      // a Henry component: H_i(T) in water takes the place of the vapour pressure (f_i = H_i x_i); outside the range of
      // its equation henry() refuses
      if (henryGas[i]) return quietly(() => henry(ids[i], "water", T));
      if (!c.vapourPressure) throw fail("MISSING_DATA", noVapourPressureMessage(c));
      // outside its record: continued (correlations.js; the equation where it stays finite and rising, else
      // Clausius-Clapeyron), the note given at the answer's temperature (extrapolations); the strict mode keeps the
      // equation itself, as before 2026-11-13
      let p;
      try {
        p = (strictRanges() || !vpRecs[i] ? vapourPressure(c.vapourPressure, T) : quietly(() => evaluate(vpRecs[i], T, { kind: "vapourPressure", Tc_K: c.Tc_K }))) / 1000;
      } catch (e) { if (e?.code === "OUT_OF_RANGE") p = NaN; else throw e; }
      // the curve extrapolated far above the critical temperature (hydrogen above about 150 K) overflows: Raoult's law
      // cannot hold such a gas (docs/METHOD_SELECTION.md), so refuse it instead of iterating on infinities
      if (!Number.isFinite(p)) throw failRange("OUT_OF_RANGE", `${c.name}: its vapour-pressure curve, extrapolated to ${T.toFixed(2)} K (critical temperature ${c.Tc_K ?? "unknown"} K), has no finite value, so ${model} cannot describe it; use Peng-Robinson or SRK for a mixture with this gas.`);
      return p;
    });

  /**
   * Partial pressures for a liquid x at T.
   * @returns {{P:number, y:number[], gamma:number[]}}  P in kPa, y as apparent (monomer + 2 x dimer) mole fractions
   */
  function equilibrium(x, T) {
    const ps = psat(T), g = gammas(x, T);
    if (cubicVapour) {
      const e = cubicVapour.equilibrium(x, T, g, ps);
      return { P: e.P, y: e.y, gamma: g, phi: e.phi, phiSat: e.phiSat, poynting: e.poynting };
    }
    const app = new Array(n);
    let Ptrue = 0;
    for (let i = 0; i < n; i++) {
      if (assoc[i]) {
        const K = dimerK(assoc[i], T);
        const pm = x[i] * g[i] * monomerPressure(ps[i], K);
        const pd = K * pm * pm;
        Ptrue += pm + pd;
        app[i] = pm + 2 * pd;
      } else {
        const p = x[i] * g[i] * ps[i];
        Ptrue += p; app[i] = p;
      }
    }
    const s = app.reduce((u, v) => u + v, 0);
    return { P: Ptrue, y: app.map(v => v / s), gamma: g };
  }

  const HENRY_NOTE = henryOn ? `${comps.filter((_, i) => henryGas[i]).map(c => c.name).join(", ")} dissolve${henryGas.filter(Boolean).length > 1 ? "" : "s"} in water by Henry's law, f = H x (IAPWS G7-04${ids.some((id, i) => henryGas[i] && id === "ethylene") ? "; ethylene: Sander 2023" : ""}), with the activity coefficient taken as 1 at infinite dilution and water by Raoult's law: a dilute solution at low to moderate pressure (proposal 0017). The ${modelName(model)} parameters are not used for these gases.` : null;
  const info = {
    components: comps.map((c, i) => ({ id: ids[i], name: c.name, formula: c.formula, Tb_K: c.Tb_K })),
    model, pairs, missingPairs: idealPairs, estimatedPairs: estimated.map(e => ({ pair: e.pair, ideal: e.ideal, warning: e.warning, ...(e.estimate ? { estimate: e.estimate } : {}) })),
    vapour: cubicVapour ? cubicVapour.describe
      : assoc.some(Boolean) ? "chemical theory (dimerization) for " + comps.filter((_, i) => assoc[i]).map(c => c.name).join(", ") : "ideal gas",
    vapourModel,
    ...(cubicVapour ? { vapourPairs: cubicVapour.pairs } : {}),
    // is this the recommended method for these components? (method-advice.js, docs/METHOD_SELECTION.md)
    advice: methodAdvice({ ids, names: comps.map(c => c.name), formulas: comps.map(c => c.formula), model, eos: false }),
    // the user's own data this system uses (proposal 0012): [{ component or pair, what, source }]
    userData: userDataUsed(ids, ud, pairs),
    ...(henryOn ? { henry: { components: ids.filter((_, i) => henryGas[i]), solvent: "water", convention: "unsymmetric: f = H x, activity coefficient 1 at infinite dilution", note: HENRY_NOTE } } : {}),
  };

  /**
   * Warnings that apply to a calculation at T (K) and P (kPa): temperatures more than
   * RANGE_MARGIN_K (10 K) outside the data range of a set that carries one (temperature-dependent
   * fits), pressures outside a set's pressure range, and notes on the choice of sets.
   */
  function warnings(T, P) {
    const w = pairWarnings(pairs, T, P, p => `${modelName(model)} parameters of ${p.pair.join(" + ")}${p.default ? "" : ` (set "${p.set}")`} come`);
    if (P != null && n > 1) {
      w.push(...pressureAdvice({ model, eos: false, gasPolar }, P));
      if (model !== "ideal") w.push(...mhv1Advice({ model, eos: false, gasPolar, avail: mhv1Availability_ }, P));
    }
    if (model === "WILSON" && Number.isFinite(T)) w.push(...wilsonSplitWarnings(T));
    if (henryOn) w.push(HENRY_NOTE);
    if (Number.isFinite(T)) w.push(...extrapolations(T).filter(e => e.kind !== "pairSet").map(e => e.message));
    else w.push(...estimated.map(e => e.warning));
    return cubicVapour ? [...w, ...cubicVapour.warnings(T)] : w;
  }

  /**
   * The records this system's phase equilibrium and enthalpies use outside their range at T (the maintainer,
   * 2026-11-13; src/util/ranges.js): each component's vapour pressure, liquid and ideal-gas heat capacity and heat of
   * vaporization, and a Henry component's constant. Checked at the answer's temperature, not during the searches
   * that lead to it. Each note: { component, property, range, at, side, distance, how, kind, message }.
   */
  const extrapolationMemo = new Map();
  let pureRecs_ = null;
  // the records each component's enthalpy and phase equilibrium use (water's are IAPWS: pure.js), made when first asked
  const pureRecs = () => pureRecs_ ?? (pureRecs_ = comps.map((c, i) => {
    if (henryGas[i]) return [];
    let p = null;
    try { p = pure(ids[i], { userData: ud }); } catch { return []; }
    const rec = name => { try { return p.has(name) ? p.record(name) : null; } catch { return null; } };
    if (nonvolatile[i]) return [["liquidHeatCapacity", rec("liquidHeatCapacity")]].filter(r => r[1]);
    return [["vapourPressure", cfg.psat ? null : vpRecs[i]], ["liquidHeatCapacity", rec("liquidHeatCapacity")],
      ["idealGasHeatCapacity", rec("idealGasHeatCapacity")], ["heatOfVaporization", rec("heatOfVaporization")]].filter(r => r[1] && !r[1].derived);
  }));
  const LABEL = { vapourPressure: "Vapour pressure", liquidHeatCapacity: "Liquid heat capacity", idealGasHeatCapacity: "Ideal-gas heat capacity",
    heatOfVaporization: "Heat of vaporization" };
  function extrapolations(T) {
    const key = Math.round(T * 100) / 100;
    if (extrapolationMemo.has(key)) return extrapolationMemo.get(key);
    // the notes are gathered with the lenient policy even in the strict mode, where only the vapour pressure is used
    // beyond its record (its equation itself, as before 2026-11-13) and the other records have refused at their use
    const strict = strictRanges();
    const { extrapolations: notes } = withRangePolicy({ strictRanges: false }, () => collectExtrapolations(() => comps.forEach((c, i) => {
      if (henryGas[i]) { try { henry(ids[i], "water", T); } catch { /* refused where it is used */ } return; }
      for (const [name, rec] of pureRecs()[i]) {
        if (rec.equation === "IAPWS") {
          if (T < rec.Tmin_K - 1e-9 || T > rec.Tmax_K + 1e-9) {
            noteExtrapolation({ component: c.name, property: `${LABEL[name]} (IAPWS)`, lo: rec.Tmin_K, hi: rec.Tmax_K, value: T, kind: name,
              how: "the IAPWS equations are evaluated beyond their range of validity (they stay finite there)" });
          }
          continue;
        }
        try { evaluate(rec, T, { component: c.name, property: LABEL[name], kind: name, Tc_K: c.Tc_K }); } catch { /* refused where it is used */ }
      }
    })));
    if (strict) notes.forEach(n => { if (n.kind === "vapourPressure") n.how = "the record's own equation is evaluated beyond its range"; });
    // above the end of a volatile liquid's heat-capacity record its enthalpy is not continued linearly but by the
    // ideal-gas path (enthalpy.js); say so
    const out = notes.map(n => (n.kind === "liquidHeatCapacity" && n.side === "above" && !nonvolatile[comps.findIndex(c => c.name === n.component)]
      ? { ...n, how: "the liquid enthalpy follows h_IG + h_R,sat - dHvap above it, joined at the record's end, whose sensible heat is too high for polar liquids (by about 5-30 % between 300 and 400 K)" }
      : n)).map(n => ({ ...n, message: extrapolationMessage({ ...n, lo: n.range[0], hi: n.range[1], value: n.at }) }));
    // the pairs estimated or taken as ideal (decision 2026-11-13-05), and the pair sets used outside the temperatures of
    // their data, with no margin (decision 2026-11-13-03, question 3)
    out.unshift(...estimated.map(e => ({ component: e.pair.join(" + "), property: `${modelName(model)} parameters`, kind: "estimatedPair",
      side: e.ideal ? "ideal" : "estimated", distance: 0, at: T, range: null, ideal: e.ideal, how: e.ideal ? "taken as ideal" : "estimated from Modified UNIFAC 2.0",
      message: e.warning, short: `${e.pair.join(" + ")}: ${modelName(model)} parameters ${e.ideal ? "missing, taken as ideal" : "estimated from Modified UNIFAC 2.0"}` })));
    for (const p of pairs) {
      const r = p.valid?.T_K ?? p.T_range_K;
      if (!r || !(T < r[0] - 1e-9 || T > r[1] + 1e-9)) continue;
      const side = T < r[0] ? "below" : "above", distance = side === "below" ? r[0] - T : T - r[1];
      const n = { component: p.pair.join(" + "), property: `${modelName(model)} set${p.default ? "" : ` "${p.set}"`}`, kind: "pairSet",
        range: r.slice(), at: T, side, distance, how: `the set's temperature dependence is used as it is (fitted to data at ${r[0]}-${r[1]} K)` };
      out.push({ ...n, message: extrapolationMessage({ ...n, lo: r[0], hi: r[1], value: T }) });
    }
    if (extrapolationMemo.size > 256) extrapolationMemo.clear();
    extrapolationMemo.set(key, out);
    return out;
  }

  /**
   * Wilson cannot predict two liquids (proposal 0016): at T, the pairs whose default NRTL or UNIQUAC set does predict
   * them (a binary whose mixing Gibbs energy is not convex), so the one liquid Wilson gives is not to be trusted there.
   */
  const splitMemo = new Map();
  function wilsonSplitWarnings(T) {
    const key = Math.round(T);
    if (!splitMemo.has(key)) splitMemo.set(key, wilsonSplits(ids, comps, sel, ud, key));
    // the class of the prediction (proposal 0019, section 4): measured, predicted by the set only, or contradicted
    const CLASS_TEXT = { measured: " Two liquids are measured for this pair (partly miscible).",
      "predicted-unvalidated": ` The split is predicted by the ${"{m}"} set, not checked against liquid-liquid data.`,
      "predicted-contradicted": " The pair was measured as one liquid where the set splits: that split is probably wrong." };
    return splitMemo.get(key).map(s => `Wilson cannot predict two liquids, but the ${s.model} set "${s.set}" of ${s.pair.join(" + ")} predicts them at ${key} K (from x(${s.pair[0]}) about ${s.from} to ${s.to}): check this mixture with NRTL or UNIQUAC, and do not use Wilson where it splits.${s.evidence ? CLASS_TEXT[s.evidence].replace("{m}", s.model) : ""}`);
  }

  // (enthalpies use the dimers of a dimerizing acid whether or not the chemical theory is switched on for the phase
  // equilibrium, association: false: the heat of vaporization is to the dimerized vapour; enthalpy.js)
  /**
   * ln K_i = ln(y_i / x_i) at equilibrium for liquid x and vapour y at T, P (the flash's
   * K-values): ln gamma_i P_i^sat / P, plus, with a cubic vapour, ln phi_i^sat + Poynting -
   * ln phi_i^V(y). Not defined with the acid chemical theory (the flash then uses the bubble
   * pressure of the liquid instead).
   */
  const lnKValues = assoc.some(Boolean) ? null : (x, y, T, P) => {
    const g = gammas(x, T), ps = psat(T);
    if (!cubicVapour) return g.map((gi, i) => Math.log(gi * ps[i] / P));
    const t = cubicVapour.pureTerms(T, ps), st = cubicVapour.vapourState(T, P, y);
    return g.map((gi, i) => {
      let ls = t.lnPhiSat[i], vl = t.vL[i];
      if (Number.isNaN(ls)) {
        if (x[i] > 1e-10) throw failRange("OUT_OF_RANGE", `${comps[i].name} is above its critical temperature (${comps[i].Tc_K} K) at ${T.toFixed(2)} K, so it has no saturated vapour; use model "${vapourModel}" for both phases (with an ideal-gas vapour a dilute amount is taken as a hypothetical liquid, proposal 0033).`);
        ls = 0; vl = 0;
      }
      return Math.log(gi * ps[i] / P) + ls + vl * (P - ps[i]) * 1000 / (8.314462618 * T) - st.lnPhi[i];
    });
  };

  /**
   * The same K-values with the acid chemical theory (src/thermo/vapour.js), for the stages of a column
   * (src/units/columns/engine.js): ln K_i = ln(gamma_i f_i^0 / (phi_i P)) for liquid x and the apparent vapour y at T, P.
   * The vapour is an ideal gas of monomers and dimers, so a component's fugacity is the partial pressure of its
   * monomer: phi_i = (y_i - 2 xi_i) / (y_i N) for an acid with xi_i dimers per apparent mole, and 1 / N for the others
   * (N = 1 - sum xi true moles per apparent mole; dimerSplit). The pure liquid's fugacity f_i^0 is the monomer's
   * pressure in the acid's saturated vapour, and the vapour pressure for the others. The same fugacities as
   * equilibrium() above (p_m = x gamma p_m,sat) and as the enthalpy's (enthalpy.js); as y_i -> 0 the acid's phi_i
   * tends to 1 / N. Kept apart from lnKValues, so that the flash keeps its own path (the bubble pressure of the
   * liquid). The equations are those of vapour.js, with its sources.
   */
  const lnKAssociation = !assoc.some(Boolean) ? null : (x, y, T, P) => {
    const g = gammas(x, T), ps = psat(T), K = assoc.map(a => a && dimerK(a, T));
    const { xi, N } = dimerSplit(y, K, P);
    return g.map((gi, i) => {
      if (!assoc[i]) return Math.log(gi * ps[i] * N / P);
      const mono = y[i] > 0 ? (y[i] - 2 * xi[i]) / y[i] : 1;   // the acid's monomers per apparent mole; 1 at infinite dilution
      return Math.log(gi * monomerPressure(ps[i], K[i]) * N / (P * mono));
    });
  };

  const phaseMethods = activityPhaseMethods({ ids, comps, n, model, gammas, psat, cubicVapour, warnings, nonvolatile, userData: ud,
    henry: henryGas.map((h, i) => (h ? T => henry(ids[i], "water", T) : null)) });
  // melting temperature and enthalpy of fusion (solid-liquid equilibrium, src/equilibrium/sle.js); null: no open data
  const fusion = comps.map(c => (c.fusion && c.fusion.available !== false
    ? { Tm_K: c.fusion.Tm_K, Hfus_J_mol: c.fusion.Hfus_J_mol, tier: c.fusion.tier, source: c.fusion.source } : null));
  // measured solubility curves of each component in named solvents (src/thermo/solubility-curve.js); null: none
  const solubility = comps.map(c => (c.solubility?.length ? c.solubility : null));
  return { ids, names: comps.map(c => c.name), n, model, vapour: vapourModel, ...(model === "NRTL" ? { nrtlNumbers: { a, b, c, alpha } } : {}), gammas, psat, equilibrium, lnKValues, ...(lnKAssociation ? { lnKAssociation } : {}), info, warnings, extrapolations, fusion, solubility,
    nonvolatile, henry: henryGas, ...(henryOn ? { henryRange_K: henryRange(ids.filter((_, i) => henryGas[i])) } : {}), MW: comps.map(c => c.MW), userData: ud, ...phaseMethods };
}

/**
 * For each pair of a Wilson system: does its default NRTL set (else UNIQUAC) predict two liquids at T? A binary
 * splits where g_mix / RT = sum x ln(x gamma) is not convex in x; returned with the range of x where it is concave
 * (the spinodal region, inside the two-liquid region).
 */
function wilsonSplits(ids, comps, sel, ud, T) {
  const out = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    for (const m of ["NRTL", "UNIQUAC"]) {
      if (m === "UNIQUAC" && !(comps[i].uniquac && comps[j].uniquac)) continue;
      const choice = choosePair(m, ids[i], ids[j], { sets: new Map(), prefer: null }, ud?.pairs ?? []);
      if (!choice) continue;
      const p = choice.chosen.params;
      const [aij, aji, bij, bji] = choice.flipped ? [p.a_ji, p.a_ij, p.b_ji, p.b_ij] : [p.a_ij, p.a_ji, p.b_ij, p.b_ji];
      const A = [[0, aij], [aji, 0]], B = [[0, bij], [bji, 0]], [cij, cji] = lnTerms(p, choice.flipped), C = [[0, cij], [cji, 0]];
      const g = m === "NRTL" ? nrtl({ a: A, b: B, c: C, alpha: [[0, p.alpha ?? 0.3], [p.alpha ?? 0.3, 0]] })
        : uniquac({ a: A, b: B, c: C, r: [comps[i].uniquac.r, comps[j].uniquac.r], q: [comps[i].uniquac.q, comps[j].uniquac.q],
          qp: [comps[i].uniquac.qp ?? comps[i].uniquac.q, comps[j].uniquac.qp ?? comps[j].uniquac.q] });
      const gm = x => { const gg = g([x, 1 - x], T); return x * Math.log(x * gg[0]) + (1 - x) * Math.log((1 - x) * gg[1]); };
      const h = 0.005, bad = [];
      for (let k = 1; k < 200; k++) {
        const x = k / 200;
        if (gm(x + h) - 2 * gm(x) + gm(x - h) < 0) bad.push(x);
      }
      if (bad.length) out.push({ model: m, set: choice.chosen.set, pair: [comps[i].name, comps[j].name], from: bad[0].toFixed(2), to: bad[bad.length - 1].toFixed(2),
        evidence: choice.chosen.two_liquids?.evidence ?? null });
      break;   // the NRTL set decides when there is one
    }
  }
  return out;
}
