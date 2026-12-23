import { refuseWilsonInsideMeasuredSplit } from "../thermo/two-liquids.js";
import { brent, scanBracket, scanBracketInRange } from "../util/solve.js";
import { checkComposition, checkPressure, checkTemperature } from "../util/inputs.js";
import { fail, failRange } from "../util/errors.js";

const clean = x => {
  const v = x.map(u => Math.max(0, +u));
  const s = v.reduce((a, b) => a + b, 0);
  if (!(s > 0)) throw fail("BAD_INPUT", "Composition must have a positive sum.");
  return v.map(u => Math.max(u / s, 1e-12));
};

/**
 * Boiling point of pure component i at P (kPa), in K: P_sat(T) = P, scanned from 150 to 900 K (inside the range shared
 * by the Henry components' equations, proposal 0017). NaN for a nonvolatile or a Henry component, which has none.
 */
function pureBoilingPoint(sys, i, P) {
  if (sys.vapour && sys.vapour !== "ideal") {
    // With a cubic vapour, phi_sat is taken at the vapour pressure, so a pure component boils
    // exactly where P_sat(T) = P (gamma-phi-vapour.js); solving that directly avoids
    // evaluating the other components above their critical temperatures.
    const f = T => Math.log(sys.psat(T)[i] / P);
    const [a, b] = scanBracket(f, 150, 900, 30);
    return brent(f, a, b, { xtol: 1e-7 });
  }
  // it does not boil (proposal 0009, step 5); a Henry component (proposal 0017) has no boiling point of its own
  if (sys.nonvolatile?.[i] || sys.henry?.[i]) return NaN;
  const x = new Array(sys.n).fill(1e-12); x[i] = 1;
  const f = T => sys.equilibrium(x, T).P - P;
  // with Henry components the scan stays inside the range their equations share (proposal 0017)
  const [lo, hi] = sys.henryRange_K ?? [150, 900];
  const [a, b] = scanBracket(f, Math.max(150, lo), Math.min(900, hi), 30);
  return brent(f, a, b, { xtol: 1e-7 });
}

/** Boiling point of each pure component at P (kPa), in K. */
export function pureBoilingPoints(sys, P) {
  return sys.ids.map((_, i) => pureBoilingPoint(sys, i, P));
}

/** A liquid of nonvolatile components alone (proposal 0009, step 5) never boils: refused with the reason. */
function onlyNonvolatile(sys, x, what) {
  if (!sys.nonvolatile || x.some((xi, i) => xi > 1e-10 && !sys.nonvolatile[i])) return;
  const names = sys.names.filter((_, i) => x[i] > 1e-10);
  throw fail("BAD_INPUT", `${what}: nothing in this liquid evaporates (${names.join(", ")} ${names.length > 1 ? "are" : "is"} nonvolatile), so it has no bubble point.`);
}

const tbCache = new WeakMap();
const PRESENT = 1e-10;   // a mole fraction at or below it is a component listed at zero flow (clean() leaves 1e-12)

/**
 * The pure boiling points at P (kPa) of the components present in a phase of composition z (z_i > 1e-10), the range
 * that brackets its bubble or dew temperature. A component listed at zero flow is left out: the bubble and dew points
 * of a mixture do not depend on a component it does not hold, and a heavy component's vapour-pressure curve may have no
 * root at P (triethylene glycol above its critical pressure, 3320 kPa: CHEPTA-Lab R1, decision 2026-12-09-03). A
 * present component whose curve has no root at P is left out too (NaN): it has no boiling point at this pressure, and
 * the others bracket the mixture's; where no present component has one, refused with the reason.
 */
export function boilingRange(sys, z, P, what) {
  let m = tbCache.get(sys);
  if (!m) { m = new Map(); tbCache.set(sys, m); }
  if (!m.has(P)) m.set(P, new Array(sys.n));
  const cache = m.get(P), failures = [];
  const tb = [];
  for (let i = 0; i < sys.n; i++) {
    if (!(z[i] > PRESENT)) continue;
    if (cache[i] === undefined) {
      try { cache[i] = pureBoilingPoint(sys, i, P); } catch (e) {
        if (!(e && (e.code === "OUT_OF_RANGE" || e.code === "NO_CONVERGENCE"))) throw e;
        cache[i] = { error: e };
      }
    }
    if (typeof cache[i] === "number") { if (Number.isFinite(cache[i])) tb.push(cache[i]); } else failures.push({ i, error: cache[i].error });
  }
  if (!tb.length) {
    if (failures.length) {
      const why = failures.map(({ error }) => error.message.replace(/\.$/, "")).join("; ");
      throw failRange("OUT_OF_RANGE", `${what}: no component of this mixture has a boiling point at ${+P.toFixed(4)} kPa that CHEPTA can find from its vapour-pressure curve, so its ${/dew/.test(what) ? "dew" : "bubble"} temperature has no range to search: ${why}. A pressure above a component's critical pressure gives it no boiling point.`, { pressure_kPa: P });
    }
    // nothing present boils on its own (nonvolatile or Henry components): the caller refuses, as before
  }
  return tb;
}

/**
 * Bubble-point temperature at fixed pressure.
 * @param {object} sys  from createSystem
 * @param {number[]} x  liquid mole fractions (normalized automatically; checked: one per
 *                      component, none negative)
 * @param {number} P    kPa
 * @returns {{T:number, y:number[], gamma:number[], warnings:string[]}}  T in K; warnings: temperatures outside the data range of a temperature-dependent pair
 */
export function bubbleT(sys, x, P) {
  const r = bubbleTCore(sys, checkComposition(x, sys.n, "Liquid composition"), checkPressure(P));
  refuseWilsonInsideMeasuredSplit(sys, x, r.T);   // proposal 0019, section 4
  return r;
}

/**
 * bubbleT without the input checks, for solvers inside the engine whose iterates may
 * step a little outside the composition simplex (negative values are taken as zero).
 */
export function bubbleTCore(sys, x, P) {
  x = clean(x);
  onlyNonvolatile(sys, x, "bubble temperature");
  const f = T => sys.equilibrium(x, T).P - P;
  const tb = boilingRange(sys, x, P, `Bubble temperature at P = ${+P.toFixed(4)} kPa`);
  // a nonvolatile solute raises the boiling point, by much more than 20 K in a concentrated solution
  const lo = Math.min(...tb) - 80, hi = Math.min(Math.max(...tb) + (sys.nonvolatile?.some(Boolean) ? 300 : 20), 1000);
  const [a, b] = scanBracketInRange(f, lo, hi, 40);
  const T = brent(f, a, b, { xtol: 1e-7 });
  const e = sys.equilibrium(x, T);
  return { T, y: e.y, gamma: e.gamma, warnings: sys.warnings ? sys.warnings(T, P) : [] };
}

/**
 * Bubble-point pressure at fixed temperature.
 * @returns {{P:number, y:number[], gamma:number[], warnings:string[]}}  P in kPa
 */
export function bubbleP(sys, x, T) {
  refuseWilsonInsideMeasuredSplit(sys, checkComposition(x, sys.n, "Liquid composition"), checkTemperature(T));   // proposal 0019, section 4
  return bubblePCore(sys, checkComposition(x, sys.n, "Liquid composition"), checkTemperature(T));
}

/** bubbleP without the input checks (see bubbleTCore). */
export function bubblePCore(sys, x, T) {
  x = clean(x);
  onlyNonvolatile(sys, x, "bubble pressure");
  const e = sys.equilibrium(x, T);
  return { P: e.P, y: e.y, gamma: e.gamma, warnings: sys.warnings ? sys.warnings(T, e.P) : [] };
}
