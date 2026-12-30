/**
 * The enthalpy of a liquid with ions (proposal 0035): the ONE place step E5 completes.
 *
 * Step E4, the simplest basis that closes every balance:
 *   h_L = sum over the components of x_i h_i(T)
 *   - water: the pure liquid, the same numbers as every activity model (src/thermo/enthalpy.js);
 *   - a gas that dissolves (CO2, NH3, H2S, SO2, HCl, HNO3): its ideal gas plus its heat of dissolving in much water, from the slope of its
 *     gas constant (van 't Hoff), so that what evaporates takes the right heat with it at low strength;
 *   - another volatile substance: its pure liquid, as in the activity models;
 *   - a salt: 0 at every temperature. Its zero is the salt already dissolved, and it carries no heat capacity: a brine warms up like the water
 *     in it. Measured heat capacities agree within some per cent (test/electrolyte-flash.test.js).
 * Not in it: heats of solution, dilution, neutralisation and dissociation. NaOH mixed with HCl, or diluted, keeps its temperature here.
 *
 * h_i depends on the temperature only, so h_L is linear in the amounts and its derivatives are exact. E5 adds the excess part
 * (-R T^2 (sum m_i dln gamma_i/dT + dln a_w/dT / M_w)) and the heats of the reactions (extent_mol, lnK_dT of the solver) in `excess` below;
 * src/equilibrium/ion-flash.js already adds it to every liquid, and finds the temperature with a numerical slope.
 */
export const HEAT_NOTE = "Heats of solution, dilution and neutralisation are not calculated yet (proposal 0035, step E5): a salt counts as already dissolved and without a heat capacity of its own. Balances close; the duty and the temperature of a mixer that dilutes or neutralises strong acid or caustic are wrong by that heat";

/**
 * The part of the enthalpy that comes from ions, J per mol of liquid. Step E5 fills it in.
 * @param {number} T
 * @param {number[]} x       mole fractions of the components
 * @param {object} solution  the answer of the ion equilibrium solver for this liquid, or null without ions
 */
export function excess(T, x, solution) {   // eslint-disable-line no-unused-vars
  return 0;
}
