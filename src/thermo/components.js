/**
 * Component lookup (layer 1): the components of src/data/components.json by id, name, alias,
 * formula or CAS number. Kept apart from system.js so that the library (library.js) and the
 * systems can both use it.
 *
 * The user's own data (proposal 0012, src/thermo/user-data.js) is an overlay: every function here takes it as an
 * optional argument, already checked by checkUserData(), and never stores it. Without it the databank alone is used.
 */
import componentData from "../data/components.json" with { type: "json" };
import { findSalt, isIon, listSalts, saltFromFormula, species as speciesRecord } from "./electrolyte/ions.js";
import { fail } from "../util/errors.js";

/** Ids of the user's own components start with this, so that they never collide with a databank id. */
export const USER_PREFIX = "user:";

// a user-data argument is a checked overlay (an object with `components`); anything else (e.g. the index Array.map
// passes as its second argument) is no user data
const overlay = ud => (ud && typeof ud === "object" && !Array.isArray(ud) && ud.components ? ud : null);

/**
 * The salts, strong acids and bases of src/data/ions.json as components (class "electrolyte"; proposal 0035, step E4). A person types whole
 * salts; the ions are found inside the liquid. They have no vapour pressure, no pairs and no records of a pure liquid: only the method for
 * salts in water ("PITZER") calculates with them, and every other method refuses a stream that carries one (method-scope.js).
 */
const ELECTROLYTES = Object.fromEntries(listSalts().map(s => [s.id, Object.freeze({ name: s.name, formula: s.formula, cas: s.cas, aliases: s.aliases, MW: s.MW, class: "electrolyte", ions: s.ions })]));
/** The id of a salt that is not in that list but is written as a formula of two known ions starts with this ("salt:KNO3"). */
export const SALT_PREFIX = "salt:";
const byFormula = new Map();
function formulaSalt(id) {
  if (!byFormula.has(id)) {
    const formula = id.slice(SALT_PREFIX.length), ions = saltFromFormula(formula);
    byFormula.set(id, ions && Object.freeze({ name: formula, formula, cas: null, aliases: [], class: "electrolyte", ions, MW: Object.entries(ions).reduce((a, [s, k]) => a + k * speciesRecord(s).MW, 0) }));
  }
  return byFormula.get(id);
}
const electrolyte = id => (Object.hasOwn(ELECTROLYTES, id) ? ELECTROLYTES[id] : String(id).startsWith(SALT_PREFIX) ? formulaSalt(id) : null);
/** Is this the id of a salt, strong acid or base that falls apart into ions in water? */
export const isElectrolyte = id => !!electrolyte(id);
/** Refuse a salt where a molecule is needed (a property page, a pair, a reaction). */
export function refuseElectrolyte(id, what) {
  if (!isElectrolyte(id)) return;
  const c = electrolyte(id);
  throw fail("NOT_AVAILABLE", `${c.name} (${c.formula}) falls apart into ions in water (${Object.keys(c.ions).join(", ")}): ${what}. Use it in a stream with water and the property method for salts in water (model "PITZER").`);
}

/**
 * The record of a component, in the format of components.json: the databank's, with the user's property records,
 * vapour pressure, melting data and Modified UNIFAC 2.0 groups put over it; or the user's own component.
 * @param {string} id
 * @param {object} [userData]  a checked overlay (checkUserData)
 */
export function componentRecord(id, userData = null) {
  const ud = overlay(userData);
  if (String(id).startsWith(USER_PREFIX)) {
    const c = ud?.components[id];
    if (!c) throw fail("BAD_INPUT", `Unknown component "${id}": it is not in this project's own data.`);
    return c;
  }
  const c = componentData.components[id] ?? electrolyte(id);
  const props = ud?.properties[id], groups = ud?.groups[id];
  if (!props && !groups) return c;
  const out = { ...c };
  if (props) {
    const { vapourPressure, fusion, solubility, ...rest } = props;
    out.properties = { ...(c.properties || {}), ...rest };
    if (vapourPressure) out.vapourPressure = vapourPressure;
    if (fusion) out.fusion = fusion;
    // the user's own solubility curves replace the databank's for the same solvent (proposal 0015, section 5)
    if (solubility) out.solubility = [...(c.solubility ?? []).filter(r => !solubility.some(u => u.solvent === r.solvent)), ...solubility];
  }
  if (groups) out.modUnifac = groups;
  out.userRecords = [...Object.keys(props || {}), ...(groups ? ["modUnifac"] : [])];
  return out;
}

/**
 * Why a component without an open vapour pressure (vapourPressure_missing, 2026-10-20) cannot be used where one is
 * needed, and how to give one: the sources searched and the user's own data (My data, proposal 0012).
 */
export function noVapourPressureMessage(c) {
  const m = c.vapourPressure_missing;
  return m
    ? `No open data for the vapour pressure of ${c.name} (searched: ${(m.searched || []).join(", ")}). Add your own vapour pressure for it in My data (Add a property, then Vapour pressure); until then calculations that need it (bubble and dew points, flashes, vapour-liquid diagrams) refuse it. Activity coefficients, liquid-liquid and solid-liquid equilibria work without it.`
    : `${c.name} has no vapour-pressure record.`;
}

const describe = (id, c) => ({
  id, name: c.name, formula: c.formula, cas: c.cas, aliases: c.aliases ?? [],
  // a liquid without an open vapour pressure is still a liquid for the activity models (vapourPressure_missing)
  activity: Boolean((c.vapourPressure && (c.uniquac || c.Tb_K > 298.15 || c.tier === "user")) || c.class === "nonvolatile" ||
    (c.vapourPressure_missing && !c.vapourPressure)),
  ...(c.vapourPressure_missing && !c.vapourPressure ? { noVapourPressure: true } : {}),
  uniquac: Boolean(c.uniquac), modUnifac: Boolean(c.modUnifac?.groups),
  // melting temperature and enthalpy of fusion (solid-liquid equilibrium)
  fusion: Boolean(c.fusion && c.fusion.available !== false),
  // measured solubility curves in named solvents (proposal 0015, section 5)
  solubility: (c.solubility ?? []).map(r => r.solvent),
  solidDensity: !!c.solidDensity,
  // enthalpy (and Gibbs energy) of formation at 298.15 K (reactions, proposal 0010)
  formation: Boolean(c.formation && c.formation.available !== false),
  ...(c.tier === "user" ? { user: true } : {}),
  // an inert solid (class "solid"): only flowsheets and flashes take it
  ...(c.class === "solid" ? { solid: true } : {}),
  // a salt, strong acid or base: only the method for salts in water takes it
  ...(c.class === "electrolyte" ? { electrolyte: true } : {}),
});

/**
 * All components in the databank, as { id, name, formula, cas, aliases, activity, uniquac }, and with
 * opts.userData the user's own components after them (`user: true`).
 * `activity` is true when the component can be used with activity-coefficient models: a liquid at
 * 25 degC (normal boiling point above 298.15 K) with a vapour-pressure record; light gases are
 * described by equations of state. `uniquac` is true when it also has UNIQUAC r and q: without them
 * NRTL and the ideal solution still work, UNIQUAC does not (src/thermo/system.js says so). Components
 * from ChemSep have r and q; those built from measured data alone have none until an open source
 * gives them (roadmap A3).
 * `aliases` are other names it is known by (lower case), for searching.
 * The salts, strong acids and bases (class "electrolyte") come with electrolytes: true only, after the databank's.
 * @param {{userData?: object, electrolytes?: boolean}} [opts]  userData: a checked overlay (checkUserData)
 */
export function listComponents(opts = {}) {
  const ud = overlay(opts?.userData);
  const ids = [...Object.keys(componentData.components), ...(opts?.electrolytes ? Object.keys(ELECTROLYTES) : []), ...Object.keys(ud?.components ?? {})];
  return ids.map(id => describe(id, componentRecord(id, ud)));
}

const norm = s => String(s).trim().toLowerCase().replace(/[\s_]+/g, " ");
const namesOf = (id, c) => [id, c.name, c.cas, c.formula, ...(c.aliases || [])].filter(v => v != null).map(norm);
let databankNames = null;   // name → { id, place } of the databank's components (fixed data, never the user's)

/**
 * Find a component by id, name, alias or CAS number (case-insensitive); with userData the user's own components are
 * searched first.
 * @param {string} key
 * @param {object} [userData]  a checked overlay (checkUserData)
 * @returns {string} component id
 */
export function findComponent(key, userData = null) {
  const ud = overlay(userData);
  const k = norm(key), dashed = k.replace(/ /g, "-");
  for (const [id, c] of Object.entries(ud?.components ?? {})) {
    const names = namesOf(id, c);
    if (names.includes(k) || names.includes(dashed)) return id;
  }
  // the databank's names, listed once: this is asked for every viscosity (decision 2026-12-30-10). The first component with the name wins
  if (!databankNames) {
    databankNames = new Map();
    Object.entries(componentData.components).forEach(([id, c], place) => { for (const n of namesOf(id, c)) if (!databankNames.has(n)) databankNames.set(n, { id, place }); });
  }
  const a = databankNames.get(k), b = databankNames.get(dashed);
  if (a || b) return (!b || a?.place <= b.place ? a : b).id;
  const salt = findSalt(key);   // a salt, strong acid or base (class "electrolyte")
  if (salt) return salt.id;
  const text = String(key).trim();
  if (isElectrolyte(text)) return text;
  if (/^[A-Z(]/.test(text) && /[A-Z(]/.test(text.slice(1)) && saltFromFormula(text)) return SALT_PREFIX + text;   // KNO3, KH2PO4
  if (isIon(key)) throw fail("NOT_AVAILABLE", `${key} is an ion. Ions are not components: they are worked out inside the liquid. Give the whole salt, acid or base, for example NaCl.`);
  const known = listComponents({ userData: ud }).map(c => c.name).join(", ");
  throw fail("BAD_INPUT", `Unknown component "${key}". Available: ${known}.`);
}
