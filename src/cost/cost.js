/**
 * The cost estimate of a solved flowsheet: machines with sizes (machines.js), then prices and the plant total (price.js, plant.js), in one answer.
 *
 *   costFlowsheet(project, result, options) → { machines, missing, no_machine, total, installed, share, largest, warnings, cost_section, ... }
 *
 *  - project: a project file, or a flowsheet document; result: the answer of solveFlowsheet for it;
 *  - options: { site, phase, reactors, material, exchanger_material, assumptions, machines, beside }, the settings of the project's "cost" section (section.js);
 *    what is given here goes before what the file holds; and { own_prices, use_own_prices }, the user's own price file (own-prices.js): its text, its rows,
 *    or what readOwnPrices returned, and for which machines it replaces CHEPTA's estimate (true: wherever it has a price).
 *
 *    { operating, operating_prices }: the cost of running the plant and of a kg of its product (operating.js). operating: true, or the settings (they go before the
 *    saved ones, field by field); operating_prices: the user's private prices for it. The answer then has "operating"; also when the project keeps such settings.
 *
 * Everything a table of the estimate shows is in the answer: docs/models/cost.md, "The answer of costFlowsheet". Nothing is calculated here that the two
 * halves do not give. The rows of a price file are not in the answer, only the price found for a machine; cost_section, the part to save, has neither.
 */
import DATA from "../data/cost.json" with { type: "json" };
import { fail } from "../util/errors.js";
import { besideThePlant } from "./beside.js";
import { listMachines, LIST_OPTIONS } from "./machines.js";
import { lackingSizes } from "./machine.js";
import { FIRST_PLANT, pressureText, sizeName } from "./words.js";
import { pricePlant } from "./plant.js";
import { checkMoney, readOwnPrices } from "./own-prices.js";
import { operatingCost } from "./operating.js";
import { checkOperating, checkOperatingPrices, mergeOperating } from "./operating-settings.js";
import { SETTINGS, checkCostSection, checkSettings, costSection, mergeSettings } from "./section.js";
import { moneyText, rangeText, sizeText } from "./report.js";

const isObj = v => v != null && typeof v === "object" && !Array.isArray(v);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** What each column of a price file must hold: said for a wrong row without repeating what stands there. */
const COLUMN_HINT = { price: "a number above zero, without a thousands mark", currency: "USD or EUR", year: "a year such as 2024 (USD from 1996, EUR from 2010)", size: "a number above zero", unit: "the unit of the size", equipment: "the kind of machine", "max. pressure in bar": "a number, or empty" };

/** The user's price of a machine that cannot be moved to today: the machine has no price, and says why. */
function usable(m) {
  const wrong = m.own_price && checkMoney(m.own_price);
  if (!wrong) return m;
  const { own_price, ...rest } = m;
  return { ...rest, missing: `Your price for ${m.id} cannot be used: ${wrong.message}.` };
}

/** What the user can give so that a machine gets a price. */
function toGive(m, r) {
  const own = "your own price", limit = r.limit;
  if (r.status === "missing") {
    const sizes = lackingSizes(m.kind, m.size ?? {}).map(k => `size.${k}`);
    const fields = [...new Set([...(r.missing_field ? [r.missing_field] : []), ...sizes])], instead = [["residence", "assume.residence_s", "a residence time"], ["height of its packing", "assume.packed_height_m", "the height of the packing"]].filter(([word]) => r.reason.includes(word));
    return { fields: [...fields, ...instead.map(i => i[1])], text: `Give ${[...(fields.length ? [`the ${fields.map(k => sizeName(m, k)).join(" and the ")}`] : []), ...instead.map(i => i[2]), own].join(", or ")}.` };
  }
  if (limit?.field === "material" && limit.allowed) return { fields: ["material"], text: `Choose ${limit.allowed.join(" or ")} if that is right, or give ${own}.` };
  if (m.kind === "tubular reactor" && !(m.size?.tubes > 1)) return { fields: ["kind"], text: `One pipe can be priced as a vessel: choose "reactor vessel" and give its volume. Or give ${own}.` };
  if (m.kind === "stirred tank" && limit?.field === "pressure_bar") return { fields: ["kind"], text: `Tanks with mixers have prices only without pressure. A vessel without the mixer has one: choose "reactor vessel". Or give ${own}.` };
  return { fields: [], text: `Give ${own}, or correct the size or the pressure if it is not right.` };
}

/** The price found in the user's file, without the rows it came from and without the sizes the file holds. */
function fromFile(f) {
  if (!f) return undefined;
  if (f.price_each == null) return { price_each: null, reason: f.reason.replace(/ \([\d.,]+ to [\d.,]+ [^;]*?\)/g, "") };
  return { price_each: f.price_each, currency: f.currency, year: f.year, includes: f.includes, rows: f.rows.map(r => r.row), remarks: f.remarks };
}

const PRICE = ["status", "label", "price_each", "price", "range", "range_share", "range_rests_on", "includes", "index", "section", "group", "figures", "evidence", "shells", "weight_kg", "parts", "usual_size", "second_opinion", "inside", "source_ids"];

export function costFlowsheet(project, result, options = {}) {
  if (!isObj(options)) throw fail("BAD_INPUT", "costFlowsheet: the options must be an object.");
  const known = [...SETTINGS, "own_prices", "use_own_prices", "operating", "operating_prices"], strange = Object.keys(options).filter(k => !known.includes(k));
  if (strange.length) throw fail("BAD_INPUT", `costFlowsheet: unknown option "${strange[0]}". Known: ${known.join(", ")}.`);
  checkSettings(options, "costFlowsheet");
  const { own_prices, use_own_prices, operating: run_now, operating_prices, ...now } = options, isProject = isObj(project) && ("flowsheet" in project || "fugacity_project" in project);
  const saved = isProject ? checkCostSection(project.cost) : null, list = listMachines(project, result, Object.fromEntries(Object.entries(now).filter(([k]) => LIST_OPTIONS.includes(k)))), set = mergeSettings(saved, now);
  const warnings = [...list.warnings], warn = (code, id, message) => warnings.push({ code, id, message });

  if (run_now != null && typeof run_now !== "boolean") checkOperating(run_now, "operating");
  checkOperatingPrices(operating_prices);
  // ------------------------------------------------------------ the user's price file
  if (use_own_prices != null && typeof use_own_prices !== "boolean" && !(Array.isArray(use_own_prices) && use_own_prices.every(x => typeof x === "string"))) throw fail("BAD_INPUT", "costFlowsheet: use_own_prices is true, false or a list of machine ids.");
  const before = saved?.own_price_file;
  let file = null, use = use_own_prices;
  if (own_prices != null) {
    file = isObj(own_prices) && Array.isArray(own_prices.rows) ? own_prices : readOwnPrices(own_prices);
    if (use === undefined && before?.machines.length) {      // the machines for which the file was used last time
      use = before.machines.filter(id => list.machines.some(m => m.id === id));
      if (use.length) warn("OWN_FILE", null, `Your price file is used for ${use.join(", ")}, as saved in the project.`);
    }
    const errors = file.errors ?? [];
    if (errors.length) warn("OWN_FILE", null, `Your price file has ${plural(errors.length, "row")} with an error, not used: ${errors.map(e => `${e.row == null ? "the file" : `row ${e.row}`}${e.column ? `, column "${e.column}"${COLUMN_HINT[e.column] ? ` (needed: ${COLUMN_HINT[e.column]})` : ""}` : ""}`).join("; ")}.`);
    if (!file.rows.length) warn("OWN_FILE", null, "Your price file has no row that can be used.");
  } else if (use === true || use?.length) throw fail("BAD_INPUT", "costFlowsheet: use_own_prices needs the price file too (own_prices).");
  else if (before?.used) warn("OWN_FILE", null, `This project was last priced with your own price file${before.machines.length ? ` for ${before.machines.join(", ")}` : ""}. The file is not kept in the project: give it again. CHEPTA's own estimates are shown.`);

  // ------------------------------------------------------------ prices
  const head = { chepta_cost: 1, currency: DATA.currency, year: DATA.year, price_level: DATA.price_level, basis: "purchased, not installed", site: set.site ?? "existing", phase: set.phase ?? "fluids" };
  const machines = list.machines.map(usable), noNumber = { price: null, range: null, range_share: null, at_least: machines.length > 0, text: "no price", range_text: null };
  const plant = machines.length ? pricePlant(machines, { ...(file ? { own_prices: { ...file, errors: [] }, use_own_prices: use ?? false } : {}), reactors: set.reactors ?? "usual", phase: head.phase, site: head.site }) : null;
  const priced = new Map((plant?.machines ?? []).map(r => [r.id, r])), placed = new Map((plant?.installed?.items ?? []).map(i => [i.id, i]));
  const usual = plant?.reactors === "usual", sum = plant?.total.price ?? 0;
  const rows = machines.map(m => {
    const r = priced.get(m.id), { missing, ...rest } = m, i = placed.get(m.id), swap = usual && r.usual_size?.far;
    const counted = r.status === "priced" ? (swap ? { price: r.usual_size.price, range: r.usual_size.range, usual_reactors: r.usual_size.number_of_reactors } : { price: r.price, range: r.range }) : null;
    return { ...rest, size_text: sizeText(m), pressure_text: pressureText(m), units: r.units, ...Object.fromEntries(PRICE.filter(k => r[k] !== undefined).map(k => [k, r[k]])),
      ...(r.estimate ? { estimate: r.estimate } : {}), ...(r.own_file ? { own_file: fromFile(r.own_file) } : {}),
      ...(r.reason ? { reason: r.reason, ...(r.limit ? { limit: r.limit } : {}), give: toGive(m, r) } : {}),
      remarks: r.remarks, warnings: r.warnings, in_total: counted && { ...counted, share: sum ? counted.price / sum : 0 }, installed: i ? { factor: i.factor.value, type: i.factor.type, ...(i.factor.note ? { note: i.factor.note } : {}), price: i.installed } : null };
  });
  for (const w of plant?.warnings ?? []) warn("PRICE", rows.find(m => w.startsWith(`${m.id}:`) || w.startsWith(`${m.id} is `))?.id ?? null, w);

  const say = t => t && { ...t, text: t.price == null ? t.text : `${t.at_least ? "at least " : ""}${moneyText(t.price)}`, range_text: t.range && rangeText(t.range) };
  const totals = p => ({ total: say(p.total), parts: p.parts, share: p.share, installed: p.installed && { by_type: say(p.installed.by_type), check: { ...p.installed.check, text: say(p.installed.check).text }, apart: p.installed.apart, range_share: p.installed.range_share, estimate: p.installed.estimate, remarks: p.installed.remarks } });
  const labels = Object.fromEntries(["tested", "provisional", "rough", "user"].map(l => [l, { machines: rows.filter(m => m.label === l).length, price: plant?.parts[l] ?? 0, share: plant?.share[l] ?? 0 }]));
  const byFile = rows.filter(m => m.label === "user" && !m.own_price).map(m => m.id);
  const note = file ? { used: true, machines: byFile } : undefined, ids = [...new Set([...rows.flatMap(m => [...(m.source_ids ?? []), ...(m.second_opinion?.source_ids ?? [])]), ...(plant?.source_ids ?? [])])];
  // ------------------------------------------------------------ the cost of running it
  const typed = isObj(run_now) ? run_now : undefined, running = run_now !== false && (run_now != null || operating_prices != null || saved?.operating != null);
  const missing = rows.filter(m => m.status === "missing" || m.status === "refused").map(m => ({ id: m.id, block: m.block, ...(m.part ? { part: m.part } : {}), kind: m.kind, ...(m.name ? { name: m.name } : {}), status: m.status, reason: m.reason, give: m.give }));
  const operating = running ? operatingCost(project, result, { settings: mergeOperating(saved?.operating, typed), prices: operating_prices, assumptions: set.assumptions, machines: set.machines, list, plant: { installed: plant?.installed, missing } }) : null;
  if (running && operating_prices == null && saved?.operating_price_file?.used) operating.warnings.unshift({ code: "OWN_FILE", id: null, message: "This project was last used with a file of your own prices for the operating cost. The file is not kept in the project: give it again." });
  return {
    ...head, machines: rows,
    missing,
    first_plant: FIRST_PLANT, beside: besideThePlant({ machines: rows, operating }, set.beside), no_machine: list.no_machine, largest: rows.filter(m => m.in_total).sort((a, b) => b.in_total.price - a.in_total.price).slice(0, 5).map(m => m.id),
    ...(plant ? totals(plant) : { total: noNumber, parts: null, share: null, installed: null }), labels,
    reactors: plant?.reactors ?? null, ...(plant?.as_drawn ? { as_drawn: totals(plant.as_drawn) } : {}),
    ...(operating ? { operating } : {}), warnings, cost_section: costSection(saved, now, note, typed, operating_prices != null ? { used: true } : undefined), sources: Object.fromEntries(ids.filter(i => DATA.sources[i]).map(i => [i, DATA.sources[i]])),
  };
}

/** A copy of a project file with a cost section (format 15), or without one when it is null. */
export function saveCost(project, cost_section) {
  if (!isObj(project) || !("fugacity_project" in project)) throw fail("BAD_INPUT", "saveCost: give a project file, with its \"fugacity_project\".");
  const { cost, ...rest } = JSON.parse(JSON.stringify(project)), section = checkCostSection(cost_section);
  return section ? { ...rest, fugacity_project: Math.max(rest.fugacity_project, COST_FORMAT), cost: section } : rest;
}
/** The project format that holds a cost section (src/ui/project.js). */
export const COST_FORMAT = 15;
