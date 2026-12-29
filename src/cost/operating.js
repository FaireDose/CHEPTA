/**
 * The cost of running a plant and the cost of a kilogram of its product (roadmap E3 and E4; proposal 0032, section 5; docs/COST_METHOD.md, docs/models/cost.md).
 *
 *   operatingCost(project, result, { settings, prices, assumptions, machines, plant }) → the answer below, for a solved flowsheet
 *   operatingCostOf({ streams, uses, raised, power, made, missing, notes, capital }, settings, prices) → the same from plain numbers
 *
 *  - settings: what the user sets (OPERATING_SETTINGS; checkOperating checks it); prices: the same price fields from the user's private file: used, never returned as settings;
 *  - plant: the answer of costFlowsheet or pricePlant, whose installed plant by type of machine, with its own range, is paid back over the years.
 *
 * Rules: no default price; a thing without a price is named in `missing` and never counted as zero; only streams that cross the plant's border count, so a recycle
 * costs nothing and a purge counts once, where it leaves; steam and power made in the plant are an income only when the user says so.
 * Total of a year = raw materials + waste - by-products + utilities + labour and its shares + maintenance + insurance + the yearly charge of the plant
 * (economics.js, EPA's formulas). Cost per kg = that total / kg of the main product. USD of 2025.
 * settings.method "after tax": the same, and under "after_tax" the cost per kg with income tax, building time, start-up and a loan (after-tax.js). The rest of
 * the answer does not change with it.
 * Range: the plant cost and every price are taken as independent, their parts combined as the root of the sum of squares (plant.js, spread).
 */
import DATA from "../data/operating-cost.json" with { type: "json" };
import COST from "../data/cost.json" with { type: "json" };
import { fail } from "../util/errors.js";
import { flowsheetSystem, normalizeFlowsheet } from "../flowsheet/document.js";
import { checkUserData } from "../thermo/user-data.js";
import { listMachines } from "./machines.js";
import { spread } from "./plant.js";
import { ASSUMPTIONS, degC, sig } from "./sizes.js";
import { afterTaxCost } from "./after-tax.js";
import { COUNTRIES, COUNTRY_NOTES, countrySource, sourceOfTax, withCountry } from "./countries.js";
import AFTER from "../data/after-tax-cost.json" with { type: "json" };
import { capitalRecoveryFactor, paybackYears } from "./economics.js";
import { EXPONENTS, OWNER, RANGE_SOURCES, whatMatters } from "./matters.js";
import { boughtAgain, readReplaced, worthOfAll } from "./replaced.js";
import { EUR, readPrice, sourceOf } from "./prices.js";
import { flowsheetUtilities } from "./utilities.js";
import { DEFAULTS, SHARES, checkOperating, checkOperatingPrices, mergeOperating } from "./operating-settings.js";

export const GROUPS = Object.freeze(["raw materials", "waste", "by-products", "leaves without a price", "utilities", "labour", "plant upkeep", "replaced parts", "capital"]);
const FULL = COST.plant.additional_direct * COST.plant.indirect;
const isObj = v => v != null && typeof v === "object" && !Array.isArray(v), sum = v => v.reduce((a, b) => a + b, 0);

// ------------------------------------------------------------ rounding for people
/** Dollars per kg: two decimals from 0.1 $, three figures below, and never a figure lost: 0.0120 is "0.012 $". */
export function perKgText(x) {
  const a = Math.abs(x), t = a >= 100 ? Math.round(a).toLocaleString("en-US") : a >= 10 ? a.toFixed(1) : a >= 0.1 || a === 0 ? a.toFixed(2) : a.toLocaleString("en-US", { maximumSignificantDigits: 3 });
  return `${x < 0 ? "-" : ""}${t} $`;
}
/** Dollars a year with two or three figures. */
export function yearText(x) {
  const a = Math.abs(x), s = x < 0 ? "-" : "";
  if (a >= 999500) return `${s}${a >= 1e8 ? Math.round(a / 1e6).toLocaleString("en-US") : (a / 1e6).toFixed(a >= 1e7 ? 1 : 2)} million $`;
  return `${s}${(a > 0 ? Number(a.toPrecision(a >= 1e5 ? 3 : 2)) : 0).toLocaleString("en-US")} $`;
}

// ------------------------------------------------------------ the calculation
const FROM_DAVIS = "R. Davis et al. 2013, NREL";
export function operatingCostOf(plain, settings = {}, prices = null) {
  const saved = checkOperating(settings) ?? {}, set = checkOperatingPrices(prices) ? checkOperating(mergeOperating(saved, prices), "your operating prices") : saved;
  const { streams = [], uses = [], raised = [], power = [], made = [], capital: found = null } = plain, get = k => set[k] ?? DEFAULTS[k], share = k => set.shares?.[k] ?? DEFAULTS[k] ?? 0;
  const hours = get("hours_per_year"), i = get("interest"), n = get("years"), lines = [], missing = [...(plain.missing ?? [])], warnings = [], notes = [...(plain.notes ?? [])];
  const sources = new Set(["davis-2013", "epa-ccm-2017"]), miss = (what, id, text, give, effect = "raises") => missing.push({ what, id, text, give, effect });
  const inKg = s => `${sig(s.kg_h)} kg/h`;

  /** One line: q holds the amounts per hour that a price can be for; sign -1: an income. */
  function line(group, id, name, q, show, given, { sign = 1, what = null, how = null, lack } = {}) {
    const amount = show && { value: show[0], unit: `${show[1]}/h`, per_year: show[0] * hours, year_unit: show[1] }, head = { group, id, name, amount, ...(how ? { how } : {}) };
    if (!given) { lines.push({ ...head, status: "no price", price: null, cost_year: null, range: null }); lack?.(); return; }
    const { role, of, T_K, ...rest } = given, p = readPrice(rest, name, { what });
    if (q[p.dimension] == null) {
      if (!Object.keys(q).length) { lines.push({ ...head, status: "no amount", price: { text: p.text, how: p.how }, cost_year: null, range: null }); return; }
      throw fail("BAD_INPUT", `${name}: a price per ${p.per} cannot be used, because that amount is not known. Give it per ${Object.keys(q).join(" or ").replace("m3", "m³")}.`);
    }
    p.source_ids.forEach(s => sources.add(s));
    const year = sign * q[p.dimension] * hours, ends = [p.low * year, p.high * year].sort((a, b) => a - b);
    lines.push({ ...head, status: "priced", price: { text: p.text, how: p.how, ...(p.suggested ? { suggested: p.suggested } : {}) }, cost_year: p.value * year, range: ends });
  }

  // ---------------------------------------------- streams that cross the border
  const outs = streams.filter(s => s.direction === "out" && s.kg_h > 0), ask = set.product ?? {}, only = outs.length === 1 ? outs[0] : null;
  let main = ask.stream != null ? outs.find(s => s.id === ask.stream) : only, product = null;
  if (ask.stream != null && !main) miss("product", ask.stream, `The main product ${ask.stream} is not a stream that leaves the plant. ${outs.length ? `These leave: ${outs.map(s => s.id).join(", ")}.` : ""}`, "product.stream");
  else if (!main) miss("product", null, `Which stream is the main product? ${outs.length ? `These leave the plant: ${outs.map(s => `${s.id} (${inKg(s)}${s.mostly ? `, mostly ${s.mostly}` : ""})`).join(", ")}.` : "No stream leaves the plant."}`, "product.stream");
  if (main) {
    const part = ask.component, kg = part == null ? main.kg_h : main.components?.[part]?.kg;
    if (part != null && !(kg > 0)) { miss("product", main.id, `${main.id} holds no ${part}. It holds: ${Object.keys(main.components ?? {}).join(", ")}.`, "product.component"); main = null; }
    else {
      product = { stream: main.id, component: part ?? null, kg_h: kg, t_year: kg * hours / 1000, name: part ? `${part.replace(/-/g, " ")} in ${main.id}` : `${main.name ?? main.id}`, chosen: ask.stream != null };
      if (part != null && main.kg_h - kg > 1e-6 * main.kg_h) notes.push(`Of ${main.id} only the ${part.replace(/-/g, " ")} counts as product, ${sig(100 * kg / main.kg_h)} % of its mass; the rest has no value.`);
      if (ask.stream == null) notes.push(`${main.id} is taken as the main product, because it is the only stream that leaves.`);
    }
  }
  for (const s of streams) {
    if (!(s.kg_h > 0) || (main && s.id === main.id)) continue;
    const given = set.streams?.[s.id], into = s.direction === "in", role = given?.role ?? (into ? "raw material" : null), name = s.name && s.name !== s.id ? `${s.id}, ${s.name}` : s.id;
    if (given && !into && role == null) throw fail("BAD_INPUT", `streams, ${s.id}: it leaves the plant: say its role, "by-product" (an income) or "waste" (a cost).`);
    if (given && into !== (role === "raw material")) throw fail("BAD_INPUT", `streams, ${s.id}: it ${into ? "enters the plant, so its role is \"raw material\"" : "leaves the plant, so its role is \"by-product\" or \"waste\""}.`);
    const of = given?.of, part = of == null ? null : s.components?.[of];
    if (of != null && !(part?.kg > 0)) throw fail("BAD_INPUT", `streams, ${s.id}: it holds no "${of}". It holds: ${Object.keys(s.components ?? {}).join(", ")}.`);
    const q = part ?? { kg: s.kg_h, ...(s.kmol_h != null ? { kmol: s.kmol_h } : {}) }, more = s.mostly ? `, mostly ${s.mostly}` : "";
    line(into ? "raw materials" : role === "by-product" ? "by-products" : role === "waste" ? "waste" : "leaves without a price", s.id, of ? `${name}, its ${of.replace(/-/g, " ")}` : name, q, [q.kg, "kg"], given, { sign: role === "by-product" ? -1 : 1, what: "stream",
      lack: () => (into ? miss("price", s.id, `${s.id} enters with ${inKg(s)}${more}: no price.`, `streams.${s.id}`) : miss("price", s.id, `${s.id} leaves with ${inKg(s)}${more}: sold or waste? No price.`, `streams.${s.id}, with its role`, "unknown")) });
  }
  const border = new Set(streams.map(s => s.id));
  for (const id of Object.keys(set.streams ?? {})) if (!border.has(id)) warnings.push({ code: "STREAM_INSIDE", id, message: `The price of ${id} is not used: ${plain.inside?.includes(id) ? "this stream stays inside the plant, and what goes round is not bought" : "the flowsheet has no such stream at its border"}.` });
  if (main && set.streams?.[main.id]) warnings.push({ code: "PRODUCT_PRICE", id: main.id, message: `${main.id} is the main product: give its price as the selling price of the product; the one given for the stream is not used.` });

  // ---------------------------------------------- utilities
  const bySort = new Map();
  for (const [list, sign] of [[uses, 1], [raised, -1]]) for (const u of list) {
    const key = `${sign}|${u.utility}|${u.utility === "steam" ? u.T_K.toFixed(1) : ""}`;
    if (!bySort.has(key)) bySort.set(key, { ...u, sign, ids: [], amounts: { ...u.amounts } }); else { const a = bySort.get(key).amounts; for (const k of Object.keys(a)) if (u.amounts[k] == null) delete a[k]; else a[k] += u.amounts[k]; }
    bySort.get(key).ids.push(u.id);
  }
  const steamPrice = T => { const p = set.utilities?.steam; return Array.isArray(p) ? [...p].sort((a, b) => a.T_K - b.T_K).find(x => x.T_K >= T - 0.05) : p; };
  const thin = uses.filter(u => u.utility === "steam" && u.T_K < 373.15 - 0.05 && u.how !== "your steam");
  if (thin.length) notes.push(`${thin.map(u => u.id).join(", ")}: the machine list takes steam of ${thin.map(u => degC(u.T_K)).join(", ")}, 25 K above the process. That is steam under vacuum; most plants would use their lowest steam level or hot water. Give the steam levels of the plant.`);
  const SHOW = { steam: ["kg", "t", 1e-3], "cooling water": ["m3", "m³", 1], "chilled water": ["m3", "m³", 1], "hot water": ["m3", "m³", 1] };
  for (const u of [...bySort.values()].filter(u => u.utility !== "electricity")) {
    const [k, unit, f] = SHOW[u.utility] ?? ["GJ", "GJ", 1], credit = u.sign < 0, name = `${credit ? "steam raised, income" : u.utility}${u.utility === "steam" ? `, ${degC(u.T_K)}` : ""}`, given = u.utility === "steam" ? steamPrice(u.T_K) : set.utilities?.[u.utility];
    const level = u.utility === "steam" && Array.isArray(set.utilities?.steam);
    line("utilities", `${credit ? "raised " : ""}${u.utility}${u.utility === "steam" ? ` ${degC(u.T_K)}` : ""}`, name, u.amounts, u.amounts[k] == null ? null : [u.amounts[k] * f, unit], given, { sign: u.sign, what: u.utility, how: `for ${u.ids.join(", ")}`,
      lack: () => miss("price", u.utility, `${name}: ${u.amounts[k] == null ? "" : `${sig(u.amounts[k] * f)} ${unit}/h `}for ${u.ids.join(", ")}: no price${level ? " for steam that hot" : ""}.`, `utilities["${u.utility}"]`, credit ? "lowers" : "raises") });
  }
  const users = [...power.map(p => [p.id, p.kW]), ...uses.filter(u => u.utility === "electricity").map(u => [u.id, u.duty_kW])], kW = sum(users.map(u => u[1])), makes = sum(made.map(m => m.kW));
  if (kW > 0) line("utilities", "electricity", "electricity", { GJ: kW * 0.0036 }, [kW, "kWh"], set.utilities?.electricity, { what: "electricity", how: `for ${users.map(u => u[0]).join(", ")}`, lack: () => miss("price", "electricity", `Electricity: ${sig(kW)} kW for ${users.map(u => u[0]).join(", ")}: no price.`, "utilities.electricity") });
  if (makes > 0 && set.sell_power) {
    const own = set.utilities?.["electricity sold"];
    line("utilities", "electricity sold", "electricity made, income", { GJ: makes * 0.0036 }, [makes, "kWh"], own ?? set.utilities?.electricity, { sign: -1, what: "electricity", how: `from ${made.map(m => m.id).join(", ")}${own ? "" : "; at the price you pay for electricity"}`, lack: () => miss("price", "electricity sold", `Electricity made by ${made.map(m => m.id).join(", ")}, ${sig(makes)} kW: no price.`, "utilities[\"electricity sold\"]", "lowers") });
  } else if (makes > 0) notes.push(`${made.map(m => m.id).join(", ")} could make ${sig(makes)} kW of electricity. It is not counted as an income unless you say that it is sold.`);

  // ---------------------------------------------- people
  const plainLine = (group, id, name, cost, range, how) => lines.push({ group, id, name, amount: null, status: "priced", price: null, cost_year: cost, range, how });
  if (set.labour == null) miss("labour", "labour", "Labour: how many people work there, and what does one cost?", "labour.people, labour.price");
  else if (set.labour.people > 0) {
    const { people, hours_per_person, ...given } = set.labour, p = readPrice(given, "labour", { what: "labour" }), work = people * (p.dimension === "hour" ? hours_per_person : 1), s = [p.value, p.low, p.high].map(v => v * work);
    p.source_ids.forEach(x => sources.add(x));
    lines.push({ group: "labour", id: "salaries", name: `salaries of ${sig(people)} people`, amount: null, status: "priced", price: { text: p.text, how: p.how, ...(p.suggested ? { suggested: p.suggested } : {}) }, cost_year: s[0], range: [s[1], s[2]] });
    const lead = share("supervision"), over = share("overhead"), part = f => [f * s[0], [f * s[1], f * s[2]]];
    if (lead > 0) plainLine("labour", "supervision", "supervision", ...part(lead), `${sig(100 * lead)} % of the salaries`);
    if (over > 0) plainLine("labour", "overhead", "social cost and overhead", ...part(over * (1 + lead)), `${sig(100 * over)} % of the salaries${lead > 0 ? " and supervision" : ""}`);
  } else notes.push("No labour is counted: you gave 0 people.");

  // ---------------------------------------------- the plant and its money
  let capital = null;
  if (set.plant_cost) {
    const p = readPrice({ per: "year", ...set.plant_cost }, "plant_cost", { takes: ["year"] });
    capital = { price: p.value, range: [p.low, p.high], from: "your installed plant cost", check: null, installed_equipment: p.value / FULL };
  } else if (found?.by_type?.price > 0) {
    const a = found.by_type, b = found.check;
    capital = { price: a.price, range: a.range, from: "the machine list, by a factor for each type of machine", check: b ? { price: b.price } : null, installed_equipment: found.installed_equipment ?? a.price / FULL };
    for (const m of found.missing ?? []) miss("machine", m.id, `${m.id}${m.kind ? ` (${m.kind})` : ""} has no price, so it is not in the plant cost.`, "its size or your price under machines, or plant_cost");
  } else miss("plant", null, `The installed plant has no cost${found?.missing?.length ? `: no price for ${found.missing.map(m => m.id).join(", ")}` : ""}. Its yearly charge, maintenance and insurance are not counted.`, "the missing sizes, or plant_cost");
  const stock = get("working_capital"), owner = share("owner"), fills = [], factor = capitalRecoveryFactor(i, n), upkeep = capital ? [["maintenance", `maintenance, ${sig(100 * share("maintenance"))} % of the installed machines (${yearText(capital.installed_equipment)})`, share("maintenance") * capital.installed_equipment / capital.price, "of the machines as installed, not of the whole plant with its engineering"], ["insurance", "insurance and local tax", share("insurance"), `${sig(100 * share("insurance"))} % of the installed plant`],
    ["administration", "head office, sales, research", share("administration"), `${sig(100 * share("administration"))} % of the installed plant`]].filter(u => u[2] > 0) : [];
  if (capital) {
    const at = f => [f * capital.price, capital.range.map(x => f * x)];
    for (const [id, name, f, how] of upkeep) plainLine("plant upkeep", id, name, ...at(f), how);
    plainLine("capital", "plant", "the plant, paid back", ...at(factor), `${sig(100 * factor)} % of the installed plant each year: ${n} years, ${sig(100 * i)} % interest`);
    if (owner > 0) plainLine("capital", "owner", "owner's costs, paid back", ...at(owner * factor), `${sig(100 * owner)} % of the installed plant, paid back like the plant`);
    if (stock > 0) plainLine("capital", "stocks", "interest on stocks and open bills", ...at(stock * i), `${sig(100 * stock)} % of the installed plant, × ${sig(100 * i)} %`);
  }

  // what wears out: the first fill is paid with the plant, the later ones are spread over its life at the same interest
  for (const r of set.replaced ?? []) {
    const x = readReplaced(r);
    if (x.lacks) { miss("replaced", x.name, `${x.name}, replaced from time to time: no ${x.lacks.join(" and no ")}.`, "replaced, with price and life_years"); continue; }
    x.source_ids.forEach(s => sources.add(s)); fills.push(x);
    const again = factor * worthOfAll(x.life, n, i), put = (group, id, name, f, how) => lines.push({ group, id, name, replaced: x.name, amount: null, status: "priced", price: { text: x.text, how: x.how }, cost_year: f * x.fill, range: [f * x.low, f * x.high], how });
    if (x.first) put("capital", `first fill of ${x.name}`, `first fill of ${x.name}, paid back`, factor, `${yearText(x.fill)} for one fill, paid with the plant`);
    if (again > 0) put("replaced parts", x.name, `${x.name}, replaced`, again, `${yearText(x.fill)} for one fill, every ${sig(x.life)} ${x.life === 1 ? "year" : "years"}; spread over the ${n} years with the interest`);
    else notes.push(`${x.name} lasts as long as the plant: it is never replaced.`);
  }

  // ---------------------------------------------- totals
  const priced = lines.filter(l => l.cost_year != null), yearly = sum(priced.map(l => l.cost_year)), kg = product ? product.kg_h * hours : null;
  const perPlant = capital ? sum(upkeep.map(u => u[2])) + factor * (1 + owner) + stock * i : 0;
  // one group for each independent thing: the plant with all that follows from it, the people, every price
  const groupOf = l => (l.replaced ? `replaced ${l.replaced}` : ["plant upkeep", "capital"].includes(l.group) ? "plant" : l.group === "labour" ? "labour" : l.group === "utilities" ? l.id.replace(/^raised /, "").replace(/ [\d.-]+ °C$/, "").replace(/ sold$/, set.utilities?.["electricity sold"] ? " sold" : "") : `stream ${l.id}`);
  const all = priced.length ? spread(priced.map(l => [groupOf(l), l.cost_year, ...l.range])) : { price: 0, range: [0, 0] };
  for (const l of priced) { l.per_kg = kg ? l.cost_year / kg : null; l.share = yearly > 0 ? l.cost_year / yearly : null; }
  const atLeast = missing.some(m => m.effect !== "lowers"), open = missing.filter(m => m.effect !== "raises").map(m => m.id), before = open.length ? `, before any income from ${open.join(", ")}` : "";
  const say = (x, range, text, unit) => ({ price: x, range, at_least: atLeast, text: `${atLeast ? "at least " : ""}${text(x)}${unit}${before}`, range_text: `${text(range[0])} to ${text(range[1])}` });
  const groups = Object.fromEntries(GROUPS.map(g => [g, sum(priced.filter(l => l.group === g).map(l => l.cost_year))])), money = groups.capital, running = yearly - money;
  const cost_per_kg = kg && priced.length ? say(yearly / kg, all.range.map(x => x / kg), perKgText, " per kg") : null;
  const other = capital?.check && kg ? { ...capital.check, price: (yearly + perPlant * (capital.check.price - capital.price)) / kg } : null;

  // ---------------------------------------------- with a selling price: is it worth it?
  let profit = null;
  if (product && set.product?.price) {
    const p = readPrice(set.product.price, "product.price", { takes: ["kg"] }), income = [p.value, p.low, p.high].map(v => v * kg);
    p.source_ids.forEach(s => sources.add(s));
    const all2 = spread([...priced.map(l => [groupOf(l), l.cost_year, ...l.range]), ["product", -income[0], -income[2], -income[1]]]), left = income[0] - running;
    // the yearly charge is the same money as the plant today (EPA, equation 2.7), so the present value is what is left above it / the recovery factor
    profit = capital && { product_price: { text: p.text, how: p.how }, income_year: income[0], left_year: left, npv: { price: -all2.price / factor, range: [-all2.range[1] / factor, -all2.range[0] / factor], at_most: atLeast }, payback_years: paybackYears(capital.price * (1 + owner) + sum(fills.map(x => (x.first ? x.fill : 0))), left) };
    if (profit) profit.text = `Sold at ${p.text}: net present value ${atLeast ? "at most " : ""}${yearText(profit.npv.price)} (range ${yearText(profit.npv.range[0])} to ${yearText(profit.npv.range[1])}); ${profit.payback_years == null ? "the income does not cover the running cost, so the plant never pays itself back" : `the plant pays itself back in ${atLeast ? "at least " : ""}${sig(profit.payback_years, 2)} years`}.`;
  }

  // ---------------------------------------------- what matters most: each thing at a realistic low and high; with nothing but the plant priced there is nothing to compare
  const matters = !priced.some(l => !["plant upkeep", "capital"].includes(l.group)) ? [] : whatMatters({
    variable: priced.filter(l => ["raw materials", "waste", "by-products", "utilities"].includes(l.group)).map(l => ({ id: l.id, name: l.name, group: l.group, cost: l.cost_year, low: l.range[0], high: l.range[1] })),
    labour: groups.labour, plant: capital && { price: capital.price, low: capital.range[0], high: capital.range[1], own: !!set.plant_cost }, upkeep: sum(upkeep.map(u => u[2])), owner: capital ? owner : 0, stock: capital ? stock : 0, interest: i, years: n, hours, kg, replaced: fills }, set.ranges);

  const assumptions = Object.entries(DATA.defaults).map(([key, d]) => {
    const mine = SHARES.includes(key) ? set.shares?.[key] : set[key];
    return { key, value: mine ?? d.value, unit: d.unit, text: d.text, yours: mine != null, source: mine != null ? null : FROM_DAVIS };
  });
  // ---------------------------------------------- the same year by year, with tax, building time and start-up
  let after = null;
  if (set.method === "after tax") {
    const land = set.after_tax?.land && readPrice({ per: "year", ...set.after_tax.land }, "after_tax.land", { takes: ["year"] }), sold = set.product?.price && readPrice(set.product.price, "product.price", { takes: ["kg"] });
    after = afterTaxAnswer({ set, lines: priced, groupOf, kg, capital: capital && { ...capital, stock_share: stock, owner }, fills: fills.map(x => ({ key: `replaced ${x.name}`, fill: x.fill, low: x.low, high: x.high, first: x.first, again: boughtAgain(x.life, n) })), land, sold, money: { interest: i, years: n }, simple: cost_per_kg, say, atLeast });
    after.source_ids.forEach(s => sources.add(s)); delete after.source_ids;
  } else if (set.after_tax) warnings.push({ code: "AFTER_TAX_NOT_USED", id: null, message: "There are settings for income tax and building time, but the simple method is chosen: they are not used." });
  if (set.method !== "after tax" && (set.country ?? "US") !== "US") warnings.push({ code: "COUNTRY_NOT_USED", id: null, message: `${COUNTRIES[set.country]} is chosen, but the simple method is the same for every country: only the starting values for income tax and write-off differ.` });
  if (makes === 0 && set.sell_power) warnings.push({ code: "NOTHING_SOLD", id: null, message: "Selling electricity has no effect: no block of the flowsheet makes power." });
  for (const m of matters) if (m.source) sources.add(m.source);
  if (owner === 0) OWNER.sources.forEach(s => sources.add(s));
  return {
    chepta_operating: 1, currency: COST.currency, year: COST.year, hours_per_year: hours, complete: !missing.length, missing, product, replaced: set.replaced?.length ?? 0,
    cost_per_kg, check: other && { ...other, text: `${perKgText(other.price)} per kg with one factor for the whole plant` },
    ...(set.country === "DE" && cost_per_kg ? { euro: inEuro(cost_per_kg, after?.cost_per_kg) } : {}),
    year_total: say(all.price, all.range, yearText, " a year"), running_year: running, groups, lines, capital: capital && { ...capital, interest: i, years: n, recovery_factor: factor, stock_share: stock, owner_share: owner },
    owner: { share: owner, low: OWNER.low, high: OWNER.high, text: owner > 0 ? `Owner's costs: ${sig(100 * owner)} % of the installed plant, as you gave them.` : `Owner's costs (start-up, spare parts, first fill, fees) are not counted. In five published plants they were ${Math.round(100 * OWNER.low)} to ${Math.round(100 * OWNER.high)} % on top of the plant.` },
    profit, ...(after ? { after_tax: after } : {}), matters, size_exponents: { plant: set.ranges?.plant_exponent ?? EXPONENTS.plant.value, labour: set.ranges?.labour_exponent ?? EXPONENTS.labour.value }, utilities: { uses, raised, power, made }, assumptions, notes, warnings,
    sources: Object.fromEntries([...sources].map(s => [s, sourceOf(s) ?? RANGE_SOURCES[s] ?? AFTER.sources[s] ?? countrySource(s)])),
  };
}

/** For Germany the cost per kg also in euros, beside the dollars: a help for reading, no second currency. */
function inEuro(simple, taxed) {
  const e = x => perKgText(x.price / EUR).replace("$", "€"), least = x => (x.at_least ? "at least " : "");
  return { usd_per_eur: EUR, per_kg: simple.price / EUR, ...(taxed ? { after_tax_per_kg: taxed.price / EUR } : {}), text: `In euros: ${least(simple)}${e(simple)} per kg${taxed ? `; with tax and building time ${least(taxed)}${e(taxed)} per kg` : ""} (1 euro = ${EUR.toPrecision(4)} $, the mean of ${COST.year}).` };
}

// ------------------------------------------------------------ with income tax and building time
const percentText = x => `${sig(100 * x)} %`, LIST = w => (w.length > 1 ? `${w.slice(0, -1).join(", ")} and ${w.at(-1)}` : w[0]);
/** The answer under "after_tax": the cost per kg, what each part adds, the money of every year, what a selling price would earn, the settings, and what is still left out. */
function afterTaxAnswer({ set, lines, groupOf, kg, capital, fills, land, sold, money, simple, say, atLeast }) {
  const own = set.after_tax ?? {}, country = set.country ?? "US", used = withCountry(own, country), get = k => used[k] ?? 0, way = used.depreciation, us = way === "US", ids = new Set(["davis-2013"]);
  const assumptions = Object.entries(AFTER.defaults).filter(([k]) => !(k.startsWith("loan_") && !(get("loan") > 0))).map(([key, d]) => {
    const mine = own[key] != null, there = sourceOfTax(country, key);
    if (!mine) [there?.source ?? d.source, ...(there?.more_sources ?? [])].forEach(s => ids.add(s));
    if (there) return { key, value: used[key], unit: d.unit, text: mine ? d.text : there.text, yours: mine, source: mine ? null : COUNTRIES[country] };
    return { key, value: own[key] ?? d.value, unit: d.unit, text: mine && key === "tax" ? "income tax" : d.text, yours: mine, source: mine ? null : d.source === "davis-2013" ? FROM_DAVIS : AFTER.sources[d.source].short };
  });
  if (us) ids.add("irs-p946-2025");
  const out = [...(land ? [] : ["land"]), ...(get("loan") > 0 ? [] : ["a loan"]), ...(country === "US" ? ["state taxes on the profit"] : []), "subsidies", "price changes over the years", ...(set.shares?.administration > 0 ? [] : ["the head office"])];
  const written = us ? `the US schedule of ${get("depreciation_years")} years${get("steam_plant") > 0 ? `, and ${percentText(get("steam_plant"))} of the plant, its power plant, over 20 years` : ""}` : way === "falling" ? `falling amounts over ${get("depreciation_years")} years, as German law allows for machines bought or made from July 2025 to the end of 2027` : `the same amount in each of ${get("depreciation_years")} years`;
  if (way === "falling") ids.add("de-bgbl-2025-161"); if (country !== "US" && own.depreciation == null) ids.add(sourceOfTax(country, "depreciation").source);
  const words = { method: "after tax", country, notes: COUNTRY_NOTES[country], country_sources: [...ids].filter(countrySource), depreciation: written, left_out: out, note: `Counted year by year, so that the plant earns ${percentText(money.interest)} a year after tax: ${sig(100 * get("tax"))} % income tax${country === "US" ? "" : ` (${COUNTRIES[country]})`}, ${get("building").length} ${get("building").length > 1 ? "years" : "year"} of building, ${sig(get("startup_months"))} months of start-up${land ? ", the land" : ""}${get("loan") > 0 ? `, a loan for ${percentText(get("loan"))} of the plant` : ""}.${capital?.owner > 0 || fills.some(f => f.first) ? ` ${[capital?.owner > 0 ? "Owner's costs" : null, fills.some(f => f.first) ? "First fills" : null].filter(Boolean).join(" and ").replace("and First", "and first")} are paid, borrowed for and written off like the plant.` : ""}${capital?.owner > 0 && get("startup_months") > 0 ? " Do not count the start-up again in the owner's costs." : ""} Still left out: ${LIST(out)}.` };
  if (!simple || !lines.length) return { ...words, cost_per_kg: null, steps: [], years: [], profit: null, assumptions, source_ids: ids };
  const kind = l => (l.group === "raw materials" ? "raw" : l.group === "by-products" || l.cost_year < 0 ? "income" : ["labour", "plant upkeep"].includes(l.group) ? "fixed" : "variable");
  const r = afterTaxCost({ kg, capital, fills, land: land && { value: land.value, low: land.low, high: land.high }, product: sold && { value: sold.value, low: sold.low, high: sold.high },
    lines: lines.filter(l => l.group !== "capital" && !l.replaced).map(l => ({ kind: kind(l), key: groupOf(l), cost: l.cost_year, low: l.range[0], high: l.range[1] })) }, used, money);
  let profit = null;
  if (r.profit) {
    const { npv, return_per_year: back } = r.profit, most = atLeast ? "at most " : "";
    profit = { product_price: { text: sold.text, how: sold.how }, npv: { ...npv, at_most: atLeast }, return_per_year: back,
      text: `Sold at ${sold.text}, after tax: net present value ${most}${yearText(npv.price)} (range ${yearText(npv.range[0])} to ${yearText(npv.range[1])}); ${back == null ? "the income never pays the plant back" : `return ${most}${(100 * back).toFixed(1)} % a year${get("loan") > 0 ? " on your own money" : ""}`}.` };
  }
  return { ...words, cost_per_kg: say(r.price, r.range, perKgText, " per kg"), steps: r.steps.map(s => ({ ...s, text: s.key === "simple" ? "the simple method" : s.text })), years: r.rows, profit, assumptions, source_ids: ids };
}

// ------------------------------------------------------------ from a solved flowsheet
/** Kinds of a cost item that turn, move or cool something: without their power the electricity is not complete. */
const STILL = ["storage tank", "drum", "reactor vessel", "heat exchanger", "condenser", "kettle reboiler", "tray column", "packed column", "membrane", "tubular reactor", "fired heater", "turbine"];

/** What crosses the plant's border, per hour: { id, name, direction, kg_h, kmol_h, components: { id: { kg, kmol } }, mostly }. */
export function borderStreams(doc, result, MW) {
  const type = new Map(doc.blocks.map(b => [b.id, b])), out = [];
  for (const s of doc.streams) {
    const r = result.streams[s.id], from = type.get(s.from.split(".")[0]), to = type.get(s.to.split(".")[0]), direction = from?.type === "feed" ? "in" : to?.type === "product" ? "out" : null;
    if (!direction || !r) continue;
    const kg = r.flows.map((f, i) => f * MW[i]), total = sum(kg), most = kg.indexOf(Math.max(...kg));
    if (from?.type === "feed" && to?.type === "product") continue;        // straight through: not part of the plant
    out.push({ id: s.id, name: s.label ?? s.id, direction, kg_h: total, kmol_h: r.F_kmol_h, components: Object.fromEntries(result.components.map((c, i) => [c, { kg: kg[i], kmol: r.flows[i] }]).filter(([, v]) => v.kg > 0)), ...(total > 0 && kg[most] / total > 0.5 ? { mostly: result.components[most].replace(/-/g, " ") } : {}) });
  }
  return out;
}

export function operatingCost(project, result, { settings = {}, prices = null, assumptions = {}, machines: over = {}, plant = null, list = null } = {}) {
  const set = checkOperating(settings) ?? {}, isProject = isObj(project) && ("flowsheet" in project || "fugacity_project" in project), userData = checkUserData(isProject ? project.user_data ?? null : null);
  const doc = normalizeFlowsheet(isProject ? project.flowsheet : project, userData);
  if (!(isObj(result) && isObj(result.blocks) && isObj(result.streams))) throw fail("BAD_INPUT", "operatingCost: give the solved flowsheet's result, with its blocks and streams.");
  const machineList = (list ?? listMachines(project, result, { assumptions, machines: over })).machines;
  const { uses, raised, undecided, notes } = flowsheetUtilities(project, result, { assumptions, machines: over, fired_heater_efficiency: set.fired_heater_efficiency ?? null, raise_steam: set.raise_steam ?? false });
  const missing = undecided.map(u => ({ what: "utility", id: u.id, text: `${u.id}, ${sig(Math.abs(u.duty_kW))} kW to ${u.duty_kW > 0 ? "heat" : "cool"}: ${u.reason}.`, give: u.field ?? (u.credit ? "raise_steam without it" : "its utility under machines, or a drawn heater or cooler"), effect: u.credit ? "lowers" : "raises" }));
  const power = [], made = [], lacks = (id, text, give) => missing.push({ what: "power", id, text, give, effect: "raises" });
  const motor = id => over[id]?.assume?.motor_efficiency ?? assumptions.motor_efficiency ?? ASSUMPTIONS.motor_efficiency.value;
  const turn = (id, service, shaft, units = 1) => power.push({ id, service, kW: units * shaft / motor(id), how: `${sig(units * shaft)} kW at the shaft / ${motor(id)}` });
  // the blocks: the simulation's power, whatever the number of machines; a shaft power that the user typed for the machine goes before it
  for (const b of doc.blocks.filter(x => ["pump", "compressor", "expander"].includes(x.type))) {
    const typed = over[b.id]?.size?.shaft_kW, shaft = typed != null ? typed * (over[b.id].number ?? 1) : Math.abs(result.blocks[b.id]?.state?.power_kW ?? 0), driver = b.type === "compressor" ? over[b.id]?.assume?.driver ?? "motor" : "motor";
    if (!(shaft > 0)) { if (b.type !== "expander") lacks(b.id, `The ${b.type} ${b.id} has no power in the simulation.`, `machines.${b.id}.size.shaft_kW`); continue; }
    if (b.type === "expander") made.push({ id: b.id, kW: shaft * motor(b.id), how: `${sig(shaft)} kW at the shaft × ${motor(b.id)} for the generator, taken like a motor` });
    else if (driver === "motor") turn(b.id, b.type, shaft);
    else lacks(b.id, `The compressor ${b.id} is driven by ${driver === "turbine" ? "a steam turbine, whose steam is" : "something you did not name; its energy is"} not known (${sig(shaft)} kW).`, "a feed of steam, or the driver \"motor\"");
  }
  for (const m of machineList) {
    if (!m.simulated) {
      const kW = m.power_kW ?? m.size?.shaft_kW ?? m.size?.mixer_kW;
      if (kW != null) { if (kW > 0) power.push({ id: m.id, service: m.name ?? m.kind, kW: kW * m.number, how: `${m.number} × ${sig(kW)} kW, ${m.power_kW != null ? "as you gave it" : "from its size"}` }); }
      else if (!STILL.includes(m.kind)) lacks(m.id, `${m.id} (${m.name ?? m.kind}): its electric power is not given.`, `power_kW of ${m.id} in cost.items`);
    } else if (m.kind === "pump" && m.part) {
      if (m.size.shaft_kW > 0) turn(m.id, m.service, m.size.shaft_kW, over[m.id]?.size?.shaft_kW != null ? m.number : 1); else lacks(m.id, `${m.id}: its power is not known.`, `machines.${m.id}.size`);
    } else if (m.kind === "stirred tank") {
      if (m.size.mixer_kW > 0) power.push({ id: m.id, service: "mixer", kW: m.size.mixer_kW * m.number, how: "the motor power of its mixer" }); else lacks(m.id, `${m.id}: the power of its mixer is not known, because the tank has no size.`, `machines.${m.id}.assume.residence_s, or its size`);
    }
  }
  const streams = borderStreams(doc, result, doc.components.length ? flowsheetSystem(doc, userData).MW : []), border = new Set(streams.map(s => s.id));
  const installed = plant?.installed, capital = plant && { by_type: installed?.by_type ?? null, check: installed?.check ?? null, missing: (plant.missing ?? []).map(m => ({ id: m.id, kind: m.kind })) };
  return operatingCostOf({ streams, inside: doc.streams.map(s => s.id).filter(id => !border.has(id)), uses, raised, power, made, missing, notes, capital }, set, prices);
}
