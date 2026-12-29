/**
 * What a user sets for the operating cost (src/cost/operating.js): the fields, their check and how two sets are laid over each other. The project's cost
 * section keeps them under "operating" (section.js; format 15). docs/models/cost.md, "The settings of the operating cost".
 *
 *   { "hours_per_year": 8000, "product": { "stream": "S4", "component": "ethanol", "price": { ... } },
 *     "streams": { "S1": { "price": 0.5, "per": "kg", "currency": "USD", "of": "ethanol" }, "S5": { "price": 40, "per": "t", "currency": "EUR", "role": "waste" } },
 *     "utilities": { "electricity": { "suggested": "electricity-us-2025" }, "steam": { ... }, "cooling water": { ... } },
 *     "labour": { "people": 10, "price": 50000, "per": "year", "currency": "USD" }, "shares": { "maintenance": 0.03 }, "interest": 0.1, "years": 20, ... }
 *
 * shares.owner: the owner's costs (start-up, spare parts, first fill, fees) as a share of the plant, 0 until the user gives it. replaced: replaced.js. ranges: matters.js.
 */
import DATA from "../data/operating-cost.json" with { type: "json" };
import { fail } from "../util/errors.js";
import { capitalRecoveryFactor } from "./economics.js";
import { checkRanges } from "./matters.js";
import { readPrice } from "./prices.js";
import { checkReplaced } from "./replaced.js";

/** The utilities of utilities.js, by name. */
export const WATERS = Object.freeze(["cooling water", "chilled water", "hot water"]);
export const UTILITIES = Object.freeze(["electricity", "steam", ...WATERS, "brine", "own fluid", "fuel"]);
export const DEFAULTS = Object.freeze(Object.fromEntries(Object.entries(DATA.defaults).map(([k, d]) => [k, d.value])));
export const ROLES = Object.freeze(["raw material", "by-product", "waste"]);
export const SHARES = Object.freeze(["overhead", "maintenance", "insurance", "supervision", "administration", "owner"]);
export const OPERATING_SETTINGS = Object.freeze(["hours_per_year", "product", "streams", "utilities", "labour", "shares", "interest", "years", "working_capital", "plant_cost", "replaced", "ranges", "fired_heater_efficiency", "raise_steam", "sell_power"]);
const PRICE_KEYS = ["product", "streams", "utilities", "labour"], HOURS = 8760;
const DIMENSIONS = { electricity: ["GJ"], "electricity sold": ["GJ"], steam: ["kg", "GJ"], "cooling water": ["m3", "kg", "GJ"], "chilled water": ["m3", "kg", "GJ"], "hot water": ["m3", "kg", "GJ"], brine: ["GJ"], "own fluid": ["GJ"], fuel: ["GJ"] };

const isObj = v => v != null && typeof v === "object" && !Array.isArray(v), number = v => typeof v === "number" && Number.isFinite(v);
const copy = v => JSON.parse(JSON.stringify(v));

// ------------------------------------------------------------ what the user sets
/** Check the settings; throws BAD_INPUT naming the field. Returns a copy, null when there are none. */
export function checkOperating(o, who = "operating") {
  if (o == null) return null;
  const bad = m => fail("BAD_INPUT", `${who}: ${m}`), known = (v, keys, where) => { if (!isObj(v)) throw bad(`${where} must be an object.`); const x = Object.keys(v).find(k => !keys.includes(k)); if (x) throw bad(`${where}: unknown field "${x}". Known: ${keys.join(", ")}.`); };
  const share = (v, where, most = 1) => { if (v != null && !(number(v) && v >= 0 && v <= most)) throw bad(`${where} is a share from 0 to ${most} (got ${JSON.stringify(v)}).`); };
  if (!isObj(o)) throw bad("the settings must be an object.");
  known(o, OPERATING_SETTINGS, "the settings");
  if (o.hours_per_year != null && !(number(o.hours_per_year) && o.hours_per_year > 0 && o.hours_per_year <= HOURS)) throw bad(`hours_per_year must be above 0 and at most ${HOURS} (got ${JSON.stringify(o.hours_per_year)}).`);
  if (o.product != null) {
    known(o.product, ["stream", "component", "price"], "product");
    for (const k of ["stream", "component"]) if (o.product[k] != null && typeof o.product[k] !== "string") throw bad(`product.${k} must be text.`);
    if (o.product.price != null) readPrice(o.product.price, `${who}, product.price`, { takes: ["kg"] });
  }
  if (o.streams != null) {
    if (!isObj(o.streams)) throw bad("streams must be an object: { \"<id of a stream>\": { price, per, currency } }.");
    for (const [id, p] of Object.entries(o.streams)) {
      if (isObj(p) && p.role != null && !ROLES.includes(p.role)) throw bad(`streams, ${id}: role is ${ROLES.map(r => `"${r}"`).join(", ")} (got ${JSON.stringify(p.role)}).`);
      if (isObj(p) && p.of != null && typeof p.of !== "string") throw bad(`streams, ${id}: "of" is the component that the price is for.`);
      readPrice(p, `${who}, streams, ${id}`, { takes: ["kg", "kmol"], what: "stream", extra: ["role", "of"] });
    }
  }
  if (o.utilities != null) {
    known(o.utilities, [...UTILITIES, "electricity sold"], "utilities");
    for (const [k, p] of Object.entries(o.utilities)) {
      const one = (x, where, extra) => readPrice(x, `${who}, ${where}`, { takes: DIMENSIONS[k], what: k === "electricity sold" ? "electricity" : k, extra });
      if (k === "steam" && Array.isArray(p)) p.forEach((x, i) => { one(x, `utilities, steam, level ${i + 1}`, ["T_K"]); if (!(number(x.T_K) && x.T_K > 273.15)) throw bad(`utilities, steam, level ${i + 1}: T_K is the condensing temperature in K (got ${JSON.stringify(x.T_K)}).`); });
      else one(p, `utilities, ${k}`);
    }
  }
  if (o.labour != null) {
    const l = o.labour;
    if (!isObj(l)) throw bad("labour is { people, price, per, currency }.");
    if (!(number(l.people) && l.people >= 0)) throw bad(`labour.people is the number of people on the payroll, 0 or more (got ${JSON.stringify(l.people)}).`);
    if (l.people > 0) {
      const p = readPrice(l, `${who}, labour`, { takes: ["hour", "year"], what: "labour", extra: ["people", "hours_per_person"] });
      if (p.dimension === "hour" && !(number(l.hours_per_person) && l.hours_per_person > 0 && l.hours_per_person <= HOURS)) throw bad("labour: a price per hour needs hours_per_person, the hours one person works in a year.");
    }
  }
  if (o.shares != null) { known(o.shares, SHARES, "shares"); for (const k of SHARES) share(o.shares[k], `shares.${k}`, ["overhead", "supervision"].includes(k) ? 5 : 1); }
  if (o.interest != null || o.years != null) capitalRecoveryFactor(o.interest ?? DEFAULTS.interest, o.years ?? DEFAULTS.years);
  share(o.working_capital, "working_capital");
  if (o.plant_cost != null) { readPrice({ per: "year", ...o.plant_cost }, `${who}, plant_cost`, { takes: ["year"] }); if (o.plant_cost.per != null || !(o.plant_cost.price > 0)) throw bad("plant_cost is { price, currency, low, high }: the installed plant, above 0."); }
  checkReplaced(o.replaced, who); checkRanges(o.ranges, who);
  if (o.fired_heater_efficiency != null && !(number(o.fired_heater_efficiency) && o.fired_heater_efficiency > 0 && o.fired_heater_efficiency <= 1)) throw bad(`fired_heater_efficiency is a share above 0, at most 1 (got ${JSON.stringify(o.fired_heater_efficiency)}).`);
  if (o.raise_steam != null && typeof o.raise_steam !== "boolean" && !(Array.isArray(o.raise_steam) && o.raise_steam.every(x => typeof x === "string"))) throw bad("raise_steam is true, false or a list of ids.");
  if (o.sell_power != null && typeof o.sell_power !== "boolean") throw bad("sell_power is true or false.");
  return copy(o);
}

/** Settings with other ones over them: streams, utilities and shares one by one; the other fields as a whole, product and labour field by field. */
export function mergeOperating(first, second) {
  const a = first ?? {}, b = second ?? {}, out = { ...copy(a), ...copy(b) };
  for (const k of ["streams", "utilities", "shares", "product"]) if (a[k] && b[k]) out[k] = { ...copy(a[k]), ...copy(b[k]) };
  if (a.labour && b.labour) out.labour = "price" in b.labour || "suggested" in b.labour ? { people: a.labour.people, ...(a.labour.hours_per_person != null ? { hours_per_person: a.labour.hours_per_person } : {}), ...copy(b.labour) } : { ...copy(a.labour), ...copy(b.labour) };
  // a price file may name the price of a stream whose role stands in the project
  for (const id of Object.keys(b.streams ?? {})) if (a.streams?.[id]) out.streams[id] = { ...Object.fromEntries(["role", "of"].filter(k => a.streams[id][k] != null).map(k => [k, a.streams[id][k]])), ...copy(b.streams[id]) };
  return out;
}

/** The user's private prices: only the fields that hold prices. */
export function checkOperatingPrices(p) {
  if (p == null) return null;
  const x = isObj(p) ? Object.keys(p).find(k => !PRICE_KEYS.includes(k)) : "";
  if (x !== undefined) throw fail("BAD_INPUT", `Your operating prices: ${x ? `unknown field "${x}". Known` : "give an object with"}: ${PRICE_KEYS.join(", ")}.`);
  return p;
}
