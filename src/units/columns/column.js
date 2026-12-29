/**
 * The Column block (proposal 0015, Part I, section 1; milestone M1): one block for distillation, with the modes
 *
 *   "shortcut"   Fenske, Underwood and Gilliland for a light and a heavy key (src/units/columns/shortcut.js, where the
 *                equations, their open source and where the method holds are written);
 *   "rigorous"   MESH on equilibrium stages (milestone M2a): the column engine (src/units/columns/engine.js, where the
 *                equations, the solver, its open sources and its checks are written), with the flowsheet's method or
 *                its own (milestone M2b), and optionally two liquids on the stages and a decanter.
 *
 * The configurations (proposal 0015, Part I, section 1): "distillation" (the default), and "absorber" and "stripper"
 * (milestone M3, step 7): no condenser; no reboiler, or a stripper's reboiler. Extraction is the Extraction block
 * (src/units/extraction.js), on the same engine (solveCascade, phases "LL"). The specification:
 *
 *   { mode: "shortcut",                                   // default
 *     light_key: "benzene", heavy_key: "toluene",         // component ids or names
 *     recovery_light_key_in_distillate: 0.99,            // of the light key's feed
 *     recovery_heavy_key_in_bottoms: 0.99,               // of the heavy key's feed
 *     reflux_ratio: 2.5  |  reflux_over_minimum: 1.3,     // one of them
 *     condenser: "total" | "partial",                     // default total (a partial condenser: vapour distillate)
 *     P_kPa: 101.325,                                     // the top (condenser) pressure; default the feed's
 *     dP_kPa: 30  |  P_bottom_kPa: 131.325 }              // optional (T3-3): the pressure drop from the condenser to
 *                                                         // the reboiler, or the bottom pressure; one of them; none:
 *                                                         // no pressure drop (the bottom at P_kPa)
 *
 * The rigorous mode's specification:
 *
 *   { mode: "rigorous",
 *     stages: 20,                                         // equilibrium stages and the condenser, numbered from the top
 *                                                         // (1 the condenser, N the partial reboiler, both counted)
 *     feed_stage: 10,                                     // or one stage per inlet: [8, 14]
 *     condenser: "total" | "partial",                     // default total
 *     P_kPa: 101.325,                                     // default the (first) feed's pressure; no pressure drop
 *     two of: reflux_ratio, boilup_ratio, distillate_kmol_h, bottoms_kmol_h, condenser_duty_kW, reboiler_duty_kW,
 *     and the design specifications (milestone M4; ./specifications.js), each in place of one of those:
 *     specifications: [
 *       { kind: "purity", product: "distillate" | "bottoms" | "side_draw", component: "ethanol", value: 0.95,
 *         basis: "mole" | "mass" },                       // default mole; draw: 2 names the second side draw
 *       { kind: "recovery", product, component, value: 0.99 },          // the share of the component's feed
 *       { kind: "component_flow", product, component, flow_kmol_h: 40 | flow_kg_h: 1800 },
 *       { kind: "stage_temperature", stage: 12, T_K: 360 } ],
 *     distillate_purity: { component, value, basis }, bottoms_purity: { ... },   // short forms of a purity
 *     side_draws: [{ stage: 8, phase: "liquid" | "vapour", flow_kmol_h: 10 }],   // (M4) from a stage between the
 *                                                         // condenser and the reboiler; one outlet stream each on
 *                                                         // the port "side", in this order; without flow_kmol_h
 *                                                         // the flow is found, for one more specification
 *     max_iterations: 50,                                 // optional: the Newton iterations of each attempt, run to
 *                                                         // the end (none: the solver's own limits, an early stop of
 *                                                         // slow attempts, then a last attempt to 100)
 *     phases: "VL" | "VLL",                               // optional (M2b): "VLL" looks for two liquids on the stages
 *                                                         // (activity models only), off by default
 *     two_liquid_stage: "split" | "smooth",               // (proposal 0024, with "VLL") the two-liquid stage: the
 *                                                         // tangent-plane test and split of each stage (default), or
 *                                                         // the smooth stage (./two-liquids.js)
 *     feed_second_liquid: "stages" | "top" | "bottom",    // (proposal 0024) a feed's second liquid: onto the stages
 *                                                         // with the feed (default), or around them into the
 *                                                         // distillate (with a decanter: into it) or the bottoms; a
 *                                                         // second liquid above feed_second_liquid_limit (default 0.01,
 *                                                         // a share of the column's feed in mol) gets the warning
 *                                                         // FEED_TWO_LIQUIDS and cannot go around
 *     condenser: "vapour_liquid", condenser_T_K | vapour_distillate_kmol_h | vapour_share,   // (proposal 0026) a vapour
 *                                                         // and a liquid distillate (outlets "vapour_distillate" and
 *                                                         // "distillate"); one of the three keys fixes the condenser,
 *                                                         // then two specifications as above; reflux_ratio is then
 *                                                         // over the liquid distillate, distillate_kmol_h the whole one
 *     condenser: "decanter", reflux_liquid: "light",      // (M2b, with "VLL") the condensate splits; one liquid (light
 *                                                         // or heavy, by density) is the reflux, the other the
 *                                                         // distillate; then one specification, not the reflux ratio
 *                                                         // or the condenser duty
 *     method: { model, vapour, sets, prefer },            // optional (M2b): the column's own property method
 *     sizing: { tray_spacing_m: 0.6, design_fraction: 0.8 } }  // optional: the diameter by Fair's method, or with
 *                                                         // diameter_m a given column checked; the fraction of flooding
 *                                                         // of every tray, FLOODING and WEEPING (./hydraulics.js)
 *
 * An absorber or a stripper (rigorous only; the shortcut is for distillation):
 *
 *   { configuration: "absorber" | "stripper",
 *     stages: 8,                                          // equilibrium stages, numbered from the top (no condenser)
 *     feed_stage: [1, 8],                                 // one per inlet; default: one feed on stage 1, or two on
 *                                                         // stages 1 (the liquid) and N (the gas)
 *     reboiler: "none" | "partial",                       // a stripper's; default none (a stripping gas fed below)
 *     with a reboiler one of boilup_ratio, bottoms_kmol_h, reboiler_duty_kW, distillate_kmol_h (the gas leaving the top),
 *     stage_duties_kW: [{ stage: 4, duty_kW: -100 }],      // optional: heat added to a stage (negative: removed, an
 *                                                         // intercooler); adiabatic otherwise
 *     P_kPa, method, sizing, max_iterations as the rigorous column }
 *
 *   The outlets keep the port ids "distillate" (the gas leaving the top) and "bottoms" (the liquid leaving the
 *   bottom), so project files keep working; the workbench names them "gas out" and "liquid out" (the maintainer,
 *   2026-11-04). A gas dissolving in a liquid needs a method that describes its solubility (docs/METHOD_SELECTION.md,
 *   step 2; proposal 0017): in an activity model with water the gases with a Henry's law constant dissolve by
 *   Henry's law; any other component above its critical temperature is refused; an equation of state with a light gas
 *   and a polar component needs a k_ij for each such pair (a warning about its range), and sour water and amines are
 *   refused until electrolytes (gasSolubilityCheck).
 *
 * The column's own method (proposal 0015, Part I, section 3): the P-H boundary at every stream that enters or leaves
 * the column keeps the component flows, the pressure and the enthalpy flow, and finds the temperature by a P-H flash in
 * the receiving method (the change is reported in state.boundary); a state the receiving method cannot represent is
 * refused with the reason. The flowsheet's energy balance then closes, since the enthalpy flows are kept.
 *
 * The keys of the other mode are kept (so that a person can switch back) and not used. Several feeds: the rigorous mode
 * only; each enters its stage as one stream. Outlets as the shortcut's; `profile` holds every stage (T, P, L, V, x, y,
 * duty), `state` the products, the duties, the residuals by group, their tolerances and the iterations.
 *
 * Design specifications (milestone M4): the solver finds the reflux ratio, the distillate flow or the boil-up ratio
 * that were left open (state.adjusted) so that each specification is met; state.design_specifications lists each with
 * the value asked, the value reached and their difference. A specification no column can meet is refused with the
 * reason and what would make it feasible (an azeotrope, too few stages, a reflux below the minimum: ./specifications.js).
 * The shortcut takes the recoveries of its two keys, not purities.
 *
 * Outlets: distillate (saturated liquid of a total condenser, saturated vapour of a partial one) and bottoms
 * (saturated liquid), both at P; the shortcut with a pressure drop (dP_kPa or P_bottom_kPa; decision 2026-12-09-11,
 * where the convention and its open source are written): the distillate at P_kPa, the bottoms at the bottom pressure. The block's duty (its energy stream) is the reboiler's duty minus the condenser's,
 * so the flowsheet's energy balance closes. With a partial condenser the shortcut's top is the vapour distillate's dew
 * point, its reflux the liquid in equilibrium with it, and its condenser's duty the energy balance around the condenser
 * (decision 2026-12-22-01; shortcut.js states it, and what DWSIM does). The two duties are given apart in `state` (condenser_kW, reboiler_kW) and
 * in the profile. The result's `state` holds the shortcut's numbers (N_min, R_min, N, the feed stage, the relative
 * volatilities); `profile` is the minimal table: the condenser, the feed stage and the reboiler.
 * Units: K, kPa, kmol/h, kW.
 */
import { fail } from "../../util/errors.js";
import { setsInput } from "../../thermo/library.js";
import { stream } from "../../stream/stream.js";
import { system } from "../../system.js";
import { findComponent, componentRecord } from "../../thermo/components.js";
import { EOS_GASES, isPolar } from "../../thermo/method-advice.js";
import { HENRY_GASES } from "../../thermo/henry.js";
import { anyBubbleT, anyBubbleP } from "../../equilibrium/bubble-any.js";
import { refuseNotUsableLiquid, kijText } from "../../thermo/eos/system.js";
import { registerUnit } from "../units.js";
import { solveCascade, belowFreezing, fusionOf } from "./engine.js";
import { TWO_LIQUID_STAGES } from "./two-liquids.js";
import { fug, boilup, wholeStages, shareInReferenceLiquid, GAS_K, GAS_SHARE_LIMIT, VOLATILITY_TOLERANCE } from "./shortcut.js";
import { hydraulicsOptions, columnHydraulics } from "./hydraulics.js";

/** The column's modes: built, and planned. */
/** The column's configurations (proposal 0015, Part I, section 1); extraction comes later. */
export const COLUMN_CONFIGURATIONS = Object.freeze([
  { configuration: "distillation", status: "available", summary: "a condenser and a reboiler; shortcut or rigorous" },
  { configuration: "absorber", status: "available", summary: "a gas washed by a liquid: no condenser, no reboiler; rigorous" },
  { configuration: "stripper", status: "available", summary: "a liquid stripped by a gas, or by its own boil-up with a reboiler; no condenser; rigorous" },
]);
export const COLUMN_MODES = Object.freeze([
  { mode: "shortcut", status: "available", summary: "Fenske, Underwood and Gilliland, for a light and a heavy key" },
  { mode: "rigorous", status: "available", summary: "MESH on equilibrium stages, solved by Newton's method on all equations (Naphtali-Sandholm)" },
]);

const SPEC_KEYS = ["mode", "light_key", "heavy_key", "recovery_light_key_in_distillate", "recovery_heavy_key_in_bottoms", "reflux_ratio",
  "reflux_over_minimum", "condenser", "P_kPa", "distillate_purity", "bottoms_purity",
  "stages", "feed_stage", "max_iterations", "boilup_ratio", "distillate_kmol_h", "bottoms_kmol_h", "condenser_duty_kW", "reboiler_duty_kW", "sizing",
  "phases", "reflux_liquid", "method", "configuration", "reboiler", "stage_duties_kW", "specifications", "side_draws",
  "two_liquid_stage", "feed_second_liquid", "feed_second_liquid_limit", "condenser_T_K", "vapour_distillate_kmol_h", "vapour_share",
  // proposal 0029: the reflux flow, the distillate's share of the feed, the reboiler's temperature, a total condenser's
  // subcooling, pumparounds
  "reflux_kmol_h", "distillate_to_feed", "reboiler_T_K", "subcooling_K", "pumparounds",
  // T3-3: the shortcut's pressure drop, or its bottom pressure
  "dP_kPa", "P_bottom_kPa"];
/** The shortcut's pressure-profile keys (T3-3, decision 2026-12-09-11): the stage-by-stage column has none yet. */
const PRESSURE_PROFILE_KEYS = ["dP_kPa", "P_bottom_kPa"];
/** The vapour + liquid condenser's own specification (proposal 0026; exactly one), and the engine's names for them. */
const CONDENSER_KEYS = { condenser_T_K: "T_K", vapour_distillate_kmol_h: "vapour_rate", vapour_share: "vapour_share" };
const condenserKeysGiven = spec => Object.keys(CONDENSER_KEYS).filter(k => has(spec, k));
const notThisCondenser = (k, what) => fail("BAD_INPUT", `Column: ${k} is the vapour + liquid condenser's: give it with condenser: "vapour_liquid"${what ? ` (${what})` : ""}.`);
/** The specifications of a reboiled stripper (one of them). */
const STRIPPER_SPECS = ["boilup_ratio", "bottoms_kmol_h", "reboiler_duty_kW", "distillate_kmol_h"];
/** The keys of a column's own property method (milestone M2b), as a flowsheet's thermo: model, vapour, sets, prefer. */
const METHOD_KEYS = ["model", "vapour", "sets", "prefer", "mixing"];
/** Where a column feed's second liquid goes (proposal 0024, (b)): onto the stages with the rest of the feed (today's
 *  behaviour), or around them into the distillate or the bottoms (the user's choice, no default by volatility). */
export const FEED_SECOND_LIQUID = Object.freeze(["stages", "top", "bottom"]);
/** The share of the column's feed (mol) above which a feed's second liquid gets a warning recommending a decanter, and
 *  cannot bypass the stages (the maintainer, 2026-11-14: 1 mol %; this project's choice, the user can change it). */
export const FEED_SECOND_LIQUID_LIMIT = 0.01;
/** The rigorous mode's specifications (two of them), and the engine's names for them. */
const RIGOROUS_SPECS = { reflux_ratio: "reflux_ratio", boilup_ratio: "boilup_ratio", distillate_kmol_h: "distillate_rate",
  bottoms_kmol_h: "bottoms_rate", condenser_duty_kW: "condenser_duty", reboiler_duty_kW: "reboiler_duty",
  // proposal 0029, step 2
  reflux_kmol_h: "reflux_rate", distillate_to_feed: "distillate_to_feed" };
/** The temperatures that are a stage temperature of the column (proposal 0029, steps 2 and 3): the total or partial
 *  condenser's (stage 1) and the reboiler's (stage N); design specifications, among the MESH equations from a restart
 *  profile, by the outer loop cold (each fixes a composition, as a purity does). */
const END_TEMPERATURES = ["condenser_T_K", "reboiler_T_K"];
const KMOL_H = 1000 / 3600;   // mol/s per kmol/h
/**
 * The numbers of a column's specification that a flowsheet's design specification may vary (CHEPTA-Lab's request 16;
 * src/flowsheet/design-specs.js): those the column's mode and configuration use, as { key: kind }. "number": a key of
 * the specification (it must be given there, since varying it keeps the column's degrees of freedom); "entry": one
 * entry of a list (side_draws[index].flow_kmol_h, stage_duties_kW[index].duty_kW), which must be given too. A key the
 * column keeps but does not use (the other mode's) is left out, so that a design specification never varies a number
 * that has no effect.
 */
export function variableColumnKeys(spec = {}) {
  const configuration = spec.configuration ?? "distillation";
  if (configuration !== "distillation") {
    return { ...(spec.reboiler === "partial" ? Object.fromEntries(STRIPPER_SPECS.map(k => [k, "number"])) : {}), stage_duties_kW: "entry" };
  }
  if ((spec.mode ?? "shortcut") === "shortcut") {
    return { reflux_ratio: "number", reflux_over_minimum: "number", recovery_light_key_in_distillate: "number", recovery_heavy_key_in_bottoms: "number" };
  }
  return { ...Object.fromEntries(Object.keys(RIGOROUS_SPECS).map(k => [k, "number"])),
    ...(spec.condenser === "vapour_liquid" ? Object.fromEntries(Object.keys(CONDENSER_KEYS).map(k => [k, "number"])) : {}),
    // proposal 0029: the end temperatures, the subcooling, a stage duty and a pumparound's flow
    ...Object.fromEntries(END_TEMPERATURES.map(k => [k, "number"])), subcooling_K: "number",
    side_draws: "entry", stage_duties_kW: "entry", pumparounds: "entry" };
}
/** The field of a list entry varied by a design specification (variableColumnKeys' "entry"). */
export const COLUMN_ENTRY_FIELDS = Object.freeze({ side_draws: "flow_kmol_h", stage_duties_kW: "duty_kW", pumparounds: "flow_kmol_h" });
const PURITY = ["distillate_purity", "bottoms_purity"];
/** The design specifications of the rigorous column (milestone M4), and the keys each may hold. */
const DESIGN_KINDS = { purity: ["product", "draw", "component", "value", "basis"], recovery: ["product", "draw", "component", "value"],
  component_flow: ["product", "draw", "component", "flow_kmol_h", "flow_kg_h"], stage_temperature: ["stage", "T_K"],
  // proposal 0029, step 5: the ratio of two components' flows in one product, and the ratio of two of the column's flows
  component_ratio: ["product", "draw", "component", "relative_to", "value", "basis"], flow_ratio: ["numerator", "denominator", "value"] };
const M4 = ["specifications", "side_draws", ...PURITY, "reflux_kmol_h", "distillate_to_feed", "reboiler_T_K", "subcooling_K", "pumparounds"];
const has = (spec, k) => spec?.[k] !== undefined && spec?.[k] !== null && spec?.[k] !== "";
const fmt = v => +Number(v).toPrecision(4);

function keyIndex(sys, v, what) {
  if (!has({ v }, "v")) throw fail("BAD_INPUT", `Column: give the ${what} (a component of the flowsheet).`);
  let id;
  try { id = findComponent(String(v), sys.userData); } catch (e) { throw fail("BAD_INPUT", `Column: ${what}: ${e.message}`); }
  const i = sys.ids.indexOf(id);
  if (i < 0) throw fail("BAD_INPUT", `Column: the ${what} ${v} is not a component of this flowsheet (${sys.ids.join(", ")}).`);
  return i;
}

function fraction(v, what) {
  const x = Number(v);
  if (!Number.isFinite(x) || !(x > 0 && x < 1)) throw fail("BAD_INPUT", `Column: ${what} must be a fraction between 0 and 1, both excluded (got ${JSON.stringify(v)}).`);
  return x;
}

/** The design specifications of a rigorous column, as the engine takes them (mol/s, kg/s, K), and as given (`shown`). */
function designSpecs(spec, sys, N = null) {
  const list = [];
  // the condenser's and the reboiler's temperatures (proposal 0029): stage temperatures of stage 1 and stage N
  if (N) for (const k of END_TEMPERATURES) {
    if (!has(spec, k) || (k === "condenser_T_K" && spec.condenser === "vapour_liquid")) continue;
    list.push({ kind: "stage_temperature", stage: k === "condenser_T_K" ? 1 : N, T_K: spec[k], __key: k });
  }
  for (const k of PURITY) {
    if (!has(spec, k)) continue;
    const v = spec[k];
    if (!v || typeof v !== "object" || Array.isArray(v)) throw fail("BAD_INPUT", `Column: ${k}: name the component, as in { component: "${sys.ids[0]}", value: 0.95 } (a mole fraction; basis: "mass" for a mass fraction); got ${JSON.stringify(v)}.`);
    list.push({ kind: "purity", product: k.split("_")[0], ...v });
  }
  if (has(spec, "specifications")) {
    if (!Array.isArray(spec.specifications)) throw fail("BAD_INPUT", `Column: specifications must be a list such as [{ kind: "purity", product: "distillate", component: "${sys.ids[0]}", value: 0.95 }] (got ${JSON.stringify(spec.specifications)}).`);
    list.push(...spec.specifications);
  }
  return list.map((d, k) => {
    const what = `specifications[${k}]`;
    if (!d || typeof d !== "object" || !DESIGN_KINDS[d.kind]) throw fail("BAD_INPUT", `Column: ${what}: kind must be one of ${Object.keys(DESIGN_KINDS).join(", ")} (got ${JSON.stringify(d?.kind)}).`);
    const bad = Object.keys(d).filter(key => key !== "kind" && key !== "__key" && !DESIGN_KINDS[d.kind].includes(key));
    if (bad.length) throw fail("BAD_INPUT", `Column: ${what} (${d.kind}): unknown key${bad.length > 1 ? "s" : ""} ${bad.join(", ")}. Known: ${DESIGN_KINDS[d.kind].join(", ")}.`);
    if (d.kind === "stage_temperature") {
      const T = Number(d.T_K);
      if (!(Number.isFinite(T) && T > 0)) throw fail("BAD_INPUT", `Column: ${what} (stage_temperature): give T_K, the stage's temperature in K (got ${JSON.stringify(d.T_K)}).`);
      return { engine: { kind: d.kind, stage: d.stage, value: T }, shown: { kind: d.kind, stage: d.stage, ...(d.__key ? { key: d.__key } : {}) }, unit: "K", scale: 1, ...(d.__key ? { key: d.__key } : {}) };
    }
    if (d.kind === "flow_ratio") {
      const term = (t, which) => {
        const f = typeof t === "string" ? { flow: t } : t;
        const flows = ["reflux", "distillate", "vapour_distillate", "bottoms", "boilup", "feed", "side_draw"];
        if (!f || !flows.includes(f.flow)) throw fail("BAD_INPUT", `Column: ${what} (flow_ratio): the ${which} is one of ${flows.join(", ")}, or { flow: "side_draw", draw: 1 } (got ${JSON.stringify(t)}).`);
        return f.flow === "side_draw" ? { flow: "side_draw", draw: f.draw ?? 1 } : { flow: f.flow };
      };
      const v = Number(d.value);
      if (!(Number.isFinite(v) && v > 0)) throw fail("BAD_INPUT", `Column: ${what} (flow_ratio): value must be a positive number (got ${JSON.stringify(d.value)}).`);
      const numerator = term(d.numerator, "numerator"), denominator = term(d.denominator, "denominator");
      return { engine: { kind: d.kind, numerator, denominator, value: v }, shown: { kind: d.kind, numerator, denominator }, unit: "", scale: 1 };
    }
    if (d.product === "vapour_distillate" && spec.condenser !== "vapour_liquid") throw fail("BAD_INPUT", `Column: ${what} (${d.kind}): product "vapour_distillate" is the vapour + liquid condenser's (condenser: "vapour_liquid"); with this condenser the distillate is "distillate".`);
    if (!["distillate", "vapour_distillate", "bottoms", "side_draw"].includes(d.product)) throw fail("BAD_INPUT", `Column: ${what} (${d.kind}): product must be "distillate", "bottoms" or "side_draw"${spec.condenser === "vapour_liquid" ? ', or "vapour_distillate"' : ""} (got ${JSON.stringify(d.product)}).`);
    const i = keyIndex(sys, d.component, `component of ${what}`);
    const where = { product: d.product, ...(d.product === "side_draw" ? { draw: d.draw ?? 1 } : {}) };
    const shown = { kind: d.kind, ...where, component: sys.ids[i] };
    if (d.kind === "component_flow") {
      if (has(d, "flow_kmol_h") === has(d, "flow_kg_h")) throw fail("BAD_INPUT", `Column: ${what} (component_flow): give flow_kmol_h or flow_kg_h, one of them.`);
      const mass = has(d, "flow_kg_h"), v = Number(mass ? d.flow_kg_h : d.flow_kmol_h);
      if (!(Number.isFinite(v) && v > 0)) throw fail("BAD_INPUT", `Column: ${what} (component_flow): the flow must be a positive number (got ${JSON.stringify(mass ? d.flow_kg_h : d.flow_kmol_h)}).`);
      // the engine's units: mol/s, or kg/s on the mass basis
      return { engine: { kind: d.kind, ...where, component: i, basis: mass ? "mass" : "mole", value: mass ? v / 3600 : v * KMOL_H }, shown: { ...shown, basis: mass ? "mass" : "mole" }, unit: mass ? "kg/h" : "kmol/h", scale: mass ? 3600 : 1 / KMOL_H };
    }
    const v = Number(d.value);
    if (!Number.isFinite(v)) throw fail("BAD_INPUT", `Column: ${what} (${d.kind}): value must be a fraction between 0 and 1 (got ${JSON.stringify(d.value)}).`);
    if (d.kind === "component_ratio") {
      const k = keyIndex(sys, d.relative_to, `relative_to of ${what}`);
      const b = d.basis ?? "mole";
      if (!["mole", "mass"].includes(b)) throw fail("BAD_INPUT", `Column: ${what} (component_ratio): basis must be "mole" or "mass" (got ${JSON.stringify(d.basis)}).`);
      if (!(v > 0)) throw fail("BAD_INPUT", `Column: ${what} (component_ratio): value must be a positive number (got ${JSON.stringify(d.value)}).`);
      return { engine: { kind: d.kind, ...where, component: i, relative_to: k, basis: b, value: v }, shown: { ...shown, relative_to: sys.ids[k], basis: b }, unit: `${b} ratio`, scale: 1 };
    }
    const basis = d.kind === "purity" ? d.basis ?? "mole" : null;
    return { engine: { kind: d.kind, ...where, component: i, ...(basis ? { basis } : {}), value: v }, shown: { ...shown, ...(basis ? { basis } : {}) }, unit: basis ? `${basis} fraction` : "fraction of the feed", scale: 1 };
  });
}

/** The side draws of a rigorous column: { stage, phase, flow_kmol_h } each (without a flow: found by the solver). */
function sideDraws(spec, N) {
  if (!has(spec, "side_draws")) return [];
  if (!Array.isArray(spec.side_draws)) throw fail("BAD_INPUT", `Column: side_draws must be a list such as [{ stage: 8, phase: "liquid", flow_kmol_h: 10 }] (got ${JSON.stringify(spec.side_draws)}).`);
  return spec.side_draws.map((d, k) => {
    const what = `side_draws[${k}]`;
    if (!d || typeof d !== "object") throw fail("BAD_INPUT", `Column: ${what} must be an object such as { stage: 8, phase: "liquid", flow_kmol_h: 10 }.`);
    const bad = Object.keys(d).filter(key => !["stage", "phase", "flow_kmol_h", "share"].includes(key));
    if (bad.length) throw fail("BAD_INPUT", `Column: ${what}: unknown key${bad.length > 1 ? "s" : ""} ${bad.join(", ")}. Known: stage, phase, flow_kmol_h, share.`);
    const st = Number(d.stage), phase = d.phase ?? "liquid";
    if (!(Number.isInteger(st) && st >= 2 && st <= N - 1)) throw fail("BAD_INPUT", `Column: ${what}: stage must be a whole number from 2 to ${N - 1}, between the condenser (1) and the reboiler (${N}) (got ${JSON.stringify(d.stage)}).`);
    if (!["liquid", "vapour"].includes(phase)) throw fail("BAD_INPUT", `Column: ${what}: phase must be "liquid" or "vapour" (got ${JSON.stringify(d.phase)}).`);
    // (proposal 0029, step 4) a share of the stage's liquid or vapour: U = share (L + U)
    if (has(d, "share")) {
      const sh = Number(d.share);
      if (has(d, "flow_kmol_h")) throw fail("BAD_INPUT", `Column: ${what}: give flow_kmol_h or share, not both.`);
      if (!(sh > 0 && sh < 1)) throw fail("BAD_INPUT", `Column: ${what}: share is the part of the stage's ${phase} that is drawn, between 0 and 1, both excluded (got ${JSON.stringify(d.share)}).`);
      return { stage: st, phase, share: sh };
    }
    if (!has(d, "flow_kmol_h")) return { stage: st, phase };
    const v = Number(d.flow_kmol_h);
    if (!(Number.isFinite(v) && v > 0)) throw fail("BAD_INPUT", `Column: ${what}: flow_kmol_h must be a positive number, or left out to be found for one more specification (got ${JSON.stringify(d.flow_kmol_h)}).`);
    return { stage: st, phase, rate: v * KMOL_H };
  });
}

function checkSpec(spec, { sys }) {
  // an unknown key is refused by runUnit and specStatus (specKeys)
  const configuration = spec.configuration ?? "distillation";
  if (!COLUMN_CONFIGURATIONS.some(c => c.configuration === configuration)) throw fail("BAD_INPUT", `Column: configuration "${configuration}" is not one of ${COLUMN_CONFIGURATIONS.map(c => c.configuration).join(", ")}.`);
  const profileKeys = PRESSURE_PROFILE_KEYS.filter(k => has(spec, k));
  if (profileKeys.length && (configuration !== "distillation" || (spec.mode ?? "shortcut") !== "shortcut")) {
    throw fail("BAD_INPUT", `Column: ${profileKeys.join(" and ")}: a pressure drop is built for the shortcut column only (mode "shortcut", decision 2026-12-09-11); the column solved stage by stage still runs at one pressure, P_kPa. Leave ${profileKeys.length > 1 ? "them" : "it"} out, or use the shortcut.`);
  }
  if (configuration !== "distillation") return checkSeparator(spec, configuration, sys);
  if (has(spec, "reboiler")) throw fail("BAD_INPUT", "Column: reboiler is an absorber's or a stripper's (configuration \"absorber\" or \"stripper\"); a distillation column has a reboiler, and its duty follows from its specifications.");
  if (has(spec, "stage_duties_kW") && (spec.mode ?? "shortcut") !== "rigorous") throw fail("BAD_INPUT", "Column: stage_duties_kW (side heaters and coolers) are the rigorous column's (mode: \"rigorous\").");
  const mode = spec.mode ?? "shortcut";
  if (!COLUMN_MODES.some(m => m.mode === mode)) throw fail("BAD_INPUT", `Column: mode "${mode}" is not one of ${COLUMN_MODES.map(m => m.mode).join(", ")}.`);
  if (mode === "rigorous") return checkRigorous(spec, sys);
  // the shortcut takes the recoveries of its keys; purities, other design specifications and side draws are the
  // rigorous column's
  const m4 = M4.filter(k => has(spec, k));
  if (m4.length) throw fail("BAD_INPUT", `Column: ${m4.join(", ")}: the shortcut column (Fenske, Underwood, Gilliland) takes the recoveries of its two keys (recovery_light_key_in_distillate, recovery_heavy_key_in_bottoms); purities, the other design specifications and side draws are the rigorous column's (mode: "rigorous").`);
  const condenser = spec.condenser ?? "total";
  if (condenser === "vapour_liquid") throw fail("NOT_AVAILABLE", "Column: the vapour + liquid condenser (a vapour and a liquid distillate) is built for the rigorous column only (mode: \"rigorous\"); the shortcut (Fenske, Underwood, Gilliland) has one distillate.");
  if (!["total", "partial"].includes(condenser)) throw fail("BAD_INPUT", `Column: condenser must be "total" or "partial" (got ${JSON.stringify(condenser)}).`);
  for (const k of condenserKeysGiven(spec)) throw notThisCondenser(k, "rigorous mode");
  const lk = keyIndex(sys, spec.light_key, "light key"), hk = keyIndex(sys, spec.heavy_key, "heavy key");
  if (lk === hk) throw fail("BAD_INPUT", "Column: the light and the heavy key must be two different components.");
  if (has(spec, "reflux_ratio") === has(spec, "reflux_over_minimum")) throw fail("BAD_INPUT", "Column: give the reflux ratio (reflux_ratio) or the reflux as a multiple of the minimum (reflux_over_minimum), one of them.");
  const out = { mode, condenser, lk, hk, sizingIgnored: has(spec, "sizing"),
    recoveryLK: fraction(spec.recovery_light_key_in_distillate, "the light key's recovery in the distillate"),
    recoveryHK: fraction(spec.recovery_heavy_key_in_bottoms, "the heavy key's recovery in the bottoms") };
  if (has(spec, "reflux_ratio")) {
    out.R = Number(spec.reflux_ratio);
    if (!(Number.isFinite(out.R) && out.R > 0)) throw fail("BAD_INPUT", `Column: reflux_ratio must be a positive number (got ${JSON.stringify(spec.reflux_ratio)}).`);
  } else {
    out.refluxOverMinimum = Number(spec.reflux_over_minimum);
    if (!(Number.isFinite(out.refluxOverMinimum) && out.refluxOverMinimum > 1)) throw fail("BAD_INPUT", `Column: reflux_over_minimum must be a number above 1 (got ${JSON.stringify(spec.reflux_over_minimum)}).`);
  }
  if (has(spec, "P_kPa")) {
    out.P = Number(spec.P_kPa);
    if (!(Number.isFinite(out.P) && out.P > 0)) throw fail("BAD_INPUT", `Column: P_kPa must be a positive number (got ${JSON.stringify(spec.P_kPa)}).`);
  }
  // the pressure profile (T3-3): P_kPa is the top; the pressure drop or the bottom pressure, one of them
  if (has(spec, "dP_kPa") && has(spec, "P_bottom_kPa")) {
    throw fail("BAD_INPUT", `Column: give the pressure drop dP_kPa or the bottom pressure P_bottom_kPa, not both (got dP_kPa ${JSON.stringify(spec.dP_kPa)} and P_bottom_kPa ${JSON.stringify(spec.P_bottom_kPa)}); the top pressure is P_kPa.`);
  }
  if (has(spec, "dP_kPa")) {
    out.dP = Number(spec.dP_kPa);
    if (!(Number.isFinite(out.dP) && out.dP >= 0)) throw fail("BAD_INPUT", `Column: dP_kPa, the pressure drop from the condenser to the reboiler, must be a number of 0 or more (got ${JSON.stringify(spec.dP_kPa)}): the bottom of a column is not at a lower pressure than its top.`);
  }
  if (has(spec, "P_bottom_kPa")) {
    out.Pbottom = Number(spec.P_bottom_kPa);
    if (!(Number.isFinite(out.Pbottom) && out.Pbottom > 0)) throw fail("BAD_INPUT", `Column: P_bottom_kPa must be a positive number (got ${JSON.stringify(spec.P_bottom_kPa)}).`);
    if (out.P != null && out.Pbottom < out.P) throw fail("BAD_INPUT", `Column: the bottom pressure P_bottom_kPa (${fmt6(out.Pbottom)} kPa) is below the top pressure P_kPa (${fmt6(out.P)} kPa): the vapour flows up, so the bottom of a column is at the higher pressure. Give P_bottom_kPa of ${fmt6(out.P)} kPa or more, or the pressure drop dP_kPa.`);
  }
  return out;
}

/**
 * The shortcut's pressures (T3-3, decision 2026-12-09-11): the top (P_kPa, default the feed's), the bottom (the top
 * plus dP_kPa, or P_bottom_kPa; default the top), and the pressure where the feed's q and the relative volatilities of
 * Fenske and Underwood are taken: the feed's own pressure, as DWSIM's shortcut column takes them at the feed's
 * conditions, held within the column's range (a feed enters on a stage between the top and the bottom). Without a
 * pressure drop all three are the top pressure, as before.
 */
export function shortcutPressures(s, feedP) {
  const top = s.P ?? feedP;
  const bottom = s.Pbottom ?? top + (s.dP ?? 0);
  if (!(bottom >= top)) throw fail("BAD_INPUT", `Column: the bottom pressure P_bottom_kPa (${fmt6(bottom)} kPa) is below the top pressure (${fmt6(top)} kPa, ${s.P != null ? "P_kPa" : "the feed's, as P_kPa is not given"}): the bottom of a column is at the higher pressure. Give P_bottom_kPa of ${fmt6(top)} kPa or more, or the pressure drop dP_kPa.`,
    { P_top_kPa: top, P_bottom_kPa: bottom });
  return { top, bottom, feed: Math.min(bottom, Math.max(top, feedP)), drop: bottom - top };
}

/**
 * The keys of proposal 0024: two_liquid_stage ("split", the default, or "smooth": the stage formulation with
 * phases "VLL", src/units/columns/two-liquids.js), feed_second_liquid ("stages", the default, "top" or "bottom") and
 * feed_second_liquid_limit (the share of the column's feed, in mol, above which a feed's second liquid gets a warning
 * and cannot bypass the stages; default FEED_SECOND_LIQUID_LIMIT).
 */
function twoLiquidOptions(spec, phases) {
  const out = {};
  if (has(spec, "two_liquid_stage")) {
    if (!TWO_LIQUID_STAGES.includes(spec.two_liquid_stage)) throw fail("BAD_INPUT", `Column: two_liquid_stage must be ${TWO_LIQUID_STAGES.map(v => `"${v}"`).join(" or ")} (got ${JSON.stringify(spec.two_liquid_stage)}).`);
    if (phases !== "VLL") throw fail("BAD_INPUT", "Column: two_liquid_stage is the formulation of a stage with two liquids; give it with phases \"VLL\".");
    out.twoLiquidStage = spec.two_liquid_stage;
  }
  out.feedSecondLiquid = spec.feed_second_liquid ?? "stages";
  if (!FEED_SECOND_LIQUID.includes(out.feedSecondLiquid)) throw fail("BAD_INPUT", `Column: feed_second_liquid must be ${FEED_SECOND_LIQUID.map(v => `"${v}"`).join(", ")} (got ${JSON.stringify(spec.feed_second_liquid)}).`);
  out.feedSecondLiquidLimit = has(spec, "feed_second_liquid_limit") ? Number(spec.feed_second_liquid_limit) : FEED_SECOND_LIQUID_LIMIT;
  if (!(out.feedSecondLiquidLimit >= 0 && out.feedSecondLiquidLimit < 1)) throw fail("BAD_INPUT", `Column: feed_second_liquid_limit is a share of the column's feed in mol, from 0 to below 1 (default ${FEED_SECOND_LIQUID_LIMIT}; got ${JSON.stringify(spec.feed_second_liquid_limit)}).`);
  return out;
}

function checkRigorous(spec, sys) {
  const N = Number(spec.stages);
  if (!(Number.isInteger(N) && N >= 3)) throw fail("BAD_INPUT", `Column: stages must be a whole number of 3 or more, the condenser and the reboiler counted (got ${JSON.stringify(spec.stages)}).`);
  const fsList = Array.isArray(spec.feed_stage) ? spec.feed_stage : [spec.feed_stage];
  const feedStages = fsList.map(v => {
    const k = Number(v);
    if (!(Number.isInteger(k) && k >= 2 && k <= N - 1)) throw fail("BAD_INPUT", `Column: feed_stage must be a whole number from 2 to ${N - 1}, between the condenser (1) and the reboiler (${N}) (got ${JSON.stringify(v)}).`);
    return k;
  });
  const condenser = spec.condenser ?? "total";
  if (!["total", "partial", "decanter", "vapour_liquid"].includes(condenser)) throw fail("BAD_INPUT", `Column: condenser must be "total", "partial", "decanter" or "vapour_liquid" (got ${JSON.stringify(condenser)}).`);
  // the vapour + liquid condenser (proposal 0026): exactly one specification of its own, besides the column's two
  const vl = condenser === "vapour_liquid", ck = condenserKeysGiven(spec);
  // (proposal 0029: condenser_T_K of a total or partial condenser is a stage temperature of stage 1; designSpecs)
  const notMine = ck.filter(k => !(k === "condenser_T_K" && ["total", "partial"].includes(condenser)));
  if (!vl && notMine.length) throw notThisCondenser(notMine[0], condenser === "decanter" && notMine[0] === "condenser_T_K" ? "a decanter's temperature is its reflux's bubble point" : undefined);
  if (has(spec, "subcooling_K")) {
    if (condenser !== "total") throw fail("NOT_AVAILABLE", `Column: subcooling_K is built for a total condenser (its reflux and distillate leave below their bubble point); this column's condenser is ${JSON.stringify(condenser)}.`);
    if (!(Number(spec.subcooling_K) >= 0)) throw fail("BAD_INPUT", `Column: subcooling_K must be 0 K or more (got ${JSON.stringify(spec.subcooling_K)}).`);
  }
  let condenserSpec = null;
  if (vl) {
    if (ck.length !== 1) throw fail("BAD_INPUT", `Column: the vapour + liquid condenser takes one specification of its own (${ck.length ? `got ${ck.join(" and ")}` : "none given"}): condenser_T_K (its temperature), vapour_distillate_kmol_h (the vapour distillate's flow) or vapour_share (the vapour's share of the distillate, 0 to 1); then two specifications of the column, from ${Object.keys(RIGOROUS_SPECS).join(", ")} or a design specification.`);
    const k = ck[0], v = Number(spec[k]);
    if (k === "vapour_share" && !(v > 0 && v < 1)) throw fail("BAD_INPUT", `Column: vapour_share is the vapour's share of the distillate, between 0 and 1, both excluded (got ${JSON.stringify(spec[k])}); for no vapour use a total condenser, for no liquid distillate a partial one.`);
    if (k !== "vapour_share" && !(Number.isFinite(v) && v > 0)) throw fail("BAD_INPUT", `Column: ${k} must be a positive number (got ${JSON.stringify(spec[k])}).`);
    condenserSpec = { key: k, kind: CONDENSER_KEYS[k], value: k === "vapour_distillate_kmol_h" ? v * KMOL_H : v, given: v };
  }
  const phases = spec.phases ?? "VL";
  // "LL" is refused when solved (not built yet, the outcome "unsupported"), as a purity is
  if (phases === "LL") return { mode: "rigorous", extraction: true };
  if (!["VL", "VLL"].includes(phases)) throw fail("BAD_INPUT", `Column: phases must be "VL" (vapour and one liquid, the default) or "VLL" (look for two liquids on the stages) (got ${JSON.stringify(spec.phases)}).`);
  const decanter = condenser === "decanter";
  if (decanter && phases !== "VLL") throw fail("BAD_INPUT", "Column: a decanter on the condenser separates two liquids; turn on \"look for two liquids on the stages\" (phases: \"VLL\").");
  const refluxLiquid = spec.reflux_liquid ?? "light";
  if (!["light", "heavy"].includes(refluxLiquid)) throw fail("BAD_INPUT", `Column: reflux_liquid must be "light" or "heavy" (got ${JSON.stringify(spec.reflux_liquid)}).`);
  if (has(spec, "reflux_liquid") && !decanter) throw fail("BAD_INPUT", "Column: reflux_liquid is the decanter's: give it with condenser: \"decanter\".");
  const given = Object.keys(RIGOROUS_SPECS).filter(k => has(spec, k));
  const design = designSpecs(spec, sys, N), draws = sideDraws(spec, N), open = draws.filter(d => d.rate == null && d.share == null).length;
  const need = (decanter ? 1 : 2) + open;
  if (given.length + design.length !== need) {
    const got = [...given, ...design.map(d => d.engine.kind)];
    const more = ` A design specification (specifications: ${Object.keys(DESIGN_KINDS).join(", ")}) counts as one${open ? `; ${open} side draw${open > 1 ? "s" : ""} without a flow add${open > 1 ? "" : "s"} ${open} (give the flow, or one specification more)` : ""}.`;
    throw fail("BAD_INPUT", (decanter
      ? `Column: with a decanter the reflux is the whole ${refluxLiquid} liquid, so the column needs ${need === 1 ? "one specification" : `${need} specifications`}, from boilup_ratio, distillate_kmol_h, bottoms_kmol_h, reboiler_duty_kW; ${got.length ? `got ${got.join(", ")}` : "none given"}.`
      : `Column: the rigorous column needs ${need === 2 ? "two" : need} specifications${vl ? " besides the condenser's own" : ""}, from ${Object.keys(RIGOROUS_SPECS).join(", ")}; ${got.length ? `got ${got.join(", ")}` : "none given"}.`) + more);
  }
  const specs = given.map(k => {
    const v = Number(spec[k]);
    if (!(Number.isFinite(v) && v > 0)) throw fail("BAD_INPUT", `Column: ${k} must be a positive number (got ${JSON.stringify(spec[k])}).`);
    if (k === "distillate_to_feed" && !(v < 1)) throw fail("BAD_INPUT", `Column: distillate_to_feed is the distillate's share of the feed, between 0 and 1, both excluded (got ${JSON.stringify(spec[k])}).`);
    return { key: k, kind: RIGOROUS_SPECS[k], value: k.endsWith("_kmol_h") ? v * KMOL_H : k.endsWith("_kW") ? v * 1000 : v };
  });
  const out = { mode: "rigorous", N, feedStages, condenser, ...(condenserSpec ? { condenserSpec } : {}), phases, refluxLiquid, specs, design, draws, method: has(spec, "method") ? checkMethod(spec.method) : null,
    ...twoLiquidOptions(spec, phases), duties: stageDuties(spec, 2, N - 1, "the condenser's and the reboiler's duties follow from the specifications"),
    pumparounds: pumparoundsOf(spec, N), subcooling: has(spec, "subcooling_K") ? Number(spec.subcooling_K) : 0 };
  if (has(spec, "sizing")) out.sizing = hydraulicsOptions(spec.sizing);
  if (has(spec, "max_iterations")) {
    out.maxIterations = Number(spec.max_iterations);
    if (!(Number.isInteger(out.maxIterations) && out.maxIterations >= 1)) throw fail("BAD_INPUT", `Column: max_iterations must be a whole number of 1 or more (got ${JSON.stringify(spec.max_iterations)}).`);
  }
  if (has(spec, "P_kPa")) {
    out.P = Number(spec.P_kPa);
    if (!(Number.isFinite(out.P) && out.P > 0)) throw fail("BAD_INPUT", `Column: P_kPa must be a positive number (got ${JSON.stringify(spec.P_kPa)}).`);
  }
  return out;
}

/** Heat added to stages (side heaters and coolers; negative: removed), stages first to last (proposal 0029, step 4: also
 *  on a distillation column, between its condenser and its reboiler). */
function stageDuties(spec, first, last, endsNote) {
  const duties = [];
  if (!has(spec, "stage_duties_kW")) return duties;
  if (!Array.isArray(spec.stage_duties_kW)) throw fail("BAD_INPUT", `Column: stage_duties_kW must be a list such as [{ stage: 4, duty_kW: -100 }] (got ${JSON.stringify(spec.stage_duties_kW)}).`);
  spec.stage_duties_kW.forEach((d, k) => {
    const st = Number(d?.stage), q = Number(d?.duty_kW);
    if (!(Number.isInteger(st) && st >= first && st <= last)) throw fail("BAD_INPUT", `Column: stage_duties_kW[${k}]: stage must be a whole number from ${first} to ${last}${endsNote ? ` (${endsNote})` : ""} (got ${JSON.stringify(d?.stage)}).`);
    if (!Number.isFinite(q)) throw fail("BAD_INPUT", `Column: stage_duties_kW[${k}]: duty_kW must be a number, heat added to the stage (negative: removed) (got ${JSON.stringify(d?.duty_kW)}).`);
    duties.push({ stage: st, Q_W: q * 1000 });
  });
  return duties;
}

/** Pumparounds (proposal 0029, step 6): [{ from_stage, to_stage, flow_kmol_h, duty_kW | return_T_K }], a liquid drawn from
 *  from_stage, cooled, and returned to to_stage above it. */
function pumparoundsOf(spec, N) {
  if (!has(spec, "pumparounds")) return [];
  if (!Array.isArray(spec.pumparounds)) throw fail("BAD_INPUT", `Column: pumparounds must be a list such as [{ from_stage: 12, to_stage: 9, flow_kmol_h: 300, duty_kW: -2000 }] (got ${JSON.stringify(spec.pumparounds)}).`);
  return spec.pumparounds.map((q, k) => {
    const what = `pumparounds[${k}]`;
    if (!q || typeof q !== "object") throw fail("BAD_INPUT", `Column: ${what} must be an object such as { from_stage: 12, to_stage: 9, flow_kmol_h: 300, duty_kW: -2000 }.`);
    const bad = Object.keys(q).filter(key => !["from_stage", "to_stage", "flow_kmol_h", "duty_kW", "return_T_K"].includes(key));
    if (bad.length) throw fail("BAD_INPUT", `Column: ${what}: unknown key${bad.length > 1 ? "s" : ""} ${bad.join(", ")}. Known: from_stage, to_stage, flow_kmol_h, duty_kW, return_T_K.`);
    const from = Number(q.from_stage), to = Number(q.to_stage), F = Number(q.flow_kmol_h);
    if (!(Number.isInteger(from) && Number.isInteger(to) && to >= 2 && from <= N - 1 && to < from)) throw fail("BAD_INPUT", `Column: ${what}: the liquid is drawn from from_stage and returned to to_stage above it, both between the condenser (1) and the reboiler (${N}): 2 <= to_stage < from_stage <= ${N - 1} (got ${JSON.stringify(q.from_stage)}, ${JSON.stringify(q.to_stage)}).`);
    if (!(Number.isFinite(F) && F > 0)) throw fail("BAD_INPUT", `Column: ${what}: flow_kmol_h must be a positive number (got ${JSON.stringify(q.flow_kmol_h)}).`);
    if (has(q, "duty_kW") === has(q, "return_T_K")) throw fail("BAD_INPUT", `Column: ${what}: give duty_kW (heat added, negative: removed) or return_T_K (the returned liquid's temperature), one of them.`);
    const v = Number(has(q, "duty_kW") ? q.duty_kW : q.return_T_K);
    if (!Number.isFinite(v) || (has(q, "return_T_K") && !(v > 0))) throw fail("BAD_INPUT", `Column: ${what}: ${has(q, "duty_kW") ? "duty_kW must be a number" : "return_T_K must be above 0 K"}.`);
    return { from, to, rate: F * KMOL_H, ...(has(q, "duty_kW") ? { Q_W: v * 1000 } : { return_T_K: v }) };
  });
}

/** An absorber or a stripper (milestone M3): the rigorous engine without a condenser; see the file header. */
function checkSeparator(spec, configuration, sys) {
  const what = configuration === "absorber" ? "An absorber" : "A stripper";
  if ((spec.mode ?? "rigorous") !== "rigorous") throw fail("BAD_INPUT", `Column: ${what.toLowerCase()} is solved stage by stage (mode "rigorous"); the shortcut (Fenske, Underwood, Gilliland) is for distillation with a light and a heavy key.`);
  // refused when solved (not built, the outcome "unsupported"), as two liquids on an absorber's stages are
  if (has(spec, "side_draws")) return { mode: "rigorous", configuration, sideDraws: true };
  const N = Number(spec.stages);
  if (!(Number.isInteger(N) && N >= 2)) throw fail("BAD_INPUT", `Column: stages must be a whole number of 2 or more, the equilibrium stages of the ${configuration} (got ${JSON.stringify(spec.stages)}).`);
  if (has(spec, "condenser") && spec.condenser !== "none") throw fail("BAD_INPUT", `Column: ${what.toLowerCase()} has no condenser (got condenser ${JSON.stringify(spec.condenser)}); for a condenser choose the configuration "distillation".`);
  const reboiler = spec.reboiler ?? "none";
  if (!["none", "partial"].includes(reboiler)) throw fail("BAD_INPUT", `Column: reboiler must be "none" or "partial" (got ${JSON.stringify(spec.reboiler)}).`);
  if (configuration === "absorber" && reboiler !== "none") throw fail("BAD_INPUT", "Column: an absorber has no reboiler; a column with a reboiler and no condenser is a reboiled stripper (configuration \"stripper\").");
  const phases = spec.phases ?? "VL";
  // two liquids on an absorber's or stripper's stages (phases "VLL"; decision 2026-11-12-02): the stage equations of
  // two-liquids.js, as in distillation. Two liquids without a vapour ("LL") are refused when solved (the Extraction block)
  if (phases === "LL") return { mode: "rigorous", configuration, twoLiquids: phases };
  if (phases !== "VL" && phases !== "VLL") throw fail("BAD_INPUT", `Column: ${what.toLowerCase()} holds a vapour and one liquid (phases "VL") or two (phases "VLL"); phases ${JSON.stringify(phases)} is not one of VL, VLL.`);
  for (const k of ["reflux_liquid", "reflux_ratio", "condenser_duty_kW", ...Object.keys(CONDENSER_KEYS)]) if (has(spec, k)) throw fail("BAD_INPUT", `Column: ${k} needs a condenser, and ${what.toLowerCase()} has none.`);
  // the feed stages: one per inlet, 1 to N; the defaults put a liquid on the top and a gas on the bottom
  const fsList = !has(spec, "feed_stage") ? null : Array.isArray(spec.feed_stage) ? spec.feed_stage : [spec.feed_stage];
  const feedStages = fsList?.map(v => {
    const k = Number(v);
    const last = reboiler === "partial" ? N - 1 : N;
    if (!(Number.isInteger(k) && k >= 1 && k <= last)) throw fail("BAD_INPUT", `Column: feed_stage must be a whole number from 1 (the top) to ${last} (${reboiler === "partial" ? "above the reboiler" : "the bottom"}) (got ${JSON.stringify(v)}).`);
    return k;
  }) ?? null;
  const given = STRIPPER_SPECS.filter(k => has(spec, k)).concat(["reflux_ratio", "condenser_duty_kW"].filter(k => has(spec, k)));
  const need = reboiler === "partial" ? 1 : 0;
  if (has(spec, "condenser_T_K")) throw fail("BAD_INPUT", `Column: condenser_T_K needs a condenser, and ${what.toLowerCase()} has none.`);
  if (has(spec, "reboiler_T_K") && reboiler !== "partial") throw fail("BAD_INPUT", `Column: reboiler_T_K needs a reboiler, and ${what.toLowerCase()} has none.`);
  const design = designSpecs(spec, sys, N);
  if (design.length && !need) throw fail("BAD_INPUT", `Column: ${what.toLowerCase()} without a reboiler has no degree of freedom for a design specification (${design.map(d => d.engine.kind).join(", ")}): what leaves it follows from its feeds, its stages and its stage duties. Change the solvent or gas flow, or the stages; a reboiled stripper takes one specification.`);
  if (given.length + design.length !== need) {
    throw fail("BAD_INPUT", need
      ? `Column: a reboiled stripper takes one specification, from ${STRIPPER_SPECS.join(", ")}, or a design specification (specifications); ${given.length + design.length ? `got ${[...given, ...design.map(d => d.engine.kind)].join(", ")}` : "none given"}.`
      : `Column: ${what.toLowerCase()} without a reboiler takes no specification: what leaves it follows from its feeds, its stages and its stage duties (got ${given.join(", ")}).`);
  }
  const specs = given.map(k => {
    const v = Number(spec[k]);
    if (!(Number.isFinite(v) && v > 0)) throw fail("BAD_INPUT", `Column: ${k} must be a positive number (got ${JSON.stringify(spec[k])}).`);
    return { key: k, kind: RIGOROUS_SPECS[k], value: k.endsWith("_kmol_h") ? v * KMOL_H : k.endsWith("_kW") ? v * 1000 : v };
  });
  for (const k of ["pumparounds", "subcooling_K", "reflux_kmol_h"]) if (has(spec, k)) throw fail("BAD_INPUT", `Column: ${k} needs a condenser and a reboiler (configuration "distillation"); ${what.toLowerCase()} has ${reboiler === "partial" ? "no condenser" : "neither"}.`);
  const duties = stageDuties(spec, 1, reboiler === "partial" ? N - 1 : N, reboiler === "partial" ? "the reboiler's duty follows from its specification" : null);
  const out = { mode: "rigorous", configuration, N, feedStages, condenser: "none", reboiler, phases, specs, duties, design, draws: [],
    method: has(spec, "method") ? checkMethod(spec.method) : null, ...twoLiquidOptions(spec, phases) };
  if (has(spec, "sizing")) out.sizing = hydraulicsOptions(spec.sizing);
  if (has(spec, "max_iterations")) {
    out.maxIterations = Number(spec.max_iterations);
    if (!(Number.isInteger(out.maxIterations) && out.maxIterations >= 1)) throw fail("BAD_INPUT", `Column: max_iterations must be a whole number of 1 or more (got ${JSON.stringify(spec.max_iterations)}).`);
  }
  if (has(spec, "P_kPa")) {
    out.P = Number(spec.P_kPa);
    if (!(Number.isFinite(out.P) && out.P > 0)) throw fail("BAD_INPUT", `Column: P_kPa must be a positive number (got ${JSON.stringify(spec.P_kPa)}).`);
  }
  return out;
}

/** Amines that absorb acid gases by reaction (gas treating): an electrolyte model's work (milestone M5). */
const AMINES = new Set(["mea", "dea", "mdea"]);

/**
 * Can the method describe a gas dissolving in the liquid of an absorber or a stripper (docs/METHOD_SELECTION.md,
 * step 2; proposal 0017; the maintainer, 2026-11-04)? Returns the warnings to give, or throws NOT_AVAILABLE with the
 * reason. T_K: the highest temperature in the column (its feeds before solving, its stages after).
 *  - An activity model (or the ideal solution): a gas with a Henry's law constant in water is a Henry component of the
 *    system (f = H x); any other component above its critical temperature would take its solubility from a vapour
 *    pressure extrapolated beyond the critical point: refused.
 *  - Peng-Robinson or SRK with a light gas and a polar component: allowed where every such gas-polar pair has a k_ij
 *    (fitted or databank), with a warning about its range, as the DWSIM Property Packages Guide advises ("Sour gas
 *    (with H2S, CO2): PR with kij ... Set binary interaction parameters"; "Peng-Robinson ... performs poorly for
 *    water/alcohol mixtures"; https://dwsim.org/tutorials/en/reference/property-packages-guide.html, read 2026-11-04);
 *    refused without one. Sour water (ammonia with hydrogen sulfide or carbon dioxide in water) and amines are refused
 *    in every case: they react in the liquid ("Sour Water ... Specialized for gas treating", the same guide), which
 *    needs an electrolyte model (milestone M5).
 */
function gasSolubilityCheck(csys, T_K, what) {
  const eos = csys.kind === "eos";
  const comps = csys.ids.map(id => componentRecord(id, csys.userData));
  const nonvol = i => csys.nonvolatile?.[i];
  const above = csys.ids.map((id, i) => (!nonvol(i) && !csys.henry?.[i] && Number.isFinite(comps[i]?.Tc_K) && comps[i].Tc_K < T_K ? i : -1)).filter(i => i >= 0);
  const names = list => list.map(i => csys.names[i]).join(", ");
  const has = id => csys.ids.includes(id);
  const reacting = csys.ids.filter(id => AMINES.has(id));
  if (has("water") && has("ammonia") && (has("hydrogen-sulfide") || has("carbon-dioxide"))) reacting.push("sour water");
  if (reacting.length) {
    throw fail("NOT_AVAILABLE", `Column: ${what}: ${reacting.includes("sour water") ? "ammonia with hydrogen sulfide or carbon dioxide in water (sour water)" : csys.names.filter((_, i) => AMINES.has(csys.ids[i])).join(", ")} absorbs acid gases by reaction in the liquid (ions), which needs an electrolyte model ("Sour Water ... Specialized for gas treating", DWSIM Property Packages Guide). CHEPTA's electrolyte models come with milestone M5 of the methods track; until then such a column is refused.`);
  }
  // a gas with a Henry's law constant in water, with water and another liquid: not a Henry component (proposal 0017)
  const mixed = !eos && has("water") && csys.ids.map((id, i) => i).filter(i => HENRY_GASES.includes(csys.ids[i]) && !csys.henry?.[i]);
  if (mixed?.length) {
    const others = csys.ids.map((id, i) => i).filter(i => csys.ids[i] !== "water" && !HENRY_GASES.includes(csys.ids[i]));
    throw fail("NOT_AVAILABLE", `Column: ${what}: ${names(mixed)} dissolve${mixed.length > 1 ? "" : "s"} by Henry's law in water alone (proposal 0017); with ${names(others)} in the liquid the solvent is not water alone, and CHEPTA has no Henry's law constants for a mixed or other solvent. Use water alone as the solvent, or Peng-Robinson or SRK where the gas and the liquid's components have their k_ij.`);
  }
  if (!eos && above.length) {
    throw fail("NOT_AVAILABLE", `Column: ${what}: ${above.map(i => `${csys.names[i]} (critical temperature ${fmt(comps[i].Tc_K)} K)`).join(", ")} ${above.length > 1 ? "are" : "is"} above ${above.length > 1 ? "their" : "its"} critical temperature at ${fmt(T_K)} K, so ${csys.model === "ideal" ? "the ideal solution (Raoult's law)" : csys.model} would take ${above.length > 1 ? "their" : "its"} solubility from a vapour pressure extrapolated beyond the critical point. CHEPTA has Henry's law constants only for ${HENRY_GASES.length} gases in water (proposal 0017), and ${above.length > 1 ? "these are" : "this is"} not one of them in this mixture. For hydrocarbons and light gases without polar components, use Peng-Robinson or SRK.`);
  }
  const warnings = [];
  // a pair whose k_ij is marked not usable (CO2 + water, src/data/kij.json): every column has a liquid holding it
  if (eos) refuseNotUsableLiquid(csys, csys.ids.map(() => 1), `Column: ${what}`);
  if (eos) {
    const gas = csys.ids.map((id, i) => (EOS_GASES.has(id) || above.includes(i) ? i : -1)).filter(i => i >= 0);
    const polar = csys.ids.map((id, i) => (isPolar(id, comps[i]?.formula) ? i : -1)).filter(i => i >= 0);
    const pairOf = (i, j) => (csys.info?.pairs ?? []).find(p => p.pair?.includes(csys.names[i]) && p.pair?.includes(csys.names[j]) && Number.isFinite(p.kij) && p.tier !== "none");   // "none": no k_ij in the databank, 0 used
    const missing = [], found = [];
    for (const i of gas) for (const j of polar) { const p = pairOf(i, j); if (p) found.push({ i, j, p }); else missing.push([i, j]); }
    if (missing.length) {
      throw fail("NOT_AVAILABLE", `Column: ${what}: ${csys.model} with ${missing.map(([i, j]) => `${csys.names[i]} + ${csys.names[j]}`).join(", ")}, a light gas and a polar liquid without a k_ij: the classical mixing rule then gives the gas's solubility without any fit to data. Add the pair's k_ij as your own data (My data), or, for a gas in water, use an activity model, where ${HENRY_GASES.length} gases dissolve by Henry's law (proposal 0017).`);
    }
    if (found.length) {
      warnings.push({ code: "METHOD_RANGE", message: `${csys.model} with ${names([...new Set(gas)])} dissolving in ${names([...new Set(polar)])}: the gas's solubility rests on the k_ij of ${found.map(({ i, j, p }) => `${csys.names[i]} + ${csys.names[j]} (${kijText(p)}${p.T_range_K ? `, fitted at ${p.T_range_K[0]}-${p.T_range_K[1]} K` : ""})`).join(", ")}, and an equation of state with the classical mixing rule describes a polar liquid poorly (DWSIM Property Packages Guide: "performs poorly for water/alcohol mixtures"). Check the result against measured solubilities; for a gas in water an activity model with Henry's law is the alternative (proposal 0017).`,
        remedy: "Compare with the activity model, where the gas dissolves by Henry's law in water." });
    }
  }
  return warnings;
}

/** A column's own property method: { model, vapour?, sets?, prefer? }, as a flowsheet's thermo. */
function checkMethod(m0) {
  let m = m0;
  if (!m || typeof m !== "object" || Array.isArray(m)) throw fail("BAD_INPUT", `Column: method must be an object such as { model: "NRTL", vapour: "ideal" } (got ${JSON.stringify(m)}).`);
  const bad = Object.keys(m).filter(k => !METHOD_KEYS.includes(k));
  if (bad.length) throw fail("BAD_INPUT", `Column: method: unknown key${bad.length > 1 ? "s" : ""} ${bad.join(", ")}. Known: ${METHOD_KEYS.join(", ")}.`);
  if (typeof m.model !== "string" || !m.model) throw fail("BAD_INPUT", "Column: method needs a model (NRTL, UNIQUAC, WILSON, MOD-UNIFAC-2, ideal, PR or SRK).");
  const msets = setsInput(m.sets, "Column: method.sets"), { sets: _s, ...rest } = m;
  m = msets ? { ...rest, sets: msets } : rest;
  if (m.mixing != null) {
    if (String(m.mixing).toUpperCase() !== "MHV1") throw fail("BAD_INPUT", `Column: method.mixing "${m.mixing}" is not a mixing rule of CHEPTA. Use "MHV1" (PR or SRK + gE (MHV1)), or leave it out.`);
    if (!["PR", "SRK"].includes(String(m.model).toUpperCase())) throw fail("BAD_INPUT", `Column: method.mixing "MHV1" goes with model "PR" or "SRK"; model "${m.model}" has none.`);
    return { ...m, mixing: "MHV1" };
  }
  return { ...m };
}

/** The design specifications a spec carries, by name (for the count of the degrees of freedom). */
const designKeys = spec => [...PURITY.filter(k => has(spec, k)), ...(Array.isArray(spec.specifications) ? spec.specifications.map(d => `specifications: ${d?.kind}`) : []),
  // the end temperatures (proposal 0029): the reboiler's always, the condenser's except the vapour + liquid condenser's own
  ...END_TEMPERATURES.filter(k => has(spec, k) && !(k === "condenser_T_K" && spec.condenser === "vapour_liquid"))];

/** The degrees of freedom of the shortcut: the two keys, their two recoveries and the reflux (the condenser and the
 *  pressure have defaults). A purity counts in place of its recovery, so that it reaches the solver and is refused
 *  there as not built yet; so does the rigorous mode. */
function dof(spec) {
  // an unknown configuration is refused by checkSpec, with the known ones
  if (has(spec, "configuration") && !COLUMN_CONFIGURATIONS.some(c => c.configuration === spec.configuration)) return { needed: 0, given: 0, missing: [], extra: [] };
  if (["absorber", "stripper"].includes(spec.configuration)) {
    // the stages; with a reboiler one specification (the feed stages have defaults)
    const k = spec.reboiler === "partial" ? 1 : 0;
    const out = { needed: 1 + k, given: has(spec, "stages") ? 1 : 0, missing: has(spec, "stages") ? [] : ["the number of stages"], extra: [] };
    const g = [...STRIPPER_SPECS.filter(key => has(spec, key)), ...designKeys(spec)];
    out.given += Math.min(g.length, k);
    if (g.length < k) out.missing.push("one specification (boil-up ratio, bottoms or top gas flow, reboiler duty)");
    if (g.length > k) out.extra.push(`${g.join(", ")}: ${k ? "give one" : "a column without a reboiler takes none"}`);
    return out;
  }
  if (spec.mode === "rigorous") {
    const out = { needed: 4, given: 0, missing: [], extra: [] };
    for (const [k, what] of [["stages", "the number of stages"], ["feed_stage", "the feed stage"]]) {
      if (has(spec, k)) out.given += 1; else out.missing.push(what);
    }
    // a decanter returns one liquid entirely: one specification fewer
    // a side draw without a flow: its flow is found, for one more specification
    const open = Array.isArray(spec.side_draws) ? spec.side_draws.filter(d => d && !has(d, "flow_kmol_h") && !has(d, "share")).length : 0;
    const k = (spec.condenser === "decanter" ? 1 : 2) + open;
    out.needed = 2 + k;
    if (spec.condenser === "vapour_liquid") {
      // the vapour + liquid condenser's own specification (proposal 0026): one more
      out.needed += 1;
      const ck = condenserKeysGiven(spec);
      out.given += Math.min(ck.length, 1);
      if (!ck.length) out.missing.push("the condenser's specification (its temperature, the vapour distillate's flow or the vapour's share of the distillate)");
      if (ck.length > 1) out.extra.push(`${ck.join(", ")}: give one of them`);
    } else {
      // (proposal 0029: a total or partial condenser's condenser_T_K is one of its two specifications)
      const ck = condenserKeysGiven(spec).filter(key => !(key === "condenser_T_K" && ["total", "partial", undefined].includes(spec.condenser)));
      if (ck.length) out.extra.push(`${ck.join(", ")}: the vapour + liquid condenser's (condenser "vapour_liquid")`);
    }
    const g = [...Object.keys(RIGOROUS_SPECS).filter(key => has(spec, key)), ...designKeys(spec)];
    out.given += Math.min(g.length, k);
    if (g.length < k) out.missing.push(`${k - g.length === 2 ? "two specifications" : k === 1 ? "one specification" : k - g.length === 1 ? "one more specification" : `${k - g.length} more specifications`} (${spec.condenser === "decanter" ? "boil-up ratio, distillate or bottoms flow, reboiler duty" : "reflux ratio, boil-up ratio, distillate or bottoms flow, condenser or reboiler duty"}, or a design specification: purity, recovery, component flow, stage temperature)`);
    if (g.length > k) out.extra.push(`${g.join(", ")}: give ${k === 1 ? "one (the decanter fixes the reflux)" : k === 2 ? "two" : k}`);
    return out;
  }
  if ((spec.mode ?? "shortcut") !== "shortcut") return { needed: 0, given: 0, missing: [], extra: [] };
  const rows = [
    [["light_key"], "the light key"], [["heavy_key"], "the heavy key"],
    [["recovery_light_key_in_distillate"], "the light key's recovery in the distillate"],
    [["recovery_heavy_key_in_bottoms"], "the heavy key's recovery in the bottoms"],
    [["reflux_ratio", "reflux_over_minimum"], "the reflux ratio or the reflux over the minimum"],
  ];
  const out = { needed: rows.length, given: 0, missing: [], extra: [] };
  // purities, design specifications and side draws are the rigorous column's: said first, whatever else is missing
  const m4 = M4.filter(k => has(spec, k));
  if (m4.length) return { needed: rows.length, given: rows.length + m4.length, missing: [], extra: [`${m4.join(", ")}: the shortcut takes the recoveries of its two keys; purities, the other design specifications and side draws are the rigorous column's (mode "rigorous")`] };
  for (const [keys, what] of rows) {
    const g = keys.filter(k => has(spec, k));
    out.given += g.length;
    if (!g.length) out.missing.push(what);
    if (g.length > 1) out.extra.push(`${g.join(" and ")}: give one`);
  }
  return out;
}

/** The note of a column whose vapour holds the dimers of an acid (the chemical theory, src/thermo/vapour.js), or none. */
function dimerNote(csys, where) {
  if (typeof csys.lnKAssociation !== "function") return [];
  const m = /for (.+)$/.exec(csys.info?.vapour ?? "");
  return [`Vapour by the chemical theory${m ? ` for ${m[1]}` : ""}: monomers and dimers in equilibrium ${where}; the vapour's enthalpy holds the enthalpy of dimerization. Cross-dimers between two acids are not modelled.`];
}

/** K-values at the bubble point of x at P: { T, K } (K_i = y_i / x_i; a component absent from x has none). */
function bubbleK(sys, x, P) {
  const r = anyBubbleT(sys, x, P);
  return { T: r.T, K: x.map((v, i) => (v > 0 ? r.y[i] / v : null)) };
}

/**
 * The top of a shortcut column with a partial condenser (decision 2026-12-22-01): the distillate is a vapour of
 * composition y at its dew point at P, and the reflux is the liquid x in equilibrium with it. Returns { T, x, K }
 * (K_i = y_i / x_i). The flash at VF 1 gives the liquid (its first drop), so any method the flowsheet has works, and no
 * bubble point is asked of the vapour's composition: with dissolved light gases it may have none at P.
 */
function dewTop(sys, y, P) {
  const r = sys.flash({ z: y, P, VF: 1 }), drop = r.incipient;
  if (drop?.type !== "liquid" || drop.composition2) {
    throw fail(drop?.composition2 ? "PHASE_SPLIT" : "NO_CONVERGENCE", `Column: the partial condenser's vapour distillate at its dew point (${fmt(r.T)} K, ${fmt(P)} kPa) ${drop?.composition2 ? "condenses to two liquids" : "gave no equilibrium liquid"}, so the reflux is not defined for the shortcut; use the rigorous column${drop?.composition2 ? " (phases \"VLL\")" : ""}.`,
      { T_K: r.T, P_kPa: P });
  }
  const x = drop.composition;
  return { T: r.T, x, K: y.map((v, i) => (v > 0 && x[i] > 0 ? v / x[i] : null)) };
}

/**
 * The refusal of a total condenser whose distillate has no bubble point at P because of dissolved light gases, with
 * the remedy (as totalCondenserCheck words it for the rigorous column). The code and the details of the bubble point's
 * own error are kept; added are the gases (components above their critical temperature at the distillate's dew point)
 * and the state the same distillate has as a vapour. Any other error is returned as it is.
 */
function shortcutTotalCondenser(sys, y, P, e) {
  if (e?.details?.reason !== "bubble_pressure_above_P") return e;
  let top;
  try { top = dewTop(sys, y, P); } catch { return e; }
  const gases = sys.names.map((nm, i) => ({ nm, i, Tc: sys.info?.components?.[i]?.Tc_K ?? sys.eos?.comps?.[i]?.Tc_K ?? null }))
    .filter(g => y[g.i] > 0 && g.Tc != null && g.Tc < top.T);
  if (!gases.length) return e;
  const named = gases.map(g => `${g.nm} (${fmt(100 * y[g.i])} mol % of it, critical temperature ${fmt(g.Tc)} K)`).join(", ");
  return fail(e.code, `Column: a total condenser cannot condense this column's distillate at ${fmt(P)} kPa: it carries non-condensable gases, ${named}. Use a partial condenser (condenser "partial"): the distillate then leaves as a vapour, at its dew point of ${fmt(top.T)} K. Or remove the gases before the column (a flash drum), or raise the column's pressure. The bubble point's own message: ${e.message}`,
    { ...e.details, noncondensable: gases.map(g => sys.ids[g.i]), partial_condenser: { T_K: top.T, y: y.slice() } });
}

/**
 * The shortcut's reference state (shortcut.js, "Dissolved light gases"; decision 2026-12-22-02): the relative
 * volatilities and the feed's liquid fraction q at the bubble point of the feed at P without its non-condensable gases.
 * Returns { T, alpha, q, gases, notJudged }; `gases` lists the components left out of the reference liquid, wholly or in part
 * ({ i, K, kept }, kept the share w_i of its flow that stays in the liquid), and is empty for a feed without any:
 * the reference is then the feed's own bubble point.
 */
function feedReference(sys, feed, P, lk, hk) {
  const Tc = sys.ids.map((id, i) => sys.info?.components?.[i]?.Tc_K ?? sys.eos?.comps?.[i]?.Tc_K ?? null);
  const lighter = sys.ids.map((id, i) => i).filter(i => feed.flows[i] > 0 && i !== lk && i !== hk && Tc[i] != null && Tc[lk] != null && Tc[i] < Tc[lk]);
  let gases = [], notJudged = null;
  if (lighter.length) {
    // each judged by its K-value at infinite dilution, at the bubble point of the feed without every lighter component,
    // so that the judgement does not depend on how much gas there is
    try {
      const { K } = bubbleK(sys, normalized(feed.flows.map((v, i) => (lighter.includes(i) ? v * TRACE : v))), P);
      gases = lighter.map(i => ({ i, K: K[i], kept: shareInReferenceLiquid(K[i]) })).filter(g => g.kept < 1);
    } catch (e) { notJudged = e.message; }                // the feed is then used whole, and a note says so
  }
  const hV = stream(sys, { flow_kmol_h: feed.flows, P_kPa: P, VF: 1 }).H_kW;
  const liquid = feed.flows.slice(), trace = feed.flows.slice(), gas = feed.flows.map(() => 0);
  for (const g of gases) {
    liquid[g.i] *= g.kept; gas[g.i] = feed.flows[g.i] - liquid[g.i];
    trace[g.i] *= Math.max(g.kept, TRACE);
  }
  const at = bubbleK(sys, gases.length ? normalized(trace) : feed.z, P);
  // the feed with its condensable part as saturated liquid; the gases, left out of that liquid, as vapour at its temperature
  const G = sum(gas), F = feed.F_kmol_h;
  const hL = stream(sys, { flow_kmol_h: liquid, P_kPa: P, VF: 0 }).H_kW + (G > 0 ? G * sys.enthalpy("vapour", at.T, P, normalized(gas)) / 3600 : 0);
  const share = G > 0 ? (F - G) / F : 1;
  return { T: at.T, alpha: at.K.map(k => (k == null ? 1 : k / at.K[hk])), q: share * (hV - feed.H_kW) / (hV - hL), gases, notJudged };
}
/** The trace of a gas left in the reference liquid, as a share of its flow, so that it has a K-value (at infinite dilution). */
const TRACE = 1e-12;
const normalized = v => { const s = sum(v); return v.map(u => u / s); };

function solveShortcut(sys, feed, s) {
  const names = sys.names;
  if (Array.isArray(sys.solid) && sys.solid.some(Boolean)) throw fail("NOT_AVAILABLE", "Column: a flowsheet with inert solids cannot be distilled by the shortcut column yet.");
  if (!(feed.F_kmol_h > 0)) throw fail("BAD_INPUT", "Column: the feed has no flow.");
  const F = feed.F_kmol_h, z = feed.z;
  // the pressures (T3-3): the top for the distillate and the condenser, the bottom for the bottoms and the reboiler,
  // the feed's (within the column's range) for q and the relative volatilities; all equal without a pressure drop
  const Pc = shortcutPressures(s, feed.P_kPa), P = Pc.top, Pb = Pc.bottom, Pf = Pc.feed;
  const { lk, hk } = s;
  if (!(z[lk] > 0)) throw fail("BAD_INPUT", `Column: the light key ${names[lk]} is not in the feed.`);
  if (!(z[hk] > 0)) throw fail("BAD_INPUT", `Column: the heavy key ${names[hk]} is not in the feed.`);
  // the reference state for q and the relative volatilities (constant through the column, the method's assumption): the
  // feed's bubble point, without the feed's non-condensable gases (shortcut.js, "Dissolved light gases")
  const ref = feedReference(sys, feed, Pf, lk, hk), { q, alpha } = ref;
  const r = fug({ alpha, z, F, q, lk, hk, recoveryLK: s.recoveryLK, recoveryHK: s.recoveryHK, R: s.R ?? null,
    refluxOverMinimum: s.refluxOverMinimum ?? null, names });
  const fl = boilup({ R: r.R, D: r.D, F, q });
  // the keys' relative volatility at the top and the bottom: a reversal is an azeotrope (or a pinch) between the keys
  // (the top's state is the one the condenser makes: the bubble point of a liquid distillate, the dew point of a vapour)
  const total = s.condenser === "total";
  let top;
  if (total) { try { top = bubbleK(sys, r.x_D, P); } catch (e) { throw shortcutTotalCondenser(sys, r.x_D, P, e); } } else top = dewTop(sys, r.x_D, P);
  const bottom = bubbleK(sys, r.x_B, Pb);
  const aKeys = { top: top.K[lk] / top.K[hk], feed: alpha[lk], bottom: bottom.K[lk] / bottom.K[hk] };
  for (const [where, a] of [["top", aKeys.top], ["bottom", aKeys.bottom]]) {
    if (!(a > 1)) {
      throw fail("BAD_INPUT", `Column: at the ${where} of the column (${where === "top" ? "the distillate" : "the bottoms"} at its ${where === "top" && !total ? "dew" : "bubble"} point, ${fmt(where === "top" ? top.T : bottom.T)} K) ${names[lk]} is no longer more volatile than ${names[hk]} (relative volatility ${fmt(a)}): the keys form an azeotrope or a pinch between the feed and the ${where === "top" ? "distillate" : "bottoms"}, so no column reaches these recoveries. Ask for a lower ${where === "top" ? "recovery of the light key" : "recovery of the heavy key"}, or another pressure or separation (an entrainer).`,
        { relative_volatility: aKeys });
    }
  }
  const warnings = [];
  // the gases left out of the reference state (shortcut.js, "Dissolved light gases"), and how much of the distillate they are
  const gasNames = ref.gases.map(g => `${names[g.i]} (K = ${fmt(g.K)}${g.kept > 0 ? `, ${fmt(100 * g.kept)} % of it kept` : ""})`).join(", ");
  const gasShare = sum(ref.gases.map(g => (1 - g.kept) * r.x_D[g.i]));
  // light components that stay in the reference liquid can still make it colder than the column's top
  const coldFeed = !total && ref.T < top.T
    ? `The temperature where the shortcut takes q and the relative volatilities (${fmt(ref.T)} K) is below that of the column's top (${fmt(top.T)} K), because of light components in the feed that are not volatile enough to be left out of it: no stage of the column is that cold, and the minimum reflux, the stages and the duties can be too low. Check them with the rigorous column.` : null;
  const spread = Math.max(aKeys.top, aKeys.feed, aKeys.bottom) / Math.min(aKeys.top, aKeys.feed, aKeys.bottom) - 1;
  if (spread > VOLATILITY_TOLERANCE) {
    warnings.push({ code: "VOLATILITY_VARIES", message: `The relative volatility of ${names[lk]} to ${names[hk]} changes along the column: ${fmt(aKeys.top)} at the top${total ? "" : " (the vapour distillate at its dew point)"}, ${fmt(aKeys.feed)} at the feed, ${fmt(aKeys.bottom)} at the bottom. The shortcut takes the feed's value as constant, so its stages and minimum reflux are only an estimate here.${coldFeed ? ` ${coldFeed}` : ""}`,
      remedy: "Use the shortcut's numbers as a first estimate; the rigorous column (milestone M2a) gives the stages." });
  }
  if (gasShare > GAS_SHARE_LIMIT) {
    warnings.push({ code: "METHOD_RANGE", message: `Non-condensable gases, ${gasNames}, are ${fmt(100 * gasShare)} mol % of the distillate. With so much gas the top is much colder than the feed stage, and the shortcut's one volatility, taken without the gases, makes the design only a rough estimate.`,
      remedy: "Remove most of the gas before the column (a flash drum), or use the rigorous column." });
  }
  // the products, saturated: the distillate at the top pressure (a total condenser gives a liquid, a partial one a
  // vapour), the bottoms at the bottom pressure
  const distillate = stream(sys, { flow_kmol_h: r.d, P_kPa: P, VF: total ? 0 : 1 });
  const bottoms = stream(sys, { flow_kmol_h: r.b, P_kPa: Pb, VF: 0 });
  // the condenser. Total: the top vapour has the distillate's composition and is condensed whole. Partial: the balance
  // around it, saturated vapour from the stage below (reflux + distillate) in, the reflux (the liquid in equilibrium
  // with the vapour distillate) and the distillate out (shortcut.js, "The duties"; decision 2026-12-22-01)
  let Qc;
  if (total) {
    const condensed = r.R + 1;
    Qc = stream(sys, { flow_kmol_h: r.d.map(v => v * condensed), P_kPa: P, VF: 1 }).H_kW - stream(sys, { flow_kmol_h: r.d.map(v => v * condensed), P_kPa: P, VF: 0 }).H_kW;
  } else {
    const vapourIn = stream(sys, { flow_kmol_h: r.d.map((v, i) => v + fl.L * top.x[i]), P_kPa: P, VF: 1 });
    Qc = vapourIn.H_kW - fl.L * sys.enthalpy("liquid", top.T, P, top.x) / 3600 - distillate.H_kW;
  }
  const Qr = distillate.H_kW + bottoms.H_kW + Qc - feed.H_kW;
  const st = wholeStages(r.N, r.N_below_feed, total);
  const notes = [
    `Shortcut column (Fenske, Underwood, Gilliland in Eduljee's form): constant relative volatility (taken at the feed's bubble point${ref.gases.length ? " without its non-condensable gases" : ""}, ${fmt(ref.T)} K) and constant molar overflow are assumed, and there must be no azeotrope between the keys. Gilliland's correlation is a fit to columns: its number of stages is an estimate.`,
    `${fmt(r.N)} equilibrium stages (the reboiler included${total ? ", the total condenser not" : ", the partial condenser included"}) at a reflux ratio of ${fmt(r.R)} (${fmt(r.R / r.R_min)} times the minimum, ${fmt(r.R_min)}); at total reflux ${fmt(r.N_min)}. Whole stages: ${st.stages} numbered from the top (1 the condenser), the feed on stage ${st.feed_stage}.`,
    ...(total ? [] : [`Partial condenser: the distillate leaves as a vapour at its dew point (${fmt(top.T)} K) and the reflux is the liquid in equilibrium with it; the condenser's duty is the energy balance around the condenser (the saturated vapour of the stage below in, the reflux and the distillate out).`]),
    ...(ref.gases.length ? [`Non-condensable gases in the feed: ${gasNames}. K is each one's at infinite dilution at the bubble point of the feed without the lighter components; above ${GAS_K.kept} a component is left out of the liquid in which q and the relative volatilities are taken, from ${GAS_K.out} on wholly, because in the column it leaves with the vapour. q is still the balance on the whole feed's enthalpy, with these gases as vapour. They keep their volatility in Fenske's and Underwood's equations and leave in the distillate (${fmt(100 * gasShare)} mol % of it).`] : []),
    ...(ref.notJudged ? [`Whether the feed holds non-condensable gases could not be judged (without its lighter components: ${ref.notJudged}), so q and the relative volatilities are those of the whole feed.`] : []),
    ...(coldFeed && !warnings.some(w => w.code === "VOLATILITY_VARIES") ? [coldFeed] : []),
    ...dimerNote(sys, "at the bubble points where the relative volatilities are taken"),
  ];
  if (Pc.drop > 0) notes.push(`Pressure drop ${fmt(Pc.drop)} kPa: the condenser and the distillate at ${fmt(P)} kPa (the top), the reboiler and the bottoms at ${fmt(Pb)} kPa (the bottom); the feed's q and the relative volatilities of Fenske and Underwood at ${fmt(Pf)} kPa (the feed's pressure${Pf !== feed.P_kPa ? `, ${fmt(feed.P_kPa)} kPa, held within the column's range` : ""}), as DWSIM's shortcut column takes them at the feed's conditions. The stages between are not given pressures.`);
  if (Qr < 0) notes.push(`The reboiler's duty is negative (${fmt(Qr)} kW): the feed brings more heat than the column needs; cool the feed.`);
  const x = arr => Object.fromEntries(sys.ids.map((id, i) => [id, arr[i]]));
  const profile = [
    { stage: 1, name: "condenser", T_K: distillate.T_K, P_kPa: P, L_kmol_h: fl.L, V_kmol_h: total ? 0 : r.D, duty_kW: -Qc, x: x(total ? r.x_D : top.x), ...(total ? {} : { y: x(r.x_D) }), alpha_keys: aKeys.top },
    { stage: st.feed_stage, name: "feed", T_K: ref.T, P_kPa: Pf, L_kmol_h: fl.L_below_feed, V_kmol_h: fl.V, duty_kW: 0, x: null, alpha_keys: aKeys.feed },
    { stage: st.stages, name: "reboiler", T_K: bottoms.T_K, P_kPa: Pb, L_kmol_h: r.B, V_kmol_h: fl.V_below_feed, duty_kW: Qr, x: x(r.x_B), alpha_keys: aKeys.bottom },
  ];
  const state = {
    mode: "shortcut", P_kPa: P, P_top_kPa: P, P_bottom_kPa: Pb, dP_kPa: Pc.drop, P_feed_kPa: Pf, condenser: s.condenser, light_key: sys.ids[lk], heavy_key: sys.ids[hk], q,
    ...(ref.gases.length ? { feed_reference: { T_K: ref.T, gases: Object.fromEntries(ref.gases.map(g => [sys.ids[g.i], { K: g.K, kept: g.kept }])), gas_share_of_distillate: gasShare } } : {}),
    alpha: x(alpha), alpha_keys: aKeys, N_min: r.N_min, theta: r.theta, R_min: r.R_min, R: r.R, reflux_over_minimum: r.R / r.R_min,
    gilliland_X: r.gilliland_X, gilliland_Y: r.gilliland_Y, N: r.N, N_below_feed: r.N_below_feed, N_min_stripping: r.N_min_stripping,
    ...st, D_kmol_h: r.D, B_kmol_h: r.B, boilup_ratio: fl.V_below_feed / r.B, condenser_kW: Qc, reboiler_kW: Qr,
    T_distillate_K: distillate.T_K, T_bottoms_K: bottoms.T_K,
  };
  return { outlets: { distillate, bottoms }, duty_kW: Qr - Qc, notes, warnings, profile, state };
}

/**
 * A column's own property method (milestone M2b): a system of the flowsheet's components with the method's model,
 * vapour, parameter sets and preferences, and the flowsheet's user data.
 */
export function methodSystem(sys, m) {
  const eos = ["PR", "SRK"].includes(String(m.model).toUpperCase());
  try {
    return system({ components: sys.ids, model: m.model, ...(eos || m.vapour == null ? {} : { vapour: m.vapour }), ...(m.mixing ? { mixing: m.mixing } : {}), ...(m.sets ? { sets: m.sets } : {}),
      ...(m.prefer ? { prefer: m.prefer } : {}), ...(sys.userData ? { userData: sys.userData } : {}) });
  } catch (e) {
    throw fail(e.code ?? "BAD_INPUT", `Column: its own property method (${m.model}): ${e.message}`);
  }
}
const methodName = m => `${m.model}${m.mixing ? " + gE (MHV1)" : ""}${m.vapour && !["PR", "SRK"].includes(String(m.model).toUpperCase()) ? ` with ${m.vapour === "ideal" ? "an ideal-gas" : `a ${m.vapour}`} vapour` : ""}`;

/**
 * The P-H boundary between two property methods (proposal 0015, Part I, section 3): the stream keeps its component
 * flows, its pressure and its enthalpy flow, and its temperature is found by a P-H flash in the receiving method. A
 * shared enthalpy reference does not make two methods agree at the same T and P (their departure and excess enthalpies
 * differ), so recalculating at the same T would create or lose energy. A state the receiving method cannot represent
 * (no P-H solution, a phase it cannot have) is refused with the reason.
 */
function crossBoundary(to, flows, P, H_kW, what, toName) {
  try {
    return stream(to, { flow_kmol_h: flows, P_kPa: P, H_kW });
  } catch (e) {
    throw fail(e.code ?? "NO_CONVERGENCE", `Column: ${what} cannot cross into ${toName} with its enthalpy kept (${fmt(H_kW)} kW at ${fmt(P)} kPa): ${e.message} The receiving method cannot represent this state; choose another method for the column, or change the stream.`,
      { stream: what });
  }
}

/** The rigorous column (milestones M2a and M2b): the column engine with the flowsheet's method or its own; see the
 *  file header. */

/**
 * A total condenser that cannot condense the column's distillate (docs/decisions/2026-12-09-12-column-noncondensables.md;
 * the maintainer, 2026-12-09: carrying non-condensable gases into a column's condensate is normal, and where a vapour
 * product is needed the user is told to add a vapour distillate, a partial condenser). Called only where the column with
 * a total condenser did not converge: the same column with a partial condenser is solved, and if it converges and its
 * distillate (the vapour the total condenser would have to condense, at the same specifications) has no bubble point at
 * the column's pressure, the refusal names the non-condensable components (above their critical temperatures at the
 * condenser) with the numbers. A liquid that has no bubble point at P cannot leave as a liquid at P at any temperature,
 * so a total-condenser answer would be physically impossible: a refusal (OUT_OF_RANGE), never a warning on an answer.
 * Null where that cannot be shown (the partial column fails too, or its distillate can be condensed): the first error
 * then stands.
 */
function totalCondenserCheck(csys, P, args, first) {
  // (only for a feed that holds a component above its critical temperature at the feed's temperature, a gas that
  // may not condense: supercriticalInFeed; other failed columns keep their error without a second solve)
  let r;
  try {
    const { start, startEarly, startAdjusted, ...rest } = args;
    const { subcooling_K, ...ends } = rest.ends;
    r = solveCascade({ ...rest, ends: { ...ends, condenser: "partial" } });
  } catch (e) {
    if (e?.code && e.code !== "PHASE_SPLIT") return null;
    if (!e?.code) throw e;
    return null;
  }
  const dist = r.products.distillate, Dtot = sum(dist.flows);
  if (!(Dtot > 0)) return null;
  const xD = dist.flows.map(v => v / Dtot), Ttop = dist.T_K;
  // a bubble temperature below the distillate's freezing point (belowFreezing: a component above its ideal solubility
  // there) is no bubble point of a liquid: a spurious root, as a k_ij = a + b/T continued far below its data can make
  // (decision 2026-12-11-02: SRK, 109.7 K for a distillate 72 % toluene, whose melting point is 177.975 K)
  const frozen = T => Number.isFinite(T) && belowFreezing({ fusion: fusionOf(csys) }, xD, T);
  let spurious = null;
  try { const Tb = anyBubbleT(csys, xD, P).T; if (!frozen(Tb)) return null; spurious = Tb; } catch (e) {
    if (e?.code === "PHASE_SPLIT") {
      let Tu = null;
      try { Tu = anyBubbleT(csys, xD, P, { stability: false }).T; } catch { /* the split stands */ }
      if (!frozen(Tu)) throw e;
      spurious = Tu;
    } else if (e?.code !== "NO_CONVERGENCE") throw e;
  }
  let Pb = null;
  try { Pb = anyBubbleP(csys, xD, Ttop).P; } catch { /* not shown */ }
  const Tc = csys.names.map((_, i) => csys.info?.components?.[i]?.Tc_K ?? csys.eos?.comps?.[i]?.Tc_K ?? null);
  const gases = csys.names.map((nm, i) => ({ nm, i, Tc: Tc[i] })).filter(g => xD[g.i] > 0 && g.Tc != null && g.Tc < Ttop);
  const named = gases.length ? gases.map(g => `${g.nm} (${fmt(100 * xD[g.i])} mol % of it, critical temperature ${fmt(g.Tc)} K)`).join(", ") : null;
  const model = `${csys.model ?? "the method"}`;
  return fail("OUT_OF_RANGE", `Column: a total condenser cannot condense this column's distillate at ${fmt(P)} kPa${named ? `: it carries non-condensable gases, ${named}` : ""}. The same column with a partial condenser (all the distillate as vapour) converges: its distillate, ${fmt(Dtot / KMOL_H)} kmol/h at ${fmt(Ttop)} K (${csys.names.map((nm, i) => `${nm} ${fmt(xD[i])}`).join(", ")}), has no bubble point at ${fmt(P)} kPa on ${model}${spurious != null ? ` where it can be liquid (the bubble temperature found, ${fmt(spurious)} K, lies below its freezing point)` : ""}${Pb != null ? `; its bubble pressure at ${fmt(Ttop)} K is ${fmt(Pb)} kPa` : ""}. A liquid of this composition cannot exist at the column's pressure, and with the same specifications a total condenser's liquid distillate would have to carry the same gases, so the column has no answer with a total condenser. Add a vapour distillate stream: a partial condenser (condenser "partial") or a vapour + liquid condenser (condenser "vapour_liquid", a vapour and a liquid distillate)${Pb != null ? `, or raise the column's pressure (this distillate would need about ${fmt(Pb)} kPa to condense at ${fmt(Ttop)} K)` : ", or raise the column's pressure"}, or remove the gases before the column (a flash drum). (The solver's attempts with the total condenser: error.details.total_condenser.)`,
    { reason: "total_condenser_noncondensables", noncondensable: gases.map(g => csys.ids?.[g.i] ?? g.nm), partial_condenser: { distillate_kmol_h: Dtot / KMOL_H, T_K: Ttop, x: xD, bubble_P_kPa_at_T: Pb, ...(spurious != null ? { bubble_T_below_freezing_K: spurious } : {}) },
      total_condenser: { message: first.message, ...(first.details ?? {}) } });
}

/** Whether a column feed holds a component above its critical temperature at that feed's temperature. */
function supercriticalInFeed(csys, feeds) {
  return feeds.some(f => Number.isFinite(f.T_K) && f.flows.some((v, i) => {
    const Tc = csys.info?.components?.[i]?.Tc_K ?? csys.eos?.comps?.[i]?.Tc_K;
    return v > 0 && Tc != null && Tc < f.T_K;
  }));
}

/** A column product at its saturation point (VF 0 or 1), as before; where that search fails (a product holding
 *  non-condensable gases), by its enthalpy flow (byEnthalpy), which lands on the stage's temperature. */
function saturatedOrByEnthalpy(sys, flows, P, VF, product) {
  try { return stream(sys, { flow_kmol_h: flows, P_kPa: P, VF }); } catch (e) {
    if (e?.code !== "NO_CONVERGENCE") throw e;
    try { return byEnthalpy(sys, flows, P, product); } catch { throw e; }
  }
}

/**
 * An absorber's or stripper's product by its enthalpy flow (a P-H flash). Where the P-H flash's search fails on a trial
 * temperature (a three-phase flash that does not converge there; CHEPTA-Lab's column 5 at a reflux of 70,000 kg/h,
 * 2026-11-14), the product is flashed at its stage's temperature instead, and kept only if its enthalpy flow agrees
 * with the column's within 1e-6 relative (else the first error stands).
 */
function byEnthalpy(sys, flows, P, product) {
  const H_kW = product.H_W / 1000;
  try { return stream(sys, { flow_kmol_h: flows, P_kPa: P, H_kW }); } catch (e) {
    if (e?.code !== "NO_CONVERGENCE" || !(product.T_K > 0)) throw e;
    let st;
    try { st = stream(sys, { flow_kmol_h: flows, P_kPa: P, T_K: product.T_K }); } catch { throw e; }
    if (!(Math.abs(st.H_kW - H_kW) <= 1e-6 * Math.max(Math.abs(H_kW), 1))) throw e;
    return st;
  }
}

/**
 * A column feed that holds two liquids (proposal 0024; the maintainer, 2026-11-14). Each feed is flashed at its own T
 * and P in the column's method (the stream's flash: the flash drum's three-phase flash); its second liquid is its
 * smaller liquid. (a) Where it is more than s.feedSecondLiquidLimit (1 mol %) of the column's feed: a warning that
 * recommends a decanter before the column; the column is still calculated. (b) feed_second_liquid "top" or "bottom":
 * the second liquids of the feeds bypass the stages and join the distillate (with a decanter: the decanter's feed) or
 * the bottoms; refused where they are more than the limit. Returns { warnings, notes, bypass: [{ feed, flows, H_kW }],
 * total, state }.
 */
function feedSecondLiquid(csys, colFeeds, s, separator) {
  const out = { warnings: [], notes: [], bypass: [], total: null, state: null };
  const Ftot = sum(colFeeds.map(f => f.F_kmol_h ?? sum(f.flows))), Mtot = sum(colFeeds.map(f => f.mass_kg_h ?? 0));
  const MW = csys.MW ?? null;
  const limit = s.feedSecondLiquidLimit ?? FEED_SECOND_LIQUID_LIMIT, pct = v => `${fmt(v * 100)} %`;
  const found = [];
  colFeeds.forEach((f, k) => {
    const liq = (f.phases ?? []).filter(p => p.type === "liquid" && p.fraction > 0);
    if (liq.length < 2) return;
    const second = liq.reduce((a, b) => (b.fraction < a.fraction ? b : a));
    const F2 = f.F_kmol_h * second.fraction, flows = second.composition.map(v => v * F2);
    const mass = MW ? sum(flows.map((v, i) => v * MW[i])) : null;
    const rich = csys.names[second.composition.indexOf(Math.max(...second.composition))];
    found.push({ feed: k, stage: s.feedStages?.[k], flows, F_kmol_h: F2, mass_kg_h: mass, H_kW: second.h_J_mol * F2 / 3600, rich,
      mol_share: F2 / Ftot, mass_share: mass != null && Mtot > 0 ? mass / Mtot : null });
  });
  if (!found.length) {
    if (s.feedSecondLiquid && s.feedSecondLiquid !== "stages") out.notes.push(`feed_second_liquid "${s.feedSecondLiquid}": no feed holds a second liquid at its own temperature and pressure, so nothing bypasses the stages.`);
    return out;
  }
  const where = q => `${colFeeds.length > 1 ? `feed ${q.feed + 1} (stage ${q.stage})` : `the feed (stage ${q.stage})`}`;
  const shares = q => `${q.rich}-rich, ${pct(q.mol_share)} of the column's feed in mol${q.mass_share != null ? `, ${pct(q.mass_share)} by mass` : ""}`;
  for (const q of found.filter(q => q.mol_share > limit)) {
    out.warnings.push({ code: "FEED_TWO_LIQUIDS", feed: q.feed + 1, mol_share: q.mol_share, ...(q.mass_share != null ? { mass_share: q.mass_share } : {}),
      message: `${where(q).replace(/^t/, "T")} holds two liquids at its own temperature and pressure (the second, ${shares(q)}). A column is normally fed one liquid: put a decanter before the column.${s.phases === "VL" ? " With phases \"VL\" the stages hold one liquid (the one-liquid stage model)." : ""}`,
      remedy: "Separate the two liquids first (a Flash drum as a decanter, or the Decanter), and feed the column the liquid it should distil; or turn on two liquids on the stages (phases \"VLL\")." });
  }
  const mode = s.feedSecondLiquid ?? "stages";
  const total = sum(found.map(q => q.mol_share));
  out.state = { mode, limit_mol_share: limit, feeds: found.map(q => ({ feed: q.feed + 1, stage: q.stage, rich_in: q.rich, F_kmol_h: q.F_kmol_h, mol_share: q.mol_share, ...(q.mass_share != null ? { mass_share: q.mass_share } : {}) })) };
  if (mode === "stages") return out;
  if (total > limit) {
    throw fail("BAD_INPUT", `Column: too much second liquid for a bypass: the feed's second liquid is ${pct(total)} of the column's feed in mol (${found.map(q => `${where(q)}: ${shares(q)}`).join("; ")}), above the ${pct(limit)} that may go around the stages to the ${mode === "top" ? "top" : "bottom"}. Put a decanter before the column, or use feed_second_liquid: "stages" (the whole feed onto its stage). feed_second_liquid "top" and "bottom" are for a small second liquid only.`);
  }
  if (separator) throw fail("NOT_AVAILABLE", `Column: feed_second_liquid "${mode}" is built for a distillation column (a condenser and a reboiler); an absorber or a stripper takes its feeds onto the stages ("stages").`);
  out.bypass = found.map(q => ({ feed: q.feed, flows: q.flows, H_kW: q.H_kW }));
  out.total = { flows: csys.names.map((_, i) => sum(found.map(q => q.flows[i]))), H_kW: sum(found.map(q => q.H_kW)) };
  const toDec = mode === "top" && s.condenser === "decanter";
  out.state.bypassed_kmol_h = sum(found.map(q => q.F_kmol_h));
  out.state.into = mode === "top" ? (toDec ? "decanter" : "distillate") : "bottoms";
  out.notes.push(`The feed's second liquid (${found.map(q => `${where(q)}: ${fmt(q.F_kmol_h)} kmol/h, ${shares(q)}`).join("; ")}) bypasses the stages (feed_second_liquid "${mode}", the user's choice): the stages see the rest of the feed, and the second liquid ${toDec ? "joins the decanter's feed, where it is split with the condensate" : `is mixed into ${mode === "top" ? "the distillate" : "the bottoms"} at the product's pressure (a P-H flash of the mixture)`}. The duties ${toDec ? "include bringing it to the decanter's temperature, not heating or vaporizing it on the stages" : "do not include heating or vaporizing it"}.`);
  return out;
}

function solveRigorous(sys, feeds, s, sideOutlets = 0, restart = null) {
  const nDraws = (s.draws ?? []).length;
  if (nDraws !== sideOutlets) {
    throw fail("BAD_INPUT", nDraws > sideOutlets
      ? `Column: ${nDraws} side draw${nDraws > 1 ? "s" : ""} and ${sideOutlets} stream${sideOutlets === 1 ? "" : "s"} on the side outlet: connect one stream to the outlet "side" for each side draw, in the order of side_draws (end it with a Product block if it leaves the flowsheet).`
      : `Column: ${sideOutlets} stream${sideOutlets > 1 ? "s" : ""} on the side outlet and ${nDraws} side draw${nDraws === 1 ? "" : "s"}: give one entry of side_draws ({ stage, phase, flow_kmol_h }) for each stream, or remove the stream.`);
  }
  const separator = s.configuration === "absorber" || s.configuration === "stripper";
  if (separator && !s.feedStages) {
    // the defaults: one feed on the top stage; two, the first on the top and the second on the bottom
    if (feeds.length > 2) throw fail("BAD_INPUT", `Column: ${feeds.length} feeds; give one feed stage per feed (feed_stage), 1 the top.`);
    s = { ...s, feedStages: feeds.length === 1 ? [1] : [1, s.reboiler === "partial" ? s.N - 1 : s.N] };
  }
  if (feeds.length !== s.feedStages.length) {
    throw fail("BAD_INPUT", `Column: ${feeds.length} feed${feeds.length > 1 ? "s" : ""} and ${s.feedStages.length} feed stage${s.feedStages.length > 1 ? "s" : ""}; give one feed stage per feed (feed_stage: [${feeds.map((_, k) => s.feedStages[k] ?? "?").join(", ")}]).`);
  }
  if (feeds.some(f => !(f.F_kmol_h >= 0))) throw fail("BAD_INPUT", "Column: a feed has no flow.");
  const P = s.P ?? feeds[0].P_kPa;
  // the column's own method, with the P-H boundary at every stream that enters and leaves it
  const own = s.method ? methodSystem(sys, s.method) : null;
  const csys = own ?? sys;
  const boundary = [], colFeeds = feeds.slice();
  if (own) {
    feeds.forEach((f, k) => {
      const name = feeds.length > 1 ? `feed ${k + 1}` : "the feed";
      const c = crossBoundary(own, f.flows, f.P_kPa, f.H_kW, name, `the column's method (${methodName(s.method)})`);
      colFeeds[k] = c;
      boundary.push({ stream: name, into: "column", P_kPa: f.P_kPa, H_kW: f.H_kW, T_before_K: f.T_K, T_after_K: c.T_K, dT_K: c.T_K - f.T_K, VF_before: f.VF, VF_after: c.VF });
    });
  }
  const what = s.configuration === "absorber" ? "the absorber" : "the stripper";
  const methodWarnings = separator ? gasSolubilityCheck(csys, Math.max(...feeds.map(f => f.T_K)), `${what}'s feeds`) : [];
  // proposal 0024, (a) and (b): a feed that holds two liquids (its own flash, in the column's method), and a small second
  // liquid sent around the stages to the top or the bottom
  const fsl = feedSecondLiquid(csys, colFeeds, s, separator);
  methodWarnings.push(...fsl.warnings);
  const engineFeeds = feeds.map((f, k) => {
    const b = fsl.bypass.find(q => q.feed === k);
    return b ? { ...f, flows: f.flows.map((v, i) => Math.max(v - b.flows[i], 0)), H_kW: f.H_kW - b.H_kW } : f;
  });
  const toDecanter = fsl.bypass.length && s.feedSecondLiquid === "top" && s.condenser === "decanter";
  const cascadeArgs = { sys: csys, P_kPa: P, stages: s.N, ends: { condenser: s.condenser, reflux_liquid: s.refluxLiquid, ...(separator ? { reboiler: s.reboiler } : {}),
      ...(s.condenserSpec ? { condenser_spec: { kind: s.condenserSpec.kind, value: s.condenserSpec.value } } : {}), ...(s.subcooling ? { subcooling_K: s.subcooling } : {}) }, phases: s.phases,
    ...(s.pumparounds?.length ? { pumparounds: s.pumparounds } : {}),
    feeds: engineFeeds.map((f, k) => ({ stage: s.feedStages[k], flows: f.flows.map(v => v * KMOL_H), H_W: f.H_kW * 1000,
      // an absorber's start takes each feed's liquid fraction and temperature
      ...(separator ? { q: 1 - (Number.isFinite(f.VF) ? f.VF : 0), T_K: f.T_K } : {}) })),
    ...(s.duties?.length ? { duties: s.duties } : {}), ...(nDraws ? { draws: s.draws } : {}),
    specs: [...s.specs.map(({ kind, value }) => ({ kind, value })), ...(s.design ?? []).map(d => d.engine)], maxIterations: s.maxIterations,
    // the block's last answer in a flowsheet (proposal 0027, (a)): its profile as the start, Newton from it stopped early,
    // and the free variables of its specifications as the search's start; the cold path of a first solve otherwise
    ...(restart?.stages?.length === s.N ? { start: restart, startEarly: true, ...(restart.adjusted ? { startAdjusted: restart.adjusted } : {}) } : {}),
    ...(s.twoLiquidStage ? { twoLiquidStage: s.twoLiquidStage } : {}),
    // a bypassed second liquid for the top of a column with a decanter: the decanter's feed (split there)
    ...(toDecanter ? { condenserFeed: { flows: fsl.total.flows.map(v => v * KMOL_H), H_W: fsl.total.H_kW * 1000 } } : {}) };
  let r;
  try { r = solveCascade(cascadeArgs); } catch (e) {
    if (e?.code === "NO_CONVERGENCE" && s.condenser === "total" && supercriticalInFeed(csys, colFeeds)) throw totalCondenserCheck(csys, P, cascadeArgs, e) ?? e;
    throw e;
  }
  if (separator) gasSolubilityCheck(csys, Math.max(...r.stages.map(st => st.T_K)), `${what}'s stages`);   // warnings given once, above
  const vl = s.condenser === "vapour_liquid";
  const total = s.condenser === "total" || s.condenser === "decanter" || vl, N = s.N;   // (vl: the port "distillate" is its liquid)
  const kmol = v => v / KMOL_H;
  const d = r.products.distillate.flows.map(kmol), b = r.products.bottoms.flows.map(kmol);
  let distillate, bottoms, vapourDistillate = null;
  const dv = vl ? r.products.vapour_distillate.flows.map(kmol) : null;
  // the side draws leave as the stage's liquid at its bubble point, or its vapour at its dew point
  const side = r.products.draws.map((q, k) => {
    const flows = q.flows.map(kmol), name = `side draw ${k + 1}`;
    if (!own) return stream(sys, { flow_kmol_h: flows, P_kPa: P, VF: q.phase === "liquid" ? 0 : 1 });
    const st = crossBoundary(sys, flows, P, q.H_W / 1000, name, `the flowsheet's method (${sys.model})`);
    boundary.push({ stream: name, into: "flowsheet", P_kPa: P, H_kW: st.H_kW, T_before_K: q.T_K, T_after_K: st.T_K, dT_K: st.T_K - q.T_K, VF_after: st.VF });
    return st;
  });
  if (own) {
    // the products leave with the column's enthalpies; in the flowsheet's method their temperatures follow by P-H
    const flowsheetName = `the flowsheet's method (${sys.model})`;
    distillate = crossBoundary(sys, d, P, r.products.distillate.H_W / 1000, "the distillate", flowsheetName);
    bottoms = crossBoundary(sys, b, P, r.products.bottoms.H_W / 1000, "the bottoms", flowsheetName);
    if (vl) vapourDistillate = crossBoundary(sys, dv, P, r.products.vapour_distillate.H_W / 1000, "the vapour distillate", flowsheetName);
    for (const [name, st, T] of [["the distillate", distillate, r.products.distillate.T_K], ...(vl ? [["the vapour distillate", vapourDistillate, r.products.vapour_distillate.T_K]] : []), ["the bottoms", bottoms, r.products.bottoms.T_K]]) {
      boundary.push({ stream: name, into: "flowsheet", P_kPa: P, H_kW: st.H_kW, T_before_K: T, T_after_K: st.T_K, dT_K: st.T_K - T, VF_after: st.VF });
    }
  } else {
    if (separator) {
      // an absorber's or stripper's products by their enthalpy flows (a P-H flash lands on the stage's temperature):
      // the top gas may have no bubble point at all (a gas of nitrogen and carbon dioxide), so not by VF
      distillate = byEnthalpy(sys, d, P, r.products.distillate);
      bottoms = byEnthalpy(sys, b, P, r.products.bottoms);
    } else {
      // the vapour + liquid condenser's two distillates by their enthalpy flows (a P-H flash lands on the condenser's
      // temperature, as for an absorber's products): its vapour of light gases may have no dew point to search for
      // (a subcooled total condenser's distillate: at its temperature, below the bubble point; proposal 0029)
      // A partial condenser's vapour distillate that holds non-condensable gases may have no saturation point the
      // search by VF finds (a vapour fraction search that brackets with a bubble point the vapour has not): then by its
      // enthalpy flow too, as the vapour + liquid condenser's (docs/decisions/2026-12-09-12-column-noncondensables.md)
      distillate = vl ? byEnthalpy(sys, d, P, r.products.distillate) : s.subcooling ? stream(sys, { flow_kmol_h: d, P_kPa: P, T_K: r.products.distillate.T_K })
        : saturatedOrByEnthalpy(sys, d, P, total ? 0 : 1, r.products.distillate);
      bottoms = saturatedOrByEnthalpy(sys, b, P, 0, r.products.bottoms);
      if (vl) vapourDistillate = byEnthalpy(sys, dv, P, r.products.vapour_distillate);
    }
  }
  // the bypassed second liquid joins its product (mixed at the product's pressure: a P-H flash of the mixture)
  if (fsl.bypass.length && !toDecanter) {
    const into = s.feedSecondLiquid === "top" ? distillate : bottoms, name = s.feedSecondLiquid === "top" ? "the distillate" : "the bottoms";
    let mixed;
    try {
      mixed = stream(sys, { flow_kmol_h: into.flows.map((v, i) => v + fsl.total.flows[i]), P_kPa: P, H_kW: into.H_kW + fsl.total.H_kW });
    } catch (e) {
      throw fail(e.code ?? "NO_CONVERGENCE", `Column: the bypassed second liquid could not be mixed into ${name} (a P-H flash of the mixture at ${fmt(P)} kPa): ${e.message}`);
    }
    if (s.feedSecondLiquid === "top") distillate = mixed; else bottoms = mixed;
  }
  const Qc = r.duties.condenser_W / 1000, Qr = r.duties.reboiler_W / 1000;
  const byId = arr => Object.fromEntries(sys.ids.map((id, i) => [id, arr[i]]));
  const Dl = kmol(sum(r.products.distillate.flows)), Dv = vl ? kmol(sum(r.products.vapour_distillate.flows)) : 0;
  const D = Dl + Dv, B = kmol(sum(r.products.bottoms.flows));
  const liquid = q => (q ? { x: byId(q.x), L_kmol_h: kmol(q.flow), ...(q.rho != null ? { rho_kg_m3: q.rho } : {}) } : null);
  const profile = r.stages.map(st => ({ stage: st.stage, name: st.name, T_K: st.T_K, P_kPa: st.P_kPa, L_kmol_h: kmol(st.L_mol_s),
    V_kmol_h: kmol(st.V_mol_s), duty_kW: st.duty_W / 1000, x: byId(st.x), y: st.y ? byId(st.y) : null,
    ...(st.U_mol_s ? { side_liquid_kmol_h: kmol(st.U_mol_s) } : {}), ...(st.W_mol_s ? { side_vapour_kmol_h: kmol(st.W_mol_s) } : {}),
    ...(s.phases === "VLL" ? { liquids: st.liquids ? { light: liquid(st.liquids.light), heavy: liquid(st.liquids.heavy), named_by: st.liquids.named, ...(st.liquids.reflux ? { reflux: st.liquids.reflux } : {}) } : null } : {}) }));
  // the design specifications as given (kmol/h, kg/h), with the value reached; the variables found for them
  const designRows = (r.specifications ?? []).map((q, k) => { const d = s.design[k]; return { ...d.shown, asked: q.asked * d.scale, achieved: q.achieved * d.scale, error: q.error * d.scale, unit: d.unit, scaled_residual: q.scaled_residual, met: q.met,
    label: q.label }; });
  const adjusted = Object.fromEntries((r.adjusted ?? []).map(a => (a.variable === "distillate_rate" ? ["distillate_kmol_h", kmol(a.value)] : a.variable === "draw_rate" ? [`side_draw_${a.draw}_kmol_h`, kmol(a.value)] : [a.variable, a.value])));
  const m4State = { ...(nDraws ? { side_draws: r.products.draws.map(q => ({ stage: q.stage, phase: q.phase, flow_kmol_h: kmol(q.rate), ...(q.share != null ? { share: q.share } : {}), T_K: q.T_K })) } : {}),
    ...(r.specifications ? { design_specifications: designRows, adjusted } : {}),
    // proposal 0029: the pumparounds (each returned liquid's temperature and duty) and a total condenser's subcooling
    ...(r.pumparounds ? { pumparounds: r.pumparounds.map(q => ({ from_stage: q.from, to_stage: q.to, flow_kmol_h: kmol(q.rate), T_drawn_K: q.T_from_K, return_T_K: q.return_T_K, duty_kW: q.duty_W / 1000 })) } : {}),
    ...(s.subcooling ? { subcooling_K: s.subcooling, distillate_T_K: r.products.distillate.T_K, bubble_T_K: r.stages[0].T_K } : {}) };
  const R = r.stages[0].L_mol_s / sum(r.products.distillate.flows), boil = r.stages[N - 1].V_mol_s / sum(r.products.bottoms.flows);
  // (the stage duties, and the pumparounds' coolers: proposal 0029)
  const Qstages = sum((s.duties ?? []).map(d => d.Q_W)) / 1000 + sum((r.pumparounds ?? []).map(q => q.duty_W)) / 1000;
  const condenserWord = s.condenser === "decanter" ? `decanter (the ${s.refluxLiquid} liquid refluxed, the other the distillate)` : `${s.condenser} condenser`;
  const twoLiquidStages = r.stages.filter(st => st.liquids).map(st => st.stage);
  const notes = [
    separator ? `Rigorous ${s.configuration}: ${N} equilibrium stages numbered from the top, ${s.reboiler === "partial" ? `${N} the reboiler, ` : ""}no condenser; feed${s.feedStages.length > 1 ? "s" : ""} on stage${s.feedStages.length > 1 ? "s" : ""} ${s.feedStages.join(", ")}, at ${fmt(P)} kPa without pressure drop; ${(s.duties ?? []).length ? `heat added on stage${s.duties.length > 1 ? "s" : ""} ${s.duties.map(d => `${d.stage} (${fmt(d.Q_W / 1000)} kW)`).join(", ")}, the other stages adiabatic` : s.reboiler === "partial" ? "the stages above the reboiler adiabatic" : "every stage adiabatic"}. The gas leaving the top leaves by the outlet "gas out" (port id "distillate"), the liquid leaving the bottom by "liquid out" (port id "bottoms"). The MESH equations of every stage were solved together by Newton's method (Naphtali-Sandholm), started by the ${r.solver.start}, in ${r.iterations} iterations; every group of residuals is within its tolerance (state.residuals). Converged is not validated against data: the result is as good as the method and its parameters.` :
    `Rigorous column: ${N} stages (1 the ${condenserWord}, ${N} the reboiler), feed${s.feedStages.length > 1 ? "s" : ""} on stage${s.feedStages.length > 1 ? "s" : ""} ${s.feedStages.join(", ")}, at ${fmt(P)} kPa without pressure drop. The MESH equations of every stage were solved together by Newton's method (Naphtali-Sandholm), started by the ${r.solver.start}, in ${r.iterations} iterations; every group of residuals is within its tolerance (state.residuals). Converged is not validated against data: the result is as good as the method and its parameters.`,
    ...(s.phases === "VLL" ? [twoLiquidStages.length
      ? `Two liquids on stage${twoLiquidStages.length > 1 ? "s" : ""} ${twoLiquidStages.join(", ")} (looked for on every stage: the tangent-plane test of each stage's liquid, then the liquid-liquid split at its temperature); both liquids of a stage leave it together${s.condenser === "decanter" ? ", except in the decanter, where they are separated" : ""}. They are named light and heavy by density.`
      : "Two liquids were looked for on every stage (phases VLL); every stage holds one liquid."] : []),
    ...(nDraws ? [`Side draw${nDraws > 1 ? "s" : ""}: ${r.products.draws.map((q, k) => `${k + 1}: ${fmt(kmol(q.rate))} kmol/h of the ${q.phase} of stage ${q.stage} (${fmt(q.T_K)} K)`).join("; ")}. A side draw has the composition of its stage's ${nDraws > 1 ? "liquid or vapour" : r.products.draws[0].phase}${s.phases === "VLL" ? " (both liquids of a stage with two, in their proportion)" : ""}; the liquid and vapour flows of the profile are those that go on to the next stage.`] : []),
    ...(r.specifications ? [`Design specifications: ${designRows.map(q => `${q.label}: asked ${fmt6(q.asked)}, reached ${fmt6(q.achieved)} ${q.unit}`).join("; ")}. ${Object.keys(adjusted).length ? `Found for them: ${Object.entries(adjusted).map(([k, v]) => `${k} ${fmt6(v)}`).join(", ")}, by an outer loop around the stage solver (${r.solver.specifications.column_solves} columns solved)` : `Solved as ${r.solver.specifications.method}`}; each specification is met within a scaled tolerance of ${r.solver.specifications.tolerance} (state.design_specifications).`] : []),
    ...(vl ? [`The vapour + liquid condenser (proposal 0026) at ${fmt(r.stages[0].T_K)} K, fixed by ${s.condenserSpec.key} = ${fmt6(s.condenserSpec.given)}: stage 1 is an equilibrium stage whose vapour leaves as the vapour distillate (outlet "vapour_distillate", ${fmt6(Dv)} kmol/h) and whose liquid is split, with one composition, into the reflux and the liquid distillate (outlet "distillate", ${fmt6(Dl)} kmol/h). The reflux ratio is the reflux over the liquid distillate, ${fmt6(R)} (over the whole distillate ${fmt6(r.stages[0].L_mol_s / KMOL_H / D)}); distillate_kmol_h is the whole distillate, liquid and vapour.`] : []),
    ...dimerNote(csys, "on every stage (the stage's apparent mole fractions count a dimer as two molecules)"),
    ...fsl.notes,
    ...(r.solver.two_liquid_stage ? [`The stages' two liquids by the smooth two-liquid stage (two_liquid_stage "smooth"; proposal 0024): a smoothed complementarity between the second liquid's fraction and the tangent-plane distance on every stage, solved with the smoothing parameter lowered in steps to ${r.solver.two_liquid_stage.eps} (${r.solver.two_liquid_stage.steps.map(q => `${q.eps}: ${q.iterations} iterations`).join(", ")}); checked after convergence: ${r.solver.two_liquid_stage.check?.stages_two_liquids ?? 0} stages with two liquids, ${r.solver.two_liquid_stage.check?.stages_one_liquid ?? 0} with one, each of them stable as one liquid (tangent-plane test).`] : []),
    ...(own ? [`The column uses its own property method, ${methodName(s.method)}, while the flowsheet uses ${sys.info?.method ?? sys.model}. At each stream that enters or leaves the column the component flows, the pressure and the enthalpy flow are kept and the temperature is found by a P-H flash in the receiving method (state.boundary): ${boundary.map(q => `${q.stream} ${q.dT_K >= 0 ? "+" : ""}${fmt(q.dT_K)} K`).join(", ")}.`] : []),
    ...r.notes,
  ];
  if (!own && (Math.abs(distillate.T_K - r.stages[0].T_K) > 0.01 || Math.abs(bottoms.T_K - r.stages[N - 1].T_K) > 0.01)) {
    notes.push(`The products' temperatures from the flash (${fmt(distillate.T_K)} and ${fmt(bottoms.T_K)} K) differ from the stages' (${fmt(r.stages[0].T_K)} and ${fmt(r.stages[N - 1].T_K)} K).`);
  }
  const state = separator ? {
    mode: "rigorous", configuration: s.configuration, P_kPa: P, condenser: "none", reboiler: s.reboiler, phases: s.phases, stages: N, feed_stages: s.feedStages,
    specifications: Object.fromEntries(s.specs.map(x => [x.key, x.key.endsWith("_kmol_h") ? kmol(x.value) : x.key.endsWith("_kW") ? x.value / 1000 : x.value])),
    stage_duties_kW: (s.duties ?? []).map(q => ({ stage: q.stage, duty_kW: q.Q_W / 1000 })),
    ...m4State,
    top_gas_kmol_h: D, bottom_liquid_kmol_h: B, ...(s.reboiler === "partial" ? { boilup_ratio: boil, reboiler_kW: Qr } : {}),
    T_top_K: r.stages[0].T_K, T_bottom_K: r.stages[N - 1].T_K,
    ...(fsl.state ? { feed_second_liquid: fsl.state } : {}),
    ...(own ? { method: { ...s.method }, boundary } : {}),
    converged: r.converged, iterations: r.iterations, residuals: r.residuals, tolerances: r.tolerances, solver: r.solver,
  } : {
    mode: "rigorous", P_kPa: P, condenser: s.condenser, phases: s.phases, ...(s.condenser === "decanter" ? { reflux_liquid: s.refluxLiquid } : {}),
    stages: N, feed_stages: s.feedStages,
    specifications: Object.fromEntries(s.specs.map(x => [x.key, x.key.endsWith("_kmol_h") ? kmol(x.value) : x.key.endsWith("_kW") ? x.value / 1000 : x.value])),
    ...m4State,
    reflux_ratio: R, boilup_ratio: boil, D_kmol_h: D, B_kmol_h: B, condenser_kW: Qc, reboiler_kW: Qr,
    ...(vl ? { condenser_T_K: r.stages[0].T_K, D_liquid_kmol_h: Dl, D_vapour_kmol_h: Dv, vapour_share: Dv / D,
      reflux_over_distillate: r.stages[0].L_mol_s / KMOL_H / D, condenser_specification: { [s.condenserSpec.key]: s.condenserSpec.given } } : {}),
    T_distillate_K: r.stages[0].T_K, T_bottoms_K: r.stages[N - 1].T_K,
    ...(s.phases === "VLL" ? { two_liquid_stages: twoLiquidStages } : {}),
    ...(fsl.state ? { feed_second_liquid: fsl.state } : {}),
    ...(own ? { method: { ...s.method }, boundary } : {}),
    converged: r.converged, iterations: r.iterations, residuals: r.residuals, tolerances: r.tolerances, solver: r.solver,
  };
  const warnings = [...methodWarnings, ...r.warnings];
  let sizing;
  if (s.sizing) {
    sizing = columnHydraulics(csys, profile, s.sizing);   // the column's densities, in its own method when it has one
    warnings.push(...sizing.warnings);   // its notes stay in sizing.notes
  }
  // a column with its own method: the records of that method used outside their range at its stages (the flowsheet adds
  // those of its own method at the outlets; src/flowsheet/flowsheet.js, blockExtrapolations)
  const ownTemps = [...profile.map(p => p.T_K), ...boundary.filter(q => q.into === "column").map(q => q.T_after_K)].filter(Number.isFinite);
  const extrapolations = own && typeof own.extrapolations === "function" ? ownTemps.flatMap(T => own.extrapolations(T)) : null;
  // what the next calculation of this block in the same flowsheet run starts from (proposal 0027, (a)); not part of the
  // answer (not enumerable: it does not appear in results)
  const restartOut = { stages: r.stages.map(st => ({ l: st.l, v: st.v, T_K: st.T_K, L_mol_s: st.L_mol_s, ...(st.U_mol_s != null ? { U_mol_s: st.U_mol_s } : {}) })), ...(r.adjusted ? { adjusted: r.adjusted } : {}) };
  return withRestart(restartOut, { outlets: { distillate, ...(vl ? { vapour_distillate: vapourDistillate } : {}), bottoms, ...(nDraws ? { side } : {}) }, duty_kW: Qr - Qc + Qstages, notes, warnings, profile, state, ...(sizing ? { sizing } : {}),
    ...(extrapolations?.length ? { extrapolations } : {}),
    ...(own ? { method: { ...s.method, flowsheet_model: sys.info?.method ?? sys.model, boundary: "P-H: component flows, pressure and enthalpy flow kept; the temperature found by a P-H flash in the receiving method" } } : {}) });
}
/** r with its restart as a property that is not enumerable (kept out of results and copies). */
const withRestart = (restart, r) => Object.defineProperty(r, "restart", { value: restart, enumerable: false });
const sum = v => v.reduce((a, c) => a + c, 0);
const fmt6 = v => +Number(v).toPrecision(6);

registerUnit({
  type: "column", label: "Column", duty: true,
  inlets: [{ port: "in", label: "feed", min: 1, max: Infinity }],
  // the side draws of the rigorous column (milestone M4): one stream each on the port "side", in the order of side_draws
  outlets: [{ port: "distillate" }, { port: "bottoms" }, { port: "side", label: "side draw", min: 0, max: Infinity, optional: true },
    // the vapour + liquid condenser's vapour (proposal 0026): required with condenser "vapour_liquid", refused with the others
    { port: "vapour_distillate", label: "vapour distillate", min: 0, max: 1, optional: true }],
  outletProblem(spec, connected) {
    const vl = spec?.condenser === "vapour_liquid", n = connected.vapour_distillate ?? 0;
    if (vl && !n) return "the vapour + liquid condenser has a vapour distillate: connect a stream to its outlet \"vapour_distillate\" (end it with a Product block if it leaves the flowsheet).";
    if (!vl && n) return "a stream is connected to the outlet \"vapour_distillate\", which only the vapour + liquid condenser has (condenser: \"vapour_liquid\"); remove the stream or choose that condenser.";
    return null;
  },
  modes: COLUMN_MODES,
  specKeys: SPEC_KEYS,
  checkSpec,
  dof,
  solve({ sys, inlets, spec, outletCount, restart }) {
    if (spec.sideDraws) throw fail("NOT_AVAILABLE", `Column: side draws are built for distillation (a condenser and a reboiler); ${spec.configuration === "absorber" ? "an absorber" : "a stripper"} with a side draw is not built.`);
    if (spec.twoLiquids) throw fail("NOT_AVAILABLE", `Column: ${spec.configuration === "absorber" ? "an absorber" : "a stripper"} holds a vapour and one or two liquids (phases "VL" or "VLL"); two liquids without a vapour (phases "${spec.twoLiquids}") are an extraction: use the Extraction block (type "extraction").`);
    if (spec.extraction) throw fail("BAD_INPUT", "Column: two liquids without a vapour (phases \"LL\") are an extraction: use the Extraction block (type \"extraction\", under the Separator button; capability solve_extraction). The Column block solves \"VL\" and \"VLL\".");
    if (spec.mode === "rigorous") return solveRigorous(sys, inlets.in, spec, outletCount ?? 0, restart ?? null);
    if (outletCount) throw fail("BAD_INPUT", "Column: a stream is connected to the side outlet, but side draws are the rigorous column's (mode: \"rigorous\", side_draws); the shortcut has a distillate and a bottoms only.");
    if (inlets.in.length > 1) throw fail("BAD_INPUT", "Column: the shortcut column takes one feed; mix the feeds first, or use the rigorous mode, which takes several.");
    const r = solveShortcut(sys, inlets.in[0], spec);
    if (spec.sizingIgnored) r.notes.push("The column's sizing (diameter, flooding, weeping) needs every stage's flows: it is done in the rigorous mode, not by the shortcut.");
    return r;
  },
});
