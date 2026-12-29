/**
 * The country whose starting values the running cost takes: the United States (the default) or Germany (decision 2026-12-29-02; src/data/countries.json, written by
 * validation/python/country_costs.py). A country changes starting values only: what the user typed always counts, and every value can be changed.
 *
 *   startingTax(country)       → the starting values of after-tax.js for that country
 *   sourceOfTax(country, key)  → { text, source } of a value that is the country's own, else null
 *
 * Germany differs in the tax rate, the use of old losses and the write-off. For everything else no official German value was found; the American one stays, and the
 * answer says so (KEPT). An estimate, not tax advice.
 */
import DATA from "../data/countries.json" with { type: "json" };
import { AFTER_TAX_DEFAULTS } from "./after-tax.js";

export const COUNTRIES = Object.freeze({ US: "United States", DE: "Germany" });
const OWN = { US: {}, DE: DATA.DE.after_tax };
const VALUES = Object.fromEntries(Object.keys(COUNTRIES).map(c => [c, Object.freeze({ ...AFTER_TAX_DEFAULTS, depreciation: "US", ...Object.fromEntries(Object.entries(OWN[c]).map(([k, d]) => [k, d.value])) })]));

export const startingTax = (country = "US") => VALUES[country];
export const sourceOfTax = (country = "US", key) => OWN[country][key] ?? null;
export const countrySource = id => DATA.sources[id] ?? null;
/** What the law of a country already says about later years, and what a person may want to know beside the starting values. */
export const GERMANY = Object.freeze({ tax_from_2032: DATA.DE.tax_from_2032, social_cost_share: DATA.DE.social_cost_share, full_time_hours: DATA.DE.full_time_hours });
export const COUNTRY_NOTES = Object.freeze({ US: [], DE: [
  "The starting values for Germany are the tax rate, the use of old losses and the write-off for the tax. For hours, interest, years, stocks, overhead, maintenance, insurance and local tax, building time and start-up no official German value was found: the American ones stay.",
  `The German tax rate uses the mean municipal rate (Hebesatz) of 410 %; your town may have another. By law the corporation tax falls step by step from 2028, and the whole rate to ${+(100 * DATA.DE.tax_from_2032).toPrecision(3)} % from 2032.`,
  "The machines and the plant are at the price level of the United States, in dollars of 2025, for Germany too.",
  "This is an estimate, not tax advice."] });

/** The settings of the method "after tax" with the country's starting values under what the user typed. A power plant's share belongs to the US schedule only. */
export function withCountry(own = {}, country = "US") {
  const all = { ...startingTax(country), ...own };
  if (all.depreciation !== "US") delete all.steam_plant;
  return all;
}
