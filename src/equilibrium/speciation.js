/**
 * Ions at equilibrium (proposal 0035, step E3): from what was put into the water (salts, acids, bases, dissolved gases) to
 * the molality and activity of every species that is really there, the pH and the activity of water.
 *
 *   const s = aqueousSystem(["NaOH", "carbon-dioxide"]);         // once: finds the species and the reactions
 *   const r = s.solve(298.15, [1, 0.5]);                         // mol per kg of the water put in; many times, fast
 *   s.check(r)                                                   // refuses, or returns the warnings; for the answer only
 *
 * Equations. Unknowns: ln m of every dissolved species and ln w, the kilograms of water left per kg put in (NaOH + HCl makes
 * water, CO2 + H2O uses it). For each reaction the mass action law, sum nu_i ln a_i = ln K(T), with a = m gamma and the
 * activity of water; for the rest the amounts that no reaction changes. These follow from the reactions themselves by Gauss-
 * Jordan elimination: every reaction gives one "secondary" species written in "master" species, H+ and water, as in PHREEQC
 * (D. L. Parkhurst, C. A. J. Appelo, User's guide to PHREEQC version 2, USGS Water-Resources Investigations Report 99-4259, 1999,
 * chapter "Equations on which the program is based"; the manual is in the program's package). Each reaction is balanced in elements and charge, so both balances hold in the answer as exactly as in the feed.
 *
 * Solution. The start takes every activity coefficient as 1. At a given activity of H+ the other master species then follow one
 * by one, and the amount of H+ bound and free only rises with that activity (the problem is convex), so halving an interval
 * always finds it. From there Newton's method with the exact matrix of the ion model. The derivatives of the answer come from
 * the same matrix. An amount of zero is carried as 1e-20 mol/kg, so an absent ion needs no case of its own.
 *
 * It never asks which ion model it has (src/thermo/electrolyte/model.js), nor which acid: a weak acid or base is a line of
 * src/data/ions.json with its dissociation. The enthalpy (step E5, src/thermo/electrolyte/enthalpy.js) needs only `dlnActivity_dT` and `dlnWater_dT`.
 */
import { ionModel, M_WATER } from "../thermo/electrolyte/model.js";
import { dissociation, dissociationReactions, findSalt, isSpecies, saltFromFormula, species as speciesRecord, speciesByName, speciesOfComponent } from "../thermo/electrolyte/ions.js";
import { findComponent } from "../thermo/components.js";
import { fail, isCheptaError } from "../util/errors.js";
import { collectExtrapolations, quietly } from "../util/ranges.js";

const LN10 = Math.LN10;
const TRACE = 1e-20;        // mol/kg, an amount of zero
const MAX_ITER = 60, STEP_MAX = 4, TOL = 1e-7;   // the last step, below TOL in ln m, is still taken: the error left is its square
const W = "H2O", H = "H+";

/**
 * What a name puts into the water: a salt, acid or base of ions.json, an ion or dissolved species, a component that dissolves as
 * one ("acetic acid", "CO2", "64-19-7"), or the formula of a salt of two known ions ("KH2PO4").
 * @returns {{id: string, name: string, species: Object<string, number>}}
 */
export function dissolved(name) {
  const text = String(name ?? "").trim().replace(/^salt:/, "");   // the id of a salt written as a formula (components.js)
  const salt = findSalt(text);
  if (salt) return { id: salt.id, name: salt.name, species: salt.ions };
  if (text === W || /^water$/i.test(text)) throw fail("BAD_INPUT", "Water is the solvent: every amount is per kg of water. Leave it out of the list.");
  const own = isSpecies(text) ? text : speciesByName(text);
  if (own) return { id: own, name: speciesRecord(own).name, species: { [own]: 1 } };
  let id = null;
  try { id = findComponent(text); } catch (e) { if (!isCheptaError(e)) throw e; }
  if (id === "water") throw fail("BAD_INPUT", "Water is the solvent: every amount is per kg of water. Leave it out of the list.");
  const s = id && speciesOfComponent(id);
  if (s) return { id, name: speciesRecord(s).name, species: { [s]: 1 } };
  const ions = saltFromFormula(text);
  if (ions) return { id: text, name: text, species: ions };
  throw fail(id ? "MISSING_DATA" : "BAD_INPUT", id
    ? `"${text}" is a component of CHEPTA, but its behaviour as an acid, a base or a dissolved substance in water with ions is not in the data yet (src/data/ions.json).`
    : `"${text}" is not known in water. Give a salt, acid or base (NaCl, KH2PO4, "acetic acid"), a dissolved gas (CO2, NH3, SO2) or an ion with its charge last (HCO3-, SO4-2).`);
}

/** The reactions that belong to a set of species: those with all their own species of one side (not H+, OH- or water) present. */
function network(present, off) {
  const list = dissociationReactions(), own = s => s !== W && s !== H && s !== "OH-";
  const all = new Set([...present, H, "OH-"]), used = new Set(["water"]);
  for (let more = true; more;) {
    more = false;
    for (const r of list) {
      if (used.has(r.id) || off.includes(r.id)) continue;
      const side = q => Object.entries(r.stoichiometry).filter(([s, nu]) => nu * q > 0 && own(s)).map(([s]) => s);
      const here = v => v.length > 0 && v.every(s => all.has(s));
      if (!here(side(1)) && !here(side(-1))) continue;
      used.add(r.id); more = true;
      for (const s of Object.keys(r.stoichiometry)) if (s !== W) all.add(s);
    }
  }
  return { species: [...all], reactions: list.filter(r => used.has(r.id)) };
}

/** Solve A x = b in place for the columns of b (n by k), Gauss with row exchange; false when the matrix is singular. */
function gauss(A, b, n, k) {
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    if (!(Math.abs(A[p][c]) > 1e-300)) return false;
    if (p !== c) { [A[p], A[c]] = [A[c], A[p]]; [b[p], b[c]] = [b[c], b[p]]; }
    const Ac = A[c], bc = b[c], d = 1 / Ac[c];
    for (let i = c + 1; i < n; i++) {
      const f = A[i][c] * d;
      if (f === 0) continue;
      const Ai = A[i], bi = b[i];
      for (let j = c + 1; j < n; j++) Ai[j] -= f * Ac[j];
      for (let j = 0; j < k; j++) bi[j] -= f * bc[j];
    }
  }
  for (let j = 0; j < k; j++) for (let i = n - 1; i >= 0; i--) {
    let s = b[i][j];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * b[c][j];
    b[i][j] = s / A[i][i];
  }
  return true;
}
const matrix = (n, k) => Array.from({ length: n }, () => new Float64Array(k));

/**
 * The species and reactions of a list of things dissolved in water, ready to be solved many times.
 * @param {string[]} components  names; see dissolved()
 * @param {{model?: string, without?: string[], parameters?: object}} [opts]  without: reactions to switch off (ids of ions.json);
 *        parameters: other numbers for the ion model (see ionModel)
 */
export function aqueousSystem(components, opts = {}) {
  const { model: modelName = "PITZER", without = [], parameters } = opts;
  if (!Array.isArray(components)) throw fail("BAD_INPUT", "Give a list of what is in the water, for example [\"NaOH\", \"CO2\"].");
  const known = dissociationReactions().map(r => r.id);
  for (const id of without) {
    if (!known.includes(id)) throw fail("BAD_INPUT", `Unknown dissociation "${id}". Available: ${known.join(", ")}.`);
    if (id === "water") throw fail("BAD_INPUT", "The dissociation of water itself cannot be switched off: without it there is no pH.");
  }
  const comps = components.map(dissolved);
  const net = network(comps.flatMap(c => Object.keys(c.species)), without);
  const unused = without.filter(id => !network(comps.flatMap(c => Object.keys(c.species)), without.filter(x => x !== id)).reactions.some(r => r.id === id));
  const ids = net.species, n = ids.length, at = new Map(ids.map((s, i) => [s, i])), nc = comps.length;
  at.set(W, n);
  const model = ionModel(modelName, ids, { parameters });
  const iH = at.get(H), nr = net.reactions.length;

  // Gauss-Jordan on the reactions: row q becomes  secondary[q] + sum of masters = 0,  ln K'(q) = sum comb[q][r] ln K(r)
  const row = net.reactions.map(r => { const v = new Float64Array(n + 1); for (const [s, nu] of Object.entries(r.stoichiometry)) v[at.get(s)] = nu; return v; });
  const comb = net.reactions.map((_, q) => { const v = new Float64Array(nr); v[q] = 1; return v; });
  const uses = ids.map((_, i) => row.reduce((a, v) => a + (v[i] !== 0 ? 1 : 0), 0));
  const sec = [];
  for (let q = 0; q < nr; q++) {
    let p = -1;   // the species found in the fewest reactions, so that the masters are the shared ones
    for (let i = 0; i < n; i++) if (i !== iH && Math.abs(row[q][i]) > 1e-9 && (p < 0 || uses[i] < uses[p])) p = i;
    if (p < 0) throw new Error(`Internal: the dissociation "${net.reactions[q].id}" repeats another one.`);
    const d = row[q][p];
    for (const v of [row[q], comb[q]]) for (let j = 0; j < v.length; j++) v[j] /= d;
    for (let o = 0; o < nr; o++) {
      const f = row[o][p];
      if (o === q || f === 0) continue;
      for (let j = 0; j <= n; j++) row[o][j] -= f * row[q][j];
      for (let j = 0; j < nr; j++) comb[o][j] -= f * comb[q][j];
    }
    sec.push(p);
  }
  const masters = ids.map((_, i) => i).filter(i => !sec.includes(i)), nm = masters.length;   // H+ is one of them
  const A = sec.map((_, q) => masters.map(k => -row[q][k] || 0)), Aw = sec.map((_, q) => -row[q][n] || 0);
  // conserved amounts: C[k] on the species, one row for each master, and one for water
  const C = masters.map((k, a) => { const v = new Float64Array(n); v[k] = 1; sec.forEach((s, q) => { v[s] = A[q][a]; }); return v; });
  const Cw = new Float64Array(n); sec.forEach((s, q) => { Cw[s] = Aw[q]; });
  const kH = masters.indexOf(iH);
  const amounts = comps.map(c => { const v = new Float64Array(n); for (const [s, k] of Object.entries(c.species)) v[at.get(s)] = k; return v; });
  const dot = (a, b) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; };
  const Tc = C.map(c => amounts.map(v => dot(c, v))), Tcw = amounts.map(v => dot(Cw, v));   // conserved amounts per mol of each component
  const zc = amounts.map(v => ids.reduce((a, s, i) => a + v[i] * model.charge[i], 0));

  let hot = null;
  const constants = T => {
    if (hot?.T === T) return hot;
    const k = net.reactions.map(r => dissociation(r.id, T, { model: modelName }));
    const mix = f => comb.map(c => k.reduce((a, r, j) => a + c[j] * f(r), 0));
    return (hot = { T, lnK: mix(r => r.lnK), dlnK: mix(r => r.dlnK_dT), k });
  };

  /** ln m from ln activities found by halving, all activity coefficients taken as lnG (0 at the start). */
  function start(K, Tk, Tw, lnG) {
    const w = Math.max(Tw * M_WATER, 1e-3), lam = new Float64Array(nm), lnm = new Float64Array(n);
    masters.forEach((_, a) => { lam[a] = Math.log(Math.max(Tk[a], TRACE)); });
    const fill = () => {
      masters.forEach((i, a) => { lnm[i] = lam[a] - lnG[i]; });
      sec.forEach((i, q) => { let v = K.lnK[q] - lnG[i]; for (let a = 0; a < nm; a++) v += A[q][a] * lam[a]; lnm[i] = Math.min(v, 300); });
    };
    const total = a => { let s = 0; for (let i = 0; i < n; i++) if (C[a][i] !== 0) s += C[a][i] * Math.exp(lnm[i]); return s * w; };
    const coupled = A.some(v => v.filter((x, a) => a !== kH && x !== 0).length > 1);
    let lo = -60, hi = 10;
    for (let it = 0; it < 34; it++) {
      lam[kH] = (lo + hi) / 2;
      for (let pass = 0; pass < (coupled ? 30 : 1); pass++) {
        for (let a = 0; a < nm; a++) if (a !== kH) { fill(); const s = total(a); if (s > 0) lam[a] += Math.log(Math.max(Tk[a], TRACE) / s); }
      }
      fill();
      if (total(kH) > Tk[kH]) hi = lam[kH]; else lo = lam[kH];
    }
    const u = new Float64Array(n + 1);
    u.set(lnm); u[n] = Math.log(w);
    return u;
  }

  const m = new Float64Array(n);
  /** The equations at u: residuals F (scaled to ln units and fractions) and, in J, their exact matrix. */
  function equations(T, u, K, Tk, Tw, J, F) {
    for (let i = 0; i < n; i++) m[i] = Math.exp(u[i]);
    const w = Math.exp(u[n]), g = model.evaluate(T, m, { derivatives: true });
    const dg = g.dlnGamma_dm, dw = g.dlnWater_dm, scale = new Float64Array(n + 1);
    for (let q = 0; q < nr; q++) {
      const s = sec[q], a = A[q], Jq = J[q];
      let f = u[s] + g.lnGamma[s] - Aw[q] * g.lnWater - K.lnK[q];
      for (let j = 0; j < n; j++) Jq[j] = dg[s][j] - Aw[q] * dw[j];
      Jq[s] += 1 / m[s];
      for (let k = 0; k < nm; k++) if (a[k] !== 0) {
        const i = masters[k], di = dg[i];
        f -= a[k] * (u[i] + g.lnGamma[i]);
        for (let j = 0; j < n; j++) Jq[j] -= a[k] * di[j];
        Jq[i] -= a[k] / m[i];
      }
      for (let j = 0; j < n; j++) Jq[j] *= m[j];
      Jq[n] = 0; F[q] = f; scale[q] = 1;
    }
    for (let k = 0; k <= nm; k++) {
      const c = k < nm ? C[k] : Cw, r = nr + k, Jr = J[r];
      let sum = k < nm ? 0 : 1 / M_WATER, size = sum;
      for (let j = 0; j < n; j++) { const v = c[j] * m[j]; sum += v; size += Math.abs(v); Jr[j] = v * w; }
      size = size * w || 1;
      for (let j = 0; j < n; j++) Jr[j] /= size;
      Jr[n] = sum * w / size;
      F[r] = (sum * w - (k < nm ? Tk[k] : Tw)) / size; scale[r] = size;
    }
    return { g, w, scale };
  }

  const J = matrix(n + 1, n + 1), F = new Float64Array(n + 1), size2 = v => { let s = 0; for (const x of v) s += x * x; return s; };
  /** Newton's method from u; { ok, iterations, worst } */
  function newton(T, u, K, Tk, Tw, top) {
    let e = equations(T, u, K, Tk, Tw, J, F), f = size2(F);
    for (let it = 1; it <= MAX_ITER; it++) {
      const rhs = Array.from(F, v => new Float64Array([-v]));
      if (!gauss(J.map(r => Float64Array.from(r)), rhs, n + 1, 1)) return { ok: false, iterations: it };
      let big = 0;
      for (const r of rhs) big = Math.max(big, Math.abs(r[0]));
      if (!Number.isFinite(big)) return { ok: false, iterations: it };
      if (big < TOL) return { ok: true, iterations: it, e, last: rhs };   // J still belongs to u
      let step = Math.min(1, STEP_MAX / big);
      const from = u.slice();
      for (let half = 0; ; half++) {
        for (let i = 0; i <= n; i++) u[i] = Math.min(from[i] + step * rhs[i][0], top);
        e = equations(T, u, K, Tk, Tw, J, F);
        const f1 = size2(F);
        if (f1 <= f || half === 5) { f = f1; break; }
        step /= 2;
      }
      if (!Number.isFinite(f)) return { ok: false, iterations: it };
    }
    return { ok: false, iterations: MAX_ITER };
  }

  /**
   * The solution at equilibrium.
   * @param {number} T  K
   * @param {number[]} amount  mol of each component per kg of the water put in, in the order of `components`
   * @param {{derivatives?: boolean|"T", start?: Float64Array}} [o]  derivatives "T": only those by the temperature; start: `state` of an earlier answer, to save time
   * @returns {object} T_K, amount, water_kg (left per kg put in), molality[], lnActivity[], lnGamma[] (order of `species`), lnWater,
   *   pH, ionicStrength, extent_mol[] (order of `reactions`), iterations, state; with derivatives also dlnActivity[i][j] and
   *   dlnWater[j] by amount[j], dlnActivity_dT[i], dlnWater_dT
   */
  function solve(T, amount, o = {}) {
    if (!(Number.isFinite(T) && T > 0)) throw fail("BAD_INPUT", `The temperature must be a positive number in K, found ${T}.`);
    if (!amount || amount.length !== nc) throw fail("BAD_INPUT", `${nc} amounts are needed (${comps.map(c => c.name).join(", ")}), found ${amount?.length ?? typeof amount}.`);
    let net0 = 0, eq = 0;
    for (let j = 0; j < nc; j++) {
      if (!(amount[j] >= 0 && Number.isFinite(amount[j]))) throw fail("BAD_INPUT", `${comps[j].name}: the amount must be zero or more mol per kg of water, found ${amount[j]}.`);
      net0 += zc[j] * amount[j]; eq += Math.abs(zc[j]) * amount[j];
    }
    if (Math.abs(net0) > 1e-9 * eq) throw fail("BAD_INPUT", `The ions given are not electrically neutral: ${net0 > 0 ? "+" : ""}${+net0.toPrecision(4)} mol of charge per kg of water. Add the missing ion.`, { net_charge_mol_kg: net0 });
    const K = constants(T);
    const Tk = Tc.map((t, k) => { const v = t.reduce((a, x, j) => a + x * amount[j], 0); return k === kH || v > TRACE ? v : TRACE; });
    const Tw = 1 / M_WATER + Tcw.reduce((a, x, j) => a + x * amount[j], 0);
    if (!(Tw > 0)) throw fail("BAD_INPUT", "More water would be used up by the reactions than there is. Give less of the dissolved substances.");

    // no species can be stronger than all that was put in, with room for the water used up. Far above, the ion model has false
    // solutions, for example with most of the water split into ions
    const top = Math.log(60 + 4 * amounts.reduce((a, v, j) => a + amount[j] * v.reduce((b, x) => b + x, 0), 0));
    let u = null, r = null, iterations = 0;
    const attempt = v => { u = v; r = newton(T, u, K, Tk, Tw, top); iterations += r.iterations; return r.ok; };
    const given = o.start?.length === n + 1 && o.start.every(Number.isFinite);
    const lnG = new Float64Array(n), sharpen = part => {   // the activity coefficients at u, for a better start
      for (let i = 0; i < n; i++) m[i] = Math.exp(Math.min(u[i], 4));
      const g = model.evaluate(T, m).lnGamma;
      for (let i = 0; i < n; i++) lnG[i] += part * (Math.max(-12, Math.min(12, g[i])) - lnG[i]);
    };
    if (!(given && attempt(Float64Array.from(o.start)))) {
      u = start(K, Tk, Tw, lnG);
      sharpen(1);
      if (!attempt(start(K, Tk, Tw, lnG))) {
        // slowly: the activity coefficients of the last point, a little at a time
        lnG.fill(0);
        u = start(K, Tk, Tw, lnG);
        for (let k = 0; k < 60; k++) { sharpen(0.3); u = start(K, Tk, Tw, lnG); }
        if (!attempt(u)) {
          equations(T, u, K, Tk, Tw, J, F);
          let q = 0;
          F.forEach((v, i) => { if (!(Math.abs(v) <= Math.abs(F[q]))) q = i; });
          const what = q < nr ? `the equilibrium of ${ids[sec[q]]}` : q === n ? "the balance of water" : `the balance of ${ids[masters[q - nr]]}`;
          throw fail("NO_CONVERGENCE", `Ions at equilibrium: no solution was found for ${comps.map((c, j) => `${amount[j]} mol/kg ${c.name}`).join(", ")} at ${T} K after ${iterations} iterations from two starts. ` +
            `Largest error left: ${what} (${F[q].toExponential(2)}). The usual cause is a solution far more concentrated than the ion model allows.`, { iterations, largest: { equation: what, residual: F[q] } });
        }
      }
    }

    // the last small step, taken without a new call of the model
    const { g, w } = r.e, dg = g.dlnGamma_dm, lnGamma = g.lnGamma.slice();
    let lnWater = g.lnWater;
    const m0 = Float64Array.from(u.subarray(0, n), Math.exp);
    for (let j = 0; j < n; j++) {
      const dm = m0[j] * r.last[j][0];
      for (let i = 0; i < n; i++) lnGamma[i] += dg[i][j] * dm;
      lnWater += g.dlnWater_dm[j] * dm;
    }
    for (let i = 0; i <= n; i++) u[i] += r.last[i][0];
    const molality = Array.from(u.subarray(0, n), Math.exp), water = Math.exp(u[n]);
    const lnActivity = lnGamma.map((v, i) => v + u[i]);
    const out = { T_K: T, amount: Array.from(amount), water_kg: water, molality, lnGamma, lnActivity, lnWater, pH: -lnActivity[iH] / LN10,
      ionicStrength: molality.reduce((a, v, i) => a + v * model.charge[i] ** 2 / 2, 0), iterations, state: u };
    // moles of each reaction from the feed on: the change of the secondary species, back through the elimination
    const change = sec.map(s => molality[s] * water - amounts.reduce((a, v, j) => a + v[s] * amount[j], 0));
    out.extent_mol = net.reactions.map((_, q) => change.reduce((a, v, p) => a + comb[p][q] * v, 0));
    out.lnK_dT = K.k.map(k => k.dlnK_dT);

    if (o.derivatives) {
      const nd = o.derivatives === "T" ? 0 : nc, B = matrix(n + 1, nd + 1);   // columns: the amounts, then the temperature
      for (let q = 0; q < nr; q++) {
        let v = g.dlnGamma_dT[sec[q]] - Aw[q] * g.dlnWater_dT - K.dlnK[q];
        for (let k = 0; k < nm; k++) v -= A[q][k] * g.dlnGamma_dT[masters[k]];
        B[q][nd] = -v;
      }
      for (let k = 0; k <= nm; k++) for (let j = 0; j < nd; j++) B[nr + k][j] = (k < nm ? Tc[k][j] : Tcw[j]) / r.e.scale[nr + k];
      if (!gauss(J.map(x => Float64Array.from(x)), B, n + 1, nd + 1)) throw fail("NO_CONVERGENCE", "Ions at equilibrium: the derivatives of the answer do not exist at this state (the matrix is singular).");
      const col = (c, i) => { let s = c === nd ? g.dlnGamma_dT[i] : 0; for (let j = 0; j < n; j++) s += dg[i][j] * m0[j] * B[j][c]; return s + B[i][c]; };
      const wat = c => { let s = c === nd ? g.dlnWater_dT : 0; for (let j = 0; j < n; j++) s += g.dlnWater_dm[j] * m0[j] * B[j][c]; return s; };
      if (nd) { out.dlnActivity = ids.map((_, i) => comps.map((__, j) => col(j, i))); out.dlnWater = comps.map((_, j) => wat(j)); }
      out.dlnActivity_dT = ids.map((_, i) => col(nd, i));
      out.dlnWater_dT = wat(nd);
    }
    return out;
  }

  /** May this answer be used? Throws where the ion model must not be used; otherwise the warnings, also of the constants. */
  function check(answer) {
    const warnings = [];
    if (without.length) {
      const real = without.filter(id => !unused.includes(id));
      if (real.length) warnings.push({ code: "reaction_off", message: `Switched off by you: ${real.join(", ")}. The species and the pH are those of a solution where this does not happen.` });
      if (unused.length) warnings.push({ code: "reaction_not_there", message: `${unused.join(", ")} does not take place in this solution; switching it off changed nothing.` });
    }
    const { extrapolations } = collectExtrapolations(() => { for (const r of net.reactions) dissociation(r.id, answer.T_K, { model: modelName }); });
    warnings.push(...extrapolations.map(e => ({ code: "temperature", message: e.message })));
    // the shares of an absent component (1e-20 mol/kg) are left out: they carry no weight, and charge must cancel exactly
    warnings.push(...model.check(answer.T_K, answer.molality.map(v => (v < 1e-19 ? 0 : v))));
    return warnings;
  }

  return { components: comps, species: ids, charge: model.charge, reactions: net.reactions.map(r => ({ id: r.id, stoichiometry: r.stoichiometry, tier: r.tier })),
    // what no reaction changes, per mol of each component: one row for each master species, the last for water. Two mixtures with the same amounts are the same solution
    conserved: [...Tc, Tcw],
    conservedOf: ions => { const v = new Float64Array(n); for (const [s, k] of Object.entries(ions)) v[at.get(s)] = k; return [...C.map(c => dot(c, v)), dot(Cw, v)]; },
    model, solve: (T, amount, o) => quietly(() => solve(T, amount, o)), check };
}
