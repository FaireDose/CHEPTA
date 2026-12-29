/**
 * The Cost view of the Flowsheet workspace, without the page (proposal 0032, step C6): what the view keeps in the
 * project's `cost` section, the words it shows for the engine's field names, and its files.
 *
 * No price and no size is calculated here: every number is one of costFlowsheet's answer (src/cost/cost.js). The user's
 * own price file is handed over by the view and never stored: the section gets only the ids of the machines that use it.
 * A view (layer 6): it calls the layers below. Tested in test/cost-view.test.js.
 */
import { costFlowsheet } from "../cost/cost.js";
import { checkText, costCsv, moneyText, rangeText } from "../cost/report.js";
import { hasCost, checkCostSection } from "../cost/section.js";
import { ASSUMPTIONS } from "../cost/sizes.js";
import { MACHINE_KINDS, MATERIALS, MIXED, EXCHANGER_KINDS, NO_MATERIAL, lackingSizes } from "../cost/machine.js";
import { ITEM_KINDS, itemMachines } from "../cost/items.js";

const copy = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
const isObj = v => v != null && typeof v === "object" && !Array.isArray(v);

// ---------------------------------------------------------------- the words

/** Size fields as the view names them: [label, unit]. */
export const SIZE_WORDS = {
  area_m2: ["Area", "m²"], duty_kW: ["Heat duty", "kW"], flow_m3_h: ["Flow", "m³/h"], head_m: ["Head", "m"], shaft_kW: ["Shaft power", "kW"],
  train_kW: ["Shaft power of the whole train", "kW"], p_in_bar_abs: ["Suction pressure", "bar absolute"], p_out_bar_abs: ["Discharge pressure", "bar absolute"],
  gas: ["Gas", ""], tubes: ["Tubes", ""], diameter_m: ["Diameter", "m"], height_m: ["Height", "m"], length_m: ["Length", "m"], trays: ["Trays", ""],
  packing_m3: ["Packing", "m³"], volume_m3: ["Volume", "m³"], mixer_kW: ["Mixer motor", "kW"], shell_diameter_m: ["Shell diameter", "m"],
  width_in: ["Belt width", "inches"], width_m: ["Belt width", "m"], cake_m3: ["Cake volume", "m³"], solids_t_h: ["Solids", "t/h"], solids_t_d: ["Solids", "t/day"],
  feed_m3_h: ["Feed", "m³/h"], cooling_kW: ["Cold", "kW"], gas_m3_h: ["Gas", "m³/h"], steam_t_h: ["Steam", "t/h"],
  p_shell_bar: ["Shell design pressure", "bar above atmosphere"], p_tube_bar: ["Tube design pressure", "bar above atmosphere"],
  density_kg_m3: ["Liquid density", "kg/m³"], tube_wall_m: ["Tube wall", "m"], tube_od_m: ["Tube outside diameter", "m"], tube_length_m: ["Tube length", "m"], methanol_t_day: ["Methanol made", "t/day"],
};
/** The assumptions a machine's size rests on, those a person can judge: [label, unit]. */
export const ASSUME_WORDS = {
  U_W_m2K: ["Heat transfer coefficient U", "W/(m² K)"], steam_K: ["Condensing temperature of the steam", "T"], coolant_K: ["Coolant, in and out", "T"],
  residence_s: ["Residence time", "s"], reflux_min: ["Liquid held", "min"], drum_min: ["Liquid held", "min"], settler_min: ["Settling time", "min"],
  design_fraction: ["Share of the flooding velocity", "0 to 1"], tray_efficiency: ["Tray efficiency", "0 to 1"], tray_spacing_m: ["Tray spacing", "m"],
  packed_height_m: ["Height of the packing", "m"], tank_fill: ["Filled share of the tank", "0 to 1"], mixer_kW_m3: ["Mixer power per volume", "kW/m³"], driver: ["Drive", ""],
};
/** What the labels of a price mean (docs/models/cost.md, "The labels"). */
export const LABEL_WORDS = {
  tested: ["tested", "The rule passed a test on real prices."], provisional: ["provisional", "The rule passed on few real prices."],
  rough: ["rough", "No test passed, for the price or for the size behind it: only how large the item is."], user: ["your price", "Your own price, taken as it is."],
};
export const PHASE_WORDS = [["solids", "Solids"], ["mixed", "Mixed"], ["fluids", "Fluids"]];

const OTHER_WORDS = { own_price: "your own price", pressure_bar: "design pressure", includes: "what it includes", number: "number", spare: "standing by", own_includes: "what the price includes", installs_like: "installs like",
  steam_levels_K: "steam levels of the plant", raise_steam: "\"Steam from hot units\"", sell_power: "\"Sell the electricity made\"", fired_heater_efficiency: "efficiency of fired heaters", power_kW: "electric power (kW)", plant_cost: "your own installed plant cost" };
/** One engine field ("size.volume_m3", "assume.residence_s") in words, with its unit. */
export function fieldWords(key) {
  const k = String(key).replace(/^(size|assume)\./, ""), w = SIZE_WORDS[k] ?? ASSUME_WORDS[k];
  if (!w) return OTHER_WORDS[k] ?? (k in ASSUMPTIONS ? ASSUMPTIONS[k].text : k.replace(/_/g, " "));
  const unit = w[1] === "T" ? "" : w[1];
  return `${w[0].replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())}${unit && unit !== "0 to 1" ? ` (${unit})` : ""}`;
}
const NAMES = [...new Set([...Object.keys(SIZE_WORDS), ...Object.keys(ASSUME_WORDS), ...Object.keys(OTHER_WORDS), ...Object.keys(ASSUMPTIONS)])].filter(k => k.includes("_")).sort((a, b) => b.length - a.length);
const NAMED = new RegExp(`(?:\\b(?:size|assume)\\.)?\\b(${NAMES.join("|")})\\b(?: \\(([^()]*(?:\\([^()]*\\)[^()]*)*)\\))?`, "g");
/** The settings for income tax and building time: name, unit, factor of the shown number, and what it is in a sentence. */
export const AFTER_TAX_WORDS = {
  tax: ["Income tax", "% of the profit", 100, "Today's federal rate in the United States. State taxes are not in it."], losses: ["Old losses that may be used", "% of a year's profit", 100, "How much of a year's profit the losses of earlier years may lower. United States law today: 80 %."],
  depreciation: ["Written off for the tax", ""], depreciation_years: ["Years", "years", 1, "The plant lowers the profit by the same amount in each of these years."], steam_plant: ["Power plant in it", "% of the plant", 100, "The part that the US schedule writes off over 20 years: boiler and turbine."],
  building: ["Money spent in each year of building", "%", 100, "One number for each year, with ; between them, together 100."], startup_months: ["Length of the start-up", "months", 1, "0: full product from the first day."],
  startup_product: ["Product in the start-up", "% of full", 100, "By-products too."], startup_raw_materials: ["Raw materials in the start-up", "% of full", 100, "The cash-flow table of the report takes 50 %, its text 75 %."], startup_variable: ["Utilities and waste in the start-up", "% of full", 100, null], startup_fixed: ["People and upkeep in the start-up", "% of full", 100, null],
  land: ["Land", ""], loan: ["Loan", "% of the plant", 100, "Empty: the plant is paid with your own money."], loan_interest: ["Interest of the loan", "% a year", 100, null], loan_years: ["Loan paid back over", "years", 1, "In equal payments, from the first year of production."],
};
/** A sentence of the engine without its field names: "Give residence_s." → "Give residence time (s).". */
export function plainText(text) {
  const t = String(text ?? "")
    .replace(/^(?:cost\.)?operating: after_tax\.([a-z_]+)(:? )/, (all, k, end) => `${AFTER_TAX_WORDS[k]?.[0] ?? k.replace(/_/g, " ")}${end}`).replace(/^(?:cost\.)?operating: after_tax: /, "")
    .replace(/ \(own_price: price, currency, year\)/g, "")
    .replace(/ \((?:steam_levels_K|fired_heater_efficiency)\)/g, "").replace(/^(?:cost\.)?operating, /, "").replace(/^(?:streams|utilities), /, "")
    .replace(/^product\.price: /, "The selling price: ").replace(/belongs in product\.price; the one under streams is not used/, "is the selling price; the one given for the stream is not used")
    .replace(/^machines, ([^:,]+)(?:, assume)?: /, "$1: ").replace(/^cost\.items, ([^:]+): /, "$1: ").replace(/^Machine ([^:]+): /, "$1: ")
    .replace(/[Aa]dd them as cost items/g, m => `${m[0]}dd them with Add equipment`).replace(/[Aa]dd it as a cost item/g, m => `${m[0]}dd it with Add equipment`)
    .replace(/: kind "([^"]+)"/g, ': choose "$1"').replace(/\bkind "([^"]+)"/g, '"$1"')
    .replace(/\b(size|assume)\.(?=tubes|trays|gas|driver)/g, "")
    // a given or calculated value beside the name: the unit after the value, "volume = 3: given by you" → "Volume 3 m³: given by you"
    .replace(/^(?:size\.)?([a-z0-9_]+(?:_[a-zA-Z0-9]+)+) = ([^:]+): given by you/, (all, k, v) => (SIZE_WORDS[k] ? `${SIZE_WORDS[k][0]} ${v}${SIZE_WORDS[k][1] ? ` ${SIZE_WORDS[k][1]}` : ""}: given by you` : all));
  // "size.volume_m3 = 1,000 m³ is above 520": the unit stands with the number already
  return t.replace(NAMED, (all, k, own, at) => {
    const w = fieldWords(k);
    if (own != null) return own;
    return /^ = /.test(t.slice(at + all.length)) ? w.replace(/ \([^)]*\)$/, "") : w;
  }).replace(/^[a-z](?=[a-z])/, c => c.toUpperCase());
}
/** What a machine without a price needs, in words: "volume (m³) and mixer motor (kW), or residence time (s), or your own price". */
export function giveWords(give) {
  const f = (give?.fields ?? []).filter(k => k !== "kind" && k !== "material");
  if (!f.length) return plainText(give?.text ?? "Give your own price.");
  const sizes = f.filter(k => !k.startsWith("assume.")).map(fieldWords), instead = f.filter(k => k.startsWith("assume.")).map(fieldWords);
  return `Give ${[...(sizes.length ? [sizes.join(" and ")] : []), ...instead, "your own price"].join(", or ")}.`;
}
/** What a machine is, in words. */
export const machineWords = m => (m.kind === "other" ? m.name ?? "other equipment" : m.kind);
/** "2 + 1": working + standing by. */
export const unitsWords = m => `${m.number}${m.spare ? ` + ${m.spare}` : ""}`;
/** The design pressure of a machine for the table, bar above atmosphere: [number, "vacuum"]; under vacuum a pressure of 0 says nothing and is left out. */
export function pressureWords(m) {
  if (m.pressure_text) return [m.pressure_text.replace(/^([\d.,]+) bar$/, "$1"), null];   // the unit stands in the heading
  if (m.pressure_bar == null) return [m.vacuum ? "vacuum" : "–", null];
  const v = shownNumber(+m.pressure_bar.toPrecision(3));
  return m.vacuum ? (Number(v) === 0 ? ["vacuum", null] : [v, "vacuum"]) : [v, null];
}
export const percent = x => (x > 0 && x < 0.005 ? "< 1 %" : `${Math.round(100 * x)} %`);

// ---------------------------------------------------------------- the numbers the person types

/** A typed number: a value, null when empty, or { error }. A comma is a decimal mark; a thousands mark is refused, as in a price file. */
export function typedNumber(text, { money = false } = {}) {
  const t = String(text ?? "").trim();
  if (!t) return null;
  if (money ? /^[1-9]\d{0,2}([.,' ]\d{3})+$/.test(t) : /^[1-9]\d{0,2}(([,' ]\d{3})|([.,' ]\d{3}){2,})$/.test(t)) return { error: `Write ${t.replace(/[^\d]/g, "")} without a thousands mark.` };
  const v = Number(t.replace(",", ".").replace("−", "-"));
  return Number.isFinite(v) ? v : { error: `"${t}" is not a number.` };
}
/** A calculated number as an input shows it: four figures. */
export const shownNumber = v => (typeof v === "number" ? String(+v.toPrecision(4)) : v == null ? "" : String(v));

// ---------------------------------------------------------------- the cost section: every change returns a new one, null when nothing is left

/** Without what holds nothing; checked as a project file's (throws BAD_INPUT naming the field). */
export function tidy(cost) {
  const c = copy(cost) ?? {};
  for (const [id, o] of Object.entries(c.machines ?? {})) {
    for (const k of ["size", "assume"]) if (o[k] && !Object.keys(o[k]).length) delete o[k];
    if (!Object.keys(o).length) delete c.machines[id];
  }
  for (const k of ["machines", "assumptions"]) if (c[k] && !Object.keys(c[k]).length) delete c[k];
  if (c.items && !c.items.length) delete c.items;
  if (c.own_price_file && !c.own_price_file.machines?.length) delete c.own_price_file;
  if (c.operating) {
    for (const k of ["product", "streams", "utilities", "shares", "ranges", "after_tax"]) if (c.operating[k] && !Object.keys(c.operating[k]).length) delete c.operating[k];
    if (!Object.keys(c.operating).length) delete c.operating;
  }
  return hasCost(c) ? checkCostSection(c) : null;
}
const put = (o, k, v) => { if (v == null || v === "") delete o[k]; else o[k] = v; };
/** Does a material fit a kind? The mixed one is for exchangers. */
const fits = (material, kind) => material !== MIXED || EXCHANGER_KINDS.includes(kind);

/** Change one machine of the flowsheet: { size: { area_m2: 20 }, assume: { ... }, material, pressure_bar, ... }; null takes a change back. */
export function setMachine(cost, id, patch) {
  const c = copy(cost) ?? {}, o = ((c.machines ??= {})[id] ??= {});
  for (const [k, v] of Object.entries(patch)) {
    if ((k === "size" || k === "assume") && isObj(v)) { o[k] ??= {}; for (const [n, x] of Object.entries(v)) put(o[k], n, x); } else put(o, k, v);
  }
  // another kind keeps the sizes and the material it knows, and forgets the others
  if (patch.kind) {
    for (const n of Object.keys(o.size ?? {})) if (!(n in MACHINE_KINDS[patch.kind])) delete o.size[n];
    if (o.material && !fits(o.material, patch.kind)) delete o.material;
  }
  return tidy(c);
}
/** One machine back to what CHEPTA proposes, its place in the user's price file included. */
export function resetMachine(cost, id) {
  const c = copy(cost) ?? {};
  if (c.machines) delete c.machines[id];
  return tidy(useFile(c, [id], false));
}
/** Is anything of this machine changed? */
export const isChanged = (cost, id) => Object.hasOwn(cost?.machines ?? {}, id) || (cost?.own_price_file?.machines ?? []).includes(id);

/** Take the proposed material of these machines as the person's choice. */
export function confirmMaterials(cost, machines) {
  return machines.filter(m => m.material_assumed).reduce((c, m) => setMachine(c, m.id, { material: m.material }), cost ?? null);
}

/** Add equipment that is not simulated, change it (null takes a field away) or remove it. */
export const addItem = (cost, item) => tidy({ ...copy(cost), items: [...(copy(cost?.items) ?? []), item] });
export function setItem(cost, id, patch) {
  const c = copy(cost), it = c.items.find(x => x.id === id);
  for (const [k, v] of Object.entries(patch)) if (k === "size" && isObj(v)) { it.size ??= {}; for (const [n, x] of Object.entries(v)) put(it.size, n, x); } else put(it, k, v);
  return tidy(c);
}
export const removeItem = (cost, id) => { const c = copy(cost); c.items = c.items.filter(x => x.id !== id); return tidy(useFile(c, [id], false)); };

/** A setting of the plant: site, phase, reactors, material, exchanger_material; or (assumption: true) one of the assumptions. A default is not written. */
export const DEFAULTS = { site: "existing", phase: "fluids", reactors: "usual" };
export function setSetting(cost, key, value, { assumption = false } = {}) {
  const c = copy(cost) ?? {};
  if (assumption) { c.assumptions ??= {}; put(c.assumptions, key, value === ASSUMPTIONS[key].value ? null : value); } else put(c, key, value === DEFAULTS[key] ? null : value);
  return tidy(c);
}
/** The person's answer on one part that stands beside the process (beside.js); null: CHEPTA's own finding again. */
export function setBeside(cost, id, answer) {
  const c = copy(cost) ?? {}; c.beside ??= {}; put(c.beside, id, answer); if (!Object.keys(c.beside).length) delete c.beside;
  return tidy(c);
}
export const BESIDE_WORDS = { drawn: "drawn or added", bought: "bought", "not needed": "not needed", "left out": "left out", open: "not answered yet" };
/** Plant-wide assumptions that the settings of the view do not show: a project written by hand may hold them. */
export const hiddenAssumptions = cost => Object.keys(cost?.assumptions ?? {}).filter(k => !["pressure_margin_share", "pressure_margin_bar"].includes(k));

/** Use the price of the user's file for these machines, or no longer. The project keeps the ids only. */
export function useFile(cost, ids, on) {
  const c = copy(cost) ?? {}, now = (c.own_price_file?.machines ?? []).filter(x => !ids.includes(x)), machines = on ? [...now, ...ids] : now;
  if (machines.length) c.own_price_file = { used: true, machines }; else delete c.own_price_file;
  return tidy(c);
}

// ---------------------------------------------------------------- one step back

const HISTORY = 100;
export const costHistory = ui => ((ui.cost ??= {}).history ??= { undo: [], redo: [] });
/** Record a change of the section from `before` to `after`, unless it is an undo or redo itself. */
export function recordCost(ui, before, after, how = null) {
  const hst = costHistory(ui);
  if (how || JSON.stringify(before ?? null) === JSON.stringify(after ?? null)) return;
  hst.undo.push(before ?? null);
  if (hst.undo.length > HISTORY) hst.undo.shift();
  hst.redo = [];
}
/** Undo or redo the last change of the cost section. */
export function stepCost(state, set, ui, dir) {
  const hst = costHistory(ui), from = dir === "undo" ? hst.undo : hst.redo, to = dir === "undo" ? hst.redo : hst.undo;
  if (!from.length) return false;
  to.push(state.cost ?? null);
  set({ cost: from.pop() }, { canvas: false, history: dir });
  return true;
}

// ---------------------------------------------------------------- the estimate

/**
 * costFlowsheet's answer for a solved flowsheet; `file`: what readOwnPrices returned, or null; `operating`: true with the cost of running the plant, false
 * without it, else as the project says; `prices`: the person's private prices for it. Throws the engine's BAD_INPUT.
 */
export function estimate({ flowsheet, userData = null, result, cost = null, file = null, operating = null, prices = null }) {
  const run = { ...(operating != null ? { operating } : {}), ...(prices ? { operating_prices: prices } : {}) };
  const project = { flowsheet, ...(userData ? { user_data: userData } : {}), ...(cost ? { cost } : {}) };
  if (!file) return costFlowsheet(project, result, run);
  // only the machines that are there now: a saved id of a block that is gone is not an error
  const first = costFlowsheet(project, result, { ...run, own_prices: file, use_own_prices: false }), ids = (cost?.own_price_file?.machines ?? []).filter(id => first.machines.some(m => m.id === id));
  return ids.length ? costFlowsheet(project, result, { ...run, own_prices: file, use_own_prices: ids }) : first;
}
/** The remarks of the estimate that the view does not already show in a place of their own (materials, missing prices, the price file). */
export const remarksOf = c => c.warnings.filter(w => w.code !== "MATERIAL" && w.code !== "OWN_FILE" && !/no price: the total is a least value/.test(w.message)).map(w => plainText(w.message));

/** The machines in the order asked: "size" (the most expensive first, those without a price at the end) or "flowsheet". */
export function sorted(machines, order) {
  if (order !== "size") return machines;
  const v = m => m.in_total?.price ?? (m.status === "inside" ? 0 : -1);
  return machines.map((m, i) => [m, i]).sort((a, b) => v(b[0]) - v(a[0]) || a[1] - b[1]).map(([m]) => m);
}

// ---------------------------------------------------------------- what can be changed on a machine

const FAMILIES = [[...EXCHANGER_KINDS, "fired heater"], ["compressor", "blower"], ["tray column", "packed column"], ["drum", "reactor vessel", "storage tank"], ["tubular reactor", "stirred tank", "reactor vessel"]];
/** The kinds a machine may be changed to: those that can do the same work; every kind where the block says nothing of its own. */
export function kindChoices(m, blockType) {
  if (m.kind === "other" || blockType === "separator") return Object.keys(MACHINE_KINDS);
  const near = FAMILIES.filter(f => f.includes(m.kind)).flat();
  return near.length ? [...new Set([m.kind, ...near])] : [m.kind];
}
const MAIN = {
  pump: ["flow_m3_h", "head_m", "shaft_kW"], compressor: ["shaft_kW", "p_out_bar_abs", "train_kW"], blower: ["flow_m3_h", "shaft_kW"], turbine: ["shaft_kW"], motor: ["shaft_kW"],
  "heat exchanger": ["area_m2"], condenser: ["area_m2"], "kettle reboiler": ["area_m2"], "fired heater": ["duty_kW", "tubes"], "tubular reactor": ["area_m2", "volume_m3"],
};
/** The size fields shown for a machine: those its price rests on, and what is lacking. */
export const sizeFields = m => {
  if (m.kind === "other") return Object.keys(ITEM_KINDS[m.item_kind]?.size ?? {});
  const main = MAIN[m.kind] ?? Object.entries(MACHINE_KINDS[m.kind]).filter(([, d]) => !d.optional).map(([k]) => k);
  // only a steam turbine has a price: what an added one runs on is asked
  return [...new Set([...main, ...lackingSizes(m.kind, m.size), ...(m.kind === "turbine" && !m.simulated ? ["gas"] : [])])];
};
/**
 * What an exchanger with a utility does to the process: 1 it heats, -1 it cools, 0 no utility or not known. From the utilities of the operating cost `o` and,
 * where no utility was found, the duty of the solution; never from the words of a sentence.
 */
export function utilitySide(m, o, result) {
  const use = o?.utilities.uses.find(u => u.id === m.id);
  if (use) return ["steam", "fuel", "hot water"].includes(use.utility) ? 1 : use.utility === "electricity" ? 0 : Math.sign(dutyOf(m, result)) || -1;
  if (o?.utilities.raised.some(u => u.id === m.id)) return -1;
  return !o || o.missing.some(x => x.what === "utility" && x.id === m.id) ? Math.sign(dutyOf(m, result)) : 0;
}
/** The heat a machine of a block brings in; a column's condenser and reboiler are named by their part. */
const dutyOf = (m, result) => (/reboiler/.test(m.part ?? "") ? 1 : /condenser|pumparound/.test(m.part ?? "") ? -1 : result?.blocks[m.block]?.duty_kW ?? 0);
/** The assumptions behind the size of a simulated machine that a person can change. side: utilitySide. */
export function assumeFields(m, blockType, side = 0) {
  const out = [];
  if (EXCHANGER_KINDS.includes(m.kind) && blockType !== undefined) {
    out.push("U_W_m2K");
    if (side > 0) out.push("steam_K");
    if (side < 0) out.push("coolant_K");
  }
  if (m.kind === "drum") out.push(m.part === "reflux drum" ? "reflux_min" : ["decanter", "settlers"].includes(m.part) ? "settler_min" : "drum_min");
  if (["reactor vessel", "stirred tank"].includes(m.kind) && ["conversion-reactor", "yield-reactor", "equilibrium-reactor", "gibbs-reactor", "crystallizer"].includes(blockType)) out.push("residence_s");
  if (m.kind === "stirred tank") out.push("tank_fill", "mixer_kW_m3");
  if (m.kind === "tray column") out.push("design_fraction", "tray_efficiency", "tray_spacing_m");
  if (m.kind === "packed column") out.push("packed_height_m", "design_fraction");
  if (["compressor", "blower"].includes(m.kind)) out.push("driver");
  return out;
}
/** The materials to choose from for a kind; [] where it has none of its own. */
export const materialChoices = kind => (NO_MATERIAL.includes(kind) ? [] : MATERIALS.filter(x => fits(x, kind)));

// ---------------------------------------------------------------- equipment that is not simulated

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const kindRow = k => [k, cap(ITEM_KINDS[k]?.name ?? k)];
/** A vacuum pump has no rule of its own: it is "other" equipment with this name and the person's price. */
export const VACUUM_PUMP = "vacuum-pump";
/** The kinds of the Add equipment form, in groups: [group, [[kind, name], ...]]. */
export const ITEM_GROUPS = [
  ["Tanks and vessels", ["storage tank", "stirred tank", "drum", "reactor vessel"].map(kindRow)],
  ["Moving and crushing solids", ["belt-conveyor", "screw-conveyor", "impact-crusher", "cone-crusher-plant", "jaw-crusher-plant", "screening-plant", "hammer-mill", "grinder", "pellet-mill"].map(kindRow)],
  ["Filters, dryers, crystals", ["dryer", "centrifuge", "thickener", "belt-filter-press", "plate-filter-press", "vacuum-filter", "pressure-filter", "crystallizer"].map(kindRow)],
  ["Vacuum, air, steam and cold", [[VACUUM_PUMP, "Vacuum pump or ejector"], ...["air-compressor", "chiller", "solid-fuel-boiler", "scrubber"].map(kindRow)]],
  ["Pumps, compressors, exchangers, columns", ["pump", "compressor", "blower", "turbine", "motor", "heat exchanger", "condenser", "kettle reboiler", "fired heater", "tray column", "packed column", "tubular reactor", "membrane"].map(kindRow)],
  ["Anything else", [["other", "Other equipment, with your price"]]],
];
const PREFIX = { "storage tank": "TK", "stirred tank": "TK", drum: "V", "reactor vessel": "R", "tubular reactor": "R", [VACUUM_PUMP]: "VP", pump: "P", compressor: "K", blower: "K", "air-compressor": "K", "heat exchanger": "E", condenser: "E", "kettle reboiler": "E", "belt-conveyor": "CV", "screw-conveyor": "CV" };
/** A name that no machine has yet: "TK-1". */
export function freeId(kind, taken) {
  for (let n = 1; ; n++) { const id = `${PREFIX[kind] ?? "X"}-${n}`; if (!taken.includes(id)) return id; }
}
const NEEDS = new Map(), SAMPLE = { gas: "steam", tubes: "plain" };
/** The sizes an added machine cannot do without, asked from the engine itself: what it still takes without a word is not asked. */
function neededSizes(kind) {
  if (NEEDS.has(kind)) return NEEDS.get(kind);
  const taken = list => { try { return !itemMachines({ items: [{ id: "x", kind, size: Object.fromEntries(list.map(k => [k, SAMPLE[k] ?? 1])) }] })[0].missing; } catch { return false; } };
  let need = lackingSizes(kind, {});
  for (const k of [...need].reverse()) { const rest = need.filter(x => x !== k); if (taken(rest)) need = rest; }
  NEEDS.set(kind, need);
  return need;
}
/** The fields of a new item: its sizes, and whether it has a material, a pressure, and a price of CHEPTA. */
export function itemForm(kind) {
  const special = ITEM_KINDS[kind], none = kind === "other" || kind === VACUUM_PUMP;
  return { sizes: none ? [] : special ? Object.keys(special.size) : [...neededSizes(kind), ...(kind === "turbine" ? ["gas"] : [])], material: !none && !special ? materialChoices(kind) : [], pressure: !none && !special && kind !== "motor", price: none ? "needed" : "instead" };
}
/** The item of a filled form: { id, kind, size, material, pressure_bar, vacuum, number, note, price: { value, currency, year, basis } }. */
export function itemOf({ id, kind, size = {}, material, pressure_bar, vacuum, number, note, price }) {
  const vac = kind === VACUUM_PUMP, out = { id: String(id ?? "").trim(), kind: vac ? "other" : kind };
  if (Object.keys(size).length) out.size = copy(size);
  if (material) out.material = material;
  if (pressure_bar != null) out.pressure_bar = pressure_bar;
  if (vacuum) out.vacuum = true;
  if (number != null && number !== 1) out.number = number;
  if (String(note ?? "").trim() || vac) out.note = String(note ?? "").trim() || "vacuum pump";
  if (price?.value != null) out.price = copy(price);
  return out;
}

// ---------------------------------------------------------------- files

export const NOT_AN_OFFER = "An estimate, not an offer.";
const basisLine = c => `US dollars of ${c.year}, US price level, machines at the factory gate, not installed.`;
/** The answer without the words of the user's price file: what a machine that uses it "includes" is text of that file. */
const noFileText = c => ({ ...c, machines: c.machines.map(m => (m.label === "user" && m.own_file ? { ...m, includes: "as your price file says" } : m)) });

/** The estimate as CSV: a line per machine (src/cost/report.js), then the totals and what they are. */
export function costCsvFile(c) {
  const q = v => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v), line = (...v) => v.map(x => q(String(x ?? ""))).join(",");
  const t = c.total, i = c.installed;
  return `${costCsv(noFileText(c))}\r\n${[
    line("What", "Price", "Range"), line(`Equipment${t.at_least && t.price != null ? " (at least: machines without a price are not counted)" : ""}`, t.text, t.range_text),
    ...(i ? [line("Installed plant, a factor for each type of machine", i.by_type.text, i.by_type.range_text), line("Check: one factor for the whole plant", i.check.text, i.check.note ?? ""), line(c.beside.text), line(c.first_plant.text)] : []),
    line(NOT_AN_OFFER, basisLine(c)),
  ].join("\r\n")}\r\n`;
}

const round = v => (typeof v === "number" ? Math.round(v) : null);
/** The sheets of the Excel file (xlsx.js): Total, Machines, Without a price. Values only. */
export function costSheets(cost, { title = null, version = "" } = {}) {
  const c = noFileText(cost), b = v => ({ v, s: "bold" }), t = c.total, i = c.installed, money = (name, x) => [name, round(x.price), round(x.range?.[0]), round(x.range?.[1])];
  const head = ["Machine", "What", "Size", "The size is", "Material", "Material is a proposal", "Design pressure, bar above atmosphere", "Vacuum", "Working", "Standing by", `Price, $ of ${c.year}`, "Low, $", "High, $", "Share of the total", "Label", "The range rests on", "The price includes", "Installation factor", "Installed, $", "How the size was found"];
  const rows = c.machines.map(m => [m.id, machineWords(m), m.size_text, m.size_label ?? "", m.material ?? "", m.material_assumed ? "yes" : "no", m.pressure_bar == null ? null : +m.pressure_bar.toPrecision(3), m.vacuum ? "yes" : "no", m.number, m.spare,
    round(m.in_total?.price), round(m.in_total?.range?.[0]), round(m.in_total?.range?.[1]), m.in_total ? +m.in_total.share.toFixed(3) : null,
    m.status === "priced" ? LABEL_WORDS[m.label][0] : m.status === "inside" ? `in the price of ${m.inside.join(", ")}` : "no price", m.range_rests_on ?? "", m.includes ?? "",
    m.installed?.factor != null ? +m.installed.factor.toPrecision(3) : null, round(m.installed?.price), m.assumptions.map(plainText).join(" ")]);
  const sheets = [
    { name: "Total", cols: [54, 18, 18, 18], rows: [
      [{ v: title ? `Cost of the equipment: ${title}` : "Cost of the equipment", s: "head" }], [b(NOT_AN_OFFER)], [basisLine(c)], [`Exported from CHEPTA ${version}`.trim()], [],
      [b(""), b("Price, $"), b("Low, $"), b("High, $")],
      money(`Equipment${t.at_least && t.price != null ? ", at least (machines without a price are not counted)" : ""}`, t),
      ...(i ? [money("Installed plant, a factor for each type of machine", i.by_type), ["Check: one factor for the whole plant", round(i.check.price), i.check.note ?? null], [c.beside.text], [c.first_plant.text]] : []),
      ...(c.as_drawn ? [money("Equipment with the reactors as drawn", c.as_drawn.total)] : []), [],
      ["Site", c.site], ["The plant handles", c.phase], ["Working capital", "not in it"], [],
      [b("Label"), b("Machines"), b("Share of the money"), b("Means")],
      ...Object.entries(c.labels).filter(([, l]) => l.machines).map(([k, l]) => [LABEL_WORDS[k][0], l.machines, +l.share.toFixed(3), LABEL_WORDS[k][1]]), [],
      ...(remarksOf(c).length ? [[b("Please note")], ...remarksOf(c).map(x => [x])] : [])] },
    { name: "Machines", cols: [18, 18, 20, 11, 20, 12, 14, 9, 9, 9, 14, 12, 12, 10, 12, 40, 40, 12, 14, 80], freeze: [2, 1], rows: [[NOT_AN_OFFER], head.map(b), ...rows] },
  ];
  sheets.push({ name: "Beside the process", cols: [26, 20, 90], rows: [["Part", "State", "Why"].map(b), ...c.beside.items.map(x => [x.name, BESIDE_WORDS[x.state], x.how])] });
  if (c.missing.length) sheets.push({ name: "Without a price", cols: [18, 20, 70, 60], rows: [["Machine", "What", "Why", "What to give"].map(b), ...c.missing.map(m => [m.id, m.name ?? m.kind, plainText(m.reason), giveWords(m.give)])] });
  return sheets;
}
/** "plant - cost.xlsx" */
export const costFileName = (title, ext) => `${(title || "flowsheet").replace(/[\\/:*?"<>|]+/g, "-")} - cost.${ext}`;
export { checkText, moneyText, rangeText };
