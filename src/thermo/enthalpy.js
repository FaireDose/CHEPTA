/**
 * Mixture enthalpy and the state of one phase (proposal 0001, step 3): system.phase(),
 * system.enthalpy() and, for activity models, system.excessEnthalpy().
 *
 * Reference state for every component: the ideal gas at 298.15 K, h = 0 (as pure() uses).
 *
 * Activity-coefficient systems (NRTL, UNIQUAC, ideal liquid):
 *   vapour  h_V = sum y_i h_IG,i(T) + h_R(T, P, y)
 *           with h_R = 0 for the ideal-gas vapour, or the residual enthalpy of the PR / SRK
 *           vapour (eos/cubic.js) when the system has vapour "PR" or "SRK";
 *   liquid  h_L = sum x_i h_L,i(T) + h^E(T, x), with the pure-liquid enthalpy on the liquid
 *           heat-capacity basis (the maintainer's decision in pull request #34, amending
 *           proposal 0001 section 4):
 *               h_L,i(T) = h_R,i^sat(T0) - dHvap_i(T0) + integral from T0 to T of cp_L,i dT
 *           with T0 = 298.15 K, h_R,i^sat the residual enthalpy of saturated pure vapour i from
 *           the chosen vapour model (0 for the ideal gas), and dHvap_i and cp_L,i from pure().
 *           At 25 °C a pure component boils with exactly its heat of vaporization; the liquid's
 *           sensible heat follows the measured heat capacity (CoolProp reference equations or
 *           NIST data behind the records). The price: at higher temperatures h_V - h_L follows
 *           Kirchhoff's law with the chosen vapour, not the dHvap record: at the normal boiling
 *           point 0.5 % (water) to 1.7 % (methanol) above the record with an ideal-gas vapour.
 *           The basis that was replaced, h_IG + h_R^sat - dHvap at every T, kept the latent heat
 *           exact but made the liquid's sensible heat too high (heating from 300 K to 400 K
 *           against CoolProp: methanol +29 %, ethanol +13 %, water +5 % with an ideal-gas
 *           vapour), so an adiabatic flash of a hot liquid gave too much vapour.
 *           Above the end of a cp_L record that old form continues, joined continuously, with a
 *           warning (records end near 0.9 Tc; for chloroform at 366 K, ethyl acetate at 392 K).
 *           The excess enthalpy comes from the activity model (Gibbs-Helmholtz)
 *               h^E = -R T^2 sum_i x_i (d ln gamma_i / dT)_x,
 *           the derivative by central differences (+- 0.01 K). The pressure effect on the
 *           liquid is neglected: about v_L (P - P_sat), 18 J/mol for water 10 bar above its
 *           vapour pressure (test/enthalpy.test.js).
 *           A nonvolatile component (proposal 0009, step 5) has no vapour and no heat of vaporization: its
 *           liquid enthalpy is the integral of cp_L from T0, so its reference state is the liquid at 298.15 K
 *           (h = 0). That is enough for energy balances without reactions, since it never changes phase; with
 *           reactions (proposal 0010) the formation enthalpies will join the references. In the vapour its mole
 *           fraction is below 1e-20 (system.js, NV_PSAT_KPA) and it adds nothing.
 * Equation-of-state systems (PR, SRK): h = sum z_i h_IG,i(T) + h_R(T, P, z) for either phase.
 *
 * Entropy and Gibbs energy (proposal 0013, step 6), with phase(..., { entropy: true }) and system.entropy():
 * reference state for every component the ideal gas at 298.15 K and 101.325 kPa, s = 0 (a nonvolatile component:
 * its liquid at 298.15 K, as for its enthalpy). Every phase takes its entropy from its Gibbs energy,
 *     s = (h - g) / T,   g = sum z_i mu_i,   mu_i = g_IG,i(T, P0) + R T ln(f_i / P0),
 * with g_IG,i = h_IG,i - T s_IG,i and the fugacities f_i that the phase equilibrium uses (below). So the entropy is
 * consistent with the flash: where two phases are in equilibrium (equal f_i), s_V - s_L = (h_V - h_L) / T exactly,
 * which is what an isentropic compression or expansion through the two-phase region needs. The ideal-gas entropy at P0
 * is s_IG,i(T) = integral of cp_IG/t dt = h_IG,i(T)/T + integral from T0 to T of h_IG,i/t^2 dt (by parts), so it works
 * with every ideal-gas enthalpy CHEPTA has (records, IAPWS-IF97, the one derived from the liquid). For an equation of
 * state the result is the familiar s = sum z_i s_IG,i - R sum z_i ln(z_i P/P0) + s_R; for an activity model's liquid it
 * holds the excess entropy (h^E - g^E)/T. A nonvolatile component's mu_i is its pure liquid's h - T s, with
 * s = integral of cp_L/t from 298.15 K, plus R T ln(x_i gamma_i). The price of the gamma-phi liquid: its entropy
 * follows the vapour-pressure record through f_i, and its enthalpy the heat-capacity record, so its dS/dT is cp_L/T
 * only as far as the two records agree (Clausius-Clapeyron with the heat of vaporization); test/entropy.test.js
 * measures it against IAPWS-IF97 for water.
 *
 * Fugacities (kPa), for the flash: liquid f_i = x_i gamma_i P_i^sat phi_i^sat exp[v_i^L (P - P_i^sat)/RT]
 * (gamma-phi-vapour.js; phi^sat = 1 and no Poynting term for the ideal gas), vapour
 * f_i = y_i phi_i P; equations of state f_i = z_i phi_i P.
 *
 * A dimerizing acid (acetic acid; vapour.js, the chemical theory of the phase equilibrium): the vapour is an ideal gas
 * of monomers and dimers, so its enthalpy adds xi_i ΔH_dim for the xi_i dimers per mole of the apparent composition
 * (ΔH_dim from the temperature dependence of the dimerization constant), and the acid's fugacity is its monomer's
 * partial pressure; in the liquid the saturated vapour's term h_R,sat is that of the dimers in the pure acid's
 * saturated vapour, and f_i = x_i gamma_i p_monomer,sat. This holds whether or not the chemical theory is switched
 * on for the phase equilibrium (association: false), since the heat of vaporization is to the dimerized vapour.
 *
 * Open references: the Gibbs-Helmholtz relation for the excess enthalpy and the gamma-phi
 * liquid enthalpy as documented for the `thermo` library (MIT): thermo.activity.GibbsExcess.HE
 * and thermo.phases.GibbsExcessLiquid (https://thermo.readthedocs.io); residual enthalpies of
 * the cubic equations as cited in eos/cubic.js.
 */
import { pure } from "./pure.js";
import { fail, failRange } from "../util/errors.js";
import { strictRanges, quietly } from "../util/ranges.js";
import { dimerK, monomerPressure, dimerEnthalpy, dimerSplit, pureDimerEnthalpy } from "./vapour.js";
import { checkComposition, checkPressure, checkTemperature } from "../util/inputs.js";
import { supercriticalLiquidNote } from "./supercritical.js";

const R = 8.314462618;      // J/(mol K)
const DT = 0.01;            // K, step of the temperature derivative of ln gamma
const T0 = 298.15;          // K, anchor of the liquid enthalpy (and the reference state)
const P0 = 101.325;         // kPa, the pressure of the entropy reference state
// K: a temperature this close outside a liquid heat-capacity record takes the record's end value, so that a search for
// the temperature of a given enthalpy can reach a state at the end of the record (a feed at 298.15 K where the record
// starts at 298.15 K); at most cp x 1 mK, about 0.3 J/mol, far below the uncertainty of any record
const EDGE_K = 1e-3;
/**
 * In the strict range mode only (src/util/ranges.js): how far below the lower end of a liquid heat-capacity record the
 * heat capacity is extrapolated (K), with a warning; farther: refused (the maintainer, 2026-11-12). Without the strict
 * mode there is no such limit (the maintainer, 2026-11-13): the record is continued linearly from its end
 * (correlations.js), and refused only where the heat capacity it gives is not positive.
 */
const EXTRAP_K = 10;
// 8-point Gauss-Legendre nodes and weights on [-1, 1] (Abramowitz & Stegun, table 25.4)
const GL8_X = [-0.9602898564975363, -0.7966664774136267, -0.5255324099163290, -0.1834346424956498,
  0.1834346424956498, 0.5255324099163290, 0.7966664774136267, 0.9602898564975363];
const GL8_W = [0.1012285362903763, 0.2223810344533745, 0.3137066458778873, 0.3626837833783620,
  0.3626837833783620, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];

/** One 8-point Gauss-Legendre piece of the integral of f from a to b. */
function gl8(f, a, b) {
  const mid = (a + b) / 2, r = (b - a) / 2;
  let s = 0;
  for (let q = 0; q < 8; q++) s += GL8_W[q] * r * f(mid + r * GL8_X[q]);
  return s;
}

/**
 * Ideal-gas entropy at P0 relative to the ideal gas at T0 and P0, J/(mol K), from the ideal-gas enthalpy h(T)
 * (h(T0) = 0): s(T) = h(T)/T - h(T0)/T0 + integral from T0 to T of h(t)/t^2 dt. The integral is kept on a 50 K grid
 * from T0, so a new temperature costs one 8-point piece.
 */
export function idealGasEntropy(h) {
  const W = 50, grid = new Map([[0, 0]]), memo = new Map();
  const f = t => h(t) / (t * t);
  let h0 = null;   // h(T0)/T0, on first use: a component without an ideal-gas record fails only when its entropy is asked
  const cum = k => {
    if (grid.has(k)) return grid.get(k);
    const v = k > 0 ? cum(k - 1) + gl8(f, T0 + (k - 1) * W, T0 + k * W) : cum(k + 1) - gl8(f, T0 + k * W, T0 + (k + 1) * W);
    grid.set(k, v);
    return v;
  };
  return T => {
    if (memo.has(T)) return memo.get(T);
    const k = Math.trunc((T - T0) / W), base = T0 + k * W;
    if (h0 === null) h0 = h(T0) / T0;
    const v = h(T) / T - h0 + cum(k) + (T >= base ? gl8(f, base, T) : -gl8(f, T, base));
    if (memo.size > 256) memo.clear();
    memo.set(T, v);
    return v;
  };
}

/** g = sum z_i mu_i and s = (h - g)/T of a phase, from mu(i) for the components present. */
function addEntropy(out, z, mu) {
  let g = 0;
  for (let i = 0; i < z.length; i++) if (z[i] > 0) g += z[i] * mu(i);
  out.g_J_mol = g;
  out.s_J_molK = (out.h_J_mol - g) / out.T;
}

function checkPhase(phase) {
  const p = String(phase).toLowerCase();
  if (p === "liquid" || p === "vapour" || p === "vapor") return p === "vapor" ? "vapour" : p;
  throw fail("BAD_INPUT", `Phase must be "liquid" or "vapour" (got ${JSON.stringify(phase)}).`);
}

/** Call fn(); if it throws a CHEPTA error, add the component and the quantity to the message. */
function named(name, what, fn) {
  try { return fn(); } catch (e) {
    if (!e || !e.code) throw e;
    const make = e instanceof RangeError ? failRange : fail;
    throw make(e.code, `${name}, ${what}: ${e.message}`, e.details);
  }
}

/**
 * Methods for an activity-coefficient system.
 * @param {object} ctx  { ids, comps, n, model, gammas, psat, cubicVapour, warnings }
 */
export function activityPhaseMethods(ctx) {
  const { ids, comps, n, gammas, psat, cubicVapour, warnings } = ctx;
  // dimerizing acids (src/thermo/vapour.js): their association record, for the vapour's enthalpy and fugacity
  const dimers = comps.map(c => (c.association?.type === "dimer" ? c.association : null));
  const nonvolatile = ctx.nonvolatile ?? ids.map(() => false);
  // Henry components (proposal 0017): H_i(T) in kPa, or null
  const henryH = ctx.henry ?? ids.map(() => null);
  const pures = ids.map(id => pure(id, { userData: ctx.userData }));
  const hIG = (i, T) => named(comps[i].name, "ideal-gas enthalpy", () => pures[i].hIdealGas(T));
  const dHvap = (i, T) => named(comps[i].name, "heat of vaporization", () => pures[i].property("heatOfVaporization", T));

  // ---- pure-liquid enthalpy on the liquid-heat-capacity basis (maintainer's decision, #34):
  //   h_L,i(T) = h_R,i^sat(T0) - dHvap_i(T0) + integral from T0 to T of cp_L,i dT,  T0 = 298.15 K
  // (h_IG,i(T0) = 0 by the reference state); for a liquid whose records start above T0, the same from their start Ta,
  // h_L,i(T) = h_IG,i(Ta) + h_R,i^sat(Ta) - dHvap_i(Ta) + integral from Ta to T of cp_L,i dT. Above the end of the cp_L record, Tend, the old
  // basis continues, shifted to join: h_L,i(T) = h_L,i(Tend) + [g_i(T) - g_i(Tend)] with
  // g_i = h_IG,i + h_R,i^sat - dHvap_i (a warning says so).
  const cpRec = pures.map(p => p.record("liquidHeatCapacity"));
  const cpL = (i, T) => named(comps[i].name, "liquid heat capacity", () => pures[i].property("liquidHeatCapacity", T));
  let anchor = null; // h_L,i(Ta,i) for every component, computed once
  // the anchor temperature: T0, or, for a liquid whose records start above T0 (a solid at 298.15 K: adipic,
  // benzoic, stearic acid), the lowest temperature where its heat-capacity, heat-of-vaporization and vapour-pressure
  // records all apply; the liquid enthalpy then starts there, h_L(Ta) = h_IG(Ta) + h_R,sat(Ta) - dHvap(Ta)
  const covers = (rec, T) => !rec || (rec.Tmin_K <= T && T <= rec.Tmax_K);
  const anchorT = ids.map((_, i) => {
    if (nonvolatile[i] || !cpRec[i]) return T0;
    const recs = [cpRec[i], pures[i].record("heatOfVaporization"), pures[i].record("vapourPressure")];
    return recs.every(r => covers(r, T0)) ? T0 : Math.max(...recs.filter(Boolean).map(r => r.Tmin_K));
  });
  // the saturated vapour's enthalpy against the ideal gas: a cubic vapour's residual, or the dimers' of an acid
  const satResidual = (i, T) => (dimers[i] ? pureDimerEnthalpy(dimers[i], T, psat(T)[i]) : cubicVapour ? cubicVapour.pureTerms(T, psat(T)).hRsat[i] : 0);
  function anchors() {
    if (!anchor) {
      anchor = ids.map((_, i) => {
        const rec = cpRec[i];
        if (henryH[i]) return 0;   // not used: a Henry component's liquid enthalpy is its own (hLiquidPure)
        if (!rec) throw fail("MISSING_DATA", `${comps[i].name}: no liquid heat capacity in the databank, so its liquid enthalpy cannot be calculated.`);
        if (nonvolatile[i]) return 0;   // reference: the liquid at T0
        const Ta = anchorT[i];
        return (Ta === T0 ? 0 : hIG(i, Ta)) + satResidual(i, Ta) - dHvap(i, Ta);
      });
    }
    return anchor;
  }
  // within EDGE_K outside the record: its end; farther out the record refuses as usual
  const atEdge = (rec, t) => (t < rec.Tmin_K && t >= rec.Tmin_K - EDGE_K ? rec.Tmin_K : t > rec.Tmax_K && t <= rec.Tmax_K + EDGE_K ? rec.Tmax_K : t);
  // below the record's lower end, at most EXTRAP_K: the straight line through the record's value and slope at its end
  // (as the open thermo library's default for a heat capacity); never above the end, never farther down
  const cpSlope = [];
  const cpExt = (i, t) => {
    const r = cpRec[i];
    // lenient (the default): the record continued at its ends by correlations.js (linear, value and slope); the note
    // is given at the answer's temperature (system.js, extrapolations)
    if (!strictRanges()) return quietly(() => cpL(i, atEdge(r, t)));
    if (!(t < r.Tmin_K - EDGE_K) || t < r.Tmin_K - EXTRAP_K - EDGE_K) return cpL(i, atEdge(r, t));
    if (cpSlope[i] === undefined) cpSlope[i] = (cpL(i, r.Tmin_K + 0.5) - cpL(i, r.Tmin_K)) / 0.5;
    return cpL(i, r.Tmin_K) + cpSlope[i] * (t - r.Tmin_K);
  };
  const cpCache = ids.map(() => new Map());
  /** integral of cp_L,i from its anchor temperature (T0, or Ta) to T (J/mol), composite 8-point Gauss-Legendre on <= 25 K pieces. */
  function cpIntegral(i, T) {
    const c = cpCache[i];
    if (c.has(T)) return c.get(T);
    const Ta = anchorT[i];
    const m = Math.max(1, Math.ceil(Math.abs(T - Ta) / 25)), w = (T - Ta) / m;
    let s = 0;
    for (let k = 0; k < m; k++) {
      const a = Ta + k * w, mid = a + w / 2, r = w / 2;
      for (let q = 0; q < 8; q++) s += GL8_W[q] * r * cpExt(i, mid + r * GL8_X[q]);
    }
    if (c.size > 64) c.clear();
    c.set(T, s);
    return s;
  }
  /** integral of cp_L,i / T from T0 to T (J/(mol K)), the pure-liquid entropy of a nonvolatile component. */
  function cpOverTIntegral(i, T) {
    const m = Math.max(1, Math.ceil(Math.abs(T - T0) / 25)), w = (T - T0) / m;
    let s = 0;
    for (let k = 0; k < m; k++) s += gl8(t => cpExt(i, t) / t, T0 + k * w, T0 + (k + 1) * w);
    return s;
  }
  const sIGs = ids.map((_, i) => idealGasEntropy(T => hIG(i, T)));
  const named0 = (i, fn) => named(comps[i].name, "ideal-gas entropy", fn);
  /** g_IG,i(T, P0) = h_IG,i - T s_IG,i (J/mol). */
  const gIG = (i, T) => hIG(i, T) - T * named0(i, () => sIGs[i](T));
  // a component at or above its critical temperature in the liquid (proposal 0033, src/thermo/supercritical.js): the
  // hypothetical liquid, whose heat of vaporization is 0 there (the DIPPR 106 record reaches 0 at T_c, so the enthalpy
  // is continuous) and whose hypothetical saturated vapour is the ideal gas; the envelope is checked in phase()
  const superCrit = (i, T) => !henryH[i] && !nonvolatile[i] && Number.isFinite(comps[i].Tc_K) && T >= comps[i].Tc_K;
  const oldBasis = (i, T) => (superCrit(i, T) && !cubicVapour ? hIG(i, T) : hIG(i, T) + satResidual(i, T) - dHvap(i, T));
  // the temperature asked, unless it is so close to the range's end that it would print as the end itself
  const atT = (T, end, side) => (Math.abs(T - end) < 0.05 ? side : `at ${T.toFixed(1)} K`);
  // a record that could not be extended below its range names what was searched there (below_range_searched)
  const belowRangeNote = r => (r.below_range_searched?.length
    ? ` Open measured values below it were searched for and not found (${r.below_range_searched.join("; ")}). A liquid down to ${r.Tmin_K - EXTRAP_K} K works in the strict mode, and any temperature without it, with a warning (a stated extrapolation).`
    : "");
  /** Liquid enthalpy of pure i at T (J/mol), and a warning text when the cp_L record has ended. */
  function hLiquidPure(i, T) {
    // a Henry component: its partial molar enthalpy at infinite dilution, h_IG,i - R T^2 d ln H_i / dT. Derived here:
    // with f_i = H_i x_i, ln f_i / P0 is (mu_i - g_IG,i) / RT, and d(mu/T)/dT = -h/T^2 gives h_i = h_IG,i - R T^2
    // d ln H_i / dT at constant pressure (the van 't Hoff relation; proposal 0017)
    if (henryH[i]) {
      const d = 0.01, lnH = t => Math.log(henryH[i](t));
      return { h: hIG(i, T) - R * T * T * (lnH(T + d) - lnH(T - d)) / (2 * d), note: null };
    }
    const h0 = anchors()[i];
    const Tend = cpRec[i].Tmax_K;
    // the strict range mode refuses as before 2026-11-13: more than EXTRAP_K below the record, or above it for a
    // nonvolatile component; otherwise the record is continued (cpExt) and the note comes from system.js
    // (extrapolations), at the answer's temperature
    const strict = strictRanges();
    if (strict && T < cpRec[i].Tmin_K - EXTRAP_K - EDGE_K) {
      throw failRange("OUT_OF_RANGE", `${comps[i].name}: its liquid heat-capacity record starts at ${cpRec[i].Tmin_K} K, so its liquid enthalpy ${atT(T, cpRec[i].Tmin_K, "below it")} cannot be calculated: the heat capacity is extrapolated below the record by ${EXTRAP_K} K at most (strict range mode).${belowRangeNote(cpRec[i])}`);
    }
    if (T <= Tend || (nonvolatile[i] && T <= Tend + EDGE_K)) return { h: h0 + cpIntegral(i, T), note: null };
    if (nonvolatile[i]) {
      if (strict) throw failRange("OUT_OF_RANGE", `${comps[i].name}: its liquid heat-capacity record ends at ${Tend} K, so its liquid enthalpy ${atT(T, Tend, "above it")} cannot be calculated (a nonvolatile component has no vapour route to continue it; strict range mode).`);
      return { h: h0 + cpIntegral(i, T), note: null };
    }
    return { h: h0 + cpIntegral(i, Tend) + oldBasis(i, T) - oldBasis(i, Tend), note: null };
  }

  /** h^E (J/mol) of liquid x at T, without input checks. */
  function hE(x, T) {
    const a = gammas(x, T + DT), b = gammas(x, T - DT);
    let s = 0;
    for (let i = 0; i < n; i++) if (x[i] > 0) s += x[i] * (Math.log(a[i]) - Math.log(b[i])) / (2 * DT);
    return -R * T * T * s;
  }


  /**
   * One phase at T (K), P (kPa) and composition z.
   * @returns {{phase:string, T:number, P:number, composition:number[], h_J_mol:number,
   *   lnFugacity:number[], gamma?:number[], hE_J_mol?:number, phi?:number[], Z?:number, warnings:string[]}}
   */
  function phase(ph, T, P, z, opts = {}) {
    ph = checkPhase(ph);
    T = checkTemperature(T); P = checkPressure(P);
    z = checkComposition(z, n, ph === "liquid" ? "Liquid composition" : "Vapour composition");
    const out = { phase: ph, T, P, composition: z };
    const notes = [];
    if (ph === "vapour") {
      let h = 0;
      for (let i = 0; i < n; i++) {
        if (!(z[i] > 0)) continue;
        if (nonvolatile[i]) {
          // its share of the flash vapour is below 1e-20 (NV_PSAT_KPA) and adds nothing; a vapour given with more of
          // it is not a state the model describes
          if (z[i] > 1e-12) throw fail("BAD_INPUT", `${comps[i].name} is nonvolatile: it is not in the vapour (mole fraction ${z[i].toPrecision(3)} given).`);
          continue;
        }
        h += z[i] * hIG(i, T);
      }
      let lnPhi = new Array(n).fill(0), Z = 1;
      if (cubicVapour) {
        const st = cubicVapour.vapourState(T, P, z);
        h += st.hR_J_mol; lnPhi = st.lnPhi; Z = st.Z;
      }
      if (dimers.some(Boolean)) {
        // a dimerizing acid (chemical theory): xi_i dimers per mole of the apparent composition, each with the
        // dimerization enthalpy; the acid's fugacity is its monomer's partial pressure, the others' their true one
        const { xi, N } = dimerSplit(z, dimers.map(a => a && dimerK(a, T)), P);
        for (let i = 0; i < n; i++) {
          if (!dimers[i] || !(z[i] > 0)) continue;
          h += xi[i] * dimerEnthalpy(dimers[i]);
          lnPhi[i] = Math.log((z[i] - 2 * xi[i]) / (z[i] * N));
        }
        for (let i = 0; i < n; i++) if (!dimers[i]) lnPhi[i] = -Math.log(N);
        Z = N;
      }
      Object.assign(out, { h_J_mol: h, phi: lnPhi.map(Math.exp), Z, lnFugacity: z.map((y, i) => Math.log(y * P) + lnPhi[i]) });
      if (opts.entropy) addEntropy(out, z.map((y, i) => (nonvolatile[i] ? 0 : y)), i => gIG(i, T) + R * T * (out.lnFugacity[i] - Math.log(P0)));
    } else {
      const ps = psat(T), g = gammas(z, T);
      const t = cubicVapour ? cubicVapour.pureTerms(T, ps) : null;
      // a dilute component above its critical temperature (proposal 0033): within the envelope a warning, outside it a
      // refusal (a cubic vapour refuses below, as before)
      const sc = cubicVapour ? [] : z.map((_, i) => i).filter(i => z[i] > 0 && superCrit(i, T));
      if (sc.length) {
        // gamma at infinite dilution: the solvent alone (the subcritical rest of the liquid, normalized)
        const rest = z.map((v, i) => (sc.includes(i) ? 0 : v)), sr = rest.reduce((a, b) => a + b, 0);
        const ginf = sr > 0 ? gammas(rest.map(v => v / sr), T) : g;
        notes.push(supercriticalLiquidNote({ comps, idx: sc, x: z, T, model: ctx.model, implied: i => ginf[i] * ps[i] }));
      }
      let h = 0;
      const lnf = new Array(n);
      for (let i = 0; i < n; i++) {
        let lnPhiSat = 0, poy = 0;
        if (t) {
          if (Number.isNaN(t.lnPhiSat[i]) && z[i] > 0) {
            throw failRange("OUT_OF_RANGE", `${comps[i].name} is above its critical temperature (${comps[i].Tc_K} K) at ${T.toFixed(2)} K: it has no saturated vapour, so its liquid enthalpy and fugacity cannot be calculated with an activity model and an equation-of-state vapour. With an ideal-gas vapour a dilute amount is taken as a hypothetical liquid (proposal 0033).`);
          }
          if (z[i] > 0) { lnPhiSat = t.lnPhiSat[i]; poy = t.vL[i] * (P - ps[i]) * 1000 / (R * T); }
        }
        if (z[i] > 0) {
          const hl = hLiquidPure(i, T);
          h += z[i] * hl.h;
          if (hl.note) notes.push(hl.note);
        }
        if (dimers[i]) lnPhiSat = Math.log(monomerPressure(ps[i], dimerK(dimers[i], T)) / ps[i]);
        lnf[i] = Math.log(z[i] * g[i] * ps[i]) + lnPhiSat + poy;
      }
      const e = hE(z, T);
      Object.assign(out, { h_J_mol: h + e, hE_J_mol: e, gamma: g, lnFugacity: lnf });
      if (opts.entropy) {
        addEntropy(out, z, i => (nonvolatile[i]
          ? hLiquidPure(i, T).h - T * cpOverTIntegral(i, T) + R * T * Math.log(z[i] * g[i])
          : gIG(i, T) + R * T * (lnf[i] - Math.log(P0))));
      }
    }
    out.warnings = [...(warnings ? warnings(T, P) : []), ...notes];
    return out;
  }

  return {
    phase,
    /** Molar enthalpy (J/mol) of one phase; reference: ideal gas at 298.15 K. */
    enthalpy: (ph, T, P, z) => phase(ph, T, P, z).h_J_mol,
    /** Molar entropy (J/(mol K)) of one phase; reference: ideal gas at 298.15 K and 101.325 kPa. */
    entropy: (ph, T, P, z) => phase(ph, T, P, z, { entropy: true }).s_J_molK,
    /** Excess enthalpy h^E (J/mol) of liquid x at T, from the activity model. */
    excessEnthalpy(x, T) {
      return hE(checkComposition(x, n, "Liquid composition"), checkTemperature(T));
    },
  };
}

/**
 * Methods for an equation-of-state system.
 * @param {object} ctx  { ids, comps, n, model, eos, warnings }
 */
export function eosPhaseMethods(ctx) {
  const { ids, comps, n, eos, warnings } = ctx;
  const pures = ids.map(id => pure(id, { userData: ctx.userData }));
  const hIG = (i, T) => named(comps[i].name, "ideal-gas enthalpy", () => pures[i].hIdealGas(T));
  const sIGs = ids.map((_, i) => idealGasEntropy(T => hIG(i, T)));
  function phase(ph, T, P, z, opts = {}) {
    ph = checkPhase(ph);
    T = checkTemperature(T); P = checkPressure(P);
    z = checkComposition(z, n, ph === "liquid" ? "Liquid composition" : "Vapour composition");
    const st = eos.state(T, P, z, ph);
    let h = st.hR_J_mol;
    for (let i = 0; i < n; i++) if (z[i] > 0) h += z[i] * hIG(i, T);
    const out = {
      phase: ph, T, P, composition: z, h_J_mol: h, Z: st.Z, rootType: st.rootType,
      phi: st.lnPhi.map(Math.exp), lnFugacity: z.map((v, i) => Math.log(v * P) + st.lnPhi[i]),
      warnings: warnings ? warnings(T, P) : [],
    };
    if (opts.entropy) {
      addEntropy(out, z, i => hIG(i, T) - T * named(comps[i].name, "ideal-gas entropy", () => sIGs[i](T)) + R * T * (out.lnFugacity[i] - Math.log(P0)));
    }
    return out;
  }
  return {
    phase,
    enthalpy: (ph, T, P, z) => phase(ph, T, P, z).h_J_mol,
    /** Molar entropy (J/(mol K)) of one phase; reference: ideal gas at 298.15 K and 101.325 kPa. */
    entropy: (ph, T, P, z) => phase(ph, T, P, z, { entropy: true }).s_J_molK,
  };
}
