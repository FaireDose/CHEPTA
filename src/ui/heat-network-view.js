/**
 * "Try heat exchangers" on the Energy page (proposal 0031, step A6; docs/ENERGY_USE.md): the design's heating and cooling beside today and the least possible,
 * the grid drawing, the form that places, changes and moves an exchanger, the table of exchangers, and the exchangers on the two curves. One exchanger is
 * marked in all of them at once (data-x). The numbers are the engine's (heat-network-logic.js); what is saved goes into the flowsheet's heatIntegration.network
 * with the flowsheet's Undo. The flowsheet itself is not changed.
 *
 * A view (layer 6).
 */
import { h, s, text } from "./dom.js";
import { icon } from "./icons.js";
import { warning } from "./warning.js";
import { drawPlot } from "./plot.js";
import { networkStudy } from "../flowsheet/heat-network.js";
import { imageButtons, svgText } from "./export-image.js";
import { diagramXlsx, exportFileName, tableCsv } from "./diagram-export.js";
import { saveFile, XLSX_TYPE } from "./save-file.js";
import { typedNumber } from "./cost-logic.js";
import { calculatedFlowsheet } from "./app-logic.js";
import { kwFormat, withSettings } from "./energy-logic.js";
import * as L from "./heat-network-logic.js";
import { utilityTables } from "./heat-utilities-logic.js";
import pkg from "../../package.json" with { type: "json" };

const HOT = "var(--fug-s2)", COLD = "var(--fug-s1)", FG = "var(--fug-fg)", FG2 = "var(--fug-fg2)", BG = "var(--fug-bg)";
const plain = v => String(+v.toPrecision(5));   // a number for a field: no thousands mark

/**
 * The part of the page. p: { t, settings, blocks, state, E, set, get, ui, undo, calm, again, room, tu, T, tShow, btn, fold, table, head, num }, all as energy-view.js
 * has them. E.net keeps what is open: the form, the marked exchanger, the last answers. Never saved.
 */
export function networkPart(p) {
  const { t, site = null, settings, blocks, state, E, calm, again, room, tu, T, tShow, btn, fold, table, head, num } = p;
  const N = (E.net ??= { form: {}, pick: null, said: "" }), streams = t.streams;
  // the targets are kept as long as the page keeps them: a change of the design is only the design
  const levels = site ? JSON.stringify(site.levels) : null;
  if (N.t !== t || N.levels !== levels) { N.t = t; N.levels = levels; N.study = networkStudy(t, { levels: site?.levels ?? null }); N.key = null; }
  const study = N.study, network = L.startOf(settings, t), key = JSON.stringify(network);
  if (N.key !== key) { N.key = key; N.d = study.evaluate(network, { on_problem: "unplaced" }); }
  const d = N.d, uses = site?.answer(t, N.d) ?? null, levelOf = new Map(d.uncovered.map(x => [x.stream, x.level ?? "none fits"])), name = id => L.streamName(id, streams, blocks), say = x => L.inWords(x, streams, blocks), rows = L.exchangerRows(d, streams, blocks), rowOf = new Map(rows.map(r => [r.id, r])), lost = L.unplacedRows(d, network, streams, blocks);
  const known = id => rowOf.has(id) || lost.some(u => u.id === id), counted = new Map(d.streams.map(x => [x.id, x])), degrees = K => `${T(K)} ${tu}`;
  if (N.pick && !rowOf.has(N.pick)) N.pick = null;
  if (N.form.id && !known(N.form.id)) N.form = {};
  const form = N.form;
  for (const side of ["hot", "cold"]) if (form[side] && counted.get(form[side])?.kind !== side) { form[side] = ""; form[`${side}_after`] = undefined; }

  // ---- what a person does
  const save = (next, words) => calm(() => {
    E.error = null; N.said = words;
    p.set({ flowsheet: withSettings(p.get().flowsheet, L.withNetwork(p.get().flowsheet.heatIntegration ?? null, next, t)) });
    again();
  });
  const pick = id => { const x = network.exchangers.find(q => q.id === id); E.error = null; N.said = ""; N.pick = id; N.form = x && !x.utility ? { id, hot: x.hot, cold: x.cold, hot_after: x.hot_after ?? null, cold_after: x.cold_after ?? null, text: null } : {}; calm(again); };
  const close = () => { E.error = null; N.form = {}; N.pick = null; calm(again); };
  const choose = (side, id) => { E.error = null; N.said = ""; Object.assign(form, { [side]: id, hot_after: undefined, cold_after: undefined }); calm(again); };
  const takeOut = id => { const next = L.without(network, id), was = new Set(rows.map(r => r.id)), out = study.evaluate(next, { on_problem: "unplaced" }).unplaced.filter(u => was.has(u.id)).map(u => u.id); N.pick = null; N.form = {}; save(next, `${id} is taken out.${out.length ? ` ${out.join(", ")} cannot work without it: see below.` : ""}`); };

  // ---- the form
  const id = form.id ?? L.freeId(network, blocks), old = network.exchangers.find(x => x.id === form.id) ?? null, now = rowOf.get(form.id) ?? null, wrong = E.error?.at === "hx" ? E.error.text : null;
  const branch = now?.branch ?? false, H = form.hot ? L.placesOn(d, network, form.hot, form.id) : [], C = form.cold ? L.placesOn(d, network, form.cold, form.id) : [];
  if (form.hot && form.cold && !branch && !(H.some(x => x.after === form.hot_after) && C.some(x => x.after === form.cold_after))) Object.assign(form, L.bestPlaces(study, d, network, form, id));
  const most = form.hot && form.cold ? L.offer(study, network, form, id) : null, mostText = most?.duty_kW > 0 ? plain(most.duty_kW) : "", nowText = now ? plain(now.kW) : null;
  const field = (label, control, cls = "") => h("label", { class: `fa-net-field ${cls}` }, h("span", {}, label), control);
  const select = (fk, label, value, options, on) => { const e = h("select", { "data-fk": fk, on: { change: ev => on(ev.target.value) } }, ...options.map(([v, l]) => h("option", { value: v, selected: v === value }, l))); return field(label, e); };
  const kwL = kwFormat(d.streams.map(x => x.duty_kW)), choices = (side, verb) => [["", "Choose a stream"], ...d.streams.filter(x => x.kind === side).map(x => [x.id, `${name(x.id)}: ${x.left_kW > 0 ? `${kwL(x.left_kW)} of ${kwL(x.duty_kW)} kW ${verb}` : "nothing left"}`])];
  const placeOf = (side, list) => (list.length > 1 ? select(`energy-hx-${side}-after`, `Place on ${name(form[side])}`, form[`${side}_after`] ?? "", list.map(x => [x.after ?? "", x.label]), v => { E.error = null; form[`${side}_after`] = v || null; calm(again); }) : null);
  const commit = () => {
    const bad = words => { E.error = { at: "hx", text: words }; calm(again); };
    if (!form.hot || !form.cold) { bad("Choose a stream that gives heat and one that takes heat."); return; }
    const typed = (form.text ?? nowText ?? mostText).trim(), v = typedNumber(typed), kW = most && typed === mostText ? most.duty_kW : now && typed === nowText ? now.kW : v;
    if (kW?.error) { bad(kW.error); return; }
    if (!(kW > 0)) { bad(typed ? "Type a heat above 0 kW." : `${most ? `${L.limitWords(most, id, d.dTmin_K, name, degrees)} ` : ""}Choose another stream or place, or type the heat in kW.`); return; }
    const r = L.tried(study, network, d, L.asked(form, id, +kW.toPrecision(12), old), say);
    if (r.refused) { bad(r.refused); return; }
    const x = r.d.exchangers.find(q => q.id === id);
    N.form = {}; N.pick = id; save(r.network, `${id} ${old ? "is changed" : "is placed"}: ${kwFormat([x.duty_kW])(x.duty_kW)} kW, closest difference ${x.dT_min_K.toFixed(1)} K.`);
  };
  const wrongId = `energy-hx-e-${p.uid}`, heat = h("input", { type: "text", inputmode: "decimal", "data-fk": "energy-hx-kw", value: form.text ?? nowText ?? mostText, maxlength: 20, autocomplete: "off", "aria-invalid": wrong ? "true" : undefined, "aria-describedby": wrong ? wrongId : undefined,
    on: { input: ev => { form.text = ev.target.value; }, keydown: ev => { if (ev.key === "Enter") { ev.preventDefault(); commit(); } } } });
  const editor = h("div", { class: "fa-net-form", role: "group", "aria-label": form.id ? `Change ${id}` : "Add an exchanger" }, h("h4", {}, form.id ? `Change ${id}` : "Add an exchanger"),
    h("div", { class: "fa-net-fields" },
      branch ? h("p", { class: "fa-in-hint" }, `${name(form.hot)} heats ${name(form.cold)}, on a branch of a divided stream. Its heat can be changed here, its place not yet.`) : null,
      branch ? null : select("energy-hx-hot", "Stream that gives heat", form.hot ?? "", choices("hot", "to give"), v => choose("hot", v)), branch ? null : select("energy-hx-cold", "Stream that takes heat", form.cold ?? "", choices("cold", "to take"), v => choose("cold", v)),
      branch ? null : placeOf("hot", H), branch ? null : placeOf("cold", C), field("Heat, kW", heat, "is-kw")),
    most ? h("p", { class: "fa-in-hint", role: "status", "data-fk": "energy-hx-most" }, most.duty_kW > 0 ? [h("b", {}, `The largest that works here: ${kwFormat([most.duty_kW])(most.duty_kW)} kW. `), L.limitWords(most, id, d.dTmin_K, name, degrees)] : L.limitWords(most, id, d.dTmin_K, name, degrees)) : null,
    wrong ? h("p", { class: "fa-cost-wrong", id: wrongId, role: "alert", "data-fk": "energy-hx-wrong" }, wrong) : null,
    h("div", { class: "fa-in-actions" }, h("button", { type: "button", class: "fa-mini fa-net-main", "data-fk": "energy-hx-save", on: { click: commit } }, icon(form.id ? "check" : "plus", 14), form.id ? `Save ${id}` : "Add exchanger"),
      mostText && (form.text ?? nowText ?? mostText) !== mostText ? btn("Use the largest", "energy-hx-use", () => { form.text = mostText; E.error = null; calm(again); }) : null,
      form.id && rowOf.has(form.id) ? btn(`Take ${id} out`, "energy-hx-out", () => takeOut(id), "trash") : null, form.id || form.hot || form.cold ? btn("Close", "energy-hx-close", close, "close") : null));

  // ---- the tables
  const answer = table("Heating and cooling with this design", "energy-hx-answer", [head("", null, null), head("Today", "kW"), head("With this design", "kW"), head("Least possible", "kW"), head("Saved", "kW")],
    L.designRows(d).map(([what, today, here, least, saved]) => h("tr", {}, h("th", { scope: "row" }, what), num(today), num(h("b", {}, here)), num(least), num(saved))));
  const kwX = kwFormat(rows.map(r => r.kW)), pair = v => (v ? `${T(v[0])} to ${T(v[1])}` : "–"), cell = (label, cls, ...kids) => h("td", { class: cls, "data-name": label }, ...kids);
  const list = rows.length ? h("div", { class: "fa-net-scroll" }, h("table", { class: "fa-table fa-heat-table fa-net-table", "aria-label": "Exchangers of this design", "data-fk": "energy-hx-list" },
    h("thead", {}, h("tr", {}, head("Name", null, null), head("From", null, null), head("To", null, null), head("Heat", "kW"), head("Hot side", tu), head("Cold side", tu), head("Closest", "K"), h("th", {}, h("span", { class: "fa-visually-hidden" }, "Take out")))),
    h("tbody", {}, ...rows.map(r => h("tr", { "data-x": r.id }, h("th", { scope: "row" }, r.kind === "exchanger" ? h("button", { type: "button", class: "fa-link", "data-fk": `energy-hx-row-${r.id}`, title: `Change ${r.id}`, "aria-pressed": String(N.pick === r.id), on: { click: () => pick(r.id) } }, r.id) : r.id), cell("From", "", r.from), cell("To", "", r.to), cell("Heat, kW", "fug-num", kwX(r.kW)), cell(`Hot side, ${tu}`, "fug-num", pair(r.hot)), cell(`Cold side, ${tu}`, "fug-num", pair(r.cold)),
      cell("Closest, K", "fug-num", r.closest_K == null ? "–" : r.closest_K.toFixed(1), r.near ? h("small", { class: "fa-net-near" }, `less than the ${+d.dTmin_K.toPrecision(4)} K you chose`) : null),
      h("td", { class: "fug-num" }, h("button", { type: "button", class: "fa-mini", "data-fk": `energy-hx-del-${r.id}`, "aria-label": `Take ${r.id} out`, title: `Take ${r.id} out`, on: { click: () => takeOut(r.id) } }, icon("trash", 14)))))))) : null;
  const missing = lost.length ? warning("", { title: `${lost.length === 1 ? `${lost[0].id} has` : `${lost.map(u => u.id).join(", ")} have`} no place any more and ${lost.length === 1 ? "is" : "are"} not counted`, open: true, attrs: { role: "alert", "data-fk": "energy-hx-lost" }, details: [h("ul", { class: "fa-net-lost" }, ...lost.map(u => h("li", {}, h("b", {}, u.id), ` ${u.why} `,
    u.split || u.utility ? null : btn("Place again", `energy-hx-again-${u.id}`, () => pick(u.id), "undo"), u.split ? null : btn(`Take ${u.id} out`, `energy-hx-del-${u.id}`, () => takeOut(u.id), "trash"))))] }) : null;
  const open = L.openRows(d, streams, blocks), kwO = kwFormat(open.map(r => r.kW)), why = L.reuseRows(d, streams, blocks), kwW = kwFormat([d.targets.hot_utility_kW, d.remaining.hot_utility_kW]), notes = L.designNotes(d, streams, blocks);

  // ---- the drawings
  const grid = h("div", { class: "fa-net-draw", tabindex: "0", role: "group", "aria-label": "Drawing of the design. It can be moved sideways", "data-fk": "energy-hx-grid" }, gridDrawing()), curves = h("div", { class: "fa-heat-plot fa-net-curves" });
  drawCurves(curves);
  const reads = h("p", { class: "fa-heat-read", "data-fk": "energy-hx-read" });

  // ---- files
  const note = h("span", { class: "fa-in-hint", role: "status", "data-fk": "energy-hx-saved" }), desc = () => L.designTables(d, { uses, withDesign: !!settings?.network, network, streams, blocks, title: state.title, T: K => (K == null ? null : +tShow(K).toFixed(3)), unit: tu });
  const file = (data, filename, type) => saveFile({ data, filename, type, say: x => { note.textContent = x; }, saved: `Saved ${filename}. If nothing was downloaded, the page does not allow downloads.`, done: `Saved ${filename}.` });
  const files = h("div", { class: "fa-in-actions" },
    btn("Page to print", "energy-hx-report", () => { const f = exportFileName(desc()).replace(/xlsx$/, "html"); file(report(), f, "text/html;charset=utf-8"); }, "download"),
    btn("Excel", "energy-hx-xlsx", () => { const x = desc(); file(diagramXlsx(x, { version: pkg.version }), exportFileName(x), XLSX_TYPE); }, "table"),
    btn("CSV", "energy-hx-csv", () => { const x = desc(); file(`\uFEFF${tableCsv(x.tables.find(q => q.name === "Exchangers") ?? x.tables[0])}`, exportFileName(x).replace(/xlsx$/, "csv"), "text/csv;charset=utf-8"); }, "download"), note);

  const last = p.ui.fsHistory?.undo.at(-1), same = f => JSON.stringify([calculatedFlowsheet({ ...state, flowsheet: f }), f.heatIntegration?.dTmin_K, f.heatIntegration?.exclude, f.heatIntegration?.include]);
  const undoable = last && JSON.stringify(last.heatIntegration?.network) !== JSON.stringify(settings?.network) && same(last) === same(state.flowsheet);
  const root = h("section", { class: "fa-heat-part fa-net", "aria-label": "Try heat exchangers" }, h("h3", {}, "Try heat exchangers"),
    h("p", { class: "fa-in-hint" }, "Let a hot stream heat a cold one and see what it saves. A trial: the flowsheet does not change."),
    missing, answer, editor, h("p", { class: "fa-in-hint fa-net-said", role: "status", "data-fk": "energy-hx-said" }, N.said),
    undoable || settings?.network ? h("div", { class: "fa-in-actions" }, undoable ? btn("Undo", "energy-hx-undo", () => { E.error = null; N.form = {}; N.said = ""; p.undo(); again(); }, "undo") : null, settings?.network ? btn("Start again", "energy-hx-clear", () => { N.form = {}; N.pick = null; save(null, t.matches.length ? "The design is back to the exchangers of the flowsheet." : "The design is empty again."); }, "clear") : null) : null,
    h("h4", {}, "The design"), h("p", { class: "fa-in-hint" }, `Press an orange and a blue line to join them. Press an exchanger to change it.${+grid.firstElementChild.getAttribute("width") > room ? " Slide the drawing sideways to see all of it." : ""}`), grid, imageButtons(grid, "chepta-heat-exchangers-drawing", "energy-hx-grid"), list,
    d.splits.length ? h("p", { class: "fa-in-hint", "data-fk": "energy-hx-splits" }, "This design divides a stream into branches. They are drawn and calculated; making or changing branches on this page comes in a later step.") : null,
    ...(rows.length ? [h("h4", {}, "The exchangers on the curves"), curves, reads, h("p", { class: "fa-heat-legend" }, h("span", {}, h("i", { style: `background:${HOT}` }), "Streams that give heat"), h("span", {}, h("i", { style: `background:${COLD}` }), "Streams that take heat"), [...d.exchangers].some(x => ["hot", "cold"].some(k => shareText(x.bands[k]))) ? h("span", {}, h("i", { class: "is-shared" }), "Light, with a %: other streams lie at the same temperatures; this part belongs to the exchanger") : null),
      imageButtons(curves, "chepta-heat-exchangers-curves", "energy-hx-curves")] : []),
    h("div", { class: "fa-run-folds" },
      why.rows.length ? fold("hx-why", "Where heat could still be reused", table("Where heat could still be reused", "energy-hx-why", [head("Where", null, null), head("Heat", "kW")], [...why.rows.map(r => h("tr", {}, h("th", { scope: "row" }, r.what), num(kwW(r.kW)))), h("tr", { class: "is-sum" }, h("th", { scope: "row" }, "Together"), num(kwW(why.total)))])) : null,
      open.length ? fold("hx-open", "What still needs steam or cooling water", table("What still needs steam or cooling water", "energy-hx-open", [head("Stream", null, null), head("Needs", null, null), ...(uses ? [head("Utility", null, null)] : []), head("Heat", "kW"), head("From", tu), head("To", tu)], open.map(r => h("tr", {}, h("th", { scope: "row" }, r.name), h("td", {}, r.needs), uses ? h("td", {}, levelOf.get(r.id)) : null, num(kwO(r.kW)), num(T(r.from_K)), num(T(r.to_K)))))) : null,
      fold("hx-more", "Remarks on this design", h("ul", { class: "fa-run-notes" }, ...[L.unitWords(d), "All exchangers work in counterflow. Pressure drop, cost, distance and safety are not counted.", ...notes].map(x => h("li", {}, x))))),
    files);

  // ---- one exchanger marked in all places
  const mark = x => {
    for (const e of root.querySelectorAll("[data-x]")) e.classList.toggle("is-on", e.dataset.x === x);
    const r = rowOf.get(x);
    reads.textContent = r ? `${r.id}: ${r.from} to ${r.to}, ${kwX(r.kW)} kW${r.closest_K == null ? "" : `, closest difference ${r.closest_K.toFixed(1)} K`}` : rows.length ? "Point at an exchanger to see it in all places" : "No exchanger yet";
  };
  const of = ev => ev.target.closest?.("[data-x]")?.dataset.x ?? null;
  for (const e of ["pointerover", "focusin"]) root.addEventListener(e, ev => { const x = of(ev); if (x) mark(x); });
  for (const e of ["pointerout", "focusout"]) root.addEventListener(e, ev => { if (of(ev)) mark(N.pick); });
  mark(N.pick);
  return root;

  function shareText(b) { return b && b.share < 0.995 ? `${Math.max(1, Math.round(100 * b.share))} %` : null; }

  /** What makes a drawn thing a control: with the mouse, a finger and the keyboard. */
  function control(g, label, fk, act) {
    for (const [k, v] of [["role", "button"], ["tabindex", "0"], ["aria-label", label], ["data-fk", fk]]) g.setAttribute(k, v);
    g.addEventListener("click", ev => { ev.stopPropagation(); act(); });
    g.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); act(); } });
  }

  /** The grid: hot streams on top from left to right, cold ones below from right to left. */
  function gridDrawing() {
    const wide = room >= 560, g = L.gridLayout(d, { room, names: wide ? 150 : 104 }), svg = s("svg", { viewBox: `0 0 ${g.W} ${g.H}`, width: g.W, height: g.H, role: "group", "aria-label": "Streams as lines, exchangers as joined circles" });
    const colour = kind => (kind === "hot" ? HOT : COLD), put = (parent, x, y, words, more = {}) => text(parent, x, y, words, { "font-size": 11, fill: FG2, ...more }), kwG = kwFormat(d.exchangers.map(x => x.duty_kW).concat(d.uncovered.map(x => x.duty_kW)));
    if (g.scarce) {
      const { x0, x1 } = g.scarce, P = d.targets.pinch, m = (x0 + x1) / 2;
      if (x1 > x0) s("rect", { x: x0, y: 16, width: x1 - x0, height: g.H - 20, fill: "var(--fug-rule)", "fill-opacity": 0.5 }, svg); else s("line", { x1: m, x2: m, y1: 16, y2: g.H - 4, stroke: FG2, "stroke-width": 1.5, "stroke-dasharray": "5 4" }, svg);
      const words = `Heat is scarcest: ${T(P.T_hot_K)} / ${T(P.T_cold_K)} ${tu}`, half = 3.1 * words.length;
      put(svg, Math.min(g.W - half - 4, Math.max(half + 4, m)), 11, words, { "text-anchor": "middle" });
    }
    const chosen = new Set([form.hot, form.cold].filter(Boolean));
    for (const l of g.lines) {
      const line = s("g", { class: `fa-net-line${chosen.has(l.stream) ? " is-chosen" : ""}` }, svg), hot = l.kind === "hot", x = counted.get(l.stream);
      s("line", { x1: l.x0, x2: l.x1, y1: l.y, y2: l.y, stroke: colour(l.kind), "stroke-width": chosen.has(l.stream) ? 4 : 2 }, line);
      if (!l.main) continue;
      const tip = hot ? l.x1 : l.x0, back = hot ? -8 : 8;
      s("path", { d: `M${tip},${l.y}l${back},-4.5v9z`, fill: colour(l.kind) }, line);
      const words = name(l.stream), most = wide ? 21 : 14, short = words.length > most ? `${words.slice(0, most - 1)}…` : words;
      put(line, 2, l.y - 2, short, { fill: FG, "font-size": 12 }); put(line, 2, l.y + 12, `${hot ? "gives" : "takes"} ${kwL(x.duty_kW)} kW`);
      s("title", {}, line).textContent = `${words}: ${hot ? "gives" : "takes"} ${kwL(x.duty_kW)} kW, ${degrees(x.T_supply_K)} to ${degrees(x.T_target_K)}`;
      s("rect", { x: 0, y: l.y - 17, width: g.W, height: 34, fill: "transparent" }, line);
      line.addEventListener("click", () => choose(l.kind, l.stream));   // with the keyboard: the two lists of the form
    }
    for (const j of g.joins) s("line", { x1: j.x, x2: j.x, y1: j.y0, y2: j.y1, stroke: colour(j.kind), "stroke-width": 2 }, svg);
    for (const q of g.shares) put(svg, q.x, q.y, `${Math.round(100 * q.share)} %`);
    for (const q of g.temps) if (q.T_K != null) put(svg, q.x, q.y, T(q.T_K));
    const kw = (parent, x, y, v, more = {}) => { const words = `${v} kW`, w = 6.7 * words.length; s("rect", { x: x - w / 2, y: y - 10, width: w, height: 13, fill: BG }, parent); put(parent, x, y, words, { "text-anchor": "middle", ...more }); };
    const shape = (parent, at, label, colourOf) => { const w = g.nodeWidth(label), r = g.radius; s("rect", { x: at.x - w / 2, y: at.y - r, width: w, height: 2 * r, rx: r, fill: BG, stroke: colourOf, "stroke-width": 2 }, parent); put(parent, at.x, at.y + 4, label, { fill: FG, "text-anchor": "middle", class: "is-name" }); };
    // what is still heated and cooled: smaller words, no control
    for (const q of g.ends) { const e = s("g", {}, svg); s("title", {}, e).textContent = `${name(q.stream)} still needs ${q.kind === "heater" ? "heating" : "cooling"}: ${kwG(q.kW)} kW`; shape(e, q, q.kind === "heater" ? "H" : "C", q.kind === "heater" ? HOT : COLD); kw(e, q.x, q.y + 25, kwG(q.kW)); if (uses) { const words = levelOf.get(q.stream), w = 6.7 * words.length; s("rect", { x: q.x - w / 2, y: q.y + 27, width: w, height: 13, fill: BG }, e); put(e, q.x, q.y + 37, words, { "text-anchor": "middle" }); } }
    for (const n of g.nodes) {
      const r = rowOf.get(n.id), e = s("g", { class: "fa-net-x", "data-x": n.id }, svg), low = n.cold ?? n.hot;
      s("title", {}, e).textContent = `${n.id}: ${r.from} to ${r.to}, ${kwX(r.kW)} kW`;
      if (n.hot && n.cold) s("line", { x1: n.hot.x, y1: n.hot.y, x2: n.cold.x, y2: n.cold.y, stroke: FG, "stroke-width": 2 }, e);
      // room for a finger around the line and the circles
      if (n.hot && n.cold) s("line", { x1: n.hot.x, y1: n.hot.y, x2: n.cold.x, y2: n.cold.y, stroke: "transparent", "stroke-width": 24, class: "is-room" }, e);
      for (const at of [n.hot, n.cold]) if (at) s("circle", { cx: at.x, cy: at.y, r: 20, fill: "transparent" }, e);
      for (const at of [n.hot, n.cold]) if (at) shape(e, at, n.id, r.near ? "var(--fa-mark)" : FG);
      kw(e, low.x, low.y + 25, kwX(r.kW), { fill: FG });
      if (r.kind === "exchanger") control(e, `${n.id}: ${r.from} to ${r.to}, ${kwX(r.kW)} kW. Change it`, `energy-hx-g-${n.id}`, () => pick(n.id));
    }
    return svg;
  }

  /** The two composite curves with a band for each exchanger: outside the hot curve and outside the cold one. */
  function drawCurves(box) {
    const { hot, cold } = t.composite, both = [["hot", hot, HOT], ["cold", cold, COLD]].filter(c => c[1].length), W = Math.round(Math.min(860, Math.max(320, room || 640))), ys = both.flatMap(c => c[1].map(q => tShow(q[1]))), low = Math.min(...ys), tall = Math.max(...ys) - low || 1, most = Math.max(...both.flatMap(c => c[1].map(q => q[0])));
    drawPlot(box, { compact: false, size: { W, H: W < 480 ? 340 : 400, R: 24 }, y: [low - 0.16 * tall, low + 1.12 * tall], x0: -0.05 * most, x1: 1.02 * most, xLabel: "Heat, kW", yLabel: `T, ${tu}`, aria: "The exchangers of the design on the composite curves", show: () => [],
      series: both.map(([, c, color]) => ({ label: false, color, segments: [{ points: c.map(([x, K]) => ({ x, y: tShow(K) })) }] })), overlay: ({ svg, sx, sy }) => bands(svg, sx, sy, Object.fromEntries(both.map(([k, c]) => [k, c])), W) });
    box.firstElementChild.setAttribute("role", "group");
  }
  function bands(svg, sx, sy, curve, W) {
    // short bands choose the place of their name first
    const taken = [], points = [], both = c => Object.values(c).map(v => v.map(([H, K]) => [sx(H), sy(tShow(K))])), lanes = { hot: [], cold: [] }, THICK = 10, all = [];
    for (const x of d.exchangers) for (const side of ["hot", "cold"]) {
      const b = x.bands[side];
      if (!b) continue;
      const a = Math.min(b.from.H_kW, b.to.H_kW), e = Math.max(b.from.H_kW, b.to.H_kW), c = curve[side];
      // the stretch of the curve in the drawing, at least 3 px long
      const at = (H, K) => [sx(H), sy(tShow(K))], [low, high] = b.from.T_K <= b.to.T_K ? [b.from, b.to] : [b.to, b.from], pts = [at(a, low.T_K), ...c.filter(([H]) => H > a && H < e).map(q => at(...q)), at(e, high.T_K)].reduce((v, q, i, all) => { const p0 = v.at(-1), far = !p0 || Math.hypot(q[0] - p0[0], q[1] - p0[1]) > 5; if (far) v.push(q); else if (i === all.length - 1) { if (v.length > 1) v.pop(); v.push(q); } return v; }, []);
      if (pts.length < 2) pts.push([pts[0][0] + 3, pts[0][1]]);
      const x0 = pts[0][0], x1 = pts.at(-1)[0], y0 = pts.at(-1)[1], y1 = pts[0][1], hits = q => q.x0 < x1 - 0.5 && x0 < q.x1 - 0.5 || (q.y0 < y1 - 0.5 && y0 < q.y1 - 0.5);
      let lane = 0; while (lanes[side].some(q => q.lane === lane && hits(q))) lane++;
      lanes[side].push({ lane, x0, x1, y0, y1 }); all.push({ x, side, pts, lane, part: shareText(b) });
    }
    const names = [], bottom = svg.viewBox.baseVal.height - 46;   // above the axis
    for (const { x, side, pts, lane, part } of all) {
      // away from the other curve: the hot band above and left, the cold one below and right
      const sign = side === "hot" ? 1 : -1, near = 4 + lane * (THICK + 2), off = k => pts.map((q, i) => { const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)], dx = p1[0] - p0[0], dy = p1[1] - p0[1], n = Math.hypot(dx, dy) || 1; return [q[0] + sign * k * dy / n, q[1] - sign * k * dx / n]; });
      const join = v => v.map(q => q.map(z => z.toFixed(1)).join(",")).join("L"), g = s("g", { class: "fa-net-band", "data-x": x.id }, svg), color = side === "hot" ? HOT : COLD, r = rowOf.get(x.id);
      s("title", {}, g).textContent = `${x.id}: ${kwX(x.duty_kW)} kW, ${side === "hot" ? "taken from" : "given to"} ${side === "hot" ? r.from : r.to}${part ? `. ${part} of the heat of this stretch; the rest belongs to other streams at the same temperatures` : ""}`;
      s("path", { d: `M${join(off(near))}L${join(off(near + THICK).reverse())}Z`, fill: color, "fill-opacity": part ? 0.25 : 0.7, stroke: color, "stroke-width": 1, ...(part ? { "stroke-dasharray": "3 2" } : {}) }, g);
      const words = part ? `${x.id} ${part}` : x.id, w = 6.6 * words.length; for (const q of [near, near + THICK / 2, near + THICK]) { const line = off(q); line.forEach((a, i) => { const b = line[i + 1] ?? a, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6)); for (let k = 0; k < n; k++) points.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }); }
      names.push({ x, side, g, r, words, w, sign, off, near, pts, long: Math.hypot(pts.at(-1)[0] - pts[0][0], pts.at(-1)[1] - pts[0][1]) });
    }
    for (const c of both(curve)) points.push(...c);
    for (const { x, side, g, r, words, w, sign, off, near, pts } of names.sort((a, b) => a.long - b.long)) {
      const mid = off(near + THICK)[Math.floor(pts.length / 2)], m = pts.length === 2 ? off(near + THICK).reduce((a, q) => [a[0] + q[0] / 2, a[1] + q[1] / 2], [0, 0]) : mid;
      // the name beside the band, moved away until it covers no other name
      let X, Y, k = 0, free = false;
      for (; k < 12 && !free; k++) for (const aside of [0, -30, 30, -60, 60]) {
        X = Math.min(W - w / 2 - 4, Math.max(64 + w / 2, m[0] - sign * (6 + w / 4 + 4 * k) + aside)); Y = m[1] + (side === "hot" ? -5 - 13 * k : 14 + 13 * k);
        free = Y > 12 && Y < bottom && !taken.some(q => Math.abs(q.X - X) < (q.w + w) / 2 + 4 && Math.abs(q.Y - Y) < 12) && !points.some(q => Math.abs(q[0] - X) < w / 2 + 1 && q[1] > Y - 10 && q[1] < Y + 3);
        if (free) break;
      }
      taken.push({ X, Y, w });
      if (Math.hypot(X - m[0], Y - m[1]) > 34 + w / 4) s("line", { x1: m[0], y1: m[1], x2: X, y2: Y + (side === "hot" ? 3 : -10), stroke: FG2, "stroke-width": 1 }, g);
      text(g, X, Y, words, { "text-anchor": "middle", "font-size": 11, fill: FG });
      if (r.kind === "exchanger") g.addEventListener("click", () => pick(x.id));   // with the keyboard: the drawing above or the table
    }
  }

  /** One page for others: the table, both drawings in light colours, the exchangers. It opens in any browser and prints on paper. */
  function report() {
    const doc = document.documentElement, was = doc.getAttribute("data-theme"), esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]), marked = N.pick;
    let pictures;
    mark(null); doc.setAttribute("data-theme", "light");
    try { pictures = [grid, curves].map(b => svgText(b.querySelector("svg"))); } finally { if (was == null) doc.removeAttribute("data-theme"); else doc.setAttribute("data-theme", was); mark(marked); }
    const tab = (heads, body) => `<table><thead><tr>${heads.map(x => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${body.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table>`, title = state.title ? `Heat exchangers: ${state.title}` : "Heat exchangers between the streams";
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title><style>@page{size:A4 landscape;margin:12mm}body{font:13px/1.45 system-ui,sans-serif;color:#15191d;background:#fff;max-width:1000px;margin:16px auto;padding:0 12px}h1{font-size:20px}h2{font-size:14px;margin:18px 0 6px}table{border-collapse:collapse}th,td{border-bottom:1px solid #dde1e5;padding:4px 14px 4px 0;text-align:right;font-variant-numeric:tabular-nums}th:first-child,td:first-child,.x td:nth-child(-n+3),.x th:nth-child(-n+3){text-align:left}figure{margin:0;overflow-x:auto;break-inside:avoid}svg{max-width:100%;height:auto}p{color:#4c555e}</style></head><body><h1>${esc(title)}</h1>
${tab(["kW", "Today", "With this design", "Least possible", "Saved"], L.designRows(d))}<p>Smallest temperature difference chosen: ${+d.dTmin_K.toPrecision(4)} K. ${esc(L.unitWords(d))}</p>${lost.length ? `<p><b>Not counted, because it has no place any more:</b> ${esc(lost.map(u => `${u.id}: ${u.why}`).join(" "))}</p>` : ""}
${uses ? utilityTables(uses, { T: K => (K == null ? null : +tShow(K).toFixed(1)), unit: tu }, !!settings?.network).map((q, i) => `<h2>${esc(q.name)}</h2>${tab(q.columns.map(c => (c.unit ? `${c.label}, ${c.unit}` : c.label)), q.rows.filter(r => i === 0 || r[0] === "Cost per year, $" || r.slice(1).some(v => v > 0)).map(r => r.map(v => (typeof v === "number" ? v.toLocaleString("en-US", { maximumSignificantDigits: 4, maximumFractionDigits: 1 }) : v ?? "–"))))}`).join("") : ""}
<h2>The design</h2><figure>${pictures[0]}</figure>${rows.length ? `<div class="x">${tab(["Name", "From", "To", "Heat, kW", `Hot side, ${tu}`, `Cold side, ${tu}`, "Closest, K"], rows.map(r => [r.id, r.from, r.to, kwX(r.kW), pair(r.hot), pair(r.cold), r.closest_K == null ? "–" : `${r.closest_K.toFixed(1)}${r.near ? ` (less than the ${+d.dTmin_K.toPrecision(4)} K chosen)` : ""}`]))}</div>` : ""}
<h2>The exchangers on the curves</h2><figure>${pictures[1]}</figure><p>Orange: streams that give heat. Blue: streams that take heat. A light band with a %: other streams lie at the same temperatures, and this part belongs to the exchanger.</p>
<p>A study from temperatures and heat only: no pressure drop, cost, distance, safety or start-up. Calculated with CHEPTA ${esc(pkg.version)}, ${new Date().toISOString().slice(0, 10)}.</p></body></html>`;
  }
}
