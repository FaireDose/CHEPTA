/**
 * Water as the solvent of ions: the Debye-Hueckel slope A_phi and its temperature derivative (proposal 0035, step E2).
 *
 *   A_phi = (1/3) sqrt(2 pi N_A rho_w / 1000) * (e^2 / (eps k T))^(3/2)       e in esu, rho_w in kg/m3, (kg/mol)^0.5
 *
 * as in the USGS report WRI 88-4153 (Plummer, Parkhurst, Fleming, Dunkle 1988, eqns 4 and 5), with
 *   - the relative permittivity eps(T, P) of D. J. Bradley and K. S. Pitzer, J. Phys. Chem. 83 (1979) 1599, its nine
 *     constants read in the source code of PHREEQC 3.8.6 (U.S. Geological Survey, src/utilities.cpp, calc_dielectrics;
 *     User Rights Notice in src/data/LICENSES.md). The Pitzer numbers of src/data/pitzer.json were fitted with this slope;
 *   - the density of liquid water from IAPWS-IF97 (src/thermo/iapws).
 * Pressure: 101.325 kPa, or the vapour pressure of water where that is higher. The effect of pressure is left out.
 */
import { stateTP, saturationT, psat } from "../iapws/if97.js";
import { failRange } from "../../util/errors.js";

/** Molar mass of water, kg/mol, and moles of water in one kilogram. */
export const M_WATER = 0.018015268;   // IAPWS R11-24, section 3
export const T_MIN = 273.15, T_MAX = 473.15;

const E2_K = 1.671008e-3;             // e^2/k in cm K, for e2/(eps k T); PHREEQC, utilities.cpp
const N_A = 6.02214076e23;
const [U1, U2, U3, U4, U5, U6, U7, U8, U9] = [3.4279e2, -5.0866e-3, 9.469e-7, -2.0525, 3.1159e3, -1.8289e2, -8.0325e3, 4.2142e6, 2.1417];

/** Relative permittivity of liquid water at T (K) and P (kPa), Bradley and Pitzer 1979. */
export function permittivity(T, P_kPa) {
  const bar = P_kPa / 100;
  const b = U7 + U8 / T + U9 * T;
  return U1 * Math.exp(T * (U2 + T * U3)) + (U4 + U5 / (U6 + T)) * Math.log((b + bar) / (b + 1000));
}

function slope(T) {
  const ps = psat(T), hot = ps > 101.325;
  const P = hot ? ps : 101.325;
  const rho = hot ? saturationT(T).liquid.rho : stateTP(T, P).rho;
  const l = E2_K / (permittivity(T, P) * T);
  return Math.sqrt(2 * Math.PI * N_A * rho * 1e-6) * l ** 1.5 / 3;
}

const H = 0.05;   // K, step of the numerical derivative
let last = null;
/**
 * The Debye-Hueckel slope for the osmotic coefficient and its derivative.
 * @param {number} T  K, 273.15 to 473.15
 * @returns {{A: number, dA_dT: number}}  (kg/mol)^0.5 and per K
 */
export function debyeHueckel(T) {
  if (last?.T === T) return last;
  if (!(T >= T_MIN && T <= T_MAX)) {
    throw failRange("OUT_OF_RANGE", `Ions in water: ${Number.isFinite(T) ? T.toFixed(2) : T} K is outside the range of the ion model (${T_MIN}-${T_MAX} K).`);
  }
  // at 100 degC the pressure changes from 101.325 kPa to the vapour pressure: the slope is continuous there
  const lo = Math.max(T - H, T_MIN), hi = T + H;
  last = { T, A: slope(T), dA_dT: (slope(hi) - slope(lo)) / (hi - lo) };
  return last;
}
