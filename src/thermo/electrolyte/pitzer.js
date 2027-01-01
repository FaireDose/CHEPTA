/**
 * Pitzer's model of ions in water (proposal 0035, step E2): activity coefficients of every ion and neutral species, the
 * osmotic coefficient and the activity of water, with exact derivatives by composition and by temperature.
 *
 * Equations: L. N. Plummer, D. L. Parkhurst, G. W. Fleming, S. A. Dunkle, USGS Water-Resources Investigations Report
 * 88-4153 (1988), https://pubs.usgs.gov/wri/1988/4153/report.pdf, and the source code of PHREEQC 3.8.6 (U.S. Geological
 * Survey, src/pitzer.cpp), whose results test/electrolytes.test.js compares. They are written here as one function, the
 * excess Gibbs energy of the solution with 1 kg of water, g = Gex/(RT), and everything else follows from it:
 *
 *   g = f(I) + sum_ca m_c m_a (2 B_ca(I) + Z C_ca) + sum_cc' m_c m_c' (2 theta_cc' + 2 Etheta(I) + sum_a m_a psi) + the same
 *       for two anions + 2 sum_ns m_n m_s lambda_ns + sum_n m_n^2 lambda_nn + sum_nca m_n m_c m_a zeta_nca
 *   f = -(4 A I / b) ln(1 + b sqrt I),  B = beta0 + beta1 g(alpha1 sqrt I) + beta2 g(alpha2 sqrt I),  C = Cphi / (2 sqrt|z_c z_a|)
 *   I = 1/2 sum m z^2,  Z = sum m |z|,  g(x) = 2 (1 - (1 + x) e^-x) / x^2,  b = 1.2
 *   ln gamma_i = dg/dm_i;   phi - 1 = (sum m_i ln gamma_i - g) / sum m;   ln a_w = -M_w phi sum m
 *
 * So the Gibbs-Duhem equation holds exactly, and d ln gamma_i / d m_j is symmetric. The unsymmetrical mixing term Etheta
 * (two ions of one sign with different charges) uses the Chebyshev series of C. E. Harvie for Pitzer's integral J(x), the
 * coefficients read in src/pitzer.cpp (ETHETA_PARAMS); validation/python/reference_pitzer.py checks them with the integral.
 *
 * The activity coefficient of a single ion is Pitzer's own convention, not scaled (no "MacInnes" scaling); only neutral
 * combinations of ions are free of a convention. Scale: molality, reference infinite dilution in pure water.
 */
import pitzerData from "../../data/pitzer.json" with { type: "json" };
import crystalData from "../../data/salt-crystals.json" with { type: "json" };
import { species as speciesRecord } from "./ions.js";
import { debyeHueckel, M_WATER } from "./water.js";
import { fail, failRange } from "../../util/errors.js";
import { strictRanges } from "../../util/ranges.js";

const T0 = 298.15, B_DH = 1.2;

/** Limits of proposal 0035, section 9 (accepted 2026-12-26). */
export const LIMITS = Object.freeze({
  main_mol_kg: 0.1,        // an ion above this is a main ion: a missing pair of two main ions is refused
  refuse_factor: 1.5,      // refused above this many times the largest ionic strength the pairs were compared at
  I_unchecked: 6,          // the ionic strength assumed for a pair that was not compared with an evaluated table
  trace_mol_kg: 1e-6,      // an ion below this takes no part: its pairs are not named
  both_K: 15, both_factor: 1.1,   // refused where a solution is beyond both by more than this: the temperatures (K) and the strength
  saturated_factor: 1.05,  // not refused up to this many times the strength of the saturated solutions that were compared (step E8)
  T_margin_K: 10,          // a pair known at 25 degC only is used from 15 to 35 degC without a warning
});

// ---------------------------------------------------------------------------------------------------------------
// Functions of one variable
// ---------------------------------------------------------------------------------------------------------------

/** P(T) and dP/dT of a term [a0 ... a5] of src/data/pitzer.json. */
export function term(a, T) {
  if (!a) return [0, 0];
  const [a0 = 0, a1 = 0, a2 = 0, a3 = 0, a4 = 0, a5 = 0] = a;
  return [
    a0 + a1 * (1 / T - 1 / T0) + a2 * Math.log(T / T0) + a3 * (T - T0) + a4 * (T * T - T0 * T0) + a5 * (1 / (T * T) - 1 / (T0 * T0)),
    -a1 / (T * T) + a2 / T + a3 + 2 * a4 * T - 2 * a5 / T ** 3,
  ];
}

/** g(x), I dg/dI and I^2 d2g/dI2 at x = alpha sqrt(I); a series below x = 0.3, where the closed form loses digits. */
function gFunction(x) {
  if (x < 0.3) {
    let g = 0, g1 = 0, g2 = 0, p = 1;   // p = (-x)^k / (k+2)!
    p = 0.5;
    for (let k = 0; k < 16; k++) {
      const t = 2 * (k + 1) * p;
      g += t; g1 += t * k / 2; g2 += t * (k / 2) * (k / 2 - 1);
      p *= -x / (k + 3);
    }
    return [g, g1, g2];
  }
  const e = Math.exp(-x), x2 = x * x;
  const g = 2 * (1 - (1 + x) * e) / x2, g1 = -2 * (1 - (1 + x + x2 / 2) * e) / x2;
  return [g, g1, -2 * g1 - x * e / 2];
}

// Chebyshev coefficients of J(x), C. E. Harvie; PHREEQC 3.8.6, src/pitzer.cpp, ETHETA_PARAMS (U.S. Geological Survey)
const AK1 = [1.925154014814667, -0.060076477753119, -0.029779077456514, -0.007299499690937, 0.000388260636404, 0.000636874599598,
  0.000036583601823, -0.000045036975204, -0.000004537895710, 0.000002937706971, 0.000000396566462, -0.000000202099617,
  -0.000000025267769, 0.000000013522610, 0.000000001229405, -0.000000000821969, -0.000000000050847, 0.000000000046333,
  0.000000000001943, -0.000000000002563, -0.000000000010991];
const AK2 = [0.628023320520852, 0.462762985338493, 0.150044637187895, -0.028796057604906, -0.036552745910311, -0.001668087945272,
  0.006519840398744, 0.001130378079086, -0.000887171310131, -0.000242107641309, 0.000087294451594, 0.000034682122751,
  -0.000004583768938, -0.000003548684306, -0.000000250453880, 0.000000216991779, 0.000000080779570, 0.000000004558555,
  -0.000000006944757, -0.000000002849257, 0.000000000237816];

/** J(x), x J'(x) and x d(x J')/dx: the Clenshaw sum and its first two derivatives by z. */
export function jFunction(x) {
  const low = x <= 1;
  const p = low ? x ** 0.2 : x ** -0.1, k = low ? 0.2 : -0.1;
  const z = low ? 4 * p - 2 : (40 * p - 22) / 9;
  const D = (low ? 4 : 40 / 9) * p * k, DD = D * k;   // x dz/dx and x d(x dz/dx)/dx
  const a = low ? AK1 : AK2;
  let b1 = 0, b2 = 0, d1 = 0, d2 = 0, e1 = 0, e2 = 0;
  let b0, d0, e0, bb, dd, ee;
  for (let i = 20; i >= 0; i--) {
    b0 = z * b1 - b2 + a[i];
    d0 = b1 + z * d1 - d2;
    e0 = 2 * d1 + z * e1 - e2;
    bb = b2; dd = d2; ee = e2;
    b2 = b1; b1 = b0; d2 = d1; d1 = d0; e2 = e1; e1 = e0;
  }
  // after the loop b1 = b[0], bb = b[2]
  const s1 = (d1 - dd) / 2, s2 = (e1 - ee) / 2;
  return [x / 4 - 1 + (b1 - bb) / 2, x / 4 + D * s1, x / 4 + DD * s1 + D * D * s2];
}

// ---------------------------------------------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------------------------------------------

const key = (...s) => s.slice().sort().join("|");
const index = (list, names, value) => new Map(list.map(r => [key(...names(r)), value(r)]));
let SATURATED = null;
/**
 * The saturated solutions that the ion model was compared with (src/data/salt-crystals.json): pair of ions → { I, T, follows }. follows: their solubilities up to T
 * came out with one fitted number, so the pair is good up to there; otherwise only the strength at saturation is known, not the activities.
 */
function saturated() {
  if (SATURATED) return SATURATED;
  SATURATED = new Map();
  for (const c of crystalData.crystals) {
    if (!c.I_saturated) continue;
    const k = key(...Object.keys(c.ions)), was = SATURATED.get(k), now = { I: c.I_saturated, T: c.T_K[1], follows: !c.activity_correction };
    if (!was || now.T > was.T) SATURATED.set(k, now);
  }
  return SATURATED;
}
const tables = data => ({
  PAIRS: index(data.pairs, r => [r.cation, r.anion], r => r),
  THETA: index(data.theta, r => r.ions, r => r.theta),
  PSI: index(data.psi, r => r.ions, r => r.psi),
  LAMBDA: index(data.lambda, r => r.species, r => r.lambda),
  ZETA: index(data.zeta, r => r.species, r => r.zeta),
});
const SHIPPED = tables(pitzerData), OTHER = new WeakMap();   // OTHER: numbers of one's own, indexed once
const REACT = new Set(pitzerData.react.map(r => key(...r)));

/** The record of a pair of ions in src/data/pitzer.json, or null. */
export const pitzerPair = (a, b) => SHIPPED.PAIRS.get(key(a, b)) ?? null;
/** The ionic strength above which a solution of this pair alone is refused at every temperature, mol/kg; 0 for a pair without numbers. */
export const pitzerRefuses = (a, b) => { const r = pitzerPair(a, b), s = saturated().get(key(a, b)); return r ? LIMITS.refuse_factor * Math.max(r.I_max ?? LIMITS.I_unchecked, s?.follows ? s.I : 0) : 0; };

/**
 * Pitzer's model for a list of species. The interface is that of src/thermo/electrolyte/model.js.
 * @param {string[]} ids  species of src/data/ions.json, without water
 * @param {object} [data]  other numbers in the form of src/data/pitzer.json (a test, or numbers of one's own)
 */
export function pitzerModel(ids, data) {
  const { PAIRS, THETA, PSI, LAMBDA, ZETA } = data ? OTHER.get(data) ?? (OTHER.set(data, tables(data)), OTHER.get(data)) : SHIPPED;
  const n = ids.length;
  const z = ids.map(id => speciesRecord(id).charge);
  const az = z.map(Math.abs), half = z.map(v => v * v / 2);
  const cat = [], an = [], neu = [];
  z.forEach((v, i) => (v > 0 ? cat : v < 0 ? an : neu).push(i));

  // the terms that exist, by position
  const pairs = [], mix = [], trip = [], lam = [];
  for (const c of cat) for (const a of an) {
    const r = PAIRS.get(key(ids[c], ids[a]));
    if (!r) continue;
    const two = az[c] >= 2 && az[a] >= 2;
    pairs.push({ i: c, j: a, r, a1: two ? 1.4 : 2, a2: 12, c: 1 / (2 * Math.sqrt(az[c] * az[a])) });
  }
  for (const g of [cat, an]) for (let p = 0; p < g.length; p++) for (let q = p + 1; q < g.length; q++) {
    const i = g[p], j = g[q], th = THETA.get(key(ids[i], ids[j]));
    if (th || az[i] !== az[j]) mix.push({ i, j, th, unequal: az[i] !== az[j] });
    for (const k of g === cat ? an : cat) {
      const a = PSI.get(key(ids[i], ids[j], ids[k]));
      if (a) trip.push({ i, j, k, a });
    }
  }
  for (const k of neu) {
    for (let s = 0; s < n; s++) {
      if (z[s] === 0 && s < k) continue;
      const a = LAMBDA.get(key(ids[k], ids[s]));
      if (a) lam.push({ i: k, j: s, a });
    }
    for (const c of cat) for (const a of an) {
      const q = ZETA.get(key(ids[k], ids[c], ids[a]));
      if (q) trip.push({ i: k, j: c, k: a, a: q });
    }
  }

  let atT = null;
  const terms = T => {
    if (atT?.T === T) return atT;
    const dh = debyeHueckel(T);
    return (atT = {
      T, A: dh.A, dA: dh.dA_dT,
      pairs: pairs.map(p => ({ b0: term(p.r.beta0, T), b1: term(p.r.beta1, T), b2: term(p.r.beta2, T), c: term(p.r.Cphi, T).map(v => v * p.c) })),
      mix: mix.map(p => term(p.th, T)), trip: trip.map(p => term(p.a, T)), lam: lam.map(p => term(p.a, T)),
    });
  };

  /** J(x_ab) - (J(x_aa) + J(x_bb)) / 2 and its derivatives; the same for every pair with these charges, so kept until r changes. */
  const unequal = (t, r, a, b) => {
    if (t.r !== r) { t.r = r; t.J = new Map(); }
    const k = Math.min(a, b) * 100 + Math.max(a, b);
    if (!t.J.has(k)) {
      const x = 6 * t.A * r, J = jFunction(a * b * x), Ja = jFunction(a * a * x), Jb = jFunction(b * b * x);
      t.J.set(k, J.map((v, o) => v - (Ja[o] + Jb[o]) / 2));
    }
    return t.J.get(k);
  };

  /**
   * g and its derivatives with the numbers of one kind: k = 0 the values at T, k = 1 their temperature derivatives
   * (g is linear in them, except in A inside Etheta, which is handled there).
   */
  function gibbs(t, k, m, second) {
    const grad = new Array(n).fill(0);
    const hess = second ? Array.from({ length: n }, () => new Array(n).fill(0)) : null;
    const gIi = second ? new Array(n).fill(0) : null, gZi = second ? new Array(n).fill(0) : null;
    let I = 0, Z = 0;
    for (let i = 0; i < n; i++) { I += m[i] * half[i]; Z += m[i] * az[i]; }
    I = Math.max(I, 1e-20);   // pure water: the slopes are infinite at I = 0
    const r = Math.sqrt(I), A = k ? t.dA : t.A, u = 1 + B_DH * r, L = Math.log(u);
    let g = -4 * A * I / B_DH * L;
    let gI = -2 * A * (r / u + 2 / B_DH * L), gII = -2 * A * (1 / (2 * r * u * u) + 1 / (r * u)), gZ = 0;
    const pair = (i, j, v) => {   // v m_i m_j
      g += v * m[i] * m[j]; grad[i] += v * m[j]; grad[j] += v * m[i];
      if (second) { hess[i][j] += v; hess[j][i] += v; }
    };
    const withI = (i, j, d1, d2) => {   // m_i m_j w(I), w' = d1, w'' = d2
      gI += m[i] * m[j] * d1;
      if (second) { gII += m[i] * m[j] * d2; gIi[i] += m[j] * d1; gIi[j] += m[i] * d1; }
    };
    pairs.forEach((p, q) => {
      const v = t.pairs[q], [g1, h1, k1] = gFunction(p.a1 * r);
      const [g2, h2, k2] = v.b2[0] || v.b2[1] ? gFunction(p.a2 * r) : [0, 0, 0];
      const C = v.c[k];
      pair(p.i, p.j, 2 * (v.b0[k] + v.b1[k] * g1 + v.b2[k] * g2) + Z * C);
      withI(p.i, p.j, 2 * (v.b1[k] * h1 + v.b2[k] * h2) / I, 2 * (v.b1[k] * k1 + v.b2[k] * k2) / (I * I));
      gZ += m[p.i] * m[p.j] * C;
      if (second) { gZi[p.i] += m[p.j] * C; gZi[p.j] += m[p.i] * C; }
    });
    mix.forEach((p, q) => {
      let w = t.mix[q][k], w1 = 0, w2 = 0;
      if (p.unequal) {
        const a = az[p.i], b = az[p.j], [s0, s1, s2] = unequal(t, r, a, b), c = a * b / 4;
        if (!k) { w += c / I * s0; w1 = c / I ** 2 * (s1 / 2 - s0); w2 = c / I ** 3 * (s2 / 4 - 1.5 * s1 + 2 * s0); }
        else { const f = t.dA / t.A; w += f * c / I * s1; w1 = f * c / I ** 2 * (s2 / 2 - s1); }   // no second derivative by I and T
      }
      pair(p.i, p.j, 2 * w);
      if (p.unequal) withI(p.i, p.j, 2 * w1, 2 * w2);
    });
    trip.forEach((p, q) => {
      const v = t.trip[q][k], a = m[p.i], b = m[p.j], c = m[p.k];
      g += v * a * b * c; grad[p.i] += v * b * c; grad[p.j] += v * a * c; grad[p.k] += v * a * b;
      if (second) for (const [i, j, w] of [[p.i, p.j, c], [p.i, p.k, b], [p.j, p.k, a]]) { hess[i][j] += v * w; hess[j][i] += v * w; }
    });
    lam.forEach((p, q) => {
      const v = t.lam[q][k];
      if (p.i === p.j) {
        g += v * m[p.i] ** 2; grad[p.i] += 2 * v * m[p.i];
        if (second) hess[p.i][p.i] += 2 * v;
      } else pair(p.i, p.j, 2 * v);
    });
    if (second) {
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        hess[i][j] += half[i] * gIi[j] + half[j] * gIi[i] + half[i] * half[j] * gII + az[i] * gZi[j] + az[j] * gZi[i];
      }
    }
    for (let i = 0; i < n; i++) grad[i] += half[i] * gI + az[i] * gZ;
    return { g, grad, hess, I };
  }

  const checkInput = (T, m) => {
    if (!Array.isArray(m) && !ArrayBuffer.isView(m) || m.length !== n) throw fail("BAD_INPUT", `Ions in water: ${n} molalities are needed (${ids.join(", ")}), found ${m?.length ?? typeof m}.`);
    for (let i = 0; i < n; i++) if (!(m[i] >= 0 && Number.isFinite(m[i]))) throw fail("BAD_INPUT", `Ions in water: the molality of ${ids[i]} must be zero or more, found ${m[i]}.`);
    if (!Number.isFinite(T)) throw fail("BAD_INPUT", `Ions in water: the temperature must be a number in K, found ${T}.`);
  };

  function evaluate(T, m, opts = {}) {
    checkInput(T, m);
    const t = terms(T), second = opts.derivatives === true;
    const v = gibbs(t, 0, m, second);
    let tot = 0, s = 0;
    for (let i = 0; i < n; i++) { tot += m[i]; s += m[i] * v.grad[i]; }
    const lnWater = -M_WATER * (tot + s - v.g);
    const out = { T_K: T, ionicStrength: tot > 0 ? v.I : 0, lnGamma: v.grad, lnWater, osmotic: tot > 0 ? -lnWater / (M_WATER * tot) : 1 };
    if (second) {
      out.dlnGamma_dm = v.hess;
      out.dlnWater_dm = ids.map((_, j) => -M_WATER * (1 + m.reduce((a, mi, i) => a + mi * v.hess[i][j], 0)));
      const d = gibbs(t, 1, m, false);
      out.dlnGamma_dT = d.grad;
      out.dlnWater_dT = -M_WATER * (m.reduce((a, mi, i) => a + mi * d.grad[i], 0) - d.g);
    }
    return out;
  }

  /**
   * May the model be used at this state? Throws where it must not be (a missing main pair, too concentrated; in the strict
   * range mode also outside a pair's temperatures) and returns the warnings otherwise. Meant for the answer of a solver, not
   * for its trial points.
   * @returns {{code: string, message: string}[]}
   */
  function check(T, m) {
    const known = saturated();
    checkInput(T, m);
    debyeHueckel(T);
    const warnings = [], main = i => m[i] > LIMITS.main_mol_kg;
    const net = m.reduce((a, v, i) => a + v * z[i], 0), eq = m.reduce((a, v, i) => a + v * az[i], 0);
    if (Math.abs(net) > 1e-6 * Math.max(eq, 1e-6)) {
      throw fail("BAD_INPUT", `Ions in water: the solution is not electrically neutral: ${net > 0 ? "+" : ""}${+net.toPrecision(4)} mol of charge per kg of water. Check the molalities.`, { net_charge_mol_kg: net });
    }
    let I = 0;
    for (let i = 0; i < n; i++) I += m[i] * half[i];
    const missing = [], small = [], unchecked = [], poor = [], cold = [], estimated = [], mine = [];
    let far = 0;   // K beyond the temperatures of the pairs
    let share = 0, reach = 0, met = 0;
    for (const c of cat) for (const a of an) {
      if (!(m[c] > 0 && m[a] > 0) || REACT.has(key(ids[c], ids[a]))) continue;
      const name = `${ids[c]} with ${ids[a]}`, r = PAIRS.get(key(ids[c], ids[a]));
      if (!r) {
        if (main(c) && main(a)) missing.push(name);
        else if ((main(c) || main(a)) && Math.min(m[c], m[a]) > LIMITS.trace_mol_kg) small.push(name);
        continue;
      }
      const w = m[c] * az[c] * m[a] * az[a], s = r.tier === "user" ? null : known.get(key(ids[c], ids[a])), good = s?.follows ? s : null, own = Math.max(r.I_max ?? LIMITS.I_unchecked, good?.I ?? 0);
      share += w; reach += w * own; met += w * Math.max(own, s && T <= s.T + LIMITS.both_K ? s.I : 0);
      if (r.tier === "estimate" && Math.min(m[c], m[a]) > LIMITS.trace_mol_kg) estimated.push(`${name}${r.like ? ` (taken from ${r.like})` : ""}`);
      if (r.tier === "user" && Math.min(m[c], m[a]) > LIMITS.trace_mol_kg) mine.push(`${name}${r.I_max ? "" : ` (no strength given: ${LIMITS.I_unchecked} mol/kg is taken as their limit)`}`);
      if (!(main(c) && main(a))) continue;
      if (r.tier === "estimate" || r.tier === "user") { /* named above */ } else if (!r.checked) unchecked.push(name);
      else if (!r.I_max) poor.push(`${name} (${r.checked.salt} is off by up to ${r.checked.largest_deviation_percent} %)`);
      const single = r.T_K[0] === r.T_K[1], lo = r.T_K[0] - (single ? LIMITS.T_margin_K : 0), hi = Math.max(r.T_K[1] + (single ? LIMITS.T_margin_K : 0), good?.T ?? 0);
      if (T < lo - 1e-9 || T > hi + 1e-9) far = Math.max(far, lo - T, T - hi), cold.push(`${name} (${single ? "known at 25 °C only" : `known from ${(lo - 273.15).toFixed(0)} to ${(hi - 273.15).toFixed(0)} °C`})`);
    }
    if (missing.length) {
      throw fail("MISSING_DATA", `Pitzer model: no numbers for ${missing.join("; ")}, and both ions are main ones (above ${LIMITS.main_mol_kg} mol/kg). Taking them as zero would give a wrong answer without notice, so this solution is refused.`, { missing });
    }
    // a solution no stronger than a saturated one whose strength was measured is not refused: how strong it is, is known; the rest is a warning
    const limit = share > 0 ? reach / share : Infinity, ends = I <= LIMITS.saturated_factor * met / share;
    if (I > LIMITS.refuse_factor * limit && !ends) {
      throw failRange("OUT_OF_RANGE", `Pitzer model: too concentrated. The ionic strength is ${I.toFixed(1)} mol/kg; the ion pairs here were compared with measured values up to ${limit.toFixed(1)} mol/kg, and the error grows fast beyond it (refused above ${LIMITS.refuse_factor} times that).`,
        { ionic_strength_mol_kg: I, compared_up_to_mol_kg: limit });
    }
    if (I > limit * (1 + 1e-9)) {
      // beyond both at once nothing holds the numbers: 8.4 mol/kg HCl at 107 degC gives 2.5 times the measured pressure of HCl (2026-12-30-05)
      if (far > LIMITS.both_K && I > LIMITS.both_factor * limit && !ends) {
        throw failRange("OUT_OF_RANGE", `Pitzer model: too concentrated for this temperature. The ionic strength, ${I.toFixed(1)} mol/kg, is above ${limit.toFixed(1)} mol/kg, up to which these ion pairs were compared with measured values, and ${(T - 273.15).toFixed(1)} °C is outside the temperatures of ${cold.join("; ")}. Far beyond one of the two is allowed with a warning, not beyond both.`,
          { ionic_strength_mol_kg: I, compared_up_to_mol_kg: limit, T_K: T });
      }
      const text = `Pitzer model: the ionic strength, ${I.toFixed(1)} mol/kg, is above ${limit.toFixed(1)} mol/kg, up to which these ion pairs were compared with measured values. This is an extrapolation, not data.`;
      if (strictRanges()) throw failRange("OUT_OF_RANGE", `${text} The strict range mode refuses it.`, { ionic_strength_mol_kg: I, compared_up_to_mol_kg: limit });
      warnings.push({ code: "concentration", message: text });
    }
    if (cold.length) {
      const text = `Pitzer model: ${(T - 273.15).toFixed(1)} °C is outside the temperatures of ${cold.join("; ")}. This is an extrapolation, not data.`;
      if (strictRanges()) throw failRange("OUT_OF_RANGE", `${text} The strict range mode refuses it.`, { T_K: T });
      warnings.push({ code: "temperature", message: text });
    }
    if (small.length) warnings.push({ code: "missing_pair", message: `Pitzer model: no numbers for ${small.join("; ")}; taken as zero, because one of the two ions is below ${LIMITS.main_mol_kg} mol/kg. The activity of that ion is less certain.` });
    if (poor.length) warnings.push({ code: "poor_pair", message: `Pitzer model: the numbers for ${poor.join("; ")} do not follow the measured values well.` });
    if (unchecked.length) warnings.push({ code: "unchecked_pair", message: `Pitzer model: the numbers for ${unchecked.join("; ")} were not compared with measured values in CHEPTA.` });
    if (estimated.length) warnings.push({ code: "estimated_pair", message: `Pitzer model: the numbers for ${estimated.join("; ")} are an estimate from a similar salt, not data.` });
    if (mine.length) warnings.push({ code: "own_pair", message: `Pitzer model: your own numbers are used for ${mine.join("; ")}.` });
    const noMix = [];
    for (const g of [cat, an]) for (let p = 0; p < g.length; p++) for (let q = p + 1; q < g.length; q++) {
      if (main(g[p]) && main(g[q]) && !REACT.has(key(ids[g[p]], ids[g[q]])) && !THETA.has(key(ids[g[p]], ids[g[q]]))) noMix.push(`${ids[g[p]]} with ${ids[g[q]]}`);
    }
    if (noMix.length) warnings.push({ code: "missing_mixing", message: `Pitzer model: no mixing term for ${noMix.join("; ")} (two ions of the same sign); taken as zero. The effect is usually a few per cent.` });
    return warnings;
  }

  const main = (m, i) => m[i] > LIMITS.main_mol_kg;
  /**
   * The pairs of a cation and an anion that take part, and where their numbers come from; tier null: no numbers, taken as zero. heat: its heat of dilution was
   * compared with measured ones; main: both ions are main ones.
   */
  function pairsUsed(m) {
    const out = [];
    for (const c of cat) for (const a of an) {
      if (!(Math.min(m[c], m[a]) > LIMITS.trace_mol_kg) || REACT.has(key(ids[c], ids[a]))) continue;
      const r = PAIRS.get(key(ids[c], ids[a]));
      out.push({ ions: [ids[c], ids[a]], tier: r?.tier ?? null, heat: !!r?.heat, main: main(m, c) && main(m, a), ...(r?.like ? { like: r.like } : {}) });
    }
    return out;
  }

  return { name: "PITZER", species: ids.slice(), charge: z, evaluate, check, pairs: pairsUsed };
}
