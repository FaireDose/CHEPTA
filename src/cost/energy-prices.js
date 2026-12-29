/**
 * Prices of electricity and natural gas for industry, by country: a table of indications from official statistics (src/data/energy-prices.json, written by
 * validation/python/energy_prices.py; decision 2026-12-29-02). Nothing here is used by itself: a price counts only when the user takes it over by its name.
 *
 *   energyPrices({ what, country }) → { year, columns, rows, sizes, notes, sources }     what: "electricity" or "gas"; country: a name or code
 *   namedEnergyPrice(id)            → the price of one country and size, as prices.js reads it, or null
 *   energyPricesText(options)       → the table as text, for the command line
 *
 * Money per MWh for both energies; gas by its gross heat content. A missing or secret value is null and is never filled.
 */
import DATA from "../data/energy-prices.json" with { type: "json" };
import OPERATING from "../data/operating-cost.json" with { type: "json" };
import { fail } from "../util/errors.js";

export const ENERGIES = Object.freeze(["electricity", "gas"]);
/** What the prices hold, in one sentence each. */
export const ENERGY_NOTES = Object.freeze({
  eu: "Europe: with network cost and all taxes that a company cannot get back, without VAT; the mean of the two half-years.",
  us: "United States: delivered to the customer, the average of all industrial customers; taxes that the supplier pays are in it. No size of customer is published.",
  size: "Large plants usually pay less than medium ones, and the largest often have contracts of their own. Take these prices as a first indication.",
  gas: "Gas by its gross heat content (higher heating value).",
  missing: "A missing value is not published, is secret, or no customer of this size exists. CHEPTA does not fill it.",
  others: "Other large chemical countries, such as China, India, Japan, Korea and Canada, are not in it: no official open statistic with the same kind of price was found.",
});
const KIND = { electricity: "electricity", gas: "fuel" }, round = x => +x.toPrecision(6);
const idOf = (row, what, size) => `${what}-${row.code.toLowerCase()}-${DATA.year}${size === "large" ? "-large" : ""}`;
const LAST = DATA.columns.indexOf(String(DATA.year));

/** One price by its name, only for the last full year. */
export function namedEnergyPrice(id) {
  for (const row of DATA.rows) for (const what of ENERGIES) for (const [size, x] of Object.entries(row[what] ?? {})) {
    if (idOf(row, what, size) !== id || x.values[LAST] == null) continue;
    const pound = row.currency === "GBP", price = x.values[LAST];
    return { id, what: KIND[what], place: row.place, year: DATA.year, currency: pound ? "USD" : row.currency, per: "MWh", price: pound ? round(price * DATA.usd.GBP) : price, source: row.sources[what],
      includes: `${what === "gas" ? "natural gas by its gross heat content, " : ""}${size === "all" ? "" : "use of "}${DATA.sizes[size][what]}, ${row.code === "US" ? "delivered" : "with network and taxes, without VAT and other taxes that are paid back"}${pound ? `; ${round(price)} pounds, turned into dollars with the mean of ${DATA.year}` : ""}` };
  }
  return null;
}

/** The source of a named price. */
export const energySource = id => DATA.sources[id] ?? null;

/** The table. Each row: { country, code, energy, size, customers, currency, values: { "2025": ... }, flags, usd, states?, take }: take is the name to give as "suggested". */
export function energyPrices({ what = null, country = null } = {}) {
  if (what != null && !ENERGIES.includes(what)) throw fail("BAD_INPUT", `"what" is "electricity" or "gas" (got ${JSON.stringify(what)}).`);
  if (country != null && typeof country !== "string") throw fail("BAD_INPUT", `"country" is a name such as "Germany" or a code such as "DE" (got ${JSON.stringify(country)}).`);
  // a code first: "DE" is Germany, not also Denmark
  const asked = country?.trim().toLowerCase(), byCode = DATA.rows.filter(r => r.code.toLowerCase() === asked);
  const places = byCode.length ? byCode : DATA.rows.filter(r => !asked || r.place.toLowerCase().startsWith(asked));
  if (asked != null && (!asked || !places.length)) throw fail("BAD_INPUT", `There is no price for "${country}". There are: ${DATA.rows.map(r => r.place).join("; ")}.`);
  const named = new Set(OPERATING.suggested.map(s => s.id)), rows = [];
  for (const energy of ENERGIES) if (what == null || what === energy) for (const r of places) for (const [size, x] of Object.entries(r[energy] ?? {})) {
    const last = x.values[LAST], id = idOf(r, energy, size);
    rows.push({ country: r.place, code: r.code, energy, size, customers: DATA.sizes[size][energy], currency: r.currency, values: Object.fromEntries(DATA.columns.map((c, k) => [c, x.values[k]])),
      ...(x.flags ? { flags: Object.fromEntries(DATA.columns.map((c, k) => [c, x.flags[k]]).filter(([, f]) => f)) } : {}), usd: last == null ? null : round(last * DATA.usd[r.currency]),
      ...(x.states ? { states: x.states.map(([state, price]) => ({ state, price })) } : {}), take: last == null || !(named.has(id) || namedEnergyPrice(id)) ? null : id, source: r.sources[energy] });
  }
  return { year: DATA.year, columns: [...DATA.columns], unit: "per MWh", usd_per: { ...DATA.usd }, sizes: JSON.parse(JSON.stringify(DATA.sizes)), rows, notes: Object.values(ENERGY_NOTES),
    sources: Object.fromEntries([...new Set(rows.map(r => r.source))].map(s => [s, { ...DATA.sources[s] }])) };
}

const SIGN = { USD: "$", EUR: "€", GBP: "£" };
/** A price per MWh for people: 145, 46.5. */
export const energyNumber = v => (v == null ? "–" : v >= 100 ? v.toFixed(0) : v.toFixed(1));

/** The table as text. */
export function energyPricesText(options = {}) {
  const t = energyPrices(options), out = [`PRICES OF ELECTRICITY AND GAS FOR INDUSTRY, per MWh`, "Official statistics, as an indication. CHEPTA uses one only where you name it: { \"suggested\": \"electricity-de-2025\" }."];
  const last = String(t.year), before = t.columns.filter(c => c < last), next = t.columns.at(-1), old = r => c => `${energyNumber(r.values[c])}${r.flags?.[c] ? ` ${r.flags[c]}` : ""}`;
  for (const energy of ENERGIES) for (const size of ["medium", "large"]) {
    const rows = t.rows.filter(r => r.energy === energy && (r.size === size || r.size === "all"));
    if (!rows.some(r => r.size === size) && !(size === "medium" && rows.length)) continue;
    const head = ["Country", ...before, last, `$ in ${last}`, next.replace("first half of", "1st half"), "Name"];
    const lines = [head, ...rows.map(r => [r.country, ...before.map(old(r)), r.values[last] == null ? "–" : `${energyNumber(r.values[last])} ${SIGN[r.currency]}${r.flags?.[last] ? ` ${r.flags[last]}` : ""}`, energyNumber(r.usd), old(r)(next), r.take ?? "–"])];
    const wide = head.map((_, k) => Math.max(...lines.map(l => l[k].length)));
    out.push("", `${energy === "gas" ? "Natural gas" : "Electricity"}, ${size} plant: ${t.sizes[size][energy]}${rows.some(r => r.size === "all") ? " (United States: all industrial customers)" : ""}`, "",
      ...lines.map(l => l.map((c, k) => (k === 0 || k === l.length - 1 ? c.padEnd(wide[k]) : c.padStart(wide[k]))).join("  ").trimEnd()));
    const us = rows.find(r => r.states);
    if (us && size === "medium") out.push("", `Range of the states in ${last}: ${us.states.map(s => `${s.state} ${energyNumber(s.price)} $`).join(" to ")}.`);
  }
  return `${[...out, "", "e: estimated, p: provisional, b: break in the series, by the statistical office.", ...t.notes, "", "Sources:", ...Object.values(t.sources).map(s => `- ${s.citation}. ${s.link}`)].join("\n")}\n`;
}
