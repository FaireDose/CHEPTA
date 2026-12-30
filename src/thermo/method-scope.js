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
 *  - "ions in water": Pitzer's model (proposal 0035, step E4: not in the flash yet). It needs water, and besides the salts it
 *    takes the acids, bases and gases that the ion data know (src/data/ions.json). Any other substance is refused above
 *    `other_max`, a mole fraction. That limit is this project's choice, a placeholder: step E4 sets it with its tests.
 *
 * For step E4: a salt is a component with `electrolyte: true` at its place in the system's `electrolyte` list (as
 * `nonvolatile`, src/thermo/system.js); a new method gets a row in METHOD_SCOPE, and `built: true` once a system can use it.
 */
import { speciesOfComponent } from "./electrolyte/ions.js";

const molecules = label => Object.freeze({ label, kind: "molecules", built: true });
/** Each method: its name in words, what it describes, and whether a system can be built with it today. */
export const METHOD_SCOPE = Object.freeze({
  NRTL: molecules("NRTL"), UNIQUAC: molecules("UNIQUAC"), WILSON: molecules("Wilson"), "MOD-UNIFAC-2": molecules("Mod. UNIFAC 2.0"),
  ideal: molecules("the ideal solution"), PR: molecules("Peng–Robinson"), SRK: molecules("SRK"),
  PITZER: Object.freeze({ label: "Pitzer (salts in water)", kind: "ions in water", built: false, other_max: 0.01 }),
});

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
    return i === undefined ? null : say(i, `${sys.names[i]} is a salt: in water it falls apart into ions, and ${scope.label} knows whole molecules only`, "use the method for salts in water in this unit, or take the salt out before it");
  }
  const water = sys.ids.indexOf("water");
  if (!(amounts[water] > 0)) return say(here[0], `${scope.label} describes salts dissolved in water, and there is no water here`, "use NRTL, UNIQUAC, Peng–Robinson or SRK in this unit");
  if (!amountsKnown) return null;
  const other = here.filter(i => i !== water && !isSalt(i) && !speciesOfComponent(sys.ids[i]) && amounts[i] / total > scope.other_max).sort((a, b) => amounts[b] - amounts[a])[0];
  return other === undefined ? null : say(other, `${sys.names[other]} is ${+(100 * amounts[other] / total).toPrecision(3)} mol % of the stream, and ${scope.label} describes water with salts and at most ${100 * scope.other_max} mol % of another substance`, "use NRTL or UNIQUAC in this unit, or take that substance out before it");
}
