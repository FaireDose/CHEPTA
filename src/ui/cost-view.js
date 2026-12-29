/**
 * The Cost view of the Flowsheet workspace (proposal 0032, step C6; docs/COST_USE.md, "On the screen"): a main view,
 * the canvas's Cost tab. Two parts, with the answer of both in the switch: "The machines" (here) and "Running the plant" (cost-running.js). The machines from
 * top to bottom: the total and the installed plant with their ranges, what is missing, the
 * table of the machines (a press on a row opens where its price comes from and what the person may change), equipment
 * that is not simulated, the settings, the person's own price file, and the downloads.
 *
 * Every number comes from costFlowsheet (cost-logic.js, estimate). Changes go into state.cost, the project's `cost`
 * section. The person's price file lives in ui.cost.file only: in the memory of this window, never in the state, so
 * neither a project, nor the automatic copy in the browser, nor an export holds its rows.
 *
 * A view (layer 6).
 */
import { h } from "./dom.js";
import { icon } from "./icons.js";
import { warning, problemsWarning } from "./warning.js";
import { saveFile, XLSX_TYPE } from "./save-file.js";
import { xlsx } from "./xlsx.js";
import { calculatedFlowsheet, parseT } from "./app-logic.js";
import { blockName } from "./flowsheet-logic.js";
import { tLabel, tToDisplay } from "./properties-logic.js";
import { readOwnPrices } from "../cost/own-prices.js";
import { ASSUMPTIONS } from "../cost/sizes.js";
import { BESIDE_ANSWERS } from "../cost/beside.js";
import { MATERIALS, MIXED } from "../cost/machine.js";
import {
  SIZE_WORDS, ASSUME_WORDS, LABEL_WORDS, checkText, PHASE_WORDS, NOT_AN_OFFER, ITEM_GROUPS, VACUUM_PUMP, DEFAULTS, plainText, giveWords, machineWords, unitsWords, percent, fieldWords, typedNumber, shownNumber, moneyText, rangeText,
  setMachine, resetMachine, isChanged, confirmMaterials, addItem, setItem, removeItem, setSetting, setBeside, BESIDE_WORDS, hiddenAssumptions, useFile, costHistory, stepCost, estimate, remarksOf, sorted, kindChoices, sizeFields, assumeFields, utilitySide, materialChoices,
  tidy, freeId, itemForm, itemOf, costCsvFile, costSheets, costFileName, pressureWords,
} from "./cost-logic.js";
import { runSheets, useRunFile } from "./cost-running-logic.js";
import { runningPart, runningShort, runningTrouble } from "./cost-running.js";
import pkg from "../../package.json" with { type: "json" };

const DOCS = "https://github.com/FaireDose/CHEPTA/blob/main/docs/";
export const MANUAL_URL = `${DOCS}COST_USE.md#on-the-screen`;
const FILE_HELP = `${DOCS}models/cost.md#your-own-price-file`;
const FILE_HEAD = "equipment,size,unit,material,max. pressure in bar,price,currency,year,includes\r\n";

const BOUND = new WeakSet();   // the boxes whose presses are followed

/** What the view keeps while the window is open: never saved. `file` is what readOwnPrices gave for the person's file. */
export function costUi(ui) {
  const C = (ui.cost ??= {});
  C.open ??= new Set(); C.order ??= "size"; C.drafts ??= {}; C.part ??= "machines";
  C.run ??= { drafts: {}, roles: {}, row: null };   // prices and roles that are not complete yet
  return C;
}

/**
 * Draw the page into `box`. env: { get, set, ui, uid }: get() gives the state of the moment, set(patch, options) changes it.
 * ui.cost.sol is the solution of the flowsheet as the drawing shows it (flowsheet-view.js, solution).
 */
export function costPage(box, env) {
  const { get, set, ui, uid } = env, C = costUi(ui);
  // a field left by pressing a button: the redraw waits until the press is over, so the press is not lost
  if (!BOUND.has(box)) {
    BOUND.add(box);
    const release = () => setTimeout(() => {
      const now = costUi(ui), waiting = now.waiting;
      now.pressed = now.waiting = false;
      if (waiting) costPage(box, env);
    }, 0);
    box.addEventListener("pointerdown", ev => {
      if (!ev.target.closest?.("button, summary, tr") || ev.target.closest("input, select, textarea, label")) return;
      costUi(ui).pressed = true;
      const doc = box.ownerDocument, ends = ["pointerup", "pointercancel"];
      const up = () => { for (const t of ends) doc.removeEventListener(t, up, true); release(); };
      for (const t of ends) doc.addEventListener(t, up, true);
    }, true);
    // the same for the Tab key: the field is left first, then drawn, so the focus reaches the next field
    box.addEventListener("keydown", ev => { if (ev.key === "Tab") { costUi(ui).pressed = true; release(); } }, true);
  }
  if (C.pressed) { C.waiting = true; return; }

  const doc = box.ownerDocument;
  /** Draw again, with the focus on `fk` or where it was. */
  function again(fk = null) {
    C.focus = fk;
    costPage(box, env);
  }
  const state = get(), sol = C.sol, cost = state.cost ?? null;
  const base = () => ({ flowsheet: calculatedFlowsheet(get()), userData: get().userData ?? null, result: C.sol.result, file: C.file ?? null, prices: C.prices ?? null });
  const R = C.run;
  /** Change the cost section: make(cost) → the new one. What the engine refuses is not taken, and is said at the field `at`. */
  function change(make, at = null, running = false) {
    try {
      const next = make(get().cost ?? null);
      estimate({ ...base(), cost: next, operating: running });

      C.error = null;
      set({ cost: next }, { canvas: false });
      return true;
    } catch (e) {
      if (e.code !== "BAD_INPUT") throw e;
      C.error = { at, text: plainText(e.message) };
      // what was typed stays in the field, to be corrected
      const typedIn = at && !at.startsWith("cost-p-") && box.querySelector(`input[data-fk="${CSS.escape(at)}"]`);
      if (typedIn) C.drafts[at] = typedIn.value.trim();
      again(at);
      return false;
    }
  }
  const say = (at, text) => { C.error = { at, text }; again(at); };

  const btn = (label, fk, click, { ico, title, cls = "fa-mini", pressed, disabled } = {}) => h("button", { type: "button", class: cls, "data-fk": fk, title, disabled: !!disabled,
    "aria-pressed": pressed == null ? undefined : String(pressed), on: { click } }, ico ? icon(ico, 14) : null, label);
  const seg = (label, choices, current, pick, fk) => h("div", { class: "fug-seg fa-seg", role: "group", "aria-label": label },
    ...choices.map(([v, text, title]) => h("button", { type: "button", title, "aria-pressed": String(current === v), "data-fk": `${fk}-${v}`, on: { click: () => pick(v) } }, text)));
  const fold = (id, title, ...children) => {
    const d = h("details", { class: "fa-cost-fold", open: C.open.has(id) }, h("summary", { "data-fk": `cost-fold-${id}` }, title), h("div", { class: "fa-cost-foldbody" }, ...children));
    d.addEventListener("toggle", () => { if (d.open) C.open.add(id); else C.open.delete(id); });
    return d;
  };
  /** An input or a list with its label, its unit, what is wrong with it, and the way back to CHEPTA's own value. */
  function field({ label, unit, value, options, fk, mine = false, theirs = false, onBack, on, hint, placeholder, mode = "decimal", list }) {
    const id = `${fk}-${uid}`, wrong = C.error?.at === fk ? C.error.text : null, note = wrong ? `${id}-e` : undefined, shown = C.drafts[fk] ?? value ?? "";
    const input = options
      ? h("select", { id, "data-fk": fk, "aria-describedby": note, on: { change: ev => on(ev.target.value) } }, ...options.map(([v, t]) => h("option", { value: v, selected: v === String(shown) }, t)))
      : h("input", { type: "text", id, "data-fk": fk, inputmode: mode === "text" ? undefined : "decimal", value: shown, placeholder, "aria-invalid": wrong ? "true" : undefined, "aria-describedby": note, maxlength: 200, autocomplete: "off",
        on: { change: ev => on(ev.target.value.trim()) } });
    // the message goes when the person starts to correct it
    if (wrong) input.addEventListener(options ? "change" : "input", () => { input.removeAttribute("aria-invalid"); doc.getElementById(note)?.remove(); if (C.error?.at === fk) C.error = null; });
    return h("div", { class: `fa-cost-field${mine ? " is-mine" : ""}` },
      h("label", { for: id }, label, unit ? h("small", {}, `, ${unit}`) : null, mine ? h("span", { class: "fa-cost-mine" }, "yours") : null, theirs ? h("span", { class: "fa-cost-mine is-theirs" }, "CHEPTA's") : null),
      h("div", { class: "fa-cost-in" }, input, mine && onBack ? h("button", { type: "button", class: "fa-x", "data-fk": `${fk}-back`, title: "Back to CHEPTA's value", "aria-label": `${label}: back to CHEPTA's value`, on: { click: () => { delete C.drafts[fk]; onBack(); } } }, icon("undo", 14)) : null),
      wrong ? h("p", { class: "fa-cost-wrong", id: note, role: "alert" }, wrong) : null, hint ? h("p", { class: "fa-in-hint" }, hint) : null, list ?? null);
  }
  /** A field for a number: `take` gets the number, or null when it was emptied. */
  const numberInput = (o, take, money = false) => field({ ...o, on: t => { const v = typedNumber(t, { money }); if (v?.error) { C.drafts[o.fk] = t; say(o.fk, v.error); return; } delete C.drafts[o.fk]; take(v); } });

  const upper = t => t.charAt(0).toUpperCase() + t.slice(1);
  const done = (...nodes) => {
    // the focus stays where it was, or where the caller wants it; a control that is gone gives it to its machine's row
    const had = box.contains(doc.activeElement), keys = [C.focus, had ? doc.activeElement.closest("[data-fk]")?.dataset.fk : null, C.row ? `cost-row-${C.row}` : null, "cost-page"], wants = had || C.focus;
    C.focus = null;
    box.replaceChildren(h("section", { class: "fa-cost", tabindex: "-1", "aria-labelledby": `fa-cost-h-${uid}`, "data-fk": "cost-page" }, ...nodes.filter(Boolean)));
    if (wants) keys.filter(Boolean).map(k => box.querySelector(`[data-fk="${CSS.escape(k)}"]`)).find(Boolean)?.focus({ preventScroll: !C.show });
    C.show = false;
  };
  const hst = costHistory(ui), step = dir => () => stepCost(get(), set, ui, dir);
  const header = h("header", { class: "fa-ds-head" }, h("h2", { id: `fa-cost-h-${uid}` }, "Cost of the plant"),
    btn("Undo", "cost-undo", step("undo"), { ico: "undo", disabled: !hst.undo.length, title: hst.undo.length ? "Take back the last change on this page (Ctrl + Z)" : "Nothing to undo on this page" }),
    btn("Redo", "cost-redo", step("redo"), { ico: "redo", disabled: !hst.redo.length }),
    h("a", { class: "fa-ds-manual", href: MANUAL_URL, target: "_blank", rel: "noopener", "data-fk": "cost-manual" }, "Manual"));

  // ---- no solved flowsheet: no prices, not even the old ones
  const waiting = notSolved(sol);
  if (waiting) {
    done(header, h("div", { class: "fa-cost-none", role: "status", "data-fk": "cost-none" }, h("p", {}, h("strong", {}, waiting[0])), h("p", {}, waiting[1]),
      waiting[2] ? btn("Solve", "cost-solve", () => env.solve(), { ico: "solve" }) : null));
    return;
  }

  // ---- the estimate, calculated once for the same solution, settings and file
  const same = C.last && C.last.result === sol.result && C.last.cost === JSON.stringify(cost) && C.last.file === (C.file ?? null) && C.last.prices === (C.prices ?? null);
  if (!same) {
    C.last = { result: sol.result, cost: JSON.stringify(cost), file: C.file ?? null, prices: C.prices ?? null };
    // what is wrong with the running cost does not take the machines away
    try { C.last.answer = estimate({ ...base(), cost, operating: true }); } catch (e) { C.last.trouble = e.message; }
    if (C.last.trouble) try { C.last.answer = estimate({ ...base(), cost, operating: false }); } catch (e) { C.last.error = e.message; }
  }
  if (C.last.error) {
    done(header, warning(plainText(C.last.error), { title: "The cost cannot be calculated with these cost settings", attrs: { role: "alert" }, open: true,
      details: [h("div", { class: "fa-in-actions" }, btn("Reset all cost settings", "cost-reset-all", () => set({ cost: null }, { canvas: false }), { ico: "undo" }))] }));
    return;
  }
  const c = C.last.answer, fs = state.flowsheet, blocks = new Map(fs.blocks.map(b => [b.id, b]));
  const open = (id, focus) => { C.part = "machines"; C.row = id; C.error = null; C.show = true; again(focus ?? `cost-row-${id}`); };

  // ---- the two parts, each with its answer
  const o = c.operating ?? null, part = (id, name, says) => h("button", { type: "button", "aria-pressed": String(C.part === id), "data-fk": `cost-part-${id}`, on: { click: () => { C.part = id; C.error = null; C.saved = null; again(`cost-part-${id}`); } } }, h("b", {}, name), h("span", {}, says));
  const parts = h("div", { class: "fa-cost-parts", role: "group", "aria-label": "Parts of the cost" }, part("machines", "The machines", c.total.text), part("running", "Running the plant", runningShort(o)));
  if (C.part === "running") {
    const works = (next, prices = C.prices ?? null) => { try { estimate({ ...base(), cost: next, prices, operating: true }); return true; } catch { return false; } };
    const inner = o ? runningPart({ c, o, state, C, R, box, doc, uid, base, change, again, say, btn, seg, fold, field, numberInput, save, title: state.title, version: pkg.version, warn: () => icon("warn", 15), chevron: on => icon(on ? "chevronDown" : "chevronRight", 13),
      check: () => estimate({ ...base(), cost: get().cost ?? null, operating: true }), openMachine: (id, f) => { const m = c.machines.find(x => x.id === id), miss = c.missing.find(x => x.id === id); open(id, f ? `cost-f-${id}-${f}` : miss ? first(miss) : m ? `cost-row-${id}` : null); } })
      : [runningTrouble({ error: C.last.trouble, C, state, works, btn, setCost: next => set({ cost: tidy(next) }, { canvas: false }), forget: () => { C.prices = null; C.pricesName = null; set({ cost: useRunFile(get().cost, false) }, { canvas: false }); again(); } })];
    done(header, parts, ...inner);
    return;
  }

  // ---- 1. the totals and what is missing
  const total = (label, x, hint) => h("div", { class: "fa-cost-total" }, h("h3", {}, label), h("p", { class: "fa-cost-big" }, x.text), h("p", { class: "fa-cost-range" }, x.range_text ? `range ${x.range_text}` : ""), hint ? h("p", { class: "fa-in-hint" }, hint) : null);
  const rests = Object.entries(c.labels).filter(([, l]) => l.machines && l.price > 0);
  const top = h("div", { class: "fa-cost-top", "data-fk": "cost-total" },
    total("Equipment", c.total, `US dollars of ${c.year}, at the factory gate, not installed`),
    c.installed ? h("div", { class: "fa-cost-total" }, h("h3", {}, "Installed plant"), h("p", { class: "fa-cost-big" }, c.installed.by_type.text), h("p", { class: "fa-cost-range" }, `range ${c.installed.by_type.range_text}`),
      h("p", { class: "fa-in-hint" }, "By a factor for each type of machine, without working capital."),
      h("p", { class: "fa-in-hint", "data-fk": "cost-check" }, `Check: ${checkText(c)}`)) : null);
  const notes = [
    c.installed ? h("p", { class: "fa-cost-rests", "data-fk": "cost-first-plant" }, c.first_plant.text) : null,
    c.installed ? h("p", { class: "fa-cost-rests", "data-fk": "cost-beside-says" }, c.beside.text) : null,
    h("p", { class: "fa-cost-rests" }, h("strong", {}, NOT_AN_OFFER), rests.length ? ` It rests on: ${rests.map(([k, l]) => `${LABEL_WORDS[k][0]} ${percent(l.share)} of the money`).join(", ")}.` : ""),
    c.as_drawn ? h("p", { class: "fa-cost-rests" }, `The total counts methanol reactors of the usual size. With the reactors as drawn: ${c.as_drawn.total.text}, range ${c.as_drawn.total.range_text}.`) : null];
  function first(m) { const f = (m.give?.fields ?? []).find(k => /^(size|assume)\./.test(k)); return f ? `cost-f-${m.id}-${f.split(".")[1]}` : `cost-row-${m.id}`; }
  const missing = c.missing.length ? h("section", { class: "fa-cost-missing", "aria-label": "Machines without a price", "data-fk": "cost-missing" },
    h("h3", {}, icon("warn", 15), c.missing.length === c.machines.length ? "No machine has a price yet" : `${c.missing.length} of ${c.machines.length} machines ${c.missing.length === 1 ? "has" : "have"} no price`),
    c.missing.length < c.machines.length ? h("p", {}, "They are not counted, so the total is a least value. Do not compare plants with it.") : null,
    h("ul", {}, ...c.missing.map(m => h("li", {}, h("button", { type: "button", class: "fa-link", "data-fk": `cost-give-${m.id}`, on: { click: () => open(m.id, first(m)) } }, m.id), ` (${m.name ?? m.kind}): `, giveWords(m.give))))) : null;
  const proposed = c.machines.filter(m => m.material_assumed);
  const materials = proposed.length ? h("div", { class: "fa-cost-propose", "data-fk": "cost-propose" },
    h("span", {}, `The material of ${proposed.length} machine${proposed.length > 1 ? "s" : ""} is a proposal, marked with *. Corrosion was not checked.`),
    btn(proposed.length > 1 ? `Confirm all ${proposed.length}` : "Confirm it", "cost-confirm-all", () => change(x => confirmMaterials(x, proposed)), { ico: "check" })) : null;

  // ---- 2. the table
  const label = m => (m.status === "priced" ? h("span", { class: `fa-tier fa-cost-l-${m.label}`, title: LABEL_WORDS[m.label][1] }, LABEL_WORDS[m.label][0]) : m.status === "inside" ? "" : h("span", { class: "fa-tier fa-tier-none", title: plainText(m.reason) }, "no price"));
  const cell = (cls, name, ...kids) => h("td", { class: cls, role: "cell", "data-name": name }, ...kids);
  const largest = new Set(c.machines.length > 3 ? c.largest.slice(0, 3) : []);
  const rows = sorted(c.machines, C.order).flatMap(m => {
    const on = C.row === m.id, b = blocks.get(m.block), name = b?.label && b.label !== m.id ? b.label : null, detailId = `fa-cost-d-${uid}-${m.id}`;
    const what = !m.simulated ? `${machineWords(m)}, added by you` : !m.service || m.service.includes(machineWords(m)) ? m.service || machineWords(m) : `${machineWords(m)}, ${m.service}`;
    const tr = h("tr", { role: "row", class: `fa-cost-row${on ? " is-open" : ""}${m.reason ? " is-missing" : ""}`, "data-machine": m.id, on: { click: ev => { if (!ev.target.closest("button, a, input, select")) { C.row = on ? null : m.id; C.error = null; again(`cost-row-${m.id}`); } } } },
      h("th", { scope: "row", role: "rowheader" }, h("button", { type: "button", class: "fa-cost-open", "aria-expanded": String(on), "aria-controls": on ? detailId : undefined, "data-fk": `cost-row-${m.id}`, on: { click: () => { C.row = on ? null : m.id; C.error = null; again(`cost-row-${m.id}`); } } },
        icon(on ? "chevronDown" : "chevronRight", 13), h("span", {}, m.id)), h("span", { class: "fa-cost-what" }, name ? h("b", {}, `${name}: `) : null, what)),
      cell("c-size", "Size", ...(m.size_text ? m.size_text.split(", ").flatMap((t, i, a) => [h("span", {}, t + (i < a.length - 1 ? "," : "")), " "]) : ["not known"]), m.size_label ? h("span", { class: "fa-tier fa-cost-l-rough", title: "The rule behind the size did not pass its test. The range of the price holds that." }, `size ${m.size_label}`) : null),
      cell("c-mat", "Material", m.material ? `${m.material}${m.material_assumed ? " *" : ""}` : "–", m.material_assumed ? h("button", { type: "button", class: "fa-link", "data-fk": `cost-confirm-${m.id}`, "aria-label": `Confirm ${m.material} for ${m.id}`, on: { click: () => change(x => confirmMaterials(x, [m])) } }, "Confirm") : null),
      cell("c-bar fug-num", "Design pressure, bar", pressureWords(m)[0], pressureWords(m)[1] ? h("small", {}, pressureWords(m)[1]) : null),
      cell("c-units fug-num", "Number", unitsWords(m)),
      cell("c-price fug-num", "Price", m.in_total ? h("b", {}, moneyText(m.in_total.price)) : m.status === "inside" ? `in ${m.inside.join(", ")}` : "–",
        m.in_total ? h("span", { class: `fa-cost-share${largest.has(m.id) ? " is-large" : ""}`, title: `${percent(m.in_total.share)} of the equipment` }, h("i", {}, h("b", { style: `width:${Math.max(3, 100 * m.in_total.share).toFixed(1)}%` })), h("em", {}, percent(m.in_total.share))) : null),
      cell("c-range fug-num", "Range", m.in_total ? (m.label === "user" ? "as given" : rangeText(m.in_total.range)) : "–"),
      cell("c-label", "Label", label(m)));
    return on ? [tr, h("tr", { role: "row", class: "fa-cost-detail" }, h("td", { colspan: 8, role: "cell", id: detailId }, detail(m)))] : [tr];
  });
  const table = c.machines.length ? h("div", { class: "fug-scroll fa-cost-scroll" }, h("table", { class: "fa-table fa-cost-table", role: "table", "aria-label": "Machines and their prices" },
    h("thead", { role: "rowgroup" }, h("tr", { role: "row" }, ...[["Machine"], ["Size"], ["Material"], ["Pressure", "bar, design", "fug-num"], ["Number", "work + spare", "fug-num"], ["Price", "all units", "fug-num"], ["Range", "", "fug-num"], ["Label"]].map(([t, s, cls]) => h("th", { scope: "col", role: "columnheader", class: cls }, t, s ? h("small", {}, s) : null)))),
    h("tbody", { role: "rowgroup" }, ...rows))) : h("p", { class: "fa-tab-none" }, "The flowsheet has no machine. Add equipment that is not drawn, such as tanks.");
  const bar = h("div", { class: "fa-cost-bar" }, btn("Add equipment", "cost-add", () => { C.adding = C.adding ? null : newItem("storage tank"); C.error = null; again("cost-add"); }, { ico: "plus", pressed: !!C.adding, title: "Tanks, conveyors, crushers, vacuum pumps: what the flowsheet does not draw" }),
    c.machines.length > 1 ? h("div", { class: "fa-cost-order" }, h("span", {}, "Order"), seg("Order of the machines", [["size", "Largest first"], ["flowsheet", "As drawn"]], C.order, v => { C.order = v; again(`cost-order-${v}`); }, "cost-order")) : null);
  const legend = c.machines.length ? h("p", { class: "fa-in-hint" }, "The price is for all units, the spare ones included. ", ...["tested", "provisional", "rough"].flatMap((k, i) => [i ? "; " : "", h("b", {}, LABEL_WORDS[k][0]), `: ${LABEL_WORDS[k][1].replace(/^[A-Z]/, x => x.toLowerCase()).replace(/\.$/, "")}`]), ".") : null;

  const says = remarksOf(c);
  done(header, parts, top, ...notes, missing, materials, bar, C.adding ? addForm() : null, table, legend,
    says.length ? warning("", { title: says.length === 1 ? "Please note" : `Please note, ${says.length} remarks`, open: true, attrs: { role: "note", "data-fk": "cost-remarks" }, details: [h("ul", {}, ...says.map(t => h("li", {}, t)))] }) : null,
    c.machines.length ? beside() : null, settings(), priceFile(), notMachines(), downloads());

  // ---------------------------------------------------------------- what stands beside the process: a checklist, no size and no price
  function beside() {
    const n = c.beside.open.length;
    return fold("beside", `What stands beside the process${n ? ` (${n} not answered)` : ""}`, h("p", { class: "fa-in-hint" }, "CHEPTA says what it finds. Correct it, or say that a part is left out. Nothing is priced here: to count a part, add it as equipment with your own price."),
      h("ul", { class: "fa-cost-beside", "data-fk": "cost-beside" }, ...c.beside.items.map(b => { const fk = `cost-beside-${b.id}`, set = v => change(x => setBeside(x, b.id, v), fk);
        return h("li", { class: ["open", "left out"].includes(b.state) ? "is-out" : "" }, field({ label: upper(b.name), value: b.yours ? b.state : "", fk, mine: b.yours, onBack: () => set(null), options: [["", b.found === "open" ? "Not answered yet" : `CHEPTA: ${BESIDE_WORDS[b.found]}`], ...BESIDE_ANSWERS.map(a => [a, upper(BESIDE_WORDS[a])])], on: v => set(v || null) }), h("p", { class: "fa-in-hint" }, `${upper(b.how).replace(/\.$/, "")}.`)); })));
  }

  // ---------------------------------------------------------------- 3. one machine
  function detail(m) {
    const item = m.simulated ? null : (cost.items ?? []).find(x => x.id === m.id), over = cost?.machines?.[m.id] ?? {}, type = blocks.get(m.block)?.type;
    const put = (patch, fk) => change(x => (item ? setItem(x, m.id, patch) : setMachine(x, m.id, patch)), fk), key = k => `cost-f-${m.id}-${k}`, u = state.units;
    const sizes = sizeFields(m).map(k => {
      const [l, unit] = SIZE_WORDS[k] ?? [fieldWords(k), ""], mine = !item && over.size?.[k] != null, o = { label: l, unit, fk: key(k), mine, onBack: () => put({ size: { [k]: null } }, key(k)) };
      if (k === "tubes" && m.kind === "fired heater") return field({ ...o, value: m.size[k] ?? "", options: [["plain", "plain"], ["stainless", "stainless"]], on: v => put({ size: { [k]: v } }, key(k)) });
      if (k === "gas") return field({ ...o, value: m.size[k] ?? "", mode: "text", on: t => put({ size: { [k]: t || null } }, key(k)) });
      return numberInput({ ...o, value: shownNumber(m.size[k]) }, v => put({ size: { [k]: v } }, key(k)));
    });
    const assumed = item ? [] : assumeFields(m, type, utilitySide(m, c.operating, sol.result)).map(k => {
      const [l, unit] = ASSUME_WORDS[k], mine = over.assume?.[k] != null, usual = cost?.assumptions?.[k] ?? ASSUMPTIONS[k]?.value, o = { label: l, unit, fk: key(k), mine, onBack: () => { delete C.drafts[key(k)]; put({ assume: { [k]: null } }, key(k)); } };
      if (k === "driver") return field({ ...o, value: over.assume?.driver ?? "motor", options: [["motor", "electric motor"], ["turbine", "steam turbine"], ["none", "none"]], on: v => put({ assume: { driver: v === "motor" ? null : v } }, key(k)) });
      if (k === "coolant_K") return coolant(m, over, put, key(k), o);
      if (unit === "T") return field({ ...o, unit: tLabel(u), value: mine ? shownNumber(tToDisplay(over.assume[k], u)) : "", placeholder: "CHEPTA chooses", on: t => { const v = t ? parseT(t, u) : null; if (t && v == null) { C.drafts[o.fk] = t; say(o.fk, `"${t}" is not a temperature.`); return; } delete C.drafts[o.fk]; put({ assume: { [k]: v } }, o.fk); } });
      return numberInput({ ...o, value: mine ? shownNumber(over.assume[k]) : "", placeholder: usual != null ? shownNumber(usual) : k === "U_W_m2K" ? "CHEPTA's own" : "not known" }, v => put({ assume: { [k]: v } }, key(k)));
    });
    const kinds = item ? [] : kindChoices(m, type), mats = materialChoices(m.kind), givenMat = item ? item.material : over.material;
    const fields = h("div", { class: "fa-cost-fields" },
      kinds.length > 1 ? field({ label: "What it is", value: m.kind, fk: key("kind"), mine: over.kind != null, onBack: () => put({ kind: null, size: null }, key("kind")), options: kinds.map(k => [k, k]), on: v => put({ kind: v }, key("kind")) }) : null,
      ...sizes, ...(assumed.length ? [h("h4", {}, "Behind the size"), ...assumed, h("h4", {}, "How it is made")] : []),
      mats.length && m.kind !== "other" ? field({ label: "Material", value: m.material ?? "", fk: key("material"), mine: givenMat != null && !item, onBack: () => put({ material: null }, key("material")),
        options: [...(m.material_assumed ? [[m.material, `${m.material} *`]] : MATERIALS.includes(m.material) ? [] : [[m.material ?? "", "Choose…"]]), ...mats.filter(x => !(m.material_assumed && x === m.material)).map(x => [x, x])], on: v => put({ material: v }, key("material")) }) : null,
      m.material_assumed ? h("div", { class: "fa-cost-field" }, h("span", {}), btn("Confirm the proposal", key("confirm"), () => change(x => confirmMaterials(x, [m])), { ico: "check" })) : null,
      m.pressure_bar != null || (m.simulated ? m.kind !== "motor" : m.kind !== "other" && m.kind !== "motor") ? numberInput({ label: "Design pressure", unit: "bar above atmosphere", value: m.pressure_bar == null ? "" : shownNumber(+m.pressure_bar.toPrecision(3)), fk: key("pressure_bar"), mine: over.pressure_bar != null, onBack: () => put({ pressure_bar: null }, key("pressure_bar")) }, v => put({ pressure_bar: v }, key("pressure_bar"))) : null,
      numberInput({ label: "Working", unit: "units", value: String(m.number), fk: key("number"), mine: over.number != null, onBack: () => put({ number: null }, key("number")) }, v => put({ number: v }, key("number"))),
      item && (m.power_kW != null || !("shaft_kW" in m.size || "mixer_kW" in m.size)) ? numberInput({ label: "Electric power", unit: "kW, one unit", value: shownNumber(m.power_kW), fk: key("power_kW"), hint: "For the cost of running the plant; 0 if it needs none." }, v => put({ power_kW: v }, key("power_kW"))) : null,
      m.simulated ? numberInput({ label: "Standing by", unit: "units", value: String(m.spare), fk: key("spare"), mine: over.spare != null, onBack: () => put({ spare: null }, key("spare")) }, v => put({ spare: v }, key("spare"))) : null,
);
    const inFile = m.own_file, used = (cost?.own_price_file?.machines ?? []).includes(m.id);
    const actions = h("div", { class: "fa-in-actions" },
      inFile?.price_each != null && !(item ? item.price : over.own_price) ? btn(used ? "Use CHEPTA's estimate" : `Use your file's price, ${moneyText(inFile.price_each)}`, key("file"), () => change(x => useFile(x, [m.id], !used))) : null,
      item ? btn("Remove", key("remove"), () => { C.row = null; if (change(x => removeItem(x, m.id))) again("cost-add"); }, { ico: "trash", title: `Take ${m.id} out of the list; Undo brings it back` })
        : btn("Leave out", key("leave"), () => { C.row = null; if (change(x => setMachine(x, m.id, { leave_out: true }))) again("cost-add"); }, { ico: "minus", title: `Do not count ${m.id}. It is then under "Not counted", from where you can bring it back` }),
      !item && isChanged(cost, m.id) ? btn("Reset this machine", key("reset"), () => { for (const k of Object.keys(C.drafts)) if (k.startsWith(`cost-f-${m.id}-`)) delete C.drafts[k]; change(x => resetMachine(x, m.id), `cost-row-${m.id}`); }, { ico: "undo", title: "Take back every change of this machine" }) : null);
    return h("div", { class: "fa-cost-two" },
      m.reason ? h("div", { class: "fa-cost-why" }, h("p", {}, h("strong", {}, "No price. "), plainText(m.reason).replace(/^Not sized: /, "").replace(/^[a-z]/, x => x.toUpperCase()).replace(/\.?$/, ".")), h("p", {}, giveWords(m.give))) : null,
      h("section", { "aria-label": `Change ${m.id}` }, h("h3", {}, "Change it"), fields, C.error?.at == null && C.error ? h("p", { class: "fa-cost-wrong", role: "alert" }, C.error.text) : null,
        (item ? item.price : over.own_price) ? h("div", { class: "fa-cost-fields" }, h("h4", {}, "Your own price"), ...ownPrice(m, item, over, put, key)) : fold("price", "Your own price", h("div", { class: "fa-cost-fields" }, ...ownPrice(m, item, over, put, key))), actions),
      h("section", { "aria-label": `Where the price of ${m.id} comes from` }, h("h3", {}, m.reason ? "What is known" : "Where the price comes from"), ...origin(m)));
  }
  /** The two temperatures of a coolant: taken when both are there. */
  function coolant(m, over, put, fk, o) {
    const u = state.units, now = over.assume?.coolant_K, at = i => C.drafts[`${fk}-${i}`] ?? (now ? shownNumber(tToDisplay(now[i], u)) : ""), id = i => `${fk}-${i}-${uid}`;
    const take = i => ev => {
      C.drafts[`${fk}-${i}`] = ev.target.value.trim();
      const t = [at(0), at(1)];
      if (!t[0] && !t[1]) { o.onBack(); return; }
      if (!t[0] || !t[1]) return;
      const v = t.map(x => parseT(x, u));
      if (v.includes(null)) { say(fk, "Give two temperatures."); return; }
      if (put({ assume: { coolant_K: v } }, fk)) for (const j of [0, 1]) delete C.drafts[`${fk}-${j}`];
    };
    return h("div", { class: `fa-cost-field${o.mine ? " is-mine" : ""}`, role: "group", "aria-label": `${o.label}, ${tLabel(u)}` }, h("span", { class: "fa-cost-lab" }, o.label, h("small", {}, `, ${tLabel(u)}`), o.mine ? h("span", { class: "fa-cost-mine" }, "yours") : null),
      h("div", { class: "fa-cost-in" }, ...[0, 1].map(i => h("input", { type: "text", inputmode: "decimal", id: id(i), "data-fk": i ? `${fk}-out` : fk, "aria-label": `Coolant ${i ? "out" : "in"}, ${tLabel(u)}`, value: at(i), placeholder: i ? "out" : "in", on: { change: take(i) } }))),
      C.error?.at === fk ? h("p", { class: "fa-cost-wrong", role: "alert" }, C.error.text) : null);
  }
  /** Price, currency, year and what it includes: used when the person presses the button, since it needs all four. */
  function ownPrice(m, item, over, put, key) {
    const now = item ? item.price && { price: item.price.value, currency: item.price.currency, year: item.price.year, includes: item.price.basis } : over.own_price, d = priceDraft(m.id, now, c.year);
    const use = () => { const p = priceOf(d, key("own")); if (p) { delete C.drafts[`price-${m.id}`]; put(item ? { price: { value: p.price, currency: p.currency, year: p.year, basis: p.includes } } : { own_price: p }, key("own")); } };
    return [...priceFields(d, key("own"), now), h("div", { class: "fa-cost-field" }, h("span", {}), h("div", { class: "fa-in-actions" }, btn(now ? "Change the price" : "Use this price", key("own-use"), use, { ico: "check" }),
      now && (m.kind !== "other" || m.item_kind || !item) ? btn("Take it back", key("own-back"), () => { delete C.drafts[`price-${m.id}`]; put(item ? { price: null } : { own_price: null }, key("own")); }, { ico: "undo" }) : null)),
      h("p", { class: "fa-in-hint" }, "For one unit. It is saved with the project.")];
  }
  function priceDraft(id, now, year) { return (C.drafts[`price-${id}`] ??= { price: now ? String(now.price) : "", currency: now?.currency ?? "USD", year: String(now?.year ?? year), includes: /^installed$/i.test(now?.includes ?? "") ? "installed" : "purchased" }); }
  function priceFields(d, fk) {
    // kept as typed: nothing is taken before the button is pressed, so nothing is drawn again while typing
    const text = (k, label, unit, f) => { const e = field({ label, unit, value: d[k], fk: f, on: () => {} }); e.querySelector("input").addEventListener("input", ev => { d[k] = ev.target.value; }); return e; };
    const pick = (k, label, options) => field({ label, value: d[k], options, fk: `${fk}-${k}`, on: v => { d[k] = v; } });
    return [text("price", "Price of one unit", null, fk), pick("currency", "Currency", [["USD", "US dollars"], ["EUR", "euros"]]), text("year", "Year of the price", null, `${fk}-year`), pick("includes", "It is", [["purchased", "the machine only"], ["installed", "the machine, installed"]])];
  }
  /** The typed price, checked; null when it is wrong, which is then said at its field. */
  function priceOf(d, fk) {
    const price = typedNumber(d.price, { money: true }), year = typedNumber(d.year);
    const first = d.currency === "EUR" ? 2010 : 1996;
    if (price?.error || !(price > 0)) { say(fk, price?.error ?? "Give the price, a number above zero."); return null; }
    if (!Number.isInteger(year) || year < first || year > 2099) { say(`${fk}-year`, `Give the year of the price, ${first} or later: older prices in this currency cannot be moved to ${c.year}.`); return null; }
    return { price, currency: d.currency, year, includes: d.includes };
  }

  /** Where a price comes from: the rule, what it rests on, the second opinion, the sources, and how the size was found. */
  function origin(m) {
    const out = [], row = (k, ...v) => out.push(h("dt", {}, k), h("dd", {}, ...v)), first = s => plainText(s).replace(/\.?$/, "."), est = m.label === "user" ? m.estimate : null;
    if (m.status === "inside") row("Price", `It is in the price of ${m.inside.join(" and ")}.`);
    if (m.status === "priced") {
      row("Label", h("b", {}, LABEL_WORDS[m.label][0]), `. ${LABEL_WORDS[m.label][1]}`);
      if (m.units > 1) row("One unit", `${moneyText(m.price_each)}; ${m.units} units`);
      if (m.usual_size && m.in_total.usual_reactors) row("Counted", `${m.in_total.usual_reactors} reactors of the usual size, ${moneyText(m.in_total.price)}. As drawn: ${moneyText(m.price)}. The settings below change this.`);
      if (m.figures?.length) row("Rule", m.figures.length > 1 ? `The middle of ${m.figures.length} figures: ${m.figures.map(f => `${f.from}, ${moneyText(f.price_each)}`).join("; ")}.` : first(m.figures[0].from));
      row(m.label === "user" ? "From" : "Range", first(m.range_rests_on));
      if (m.includes) row("Includes", first(m.includes));
      if (m.index?.title && m.label !== "user") row(`In ${c.year} dollars`, m.index.id ? `with the price index "${m.index.title}".` : first(m.index.title.replace(/^none: /, "")));
      if (m.shells > 1) row("Shells", `${m.shells} shells for the area of one unit.`);
      if (m.weight_kg) row("Weight", `about ${shownNumber(+m.weight_kg.toPrecision(2))} kg`);
      if (est?.price_each != null) row("CHEPTA's own", `${moneyText(est.price_each)} for one unit, range ${rangeText(est.range_share.map(x => x * est.price_each))}, ${LABEL_WORDS[est.label][0]}.`);
      if (m.installed) row("Installed", `${moneyText(m.installed.price)}, the price × ${shownNumber(+m.installed.factor.toPrecision(3))}${m.installed.note ? ` (${m.installed.note})` : ""}.`);
    }
    const s = m.second_opinion;
    if (s?.price_each != null) row("Second opinion", `${moneyText(s.price_each)} for one unit: ${s.what}. A textbook figure, not a price${s.ratio ? `; ${shownNumber(+s.ratio.toPrecision(2))} times the one above` : ""}.`);
    if (m.own_file) row("Your price file", m.own_file.price_each != null ? `${moneyText(m.own_file.price_each)} for one unit, from row ${m.own_file.rows.join(" and ")}.` : first(m.own_file.reason));
    const says = [...(m.remarks ?? []), ...(m.warnings ?? [])].map(first), ids = [...new Set([...(m.source_ids ?? []), ...(s?.source_ids ?? [])])].filter(i => c.sources[i]);
    return [out.length ? h("dl", { class: "fa-cost-origin" }, ...out) : null, says.length ? h("ul", { class: "fa-cost-says" }, ...says.map(t => h("li", {}, t))) : null,
      m.assumptions.length ? h("div", {}, h("h4", {}, m.simulated ? "How the size was found" : "What is assumed"), h("ul", { class: "fa-cost-says" }, ...m.assumptions.map(t => h("li", {}, first(t))))) : null,
      m.references?.length ? fold(`ref-${m.id}`, "The project's records behind it", h("ul", { class: "fa-cost-says" }, ...m.references.map(t => h("li", {}, t)))) : null,
      ids.length ? fold(`src-${m.id}`, `Sources (${ids.length})`, h("ul", { class: "fa-cost-says" }, ...ids.map(i => h("li", {}, h("a", { href: c.sources[i].link, target: "_blank", rel: "noopener" }, c.sources[i].citation)))),
        m.section ? h("p", { class: "fa-in-hint" }, h("a", { href: `${DOCS}COST_METHOD.md`, target: "_blank", rel: "noopener" }, "How the prices are found"), `: section${/[,;]/.test(m.section) ? "s" : ""} ${m.section}.`) : null) : null].filter(Boolean);
  }

  // ---------------------------------------------------------------- 4. equipment that is not simulated
  function newItem(kind) { return { kind, id: freeId(kind, taken()), size: {}, number: "1", pressure: /tank/.test(kind) ? "0" : "", vacuum: false, note: "", material: "", withPrice: false }; }
  function taken() { return [...c.machines.map(m => m.id), ...c.no_machine.map(n => n.id ?? n.block), ...fs.blocks.map(b => b.id)]; }
  function addForm() {
    const d = C.adding, F = itemForm(d.kind), key = k => `cost-new-${k}`, wrongAll = C.error?.at === "cost-new" ? C.error.text : null;
    // the form keeps what is typed (d) and is drawn again only when another kind is chosen or something is wrong
    const text = (k, o) => { const e = field({ ...o, value: o.of ? o.of[k] ?? "" : d[k], fk: key(k), on: () => {} }); e.querySelector("input").addEventListener("input", ev => { (o.of ?? d)[k] = ev.target.value; }); return e; };
    const kindId = `cost-new-kind-${uid}`, price = F.price === "needed" || d.withPrice, P = priceDraft("new", null, c.year);
    const add = () => {
      const size = {}, bad = (k, t) => { say(key(k), t); return true; };
      if (!d.id.trim()) return bad("id", "Give it a name.");
      if (taken().includes(d.id.trim())) return bad("id", `${d.id.trim()} is there already: choose another name.`);
      for (const k of F.sizes) {
        if (k === "gas" || k === "tubes") { if (String(d.size[k] ?? "").trim()) size[k] = d.size[k].trim(); else if (!price) return bad(k, `Give the ${fieldWords(k)}, or your own price.`); continue; }
        const v = typedNumber(d.size[k]);
        if (v?.error) return bad(k, v.error);
        if (v != null) size[k] = v; else if (!price) return bad(k, `Give the ${fieldWords(k).replace(/ \(.*/, "")}, or your own price.`);
      }
      const bar = typedNumber(d.pressure), n = typedNumber(d.number) ?? 1;
      if (bar?.error) return bad("pressure", bar.error);
      if (!(Number.isInteger(n) && n >= 1)) return bad("number", "Give a whole number from 1.");
      if (F.material.length && !d.material && !price) return bad("material", "Choose the material: it changes the price.");
      if (F.pressure && bar == null && !price) return bad("pressure", "Give the design pressure; 0 for a tank open to the air.");
      if (d.kind === "other" && !d.note.trim()) return bad("note", "Say what it is.");
      const p = price ? priceOf(P, key("own")) : null;
      if (price && !p) return true;
      const item = itemOf({ id: d.id, kind: d.kind, size, material: d.material, pressure_bar: bar, vacuum: d.vacuum, number: n, note: d.note, price: p && { value: p.price, currency: p.currency, year: p.year, basis: p.includes } });
      C.adding = null; C.row = item.id;
      if (change(x => addItem(x, item), "cost-new")) { delete C.drafts["price-new"]; C.show = true; again(`cost-row-${item.id}`); } else { C.adding = d; C.row = null; again("cost-new"); }
      return true;
    };
    return h("form", { class: "fa-cost-add", "aria-label": "Add equipment", "data-fk": "cost-new", tabindex: "-1", on: { submit: ev => { ev.preventDefault(); add(); } } }, h("h3", {}, "Equipment that is not in the flowsheet"),
      h("p", { class: "fa-in-hint" }, "It is counted in the cost and does not touch the balance."),
      h("div", { class: "fa-cost-fields" },
        h("div", { class: "fa-cost-field" }, h("label", { for: kindId }, "What it is"), h("div", { class: "fa-cost-in" }, h("select", { id: kindId, "data-fk": key("kind"), on: { change: ev => { C.adding = { ...newItem(ev.target.value), number: d.number }; C.error = null; again(key("kind")); } } },
          ...ITEM_GROUPS.map(([g, list]) => h("optgroup", { label: g }, ...list.map(([k, t]) => h("option", { value: k, selected: k === d.kind }, t))))))),
        text("id", { label: "Name", mode: "text" }),
        d.kind === "other" || d.kind === VACUUM_PUMP ? text("note", { label: d.kind === "other" ? "In words" : "Note", mode: "text", placeholder: d.kind === "other" ? "bagging line" : "vacuum pump" }) : null,
        ...F.sizes.map(k => k === "tubes" ? field({ label: "Tubes", value: d.size.tubes ?? "", fk: key(k), options: [["", "Choose…"], ["plain", "plain"], ["stainless", "stainless"]], on: v => { d.size.tubes = v; } }) : text(k, { label: SIZE_WORDS[k][0], unit: SIZE_WORDS[k][1], of: d.size, mode: k === "gas" ? "text" : "decimal", hint: k === "gas" ? "\"steam\" for a turbine, \"air\", or the gas" : null })),
        F.material.length ? field({ label: "Material", value: d.material, fk: key("material"), options: [["", "Choose…"], ...F.material.map(x => [x, x])], on: v => { d.material = v; } }) : null,
        F.pressure ? text("pressure", { label: "Design pressure", unit: "bar above atmosphere" }) : null,
        F.pressure ? h("div", { class: "fa-cost-field" }, h("span", {}), h("label", { class: "fa-cost-check" }, h("input", { type: "checkbox", "data-fk": key("vacuum"), checked: d.vacuum, on: { change: ev => { d.vacuum = ev.target.checked; } } }), "It holds a vacuum")) : null,
        text("number", { label: "How many" }),
        F.price === "instead" ? h("div", { class: "fa-cost-field" }, h("span", {}), h("label", { class: "fa-cost-check" }, h("input", { type: "checkbox", "data-fk": key("withPrice"), checked: d.withPrice, on: { change: ev => { d.withPrice = ev.target.checked; again(key("withPrice")); } } }), "I have my own price")) : h("p", { class: "fa-in-hint" }, "CHEPTA has no rule for it: give your own price."),
        ...(price ? priceFields(P, key("own")) : [])),
      wrongAll ? h("p", { class: "fa-cost-wrong", role: "alert" }, wrongAll) : null,
      h("div", { class: "fa-in-actions" }, h("button", { type: "submit", class: "fa-mini fa-cost-go", "data-fk": key("go") }, icon("plus", 14), "Add to the list"), btn("Cancel", key("cancel"), () => { C.adding = null; C.error = null; again("cost-add"); })));
  }

  // ---------------------------------------------------------------- 5. the settings
  function settings() {
    const now = k => cost?.[k] ?? DEFAULTS[k], a = k => cost?.assumptions?.[k] ?? ASSUMPTIONS[k].value, pick = k => v => change(x => setSetting(x, k, v), `cost-set-${k}-${v}`), hidden = hiddenAssumptions(cost);
    const line = (t, control, hint) => h("div", { class: "fa-cost-field" }, h("span", { class: "fa-cost-lab" }, t), h("div", { class: "fa-cost-in" }, control), hint ? h("p", { class: "fa-in-hint" }, hint) : null);
    const mat = (k, t, list) => field({ label: t, value: cost?.[k] ?? "", fk: `cost-set-${k}`, options: [["", "CHEPTA proposes"], ...list.map(x => [x, x])], on: v => change(x => setSetting(x, k, v || null), `cost-set-${k}`) });
    const margin = (k, t, unit, f) => numberInput({ label: t, unit, value: shownNumber(a(k) * f), fk: `cost-set-${k}`, mine: cost?.assumptions?.[k] != null, onBack: () => change(x => setSetting(x, k, null, { assumption: true })) }, v => change(x => setSetting(x, k, v == null ? null : v / f, { assumption: true }), `cost-set-${k}`));
    return fold("settings", "Settings", h("div", { class: "fa-cost-fields" },
      line("Site", seg("Site", [["existing", "Existing"], ["new", "New"]], now("site"), pick("site"), "cost-set-site"), "Only for the check with one factor. The factor for a new site is not supported by published studies or real plants."),
      line("The plant handles", seg("The plant handles", PHASE_WORDS, now("phase"), pick("phase"), "cost-set-phase"), "Only for the check with one factor."),
      line("Methanol reactors", seg("Methanol reactors", [["usual", "Usual size"], ["as drawn", "As drawn"]], now("reactors"), pick("reactors"), "cost-set-reactors"), c.reactors ? "These reactors are far from the usual size." : "Matters only for methanol reactors far from the usual size; there is none here."),
      margin("pressure_margin_share", "Pressure margin", "%", 100), margin("pressure_margin_bar", "At least", "bar", 1),
      mat("material", "Material of the plant", MATERIALS.filter(x => x !== MIXED)), mat("exchanger_material", "Material of exchangers", MATERIALS)),
    h("p", { class: "fa-in-hint" }, "The margin is added to the highest operating pressure and gives the design pressure. A machine's own choice goes before the plant's."),
    hidden.length ? h("p", { class: "fa-in-hint" }, `The project also changes: ${hidden.map(k => ASSUMPTIONS[k].text).join("; ")}. `, btn("Back to the usual values", "cost-set-hidden", () => change(x => hidden.reduce((y, k) => setSetting(y, k, null, { assumption: true }), x)))) : null);
  }

  // ---------------------------------------------------------------- 6. the person's own price file
  function priceFile() {
    const id = `cost-file-${uid}`, used = cost?.own_price_file?.machines ?? [], F = C.file;
    const input = h("input", { type: "file", id, accept: ".csv,.txt,.json,text/csv,application/json", class: "fa-visually-hidden", tabindex: "-1", on: { change: ev => { const f = ev.target.files?.[0]; if (f) f.text().then(t => take(t, f.name), () => { C.fileError = "The file could not be read."; again("cost-file"); }); } } });
    const take = (t, name) => {
      C.open.add("file"); C.fileError = null;
      if (/\.xls[xmb]?$/i.test(name) || t.startsWith("PK\u0003\u0004")) C.fileError = "This is an Excel workbook. Save the table as CSV in Excel (File, Save as), then choose that file.";
      else { C.file = readOwnPrices(t); C.fileName = name; }
      again("cost-file");
    };
    const found = F ? c.machines.filter(m => m.own_file?.price_each != null) : [], none = F ? c.machines.filter(m => m.own_file && m.own_file.price_each == null) : [];
    const free = found.filter(m => !used.includes(m.id) && !typed(m));
    const body = [
      h("p", {}, "Your prices stay with you: CHEPTA reads the file in this window only and forgets it when you close or reload the page. The project notes only that a file was used, and for which machines."),
      h("div", { class: "fa-in-actions" }, btn(F ? "Choose another file…" : "Choose a file…", "cost-file", () => input.click(), { ico: "file" }), input,
        F ? btn("Forget the file", "cost-file-forget", () => { C.file = null; C.fileName = null; C.fileError = null; if (used.length) change(x => useFile(x, used, false)); again("cost-file"); }, { ico: "close" }) : btn("Get an empty table", "cost-file-empty", () => save(FILE_HEAD, "my-prices.csv", "text/csv;charset=utf-8"), { ico: "download" }),
        h("a", { href: FILE_HELP, target: "_blank", rel: "noopener" }, "What the table must hold")),
      C.fileError ? h("p", { class: "fa-cost-wrong", role: "alert" }, C.fileError) : null,
      !F && used.length ? h("p", { class: "fa-cost-note", role: "note" }, `This project used your price file for ${used.join(", ")}. Choose the file again to use it; until then CHEPTA's own estimates are shown.`) : null];
    if (F) {
      body.push(h("p", { role: "status", "data-fk": "cost-file-read" }, h("b", {}, C.fileName), `: ${F.rows.length} row${F.rows.length === 1 ? "" : "s"} read. ${found.length} of ${c.machines.length} machines find a price in it.`));
      if (F.errors.length) body.push(warning("", { title: `${F.errors.length} row${F.errors.length === 1 ? "" : "s"} with an error, not used`, open: true, attrs: { role: "alert", "data-fk": "cost-file-errors" }, details: [h("ul", {}, ...F.errors.map(e => h("li", {}, e.message)))] }));
      if (F.remarks.length) body.push(problemsWarning(F.remarks, { what: "remarks on the file" }));
      if (found.length) body.push(h("div", { class: "fug-scroll" }, h("table", { class: "fa-table fa-cost-filetable", "aria-label": "Machines with a price in your file" }, h("thead", {}, h("tr", {}, ...["Machine", "CHEPTA, one unit", "Your file, one unit", "Which counts"].map((t, i) => h("th", { scope: "col", class: i === 1 || i === 2 ? "fug-num" : undefined }, t)))),
        h("tbody", {}, ...found.map(m => { const on = used.includes(m.id), own = m.label === "user" ? m.estimate : m; return h("tr", {}, h("th", { scope: "row" }, m.id), h("td", { class: "fug-num" }, own?.price_each != null ? moneyText(own.price_each) : "no price"), h("td", { class: "fug-num" }, moneyText(m.own_file.price_each)),
          h("td", {}, typed(m) ? "the price you typed" : seg(`Which price counts for ${m.id}`, [["no", "CHEPTA's"], ["yes", "Yours"]], on ? "yes" : "no", v => change(x => useFile(x, [m.id], v === "yes"), `cost-use-${m.id}-${v}`), `cost-use-${m.id}`))); })))),
        free.length > 1 ? h("div", { class: "fa-in-actions" }, btn(`Use your price for all ${free.length}`, "cost-use-all", () => change(x => useFile(x, free.map(m => m.id), true), "cost-file"), { ico: "check" })) : null);
      if (none.length) body.push(fold("nofile", `No price in your file for ${none.length} machine${none.length === 1 ? "" : "s"}`, h("ul", { class: "fa-cost-says" }, ...none.map(m => h("li", {}, h("b", {}, m.id), `: ${m.own_file.reason.replace(/^no price in your file: /, "")}.`)))));
    }
    return fold("file", F ? "Your own price file (in use in this window)" : used.length ? "Your own price file (choose it again)" : "Your own price file", ...body);
  }
  function typed(m) { return m.simulated ? cost?.machines?.[m.id]?.own_price != null : m.own_price != null; }

  // ---------------------------------------------------------------- what is not counted, and the files
  function notMachines() {
    const out = c.no_machine.filter(n => n.id && cost?.machines?.[n.id]?.leave_out), rest = c.no_machine.filter(n => !out.includes(n)), by = new Map();
    for (const n of rest) by.set(n.reason, [...(by.get(n.reason) ?? []), blockName(blocks.get(n.block)) ?? n.block]);
    if (!out.length && !rest.length) return null;
    return h("div", { class: "fa-cost-out" }, out.length ? h("div", { class: "fa-cost-note", "data-fk": "cost-left-out" }, h("b", {}, "Left out by you: "), ...out.flatMap(n => [n.id, " ", btn("Bring back", `cost-back-${n.id}`, () => { C.row = n.id; change(x => setMachine(x, n.id, { leave_out: null }), `cost-row-${n.id}`); }, { ico: "undo" }), " "])) : null,
      rest.length ? fold("rest", `Not counted: ${rest.length} block${rest.length === 1 ? "" : "s"} of the flowsheet`, h("ul", { class: "fa-cost-says" }, ...[...by].map(([why, ids]) => h("li", {}, h("b", {}, ids.join(", ")), `: ${plainText(why)}`)))) : null);
  }
  function save(data, filename, type, after = "") {
    const text = `Saved ${filename}.${after}`;
    saveFile({ data, filename, type, say: t => { C.saved = t; const s = box.querySelector("[data-fk=cost-saved]"); if (s) s.textContent = t; }, saved: text, done: text });
  }
  function downloads() {
    if (!c.machines.length) return null;
    const mine = c.machines.filter(m => m.label === "user" && !typed(m)).map(m => m.id), after = mine.length ? ` It holds the price${mine.length > 1 ? "s" : ""} of ${mine.join(", ")} found in your price file, not its rows.` : "";
    return h("div", {}, h("div", { class: "fa-in-actions" },
      btn("Download Excel", "cost-xlsx", () => save(xlsx([...costSheets(c, { title: state.title, version: pkg.version }), ...(o && cost?.operating ? runSheets(o, { title: state.title }) : [])]), costFileName(state.title, "xlsx"), XLSX_TYPE, after), { ico: "table" }),
      btn("Download CSV", "cost-csv", () => save(`\uFEFF${costCsvFile(c)}`, costFileName(state.title, "csv"), "text/csv;charset=utf-8", after), { ico: "download" })),
    h("p", { class: "fug-foot", "aria-live": "polite", "data-fk": "cost-saved" }, C.saved ?? ""));
  }
}

/** Why there is no estimate for this solution: [title, what to do, with a Solve button?], or null when it is solved and current. */
export function notSolved(sol) {
  if (!sol) return ["No flowsheet yet.", "Choose the components and draw the flowsheet: the cost follows from its solution."];
  if (sol.pending) return ["The flowsheet is being solved.", "The cost follows when it is done."];
  if (sol.stale) return ["The flowsheet has changed since it was solved.", "Old prices are not shown. Solve it again to see the cost.", true];
  if (sol.error) return ["The flowsheet is not solved.", "See the message above. The cost follows from the solution."];
  if (!sol.result) return ["The flowsheet is not complete.", `${sol.status?.message ?? ""} The cost follows from its solution.`.trim()];
  return null;
}
