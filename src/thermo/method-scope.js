/**
 * What a property method can describe: the one place where a method says so (layer 1; the maintainer, 2026-12-29: every
 * unit may have its own property method, src/units/own-method.js).
 *
 *   cannotDescribe("NRTL", { ids, names, electrolyte }, z)  → null, or { id, component, reason, remedy }
 *
 * It answers one question before anything is calculated: is there something in this stream that the method has no model
 * for at all? How well a method suits a mixture it can describe is another question (src/thermo/method-advice.js, notes
 * only), and a missing record (critical constants, a pair) is refused where the system is built, with its own message.
 *
 * Two kinds of method:
 *  - "molecules": the activity models and the equations of state. They know whole molecules and no ions, so a salt is refused;
 *  - "ions in water": Pitzer's model and electrolyte NRTL (proposal 0035). They need water, and besides the salts they take the acids, bases and gases that the
 *    ion data know (src/data/ions.json) and every gas with a Henry's law constant. Any other molecule is refused above `other_max`, a mole
 *    fraction, because the model does not know how the salt acts on it (docs/models/electrolytes.md, "Other substances", has the evidence).
 *    Electrolyte NRTL takes methanol and ethanol as solvents beside water; how far each salt may go with them stands in src/data/enrtl-alcohol.json (electrolyte/alcohols.js).
 *
 * A salt is a component with `electrolyte: true` at its place in the system's `electrolyte` list (as `nonvolatile`, src/thermo/system.js); a new
 * method gets a row in METHOD_SCOPE, and `built: true` once a system can use it. `not_yet`: the units that cannot use it, each with the reason.
 */
import { speciesOfComponent } from "./electrolyte/ions.js";
import { crystalsOfSalt } from "./electrolyte/crystals.js";
import { isSolvent } from "./electrolyte/alcohols.js";
import henryData from "../data/henry.json" with { type: "json" };

const GASES = new Set([...henryData.pairs.map(p => p.gas), "ammonia", "sulfur-dioxide"]);
const AMINES = new Set(["mea", "dea", "mdea"]);
const LATER = Object.freeze({ extraction: "two liquids with salts come later (proposal 0035)",
  membrane: "a membrane does not know how salts are held back",
  "gibbs-reactor": ["the fast reactions of the ions reach their equilibrium by themselves in every stream, and a Gibbs reactor would count them twice", "use a mixer, or an equilibrium reactor with the slower reactions written one by one"] });

const molecules = label => Object.freeze({ label, kind: "molecules", built: true });
/** Each method: its name in words, what it describes, and whether a system can be built with it today. */
export const METHOD_SCOPE = Object.freeze({
  NRTL: molecules("NRTL"), UNIQUAC: molecules("UNIQUAC"), WILSON: molecules("Wilson"), "MOD-UNIFAC-2": molecules("Mod. UNIFAC 2.0"),
  ideal: molecules("the ideal solution"), PR: molecules("Peng–Robinson"), SRK: molecules("SRK"),
  ENRTL: Object.freeze({ label: "Electrolyte NRTL (salts in water)", kind: "ions in water", built: true, other_max: 0.01, other_error: "its own pressure over the salt solution comes out too low", not_yet: LATER }),
  PITZER: Object.freeze({ label: "Pitzer (salts in water)", kind: "ions in water", built: true, other_max: 0.01, other_error: "its own pressure over the salt solution comes out too low, by up to half at 5 mol/kg NaCl (measured with methanol); the pressure of water stays within some 2 %", not_yet: LATER }),
});

/**
 * Why a unit cannot use a method yet, or null: { reason, remedy }. Answered before the solve (src/flowsheet/method-check.js) and by the unit.
 * @param {string} model
 * @param {string} type  the unit's type ("column", "cstr", ...)
 */
export function unitNotYet(model, type) {
  const scope = methodScope(model), why = scope?.not_yet?.[type];
  if (Array.isArray(why)) return { reason: `${scope.label} does not work in this unit: ${why[0]}`, remedy: why[1] };
  return why ? { reason: `${scope.label} does not work in this unit yet: ${why}`, remedy: "if no salt reaches this unit, give it a property method of its own, for example NRTL; otherwise leave it out for now" } : null;
}

/** Is this a method for ions in water ("PITZER", "ENRTL")? */
export const isIonMethod = model => methodScope(model)?.kind === "ions in water";
export const knowsIons = isIonMethod;

/** The row of a method (its name in any case), or null for a name that is not a method. */
export const methodScope = model => METHOD_SCOPE[Object.keys(METHOD_SCOPE).find(k => k.toLowerCase() === String(model ?? "").toLowerCase())] ?? null;

/**
 * The first thing in a stream that a method cannot describe, or null.
 * @param {string} model
 * @param {{ids:string[], names:string[], electrolyte?:boolean[]}} sys  the components (a system, or its lists)
 * @param {number[]} amounts  mole fractions or flows, in the same order; only their shares count
 * @param {{amountsKnown?:boolean}} [o]  false: only what is present is known, not how much, so a limit on an amount is not judged
 */
export function cannotDescribe(model, sys, amounts, { amountsKnown = true } = {}) {
  const scope = methodScope(model), total = amounts.reduce((a, v) => a + v, 0);
  if (!scope || !(total > 0)) return null;
  const isSalt = i => !!sys.electrolyte?.[i], here = amounts.map((v, i) => i).filter(i => amounts[i] > 0);
  const say = (i, reason, remedy) => ({ id: sys.ids[i], component: sys.names[i], reason, remedy });
  if (scope.kind === "molecules") {
    const i = here.find(isSalt);
    return i === undefined ? null : say(i, `${sys.names[i]} is a salt, a strong acid or a base: in water it falls apart into ions, and ${scope.label} knows whole molecules only`, "use the method for salts in water in this unit, or take the salt out before it");
  }
  const water = sys.ids.indexOf("water"), dry = !(amounts[water] > 0);
  if (dry && here.length === 1 && sys.ids[here[0]] === "sulfuric-acid") return null;   // 100 % acid is a liquid: its heat is known (src/thermo/electrolyte/strong.js)
  if (dry) {
    // dry hydrogen chloride is a gas (dry nitric acid would condense, so it stays refused)
    const gas = i => sys.ids[i] === "hydrogen-chloride" && here.every(k => k === i || !isSalt(k));
    const salt = here.find(i => isSalt(i) && !gas(i) && !crystalsOfSalt(sys.ids[i]).length), liquid = here.find(i => !isSalt(i) && !GASES.has(sys.ids[i]) && !(isSolvent(model, sys.ids[i]) && !here.some(isSalt)));   // methanol and ethanol without water and salt: src/equilibrium/ion-system.js
    if (salt !== undefined) return say(salt, `${sys.names[salt]} comes without water, and CHEPTA has no crystal for it`, "give it as a solution in water, for example 25 % by mass");
    return liquid === undefined || here.every(i => isSalt(i)) ? null : say(liquid, `${scope.label} describes salts dissolved in water, and there is no water here`, "use NRTL, UNIQUAC, Peng–Robinson or SRK in this unit");
  }
  const amine = here.find(i => AMINES.has(sys.ids[i])), acid = here.find(i => ["carbon-dioxide", "hydrogen-sulfide"].includes(sys.ids[i]));
  if (amine !== undefined && acid !== undefined) return say(amine, `${sys.names[amine]} with ${sys.names[acid]} makes substances that the ion data do not have yet (step E6)`, "take one of them out before this unit");
  if (!amountsKnown) return null;
  const other = here.filter(i => i !== water && !isSalt(i) && !GASES.has(sys.ids[i]) && !speciesOfComponent(sys.ids[i]) && !isSolvent(model, sys.ids[i]) && amounts[i] / total > scope.other_max).sort((a, b) => amounts[b] - amounts[a])[0];
  if (other !== undefined && isSolvent("ENRTL", sys.ids[other])) return say(other, `${sys.names[other]} is ${+(100 * amounts[other] / total).toPrecision(3)} mol % of the stream, and ${scope.label} describes water with salts and at most ${100 * scope.other_max} mol % of another substance`, "choose Electrolyte NRTL in this unit: it takes methanol and ethanol as solvents beside water; without salt, NRTL or UNIQUAC does too");
  return other === undefined ? null : say(other, `${sys.names[other]} is ${+(100 * amounts[other] / total).toPrecision(3)} mol % of the stream, and ${scope.label} describes water with salts and at most ${100 * scope.other_max} mol % of another substance`, "use NRTL or UNIQUAC in this unit, or take that substance out before it");
}
