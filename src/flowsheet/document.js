/**
 * The flowsheet document (proposal 0006, step 4; roadmap A7): the setup (components and
 * method) and the drawing (blocks with positions, streams), as kept in project files of
 * format 2 (src/ui/project.js) and as an AI assistant writes it:
 *
 *   {
 *     "components": ["ethanol", "water"],
 *     "thermo": { "model": "NRTL", "vapour": "ideal", "sets": { "ethanol+water": "chemsep" } },
 *     "blocks": [ { "id": "F1", "type": "feed", "x": 40, "y": 120, "spec": { ... } }, ... ],
 *     "streams": [ { "id": "S1", "from": "F1.out", "to": "M1.in" }, ... ],
 *     "energyStreams": [ { "id": "Q1", "to": "E1", "duty_kW": 500 }, { "id": "Q2", "from": "E2", "to": "E3" } ],   // optional
 *     "reactions": [ { "id": "R1", "stoichiometry": { "carbon-dioxide": -1, ... }, "phase": "vapour" } ],   // optional
 *     "designSpecs": [ { "id": "DS1", "vary": { "block": "F2", "key": "flow_kmol_h", "component": "water", "min": 0, "max": 500 },
 *                        "target": { "stream": "S7", "quantity": "flow_kmol_h", "value": 100 } } ],   // optional (proposal 0022)
 *     "solver": { "maxIterations": 50, "tolerance": 1e-8 },
 *     "heatIntegration": { "dTmin_K": 15, "exclude": ["E2"], "include": ["R1"] }   // optional, for the heat targets only (./heat-settings.js)
 *   }
 *
 * The reactions (proposal 0010) are written once for the flowsheet, as src/reactions/reaction.js describes them, and
 * the reactor blocks refer to them by id.
 *
 * Positions (x, y) are for the drawing only. A block with a duty may name its energy stream
 * ("energy": "Q1"; default "Q-" and the block id). Units: K, kPa, kmol/h, kW.
 */
import { fail } from "../util/errors.js";
import { withRangePolicy } from "../util/ranges.js";
import { setsInput } from "../thermo/library.js";
import { system } from "../system.js";
import { findComponent } from "../thermo/components.js";
import { isIonMethod } from "../thermo/method-scope.js";
import { checkUserData } from "../thermo/user-data.js";
import { solveFlowsheet, flowsheetStatus } from "./flowsheet.js";
import { checkReactions } from "../reactions/reaction.js";
import { isSpecies } from "../thermo/electrolyte/ions.js";
import { designSpecsShape } from "./design-specs.js";
import { checkHeatSettings } from "./heat-settings.js";

const MODELS = ["NRTL", "UNIQUAC", "WILSON", "MOD-UNIFAC-2", "ideal", "PR", "SRK", "PITZER", "ENRTL"];
const BLOCK_KEYS = ["id", "type", "x", "y", "spec", "energy", "label"];
// a flowsheet's property method: an unknown key is refused (proposal 0015, W8, the authoring contract)
// missingPairs: what a pair with no stored set becomes ("estimate", "ideal", "refuse"; decision 2026-11-13-05, accepted in
// a flowsheet by decision 2026-11-14-06, CHEPTA-Lab EA-11)
const THERMO_KEYS = ["model", "vapour", "sets", "prefer", "solids", "mixing", "missingPairs"];
const MISSING_PAIRS = ["estimate", "ideal", "refuse"];
/** The mixing rules of an equation of state besides the classical one with k_ij (proposal 0018): "PR + gE (MHV1)", "SRK + gE (MHV1)". */
export const MIXING_RULES = ["MHV1"];
const STREAM_KEYS = ["id", "from", "to", "tear", "guess", "label"];
const ENERGY_KEYS = ["id", "from", "to", "duty_kW", "tear", "guess", "label", "x", "y"];

/** An empty flowsheet: no components, NRTL, no blocks. */
export const emptyFlowsheet = () => ({ components: [], thermo: { model: "NRTL", vapour: "ideal" }, blocks: [], streams: [] });

/**
 * Check a flowsheet document's shape and return a clean copy: component names as ids, a known
 * model, blocks and streams as lists of objects with known keys. Throws BAD_INPUT naming the
 * problem. (The connections and the specifications are checked by flowsheetStatus.)
 */
export function normalizeFlowsheet(doc, userData = null) {
  if (doc == null) return emptyFlowsheet();
  if (typeof doc !== "object" || Array.isArray(doc)) throw fail("BAD_INPUT", "flowsheet must be an object with components, thermo, blocks and streams.");
  const known = ["components", "thermo", "blocks", "streams", "energyStreams", "reactions", "designSpecs", "solver", "heatIntegration"];
  for (const k of Object.keys(doc)) if (!known.includes(k)) throw fail("BAD_INPUT", `flowsheet: unknown key "${k}". Known: ${known.join(", ")}.`);
  const components = (doc.components ?? []).map(c => {
    try { return findComponent(c, userData); } catch (e) { throw fail("BAD_INPUT", `flowsheet.components: ${e.message}`); }
  });
  const dup = components.find((c, i) => components.indexOf(c) !== i);
  if (dup) throw fail("BAD_INPUT", `flowsheet.components: ${dup} is listed twice.`);
  const t = doc.thermo ?? {};
  if (typeof t !== "object" || Array.isArray(t)) throw fail("BAD_INPUT", "flowsheet.thermo must be an object such as { model: \"NRTL\", vapour: \"ideal\" }.");
  const badT = Object.keys(t).filter(k => !THERMO_KEYS.includes(k));
  if (badT.length) {
    const hint = badT.includes("method") ? ` The property method is "model" (one of ${MODELS.join(", ")}), with "vapour" for an activity model's vapour.` : "";
    throw fail("BAD_INPUT", `flowsheet.thermo: unknown key${badT.length > 1 ? "s" : ""} ${badT.map(k => `"${k}"`).join(", ")}. Known: ${THERMO_KEYS.join(", ")}.${hint}`,
      { where: badT.map(k => ({ field: `flowsheet.thermo.${k}` })) });
  }
  const model = MODELS.find(m => m.toLowerCase() === String(t.model ?? "NRTL").toLowerCase());
  if (!model) throw fail("BAD_INPUT", `flowsheet.thermo.model "${t.model}" is not one of ${MODELS.join(", ")}.`);
  const vapour = t.vapour == null ? "ideal" : ["ideal", "PR", "SRK"].find(v => v.toLowerCase() === String(t.vapour).toLowerCase());
  if (!vapour) throw fail("BAD_INPUT", `flowsheet.thermo.vapour "${t.vapour}" is not one of ideal, PR, SRK.`);
  if (t.solids != null && !(Array.isArray(t.solids) && t.solids.every(s => typeof s === "string"))) throw fail("BAD_INPUT", "flowsheet.thermo.solids must be a list of components that may form a solid, e.g. [\"terephthalic-acid\"].");
  let mixing;
  if (t.mixing != null) {
    mixing = MIXING_RULES.find(r => r.toLowerCase() === String(t.mixing).toLowerCase());
    if (!mixing) throw fail("BAD_INPUT", `flowsheet.thermo.mixing "${t.mixing}" is not a mixing rule of CHEPTA. Use "MHV1" (PR or SRK + gE (MHV1)), or leave it out for the classical rule with k_ij.`, { where: [{ field: "flowsheet.thermo.mixing" }] });
    if (model !== "PR" && model !== "SRK") throw fail("BAD_INPUT", `flowsheet.thermo.mixing "${mixing}" goes with model "PR" or "SRK" (PR + gE (MHV1), SRK + gE (MHV1)); model "${model}" has none.`, { where: [{ field: "flowsheet.thermo.mixing" }] });
  }
  const tsets = setsInput(t.sets, "flowsheet.thermo.sets");
  if (t.missingPairs != null && !MISSING_PAIRS.includes(t.missingPairs)) {
    throw fail("BAD_INPUT", `flowsheet.thermo.missingPairs ${JSON.stringify(t.missingPairs)} is not one of ${MISSING_PAIRS.map(m => `"${m}"`).join(", ")}: "estimate" fits a pair with no stored set to Modified UNIFAC 2.0 (with a warning), "ideal" takes it as ideal, "refuse" stops with the pair named.`,
      { where: [{ field: "flowsheet.thermo.missingPairs" }] });
  }
  const thermo = { model, vapour, ...(mixing ? { mixing } : {}), ...(tsets ? { sets: { ...tsets } } : {}), ...(t.prefer ? { prefer: t.prefer } : {}), ...(t.solids?.length || (t.solids && isIonMethod(model)) ? { solids: t.solids.slice() } : {}),
    ...(t.missingPairs != null ? { missingPairs: t.missingPairs } : {}) };
  const objList = (list, keys, what) => {
    if (list == null) return [];
    if (!Array.isArray(list)) throw fail("BAD_INPUT", `flowsheet.${what} must be a list.`);
    return list.map((o, i) => {
      if (!o || typeof o !== "object" || Array.isArray(o)) throw fail("BAD_INPUT", `flowsheet.${what}[${i}] must be an object.`);
      const bad = Object.keys(o).filter(k => !keys.includes(k));
      if (bad.length) throw fail("BAD_INPUT", `flowsheet.${what}[${i}]${o.id ? ` (${o.id})` : ""}: unknown key${bad.length > 1 ? "s" : ""} ${bad.map(k => `"${k}"`).join(", ")}. Known: ${keys.join(", ")}.`);
      return JSON.parse(JSON.stringify(o));
    });
  };
  const out = { components, thermo, blocks: objList(doc.blocks, BLOCK_KEYS, "blocks"), streams: objList(doc.streams, STREAM_KEYS, "streams") };
  // energy streams (proposal 0013): kept only when there are some, so a flowsheet without them is written as before
  const q = objList(doc.energyStreams, ENERGY_KEYS, "energyStreams");
  if (q.length) out.energyStreams = q;
  // reactions (proposal 0010): kept as written (checked against the components when the flowsheet is solved)
  if (doc.reactions != null) {
    if (!Array.isArray(doc.reactions)) throw fail("BAD_INPUT", "flowsheet.reactions must be a list of reactions.");
    if (doc.reactions.length) out.reactions = JSON.parse(JSON.stringify(doc.reactions));
  }
  // design specifications (proposal 0022): kept only when there are some (checked against the flowsheet when it is solved)
  if (doc.designSpecs != null) {
    const ds = designSpecsShape(doc.designSpecs);
    if (ds.length) out.designSpecs = ds;
  }
  if (doc.solver != null) out.solver = { ...doc.solver };
  // the settings of the heat targets (proposal 0031, step A3): kept only when they differ from the defaults
  const heat = checkHeatSettings(doc.heatIntegration);
  if (heat) out.heatIntegration = heat;
  return out;
}

/** The property package of a flowsheet: system() with its components and method; userData: the project's own data
 *  (proposal 0012). */
export function flowsheetSystem(doc, userData = null) {
  const d = normalizeFlowsheet(doc, userData);
  if (!d.components.length) throw fail("BAD_INPUT", "The flowsheet has no components: choose them first (Setup, step 1).");
  const t = d.thermo;
  const eos = t.model === "PR" || t.model === "SRK";
  // solver.strictRanges also decides a pair with no parameters (decision 2026-11-13-05): refused in the strict mode,
  // estimated from Modified UNIFAC 2.0 otherwise
  const strict = d.solver?.strictRanges;
  return withRangePolicy({ strictRanges: typeof strict === "boolean" ? strict : undefined }, () => system({ components: d.components, model: t.model, ...(eos ? {} : { vapour: t.vapour }), ...(t.mixing ? { mixing: t.mixing } : {}), ...(t.sets ? { sets: t.sets } : {}), ...(t.prefer ? { prefer: t.prefer } : {}),
    ...(t.solids ? { solids: t.solids } : {}), ...(t.missingPairs ? { missingPairs: t.missingPairs } : {}), ...(userData ? { userData } : {}) }));
}

/** Status of a flowsheet document: setup, structure and degrees of freedom (no calculation). */
export function flowsheetDocStatus(doc, userData = null) {
  const d = normalizeFlowsheet(doc, userData);
  if (!d.components.length) return { ready: false, setup: false, needed: 0, given: 0, dof: 0, structure: [], blocks: {}, message: "Choose the components of the simulation first." };
  const sys = flowsheetSystem(d, userData);
  return { setup: true, ...flowsheetStatus(sys, withReactions(d, userData)) };
}

/** The document with its reactions checked (src/reactions/reaction.js), each one's components among the flowsheet's. */
function withReactions(d, userData) {
  if (!d.reactions) return d;
  let reactions;
  try { reactions = checkReactions(d.reactions, { userData }); } catch (e) { throw fail(e.code ?? "BAD_INPUT", `flowsheet.reactions: ${e.message}`); }
  for (const r of reactions) {
    const out = Object.keys(r.stoichiometry).filter(id => !d.components.includes(id) && !(r.phase === "aqueous" && isSpecies(id)));   // an ion is no component
    if (out.length) throw fail("BAD_INPUT", `flowsheet.reactions: ${r.name} uses ${out.join(", ")}, which ${out.length > 1 ? "are" : "is"} not among the components of the flowsheet. Add ${out.length > 1 ? "them" : "it"} in the setup.`);
  }
  return { ...d, reactions };
}

/**
 * Solve a flowsheet document (or a project with a `flowsheet`, and its `user_data`): build its property package
 * and run solveFlowsheet. Throws BAD_INPUT when it is not ready (with every problem listed),
 * NO_CONVERGENCE when a loop does not converge.
 * @param {object} input
 * @param {object} [userData]  the user's own data (a project's `user_data` is used when not given)
 */
export function runFlowsheet(input, userData = null) {
  return flowsheetRun(input, userData).result;
}

/** runFlowsheet, with the property package it built ({ sys, result }): for the request path (src/api/), which reports
 *  the method and parameter sets a result was calculated with. */
export function flowsheetRun(input, userData = null, options = {}) {
  const isProject = input && typeof input === "object" && "fugacity_project" in input;
  const doc = isProject ? input.flowsheet : input;
  const ud = checkUserData(userData ?? (isProject ? input.user_data : null));
  const d = normalizeFlowsheet(doc, ud);
  const sys = flowsheetSystem(d, ud);
  return { sys, userData: ud, result: solveFlowsheet(sys, withReactions(d, ud), options) };
}
