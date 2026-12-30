/**
 * What the heating and cooling of a plant costs in a year with the utilities that its site has (proposal 0031, step A4; docs/models/heat-exchangers.md): the
 * amounts of ../flowsheet/heat-levels.js with the prices of the operating cost. No second list of prices and none by itself: what has no price is named.
 *
 *   heatUtilities(targets, { utilities, operating, operating_prices, assumptions, design }) → {
 *     levels: [{ id, utility, side, made?, P_kPa?, T_in_K, T_out_K, kW, amount, price, usd_per_GJ, cost_year, from_K, to_K, line }],
 *     pinches, not_served: { hot_kW, cold_kW }, by_price, hours_per_year, currency, year,
 *     compare: { today?, one, least, design? }, each { by_level: { id: kW }, not_served_kW, cost_year, known_cost_year }, today: [...], missing_prices, notes }
 *   pricedLevels(utilities, { operating, operating_prices, assumptions }) → the levels as heat-network.js takes them, with usd_per_GJ
 *   usualLevels(assumptions) → a list to start from
 *
 *  - operating, operating_prices: as costFlowsheet takes them (operating-settings.js): the saved settings and the user's private prices. Of them count the prices of
 *    utilities, hours_per_year and fired_heater_efficiency. assumptions: those of the machine list (sizes.js): the temperatures of the coolants and the steam levels.
 *  - price of a level: { price, per, currency } or { suggested } as in the operating cost, or { "from": "fuel" or "electricity", "gives": 0.85 }: made from gas or
 *    electricity at the price of the operating cost, gives = kW of heat or cold from 1 kW of it. Without one the operating cost's price for that utility counts.
 *  - steam that the plant makes is an income at the price of such steam, as in the operating cost.
 *  - compare: one = the least heating and cooling with a single hot and a single cold utility; least = with all levels; today = every heater and cooler as it is,
 *    each with one level; design = the exchangers of a design (heat-network.js). cost_year is null where a price is missing; known_cost_year is the sum of the rest.
 *
 * Usual steam pressures: 400, 150 and 20 psig, the three headers of the example that the US Department of Energy gives with its Steam System Assessment Tool, "a
 * heavy industry site with typical components and common operating conditions" (Steam System Tool Suite, Introduction Guide, 2009, pages Welcome-1, SSAT Module-6 and -23; public
 * domain); there also 85 % as the "typical best practice boiler efficiency for natural gas", on the gross heat content, as CHEPTA's gas prices are.
 */
import DATA from "../data/cost.json" with { type: "json" };
import { fail } from "../util/errors.js";
import { checkLevels, inOrder, resolveLevels, shareLevels } from "../flowsheet/heat-levels.js";
import { todaysLevels } from "../flowsheet/heat-network.js";
import { DEFAULTS, DIMENSIONS, checkOperating, checkOperatingPrices, mergeOperating, steamPriceAt } from "./operating-settings.js";
import { readPrice } from "./prices.js";
import { ASSUMPTIONS } from "./sizes.js";
import { utilityAmounts } from "./utilities.js";

const COOLANT_KEY = { "cooling water": "cooling_water_K", "chilled water": "chilled_water_K", brine: "brine_K" };
const PSI = 6.894757293, ATM = 101.325, GJ_PER_kWh = 0.0036;
const sum = v => v.reduce((a, b) => a + b, 0), num = v => typeof v === "number" && Number.isFinite(v);
/** The efficiency of a gas boiler to start from: the head of this file. */
export const GAS_BOILER = 0.85;
/** Steam pressures to start from, kPa (absolute). */
export const USUAL_STEAM = Object.freeze([["LP steam", 20], ["MP steam", 150], ["HP steam", 400]].map(([id, psig]) => Object.freeze({ id, P_kPa: Math.round(psig * PSI + ATM) })));
const broken = text => fail("BAD_INPUT", `Utilities: the list ${text}`, { where: [{ field: "utilities" }] });

/** A list to start from: the steam levels of the machine list, else the usual ones; the coolants of the machine list; a fired heater for what is hotter. */
export function usualLevels(assumptions = {}) {
  const own = assumptions?.steam_levels_K ?? [], gas = { from: "fuel", gives: GAS_BOILER };
  const steam = own.length ? [...own].sort((a, b) => a - b).map((T_K, i) => ({ id: `Steam ${i + 1}`, utility: "steam", T_K, price: { ...gas } })) : USUAL_STEAM.map(s => ({ id: s.id, utility: "steam", P_kPa: s.P_kPa, price: { ...gas } }));
  const cold = [["Cooling water", "cooling water"], ["Chilled water", "chilled water"], ["Refrigeration", "brine"]].map(([id, utility]) => ({ id, utility, ...coolant(utility, assumptions) }));
  return [...steam, { id: "Fired heater", utility: "fuel" }, ...cold];
}
/** The temperatures of a coolant as the machine list has them. */
export const coolant = (utility, assumptions = {}) => { const [T_in_K, T_out_K] = assumptions?.[COOLANT_KEY[utility]] ?? ASSUMPTIONS[COOLANT_KEY[utility]].value; return { T_in_K, T_out_K }; };

const set = ({ operating = null, operating_prices = null } = {}) => { checkOperatingPrices(operating_prices); return checkOperating(mergeOperating(operating, operating_prices), "operating") ?? {}; };

/** The price of one level in dollars per GJ of heat or cold: { usd_per_GJ, text, how }, or { lacks }. */
function priceOf(entry, l, op) {
  const who = `Utilities: ${l.id}`, U = op.utilities ?? {}, own = entry.price, u = { utility: l.utility, T_K: l.T_in_K, T_in_K: l.T_in_K, T_out_K: l.T_out_K };
  const made = (from, gives) => {
    if (!U[from]) return { lacks: from === "fuel" ? "the price of gas or fuel" : "the price of electricity" };
    const p = readPrice(U[from], `${who}, the price of ${from}`, { takes: DIMENSIONS[from], what: from });
    return { usd_per_GJ: p.value / gives, text: `from ${from === "fuel" ? "fuel" : "electricity"} at ${p.text}`, how: `1 kW of ${from} gives ${+gives.toPrecision(4)} kW; ${p.how}` };
  };
  if (own?.from != null) {
    const strange = Object.keys(own).find(k => !["from", "gives"].includes(k));
    if (strange) throw fail("BAD_INPUT", `${who}: unknown field "${strange}" in its price. Known: from, gives.`);
    if (!["fuel", "electricity"].includes(own.from)) throw fail("BAD_INPUT", `${who}: "from" is "fuel" or "electricity" (got ${JSON.stringify(own.from)}).`);
    if (own.gives == null) return { lacks: `how many kW 1 kW of ${own.from} gives` };
    if (!(num(own.gives) && own.gives > 0)) throw fail("BAD_INPUT", `${who}: "gives" is the kW of heat or cold from 1 kW of ${own.from}, a number above 0 (got ${JSON.stringify(own.gives)}).`);
    if (own.from === "fuel" && l.side === "hot" && own.gives > 1) throw fail("BAD_INPUT", `${who}: 1 kW of fuel cannot give ${own.gives} kW of heat: the efficiency is at most 1.`);
    return made(own.from, own.gives);
  }
  if (own == null && l.utility === "fuel") return op.fired_heater_efficiency ? made("fuel", op.fired_heater_efficiency) : { lacks: "the efficiency of the fired heater" };
  const given = own ?? (l.utility === "steam" ? steamPriceAt(U.steam, l.T_in_K) : U[l.utility]);
  if (!given) return { lacks: "a price" };
  const { T_K: _t, ...rest } = given, p = readPrice(rest, `${who}, its price`, { takes: DIMENSIONS[l.utility], what: l.utility }), per = l.utility === "fuel" ? { GJ: 1 } : utilityAmounts(1 / 0.0036, u);
  if (per[p.dimension] == null) throw fail("BAD_INPUT", `${who}: a price per ${p.per} cannot be used here. Give it per GJ.`);
  return { usd_per_GJ: p.value * per[p.dimension], text: p.text, how: own ? p.how : `${p.how}, of the operating cost` };
}

/** The levels with their temperatures and prices. An income (steam made by the plant) has a price below zero. */
export function pricedLevels(utilities, o = {}) {
  const op = set(o), list = checkLevels(utilities, broken).map(x => (COOLANT_KEY[x.utility] && x.T_in_K == null ? { ...x, ...coolant(x.utility, o.assumptions) } : x));
  return resolveLevels(list, broken).map((l, i) => {
    const p = priceOf(list[i], l, op), s = l.made ? -1 : 1;
    return p.lacks ? { ...l, lacks: p.lacks } : { ...l, usd_per_GJ: s * p.usd_per_GJ, price: { text: p.text, how: p.how } };
  });
}

const SHOWN = { steam: ["kg", "t/h", 1e-3], "cooling water": ["m3", "m³/h", 1], "chilled water": ["m3", "m³/h", 1], "hot water": ["m3", "m³/h", 1] };

export function heatUtilities(targets, o = {}) {
  const strange = Object.keys(o).find(k => !["utilities", "levels", "operating", "operating_prices", "assumptions", "design"].includes(k));
  if (strange) throw fail("BAD_INPUT", `Utilities: unknown option ${strange}. Known: utilities, operating, operating_prices, assumptions, design.`);
  const levels = o.levels ?? pricedLevels(o.utilities, o), hours = set(o).hours_per_year ?? DEFAULTS.hours_per_year, of = new Map(levels.map(l => [l.id, l])), shared = shareLevels(targets, levels), notes = [];
  const year = (id, kW) => (kW > 0 ? (of.get(id).usd_per_GJ == null ? null : kW * GJ_PER_kWh * hours * of.get(id).usd_per_GJ) : 0);
  /** A column of the comparison. */
  const column = (by_level, open) => {
    const costs = Object.entries(by_level).map(([id, kW]) => year(id, kW)), known = sum(costs.filter(c => c != null));
    return { by_level, not_served_kW: open, cost_year: open > 0 || costs.includes(null) ? null : known, known_cost_year: known };
  };
  const added = rows => { const out = {}; for (const r of rows) if (r.level != null) out[r.level] = (out[r.level] ?? 0) + r.kW; return column(out, sum(rows.filter(r => r.level == null).map(r => r.kW))); };

  const rows = levels.map((l, i) => {
    const { kW, from_K, to_K, line } = shared.levels[i], shown = SHOWN[l.utility], a = shown && kW > 0 ? utilityAmounts(kW, { utility: l.utility, T_K: l.T_in_K, T_in_K: l.T_in_K, T_out_K: l.T_out_K }) : null;
    return { ...l, kW, amount: a?.[shown[0]] != null ? { value: a[shown[0]] * shown[2], unit: shown[1] } : null, cost_year: year(l.id, kW), from_K, to_K, line };
  });
  // the same least heating and cooling with one hot and one cold utility that is hot or cold enough for all of it
  const single = side => {
    const need = side === "hot" ? targets.hot_utility_kW : targets.cold_utility_kW;
    if (!(need > 0)) return [];
    const { list } = inOrder(levels.filter(l => !l.made), side), l = list.find(x => { const r = shareLevels(targets, [x]).not_served; return !(r[`${side}_kW`] > 0); });
    return [{ level: l?.id ?? null, kW: need }];
  };
  const compare = { one: added([...single("hot"), ...single("cold")]), least: column(Object.fromEntries(rows.filter(r => r.kW > 0).map(r => [r.id, r.kW])), shared.not_served.hot_kW + shared.not_served.cold_kW) };
  // the plant of today raises no steam unless it is drawn; targets made from streams by hand have no plant
  const today = targets.blocks ? todaysLevels(targets, levels.filter(l => !l.made)) : null;
  if (today) compare.today = added(today);
  if (o.design) {
    const units = o.design.exchangers.filter(x => x.kind !== "exchanger").map(x => ({ level: x.level, kW: x.duty_kW })), open = o.design.uncovered.map(x => ({ level: x.level, kW: x.duty_kW }));
    compare.design = added([...units, ...open]);
  }
  const used = new Set(Object.values(compare).flatMap(c => Object.keys(c.by_level).filter(id => c.by_level[id] > 0))), missing_prices = levels.filter(l => used.has(l.id) && l.lacks).map(l => ({ id: l.id, lacks: l.lacks }));
  for (const [side, word] of [["hot", "heating"], ["cold", "cooling"]]) {
    const mine = levels.filter(l => l.side === side);
    if (mine.length > 1 && targets[`${side}_utility_kW`] > 0 && !shared.by_price[side]) notes.push(`Not every ${word} utility has a price, so the ${side === "hot" ? "coldest that is hot" : "warmest that is cold"} enough comes first.`);
    const open = shared.not_served[`${side}_kW`], T = mine.map(l => l.T_in_K);
    if (open > 0) notes.push(mine.length ? `${+open.toPrecision(4)} kW of ${word} cannot be served: they are needed ${side === "hot" ? `above ${(Math.max(...T) - targets.dTmin_K - 273.15).toFixed(1)}` : `below ${(Math.min(...T) + targets.dTmin_K - 273.15).toFixed(1)}`} °C or too close to a pinch. Add a utility that is ${side === "hot" ? "hotter" : "colder"}.` : `The list has no utility for the ${+open.toPrecision(4)} kW of ${word}.`);
  }
  if (rows.some(r => r.made && r.kW > 0)) notes.push("Steam made by the plant counts as an income only if somebody uses it. It is raised from water at its boiling point; warming the water before is not counted.");
  if (levels.some(l => used.has(l.id) && l.T_in_K == null)) notes.push("A fired or electric heater is taken as hot enough for everything. The heat that its flue gas could still give is not counted.");
  return { dTmin_K: targets.dTmin_K, hours_per_year: hours, currency: "USD", year: DATA.year, levels: rows, pinches: shared.pinches, not_served: shared.not_served, by_price: shared.by_price, compare, ...(today ? { today } : {}), missing_prices, notes };
}
