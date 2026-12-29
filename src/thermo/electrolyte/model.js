/**
 * One interface for every model of ions in water (proposal 0035: Pitzer now, electrolyte NRTL at step E11), so that the ion
 * equilibrium solver (E3), the flash (E4) and the enthalpy (E5) never ask which model it is. docs/models/electrolytes.md.
 *
 *   const model = ionModel("PITZER", ["Na+", "Cl-", "H+", "OH-"]);
 *   model.species, model.charge             the order of every list below; water is not in it
 *   model.evaluate(T_K, m, { derivatives }) m in mol/kg water ->
 *     lnGamma[i]           activity coefficient on the molality scale, 1 at infinite dilution in pure water
 *     lnWater              ln of the activity of water (pure liquid water = 1)
 *     osmotic, ionicStrength
 *     dlnGamma_dm[i][j], dlnWater_dm[j], dlnGamma_dT[i], dlnWater_dT       with derivatives: true
 *   model.check(T_K, m)                     refuses (throws) or returns the warnings; for a solver's answer
 */
import { pitzerModel } from "./pitzer.js";
import { ionsOf, isSpecies, species } from "./ions.js";
import { M_WATER } from "./water.js";
import { fail } from "../../util/errors.js";

const MODELS = { PITZER: pitzerModel };

export function ionModel(name, ids) {
  if (name === "ENRTL") throw fail("NOT_AVAILABLE", "The electrolyte NRTL model is not in CHEPTA yet (proposal 0035, step E11). Use \"PITZER\" for salts, acids and bases in water.");
  if (!Object.hasOwn(MODELS, name)) throw fail("BAD_INPUT", `Unknown ion model "${name}". Available: ${Object.keys(MODELS).join(", ")}.`);
  if (!Array.isArray(ids) || !ids.length) throw fail("BAD_INPUT", "An ion model needs a list of dissolved species, for example [\"Na+\", \"Cl-\"].");
  if (ids.includes("H2O")) throw fail("BAD_INPUT", "Water is the solvent of an ion model; leave H2O out of the list of species.");
  ids.forEach(species);
  if (new Set(ids).size !== ids.length) throw fail("BAD_INPUT", "A dissolved species is listed twice.");
  return MODELS[name](ids);
}

/**
 * A water solution of given ions or fully dissociated salts: activity of every ion and of water, mean activity coefficients.
 * Nothing reacts here: HSO4- does not dissociate and no pH is solved (step E3); name the ions that are really there.
 * @param {{T_K: number, molality: Object<string, number>, model?: string}} spec
 *        molality in mol/kg water, of ions ({ "Na+": 1, "Cl-": 1 }) or of salts ({ NaCl: 1 }), not both for one entry
 */
export function ionActivities({ T_K, molality, model: name = "PITZER" } = {}) {
  if (!molality || typeof molality !== "object") throw fail("BAD_INPUT", "Give the molalities, for example { T_K: 298.15, molality: { NaCl: 1 } }.");
  const m = {};
  for (const [k, v] of Object.entries(molality)) {
    if (isSpecies(k)) {
      if (!(v >= 0 && Number.isFinite(v))) throw fail("BAD_INPUT", `${k}: the molality must be zero or more, found ${v}.`);
      m[k] = (m[k] ?? 0) + v;
    } else for (const [ion, x] of Object.entries(ionsOf({ [k]: v }))) m[ion] = (m[ion] ?? 0) + x;
  }
  const ids = Object.keys(m).filter(k => m[k] > 0);
  const model = ionModel(name, ids), x = ids.map(k => m[k]);
  const warnings = model.check(T_K, x);
  if (["H+", "SO4-2"].every(k => m[k] > 0) && !(m["HSO4-"] > 0)) {
    warnings.push({ code: "not_solved", message: "H+ and SO4-2 form HSO4- in water. That equilibrium is not solved here (step E3 of proposal 0035); give the molality of HSO4- yourself." });
  }
  const r = model.evaluate(T_K, x);
  const lng = Object.fromEntries(ids.map((k, i) => [k, r.lnGamma[i]]));
  const mean = [];
  for (const c of ids) for (const a of ids) {
    const zc = species(c).charge, za = -species(a).charge;
    if (zc > 0 && za > 0) mean.push({ cation: c, anion: a, gamma: Math.exp((za * lng[c] + zc * lng[a]) / (za + zc)) });
  }
  return {
    model: name, T_K, molality: m, ionic_strength_mol_kg: r.ionicStrength, osmotic_coefficient: r.osmotic, water_activity: Math.exp(r.lnWater),
    activity_coefficient: Object.fromEntries(ids.map(k => [k, Math.exp(lng[k])])),
    activity: Object.fromEntries(ids.map(k => [k, m[k] * Math.exp(lng[k])])),
    mean_activity_coefficient: mean, convention: "molality scale; the activity of a single ion is a convention of the model, only neutral combinations of ions can be measured",
    warnings,
  };
}
export { M_WATER };
