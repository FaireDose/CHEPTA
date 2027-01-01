/**
 * Workbench (CHEPTA.app): the task-based navigation, DOM-free. Which workspaces exist,
 * which views (diagrams) each holds, which inputs each view needs (one component, two,
 * three, a list, or a gas and a solvent), and the checks that explain an incomplete or
 * incompatible selection instead of changing it.
 *
 * No thermodynamics here: this file reads only the component list (listComponents), the
 * gases with a Henry's law constant (HENRY_GASES) and the gas-solvent pairs of the Henry's
 * law table (src/data/henry.json), so that a selector offers only what the engine has.
 */
import { listComponents, findComponent, EOS_MODELS, modelName } from "../thermo/system.js";
import { HENRY_GASES } from "../thermo/henry.js";
import henryData from "../data/henry.json" with { type: "json" };

/** The workspaces, one per calculation task, in the order of the navigation (see SECTIONS). */
export const WORKSPACES = [
  { id: "equilibrium", label: "Phase equilibrium", short: "Phase eq.", icon: "ternary",
    views: ["txy", "ternary", "azeotropes", "pxy", "envelope"], view: "ternary" },
  // the steam charts and, since proposal 0013 step 7, the charts of any fluid with an equation of state
  { id: "steam", label: "Charts", short: "Charts", icon: "dome", views: ["steam", "charts"], view: "steam" },
  { id: "solubility", label: "Solubility", short: "Solubility", icon: "henry", views: ["henry", "solid", "sle"], view: "henry" },
  { id: "properties", label: "Properties", short: "Properties", icon: "curves", views: ["properties"], view: "properties" },
  // proposal 0035, step E10: one solution of salts, acids, bases and gases in water, without a flowsheet
  { id: "solution", label: "pH and ions", short: "pH, ions", icon: "flask", views: ["solution"], view: "solution" },
  { id: "flash", label: "Flash", short: "Flash", icon: "drum", views: ["flash"], view: "flash" },
  // proposal 0013: pre-sizing a heat exchanger (step 2) and rating one of a given area (step 8)
  { id: "hx", label: "Heat exchanger", short: "Exchanger", icon: "hx", views: ["hx"], view: "hx" },
  // proposal 0020: a pipe of its own, without a flowsheet (the maintainer, 2026-11-07)
  { id: "pipe", label: "Pipe", short: "Pipe", icon: "pipe", views: ["pipe"], view: "pipe" },
  { id: "reactor", label: "Reactor", short: "Reactor", icon: "reactor", views: ["reactor"], view: "reactor" },
  // proposal 0015, step 4 (M2b): a column of its own, shortcut or rigorous, with its profile and McCabe-Thiele
  { id: "column", label: "Column", short: "Column", icon: "column", views: ["column"], view: "column" },
  { id: "flowsheet", label: "Flowsheet", short: "Flowsheet", icon: "flowsheet", views: ["flowsheet"], view: "flowsheet" },
];

/**
 * The top navigation: sections, each holding workspaces (shown as a second row when there is
 * more than one). `locked`: models on the roadmap, shown but not available yet.
 */
export const SECTIONS = [
  { id: "thermo", label: "Properties & Equilibria", short: "Prop. & eq.", icon: "ternary", workspaces: ["equilibrium", "steam", "solubility", "properties", "solution"] },
  { id: "units", label: "Unit models", short: "Units", icon: "drum", workspaces: ["flash", "hx", "pipe", "reactor", "column"] },
  { id: "flowsheet", label: "Flowsheet", short: "Flowsheet", icon: "flowsheet", workspaces: ["flowsheet"] },
];

/**
 * The workspaces whose diagrams have background layers worth a switch: the colour map, the isotherms and the two-liquid
 * shading of the phase diagrams, the steam and fluid charts and the solubility diagrams (class "fug-bg-layer" in
 * txy.js, ternary.js, app-views.js). Their toolbar holds the switch (the "Display" group). The charts of the other
 * workspaces carry only grid lines under the same class; the new layout always shows them, without a switch (the
 * maintainer, 2026-11-13: "are there any background layers or is this from another software?").
 */
export const BACKGROUND_WORKSPACES = ["equilibrium", "steam", "solubility"];

/** The section of a workspace. */
export const sectionOf = ws => SECTIONS.find(s => s.workspaces.includes(ws))?.id ?? null;

/**
 * Supporting utilities: temporary panels (a drawer over the workspace). They never change
 * the workspace, its inputs or its results, and navigating to a workspace closes them.
 */
export const UTILITIES = [
  { id: "project", label: "Project", icon: "file", title: "Project", intro: "Save your work as a file and open it again." },
  { id: "library", label: "Library", icon: "book", title: "Library", intro: "Which parameter set each binary pair uses." },
  { id: "mydata", label: "My data", icon: "mydata", title: "My data", intro: "Your own property records and components, kept with this project." },
  { id: "sources", label: "Sources", icon: "search", title: "Sources", intro: "Every source behind CHEPTA's data, why it is open and what uses it." },
  { id: "settings", label: "Settings", icon: "units", title: "Settings", intro: "Units, composition basis and panels. They apply to every workspace." },
  { id: "aichat", label: "AI chat", icon: "spark", title: "AI chat", intro: "Open a new chat with Claude, ChatGPT, Gemini, HuggingChat or Ollama that loads this workbench with your components, using your own account." },
  { id: "feedback", label: "Feedback", icon: "chat", title: "Feedback", intro: "Report a bug, suggest an improvement or ask a question, on CHEPTA's GitHub pages." },
];

/** The workspace of a view. */
export function workspaceOf(view) {
  const ws = WORKSPACES.find(w => w.views.includes(view));
  if (!ws) throw new Error(`Unknown view "${view}". Known: ${WORKSPACES.flatMap(w => w.views).join(", ")}.`);
  return ws.id;
}

/**
 * The inputs each view needs.
 *  - kind "slots": exactly n components, each with a role (order matters);
 *  - kind "list": min to max components;
 *  - kind "henry": a gas and a solvent;
 *  - kind "none": nothing to choose (steam is water).
 * `solid`: the slots whose component must have a melting temperature and enthalpy of fusion;
 * `activityOnly`: the view needs an activity model (NRTL, UNIQUAC or ideal) for the liquid; `eosOnly`: an equation of
 * state (Peng–Robinson or SRK).
 * `liquid`: with an activity-coefficient model (NRTL, UNIQUAC, ideal), only components with
 * activity-model data (a liquid with a vapour-pressure record; UNIQUAC also needs r and q); with an equation of state (PR, SRK)
 * every component, gases too. `minActivity`: the smallest list with an activity model, where
 * it differs from `min` (an activity-model system needs two components).
 * The phase-equilibrium diagrams work with either kind of model (the Model group of the toolbar).
 */
export const INPUTS = {
  txy: { kind: "slots", n: 2, liquid: true, what: "a T-x-y diagram", roles: ["x axis", "1 − x"] },
  ternary: { kind: "slots", n: 3, liquid: true, what: "a ternary map", roles: ["top corner", "lower left", "lower right"] },
  azeotropes: { kind: "list", min: 2, max: 4, liquid: true, what: "an azeotrope search" },
  pxy: { kind: "slots", n: 2, liquid: true, what: "a P-x-y diagram", roles: ["x axis", "1 − x"] },
  // up to 24: a natural gas (the examples have 11 and 21 components)
  envelope: { kind: "list", min: 1, minActivity: 2, max: 24, liquid: true, what: "a phase envelope" },
  // one component is a pure substance heated, cooled or boiled (any model)
  flash: { kind: "list", min: 1, max: 6, liquid: true, what: "a flash" },
  // the components of the exchanger's streams (both streams of the two-stream mode use them)
  hx: { kind: "list", min: 1, max: 6, liquid: true, what: "a heat exchanger" },
  // the components of the fluid in the pipe (one phase: a liquid or a gas)
  pipe: { kind: "list", min: 1, max: 6, liquid: true, what: "a pipe" },
  henry: { kind: "henry", what: "a gas solubility" },
  // solid-liquid equilibrium (proposal 0007, step 4): `solid` lists the slots whose component crystallizes (melting data needed)
  solid: { kind: "slots", n: 2, liquid: true, solid: [0], activityOnly: true, what: "a solid solubility", roles: ["the solid", "the solvent"] },
  sle: { kind: "slots", n: 2, liquid: true, solid: [0, 1], activityOnly: true, what: "a solid-liquid diagram", roles: ["x axis", "1 − x"] },
  properties: { kind: "slots", n: 1, liquid: false, what: "the property curves", roles: ["pure component"] },
  steam: { kind: "none", what: "the steam tables" },
  solution: { kind: "none", what: "a solution" },   // what is in the water: state.solution (solution-logic.js)
  // a pure fluid or a mixture with an equation of state (proposal 0013, step 7)
  charts: { kind: "list", min: 1, max: 6, liquid: false, eosOnly: true, what: "a fluid chart" },
  flowsheet: { kind: "none", what: "the flowsheet" },
  reactor: { kind: "none", what: "the reactor" },   // its own setup, as the flowsheet's (state.reactor)
  column: { kind: "none", what: "the column" },     // its own setup, as the flowsheet's (state.column)
};

const WORDS = ["no", "one", "two", "three", "four", "five", "six"];
const word = n => WORDS[n] ?? String(n);
// ud: the user's own data, checked (proposal 0012): their components are known too
const cmap = (ud = null) => new Map(listComponents({ userData: ud }).map(c => [c.id, c]));
const nameIn = (m, id) => m.get(id)?.name ?? id;

/** Is this component usable with activity-coefficient models (a liquid with the data they need)? */
export const isLiquid = (id, ud = null) => !!cmap(ud).get(id)?.activity;

/** Is the model an equation of state (PR, SRK), which describes gases and liquids alike? */
export const isEosModel = model => EOS_MODELS.includes(String(model ?? "").toUpperCase());

/**
 * What a view needs with a given model: `liquid` (only liquids with activity-model data) and
 * `min` (smallest list), from INPUTS.
 */
export function needsFor(view, model = "NRTL") {
  const spec = INPUTS[view];
  if (!spec) throw new Error(`Unknown view "${view}".`);
  const eos = isEosModel(model);
  return { ...spec, liquid: !!spec.liquid && !eos, min: !eos && spec.minActivity ? spec.minActivity : spec.min };
}

/** Gas-solvent pairs with a Henry's law constant. */
export const HENRY_PAIRS = henryData.pairs.map(p => ({ gas: p.gas, solvent: p.solvent }));
/** Solvents with a Henry's law constant for `gas` (all solvents of the table when gas is empty). */
export function solventsFor(gas) {
  return [...new Set(HENRY_PAIRS.filter(p => !gas || p.gas === gas).map(p => p.solvent))];
}

/** A component id from a name, alias, formula or CAS number; null for an empty entry (an empty slot). */
export function pickId(v, ud = null) {
  if (v == null || v === "") return null;
  return findComponent(v, ud);
}

/**
 * Normalize the inputs of one view: slots padded with null (empty) or cut to n, lists cut to
 * max. Duplicates and components the view cannot use are KEPT, so that checkInputs can say
 * what is wrong; nothing is silently replaced.
 */
export function normalizeInputs(view, value, ud = null) {
  const spec = INPUTS[view];
  if (!spec) throw new Error(`Unknown view "${view}".`);
  if (spec.kind === "none") return [];
  if (spec.kind === "henry") {
    const v = value ?? {};
    return { gas: pickId(v.gas, ud), solvent: pickId(v.solvent, ud) };
  }
  const list = (Array.isArray(value) ? value : value == null ? [] : [value]).map(v => pickId(v, ud));
  if (spec.kind === "slots") return Array.from({ length: spec.n }, (_, i) => list[i] ?? null);
  return list.filter(id => id != null).slice(0, spec.max);
}

/**
 * Are the inputs of a view complete and compatible with the model (default: an activity model)?
 * @returns {{ok:boolean, use:string[], problems:{slot:number|null, message:string}[]}}
 *   `use`: the component ids the view calculates with (when ok); `problems`: one plain-language
 *   message per issue, with the slot it concerns (0-based; null for the whole selection).
 */
export function checkInputs(view, value, model = "NRTL", ud = null) {
  const spec = needsFor(view, model);
  const m = cmap(ud);
  const problems = [];
  if (spec.kind === "none") return { ok: true, use: view === "steam" ? ["water"] : [], problems };
  if (spec.kind === "henry") {
    const { gas, solvent } = value ?? {};
    if (!gas) problems.push({ slot: 0, message: "Choose a gas." });
    else if (!HENRY_GASES.includes(gas)) problems.push({ slot: 0, message: `${nameIn(m, gas)} has no Henry's law constant in the databank. Gases with one: ${HENRY_GASES.map(g => nameIn(m, g)).join(", ")}.` });
    if (!solvent) problems.push({ slot: 1, message: "Choose a solvent." });
    else if (gas && HENRY_GASES.includes(gas) && !HENRY_PAIRS.some(p => p.gas === gas && p.solvent === solvent)) {
      problems.push({ slot: 1, message: `No Henry's law constant for ${nameIn(m, gas)} in ${nameIn(m, solvent)}. Solvents with one for ${nameIn(m, gas)}: ${solventsFor(gas).map(s => nameIn(m, s)).join(", ")}.` });
    }
    return { ok: !problems.length, use: problems.length ? [] : [gas], problems };
  }
  const ids = spec.kind === "slots" ? value ?? [] : (value ?? []).filter(Boolean);
  const seen = new Map();
  ids.forEach((id, i) => {
    const label = spec.kind === "slots" && spec.n > 1 ? `Component ${i + 1}` : spec.kind === "slots" ? "The component" : nameIn(m, id);
    if (!id) { problems.push({ slot: i, message: `${label} is empty: choose ${spec.liquid ? "a liquid" : "a component"}.` }); return; }
    if (!m.has(id)) { problems.push({ slot: i, message: `${label}: unknown component "${id}".` }); return; }
    if (m.get(id).solid) {
      problems.push({ slot: i, message: `${nameIn(m, id)} is an inert solid: it takes no part in ${spec.what}. Use it in a flowsheet, where it passes through the units as a solid phase (a component separator can filter it out).` });
      return;
    }
    if (spec.liquid && !m.get(id).activity && spec.activityOnly) {
      problems.push({ slot: i, message: `${spec.kind === "slots" ? `${label}, ${nameIn(m, id)}` : nameIn(m, id)}, has no activity-model data (it is not a liquid with a vapour-pressure record), so ${spec.what} cannot use it yet.` });
    } else if (spec.liquid && !m.get(id).activity) {
      problems.push({ slot: i, message: `${spec.kind === "slots" ? `${label}, ${nameIn(m, id)}` : nameIn(m, id)}, has no activity-model data (it is not a liquid with a vapour-pressure record), so ${spec.what} with ${model === "ideal" ? "an ideal solution" : modelName(model)} cannot use it. Choose a liquid, or an equation of state (Peng–Robinson or SRK) in the Model group for gases.` });
    } else if (spec.liquid && model === "UNIQUAC" && !m.get(id).uniquac) {
      problems.push({ slot: i, message: `${spec.kind === "slots" ? `${label}, ${nameIn(m, id)}` : nameIn(m, id)}, has no UNIQUAC r and q (no open data yet), so UNIQUAC cannot use it: choose NRTL in the Model group.` });
    } else if (spec.liquid && model === "MOD-UNIFAC-2" && !m.get(id).modUnifac) {
      problems.push({ slot: i, message: `${spec.kind === "slots" ? `${label}, ${nameIn(m, id)}` : nameIn(m, id)}, has no Mod. UNIFAC 2.0 groups (its structure is not covered by the method's groups, or not checked yet), so Mod. UNIFAC 2.0 cannot use it: choose NRTL in the Model group.` });
    }
    if (spec.solid?.includes(i) && !m.get(id).fusion) {
      problems.push({ slot: i, message: `${nameIn(m, id)} has no melting temperature and enthalpy of fusion in the databank (no open data), so it cannot be the solid. If you have them, add them in My data: Add a property, then Melting data.` });
    }
    if (seen.has(id)) problems.push({ slot: i, message: `Components ${seen.get(id) + 1} and ${i + 1} are both ${nameIn(m, id)}: choose different components.` });
    else seen.set(id, i);
  });
  if (spec.activityOnly && isEosModel(model)) {
    problems.push({ slot: null, message: `${spec.what[0].toUpperCase()}${spec.what.slice(1)} needs an activity model for the liquid: choose NRTL, UNIQUAC, Wilson or Ideal in the Model group.` });
  }
  if (spec.eosOnly && !isEosModel(model)) {
    problems.push({ slot: null, message: `${spec.what[0].toUpperCase()}${spec.what.slice(1)} needs an equation of state, which describes the gas and the liquid up to the critical point: choose Peng–Robinson or SRK.` });
  }
  if (spec.kind === "list" && ids.length < spec.min) {
    const why = !isEosModel(model) && spec.minActivity
      ? ` with an activity model (one pure component needs an equation of state: Peng–Robinson or SRK)` : "";
    problems.push({ slot: null, message: `${spec.what[0].toUpperCase()}${spec.what.slice(1)} needs at least ${word(spec.min)} ${spec.liquid ? "liquid" : "component"}${spec.min > 1 ? "s" : ""}${why}; ${word(ids.length)} chosen.` });
  }
  return { ok: !problems.length, use: problems.length ? [] : ids.slice(), problems };
}

/**
 * Inputs of every view from one list of components (the `components` key of the
 * configuration, or of update()): the first two liquids for T-x-y, the first three for the
 * ternary map, up to four for azeotropes, the first two components for P-x-y, all of them
 * for the phase envelope, the first selected gas with a Henry's law constant, and the first
 * component for the properties. A slot with nothing to take stays empty. With an equation of
 * state (`model` PR or SRK), the diagrams take gases too.
 */
export function seedInputs(components = [], { gas, solvent, propComponent, model, ud = null } = {}) {
  const ids = components.map(c => pickId(c, ud)).filter(Boolean);
  const liq = isEosModel(model) ? ids : ids.filter(id => isLiquid(id, ud));
  const firstGas = ids.find(id => HENRY_GASES.includes(id));
  const g = pickId(gas, ud) ?? firstGas ?? (HENRY_GASES.includes("oxygen") ? "oxygen" : HENRY_GASES[0]);
  return {
    txy: normalizeInputs("txy", liq.slice(0, 2), ud),
    ternary: normalizeInputs("ternary", liq.slice(0, 3), ud),
    azeotropes: normalizeInputs("azeotropes", liq.slice(0, 4), ud),
    pxy: normalizeInputs("pxy", ids.slice(0, 2), ud),
    envelope: normalizeInputs("envelope", ids.slice(0, INPUTS.envelope.max), ud),
    flash: normalizeInputs("flash", liq.slice(0, 6), ud),
    hx: normalizeInputs("hx", liq.slice(0, 6), ud),
    pipe: normalizeInputs("pipe", liq.slice(0, 6), ud),
    henry: { gas: g, solvent: pickId(solvent, ud) ?? solventsFor(g)[0] ?? "water" },
    // a solid in a solvent, and a binary with a eutectic: examples until the person chooses
    solid: normalizeInputs("solid", ["benzoic-acid", "ethanol"]),
    sle: normalizeInputs("sle", ["benzene", "naphthalene"]),
    properties: [pickId(propComponent, ud) ?? ids[0] ?? "water"],
    steam: [],
    solution: [],
    charts: normalizeInputs("charts", ids.slice(0, 6), ud),
    flowsheet: [],
    reactor: [],
    column: [],
  };
}

// views without an Examples menu
// no Examples menu on the ternary map (the maintainer, 2026-10-20: "not needed"); the phase envelope has its own: real
// gases with measured dew points (the maintainer, 2026-10-21: "make some real industrial examples")
const NO_EXAMPLES = ["properties", "ternary"];

/** Ready-made inputs (the Examples menu of the Inputs panel) that fit a view and the model. */
export function examplesFor(view, presets, model = "NRTL") {
  const spec = INPUTS[view];
  if (!spec || (spec.kind !== "slots" && spec.kind !== "list") || NO_EXAMPLES.includes(view)) return [];
  return presets.filter(p => {
    const fits = spec.kind === "slots" ? p.components.length === spec.n : p.components.length >= spec.min && p.components.length <= spec.max;
    // an example made for this view that names its method (an equation of state for gases) is checked with it:
    // choosing it sets it; in the other views, the current method decides
    return fits && checkInputs(view, normalizeInputs(view, p.components), p.view === view ? p.model ?? model : model).ok;
  });
}

/** Move the first component to the end (turns the ternary diagram); empty slots move too. */
export const rotateInputs = ids => (ids.length > 1 ? [...ids.slice(1), ids[0]] : ids.slice());
