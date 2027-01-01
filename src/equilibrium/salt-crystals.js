/**
 * Crystals of salts in the flash of a salt solution (proposal 0035, step E8): one liquid with ions, an ideal-gas vapour and any number of pure
 * crystals, with or without water in them. Used by src/equilibrium/ion-flash.js where the liquid without crystals is oversaturated or too strong.
 *
 * At equilibrium, for every crystal k with c_k moles:  c_k > 0 and IAP_k = K_k(T),  or  c_k = 0 and IAP_k <= K_k(T)
 * with IAP the product of the activities of its ions and of its water (src/thermo/electrolyte/crystals.js). These are the conditions of the least
 * Gibbs energy. At given T and P that energy is convex in the amounts as long as the liquid is stable, so there is one answer, and it does
 * not depend on which crystal was tried first: a search cannot jump between two hydrates.
 *
 * Method.
 *   1. solid + liquid at T, without vapour (`condensed`): Newton's method on the c_k > 0 with the exact derivatives of the ion model; a crystal enters where
 *      IAP > K and leaves where its amount falls to zero (an active set). The start comes from the last answer of the same flash, or from the solubility
 *      of each salt alone; where both fail, from the solution diluted with water, which is then taken away in steps. When no liquid is left, the crystals
 *      are those of the least Gibbs energy (a small linear programme).
 *   2. with vapour: all equations (vapour, crystals, enthalpy or vapour fraction) at once by Newton's method (`together`), from such a start.
 *   3. the safe way, where that fails: the temperature (or pressure) at which the T-P answer has the wanted property. At fixed pressure the
 *      enthalpy jumps where a saturated solution boils and where one hydrate turns into another: there both states are in equilibrium, and the answer is
 *      their mixture with the right enthalpy (the lever rule).
 *
 * Whole components. A crystal is written with the components of the stream: Na2SO4 10H2O as 1 Na2SO4 + 10 water. When the ions came in another way (NaCl from NaOH
 * + HCl, or from NaNO3 + KCl), the mixture is written again with the same atoms and charges so that no amount is negative, with the least change
 * (`settle`); the answer's `z` then differs from the feed's. A crystal whose salt is not among the components cannot leave: it is named in a warning.
 */
import { brent } from "../util/solve.js";
import { LIMIT, tooMuchAlcohol } from "../thermo/electrolyte/alcohols.js";
import { fail, failRange, isCheptaError } from "../util/errors.js";
import { quietly } from "../util/ranges.js";
import { CRYSTALS, crystalFor, crystalFunctions } from "../thermo/electrolyte/crystals.js";
import { M_WATER, T_MIN, T_MAX } from "../thermo/electrolyte/water.js";
import { rachfordRice } from "./flash.js";
import { choices, dot, linear, wholeComponents } from "./whole-components.js";

const R = 8.314462618, H_SCALE = 1e4, TOL = 1e-10, FLOOR = 1e-11, MISSES = 100;
const sum = v => { let s = 0; for (const x of v) s += x; return s; };

/**
 * @param {object} liq      a liquid of src/thermo/electrolyte/liquid.js
 * @param {object} tools    { totalP, hVap, hLiq, tooStrong } of ion-flash.js
 * @param {Array|null} only   ids of components that may crystallise; null: all
 */
export function saltCrystals(liq, { totalP, hVap, hLiq, tooStrong }, only = null) {
  const { ids, n, iw, roles, volatile } = liq, zero = () => new Array(n).fill(0);
  const made = new Map();
  const functions = c => { if (!made.has(c.id)) made.set(c.id, crystalFunctions(crystalFor(c, liq.model), liq.heatOf)); return made.get(c.id); };

  // ---- the mixture written with other whole components: the same amounts of what no reaction changes (./whole-components.js)
  const { exchange, settle } = wholeComponents(liq);

  /**
   * Beside an alcohol: a hydrate that is the salt's only crystal here (CaCl2·6H2O), above the temperatures of its data (it melts near 30 °C; what follows it is not in the data) or
   * beside more than a little alcohol (solutions measured clear at 25 °C would drop it).
   */
  const outOfPlace = (rec, T, l) => rec.water > 0 && !CRYSTALS.some(c => c !== rec && c.salt === rec.salt) && tooMuchAlcohol(liq, l, T > rec.T_K[1] + 5 ? LIMIT.trace : LIMIT.weak);

  // ---- the crystals that a feed could form
  const kits = new Map();
  /** For the components present in z: the crystals [{ rec, N, f }], N the crystal in whole components; and `unlisted`, those no choice of the components can make. */
  function kit(z) {
    let key = "";
    for (let i = 0; i < n; i++) if (z[i] > 0) key += `${i},`;
    if (kits.has(key)) return kits.get(key);
    const present = ids.map((_, i) => i).filter(i => z[i] > 0 && i !== iw && roles[i].dissolves), out = { list: [], unlisted: [] };
    if (present.length) {
      const { sys } = liq.solverFor(present), has = s => sys.species.includes(s);
      for (const rec of CRYSTALS) {
        if (!Object.keys(rec.ions).every(has)) continue;
        const own = ids.indexOf(rec.salt);
        if (only && !only.includes(rec.salt)) continue;
        let N = null;
        if (own >= 0) { N = zero(); N[own] = 1; N[iw] += rec.water; } else N = written(rec, z);
        (N ? out.list : out.unlisted).push({ rec, N, own, f: functions(rec), size: 1 + rec.water });
      }
    }
    kits.set(key, out);
    return out;
  }
  /** A crystal whose salt is not a component, written with those of the feed (NaHCO3 as Na2CO3 + CO2 + H2O), or null. */
  function written(rec, z) {
    const { rows } = exchange(), extra = liq.conservedOf(rec.salt);
    if (!extra) return null;
    const goal = extra.map((v, k) => v + (k === extra.length - 1 ? rec.water : 0)), use = ids.map((_, i) => i).filter(i => z[i] > 0 && (i === iw || roles[i].dissolves));
    for (let k = 1; k <= use.length; k++) for (const pick of choices(use.length, k)) {
      const S = pick.map(q => use[q]), A = S.map(i => goal.map((_, r) => rows[r][i]));
      const x = linear(A.map(a => A.map(b => dot(a, b))), A.map(a => dot(a, goal)), 1e-12);
      if (!x || x.some(v => v < -1e-12)) continue;
      if (goal.every((g, r) => Math.abs(S.reduce((a, _, q) => a + A[q][r] * x[q], 0) - g) < 1e-9)) { const N = zero(); S.forEach((i, q) => { N[i] = Math.max(0, x[q]); }); return N; }
    }
    return null;
  }
  /** ln(IAP/K) of each crystal of the kit over an evaluated liquid; -Infinity where it cannot be. */
  const saturation = (e, list, slopes = false, of = e.l) => list.map(k => {   // of: the mixture before its crystals: a crystal that takes water must not change which ones are looked at
    if (outOfPlace(k.rec, e.T, of)) return { value: -Infinity };
    const p = e.solution ? liq.product(e, k.rec.ions, k.rec.water, slopes) : null;
    return p ? { ...p, value: p.value - k.f.lnK(e.T), ...(p.dT !== undefined ? { dT: p.dT - k.f.dlnK_dT(e.T) } : {}) } : { value: -Infinity };
  });

  /** Is this liquid (evaluated) free to stay as it is? The crystals that would fall out, strongest first. */
  function oversaturated(e, z) {
    const { list } = kit(z), s = saturation(e, list, false, z);
    return list.map((k, i) => ({ k, s: s[i].value })).filter(x => x.s > 1e-9).sort((a, b) => b.s - a.s);
  }

  // ---- 1. crystals and liquid at T
  let misses = 0;    // liquids of this flash for which the ion model had no answer: each takes long, so their number has an end
  let warm = null;   // the last answer of this flash: { l, act }
  let slowly = 0;    // how often the slow start found nothing in this flash
  let hopeless = null;   // the last T, P and feed for which every start was tried
  const alone = new Map();
  const alcohols = roles.map((_, i) => i).filter(i => roles[i].kind === "solvent");
  /** Solubility of a crystal alone in water, or in the water and alcohol of b, mol of its salt per kg of water, for a start; at steps of 5 K. */
  function solubility(k, T, b = null) {
    const spirit = b ? alcohols.filter(i => b[i] > 1e-3 * b[iw]) : [];
    if (spirit.length) return solubilityIn(k, T, spirit, spirit.map(i => 1.6 ** Math.round(Math.log(b[i] / b[iw]) / Math.log(1.6))));
    const t = Math.min(T_MAX, Math.max(T_MIN, Math.round(T / 5) * 5)), key = `${k.rec.id}|${t}`;
    if (alone.has(key)) return alone.get(key);
    // from the dilute side: the first strength at which IAP = K
    const probe = liq.saltLiquid(k.rec.salt), at = m => probe.product(probe.evaluate(t, [1 / M_WATER, m]), k.rec.ions, k.rec.water).value - k.f.lnK(t);
    let lo = null, hi = null;
    for (let m = 1e-3; m < 30; m *= 1.5) { let v; try { v = at(m); } catch (e) { if (!isCheptaError(e)) throw e; break; } if (v >= 0) { hi = m; break; } lo = m; }
    const m = hi === null ? lo ?? 1 : lo === null ? hi : brent(at, lo, hi, { xtol: 1e-3 });
    alone.set(key, m);
    return m;
  }
  /** The same beside r[q] mol of the alcohol who[q] for each mol of water. */
  function solubilityIn(k, T, who, r) {
    const t = Math.min(T_MAX, Math.max(T_MIN, Math.round(T / 5) * 5)), key = `${k.rec.id}|${t}|${who.map((i, q) => `${i} ${r[q].toPrecision(4)}`)}`;
    if (alone.has(key)) return alone.get(key);
    const probe = liq.withSalt(who.map(i => ids[i]), k.rec.salt), at = m => probe.product(probe.evaluate(t, [1 / M_WATER, ...r.map(v => v / M_WATER), m]), k.rec.ions, k.rec.water).value - k.f.lnK(t);
    let lo = 1e-6, hi = null;
    const own = ids.indexOf(k.rec.salt), far = m => { const l = zero(); l[iw] = 1 / M_WATER; who.forEach((i, q) => { l[i] = r[q] / M_WATER; }); if (own >= 0) l[own] = m; return tooStrong(l); };
    for (let m = 1e-5; m < 60 && !far(m); m *= 3) { let v; try { v = at(m); } catch (e) { if (!isCheptaError(e)) throw e; break; } if (v >= 0) { hi = m; break; } lo = m; }
    for (let q = 0; hi !== null && q < 4; q++) { const m = Math.sqrt(lo * hi); let v; try { v = at(m); } catch (e) { if (!isCheptaError(e)) throw e; break; } if (v >= 0) hi = m; else lo = m; }
    alone.set(key, lo);
    return lo;
  }
  /** The liquid left when c of the crystals has formed; null where it cannot be calculated. */
  function left(T, b, list, c, slopes = true) {
    const l0 = b.slice(), floor = zero(), size = b[iw] + 1e-300;
    const all = zero();   // a trace of every salt that could crystallise: the ion model has slopes only by components that are there
    list.forEach((k, q) => { for (let i = 0; i < n; i++) { if (c[q]) l0[i] -= c[q] * k.N[i]; if (k.N[i] > 0 && i !== iw) { all[i] = FLOOR * size; if (c[q]) floor[i] = all[i]; } } });
    if (!(l0[iw] > 0) && !exchange().free.length) return null;
    const l = settle(l0, all) ?? settle(l0, floor);
    if (!l || !(l[iw] > 0) || tooStrong(l) || misses > (alcohols.some(i => b[i] > 0) ? 8 : MISSES)) return null;
    let e;
    try { e = liq.evaluate(T, l, { slopes }); } catch (err) { if (!isCheptaError(err)) throw err; misses++; return null; }
    // far above its data the ion model lets water's pressure rise when water leaves: such a liquid is not stable, and what it says of crystals is false
    if (slopes === true && !(e.dlnp[iw][iw] > -1e-9)) return null;
    const s = saturation(e, list, slopes === true, b);
    return s.every(x => !Number.isNaN(x.value)) ? { l, e, s, c } : null;
  }
  /** Does every crystal of an answer take the oversaturation down when more of it forms? Far above its data the ion model has false answers where it does not. */
  function stable(st, on, list) {
    const H = on.map(p => on.map(q => dot(st.s[p].d, list[q].N))), big = Math.max(...H.map((r, a) => Math.abs(r[a])), 1e-300);
    for (let a = 0; a < on.length; a++) {   // Cholesky's method, without the roots
      if (H[a][a] < -1e-7 * big) return false;
      if (H[a][a] > 1e-9 * big) for (let i = a + 1; i < on.length; i++) { const f = H[i][a] / H[a][a]; for (let j = a; j < on.length; j++) H[i][j] -= f * H[a][j]; }
    }
    return true;
  }
  /**
   * Newton's method on the crystals `act` (true/false for each of the list), from c. → { l, c, e, s } | { dry: true, last } | null.
   */
  function newton(T, b, list, act, c) {
    let st = left(T, b, list, c);
    if (!st) return null;
    act = act.slice();
    if (list.some((k, q) => act[q] && outOfPlace(k.rec, T, b))) {   // a start from another temperature may hold one
      c = c.slice(); list.forEach((k, q) => { if (outOfPlace(k.rec, T, b)) { act[q] = false; c[q] = 0; } });
      st = left(T, b, list, c);
      if (!st) return null;
    }
    let last = st, rejoined = 0, stuck = 0;
    const spirit = alcohols.some(i => b[i] > 0);
    const scale = Math.max(...b.map((v, i) => (i === iw ? 0 : v)), 1e-300), worst = s => Math.max(0, ...s.s.map((x, q) => (act[q] ? Math.abs(x.value) : 0)));
    for (let it = 0; it < 40; it++) {
      const on = list.map((_, q) => q).filter(q => act[q]);
      if (on.length === 0 || worst(st) < TOL) {
        // which crystal is still missing
        let add = -1;
        st.s.forEach((x, q) => { if (!act[q] && x.value > 1e-9 && (add < 0 || x.value > st.s[add].value)) add = q; });
        if (add < 0) return on.every(q => c[q] >= 0) && stable(st, on, list) ? { ...st, c } : null;
        if (++rejoined > (spirit ? 2 * list.length + 2 : 24)) return null;   // two hydrates that take turns: near a change from one to the other beside an alcohol, a thousand evaluations
        act[add] = true;
        continue;
      }
      const g = on.map(q => st.s[q].value), D = on.map(q => st.s[q].d);
      const H = on.map((_, a) => on.map(q => dot(D[a], list[q].N)));   // -d s_a / d c_q: positive definite in a stable liquid
      const size = Math.max(...H.map((r, a) => Math.abs(r[a])), 1e-300);
      for (let a = 0; a < on.length; a++) { if (H[a][a] < -1e-9 * size) return null; H[a][a] += 1e-11 * size; }
      const dc = linear(H, g);
      if (!dc) return null;
      // no crystal below nothing; the liquid not below a tenth of what it was
      let step = 1, stop = -1;
      on.forEach((q, a) => { if (dc[a] < 0 && c[q] + step * dc[a] < 0) { step = -c[q] / dc[a]; stop = q; } });
      const drain = zero();
      on.forEach((q, a) => { for (let i = 0; i < n; i++) drain[i] += dc[a] * list[q].N[i]; });
      const rewritten = exchange().free.length > 0;
      for (let i = 0; i < n; i++) if (drain[i] > 0 && (i === iw || !rewritten) && step * drain[i] > 0.9 * st.l[i]) { step = 0.9 * st.l[i] / drain[i]; stop = -1; }
      const before = worst(st), slope = on.reduce((a, _, k) => a + g[k] * dc[k], 0);
      let next = null, none = 0;
      for (let half = 0; half < 24 && none < 12; half++, step /= 2) {
        const c1 = c.slice();
        on.forEach((q, a) => { c1[q] = Math.max(0, c[q] + step * dc[a]); });
        if (half === 0 && stop >= 0) c1[stop] = 0;
        const t = left(T, b, list, c1);
        if (!t) { none++; continue; }
        // the Gibbs energy falls along the step as long as the oversaturation keeps its sign on the way (its slope is -s)
        const now = on.reduce((a, q, k) => a + t.s[q].value * dc[k], 0);
        if (now >= -0.5 * Math.abs(slope) || worst(t) < 0.7 * before || half === (spirit ? 11 : 23)) { if (half > 9) stuck++; next = { t, c1 }; break; }
      }
      // no step makes the crystals and the liquid agree better: more rounds would not either (beside an alcohol they took a thousand evaluations each time)
      if (!next || (spirit && stuck > 2)) return null;
      st = next.t; c = next.c1; last = st;
      for (const q of on) if (c[q] <= 1e-14 * scale && st.s[q].value <= 0) { act[q] = false; c[q] = 0; }
      if (st.l[iw] < 1e-8 * (b[iw] + scale)) return { dry: true, last };
    }
    return null;
  }
  /**
   * Moles of each crystal so that what is left has the composition of l (another amount of the same liquid): the start from an earlier answer. A crystal
   * that would come out negative is gone: it is left out. null when nothing of the liquid would be left.
   */
  function like(b, l, on, list) {
    for (on = on.slice(); ;) {
      const V = [l, ...on.map(q => list[q].N)], A = V.map(a => V.map(x => dot(a, x))), x = linear(A, V.map(a => dot(a, b)), 1e-14);
      if (!x || !(x[0] > 0)) return null;
      let worst = 0, at = -1;
      x.forEach((v, a) => { if (a && v < worst) { worst = v; at = a - 1; } });
      if (at >= 0) { on.splice(at, 1); continue; }
      const c = new Array(list.length).fill(0);
      on.forEach((q, a) => { c[q] = x[a + 1]; });
      return c;
    }
  }
  /** The same mixture written with as much as possible of the salts that crystallise (NaCl for NaOH + HCl), the one that dissolves least first. */
  function favour(b, list, T) {
    const Z = exchange().free;
    if (!Z.length) return b;
    const out = b.slice(), todo = list.filter(k => k.own >= 0).sort((x, y) => solubility(x, T) - solubility(y, T)), done = new Set();
    for (const k of todo) for (const w of done.has(k.own) ? [] : Z) {
      const sign = Math.sign(w[k.own]);
      done.add(k.own);
      if (Math.abs(w[k.own]) < 1e-9) continue;
      let t = Infinity;
      for (let i = 0; i < n; i++) if (sign * w[i] < -1e-12) t = Math.min(t, done.has(i) ? 0 : out[i] / (-sign * w[i]));
      if (Number.isFinite(t) && t > 0) for (let i = 0; i < n; i++) out[i] = Math.max(0, out[i] + t * sign * w[i]);
    }
    return out;
  }
  /** Crystals and liquid of b (mol of whole components) at T: { l, c, e, s, list } or { dry: true, c, list, last }; throws where the ion model ends. */
  function condensed(T, b) {
    const { list } = kit(b), none = () => new Array(list.length).fill(0);
    if (!(b[iw] > 0)) return dryOf(T, b, list, null);
    const given = b;
    b = favour(b, list, T);
    const keep = r => {
      if (!r) return null;
      if (b !== given && given.some((x, i) => x !== b[i])) {   // written as it was given: a gas in it has a pressure
        const l0 = given.slice();
        list.forEach((k, q) => { if (r.c[q]) for (let i = 0; i < n; i++) l0[i] -= r.c[q] * k.N[i]; });
        const l = settle(l0, given.map((x, i) => (volatile[i] && x > 0 && i !== iw ? 1e-6 * x : 0))) ?? settle(l0), e = l && quiet(() => liq.evaluate(T, l, { slopes: true }));
        if (e) r = { ...r, l, e, s: saturation(e, list, true, given) };
      }
      warm = { l: r.l, act: r.c.map(v => v > 0), list };
      return { ...r, list };
    };
    const done = r => (r?.dry ? dryOf(T, b, list, r.last) : keep(r));
    if (warm?.list === list) {
      const on = list.map((_, q) => q).filter(q => warm.act[q]), c = on.length ? like(b, warm.l, on, list) : none();
      const r = c && newton(T, b, list, c.map(v => v > 0), c);
      if (r && !r.dry) return keep(r);
    }
    // from the solubility of each salt alone: the crystal of each salt that dissolves least at T
    const pick = new Map();
    list.forEach((k, q) => { if (!k.N.every((v, i) => !(v > 0) || b[i] > 0)) return; const m = solubility(k, T, b), was = pick.get(k.rec.salt); if (!was || m < was.m) pick.set(k.rec.salt, { q, m, k }); });
    for (let part = 1; part > 0.05 && pick.size; part *= 0.5) {
      const c = none();
      let water = b[iw];
      for (const { q, m, k } of pick.values()) {
        const s = k.N.findIndex((v, i) => v > 0 && i !== iw), a = part * m * M_WATER, x = (b[s] / k.N[s] - a * water) / Math.max(0.05, 1 - a * k.rec.water);
        c[q] = Math.min(Math.max(0, x), (1 - 1e-9) * b[s] / k.N[s], k.N[iw] > 0 ? 0.9 * water / k.N[iw] : Infinity); water -= c[q] * k.N[iw];
      }
      if (!left(T, b, list, c, false)) continue;
      const r = newton(T, b, list, c.map(v => v > 0), c), a = r && done(r);
      if (a) return a;
      break;
    }
    // beside an alcohol: the slow start is tried a few times in one flash; where it found nothing, the next trial liquids are no better
    if (!alcohols.some(i => b[i] > 0)) return done(fromDilute(T, b, list));
    if (slowly > 0) return null;
    const last = done(fromDilute(T, b, list));
    if (!last) slowly++;
    return last;
  }
  /** The slow, safe start: with so much water that nothing falls out, then the water taken away in steps. */
  function fromDilute(T, b, list) {
    const with_ = W => b.map((v, i) => (i === iw ? W : v)), none = new Array(list.length).fill(0);
    let W = Math.max(b[iw], 1e-6 * sum(b)), st = null;
    for (let k = 0; k < 60; k++, W *= 1.6) { st = left(T, with_(W), list, none); if (st && st.s.every((x, q) => x.value < 0)) break; st = null; }
    if (!st) return null;
    let cur = { ...st, c: none }, f = 0.7, failed = 0;
    for (let k = 0; k < 400 && W > b[iw]; k++) {
      const next = Math.max(b[iw], W * f), b1 = with_(next), on = list.map((_, q) => q).filter(q => cur.c[q] > 0);
      const c = on.length ? like(b1, cur.l, on, list) : none, r = c ? newton(T, b1, list, c.map(v => v > 0), c) : null;
      if (r?.dry) return r;
      if (r) { cur = r; W = next; f = Math.max(0.5, f * f); continue; }
      f = Math.sqrt(f);
      if (f > 1 - 1e-5 || ++failed > 20) return on.length ? { dry: true, last: cur } : null;   // stuck: the liquid is used up (dryOf checks it), or nothing was found
    }
    return cur;
  }

  const LN_PSAT = T => Math.log(liq.psatWater(T));
  /**
   * No liquid: the crystals of the least Gibbs energy that hold b, or null when they cannot hold it (an acid, caustic). lnaw: the activity of water in a vapour
   * that can take or give water; null: no vapour, all of the water must be in crystals.
   */
  function solids(T, b, list, lnaw = null) {
    const { rows } = exchange(), goal = rows.map(r => dot(r, b)), cols = list.map(k => ({ k, a: rows.map(r => dot(r, k.N)), cost: k.f.lnK(T) }));
    if (lnaw !== null) cols.push({ k: null, a: rows.map(r => r[iw]), cost: lnaw });
    const size = Math.sqrt(dot(goal, goal));
    let best = null;
    if (!(size > 0)) return { c: new Array(list.length).fill(0), water: 0 };
    for (let k = 1; k <= Math.min(cols.length, rows.length); k++) for (const S of choices(cols.length, k)) {
      const A = S.map(q => cols[q].a), x = linear(A.map(a => A.map(v => dot(a, v))), A.map(a => dot(a, goal)), 1e-10);
      if (!x || x.some(v => v < -1e-12 * size) || goal.some((g, r) => Math.abs(A.reduce((s, a, q) => s + a[r] * x[q], 0) - g) > 1e-9 * size)) continue;
      const G = S.reduce((s, q, i) => s + cols[q].cost * x[i], 0);
      if (!best || G < best.G - 1e-13) best = { G, S, x };
    }
    if (!best) return null;
    const c = new Array(list.length).fill(0);
    let water = 0;
    best.S.forEach((q, i) => { const v = Math.max(0, best.x[i]); if (cols[q].k) c[list.indexOf(cols[q].k)] = v; else water = v; });
    return { c, water };
  }
  /**
   * The crystals of b without a liquid, or null when a liquid would form. last: the liquid that was left when the water was nearly used up. It is less stable than the
   * crystals when its Gibbs energy lies above the plane through theirs: with d the differences of the potentials, A_k d = ln(IAP/K)_k for the crystals there, and
   * the amounts of the liquid times d not negative.
   */
  function dryOf(T, b, list, last) {
    const s = solids(T, b, list);
    if (!s) return null;
    if (last) {
      const { rows } = exchange(), on = list.map((_, q) => q).filter(q => s.c[q] > 0), A = on.map(q => rows.map(r => dot(r, list[q].N))), si = on.map(q => last.s[q].value);
      const y = linear(A.map(a => A.map(x => dot(a, x))), si, 1e-14);
      if (y) {
        const d = rows.map((_, r) => A.reduce((a, x, q) => a + x[r] * y[q], 0)), l = rows.map(r => dot(r, last.l));
        if (dot(l, d) < -1e-9 * last.l[iw]) return null;
      }
    }
    return { dry: true, c: s.c, list, last };
  }

  // ---- answers: { type, l, v, c, list, T, P, e, z }
  let feed = null;   // the feed as it was given, where the solver works with another writing of it
  const answer = (T, P, l, v, c, list, e, z) => {
    z = feed ?? z;
    let total = l.map((x, i) => x + v[i] + list.reduce((a, k, q) => a + c[q] * k.N[i], 0)), same = total.every((x, i) => Math.abs(x - z[i]) <= 1e-12);
    if (!same && sum(l) > 0) {   // the feed's own components again, as far as they reach
      const l1 = settle(l.map((x, i) => x + z[i] - total[i]));
      if (l1) { total = total.map((x, i) => x + l1[i] - l[i]); l = l1; e = liq.evaluate(T, l, { slopes: "T" }); same = total.every((x, i) => Math.abs(x - z[i]) <= 1e-12); }
    }
    return { type: sum(v) > 0 ? null : "liquid", V: sum(v), l, v, c, list, T, P, e, iterations: 0, z: same ? null : total };
  };
  const crystalHeat = (c, list, T) => c.reduce((a, x, q) => a + (x > 0 ? x * list[q].f.h(T) : 0), 0);
  const crystalEntropy = (c, list, T) => c.reduce((a, x, q) => a + (x > 0 ? x * (list[q].f.h(T) - list[q].f.g(T)) / T : 0), 0);

  /** Crystals and vapour without a liquid: v given or taken as all of the volatile components, the hydrates in balance with its water. Null where that is not possible. */
  function dryAt(z, T, P) {
    const { list } = kit(z), v = zero(), b = zero();
    for (let i = 0; i < n; i++) if (volatile[i] && i !== iw) v[i] = z[i]; else b[i] = z[i];
    const others = sum(v);
    let y = others > 0 ? z[iw] / (z[iw] + others) : 1, s = null;
    for (let k = 0; k < 60; k++) {
      s = solids(T, b, list, Math.log(Math.max(y, 1e-30) * P) - LN_PSAT(T));
      if (!s) return null;
      const y1 = others > 0 ? s.water / (s.water + others) : 1;
      if (Math.abs(y1 - y) < 1e-12) break;
      y = k > 20 ? (y + y1) / 2 : y1;
    }
    v[iw] = s.water;
    return answer(T, P, zero(), v, s.c, list, null, z);
  }
  /**
   * The same where an alcohol could condense beside the water: only when a drop of the two, saturated with the salts, would boil. The drop is found by successive substitution
   * (the tangent plane test, with the crystals in balance at every step).
   */
  function dryChecked(z, T, P) {
    const d = dryAt(z, T, P);
    if (!d || !(d.V > 0) || !(z[iw] > 0) || !alcohols.some(i => z[i] > 0)) return d;
    if (d.list.some((k, q) => d.c[q] > 0 && outOfPlace(k.rec, T, z))) return null;   // a crystal that is not known here
    const who = [iw, ...alcohols.filter(i => z[i] > 0)], salt = sum(z.map((x, i) => (volatile[i] ? 0 : x)));
    let w = who.map(i => d.v[i] * P / d.V / Math.exp(liq.lnK(i, T)));
    if (!(d.v[iw] > 0)) return null;
    for (let k = 0; k < 40; k++) {
      const S = sum(w); w = w.map(x => x / S);
      const b = zero(); d.list.forEach((k, q) => { if (d.c[q]) for (let i = 0; i < n; i++) b[i] += d.c[q] * k.N[i]; });   // the crystals with their own water, and the drop
      who.forEach((i, q) => { b[i] += 0.3 * salt * w[q]; });
      const c = quiet(() => condensed(T, b)), e = c?.dry ? c.last?.e : c?.e;
      if (!e) return null;   // nothing to compare with: no answer rather than a wrong one
      const next = who.map((i, q) => w[q] * d.v[i] * P / d.V / Math.exp(e.lnp[i])), move = Math.max(...next.map((x, q) => Math.abs(x / sum(next) - w[q])));
      if (move < 1e-6) return sum(next) > 1 + 1e-7 ? null : d;
      w = next;
    }
    return null;
  }
  const lnTotal = e => Math.log(totalP(e));

  /** The state at T and P, or null where nothing was found. first: the flash without crystals, if it gave an answer. */
  function atTP(z, T, P, first = null) {
    const vol = ids.map((_, i) => i).filter(i => volatile[i] && z[i] > 0), wet = z[iw] > 0;
    if (!wet) return dryChecked(z, T, P);
    const watery = vol.length === 1;
    let all = null;
    // (beside an alcohol a salt drives it out of the liquid, so a feed taken without its crystals can boil where the real one does not)
    if (!first || first.type === "liquid" || watery || alcohols.some(i => z[i] > 0)) {
      all = condensed(T, z);
      if (all && !all.dry && totalP(all.e) <= P * (1 + 1e-12)) return answer(T, P, all.l, zero(), all.c, all.list, all.e, z);
      if (all?.dry) return dryChecked(z, T, P);
    }
    const spirit = alcohols.some(i => z[i] > 0);
    if (spirit) {
      const d = dryChecked(z, T, P);   // cheaper than looking for a liquid that is not there
      if (d) return d;
      // where even the pure liquids together do not reach P there is no vapour: liquid and crystals were the only choice, and other starts look for what cannot be
      if (vol.every(i => i === iw || roles[i].kind === "solvent") && sum(vol.map(i => Math.exp(liq.lnK(i, T)))) < P) return null;
    }
    if (watery) {
      if (!all) return null;
      // water leaves until its pressure is P: it only falls while it leaves
      const at = x => { const b = z.slice(); b[iw] = z[iw] * x; return condensed(T, b); };
      const g = x => { const r = at(x); if (!r) throw failRange("OUT_OF_RANGE", "too strong"); return r.dry ? (r.last ? lnTotal(r.last.e) : 0) - Math.log(P) : lnTotal(r.e) - Math.log(P); };
      let lo = 1, glo = lnTotal(all.e) - Math.log(P), hi = null, ghi = null;
      for (let x = 0.5; x > 1e-4; x *= x > 0.02 ? 0.5 : 0.1) { let v; try { v = g(x); } catch (e) { if (!isCheptaError(e)) throw e; v = NaN; } if (Number.isNaN(v)) { hi = x; break; } if (v <= 0) { hi = x; ghi = v; break; } lo = x; glo = v; }
      if (hi === null) return dryChecked(z, T, P);
      for (let k = 0; ghi === null && k < 60; k++) { const x = (lo + hi) / 2; let v; try { v = g(x); } catch (e) { if (!isCheptaError(e)) throw e; hi = x; continue; } if (v <= 0) { hi = x; ghi = v; } else { lo = x; glo = v; } if (hi - lo < 1e-9) return null; }
      if (ghi === null) return null;
      const x = brent(g, hi, lo, { xtol: 1e-13 }), r = at(x);
      if (!r) return null;
      if (r.dry) return dryChecked(z, T, P);
      const v = zero(); v[iw] = z[iw] * (1 - x);
      return answer(T, P, r.l, v, r.c, r.list, r.e, z);
    }
    // several volatile components: all equations at once, from more than one start: the flash without crystals, successive substitution, fixed shares
    const from = v => together(z, { T, P }, { T, P, v });
    let r = first?.type === null ? from(first.v) : null;
    if (r) return r;
    // the same feed once more, now with a vapour to start from: the other starts have failed already
    const key = `${T}|${P}|${z.join()}`;
    if (spirit && first && hopeless === key) return null;
    hopeless = key;
    // the crystals and the liquid together against the vapour
    let v = z.map((x, i) => (volatile[i] ? (roles[i].light ? 0.9 : 0.3) * x : 0)), nothing = 0;
    for (let k = 1; k <= 24; k++) {
      const b = z.map((x, i) => x - v[i]), s = quiet(() => condensed(T, b));
      if (!s || s.dry) { if (spirit && ++nothing > 3) break; v = v.map((x, i) => (i === iw ? 0.5 * x : x)); continue; }
      const B = sum(b), K = z.map((x, i) => (s.e.lnp[i] === null || !(b[i] > 0) ? 0 : Math.exp(s.e.lnp[i]) / P * B / b[i])), V = Math.min(1 - 1e-9, Math.max(1e-9, rachfordRice(z, K)));
      v = v.map((x, i) => (volatile[i] ? Math.min((1 - 1e-9) * z[i], 0.3 * x + 0.7 * z[i] * K[i] * V / (1 + V * (K[i] - 1))) : 0));
      if ((k === 4 || k === 12 || k === 24) && (r = from(v))) return r;
    }
    for (const f of spirit ? [0.3, 0.95] : [0.02, 0.3, 0.7, 0.95, 0.995]) if ((r = from(z.map((x, i) => (!volatile[i] ? 0 : i === iw ? f * x : roles[i].strong ? 0.01 * x : roles[i].light ? 0.999 * x : 0.5 * x))))) return r;
    // dry: also the last drop of the saturated solution would boil
    const d = dryChecked(z, T, P), salt = Math.max(...z.map((x, i) => (volatile[i] ? 0 : x)));
    if (d) {
      const b = z.map((x, i) => (volatile[i] && i !== iw ? 1e-9 * x : x));
      const q = quiet(() => { b[iw] = 1e-3 * salt; return condensed(T, b); }), e = q?.dry ? q.last?.e : q?.e;
      if (e && Math.exp(e.lnp[iw]) > (d.V > 0 ? d.v[iw] / d.V : 0) * P) return d;
    }
    return null;
  }
  const quiet = f => { try { return f(); } catch (e) { if (!isCheptaError(e)) throw e; return null; } };

  // ---- 2. everything at once
  /**
   * Vapour, liquid and crystals. want: { T, P }, { P, H }, { P, VF } or { T, VF }; from: { T, P, v }, v the guessed vapour (mol of each component).
   */
  function together(z0, want, from) {
    const more = want.H !== undefined || want.VF !== undefined, freeT = want.T === undefined;
    let T = want.T ?? from.T, lnP = Math.log(want.P ?? from.P);
    const b = z0.map((x, i) => x - Math.min(from.v[i], (1 - 1e-9) * x));
    const s0 = quiet(() => condensed(T, b));
    if (!s0 || s0.dry) return null;
    const { list } = s0;
    let c = s0.c.slice(), act = c.map(v => v > 0);
    // written so that every salt that crystallises also has some of itself in the liquid
    let z = z0.slice();
    const rewrite = l => {
      if (!exchange().free.length) return l;
      const salts = l.reduce((a, x, i) => (i === iw ? a : a + x), 0), need = zero().map((_, i) => list.some((k, q) => act[q] && k.own === i) || (volatile[i] && i !== iw && z0[i] > 0)), few = 1e-3 * salts;
      if (!l.some((x, i) => need[i] && x < few)) return l;
      for (const f of [0.2, 0.05, 0.01, 1e-3]) { const l1 = settle(l, need.map((q, i) => (q ? (l[i] < few ? f * salts : Math.min(0.5 * l[i], f * salts)) : 0))); if (l1) return l1; }
      // not all of them at once: each where it can be
      let out = l;
      need.forEach((q, i) => { if (q && out[i] < few) for (const f of [0.05, 1e-3]) { const l1 = settle(out, out.map((x, k) => (k === i ? f * salts : need[k] ? Math.min(0.5 * x, few) : 0))); if (l1) { out = l1; break; } } });
      return out;
    };
    const total = (l, v, cc) => l.map((x, i) => x + v[i] + list.reduce((a, k, q) => a + cc[q] * k.N[i], 0));
    let l = rewrite(s0.l), v = z0.map((x, i) => Math.min(from.v[i], (1 - 1e-9) * x));
    z = total(l, v, c);
    const vol = ids.map((_, i) => i).filter(i => volatile[i] && z[i] > 0), k = vol.length;
    let u = Float64Array.from(vol, i => Math.log(Math.max(v[i], 1e-300) / l[i]));
    const amounts = (uu, cc) => {
      const m = z.slice(), L = zero(), V = zero(), share = zero().fill(1);
      list.forEach((q, a) => { if (cc[a]) for (let i = 0; i < n; i++) m[i] -= cc[a] * q.N[i]; });
      if (m.some((x, i) => x < 0 || (z[i] > 0 && !(x > 0)))) return null;
      for (let i = 0; i < n; i++) L[i] = m[i];
      vol.forEach((i, q) => { share[i] = 1 / (1 + Math.exp(uu[q])); L[i] = m[i] * share[i]; V[i] = m[i] / (1 + Math.exp(-uu[q])); });
      return { l: L, v: V, share, V: sum(V) };
    };
    // a step may not make the liquid far stronger at once: the ion model needs long to say that it has no answer there
    const strength = x => sum(x.map((y, i) => (volatile[i] ? 0 : y))) / x[iw], spirit = alcohols.some(i => z[i] > 0);
    const equations = (uu, cc, TT, lp, before = null) => {
      const a = amounts(uu, cc);
      if (!a || tooStrong(a.l) || (before && strength(a.l) > 1.5 * strength(before.l))) return null;
      if (spirit && misses > 8) return null;
      const e = quiet(() => liq.evaluate(TT, a.l, { slopes: true }));
      if (!e && spirit) misses++;
      if (!e || !(e.dlnp[iw][iw] > -1e-9)) return null;
      const s = saturation(e, list, true, z.map((x, i) => x - a.v[i])), on = list.map((_, q) => q).filter(q => act[q]), r = [];
      vol.forEach(i => r.push(e.lnp[i] - Math.log(a.v[i] / a.V) - lp));
      on.forEach(q => r.push(s[q].value));
      if (want.H !== undefined) r.push((hVap(TT, a.v) + hLiq(e) + crystalHeat(cc, list, TT) - want.H) / H_SCALE);
      if (want.VF !== undefined) r.push(a.V - want.VF);
      const norm = Math.sqrt(dot(r, r));
      return Number.isFinite(norm) ? { a, e, s, on, r, norm } : null;
    };
    let st = equations(u, c, T, lnP), changes = 0, stuck = 0, written = 0;
    if (!st) return null;
    /** The liquid of st written again, so that a crystal just found can take its salt from it (NaHCO3 from NaOH + CO2). */
    const again = () => {
      const l1 = rewrite(st.a.l);
      if (l1.every((x, i) => x === st.a.l[i])) return false;
      z = total(l1, st.a.v, c);
      u = Float64Array.from(vol, i => Math.log(Math.max(st.a.v[i], 1e-300) / l1[i]));
      return true;
    };
    for (let it = 1; it <= 80; it++) {
      if (written < 12 && exchange().free.length && list.some((k, q) => act[q] && k.own >= 0 && st.a.l[k.own] < 1e-3 * sum(st.a.l.filter((_, j) => j !== iw)))) {
        written++;
        if (again() && !(st = equations(u, c, T, lnP))) return null;
      }
      const { a, e, s, on } = st, m = k + on.length + (more ? 1 : 0), J = Array.from({ length: m }, () => new Float64Array(m));
      // how each unknown moves the liquid and the vapour
      const moves = [...vol.map((i, q) => { const w = a.v[i] * a.share[i]; return { l: [[i, -w]], v: [[i, w]], q }; }),
        ...on.map(q => ({ l: list[q].N.map((x, i) => [i, -x * a.share[i]]).filter(x => x[1]), v: vol.map(i => [i, -list[q].N[i] * (1 - a.share[i])]).filter(x => x[1]), crystal: q }))];
      moves.forEach((mv, col) => {
        const dV = mv.v.reduce((x, [, d]) => x + d, 0);
        vol.forEach((i, row) => { let d = dV / a.V; for (const [j, x] of mv.l) d += e.dlnp[i][j] * x; for (const [j, x] of mv.v) if (j === i) d -= x / a.v[i]; J[row][col] = d; });
        on.forEach((q, r) => { let d = 0; for (const [j, x] of mv.l) d += s[q].d[j] * x; J[k + r][col] = d; });
        if (want.H !== undefined) { let d = mv.crystal !== undefined ? list[mv.crystal].f.h(T) : 0; for (const [j, x] of mv.l) d += e.h[j] * x; for (const [j, x] of mv.v) d += liq.hGas(j, T) * x; J[m - 1][col] = d / H_SCALE; }
        if (want.VF !== undefined) J[m - 1][col] = dV;
      });
      if (more) {
        vol.forEach((i, row) => { J[row][m - 1] = freeT ? e.dlnp_dT[i] : -1; });
        on.forEach((q, r) => { J[k + r][m - 1] = freeT ? s[q].dT : 0; });
        if (want.H !== undefined) J[m - 1][m - 1] = ((hVap(T + 0.02, a.v) - hVap(T - 0.02, a.v)) / 0.04 + liq.idealCapacity(T, a.l) + c.reduce((x, y, q) => x + y * list[q].f.Cp(T), 0)) / H_SCALE;
      }
      const x = linear(J, st.r.map(y => -y));
      if (!x) return null;
      let step = 1;
      for (let q = 0; q < k; q++) step = Math.min(step, 3 / Math.abs(x[q]));
      on.forEach((q, r) => { if (x[k + r] < 0) step = Math.min(step, 0.9 * c[q] / -x[k + r]); });
      if (more) step = Math.min(step, (freeT ? 15 : 1.5) / Math.abs(x[m - 1]));
      let next = null;
      for (let half = 0; half < 14; half++, step /= 2) {
        const uu = u.map((y, q) => y + step * x[q]), cc = c.slice(), TT = more && freeT ? T + step * x[m - 1] : T, lp = more && !freeT ? lnP + step * x[m - 1] : lnP;
        on.forEach((q, r) => { cc[q] = c[q] + step * x[k + r]; });
        if (TT < T_MIN || TT > T_MAX) continue;
        const t = equations(uu, cc, TT, lp, a);
        if (t && (t.norm <= st.norm * (1 - 1e-4 * step) || t.norm < TOL || half === 8)) { if (half === 8) stuck++; next = { t, uu, cc, TT, lp }; break; }
      }
      if (!next || (stuck > 2 && alcohols.some(i => z[i] > 0))) return null;   // no step comes closer
      ({ t: st, uu: u, cc: c, TT: T, lp: lnP } = next);
      const scale = Math.max(...z.map((y, i) => (i === iw ? 0 : y)), 1e-300);
      // a crystal that dissolves, one that is missing
      const gone = st.on.find(q => c[q] < 1e-9 * scale);
      if (gone !== undefined && it > 2) { if (++changes > 12) return null; act[gone] = false; c[gone] = 0; st = equations(u, c, T, lnP); if (!st) return null; continue; }
      if (st.norm < TOL) {
        let add = -1;
        st.s.forEach((y, q) => { if (!act[q] && y.value > 1e-8 && (add < 0 || y.value > st.s[add].value)) add = q; });
        if (add < 0) {
          return { ...answer(T, want.P ?? Math.exp(lnP), st.a.l, st.a.v, c, list, st.e, z0), iterations: it };
        }
        if (++changes > 12) return null;
        act[add] = true;
        if (exchange().free.length) again();
        c[add] = 1e-6 * scale;
        st = equations(u, c, T, lnP);
        if (!st) return null;
      }
    }
    return null;
  }

  // ---- 3. the safe way
  const heat = s => hVap(s.T, s.v) + (s.e ? hLiq(s.e) : 0) + crystalHeat(s.c, s.list, s.T);
  /** Two states at the same T and P, a share w of the second. */
  function mix(a, b, w, z) {
    const part = (x, y) => x.map((v, i) => (1 - w) * v + w * y[i]), l = part(a.l, b.l), list = a.list;
    return answer(b.T, b.P, l, part(a.v, b.v), part(a.c, b.c), list, sum(l) > 0 ? liq.evaluate(b.T, l, { slopes: "T" }) : null, z);
  }
  /**
   * The state whose property has the value wanted; of(x): the T-P state at x (a temperature, or ln P), prop(state) - wanted rises or falls with x in `sense`.
   */
  function search(of, prop, sense, x0, lo, hi, step, z) {
    const seen = new Map(), g = x => { if (!seen.has(x)) { const s = of(x); if (!s) throw failRange("OUT_OF_RANGE", "no state"); seen.set(x, { s, g: sense * prop(s) }); } return seen.get(x).g; };
    const tryAt = x => { try { return g(x); } catch (e) { if (!isCheptaError(e)) throw e; return NaN; } };
    let a = Math.min(hi, Math.max(lo, x0)), ga = tryAt(a);
    for (let k = 1; Number.isNaN(ga) && k < 30; k++) for (const s of [-1, 1]) { const x = a + s * k * step; if (x >= lo && x <= hi && Number.isNaN(ga)) { const v = tryAt(x); if (!Number.isNaN(v)) { a = x; ga = v; } } }
    if (Number.isNaN(ga)) return null;
    if (ga === 0) return seen.get(a).s;
    let b = a, gb = ga, d = step / 4;
    for (let k = 0; k < 200 && ga * gb > 0; k++) {
      const x = Math.min(hi, Math.max(lo, ga < 0 ? b + d : b - d));
      if (x === b) return null;
      const v = tryAt(x);
      if (Number.isNaN(v)) { d *= 0.3; if (d < 1e-7) return null; continue; }
      a = b; ga = gb; b = x; gb = v; d *= 1.7;
    }
    if (!(ga * gb <= 0)) return null;
    if (a > b) [a, b, ga, gb] = [b, a, gb, ga];
    // the bracket shrinks until the property is met or the two ends are one temperature: a jump
    let side = 0, wa = ga, wb = gb;
    for (let k = 0; k < 200 && b - a > 1e-11 * Math.max(1, Math.abs(b)); k++) {
      let x = k % 4 === 3 ? (a + b) / 2 : b - wb * (b - a) / (wb - wa);
      if (!(x > a && x < b)) x = (a + b) / 2;
      const v = g(x);
      if (Math.abs(v) < 1e-10) return seen.get(x).s;
      if (v < 0) { a = x; ga = wa = v; if (side < 0) wb /= 2; side = -1; } else { b = x; gb = wb = v; if (side > 0) wa /= 2; side = 1; }
    }
    const A = seen.get(a)?.s ?? of(a), B = seen.get(b)?.s ?? of(b);
    return mix(A, B, ga === gb ? 0 : -ga / (gb - ga), z);
  }

  /** At T and P, also written with its gases first where that is needed. */
  function anyTP(z, T, P) {
    const r = atTP(z, T, P);
    if (r || feed) return r;
    const other = gasesFirst(z);
    if (!other) return null;
    feed = z;
    try { return atTP(other, T, P); } finally { feed = null; }
  }
  const again = f => { const r = f(); if (r) return r; warm = null; return f(); };   // from the last answer, else from the beginning
  const byTemperature = (z, P, prop, T0) => search(T => again(() => anyTP(z, T, P)), prop, 1, T0, T_MIN, T_MAX, 8, z);
  /** Liquid and crystals below the boiling point, with the enthalpy H, or null. top: that boiling point; null where it could not be calculated: then from the cold end up. */
  function colder(z, P, H, top) {
    const f = T => { const c = condensed(T, z); if (!c || c.dry) throw failRange("OUT_OF_RANGE", "no state"); return hLiq(c.e) + crystalHeat(c.c, c.list, T) - H; };
    const at = T => { const c = quiet(() => condensed(T, z)); return c && !c.dry && totalP(c.e) <= P * (1 + 1e-6) ? answer(T, P, c.l, zero(), c.c, c.list, c.e, z) : null; };
    const between = (a, b) => { const T = quiet(() => brent(f, a, b, { xtol: 1e-11 })); return T === null ? null : at(T); };
    if (top !== null) {
      const g = quiet(() => f(top));
      if (g === null || g <= 0) return g === null ? null : at(top);
      let holes = 0;   // temperatures without an answer, where one hydrate gives way to another
      for (let hi = top; hi > T_MIN;) { const lo = Math.max(T_MIN, hi - 10), v = quiet(() => f(lo)); if (v !== null && v <= 0) return between(lo, hi); hi = v === null ? hi - 10 : lo; if (v === null && ++holes > 2) return null; }
      return null;
    }
    let below = null;   // the last temperature that is too cold
    for (let T = T_MIN + 1; T < T_MAX; T += 8) {
      if (sum(alcohols.map(i => (z[i] > 0 ? Math.exp(liq.lnK(i, T)) : 0))) > 3 * P) break;
      const v = quiet(() => f(T));
      if (v === null) continue;
      if (v === 0) return at(T);
      if (v > 0) return below === null ? null : between(below, T);
      below = T;
    }
    return null;
  }
  /** At P with the enthalpy H. T0: a first temperature. */
  function atEnergy(z, P, H, T0) {
    const share = sum(z.map((x, i) => (volatile[i] && i !== iw && roles[i].light ? x : 0)));
    if (z[iw] > 0) {
      // the saturated solution boils: its temperature, then the vapour that the heat makes
      const start = quiet(() => boilingStart(z, P, T0, share));
      // all of it vapour and crystals: the temperature from the enthalpy, then the test that a drop would boil
      if (alcohols.some(i => z[i] > 0) && !(start && start.H >= H)) {
        const dryH = T => { const d = dryAt(z, T, P); if (!d) throw failRange("OUT_OF_RANGE", "no state"); return heat(d) - H; }, low = start?.T ?? 320, T = quiet(() => (dryH(low) < 0 ? brent(dryH, low, T_MAX, { xtol: 1e-11 }) : null)), d = T === null ? null : quiet(() => dryChecked(z, T, P));
        if (d) return d;
      }
      if ((!start || start.H >= H - 1e-4) && share === 0 && alcohols.some(i => z[i] > 0)) {
        const r = colder(z, P, H, start?.T ?? null);
        if (r) return r;
      } else if (start && start.H < H && alcohols.some(i => z[i] > 0)) {
        // the alcohol leaves with the water: the state with about that much vapour, then the one with the enthalpy
        const all = sum(z.map((x, i) => (volatile[i] ? x : 0))), latent = liq.hGas(iw, start.T) - liq.hLiquid(iw, start.T);
        let VF = Math.min(0.9 * all, (H - start.H) / latent);
        for (let k = 0; k < 4 && VF > 1e-9; k++) {
          const c = quiet(() => atShare(z, { P }, VF, start.T)), r = c && quiet(() => together(z, { P, H }, { T: c.T, P, v: c.v }));
          if (r) return r;
          VF = c ? Math.min(0.5 * (VF + all), Math.max(0.3 * VF, VF + (H - heat(c)) / latent)) : 0.6 * VF;
        }
      } else if (start && start.H < H) {
        const latent = liq.hGas(iw, start.T) - liq.hLiquid(iw, start.T);
        for (const f of [1, 0.6]) {
          const v = start.v.slice(); v[iw] = Math.min(0.98 * z[iw], v[iw] + f * (H - start.H) / latent);
          // HCl, HNO3 and NH3 leave with the water at their pressures over the boiling liquid: from none at all Newton's method never got there
          const { lnp } = start.s.e;
          for (let i = 0; i < n; i++) if (volatile[i] && z[i] > 0 && !(v[i] > 0)) v[i] = Math.min(0.5 * z[i], lnp[i] === null ? 0 : v[iw] * Math.exp(lnp[i] - lnp[iw]));
          const r = quiet(() => together(z, { P, H }, { T: start.T, P, v }));
          if (r) return r;
        }
      }
    }
    return byTemperature(z, P, s => heat(s) - H, T0);
  }
  /** Where the feed with its crystals begins to boil at P (gases that hardly dissolve are vapour from the start). */
  function boilingStart(z, P, T0, share) {
    const b = z.slice(), v = zero();
    if (share > 0) for (let i = 0; i < n; i++) if (volatile[i] && i !== iw && roles[i].light) { v[i] = 0.999 * z[i]; b[i] = 1e-3 * z[i]; }
    let T = Math.min(T_MAX - 1, Math.max(T_MIN + 1, share > 0 ? T0 : T0 ?? 373.15)), s = null;
    if (share === 0) for (let k = 0; k < 25; k++) {
      s = condensed(T, b);
      if (!s || s.dry) return null;
      const f = lnTotal(s.e) - Math.log(P);
      let slope = 0; const p = totalP(s.e); s.e.lnp.forEach((x, i) => { if (x !== null) slope += Math.exp(x) / p * s.e.dlnp_dT[i]; });
      if (Math.abs(f) < 1e-7) break;
      const next = T - Math.max(-25, Math.min(25, f / slope));
      T = Math.min(T_MAX, Math.max(T_MIN, next));
    } else s = condensed(T, b);
    if (!s || s.dry) return null;
    return { T, v, H: hVap(T, v) + hLiq(s.e) + crystalHeat(s.c, s.list, T), s };
  }
  /** At P or T with the share VF of all moles in the vapour. */
  function atShare(z, given, VF, T0) {
    const vol = ids.map((_, i) => i).filter(i => volatile[i] && z[i] > 0), watery = vol.length === 1;
    if (watery || VF === 0) {
      const v = zero(); v[iw] = VF;
      const b = z.map((x, i) => x - v[i]);
      if (!(b[iw] >= 0)) return null;
      const at = T => { const r = condensed(T, b); if (!r) throw failRange("OUT_OF_RANGE", "too strong"); return r; };
      const out = (T, r) => (r.dry ? null : answer(T, totalP(r.e), r.l, v, r.c, r.list, r.e, z));
      if (given.T !== undefined) { const r = quiet(() => at(given.T)); return r && out(given.T, r); }
      const f = T => { const r = at(T), e = r.dry ? r.last?.e : r.e; if (!e) throw failRange("OUT_OF_RANGE", "dry"); return lnTotal(e) - Math.log(given.P); };
      const x = quiet(() => { let a = Math.max(T_MIN, Math.min(T_MAX, T0)), fa = f(a), c = a, fc = fa; for (let k = 0; k < 60 && fa * fc > 0; k++) { c = Math.min(T_MAX, Math.max(T_MIN, fa < 0 ? a + 4 + k : a - 4 - k)); if (c === a) return null; fc = f(c); if (fa * fc > 0) { a = c; fa = fc; } } return fa === 0 ? a : brent(f, Math.min(a, c), Math.max(a, c), { xtol: 1e-11 }); });
      const r = x === null ? null : quiet(() => out(x, at(x)));
      if (r) return r;
    }
    // beside an alcohol: all equations at once, from the vapour over the liquid that is left when VF has gone
    if (VF > 0 && VF < sum(vol.map(i => z[i])) && alcohols.some(i => z[i] > 0)) {
      let v = z.map((x, i) => (volatile[i] ? VF * x / sum(vol.map(q => z[q])) : 0)), T = given.T ?? T0, P = given.P;
      for (let k = 1; k <= 12; k++) {
        const c = quiet(() => condensed(T, z.map((x, i) => x - v[i])));
        if (!c || c.dry) break;
        const e = c.e, p = totalP(e), b = z.map((x, i) => x - v[i]);
        if (given.T === undefined) { let slope = 0; e.lnp.forEach((x, i) => { if (x !== null && b[i] > 0) slope += Math.exp(x) / p * e.dlnp_dT[i]; }); T = Math.min(T_MAX, Math.max(T_MIN, T - Math.max(-15, Math.min(15, Math.log(p / P) / slope)))); } else P = p;
        // the vapour of these pressures, no component beyond what there is
        const K = z.map((x, i) => (volatile[i] && z[i] > 0 && e.lnp[i] !== null ? Math.exp(e.lnp[i]) / p / b[i] : 0));
        let lo = 0, hi = 1e6; for (let j = 0; j < 80; j++) { const t = (lo + hi) / 2; if (sum(z.map((x, i) => x * t * K[i] / (1 + t * K[i]))) < VF) lo = t; else hi = t; }
        v = v.map((x, i) => (K[i] ? 0.4 * x + 0.6 * z[i] * lo * K[i] / (1 + lo * K[i]) : 0));
        if (k % 4 === 0) { const r = quiet(() => together(z, given.T !== undefined ? { T, VF } : { P, VF }, { T, P, v })); if (r) return r; }
      }
      return null;   // a search over states at T and P would take a minute and found nothing either
    }
    const prop = s => sum(s.v) - VF;
    if (given.T !== undefined) {
      const p0 = quiet(() => totalP(condensed(given.T, z).e)) ?? liq.psatWater(given.T);
      return search(x => again(() => anyTP(z, given.T, Math.exp(x))), prop, -1, Math.log(p0), Math.log(1e-4), Math.log(1e5), 0.5, z);
    }
    return byTemperature(z, given.P, prop, T0);
  }
  /** An answer at its T with the enthalpy of its liquid ready. */
  const ready = s => { if (s?.e && !s.e.h) s.e = liq.evaluate(s.T, s.l, { slopes: "T" }); return s; };
  /** The same mixture written with as much as possible of the gases (Na2CO3 + CO2 + H2O for 2 NaHCO3): more of a gas can leave than the feed names. Null when that changes nothing. */
  function gasesFirst(z) {
    const out = z.slice();
    let changed = false;
    for (const w of exchange().free) for (let g = 0; g < n; g++) {
      if (!volatile[g] || g === iw || Math.abs(w[g]) < 1e-9) continue;
      const sign = Math.sign(w[g]);
      let t = Infinity;
      for (let i = 0; i < n; i++) if (sign * w[i] < -1e-12) t = Math.min(t, out[i] / (-sign * w[i]));
      if (Number.isFinite(t) && t > 1e-12) { for (let i = 0; i < n; i++) out[i] = Math.max(0, out[i] + t * sign * w[i]); changed = true; }
      break;
    }
    return changed ? out : null;
  }
  /**
   * Why no answer was found, if it is that: a crystal falls out, and what is left in solution cannot be written with the components (CaSO4 from H2SO4 + CaCl2 leaves
   * HCl). e: the liquid without crystals. → { crystal, cation, anion } of the missing salt or acid, or null
   */
  function missing(e, z) {
    const list = kit(z).list.length ? kit(z).list : [];
    for (const { k } of oversaturated(e, z)) {
      const at = x => settle(e.l.map((v, i) => v - x * k.N[i])), size = sum(e.l) - e.l[iw];
      let lo = 0, hi = size;
      for (let j = 0; j < 50; j++) { const x = (lo + hi) / 2; if (at(x)) lo = x; else hi = x; }
      const l = lo > 0 ? at(lo) : e.l, e1 = quiet(() => quietly(() => liq.evaluate(e.T, l)));
      if (!e1 || !(saturation(e1, [k], false, z)[0].value > 1e-6)) continue;   // it stops because the crystal has formed, not because of the writing
      const sp = e1.solver.sys, of = sign => sp.species.map((id, i) => ({ id, m: e1.solution.molality[i], q: sp.charge[i] })).filter(x => Math.sign(x.q) === sign && !k.rec.ions[x.id] && !(k.rec.ions["SO4-2"] && x.id === "HSO4-")).sort((a, b) => b.m - a.m)[0];
      const c = of(1), a = of(-1);
      if (c?.m > 1e-3 && a?.m > 1e-3) return { crystal: k.rec.id, cation: c.id, anion: a.id };
    }
    return null;
  }
  const wrap = f => (z, ...a) => {
    warm = null; feed = null; misses = 0; slowly = 0;
    let r = quietly(() => f(z, ...a)), other = null;
    if (!r && (other = gasesFirst(z))) {
      warm = null; feed = z;
      try { r = quietly(() => f(other, ...a)); } finally { feed = null; }
    }
    return ready(r);
  };
  return { kit, outOfPlace: (e, z) => kit(z).list.filter(k => outOfPlace(k.rec, e.T, e.l) && liq.product(e, k.rec.ions, k.rec.water, false)?.value > k.f.lnK(e.T)), missing: (e, z) => quietly(() => missing(e, z)), oversaturated, saturation, condensed: (T, b) => { warm = null; misses = 0; slowly = 0; return condensed(T, b); }, heat: crystalHeat, entropy: crystalEntropy,
    atTP: wrap(atTP), atEnergy: wrap(atEnergy), atShare: wrap(atShare), byProperty: wrap(byTemperature) };
}
