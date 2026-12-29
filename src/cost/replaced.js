/**
 * What wears out and is bought again: catalyst, adsorbent, membranes, cells (docs/COST_METHOD.md, section 32; decision 2026-12-29-01).
 *
 *   replaced: [{ "name": "catalyst", "amount": 1200, "unit": "kg", "price": 30, "currency": "USD", "low": 20, "high": 45, "life_years": 3, "first_fill": true }]
 *
 *  - amount × price is one fill; without an amount the price is the sum for one fill;
 *  - the first fill is paid with the plant (first_fill true, which is taken when nothing is said) or is already in the price of a machine (false);
 *  - it is bought again after every life_years while the plant still runs afterwards: a plant of 30 years with a life of 10 buys at the end of years 10 and 20.
 *    A year in which it is bought several times pays for all of them; every payment falls at the end of its year (as EPA's cost manual counts a year);
 *  - no price and no life is proposed by CHEPTA.
 */
import { fail } from "../util/errors.js";
import { readPrice } from "./prices.js";

const FIELDS = ["name", "amount", "unit", "price", "currency", "year", "low", "high", "life_years", "first_fill"];
const isObj = v => v != null && typeof v === "object" && !Array.isArray(v), positive = v => typeof v === "number" && Number.isFinite(v) && v > 0;
const SHORTEST = 0.02;        // years, about a week: what is used up faster is a raw material

/** Check the list; throws BAD_INPUT naming the line. */
export function checkReplaced(list, who = "operating") {
  if (list == null) return;
  if (!Array.isArray(list)) throw fail("BAD_INPUT", `${who}: replaced is a list of { name, amount, unit, price, currency, life_years, first_fill }.`);
  const names = new Set();
  list.forEach((r, k) => {
    const at = `replaced, line ${k + 1}`, bad = m => fail("BAD_INPUT", `${who}: ${at}: ${m}`);
    if (!isObj(r)) throw bad("give an object.");
    const x = Object.keys(r).find(f => !FIELDS.includes(f));
    if (x) throw bad(`unknown field "${x}". Known: ${FIELDS.join(", ")}.`);
    if (typeof r.name !== "string" || !r.name.trim()) throw bad("it needs a name, such as \"catalyst\".");
    if (names.has(r.name)) throw bad(`the name "${r.name}" stands there twice.`);
    names.add(r.name);
    if (r.amount != null && !positive(r.amount)) throw bad(`amount must be a number above 0 (got ${JSON.stringify(r.amount)}).`);
    if (r.unit != null && typeof r.unit !== "string") throw bad("unit is text, such as \"kg\" or \"m²\".");
    if (r.life_years != null && !(positive(r.life_years) && r.life_years >= SHORTEST && r.life_years <= 100)) throw bad(`life_years is how long one fill lasts, from ${SHORTEST} to 100 years (got ${JSON.stringify(r.life_years)}). What is used up faster is a raw material.`);
    if (r.first_fill != null && typeof r.first_fill !== "boolean") throw bad("first_fill is true or false.");
    if (r.price != null) { readFill(r, `${who}: ${at}`); if (!(r.price > 0)) throw bad(`price must be above 0 (got ${JSON.stringify(r.price)}).`); }
  });
}

const readFill = (r, who) => readPrice(Object.fromEntries(Object.entries({ price: r.price, per: "year", currency: r.currency, year: r.year, low: r.low, high: r.high }).filter(([, v]) => v != null)), who, { takes: ["year"] });

/** The years at whose end a fill is bought again: { year: how many times }. The one that would fall on the last day of the plant is not bought. */
export function boughtAgain(life, years) {
  const out = {};
  for (let k = 1; k * life < years - 1e-9; k++) { const y = Math.ceil(k * life - 1e-9); out[y] = (out[y] ?? 0) + 1; }
  return out;
}
/** What the purchases of all years are worth when the plant starts, for a fill of 1. */
export const worthOfAll = (life, years, i) => Object.entries(boughtAgain(life, years)).reduce((s, [y, n]) => s + n * (1 + i) ** -y, 0);

/** One line of the list, ready to count: { name, fill, low, high, life, first, text, how, source_ids }, or { name, lacks } without a price or a life. */
export function readReplaced(r) {
  const lacks = [r.price == null ? "price" : null, r.life_years == null ? "life in years" : null].filter(Boolean);
  if (lacks.length) return { name: r.name, lacks };
  const p = readFill(r, `replaced, ${r.name}`), n = r.amount ?? 1;
  return { name: r.name, fill: n * p.value, low: n * p.low, high: n * p.high, life: r.life_years, first: r.first_fill ?? true, amount: r.amount ?? null, unit: r.unit ?? "", text: p.text.replace(/\/year$/, r.amount == null ? " for one fill" : r.unit ? `/${r.unit}` : " each"), how: p.how, source_ids: p.source_ids };
}
