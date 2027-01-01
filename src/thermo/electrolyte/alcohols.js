/**
 * The alcohols that electrolyte NRTL knows as solvents beside water (proposal 0035, step E11, second part), and the one place that says how far each salt may go with them:
 * src/data/enrtl-alcohol.json, made by validation/python/enrtl_alcohol_fit.py from measured values.
 */
import data from "../../data/enrtl-alcohol.json" with { type: "json" };

export const ALCOHOLS = Object.freeze(Object.keys(data.solvents));
/** The dissolved species that stands for an alcohol: "solvent ethanol" for "ethanol". */
export const solventSpecies = id => `solvent ${id}`;
export const alcoholOf = species => (species.startsWith("solvent ") ? species.slice(8) : null);
/** Does this ion method know the component as a solvent? */
export const isSolvent = (model, id) => String(model).toUpperCase() === "ENRTL" && ALCOHOLS.includes(id);
export const LIMIT = Object.freeze({
  trace: 0.01,        // mole fraction of the alcohol without the salt: below this every salt and every acid is taken, as before alcohol was a solvent
  weak: 0.1,          // up to this share weak acids, bases and gases are taken as they are in water, as an estimate
});
/** Does the liquid l (moles of the components of an ionLiquid) hold more alcohol than a trace, or than `most`? Then there is no pH: its scale is that of water. */
export function tooMuchAlcohol(liq, l, most = LIMIT.trace) {
  let a = 0; for (let i = 0; i < liq.n; i++) if (liq.roles[i].kind === "solvent") a += l[i];
  return a > most * (a + l[liq.iw]);
}
export const NO_PH = "no pH: its scale is that of water, and here an alcohol is a second solvent";
const PAIRS = new Map(data.pairs.map(p => [`${p.alcohol}|${p.cation}|${p.anion}`, p]));
const numbers = p => ({ tau_sca: p.tau_sca, tau_cas: p.tau_cas, t1: p.t1, t2: p.t2, u: p.u ?? [0] });
/** The numbers of a pair of ions with an alcohol: { numbers, tier, x_max, I_max, T_K, like?, note?, known }; known false: the general estimate. */
export function alcoholPair(alcohol, cation, anion) {
  const p = PAIRS.get(`${alcohol}|${cation}|${anion}`);
  if (p) return { ...p, numbers: numbers(p), known: true };
  const d = data.default[alcohol], q = data.pairs.find(r => r.alcohol === alcohol && r.salt === d.like);
  return { alcohol, cation, anion, numbers: numbers(q), tier: "estimate", like: d.like, x_max: d.x_max, I_max: d.I_max, T_K: null, known: false };
}
export const alcoholPairs = () => data.pairs;
export { data as alcoholData };
/** The salts with measured values for an alcohol, in words. */
export const saltsWith = alcohol => data.pairs.filter(p => p.alcohol === alcohol).map(p => p.salt).join(", ");
