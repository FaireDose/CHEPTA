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

const R = 8.314462618, T0 = 298.15, LN10 = Math.LN10;
const norm = s => String(s).trim().toLowerCase().replace(/[\s_-]+/g, " ");

/** Is this the id of a dissolved species (an ion or a neutral one)? */
export const isSpecies = id => Object.hasOwn(ionData.species, id);
/** Is this the id of an ion? */
export const isIon = id => isSpecies(id) && ionData.species[id].charge !== 0;

/** The record of a dissolved species, or of water ("H2O"). */
export function species(id) {
  if (id === "H2O") return ionData.water;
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

export const listDissociations = () => ionData.reactions.map(r => r.id);

/**
 * The equilibrium constant of a dissociation reaction and its heat.
 * @param {string} id  an id of ions.json "reactions" ("water", "ammonia", "carbonate-1", "sulfate-2", ...)
 * @param {number} T  K
 * @param {{model?: string}} [opts]  model "PITZER": the equation the Pitzer numbers were made with, where there is one
 * @returns {{id, stoichiometry, T_K, lnK, log10K, dH_J_mol, dlnK_dT}}
 */
export function dissociation(id, T, opts = {}) {
  const r = ionData.reactions.find(x => x.id === id);
  if (!r) throw fail("BAD_INPUT", `Unknown dissociation "${id}". Available: ${listDissociations().join(", ")}.`);
  if (!(Number.isFinite(T) && T > 0)) throw fail("BAD_INPUT", `${id}: the temperature must be a positive number in K, found ${T}.`);
  if (T < r.T_K[0] - 1e-9 || T > r.T_K[1] + 1e-9) {
    noteExtrapolation({ component: null, property: `Dissociation constant "${id}"`, lo: r.T_K[0], hi: r.T_K[1], value: T, how: "its own equation" });
  }
  const eq = r.log10K ?? (opts.model === "PITZER" ? r.with_pitzer?.log10K : null);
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
