/**
 * The prices of the operating cost: what the user types for a stream, a utility or an hour of work, and the prices of official statistics that a user can
 * choose by name (src/data/operating-cost.json). One list for the operating cost and, later, for heat integration (proposal 0031).
 *
 *   { "price": 0.12, "per": "kWh", "currency": "EUR", "year": 2025, "low": 0.09, "high": 0.18 }     the user's price; low and high are optional
 *   { "suggested": "electricity-us-2025" }                                                          a price of the list, only because the user chose it
 *
 * CHEPTA has no default price (proposal 0032). A price is not moved from year to year: no accepted index exists for it; another year is said beside it.
 */
import DATA from "../data/operating-cost.json" with { type: "json" };
import COST from "../data/cost.json" with { type: "json" };
import { fail } from "../util/errors.js";
import { energySource, namedEnergyPrice } from "./energy-prices.js";

/** What a price can be for: [dimension, amount of the base unit]. Base units: kg, kmol, m³, GJ, hour of work, year of work. */
export const UNITS = Object.freeze({
  kg: ["kg", 1], t: ["kg", 1000], lb: ["kg", 0.45359237], "short ton": ["kg", 907.18474], kmol: ["kmol", 1], m3: ["m3", 1],
  GJ: ["GJ", 1], MWh: ["GJ", 3.6], kWh: ["GJ", 0.0036], MMBtu: ["GJ", 1.05505585262], hour: ["hour", 1], year: ["year", 1],
});
const FIELDS = ["price", "per", "currency", "year", "low", "high", "note"];
export const EUR = COST.usd_per_eur.annual_mean[COST.year];

const isObj = v => v != null && typeof v === "object" && !Array.isArray(v), number = v => typeof v === "number" && Number.isFinite(v);

/** A price by its name: of the short list, or of the table by country (energy-prices.js); null when there is none. */
export const namedPrice = id => DATA.suggested.find(s => s.id === id) ?? namedEnergyPrice(id);
/** Citation and link of a source of the running cost. */
export const sourceOf = id => DATA.sources[id] ?? energySource(id);

/** The short list of prices a user can choose by name; the table by country is energyPrices(): { id, what, place, year, price, per, currency, includes, source }. */
export const suggestedPrices = what => DATA.suggested.filter(s => what == null || s.what === what).map(s => ({ ...s }));

/**
 * Check a price; returns { value (USD per base unit), low, high, dimension, text, how, suggested?, year?, source_ids }.
 * `takes`: the dimensions this price may have; `what`: "electricity", "fuel" ... for the names of the list; `extra`: other fields the caller reads.
 */
export function readPrice(p, who, { takes, what = null, extra = [] } = {}) {
  const bad = m => fail("BAD_INPUT", `${who}: ${m}`), per = Object.keys(UNITS).filter(u => !takes || takes.includes(UNITS[u][0]));
  if (!isObj(p)) throw bad(`a price is { "price": 0.12, "per": "${per[0]}", "currency": "USD" }.`);
  let q = p, source_ids = [], how = "your price";
  const known = p.suggested != null ? ["suggested", ...extra] : [...FIELDS, ...extra], strange = Object.keys(p).filter(k => !known.includes(k));
  if (strange.length) throw bad(`unknown field "${strange[0]}". Known: ${known.join(", ")}.`);
  if (p.suggested != null) {
    const s = namedPrice(p.suggested), fit = DATA.suggested.filter(x => what == null || x.what === what).map(x => x.id);
    if (!s) throw bad(`there is no suggested price "${p.suggested}". ${fit.length ? `There are: ${fit.join(", ")}${what === "electricity" || what === "fuel" ? ", and the prices of the table by country" : ""}.` : "The list has none for this."}`);
    if (what != null && s.what !== what) throw bad(`the suggested price "${s.id}" is for ${s.what}, not for ${what}.${fit.length ? ` There are: ${fit.join(", ")}.` : " The list has none for this."}`);
    q = s; source_ids = [s.source]; how = `official statistics, chosen by you: ${s.place}, ${s.year}; ${s.includes}`;
  }
  if (!(number(q.price) && q.price >= 0)) throw bad(`"price" must be a number of 0 or more (got ${JSON.stringify(q.price)}).`);
  if (!Object.hasOwn(UNITS, q.per ?? "") || !per.includes(q.per)) throw bad(`"per" says for how much the price is: ${per.join(", ")} (got ${JSON.stringify(q.per)}).`);
  if (!["USD", "EUR"].includes(q.currency)) throw bad(`"currency" is "USD" or "EUR" (got ${JSON.stringify(q.currency)}).`);
  if (q.year != null && !(Number.isInteger(q.year) && q.year >= 1900 && q.year <= 2100)) throw bad(`"year" must be a year such as 2025 (got ${JSON.stringify(q.year)}).`);
  for (const k of ["low", "high"]) if (q[k] != null && !(number(q[k]) && q[k] >= 0)) throw bad(`"${k}" must be a number of 0 or more (got ${JSON.stringify(q[k])}).`);
  if ((q.low ?? q.price) > q.price || (q.high ?? q.price) < q.price) throw bad(`"low" (${q.low}) must be at most the price (${q.price}) and "high" (${q.high}) at least.`);
  if (q.note != null && typeof q.note !== "string") throw bad("\"note\" must be text.");
  const [dimension, size] = UNITS[q.per], f = (q.currency === "EUR" ? EUR : 1) / size;
  if (q.currency === "EUR") how += `; 1 euro = ${EUR} $, the mean of ${COST.year}`;
  if (q.year != null && q.year !== COST.year) how += `; a price of ${q.year}, not moved to ${COST.year}`;
  return { value: q.price * f, low: (q.low ?? q.price) * f, high: (q.high ?? q.price) * f, dimension, price: q.price, per: q.per, currency: q.currency,
    ...(q.year != null ? { year: q.year } : {}), ...(p.suggested != null ? { suggested: p.suggested } : {}), text: `${+q.price.toPrecision(4) >= 1000 ? (+q.price.toPrecision(4)).toLocaleString("en-US") : +q.price.toPrecision(4)} ${q.currency === "EUR" ? "€" : "$"}/${q.per === "m3" ? "m³" : q.per}`, how, source_ids };
}
