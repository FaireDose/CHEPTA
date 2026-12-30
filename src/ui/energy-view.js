/**
 * The Energy page of the Flowsheet workspace (proposal 0031, step A3; docs/ENERGY_USE.md): the canvas's Energy tab. From top to bottom: how much heat the
 * plant could reuse with a table of what it uses and needs, where the heat can be saved, the two curves, the streams with a box each, and the explanations
 * in folds, and below the streams the exchangers to try (heat-network-view.js, step A6). Built like the Cost page (cost-view.js) and in its style.
 *
 * Every number comes from the heat targets of the engine (energy-logic.js, heatAnswer). What the person sets goes into the flowsheet's heatIntegration,
 * with the flowsheet's own Undo; it starts no new solution.
 *
 * A view (layer 6).
 */
import { h, text } from "./dom.js";
import { icon } from "./icons.js";
import { warning, problemsWarning } from "./warning.js";
import { drawPlot } from "./plot.js";
import { calculatedFlowsheet } from "./app-logic.js";
import { tLabel, tToDisplay } from "./properties-logic.js";
import { typedNumber } from "./cost-logic.js";
import { DTMIN_DEFAULT_K } from "../flowsheet/heat-settings.js";
import { networkPart } from "./heat-network-view.js";
import { utilitiesPart } from "./heat-utilities-view.js";
import { siteOf } from "./heat-utilities-logic.js";
import { answerKw, answerRows, curveAt, errorWords, headline, heatAnswer, kwFormat, notCounted, notYet, placeRows, remarks, streamRows, toggled, withSettings } from "./energy-logic.js";

export const MANUAL_URL = "https://github.com/FaireDose/CHEPTA/blob/main/docs/ENERGY_USE.md";
const BOUND = new WeakSet();

/** What the view keeps while the window is open: the open folds, the last answer, a typed value that is wrong. Never saved. */
function energyUi(ui) {
  const E = (ui.energy ??= {});
  E.open ??= new Set();
  return E;
}

/**
 * Draw the page into `box`. env: { get, set, ui, uid, solve }, as for the Cost page. ui.energy.sol is the solution of the flowsheet as the drawing shows it
 * (flowsheet-view.js, solution).
 */
export function energyPage(box, env) {
  const { get, set, ui, uid } = env, E = energyUi(ui), state = get(), sol = E.sol, u = state.units, fs = state.flowsheet, blocks = new Map(fs.blocks.map(b => [b.id, b]));
  // a field left by a press or with the Tab key: its change waits until the press is over, so that neither the press nor the next field is lost
  if (!BOUND.has(box)) {
    BOUND.add(box);
    const release = () => setTimeout(() => { const now = energyUi(ui), waiting = now.waiting ?? []; now.down = false; now.waiting = []; for (const work of waiting) work(); }, 0);
    box.addEventListener("pointerdown", () => {
      energyUi(ui).down = true;
      const doc = box.ownerDocument, ends = ["pointerup", "pointercancel"], up = () => { for (const t of ends) doc.removeEventListener(t, up, true); release(); };
      for (const t of ends) doc.addEventListener(t, up, true);
    }, true);
    box.addEventListener("keydown", ev => { if (ev.key === "Tab") { energyUi(ui).down = true; release(); } }, true);
  }
  const calm = work => { if (E.down) (E.waiting ??= []).push(work); else work(); };
  const again = () => energyPage(box, env);
  const btn = (label, fk, click, ico) => h("button", { type: "button", class: "fa-mini", "data-fk": fk, on: { click } }, ico ? icon(ico, 14) : null, label);
  const fold = (id, title, ...children) => {
    const d = h("details", { class: "fa-cost-fold", open: E.open.has(id) }, h("summary", { "data-fk": `energy-fold-${id}` }, title), h("div", { class: "fa-cost-foldbody" }, ...children));
    d.addEventListener("toggle", () => { if (d.open) E.open.add(id); else E.open.delete(id); });
    return d;
  };
  const done = (...nodes) => {
    const doc = box.ownerDocument, had = box.contains(doc.activeElement) ? doc.activeElement.closest("[data-fk]")?.dataset.fk : null;
    box.replaceChildren(h("section", { class: "fa-cost fa-heat", tabindex: "-1", "aria-labelledby": `fa-heat-h-${uid}`, "data-fk": "energy-page" }, ...nodes.filter(Boolean)));
    if (had) (box.querySelector(`[data-fk="${CSS.escape(had)}"]`) ?? box.firstElementChild).focus({ preventScroll: true });
  };
  const header = h("header", { class: "fa-ds-head" }, h("h2", { id: `fa-heat-h-${uid}` }, "Heating and cooling"), h("a", { class: "fa-ds-manual", href: MANUAL_URL, target: "_blank", rel: "noopener", "data-fk": "energy-manual" }, "Manual"));
  const empty = (title, text, ...more) => h("div", { class: "fa-cost-none", role: "status", "data-fk": "energy-none" }, h("p", {}, h("strong", {}, title)), h("p", {}, text), ...more);

  const waiting = notYet(sol);
  if (waiting) { done(header, empty(waiting[0], waiting[1], waiting[2] ? btn("Solve", "energy-solve", () => env.solve(), "solve") : null)); return; }

  // ---- the answer, calculated once for the same solution and settings
  const settings = fs.heatIntegration ?? null, { network: design, utilities: listed, ...own } = settings ?? {};
  function answer(s) {
    const key = JSON.stringify({ ...s, network: undefined, utilities: undefined });   // the design of exchangers and the utilities change no target
    if (E.last?.result !== sol.result || E.last.key !== key) {
      const last = { result: sol.result, key };
      try { last.t = heatAnswer({ flowsheet: calculatedFlowsheet(get()), userData: get().userData ?? null, result: sol.result, settings: s }); } catch (e) { if (!e.code) throw e; last.error = e; }
      E.last = last;
    }
    return E.last;
  }
  /** Take other settings: make(settings) → the new ones. What the engine refuses is not taken and is said at `at`. */
  const change = (make, at) => calm(() => {
    const before = get().flowsheet.heatIntegration ?? null;
    let next, e;
    try { next = make(before); e = answer(next).error; } catch (x) { if (!x.code) throw x; e = x; }
    E.error = e && e.details?.reason !== "NO_STREAMS" ? { at, text: errorWords(e).text } : null;
    if (E.error) { again(); return; }
    E.draft = null;
    set({ flowsheet: withSettings(get().flowsheet, next) });
    again();
  });
  const { t, error } = answer(settings), streams = t?.streams ?? error.details?.streams ?? [];
  const wrongAt = at => (E.error?.at === at ? h("p", { class: "fa-cost-wrong", id: `energy-e-${uid}`, role: "alert" }, E.error.text) : null);
  const usual = () => (Object.keys(own).length ? btn("Back to the usual settings", "energy-usual", () => change(s => (s?.network || s?.utilities ? { ...(s.network ? { network: s.network } : {}), ...(s.utilities ? { utilities: s.utilities } : {}) } : null), "usual"), "undo") : null);
  const kept = design?.exchangers.length ? h("p", { class: "fa-cost-note", "data-fk": "energy-hx-kept" }, "Your design of heat exchangers is kept. It comes back when its streams count.") : null;

  // ---- the field and the streams: also there when nothing is counted
  const dT = settings?.dTmin_K ?? DTMIN_DEFAULT_K, dId = `energy-dt-${uid}`, wrong = wrongAt("dt");
  const input = h("input", { type: "text", inputmode: "decimal", id: dId, "data-fk": "energy-dt", value: E.draft ?? String(dT), maxlength: 20, autocomplete: "off", "aria-invalid": wrong ? "true" : undefined, "aria-describedby": wrong ? `energy-e-${uid}` : undefined,
    on: { change: ev => {
      const text = ev.target.value.trim(), v = typedNumber(text);
      if (v?.error || v < 0) { E.draft = text; E.error = { at: "dt", text: v?.error ?? "Type a number of 0 or more." }; calm(again); return; }
      change(s => ({ ...(s ?? {}), dTmin_K: v ?? DTMIN_DEFAULT_K }), "dt");
    } } });
  const field = h("div", { class: "fa-cost-field fa-heat-dt", title: "How much hotter the stream that gives heat must be. Smaller: less steam, larger exchangers" }, h("label", { for: dId }, "Smallest temperature difference", h("small", {}, ", K")), h("div", { class: "fa-cost-in" }, input), wrong);

  const rows = streamRows(streams, blocks), kwS = kwFormat(rows.map(r => r.kW)), T = K => (K == null ? "–" : tToDisplay(K, u).toFixed(1));
  const num = (...kids) => h("td", { class: "fug-num" }, ...kids), head = (text, small, cls = "fug-num") => h("th", { scope: "col", class: cls }, text, small ? h("small", {}, small) : null);
  const table = (label, fk, heads, body) => h("div", { class: "fug-scroll" }, h("table", { class: "fa-table fa-heat-table", "aria-label": label, "data-fk": fk }, h("thead", {}, h("tr", {}, ...heads)), h("tbody", {}, ...body)));
  const streamTable = rows.length ? h("section", { class: "fa-heat-part", "aria-label": "Streams" }, h("h3", {}, "Streams that are heated or cooled"),
    table("Streams that are heated or cooled", "energy-streams", [head("Counts", null, null), head("From", tLabel(u)), head("To", tLabel(u)), head("Heat", "kW")],
      rows.map(r => h("tr", { class: r.on ? "" : "is-out" }, h("th", { scope: "row" }, h("label", { class: "fa-heat-box" }, h("input", { type: "checkbox", "data-fk": `energy-s-${r.id}`, checked: r.on, disabled: r.fixed, on: { change: ev => { const on = ev.target.checked; change(s => toggled(s, streams, r.id, on), r.id); } } }),
        h("span", {}, r.name, h("small", {}, r.hot ? "gives heat" : "takes heat"), r.reason ? h("small", { class: "fa-heat-why" }, `Left out: ${r.reason}`) : null)), wrongAt(r.id)), num(T(r.from_K)), num(T(r.to_K)), num(kwS(r.kW))))), usual()) : null;

  if (error) {
    if (error.details?.reason === "NO_STREAMS") {
      done(header, streams.length ? empty("No stream is counted.", rows.every(r => r.fixed) ? "What this flowsheet heats or cools has no path of temperatures. Draw a heater or a cooler to see the answer." : "Tick a stream below, or add a heater or a cooler to the flowsheet.")
        : empty("Nothing in this flowsheet is heated or cooled.", "Add a heater, a cooler or a column, and solve it to see how much heat can be reused."), kept, streamTable);
      return;
    }
    const e = errorWords(error);
    done(header, warning(e.text, { title: "The answer cannot be calculated with these streams", open: true, attrs: { role: "alert", "data-fk": "energy-error" }, details: [h("div", { class: "fa-in-actions" },
      e.block && blocks.has(e.block) ? btn(`Leave ${e.block} out`, "energy-leave", () => change(s => ({ ...(s ?? {}), include: (s?.include ?? []).filter(x => x !== e.block), exclude: [...(s?.exclude ?? []), e.block] }), "leave"), "minus") : null, usual())] }), wrongAt("leave"), wrongAt("usual"), kept);
    return;
  }

  // ---- 1. how much
  const [title, under] = headline(t);
  const answerTable = table("Heating and cooling of the plant", "energy-answer", [head("", null, null), head("Used now", "kW"), head("Least possible", "kW"), head("Could be saved", "kW"), head("Share", "%")],
    answerRows(t).map(([what, now, least, saved, part]) => h("tr", {}, h("th", { scope: "row" }, what), num(now), num(least), num(h("b", {}, saved)), num(part.replace(/ %$/, "")))));
  const top = h("div", { class: "fa-heat-top" }, h("div", { "data-fk": "energy-headline", role: "status" }, h("p", { class: "fa-cost-big" }, title), h("p", { class: "fa-in-hint" }, under)), field);
  const missing = notCounted(streams, blocks), out = missing ? h("p", { class: "fa-cost-note", "data-fk": "energy-out" }, missing) : null;

  // ---- 2. where
  const places = placeRows(t, blocks), kwP = answerKw(t);
  const where = places.rows.length ? h("section", { class: "fa-heat-part", "aria-label": "Where heat can be saved" }, h("h3", {}, "Where it can be saved"),
    table("Where heat can be saved", "energy-places", [head("Where", null, null), head("What happens now", null, null), head("Heat", "kW")],
      [...places.rows.map(r => h("tr", {}, h("th", { scope: "row" }, r.name), h("td", {}, r.why), num(kwP(r.kW), r.of ? h("small", {}, `of ${kwP(r.of)}`) : null))),
        places.rows.length > 1 ? h("tr", { class: "is-sum" }, h("th", { scope: "row" }, "Together"), h("td", {}), num(kwP(places.total))) : null].filter(Boolean))) : null;

  // ---- the utilities of the site, with the prices of the Cost page (heat-utilities-view.js)
  const prices = ui.cost?.prices ?? null;
  let site = null, siteError = null;
  try { site = siteOf({ settings, cost: state.cost ?? null, prices }); } catch (e) { if (!e.code) throw e; siteError = e; }

  // ---- 3. the curves
  const tu = tLabel(u), tShow = K => tToDisplay(K, u), toPoints = curve => [{ points: curve.map(([H, K]) => ({ x: H, y: tShow(K) })) }], span = v => (v.length > 1 ? `${v[0].toFixed(1)} to ${v[1].toFixed(1)}` : v[0].toFixed(1));
  const { hot, cold } = t.composite, colour = { hot: "var(--fug-s2)", cold: "var(--fug-s1)", net: "var(--fug-s3)" }, both = [["hot", hot, "Streams that give heat", "give heat at"], ["cold", cold, "Streams that take heat", "take heat at"]].filter(c => c[1].length);
  const shown = curve => curve.map(([H, K]) => [H, tShow(K)]), heatMax = Math.max(...both.flatMap(c => c[1].map(p => p[0]))), kwC = kwFormat([heatMax]);
  const composite = chart({ id: "composite", title: "Composite curves", note: "Where one line lies above the other, the plant can heat itself.", legend: both.map(([k, , name]) => [colour[k], name]),
    plot: { series: both.map(([k, c, name]) => ({ name, label: false, color: colour[k], segments: toPoints(c) })), x0: 0, x1: heatMax, xLabel: "Heat, kW", yLabel: `T, ${tu}`, aria: "Composite curves: temperature against heat, of the streams that give heat and of those that take it" },
    at: x => both.map(([, c]) => curveAt(shown(c), x)), read: (x, v) => `${kwC(x)} kW: ${both.map(([, , , verb], i) => (v[i].length ? `${verb} ${span(v[i])} ${tu}` : null)).filter(Boolean).join(", ")}` });
  const net = shown(t.grand), flowMax = Math.max(...net.map(p => p[0])), kwG = kwFormat([flowMax]), byT = net.map(([q, y]) => [y, q]);
  // each utility is a line of its own, at its temperature on the shifted scale
  const least = site?.answer(t), top_K = Math.max(...t.grand.map(q => q[1]), ...(least?.levels ?? []).flatMap(l => l.line ?? []).map(q => q[1] ?? 0)), sideColour = { hot: "var(--fug-s2)", cold: "var(--fug-s1)" };
  const levelLines = (least?.levels ?? []).filter(l => l.line).map(l => ({ name: l.id, label: false, color: sideColour[l.side], width: 3, segments: [{ points: l.line.map(([x, K]) => ({ x, y: tShow(K ?? top_K + 12) })) }] }));
  const nameLevels = ({ svg, sx, sy }) => {
    const taken = [];
    for (const l of levelLines) {
      const [a, b] = l.segments[0].points, w = 6.4 * l.name.length; let X = Math.min(330 - w, Math.max(62, (sx(a.x) + sx(b.x)) / 2 - w / 2)), Y = sy(Math.max(a.y, b.y)) - 5;
      while (taken.some(q => Math.abs(q.Y - Y) < 13 && X < q.X + q.w + 4 && q.X < X + w + 4)) Y -= 13;
      taken.push({ X, Y, w }); text(svg, X, Y, l.name, { "font-size": 12, fill: "var(--fug-fg)", class: "fa-site-name" });
    }
  };
  const grand = chart({ id: "grand", title: "Grand composite curve", note: "How much heat passes down at each temperature. At zero, heat is scarcest.", legend: [[colour.net, "Heat passed down"], ...(levelLines.length ? [...new Set(least.levels.filter(l => l.line).map(l => l.side))].map(k => [sideColour[k], k === "hot" ? "Heating utilities" : "Cooling utilities"]) : [])],
    plot: { by: "y", series: [{ name: "Heat passed down", label: false, color: colour.net, segments: [{ points: net.map(([x, y]) => ({ x, y })) }] }, ...levelLines], ...(levelLines.length ? { overlay: nameLevels } : {}), x0: 0, x1: flowMax, xLabel: "Heat flow, kW", yLabel: `Shifted T, ${tu}`, aria: "Grand composite curve: shifted temperature against heat flow" },
    at: y => [curveAt(byT, y)], read: (y, v) => (v[0].length ? `${y.toFixed(1)} ${tu}: ${v[0].map(kwG).join(" to ")} kW` : `${y.toFixed(1)} ${tu}`) });

  // ---- 4. exchangers to try (heat-network-view.js)
  const network = networkPart({ t, site, settings, blocks, state, E, set, get, ui, uid, undo: env.undo, calm, again, room: Math.floor(box.clientWidth || 0) - 8, tu, T, tShow, btn, fold, table, head, num });

  const withDesign = !!design?.exchangers.length, utilities = utilitiesPart({ t, site, error: siteError, u: site?.answer(t, E.net.d), withDesign, prices, settings, state, E, set, get, calm, again, tShow, tu, btn, fold, table, head, num, uid });

  // ---- 5. the explanations
  const p = t.pinch, half = `${+(t.dTmin_K / 2).toPrecision(4)} K`;
  const words = [["Least possible", "What is left when every hot stream heats cold streams as far as the temperatures allow."],
    ["Smallest temperature difference", "How much hotter the stream that gives heat must be. A smaller one saves more steam and needs larger exchangers."],
    ["Pinch", `The temperature at which heat is scarcest. Above it the plant lacks heat, below it the plant has too much. ${p ? `Here: ${T(p.T_hot_K)} ${tu} for the streams that give heat, ${T(p.T_cold_K)} ${tu} for those that take it.` : "This plant has none."} Steam used below it, cooling water used above it and heat passed across it are what could be saved.`],
    ["Composite curves", "All streams that give heat as one line, and all that take heat as another. What the lower line has more on the right is the heating needed, what the upper one has more on the left the cooling."],
    ["Grand composite curve", `The heat passed down from each temperature to the next colder one: at the top the heating needed, at the bottom the cooling. "Shifted" means that streams that give heat are drawn ${half} colder and the others ${half} warmer.`],
    ["Drawing of the design", "Each stream is a line: orange ones give heat and run from left to right, blue ones take heat and run from right to left. Two joined circles are an exchanger. H is a heater, C a cooler. A good design joins orange and blue on the same side of the broken line; a slanted exchanger brings heat over it, and that heat is then missing on the left."]];
  const more = [...remarks(t), ...(t.pinch?.more ? [`Heat is as scarce at ${t.pinch.more.map(q => `${T(q.T_shifted_K)} ${tu}`).join(", ")} (shifted); the hottest is given as the pinch.`] : []), ...(t.extrapolations ?? []).map(e => `Used outside its range: ${e.short ?? e.message}`)];
  const points = [...both.map(([, c, name]) => [name, "T", c]), ["Grand composite curve", "Shifted T", t.grand]];
  const pointTable = ([name, y, c]) => { const kw = kwFormat(c.map(q => q[0])); return h("div", {}, h("h4", {}, name), h("div", { class: "fug-scroll fa-tab-scroll", tabindex: "0", role: "region", "aria-label": `Points: ${name}` }, h("table", { class: "fa-table fa-heat-table", "aria-label": `Points: ${name}` }, h("thead", {}, h("tr", {}, head("Heat", "kW"), head(y, tu))), h("tbody", {}, ...c.map(([H, K]) => h("tr", {}, num(kw(H)), num(tShow(K).toFixed(2)))))))); };

  done(header, top, answerTable, out, problemsWarning(t.warnings.map(w => w.message), { what: "warnings", attrs: { role: "note", "data-fk": "energy-warnings" } }), where, utilities, h("div", { class: "fa-heat-charts" }, composite, grand), streamTable, network, h("div", { class: "fa-run-folds" },
    fold("words", "What the words mean", h("dl", { class: "fa-cost-origin fa-heat-words" }, ...words.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]))),
    fold("points", "The points of the curves", h("div", { class: "fa-heat-points" }, ...points.map(pointTable))),
    fold("limits", "Limits and remarks", h("ul", { class: "fa-run-notes" }, ...["The limit comes from temperatures only. It says nothing about cost, distance, safety or start-up.", ...(listed ? [] : ["All heating counts as one kind and all cooling as one kind, until you give the utilities of your site."]),
      "Exchangers that the flowsheet has already are counted with both of their streams.", "Heat of reactors is left out until you tick it.", ...more].map(x => h("li", {}, x))))));

  /** One chart: its title, the drawing, the legend, and the value under the pointer, also with the arrow keys. */
  function chart({ id, title: name, note, legend, plot, at, read }) {
    const area = h("div", { class: "fa-heat-plot", tabindex: "0", role: "group", "aria-label": `${name}. Arrow keys read the values`, "data-fk": `energy-chart-${id}` }), says = h("p", { class: "fa-heat-read", "aria-live": "polite", "data-fk": `energy-read-${id}` }, "Point at the chart to read it");
    const ys = plot.series.filter(s => !s.width).flatMap(s => s.segments[0].points.map(q => q.y)), [a, b] = plot.by === "y" ? [Math.min(...ys), Math.max(...ys)] : [plot.x0, plot.x1];
    let now = null;
    const move = drawPlot(area, { compact: true, size: { W: 340, H: 290, R: 22 }, ...plot, show: v => { now = Math.min(b, Math.max(a, v)); const found = at(now); says.textContent = read(now, found); return found; } });
    area.addEventListener("keydown", ev => {
      const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[ev.key];
      if (!step && ev.key !== "Home" && ev.key !== "End") return;
      ev.preventDefault(); move(ev.key === "Home" ? a : ev.key === "End" ? b : (now ?? (a + b) / 2) + step * (b - a) / 50);
    });
    return h("figure", { class: "fa-heat-chart" }, h("figcaption", {}, h("h3", {}, name), h("p", { class: "fa-in-hint" }, note)), area, h("p", { class: "fa-heat-legend" }, ...legend.map(([c, l]) => h("span", {}, h("i", { style: `background:${c}` }), l))), says);
  }
}
