/**
 * The flash of water with salts, acids, bases and gases (proposal 0035, step E4): one liquid with ions and an ideal-gas vapour.
 *
 * The liquid is src/thermo/electrolyte/liquid.js: moles of whole components in, partial pressures p_i with exact derivatives out. A salt has
 * no partial pressure and stays in the liquid. At equilibrium p_i(l, T) = P v_i / V for every volatile component.
 *
 * Method. Unknowns: u_i = ln(v_i / l_i) of each volatile component, and T (or ln P) where it is not given, with the enthalpy or the vapour
 * fraction as the last equation. All are solved together by Newton's method, so a mixture that boils at one temperature (pure water, a trace
 * of salt) needs no case of its own. With u the amounts of a feed can never become negative, and a component that is almost all in one phase
 * makes its equation nearly straight. At given T and P the equations are the slope of the Gibbs energy, which is convex as long as the liquid
 * is stable, so there is one answer (M. L. Michelsen, Fluid Phase Equilib. 9 (1982) 1 and 21, for the two phases and their stability).
 *
 * Which phases there are: the feed is liquid when the sum of its partial pressures does not reach P. It is vapour only when nothing in it must
 * stay liquid and no drop of water with what dissolves from the vapour can exist (the dew point).
 *
 * Crystals of salts: src/equilibrium/salt-crystals.js, where the answer found here is oversaturated or too strong; otherwise that answer stands, digit for digit.
 * Not looked for: ice, and a second liquid (step E11); a molecule that would form a liquid of its own is refused.
 */
import { brent } from "../util/solve.js";
import { fail, failRange, isCheptaError } from "../util/errors.js";
import { checkComposition, checkPressure, checkTemperature } from "../util/inputs.js";
import { rachfordRice } from "./flash.js";
import { M_WATER, T_MIN, T_MAX } from "../thermo/electrolyte/water.js";
import { dissolved } from "./speciation.js";
import { saltCrystals } from "./salt-crystals.js";
import { wholeComponents } from "./whole-components.js";
import { listSalts, species as speciesRecord } from "../thermo/electrolyte/ions.js";
import { alcoholPair } from "../thermo/electrolyte/alcohols.js";
import { ENRTL_REFUSE } from "../thermo/electrolyte/enrtl.js";
import { componentRecord } from "../thermo/components.js";

const TOL = 1e-10, MAX_IT = 60, H_SCALE = 1e4, DT = 0.02;
const sum = v => v.reduce((a, b) => a + b, 0);
const C = T => `${+(T - 273.15).toFixed(2)} °C`;

/** Solve A x = b for one column, with row exchange; null when singular. */
function linear(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    if (!(Math.abs(A[p][c]) > 1e-300)) return null;
    [A[p], A[c]] = [A[c], A[p]]; [b[p], b[c]] = [b[c], b[p]];
    for (let i = c + 1; i < n; i++) {
      const f = A[i][c] / A[c][c];
      if (f === 0) continue;
      for (let j = c; j < n; j++) A[i][j] -= f * A[c][j];
      b[i] -= f * b[c];
    }
  }
  for (let i = n - 1; i >= 0; i--) { for (let j = i + 1; j < n; j++) b[i] -= A[i][j] * b[j]; b[i] /= A[i][i]; }
  return b.every(Number.isFinite) ? b : null;
}

/**
 * The flash of a liquid of src/thermo/electrolyte/liquid.js.
 * @param {object} liq
 * @param {object} words  { check(core, z) → warnings, or throws; entropy(core) } from the system
 * solids: the ids of the salts that may crystallise; null: all that CHEPTA has as crystals; []: none
 * @returns {(spec: object, opts?: object) => object}  the same specification and result as src/equilibrium/flash.js
 */
export function ionFlash(liq, { check, phaseEntropy, solids = null, tools = {} }) {
  const { ids, n, iw, names, volatile } = liq;
  const totalP = e => { let s = 0; for (const v of e.lnp) if (v !== null) s += Math.exp(v); return s; };
  const inLiquid = T => {
    if (T < T_MIN - 1e-9 || T > T_MAX + 1e-9) throw failRange("OUT_OF_RANGE", `Salts in water: a liquid at ${C(T)} is outside the range of the ion model (0 to 200 °C).`);
    return Math.min(Math.max(T, T_MIN), T_MAX);
  };
  /** Enthalpy of an evaluated liquid; one evaluated without slopes is evaluated again. */
  const hLiq = e => liq.enthalpy(e.h ? e : liq.evaluate(e.T, e.l, { slopes: "T" }));
  /**
   * What the ions add to the heat capacity, J/K per kg of water: from one more liquid, 0.5 K away. It changes slowly, so a search keeps it for
   * 10 K. It only leads the search; the answer does not depend on it.
   */
  const ionCapacity = e => {
    const d = e.T + 0.5 > T_MAX ? -0.5 : 0.5;
    try { return ((hLiq(liq.evaluate(e.T + d, e.l, { slopes: "T" })) - hLiq(e)) / d - liq.idealCapacity(e.T + d / 2, e.l)) / e.kg; } catch (err) { if (!isCheptaError(err)) throw err; return 0; }
  };
  const hVap = (T, v) => { let h = 0; for (let i = 0; i < n; i++) if (v[i] > 0) h += v[i] * liq.hGas(i, T); return h; };
  const zero = () => new Array(n).fill(0);
  const solvents = liq.roles.map((r, i) => i).filter(i => liq.roles[i].kind === "solvent");
  // Far stronger than any solution the ion model allows (its limit is near 22 mol/kg of ionic strength): such a trial is not calculated, it would
  // only fail slowly. Counted: mol of what stays in the liquid, twice (two ions at least), per kg of water
  const STRONG = 80;
  const tooStrong = l => { let s = 0; for (let i = 0; i < n; i++) if (!volatile[i]) s += l[i]; return 2 * s > STRONG * l[iw] * M_WATER || farBeyond(l); };
  // Beside an alcohol: more than 1.5 times the ionic strength at which the answer would be refused (enrtl-alcohol.js). There the ions often have no solution at all, and finding that out
  // costs a thousand evaluations each time; a salt solution on the way to an answer never needs it.
  const spirits = ids.map((id, i) => ({ id, i, kg: componentRecord(id, liq.userData).MW / 1000 })).filter(q => liq.roles[q.i].kind === "solvent");
  const ionic = spirits.length ? ids.flatMap((id, i) => {
    const q = volatile[i] || !liq.roles[i].dissolves ? {} : dissolved(id).species, ions = Object.keys(q).filter(k => speciesRecord(k).charge), c = ions.find(k => speciesRecord(k).charge > 0), a = ions.find(k => speciesRecord(k).charge < 0);
    return volatile[i] || !c || !a ? [] : [{ i, I: ions.reduce((x, k) => x + q[k] * speciesRecord(k).charge ** 2 / 2, 0), most: Object.fromEntries(spirits.map(p => [p.id, alcoholPair(p.id, c, a).I_max])) }];
  }) : [];
  function farBeyond(l) {
    let kg = l[iw] * M_WATER, all = l[iw], I = 0, most = 0;
    for (const p of spirits) { kg += l[p.i] * p.kg; all += l[p.i]; }
    const here = spirits.filter(p => l[p.i] > 0.01 * all);
    if (!here.length) return false;
    for (const q of ionic) if (l[q.i] > 0) { I += q.I * l[q.i]; for (const p of here) most = Math.max(most, q.most[p.id]); }
    return I > 1.5 * ENRTL_REFUSE * most * kg;
  }

  /** The temperature where g rises through zero, by Newton's method inside a bracket. g(T) → [value, slope]; null when it stays on one side. */
  function rising(g, lo, hi, T) {
    let a = lo, b = hi, seenLow = false, seenHigh = false;
    for (let k = 0; k < 100; k++) {
      const [f, s] = g(T);
      if (Math.abs(f) < 1e-13) return T;
      if (f < 0) { a = T; seenLow = true; } else { b = T; seenHigh = true; }
      let next = T - f / s;
      if (!(next > a && next < b)) next = f < 0 ? (seenHigh ? (a + b) / 2 : Math.min(hi, next > a ? next : a + 30)) : (seenLow ? (a + b) / 2 : Math.max(lo, next < b ? next : b - 30));
      if (Math.abs(next - T) < 1e-11 * T) { return (next === hi && f < 0 && !seenHigh) || (next === lo && f > 0 && !seenLow) ? null : next; }
      T = next;
    }
    throw fail("NO_CONVERGENCE", "Salts in water: no boiling point was found.");
  }
  /** Bubble point of z: at P its T (null when it boils at every temperature of the range, or at none), at T its P. */
  const bubbleP = (z, T) => liq.evaluate(T, z, { slopes: "T" });
  function bubbleT(z, P) {
    let e = null;
    const at = T => { e = liq.evaluate(T, z, { slopes: "T" }); const p = totalP(e); let s = 0; e.lnp.forEach((v, i) => { if (v !== null) s += Math.exp(v) * e.dlnp_dT[i]; }); return [Math.log(p / P), s / p]; };
    const T = rising(at, T_MIN, T_MAX, 373.15);
    return T === null ? { T: null, below: totalP(e) > P } : { T, e: liq.evaluate(T, z, { slopes: "T" }) };
  }

  /**
   * The drop that would be in equilibrium with the vapour y at T: what dissolves in 1 mol of water so that every other partial pressure is that
   * of the vapour. Returns { l, ratio }: ratio = p_water(drop) / p_water(vapour), below 1 where water condenses. Independent of y's water.
   */
  function drop(y, T, P) {
    if (solvents.some(i => y[i] > 0)) return dropWithAlcohol(y, T, P);
    const l = zero(); l[iw] = 1;
    const rest = y.map((v, i) => i).filter(i => i !== iw && y[i] > 0), kg = M_WATER;
    for (const i of rest) {
      const r = liq.roles[i], nu = r.species ? sum(Object.values(r.species)) : 1;
      l[i] = Math.min(20, Math.max(1e-18, Math.exp((Math.log(y[i] * P) - liq.lnK(i, T)) / nu))) * kg;
    }
    let e = null;
    if (rest.some(i => liq.roles[i].dissolves)) {
      for (let it = 0; ; it++) {
        if (it > 80) throw fail("NO_CONVERGENCE", "Salts in water: no dew point was found.");
        e = liq.evaluate(T, l, { slopes: true });
        const b = rest.map(i => Math.log(y[i] * P) - e.lnp[i]);
        const big = Math.max(...b.map(Math.abs));
        if (big < 1e-11) break;
        const x = linear(rest.map(i => rest.map(j => e.dlnp[i][j] * l[j])), b);
        if (!x) throw fail("NO_CONVERGENCE", "Salts in water: no dew point was found.");
        const step = Math.min(1, 1.5 / Math.max(...x.map(Math.abs)));
        rest.forEach((i, k) => { l[i] = Math.min(l[i] * Math.exp(step * x[k]), 60 * kg); });
        if (step === 1 && Math.max(...x.map(Math.abs)) < 1e-12) break;
      }
    } else for (const i of rest) l[i] = Math.exp(Math.log(y[i] * P) - liq.lnK(i, T)) * kg;
    e = liq.evaluate(T, l);
    return { l, e, ratio: Math.exp(e.lnp[iw]) / (y[iw] * P) };
  }
  /**
   * The same where an alcohol condenses with the water: amounts W whose partial pressures, times their sum, are those of the vapour (M. L. Michelsen 1982, the tangent plane of a
   * vapour with a liquid as the trial phase). ratio = 1 / sum of W: below 1 where a drop forms.
   */
  function dropWithAlcohol(y, T, P) {
    const who = y.map((_, i) => i).filter(i => y[i] > 0), W = zero(), goal = who.map(i => Math.log(y[i] * P));
    for (const i of who) { const r = liq.roles[i]; W[i] = i === iw || r.kind === "solvent" ? y[i] * P / Math.exp(liq.lnK(i, T)) : 1e-6; }
    const water = W[iw];
    for (const i of who) if (i !== iw && liq.roles[i].kind !== "solvent") { const r = liq.roles[i], nu = r.species ? sum(Object.values(r.species)) : 1; W[i] = Math.min(20, Math.max(1e-18, Math.exp((Math.log(y[i] * P) - liq.lnK(i, T)) / nu))) * water * M_WATER; }
    for (let it = 0; it < 100; it++) {
      const total = sum(W), e = liq.evaluate(T, W, { slopes: true }), b = who.map((i, k) => goal[k] - e.lnp[i] - Math.log(total)), big = Math.max(...b.map(Math.abs));
      if (big < 1e-11) return { l: W, e, ratio: 1 / total };
      const x = linear(who.map(i => who.map(j => (e.dlnp[i][j] + 1 / total) * W[j])), b);
      if (!x) break;
      const step = Math.min(1, 1.5 / Math.max(...x.map(Math.abs)));
      who.forEach((i, k) => { W[i] *= Math.exp(step * x[k]); });
    }
    throw fail("NO_CONVERGENCE", "Salts in water: no dew point was found.");
  }
  const wet = (z, T, P) => {
    if (!(z[iw] > 0) || T > T_MAX) {
      if (z[iw] > 0 && z[iw] * P > 0.5 * liq.psatWater(Math.min(T, 640))) throw failRange("OUT_OF_RANGE", `Salts in water: steam at ${C(T)} and ${+P.toPrecision(5)} kPa is near its dew point, above the 200 °C where the ion model ends.`);
      return false;
    }
    if (T < T_MIN) return z[iw] * P > liq.psatWater(T);
    return drop(z, T, P).ratio < 1;
  };
  function dewT(z, P) {
    // an acid gas holds water back far above its dew point: search on T
    const f = T => { const d = drop(z, T, P); return Math.log(d.ratio); };
    let lo = T_MIN, hi = Math.min(T_MAX, 373.15 + 40), fhi;
    for (;;) { try { fhi = f(hi); } catch (e) { if (!isCheptaError(e)) throw e; fhi = 1; } if (fhi > 0 || hi >= T_MAX) break; lo = hi; hi = Math.min(T_MAX, hi + 40); }
    if (!(fhi > 0)) throw failRange("OUT_OF_RANGE", "Salts in water: the dew point is above 200 °C, where the ion model ends.");
    // a first point below the dew point, from above: the drop is dilute near it and may be too strong for the model far below
    let a = hi, step = 5;
    for (;;) {
      const t = Math.max(lo, a - step); let ft;
      ft = f(t);
      if (ft <= 0) { lo = t; break; }
      hi = t; a = t; if (t <= T_MIN) return null;
    }
    return brent(f, lo, hi, { xtol: 1e-11 });
  }

  /** One phase of the feed z; or two, from u. Everything a result needs. */
  const one = (type, z, T, P) => ({ type, V: type === "vapour" ? 1 : 0, l: type === "liquid" ? z : zero(), v: type === "vapour" ? z : zero(), T, P, e: null, iterations: 0 });

  /**
   * Two phases. want: { T, P } (nothing more), { P, H }, { P, VF } or { T, VF }; from: { T, P, V } a first guess.
   */
  let stoppedDry = false;   // the last two() ended because its liquid became too strong
  let short = null;         // and because the ions make more of these gases than the components list: all of it has left, and the liquid still gives off more
  const shortOf = (t, z) => { const w = z.map((_, i) => i).filter(i => i !== iw && volatile[i] && z[i] > 0 && liq.roles[i].dissolves && !liq.roles[i].strong && liq.roles[i].kind !== "solvent" && t.a.l[i] < 1e-3 * z[i] && t.e.lnp[i] - Math.log(t.a.v[i] / t.a.V) - Math.log(t.P) > 0.01); return w.length ? w : null; };
  const tooLittle = (w, z, searched = false) => fail("BAD_INPUT", `Salts in water: the ions make more ${w.map(i => names[i]).join(" and ")} here than the stream lists, and it would leave as a gas; what stays in the water then cannot be written with the components (${names.filter((_, i) => z[i] > 0).join(", ")}). What to do: add the salt that is left to the components, for example sodium acetate where acetic acid meets NaHCO3; its flow in the feed can be zero.`, { short: w.map(i => ids[i]), searched });
  function two(z, want, from) {
    stoppedDry = false; short = null;
    const list = z.map((_, i) => i).filter(i => volatile[i] && z[i] > 0), k = list.length;
    const more = want.H !== undefined || want.VF !== undefined, freeT = want.T === undefined, m = k + (more ? 1 : 0);
    let T = want.T ?? from.T, lnP = Math.log(want.P ?? from.P);
    const stay = z.map((v, i) => (volatile[i] ? 0 : v));
    const amounts = u => {
      const l = stay.slice(), v = zero(), w = new Float64Array(k);
      list.forEach((i, q) => { l[i] = z[i] / (1 + Math.exp(u[q])); v[i] = z[i] / (1 + Math.exp(-u[q])); w[q] = v[i] * l[i] / z[i]; });
      return { l, v, w, V: sum(v) };
    };
    // first u: K-values of the feed as a liquid, then of the liquid they give, at the guessed share of vapour
    let u = null, l0 = z, V0 = from.V;
    for (let pass = 0; pass < 3; pass++) {
      let e;
      try { e = liq.evaluate(T, l0); } catch (err) { if (!isCheptaError(err) || !u) { if (!isCheptaError(err)) throw err; l0 = z.map((v, i) => (i === iw ? v : liq.roles[i].dissolves && volatile[i] ? v * 1e-3 : v)); if (pass < 2) continue; } break; }
      const L = sum(l0), K = z.map((_, i) => (e.lnp[i] === null ? 0 : Math.min(1e30, Math.exp(e.lnp[i] - lnP) * L / l0[i])));
      const V = V0 ?? Math.min(1 - 1e-9, Math.max(1e-9, rachfordRice(z, K)));
      u = Float64Array.from(list, i => Math.max(-60, Math.min(60, Math.log(Math.max(K[i], 1e-300) * V / (1 - V)))));
      l0 = amounts(u).l;
      if (V0 != null) { // keep the guessed share: water makes up the difference
        const w = Math.max(1e-3 * z[iw], Math.min((1 - 1e-6) * z[iw], z[iw] - (V - sum(amounts(u).v) + amounts(u).v[iw])));
        const q = list.indexOf(iw); u[q] = Math.log((z[iw] - w) / w); l0 = amounts(u).l;
      }
    }
    if (!u) u = Float64Array.from(list, () => 0);
    if (from.v) u = Float64Array.from(list, i => Math.max(-60, Math.min(60, Math.log(from.v[i] / (z[i] - from.v[i])))));   // from a state that is nearly it

    const equations = (uu, TT, lp) => {
      const a = amounts(uu), e = liq.evaluate(TT, a.l, { slopes: true }), r = new Float64Array(m);
      list.forEach((i, q) => { r[q] = e.lnp[i] - Math.log(a.v[i] / a.V) - lp; });
      if (want.H !== undefined) r[k] = (hVap(TT, a.v) + hLiq(e) - want.H) / H_SCALE;
      if (want.VF !== undefined) r[k] = a.V - want.VF;
      return { a, e, r, norm: Math.sqrt(sum(Array.from(r, x => x * x))) };
    };
    if (tooStrong(amounts(u).l)) return null;
    // far above its data the ion model can let water's pressure rise again when water leaves: no such liquid is stable, and a flash there has a false answer
    const stable = t => t.e.dlnp[iw][iw] > -1e-9;   // zero for pure water
    let s, dry = false;
    try { s = equations(u, T, lnP); } catch (err) { if (!isCheptaError(err)) throw err; return null; }
    if (!stable(s)) return null;
    // beside an alcohol a search that gets nowhere ends early: a trial liquid without a solution costs a hundred ordinary ones
    const spirit = solvents.some(i => z[i] > 0); let stuck = 0, lost = 0;
    let capacity = null;
    for (let it = 1; it <= MAX_IT; it++) {
      const { a, e, r } = s, J = Array.from({ length: m }, () => new Float64Array(m));
      list.forEach((i, q) => {
        for (let c = 0; c < k; c++) J[q][c] = a.w[c] * (1 / a.V - e.dlnp[i][list[c]]);
        J[q][q] -= a.l[i] / z[i];
        if (more) J[q][k] = freeT ? e.dlnp_dT[i] : -1;
      });
      if (want.H !== undefined) {
        // e.h is the partial molar enthalpy: exact slopes by the amounts
        list.forEach((i, c) => { J[k][c] = a.w[c] * (liq.hGas(i, T) - e.h[i]) / H_SCALE; });
        if (!capacity || Math.abs(T - capacity.T) > 10) capacity = { T, C: ionCapacity(e) };
        J[k][k] = ((hVap(T + DT, a.v) - hVap(T - DT, a.v)) / (2 * DT) + liq.idealCapacity(T, a.l) + capacity.C * e.kg) / H_SCALE;
      }
      if (want.VF !== undefined) list.forEach((i, c) => { J[k][c] = a.w[c]; });
      const x = linear(J, Array.from(r, v => -v));
      if (!x) break;
      let step = 1;
      for (let q = 0; q < k; q++) step = Math.min(step, 3 / Math.abs(x[q]));
      if (more) step = Math.min(step, (freeT ? 15 : 1.5) / Math.abs(x[k]));
      let next = null;
      for (let half = 0; half < 12; half++, step /= 2) {
        const uu = u.map((v, q) => v + step * x[q]), TT = more && freeT ? T + step * x[k] : T, lp = more && !freeT ? lnP + step * x[k] : lnP;
        if (TT < T_MIN || TT > T_MAX) continue;
        dry = tooStrong(amounts(uu).l);
        if (dry) continue;
        let t;
        try { t = equations(uu, TT, lp); } catch (err) { if (!isCheptaError(err)) throw err; lost++; if (spirit && lost > 6) break; continue; }
        if (!Number.isFinite(t.norm) || !stable(t)) continue;
        if (t.norm <= s.norm * (1 - 1e-4 * step) || t.norm < TOL || half === 7) { if (half === 7) stuck++; next = { t, uu, TT, lp }; break; }
      }
      if (!next || (spirit && stuck > 3)) { stoppedDry = dry; break; }
      const done = next.t.norm < TOL || (step === 1 && Math.max(...x.map(Math.abs)) < 1e-9);
      ({ t: s, uu: u, TT: T, lp: lnP } = next);
      if (done) return { type: null, V: s.a.V, l: s.a.l, v: s.a.v, T, P: want.P ?? Math.exp(lnP), e: s.e, iterations: it };
    }
    short = shortOf({ ...s, P: want.P ?? Math.exp(lnP) }, z);
    if (short && moreGas(z, short)) throw tooLittle(short, z, true);   // flash() writes the mixture again
    return null;
  }

  const tooDry = z => {
    const kept = names.filter((_, i) => z[i] > 0 && !volatile[i]);
    return failRange("OUT_OF_RANGE", `Salts in water: so much water would leave that the rest is too concentrated for the ion model (${kept.join(", ") || "the acid"} stays in the liquid). CHEPTA has no crystal for all of it at these conditions${solids && !solids.length ? " (solids are switched off here)" : ""}. Give less heat, a lower temperature or a higher pressure.`);
  };

  /** A crystal falls out, but the rest cannot be written with the components: which one to add; or null. */
  const missingSalt = (z, T, core) => {
    if (!crystals || !(z[iw] > 0)) return null;
    let e = null;
    try { e = core && sum(core.l) > 0 ? liquidOf(core) : liq.evaluate(T, z); } catch (x) { if (!isCheptaError(x)) throw x; }
    const m = e?.solution && crystals.missing(e, z);
    if (!m) return null;
    const salt = listSalts().find(s => s.ions[m.cation] && s.ions[m.anion] && Object.keys(s.ions).length === 2), name = salt?.formula ?? `the salt of ${m.cation} and ${m.anion}`;
    return fail("BAD_INPUT", `Salts in water: ${m.crystal} falls out here, and ${name} is left in the solution, but ${name} is not a component, so the solution cannot be written. What to do: add ${name} to the components (its flow in the feed can be zero).`, { crystal: m.crystal, missing: salt?.id ?? null });
  };

  /** Gibbs energy over R T of an answer with vapour and liquid, less what is the same in all answers for this feed. */
  const gibbs = c => { const { sys } = c.e.solver, s = c.e.solution, kg = c.l[iw] * M_WATER * (s.water_kg ?? 1); return s.molality.reduce((a, m, q) => a + (m > 0 ? m * kg * s.lnActivity[q] : 0), kg / M_WATER * s.lnWater) + c.v.reduce((a, v, i) => a + (v > 0 ? v * (c.e.lnp[i] - liq.lnK(i, c.T)) : 0), 0); };
  /** The state at T and P. stop(e): asked once, with the feed as one liquid; true: give up here (null). */
  function atTP(z, T, P, stop = null) {
    const dry = z.every((v, i) => !(v > 0) || volatile[i]);
    if (!(z[iw] > 0)) return one("vapour", z, T, P);   // checked by the system: gases without water
    if (T > T_MAX || T < T_MIN) {
      if (dry && !wet(z, T, P)) return one("vapour", z, T, P);
      inLiquid(T);
    }
    let bubble = null;
    try { bubble = bubbleP(z, T); } catch (e) { if (!isCheptaError(e) || e.code !== "OUT_OF_RANGE") throw e; }
    if (bubble ? stop?.(bubble) : stop && solvents.some(i => z[i] > 0)) return null;   // beside an alcohol a feed too strong to calculate mostly loses its salt as crystals
    if (bubble && totalP(bubble) <= P) return { ...one("liquid", z, T, P), e: bubble };
    if (dry) {
      let w = true;
      try { w = wet(z, T, P); } catch (e) { if (!isCheptaError(e)) throw e; }
      if (!w) return one("vapour", z, T, P);
    }
    const share = sum(z.map((v, i) => (volatile[i] ? v : 0)));
    let r = two(z, { T, P }, { T, P, V: null });
    for (const V of [0.5, 0.05]) r ??= two(z, { T, P }, { T, P, V: V * share });
    // strong brine with a trace of alcohol (caustic beside ethanol): started with nearly all of the alcohol and a part of the water as vapour
    if (!r && solvents.some(i => z[i] > 0)) for (const w of [0.5, 0.2, 0.8]) r ??= two(z, { T, P }, { T, P, V: null, v: z.map((v, i) => (solvents.includes(i) ? 0.995 * v : i === iw ? w * v : volatile[i] ? 0.99 * v : 0)) });
    // Beside an alcohol a strong salt can leave more than one liquid that meets all equations, one of them with hardly any alcohol: the right one has the
    // least Gibbs energy, or the most alcohol where the salt was measured as one liquid at every composition (the other is then an error of the method)
    if (r && solvents.some(i => z[i] > 0) && z.some((v, i) => v > 0 && !volatile[i])) {
      const spiritOf = c => solvents.reduce((a, i) => a + c.l[i], 0), few = solvents.reduce((a, i) => a + z[i], 0), rich = z.map((v, i) => (i === iw ? 0.9 * v : solvents.includes(i) ? v - Math.min(0.9 * v, 0.25 * 0.1 * z[iw] * v / few) : volatile[i] ? 0.99 * v : 0));
      for (const start of [{ V: 0.5 * share }, { V: null, v: rich }]) { const q = two(z, { T, P }, { T, P, ...start }); if (q && (r.e.solver.sys.model.oneLiquid?.(r.e.solution.molality) || q.e.solver.sys.model.oneLiquid?.(q.e.solution.molality) ? spiritOf(q) > spiritOf(r) : gibbs(q) < gibbs(r) - 1e-10)) r = q; }
    }
    if (!r) throw short ? tooLittle(short, z) : tooDry(z);
    return r;
  }

  /**
   * The feed as one liquid with the enthalpy H, or null when it boils on the way there or no such liquid can be calculated. Newton's method on T, with the slope
   * of the last two points from the third on. Usually four liquids, no more than the boiling point alone would take.
   */
  function asLiquid(z, P, H, anyway = false) {
    let T = 320, last = null, C = 0;
    for (let k = 0; k < 40; k++) {
      let e;
      try { e = liq.evaluate(T, z, { slopes: "T" }); } catch (err) { if (!isCheptaError(err)) throw err; return null; }
      const f = hLiq(e) - H, boils = !anyway && totalP(e) > P;
      if (f <= 0 && boils) return null;
      if (Math.abs(f) < 1e-7) return boils ? null : { ...one("liquid", z, T, P), e };
      if (f > 0 && T === T_MIN) {
        if (f < 1e-6) return { ...one("liquid", z, T, P), e };
        throw failRange("OUT_OF_RANGE", `Salts in water: at this enthalpy (${H.toFixed(1)} J/mol) the liquid is colder than 0 °C, where the ion model ends; ice is not calculated.`);
      }
      if (f < 0 && T === T_MAX) return null;
      // the heat capacity to start with: without the ions' share it is below zero in strong sulfuric acid, which only this model allows
      if (k === 0) C = liq.idealCapacity(T, z) + (liq.model === "ENRTL" ? ionCapacity(e) * e.kg : 0);
      else if (Math.abs(T - last.T) > 1e-9) { const s = (f - last.f) / (T - last.T); if (s > 0.5 * C && s < 2 * C) C = s; }
      last = { T, f };
      const next = Math.min(T_MAX, Math.max(T_MIN, T - f / C));
      if (Math.abs(next - T) < 1e-11 * T) return boils ? null : { ...one("liquid", z, T, P), e };
      T = next;
    }
    return null;
  }

  /** The state at P with the enthalpy H. first: asked for an answer before the slow search. */
  function atEnergy(z, P, H, first = () => null) {
    const dry = z.every((v, i) => !(v > 0) || volatile[i]);
    const vapourAt = () => {
      let T = 400;
      for (let k = 0; k < 60; k++) { const d = (hVap(T, z) - H) / ((hVap(T + 1, z) - hVap(T - 1, z)) / 2); T = Math.max(150, Math.min(2500, T - d)); if (Math.abs(d) < 1e-10) break; }
      return one("vapour", z, T, P);
    };
    if (!(z[iw] > 0)) return vapourAt();
    const liquid = asLiquid(z, P, H);
    if (liquid) return liquid;
    let b = null;
    try { b = bubbleT(z, P); } catch (e) { if (!isCheptaError(e) || e.code !== "OUT_OF_RANGE") throw e; b = { T: null, below: true }; }
    const Hb = b.e ? hLiq(b.e) : null;
    if (b.T === null && !b.below) throw failRange("OUT_OF_RANGE", `Salts in water: at this enthalpy the liquid is hotter than 200 °C, where the ion model ends.`);
    let atDew = null;
    if (dry) {
      const g = vapourAt(), wetAt = T => { try { return wet(z, T, P); } catch (e) { if (!isCheptaError(e)) throw e; return true; } };
      if (!wetAt(g.T)) return g;
      if (!wetAt(g.T + 0.002)) atDew = g;   // a gas as it leaves a column: at its dew point but for rounding, where a last drop can be acid too strong for the model
    }
    const T0 = b.T ?? 298.15, latent = liq.hGas(iw, T0) - (b.e?.h[iw] ?? liq.hLiquid(iw, T0)), share = sum(z.map((v, i) => (volatile[i] ? v : 0)));
    const guess = b.T !== null ? Math.max(1e-6, Math.min(0.98 * share, (H - Hb) / latent)) : null;
    // more heat than evaporates all but a last strong drop: nothing to search for
    const spirit = liq.roles.some((q, i) => q.kind === "solvent" && z[i] > 0);   // an alcohol leaves with the water: more heat than would boil the water alone away
    if (b.T !== null && !dry && !spirit) { const l = z.slice(); l[iw] = Math.max(0, z[iw] - 0.9 * (H - Hb) / latent); if (tooStrong(l)) throw tooDry(z); }
    let r = null;
    if (spirit && b.T !== null && !dry) try { const c = atShare(z, { P }, Math.min(guess, 0.95 * share), true); r = two(z, { P, H }, { T: c.T, P, V: null, v: c.v }); } catch (e) { if (!isCheptaError(e)) throw e; }
    r ??= two(z, { P, H }, { T: T0, P, V: guess });
    if (!r && !stoppedDry && !short) try {   // a little gas over much liquid: from the state at the temperature that the liquid alone would have
      const l = asLiquid(z, P, H, true), c = l && atTP(z, l.T, P);
      if (c && c.type === null) r = two(z, { P, H }, { T: c.T, P, V: null, v: c.v.map((x, i) => Math.min(x, (1 - 1e-12) * z[i])) });
    } catch (e) { if (!isCheptaError(e) || e.details?.searched) throw e; }
    if (!r && spirit && b.e && Math.abs(H - Hb) < 1e-3) return { ...one("liquid", z, b.T, P), e: b.e };   // at its boiling point but for rounding
    if (!r && atDew) return atDew;
    if (!r && stoppedDry && b.T !== null && !spirit) throw tooDry(z);
    if (r) return r;
    const lack = short;
    if (lack && !withCrystals("TP", z, { T: T0, P }, null, null)?.c.some(v => v > 0)) throw tooLittle(lack, z, true);   // instead of the slow search for crystals
    const with_ = first();
    return with_ ?? bySearch(z, P, core => heat(core) - H, T0);
  }
  /** The evaluated liquid of an answer; kept in it. */
  const evaluated = c => (c.e?.l === c.l && c.e.T === c.T && c.e.h ? c.e : (c.e = liq.evaluate(c.T, c.l, { slopes: "T" })));
  const heat = c => (c.list ? crystals.heat(c.c, c.list, c.T) : 0) + (sum(c.v) > 0 ? hVap(c.T, c.v) : 0) + (sum(c.l) > 0 ? hLiq(evaluated(c)) : 0);

  /** The slow, safe way: the temperature at which a property of the T-P state has its value. */
  function bySearch(z, P, g, T0) {
    const f = T => g(atTP(z, T, P));
    // start where there is an answer: a strong solution is boiled dry above its boiling point, so go down from there
    let a = Math.max(T_MIN, Math.min(T_MAX, T0)), fa = null;
    // beside an alcohol a liquid at the boiling point may split into two while the hotter one, with less alcohol, does not: look above it first
    if (solvents.some(i => z[i] > 0)) for (const d of [0, 3, 6, 10, 15, 22]) {
      const T = Math.min(T_MAX, a + d);
      try { fa = f(T); a = T; break; } catch (e) { if (!isCheptaError(e)) throw e; }
    }
    if (fa === null) for (let first = null; fa === null; a = Math.max(T_MIN, a - 12)) {
      try { fa = f(a); break; } catch (e) { if (!isCheptaError(e)) throw e; first ??= e; if (a === T_MIN) throw first; }
    }
    let step = 1, b = a, fb = fa, jumped = false;
    for (let k = 0; k < 200 && fa * fb > 0; k++) {
      // beside an alcohol: a range of temperatures where the liquid would split, with answers again above it
      if (fa < 0 && step < 0.3 && !jumped && solvents.some(i => z[i] > 0)) {
        jumped = true;
        const from = a;
        for (const d of [3, 8, 16]) { let v; try { v = f(Math.min(T_MAX, a + d)); } catch (e) { if (!isCheptaError(e)) throw e; continue; } if (v <= 0) { a = Math.min(T_MAX, a + d); fa = fb = v; step = 1; break; }
          // past it: the lowest answer above the gap lies between here and there
          let c = Math.min(T_MAX, a + d);
          for (let down = 0.5; c - down > a && down > 0.01; down *= 1.5) { let w; try { w = f(c - down); } catch (e) { if (!isCheptaError(e)) throw e; down /= 4; continue; } if (w <= 0) return atTP(z, w === 0 ? c - down : brent(f, c - down, c, { xtol: 1e-11 }), P); c -= down; }
          break;
        }
        if (fa === 0) return atTP(z, a, P);
        if (a === from) throw tooDry(z);   // nothing above either
      }
      b = fa < 0 ? a + step : a - step;
      if (b < T_MIN - 1e-9 && a > T_MIN + 1e-9) b = T_MIN;
      try { fb = f(b); } catch (e) { if (!isCheptaError(e) || step < 1e-7 || b === T_MIN) throw e; step *= fa < 0 ? 0.25 : 1.6; fb = fa; continue; }   // up: closer; down: past it
      if (fa * fb > 0) { a = b; fa = fb; step *= 1.6; }
    }
    if (fa * fb > 0) throw fail("NO_CONVERGENCE", "Salts in water: no temperature was found for this enthalpy or entropy.");
    return atTP(z, fb === 0 ? b : brent(f, Math.min(a, b), Math.max(a, b), { xtol: 1e-11 }), P);
  }

  function atShare(z, given, VF, quick = false) {
    const stay = sum(z.map((v, i) => (volatile[i] ? 0 : v)));
    if (!(z[iw] > 0)) throw fail("BAD_INPUT", "flash: this feed has no water, so with the method for salts in water it has no liquid; a vapour fraction cannot be specified.");
    if (VF >= 1 - stay - 1e-9 && stay > 0) {
      const who = names.filter((_, i) => z[i] > 0 && !volatile[i]).join(", ");
      throw fail("BAD_INPUT", `flash: ${who} stay${who.includes(",") ? "" : "s"} in the liquid, so the vapour fraction stays below ${(1 - stay).toPrecision(4)} (got ${VF}). Give a smaller one, or the temperature or the enthalpy.`);
    }
    if (given.T !== undefined) {
      const T = inLiquid(given.T);
      let e = null;
      if (VF < 1) try { e = bubbleP(z, T); } catch (err) { if (VF === 0 || !isCheptaError(err)) throw err; }   // more gas than the water could ever hold
      if (VF === 0) return { ...one("liquid", z, T, totalP(e)), e };
      const dewP = () => Math.exp(brent(x => Math.log(drop(z, T, Math.exp(x)).ratio), Math.log(1e-3 * liq.psatWater(T)), Math.log(liq.psatWater(T) / z[iw]) + 1e-9, { xtol: 1e-12 }));
      if (VF === 1) return one("vapour", z, T, dewP());
      const r = e && two(z, { T, VF }, { T, P: totalP(e), V: VF });
      if (r) return r;
      // by the pressure: the share of vapour falls as it rises
      const f = x => share(z, T, Math.exp(x)) - VF, at = Math.log(liq.psatWater(T));
      let lo = at, hi = at;
      for (let k = 0; k < 60 && f(lo) < 0; k++) lo -= 0.5;
      for (let k = 0; k < 60 && f(hi) > 0; k++) hi += 0.5;
      return atTP(z, T, Math.exp(brent(f, lo, hi, { xtol: 1e-13 })));
    }
    const P = given.P;
    let b = { T: null, below: true };
    if (VF < 1) try { b = bubbleT(z, P); } catch (err) { if (VF === 0 || !isCheptaError(err)) throw err; }
    if (VF === 0) {
      if (b.T === null) throw failRange("OUT_OF_RANGE", `Salts in water: at ${+P.toPrecision(5)} kPa this liquid ${b.below ? "boils below 0 °C (a gas that hardly dissolves counts too)" : "boils above 200 °C"}, outside the range of the ion model.`);
      return { ...one("liquid", z, b.T, P), e: b.e };
    }
    if (VF === 1) { const T = dewT(z, P); if (T === null) throw failRange("OUT_OF_RANGE", "Salts in water: the dew point is below 0 °C, where the ion model ends."); return one("vapour", z, T, P); }
    let r = two(z, { P, VF }, { T: b.T ?? 298.15, P, V: VF });
    if (!r && solvents.some(i => z[i] > 0)) for (const part of [0.5, 0.8, 0.92, 0.97, 1]) {   // beside an alcohol: in steps, each from the last
      r = two(z, { P, VF: part * VF }, r ? { T: r.T, P, v: r.v } : { T: b.T ?? 298.15, P, V: part * VF });
      if (!r) break;
    }
    if (r) return r;
    if (b.T !== null && (quick || !solvents.some(i => z[i] > 0) || crystals?.kit(z).list.length)) throw tooDry(z);   // with a crystal the salt falls out: that way comes next
    return bySearch(z, P, c => (c.type === "vapour" ? 1 : sum(c.v)) - VF, b.T ?? 320);
  }
  const share = (z, T, P) => { const c = atTP(z, T, P); return c.type === "vapour" ? 1 : sum(c.v); };

  // ---- crystals of salts
  const crystals = solids && !solids.length ? null : saltCrystals(liq, { totalP, hVap, hLiq, tooStrong }, solids);
  tools.crystals = crystals;
  const recoverable = e => isCheptaError(e) && (["OUT_OF_RANGE", "NO_CONVERGENCE"].includes(e.code) || (e.details?.short && !e.details.searched));
  /** The state for one specification: without crystals where nothing falls out, else with them. */
  function state(kind, z, { T, P, X }, entropyOf) {
    const plain = () => (kind === "TP" ? atTP(z, T, P) : kind === "PH" ? atEnergy(z, P, X, falls) : kind === "PS" ? bySearch(z, P, c => entropyOf(c) - X, 373.15) : atShare(z, kind === "PVF" ? { P } : { T }, X));
    const dry = !(z[iw] > 0) && z.some((v, i) => v > 0 && !volatile[i]);
    // the quick way without crystals found nothing: mostly because the salt falls out
    const falls = () => { if (dry || !some) return null; const c = withCrystals(kind, z, { T, P, X }, entropyOf, null); return c?.c.some(v => v > 0) ? c : null; };
    let core = null, error = null;
    const some = crystals && crystals.kit(z).list.length > 0;
    // crystals that already fall out of the feed as one liquid: they come first, for without them there may be no answer at all
    if (some && kind === "TP" && !dry) {
      try { core = atTP(z, T, P, e => crystals.oversaturated(e, z).length > 0); } catch (e) { if (!recoverable(e)) throw e; error = e; }
      if (core && !(core.e && sum(core.l) > 0 && core.type === null && crystals.oversaturated(liquidOf(core), z).length)) return { core };
      const with_ = withCrystals(kind, z, { T, P, X }, entropyOf, core);
      if (with_) return { core: with_ };
      // gases can leave the feed, and the solution without them holds its salts: the flash without crystals, if its liquid is not oversaturated
      if (core || error) return { core: null, plain: core, error };
      try { core = plain(); } catch (e) { if (!recoverable(e)) throw e; return { core: null, error: e }; }
      if (!(sum(core.l) > 0 && crystals.oversaturated(liquidOf(core), z).length)) return { core };
      return { core: withCrystals(kind, z, { T, P, X }, entropyOf, core), plain: core };   // a second start, from its vapour
    }
    if (!dry) try { core = plain(); } catch (e) { if (!crystals || !recoverable(e)) throw e; error = e; }
    if (!crystals || core?.list || (core && !(sum(core.l) > 0 && some && crystals.oversaturated(liquidOf(core), z).length))) return { core };
    return { core: withCrystals(kind, z, { T, P, X }, entropyOf, core), plain: core, error };
  }
  const liquidOf = c => (c.e?.l === c.l && c.e.T === c.T ? c.e : (c.e = liq.evaluate(c.T, c.l)));
  function withCrystals(kind, z, { T, P, X }, entropyOf, first) {
    if (!crystals || !crystals.kit(z).list.length) return null;
    if (kind === "TP") { inLiquid(T); return crystals.atTP(z, T, P, first); }
    const T0 = Math.min(T_MAX, Math.max(T_MIN, first?.T ?? T ?? 330));
    if (kind === "PH") return crystals.atEnergy(z, P, X, T0);
    if (kind === "PS") return crystals.byProperty(z, P, c => entropyOf(c) - X, T0);
    return crystals.atShare(z, kind === "PVF" ? { P } : { T }, X, T0);
  }

  /**
   * Traces of a weak acid, a base or CO2 of which the ions would give off more than the stream lists: acetic acid over an acetate buffer, at the start of a
   * reaction that makes it. With whole components no such state exists. The flash is then that without the trace, and the trace goes with the vapour, as a gas
   * that is not listed is left out while it is little (ion-system.js, unnamedGases). null: there is no such trace, and the flash goes on as always.
   */
  function withoutTraces(kind, z, given, entropyOf, limit, only = null) {
    const who = z.map((_, i) => i).filter(i => i !== iw && z[i] > 0 && z[i] < limit && volatile[i] && liq.roles[i].dissolves && !liq.roles[i].strong && liq.roles[i].kind !== "solvent" && (!only || only.includes(ids[i])));
    if (!who.length || !(z[iw] > 0)) return null;
    const rest = z.map((v, i) => (who.includes(i) ? 0 : v));
    const solve = X => { try { return state(kind, rest, { ...given, X }, entropyOf).core; } catch (e) { if (!recoverable(e) && !e.details?.short) throw e; return null; } };
    let c = solve(given.X);
    if (!c || !(sum(c.l) > 0) || !(sum(c.v) > 0)) return null;
    const e = liquidOf(c), sp = e.solver.sys.species, V = sum(c.v);
    const over = [];   // of the vapour in equilibrium with these ions
    for (const i of who) {
      const terms = Object.entries(liq.roles[i].species).map(([s, nu]) => [sp.indexOf(s), nu]);
      if (!e.solution || terms.some(([q]) => q < 0 || !(e.solution.molality[q] > 1e-15))) return null;
      const p = Math.exp(liq.lnK(i, c.T) + terms.reduce((v, [q, nu]) => v + nu * e.solution.lnActivity[q], 0));
      if (p > 1e-3 * c.P) return null;
      over.push(p * V / c.P);
    }
    if (!who.every((i, q) => over[q] > z[i])) {
      // the usual flash can fail where the ions hold the pressure of a trace (a buffer): its equation is flat, and it needs this state as a start
      if (limit < 1e-6 || c.list || !who.every((i, q) => over[q] < z[i])) return null;
      const v = c.v.map((x, i) => { const q = who.indexOf(i); return q >= 0 ? over[q] : Math.min(x, (1 - 1e-12) * z[i]); });
      return two(z, kind === "TP" ? { T: given.T, P: given.P } : kind === "PH" ? { P: given.P, H: given.X } : kind === "PVF" ? { P: given.P, VF: given.X } : kind === "TVF" ? { T: given.T, VF: given.X } : { T: c.T, P: given.P }, { T: c.T, P: c.P, V: null, v });
    }
    if (kind === "PH") c = solve(given.X - who.reduce((a, i) => a + z[i] * liq.hGas(i, c.T), 0)) ?? c;
    const add = v => v.map((x, i) => (who.includes(i) ? z[i] : x));
    return { ...c, v: add(c.v), ...(c.z ? { z: add(c.z) } : {}) };
  }

  /**
   * The same mixture written with as much as possible of the gases `who` (places) that its ions can make: Na2CO3 + 2 HCl as 2 NaCl + CO2 + H2O. Only so can the
   * gas leave with whole components. null: the components do not allow more of it than there is.
   */
  function moreGas(z, who) {
    const { exchange, settle, polish } = wholeComponents(liq);
    if (!exchange().free.length) return null;
    let out = z;
    for (const g of who) {
      const with_ = x => settle(out, out.map((_, i) => (i === g ? x : who.includes(i) && i < g ? out[i] : 0)));
      let lo = out[g], hi = Math.max(1e-3, 2 * out[g]), best = null;
      while (hi < 2 && with_(hi)) hi *= 2;
      for (let k = 0; k < 50 && hi - lo > 1e-13; k++) { const m = (lo + hi) / 2, l = with_(m); if (l) { lo = m; best = l; } else hi = m; }
      if (best && lo > out[g] * (1 + 1e-9) + 1e-12) out = best;
    }
    return out === z ? null : polish(out, z).map(v => (v < 1e-14 ? 0 : v));
  }

  return function flash(spec = {}, opts = {}) {
    try { return once(spec, opts); } catch (e) {
      const gases = e.details?.short ?? e.details?.gases?.map(g => g.id);
      if (!gases || !Array.isArray(spec?.z)) throw e;
      const z = checkComposition(spec.z, n, "Feed composition"), z1 = moreGas(z, gases.map(id => ids.indexOf(id)).filter(i => i >= 0 && volatile[i]));
      if (!z1) throw e;
      const moles = sum(z1), r = once({ ...spec, z: z1.map(v => v / moles), ...(spec.H !== undefined && spec.H !== null ? { H: spec.H / moles } : {}), ...(spec.S !== undefined && spec.S !== null ? { S: spec.S / moles } : {}) }, opts);
      // per mole of the feed, as with crystals: `z` is the mixture as it is written now
      const own = r.z ?? z1.map(v => v / moles), up = o => ({ ...o, H_J_mol: o.H_J_mol * moles, ...(o.S_J_molK !== undefined ? { S_J_molK: o.S_J_molK * moles } : {}) });
      return { ...up(r), z: own.map(v => v * moles), VF: r.VF * moles, phases: r.phases.map(q => ({ ...q, fraction: q.fraction * moles })), ...(r.feed ? { feed: up(r.feed), duty_J_mol: r.duty_J_mol * moles } : {}) };
    }
  };

  function once(spec = {}, opts = {}) {
    if (!spec || typeof spec !== "object") throw fail("BAD_INPUT", "flash needs a specification such as { z, T, P }.");
    const z = checkComposition(spec.z, n, "Feed composition");
    const has = k => spec[k] !== undefined && spec[k] !== null, keys = ["T", "P", "H", "S", "VF"].filter(has);
    const kind = { "T,P": "TP", "P,H": "PH", "P,S": "PS", "P,VF": "PVF", "T,VF": "TVF" }[keys.join(",")];
    if (!kind) throw fail("BAD_INPUT", `flash: give the feed z and two of T, P, H, S, VF as { z, T, P }, { z, P, H }, { z, P, S }, { z, P, VF } or { z, T, VF } (got ${keys.join(", ") || "none"}).`);
    const T = has("T") ? checkTemperature(spec.T) : undefined, P = has("P") ? checkPressure(spec.P) : undefined;
    const X = kind === "PH" ? Number(spec.H) : kind === "PS" ? Number(spec.S) : kind === "TP" ? 0 : Number(spec.VF);
    if (!Number.isFinite(X)) throw fail("BAD_INPUT", `flash: ${keys[1]} must be a number.`);
    if (has("VF") && !(X >= 0 && X <= 1)) throw fail("BAD_INPUT", `flash: VF must be between 0 and 1 (got ${JSON.stringify(spec.VF)}).`);
    check(z);
    liq.reset();
    const entropyOf = c => { const V = sum(c.v), L = sum(c.l); return (c.list ? crystals.entropy(c.c, c.list, c.T) : 0) + (V > 0 ? V * phaseEntropy("vapour", c.T, c.P, c.v.map(x => x / V)) : 0) + (L > 0 ? L * phaseEntropy("liquid", c.T, c.P, c.l.map(x => x / L), c.e) : 0); };
    const given = { T, P, X }, small = withoutTraces(kind, z, given, entropyOf, 1e-7);
    if (small) return finish(kind, z, small, opts, entropyOf);
    let found;
    try { found = state(kind, z, given, entropyOf); } catch (e) { if (!e.details?.short) throw e; found = { core: null, error: e }; }
    const { core, plain, error } = found;
    if (!core) { const less = withoutTraces(kind, z, given, entropyOf, 1e-3, error?.details?.short); if (less) return finish(kind, z, less, opts, entropyOf); }
    if (core?.list) return finish(kind, z, core, opts, entropyOf);
    if (core) {
      try { return finish(kind, z, core, opts, entropyOf); } catch (e) {
        // too strong for the ion model as a solution: with crystals it may be within its range
        // a gas that the feed names, but less of it than leaves: with the mixture written another way it can (CO2 from NaHCO3)
        const gas = e.details?.gases?.some(g => z[ids.indexOf(g.id)] > 0);
        if (!crystals || !(recoverable(e) || gas) || !(sum(core.l) > 0)) throw e;
        const c = withCrystals(kind, z, given, entropyOf, null);
        if (!c || !(c.c.some(v => v > 0) || (gas && c.z))) throw e;
        return finish(kind, z, c, opts, entropyOf);
      }
    }
    if (error?.details?.searched) throw error;
    const lacking = missingSalt(z, T ?? plain?.T ?? 298.15, plain);
    if (lacking) throw lacking;
    if (error) throw error;
    if (plain) finish(kind, z, plain, opts, entropyOf);   // says why, where the solution without crystals is out of range
    throw tooDry(z);
  }

  function finish(kind, z, c, opts, entropyOf) {
    const V = sum(c.v), L = sum(c.l), phases = [], out = { spec: kind, T: c.T, P: c.P, VF: c.type === "vapour" ? 1 : c.type === "liquid" ? 0 : V };
    if (V > 0) phases.push({ type: "vapour", name: "vapour", fraction: V, composition: c.v.map(x => x / V), h_J_mol: hVap(c.T, c.v) / V });
    let warnings = [], aqueous = null;
    if (L > 0) {
      const x = c.l.map(v => v / L);
      ({ warnings, aqueous } = check.liquid(c, x));
      phases.push({ type: "liquid", name: "liquid", fraction: L, composition: x, h_J_mol: hLiq(evaluated(c)) / L, ...(aqueous ? { aqueous } : {}) });
    } else warnings = sum(c.v) > 0 || !c.list ? check.vapour(c) : [];
    if (c.list) {
      c.list.forEach((k, q) => {
        const amount = c.c[q] * sum(k.N);
        if (!(amount > 0)) return;
        phases.push({ type: "solid", name: `crystals of ${k.rec.id}`, crystal: k.rec.id, equilibrium: true, fraction: amount, composition: k.N.map(x => x * c.c[q] / amount), h_J_mol: c.c[q] * k.f.h(c.T) / amount });
      });
      warnings = [...warnings, ...check.crystals(c, L > 0 ? evaluated(c) : null)];
      if (c.z) out.z = c.z;
    }
    Object.assign(out, { H_J_mol: heat(c), phases, iterations: c.iterations, warnings: [...new Set(warnings)], sources: check.sources(c) });
    if (kind === "PS" || opts?.entropy) out.S_J_molK = entropyOf(c);
    if (opts?.entropy) out.phases = phases.map(p => ({ ...p, s_J_molK: p.type === "solid" ? entropyOfCrystal(c, p) : phaseEntropy(p.type, c.T, c.P, p.composition) }));
    if (opts?.feed) {
      const f = flashFeed(z, opts.feed);
      out.feed = f; out.duty_J_mol = out.H_J_mol - f.H_J_mol;
    }
    return out;
  }
  function entropyOfCrystal(c, p) {
    const k = c.list.find(x => x.rec.id === p.crystal);
    return (k.f.h(c.T) - k.f.g(c.T)) / c.T / sum(k.N);
  }
  function flashFeed(z, { T, P }) {
    const Tf = checkTemperature(T, "Feed temperature"), Pf = checkPressure(P, "Feed pressure");
    const { core, error } = state("TP", z, { T: Tf, P: Pf, X: 0 }, null);
    if (!core) throw missingSalt(z, Tf, null) ?? error ?? tooDry(z);
    return { T: Tf, P: Pf, H_J_mol: heat(core) };
  }
}
