/**
 * Project files of the workbench: save the work as a small JSON document and open it again.
 *
 * A project holds what the person set, not what was calculated: the model, the conditions,
 * the units, the inputs of every workspace, the flash specification and feed, the parameter
 * sets chosen per pair and the view that was open. Opening it rebuilds the workbench from
 * these and calculates everything again with the library that opens it. A project may also
 * carry `results`, the stream table of the flash as it was at save time, so the mass balance
 * can be read without CHEPTA (it is a record and is never read back into a calculation).
 *
 * Format 15 is the lowest format that holds a cost section (proposal 0032, decision 2026-12-26-06): `cost`, the equipment that is
 * not simulated, the user's changes to the machines and the settings of the estimate (src/cost/section.js). CHEPTA 0.7.0 reads such
 * a file, ignores the section and loses it when the person saves, so the format is raised and the older version says "format 15".
 * It is written only when the section holds something. The same format holds an exchanger with calculated tubes (proposal 0031, step B2) and a flowsheet's `heatIntegration`, the settings of the heat
 * targets (proposal 0031, step A3; src/flowsheet/heat-settings.js), written only when one differs from the defaults: an older version
 * refuses the key as unknown. And it holds a property method of its own for a unit other than the column and the extraction (`method` in the
 * block's spec; the maintainer, 2026-12-29; src/units/own-method.js), which an older version refuses as an unknown key. And it holds salts, acids and bases as components
 * and the methods for them, "PITZER" and "ENRTL" (proposal 0035, steps E4 and E11), which an older version does not know, a column that shows the ions of its
 * stages (`stage_ions`, step E9) among them. The content of the user's own price file is never in it.
 * Format 14 is the lowest format that holds a shortcut column with a pressure drop (finding T3-3 of CHEPTA-Lab, decision
 * 2026-12-09-11): a column block with dP_kPa or P_bottom_kPa. A format-13 reader refuses such a key as unknown without
 * saying why, so the format is raised and the older version says "format 14". It is written only when a column uses one.
 * Format 13 is the lowest format that holds a feed given by pressure and enthalpy or entropy (release 0.6.4, decision
 * 2026-12-02-01): a feed block with P_kPa and one of H_kW, h_J_mol, S_kW_K, s_J_molK. A format-12 reader would read the
 * file and fail only at the solve, so the format is raised and the older version says "format 13". It is written only then.
 * Format 12 is the lowest format that holds the full set of column specifications (proposal 0029, 2026-11-26): a column
 * block with reflux_kmol_h, distillate_to_feed, reboiler_T_K, subcooling_K, pumparounds, a total or partial condenser's
 * condenser_T_K, stage_duties_kW on a distillation column, a side draw given by its share, or a design specification
 * of kind component_ratio or flow_ratio. A format-11 reader refuses such a key as unknown without saying why, so the
 * format is raised and the older version says "format 12". It is written only when a column uses one.
 * Format 10 is the lowest format that holds design specifications (proposal 0022; CHEPTA-Lab's request 15, 2026-11-14): a
 * flowsheet's `designSpecs` (vary one input of a block within bounds to meet a target). A format-9 reader refuses the key as
 * unknown without saying why, so the format is raised and the older version says "format 10". It is written only when a
 * flowsheet has a design specification.
 * Format 9 is the lowest format that holds a splitter given by flow (CHEPTA-Lab's request 7, 2026-11-13): a splitter block
 * whose spec has `flow_kmol_h` or `flow_kg_h` (one total flow per outlet, one "rest") in place of `fractions`. A format-8
 * reader would take the block and then report its fractions missing, without saying why, so the format is raised and the
 * older version says "format 9". It is written only when a splitter is given by flow.
 * Format 8 is the lowest format that holds the Pipe (proposal 0020): the Pipe workspace's settings (`workbench.pipe`, with
 * its components) or a Pipe block in a flowsheet. A format-7 reader cannot take either as an optional extra: it refuses an
 * unknown key of `workbench` (and an unknown block type), and a key outside `workbench` it would ignore and then lose
 * when the person saves again, so the format is raised and the older version says "format 8", as for every earlier
 * addition. It is written only when a pipe is used, so every other project keeps the format it had.
 * Format 7 is the lowest format that holds the MHV1 mixing rule of an equation of state ("PR + gE (MHV1)", "SRK + gE
 * (MHV1)"; proposal 0018): `workbench.mixing` ("MHV1"), a flowsheet's, reactor's or column workspace's `thermo.mixing`,
 * a column block's `method.mixing`, or a heat exchanger stream's own `workbench.hx.hot.mixing` / `cold.mixing`; it is written only then, and an older version refuses it, naming the format.
 * Format 6 (the "fugacity_project" key is the format version): format 5 with the flowsheet's Column, Membrane and Extraction blocks (proposal
 * 0015, milestone M1; written only when the flowsheet has a column), and the Column workspace's own document ("column",
 * a flowsheet with one column; M2b). Format 5: format 4 with the Charts workspace's fluid charts
 * (`workbench.chart`: the chart, isobars, isotherms, compression, components and feed; proposal 0013, step 7). Format 4
 * is format 3 with the flowsheet's energy streams, its heat exchanger, valve, pump, compressor and expander blocks,
 * and the Heat exchanger workspace (`workbench.hx`) of proposal 0013. Format 3 is format 2 with "user_data"; format 1
 * is format 2 without "flowsheet". A project is written in the lowest format that holds it (6 only with a column, 5 only
 * with the fluid charts, 4 only with the other features of proposal 0013, 3 only with user data, else 2), so older versions still
 * open it:
 *
 *   {
 *     "fugacity_project": 1,
 *     "saved_with": "chepta 0.3.0",
 *     "saved_at": "2026-10-06T12:00:00.000Z",
 *     "title": "Ethanol, water",                 // optional
 *     "workbench": {
 *       "view": "flash", "diagram": "txy",        // open view; the diagram Phase equilibrium remembers
 *       "model": "NRTL", "eos": "PR", "vapour": "ideal",
 *       "P_kPa": 101.325, "T_K": null,
 *       "units": { "T": "C", "P": "kPa", "basis": "mass", "viscosity": "mPa s" }, "basis": "mole",
 *       "inputs": { "txy": [...], "ternary": [...], "azeotropes": [...], "pxy": [...], "envelope": [...],
 *                   "flash": [...], "henry": { "gas", "solvent" }, "properties": [...] },
 *       "z": { "pxy": null, "envelope": null },
 *       "flash": { "spec", "T_K", "P_kPa", "VF", "Q_J_mol", "feedT_K", "feedP_kPa", "duty", "z", "flow", "flowUnit" },
 *       "sets": { "ethanol+water": "chemsep" }, "prefer": null,
 *       "henryT_K", "henryP_kPa", "compareGases", "sleT_K", "solidUnit", "property", "steamP_kPa",
 *       "background", "residueCurves", "isotherms", "grid", "panels", "ribbon"
 *     },
 *     "flowsheet": { "components", "thermo", "blocks", "streams", "solver" },   // optional; src/flowsheet/document.js
 *     "column": { ...the same },   // optional, format 6: the Column workspace (column-workspace.js)
 *     "results": { "flash": { "columns", "rows", "summary", "model", "spec", "sources" } },  // optional
 *     "user_data": { "properties", "components", "pairs", "groups", "ion_pairs" },   // optional; format 3 (src/thermo/user-data.js)
 *     "cost": { "items", "site", "phase", "machines", ... }   // optional, format 15: what was set for the cost estimate (src/cost/section.js);
 *                                  // the flowsheet does not see it, a project without it is unchanged
 *   }
 *
 * SI units throughout (K, kPa, J/mol), as in the engine; `units` is only how the workbench
 * shows them. Reading checks the format and every value with the same checks as
 * CHEPTA.app's configuration, and throws an error that names the problem.
 *
 * A view helper (layer 6): no thermodynamics here.
 */
import { usesTubes } from "../units/exchanger-tubes.js";
import { initialState, applyPatch, VIEWS, userOverlay, CHART_DEFAULTS } from "./app-logic.js";
import { PIPE_DEFAULTS } from "./pipe-logic.js";
import { normalizeFlowsheet, flowsheetDocStatus } from "../flowsheet/document.js";
import { checkUserData } from "../thermo/user-data.js";
import { methodParts } from "../units/own-method.js";
import { findComponent, isElectrolyte } from "../thermo/components.js";
import { isIonMethod } from "../thermo/method-scope.js";
import { checkCostSection, hasCost } from "../cost/section.js";

/** The newest format this library writes; it reads this one and every older one. Format 3 adds the user's own data
 *  (proposal 0012) and is written only when there is some; format 2 adds the flowsheet (proposal 0006, step 4); a
 *  format 1 file is a format 2 file without it. */
export const PROJECT_FORMAT = 15;
/** The flowsheet block types that need format 4 (proposal 0013). */
const FORMAT_4_BLOCKS = ["hx", "valve", "pump", "compressor", "expander"];
/** The flowsheet block types that need format 8 (proposal 0020). */
const FORMAT_8_BLOCKS = ["pipe"];
/** The flowsheet block types that need format 6 (proposal 0015). */
const FORMAT_6_BLOCKS = ["column", "membrane", "extraction", "evaporator", "crystallizer"];
/** Does a flowsheet document choose the MHV1 mixing rule (PR / SRK + gE (MHV1), proposal 0018): in its thermo, or in a
 *  block's own method (a column)? Such a project needs format 7. */
const usesMhv1 = fs => !!fs && (fs.thermo?.mixing != null || !!fs.blocks?.some(b => methodParts(b?.spec?.method).some(p => p.method.mixing != null)));
/** Does the Heat exchanger workspace give a stream its own MHV1 method (hx.hot.mixing, hx.cold.mixing)? */
const hxUsesMhv1 = hx => hx?.hot?.mixing != null || hx?.cold?.mixing != null;
const hasBlock = (fs, types) => !!fs?.blocks?.some(b => types.includes(b?.type));
/** Does a flowsheet document have a splitter given by flow (flow_kmol_h or flow_kg_h)? Such a project needs format 9. */
const splitsByFlow = fs => !!fs?.blocks?.some(b => b?.type === "splitter" && (b.spec?.flow_kmol_h != null || b.spec?.flow_kg_h != null));

/** Does a flowsheet document have design specifications (proposal 0022)? Such a project needs format 10. */
const hasDesignSpecs = fs => Array.isArray(fs?.designSpecs) && fs.designSpecs.length > 0;

/** Does a flowsheet document have a column with the vapour + liquid condenser (proposal 0026; its keys condenser_T_K,
 *  vapour_distillate_kmol_h, vapour_share and its outlet vapour_distillate)? Such a project needs format 11. */
const VL_KEYS = ["condenser_T_K", "vapour_distillate_kmol_h", "vapour_share"];
const hasVapourLiquidCondenser = fs => !!fs?.blocks?.some(b => b?.type === "column" && (b.spec?.condenser === "vapour_liquid" || VL_KEYS.some(k => b.spec?.[k] != null)))
  || !!fs?.streams?.some(s => typeof s?.from === "string" && s.from.endsWith(".vapour_distillate"));

/** Does a flowsheet document have a column with a key of proposal 0029 (the full set of column specifications)? Such a
 *  project needs format 12. */
const SPEC_0029_KEYS = ["reflux_kmol_h", "distillate_to_feed", "reboiler_T_K", "subcooling_K", "pumparounds"];
const usesColumnSpecs0029 = fs => !!fs?.blocks?.some(b => {
  const sp = b?.type === "column" ? b.spec ?? {} : null;
  if (!sp) return false;
  const distillation = (sp.configuration ?? "distillation") === "distillation";
  return SPEC_0029_KEYS.some(k => sp[k] != null)
    || (sp.condenser_T_K != null && sp.condenser !== "vapour_liquid")
    || (distillation && Array.isArray(sp.stage_duties_kW) && sp.stage_duties_kW.length > 0)
    || (Array.isArray(sp.side_draws) && sp.side_draws.some(d => d?.share != null))
    || (Array.isArray(sp.specifications) && sp.specifications.some(d => ["component_ratio", "flow_ratio"].includes(d?.kind)));
});

/** Does a flowsheet document have a feed given by pressure and enthalpy or entropy (H_kW, h_J_mol, S_kW_K, s_J_molK; release
 *  0.6.4, decision 2026-12-02-01)? Such a project needs format 13. */
const FEED_ENERGY_KEYS = ["H_kW", "h_J_mol", "S_kW_K", "s_J_molK"];
const hasEnergyFeed = fs => !!fs?.blocks?.some(b => b?.type === "feed" && FEED_ENERGY_KEYS.some(k => b.spec?.[k] != null));

/** Does a flowsheet document have a column with a pressure drop (dP_kPa or P_bottom_kPa; finding T3-3, decision
 *  2026-12-09-11)? Such a project needs format 14. */
const COLUMN_PRESSURE_KEYS = ["dP_kPa", "P_bottom_kPa"];
const hasColumnPressureDrop = fs => !!fs?.blocks?.some(b => b?.type === "column" && COLUMN_PRESSURE_KEYS.some(k => b.spec?.[k] != null));

/** Does a flowsheet document hold settings of the heat targets (proposal 0031, step A3)? Such a project needs format 15. */
const hasHeatSettings = fs => fs?.heatIntegration != null;
/** Does a unit other than a column (format 6) or an extraction have a property method of its own (2026-12-29)? Such a project needs format 15. */
const hasOwnMethod = fs => !!fs?.blocks?.some(b => !["column", "extraction"].includes(b?.type) && b?.spec?.method != null);

/** Does a flowsheet document hold a salt or the method for salts in water (proposal 0035, step E4)? An older version knows neither: format 15. */
const hasIons = fs => isIonMethod(fs?.thermo?.model) || !!fs?.components?.some(c => { try { return isElectrolyte(findComponent(c)); } catch { return false; } });
/** Do the person's own data hold numbers for a pair of ions (proposal 0035, step E10)? An older version refuses the key: format 15. */
const hasOwnIonPairs = ud => Object.keys(ud?.ion_pairs ?? {}).length > 0;
/** Does an exchanger or a heater have calculated tubes (proposal 0031, step B2), also in the design it was rated from? Such a project needs format 15. */
const hasTubes = fs => !!fs?.blocks?.some(b => [b?.spec, b?.spec?.design].some(q => usesTubes(q?.U) || usesTubes(q?.sizing?.U)));

/** The keys of `workbench`, in the order they are written. */
const KEYS = ["view", "diagram", "model", "eos", "mixing", "vapour", "P_kPa", "T_K", "units", "basis", "inputs", "z", "flash", "sets", "prefer",
  "henryT_K", "henryP_kPa", "compareGases", "sleT_K", "solidUnit", "property", "steamP_kPa", "background", "residueCurves", "isotherms", "grid", "panels", "ribbon", "hx", "chart", "pipe", "solution"];

const copy = v => (v == null ? v : JSON.parse(JSON.stringify(v)));

/**
 * The project document of a workbench state.
 * @param {object} state      the workbench state (app-logic.js)
 * @param {object} [opts]
 * @param {string} [opts.version]   library version, recorded in `saved_with`
 * @param {object} [opts.results]   records to keep with the project (e.g. { flash: stream table })
 * @param {Date}   [opts.now]
 */
export function projectOf(state, { version = "", results, now = new Date() } = {}) {
  const w = {};
  for (const k of KEYS) w[k] = copy(state[k]);
  // the mixing rule of an equation of state (format 7): written only when one is chosen, so older projects are unchanged
  if (w.mixing == null) delete w.mixing;
  // the Heat exchanger workspace: kept only when it was used (format 4), with its components (so the inputs of
  // format 3 stay as they were)
  if (w.hx == null) delete w.hx; else w.hx = { ...w.hx, components: copy(state.inputs.hx ?? []) };
  // the Pipe workspace (format 8): kept only when it was used (a setting changed, or the view open), with its components
  // and the settings in full (so a later change of the defaults does not change a saved pipe)
  const pipeUsed = state.pipe != null || state.view === "pipe";
  if (pipeUsed) w.pipe = { ...copy(state.pipe ?? PIPE_DEFAULTS), components: copy(state.inputs.pipe ?? []) }; else delete w.pipe;
  // steam takes no inputs (always water); the exchanger and the pipe keep their own
  const { steam, hx, charts, pipe, solution, ...inputs } = w.inputs;
  // the workspace "pH and ions" (format 15): kept only when something was typed
  if (w.solution == null) delete w.solution;
  w.inputs = inputs;
  // the fluid charts (format 5): kept only when they were used, with their components and feed (so the inputs and the
  // compositions of format 4 stay as they were)
  const { charts: zc, ...zs } = w.z ?? {};
  w.z = zs;
  const chartUsed = state.view === "charts" || (state.chart != null && JSON.stringify(state.chart) !== JSON.stringify(CHART_DEFAULTS));
  if (chartUsed) w.chart = { ...copy(state.chart), components: copy(state.inputs.charts ?? []), z: copy(zc ?? null) };
  else delete w.chart;
  const fs = state.flowsheet;
  const flowsheet = fs && (fs.components?.length || fs.blocks?.length) ? normalizeFlowsheet(fs, userOverlay(state)) : null;
  const needs4 = w.hx != null || !!flowsheet?.energyStreams || !!flowsheet?.blocks.some(b => FORMAT_4_BLOCKS.includes(b.type));
  const needs6 = hasBlock(flowsheet, FORMAT_6_BLOCKS) || hasBlock(state.reactor, FORMAT_6_BLOCKS)
    || !!state.column?.components?.length;
  const needs8 = w.pipe != null || hasBlock(flowsheet, FORMAT_8_BLOCKS) || hasBlock(state.reactor, FORMAT_8_BLOCKS);
  const needs7 = w.mixing != null || hxUsesMhv1(w.hx) || usesMhv1(flowsheet) || usesMhv1(state.reactor) || usesMhv1(state.column);
  const needs9 = splitsByFlow(flowsheet) || splitsByFlow(state.reactor) || splitsByFlow(state.column);
  const needs10 = hasDesignSpecs(flowsheet) || hasDesignSpecs(state.reactor) || hasDesignSpecs(state.column);
  const needs11 = hasVapourLiquidCondenser(flowsheet) || hasVapourLiquidCondenser(state.reactor) || hasVapourLiquidCondenser(state.column);
  const needs12 = usesColumnSpecs0029(flowsheet) || usesColumnSpecs0029(state.reactor) || usesColumnSpecs0029(state.column);
  const needs13 = hasEnergyFeed(flowsheet) || hasEnergyFeed(state.reactor) || hasEnergyFeed(state.column);
  const needs14 = hasColumnPressureDrop(flowsheet) || hasColumnPressureDrop(state.reactor) || hasColumnPressureDrop(state.column);
  const needs15 = hasCost(state.cost) || hasOwnIonPairs(state.userData) || [flowsheet, state.reactor, state.column].some(f => hasHeatSettings(f) || hasOwnMethod(f) || hasTubes(f) || hasIons(f)) || w.hx?.U?.tubes != null || w.solution != null || state.view === "solution";
  const doc = { fugacity_project: needs15 ? 15 : needs14 ? 14 : needs13 ? 13 : needs12 ? 12 : needs11 ? 11 : needs10 ? 10 : needs9 ? 9 : needs8 ? 8 : needs7 ? 7 : needs6 ? 6 : w.chart ? 5 : needs4 ? 4 : state.userData ? 3 : 2, saved_with: `chepta ${version}`.trim(), saved_at: now.toISOString() };
  if (state.title) doc.title = String(state.title);
  doc.workbench = w;
  if (flowsheet) doc.flowsheet = flowsheet;
  // the Reactor workspace's own document, when it has been used
  if (state.reactor?.components?.length) doc.reactor = normalizeFlowsheet(state.reactor, userOverlay(state));
  // the Column workspace's own document (format 6), when it has been used
  if (state.column?.components?.length) doc.column = normalizeFlowsheet(state.column, userOverlay(state));
  if (state.sharedReactions?.length) doc.shared_reactions = copy(state.sharedReactions);
  if (results && Object.keys(results).length) doc.results = copy(results);
  if (state.userData) doc.user_data = copy(state.userData);
  if (hasCost(state.cost)) doc.cost = copy(state.cost);
  return doc;
}

/** Text of a project file (JSON, two-space indented). */
export const projectText = doc => JSON.stringify(doc, null, 2) + "\n";

/**
 * A file name for a project, ending in ".chepta.json": the name the person gave the project
 * (kept as typed, without characters that file systems refuse), else "chepta-" and the
 * components.
 */
export function projectFileName(state) {
  const named = String(state.title ?? "").normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/\.(chepta|fugacity)\.json$|\.json$/i, "").replace(/\s+/g, " ").replace(/^[\s.-]+|[\s.-]+$/g, "").slice(0, 80);
  if (named) return `${named}.chepta.json`;
  const base = state.components?.length ? state.components.join("-") : "workbench";
  const slug = base.toLowerCase().replace(/[^\w]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "workbench";
  return `chepta-${slug}.chepta.json`;
}

/**
 * Parse a project: a document, or its JSON text (a byte-order mark is allowed). Throws an
 * error naming the problem when it is not a CHEPTA project or a value is wrong.
 * @returns {object} the document, checked
 */
export function readProject(input) {
  let doc = input;
  if (typeof input === "string") {
    try { doc = JSON.parse(input.replace(/^﻿/, "")); } catch (e) { throw new Error(`This is not a CHEPTA project: the file is not valid JSON (${e.message}).`); }
  }
  if (doc == null || typeof doc !== "object" || Array.isArray(doc)) throw new Error("This is not a CHEPTA project: expected a JSON object.");
  if (!("fugacity_project" in doc)) {
    if ("fugacity_package" in doc) throw new Error("This is a contribution package (data for the project), not a workbench project; check it with CHEPTA.checkPackage().");
    throw new Error('This is not a CHEPTA project: the "fugacity_project" key is missing.');
  }
  const f = doc.fugacity_project;
  if (!Number.isInteger(f) || f < 1) throw new Error(`fugacity_project must be a format number such as ${PROJECT_FORMAT} (got ${JSON.stringify(f)}).`);
  if (f > PROJECT_FORMAT) throw new Error(`This project uses format ${f}, saved with ${doc.saved_with || "a newer CHEPTA"}; this library reads formats 1 to ${PROJECT_FORMAT}. Open it with a newer version of CHEPTA.`);
  const w = doc.workbench;
  if (w == null || typeof w !== "object" || Array.isArray(w)) throw new Error('The project has no "workbench" object.');
  const unknown = Object.keys(w).filter(k => !KEYS.includes(k));
  if (unknown.length) throw new Error(`workbench: unknown key${unknown.length > 1 ? "s" : ""} ${unknown.map(k => `"${k}"`).join(", ")}. Known: ${KEYS.join(", ")}.`);
  if (doc.results != null && (typeof doc.results !== "object" || Array.isArray(doc.results))) throw new Error("results must be an object.");
  if (w.hx != null && f < 4) throw new Error(`workbench.hx needs format 4 (this file says format ${f}).`);
  if ((w.mixing != null || hxUsesMhv1(w.hx) || usesMhv1(doc.flowsheet) || usesMhv1(doc.reactor) || usesMhv1(doc.column)) && f < 7) throw new Error(`The MHV1 mixing rule (PR / SRK + gE (MHV1)) needs format 7 (this file says format ${f}).`);
  if ((w.pipe != null || hasBlock(doc.flowsheet, FORMAT_8_BLOCKS) || hasBlock(doc.reactor, FORMAT_8_BLOCKS)) && f < 8) throw new Error(`The Pipe (the Pipe workspace and the flowsheet's pipe block) needs format 8 (this file says format ${f}).`);
  if ((splitsByFlow(doc.flowsheet) || splitsByFlow(doc.reactor) || splitsByFlow(doc.column)) && f < 9) throw new Error(`A splitter given by flow (flow_kmol_h or flow_kg_h) needs format 9 (this file says format ${f}).`);
  if ((hasDesignSpecs(doc.flowsheet) || hasDesignSpecs(doc.reactor) || hasDesignSpecs(doc.column)) && f < 10) throw new Error(`Design specifications (flowsheet.designSpecs) need format 10 (this file says format ${f}).`);
  if ((hasVapourLiquidCondenser(doc.flowsheet) || hasVapourLiquidCondenser(doc.reactor) || hasVapourLiquidCondenser(doc.column)) && f < 11) throw new Error(`The column's vapour + liquid condenser (condenser "vapour_liquid", its vapour distillate) needs format 11 (this file says format ${f}).`);
  if ((usesColumnSpecs0029(doc.flowsheet) || usesColumnSpecs0029(doc.reactor) || usesColumnSpecs0029(doc.column)) && f < 12) throw new Error(`The column's specifications of proposal 0029 (a reflux flow, the distillate's share of the feed, an end temperature, subcooling, pumparounds, side heaters, a draw by share, a ratio of two components or flows) need format 12 (this file says format ${f}).`);
  if ((hasEnergyFeed(doc.flowsheet) || hasEnergyFeed(doc.reactor) || hasEnergyFeed(doc.column)) && f < 13) throw new Error(`A feed given by pressure and enthalpy or entropy (H_kW, h_J_mol, S_kW_K, s_J_molK) needs format 13 (this file says format ${f}).`);
  if ((hasColumnPressureDrop(doc.flowsheet) || hasColumnPressureDrop(doc.reactor) || hasColumnPressureDrop(doc.column)) && f < 14) throw new Error(`A column with a pressure drop (dP_kPa or P_bottom_kPa) needs format 14 (this file says format ${f}).`);
  if ([doc.flowsheet, doc.reactor, doc.column].some(hasHeatSettings) && f < 15) throw new Error(`The settings of the Energy page (flowsheet.heatIntegration) need format 15 (this file says format ${f}).`);
  if ([doc.flowsheet, doc.reactor, doc.column].some(hasIons) && f < 15) throw new Error(`Salts, acids and bases, and the method for them ("PITZER", "ENRTL"), need format 15 (this file says format ${f}).`);
  if ([doc.flowsheet, doc.reactor, doc.column].some(hasOwnMethod) && f < 15) throw new Error(`A property method of its own for a unit (method) needs format 15 (this file says format ${f}).`);
  if ((w.solution != null || w.view === "solution") && f < 15) throw new Error(`The workspace "pH and ions" (workbench.solution) needs format 15 (this file says format ${f}).`);
  if (w.chart != null && f < 5) throw new Error(`workbench.chart needs format 5 (this file says format ${f}).`);
  if ((hasBlock(doc.flowsheet, FORMAT_6_BLOCKS) || hasBlock(doc.reactor, FORMAT_6_BLOCKS)) && f < 6) throw new Error(`The flowsheet's column, crystallizer, evaporator, extraction and membrane blocks need format 6 (this file says format ${f}).`);
  if (doc.column != null && f < 6) throw new Error(`The Column workspace needs format 6 (this file says format ${f}).`);
  if (doc.flowsheet?.energyStreams != null && f < 4) throw new Error(`flowsheet.energyStreams needs format 4 (this file says format ${f}).`);
  if (doc.user_data != null) {
    if (f < 3) throw new Error(`user_data needs format 3 (this file says format ${f}).`);
    if (hasOwnIonPairs(doc.user_data) && f < 15) throw new Error(`Numbers of your own for a pair of ions (user_data.ion_pairs) need format 15 (this file says format ${f}).`);
    checkUserData(doc.user_data);   // throws "user data: ..." naming the problem
  }
  if (hasCost(doc.cost) && f < 15) throw new Error(`The cost section ("cost": equipment that is not simulated, changes to machines) needs format 15 (this file says format ${f}).`);
  checkCostSection(doc.cost);   // throws "cost.items, K-101: ..." naming the problem
  return doc;
}

/**
 * The workbench state of a project, built with the same checks as CHEPTA.app's
 * configuration: an unknown model, unit, view or component throws, naming it (a project
 * saved with a newer databank may name components this version does not hold).
 */
export function stateFromProject(input) {
  const doc = readProject(input);
  const w = doc.workbench;
  const cfg = { components: [] };
  for (const k of ["model", "eos", "mixing", "vapour", "P_kPa", "T_K", "units", "basis", "background", "panels", "ribbon", "residueCurves",
    "isotherms", "grid", "property", "henryP_kPa", "henryT_K", "compareGases", "sleT_K", "solidUnit", "steamP_kPa", "sets", "prefer"]) {
    if (w[k] !== undefined && w[k] !== null) cfg[k] = w[k];
  }
  if (w.T_K === null) delete cfg.T_K;
  if (w.flash != null) {
    if (typeof w.flash !== "object" || Array.isArray(w.flash)) throw new Error("workbench.flash must be an object.");
    const { z, ...rest } = w.flash;
    cfg.flash = rest;
  }
  if (w.hx != null) {
    if (typeof w.hx !== "object" || Array.isArray(w.hx)) throw new Error("workbench.hx must be an object.");
    const { components, ...rest } = w.hx;
    cfg.hx = rest;
  }
  if (w.pipe != null) {
    if (typeof w.pipe !== "object" || Array.isArray(w.pipe)) throw new Error("workbench.pipe must be an object.");
    const { components, ...rest } = w.pipe;
    cfg.pipe = rest;   // checked by normalizePipe, which throws naming the wrong value
  }
  if (w.solution != null) cfg.solution = w.solution;   // checked by normalizeSolution
  if (w.chart != null) {
    if (typeof w.chart !== "object" || Array.isArray(w.chart)) throw new Error("workbench.chart must be an object.");
    const { components, z, ...rest } = w.chart;
    cfg.chart = rest;
  }
  if (doc.title) cfg.title = String(doc.title);
  if (doc.flowsheet != null) cfg.flowsheet = doc.flowsheet;
  if (doc.reactor != null) cfg.reactor = doc.reactor;
  if (doc.column != null) cfg.column = doc.column;
  if (doc.shared_reactions != null) cfg.sharedReactions = doc.shared_reactions;
  if (doc.user_data != null) cfg.userData = doc.user_data;
  let s = initialState(cfg);
  if (doc.cost != null) s.cost = copy(doc.cost);   // the Cost view changes it (cost-view.js); readProject has checked it
  if (w.inputs != null) {
    if (typeof w.inputs !== "object" || Array.isArray(w.inputs)) throw new Error("workbench.inputs must be an object such as { txy: [\"ethanol\", \"water\"] }.");
    const { steam, solution, ...inputs } = w.inputs;
    s = applyPatch(s, { inputs });
  }
  // the Heat exchanger's components: saved with the workspace (format 4); else seeded as a new workbench seeds them,
  // like the flash's
  s = applyPatch(s, { inputs: { hx: Array.isArray(w.hx?.components) ? w.hx.components : s.inputs.flash } });
  // the Pipe's components (proposal 0020; format 8): saved with the workspace; else seeded as a new workbench seeds them,
  // like the flash's
  s = applyPatch(s, { inputs: { pipe: Array.isArray(w.pipe?.components) ? w.pipe.components : s.inputs.flash } });
  // compositions after the inputs (new inputs reset them)
  if (w.flash?.z != null) s = applyPatch(s, { flash: { z: w.flash.z } });
  // the fluid charts' components: saved with the charts (format 5); else seeded as a new workbench seeds them, from the
  // list the phase envelope takes
  s = applyPatch(s, { inputs: { charts: Array.isArray(w.chart?.components) ? w.chart.components : (s.inputs.envelope ?? []).slice(0, 6) } });
  for (const v of ["pxy", "envelope"]) {
    const z = w.z?.[v];
    if (z != null) s = applyPatch(s, { view: v, z });
  }
  if (w.chart?.z != null) s = applyPatch(s, { view: "charts", z: w.chart.z });
  const check = (v, key) => {
    if (v != null && !VIEWS[v]) throw new Error(`workbench.${key}: unknown view "${v}". Known: ${Object.keys(VIEWS).join(", ")}.`);
  };
  check(w.diagram, "diagram"); check(w.view, "view");
  if (w.diagram && VIEWS[w.diagram].workspace === "equilibrium") s = applyPatch(s, { view: w.diagram });
  s = applyPatch(s, { view: w.view ?? s.view, utility: null });
  return s;
}

/**
 * Check a project without opening it: every problem found, as text, and the flowsheet's
 * status (structure and degrees of freedom). Never throws; for files written by hand or by
 * an AI assistant before they are opened.
 * @returns {{ok:boolean, problems:string[], flowsheet:object|null}}
 */
export function checkProject(input) {
  const problems = [];
  let doc = null, flowsheet = null;
  try { doc = readProject(input); } catch (e) { return { ok: false, problems: [e.message], flowsheet: null }; }
  try { stateFromProject(doc); } catch (e) { problems.push(e.message); }
  if (doc.flowsheet != null) {
    try {
      flowsheet = flowsheetDocStatus(doc.flowsheet, checkUserData(doc.user_data));
      if (flowsheet.setup === false) problems.push(`flowsheet: ${flowsheet.message}`);
      problems.push(...flowsheet.structure.map(p => `flowsheet: ${p.message}`));
      problems.push(...Object.values(flowsheet.blocks).filter(b => !b.ok).map(b => `flowsheet: ${b.message}`));
    } catch (e) { problems.push(`flowsheet: ${e.message}`); }
  }
  return { ok: !problems.length, problems, flowsheet };
}
