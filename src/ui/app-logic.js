/**
 * Workbench (CHEPTA.app): the DOM-free part. Configuration, state changes (navigation
 * between workspaces, the inputs each view keeps, the supporting panels), which views can
 * run for a list of components, component search, and display formatting. The workspaces
 * and the checks of the inputs are in workspaces.js.
 *
 * No thermodynamics here: this file only reads the component list (listComponents), the
 * list of gases with a Henry's law constant (HENRY_GASES), the known-deviation list
 * (src/data/known-issues.json) and the parameter sets of the library (library.sets), and
 * converts units with the exact definitions in properties-logic.js (0 °C = 273.15 K,
 * 1 bar = 100 kPa).
 */
import { checkCostSection } from "../cost/section.js";
import { forgetGoneBlocks } from "../flowsheet/heat-settings.js";
import { normalizeFlowsheet } from "../flowsheet/document.js";
import { usedReactions } from "./flowsheet-logic.js";
import { methodParts } from "../units/own-method.js";
import { checkUserData } from "../thermo/user-data.js";
import { listComponents, findComponent, MODELS, EOS_MODELS } from "../thermo/system.js";
import { USER_PREFIX } from "../thermo/components.js";
import { library, selection } from "../thermo/library.js";
import { HENRY_GASES } from "../thermo/henry.js";
import { pure } from "../thermo/pure.js";
import knownIssues from "../data/known-issues.json" with { type: "json" };
import { WORKSPACES, UTILITIES, INPUTS, checkInputs, normalizeInputs, seedInputs, isEosModel } from "./workspaces.js";
import { tLabel, normalizeUnits, tToDisplay, tFromDisplay, pToDisplay, pFromDisplay, fmtShort } from "./properties-logic.js";
import { normalizeFlash, FLASH_DEFAULTS } from "./flash-logic.js";
import { checkBinaryPlot } from "./binary-logic.js";
import { normalizeHx, hxStreamSetup } from "./hx-logic.js";
import { normalizePipe } from "./pipe-logic.js";
import { normalizeSolution } from "./solution-logic.js";
import { solidUnitIds } from "./solubility-units.js";
import ENVELOPE_EXAMPLES from "../data/envelope-examples.json" with { type: "json" };

/**
 * Canvas views: the workspace each belongs to and its name. The phase-equilibrium diagrams
 * (`diagram: true`) all use the one model of the Model group: an activity-coefficient model
 * (NRTL, UNIQUAC, ideal, with a vapour model) or an equation of state (PR, SRK).
 */
export const VIEWS = {
  txy: { workspace: "equilibrium", diagram: true, label: "T-x-y diagram" },
  ternary: { workspace: "equilibrium", diagram: true, label: "Ternary map" },
  azeotropes: { workspace: "equilibrium", diagram: true, label: "Azeotropes" },
  pxy: { workspace: "equilibrium", diagram: true, label: "P-x-y diagram" },
  envelope: { workspace: "equilibrium", diagram: true, label: "Phase envelope" },
  flash: { workspace: "flash", label: "Flash" },
  hx: { workspace: "hx", label: "Heat exchanger" },
  pipe: { workspace: "pipe", label: "Pipe" },
  flowsheet: { workspace: "flowsheet", label: "Flowsheet" },
  reactor: { workspace: "reactor", label: "Reactor" },
  column: { workspace: "column", label: "Column" },
  henry: { workspace: "solubility", label: "Gas solubility" },
  solid: { workspace: "solubility", label: "Solid solubility" },
  sle: { workspace: "solubility", label: "Solid-liquid diagram" },
  properties: { workspace: "properties", label: "Property curves" },
  steam: { workspace: "steam", label: "Steam tables" },
  solution: { workspace: "solution", label: "pH and ions" },
  // proposal 0013, step 7: P-h, T-s and h-s charts of any fluid or mixture with an equation of state
  charts: { workspace: "steam", label: "Fluid chart" },
};

/** CHEPTA's repository: its issue forms (.github/ISSUE_TEMPLATE) and its Discussions forum. */
export const REPO_URL = "https://github.com/FaireDose/CHEPTA";

/**
 * The links of the Feedback panel. The bug form opens with its "What happened" field (id
 * "what" in .github/ISSUE_TEMPLATE/bug.yml) filled with the version and the setup on the canvas,
 * from a query parameter named by the field's id, so the report says what was calculated.
 * Everything goes to public GitHub pages, which need a free GitHub account.
 */
export function feedbackLinks({ version = "", setup = "", repo = REPO_URL } = {}) {
  const what = `CHEPTA ${version}${setup ? `. ${setup}` : ""}.\n\nWhat happened:\n\nWhat I expected:\n`;
  return [
    { id: "bug", label: "Report a bug", hint: "Something does not work, looks wrong, or stops with an error. The form opens with your setup filled in.",
      url: `${repo}/issues/new?template=bug.yml&what=${encodeURIComponent(what)}` },
    { id: "idea", label: "Suggest an improvement", hint: "A feature, a view, a unit operation or a model you need.",
      url: `${repo}/issues/new?template=model-or-feature.yml` },
    { id: "forum", label: "Ask or discuss in the forum", hint: "Questions, ideas still taking shape, how others use CHEPTA: GitHub Discussions.",
      url: `${repo}/discussions` },
    { id: "data", label: "Suggest data or a correction", hint: "Open measured data for a pair or a component, or a value that disagrees with an open source.",
      url: `${repo}/issues/new?template=ai-contribution.yml` },
  ];
}

// the views CHEPTA.app takes as `start` (ai/instructions/use-chepta.md)
const START_VIEWS = ["txy", "ternary", "azeotropes", "pxy", "envelope", "flash", "henry", "solid", "sle", "properties", "steam", "charts", "solution"];

/**
 * The AI assistants of the AI chat panel: where a new chat opens (`url`, with the message in the query parameter
 * `param` where the site fills it in) and how the assistant shows a live page. Whether a site fills the message in from
 * the link is not documented by most vendors (2026-10-20): claude.ai and ChatGPT are widely reported to take `?q=`;
 * HuggingChat (open-weight models, Hugging Face's open-source chat-ui) takes `?prompt=` in its source code
 * (src/lib/utils/linkParams.ts: the box is filled and the person presses send); Gemini takes no message from a link
 * without a browser extension; Ollama runs on the person's own computer with no web address. Every button also copies
 * the message.
 */
export const AI_CHATS = {
  claude: { label: "Claude", url: "https://claude.ai/new", param: "q", page: "Make an HTML artifact with exactly this code" },
  chatgpt: { label: "ChatGPT", url: "https://chatgpt.com/", param: "q", page: "Make an HTML page in a canvas with exactly this code and show its preview" },
  gemini: { label: "Gemini", url: "https://gemini.google.com/app", param: null, page: "Make an HTML page in Canvas with exactly this code and show its preview" },
  huggingchat: { label: "HuggingChat", url: "https://huggingface.co/chat/", param: "prompt", page: "Make an HTML artifact with exactly this code" },
  ollama: { label: "Ollama", url: null, param: null, page: null },
};

/** The workbench page (one line of HTML) opened on the current components, model, pressure and diagram. */
export function workbenchPage({ version = "", components = [], model = null, P_kPa = null, view = null } = {}) {
  const ids = components.filter(id => !String(id).startsWith("user:"));
  const cfg = { ...(START_VIEWS.includes(view) ? { start: view } : {}), components: ids,
    ...(ids.length && model ? { model } : {}), ...(ids.length && P_kPa ? { P_kPa: +P_kPa.toPrecision(6) } : {}) };
  return `<div id="app"></div><script src="https://cdn.jsdelivr.net/npm/chepta@${version}/dist/chepta.js"></script>` +
    `<script>CHEPTA.app("#app", ${JSON.stringify(cfg)})</script>`;
}

const INTRO = "Do not check or describe the page or the library: I see the page myself. Right after it, introduce " +
  "yourself in a few sentences: what we can do together with CHEPTA (phase diagrams, flashes, flowsheets, " +
  "pure-component properties, my own data), and ask me what I want to calculate. For every number you give me, read " +
  "https://fairedose.github.io/CHEPTA/use.md and follow it.";

/**
 * The message the AI chat panel puts into a new chat of an assistant (AI_CHATS): build the workbench as a live page,
 * with the same one-line page as ai/START_PROMPTS.md ("Load the workbench"), opened on the current components,
 * model, pressure and diagram, then a short introduction. For Ollama, whose chats show no live pages, the page is
 * saved as a file and opened in the browser, and the chat gets the introduction only. The person's own account (or
 * computer) does the work; nothing is sent from the workbench. Components of the person's own (user:...) are left
 * out: the new chat does not have this project's data.
 * @returns {{message:string, url:string|null, left:string[], page:string}}  `left`: the components of one's own left out
 */
export function aiChatMessage(assistant, opts = {}) {
  const a = AI_CHATS[assistant];
  if (!a) throw new Error(`Unknown assistant "${assistant}". Known: ${Object.keys(AI_CHATS).join(", ")}.`);
  const page = workbenchPage(opts);
  const left = (opts.components ?? []).filter(id => String(id).startsWith("user:"));
  const message = a.page
    ? `Load the CHEPTA workbench. ${a.page}, and do not download or inspect the library first:\n${page}\n\n${INTRO}`
    : "I have the CHEPTA workbench open in my browser (an open-source chemical process simulator: " +
      "https://fairedose.github.io/CHEPTA/). Introduce yourself in a few sentences: how you can help me with it " +
      "(choosing components and models, reading phase diagrams, setting up flowsheets, checking results), and ask " +
      "me what I want to do. You cannot run it yourself: tell me what to enter, and I tell you what it shows.";
  return { message, url: a.url ? (a.param ? `${a.url}?${a.param}=${encodeURIComponent(message)}` : a.url) : null, left, page };
}

/** Every model of the Model group: activity-coefficient models, then equations of state. */
export const ALL_MODELS = [...MODELS, ...EOS_MODELS];

/** The model as a short phrase: "NRTL with a PR vapour", "Peng–Robinson", "Ideal solution". */
export function modelLabel(state) {
  const m = state.model;
  if (isEosModel(m)) return state.mixing === "MHV1" ? `${m} + gE (MHV1)` : m === "PR" ? "Peng–Robinson" : "SRK";
  const liquid = m === "ideal" ? "Ideal solution" : m === "MOD-UNIFAC-2" ? "Mod. UNIFAC 2.0 (predicted)" : m === "WILSON" ? "Wilson" : m === "PITZER" ? "Pitzer" : m === "ENRTL" ? "Electrolyte NRTL" : m;
  return state.vapour && state.vapour !== "ideal" ? `${liquid} with a ${state.vapour} vapour` : liquid;
}

/**
 * The ribbon tabs of earlier versions, still accepted by update({ tab }): "vle" and "eos"
 * open the phase-equilibrium workspace with an activity model or an equation of state,
 * "properties" and "steam" their workspaces, "library" and "view" open the Library and the
 * Settings panels, "components" shows the Inputs panel.
 */
export const LEGACY_TABS = ["components", "vle", "eos", "properties", "steam", "library", "view"];

/** Ready-made component sets (the Examples menu of the Inputs panel); `model`: the one they need, when not an activity model. */
export const PRESETS = [
  { label: "Methanol, acetone, chloroform", components: ["methanol", "acetone", "chloroform"], view: "ternary" },
  { label: "Water, acetic acid, ethylene glycol", components: ["water", "acetic-acid", "ethylene-glycol"], view: "ternary" },
  { label: "Ethanol, water, ethyl acetate", components: ["ethanol", "water", "ethyl-acetate"], view: "ternary" },
  { label: "Ethanol, water", components: ["ethanol", "water"], view: "txy" },
  { label: "Benzene, toluene", components: ["benzene", "toluene"], view: "txy" },
  { label: "Methane, ethane", components: ["methane", "ethane"], view: "pxy", model: "PR" },
  { label: "Nitrogen, oxygen", components: ["nitrogen", "oxygen"], view: "envelope", model: "PR" },
  // phase envelopes (proposal 0013, step 7): a classic retrograde binary, and natural gases with measured dew points
  // (src/data/envelope-examples.json, from validation/data/envelope/); z: the feed, model: the method they need
  { label: "Methane 0.7, n-butane 0.3", components: ["methane", "n-butane"], z: [0.7, 0.3], view: "envelope", model: "PR" },
  ...ENVELOPE_EXAMPLES.examples.map(ex => ({ label: ex.label, components: ex.components, z: ex.z, view: "envelope", model: "PR" })),
];

// 24: a natural gas on the phase envelope (each view takes what it needs: two for T-x-y, six for the flash)
export const MAX_COMPONENTS = 24;
const START_ALIASES = { drum: "flash", exchanger: "hx", "heat-exchanger": "hx", eos: "eos", "pt": "envelope", "p-x-y": "pxy", "t-x-y": "txy", vle: "ternary", gases: "henry", solubility: "henry", explorer: "properties", library: "sources",
  solids: "solid", eutectic: "sle", "solid-liquid": "sle" };

const normModel = m => (String(m ?? "NRTL").toUpperCase() === "IDEAL" ? "ideal" : String(m ?? "NRTL").toUpperCase());
const normEos = m => String(m ?? "PR").toUpperCase();

/** Component ids from names, aliases, formulas or CAS numbers; duplicates dropped; at most MAX_COMPONENTS.
 *  ud: the user's own data, checked (proposal 0012), here and below: their components are known too. */
export function normalizeComponents(list, ud = null) {
  const ids = [];
  for (const c of list ?? []) {
    const id = findComponent(c, ud);
    if (!ids.includes(id)) ids.push(id);
  }
  return ids.slice(0, MAX_COMPONENTS);
}

/** The component records (from listComponents) by id. */
export function componentMap(ud = null) {
  return new Map(listComponents({ userData: ud }).map(c => [c.id, c]));
}

/** Components usable with activity-coefficient models (liquids with a vapour-pressure record; UNIQUAC also needs r and q). */
export function liquids(ids, ud = null) {
  const m = componentMap(ud);
  return ids.filter(id => m.get(id)?.activity);
}

/** Selected gases that have a Henry's law constant in water. */
export function henryGases(ids) {
  return ids.filter(id => HENRY_GASES.includes(id));
}

/**
 * Can a view run with this list of components, and on which ones? Used to choose the first
 * view from the configuration (and from update({ components })).
 * @returns {{enabled:boolean, use:string[], reason?:string, note?:string}}
 *   `use`: the components the view will show; `reason`: why it cannot run;
 *   `note`: what the view does with the list (e.g. "first two of three liquids").
 */
export function viewAvailability(view, ids, model = "NRTL", ud = null) {
  // with an equation of state every component can be in a diagram
  const liq = isEosModel(model) ? ids.slice() : liquids(ids, ud);
  const word = n => ["no", "one", "two", "three", "four", "five", "six"][n] ?? String(n);
  switch (view) {
    case "txy":
      if (liq.length < 2) return { enabled: false, use: [], reason: `A T-x-y diagram needs two liquids; ${word(liq.length)} selected.` };
      return { enabled: true, use: liq.slice(0, 2), note: liq.length > 2 ? `First two of ${word(liq.length)} liquids.` : undefined };
    case "ternary":
      if (liq.length < 3) return { enabled: false, use: [], reason: `A ternary map needs three liquids; ${word(liq.length)} selected.` };
      return { enabled: true, use: liq.slice(0, 3), note: liq.length > 3 ? `First three of ${word(liq.length)} liquids.` : undefined };
    case "azeotropes":
      if (liq.length < 2) return { enabled: false, use: [], reason: `An azeotrope search needs at least two liquids; ${word(liq.length)} selected.` };
      return { enabled: true, use: liq.slice(0, 4), note: liq.length > 4 ? `First four of ${word(liq.length)} liquids.` : undefined };
    case "pxy":
      if (liq.length < 2) return { enabled: false, use: [], reason: `A P-x-y diagram needs two ${isEosModel(model) ? "components" : "liquids"}; ${word(liq.length)} selected.` };
      return { enabled: true, use: liq.slice(0, 2), note: liq.length > 2 ? `First two of ${word(liq.length)}.` : undefined };
    case "envelope": {
      const min = isEosModel(model) ? 1 : 2;
      if (liq.length < min) return { enabled: false, use: [], reason: min === 1 ? "Select at least one component." : `With an activity model the phase envelope needs two liquids; ${word(liq.length)} selected.` };
      return { enabled: true, use: liq.slice(0, 24) };
    }
    case "flash": case "hx": case "pipe": {
      // one component is a pure substance heated, cooled or boiled, with any model
      if (liq.length < 1) return { enabled: false, use: [], reason: `A ${view === "hx" ? "heat exchanger" : view === "pipe" ? "pipe" : "flash"} needs a component; ${word(liq.length)} selected.` };
      return { enabled: true, use: liq.slice(0, 6) };
    }
    case "henry": {
      const g = henryGases(ids);
      return { enabled: true, use: g.length ? g : HENRY_GASES.slice(), note: g.length ? undefined : "No gas selected: all gases with a Henry's law constant are shown." };
    }
    case "solid": case "sle":
      // their own inputs (a solid and a solvent; two components with melting data), seeded with examples
      return { enabled: true, use: [] };
    case "properties":
      return { enabled: true, use: ids.length ? [ids[0]] : ["water"] };
    case "steam":
      return { enabled: true, use: ["water"] };
    case "solution":
      return { enabled: true, use: [] };
    case "charts":
      if (!ids.length) return { enabled: false, use: [], reason: "Select a component or a mixture." };
      return { enabled: true, use: ids.slice(0, 6) };
    default:
      throw new Error(`Unknown view "${view}". Known: ${Object.keys(VIEWS).join(", ")}.`);
  }
}

/** A view name of this or an earlier version ("eos", "gases", "explorer", …) as a view id; "sources" for the library names. */
function aliasOf(wanted) {
  const w = String(wanted ?? "");
  return START_ALIASES[w.toLowerCase()] ?? w;
}

/**
 * The first view that can run with a list of components and the model, preferring `wanted`
 * (resolves "eos" to P-x-y or the envelope). Without a wanted view: the ternary map for three
 * liquids, the T-x-y diagram for two, else P-x-y for two components and the phase envelope
 * for one or more than two (with an equation of state). Without components: the wanted view
 * with empty inputs, or the T-x-y diagram (the workbench opens empty and asks for them).
 */
export function resolveView(wanted, ids, model = "NRTL", ud = null) {
  let v = aliasOf(wanted);
  if (v === "eos") v = ids.length === 2 ? "pxy" : "envelope";
  // the flowsheet has its own components and method (state.flowsheet): a start link to it opens it as it is
  if (v === "flowsheet" || v === "reactor" || v === "column" || v === "solution") return v;
  if (!ids.length) return VIEWS[v] ? v : "txy";
  if (VIEWS[v] && viewAvailability(v, ids, model, ud).enabled) return v;
  const liq = liquids(ids, ud).length;
  if ((v === "pxy" || v === "envelope") && viewAvailability("envelope", ids, model, ud).enabled) return "envelope";
  if (liq >= 3) return "ternary";
  if (liq === 2) return "txy";
  if (ids.length === 2 && viewAvailability("pxy", ids, model, ud).enabled) return "pxy";
  if (ids.length && viewAvailability("envelope", ids, model, ud).enabled) return "envelope";
  return ids.length ? "envelope" : "properties";
}

const DEFAULTS = {
  components: ["methanol", "acetone", "chloroform"],
  model: "NRTL", eos: "PR", vapour: "ideal", P_kPa: 101.325, basis: "mole",
  background: true, residueCurves: true, isotherms: true, grid: 40,
  property: "density", henryP_kPa: 101.325, henryT_K: 298.15, sleT_K: 298.15, solidUnit: "mole", steamP_kPa: [10, 100, 1000, 10000],
};

/**
 * The settings of the Charts workspace (proposal 0013, step 7): the chart ("TS" temperature-entropy, "PH" pressure-
 * enthalpy, "HS" enthalpy-entropy), the isobars (kPa) and isotherms (K) of a fluid's chart, and a compression drawn on it
 * (null, or { T_K, P_kPa, P_out_kPa, efficiency }). The water chart takes its isobars from steamP_kPa.
 */
export const CHART_DEFAULTS = { kind: "TS", P_kPa: [100, 1000, 3000, 6000], T_K: [250, 300, 350, 400], compression: null, points: [], waterPoints: [] };
// the keys of a state point (charts-view.js POINT_SPECS): K, kPa, kJ/kg, kJ/(kg K), mol/mol
const POINT_KEYS = ["T_K", "P_kPa", "h_kJ_kg", "s_kJ_kgK", "VF"];
const CHART_KINDS = ["TS", "PH", "HS"];

/** The chart settings, checked: a patch merged into `base`. */
export function normalizeChart(patch = {}, base = CHART_DEFAULTS) {
  const out = { ...base, ...(patch ?? {}) };
  if (!CHART_KINDS.includes(out.kind)) throw new Error(`chart.kind must be one of ${CHART_KINDS.join(", ")} (got ${JSON.stringify(out.kind)}).`);
  out.P_kPa = cleanList(out.P_kPa);
  out.T_K = cleanList(out.T_K);
  // the state points of the fluid chart and of the water chart: specifications, recalculated when drawn (at most 12)
  for (const key of ["points", "waterPoints"]) {
    const list = out[key] ?? [];
    if (!Array.isArray(list)) throw new Error(`chart.${key} must be a list of points such as { "P_kPa": 1000, "s_kJ_kgK": 1.5 }.`);
    if (list.length > 12) throw new Error(`chart.${key}: at most 12 points (got ${list.length}).`);
    out[key] = list.map((p, k) => {
      const keys = Object.keys(p ?? {}).filter(x => p[x] != null);
      if (keys.length !== 2 || keys.some(x => !POINT_KEYS.includes(x))) throw new Error(`chart.${key}[${k}]: give two of ${POINT_KEYS.join(", ")} (got ${JSON.stringify(p)}).`);
      return Object.fromEntries(keys.map(x => { const v = Number(p[x]); if (!Number.isFinite(v)) throw new Error(`chart.${key}[${k}].${x} must be a number.`); return [x, v]; }));
    });
  }
  if (out.compression != null) {
    const c = { ...(base.compression ?? {}), ...out.compression };
    for (const k of ["T_K", "P_kPa", "P_out_kPa"]) c[k] = positive(c[k], `chart.compression.${k}`);
    c.efficiency = c.efficiency == null ? 0.75 : positive(c.efficiency, "chart.compression.efficiency");
    if (c.efficiency > 1) throw new Error(`chart.compression.efficiency is a fraction, at most 1 (got ${c.efficiency}).`);
    out.compression = c;
  }
  return out;
}

/**
 * Normalize the configuration of CHEPTA.app into the initial state. Unknown models,
 * units and components throw (a typo is never silently ignored).
 *
 * The model: `model` is one of ALL_MODELS and is used by every phase-equilibrium diagram;
 * `eos` remembers the last equation of state (the `eos` key and `tab: "eos"` select it).
 * Without `model`, an equation of state is chosen when the configuration asks for one
 * (`eos`, or start "eos", "pxy" or "envelope") or when the components need one (gases).
 *
 * The state holds, besides the settings:
 *  - `workspace` (WORKSPACES) and `view`, the view on the canvas; `diagram`, the view the
 *    phase-equilibrium workspace remembers;
 *  - `inputs`: the inputs of every view, kept separately ({ txy: [id, id], ternary: [id, id, id],
 *    azeotropes: [...], pxy: [id, id], envelope: [...], henry: { gas, solvent }, properties: [id] });
 *  - `utility`: the open supporting panel (null, "library", "sources" or "settings");
 *  - `flash`: the settings of the Flash workspace (flash-logic.js FLASH_DEFAULTS: spec, T_K,
 *    P_kPa, VF, Q_J_mol, feedT_K, feedP_kPa, duty, z);
 *  - `components`: the components the current view uses (read-only summary), and
 *    `propComponent`, the component of the Properties workspace (read-only).
 */
export function initialState(cfg = {}) {
  const ud = overlayOf(cfg.userData);
  const components = normalizeComponents(cfg.components ?? DEFAULTS.components, ud);
  let start = aliasOf(cfg.start ?? "");
  const explicit = cfg.model != null;
  let model = checkModel(normModel(cfg.model ?? DEFAULTS.model));
  const eos = checkEos(normEos(isEosModel(model) ? model : cfg.eos ?? DEFAULTS.eos));
  if (!explicit) {
    const asked = cfg.eos != null || ["eos", "pxy", "envelope"].includes(start);
    const liquidView = resolveView(start === "sources" ? "" : start, components, model, ud);
    const needsEos = components.length > 0 && VIEWS[liquidView].diagram && !viewAvailability(liquidView, components, model, ud).enabled;
    if (asked || needsEos) model = eos;
  }
  const state = {
    workspace: null,
    view: null,
    diagram: null,
    utility: null,
    inputs: seedInputs(components, { propComponent: cfg.propComponent, gas: cfg.gas, solvent: cfg.solvent, model, ud }),
    components: [],
    model,
    eos,
    // the mixing rule of an equation of state (proposal 0018): null (classical, k_ij) or "MHV1" (PR / SRK + gE (MHV1))
    mixing: checkMixing(cfg.mixing),
    vapour: checkVapour(cfg.vapour ?? DEFAULTS.vapour),
    P_kPa: positive(cfg.P_kPa ?? DEFAULTS.P_kPa, "P_kPa"),
    T_K: cfg.T_K == null ? null : positive(cfg.T_K, "T_K"),
    units: normalizeUnits(cfg.units ?? {}, { T: "C", P: "kPa", basis: "mass", viscosity: "mPa s" }),
    basis: cfg.basis === "mass" ? "mass" : "mole",
    background: cfg.background !== false,
    // the binary diagrams (T-x-y, P-x-y): the plot shown ("phase", "xy", "gamma", "alpha") and the measured points
    binaryPlot: checkBinaryPlot(cfg.binaryPlot), measured: cfg.measured !== false,
    panels: { left: cfg.panels?.left !== false, right: cfg.panels?.right !== false },
    ribbon: cfg.ribbon !== false,
    residueCurves: cfg.residueCurves !== false,
    isotherms: cfg.isotherms !== false,
    grid: [24, 40, 60].includes(cfg.grid) ? cfg.grid : DEFAULTS.grid,
    property: cfg.property ?? DEFAULTS.property,
    propComponent: null,
    z: { pxy: null, envelope: null, charts: null },
    henryP_kPa: positive(cfg.henryP_kPa ?? DEFAULTS.henryP_kPa, "henryP_kPa"),
    henryT_K: positive(cfg.henryT_K ?? DEFAULTS.henryT_K, "henryT_K"),
    sleT_K: positive(cfg.sleT_K ?? DEFAULTS.sleT_K, "sleT_K"),
    solidUnit: checkSolidUnit(cfg.solidUnit ?? DEFAULTS.solidUnit),
    compareGases: !!cfg.compareGases,
    steamP_kPa: cleanList(cfg.steamP_kPa ?? DEFAULTS.steamP_kPa),
    chart: normalizeChart(cfg.chart ?? {}),
    flash: normalizeFlash(cfg.flash ?? {}, FLASH_DEFAULTS),
    // the Heat exchanger workspace (proposal 0013): null until a setting is changed (hx-logic.js HX_DEFAULTS)
    hx: cfg.hx == null ? null : normalizeHx(cfg.hx),
    // the Pipe workspace (proposal 0020): null until a setting is changed (pipe-logic.js PIPE_DEFAULTS)
    pipe: cfg.pipe == null ? null : normalizePipe(cfg.pipe),
    // the workspace "pH and ions" (proposal 0035, step E10): null until something is typed (solution-logic.js)
    solution: cfg.solution == null ? null : normalizeSolution(cfg.solution),
    title: cfg.title,
    sets: normalizeSets(cfg.sets, {}, ud),
    // the user's own data (proposal 0012), as entered (it is saved as written); userOverlay() gives it checked
    userData: normalizeUserData(cfg.userData),
    flowsheet: normalizeFlowsheet(cfg.flowsheet, ud),
    // the Reactor workspace of the Unit models: a flowsheet of its own (reactor-workspace.js)
    reactor: normalizeFlowsheet(cfg.reactor, ud),
    // the Column workspace of the Unit models: a flowsheet of its own too (column-workspace.js)
    column: normalizeFlowsheet(cfg.column, ud),
    // reactions saved "global" (the maintainer, 2026-10-28): one list for the Flowsheet and the Reactor workspace
    sharedReactions: sharedList(cfg.sharedReactions),
    prefer: normalizePrefer(cfg.prefer),
  };
  if (start === "sources") { state.utility = "sources"; start = ""; }
  const view = resolveView(start, components, model, ud);
  const firstDiagram = resolveView("", components, model, ud);
  state.workspace = VIEWS[view].workspace;
  state.diagram = VIEWS[view].workspace === "equilibrium" ? view : VIEWS[firstDiagram].workspace === "equilibrium" ? firstDiagram : "ternary";
  if (cfg.z != null && view in state.z) state.z[view] = normalizeComposition(cfg.z, checkInputs(view, state.inputs[view], model, ud).use.length);
  return derive(state, view);
}

// ---- the user's own data (proposal 0012)

const overlays = new WeakMap();   // as entered -> checked (checkUserData), computed once per object
/** The checked overlay of user data as entered (null when there is none); throws, naming the problem, when wrong. */
function overlayOf(raw) {
  if (raw == null) return null;
  if (!overlays.has(raw)) overlays.set(raw, checkUserData(raw));
  return overlays.get(raw);
}
/** User data as entered, checked, with empty parts dropped; null when nothing is left. */
export function normalizeUserData(raw) {
  if (raw == null) return null;
  checkUserData(raw);
  const out = {};
  for (const k of ["properties", "components", "pairs", "groups", "ion_pairs"]) {
    if (raw[k] && Object.keys(raw[k]).length) out[k] = JSON.parse(JSON.stringify(raw[k]));
  }
  return Object.keys(out).length ? out : null;
}
/** The workbench's user data, checked: what system(), pure() and listComponents() take as userData. */
export const userOverlay = state => overlayOf(state.userData);

/** The two streams of a process exchanger (two-stream mode): each one's components, method and vapour; until chosen,
 *  the workspace's. */
export function hxSetups(state) {
  const base = { ids: state.inputs.hx ?? [], model: state.model, vapour: state.vapour ?? "ideal", mixing: state.mixing ?? null };
  return { hot: hxStreamSetup(state.hx, "hot", base), cold: hxStreamSetup(state.hx, "cold", base) };
}

/** checkInputs of a view with the state's inputs and model; for a process exchanger (two streams that never mix),
 *  both streams', each with its own method, and the problems named by stream. */
export function viewCheck(state, view = state.view) {
  const ud = userOverlay(state);
  if (view === "hx" && state.hx?.mode === "two") {
    const s = hxSetups(state), problems = [];
    for (const [k, name] of [["hot", "Hot stream"], ["cold", "Cold stream"]]) {
      const c = checkInputs("hx", s[k].ids, s[k].model, ud);
      problems.push(...c.problems.map(p => ({ slot: null, stream: k, message: `${name}: ${p.message.replace(/in the Model group/g, "in its Method")}` })));
    }
    const ok = !problems.length;
    return { ok, use: ok ? [...new Set([...s.hot.ids, ...s.cold.ids])] : [], problems };
  }
  return checkInputs(view, state.inputs[view], state.model, ud);
}

/** Fill in the read-only summary fields: view, components (in use) and propComponent. */
function derive(state, view) {
  state.view = view ?? (state.workspace === "equilibrium" ? state.diagram : WORKSPACES.find(w => w.id === state.workspace).view);
  state.components = viewCheck(state).use;
  state.propComponent = state.inputs.properties[0] ?? null;
  return state;
}

function checkModel(m) {
  if (!ALL_MODELS.includes(m)) throw new Error(`Unknown model "${m}". Use an activity model (${MODELS.join(", ")}) or an equation of state (${EOS_MODELS.join(", ")}).`);
  return m;
}
/** The mixing rule of an equation of state: null (the classical rule with k_ij) or "MHV1". */
function checkMixing(m) {
  if (m == null || m === "" || String(m).toLowerCase() === "classical") return null;
  if (String(m).toUpperCase() !== "MHV1") throw new Error(`Unknown mixing rule "${m}". Use "MHV1" (PR or SRK + gE (MHV1)), or null for the classical rule with k_ij.`);
  return "MHV1";
}
/** Vapour model of the activity-coefficient views: "ideal", "PR" or "SRK". */
function checkVapour(v) {
  const m = String(v).toUpperCase() === "IDEAL" ? "ideal" : String(v).toUpperCase();
  if (m !== "ideal" && !EOS_MODELS.includes(m)) throw new Error(`Unknown vapour model "${v}". Use "ideal" or one of: ${EOS_MODELS.join(", ")}.`);
  return m;
}
function checkEos(m) {
  if (!EOS_MODELS.includes(m)) throw new Error(`Unknown equation of state "${m}". Use one of: ${EOS_MODELS.join(", ")}.`);
  return m;
}
function checkSolidUnit(u) {
  if (!solidUnitIds.includes(u)) throw new Error(`Unknown solubility unit "${u}". Known: ${solidUnitIds.join(", ")}.`);
  return u;
}

function positive(v, name) {
  const x = Number(v);
  if (!(x > 0) || !Number.isFinite(x)) throw new RangeError(`${name} must be a positive number (got ${v}).`);
  return x;
}
function cleanList(list) {
  const out = [...new Set((Array.isArray(list) ? list : [list]).map(Number))].filter(v => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (!out.length) throw new Error("Give at least one positive pressure in kPa.");
  return out.slice(0, 6);
}

/**
 * Apply a change to the state and return the new state (the input is not modified).
 *
 * Accepts the configuration keys of CHEPTA.app and:
 *  - navigation: `workspace` (a WORKSPACES id: opens it on the view it remembers), `view`
 *    (a view id, which also selects its workspace; `start` is the same), `tab` (the ribbon
 *    tabs of earlier versions, LEGACY_TABS);
 *  - `utility`: open ("library", "sources", "settings") or close (null) a supporting panel.
 *    Any change of workspace or view closes it, unless the same patch opens one;
 *  - `inputs`: inputs of one or more views, e.g. { ternary: ["water", "ethanol", "methanol"] },
 *    { properties: ["ethanol"] }, { henry: { gas: "oxygen", solvent: "water" } }; kept as
 *    given (checkInputs explains a duplicate or an unusable component);
 *  - `gas`, `solvent` (Gas solubility), `propComponent` (Properties): shortcuts for `inputs`;
 *  - `components`: one list for every view, as in the configuration (seeds the inputs of all
 *    views, and moves the phase-equilibrium workspace to a diagram that can run with them);
 *  - `model`: the model of every diagram (ALL_MODELS); `eos`: selects that equation of state
 *    as the model (the key of earlier versions, when the equation of state had its own diagrams);
 *  - `binaryPlot`: what the T-x-y and the P-x-y views draw: "phase" (the diagram itself), "xy", "gamma" (activity
 *    coefficients) or "alpha" (relative volatility); `measured`: draw the measured points of the pair (default true);
 *  - `z`: feed composition of the P-x-y or phase-envelope view on the canvas;
 *  - `flash`: settings of the Flash workspace, merged ({ spec: "TP", T_K: 350 }); a new list
 *    of flash components resets its feed composition to equimolar.
 */
export function applyPatch(state, patch = {}) {
  const next = {
    ...state, panels: { ...state.panels }, units: { ...state.units }, sets: { ...state.sets }, z: { ...state.z },
    inputs: { ...state.inputs },
  };
  let view = state.view;
  let navigated = false;

  // the user's own data first: the components below may be theirs
  if ("userData" in patch) {
    next.userData = normalizeUserData(patch.userData);
    const known = new Set(listComponents({ userData: overlayOf(next.userData), electrolytes: true }).map(c => c.id));
    const gone = id => id != null && !known.has(id);
    // a component the flowsheet uses cannot be taken away (its document would no longer read)
    const used = (("flowsheet" in patch ? patch.flowsheet : next.flowsheet)?.components ?? []).map(String).filter(gone);
    if (used.length) throw new Error(`The flowsheet uses ${used.join(", ")}; take ${used.length > 1 ? "them" : "it"} out of the flowsheet before removing ${used.length > 1 ? "them" : "it"} from your data.`);
    // a removed component leaves the inputs of the views (an empty slot, or out of the list)
    for (const [v, value] of Object.entries(next.inputs)) {
      if (Array.isArray(value) && value.some(gone)) next.inputs[v] = INPUTS[v]?.kind === "slots" ? value.map(id => (gone(id) ? null : id)) : value.filter(id => !gone(id));
      else if (value && typeof value === "object" && !Array.isArray(value) && (gone(value.gas) || gone(value.solvent))) next.inputs[v] = { gas: gone(value.gas) ? null : value.gas, solvent: gone(value.solvent) ? null : value.solvent };
    }
    next.sets = Object.fromEntries(Object.entries(next.sets).filter(([k]) => !k.split("+").some(gone)));
  }
  const ud = overlayOf(next.userData);

  // the model first: the inputs are seeded and checked for it
  if (patch.model != null) {
    next.model = checkModel(normModel(patch.model));
    if (isEosModel(next.model)) next.eos = next.model;
  }
  if (patch.eos != null) { next.eos = checkEos(normEos(patch.eos)); next.model = next.eos; }

  // inputs
  if (patch.components != null) {
    const comps = normalizeComponents(patch.components, ud);
    const keepProp = comps.includes(state.inputs.properties[0]) ? state.inputs.properties[0] : null;
    next.inputs = seedInputs(comps, { propComponent: keepProp, gas: henryGases(comps)[0] ?? state.inputs.henry.gas, solvent: state.inputs.henry.solvent, model: next.model, ud });
    next.z = { pxy: null, envelope: null, charts: null };
    next.flash = { ...next.flash, z: null };
    if (patch.view == null && patch.start == null) {
      const d = resolveView(state.diagram, comps, next.model, ud);
      if (VIEWS[d].workspace === "equilibrium") next.diagram = d;
      if (state.workspace === "equilibrium") {
        if (VIEWS[d].workspace !== "equilibrium") next.workspace = VIEWS[d].workspace;
        view = d;
      }
    }
  }
  const ins = { ...(patch.inputs ?? {}) };
  if ("gas" in patch || "solvent" in patch) {
    ins.henry = { ...(ins.henry ?? {}), ...("gas" in patch ? { gas: patch.gas } : {}), ...("solvent" in patch ? { solvent: patch.solvent } : {}) };
  }
  if ("propComponent" in patch) ins.properties = [patch.propComponent ?? next.inputs.properties[0]];
  for (const [v, value] of Object.entries(ins)) {
    if (!(v in INPUTS) || v === "steam" || v === "solution") throw new Error(`inputs: unknown view "${v}". Views with inputs: ${Object.keys(INPUTS).filter(k => k !== "steam" && k !== "solution").join(", ")}.`);
    next.inputs[v] = normalizeInputs(v, v === "henry" ? { ...next.inputs.henry, ...value } : value, ud);
    if (v in next.z) next.z[v] = null;
    if (v === "flash") next.flash = { ...next.flash, z: null };
  }

  // settings
  if (patch.vapour != null) next.vapour = checkVapour(patch.vapour);
  if ("mixing" in patch) next.mixing = checkMixing(patch.mixing);
  if (patch.P_kPa != null) next.P_kPa = positive(patch.P_kPa, "P_kPa");
  if ("T_K" in patch) next.T_K = patch.T_K == null ? null : positive(patch.T_K, "T_K");
  if (patch.units != null) next.units = normalizeUnits(patch.units, state.units);
  if (patch.basis != null) next.basis = patch.basis === "mass" ? "mass" : "mole";
  for (const k of ["background", "residueCurves", "isotherms", "ribbon", "compareGases", "measured"]) if (k in patch) next[k] = !!patch[k];
  if (patch.binaryPlot != null) next.binaryPlot = checkBinaryPlot(patch.binaryPlot);
  if (patch.panels) Object.assign(next.panels, Object.fromEntries(Object.entries(patch.panels).map(([k, v]) => [k, !!v])));
  if (patch.grid != null && [24, 40, 60].includes(+patch.grid)) next.grid = +patch.grid;
  if (patch.property != null) next.property = String(patch.property);
  if (patch.henryP_kPa != null) next.henryP_kPa = positive(patch.henryP_kPa, "henryP_kPa");
  if (patch.henryT_K != null) next.henryT_K = positive(patch.henryT_K, "henryT_K");
  if (patch.sleT_K != null) next.sleT_K = positive(patch.sleT_K, "sleT_K");
  if (patch.solidUnit != null) next.solidUnit = checkSolidUnit(patch.solidUnit);
  if (patch.steamP_kPa != null) next.steamP_kPa = cleanList(patch.steamP_kPa);
  if (patch.chart != null) next.chart = normalizeChart(patch.chart, next.chart ?? CHART_DEFAULTS);
  if ("title" in patch) next.title = patch.title;
  if ("sets" in patch) next.sets = patch.sets === null ? {} : normalizeSets(patch.sets, next.sets, ud);
  if ("prefer" in patch) next.prefer = normalizePrefer(patch.prefer);
  if ("flowsheet" in patch) next.flowsheet = forgetGoneBlocks(state.flowsheet, normalizeFlowsheet(patch.flowsheet, ud));
  if ("reactor" in patch) next.reactor = normalizeFlowsheet(patch.reactor, ud);
  if ("column" in patch) next.column = normalizeFlowsheet(patch.column, ud);
  if ("sharedReactions" in patch) next.sharedReactions = sharedList(patch.sharedReactions);
  if (patch.flash != null) next.flash = normalizeFlash(patch.flash, next.flash);
  if ("hx" in patch) next.hx = patch.hx == null ? null : normalizeHx(patch.hx, next.hx ?? undefined);
  // the cost section of the project (src/cost/section.js), checked as a file's; null: none
  if ("cost" in patch) next.cost = checkCostSection(patch.cost);
  if ("solution" in patch) next.solution = patch.solution == null ? null : normalizeSolution(patch.solution, next.solution ?? undefined);
  if ("pipe" in patch) next.pipe = patch.pipe == null ? null : normalizePipe(patch.pipe, next.pipe ?? undefined);

  // navigation
  let utility = "utility" in patch ? patch.utility : undefined;
  const wanted = patch.view ?? patch.start;
  if (wanted != null) {
    let v = aliasOf(wanted);
    if (v === "sources") { if (utility === undefined) utility = "sources"; v = null; }
    if (v === "eos") {
      if (!isEosModel(next.model)) next.model = next.eos;
      v = checkInputs("pxy", next.inputs.pxy, next.model, ud).ok || !checkInputs("envelope", next.inputs.envelope, next.model, ud).ok ? "pxy" : "envelope";
    }
    if (v != null) {
      if (!VIEWS[v]) throw new Error(`Unknown view "${wanted}". Known: ${Object.keys(VIEWS).join(", ")}.`);
      view = v; navigated = true;
      next.workspace = VIEWS[v].workspace;
      if (next.workspace === "equilibrium") next.diagram = v;
    }
  }
  if (patch.workspace != null) {
    const ws = WORKSPACES.find(w => w.id === patch.workspace);
    if (!ws) throw new Error(`Unknown workspace "${patch.workspace}". Known: ${WORKSPACES.map(w => w.id).join(", ")}.`);
    next.workspace = ws.id; navigated = true;
    view = ws.id === "equilibrium" ? next.diagram : ws.view;
  }
  if (patch.tab != null) {
    if (!LEGACY_TABS.includes(patch.tab)) throw new Error(`Unknown tab "${patch.tab}". Known: ${LEGACY_TABS.join(", ")}.`);
    const t = patch.tab;
    if (t === "vle" || t === "eos") {
      // earlier versions: "vle" opened the activity-model diagrams, "eos" the equation-of-state ones
      if (t === "eos" && !isEosModel(next.model)) next.model = next.eos;
      if (t === "vle" && isEosModel(next.model)) next.model = DEFAULTS.model;
      next.workspace = "equilibrium"; view = next.diagram; navigated = true;
    } else if (t === "properties" || t === "steam") { next.workspace = t; view = t; navigated = true; }
    else if (t === "library") { if (utility === undefined) utility = "library"; }
    else if (t === "view") { if (utility === undefined) utility = "settings"; }
    else if (t === "components") next.panels.left = true;
  }
  if (utility !== undefined) {
    if (utility != null && !UTILITIES.some(u => u.id === utility)) throw new Error(`Unknown panel "${utility}". Known: ${UTILITIES.map(u => u.id).join(", ")}.`);
    next.utility = utility ?? null;
  } else if (navigated && (next.workspace !== state.workspace || view !== state.view)) {
    next.utility = null; // navigating dismisses temporary panels
  }
  if ("z" in patch) {
    if (view in next.z) next.z[view] = patch.z ? normalizeComposition(patch.z, checkInputs(view, next.inputs[view], next.model, ud).use.length || next.inputs[view].length) : null;
    else if (patch.z != null) throw new Error(`z is the feed of the P-x-y and phase-envelope views and of the fluid charts; the view is "${view}".`);
  }
  return derive(next, view);
}

/**
 * Temperature of the P-x-y diagram when none is set: 85 % of the lowest critical temperature
 * of the components, rounded to 5 °C, so that both components are below their critical point
 * and the diagram shows a full two-phase region; for a component without critical constants
 * (critical.js), the middle of its vapour-pressure record. 298.15 K without components.
 */
export function autoTemperature(ids, ud = null) {
  if (!ids.length) return 298.15;
  const top = id => {
    const p = pure(id, { userData: ud }), vp = p.record("vapourPressure");
    return Number.isFinite(p.Tc_K) ? 0.85 * p.Tc_K : vp ? 0.5 * (vp.Tmin_K + vp.Tmax_K) : 298.15;
  };
  const T = Math.min(...ids.map(top));
  return Math.round((T - 273.15) / 5) * 5 + 273.15;
}

/** The P-x-y temperature in use: the one set, or autoTemperature of the selection. */
export const pxyTemperature = state => state.T_K ?? autoTemperature(state.components.slice(0, 2), userOverlay(state));

/** Add or remove a component from the selection (at most MAX_COMPONENTS; the oldest stays first). */
export function toggleComponent(ids, id) {
  if (ids.includes(id)) return ids.filter(x => x !== id);
  if (ids.length >= MAX_COMPONENTS) return ids.slice();
  return [...ids, id];
}

/** Move the first component to the end (turns the ternary diagram). */
export const rotate = ids => (ids.length > 1 ? [...ids.slice(1), ids[0]] : ids.slice());

/** Search the component list by name, id, formula, CAS number (case-insensitive substring). */
export function filterComponents(list, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return list.slice();
  return list.filter(c => [c.name, c.id, c.formula, c.cas].some(v => String(v ?? "").toLowerCase().includes(q)));
}

/**
 * Components that match what a person typed, best first: a name, an alias, a formula, a CAS number or an id.
 * Case, spaces and hyphens do not matter ("7732185" finds 7732-18-5, "methyl ethyl" finds 2-butanone through its
 * alias). Order: an exact match, then names that start with the text, then a word in them that starts with it, then
 * names that contain it (at each level the component's own name before its aliases), then formulas and CAS numbers
 * that contain it; alphabetical within each.
 * An empty text gives the whole list in its order.
 * @param {{id:string,name:string,formula?:string,cas?:string,aliases?:string[]}[]} list
 * @param {string} query
 */
export function searchComponents(list, query) {
  const q = String(query ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) return list.slice();
  const tight = v => String(v ?? "").toLowerCase().replace(/[\s\-,()']/g, "");
  const qt = tight(q);
  const words = v => v.split(/[\s\-,()]+/);
  const score = c => {
    const name = c.name.toLowerCase();
    const other = [c.id.replace(/-/g, " "), ...(c.aliases ?? [])].map(v => String(v ?? "").toLowerCase());
    const codes = [c.formula, c.cas].map(v => String(v ?? "").toLowerCase());
    const all = [name, ...other, ...codes];
    if (all.some(v => v === q) || (qt && all.some(v => tight(v) === qt))) return name === q ? 0 : 0.5;
    // the component's own name ranks before its aliases at each level
    if (name.startsWith(q)) return 1;
    if (other.some(v => v.startsWith(q))) return 1.5;
    if (words(name).some(w => w.startsWith(q))) return 2;
    if (other.some(v => words(v).some(w => w.startsWith(q)))) return 2.5;
    if (name.includes(q) || (qt && tight(name).includes(qt))) return 3;
    if (other.some(v => v.includes(q) || (qt && tight(v).includes(qt)))) return 3.5;
    if (qt && codes.some(v => tight(v).includes(qt))) return 4;
    return -1;
  };
  return list.map(c => [score(c), c]).filter(([k]) => k >= 0)
    .sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).map(([, c]) => c);
}

/** Mole fractions for n components, normalized; null or a wrong length gives an equimolar mixture. */
export function normalizeComposition(z, n) {
  if (!Array.isArray(z) || z.length !== n) return Array.from({ length: n }, () => 1 / n);
  const v = z.map(Number);
  if (v.some(u => !(u >= 0))) throw new RangeError("Mole fractions must be non-negative numbers.");
  const s = v.reduce((a, b) => a + b, 0);
  if (!(s > 0)) throw new RangeError("Composition must have a positive sum.");
  return v.map(u => u / s);
}

/** Known deviations of the model for exactly these components (src/data/known-issues.json). */
export function knownIssuesFor(ids, model) {
  return knownIssues.issues.filter(k => (k.model === model || k.model === "any") && k.components.length === ids.length && k.components.every(c => ids.includes(c)));
}

/**
 * Count parameter sources by tier, from a system's info.pairs (and missing pairs).
 * @returns {{tier:string, count:number}[]}  in the order fitted, standard, databank, predicted, user, none
 */
export function tierCounts(pairs = [], missing = []) {
  const order = ["fitted", "standard", "databank", "predicted", "user", "none"];
  const counts = new Map();
  for (const p of pairs) counts.set(p.tier || "databank", (counts.get(p.tier || "databank") || 0) + 1);
  if (missing.length) counts.set("none", (counts.get("none") || 0) + missing.length - (pairs.some(p => p.tier === "none") ? pairs.filter(p => p.tier === "none").length : 0));
  return [...counts].filter(([, c]) => c > 0).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([tier, count]) => ({ tier, count }));
}

/** Short tier names for badges. */
export const TIER_SHORT = { fitted: "fitted", standard: "standard", databank: "databank", predicted: "predicted", supplier: "supplier", user: "user", none: "no data" };

/** One-line summary of tier counts, e.g. "2 fitted, 1 databank". */
export function tierSummary(counts, noun = "pair", plural = noun + "s") {
  if (!counts.length) return "";
  const total = counts.reduce((a, c) => a + c.count, 0);
  return `${total} ${total === 1 ? noun : plural}: ` + counts.map(c => `${c.count} ${TIER_SHORT[c.tier] ?? c.tier}`).join(", ");
}

/** Pressure (kPa) as text in the display unit, e.g. "1.01325 bar". */
/**
 * The top pressure of a mixture's phase envelope: with an equation of state 1.4 times the highest critical pressure
 * (it reaches the mixture critical region); with an activity model the lowest critical pressure, or for a component
 * without critical constants the vapour pressure where its record ends.
 */
export function envelopeTop(sys, comps) {
  const pTop = c => (Number.isFinite(c.Pc_kPa) ? c.Pc_kPa : c.psat(c.record("vapourPressure").Tmax_K));
  return sys.kind === "eos" ? 1.4 * Math.max(...comps.map(c => c.Pc_kPa)) : Math.min(...comps.map(pTop));
}

/** The readout's note under the phase envelope: one component, a mixture with an equation of state, or with an activity model up to `Pmax`. */
export function envelopeNote(sys, comps, Pmax, units) {
  if (comps.length === 1) return `Equation-of-state vapour pressure up to the critical point (open circle), ${fmtTemp(comps[0].Tc_K, units)}, ${fmtP(comps[0].Pc_kPa, units)}.`;
  if (sys.kind === "eos") return "Liquid left of the bubble curve, vapour right of the dew curve. Near the mixture critical point the solver stops; no curve is drawn there.";
  return `Liquid left of the bubble curve, vapour right of the dew curve. With an activity model the curves end at the lowest critical pressure, or where a vapour-pressure record ends (${fmtP(Pmax, units)}); an equation of state reaches the critical region.`;
}

export const fmtP = (P_kPa, units) => `${fmtShort(pToDisplay(P_kPa, units), 6)} ${units.P}`;
/** Temperature (K) as text in the display unit, e.g. "25 °C". */
export const fmtTemp = (T_K, units, digits = 2) => `${+tToDisplay(T_K, units).toFixed(digits)} ${tLabel(units)}`;
/** Parse a pressure typed in the display unit; returns kPa or null. */
export function parseP(text, units) {
  const v = Number(String(text).trim().replace(",", "."));
  return Number.isFinite(v) && v > 0 ? pFromDisplay(v, units) : null;
}
/** Parse a temperature typed in the display unit; returns K or null (must be above 0 K). */
export function parseT(text, units) {
  const raw = String(text).trim().replace(",", ".");
  if (raw === "") return null;
  const v = Number(raw);
  if (!Number.isFinite(v)) return null;
  const T = tFromDisplay(v, units);
  return T > 0 ? T : null;
}

/**
 * Linear interpolation of y at x on a polyline (points in drawing order). Returns the y of the
 * first segment that spans x, or null when x is outside every segment.
 */
export function interpolate(points, x) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
    if (x >= lo && x <= hi) {
      if (hi === lo) return Math.max(a.y, b.y);
      return a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------
// Parameter sets (the Library panel and the pair selectors): proposal 0003

/** The global rules of the Library panel: `prefer` as the engine takes it (null: default sets). */
export const RULES = [
  { id: "best", label: "Best available", prefer: null,
    hint: "Each pair's default set: fitted to open data where there is some, otherwise the databank." },
  { id: "fitted", label: "Fitted to data first", prefer: ["fitted", "databank"],
    hint: "Sets fitted to open experimental data first, then databank sets." },
  { id: "databank", label: "Databank only (ChemSep)", prefer: ["databank"],
    hint: "Databank sets where a pair has one; a pair without one keeps its default, with a note." },
];

/** The rule id of a `prefer` setting ("custom" when it is none of RULES). */
export function ruleOf(prefer) {
  const key = JSON.stringify(prefer ?? null);
  return RULES.find(r => JSON.stringify(r.prefer) === key)?.id ?? "custom";
}

/** Canonical key of a pair in `sets`: the two component ids, sorted, joined by "+". */
export const pairKeyOf = (a, b, ud = null) => [findComponent(a, ud), findComponent(b, ud)].sort().join("+");

/**
 * Normalize a `sets` setting ({ "pair": "set name" }, pair in any order and any component
 * name) and merge it into `prev`; an empty or null set name removes the choice for that pair.
 */
export function normalizeSets(sets, prev = {}, ud = null) {
  const out = { ...prev };
  if (sets == null) return out;
  if (typeof sets !== "object" || Array.isArray(sets)) throw new Error('sets must be an object such as { "acetone+chloroform": "chemsep" }.');
  for (const [key, name] of Object.entries(sets)) {
    const parts = String(key).split("+").map(s => s.trim()).filter(Boolean);
    if (parts.length !== 2) throw new Error(`sets: "${key}" is not a pair; write it as "component+component".`);
    const k = pairKeyOf(parts[0], parts[1], ud);
    if (name == null || name === "") delete out[k];
    else if (typeof name !== "string") throw new Error(`sets: the set for "${key}" must be a set name (a string).`);
    else out[k] = name;
  }
  return out;
}

/** Normalize a `prefer` setting: null (default sets), a rule id of RULES, or a list of tiers. */
export function normalizePrefer(prefer) {
  if (prefer == null || prefer === "best") return null;
  const rule = typeof prefer === "string" ? RULES.find(r => r.id === prefer) : null;
  if (rule) return rule.prefer ? rule.prefer.slice() : null;
  return selection({ prefer }).prefer;
}

/**
 * Settings for system() with `model`: the global rule, and the per-pair choices that exist
 * for this model (a choice made for NRTL is kept in the state but not passed to UNIQUAC
 * when that pair has no set of that name there).
 */
export function setsFor(state, model) {
  const sets = {};
  const ud = userOverlay(state);
  if (model !== "ideal") {
    for (const [key, name] of Object.entries(state.sets ?? {})) {
      const [a, b] = key.split("+");
      // a pair with a component of the user's own has no databank sets: the user's set is its default
      if (a.startsWith(USER_PREFIX) || b.startsWith(USER_PREFIX)) continue;
      if (library.sets(a, b, model).some(s => s.set === name)) sets[key] = name;
    }
  }
  // the user's own data goes with every system of the workbench (proposal 0012)
  const own = ud ? { userData: ud } : {};
  // activity-coefficient models also take the vapour model; equations of state describe both phases
  // the mixing rule of an equation of state (MHV1: its pairs come from the rule's own sets, not from the k_ij sets)
  return MODELS.includes(model) ? { sets, prefer: state.prefer ?? null, vapour: state.vapour ?? "ideal", ...own }
    : { sets, prefer: state.prefer ?? null, ...(state.mixing ? { mixing: state.mixing } : {}), ...own };
}

/**
 * The flowsheet as it is calculated in the workbench: with the parameter sets of the Library (its rule for every pair,
 * and the per-pair choices that exist for the flowsheet's model), as the diagrams and the flash use them (the
 * maintainer, 2026-10-17). Sets or a rule that the flowsheet document names itself (written from code) win.
 */
/** The global reaction list: reactions as written on a Reactions page (each needs its stoichiometry). */
function sharedList(list) {
  if (list == null) return [];
  if (!Array.isArray(list) || list.some(r => !r || typeof r !== "object" || typeof r.stoichiometry !== "object")) throw new Error("sharedReactions must be a list of reactions, each with its stoichiometry.");
  return JSON.parse(JSON.stringify(list));
}

export function calculatedFlowsheet(state) {
  // the reactions a reactor uses (flowsheet-logic.js): one still being written on the Reactions page stops nothing;
  // the settings of the Energy page change no result, so they start no new solution
  const { heatIntegration: heat, ...rest } = state.flowsheet ?? {}, fs = usedReactions(heat ? rest : state.flowsheet), t = fs?.thermo ?? {};
  if (!fs) return fs;
  const { sets, prefer } = setsFor(state, t.model ?? "NRTL");
  const all = { ...sets, ...(t.sets ?? {}) }, rule = t.prefer ?? prefer;
  // the Library's choice goes with a unit's own property method too (src/units/own-method.js); a column keeps what its method says
  const withSets = m => { const own = setsFor(state, m.model); const s = { ...own.sets, ...(m.sets ?? {}) }, p = m.prefer ?? own.prefer; return { ...m, ...(Object.keys(s).length ? { sets: s } : {}), ...(p ? { prefer: p } : {}) }; };
  const blocks = fs.blocks?.map(b => { const parts = ["column", "extraction"].includes(b.type) ? [] : methodParts(b.spec?.method).filter(q => q.method.model);
    return parts.length ? { ...b, spec: { ...b.spec, method: parts[0].side ? Object.fromEntries(parts.map(q => [q.side, withSets(q.method)])) : withSets(parts[0].method) } } : b; });
  if (!Object.keys(all).length && !rule && !blocks?.some((b, i) => JSON.stringify(b) !== JSON.stringify(fs.blocks[i]))) return fs;
  return { ...fs, ...(blocks ? { blocks } : {}), thermo: { ...t, ...(Object.keys(all).length ? { sets: all } : {}), ...(rule ? { prefer: rule } : {}) } };
}

/** The Library's choice in words, for the flowsheet's results: the rule, and how many pairs are set by hand. */
export function setsLabel(state) {
  const rule = ruleOf(state.prefer), hand = Object.keys(state.sets ?? {}).length;
  const name = rule === "best" ? "each pair's default" : rule === "custom" ? `tiers ${state.prefer.join(", ")}` : RULES.find(r => r.id === rule).label;
  return `${name}${hand ? `, ${hand} pair${hand === 1 ? "" : "s"} set by hand` : ""}`;
}

/**
 * The sets offered for a pair in the Inputs panel: the default first, then the others,
 * each with a short label and `current` for the one in use. Empty when the pair has only one set.
 * @param {object} info  an info.pairs entry of a system
 */
export function setChoices(info) {
  if (!info?.alternatives?.length) return [];
  const all = [{ set: info.set, tier: info.tier, default: info.default, current: true }, ...info.alternatives.map(a => ({ ...a, current: false }))];
  all.sort((a, b) => b.default - a.default); // default first, then the others in the library's order
  return all.map(s => ({ ...s, label: `${s.set}${s.default ? " (default)" : ""}` }));
}

/**
 * The notes under a pair of the Inputs panel's list (info.pairs[] of a system): its note, and with the MHV1 rule
 * (mhv1: true) the set's source with its fit and deviations, and its fit-quality warning (proposal 0018).
 */
export function pairRowNotes(p, mhv1 = false) {
  const out = [];
  if (p.note) out.push(p.note);
  // a pair estimated from Modified UNIFAC 2.0 at run time (decision 2026-11-13-05): its warning
  if (p.warning) out.push(p.warning);
  if (mhv1 && p.set === "mhv1-fitted") {
    out.push(p.source);
    if (p.quality_warning) out.push(`Fit quality: ${p.quality_warning}`);
  }
  return out;
}

/** Search the sources (from library.sources()) by any text field and by kind. */
export function filterSources(list, query, kind = "all") {
  const q = String(query ?? "").trim().toLowerCase();
  return list.filter(s => (kind === "all" || s.kind === kind) && (!q ||
    [s.id, s.title, s.authors, s.year, s.published, s.kind, s.doi, s.access, s.via, s.note, ...(s.usedBy ?? []).map(u => u.label)]
      .some(v => v != null && String(v).toLowerCase().includes(q))));
}

/** Do the sources' users involve any of these components (ids)? */
export function sourceUsedFor(source, ids, names) {
  return (source.usedBy ?? []).some(u => (u.component && ids.includes(u.component)) || (u.gas && ids.includes(u.gas))
    || (u.pair && u.pair.every(n => names.includes(n))));
}
