/**
 * Would a water solution with salts and an alcohol split into two liquids? The tangent plane test of M. L. Michelsen, Fluid Phase Equilib. 9 (1982) 1, for ions: a trial liquid
 * W that has the same chemical potentials as the solution, but for a constant and an electrical potential that keeps the trial neutral. If its amounts add up to more than 1,
 * the solution is not stable. The second liquid itself is not calculated.
 */
import { alcoholOf } from "../thermo/electrolyte/alcohols.js";
import { M_WATER } from "../thermo/electrolyte/water.js";
import { species as speciesRecord } from "../thermo/electrolyte/ions.js";
import { isCheptaError } from "../util/errors.js";

/** Ionic strength, mol per kg of water and alcohol, above which a trial liquid is not looked at. */
const STRONGEST = 40;
/** @param {object} sys  aqueousSystem  @param {object} r  its answer  @returns {number} the sum of the amounts of the best trial liquid: 1 when the solution is stable */
export function splitsIn(sys, r) {
  const { model, species, charge: z } = sys, n = species.length, NW = 1 / M_WATER, keep = species.map((_, i) => i).filter(i => r.molality[i] > 1e-9);
  const sol = keep.filter(i => alcoholOf(species[i]));
  const total = NW + keep.reduce((s, i) => s + r.molality[i], 0), xw = NW / total;
  const strength = m => { let I = 0, kg = 1; for (const i of keep) { I += m[i] * z[i] * z[i] / 2; if (sol.includes(i)) kg += m[i] * speciesRecord(species[i]).MW / 1000; } return I / kg; };
  const goalW = r.lnWater, goal = species.map((_, i) => r.lnActivity[i]);   // ions: mol per kg of water, the same shift in both liquids
  const alcohol = sol.reduce((s, i) => s + r.molality[i], 0) / total;
  /** trial: mole fractions of water and of every species */
  const from = (a, salt) => {
    const x = new Float64Array(n), ions = keep.filter(i => !sol.includes(i)), sum = ions.reduce((s, i) => s + r.molality[i], 0), all = sol.reduce((s, i) => s + r.molality[i], 0);
    for (const i of ions) x[i] = salt * r.molality[i] / sum;
    for (const i of sol) x[i] = (1 - salt) * a * r.molality[i] / all;
    return { x, w: (1 - salt) * (1 - a) };
  };
  const salt = 1 - xw - alcohol, a0 = alcohol / (alcohol + xw);
  let most = 1;
  // liquids rich in the alcohol with little salt, and the other way round
  for (const [a, s] of [[Math.max(0.3, 1.5 * a0), 0.15 * salt], [0.8, 0.02 * salt], [0.3 * a0, Math.min(0.35, 2 * salt)], [0.03 * a0, Math.min(0.4, 4 * salt)]]) {
    let t = from(Math.min(a, 0.95), s);
    try {
      for (let it = 0; it < 60; it++) {
        const m = Array.from(t.x, v => v / t.w * NW);
        if (strength(m) > STRONGEST) break;   // the ion model has no meaning there
        const g = model.evaluate(r.T_K, m);
        const lw = goalW - (g.lnWater - Math.log(t.w)), ln = keep.map(i => goal[i] - g.lnGamma[i] - Math.log(m[i] / t.x[i]));   // ln W = ln of the potential less ln of the trial's coefficient
        // the electrical potential that makes the trial neutral
        let p = 0;
        for (let k = 0; k < 50; k++) { let q = 0, d = 0; keep.forEach((i, j) => { if (z[i]) { const v = Math.exp(ln[j] + z[i] * p); q += z[i] * v; d += z[i] * z[i] * v; } }); if (!(d > 0)) break; const step = Math.max(-2, Math.min(2, q / d)); p -= step; if (Math.abs(step) < 1e-12) break; }
        const W = keep.map((i, j) => Math.exp(ln[j] + z[i] * p)), w = Math.exp(lw), S = w + W.reduce((u, v) => u + v, 0), x = new Float64Array(n);
        keep.forEach((i, j) => { x[i] = W[j] / S; });
        let move = Math.abs(w / S - t.w), away = Math.abs(w / S / xw - 1);
        keep.forEach(i => { move = Math.max(move, Math.abs(x[i] - t.x[i])); });
        for (const i of sol) away = Math.max(away, Math.abs(x[i] * total / r.molality[i] - 1));
        t = { x, w: w / S };
        if (away < 1e-4) break;                       // it is the solution itself
        if (move < 1e-7) { if (S > 1 + 1e-6 && away > 1e-2) most = Math.max(most, S); break; }
      }
    } catch (err) { if (!isCheptaError(err)) throw err; }
  }
  return most;
}
