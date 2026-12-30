/**
 * What a user sets for the operating cost (src/cost/operating.js): the fields, their check and how two sets are laid over each other. The project's cost
 * section keeps them under "operating" (section.js; format 15). docs/models/cost.md, "The settings of the operating cost".
 *
 *   { "hours_per_year": 8000, "product": { "stream": "S4", "component": "ethanol", "price": { ... } },
 *     "streams": { "S1": { "price": 0.5, "per": "kg", "currency": "USD", "of": "ethanol" }, "S5": { "price": 40, "per": "t", "currency": "EUR", "role": "waste" } },
 *     "utilities": { "electricity": { "suggested": "electricity-us-2025" }, "steam": { ... }, "cooling water": { ... } },
 *     "labour": { "people": 10, "price": 50000, "per": "year", "currency": "USD" }, "shares": { "maintenance": 0.03 }, "interest": 0.1, "years": 20, ...
 *     "method": "after tax", "after_tax": { "tax": 0.21, "building": [0.08, 0.6, 0.32], "startup_months": 6, "loan": 0.6, "land": { "price": 1000000, "currency": "USD" }, ... } }
 *
 * shares.owner: the owner's costs (start-up, spare parts, first fill, fees) as a share of the plant, 0 until the user gives it. replaced: replaced.js. ranges: matters.js.
 */
import DATA from "../data/operating-cost.json" with { type: "json" };
import { fail } from "../util/errors.js";
import { US_PERIODS } from "./after-tax.js";
import { COUNTRIES, withCountry } from "./countries.js";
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
export const OPERATING_SETTINGS = Object.freeze(["hours_per_year", "product", "streams", "utilities", "labour", "shares", "interest", "years", "working_capital", "plant_cost", "replaced", "ranges", "fired_heater_efficiency", "raise_steam", "sell_power", "country", "method", "after_tax"]);
/** How the plant's money is counted: EPA's simple method, which is taken when nothing is said, or year by year with tax and building time (after-tax.js). */
export const METHODS = Object.freeze(["simple", "after tax"]);
export const AFTER_TAX_SETTINGS = Object.freeze(["tax", "losses", "depreciation", "depreciation_years", "steam_plant", "building", "startup_months", "startup_product", "startup_raw_materials", "startup_variable", "startup_fixed", "land", "loan", "loan_interest", "loan_years"]);
const DEPRECIATION = ["US", "straight line", "falling"], MONTHS = 36;
const PRICE_KEYS = ["product", "streams", "utilities", "labour"], HOURS = 8760;
export const DIMENSIONS = { electricity: ["GJ"], "electricity sold": ["GJ"], steam: ["kg", "GJ"], "cooling water": ["m3", "kg", "GJ"], "chilled water": ["m3", "kg", "GJ"], "hot water": ["m3", "kg", "GJ"], brine: ["GJ"], "own fluid": ["GJ"], fuel: ["GJ"] };

/** The price for steam that condenses at T_K: the one price, or of a list the lowest level that is hot enough. */
export const steamPriceAt = (p, T_K) => (Array.isArray(p) ? [...p].sort((a, b) => a.T_K - b.T_K).find(x => x.T_K >= T_K - 0.05) : p);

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
  if (o.method != null && !METHODS.includes(o.method)) throw bad(`method is ${METHODS.map(m => `"${m}"`).join(" or ")} (got ${JSON.stringify(o.method)}).`);
  if (o.country != null && !Object.hasOwn(COUNTRIES, o.country)) throw bad(`country is ${Object.entries(COUNTRIES).map(([k, w]) => `"${k}" (${w})`).join(" or ")} (got ${JSON.stringify(o.country)}).`);
  if (o.after_tax != null) checkAfterTax(o.after_tax, { bad, known, share, who, life: o.years ?? DEFAULTS.years, country: o.country ?? "US" });
  return copy(o);
}

/** The settings of the method "after tax". life: the years that the plant runs. */
function checkAfterTax(a, { bad, known, share, who, life, country }) {
  known(a, AFTER_TAX_SETTINGS, "after_tax");
  const all = withCountry(a, country), at = k => all[k], whole = (k, most) => { if (a[k] != null && !(Number.isInteger(a[k]) && a[k] >= 1 && a[k] <= most)) throw bad(`after_tax.${k} is a whole number of years from 1 to ${most} (got ${JSON.stringify(a[k])}).`); };
  for (const k of ["losses", "startup_product", "startup_raw_materials", "startup_variable", "steam_plant", "loan"]) share(a[k], `after_tax.${k}`);
  share(a.startup_fixed, "after_tax.startup_fixed", 5);
  for (const k of ["tax", "loan_interest"]) if (a[k] != null && !(number(a[k]) && a[k] >= 0 && a[k] < 1)) throw bad(`after_tax.${k} is a share from 0 to below 1, such as 0.21 for 21 % (got ${JSON.stringify(a[k])}).`);
  if (a.depreciation != null && !DEPRECIATION.includes(a.depreciation)) throw bad(`after_tax.depreciation is ${DEPRECIATION.map(d => `"${d}"`).join(" or ")} (got ${JSON.stringify(a.depreciation)}).`);
  whole("depreciation_years", 100);
  if (at("depreciation") === "US" && !US_PERIODS.includes(at("depreciation_years"))) throw bad(`after_tax.depreciation_years: the US schedule has ${US_PERIODS.join(", ")} years (got ${at("depreciation_years")}). For other years take "straight line".`);
  if (a.depreciation != null && a.depreciation !== "US" && a.steam_plant > 0) throw bad("after_tax.steam_plant belongs to the US schedule, where a power plant is written off over 20 years. With another way leave it out.");
  if (a.building != null) {
    const b = a.building;
    if (!(Array.isArray(b) && b.length >= 1 && b.length <= 10 && b.every(x => number(x) && x >= 0 && x <= 1))) throw bad(`after_tax.building is a list of 1 to 10 shares, one for each year of building, such as [0.08, 0.6, 0.32] (got ${JSON.stringify(b)}).`);
    const all = b.reduce((x, y) => x + y, 0);
    if (Math.abs(all - 1) > 1e-6) throw bad(`after_tax.building: the shares must add up to 1, that is 100 % (they give ${+all.toPrecision(6)}).`);
  }
  if (a.startup_months != null && !(number(a.startup_months) && a.startup_months >= 0 && a.startup_months <= MONTHS)) throw bad(`after_tax.startup_months is a number of months from 0 to ${MONTHS} (got ${JSON.stringify(a.startup_months)}).`);
  if (at("startup_product") === 0 && at("startup_months") >= 12 * life) throw bad("after_tax: the plant would never make product, because the start-up without product lasts as long as the plant.");
  whole("loan_years", 100);
  if (a.loan > 0 && at("loan_years") > life) throw bad(`after_tax.loan_years: the loan runs ${at("loan_years")} years, longer than the plant (${life} years).`);
  if (a.land?.per != null) throw bad("after_tax.land is { price, currency, low, high }: what the land costs, once.");
  if (a.land != null) readPrice({ per: "year", ...a.land }, `${who}, after_tax.land`, { takes: ["year"] });
}

/** Settings with other ones over them: streams, utilities and shares one by one; the other fields as a whole, product and labour field by field. */
export function mergeOperating(first, second) {
  const a = first ?? {}, b = second ?? {}, out = { ...copy(a), ...copy(b) };
  for (const k of ["streams", "utilities", "shares", "product", "after_tax"]) if (a[k] && b[k]) out[k] = { ...copy(a[k]), ...copy(b[k]) };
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
