/**
 * The "cost" section of a project file (format 15; proposal 0032): what the user set for the cost estimate, never what was calculated.
 *
 *   "cost": {
 *     "items": [ ... ],                                       // equipment that is not simulated (items.js)
 *     "site": "existing", "phase": "fluids", "reactors": "usual",
 *     "material": "stainless", "exchanger_material": "...",   // the plant's materials
 *     "assumptions": { "pressure_margin_bar": 1.7 },          // plant-wide, the keys of ASSUMPTIONS (sizes.js)
 *     "machines": { "T1-reboiler": { "kind", "size", "pressure_bar", "vacuum", "material", "number", "spare", "own_price", "assume", "leave_out", ... } },
 *     "beside": { "storage": "left out", "boiler": "bought" }, // what stands beside the process, as the user answered (beside.js)
 *     "own_price_file": { "used": true, "machines": ["E1"] }, // only THAT a price file was used, and for which machines
 *     "operating": { "hours_per_year": 8000, "product": ... } // what the user set for the operating cost (operating-settings.js)
 *     "operating_price_file": { "used": true }                // only THAT a file with private prices was used for it
 *   }
 *
 * The content of the user's price files is never part of it: own_price_file and operating_price_file take these fields and refuse every other one.
 */
import { fail } from "../util/errors.js";
import { MACHINE_KINDS, MATERIALS, MIXED, PHASES, checkOwnPrice } from "./machine.js";
import { ASSUMPTIONS, MACHINE_ONLY } from "./sizes.js";
import { SECTION_KEYS, itemMachines } from "./items.js";
import { checkBeside } from "./beside.js";
import { checkOperating, mergeOperating } from "./operating-settings.js";

/** What can be changed on one machine. */
export const OVERRIDES = Object.freeze(["kind", "size", "pressure_bar", "vacuum", "material", "number", "spare", "own_price", "assume", "leave_out", "phase", "built_on_site", "own_includes"]);
/** The settings of the plant that an estimate takes as options too. */
export const SETTINGS = Object.freeze(["site", "phase", "reactors", "material", "exchanger_material", "assumptions", "machines", "beside"]);
export const SITES = Object.freeze(["existing", "new"]);
export const REACTORS = Object.freeze(["usual", "as drawn"]);

const isObj = v => v != null && typeof v === "object" && !Array.isArray(v);
const copy = v => JSON.parse(JSON.stringify(v));
const bad = m => fail("BAD_INPUT", m);

export function checkAssume(o, where, extra = []) {
  if (o == null) return {};
  if (!isObj(o)) throw bad(`${where} must be an object of assumptions.`);
  for (const [k, v] of Object.entries(o)) {
    if (!Object.hasOwn(ASSUMPTIONS, k) && !extra.includes(k)) throw bad(`${where}: unknown assumption "${k}". Known: ${[...Object.keys(ASSUMPTIONS), ...extra].join(", ")}.`);
    if (k === "driver") { if (!["motor", "turbine", "none"].includes(v)) throw bad(`${where}: driver is "motor", "turbine" or "none".`); continue; }
    const pair = ["cooling_water_K", "chilled_water_K", "brine_K", "coolant_K"].includes(k), many = k === "steam_levels_K";
    const ok = x => typeof x === "number" && Number.isFinite(x) && (["pump_spares", "column_ends_m", "pressure_margin_share", "pressure_margin_bar", "tube_wall_m", "min_approach_K"].includes(k) ? x >= 0 : x > 0);
    if (pair ? !(Array.isArray(v) && v.length === 2 && v.every(ok) && v[1] > v[0]) : many ? !(Array.isArray(v) && v.every(ok)) : !ok(v)) {
      throw bad(`${where}: ${k} must be ${pair ? "[in, out] in K, the outlet warmer" : many ? "a list of temperatures in K" : "a positive number"} (got ${JSON.stringify(v)}).`);
    }
    if (["tray_efficiency", "design_fraction", "drum_fraction", "motor_efficiency", "tank_fill", "pressure_margin_share"].includes(k) && v > 1) throw bad(`${where}: ${k} is a share, at most 1 (got ${v}).`);
  }
  return { ...o };
}

/** The changes to machines, { "<id>": { ... } }: names and simple values; the sizes are checked with the machine, whose kind is known there. */
export function checkOverrides(machines, who) {
  if (machines == null) return {};
  if (!isObj(machines)) throw bad(`${who}: machines must be an object: { "<id of a machine>": { ... } }.`);
  for (const [id, o] of Object.entries(machines)) {
    if (!isObj(o)) throw bad(`machines, ${id}: give an object such as { material: "stainless" }.`);
    const x = Object.keys(o).filter(k => !OVERRIDES.includes(k));
    if (x.length) throw bad(`machines, ${id}: unknown field "${x[0]}". Known: ${OVERRIDES.join(", ")}.`);
    if (o.kind != null && !Object.hasOwn(MACHINE_KINDS, o.kind)) throw bad(`machines, ${id}: unknown kind ${JSON.stringify(o.kind)}. Known: ${Object.keys(MACHINE_KINDS).join(", ")}.`);
    if (o.size != null && !isObj(o.size)) throw bad(`machines, ${id}: size must be an object.`);
    if (o.leave_out != null && typeof o.leave_out !== "boolean") throw bad(`machines, ${id}: leave_out must be true or false.`);
    if (o.own_price != null) checkOwnPrice(o.own_price, id);
    checkAssume(o.assume, `machines, ${id}, assume`, MACHINE_ONLY);
  }
  return machines;
}

/** The settings of the plant, from the options of a call or from the file. */
export function checkSettings(o, who) {
  const oneOf = (k, list) => { if (o[k] != null && !list.includes(o[k])) throw bad(`${who}: ${k} must be one of ${list.map(x => JSON.stringify(x)).join(", ")} (got ${JSON.stringify(o[k])}).`); };
  oneOf("site", SITES); oneOf("phase", PHASES); oneOf("reactors", REACTORS);
  oneOf("material", MATERIALS.filter(m => m !== MIXED)); oneOf("exchanger_material", MATERIALS);
  checkAssume(o.assumptions, "assumptions");
  checkOverrides(o.machines, who);
  checkBeside(o.beside, who);
}

/** Does a cost section hold anything? An empty one is written and read like none. */
export const hasCost = cost => isObj(cost) && Object.values(cost).some(v => (Array.isArray(v) ? v.length > 0 : isObj(v) ? Object.keys(v).length > 0 : v != null));

/** Check a project's cost section; throws BAD_INPUT naming the item, machine or field. Returns a copy, null when there is none. */
export function checkCostSection(cost) {
  if (cost == null) return null;
  itemMachines(cost);
  checkSettings(cost, "cost");
  const f = cost.own_price_file;
  if (f != null) {
    const more = isObj(f) ? Object.keys(f).filter(k => !["used", "machines"].includes(k)) : [];
    if (!isObj(f) || more.length) throw bad(`cost.own_price_file says only that a price file was used and for which machines, { "used": true, "machines": ["E-101"] }${more.length ? `; "${more[0]}" must not stand in a project: prices of your file stay with you` : ""}.`);
    if (typeof f.used !== "boolean" || !(Array.isArray(f.machines) && f.machines.every(x => typeof x === "string"))) throw bad("cost.own_price_file: \"used\" is true or false and \"machines\" a list of machine ids.");
  }
  checkOperating(cost.operating, "cost.operating");
  const g = cost.operating_price_file;
  if (g != null && !(isObj(g) && typeof g.used === "boolean" && Object.keys(g).length === 1)) throw bad("cost.operating_price_file says only that a file with your prices was used, { \"used\": true }: the prices stay with you.");
  return copy(cost);
}

/** The saved settings with those of a call over them, field by field: { site, phase, ..., assumptions, machines }. */
export function mergeSettings(saved, options = {}) {
  const s = saved ?? {}, out = {};
  for (const k of SETTINGS) { const v = options[k] ?? s[k]; if (v != null) out[k] = v; }
  if (s.assumptions || options.assumptions) out.assumptions = { ...s.assumptions, ...options.assumptions };
  if (s.beside || options.beside) out.beside = { ...s.beside, ...options.beside };
  if (s.machines || options.machines) {
    out.machines = { ...s.machines };
    for (const [id, o] of Object.entries(options.machines ?? {})) {
      const before = out.machines[id] ?? {};
      out.machines[id] = { ...before, ...o, ...(before.size && o.size ? { size: { ...before.size, ...o.size } } : {}), ...(before.assume && o.assume ? { assume: { ...before.assume, ...o.assume } } : {}) };
    }
  }
  return out;
}

/** The section to save: the items, the settings that hold something, and the note on the price file. null when nothing is left. */
export function costSection(saved, settings = {}, own_price_file = undefined, operating = undefined, operating_price_file = undefined) {
  const out = {}, all = { items: saved?.items, ...mergeSettings(saved, settings), own_price_file: own_price_file ?? saved?.own_price_file, operating: mergeOperating(saved?.operating, operating), operating_price_file: operating_price_file ?? saved?.operating_price_file };
  for (const k of SECTION_KEYS) if (hasCost({ [k]: all[k] })) out[k] = copy(all[k]);
  return hasCost(out) ? checkCostSection(out) : null;
}
