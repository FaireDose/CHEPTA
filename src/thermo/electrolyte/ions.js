/**
 * Ions and other species dissolved in water, their dissociation, and the salts, acids and bases that give them
 * (proposal 0035, step E1; src/data/ions.json, where each number has its source).
 *
 * Standard states: a dissolved species at 1 mol/kg water, ideal (infinite dilution); water as the pure liquid.
 * K(T) of a reaction, from pK, dH and dCp at T0 = 298.15 K with dCp constant (the integrated van 't Hoff equation;
 * Goldberg, Kishore and Lennen 2002, section 2):
 *   ln K = ln K0 - dH/R (1/T - 1/T0) + dCp/R (T0/T - 1 + ln(T/T0))
 * or from an equation log10 K = A + B T + C/T + D log10 T + E/T^2 + F T^2.
 */
import ionData from "../../data/ions.json" with { type: "json" };
import { fail } from "../../util/errors.js";
import { noteExtrapolation } from "../../util/ranges.js";
import { parseFormula, parseSpecies } from "../formula.js";

const R = 8.314462618, T0 = 298.15, LN10 = Math.LN10;
const norm = s => String(s).trim().toLowerCase().replace(/[\s_-]+/g, " ");

/** An alcohol as a solvent beside water (alcohols.js), as the ion equilibrium carries it: a neutral species in no reaction. */
const SOLVENTS = Object.fromEntries([["methanol", "CH4O", 32.04186], ["ethanol", "C2H6O", 46.06844]].map(([id, formula, MW]) => [`solvent ${id}`, { name: id, formula, charge: 0, MW, formation: null, component: id }]));
/** Is this the id of a dissolved species (an ion or a neutral one)? */
export const isSpecies = id => Object.hasOwn(ionData.species, id) || Object.hasOwn(SOLVENTS, id);
/** Is this the id of an ion? */
export const isIon = id => Object.hasOwn(ionData.species, id) && ionData.species[id].charge !== 0;

/** The record of a dissolved species, or of water ("H2O"). */
export function species(id) {
  if (id === "H2O") return ionData.water;
  if (Object.hasOwn(SOLVENTS, id)) return SOLVENTS[id];
  if (!isSpecies(id)) throw fail("BAD_INPUT", `Unknown ion or dissolved species "${id}". Available: ${Object.keys(ionData.species).join(", ")}.`);
  return ionData.species[id];
}

export const listSpecies = () => Object.entries(ionData.species).map(([id, s]) => ({ id, name: s.name, formula: s.formula, charge: s.charge }));

/**
 * A salt, acid or base by id, name, formula, CAS number or alias: { id, name, formula, cas, MW, ions, formation }, or null.
 * These are the apparent components of proposal 0035; no flash can use them before step E4.
 */
export function findSalt(name) {
  const k = norm(name);
  for (const [id, s] of Object.entries(ionData.salts)) {
    if ([id, s.name, s.formula, s.cas, ...s.aliases].map(norm).includes(k)) return { id, ...s };
  }
  return null;
}
export const listSalts = () => Object.entries(ionData.salts).map(([id, s]) => ({ id, ...s }));

/**
 * The ions of salts, acids and bases taken as fully dissociated: {"sodium-chloride": 1} gives { "Na+": 1, "Cl-": 1 } (mol/kg).
 * Always electrically neutral.
 */
export function ionsOf(salts) {
  const out = {};
  for (const [name, m] of Object.entries(salts)) {
    const s = findSalt(name);
    if (!s) throw fail("BAD_INPUT", `"${name}" is not a salt, acid or base CHEPTA has as ions. Available: ${Object.values(ionData.salts).map(x => x.name).join(", ")}.`);
    if (!(m >= 0 && Number.isFinite(m))) throw fail("BAD_INPUT", `${s.name}: the molality must be zero or more, found ${m}.`);
    for (const [ion, nu] of Object.entries(s.ions)) out[ion] = (out[ion] ?? 0) + nu * m;
  }
  return out;
}

const sameAtoms = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([el, k]) => b[el] === k);
let ATOMS = null;
/**
 * A salt written as a formula ("KH2PO4", "NH4Cl"), read as one positive and one negative ion of ions.json: { ion: number }, or
 * null when it is none. Refused when two ions of the list have the same atoms and charge, or it can be read in two ways.
 */
export function saltFromFormula(formula) {
  let atoms;
  try { atoms = parseFormula(formula); } catch { return null; }
  if (!atoms) return null;
  ATOMS ??= Object.fromEntries(Object.keys(ionData.species).map(id => [id, parseSpecies(id).atoms]));
  const found = [], ids = Object.keys(ionData.species), z = id => ionData.species[id].charge;
  for (const c of ids.filter(id => z(id) > 0)) for (const a of ids.filter(id => z(id) < 0)) {
    const lcm = [1, 2, 3, 4, 6].find(k => k % z(c) === 0 && k % z(a) === 0), nc = lcm / z(c), na = -lcm / z(a), sum = {};
    for (const [id, k] of [[c, nc], [a, na]]) for (const [el, n] of Object.entries(ATOMS[id])) sum[el] = (sum[el] ?? 0) + n * k;
    if (sameAtoms(sum, atoms)) found.push({ [c]: nc, [a]: na });
  }
  if (found.length > 1) {
    throw fail("BAD_INPUT", `"${formula}" can be read as ${found.map(f => Object.entries(f).map(([i, k]) => `${k > 1 ? `${k} ` : ""}${i}`).join(" + ")).join(", or as ")}. Give the ions themselves.`);
  }
  return found[0] ?? null;
}

let MADE = null;
const ionName = s => s.toLowerCase().replace(/ ions?$/, "");
/**
 * Salts that are not in the list of ions.json but can be written with two of its ions, by formula ("KNO3") or by name ("potassium nitrate", "sodium acetate"):
 * [{ id: "salt:KNO3", name, formula, ions }], best first. A formula that could mean two salts is left out.
 * @param {string} query  at least two characters
 */
export function saltsNamed(query, most = 8) {
  const q = norm(query);
  if (q.length < 2) return [];
  if (!MADE) {
    MADE = [];
    const ions = Object.entries(ionData.species).filter(([, s]) => s.charge), body = id => id.replace(/[+-]\d*$/, ""), group = (id, k) => (k > 1 ? `${/^[A-Z][a-z]?$/.test(body(id)) ? body(id) : `(${body(id)})`}${k}` : body(id));
    const known = new Set(Object.values(ionData.salts).map(s => Object.entries(s.ions).map(e => e.join()).sort().join("|")));
    for (const [c, cs] of ions.filter(([id, s]) => s.charge > 0 && id !== "H+")) for (const [a, as] of ions.filter(([, s]) => s.charge < 0)) {
      const lcm = [1, 2, 3, 6].find(k => k % cs.charge === 0 && k % as.charge === 0), nc = lcm / cs.charge, na = -lcm / as.charge, made = { [c]: nc, [a]: na };
      if (known.has(Object.entries(made).map(e => e.join()).sort().join("|"))) continue;
      const formula = /COO$|COO\)$/.test(body(a)) ? `${group(a, na)}${group(c, nc)}` : `${group(c, nc)}${group(a, na)}`;
      let back = null;
      try { back = saltFromFormula(formula); } catch { /* two salts share this formula */ }
      if (back && back[c] === nc && back[a] === na) { const name = `${ionName(cs.name)} ${ionName(as.name)}`; MADE.push({ id: `salt:${formula}`, name: name[0].toUpperCase() + name.slice(1), formula, ions: made }); }
    }
  }
  let asFormula = null;
  try { asFormula = /[A-Z]/.test(query) ? saltFromFormula(String(query).trim()) : null; } catch { /* two readings */ }
  const same = s => asFormula && Object.entries(asFormula).every(([k, v]) => s.ions[k] === v) && Object.keys(s.ions).every(k => asFormula[k]);
  const score = s => (same(s) || norm(s.name) === q || s.formula.toLowerCase() === q ? 0 : q.length > 3 && norm(s.name).startsWith(q) ? 1 : q.length > 3 && norm(s.name).includes(q) ? 2 : 9);
  return MADE.map(s => [score(s), s]).filter(([k]) => k < 9).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).slice(0, most).map(([, s]) => s);
}

/** The dissolved species of a component of components.json (the "component" of ions.json), or null. */
export const speciesOfComponent = id => Object.keys(ionData.species).find(s => ionData.species[s].component === id) ?? null;
/** The dissolved species with this name ("phosphoric acid", "acetate ion"), or null. */
export const speciesByName = name => Object.keys(ionData.species).find(s => norm(ionData.species[s].name) === norm(name)) ?? null;

export const listDissociations = () => ionData.reactions.map(r => r.id);
/** The dissociation reactions as data: { id, stoichiometry, tier, source }. */
export const dissociationReactions = () => ionData.reactions;

/**
 * The equilibrium constant of a dissociation reaction and its heat.
 * @param {string} id  an id of ions.json "reactions" ("water", "ammonia", "carbonate-1", "sulfate-2", ...)
 * @param {number} T  K
 * @param {{model?: string}} [opts]  model (of the ions, "PITZER" or "ENRTL"): the equation the numbers of the ion pairs were made with, where there is one
 * @returns {{id, stoichiometry, T_K, lnK, log10K, dH_J_mol, dlnK_dT}}
 */
export function dissociation(id, T, opts = {}) {
  const r = ionData.reactions.find(x => x.id === id);
  if (!r) throw fail("BAD_INPUT", `Unknown dissociation "${id}". Available: ${listDissociations().join(", ")}.`);
  if (!(Number.isFinite(T) && T > 0)) throw fail("BAD_INPUT", `${id}: the temperature must be a positive number in K, found ${T}.`);
  if (T < r.T_K[0] - 1e-9 || T > r.T_K[1] + 1e-9) {
    noteExtrapolation({ component: null, property: `Dissociation constant "${id}"`, lo: r.T_K[0], hi: r.T_K[1], value: T, how: "its own equation" });
  }
  const eq = r.log10K ?? (opts.model ? r.with_pitzer?.log10K : null);
  let lnK, slope;
  if (eq) {
    const [a, b = 0, c = 0, d = 0, e = 0, f = 0] = eq;
    lnK = LN10 * (a + b * T + c / T + d * Math.log10(T) + e / T ** 2 + f * T * T);
    slope = LN10 * (b - c / T ** 2 - 2 * e / T ** 3 + 2 * f * T) + d / T;
  } else {
    const dH = r.dH_J_mol + r.dCp_J_molK * (T - T0);
    lnK = -r.pK * LN10 - r.dH_J_mol / R * (1 / T - 1 / T0) + r.dCp_J_molK / R * (T0 / T - 1 + Math.log(T / T0));
    slope = dH / (R * T * T);
  }
  return { id, stoichiometry: r.stoichiometry, T_K: T, lnK, log10K: lnK / LN10, dlnK_dT: slope, dH_J_mol: slope * R * T * T };
}

// ---- heat content of dissolved ions (step E5). Cp = c + b (1/(T - TH)^2 - 1/(T0 - TH)^2) + d (1/(TD - T) - 1/(TD - T0)); its two integrals exactly
const TH = 228, TD = 600;
const overT = [T => Math.log(T), T => Math.log(T / (T - TH)) / TH ** 2 - 1 / (TH * (T - TH)), T => Math.log(T / (TD - T)) / TD];
const plain = [T => T, T => -1 / (T - TH), T => -Math.log(TD - T)];
const at0 = [overT, plain].map(f => f.map(g => g(T0)));
/** Integral of Cp dT (J/mol) and of Cp/T dT (J/(mol K)) from 298.15 K to T. */
export function capacityIntegrals([c, b, d], T) {
  const c0 = c - b / (T0 - TH) ** 2 - d / (TD - T0), part = (f, k) => c0 * (f[0](T) - at0[k][0]) + b * (f[1](T) - at0[k][1]) + d * (f[2](T) - at0[k][2]);
  return { h: part(plain, 1), s: part(overT, 0) };
}
/** The heat record of an ion that no reaction gives: { h0_J_mol, g0_J_mol, Cp }, or null. */
export const ionHeat = id => (Object.hasOwn(ionData.heat.ions, id) ? ionData.heat.ions[id] : null);

/**
 * dG, dH and K at 298.15 K of a reaction between dissolved species and water, from the formation data.
 * @param {Object<string, number>} stoichiometry  { "HSO4-": -1, "H+": 1, "SO4-2": 1 }
 * @returns {{dG_J_mol, dH_J_mol, log10K}}
 */
export function formationReaction(stoichiometry) {
  let G = 0, H = 0, q = 0;
  for (const [id, nu] of Object.entries(stoichiometry)) {
    const s = species(id);
    if (!s.formation) throw fail("MISSING_DATA", `${s.name} (${id}) has no formation data in CHEPTA. Its dissociation constant is in "reactions" of src/data/ions.json.`);
    G += nu * s.formation.Gf_J_mol; H += nu * s.formation.Hf_J_mol; q += nu * s.charge;
  }
  if (Math.abs(q) > 1e-9) throw fail("BAD_INPUT", `The reaction is not balanced in charge: ${q > 0 ? "+" : ""}${q}.`);
  return { dG_J_mol: G, dH_J_mol: H, log10K: -G / (R * T0 * LN10) };
}
