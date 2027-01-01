/**
 * Electrolyte NRTL for salts in water with methanol or ethanol (proposal 0035, step E11, second part). The same interface as enrtl.js, which stays the model where no alcohol is.
 *
 * One function, the excess Gibbs energy over R T of w mol of free water, n_s of the alcohols and n_i of the ions, X_i = n_i |z_i|; every activity is an exact derivative of it
 * (src/util/jets.js), so the Gibbs-Duhem equation and the link between activity and heat hold in every mixture:
 *
 *   G = sum_m n_m S_m/D_m + sum_i X_i U_i/V_i - sum_i X_i (g_iw tau_iw + tau_wi) - (4 A J/rho) ln(1 + rho sqrt(J/N)) + sum_i n_i z_i^2 L/(2 r) (1/eps - 1/eps_w) + sum_ca P_ca T_ca
 *   centre molecule m: D_m = sum n_m' G_m'm + sum_i X_i g_im, S_m each term times its tau;   centre ion i: V_i = sum n_m g_mi + E, U_i = sum n_m g_mi tau_mi
 *     Y. Song, C.-C. Chen, Ind. Eng. Chem. Res. 48 (2009) 7788, as read in the open IDAES package 2.14.0 (eos/enrtl.py); g of an ion: the mean over the opposite ions, tau = -ln(g)/0.2
 *   molecules with each other: the NRTL pairs of CHEPTA with their own alpha, so without salt this is the NRTL equation, and without alcohol it is enrtl.js
 *   A = A_water (V_w/V)^(1/2) (eps_w/eps)^(3/2);  V, eps of the free solvents: volumes added, permittivity averaged by mass (IDAES, equations 77 and 78)
 *   Born term: the electrical energy of moving an ion from water to the mixture, L = e^2/(4 pi eps0 k T), radius r = 3 Angstrom for every ion
 *   T_ca = w_s (t1 + t2 w_w + u P/N): what the Born term leaves of the energy of moving the salt, fitted (CHEPTA's own addition); w_s, w_w mass fractions of the free solvents,
 *     P_ca = X_c X_a / E, the salt in moles of charge
 *
 * Water bound to the cations as in enrtl.js, where the alcohol competes for the places in proportion to q = b/(W + b), b = sum share_s n_s (0 in water, 1 in dry alcohol):
 *   G_total(W, n) = G(w, n) - sum_ca P_ca/z_c N_ca ln((1 + K (a_w + k q)) / (1 + K)),   w = W - bound, stationary in the bound water; k: "place" of the data file
 *
 * Scale: ions in mol per kg of all water, reference infinite dilution in pure water; the alcohol's activity is that of its pure liquid = 1. A dissolved molecule (CO2, acetic
 * acid) is taken as in water without the alcohol, an estimate that the answer names.
 */
import enrtlData from "../../data/enrtl.json" with { type: "json" };
import pitzerData from "../../data/pitzer.json" with { type: "json" };
import { species as speciesRecord } from "./ions.js";
import { debyeHueckel, permittivity, M_WATER } from "./water.js";
import { psat } from "../iapws/if97.js";
import { componentRecord } from "../components.js";
import { createSystem } from "../system.js";
import { LIMITS, term } from "./pitzer.js";
import { pairsOf, ENRTL_REFUSE } from "./enrtl.js";
import { alcoholData as data, alcoholOf, alcoholPair, saltsWith } from "./alcohols.js";
import { fail, failRange } from "../../util/errors.js";
import { pieces } from "../../util/interpolate.js";
import { jets } from "../../util/jets.js";
import { quietly, strictRanges } from "../../util/ranges.js";

const AL = enrtlData.alpha, RHO = enrtlData.rho, NW = 1 / M_WATER, TINY = 1e-30, T0 = 298.15;
/** Water's permittivity at 1 atm or its vapour pressure, kept as polynomials: it is asked at every new temperature. */
const eps = pieces(T => permittivity(T, Math.max(101.325, psat(T))), { from: 273.15, to: 473.15, width: 10 });
const BJERRUM = 1.671008e5;   // e^2/k in Angstrom K, the constant of water.js
const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const REACT = new Set(pitzerData.react.map(r => key(...r)));
/** exp(-0.2 tau) of a number and its slope by T */
const boltzmann = (p, T) => { const [t, d] = term(p, T), g = Math.exp(-AL * t); return [g, -AL * d * g]; };

/** Two ions above this strength (mol per kg of water and alcohol) need their numbers with the alcohol: less than in water, because salts dissolve less there. */
const MAIN_WITH_ALCOHOL = 0.02;
/**
 * @param {string[]} ids  dissolved species, with one or two of "solvent methanol", "solvent ethanol"
 */
export function enrtlAlcoholModel(ids, parameters = null) {
  const n = ids.length, z = ids.map(id => speciesRecord(id).charge), az = z.map(Math.abs);
  const sol = [], cat = [], an = [], neu = [];
  ids.forEach((id, i) => (alcoholOf(id) ? sol : z[i] > 0 ? cat : z[i] < 0 ? an : neu).push(i));
  const names = sol.map(i => alcoholOf(ids[i])), ns = sol.length, nm = 1 + ns, ions = [...cat, ...an], nc = cat.length, K = nm + ions.length;   // y = [free water, alcohols, ions]
  const labels = names.map(s => componentRecord(s).name), MW = [M_WATER, ...names.map(s => componentRecord(s).MW / 1000)];
  const share = names.map(s => data.solvents[s].share), zi = ions.map(i => az[i]);
  const sides = [{ own: cat.map((_, k) => nm + k), other: an.map((_, k) => nm + nc + k) }, { own: an.map((_, k) => nm + nc + k), other: cat.map((_, k) => nm + k) }];
  const water = cat.map(c => an.map(a => pairsOf(parameters)(ids[c], ids[a])));
  const mixed = names.map(s => cat.map(c => an.map(a => alcoholPair(s, ids[c], ids[a]))));
  const bound = [];
  water.forEach((r, c) => r.forEach((p, a) => { if (p?.bound_water) bound.push({ c: nm + c, a: nm + nc + a, zc: zi[c], N: p.bound_water.N, lnK: p.bound_water.lnK, place: data.place[ids[cat[c]]] ?? 1 }); }));
  const lam = [], zet = [];
  for (const r of pitzerData.lambda) { const [i, j] = r.species.map(s => ids.indexOf(s)); if (i >= 0 && j >= 0) lam.push({ i, j, a: r.lambda }); }
  for (const r of pitzerData.zeta) { const q = r.species.map(s => ids.indexOf(s)); if (q.every(i => i >= 0)) zet.push({ q, a: r.zeta }); }
  let nrtl = null;
  /** tau_ij = a + b/T + c ln T and exp(-alpha tau) of two molecules, each with its slope */
  const between = T => { const { a, b, c, alpha } = nrtl ??= quietly(() => createSystem({ components: ["water", ...names], model: "NRTL" }).nrtlNumbers);
    return a.map((r, i) => r.map((_, j) => { const t = a[i][j] + b[i][j] / T + c[i][j] * Math.log(T), d = -b[i][j] / (T * T) + c[i][j] / T, al = alpha[i][j], G = Math.exp(-al * t); return { G: [G, -al * d * G], tG: [t * G, d * G * (1 - al * t)] }; })); };

  // ---- everything that depends on the temperature only: [value, slope]
  let atT = null;
  function terms(T) {
    if (atT?.T === T) return atT;
    const dh = debyeHueckel(T), f = 1 / Math.sqrt(M_WATER), h = 0.05, lo = Math.max(T - h, 273.15), up = Math.min(T + h, 473.15), e = eps(T);
    const cube = pick => Array.from({ length: nm }, (_, m) => cat.map((_c, c) => an.map((_a, a) => pick(m, c, a))));
    const g = (k, k2) => cube((m, c, a) => boltzmann(m ? mixed[m - 1][c][a].numbers[k2] : water[c][a]?.[k] ?? [enrtlData.trace[k]], T));
    const turn = q => q.map(t => an.map((_, a) => cat.map((__, c) => t[c][a])));
    const w = g("tau_wca", "tau_sca"), s = g("tau_caw", "tau_cas");
    return (atT = {
      T, A: [dh.A * f, dh.dA_dT * f], w: [w, turn(w)], s: [s, turn(s)],
      tau: between(T),
      eps: [[e, (eps(up) - eps(lo)) / (up - lo)], ...names.map(x => { const [a, b] = data.solvents[x].eps; return [a + b * (1 / T - 1 / T0), -b / (T * T)]; })],
      vol: [term(data.water_volume_cm3_mol, T), ...names.map(x => term(data.solvents[x].volume_cm3_mol, T))],
      move: names.map((_, k) => cat.map((_c, c) => an.map((_a, a) => { const q = mixed[k][c][a].numbers; return [term(q.t1, T), term(q.t2, T), term(q.u, T)]; }))),
      bound: bound.map(b => term(b.lnK, T)),
    });
  }

  // ---- G as a jet. place[k]: the variable that y[k] is, or -1; it: that of the temperature
  const one = jets(1, 200), all = jets(K + 1, 200);
  function gibbs(J, t, y, place, it) {
    J.reset();
    const Y = Array.from(y, (v, k) => J.variable(v, place[k])), par = ([v, d]) => J.of(v, d, 0, it);
    const out = J.constant(0), weighted = (list, ps) => { const r = J.constant(0); list.forEach((j, q) => J.into(r, J.mul(Y[j], par(ps[q])))); return r; };
    const D = [], S = [];
    for (let m = 0; m < nm; m++) {
      const d = J.constant(0), s = J.constant(0);
      for (let i = 0; i < nm; i++) { if (i === m) { J.into(d, Y[i]); continue; } const q = t.tau[i][m]; J.into(d, J.mul(Y[i], par(q.G))); J.into(s, J.mul(Y[i], par(q.tG))); }
      D.push(d); S.push(s);
    }
    const tauOfG = g => J.scale(J.log(g), -1 / AL);
    if (nc && an.length) sides.forEach(({ own, other }, side) => {
      const e = J.constant(0); other.forEach(j => J.into(e, Y[j]));
      const inv = J.inverse(e);
      own.forEach((i, p) => {
        const V = J.sum(e, 1), U = J.constant(0);
        for (let m = 0; m < nm; m++) {
          const gw = J.mul(weighted(other, t.w[side][m][p]), inv), gs = J.mul(weighted(other, t.s[side][m][p]), inv), tw = tauOfG(gw), ts = tauOfG(gs), hs = J.mul(gs, ts);
          const nw = J.mul(Y[m], gw);
          J.into(V, nw); J.into(U, J.mul(nw, tw));
          J.into(D[m], J.mul(Y[i], gs)); J.into(S[m], J.mul(Y[i], hs));
          if (m === 0) J.into(out, J.mul(Y[i], J.add(hs, tw)), -1);
        }
        J.into(out, J.mul(Y[i], J.div(U, V)));
      });
    });
    for (let m = 0; m < nm; m++) J.into(out, J.mul(Y[m], J.div(S[m], D[m])));
    const N = J.constant(0), I = J.constant(1e-20), solvent = J.constant(0), mass = J.constant(0), vol = J.constant(0), polar = J.constant(0), Z2 = J.constant(0);
    for (let m = 0; m < nm; m++) { J.into(N, Y[m]); J.into(solvent, Y[m]); J.into(mass, Y[m], MW[m]); J.into(vol, J.mul(Y[m], par(t.vol[m]))); J.into(polar, J.mul(Y[m], par(t.eps[m])), MW[m]); }
    ions.forEach((_, k) => { J.into(N, Y[nm + k], 1 / zi[k]); J.into(I, Y[nm + k], zi[k] / 2); J.into(Z2, Y[nm + k], zi[k]); });
    const invMass = J.inverse(mass), e = J.mul(polar, invMass), ratio = J.div(par(t.eps[0]), e), v = J.div(J.mul(solvent, par(t.vol[0])), vol);
    const A = J.mul(par(t.A), J.mul(J.power(v, 0.5), J.power(ratio, 1.5)));
    const u = J.sum(J.constant(1), 1, J.power(J.div(I, N), 0.5), RHO);
    J.into(out, J.mul(J.mul(A, I), J.log(u)), -4 / RHO);
    const L = BJERRUM / t.T, invT = J.of(L, -L / t.T, 2 * L / (t.T * t.T), it);
    J.into(out, J.mul(J.mul(Z2, invT), J.sum(J.inverse(e), 1, J.inverse(par(t.eps[0])), -1)), 1 / (2 * data.born_radius_A));
    if (nc && an.length) {
      const anions = J.constant(0); an.forEach((_, a) => J.into(anions, Y[nm + nc + a]));
      const invE = J.inverse(anions), wW = J.scale(J.mul(Y[0], invMass), MW[0]), invN = J.inverse(N);
      for (let k = 0; k < ns; k++) {
        const wS = J.scale(J.mul(Y[1 + k], invMass), MW[1 + k]);
        cat.forEach((_, c) => an.forEach((__, a) => {
          const P = J.mul(J.mul(Y[nm + c], Y[nm + nc + a]), invE), [t1, t2, uu] = t.move[k][c][a];
          const q = J.add(par(t1), J.mul(par(t2), wW));
          if (uu[0] || uu[1]) J.into(q, J.mul(J.mul(par(uu), P), invN));
          J.into(out, J.mul(J.mul(P, wS), q));
        }));
      }
    }
    return { out, N };
  }
  /** The places on the cations as a jet in [water, alcohols, ions, T, ln a_w of the free liquid]: minus sum P N/z ln((1 + K (a + k q))/(1 + K)). */
  const places = jets(K + 2, 60);
  function binding(J, t, y, W, la, place, it, il) {
    J.reset();
    const out = J.constant(0);
    if (!bound.length) return out;
    const Y = Array.from(y, (v, k) => J.variable(k ? v : W, place[k])), a = J.of(Math.exp(la), Math.exp(la), Math.exp(la), il);
    const b = J.constant(0); for (let k = 0; k < ns; k++) J.into(b, Y[1 + k], share[k]);
    const q = J.div(b, J.add(Y[0], b)), E = J.constant(0);
    for (let k = nm + nc; k < K; k++) J.into(E, Y[k]);
    const inv = J.inverse(E);
    bound.forEach((r, i) => {
      const [l, dl] = t.bound[i], k = Math.exp(l), Kb = J.of(k, k * dl, k * dl * dl, it), P = J.mul(J.mul(Y[r.c], Y[r.a]), inv);
      const top = J.sum(J.constant(1), 1, J.mul(Kb, J.sum(a, 1, q, r.place)), 1), low = J.sum(J.constant(1), 1, Kb, 1);
      J.into(out, J.mul(P, J.sum(J.log(top), 1, J.log(low), -1)), -r.N / r.zc);
    });
    return out;
  }
  const every = Array.from({ length: K }, (_, k) => k);

  const y = new Float64Array(K);
  /** What the free water f alone changes in G at the amounts y: f → [ln a_w of the free liquid, its slope]. The same terms as gibbs(), the sums that do not change with f made once. */
  function overWater(t) {
    const J = one, D0 = [], S0 = [], own = [];
    for (let m = 0; m < nm; m++) { let d = 0, s = 0; for (let i = 1; i < nm; i++) { if (i === m) d += y[i]; else { d += y[i] * t.tau[i][m].G[0]; s += y[i] * t.tau[i][m].tG[0]; } } D0.push(d); S0.push(s); }
    if (nc && an.length) sides.forEach(({ own: mine, other }, side) => {
      let e = 0; for (const j of other) e += y[j];
      mine.forEach((i, p) => {
        let V = e, U = 0, a = 0, h = 0;
        for (let m = 0; m < nm; m++) {
          let gw = 0, gs = 0; other.forEach((j, q) => { gw += y[j] * t.w[side][m][p][q][0]; gs += y[j] * t.s[side][m][p][q][0]; }); gw /= e; gs /= e;
          const hw = -gw * Math.log(gw) / AL; D0[m] += y[i] * gs; S0[m] -= y[i] * gs * Math.log(gs) / AL;
          if (m) { V += y[m] * gw; U += y[m] * hw; } else { a = gw; h = hw; }
        }
        own.push([y[i], V, U, a, h]);
      });
    });
    let n0 = 0, I = 1e-20, Z2 = 0, sol0 = 0, mass0 = 0, vol0 = 0, polar0 = 0, E = 0;
    for (let m = 1; m < nm; m++) { sol0 += y[m]; mass0 += y[m] * MW[m]; vol0 += y[m] * t.vol[m][0]; polar0 += y[m] * MW[m] * t.eps[m][0]; }
    ions.forEach((_, k) => { const v = y[nm + k]; n0 += v / zi[k]; I += v * zi[k] / 2; Z2 += v * zi[k]; if (k >= nc) E += v; });
    let t1 = 0, t2 = 0, u0 = 0;   // sum of P w_s-weights: linear in the mass of the alcohols, which f does not change
    for (let k = 0; k < ns; k++) cat.forEach((_, c) => an.forEach((__, a) => { const P = y[nm + c] * y[nm + nc + a] / E, q = t.move[k][c][a], w = P * y[1 + k] * MW[1 + k]; t1 += w * q[0][0]; t2 += w * q[1][0]; u0 += w * P * q[2][0]; }));
    const eps0 = t.eps[0][0], vol00 = t.vol[0][0], born = Z2 * BJERRUM / t.T / (2 * data.born_radius_A);
    return f => {
      J.reset();
      const line = (c, a) => J.of(c + a * f, a, 0, 0), out = J.constant(0);
      for (let m = 0; m < nm; m++) { const g = m ? t.tau[0][m].G[0] : 1, h = m ? t.tau[0][m].tG[0] : 0, q = J.div(line(S0[m], h), line(D0[m], g)); if (m) J.into(out, q, y[m]); else J.into(out, J.mul(line(0, 1), q)); }
      for (const [x, V, U, a, h] of own) J.into(out, J.div(line(U, h), line(V, a)), x);
      const N = line(sol0 + n0, 1), inv = J.inverse(line(mass0, MW[0])), polar = line(polar0, MW[0] * eps0), ratio = J.scale(J.mul(J.inverse(polar), line(mass0, MW[0])), eps0);
      const A = J.mul(J.power(J.div(line(sol0, 1), line(vol0, vol00)), 0.5), J.power(ratio, 1.5));
      J.into(out, J.mul(A, J.log(J.sum(J.constant(1), 1, J.power(N, -0.5), RHO * Math.sqrt(I)))), -4 / RHO * I * t.A[0] * Math.sqrt(vol00));
      J.into(out, ratio, born / eps0);
      const move = J.sum(J.constant(1), t1, J.mul(line(0, MW[0]), inv), t2, J.inverse(N), u0);
      J.into(out, J.mul(inv, move));
      const total = sol0 + n0 + f;
      return [J.d(out, 0) + Math.log(f / total), J.dd(out, 0, 0) + 1 / f - 1 / total];
    };
  }
  let kept = null;
  /** The free water, mol per kg of all water; y[0] is set to it. Returns ln a_w of the free liquid. */
  function free(t) {
    const at = overWater(t);
    let E = 0; for (let k = nm + nc; k < K; k++) E += y[k];
    const b = share.reduce((s, v, k) => s + v * y[1 + k], 0), q = b / (NW + b);
    const P = bound.map((r, i) => ({ v: y[r.c] * y[r.a] / E * r.N / r.zc, K: Math.exp(t.bound[i][0]), k: r.place })), most = P.reduce((s, p) => s + p.v, 0);
    if (!(most > 1e-15 * NW)) { y[0] = NW; return at(NW)[0]; }
    let lo = Math.max(NW - most, NW * 1e-9), hi = NW, f = kept && kept * NW > lo ? kept * NW : Math.max(lo + 1e-6, NW - 0.8 * most, 0.1 * NW);
    for (let it = 0; it < 100; it++) {
      const [la, slope] = at(f), a = Math.exp(la);
      let r = f - NW, d = 1;
      for (const p of P) { const den = 1 + p.K * (a + p.k * q), s = p.K * a / den; r += p.v * s; d += p.v * s * (1 - s) * slope; }
      if (r > 0) hi = f; else lo = f;
      let next = f - r / d;
      if (!(d > 0) || !(next > lo && next < hi)) next = (lo + hi) / 2;
      if (Math.abs(next - f) < 1e-14 * NW || hi - lo < 1e-14 * NW) { kept = f / NW; y[0] = f; return at(f)[0]; }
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
    const t = terms(T), second = opts.derivatives === true, who = [...sol, ...ions], per = [...sol.map(() => 1), ...zi];
    sol.forEach((i, k) => { y[1 + k] = Math.max(m[i], TINY); });
    ions.forEach((i, k) => { y[nm + k] = Math.max(m[i], TINY) * zi[k]; });
    const la = free(t), f = y[0], J = all, g = gibbs(J, t, y, every, K), B = binding(places, t, y, NW, la, every, K, K + 1), N = J.value(g.N);
    const lnGamma = new Array(n).fill(0);
    who.forEach((i, q) => { const k = 1 + q; lnGamma[i] = (J.d(g.out, k) + places.d(B, k)) * per[q] + (q < ns ? 0 : Math.log(NW)) - Math.log(N); });
    let lnWater = la + places.d(B, 0), tot = 0, I = 0;
    for (let i = 0; i < n; i++) { if (!sol.includes(i)) tot += m[i]; I += m[i] * z[i] * z[i] / 2; }
    for (const i of neu) lnWater -= M_WATER * m[i];
    let sg = 0, sz = 0;
    const lamT = lam.map(l => term(l.a, T)), zetT = zet.map(l => term(l.a, T));
    lam.forEach((l, q) => { const v = lamT[q][0]; if (l.i === l.j) { sg += v * m[l.i] ** 2; lnGamma[l.i] += 2 * v * m[l.i]; } else { sg += 2 * v * m[l.i] * m[l.j]; lnGamma[l.i] += 2 * v * m[l.j]; lnGamma[l.j] += 2 * v * m[l.i]; } });
    zet.forEach((l, q) => { const [i, j, k] = l.q, v = zetT[q][0]; sz += v * m[i] * m[j] * m[k]; lnGamma[i] += v * m[j] * m[k]; lnGamma[j] += v * m[i] * m[k]; lnGamma[k] += v * m[i] * m[j]; });
    lnWater -= M_WATER * (sg + 2 * sz);
    const out = { T_K: T, ionicStrength: I, lnGamma, lnWater, osmotic: tot > 0 ? -lnWater / (M_WATER * tot) : 1, free_water: f / NW };
    if (!second) return out;

    // ---- slopes at constant water: f and la move with every variable j (alcohols, ions, T)
    const l = K + 1, Bll = places.dd(B, l, l), dN = k => J.d(g.N, k), Lf = J.dd(g.out, 0, 0) + 1 / f - 1 / N;
    const slopeOf = j => { const Lj = J.dd(g.out, 0, j) - (j < K ? dN(j) / N : 0), fj = (places.dd(B, l, j) + Bll * Lj) / (1 - Bll * Lf); return [fj, Lf * fj + Lj]; };
    const M2 = Array.from({ length: n }, () => new Array(n).fill(0)), dW = new Array(n).fill(0), dT = new Array(n).fill(0);
    const row = (k, j, fj, lj) => J.dd(g.out, k, 0) * fj + J.dd(g.out, k, j) + places.dd(B, k, j) + places.dd(B, k, l) * lj;
    let wT = 0;
    for (let j = 1; j <= K; j++) {
      const [fj, lj] = slopeOf(j), dln = (fj + (j < K ? dN(j) : 0)) / N, u = j < K ? per[j - 1] : 1;
      who.forEach((i, q) => { const v = (row(1 + q, j, fj, lj) * per[q] - dln) * u; if (j < K) M2[i][who[j - 1]] = v; else dT[i] = v; });
      const w = (lj + places.dd(B, 0, j) + places.dd(B, 0, l) * lj) * u;
      if (j < K) dW[who[j - 1]] = w; else wT = w;
    }
    for (const i of neu) dW[i] -= M_WATER;
    lam.forEach((q, k) => { const [v, d] = lamT[k], s = 2 * v; if (q.i === q.j) { M2[q.i][q.i] += s; dW[q.i] -= M_WATER * s * m[q.i]; dT[q.i] += 2 * d * m[q.i]; wT -= M_WATER * d * m[q.i] ** 2; } else { M2[q.i][q.j] += s; M2[q.j][q.i] += s; dW[q.i] -= M_WATER * s * m[q.j]; dW[q.j] -= M_WATER * s * m[q.i]; dT[q.i] += 2 * d * m[q.j]; dT[q.j] += 2 * d * m[q.i]; wT -= 2 * M_WATER * d * m[q.i] * m[q.j]; } });
    zet.forEach((q, e) => { const [v, d] = zetT[e]; for (const [i, j, k] of [[0, 1, 2], [0, 2, 1], [1, 2, 0]].map(p => p.map(x => q.q[x]))) { M2[i][j] += v * m[k]; M2[j][i] += v * m[k]; dW[k] -= 2 * M_WATER * v * m[i] * m[j]; dT[k] += d * m[i] * m[j]; } const [i, j, k] = q.q; wT -= 2 * M_WATER * d * m[i] * m[j] * m[k]; });
    return Object.assign(out, { dlnGamma_dm: M2, dlnWater_dm: dW, dlnGamma_dT: dT, dlnWater_dT: wT });
  }

  /** What a solution is made of without its salt: mole fraction of each alcohol and kg of water and alcohol per kg of water. */
  const solventOf = m => { const a = sol.map(i => m[i]), s = a.reduce((p, q) => p + q, NW); return { x: a.map(v => v / s), kg: 1 + a.reduce((p, v, k) => p + v * MW[1 + k], 0) }; };
  /** May the model be used at this state? As that of enrtl.js: throws, or returns the warnings. */
  function check(T, m) {
    checkInput(T, m);
    debyeHueckel(T);
    const { x, kg } = solventOf(m), all_ = x.reduce((a, b) => a + b, 0), warnings = [], warn = (code, message) => warnings.push({ code, message });
    const range = (code, text, d) => { if (strictRanges()) throw failRange("OUT_OF_RANGE", `${text} The strict range mode refuses it.`, d); warn(code, text); };
    const net = m.reduce((a, v, i) => a + v * z[i], 0), eq = m.reduce((a, v, i) => a + v * az[i], 0);
    if (Math.abs(net) > 1e-6 * Math.max(eq, 1e-6)) throw fail("BAD_INPUT", `Ions in water: the solution is not electrically neutral: ${net > 0 ? "+" : ""}${+net.toPrecision(4)} mol of charge per kg of water. Check the molalities.`, { net_charge_mol_kg: net });
    let I = 0; for (let i = 0; i < n; i++) I += m[i] * z[i] ** 2 / 2;
    I /= kg;
    const main = i => m[i] / kg > LIMITS.main_mol_kg, missing = [], hot = [], guess = new Map(), noted = new Set(), far = [];
    let sum = 0, reach = 0;
    cat.forEach((c, ci) => an.forEach((a, ai) => {
      if (!(Math.min(m[c], m[a]) > LIMITS.trace_mol_kg * kg) || REACT.has(key(ids[c], ids[a]))) return;
      const p = water[ci][ai], name = `${ids[c]} with ${ids[a]}`;
      if (!p) { if (main(c) && main(a)) missing.push(name); return; }
      const w = m[c] * az[c] * m[a] * az[a];
      let top = p.I_max ?? LIMITS.I_unchecked;
      names.forEach((s, k) => {
        const q = mixed[k][ci][ai];
        if (!(x[k] > 0.01)) return;
        top = q.known ? q.I_max : Math.min(top, q.I_max);
        if (!(Math.min(m[c], m[a]) > MAIN_WITH_ALCOHOL * kg)) return;
        if (x[k] > q.x_max * (1 + 1e-9) + (q.known ? 0.02 : 0)) far.push({ s, k, q, name });
        if (!q.known) guess.set(name, labels[k]);
        else {
          if (q.far_off && I > q.far_off.I_above && x[k] < q.far_off.x_below && x[k] > (q.far_off.x_above ?? 0)) noted.add(q.far_off.text);
          if (q.tier === "estimate") noted.add(`${q.salt} with ${labels[k]} is an estimate${q.like ? ` from ${q.like}` : ""}: ${q.note}`);
          const single = q.T_K[1] - q.T_K[0] < 1, lo = q.T_K[0] - 10, hi = q.T_K[1] + 10;
          if (T < lo || T > hi) hot.push(`${q.salt} with ${labels[k]} (${single ? `${(q.T_K[0] - 273.15).toFixed(0)} °C only` : `${(q.T_K[0] - 273.15).toFixed(0)} to ${(q.T_K[1] - 273.15).toFixed(0)} °C`})`);
        }
      });
      sum += w; reach += w * top;
    }));
    if (missing.length) throw fail("MISSING_DATA", `Electrolyte NRTL: no numbers for ${missing.join("; ")}, and both ions are main ones (above ${LIMITS.main_mol_kg} mol/kg). Taking them as zero would give a wrong answer without notice, so this solution is refused.`, { missing });
    if (far.length) {
      const { s, k, q, name } = far[0], shown = v => `${+(100 * v).toPrecision(3)} mol %`;
      throw failRange("OUT_OF_RANGE", q.known
        ? `Electrolyte NRTL: ${shown(x[k])} of ${labels[k]} (without the salt); ${q.salt} was compared with measured values up to ${shown(q.x_max)}. What to do: take part of the ${labels[k].toLowerCase()} out first.`
        : `Electrolyte NRTL: no measured values of ${name} with ${labels[k]}. Up to ${shown(q.x_max)} of ${labels[k]} an estimate from ${q.like} is used; here there are ${shown(x[k])}. Known salts with ${labels[k].toLowerCase()}: ${saltsWith(s)}. What to do: take the ${labels[k].toLowerCase()} out before this unit, or the salt.`, { alcohol: s, x: x[k], x_max: q.x_max });
    }
    const limit = sum > 0 ? reach / sum : Infinity, details = { ionic_strength_mol_kg: I, compared_up_to_mol_kg: limit };
    if (I > limit * ENRTL_REFUSE) throw failRange("OUT_OF_RANGE", `Electrolyte NRTL: too concentrated. The ionic strength is ${I.toFixed(1)} mol per kg of water and alcohol; the ion pairs here were compared with measured values up to ${limit.toFixed(1)} mol/kg (refused above ${(limit * ENRTL_REFUSE).toFixed(1)}).`, details);
    if (I > limit * (1 + 1e-9)) range("concentration", `Electrolyte NRTL: the ionic strength, ${I.toFixed(1)} mol per kg of water and alcohol, is above ${limit.toFixed(1)} mol/kg, up to which these ion pairs were compared with measured values. This is an extrapolation, not data.`, details);
    if (hot.length) range("temperature", `Electrolyte NRTL: ${(T - 273.15).toFixed(1)} °C is outside the temperatures of the measured values of ${hot.join("; ")}. This is an extrapolation, not data.`, { T_K: T });
    if (guess.size && all_ > 0.01) warn("estimated_pair", `Electrolyte NRTL: ${[...guess.keys()].join("; ")} with ${[...new Set(guess.values())].join(" and ").toLowerCase()} is an estimate from a similar salt, not data: the pressure of the alcohol can be 30 % off for each mol/kg of ionic strength, that of water 3 %.`);
    for (const t of noted) warn("estimated_pair", `Electrolyte NRTL: ${t}.`);
    const mine = cat.flatMap((c, ci) => an.filter((a, ai) => water[ci][ai]?.tier === "user" && Math.min(m[c], m[a]) > LIMITS.trace_mol_kg * kg).map(a => `${ids[c]} with ${ids[a]}`));
    if (mine.length) warn("own_pair", `Electrolyte NRTL: your own numbers are used for ${mine.join("; ")}. Those for the effect of the salt on ${labels.join(" and ").toLowerCase()} are CHEPTA's, fitted beside its own numbers for water.`);
    return warnings;
  }

  function pairsUsed(m) {
    const out = [], main = i => m[i] > LIMITS.main_mol_kg, { x } = solventOf(m);
    cat.forEach((c, ci) => an.forEach((a, ai) => {
      if (!(Math.min(m[c], m[a]) > LIMITS.trace_mol_kg) || REACT.has(key(ids[c], ids[a]))) return;
      const r = water[ci][ai];
      out.push({ ions: [ids[c], ids[a]], tier: r?.tier ?? null, heat: !!r?.heat, main: main(c) && main(a), ...(r?.like ? { like: r.like } : {}) });
      names.forEach((s, k) => { const q = mixed[k][ci][ai]; if (x[k] > 1e-6) out.push({ ions: [ids[c], ids[a], s], tier: q.tier, heat: false, main: false, source_ids: q.known ? q.source_ids : [], ...(q.like ? { like: q.like } : {}) }); });
    }));
    return out;
  }
  /** Has this crystal (its ions) no measured solubility beside so much of an alcohol? Then the words for it, else null. The ions that stay dissolved may be too few for `check`. */
  function crystalBeyond(ions, m) {
    const { x } = solventOf(m), c = cat.findIndex(i => ids[i] in ions), a = an.findIndex(i => ids[i] in ions);
    for (let k = 0; c >= 0 && a >= 0 && k < names.length; k++) {
      const q = mixed[k][c][a];
      if (x[k] > 0.01 && x[k] > q.x_max * (1 + 1e-9) + (q.known ? 0.02 : 0)) return `beside ${+(100 * x[k]).toPrecision(3)} mol % of ${labels[k].toLowerCase()} is not in the data (${q.known ? "compared" : "an estimate"} up to ${+(100 * q.x_max).toPrecision(3)} mol %)`;
    }
    return null;
  }
  /** The main salt here, in words, when it was measured as one liquid with these alcohols at every composition; else null. */
  function oneLiquid(m) {
    const main = i => m[i] > LIMITS.main_mol_kg, c = cat.filter(main), a = an.filter(main);
    if (c.length !== 1 || a.length !== 1) return null;
    const q = mixed.map(k => k[cat.indexOf(c[0])][an.indexOf(a[0])]);
    return q.every(p => p.one_liquid) ? `${q[0].salt} with ${names.join(" and ")}` : null;
  }
  return { name: "ENRTL", oneLiquid, crystalBeyond, species: ids.slice(), charge: z, evaluate, check, pairs: pairsUsed, solvents: sol, solventOf };
}
