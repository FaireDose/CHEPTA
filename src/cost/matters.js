/**
 * "What matters most": the cost of a kg calculated again with a realistic low and high value of one thing after the other (docs/COST_METHOD.md, section 32;
 * decision 2026-12-29-01). The simple method; the numbers of the ranges and their sources: src/data/process-ranges.json.
 *
 *   yearCost(model, change)  → { year, kg, per_kg } with one thing changed
 *   whatMatters(model, ranges) → [{ key, what, low, high, percent, change_per_kg, change_year, reason, source, yours }], the largest first
 *
 * model: { variable: [{ id, name, kind, cost, low, high }], labour, plant: { price, low, high, own }, upkeep, owner, stock, interest, years, hours, kg,
 *          replaced: [{ name, fill, low, high, life, first }] }     costs in $ a year; upkeep, owner and stock are shares of the plant
 *
 * The size of the plant: what is bought and made grows with the size s; the plant cost with s^0.65 and the people with s^0.25 (both can be changed). It is an
 * estimate for sizes near the drawing: a machine that no longer exists that large, or a second one beside it, is not seen. To know, draw the other size.
 */
import DATA from "../data/process-ranges.json" with { type: "json" };
import { fail } from "../util/errors.js";
import { capitalRecoveryFactor } from "./economics.js";
import { sig } from "./sizes.js";
import { boughtAgain, worthOfAll } from "./replaced.js";

export const RANGE_KEYS = Object.freeze(Object.keys(DATA.ranges));
export const RANGES = DATA.ranges, EXPONENTS = DATA.exponents, RANGE_SOURCES = DATA.sources, OWNER = DATA.owner;
const HOURS = 8760, sum = v => v.reduce((a, b) => a + b, 0), number = v => typeof v === "number" && Number.isFinite(v);
/** Which range a line of the running cost takes. */
const kindOf = l => (l.group === "utilities" ? "energy" : "raw_materials");

/** The user's own ranges: { plant: [-0.2, 0.4], interest: [0.06, 0.12], size: [-0.5, 1], plant_exponent: 0.7, labour_exponent: 0.3 }. */
export function checkRanges(r, who = "operating") {
  if (r == null) return;
  const bad = m => fail("BAD_INPUT", `${who}: ranges: ${m}`), known = [...RANGE_KEYS, "plant_exponent", "labour_exponent"];
  if (typeof r !== "object" || Array.isArray(r)) throw bad("give an object such as { \"plant\": [-0.2, 0.4] }.");
  for (const [k, v] of Object.entries(r)) {
    if (!known.includes(k)) throw bad(`unknown field "${k}". Known: ${known.join(", ")}.`);
    if (k.endsWith("_exponent")) { if (!(number(v) && v >= 0 && v <= 1.5)) throw bad(`${k} is a number from 0 to 1.5 (got ${JSON.stringify(v)}).`); continue; }
    if (!(Array.isArray(v) && v.length === 2 && v.every(number))) throw bad(`${k} is [low, high] (got ${JSON.stringify(v)}).`);
    if (k === "interest") { if (!(v[0] >= 0 && v[0] < v[1] && v[1] < 1)) throw bad(`interest is the low and the high rate of a year, such as [0.05, 0.15] (got ${JSON.stringify(v)}).`); }
    else if (!(v[0] > -1 && v[0] <= 0 && v[1] >= 0 && v[1] <= 10)) throw bad(`${k} is how much less and how much more, such as [-0.3, 0.5] for 30 % less and 50 % more (got ${JSON.stringify(v)}).`);
  }
}

/** The cost of a year and of a kg with something changed: { price: { id: factor }, labour, plant, interest, hours, size, life: { name: factor } }, factors except the interest. */
export function yearCost(m, { price = {}, labour = 1, plant = 1, interest = m.interest, hours = 1, size = 1, life = {}, exponents = {} } = {}) {
  const p = m.plant ? m.plant.price * plant * size ** (exponents.plant ?? EXPONENTS.plant.value) : 0, crf = capitalRecoveryFactor(interest, m.years), fills = m.replaced ?? [];
  const bought = sum(m.variable.map(l => l.cost * (price[l.id] ?? 1))) * size * hours, people = m.labour * labour * size ** (exponents.labour ?? EXPONENTS.labour.value);
  const again = sum(fills.map(r => r.fill * worthOfAll(r.life * (life[r.name] ?? 1), m.years, interest))) * size, first = sum(fills.map(r => (r.first ? r.fill : 0))) * size;
  const year = bought + people + m.upkeep * p + m.stock * interest * p + crf * ((1 + m.owner) * p + first + again), kg = m.kg == null ? null : m.kg * size * hours;
  return { year, kg, per_kg: kg ? year / kg : null };
}

const signed = x => `${x < 0 ? "−" : "+"}${Math.round(Math.abs(100 * x))} %`, share = ([a, b]) => `${signed(a)} to ${signed(b)}`;
/** All changes, the largest first. Without a product only what does not need one, as a change of the year's cost. */
export function whatMatters(m, own = null) {
  const base = yearCost(m), out = [], exponents = { plant: own?.plant_exponent, labour: own?.labour_exponent };
  if (!base.year) return out;
  const range = k => own?.[k] ?? [RANGES[k].low, RANGES[k].high], from = k => (own?.[k] ? { reason: "your own low and high", source: null, yours: true } : { reason: RANGES[k].text, source: RANGES[k].source, yours: false });
  const put = (key, what, text, ends, why) => {
    const side = (e, says) => { const y = yearCost(m, { ...e, exponents }), d = base.per_kg == null ? y.year - base.year : y.per_kg - base.per_kg, all = base.per_kg ?? base.year; return { text: says, change_per_kg: base.per_kg == null ? null : d, change_year: base.per_kg == null ? d : d * base.kg, percent: 100 * d / Math.abs(all) }; };
    const low = side(...ends[0]), high = side(...ends[1]), far = Math.abs(low.percent) > Math.abs(high.percent) ? low : high;
    if (low.percent || high.percent) out.push({ key, what: `${what}, ${text}`, low, high, percent: far.percent, change_per_kg: far.change_per_kg, change_year: far.change_year, ...why });
  };
  const shares = (key, what, r, change, why, text = share(r)) => put(key, what, text, r.map(x => [change(1 + x), signed(x)]), why);

  for (const l of m.variable) {
    if (!l.cost) continue;
    const mine = l.low !== l.cost || l.high !== l.cost, k = kindOf(l), typed = [l.low / l.cost - 1, l.high / l.cost - 1].sort((a, b) => a - b);
    shares(`price ${l.id}`, `price of ${l.name}`, mine ? typed : range(k), f => ({ price: { [l.id]: f } }), mine ? { reason: "your own low and high price", source: null, yours: true } : from(k));
  }
  if (m.labour) shares("labour", "cost of labour", range("labour"), f => ({ labour: f }), from("labour"));
  if (m.plant?.price) {
    const p = m.plant, spread = [p.low / p.price - 1, p.high / p.price - 1], has = p.low < p.price || p.high > p.price;
    shares("plant", "cost of the plant", own?.plant ?? (has ? spread : range("plant")), f => ({ plant: f }), own?.plant || !has ? from("plant") : p.own ? { reason: "your own low and high", source: null, yours: true } : { reason: "the range of this estimate: how well its machines are priced, and how much real plants scatter", source: null, yours: false });
    const i = own?.interest ?? range("interest").map(x => m.interest * (1 + x));
    if (i[1] < 1) put("interest", "interest", `${sig(100 * i[0])} to ${sig(100 * i[1])} %`, i.map(x => [{ interest: x }, `${sig(100 * x)} %`]), from("interest"));
  }
  if (base.kg) {
    const r = range("size"), top = HOURS / m.hours - 1, h = range("hours").map(x => Math.min(x, top));
    shares("size", "size of the plant", r, f => ({ size: f }), from("size"));
    shares("hours", "hours in a year", h, f => ({ hours: f }), from("hours"), `${sig(m.hours * (1 + h[0]))} to ${sig(m.hours * (1 + h[1]))}`);
  }
  for (const r of m.replaced ?? []) {
    if (Object.keys(boughtAgain(r.life, m.years)).length || r.life * (1 + range("life")[0]) < m.years) shares(`life ${r.name}`, `life of ${r.name}`, range("life"), f => ({ life: { [r.name]: f } }), from("life"), range("life").map(x => sig(r.life * (1 + x))).join(" to ") + " years");
  }
  return out.sort((a, b) => Math.abs(b.percent) - Math.abs(a.percent));
}
