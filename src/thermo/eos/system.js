/**
 * Systems described by a cubic equation of state (model "PR" or "SRK"), with binary k_ij
 * from src/data/kij.json (ChemSep, Artistic License 2.0, or fitted to open data). Pairs
 * without a k_ij use 0 and are reported in info.pairs (tier "none") and info.missingPairs;
 * bubble and dew points also return them in `warnings`, with temperatures outside the
 * data range of a stored k_ij.
 *
 * Equations: see cubic.js. Units: T in K, P in kPa, mole fractions.
 */
import { methodAdvice, mhv1Advice, gasPolarPairs, RULE_GASES, isPolar } from "../method-advice.js";
import { componentRecord } from "../components.js";
import { userDataUsed } from "../user-data.js";
import { cubicEos, CUBICS, KIJ_BRIDGE_K } from "./cubic.js";
import { RANGE_MARGIN_K, selection, choosePair, describePair, pairWarnings, lnTerms } from "../library.js";
import { fail } from "../../util/errors.js";
import { withRangePolicy, collectExtrapolations, noteExtrapolation, extrapolationMessage } from "../../util/ranges.js";
import { evaluate } from "../correlations.js";
import { pure } from "../pure.js";
import { eosPhaseMethods } from "../enthalpy.js";
import { requireCritical } from "../critical.js";
import { mhv1Mix } from "./mhv1.js";
import { nrtl } from "../activity/nrtl.js";
import mhv1Data from "../../data/mhv1.json" with { type: "json" };

export const EOS_MODELS = Object.keys(CUBICS);

/** A k_ij is used without a warning up to this far (K) outside its data range. */
export { RANGE_MARGIN_K };

/**
 * The binary k_ij matrix of a cubic equation of state for components `ids`: the user's
 * matrix if given, else the databank sets chosen by `sel` (library.js), else 0.
 * Also used for the vapour of activity-coefficient systems with vapour "PR" or "SRK".
 * K holds k_ij, or the constant part a of k_ij = a + b / T, and KB the b (K) of the sets that have one (null when none).
 * @returns {{K:number[][], KB:number[][]|null, pairs:object[], missing:string[][]}}
 */
export function kijMatrix(ids, model, kij, sel = selection({}), userData = null) {
  const comps = ids.map(id => componentRecord(id, userData));
  const n = ids.length;
  const K = Array.from({ length: n }, () => new Array(n).fill(0));
  const KB = Array.from({ length: n }, () => new Array(n).fill(0));
  const KR = Array.from({ length: n }, () => new Array(n).fill(null));
  const pairs = [], missing = [];
  if (kij !== undefined) {
    const u = kij;
    if (!Array.isArray(u) || u.length !== n || u.some(r => !Array.isArray(r) || r.length !== n || r.some(v => !Number.isFinite(v)))) {
      throw fail("BAD_INPUT", `kij must be an ${n} x ${n} matrix of numbers.`);
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (u[i][j] !== u[j][i]) throw fail("BAD_INPUT", `kij must be symmetric (k_${i}${j} = ${u[i][j]}, k_${j}${i} = ${u[j][i]}).`);
    }
  }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const pair = [comps[i].name, comps[j].name];
    if (kij !== undefined) {
      K[i][j] = K[j][i] = kij[i][j];
      pairs.push({ pair, kij: kij[i][j], tier: "user", source: "given in the system's setup" });
      continue;
    }
    const choice = choosePair(model, ids[i], ids[j], sel, userData?.pairs ?? []);
    if (choice) {
      const k = choice.chosen.params.kij, b = choice.chosen.params.kij_b_K ?? 0;
      K[i][j] = K[j][i] = k;
      KB[i][j] = KB[j][i] = b;
      // the data range of a k_ij(T): outside it cubic.js holds k_ij at the nearer end (decision 2026-12-12-01)
      const range = b ? (choice.chosen.valid?.T_K ?? choice.chosen.T_range_K ?? null) : null;
      if (range) KR[i][j] = KR[j][i] = range.slice();
      pairs.push({ kij: k, ...(b ? { kij_b_K: b } : {}), ...describePair(choice, pair) });
    } else {
      missing.push(pair);
      pairs.push({ pair, kij: 0, tier: "none", source: `no ${model} k_ij in the databank; k_ij = 0 used` });
    }
  }
  const anyB = KB.some(r => r.some(v => v));
  return { K, KB: anyB ? KB : null, KR: anyB && KR.some(r => r.some(v => v)) ? KR : null, pairs, missing };
}

/** A pair's k_ij as text: "0.05", or "0.1883 - 40.62 K / T" for a temperature-dependent set. */
export const kijText = p => (p.kij_b_K ? `${p.kij} ${p.kij_b_K < 0 ? "-" : "+"} ${Math.abs(p.kij_b_K)} K / T` : `${p.kij}`);

/**
 * Refuse a liquid that holds both components of a pair whose chosen k_ij is marked not usable in src/data/kij.json
 * (`not_usable`: carbon dioxide + water, the maintainer, 2026-11-05). Vapour-only work (fugacities of a gas, a
 * flash whose result is all vapour) is not refused: the mark is about the gas's solubility in the liquid. The user's
 * own k_ij (cfg.kij, or My data) carries no mark.
 * @param {object} sys   an equation-of-state system
 * @param {number[]} x   a liquid composition
 * @param {string} what  the calculation, for the message
 */
export function refuseNotUsableLiquid(sys, x, what) {
  for (const p of sys.info?.pairs ?? []) {
    if (!p.not_usable) continue;
    const [i, j] = p.pair.map(name => sys.names.indexOf(name));
    if (i < 0 || j < 0 || !(x[i] > 0 && x[j] > 0)) continue;
    throw fail("NOT_AVAILABLE", `${what}: ${sys.model} with ${p.pair.join(" + ")} in the liquid is refused: ${p.not_usable.reason} (${p.not_usable.decided}). `
      + `For a gas in water use an activity model (NRTL, UNIQUAC, Wilson or ideal), where ${p.pair[0].toLowerCase()} dissolves by Henry's law (proposal 0017), `
      + `or give a k_ij of your own fitted to data (My data).`);
  }
}

/**
 * The NRTL parameters of the MHV1 mixing rule ("SRK/PR + gE (MHV1)", proposal 0018) for components ids. mixing is
 * "MHV1", or { rule: "MHV1", nrtl: { a, b, alpha } } with the n x n matrices given (the fitting script). Per pair, in
 * order: the set fitted inside MHV1 to high-pressure data (src/data/mhv1.json, for this equation of state); else the
 * pair's NRTL set of the databank (fitted to low-pressure VLE: the gE model's parameters carried to high pressure, the
 * purpose of a gE mixing rule); else, for a light gas with a polar component, refused (proposal 0018, item 3: such a pair
 * needs a set fitted inside the rule); else none: g^E = 0 for the pair (an ideal solution in the rule), reported in
 * pairs with tier "none" and in the warnings.
 */
export function gEMatrices(ids, comps, model, mixing, sel, userData) {
  const rule = typeof mixing === "string" ? mixing : mixing?.rule;
  if (String(rule).toUpperCase() !== "MHV1") throw fail("BAD_INPUT", `mixing: "${rule}" is not a mixing rule of CHEPTA. Use "MHV1" (SRK/PR + gE (MHV1)), or leave it out for the classical (van der Waals) rule with k_ij.`);
  const n = ids.length;
  const z = () => Array.from({ length: n }, () => new Array(n).fill(0));
  if (mixing.nrtl) {
    const { a, b, alpha } = mixing.nrtl;
    for (const [k, m] of Object.entries({ a, b, alpha })) {
      if (!Array.isArray(m) || m.length !== n || m.some(r => !Array.isArray(r) || r.length !== n || r.some(v => !Number.isFinite(v)))) throw fail("BAD_INPUT", `mixing.nrtl.${k} must be an ${n} x ${n} matrix of numbers.`);
    }
    const pairs = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push({ pair: [comps[i].name, comps[j].name], tier: "user", source: "given in the system's setup", gE: "NRTL" });
    return { params: { a, b, alpha }, pairs, missing: [] };
  }
  const a = z(), b = z(), c = z(), alpha = z();   // c: the optional ln T term of a databank set
  const pairs = [], missing = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const names = [comps[i].name, comps[j].name];
    const fit = mhv1Data.pairs.find(p => p.model === model && ((p.i === ids[i] && p.j === ids[j]) || (p.i === ids[j] && p.j === ids[i])));
    if (fit) {
      const q = fit.NRTL, flip = fit.i !== ids[i];
      const [aij, aji, bij, bji] = flip ? [q.a_ji, q.a_ij, q.b_ji, q.b_ij] : [q.a_ij, q.a_ji, q.b_ij, q.b_ji];
      a[i][j] = aij; a[j][i] = aji; b[i][j] = bij; b[j][i] = bji; alpha[i][j] = alpha[j][i] = q.alpha;
      pairs.push({ pair: names, gE: "NRTL", set: "mhv1-fitted", tier: fit.tier, source: fit.source.fit, source_ids: fit.source_ids ?? [],
        T_range_K: fit.source.T_range_K ?? null, valid: fit.source.T_range_K ? { T_K: fit.source.T_range_K } : null, ...(fit.quality_warning ? { quality_warning: fit.quality_warning } : {}) });
      continue;
    }
    const choice = choosePair("NRTL", ids[i], ids[j], sel, userData?.pairs ?? []);
    if (choice) {
      const p = choice.chosen.params;
      const [aij, aji, bij, bji] = choice.flipped ? [p.a_ji, p.a_ij, p.b_ji, p.b_ij] : [p.a_ij, p.a_ji, p.b_ij, p.b_ji];
      a[i][j] = aij; a[j][i] = aji; b[i][j] = bij; b[j][i] = bji; alpha[i][j] = alpha[j][i] = p.alpha ?? 0.3;
      [c[i][j], c[j][i]] = lnTerms(p, choice.flipped);
      pairs.push({ ...describePair(choice, names), gE: "NRTL", note: `${names.join(" + ")}: an NRTL set of the databank (fitted at low pressure), used inside the MHV1 rule` });
      continue;
    }
    const gasPolar = [[i, j], [j, i]].some(([g, l]) => RULE_GASES.has(ids[g]) && isPolar(ids[l], comps[l].formula));
    if (gasPolar) {
      throw fail("NOT_AVAILABLE", `${model} + gE (MHV1): ${names.join(" + ")}, a light gas with a polar liquid, has no NRTL parameters fitted inside the rule (src/data/mhv1.json) and none in the databank, so its solubility would rest on no data (proposal 0018). Pairs fitted so far: ${mhv1Data.pairs.filter(p => p.model === model).map(p => `${p.i} + ${p.j}`).join(", ") || "none"}. Give the pair's NRTL parameters in mixing.nrtl, or use ${model} with its k_ij.`);
    }
    alpha[i][j] = alpha[j][i] = 0.3;
    missing.push(names);
    pairs.push({ pair: names, gE: "NRTL", tier: "none", source: "no NRTL parameters for MHV1 or in the databank; g^E = 0 for this pair (ideal solution in the rule)" });
  }
  return { params: { a, b, c, alpha }, pairs, missing };
}

/**
 * Would "PR + gE (MHV1)" and "SRK + gE (MHV1)" run for these components? For the method advisor (mhv1Advice), so that
 * it never recommends a rule the engine refuses: per model { ok: true, pairs } (each pair's NRTL set, as gEMatrices
 * gives it) or { ok: false, reason } (the engine's refusal: no critical constants, or a light gas with a polar liquid
 * without a set).
 */
export function mhv1Availability(ids, comps, sel = selection({}), userData = null) {
  const out = {};
  for (const m of EOS_MODELS) {
    try {
      requireCritical(comps, `the ${m === "SRK" ? "SRK" : "Peng-Robinson"} equation of state`);
      out[m] = { ok: true, pairs: gEMatrices(ids, comps, m, "MHV1", sel, userData).pairs };
    } catch (e) {
      if (e?.code !== "NOT_AVAILABLE") throw e;
      out[m] = { ok: false, reason: e.message };
    }
  }
  return out;
}

/**
 * @param {string[]} ids        component ids (already resolved)
 * @param {object} cfg
 * @param {"PR"|"SRK"} cfg.model
 * @param {number[][]} [cfg.kij] user k_ij matrix (n x n, symmetric); overrides the databank
 * @param {object} [cfg.sets]    k_ij set per pair, and [cfg.prefer] tiers in order (see library.js)
 * @param {object} [cfg.userData]  the user's own data, checked (user-data.js)
 * @param {object} [sel]  cfg.sets and cfg.prefer as checked by library.selection()
 */
export function createEosSystem(ids, cfg, sel = selection(cfg)) {
  const model = String(cfg.model).toUpperCase();
  const comps = ids.map(id => componentRecord(id, cfg.userData));
  requireCritical(comps, `the ${model === "SRK" ? "SRK" : "Peng-Robinson"} equation of state`);
  const n = ids.length;
  const mhv1 = cfg.mixing != null ? gEMatrices(ids, comps, model, cfg.mixing, sel, cfg.userData) : null;
  const { K, KB, KR, pairs, missing } = mhv1 ? { K: null, KB: null, KR: null, pairs: mhv1.pairs, missing: mhv1.missing } : kijMatrix(ids, model, cfg.kij, sel, cfg.userData);
  const eos = cubicEos(model, comps.map(c => ({ name: c.name, Tc_K: c.Tc_K, Pc_Pa: c.Pc_Pa, omega: c.omega })), K, KB,
    mhv1 ? { mixing: ctx => mhv1Mix(ctx, nrtl(mhv1.params)) } : { kijRange: KR });
  const MW = comps.map(c => c.MW);
  const gasPolar = gasPolarPairs(ids, comps.map(c => c.name), comps.map(c => c.formula));
  let avail = null;
  const availability = () => (avail ??= mhv1Availability(ids, comps, sel, cfg.userData));

  const gammaPhiOnly = what => () => {
    throw fail("NOT_AVAILABLE", `${what} belongs to activity-coefficient (gamma-phi) systems; this is a ${model} equation-of-state system. Use bubbleT, bubbleP, dewT, dewP, flash, the diagrams (txy, pxy, ternaryGrid, residueCurve, azeotropes), Z, lnPhi or density.`);
  };

  // Accept (x, T, P, phase) as well as (T, P, x, phase).
  const args = (a, b, c, d) => Array.isArray(a) ? { x: a, T: b, P: c, phase: d } : { T: a, P: b, x: c, phase: d };

  /** Full state of one phase (see cubic.js state()). Arguments (T, P, x, phase) or (x, T, P, phase). */
  function state(a, b, c, d) {
    const q = args(a, b, c, d);
    return eos.state(q.T, q.P, q.x, q.phase ?? "vapour");
  }

  const info = {
    components: comps.map((c, i) => ({ id: ids[i], name: c.name, formula: c.formula, Tc_K: c.Tc_K, Pc_kPa: c.Pc_Pa / 1000, omega: c.omega })),
    model, equation: eos.name, ...(mhv1 ? { mixing: "MHV1", method: `${model} + gE (MHV1)` } : {}), pairs, missingPairs: missing,
    vapour: eos.name, liquid: eos.name,
    // is this the recommended method for these components? (method-advice.js, docs/METHOD_SELECTION.md)
    advice: methodAdvice({ ids, names: comps.map(c => c.name), formulas: comps.map(c => c.formula), model, eos: true, mixing: mhv1 ? "MHV1" : null }),
    // the user's own data this system uses (proposal 0012)
    userData: userDataUsed(ids, cfg.userData ?? null, pairs),
    notes: [
      "No volume translation: liquid densities from a cubic equation of state are typically 5-20 % off.",
      "Root choice: smallest Z for the liquid, largest for the vapour; with one real root the same root is used for both and labelled liquid-like or vapour-like.",
    ],
  };

  /**
   * Warnings that apply to a calculation at T (K) and P (kPa): pairs with k_ij = 0 (no data),
   * temperatures more than RANGE_MARGIN_K outside the data range of a stored k_ij, pressures
   * outside a set's pressure range, and notes on the choice of sets.
   */
  function warnings(T, P) {
    const w = [];
    for (const p of pairs) {
      if (p.tier === "none") w.push(mhv1 ? `No NRTL parameters for ${p.pair.join(" + ")} in ${model} + gE (MHV1): g^E = 0 for this pair; results for it are a prediction without binary data.`
        : `No ${model} k_ij for ${p.pair.join(" + ")}: k_ij = 0 used; results for this pair are a prediction without binary data.`);
      else if (mhv1 && p.set === "mhv1-fitted") {
        // the fit-quality warning of a set fitted inside the rule, naming its pair (the plain-PR advice mentions it too)
        if (p.quality_warning) w.push(`Fit quality of the MHV1 set for ${p.pair.join(" + ")}: ${p.quality_warning}`);
        w.push(...pairWarnings([p], T, P, q => `k_ij of ${q.pair.join(" + ")} (${kijText(q)}) comes`));
      } else w.push(...pairWarnings([p], T, P, q => `k_ij of ${q.pair.join(" + ")} (${kijText(q)}) comes`));
      // a k_ij = a + b / T without a data range is not held: it applies unbounded (decision 2026-12-12-01, answer 3)
      if (!mhv1 && p.kij_b_K && !(p.valid?.T_K ?? p.T_range_K)) w.push(`k_ij of ${p.pair.join(" + ")} (${kijText(p)}) has no data range: a + b / T is used as it is at every temperature, not held at the ends of its data. Give its range (valid.T_K) to have it held outside it.`);
    }
    // above about 10 bar, a light gas with a polar liquid: the gE rule, where the engine would run it (method-advice.js)
    w.push(...mhv1Advice({ model, eos: true, mixing: mhv1 ? "MHV1" : null, gasPolar, avail: availability }, P));
    if (Number.isFinite(T)) w.push(...extrapolations(T).filter(e => e.kind !== "pairSet").map(e => e.message));
    return [...w, ...info.advice];
  }

  /**
   * The ideal-gas heat-capacity records used outside their range at T (the maintainer, 2026-11-13;
   * src/util/ranges.js): the only temperature records an equation of state uses, through the ideal-gas enthalpy.
   */
  const igMemo = new Map();
  let igRecs = null;
  function extrapolations(T) {
    const key = Math.round(T * 100) / 100;
    if (igMemo.has(key)) return igMemo.get(key);
    igRecs ??= ids.map(id => { try { const p = pure(id, { userData: cfg.userData }); return p.has("idealGasHeatCapacity") ? p.record("idealGasHeatCapacity") : null; } catch { return null; } });
    const { extrapolations: notes } = withRangePolicy({ strictRanges: false }, () => collectExtrapolations(() => igRecs.forEach((rec, i) => {
      if (!rec || rec.derived) return;
      if (rec.equation === "IAPWS") {
        if (T < rec.Tmin_K || T > rec.Tmax_K) noteExtrapolation({ component: comps[i].name, property: "Ideal-gas heat capacity (IAPWS-IF97)", lo: rec.Tmin_K, hi: rec.Tmax_K, value: T, kind: "idealGasHeatCapacity", how: "the IAPWS-IF97 ideal-gas equation is evaluated beyond its range (it stays finite there)" });
        return;
      }
      try { evaluate(rec, T, { component: comps[i].name, property: "Ideal-gas heat capacity", kind: "idealGasHeatCapacity" }); } catch { /* refused where it is used */ }
    })));
    // the k_ij (or MHV1 NRTL) sets used outside the temperatures of their data, once per pair, with no margin (decision
    // 2026-11-13-03, question 3)
    for (const p of pairs) {
      const r = p.valid?.T_K ?? p.T_range_K;
      if (!r || !(T < r[0] - 1e-9 || T > r[1] + 1e-9)) continue;
      const side = T < r[0] ? "below" : "above", distance = side === "below" ? r[0] - T : T - r[1];
      const n = { component: p.pair.join(" + "), property: `${mhv1 ? `${model} + gE (MHV1) NRTL` : `${model} k_ij`} set${p.default === false ? ` "${p.set}"` : ""}`, kind: "pairSet",
        range: r.slice(), at: T, side, distance,
        // a k_ij = a + b / T is held outside its data, joined smoothly over 10 K (cubic.js; decision 2026-12-12-01)
        how: !mhv1 && p.kij_b_K ? `its k_ij = ${kijText(p)} is held, joined smoothly over ${KIJ_BRIDGE_K} K beyond ${side === "below" ? r[0] : r[1]} K, the nearer end of its data (${r[0]}-${r[1]} K)`
          : `the set's temperature dependence is used as it is (fitted to data at ${r[0]}-${r[1]} K)` };
      notes.push({ ...n, message: extrapolationMessage({ ...n, lo: r[0], hi: r[1], value: T }) });
    }
    if (igMemo.size > 256) igMemo.clear();
    igMemo.set(key, notes);
    return notes;
  }

  return {
    ids, names: comps.map(c => c.name), n, model, kind: "eos", eos, kij: K, info,
    state, warnings, extrapolations, MW, userData: cfg.userData ?? null,
    ...eosPhaseMethods({ ids, comps, n, model, eos, warnings, userData: cfg.userData }),
    /** Compressibility factor Z. Arguments (T, P, x, phase) or (x, T, P, phase); phase defaults to "vapour". */
    Z: (a, b, c, d) => state(a, b, c, d).Z,
    /** ln phi_i. Arguments (T, P, x, phase) or (x, T, P, phase). */
    lnPhi: (a, b, c, d) => state(a, b, c, d).lnPhi,
    /** Mass density, kg/m3. Arguments (x, T, P, phase) or (T, P, x, phase). */
    density(a, b, c, d) {
      const q = args(a, b, c, d);
      const s = eos.state(q.T, q.P, q.x, q.phase ?? "vapour");
      const sum = q.x.reduce((u, v) => u + v, 0);
      const mw = q.x.reduce((u, v, i) => u + v / sum * MW[i], 0) / 1000;
      return mw / s.v_m3_mol;
    },
    /** Residual enthalpy H - H_ideal-gas at the same T and P, J/mol. */
    hResidual: (a, b, c, d) => state(a, b, c, d).hR_J_mol,
    gammas: gammaPhiOnly("gammas"),
    psat: gammaPhiOnly("psat (Raoult vapour pressures)"),
    equilibrium: gammaPhiOnly("equilibrium(x, T)"),
  };
}
