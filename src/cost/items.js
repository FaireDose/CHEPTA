/**
 * The general cost block (proposal 0032, "The general cost block (accepted)", 2026-12-25): equipment with a cost and no
 * simulation (conveyors, crushers, tanks with mixers, anything else). The items live in `cost.items` of the project
 * file, beside "flowsheet" and not in it, so the solver never sees them and they never touch the balance:
 *
 *   "cost": { "items": [
 *     { "id": "K-101", "kind": "belt-conveyor", "size": { "width_in": 24, "length_m": 20 }, "material": "carbon steel", "number": 2, "power_kW": 7.5, "section": "solids" },
 *     { "id": "X-1", "kind": "other", "note": "bagging line", "price": { "value": 180000, "currency": "EUR", "year": 2024, "basis": "purchased" } } ] }
 *
 * The section also keeps the user's settings and changes (src/cost/section.js checks it); itemMachines gives the items as
 * machines (src/cost/machine.js) with simulated: false. An item without size and price stays in the list as missing.
 * No price and no power is estimated here. The kinds are those with a price route in docs/COST_METHOD.md, sections 18, 19
 * and 22, the kinds of simulated equipment, and "other".
 */
import { fail } from "../util/errors.js";
import { MACHINE_KINDS, MATERIALS, NO_MATERIAL, NOT_GIVEN, checkMachine, checkOwnPrice, checkSize, lackingSizes } from "./machine.js";

const k = (name, phase, size) => Object.freeze({ name, phase, size: Object.freeze(size) });
/** Kinds that no block of the flowsheet has: name, default phase for the plant factor, size fields (unit in the name). */
export const ITEM_KINDS = Object.freeze({
  "belt-conveyor": k("belt conveyor", "solids", { width_in: "belt width, inches", length_m: "length, m" }),
  "screw-conveyor": k("screw conveyor", "solids", { length_m: "length, m" }),
  "impact-crusher": k("impact crusher", "solids", { solids_t_h: "solids, t/h" }),
  "cone-crusher-plant": k("cone crusher plant", "solids", { solids_t_h: "solids, t/h" }),
  "jaw-crusher-plant": k("jaw crusher plant", "solids", { solids_t_h: "solids, t/h" }),
  "screening-plant": k("screening plant", "solids", { area_m2: "area of one deck, m²" }),
  "hammer-mill": k("hammer mill", "solids", { solids_t_d: "solids, t/d" }),
  "grinder": k("grinder", "solids", { solids_t_d: "solids, t/d" }),
  "pellet-mill": k("pellet mill", "solids", { solids_t_d: "solids, t/d" }),
  "dryer": k("rotary dryer", "solids", { solids_t_d: "dry solids, t/d" }),
  "centrifuge": k("centrifuge", "solids", { solids_t_d: "solids, t/d" }),
  "thickener": k("thickener", "solids", { area_m2: "area, m²" }),
  "belt-filter-press": k("belt filter press", "solids", { width_m: "belt width, m" }),
  "plate-filter-press": k("plate filter press", "solids", { cake_m3: "cake volume, m³" }),
  "vacuum-filter": k("vacuum filter", "solids", { area_m2: "filter area, m²" }),
  "pressure-filter": k("pressure filter", "solids", { area_m2: "filter area, m²" }),
  "crystallizer": k("crystallizer", "solids", { feed_m3_h: "feed, m³/h" }),
  "chiller": k("water chiller", "fluids", { cooling_kW: "cold, kW" }),
  "scrubber": k("gas scrubber", "fluids", { gas_m3_h: "gas, m³/h" }),
  "solid-fuel-boiler": k("solid-fuel steam boiler", "fluids", { steam_t_h: "steam, t/h" }),
  "air-compressor": k("screw air compressor", "fluids", { shaft_kW: "power, kW" }),
});
/** What a project's cost section may hold: the items, and the settings of src/cost/section.js. */
export const SECTION_KEYS = Object.freeze(["items", "site", "phase", "reactors", "material", "exchanger_material", "assumptions", "machines", "beside", "own_price_file", "operating", "operating_price_file"]);
const KEYS = ["id", "kind", "size", "material", "number", "price", "power_kW", "section", "note", "phase", "installs_like", "pressure_bar", "vacuum"];
const isObj = v => v != null && typeof v === "object" && !Array.isArray(v);
/** "belt conveyor" and "belt-conveyor", "heat-exchanger" and "heat exchanger" are the same kind. */
const itemKind = s => [String(s).toLowerCase().trim().replace(/\s+/g, "-")].find(x => x in ITEM_KINDS)
  ?? Object.keys(MACHINE_KINDS).find(m => m.replace(/\s+/g, "-") === String(s).toLowerCase().trim().replace(/[\s_]+/g, "-")) ?? null;

/** One item as a machine; throws BAD_INPUT with what is wrong and what is allowed. */
function itemMachine(item, i) {
  if (!isObj(item)) throw fail("BAD_INPUT", `cost.items[${i}] must be an object such as { "id": "K-101", "kind": "belt-conveyor", "size": { ... } }.`);
  if (typeof item.id !== "string" || !item.id.trim()) throw fail("BAD_INPUT", `cost.items[${i}] needs a name in "id", such as "K-101".`);
  const who = `cost.items, ${item.id}`, bad = text => fail("BAD_INPUT", `${who}: ${text}`);
  const extra = Object.keys(item).filter(x => !KEYS.includes(x));
  if (extra.length) throw bad(`unknown field ${extra.map(x => `"${x}"`).join(", ")}. Known: ${KEYS.join(", ")}.`);
  if (typeof item.kind !== "string") throw bad(`"kind" is needed: ${[...Object.keys(ITEM_KINDS), ...Object.keys(MACHINE_KINDS)].join(", ")}.`);
  const kind = itemKind(item.kind);
  if (!kind) throw bad(`unknown kind "${item.kind}". Known: ${[...Object.keys(ITEM_KINDS), ...Object.keys(MACHINE_KINDS)].join(", ")}. For any other equipment use "other" with your own price.`);
  const special = ITEM_KINDS[kind];
  for (const x of ["note", "section"]) if (item[x] != null && typeof item[x] !== "string") throw bad(`"${x}" must be text.`);
  if (item.phase != null && !["solids", "fluids"].includes(item.phase)) throw bad("\"phase\" is \"solids\" or \"fluids\".");
  if (item.installs_like != null && !["solids", "package"].includes(item.installs_like)) throw bad("\"installs_like\" is \"solids\" or \"package\": which installation factor the item gets.");
  if (item.power_kW != null && !(typeof item.power_kW === "number" && Number.isFinite(item.power_kW) && item.power_kW >= 0)) throw bad("\"power_kW\" must be a number of 0 or more: the electric power of one unit.");
  if (item.vacuum != null && typeof item.vacuum !== "boolean") throw bad("\"vacuum\" is true or false.");
  if (item.material != null && kind !== "other" && !special && !MATERIALS.includes(item.material)) throw bad(`"material" must be one of ${MATERIALS.join("; ")} (got ${JSON.stringify(item.material)}).`);

  const size = { ...(item.size ?? {}) };
  if (special) {
    const unknown = Object.keys(isObj(item.size) ? item.size : {}).filter(x => !(x in special.size));
    if (item.size != null && !isObj(item.size) || unknown.length) throw bad(`the size of a ${special.name} is ${Object.entries(special.size).map(([n, t]) => `${n} (${t})`).join(" and ")}${unknown.length ? `; "${unknown[0]}" is not known` : ""}.`);
  }
  const machineKind = special ? "other" : kind;
  checkSize(machineKind, item.size ?? {}, who, { free: machineKind === "other" });

  let own;
  if (item.price != null) {
    const p = item.price;
    if (!isObj(p)) throw bad("\"price\" must be an object { value, currency, year, basis }.");
    const px = Object.keys(p).filter(x => !["value", "currency", "year", "basis"].includes(x));
    if (px.length) throw bad(`price: unknown field "${px[0]}". Known: value, currency, year, basis.`);
    if (!["purchased", "installed"].includes(p.basis)) throw bad("price.basis is needed, \"purchased\" or \"installed\": an installed price gets no installation factor.");
    own = checkOwnPrice({ price: p.value, currency: p.currency, year: p.year, includes: p.basis }, who);
  }

  const lacking = special ? Object.keys(special.size).filter(x => size[x] == null) : lackingSizes(kind, size);
  const assumptions = [];
  let missing;
  if (!own && kind === "other") missing = "\"Other\" equipment has only your own price: give it with its currency, its year and whether it is purchased or installed.";
  else if (!own && lacking.length) missing = `The size is not given: ${lacking.map(x => (special ? special.size[x] : `${MACHINE_KINDS[kind][x].text}, ${MACHINE_KINDS[kind][x].unit}`)).join(", ")}. Give it, or your own price.`;
  const material = item.material ?? (NO_MATERIAL.includes(kind) && kind !== "other" ? null : NOT_GIVEN);
  if (material === NOT_GIVEN) assumptions.push("Material: not given; the price is then for the material that the evidence prints.");
  if (item.power_kW == null) assumptions.push("Electric power: not given. It is not estimated and not counted as zero.");
  const phase = item.phase ?? special?.phase;
  if (special && item.phase == null) assumptions.push(`Counted as ${phase} for the plant factor (the usual phase of a ${special.name}); you can change it.`);
  if (kind === "other" && own?.includes === "purchased" && !item.installs_like) assumptions.push("Installation factor: not chosen. It can be the one for solids equipment (1.7) or for a package (1.8).");
  if (item.pressure_bar == null) assumptions.push("Design pressure: not given.");
  // the volume of a vessel and the area of an exchanger are enough for the price (accepted 2026-12-27)
  if (["drum", "reactor vessel"].includes(kind) && size.volume_m3 != null && size.diameter_m == null) assumptions.push("Shape: not given; a vessel three times as long as wide is taken.");
  return checkMachine({
    id: item.id, block: null, kind: machineKind, size, pressure_bar: item.pressure_bar ?? null, vacuum: item.vacuum ?? false, material,
    number: item.number ?? 1, spare: 0, simulated: false, assumptions,
    ...(own ? { own_price: own } : {}), ...(missing ? { missing } : {}),
    ...(machineKind === "other" ? { name: special?.name ?? item.note ?? item.id } : {}), ...(special ? { item_kind: kind } : {}),
    ...(item.power_kW != null ? { power_kW: item.power_kW } : {}), ...(phase ? { phase } : {}),
    ...Object.fromEntries(["section", "note", "installs_like"].filter(x => item[x] != null).map(x => [x, item[x]])),
  });
}

/** The items of a cost section as machines with simulated: false, in the order of the file; [] without a section. */
export function itemMachines(cost) {
  if (cost == null) return [];
  if (!isObj(cost)) throw fail("BAD_INPUT", "\"cost\" must be an object such as { \"items\": [ ... ] }.");
  const extra = Object.keys(cost).filter(x => !SECTION_KEYS.includes(x));
  if (extra.length) throw fail("BAD_INPUT", `cost: unknown field "${extra[0]}". Known: ${SECTION_KEYS.join(", ")}.`);
  if (cost.items == null) return [];
  if (!Array.isArray(cost.items)) throw fail("BAD_INPUT", "cost.items must be a list.");
  const out = cost.items.map(itemMachine);
  const twice = out.find((m, i) => out.findIndex(o => o.id === m.id) !== i);
  if (twice) throw fail("BAD_INPUT", `cost.items: ${twice.id} is there twice; each item needs its own id.`);
  return out;
}
