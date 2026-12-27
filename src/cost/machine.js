/**
 * A machine of the cost estimate (roadmap E1 and E2; proposal 0032): the plain object that the sizing half
 * (src/cost/machines.js, src/cost/items.js) hands to the price half. No price is calculated here.
 *
 *   { id: "HX1", block: "HX1" | null, part: "condenser" (optional), kind, size: { ... }, pressure_bar, vacuum, material,
 *     number, spare, simulated, assumptions: ["..."], own_price?: { price, currency, year, includes }, missing?: "why" }
 *
 *  - pressure_bar: the design pressure above atmosphere, bar (0 for a machine at or below atmosphere); null where the
 *    machine has none (a motor) or where it is not known, which `assumptions` then says;
 *  - number: units working; spare: units standing by; size and own_price are of ONE unit;
 *  - missing: why no size is known, and what the user has to give. A size that is not known is null or absent, never 0.
 *
 * Further fields, all optional (OPTIONAL_FIELDS): what the price half may use and what the user reads beside the size.
 * Units are in the field names: m, m2, m3, m3_h (per hour), kW, bar (above atmosphere), bar_abs (absolute).
 */
import { fail } from "../util/errors.js";

const f = (unit, text, optional = false) => Object.freeze({ unit, text, optional });
/** A size that the price does without: it follows from another one, or only informs. It is shown, never asked. */
const follows = (unit, text) => Object.freeze({ unit, text, optional: false, follows: true });
const SIDES = Object.freeze({ p_shell_bar: f("bar above atmosphere", "design pressure of the shell", true), p_tube_bar: f("bar above atmosphere", "design pressure of the tubes", true) });
const EXCHANGER = Object.freeze({ area_m2: f("m²", "heat transfer area"), duty_kW: follows("kW", "heat duty"), ...SIDES });
const GAS_MACHINE = Object.freeze({ shaft_kW: f("kW", "shaft power"), flow_m3_h: f("m³/h", "volume flow at the suction"),
  p_in_bar_abs: f("bar absolute", "suction pressure"), p_out_bar_abs: f("bar absolute", "discharge pressure"), gas: f("text", "the gas") });
const VESSEL = Object.freeze({ volume_m3: f("m³", "volume"), diameter_m: follows("m", "inside diameter"), length_m: follows("m", "length or height") });

/** The kinds and their size fields: { unit, text, optional, follows }. An optional size, or one that follows from another, may be null (not known). */
export const MACHINE_KINDS = Object.freeze({
  "pump": Object.freeze({ flow_m3_h: f("m³/h", "volume flow"), head_m: f("m", "head"), shaft_kW: f("kW", "shaft power"), density_kg_m3: f("kg/m³", "density of the liquid", true) }),
  "compressor": Object.freeze({ ...GAS_MACHINE, train_kW: f("kW", "shaft power of the whole train, when this is one casing of it", true) }), "blower": GAS_MACHINE,
  "turbine": Object.freeze({ shaft_kW: f("kW", "shaft power"), gas: f("text", "what it runs on: \"steam\", or the gas of an expander", true) }),
  "motor": Object.freeze({ shaft_kW: f("kW", "power given to the shaft") }),
  "heat exchanger": EXCHANGER, "condenser": EXCHANGER, "kettle reboiler": EXCHANGER,
  "fired heater": Object.freeze({ duty_kW: f("kW", "heat duty"), tubes: f("text", "\"plain\" or \"stainless\"") }),
  "tray column": Object.freeze({ diameter_m: f("m", "inside diameter"), height_m: f("m", "height of one shell"), trays: f("trays", "trays in one shell") }),
  "packed column": Object.freeze({ diameter_m: f("m", "inside diameter"), height_m: f("m", "height of one shell"), packing_m3: f("m³", "packing in one shell") }),
  "drum": VESSEL, "reactor vessel": VESSEL,
  "tubular reactor": Object.freeze({ area_m2: f("m²", "inside area of the tubes"), shell_diameter_m: f("m", "shell diameter"), volume_m3: f("m³", "volume inside the tubes"),
    ...SIDES, tubes: f("tubes", "tubes in one shell", true), tube_od_m: f("m", "outside diameter of a tube", true), tube_wall_m: f("m", "wall of a tube", true), tube_length_m: f("m", "length of a tube", true),
    methanol_t_day: f("t/day", "methanol made by all units together: compares them with the usual size", true) }),
  "stirred tank": Object.freeze({ volume_m3: f("m³", "volume of the tank"), mixer_kW: f("kW", "motor power of the mixer"), diameter_m: f("m", "inside diameter", true), length_m: f("m", "height", true),
    coil: f("true or false", "a coil inside", true), jacket: f("true or false", "a jacket", true) }),
  "storage tank": Object.freeze({ volume_m3: f("m³", "volume") }),
  "membrane": Object.freeze({ area_m2: f("m²", "membrane area") }),
  "other": Object.freeze({}),
});
export const EXCHANGER_KINDS = Object.freeze(["heat exchanger", "condenser", "kettle reboiler"]);
export const MIXED = "carbon steel, stainless tubes";
export const MATERIALS = Object.freeze(["carbon steel", "stainless", MIXED, "alloy"]);
/** A cost item's material when the user gives none (proposal 0032: else "not given", priced as the evidence prints it). */
export const NOT_GIVEN = "not given";
/** What a plant or a part of it handles, for the one factor of the whole plant. */
export const PHASES = Object.freeze(["solids", "mixed", "fluids"]);
/** Kinds without a material of their own in this list: material null. */
export const NO_MATERIAL = Object.freeze(["motor", "membrane", "other"]);

const FIELDS = ["id", "block", "part", "kind", "size", "pressure_bar", "vacuum", "material", "number", "spare", "simulated", "assumptions", "own_price", "missing"];
/** Fields besides the common format, each optional. */
export const OPTIONAL_FIELDS = Object.freeze({
  name: "what the machine is, in words (kind \"other\")",
  item_kind: "the kind of a cost item that is not one of MACHINE_KINDS (src/cost/items.js), e.g. \"belt-conveyor\"",
  material_assumed: "true when the material is CHEPTA's proposal and not the user's",
  size_label: "\"rough\" where the rule behind the size did not pass its test",
  size_factor: "[low, high]: how far the real size may lie from the one given, where that widens the range of the price",
  service: "what the machine does, one line",
  references: "the project's records behind the assumptions: decisions, sections of COST_METHOD.md, files",
  vacuum_side: "an exchanger under vacuum: the side that holds it, \"shell\", \"tubes\" or \"both\"",
  driver: "a compressor's or blower's driver: \"motor\", \"turbine\" or \"none\"",
  outlet_bar: "a pump: the highest pressure at its outlet, bar above atmosphere; its price goes by it, not by the design pressure",
  drives: "a driver's machine: the id of the compressor",
  serves: "a motor or ejector: id of the machine (or a list) whose price may already hold it",
  electric_kW: "a motor's electricity",
  power_kW: "the electric power of one unit of a cost item, as the user gave it",
  section: "a cost item's plant section, or the block it stands beside",
  phase: "the phase for the plant factor, when it differs from the plant's: \"solids\", \"mixed\" or \"fluids\"",
  built_on_site: "a tank built on site: true gives it the installation factor of one",
  own_includes: "which \"includes\" of your price file is meant",
  installs_like: "a cost item of kind \"other\": which installation factor, \"solids\" or \"package\"",
  note: "the user's note",
});

const isObj = v => v != null && typeof v === "object" && !Array.isArray(v);
const list = keys => keys.map(k => `"${k}"`).join(", ");
const bad = (id, text, details) => fail("BAD_INPUT", `Machine ${id}: ${text}`, details);

/** The fields a kind needs that `size` does not have. */
export const lackingSizes = (kind, size) => Object.entries(MACHINE_KINDS[kind] ?? {}).filter(([k, d]) => !d.optional && !d.follows && size?.[k] == null).map(([k]) => k);

/** Check a price typed by the user, for ONE unit; the year is needed to move it to today (proposal 0032, answer 5). */
export function checkOwnPrice(p, id) {
  if (!isObj(p)) throw bad(id, "own_price must be an object { price, currency, year, includes }.");
  const extra = Object.keys(p).filter(k => !["price", "currency", "year", "includes"].includes(k));
  if (extra.length) throw bad(id, `own_price: unknown field ${list(extra)}. Known: price, currency, year, includes.`);
  if (!(typeof p.price === "number" && Number.isFinite(p.price) && p.price > 0)) throw bad(id, `own_price.price must be a positive number (got ${JSON.stringify(p.price)}).`);
  if (!(typeof p.currency === "string" && /^[A-Z]{3}$/.test(p.currency))) throw bad(id, `own_price.currency must be a code of three capital letters such as "EUR" (got ${JSON.stringify(p.currency)}).`);
  if (!(Number.isInteger(p.year) && p.year >= 1900 && p.year <= 2100)) throw bad(id, `own_price.year is needed, a year such as 2024, to move the price to today (got ${JSON.stringify(p.year)}).`);
  if (p.includes != null && typeof p.includes !== "string") throw bad(id, "own_price.includes must be text: what the price includes, e.g. \"purchased\" or \"installed\".");
  return { ...p };
}

/** Check a size object: only the fields of the kind, positive numbers (or null). Kind "other" and items take any field. */
export function checkSize(kind, size, id, { free = false } = {}) {
  if (!isObj(size)) throw bad(id, "size must be an object with the fields of its kind.");
  const known = MACHINE_KINDS[kind];
  for (const [k, v] of Object.entries(size)) {
    if (!free && !known[k]) throw bad(id, `a ${kind} has no size field "${k}". Known: ${Object.entries(known).map(([n, d]) => `${n} (${d.unit})`).join(", ")}.`);
    if (v == null) continue;
    if (known[k]?.unit === "true or false") { if (typeof v !== "boolean") throw bad(id, `${k} must be true or false (got ${JSON.stringify(v)}).`); continue; }
    if (kind === "fired heater" && k === "tubes" && !["plain", "stainless"].includes(v)) throw bad(id, `tubes must be "plain" or "stainless" (got ${JSON.stringify(v)}).`);
    if (known[k]?.unit === "text" || (free && typeof v === "string")) { if (typeof v !== "string") throw bad(id, `${k} must be text.`); continue; }
    if (!(typeof v === "number" && Number.isFinite(v))) throw bad(id, `${k} must be a number (got ${JSON.stringify(v)}).`);
    // a design pressure above atmosphere may be 0; every other size of 0 would be a missing size in disguise
    const pressure = k === "p_shell_bar" || k === "p_tube_bar";
    if (pressure ? v < 0 : !(v > 0)) throw bad(id, `${k} must be ${pressure ? "0 or more" : "above 0"} (got ${v}); a size that is not known is left out, never 0.`);
  }
  return { ...size };
}

/** Check one machine and return it (a copy). Throws BAD_INPUT naming the machine, the field and what is allowed. */
export function checkMachine(m) {
  if (!isObj(m)) throw fail("BAD_INPUT", "A machine must be an object.");
  if (typeof m.id !== "string" || !m.id.trim()) throw fail("BAD_INPUT", `A machine needs an id, a text such as "E-101" (got ${JSON.stringify(m.id)}).`);
  const id = m.id;
  const extra = Object.keys(m).filter(k => !FIELDS.includes(k) && !(k in OPTIONAL_FIELDS));
  if (extra.length) throw bad(id, `unknown field ${list(extra)}. Known: ${[...FIELDS, ...Object.keys(OPTIONAL_FIELDS)].join(", ")}.`);
  if (!Object.hasOwn(MACHINE_KINDS, m.kind)) throw bad(id, `unknown kind ${JSON.stringify(m.kind)}. Known: ${Object.keys(MACHINE_KINDS).join(", ")}.`);
  if (m.block !== null && typeof m.block !== "string") throw bad(id, "block must be the id of a block, or null.");
  if (typeof m.simulated !== "boolean") throw bad(id, "simulated must be true or false.");
  if (typeof m.vacuum !== "boolean") throw bad(id, "vacuum must be true or false.");
  const size = checkSize(m.kind, m.size, id, { free: m.kind === "other" });
  if (m.pressure_bar !== null && !(typeof m.pressure_bar === "number" && m.pressure_bar >= 0 && Number.isFinite(m.pressure_bar))) {
    throw bad(id, `pressure_bar is the design pressure above atmosphere, 0 or more, or null when it is not known (got ${JSON.stringify(m.pressure_bar)}); below atmosphere: pressure_bar 0 and vacuum true.`);
  }
  for (const [k, least] of [["number", 1], ["spare", 0]]) if (!(Number.isInteger(m[k]) && m[k] >= least)) throw bad(id, `${k} must be a whole number of at least ${least} (got ${JSON.stringify(m[k])}).`);
  const none = m.material === null && NO_MATERIAL.includes(m.kind), open = m.material === NOT_GIVEN && !m.simulated;
  if (!none && !open && !MATERIALS.includes(m.material) && !(m.kind === "other" && typeof m.material === "string")) throw bad(id, `material must be one of ${list(MATERIALS)} (got ${JSON.stringify(m.material)}).`);
  if (m.material === MIXED && !EXCHANGER_KINDS.includes(m.kind) && m.kind !== "other") throw bad(id, `"${MIXED}" is for exchangers, not for a ${m.kind}.`);
  if (m.phase != null && !PHASES.includes(m.phase)) throw bad(id, `phase must be one of ${list(PHASES)} (got ${JSON.stringify(m.phase)}).`);
  if (m.outlet_bar != null && !(typeof m.outlet_bar === "number" && Number.isFinite(m.outlet_bar) && m.outlet_bar >= 0)) throw bad(id, `outlet_bar must be a number of 0 or more (got ${JSON.stringify(m.outlet_bar)}).`);
  if (m.size_factor != null && !(Array.isArray(m.size_factor) && m.size_factor.length === 2 && m.size_factor[0] > 0 && m.size_factor[0] <= 1 && m.size_factor[1] >= 1 && Number.isFinite(m.size_factor[1]))) throw bad(id, `size_factor must be [low, high], such as [0.5, 2] (got ${JSON.stringify(m.size_factor)}).`);
  if (m.vacuum_side != null && !["shell", "tubes", "both"].includes(m.vacuum_side)) throw bad(id, `vacuum_side must be "shell", "tubes" or "both" (got ${JSON.stringify(m.vacuum_side)}).`);
  if (m.built_on_site != null && typeof m.built_on_site !== "boolean") throw bad(id, "built_on_site must be true or false.");
  if (m.own_includes != null && typeof m.own_includes !== "string") throw bad(id, "own_includes must be text.");
  if (!Array.isArray(m.assumptions) || m.assumptions.some(a => typeof a !== "string")) throw bad(id, "assumptions must be a list of texts.");
  if (m.own_price !== undefined) checkOwnPrice(m.own_price, id);
  if (m.missing !== undefined && !(typeof m.missing === "string" && m.missing)) throw bad(id, "missing must be a text: why no size is known.");
  const lacking = lackingSizes(m.kind, size);
  if (lacking.length && m.missing === undefined && m.own_price === undefined) {
    throw bad(id, `a ${m.kind} needs ${lacking.map(k => `${k} (${MACHINE_KINDS[m.kind][k].text}, ${MACHINE_KINDS[m.kind][k].unit})`).join(", ")}; if a size is not known, say why in "missing".`);
  }
  if (m.kind === "other" && !m.name) throw bad(id, "a machine of kind \"other\" needs a name: what it is, in words.");
  return { ...m, size, assumptions: m.assumptions.slice() };
}
