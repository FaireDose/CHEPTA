/**
 * Flash for every model (proposal 0001): vapour + liquid (step 4); two liquids and vapour + two liquids, with activity
 * models (step 5) and with equations of state (proposal 0030).
 *
 *   sys.flash({ z, T, P })     isothermal flash
 *   sys.flash({ z, P, H })     given enthalpy (J/mol of feed): adiabatic flash, valve
 *   sys.flash({ z, P, S })     given entropy (J/(mol K) of feed): isentropic compression or expansion (proposal 0013,
 *                              step 6); the same search as P-H, on the entropy of thermo/enthalpy.js
 *   sys.flash({ z, P, VF })    given vapour fraction (0 = bubble point, 1 = dew point)
 *   sys.flash({ z, T, VF })
 * One component with an equation of state (a pure substance): two phases exist only on its saturation curve, so the
 * P-VF, T-VF and P-H flashes use the equation of state's own saturation pressure (sys.psatEos, equal fugacities of
 * liquid and vapour) instead of the mixture bubble and dew points, and the enthalpy of each phase at it
 * (pureEosFlash). Above the critical point a pure substance has one phase.
 * Options: { feed: { T, P } } adds the heat duty, Q = H_out - H_feed (J per mol of feed),
 * with H_feed the enthalpy of the same feed flashed at its own T and P. A heater with a
 * given duty is the P-H flash with H = H_feed + Q.
 *
 * Method (standard; open descriptions in the `chemicals` library documentation,
 * chemicals.rachford_rice, and the `thermo` library, thermo.flash.FlashVL, both MIT):
 *  - Rachford-Rice: sum z_i (K_i - 1) / (1 + V (K_i - 1)) = 0, solved by Newton steps kept
 *    inside the bracket (1/(1 - K_max), 1/(1 - K_min)) with bisection as a fallback;
 *  - K-values by successive substitution.
 *    Activity models: K_i = gamma_i P_i^sat phi_i^sat Poynting_i / (phi_i^V(y) P)
 *    (sys.lnKValues; all corrections 1 for the ideal-gas vapour). With the acid chemical
 *    theory, K_i = y_i(x) / x_i * P_bub(x) / P instead, with P_bub(x) and y(x) the bubble
 *    pressure and vapour of liquid x (sys.equilibrium): at the fixed point sum K_i x_i = 1,
 *    hence P_bub(x) = P, so the liquid is at its bubble point at P and y is its vapour.
 *    Equations of state: K_i = phi_i^L(x) / phi_i^V(y), started from Wilson's K-values.
 *  - Which phases exist: activity models compare P with the bubble and dew pressures of the
 *    feed at T (a vapour from the negative flash is checked against liquid trial phases with
 *    the tangent-plane test, vapourTangentPlane: with two possible liquids the negative flash
 *    can land on the wrong liquid branch); equations of state use Michelsen's test on the feed
 *    (eos-stability.js). Every liquid returned is checked with the tangent-plane test against
 *    a second liquid (stability.js liquidTangentPlane for activity models, eos-stability.js
 *    for equations of state).
 *  - Two liquids (activity models; resolveSplit; with the acid chemical theory since decision 2026-11-12-02, below): the
 *    liquid-liquid split by successive substitution on K_i = gamma_i(x1) / gamma_i(x2), then
 *    the bubble pressure P3 of those liquids decides: P >= P3 gives two liquids; below it a
 *    binary has vapour + one liquid (Gibbs' phase rule: vapour + two liquids only at P3), and
 *    three or more components have vapour + two liquids (splitThree: successive substitution
 *    on the K-values of the vapour and of liquid 2 relative to liquid 1, with the convex
 *    phase-fraction function of Okuno, Johns and Sepehrnoori, multiphaseRR, then Newton's
 *    method on the same equations, newtonThree). For a binary the
 *    flash jumps at the three-phase temperature (at given P) or pressure (at given T); the
 *    P-H, P-VF and T-VF flashes find that point directly (P3(T) = P) and split the feed over
 *    the three phases by the lever rule with the vapour fraction or the energy balance.
 *    With the acid chemical theory (acetic acid; src/thermo/vapour.js) the vapour's K-values are
 *    sys.lnKAssociation, ln K_i = ln(gamma_i f_i^0 / (phi_i P)) for the apparent vapour y: phi_i from
 *    the monomer-dimer equilibrium of y (vapourLnK). The two liquids' equilibrium, gamma_i(x1) x1_i =
 *    gamma_i(x2) x2_i, does not involve the vapour; the vapour is in equilibrium with liquid 1 (and so
 *    with liquid 2) by f_i^V = p_monomer,i = x1_i gamma_i(x1) p_monomer,sat,i: the conditions of
 *    phase equilibrium (equal fugacities in the three phases) with the vapour of src/thermo/vapour.js
 *    and its sources, written here, not taken from a source on vapour + two liquids. That acid
 *    systems with two liquids are computed with the vapour's association: C. Pirola, F. Galli,
 *    C. L. Bianchi, G. Carvoli, Chem. Eng. Trans. 32 (2013) 1897, doi 10.3303/CET1332317, free to
 *    read at https://www.aidic.it/cet/13/32/317.pdf, section 2 (water + acetic acid + p-xylene,
 *    "vapor-liquid and vapor-liquid-liquid", modified UNIFAC with "the Hayden-O'Connel correlation to
 *    take into account the acetic acid association"). Every step of the three-phase iteration is
 *    unchanged; only the vapour's K-values differ (decision 2026-11-12-02).
 *    Equations of state (proposal 0030; tpEos, settle, threeEos, eosCore): the stability test of the feed, the
    vapour-liquid split, the stability test of its liquid (any negative tangent-plane distance, whatever the trial
    phase: at a converged split both phases share one tangent plane, so one test decides; M. L. Michelsen, Fluid Phase
    Equilib. 9 (1982) 1-19 and 21-40; the open implementation read: the thermo library, thermo.flash.FlashVLN and
    thermo.flash.flash_utils.stability_iteration_Michelsen, MIT), then three phases by the same splitThree, with ln phi
    of each phase at its root of lower Gibbs energy in place of ln gamma (threeLnK). At most one phase is the vapour:
    the lightest, unless the phase identification parameter (Venkatarathnam and Oellrich, Fluid Phase Equilib. 301
    (2011) 225) and Kay's pseudo-critical temperature both call it a liquid (thermo.phase_identification, MIT). A
    binary's three-phase point (at given P or T) is solved exactly by Newton's method on the equal fugacities of the
    three phases (eosThreePoint). The classical mixing rule's two liquids carry a warning (METHOD_SELECTION rule 7).
    Every phase of a result is named: "vapour", "liquid", or "liquid 1" and "liquid 2" (the maintainer, 2026-12-03).
    Still refused (PHASE_SPLIT): a third liquid (a fourth phase).
 *  - Enthalpy and vapour-fraction specifications: Brent's method on T (or ln P), bracketed
 *    by the bubble and dew points; for a single phase, a bracket stepped out from them; for a
 *    P-H flash without bubble and dew points at that pressure (above the highest two-phase
 *    pressure), a bracket of T-P flashes stepped out from 300 K.
 *    Equations of state: after 10 steps of successive substitution without convergence (close
 *    to a bubble, dew or critical point), Newton's method on ln K (the formulation of
 *    thermo.flash.flash_utils.nonlin_2P_newton, MIT; Jacobian by forward differences).
 *  - Not done (yet): Newton steps near a mixture critical point, where successive
 *    substitution is slow (the flash then stops with NO_CONVERGENCE), and a "supercritical"
 *    label: a single phase is called liquid or vapour by its root (equations of state).
 * Errors carry codes (util/errors.js); the mass balance closes to 1e-10 (checked).
 *
 * Units: T in K, P in kPa, enthalpy in J/mol, mole fractions.
 */
import { twoLiquidStatements, refuseWilsonInsideMeasuredSplit } from "../thermo/two-liquids.js";
import { brent } from "../util/solve.js";
import { fail, failRange } from "../util/errors.js";
import { checkComposition, checkPressure, checkTemperature } from "../util/inputs.js";
import { bubbleTCore } from "./bubble.js";
import { dewP, dewT } from "./dew.js";
import { liquidTangentPlane } from "./stability.js";
import { tpdStability, lnPhiMinG } from "./eos-stability.js";
import { wilsonLnK, eosBubbleT, eosDewT, eosBubbleP, eosDewP } from "./phi-phi.js";

const K_TOL = 1e-11;   // max |ln K_new - ln K| at convergence
// Below this width (K) the two-phase region is one temperature (a pure component or an
// azeotrope): the bubble and dew solvers agree only to their own tolerance there.
const NARROW_K = 1e-4;
const MAX_IT = 500;
const NEWTON_AFTER = 10;  // successive-substitution steps of an equation-of-state flash before Newton's method
const NEWTON_MAX = 50;    // Newton steps at most

// ------------------------------------------------------------------ Rachford-Rice

/** Vapour fraction V for feed z and K-values K (may lie outside [0, 1]: negative flash). */
export function rachfordRice(z, K) {
  let kmax = -Infinity, kmin = Infinity;
  for (let i = 0; i < z.length; i++) if (z[i] > 0) { kmax = Math.max(kmax, K[i]); kmin = Math.min(kmin, K[i]); }
  if (!(kmax > 1 && kmin < 1)) return kmax <= 1 ? -Infinity : Infinity; // all K on one side of 1
  let lo = 1 / (1 - kmax), hi = 1 / (1 - kmin);
  const f = V => { let s = 0; for (let i = 0; i < z.length; i++) if (z[i] > 0) s += z[i] * (K[i] - 1) / (1 + V * (K[i] - 1)); return s; };
  const df = V => { let s = 0; for (let i = 0; i < z.length; i++) if (z[i] > 0) { const d = K[i] - 1, q = 1 + V * d; s -= z[i] * d * d / (q * q); } return s; };
  let V = Math.min(Math.max(0.5, lo + 1e-12 * (hi - lo)), hi - 1e-12 * (hi - lo));
  for (let it = 0; it < 200; it++) {
    const fv = f(V);
    if (fv > 0) lo = V; else hi = V; // f decreases with V
    let Vn = V - fv / df(V);
    if (!(Vn > lo && Vn < hi)) Vn = 0.5 * (lo + hi);
    if (Math.abs(Vn - V) < 1e-15 * Math.max(1, Math.abs(V))) return Vn;
    V = Vn;
  }
  return V;
}

/**
 * Phase fractions of several phases: minimum of the convex function of Okuno, Johns and
 * Sepehrnoori (SPE J. 15 (2010) 141; open description: thermo library documentation,
 * chemicals.rachford_rice.Rachford_Rice_solutionN, MIT)
 *     F(beta) = sum_j beta_j - sum_i z_i ln t_i,   t_i = sum_j beta_j K_ji,   beta_j >= 0,
 * with K_ji = (mole fraction of i in phase j) / (mole fraction of i in the reference phase),
 * K_0i = 1. At the minimum every phase composition sums to 1 and the mass balance holds.
 * Projected Newton steps with a line search.
 * @param {number[]} z
 * @param {number[][]} Ks  K_ji for every phase j (the first is the reference, all ones)
 * @returns {{beta:number[], x:number[][]}}  phase fractions and compositions
 */
export function multiphaseRR(z, Ks) {
  const m = Ks.length, n = z.length;
  let beta = new Array(m).fill(1 / m);
  const tOf = b => z.map((_, i) => Ks.reduce((a, K, j) => a + b[j] * K[i], 0));
  const F = b => { const t = tOf(b); if (t.some((v, i) => z[i] > 0 && !(v > 0))) return Infinity; return b.reduce((a, v) => a + v, 0) - z.reduce((a, zi, i) => a + (zi > 0 ? zi * Math.log(t[i]) : 0), 0); };
  for (let it = 0; it < 200; it++) {
    const t = tOf(beta);
    const g = Ks.map(K => 1 - z.reduce((a, zi, i) => a + (zi > 0 ? zi * K[i] / t[i] : 0), 0));
    const free = beta.map((b, j) => b > 0 || g[j] < 0);
    const idx = free.map((f, j) => (f ? j : -1)).filter(j => j >= 0);
    let gmax = 0;
    for (const j of idx) gmax = Math.max(gmax, Math.abs(g[j]));
    if (gmax < 1e-14) break;
    // Newton step on the free fractions
    const k = idx.length;
    const A = idx.map(a => idx.map(b => z.reduce((s, zi, i) => s + (zi > 0 ? zi * Ks[a][i] * Ks[b][i] / (t[i] * t[i]) : 0), 0)));
    // the Hessian is singular when there are more phases than components (Gibbs' phase rule):
    // a small multiple of the identity keeps the step defined
    const tr = A.reduce((a, row, q) => a + row[q], 0) / Math.max(k, 1);
    A.forEach((row, q) => { row[q] += 1e-10 * tr + 1e-300; });
    const rhs = idx.map(j => -g[j]);
    for (let c = 0; c < k; c++) { // Gaussian elimination with partial pivoting
      let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [rhs[c], rhs[p]] = [rhs[p], rhs[c]];
      for (let r = c + 1; r < k; r++) { const f = A[r][c] / A[c][c]; for (let q = c; q < k; q++) A[r][q] -= f * A[c][q]; rhs[r] -= f * rhs[c]; }
    }
    const d = new Array(k).fill(0);
    for (let c = k - 1; c >= 0; c--) { let v = rhs[c]; for (let q = c + 1; q < k; q++) v -= A[c][q] * d[q]; d[c] = v / A[c][c]; }
    const F0 = F(beta);
    const search = dir => {
      let alpha = 1;
      for (let ls = 0; ls < 60; ls++) {
        const b = beta.slice();
        idx.forEach((j, q) => { b[j] = Math.max(0, beta[j] + alpha * dir[q]); });
        const Fb = F(b);
        if (Fb <= F0 - 1e-16 * Math.abs(F0) || (Fb <= F0 && alpha < 1e-12)) return b;
        alpha /= 2;
      }
      return null;
    };
    let next = d.every(Number.isFinite) ? search(d) : null;
    if (!next) next = search(idx.map(j => -g[j])); // steepest descent
    if (!next) break;
    const moved = next.reduce((a, v, j) => Math.max(a, Math.abs(v - beta[j])), 0);
    beta = next;
    if (moved < 1e-16) break;
  }
  const t = tOf(beta);
  const xref = z.map((zi, i) => zi / t[i]);
  const x = Ks.map(K => { const v = xref.map((xi, i) => xi * K[i]); const sv = v.reduce((a, b) => a + b, 0); return v.map(q => q / sv); });
  return { beta, x };
}

const phaseCompositions = (z, K, V) => {
  const x = z.map((zi, i) => zi / (1 + V * (K[i] - 1)));
  const sx = x.reduce((a, b) => a + b, 0);
  const y = x.map((xi, i) => xi * K[i]);
  const sy = y.reduce((a, b) => a + b, 0);
  return { x: x.map(v => v / sx), y: y.map(v => v / sy) };
};

// ------------------------------------------------------------------ isothermal two-phase split

/** Activity models: two-phase split at T, P from a starting K. */
function splitActivity(sys, z, T, P, K) {
  for (let it = 1; it <= MAX_IT; it++) {
    const V = rachfordRice(z, K);
    const { x, y } = phaseCompositions(z, K, Math.min(Math.max(V, -1e3), 1e3));
    let Kn;
    if (sys.lnKValues) Kn = sys.lnKValues(x, y, T, P).map(Math.exp);
    else {
      const e = sys.equilibrium(x, T);
      Kn = x.map((xi, i) => (e.y[i] / Math.max(xi, 1e-300)) * e.P / P);
    }
    let d = 0;
    for (let i = 0; i < z.length; i++) if (z[i] > 0) d = Math.max(d, Math.abs(Math.log(Kn[i] / K[i])));
    K = Kn;
    if (d < K_TOL) {
      const Vf = rachfordRice(z, K);
      const pc = phaseCompositions(z, K, Vf);
      return { V: Vf, x: pc.x, y: pc.y, iterations: it, K };
    }
  }
  throw fail("NO_CONVERGENCE", `Flash at ${T.toFixed(2)} K and ${P.toPrecision(6)} kPa: the K-values did not converge in ${MAX_IT} steps.`, { z, T, P, K });
}

/**
 * Equations of state: two-phase split at T, P from a starting K. Successive substitution first (robust
 * far from the solution); if it has not converged after NEWTON_AFTER steps (close to a bubble, dew or
 * critical point, where it slows down), Newton's method takes over from where it is (newtonEos).
 */
function splitEos(sys, z, T, P, K) {
  const eos = sys.eos;
  for (let it = 1; it <= MAX_IT; it++) {
    if (it === NEWTON_AFTER + 1) {
      const r = newtonEos(sys, z, T, P, K);
      if (r) return { ...r, iterations: NEWTON_AFTER + r.iterations };
      // Newton failed (singular, or no decrease of the residual): successive substitution goes on
    }
    const V = rachfordRice(z, K);
    const { x, y } = phaseCompositions(z, K, Math.min(Math.max(V, -1e3), 1e3));
    const L = eos.state(T, P, x, "liquid").lnPhi, G = eos.state(T, P, y, "vapour").lnPhi;
    const Kn = L.map((v, i) => Math.exp(v - G[i]));
    let d = 0, trivial = 0;
    for (let i = 0; i < z.length; i++) if (z[i] > 0) { d = Math.max(d, Math.abs(Math.log(Kn[i] / K[i]))); trivial += Math.log(Kn[i]) ** 2; }
    K = Kn;
    if (trivial < 1e-10) return null; // K -> 1: the phases became identical
    if (d < K_TOL) {
      const Vf = rachfordRice(z, K);
      const pc = phaseCompositions(z, K, Vf);
      return { V: Vf, x: pc.x, y: pc.y, iterations: it, K };
    }
  }
  throw fail("NO_CONVERGENCE", `Flash at ${T.toFixed(2)} K and ${P.toPrecision(6)} kPa: the K-values did not converge in ${MAX_IT} steps (near a critical point?).`, { z, T, P, K });
}

/**
 * Newton's method for the two-phase split with an equation of state, in the formulation of the open
 * thermo library (thermo.flash.flash_utils.nonlin_2P_newton, MIT): the unknowns are ln K_i, the
 * equations F_i = ln K_i - ln phi_i^L(x) + ln phi_i^V(y) = 0, with x and y from the Rachford-Rice
 * vapour fraction (solved exactly at each evaluation instead of being a further unknown). The Jacobian
 * dF/d ln K is taken by forward differences (the cubic equation here has no analytic composition
 * derivatives); each step is halved until max |F| decreases. Converged when max |F| < K_TOL, the
 * same test as successive substitution (whose step is exactly -F). Returns null when the Jacobian is
 * singular, no step decreases the residual, or the phases become identical (trivial solution).
 */
function newtonEos(sys, z, T, P, K0) {
  const eos = sys.eos, n = z.length;
  const evalF = lnK => {
    const K = lnK.map(Math.exp);
    // a trial step can push a K to overflow (or to 0): its phase compositions are then not mole fractions (NaN or
    // negative), and the trial is rejected like any other bad step, instead of reaching the equation of state
    if (!K.every(k => Number.isFinite(k) && k > 0)) return null;
    const V = rachfordRice(z, K);
    if (!Number.isFinite(V)) return null;
    const { x, y } = phaseCompositions(z, K, Math.min(Math.max(V, -1e3), 1e3));
    if (![...x, ...y].every(v => Number.isFinite(v) && v >= 0)) return null;
    const L = eos.state(T, P, x, "liquid").lnPhi, G = eos.state(T, P, y, "vapour").lnPhi;
    const F = lnK.map((v, i) => v - L[i] + G[i]);
    if (!F.every(Number.isFinite)) return null;
    return { F, V, x, y, K, norm: Math.max(...F.map((f, i) => (z[i] > 0 ? Math.abs(f) : 0))) };
  };
  let lnK = K0.map(Math.log), cur = evalF(lnK);
  if (!cur) return null;
  for (let it = 1; it <= NEWTON_MAX; it++) {
    if (cur.norm < K_TOL) return { V: cur.V, x: cur.x, y: cur.y, iterations: it - 1, K: cur.K };
    // Jacobian by forward differences
    const J = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let j = 0; j < n; j++) {
      const h = 1e-7 * Math.max(1, Math.abs(lnK[j]));
      const lp = lnK.slice(); lp[j] += h;
      const fp = evalF(lp);
      if (!fp) return null;
      for (let i = 0; i < n; i++) J[i][j] = (fp.F[i] - cur.F[i]) / h;
    }
    const step = solveLinear(J, cur.F.map(f => -f));
    if (!step) return null;
    // halve the step until the residual decreases
    let t = 1, next = null;
    for (let k = 0; k < 20; k++, t /= 2) {
      const trial = evalF(lnK.map((v, i) => v + t * step[i]));
      if (trial && trial.norm < cur.norm) { next = trial; lnK = lnK.map((v, i) => v + t * step[i]); break; }
    }
    if (!next) return null;
    cur = next;
    if (lnK.reduce((a, v, i) => a + (z[i] > 0 ? v * v : 0), 0) < 1e-10) return null; // trivial solution
  }
  return null;
}

/** x = A^-1 b by Gaussian elimination with partial pivoting; null if A is singular. */
function solveLinear(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-300)) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x.every(Number.isFinite) ? x : null;
}

const isEos = sys => sys.kind === "eos";

/**
 * The vapour's K-values of an activity model, ln K_i(x, y, T, P): sys.lnKValues, or, with the acid chemical theory,
 * sys.lnKAssociation (src/thermo/system.js: the apparent vapour y of monomers and dimers, ln K_i = ln(gamma_i f_i^0 /
 * (phi_i P)) with the fugacity of the monomer; decision 2026-11-12-02). Both depend on y, as an equation of state's
 * vapour does, so the three-phase iterations take them alike. Null for an equation of state.
 */
const vapourLnK = sys => sys.lnKValues ?? sys.lnKAssociation ?? null;

/** Throw PHASE_SPLIT if liquid x at T would split into two liquids (tangent-plane test). */
function checkLiquid(sys, x, T, lead, P = null) {
  if (sys.n < 2) return;
  if (isEos(sys)) {
    const st = tpdStability(sys.eos, T, P, x, "liquid");
    if (!st.stable && st.trialRoot && st.trialRoot.startsWith("liquid")) {
      throw fail("PHASE_SPLIT", `${lead} splits into two liquid phases (tangent-plane distance ${st.tm.toFixed(3)}); the three-phase flash finds them.`, { x, T, trial: st.trial });
    }
    return;
  }
  const st = liquidTangentPlane(sys, x, T);
  if (!st.stable) {
    const tr = st.trial.map(v => v.toPrecision(3)).join(", ");
    throw fail("PHASE_SPLIT", `${lead} would split into two liquids (tangent-plane distance ${st.tm.toFixed(3)}, second liquid about [${tr}]); two liquids need the three-phase flash, which this calculation does not run.`, { x, T, trial: st.trial });
  }
}

/** Root of lower Gibbs energy for feed z (equations of state). */
function minGRoot(eos, T, P, z) {
  const L = eos.state(T, P, z, "liquid");
  if (L.roots === 1) return L.rootType.startsWith("liquid") ? "liquid" : "vapour";
  const V = eos.state(T, P, z, "vapour");
  const g = s => z.reduce((a, v, i) => a + (v > 0 ? v * s.lnPhi[i] : 0), 0);
  return g(L) <= g(V) ? "liquid" : "vapour";
}

const richLabel = (sys, x) => `${sys.names[x.indexOf(Math.max(...x))]}-rich`;

/**
 * ln K of the two other phases of a three-phase state relative to the reference phase x1, as a function
 * (x1, y, x2) -> { lv, l2 }. Activity models: lv = ln K of the vapour, sys.lnKValues(x1, y) (or the acid chemical
 * theory's), l2 = ln gamma(x1) - ln gamma(x2). Equations of state (proposal 0030): every phase's ln phi from the root of
 * lower Gibbs energy at its composition (lnPhiMinG, as the stability test takes it), lv = ln phi(x1) - ln phi(y),
 * l2 = ln phi(x1) - ln phi(x2); y and x2 are only "phase 2" and "phase 3" here, and which is the vapour is decided
 * afterwards (eosCore).
 */
function threeLnK(sys, T, P) {
  if (isEos(sys)) {
    const f = w => lnPhiMinG(sys.eos, T, P, w).lnPhi;
    return (x1, y, x2) => { const a = f(x1), b = f(y), c = f(x2); return { lv: a.map((v, i) => v - b[i]), l2: a.map((v, i) => v - c[i]) }; };
  }
  return (x1, y, x2) => {
    const g1 = sys.gammas(x1, T), g2 = sys.gammas(x2, T);
    return { lv: vapourLnK(sys)(x1, y, T, P), l2: g1.map((v, i) => Math.log(v / g2[i])) };
  };
}

/**
 * Newton's method on the vapour + two liquids equations (used by splitThree once successive
 * substitution has a rough answer). Unknowns: ln K of the vapour and of liquid 2 relative to
 * liquid 1, and the fractions of vapour and liquid 2; equations: the compositions of the
 * vapour and of liquid 2 sum to that of liquid 1 (mass balance through x1 = z / (1 + bV (KV - 1)
 * + b2 (KL2 - 1))), and ln KV, ln KL2 from threeLnK.
 * Jacobian by finite differences. Returns { KV, KL2, beta: [b1, bV, b2] } or null.
 */
function newtonThree(sys, z, T, P, KV, KL2, bV, b2) {
  const n = z.length, m = 2 * n + 2;
  const on = z.map(v => v > 0);
  const lnKs = threeLnK(sys, T, P);
  const resid = u => {
    const lv = u.slice(0, n), l2 = u.slice(n, 2 * n), BV = u[2 * n], B2 = u[2 * n + 1];
    const kv = lv.map(Math.exp), k2 = l2.map(Math.exp);
    const x1 = z.map((zi, i) => zi / (1 + BV * (kv[i] - 1) + B2 * (k2[i] - 1)));
    if (x1.some((v, i) => on[i] && !(v > 0))) return null;
    const y = x1.map((v, i) => v * kv[i]), x2 = x1.map((v, i) => v * k2[i]);
    const sum = a => a.reduce((q, v) => q + v, 0);
    const s1 = sum(x1), sy = sum(y), s2 = sum(x2);
    const n1 = x1.map(v => v / s1), ny = y.map(v => v / sy), n2 = x2.map(v => v / s2);
    const k = lnKs(n1, ny, n2);
    const r = new Array(m).fill(0);
    for (let i = 0; i < n; i++) if (on[i]) { r[i] = lv[i] - k.lv[i]; r[n + i] = l2[i] - k.l2[i]; }
    r[2 * n] = sy - s1; r[2 * n + 1] = s2 - s1;
    return r;
  };
  const norm = r => r.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  let u = [...KV.map(Math.log), ...KL2.map(Math.log), bV, b2];
  let r = resid(u);
  if (!r) return null;
  for (let it = 0; it < 40; it++) {
    if (norm(r) < 1e-12) {
      const BV = u[2 * n], B2 = u[2 * n + 1];
      return { KV: u.slice(0, n).map(Math.exp), KL2: u.slice(n, 2 * n).map(Math.exp), beta: [1 - BV - B2, BV, B2] };
    }
    const J = [];
    for (let j = 0; j < m; j++) {
      const h = 1e-7 * Math.max(1, Math.abs(u[j]));
      const up = u.slice(); up[j] += h;
      const rp = resid(up);
      if (!rp) return null;
      J.push(rp.map((v, i) => (v - r[i]) / h)); // column j
    }
    // solve J d = -r (J stored by columns), Gaussian elimination with partial pivoting
    const A = Array.from({ length: m }, (_, i) => J.map(col => col[i]));
    const b = r.map(v => -v);
    for (let i = 0; i < m; i++) if (!on[i % n] && i < 2 * n) { A[i].fill(0); A[i][i] = 1; b[i] = 0; }
    for (let c = 0; c < m; c++) {
      let p = c; for (let q = c + 1; q < m; q++) if (Math.abs(A[q][c]) > Math.abs(A[p][c])) p = q;
      if (!(Math.abs(A[p][c]) > 0)) return null;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let q = c + 1; q < m; q++) { const f = A[q][c] / A[c][c]; if (f) { for (let k = c; k < m; k++) A[q][k] -= f * A[c][k]; b[q] -= f * b[c]; } }
    }
    const d = new Array(m).fill(0);
    for (let c = m - 1; c >= 0; c--) { let v = b[c]; for (let k = c + 1; k < m; k++) v -= A[c][k] * d[k]; d[c] = v / A[c][c]; }
    if (!d.every(Number.isFinite)) return null;
    let alpha = 1, next = null;
    for (let ls = 0; ls < 30; ls++) {
      const un = u.map((v, i) => v + alpha * d[i]);
      const rn = resid(un);
      if (rn && norm(rn) < (1 - 1e-4 * alpha) * norm(r)) { next = [un, rn]; break; }
      alpha /= 2;
    }
    if (!next) return null;
    [u, r] = next;
  }
  return null;
}

/**
 * Vapour + two liquids at T, P for activity models (successive substitution on K-values
 * relative to liquid 1, multiphaseRR for the fractions): K_V = sys.lnKValues(x1, y), K_L2 =
 * gamma_i(x1) / gamma_i(x2). Phases whose fraction goes to 0 drop out, so the result may be
 * vapour + liquid or two liquids. Returns a core, or null if the two liquids became one.
 */
function splitThree(sys, z, T, P, KV, KL2) {
  const n = z.length, eos = isEos(sys);
  const lnKs = threeLnK(sys, T, P);
  let prev = null; // the previous step in ln K, for the acceleration
  let edge = null;  // the last step's phases and change in ln K, for the end of the iteration (below)
  for (let it = 1; it <= MAX_IT; it++) {
    const { x, beta: b0 } = multiphaseRR(z, [z.map(() => 1), KV, KL2]);
    const [x1, y, x2] = x;
    const lk = lnKs(x1, y, x2);
    const KVn = lk.lv.map(Math.exp), KL2n = lk.l2.map(Math.exp);
    let d = 0, triv = 0, trivV = 0;
    for (let i = 0; i < n; i++) if (z[i] > 0) {
      d = Math.max(d, Math.abs(Math.log(KVn[i] / KV[i])), Math.abs(Math.log(KL2n[i] / KL2[i])));
      triv += Math.log(KL2n[i]) ** 2; trivV += Math.log(KVn[i]) ** 2;
    }
    // Dominant-eigenvalue acceleration of successive substitution (Crowe and Nishio, AIChE J.
    // 21 (1975) 528; as used by Michelsen for the flash): every fifth step, extrapolate ln K
    // along the step by lambda / (1 - lambda), lambda = (step . previous) / (previous . previous).
    const step = [...KVn.map((v, i) => Math.log(v / KV[i])), ...KL2n.map((v, i) => Math.log(v / KL2[i]))];
    if (prev && it % 5 === 0) {
      const dot = (a, b) => a.reduce((q, v, i) => q + (Number.isFinite(v) && Number.isFinite(b[i]) ? v * b[i] : 0), 0);
      const lam = dot(step, prev) / dot(prev, prev);
      if (lam > 0 && lam < 0.98) {
        const f = lam / (1 - lam);
        for (let i = 0; i < n; i++) { KVn[i] *= Math.exp(f * step[i]); KL2n[i] *= Math.exp(f * step[n + i]); }
      }
    }
    prev = step;
    edge = { b: b0, x, d, Ks: { KV: KVn, KL2: KL2n }, it };
    KV = KVn; KL2 = KL2n;
    // an equation of state's phase 2 can fall onto the reference phase too (both are phases of one equation)
    if (triv < 1e-10 || (eos && trivV < 1e-10)) return null;
    // Newton from the substitution's estimate (kept if all three phases stay present): early,
    // where substitution is slow, and as the final polish, which also closes the mass balance
    let f = null;
    if (d < K_TOL || it === 8 || it === 40 || it === 150) {
      const est = multiphaseRR(z, [z.map(() => 1), KV, KL2]);
      const nt = est.beta.every(b => b > 1e-6) ? newtonThree(sys, z, T, P, KV, KL2, est.beta[1], est.beta[2]) : null;
      if (nt && nt.beta.every(b => b > 0)) {
        KV = nt.KV; KL2 = nt.KL2;
        const x1 = z.map((zi, i) => zi / (1 + nt.beta[1] * (KV[i] - 1) + nt.beta[2] * (KL2[i] - 1)));
        const nz = a => { const t = a.reduce((q, v) => q + v, 0); return a.map(v => v / t); };
        f = { beta: nt.beta, x: [nz(x1), nz(x1.map((v, i) => v * KV[i])), nz(x1.map((v, i) => v * KL2[i]))] };
      } else if (d < K_TOL) f = est;
    }
    if (f) {
      const [b1, bV, b2] = f.beta, [l1, v, l2] = f.x;
      const tiny = 1e-12;
      const Ks = { KV, KL2 };
      if (b2 < tiny) return { V: bV, x: l1, y: v, single: bV < tiny ? "liquid" : null, iterations: it, Ks };
      if (b1 < tiny) return { V: bV, x: l2, y: v, single: bV < tiny ? "liquid" : null, iterations: it, Ks };
      return { V: bV < tiny ? 0 : bV, x: l1, y: v, liquid2: { fraction: b2, x: l2 }, single: null, iterations: it, K: null, Ks };
    }
  }
  // On the boundary of the three-phase region one phase's fraction is zero, and successive substitution can then
  // jitter at round-off without meeting K_TOL (found 2026-11-18: CHEPTA-Lab's column 5, a product flashed at its
  // bubble point, the vapour's fraction between 1e-21 and 1e-9 for 500 steps). Only here, where the iteration has
  // failed: Newton's method on the three-phase equations from the last step; where it fails or a fraction turns
  // negative, a phase whose fraction is below EDGE_BETA while ln K changes by less than EDGE_K is taken as absent, and
  // the other two are solved as two phases (splitLL, or splitActivity) from the last K-values.
  if (edge && edge.d < EDGE_K) {
    const [b1, bV, b2] = edge.b;
    // first Newton's method on the three-phase equations from the last step, however small a fraction is (newtonThree
    // is otherwise tried only with every fraction above 1e-6); kept if every fraction is positive
    const nt = newtonThree(sys, z, T, P, edge.Ks.KV, edge.Ks.KL2, bV, b2);
    if (nt && nt.beta.every(b => b > 0)) {
      const x1 = z.map((zi, i) => zi / (1 + nt.beta[1] * (nt.KV[i] - 1) + nt.beta[2] * (nt.KL2[i] - 1)));
      const nz = a => { const t = a.reduce((q, v) => q + v, 0); return a.map(v => v / t); };
      return { V: nt.beta[1], x: nz(x1), y: nz(x1.map((v, i) => v * nt.KV[i])), liquid2: { fraction: nt.beta[2], x: nz(x1.map((v, i) => v * nt.KL2[i])) }, single: null, iterations: edge.it, K: null, Ks: { KV: nt.KV, KL2: nt.KL2 } };
    }
    if (eos) { /* equations of state: Newton's method above only */ } else if (bV < EDGE_BETA && b1 >= EDGE_BETA && b2 >= EDGE_BETA) {
      // two liquids, the vapour at its first bubble: the liquid-liquid split polished from the last K-values
      const ll = splitLL(sys, z, T, edge.Ks.KL2.slice());
      if (ll && ll.beta > 0 && ll.beta < 1) return { ...llCore(sys, ll, edge.it + ll.iterations), Ks: edge.Ks };
    } else if ((b1 < EDGE_BETA || b2 < EDGE_BETA) && bV >= EDGE_BETA) {
      // vapour and one liquid, the other liquid at its first drop: the vapour-liquid split polished
      const lq = b1 < EDGE_BETA ? edge.x[2] : edge.x[0];
      const r = splitActivity(sys, z, T, P, z.map((zi, i) => edge.x[1][i] / Math.max(lq[i], 1e-300)));
      if (r && r.V > 0 && r.V < 1) return { ...r, single: null, iterations: edge.it + r.iterations, Ks: edge.Ks };
    }
  }
  throw fail("NO_CONVERGENCE", `Three-phase flash at ${T.toFixed(2)} K and ${P.toPrecision(6)} kPa: the K-values did not converge in ${MAX_IT} steps.`, { z, T, P });
}
// this project's choice (2026-11-18): a phase dropped this way is less than 1e-6 of the feed, the state that close to
// the boundary of the three-phase region; the two phases returned close their balances exactly
const EDGE_BETA = 1e-6, EDGE_K = 1e-8;

/**
 * Two liquids at T (activity models: independent of P): successive substitution on
 * K_i = gamma_i(x1) / gamma_i(x2) with the two-phase Rachford-Rice equation (beta = fraction of
 * liquid 2; a negative flash when z lies outside the two-liquid region, which still gives the
 * two liquids of the binodal), with the dominant-eigenvalue acceleration of splitThree.
 * Returns { beta, x1, x2, K, iterations }, or null if the two liquids become one.
 */
export function splitLL(sys, z, T, K) {
  const K0 = K.slice();
  let r = null, err = null;
  try { r = splitLLSubstitution(sys, z, T, K); } catch (e) { if (!(e && e.code === "NO_CONVERGENCE")) throw e; err = e; }
  if (r) return r;
  // substitution fell back to one liquid, or did not converge: minimize the Gibbs energy from the second liquid
  // the start implies (2026-11-18; below). Only then, so every split that converged before keeps its path.
  const m = minimizeLL(sys, z, T, K0);
  if (m) return m;
  if (err) throw err;
  return null;
}

/**
 * The liquid-liquid split by minimizing the Gibbs energy (M. L. Michelsen, The isothermal flash problem. Part II.
 * Phase-split calculation, Fluid Phase Equilib. 9 (1982) 21-40, section 4: second-order minimization of G in the
 * mole numbers of one phase; open description: the thermo library documentation, thermo.flash, "minimize_gibbs_NP",
 * MIT). Unknowns: v_i, the moles of liquid 2 per mole of feed (0 < v_i < z_i); l_i = z_i - v_i.
 *     G/RT = sum_i l_i ln(x_i gamma_i(x)) + v_i ln(y_i gamma_i(y)),   dG/dv_i = ln(y_i gamma_i(y)) - ln(x_i gamma_i(x)),
 * zero exactly where x_i gamma_i(x) = y_i gamma_i(y) (equal activities). Newton's method on the gradient, the Hessian by
 * forward differences and shifted (Levenberg) until the step goes downhill, the step kept inside the bounds, and an
 * Armijo line search on G. Started from v = beta w, w the second liquid the start K implies (w ~ z K, the trial phase
 * of the tangent-plane test in resolveSplit), at the beta of 0.5, 0.3, 0.1, 0.03, 0.01 with the lowest G: where
 * the trial lowers the Gibbs energy (tm < 0), G only decreases from there, so the iteration cannot fall back to the
 * one-liquid (trivial) solution, which successive substitution can near a plait point (found 2026-11-18: water +
 * ethanol + cyclohexane near the ternary heteroazeotrope, Gomis et al. 2005's tie lines at 335.54 K). Used only where
 * substitution fails. Returns what splitLL returns, or null (no lower G found, or the two liquids became one).
 */
function minimizeLL(sys, z, T, K0) {
  const n = z.length, on = z.map(v => v > 0);
  const w0 = z.map((v, i) => (on[i] ? v * K0[i] : 0)), sw = w0.reduce((a, b) => a + b, 0);
  if (!(sw > 0) || !w0.every(Number.isFinite)) return null;
  const w = w0.map(v => v / sw);
  const G = v => {
    const l = z.map((zi, i) => zi - v[i]);
    const L = l.reduce((a, b) => a + b, 0), V = v.reduce((a, b) => a + b, 0);
    const x = l.map(q => q / L), y = v.map(q => q / V);
    const gx = sys.gammas(x, T), gy = sys.gammas(y, T);
    let g = 0;
    const grad = new Array(n).fill(0);
    for (let i = 0; i < n; i++) if (on[i]) {
      const ax = Math.log(x[i] * gx[i]), ay = Math.log(y[i] * gy[i]);
      g += l[i] * ax + v[i] * ay;
      grad[i] = ay - ax;
    }
    return { g, grad, x, y, beta: V };
  };
  const inside = v => v.every((q, i) => !on[i] || (q > 0 && q < z[i]));
  const gFeed = (() => { const gz = sys.gammas(z, T); return z.reduce((a, zi, i) => a + (on[i] ? zi * Math.log(zi * gz[i]) : 0), 0); })();
  let v = null, r = null;
  for (const beta of [0.5, 0.3, 0.1, 0.03, 0.01]) {
    const vb = w.map((wi, i) => (on[i] ? Math.min(beta * wi, (1 - 1e-6) * z[i]) : 0));
    if (!inside(vb)) continue;
    const rb = G(vb);
    if (Number.isFinite(rb.g) && (!r || rb.g < r.g)) { v = vb; r = rb; }
  }
  if (!r || !(r.g < gFeed - 1e-12)) return null; // the start does not lower G: nothing to minimize towards
  const idx = [...Array(n).keys()].filter(i => on[i]);
  const gnorm = q => idx.reduce((a, i) => Math.max(a, Math.abs(q.grad[i])), 0);
  for (let it = 1; it <= 200; it++) {
    if (gnorm(r) < 1e-12) break;
    const H = idx.map(j => {
      const h = 1e-7 * v[j], vp = v.slice();
      vp[j] += h;
      const gp = G(vp).grad;
      return idx.map(i => (gp[i] - r.grad[i]) / h);
    });
    const m = idx.length, gr = idx.map(i => r.grad[i]);
    let d = null;
    for (let t = 0, mu = 0; t < 40; t++, mu = mu ? mu * 10 : 1e-8 * Math.max(...H.map((row, i) => Math.abs(row[i])))) {
      const A = H.map((row, i) => row.map((q, j) => 0.5 * (q + H[j][i]) + (i === j ? mu : 0)));
      const dd = solveLinear(A, gr.map(q => -q));
      if (dd && dd.reduce((a, q, i) => a + q * gr[i], 0) < 0) { d = dd; break; }
    }
    if (!d) break;
    const step = new Array(n).fill(0);
    idx.forEach((i, k) => { step[i] = d[k]; });
    let a = 1;
    for (let k = 0; k < 60 && !inside(v.map((q, i) => q + a * step[i])); k++) a /= 2;
    const slope = idx.reduce((s, i) => s + step[i] * r.grad[i], 0);
    let next = null;
    for (let k = 0; k < 50; k++, a /= 2) {
      const vn = v.map((q, i) => q + a * step[i]);
      if (!inside(vn)) continue;
      const rn = G(vn);
      if (rn.g <= r.g + 1e-4 * a * slope) { next = [vn, rn]; break; }
    }
    if (!next) break; // no further decrease at round-off: judged by the gradient below
    [v, r] = next;
  }
  if (!(gnorm(r) < 1e-9)) return null;
  const { x, y, beta } = r;
  let triv = 0;
  for (const i of idx) triv += Math.log(y[i] / x[i]) ** 2;
  if (triv < 1e-10 || !(beta > 0 && beta < 1)) return null;
  const K = z.map((_, i) => (on[i] ? y[i] / x[i] : 1));
  return { beta, x1: x, x2: y, K, iterations: 0, method: "gibbs" };
}

function splitLLSubstitution(sys, z, T, K) {
  const n = z.length;
  let prev = null;
  for (let it = 1; it <= MAX_IT; it++) {
    const beta = rachfordRice(z, K);
    if (!Number.isFinite(beta)) return null;
    const { x: x1, y: x2 } = phaseCompositions(z, K, Math.min(Math.max(beta, -1e3), 1e3));
    const g1 = sys.gammas(x1, T), g2 = sys.gammas(x2, T);
    const Kn = g1.map((v, i) => v / g2[i]);
    const step = Kn.map((v, i) => Math.log(v / K[i]));
    let d = 0, triv = 0;
    for (let i = 0; i < n; i++) if (z[i] > 0) { d = Math.max(d, Math.abs(step[i])); triv += Math.log(Kn[i]) ** 2; }
    if (triv < 1e-10) return null;
    if (d < K_TOL) {
      const b = rachfordRice(z, Kn), pc = phaseCompositions(z, Kn, b);
      return { beta: b, x1: pc.x, x2: pc.y, K: Kn, iterations: it };
    }
    if (prev && it % 5 === 0) {
      const lam = step.reduce((a, v, i) => a + (z[i] > 0 ? v * prev[i] : 0), 0) / prev.reduce((a, v, i) => a + (z[i] > 0 ? v * v : 0), 0);
      if (lam > 0 && lam < 0.98) { const f = lam / (1 - lam); for (let i = 0; i < n; i++) Kn[i] *= Math.exp(f * step[i]); }
    }
    prev = step;
    K = Kn;
  }
  throw fail("NO_CONVERGENCE", `Liquid-liquid split at ${T.toFixed(2)} K: the K-values did not converge in ${MAX_IT} steps (near a plait point?).`, { z, T });
}

const llCore = (sys, ll, iterations) => ({
  V: 0, x: ll.x1, y: null, liquid2: { fraction: ll.beta, x: ll.x2 }, single: null, iterations,
  labels: [richLabel(sys, ll.x1), richLabel(sys, ll.x2)],
});

/**
 * The liquid lx (the feed, or the liquid of a vapour-liquid split; y its vapour, Pbub its
 * bubble pressure if known) is not stable as one liquid (tangent-plane result st): find the
 * phases that are (activity models without the acid chemical theory), else throw PHASE_SPLIT.
 *  1. The two liquids of the binodal through lx and the second liquid of the test (splitLL, of
 *     the feed if the feed splits), and the pressure P3 at which they boil (both give the same
 *     vapour y3: they are in equilibrium).
 *  2. A feed that splits, at P >= P3: two liquids.
 *  3. A binary below P3 (or with a stable feed): vapour and one liquid, started from the
 *     three-phase K-values on the liquid that remains there: at the three-phase pressure the
 *     phase in the middle of the three compositions exists on one side only (Gibbs' phase rule;
 *     for a heterogeneous azeotrope the vapour, so below P3 the liquid on the feed's side of y3).
 *  4. Otherwise (three or more components): vapour + two liquids by splitThree.
 */
function resolveSplit(sys, z, T, P, lx, y, Pbub, st, lead, ctx = {}) {
  const tr = st.trial.map(v => v.toPrecision(3)).join(", ");
  if (!vapourLnK(sys)) {
    throw fail("PHASE_SPLIT", `${lead} would split into two liquids (tangent-plane distance ${st.tm.toFixed(3)}, second liquid about [${tr}]); this system gives no K-values for the vapour, which the three-phase flash needs.`, { x: lx, T, trial: st.trial });
  }
  if (lx !== z) {
    // the liquid of a vapour-liquid split splits: perhaps the feed itself does
    const sf = liquidTangentPlane(sys, z, T);
    if (!sf.stable) return resolveSplit(sys, z, T, P, z, null, null, sf, lead, ctx);
  }
  const feedSplits = lx === z;
  const binary = z.filter(v => v > 0).length === 2;
  let KV = lx.map((xi, i) => (y ? y[i] / Math.max(xi, 1e-300) * (Pbub ?? P) / P : 1));
  let KL2 = lx.map((xi, i) => Math.max(st.trial[i], 1e-300) / Math.max(xi, 1e-300));
  let x1 = lx;
  if (feedSplits || binary) {
    const base = feedSplits ? z : lx.map((v, i) => 0.5 * (v + st.trial[i]));
    let ll = null;
    if (ctx.ll) { try { ll = splitLL(sys, base, T, ctx.ll.slice()); } catch (e) { if (!(e && e.code === "NO_CONVERGENCE")) throw e; } }
    if (!ll) ll = splitLL(sys, base, T, KL2);
    if (ll) {
      ctx.ll = ll.K;
      const e3 = sys.equilibrium(ll.x1, T); // P3 and y3
      if (feedSplits && P >= e3.P && ll.beta > 0 && ll.beta < 1) return llCore(sys, ll, ll.iterations);
      x1 = ll.x1; KL2 = ll.K;
      KV = ll.x1.map((xi, i) => e3.y[i] / Math.max(xi, 1e-300) * e3.P / P);
      if (binary) {
        const c = z.findIndex(v => v > 0); // compare compositions on one component
        const [a, b, v3, zc] = [ll.x1[c], ll.x2[c], e3.y[c], z[c]];
        let useA;
        if ((v3 - a) * (v3 - b) < 0) useA = (zc - v3) * (a - v3) > 0;          // vapour in the middle
        else if (P < e3.P) useA = Math.abs(a - v3) > Math.abs(b - v3);          // the outer liquid
        else useA = Math.abs(zc - a) < Math.abs(zc - b);
        const xl = useA ? ll.x1 : ll.x2;
        const K0 = xl.map((xi, i) => e3.y[i] / Math.max(xi, 1e-300) * e3.P / P);
        const r = splitActivity(sys, z, T, P, K0);
        if (r.V >= 1) {
          const v = checkedVapour(sys, z, T, P, r.x, ll.iterations + r.iterations);
          if (!v.unstable) return v;
          throw fail("NO_CONVERGENCE", `${lead}: below the three-phase pressure the vapour-liquid split gave all vapour, but a liquid would form.`, { z, T, P });
        }
        if (r.V <= 0) {
          if (!liquidTangentPlane(sys, z, T).stable) throw fail("NO_CONVERGENCE", `${lead}: no stable vapour-liquid or liquid-liquid state was found.`, { z, T, P });
          return { V: 0, x: z, y: e3.y, single: "liquid", iterations: ll.iterations + r.iterations };
        }
        if (!liquidTangentPlane(sys, r.x, T).stable) throw fail("NO_CONVERGENCE", `${lead}: the vapour-liquid split below the three-phase pressure (${e3.P.toPrecision(6)} kPa) still has a liquid that splits.`, { z, T, P });
        ctx.K = r.K;
        return { ...r, single: null, iterations: ll.iterations + r.iterations };
      }
    }
  }
  // three or more components: vapour + two liquids, warm-started in loops
  let r = null;
  if (ctx.three) {
    try { r = splitThree(sys, z, T, P, ctx.three.KV.slice(), ctx.three.KL2.slice()); } catch (e) { if (!(e && e.code === "NO_CONVERGENCE")) throw e; }
    if (r && !r.liquid2) r = null;
  }
  if (!r) r = splitThree(sys, z, T, P, KV, KL2);
  if (!r) throw fail("NO_CONVERGENCE", `${lead} is not stable as one liquid, but the two-liquid split converged back to one liquid.`, { x: x1, T });
  const st1 = liquidTangentPlane(sys, r.x, T);
  if (!st1.stable) {
    if (!r.liquid2) throw fail("NO_CONVERGENCE", `${lead} is not stable as one liquid, but the three-phase iteration lost the second liquid.`, { x: r.x, T });
    throw fail("PHASE_SPLIT", `${lead}: even with two liquids a further liquid would split off; more than two liquids are not supported.`, { x: r.x, T });
  }
  if (r.liquid2) {
    r.labels = [richLabel(sys, r.x), richLabel(sys, r.liquid2.x)];
    ctx.three = r.Ks;
  }
  return r;
}

/**
 * Is the vapour z at T, P stable against a liquid (activity models with sys.lnKValues)?
 * Michelsen's tangent-plane test with liquid trial phases: W_i = z_i / K_i(w, z) by successive
 * substitution, w = W / sum W; the vapour is unstable if sum W > 1 for some trial. Trials: the
 * liquids given (for example that of a negative flash) and each component nearly pure. The
 * negative flash alone can land on the wrong liquid branch when two liquids are possible.
 */
function vapourTangentPlane(sys, z, T, P, starts = []) {
  const n = z.length;
  const trials = starts.filter(Boolean).map(w => w.slice());
  for (let k = 0; k < n; k++) if (z[k] > 0) trials.push(z.map((_, i) => (i === k ? 0.98 : 0.02 / (n - 1))));
  let best = { sum: 0, trial: null };
  for (let w of trials) {
    let S = 0;
    for (let it = 0; it < 200; it++) {
      const K = vapourLnK(sys)(w, z, T, P);
      const W = z.map((zi, i) => (zi > 0 ? zi / Math.exp(K[i]) : 0));
      S = W.reduce((a, b) => a + b, 0);
      const wn = W.map(v => v / S);
      const ch = wn.reduce((a, v, i) => Math.max(a, Math.abs(v - w[i])), 0);
      w = wn;
      if (ch < 1e-10 || S > 1 + 1e-4) break;
    }
    if (S > best.sum) best = { sum: S, trial: w };
  }
  return { stable: !(best.sum > 1 + 1e-9), ...best };
}

/** A vapour z, after the tangent-plane test: null if a liquid would form (the caller splits). */
function checkedVapour(sys, z, T, P, x, iterations) {
  if (vapourLnK(sys) && sys.n > 1) {
    const st = vapourTangentPlane(sys, z, T, P, [x]);
    if (!st.stable) return { unstable: st };
  }
  return { V: 1, x, y: z, single: "vapour", iterations };
}

/**
 * The phases of an equation-of-state result (proposal 0030, section 2), as a core. phases: [{ x, fraction }], two or
 * three, each at the root of lower Gibbs energy at its composition (lnPhiMinG). At most one phase is the vapour: the one
 * of the lowest molar density (the largest Z at the same T and P), unless it is a liquid by both of two criteria of the
 * thermo library (thermo.phase_identification, MIT): its phase identification parameter above 1 (Venkatarathnam and
 * Oellrich, Fluid Phase Equilib. 301 (2011) 225; vapor_score_PIP, src/thermo/eos/cubic.js) and T below its
 * pseudo-critical temperature by Kay's rule, sum_i x_i Tc_i (vapor_score_Tpc). Every other phase is a liquid. Why two:
 * the proposal's rule, the cubic's pseudo-critical volume, and the PIP alone each call the dense vapour of methane +
 * ethane near their mixture critical point (6428 kPa, 225-227 K; test/charts.test.js) a liquid, which makes the vapour
 * fraction jump inside a vapour-liquid region; Kay's temperature alone calls a light, low-density CO2 + n-hexane vapour
 * a liquid (thermo's own example). Liquid CO2 at 298.15 K (PIP 7.6, Kay 305 K) is a liquid by both. Two liquids are liquid 1, the lighter (larger Z), and liquid 2, the denser; each is also
 * labelled by the component it is richest in. Three liquids are refused (PHASE_SPLIT). A phase below 1e-12 of the feed
 * is dropped, and two phases of the same composition are merged.
 */
function eosCore(sys, T, P, phases, iterations, lead) {
  // two phases of the same composition (max |dx| < 1e-6; a three-phase iteration can end on a two-phase state with one
  // phase counted twice) are one phase
  const one = [];
  for (const p of phases.filter(q => q.fraction > 1e-12)) {
    const same = one.find(q => q.x.every((v, i) => Math.abs(v - p.x[i]) < 1e-6));
    if (same) { const f = same.fraction + p.fraction; same.x = same.x.map((v, i) => (same.fraction * v + p.fraction * p.x[i]) / f); same.fraction = f; } else one.push({ ...p });
  }
  const ps = one.map(p => ({ ...p, f: lnPhiMinG(sys.eos, T, P, p.x) })).sort((a, b) => b.f.Z - a.f.Z);
  const tot = ps.reduce((q, p) => q + p.fraction, 0);
  ps.forEach(p => { p.fraction /= tot; });
  if (ps.length === 1) return { V: ps[0].f.root.startsWith("vapour") ? 1 : 0, x: ps[0].x, y: ps[0].x, single: ps[0].f.root.startsWith("vapour") ? "vapour" : "liquid", iterations };
  const kay = x => x.reduce((a, v, i) => a + v * sys.eos.comps[i].Tc_K, 0);
  const vap = ps[0].f.state.pip > 1 && T < kay(ps[0].x) ? null : ps[0];
  const liq = ps.filter(p => p !== vap);
  if (liq.length > 2) {
    throw fail("PHASE_SPLIT", `${lead}: the method predicts three liquid phases here; more than two liquids are not supported.`, { T, P, liquids: liq.map(p => ({ fraction: p.fraction, composition: p.x })) });
  }
  if (liq.length === 1) return { V: vap.fraction, x: liq[0].x, y: vap.x, single: null, iterations };
  return {
    V: vap ? vap.fraction : 0, x: liq[0].x, y: vap ? vap.x : null, liquid2: { fraction: liq[1].fraction, x: liq[1].x }, single: null, iterations,
    labels: [richLabel(sys, liq[0].x), richLabel(sys, liq[1].x)],
  };
}

/**
 * Vapour + two liquids (or two liquids) with an equation of state, from a reference phase x1 and the K-values of two
 * other phases relative to it (splitThree with threeLnK's ln phi; proposal 0030, section 1, step 4); null when the
 * iteration falls back to one or two phases that the caller already has. ctx.threeEos warm-starts it in loops.
 */
function threeEos(sys, z, T, P, KV, KL2, ctx) {
  let r = null;
  if (ctx.threeEos) {
    try { r = splitThree(sys, z, T, P, ctx.threeEos.KV.slice(), ctx.threeEos.KL2.slice()); } catch (e) { if (!(e && e.code === "NO_CONVERGENCE")) throw e; }
    if (r && !r.liquid2) r = null;
  }
  if (!r) r = splitThree(sys, z, T, P, KV, KL2);
  if (r && r.liquid2) ctx.threeEos = r.Ks;
  return r;
}

/**
 * The T-P flash of an equation of state (proposal 0030, section 1): the stability test of the feed; the vapour-liquid
 * split (successive substitution, then Newton's method; from warm K-values, Wilson's, or the trial phase of the test);
 * the stability test of the split's liquid (at a converged split both phases share one tangent plane, so one test
 * decides); where it is unstable, three phases (threeEos), whose reference liquid is tested once more: unstable, a
 * further phase would form, which is refused. The phases are named by eosCore (at most one vapour).
 */
function tpEos(sys, z, T, P, ctx, what, check) {
  const root = minGRoot(sys.eos, T, P, z);
  const st = tpdStability(sys.eos, T, P, z, root);
  if (st.stable) return { V: root === "vapour" ? 1 : 0, x: z, y: z, single: root, iterations: 0 };
  const inRange = q => q && q.V > 0 && q.V < 1;
  const trialK = () => z.map((v, i) => (v > 0 ? (st.trialRoot?.startsWith("vapour") ? st.trial[i] / v : v / Math.max(st.trial[i], 1e-300)) : 1));
  const tryEos = K => { try { return splitEos(sys, z, T, P, K); } catch (e) { if (!(e && e.code === "NO_CONVERGENCE")) throw e; return null; } };
  const two = q => [{ x: q.x, fraction: 1 - q.V }, { x: q.y, fraction: q.V }];
  let r = ctx.K ? tryEos(ctx.K) : null;
  if (!inRange(r)) r = tryEos(wilsonLnK(sys.eos.comps, T, P).map(Math.exp));
  // Wilson's start gives no split, or one outside 0 < V < 1 (a negative flash): the split from the trial phase of the
  // stability test (CHEPTA-Lab M8: liquid CO2 with water, whose trial phase is a water-rich liquid)
  if (!inRange(r) && st.trial) r = tryEos(trialK());
  if (inRange(r)) {
    ctx.K = r.K;
    if (!check) return eosCore(sys, T, P, two(r), r.iterations, what);
    const out = settle(sys, z, T, P, r, ctx, what);
    if (out) return out;
  }
  // no split so far, or one that did not settle: two phases from the feed and the trial phase of its stability test,
  // each at its root of lower Gibbs energy, then settled as above
  if (st.trial) {
    const r2 = splitTwoMinG(sys, z, T, P, z.map((v, i) => (v > 0 ? Math.max(st.trial[i], 1e-300) / v : 1)));
    if (r2) {
      if (!check) return eosCore(sys, T, P, two(r2), r2.iterations, what);
      const out = settle(sys, z, T, P, r2, ctx, what);
      if (out) return out;
    }
    // three phases from the feed, the trial phase and Wilson's vapour
    let r3 = null;
    const lnKw = wilsonLnK(sys.eos.comps, T, P);
    try { r3 = threeEos(sys, z, T, P, lnKw.map(Math.exp), z.map((v, i) => (v > 0 ? Math.max(st.trial[i], 1e-300) / v : 1)), ctx); } catch (e) { if (!(e && e.code === "NO_CONVERGENCE")) throw e; }
    if (r3 && r3.liquid2) {
      try { return checkedThree(sys, z, T, P, r3, what); } catch (e) { if (!isSplitError(e)) throw e; }
    }
    // the Gibbs energy minimized from the states found on the way (the fallback; minimizedCore)
    const lnKw2 = wilsonLnK(sys.eos.comps, T, P);
    const vap = z.map((v, i) => v * Math.exp(lnKw2[i])), sv = vap.reduce((a, b) => a + b, 0);
    // the most of phase w that the rest of the feed (z - taken) can give, times share
    const most = (w, taken, share) => share * Math.min(...z.map((v, i) => (w[i] > 1e-300 ? (v - taken[i]) / w[i] : Infinity)));
    const starts = [], y0 = vap.map(v => v / sv);
    for (const q of [r, r2].filter(c => c && c.V > 0 && c.V < 1)) {
      const yV = q.y.map(v => v * q.V * 0.9);
      starts.push([{ x: q.y, fraction: 0.9 * q.V }, { x: st.trial, fraction: most(st.trial, yV, 0.5) }]);
      starts.push([{ x: q.y, fraction: q.V }]);
    }
    starts.push([{ x: st.trial, fraction: most(st.trial, z.map(() => 0), 0.9) }]);
    const bT = most(st.trial, z.map(() => 0), 0.5);
    starts.push([{ x: st.trial, fraction: bT }, { x: y0, fraction: most(y0, st.trial.map(v => v * bT), 0.3) }]);
    const m = minimizedCore(sys, z, T, P, starts, what);
    if (m) return m;
  }
  throw fail("NO_CONVERGENCE", `${what}: the feed is not stable as one phase (tangent-plane distance ${st.tm.toFixed(4)}), but no stable split into two or three phases was found.`, { z, T, P, tm: st.tm });
}

/**
 * A two-phase split r = { V, x, y } of an equation of state, settled: the tangent-plane test of its phase x (at a
 * converged split both phases share one tangent plane, so one test decides; any negative distance counts, whatever the
 * trial phase); stable, it is the result; unstable, three phases from x, y and the trial phase (threeEos), whose
 * reference liquid is tested once more (checkedThree). Null when the three-phase iteration falls back to the same or
 * another unstable two-phase state (the caller tries other starts).
 */
function settle(sys, z, T, P, r, ctx, what) {
  const sx = phaseTest(sys, T, P, [r.x, r.y]);
  if (sx.stable) return eosCore(sys, T, P, [{ x: r.x, fraction: 1 - r.V }, { x: r.y, fraction: r.V }], r.iterations, what);
  const KV = r.x.map((v, i) => Math.max(r.y[i], 1e-300) / Math.max(v, 1e-300));
  const KL2 = r.x.map((v, i) => Math.max(sx.trial[i], 1e-300) / Math.max(v, 1e-300));
  let r3 = null;
  try { r3 = threeEos(sys, z, T, P, KV, KL2, ctx); } catch (e) { if (!(e && e.code === "NO_CONVERGENCE")) throw e; }
  if (!r3) return null;
  if (r3.liquid2) return checkedThree(sys, z, T, P, r3, what, r.iterations);
  // the iteration ended with two phases (one fraction went to zero): kept if they are stable
  const q = { V: r3.V, x: r3.x, y: r3.y, iterations: r.iterations + r3.iterations };
  if (!(q.V > 0 && q.V < 1) || !phaseTest(sys, T, P, [q.x, q.y]).stable) return null;
  return eosCore(sys, T, P, [{ x: q.x, fraction: 1 - q.V }, { x: q.y, fraction: q.V }], q.iterations, what);
}

/**
 * Two phases of an equation of state, each at its root of lower Gibbs energy (lnPhiMinG), by successive substitution on
 * K_i = phi_i(x) / phi_i(w) with the Rachford-Rice equation and the dominant-eigenvalue acceleration; the balance closes
 * exactly. For a three-phase iteration that ends with one fraction near zero (below 1e-8), whose estimate closes the
 * balance only to its tolerance: the two phases that remain, solved as two. Returns { V, x, y } (y the phase of
 * fraction V) or null.
 */
function splitTwoMinG(sys, z, T, P, K) {
  const n = z.length;
  let prev = null;
  for (let it = 1; it <= MAX_IT; it++) {
    const V = rachfordRice(z, K);
    if (!(V > 0 && V < 1)) return null;
    const { x, y } = phaseCompositions(z, K, V);
    const a = lnPhiMinG(sys.eos, T, P, x).lnPhi, b = lnPhiMinG(sys.eos, T, P, y).lnPhi;
    const Kn = a.map((v, i) => Math.exp(v - b[i]));
    const step = Kn.map((v, i) => Math.log(v / K[i]));
    let d = 0, triv = 0;
    for (let i = 0; i < n; i++) if (z[i] > 0) { d = Math.max(d, Math.abs(step[i])); triv += Math.log(Kn[i]) ** 2; }
    if (triv < 1e-10) return null;
    if (d < K_TOL) { const Vf = rachfordRice(z, Kn); return { V: Vf, ...phaseCompositions(z, Kn, Vf), iterations: it }; }
    if (prev && it % 5 === 0) {
      const lam = step.reduce((q, v, i) => q + (z[i] > 0 ? v * prev[i] : 0), 0) / prev.reduce((q, v, i) => q + (z[i] > 0 ? v * v : 0), 0);
      if (lam > 0 && lam < 0.98) { const f = lam / (1 - lam); for (let i = 0; i < n; i++) Kn[i] *= Math.exp(f * step[i]); }
    }
    prev = step;
    K = Kn;
  }
  return null;
}

/**
 * Two or three phases of an equation of state by minimizing the Gibbs energy over their mole numbers (M. L. Michelsen,
 * The isothermal flash problem. Part II. Phase-split calculation, Fluid Phase Equilib. 9 (1982) 21-40, section 4;
 * open description: the thermo library, thermo.flash.flash_utils.minimize_gibbs_NP_transformed, MIT; as minimizeLL
 * does for two liquids of an activity model). Unknowns: the moles n_j of every phase but the last (per mole of feed);
 * the last is z - sum n_j. G/RT = sum_j sum_i n_ji (ln x_ji + ln phi_ji), each phase at its root of lower Gibbs energy
 * (lnPhiMinG); dG/dn_ji = mu_ji - mu_last,i, zero where the fugacities are equal. Newton's method on the gradient, the
 * Hessian by differences and shifted (Levenberg) until the step goes downhill, the step kept inside the bounds, an
 * Armijo line search on G: G only decreases, so the iteration cannot fall back onto one phase from a start that lowers
 * G. Used only where successive substitution and Newton's method fail or end on an unstable state. start: the phases
 * other than the last, [{ x, fraction }] (one or two; their moles fraction * x, scaled down until the rest of the feed,
 * the last phase, is positive). Returns [{ x, fraction }] (all phases) with the gradient below 1e-9, or null.
 */
function minimizeEos(sys, z, T, P, start) {
  const n = z.length, k = start.length + 1, on = z.map(v => v > 0);
  const idx = [...Array(n).keys()].filter(i => on[i]);
  const mu = x => { const f = lnPhiMinG(sys.eos, T, P, x).lnPhi; return x.map((v, i) => (on[i] ? Math.log(v) + f[i] : 0)); };
  const unpack = v => { // v: (k - 1) x n moles; the last phase is the rest of the feed
    const N = [];
    for (let j = 0; j < k - 1; j++) N.push(v.slice(j * n, (j + 1) * n));
    N.push(z.map((zi, i) => zi - N.reduce((a, q) => a + q[i], 0)));
    return N;
  };
  const inside = v => unpack(v).every(q => q.every((m, i) => !on[i] || m > 0));
  const G = v => {
    const N = unpack(v), mus = N.map(q => { const t = q.reduce((a, b) => a + b, 0); return mu(q.map(m => m / t)); });
    let g = 0;
    N.forEach((q, j) => q.forEach((m, i) => { if (on[i]) g += m * mus[j][i]; }));
    const grad = new Array((k - 1) * n).fill(0);
    for (let j = 0; j < k - 1; j++) for (const i of idx) grad[j * n + i] = mus[j][i] - mus[k - 1][i];
    return { g, grad };
  };
  const free = [];
  for (let j = 0; j < k - 1; j++) for (const i of idx) free.push(j * n + i);
  let v = new Array((k - 1) * n).fill(0);
  start.forEach((p, j) => p.x.forEach((xi, i) => { v[j * n + i] = on[i] ? Math.max(p.fraction * xi, 1e-12 * z[i]) : 0; }));
  // keep the last phase inside: scale the free phases down if they take more than the feed
  for (let t = 0; t < 60 && !inside(v); t++) v = v.map(q => q * 0.9);
  if (!inside(v)) return null;
  let r = G(v);
  if (!Number.isFinite(r.g)) return null;
  const gnorm = q => free.reduce((a, j) => Math.max(a, Math.abs(q.grad[j])), 0);
  for (let it = 1; it <= 200 && gnorm(r) >= 1e-12; it++) {
    const H = free.map(j => {
      const h = 1e-7 * Math.max(v[j], 1e-12), vp = v.slice();
      vp[j] += h;
      if (!inside(vp)) { vp[j] -= 2 * h; }
      const gp = G(vp).grad, sgn = vp[j] > v[j] ? 1 : -1;
      return free.map(i => sgn * (gp[i] - r.grad[i]) / h);
    });
    const gr = free.map(j => r.grad[j]);
    let d = null;
    for (let t = 0, m = 0; t < 40; t++, m = m ? m * 10 : 1e-8 * Math.max(...H.map((row, i) => Math.abs(row[i])))) {
      const A = H.map((row, i) => row.map((q, j) => 0.5 * (q + H[j][i]) + (i === j ? m : 0)));
      const dd = solveLinear(A, gr.map(q => -q));
      if (dd && dd.every(Number.isFinite) && dd.reduce((a, q, i) => a + q * gr[i], 0) < 0) { d = dd; break; }
    }
    if (!d) break;
    const step = new Array(v.length).fill(0);
    free.forEach((j, q) => { step[j] = d[q]; });
    let a = 1;
    for (let q = 0; q < 60 && !inside(v.map((x, i) => x + a * step[i])); q++) a /= 2;
    const slope = free.reduce((q, j) => q + step[j] * r.grad[j], 0);
    let next = null;
    for (let q = 0; q < 50; q++, a /= 2) {
      const vn = v.map((x, i) => x + a * step[i]);
      if (!inside(vn)) continue;
      const rn = G(vn);
      if (rn.g <= r.g + 1e-4 * a * slope) { next = [vn, rn]; break; }
    }
    if (!next) break;
    [v, r] = next;
  }
  if (!(gnorm(r) < 1e-9)) return null;
  return unpack(v).map(q => { const t = q.reduce((a, b) => a + b, 0); return { x: q.map(m => m / t), fraction: t }; });
}

/**
 * The tangent-plane test of a state of an equation of state, phases xs (compositions, two or three). The test from one
 * phase decides in principle (the phases share one tangent plane), but its starting trial phases (near-pure components
 * and Wilson's from that composition) can miss a phase: a vapour of two liquids, found 2026-12-03 on water + ethanol +
 * cyclohexane with PR + gE (MHV1) at 339-341 K, where two liquids from warm-started K-values passed the test of the
 * first liquid. So the first phase is tested, and the others too when the state has no vapour-like phase or three
 * phases; a vapour + liquid split keeps one test (its liquid's starts include Wilson's vapour). Returns the most
 * negative result ({ stable, tm, trial }).
 */
function phaseTest(sys, T, P, xs) {
  const fs = xs.map(x => lnPhiMinG(sys.eos, T, P, x));
  const anyVap = fs.some(f => f.state.pip < 1);
  const which = xs.length === 2 && anyVap ? [0] : xs.map((_, k) => k);
  let worst = null;
  for (const k of which) {
    const st = tpdStability(sys.eos, T, P, xs[k], fs[k].root.startsWith("vapour") ? "vapour" : "liquid");
    if (!worst || st.tm < worst.tm) worst = st;
  }
  return worst;
}

/** Is the state (phases [{ x, fraction }], two or three) stable (phaseTest)? */
const stableState = (sys, T, P, phases) => phaseTest(sys, T, P, phases.map(p => p.x));

/**
 * The Gibbs minimum from several starts (minimizeEos), kept only when stable: the fallback of tpEos where the
 * substitution's states are not stable. starts: [[{ x, fraction }]], each the phases other than the last (the rest of
 * the feed). Returns a named core or null.
 */
function minimizedCore(sys, z, T, P, starts, what) {
  let best = null;
  for (const st of starts) {
    if (!st || st.some(p => !(p.fraction > 0) || !p.x.every(Number.isFinite))) continue;
    let m = null;
    try { m = minimizeEos(sys, z, T, P, st); } catch (e) { if (!(e && (e.code === "NO_CONVERGENCE" || e.code === "OUT_OF_RANGE"))) throw e; }
    if (!m) continue;
    const kept = m.filter(p => p.fraction > 1e-12);
    if (kept.length < 2) continue;
    const g = kept.reduce((a, p) => { const f = lnPhiMinG(sys.eos, T, P, p.x).lnPhi; return a + p.fraction * p.x.reduce((q, v, i) => q + (v > 0 ? v * (Math.log(v) + f[i]) : 0), 0); }, 0);
    if (best && g >= best.g) continue;
    if (!stableState(sys, T, P, kept).stable) continue;
    best = { g, kept };
  }
  return best ? eosCore(sys, T, P, best.kept, 0, what) : null;
}

/** A three-phase result of an equation of state: its reference liquid tested once more (a fourth phase is refused), then named. */
function checkedThree(sys, z, T, P, r3, what, it0 = 0) {
  const s1 = phaseTest(sys, T, P, [r3.x, r3.y, r3.liquid2.x]);
  if (!s1.stable) {
    const near = [r3.x, r3.y, r3.liquid2.x].some(w => w.reduce((a, v, i) => a + (v > 0 && s1.trial[i] > 0 ? Math.log(s1.trial[i] / v) ** 2 : 0), 0) < 1e-4);
    if (!near) {
      // the three phases found are not the Gibbs minimum, or a fourth phase forms: the minimum from the three phases
      // with the trial phase in place of each in turn (minimizedCore); refused only if none is stable
      const ph = [{ x: r3.x, fraction: 1 - r3.V - r3.liquid2.fraction }, { x: r3.y, fraction: r3.V }, { x: r3.liquid2.x, fraction: r3.liquid2.fraction }];
      // the trial phase in place of each phase k: the trial and one other phase given, the third the rest of the feed
      const starts = ph.map((p, k) => {
        const other = ph[(k + 1) % 3];
        const cap = Math.min(...z.map((v, i) => (s1.trial[i] > 1e-300 ? (v - other.fraction * other.x[i]) / s1.trial[i] : Infinity)));
        return [{ x: other.x, fraction: other.fraction }, { x: s1.trial, fraction: Math.max(Math.min(p.fraction, 0.5 * cap), 1e-6) }];
      });
      const m = minimizedCore(sys, z, T, P, starts, what);
      if (m) return m;
      throw fail("PHASE_SPLIT", `${what}: even with a vapour and two liquids a further phase would form (tangent-plane distance ${s1.tm.toFixed(4)}); more than three phases are not supported.`, { z, T, P });
    }
  }
  const b2 = r3.liquid2.fraction, bV = r3.V;
  const ph = [{ x: r3.x, fraction: 1 - bV - b2 }, { x: r3.y, fraction: bV }, { x: r3.liquid2.x, fraction: b2 }];
  const small = ph.filter(p => p.fraction < 1e-8);
  if (small.length === 1) {
    const [A, B] = ph.filter(p => p !== small[0]);
    const two = splitTwoMinG(sys, z, T, P, A.x.map((v, i) => Math.max(B.x[i], 1e-300) / Math.max(v, 1e-300)));
    if (two) return eosCore(sys, T, P, [{ x: two.x, fraction: 1 - two.V }, { x: two.y, fraction: two.V }], it0 + r3.iterations + two.iterations, what);
  }
  return eosCore(sys, T, P, ph, it0 + r3.iterations, what);
}

/**
 * Isothermal flash, no enthalpy: { V, x, y, single: "liquid"|"vapour"|null, iterations }.
 * Throws PHASE_SPLIT when the liquid is not stable as one liquid.
 * ctx (optional, for loops over T or P): ctx.K warm-starts the K-values and is updated with
 * the converged ones; ctx.check = false skips the liquid tangent-plane test (the caller
 * then tests the final result).
 */
function tpCore(sys, z, T, P, ctx = {}) {
  const what = `${sys.model} flash at ${T.toFixed(2)} K and ${P.toPrecision(6)} kPa`;
  const check = ctx.check !== false;
  if (isEos(sys)) return tpEos(sys, z, T, P, ctx, what, check);
  // activity models: compare P with the bubble pressure of the feed
  const bub = sys.equilibrium(z, T);
  if (P >= bub.P) {
    if (check && sys.n > 1) {
      const st = liquidTangentPlane(sys, z, T);
      if (!st.stable) return resolveSplit(sys, z, T, P, z, bub.y, bub.P, st, `${what}: the feed liquid`, ctx);
    }
    return { V: 0, x: z, y: bub.y, single: "liquid", iterations: 0 };
  }
  // Below the bubble pressure: split from warm K-values or from those of the bubble point.
  // A converged split with V >= 1 (the negative flash) means a superheated vapour; only when
  // the iteration does not converge does the dew pressure decide (it costs more).
  let r = null;
  for (const K0 of [ctx.K, z.map((zi, i) => bub.y[i] / Math.max(zi, 1e-300) * bub.P / P)]) {
    if (!K0) continue;
    try { r = splitActivity(sys, z, T, P, K0); } catch (e) { if (!(e && e.code === "NO_CONVERGENCE")) throw e; r = null; }
    if (r) break;
  }
  if (r && r.V >= 1) {
    if (!check) return { V: 1, x: r.x, y: z, single: "vapour", iterations: r.iterations };
    const v = checkedVapour(sys, z, T, P, r.x, r.iterations);
    if (!v.unstable) return v;
    // a liquid forms after all: split from the liquid of the tangent-plane test
    try { r = splitActivity(sys, z, T, P, z.map((zi, i) => Math.max(zi, 1e-300) / Math.max(v.unstable.trial[i], 1e-300))); } catch (e) { if (!(e && e.code === "NO_CONVERGENCE")) throw e; r = null; }
    if (r && r.V >= 1) r = null;
  }
  if ((!r || !(r.V > 0)) && hasNonvolatile(sys, z)) {
    // below the bubble pressure with a nonvolatile component (proposal 0009), which has no dew point: start the split
    // from the activity model's K-values at the feed, K = γ p_sat / P (found 2026-11-05: water with a trace of
    // terephthalic acid, Modified UNIFAC 2.0)
    // a split that converged to no vapour is a liquid at its bubble point (P a hair below it)
    if (r && !(r.V > 0)) return { V: 0, x: z, y: bub.y, single: "liquid", iterations: r.iterations };
    const g = sys.gammas(z, T), ps = sys.psat(T);
    let r2 = null;
    try { r2 = splitActivity(sys, z, T, P, z.map((_, i) => Math.max(g[i] * ps[i] / P, 1e-300))); } catch (e) { if (!(e && e.code === "NO_CONVERGENCE")) throw e; }
    if (r2 && !(r2.V > 0)) return { V: 0, x: z, y: bub.y, single: "liquid", iterations: r2.iterations };
    if (!r2) throw fail("NO_CONVERGENCE", `${sys.model} flash at ${T.toFixed(2)} K and ${P.toPrecision(6)} kPa: below the bubble pressure, but the vapour-liquid split did not converge (a nonvolatile component is present: no dew point to start from).`);
    r = r2;
  }
  if (!r || !(r.V > 0)) {
    const dew = dewP(sys, z, T);
    if (P <= dew.P) return { V: 1, x: dew.x, y: z, single: "vapour", iterations: 0 };
    // start between the bubble (V = 0) and dew (V = 1) points
    const w = Math.log(bub.P / P) / Math.log(bub.P / dew.P);
    const K = z.map((zi, i) => {
      const Kb = bub.y[i] / Math.max(zi, 1e-300) * bub.P / P, Kd = zi / Math.max(dew.x[i], 1e-300) * dew.P / P;
      return Math.exp((1 - w) * Math.log(Kb) + w * Math.log(Kd));
    });
    try { r = splitActivity(sys, z, T, P, K); } catch (e) {
      // no vapour-liquid split converges: perhaps the feed splits into two liquids
      if (!(e && e.code === "NO_CONVERGENCE" && check && sys.n > 1)) throw e;
      const st = liquidTangentPlane(sys, z, T);
      if (st.stable) throw e;
      return resolveSplit(sys, z, T, P, z, bub.y, bub.P, st, `${what}: the feed liquid`, ctx);
    }
  }
  if (check && sys.n > 1) {
    if (!(r.V > 0)) {
      // no vapour after all: the feed is a liquid, perhaps two
      const st = liquidTangentPlane(sys, z, T);
      if (!st.stable) return resolveSplit(sys, z, T, P, z, bub.y, bub.P, st, `${what}: the feed liquid`, ctx);
      return { V: 0, x: z, y: bub.y, single: "liquid", iterations: r.iterations };
    }
    const st = liquidTangentPlane(sys, r.x, T);
    if (!st.stable) return resolveSplit(sys, z, T, P, r.x, r.y, null, st, `${what}: the liquid of the vapour-liquid split`, ctx);
  }
  ctx.K = r.K;
  return { ...r, V: Math.min(Math.max(r.V, 0), 1), single: null };
}

// ------------------------------------------------------------------ enthalpy and results

/** Phase enthalpies (and entropies, when asked) and the totals; null (with a note) when enthalpy is not available. */
function withEnthalpy(sys, core, T, P, entropy = false) {
  const notes = [];
  const phases = [];
  let H = 0, S = 0, available = true;
  const add = (type, fraction, comp) => {
    let h = null, s = null;
    try {
      const st = sys.phase(type, T, P, comp, entropy ? { entropy: true } : undefined);
      h = st.h_J_mol; s = entropy ? st.s_J_molK : null;
      notes.push(...st.warnings.filter(w => !notes.includes(w)));
    } catch (e) {
      if (e && e.code === "NOT_AVAILABLE") { available = false; if (!notes.includes(e.message)) notes.push(e.message); } else throw e;
    }
    phases.push({ type, fraction, composition: comp, h_J_mol: h, ...(entropy ? { s_J_molK: s } : {}) });
    if (h !== null) H += fraction * h;
    if (s !== null) S += fraction * s;
  };
  if (core.single === "liquid") add("liquid", 1, core.x);
  else if (core.single === "vapour") add("vapour", 1, core.y);
  else {
    const f2 = core.liquid2 ? core.liquid2.fraction : 0;
    if (core.V > 0 || !core.liquid2) add("vapour", core.V, core.y);
    add("liquid", 1 - core.V - f2, core.x);
    if (core.liquid2) add("liquid", f2, core.liquid2.x);
    if (core.labels) phases.filter(p => p.type === "liquid").forEach((p, k) => { p.label = core.labels[k]; });
  }
  // the names of the phases (the maintainer, 2026-12-03: "liquid 1, liquid 2 and vapour"): "vapour", and "liquid", or
  // "liquid 1" and "liquid 2" when there are two liquids
  const liquids = phases.filter(p => p.type === "liquid");
  for (const p of phases) p.name = p.type === "vapour" ? "vapour" : liquids.length === 2 ? `liquid ${liquids.indexOf(p) + 1}` : "liquid";
  return { phases, H: available ? H : null, S: available && entropy ? S : null, notes };
}

function sourcesOf(sys) {
  const out = [];
  for (const p of [...(sys.info.pairs ?? []), ...(sys.info.vapourPairs ?? [])]) {
    out.push({ pair: p.pair, set: p.set ?? null, tier: p.tier, source: p.source ?? null, source_ids: p.source_ids ?? [] });
  }
  return out;
}

function result(sys, spec, z, T, P, core, extra = {}, entropy = false) {
  const e = withEnthalpy(sys, core, T, P, entropy || spec === "PS");
  // mass balance check
  const V = core.single === "vapour" ? 1 : core.single === "liquid" ? 0 : core.V;
  if (core.single === null) {
    const err = z.reduce((m, zi, i) => Math.max(m, Math.abs(e.phases.reduce((a, ph) => a + ph.fraction * ph.composition[i], 0) - zi)), 0);
    if (err > 1e-10) throw fail("NO_CONVERGENCE", `${sys.model} flash: the mass balance does not close (${err.toExponential(2)}).`, { z, T, P });
  }
  // the evidence behind two liquids (proposal 0019, section 3), and Wilson refused inside a measured split (section 4)
  const liq = e.phases.filter(ph => ph.type === "liquid");
  const two = liq.length === 2 && sys.ids ? twoLiquidStatements(sys, liq[0].composition, liq[1].composition, T, P) : [];
  if (sys.model === "WILSON") for (const ph of liq) refuseWilsonInsideMeasuredSplit(sys, ph.composition, T);
  // an equation of state with the classical (van der Waals) mixing rule and two liquids: computed, with the method
  // guide's caution (rule 7; the maintainer, 2026-12-03, proposal 0030, decision 1)
  const classical = isEos(sys) && liq.length === 2 && sys.info?.mixing !== "MHV1"
    ? [`${sys.model} with the classical mixing rule (k_ij) predicts two liquids here; the classical rule is not reliable for the compositions of two liquids (docs/METHOD_SELECTION.md, rule 7). For water with hydrocarbons or a gas with a polar liquid, ${sys.model} + gE (MHV1) with an NRTL pair fitted to liquid-liquid data is the better choice.`] : [];
  const warnings = [...new Set([...(sys.warnings ? sys.warnings(T, P) : []), ...e.notes, ...two.map(t => t.message), ...classical])];
  return {
    spec, T, P, VF: V, H_J_mol: e.H, ...(e.S !== null ? { S_J_molK: e.S } : {}), phases: e.phases,
    iterations: core.iterations, warnings, sources: sourcesOf(sys), ...(two.length ? { two_liquids: two } : {}), ...extra,
  };
}

// ------------------------------------------------------------------ the flash

// bubble and dew points of the feed; null (before the dew point, which costs more) when
// `splits` says that the feed at its bubble point splits into two liquids
// a nonvolatile component in the feed (proposal 0009): no dew point, so no bracket; the vapour-fraction search is used
// (found 2026-11-05: water with a trace of terephthalic acid at a given T and VF refused with the dew point's error)
const hasNonvolatile = (sys, z) => Boolean(sys.nonvolatile?.some((v, i) => v && z[i] > 0));
function pressureBubbleDew(sys, z, T, splits = () => false, VF = null) {
  // an equation of state at VF 0 or 1: only the saturation point asked for, as temperatureBubbleDew
  if (isEos(sys) && (VF === 0 || VF === 1) && !hasNonvolatile(sys, z)) {
    if (VF === 0) { const b = eosBubbleP(sys, z, T); return { Pb: b.P, Pd: b.P, yb: b.y, xd: null }; }
    const d = eosDewP(sys, z, T);
    return { Pb: d.P, Pd: d.P, yb: null, xd: d.x };
  }
  const b = isEos(sys) ? eosBubbleP(sys, z, T) : { ...sys.equilibrium(z, T) };
  if (splits(T) || hasNonvolatile(sys, z)) return null;
  const d = isEos(sys) ? eosDewP(sys, z, T) : dewP(sys, z, T);
  return { Pb: b.P, Pd: d.P, yb: b.y, xd: d.x };
}
function temperatureBubbleDew(sys, z, P, splits = () => false, VF = null) {
  // an equation of state at VF 0 or 1: only the saturation point asked for (the answer is that point whatever the
  // other is). The other one can fail where this one exists: a vapour of light gases whose bubble-point search stops
  // on a split liquid far below (decision 2026-12-11-03); the boundary search taken then lands up to about 1e-5 K off
  // the dew point (the tangent-plane threshold, searchSpec), and a column's vapour distillate with it
  if (isEos(sys) && (VF === 0 || VF === 1) && !hasNonvolatile(sys, z)) {
    if (VF === 0) { const b = eosBubbleT(sys, z, P); return { Tb: b.T, Td: b.T, yb: b.y, xd: null }; }
    const d = eosDewT(sys, z, P);
    return { Tb: d.T, Td: d.T, yb: null, xd: d.x };
  }
  const b = isEos(sys) ? eosBubbleT(sys, z, P) : bubbleTCore(sys, z, P);
  if (splits(b.T) || hasNonvolatile(sys, z)) return null;
  const d = isEos(sys) ? eosDewT(sys, z, P) : dewT(sys, z, P);
  return { Tb: b.T, Td: d.T, yb: b.y, xd: d.x };
}
const single = (type, z) => ({ V: type === "vapour" ? 1 : 0, x: z, y: z, single: type, iterations: 0 });
/** The first bubble (VF = 0) or drop (VF = 1) at the solution, for the result. */
const incipient = (VF, bd) => (VF === 0 ? { type: "vapour", composition: bd.yb } : VF === 1 ? { type: "liquid", composition: bd.xd } : null);

/**
 * P-VF flash with an equation of state when the feed has no single-liquid bubble point: T-P flashes
 * stepping down from the dew point until the vapour fraction falls below VF, then Brent on V(T) = VF.
 * The liquid at the solution is checked for a second liquid; if it splits, the bubble-point error
 * (`why`) is not an artefact and is thrown with the solution's own split.
 */
function eosVfFromDew(sys, z, P, VF, why) {
  const Td = eosDewT(sys, z, P).T;
  const V = Tq => { const c = tpCore(sys, z, Tq, P); return c.single === "vapour" ? 1 : c.single === "liquid" ? 0 : c.V; };
  let a = Td, b = Td, step = 1;
  for (let k = 0; ; k++) {
    b = Math.max(a - step, T_FLOOR);
    if (V(b) <= VF) break;
    if (b === T_FLOOR || k >= 200) throw why;
    a = b; step *= 1.3;
  }
  const T = brent(Tq => V(Tq) - VF, b, a, { xtol: 1e-9 });
  const core = tpCore(sys, z, T, P);
  // V(T) can jump across VF (a binary's three-phase temperature): null, and the caller's search finds it
  if (!(Math.abs((core.single === "vapour" ? 1 : core.single === "liquid" ? 0 : core.V) - VF) < 1e-6)) return null;
  return { T, core };
}

/** Enthalpy (J/mol) and, when asked, entropy (J/(mol K)) of the feed z flashed at T, P; throws NOT_AVAILABLE as phase() does. */
function enthalpyAt(sys, z, T, P, ctx = {}, entropy = false) {
  const core = tpCore(sys, z, T, P, ctx);
  const r = withEnthalpy(sys, core, T, P, entropy);
  if (r.H === null) throw fail("NOT_AVAILABLE", r.notes[0] ?? `${sys.model}: enthalpy not available.`);
  return { H: r.H, S: r.S, core };
}

/** Bracket a root of f (increasing in T) by stepping from T0 in direction dir. */
function stepBracket(f, T0, dir, limit, step = 5) {
  let a = T0, fa = f(a);
  for (let k = 0; k < 60; k++) {
    let b = dir > 0 ? Math.min(a + step, limit) : Math.max(a - step, limit), fb;
    // a correlation's range can end between a and b (a liquid heat capacity at the melting point):
    // step back towards a, and fail with the range error only at the edge of the range
    for (let tries = 0; ; tries++) {
      try { fb = f(b); break; } catch (e) {
        if (!(e && e.code === "OUT_OF_RANGE") || tries >= 40 || Math.abs(b - a) < 1e-6) throw e;
        b = (a + b) / 2;
        step = Math.abs(b - a);
      }
    }
    if (fa * fb <= 0) return dir > 0 ? [a, b] : [b, a];
    if (b === limit) break;
    a = b; fa = fb; step *= 1.6;
  }
  return null;
}

/** True when every component of z is nonvolatile (proposal 0009, step 5): the feed never evaporates. */
const onlyNonvolatile = (sys, z) => Boolean(sys.nonvolatile) && z.every((zi, i) => !(zi > 1e-10) || sys.nonvolatile[i]);

const T_FLOOR = 30, T_CEIL = 2000; // K: limits of the temperature search of a P-H flash

// ------------------------------------------------------------------ specifications across two liquids

/** Activity models can resolve two liquids (splitThree), with the acid chemical theory too (vapourLnK). */
const canThree = sys => sys.n >= 2 && (isEos(sys) || !!vapourLnK(sys));
/** A dry gas in a system with Henry's law: every component present is a gas that would dissolve in water, and there is no water. */
const onlyHenryGases = (sys, z) => Boolean(sys.henry?.some(Boolean)) && z.every((zi, i) => !(zi > 0) || sys.henry[i]);
const isSplitError = e => e && e.code === "PHASE_SPLIT";

/**
 * A binary at given P has its vapour and two liquids at one temperature only (at given T, at one
 * pressure only; Gibbs' phase rule), where the flash jumps from two liquids to vapour + liquid.
 * From the two sides of the jump, A and B: the liquids of the two-liquid side, the vapour of the
 * other, and the fractions from the mass balance and the specification row . beta = rhs (the
 * lever rule of three phases). Returns a core, or null if the sides are not of that kind.
 */
function threeFromSides(sys, z, A, B, row, rhs) {
  if (sys.n !== 2) return null;
  const LL = [A, B].find(c => c.liquid2 && !(c.V > 0));
  const VL = [A, B].find(c => !c.liquid2 && (c.single === "vapour" || (c.single === null && c.V > 0)));
  if (!LL || !VL) return null;
  const xa = LL.x, xb = LL.liquid2.x, y = VL.single === "vapour" ? z : VL.y;
  const M = [[1, 1, 1], [xa[0], xb[0], y[0]], row(xa, xb, y)], b = [1, z[0], rhs];
  const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(M);
  if (!(Math.abs(D) > 0)) return null;
  const beta = [0, 1, 2].map(k => det(M.map((r, i) => r.map((v, j) => (j === k ? b[i] : v)))) / D);
  if (beta.some(v => !(v > -1e-12))) return null;
  const [, fb, V] = beta.map(v => Math.max(v, 0));
  return { V, x: xa, y, liquid2: { fraction: fb, x: xb }, labels: [richLabel(sys, xa), richLabel(sys, xb)], single: null, iterations: A.iterations + B.iterations };
}

/**
 * The three-phase point of a binary with an equation of state (proposal 0030, section 3), from the two sides of the jump
 * (cores a and b: two liquids on one side, vapour + liquid on the other): Newton's method on the equal fugacities of the
 * two liquids and the vapour, ln(w_i phi_i(w)) of liquid 1 and liquid 2 each equal to the vapour's (four equations),
 * in four unknowns: T (at given P) or ln P (at given T), and the first component's mole fraction in each phase. The
 * liquids at the cubic's liquid root and the vapour at its vapour root (near a pure component's saturation, a liquid
 * and its vapour can have nearly the same composition, where the root of lower Gibbs energy cannot tell them apart).
 * Jacobian by differences, steps halved until the residual falls. Returns { T, P, LL, VL } (cores of the two sides at
 * the point) or null.
 */
function eosThreePoint(sys, z, a, b, mid, alongT) {
  const LL = [a, b].find(c => c.liquid2 && !(c.V > 0));
  const VL = [a, b].find(c => !c.liquid2 && (c.single === "vapour" || (c.single === null && c.V > 0)));
  if (!LL || !VL) return null;
  const k = sys.n === 2 ? 0 : null;
  if (k === null) return null;
  const eos = sys.eos;
  const at = u => (alongT ? { T: u[0], P: mid.P } : { T: mid.T, P: Math.exp(u[0]) });
  const lnf = (T, P, q, root) => { const w = [q, 1 - q]; const ph = eos.state(T, P, w, root).lnPhi; return w.map((v, i) => Math.log(v) + ph[i]); };
  const F = u => {
    if (!(u[1] > 0 && u[1] < 1 && u[2] > 0 && u[2] < 1 && u[3] > 0 && u[3] < 1)) return null;
    const { T, P } = at(u);
    try {
      const f1 = lnf(T, P, u[1], "liquid"), f2 = lnf(T, P, u[2], "liquid"), fv = lnf(T, P, u[3], "vapour");
      const r = [f1[0] - fv[0], f1[1] - fv[1], f2[0] - fv[0], f2[1] - fv[1]];
      return r.every(Number.isFinite) ? r : null;
    } catch (e) { if (e && (e.code === "NO_CONVERGENCE" || e.code === "OUT_OF_RANGE")) return null; throw e; }
  };
  const y = VL.single === "vapour" ? VL.y : VL.y;
  let u = [alongT ? mid.T : Math.log(mid.P), LL.x[k], LL.liquid2.x[k], y[k]];
  let r = F(u);
  if (!r) return null;
  const norm = q => Math.max(...q.map(Math.abs));
  for (let it = 0; it < 50 && norm(r) > 1e-12; it++) {
    const J = Array.from({ length: 4 }, () => new Array(4).fill(0));
    for (let j = 0; j < 4; j++) {
      const h = 1e-7 * Math.max(1e-3, Math.abs(u[j]));
      const up = u.slice(); up[j] += h;
      const rp = F(up);
      if (!rp) return null;
      for (let i = 0; i < 4; i++) J[i][j] = (rp[i] - r[i]) / h;
    }
    const d = solveLinear(J, r.map(v => -v));
    if (!d) return null;
    let t = 1, next = null;
    for (let h = 0; h < 30; h++, t /= 2) {
      const un = u.map((v, i) => v + t * d[i]);
      const rn = F(un);
      if (rn && norm(rn) < norm(r)) { next = [un, rn]; break; }
    }
    if (!next) break;
    [u, r] = next;
  }
  if (!(norm(r) < 1e-10)) return null;
  // the vapour must differ from both liquids (not a trivial point)
  if (Math.abs(u[3] - u[1]) < 1e-8 || Math.abs(u[3] - u[2]) < 1e-8) return null;
  const { T, P } = at(u);
  const two = q => [q, 1 - q];
  // the two sides at the point, their fractions by the lever rule on the exact compositions
  const ll = { V: 0, x: two(u[1]), y: null, liquid2: { fraction: (z[k] - u[1]) / (u[2] - u[1]), x: two(u[2]) }, single: null, iterations: LL.iterations, labels: LL.labels };
  const xl = VL.single === "vapour" ? null : (Math.abs(VL.x[k] - u[1]) < Math.abs(VL.x[k] - u[2]) ? u[1] : u[2]);
  const lv = VL.single === "vapour" ? { V: 1, x: VL.x, y: z.slice(), single: "vapour", iterations: VL.iterations }
    : { V: (z[k] - xl) / (u[3] - xl), x: two(xl), y: two(u[3]), single: null, iterations: VL.iterations };
  if (!(ll.liquid2.fraction > 0 && ll.liquid2.fraction < 1)) ll.liquid2.fraction = Math.min(Math.max(ll.liquid2.fraction, 0), 1);
  return { T, P, LL: ll, VL: lv };
}

/**
 * Solve value(state) = target, where value does not decrease with s (s = T, or ln P at given
 * T), with fully checked T-P flashes (two liquids resolved): a bracket stepped out from s0,
 * then Brent's method. Where the value jumps over the target (a binary's three-phase point),
 * the three phases from the two sides of the jump (threeFromSides; o.row gives the
 * specification row at that point), or, for VF = 0 and 1, the side on the boundary (o.side).
 */
function searchSpec(sys, z, o) {
  const ctx = {}, memo = new Map();
  const ev = s => {
    if (memo.has(s)) return memo.get(s);
    const { T, P } = o.at(s);
    const core = tpCore(sys, z, T, P, ctx);
    const r = { T, P, core, v: o.value(core, T, P) };
    memo.set(s, r);
    return r;
  };
  const f = s => ev(s).v - o.target;
  const f0 = f(o.s0);
  const dir = f0 < 0 ? 1 : -1;
  const br = f0 === 0 ? [o.s0, o.s0] : stepBracket(f, o.s0, dir, dir > 0 ? o.sMax : o.sMin, o.step);
  if (!br) throw failRange("OUT_OF_RANGE", `${o.what}: no solution in the range searched.`, { z });
  let [lo, hi] = br;
  // Where the two liquids of the feed start to boil, found directly (a smooth equation) rather
  // than by bisection. For a binary the flash jumps there (vapour + two liquids at one point);
  // the two ends of the jump are the two liquids of the feed and the vapour with the liquid
  // that remains. With more components the vapour fraction grows from 0 there.
  const tp = lo < hi ? boilingOfLiquids(sys, z, o, ev(lo).core, ev(hi).core, lo, hi) : null;
  if (tp) {
    const { s: s3, T, P, ll, y3 } = tp;
    const LLc = ll.beta > 0 && ll.beta < 1 ? llCore(sys, ll, ll.iterations) : null;
    if (LLc && tp.binary) {
      const VLc = vapourEnd(z, ll, y3);
      if (VLc) {
        const ends = [{ T, P, core: LLc, v: o.value(LLc, T, P) }, { T, P, core: VLc, v: o.value(VLc, T, P) }];
        const [A, B] = o.alongT ? ends : ends.reverse();
        if (A.v <= o.target && o.target <= B.v) {
          if (o.side) return o.side(A, B);
          const r = o.row(T, P);
          const three = threeFromSides(sys, z, LLc, VLc, r.row, r.rhs);
          if (three) return { T, P, core: three, v: o.target };
        } else if (o.target < A.v) hi = s3 - o.eps;
        else lo = s3 + o.eps;
      }
    } else if (LLc) {
      if (o.side && o.vf === 0) return { T, P, core: LLc, incipient: { type: "vapour", composition: y3 } };
      if (!o.side) {
        const v = o.value(LLc, T, P);
        memo.set(s3, { T, P, core: LLc, v });
        // the two liquids lie on the low side of s3 along T, on the high side along ln P
        if ((v - o.target) * (o.alongT ? 1 : -1) >= 0) { if (o.alongT) hi = s3; else lo = s3; } else if (o.alongT) lo = s3; else hi = s3;
      }
    }
  }
  const s = lo === hi ? lo : brent(f, lo, hi, { xtol: o.xtol });
  const mid = ev(s);
  if (!o.side && Math.abs(mid.v - o.target) <= o.tol) return mid;
  const A = ev(s - 2 * o.xtol), B = ev(s + 2 * o.xtol);
  // an equation of state's binary: the three-phase point itself (below); near it the tangent-plane test's threshold
  // (-1e-6) leaves the jump of the search blurred by about 1e-5 K
  const ex = isEos(sys) && z.filter(v => v > 0).length === 2 ? eosThreePoint(sys, z, A.core, B.core, mid, o.alongT) : null;
  if (o.side) {
    if (ex) {
      const LLs = { T: ex.T, P: ex.P, core: ex.LL }, VLs = { T: ex.T, P: ex.P, core: ex.VL };
      const [A2, B2] = o.alongT ? [LLs, VLs] : [VLs, LLs];
      return { ...o.side(A2, B2), sides: [A2, B2] };
    }
    return { ...o.side(A, B), sides: [A, B] };
  }
  // an equation of state's binary: the three-phase point itself (equal fugacities in three phases, T or P unknown),
  // so the lever rule closes the balance exactly; the activity models have it from boilingOfLiquids
  const at = ex ? { ...mid, T: ex.T, P: ex.P } : mid;
  const r = o.row(at.T, at.P);
  const three = threeFromSides(sys, z, ex ? ex.LL : A.core, ex ? ex.VL : B.core, r.row, r.rhs);
  if (three) return { ...at, core: three };
  if (Math.abs(mid.v - o.target) <= o.looseTol) return mid; // a steep, continuous value
  throw fail("NO_CONVERGENCE", `${o.what}: the result jumps across the specification at ${mid.T.toFixed(4)} K and ${mid.P.toPrecision(6)} kPa, and no three-phase state explains the jump.`, { z });
}

/**
 * Where the two liquids of the feed start to boil, between the states a and b (one with two
 * liquids and no vapour, the other with vapour): at given T the pressure P3 = P_bub(x1) of the
 * liquids of the feed's split (s = ln P3); at given P the temperature where P3(T) = P (Brent's
 * method). Null otherwise, or when the liquid-liquid split fails on the way.
 */
function boilingOfLiquids(sys, z, o, a, b, lo, hi) {
  // activity models only (two liquids independent of P, their bubble pressure P3): with an equation of state the
  // search finds a binary's three-phase point by Brent's method on the jump, and threeFromSides splits the feed there
  if (!canThree(sys) || isEos(sys)) return null;
  const binary = z.filter(v => v > 0).length === 2;
  const isLL = c => !!c.liquid2 && !(c.V > 0);
  const hasV = c => c.single === "vapour" || (c.single === null && c.V > 0 && (!binary || !c.liquid2));
  const LL = isLL(a) ? a : isLL(b) ? b : null;
  if (!LL || !(hasV(a) || hasV(b))) return null;
  let K = LL.liquid2.x.map((v, i) => Math.max(v, 1e-300) / Math.max(LL.x[i], 1e-300));
  const at = T => {
    const ll = splitLL(sys, z, T, K.slice());
    if (!ll) throw fail("NO_CONVERGENCE", "no two liquids");
    K = ll.K;
    return { ll, e: sys.equilibrium(ll.x1, T) };
  };
  try {
    let s3;
    if (!o.alongT) {
      s3 = Math.log(at(o.at(lo).T).e.P);
      if (!(s3 > lo && s3 < hi)) return null;
    } else {
      const P = o.at(lo).P;
      s3 = brent(T => Math.log(at(T).e.P / P), lo, hi, { xtol: o.xtol });
    }
    const { T, P } = o.at(s3);
    const { ll, e } = at(T);
    return { s: s3, T, P, ll, y3: e.y, binary };
  } catch (e) {
    if (e && (e.code === "NO_CONVERGENCE" || e.code === "OUT_OF_RANGE")) return null;
    throw e;
  }
}

/** At a binary's three-phase point: the vapour y3 with the liquid that remains (lever rule). */
function vapourEnd(z, ll, y3) {
  const c = z.findIndex(v => v > 0);
  for (const xl of [ll.x1, ll.x2]) {
    const V = (z[c] - xl[c]) / (y3[c] - xl[c]);
    if (V > 1 + 1e-12) continue;
    if (V >= 1 - 1e-12) return { V: 1, x: xl, y: z, single: "vapour", iterations: 0 };
    if (V > 0) return { V, x: xl, y: y3, single: null, iterations: 0 };
  }
  return null;
}

/** The enthalpy (key "H", J/mol) or entropy (key "S", J/(mol K)) of a core, or NOT_AVAILABLE. */
function coreH(sys, core, T, P, key = "H") {
  const r = withEnthalpy(sys, core, T, P, key === "S");
  if (r.H === null) throw fail("NOT_AVAILABLE", r.notes[0] ?? `${sys.model}: enthalpy not available.`);
  return r[key];
}

/** The words of a P-H or P-S flash: the property, its value with its unit, and the phase-state field. */
function specWords(key, X) {
  return key === "S"
    ? { name: "P-S", prop: "entropy", val: `${X.toFixed(3)} J/(mol K)`, field: "s_J_molK", opts: { entropy: true } }
    : { name: "P-H", prop: "enthalpy", val: `${X.toFixed(1)} J/mol`, field: "h_J_mol", opts: undefined };
}

/** P-H (or P-S, key "S") flash with fully checked T-P flashes (two liquids resolved), from T0. */
function phSearch(sys, z, P, H, T0, key = "H") {
  const w = specWords(key, H);
  const val = (type, T, Pq, c) => sys.phase(type, T, Pq, c, w.opts)[w.field];
  const hRow = (T, Pq) => ({
    row: (xa, xb, y) => [val("liquid", T, Pq, xa), val("liquid", T, Pq, xb), val("vapour", T, Pq, y)],
    rhs: H,
  });
  const r = searchSpec(sys, z, {
    what: `${sys.model} ${w.name} flash at ${P.toPrecision(6)} kPa`, at: T => ({ T, P }), value: (c, T, Pq) => coreH(sys, c, T, Pq, key),
    target: H, s0: T0, sMin: T_FLOOR, sMax: T_CEIL, step: 5, xtol: 1e-9, eps: 1e-8, alongT: true,
    tol: key === "S" ? 1e-5 : 1e-3, looseTol: key === "S" ? 3e-3 : 1, row: hRow,
  });
  return [r.T, r.P, r.core];
}

/** Vapour-fraction flash with fully checked T-P flashes, along T (given P) or ln P (given T). */
function vfSearch(sys, z, VF, given, s0) {
  const alongT = given.P !== undefined;
  const at = alongT ? T => ({ T, P: given.P }) : u => ({ T: given.T, P: Math.exp(u) });
  const sign = alongT ? 1 : -1; // V rises with T and falls with P
  const vapourOf = c => (c.single === "vapour" ? z : c.y);
  const what = `${sys.model} flash at ${alongT ? given.P.toPrecision(6) + " kPa" : given.T.toFixed(2) + " K"}, VF = ${VF}`;
  const range = alongT ? { sMin: T_FLOOR, sMax: T_CEIL, step: 5, xtol: 1e-9, eps: 1e-8 } : { sMin: Math.log(1e-6), sMax: Math.log(1e6), step: 0.05, xtol: 1e-12, eps: 1e-10 };
  let o;
  if (VF === 0 || VF === 1) {
    // the boundary where the first bubble (VF = 0) or the last drop (VF = 1) appears
    const on = c => (VF === 0 ? c.single !== "liquid" && c.V > 1e-12 : c.single === "vapour" || c.V >= 1 - 1e-12);
    o = {
      value: c => (alongT ? (on(c) ? 1 : 0) : (on(c) ? 0 : 1)), target: 0.5,
      side: (A, B) => {
        const [lo, hi] = alongT ? [A, B] : [B, A]; // lo: the side without vapour (VF = 0) or with liquid
        if (VF === 0) return { ...lo, incipient: { type: "vapour", composition: vapourOf(hi.core) } };
        const L = lo.core;
        return { ...hi, incipient: { type: "liquid", composition: L.x, ...(L.liquid2 ? { composition2: L.liquid2.x } : {}) } };
      },
    };
  } else {
    o = { value: c => sign * c.V, target: sign * VF, tol: 1e-9, looseTol: 1e-6, row: () => ({ row: () => [0, 0, 1], rhs: VF }) };
  }
  return searchSpec(sys, z, { what, at, s0, alongT, vf: VF, ...range, ...o });
}


/**
 * P-H flash: [T, P, core]. Budget (decided on pull request #35): 20 ms for up to 5 components
 * (the T-P flash: 5 ms), since every heater, valve and column stage of a flowsheet runs one.
 *
 * From the bubble point of the feed at P: below its enthalpy, a liquid (Brent on the liquid
 * enthalpy, bracket stepped down). Above it, T-P flashes stepped up from the bubble point,
 * each warm-started from the previous K-values, until the enthalpy is passed; then Brent on T
 * inside that step (two-phase), or on the vapour enthalpy once the feed is all vapour. When
 * the two-phase region is a single temperature (a pure component, an azeotrope), the lever
 * rule between the bubble and dew enthalpies. Without a bubble point at that pressure (above
 * the highest two-phase pressure), T-P flashes stepped out from 300 K. The liquid of the
 * result is checked with the tangent-plane test.
 */
/**
 * eosBubbleT(sys, z, P, { stability: false }) remembered per system, pressure and composition: it is a pure function of
 * them (its warm start is local to one call), and a P-H or P-S flash along an exchanger's curve or a column's stage asks
 * the same feed's bubble point at every point. Where there is none (a hydrogen-rich gas at 7000 kPa), the failing
 * search was repeated each time; with a k_ij = a + b / T held below its data (decision 2026-12-12-01) it takes about
 * 0.14 s, which made the methanol plant's HE2 four times slower. The answer, or the error, is the same as recomputed.
 */
const bubbleMemo = new WeakMap();
function eosBubbleTOnce(sys, z, P) {
  let m = bubbleMemo.get(sys);
  if (!m) { m = new Map(); bubbleMemo.set(sys, m); }
  const k = `${P}|${z.join(",")}`;
  let r = m.get(k);
  if (!r) {
    try { r = { ok: eosBubbleT(sys, z, P, { stability: false }) }; } catch (e) { r = { e }; }
    if (m.size >= 256) m.clear();
    m.set(k, r);
  }
  if (r.e) throw r.e;
  return r.ok;
}

function phFast(sys, z, P, H, key = "H") {
  const w = specWords(key, H), E = key === "S";
  const what = `${sys.model} ${w.name} flash at ${P.toPrecision(6)} kPa`;
  const hOf = (type, Tq) => sys.phase(type, Tq, P, z, w.opts)[w.field];
  const hLiq = Tq => hOf("liquid", Tq) - H;
  const hVap = Tq => hOf("vapour", Tq) - H;
  const ctx = { check: false };
  // the enthalpy of a two-phase state comes from an iterative T-P flash whose start (the warm-started
  // K-values of the last call) changes its last digits: within one search, each temperature is
  // evaluated once and remembered, so a bracket and Brent's method see the same value at the same point
  const memo = f => { const seen = new Map(); return Tq => { if (!seen.has(Tq)) seen.set(Tq, f(Tq)); return seen.get(Tq); }; };
  const finish = T => {
    const core = tpCore(sys, z, T, P, { K: ctx.K });
    return [T, P, core];
  };
  if (onlyNonvolatile(sys, z)) {
    // nothing in the feed evaporates (proposal 0009, step 5): it stays liquid, and T follows from the liquid enthalpy
    let br;
    try { br = stepBracket(hLiq, 300, hLiq(300) < 0 ? +1 : -1, hLiq(300) < 0 ? T_CEIL : T_FLOOR); } catch (e) {
      if (e && e.code === "OUT_OF_RANGE") throw failRange("OUT_OF_RANGE", `${what}: the ${w.prop} ${w.val} is not reached within the temperatures the liquid heat-capacity records cover. ${e.message}`, { z, P, H });
      throw e;
    }
    if (!br) throw failRange("OUT_OF_RANGE", `${what}: no temperature gives the liquid ${w.prop} ${w.val}.`, { z, P, H });
    return [brent(hLiq, br[0], br[1], { xtol: 1e-9 }), P, single("liquid", z)];
  }
  if (onlyHenryGases(sys, z)) {
    // no liquid to dissolve in, so no bubble point to start from: the feed is a gas, and T follows from its enthalpy
    const br = stepBracket(hVap, 300, hVap(300) < 0 ? +1 : -1, hVap(300) < 0 ? T_CEIL : T_FLOOR);
    if (!br) throw failRange("OUT_OF_RANGE", `${what}: no temperature gives the gas ${w.prop} ${w.val}.`, { z, P, H });
    return [brent(hVap, br[0], br[1], { xtol: 1e-9 }), P, single("vapour", z)];
  }
  let Tb = null;
  try { Tb = (isEos(sys) ? eosBubbleTOnce(sys, z, P) : bubbleTCore(sys, z, P)).T; } catch (e) {
    if (!(e && (e.code === "NO_CONVERGENCE" || e.code === "PHASE_SPLIT" || e.code === "OUT_OF_RANGE"))) throw e;
  }
  // An equation of state can put the "bubble point" of a gas-rich feed where its liquid is unstable and
  // splits into two liquids (nitrogen + heavier hydrocarbons, K-values near 1): that is not a vapour-liquid
  // boundary, and the search does not start from it (tangent-plane test of the liquid at Tb)
  // A gE mixing rule (MHV1) can also put it far below the temperatures of its activity parameters (CHEPTA-Lab M7:
  // H2 + CO2 + water at 100 kPa, "bubble point" 31 K, vapour pure hydrogen), where a trial phase's activity
  // coefficients overflow (OUT_OF_RANGE from the rule): the method has no state there to start from, and the search
  // starts from 300 K as without a bubble point
  if (Tb !== null && isEos(sys)) {
    let st = null;
    try { st = tpdStability(sys.eos, Tb, P, z, "liquid"); } catch (e) {
      if (!(e && e.code === "OUT_OF_RANGE")) throw e;
      Tb = null;
    }
    if (st && !st.stable && st.trialRoot && st.trialRoot.startsWith("liquid")) Tb = null;
  }
  if (Tb === null) return fromRoomTemperature();
  try {
    return phFromBubble(Tb);
  } catch (e) {
    // the bubble point lies where a component's enthalpy records do not reach (a gas-rich feed whose bubble point is
    // below 273.15 K, where water's IF97 ideal-gas enthalpy stops): the search without a bubble point, stepped out
    // from 300 K, finds the state if it lies within the records
    if (!(e && e.code === "OUT_OF_RANGE" && hOutOfRange(Tb))) throw e;
    return fromRoomTemperature();
  }

  function hOutOfRange(Tq) {
    try { hOf("liquid", Tq); return false; } catch (e) { return !!(e && e.code === "OUT_OF_RANGE"); }
  }

  function fromRoomTemperature() {
    // without a (usable) vapour-liquid bubble point: T-P flashes stepped out from 300 K
    const f = memo(Tq => enthalpyAt(sys, z, Tq, P, ctx, E)[key] - H);
    const T0 = 300, f300 = f(T0);
    const br = stepBracket(f, T0, f300 < 0 ? +1 : -1, f300 < 0 ? T_CEIL : T_FLOOR);
    if (!br) throw failRange("OUT_OF_RANGE", `${what}: no temperature between ${T_FLOOR} K and ${T_CEIL} K gives the ${w.prop} ${w.val}.`, { z, P, H });
    return finish(brent(f, br[0], br[1], { xtol: 1e-9 }));
  }

  function phFromBubble(Tb) {
    const hb = hOf("liquid", Tb);
    if (H <= hb) {
      const br = stepBracket(hLiq, Tb, -1, T_FLOOR);
      if (!br) throw failRange("OUT_OF_RANGE", `${what}: the ${w.prop} ${w.val} is below that of the liquid at ${T_FLOOR} K.`, { z, P, H });
      const T = brent(hLiq, br[0], br[1], { xtol: 1e-9 });
      checkLiquid(sys, z, T, `${what}: the liquid feed at ${T.toFixed(2)} K`, P);
      return [T, P, single("liquid", z)];
    }
    // a single-temperature two-phase region: all vapour just above the bubble point
    const probe = tpCore(sys, z, Tb + 2 * NARROW_K, P, ctx);
    if (probe.single === "vapour") {
      const Td = (isEos(sys) ? eosDewT(sys, z, P, { stability: false }) : dewT(sys, z, P)).T;
      const hd = hOf("vapour", Td);
      if (H < hd) {
        const V = (H - hb) / (hd - hb);
        checkLiquid(sys, z, Tb, `${what}: the liquid`, P);
        return [Tb + V * (Td - Tb), P, { V, x: z, y: z, single: null, iterations: 0 }];
      }
      const br = stepBracket(hVap, Td, +1, T_CEIL);
      if (!br) throw failRange("OUT_OF_RANGE", `${what}: the ${w.prop} ${w.val} is above that of the vapour at ${T_CEIL} K.`, { z, P, H });
      return [brent(hVap, br[0], br[1], { xtol: 1e-9 }), P, single("vapour", z)];
    }
    // step up from the bubble point with warm-started T-P flashes
    let a = Tb, step = 2;
    for (let k = 0; k < 80; k++) {
      const b = Math.min(a + step, T_CEIL);
      const core = tpCore(sys, z, b, P, ctx);
      if (core.single === "vapour") {
        if (hVap(b) >= 0) {
          // the root lies in [a, b]: two-phase up to the dew point, vapour above
          const f = memo(Tq => enthalpyAt(sys, z, Tq, P, ctx, E)[key] - H);
          const T = brent(f, a, b, { xtol: 1e-9 });
          return finish(T);
        }
        const br = stepBracket(hVap, b, +1, T_CEIL);
        if (!br) throw failRange("OUT_OF_RANGE", `${what}: the ${w.prop} ${w.val} is above that of the vapour at ${T_CEIL} K.`, { z, P, H });
        return [brent(hVap, br[0], br[1], { xtol: 1e-9 }), P, single("vapour", z)];
      }
      const fb = withEnthalpy(sys, core, b, P, E)[key] - H;
      if (fb >= 0) {
        const f = memo(Tq => enthalpyAt(sys, z, Tq, P, ctx, E)[key] - H);
        return finish(brent(f, a, b, { xtol: 1e-9 }));
      }
      if (b === T_CEIL) break;
      a = b; step *= 1.5;
    }
    throw failRange("OUT_OF_RANGE", `${what}: the ${w.prop} ${w.val} is not reached below ${T_CEIL} K.`, { z, P, H });
  }
}

/**
 * P-H flash: the fast path above; where the feed or a liquid splits into two liquids (activity
 * models without the acid chemical theory), the general search with fully checked T-P flashes,
 * which also finds a binary's three-phase temperature (phSearch).
 */
function phFlash(sys, z, P, H, key = "H") {
  if (!canThree(sys)) return phFast(sys, z, P, H, key);
  let out = null;
  try { out = phFast(sys, z, P, H, key); } catch (e) { if (!(isSplitError(e) || (e && e.code === "NO_CONVERGENCE"))) throw e; }
  if (out) {
    const [T, Pq, core] = out;
    // an equation of state's fast path ends with a fully checked T-P flash (finish), so its two liquids stand
    if ((isEos(sys) || !core.liquid2) && Math.abs(coreH(sys, core, T, Pq, key) - H) <= (key === "S" ? 1e-4 : 0.05)) return out;
  }
  return phSearch(sys, z, P, H, out ? out[0] : bubbleStart(sys, z, P), key);
}

/** A start for the T-VF search: the bubble pressure of the feed as one liquid (activity models), or an equation of
 *  state's own bubble pressure, else 101.325 kPa. */
function startPressure(sys, z, T) {
  try { return isEos(sys) ? eosBubbleP(sys, z, T, { stability: false }).P : sys.equilibrium(z, T).P; } catch (e) {
    if (!(e && (e.code === "NO_CONVERGENCE" || e.code === "OUT_OF_RANGE" || e.code === "PHASE_SPLIT"))) throw e;
    return 101.325;
  }
}

/** A start for the searches: the bubble temperature of the feed as one liquid, else 300 K. */
function bubbleStart(sys, z, P) {
  let T0 = 300;
  if (onlyNonvolatile(sys, z)) return T0;
  try { T0 = (isEos(sys) ? eosBubbleT(sys, z, P, { stability: false }) : bubbleTCore(sys, z, P)).T; } catch (e) { if (!(e && (e.code === "NO_CONVERGENCE" || e.code === "OUT_OF_RANGE" || e.code === "PHASE_SPLIT"))) throw e; }
  return Math.min(Math.max(T0, T_FLOOR), T_CEIL);
}

/**
 * Flash of one component with an equation of state (see the file header): the saturation temperature or pressure from
 * sys.psatEos, and the vapour fraction from the enthalpies of the saturated liquid and vapour (P-H). Returns the
 * arguments of result(), or throws with the reason.
 */
function pureEosFlash(sys, kind, z, T, P, VF, H, key = "H") {
  const c = sys.eos.comps[0];
  const Tc = c.Tc_K, Pc = c.Pc_Pa / 1000;
  const psat = Tq => sys.psatEos(Tq)[0];
  const tsat = Pq => {
    if (!(Pq < Pc)) return null;
    let lo = 0.3 * Tc;
    // the liquid and vapour roots merge at the critical point: bracket just below it, where both still exist
    let hi = Tc * (1 - 1e-4), psHi = null;
    for (let k = 0; k < 8 && psHi === null; k++) {
      try { psHi = psat(hi); } catch { hi = Tc - 2 * (Tc - hi); }
    }
    if (psHi === null || psHi < Pq) return null;   // within the last fraction of a kelvin of Tc: treated as above it
    while (psat(lo) > Pq && lo > 0.05 * Tc) lo *= 0.8;
    if (psat(lo) > Pq) throw failRange("OUT_OF_RANGE", `${sys.names[0]}: ${Pq} kPa is below the pressures where its saturation temperature can be found.`);
    return brent(Tq => Math.log(psat(Tq) / Pq), lo, hi, { xtol: 1e-10 });
  };
  const above = what => fail("NOT_AVAILABLE", `${sys.names[0]} alone has no ${what} above its critical point (${Tc.toFixed(2)} K, ${Pc.toPrecision(5)} kPa): a pure substance there is one phase.`);
  const two = v => ({ V: v, x: z, y: z, single: v === 0 ? "liquid" : v === 1 ? "vapour" : null, iterations: 0 });
  if (kind === "PVF") {
    const Ts = tsat(P);
    if (Ts === null) throw above("vapour fraction");
    return [Ts, P, two(VF)];
  }
  if (kind === "TVF") {
    if (!(T < Tc)) throw above("vapour fraction");
    return [T, psat(T), two(VF)];
  }
  // P-H (P-S): on the saturation curve between the saturated liquid and vapour, else one phase at the T where its
  // enthalpy (entropy) is H
  const w = specWords(key, H);
  const h = (type, Tq) => sys.phase(type, Tq, P, z, w.opts)[w.field];
  const Ts = tsat(P);
  const solve = (type, lo, hi) => {
    let a = lo, b = hi, k = 0;
    while (h(type, a) > H && k++ < 60) a = Math.max(a * 0.9, 1);
    k = 0;
    while (h(type, b) < H && k++ < 60) b *= 1.1;
    if (h(type, a) > H || h(type, b) < H) throw fail("NO_CONVERGENCE", `${sys.names[0]}: no ${type} temperature with the ${w.prop} ${w.val} at ${P} kPa.`);
    return brent(Tq => h(type, Tq) - H, a, b, { xtol: 1e-9 });
  };
  if (Ts === null) return null;   // above the critical pressure: one phase, the ordinary P-H flash
  const hL = h("liquid", Ts), hV = h("vapour", Ts);
  if (H >= hL && H <= hV) return [Ts, P, two((H - hL) / (hV - hL))];
  if (H < hL) return [solve("liquid", 0.9 * Ts, Ts), P, two(0)];
  return [solve("vapour", Ts, 1.2 * Ts), P, two(1)];
}

/**
 * The flash. See the file header for the specifications.
 * @param {object} [opts]  { feed: { T, P } } adds the heat duty from that feed; { entropy: true } adds S_J_molK (and each
 *   phase's s_J_molK), J/(mol K), reference the ideal gas at 298.15 K and 101.325 kPa (thermo/enthalpy.js)
 * @returns {{spec:string, T:number, P:number, VF:number, H_J_mol:number|null,
 *   phases:{type:string, fraction:number, composition:number[], h_J_mol:number|null}[],
 *   iterations:number, warnings:string[], sources:object[], duty_J_mol?:number}}
 */
export function flash(sys, spec = {}, opts = {}) {
  if (!spec || typeof spec !== "object") throw fail("BAD_INPUT", "flash needs a specification such as { z, T, P }.");
  const z = checkComposition(spec.z, sys.n, "Feed composition");
  const has = k => spec[k] !== undefined && spec[k] !== null;
  const keys = ["T", "P", "H", "S", "VF"].filter(has);
  const kind = keys.slice().sort().join("");
  const SPECS = { PT: "TP", HP: "PH", PS: "PS", PVF: "PVF", TVF: "TVF" };
  if (!SPECS[kind]) {
    throw fail("BAD_INPUT", `flash: give the feed z and two of T, P, H, S, VF as { z, T, P }, { z, P, H }, { z, P, S }, { z, P, VF } or { z, T, VF } (got ${keys.join(", ") || "none"}).`);
  }
  // the given enthalpy (P-H) or entropy (P-S), checked
  const X = kind === "HP" || kind === "PS" ? Number(spec[kind === "PS" ? "S" : "H"]) : null;
  if (X !== null && !Number.isFinite(X)) {
    throw fail("BAD_INPUT", kind === "PS" ? `flash: S must be a number of J/(mol K) (got ${JSON.stringify(spec.S)}).` : `flash: H must be a number of J/mol (got ${JSON.stringify(spec.H)}).`);
  }
  const key = kind === "PS" ? "S" : "H";
  const T = has("T") ? checkTemperature(spec.T) : null;
  const P = has("P") ? checkPressure(spec.P) : null;
  // nonvolatile components (proposal 0009, step 5) stay in the liquid: the feed can never be all vapour, and the
  // vapour fraction stays below 1 - (their share of the feed)
  const nvShare = sys.nonvolatile ? z.reduce((s, zi, i) => s + (sys.nonvolatile[i] ? zi : 0), 0) : 0;
  if (has("VF") && onlyNonvolatile(sys, z)) {
    const names = sys.names.filter((_, i) => z[i] > 0).join(", ");
    throw fail("BAD_INPUT", `flash: nothing in this feed evaporates (${names} ${names.includes(",") ? "are" : "is"} nonvolatile), so it stays liquid and has no boiling point; a vapour fraction cannot be specified. Give the temperature or the enthalpy (in a flowsheet, T_K or duty_kW).`);
  }
  if (nvShare > 0 && has("VF") && Number(spec.VF) >= 1 - nvShare - 1e-9) {
    const names = sys.names.filter((_, i) => sys.nonvolatile[i] && z[i] > 0).join(", ");
    throw fail("BAD_INPUT", `flash: ${names} ${names.includes(",") ? "are" : "is"} nonvolatile and stay${names.includes(",") ? "" : "s"} in the liquid, so the vapour fraction stays below ${(1 - nvShare).toPrecision(4)} (the feed's other components); VF = ${spec.VF} cannot be reached.`);
  }
  let out;
  if (isEos(sys) && sys.n === 1 && kind !== "PT") {
    const VF = has("VF") ? Number(spec.VF) : null;
    if (VF !== null && !(VF >= 0 && VF <= 1)) throw fail("BAD_INPUT", `flash: VF must be between 0 and 1 (got ${JSON.stringify(spec.VF)}).`);
    const r = pureEosFlash(sys, kind, z, T, P, VF, X, key);
    out = r ? result(sys, SPECS[kind], z, ...r) : result(sys, SPECS[kind], z, ...phFlash(sys, z, P, X, key));
  } else if (kind === "PT") out = result(sys, "TP", z, T, P, tpCore(sys, z, T, P));
  else if (kind === "PVF" || kind === "TVF") {
    const VF = Number(spec.VF);
    if (!(VF >= 0 && VF <= 1)) throw fail("BAD_INPUT", `flash: VF must be between 0 and 1 (got ${JSON.stringify(spec.VF)}).`);
    // the fast path returns null when the feed splits into two liquids at its bubble point
    const general = r => result(sys, kind, z, r.T, r.P, r.core, { incipient: r.incipient ?? null });
    const run = (fast, slow) => {
      if (nvShare > 0) return slow();   // no dew point: the search from the bubble point
      if (!canThree(sys)) return fast();
      let r;
      try { r = fast(); } catch (e) { if (!isSplitError(e)) throw e; r = null; }
      return r ?? slow();
    };
    const splits = Tq => canThree(sys) && !isEos(sys) && VF < 1 && !liquidTangentPlane(sys, z, Tq).stable;
    if (kind === "PVF") {
      let bd = null;
      out = run(() => {
        try { bd = temperatureBubbleDew(sys, z, P, splits, VF); } catch (e) {
          // equations of state: a gas-rich feed at high pressure (nitrogen + heavier hydrocarbons) can have no
          // single-liquid bubble point (its liquid splits in two there, or there is none) while the vapour +
          // liquid state at VF exists; search that state down from the dew point instead. If that fails too,
          // the bubble point's error stands (or the split found at the solution)
          if (!(isEos(sys) && VF > 0 && VF < 1 && (isSplitError(e) || e?.code === "NO_CONVERGENCE" || e?.code === "OUT_OF_RANGE"))) throw e;
          let r;
          try { r = eosVfFromDew(sys, z, P, VF, e); } catch (e2) { throw isSplitError(e2) ? e2 : e; }
          return r ? result(sys, "PVF", z, r.T, P, r.core) : null;
        }
        if (!bd) return null;
        const { Tb, Td } = bd;
        let Tsol, core;
        if (Td - Tb < NARROW_K) {
          Tsol = Tb + VF * (Td - Tb);
          core = VF === 0 ? single("liquid", z) : VF === 1 ? single("vapour", z) : { V: VF, x: z, y: z, single: null, iterations: 0 };
        } else if (VF === 0 || VF === 1) {
          Tsol = VF === 0 ? Tb : Td;
          core = single(VF === 0 ? "liquid" : "vapour", z);
        } else {
          Tsol = brent(Tq => tpCore(sys, z, Tq, P).V - VF, Tb, Td, { xtol: 1e-9 });
          core = tpCore(sys, z, Tsol, P);
          // V(T) can jump across VF (an equation of state's binary at its three-phase temperature): the search instead
          if (isEos(sys) && !(Math.abs(core.V - VF) < 1e-6)) return null;
        }
        if (core.single !== "vapour" && !core.liquid2) checkLiquid(sys, core.x, Tsol, `${sys.model} flash at ${P.toPrecision(6)} kPa, VF = ${VF}: the liquid`, P);
        return result(sys, "PVF", z, Tsol, P, core, { incipient: incipient(VF, bd) });
      }, () => general(vfSearch(sys, z, VF, { P }, bd ? bd.Td : bubbleStart(sys, z, P))));
    } else {
      let bd = null;
      out = run(() => {
        bd = pressureBubbleDew(sys, z, T, splits, VF);
        if (!bd) return null;
        const { Pb, Pd } = bd;
        let Psol, core;
        if (Pb - Pd < 1e-7 * Pb) {
          Psol = Pd + (1 - VF) * (Pb - Pd);
          core = VF === 0 ? single("liquid", z) : VF === 1 ? single("vapour", z) : { V: VF, x: z, y: z, single: null, iterations: 0 };
        } else if (VF === 0 || VF === 1) {
          Psol = VF === 0 ? Pb : Pd;
          core = single(VF === 0 ? "liquid" : "vapour", z);
        } else {
          Psol = Math.exp(brent(u => VF - tpCore(sys, z, T, Math.exp(u)).V, Math.log(Pd), Math.log(Pb), { xtol: 1e-12 }));
          core = tpCore(sys, z, T, Psol);
          if (isEos(sys) && !(Math.abs(core.V - VF) < 1e-6)) return null;
        }
        if (core.single !== "vapour" && !core.liquid2) checkLiquid(sys, core.x, T, `${sys.model} flash at ${T.toFixed(2)} K, VF = ${VF}: the liquid`, Psol);
        return result(sys, "TVF", z, T, Psol, core, { incipient: incipient(VF, bd) });
      }, () => general(vfSearch(sys, z, VF, { T }, Math.log(bd ? bd.Pd : startPressure(sys, z, T)))));
    }
  } else {
    // P-H or P-S flash
    out = result(sys, SPECS[kind], z, ...phFlash(sys, z, P, X, key));
  }
  // the entropy of the result (and of each phase) when asked; a P-S flash has it already
  if (opts && opts.entropy && out.S_J_molK === undefined && out.H_J_mol !== null) {
    let S = 0;
    out.phases = out.phases.map(p => {
      const s = sys.phase(p.type, out.T, out.P, p.composition, { entropy: true }).s_J_molK;
      S += p.fraction * s;
      return { ...p, s_J_molK: s };
    });
    out.S_J_molK = S;
  }
  if (opts && opts.feed) {
    const Tf = checkTemperature(opts.feed.T, "Feed temperature"), Pf = checkPressure(opts.feed.P, "Feed pressure");
    if (out.H_J_mol === null) throw fail("NOT_AVAILABLE", `flash: the heat duty needs enthalpies, which are not available for this system (${out.warnings[0] ?? sys.model}).`);
    const Hf = enthalpyAt(sys, z, Tf, Pf).H;
    out.feed = { T: Tf, P: Pf, H_J_mol: Hf };
    out.duty_J_mol = out.H_J_mol - Hf;
  }
  return out;
}
