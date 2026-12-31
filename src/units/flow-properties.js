/**
 * What a pipe and an exchanger's tubes share (layer 4): the friction factor, the lengths of fittings, and the density and viscosity of one phase; the
 * viscosity and conductivity of a gas mixture. The equations and their sources are described where they were first used: the header of ./pipe.js, and of
 * ./kinetic-reactors.js for Wilke's rule. A file of its own, without any unit, so that the units can use it in any order.
 */
import { fail } from "../util/errors.js";
import { pure, R } from "../thermo/pure.js";
import { liquidViscosityOf } from "../thermo/liquid-viscosity.js";
import { HOW } from "../thermo/electrolyte/solution.js";

/** DOE-HDBK-1012/3-92, module HT-03, Table 1 "Typical Values of Leq/D" (p. 34): key → [label, Leq/D]. */
export const FITTINGS = Object.freeze({
  "globe-valve": ["Globe valve, conventional", 400],
  "globe-valve-y": ["Globe valve, Y-pattern", 160],
  "gate-valve": ["Gate valve, fully open", 10],
  "gate-valve-75": ["Gate valve, 75 % open", 35],
  "gate-valve-50": ["Gate valve, 50 % open", 150],
  "gate-valve-25": ["Gate valve, 25 % open", 900],
  "tee-run": ["Standard tee, flow through run", 10],
  "tee-branch": ["Standard tee, flow through branch", 60],
  "elbow-90": ["90° standard elbow", 30],
  "elbow-45": ["45° standard elbow", 16],
  "return-bend": ["Return bend", 50],
});
export const FITTINGS_SOURCE = "U.S. DOE, DOE Fundamentals Handbook: Thermodynamics, Heat Transfer, and Fluid Flow, Vol. 3, DOE-HDBK-1012/3-92 (1992), module HT-03, Table 1, p. 34 (public domain)";

/** The flow regime limits of DOE-HDBK-1012/3-92, p. 19. */
export const RE_LAMINAR = 2000, RE_TURBULENT = 3500;

/** Colebrook's equation solved for the Darcy friction factor (Newton on x = 1/sqrt(f), from Haaland's value). */
export function colebrook(Re, relRough) {
  let x = -1.8 * Math.log10(6.9 / Re + (relRough / 3.7) ** 1.11);
  for (let i = 0; i < 50; i++) {
    const a = relRough / 3.7 + 2.51 * x / Re;
    const g = x + 2 * Math.log10(a);
    const dg = 1 + 2 / (a * Math.LN10) * 2.51 / Re;
    const dx = g / dg;
    x -= dx;
    if (Math.abs(dx) < 1e-14 * Math.abs(x)) break;
  }
  return 1 / (x * x);
}

/** Churchill's (1977) equation for the Darcy friction factor, as DWSIM writes it (see the header). */
export function churchill(Re, relRough) {
  const A = (2.457 * Math.log(1 / ((7 / Re) ** 0.9 + 0.27 * relRough))) ** 16;
  const B = (37530 / Re) ** 16;
  return 8 * ((8 / Re) ** 12 + 1 / (A + B) ** 1.5) ** (1 / 12);
}

/** The Darcy friction factor and the regime at Re for relative roughness eps/D (see the header). */
export function frictionFactor(Re, relRough) {
  if (!(Re > 0)) throw fail("BAD_INPUT", `Pipe: the Reynolds number must be positive (got ${Re}).`);
  if (Re < RE_LAMINAR) return { f: 64 / Re, regime: "laminar" };
  if (Re > RE_TURBULENT) return { f: colebrook(Re, relRough), regime: "turbulent" };
  return { f: churchill(Re, relRough), regime: "transition" };
}

/** The density (kg/m³) and viscosity (Pa s) of one fluid phase of composition x at T, P (see the header); viscosity: how a liquid's was found. */
export function phaseProps(sys, type, x, T, P_kPa, viscosity, who = "Pipe") {
  if (type === "vapour") {
    const Z = sys.phase("vapour", T, P_kPa, x).Z ?? 1;
    const M = x.reduce((a, xi, i) => a + xi * sys.MW[i], 0);
    return { rho: M / 1000 * P_kPa * 1000 / (Z * R * T), mu: viscosity ?? gasViscosity(sys, x, T, who), Z };
  }
  const salty = sys.solution?.(T, x);   // water with salts, acids or caustic: src/thermo/electrolyte/solution.js
  if (salty) return { rho: salty.rho, mu: viscosity ?? salty.mu, ...(viscosity == null ? { viscosity: saltyViscosity(salty) } : {}), k: salty.k, solution: salty.notes };
  let v = 0, mass = 0;
  x.forEach((xi, i) => {
    if (!(xi > 1e-12)) return;
    const c = pure(sys.ids[i], { userData: sys.userData });
    const get = (name, what) => { try { return c.property(name, T); } catch (e) { e.message = `${who}: the liquid's ${what} needs the ${what} of ${c.name}: ${e.message}`; throw e; } };
    v += xi * c.MW / 1000 / get("liquidDensity", "density");
    mass += xi * c.MW / 1000;
  });
  if (viscosity != null) return { rho: mass / v, mu: viscosity };
  const m = liquidViscosityOf(sys, x, T, who);
  return { rho: mass / v, mu: m.mu, viscosity: m };
}

/** The viscosity of a salt solution in the form of src/thermo/liquid-viscosity.js. */
export const saltyViscosity = p => ({ mu: p.mu, kind: "solution", how: HOW.viscosity, range: [0.8, 1.2], unsure: false, pairs: [] });
/** Warnings on a salt solution's properties: only of those that were used (keys of notes: "rho", "mu", "k"). */
export const solutionWarnings = (notes, used) => used.flatMap(u => notes?.[u] ?? []).map(message => ({ code: "SOLUTION_PROPERTIES", message }));

/** A gas mixture's viscosity (Pa s) at low pressure: Wilke's rule on the pure vapours' records. */
export function gasViscosity(sys, y, T, who = "Ergun") {
  const mu = sys.ids.map((id, i) => {
    if (!(y[i] > 0)) return 0;
    try { return pure(id, { userData: sys.userData }).property("vapourViscosity", T); } catch (e) {
      e.message = `${who}: the gas viscosity needs the vapour viscosity of ${id} (${e.message}); or give the mixture's viscosity_Pa_s.`; throw e;
    }
  });
  return wilke(y, mu, sys.MW);
}

/** Wilke's rule: the viscosity of a gas mixture from its components' (y mole fractions, mu Pa s, M g/mol). */
export const wilke = (y, mu, M) => wilkeMean(y, mu, mu, M);
/** Conductivity of a gas mixture: Wilke's weights on the pure gases' conductivities k (Mason and Saxena; Lienhard and Lienhard, 6th ed., eq. (11.119c)). */
export const mixtureConductivity = (y, k, mu, M) => wilkeMean(y, k, mu, M);
const wilkeMean = (y, q, mu, M) => y.reduce((s, yi, i) => (yi > 0 ? s + yi * q[i] / y.reduce((d, yj, j) =>
  (yj > 0 ? d + yj * (1 + Math.sqrt(mu[i] / mu[j]) * (M[j] / M[i]) ** 0.25) ** 2 / Math.sqrt(8 * (1 + M[i] / M[j])) : d), 0) : s), 0);
