/**
 * The enthalpy of a liquid with ions (proposal 0035, step E5): heats of dilution, neutralisation and dissociation, and the heat capacity.
 *
 * The heat content is not a model of its own. It is the temperature derivative of the Gibbs energy that the phase equilibrium uses:
 *   H = -R T^2 d(G/RT)/dT = sum over the components of n_j h_j,   h_j = h_j0(T) - R T^2 d ln a_j / dT   at constant amounts
 * with a_j the product of the activities of what component j gives (NaOH: a(Na+) a(OH-)), after the ions have found their equilibrium. The
 * solver gives d ln a_j / dT exactly (src/equilibrium/speciation.js); it holds the change of the activity model with temperature (heat of
 * dilution) and of the reactions' constants (heat of neutralisation and dissociation). h_j is also the partial molar enthalpy, so the derivatives of H by
 * the amounts are exact, and a component that evaporates takes R T^2 d ln p_j / dT with it.
 *
 * h_j0 is the sum over the species. Each species has one value, whatever salt brought it, so a mixture has one enthalpy however it is written:
 *   - an ion with a record in src/data/ions.json, "heat": its h0 and heat capacity;
 *   - a dissolved gas or organic acid: what the caller gives for the component (its ideal gas plus the heat of dissolving, or its pure liquid);
 *   - every other species from its reaction, h(products) - h(reactants) = R T^2 d ln K / dT;
 *   - a molecule without data (phosphoric acid): 0 at every temperature, and the answer says so.
 * The zeros: docs/models/electrolytes.md, "Heat". The Gibbs energies of the species follow the same way from ln K, so entropies are consistent.
 */
import { capacityIntegrals, dissociation, dissociationReactions, ionHeat, species } from "./ions.js";

const R = 8.314462618, T0 = 298.15;

/** Species whose own heat capacity is not known: shown in the answer. */
export const NO_HEAT = id => `The heat capacity of ${species(id).name} and its ions is not in the data (taken as that of the reaction alone), so heating and cooling this solution is an estimate`;

/** Pairs of ions whose heat of dilution was never compared with a measured one. */
export const HEAT_NOT_COMPARED = pairs => `The heat of dilution of ${pairs.join("; ")} was not compared with measured values, so the temperature after mixing and the duty of this solution are estimates (some kJ per mol of salt)`;

/**
 * Standard enthalpy and Gibbs energy of dissolved species.
 * @param {(component: string) => ({ h: (T: number) => number, g: (T: number) => number })} neutral  for a species that is a component of CHEPTA
 * @param {{ h: Function, g: Function }} water  pure liquid water
 * @returns {(id: string) => { h, g, unknown: string|null }}  J/mol; unknown: the molecule without data that it rests on
 */
export function speciesHeats(neutral, water) {
  const known = new Map([["H2O", { ...water, unknown: null }], ["H+", { h: () => 0, g: () => 0, unknown: null }]]), open = new Set();
  const direct = id => {
    const r = ionHeat(id);
    if (r) {
      const s0 = (r.h0_J_mol - r.g0_J_mol) / T0;
      return { h: T => r.h0_J_mol + capacityIntegrals(r.Cp, T).h, g: T => { const q = capacityIntegrals(r.Cp, T); return r.h0_J_mol + q.h - T * (s0 + q.s); }, unknown: null };
    }
    const c = species(id).component;
    return c ? { ...neutral(c), unknown: null } : null;
  };
  function find(id) {
    if (known.has(id)) return known.get(id);
    let v = direct(id);
    if (!v && !open.has(id)) {
      open.add(id);
      for (const r of dissociationReactions()) {
        const nu = r.stoichiometry[id];
        if (!nu) continue;
        const rest = Object.entries(r.stoichiometry).filter(([s]) => s !== id), of = rest.map(([s]) => find(s));
        if (of.some(x => !x)) continue;
        const sum = (f, T) => rest.reduce((a, [, k], i) => a + k * of[i][f](T), 0), K = T => dissociation(r.id, T, { model: "PITZER" });
        v = { h: T => (K(T).dH_J_mol - sum("h", T)) / nu, g: T => (-R * T * K(T).lnK - sum("g", T)) / nu, unknown: of.map(x => x.unknown).find(Boolean) ?? null };
        break;
      }
      open.delete(id);
    }
    if (v) known.set(id, v);
    return v;
  }
  return id => {
    const v = find(id);
    if (v) return v;
    // nothing to hold on to: the molecule from which its reactions start
    let top = id;
    for (let more = true; more;) {
      more = false;
      for (const r of dissociationReactions()) {
        const acid = Object.keys(r.stoichiometry).find(s => r.stoichiometry[s] < 0 && s !== "H2O");
        if (r.stoichiometry[top] > 0 && acid) { top = acid; more = true; break; }
      }
    }
    known.set(top, { h: () => 0, g: () => 0, unknown: top });
    return find(id);
  };
}
