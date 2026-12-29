/**
 * Thermal conductivity of a liquid mixture (layer 1; proposal 0031, step B1): Li's rule (1976),
 *
 *   k_mix = sum_i sum_j phi_i phi_j k_ij,   k_ij = 2 / (1/k_i + 1/k_j),   phi_i the volume fractions of the pure liquids.
 *
 * Read in F. Ramos-Pallares, The Viscosity and Thermal Conductivity of Heavy Oils and Solvents, PhD thesis, University of
 * Calgary (2017), eqs. (2.76)-(2.77), p. 50 (free to read on the university's site); Li's own article is not open. The thesis
 * gives it for hydrocarbons, "approximately 5%". That it also holds for mixtures with water was found here, against
 * 907 measured values (validation/data/transport/liquid_conductivity.json, validation/python/liquid_conductivity.py;
 * docs/decisions/2026-12-29-10-tube-side.md), with CHEPTA's own records of the pure liquids. Four other rules were compared
 * on the same values: the power law of the same thesis (eq. 2.75) misses water by 19 % on average.
 * The worst values, 30 %, are of water with much benzoic acid at 100 to 180 °C; without them the worst is 10 %.
 * It uses nothing fitted, takes any number of components, and never gives a value outside those of the pure liquids.
 */
import { fail } from "../util/errors.js";

/** What the measured mixtures showed (checked in test/tube-side.test.js): mean and largest deviation in %, for 95 of 100 values the third number. */
export const LIQUID_CONDUCTIVITY_ERROR = Object.freeze({
  water: Object.freeze({ mean: 3.4, p95: 7.3, max: 30 }),
  other: Object.freeze({ mean: 1.9, p95: 4.3, max: 6 }),
});
export const LI_SOURCE = "Li (1976), as written in Ramos-Pallares, PhD thesis, University of Calgary (2017), eqs. (2.76)-(2.77)";

/** phi: volumes or volume fractions of the pure liquids (any common scale); k: their conductivities, W/(m K). */
export function liLiquidConductivity(phi, k) {
  const V = phi.reduce((a, v) => a + v, 0);
  if (!(V > 0) || phi.some((v, i) => v < 0 || (v > 0 && !(k[i] > 0)))) throw fail("BAD_INPUT", "Liquid conductivity: the volumes and the conductivities must be positive.");
  let s = 0;
  phi.forEach((a, i) => phi.forEach((b, j) => { if (a > 0 && b > 0) s += a * b * 2 / (1 / k[i] + 1 / k[j]); }));
  return s / (V * V);
}
