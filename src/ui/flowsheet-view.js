/**
 * Flowsheet workspace (proposal 0006, step 5): the canvas, the Inputs panel (setup, block and
 * stream forms with their degrees of freedom) and the results (stream table, energy streams).
 *
 * A view (layer 6): it edits the flowsheet document with flowsheet-logic.js and calculates
 * only through the public functions of the layers below (flowsheetDocStatus, and the request path of src/api/ to solve).
 * The person's selection and the last solution live in `ui.fs` (not in the saved state):
 *   ui.fs = { sel: null | { kind: "block" | "stream", id }, auto: true, solveKey, cache, pending, gate, note }
 */
import { saveFile, XLSX_TYPE } from "./save-file.js";
import { warning, summaryOf, problemsWarning } from "./warning.js";
import { h, s as svgEl } from "./dom.js";
import { icon } from "./icons.js";
import { FUTURE_MODELS } from "./future-models.js";
import { ionColumns, ionTables, percentText } from "./column-ions.js";
import { modelPicker, thermoPatch, columnMethod, ION_CHOICES, MHV1_CHOICES, equationValue } from "./model-picker.js";
import { methodParts } from "../units/own-method.js";
import { tubeFields, tubeRows, tubePanel, newTubesU, dirtOf, dropUsed, tubesOuterArea } from "./exchanger-tubes-view.js";   // an exchanger with calculated tubes (proposal 0031, step B2)
import { usesTubes } from "../units/exchanger-tubes.js";
import { ownMethodSection, ownMethodMark, ownMethodRows, ownWords, streamMethod } from "./own-method-view.js";
import { listComponents, modelName, HENRY_MODELS } from "../thermo/system.js";
import { HENRY_GASES } from "../thermo/henry.js";
import { mhv1Status } from "./mhv1-status.js";
import { methodAdvice } from "../thermo/method-advice.js";
import { componentRecord } from "../thermo/components.js";
import { isSpecies, listSpecies } from "../thermo/electrolyte/ions.js";
import { knowsIons } from "../thermo/method-scope.js";
import { flowsFromPercent, inletStages, ionFold, ionRows, ionsOfStreams, percentFeeds, percentOf, phFeeds, phTargetOf, setPhTarget, useIonsButton, withoutKeys } from "./ion-screens.js";
import { ION_MODEL_HELP, typedSalts } from "./solution-logic.js";
import { crystalsOfSalt } from "../thermo/electrolyte/crystals.js";
import { heatOnly } from "../thermo/electrolyte/strong.js";
import { componentPicker } from "./component-picker.js";
import { unitType } from "../units/units.js";
import { flowsheetDocStatus, flowsheetSystem } from "../flowsheet/document.js";
import { sizeDrum, sizeDecanter, flashBlockResult } from "../sizing/sizing.js";
import { startRun, runOnPage, workerStatus } from "../runtime/browser-worker.js";
import { resultGate, LIMIT_DEFAULTS, savedLimit_ms, SAVED_LIMIT_MARGIN_MS } from "../runtime/envelope.js";
import { solveWatch, stoppedFailure } from "./solve-progress.js";
import {
  PALETTE, addBlock, addFeedTo, connect, removeBlock, addOutlet, removeOutlet, splitKey, addSideDraw, removeSideDraw, setSpec, setCondenser, setCrystallizerMode, CONDENSER_SPEC_KEYS, moveBlock, setTear,
  setComponents, streamsOf, endOf, openInlets, deleteStream, setStreamLabel, streamName, setBlockLabel, blockName, feedOf, feedStreamOf,
  materialBalanceRow, energyOf, energyTargets, addEnergyFeed, connectEnergy, removeEnergy, setEnergyDuty, ENERGY_TARGETS, ENERGY_SOURCES,
  placeEnergyFeed, connectEnergyFeed, disconnectEnergy, moveEnergy, showEnergy, ratingPatch, designPatch,
  REACTORS, SEPARATORS, REACTION_USERS, KINETIC, rangeModeNote, saveShared, hasShared, addReaction, setReaction, removeReaction, reactionsFile, importReactions, usedReactions,
} from "./flowsheet-logic.js";
import { checkReaction, reactionProperties } from "../reactions/reaction.js";
import { HEAT_TRANSFER } from "../units/heat-exchange.js";
import { pipeBlockSections, pipeBlockRows } from "./pipe-view.js";
import { PUMP_EFFICIENCY, COMPRESSOR_EFFICIENCY, EXPANDER_EFFICIENCY } from "../units/units.js";
import { tLabel, tToDisplay, pToDisplay, fmtShort, flowToDisplay, massFlowToDisplay, dutyToDisplay, dutyFromDisplay } from "./properties-logic.js";
import { flowsheetXlsx } from "./flowsheet-excel.js";
import { kineticsEditor, FORM_LABEL } from "./kinetics-editor.js";
import { profilePanel } from "./reactor-charts.js";
import { extractionTernary, extractionTable } from "./extraction-view.js";
import pkg from "../../package.json" with { type: "json" };
import { parseP, parseT, fmtTemp, fmtP, userOverlay, calculatedFlowsheet, setsLabel } from "./app-logic.js";
import { explainFailure, removeDesignSpec, coldRun, columnStartsFor, keepColumnStarts, setSolver, phasesPatch, feedSecondLiquidPatch, FEED_SECOND_LIQUID_LIMIT } from "./design-specs-logic.js";
import { costHistory, stepCost } from "./cost-logic.js";
import { heatSides, heatFolds, isNet } from "./heat-panel.js";
import { designSpecPage, failureBox, answerLine, targetText } from "./design-specs-view.js";

// the user's own data of the workbench being drawn (proposal 0012), set by each entry point below from its state;
// the drawing is synchronous, so it never mixes two workbenches
let drawing = null;
const enter = state => { drawing = userOverlay(state); };
const byId = () => new Map(listComponents({ userData: drawing, electrolytes: true }).map(c => [c.id, c]));
const nameOf = id => byId().get(id)?.name ?? (String(id).startsWith("salt:") ? String(id).slice(5) : id);
// the models with parameters per pair (Modified UNIFAC 2.0 and the ideal solution have none)
const PAIR_MODELS = ["NRTL", "UNIQUAC", "WILSON", "PR", "SRK"];
const LABEL = { feed: "Feed", mixer: "Mixer", splitter: "Splitter", separator: "Separator", flash: "Flash drum", heater: "Heater/Cooler",
  hx: "Heat exchanger", valve: "Valve", pump: "Pump", pipe: "Pipe", compressor: "Compressor", expander: "Expander", column: "Column", membrane: "Membrane", extraction: "Extraction", evaporator: "Evaporator", crystallizer: "Crystallizer", product: "Product",
  "conversion-reactor": "Conversion reactor", "equilibrium-reactor": "Equilibrium reactor", "gibbs-reactor": "Gibbs reactor", "yield-reactor": "Yield reactor", cstr: "CSTR", pfr: "Plug-flow reactor" };
/** One line per separator in the Separator menu of the toolbar. */
const SEPARATOR_LINE = { flash: "vapour and liquid (and a second liquid) at equilibrium", separator: "given fractions of each component to each outlet",
  membrane: "gas permeation: the permeate and retentate, or the area for a stage cut or a recovery",
  extraction: "liquid-liquid extraction: countercurrent equilibrium stages, the extract and the raffinate",
  evaporator: "one effect or several in series: the steam, its economy and each effect's boiling-point rise",
  crystallizer: "a pure solid, or the crystals of salts, from a solution by cooling or evaporation: the yield, the crystals and the mother liquor" };
/** One line per reactor type in the Reactor menu of the toolbar. */
const REACTOR_LINE = { "conversion-reactor": "a given conversion of a key reactant", "yield-reactor": "products per kg of a key reactant",
  "equilibrium-reactor": "the listed reactions at equilibrium", "gibbs-reactor": "every reaction among the species, at equilibrium (minimum Gibbs energy)", cstr: "stirred tank, with kinetics", pfr: "tube, with kinetics; profiles along it" };
const HINT = {
  feed: "A stream entering the flowsheet: its flows and two of T, P and vapour fraction.",
  mixer: "Joins streams; adiabatic, at the lowest inlet pressure unless you set one.",
  splitter: "Divides a stream: the same state in every outlet, a fraction of the flow each, or a given flow for all outlets but one. Several inlets are mixed first.",
  separator: "Sends a fraction of each component to each outlet (a black box); each outlet flashes at its T and P. Several inlets are mixed first.",
  flash: "Vapour and liquid at equilibrium: two of T, P, vapour fraction and duty.",
  heater: "Heats or cools: outlet T, duty or vapour fraction; pressure drop optional. Several inlets are mixed first. With a utility and U, it also gives the area.",
  hx: "Two process streams exchange heat: one outlet temperature, a vapour fraction, the duty or the minimum approach; the other outlet from the energy balance. With U, the area.",
  valve: "Lowers the pressure, adiabatically (the outlet has the inlet's enthalpy): the outlet pressure or the pressure drop.",
  pump: "Raises a liquid's pressure: the outlet pressure or the rise, and the efficiency (75 % if not given). Its power is a work stream.",
  pipe: "A straight pipe with one fluid phase, or gas and liquid (Lockhart-Martinelli, for horizontal pipes): the length, inner diameter and roughness, the elevation change, fittings and heat. It gives the pressure drop (friction, fittings, elevation, acceleration), the velocity, the Reynolds number and the outlet temperature. Two liquid phases, choked flow and fittings in gas-liquid flow are refused.",
  compressor: "Raises a gas's pressure along the isentropic path: the outlet pressure, the rise or the ratio, and the isentropic efficiency (75 % if not given). Its power is a work stream.",
  expander: "Lowers a gas's pressure and gives power: the outlet pressure, the drop or the ratio, and the isentropic efficiency (80 % if not given). Its power is a work stream (negative: out).",
  "conversion-reactor": "Converts a given fraction of a key reactant by each reaction of the Reactions page; then the outlet temperature, duty or vapour fraction. Its duty carries the heat of the reactions.",
  "equilibrium-reactor": "The reactions of the Reactions page reach chemical equilibrium at the outlet temperature and pressure (K from the formation data, or the reaction's own K). One phase, or vapour and liquid together; then the outlet temperature or the duty. Its duty carries the heat of the reactions.",
  "gibbs-reactor": "The species you tick reach the minimum of the Gibbs energy with the elements balanced: every reaction among them, written by CHEPTA (reformers, gasifiers, combustion). One phase, or vapour and liquid together; then the outlet temperature or the duty.",
  cstr: "A stirred tank at steady state: the reactions of the Reactions page with their kinetics, the volume (or catalyst mass), and the temperature or the duty.",
  pfr: "A tube (or a bundle of tubes) in plug flow: the reactions with their kinetics, the length and diameter; isothermal, a duty or a coolant; a pressure drop. Its profiles show under the drawing (double-click it).",
  column: "Distillation. Shortcut (Fenske, Underwood, Gilliland): a light and a heavy key, the recovery of each, and the reflux ratio (or a multiple of the minimum); it gives the minimum and the number of stages, the feed stage and the duties, assuming a constant relative volatility. Rigorous: the stages, the feed stage and two specifications (reflux, boil-up, a product flow or a duty); every stage's balances are solved, and the profile shows under the drawing. Options: look for two liquids on the stages (activity models), a decanter on the condenser, and the column's own property method. Absorber and stripper: no condenser; a liquid fed to the top stage meets a gas fed to the bottom one (a stripper may have a reboiler instead of the gas), with heat added to chosen stages if needed; every stage is solved.",
  extraction: "Countercurrent liquid-liquid extraction: equilibrium stages at one temperature, the feed entering the first stage and the solvent the last. Give the number of stages; the temperature and the outlets' pressure default to the feed's. The equilibrium uses the activity model's liquid only (the vapour model does not enter); for a ternary with sets fitted jointly to its tie lines (water + acetic acid + ethyl acetate) those are the default.",
  crystallizer: "A pure solid formed from its solution, in equilibrium with its mother liquor (the solubility of the solid-liquid model: melting data and the activity model). Cooling: give the temperature. Evaporative: give the solvent evaporated and the temperature or the pressure. It gives the yield, the crystals, the mother liquor, the vapour and the duty. The crystals' enthalpy is the liquid's minus the enthalpy of fusion; they go to a Product (no other block holds a solid in equilibrium yet). Salts in water (Pitzer): the crystals, with or without water in them, follow from the solubility of each salt and the ions; several salts can fall out together, and the crystals may go to any unit of that method.",
  evaporator: "A solution concentrated by boiling off its solvent, in one effect or several in series (forward feed): each effect is a heater and a flash at its pressure, and each after the first is heated by the vapour of the one before. Give the effects' pressures (falling), the heating steam, and the steam flow or the product's concentration; it gives the steam, the steam economy, each effect's duty and boiling-point rise, and with U each effect's area. Outlets: the product, the last effect's vapour, and the condensate of the vapours that heated the effects.",
  membrane: "Gas permeation (solution-diffusion): each component passes in proportion to its permeance times its partial-pressure difference, over well-mixed cells in counter- or co-current flow. Give the permeances (your values, with their source), the permeate pressure, and the area or a target: the stage cut or the recovery of one component; with a target it finds the area. Isothermal; a gas feed only.",
  "yield-reactor": "Turns a given fraction of a key reactant into the products you give per kg (or mol) of it, for a reaction known by its products (a fermentation, a pyrolysis). The mass must close; the elements are reported.",
};
/** Blocks on the roadmap, shown in the toolbar but not available yet. */
const COMING = [
  { id: "extraction", label: "Extraction", icon: "extract", note: "after liquid-liquid equilibria in the flash" },
];
// a feed is drawn as the start of its stream (a tab), not as a block; its size is that point
const SIZE = { feed: [0, 0], mixer: [40, 44], splitter: [40, 44], separator: [46, 62], flash: [34, 72], heater: [40, 40], hx: [56, 44], valve: [34, 26], pump: [40, 40], pipe: [64, 24], compressor: [44, 40], expander: [44, 40], column: [36, 96], membrane: [64, 40], evaporator: [44, 80], crystallizer: [44, 70], extraction: [40, 96],
  "conversion-reactor": [44, 58], "equilibrium-reactor": [44, 58], "yield-reactor": [44, 58], "gibbs-reactor": [44, 58], cstr: [44, 58], pfr: [76, 30], product: [0, 0] };
// the inlet and outlet ports of a two-stream exchanger: hot above, cold below
const PORT_DY = { hot: -11, cold: 11 };
/** An extraction's ports: the feed and the extract at the top (stage 1), the solvent and the raffinate at the bottom. */
const EX_DY = { feed: -36, extract: -36, solvent: 36, raffinate: 36 };

// setup: which setup page the Inputs panel shows while nothing is selected ("components", "method" or "reactions")
export const ensureUi = ui => (ui.fs ??= { sel: null, setup: "components", auto: true, solveKey: null, cache: null, note: "" });

/** On the drawing a feed is its stream: a selected Feed block becomes its stream (a feed with no stream stays a block). */
function feedSel(f, fs) {
  if (f.sel?.kind !== "block") return;
  const b = fs.blocks.find(x => x.id === f.sel.id), s = b?.type === "feed" ? feedStreamOf(fs, b.id) : null;
  if (s) f.sel = { kind: "stream", id: s.id };
}

/** Delete what is selected (a block, or a stream as far as the flowsheet allows) and say what happened. */
export function deleteSelected(state, set, ui) {
  enter(state);
  const f = ensureUi(ui), fs = state.flowsheet;
  if (!f.sel) return;
  if (f.sel.kind === "energy") {
    const q = (fs.energyStreams ?? []).find(x => x.id === f.sel.id), bid = f.sel.block;
    f.sel = null;
    if (q) {
      f.note = q.from ? `${q.id} removed: ${q.to} needs its own specification again.` : `Energy feed ${q.id} deleted${q.to ? `: ${q.to} needs its own specification again` : ""}.`;
      set({ flowsheet: removeEnergy(fs, q.id) });
    } else if (bid) {
      // a block's own energy stream: taken out of the drawing; the block still has its duty
      f.note = `${bid}'s energy stream is taken out of the drawing; ${bid} still calculates its duty (in its results and in the energy balance). Its form can show it again.`;
      set({ flowsheet: showEnergy(fs, bid, false) });
    } else set({});
    return;
  }
  if (f.sel.kind === "block") {
    const r = removeBlock(fs, f.sel.id);
    f.sel = null; f.note = r.note;
    set({ flowsheet: r.fs });
    return;
  }
  const r = deleteStream(fs, f.sel.id);
  f.note = r.note;
  if (r.fs !== fs) { if (!r.fs.streams.some(x => x.id === f.sel.id)) f.sel = null; set({ flowsheet: r.fs }); }
  else set({});
}

// ---------------------------------------------------------------------------------------
// Undo and redo: the flowsheets before each change made in the workspace (app.js records them), 100 at most

const HISTORY = 100;
/** Record a change of the flowsheet from `before` to `after` (nothing when they are the same, or when the change is
 *  itself an undo or a redo). A new change clears what could be redone. */
export function recordFlowsheet(ui, before, after, how = null) {
  const hst = (ui.fsHistory ??= { undo: [], redo: [] });
  if (how === "undo" || how === "redo" || !before || JSON.stringify(before) === JSON.stringify(after)) return;
  hst.undo.push(before);
  if (hst.undo.length > HISTORY) hst.undo.shift();
  hst.redo = [];
}

/** Undo (dir "undo") or redo the last change of the flowsheet; the selection is cleared if what it named is gone. */
export function stepFlowsheet(state, set, ui, dir) {
  const f = ensureUi(ui), hst = (ui.fsHistory ??= { undo: [], redo: [] });
  const from = dir === "undo" ? hst.undo : hst.redo, to = dir === "undo" ? hst.redo : hst.undo;
  if (!from.length) return false;
  to.push(state.flowsheet);
  const next = from.pop();
  const has = s => !s || (s.kind === "block" ? next.blocks.some(b => b.id === s.id) : s.kind === "stream" ? next.streams.some(x => x.id === s.id)
    : (next.energyStreams ?? []).some(q => q.id === s.id) || (s.block && next.blocks.some(b => b.id === s.block && b.energy !== false)));
  if (!has(f.sel)) f.sel = null;
  set({ flowsheet: next }, { history: dir });
  return true;
}

// ---------------------------------------------------------------------------------------
// Solving (cached by the flowsheet's text)

/** The limit of a page that cannot calculate in the background, in seconds, when the person typed none. */
const PAGE_LIMIT_S = LIMIT_DEFAULTS.time_ms / 1000;

/** What the solution depends on, as text: the flowsheet with the Library's parameter sets, and the user's own data
 *  when the project has some. */
export const flowsheetKey = state => JSON.stringify(state.userData ? [calculatedFlowsheet(state), state.userData] : calculatedFlowsheet(state));

/** What the cache keeps of a request's result. `watch`: the line of a run in the worker (solve-progress.js), which knows how long it ran and where it was. */
function cacheOf(key, r, ms, cold = null, watch = null, fs = null) {
  if (r.outcome === "ok") return { key, result: r.value, error: null, ms, reproduction: r.reproduction, timing: r.run?.timing ?? null, cold };
  // stopped, by the person or by the time limit: not finished, said in the words of the screen everywhere (the engine's text names the keys of a file)
  if (r.outcome === "cancelled" || r.outcome === "out_of_time") {
    const failure = stoppedFailure(r, { ran_s: ms / 1000, at: watch?.at ?? null, fs }), x = explainFailure(failure, fs);
    return { key, result: null, error: `${x.title}. ${x.lines.join(" ")}`, loop: null, failure, cold, unfinished: true };
  }
  // the error's code and details too: a design specification's refusal is put into plain words, with the best point to start from
  // (design-specs-logic.js, explainFailure)
  return { key, result: null, error: r.error?.message ?? r.outcome, loop: r.error?.details?.loop ?? null, failure: r.error?.details ? { code: r.error.code, details: r.error.details } : null, cold,
    diverged: r.outcome === "not_converged" };
}

/**
 * The status and, when it can be had, the solution of the flowsheet in the state (with the project's own data).
 * With `redraw` (the workspace passes it) and a page that can start a Web Worker, the flowsheet is solved in the worker
 * (contract 7): the answer is { pending: true } until the result comes, then redraw() is called; a newer revision of the
 * flowsheet stops the older run, whose result is discarded. There no time limit holds but the one the person typed (Method page, "Time limit"): they see
 * the time and have a Stop button (decision 2026-12-29-08). Without them it is solved here, synchronously: the page stands still meanwhile, so 60 s hold
 * when no limit was typed (runOnPage).
 */
export function solution(state, ui, redraw = null) {
  enter(state);
  // the flowsheet with the parameter sets chosen in the Library and the diagrams
  const f = ensureUi(ui), fs = calculatedFlowsheet(state), ud = userOverlay(state), key = flowsheetKey(state);
  // the calculation of an older flowsheet ends here, also when the new one is not complete: it has no time limit and would go on unseen
  if (f.pending && f.pending.key !== key) dropPending(f, "A newer version of the flowsheet replaced this calculation.");
  // a method that cannot describe a component (light gases with an activity model): that is the one thing to say,
  // with its remedy, not the error of the calculation it would start
  const problem = methodProblem(fs.components, fs.thermo, fs.blocks);
  if (problem) return { status: { ready: false, message: problem, structure: [], blocks: {} }, result: null, error: problem, method: true };
  let status;
  try { status = flowsheetDocStatus(fs, ud); } catch (e) { return { status: { ready: false, message: e.message, structure: [], blocks: {} }, result: null, error: e.message }; }
  if (!status.ready) return { status, result: null, error: null, stale: false };
  if (!(f.auto || f.solveKey === key)) return { status, result: null, error: null, stale: true };
  if (f.cache?.key !== key) {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    const ms = () => (typeof performance !== "undefined" ? performance.now() : 0) - t0;
    // a column's "Restart from the beginning": this one run with that column from its own start (solver.coldColumns;
    // decision 2026-12-02-02), the others from their last answers; the next change solves as before
    const cold = f.cold?.key === key ? f.cold.column : null;
    f.cold = null;
    // through the request path (proposal 0015, section 9, contract 6), as the command line and the assistants call it
    // each column starts from its last answer of an earlier solve where it still fits (kept here, in memory, not in
    // the project; decision 2026-12-02-02); the column restarted now from its own start
    const starts = columnStartsFor(fs, f.profiles, cold);
    const request = { capability: "solve_flowsheet", input: { flowsheet: cold ? coldRun(fs, cold) : fs, user_data: ud, ...(starts ? { column_starts: starts } : {}) } };
    const keep = r => { if (r.outcome === "ok" && r.run?.column_starts) f.profiles = keepColumnStarts(fs, f.profiles, r.run.column_starts); };
    if (redraw && workerStatus().worker) {
      if (f.pending?.key !== key) {
        f.gate ??= resultGate();
        // the engine keeps the typed limit itself; the worker is ended a little later only if a single step hangs
        const typed = savedLimit_ms(request.input), watch = solveWatch(fs);
        const gateRun = f.gate.begin(key), h = startRun({ ...request, limits: { time_ms: typed == null ? null : typed + SAVED_LIMIT_MARGIN_MS } }, { onProgress: watch.note });
        const pending = f.pending = { key, watch, cancel: reason => { gateRun.status = "cancelled"; watch.end(); h.cancel(reason); } };
        h.result.then(r => {
          // a result whose flowsheet was changed or stopped meanwhile is never shown
          if (f.pending !== pending) return;
          f.pending = null;
          watch.end();
          if (!f.gate.accept(gateRun) && r.outcome !== "cancelled") return;
          keep(r);
          f.cache = cacheOf(key, r, ms(), cold, watch, fs);
          redraw();
        });
      }
      return { status, result: null, error: null, pending: true, stale: false };
    }
    const r = runOnPage(request);
    keep(r);
    f.cache = cacheOf(key, r, ms(), cold, null, fs);
  }
  return { status, result: f.cache.result, error: f.cache.error, loop: f.cache.loop, ms: f.cache.ms, timing: f.cache.timing ?? null, stale: false,
    failure: f.cache.failure ?? null, cold: f.cache.cold ?? null, unfinished: !!f.cache.unfinished, diverged: !!f.cache.diverged };
}

/** End the calculation that is running, without an answer (its flowsheet was changed or replaced). */
export function dropPending(f, reason) {
  const p = f?.pending;
  if (!p) return;
  f.pending = null;
  p.cancel(reason);
}

/** Solve now (the Solve buttons). A calculation that was stopped starts again; an answer that is there and current stays. */
export function solveNow(state, ui, set) {
  const f = ensureUi(ui);
  if (f.cache?.unfinished) { f.cache = null; ui.drawnKey = null; }
  f.solveKey = flowsheetKey(state);
  set({});
}

/** A column's "Restart from the beginning": solve the flowsheet again now, once, with that column started from its own
 *  start every time in the run (solver.coldColumns; decision 2026-12-02-02); every other column keeps its last answer. */
export function restartColumn(state, ui, set, column) {
  const f = ensureUi(ui), key = flowsheetKey(state);
  dropPending(f, `Restarted with ${column} from the beginning.`);
  f.cache = null;
  // its kept profile is dropped: from now on it starts from what this run gives
  if (f.profiles) { const { [column]: _dropped, ...rest } = f.profiles; f.profiles = rest; }
  f.cold = { key, column };
  f.solveKey = key;
  set({});
}

// ---------------------------------------------------------------------------------------
// Ribbon

/** The toolbar groups of the Flowsheet workspace (helpers from app.js: group, bigButton, smallButton). */
export function flowsheetRibbon({ state, set, ui, group, smallButton, blocksLabel = "Blocks", openTab = null }) {
  // on the Cost tab, Undo and Redo act on the cost settings: on what the person sees
  const onCost = !!openTab && ui.canvasTab === "cost", history = onCost ? costHistory(ui) : ui.fsHistory, step = dir => (onCost ? stepCost : stepFlowsheet)(state, set, ui, dir);
  enter(state);
  const f = ensureUi(ui), fs = state.flowsheet;
  const ready = fs.components.length > 0;
  const place = type => () => {
    const r = addBlock(fs, type);
    f.sel = { kind: "block", id: r.id }; feedSel(f, r.fs);
    set({ flowsheet: r.fs });
  };
  // one band of groups, at most two rows of buttons each (the maintainer, 2026-10-22: "two line only. zoom and do and
  // undo and solver on one side. the blocks in the middle"): the setup on the left, the blocks in the middle, editing,
  // view and solving on the right; the frequent tools as icon buttons with their name as tooltip
  const rows2 = (...children) => h("div", { class: "fa-rows2" }, ...children);
  const iconBtn = ({ ico, label, fk, onClick, disabled, pressed }) => {
    const b = h("button", { type: "button", class: "fa-btn fa-small fa-icon-only", title: label, "aria-label": label, "data-fk": fk,
      "aria-pressed": pressed == null ? undefined : String(!!pressed), on: { click: onClick } }, icon(ico, 18));
    b.disabled = !!disabled;
    return b;
  };
  const method = fs.thermo.model + (fs.thermo.mixing ? " + gE (MHV1)" : "") + (["PR", "SRK"].includes(fs.thermo.model) || fs.thermo.vapour === "ideal" ? "" : ` + ${fs.thermo.vapour}`);
  // the Design specs are a main view of their own: the canvas's Design specs tab in the new layout (openTab), the
  // canvas itself in the classic one (decision 2026-12-02-02)
  const setupBtn = (ico, label, page, fk, title) => {
    if (page === "design" && openTab) {
      return smallButton({ ico, label, fk, title, pressed: ui.canvasTab === "design", onClick: () => { openTab("design"); set({}); } });
    }
    const b = smallButton({ ico, label, fk, title, pressed: !f.sel && (f.setup ?? "components") === page, onClick: () => { f.sel = null; f.setup = page; set({}); } });
    return b;
  };
  const blockBtn = type => {
    const b = smallButton({ ico: type === "flash" ? "drum" : REACTORS.includes(type) ? "reactor" : type, label: LABEL[type].replace(" reactor", ""), fk: `fs-add-${type}`,
      title: ready ? `Place a ${LABEL[type].toLowerCase()}: ${HINT[type]}` : "Choose the components first", onClick: place(type) });
    b.disabled = !ready;
    return b;
  };
  const energyBtn = (() => {
    const q = smallButton({ ico: "energy", label: "Energy feed", fk: "fs-add-energy",
      title: ready ? "Place an energy feed: a given duty (+ heat in, − heat out). Drag it onto a heater/cooler or a flash drum: the block then calculates its outlet from it." : "Choose the components first",
      onClick: () => { const r = placeEnergyFeed(fs); f.sel = { kind: "energy", id: r.id }; set({ flowsheet: r.fs }); } });
    q.disabled = !ready;
    return q;
  })();
  const blocks = PALETTE.filter(type => !REACTORS.includes(type) && !SEPARATORS.includes(type));
  feedSel(f, fs);
  const selName = !f.sel ? "" : f.sel.kind === "block" ? blockName(fs.blocks.find(x => x.id === f.sel.id)) ?? f.sel.id
    : f.sel.kind === "energy" ? f.sel.id : streamName(fs.streams.find(x => x.id === f.sel.id)) ?? f.sel.id;
  const nUndo = history?.undo.length ?? 0, nRedo = history?.redo.length ?? 0;
  const tools = group("Edit, view and solve", h("div", { class: "fa-rows2 fa-tools" },
    iconBtn({ ico: "undo", label: nUndo ? `Undo (Ctrl + Z); ${nUndo} can be undone` : "Undo: nothing yet", fk: "fs-undo", disabled: !nUndo, onClick: () => step("undo") }),
    iconBtn({ ico: "redo", label: nRedo ? "Redo (Ctrl + Y)" : "Redo: nothing to redo", fk: "fs-redo", disabled: !nRedo, onClick: () => step("redo") }),
    iconBtn({ ico: "plus", label: "Zoom in (Ctrl + mouse wheel)", fk: "fs-zoom-in", onClick: () => { f.zoom = Math.min(3, (f.zoom ?? 1) * 1.25); set({}); } }),
    iconBtn({ ico: "minus", label: "Zoom out (Ctrl + mouse wheel)", fk: "fs-zoom-out", onClick: () => { f.zoom = Math.max(0.4, (f.zoom ?? 1) / 1.25); set({}); } }),
    iconBtn({ ico: "search", label: `Fit the whole drawing (now ${Math.round((f.zoom ?? 1) * 100)} %)`, fk: "fs-zoom-fit", onClick: () => {
      // the zoom that shows the whole drawing in the box (at most 100 %), from the top left
      const v = f.view, W = v?.wrap?.clientWidth ?? 0, H = Math.max(v?.wrap?.clientHeight ?? 0, 320);
      f.zoom = W > 0 ? Math.max(0.4, Math.min(1, (W - 4) / v.w, (H - 4) / v.h)) : 1;
      f.scroll = { left: 0, top: 0 }; set({});
    } }),
    iconBtn({ ico: "trash", label: f.sel ? `Delete ${selName} (Delete key)` : "Delete: select a block or a stream first", fk: "fs-delete", disabled: !f.sel, onClick: () => deleteSelected(state, set, ui) }),
    smallButton({ ico: "solve", label: "Solve", fk: "fs-solve", title: "Calculate the flowsheet now", onClick: () => solveNow(state, ui, set) }),
    smallButton({ ico: "check", label: "On change", pressed: f.auto, fk: "fs-auto",
      title: "Solve on change: recalculate whenever the flowsheet is complete and changes", onClick: () => { f.auto = !f.auto; set({}); } })));
  tools.classList.add("fa-push");
  return [
    group("Setup", rows2(
      setupBtn("flask", `Components${ready ? ` (${fs.components.length})` : ""}`, "components", "fs-setup", "1. Choose the components of the simulation (and see the status of the flowsheet)"),
      setupBtn("cubic", `Method: ${method}`, "method", "fs-method", "2. The property method of the whole flowsheet, and the recycle solver"),
      setupBtn("spark", `Reactions${fs.reactions?.length ? ` (${fs.reactions.length})` : ""}`, "reactions", "fs-reactions", "3. The reactions of the process, written once for every reactor: stoichiometry, balance check, heat of reaction and K"),
      setupBtn("gauge", `Design specs${fs.designSpecs?.length ? ` (${fs.designSpecs.length})` : ""}`, "design", "fs-design", "4. Design specifications: vary an input to meet a target"))),
    group(blocksLabel, rows2(blockBtn("feed"), energyBtn, ...blocks.filter(t => t !== "feed").map(blockBtn), (() => {
      // one button for the separators (proposal 0015, Part I, section 4: "In one Separator button, so the palette stays
      // short"), as the Reactor button
      const open = !!f.separatorMenu;
      const b = smallButton({ ico: "separator", label: "Separator", fk: "fs-add-separators", pressed: open,
        title: ready ? "Place a separator: flash drum, component separator, membrane, extraction, evaporator or crystallizer" : "Choose the components first", onClick: () => { f.separatorMenu = !open; f.reactorMenu = false; set({}); } });
      b.disabled = !ready;
      b.setAttribute("aria-haspopup", "menu");
      return h("div", { class: "fa-menu-wrap" }, b, open && ready ? h("div", { class: "fa-menu", role: "menu" }, ...SEPARATORS.map(t =>
        h("button", { type: "button", role: "menuitem", class: "fa-menu-item", "data-fk": `fs-add-${t}`, title: HINT[t],
          on: { click: () => { f.separatorMenu = false; place(t)(); } } }, h("b", {}, t === "separator" ? "Component separator" : LABEL[t]), h("span", {}, SEPARATOR_LINE[t])))) : null);
    })())),
    // the blocks still to come: one locked button, with what they are in its tooltip
    group("Reactors", rows2((() => {
      // one button; its menu lists the reactor types (the maintainer, 2026-10-28: "the blocks ... seems crowded")
      const open = !!f.reactorMenu;
      const b = smallButton({ ico: "reactor", label: "Reactor", fk: "fs-add-reactor", pressed: open,
        title: ready ? "Place a reactor: choose its type" : "Choose the components first", onClick: () => { f.reactorMenu = !open; f.separatorMenu = false; set({}); } });
      b.disabled = !ready;
      b.setAttribute("aria-haspopup", "menu");
      return h("div", { class: "fa-menu-wrap" }, b, open && ready ? h("div", { class: "fa-menu", role: "menu" }, ...REACTORS.map(t =>
        h("button", { type: "button", role: "menuitem", class: "fa-menu-item", "data-fk": `fs-add-${t}`, title: HINT[t],
          on: { click: () => { f.reactorMenu = false; place(t)(); } } }, h("b", {}, LABEL[t]), h("span", {}, REACTOR_LINE[t])))) : null);
    })(), (() => {
      const b = smallButton({ ico: "lock", label: "Later", title: COMING.map(c => `${c.label}: ${c.note}`).join("; "), fk: "fs-soon", disabled: true, onClick: () => {} });
      b.classList.add("is-locked");
      return b;
    })())),
    tools,
  ];
}

// ---------------------------------------------------------------------------------------
// Inputs panel

function numberField(label, value, onCommit, { id, uid, unit, placeholder, title } = {}) {
  const inp = h("input", { type: "text", inputmode: "decimal", id: `fa-fs-${id}-${uid}`, value: value ?? "", placeholder: placeholder ?? "", style: "width:7em", title,
    "data-fk": `fs-field-${id}`, on: { change: ev => { if (onCommit(ev.target.value.trim()) === false) ev.target.value = value ?? ""; } } });
  return h("label", { class: "fa-field", for: inp.id }, h("span", {}, label, unit ? h("small", {}, unit) : null), inp);
}
const sumOf = o => Object.values(o ?? {}).reduce((a, v) => a + Number(v), 0);
const num = t => { if (t === "") return null; const v = Number(String(t).replace(",", ".")); return Number.isFinite(v) ? v : undefined; };
const segRow = (label, choices, current, onPick, fk) => h("div", { class: "fug-seg fa-seg", role: "group", "aria-label": label },
  ...choices.map(([v, text]) => h("button", { type: "button", "aria-pressed": String(current === v), "data-fk": `${fk}-${v}`, on: { click: () => onPick(v) } }, text)));

function dofBadge(st) {
  if (!st) return null;
  if (st.ok) return h("div", { class: "fa-dof is-ok", role: "status" }, icon("check", 14), `Fully specified${st.needed ? ` (${st.given} of ${st.needed})` : ""}`);
  return h("div", { class: "fa-dof is-bad", role: "status" }, withoutKeys(st.message.replace(/^[^:]+: /, "")));
}

/** The sections of the Inputs panel. env: { state, set, ui, uid, inputsSection } */
export function flowsheetInputs(env) {
  enter(env.state);
  const f = ensureUi(env.ui);
  const note = f.note; f.note = "";
  const secs = inputsFor(env);
  return note ? [warning(note, { attrs: { role: "note" } }), ...secs] : secs;
}

function inputsFor({ state, set, ui, uid, inputsSection }) {
  const f = ensureUi(ui), fs = state.flowsheet, u = state.units;
  let st = null;
  try { st = flowsheetDocStatus(usedReactions(fs), userOverlay(state)); } catch { /* shown on the canvas */ }
  const put = next => set({ flowsheet: next });
  feedSel(f, fs);
  const back = h("button", { type: "button", class: "fa-mini", "data-fk": "fs-back", on: { click: () => { f.sel = null; set({}); } } }, icon("chevronUp", 14), "Setup and status");
  if (f.sel?.kind === "energy") {
    const secs = energyInputs({ fs, f, put, set, inputsSection, uid, back });
    if (secs) return secs;
    f.sel = null;
  }
  const sel = f.sel && (f.sel.kind === "block" ? fs.blocks.find(b => b.id === f.sel.id) : fs.streams.find(s => s.id === f.sel.id));
  if (!sel) { f.sel = null; return setupSections({ state, set, ui, uid, inputsSection, st }); }
  // a feed stream: the stream, then its flows and state (kept in its Feed block, which is not drawn)
  const feed = f.sel.kind === "stream" ? feedOf(fs, sel.id) : null;
  if (f.sel.kind === "stream" && !feed) return withPh(streamSections({ fs, put, sel, f, inputsSection, back, set }), { fs, put, sel, f, inputsSection, set, uid });
  const b = feed ?? sel, bst = st?.blocks?.[b.id];
  const [streamHead, streamActions] = feed ? streamSections({ fs, put, sel, f, inputsSection, back, set, badge: dofBadge(bst) }) : [];
  const secs = [feed ? streamHead : inputsSection(`${LABEL[b.type]} ${blockName(b)}`,
    nameField(b, `${LABEL[b.type].toLowerCase()} ${b.id}`, v => put(setBlockLabel(fs, b.id, v))), dofBadge(bst))];
  const spec = b.spec ?? {};
  const setS = patch => put(setSpec(fs, b.id, patch));
  // the block's last solved result: rating keeps the area and U of its design
  const done = f.cache?.result?.blocks?.[b.id] ?? null;
  const T = (key, label = "Temperature") => numberField(label, spec[key] == null ? "" : String(+tToDisplay(spec[key], u).toFixed(3)),
    t => { if (t === "") return setS({ [key]: null }); const v = parseT(t, u); if (v == null) return false; setS({ [key]: v }); }, { id: `${b.id}-${key}`, uid, unit: tLabel(u) });
  const P = (key, label = "Pressure") => numberField(label, spec[key] == null ? "" : fmtShort(pToDisplay(spec[key], u), 6),
    t => { if (t === "") return setS({ [key]: null }); const v = parseP(t, u); if (v == null) return false; setS({ [key]: v }); }, { id: `${b.id}-${key}`, uid, unit: u.P });
  const plain = (key, label, unit, ph) => numberField(label, spec[key] == null ? "" : String(spec[key]),
    t => { const v = num(t); if (v === undefined) return false; setS({ [key]: v }); }, { id: `${b.id}-${key}`, uid, unit, placeholder: ph });
  /** Choose which two (or one) state variables are given: keeps their values, drops the others. */
  const modeSeg = (modes, keys) => {
    const cur = modes.find(([m]) => m.split("+").every(k => spec[k] != null) && keys.filter(k => !m.split("+").includes(k)).every(k => spec[k] == null))?.[0]
      ?? f.mode?.[b.id] ?? null;
    return segRow("Specification", modes.map(([m, l]) => [m, l]), cur, m => {
      const want = m.split("+");
      f.mode = { ...(f.mode ?? {}), [b.id]: m };   // before the redraw, which shows this mode's fields
      setS(Object.fromEntries(keys.map(k => [k, want.includes(k) ? spec[k] ?? null : null])));
    }, `fs-mode-${b.id}`);
  };
  const shown = (modes, keys) => {
    const cur = modes.find(([m]) => m.split("+").every(k => spec[k] != null))?.[0] ?? f.mode?.[b.id] ?? modes[0][0];
    return cur.split("+");
  };
  const fieldFor = key => key === "T_K" ? T("T_K") : key === "P_kPa" ? P("P_kPa") : key === "VF" ? plain("VF", "Vapour fraction", "mol/mol", "0 to 1")
    : key === "duty_kW" ? numberField("Duty", spec.duty_kW == null ? "" : String(+dutyToDisplay(spec.duty_kW, u).toPrecision(8)),
      t => { const v = num(t); if (v === undefined) return false; setS({ duty_kW: v == null ? null : dutyFromDisplay(v, u) }); }, { id: `${b.id}-duty_kW`, uid, unit: u.duty ?? "kW", placeholder: "+ heat in" })
    // a feed given by P and its total enthalpy flow (in the duty unit, the reference of the stream table) or entropy flow
    : key === "H_kW" ? numberField("Enthalpy flow", spec.H_kW == null ? "" : String(+dutyToDisplay(spec.H_kW, u).toPrecision(10)),
      t => { const v = num(t); if (v === undefined) return false; setS({ H_kW: v == null ? null : dutyFromDisplay(v, u) }); }, { id: `${b.id}-H_kW`, uid, unit: u.duty ?? "kW", placeholder: "total of the feed" })
    : key === "S_kW_K" ? plain("S_kW_K", "Entropy flow", "kW/K", "total of the feed") : null;

  if (b.type === "feed") {
    const mass = spec.flow_kg_h != null;
    const key = mass ? "flow_kg_h" : "flow_kmol_h";
    const flows = spec[key] ?? {};
    // salts, acids and caustic are bought and measured in % by mass: a total and percentages, kept as the flows in kg/h
    const pct = mass && f.pct?.[b.id] && percentFeeds(fs.components) ? (sumOf(flows) > 0 ? percentOf(flows) : f.pct[b.id]) : null;
    const typed = p => { let next; try { next = flowsFromPercent(p); } catch (e) { f.note = e.message; set({}); return false; } f.pct = { ...f.pct, [b.id]: p }; setS({ flow_kg_h: next ?? {} }); };
    secs.push(inputsSection("Flows",
      segRow("Flow unit", [["kmol_h", "kmol/h"], ["kg_h", "kg/h"], ...(percentFeeds(fs.components) ? [["pct", "kg/h and %"]] : [])], pct ? "pct" : mass ? "kg_h" : "kmol_h", v => {
        f.pct = { ...f.pct, [b.id]: v === "pct" ? percentOf(mass ? flows : {}) : null };
        if (v === "pct" ? mass : pct && v === "kg_h") { set({}); return; }
        if (v === "pct") { setS({ flow_kg_h: {}, flow_kmol_h: null }); return; }
        const to = v === "kg_h" ? "flow_kg_h" : "flow_kmol_h";
        if (to !== key) setS({ [to]: spec[key] ?? {}, [key]: null });
      }, `fs-funit-${b.id}`),
      ...(pct ? [numberField("Total flow", pct.total == null ? "" : String(+pct.total.toPrecision(8)), t => { const v = num(t); return v === undefined || (v != null && !(v > 0)) ? false : typed({ ...pct, total: v }); }, { id: `${b.id}-total`, uid, unit: "kg/h" }),
        ...fs.components.filter(c => c !== "water").map(c => numberField(nameOf(c), pct.percent[c] == null ? "" : String(pct.percent[c]), t => { const v = num(t); if (v === undefined || (v != null && !(v >= 0))) return false;
          const percent = { ...pct.percent, [c]: v }; if (!v) delete percent[c]; return typed({ ...pct, percent }); }, { id: `${b.id}-w-${c}`, uid, unit: "% by mass", placeholder: "0" })),
        h("p", { class: "fa-in-hint" }, "Water is the rest up to 100 %.")] : fs.components.map(c => numberField(nameOf(c), flows[c] == null ? "" : String(flows[c]), t => {
        const v = num(t); if (v === undefined || (v != null && v < 0)) return false;
        const next = { ...flows }; if (v == null) delete next[c]; else next[c] = v;
        setS({ [key]: next });
      }, { id: `${b.id}-f-${c}`, uid, unit: mass ? "kg/h" : "kmol/h", placeholder: "0" })))));
    const modes = [["T_K+P_kPa", "T, P"], ["P_kPa+H_kW", "P, H"], ["P_kPa+S_kW_K", "P, S"], ["P_kPa+VF", "P, VF"], ["T_K+VF", "T, VF"]];
    const fk = ["T_K", "P_kPa", "VF", "H_kW", "S_kW_K"];
    secs.push(inputsSection("State", modeSeg(modes, fk), ...shown(modes, fk).map(fieldFor),
      h("p", { class: "fa-in-hint" }, "P, H and P, S: the total enthalpy or entropy flow of the feed (the Enthalpy column of the stream table, with the same reference); the temperature and the phases follow.")));
  } else if (b.type === "flash" && energyOf(fs, b.id)?.role === "in") {
    secs.push(inputsSection("Conditions", P("P_kPa"), h("p", { class: "fa-in-hint" }, `The duty comes from the energy stream ${energyOf(fs, b.id).stream.id}; the drum calculates its temperature.`)));
  } else if (b.type === "heater" && energyOf(fs, b.id)?.role === "in") {
    secs.push(inputsSection("Outlet", h("p", { class: "fa-in-hint" }, `The duty comes from the energy stream ${energyOf(fs, b.id).stream.id}; the heater calculates its outlet temperature.`)),
      inputsSection("Pressure", spec.P_kPa != null ? P("P_kPa", "Outlet pressure") : P("dP_kPa", "Pressure drop"), h("p", { class: "fa-in-hint" }, "Empty pressure drop: none.")));
  } else if (b.type === "flash") {
    const modes = [["T_K+P_kPa", "T, P"], ["P_kPa+duty_kW", "P, Q"], ["P_kPa+VF", "P, VF"], ["T_K+VF", "T, VF"]];
    secs.push(inputsSection("Conditions", modeSeg(modes, ["T_K", "P_kPa", "VF", "duty_kW"]), ...shown(modes, ["T_K", "P_kPa", "VF", "duty_kW"]).map(fieldFor),
      h("p", { class: "fa-in-hint" }, "P and Q = 0: an adiabatic drum.")));
  } else if (b.type === "heater" && spec.A_m2 != null) {
    secs.push(inputsSection("Rating",
      usesTubes(spec.sizing?.U) ? h("p", { class: "fa-in-hint" }, `Area: ${fmtShort(spec.A_m2, 4)} m², the outer surface of the tubes (Sizing below). The outlet follows from it.`) : plain("A_m2", "Area of the exchanger", "m²"),
      usesTubes(spec.sizing?.U) ? null : h("p", { class: "fa-in-hint" }, "The area and U of the design are kept (Sizing below); the outlet follows from them. Change the area to rate another exchanger."),
      backToDesign(spec, setS, b.id)),
      dropUsed(spec.sizing?.U, "process") ? inputsSection("Pressure", h("p", { class: "fa-in-hint" }, "Pressure drop: calculated in the tubes (Sizing below).")) : inputsSection("Pressure", spec.P_kPa != null ? P("P_kPa", "Outlet pressure") : P("dP_kPa", "Pressure drop"), h("p", { class: "fa-in-hint" }, "Empty pressure drop: none.")));
  } else if (b.type === "heater") {
    const modes = [["T_K", "T"], ["duty_kW", "Duty"], ["VF", "VF"], ["T_K+VF", "T, VF"]];
    const keys = shown(modes, ["T_K", "duty_kW", "VF"]);
    secs.push(inputsSection("Outlet", modeSeg(modes, ["T_K", "duty_kW", "VF"]), ...keys.map(fieldFor)));
    if (dropUsed(spec.sizing?.U, "process") && spec.P_kPa == null) secs.push(inputsSection("Pressure", h("p", { class: "fa-in-hint" }, "Pressure drop: calculated in the tubes (Sizing below).")));
    else if (!(keys.includes("T_K") && keys.includes("VF"))) {
      secs.push(inputsSection("Pressure", spec.P_kPa != null ? P("P_kPa", "Outlet pressure") : P("dP_kPa", "Pressure drop"),
        h("button", { type: "button", class: "fa-mini", "data-fk": `fs-pmode-${b.id}`, on: { click: () => setS(spec.P_kPa != null ? { P_kPa: null } : { dP_kPa: null, P_kPa: 101.325 }) } },
          spec.P_kPa != null ? "Give a pressure drop instead" : "Give the outlet pressure instead"),
        h("p", { class: "fa-in-hint" }, "Empty pressure drop: none.")));
    }
  } else if (b.type === "column" && ["absorber", "stripper"].includes(spec.configuration)) {
    // the absorber and the stripper (proposal 0015, M3, step 7): the rigorous engine without a condenser; a stripper may
    // have a reboiler, with one specification; heat added to chosen stages (intercoolers)
    const ions = isIonMethod(fs, b), stripper = spec.configuration === "stripper", reb = stripper && spec.reboiler === "partial";
    const SSPEC = [["boilup_ratio", "Boil-up ratio", "V / B"], ["bottoms_kmol_h", "Bottom liquid flow", "kmol/h"], ["distillate_kmol_h", "Top gas flow", "kmol/h"], ["reboiler_duty_kW", "Reboiler duty", u.duty ?? "kW"]];
    const key = SSPEC.map(r => r[0]).find(k => spec[k] != null) ?? "boilup_ratio", row = SSPEC.find(r => r[0] === key), duty = key.endsWith("_kW");
    const nIn = (streamsOf(fs, b.id).in ?? []).length;
    const fsVal = Array.isArray(spec.feed_stage) ? spec.feed_stage.join(", ") : spec.feed_stage == null ? "" : String(spec.feed_stage);
    const dutiesVal = (spec.stage_duties_kW ?? []).map(d => `${d.stage}: ${+dutyToDisplay(d.duty_kW, u).toPrecision(8)}`).join(", ");
    secs.push(inputsSection(stripper ? "Stripper (stage by stage)" : "Absorber (stage by stage)",
      columnConfigurationRow(b, spec, setS, done),
      numberField("Stages", spec.stages == null ? "" : String(spec.stages), t => { const v = num(t); if (v === undefined || (v != null && !(Number.isInteger(v) && v >= 2))) return false; setS({ stages: v }); },
        { id: `${b.id}-stages`, uid, unit: "1 the top", placeholder: "8" }),
      numberField(nIn > 1 ? "Feed stages" : "Feed stage", fsVal, t => {
        if (t === "") return setS({ feed_stage: null });
        const v = t.split(/[,;\s]+/).filter(Boolean).map(Number);
        if (!v.every(k => Number.isInteger(k) && k >= 1)) return false;
        setS({ feed_stage: v.length === 1 ? v[0] : v });
      }, { id: `${b.id}-feed_stage`, uid, unit: nIn > 1 ? "one per feed, in order" : "from the top", placeholder: nIn > 1 ? `1, ${spec.stages ?? "N"}` : "1" }),
      inletList(fs, b, spec, setS, { ends: true }),
      ...(stripper ? [segRow("Reboiler", [["none", "None (stripping gas)"], ["partial", "Reboiler"]], reb ? "partial" : "none",
        v => setS(v === "partial" ? { reboiler: "partial", boilup_ratio: spec.boilup_ratio ?? 0.25 } : { reboiler: null, ...Object.fromEntries(SSPEC.map(r => [r[0], null])) }), `fs-reboiler-${b.id}`)] : []),
      ...(reb ? [selectField("Specification", SSPEC.map(r => [r[0], r[1]]), key, v => setS({ [key]: null, [v]: spec[key] ?? null }), `fs-sspec-${b.id}`, uid),
        numberField(row[1], spec[key] == null ? "" : duty ? String(+dutyToDisplay(spec[key], u).toPrecision(8)) : String(spec[key]),
          t => { const v = num(t); if (v === undefined || (v != null && !(v > 0))) return false; setS({ [key]: v == null ? null : duty ? dutyFromDisplay(v, u) : v }); },
          { id: `${b.id}-${key}`, uid, unit: row[2] })] : []),
      numberField("Heat added to stages", dutiesVal, t => {
        if (t.trim() === "") return setS({ stage_duties_kW: null });
        const list = t.split(/[,;]+/).map(x => x.trim()).filter(Boolean).map(x => x.split(/[:=\s]+/).map(Number));
        if (!list.every(p => p.length === 2 && Number.isInteger(p[0]) && p[0] >= 1 && Number.isFinite(p[1]))) return false;
        setS({ stage_duties_kW: list.map(([st, q]) => ({ stage: st, duty_kW: dutyFromDisplay(q, u) })) });
      }, { id: `${b.id}-stage_duties`, uid, unit: `stage: ${u.duty ?? "kW"}, …`, placeholder: "4: -100" }),
      ...(ions ? [ionsRow(b, spec, setS)] : []),
      P("P_kPa", "Column pressure"),
      selectField("Property method of the column", [["", "The flowsheet's"], ["NRTL", "NRTL"], ["UNIQUAC", "UNIQUAC"], ["MOD-UNIFAC-2", "Modified UNIFAC 2.0"], ["ideal", "Ideal solution"], ["PR", "Peng–Robinson"], ["SRK", "SRK"], ...MHV1_CHOICES, ...ION_CHOICES],
        equationValue(spec.method?.model ?? "", spec.method?.mixing) , v => setS({ method: columnMethod(v, spec.method) }), `fs-cmethod-${b.id}`, uid)),
      restartSection({ state, ui, set, inputsSection, b }));
  } else if (b.type === "column" && spec.mode === "rigorous") {
    // the rigorous column (proposal 0015, M2a): stages, the feed stage, two specifications from six
    // proposal 0026: with the vapour + liquid condenser the reflux ratio is over the liquid distillate (L1 / U1) and the
    // distillate flow is both distillates (U1 + V1), as the engine defines them
    const vl = spec.condenser === "vapour_liquid";
    // proposal 0029: the reflux flow, the distillate's share of the feed, and (not with the vapour + liquid condenser,
    // whose temperature is its own specification, nor the decanter) the condenser's and the reboiler's temperatures
    const RSPEC = [["reflux_ratio", "Reflux ratio", vl ? "L / liquid distillate" : "L / D"], ["boilup_ratio", "Boil-up ratio", "V / B"], ["distillate_kmol_h", vl ? "Distillate flow (liquid + vapour)" : "Distillate flow", "kmol/h"],
      ["bottoms_kmol_h", "Bottoms flow", "kmol/h"], ["condenser_duty_kW", "Condenser duty (removed)", u.duty ?? "kW"], ["reboiler_duty_kW", "Reboiler duty", u.duty ?? "kW"],
      ["reflux_kmol_h", "Reflux flow", "kmol/h"], ["distillate_to_feed", "Distillate share of the feed", "D / F, 0 to 1"],
      ...(vl || spec.condenser === "decanter" ? [] : [["condenser_T_K", "Condenser temperature", tLabel(u)]]), ["reboiler_T_K", "Reboiler temperature", tLabel(u)]];
    // leaving the vapour + liquid condenser (another condenser, the shortcut, an absorber) also removes its vapour
    // distillate's stream and its own specification (setCondenser)
    // (it refuses when that stream goes to a unit: the note says so)
    const toCondenser = (v, patch) => { try { put(setCondenser(fs, b.id, v, patch)); } catch (e) { f.note = e.message; set({}); } };
    const setSc = patch => (vl && "condenser" in patch && patch.condenser !== "vapour_liquid" ? toCondenser(patch.condenser ?? "total", patch) : setS(patch));
    // milestone M2b: a decanter returns one liquid entirely, so it takes one specification, not the reflux or the
    // condenser duty
    const vll = spec.phases === "VLL", decanter = vll && spec.condenser === "decanter";
    const allowed = decanter ? RSPEC.filter(r => !["reflux_ratio", "condenser_duty_kW", "reflux_kmol_h"].includes(r[0])) : RSPEC;
    const given = allowed.map(r => r[0]).filter(k => spec[k] != null);
    // milestone M4: a design specification (a purity, a recovery, a component's flow, a stage temperature) takes the
    // place of a ratio, a flow or a duty; a side draw without a flow adds one specification
    const sideDraws = Array.isArray(spec.side_draws) ? spec.side_draws : [];
    const design = Array.isArray(spec.specifications) ? spec.specifications : [];
    const DESIGN = [["purity", "Purity of a product"], ["recovery", "Recovery of a component"], ["component_flow", "Flow of a component in a product"], ["stage_temperature", "Temperature of a stage"],
      ["component_ratio", "Ratio of two components in a product"], ["flow_ratio", "Ratio of two flows"]];
    const slots = (decanter ? 1 : 2) + sideDraws.filter(d => d.flow_kmol_h == null && d.share == null).length;
    const nClassic = Math.max(0, slots - design.length);
    const defaults = (decanter ? ["distillate_kmol_h", "boilup_ratio"] : ["reflux_ratio", "distillate_kmol_h", "boilup_ratio"]).filter(k => !given.includes(k) && !(k === "distillate_kmol_h" && given.includes("bottoms_kmol_h")));
    const pick = [...given, ...defaults].slice(0, nClassic);
    const slotName = k => (slots === 1 ? "Specification" : `Specification ${k + 1}`);
    const kindOptions = except => [...allowed.filter(r => !pick.includes(r[0]) || r[0] === except).map(r => [r[0], r[1]]), ...DESIGN];
    const first = fs.components[0];
    const newDesign = kind => (kind === "stage_temperature" ? { kind, stage: Math.max(2, (spec.stages ?? 20) - 1) } : kind === "component_flow" ? { kind, product: "distillate", component: first }
      : kind === "component_ratio" ? { kind, product: "distillate", component: first, relative_to: fs.components[1] ?? first, value: 10 }
        : kind === "flow_ratio" ? { kind, numerator: "distillate", denominator: "feed", value: 0.5 } : { kind, product: "distillate", component: first, value: kind === "purity" ? 0.95 : 0.99 });
    const setDesign = list => ({ specifications: list.length ? list : null });
    const specField = slot => {
      const key = pick[slot], row = RSPEC.find(r => r[0] === key);
      const duty = key.endsWith("_kW"), temp = key.endsWith("_T_K");
      return [selectField(slotName(slot), kindOptions(key), key,
        v => setS(DESIGN.some(d => d[0] === v) ? { [key]: null, ...setDesign([...design, newDesign(v)]) } : { [key]: null, [v]: key.endsWith("_T_K") === v.endsWith("_T_K") ? spec[key] ?? null : null }), `fs-rspec${slot}-${b.id}`, uid),
      temp
        ? numberField(row[1], spec[key] == null ? "" : String(+tToDisplay(spec[key], u).toFixed(3)), t => { if (t === "") return setS({ [key]: null }); const v = parseT(t, u); if (v == null || !(v > 0)) return false; setS({ [key]: v }); }, { id: `${b.id}-${key}`, uid, unit: row[2] })
        : numberField(row[1], spec[key] == null ? "" : duty ? String(+dutyToDisplay(spec[key], u).toPrecision(8)) : String(spec[key]),
          t => { const v = num(t); if (v === undefined || (v != null && !(v > 0 && (key !== "distillate_to_feed" || v < 1)))) return false; setS({ [key]: v == null ? null : duty ? dutyFromDisplay(v, u) : v }); },
          { id: `${b.id}-${key}`, uid, unit: row[2] })];
    };
    const comps = fs.components.map(c => [c, nameOf(c)]);
    const products = [["distillate", vl ? "Liquid distillate" : "Distillate"], ...(vl ? [["vapour_distillate", "Vapour distillate"]] : []), ["bottoms", "Bottoms"], ...sideDraws.map((_, k) => [`side_draw:${k + 1}`, `Side draw ${k + 1}`])];
    const designField = k => {
      const d = design[k], slot = nClassic + k, id = `${b.id}-dspec${k}`;
      const put1 = patch => { const next = { ...d, ...patch }; for (const key of Object.keys(next)) if (next[key] == null) delete next[key]; setS(setDesign(design.map((q, e) => (e === k ? next : q)))); };
      const number = (label, key, unit, ok, ph) => numberField(label, d[key] == null ? "" : String(d[key]), t => { const v = num(t); if (v === undefined || (v != null && !ok(v))) return false; put1({ [key]: v }); }, { id: `${id}-${key}`, uid, unit, placeholder: ph });
      const kind = selectField(slotName(slot), [...kindOptions(null), ...(DESIGN.some(q => q[0] === d.kind) ? [] : [[d.kind, d.kind]])], d.kind, v => {
        const rest = design.filter((_, e) => e !== k);
        if (DESIGN.some(q => q[0] === v)) return setS(setDesign(design.map((q, e) => (e === k ? newDesign(v) : q))));
        // back to a ratio, a flow or a duty, with a starting value to change
        setS({ ...setDesign(rest), [v]: v === "reflux_ratio" ? +(done?.state?.reflux_ratio ?? 2).toPrecision(4) : v === "boilup_ratio" ? +(done?.state?.boilup_ratio ?? 2).toPrecision(4)
          : v === "distillate_kmol_h" ? (done?.state?.D_kmol_h != null ? +done.state.D_kmol_h.toPrecision(4) : null) : v === "bottoms_kmol_h" ? (done?.state?.B_kmol_h != null ? +done.state.B_kmol_h.toPrecision(4) : null)
            : v === "condenser_duty_kW" ? (done?.state?.condenser_kW != null ? +done.state.condenser_kW.toPrecision(4) : null) : (done?.state?.reboiler_kW != null ? +done.state.reboiler_kW.toPrecision(4) : null) });
      }, `fs-dspec${k}-${b.id}`, uid);
      if (d.kind === "stage_temperature") {
        return [kind, number("Stage", "stage", "from the top", v => Number.isInteger(v) && v >= 1, "12"),
          numberField("Temperature", d.T_K == null ? "" : String(+tToDisplay(d.T_K, u).toFixed(3)), t => { if (t === "") return put1({ T_K: null }); const v = parseT(t, u); if (v == null) return false; put1({ T_K: v }); }, { id: `${id}-T`, uid, unit: tLabel(u) })];
      }
      if (d.kind === "flow_ratio") {
        // proposal 0029: the ratio of two of the column's flows
        const FLOWS = [["reflux", "Reflux"], ["distillate", "Distillate"], ...(vl ? [["vapour_distillate", "Vapour distillate"]] : []), ["bottoms", "Bottoms"], ["boilup", "Boil-up (the reboiler's vapour)"], ["feed", "Feed"], ...sideDraws.map((_, e) => [`side_draw:${e + 1}`, `Side draw ${e + 1}`])];
        const val = t => (typeof t === "object" && t ? `side_draw:${t.draw ?? 1}` : t ?? "distillate");
        const back = v => (v.startsWith("side_draw:") ? { flow: "side_draw", draw: Number(v.split(":")[1]) } : v);
        return [kind, selectField("Flow", FLOWS, val(d.numerator), v => put1({ numerator: back(v) }), `fs-dspec${k}-num-${b.id}`, uid),
          selectField("Over", FLOWS, val(d.denominator ?? "feed"), v => put1({ denominator: back(v) }), `fs-dspec${k}-den-${b.id}`, uid),
          number("Ratio", "value", "flow over flow", v => v > 0, "0.5")];
      }
      const where = selectField("In", products, d.product === "side_draw" ? `side_draw:${d.draw ?? 1}` : d.product ?? "distillate",
        v => put1(v.startsWith("side_draw:") ? { product: "side_draw", draw: Number(v.split(":")[1]) } : { product: v, draw: null }), `fs-dspec${k}-in-${b.id}`, uid);
      const comp = selectField("Component", comps, d.component ?? first, v => put1({ component: v }), `fs-dspec${k}-comp-${b.id}`, uid);
      if (d.kind === "component_flow") {
        // (the unit chosen for an empty field is kept in the view's state: the specification holds one flow key)
        const mk = `${id}-mass`, mass = d.flow_kg_h != null || (d.flow_kmol_h == null && !!f.mode?.[mk]);
        return [kind, comp, where, selectField("Flow in", [["mole", "kmol/h"], ["mass", "kg/h"]], mass ? "mass" : "mole", v => {
          f.mode = { ...(f.mode ?? {}), [mk]: v === "mass" };
          put1(v === "mass" ? { flow_kg_h: d.flow_kmol_h ?? null, flow_kmol_h: null } : { flow_kmol_h: d.flow_kg_h ?? null, flow_kg_h: null });
        }, `fs-dspec${k}-unit-${b.id}`, uid),
        number("Flow of the component", mass ? "flow_kg_h" : "flow_kmol_h", mass ? "kg/h" : "kmol/h", v => v > 0)];
      }
      if (d.kind === "component_ratio") {
        return [kind, comp, selectField("Over", comps, d.relative_to ?? fs.components[1] ?? first, v => put1({ relative_to: v }), `fs-dspec${k}-rel-${b.id}`, uid), where,
          selectField("Ratio by", [["mole", "Mole"], ["mass", "Mass"]], d.basis ?? "mole", v => put1({ basis: v === "mole" ? null : v }), `fs-dspec${k}-basis-${b.id}`, uid),
          number("Ratio", "value", "the first over the second", v => v > 0, "10")];
      }
      return [kind, comp, where,
        ...(d.kind === "purity" ? [selectField("Fraction by", [["mole", "Mole"], ["mass", "Mass"]], d.basis ?? "mole", v => put1({ basis: v === "mole" ? null : v }), `fs-dspec${k}-basis-${b.id}`, uid)] : []),
        number(d.kind === "purity" ? `${(d.basis ?? "mole") === "mass" ? "Mass" : "Mole"} fraction` : "Recovery", "value", d.kind === "purity" ? "0 to 1" : "share of its feed, 0 to 1", v => v > 0 && v < 1, d.kind === "purity" ? "0.95" : "0.99")];
    };
    const sideDrawRows = sideDraws.flatMap((d, k) => {
      const putD = patch => { const next = { ...d, ...patch }; for (const key of Object.keys(next)) if (next[key] == null) delete next[key]; setS({ side_draws: sideDraws.map((q, e) => (e === k ? next : q)) }); };
      return [h("div", { class: "fa-in-actions" }, h("strong", {}, `Side draw ${k + 1}`),
        h("button", { type: "button", class: "fa-mini", "data-fk": `fs-rmside${k}-${b.id}`, "aria-label": `Remove side draw ${k + 1}`, on: { click: () => { try { put(removeSideDraw(fs, b.id, k)); } catch (e) { f.note = e.message; set({}); } } } }, icon("trash", 14), "Remove")),
      numberField("From stage", d.stage == null ? "" : String(d.stage), t => { const v = num(t); if (v == null || !(Number.isInteger(v) && v >= 2)) return false; putD({ stage: v }); }, { id: `${b.id}-side${k}-stage`, uid, unit: "between the condenser and the reboiler" }),
      segRow(`Side draw ${k + 1}`, [["liquid", "Liquid"], ["vapour", "Vapour"]], d.phase ?? "liquid", v => putD({ phase: v }), `fs-side${k}-phase-${b.id}`),
      // proposal 0029: a draw given by its flow, or by its share of the stage's liquid or vapour
      segRow("Given by", [["flow", "Flow"], ["share", "Share of the stage's flow"]], d.share != null ? "share" : "flow", v => putD(v === "share" ? { share: 0.1, flow_kmol_h: null } : { share: null }), `fs-side${k}-by-${b.id}`),
      d.share != null
        ? numberField("Share", String(d.share), t => { const v = num(t); if (v == null || !(v > 0 && v < 1)) return false; putD({ share: v }); }, { id: `${b.id}-side${k}-share`, uid, unit: `of the stage's ${d.phase ?? "liquid"}, 0 to 1` })
        : numberField("Flow", d.flow_kmol_h == null ? "" : String(d.flow_kmol_h), t => { const v = num(t); if (v === undefined || (v != null && !(v > 0))) return false; putD({ flow_kmol_h: v }); }, { id: `${b.id}-side${k}-flow`, uid, unit: "kmol/h; empty: found", placeholder: "found" })];
    });
    // proposal 0029: pumparounds (a liquid drawn, cooled and returned above), side heaters and coolers, subcooling
    const pumparounds = Array.isArray(spec.pumparounds) ? spec.pumparounds : [];
    const setPA = list => setS({ pumparounds: list.length ? list : null });
    const pumparoundRows = pumparounds.flatMap((q, k) => {
      const putP = patch => { const next = { ...q, ...patch }; for (const key of Object.keys(next)) if (next[key] == null) delete next[key]; setPA(pumparounds.map((e, i) => (i === k ? next : e))); };
      const byT = q.return_T_K != null;
      return [h("div", { class: "fa-in-actions" }, h("strong", {}, `Pumparound ${k + 1}`),
        h("button", { type: "button", class: "fa-mini", "data-fk": `fs-rmpa${k}-${b.id}`, "aria-label": `Remove pumparound ${k + 1}`, on: { click: () => setPA(pumparounds.filter((_, i) => i !== k)) } }, icon("trash", 14), "Remove")),
      numberField("From stage", q.from_stage == null ? "" : String(q.from_stage), t => { const v = num(t); if (v == null || !(Number.isInteger(v) && v >= 3)) return false; putP({ from_stage: v }); }, { id: `${b.id}-pa${k}-from`, uid, unit: "the liquid drawn" }),
      numberField("To stage", q.to_stage == null ? "" : String(q.to_stage), t => { const v = num(t); if (v == null || !(Number.isInteger(v) && v >= 2)) return false; putP({ to_stage: v }); }, { id: `${b.id}-pa${k}-to`, uid, unit: "above it" }),
      numberField("Flow", q.flow_kmol_h == null ? "" : String(q.flow_kmol_h), t => { const v = num(t); if (v === undefined || (v != null && !(v > 0))) return false; putP({ flow_kmol_h: v }); }, { id: `${b.id}-pa${k}-flow`, uid, unit: "kmol/h" }),
      segRow("Cooled by", [["duty", "Duty"], ["T", "Return temperature"]], byT ? "T" : "duty", v => putP(v === "T" ? { duty_kW: null, return_T_K: q.return_T_K ?? 300 } : { return_T_K: null, duty_kW: q.duty_kW ?? -100 }), `fs-pa${k}-by-${b.id}`),
      byT
        ? numberField("Return temperature", String(+tToDisplay(q.return_T_K, u).toFixed(3)), t => { const v = parseT(t, u); if (v == null || !(v > 0)) return false; putP({ return_T_K: v }); }, { id: `${b.id}-pa${k}-T`, uid, unit: tLabel(u) })
        : numberField("Heat added", q.duty_kW == null ? "" : String(+dutyToDisplay(q.duty_kW, u).toPrecision(8)), t => { const v = num(t); if (v == null || !Number.isFinite(v)) return false; putP({ duty_kW: dutyFromDisplay(v, u) }); }, { id: `${b.id}-pa${k}-Q`, uid, unit: `${u.duty ?? "kW"}, negative: removed` })];
    });
    const dutiesValR = (spec.stage_duties_kW ?? []).map(d => `${d.stage}: ${+dutyToDisplay(d.duty_kW, u).toPrecision(8)}`).join(", ");
    const heatRows = [
      ...pumparoundRows,
      h("div", { class: "fa-in-actions" }, h("button", { type: "button", class: "fa-mini", "data-fk": `fs-addpa-${b.id}`, on: { click: () => {
        const N = spec.stages ?? 20; setPA([...pumparounds, { from_stage: Math.min(N - 1, Math.max(3, Math.round(N / 3) + 2)), to_stage: Math.max(2, Math.round(N / 3)), flow_kmol_h: 10, duty_kW: -100 }]); } } }, icon("plus", 14), "Pumparound")),
      numberField("Heat added to stages", dutiesValR, t => {
        if (t.trim() === "") return setS({ stage_duties_kW: null });
        const list = t.split(/[,;]+/).map(x => x.trim()).filter(Boolean).map(x => x.split(/[:=\s]+/).map(Number));
        if (!list.every(q => q.length === 2 && Number.isInteger(q[0]) && q[0] >= 2 && Number.isFinite(q[1]))) return false;
        setS({ stage_duties_kW: list.map(([st, q]) => ({ stage: st, duty_kW: dutyFromDisplay(q, u) })) });
      }, { id: `${b.id}-stage_duties`, uid, unit: `stage: ${u.duty ?? "kW"}, …; side heaters and coolers`, placeholder: "8: -100" }),
    ];
    const nIn = (streamsOf(fs, b.id).in ?? []).length;
    const fsVal = Array.isArray(spec.feed_stage) ? spec.feed_stage.join(", ") : spec.feed_stage == null ? "" : String(spec.feed_stage);
    // the vapour + liquid condenser's own specification (proposal 0026): its temperature, the vapour distillate's flow or
    // the vapour's share of the distillate; the choice of an empty field is kept in the view's state
    const cfixKey = `${b.id}-cfix`;
    const cfix = CONDENSER_SPEC_KEYS.find(k => spec[k] != null) ?? f.mode?.[cfixKey] ?? "condenser_T_K";
    const condenserFixRows = !vl ? [] : [
      segRow("Condenser fixed by", [["condenser_T_K", "Temperature"], ["vapour_distillate_kmol_h", "Vapour flow"], ["vapour_share", "Vapour share"]], cfix, v => {
        if (v === cfix) return;
        f.mode = { ...(f.mode ?? {}), [cfixKey]: v };
        // a solved column of this condenser gives the same column with its other two values (H1 of the engine's tests)
        const s0 = done?.state?.condenser === "vapour_liquid" ? done.state : null;
        const start = !s0 ? null : v === "condenser_T_K" ? +s0.condenser_T_K.toFixed(3) : v === "vapour_distillate_kmol_h" ? +s0.D_vapour_kmol_h.toPrecision(6) : +s0.vapour_share.toPrecision(6);
        setS({ ...Object.fromEntries(CONDENSER_SPEC_KEYS.map(k => [k, null])), [v]: start });
      }, `fs-cfix-${b.id}`),
      cfix === "condenser_T_K"
        ? numberField("Condenser temperature", spec.condenser_T_K == null ? "" : String(+tToDisplay(spec.condenser_T_K, u).toFixed(3)),
          t => { if (t === "") return setS({ condenser_T_K: null }); const v = parseT(t, u); if (v == null || !(v > 0)) return false; setS({ condenser_T_K: v }); }, { id: `${b.id}-condenser_T_K`, uid, unit: tLabel(u) })
        : cfix === "vapour_distillate_kmol_h"
          ? numberField("Vapour distillate flow", spec.vapour_distillate_kmol_h == null ? "" : String(spec.vapour_distillate_kmol_h),
            t => { const v = num(t); if (v === undefined || (v != null && !(v > 0))) return false; setS({ vapour_distillate_kmol_h: v }); }, { id: `${b.id}-vapour_distillate_kmol_h`, uid, unit: "kmol/h" })
          : numberField("Vapour share of the distillate", spec.vapour_share == null ? "" : String(spec.vapour_share),
            t => { const v = num(t); if (v === undefined || (v != null && !(v > 0 && v < 1))) return false; setS({ vapour_share: v }); }, { id: `${b.id}-vapour_share`, uid, unit: "V / (V + liquid distillate), 0 to 1", placeholder: "0.1" }),
    ];
    const ions = isIonMethod(fs, b);
    secs.push(inputsSection("Rigorous column (stage by stage)",
      columnConfigurationRow(b, spec, setSc, done),
      // with ions only stage by stage: there is no shortcut, second liquid or decanter (src/units/columns/ion-results.js)
      ions ? null : segRow("Method", [["shortcut", "Shortcut"], ["rigorous", "Rigorous"]], "rigorous", m => setSc({ mode: m, ...(m === "shortcut" ? { specifications: null, distillate_purity: null, bottoms_purity: null, ...(vl ? { condenser: null } : {}) } : {}) }), `fs-cmode-${b.id}`),
      numberField("Stages", spec.stages == null ? "" : String(spec.stages), t => { const v = num(t); if (v === undefined || (v != null && !(Number.isInteger(v) && v >= 3))) return false; setS({ stages: v }); },
        { id: `${b.id}-stages`, uid, unit: "1 the condenser", placeholder: "20" }),
      numberField(nIn > 1 ? "Feed stages" : "Feed stage", fsVal, t => {
        if (t === "") return setS({ feed_stage: null });
        const v = t.split(/[,;\s]+/).filter(Boolean).map(Number);
        if (!v.every(k => Number.isInteger(k) && k >= 2)) return false;
        setS({ feed_stage: v.length === 1 ? v[0] : v });
      }, { id: `${b.id}-feed_stage`, uid, unit: nIn > 1 ? "one per feed, in order" : "from the top", placeholder: "10" }),
      ...pick.flatMap((_, k) => specField(k)), ...design.flatMap((_, k) => designField(k)),
      ...sideDrawRows,
      h("div", { class: "fa-in-actions" }, h("button", { type: "button", class: "fa-mini", "data-fk": `fs-addside-${b.id}`, on: { click: () => put(addSideDraw(fs, b.id)) } }, icon("plus", 14), "Side draw")),
      ions && !vll ? null : segRow("Liquids on the stages", [["VL", "One liquid"], ["VLL", "Look for two liquids"]], vll ? "VLL" : "VL",
        v => setS(v === "VLL" ? phasesPatch(spec, "VLL") : { ...phasesPatch(spec, "VL"), ...(spec.condenser === "decanter" ? { condenser: null, reflux_liquid: null, reflux_ratio: spec.reflux_ratio ?? 2 } : {}) }), `fs-phases-${b.id}`),
      // proposal 0024, (c): the formulation of a stage with two liquids (two_liquid_stage; docs/models/columns.md)
      ...(vll ? [segRow("Two-liquid stage model", [["split", "Split"], ["smooth", "Smooth"]], spec.two_liquid_stage ?? "split",
        v => setS({ two_liquid_stage: v === "split" ? null : v }), `fs-tls-${b.id}`)] : []),
      // proposal 0024, (b): where a feed's small second liquid goes (feed_second_liquid; decision 2026-11-17-01)
      ions ? null : segRow("A feed's second liquid goes", [["stages", "Onto the stages"], ["top", "To the top"], ["bottom", "To the bottom"]], spec.feed_second_liquid ?? "stages",
        v => setS(feedSecondLiquidPatch(v)), `fs-fsl-${b.id}`),
      ...((spec.feed_second_liquid ?? "stages") !== "stages" ? [numberField("Largest second liquid that may go around", spec.feed_second_liquid_limit == null ? "" : String(spec.feed_second_liquid_limit),
        t => { const v = num(t); if (v === undefined || (v != null && !(v >= 0 && v < 1))) return false; setS({ feed_second_liquid_limit: v }); },
        { id: `${b.id}-fsl-limit`, uid, unit: "share of the column's feed in mol", placeholder: String(FEED_SECOND_LIQUID_LIMIT) })] : []),
      segRow("Condenser", [["total", "Total"], ["partial", "Partial"], ...(vll ? [["decanter", "Decanter"]] : []), ["vapour_liquid", "Vapour + liquid"]], spec.condenser ?? "total", v => {
        if (v === (spec.condenser ?? "total")) return;
        // to or from the vapour + liquid condenser (proposal 0026): its vapour distillate's stream is added or removed
        if (v !== "decanter") return toCondenser(v, { reflux_liquid: null, ...(decanter ? { reflux_ratio: spec.reflux_ratio ?? 2 } : {}) });
        // to a decanter: drop the reflux and the condenser duty, and keep one specification
        const keep = allowed.find(r => r[0] !== "reflux_ratio" && r[0] !== "condenser_duty_kW" && spec[r[0]] != null)?.[0];
        toCondenser("decanter", { reflux_ratio: null, condenser_duty_kW: null,
          ...Object.fromEntries(RSPEC.map(r => r[0]).filter(k => !["reflux_ratio", "condenser_duty_kW"].includes(k) && k !== keep).map(k => [k, null])),
          ...(keep ? {} : { distillate_kmol_h: done?.state?.D_kmol_h != null ? +done.state.D_kmol_h.toPrecision(4) : null }) });
      }, `fs-cond-${b.id}`),
      ...condenserFixRows,
      ...((spec.condenser ?? "total") === "total" ? [numberField("Subcooling", spec.subcooling_K == null ? "" : String(spec.subcooling_K), t => { const v = num(t); if (v === undefined || (v != null && !(v >= 0))) return false; setS({ subcooling_K: v || null }); },
        { id: `${b.id}-subcooling_K`, uid, unit: "K below the bubble point; empty: none", placeholder: "0" })] : []),
      ...heatRows,
      ...(decanter ? [segRow("Refluxed liquid", [["light", "Light refluxed"], ["heavy", "Heavy refluxed"]], spec.reflux_liquid ?? "light", v => setS({ reflux_liquid: v === "light" ? null : v }), `fs-reflux-${b.id}`)] : []),
      ...(ions ? [ionsRow(b, spec, setS)] : []),
      P("P_kPa", "Column pressure"),
      selectField("Property method of the column", [["", "The flowsheet's"], ["NRTL", "NRTL"], ["UNIQUAC", "UNIQUAC"], ["WILSON", "Wilson"], ["MOD-UNIFAC-2", "Modified UNIFAC 2.0"], ["ideal", "Ideal solution"], ["PR", "Peng–Robinson"], ["SRK", "SRK"], ...MHV1_CHOICES, ...ION_CHOICES],
        equationValue(spec.method?.model ?? "", spec.method?.mixing) , v => setS({ method: columnMethod(v, spec.method) }), `fs-cmethod-${b.id}`, uid)),
      restartSection({ state, ui, set, inputsSection, b }));
  } else if (b.type === "column" && isIonMethod(fs, b)) {
    secs.push(inputsSection("Column",
      columnConfigurationRow(b, spec, setS, done),
      h("p", { class: "fa-in-hint" }, "With ions a column is calculated stage by stage. The shortcut takes one relative volatility for the whole column, and with acids, caustic and salts it changes by decades."),
      h("div", { class: "fa-in-actions" }, h("button", { type: "button", class: "fa-mini", "data-fk": `fs-crig-${b.id}`, on: { click: () => setS({ mode: "rigorous", stages: spec.stages ?? 12, feed_stage: spec.feed_stage ?? 6, reflux_ratio: spec.reflux_ratio ?? 1, light_key: null, heavy_key: null, recovery_light_key_in_distillate: null, recovery_heavy_key_in_bottoms: null, reflux_over_minimum: null }) } }, "Calculate stage by stage"))));
  } else if (b.type === "column") {
    const comps = fs.components.map(c => [c, nameOf(c)]);
    const R = spec.reflux_over_minimum != null ? "m" : "R";
    secs.push(inputsSection("Shortcut (Fenske, Underwood, Gilliland)",
      columnConfigurationRow(b, spec, setS, done),
      segRow("Method", [["shortcut", "Shortcut"], ["rigorous", "Rigorous"]], "shortcut", m => setS(m === "rigorous" ? { mode: m, stages: spec.stages ?? done?.state?.stages ?? 20,
        feed_stage: spec.feed_stage ?? done?.state?.feed_stage ?? 10, ...(spec.reflux_ratio == null ? { reflux_ratio: +(done?.state?.R ?? 2).toPrecision(3) } : {}),
        ...(spec.distillate_kmol_h == null && spec.bottoms_kmol_h == null ? { distillate_kmol_h: done?.state?.D_kmol_h != null ? +done.state.D_kmol_h.toPrecision(4) : null } : {}) } : { mode: m }), `fs-cmode-${b.id}`),
      selectField("Light key", [["", "Choose"], ...comps], spec.light_key ?? "", v => setS({ light_key: v || null }), `fs-lk-${b.id}`, uid),
      plain("recovery_light_key_in_distillate", "Light key recovered in the distillate", "fraction", "0.99"),
      selectField("Heavy key", [["", "Choose"], ...comps], spec.heavy_key ?? "", v => setS({ heavy_key: v || null }), `fs-hk-${b.id}`, uid),
      plain("recovery_heavy_key_in_bottoms", "Heavy key recovered in the bottoms", "fraction", "0.99"),
      segRow("Reflux", [["m", "× minimum"], ["R", "Ratio"]], R, m => setS(m === "m" ? { reflux_ratio: null, reflux_over_minimum: spec.reflux_over_minimum ?? 1.3 } : { reflux_over_minimum: null, reflux_ratio: spec.reflux_ratio ?? 2 }), `fs-rmode-${b.id}`),
      R === "m" ? plain("reflux_over_minimum", "Reflux over the minimum", "R / R_min", "1.3") : plain("reflux_ratio", "Reflux ratio", "L / D", "2"),
      segRow("Condenser", [["total", "Total"], ["partial", "Partial"]], spec.condenser ?? "total", v => setS({ condenser: v }), `fs-cond-${b.id}`),
      P("P_kPa", "Column pressure")));
  } else if (b.type === "extraction") {
    // proposal 0015, M3, step 8: countercurrent equilibrium stages at one temperature
    secs.push(inputsSection("Extraction (countercurrent stages)",
      numberField("Equilibrium stages", spec.stages == null ? "" : String(spec.stages), t => { const v = num(t); if (v === undefined || (v != null && !(Number.isInteger(v) && v >= 1 && v <= 100))) return false; setS({ stages: v }); },
        { id: `${b.id}-stages`, uid, unit: "1 to 100", placeholder: "5" }),
      segRow("Temperature", [["given", "Given"], ["adiabatic", "Adiabatic"]], spec.adiabatic ? "adiabatic" : "given", v => setS(v === "adiabatic" ? { adiabatic: true, T_K: null } : { adiabatic: null }), `fs-exad-${b.id}`),
      ...(spec.adiabatic ? [] : [T("T_K", "Stage temperature")]), P("P_kPa", "Outlet pressure"),
      h("p", { class: "fa-in-hint" }, done?.state?.sets
        ? `Liquid method: ${done.state.model} with the sets ${[...new Set(Object.values(done.state.sets))].join(", ")}.`
        : "Liquid method: the flowsheet's activity model; for a ternary with sets fitted jointly to its tie lines, those sets.")));
  } else if (b.type === "crystallizer") {
    // proposal 0015, M3, step 10: the solute, cooling (T) or evaporative (the solvent evaporated and T or P)
    const evap = Number(spec.evaporated_kg_h) > 0;
    const by = spec.P_kPa != null && evap && spec.T_K == null ? "P" : "T";
    const salts = isIonMethod(fs, b), saltList = fs.components.filter(c => crystalsOfSalt(c).length);
    const withFusion = salts ? saltList : fs.components.filter(c => { try { return !!componentRecord(c, userOverlay(state))?.fusion?.Tm_K; } catch { return false; } });
    secs.push(inputsSection("Crystallizer",
      selectField(salts ? "Salt that crystallizes" : "Solute (crystallizes)", [["", "Choose"], ...(withFusion.length ? withFusion : fs.components).map(c => [c, nameOf(c)])], spec.solute ?? "", v => setS({ solute: v || null }), `fs-crsol-${b.id}`, uid),
      segRow("Mode", [["cooling", "Cooling"], ["evaporative", "Evaporative"]], evap ? "evaporative" : "cooling", v => {
        try { put(setCrystallizerMode(fs, b.id, v, v === "cooling" ? { evaporated_kg_h: null, T_K: spec.T_K ?? 298.15 } : { evaporated_kg_h: spec.evaporated_kg_h ?? 100 })); } catch (e) { f.note = e.message; set({}); }
      }, `fs-crmode-${b.id}`),
      ...(evap ? [plain("evaporated_kg_h", salts ? "Water evaporated" : "Solvent evaporated", "kg/h", "100"),
        segRow("Give", [["T", "Temperature"], ["P", "Pressure"]], by, v => setS(v === "T" ? { P_kPa: null, T_K: spec.T_K ?? done?.state?.T_K ?? 330 } : { T_K: null, P_kPa: spec.P_kPa ?? done?.state?.P_kPa ?? 20 }), `fs-crtp-${b.id}`),
        by === "T" ? T("T_K", "Temperature") : P("P_kPa", "Pressure")]
        : [T("T_K", "Temperature"), P("P_kPa", "Outlet pressure")]),
      h("p", { class: "fa-in-hint" }, evap ? "The vapour is the mother liquor's equilibrium vapour at its bubble point; connect the vapour outlet." : "Pressure empty: the feed's."),
      h("p", { class: "fa-in-hint" }, salts ? "Which crystals form (with or without water in them, one salt or several) is calculated, not chosen; the yield is counted for this salt. The duty holds the heat of crystallizing." : "The solubility needs the solute's melting data or a measured solubility curve, and an activity model (the flowsheet's). The crystals' enthalpy is the liquid's minus the enthalpy of fusion (or of solution, with a curve)."),
      // the slurry outlet: how much mother liquor leaves with the crystals
      (() => {
        const mode = spec.slurry_solids_fraction != null ? "w" : spec.slurry_liquid_kg_per_kg != null ? "r" : "dry";
        return h("div", {}, segRow("Crystals leave", [["dry", "Dry"], ["r", "With liquid per kg"], ["w", "As a slurry of"]], mode, v => setS({
          slurry_liquid_kg_per_kg: v === "r" ? spec.slurry_liquid_kg_per_kg ?? 0.5 : null, slurry_solids_fraction: v === "w" ? spec.slurry_solids_fraction ?? 0.5 : null }), `fs-crslurry-${b.id}`),
          mode === "r" ? plain("slurry_liquid_kg_per_kg", "Mother liquor with the crystals", "kg per kg of crystals", "0.5")
            : mode === "w" ? plain("slurry_solids_fraction", "Crystals' mass fraction of the slurry", "kg/kg", "0.5") : null,
          h("p", { class: "fa-in-hint" }, "The crystals outlet carries this share of the mother liquor (a slurry); the rest leaves clear by the liquor outlet. A component separator can then act as the filter."));
      })()));
  } else if (b.type === "evaporator") {
    // proposal 0015, M3, step 10: the effects' pressures, the steam, and the steam flow or the product's concentration
    const Ps = Array.isArray(spec.P_kPa) ? spec.P_kPa : spec.P_kPa == null ? [] : [spec.P_kPa];
    const give = spec.product_mass_fraction != null ? "product" : "steam";
    const [wc, wv] = Object.entries(spec.product_mass_fraction ?? {})[0] ?? [fs.components[fs.components.length - 1], 0.5];
    const setN = n => {
      const next = Ps.slice(0, n);
      while (next.length < n) next.push(+((next[next.length - 1] ?? 50) / 2).toPrecision(3));
      setS({ P_kPa: next });
    };
    const U = Array.isArray(spec.U_W_m2K) ? spec.U_W_m2K[0] : spec.U_W_m2K;
    secs.push(inputsSection("Effects",
      numberField("Number of effects", String(Ps.length || 1), t => { const v = num(t); if (!(Number.isInteger(v) && v >= 1 && v <= 10)) return false; setN(v); }, { id: `${b.id}-effects`, uid, placeholder: "1" }),
      ...Ps.map((p, k) => numberField(`Pressure, effect ${k + 1}`, fmtShort(pToDisplay(p, u), 6), t => {
        const v = parseP(t, u); if (v == null || !(v > 0)) return false;
        const next = Ps.slice(); next[k] = v; setS({ P_kPa: next });
      }, { id: `${b.id}-P-${k}`, uid, unit: u.P })),
      h("p", { class: "fa-in-hint" }, "Forward feed: the liquid goes from effect 1 to the last; each effect works below the pressure of the one before, so that the vapour of one can boil the next.")),
    inputsSection("Steam and specification",
      P("steam_P_kPa", "Heating steam (saturated)"),
      segRow("Give", [["steam", "Steam flow"], ["product", "Product concentration"]], give, v => setS(v === "steam"
        ? { product_mass_fraction: null, steam_kg_h: spec.steam_kg_h ?? +(done?.state?.steam_kg_h ?? 1000).toPrecision(4) }
        : { steam_kg_h: null, product_mass_fraction: { [wc]: wv } }), `fs-evgive-${b.id}`),
      give === "steam" ? plain("steam_kg_h", "Steam flow", "kg/h", "1000")
        : h("div", {}, selectField("Component", fs.components.map(c => [c, nameOf(c)]), wc, v => setS({ product_mass_fraction: { [v]: wv } }), `fs-evc-${b.id}`, uid),
          numberField("Its mass fraction in the product", String(wv), t => { const v = num(t); if (!(v > 0 && v < 1)) return false; setS({ product_mass_fraction: { [wc]: v } }); }, { id: `${b.id}-w`, uid, unit: "kg/kg" })),
      h("p", { class: "fa-in-hint" }, "With a product concentration, the evaporator finds the steam flow. The steam condenses to saturated liquid (IAPWS-IF97).")),
    inputsSection("Areas (optional)",
      numberField("Overall heat-transfer coefficient U", U == null ? "" : String(U), t => { const v = num(t); if (v === undefined || (v != null && !(v > 0))) return false; setS({ U_W_m2K: v }); }, { id: `${b.id}-U`, uid, unit: "W/(m² K)" }),
      h("p", { class: "fa-in-hint" }, "With U (the same for every effect here; a list per effect through the project file or CHEPTA.run): each effect's area, A = Q / (U ΔT).")));
  } else if (b.type === "membrane") {
    // proposal 0015, M3: the permeances are the person's own values, with their source (no databank)
    const pm = spec.permeances ?? {}, unit = spec.permeance_unit ?? "mol/(m2 s Pa)";
    const target = spec.A_m2 != null ? "A_m2" : spec.recovery != null ? "recovery" : "stage_cut";
    const [rc, rv] = Object.entries(spec.recovery ?? {})[0] ?? [fs.components[0], 0.9];
    const fibre = spec.fibre ?? {};
    const fibreField = (key, label, unit) => numberField(label, fibre[key] == null ? "" : String(fibre[key]), t => {
      const v = num(t); if (v === undefined || (v != null && !(v > 0))) return false;
      const next = { ...fibre }; if (v == null) delete next[key]; else next[key] = v;
      setS({ fibre: Object.keys(next).length ? next : null });
    }, { id: `${b.id}-fibre-${key}`, uid, unit });
    secs.push(inputsSection("Permeances",
      segRow("Unit", [["GPU", "GPU"], ["mol/(m2 s Pa)", "mol/(m² s Pa)"], ["mol/(m2 s bar)", "mol/(m² s bar)"]], unit, v => setS({ permeance_unit: v }), `fs-punit-${b.id}`),
      ...fs.components.map(c => numberField(nameOf(c), pm[c] == null ? "" : String(pm[c]), t => {
        const v = num(t); if (v === undefined || (v != null && v < 0)) return false;
        const next = { ...pm }; if (v == null) delete next[c]; else next[c] = v;
        setS({ permeances: next });
      }, { id: `${b.id}-q-${c}`, uid, unit: unit === "GPU" ? "GPU" : unit.replace("m2", "m²"), placeholder: "0" })),
      h("p", { class: "fa-in-hint" }, "Your membrane's permeances, with their source (a measurement or an article): CHEPTA has no databank of them. 0 for a component that does not pass. 1 GPU = 10⁻⁶ cm³(STP)/(cm² s cmHg) = 3.346 × 10⁻¹⁰ mol/(m² s Pa).")),
    inputsSection("Module",
      P("permeate_P_kPa", "Permeate pressure"),
      segRow("Flow", [["counter-current", "Counter-current"], ["co-current", "Co-current"]], spec.flow ?? "counter-current", v => setS({ flow: v }), `fs-mflow-${b.id}`),
      plain("cells", "Well-mixed cells", "", "20"),
      h("p", { class: "fa-in-hint" }, "The feed side stays at the feed's pressure. One cell is complete mixing; with more cells the module approaches plug flow (the results change little above about 20).")),
    inputsSection("Area or target",
      segRow("Give", [["A_m2", "Area"], ["stage_cut", "Stage cut"], ["recovery", "Recovery"]], target, v => setS({ A_m2: v === "A_m2" ? spec.A_m2 ?? +(done?.state?.A_m2 ?? 1).toPrecision(4) : null,
        stage_cut: v === "stage_cut" ? spec.stage_cut ?? 0.2 : null, recovery: v === "recovery" ? { [rc]: rv } : null }), `fs-mtarget-${b.id}`),
      target === "A_m2" ? plain("A_m2", "Membrane area", "m²") : target === "stage_cut" ? plain("stage_cut", "Stage cut (permeate / feed)", "mol/mol", "0.2")
        : h("div", {}, selectField("Component", fs.components.map(c => [c, nameOf(c)]), rc, v => setS({ recovery: { [v]: rv } }), `fs-mrc-${b.id}`, uid),
          numberField("Fraction of it into the permeate", String(rv), t => { const v = num(t); if (!(v > 0 && v < 1)) return false; setS({ recovery: { [rc]: v } }); }, { id: `${b.id}-recovery`, uid, unit: "mol/mol" })),
      h("p", { class: "fa-in-hint" }, "With a stage cut or a recovery, the membrane finds the area it needs (the sizing).")),
    inputsSection("Hollow fibres (optional)", fibreField("inner_diameter_m", "Fibre inner diameter", "m"), fibreField("length_m", "Fibre length", "m"),
      h("p", { class: "fa-in-hint" }, "With both: the number of fibres of the area, A = n d π l.")));
  } else if (b.type === "mixer") {
    secs.push(inputsSection("Outlet", P("P_kPa", "Outlet pressure"), h("p", { class: "fa-in-hint" }, "Empty: the lowest inlet pressure.")));
  } else if (b.type === "splitter" || b.type === "separator") {
    const outs = streamsOf(fs, b.id).out ?? [];
    const outletTools = h("div", { class: "fa-in-actions" },
      h("button", { type: "button", class: "fa-mini", "data-fk": `fs-addout-${b.id}`, on: { click: () => put(addOutlet(fs, b.id)) } }, icon("plus", 14), "Outlet"),
      h("button", { type: "button", class: "fa-mini", "data-fk": `fs-rmout-${b.id}`, disabled: outs.length <= 2,
        on: { click: () => { try { put(removeOutlet(fs, b.id)); } catch (e) { f.note = e.message; set({}); } } } }, icon("minus", 14), "Outlet"));
    /** One row of fractions (or, for a splitter by flow, total flows) over the outlets, with a "rest" choice. */
    const fracRow = (list, onChange, tag, { max = 1, what = "Fraction" } = {}) => h("div", { class: "fa-frac-row" }, ...outs.map((sid, k) => {
      const isRest = list[k] === "rest";
      const inp = h("input", { type: "text", inputmode: "decimal", value: isRest ? "" : list[k] ?? "", placeholder: isRest ? "rest" : "0", disabled: isRest, style: "width:4.6em",
        "aria-label": `${what} to ${sid}`, "data-fk": `fs-fr-${b.id}-${tag}-${k}`,
        on: { change: ev => { const v = num(ev.target.value.trim()); if (v === undefined || v == null || v < 0 || v > max) { ev.target.value = list[k] ?? ""; return; } const l = list.slice(); l[k] = v; onChange(l); } } });
      const rest = h("input", { type: "radio", name: `fa-rest-${b.id}-${tag}-${uid}`, checked: isRest, title: `${sid} takes the rest`, "aria-label": `${sid} takes the rest`,
        "data-fk": `fs-rest-${b.id}-${tag}-${k}`, on: { change: () => { const l = list.map((v, i) => (i === k ? "rest" : v === "rest" ? 0 : v)); onChange(l); } } });
      return h("label", { class: "fa-frac" }, h("span", {}, sid), inp, rest);
    }));
    if (b.type === "splitter") {
      // by fractions (default) or by the total flow of the outlets (flow_kmol_h or flow_kg_h, one outlet "rest")
      const key = splitKey(spec), byFlow = key !== "fractions";
      const list = Array.isArray(spec[key]) ? outs.map((_, k) => spec[key][k] ?? 0) : outs.map((_, k) => (k === outs.length - 1 ? "rest" : 0));
      // switching the basis: the outlet that takes the rest keeps it, the others start at 0
      const switchTo = k2 => {
        if (k2 === key) return;
        const rest = list.indexOf("rest") >= 0 ? list.indexOf("rest") : outs.length - 1;
        setS({ fractions: null, flow_kmol_h: null, flow_kg_h: null, [k2]: outs.map((_, k) => (k === rest ? "rest" : 0)) });
      };
      secs.push(inputsSection(byFlow ? "Flow of each outlet" : "Fractions of the flow",
        segRow("Give", [["fractions", "Fractions"], ["flow_kmol_h", "kmol/h"], ["flow_kg_h", "kg/h"]], key, switchTo, `fs-splitby-${b.id}`),
        fracRow(list, l => setS({ [key]: l }), "all", byFlow ? { max: Infinity, what: `Flow (${key === "flow_kg_h" ? "kg/h" : "kmol/h"})` } : {}),
        h("p", { class: "fa-in-hint" }, byFlow
          ? `The total flow of each outlet, in ${key === "flow_kg_h" ? "kg/h" : "kmol/h"}; the dot marks the outlet that takes the rest (one must). Every outlet keeps the inlet's composition. Asking more than the inlet brings is refused; in a recycle, only once the loop has converged.`
          : "The dot marks the outlet that takes the rest."), outletTools));
    } else {
      const fr = spec.fractions ?? {};
      secs.push(inputsSection("Fraction of each component to each outlet",
        ...fs.components.map(c => {
          const list = Array.isArray(fr[c]) ? outs.map((_, k) => fr[c][k] ?? 0) : outs.map((_, k) => (k === outs.length - 1 ? "rest" : 0));
          return h("div", { class: "fa-frac-comp" }, h("div", { class: "fa-frac-name" }, nameOf(c)), fracRow(list, l => setS({ fractions: { ...fr, [c]: l } }), c));
        }),
        h("p", { class: "fa-in-hint" }, "Each outlet is flashed at the inlet's T and P."), outletTools));
    }
  }
  // proposal 0010, step 7: the reactors; the reactions themselves are on the Reactions page
  if (REACTORS.includes(b.type)) {
    const reactants = r => Object.entries(r.stoichiometry ?? {}).filter(([, v]) => v < 0).map(([c]) => c);
    if (b.type === "conversion-reactor") {
      const list = fs.reactions ?? [], used = Array.isArray(spec.reactions) ? spec.reactions : [];
      const setList = next => setS({ reactions: next });
      const rows = list.map(r => {
        const k = used.findIndex(e => e.reaction === r.id), e = used[k], chk = reactionCheck(r);
        const on = h("input", { type: "checkbox", checked: !!e, "data-fk": `fs-rxuse-${b.id}-${r.id}`, "aria-label": `Use ${r.name || r.id} in ${blockName(b)}`,
          on: { change: ev => setList(ev.target.checked ? [...used, { reaction: r.id, ...(reactants(r)[0] ? { key: reactants(r)[0] } : {}) }] : used.filter(x => x.reaction !== r.id)) } });
        return h("div", { class: "fa-rx-use" },
          h("label", { class: "fa-rx-use-head" }, on, h("span", {}, h("b", {}, r.name || r.id), " ", h("span", { class: "fa-in-hint" }, equation(r)))),
          !chk.ok && Object.keys(r.stoichiometry ?? {}).length ? warning(chk.message, { attrs: { role: "note" } }) : null,
          e ? h("div", { class: "fa-rx-use-row" },
            selectField("Key reactant", [["", "choose"], ...reactants(r).map(c => [c, nameOf(c)])], e.key ?? "",
              v => setList(used.map((x, j) => (j === k ? { ...x, key: v || null } : x)).map(x => Object.fromEntries(Object.entries(x).filter(([, y]) => y != null)))),
              `fs-rxkey-${b.id}-${r.id}`, uid),
            numberField("Conversion", e.conversion == null ? "" : String(e.conversion), t => {
              const v = num(t); if (v === undefined || (v != null && (v < 0 || v > 1))) return false;
              setList(used.map((x, j) => { if (j !== k) return x; const y = { ...x }; if (v == null) delete y.conversion; else y.conversion = v; return y; }));
            }, { id: `${b.id}-x-${r.id}`, uid, unit: "0 to 1", placeholder: "0.5" })) : null);
      });
      secs.push(inputsSection("Reactions",
        list.length ? h("div", {}, ...rows) : h("p", { class: "fa-in-hint" }, "No reaction written yet."),
        h("button", { type: "button", class: "fa-mini", "data-fk": `fs-go-reactions-${b.id}`, on: { click: () => { f.sel = null; f.setup = "reactions"; set({}); } } },
          icon("spark", 14), list.length ? "Write or change reactions" : "Write a reaction"),
        used.length > 1 ? segRow("Order", [["parallel", "In parallel"], ["series", "In series"]], spec.order === "series" ? "series" : "parallel", v => setS({ order: v }), `fs-rxorder-${b.id}`) : null,
        used.length > 1 ? h("p", { class: "fa-in-hint" }, spec.order === "series"
          ? "In series: each reaction converts its fraction of what the reactions above it left of its key."
          : "In parallel: each reaction converts its fraction of the key's inlet flow; the conversions of one key add up (at most 1).") : null));
    } else if (b.type === "equilibrium-reactor" || b.type === "gibbs-reactor" || KINETIC.includes(b.type)) {
      // proposal 0010, step 4: each reaction checked reaches equilibrium, or an approach to it; as a Gibbs reactor
      // (step 6) the species ticked, every reaction among them; the CSTR and PFR (step 5) use their reactions' kinetics
      const kinetic = KINETIC.includes(b.type), gibbs = b.type === "gibbs-reactor", ionic = isIonMethod(fs, b);
      const phasesRow = segRow("Phases", [["1", "One phase"], ["2", "Vapour + liquid"]], String(spec.phases ?? 1), v => setS({ phases: v === "2" ? 2 : null }), `fs-phases-${b.id}`);
      const phasesHint = h("p", { class: "fa-in-hint" }, Number(spec.phases) === 2
        ? (kinetic ? "The mixture is flashed at each point; each reaction runs in its own phase." : "Chemical and phase equilibrium together: the outlet may boil or condense as it reacts.")
        : ionic ? "Gas and crystals may form as it reacts; gas takes no room in the reactor. Vapour + liquid: gas takes its share of the volume." : "The whole mixture in the reactions' phase (the outlet is flashed afterwards).");
      if (!kinetic) secs.push(inputsSection("Phases", phasesRow, phasesHint));
      if (gibbs) {
        const species = spec.species ?? fs.components;
        secs.push(inputsSection("Species that may react",
          ...fs.components.map(c => h("label", { class: "fa-check" }, h("input", { type: "checkbox", checked: species.includes(c), "data-fk": `fs-gspecies-${b.id}-${c}`,
            on: { change: ev => { const next = ev.target.checked ? [...species, c] : species.filter(x => x !== c); setS({ species: next.length === fs.components.length ? null : next }); } } }), nameOf(c))),
          h("p", { class: "fa-in-hint" }, "The others pass through. CHEPTA writes a complete set of independent reactions among the species ticked, with K from their formation data: the outlet is the minimum of the Gibbs energy."),
          segRow("Standard state", [["vapour", "Ideal gases"], ["liquid", "Pure liquids"]], spec.phase === "liquid" ? "liquid" : "vapour", v => setS({ phase: v === "liquid" ? v : null }), `fs-gphase-${b.id}`)));
      }
      const list = gibbs ? [] : fs.reactions ?? [];
      const used = (Array.isArray(spec.reactions) ? spec.reactions : []).map(e => (typeof e === "string" ? { reaction: e } : e));
      const setList = next => setS({ reactions: next });
      const rows = list.map(r => {
        const k = used.findIndex(e => e.reaction === r.id), e = used[k], chk = reactionCheck(r);
        const on = h("input", { type: "checkbox", checked: !!e, "data-fk": `fs-rxuse-${b.id}-${r.id}`, "aria-label": `Use ${r.name || r.id} in ${blockName(b)}`,
          on: { change: ev => setList(ev.target.checked ? [...used, { reaction: r.id }] : used.filter(x => x.reaction !== r.id)) } });
        const a = e?.approach ?? {}, mode = a.dT_K != null ? "dT" : a.fraction != null ? "fraction" : "none";
        const setApproach = ap => setList(used.map((x, j) => (j === k ? (ap ? { reaction: x.reaction, approach: ap } : { reaction: x.reaction }) : x)));
        return h("div", { class: "fa-rx-use" },
          h("label", { class: "fa-rx-use-head" }, on, h("span", {}, h("b", {}, r.name || r.id), " ", h("span", { class: "fa-in-hint" }, `${equation(r)} (${PHASE_WORDS[phaseOf(r)]})`))),
          !chk.ok && Object.keys(r.stoichiometry ?? {}).length ? warning(chk.message, { attrs: { role: "note" } }) : null,
          kinetic ? (r.rate ? h("p", { class: "fa-in-hint" }, `Kinetics: ${FORM_LABEL[r.rate.form] ?? r.rate.form}${r.rate.per === "catalyst-mass" ? ", per kg of catalyst" : ""}.`)
            : e ? warning("No kinetics yet: give them on the Reactions page.", { attrs: { role: "note" } }) : null) : null,
          e && !kinetic ? h("div", { class: "fa-rx-use-row" },
            segRow("Approach to equilibrium", [["none", "Full"], ["dT", "ΔT"], ["fraction", "Fraction"]], mode,
              m => setApproach(m === "dT" ? { dT_K: a.dT_K ?? 0 } : m === "fraction" ? { fraction: a.fraction ?? 1 } : null), `fs-rxapp-${b.id}-${r.id}`),
            mode === "dT" ? numberField("K at T +", String(a.dT_K), t => { const v = num(t); if (v == null) return false; setApproach({ dT_K: v }); },
              { id: `${b.id}-adt-${r.id}`, uid, unit: "K", placeholder: "0" }) : null,
            mode === "fraction" ? numberField("Of the equilibrium extent", String(a.fraction), t => { const v = num(t); if (v == null || v < 0 || v > 1) return false; setApproach({ fraction: v }); },
              { id: `${b.id}-afr-${r.id}`, uid, unit: "0 to 1", placeholder: "1" }) : null) : null);
      });
      if (!gibbs) secs.push(inputsSection("Reactions",
        list.length ? h("div", {}, ...rows) : h("p", { class: "fa-in-hint" }, "No reaction written yet."),
        // reactions are written and none is ticked: the tank then only mixes, and nothing else would say so
        ionic && list.some(r => Object.keys(r.stoichiometry ?? {}).length) && !list.some(r => used.some(e => e.reaction === r.id)) ? warning("No slow reaction is ticked: this reactor only mixes and neutralises.", { title: "No slow reaction is ticked", attrs: { role: "note", "data-fk": `fs-rx-none-${b.id}` } }) : null,
        h("button", { type: "button", class: "fa-mini", "data-fk": `fs-go-reactions-${b.id}`, on: { click: () => { f.sel = null; f.setup = "reactions"; set({}); } } },
          icon("spark", 14), list.length ? "Write or change reactions" : "Write a reaction"),
        ionic ? h("p", { class: "fa-in-hint", "data-fk": `fs-rx-self-${b.id}` }, b.type === "cstr" ? `${BY_THEMSELVES} A neutralisation tank: tick none.` : `${BY_THEMSELVES} For a neutralisation alone take a mixer or a CSTR.`) : null,
        kinetic ? phasesRow : null, kinetic ? phasesHint : null));
      if (kinetic) {
        const rates = used.map(e => list.find(r => r.id === e.reaction)?.rate).filter(Boolean);
        const cat = rates.some(q => q.per === "catalyst-mass"), vol = !rates.length || rates.some(q => q.per !== "catalyst-mass");
        if (b.type === "cstr") {
          secs.push(inputsSection("Size", vol ? plain("V_m3", "Volume", "m³", "1") : null, cat ? plain("W_kg", "Catalyst mass", "kg") : null,
            Number(spec.phases) === 2 && vol ? plain("liquidFraction", "Liquid share of the volume", "0 to 1") : null,
            h("p", { class: "fa-in-hint" }, ionic ? "The volume of the solution, without gas; the residence time is this over its volume flow. Its density comes from the ions." : "The volume the reacting mixture fills; the residence time is the volume over the outlet's volume flow.")));
        } else {
          const d = spec.pressureDrop ?? null, dm = d?.particle_m != null ? "ergun" : d?.dP_kPa != null ? "dP" : "none";
          const setD = patch => setS({ pressureDrop: patch == null ? null : { ...(d ?? {}), ...patch } });
          const dField = (key, label, unit, ph, scale = 1) => numberField(label, d?.[key] == null ? "" : String(d[key] / scale), t => {
            const v = num(t); if (v === undefined) return false; setD({ [key]: v == null ? null : v * scale });
          }, { id: `${b.id}-dp-${key}`, uid, unit, placeholder: ph });
          secs.push(inputsSection("Tube", plain("L_m", "Length", "m"), plain("D_m", "Inner diameter", "m"), plain("tubes", "Tubes", "", "1"),
            cat ? plain("bed_kg_m3", "Bed density", "kg/m³") : null),
          inputsSection("Pressure drop",
            segRow("Pressure drop", [["none", "None"], ["dP", "Given"], ["ergun", "Ergun (packed bed)"]], dm,
              v => setS({ pressureDrop: v === "none" ? null : v === "dP" ? { dP_kPa: 0 } : { particle_m: 0.003, voidage: 0.4, viscosity_Pa_s: null } }), `fs-dpmode-${b.id}`),
            dm === "dP" ? dField("dP_kPa", "Pressure drop over the tube", "kPa", "0") : null,
            dm === "ergun" ? dField("particle_m", "Particle diameter", "mm", "3", 0.001) : null,
            dm === "ergun" ? dField("voidage", "Bed voidage", "0 to 1", "0.4") : null,
            dm === "ergun" ? dField("viscosity_Pa_s", "Gas viscosity", "Pa s", "from the records") : null,
            dm === "ergun" ? h("p", { class: "fa-in-hint" }, "Ergun (Rawlings and Ekerdt, eqn 7.69). Gas viscosity empty: the mixture's at each point along the tube, from the components' vapour viscosity records (Wilke's rule); or give it from your source.") : null));
        }
      }
    } else {
      const basis = spec.basis === "mole" ? "mole" : "mass", yields = spec.yields ?? {};
      const yu = basis === "mass" ? "kg/kg" : "mol/mol";
      const others = fs.components.filter(c => c !== spec.key);
      const heatGiven = spec.heatOfReaction ?? {};
      const setHeat = patch => { const n = { ...heatGiven, ...patch }; for (const k of Object.keys(n)) if (n[k] == null || n[k] === "") delete n[k]; setS({ heatOfReaction: Object.keys(n).length ? { phase: "vapour", ...n } : null }); };
      const sum = Object.entries(yields).filter(([c]) => c !== spec.closure).reduce((a, [, v]) => a + (Number(v) || 0), 0);
      secs.push(inputsSection("Key reactant",
        selectField("Key reactant", [["", "choose"], ...fs.components.map(c => [c, nameOf(c)])], spec.key ?? "", v => setS({ key: v || null }), `fs-ykey-${b.id}`, uid),
        plain("conversion", "Conversion", "0 to 1", "1"),
        segRow("Basis of the yields", [["mass", "Mass (kg per kg)"], ["mole", "Mole (mol per mol)"]], basis, v => setS({ basis: v }), `fs-ybasis-${b.id}`)),
        inputsSection("Yields",
          h("p", { class: "fa-in-hint" }, `What forms per ${basis === "mass" ? "kg" : "mol"} of the key converted; a negative yield is a co-reactant consumed (water in a hydrolysis). ${basis === "mass" ? "On the mass basis they add up to 1." : ""}`),
          ...others.map(c => numberField(nameOf(c), yields[c] == null ? "" : String(yields[c]), t => {
            const v = num(t); if (v === undefined) return false;
            const n = { ...yields }; if (v == null) delete n[c]; else n[c] = v;
            setS({ yields: n });
          }, { id: `${b.id}-y-${c}`, uid, unit: yu, placeholder: "0" })),
          selectField("Closure (takes the rest of the mass)", [["", "none"], ...others.map(c => [c, nameOf(c)])], spec.closure ?? "", v => setS({ closure: v || null }), `fs-yclosure-${b.id}`, uid),
          basis === "mass" && !spec.closure && Object.keys(yields).length ? h("p", { class: "fa-in-hint", "data-fk": `fs-ysum-${b.id}` }, `They add up to ${fmtShort(sum, 6)} kg per kg${Math.abs(sum - 1) > 1e-6 ? " (must be 1, or name a closure component)" : ""}.`) : null),
        inputsSection("Heat of reaction",
          h("p", { class: "fa-in-hint" }, "From the formation data of every component that changes. Where one has none, give it here with its source: per mol of the key converted, at 298.15 K."),
          numberField("ΔrH at 298.15 K", heatGiven.dH_J_mol == null ? "" : String(heatGiven.dH_J_mol / 1000), t => {
            const v = num(t); if (v === undefined) return false; setHeat({ dH_J_mol: v == null ? null : v * 1000 });
          }, { id: `${b.id}-ydh`, uid, unit: "kJ/mol", placeholder: "– exothermic" }),
          segRow("Standard state", [["vapour", "Ideal gases"], ["liquid", "Pure liquids"], ...(isIonMethod(fs, b) ? [["aqueous", "In water"]] : [])], phaseOf(heatGiven), v => setHeat({ phase: v }), `fs-yphase-${b.id}`),
          h("label", { class: "fa-field fa-field-stack" }, h("span", {}, "Its source"),
            h("input", { type: "text", value: heatGiven.source ?? "", placeholder: "article, table, page", "data-fk": `fs-ysrc-${b.id}`,
              on: { change: ev => setHeat({ source: ev.target.value.trim() || null }) } }))));
    }
    // the equilibrium reactor and the CSTR have no vapour-fraction specification; a plug-flow reactor has a coolant
    const pfr = b.type === "pfr";
    const keys = ["equilibrium-reactor", "gibbs-reactor", "cstr"].includes(b.type) ? ["T_K", "duty_kW"] : pfr ? ["T_K", "duty_kW", "coolant"] : ["T_K", "duty_kW", "VF"];
    const modes = [["T_K", pfr ? "Isothermal" : "T"], ["duty_kW", "Duty"], ["VF", "VF"], ["coolant", "Coolant"]].filter(([m]) => keys.includes(m));
    const cool = spec.coolant ?? {};
    const coolant = () => [numberField("U", cool.U_W_m2K == null ? "" : String(cool.U_W_m2K), t => { const v = num(t); if (v === undefined) return false; setS({ coolant: { ...cool, U_W_m2K: v } }); }, { id: `${b.id}-cu`, uid, unit: "W/(m² K)" }),
      numberField("Coolant temperature", cool.T_K == null ? "" : String(+tToDisplay(cool.T_K, u).toFixed(3)), t => { const v = parseT(t, u); if (v == null) return false; setS({ coolant: { ...cool, T_K: v } }); }, { id: `${b.id}-ct`, uid, unit: tLabel(u) })];
    secs.push(inputsSection(pfr ? "Heat" : "Outlet", modeSeg(modes, keys), ...shown(modes, keys).flatMap(k => (k === "coolant" ? coolant() : [fieldFor(k)])),
      h("p", { class: "fa-in-hint" }, pfr ? "Duty: spread evenly along the tube; 0: adiabatic. Coolant: at a constant temperature, through the tube wall (U on its inner area)." : "Duty 0: an adiabatic reactor. The duty includes the heat of the reactions."),
      ...(pfr ? [P("P_kPa", "Inlet pressure"), h("p", { class: "fa-in-hint" }, "Empty: the feed's pressure.")] : [
        spec.P_kPa != null ? P("P_kPa", "Outlet pressure") : P("dP_kPa", "Pressure drop"),
        h("button", { type: "button", class: "fa-mini", "data-fk": `fs-pmode-${b.id}`, on: { click: () => setS(spec.P_kPa != null ? { P_kPa: null } : { dP_kPa: null, P_kPa: 101.325 }) } },
          spec.P_kPa != null ? "Give a pressure drop instead" : "Give the outlet pressure instead"),
        h("p", { class: "fa-in-hint" }, "Empty pressure drop: none.")])));
  }
  // proposal 0013: the heater's optional sizing, the two-stream exchanger, the valve, the pump, energy streams
  if (b.type === "heater") secs.push(sizingSection({ b, spec, setS, inputsSection, uid, u, done, open: (f.folds ??= new Set()), rateable: energyOf(fs, b.id)?.role !== "in" }));
  if (b.type === "column" && (spec.mode === "rigorous" || ["absorber", "stripper"].includes(spec.configuration))) secs.push(columnSizingSection({ b, spec, setS, inputsSection, uid, done }));
  if (b.type === "hx") secs.push(...hxSections({ b, spec, setS, inputsSection, uid, u, T, P, plain, done, open: (f.folds ??= new Set()) }));
  if (b.type === "compressor" || b.type === "expander") {
    const up = b.type === "compressor", word = up ? "rise" : "drop", eta = up ? COMPRESSOR_EFFICIENCY : EXPANDER_EFFICIENCY;
    const mode = spec.ratio != null ? "r" : spec.dP_kPa != null ? "dP" : "P";
    secs.push(inputsSection("Pressure and efficiency",
      segRow("Pressure", [["P", "Outlet pressure"], ["dP", `Pressure ${word}`], ["r", "Ratio"]], mode,
        m => setS(m === "P" ? { dP_kPa: null, ratio: null, P_kPa: spec.P_kPa ?? 101.325 } : m === "dP" ? { P_kPa: null, ratio: null, dP_kPa: spec.dP_kPa ?? 100 } : { P_kPa: null, dP_kPa: null, ratio: spec.ratio ?? (up ? 3 : 0.3) }), `fs-pmode-${b.id}`),
      mode === "r" ? plain("ratio", "Pressure ratio", "outlet over inlet", up ? "3" : "0.3") : mode === "dP" ? P("dP_kPa", `Pressure ${word}`) : P("P_kPa", "Outlet pressure"),
      plain("efficiency", "Isentropic efficiency", "0 to 1", `${eta} (typical)`),
      h("p", { class: "fa-in-hint" }, up
        ? `Empty: ${eta * 100} %, the lower of the single-stage compressor efficiencies (75 and 84 %) in NETL's Process Modeling Design Parameters (2019). Give your compressor's own.`
        : `Empty: ${eta * 100} %, the lowest turbine efficiency (a boiler feed pump turbine; its steam turbines: 85 to 93.5 %) in NETL's Process Modeling Design Parameters (2019). Give your expander's own.`)));
  }
  if (b.type === "valve" || b.type === "pump") {
    const word = b.type === "valve" ? "drop" : "rise";
    secs.push(inputsSection("Pressure",
      segRow("Pressure", [["P", "Outlet pressure"], ["dP", `Pressure ${word}`]], spec.dP_kPa != null ? "dP" : "P", m => setS(m === "P" ? { dP_kPa: null, P_kPa: spec.P_kPa ?? 101.325 } : { P_kPa: null, dP_kPa: spec.dP_kPa ?? 100 }), `fs-pmode-${b.id}`),
      spec.dP_kPa != null ? P("dP_kPa", `Pressure ${word}`) : P("P_kPa", "Outlet pressure"),
      b.type === "pump" ? plain("efficiency", "Efficiency", "0 to 1", `${PUMP_EFFICIENCY} (typical)`) : null,
      b.type === "pump" ? h("p", { class: "fa-in-hint" }, `Empty: ${PUMP_EFFICIENCY * 100} %, the low end of the target pump efficiencies of 75 to 85 % (N.C. Cooperative Extension AG-452-6); the U.S. DOE sourcebook gives 35 % to more than 90 %. Give your pump's own.`) : null));
  }
  if (b.type === "pipe") secs.push(...pipeBlockSections({ b, spec, setS, inputsSection, uid, u, T, plain, numberField, segRow, selectField }));
  if (ENERGY_TARGETS.includes(b.type) || ENERGY_SOURCES.includes(b.type)) secs.push(energySection({ fs, b, put, inputsSection, uid, f, set }));
  const ownMethod = ownMethodSection({ b, fs, setS, open: (f.folds ??= new Set()), uid });
  if (ownMethod) secs.push(ownMethod);
  // inlets: add a feed to an inlet that takes one more stream
  const ins = unitType(b.type).inlets;
  if (ins.length) {
    const open = openInlets(fs).filter(x => x.startsWith(`${b.id}.`));
    const connected = (streamsOf(fs, b.id).in ?? []);
    secs.push(inputsSection("Connections",
      h("p", { class: "fa-in-hint" }, connected.length ? `In: ${connected.join(", ")}.` : "No stream comes in yet."),
      open.length ? h("button", { type: "button", class: "fa-mini", "data-fk": `fs-feed-${b.id}`, on: { click: () => {
        const r = addFeedTo(fs, open[0]); f.sel = { kind: "stream", id: r.stream }; put(r.fs);
      } } }, icon("feed", 14), "Add a feed to this inlet") : null));
  }
  if (feed) { secs.push(streamActions); return secs; }
  secs.push(inputsSection("Block", h("div", { class: "fa-in-actions" }, back,
    h("button", { type: "button", class: "fa-mini", "data-fk": `fs-del-${b.id}`, on: { click: () => deleteSelected(state, set, ui) } }, icon("trash", 14), `Delete ${blockName(b)}`))));
  return secs;
}

const UTIL_KINDS = [["", "No sizing"], ["steam", "Steam (condensing)"], ["water", "Water"], ["fluid-T", "Fluid at a constant T"], ["fluid", "Fluid, inlet and outlet"], ["electric", "Electric"]];
const ARRS = [["counterflow", "Counterflow"], ["cocurrent", "Cocurrent"], ["shell-and-tube", "Shell and tube"], ["crossflow-unmixed", "Crossflow"]];

function selectField(label, options, current, onPick, fk, uid) {
  const id = `fa-fs-${fk}-${uid}`;
  return h("label", { class: "fa-field fa-field-stack", for: id }, h("span", {}, label),
    h("select", { id, "data-fk": fk, on: { change: ev => onPick(ev.target.value) } }, ...options.map(([v, t]) => h("option", { value: v, selected: v === current }, t))));
}

/** What the fields of calculated tubes are built from (exchanger-tubes-view.js), in this form's own style. */
const tubeKit = (id, uid) => ({
  number: (label, value, onValue, key, { unit, placeholder, whole, zero, needed, title } = {}) => numberField(label, value == null ? "" : String(value), t => {
    const v = num(t);
    if (v === undefined || (v == null && needed) || (v != null && (zero ? v < 0 : !(v > 0))) || (whole && v != null && !Number.isInteger(v))) return false;
    onValue(v);
  }, { id: `${id}-t-${key}`, uid, unit, placeholder, title }),
  select: (label, options, value, onPick, key) => selectField(label, options, value, onPick, `${id}-t-${key}`, uid),
});

/** U for a block's sizing: none, a service of Table 2.2 (low end), the person's own value, or calculated inside the tubes (tubes: its settings). */
function uFields(U, onU, uid, id, { optional = true, tubes = null } = {}) {
  const src = U == null ? "" : usesTubes(U) ? "tubes" : U.value != null ? "value" : "service";
  return [
    selectField("U", [...(optional ? [["", "No U (no area)"]] : []), ["service", "A service (Lienhard and Lienhard, Table 2.2, low end)"], ["value", "Your own"], ...(tubes ? [["tubes", "Calculated inside the tubes"]] : [])], src,
      v => onU(v === "" ? null : v === "value" ? { value: 500 } : v === "tubes" ? newTubesU(...tubes.sides) : { service: "steam-water-oil" }), `${id}-usrc`, uid),
    ...(src === "tubes" && tubes ? tubeFields({ U, setU: onU, kit: tubeKit(id, uid), id, ...tubes }) : []),
    src === "service" ? selectField("Service", HEAT_TRANSFER.services.rows.map(r => [r.id, `${r.label}: ${r.bound ?? `${r.U[0]}-${r.U[1]}`} W/(m² K)`]), U.service,
      v => onU({ service: v }), `${id}-usvc`, uid) : null,
    src === "value" ? numberField("U", String(U.value), t => { const v = num(t); if (!(v > 0)) return false; onU({ value: v }); }, { id: `${id}-uval`, uid, unit: "W/(m² K)" }) : null,
  ];
}

const shellsField = (n, onN, id, uid) => numberField("Shells in series", n == null ? "" : String(n), t => { const v = num(t); if (v === undefined || (v != null && !(Number.isInteger(v) && v >= 1 && v <= 10))) return false; onN(v); }, { id: `${id}-shells`, uid, placeholder: "1" });

/** Rating (flowsheet-logic.js ratingPatch): back to the design that was rated. */
function backToDesign(spec, setS, id) {
  return h("button", { type: "button", class: "fa-mini", "data-fk": `fs-design-${id}`, on: { click: () => setS(designPatch(spec)) } },
    icon("undo", 14), spec.design ? "Back to the design" : "Design instead");
}

/** The "Rate this exchanger" button of a designed block, or why it cannot be rated yet. */
function rateButton(type, spec, setS, done, id) {
  const patch = ratingPatch(type, spec, done);
  if (!patch) return h("p", { class: "fa-in-hint" }, `Rating keeps the area and U that the design gives: ${type === "hx" ? "give U" : "choose a utility (not electric) and U"}, and let the flowsheet solve first.`);
  return h("button", { type: "button", class: "fa-mini", "data-fk": `fs-rate-${id}`,
    title: "Keep this area and U as the exchanger's specification: the outlets then follow from them",
    on: { click: () => setS(patch) } }, icon("hx", 14), `Rate this exchanger: keep ${fmtShort(patch.A_m2, 4)} m² ${usesTubes(patch.U ?? patch.sizing.U) ? "and its tubes" : `and U = ${fmtShort(patch.U?.value ?? patch.sizing.U.value, 4)} W/(m² K)`}`);
}

/** The heater's optional sizing: a utility and U give the area and the utility's consumption (not a specification). */
function sizingSection({ b, spec, setS, inputsSection, uid, u, done, open, rateable }) {
  const rating = spec.A_m2 != null;
  const z = spec.sizing ?? null, ut = z?.utility ?? null;
  const kind = !ut ? "" : ut.kind === "fluid" && ut.T_K != null ? "fluid-T" : ut.kind;
  const putZ = patch => setS({ sizing: patch == null ? null : { ...(z ?? {}), ...patch } });
  const putU = patch => putZ({ utility: { ...ut, ...patch } });
  // rating with calculated tubes: their outer surface is the area
  const putAll = patch => { const n = { ...z, ...patch }; setS({ sizing: n, ...(rating && usesTubes(n.U) ? { A_m2: tubesOuterArea(n.U, n.arrangement === "shell-and-tube" ? n.shells ?? 1 : 1) ?? spec.A_m2 } : {}) }); };
  const tf = (key, label) => numberField(label, ut?.[key] == null ? "" : String(+tToDisplay(ut[key], u).toFixed(3)), t => { const v = parseT(t, u); if (v == null) return false; putU({ [key]: v }); }, { id: `${b.id}-sz-${key}`, uid, unit: tLabel(u) });
  const pf = (key, label) => numberField(label, ut?.[key] == null ? "" : fmtShort(pToDisplay(ut[key], u), 6), t => { const v = parseP(t, u); if (v == null) return false; putU({ [key]: v }); }, { id: `${b.id}-sz-${key}`, uid, unit: u.P });
  const DEF = { steam: { kind: "steam", P_kPa: 300 }, water: { kind: "water", T_in_K: 303.15, T_out_K: 313.15 }, "fluid-T": { kind: "fluid", T_K: 423.15 },
    fluid: { kind: "fluid", T_in_K: 473.15, T_out_K: 423.15, cp_J_kgK: 2000 }, electric: { kind: "electric" } };
  return inputsSection(rating ? "Sizing (kept from the design)" : "Sizing (optional)",
    h("p", { class: "fa-in-hint" }, rating ? "The utility, its flow and U of the design. The utility heats when it enters hotter than the stream, else it cools."
      : "A utility and U give the area and the utility's flow; the outlet stays as specified."),
    rating ? h("p", { class: "fa-in-hint" }, `Utility: ${UTIL_KINDS.find(([k]) => k === kind)?.[1] ?? "none"}.`)
      : selectField("Utility", UTIL_KINDS, kind, v => putZ(v ? { utility: DEF[v], ...(v === "electric" ? {} : { U: z?.U ?? { service: "steam-water-oil" } }) } : null), `${b.id}-sz-kind`, uid),
    kind === "steam" ? pf("P_kPa", "Steam pressure") : null,
    kind === "water" || kind === "fluid" ? tf("T_in_K", "Utility inlet") : null,
    (kind === "water" || kind === "fluid") && !rating ? tf("T_out_K", "Utility outlet") : null,
    (kind === "water" || kind === "fluid") && rating ? numberField("Utility flow", ut.flow_kg_h == null ? "" : String(ut.flow_kg_h), t => { const v = num(t); if (!(v > 0)) return false; putU({ flow_kg_h: v }); }, { id: `${b.id}-sz-flow`, uid, unit: "kg/h" }) : null,
    kind === "fluid-T" ? tf("T_K", "Utility temperature") : null,
    kind === "fluid" ? numberField("Utility heat capacity", String(ut.cp_J_kgK), t => { const v = num(t); if (!(v > 0)) return false; putU({ cp_J_kgK: v }); }, { id: `${b.id}-sz-cp`, uid, unit: "J/(kg K)" }) : null,
    ...(kind && kind !== "electric" ? [...uFields(z.U, U => putAll({ U }), uid, `${b.id}-sz`, { optional: false, tubes: rating && !usesTubes(z.U) ? null
        : { sides: [["process", "Process stream"], ["utility", "Utility", dirtOf(kind)]], rated: rating, open, stream: k => k === "process", ownFluid: k => k === "utility" && kind === "fluid" } }),
      selectField("Arrangement", ARRS, z.arrangement ?? "counterflow", v => putAll({ arrangement: v, ...(v === "shell-and-tube" ? {} : { shells: null }) }), `${b.id}-sz-arr`, uid),
      z.arrangement === "shell-and-tube" ? shellsField(z.shells, n => putAll({ shells: n }), `${b.id}-sz`, uid) : null] : []),
    !rating && rateable && kind ? rateButton("heater", spec, setS, done, b.id) : null);
}

/** The name a person sees for an outlet where it differs from its port id: an absorber's or stripper's "distillate"
 *  and "bottoms" are "gas out" (the top) and "liquid out" (the bottom), the maintainer's names (2026-11-04); the ids stay,
 *  so that project files and requests keep working. */
export function outletName(block, port) {
  if (block?.type !== "column") return null;
  // the vapour + liquid condenser (proposal 0026): two distillates, named by phase
  if (block.spec?.condenser === "vapour_liquid" && !block.spec?.configuration) return { distillate: "liquid distillate", vapour_distillate: "vapour distillate" }[port] ?? null;
  if (!["absorber", "stripper"].includes(block.spec?.configuration)) return null;
  return { distillate: "gas out", bottoms: "liquid out" }[port] ?? null;
}

/** Under "Feed stages": which stream enters on which stage, and a button that exchanges two (in an absorber the gas belongs at the bottom). */
function inletList(fs, b, spec, setS, o) {
  const list = inletStages(streamsOf(fs, b.id).in ?? [], spec, o);
  return list ? h("div", { "data-fk": `fs-inlets-${b.id}` }, h("table", { class: "fa-kv" }, h("tbody", {}, ...list.map(q => h("tr", {}, h("th", { scope: "row" }, `${streamName(fs.streams.find(s => s.id === q.stream))} enters on stage`), h("td", { class: "fug-num" }, String(q.stage)))))),
    list.length === 2 && list[0].stage !== list[1].stage ? h("div", { class: "fa-in-actions" }, h("button", { type: "button", class: "fa-mini", "data-fk": `fs-swap-${b.id}`, on: { click: () => setS({ feed_stage: [list[1].stage, list[0].stage] }) } }, icon("swap", 14), "Exchange the two")) : null) : null;
}
/** What to show of the ions on the stages (proposal 0035, step E9): nothing that changes the answer. */
const ionsRow = (b, spec, setS) => segRow("Show on every stage", [["pH", "Show pH"], ["ions", "Show pH and ions"]], spec.stage_ions ? "ions" : "pH", v => setS({ stage_ions: v === "ions" ? true : null }), `fs-cions-${b.id}`);

/** "Restart from the beginning" (the maintainer, 2026-12-02: "for each independent column"): solves the flowsheet again
 *  now, once, with this column started from its own first estimate (solver.coldColumns); the other columns keep their
 *  last answers. An action, not a setting (no solver switches for users). */
function restartSection({ state, ui, set, inputsSection, b }) {
  return inputsSection("Restart",
    h("div", { class: "fa-in-actions" }, h("button", { type: "button", class: "fa-mini", "data-fk": `fs-restart-${b.id}`,
      title: `Solve again with ${b.id} from its first estimate; the other columns keep their last answers`,
      on: { click: () => restartColumn(state, ui, set, b.id) } }, icon("rotate", 14), "Restart from the beginning")));
}

/** The column's configuration (proposal 0015, M3): distillation, absorber or stripper. Switching keeps the stages, the
 *  pressure and the method, and clears what the other configuration does not take. */
function columnConfigurationRow(b, spec, setS, done) {
  const now = spec.configuration ?? "distillation";
  const DISTILLATION_KEYS = ["mode", "light_key", "heavy_key", "recovery_light_key_in_distillate", "recovery_heavy_key_in_bottoms", "reflux_ratio", "reflux_over_minimum",
    "condenser", "condenser_duty_kW", "phases", "reflux_liquid", "distillate_purity", "bottoms_purity"];
  return segRow("Column", [["distillation", "Distillation"], ["absorber", "Absorber"], ["stripper", "Stripper"]], now, v => {
    if (v === now) return;
    if (v === "distillation") {
      return setS({ configuration: null, reboiler: null, stage_duties_kW: null, boilup_ratio: null, bottoms_kmol_h: null, reboiler_duty_kW: null,
        mode: "rigorous", feed_stage: Math.max(2, Math.round((spec.stages ?? 20) / 2)), stages: Math.max(3, spec.stages ?? 20), reflux_ratio: 2,
        distillate_kmol_h: done?.state?.top_gas_kmol_h != null ? +done.state.top_gas_kmol_h.toPrecision(4) : null });
    }
    setS({ configuration: v, ...Object.fromEntries(DISTILLATION_KEYS.map(k => [k, null])), feed_stage: null, stages: spec.stages ?? 8,
      ...(v === "absorber" || spec.reboiler !== "partial" ? { reboiler: null, boilup_ratio: null, bottoms_kmol_h: null, distillate_kmol_h: null, reboiler_duty_kW: null } : {}) });
  }, `fs-cconf-${b.id}`);
}

/** The rigorous column's optional sizing (proposal 0015, M2b): the diameter by Fair's method, or a given one checked. */
function columnSizingSection({ b, spec, setS, inputsSection, uid, done }) {
  const z = spec.sizing ?? null, mode = !z ? "" : z.diameter_m != null ? "checked" : "sized";
  const putZ = patch => setS({ sizing: patch == null ? null : { ...(z ?? {}), ...patch } });
  const field = (key, label, unit, placeholder, ok, scale = 1) => numberField(label, z?.[key] == null ? "" : String(+(z[key] * scale).toPrecision(6)), t => {
    const v = num(t); if (v === undefined || (v != null && !ok(v))) return false; putZ({ [key]: v == null ? null : v / scale });
  }, { id: `${b.id}-csz-${key}`, uid, unit, placeholder });
  return inputsSection("Diameter and flooding (optional)",
    selectField("Sizing", [["", "None"], ["sized", "Size the diameter"], ["checked", "Check a given diameter"]], mode,
      v => putZ(v === "" ? null : v === "sized" ? { diameter_m: null } : { diameter_m: z?.diameter_m ?? +(done?.sizing?.dimensions?.D_m ?? 1).toPrecision(3) }), `${b.id}-csz-mode`, uid),
    ...(mode ? [
      mode === "checked" ? field("diameter_m", "Column diameter", "m", "", v => v > 0) : null,
      field("tray_spacing_m", "Tray spacing", "m, 0.15 to 0.9", "0.6", v => v >= 0.15 && v <= 0.9),
      field("design_fraction", "Design fraction of flooding", "%", "80", v => v > 0 && v <= 100, 100),
      selectField("Trays", [["sieve", "Sieve"], ["valve", "Valve"], ["bubble-cap", "Bubble cap"]], z.tray ?? "sieve", v => putZ({ tray: v }), `${b.id}-csz-tray`, uid),
    ] : []));
}

/** The two-stream exchanger: one specification, pressure drops, and U (optional) for the area. */
function hxSections({ b, spec, setS, inputsSection, uid, u, T, P, plain, done, open }) {
  const calculated = usesTubes(spec.U), rated = spec.A_m2 != null, tubes = { sides: [["cold", "Cold stream"], ["hot", "Hot stream"]], rated, open };
  // rating with tubes: their outer surface is the area
  const area = (U, shells = spec.shells) => (rated && usesTubes(U) ? { A_m2: tubesOuterArea(U, spec.arrangement === "shell-and-tube" ? shells : 1) ?? spec.A_m2 } : {});
  const setU = U => setS({ U, ...area(U) });
  const drops = [["hot", "Hot side pressure drop"], ["cold", "Cold side pressure drop"]].map(([k, label]) => (dropUsed(spec.U, k) ? h("p", { class: "fa-in-hint" }, `${label}: calculated in the tubes.`) : P(`dP_${k}_kPa`, label)));
  const shells = spec.arrangement === "shell-and-tube" ? shellsField(spec.shells, n => setS({ shells: n, ...(rated && calculated ? { A_m2: tubesOuterArea(spec.U, n ?? 1) ?? spec.A_m2 } : {}) }), b.id, uid) : null;
  const arrange = v => setS({ arrangement: v, ...(v === "shell-and-tube" ? {} : { shells: null }), ...(rated && calculated ? { A_m2: tubesOuterArea(spec.U, v === "shell-and-tube" ? spec.shells ?? 1 : 1) ?? spec.A_m2 } : {}) });
  if (spec.A_m2 != null) {
    return [
      inputsSection("Rating",
        calculated ? h("p", { class: "fa-in-hint" }, `Area: ${fmtShort(spec.A_m2, 4)} m², the outer surface of the tubes below. Both outlets follow from it.`) : plain("A_m2", "Area of the exchanger", "m²"),
        calculated ? null : h("p", { class: "fa-in-hint" }, "The area and U of the design are kept; both outlets follow from them. Change the area or U to rate another exchanger."),
        backToDesign(spec, setS, b.id),
        ...drops),
      inputsSection("U and arrangement (kept from the design)",
        ...uFields(spec.U, setU, uid, `${b.id}-hx`, { optional: false, tubes: calculated ? tubes : null }),
        selectField("Arrangement", ARRS, spec.arrangement ?? "counterflow", arrange, `${b.id}-hx-arr`, uid), shells),
    ];
  }
  const KINDS = [["T_hot_out_K", "Hot T out"], ["T_cold_out_K", "Cold T out"], ["VF_hot_out", "Hot VF"], ["VF_cold_out", "Cold VF"], ["duty_kW", "Duty"], ["dTmin_K", "Min ΔT"]];
  const cur = KINDS.find(([k]) => spec[k] != null)?.[0] ?? null;
  return [
    inputsSection("Specification",
      segRow("Specification", KINDS, cur, k => setS(Object.fromEntries(KINDS.map(([x]) => [x, x === k ? spec[x] ?? { T_hot_out_K: 320, T_cold_out_K: 330, VF_hot_out: 0, VF_cold_out: 1, duty_kW: 100, dTmin_K: 10 }[x] : null]))), `fs-hxspec-${b.id}`),
      cur === "T_hot_out_K" || cur === "T_cold_out_K" ? T(cur, cur === "T_hot_out_K" ? "Hot outlet temperature" : "Cold outlet temperature")
        : cur === "duty_kW" ? plain("duty_kW", "Duty", "kW", "heat exchanged") : cur === "dTmin_K" ? plain("dTmin_K", "Minimum approach", "K")
        : cur ? plain(cur, cur === "VF_hot_out" ? "Hot outlet vapour fraction" : "Cold outlet vapour fraction", "mol/mol", "0 to 1") : h("p", { class: "fa-in-hint" }, "Choose one; the other outlet follows from the energy balance."),
      ...drops),
    inputsSection("Area (optional)",
      ...uFields(spec.U, setU, uid, `${b.id}-hx`, { tubes }),
      selectField("Arrangement", ARRS, spec.arrangement ?? "counterflow", arrange, `${b.id}-hx-arr`, uid), shells,
      h("p", { class: "fa-in-hint" }, "Each side's temperature follows its own curve, in zones; a temperature cross is an error."),
      cur ? rateButton("hx", spec, setS, done, b.id) : null),
  ];
}

/** The form of a selected energy stream: an energy feed (its duty and the block it goes to), the heat of one block into
 *  another, or a block's own energy stream (its duty, which can be taken out of the drawing). Null when it is gone. */
function energyInputs({ fs, f, put, set, inputsSection, uid, back }) {
  const tryPut = fn => { try { put(fn()); } catch (e) { f.note = e.message; set({}); } };
  const q = (fs.energyStreams ?? []).find(x => x.id === f.sel.id);
  const del = (label, fn) => h("button", { type: "button", class: "fa-mini", "data-fk": "fs-qdelete", on: { click: fn } }, icon("trash", 14), label);
  if (q && !q.from) {
    const targets = [...(q.to ? [q.to] : []), ...fs.blocks.filter(b => ENERGY_TARGETS.includes(b.type) && !energyOf(fs, b.id)).map(b => b.id)];
    return [back, inputsSection(`Energy feed ${q.id}`,
      h("p", { class: "fa-in-hint" }, "A given duty into a heater/cooler or a flash drum: the block calculates its outlet from it. + heat in, − heat out."),
      numberField("Duty", String(q.duty_kW ?? 0), t => { const v = num(t); if (v == null) return false; put(setEnergyDuty(fs, q.id, v)); }, { id: `${q.id}-duty`, uid, unit: "kW", title: "+ heat into the block, − heat out" }),
      selectField("Goes to", [["", "Not connected"], ...targets.map(t => [t, t])], q.to ?? "", v => tryPut(() => (v ? connectEnergyFeed(fs, q.id, v) : disconnectEnergy(fs, q.id))), `${q.id}-to`, uid),
      h("p", { class: "fa-in-hint" }, q.to ? `Drag it to move it; disconnect it here, and ${q.to} needs its own specification again.` : "Drag it onto a heater/cooler or a flash drum, or choose one here."),
      del(`Delete ${q.id}`, () => { f.sel = null; f.note = `Energy feed ${q.id} deleted${q.to ? `: ${q.to} needs its own specification again` : ""}.`; put(removeEnergy(fs, q.id)); }))];
  }
  if (q) {
    return [back, inputsSection(`Energy stream ${q.id}`,
      h("p", { class: "fa-in-hint" }, `The heat that ${q.from} gives up goes into ${q.to}; ${q.to} calculates its outlet from it.`),
      del(`Remove ${q.id}`, () => { f.sel = null; f.note = `${q.id} removed: ${q.to} needs its own specification again.`; put(removeEnergy(fs, q.id)); }))];
  }
  const b = f.sel.block && fs.blocks.find(x => x.id === f.sel.block);
  if (!b || b.energy === false) return null;
  const work = unitType(b.type).energy === "work";
  return [back, inputsSection(`${work ? "Work" : "Energy"} stream ${f.sel.id}`,
    h("p", { class: "fa-in-hint" }, `The ${work ? "power" : "duty"} of ${blockName(b)}, calculated from its specification (+ into the block, − out).`),
    work ? null : h("p", { class: "fa-in-hint" }, "Taken out of the drawing, the block still calculates its duty: it stays in its results and in the energy balance."),
    work ? null : del("Take it out of the drawing", () => { f.sel = null; put(showEnergy(fs, b.id, false)); }),
    h("button", { type: "button", class: "fa-mini", "data-fk": "fs-qblock", on: { click: () => { f.sel = { kind: "block", id: b.id }; set({}); } } }, icon("chevronUp", 14), `Go to ${blockName(b)}`))];
}

/** A block's energy stream: an energy feed (a given duty), or its heat into another block; or a way to add one. */
function energySection({ fs, b, put, inputsSection, uid, f, set }) {
  const conn = energyOf(fs, b.id);
  const tryPut = fn => { try { put(fn()); } catch (e) { f.note = e.message; set({}); } };
  if (conn) {
    const q = conn.stream;
    return inputsSection(`Energy stream ${q.id}`,
      conn.role === "in" && !q.from
        ? numberField("Duty of the energy feed", String(q.duty_kW ?? 0), t => { const v = num(t); if (v == null || v === undefined) return false; put(setEnergyDuty(fs, q.id, v)); }, { id: `${b.id}-qfeed`, uid, unit: "kW", title: "+ heat into the block, - heat out" })
        : h("p", { class: "fa-in-hint" }, conn.role === "in" ? `The heat that ${q.from} gives up comes in here.` : `Its heat goes to ${q.to}.`),
      h("p", { class: "fa-in-hint" }, conn.role === "in" ? "The block takes its duty from the stream: give its outlet pressure only." : "The block's duty is calculated from its outlet; the other block takes it."),
      h("button", { type: "button", class: "fa-mini", "data-fk": `fs-qrm-${b.id}`, on: { click: () => put(removeEnergy(fs, q.id)) } }, icon("trash", 14), `Remove ${q.id}`));
  }
  const targets = ENERGY_SOURCES.includes(b.type) ? energyTargets(fs, b.id) : [];
  // energy feeds on the drawing that are not connected yet
  const loose = ENERGY_TARGETS.includes(b.type) ? (fs.energyStreams ?? []).filter(q => !q.from && !q.to).map(q => q.id) : [];
  return inputsSection("Energy stream",
    b.energy === false ? h("p", { class: "fa-in-hint" }, "Its energy stream is not drawn; its duty is still calculated (in the results and the energy balance).") : null,
    b.energy === false ? h("button", { type: "button", class: "fa-mini", "data-fk": `fs-qshow-${b.id}`, on: { click: () => put(showEnergy(fs, b.id, true)) } }, icon("energy", 14), "Show its energy stream") : null,
    loose.length ? selectField("Connect an energy feed", [["", "Choose an energy feed…"], ...loose.map(q => [q, q])], "", v => { if (v) tryPut(() => connectEnergyFeed(fs, v, b.id)); }, `${b.id}-qloose`, uid) : null,
    ENERGY_TARGETS.includes(b.type) ? h("button", { type: "button", class: "fa-mini", "data-fk": `fs-qfeed-${b.id}`,
      on: { click: () => tryPut(() => addEnergyFeed(fs, b.id, b.spec?.duty_kW ?? 100).fs) } }, icon("plus", 14), "Add an energy feed (a given duty)") : null,
    targets.length ? selectField("Send its heat to", [["", "Choose a heater or drum…"], ...targets.map(t => [t, t])], "", v => { if (v) tryPut(() => connectEnergy(fs, b.id, v).fs); }, `${b.id}-qto`, uid) : null,
    h("p", { class: "fa-in-hint" }, "Given an energy stream, a block calculates its outlet from it; given its outlet, its duty goes out as an energy stream."));
}

/** What the property method cannot do with the chosen components, as one message ("" when it can use them all). */
/** One click to the method a mixture with light gases needs: Peng-Robinson for both phases. */
function usePR(state, set) {
  return h("button", { type: "button", class: "fa-mini", "data-fk": "fs-use-pr", title: "Peng–Robinson for every block and stream (Method page)",
    on: { click: () => set({ flowsheet: { ...state.flowsheet, thermo: { ...state.flowsheet.thermo, model: "PR", vapour: "ideal" } } }) } }, icon("cubic", 15), "Use Peng–Robinson");
}

/** The line of the warning about salts under another method; undefined: the message's own first words. */
const saltTitle = problem => (/falls apart into ions/.test(problem) ? "Salts, acids and caustic need another method" : undefined);
/** The button under a method problem: salts need the method for ions, light gases an equation of state. */
const methodFix = (problem, state, set) => (/add water to the components/.test(problem) ? [] : [/Salts in water/.test(problem) ? useIonsButton(state, set) : usePR(state, set)]);

/** The MHV1 rule's answer for the flowsheet's components: the engine's refusal as it is, else each pair's source. */
function mhv1Note(fs, userData) {
  const st = mhv1Status(fs.components, fs.thermo.model, userData);
  if (!st.ok) return warning(st.message, { title: `${st.method}: not available for these components`, attrs: { role: "alert", "data-fk": "fs-mhv1-refused" }, open: true });
  return h("div", { class: "fa-in-hint", "data-fk": "fs-mhv1-pairs" },
    h("p", {}, `${st.method}: the NRTL parameters of each pair, taken from the first of: a set fitted inside the rule to high-pressure data, the pair's NRTL set of the databank, else g^E = 0 (a light gas with a polar liquid is refused).`),
    h("ul", {}, ...st.pairs.map(p => h("li", {}, `${p.pair}: ${p.source}`))),
    ...st.warnings.map(w => warning(w, { attrs: { role: "note", "data-fk": "fs-mhv1-warning" } })));
}
/** Does a unit calculate with the method for salts in water: its own, or the flowsheet's? */
const isIonMethod = (fs, b) => knowsIons(b?.spec?.method?.model ?? fs.thermo.model);
const PHASE_WORDS = { vapour: "vapour", liquid: "liquid", aqueous: "in water, with ions" };
const phaseOf = r => (r.phase in PHASE_WORDS ? r.phase : "vapour");
/** What a reactor with a method for ions says: which reactions need writing. */
const BY_THEMSELVES = "Neutralisation, gas and crystals happen by themselves, with their heat. Write only slow reactions.";
/** A reactor with ions in its result: pH, density, gas, crystals, and the heat of the slow reactions in dilute water. */
function waterRows(q, u) {
  const w = q?.water, slow = Object.entries(q?.heats ?? {});
  if (!w) return [];
  const gas = Object.entries(w.gas).filter(([, v]) => v > 1e-9 * (w.gas_kg_h || 1)).map(([c, v]) => `${nameOf(c)} ${fmtShort(v, 4)} kmol/h`);
  return [w.pH != null ? ["pH", fmtShort(w.pH, 4)] : null,
    w.density_kg_m3 != null ? ["Density of the solution", `${fmtShort(w.density_kg_m3, 5)} kg/m³${w.volume_assumed ? ` (partly an estimate: ${w.volume_assumed.join(", ")})` : ""}`] : null,
    w.viscosity_Pa_s != null ? ["Viscosity of the solution", viscosityText(w.viscosity_Pa_s, u)] : null,
    w.gas_kg_h > 0 ? ["Gas", `${fmtShort(w.gas_kg_h, 5)} kg/h: ${gas.join(", ")}`] : null,
    ...w.crystals.map(c => [`Crystals of ${c.crystal}`, `${fmtShort(c.kg_h, 5)} kg/h`]),
    slow.length && slow.every(([, v]) => v.dH_water_J_mol != null) ? ["Heat of the slow reactions (− released)", kWText(slow.reduce((a, [id, v]) => a + v.dH_water_J_mol * q.extents_kmol_h[id] / 3600, 0), u, 4)] : null];
}
const strongOf = s => { const q = heatOnly(s); return q ? `${q.name} ${q.percent.toFixed(1)} %, heat only` : null; };
/** Water with salts, acids or caustic: density, viscosity and heat conductivity of its liquid (src/thermo/electrolyte/solution.js). */
const solutionOf = s => { const q = s?.phases?.find(p => p.aqueous)?.aqueous; return q?.density_kg_m3 != null ? q : null; };
const thick = (mu, u) => (u.viscosity === "Pa s" ? mu : 1000 * mu), thickUnit = u => (u.viscosity === "Pa s" ? "Pa s" : "mPa s"), viscosityText = (mu, u) => `${fmtShort(thick(mu, u), 3)} ${thickUnit(u)}`;
const pHOf = s => s.phases?.find(p => p.aqueous)?.aqueous.pH ?? null;
function methodProblem(ids, thermo, blocks = []) {
  const eos = ["PR", "SRK"].includes(thermo.model);
  const list = xs => `${xs.map(nameOf).join(", ")} ha${xs.length === 1 ? "s" : "ve"}`;
  const them = xs => (xs.length === 1 ? "it" : "them");
  // an inert solid passes every method (src/equilibrium/inert-solids.js): it takes no part in the phase equilibrium
  const salts = ids.filter(c => byId().get(c)?.electrolyte || String(c).startsWith("salt:"));
  if (knowsIons(thermo.model)) return ids.includes("water") ? "" : "Salts in water: add water to the components.";
  if (salts.length && !blocks.some(b => methodParts(b.spec?.method).some(p => knowsIons(p.method?.model)))) {
    return `${salts.map(nameOf).join(", ")}: a salt, acid or base falls apart into ions, which ${modelName(thermo.model)} does not know. Choose the method "Salts in water", here or in the form of every unit that it passes.`;
  }
  const fluid = ids.filter(c => !byId().get(c)?.solid && !salts.includes(c));
  // gases with water as the only liquid dissolve by Henry's law (proposal 0017), as the engine calculates them (src/thermo/system.js)
  const dissolve = HENRY_MODELS.includes(thermo.model) && (thermo.vapour ?? "ideal") === "ideal" && fluid.includes("water") && fluid.every(c => c === "water" || HENRY_GASES.includes(c));
  if (dissolve) return "";
  const gases = eos ? [] : fluid.filter(c => !byId().get(c)?.activity);
  if (gases.length) return `${gases.map(nameOf).join(", ").replace(/, ([^,]*)$/, " and $1")} ${gases.length === 1 ? "is a light gas" : "are light gases"}: an activity model (${modelName(thermo.model)}) describes liquids, so it cannot calculate ${them(gases)}. Use Peng–Robinson or SRK, as gas-phase reactors and synthesis loops are simulated.`;
  const noRq = thermo.model === "UNIQUAC" ? fluid.filter(c => !byId().get(c)?.uniquac) : [];
  if (noRq.length) return `${list(noRq)} no UNIQUAC r and q (no open data yet), so UNIQUAC cannot use ${them(noRq)}: choose NRTL in the Method page.`;
  const noGroups = thermo.model === "MOD-UNIFAC-2" ? fluid.filter(c => !byId().get(c)?.modUnifac) : [];
  if (noGroups.length) return `${list(noGroups)} no Mod. UNIFAC 2.0 groups, so Mod. UNIFAC 2.0 cannot use ${them(noGroups)}: choose NRTL in the Method page.`;
  return "";
}

function setupSections({ state, set, ui, uid, inputsSection, st }) {
  const f = ensureUi(ui), fs = state.flowsheet;
  const all = listComponents({ userData: drawing, electrolytes: true });
  const eos = ["PR", "SRK"].includes(fs.thermo.model), ions = knowsIons(fs.thermo.model);
  const changeComps = ids => { const r = setComponents(fs, ids); f.note = r.note; set({ flowsheet: r.fs }); };
  // type a name, formula or CAS number (component-picker.js); every component can be chosen, and the Components and
  // Method pages say when the property method cannot use one (methodProblem)
  const add = componentPicker({
    id: `fa-fs-addcomp-${uid}`, fk: "fs-addcomp", label: "Add a component", clearOnPick: true,
    components: all.filter(c => !fs.components.includes(c.id)),
    more: q => typedSalts(q).filter(c => !fs.components.includes(c.id)).map(c => ({ ...c, electrolyte: true })),
    status: c => (c.electrolyte ? (ions ? {} : { note: "salt, acid or base: needs the method Salts in water" }) : ions || eos || c.activity ? {} : { note: "gas: needs Peng–Robinson or SRK" }),
    placeholder: fs.components.length ? "Add: name, formula, CAS…" : "Choose: name, formula, CAS…",
    onPick: id => { if (id) changeComps([...fs.components, id]); },
  });
  const chips = fs.components.map(c => h("li", { class: "fa-chip" }, h("span", {}, nameOf(c)),
    h("button", { type: "button", class: "fa-chip-x", "aria-label": `Remove ${nameOf(c)}`, "data-fk": `fs-rm-${c}`, on: { click: () => changeComps(fs.components.filter(x => x !== c)) } }, "×")));
  const setThermo = patch => {
    const thermo = { ...fs.thermo, ...patch };
    f.note = "";
    set({ flowsheet: { ...fs, thermo } });
  };
  if (f.setup === "reactions") return reactionSections({ state, fs, f, set, uid, inputsSection });
  if (f.setup === "design") {
    // the classic layout: the Design specs page fills the canvas; here, the way back to the drawing
    return [inputsSection("Design specifications",
      h("div", { class: "fa-in-actions" }, h("button", { type: "button", class: "fa-mini", "data-fk": "fs-ds-back",
        on: { click: () => { f.setup = "components"; set({}); } } }, "Back to the drawing")))];
  }
  if (f.setup === "method") {
    // the Method page: the property method and the recycle solver
    return [methodSection({ state, set, fs, eos, setThermo, inputsSection, uid, problem: methodProblem(fs.components, fs.thermo, fs.blocks) }),
      ...solverSection({ fs, set, uid, inputsSection })];
  }
  const secs = [];

  // the components and, once there are blocks, what is missing; no hints (the maintainer, 2026-10-22: "do not write
  // anything, people would know. only if there are errors"): the method is in the toolbar, the blocks in the palette
  secs.push(inputsSection("1. Components",
    chips.length ? h("ol", { class: "fa-chips", "aria-label": "Components of the flowsheet" }, ...chips) : null,
    methodProblem(fs.components, fs.thermo, fs.blocks) ? warning(methodProblem(fs.components, fs.thermo, fs.blocks), { attrs: { role: "alert", "data-fk": "fs-comp-problem" }, open: /Salts in water/.test(methodProblem(fs.components, fs.thermo, fs.blocks)), title: saltTitle(methodProblem(fs.components, fs.thermo, fs.blocks)), details: methodFix(methodProblem(fs.components, fs.thermo, fs.blocks), state, set) }) : null,
    h("div", { class: "fa-add" }, add)));
  const units = fs.blocks.filter(b => b.type !== "product");
  if (fs.components.length && units.length) secs.push(inputsSection("Flowsheet status",
        h("div", {}, st ? h("div", { class: `fa-dof ${st.ready ? "is-ok" : "is-bad"}`, role: "status" }, st.message) : null,
          h("ul", { class: "fa-dof-list" }, ...(st ? [...st.structure.map(p => h("li", {}, p.message)),
            ...Object.entries(st.blocks).filter(([, b]) => !b.ok).map(([id, b]) => h("li", {}, h("button", { type: "button", class: "fa-link", "data-fk": `fs-go-${id}`,
              on: { click: () => { f.sel = { kind: "block", id }; set({}); } } }, feedStreamOf(fs, id) ? streamName(feedStreamOf(fs, id)) : blockName(fs.blocks.find(x => x.id === id)) ?? id), ": ", withoutKeys(b.message.replace(/^[^:]+: /, ""))))] : [])))));
  return secs;
}

/** A reaction as words: reactants → products, each with its coefficient (1 is left out). */
function equation(r) {
  const side = sign => Object.entries(r.stoichiometry ?? {}).filter(([, v]) => Math.sign(v) === sign)
    .map(([c, v]) => `${Math.abs(v) === 1 ? "" : `${fmtShort(Math.abs(v), 4)} `}${nameOf(c)}`);
  const a = side(-1), b = side(1);
  return a.length || b.length ? `${a.join(" + ") || "…"} → ${b.join(" + ") || "…"}` : "no coefficients yet";
}

/** What CHEPTA makes of a reaction: its check (balance), and ΔrH° and K at 298.15 K where the formation data allow. */
function reactionCheck(r) {
  let c;
  try { c = checkReaction(r, { userData: drawing }); } catch (e) { return { ok: false, message: e.message.replace(/^[^:]+: /, "") }; }
  let props = null, missing = null;
  try { props = reactionProperties(c, 298.15, { userData: drawing }); } catch (e) { missing = e.message.replace(/^[^:]+: /, ""); }
  return { ok: true, checked: c, props, missing };
}

/** The Reactions page (proposal 0010, step 7): the flowsheet's reactions, each with its check, heat and K. */
function reactionSections({ state, fs, f, set, uid, inputsSection }) {
  const put = (next, note = "") => { f.note = note; set({ flowsheet: next }); };
  const list = fs.reactions ?? [];
  const exported = h("div", { class: "fug-foot", "aria-live": "polite" });
  const intro = inputsSection("3. Reactions",
    h("p", { class: "fa-in-hint" }, "The reactions of the process, written once; each conversion reactor uses those you choose in it. CHEPTA ships components, not reactions: write your own, or import a list saved from another project."),
    !fs.components.length ? h("p", { class: "fa-in-hint" }, "Choose the components first: a reaction is written with them.") : null,
    h("div", { class: "fa-in-actions" },
      h("button", { type: "button", class: "fa-mini", "data-fk": "fs-rx-add", disabled: !fs.components.length,
        on: { click: () => { const r = addReaction(fs); f.open = r.id; put(r.fs); } } }, icon("plus", 14), "Add a reaction"),
      h("button", { type: "button", class: "fa-mini", "data-fk": "fs-rx-export", disabled: !list.length, title: "Save the reactions as a file, to use them in another project",
        on: { click: () => {
          // outside Claude nothing is said, as before
          saveFile({ data: JSON.stringify(reactionsFile(fs), null, 1), type: "application/json",
            filename: `${(state.title || "flowsheet").replace(/[\\/:*?"<>|]+/g, "-")} - reactions.json`,
            say: t => { exported.textContent = t; }, saved: "", instead: "use Copy (File > Copy) for the whole project" });
        } } }, icon("download", 14), "Export reactions"),
      h("label", { class: "fa-mini", "data-fk": "fs-rx-import", title: "Add the reactions of a file saved with Export reactions" }, icon("file", 14), "Import reactions",
        h("input", { type: "file", accept: ".json,application/json", style: "display:none", on: { change: async ev => {
          const file = ev.target.files?.[0]; if (!file) return;
          try { const r = importReactions(fs, JSON.parse(await file.text())); put(r.fs, r.note); }
          catch (e) { f.note = `The reactions could not be imported: ${e.message}`; set({}); }
        } } }))),
    exported);
  // the global reactions (the maintainer, 2026-10-28): saved from either the Flowsheet or the Reactor workspace, added
  // to this one with a click
  const shared = state.sharedReactions ?? [];
  const secs = [intro];
  if (shared.length) secs.push(inputsSection("Global reactions",
    h("p", { class: "fa-in-hint" }, "Saved with \"Save global\" in the Flowsheet or the Reactor workspace; add one here to use it."),
    ...shared.map((g, k) => h("div", { class: "fa-in-actions" }, h("span", {}, h("b", {}, g.name || g.id), " ", h("span", { class: "fa-in-hint" }, equation(g))),
      hasShared(fs, g) ? h("span", { class: "fa-in-hint" }, "in use here")
        : h("button", { type: "button", class: "fa-mini", "data-fk": `fs-rx-addglobal-${k}`, disabled: !fs.components.length,
          on: { click: () => { try { const r = importReactions(fs, [g]); put(r.fs, r.note); } catch (e) { f.note = e.message; set({}); } } } }, icon("plus", 14), "Add here"),
      h("button", { type: "button", class: "fa-mini", "data-fk": `fs-rx-dropglobal-${k}`, title: "Remove it from the global list (the reactions already added stay)",
        on: { click: () => set({ sharedReactions: shared.filter((_, j) => j !== k) }) } }, icon("trash", 14))))));
  const ions = fs.blocks.some(b => isIonMethod(fs, b)) || isIonMethod(fs);
  /** The ions of a reaction in water: the coefficients of those it has, and a list to add one. */
  const ionFields = (r, coef, change) => {
    const has = Object.keys(coef).filter(c => isSpecies(c) && !fs.components.includes(c));
    return [...has.map(c => numberField(c, String(coef[c]), t => { const v = num(t); if (v === undefined) return false; change({ [c]: v }); }, { id: `rx-${r.id}-ion-${c}`, uid, placeholder: "–" })),
      selectField("Add an ion", [["", "choose"], ...listSpecies().filter(s => s.charge && !has.includes(s.id)).map(s => [s.id, `${s.id}  ${s.name}`])], "", v => { if (v) change({ [v]: -1 }); }, `fs-rx-ion-${r.id}`, uid)];
  };
  if (ions && !list.length) intro.append(h("p", { class: "fa-in-hint", "data-fk": "fs-rx-ions" }, BY_THEMSELVES));
  for (const r of list) {
    const chk = reactionCheck(r), coef = r.stoichiometry ?? {};
    const users = fs.blocks.filter(b => REACTION_USERS.includes(b.type) && (b.spec?.reactions ?? []).some(e => (typeof e === "string" ? e : e.reaction) === r.id)).map(blockName);
    const nameInp = h("input", { type: "text", value: r.name ?? "", placeholder: r.id, maxlength: 60, "data-fk": `fs-rx-name-${r.id}`, "aria-label": `Name of reaction ${r.id}`,
      on: { change: ev => put(setReaction(fs, r.id, { name: ev.target.value.trim() || null })) } });
    const chips = side => Object.entries(coef).filter(([, v]) => Math.sign(v) === side).map(([c, v]) =>
      h("span", { class: "fa-rx-chip" }, `${Math.abs(v) === 1 ? "" : `${fmtShort(Math.abs(v), 4)} `}${nameOf(c)}`));
    const status = !Object.keys(coef).length ? h("div", { class: "fa-dof is-bad", role: "status" }, "Give the coefficients below: negative for reactants, positive for products.")
      : chk.ok ? h("div", { class: "fa-dof is-ok", role: "status", "data-fk": `fs-rx-ok-${r.id}` }, icon("check", 14), chk.checked.balance.text.replace(/^balanced: /, "Balanced: "))
        : h("div", { class: "fa-dof is-bad", role: "status", "data-fk": `fs-rx-bad-${r.id}` }, chk.message);
    const p = chk.props;
    const heat = !chk.ok ? null : p ? h("div", { class: "fa-rx-props", "data-fk": `fs-rx-props-${r.id}` },
      h("div", {}, h("b", {}, `ΔrH° = ${fmtShort(p.dH_J_mol / 1000, 5)} kJ/mol`), `, ${p.dH_J_mol < 0 ? "exothermic" : "endothermic"}`),
      p.dG_J_mol != null ? h("div", {}, `ΔrG° = ${fmtShort(p.dG_J_mol / 1000, 5)} kJ/mol, K = ${fmtShort(p.K, 4)}`) : null,
      h("div", { class: "fa-in-hint" }, `At 298.15 K; standard state: ${p.standardState}; from the components' formation data.`))
      : warning(`No heat of reaction from formation data: ${chk.missing} Give it below, with its source, to use this reaction in a reactor.`, { attrs: { role: "note" } });
    const given = r.heatOfReaction ?? {};
    const setGiven = patch => {
      const next = { ...given, ...patch };
      for (const k of Object.keys(next)) if (next[k] == null || next[k] === "") delete next[k];
      put(setReaction(fs, r.id, { heatOfReaction: Object.keys(next).length ? next : null }));
    };
    secs.push(inputsSection(`Reaction ${r.name || r.id}`,
      h("label", { class: "fa-field fa-field-stack" }, h("span", {}, "Name"), nameInp),
      h("div", { class: "fa-rx-eq", "aria-label": `Equation: ${equation(r)}` }, ...chips(-1), h("span", { class: "fa-rx-arrow" }, "→"), ...chips(1)),
      status,
      segRow("Phase", [["vapour", "Vapour"], ["liquid", "Liquid"], ...(ions || r.phase === "aqueous" ? [["aqueous", "In water"]] : [])], phaseOf(r), v => put(setReaction(fs, r.id, { phase: v })), `fs-rx-phase-${r.id}`),
      h("p", { class: "fa-in-hint" }, r.phase === "aqueous" ? "In water, with ions. Standard state: 1 mol per kg of water, very dilute; K = Π a^ν." : r.phase === "liquid" ? "Standard state: each pure liquid; K = Π (γ x)^ν." : "Standard state: each ideal gas at 100 kPa; K = Π (f / P°)^ν."),
      r.phase === "aqueous" ? h("p", { class: "fa-in-hint", "data-fk": `fs-rx-self-${r.id}` }, "Only slow reactions. Neutralisation, dissociation, dissolved gas and crystals happen by themselves in every stream.") : null,
      h("div", { class: "fa-rx-coefs", role: "group", "aria-label": "Coefficients" },
        h("div", { class: "fa-in-hint" }, "Coefficients (− reactant, + product, empty: not in the reaction)"),
        ...fs.components.map(c => numberField(nameOf(c), coef[c] == null ? "" : String(coef[c]), t => {
          const v = num(t); if (v === undefined) return false;
          put(setReaction(fs, r.id, { stoichiometry: { [c]: v } }));
        }, { id: `rx-${r.id}-${c}`, uid, placeholder: "–" })),
        ...(r.phase === "aqueous" ? ionFields(r, coef, v => put(setReaction(fs, r.id, { stoichiometry: v }))) : [])),
      chk.ok && chk.checked.species ? h("p", { class: "fa-in-hint", "data-fk": `fs-rx-net-${r.id}` }, `In the water: ${equation({ stoichiometry: chk.checked.species })}`) : null,
      heat,
      h("details", { class: "fa-rx-given", ...(given.dH_J_mol != null || (chk.ok && !p) ? { open: true } : {}) },
        h("summary", {}, "Heat of reaction you give (used only where a component has no open enthalpy of formation)"),
        numberField("ΔrH at 298.15 K", given.dH_J_mol == null ? "" : String(given.dH_J_mol / 1000), t => {
          const v = num(t); if (v === undefined) return false; setGiven({ dH_J_mol: v == null ? null : v * 1000 });
        }, { id: `rx-dh-${r.id}`, uid, unit: "kJ/mol", placeholder: "– exothermic" }),
        h("label", { class: "fa-field fa-field-stack" }, h("span", {}, "Its source"),
          h("input", { type: "text", value: given.source ?? "", placeholder: "article, table, page", "data-fk": `fs-rx-src-${r.id}`,
            on: { change: ev => setGiven({ source: ev.target.value.trim() || null }) } }))),
      h("details", { class: "fa-rx-given", ...(r.rate ? { open: true } : {}) },
        h("summary", { "data-fk": `fs-rx-kinetics-${r.id}` }, r.rate ? `Kinetics: ${FORM_LABEL[r.rate.form] ?? r.rate.form}` : "Kinetics (for the CSTR and the plug-flow reactor)"),
        kineticsEditor({ r, species: chk.checked?.species ?? null, uid, numberField, segRow, nameOf, selectField: (label, options, current, onPick, fk) => selectField(label, options, current, onPick, fk, uid),
          setRate: (rate, extra) => put(setReaction(fs, r.id, { rate, ...(extra ?? {}) })) })),
      h("p", { class: "fa-in-hint" }, users.length ? `Used by ${users.join(", ")}.` : "Not used by a reactor yet: choose it in a reactor."),
      h("div", { class: "fa-in-actions" },
        h("button", { type: "button", class: "fa-mini", "data-fk": `fs-rx-global-${r.id}`, disabled: !chk.ok,
          title: "Save it to the global list: the Flowsheet and the Reactor workspace can then add it without writing it again",
          on: { click: () => { f.note = `${r.name || r.id} is saved global: add it on the Reactions page of the other workspace.`; set({ sharedReactions: saveShared(shared, r) }); } } },
          icon("download", 14), shared.some(g => (g.name || g.id) === (r.name || r.id)) ? "Save global again" : "Save global"),
        h("button", { type: "button", class: "fa-mini", "data-fk": `fs-rx-del-${r.id}`,
        on: { click: () => { const x = removeReaction(fs, r.id); put(x.fs, x.note); } } }, icon("trash", 14), `Delete ${r.name || r.id}`))));
  }
  return secs;
}

/** The property method of the whole flowsheet: an activity model with a vapour model, or an equation of state. */
function methodSection({ state, set, fs, eos, setThermo, inputsSection, uid, problem }) {
  // is this the recommended method for these components? (docs/METHOD_SELECTION.md)
  const advice = methodAdvice({ ids: fs.components, names: fs.components.map(nameOf), formulas: fs.components.map(id => byId().get(id)?.formula),
    model: fs.thermo.model, eos });
  return inputsSection("2. Method",
    h("p", { class: "fa-in-hint" }, "The property method of every stream, and of every unit that has none of its own (a unit's form, Property method)."),
    ...advice.map(a => warning(a, { attrs: { role: "note", "data-fk": "fs-method-advice" } })),
    // the same drop-down lists as the workbench's Model group (model-picker.js)
    modelPicker({ model: fs.thermo.model, vapour: fs.thermo.vapour ?? "ideal", mixing: fs.thermo.mixing ?? null, id: `fs-model-${uid}`, fk: "fs-model", ions: true,
      onChange: p => setThermo(thermoPatch(p, fs.thermo)) }),
    problem ? warning(problem, { attrs: { role: "alert", "data-fk": "fs-method-problem" }, title: saltTitle(problem), details: methodFix(problem, state, set) }) : null,
    // the MHV1 mixing rule: what the engine does for these components, its refusal included (proposal 0018)
    eos && fs.thermo.mixing === "MHV1" && fs.components.length > 1 ? mhv1Note(fs, userOverlay(state)) : null,
    // the pair parameter sets: the same choice as the diagrams and the flash
    PAIR_MODELS.includes(fs.thermo.model) ? h("p", { class: "fa-in-hint", "data-fk": "fs-sets" },
      `Pair parameter sets: ${setsLabel(state)}. The rule for every pair is in the Library; a pair's own set is chosen in the Inputs panel of the phase-equilibrium diagrams. The flowsheet uses the same choice.`) : null,
    // a component that may form a solid in equilibrium in every stream (proposal 0015, section 5): one for now
    !eos && !knowsIons(fs.thermo.model) ? (() => {
      const can = fs.components.filter(c => { try { const r = componentRecord(c, userOverlay(state)); return !!(r?.solubility?.length || (r?.fusion && r.fusion.available !== false)); } catch { return false; } });
      if (!can.length) return null;
      const cur = fs.thermo.solids?.[0] ?? "";
      return h("div", {}, selectField("Solid in equilibrium", [["", "None"], ...can.map(c => [c, nameOf(c)])], cur, v => setThermo({ solids: v ? [v] : undefined }), `fs-solids-${uid}`, uid),
        h("p", { class: "fa-in-hint", "data-fk": "fs-solids-hint" }, cur
          ? `${nameOf(cur)} crystallizes where the liquid is saturated in it and dissolves where the liquid can take it, in every stream: heating or adding solvent dissolves it, cooling or a pressure letdown crystallizes it. Its solubility: the measured curve in its solvent where there is one, else its melting data. The crystals leave with the liquid (a slurry); the Crystallizer separates them.`
          : "None: no component forms a solid in the streams (the Crystallizer still makes crystals)."));
    })() : null,
    // crystals of salts: on unless switched off
    knowsIons(fs.thermo.model) ? h("p", { class: "fa-in-hint", "data-fk": "fs-ion-model-hint" }, ION_MODEL_HELP[fs.thermo.model]) : null,
    knowsIons(fs.thermo.model) ? h("div", {}, h("p", { class: "fa-field-name" }, "Crystals of salts"), segRow("Crystals of salts", [["yes", "Fall out"], ["no", "Stay dissolved"]], fs.thermo.solids && !fs.thermo.solids.length ? "no" : "yes", v => setThermo({ solids: v === "no" ? [] : undefined }), `fs-salt-solids-${uid}`),
      h("p", { class: "fa-in-hint", "data-fk": "fs-salt-solids-hint" }, fs.thermo.solids && !fs.thermo.solids.length ? "Every salt is taken as dissolved, also above its solubility: an oversaturated solution."
        : (() => { const has = [...new Set(fs.components.flatMap(c => crystalsOfSalt(c).map(k => k.id)))]; return `Where a solution is saturated the salt falls out, in every stream, and dissolves again where it can. Looked for here: ${has.join(", ") || "none, for no salt of this flowsheet has a known solubility"}.`; })())) : null,
    // on the roadmap, for other kinds of mixture: locked, with what each is for (other models: in the lists above)
    h("div", { class: "fa-fs-later", role: "note" },
      h("div", { class: "fa-in-hint" }, "Not available yet:"),
      ...[["Salts", FUTURE_MODELS.electrolyte], ["Polymers", FUTURE_MODELS.polymer]]
        .map(([cap, list]) => h("div", { class: "fa-fs-model" }, h("span", { class: "fa-in-hint" }, cap),
          h("div", { class: "fa-locked-row" }, ...list.map(m => h("span", { class: "fa-locked-chip", title: m.note, "aria-disabled": "true", "data-fk": `fs-later-${m.id}` }, icon("lock", 11), m.label)))))));
}

/** The solver settings of the flowsheet: method, tolerance, maximum iterations. */
function solverSection({ fs, set, uid, inputsSection }) {
  const background = workerStatus().worker;
  const sv = { method: "broyden", tolerance: 1e-8, maxIterations: 50, ...(fs.solver ?? {}) };
  const put = patch => set({ flowsheet: { ...fs, solver: { ...(fs.solver ?? {}), ...patch } } });
  return [inputsSection("Recycle solver",
    segRow("Method", [["broyden", "Broyden"], ["wegstein", "Wegstein"], ["direct", "Direct substitution"]], sv.method, m => put({ method: m }), "fs-solver-method"),
    numberField("Tolerance", String(sv.tolerance), t => { const v = num(t); if (!(v > 0 && v < 0.1)) return false; put({ tolerance: v }); },
      { id: "solver-tol", uid, unit: "relative", title: "Converged when every flow and temperature of the tear streams changes by less than this, relative" }),
    numberField("Maximum iterations", String(sv.maxIterations), t => { const v = num(t); if (!(Number.isInteger(v) && v >= 1 && v <= 1000)) return false; put({ maxIterations: v }); },
      { id: "solver-iter", uid })),
  // the solve's own time limit (proposal 0027, (c); docs/models/flowsheet.md, solver item 7). Where the columns start is
  // no setting (decision 2026-12-02-02: no solver switches): each column keeps its last answer, and its form has
  // "Restart from the beginning"; solver.columnRestart stays for project files and the API
  inputsSection("Solve settings",
    numberField("Time limit", fs.solver?.timeLimit_s == null ? "" : String(fs.solver.timeLimit_s), t => {
      const v = num(t); if (v === undefined || (v != null && !(v > 0))) return false;
      set({ flowsheet: setSolver(fs, { timeLimit_s: v }) });
    }, { id: "solver-time", uid, unit: background ? "s; empty: none" : `s; empty: ${PAGE_LIMIT_S} s on this page`, placeholder: background ? "none" : String(PAGE_LIMIT_S),
      title: background ? "The calculation stops once this time has passed, and says where it was. Without a limit it runs until it is done or you press Stop"
        : `This page cannot calculate in the background: it stands still while it solves, and Stop cannot be pressed. So it stops by itself after ${PAGE_LIMIT_S} s, unless you type another time` }))];
}

/** A Name field for a stream or a block: a label shown instead of its id, which stays. */
function nameField(o, what, onCommit) {
  return h("label", { class: "fa-field fa-field-stack" }, h("span", {}, "Name"),
    h("input", { type: "text", value: o.label ?? "", placeholder: o.id, maxlength: 40, "data-fk": `fs-name-${o.id}`, "aria-label": `Name of ${what}`,
      title: `A name to show instead of ${o.id}; empty shows ${o.id} again`,
      on: { change: ev => onCommit(ev.target.value), keydown: ev => { if (ev.key === "Enter") ev.target.blur(); } } }));
}

/** The pH target of a stream (ion-screens.js): a number and the feed whose flow changes; the design specification it makes is edited in the same field. */
function withPh([head, ...rest], { fs, put, sel, f, inputsSection, set, uid }) {
  const now = phTargetOf(fs, sel.id), s = f.cache?.result?.streams?.[sel.id], feeds = phFeeds(fs);
  if (!now && !(knowsIons(s?.method?.model ?? fs.thermo.model) && feeds.length)) return [head, ...rest];
  const draft = (f.phDraft ??= {}), feed = feeds.includes(draft.feed) ? draft.feed : feeds[0], words = blockWords(fs);
  const say = fn => { try { put(fn()); } catch (e) { f.note = e.message; set({}); } };
  return [head, inputsSection("pH target",
    numberField("pH to reach", now ? String(now.spec.target.value) : draft.pH ?? "", t => { const v = num(t); if (v === undefined || (now && v == null)) return false; if (now) say(() => setPhTarget(fs, sel.id, { pH: v })); else draft.pH = t; }, { id: `ph-${sel.id}`, uid, placeholder: "7" }),
    now ? h("p", { class: "fa-in-hint" }, `By changing the flow of ${words(now.spec.vary.block)}. Limits and tolerance: Design specs.`)
      : selectField("By changing the flow of", feeds.map(id => [id, words(id)]), feed, v => { draft.feed = v; }, `fs-phfeed-${sel.id}`, uid),
    h("div", { class: "fa-in-actions" }, now ? h("button", { type: "button", class: "fa-mini", "data-fk": `fs-phrm-${sel.id}`, on: { click: () => say(() => removeDesignSpec(fs, now.k)) } }, icon("trash", 14), "Remove the pH target")
      : h("button", { type: "button", class: "fa-mini", "data-fk": `fs-phset-${sel.id}`, on: { click: () => say(() => setPhTarget(fs, sel.id, { pH: num(draft.pH || "7"), feed: feeds.includes(draft.feed) ? draft.feed : feed })) } }, icon("check", 14), "Set the pH target"))), ...rest];
}
/** A block as the drawing names it: a feed by its stream ("S2"), because the drawing shows no name for the feed itself. */
const blockWords = fs => id => { const b = fs.blocks.find(x => x.id === id), s = b?.type === "feed" ? feedStreamOf(fs, id) : null; return s ? streamName(s) : id; };

function streamSections({ fs, put, sel, f, inputsSection, back, set, badge }) {
  const s = sel, from = s.from.split("."), end = endOf(fs, s.id), feed = feedOf(fs, s.id);
  const opts = ["", ...openInlets(fs, from[0]), ...(end.kind === "unit" ? [s.to] : [])];
  const goes = h("select", { "data-fk": `fs-to-${s.id}`, "aria-label": "Goes to", on: { change: ev => { try { put(connect(fs, s.id, ev.target.value || null)); } catch (e) { f.note = e.message; set({}); } } } },
    ...[...new Set(opts)].map(o => h("option", { value: o, selected: o === (end.kind === "unit" ? s.to : "") }, o ? o.replace(".", " · ") : "Leaves the flowsheet (product)")));
  return [
    inputsSection(`${feed ? "Feed stream" : "Stream"} ${streamName(s)}`,
      h("p", { class: "fa-in-hint" }, feed ? HINT.feed : `From ${blockName(fs.blocks.find(x => x.id === from[0])) ?? from[0]} (${from[1]}).`),
      nameField(s, `stream ${s.id}`, v => put(setStreamLabel(fs, s.id, v))),
      h("label", { class: "fa-field fa-field-stack" }, h("span", {}, "Goes to"), goes),
      end.kind === "unit" && !feed ? h("label", { class: "fa-field" }, h("span", {}, "Tear stream (recycle)"),
        h("input", { type: "checkbox", checked: !!s.tear, "data-fk": `fs-tear-${s.id}`, on: { change: ev => put(setTear(fs, s.id, ev.target.checked)) } })) : null,
      feed ? badge : h("p", { class: "fa-in-hint", "data-fk": `fs-tear-hint-${s.id}` }, s.tear ? RECYCLE_HINT : "The solver chooses the tear stream of a recycle itself; mark one only to choose it.")),
    inputsSection("Stream", h("div", { class: "fa-in-actions" }, back,
      h("button", { type: "button", class: "fa-mini", "data-fk": `fs-delstream-${s.id}`, on: { click: () => {
        const r = deleteStream(fs, s.id); f.note = r.note;
        if (r.fs !== fs) { if (!r.fs.streams.some(x => x.id === s.id)) f.sel = null; put(r.fs); } else set({});
      } } }, icon("trash", 14), `Delete ${streamName(s)}`))),
  ];
}

// ---------------------------------------------------------------------------------------
// Canvas

/** Port positions of a block: inlets on the left, outlets on the right (drum: vapour up, liquid down). */
function ports(fs, b) {
  const [w, hh] = SIZE[b.type] ?? [40, 40];
  const x = b.x ?? 0, y = b.y ?? 0;
  const at = {};
  const spread = (list, side) => list.forEach((sid, k) => { at[sid] = { x: x + side * w / 2, y: y + (k - (list.length - 1) / 2) * 16, dir: [side, 0] }; });
  const st = streamsOf(fs, b.id);
  if (b.type === "product") { for (const sid of st.in ?? []) at[sid] = { x, y, dir: [1, 0] }; return at; }
  if (b.type === "hx" || b.type === "extraction") {
    // inlet and outlet ports share their names (hot, cold): placed by direction; an extraction's by its stage ends
    const DY = b.type === "hx" ? PORT_DY : EX_DY;
    for (const s of fs.streams) {
      const t = s.to.split("."), f = s.from.split(".");
      if (t[0] === b.id) at[s.id] = { x: x - w / 2, y: y + (DY[t[1]] ?? 0), dir: [-1, 0] };
      if (f[0] === b.id) at[s.id] = { x: x + w / 2, y: y + (DY[f[1]] ?? 0), dir: [1, 0] };
    }
    return at;
  }
  spread(st.in ?? [], -1);
  if (b.type === "column") {
    // the distillate leaves at the top (from the condenser), the bottoms at the bottom (from the reboiler)
    // with the vapour + liquid condenser (proposal 0026) the vapour distillate leaves at the top and the liquid
    // distillate at the right, in the upper quarter (vapour above liquid, as from the condenser's drum)
    const vl = b.spec?.condenser === "vapour_liquid";
    for (const sid of st.distillate ?? []) at[sid] = vl ? { x: x + w / 2, y: y - hh / 4, dir: [1, 0] } : { x, y: y - hh / 2, dir: [0, -1] };
    for (const sid of st.vapour_distillate ?? []) at[sid] = { x, y: y - hh / 2, dir: [0, -1] };
    for (const sid of st.bottoms ?? []) at[sid] = { x, y: y + hh / 2, dir: [0, 1] };
    // the side draws leave at the right, in their order
    (st.side ?? []).forEach((sid, k, all) => { at[sid] = { x: x + w / 2, y: y + (k - (all.length - 1) / 2) * 16, dir: [1, 0] }; });
  } else if (b.type === "membrane") {
    // the retentate leaves the feed side at the right, the permeate the permeate side at the bottom
    for (const sid of st.retentate ?? []) at[sid] = { x: x + w / 2, y: y - hh / 4, dir: [1, 0] };
    for (const sid of st.permeate ?? []) at[sid] = { x, y: y + hh / 2, dir: [0, 1] };
    for (const sid of st.in ?? []) at[sid] = { x: x - w / 2, y: y - hh / 4, dir: [-1, 0] };
  } else if (b.type === "crystallizer") {
    // the vapour leaves at the top, the crystals at the bottom, the mother liquor at the right
    for (const sid of st.vapour ?? []) at[sid] = { x, y: y - hh / 2, dir: [0, -1] };
    for (const sid of st.crystals ?? []) at[sid] = { x, y: y + hh / 2, dir: [0, 1] };
    for (const sid of st.liquor ?? []) at[sid] = { x: x + w / 2, y: y + hh / 4, dir: [1, 0] };
  } else if (b.type === "evaporator") {
    // the vapour leaves at the top, the product at the bottom, the condensate at the right
    for (const sid of st.vapour ?? []) at[sid] = { x, y: y - hh / 2, dir: [0, -1] };
    for (const sid of st.product ?? []) at[sid] = { x, y: y + hh / 2, dir: [0, 1] };
    for (const sid of st.condensate ?? []) at[sid] = { x: x + w / 2, y: y + hh / 4, dir: [1, 0] };
  } else if (b.type === "flash") {
    for (const sid of st.vapour ?? []) at[sid] = { x, y: y - hh / 2, dir: [0, -1] };
    for (const sid of st.liquid ?? []) at[sid] = { x, y: y + hh / 2, dir: [0, 1] };
    for (const sid of st.liquid2 ?? []) at[sid] = { x: x + w / 2, y: y + hh / 2 - 10, dir: [1, 0] };
  } else spread(st.out ?? [], 1);
  return at;
}

/** An orthogonal route from s (leaving in s.dir) to e (entering from the left). */
export function route(s, e) {
  const a = { x: s.x + 16 * s.dir[0], y: s.y + 16 * s.dir[1] };
  const b = { x: e.x - 16, y: e.y };
  if (b.x >= a.x) { const mx = (a.x + b.x) / 2; return [s, a, { x: mx, y: a.y }, { x: mx, y: b.y }, b, e]; }
  // straight above the outlet it leaves by (or below it), or hardly to its right: up (or down) to it, with no loop
  if (s.dir[1] && e.x >= s.x && (e.y - s.y) * s.dir[1] > 16) return e.x === s.x ? [s, e] : [s, { x: s.x, y: e.y }, e];
  // a recycle: back along the bottom, or over the top when it leaves at the top of a vessel or clearly higher than
  // it returns (a gas recycle), so that it does not run through its own vessel or across the units below it
  const over = s.dir[1] < 0 || (s.dir[1] === 0 && a.y < e.y - 24);
  const yb = over ? Math.min(a.y, e.y) - 70 : Math.max(a.y, e.y) + 70;
  return [s, a, { x: a.x, y: yb }, { x: b.x, y: yb }, b, e];
}

/** Where a stream's name goes: above the middle of its longest straight run, or beside it when that run is vertical. */
export function labelSpot(pts) {
  const runs = [];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], vertical = p.x === q.x && p.y !== q.y, last = runs.at(-1);
    if (p.x === q.x && p.y === q.y) continue;
    if (last && last.vertical === vertical) last.q = q; else runs.push({ p, q, vertical });
  }
  let best = null, len = -1;
  for (const r of runs) { const l = Math.abs(r.q.x - r.p.x) + Math.abs(r.q.y - r.p.y); if (l > len) { len = l; best = r; } }
  if (!best) return { x: pts[0].x, y: pts[0].y - 8, anchor: "middle" };
  const x = (best.p.x + best.q.x) / 2, y = (best.p.y + best.q.y) / 2;
  return best.vertical ? { x: x + 6, y: y + 4, anchor: "start" } : { x, y: y - 8, anchor: "middle" };   // clear of the port marks on the line
}

// The recycle (tear stream) mark (decision 2026-12-23-02): a real gap in the solid line with one oblique stroke at each
// side. Drawing units: the gap along the line, and each stroke's lean along it and reach to either side of it.
const CUT = { gap: 7, lean: 2.5, reach: 6 };
const RECYCLE_HINT = "Recycle: CHEPTA guesses this stream and repeats the calculation until it agrees. In the plant it is a normal pipe.";

/** The box a stream's name takes (monospace 11 px, so from its length; no DOM needed). */
export function labelBox(spot, text) {
  const w = 6.7 * String(text).length, x0 = spot.x - (spot.anchor === "middle" ? w / 2 : spot.anchor === "end" ? w : 0);
  return { x0, y0: spot.y - 10, x1: x0 + w, y1: spot.y + 3 };
}

/** Does the piece of line from p to q enter the box? (Liang-Barsky) */
function enters(p, q, r) {
  let t0 = 0, t1 = 1;
  const dx = q.x - p.x, dy = q.y - p.y;
  for (const [d, e] of [[-dx, p.x - r.x0], [dx, r.x1 - p.x], [-dy, p.y - r.y0], [dy, r.y1 - p.y]]) {
    if (d === 0) { if (e <= 0) return false; } else if (d < 0) t0 = Math.max(t0, e / d); else t1 = Math.min(t1, e / d);
  }
  return t0 < t1;
}

/**
 * Where the recycle mark goes on a route: on the longest straight run, at its middle or as near to it as it is clear of
 * `boxes` (names, blocks) and `lines` ([p, q] pieces of other streams: a crossing), and clear of the port marks and the
 * arrowhead at the route's ends. Where the longest run has no room, the next one; on a short stream the mark is smaller.
 * { x, y, vertical, scale, run } with run the index of the piece of `pts` that holds it (from pts[run - 1] to pts[run]).
 */
export function cutSpot(pts, { boxes = [], lines = [] } = {}) {
  const runs = [];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], length = Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
    if (length) runs.push({ i, p, q, length, vertical: p.x === q.x });
  }
  runs.sort((a, b) => b.length - a.length);
  if (!runs.length) return null;
  const at = (r, d, scale) => ({ x: r.p.x + ((r.q.x - r.p.x) * d) / r.length, y: r.p.y + ((r.q.y - r.p.y) * d) / r.length, vertical: r.vertical, scale, run: r.i });
  for (const scale of [1, 0.75, 0.55]) {
    const along = (CUT.gap / 2 + CUT.lean) * scale, across = CUT.reach * scale;
    for (const r of runs) {
      // room kept at the route's ends: the outlet's dot, and the inlet's ring with the arrowhead
      const lo = along + (r.i === 1 ? 6 : 2), hi = r.length - along - (r.i === pts.length - 1 ? 16 : 2);
      if (hi < lo) continue;
      const mid = Math.min(hi, Math.max(lo, r.length / 2));
      for (let step = 0; step <= r.length; step += 4) for (const d of step ? [mid - step, mid + step] : [mid]) {
        if (d < lo || d > hi) continue;
        const c = at(r, d, scale), ax = (r.vertical ? across : along) + 2, ay = (r.vertical ? along : across) + 2;
        const box = { x0: c.x - ax, y0: c.y - ay, x1: c.x + ax, y1: c.y + ay };
        if (boxes.some(b => box.x0 < b.x1 && b.x0 < box.x1 && box.y0 < b.y1 && b.y0 < box.y1)) continue;
        if (lines.some(([p, q]) => enters(p, q, box))) continue;
        return c;
      }
    }
  }
  return at(runs[0], runs[0].length / 2, 0.55);   // nowhere is clear: still marked
}

/** The line's path with the mark's gap, and the mark's two strokes. */
export function cutPaths(pts, c) {
  const half = (CUT.gap / 2) * c.scale, lean = CUT.lean * c.scale, reach = CUT.reach * c.scale;
  const p = pts[c.run - 1], q = pts[c.run], sign = c.vertical ? Math.sign(q.y - p.y) : Math.sign(q.x - p.x);
  const step = k => (c.vertical ? { x: c.x, y: c.y + sign * k } : { x: c.x + sign * k, y: c.y });
  const a = step(-half), b = step(half), n = v => Math.round(v * 100) / 100;
  const line = [...pts.slice(0, c.run), a].map((v, i) => `${i ? "L" : "M"}${n(v.x)} ${n(v.y)}`).join(" ")
    + " " + [b, ...pts.slice(c.run)].map((v, i) => `${i ? "L" : "M"}${n(v.x)} ${n(v.y)}`).join(" ");
  // "/" on a horizontal line, turned with the line on a vertical one, whichever way the stream flows
  const stroke = o => c.vertical ? `M${n(o.x - reach)} ${n(o.y - lean)} L${n(o.x + reach)} ${n(o.y + lean)}`
    : `M${n(o.x - lean)} ${n(o.y + reach)} L${n(o.x + lean)} ${n(o.y - reach)}`;
  return { line, strokes: `${stroke(a)} ${stroke(b)}` };
}

/** The mark itself, with its tooltip and a clear patch to hover (the stream's own wide line stays whole under it). */
function cutMark(c, strokes) {
  const g = svgEl("g", { class: "fs-cut-mark" }), ax = (c.vertical ? CUT.reach + 1 : CUT.gap) * c.scale, ay = (c.vertical ? CUT.gap : CUT.reach + 1) * c.scale;
  const tip = svgEl("title", {}); tip.textContent = RECYCLE_HINT;
  g.append(tip, svgEl("rect", { x: c.x - ax, y: c.y - ay, width: 2 * ax, height: 2 * ay, class: "fs-cut-hover" }), svgEl("path", { d: strokes, class: "fs-cut" }));
  return g;
}

/** What the recycle marks keep clear of: the blocks with their names, the duty arrows, and every stream's name and line. */
function drawingObstacles(doc, P) {
  const boxes = [], streams = [];
  for (const b of doc.blocks) {
    if (b.type === "product" || b.type === "feed") continue;
    const [w, hh] = SIZE[b.type], x = b.x ?? 0, y = b.y ?? 0, name = 7.4 * String(blockName(b)).length;
    boxes.push({ x0: x - w / 2 - 6, y0: y - hh / 2 - 2, x1: x + w / 2 + 6, y1: y + hh / 2 + 2 });
    const beside = ["flash", "column", "extraction", "evaporator", "crystallizer"].includes(b.type);
    boxes.push(beside ? { x0: x + w / 2 + 4, y0: y - 8, x1: x + w / 2 + 6 + name, y1: y + 8 }
      : { x0: x - name / 2, y0: b.type === "membrane" ? y - hh / 2 - 20 : y + hh / 2 + 4, x1: x + name / 2, y1: b.type === "membrane" ? y - hh / 2 - 4 : y + hh / 2 + 24 });
    if (unitType(b.type).duty && b.energy !== false) boxes.push({ x0: x - w / 2 - 110, y0: y + hh / 2, x1: x - w / 2 - 4, y1: y + hh / 2 + 40 });
  }
  for (const s of doc.streams) {
    const a = P.get(`${s.id}@${s.from.split(".")[0]}`), e = P.get(`${s.id}@${s.to.split(".")[0]}`);
    if (!a || !e) continue;
    const pts = route(a, e);
    streams.push({ id: s.id, pts });
    boxes.push(labelBox(labelSpot(pts), streamName(s)));
  }
  return { boxes, streams };
}

/** The port positions of every stream end, by "stream@block". */
function portMap(doc) {
  const P = new Map();
  for (const b of doc.blocks) for (const [sid, p] of Object.entries(ports(doc, b))) P.set(`${sid}@${b.id}`, p);
  return P;
}

/** The lowest and highest y the stream lines reach (a recycle runs outside the blocks). */
export function lineExtent(doc) {
  const P = portMap(doc), ys = [];
  for (const s of doc.streams) {
    const a = P.get(`${s.id}@${s.from.split(".")[0]}`), e = P.get(`${s.id}@${s.to.split(".")[0]}`);
    if (a && e) ys.push(...route(a, e).map(p => p.y));
  }
  return ys.length ? { min: Math.min(...ys), max: Math.max(...ys) } : null;
}

function shape(type, w, hh) {
  switch (type) {
    case "feed": return svgEl("rect", { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: 13, class: "fs-shape" });
    case "mixer": return svgEl("path", { d: `M${-w / 2} ${-hh / 2} L${w / 2} 0 L${-w / 2} ${hh / 2} Z`, class: "fs-shape" });
    case "splitter": return svgEl("path", { d: `M${w / 2} ${-hh / 2} L${-w / 2} 0 L${w / 2} ${hh / 2} Z`, class: "fs-shape" });
    case "separator": { const g = svgEl("g", {}); g.append(svgEl("rect", { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: 4, class: "fs-shape" }), svgEl("path", { d: `M${-w / 2} ${hh / 2 - 8} L${w / 2} ${-hh / 2 + 8}`, class: "fs-detail" })); return g; }
    case "flash": return svgEl("rect", { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: w / 2, class: "fs-shape" });
    // a tall shell with its trays
    case "column": { const g = svgEl("g", {}); g.append(svgEl("rect", { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: w / 2, class: "fs-shape" }),
      svgEl("path", { d: [-24, -8, 8, 24].map(t => `M${-w / 2 + 6} ${t} H${w / 2 - 6}`).join(" "), class: "fs-detail" })); return g; }
    // a module split by its membrane (dashed): the feed side above, the permeate side below
    case "membrane": { const g = svgEl("g", {}); g.append(svgEl("rect", { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: 4, class: "fs-shape" }),
      svgEl("path", { d: `M${-w / 2} 2 H${w / 2}`, class: "fs-detail", "stroke-dasharray": "4 3" })); return g; }
    // a tall vessel with its stages (dashed): two liquids in countercurrent
    case "extraction": { const g = svgEl("g", {}); g.append(svgEl("rect", { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: 6, class: "fs-shape" }),
      svgEl("path", { d: [-24, -8, 8, 24].map(t => `M${-w / 2 + 5} ${t} H${w / 2 - 5}`).join(" "), class: "fs-detail", "stroke-dasharray": "4 3" })); return g; }
    // a vessel with a cone at the bottom and crystals (dots) in it
    case "crystallizer": { const g = svgEl("g", {}); g.append(svgEl("path", { d: `M${-w / 2} ${-hh / 2 + 8} Q${-w / 2} ${-hh / 2} ${-w / 2 + 8} ${-hh / 2} H${w / 2 - 8} Q${w / 2} ${-hh / 2} ${w / 2} ${-hh / 2 + 8} V${hh / 4} L${6} ${hh / 2} H${-6} L${-w / 2} ${hh / 4} Z`, class: "fs-shape" }),
      svgEl("path", { d: "M-8 6 h2 M2 10 h2 M-3 16 h2 M6 4 h2 M-12 12 h2", class: "fs-detail" })); return g; }
    // a vessel with its heating chest (a band of tubes) in the lower part
    case "evaporator": { const g = svgEl("g", {}); g.append(svgEl("rect", { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: 10, class: "fs-shape" }),
      svgEl("path", { d: `M${-w / 2} 6 H${w / 2} M${-w / 2} ${hh / 2 - 12} H${w / 2} M-10 6 V${hh / 2 - 12} M0 6 V${hh / 2 - 12} M10 6 V${hh / 2 - 12}`, class: "fs-detail" })); return g; }
    case "heater": { const g = svgEl("g", {}); g.append(svgEl("circle", { r: w / 2, class: "fs-shape" }), svgEl("path", { d: "M-12 4 L-6 -6 L0 6 L6 -6 L12 4", class: "fs-detail" })); return g; }
    // a shell with two tube lines; a bow tie; a circle with its discharge
    case "hx": { const g = svgEl("g", {}); g.append(svgEl("rect", { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: hh / 2, class: "fs-shape" }), svgEl("path", { d: `M${-w / 2 + 8} -11 H${w / 2 - 8} M${-w / 2 + 8} 11 H${w / 2 - 8}`, class: "fs-detail" })); return g; }
    case "valve": return svgEl("path", { d: `M${-w / 2} ${-hh / 2} L${w / 2} ${hh / 2} L${w / 2} ${-hh / 2} L${-w / 2} ${hh / 2} Z`, class: "fs-shape" });
    // a pipe run: two walls with a flange at each end
    case "pipe": { const g = svgEl("g", {}); g.append(svgEl("rect", { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: 3, class: "fs-shape" }),
      svgEl("path", { d: `M${-w / 2 + 6} ${-hh / 2} V${hh / 2} M${w / 2 - 6} ${-hh / 2} V${hh / 2}`, class: "fs-detail" })); return g; }
    case "pump": { const g = svgEl("g", {}); g.append(svgEl("circle", { r: w / 2, class: "fs-shape" }), svgEl("path", { d: "M-8 8 L12 0 L-8 -8", class: "fs-detail" })); return g; }
    // a compressor narrows towards its discharge, an expander widens
    case "compressor": return svgEl("path", { d: `M${-w / 2} ${-hh / 2} L${w / 2} ${-hh / 5} L${w / 2} ${hh / 5} L${-w / 2} ${hh / 2} Z`, class: "fs-shape" });
    case "expander": return svgEl("path", { d: `M${-w / 2} ${-hh / 5} L${w / 2} ${-hh / 2} L${w / 2} ${hh / 2} L${-w / 2} ${hh / 5} Z`, class: "fs-shape" });
    // a vessel with its agitator; the yield reactor's blades are a fan of products
    // the equilibrium reactor carries the two half-arrows of a reversible reaction
    // the Gibbs reactor: the minimum of a curve, the lowest Gibbs energy
    case "conversion-reactor": case "equilibrium-reactor": case "gibbs-reactor": case "yield-reactor": {
      const g = svgEl("g", {});
      const d = type === "conversion-reactor" ? `M0 ${-hh / 2 - 6} V8 M-9 4 L9 12 M-9 12 L9 4`
        : type === "equilibrium-reactor" ? "M-11 -3 H11 L6 -8 M11 4 H-11 L-6 9"
          : type === "gibbs-reactor" ? "M-12 -8 Q0 22 12 -8 M-2 7 H2" : `M0 ${-hh / 2 - 6} V6 M0 6 L-10 14 M0 6 L0 16 M0 6 L10 14`;
      g.append(svgEl("rect", { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: 10, class: "fs-shape" }), svgEl("path", { d, class: "fs-detail" }));
      return g;
    }
    // a stirred tank: its shaft and impeller; a tube: packed, with the flow's arrow
    case "cstr": {
      const g = svgEl("g", {});
      g.append(svgEl("rect", { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: 10, class: "fs-shape" }), svgEl("path", { d: `M0 ${-hh / 2 - 6} V10 M-10 10 H10 M-10 6 V14 M10 6 V14`, class: "fs-detail" }));
      return g;
    }
    case "pfr": {
      const g = svgEl("g", {});
      g.append(svgEl("rect", { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: hh / 2, class: "fs-shape" }), svgEl("path", { d: `M${-w / 2 + 12} 0 H${w / 2 - 14} M${w / 2 - 20} -5 L${w / 2 - 14} 0 L${w / 2 - 20} 5`, class: "fs-detail" }));
      return g;
    }
    default: return svgEl("g", {});
  }
}

/** Draw the flowsheet (canvas, results panel and stream table). ctx from app-views renderView. */
export function flowsheetView(ctx) {
  const { state, set, plot, side, below, notes, ui } = ctx;
  enter(state);
  const f = ensureUi(ui), fs = state.flowsheet, u = state.units;
  feedSel(f, fs);
  const tabs = ctx.tabs ?? null;
  // what the Cost tab estimates from (cost-view.js), and the Energy tab (energy-view.js): nothing yet, or the solution below
  if (tabs) (ui.cost ??= {}).sol = (ui.energy ??= {}).sol = null;
  // nothing written before the components are chosen: the Components page is open in the Inputs panel
  if (!fs.components.length) {
    plot.replaceChildren();
    side.replaceChildren();
    tabs?.design?.replaceChildren(h("div", { class: "fa-empty" }, "Choose the components first."));
    return { data: "Setup: choose the components" };
  }
  // solved in a Web Worker where the page allows one; when its result comes, the canvas is drawn again
  const sol = solution(state, ui, () => { ui.drawnKey = null; set({}); });
  const res = sol.result;
  if (tabs) ui.cost.sol = ui.energy.sol = sol;
  if (sol.pending) notes.append(f.pending.watch.line("fs", () => f.pending?.cancel("Stopped from the workbench.")));
  if (sol.method) notes.append(warning(sol.error, { title: saltTitle(sol.error) ?? summaryOf(sol.error), attrs: { role: "alert", "data-fk": "fs-canvas-method" }, open: true,
    details: methodFix(sol.error, state, set) }));
  else if (sol.error && sol.failure && explainFailure(sol.failure, fs)) {
    // a design specification's refusal or the time limit: in plain words, with "Use as start" where there is a best
    // point, and the engine's own message under it
    // (it stays above the tabs, so the Design specs tab shows it too; its button opens that tab from the others)
    const onPage = tabs ? tabs.at() === "design" : f.setup === "design" && !f.sel;
    notes.append(failureBox(explainFailure(sol.failure, fs), { fs, put: next => set({ flowsheet: next }), f, set, message: sol.unfinished ? null : sol.error,
      again: sol.unfinished ? () => solveNow(state, ui, set) : null, limit: sol.unfinished ? () => { f.sel = null; f.setup = "method"; set({}); } : null,
      open: sol.unfinished && !fs.designSpecs?.length ? null : onPage ? null : tabs ? () => { tabs.open("design"); ui.drawnKey = null; set({}); } : () => { f.sel = null; f.setup = "design"; set({}); } }));
  } else if (sol.error) notes.append(warning(sol.error, { title: `${sol.diverged ? "Did not converge" : "Not solved"}: ${summaryOf(sol.error)}`, attrs: { role: "alert" },
    details: [sol.loop ? h("p", { class: "fa-in-hint" }, "The blocks of that recycle are outlined in red. The solver settings are on the Method page (Setup, Method): Recycle solver.") : null] }));
  // a column's Restart: said on the canvas, drawn after the solve (the Inputs panel may be drawn before it)
  if (sol.cold && !sol.error) notes.append(h("div", { class: "fa-in-hint", role: "status", "data-fk": `fs-restart-note-${sol.cold}` }, `${sol.cold} restarted from the beginning; the other columns from their last answers.`));
  if (sol.stale) notes.append(warning("The results are not up to date: press Solve.", { attrs: { role: "note" } }));
  // records used outside their range, once per component and property, with the farthest distance and the blocks
  // (the maintainer, 2026-11-13): one line each in the Warnings tab, the whole text when opened
  for (const e of res?.extrapolations ?? []) notes.append(warning(e.message, { title: e.short, attrs: { role: "note", "data-fk": "fs-extrapolation" } }));
  // the plant out of balance beyond solver.balanceTolerance of its feed (decision 2026-11-18-02): open, it is the answer's
  for (const w of res?.balance?.warnings ?? []) notes.append(warning(w.message, { title: w.code === "ENERGY_BALANCE" ? "The energy balance does not close" : "The flowsheet does not balance: check the specifications", attrs: { role: "alert", "data-fk": "fs-balance" }, open: true }));

  // ---- the drawing
  const pos = new Map(fs.blocks.map(b => [b.id, b]));
  // focusable (and kept focused across redraws by its data-fk), so that the keys (Ctrl + Z) reach the workbench after a click
  const wrap = h("div", { class: "fs-wrap", tabindex: -1, "data-fk": "fs-canvas" });
  const xs = fs.blocks.length ? fs.blocks.map(b => b.x ?? 0) : [120], ys = fs.blocks.length ? fs.blocks.map(b => b.y ?? 0) : [160];
  // the view fits the drawing (with room for labels and recycles), at least 520 x 300
  let minX = Math.min(...xs) - 90, maxX = Math.max(...xs) + 110, minY = Math.min(...ys) - 80, maxY = Math.max(...ys) + 120;
  const ext = lineExtent(fs);
  if (ext) { minY = Math.min(minY, ext.min - 24); maxY = Math.max(maxY, ext.max + 24); }
  if (maxX - minX < 520) { const c = (maxX + minX) / 2; minX = c - 260; maxX = c + 260; }
  if (maxY - minY < 300) { const c = (maxY + minY) / 2; minY = c - 150; maxY = c + 150; }
  // a fixed scale (one drawing unit = one pixel times the zoom) in a box that scrolls: a larger flowsheet gets
  // scrollbars, not smaller blocks; "Fit" in the toolbar sets the zoom that shows all of it
  const zoom = f.zoom ?? 1;
  const svg = svgEl("svg", { class: "fs-canvas", viewBox: `${minX} ${minY} ${maxX - minX} ${maxY - minY}`, role: "group", "aria-label": "Flowsheet drawing",
    width: Math.round((maxX - minX) * zoom), height: Math.round((maxY - minY) * zoom) });
  // Ctrl + mouse wheel zooms
  svg.addEventListener("wheel", ev => {
    if (!ev.ctrlKey) return;
    ev.preventDefault();
    f.zoom = Math.min(3, Math.max(0.4, zoom * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
    set({});
  }, { passive: false });
  const defs = svgEl("defs", {});
  const mk = (id, cls) => { const m = svgEl("marker", { id, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" }); m.append(svgEl("path", { d: "M0 0 L10 5 L0 10 z", class: cls })); return m; };
  const uidM = `fsm-${ctx.uid}`;
  defs.append(mk(`${uidM}-a`, "fs-arrow"), mk(`${uidM}-q`, "fs-qarrow"));
  svg.append(defs);
  const layer = svgEl("g", {});
  svg.append(layer);
  const selected = (kind, id) => f.sel?.kind === kind && f.sel.id === id;
  const select = (kind, id) => { f.sel = kind ? { kind, id } : null; set({}); };

  const draw = doc => {
    layer.replaceChildren();
    const P = portMap(doc);
    // streams
    let obstacles = null;
    for (const s of doc.streams) {
      const fb = s.from.split(".")[0], tb = s.to.split(".")[0];
      const a = P.get(`${s.id}@${fb}`), e = P.get(`${s.id}@${tb}`);
      if (!a && !e) continue;
      if (!a || !e) {
        // one end names a block that is not in the flowsheet (a document written or changed outside the
        // editor): drawn from the end that exists, in red, so the person sees it and can fix it; nothing is changed
        const at = a ?? e, d = a ? a.dir : [-1, 0];
        const mid = { x: at.x + 24 * d[0], y: at.y + 24 * d[1] }, end = { x: mid.x + (a ? 40 : -40), y: mid.y };
        const g = svgEl("g", { class: "fs-stream is-broken", "data-stream": s.id });
        g.append(svgEl("path", { d: `M${at.x} ${at.y} L${mid.x} ${mid.y} L${end.x} ${end.y}`, class: "fs-line" }));
        const t = svgEl("text", { x: end.x + (a ? 6 : -6), y: end.y + 4, class: "fs-label fs-broken", "text-anchor": a ? "start" : "end" });
        t.textContent = a ? `${s.id} → ${tb} is missing` : `${fb} is missing → ${s.id}`;
        const tip = svgEl("title", {});
        tip.textContent = `${s.id} ${a ? `goes to ${tb}` : `comes from ${fb}`}, which is not a block of the flowsheet. Delete the stream, or connect it again.`;
        g.append(tip, t);
        if (s.tear) {   // still marked, in the broken stream's colour (its line stays dashed)
          const stub = [at, mid, end], c = cutSpot(stub);
          g.append(cutMark(c, cutPaths(stub, c).strokes));
        }
        layer.append(g);
        continue;
      }
      const pts = route(a, e), src = doc.blocks.find(b => b.id === fb);
      const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ");
      const g = svgEl("g", { class: "fs-stream" + (selected("stream", s.id) ? " is-sel" : "") + (s.tear ? " is-tear" : ""), "data-stream": s.id,
        tabindex: 0, role: "button", "aria-label": `${src?.type === "feed" ? "Feed stream" : "Stream"} ${streamName(s)}${s.tear ? ", recycle (tear stream)" : ""}` });
      // a tear stream: a solid line cut once; the wide line that takes the clicks stays whole
      let cut = null;
      if (s.tear) {
        obstacles ??= drawingObstacles(doc, P);
        const spot = cutSpot(pts, { boxes: obstacles.boxes, lines: obstacles.streams.filter(o => o.id !== s.id).flatMap(o => o.pts.slice(1).map((q, i) => [o.pts[i], q])) });
        if (spot) cut = { spot, ...cutPaths(pts, spot) };
      }
      g.append(svgEl("path", { d, class: "fs-hit" }), svgEl("path", { d: cut?.line ?? d, class: "fs-line", "marker-end": `url(#${uidM}-a)` }));
      const at = labelSpot(pts);
      // the name on the drawing; flow and temperature on hover and in the stream table
      const st = res?.streams?.[s.id];
      const t = svgEl("text", { x: at.x, y: at.y, class: "fs-label", "text-anchor": at.anchor });
      t.textContent = streamName(s);
      const tip = svgEl("title", {});
      tip.textContent = st ? `${streamName(s)}${s.label ? ` (${s.id})` : ""}: ${fmtShort(st.F_kmol_h, 5)} kmol/h${st.T_K != null ? `, ${fmtTemp(st.T_K, u, 2)}` : ""}${st.VF != null ? `, VF ${fmtShort(st.VF, 3)}` : ""}` : `${streamName(s)} (not calculated)`;
      g.append(tip);
      g.append(t);
      if (cut) g.append(cutMark(cut.spot, cut.strokes));
      // the end of every stream is a handle: drag it onto another inlet to reconnect, or into
      // empty space to disconnect (the stream then leaves the flowsheet)
      const leaves = doc.blocks.find(b => b.id === tb)?.type === "product";
      const hnd = svgEl("circle", { cx: leaves ? e.x : e.x - 9, cy: e.y, r: leaves ? 7 : 4.5, class: "fs-handle" + (leaves ? "" : " is-end"), "data-handle": s.id, "data-end": "1" });
      const tt = svgEl("title", {});
      tt.textContent = leaves ? `${s.id} leaves the flowsheet. Drag this end onto a block to connect it.`
        : `${s.id} goes into ${tb}. Drag this end onto another inlet to reconnect it, or into empty space to disconnect it.`;
      hnd.append(tt);
      g.append(hnd);
      // a feed stream starts at a tab: drag it to move the start, click it (or the line) for the flows and state
      if (src?.type === "feed") {
        const bad = sol.status?.blocks?.[fb] && !sol.status.blocks[fb].ok;
        const tab = svgEl("rect", { x: a.x - 14, y: a.y - 7, width: 14, height: 14, rx: 3, class: "fs-source" + (bad ? " is-incomplete" : ""), "data-feed": fb, "data-sid": s.id });
        const ft = svgEl("title", {});
        ft.textContent = `Feed stream ${streamName(s)}${bad ? `: ${sol.status.blocks[fb].message.replace(/^[^:]+: /, "")}` : ""}. Click to fill in its flows, T and P; drag to move its start.`;
        tab.append(ft); g.append(tab);
      }
      layer.append(g);
    }
    // blocks
    for (const b of doc.blocks) {
      if (b.type === "product" || (b.type === "feed" && feedStreamOf(doc, b.id))) continue;
      const [w, hh] = b.type === "feed" ? [44, 26] : SIZE[b.type];   // a feed without a stream: the old oval, so it can be deleted
      const g = svgEl("g", { class: `fs-block fs-${b.type}` + (selected("block", b.id) ? " is-sel" : "") + (sol.loop?.includes(b.id) ? " is-failed" : "") + (sol.status?.blocks?.[b.id] && !sol.status.blocks[b.id].ok ? " is-incomplete" : ""),
        transform: `translate(${b.x ?? 0} ${b.y ?? 0})`, "data-block": b.id, tabindex: 0, role: "button",
        "aria-label": `${LABEL[b.type]} ${blockName(b)}${sol.status?.blocks?.[b.id]?.ok === false ? ", not fully specified" : ""}${ownWords(b) ? `, property method of its own: ${ownWords(b)}` : ""}` });
      g.append(shape(b.type, w, hh));
      if (b.type === "pfr") g.addEventListener("dblclick", () => { f.sel = { kind: "block", id: b.id }; f.below = "profile"; set({}); });
      let low = hh / 2;   // the lowest point of the block and its open inlets: the name goes below it
      // inlet ports: a ring on the left; an open one takes another stream
      for (const ip of unitType(b.type).inlets) {
        const key = `${b.id}.${ip.port}`, n = doc.streams.filter(x => x.to === key).length;
        if (n >= ip.max) continue;   // full: nothing more to drop here
        // empty: at the middle (an exchanger: its hot or cold port); with streams in (a mixer, a drum): just below the last one
        const ring = svgEl("circle", { cx: -w / 2, cy: b.type === "hx" ? PORT_DY[ip.port] : b.type === "extraction" ? EX_DY[ip.port] : n ? ((n - 1) / 2) * 16 + 16 : 0, r: 5, class: "fs-port-in is-open", "data-inlet": key });
        const tt = svgEl("title", {}); tt.textContent = `${b.type === "hx" || b.type === "extraction" ? `${ip.label} inlet` : "Inlet"} of ${b.id}${n ? ` (${n} stream${n > 1 ? "s" : ""} in)` : ""}${n < ip.max ? ": drop a stream here" : ": full"}`; ring.append(tt);
        g.append(ring);
        low = Math.max(low, Number(ring.getAttribute("cy")) + 5);
      }
      // the drum's liquid leaves at the bottom: its name goes on the right
      // a membrane's permeate leaves at its bottom: its name goes above it
      const t = b.type === "flash" || b.type === "column" || b.type === "extraction" || b.type === "evaporator" || b.type === "crystallizer" ? svgEl("text", { x: w / 2 + 6, y: 4, class: "fs-name", "text-anchor": "start" })
        : b.type === "membrane" ? svgEl("text", { y: -hh / 2 - 7, class: "fs-name", "text-anchor": "middle" })
        : svgEl("text", { y: low + 15, class: "fs-name", "text-anchor": "middle" });
      t.textContent = blockName(b); g.append(t);
      if (sol.status?.blocks?.[b.id] && !sol.status.blocks[b.id].ok) {
        const warn = svgEl("circle", { cx: w / 2, cy: -hh / 2, r: 5, class: "fs-warn-dot" });
        const tt = svgEl("title", {}); tt.textContent = sol.status.blocks[b.id].message; warn.append(tt); g.append(warn);
      }
      const mark = ownMethodMark(b, w, hh);
      if (mark) g.append(mark);
      // energy stream: its own (an energy feed, or heat from or to another block), else the block's duty (a pump: its power)
      // (a block whose energy stream was taken out of the drawing, energy: false, shows none)
      if (unitType(b.type).duty && b.energy !== false) {
        const conn = energyOf(doc, b.id);
        const name = conn?.stream.id || b.energy || `${unitType(b.type).energy === "work" ? "W" : "Q"}-${b.id}`;
        const q = conn?.role === "out" ? (res?.energy?.[name]?.duty_kW == null ? null : -res.energy[name].duty_kW) : res?.energy?.[name]?.duty_kW;
        const x0 = -w / 2 - 6, y0 = hh / 2 + 2, x1 = x0 - 26, y1 = y0 + 30;
        const into = q == null || q >= 0;
        // an energy feed placed on the drawing carries its own label at its tab
        const placed = conn?.role === "in" && !conn.stream.from && conn.stream.x != null;
        const d = into ? `M${x1} ${y1} L${x0} ${y0}` : `M${x0} ${y0} L${x1} ${y1}`;
        const qg = svgEl("g", { class: "fs-qstub" + (selected("energy", name) ? " is-sel" : ""), "data-qstub": b.id, "data-qname": name, tabindex: 0, role: "button",
          "aria-label": `Energy stream ${name}${q == null ? "" : `, ${kWText(q, u, 4)}`}` });
        const ln = svgEl("path", { d, class: "fs-q", "marker-end": `url(#${uidM}-q)` });
        const qtip = svgEl("title", {});
        qtip.textContent = conn ? `${name}: click for its form` : `${name}: the ${unitType(b.type).energy === "work" ? "power" : res?.energy?.[name] && isNet(fs, res, res.energy[name]) ? "net duty (heating less cooling)" : "duty"} of ${b.id}. Click for its form (it can be taken out of the drawing).`;
        qg.append(svgEl("path", { d, class: "fs-hit" }), ln, qtip);
        if (!placed) {
          const qt = svgEl("text", { x: x1 - 4, y: y1 + 4, class: "fs-qlabel", "text-anchor": "end" });
          qt.textContent = q == null ? name : `${name} ${sign(q)}${kWText(Math.abs(q), u, 4)}`;
          qg.append(qt);
        }
        g.append(qg);
      }
      layer.append(g);
    }
    // energy feeds placed on the drawing: a tab with the duty, and a dashed line to the end of their block's stub
    for (const q of doc.energyStreams ?? []) {
      if (q.from || q.x == null) continue;
      const g = svgEl("g", { class: "fs-qfeed" + (selected("energy", q.id) ? " is-sel" : "") + (q.to ? "" : " is-incomplete"), "data-qfeed": q.id, tabindex: 0, role: "button",
        "aria-label": `Energy feed ${q.id}, ${fmtShort(q.duty_kW ?? 0, 4)} kW${q.to ? `, into ${q.to}` : ", not connected"}` });
      const tb = q.to && doc.blocks.find(x => x.id === q.to);
      if (tb) {
        const [w, hh] = SIZE[tb.type] ?? [40, 40];
        const ex = (tb.x ?? 0) - w / 2 - 32, ey = (tb.y ?? 0) + hh / 2 + 32;
        g.append(svgEl("path", { d: `M${q.x + 12} ${q.y} L${ex} ${q.y} L${ex} ${ey}`, class: "fs-q" }));
      }
      g.append(svgEl("rect", { x: q.x - 12, y: q.y - 9, width: 24, height: 18, rx: 4, class: "fs-qsource" }),
        svgEl("path", { d: `M${q.x + 1.5} ${q.y - 6} L${q.x - 4} ${q.y + 1} h4 L${q.x - 1.5} ${q.y + 6} L${q.x + 4} ${q.y - 1} h-4z`, class: "fs-qbolt" }));
      const t = svgEl("text", { x: q.x, y: q.y + 22, class: "fs-qlabel", "text-anchor": "middle" });
      const v = Number(q.duty_kW ?? 0);
      t.textContent = `${q.id} ${v >= 0 ? "+" : "−"}${fmtShort(Math.abs(v), 4)} kW${q.to ? "" : " (not connected)"}`;
      const tip = svgEl("title", {});
      tip.textContent = `Energy feed ${q.id}${q.to ? ` into ${q.to}` : ""}: drag it onto a heater/cooler or a flash drum to connect it; click for its duty.`;
      g.append(t, tip);
      layer.append(g);
    }
    // energy streams between two blocks: a dashed line from the end of one block's energy stub to the other's
    for (const q of doc.energyStreams ?? []) {
      if (!q.from) continue;
      const end = id => { const b = doc.blocks.find(x => x.id === id); if (!b) return null; const [w, hh] = SIZE[b.type] ?? [40, 40]; return { x: (b.x ?? 0) - w / 2 - 32, y: (b.y ?? 0) + hh / 2 + 32 }; };
      const a = end(q.from), e = end(q.to);
      if (!a || !e) continue;
      const yb = Math.max(a.y, e.y) + 26;
      const d = `M${a.x} ${a.y} L${a.x} ${yb} L${e.x} ${yb} L${e.x} ${e.y}`;
      const g = svgEl("g", { class: "fs-qlink", "data-energy": q.id });
      g.append(svgEl("path", { d, class: "fs-q", "marker-end": `url(#${uidM}-q)` }));
      const t = svgEl("text", { x: (a.x + e.x) / 2, y: yb - 5, class: "fs-qlabel", "text-anchor": "middle" });
      const v = res?.energy?.[q.id]?.duty_kW;
      t.textContent = v == null ? `${q.id}: ${q.from} → ${q.to}` : `${q.id} ${fmtShort(Math.abs(v), 4)} kW, ${q.from} → ${q.to}`;
      g.append(t);
      layer.append(g);
    }
    // outlet ports (drawn last, on top of the blocks): a dot where each stream leaves a unit; drag it onto an inlet to connect
    const OUT_LABEL = { vapour: "vapour", liquid: "liquid", liquid2: "liquid 2", hot: "hot", cold: "cold", distillate: "distillate", bottoms: "bottoms", side: "side draw", vapour_distillate: "vapour distillate" };
    for (const st of doc.streams) {
      const [fb, port] = st.from.split(".");
      const src = doc.blocks.find(b => b.id === fb);
      const a = P.get(`${st.id}@${fb}`);
      if (!a || !src || src.type === "product" || src.type === "feed") continue;
      const dot = svgEl("circle", { cx: a.x, cy: a.y, r: 4.5, class: "fs-port-out", "data-handle": st.id });
      const tt = svgEl("title", {}); tt.textContent = `${src.id} ${outletName(src, port) ?? OUT_LABEL[port] ?? "outlet"} (stream ${st.id}): drag onto an inlet to connect it`; dot.append(tt);
      layer.append(dot);
      const label = outletName(src, port) ?? OUT_LABEL[port];
      if (label) {
        // at the top or bottom of a vessel the name goes on the left: its line turns to the right. At the bottom of a
        // block that shows its duty, whose arrow is on the left: on the right, under the line
        const duty = a.dir[1] > 0 && unitType(src.type).duty && src.energy !== false, left = !a.dir[0] && !duty;
        const lb = svgEl("text", { x: a.x + (left ? -7 : duty ? 7 : 4), y: a.y + (duty ? 28 : a.dir[1] > 0 ? 13 : -6), class: "fs-port-label", "text-anchor": left ? "end" : "start" });
        lb.textContent = label; layer.append(lb);
      }
    }
  };
  draw(fs);

  // ---- interaction: select, move, connect
  const toSvg = ev => { const m = svg.getScreenCTM(); if (!m) return { x: 0, y: 0 }; const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()); return { x: p.x, y: p.y }; };
  let drag = null;
  svg.addEventListener("pointerdown", ev => {
    const qf = ev.target.closest?.("[data-qfeed]"), qs = ev.target.closest?.("[data-qstub]");
    if (qf) { const q = fs.energyStreams.find(x => x.id === qf.dataset.qfeed); drag = { kind: "qmove", id: q.id, start: toSvg(ev), x0: q.x ?? 0, y0: q.y ?? 0, moved: false, doc: fs }; svg.setPointerCapture?.(ev.pointerId); ev.preventDefault(); return; }
    if (qs) { const conn = energyOf(fs, qs.dataset.qstub); f.sel = conn ? { kind: "energy", id: conn.stream.id } : { kind: "energy", id: qs.dataset.qname, block: qs.dataset.qstub }; set({}); ev.preventDefault(); return; }
    const hnd = ev.target.closest?.("[data-handle]"), blk = ev.target.closest?.("[data-block]"), str = ev.target.closest?.("[data-stream]"), tab = ev.target.closest?.("[data-feed]");
    if (tab) { const b = pos.get(tab.dataset.feed); drag = { kind: "move", id: b.id, sid: tab.dataset.sid, start: toSvg(ev), x0: b.x ?? 0, y0: b.y ?? 0, moved: false, doc: fs }; svg.setPointerCapture?.(ev.pointerId); ev.preventDefault(); return; }
    if (hnd) { drag = { kind: "connect", sid: hnd.dataset.handle, start: toSvg(ev), moved: false, fromEnd: !!hnd.dataset.end }; svg.setPointerCapture?.(ev.pointerId); ev.preventDefault(); return; }
    if (blk) { const b = pos.get(blk.dataset.block); drag = { kind: "move", id: b.id, start: toSvg(ev), x0: b.x ?? 0, y0: b.y ?? 0, moved: false, doc: fs }; svg.setPointerCapture?.(ev.pointerId); ev.preventDefault(); return; }
    if (str) { select("stream", str.dataset.stream); return; }
    // the empty canvas: drag to move the view (the box scrolls), click to clear the selection
    wrap.focus({ preventScroll: true });
    drag = { kind: "pan", x: ev.clientX, y: ev.clientY, left: wrap.scrollLeft, top: wrap.scrollTop, moved: false };
    svg.setPointerCapture?.(ev.pointerId);
  });
  svg.addEventListener("pointermove", ev => {
    if (!drag) return;
    if (drag.kind === "pan") {
      const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true; svg.classList.add("is-panning");
      wrap.scrollLeft = drag.left - dx; wrap.scrollTop = drag.top - dy;
      return;
    }
    const p = toSvg(ev), dx = p.x - drag.start.x, dy = p.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    if (drag.kind === "move") { drag.doc = moveBlock(fs, drag.id, drag.x0 + dx, drag.y0 + dy); draw(drag.doc); }
    else if (drag.kind === "qmove") { drag.doc = moveEnergy(fs, drag.id, drag.x0 + dx, drag.y0 + dy); draw(drag.doc); }
    else {
      draw(fs);
      svg.classList.add("is-connecting");
      const src = fs.streams.find(x => x.id === drag.sid)?.from.split(".")[0];
      const valid = new Set(openInlets(fs, src));
      for (const el of svg.querySelectorAll("[data-inlet]")) el.classList.toggle("is-target", valid.has(el.dataset.inlet));
      const ln = svgEl("path", { d: `M${drag.start.x} ${drag.start.y} L${p.x} ${p.y}`, class: "fs-drag", "marker-end": `url(#${uidM}-a)` });
      layer.append(ln);
    }
  });
  svg.addEventListener("pointerup", ev => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.kind === "pan") { svg.classList.remove("is-panning"); if (!d.moved && f.sel) select(null); return; }
    if (d.kind === "qmove") {
      if (!d.moved) { select("energy", d.id); return; }
      // dropped on a heater/cooler or a flash drum: connected to it
      const p = toSvg(ev);
      const on = fs.blocks.find(b => ENERGY_TARGETS.includes(b.type) && (() => { const [w, hh] = SIZE[b.type]; return Math.abs(p.x - (b.x ?? 0)) <= w / 2 + 12 && Math.abs(p.y - (b.y ?? 0)) <= hh / 2 + 12; })());
      f.sel = { kind: "energy", id: d.id };
      if (on && fs.energyStreams.find(x => x.id === d.id)?.to !== on.id) {
        // the tab stays where it was picked up, linked to the block it now feeds
        try { set({ flowsheet: connectEnergyFeed(fs, d.id, on.id) }); } catch (e) { f.note = e.message; set({ flowsheet: d.doc }); }
        return;
      }
      set({ flowsheet: d.doc });
      return;
    }
    if (d.kind === "move") {
      if (d.moved) { if (d.sid) f.sel = { kind: "stream", id: d.sid }; set({ flowsheet: d.doc }); } else d.sid ? select("stream", d.sid) : select("block", d.id);
      return;
    }
    svg.classList.remove("is-connecting");
    if (!d.moved) { select("stream", d.sid); return; }
    const hit = document.elementFromPoint(ev.clientX, ev.clientY);
    const valid = openInlets(fs, fs.streams.find(s => s.id === d.sid)?.from.split(".")[0]);
    const ring = hit?.closest?.("[data-inlet]");
    if (ring && valid.includes(ring.dataset.inlet)) { f.sel = { kind: "stream", id: d.sid }; set({ flowsheet: connect(fs, d.sid, ring.dataset.inlet) }); return; }
    const under = hit?.closest?.("[data-block]");
    if (under) {
      const inlet = valid.find(x => x.startsWith(`${under.dataset.block}.`));
      if (inlet) { f.sel = { kind: "stream", id: d.sid }; set({ flowsheet: connect(fs, d.sid, inlet) }); return; }
      f.note = under.dataset.block === fs.streams.find(s => s.id === d.sid)?.from.split(".")[0]
        ? "A stream cannot go back into the block it leaves; send it through another block (a recycle goes back to an earlier block, for example a mixer)."
        : `${under.dataset.block} takes no more streams: its inlet is full.`;
      set({});
      return;
    }
    // dropped in the open: a product end moves there; a connected stream is disconnected there
    const p = toSvg(ev), end = endOf(fs, d.sid);
    if (end?.kind === "product") set({ flowsheet: moveBlock(fs, end.block, p.x, p.y) });
    else if (end?.kind === "unit" && d.fromEnd) {
      const out = connect(fs, d.sid, null), e2 = endOf(out, d.sid);
      f.sel = { kind: "stream", id: d.sid };
      f.note = `${d.sid} no longer goes to ${end.block}: it now leaves the flowsheet. Drag its end onto another inlet to connect it again.`;
      set({ flowsheet: moveBlock(out, e2.block, p.x, p.y) });
    } else draw(fs);
  });
  svg.addEventListener("keydown", ev => {
    const qf = ev.target.closest?.("[data-qfeed]"), qs = ev.target.closest?.("[data-qstub]");
    if (qf || qs) {
      const conn = qs && energyOf(fs, qs.dataset.qstub);
      const sel = qf ? { kind: "energy", id: qf.dataset.qfeed } : conn ? { kind: "energy", id: conn.stream.id } : { kind: "energy", id: qs.dataset.qname, block: qs.dataset.qstub };
      const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[ev.key];
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); f.sel = sel; set({}); }
      else if (step && qf) { ev.preventDefault(); const q = fs.energyStreams.find(x => x.id === qf.dataset.qfeed); f.sel = sel; set({ flowsheet: moveEnergy(fs, q.id, (q.x ?? 0) + step[0], (q.y ?? 0) + step[1]) }); }
      else if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); f.sel = sel; deleteSelected(state, set, ui); }
      return;
    }
    const str = ev.target.closest?.("[data-stream]");
    if (str) {
      const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[ev.key], fd = feedOf(fs, str.dataset.stream);
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); select("stream", str.dataset.stream); }
      else if (step && fd) { ev.preventDefault(); f.sel = { kind: "stream", id: str.dataset.stream }; set({ flowsheet: moveBlock(fs, fd.id, (fd.x ?? 0) + step[0], (fd.y ?? 0) + step[1]) }); }
      else if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); f.sel = { kind: "stream", id: str.dataset.stream }; deleteSelected(state, set, ui); }
      return;
    }
    const blk = ev.target.closest?.("[data-block]");
    if (!blk) return;
    const b = pos.get(blk.dataset.block);
    const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[ev.key];
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); select("block", b.id); }
    else if (step) { ev.preventDefault(); f.sel = { kind: "block", id: b.id }; set({ flowsheet: moveBlock(fs, b.id, (b.x ?? 0) + step[0], (b.y ?? 0) + step[1]) }); }
    else if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); f.sel = { kind: "block", id: b.id }; deleteSelected(state, set, ui); }
  });

  const units = fs.blocks.filter(b => b.type !== "product");
  // the canvas is drawn after the workbench restores the focus: a focused canvas stays focused
  const hadFocus = plot.contains(document.activeElement) && document.activeElement?.dataset?.fk === "fs-canvas";
  plot.replaceChildren(wrap);
  if (hadFocus) wrap.focus({ preventScroll: true });
  wrap.append(svg);
  // what "Fit" in the toolbar measures: the box shown and the drawing's extent; the view stays where it was scrolled
  f.view = { wrap, w: maxX - minX, h: maxY - minY };
  if (f.scroll) { wrap.scrollLeft = f.scroll.left; wrap.scrollTop = f.scroll.top; }
  wrap.addEventListener("scroll", () => { f.scroll = { left: wrap.scrollLeft, top: wrap.scrollTop }; }, { passive: true });

  // ---- results panel
  side.replaceChildren(...resultsPanel({ state, f, sol, u, set }));
  // ---- stream table
  // a selected plug-flow reactor shows its profiles in place of the stream table (the maintainer, 2026-10-28)
  const kin = f.sel?.kind === "block" ? res?.blocks?.[f.sel.id]?.reaction?.kinetic : null;
  const toggle = label => h("button", { type: "button", class: "fa-mini", "data-fk": "fs-below-toggle", on: { click: () => { f.below = f.below === "streams" ? "profile" : "streams"; set({}); } } }, label);
  if (res && kin?.profile && f.below !== "streams") {
    const b = fs.blocks.find(x => x.id === f.sel.id);
    below.replaceChildren(h("div", { class: "fs-tables" }, h("h3", {}, `Profiles along ${blockName(b)}`),
      profilePanel({ kin, ids: fs.components, names: fs.components.map(nameOf), units: u, sel: f.profileVar, onSel: k => { f.profileVar = k; set({}); },
        reactions: Object.keys(res.blocks[f.sel.id].reaction.extents_kmol_h).map(id => ({ id, name: (fs.reactions ?? []).find(r => r.id === id)?.name || id, units: res.blocks[f.sel.id].reaction.rates[id].units })) }),
      toggle("Show the stream table")));
  } else if (res) {
    // a selected column: its result table above the stream table (proposal 0015, M1: the minimal profile)
    const col = f.sel?.kind === "block" && res.blocks?.[f.sel.id]?.type === "column" ? res.blocks[f.sel.id] : null;
    // a selected extraction: its ternary diagram and its stages (proposal 0015, M3, step 8)
    const ext = f.sel?.kind === "block" && res.blocks?.[f.sel.id]?.type === "extraction" ? res.blocks[f.sel.id] : null;
    below.replaceChildren(...(col?.profile ? [columnTable({ fs, b: fs.blocks.find(x => x.id === f.sel.id), r: col, u })] : []),
      ...(ext?.profile ? [extractionPanel({ fs, b: fs.blocks.find(x => x.id === f.sel.id), r: ext, res })] : []),
      streamTable({ fs, res, u, state, f, set }), ...(kin?.profile ? [toggle("Show the profiles")] : []), ...csvTools(ctx, fs, res, u, f));
  }
  // ---- the Design specs page (decision 2026-12-02-02): a main view, the canvas's own tab in the new layout, the canvas
  // itself in the classic one while its Setup button is pressed; the refusal above it stays on the canvas (notes)
  const page = () => designSpecPage({ fs, put: next => set({ flowsheet: next }), f, set, uid: ctx.uid, u, result: res ?? null, failure: null,
    kit: { numberField, selectField, segRow }, nameOf, blockName: blockWords(fs) });
  if (tabs?.design) tabs.design.replaceChildren(page());
  else if (!tabs && f.setup === "design" && !f.sel) { plot.replaceChildren(page()); below.replaceChildren(); }
  const it = res?.loops?.reduce((a, l) => a + l.iterations, 0);
  if (sol.error) return { data: `${sol.unfinished ? "Not finished" : sol.diverged ? "Did not converge" : "Not solved"}: see the message above the drawing` };
  return { data: res ? `Solved${res.loops.length ? `, ${res.loops.length} recycle${res.loops.length > 1 ? "s" : ""} in ${it} iterations` : ""}` : sol.status.message };
}

/** An approach to equilibrium in words. */
const approachText = a => (a?.dT_K != null ? `K at T ${a.dT_K < 0 ? "−" : "+"} ${fmtShort(Math.abs(a.dT_K), 4)} K` : a?.fraction != null ? `${fmtShort(a.fraction, 4)} of the equilibrium extent` : "at equilibrium");

/** A conversion or equilibrium reactor's reactions, one line each (the table under the streams has the columns). */
function reactionList(fs, rx) {
  const byId = new Map([...(fs.reactions ?? []), ...(rx.generated ?? [])].map(r => [r.id, r]));
  if (rx.kinetic) {
    return h("ul", { class: "fa-rx-list" }, ...Object.entries(rx.extents_kmol_h).map(([id, xi]) => h("li", {}, h("b", {}, byId.get(id)?.name || id),
      `: extent ${fmtShort(xi, 5)} kmol/h, rate at the outlet ${fmtShort(rx.rates[id].r, 4)} ${rx.rates[id].units}, ΔrH ${fmtShort((rx.heats[id].dH_water_J_mol ?? rx.heats[id].dH_J_mol) / 1000, 5)} kJ/mol`)));
  }
  if (rx.equilibrium) {
    return h("ul", { class: "fa-rx-list" }, ...Object.entries(rx.extents_kmol_h).map(([id, xi]) => {
      const q = rx.equilibrium.reactions[id];
      return h("li", {}, h("b", {}, byId.get(id)?.name || id),
        `: extent ${fmtShort(xi, 5)} kmol/h (${approachText(q.approach)}), K = ${fmtShort(q.K, 5)} at ${fmtShort(q.T_K, 6)} K (${q.from}), ΔrH ${fmtShort((rx.heats[id].dH_water_J_mol ?? rx.heats[id].dH_J_mol) / 1000, 5)} kJ/mol`);
    }));
  }
  return h("ul", { class: "fa-rx-list" }, ...Object.entries(rx.extents_kmol_h).map(([id, xi]) => h("li", {},
    h("b", {}, byId.get(id)?.name || id), `: ${fmtShort(rx.conversions[id]?.conversion, 4)} of ${nameOf(rx.conversions[id]?.key)}, extent ${fmtShort(xi, 5)} kmol/h, ΔrH ${fmtShort((rx.heats[id].dH_water_J_mol ?? rx.heats[id].dH_J_mol) / 1000, 5)} kJ/mol`)));
}

/** A duty or heat flow (kW in the engine) in the unit of Settings. */
// a duty below 1 mW is the solver's round-off (an adiabatic drum's 7e-9 kW): shown as 0 (docs/UI_GUIDE.md, Tables)
const zeroed = v => (Math.abs(v) < 1e-6 ? 0 : v);
const sign = v => (zeroed(v) > 0 ? "+" : zeroed(v) < 0 ? "−" : "");
const kWText = (v, u, d = 5) => `${fmtShort(dutyToDisplay(zeroed(v), u), d)} ${u.duty ?? "kW"}`;
/** A solve's time and the blocks it went to (proposal 0027, (b); the request's run.timing). */
const timingText = t => {
  const slow = Object.entries(t.blocks ?? {}).sort((a, b) => b[1].s - a[1].s).slice(0, 3).filter(([, b]) => b.s >= 0.01);
  const ev = t.designSpecs?.evaluations?.length;
  return `${fmtShort(t.total_s, 3)} s${ev ? `, ${ev} design-specification solve${ev > 1 ? "s" : ""}` : ""}${slow.length ? `; most in ${slow.map(([id, b]) => `${id} ${fmtShort(b.s, 3)} s`).join(", ")}` : ""}`;
};

function kvList(rows) {
  return h("table", { class: "fa-kv" }, h("tbody", {}, ...rows.filter(Boolean).map(([k, v]) =>
    // a long value (the solve time with its design-specification solves) wraps, so the panel keeps its width
    h("tr", {}, h("th", { scope: "row" }, k), h("td", { class: "fug-num", ...(typeof v === "string" && v.length > 28 ? { style: "white-space:normal" } : {}) }, v ?? "–")))));
}

/** A flash drum's size with the defaults of src/sizing/sizing.js (proposal 0015, M1), once per result: rows and notes. */
const drumSizes = new WeakMap();
function drumSize(state, res, id) {
  const seen = drumSizes.get(res)?.[id];
  if (seen) return seen;
  const rows = [], foot = [];
  try {
    const fs = calculatedFlowsheet(state), sys = flowsheetSystem(fs, userOverlay(state)), r = flashBlockResult(fs, res, id, sys);
    const m = x => `${fmtShort(x, 3)} m`;
    const liquids = [r.outlets.liquid, r.outlets.liquid2].filter(Boolean).flatMap(x => x.phases).filter(p => p.type === "liquid" && p.F_kmol_h > 0).length;
    if (r.outlets.vapour?.F_kmol_h > 0) {
      try {
        const d = sizeDrum(r, { sys: r.sys });
        rows.push(["Drum size (vertical)", `D ${m(d.dimensions.D_m)}, H ${m(d.dimensions.H_m)}`]);
        foot.push(`Drum: the vapour at ${fmtShort(100 * d.basis.fraction, 3)} % of the permitted velocity K √((ρL − ρV)/ρV), K = ${fmtShort(d.basis.K_m_s, 3)} m/s from the flow parameter; ${fmtShort(d.basis.residence_s / 60, 3)} min of liquid (University of Trieste and Oklahoma course slides). Other choices (horizontal, a fraction, a hold-up): the size_drum capability.`, ...d.notes);
      } catch (e) { foot.push(`Drum size: ${e.message}`); }
    }
    if (liquids === 2) {
      try {
        const d = sizeDecanter(r, { sys: r.sys });
        rows.push(["Decanter size (vertical)", `D ${m(d.dimensions.D_m)}, H ${m(d.dimensions.H_m)}`]);
        foot.push(`Decanter: drops of ${fmtShort(d.basis.droplet_m * 1e6, 3)} μm of the ${d.basis.dispersed} liquid settle at ${fmtShort(d.basis.settling_m_s * 1000, 3)} mm/s (Stokes; University of Baghdad lecture notes).`, ...d.notes);
      } catch (e) { foot.push(`Decanter size: ${e.message}`); }
    }
  } catch (e) { foot.push(`Size: ${e.message}`); }
  const out = { rows, foot };
  drumSizes.set(res, { ...(drumSizes.get(res) ?? {}), [id]: out });
  return out;
}

export function resultsPanel({ state, f, sol, u, set }) {
  const res = sol.result, fs = state.flowsheet;
  // which range mode the result was calculated in (decision 2026-11-14-06; the switch is in the Settings)
  const out = sol.result || sol.error ? [h("p", { class: "fa-in-hint", "data-fk": "fs-range-mode" }, rangeModeNote(res, fs))] : [];
  if (f.sel?.kind === "block") {
    const b = fs.blocks.find(x => x.id === f.sel.id), r = res?.blocks?.[f.sel.id];
    out.push(h("div", { class: "fug-eyebrow" }, `${LABEL[b?.type] ?? ""} ${blockName(b) ?? f.sel.id}`));
    if (r) {
      const conn = energyOf(fs, b.id), work = unitType(b.type).energy === "work";
      const qName = conn?.stream.id || b.energy || `${work ? "W" : "Q"}-${b.id}`;
      const z = r.sizing, drum = b.type === "flash" ? drumSize(state, res, b.id) : null;
      out.push(kvList([
        unitType(b.type).duty ? [`${work ? "Power" : "Duty"} (${qName})`, kWText(r.duty_kW, u, 5)] : null,
        r.state?.T_K != null ? ["Temperature", fmtTemp(r.state.T_K, u, 2)] : null,
        r.state?.P_kPa != null ? ["Pressure", fmtP(r.state.P_kPa, u)] : null,
        r.state?.VF != null ? ["Vapour fraction", fmtShort(r.state.VF, 4)] : null,
        ...(b.type === "pipe" ? pipeBlockRows(r.state, { u, fmtP, fmtTemp }) : []),
        r.state?.efficiency != null ? ["Efficiency", `${fmtShort(100 * r.state.efficiency, 4)} %`] : null,
        r.state?.volume_m3_h != null ? ["Volume flow", `${fmtShort(r.state.volume_m3_h, 5)} m³/h`] : null,
        r.state?.density_kg_m3 != null ? ["Density of the solution", `${fmtShort(r.state.density_kg_m3, 4)} kg/m³`] : null,
        b.type === "hx" && r.state?.duty_kW != null ? ["Heat exchanged", kWText(r.state.duty_kW, u, 5)] : null,
        z?.area_m2 != null ? [z.rating ? "Area (given)" : "Area", `${fmtShort(z.rating?.area_m2 ?? z.area_m2, 4)} m²`] : null,
        z?.rating ? ["Effectiveness", fmtShort(z.rating.effectiveness, 4)] : null,
        z?.U_W_m2K != null ? ["U", `${fmtShort(z.U_W_m2K, 4)} W/(m² K)`] : null,
        ...(z?.tubes ? tubeRows(z.tubes, !!z.rating) : []),
        z?.dT_min_K != null ? ["Smallest ΔT", `${fmtShort(z.dT_min_K, 4)} K`] : null,
        z?.utility?.flow_kg_h != null ? ["Utility", `${fmtShort(z.utility.flow_kg_h, 5)} kg/h`] : null,
        ...(drum?.rows ?? []),
        r.reaction && !r.reaction.water ? ["Heat of the reactions at 298.15 K (− released)", kWText(r.reaction.heat_kW, u, 5)] : null,
        r.reaction?.kinetic?.V_m3 != null ? ["Reactor volume", `${fmtShort(r.reaction.kinetic.V_m3, 5)} m³`] : null,
        r.reaction?.kinetic?.residence_s != null ? ["Residence time (V / outlet volume flow)", `${fmtShort(r.reaction.kinetic.residence_s, 5)} s`] : null,
        r.reaction?.kinetic?.profile ? ["Outlet temperature, pressure", `${fmtTemp(r.reaction.kinetic.profile.at(-1).T_K, u, 2)}, ${fmtP(r.reaction.kinetic.profile.at(-1).P_kPa, u)}`] : null,
        r.reaction?.equilibrium?.phases === 2 ? ["Phases", "vapour and liquid at chemical and phase equilibrium"] : null,
        ...(r.reaction ? Object.entries(r.reaction.keyConversion ?? {}).map(([c, x]) => [`Conversion of ${nameOf(c)}`, fmtShort(x, 5)]) : []),
        ...waterRows(r.reaction, u),
        r.reaction?.heat ? ["ΔrH at 298.15 K, per mol of key", `${fmtShort(r.reaction.heat.dH_J_mol / 1000, 5)} kJ/mol`] : null,
        r.reaction ? ["Element balance", r.balance.elements ? (Object.values(r.balance.elements).every(d => d < 1e-9) ? "closed" : "check")
          : Object.keys(r.reaction.elementImbalance ?? {}).length ? "not closed (see the note)" : "closed"] : null,
        ...(b.type === "column" && r.state?.mode === "shortcut" ? [
          ["Minimum stages (Fenske)", fmtShort(r.state.N_min, 4)],
          ["Minimum reflux ratio (Underwood)", fmtShort(r.state.R_min, 4)],
          ["Reflux ratio", `${fmtShort(r.state.R, 4)} (${fmtShort(r.state.reflux_over_minimum, 3)} × minimum)`],
          ["Equilibrium stages (Gilliland)", fmtShort(r.state.N, 4)],
          ["Stages (1 the condenser)", `${r.state.stages}, feed on ${r.state.feed_stage}`],
          ["Condenser duty", kWText(-r.state.condenser_kW, u, 5)],
          ["Reboiler duty", kWText(r.state.reboiler_kW, u, 5)],
          ["Distillate, bottoms", `${fmtTemp(r.state.T_distillate_K, u, 2)}, ${fmtTemp(r.state.T_bottoms_K, u, 2)}`],
          ["Relative volatility of the keys", `${fmtShort(r.state.alpha_keys.top, 3)} top, ${fmtShort(r.state.alpha_keys.feed, 3)} feed, ${fmtShort(r.state.alpha_keys.bottom, 3)} bottom`],
        ] : []),
        ...(b.type === "column" && r.state?.configuration ? [
          ["Stages, feeds", `${r.state.stages}, on ${r.state.feed_stages.join(", ")}`],
          ...ionTables(r.state).filter(t => t.key !== "base").flatMap(t => t.rows.map(q => [`${q[0]} ${t.key === "gas" ? "taken out of the gas" : "driven out"}`, `${percentText(q[3])} %`])),
          ...(r.state.base_in_liquid ? [["Caustic not used", `${percentText(r.state.base_in_liquid.free_hydroxide_percent)} %`]] : []),
          ["Top gas", `${fmtShort(r.state.top_gas_kmol_h, 5)} kmol/h, ${fmtTemp(r.state.T_top_K, u, 2)}`],
          ["Bottom liquid", `${fmtShort(r.state.bottom_liquid_kmol_h, 5)} kmol/h, ${fmtTemp(r.state.T_bottom_K, u, 2)}`],
          ...(r.state.reboiler === "partial" ? [["Boil-up ratio", fmtShort(r.state.boilup_ratio, 4)], ["Reboiler duty", kWText(r.state.reboiler_kW, u, 5)]] : []),
          ...r.state.stage_duties_kW.map(d => [`Heat added, stage ${d.stage}`, kWText(d.duty_kW, u, 5)]),
          ["Newton iterations", `${r.state.iterations}, balances closed`],
          ...(r.state.method ? [["Property method of the column", r.state.method.mixing ? `${r.state.method.model} + gE (MHV1)` : r.state.method.model]] : []),
        ] : []),
        ...(b.type === "column" && r.state?.mode === "rigorous" && !r.state.configuration ? [
          ["Stages, feed", `${r.state.stages}, on ${r.state.feed_stages.join(", ")}`],
          ...(r.state.design_specifications ?? []).map((q, k) => [`Specification ${k + 1}`, `${q.label}: asked ${fmtShort(q.asked, 6)}, reached ${fmtShort(q.achieved, 6)} (${q.unit}; difference ${q.error.toExponential(1)})`]),
          ...(r.state.adjusted ? [["Found for the specifications", Object.entries(r.state.adjusted).map(([k, v]) => `${{ reflux_ratio: "reflux ratio", boilup_ratio: "boil-up ratio", distillate_kmol_h: "distillate, kmol/h" }[k] ?? k.replace(/^side_draw_(\d+)_kmol_h$/, "side draw $1, kmol/h")} ${fmtShort(v, 5)}`).join("; ")]] : []),
          // the vapour + liquid condenser (proposal 0026): the two distillates and the two reflux ratios
          ...(r.state.condenser === "vapour_liquid" ? [
            ["Reflux ratio (over the liquid distillate)", fmtShort(r.state.reflux_ratio, 4)],
            ["Reflux over the whole distillate", fmtShort(r.state.reflux_over_distillate, 4)],
            ["Boil-up ratio", fmtShort(r.state.boilup_ratio, 4)],
            ["Liquid distillate", `${fmtShort(r.state.D_liquid_kmol_h, 5)} kmol/h`],
            ["Vapour distillate", `${fmtShort(r.state.D_vapour_kmol_h, 5)} kmol/h (share ${fmtShort(r.state.vapour_share, 4)})`],
            ["Distillate (liquid + vapour)", `${fmtShort(r.state.D_kmol_h, 5)} kmol/h`],
            ["Condenser temperature", fmtTemp(r.state.condenser_T_K, u, 2)],
          ] : [
            ["Reflux ratio", fmtShort(r.state.reflux_ratio, 4)],
            ["Boil-up ratio", fmtShort(r.state.boilup_ratio, 4)],
            ["Distillate", `${fmtShort(r.state.D_kmol_h, 5)} kmol/h`],
          ]),
          ...(r.state.side_draws ?? []).map((d, k) => [`Side draw ${k + 1}`, `${fmtShort(d.flow_kmol_h, 5)} kmol/h, ${d.phase} of stage ${d.stage}${d.share != null ? ` (share ${fmtShort(d.share, 4)})` : ""}, ${fmtTemp(d.T_K, u, 2)}`]),
          // proposal 0029
          ...(r.state.pumparounds ?? []).map((q, k) => [`Pumparound ${k + 1}`, `${fmtShort(q.flow_kmol_h, 5)} kmol/h from stage ${q.from_stage} to stage ${q.to_stage}, returned at ${fmtTemp(q.return_T_K, u, 2)}, ${kWText(q.duty_kW, u, 5)}`]),
          ...(r.state.subcooling_K ? [["Distillate (subcooled)", `${fmtTemp(r.state.distillate_T_K, u, 2)}, ${fmtShort(r.state.subcooling_K, 4)} K below its bubble point`]] : []),
          ["Bottoms", `${fmtShort(r.state.B_kmol_h, 5)} kmol/h`],
          ["Condenser duty", kWText(-r.state.condenser_kW, u, 5)],
          ["Reboiler duty", kWText(r.state.reboiler_kW, u, 5)],
          ["Top", fmtTemp(r.state.T_distillate_K, u, 2)],
          ["Bottom", fmtTemp(r.state.T_bottoms_K, u, 2)],
          ["Newton iterations", `${r.state.iterations}, balances closed`],
          ...(r.state.phases === "VLL" ? [["Two liquids on stages", r.state.two_liquid_stages.length ? r.state.two_liquid_stages.join(", ") : "none"]] : []),
          ...(r.state.method ? [["Property method of the column", r.state.method.mixing ? `${r.state.method.model} + gE (MHV1)` : r.state.method.model], ...r.state.boundary.map(q => [`Temperature change, ${q.stream}`, `${q.dT_K >= 0 ? "+" : ""}${q.dT_K.toFixed(2)} K`])] : []),
          ...(z?.basis?.governing_stage != null ? [
            [z.basis.mode === "checked" ? "Diameter (given)" : "Diameter", `${fmtShort(z.dimensions.D_m, 3)} m, trays ${fmtShort(z.dimensions.tray_spacing_m, 3)} m apart`],
            ["Highest fraction of flooding", `${fmtShort(100 * z.basis.max_fraction_of_flooding, 3)} % (design ${fmtShort(100 * z.basis.design_fraction, 3)} %)`],
            z.basis.mode === "sized" ? ["Diameter set by", `stage ${z.basis.governing_stage}`] : null,
          ] : []),
        ] : []),
        ...(b.type === "extraction" && r.state ? [
          ["Equilibrium stages", String(r.state.stages)],
          [r.state.adiabatic ? "Temperature (adiabatic), outlet pressure" : "Temperature, outlet pressure", `${fmtTemp(r.state.T_K, u, 2)}, ${fmtP(r.state.P_kPa, u)}`],
          ["Solvent / feed", `${fmtShort(r.state.solvent_to_feed, 4)} mol/mol${r.state.solvent_to_feed_mass != null ? `, ${fmtShort(r.state.solvent_to_feed_mass, 4)} kg/kg` : ""}`],
          ...Object.entries(r.state.recoveries).filter(([, v]) => v != null).map(([c, v]) => [`${nameOf(c)} into the extract`, `${fmtShort(100 * v, 4)} %`]),
          ["Liquid method", `${r.state.model}${r.state.sets ? `, sets ${[...new Set(Object.values(r.state.sets))].join(", ")}` : ""}`],
          ["Newton iterations", `${r.state.iterations}, balances closed`],
        ] : []),
        ...(b.type === "crystallizer" && r.state ? [
          ["Yield", `${fmtShort(100 * r.state.yield, 4)} % of the ${nameOf(r.state.solute)} fed`],
          ["Crystals", `${fmtShort(r.state.crystals_kg_h, 5)} kg/h (${fmtShort(r.state.crystals_kmol_h, 5)} kmol/h)`],
          ...(r.state.crystals ? [...r.state.crystals.map(c => [`of these ${c.crystal}`, `${fmtShort(c.kg_h, 5)} kg/h${c.water_kg_h > 0 ? `, ${fmtShort(c.kg_h - c.water_kg_h, 5)} kg/h without its water` : ""}`]),
            ...(r.state.solubility_mol_kg != null ? [["Solution left holds", `${fmtShort(100 * r.state.solubility_mass_fraction, 4)} % by mass, ${fmtShort(r.state.solubility_mol_kg, 4)} mol per kg of water`]] : []),
            ["Temperature, pressure", `${fmtTemp(r.state.T_K, u, 2)}, ${fmtP(r.state.P_kPa, u)}`]]
            : [["Solubility (mole fraction)", `${fmtShort(r.state.solubility_x, 5)}, γ ${fmtShort(r.state.gamma, 4)}`]]),
          ...(r.state.mode === "evaporative" ? [[r.state.crystals ? "Water evaporated" : "Solvent evaporated", `${fmtShort(r.state.evaporated_kg_h, 5)} kg/h`]] : []),
          ...(r.state.slurry_liquid_kg_h > 0 ? [["Mother liquor with the crystals", `${fmtShort(r.state.slurry_liquid_kg_h, 5)} kg/h`]] : []),
        ] : []),
        ...(b.type === "evaporator" && r.state ? [
          [r.state.target ? "Steam (for the concentration)" : "Steam", `${fmtShort(r.state.steam_kg_h, 5)} kg/h at ${fmtP(r.state.steam_P_kPa, u)} (${fmtTemp(r.state.steam_T_K, u, 2)})`],
          ["Water evaporated", `${fmtShort(r.state.evaporated_kg_h, 5)} kg/h`],
          ["Steam economy", `${fmtShort(r.state.steam_economy, 4)} kg evaporated per kg of steam`],
          ...(r.profile ?? []).flatMap(p => [[`Effect ${p.effect}`, `${fmtTemp(p.T_K, u, 2)}, ${fmtP(p.P_kPa, u)}`],
            [`Effect ${p.effect}: heat, ΔT`, `${kWText(p.duty_kW, u, 5)}, ${fmtShort(p.dT_K, 4)} K`],
            [`Effect ${p.effect}: BPR${p.A_m2 != null ? ", area" : ""}`, `${p.BPR_K == null ? "–" : `${fmtShort(p.BPR_K, 3)} K`}${p.A_m2 != null ? `, ${fmtShort(p.A_m2, 4)} m²` : ""}`],
            ...Object.entries(p.crystals_kg_h ?? {}).map(([c, v]) => [`Effect ${p.effect}: crystals ${c}`, `${fmtShort(v, 5)} kg/h`])]),
        ] : []),
        ...(b.type === "membrane" && r.state ? [
          [r.state.target ? "Area (for the target)" : "Area (given)", `${fmtShort(r.state.A_m2, 5)} m²`],
          ...(z?.dimensions?.fibres != null ? [["Hollow fibres", `${fmtShort(z.dimensions.fibres, 4)} of ${fmtShort(z.dimensions.fibre.inner_diameter_m * 1e6, 4)} µm × ${fmtShort(z.dimensions.fibre.length_m, 4)} m`]] : []),
          ["Stage cut (permeate / feed)", fmtShort(r.state.stage_cut, 5)],
          ...Object.entries(r.state.recoveries).filter(([, v]) => v != null).map(([c, v]) => [`${nameOf(c)} into the permeate`, `${fmtShort(100 * v, 4)} %`]),
          ["Feed side, permeate side", `${fmtP(r.state.P_feed_kPa, u)}, ${fmtP(r.state.permeate_P_kPa, u)}`],
          ["Flow, cells", `${r.state.flow}, ${r.state.cells}`],
        ] : []),
        ...ownMethodRows(b, r, { temp: T => fmtTemp(T, u, 2), streamName: id => streamName(fs.streams.find(s => s.id === id)) ?? id }),
        r.balance.material != null ? ["Material balance", r.balance.material < 1e-9 ? "closed" : r.balance.material.toExponential(1)]
          : ["Mass balance", r.balance.mass < 1e-9 ? "closed" : r.balance.mass.toExponential(1)],
      ]), ...(r.reaction?.extents_kmol_h ? [reactionList(fs, r.reaction)] : []),
      ...(r.reaction?.kinetic?.profile ? [h("button", { type: "button", class: "fa-mini", "data-fk": "fs-show-profile", on: { click: () => { f.below = "profile"; set({}); } } }, icon("curves", 14), "Profiles along the tube (under the drawing)")] : []),
      ...(r.reaction ? [h("div", { class: "fug-foot" }, r.reaction.water ? "The heat of neutralisation, gas and crystals is in the duty too." : "The duty is the enthalpy out minus in plus the heat of the reactions at 298.15 K (the enthalpies are against each ideal gas at 298.15 K), so at another temperature it differs from that heat.")] : []),
      ...(r.reaction?.heat ? [h("div", { class: "fug-foot" }, `Heat of reaction: ${r.reaction.heat.from}.`)] : []),
      ...(z?.utility?.describe ? [h("div", { class: "fug-foot" }, `Utility: ${z.utility.describe}.`)] : []), ...(z?.note ? [h("div", { class: "fug-foot" }, z.note)] : []),
      ...(z?.rating ? [h("div", { class: "fug-foot" }, z.rating.summary)] : []), ...(z?.notes ?? []).filter(n => !z.tubes?.notes.includes(n)).map(n => h("div", { class: "fug-foot" }, n)),
      ...(z?.tubes ? [tubePanel(z.tubes, { rated: !!z.rating, open: (f.folds ??= new Set()), id: b.id })] : []),
      ...(drum?.foot ?? []).map(n => h("div", { class: "fug-foot" }, n)),
      ...(r.warnings ?? []).map(w => warning(`${w.message}${w.remedy ? ` ${w.remedy}` : ""}`)), ...r.notes.filter(n => !(r.method && /^This unit (has|calculates with) its own property method/.test(n))).map(n => warning(n)));   // (its method and its border are in the rows above)
    } else out.push(h("div", { class: "fa-empty" }, sol.status.blocks?.[f.sel.id]?.ok === false ? withoutKeys(sol.status.blocks[f.sel.id].message) : "Not calculated yet."));
  } else if (f.sel?.kind === "energy") {
    const q = res?.energy?.[f.sel.id];
    out.push(h("div", { class: "fug-eyebrow" }, `Energy stream ${f.sel.id}`));
    out.push(q ? kvList([[q.kind === "work" ? "Power" : "Duty", `${q.duty_kW >= 0 ? "+" : "−"}${kWText(Math.abs(q.duty_kW), u)}`],
      ["Block", q.from ? `${q.from} → ${q.to}` : q.block ?? q.to], ["Kind", q.kind === "work" ? "work" : q.internal ? "heat between blocks" : q.from === null ? "energy feed" : isNet(fs, res, q) ? "heat, net: heating less cooling" : "heat"]])
      : h("div", { class: "fa-empty" }, "Not calculated yet."));
  } else if (f.sel?.kind === "stream") {
    const s = res?.streams?.[f.sel.id];
    out.push(h("div", { class: "fug-eyebrow" }, `Stream ${streamName(fs.streams.find(x => x.id === f.sel.id)) ?? f.sel.id}`));
    if (s) {
      out.push(kvList([
        ["Temperature", s.T_K == null ? "–" : fmtTemp(s.T_K, u, 2)],
        ...(streamMethod(s) ? [["Method", streamMethod(s)]] : []),
        ["Pressure", s.P_kPa == null ? "–" : fmtP(s.P_kPa, u)],
        ["Vapour fraction", s.VF == null ? "–" : fmtShort(s.VF, 4)],
        ...(pHOf(s) != null ? [["pH of the liquid", pHOf(s).toFixed(2)]] : []),
        ...(strongOf(s) ? [["Strong solution", strongOf(s)], ["Boiling, pH, fumes", "not calculated"]] : []),
        ...(q => (q ? [["Density of the liquid", `${fmtShort(q.density_kg_m3, 4)} kg/m³`], ["Viscosity of the liquid", viscosityText(q.viscosity_Pa_s, u)], ["Heat conductivity of the liquid", `${fmtShort(q.conductivity_W_mK, 3)} W/(m K)${q.conductivity_note ? ", an estimate" : ""}`]] : []))(solutionOf(s)),
        ...(s.phases?.some(p => p.type === "solid") ? [["Solid", `${fmtShort(massFlowToDisplay(solidMass(fs, s), u), 5)} ${u.massFlow ?? "kg/h"}${s.phases.some(p => p.type === "solid" && p.equilibrium) ? " (crystals in equilibrium)" : " (inert)"}`]] : []),
        ...crystalRows(fs, [s]).map(([id, [v]]) => [`Crystals ${id}`, `${fmtShort(massFlowToDisplay(v, u), 5)} ${u.massFlow ?? "kg/h"}`]),
        ["Molar flow", `${fmtShort(flowToDisplay(s.F_kmol_h, u), 5)} ${u.flow ?? "kmol/h"}`],
        ["Mass flow", `${fmtShort(massFlowToDisplay(s.mass_kg_h, u), 5)} ${u.massFlow ?? "kg/h"}`], ["Enthalpy flow", kWText(s.H_kW, u, 5)],
        ...fs.components.map(c => [nameOf(c), `${fmtShort(flowToDisplay(s.flow_kmol_h[c], u), 5)} ${u.flow ?? "kmol/h"}`]),
      ]));
      const fold = ionFold({ id: f.sel.id, ions: ionsOfStreams(fs, res, drawing), open: (f.folds ??= new Set()) });
      if (fold) out.push(fold);
      const unsure = solutionOf(s)?.property_notes;
      if (unsure) out.push(warning(unsure.join(" "), { title: "Density and viscosity: partly an estimate", attrs: { role: "note", "data-fk": "fs-solution-notes" } }));
    } else out.push(h("div", { class: "fa-empty" }, "Not calculated yet."));
  } else {
    out.push(h("div", { class: "fug-eyebrow" }, "Flowsheet"),
      h("div", { class: `fa-dof ${sol.status.ready ? "is-ok" : "is-bad"}` }, sol.status.message));
    if (res) {
      // heating and cooling as the plant buys them, a column's reboiler and condenser each on its own side (heat-panel.js); the energy streams between
      // two blocks stay inside; a pump's power is work
      const heat = heatSides(fs, res);
      const wk = Object.values(res.energy).filter(q => q.kind === "work").reduce((a, q) => a + q.duty_kW, 0);
      const inner = Object.values(res.energy).filter(q => q.internal).reduce((a, q) => a + Math.abs(q.duty_kW), 0);
      out.push(kvList([
        ["Recycles", res.loops.length ? res.loops.map(l => `${l.tears.join(", ")}: ${l.iterations} iterations`).join("; ") : "none"],
        // the time of the solve and where it went (proposal 0027, (b))
        sol.timing ? ["Solve time", timingText(sol.timing)] : null,
        sol.cold ? ["Restarted", `${sol.cold}, from the beginning`] : null,
        ["Heating", kWText(heat.heating_kW, u, 5)], ["Cooling", kWText(heat.cooling_kW, u, 5)],
        wk ? ["Work (pumps and compressors in, expanders out)", `${wk >= 0 ? "+" : "−"}${kWText(Math.abs(wk), u)}`] : null,
        inner ? ["Heat recovered (energy streams)", kWText(inner, u, 5)] : null,
        res.balance.reaction_kW != null ? [Object.values(res.blocks).some(b => b.reaction?.water) ? "Change of the zeros of the enthalpies by the slow reactions" : "Heat of the reactions", kWText(res.balance.reaction_kW, u, 5)] : null,
        materialBalanceRow(res.balance, nameOf),
        ["Energy balance", kWText(res.balance.energy_kW, u, 3)],
      ]),
      ...heatFolds({ fs, res, to: v => dutyToDisplay(v, u), unit: u.duty ?? "kW", open: (f.folds ??= new Set()) }),
      // the design specifications: each asked, reached, and its varied value (proposal 0022)
      ...(res.designSpecs?.length ? [h("div", { class: "fug-eyebrow", "data-fk": "fs-ds-results" }, "Design specifications"),
        ...res.designSpecs.map(d => h("p", { class: `fa-dof ${d.met === false ? "is-bad" : "is-ok"}` }, h("span", { style: "min-width:0; overflow-wrap:anywhere" }, h("strong", {}, d.id), ` ${targetText(d.target, nameOf)}: `, answerLine(d, u, nameOf, blockWords(fs)))))] : []),
      h("div", { class: "fug-foot" }, `Model: ${modelName(fs.thermo.model)}${fs.thermo.mixing ? " + gE (MHV1)" : ""}${["PR", "SRK"].includes(fs.thermo.model) ? "" : `, ${fs.thermo.vapour} vapour`}${PAIR_MODELS.includes(fs.thermo.model) ? `; parameter sets (Library): ${setsLabel(state)}` : ""}. Model predictions, not measurements; the parameter sources are in Sources.`));
    }
  }
  return out;
}

/** With `ions`: also the ions of each stream, its ionic strength and the crystal nearest to falling out (ion-screens.js). */
function streamRows(fs, res, u, state, ions = false) {
  const ids = fs.streams.map(s => s.id);
  const S = ids.map(id => res.streams[id]);
  const mass = state.basis === "mass";
  const nameOfBlock = bid => blockName(fs.blocks.find(b => b.id === bid)) ?? bid;
  const rows = [
    ["From", "", ids.map(id => { const [bid, port] = fs.streams.find(s => s.id === id).from.split("."); return feedOf(fs, id) ? "feed" : `${nameOfBlock(bid)} ${outletName(fs.blocks.find(x => x.id === bid), port) ?? port}`; }), "text"],
    ["To", "", ids.map(id => { const e = endOf(fs, id); return e.kind === "product" ? "product" : `${nameOfBlock(e.block)} ${e.port}`; }), "text"],
    ["Temperature", tLabel(u), S.map(s => (s.T_K == null ? null : tToDisplay(s.T_K, u)))],
    // the property method a stream is written in: that of the unit it leaves; only where one is not the flowsheet's
    ...(S.some(streamMethod) ? [["Method", "", S.map(x => streamMethod(x) ?? "flowsheet"), "text"]] : []),
    ["Pressure", u.P, S.map(s => (s.P_kPa == null ? null : pToDisplay(s.P_kPa, u)))],
    ["Vapour fraction", "mol/mol", S.map(s => s.VF)],
    // a stream with salts, acids or bases: the pH of its liquid (proposal 0035)
    ...(S.some(s => pHOf(s) != null) ? [["pH of the liquid", "", S.map(pHOf)]] : []),
    // strong acid or caustic: its heat only, no boiling, pH or fumes (src/thermo/electrolyte/strong.js)
    ...(S.some(heatOnly) ? [["Strong solution, heat only", "% by mass", S.map(x => heatOnly(x)?.percent ?? null)]] : []),
    // water with salts, acids or caustic (decision 2026-12-31-04)
    ...(S.some(solutionOf) ? [["Density of the liquid", "kg/m³", S.map(s => solutionOf(s)?.density_kg_m3 ?? null)], ["Viscosity of the liquid", thickUnit(u), S.map(s => (q => (q ? thick(q.viscosity_Pa_s, u) : null))(solutionOf(s)))]] : []),
    ...(S.some(s => solutionOf(s)?.property_notes) ? [["Density, viscosity from", "", S.map(s => (q => (q ? q.property_notes ? "partly estimated" : "measured data" : "–"))(solutionOf(s))), "text"]] : []),
    // crystals in equilibrium (proposal 0015, section 5) or an inert solid: their mass flow, where a stream has any
    ...(S.some(s => s.phases?.some(p => p.type === "solid")) ? [["Solid", u.massFlow ?? "kg/h", S.map(s => massFlowToDisplay(solidMass(fs, s), u))]] : []),
    // salts in water: each kind of crystal by its name (proposal 0035, step E8)
    ...crystalRows(fs, S).map(([id, v]) => [`Crystals ${id}`, u.massFlow ?? "kg/h", v.map(x => massFlowToDisplay(x, u))]),
    ["Molar flow", u.flow ?? "kmol/h", S.map(s => flowToDisplay(s.F_kmol_h, u))],
    ["Mass flow", u.massFlow ?? "kg/h", S.map(s => massFlowToDisplay(s.mass_kg_h, u))],
    ["Enthalpy flow", u.duty ?? "kW", S.map(s => (s.H_kW == null ? null : dutyToDisplay(s.H_kW, u)))],
    ...fs.components.map(c => [`Flow ${nameOf(c)}`, u.flow ?? "kmol/h", S.map(s => flowToDisplay(s.flow_kmol_h[c], u))]),
    ...fs.components.map((c, i) => [mass ? `Mass fraction ${nameOf(c)}` : `Mole fraction ${nameOf(c)}`, mass ? "kg/kg" : "mol/mol",
      S.map(s => (s.F_kmol_h > 0 ? (mass ? s.flows[i] * molarMassOf(c) / s.mass_kg_h : s.z[i]) : null))]),
    ...(ions ? ionRows(ids, ionsOfStreams(fs, res, drawing)) : []),
  ];
  return { ids, rows };
}
// the component list carries no molar masses: the component's record does (found 2026-11-05: the mass-fraction rows were
// empty on the mass basis)
const molarMassOf = c => { try { return byId().get(c)?.MW ?? componentRecord(c, drawing)?.MW ?? NaN; } catch { return NaN; } };
/** The crystals of salts in a list of streams: [[the crystal, its mass flow in each stream, kg/h], ...]. */
function crystalRows(fs, list) {
  const of = (s, id) => (s.phases ?? []).filter(p => p.crystal === id).reduce((a, p) => a + p.fraction * s.F_kmol_h * p.composition.reduce((b, x, i) => b + x * molarMassOf(fs.components[i]), 0), 0);
  return [...new Set(list.flatMap(s => (s.phases ?? []).filter(p => p.crystal && p.fraction > 0).map(p => p.crystal)))].map(id => [id, list.map(s => of(s, id))]);
}
/** The mass flow (kg/h) of a stream's solid phases: crystals in equilibrium or an inert solid. */
const solidMass = (fs, s) => (s.phases ?? []).filter(p => p.type === "solid")
  .reduce((a, p) => a + p.fraction * s.F_kmol_h * p.composition.reduce((b, x, i) => b + x * molarMassOf(fs.components[i]), 0), 0);

/** The column's result table: the shortcut's condenser, feed stage and reboiler, or the rigorous column's every stage. */
export function columnTable({ fs, b, r, u }) {
  const p = r.profile;
  if (r.state?.mode === "rigorous") {
    // one row per stage (a column has many stages and few components), in a box that scrolls sideways
    const cell = v => h("td", { class: "fug-num" }, v);
    // the same decimals down a column (docs/UI_GUIDE.md, Tables); a trace below the last decimal in powers of ten
    const frac = v => (v == null ? "–" : v < 1e-12 ? "0" : v < 5e-5 ? v.toExponential(1) : v.toFixed(4));
    // two liquids on the stages (M2b): the light and the heavy liquid of each stage that holds two
    const two = r.state.phases === "VLL", lq = (s, k) => s.liquids?.[k] ?? null;
    const liquidHeads = two ? [h("th", { scope: "col" }, "Light liquid, kmol/h"), h("th", { scope: "col" }, "Heavy liquid, kmol/h"),
      ...fs.components.map(c => h("th", { scope: "col" }, `x′ ${nameOf(c)} (light)`)), ...fs.components.map(c => h("th", { scope: "col" }, `x″ ${nameOf(c)} (heavy)`))] : [];
    const liquidCells = s => (two ? [cell(lq(s, "light") ? lq(s, "light").L_kmol_h.toFixed(3) : "–"), cell(lq(s, "heavy") ? lq(s, "heavy").L_kmol_h.toFixed(3) : "–"),
      ...fs.components.map(c => cell(lq(s, "light") ? frac(lq(s, "light").x[c]) : "–")), ...fs.components.map(c => cell(lq(s, "heavy") ? frac(lq(s, "heavy").x[c]) : "–"))] : []);
    const cond = r.state.condenser === "decanter" ? `decanter (the ${r.state.reflux_liquid} liquid is the reflux, the other the distillate)`
      : r.state.condenser === "vapour_liquid" ? "vapour + liquid condenser (its vapour is the vapour distillate; its liquid, given here, is the reflux, and a liquid of the same composition leaves as the liquid distillate)"
        : `${r.state.condenser} condenser`;
    // the fraction of flooding of every tray, when the column is sized (the condenser and the reboiler are not trays)
    const flood = r.sizing?.stages ? Object.fromEntries(r.sizing.stages.map(t => [t.stage, t.fraction_of_flooding])) : null;
    // a liquid with ions: the pH, on request the ions, and small tables of what the column did (./column-ions.js)
    const ion = ionColumns(p), some = v => (v == null ? "–" : typeof v === "string" ? v : v === 0 ? "0" : v < 9.99e-4 ? v.toExponential(1) : fmtShort(v, 5));
    const small = ionTables(r.state).map(t => h("div", { "data-fk": `fs-column-${t.key}` }, h("h3", {}, t.title), h("div", { class: "fug-scroll" }, h("table", { class: "fug-table" },
      h("thead", {}, h("tr", {}, ...t.head.map(x => h("th", { scope: "col" }, x)))),
      h("tbody", {}, ...t.rows.map(q => h("tr", {}, h("th", { scope: "row" }, q[0]), ...q.slice(1).map((v, k) => cell(t.head[k + 1].endsWith("%") ? percentText(v) : some(v)))))))))) ;
    return h("div", { class: "fs-tables", "data-fk": "fs-column-table" }, ...small, h("h3", {}, `${blockName(b)}: the profile, stage by stage`),
      h("div", { class: "fug-scroll" }, h("table", { class: "fug-table" },
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Stage"), h("th", { scope: "col" }, `T, ${tLabel(u)}`), h("th", { scope: "col" }, "Liquid, kmol/h"),
          h("th", { scope: "col" }, "Vapour, kmol/h"), h("th", { scope: "col" }, `Duty, ${u.duty ?? "kW"}`),
          ...(flood ? [h("th", { scope: "col" }, "Flooding, %")] : []), ...ion.heads.map(x => h("th", { scope: "col" }, x)),
          ...fs.components.map(c => h("th", { scope: "col" }, `x ${nameOf(c)}`)), ...fs.components.map(c => h("th", { scope: "col" }, `y ${nameOf(c)}`)), ...liquidHeads)),
        h("tbody", {}, ...p.map(s => h("tr", {}, h("th", { scope: "row" }, `${s.stage}${s.name === "stage" ? "" : ` ${s.name}`}`),
          cell(tToDisplay(s.T_K, u).toFixed(2)), cell(s.L_kmol_h.toFixed(3)), cell(s.V_kmol_h.toFixed(3)),
          cell(s.duty_kW === 0 ? "0" : dutyToDisplay(s.duty_kW, u).toFixed(1)),
          ...(flood ? [cell(flood[s.stage] == null ? "–" : (100 * flood[s.stage]).toFixed(1))] : []), ...ion.cells(s).map((v, k) => cell(k === 0 && v != null ? v.toFixed(2) : some(v))),
          ...fs.components.map(c => cell(frac(s.x[c]))), ...fs.components.map(c => cell(s.y ? frac(s.y[c]) : "–")), ...liquidCells(s)))))),
      h("p", { class: "fa-in-hint" }, r.state.configuration ? `Liquid and vapour leaving each stage, counted from the top; every stage is an equilibrium stage${r.state.reboiler === "partial" ? `, stage ${r.state.stages} the reboiler` : ""}. The vapour of stage 1 is the top gas, the liquid of stage ${r.state.stages} the bottom liquid. Duty: heat added (negative: removed).${flood ? " Flooding: the vapour's velocity over Fair's flooding velocity on each tray." : ""}` : `Liquid and vapour leaving each stage; stage 1 is the ${cond}${r.state.condenser === "total" ? " (its liquid is the reflux; the distillate leaves as liquid too, so it has no vapour)" : ""}, stage ${r.state.stages} the reboiler. Duty: heat added (the condenser's is negative).${two ? ` x is the whole liquid; where a stage holds two liquids, the light (x′) and the heavy (x″) one are given, named by density; both leave the stage together${r.state.condenser === "decanter" ? "; in the decanter they are separated: its liquid and x are the reflux's, the other liquid is the distillate" : ""}.` : ""}${r.state.boundary?.length ? ` The column's own method: ${r.state.boundary.map(q => `${q.stream} ${q.dT_K >= 0 ? "+" : ""}${q.dT_K.toFixed(2)} K`).join(", ")} across the boundary.` : ""}${flood ? " Flooding: the vapour's velocity over Fair's flooding velocity on each tray (the condenser and the reboiler are not trays)." : ""}`));
  }
  const row = (label, f) => h("tr", {}, h("th", { scope: "row" }, label), ...p.map(s => h("td", { class: "fug-num" }, f(s))));
  return h("div", { class: "fs-tables", "data-fk": "fs-column-table" }, h("h3", {}, `${blockName(b)}: the column`),
    h("table", { class: "fug-table" }, h("thead", {}, h("tr", {}, h("th", {}, ""), ...p.map(s => h("th", { scope: "col" }, `${s.name[0].toUpperCase()}${s.name.slice(1)} (stage ${s.stage})`)))),
      h("tbody", {},
        row("Temperature", s => fmtTemp(s.T_K, u, 2)),
        row("Liquid leaving, kmol/h", s => fmtShort(s.L_kmol_h, 5)),
        row("Vapour leaving, kmol/h", s => fmtShort(s.V_kmol_h, 5)),
        row("Duty", s => kWText(s.duty_kW, u, 5)),
        row("Relative volatility of the keys", s => fmtShort(s.alpha_keys, 4)),
        ...fs.components.map(c => row(`x, ${nameOf(c)}`, s => (s.x ? fmtShort(s.x[c], 4) : "–"))))),
    h("p", { class: "fa-in-hint" }, "Shortcut: the liquid and vapour flows by constant molar overflow; the feed stage's composition is not calculated (the rigorous column, milestone M2a, gives every stage)."));
}

function streamTable({ fs, res, u, state, f, set }) {
  const salty = Object.values(res.streams).some(s => solutionOf(s) || pHOf(s) != null), { ids, rows } = streamRows(fs, res, u, state, salty && f.showIons);
  const fmt = v => (v == null || Number.isNaN(v) ? "–" : typeof v === "string" ? v : fmtShort(v, 5));
  const qs = Object.values(res.energy);
  return h("div", { class: "fs-tables" },
    h("h3", {}, "Streams"),
    salty ? h("div", { class: "fa-in-actions" }, h("button", { type: "button", class: "fa-mini", "data-fk": "fs-show-ions", "aria-pressed": String(!!f.showIons), on: { click: () => { f.showIons = !f.showIons; set({}); } } }, icon("flask", 14), f.showIons ? "Hide the ions" : "Show the ions")) : null,
    h("div", { class: "fug-scroll" }, h("table", { class: "fa-table fa-stream" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Stream"), h("th", { scope: "col" }, "Unit"), ...ids.map(id => h("th", { scope: "col", class: "fug-num" }, streamName(fs.streams.find(s => s.id === id)))))),
      h("tbody", {}, ...rows.map(([label, unit, vals]) => h("tr", {}, h("th", { scope: "row" }, label), h("td", {}, unit), ...vals.map(v => h("td", { class: "fug-num" }, fmt(v)))))))),
    ...reactorRows(fs, res),
    qs.length ? h("h3", {}, "Energy streams") : null,
    qs.length ? h("table", { class: "fa-table" }, h("thead", {}, h("tr", {}, h("th", {}, "Stream"), h("th", {}, "Block"), h("th", {}, "Kind"), h("th", { class: "fug-num" }, u.duty ?? "kW"))),
      h("tbody", {}, ...qs.map(q => h("tr", {}, h("th", { scope: "row" }, q.id), h("td", {}, q.from ? `${q.from} → ${q.to}` : q.block),
        h("td", {}, q.kind === "work" ? "work" : q.internal ? "heat between blocks" : q.from === null ? "energy feed" : fs.blocks.find(b => b.id === q.block)?.energy === false ? "heat (not drawn)" : isNet(fs, res, q) ? "heat, net: heating less cooling" : "heat"),
        h("td", { class: "fug-num" }, `${sign(q.duty_kW)}${fmtShort(dutyToDisplay(Math.abs(zeroed(q.duty_kW)), u), 5)}`))))) : null,
    h("p", { class: "fug-foot" }, "Duty: + heat into the block, − heat out; between two blocks, the heat the first gives up and the second takes. The power of a pump, compressor or expander is work (an expander's is negative: it gives power). Enthalpy reference: each component as an ideal gas at 298.15 K."));
}

/** Under the stream table: each reactor's conversions, extents and heat (proposal 0010, step 7). */
function reactorRows(fs, res) {
  const rx = fs.blocks.filter(b => REACTORS.includes(b.type) && res.blocks[b.id]?.reaction);
  if (!rx.length) return [];
  const byId = new Map((fs.reactions ?? []).map(r => [r.id, r]));
  const rows = rx.flatMap(b => {
    const r = res.blocks[b.id].reaction;
    const dH = (q, id) => q.heats[id].dH_water_J_mol ?? q.heats[id].dH_J_mol;   // with ions: in dilute water
    const name = id => byId.get(id)?.name || r.generated?.find(g => g.id === id)?.name || id;
    if (r.kinetic) return Object.entries(r.extents_kmol_h).map(([id, xi]) => [blockName(b), name(id), "kinetics", "–", xi, dH(r, id) / 1000, xi * dH(r, id) / 3600]);
    // an equilibrium reactor has no key: its "key" column says the approach, the conversion column stays empty
    if (r.equilibrium && r.generated) return Object.entries(r.extents_kmol_h).map(([id, xi]) => [blockName(b), name(id), "Gibbs", "–", xi, dH(r, id) / 1000, xi * dH(r, id) / 3600]);
    if (r.equilibrium) return Object.entries(r.extents_kmol_h).map(([id, xi]) => [blockName(b), byId.get(id)?.name || id, approachText(r.equilibrium.reactions[id].approach), "–", xi, dH(r, id) / 1000, xi * dH(r, id) / 3600]);
    if (r.extents_kmol_h) return Object.entries(r.extents_kmol_h).map(([id, xi]) => [blockName(b), byId.get(id)?.name || id, nameOf(r.conversions[id].key), r.conversions[id].conversion, xi, dH(r, id) / 1000, xi * dH(r, id) / 3600]);
    const [key, X] = Object.entries(r.keyConversion)[0];
    return [[blockName(b), "yields", nameOf(key), X, r.converted_kmol_h[key], r.heat.dH_J_mol / 1000, r.heat_kW]];
  });
  return [h("h3", {}, "Reactors"), h("table", { class: "fa-table" },
    h("thead", {}, h("tr", {}, ...["Reactor", "Reaction", "Key", "Conversion", "Extent, kmol/h", "ΔrH (298.15 K), kJ/mol", "Heat (298.15 K), kW"].map((t, k) => h("th", { class: k > 2 ? "fug-num" : null }, t)))),
    h("tbody", {}, ...rows.map(row => h("tr", {}, ...row.map((v, k) => (k === 0 ? h("th", { scope: "row" }, v) : h("td", { class: k > 2 ? "fug-num" : null }, typeof v === "number" ? fmtShort(v, 5) : v)))))))];
}

function csvTools(ctx, fs, res, u, f) {
  const { ids, rows } = streamRows(fs, res, u, ctx.state, f.showIons), sides = heatSides(fs, res);
  const q = v => (v == null || Number.isNaN(v) ? "" : typeof v === "string" ? (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v) : String(Number(v.toPrecision(10))));
  const lines = [["Stream", "Unit", ...ids.map(id => q(streamName(fs.streams.find(s => s.id === id))))].join(","), ...rows.map(([l, unit, vals]) => [q(l), q(unit), ...vals.map(q)].join(",")), "",
    "Energy stream,Block,From,To,Kind,kW", ...Object.values(res.energy).map(e => [e.id, e.block, e.from ?? "", e.to ?? "", e.kind === "work" ? "work" : e.internal ? "heat between blocks" : "heat", q(e.duty_kW)].join(",")), "",
    "Heating and cooling,Block,Heating kW,Cooling kW", ...sides.rows.map(r => [q(r.name), r.block, r.duty_kW > 0 ? q(r.duty_kW) : "", r.duty_kW < 0 ? q(-r.duty_kW) : ""].join(",")), ["Together", "", q(sides.heating_kW), q(sides.cooling_kW)].join(",")];
  const csv = lines.join("\r\n") + "\r\n";
  const status = h("div", { class: "fug-foot", "aria-live": "polite" }), box = h("div");
  const excel = concept => () => {
    try {
      const bytes = flowsheetXlsx(calculatedFlowsheet(ctx.state), res, { version: pkg.version, concept, userData: drawing });
      const name = `${(ctx.state.title || "flowsheet").replace(/[\\/:*?"<>|]+/g, "-")}${concept ? " - concept model" : ""}.xlsx`;
      const about = concept
        ? `Saved ${name}: every flow is a formula, the flash drums included (an approximation for concept design: constant activity coefficients at the drum's T and P; see its About sheet).`
        : `Saved ${name}: blue cells are inputs, black cells formulas, grey cells values from CHEPTA (see its About sheet).`;
      saveFile({ data: bytes, type: XLSX_TYPE, filename: name, say: t => { status.textContent = t; },
        saved: `${about} If nothing was downloaded, the page does not allow downloads.`, done: about });
    } catch (e) { status.textContent = `The Excel file could not be made: ${e.message}`; }
  };
  return [h("div", { class: "fa-in-actions" },
    h("button", { type: "button", class: "fa-mini", "data-fk": "fs-xlsx", title: "An Excel workbook with the balances as formulas; the flash drum outlets as values from CHEPTA", on: { click: excel(false) } }, icon("table", 15), "Download Excel"),
    h("button", { type: "button", class: "fa-mini", "data-fk": "fs-xlsx-concept",
      title: "An Excel workbook where the flash drums are formulas too (K = γ·Psat/P, Rachford-Rice), so the whole mass balance recalculates when you change feeds, splits, or a drum's T and P: an approximation for concept design",
      on: { click: excel(true) } }, icon("table", 15), "Excel concept model"),
    h("button", { type: "button", class: "fa-mini", "data-fk": "fs-csv", on: { click: () => ctx.saveText(csv, "chepta-flowsheet-streams.csv", "text/csv;charset=utf-8", status) } }, icon("download", 15), "Download CSV"),
    h("button", { type: "button", class: "fa-mini", "data-fk": "fs-csv-copy", on: { click: () => ctx.copyText(csv, status, box) } }, icon("copy", 15), "Copy CSV")), status, box];
}

/** A selected extraction under the drawing: the ternary diagram (three components) and the profile, stage by stage. */
function extractionPanel({ fs, b, r, res }) {
  const names = fs.components.map(nameOf);
  const inlet = port => { const st = fs.streams.find(x => x.to === `${b.id}.${port}`); return st ? res.streams?.[st.id]?.z ?? null : null; };
  return h("div", { class: "fs-tables", "data-fk": "fs-extraction-panel" }, h("h3", {}, `${blockName(b)}: the stages`),
    fs.components.length === 3 ? extractionTernary({ ids: fs.components, names, r, feed: inlet("feed"), solvent: inlet("solvent") })
      : h("p", { class: "fa-in-hint" }, `The ternary diagram needs three components (this flowsheet has ${fs.components.length}); the table has every stage.`),
    extractionTable({ ids: fs.components, names, r, title: `${blockName(b)}: the profile, stage by stage` }),
    h("p", { class: "fa-in-hint" }, "Stage 1 is where the feed enters and the extract leaves; the last stage is where the solvent enters and the raffinate leaves. x: the raffinate leaving each stage, y: the extract; K = y/x, the distribution coefficient."));
}
