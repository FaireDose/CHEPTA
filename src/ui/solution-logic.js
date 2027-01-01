/**
 * The workspace "pH and ions" (proposal 0035, step E10), DOM-free: the settings kept in the state (`state.solution`, null until one is changed), what can be put into
 * the water, and the answer of the engine (src/equilibrium/solution-sheet.js) as tables for the screen and for Excel.
 *
 *   { items: [{ id: "sodium-hydroxide", amount: 1 }], basis: "molality" | "mass_percent", T_K, model: "PITZER" | "ENRTL" }
 */
import { solutionSheet } from "../equilibrium/solution-sheet.js";
import { dissolved } from "../equilibrium/speciation.js";
import { listComponents } from "../thermo/components.js";
import { species as speciesRecord, speciesOfComponent, listSpecies, saltsNamed } from "../thermo/electrolyte/ions.js";
import { ionText } from "./column-ions.js";

export const SOLUTION_DEFAULTS = Object.freeze({ items: [], basis: "molality", T_K: 298.15, model: "PITZER" });
export const SOLUTION_BASES = [["molality", "mol per kg of water"], ["mass_percent", "% by mass"]];
/** Which ion model fits, one line each: the same words wherever the two can be chosen. */
export const ION_MODEL_HELP = {
  PITZER: "The more accurate choice up to medium strength. Stronger acid or caustic, or methanol or ethanol in the water: electrolyte NRTL.",
  ENRTL: "For strong acid and caustic (to 38 % HCl, 70 % HNO3, 73 % H2SO4, 53 % NaOH and KOH) and for water with methanol or ethanol. Weaker salt solutions: Pitzer.",
};

/** The settings with a patch merged in, checked: a wrong value throws, naming it. */
export function normalizeSolution(patch, prev = SOLUTION_DEFAULTS) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new Error("solution must be an object.");
  const s = { ...SOLUTION_DEFAULTS, ...prev, ...patch };
  for (const k of Object.keys(s)) if (!(k in SOLUTION_DEFAULTS)) throw new Error(`solution: unknown key "${k}". Use ${Object.keys(SOLUTION_DEFAULTS).join(", ")}.`);
  if (!SOLUTION_BASES.some(([k]) => k === s.basis)) throw new Error(`solution.basis must be "molality" or "mass_percent" (got ${JSON.stringify(s.basis)}).`);
  if (!Object.hasOwn(ION_MODEL_HELP, s.model)) throw new Error(`solution.model must be "PITZER" or "ENRTL" (got ${JSON.stringify(s.model)}).`);
  if (!(Number.isFinite(s.T_K) && s.T_K > 0)) throw new Error(`solution.T_K must be a temperature in K (got ${JSON.stringify(s.T_K)}).`);
  if (!Array.isArray(s.items)) throw new Error("solution.items must be a list.");
  s.items = s.items.map(q => {
    dissolved(q?.id);   // throws for a name that is not known in water
    if (q.amount != null && !(Number.isFinite(q.amount) && q.amount >= 0)) throw new Error(`solution.items: the amount of ${q.id} must be zero or more (got ${JSON.stringify(q.amount)}).`);
    return { id: q.id, amount: q.amount ?? null };
  });
  if (new Set(s.items.map(q => q.id)).size !== s.items.length) throw new Error("solution.items: a substance is listed twice.");
  return s;
}

/** A substance's name on the screen. */
export const solutionName = id => { const s = String(id).startsWith("salt:") ? saltsNamed(id.slice(5), 1)[0] : null; return s ? `${s.name} (${s.formula})` : listComponents({ electrolytes: true }).find(c => c.id === id)?.name ?? capital(speciesRecord(id).name); };
const capital = s => s[0].toUpperCase() + s.slice(1);
/** What can be put into the water: salts, acids and bases, the components with ion data, and the acids that are in the ion data only. */
export function solutionChoices() {
  const list = listComponents({ electrolytes: true }).filter(c => c.electrolyte || speciesOfComponent(c.id));
  const only = listSpecies().filter(s => !s.charge && !speciesRecord(s.id).component).map(s => ({ id: s.id, name: capital(s.name), formula: s.formula, cas: null, aliases: [] }));
  return [...list, ...only];
}
/** A salt that is not in the lists, typed as a formula or a name ("KNO3", "sodium acetate"): entries for the component picker. */
export const typedSalts = query => saltsNamed(query).map(s => ({ id: s.id, name: s.name, formula: s.formula, cas: null, aliases: [] }));

/** The engine's answer for the settings, or null while nothing has an amount. */
export function calculateSolution(s, userData = null) {
  const items = s.items.filter(q => q.amount > 0);
  if (!items.length) return null;
  return solutionSheet({ T_K: s.T_K, model: s.model, userData, [s.basis]: Object.fromEntries(items.map(q => [q.id, q.amount])) });
}

const how = t => (t > 1 + 1e-6 ? "falls out" : t > 0.9 ? "nearly saturated" : "stays dissolved");
/** The answer as tables: { name, title, columns: [{ label, unit }], rows }. */
export function solutionTables(r) {
  const here = r.species.filter(s => s.molality > 0).sort((a, b) => b.molality - a.molality);
  return [
    { name: "Ions and molecules", title: "Ions and molecules in the water", columns: [{ label: "Ion or molecule" }, { label: "Name" }, { label: "Amount", unit: "mol/kg water" }, { label: "Activity" }],
      rows: here.map(s => [ionText(speciesRecord(s.id).charge ? s.id : speciesRecord(s.id).formula ?? s.id), s.name, s.molality, s.activity]) },
    ...(r.saturation.length ? [{ name: "Crystals", title: "Crystals: how near to falling out", columns: [{ label: "Crystal" }, { label: "Name" }, { label: "Saturation", unit: "1 = saturated" }, { label: "So it" }],
      rows: r.saturation.map(c => [c.crystal, c.name, c.times, how(c.times)]) }] : []),
  ];
}
