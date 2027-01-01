/**
 * A person's own numbers for a pair of ions in water (My data; proposal 0035, step E10), put over the shipped ones for one system only.
 *
 *   "ion_pairs": { "Na+ with Cl-": { PITZER?: { beta0, beta1, beta2?, Cphi? }, ENRTL?: { tau_wca, tau_caw, N?, lnK? },
 *                                    valid?: { T_K: [from, to], I_mol_kg }, source, use? } }
 *
 * Each number is its value at 25 degC, or a list [value, change with temperature ...] in the form of src/data/pitzer.json (six terms) and src/data/enrtl.json (three).
 * N and lnK: the places for bound water on the positive ion and how firmly they hold (enrtl.js); left out: no bound water, as in published electrolyte NRTL numbers.
 * valid.I_mol_kg: the ionic strength up to which the numbers were compared with measured values; the limits of the ion models follow from it.
 */
import pitzerData from "../../data/pitzer.json" with { type: "json" };
import enrtlData from "../../data/enrtl.json" with { type: "json" };
import { isIon, species } from "./ions.js";

/** What can be typed per ion model: [key, needed, most terms]. */
export const ION_PAIR_PARAMS = {
  PITZER: [["beta0", true, 6], ["beta1", true, 6], ["beta2", false, 6], ["Cphi", false, 6]],
  ENRTL: [["tau_wca", true, 3], ["tau_caw", true, 3], ["N", false, 1], ["lnK", false, 3]],
};
const DATA = { PITZER: pitzerData, ENRTL: enrtlData }, T0 = 298.15;
const same = (p, c, a) => p.cation === c && p.anion === a;

/** "Cl- with Na+" as { cation, anion, key: "Na+ with Cl-" }; throws in words for anything that is not a pair of a positive and a negative ion. */
export function ionPairOf(text) {
  const ions = String(text).split(/\s+with\s+/).map(s => s.trim());
  if (ions.length !== 2) throw new Error(`"${text}" is not a pair of ions; write it as "Na+ with Cl-".`);
  for (const s of ions) if (!isIon(s)) throw new Error(`"${s}" is not an ion CHEPTA knows.`);
  const [cation, anion] = species(ions[0]).charge > 0 ? ions : ions.slice().reverse();
  if (!(species(cation).charge > 0 && species(anion).charge < 0)) throw new Error(`"${text}": a pair needs one positive and one negative ion.`);
  if (pitzerData.react.some(r => r.includes(cation) && r.includes(anion))) throw new Error(`${cation} and ${anion} react with each other in water, so there are no numbers for them as a pair: the dissociation constant describes them.`);
  return { cation, anion, key: `${cation} with ${anion}` };
}
/** The shipped numbers of a pair for an ion model, in the form above, with the record they come from; null where there are none. */
export function shippedIonPair(model, cation, anion) {
  const r = DATA[model].pairs.find(p => same(p, cation, anion));
  if (!r) return null;
  return { record: r, values: model === "PITZER" ? Object.fromEntries(ION_PAIR_PARAMS.PITZER.filter(([k]) => r[k]).map(([k]) => [k, r[k]]))
    : { tau_wca: r.tau_wca, tau_caw: r.tau_caw, ...(r.bound_water ? { N: [r.bound_water.N], lnK: r.bound_water.lnK } : {}) } };
}

/**
 * Check the entries; the result is a list of pairs in the form of the models' own data files.
 * @param {object} raw  the "ion_pairs" of user data
 * @param {{ bad: Function, sourceOf: Function, off: Function }} how  the error, the source check and the switch of user-data.js
 */
export function checkIonPairs(raw, { bad, sourceOf, off }) {
  const out = [], seen = new Set();
  for (const [name, p] of Object.entries(raw ?? {})) {
    const what = `ion_pairs["${name}"]`;
    let q;
    try { q = ionPairOf(name); } catch (e) { throw bad(`${what}: ${e.message}`); }
    if (seen.has(q.key)) throw bad(`ion_pairs: ${q.key} is given twice.`);
    seen.add(q.key);
    if (!p || typeof p !== "object" || Array.isArray(p)) throw bad(`${what} must be an object.`);
    for (const k of Object.keys(p)) if (!["PITZER", "ENRTL", "valid", "source", "use"].includes(k)) throw bad(`${what}: unknown key "${k}". Use PITZER, ENRTL, valid, source.`);
    const source = sourceOf(p.source, what), T_K = p.valid?.T_K ?? null, I = p.valid?.I_mol_kg ?? null, switched = off(p, what);
    if (p.valid != null && (typeof p.valid !== "object" || Object.keys(p.valid).some(k => !["T_K", "I_mol_kg"].includes(k)))) throw bad(`${what}.valid: use { T_K: [from, to], I_mol_kg }.`);
    if (T_K && !(Array.isArray(T_K) && T_K.length === 2 && T_K[0] > 0 && T_K[1] >= T_K[0])) throw bad(`${what}.valid.T_K must be [from, to] in K, from below to.`);
    if (I != null && !(Number.isFinite(I) && I > 0)) throw bad(`${what}.valid.I_mol_kg must be an ionic strength above zero, mol/kg.`);
    const models = Object.keys(ION_PAIR_PARAMS).filter(m => p[m] != null);
    if (!models.length) throw bad(`${what}: give numbers for PITZER or ENRTL.`);
    for (const model of models) {
      const list = ION_PAIR_PARAMS[model], v = {};
      for (const k of Object.keys(p[model])) if (!list.some(l => l[0] === k)) throw bad(`${what}.${model}: unknown number "${k}". Use ${list.map(l => l[0]).join(", ")}.`);
      for (const [k, needed, most] of list) {
        const given = p[model][k];
        if (given == null) { if (needed) throw bad(`${what}.${model} needs ${k}.`); continue; }
        v[k] = Array.isArray(given) ? given.slice() : [given];
        if (!v[k].length || v[k].length > most || !v[k].every(Number.isFinite)) throw bad(`${what}.${model}.${k} must be a number${most > 1 ? `, or a list of at most ${most} numbers` : ""}.`);
      }
      if (model === "ENRTL" && (v.N == null) !== (v.lnK == null)) throw bad(`${what}.ENRTL: bound water needs both N and lnK, or neither.`);
      if (v.N && !(v.N[0] > 0)) throw bad(`${what}.ENRTL.N must be above zero; leave N and lnK out for no bound water.`);
      const { N, lnK, ...numbers } = v;
      if (!switched) out.push({ model, key: q.key, source, pair: { cation: q.cation, anion: q.anion, ...numbers, ...(N ? { bound_water: { N: N[0], lnK } } : {}), tier: "user", T_K: T_K ?? [T0, T0], ...(I != null ? { I_max: I } : {}), source_ids: [] } });
    }
  }
  return out;
}

const made = new WeakMap();
/** The numbers of an ion model with the person's pairs in place of the shipped ones, in the form of its data file; undefined where there are none (the shipped file is used). */
export function ionParameters(model, ud) {
  const mine = ud?.ionPairs?.filter(p => p.model === model) ?? [];
  if (!mine.length) return undefined;
  if (!made.has(ud)) made.set(ud, {});
  return made.get(ud)[model] ??= { ...DATA[model], pairs: [...DATA[model].pairs.filter(p => !mine.some(q => same(p, q.pair.cation, q.pair.anion))), ...mine.map(q => q.pair)] };
}
