/**
 * "Running the plant" of the Cost view (proposal 0032; docs/COST_USE.md, "The cost per kilogram on the screen"). From top to bottom: the cost per kg and per
 * year, what is missing with a link to each field, the product, the table of the cost lines with a price field beside each amount, what matters most,
 * CHEPTA's starting values, further settings, the person's private price file, the remarks and the downloads.
 *
 * Every number is one of costFlowsheet's answer. What is typed goes into cost.operating of the project; a price that is not complete yet stays in this window
 * (R.drafts), and so does a private price file (C.prices). A view (layer 6).
 */
import { h } from "./dom.js";
import { warning } from "./warning.js";
import { energyLink, energyTable } from "./cost-energy.js";
import { xlsx } from "./xlsx.js";
import { XLSX_TYPE } from "./save-file.js";
import { parseT } from "./app-logic.js";
import { tLabel, tToDisplay } from "./properties-logic.js";
import { US_PERIODS } from "../cost/after-tax.js";
import { COUNTRIES, GERMANY, startingTax } from "../cost/countries.js";
import { sig } from "../cost/sizes.js";
import { usuallyMissing } from "../cost/operating-report.js";
import { AFTER_TAX_WORDS, NOT_AN_OFFER, costFileName, costSheets, percent, plainText, setSetting, shownNumber, typedNumber } from "./cost-logic.js";
import {
  ASSUMED_WORDS, amountText, GROUPS, GROUP_WORDS, ROLE_WORDS, assumedUnit, crossing, draftOf, felt, missingGroups, openIncome, paybackText, official, officialFor, perKgText, perKgWords, priceEntry, readRunFile, runCsvFile, runRemarks, runSheets,
  buildingShares, setAfterTax, setAssumed, setCountry, setDepreciation, setMethod, setProduct, setRole, setRun, setSteam, signed, splitSteam, steamEntry, steamLevels, unitText, unitsFor, useRunFile, words, yearText,
} from "./cost-running-logic.js";
import { mattersSection, ownerSection, rangesFold } from "./cost-complete.js";

const DOCS = "https://github.com/FaireDose/CHEPTA/blob/main/docs/";
const SOURCE_OF_DEFAULTS = "davis-2013";

/** The words of the switch: the cost per kg in one line. */
export const runningShort = o => (!o ? "needs a look" : o.after_tax?.cost_per_kg ? `${perKgWords(o.after_tax.cost_per_kg).text} per kg after tax` : o.cost_per_kg ? `${perKgWords(o.cost_per_kg).text} per kg` : "cost per kg: not known yet");

/** What the view cannot calculate with: the message, and the one thing to forget that helps. env: { error, C, state, works(cost), change, setCost, btn, reset }. */
export function runningTrouble({ error, C, state, works, setCost, btn, forget }) {
  const cost = state.cost, o = cost?.operating ?? {}, tries = [...["streams", "utilities"].flatMap(k => Object.keys(o[k] ?? {}).map(id => [`Forget what is set for ${id}`, () => setRun(cost, [k, id], null)])), ["Forget the main product", () => setRun(cost, ["product"], null)], ["Forget the people", () => setRun(cost, ["labour"], null)], ["Forget the settings for tax and building time", () => setRun(cost, ["after_tax"], null)]];
  const file = C.prices && works(cost, null), help = file ? null : tries.find(([, make]) => { try { return works(make()); } catch { return false; } });
  return warning(plainText(error), { title: "The running cost cannot be calculated with these settings", open: true, attrs: { role: "alert", "data-fk": "cost-run-trouble" }, details: [h("div", { class: "fa-in-actions" },
    file ? btn("Forget the price file", "cost-run-help", forget, { ico: "close" }) : help ? btn(help[0], "cost-run-help", () => setCost(help[1]()), { ico: "undo" }) : null,
    btn("Reset the running cost", "cost-run-reset", () => { C.run.drafts = {}; setCost(cost?.operating ? { ...cost, operating: undefined } : cost); }, { ico: "undo" }))] });
}

/** The nodes of the part. t: the tools and the answer of cost-view.js. */
export function runningPart(t) {
  const { c, o, state, C, R, box, doc, uid, change, again, say, btn, fold, field, numberInput, openMachine, save, title, version } = t, op = state.cost?.operating ?? {}, u = state.units, country = op.country ?? "US";
  const streams = crossing(t.base()), outs = streams.filter(s => s.direction === "out"), product = o.product, main = product?.stream ?? null, only = outs.length === 1, levels = steamLevels(o), inFile = C.prices ?? {};
  const run = (make, at) => change(make, at, true), named = s => (s.name && s.name !== s.id ? `${s.id}, ${s.name}` : s.id);

  // ---------------------------------------------------------------- a price: number, unit with currency, official statistics
  /**
   * The fields of one price. key: names it; kind: for units and statistics; saved: the entry in the project; put(cost, entry | null) → the new section;
   * first: the unit of its amount; extra: what the draft holds beside the price (role); priv: the price in the private file as the answer prints it, null without one.
   */
  function price({ key, kind, saved, put, first = null, label, extra = {}, priv = null }) {
    const units = unitsFor(kind === "out" ? "stream" : kind, first), d = R.drafts[key] ?? { ...draftOf(saved, `${R.currency ?? "USD"}|${units[0]}`), ...extra }, fk = k => `cost-p-${key}${k === "price" ? "" : `-${k}`}`, lists = officialFor(kind);
    const built = priceEntry(d, kind);
    /** Take over what was typed: saved when it is complete, kept in the window while it is not. */
    const take = (k, v) => {
      const next = { ...d, [k]: v };
      if (k === "unit") R.currency = v.split("|")[0];
      if (k === "suggested") Object.assign(next, { low: "", high: "", year: "" }, v ? {} : { price: "" });
      R.drafts[key] = next;
      const now = priceEntry(next, kind);
      if (now.wrong) { say(fk(now.wrong[0]), now.wrong[1]); return; }
      if (now.entry) { if (run(x => put(x, now.entry), fk(k))) { delete R.drafts[key]; again(); } return; }
      // nothing to save any more: the old price goes, what is typed beside it stays
      if (saved && run(x => put(x, null), fk(k))) R.drafts[key] = next; else C.error = null;
      again();
    };
    const wrong = k => (C.error?.at === fk(k) ? C.error.text : null), wrongs = ["price", "unit", "suggested"].map(wrong).find(Boolean), chosen = d.suggested ? official(d.suggested) : null;
    const input = h("input", { type: "text", inputmode: "decimal", "data-fk": fk("price"), "aria-label": label, value: chosen ? String(chosen.price) : d.price, placeholder: "price", readonly: chosen ? true : undefined, "aria-invalid": wrongs ? "true" : undefined, autocomplete: "off", maxlength: 40, on: { change: ev => take("price", ev.target.value.trim()) } });
    const unitNow = chosen ? `${chosen.currency}|${chosen.per}` : d.unit, unit = h("select", { "data-fk": fk("unit"), "aria-label": `${label}: currency and unit`, disabled: !!chosen, on: { change: ev => take("unit", ev.target.value) } },
      ...["USD", "EUR"].map(cur => h("optgroup", { label: cur === "USD" ? "US dollars" : "Euros" }, ...units.map(per => h("option", { value: `${cur}|${per}`, selected: `${cur}|${per}` === unitNow }, unitText(cur, per))))));
    const pick = lists.length ? h("select", { class: "fa-run-official", "data-fk": fk("suggested"), "aria-label": `${label}: official statistics`, on: { change: ev => take("suggested", ev.target.value) } }, h("option", { value: "" }, chosen ? "None: type my own price" : "Official statistics…"),
      ...lists.map(([who, list]) => h("optgroup", { label: who }, ...list.map(s => h("option", { value: s.id, selected: s.id === d.suggested }, s.text)))),
      chosen && !lists.some(([, list]) => list.some(s => s.id === chosen.id)) ? h("option", { value: chosen.id, selected: true }, `${chosen.place}, ${chosen.year}: ${sig(chosen.price)} ${unitText(chosen.currency, chosen.per)}`) : null) : null;
    return { d, take, fk, wrong, lacks: built.lacks ?? null, chosen, priv, unit, node: priv ? h("p", { class: "fa-in-hint", "data-fk": fk("private") }, h("b", {}, priv), " from your price file") : h("div", { class: "fa-run-price" }, h("div", { class: "fa-run-in" }, input, unit), pick,
      chosen ? h("p", { class: "fa-in-hint", "data-fk": fk("source") }, `${chosen.place}, ${chosen.year}: ${chosen.includes}. `, h("a", { href: chosen.link, target: "_blank", rel: "noopener", title: chosen.citation }, "Source")) : null,
      wrongs ? h("p", { class: "fa-cost-wrong", role: "alert" }, wrongs) : null,
      !wrongs && built.lacks && (R.drafts[key] || saved) ? h("p", { class: "fa-in-hint fa-run-lacks" }, built.lacks) : null) };
  }
  /** Fields of a price beside its number, for the open row. */
  const beside = (p, k, label, unit = null) => field({ label, unit, value: p.d[k] ?? "", fk: p.fk(k), on: v => p.take(k, v) });
  const range = p => (p.chosen || p.priv ? [] : [beside(p, "low", "Lowest price you expect", p.unit.selectedOptions?.[0]?.textContent), beside(p, "high", "Highest price you expect", p.unit.selectedOptions?.[0]?.textContent), beside(p, "year", "Year of the price"), h("p", { class: "fa-in-hint" }, "Low and high widen the range of the result. The year is said beside the price; the price is not moved to another year.")]);

  /** The price in the private file, as the line of the answer prints it. */
  const secret = (has, l) => (has ? l?.price?.text ?? "a price" : null), streamLine = id => o.lines.find(x => x.id === id && ["raw materials", "waste", "by-products", "leaves without a price"].includes(x.group));
  const streamPrice = s => price({ key: `s-${s.id}`, kind: s.direction === "in" ? "stream" : "out", saved: op.streams?.[s.id], put: (x, e) => setRun(x, ["streams", s.id], e), first: "kg", label: `Price of ${named(s)}`, extra: R.roles[s.id] ? { role: R.roles[s.id] } : {}, priv: secret(inFile.streams?.[s.id] != null, streamLine(s.id)) });
  const productPrice = (key = "product") => price({ key, kind: "product", saved: op.product?.price, put: (x, e) => setRun(x, ["product", "price"], e), first: "kg", label: "Selling price of the main product", priv: inFile.product?.price != null ? o.profit?.product_price.text ?? "a price" : null });
  const utilityPrice = (name, first) => price({ key: `u-${name}`, kind: name, saved: op.utilities?.[name], put: (x, e) => setRun(x, ["utilities", name], e), first, label: `Price of ${name}`, priv: secret(inFile.utilities?.[name] != null, o.lines.find(x => x.group === "utilities" && x.id === name)) });
  const each = Array.isArray(op.utilities?.steam), steamKey = l => (each ? `u-steam-${levels.indexOf(l)}` : "u-steam-0");
  const steamPrice = l => price({ key: steamKey(l), kind: "steam", saved: steamEntry(op.utilities?.steam, l.T_K).entry, put: (x, e) => setSteam(x, l.T_K, e, each), first: "t", label: `Price of ${l.id}`, priv: secret(inFile.utilities?.steam != null, o.lines.find(x => x.group === "utilities" && x.id === l.id)) });
  const peoplePrice = () => price({ key: "labour", kind: "labour", saved: op.labour, put: (x, e) => setRun(x, ["labour"], e), first: "year", label: "What one person costs", priv: secret(inFile.labour?.price != null || inFile.labour?.suggested != null, o.lines.find(x => x.id === "salaries")) });

  // ---------------------------------------------------------------- 1. the answer
  const card = (label, x, hint, cls = "") => h("div", { class: `fa-cost-total ${cls}` }, h("h3", {}, label), x ? h("p", { class: "fa-cost-big" }, x.at_least ? h("small", {}, "at least ") : null, x.at_most ? h("small", {}, "at most ") : null, x.value) : null, x?.range ? h("p", { class: "fa-cost-range" }, `range ${x.range}`) : null, x?.note ? h("p", { class: "fa-run-note" }, x.note) : null, ...[hint].flat().filter(Boolean).map(s => h("p", { class: "fa-in-hint" }, s)));
  const k = o.cost_per_kg, y = o.year_total, profit = o.profit, some = o.lines.some(l => l.cost_year != null), what = product && (product.component ? `${words(product.component)} in ${product.stream}` : product.stream);
  const tax = o.after_tax, taxed = tax?.cost_per_kg, cards = 2 + (taxed ? 1 : 0) + (profit ? 1 : 0), earns = tax?.profit;
  const top = h("div", { class: `fa-cost-top${cards === 3 ? " is-three" : ""}`, "data-fk": "cost-run-total" },
    taxed ? card(`Cost per kg of ${what}, with tax and building time`, { at_least: taxed.at_least, value: perKgText(taxed.price), note: openIncome(o), range: perKgWords(taxed).range }, `US dollars of ${o.year}. At this price the plant earns ${sig(100 * (o.assumptions.find(a => a.key === "interest")?.value ?? 0))} % a year after tax.`) : null,
    k ? card(taxed ? "The same by the simple method" : `Cost per kg of ${what}`, { at_least: k.at_least, value: perKgText(k.price), note: openIncome(o), range: perKgWords(k).range }, `US dollars of ${o.year}. ${sig(product.kg_h)} kg/h of product.`)
      : card("Cost per kg", null, product ? "Nothing has a price yet." : "Choose the main product below: the cost of a year is shared out over its kilograms."),
    some ? card(`Cost of a year of ${sig(o.hours_per_year)} hours`, { at_least: y.at_least, value: yearText(y.price), range: y.range_text }, [product ? `For ${sig(product.t_year)} t of product.` : null, `Running it: ${yearText(o.running_year)}. Paying back the plant: ${yearText(o.groups.capital)}.`]) : card("Cost of a year", null, "Nothing has a price yet."),
    profit ? card(`Net present value, sold at ${profit.product_price.text}`, { value: yearText(profit.npv.price), at_most: profit.npv.at_most, range: profit.npv.range.map(yearText).join(" to ") }, [paybackText(profit), earns ? `After tax: ${earns.npv.at_most ? "at most " : ""}${yearText(earns.npv.price)}, range ${earns.npv.range.map(yearText).join(" to ")}. ${earns.return_per_year == null ? "The income never pays the plant back." : `Return ${(100 * earns.return_per_year).toFixed(1)} % a year${op.after_tax?.loan > 0 ? " on your own money" : ""}.`}` : null]) : null);
  const go = where => {
    const [kind, id, f] = where, to = fk => { C.show = true; C.error = null; again(fk); };
    if (kind === "machine") return openMachine(id, f);
    if (kind === "product") return to("cost-run-product");
    if (kind === "people") return to("cost-p-labour-people");
    if (kind === "stream") { const s = streams.find(x => x.id === id); return to(s?.direction === "out" && !roleOf(s) ? `cost-role-${id}` : `cost-p-s-${id}`); }
    if (kind === "utility") { const l = levels.find(x => !steamEntry(op.utilities?.steam, x.T_K).entry) ?? levels[0]; return to(id === "steam" && l ? `cost-p-${steamKey(l)}` : `cost-p-u-${id}`); }
    if (kind === "replaced") { const k = (op.replaced ?? []).findIndex(r => r.name === id); return to(`cost-repl-${k}-${op.replaced[k]?.price == null ? "price" : "life_years"}`); }
    if (kind === "efficiency") return to("cost-a-fired_heater_efficiency");
    C.open.add("run-more");
    return to(kind === "plant" ? "cost-p-plant" : "cost-set-raise");
  };
  const groups = missingGroups(o, c.machines, t.base().result), n = o.missing.length;
  const missing = n ? h("section", { class: "fa-cost-missing", "aria-label": "What is missing for the cost per kg", "data-fk": "cost-run-missing" }, h("h3", {}, t.warn(), `${n} ${n > 1 ? "things are" : "thing is"} missing for the full cost`),
    some ? h("p", {}, "Until then the cost is a least value. Do not compare plants with it.") : null,
    h("ul", {}, ...groups.map(g => h("li", {}, g.text, g.items.length ? " " : null, ...g.items.flatMap((it, i) => [i ? ", " : null, it.go ? h("button", { type: "button", class: "fa-link", "data-fk": `cost-need-${it.id}`, on: { click: () => go(it.go) } }, it.text) : it.text]), g.items.length ? "." : null))))
    : h("p", { class: "fa-cost-rests", "data-fk": "cost-run-complete" }, usuallyMissing(o));

  // ---------------------------------------------------------------- 2. the product
  function roleOf(s) { return s.direction === "in" ? "raw material" : s.id === main ? "product" : inFile.streams?.[s.id]?.role ?? R.roles[s.id] ?? op.streams?.[s.id]?.role ?? ""; }
  const take = (id, fk) => { delete R.drafts.product; if (id) { delete R.roles[id]; delete R.drafts[`s-${id}`]; } run(x => setProduct(x, id || null, main), fk); };
  const made = outs.find(s => s.id === main), sell = made ? productPrice() : null;
  const make = h("section", { class: "fa-run-make", "aria-label": "The main product" }, h("h3", {}, "What the plant makes"), h("div", { class: "fa-run-makefields" },
    h("div", { class: "fa-run-f" }, h("label", { for: `cost-run-product-${uid}` }, "Main product"), h("select", { id: `cost-run-product-${uid}`, "data-fk": "cost-run-product", on: { change: ev => take(ev.target.value, "cost-run-product") } },
      !main ? h("option", { value: "", selected: true }, "Choose…") : null, ...outs.map(s => h("option", { value: s.id, selected: s.id === main }, `${named(s)}: ${sig(s.kg_h)} kg/h${s.mostly ? `, mostly ${s.mostly}` : ""}`))), only && !product?.chosen ? h("p", { class: "fa-in-hint" }, "Taken because it is the only stream that leaves.") : null),
    made ? h("div", { class: "fa-run-f" }, h("label", { for: `cost-run-part-${uid}` }, "Counts as product"), h("select", { id: `cost-run-part-${uid}`, "data-fk": "cost-run-part", on: { change: ev => run(x => setRun(x, ["product", "component"], ev.target.value || null), "cost-run-part") } },
      h("option", { value: "" }, "the whole stream"), ...Object.entries(made.components).map(([id, a]) => h("option", { value: id, selected: id === op.product?.component }, `only its ${words(id)}, ${sig(a.kg)} kg/h`)))) : null,
    sell ? h("div", { class: "fa-run-f" }, h("span", { class: "fa-run-lab" }, "Selling price", h("small", {}, ", if you have one")), sell.node) : null),
    made && !op.product?.price ? h("p", { class: "fa-in-hint" }, "With a selling price you also get the net present value and the payback.") : null,
    op.product?.price && !profit ? h("p", { class: "fa-in-hint" }, "The net present value needs the cost of the plant first.") : null);

  // ---------------------------------------------------------------- 3. the cost lines
  const td = (cls, name, ...kids) => h("td", { class: cls, role: "cell", "data-name": name }, ...kids);
  /** One row: { key, id, sub, l: the engine's line, cell: what stands in the price column, more: the fields of the open row }. */
  function row({ key, id, sub, l, cell, more = null, amount = null }) {
    const on = R.row === key, detail = `fa-run-d-${uid}-${key}`, flip = () => { R.row = on ? null : key; C.error = null; again(`cost-line-${key}`); }, a = l?.amount ?? amount, income = l?.cost_year < 0;
    const tr = h("tr", { role: "row", class: `fa-run-row${on ? " is-open" : ""}${l && l.status !== "priced" ? " is-missing" : ""}`, "data-line": key },
      h("th", { scope: "row", role: "rowheader" }, more ? h("button", { type: "button", class: "fa-cost-open", "aria-expanded": String(on), "aria-controls": on ? detail : undefined, "data-fk": `cost-line-${key}`, title: "Range, year and what the price is for", on: { click: flip } }, t.chevron(on), h("span", {}, id)) : h("span", { class: "fa-run-name" }, id), ...[sub].flat().filter(Boolean).map(s => (typeof s === "string" ? h("span", { class: "fa-cost-what" }, s) : s))),
      td("c-amount fug-num", "Amount", a ? h("span", {}, `${sig(a.value)} ${a.unit.replace("kWh/h", "kW")}`) : null, a?.per_year != null ? h("small", {}, `${amountText(a.per_year, a.year_unit)} a year`) : null),
      td("c-pay", "Price", cell ?? null),
      td("c-year fug-num", "Cost a year", l?.cost_year != null ? h("b", {}, yearText(l.cost_year)) : l ? h("span", { class: "fa-tier fa-tier-none" }, l.status === "no amount" ? "no amount" : "no price") : null, income ? h("small", {}, "income") : null),
      td("c-kg fug-num", "Per kg", l?.per_kg != null ? perKgText(l.per_kg) : null),
      td("c-share fug-num", "Share", l?.share == null ? null : l.share < 0 ? `−${percent(-l.share)}` : percent(l.share)));
    return on && more ? [tr, h("tr", { role: "row", class: "fa-cost-detail" }, h("td", { colspan: 6, role: "cell", id: detail }, h("div", { class: "fa-cost-fields" }, ...more())))] : [tr];
  }
  const said = l => (l?.range && l.cost_year != null && l.range[0] !== l.range[1] ? h("p", { class: "fa-in-hint" }, `A year: ${yearText(l.cost_year)}, range ${l.range.map(yearText).join(" to ")}.`) : null);
  const money = l => { const how = /; (1 euro = .*)$/.exec(l?.price?.how ?? "")?.[1]; return how ? h("p", { class: "fa-in-hint" }, `${how[0].toUpperCase()}${how.slice(1)}.`) : null; };
  const lineOf = (group, id) => o.lines.find(l => l.group === group && l.id === id);
  const roleSelect = s => h("select", { class: "fa-run-role", "data-fk": `cost-role-${s.id}`, disabled: inFile.streams?.[s.id]?.role != null, "aria-label": `What ${named(s)} is`, on: { change: ev => {
    const role = ev.target.value, fk = `cost-role-${s.id}`;
    if (role === "product") { take(s.id, fk); return; }
    // a role without a price cannot be saved: it stays in the window until the price is typed
    if (role) R.roles[s.id] = role; else delete R.roles[s.id];
    if (R.drafts[`s-${s.id}`]) R.drafts[`s-${s.id}`].role = role;
    if (run(x => (role ? setRole(x, s.id, role, main) : setRun(x, ["streams", s.id], null)), fk)) { if (s.id === main) delete R.drafts.product; again(fk); }
  } } }, h("option", { value: "" }, "Sold or waste?"), ...ROLE_WORDS.map(([v, w]) => h("option", { value: v, selected: v === roleOf(s) }, w)));
  function streamRow(s) {
    const l = streamLine(s.id), p = streamPrice(s), out = s.direction === "out", role = roleOf(s), of = p.d.of ?? "";
    return row({ key: `s-${s.id}`, id: named(s), sub: [s.mostly ? `mostly ${s.mostly}` : null, of ? `priced by its ${words(of)}` : null, out ? roleSelect(s) : null], l,
      cell: h("div", {}, p.node, out && role && (p.priv || !p.lacks) ? h("p", { class: "fa-in-hint" }, role === "waste" ? "what you pay" : "what you get") : null),
      more: () => [p.priv ? null : field({ label: "The price is for", value: of, fk: p.fk("of"), options: [["", "the whole stream"], ...Object.entries(s.components).map(([id, a]) => [id, `only its ${words(id)}, ${sig(a.kg)} kg/h`])], on: v => p.take("of", v) }), ...range(p), money(l), said(l)] });
  }
  const isUtility = l => l.group === "utilities", bought = id => o.lines.some(l => isUtility(l) && l.id === id), openEnergy = what => { R.energy = what; C.open.add("run-energy"); again("cost-fold-run-energy"); };
  const energy = () => energyTable({ R, seg: t.seg, again, fold, has: id => bought(id) && inFile.utilities?.[id] == null, chosen: id => op.utilities?.[id]?.suggested,
    take: (id, name) => { delete R.drafts[`u-${id}`]; if (run(x => setRun(x, ["utilities", id], { suggested: name }), `cost-take-${name}`)) again(`cost-take-${name}`); } });
  function utilityRow(l) {
    const level = levels.find(x => x.id === l.id), of = l.how ? l.how.split("; ")[0] : null, short = of && of.length > 70 ? `${of.slice(0, 67)}…` : of;
    if (level) {
      const p = steamPrice(level), have = steamEntry(op.utilities?.steam, level.T_K), more = levels.length > 1, first = levels[0] === level;
      const shared = more && !each && !first;       // one price for all steam stands at the first level
      return row({ key: `u-${l.id}`, id: l.name, sub: short, l, cell: shared ? h("p", { class: "fa-in-hint" }, l.price ? `${l.price.text}, one price for all steam` : "the price above, for all steam") : h("div", {}, p.node, more && !each ? h("p", { class: "fa-in-hint" }, "for all steam") : null, each && !have.own && have.entry ? h("p", { class: "fa-in-hint" }, "the price of your hotter steam") : null),
        more: () => [...(shared ? [] : range(p)), more && !each && op.utilities?.steam ? btn("A price for each steam", "cost-steam-each", () => { delete R.drafts["u-steam-0"]; run(x => splitSteam(x, levels), "cost-steam-each"); }) : null,
          each && have.entry ? btn("Use this price for all steam", "cost-steam-one", () => { for (const [i] of levels.entries()) delete R.drafts[`u-steam-${i}`]; run(x => setSteam(x, level.T_K, have.entry, false), `cost-line-u-${l.id}`); }) : null, of !== short ? h("p", { class: "fa-in-hint" }, l.how) : null, money(l), said(l)] });
    }
    if (/^raised /.test(l.id)) return row({ key: `u-${l.id}`, id: l.name, sub: short, l, cell: h("p", { class: "fa-in-hint" }, l.price ? `${l.price.text}, your price of steam` : "the price of steam") });
    const p = utilityPrice(l.id, l.amount?.year_unit === "kWh" ? "kWh" : l.amount?.year_unit ?? "GJ"), selling = l.id === "electricity sold";
    return row({ key: `u-${l.id}`, id: l.name, sub: short, l, cell: h("div", {}, p.node, selling && !op.utilities?.[l.id] && l.price ? h("p", { class: "fa-in-hint" }, `${l.price.text}: the price you pay for electricity, until you give another`) : null, energyLink(l.id, openEnergy), l.id === "fuel" && l.status === "no amount" ? h("p", { class: "fa-in-hint" }, "The amount needs the efficiency of the fired heater, below.") : null), more: () => [...range(p), of !== short ? h("p", { class: "fa-in-hint" }, l.how) : null, money(l), said(l)] });
  }
  function peopleRow() {
    const p = peoplePrice(), l = lineOf("labour", "salaries"), hourly = (p.chosen?.per ?? p.d.unit.split("|")[1]) === "hour", small = (k, label, unit) => h("label", { class: "fa-run-small" }, h("input", { type: "text", inputmode: "decimal", "data-fk": p.fk(k), value: p.d[k] ?? "", "aria-invalid": p.wrong(k) ? "true" : undefined, "aria-label": label, on: { change: ev => p.take(k, ev.target.value.trim()) } }), h("span", {}, unit), p.wrong(k) ? h("span", { class: "fa-cost-wrong", role: "alert" }, p.wrong(k)) : null);
    return row({ key: "labour", id: "Salaries", sub: h("div", { class: "fa-run-people" }, small("people", "People on the payroll, all shifts", "people on the payroll, all shifts"), hourly ? small("hours_per_person", "Hours one person works in a year", "hours one person works in a year") : null, hourly && country === "DE" ? h("span", { class: "fa-in-hint" }, `Germany, full-time jobs in manufacturing: ${GERMANY.full_time_hours.value.toLocaleString("en-US")} hours worked in ${GERMANY.full_time_hours.year} (Eurostat)`) : null), l, cell: p.node, more: () => [...range(p), money(l), said(l)] });
  }
  const plainRow = l => row({ key: l.id, id: l.name, sub: l.how, l });
  const body = [];
  for (const g of GROUPS) {
    const lines = o.lines.filter(l => l.group === g), first = streams.filter(s => (g === "raw materials" ? s.direction === "in" : false));
    const list = g === "raw materials" ? first.map(streamRow) : ["waste", "by-products", "leaves without a price"].includes(g) ? lines.map(l => streams.find(s => s.id === l.id)).filter(Boolean).map(streamRow) : g === "utilities" ? lines.filter(isUtility).map(utilityRow) : g === "labour" ? [peopleRow(), ...lines.filter(l => l.id !== "salaries").map(plainRow)] : lines.map(plainRow);
    if (!list.length) continue;
    const sums = lines.filter(l => l.cost_year != null).length > 1;
    body.push(h("tr", { role: "row", class: "fa-run-group" }, h("th", { scope: "colgroup", colspan: 3, role: "columnheader" }, GROUP_WORDS[g]), td("c-year fug-num", "Cost a year", sums ? yearText(o.groups[g]) : null), h("td", { colspan: 2, role: "cell" })), ...list.flat());
  }
  if (made) body.unshift(h("tr", { role: "row", class: "fa-run-group" }, h("th", { scope: "colgroup", colspan: 6, role: "columnheader" }, "Main product")),
    ...row({ key: "product", id: named(made), sub: [made.mostly ? `mostly ${made.mostly}` : null, only ? h("span", { class: "fa-cost-what" }, "main product") : roleSelect(made)], amount: { value: product.kg_h, unit: "kg/h", per_year: product.t_year, year_unit: "t" }, cell: h("p", { class: "fa-in-hint" }, profit ? `sold at ${profit.product_price.text}: ${yearText(profit.income_year)} a year` : "the cost below is shared out over it") }));
  if (some) body.push(h("tr", { role: "row", class: "fa-run-sum" }, h("th", { scope: "row", colspan: 3, role: "rowheader" }, y.at_least ? "Together, at least" : "Together"), td("c-year fug-num", "Cost a year", h("b", {}, yearText(y.price))), td("c-kg fug-num", "Per kg", k ? h("b", {}, perKgText(k.price)) : null), td("c-share", "Share")));
  const table = h("div", { class: "fug-scroll fa-cost-scroll" }, h("table", { class: "fa-table fa-cost-table fa-run-table", role: "table", "aria-label": "What running the plant costs", "data-fk": "cost-run-table" },
    h("thead", { role: "rowgroup" }, h("tr", { role: "row" }, ...[["What"], ["Amount", "per hour, per year", "fug-num"], ["Price", "you give it"], ["Cost a year", "", "fug-num"], ["Per kg", "of product", "fug-num"], ["Share", "", "fug-num"]].map(([a, s, cls]) => h("th", { scope: "col", role: "columnheader", class: cls }, a, s ? h("small", {}, s) : null)))), h("tbody", { role: "rowgroup" }, ...body)));

  // ---------------------------------------------------------------- 4. what matters most, and what the plant's cost is
  const plantSays = o.capital ? h("section", {}, h("h3", {}, "The plant in it"), h("p", {}, `${yearText(o.capital.price)} installed, range ${o.capital.range.map(yearText).join(" to ")}, from ${o.capital.from}.`), o.check ? h("p", { class: "fa-in-hint" }, `Check: ${o.check.text}.`) : null) : null;

  // ---------------------------------------------------------------- the way the plant's money is counted
  const way = h("section", { class: "fa-run-way", "aria-label": "How the cost is counted" }, t.seg("How the cost is counted", [["simple", "Simple", "The plant is paid back in equal yearly amounts, with interest"], ["after tax", "With tax and building time", "Year by year, with income tax, building time and start-up"]], op.method ?? "simple", v => run(x => setMethod(x, v), `cost-way-${v}`), "cost-way"),
    h("div", { class: "fa-run-country" }, h("span", { class: "fa-run-lab" }, "Starting values for"), t.seg("Country of the starting values", Object.entries(COUNTRIES), country, v => run(x => setCountry(x, v), `cost-country-${v}`), "cost-country"),
      h("p", { class: "fa-in-hint" }, country === "US" ? "What you typed stays when you change the country." : tax ? null : "The simple way is the same for both countries. Tax and write-off differ: choose \"With tax and building time\".")),
    h("p", { class: "fa-cost-rests", "data-fk": "cost-run-way" }, h("strong", {}, NOT_AN_OFFER), ` ${tax ? tax.note : "Without income tax, building time, land, start-up losses and the head office."}`),
    tax?.notes.length ? h("ul", { class: "fa-in-hint fa-run-countrynotes", "data-fk": "cost-country-notes" }, ...tax.notes.map(x => h("li", {}, x))) : null,
    o.euro ? h("p", { class: "fa-in-hint", "data-fk": "cost-euro" }, o.euro.text) : null);
  function taxPart() {
    const a = op.after_tax ?? {}, start = startingTax(country), way = a.depreciation ?? start.depreciation, us = way === "US", ownWay = a.depreciation != null || a.depreciation_years != null, known = Object.fromEntries(tax.assumptions.map(x => [x.key, x])), fkOf = key => `cost-t-${key}`;
    const one = key => { const [label, unit, f, hint] = AFTER_TAX_WORDS[key], own = a[key] != null, has = key in start, said = country === "US" || own ? null : known[key]?.source === COUNTRIES[country] ? `${known[key].text[0].toUpperCase()}${known[key].text.slice(1)}.` : null; return numberInput({ label, unit, value: own || has ? shownNumber(f * (a[key] ?? start[key])) : "", placeholder: "none", fk: fkOf(key), mine: own, theirs: !own && has, hint: said ?? hint, onBack: () => run(x => setAfterTax(x, key, null), fkOf(key)) }, v => run(x => setAfterTax(x, key, v == null ? null : f === 1 ? v : +(v / f).toPrecision(12)), fkOf(key))); };
    const [bl, bu, , bh] = AFTER_TAX_WORDS.building, building = field({ label: bl, unit: bu, value: (a.building ?? start.building).map(x => shownNumber(100 * x)).join("; "), fk: fkOf("building"), mode: "text", mine: a.building != null, theirs: a.building == null, hint: bh, onBack: () => run(x => setAfterTax(x, "building", null), fkOf("building")),
      on: text => { const v = buildingShares(text); if (v?.error) { C.drafts[fkOf("building")] = text; say(fkOf("building"), v.error); return; } delete C.drafts[fkOf("building")]; run(x => setAfterTax(x, "building", v), fkOf("building")); } });
    const off = field({ label: AFTER_TAX_WORDS.depreciation[0], value: us ? String(known.depreciation_years.value) : way === "falling" ? "falling" : "straight", options: [...US_PERIODS.map(n => [String(n), `US, ${n} years`]), ["straight", "equal amounts"], ...(country === "DE" || way === "falling" ? [["falling", "falling (Germany)"]] : [])], fk: fkOf("depreciation"), theirs: !ownWay, mine: ownWay,
      hint: us ? "The US tax authority's own table. It puts chemical plants at 5 years; NREL's reports took 7." : way === "falling" ? "German law allows it for machines bought or made from July 2025 to the end of 2027: up to 30 % of what is left each year." : country === "DE" ? "The general rule in Germany (lineare AfA)." : null,
      onBack: () => run(x => setRun(setRun(x, ["after_tax", "depreciation"], null), ["after_tax", "depreciation_years"], null), fkOf("depreciation")), on: v => run(x => setDepreciation(x, v), fkOf("depreciation")) });
    const land = price({ key: "land", kind: "plant", saved: a.land, put: (x, e) => setRun(x, ["after_tax", "land"], e), label: "What the land costs" });
    const src = o.sources[SOURCE_OF_DEFAULTS], yours = Object.keys(a).length;
    const steps = tax.steps.length ? h("table", { class: "fa-table fa-run-steps", "data-fk": "cost-run-steps", "aria-label": "What each part adds to the cost per kg" }, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "What each part adds"), h("th", { scope: "col", class: "fug-num" }, "Adds"), h("th", { scope: "col", class: "fug-num" }, "Per kg"))),
      h("tbody", {}, ...tax.steps.map((s, i) => h("tr", {}, h("th", { scope: "row" }, `${s.text[0].toUpperCase()}${s.text.slice(1)}`), h("td", { class: "fug-num" }, s.adds == null ? "" : perKgText(+s.adds.toPrecision(2))), h("td", { class: "fug-num" }, i === tax.steps.length - 1 ? h("b", {}, perKgText(s.per_kg)) : perKgText(s.per_kg)))))) : null;
    return h("section", { class: "fa-run-values", "data-fk": "cost-run-tax" }, h("h3", {}, "Tax, building time and start-up"), steps, steps ? h("p", { class: "fa-in-hint" }, "One after the other, in this order. In another order the single numbers change a little, their sum does not.") : null,
      h("p", { class: "fa-in-hint" }, "CHEPTA's starting values, from ", src ? h("a", { href: src.link, target: "_blank", rel: "noopener", title: src.citation }, "R. Davis et al. 2013, NREL") : "R. Davis et al. 2013, NREL", country === "US" ? "; the tax rate from US law." : "; for Germany the tax rate, the old losses and the write-off."),
      tax.country_sources.length ? fold("run-country-sources", "Laws and statistics behind the German values", h("ul", { class: "fa-in-hint fa-run-countrynotes" }, ...tax.country_sources.map(s => h("li", {}, h("a", { href: o.sources[s].link, target: "_blank", rel: "noopener" }, o.sources[s].citation))))) : null,
      h("div", { class: "fa-run-grid" }, ...["tax", "losses"].map(one), off, us ? one("steam_plant") : one("depreciation_years"), building, ...["startup_months", "startup_product", "startup_raw_materials", "startup_variable", "startup_fixed", "loan"].map(one), ...(a.loan > 0 ? ["loan_interest", "loan_years"].map(one) : []),
        h("div", { class: "fa-cost-field fa-run-land" }, h("span", { class: "fa-cost-lab" }, "Land"), land.node, h("p", { class: "fa-in-hint" }, "Paid in the first year of building; its money comes back at the end."))),
      yours > 1 ? h("div", { class: "fa-in-actions" }, btn(`All ${yours} back to CHEPTA's`, "cost-t-all", () => { delete R.drafts.land; run(x => setRun(x, ["after_tax"], null), "cost-t-all"); }, { ico: "undo" })) : null);
  }

  // ---------------------------------------------------------------- 5. the starting values
  const shown = (a, v) => shownNumber(assumedUnit(a).percent ? 100 * v : v), put = (key, pct) => v => run(x => setAssumed(x, key, v == null ? null : pct ? +(v / 100).toPrecision(12) : v), `cost-a-${key}`);
  const start = o.assumptions.map(a => { const w = assumedUnit(a), fk = `cost-a-${a.key}`; return numberInput({ label: ASSUMED_WORDS[a.key] ?? a.text, unit: w.unit, value: shown(a, a.value), fk, mine: a.yours, theirs: !a.yours, hint: a.key === "overhead" && country === "DE" ? `${a.text}; in Germany the employer's social cost alone is ${percent(GERMANY.social_cost_share)} of the wages (Eurostat, 2025)` : a.text, onBack: () => run(x => setAssumed(x, a.key, null), fk) }, put(a.key, w.percent)); });
  const src = o.sources[SOURCE_OF_DEFAULTS], fired = o.utilities.uses.some(x => x.utility === "fuel") || op.fired_heater_efficiency != null, yours = o.assumptions.filter(a => a.yours);
  const values = h("section", { class: "fa-run-values", "data-fk": "cost-run-values" }, h("h3", {}, "Hours, interest and shares"), h("p", { class: "fa-in-hint" }, "CHEPTA's starting values, from ", src ? h("a", { href: src.link, target: "_blank", rel: "noopener", title: src.citation }, "R. Davis et al. 2013, NREL") : "R. Davis et al. 2013, NREL", ". Change any of them; the arrow brings the starting value back."),
    fired ? h("div", { class: "fa-run-grid" }, numberInput({ label: "Efficiency of fired heaters", unit: "%", value: op.fired_heater_efficiency == null ? "" : shownNumber(100 * op.fired_heater_efficiency), fk: "cost-a-fired_heater_efficiency", hint: "the share of the fuel's heat that reaches the process; CHEPTA has no starting value for it" }, v => run(x => setRun(x, ["fired_heater_efficiency"], v == null ? null : +(v / 100).toPrecision(12)), "cost-a-fired_heater_efficiency"))) : null,
    h("div", { class: "fa-run-grid" }, ...start), yours.length > 1 ? h("div", { class: "fa-in-actions" }, btn(`All ${yours.length} back to CHEPTA's`, "cost-a-all", () => run(x => yours.reduce((z, a) => setAssumed(z, a.key, null), x), "cost-a-all"), { ico: "undo" })) : null);

  // ---------------------------------------------------------------- 6. further settings
  function more() {
    const share = (key, label, unit, hint) => numberInput({ label, unit, value: op.shares?.[key] == null ? "" : shownNumber(100 * op.shares[key]), placeholder: "not counted", fk: `cost-a-${key}`, mine: op.shares?.[key] != null, hint, onBack: () => run(x => setAssumed(x, key, null)) }, put(key, true));
    const check = (label, fk, checked, on, hint) => h("div", { class: "fa-cost-field" }, h("label", { class: "fa-cost-check" }, h("input", { type: "checkbox", "data-fk": fk, checked, on: { change: ev => on(ev.target.checked) } }), label), h("p", { class: "fa-in-hint" }, hint));
    const plant = price({ key: "plant", kind: "plant", saved: op.plant_cost, put: (x, e) => setRun(x, ["plant_cost"], e), label: "Your own installed plant cost" }), levelsK = state.cost?.assumptions?.steam_levels_K, fk = "cost-set-levels", able = o.utilities.made.length;
    const levelsIn = field({ label: "Steam levels of the plant", unit: tLabel(u), value: (levelsK ?? []).map(x => shownNumber(tToDisplay(x, u))).join("; "), fk, mode: "text", placeholder: "none given", mine: !!levelsK, onBack: () => run(x => setSetting(x, "steam_levels_K", null, { assumption: true }), fk), hint: "Condensing temperatures of the steam you have, for example 120; 150; 180. Without them CHEPTA takes steam 25 K above each process. The sizes of the exchangers follow.", on: text => {
      const v = text.split(/\s*;\s*|,\s+|\s+/).filter(Boolean).map(x => parseT(x, u));
      if (v.includes(null)) { C.drafts[fk] = text; say(fk, "Give temperatures with ; between them."); return; }
      delete C.drafts[fk]; run(x => setSetting(x, "steam_levels_K", v.length ? v : null, { assumption: true }), fk);
    } });
    return fold("run-more", "More settings: steam levels, your own plant cost, income from steam and power", h("div", { class: "fa-cost-fields" }, levelsIn,
      check("Steam from hot units is an income", "cost-set-raise", !!op.raise_steam && op.raise_steam.length !== 0, v => run(x => setRun(x, ["raise_steam"], v || null), "cost-set-raise"), Array.isArray(op.raise_steam) ? `Set for ${op.raise_steam.join(", ")}.` : "Units that are hot enough raise steam in place of being cooled. It is worth your price of steam."),
      check("Sell the electricity made", "cost-set-sell", !!op.sell_power, v => run(x => setRun(x, ["sell_power"], v || null), "cost-set-sell"), able ? `Made by ${o.utilities.made.map(m => m.id).join(", ")}.` : "Nothing in this flowsheet makes electricity."),
      share("supervision", "Supervision", "% of the salaries", "Leave it empty when the people above include it."), share("administration", "Head office, sales, research", "% of the installed plant a year"),
      h("div", { class: "fa-cost-field" }, h("span", { class: "fa-cost-lab" }, "Your own installed plant cost"), plant.node, h("p", { class: "fa-in-hint" }, "It takes the place of the machine list in the cost per kg.")),
      ...(op.plant_cost ? [beside(plant, "low", "Lowest plant cost"), beside(plant, "high", "Highest plant cost")] : [])));
  }

  // ---------------------------------------------------------------- 7. private prices from a file
  const forget = () => { C.prices = null; C.pricesName = null; C.pricesError = null; if (state.cost?.operating_price_file) change(x => useRunFile(x, false), null, true); again("cost-prices"); };
  function file() {
    const noted = state.cost?.operating_price_file?.used, input = h("input", { type: "file", accept: ".json,application/json", class: "fa-visually-hidden", tabindex: "-1", "data-fk": "cost-prices-input", "aria-label": "File with your private prices", on: { change: ev => { const f = ev.target.files?.[0]; if (f) f.text().then(text => load(text, f.name), () => { C.pricesError = "The file could not be read."; again("cost-prices"); }); } } });
    const load = (text, name) => {
      C.open.add("run-file"); C.pricesError = null;
      const before = [C.prices, C.pricesName];
      try { C.prices = readRunFile(text); C.pricesName = name; t.check(); } catch (e) { [C.prices, C.pricesName] = before; C.pricesError = plainText(e.message); again("cost-prices"); return; }
      if (!noted) change(x => useRunFile(x, true), null, true);
      again("cost-prices");
    };
    return fold("run-file", C.prices ? "Private prices from a file (in use in this window)" : noted ? "Private prices from a file (choose it again)" : "Private prices from a file",
      h("p", {}, "Prices that you type above are saved with the project. If yours must stay with you, keep them in a file: CHEPTA reads it in this window only and forgets it when you close or reload the page. The project notes only that a file was used. The prices are visible in the table and in what you download."),
      h("div", { class: "fa-in-actions" }, btn(C.prices ? "Choose another file…" : "Choose a file…", "cost-prices", () => input.click(), { ico: "file" }), input, C.prices ? btn("Forget the file", "cost-prices-forget", forget, { ico: "close" }) : null, h("a", { href: `${DOCS}COST_USE.md#private-prices-for-running-the-plant`, target: "_blank", rel: "noopener" }, "What the file must hold")),
      C.prices ? h("p", { role: "status", "data-fk": "cost-prices-read" }, h("b", {}, C.pricesName), ": in use. A price in it goes before the one typed here.") : null, C.pricesError ? h("p", { class: "fa-cost-wrong", role: "alert" }, C.pricesError) : null,
      !C.prices && noted ? h("p", { class: "fa-cost-note", role: "note", "data-fk": "cost-prices-again" }, "This project was last used with such a file. Choose it again to use it.") : null);
  }

  // ---------------------------------------------------------------- 8. the remarks and the files
  const unused = o.warnings.filter(w => ["STREAM_INSIDE", "PRODUCT_PRICE"].includes(w.code)), says = runRemarks(o);
  const after = C.prices ? " It holds the prices of your private file that were used." : "", name = ext => costFileName(title, ext).replace(/ - cost\./, ext === "csv" ? " - running cost." : " - cost.");
  return [top, way, o.capital && c.installed ? h("p", { class: "fa-cost-rests" }, op.plant_cost ? null : c.beside.text, " ", c.first_plant.text) : null, missing, make, table, energy(), mattersSection(o), rangesFold({ o, op, C, run, btn, fold, numberInput }), plantSays, ownerSection({ o, op, C, run, btn, field, numberInput }), tax ? taxPart() : null, values, more(), file(),
    ...unused.map(w => h("div", { class: "fa-cost-note", role: "note" }, `${plainText(w.message)} `, op.streams?.[w.id] ? btn(`Forget the price of ${w.id}`, `cost-forget-${w.id}`, () => run(x => setRun(x, ["streams", w.id], null), "cost-run-table"), { ico: "undo" }) : null)),
    says.length ? warning("", { title: says.length === 1 ? "Please note" : `Please note, ${says.length} remarks`, open: true, attrs: { role: "note", "data-fk": "cost-run-remarks" }, details: [h("ul", {}, ...says.map(x => h("li", {}, x)))] }) : null,
    h("div", {}, h("div", { class: "fa-in-actions" }, btn("Download Excel", "cost-run-xlsx", () => save(xlsx([...runSheets(o, { title }), ...costSheets(c, { title, version })]), name("xlsx"), XLSX_TYPE, after), { ico: "table", title: "The cost per kg, every cost line, and the machines" }),
      btn("Download CSV", "cost-run-csv", () => save(`\uFEFF${runCsvFile(o)}`, name("csv"), "text/csv;charset=utf-8", after), { ico: "download" })), h("p", { class: "fug-foot", "aria-live": "polite", "data-fk": "cost-saved" }, C.saved ?? ""))].filter(Boolean);
}
