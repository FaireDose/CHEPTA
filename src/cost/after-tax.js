/**
 * The cost per kg with income tax, building time, start-up and a loan: the price at which a plant just earns the wanted return, year by year
 * (docs/COST_METHOD.md, section 32; decision 2026-12-27-06). An option beside the simple method of economics.js, which stays the default.
 *
 *   cashFlow(plant, terms, price) → { flows, npv, slope, rows }        the money of every year at a price of the product
 *   priceAtReturn(plant, terms)   → the price per kg with a net present value of 0
 *   returnOf(flows)               → the interest at which the flows are worth 0, or null
 *   afterTaxCost(parts, set)      → the answer that operating.js puts under "after_tax"
 *
 * Reference: R. Davis et al. 2013, NREL/TP-5100-60223, section 4.5, Table 32 (PDF pages 78 to 81) and its cash-flow table in Appendix B (PDF pages 128, 129).
 * US tax schedule: IRS Publication 946 (2025), Table A-1. As in that report:
 *  - year 0 is the last year of building; money flows at the end of a year; all in today's money, no inflation;
 *  - the money for stocks is paid in year 0, the land in the first year of building; both come back in the last year, without tax;
 *  - the loan is drawn as the plant is paid; its interest during building is paid at once with own money and does not lower the tax; then equal payments;
 *  - a loss lowers the profit of later years ("losses": how much of it); no tax is paid back; what is left at the end is lost.
 * Our own rule, for a life shorter than the tax schedule: what is not written off yet is written off in the last year.
 *
 * The present value rises with the price in straight pieces: a piece ends where a year turns from loss to profit. Each step below solves one piece exactly
 * (Newton's method, whose slope is known), so the price is found in a few steps and not by trial; without a loss year the first step is the answer.
 */
import DATA from "../data/after-tax-cost.json" with { type: "json" };
import COUNTRIES from "../data/countries.json" with { type: "json" };
import { fail } from "../util/errors.js";

export const AFTER_TAX_DEFAULTS = Object.freeze(Object.fromEntries(Object.entries(DATA.defaults).map(([k, d]) => [k, d.value])));
/** The recovery periods of the US schedule, in years. */
export const US_PERIODS = Object.freeze(Object.keys(DATA.us_schedule.percent).map(Number));
const sum = v => v.reduce((a, b) => a + b, 0);

/** Falling amounts as German law has them until 2027 (§ 7(2) and (3) EStG): a fixed share of what is left, at most 3 times the equal amount and at most 30 %; equal amounts of the rest as soon as that is more. */
export function falling(years) {
  const rate = Math.min(COUNTRIES.falling.rate_at_most, COUNTRIES.falling.times_straight / years), out = [];
  let left = 1;
  for (let y = 0; y < years; y++) { const d = Math.max(rate * left, left / (years - y)); out.push(d); left -= d; }
  return out;
}

/** The share of the plant that is written off in each year of its life. us: by the US schedule; fall: by falling amounts; else in equal amounts; steam: the share of the plant with the 20 years of a power plant. */
export function writeOff({ us = true, fall = false, years, steam = 0 }, life) {
  const plan = n => (us ? DATA.us_schedule.percent[n].map(p => p / 100) : fall ? falling(n) : Array(n).fill(1 / n)), a = plan(years), b = steam > 0 ? DATA.us_schedule.percent[20].map(p => p / 100) : [];
  const all = Array.from({ length: Math.max(a.length, b.length) }, (_, k) => (1 - steam) * (a[k] ?? 0) + steam * (b[k] ?? 0));
  return Array.from({ length: life }, (_, k) => (k === life - 1 ? sum(all.slice(k)) : all[k] ?? 0));
}

/**
 * plant: { kg, income, raw, variable, fixed, plant, stock, land, extra } in kg and $ of a full year; income: by-products; extra: { year: $ } paid in single years.
 * terms: { interest, years, tax, losses, off: writeOff(...), building, startup: { months, product, raw, variable, fixed }, loan, loan_interest, loan_years }.
 */
export function cashFlow(plant, terms, price) {
  const { interest: i, years: n, tax, losses, off, building, startup: s } = terms, B = building.length, debt = plant.plant * terms.loan, own = plant.plant - debt;
  const flows = [], rows = [], add = (year, flow, d, row) => { flows.push(flow); npv += flow * (1 + i) ** -year; slope += d * (1 + i) ** -year; rows.push({ year, ...row, flow }); };
  let npv = 0, slope = 0, owed = 0, lost = 0, dLost = 0;        // d...: how much it changes when the price rises by 1
  building.forEach((share, k) => {
    owed += debt * share;
    const interest = owed * terms.loan_interest, land = k === 0 ? plant.land : 0, stock = k === B - 1 ? plant.stock : 0;
    add(k - B + 1, -(own * share + interest + land + stock), 0, { plant: own * share, land, stock, interest });
  });
  const pay = debt === 0 ? 0 : terms.loan_interest === 0 ? debt / terms.loan_years : debt * terms.loan_interest / (1 - (1 + terms.loan_interest) ** -terms.loan_years);
  for (let y = 1; y <= n; y++) {
    const slow = Math.min(12, Math.max(0, s.months - 12 * (y - 1))) / 12, part = x => 1 - slow + slow * x, kg = plant.kg * part(s.product), sales = price * kg, income = plant.income * part(s.product);
    const cost = plant.raw * part(s.raw) + plant.variable * part(s.variable) + plant.fixed * part(s.fixed) + (plant.extra?.[y] ?? 0);
    const paid = y <= terms.loan_years ? pay : 0, interest = paid ? owed * terms.loan_interest : 0, written = plant.plant * off[y - 1];
    owed -= paid - interest;
    const net = sales + income - cost - interest - written;
    let base = 0, dBase = 0;
    if (net <= 0) { lost -= net; dLost -= kg; } else if (lost <= losses * net) { base = net - lost; dBase = kg - dLost; lost = 0; dLost = 0; } else { base = (1 - losses) * net; dBase = (1 - losses) * kg; lost -= losses * net; dLost -= losses * kg; }
    const due = tax * base, back = y === n ? plant.land + plant.stock : 0;
    add(y, sales + income - cost - paid - due + back, kg - tax * dBase, { kg, sales, income, cost, loan: paid, interest, written, profit: net, taxed: base, tax: due, back });
  }
  return { flows, npv, slope, rows };
}

/** The price per kg at which the plant just earns the interest. */
export function priceAtReturn(plant, terms) {
  const size = Math.abs(plant.plant) + plant.stock + plant.land + plant.raw + plant.variable + plant.fixed + plant.income + 1;
  let low = -Infinity, high = Infinity, p = (plant.raw + plant.variable + plant.fixed - plant.income + plant.plant / terms.years) / plant.kg;
  for (let k = 0; k < 200; k++) {
    const { npv, slope } = cashFlow(plant, terms, p);
    if (!(slope > 0)) break;
    if (Math.abs(npv) <= 1e-12 * size * terms.years) return p;
    if (npv < 0) low = p; else high = p;
    const next = p - npv / slope;
    if (next === p) return p;
    // the exact step of this piece; the middle only if that step would leave what is already known
    p = next > low && next < high ? next : Number.isFinite(low + high) ? (low + high) / 2 : next;
    if (Number.isFinite(high - low) && high - low <= 1e-14 * Math.max(Math.abs(low), Math.abs(high))) return p;
  }
  throw fail("NO_CONVERGENCE", "The cost per kg after tax was not found: no price makes the plant earn the interest with these settings.");
}

/** The yearly return on the own money: the interest at which the flows are worth 0. null when they never turn from paying to earning, or turn more than once. */
export function returnOf(flows) {
  const signs = flows.filter(x => x !== 0).map(Math.sign), turns = signs.filter((s, k) => k && s !== signs[k - 1]).length, worth = i => flows.reduce((s, x, t) => s + x * (1 + i) ** -t, 0);
  if (turns !== 1 || signs[0] > 0) return null;
  let low = -0.9, high = 100;
  if (worth(low) < 0 || worth(high) > 0) return null;
  for (let k = 0; k < 200 && high - low > 1e-13; k++) { const mid = (low + high) / 2; if (worth(mid) > 0) low = mid; else high = mid; }
  return (low + high) / 2;
}

/** The terms from the settings (operating-settings.js, "after_tax"); on: which parts count, for the table of what each part adds. */
export function termsOf(set, { interest, years }, on = { loan: true, building: true, startup: true, tax: true }) {
  const get = k => set[k] ?? AFTER_TAX_DEFAULTS[k] ?? 0;
  return {
    interest, years, tax: on.tax ? get("tax") : 0, losses: get("losses"), off: writeOff({ us: (set.depreciation ?? "US") === "US", fall: set.depreciation === "falling", years: get("depreciation_years"), steam: get("steam_plant") }, years),
    building: on.building ? get("building") : [1], startup: { months: on.startup ? get("startup_months") : 0, product: get("startup_product"), raw: get("startup_raw_materials"), variable: get("startup_variable"), fixed: get("startup_fixed") },
    loan: on.loan ? get("loan") : 0, loan_interest: get("loan_interest"), loan_years: get("loan_years"),
  };
}

const STEPS = [["land", "the land"], ["loan", "the loan"], ["building", "the building time"], ["startup", "the start-up"], ["tax", "the income tax"]];
/**
 * lines: [{ kind: "raw" | "variable" | "fixed" | "income", key, cost, low, high }] in $ a year (key: what varies together; income is negative);
 * capital: { price, range, stock_share, owner } or null; fills: [{ key, fill, low, high, first, again: { year: times } }], what is replaced (replaced.js);
 * Owner's costs and first fills are money for the plant: paid in the shares of the building years, borrowed for with the loan's share, written off on the plant's schedule.
 * Only the stocks are a share of the plant alone. A later fill is a cost of the year in which it is bought, in full, also during the start-up.
 * land: { value, low, high } or null; kg a year; product: { value, low, high } per kg or null.
 */
export function afterTaxCost({ lines, capital, fills = [], land = null, kg, product = null }, set, money) {
  const terms = termsOf(set, money), cap = { value: capital?.price ?? 0, low: capital?.range[0] ?? 0, high: capital?.range[1] ?? 0 }, stock = capital?.stock_share ?? 0;
  /** The plant with everything at its value, one key at its low or high end. */
  const build = (key = null, end = null, withLand = true) => {
    const p = { kg, income: 0, raw: 0, variable: 0, fixed: 0, land: withLand && land ? (key === "land" ? land[end] : land.value) : 0 };
    for (const l of lines) { const x = l.key === key ? l[end] : l.cost; if (l.kind === "income") p.income -= x; else p[l.kind] += x; }
    const plant = key === "plant" ? cap[end] : cap.value; p.stock = stock * plant; p.plant = plant * (1 + (capital?.owner ?? 0));
    if (fills.length) p.extra = {};
    for (const f of fills) { const x = f.key === key ? f[end] : f.fill; if (f.first) p.plant += x; for (const [y, n] of Object.entries(f.again)) p.extra[y] = (p.extra[y] ?? 0) + n * x; }
    return p;
  };
  const keys = [...new Set([...lines.map(l => l.key), ...fills.map(f => f.key), "plant", ...(land ? ["land"] : [])])], price = priceAtReturn(build(), terms);
  /** Independent parts: the root of the sum of squares, down and up, of what each one does alone (as plant.js, spread). */
  const around = (at, f, more = []) => { const d = [0, 0]; for (const g of [...keys.flatMap(k => [f(build(k, "low")), f(build(k, "high"))]), ...more]) d[g < at ? 0 : 1] += (g - at) ** 2; return [at - Math.sqrt(d[0]), at + Math.sqrt(d[1])]; };
  const range = around(price, p => priceAtReturn(p, terms));

  // one part after the other, from the simple method (none of them) to the answer
  const on = { land: false, loan: false, building: false, startup: false, tax: false }, at = () => priceAtReturn(build(null, null, on.land), termsOf(set, money, on));
  const steps = [{ key: "simple", text: "simple method", per_kg: at(), adds: null }];
  for (const [key, text] of STEPS) {
    if ((key === "land" && !land) || (key === "loan" && !(terms.loan > 0)) || (key === "building" && terms.building.length === 1) || (key === "startup" && !(terms.startup.months > 0)) || (key === "tax" && !(terms.tax > 0))) continue;
    on[key] = true; const p = at(); steps.push({ key, text, per_kg: p, adds: p - steps.at(-1).per_kg });
  }
  let profit = null;
  if (product && capital) {
    const worth = (p, x = product.value) => cashFlow(p, terms, x).npv, npv = worth(build()), f = cashFlow(build(), terms, product.value).flows;
    profit = { npv: { price: npv, range: around(npv, worth, [worth(build(), product.low), worth(build(), product.high)]) }, return_per_year: returnOf(f) };
  }
  return { price, range, steps, rows: cashFlow(build(), terms, price).rows, profit, terms };
}

