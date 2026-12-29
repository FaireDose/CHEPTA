/**
 * "Running the plant", the second part of the Cost view, without the page (proposal 0032, steps C5 and C6): what the person sets for the operating cost
 * (the project's cost.operating), the price fields as they are typed, where a missing thing is given, and the files.
 *
 * Nothing is calculated here: every amount, cost and range is one of costFlowsheet's answer, its `operating` (src/cost/operating.js). Which units a price may
 * have is asked from the engine's own check, not listed a second time. No price is filled in: an official statistic counts only when the person picks it by name.
 * The person's private price file is handed over by the view and never stored.
 * A view (layer 6): it calls the layers below. Tested in test/cost-running.test.js.
 */
import DATA from "../data/operating-cost.json" with { type: "json" };
import { borderStreams, GROUPS, perKgText, yearText } from "../cost/operating.js";
import { limitsText, operatingCsv, reasonText, sizeRule, YEARS } from "../cost/operating-report.js";
import { startingTax } from "../cost/countries.js";
import { DEFAULTS, SHARES, checkOperating, checkOperatingPrices } from "../cost/operating-settings.js";
import { UNITS, namedPrice, sourceOf, suggestedPrices } from "../cost/prices.js";
import { degC, sig } from "../cost/sizes.js";
import { flowsheetSystem, normalizeFlowsheet } from "../flowsheet/document.js";
import { EXCHANGER_KINDS } from "../cost/machine.js";
import { AFTER_TAX_WORDS, NOT_AN_OFFER, plainText, tidy, typedNumber, utilitySide } from "./cost-logic.js";

const copy = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
export { GROUPS, perKgText, yearText };
/** The cost per kg and its range in words, with these digits. */
export const perKgWords = k => ({ text: `${k.at_least ? "at least " : ""}${perKgText(k.price)}`, range: k.range.map(perKgText).join(" to ") });

/** An amount with three figures; many kilograms are written in tonnes: 67,228,091 kg → "67,200 t". */
export function amountText(value, unit) {
  const tonnes = unit === "kg" && Math.abs(value) >= 1e4, v = tonnes ? value / 1000 : value;
  return `${Number(v.toPrecision(3)).toLocaleString("en-US", { maximumFractionDigits: 6 })} ${tonnes ? "t" : unit}`;
}
/** The groups of the cost lines as headings. */
export const GROUP_WORDS = { "raw materials": "Raw materials", waste: "Waste", "by-products": "By-products, an income", "leaves without a price": "Leaves the plant: sold or waste?", utilities: "Utilities", labour: "People", "plant upkeep": "Upkeep of the plant", "replaced parts": "Parts that are replaced", capital: "The plant itself" };
export const ROLE_WORDS = [["product", "Main product"], ["by-product", "By-product, sold"], ["waste", "Waste"]];
/** The starting values, in short; the engine's own text stands under the field. */
export const ASSUMED_WORDS = { hours_per_year: "Hours in a year", interest: "Interest", years: "Paid back over", working_capital: "Stocks and open bills", overhead: "Overhead on salaries", maintenance: "Maintenance", insurance: "Insurance and local tax" };
/** Is a starting value a share, shown in percent? Its unit in words. */
export function assumedUnit(a) {
  if (a.unit === "per year") return { percent: true, unit: "% a year" };
  if (a.unit.startsWith("share")) return { percent: true, unit: `%${a.unit.slice(5)}` };
  return { percent: false, unit: a.unit === "h/year" ? "hours" : a.unit };
}
export const words = id => String(id).replace(/-/g, " ");

// ---------------------------------------------------------------- what crosses the border

/** The streams that cross the plant's border, as the engine sees them: { id, name, direction, kg_h, components, mostly }. */
export function crossing({ flowsheet, userData = null, result }) {
  const doc = normalizeFlowsheet(flowsheet, userData);
  return borderStreams(doc, result, doc.components.length ? flowsheetSystem(doc, userData).MW : []).filter(s => s.kg_h > 0);
}
/** The steam levels that are bought, in the engine's order of lines: { id: "steam 111.9 °C", T_K }. */
export const steamLevels = o => [...new Map(o.utilities.uses.filter(u => u.utility === "steam").map(u => [`steam ${degC(u.T_K)}`, u.T_K])).entries()].map(([id, T_K]) => ({ id, T_K }));

// ---------------------------------------------------------------- the units and the official prices of a field

const accepted = new Map();
/** The units the engine takes for a price: `kind` is "stream", "product", "labour" or the name of a utility. The unit of the amount first. */
export function unitsFor(kind, first = null) {
  if (kind === "plant") return [""];
  if (!accepted.has(kind)) {
    const ask = p => (kind === "stream" ? { streams: { x: p } } : kind === "product" ? { product: { price: p } } : kind === "labour" ? { labour: { people: 1, hours_per_person: 1, ...p } } : { utilities: { [kind]: p } });
    accepted.set(kind, Object.keys(UNITS).filter(per => { try { checkOperating(ask({ price: 1, per, currency: "USD" })); return true; } catch { return false; } }));
  }
  const all = accepted.get(kind), f = first === "m³" ? "m3" : first;
  return all.includes(f) ? [f, ...all.filter(u => u !== f)] : all;
}
export const unitText = (currency, per) => `${currency === "EUR" ? "€" : "$"}${per ? `/${per === "m3" ? "m³" : per}` : ""}`;
/** The official statistics for a field, by publisher: [publisher, [{ id, text, ... }]]; [] where there is none. */
export function officialFor(kind) {
  const what = kind === "electricity sold" ? "electricity" : kind, by = new Map();
  for (const s of suggestedPrices().filter(x => x.what === what)) {
    const who = DATA.sources[s.source].citation.split(",")[0];
    by.set(who, [...(by.get(who) ?? []), { ...s, text: `${s.place}, ${s.year}: ${s.price} ${unitText(s.currency, s.per)}` }]);
  }
  return [...by];
}
export const official = id => { const s = namedPrice(id); return s ? { ...s, citation: sourceOf(s.source).citation, link: sourceOf(s.source).link } : null; };

// ---------------------------------------------------------------- a price as it is typed

const EXTRA = ["role", "of", "people", "hours_per_person", "T_K", "note"];
/** A saved price as the fields show it; `unit`: the unit offered first where nothing is saved. */
export function draftOf(saved, unit) {
  const s = saved ?? {}, q = s.suggested ? official(s.suggested) ?? {} : s, str = v => (v == null ? "" : String(v)), out = { price: str(q.price), unit: q.currency ? `${q.currency}|${q.per ?? ""}` : unit, low: str(s.low), high: str(s.high), year: s.suggested ? "" : str(s.year), suggested: s.suggested ?? "" };
  for (const k of EXTRA) if (s[k] != null) out[k] = k === "people" || k === "hours_per_person" ? String(s[k]) : s[k];
  return out;
}
/**
 * The price of a filled draft: { entry }, { wrong: [field, text] }, or { lacks: text } while something is still to be given.
 * `kind` as in unitsFor. The engine checks the entry afterwards.
 */
export function priceEntry(d, kind) {
  const num = {};
  for (const k of ["price", "low", "high", "year", "people", "hours_per_person"]) {
    if (k === "price" && d.suggested) continue;
    const v = typedNumber(d[k], { money: ["price", "low", "high"].includes(k) });
    if (v?.error) return { wrong: [k, v.error] };
    if (v != null) num[k] = v;
  }
  const [currency, per] = d.unit.split("|"), more = Object.fromEntries(EXTRA.filter(k => d[k] != null && d[k] !== "").map(k => [k, num[k] ?? d[k]]));
  if (kind === "labour") {
    if (num.people == null) return { lacks: "Give the number of people." };
    if (num.people === 0) return { entry: { people: 0 } };
  }
  if (kind === "out" && !d.role) return { lacks: "Say first whether it is sold or waste." };
  if (!d.suggested && num.price == null) return { lacks: kind === "labour" ? "Give what one person costs." : kind === "out" ? "Give its price, 0 if it costs nothing. Until then it is not counted." : null };
  const unit = d.suggested ? official(d.suggested)?.per : per;
  if (kind === "labour" && unit === "hour" && num.hours_per_person == null) return { lacks: "Give the hours that one person works in a year." };
  if (kind === "labour" && unit !== "hour") delete more.hours_per_person;
  const own = { price: num.price, ...(per ? { per } : {}), currency, ...Object.fromEntries(["year", "low", "high"].filter(k => num[k] != null).map(k => [k, num[k]])) };
  if (d.suggested) delete more.note;
  return { entry: { ...(d.suggested ? { suggested: d.suggested } : own), ...more } };
}

// ---------------------------------------------------------------- changes to cost.operating: each returns a new section, null when nothing is left

/** Put a value at a path of cost.operating; null takes it away. */
export function setRun(cost, path, value) {
  const c = copy(cost) ?? {}, last = path.at(-1);
  let o = (c.operating ??= {});
  for (const k of path.slice(0, -1)) o = (o[k] ??= {});
  if (value == null) delete o[last]; else o[last] = copy(value);
  return tidy(c);
}
/** A starting value of CHEPTA; the starting value itself is not written, so it stays CHEPTA's. */
export const setAssumed = (cost, key, value) => setRun(cost, SHARES.includes(key) ? ["shares", key] : [key], value === (DEFAULTS[key] ?? 0) ? null : value);

/** Simple or with tax and building time. The simple method is not written: it is what the calculation takes. What was set for the tax stays for later. */
export const setMethod = (cost, method) => setRun(cost, ["method"], method === "simple" ? null : method);
/** The starting values of the country that is chosen. */
export const taxStart = cost => startingTax(cost?.operating?.country ?? "US");
/** The country of the starting values. The United States are not written; nothing that was typed changes. */
export function setCountry(cost, country) {
  const a = cost?.operating?.after_tax, start = taxStart(cost), change = x => setRun(x, ["country"], country === "US" ? null : country);
  // years and way of the write-off belong together: when one was chosen, both stay as they were seen
  return a?.depreciation == null && a?.depreciation_years == null ? change(cost) : change(setRun(cost, ["after_tax"], { ...a, depreciation: a.depreciation ?? start.depreciation, depreciation_years: a.depreciation_years ?? start.depreciation_years }));
}
/** A setting for income tax and building time; CHEPTA's own value is not written. */
export const setAfterTax = (cost, key, value) => setRun(cost, ["after_tax", key], JSON.stringify(value) === JSON.stringify(taxStart(cost)[key]) || (["loan", "steam_plant"].includes(key) && value === 0) ? null : value);
/** How the plant is written off: a period of the US schedule, "straight" for equal amounts or "falling". The way is written with its years, unless both are the country's own. */
export function setDepreciation(cost, choice) {
  const { depreciation, depreciation_years, steam_plant, ...rest } = cost?.operating?.after_tax ?? {}, start = taxStart(cost), way = { straight: "straight line", falling: "falling" }[choice] ?? "US";
  // from one way in equal or falling amounts to the other the years stay; the US schedule brings its own
  const years = way === "US" ? Number(choice) : depreciation_years ?? (start.depreciation === "US" ? null : start.depreciation_years), own = way === start.depreciation && (years == null || years === start.depreciation_years);
  return setRun(cost, ["after_tax"], { ...rest, ...(way === "US" && steam_plant != null ? { steam_plant } : {}), ...(own ? {} : { ...(way === start.depreciation ? {} : { depreciation: way }), ...(years == null || years === start.depreciation_years ? {} : { depreciation_years: years }) }) });
}
/** "8; 60; 32" → [0.08, 0.6, 0.32]; null when empty; { error } when it is no list of numbers. */
export function buildingShares(text) {
  const parts = text.split(/\s*;\s*|\s+/).filter(Boolean).map(x => typedNumber(x.replace(/%$/, "")));
  const wrong = parts.find(x => x?.error);
  return wrong ? { error: "Give percentages with ; between them, such as 8; 60; 32." } : parts.length ? parts.map(x => +(x / 100).toPrecision(12)) : null;
}

/**
 * Choose the main product. What was said of a stream stays with it: the selling price of the former product becomes the price of a by-product, and the price of a
 * by-product that is now the product its selling price. The price of a waste is dropped: it says nothing about a product.
 * `now`: the stream that is the product at the moment (the engine takes the only one that leaves without being told). `id` null: none chosen.
 */
export function setProduct(cost, id, now = null) {
  const c = copy(cost) ?? {}, o = (c.operating ??= {}), before = o.product ?? {}, was = before.stream ?? now;
  if (was === id) return tidy(cost);
  const mine = o.streams?.[id], next = {};
  if (before.price && was != null) (o.streams ??= {})[was] = { ...before.price, role: "by-product", ...(before.component ? { of: before.component } : {}) };
  if (id != null) {
    next.stream = id;
    if (mine?.role === "by-product") { const { role, of, ...price } = mine; if (unitsFor("product").includes(price.per)) next.price = price; if (of) next.component = of; }
    if (o.streams) delete o.streams[id];
  }
  o.product = next;
  return tidy(c);
}
/** Say what a stream that leaves is: "product", "by-product" or "waste". A role without a price cannot be saved: null then. */
export function setRole(cost, id, role, now = null) {
  if (role === "product") return setProduct(cost, id, now);
  const c = (cost?.operating?.product?.stream ?? now) === id ? setProduct(cost, null, now) : copy(cost), s = c?.operating?.streams?.[id];
  // what it is sold for is not what its disposal costs
  if ((cost?.operating?.product?.stream ?? now) === id && role === "waste") return s ? setRun(c, ["streams", id], null) : c;
  return s ? setRun(c, ["streams", id], { ...s, role }) : c;
}

/** The saved price that a steam level pays: one price for all, or the lowest priced level that is hot enough (as the engine takes it). { entry, own } */
export function steamEntry(saved, T_K) {
  if (!Array.isArray(saved)) return { entry: saved ?? null, own: true };
  const entry = [...saved].sort((a, b) => a.T_K - b.T_K).find(x => x.T_K >= T_K - 0.05) ?? null;
  return { entry, own: entry != null && Math.abs(entry.T_K - T_K) <= 0.05 };
}
/** Set the price of one steam level. `each`: every level has its own; else one price for all steam. */
export function setSteam(cost, T_K, entry, each) {
  const now = cost?.operating?.utilities?.steam, list = Array.isArray(now) ? now.filter(x => Math.abs(x.T_K - T_K) > 0.05) : [];
  if (!each) { const { T_K: _, ...one } = entry ?? {}; return setRun(cost, ["utilities", "steam"], entry ? one : null); }
  const next = entry ? [...list, { ...entry, T_K }].sort((a, b) => a.T_K - b.T_K) : list;
  return setRun(cost, ["utilities", "steam"], next.length ? next : null);
}
/** One price for all steam becomes one for each level, with the same number to start from. */
export const splitSteam = (cost, levels) => { const p = cost?.operating?.utilities?.steam; return p && !Array.isArray(p) ? setRun(cost, ["utilities", "steam"], levels.map(l => ({ ...p, T_K: l.T_K })).sort((a, b) => a.T_K - b.T_K)) : cost; };

/** That a file with private prices is used: the note only, never a price. */
export function useRunFile(cost, on) { const c = copy(cost) ?? {}; if (on) c.operating_price_file = { used: true }; else delete c.operating_price_file; return tidy(c); }
/** The person's private prices for the operating cost, as `chepta cost --operating-prices` takes them; throws with what is wrong. */
export function readRunFile(text) {
  let p;
  try { p = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { throw new Error("The file is not JSON text. See what it must hold."); }
  checkOperating(checkOperatingPrices(p) ?? {}, "Your price file");
  return p;
}

// ---------------------------------------------------------------- what is missing

/**
 * The missing things of the answer in groups a person can work through: { key, text, items: [{ id, text, go }] }. `go` says where it is given:
 * ["product"], ["stream", id], ["utility", name], ["people"], ["machine", id, field?], ["efficiency"], ["steam-from"], ["plant"], or null.
 */
export function missingGroups(o, machines = [], result = null) {
  const groups = [], put = (key, text, item) => { let g = groups.find(x => x.key === key); if (!g) groups.push(g = { key, text, items: [] }); if (item && !g.items.some(x => x.id === item.id)) g.items.push(item); };
  /** The field of a machine that a missing power or utility is given in, by what the machine is. */
  const fieldOf = (what, m) => (!m ? null : what.what === "power" ? (!m.simulated ? "power_kW" : ["compressor", "blower"].includes(m.kind) ? "driver" : null)
    : what.what === "utility" && EXCHANGER_KINDS.includes(m.kind) ? { 1: "steam_K", "-1": "coolant_K" }[utilitySide(m, o, result)] ?? null : null);
  const known = id => machines.some(m => m.id === id);
  for (const m of o.missing) {
    if (m.what === "product") put("product", m.id == null ? "The main product:" : plainText(m.text), { id: "product", text: "choose it", go: ["product"] });
    else if (m.what === "price" && m.give.startsWith("streams.")) {
      const leaves = m.effect === "unknown";
      put(leaves ? "leaves" : "price", leaves ? "Sold or waste, and at which price:" : "The price of", { id: m.id, text: m.id, go: ["stream", m.id] });
    } else if (m.what === "price") put("price", "The price of", { id: m.id, text: m.id, go: ["utility", m.id] });
    else if (m.what === "labour") put("labour", "The people:", { id: "labour", text: "how many, and what one costs", go: ["people"] });
    else if (m.what === "machine") put("machine", "The price of the machines", { id: m.id, text: m.id, go: known(m.id) ? ["machine", m.id] : null });
    else if (m.what === "replaced") put(`replaced-${m.id}`, plainText(m.text), { id: `replaced-${m.id}`, text: "Give it", go: ["replaced", m.id] });
    else if (m.what === "plant") put("plant", "What the plant costs:", { id: "plant", text: "give your own installed plant cost, or the prices of its machines", go: ["plant"] });
    else {
      const f = /\.(?:size|assume)\.([A-Za-z_0-9]+)/.exec(m.give)?.[1] ?? fieldOf(m, machines.find(x => x.id === m.id));
      const go = m.give === "fired_heater_efficiency" ? ["efficiency"] : /^raise_steam/.test(m.give) ? ["steam-from"] : known(m.id) ? ["machine", m.id, ...(f ? [f] : [])] : null;
      put(`${m.what}-${m.id}`, plainText(m.text), go && { id: m.id, text: m.give === "fired_heater_efficiency" ? "Give it" : `Give it at ${m.id}`, go });
    }
  }
  const order = ["product", "price", "leaves", "labour"], at = g => { const i = order.indexOf(g.key); return i < 0 ? order.length : i; };
  return groups.map((g, i) => [g, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(([g]) => g);
}
/** What may still be sold, in words: "before any income from S4"; null where nothing is open. */
export function openIncome(o) { const ids = o.missing.filter(m => m.effect !== "raises").map(m => m.id); return ids.length ? `before any income from ${ids.join(", ")}` : null; }
/** The operating time of a year of 365 days, in percent. The project keeps the hours. */
const YEAR_HOURS = 8760;
export const timePercent = hours => +(100 * hours / YEAR_HOURS).toFixed(2);
export const hoursOf = percent => +(percent * YEAR_HOURS / 100).toPrecision(12);
const upperFirst = t => t.charAt(0).toUpperCase() + t.slice(1);
/**
 * The answer as one table: each part of the cost by year and by kilogram, the total, its lowest and highest value. With the method "after tax" one row holds what tax, building time
 * and start-up add, so that the total is the cost per kg after tax. → { rows: [{ what, year, kg, share, kind }] }; kind: null, "sum" or "range".
 */
export function summaryRows(o) {
  if (!o.lines.some(l => l.cost_year != null)) return [];
  const k = o.cost_per_kg, taxed = o.after_tax?.cost_per_kg, y = o.year_total, amount = taxed && k ? y.price / k.price : null, total = taxed ? taxed.price * amount : y.price, range = taxed ? taxed.range.map(x => x * amount) : y.range;
  const row = (what, year, kg, kind = null) => ({ what, year, kg, share: kind || !total ? null : year / total, kind });
  return [...GROUPS.filter(g => o.lines.some(l => l.group === g && l.cost_year != null)).map(g => row(GROUP_WORDS[g], o.groups[g], k ? o.groups[g] / y.price * k.price : null)),
    ...(taxed ? [row("Tax and building time", total - y.price, taxed.price - k.price)] : []),
    row(o.missing.length ? "Total, at least" : "Total", total, (taxed ?? k)?.price ?? null, "sum"), ...["Lowest", "Highest"].map((what, i) => ({ what, year: range[i], kg: (taxed ?? k)?.range[i] ?? null, share: null, kind: "range" }))];
}
/** Numbers of one column, whose unit is in its header: dollars a year with three figures, and dollars per kg with the same decimals in every row, enough for three figures of the total. */
export const yearCell = v => { const x = Number(v.toPrecision(3)); return `${x < 0 ? "−" : ""}${Math.abs(x).toLocaleString("en-US", { maximumFractionDigits: 0 })}`; };
export function kgCell(v, total) {
  const places = Math.min(8, Math.max(2, 2 - Math.floor(Math.log10(Math.abs(total) || 1)))), t = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places });
  return v && !/[1-9]/.test(t) ? `< ${(10 ** -places).toFixed(places)}` : `${v < 0 ? "−" : ""}${t}`;
}
/** What matters most as table rows: the thing, its low and high value, and what each does to the cost. */
export const matterRows = o => felt(o).map(m => { const at = m.what.lastIndexOf(", "), hours = m.key === "hours"; return { what: hours ? "Operating time" : upperFirst(m.what.slice(0, at)), from: hours ? `${m.what.slice(at + 2)} hours` : m.what.slice(at + 2), low: signed(m.low.percent), high: signed(m.high.percent), why: reasonText(m) }; });
/** The payback in a sentence. */
export const paybackText = p => (p.payback_years == null ? "The income does not cover the running cost, so the plant never pays itself back." : `The plant pays itself back in ${p.npv.at_most ? "at least " : ""}${sig(p.payback_years, 2)} years.`);
/** What moves the result, without what nobody would notice. */
export const felt = o => o.matters.filter(m => Math.abs(m.percent) >= 0.05);
export const signed = (x, digits = 1) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(digits)} %`;
/** What the answer says beside its numbers, without what the view shows elsewhere. */
export const runRemarks = o => [...o.notes, ...o.warnings.filter(w => !["STREAM_INSIDE", "PRODUCT_PRICE", "OWN_FILE", "AFTER_TAX_NOT_USED", "COUNTRY_NOT_USED"].includes(w.code)).map(w => w.message)].map(plainText);

// ---------------------------------------------------------------- files

const LIMITS = limitsText;
/** The operating cost as CSV: a line per cost (src/cost/operating-report.js), then the totals and what they are. */
export function runCsvFile(o) {
  const q = v => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v), line = (...v) => v.map(x => q(String(x ?? ""))).join(",");
  return `${operatingCsv(o)}\r\n${[line("What", "Result", "Range"),
    ...(o.cost_per_kg ? [line(`Cost per kg of ${o.product.name}`, `${perKgWords(o.cost_per_kg).text} per kg${openIncome(o) ? `, ${openIncome(o)}` : ""}`, perKgWords(o.cost_per_kg).range)] : []),
    ...(o.after_tax?.cost_per_kg ? [line("The same with tax and building time", `${perKgWords(o.after_tax.cost_per_kg).text} per kg`, perKgWords(o.after_tax.cost_per_kg).range)] : []),
    line("Cost of a year", o.year_total.text, o.year_total.range_text), ...(o.profit ? [line(o.profit.text)] : []), ...(o.after_tax?.profit ? [line(o.after_tax.profit.text)] : []),
    ...(o.missing.length ? [line(`Not complete, missing: ${o.missing.map(m => m.id ?? m.what).join(" / ")}`)] : []), line(NOT_AN_OFFER, LIMITS(o))].join("\r\n")}\r\n`;
}
/** The sheets of the operating cost for the Excel file: "Cost per kg" and "Cost lines". Values only. */
export function runSheets(o, { title = null } = {}) {
  const b = v => ({ v, s: "bold" }), money = v => (v == null ? null : Math.abs(v) >= 100 ? Math.round(v) : +v.toPrecision(3)), kg = v => (v == null ? null : +v.toPrecision(4)), k = o.cost_per_kg, y = o.year_total, p = o.profit, a = o.after_tax;
  const least = o.missing.length ? ", not complete (see below)" : "";
  const first = [
    [{ v: title ? `Running the plant: ${title}` : "Running the plant", s: "head" }], [b(NOT_AN_OFFER)], [LIMITS(o)], [],
    [b(""), b("Result"), b("Low"), b("High")],
    k ? [`Cost per kg of ${o.product.name}, $${least}`, kg(k.price), ...k.range.map(kg)] : ["Cost per kg: the main product is not known, or nothing has a price"],
    ...(a?.cost_per_kg ? [[`The same with tax and building time, $${least}`, kg(a.cost_per_kg.price), ...a.cost_per_kg.range.map(kg)]] : []),
    [`Cost of a year, $${least}`, money(y.price), ...y.range.map(money)],
    ...(o.product ? [["Product, t a year", kg(o.product.t_year)]] : []),
    ...(o.capital ? [["Installed plant, $", money(o.capital.price), ...o.capital.range.map(money)], ["The installed plant is from", o.capital.from]] : []),
    ...(p ? [["Sold at", p.product_price.text], [`Net present value, $${p.npv.at_most ? ", at most" : ""}`, money(p.npv.price), ...p.npv.range.map(money)], ["Payback, years", p.payback_years == null ? "never: the income does not cover the running cost" : +p.payback_years.toPrecision(2)]] : []), [],
    ...(a?.profit ? [["Net present value after tax, $", money(a.profit.npv.price), ...a.profit.npv.range.map(money)], ["Return after tax, % a year", a.profit.return_per_year == null ? "none: the income never pays the plant back" : +(100 * a.profit.return_per_year).toPrecision(3)], []] : []),
    ...(a?.steps.length ? [[b("What each part adds, one after the other"), b("Per kg, $"), b("Adds, $")], ...a.steps.map(s => [s.text, kg(s.per_kg), kg(s.adds)]), [`Written off for the tax: ${a.depreciation}`], []] : []),
    ...(o.missing.length ? [[b("Missing")], ...o.missing.map(m => [plainText(m.text)]), []] : []),
    [b("Starting values"), b("Value"), b("Unit"), b("Whose")], ["Operating time", timePercent(o.hours_per_year), "% of the year", "from the hours in a year"], ...o.assumptions.map(a => { const u = assumedUnit(a); return [ASSUMED_WORDS[a.key] ?? a.text, +(u.percent ? 100 * a.value : a.value).toPrecision(6), u.unit, a.yours ? "yours" : `CHEPTA's, ${a.source}`]; }), ...(a?.assumptions ?? []).map(x => [AFTER_TAX_WORDS[x.key][0], [x.value].flat().map(v => +(v * AFTER_TAX_WORDS[x.key][2]).toPrecision(6)).join("; "), AFTER_TAX_WORDS[x.key][1], x.yours ? "yours" : `CHEPTA's, ${x.source}`]), [],
    ...(felt(o).length ? [[b(`What matters most: the ${o.after_tax ? "simple " : ""}cost changes by, %`), b("At the low value"), b("At the high value"), b("Why these values")], ...felt(o).map(m => [m.what, +m.low.percent.toFixed(1), +m.high.percent.toFixed(1), reasonText(m)]), [sizeRule(o)], []] : []), [o.owner.text], [],
    ...(runRemarks(o).length ? [[b("Please note")], ...runRemarks(o).map(t => [t])] : []),
  ];
  const head = ["Group", "What", "Amount per hour", "Unit", "Amount per year", "Unit", "Price", "Where the price is from", "Cost per year, $", "Low, $", "High, $", "Per kg of product, $", "Share", "How"];
  const rows = o.lines.map(l => [GROUP_WORDS[l.group], l.name, kg(l.amount?.value), l.amount?.unit ?? "", kg(l.amount?.per_year), l.amount?.year_unit ?? "", l.price?.text ?? (l.status === "priced" ? "" : l.status), l.price?.how ?? "", money(l.cost_year), money(l.range?.[0]), money(l.range?.[1]), kg(l.per_kg), l.share == null ? null : +l.share.toFixed(3), l.how ?? ""]);
  return [{ name: "Cost per kg", cols: [62, 18, 24, 34], rows: first }, { name: "Cost lines", cols: [26, 34, 12, 8, 14, 8, 14, 44, 16, 14, 14, 14, 9, 50], freeze: [2, 2], rows: [[NOT_AN_OFFER], head.map(b), ...rows] },
    ...(a?.cost_per_kg ? [{ name: "Year by year", cols: YEARS.map(() => 18), freeze: [2, 1], rows: [["The money of every year at the cost per kg after tax. Year 0 is the last year of building."], YEARS.map(([k]) => b(k.replace(/_USD$/, ", $").replace(/_kg$/, ", kg").replace(/_/g, " "))), ...a.years.map(y => YEARS.map(([, f]) => { const v = f(y); return v == null ? null : Math.round(v); }))] }] : [])];
}
