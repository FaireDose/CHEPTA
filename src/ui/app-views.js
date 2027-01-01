/**
 * Workbench canvases (CHEPTA.app): each function draws one view into the canvas, writes
 * the readout into the Results panel and returns { data } for the status bar. The source
 * browser (sourcesPanel) fills the Sources drawer. A view receives the state with
 * `components` set to the checked inputs of that view (and `z` to its own feed).
 *
 * Views only: every number comes from the public calculation functions (system(), pure(),
 * steam(), steamSat(), henry(), henryInfo(), gasSolubility()) or from the existing
 * renderers (renderTxy, renderTernary, mountProperties). Where the engine has no value or
 * throws, the view says so and draws nothing there; nothing is estimated. Sources come from
 * the library (CHEPTA.library, src/thermo/library.js).
 */
import { tubeRows, tubePanel } from "./exchanger-tubes-view.js";
import { warning, summaryOf, problemsWarning } from "./warning.js";
import { h, s, text, ticks, basisView } from "./dom.js";
import { icon } from "./icons.js";
import { renderTxy } from "./txy.js";
import { measuredFor } from "./binary-logic.js";
import { plotSwitch, measuredList, renderBinaryPlot, pointTitle, roleKeys } from "./binary-plots.js";
import { imageButtons } from "./export-image.js";
import { saveFile } from "./save-file.js";
import { tableCsv, exportFileName } from "./diagram-export.js";
import { renderTernary } from "./ternary.js";
import { mountProperties } from "./properties.js";
import { drawPlot } from "./plot.js";
import { system } from "../system.js";
import { listComponents, modelName } from "../thermo/system.js";
import { pure, PROPERTIES, PROPERTY_NAMES } from "../thermo/pure.js";
import { componentRecord } from "../thermo/components.js";
import { checkUserData } from "../thermo/user-data.js";
import { SOLID_UNITS, solidIn } from "./solubility-units.js";
import { steam, steamSat } from "../thermo/iapws/steam.js";
import { henry, henryInfo, gasSolubility } from "../thermo/henry.js";
import { ternaryAzeotropes, binaryAzeotropes } from "../equilibrium/azeotrope.js";
import { library, sourceEntry } from "../thermo/library.js";
import {
  knownIssuesFor, pxyTemperature, envelopeTop, envelopeNote, tierCounts, tierSummary, normalizeComposition, interpolate, fmtP, fmtTemp, parseP, parseT,
  setsFor, filterSources, sourceUsedFor, modelLabel, userOverlay, hxSetups,
} from "./app-logic.js";
import { HENRY_PAIRS, isEosModel } from "./workspaces.js";
import { flowsheetView } from "./flowsheet-view.js";
import { reactorView } from "./reactor-workspace.js";
import { columnView } from "./column-workspace.js";
import { runFlash, flashTable, flashCsv, phaseName, FLASH_SPECS, dutyKW, molarFlow } from "./flash-logic.js";
import { HX_DEFAULTS, hxCalc, hxTables } from "./hx-logic.js";
import { solutionView } from "./solution-view.js";
import { PIPE_DEFAULTS, pipeCalc, pipeTables, pressureSplit, regimeText } from "./pipe-logic.js";
import { phaseEnvelope } from "../equilibrium/envelope.js";
import { waterChart, fluidChart, drawChart, chartTables, CHART_TITLE, fluidPoint, waterPoint, statePoints, pointsSection, linesSection, MAX_POINTS } from "./charts-view.js";
import ENVELOPE_EXAMPLES from "../data/envelope-examples.json" with { type: "json" };
import pkg from "../../package.json" with { type: "json" };
import {
  txyTables, binaryTables, measuredTables, ternaryTables, pxyTables, envelopeTables, azeotropeTables, flashTables, henryTables, solidTables, sleTables, propertyTables, steamTables,
} from "./diagram-tables.js";
import { tLabel,
  tToDisplay, tFromDisplay, pToDisplay, fmtNum, fmtShort, linspace, niceValues, TIER_LABEL, formatSource,
} from "./properties-logic.js";

const SERIES = n => `var(--fug-s${(n % 6) + 1})`;
const nameOf = (state, id) => listComponents({ userData: state ? userOverlay(state) : null }).find(c => c.id === id)?.name ?? id;
/** The user's own data of the workbench, for pure() and system() (proposal 0012). */
const own = state => ({ userData: userOverlay(state) });
const tU = u => tLabel(u);

/**
 * Draw `view` into the canvas. ctx: { state, set, plot, side, notes, below, extra, compact, uid, badge }.
 * Returns { data, error?, record?, export? }: `export()` describes the numbers behind the diagram
 * for the Excel download (diagram-export.js), the points the view calculated and drew.
 */
export function renderView(view, ctx) {
  ctx.plot.dataset.view = view;
  switch (view) {
    case "txy": case "ternary": return vleView(view, ctx);
    case "azeotropes": return azeotropeView(ctx);
    case "pxy": return pxyView(ctx);
    case "envelope": return envelopeView(ctx);
    case "flash": return flashView(ctx);
    case "hx": return hxView(ctx);
    case "pipe": return pipeView(ctx);
    case "solution": return solutionView(ctx);
    case "henry": return henryView(ctx);
    case "solid": return solidView(ctx);
    case "sle": return sleView(ctx);
    case "properties": return propertiesView(ctx);
    case "steam": return steamView(ctx);
    case "charts": return chartsView(ctx);
    case "flowsheet": return flowsheetView({ ...ctx, saveText, copyText });
    case "reactor": return reactorView(ctx);
    case "column": return columnView(ctx);
    default: throw new Error(`Unknown view "${view}".`);
  }
}

// ---------------------------------------------------------------------------------------
// shared pieces

function section(title, ...children) {
  return h("section", { class: "fa-sec" }, h("h3", {}, title), ...children);
}

function sourceList(ctx, items) {
  return h("ul", { class: "fa-sources" }, ...items.map(it => h("li", {},
    h("div", { class: "fa-src-head" }, h("span", {}, it.label), ctx.badge(it.tier)),
    it.text ? h("div", { class: "fa-src-text" + (it.text.length > 150 ? " is-clamped" : ""), title: it.text.length > 150 ? "Click to show all" : undefined,
      on: { click: ev => ev.currentTarget.classList.remove("is-clamped") } }, it.text) : null)));
}

const KIND_LABEL = {
  "standard": "Standard", "open-source library": "Open-source library", "databank": "Databank", "thermoml": "ThermoML Archive",
  "open-access article": "Open-access article", "free supplement": "Free supplement", "free copy": "Free copy (preprint or manuscript)", "free book": "Free book", "handbook via open compilation": "Handbook, open compilation", "user": "Given in this page",
};
const linkOf = s => s.url || (s.doi ? `https://doi.org/${s.doi}` : null);
const byline = s => [s.authors, s.published ?? s.year].filter(Boolean).join(", ");

/** Sources from the library, as short linked entries: title, authors and year, kind, why it is open. */
function sourceLinks(ids, { access = true } = {}) {
  const items = [...new Set(ids)].map(sourceEntry).filter(Boolean);
  if (!items.length) return null;
  return h("ul", { class: "fa-libsrc" }, ...items.map(s => {
    const href = linkOf(s);
    return h("li", {},
      href ? h("a", { href, target: "_blank", rel: "noopener", title: s.id }, s.title) : h("span", { title: s.id }, s.title),
      h("div", { class: "fa-libsrc-meta" }, [byline(s), KIND_LABEL[s.kind] ?? s.kind, s.via ? `via ${s.via}` : null].filter(Boolean).join(" · ")),
      access ? h("div", { class: "fa-libsrc-why" }, s.access) : null);
  }));
}



/** Known deviations apply to the default sets only (they were found with them). */
const onDefaults = sys => sys.info.pairs.every(p => p.default !== false);

function friendly(e) {
  const m = e.message;
  return m.startsWith("No ") && m.includes("parameters for")
    ? m.split(". Pass")[0] + ". Pick other components, or suggest these pairs for the databank (Help find open data)."
    : m;
}

/** Points the engine could not calculate: their count and one example message per kind of failure. */
function gapNote(reasons, what) {
  if (!reasons.size) return null;
  const total = [...reasons.values()].reduce((a, r) => a + r.n, 0);
  return h("div", { class: "fa-gaps" }, h("strong", {}, `${total} point${total === 1 ? "" : "s"} not drawn: the engine found no ${what} there.`),
    ...[...reasons.values()].slice(0, 3).map(r => h("div", {}, `${r.n === total ? "" : `${r.n}: `}${r.example}`)));
}

function addReason(map, msg) {
  // the kind of failure: the message without its numbers and its opening clause (which states the conditions)
  const text = String(msg);
  const key = text.replace(/^[^:]*:/, "").replace(/-?\d+(\.\d+)?(e[+-]?\d+)?/g, "#").slice(0, 120);
  const prev = map.get(key);
  if (prev) prev.n++; else map.set(key, { n: 1, example: text.length > 420 ? text.slice(0, 420) + "…" : text });
}


function kv(rows) {
  return h("table", { class: "fa-kv" }, h("tbody", {}, ...rows.filter(Boolean).map(([k, v, unit]) =>
    h("tr", {}, h("th", { scope: "row" }, k), h("td", { class: "fug-num" }, v ?? "–", unit ? h("small", {}, ` ${unit}`) : null)))));
}

/** "Methanol, acetone and chloroform". */
const listNames = names => names.join(", ").replace(/, ([^,]*)$/, " and $1");

/** The About rows of an export: components, model, conditions, units, parameters and their sources. */
function aboutRows(state, sys, conditions = []) {
  const u = state.units;
  const model = sys.kind === "eos" ? sys.info.equation : `${sys.model === "ideal" ? "Ideal solution" : modelName(sys.model)}; vapour: ${sys.info.vapour}`;
  return [
    ["Components", sys.names.join(", ")], ["Model", model], ...conditions,
    ["Units", `T in ${tU(u)}, P in ${u.P}; compositions in mole fractions${state.basis === "mass" ? " and wt %" : ""}`],
    ["Parameters", pairData(sys)],
    ...sys.info.pairs.map(p => [`Pair ${p.pair.join(" + ")}`, [p.tier, p.set ? `set ${p.set}` : null, sys.kind === "eos" ? `k_ij = ${p.kij_b_K ? `${p.kij} ${p.kij_b_K < 0 ? "-" : "+"} ${Math.abs(p.kij_b_K)} K / T` : p.kij}` : null, p.source].filter(Boolean).join("; ")]),
  ];
}

// ---------------------------------------------------------------------------------------
// What the T-x-y and the P-x-y share (proposal 0021, answer 7): the measured points of the pair, and the x-y,
// activity-coefficient and relative-volatility plots of the same curve

const PLOT_TITLE = { xy: "x-y diagram", gamma: "Activity coefficients", alpha: "Relative volatility" };

/**
 * Draw a binary diagram at a pressure (`at.P_kPa`) or a temperature (`at.T_K`): the phase diagram (`renderPhase`,
 * given the measured sets to draw) or the plot chosen with the switch above it; then the list of the measured sets
 * and the downloads of the chart (SVG, PNG) and of its table (CSV; the Excel file is the canvas's own button).
 * @returns {{kind, out, curve, sets}}  `out`: what renderPhase returned; `curve`: binaryCurve's result for a plot;
 *   `sets`: the measured sets drawn; and `finish(desc)`, to call with the view's export description
 */
function binaryDiagram(ctx, sys, at, MW, renderPhase) {
  const { state, set, plot, side, below, compact } = ctx;
  const isobaric = at.P_kPa != null;
  const pair = sys.info.pairs?.[0], fittedModel = pair?.tier === "fitted";
  const m = measuredFor(sys.ids, at, fittedModel ? pair.source : null);
  const sets = state.measured ? m.drawn : [];
  const kind = state.binaryPlot ?? "phase";
  let out = null, curve = null;
  if (kind === "phase") out = renderPhase(sets);
  else if (kind === "gamma" && sys.kind === "eos") {
    // a refusal (docs/UI_GUIDE.md, section 5): why, then what to do; the switch stays, to leave the plot
    plot.replaceChildren(warning(`Activity coefficients belong to an activity model; ${sys.info.equation ?? "an equation of state"} has none. Choose NRTL, UNIQUAC, Wilson or Modified UNIFAC 2.0 as the method, or read the x-y and the relative-volatility plot.`, { attrs: { role: "note" } }));
    side.replaceChildren(h("div", { class: "fa-empty" }, "No readout: this plot needs an activity model."));
  } else curve = renderBinaryPlot(plot, side, sys, at, { kind, basis: state.basis, MW, units: state.units, compact, measured: sets });
  plot.prepend(plotSwitch(kind, isobaric ? "T-x-y" : "P-x-y", v => set({ binaryPlot: v })));
  // the list of the measured sets: under the plot, or in the Data tab of the new layout (proposal 0021, step 2)
  (ctx.tabs?.data ?? plot).append(measuredList(m, { sys, isobaric, fittedModel, shown: state.measured, set, units: state.units }));
  const finish = desc => {
    if (!desc) return undefined;
    const status = h("span", { class: "fa-in-hint", role: "status" });
    const name = exportFileName(desc).replace(/\.xlsx$/, "");
    const images = imageButtons(plot, name, "diagram");
    images.append(h("button", { type: "button", class: "fa-mini", "data-fk": "diagram-csv", title: `Download the table "${desc.tables[0].name}" as CSV (every table is in the Excel file)`,
      on: { click: () => saveText(tableCsv(desc.tables[0]), `${name}.csv`, "text/csv;charset=utf-8", status, { copyLabel: "the Excel file", instead: "" }) } }, icon("download", 14), "CSV"), status);
    below.append(images);
    return () => desc;
  };
  return { kind, out, curve, sets, finish };
}

// ---------------------------------------------------------------------------------------
// T-x-y and ternary: the existing renderers

function vleView(view, ctx) {
  const { state, plot, side, notes, extra, compact } = ctx;
  const av = { use: state.components };
  const opts = setsFor(state, state.model);
  let sys;
  try { sys = modelSystem(state, av.use); } catch (e) { throw new Error(friendly(e)); }
  for (const k of onDefaults(sys) ? knownIssuesFor(sys.ids, sys.model) : []) {
    notes.append(warning(`${k.message} Reference: ${k.reference}.`, { title: `Known deviation (${modelName(k.model)}): ${summaryOf(k.message)}` }));
  }
  const look = { basis: state.basis, MW: sys.ids.map(id => pure(id, own(state)).MW), T: state.units.T, compact };
  const bin = view === "txy" ? binaryDiagram(ctx, sys, { P_kPa: state.P_kPa }, look.MW, sets => renderTxy(plot, side, sys, state.P_kPa, { ...look, measured: sets })) : null;
  const drawn = bin ? bin.out
    : renderTernary(plot, side, sys, state.P_kPa, {
      ...look, residueCurves: state.residueCurves, isotherms: state.isotherms, grid: state.grid,
      makePairSystem: ids => modelSystem(state, ids),
    });
  const tableArgs = { names: sys.names, MW: look.MW, units: state.units, basis: state.basis };
  const desc = () => ({
    title: `${bin && bin.kind !== "phase" ? PLOT_TITLE[bin.kind] : view === "txy" ? "T-x-y diagram" : "Ternary map"} of ${listNames(sys.names)} at ${fmtP(state.P_kPa, state.units)}`,
    file: `${bin && bin.kind !== "phase" ? bin.kind : view} ${sys.ids.join(" ")}`,
    about: aboutRows(state, sys, [["Pressure", fmtP(state.P_kPa, state.units)]]),
    tables: !bin ? ternaryTables({ ...tableArgs, ...drawn })
      : [...(bin.kind === "phase" ? txyTables({ ...tableArgs, ...drawn, activity: sys.kind !== "eos" })
        : binaryTables({ ...tableArgs, points: bin.curve.points, isobaric: true, activity: sys.kind !== "eos" })),
      ...measuredTables({ names: sys.names, units: state.units, sets: bin.sets })],
  });
  // a plot that was refused (activity coefficients with an equation of state) has nothing to export
  const exp = bin ? (bin.out || bin.curve ? bin.finish(desc()) : undefined) : desc;
  if (sys.kind === "eos") {
    extra.append(...eosSources(ctx, sys));
    return { data: tierSummary(tierCounts(sys.info.pairs), "k_ij pair"), export: exp };
  }
  const counts = tierCounts(sys.info.pairs, sys.info.missingPairs);
  // the sources themselves: the "Sources used here" button of the Results panel
  const alt = sys.info.pairs.filter(p => p.default === false).length;
  return { data: sys.model === "ideal" ? "Ideal solution, no pair parameters" : tierSummary(counts) + (alt ? `; ${alt} on a non-default set` : ""), export: exp };
}

// ---------------------------------------------------------------------------------------
// Azeotropes: one small T-x-y per pair, and the singular points in boiling order

/** T-x-y samples by the system's own bubble point; null where none is found (an engine error). */
function sampleTxy(sys, P, n) {
  const out = [];
  let missed = 0, message = null;
  for (let k = 0; k < n; k++) {
    const x = k / (n - 1);
    try { const r = sys.bubbleT([x, 1 - x], P); out.push({ x, T: r.T, y: r.y[0] }); } catch (e) {
      if (!(e && e.code)) throw e;
      out.push(null); missed++; message ??= e.message;
    }
  }
  if (!out.some(Boolean)) throw new Error(message ?? "No bubble point found.");
  return { data: out, missed, message };
}

function miniTxy(sys, data, azeo, P, u, bv) {
  const W1 = x1 => bv.conv([x1, 1 - x1])[0];   // drawn in the display basis
  const W = 260, H = 150, L = 34, R = 10, T = 10, B = 24;
  const Tc = data.filter(Boolean).map(d => tToDisplay(d.T, u));
  const lo = Math.min(...Tc), hi = Math.max(...Tc), pad = Math.max(0.5, (hi - lo) * 0.08);
  const y0 = lo - pad, y1 = hi + pad;
  const sx = v => L + v * (W - L - R), sy = v => H - B - (v - y0) / (y1 - y0) * (H - T - B);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `T-x-y diagram of ${sys.names.join(" and ")} at ${P} kPa` });
  const g = s("g", { class: "fug-bg-layer" }, svg);
  for (const v of ticks(y0, y1, 3).values) {
    s("line", { x1: L, x2: W - R, y1: sy(v), y2: sy(v), stroke: "var(--fug-rule)" }, g);
    text(svg, L - 4, sy(v) + 3, String(+v.toFixed(1)), { "text-anchor": "end", "font-size": 9 });
  }
  s("line", { x1: L, x2: W - R, y1: H - B, y2: H - B, stroke: "var(--fug-muted)" }, svg);
  for (const v of [0, 0.5, 1]) text(svg, sx(v), H - B + 12, bv.mass ? bv.tick(v) : String(v), { "text-anchor": "middle", "font-size": 9 });
  text(svg, (L + W - R) / 2, H - 2, `x, y ${sys.names[0]}${bv.mass ? ", wt %" : ""}`, { "text-anchor": "middle", "font-size": 9, fill: "var(--fug-fg2)" });
  const path = key => data.map((d, k) => (d ? `${data[k - 1] ? "L" : "M"}${sx(W1(d[key])).toFixed(1)},${sy(tToDisplay(d.T, u)).toFixed(1)}` : "")).join("");
  s("path", { d: path("x"), fill: "none", stroke: "var(--fug-liq)", "stroke-width": 1.8 }, svg);
  s("path", { d: path("y"), fill: "none", stroke: "var(--fug-vap)", "stroke-width": 1.8, "stroke-dasharray": "5 3" }, svg);
  for (const z of azeo) s("circle", { cx: sx(W1(z.x)), cy: sy(tToDisplay(z.T, u)), r: 4, fill: "var(--fug-fg)", stroke: "var(--fug-halo)", "stroke-width": 2 }, svg);
  return svg;
}

function azeotropeView(ctx) {
  const { state, plot, side, below, extra, set } = ctx;
  const u = state.units, P = state.P_kPa;
  const ids = state.components;
  const MW = Object.fromEntries(ids.map(id => [id, pure(id, own(state)).MW]));
  const opts = setsFor(state, state.model);
  const comp = (x, pairIds) => {
    const bv = basisView(state.basis, pairIds.map(id => MW[id]));
    const w = bv.conv(x);
    return pairIds.map((id, k) => (x[k] > 1e-6 ? `${nameOf(state, id)} ${state.basis === "mass" ? bv.f(w[k]) + " wt %" : fmtNum(x[k], 3)}` : null)).filter(Boolean).join(", ");
  };
  const cards = [], points = [], sources = new Map(), errors = [], drawnPairs = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const pair = [ids[i], ids[j]];
    let sys;
    try { sys = modelSystem(state, pair); } catch (e) {
      errors.push(friendly(e));
      cards.push(h("div", { class: "fa-card is-missing" }, h("div", { class: "fa-card-head" }, h("strong", {}, `${nameOf(state, pair[0])} + ${nameOf(state, pair[1])}`), ctx.badge("none")),
        h("div", { class: "fa-empty" }, friendly(e))));
      continue;
    }
    for (const p of sys.info.pairs) sources.set(p.pair.join(" + "), p);
    let sample, az;
    try { sample = sampleTxy(sys, P, 61); az = binaryAzeotropes(sys, P, 200, { gaps: true }); } catch (e) {
      if (!(e && e.code) && !/bubble point/i.test(e.message)) throw e;
      errors.push(`${nameOf(state, pair[0])} + ${nameOf(state, pair[1])}: ${e.message}`);
      cards.push(h("div", { class: "fa-card is-missing" }, h("div", { class: "fa-card-head" }, h("strong", {}, `${nameOf(state, pair[0])} + ${nameOf(state, pair[1])}`)),
        h("div", { class: "fa-empty" }, e.message)));
      continue;
    }
    const data = sample.data;
    drawnPairs.push({ names: sys.names, MW: pair.map(id => MW[id]), data });
    for (const z of az) points.push({ T: z.T, kind: z.type === "minimum-boiling" ? "Minimum-boiling azeotrope" : "Maximum-boiling azeotrope", what: comp([z.x, 1 - z.x], pair) });
    const tier = sys.info.pairs[0]?.tier ?? (state.model === "ideal" ? "ideal" : "none");
    cards.push(h("div", { class: "fa-card" },
      h("div", { class: "fa-card-head" }, h("strong", {}, `${nameOf(state, pair[0])} + ${nameOf(state, pair[1])}`), state.model === "ideal" ? null : ctx.badge(tier)),
      miniTxy(sys, data, az, P, u, basisView(state.basis, pair.map(id => MW[id]))),
      h("div", { class: "fa-card-text" }, az.length
        ? az.map(z => h("div", {}, `${z.type === "minimum-boiling" ? "Minimum" : "Maximum"}-boiling azeotrope at ${fmtTemp(z.T, u, 1)}: ${comp([z.x, 1 - z.x], pair)}`,
          z.within ? h("small", {}, ` (${nameOf(state, pair[0])} mole fraction between ${fmtNum(z.within[0], 4)} and ${fmtNum(z.within[1], 4)}: the equation-of-state solver stops at y = x)`) : null))
        : "No azeotrope at this pressure.",
      az.gaps ? warning(`${az.gaps.points} of 200 search points had no bubble point from the solver and were skipped${sample.missed ? " (gaps in the curves)" : ""}: an azeotrope there would be missed. ${az.gaps.message}`) : null),
      h("button", { type: "button", class: "fa-link-btn", on: { click: () => set({ inputs: { txy: pair }, view: "txy" }) } }, "Open as T-x-y diagram")));
  }
  if (ids.length >= 3) {
    try {
      const tri = ids.slice(0, 3);
      const sys3 = modelSystem(state, tri);
      const found = ternaryAzeotropes(sys3, P, pids => modelSystem(state, pids), { gaps: true });
      if (found.notSearched) ctx.notes.append(warning(found.notSearched, { attrs: { role: "note" } }));
      for (const z of found.filter(z => z.kind === "ternary")) {
        points.push({ T: z.T, kind: "Ternary azeotrope", what: comp(z.x, tri) });
      }
      for (const k of onDefaults(sys3) ? knownIssuesFor(sys3.ids, sys3.model) : []) ctx.notes.append(warning(`${k.message} Reference: ${k.reference}.`, { title: `Known deviation (${modelName(k.model)}): ${summaryOf(k.message)}` }));
    } catch (e) { errors.push(`Ternary search (${ids.slice(0, 3).map(nameOf).join(", ")}): ${friendly(e)}`); }
  }
  // pure-component boiling points do not depend on the mixing rules: the vapour-pressure
  // correlations for activity models, the equation of state's own saturation curve otherwise
  try {
    const tb = (isEosModel(state.model) ? modelSystem(state, ids) : system({ components: ids, model: "ideal", ...own(state) })).boilingPoints(P);
    ids.forEach((id, k) => points.push({ T: tb[k], kind: "Pure component", what: nameOf(state, id) }));
  } catch (e) { errors.push(e.message); }
  points.sort((a, b) => a.T - b.T);

  plot.replaceChildren(h("div", { class: "fa-cards" }, ...cards),
    h("div", { class: "fug-legend" },
      h("span", { class: "fug-key", style: "color:var(--fug-liq)" }, h("i"), h("span", { style: "color:var(--fug-fg2)" }, "Bubble curve")),
      h("span", { class: "fug-key", style: "color:var(--fug-vap)" }, h("i", { style: "border-top-style:dashed" }), h("span", { style: "color:var(--fug-fg2)" }, "Dew curve")),
      h("span", {}, "● azeotrope"), h("span", {}, `T in ${tU(u)}`)));
  below.replaceChildren(section("Singular points, lowest to highest boiling",
    h("div", { class: "fug-scroll" }, h("table", { class: "fa-table" },
      h("thead", {}, h("tr", {}, h("th", {}, `T, ${tU(u)}`), h("th", {}, "Point"), h("th", {}, `Composition (${state.basis === "mass" ? "wt %" : "mole fraction"})`))),
      h("tbody", {}, ...points.map(p => h("tr", {}, h("td", { class: "fug-num" }, fmtShort(+tToDisplay(p.T, u).toFixed(2))), h("td", {}, p.kind), h("td", {}, p.what)))))),
    h("div", { class: "fug-foot" }, "The lowest-boiling point goes to the top of a distillation column, the highest to the bottom; azeotropes can split the composition space into separate distillation regions.")));
  const nAz = points.filter(p => p.kind !== "Pure component").length;
  const exp = () => ({
    title: `Azeotropes of ${listNames(ids.map(nameOf))} at ${fmtP(P, u)}`, file: `azeotropes ${ids.join(" ")}`,
    about: [["Components", ids.map(nameOf).join(", ")], ["Model", modelLabel(state)], ["Pressure", fmtP(P, u)],
      ["Units", `T in ${tU(u)}; compositions in mole fractions${state.basis === "mass" ? " and wt %" : ""}`], ...errors.map(e => ["Not calculated", e])],
    tables: azeotropeTables({ units: u, basis: state.basis, pairs: drawnPairs, points }),
  });
  side.replaceChildren(
    h("div", {}, h("div", { class: "fug-eyebrow" }, "Azeotropes found"), h("div", { class: "fug-big" }, String(nAz))),
    h("div", { class: "fug-sub" }, `${ids.length} components, ${ids.length * (ids.length - 1) / 2} pairs, at ${fmtP(P, u)}.`),
    ...(errors.length ? [problemsWarning(errors, { what: "pairs not calculated" })] : []));
  if (isEosModel(state.model)) {
    extra.append(...eosSources(ctx, modelSystem(state, ids)));
    return { data: tierSummary(tierCounts([...sources.values()]), "k_ij pair"), error: errors.length ? errors[0] : null, export: exp };
  }
  return { data: tierSummary(tierCounts([...sources.values()])) || (state.model === "ideal" ? "Ideal solution" : ""), error: errors.length ? errors[0] : null, export: exp };
}

// ---------------------------------------------------------------------------------------
// The system of a diagram: the model of the Model group (activity model with its vapour
// model, or an equation of state), with the parameter sets of the Library

function modelSystem(state, ids) {
  return system({ components: ids, model: state.model, ...setsFor(state, state.model) });
}

/** Parameter and pure-component sources of an activity-model system. */
// the sources of a calculation: the "Sources used here" button of the Results panel; here only the notes of a model
const sourcesOf = (ctx, sys) => (sys.kind === "eos" ? eosSources(ctx, sys) : []);
const pairData = sys => (sys.kind === "eos" ? tierSummary(tierCounts(sys.info.pairs), "k_ij pair")
  : sys.model === "ideal" ? "Ideal solution, no pair parameters" : tierSummary(tierCounts(sys.info.pairs, sys.info.missingPairs)));

/** What the Results panel says about an equation-of-state system: its notes and the pairs without k_ij (the sources
 *  themselves: the "Sources used here" button). */
function eosSources(ctx, sys) {
  const noKij = sys.info.pairs.filter(p => p.tier === "none").map(p => p.pair.join(" + "));
  const notes = [...(noKij.length ? [`No k_ij in the databank for ${noKij.join("; ")}: 0 is used.`] : []), ...(sys.info.notes || [])];
  return notes.length ? [section("Model notes", ...notes.map(n => h("div", { class: "fug-foot" }, n)))] : [];
}

/** Bubble and dew points of the feed at a given T or P, with the model in use (any model). */
function bubbleDewCalculator(ctx, sys, ids) {
  const { state, set, uid } = ctx;
  const u = state.units;
  const z = normalizeComposition(state.z, ids.length);
  const calc = { T: pxyTemperature(state), P: state.P_kPa };
  const out = h("div", { class: "fa-calc-out", "aria-live": "polite" });
  const zIns = ids.map((id, k) => h("input", { type: "text", inputmode: "decimal", id: `fa-z${k}-${uid}`, value: fmtShort(z[k], 4), "aria-label": `Mole fraction of ${nameOf(state, id)}` }));
  const commitZ = () => {
    const v = zIns.map(i => Number(i.value));
    if (v.some(x => !(x >= 0)) || !(v.reduce((a, b) => a + b, 0) > 0)) return;
    set({ z: v });
  };
  zIns.forEach(i => i.addEventListener("change", commitZ));
  const tIn = h("input", { type: "text", inputmode: "decimal", id: `fa-ct-${uid}`, value: String(+tToDisplay(calc.T, u).toFixed(3)),
    on: { change: ev => { const v = parseT(ev.target.value, u); if (v) { calc.T = v; run(); } } } });
  const pIn = h("input", { type: "text", inputmode: "decimal", id: `fa-cp-${uid}`, value: fmtShort(pToDisplay(calc.P, u), 6),
    on: { change: ev => { const v = parseP(ev.target.value, u); if (v) { calc.P = v; run(); } } } });
  function run() {
    const rows = [
      ["Bubble pressure", `at ${fmtTemp(calc.T, u)}`, () => { const r = sys.bubbleP(z, calc.T); return [fmtP(r.P, u), "vapour", r.y]; }],
      ["Dew pressure", `at ${fmtTemp(calc.T, u)}`, () => { const r = sys.dewP(z, calc.T); return [fmtP(r.P, u), "liquid", r.x]; }],
      ["Bubble temperature", `at ${fmtP(calc.P, u)}`, () => { const r = sys.bubbleT(z, calc.P); return [fmtTemp(r.T, u), "vapour", r.y]; }],
      ["Dew temperature", `at ${fmtP(calc.P, u)}`, () => { const r = sys.dewT(z, calc.P); return [fmtTemp(r.T, u), "liquid", r.x]; }],
    ];
    out.replaceChildren(...rows.map(([label, at, f]) => {
      try {
        const [v, phase, comp] = f();
        return h("div", { class: "fa-result" }, h("div", { class: "fa-result-head" }, h("span", {}, `${label} `, h("small", {}, at)), h("b", { class: "fug-num" }, v)),
          ids.length > 1 ? h("div", { class: "fug-sub" }, `Incipient ${phase}: ${comp.map((c, k) => `${nameOf(state, ids[k])} ${fmtNum(c, 3)}`).join(", ")}`) : null);
      } catch (e) {
        return h("div", { class: "fa-result is-err" }, h("div", { class: "fa-result-head" }, h("span", {}, `${label} `, h("small", {}, at)), h("b", {}, "none")),
          h("div", { class: "fug-sub" }, e.message.length > 240 ? e.message.slice(0, 240) + "…" : e.message));
      }
    }));
  }
  run();
  return section("Bubble and dew points",
    h("div", { class: "fa-form" },
      ...ids.map((id, k) => h("label", { for: zIns[k].id }, h("span", {}, `z ${nameOf(state, id)}`), zIns[k])),
      h("label", { for: tIn.id }, h("span", {}, `T, ${tU(u)}`), tIn), h("label", { for: pIn.id }, h("span", {}, `P, ${u.P}`), pIn)),
    h("div", { class: "fug-foot" }, "Feed mole fractions are normalized to sum to 1. The feed is also the composition of the phase envelope."),
    out);
}

/** Split sampled values (null = no value) into drawable segments. */
function segmentsOf(points) {
  const segs = [];
  let cur = null;
  for (const p of points) {
    if (!p) { cur = null; continue; }
    if (!cur) { cur = { points: [] }; segs.push(cur); }
    cur.points.push(p);
  }
  return segs;
}
const interpSegs = (segs, x) => { for (const g of segs) { const v = interpolate(g.points, x); if (v != null) return v; } return null; };

function pxyView(ctx) {
  const { state, extra } = ctx;
  const u = state.units, ids = state.components;
  let sys;
  try { sys = modelSystem(state, ids); } catch (e) { throw new Error(friendly(e)); }
  const T = pxyTemperature(state);
  const MW = ids.map(id => pure(id, own(state)).MW);
  const bin = binaryDiagram(ctx, sys, { T_K: T }, MW, sets => pxyPhase(ctx, sys, ids, T, sets));
  const { raw } = bin.out ?? {};
  if (bin.kind === "phase") extra.append(bubbleDewCalculator(ctx, sys, ids));
  extra.append(...sourcesOf(ctx, sys));
  const desc = bin.out || bin.curve ? {
    title: `${bin.kind === "phase" ? "P-x-y diagram" : PLOT_TITLE[bin.kind]} of ${listNames(sys.names)} at ${fmtTemp(T, u)}`, file: `${bin.kind === "phase" ? "pxy" : `${bin.kind} at T`} ${ids.join(" ")}`,
    about: aboutRows(state, sys, [["Temperature", fmtTemp(T, u)]]),
    tables: [...(bin.kind === "phase" ? pxyTables({ names: sys.names, MW, units: u, basis: state.basis, points: raw })
      : binaryTables({ names: sys.names, MW, units: u, basis: state.basis, points: bin.curve.points, isobaric: false, activity: sys.kind !== "eos" })),
    ...measuredTables({ names: sys.names, units: u, sets: bin.sets })],
  } : null;
  return { data: pairData(sys), export: bin.finish(desc) };
}

/** The bubble and dew curves of the P-x-y diagram, with the measured sets given; returns the points calculated. */
function pxyPhase(ctx, sys, ids, T, measured) {
  const { state, plot, side, notes, compact } = ctx;
  const u = state.units;
  // the composition axis in the display basis: mole fraction, or wt % (0 to 100)
  const bv = basisView(state.basis, ids.map(id => pure(id, own(state)).MW));
  const scale = bv.mass ? 100 : 1;
  const X = x1 => scale * bv.conv([x1, 1 - x1])[0];
  const fromX = v => bv.inv([v / scale, 1 - v / scale])[0];
  const N = 51, bub = [], dew = [], raw = [], reasons = new Map(), warnings = new Set();
  for (let i = 0; i < N; i++) {
    const x = i / (N - 1);
    try {
      const r = sys.bubbleP([x, 1 - x], T);
      (r.warnings || []).forEach(w => warnings.add(w));
      bub.push({ x: X(x), y: pToDisplay(r.P, u) }); dew.push({ x: X(r.y[0]), y: pToDisplay(r.P, u) });
      raw.push({ x, y: r.y[0], P: r.P });
    } catch (e) { if (!(e && e.code)) throw e; addReason(reasons, e.message); bub.push(null); dew.push(null); raw.push(null); }
  }
  const bs = segmentsOf(bub), ds = segmentsOf(dew);
  if (!bs.length) throw new Error(`No two-phase region at ${fmtTemp(T, u)} for ${sys.names.join(" + ")} (${sys.info.equation ?? sys.model}). ${[...reasons.values()][0]?.example ?? ""}`);
  for (const w of warnings) notes.append(warning(w, { attrs: { role: "note" } }));
  const series = [
    { name: "Bubble", color: "var(--fug-liq)", segments: bs, label: false },
    { name: "Dew", color: "var(--fug-vap)", dash: "6 4", label: false, segments: ds.map(g => ({ points: g.points.slice().sort((a, b) => a.x - b.x) })) },
    // the measured points, as measured: liquid and vapour composition at the measured pressure
    ...measured.flatMap(m => [["x", "var(--fug-liq)"], ["y", "var(--fug-vap)"]].map(([k, color]) => ({ name: null, color, segments: [], fit: true,
      markers: m.points.filter(q => q[k] != null).map(q => ({ x: X(q[k]), y: pToDisplay(q.P, u), shape: { fitted: "dot", check: "open" }[m.role] ?? "cross", r: 3.5, title: pointTitle(m, q, sys.names) })) }))),
  ];
  const read = h("div", { class: "fa-read" });
  const show = zx => {
    const pb = interpSegs(series[0].segments, zx), pd = interpSegs(series[1].segments, zx);
    read.replaceChildren(
      h("div", { class: "fug-eyebrow" }, `Feed: ${sys.names[0]} ${bv.mass ? `${fmtNum(zx, 3)} wt %` : fmtNum(zx, 3)} (mole fraction ${fmtNum(fromX(zx), 3)})`),
      h("div", { class: "fa-row" }, h("span", {}, "Bubble pressure"), h("b", {}, pb == null ? "–" : `${fmtNum(pb, 4)} ${u.P}`)),
      h("div", { class: "fa-row" }, h("span", {}, "Dew pressure"), h("b", {}, pd == null ? "–" : `${fmtNum(pd, 4)} ${u.P}`)),
      h("div", { class: "fug-sub" }, "Liquid above the bubble curve, vapour below the dew curve, two phases between. Values read from the sampled curves; the calculator below solves exactly."));
    return [pb, pd];
  };
  const move = drawPlot(plot, { compact, series, x0: 0, x1: scale, xLabel: `x, y  ${sys.names[0]} (${bv.axis})`, yLabel: `P, ${u.P}`, show,
    aria: `P-x-y diagram of ${sys.names.join(" and ")} at ${fmtTemp(T, u)}` });
  plot.append(h("div", { class: "fug-legend" },
    h("span", { class: "fug-key", style: "color:var(--fug-liq)" }, h("i"), h("span", { style: "color:var(--fug-fg2)" }, "Bubble curve (liquid)")),
    h("span", { class: "fug-key", style: "color:var(--fug-vap)" }, h("i", { style: "border-top-style:dashed" }), h("span", { style: "color:var(--fug-fg2)" }, "Dew curve (vapour)")),
    ...roleKeys(measured)),
  gapNote(reasons, "two-phase solution") ?? "");
  side.replaceChildren(read);
  move(0.5 * scale);
  return { raw };
}

function envelopeView(ctx) {
  const { state, plot, side, extra, compact } = ctx;
  const u = state.units, ids = state.components;
  let sys;
  try { sys = modelSystem(state, ids); } catch (e) { throw new Error(friendly(e)); }
  const z = normalizeComposition(state.z, ids.length);
  // a mixture with an equation of state: the whole line, traced through the critical point
  if (ids.length > 1 && sys.kind === "eos") return tracedEnvelopeView(ctx, sys, ids, z);
  const reasons = new Map();
  let series, xLo, xHi, raw, Pmax = null;   // Pmax: the top pressure of a mixture's envelope (read by the readout too)
  const comps = ids.map(id => pure(id, own(state)));
  if (ids.length === 1) {
    const Tc = comps[0].Tc_K;
    raw = linspace(0.45 * Tc, 0.9995 * Tc, 70).map(T => { const ps = sys.psatEos(T)[0]; return { T, P: ps > 0 ? ps : null }; });
    const pts = raw.map(d => (d.P != null ? { x: tToDisplay(d.T, u), y: pToDisplay(d.P, u) } : null));
    series = [{ name: "Saturation", color: "var(--fug-liq)", segments: segmentsOf(pts),
      transitions: [{ x: tToDisplay(Tc, u), y0: pToDisplay(comps[0].Pc_kPa, u), y1: null }] }];
    [xLo, xHi] = [tToDisplay(0.45 * Tc, u), tToDisplay(Tc, u)];
  } else {
    // an equation of state reaches the mixture critical region; the vapour-pressure
    // correlations of an activity model end at the lowest critical pressure
    // (a component without critical constants: the vapour pressure where its record ends)
    Pmax = envelopeTop(sys, comps);
    const Ps = linspace(Math.log(10), Math.log(Pmax), 46).map(Math.exp);
    const bub = [], dew = [];
    raw = [];
    for (const P of Ps) {
      const d = { P, Tb: null, Td: null };
      try { d.Tb = sys.bubbleT(z, P).T; bub.push({ x: tToDisplay(d.Tb, u), y: pToDisplay(P, u) }); } catch (e) { if (!(e && e.code)) throw e; addReason(reasons, e.message); bub.push(null); }
      try { d.Td = sys.dewT(z, P).T; dew.push({ x: tToDisplay(d.Td, u), y: pToDisplay(P, u) }); } catch (e) { if (!(e && e.code)) throw e; addReason(reasons, e.message); dew.push(null); }
      raw.push(d);
    }
    series = [{ name: "Bubble", color: "var(--fug-liq)", segments: segmentsOf(bub) }, { name: "Dew", color: "var(--fug-vap)", dash: "6 4", segments: segmentsOf(dew) }];
    const xs = [...bub, ...dew].filter(Boolean).map(p => p.x);
    if (!xs.length) throw new Error(`No bubble or dew point found for this feed between ${fmtP(Ps[0], u)} and ${fmtP(Pmax, u)}. ${[...reasons.values()][0]?.example ?? ""}`);
    const span = Math.max(...xs) - Math.min(...xs) || 10;
    [xLo, xHi] = [Math.min(...xs) - 0.04 * span, Math.max(...xs) + 0.04 * span];
  }
  const read = h("div", { class: "fa-read" });
  const show = Tx => {
    const vals = series.map(sr => interpSegs(sr.segments, Tx));
    read.replaceChildren(h("div", { class: "fug-eyebrow" }, `At ${fmtShort(+Tx.toFixed(2))} ${tU(u)}`),
      ...series.map((sr, i) => h("div", { class: "fa-row" }, h("span", {}, ids.length === 1 ? "Vapour pressure" : `${sr.name} pressure`), h("b", {}, vals[i] == null ? "–" : `${fmtNum(vals[i], 4)} ${u.P}`))),
      h("div", { class: "fug-sub" }, envelopeNote(sys, comps, Pmax, u)));
    return vals;
  };
  const move = drawPlot(plot, { compact, series, x0: xLo, x1: xHi, log: true, xLabel: `T, ${tU(u)}`, yLabel: `P, ${u.P}`, show,
    aria: `Phase envelope of ${sys.names.join(", ")}` });
  plot.append(h("div", { class: "fug-legend" },
    h("span", { class: "fug-key", style: "color:var(--fug-liq)" }, h("i"), h("span", { style: "color:var(--fug-fg2)" }, ids.length === 1 ? "Vapour pressure" : "Bubble points")),
    ids.length > 1 ? h("span", { class: "fug-key", style: "color:var(--fug-vap)" }, h("i", { style: "border-top-style:dashed" }), h("span", { style: "color:var(--fug-fg2)" }, "Dew points")) : null,
    ids.length > 1 ? h("span", {}, `Feed: ${ids.map((id, k) => `${nameOf(state, id)} ${fmtNum(z[k], 3)}`).join(", ")}`) : null),
  gapNote(reasons, "bubble or dew point") ?? "");
  side.replaceChildren(read);
  move((xLo + xHi) / 2);
  extra.append(bubbleDewCalculator(ctx, sys, ids), ...sourcesOf(ctx, sys));
  return { data: ids.length > 1 ? pairData(sys) : "Critical constants from the component record", export: () => ({
    title: ids.length > 1 ? `Phase envelope of ${listNames(sys.names)}` : `Vapour pressure of ${sys.names[0]}`, file: `envelope ${ids.join(" ")}`,
    about: aboutRows(state, sys, ids.length > 1 ? [["Feed", ids.map((id, k) => `${nameOf(state, id)} ${fmtNum(z[k], 4)}`).join(", ") + " (mole fractions)"]] : []),
    tables: envelopeTables({ names: sys.names, units: u, z, points: raw, single: ids.length === 1 }),
  }) };
}

/** Crossings of a line (points {T_K, P_kPa}) at temperature T: the pressures there (linear in ln P). */
function pressuresAt(points, T) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if ((a.T_K - T) * (b.T_K - T) <= 0 && a.T_K !== b.T_K) out.push(Math.exp(Math.log(a.P_kPa) + (T - a.T_K) / (b.T_K - a.T_K) * (Math.log(b.P_kPa) - Math.log(a.P_kPa))));
  }
  return out;
}

/** The example gas (src/data/envelope-examples.json) whose components and feed are these, with its measured dew points. */
function measuredExample(ids, z) {
  return ENVELOPE_EXAMPLES.examples.find(ex => ex.components.length === ids.length && ex.components.every((c, i) => c === ids[i])
    && ex.z.every((v, i) => Math.abs(v / ex.z.reduce((a, w) => a + w, 0) - z[i]) < 1e-6)) ?? null;
}

/**
 * Phase envelope of a mixture with an equation of state (proposal 0013, step 7; src/equilibrium/envelope.js): the dew
 * and bubble curves as one line through the critical point, the two-phase region shaded, the critical point, the
 * cricondenbar and the cricondentherm marked; the measured dew points when the feed is one of the example gases.
 */
function tracedEnvelopeView(ctx, sys, ids, z) {
  const { state, plot, side, extra, compact } = ctx;
  const u = state.units;
  let env;
  try { env = phaseEnvelope(sys, z); } catch (e) { throw new Error(friendly(e)); }
  const X = p => ({ x: tToDisplay(p.T_K, u), y: pToDisplay(p.P_kPa, u) });
  const dew = env.points.filter(p => p.branch === "dew"), bub = env.points.filter(p => p.branch === "bubble");
  // the bubble curve starts where the dew curve ends, so that the line is drawn without a gap at the critical point
  const bubLine = dew.length && bub.length ? [dew.at(-1), ...bub] : bub;
  const ex = measuredExample(ids, z);
  const mk = (p, label, shape, place) => (p ? { ...X(p), label, shape, place } : null);
  const series = [
    { name: "", label: false, color: "var(--fug-vap)", fill: "var(--fug-vap)", fillOpacity: 0.1, width: 0, segments: [{ points: env.points.map(X) }] },
    // (named in the legend: direct labels would sit on the line near the critical point)
    { name: "Dew", label: false, color: "var(--fug-vap)", segments: [{ points: dew.map(X) }] },
    { name: "Bubble", label: false, color: "var(--fug-liq)", segments: [{ points: bubLine.map(X) }] },
    { name: "", label: false, color: "var(--fug-fg)", segments: [],
      markers: [mk(env.critical, "Critical point", "open", "below"), mk(env.cricondenbar, "Cricondenbar", "dot"), mk(env.cricondentherm, "Cricondentherm", "dot")].filter(Boolean) },
    ...(ex ? [{ name: "", label: false, color: "var(--fug-fg)", segments: [], markers: ex.dew_points.map(([T_K, P_kPa]) => ({ ...X({ T_K, P_kPa }), shape: "cross" })) }] : []),
  ];
  const xs = env.points.map(p => tToDisplay(p.T_K, u)), span = Math.max(...xs) - Math.min(...xs) || 10;
  const [xLo, xHi] = [Math.min(...xs) - 0.04 * span, Math.max(...xs) + 0.06 * span];
  const read = h("div", { class: "fa-read" });
  const show = Tx => {
    const T = tFromDisplay(Tx, u);
    const dP = pressuresAt(dew, T), bP = pressuresAt(bubLine, T);
    const list = ps => (ps.length ? ps.map(P => `${fmtNum(pToDisplay(P, u), 4)} ${u.P}`).join(" and ") : "–");
    read.replaceChildren(h("div", { class: "fug-eyebrow" }, `At ${fmtShort(+Tx.toFixed(2))} ${tU(u)}`),
      h("div", { class: "fa-row" }, h("span", {}, dP.length > 1 ? "Dew points (upper: retrograde)" : "Dew point"), h("b", {}, list(dP))),
      h("div", { class: "fa-row" }, h("span", {}, "Bubble point"), h("b", {}, list(bP))),
      h("div", { class: "fug-sub" }, "Two phases inside the shaded region; liquid left of the bubble curve, vapour right of the dew curve and above the cricondenbar."));
    return [null, dP.map(P => pToDisplay(P, u)), bP.map(P => pToDisplay(P, u)), null, null];
  };
  const move = drawPlot(plot, { compact, series, x0: xLo, x1: xHi, xLabel: `T, ${tU(u)}`, yLabel: `P, ${u.P}`, show,
    aria: `Phase envelope of ${sys.names.join(", ")}, with its critical point` });
  plot.append(h("div", { class: "fug-legend" },
    h("span", { class: "fug-key", style: "color:var(--fug-vap)" }, h("i"), h("span", { style: "color:var(--fug-fg2)" }, "Dew curve")),
    h("span", { class: "fug-key", style: "color:var(--fug-liq)" }, h("i"), h("span", { style: "color:var(--fug-fg2)" }, "Bubble curve")),
    ex ? h("span", {}, `× measured dew points: ${ex.source}`) : null,
    h("span", {}, `Feed: ${ids.map((id, k) => `${nameOf(state, id)} ${fmtNum(z[k], 3)}`).join(", ")}`)));
  const pt = p => (p ? `${fmtTemp(p.T_K, u)}, ${fmtP(p.P_kPa, u)}` : "–");
  side.replaceChildren(kv([
    ["Critical point", pt(env.critical)], ["Cricondenbar", pt(env.cricondenbar)], ["Cricondentherm", pt(env.cricondentherm)],
  ]), ...env.notes.map(n => warning(n)),
  ex?.note ? h("div", { class: "fug-foot" }, ex.note) : h("span"),
  h("div", { class: "fug-foot" }, `${sys.info.equation}: the line is traced from a dew point at 50 kPa through the critical point (Michelsen's continuation), and ends at the bubble point at 50 kPa.`),
  read);
  move(tToDisplay(env.cricondentherm.T_K, u) - 0.15 * span);
  extra.append(bubbleDewCalculator(ctx, sys, ids), ...sourcesOf(ctx, sys));
  return { data: pairData(sys), export: () => ({
    title: `Phase envelope of ${listNames(sys.names)}`, file: `envelope ${ids.join(" ")}`,
    about: aboutRows(state, sys, [["Feed", ids.map((id, k) => `${nameOf(state, id)} ${fmtNum(z[k], 4)}`).join(", ") + " (mole fractions)"],
      ...(ex ? [["Measured dew points", `${ex.source} (shown on the chart, not in the tables)`]] : [])]),
    tables: envelopeTables({ names: sys.names, units: u, z, points: [], traced: env }),
  }) };
}

// ---------------------------------------------------------------------------------------
// Flash (proposal 0001, step 6): the feed flashed with the model of the Model group; a bar of
// the phase split, the stream table (feed and phases), CSV export; readouts and sources

const PHASE_COLOR = { vapour: "var(--fug-vap)", liquid: "var(--fug-liq)", solid: "var(--fug-muted)" };

/**
 * Save text as a file (save-file.js), or say why the page cannot. `copyLabel` names the fallback button, `instead` what
 * works in a page that cannot download; `bom` prefixes a byte-order mark (spreadsheets then read UTF-8, as °C).
 */
export function saveText(text, name, type, status, { copyLabel = "Copy CSV", bom = true, instead = `use ${copyLabel}` } = {}) {
  const say = t => { status.textContent = t; };
  try {
    return saveFile({ data: new Blob([(bom ? "\uFEFF" : "") + text], { type }), filename: name, say, instead,
      saved: `Saved ${name}. If nothing was downloaded, the page does not allow downloads: use ${copyLabel}.` });
  } catch (e) {
    say(`This page cannot save files (${e.message}); use ${copyLabel}.`);
    return Promise.resolve({ status: "failed" });
  }
}

/** Copy text to the clipboard, falling back to a selected text area the reader can copy from. */
export function copyText(text, status, box, { what = "CSV", done = "CSV copied: paste it into a spreadsheet." } = {}) {
  const fallback = () => {
    const ta = h("textarea", { class: "fa-csv-text", rows: 6, readonly: true, "aria-label": what });
    ta.value = text;
    box.replaceChildren(ta); ta.focus(); ta.select();
    status.textContent = `The clipboard is not available here: the ${what} is selected below, copy it with Ctrl+C (Cmd+C).`;
  };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => { status.textContent = done; }, fallback);
  else fallback();
}

function flashView(ctx) {
  const { state, plot, side, notes, below, extra } = ctx;
  const u = state.units, ids = state.components;
  let sys;
  try { sys = modelSystem(state, ids); } catch (e) { throw new Error(friendly(e)); }
  for (const k of sys.kind !== "eos" && onDefaults(sys) ? knownIssuesFor(sys.ids, sys.model) : []) {
    notes.append(warning(`${k.message} Reference: ${k.reference}.`, { title: `Known deviation (${modelName(k.model)}): ${summaryOf(k.message)}` }));
  }
  const { result: r, z } = runFlash(sys, state.flash);
  const names = sys.names, MW = ids.map(id => pure(id, own(state)).MW);
  const fu = state.flash.flowUnit;
  const flow = molarFlow(state.flash, z.reduce((a, v, i) => a + v * MW[i], 0));   // kmol/h
  const table = flashTable(r, { names, MW, z, units: u, flow, flowUnit: fu });
  const feedFlowText = `${fmtShort(state.flash.flow, 6)} ${fu}${fu === "kmol/h" ? "" : ` (${fmtShort(flow, 6)} kmol/h)`}`;
  const spec = FLASH_SPECS.find(f => f.id === state.flash.spec);
  const ml = isEosModel(state.model) ? (state.model === "PR" ? "Peng–Robinson" : "SRK")
    : `${state.model === "ideal" ? "Ideal solution" : modelName(state.model)}${state.vapour !== "ideal" ? ` with a ${state.vapour} vapour` : ""}`;

  // the phase split as one bar
  const bar = h("div", { class: "fa-split", role: "img", "aria-label": `Phase split: ${r.phases.map(p => `${phaseName(p)} ${fmtNum(p.fraction, 4)}`).join(", ")}` },
    ...r.phases.map((p, k) => h("div", { class: "fa-split-part" + (k ? " is-next" : ""), style: `flex:${Math.max(p.fraction, 0.002)};--c:${PHASE_COLOR[p.type]}` + (p.type === "liquid" && k > 1 ? ";--hatch:1" : ""),
      title: `${phaseName(p)}: ${fmtNum(p.fraction, 4)} of the feed` },
    p.fraction > 0.12 ? h("span", {}, `${phaseName(p)} ${fmtNum(100 * p.fraction, 3)} %`) : null)));

  // the stream table, compositions in the display basis (the CSV has both)
  const mass = state.basis === "mass";
  const fmtCell = (row, v) => {
    if (v == null) return "–";
    if (row.key === "T") return (+v.toFixed(3)).toString();
    if (row.key === "P") return fmtShort(v, 6);
    if (row.key === "h") return Math.round(v).toLocaleString("en-US").replace(/,/g, " ");
    if (row.key === "MW") return v.toFixed(3);
    if (row.key === "flow" || row.key === "mflow" || /^f\d/.test(row.key)) return fmtShort(v, 6);
    if (row.key.startsWith("w")) return (100 * v).toFixed(3);
    return v.toFixed(5);
  };
  const shownRows = table.rows.filter(row => !(mass ? row.key.startsWith("x") : row.key.startsWith("w")))
    .map(row => (row.key.startsWith("w") ? { ...row, label: row.label.replace("Mass fraction", "Mass"), unit: "wt %" } : row));
  const tableEl = h("div", { class: "fug-scroll" }, h("table", { class: "fa-table fa-stream" },
    h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Stream"), h("th", { scope: "col" }, "Unit"), ...table.columns.map(c => h("th", { scope: "col", class: "fug-num" }, c)))),
    h("tbody", {}, ...shownRows.map(row => h("tr", {}, h("th", { scope: "row" }, row.label), h("td", {}, row.unit),
      ...row.values.map(v => h("td", { class: "fug-num" }, fmtCell(row, v))))))));

  const summary = [
    ["Temperature", +tToDisplay(r.T, u).toFixed(4), tU(u)], ["Pressure", +pToDisplay(r.P, u).toPrecision(8), u.P], ["Vapour fraction", r.VF, "mol/mol"],
    ["Enthalpy of the outlet", r.H_J_mol, "J/mol of feed"],
    ...(r.duty_J_mol != null ? [["Heat duty Q", r.duty_J_mol, "J/mol of feed"], ["Heat duty Q", dutyKW(r.duty_J_mol, flow), `kW at ${feedFlowText} of feed`]] : []),
    ["Feed flow", state.flash.flow, fu], ...(fu === "kmol/h" ? [] : [["Feed molar flow", flow, "kmol/h"]]),
  ];
  const meta = {
    title: names.join(", "), model: ml, spec: `${spec.title}: ${JSON.stringify(state.flash.spec === "PH" ? { P_kPa: r.P, Q_J_mol: state.flash.Q_J_mol, feed: { T_K: state.flash.feedT_K, P_kPa: state.flash.feedP_kPa } } : { TP: { T_K: r.T, P_kPa: r.P }, PVF: { P_kPa: r.P, VF: state.flash.VF }, TVF: { T_K: r.T, VF: state.flash.VF } }[state.flash.spec])}`,
    summary, version: pkg.version,
    sources: (r.sources ?? []).map(s => `${s.pair ? s.pair.join(" + ") + ": " : ""}${s.set ? `set ${s.set}, ` : ""}${s.tier ?? ""}${s.source ? `; ${s.source}` : ""}`),
  };
  const csv = flashCsv(table, meta);
  const status = h("div", { class: "fug-foot", "aria-live": "polite" }), csvBox = h("div");
  const file = `chepta-flash-${ids.join("-")}.csv`;
  const tools = h("div", { class: "fa-in-actions" },
    h("button", { type: "button", class: "fa-mini", "data-fk": "csv-save", on: { click: () => saveText(csv, file, "text/csv;charset=utf-8", status) } }, icon("download", 15), "Download CSV"),
    h("button", { type: "button", class: "fa-mini", "data-fk": "csv-copy", on: { click: () => copyText(csv, status, csvBox) } }, icon("copy", 15), "Copy CSV"));

  const eyebrow = h("div", { class: "fug-eyebrow" }, `${r.phases.length === 1 ? `One phase: ${phaseName(r.phases[0]).toLowerCase()}` : `${r.phases.length} phases`} at ${fmtTemp(r.T, u, 2)} and ${fmtP(r.P, u)}`);
  const foot = h("div", { class: "fug-foot" }, `Enthalpy reference: each component as an ideal gas at 298.15 K (h = 0); the heat duty does not depend on it. Compositions in ${mass ? "wt %" : "mole fractions"}; the CSV has both, and the model, specification and sources.`);
  // the new layout (proposal 0021, step 2): the split on the Plot tab, the stream table and its downloads on the Table tab
  if (ctx.tabs) {
    plot.replaceChildren(h("div", { class: "fa-flash" }, eyebrow, bar));
    ctx.tabs.table.append(h("div", { class: "fa-flash" }, h("div", { class: "fug-eyebrow" }, "Streams"), tools, status, csvBox, tableEl, foot));
  } else plot.replaceChildren(h("div", { class: "fa-flash" }, eyebrow, bar, tableEl, tools, status, csvBox, foot));

  side.replaceChildren(
    h("div", {}, h("div", { class: "fug-eyebrow" }, "Vapour fraction"), h("div", { class: "fug-big" }, fmtNum(r.VF, 4))),
    h("div", { class: "fug-sub" }, r.phases.map(p => `${phaseName(p)} ${fmtNum(p.fraction, 4)}`).join(" · ")),
    kv([
      ["Temperature", fmtTemp(r.T, u, 3)], ["Pressure", fmtP(r.P, u)],
      ["Outlet enthalpy", r.H_J_mol == null ? null : Math.round(r.H_J_mol).toString(), "J/mol"],
      r.feed ? ["Feed enthalpy", Math.round(r.feed.H_J_mol).toString(), "J/mol"] : null,
      r.duty_J_mol != null ? ["Heat duty Q", Math.round(r.duty_J_mol).toString(), "J/mol of feed"] : null,
      r.duty_J_mol != null ? ["Heat duty Q", fmtShort(dutyKW(r.duty_J_mol, flow), 5), `kW at ${feedFlowText}`] : null,
      ["Iterations", String(r.iterations)],
    ]),
    ...(r.warnings ?? []).map(w => warning(w)),
    h("div", { class: "fug-foot" }, spec.hint));
  extra.append(...sourcesOf(ctx, sys));
  // the stream table as a record for project files (src/ui/project.js), each row with its unit
  const record = { columns: table.columns, rows: table.rows.map(r => ({ key: r.key, label: r.label, unit: r.unit, values: r.values })),
    summary: meta.summary.map(([label, value, unit]) => ({ label, value, unit })), model: meta.model, spec: meta.spec, sources: meta.sources };
  return { data: pairData(sys), record: { flash: record }, export: () => ({
    title: `${spec.title} flash of ${listNames(names)}`, file: `flash ${ids.join(" ")}`,
    about: [...aboutRows(state, sys), ["Specification", meta.spec], ["Enthalpy reference", "each component as an ideal gas at 298.15 K (h = 0)"]],
    tables: flashTables({ table, summary }),
  }) };
}

// ---------------------------------------------------------------------------------------
// Heat exchanger (proposal 0013, steps 2 and 8): pre-sizing by zones, or rating a given area (src/units/heat-exchange.js); the inputs: hx-view.js

const tubeFolds = new Set();
const ARR = { counterflow: "counterflow", cocurrent: "cocurrent", "shell-and-tube": "shell and tube", "crossflow-unmixed": "crossflow" };

function hxView(ctx) {
  const { state, plot, side, notes, below, extra, compact, ui } = ctx;
  const u = state.units, hx = state.hx ?? HX_DEFAULTS, two = hx.mode === "two";
  // a utility exchanger: the workspace's components and model; a process exchanger: each stream its own system
  const setups = two ? hxSetups(state) : null;
  const streamSys = st => { const sub = { ...state, vapour: st.vapour, mixing: st.mixing }; return system({ components: st.ids, model: st.model, ...setsFor(sub, st.model) }); };
  let sys, systems = {};
  try {
    if (two) { systems = { hot: streamSys(setups.hot), cold: streamSys(setups.cold) }; sys = systems.hot; }
    else sys = modelSystem(state, state.components);
  } catch (e) { throw new Error(friendly(e)); }
  const ids = two ? [...new Set([...setups.hot.ids, ...setups.cold.ids])] : state.components;
  let calc;
  try { calc = hxCalc(sys, hx, systems); } catch (e) { throw new Error(friendly(e)); }
  const { result: r, electric, wall } = calc;
  // the last design, which Rating starts from (its area and the utility's flow; U from the same settings)
  if (ui && r && !r.rating && r.area_m2 > 0) {
    const util = r.hot.kind !== "process" ? r.hot : r.cold.kind !== "process" ? r.cold : null;
    ui.hxDesign = { ...(r.tubes ? { length_m: +r.tubes.length_m.toPrecision(6) } : {}), area_m2: +r.area_m2.toPrecision(6), flow_kg_h: util?.flow_kg_h > 0 ? +util.flow_kg_h.toPrecision(6) : null };
  }
  const T = K => +tToDisplay(K, u).toFixed(2);
  const wallRows = wall ? [["Minimum wall thickness", fmtShort(wall.t_mm, 4), "mm"], ["of which for the pressure", fmtShort(wall.t_pressure_mm, 4), "mm"]] : [];
  if (electric) {
    plot.replaceChildren(h("div", { class: "fa-flash" }, h("div", { class: "fug-eyebrow" }, "Electric heating"),
      h("div", { class: "fug-big" }, `${fmtShort(electric.power_kW, 5)} kW`),
      h("p", { class: "fug-foot" }, `The power is the duty: the process stream to ${fmtTemp(electric.outlet.T_K, u, 2)}. Electric heating has no heat-transfer area to size.`)));
    side.replaceChildren(kv([["Power", fmtShort(electric.power_kW, 5), "kW"], ["Outlet", fmtTemp(electric.outlet.T_K, u, 2)], ...wallRows]));
    return { data: "Electric heating: no area" };
  }
  // the temperature-heat diagram: heat moved from the hot inlet (x), both sides' temperatures (y)
  const pts = side_ => [...r.zones.map(z => ({ x: z.q0_kW, y: tToDisplay(side_ === "hot" ? z.Th0_K : z.Tc0_K, u) })),
    { x: r.duty_kW, y: tToDisplay(side_ === "hot" ? r.zones.at(-1).Th1_K : r.zones.at(-1).Tc1_K, u) }];
  const series = [{ name: "Hot", color: "var(--fug-vap)", segments: [{ points: pts("hot") }] }, { name: "Cold", color: "var(--fug-liq)", segments: [{ points: pts("cold") }] }];
  const read = h("div", { class: "fa-read" });
  const interp = (list, x) => { for (let i = 1; i < list.length; i++) if (x <= list[i].x + 1e-12) { const a = list[i - 1], b = list[i]; return a.y + (b.y - a.y) * (b.x === a.x ? 0 : (x - a.x) / (b.x - a.x)); } return list.at(-1).y; };
  const show = x => {
    const vals = series.map(sr => interp(sr.segments[0].points, x));
    read.replaceChildren(h("div", { class: "fug-eyebrow" }, `${fmtShort(x, 4)} kW from the hot inlet`),
      h("div", { class: "fa-row" }, h("span", {}, "Hot side"), h("b", {}, `${fmtShort(vals[0], 5)} ${tU(u)}`)),
      h("div", { class: "fa-row" }, h("span", {}, "Cold side"), h("b", {}, `${fmtShort(vals[1], 5)} ${tU(u)}`)),
      h("div", { class: "fa-row" }, h("span", {}, "Difference"), h("b", {}, `${fmtShort(vals[0] - vals[1], 4)} K`)));
    return vals;
  };
  const move = drawPlot(plot, { compact, series, x0: 0, x1: r.duty_kW, xLabel: "Heat exchanged, kW", yLabel: `T, ${tU(u)}`, show,
    aria: "Temperature-heat diagram of the two sides of the exchanger" });
  plot.append(h("div", { class: "fug-legend" },
    h("span", { class: "fug-key", style: "color:var(--fug-vap)" }, h("i"), h("span", { style: "color:var(--fug-fg2)" }, "Hot side")),
    h("span", { class: "fug-key", style: "color:var(--fug-liq)" }, h("i"), h("span", { style: "color:var(--fug-fg2)" }, `Cold side (${ARR[r.arrangement]})`)),
    h("span", {}, `${r.zones.length} zones; smallest difference ${fmtShort(r.dT_min_K, 4)} K at ${fmtShort(r.pinch.q_kW, 4)} kW`)));
  const util = r.hot.kind !== "process" ? r.hot : r.cold.kind !== "process" ? r.cold : null;
  // (replaceChildren writes null as text: the rows that do not apply are left out)
  side.replaceChildren(...[
    // rating: the duty is the answer, the area is given
    r.rating ? h("div", {}, h("div", { class: "fug-eyebrow" }, "Duty"), h("div", { class: "fug-big" }, `${fmtShort(r.duty_kW, 5)} kW`))
      : h("div", {}, h("div", { class: "fug-eyebrow" }, "Area"), h("div", { class: "fug-big" }, r.area_m2 == null ? "–" : `${fmtShort(r.area_m2, 4)} m²`)),
    kv([
      r.rating ? ["Area (given)", fmtShort(r.rating.area_m2, 5), "m²"] : ["Duty", fmtShort(r.duty_kW, 5), "kW"],
      r.rating ? ["Effectiveness", fmtShort(r.rating.effectiveness, 4)] : null,
      r.rating ? ["Largest duty of these inlets", fmtShort(r.rating.duty_max_kW, 5), "kW"] : null,
      ["U", r.U_W_m2K == null ? null : fmtShort(r.U_W_m2K, 4), "W/(m² K)"],
      ["UA", fmtShort(r.UA_kW_K, 5), "kW/K"],
      ["Mean ΔT (Q / UA)", fmtShort(r.dT_mean_K, 4), "K"],
      ["Smallest ΔT", fmtShort(r.dT_min_K, 4), "K"],
      r.arrangement === "shell-and-tube" || r.arrangement === "crossflow-unmixed" ? ["LMTD correction F", r.F.toFixed(3)] : null,
      ["Hot side", `${T(r.hot.T_in_K)} → ${T(r.hot.T_out_K)}`, tU(u)],
      ["Cold side", `${T(r.cold.T_in_K)} → ${T(r.cold.T_out_K)}`, tU(u)],
      util?.flow_kg_h != null ? ["Utility", fmtShort(util.flow_kg_h, 5), "kg/h"] : null,
      ...wallRows,
    ]),
    r.tubes ? kv(tubeRows(r.tubes, !!r.rating)) : null,
    r.tubes ? tubePanel(r.tubes, { rated: !!r.rating, open: tubeFolds, id: "hx" }) : null,
    ...(r.tubes?.warnings ?? []).map(w => warning(w.message)),
    r.U_how ? h("div", { class: "fug-foot" }, `U: ${r.U_how}`) : null,
    util ? h("div", { class: "fug-foot" }, `Utility: ${util.describe}.`) : null,
    r.rating ? h("div", { class: "fug-foot" }, r.rating.summary) : null,
    ...r.notes.filter(n => !r.tubes?.notes.includes(n) && !(r.tubes && n.startsWith("U ="))).map(n => warning(n)),
    hx.wall.S_MPa == null ? h("div", { class: "fug-foot" }, "Wall thickness: give the allowable stress in Inputs.") : wall ? h("div", { class: "fug-foot" }, `Wall: ${wall.method}.`) : null,
    read].filter(Boolean));
  move(r.duty_kW / 2);
  // the zones as a table, with the exports
  const tables = hxTables(r, { tFmt: K => T(K), tUnit: tU(u) });
  const tb = tables[0];
  below.replaceChildren(h("div", { class: "fs-tables" }, h("h3", {}, tb.title),
    h("div", { class: "fug-scroll" }, h("table", { class: "fa-table" },
      h("thead", {}, h("tr", {}, ...tb.columns.map(c => h("th", { scope: "col", class: "fug-num fa-th2" }, c.label, c.unit ? h("span", { class: "fa-th-unit" }, c.unit) : null)))),
      h("tbody", {}, ...tb.rows.map(row => h("tr", {}, ...row.map(v => h("td", { class: "fug-num" }, v == null ? "–" : fmtShort(v, 5)))))))),
    h("p", { class: "fug-foot" }, `${r.rating ? "Rating: the duty at which the zone areas add up to the area given, by the zone model of pre-sizing" : "Pre-sizing"}: Lienhard and Lienhard, A Heat Transfer Textbook, 6th ed. (2024), sections 3.2-3.3, and Tables 1.1, 2.2, 2.3, A.1 for U. Each side's temperature comes from its own curve (a P-H flash of the process stream, or IAPWS-IF97 for steam and water).`)));
  extra.append(...(two ? [...sourcesOf(ctx, systems.hot), ...sourcesOf(ctx, systems.cold)] : sourcesOf(ctx, sys)));
  const about = two
    ? [...aboutRows(state, systems.hot).map(([k, v]) => [`Hot stream: ${k}`, v]), ...aboutRows(state, systems.cold).map(([k, v]) => [`Cold stream: ${k}`, v])]
    : aboutRows(state, sys);
  return { data: r.area_m2 == null ? `Duty ${fmtShort(r.duty_kW, 4)} kW` : `Area ${fmtShort(r.area_m2, 4)} m², duty ${fmtShort(r.duty_kW, 4)} kW`, export: () => ({
    title: two ? `Process exchanger: ${listNames(systems.hot.names)} against ${listNames(systems.cold.names)}` : `Heat exchanger: ${listNames(sys.names)}`, file: `heat exchanger ${ids.join(" ")}`,
    about: [...about, ...(r.rating ? [["Calculation", `Rating: ${fmtShort(r.rating.area_m2, 6)} m² given; effectiveness ${fmtShort(r.rating.effectiveness, 5)}`]] : []), ["Arrangement", `${ARR[r.arrangement]}${r.shells ? `, ${r.shells} shell(s)` : ""}`], ["Duty", `${fmtShort(r.duty_kW, 6)} kW`],
      ["Area", r.area_m2 == null ? "no U given" : `${fmtShort(r.area_m2, 6)} m²`], ["U", r.U_how ?? "–"], ...(util ? [["Utility", util.describe]] : []),
      ...(wall ? [["Minimum wall thickness", `${fmtShort(wall.t_mm, 5)} mm (${wall.method})`]] : [])],
    tables,
  }) };
}

// ---------------------------------------------------------------------------------------
// Pipe (proposal 0020): single-phase flow in a pipe of its own (src/units/pipe.js); the inputs: pipe-view.js

function pipeView(ctx) {
  const { state, plot, side, below, extra, compact } = ctx;
  const u = state.units, p = state.pipe ?? PIPE_DEFAULTS;
  let sys;
  try { sys = modelSystem(state, state.components); } catch (e) { throw new Error(friendly(e)); }
  const calc = pipeCalc(sys, p);
  const P = kPa => pToDisplay(kPa, u);
  if (!calc.ok) {
    // a refusal (UI_GUIDE section 5): amber, why and what to change, as the engine says it
    plot.replaceChildren(h("div", { class: "fa-need is-compact", role: "status" },
      warning(calc.refused.message, { title: `The pipe is refused: ${calc.refused.message.replace(/^Pipe: /, "")}` })));
    side.replaceChildren(h("div", { class: "fa-empty" }, "No results: the pipe was refused for the reason shown on the canvas. Change the inputs it names."));
    extra.append(...sourcesOf(ctx, sys));
    return { data: "Refused" };
  }
  const r = calc.result, st = r.state, prof = r.profile;
  // the pressure along the pipe
  const pts = prof.map(n => ({ x: n.x_m, y: P(n.P_kPa) }));
  const series = [{ name: "Pressure", color: st.phase === "vapour" ? "var(--fug-vap)" : "var(--fug-liq)", segments: [{ points: pts }] }];
  const read = h("div", { class: "fa-read" });
  const at = x => {
    for (let i = 1; i < prof.length; i++) if (x <= prof[i].x_m + 1e-12) {
      const a = prof[i - 1], b = prof[i], t = b.x_m === a.x_m ? 0 : (x - a.x_m) / (b.x_m - a.x_m);
      return { P: a.P_kPa + (b.P_kPa - a.P_kPa) * t, T: a.T_K + (b.T_K - a.T_K) * t, v: a.velocity_m_s + (b.velocity_m_s - a.velocity_m_s) * t };
    }
    const l = prof.at(-1); return { P: l.P_kPa, T: l.T_K, v: l.velocity_m_s };
  };
  const show = x => {
    const q = at(x);
    read.replaceChildren(h("div", { class: "fug-eyebrow" }, `${fmtShort(x, 4)} m along the pipe`),
      h("div", { class: "fa-row" }, h("span", {}, "Pressure"), h("b", {}, `${fmtShort(P(q.P), 6)} ${u.P}`)),
      h("div", { class: "fa-row" }, h("span", {}, "Temperature"), h("b", {}, fmtTemp(q.T, u, 2))),
      h("div", { class: "fa-row" }, h("span", {}, "Velocity"), h("b", {}, `${fmtShort(q.v, 4)} m/s`)));
    return [P(q.P)];
  };
  const move = drawPlot(plot, { compact, series, x0: 0, x1: st.length_m, xLabel: "Distance along the pipe, m", yLabel: `P, ${u.P}`, show,
    aria: "Pressure along the pipe" });
  plot.append(h("div", { class: "fug-legend" },
    h("span", { class: "fug-key", style: `color:${series[0].color}` }, h("i"), h("span", { style: "color:var(--fug-fg2)" }, `Pressure (${st.phase === "vapour" ? "gas" : "liquid"})`)),
    h("span", {}, `${st.segments} segments; ${regimeText(st.regime)} flow`)));
  const pct = x => (x == null ? null : `${(100 * x).toFixed(1)} %`);
  const split = pressureSplit(st);
  side.replaceChildren(...[
    h("div", {}, h("div", { class: "fug-eyebrow" }, "Pressure drop"), h("div", { class: "fug-big" }, `${fmtShort(pToDisplay(st.dP_kPa, u), 5)} ${u.P}`)),
    h("table", { class: "fa-kv" }, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Part"), h("th", { scope: "col", class: "fug-num" }, u.P), h("th", { scope: "col", class: "fug-num" }, "Share"))),
      h("tbody", {}, ...split.map(([k, v, sh]) => h("tr", {}, h("th", { scope: "row" }, k), h("td", { class: "fug-num" }, fmtShort(pToDisplay(Math.abs(v) < 1e-9 * Math.max(1, Math.abs(st.dP_kPa)) ? 0 : v, u), 5)),
        h("td", { class: "fug-num" }, pct(sh) ?? "–"))))),
    kv([
      ["Outlet pressure", fmtShort(P(st.P_out_kPa), 6), u.P],
      ["Outlet temperature", fmtTemp(st.T_out_K, u, 2)],
      ["Velocity, inlet → outlet", `${fmtShort(st.velocity_in_m_s, 4)} → ${fmtShort(st.velocity_out_m_s, 4)}`, "m/s"],
      ["Reynolds number, inlet → outlet", `${fmtShort(st.Re_in, 4)} → ${fmtShort(st.Re_out, 4)}`],
      ["Friction factor (Darcy), inlet → outlet", `${fmtShort(st.friction_factor_in, 4)} → ${fmtShort(st.friction_factor_out, 4)}`],
      ["Regime", regimeText(st.regime)],
      ["Density, inlet → outlet", `${fmtShort(st.rho_in_kg_m3, 5)} → ${fmtShort(st.rho_out_kg_m3, 5)}`, "kg/m³"],
      ["Mass flux", fmtShort(st.mass_flux_kg_m2s, 5), "kg/(m² s)"],
      st.heat !== "adiabatic" ? ["Heat in (negative: lost)", fmtShort(st.heat_kW, 5), "kW"] : null,
      st.fittings.list.length ? ["Fittings: K, Leq/D", `${fmtShort(st.fittings.K, 4)}, ${fmtShort(st.fittings.L_D, 4)}`] : null,
    ]),
    ...(r.warnings ?? []).map(w => warning(w.message)),
    ...(r.notes ?? []).map(n => h("div", { class: "fug-foot" }, n)),
    h("div", { class: "fug-foot" }, "Model predictions, not measurements. The pressure drop is split as -dP = f (dx/D) G²/(2ρ) + (K + f Leq/D) G²/(2ρ) + ρ g dz + G² d(1/ρ) (Bar-Meir, eq. 9.9; DOE-HDBK-1012/3-92, HT-03)."),
    read].filter(Boolean));
  move(st.length_m / 2);
  const tables = pipeTables(r, { tFmt: K => +tToDisplay(K, u).toFixed(3), tUnit: tU(u), pFmt: kPa => P(kPa), pUnit: u.P });
  const tb = tables[0];
  // the same decimals down a column (UI_GUIDE, Tables): five significant figures of the column's largest value
  const colFmt = tb.columns.map((_, j) => {
    const big = Math.max(...tb.rows.map(row => Math.abs(row[j] ?? 0)));
    const d = big > 0 ? Math.min(8, Math.max(0, 4 - Math.floor(Math.log10(big)))) : 0;
    return v => { const t = v.toFixed(d); return Number(t) === 0 ? (0).toFixed(d) : t; };
  });
  below.replaceChildren(h("div", { class: "fs-tables" }, h("h3", {}, tb.title),
    h("div", { class: "fug-scroll" }, h("table", { class: "fa-table" },
      h("thead", {}, h("tr", {}, ...tb.columns.map(c => h("th", { scope: "col", class: "fug-num fa-th2" }, c.label, c.unit ? h("span", { class: "fa-th-unit" }, c.unit) : null)))),
      h("tbody", {}, ...tb.rows.map(row => h("tr", {}, ...row.map((v, j) => h("td", { class: "fug-num" }, v == null ? "–" : colFmt[j](v)))))))),
    h("p", { class: "fug-foot" }, "Friction: 64/Re below Re 2000, Colebrook above 3500, Churchill (1977) between (DOE-HDBK-1012/3-92 p. 19; Cimbala, ME 320 Lecture 21). The properties of each segment are the mean of its two ends; the outlet is a P-H flash at the inlet enthalpy plus the heat.")));
  extra.append(...sourcesOf(ctx, sys));
  return { data: `ΔP ${fmtShort(st.dP_kPa, 4)} kPa`, export: () => ({
    title: `Pipe: ${listNames(sys.names)}`, file: `pipe ${state.components.join(" ")}`,
    about: [...aboutRows(state, sys), ["Pipe", `${fmtShort(st.length_m, 6)} m long, ${fmtShort(st.diameter_m * 1000, 6)} mm inner diameter, roughness ${fmtShort(st.roughness_m * 1000, 4)} mm, elevation ${fmtShort(st.elevation_m, 5)} m`],
      ["Heat", st.heat], ["Pressure drop", `${fmtShort(st.dP_kPa, 6)} kPa (friction ${fmtShort(st.dP_friction_kPa, 5)}, fittings ${fmtShort(st.dP_fittings_kPa, 5)}, elevation ${fmtShort(st.dP_elevation_kPa, 5)}, acceleration ${fmtShort(st.dP_acceleration_kPa, 5)})`],
      ["Regime", regimeText(st.regime)]],
    tables,
  }) };
}

// ---------------------------------------------------------------------------------------
// Gas solubility: Henry's law for the chosen gas and solvent

function henryView(ctx) {
  const { state, plot, side, extra, compact } = ctx;
  const u = state.units, p = state.henryP_kPa, Tset = state.henryT_K;
  const { gas, solvent } = state.inputs.henry;
  const solventName = nameOf(state, solvent);
  const others = state.compareGases ? HENRY_PAIRS.filter(q => q.solvent === solvent && q.gas !== gas).map(q => q.gas) : [];
  const gases = [gas, ...others].map(id => ({ id, info: henryInfo(id, solvent) }));
  const drawnGases = [];
  const series = gases.map((g, i) => {
    const temps = linspace(g.info.Tmin_K, g.info.Tmax_K, 90);
    drawnGases.push({ name: nameOf(state, g.id), points: temps.map(T => ({ T, x: gasSolubility(g.id, T, p, solvent), H: henry(g.id, solvent, T) })) });
    const pts = drawnGases[i].points.map(d => ({ x: tToDisplay(d.T, u), y: d.x }));
    return { name: nameOf(state, g.id), color: SERIES(i), width: i === 0 && gases.length > 1 ? 2.6 : undefined, segments: [{ points: pts }] };
  });
  const x0 = tToDisplay(Math.min(...gases.map(g => g.info.Tmin_K)), u), x1 = tToDisplay(Math.max(...gases.map(g => g.info.Tmax_K)), u);

  // the result at the chosen conditions
  const result = h("div", { class: "fa-result-card" });
  try {
    const H = henry(gas, solvent, Tset), x = gasSolubility(gas, Tset, p, solvent);
    const ratio = x / (1 - x) * pure(gas, own(state)).MW / pure(solvent, own(state)).MW * 1e6; // mg of gas per kg of solvent
    result.append(
      h("div", { class: "fug-eyebrow" }, `${nameOf(state, gas)} in ${solventName.toLowerCase()} at ${fmtTemp(Tset, u)}, ${fmtP(p, u)}`),
      h("div", { class: "fa-result-main" }, h("span", {}, "Mole fraction x"), h("b", { class: "fug-big" }, fmtNum(x, 4))),
      kv([["Henry's constant H", fmtNum(pToDisplay(H, u), 4), u.P], ["Mass ratio", fmtNum(ratio, 4), `mg per kg ${solventName.toLowerCase()}`]]),
      h("div", { class: "fug-foot" }, `x = p / H, valid for dilute solutions. Mass ratio = x / (1 − x) × M gas / M ${solventName.toLowerCase()}.`));
  } catch (e) {
    result.append(h("div", { class: "fug-eyebrow" }, `${nameOf(state, gas)} in ${solventName.toLowerCase()}`),
      warning(e.message, { attrs: { role: "alert" } }),
      h("div", { class: "fug-foot" }, `Change the temperature in the inputs: the equation is valid from ${fmtTemp(info0(gases).Tmin_K, u, 1)} to ${fmtTemp(info0(gases).Tmax_K, u, 1)}.`));
  }

  const read = h("div", { class: "fa-read" });
  const show = Tx => {
    const T = tFromDisplay(Tx, u);
    const vals = gases.map(g => (T >= g.info.Tmin_K && T <= g.info.Tmax_K ? gasSolubility(g.id, T, p, solvent) : null));
    read.replaceChildren(h("div", { class: "fug-eyebrow" }, `On the curve${gases.length > 1 ? "s" : ""}: mole fraction at ${fmtShort(+Tx.toFixed(2))} ${tU(u)}`),
      ...gases.map((g, i) => h("div", { class: "fa-row" }, h("span", {}, h("span", { class: "sw", style: `border-color:${SERIES(i)}` }), nameOf(state, g.id)),
        h("b", { class: "fug-num" }, vals[i] == null ? "outside range" : fmtNum(vals[i], 3)))));
    return vals;
  };
  const move = drawPlot(plot, { compact, series, x0, x1, log: true, xLabel: `T, ${tU(u)}`, yLabel: "x gas (mole fraction)", show,
    aria: `Solubility of ${gases.map(g => nameOf(state, g.id)).join(", ")} in ${solventName.toLowerCase()} against temperature` });
  plot.append(h("div", { class: "fug-legend" }, `Each curve spans the validity range of its equation. Gas partial pressure ${fmtP(p, u)}; x = p / H, valid for dilute solutions.`));
  side.replaceChildren(result, read);
  move(Math.min(x1, Math.max(x0, tToDisplay(Tset, u))));

  return { data: tierSummary(tierCounts(gases.map(g => ({ tier: g.info.tier }))), "gas", "gases"), export: () => ({
    title: `Solubility of ${listNames(drawnGases.map(g => g.name))} in ${solventName.toLowerCase()}`, file: `solubility ${[gas, ...others].join(" ")} ${solvent}`,
    about: [["Gas partial pressure", fmtP(p, u)], ["Model", "Henry's law, x = p / H (dilute solutions)"],
      ...gases.map(g => [`${nameOf(state, g.id)} in ${solventName.toLowerCase()}`, `${g.info.tier}; ${g.info.source}; valid ${fmtTemp(g.info.Tmin_K, u, 1)} to ${fmtTemp(g.info.Tmax_K, u, 1)}`])],
    tables: henryTables({ units: u, solvent: solventName, p_kPa: p, gases: drawnGases }),
  }) };
}
const info0 = gases => gases[0].info;

// ---------------------------------------------------------------------------------------
// Solids (proposal 0007, step 4): the solubility of a pure solid, and the solid-liquid diagram of a binary

/**
 * The system of a solid view: the model of the Model group, or the ideal solution where the pair has no parameters
 * for it (most solid-solvent pairs: none are fitted yet), with the reason to show.
 */
function sleSystem(state, ids) {
  try { return { sys: system({ components: ids, model: state.model, ...setsFor(state, state.model) }), note: null }; } catch (e) {
    if (e.code !== "MISSING_DATA" || state.model === "ideal") throw e;
    return { sys: system({ components: ids, model: "ideal", ...own(state) }),
      note: `No ${modelName(state.model)} parameters for ${ids.map(nameOf).join(" + ")} (none fitted to solid-liquid or vapour-liquid data yet): this shows the ideal solubility (γ = 1), which can be far off for chemically different components.` };
  }
}

const meltText = (f, u) => `${fmtTemp(f.Tm_K, u)}, ΔH_fus ${fmtShort(f.Hfus_J_mol / 1000, 4)} kJ/mol`;


function solidView(ctx) {
  const { state, plot, side, notes, extra, compact } = ctx;
  const u = state.units, [solid, solvent] = state.components;
  const { sys, note } = sleSystem(state, [solid, solvent]);
  if (note) notes.append(warning(note, { attrs: { role: "note" } }));
  const f = sys.fusion[0], fs = sys.fusion[1];
  const MW = [pure(solid, own(state)).MW, pure(solvent, own(state)).MW];
  const unit = SOLID_UNITS.find(su => su.id === state.solidUnit) ?? SOLID_UNITS[0];
  // the solvent's liquid density (g/L): only for "g per L of solvent"; null where its correlation has no value
  const rho = T => { try { return pure(solvent, own(state)).property("liquidDensity", T); } catch { return null; } };
  const conv = (x, T, id = unit.id) => {
    if (id === "gL") { const r = rho(T); return r == null ? null : solidIn(id, x, MW, r); }
    return solidIn(id, x, MW);
  };
  // per gram of solvent the amount grows without limit at the melting point (x -> 1): those curves stop at x = XMAX
  const ratio = unit.id === "g100g" || unit.id === "gL", XMAX = 0.9;
  // from the solvent's melting point (it freezes below), or 150 K below the solid's, up to just below T_m
  const T1 = f.Tm_K - 0.05, T0 = Math.min(T1 - 5, Math.max(f.Tm_K - 150, fs ? fs.Tm_K + 0.5 : 0, 0.5 * f.Tm_K));
  const pts = [], ideal = [], raw = [], reasons = new Map();
  let splits = false, cut = false, noRho = false;
  const add = (list, x, T) => {
    if (ratio && x > XMAX) { cut = true; return; }
    const y = conv(x, T);
    if (y == null) { noRho = true; return; }
    list.push({ x: tToDisplay(T, u), y });
  };
  for (const T of linspace(T0, T1, 90)) {
    try {
      const r = sys.solidSolubility(0, T);
      add(pts, r.xSolute, T); add(ideal, r.xIdeal, T);
      const shown = x => (ratio && x > XMAX ? null : conv(x, T));
      raw.push({ T, x: r.xSolute, y: shown(r.xSolute), xIdeal: r.xIdeal, yIdeal: shown(r.xIdeal), gamma: r.gamma });
      splits ||= r.splits;
    } catch (e) { addReason(reasons, e.message); }
  }
  const series = [{ name: sys.model === "ideal" ? "ideal" : modelName(sys.model), color: SERIES(0), segments: [{ points: pts }] }];
  if (sys.model !== "ideal") series.push({ name: "ideal", color: "var(--fug-muted)", dash: "5 4", segments: [{ points: ideal }] });
  if (splits) notes.append(warning(`The ${modelName(sys.model)} model splits the liquid into two phases at some temperatures: the solvent-rich solubility is drawn there; a liquid-liquid check is needed.`, { attrs: { role: "note" } }));
  if (noRho) notes.append(warning(`No liquid density of ${nameOf(state, solvent).toLowerCase()} at some of these temperatures (outside its correlation): g/L is not drawn there. g/100 g needs no density.`, { attrs: { role: "note" } }));
  const gap = gapNote(reasons, "solubility");
  if (gap) notes.append(gap);

  // the result at the chosen temperature, in every unit
  const result = h("div", { class: "fa-result-card" });
  const T = state.sleT_K;
  result.append(h("div", { class: "fug-eyebrow" }, `${nameOf(state, solid)} in ${nameOf(state, solvent).toLowerCase()} at ${fmtTemp(T, u)}`));
  try {
    const r = sys.solidSolubility(0, T);
    const val = (x, id) => { const y = conv(x, T, id); return y == null ? "–" : fmtNum(y, 4); };
    const rhoT = rho(T);
    const rows = [["Mole fraction x", val(r.xSolute, "mole")], ["Mass fraction", val(r.xSolute, "mass"), "wt %"],
      ["Per 100 g of solvent", val(r.xSolute, "g100g"), "g"],
      ["Per litre of solvent", val(r.xSolute, "gL"), rhoT == null ? "g (no solvent density at this T)" : `g (solvent ${fmtNum(rhoT, 4)} kg/m³)`]];
    const main = rows[SOLID_UNITS.indexOf(unit)];
    result.append(
      h("div", { class: "fa-result-main" }, h("span", {}, unit.title), h("b", { class: "fug-big" }, `${main[1]}${unit.id === "mole" ? "" : ` ${unit.id === "mass" ? "%" : unit.id === "gL" ? "g/L" : "g"}`}`)),
      kv([...rows.filter(row => row !== main),
        ["Activity coefficient γ", fmtNum(r.gamma, 4)],
        ["Ideal solubility", val(r.xIdeal, unit.id), unit.axis],
        ["Melting point of the solid", meltText(f, u)]]),
      ...r.notes.filter(n => !/ΔCp/.test(n)).map(n => warning(n)),
      h("div", { class: "fug-foot" }, `x is the mole fraction of ${nameOf(state, solid).toLowerCase()} in the saturated solution (moles of dissolved solid per mole of solution), not the share of the solid that dissolves: x = 0.5 is one mole of solid per mole of solvent. At the melting point x reaches 1: the molten solid mixes with the solvent in any ratio. g/L is per litre of pure solvent at this temperature, before the solid is added.`),
      h("div", { class: "fug-foot" }, "Pure solid in equilibrium with the solution: ln(x γ) = −(ΔH_fus / R T)(1 − T / T_m), ΔCp of fusion taken as 0."));
  } catch (e) {
    result.append(warning(e.message, { attrs: { role: "alert" } }));
  }
  const read = h("div", { class: "fa-read" });
  const show = Tx => {
    const Tk = tFromDisplay(Tx, u);
    const vals = series.map(sr => interpolate(sr.segments[0].points, Tx));
    read.replaceChildren(h("div", { class: "fug-eyebrow" }, `On the curve at ${fmtShort(+Tx.toFixed(2))} ${tU(u)}, ${unit.axis}`),
      ...series.map((sr, i) => h("div", { class: "fa-row" }, h("span", {}, h("span", { class: "sw", style: `border-color:${sr.color}` }), sr.name),
        h("b", { class: "fug-num" }, vals[i] == null || Tk >= f.Tm_K ? "–" : fmtNum(vals[i], 3)))));
    return vals;
  };
  const x0 = tToDisplay(T0, u), x1 = tToDisplay(f.Tm_K, u);
  if (!pts.length) {
    plot.replaceChildren(warning("No solubility could be calculated in this temperature range.", { attrs: { role: "alert" } }));
  } else {
    const move = drawPlot(plot, { compact, series, x0, x1, log: true, xLabel: `T, ${tU(u)}`,
      yLabel: `${nameOf(state, solid)} (${unit.axis})`, show,
      aria: `Solubility of ${nameOf(state, solid)} in ${nameOf(state, solvent).toLowerCase()} against temperature, ${unit.axis}` });
    plot.append(h("div", { class: "fug-legend" }, `Up to the melting point of ${nameOf(state, solid).toLowerCase()} (${fmtTemp(f.Tm_K, u)})${fs && T0 <= fs.Tm_K + 0.6 ? `, from the melting point of ${nameOf(state, solvent).toLowerCase()} (below it the solvent freezes)` : ""}.${cut ? ` Drawn up to x = ${XMAX}: per gram of solvent the solubility grows without limit at the melting point.` : ""}`));
    move(Math.min(x1, Math.max(x0, tToDisplay(T, u))));
  }
  side.replaceChildren(result, read);
  return { data: `${sys.model === "ideal" ? "Ideal solution" : modelName(sys.model)}${note ? " (no pair parameters)" : ""}`, export: () => ({
    title: `Solubility of ${nameOf(state, solid)} in ${nameOf(state, solvent).toLowerCase()}`, file: `solubility ${solid} ${solvent}`,
    about: [...aboutRows(state, sys), ["Melting point of the solid", meltText(f, u)], ...(note ? [["Note", note]] : []),
      ["Equation", "ln(x γ) = −(ΔH_fus / R T)(1 − T / T_m), ΔCp of fusion taken as 0"]],
    tables: solidTables({ units: u, solid: nameOf(state, solid), solvent: nameOf(state, solvent), model: sys.model, unit, points: raw }),
  }) };
}

function sleView(ctx) {
  const { state, plot, side, notes, extra, compact } = ctx;
  const u = state.units, ids = state.components;
  const { sys, note } = sleSystem(state, ids);
  if (note) notes.append(warning(note, { attrs: { role: "note" } }));
  const MW = ids.map(id => pure(id, own(state)).MW);
  const bv = basisView(state.basis, MW);
  const conv1 = x1 => bv.conv([x1, 1 - x1])[0];
  let d;
  try { d = sys.sleDiagram({ n: 61 }); } catch (e) {
    plot.replaceChildren(warning(e.message, { attrs: { role: "alert" } }));
    side.replaceChildren();
    return { data: "No diagram" };
  }
  for (const n of d.notes) notes.append(warning(n, { attrs: { role: "note" } }));
  // unlabelled curves (their names would collide at the eutectic): the legend under the plot names them
  const branch = (b, k) => ({ name: "", label: `solid ${nameOf(state, ids[k]).toLowerCase()}`, color: SERIES(k), segments: [{ points: b.points.map(p => ({ x: conv1(p.x1), y: tToDisplay(p.T_K, u) })) }] });
  const Te = tToDisplay(d.eutectic.T_K, u);
  const series = [branch(d.branches[0], 0), branch(d.branches[1], 1),
    { name: "", label: "eutectic", color: "var(--fug-muted)", dash: "5 4", segments: [{ points: [{ x: 0, y: Te }, { x: 1, y: Te }] }] }];
  const read = h("div", { class: "fa-read" });
  const show = xv => {
    const vals = series.map(sr => interpolate(sr.segments[0].points.slice().sort((a, b) => a.x - b.x), xv));
    read.replaceChildren(h("div", { class: "fug-eyebrow" }, `At ${bv.mass ? "w" : "x"} ${nameOf(state, ids[0]).toLowerCase()} = ${bv.f(xv)}${bv.mass ? " wt %" : ""}`),
      ...series.slice(0, 2).map((sr, i) => h("div", { class: "fa-row" }, h("span", {}, h("span", { class: "sw", style: `border-color:${sr.color}` }), `${sr.label} appears at`),
        h("b", { class: "fug-num" }, vals[i] == null ? "–" : `${fmtNum(vals[i], 4)} ${tU(u)}`))));
    return vals;
  };
  const move = drawPlot(plot, { compact, series, x0: 0, x1: 1, xLabel: `${nameOf(state, ids[0])} (${bv.axis})`, yLabel: `T, ${tU(u)}`, show,
    aria: `Solid-liquid diagram of ${ids.map(nameOf).join(" and ")} with the eutectic` });
  plot.append(h("div", { class: "fug-legend" },
    ...series.map(sr => h("span", { class: "fa-leg" }, h("span", { class: "sw", style: `border-color:${sr.color}${sr.dash ? ";border-top-style:dashed" : ""}` }), ` ${sr.label}   `)),
    h("div", {}, `Above the curves: one liquid. Below each curve: that pure solid and liquid. Below the eutectic (${fmtTemp(d.eutectic.T_K, u)}): both solids.`)));
  // the result at the chosen temperature: where each solid starts to crystallize
  const T = state.sleT_K, f = sys.fusion;
  const rows = [["Eutectic temperature", fmtShort(+Te.toFixed(2)), tU(u)],
    [`Eutectic composition, ${bv.mass ? "wt %" : "mole fraction"} ${nameOf(state, ids[0]).toLowerCase()}`, bv.f(conv1(d.eutectic.x1))]];
  const at = [];
  const xn = `${bv.mass ? "w" : "x"} ${nameOf(state, ids[0]).toLowerCase()}`;
  if (T < d.eutectic.T_K) at.push(`Below the eutectic: both solids, no liquid.`);
  else for (const k of [0, 1]) {
    if (T >= f[k].Tm_K) { at.push(`No solid ${nameOf(state, ids[k]).toLowerCase()}: above its melting point (${fmtTemp(f[k].Tm_K, u)}).`); continue; }
    try {
      const r = sys.solidSolubility(k, T), x1 = k === 0 ? r.xSolute : 1 - r.xSolute;
      at.push(`Solid ${nameOf(state, ids[k]).toLowerCase()} appears where ${xn} ${k === 0 ? "≥" : "≤"} ${bv.f(conv1(x1))}${bv.mass ? " wt %" : ""}.`);
    } catch (e) { at.push(e.message); }
  }
  side.replaceChildren(h("div", { class: "fa-result-card" },
    h("div", { class: "fug-eyebrow" }, `${ids.map(nameOf).join(" + ")}`),
    kv([...rows, ...[0, 1].map(k => [`Melting point, ${nameOf(state, ids[k]).toLowerCase()}`, fmtShort(+tToDisplay(f[k].Tm_K, u).toFixed(2)), tU(u)])]),
    h("div", { class: "fug-eyebrow" }, `At ${fmtTemp(T, u)}`),
    h("ul", { class: "fa-plain" }, ...at.map(t => h("li", {}, t))),
    h("div", { class: "fug-foot" }, "Each liquidus: ln(x γ) = −(ΔH_fus / R T)(1 − T / T_m) for that pure solid; no solid solutions, ΔCp of fusion taken as 0.")), read);
  move(conv1(d.eutectic.x1));
  return { data: `Eutectic ${fmtTemp(d.eutectic.T_K, u)}`, export: () => ({
    title: `Solid-liquid diagram of ${listNames(ids.map(nameOf))}`, file: `sle ${ids.join(" ")}`,
    about: [...aboutRows(state, sys), ...(note ? [["Note", note]] : []), ...[0, 1].map(k => [`Melting point, ${nameOf(state, ids[k]).toLowerCase()}`, meltText(f[k], u)])],
    tables: sleTables({ names: sys.names, MW, units: u, basis: state.basis, diagram: d }),
  }) };
}

// ---------------------------------------------------------------------------------------
// Property explorer

function propertiesView(ctx) {
  const { state, plot, side, extra } = ctx;
  const id = state.components[0];
  const p = pure(id, own(state)), u = state.units;
  const explorer = mountProperties(plot, { component: id, property: state.property, units: u, controls: false, sources: false, ...own(state) });
  side.replaceChildren(
    h("div", {}, h("div", { class: "fug-eyebrow" }, p.formula), h("div", { class: "fa-comp-name" }, p.name), h("div", { class: "fug-sub" }, `CAS ${p.cas}`)),
    kv([["Molar mass", fmtNum(p.MW, 5), "g/mol"],
      ["Critical temperature", Number.isFinite(p.Tc_K) ? fmtShort(+tToDisplay(p.Tc_K, u).toFixed(2)) : "no open data", Number.isFinite(p.Tc_K) ? tU(u) : ""],
      ["Critical pressure", Number.isFinite(p.Pc_kPa) ? fmtNum(pToDisplay(p.Pc_kPa, u), 4) : "no open data", Number.isFinite(p.Pc_kPa) ? u.P : ""], ["Normal boiling point", p.Tb_K ? fmtShort(+tToDisplay(p.Tb_K, u).toFixed(2)) : null, tU(u)],
      ["Acentric factor", Number.isFinite(p.omega) ? fmtNum(p.omega, 3) : "no open data"]]));
  const names = ["vapourPressure", ...PROPERTY_NAMES];
  let have = 0;
  const rows = names.map(n => {
    const r = p.record(n), label = n === "vapourPressure" ? "Vapour pressure" : PROPERTIES[n].label;
    if (r) have++;
    return r ? { label, tier: r.tier ?? "databank", text: `${formatSource(r.source)}${Number.isFinite(r.Tmin_K) ? `; valid ${fmtTemp(r.Tmin_K, u, 1)} to ${fmtTemp(r.Tmax_K, u, 1)}` : ""}` }
      : { label, tier: "none", text: "No open data in the databank yet." };
  });
  // the solid's records (proposal 0015, section 5): its density (ChemSep 8.32) and its measured solubility curves
  const raw = (() => { try { return componentRecord(p.id, checkUserData(own(state).userData ?? null)); } catch { return {}; } })();
  if (raw.solidDensity) {
    const d = raw.solidDensity, src = d.source;
    rows.push({ label: "Solid density", tier: d.tier ?? "databank", text: `${typeof src === "string" ? src : `${src.name}; ${src.fit}`}; valid ${fmtTemp(d.Tmin_K, u, 1)} to ${fmtTemp(d.Tmax_K, u, 1)}` });
  }
  for (const cv of raw.solubility ?? []) {
    const lo = cv.Tmin_K ?? cv.points?.[0]?.[0], hi = cv.Tmax_K ?? cv.points?.at(-1)?.[0];
    rows.push({ label: `Solubility in ${nameOf(state, cv.solvent).toLowerCase()}`, tier: cv.tier ?? "fitted",
      text: `${typeof cv.source === "string" ? cv.source : formatSource(cv.source)}${Number.isFinite(lo) ? `; valid ${fmtTemp(lo, u, 1)} to ${fmtTemp(hi, u, 1)}` : ""}${cv.disputed ? `. ${cv.disputed}` : ""}` });
  }
  extra.append(section(`Correlations for ${p.name}`, sourceList(ctx, rows)));
  return { data: `${have} of ${names.length} correlations with open data${raw.solubility?.length ? `; ${raw.solubility.length} solubility curve${raw.solubility.length === 1 ? "" : "s"}` : ""}`, export: () => {
    const plotted = explorer.plotted();
    if (!plotted) throw new Error(`No curve is drawn for ${p.name}: the property has no data in this range.`);
    return {
      title: `${plotted.property.label} of ${p.name}`, file: `${state.property} ${id}`,
      about: [["Component", `${p.name} (${p.formula}), CAS ${p.cas}`], ["Property", plotted.property.label], ...plotted.about],
      tables: propertyTables({ component: p.name, property: plotted.property, curves: plotted.curves }),
    };
  } };
}

// ---------------------------------------------------------------------------------------
// Steam: T-s chart, saturation table, state calculator (IAPWS-IF97)

const T_TRIPLE = 273.16, T_CRIT = 647.096, P_CRIT = 22064;

/** The isotherms of water's pressure-enthalpy chart, K. */
const WATER_ISOTHERMS = [373.15, 473.15, 573.15, 673.15, 773.15];

function steamView(ctx) {
  const { state, set, plot, side, below, extra, compact, uid } = ctx;
  const u = state.units;
  const kind = state.chart?.kind ?? "TS";
  // the pressure-enthalpy and Mollier charts (proposal 0013, step 7), drawn as a fluid's are; the T-s chart as before
  const other = kind !== "TS" ? waterChart({ P_kPa: state.steamP_kPa, T_K: WATER_ISOTHERMS, VF: [0.25, 0.5, 0.75] }) : null;
  // the state points (a click on the chart, or typed under Results), from IAPWS-IF97
  const specs = state.chart?.waterPoints ?? [];
  const points = statePoints(specs, waterPoint);
  const putPoints = list => set({ chart: { waterPoints: list } });
  const addPick = spec => { if (specs.length < MAX_POINTS) putPoints([...specs, spec]); };
  if (other) { const r = drawChart({ plot, side, compact, data: other, kind, units: u, name: "water", points, onPick: addPick }); r.move((r.x0 + r.x1) / 2); }
  // saturation dome, denser near the critical point
  const domeT = linspace(0, 1, 70).map(f => T_TRIPLE + (T_CRIT - 0.01 - T_TRIPLE) * (1 - (1 - f) ** 2));
  const sat = domeT.map(T => steamSat({ T_K: T }));
  const dome = [...sat.map(sv => ({ x: sv.liquid.s_kJ_kgK, y: tToDisplay(sv.T_K, u) })), ...sat.slice().reverse().map(sv => ({ x: sv.vapour.s_kJ_kgK, y: tToDisplay(sv.T_K, u) }))];
  const Tmax = 1073.15;
  const isobars = state.steamP_kPa.map((P, i) => {
    const raw = [];
    let ts = null;
    if (P < P_CRIT) { ts = steamSat({ P_kPa: P }); }
    for (const T of linspace(T_TRIPLE, Tmax, 120)) {
      if (ts && Math.abs(T - ts.T_K) < 1e-6) continue;
      try { const st = steam(T, P); raw.push({ T_K: T, s: st.s_kJ_kgK, h: st.h_kJ_kg, rho: st.rho_kg_m3, phase: st.phase }); } catch { /* outside IF97 */ }
    }
    if (ts) raw.push({ T_K: ts.T_K, s: ts.liquid.s_kJ_kgK, h: ts.liquid.h_kJ_kg, rho: ts.liquid.rho_kg_m3, phase: "saturated liquid" },
      { T_K: ts.T_K, s: ts.vapour.s_kJ_kgK, h: ts.vapour.h_kJ_kg, rho: ts.vapour.rho_kg_m3, phase: "saturated vapour" });
    raw.sort((a, b) => a.s - b.s);
    const pts = raw.map(q => ({ x: q.s, y: tToDisplay(q.T_K, u) }));
    return { P, ts, raw, series: { name: fmtP(P, u), color: SERIES(i), segments: [{ points: pts }] } };
  });
  const series = [{ name: "", color: "var(--fug-fg)", width: 1.6, segments: [{ points: dome }] }, ...isobars.map(b => b.series)];
  const placed = points.filter(p => p.point);
  if (!other && placed.length) {
    series.push({ name: "", color: "var(--fug-fg)", width: 1, dash: "1 3", segments: [{ points: placed.map(p => ({ x: p.point.s, y: tToDisplay(p.point.T_K, u) })) }],
      markers: placed.map(p => ({ x: p.point.s, y: tToDisplay(p.point.T_K, u), label: p.label, shape: "dot" })) });
  }
  // a click on the T-s chart places a point on the isobar nearest to it, at the entropy clicked
  const pickTs = ({ x, y }) => {
    let best = null;
    isobars.forEach(b => { const Ty = interpolate(b.series.segments[0].points, x); if (Ty != null && (!best || Math.abs(Ty - y) < best.d)) best = { d: Math.abs(Ty - y), P: b.P }; });
    if (best) addPick({ P_kPa: best.P, s_kJ_kgK: x });
  };
  const xMax = Math.ceil(Math.max(...series.flatMap(sr => sr.segments[0].points.map(q => q.x))));
  const read = h("div", { class: "fa-read" });
  const show = sx => {
    const vals = [null];
    const rows = [h("div", { class: "fug-eyebrow" }, `Along each isobar at s = ${fmtNum(sx, 4)} kJ/(kg·K)`)];
    isobars.forEach((b, i) => {
      const Ty = interpolate(b.series.segments[0].points, sx);
      vals.push(Ty);
      let phase = "";
      if (Ty != null && b.ts && sx > b.ts.liquid.s_kJ_kgK && sx < b.ts.vapour.s_kJ_kgK) {
        const q = (sx - b.ts.liquid.s_kJ_kgK) / (b.ts.vapour.s_kJ_kgK - b.ts.liquid.s_kJ_kgK);
        phase = `wet steam, quality ${fmtNum(q, 3)}`;
      } else if (Ty != null) phase = b.ts ? (sx <= b.ts.liquid.s_kJ_kgK ? "liquid" : "superheated vapour") : "supercritical";
      rows.push(h("div", { class: "fa-row" }, h("span", {}, h("span", { class: "sw", style: `border-color:${SERIES(i)}` }), b.series.name, phase ? h("small", {}, ` ${phase}`) : null),
        h("b", { class: "fug-num" }, Ty == null ? "–" : `${fmtNum(Ty, 4)} ${tU(u)}`)));
    });
    read.replaceChildren(...rows);
    return vals;
  };
  if (!other) {
    const move = drawPlot(plot, { compact, series, x0: 0, x1: xMax, xLabel: "s, kJ/(kg·K)", yLabel: `T, ${tU(u)}`, show, labels: "top", onPick: pickTs,
      aria: "Temperature-entropy chart of water with the saturation dome and isobars" });
    plot.append(h("div", { class: "fug-legend" },
      h("span", { class: "fug-key", style: "color:var(--fug-fg)" }, h("i"), h("span", { style: "color:var(--fug-fg2)" }, "Saturation dome")),
      h("span", {}, "Coloured lines: isobars, labelled where they leave the chart. Wet-steam quality from the lever rule on entropy.")));
    side.replaceChildren(read);
    move(6.5);
  }

  // saturation table at round temperatures
  const rowsT = niceValues(tToDisplay(T_TRIPLE, u), tToDisplay(T_CRIT - 0.01, u), 12).map(v => tFromDisplay(v, u)).filter(T => T >= T_TRIPLE && T < T_CRIT);
  const th = (a, b) => h("th", { scope: "col" }, a, h("span", { class: "u" }, b));
  below.replaceChildren(section("Saturated water and steam",
    h("div", { class: "fug-scroll", tabindex: "0", role: "region", "aria-label": "Saturation table" }, h("table", { class: "fa-table fa-num-table" },
      h("thead", {}, h("tr", {}, th("T", tU(u)), th("Psat", u.P), th("ρ liquid", "kg/m³"), th("ρ vapour", "kg/m³"), th("h liquid", "kJ/kg"), th("h vapour", "kJ/kg"),
        th("Δh vap", "kJ/kg"), th("s liquid", "kJ/(kg·K)"), th("s vapour", "kJ/(kg·K)"))),
      h("tbody", { class: "fug-num" }, ...rowsT.map(T => {
        const r = steamSat({ T_K: T });
        return h("tr", {}, h("td", {}, fmtShort(+tToDisplay(T, u).toFixed(2))), h("td", {}, fmtNum(pToDisplay(r.P_kPa, u), 5)),
          h("td", {}, fmtNum(r.liquid.rho_kg_m3, 5)), h("td", {}, fmtNum(r.vapour.rho_kg_m3, 4)), h("td", {}, fmtNum(r.liquid.h_kJ_kg, 5)),
          h("td", {}, fmtNum(r.vapour.h_kJ_kg, 5)), h("td", {}, fmtNum(r.hfg_kJ_kg, 5)), h("td", {}, fmtNum(r.liquid.s_kJ_kgK, 4)), h("td", {}, fmtNum(r.vapour.s_kJ_kgK, 4)));
      })))),
    h("div", { class: "fug-foot" }, "IAPWS-IF97 (IAPWS R7-97(2012)). Reference state: internal energy and entropy of the saturated liquid at the triple point are zero. Steam-table units (per kg) whatever the energy basis.")));

  // state calculator
  const calc = { T: 573.15, P: 1000 };
  const tIn = h("input", { type: "text", inputmode: "decimal", id: `fa-st-${uid}`, value: String(+tToDisplay(calc.T, u).toFixed(3)) });
  const pIn = h("input", { type: "text", inputmode: "decimal", id: `fa-sp-${uid}`, value: fmtShort(pToDisplay(calc.P, u), 6) });
  const out = h("div", { class: "fa-calc-out", "aria-live": "polite" });
  const run = () => {
    const T = parseT(tIn.value, u), P = parseP(pIn.value, u);
    if (!T || P == null) { out.replaceChildren(warning("Enter a temperature and a positive pressure.")); return; }
    try {
      const st = steam(T, P);
      out.replaceChildren(h("div", { class: "fa-phase" }, `${st.phase[0].toUpperCase()}${st.phase.slice(1)}`, h("small", {}, ` IF97 region ${st.region}`)),
        kv([["Density ρ", fmtNum(st.rho_kg_m3, 5), "kg/m³"], ["Specific volume v", fmtNum(st.v_m3_kg, 5), "m³/kg"], ["Enthalpy h", fmtNum(st.h_kJ_kg, 5), "kJ/kg"],
          ["Entropy s", fmtNum(st.s_kJ_kgK, 5), "kJ/(kg·K)"], ["Internal energy u", fmtNum(st.u_kJ_kg, 5), "kJ/kg"], ["cp", fmtNum(st.cp_kJ_kgK, 5), "kJ/(kg·K)"],
          ["cv", fmtNum(st.cv_kJ_kgK, 5), "kJ/(kg·K)"], ["Speed of sound w", fmtNum(st.w_m_s, 5), "m/s"],
          ["Viscosity μ", st.mu_Pa_s == null ? null : fmtNum(st.mu_Pa_s * 1000, 5), "mPa·s"], ["Conductivity k", st.k_W_mK == null ? null : fmtNum(st.k_W_mK, 4), "W/(m·K)"]]),
        ...st.notes.map(n => h("div", { class: "fug-foot" }, n)));
    } catch (e) { out.replaceChildren(warning(e.message)); }
  };
  tIn.addEventListener("change", run); pIn.addEventListener("change", run);
  run();
  // the state points under the chart (their table is wide), before the saturation table
  below.prepend(pointsSection({ points, specs, units: u, kind, name: "water", uid, onChange: putPoints, tools: { save: saveText, copy: copyText } }));
  extra.append(
    ...(other ? [linesSection({ data: other, kind, units: u, name: "water", tools: { save: saveText, copy: copyText } })] : []),
    section("State calculator", h("div", { class: "fa-form" }, h("label", { for: tIn.id }, h("span", {}, `T, ${tU(u)}`), tIn), h("label", { for: pIn.id }, h("span", {}, `P, ${u.P}`), pIn)), out));
  return { data: `IAPWS-IF97 (${TIER_LABEL.standard})`, export: () => (other ? {
    title: `Water and steam: ${CHART_TITLE[kind].toLowerCase()}`, file: `steam ${kind}`,
    about: [["Standard", "IAPWS-IF97 (IAPWS R7-97(2012))"], ["Reference state", "internal energy and entropy of the saturated liquid at the triple point are zero"], ["Units", `T in ${tU(u)}, P in ${u.P}; per kg`]],
    tables: chartTables({ data: other, kind, units: u, name: "water" }),
  } : {
    title: "Water and steam: temperature-entropy chart and saturation table", file: "steam",
    about: [["Standard", "IAPWS-IF97 (IAPWS R7-97(2012)); viscosity IAPWS R12-08, thermal conductivity IAPWS R15-11"],
      ["Reference state", "internal energy and entropy of the saturated liquid at the triple point are zero"], ["Units", `T in ${tU(u)}, P in ${u.P}; per kg`]],
    tables: steamTables({ units: u, dome: sat, isobars: isobars.map(b => ({ P: b.P, points: b.raw, note: `${b.raw.length} points, ordered by entropy as drawn` })),
      table: rowsT.map(T => steamSat({ T_K: T })) }),
  }) };
}

/**
 * A fluid's chart (proposal 0013, step 7; src/equilibrium/charts.js): one component or a mixture with an equation of
 * state, per kg; the feed of a mixture is edited under Results, as the phase envelope's.
 */
function chartsView(ctx) {
  const { state, set, plot, side, below, extra, compact, uid } = ctx;
  const u = state.units, ids = state.components;
  let sys;
  try { sys = modelSystem(state, ids); } catch (e) { throw new Error(friendly(e)); }
  const z = normalizeComposition(state.z, ids.length);
  const MW = ids.reduce((a, id, k) => a + z[k] * pure(id, own(state)).MW, 0);
  const kind = state.chart.kind;
  let data;
  try { data = fluidChart(sys, z, state.chart, MW); } catch (e) { throw new Error(friendly(e)); }
  const name = listNames(sys.names);
  // the state points (a click on the chart, or typed under Results): flashes of the feed
  const specs = state.chart.points ?? [];
  const points = statePoints(specs, spec => fluidPoint(sys, z, MW, spec));
  const putPoints = list => set({ chart: { points: list } });
  const { move, x0, x1 } = drawChart({ plot, side, compact, data, kind, units: u, name, points,
    onPick: spec => { if (specs.length < MAX_POINTS) putPoints([...specs, spec]); } });
  move((x0 + x1) / 2);
  below.replaceChildren(pointsSection({ points, specs, units: u, kind, name, uid, onChange: putPoints, tools: { save: saveText, copy: copyText } }));
  extra.append(linesSection({ data, kind, units: u, name, tools: { save: saveText, copy: copyText } }));
  if (ids.length > 1) {
    const zIns = ids.map((id, k) => h("input", { type: "text", inputmode: "decimal", id: `fa-cz${k}-${uid}`, value: fmtShort(z[k], 4), "aria-label": `Mole fraction of ${nameOf(state, id)}` }));
    const commit = () => {
      const v = zIns.map(i => Number(i.value));
      if (v.some(x => !(x >= 0)) || !(v.reduce((a, b) => a + b, 0) > 0)) return;
      set({ z: v });
    };
    zIns.forEach(i => i.addEventListener("change", commit));
    extra.append(section("Feed", h("div", { class: "fa-form" }, ...ids.map((id, k) => h("label", { for: zIns[k].id }, h("span", {}, `z ${nameOf(state, id)}`), zIns[k]))),
      h("div", { class: "fug-foot" }, "Mole fractions, normalized to sum to 1. A mixture's dome is the feed at its bubble and dew points (its phase envelope).")));
  }
  extra.append(...sourcesOf(ctx, sys));
  return { data: ids.length > 1 ? pairData(sys) : "Critical constants from the component record", export: () => ({
    title: `${CHART_TITLE[kind]} of ${name}`, file: `chart ${kind} ${ids.join(" ")}`,
    about: aboutRows(state, sys, [...(ids.length > 1 ? [["Feed", ids.map((id, k) => `${nameOf(state, id)} ${fmtNum(z[k], 4)}`).join(", ") + " (mole fractions)"]] : []),
      ["Reference state", "each component as an ideal gas at 298.15 K and 101.325 kPa (h = 0, s = 0)"], ["Units", `T in ${tU(u)}, P in ${u.P}; per kg (molar mass ${fmtNum(MW, 5)} g/mol)`]]),
    tables: chartTables({ data, kind, units: u, name }),
  }) };
}

// ---------------------------------------------------------------------------------------
// Sources: the library browser (the Sources panel, a drawer over the workspace)

/**
 * The source browser: search, kind filter, "used by this calculation", one card per source.
 * @param {{ids:string[], what:string, uid:string, look:{query:string, kind:string, mine:boolean}}} o
 *   ids: the components of the calculation on the canvas; what: how to name it ("Methanol,
 *   acetone and chloroform"); look: the filters, kept by the caller so they survive closing.
 */
export function sourcesPanel({ ids, what, uid, look }) {
  const all = library.sources();
  const names = ids.map(nameOf);
  const kinds = [...new Set(all.map(s => s.kind))];
  const list = h("div", { class: "fa-srcs", role: "list" });
  const count = h("div", { class: "fa-hint", "aria-live": "polite" });
  const draw = () => {
    const shown = filterSources(all, look.query, look.kind).filter(s => !look.mine || sourceUsedFor(s, ids, names));
    count.textContent = `${shown.length} of ${all.length} sources`;
    list.replaceChildren(...shown.map(sourceCard), ...(shown.length ? [] : [h("div", { class: "fa-empty" }, "No source matches. Clear the search or the filters.")]));
  };
  const search = h("input", { type: "search", id: `fa-sq-${uid}`, placeholder: "Title, author, DOI, component, pair…", value: look.query, "aria-label": "Search the sources",
    "data-fk": "src-search", on: { input: ev => { look.query = ev.target.value; draw(); } } });
  const kindSel = h("select", { id: `fa-sk-${uid}`, "aria-label": "Kind of source", on: { change: ev => { look.kind = ev.target.value; draw(); } } },
    h("option", { value: "all" }, "All kinds"), ...kinds.map(k => h("option", { value: k, selected: look.kind === k }, KIND_LABEL[k] ?? k)));
  const mine = h("input", { type: "checkbox", id: `fa-sm-${uid}`, checked: look.mine && ids.length > 0, disabled: !ids.length, on: { change: ev => { look.mine = ev.target.checked; draw(); } } });
  const byKind = kinds.map(k => [KIND_LABEL[k] ?? k, all.filter(s => s.kind === k).length]).sort((a, b) => b[1] - a[1]);
  draw();
  return h("div", { class: "fa-src-panel" },
    h("p", { class: "fa-src-summary" }, `${all.length} open sources (${byKind.map(([k, n]) => `${k}: ${n}`).join(", ")}). Every number in CHEPTA comes from one of them, each free to read.`),
    h("div", { class: "fa-src-tools" },
      h("div", { class: "fa-search fa-src-search" }, icon("search", 16), search), kindSel,
      h("label", { class: "fa-check-label", for: mine.id }, mine, ids.length ? `Only those used by the current calculation (${what})` : "Only those used by the current calculation (no inputs chosen)"), count),
    list,
    h("details", { class: "fa-dev" }, h("summary", {}, "In code"),
      h("div", { class: "fa-src-text" }, "CHEPTA.library.sources(), .source(id), .sets(i, j, model), .usedBy(id); CHEPTA.system({ …, sets: { \"acetone+chloroform\": \"chemsep\" }, prefer: [\"databank\"] })."),
      h("div", { class: "fa-src-text" }, "CHEPTA.library.add({ model, i, j, set, params, source }) adds a set from a paper for this page only (tier “user”); nothing is saved."),
      h("div", { class: "fa-src-text" }, "A new source is cited once in src/data/sources.json and referred to by id (AGENTS.md).")));
}

function sourceCard(s) {
  const href = linkOf(s);
  const uses = s.usedBy ?? [];
  const records = uses.filter(u => u.type !== "file"), files = uses.filter(u => u.type === "file");
  const groups = new Map();
  for (const u of records) {
    const g = u.type === "component" ? `Pure-component data: ${u.label.split(": ")[1]}` : u.type === "kij" ? "Equation-of-state k_ij"
      : u.type === "pair-set" ? `${u.model} parameter sets` : u.type === "mhv1" ? `${u.model} + gE (MHV1): NRTL sets in the rule`
      : u.type === "henry" ? "Henry's law" : "Known-deviation notes";
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(u.type === "component" ? nameOf(null, u.component) : u.type === "pair-set" || u.type === "kij" ? `${u.pair.join(" + ")}${u.default ? "" : ` (${u.set}, alternative)`}`
      : u.type === "mhv1" ? `${u.pair.join(" + ")}${/fit-quality/.test(u.label) ? " (fit-quality warning)" : ""}` : u.label);
  }
  const usedRows = [...groups].map(([g, items]) => h("li", {}, h("b", {}, `${g}: `), [...new Set(items)].join("; ")));
  if (files.length) usedRows.push(h("li", {}, h("b", {}, "Files: "), files.map(f => f.file).join(", ")));
  return h("article", { class: "fa-src-card", role: "listitem" },
    h("div", { class: "fa-src-card-head" },
      href ? h("a", { href, target: "_blank", rel: "noopener", class: "fa-src-title" }, s.title) : h("span", { class: "fa-src-title" }, s.title),
      h("span", { class: `fa-kind fa-kind-${s.kind.replace(/[^a-z]+/g, "-")}` }, KIND_LABEL[s.kind] ?? s.kind)),
    byline(s) ? h("div", { class: "fa-libsrc-meta" }, byline(s)) : null,
    h("dl", { class: "fa-src-dl" },
      h("dt", {}, "Why it is open"), h("dd", {}, s.access),
      s.via ? h("dt", {}, "Taken via") : null, s.via ? h("dd", {}, s.via) : null,
      s.doi ? h("dt", {}, "DOI") : null, s.doi ? h("dd", {}, h("a", { href: `https://doi.org/${s.doi}`, target: "_blank", rel: "noopener" }, s.doi)) : null,
      s.note ? h("dt", {}, "Note") : null, s.note ? h("dd", {}, s.note) : null),
    usedRows.length ? h("details", { class: "fa-src-uses" }, h("summary", {}, `Used for: ${records.length ? `${records.length} record${records.length === 1 ? "" : "s"}` : ""}${records.length && files.length ? ", " : ""}${files.length ? `${files.length} file${files.length === 1 ? "" : "s"}` : ""}`),
      h("ul", {}, ...usedRows)) : h("div", { class: "fa-hint" }, "Not used yet."),
    h("div", { class: "fa-src-id" }, h("code", {}, s.id)));
}
