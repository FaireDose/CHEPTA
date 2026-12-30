/**
 * "Steam, cooling water and refrigeration" on the Energy page, without its page (proposal 0031, step A4; docs/ENERGY_USE.md): the list of the site's utilities as
 * it is typed, and the engine's answer (src/cost/heat-utilities.js) as rows. Nothing is calculated here a second time.
 *
 * DOM-free (tested in test/heat-utilities.test.js). A view helper (layer 6).
 */
import { coolant, heatUtilities, pricedLevels, usualLevels } from "../cost/heat-utilities.js";
import { missingWords } from "../cost/heat-utilities-report.js";
import { yearText } from "../cost/operating.js";
import { namedPrice, readPrice } from "../cost/prices.js";
import { kwFormat } from "./energy-logic.js";
import { unitText } from "./cost-running-logic.js";

/** The site's utilities with their prices, for one state of the page: null without a list. `answer(targets, design)` → heatUtilities. Throws what the engine refuses. */
export function siteOf({ settings, cost = null, prices = null }) {
  if (!settings?.utilities?.length) return null;
  const o = { utilities: settings.utilities, operating: cost?.operating ?? null, operating_prices: prices, assumptions: cost?.assumptions ?? {} }, levels = pricedLevels(o.utilities, o);
  return { levels, answer: (t, design = null) => heatUtilities(t, { levels, operating: o.operating, operating_prices: prices, ...(design ? { design } : {}) }) };
}

// ---------------------------------------------------------------- the list, changed: each returns new settings, null when nothing is left

const list = s => s?.utilities ?? [], put = (s, utilities) => { const { utilities: _old, ...rest } = s ?? {}, next = utilities?.length ? { ...rest, utilities } : rest; return Object.keys(next).length ? next : null; };
export const startUtilities = (s, assumptions) => put(s, usualLevels(assumptions));
/** Back to one kind of heating and one of cooling. A heater of the design that names a utility forgets it. */
export function noUtilities(s) {
  const out = put(s, null);
  return out?.network ? { ...out, network: { ...out.network, exchangers: out.network.exchangers.map(({ level: _l, ...x }) => x) } } : out;
}
export function dropUtility(s, id) {
  const left = list(s).filter(l => l.id !== id);
  if (!left.length) return noUtilities(s);
  const out = put(s, left);
  return out.network ? { ...out, network: { ...out.network, exchangers: out.network.exchangers.map(({ level, ...x }) => (level != null && level !== id ? { ...x, level } : x)) } } : out;
}
/** One utility with other values; null takes a value away. */
export const changeUtility = (s, id, patch) => put(s, list(s).map(l => (l.id === id ? Object.fromEntries(Object.entries({ ...l, ...patch }).filter(([, v]) => v != null)) : l)));

/** What can be added: [key, name]. */
export const KINDS = [["steam", "Steam"], ["made", "Steam made by the plant"], ["fuel", "Fired heater"], ["electricity", "Electric heater"], ["oil", "Hot oil or hot water"], ["cooling water", "Cooling water"], ["chilled water", "Chilled water"], ["brine", "Refrigeration"]];
const NAME = Object.fromEntries(KINDS), NAMED = { oil: "Hot oil", made: "Own steam" };
/** One utility more, with values to start from. Hot oil starts 10 K above what the plant and its smallest difference ask for. */
export function addUtility(s, kind, { assumptions = {}, t }) {
  const taken = new Set(list(s).map(l => l.id)), base = NAMED[kind] ?? NAME[kind];
  let id = base; for (let i = 2; taken.has(id); i++) id = `${base} ${i}`;
  const gas = { from: "fuel", gives: usualLevels().find(l => l.utility === "steam").price.gives }, usual = usualLevels().filter(l => l.utility === "steam"), free = usual.find(l => !list(s).some(q => q.P_kPa === l.P_kPa && !q.made)) ?? usual.at(-1);
  const hot = Math.round(Math.max(...t.streams.filter(x => x.included && x.kind === "cold").flatMap(x => x.segments.flatMap(g => [g.T_from_K, g.T_to_K])), 300) + t.dTmin_K + 10 - 273.15) + 273.15;
  const more = kind === "steam" ? { utility: "steam", P_kPa: free.P_kPa, price: gas } : kind === "made" ? { utility: "steam", made: true, P_kPa: usual[0].P_kPa, price: gas } : kind === "oil" ? { utility: "own fluid", T_in_K: +(hot + 20).toFixed(2), T_out_K: +hot.toFixed(2), price: gas } : ["fuel", "electricity"].includes(kind) ? { utility: kind } : { utility: kind, ...coolant(kind, assumptions) };
  return { settings: put(s, [...list(s), { id, ...more }]), id };
}

// ---------------------------------------------------------------- a price as it is typed

const PER = { steam: ["t", "GJ"], "cooling water": ["m3", "GJ"], "chilled water": ["m3", "GJ"], "hot water": ["m3", "GJ"], fuel: [], electricity: [] };
/**
 * The ways to give the price of an entry: [{ key, label }]. "" is no price of its own. "fuel" and "electricity": made from it, the number is then its efficiency
 * in % (heat) or the kW of cold from 1 kW.
 */
export function priceWays(l, operating = null) {
  const U = operating?.utilities ?? {}, there = ["fuel", "electricity"].includes(l.utility) ? null : U[l.utility], money = (PER[l.utility] ?? ["GJ"]).flatMap(per => ["USD", "EUR"].map(c => ({ key: `${c}|${per}`, label: unitText(c, per) })));
  const heats = !["cooling water", "chilled water", "brine"].includes(l.utility) && !(l.utility === "own fluid" && l.T_out_K > l.T_in_K);
  const made = l.utility === "fuel" ? [{ key: "fuel", label: "% of gas" }] : l.utility === "electricity" ? [{ key: "electricity", label: "% of electricity" }] : heats ? [{ key: "fuel", label: "% from gas" }] : [{ key: "electricity", label: "kW per kW power" }];
  const own = wayOf(l), out = [...(there ? [{ key: "", label: "as on the Cost page" }] : []), ...money, ...made];
  if (own && !out.some(w => w.key === own)) out.push({ key: own, label: own === "named" ? "as in the file" : unitText(...own.split("|")) });
  return out;
}
/** The way that is saved; null: no price. */
export const wayOf = l => (!l.price ? null : l.price.from ?? (l.price.suggested ? "named" : `${l.price.currency}|${l.price.per}`));
const percent = (l, way) => way === "fuel" || (way === "electricity" && l.utility === "electricity");
/** The number in the field. */
export const priceShown = l => { const p = l.price, v = p?.from ? p.gives : p?.suggested ? namedPrice(p.suggested)?.price : p?.price; return v == null ? "" : String(+(percent(l, wayOf(l)) ? 100 * v : v).toPrecision(6)); };
/** The price of a way and a number: the entry to save, null for none. Throws BAD_INPUT in plain words. */
export function typedPrice(l, way, v) {
  if (!way) return null;
  if (["fuel", "electricity"].includes(way)) return v == null ? { from: way } : { from: way, gives: percent(l, way) ? v / 100 : v };
  if (v == null) return null;
  const [currency, per] = way.split("|"), p = { price: v, per, currency };
  readPrice(p, l.id);
  return p;
}

/** The energy prices that the list asks for: ["fuel", "electricity"]. */
export const energyNeeded = settings => ["fuel", "electricity"].filter(k => list(settings).some(l => l.price?.from === k || (l.utility === k)));
/** The prices of an energy to choose from: [{ id, text }], United States and Germany, and what is set now with another name. */
export function energyChoices(kind, now) {
  const ids = kind === "fuel" ? ["gas-us-2025", "gas-de-2025"] : ["electricity-us-2025", "electricity-de-2025"], all = now?.suggested && !ids.includes(now.suggested) ? [...ids, now.suggested] : ids;
  return all.map(id => { const s = namedPrice(id); return s ? { id, text: `${s.place.split(",")[0]}, ${s.year}: ${s.price} ${unitText(s.currency, s.per)}` } : null; }).filter(Boolean);
}

// ---------------------------------------------------------------- the answer

/** Dollars a year for a cell, three figures; "no price" where it is missing. */
export const yearCell = (l, kW = l.kW) => (!(kW > 0) ? "–" : l.cost_year == null ? "no price" : dollars(l.cost_year));
export const dollars = v => { const x = Number(v.toPrecision(3)); return `${x < 0 ? "−" : ""}${Math.abs(x).toLocaleString("en-US", { maximumFractionDigits: 0 })}`; };
const WORDS = { today: "Today", one: "Least, one hot and one cold", least: "Least, all utilities", design: "With your design" };
/** The comparison: { heads, rows: [[name, ...kW]], cost: [...] } as text; the design only when there is one. */
export function compareRows(u, withDesign) {
  const keys = ["today", "one", "least", ...(withDesign ? ["design"] : [])].filter(k => u.compare[k]), used = u.levels.filter(l => keys.some(k => u.compare[k].by_level[l.id] > 0)), kw = kwFormat(keys.flatMap(k => [...Object.values(u.compare[k].by_level), u.compare[k].not_served_kW]));
  const rows = used.map(l => [l.id, ...keys.map(k => { const v = kw(u.compare[k].by_level[l.id] ?? 0); return Number(v.replace(/,/g, "")) > 0 ? v : "–"; })]);
  if (keys.some(k => u.compare[k].not_served_kW > 0)) rows.push(["No utility fits", ...keys.map(k => (u.compare[k].not_served_kW > 0 ? kw(u.compare[k].not_served_kW) : "–"))]);
  return { heads: keys.map(k => WORDS[k]), rows, cost: keys.map(k => (u.compare[k].cost_year == null ? "–" : dollars(u.compare[k].cost_year))) };
}
/** The first line of the part. */
export function costLine(u) {
  const c = u.compare;
  if (c.today?.cost_year != null && c.least.cost_year != null) return c.today.cost_year > c.least.cost_year * (1 + 1e-9) ? `Heating and cooling cost ${yearText(c.today.cost_year)} a year today and ${yearText(c.least.cost_year)} at the least` : `Heating and cooling cost ${yearText(c.today.cost_year)} a year`;
  return "The least amount of each utility";
}
/** What cannot be served, each with its reason. */
export const unserved = u => [...u.notes.filter(n => /cannot be served|has no utility for/.test(n)), ...(u.today ?? []).filter(d => d.level == null).map(d => `${d.id}: ${d.level_why}`)];
export const remarksOf = u => u.notes.filter(n => !/cannot be served|has no utility for/.test(n));
export { missingWords };

/** The tables for Excel and the page to print: { name, columns, rows } as heat-network-logic.js has them. */
export function utilityTables(u, { T, unit }, withDesign) {
  const c = compareRows(u, withDesign), keys = ["today", "one", "least", ...(withDesign ? ["design"] : [])].filter(k => u.compare[k]);
  return [{ name: "Utilities", columns: [{ label: "Utility", unit: "" }, { label: "Pressure (absolute)", unit: "bar" }, { label: "In", unit }, { label: "Out", unit }, { label: "Least needed", unit: "kW" }, { label: "Price", unit: "" }, { label: "Per year", unit: "$" }],
    rows: u.levels.map(l => [l.id, l.P_kPa != null ? l.P_kPa / 100 : null, T(l.T_in_K), T(l.T_out_K), l.kW, l.price?.text ?? null, l.cost_year]) },
  { name: "Cost of the utilities", columns: [{ label: "", unit: "" }, ...c.heads.map(label => ({ label, unit: "kW" }))], rows: [...u.levels.map(l => [l.id, ...keys.map(k => u.compare[k].by_level[l.id] ?? 0)]), ["No utility fits", ...keys.map(k => u.compare[k].not_served_kW)], ["Cost per year, $", ...keys.map(k => u.compare[k].cost_year)]] }];
}
