/**
 * Electrolyte NRTL with bound water (proposal 0035, step E11): the same interface as Pitzer's model (model.js), for stronger solutions and a second solvent.
 *
 * Equations: the symmetric electrolyte NRTL of Y. Song and C.-C. Chen, Ind. Eng. Chem. Res. 48 (2009) 7788, as read in the open IDAES package 2.14.0 (eos/enrtl.py)
 * and in the accepted manuscript of Akula et al. 2022 (OSTI 1963954, appendices). They are written here as one function, the Gibbs energy G/(R T) of
 * n_w mol of free water, n_s mol of other solvents and n_i mol of ions, X_i = n_i |z_i|, and everything else is a derivative of it, so the Gibbs-Duhem equation holds
 * exactly, in mixtures of salts too (the published activity coefficients leave out how the mixing of the numbers changes with the composition):
 *
 *   G = sum_m n_m S_m/D_m + sum_i X_i U_i/V_i - (the same in very much water) - (4 A J / rho) ln(1 + rho sqrt(J/N)) + N ln(n_w/N) + Born
 *   D_m = sum_m' n_m' G_m'm + sum_i X_i g_im     S_m: each term times its tau      g_im = sum over the opposite ions j of (X_j / E) exp(-alpha tau_(ij),m)
 *   V_i = sum_m n_m g_mi + E                     U_i = sum_m n_m g_mi tau_mi        E: the charge of the opposite ions;  tau = -ln(g)/alpha
 *   J = 1/2 sum n_i z_i^2,  N = all moles,  A: the Debye-Hueckel slope per mole fraction (water.js), rho = 14.9, alpha = 0.2
 *
 * Bound water: the hydration model of Schoenert with identical places, as printed in X. Wang, S. L. Clegg, D. Di Tommaso (2022), free copy arXiv:2111.04848, eqns 9 and 10,
 * with the activity of water in place of its mole fraction. The cation c of a pair with the anion a holds N_ca places, each filled in the share K a_w / (1 + K a_w). Only the water that is not bound counts in G:
 *   G_total(n_water, n) = G(n_water - bound, n) - sum_ca n_c Y_a N_ca ln((1 + K a_w)/(1 + K))        stationary in the bound water, Y_a = X_a / E
 * so one unknown, the free water, is solved inside, and all derivatives stay exact.
 *
 * Dissolved molecules of the ion data (CO2, NH3, acids that did not split) are ideal on the molality scale, with the salting-out terms (lambda, zeta) of src/data/pitzer.json.
 * Scale: molality per kg of all water, reference infinite dilution in pure water. The activity of one ion is the model's own convention.
 */
import enrtlData from "../../data/enrtl.json" with { type: "json" };
import pitzerData from "../../data/pitzer.json" with { type: "json" };
import crystalData from "../../data/salt-crystals.json" with { type: "json" };
import { species as speciesRecord } from "./ions.js";
import { debyeHueckel, M_WATER } from "./water.js";
import { LIMITS, pitzerRefuses, term } from "./pitzer.js";
import { fail, failRange } from "../../util/errors.js";
import { strictRanges } from "../../util/ranges.js";

const AL = enrtlData.alpha, RHO = enrtlData.rho, NW = 1 / M_WATER, TINY = 1e-30;
export const ENRTL_REFUSE = 1.25;   // refused above this many times the strength the pairs were compared at, but never below the limit of Pitzer's model for the pair
const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const PAIRS = new Map(enrtlData.pairs.map(p => [key(p.cation, p.anion), p]));
const REACT = new Set(pitzerData.react.map(r => key(...r)));
/** The record of a pair of ions in src/data/enrtl.json, or null. */
export const enrtlPair = (a, b) => PAIRS.get(key(a, b)) ?? null;

const OTHER = new WeakMap();   // numbers of one's own, indexed once
/** The lookup of a pair's record: in `data` (the form of src/data/enrtl.json), or in the shipped numbers. */
export function pairsOf(data) {
  if (data && !OTHER.has(data)) OTHER.set(data, new Map(data.pairs.map(p => [key(p.cation, p.anion), p])));
  const m = data ? OTHER.get(data) : PAIRS;
  return (a, b) => m.get(key(a, b)) ?? null;
}

/** The strongest saturated solutions whose solubility was compared, and the hottest: pair of ions → { I, T } (src/data/salt-crystals.json, enrtl-crystals.json). */
const SATURATED = new Map();
for (const c of crystalData.crystals) if (c.I_saturated) {
  const k = key(...Object.keys(c.ions)), was = SATURATED.get(k) ?? { I: 0, T: 0 };
  SATURATED.set(k, { I: Math.max(was.I, c.I_saturated), T: Math.max(was.T, c.T_K[1]) });
}

/** exp(-alpha tau) of a number and its slope by T. */
const boltzmann = (p, T) => { const [t, d] = term(p, T), g = Math.exp(-AL * t); return [g, -AL * d * g]; };

/**
 * @param {string[]} ids  species of src/data/ions.json, without water
 * @param {{pairs: object[]}} [data]  other numbers, in the form of src/data/enrtl.json
 */
export function enrtlModel(ids, data) {
  const pairOf = pairsOf(data);
  const n = ids.length, z = ids.map(id => speciesRecord(id).charge), az = z.map(Math.abs);
  const cat = [], an = [], neu = [];
  z.forEach((v, i) => (v > 0 ? cat : v < 0 ? an : neu).push(i));
  const ions = [...cat, ...an], K = 1 + ions.length, nc = cat.length, na = an.length;   // y = [free water, cations, anions]
  const place = new Map(ions.map((i, k) => [i, k + 1]));
  const zz = ions.map(i => az[i] ** 2 / 2), zy = ions.map(i => az[i]);
  const sets = [{ own: cat.map(i => place.get(i)), other: an.map(i => place.get(i)) }, { own: an.map(i => place.get(i)), other: cat.map(i => place.get(i)) }];
  const table = cat.map(c => an.map(a => pairOf(ids[c], ids[a]) ?? null));
  const bound = [];
  table.forEach((r, c) => r.forEach((p, a) => { if (p?.bound_water) bound.push({ c: 1 + c, a: 1 + nc + a, zc: az[cat[c]], N: p.bound_water.N, lnK: p.bound_water.lnK }); }));
  // salting out of dissolved molecules: the terms of the Pitzer model that name one
  const lam = [], zet = [];
  for (const r of pitzerData.lambda) { const [i, j] = r.species.map(s => ids.indexOf(s)); if (i >= 0 && j >= 0) lam.push({ i, j, a: r.lambda }); }
  for (const r of pitzerData.zeta) { const q = r.species.map(s => ids.indexOf(s)); if (q.every(i => i >= 0)) zet.push({ q, a: r.zeta }); }

  let atT = null;
  const terms = T => {
    if (atT?.T === T) return atT;
    const dh = debyeHueckel(T), f = 1 / Math.sqrt(M_WATER);
    const one = k => table.map(r => r.map(p => boltzmann(p?.[k] ?? [enrtlData.trace[k]], T)));
    const w = one("tau_wca"), s = one("tau_caw");
    // P[side][i][j]: ion i of this side with ion j of the other
    const turn = m => an.map((_, a) => cat.map((__, c) => m[c][a]));
    return (atT = { T, A: dh.A * f, dA: dh.dA_dT * f, w: [w, turn(w)], s: [s, turn(s)], bound: bound.map(b => { const [v, d] = term(b.lnK, T); return { K: Math.exp(v), dlnK: d }; }) });
  };

  /**
   * G's gradient at y (amounts X of the ions in charges); with `hess` its second derivatives, with `dT` the slope of the gradient by the temperature.
   */
  const g1 = new Float64Array(K), H1 = Array.from({ length: K }, () => new Float64Array(K));
  const D_ = new Float64Array(K), S_ = new Float64Array(K), HD = Array.from({ length: K }, () => new Float64Array(K)), HS = Array.from({ length: K }, () => new Float64Array(K)), q_ = new Float64Array(K);
  const Dt = new Float64Array(K), St = new Float64Array(K);
  function gibbs(t, y, hess, dT) {
    const W = y[0], grad = g1, H = H1, slope = dT ? new Float64Array(K) : null;
    grad.fill(0);
    if (hess) for (const r of H) r.fill(0);
    let D = W, S = 0, tD = 0, tS = 0;   // the centre water
    D_.fill(0); S_.fill(0); D_[0] = 1;
    if (hess) for (let i = 0; i < K; i++) { HD[i].fill(0); HS[i].fill(0); }
    if (dT) { Dt.fill(0); St.fill(0); }
    const E = sets.map(s => s.other.reduce((a, j) => a + y[j], 0));
    sets.forEach(({ own, other }, side) => {
      const e = E[side] || TINY, m = other.length;
      own.forEach((i, p) => {
        const X = y[i], w = t.w[side][p], s = t.s[side][p];
        let gw = 0, gs = 0, dw = 0, ds = 0;
        if (m) { for (let j = 0; j < m; j++) { const f = y[other[j]] / e; gw += f * w[j][0]; gs += f * s[j][0]; dw += f * w[j][1]; ds += f * s[j][1]; } } else { gw = Math.exp(-AL * enrtlData.trace.tau_wca); gs = Math.exp(-AL * enrtlData.trace.tau_caw); }
        // h(g) = g tau = -g ln(g)/alpha; tau' = -1/(alpha g)
        const lw = Math.log(gw), ls = Math.log(gs), tw = -lw / AL, ts = -ls / AL, hw = gw * tw, hs = gs * ts, hw1 = -(lw + 1) / AL, hs1 = -(ls + 1) / AL, hw2 = -1 / (AL * gw), hs2 = -1 / (AL * gs);
        // --- this ion among the neighbours of water
        D += X * gs; S += X * hs; D_[i] += gs; S_[i] += hs;
        if (dT) { tD += X * ds; tS += X * hs1 * ds; Dt[i] += ds; St[i] += hs1 * ds; }
        // --- this ion as a centre: X U / V, U = W hw, V = W gw + E
        const V = W * gw + e, U = W * hw, q = U / V, qW = (hw - q * gw) / V;
        // the same in very much water: X (hs + tw)
        grad[i] += q - hs - tw; grad[0] += X * qW;
        let qt = 0, Vt = 0;
        if (dT) { Vt = W * dw; qt = (W * hw1 * dw - q * Vt) / V; slope[i] += qt - hs1 * ds + dw / (AL * gw); slope[0] += X * (hw1 * dw - qt * gw - q * dw - qW * Vt) / V; }
        if (hess) { const v = X * -2 * qW * gw / V; H[0][0] += v; H[i][0] += qW; H[0][i] += qW; }
        for (let a = 0; a < m; a++) {
          const j = other[a], wa = (w[a][0] - gw) / e, sa = (s[a][0] - gs) / e;   // slopes of gw and gs by X_j
          D_[j] += X * sa; S_[j] += X * hs1 * sa;
          const Va = W * wa + 1, Ua = W * hw1 * wa, qa = (Ua - q * Va) / V;
          grad[j] += X * (qa - hs1 * sa + wa / (AL * gw));
          if (dT) {
            const wat = (w[a][1] - dw) / e, sat = (s[a][1] - ds) / e;
            Dt[j] += X * sat; St[j] += X * (hs2 * ds * sa + hs1 * sat);
            const Uat = W * (hw2 * dw * wa + hw1 * wat), Vat = W * wat;
            slope[j] += X * ((Uat - qt * Va - q * Vat - qa * Vt) / V - hs2 * ds * sa - hs1 * sat + (wat - wa * dw / gw) / (AL * gw));
          }
          if (!hess) continue;
          HD[i][j] += sa; HD[j][i] += sa; HS[i][j] += hs1 * sa; HS[j][i] += hs1 * sa;
          const first = qa - hs1 * sa + wa / (AL * gw), cross = X * (hw1 * wa - qW * Va - qa * gw - q * wa) / V;
          H[i][j] += first; H[j][i] += first; H[0][j] += cross; H[j][0] += cross;
          for (let b = 0; b <= a; b++) {
            const k = other[b], wb = (w[b][0] - gw) / e, sb = (s[b][0] - gs) / e, wab = -(wa + wb) / e, sab = -(sa + sb) / e;
            const Vb = W * wb + 1, qb = (W * hw1 * wb - q * Vb) / V, Uab = W * (hw2 * wa * wb + hw1 * wab), Vab = W * wab;
            const sum = hs2 * sa * sb + hs1 * sab, dab = X * sab, sSab = X * sum;
            const v = X * ((Uab - q * Vab - qa * Vb - qb * Va) / V - sum + (wab - wa * wb / gw) / (AL * gw));
            HD[j][k] += dab; HS[j][k] += sSab; H[j][k] += v;
            if (b < a) { HD[k][j] += dab; HS[k][j] += sSab; H[k][j] += v; }
          }
        }
      });
    });
    // --- water as a centre: W S / D
    const Q = S / D;
    for (let j = 0; j < K; j++) q_[j] = (S_[j] - Q * D_[j]) / D;
    grad[0] += Q;
    for (let j = 0; j < K; j++) grad[j] += W * q_[j];
    if (dT) {
      const Qt = (tS - Q * tD) / D;
      slope[0] += Qt;
      for (let j = 0; j < K; j++) slope[j] += W * (St[j] - Qt * D_[j] - Q * Dt[j] - q_[j] * tD) / D;
    }
    if (hess) for (let i = 0; i < K; i++) {
      for (let j = 0; j < K; j++) H[i][j] += W * (HS[i][j] - Q * HD[i][j] - q_[i] * D_[j] - q_[j] * D_[i]) / D;
      H[0][i] += q_[i]; H[i][0] += q_[i];
    }
    // --- the electrical term and the scale. Amounts in moles: n = X/|z|, so d/dX = (1/|z|) d/dn; n z^2/2 = X |z|/2
    let N = W, J = 0;
    for (let k = 1; k < K; k++) { const v = y[k] / zy[k - 1]; N += v; J += v * zz[k - 1]; }
    J = Math.max(J, 1e-20);
    const r = Math.sqrt(J / N), u = 1 + RHO * r, A = t.A, L = Math.log(u);
    const fJ = -(4 / RHO) * (L + RHO * r / (2 * u)), fN = 2 * r ** 3 / u, c = Math.log(W / N);
    grad[0] += A * fN + c + N / W - 1;
    if (dT) slope[0] += t.dA * fN;
    for (let k = 1; k < K; k++) {
      const o = 1 / zy[k - 1], j = zz[k - 1] * o;
      grad[k] += A * (fJ * j + fN * o) + (c - 1) * o;
      if (dT) slope[k] += t.dA * (fJ * j + fN * o);
    }
    if (hess) {
      const JJ = -A * r / J * (2 / u + 1 / (u * u)), b = 3 / u - RHO * r / (u * u), NN = -A * r ** 3 * b / N, JN = A * r ** 3 * b / J;
      for (let i = 0; i < K; i++) {
        const oi = i ? 1 / zy[i - 1] : 1, ji = i ? zz[i - 1] * oi : 0;
        for (let k = 0; k < K; k++) {
          const ok = k ? 1 / zy[k - 1] : 1, jk = k ? zz[k - 1] * ok : 0;
          H[i][k] += JJ * ji * jk + JN * (ji * ok + jk * oi) + (NN - 1 / N) * oi * ok + ((i ? 0 : ok) + (k ? 0 : oi)) / W;
        }
      }
      H[0][0] -= N / (W * W);
    }
    return { grad, H, slope, N };
  }

  const y = new Float64Array(K), gwOf = new Float64Array(K), hwOf = new Float64Array(K), eOf = new Float64Array(K);
  /** What the water alone sees of the ions: the parts of dG/dn_w that do not change with it. */
  function around(t) {
    let D0 = 0, S = 0, N = 0, J = 0;
    for (let side = 0; side < 2; side++) {
      const { own, other } = sets[side], m = other.length;
      let e = 0;
      for (let j = 0; j < m; j++) e += y[other[j]];
      for (let p = 0; p < own.length; p++) {
        const i = own[p], w = t.w[side][p], s = t.s[side][p];
        let gw = 0, gs = 0;
        if (m) { for (let j = 0; j < m; j++) { gw += y[other[j]] * w[j][0]; gs += y[other[j]] * s[j][0]; } gw /= e; gs /= e; } else { gw = Math.exp(-AL * enrtlData.trace.tau_wca); gs = Math.exp(-AL * enrtlData.trace.tau_caw); }
        D0 += y[i] * gs; S -= y[i] * gs * Math.log(gs) / AL;
        gwOf[i] = gw; hwOf[i] = -gw * Math.log(gw) / AL; eOf[i] = e || TINY;
      }
    }
    for (let k = 1; k < K; k++) { const v = y[k] / zy[k - 1]; N += v; J += v * zz[k - 1]; }
    return { D0, S, N, J: Math.max(J, 1e-20), A: t.A };
  }
  /** ln a_w and its slope at f mol of free water. */
  function waterAt(q, f) {
    const D = f + q.D0, N = f + q.N, r = Math.sqrt(q.J / N), u = 1 + RHO * r;
    let g = q.S * q.D0 / (D * D), h = -2 * g / D;
    for (let i = 1; i < K; i++) { const V = f * gwOf[i] + eOf[i], v = y[i] * hwOf[i] * eOf[i] / (V * V); g += v; h -= 2 * v * gwOf[i] / V; }
    g += 2 * q.A * r ** 3 / u + Math.log(f / N) + N / f - 1 - q.N / f;
    h -= q.A * r ** 3 * (3 / u - RHO * r / (u * u)) / N + 1 / N - 1 / f;
    return [g, h];
  }
  let kept = null;   // share of the water that is free in the last answer
  /** The free water, mol per kg of all water: f + bound(a_w(f)) = 1/M. Leaves gibbs() evaluated there. */
  function free(t, second) {
    let total = 0;
    for (let k = 1; k < K; k++) total += y[k] / zy[k - 1];
    const E = y.subarray(1 + nc).reduce((a, b) => a + b, 0) || TINY;
    const places = bound.map((b, k) => ({ v: y[b.c] / b.zc * y[b.a] / E * b.N, K: t.bound[k].K })), most = places.reduce((a, p) => a + p.v, 0);
    if (!(most > 0)) { y[0] = NW; const g = gibbs(t, y, second, second); return { g, f: NW, a: Math.exp(g.grad[0] - total / NW), places, E, total }; }
    const q = around(t);
    let lo = Math.max(NW - most, NW * 1e-7), hi = NW, f = kept && kept * NW > lo ? kept * NW : Math.max(lo + 1e-6, NW - 0.8 * most);
    for (let it = 0; it < 80; it++) {
      const [la, slope] = waterAt(q, f), a = Math.exp(la);
      let r = f - NW, d = 1;
      for (const p of places) { const s = p.K * a / (1 + p.K * a); r += p.v * s; d += p.v * s * (1 - s) * slope; }
      if (r > 0) hi = f; else lo = f;
      let next = f - r / d;
      if (!(d > 0) || !(next > lo && next < hi)) next = (lo + hi) / 2;
      if (Math.abs(next - f) < 1e-14 * NW || hi - lo < 1e-14 * NW) {
        kept = f / NW; y[0] = f;
        return { g: gibbs(t, y, second, second), f, a, places, E, total };
      }
      f = next;
    }
    throw fail("NO_CONVERGENCE", "Electrolyte NRTL: the bound water was not found.");
  }

  const checkInput = (T, m) => {
    if (!Array.isArray(m) && !ArrayBuffer.isView(m) || m.length !== n) throw fail("BAD_INPUT", `Ions in water: ${n} molalities are needed (${ids.join(", ")}), found ${m?.length ?? typeof m}.`);
    for (let i = 0; i < n; i++) if (!(m[i] >= 0 && Number.isFinite(m[i]))) throw fail("BAD_INPUT", `Ions in water: the molality of ${ids[i]} must be zero or more, found ${m[i]}.`);
    if (!Number.isFinite(T)) throw fail("BAD_INPUT", `Ions in water: the temperature must be a number in K, found ${T}.`);
  };

  function evaluate(T, m, opts = {}) {
    checkInput(T, m);
    const t = terms(T), second = opts.derivatives === true;
    for (let k = 1; k < K; k++) y[k] = Math.max(m[ions[k - 1]], TINY) * zy[k - 1];
    const { g, f, a, places, E, total } = free(t, second), grad = Float64Array.from(g.grad);
    const lnA = grad[0] - total / f, lnGamma = new Array(n).fill(0), up = Math.log(NW / f);
    // bound water: w = n_c Y_a; its slopes by X_c and X_a
    const ell = places.map(p => Math.log((1 + p.K * a) / (1 + p.K)));
    const om = new Float64Array(K);   // by X
    bound.forEach((b, q) => {
      const nC = y[b.c] / b.zc, Y = y[b.a] / E, L = b.N * ell[q];
      om[b.c] -= Y / b.zc * L;
      for (let j = 1 + nc; j < K; j++) om[j] -= nC * ((j === b.a ? 1 : 0) - Y) / E * L;
    });
    for (let k = 1; k < K; k++) lnGamma[ions[k - 1]] = 1 + (grad[k] + om[k]) * zy[k - 1] + up;
    let lnWater = lnA, tot = 0, I = 0;
    for (let i = 0; i < n; i++) { tot += m[i]; I += m[i] * z[i] * z[i] / 2; }
    for (const i of neu) lnWater -= M_WATER * m[i];
    // salting out of molecules: g = 2 sum m_n m_s lambda + sum zeta m m m, per kg of water
    let sg = 0;
    const lamT = lam.map(l => term(l.a, T)), zetT = zet.map(l => term(l.a, T));
    lam.forEach((l, q) => { const v = lamT[q][0]; if (l.i === l.j) { sg += v * m[l.i] ** 2; lnGamma[l.i] += 2 * v * m[l.i]; } else { sg += 2 * v * m[l.i] * m[l.j]; lnGamma[l.i] += 2 * v * m[l.j]; lnGamma[l.j] += 2 * v * m[l.i]; } });
    let sz = 0;
    zet.forEach((l, q) => { const [i, j, k] = l.q, v = zetT[q][0]; sz += v * m[i] * m[j] * m[k]; lnGamma[i] += v * m[j] * m[k]; lnGamma[j] += v * m[i] * m[k]; lnGamma[k] += v * m[i] * m[j]; });
    lnWater -= M_WATER * (sg + 2 * sz);
    const out = { T_K: T, ionicStrength: I, lnGamma, lnWater, osmotic: tot > 0 ? -lnWater / (M_WATER * tot) : 1, free_water: f / NW };
    if (!second) return out;

    // ---- second derivatives and the slopes by T, all at constant water
    const H = g.H, sl = g.slope, theta = places.map(p => p.K * a / (1 + p.K * a));
    const aF = H[0][0] + total / (f * f), aX = new Float64Array(K), rX = new Float64Array(K);   // slopes of ln a_w (free) and of the residual
    for (let k = 1; k < K; k++) aX[k] = H[0][k] - 1 / (f * zy[k - 1]);
    let rF = 1, soft = 0;
    places.forEach((p, q) => { soft += p.v * theta[q] * (1 - theta[q]); });
    rF += soft * aF;
    const wX = Array.from({ length: bound.length }, () => new Float64Array(K));
    bound.forEach((b, q) => { const nC = y[b.c] / b.zc, Y = y[b.a] / E; wX[q][b.c] += Y / b.zc; for (let j = 1 + nc; j < K; j++) wX[q][j] += nC * ((j === b.a ? 1 : 0) - Y) / E; });
    for (let k = 1; k < K; k++) { rX[k] = soft * aX[k]; bound.forEach((b, q) => { rX[k] += wX[q][k] * b.N * theta[q]; }); }
    const fX = rX.map(v => -v / rF), lX = aX.map((v, k) => v + aF * fX[k]);   // free water and ln a_w by X
    const omA = new Float64Array(K);   // slope of om by ln a_w
    for (let k = 1; k < K; k++) bound.forEach((b, q) => { omA[k] -= wX[q][k] * b.N * theta[q]; });
    const M2 = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 1; i < K; i++) for (let j = 1; j < K; j++) M2[ions[i - 1]][ions[j - 1]] = (H[i][j] + H[i][0] * fX[j] + omA[i] * lX[j]) * zy[i - 1] * zy[j - 1] - fX[j] / f * zy[j - 1];
    // the second slopes of n_c Y_a
    bound.forEach((b, q) => {
      const nC = y[b.c] / b.zc, Y = y[b.a] / E, L = -b.N * ell[q];
      for (let i = 1 + nc; i < K; i++) {
        const di = ((i === b.a ? 1 : 0) - Y) / E, v = L * di / b.zc * b.zc * zy[i - 1];
        M2[ions[b.c - 1]][ions[i - 1]] += v; M2[ions[i - 1]][ions[b.c - 1]] += v;
        for (let j = 1 + nc; j < K; j++) { const dj = ((j === b.a ? 1 : 0) - Y) / E; M2[ions[i - 1]][ions[j - 1]] += L * nC * -(di + dj) / E * zy[i - 1] * zy[j - 1]; }
      }
    });
    const dW = new Array(n).fill(0);
    for (let k = 1; k < K; k++) dW[ions[k - 1]] = lX[k] * zy[k - 1];
    for (const i of neu) dW[i] -= M_WATER;
    lam.forEach((l, q) => { const v = 2 * lamT[q][0]; if (l.i === l.j) { M2[l.i][l.i] += v; dW[l.i] -= M_WATER * v * m[l.i]; } else { M2[l.i][l.j] += v; M2[l.j][l.i] += v; dW[l.i] -= M_WATER * v * m[l.j]; dW[l.j] -= M_WATER * v * m[l.i]; } });
    zet.forEach((l, q) => { const v = zetT[q][0]; for (const [i, j, k] of [[0, 1, 2], [0, 2, 1], [1, 2, 0]].map(p => p.map(x => l.q[x]))) { M2[i][j] += v * m[k]; M2[j][i] += v * m[k]; dW[k] -= 2 * M_WATER * v * m[i] * m[j]; } });
    out.dlnGamma_dm = M2; out.dlnWater_dm = dW;
    // by the temperature
    let rT = soft * sl[0];
    places.forEach((p, q) => { rT += p.v * theta[q] * (1 - theta[q]) * t.bound[q].dlnK; });
    const fT = -rT / rF, lT = sl[0] + aF * fT, dT = new Array(n).fill(0);
    for (let k = 1; k < K; k++) {
      let v = sl[k] + H[k][0] * fT + omA[k] * lT;
      bound.forEach((b, q) => { v -= wX[q][k] * b.N * t.bound[q].dlnK * (theta[q] - p1(places[q].K)); });
      dT[ions[k - 1]] = v * zy[k - 1] - fT / f;
    }
    let wT = lT;
    lam.forEach((l, q) => { const v = lamT[q][1]; if (l.i === l.j) { dT[l.i] += 2 * v * m[l.i]; wT -= M_WATER * v * m[l.i] ** 2; } else { dT[l.i] += 2 * v * m[l.j]; dT[l.j] += 2 * v * m[l.i]; wT -= 2 * M_WATER * v * m[l.i] * m[l.j]; } });
    zet.forEach((l, q) => { const [i, j, k] = l.q, v = zetT[q][1]; dT[i] += v * m[j] * m[k]; dT[j] += v * m[i] * m[k]; dT[k] += v * m[i] * m[j]; wT -= 2 * M_WATER * v * m[i] * m[j] * m[k]; });
    out.dlnGamma_dT = dT; out.dlnWater_dT = wT;
    return out;
  }
  const p1 = k => k / (1 + k);

  /** May the model be used at this state? As that of pitzer.js: throws, or returns the warnings. */
  function check(T, m) {
    checkInput(T, m);
    debyeHueckel(T);
    const warnings = [], main = i => m[i] > LIMITS.main_mol_kg, warn = (code, message) => warnings.push({ code, message });
    const net = m.reduce((a, v, i) => a + v * z[i], 0), eq = m.reduce((a, v, i) => a + v * az[i], 0);
    if (Math.abs(net) > 1e-6 * Math.max(eq, 1e-6)) throw fail("BAD_INPUT", `Ions in water: the solution is not electrically neutral: ${net > 0 ? "+" : ""}${+net.toPrecision(4)} mol of charge per kg of water. Check the molalities.`, { net_charge_mol_kg: net });
    let I = 0, share = 0, reach = 0, met = 0, ends = 0;
    for (let i = 0; i < n; i++) I += m[i] * z[i] ** 2 / 2;
    const missing = [], small = [], lent = [], estimated = [], hot = [], mine = [];
    cat.forEach((c, ci) => an.forEach((a, ai) => {
      if (!(m[c] > 0 && m[a] > 0) || REACT.has(key(ids[c], ids[a]))) return;
      const name = `${ids[c]} with ${ids[a]}`, r = table[ci][ai], low = Math.min(m[c], m[a]);
      if (!r) { if (main(c) && main(a)) missing.push(name); else if ((main(c) || main(a)) && low > LIMITS.trace_mol_kg) small.push(name); return; }
      const w = m[c] * az[c] * m[a] * az[a];
      share += w; const own = r.I_max ?? LIMITS.I_unchecked, user = r.tier === "user", s = user ? null : SATURATED.get(key(ids[c], ids[a]));
      reach += w * own; ends += w * Math.max(ENRTL_REFUSE * own, user ? 0 : pitzerRefuses(ids[c], ids[a])); met += w * Math.max(own, s && T <= s.T + LIMITS.both_K ? s.I : 0);
      if (r.tier === "estimate" && low > LIMITS.trace_mol_kg) estimated.push(`${name}${r.like ? ` (taken from ${r.like})` : ""}`);
      if (user && low > LIMITS.trace_mol_kg) mine.push(`${name}${r.I_max ? "" : ` (no strength given: ${LIMITS.I_unchecked} mol/kg is taken as their limit)`}`);
      if (!(main(c) && main(a))) return;
      if (r.from && r.tier !== "estimate" && !r.checked) lent.push(name);
      const single = r.T_K[0] === r.T_K[1] || r.T_K[1] === 298.15, lo = single ? 288.15 : r.T_K[0], hi = Math.max(single ? 308.15 : r.T_K[1], s?.T ?? 0);
      if (T < lo - 1e-9 || T > hi + 1e-9) hot.push(`${name} (${single ? "known at 25 °C only" : `compared from ${(lo - 273.15).toFixed(0)} to ${(hi - 273.15).toFixed(0)} °C`})`);
    }));
    if (missing.length) throw fail("MISSING_DATA", `Electrolyte NRTL: no numbers for ${missing.join("; ")}, and both ions are main ones (above ${LIMITS.main_mol_kg} mol/kg). Taking them as zero would give a wrong answer without notice, so this solution is refused.`, { missing });
    const limit = share > 0 ? reach / share : Infinity, details = { ionic_strength_mol_kg: I, compared_up_to_mol_kg: limit };
    // a solution no stronger than a saturated one whose strength was measured is not refused, as with pitzer.js
    if (I * share > ends && I > LIMITS.saturated_factor * met / share) throw failRange("OUT_OF_RANGE", `Electrolyte NRTL: too concentrated. The ionic strength is ${I.toFixed(1)} mol/kg; the ion pairs here were compared with measured values up to ${limit.toFixed(1)} mol/kg (refused above ${(ends / share).toFixed(1)}).`, details);
    const range = (code, text, d) => { if (strictRanges()) throw failRange("OUT_OF_RANGE", `${text} The strict range mode refuses it.`, d); warn(code, text); };
    if (I > limit * (1 + 1e-9)) range("concentration", `Electrolyte NRTL: the ionic strength, ${I.toFixed(1)} mol/kg, is above ${limit.toFixed(1)} mol/kg, up to which these ion pairs were compared with measured values. This is an extrapolation, not data.`, details);
    if (hot.length) range("temperature", `Electrolyte NRTL: ${(T - 273.15).toFixed(1)} °C is outside the temperatures of ${hot.join("; ")}. This is an extrapolation, not data.`, { T_K: T });
    if (small.length) warn("missing_pair", `Electrolyte NRTL: no numbers for ${small.join("; ")}; the usual ones for an unknown pair are taken, because one of the two ions is below ${LIMITS.main_mol_kg} mol/kg.`);
    if (lent.length) warn("unchecked_pair", `Electrolyte NRTL: the numbers for ${lent.join("; ")} follow the Pitzer model and were not compared with measured values in CHEPTA.`);
    if (estimated.length) warn("estimated_pair", `Electrolyte NRTL: the numbers for ${estimated.join("; ")} are an estimate from a similar salt, not data.`);
    if (mine.length) warn("own_pair", `Electrolyte NRTL: your own numbers are used for ${mine.join("; ")}.`);
    return warnings;
  }

  /** As that of pitzer.js. */
  function pairsUsed(m) {
    const out = [], main = i => m[i] > LIMITS.main_mol_kg;
    cat.forEach((c, ci) => an.forEach((a, ai) => {
      if (!(Math.min(m[c], m[a]) > LIMITS.trace_mol_kg) || REACT.has(key(ids[c], ids[a]))) return;
      const r = table[ci][ai];
      out.push({ ions: [ids[c], ids[a]], tier: r?.tier ?? null, heat: !!r?.heat, main: main(c) && main(a), ...(r?.like ? { like: r.like } : {}) });
    }));
    return out;
  }
  return { name: "ENRTL", species: ids.slice(), charge: z, evaluate, check, pairs: pairsUsed };
}
