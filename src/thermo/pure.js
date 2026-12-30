/**
 * Pure-component properties (proposal 0002).
 *
 * Data: each component in src/data/components.json may carry a `properties` object whose
 * entries are correlation records (see correlations.js) or "no open data" markers:
 *   "liquidViscosity": { "available": false, "searched": ["CoolProp", "NIST WebBook", ...] }
 * Vapour pressure stays in the component's top-level `vapourPressure` record (used by the
 * VLE models too).
 *
 * Engine units: K, kPa, mol, J, kg/m3, Pa s, W/(m K). Records store the units listed in
 * PROPERTIES[name].recordUnits; the loader refuses any other units.
 *
 * Enthalpy reference: ideal gas at 298.15 K, so
 *   h_vapour(T, P) = integral of cpIG from 298.15 K to T + h_R(T, P)
 *   h_liquid(T)    = integral of cpIG from 298.15 K to T + h_R(T, psat(T)) - dHvap(T)
 * with h_R the Peng-Robinson residual enthalpy of the vapour (eos/cubic.js), so that
 * h_vapour - h_liquid = dHvap at saturation. The pressure effect on the liquid is
 * neglected (valid well below the critical point). This is the usual path construction
 * of a departure function (ideal gas -> real saturated vapour -> saturated liquid).
 * A dimerizing acid (acetic acid) has, in place of h_R, the enthalpy of the dimers in its vapour (chemical theory,
 * vapour.js: an ideal gas of monomers and dimers; the dimerization enthalpy from the temperature dependence of K).
 * Limits: the residual enthalpy of polar vapours is approximate (see POLAR_NOTE).
 *
 * A component without an ideal-gas heat capacity record (no open data: GVL, the lactates, ...) has one derived from
 * its liquid (the maintainer, 2026-10-17, docs/decisions/2026-10-17-02-liquid-heat-capacity.md), by the same path
 * read the other way (Kirchhoff): the liquid heats along its heat capacity and evaporates with its heat of
 * vaporization, so
 *   h_IG(T) = integral of cp_L from 298.15 K to T + g(T) - g(298.15 K),  g = dHvap - h_R(T, psat(T)),
 *   cp_IG(T) = dh_IG/dT = cp_L(T) + dg/dT,
 * where the liquid heat capacity, the heat of vaporization (and the vapour pressure, with Peng-Robinson residuals)
 * all apply, from 298.15 K: the reference stays the ideal gas at 298.15 K. Outside that range it refuses.
 */
import componentData from "../data/components.json" with { type: "json" };
import { componentRecord, refuseElectrolyte, noVapourPressureMessage } from "./components.js";
import { checkUserData } from "./user-data.js";
import { evaluate } from "./correlations.js";
import { brent } from "../util/solve.js";
import { findComponent } from "./system.js";
import { steam, steamSat, STANDARD as IF97_NAME, VISCOSITY_STANDARD, CONDUCTIVITY_STANDARD } from "./iapws/steam.js";
import { saturationT as saturationIF97, psatMPa as psatMPaIF97, hIdealGas as hIdealGasIF97, cpIdealGas as cpIdealGasIF97, psat as psatIF97, tsat as tsatIF97,
  TC as TC_IF97 } from "./iapws/if97.js";
import { viscosity as viscosityIAPWS, thermalConductivityParts as conductivityIAPWS } from "./iapws/transport.js";
import { cubicEos, CUBICS } from "./eos/cubic.js";
import { dimerK, monomerPressure, pureDimerEnthalpy, dimerEnthalpy } from "./vapour.js";
import { fail, failRange } from "../util/errors.js";
import { strictRanges, noteExtrapolation, quietly, collectExtrapolations } from "../util/ranges.js";
import { hasCritical, criticalT, requireCritical } from "./critical.js";

// Accuracy of the Peng-Robinson residual enthalpy and cp of vapours, against CoolProp's
// reference equations of state (test/eos-reference.test.js, 12 states): light gases and
// hydrocarbons within 7-20 % in h_R (at most 270 J/mol), polar vapours 27-45 % too small
// in magnitude (methanol at 450 K, 1 MPa: -959 J/mol against -1450 J/mol; acetone at
// 400 K, 0.5 MPa: -861 against -1548), and their residual cp 3-4 times too small
// (classical alpha function, no association term).
const POLAR_RESIDUAL_NOTE = new Set(["water", "methanol", "ethanol", "acetone", "ethylene-glycol", "ethyl-acetate", "chloroform"]);
const POLAR_NOTE = "Polar vapour: the Peng-Robinson residual enthalpy is 27-45 % too small in magnitude and the residual cp 3-4 times too small (for example methanol at 450 K and 1 MPa: h_R = -959 J/mol against -1450 J/mol from CoolProp). The ideal-gas part dominates at low pressure.";

export const R = 8.314462618; // J/(mol K), CODATA 2018 exact value

/** Properties the engine knows, with display information for views. */
export const PROPERTIES = {
  liquidDensity:              { label: "Liquid density (saturated)", symbol: "ρL", units: "kg/m3", recordUnits: "kg/m3" },
  idealGasHeatCapacity:       { label: "Ideal-gas heat capacity", symbol: "cp°", units: "J/mol/K", recordUnits: "J/mol/K" },
  liquidHeatCapacity:         { label: "Liquid heat capacity", symbol: "cpL", units: "J/mol/K", recordUnits: "J/mol/K" },
  heatOfVaporization:         { label: "Heat of vaporization", symbol: "ΔHvap", units: "J/mol", recordUnits: "J/mol" },
  liquidViscosity:            { label: "Liquid viscosity", symbol: "μL", units: "Pa s", recordUnits: "Pa s" },
  vapourViscosity:            { label: "Vapour viscosity (low pressure)", symbol: "μV", units: "Pa s", recordUnits: "Pa s" },
  liquidThermalConductivity:  { label: "Liquid thermal conductivity", symbol: "kL", units: "W/m/K", recordUnits: "W/m/K" },
  vapourThermalConductivity:  { label: "Vapour thermal conductivity (low pressure)", symbol: "kV", units: "W/m/K", recordUnits: "W/m/K" },
  surfaceTension:             { label: "Surface tension", symbol: "σ", units: "N/m", recordUnits: "N/m" },
};
export const PROPERTY_NAMES = Object.keys(PROPERTIES);

const T_REF = 298.15;
/** Properties of the liquid (or of saturation), which have no value above the critical temperature. */
const LIQUID_PROPERTIES = new Set(["liquidDensity", "liquidHeatCapacity", "heatOfVaporization", "liquidViscosity", "liquidThermalConductivity", "surfaceTension"]);

// 16-point Gauss-Legendre nodes and weights on [-1, 1] (Abramowitz & Stegun, table 25.4).
const GL_X = [0.0950125098376374, 0.2816035507792589, 0.4580167776572274, 0.6178762444026438,
  0.7554044083550030, 0.8656312023878318, 0.9445750230732326, 0.9894009349916499];
const GL_W = [0.1894506104550685, 0.1826034150449236, 0.1691565193950025, 0.1495959888165767,
  0.1246289712555339, 0.0951585116824928, 0.0622535239386479, 0.0271524594117541];
function integrate(f, a, b) {
  if (a === b) return 0;
  const m = (a + b) / 2, r = (b - a) / 2;
  let s = 0;
  for (let i = 0; i < GL_X.length; i++) s += GL_W[i] * (f(m + r * GL_X[i]) + f(m - r * GL_X[i]));
  return s * r;
}

function vapourPressureRecord(c) {
  const vp = c.vapourPressure;
  if (!vp) return null;
  return {
    equation: vp.equation, units: "Pa",
    coefficients: { A: vp.A, B: vp.B, C: vp.C, D: vp.D, E: vp.E },
    Tmin_K: vp.Tmin_K, Tmax_K: vp.Tmax_K, tier: vp.tier ?? "fitted",
    source: vp.source,
  };
}

/**
 * A pure component with its properties.
 * @param {string} key  name, id, alias, formula or CAS number
 * @param {object} [opts]
 * @param {object} [opts.properties]  property records that replace or add to the databank's
 *        (same format as components.json; e.g. test records)
 * @param {object} [opts.userData]  the user's own data (proposal 0012, user-data.js): its records for this
 *        component, or the user's own component, put over the databank
 */

/**
 * The formation record of a component: the state it refers to ("ideal gas", or "liquid" / "solid" for a component
 * measured only so), the enthalpy and Gibbs energy of formation at 298.15 K (J/mol; Gf null where no open entropy
 * gives it), tier and source; or { available: false, searched }.
 */
function formationOf(c) {
  const f = c.formation;
  if (!f) return { available: false, searched: [] };
  if (f.available === false) return { available: false, searched: f.searched ?? [] };
  const gas = f.state === "ideal gas";
  return { state: f.state, T_K: f.T_K, Hf_J_mol: gas ? f.Hf_ig_J_mol : f.Hf_J_mol, Gf_J_mol: (gas ? f.Gf_ig_J_mol : f.Gf_J_mol) ?? null,
    tier: f.tier, source: f.source };
}

export function pure(key, opts = {}) {
  const ud = checkUserData(opts.userData);
  const id = findComponent(key, ud);
  refuseElectrolyte(id, "it has no properties as a pure liquid or vapour here");
  const c = componentRecord(id, ud);
  const data = { ...(c.properties || {}), ...(opts.properties || {}) };
  for (const [name, rec] of Object.entries(data)) {
    // an inert solid's heat capacity (the user's own, src/equilibrium/inert-solids.js) is read by the flash, not here
    if (name === "solidHeatCapacity" && c.class === "solid") continue;
    if (!PROPERTIES[name]) throw fail("BAD_INPUT", `${c.name}: unknown property "${name}"${opts.properties?.[name] ? "" : " in components.json"}.`);
    if (rec.available === false) continue;
    if (rec.units !== PROPERTIES[name].recordUnits) {
      throw fail("MISSING_DATA", `${c.name}: ${name} must be stored in ${PROPERTIES[name].recordUnits}, found "${rec.units}".`);
    }
  }
  const vpRec = vapourPressureRecord(c);
  let prCache = null;
  /** Peng-Robinson for this component alone (vapour and supercritical states). */
  const eosPR = () => {
    requireCritical([c], "the Peng-Robinson equation of state");
    return prCache || (prCache = cubicEos("PR", [{ name: c.name, Tc_K: c.Tc_K, Pc_Pa: c.Pc_Pa, omega: c.omega }]));
  };
  // without critical constants (critical.js) the vapour is an ideal gas and no critical point bounds the liquid
  const crit = hasCritical(c), Tc = criticalT(c);
  const IDEAL_VAPOUR_NOTE = `${c.name} has no measured critical constants: its vapour is taken as an ideal gas (no residual enthalpy or heat capacity), which holds at low pressure.`;
  // a dimerizing acid (vapour.js): its vapour is an ideal gas of monomers and dimers, and its enthalpy against the
  // ideal-gas monomer is the dimers' enthalpy of formation
  const dimer = c.association?.type === "dimer" ? c.association : null;
  /** Residual enthalpy (J/mol) of the saturated vapour: the dimers' for a dimerizing acid, else Peng-Robinson, or 0 for an ideal gas. */
  const hResSat = (T, pS) => (dimer ? pureDimerEnthalpy(dimer, T, pS) : crit ? eosPR().state(T, pS, [1], "vapour").hR_J_mol : 0);

  // a nonvolatile component (proposal 0009, step 5): no vapour pressure, always a liquid
  const nonvolatile = c.class === "nonvolatile";
  const NONVOLATILE_NOTE = `${c.name} is nonvolatile in CHEPTA: it has no vapour pressure and stays in the liquid${c.nonvolatile?.why ? ` (${c.nonvolatile.why})` : ""}.`;
  const record = name => {
    if (name === "vapourPressure") return vpRec;
    if (name === "idealGasHeatCapacity" && derivedIG) return derivedIG.record;
    const r = data[name];
    return r && r.available !== false ? r : null;
  };
  const has = name => record(name) !== null;
  const missingMessage = name => {
    if (name === "vapourPressure" && !c.vapourPressure && c.vapourPressure_missing) return noVapourPressureMessage(c);
    const r = data[name];
    const what = PROPERTIES[name]?.label ?? name;
    return r && r.available === false
      ? `No open data for ${what.toLowerCase()} of ${c.name} (searched: ${(r.searched || []).join(", ")}).`
      : `${what} of ${c.name} is not in the databank yet.`;
  };

  // ---- no ideal-gas heat capacity: derived from the liquid (see the header), where it can be
  const derivedIG = (() => {
    const own = data.idealGasHeatCapacity;
    if ((own && own.available !== false) || nonvolatile || c.association) return null;
    const cl = record("liquidHeatCapacity"), dh = record("heatOfVaporization");
    if (!cl || !dh || (crit && !vpRec)) return null;
    const lo = Math.max(cl.Tmin_K, dh.Tmin_K, crit ? vpRec.Tmin_K : 0);
    const hi = Math.min(cl.Tmax_K, dh.Tmax_K, crit ? vpRec.Tmax_K : Infinity);
    if (!(lo <= T_REF && T_REF < hi)) return null;
    const ev = (rec, T, name) => evaluate(rec, T, { component: c.name, property: PROPERTIES[name]?.label ?? "Vapour pressure", kind: name });
    const g = T => ev(dh, T, "heatOfVaporization") - (crit ? hResSat(T, ev(vpRec, T, "vapourPressure") / 1000) : 0);
    // outside the range where both records apply: refused in the strict mode (as before 2026-11-13); else the records
    // are continued (correlations.js) and a note names the derived heat capacity
    const inRange = T => {
      if (T >= lo - 1e-9 && T <= hi + 1e-9) return;
      const why = `${c.name}: its ideal-gas heat capacity is derived from its liquid heat capacity and heat of vaporization, which both apply at ${lo}-${hi} K only; T = ${Number(T).toFixed(2)} K is outside (no open ideal-gas heat capacity: ${(own?.searched || []).join(", ")}).`;
      if (strictRanges()) throw failRange("OUT_OF_RANGE", why);
      noteExtrapolation({ component: c.name, property: "Ideal-gas heat capacity (derived from the liquid's records)", lo, hi, value: T,
        how: "the liquid heat capacity and the heat of vaporization it is derived from are continued beyond their records", kind: "idealGasHeatCapacity" });
    };
    const g0 = g(T_REF);
    const h = T => { inRange(T); return quietly(() => integrate(t => ev(cl, t, "liquidHeatCapacity"), T_REF, T) + g(T)) - g0; };
    const dT = 0.01;
    const cp = T => {
      inRange(T);
      const inside = T >= lo && T <= hi;
      const a = inside ? Math.max(lo, T - dT) : T - dT, b = inside ? Math.min(hi, T + dT) : T + dT;
      return quietly(() => ev(cl, T, "liquidHeatCapacity") + (g(b) - g(a)) / (b - a));
    };
    const srcName = s => (typeof s === "string" ? s : s?.name ?? "");
    const tier = cl.tier === "predicted" || dh.tier === "predicted" ? "predicted" : "fitted";
    return {
      h, cp,
      record: {
        derived: true, units: "J/mol/K", Tmin_K: lo, Tmax_K: hi, tier,
        source: {
          name: "Derived from the liquid heat capacity and the heat of vaporization (Kirchhoff): no open ideal-gas heat capacity",
          reference: `liquid heat capacity: ${srcName(cl.source)}; heat of vaporization: ${srcName(dh.source)}`,
          fit: `cp_IG = cp_L + d(dHvap - h_R,sat)/dT${crit ? " (h_R,sat: Peng-Robinson residual enthalpy of the saturated vapour)" : " (ideal-gas vapour)"}, where both records apply: ${lo}-${hi} K`,
          notes: `No open ideal-gas heat capacity (searched: ${(own?.searched || []).join(", ")}). The liquid's pressure effect is neglected, as for every liquid enthalpy.`,
        },
      },
    };
  })();

  /** Property value at T (K), in engine units (see PROPERTIES). Throws if missing or out of range. */
  function property(name, T, opts) {
    if (name !== "vapourPressure" && !PROPERTIES[name]) {
      throw fail("BAD_INPUT", `Unknown property "${name}". Known: vapourPressure, ${PROPERTY_NAMES.join(", ")}.`);
    }
    if (name === "vapourPressure" && nonvolatile) throw fail("NOT_AVAILABLE", NONVOLATILE_NOTE);
    if (name === "idealGasHeatCapacity" && derivedIG) return derivedIG.cp(T);
    const r = record(name);
    if (!r) throw fail("MISSING_DATA", missingMessage(name));
    // a liquid's property continued beyond its record to or above the critical temperature: there is no liquid there,
    // so no continuation (the maintainer, 2026-11-13: a physically impossible state still refuses)
    if (LIQUID_PROPERTIES.has(name) && crit && T >= Tc && !(T <= r.Tmax_K + 1e-9) && !opts?.extrapolate) {
      throw failRange("OUT_OF_RANGE", `${c.name}: no ${(PROPERTIES[name]?.label ?? name).toLowerCase()} at ${Number(T).toFixed(2)} K, at or above its critical temperature (${c.Tc_K} K): there is no liquid there (its record covers ${r.Tmin_K}-${r.Tmax_K} K).`);
    }
    const v = evaluate(r, T, { component: c.name, property: PROPERTIES[name]?.label ?? "Vapour pressure", kind: name, Tc_K: crit ? Tc : null, ...opts });
    return name === "vapourPressure" ? v / 1000 : v;
  }

  /** Vapour pressure, kPa. */
  const psat = (T, opts) => property("vapourPressure", T, opts);

  /**
   * Saturation (boiling) temperature at P (kPa), K. Inside the record's pressures: the record. Outside them: the
   * record continued (correlations.js), searched between physical limits (10 K and the critical temperature, or three
   * times the record's upper end without one), with a note; the strict mode refuses, as before 2026-11-13.
   */
  function tsat(P) {
    if (!vpRec) throw fail("MISSING_DATA", missingMessage("vapourPressure"));
    const lo = vpRec.Tmin_K, hi = vpRec.Tmax_K;
    const flo = psat(lo) - P, fhi = psat(hi) - P;
    if (flo <= 0 && fhi >= 0) return brent(T => psat(T) - P, lo, hi, { xtol: 1e-9 });
    const outside = `${c.name}: ${P} kPa is outside the vapour-pressure range (${psat(lo).toPrecision(4)}-${psat(hi).toPrecision(4)} kPa, ${lo}-${hi} K).`;
    if (strictRanges()) throw failRange("OUT_OF_RANGE", outside);
    const [a, b] = flo > 0 ? [10, lo] : [hi, crit ? Tc : 3 * hi];
    const f = T => { try { return psat(T) - P; } catch (e) { if (e?.code === "OUT_OF_RANGE") return flo > 0 ? -P : Infinity; throw e; } };
    const fa = quietly(() => f(a)), fb = quietly(() => f(b));
    if (!(fa <= 0 && fb >= 0)) throw failRange("OUT_OF_RANGE", `${outside} Continued beyond its record, the curve does not reach ${P} kPa between ${a} K and ${b.toFixed(2)} K${crit && flo <= 0 ? " (the critical temperature)" : ""}.`);
    const T = quietly(() => brent(f, a, b, { xtol: 1e-9 }));
    psat(T);   // the note, at the answer
    return T;
  }

  /** Ideal-gas enthalpy relative to the ideal gas at 298.15 K, J/mol. */
  function hIdealGas(T) {
    if (derivedIG) return derivedIG.h(T);
    const r = record("idealGasHeatCapacity");
    if (!r) throw fail("MISSING_DATA", missingMessage("idealGasHeatCapacity"));
    // strict mode: the equation itself beyond its range, as before 2026-11-13; else continued linearly (correlations.js),
    // with a note only where T itself is outside the record (not for the few kelvin between 298.15 K and a record's start)
    if (strictRanges()) return integrate(t => evaluate(r, t, { extrapolate: true }), T_REF, T);
    const opts = { component: c.name, property: PROPERTIES.idealGasHeatCapacity.label, kind: "idealGasHeatCapacity" };
    const v = quietly(() => integrate(t => evaluate(r, t, opts), T_REF, T));
    if (T < r.Tmin_K || T > r.Tmax_K) evaluate(r, T, opts);
    return v;
  }

  /**
   * Below the triple point (the melting temperature where no triple point is recorded) the stable phase of a pure
   * component is the solid; a liquid value there is a supercooled extrapolation (the maintainer, 2026-11-13;
   * docs/decisions/2026-11-13-07-below-triple-point.md). Only for a PURE component: in a liquid mixture a component
   * below its melting point uses the supercooled liquid as its reference state, which is normal (METHOD_SELECTION.md,
   * rule 8), so the mixture code does not call this.
   */
  const fusionRec = c.fusion && c.fusion.available !== false && Number.isFinite(c.fusion.Tm_K) ? c.fusion : null;
  const triple = fusionRec ? { T_K: fusionRec.Tm_K, label: /triple/i.test(JSON.stringify(fusionRec.source ?? "")) ? "triple point" : "melting temperature" } : null;
  const belowTriple = T => !!triple && Number.isFinite(T) && T < triple.T_K - 1e-9;
  const belowTripleMessage = (T, what) =>
    `${c.name}: ${what ?? `the state at ${+Number(T).toFixed(2)} K`} is below its ${triple.label} (${+triple.T_K.toFixed(2)} K): the stable phase there is the solid, and the liquid value is a supercooled extrapolation, not data.`;

  /**
   * The normal boiling point, or none where the component sublimes at 101.325 kPa: its liquid vapour-pressure curve
   * reaches the pressure only below the triple point (carbon dioxide, 216.58 K). Then T_K is null; a sublimation
   * temperature is given only where an open record has one (none is stored: never estimated).
   * @returns {{T_K:number|null, sublimes:boolean, Tsub_K:null, message:string|null}}
   */
  function normalBoilingPoint(P = 101.325) {
    const T = tsat(P);
    if (!belowTriple(T)) return { T_K: T, sublimes: false, Tsub_K: null, message: null };
    return { T_K: null, sublimes: true, Tsub_K: null,
      message: `${c.name}: none, the component sublimes at ${P} kPa. Its liquid vapour-pressure curve, continued below the ${triple.label} (${+triple.T_K.toFixed(2)} K), reaches ${P} kPa at ${+T.toFixed(2)} K, where the stable phase is the solid; no open record of its sublimation temperature is stored.` };
  }

  /**
   * State properties at T (K) and P (kPa). Missing properties are null, with a note.
   * Liquid properties are at saturation (pressure effect neglected). Vapour and
   * supercritical states use Peng-Robinson (eos/cubic.js) for Z, density, residual
   * enthalpy and residual cp, added to the ideal-gas correlations.
   */
  function props(T, P) {
    // the records used outside their range (the maintainer, 2026-11-13): each named in a note, and listed
    const { value: out, extrapolations } = collectExtrapolations(() => propsCore(T, P));
    if (extrapolations.length) {
      out.notes = [...new Set([...extrapolations.map(e => e.message), ...out.notes])];
      out.extrapolations = extrapolations;
    }
    // a liquid below its triple point: the solid is the stable phase (pure component only)
    if (out.phase === "liquid" && belowTriple(T)) {
      out.notes = [belowTripleMessage(T), ...out.notes];
      out.belowTriplePoint = { T_K: triple.T_K, label: triple.label };
    }
    return out;
  }
  function propsCore(T, P) {
    if (id === "water") return waterProps(c, T, P);
    const out = { component: c.name, T_K: T, P_kPa: P, phase: null, notes: [], sources: {} };
    const tryGet = (key, fn, srcName) => {
      try {
        out[key] = fn();
        if (srcName) { const r = record(srcName); out.sources[key] = { tier: r?.tier, source: r?.source }; }
      } catch (e) { out[key] = null; out.notes.push(e.message); }
    };
    if (nonvolatile) {
      // always a liquid; its enthalpy is the integral of cp_L from 298.15 K (reference: the liquid there), as in
      // mixtures (enthalpy.js)
      out.phase = "liquid";
      out.psat_kPa = null;
      out.notes.push(NONVOLATILE_NOTE);
      tryGet("rho_kg_m3", () => property("liquidDensity", T), "liquidDensity");
      tryGet("cp_J_molK", () => property("liquidHeatCapacity", T), "liquidHeatCapacity");
      tryGet("h_J_mol", () => integrate(t => property("liquidHeatCapacity", t), T_REF, T));
      out.notes.push("Liquid enthalpy h = integral of cp_L from 298.15 K: the reference state of a nonvolatile component is its liquid at 298.15 K.");
      tryGet("mu_Pa_s", () => property("liquidViscosity", T), "liquidViscosity");
      tryGet("k_W_mK", () => property("liquidThermalConductivity", T), "liquidThermalConductivity");
      out.notes.push("Liquid properties at saturation; the effect of pressure is neglected.");
      return out;
    }
    if (!vpRec && c.vapourPressure_missing) {
      // no open vapour pressure (2026-10-20): the phase cannot be decided, so the liquid's properties are given; its
      // enthalpy needs the heat of vaporization and an ideal-gas reference (the user's own data can give both)
      out.phase = "liquid";
      out.psat_kPa = null;
      out.notes.push(noVapourPressureMessage(c));
      out.notes.push(`Taken as a liquid: without a vapour pressure the phase cannot be decided (${c.name} is a liquid or a solid at room conditions).`);
      tryGet("rho_kg_m3", () => property("liquidDensity", T), "liquidDensity");
      tryGet("cp_J_molK", () => property("liquidHeatCapacity", T), "liquidHeatCapacity");
      out.h_J_mol = null;
      out.notes.push("Enthalpy not given: the liquid's enthalpy is referred to the ideal gas at 298.15 K, which needs the heat of vaporization (from a vapour pressure) and an ideal-gas heat capacity.");
      tryGet("mu_Pa_s", () => property("liquidViscosity", T), "liquidViscosity");
      tryGet("k_W_mK", () => property("liquidThermalConductivity", T), "liquidThermalConductivity");
      out.notes.push("Liquid properties at saturation; the effect of pressure is neglected.");
      return out;
    }
    let ps = null;
    if (T < Tc) { try { ps = psat(T); } catch (e) { out.notes.push(e.message); } }
    out.psat_kPa = ps;
    if (ps !== null) out.sources.psat_kPa = { tier: vpRec.tier, source: vpRec.source };
    out.phase = T >= Tc ? "supercritical" : ps === null ? null : P >= ps ? "liquid" : "vapour";
    if (out.phase === null && T < Tc && crit) {
      // No vapour-pressure record (or out of its range): decide the phase with Peng-Robinson.
      try {
        const pPR = eosPR().psat(0, T);
        out.phase = P >= pPR ? "liquid" : "vapour";
        out.notes.push(`Phase decided with the Peng-Robinson saturation pressure (${pPR.toPrecision(5)} kPa); no vapour-pressure correlation available at ${T} K.`);
      } catch (e) { out.notes.push(e.message); }
    }
    if (out.phase === null && !crit && vpRec) {
      // no critical constants: outside the vapour-pressure record, the phase still follows from its ends, because the
      // vapour pressure rises with temperature (below the vapour pressure at the record's top end: vapour above it;
      // above the vapour pressure at its bottom end: liquid below it)
      const pHi = psat(vpRec.Tmax_K), pLo = psat(vpRec.Tmin_K);
      if (T > vpRec.Tmax_K && P < pHi) out.phase = "vapour";
      else if (T < vpRec.Tmin_K && P > pLo) out.phase = "liquid";
      if (out.phase) out.notes.push(`Phase decided from the end of the vapour-pressure record (${out.phase === "vapour" ? `${pHi.toPrecision(4)} kPa at ${vpRec.Tmax_K} K` : `${pLo.toPrecision(4)} kPa at ${vpRec.Tmin_K} K`}).`);
    }
    if (out.phase === null) {
      out.notes.push(`Phase unknown at ${T} K: no vapour pressure available.`);
      return out;
    }
    const MWkg = c.MW / 1000;
    const assocNote = dimer && `${c.name} dimerizes in the vapour: its vapour enthalpy is the ideal-gas monomer's plus that of the dimers formed (chemical theory, ${c.association.source}), with the dimerization enthalpy ${(dimerEnthalpy(dimer) / 1000).toFixed(1)} kJ/mol from the temperature dependence of K.`;
    if (out.phase === "liquid") {
      tryGet("rho_kg_m3", () => property("liquidDensity", T), "liquidDensity");
      tryGet("cp_J_molK", () => property("liquidHeatCapacity", T), "liquidHeatCapacity");
      tryGet("dHvap_J_mol", () => property("heatOfVaporization", T), "heatOfVaporization");
      tryGet("h_J_mol", () => liquidEnthalpy(T, ps));
      if (dimer) {
        out.notes.push(assocNote, "Liquid enthalpy h = h_ideal-gas(monomer) + h_dimers(saturated vapour) - dHvap, so that h_vapour - h_liquid = dHvap at saturation.");
      } else {
        out.notes.push(crit ? "Liquid enthalpy h = h_ideal-gas + h_residual(saturated vapour, Peng-Robinson) - dHvap, so that h_vapour - h_liquid = dHvap at saturation."
          : "Liquid enthalpy h = h_ideal-gas - dHvap (ideal-gas vapour), so that h_vapour - h_liquid = dHvap at saturation.");
        if (!crit) out.notes.push(IDEAL_VAPOUR_NOTE);
      }
      tryGet("mu_Pa_s", () => property("liquidViscosity", T), "liquidViscosity");
      tryGet("k_W_mK", () => property("liquidThermalConductivity", T), "liquidThermalConductivity");
      out.notes.push("Liquid properties at saturation; the effect of pressure is neglected.");
    } else if (c.association && c.association.type === "dimer") {
      // Dimerizing vapour (chemical theory, as in the VLE models): ideal gas of monomers
      // and dimers, p_dimer = K p_monomer^2 (vapour.js). Peng-Robinson is not used.
      const K = dimerK(c.association, T), pm = monomerPressure(P, K), pd = K * pm * pm;
      out.rho_kg_m3 = MWkg * (pm + 2 * pd) * 1000 / (R * T);
      out.sources.rho_kg_m3 = { tier: "databank", source: `Chemical theory (ideal monomer + dimer gas): ${c.association.source}` };
      out.dimerFraction = pd / P;
      out.hResidual_J_mol = pureDimerEnthalpy(dimer, T, P);
      tryGet("h_J_mol", () => hIdealGas(T) + out.hResidual_J_mol);
      // cp of the real vapour at constant P: the monomer's, plus the heat taken by the dimers dissociating as T rises
      const dT = 0.01;
      tryGet("cp_J_molK", () => property("idealGasHeatCapacity", T) + (pureDimerEnthalpy(dimer, T + dT, P) - pureDimerEnthalpy(dimer, T - dT, P)) / (2 * dT), "idealGasHeatCapacity");
      out.notes.push(assocNote, `cp_J_molK includes the heat of dissociating the dimers as the temperature rises (${(100 * 2 * pd / (pm + 2 * pd)).toFixed(0)} % of the acid is dimerized here).`);
      tryGet("mu_Pa_s", () => property("vapourViscosity", T), "vapourViscosity");
      tryGet("k_W_mK", () => property("vapourThermalConductivity", T), "vapourThermalConductivity");
    } else if (!crit) {
      // no critical constants: an ideal gas (critical.js)
      out.Z = 1;
      out.rho_kg_m3 = MWkg * P * 1000 / (R * T);
      out.sources.rho_kg_m3 = { tier: "standard", source: "Ideal gas" };
      out.hResidual_J_mol = 0;
      tryGet("cp_J_molK", () => property("idealGasHeatCapacity", T), "idealGasHeatCapacity");
      tryGet("h_J_mol", () => hIdealGas(T));
      tryGet("mu_Pa_s", () => property("vapourViscosity", T), "vapourViscosity");
      tryGet("k_W_mK", () => property("vapourThermalConductivity", T), "vapourThermalConductivity");
      out.notes.push(IDEAL_VAPOUR_NOTE);
    } else {
      // Vapour or supercritical fluid: Peng-Robinson for density, residual enthalpy and
      // residual heat capacity; ideal-gas parts from the cpIG correlation.
      const st = eosPR().state(T, P, [1], "vapour");
      const prSrc = { tier: "standard", source: `Peng-Robinson equation of state (${CUBICS.PR.reference}) with Tc, Pc and omega of ${c.name}` };
      out.Z = st.Z;
      out.rho_kg_m3 = MWkg / st.v_m3_mol;
      out.sources.rho_kg_m3 = prSrc;
      out.hResidual_J_mol = st.hR_J_mol;
      out.sources.hResidual_J_mol = prSrc;
      tryGet("cp_J_molK", () => property("idealGasHeatCapacity", T) + st.cpR_J_molK, "idealGasHeatCapacity");
      tryGet("h_J_mol", () => hIdealGas(T) + st.hR_J_mol);
      tryGet("mu_Pa_s", () => property("vapourViscosity", T), "vapourViscosity");
      tryGet("k_W_mK", () => property("vapourThermalConductivity", T), "vapourThermalConductivity");
      if (st.rootType === "liquid-like") out.notes.push("Dense (liquid-like) fluid: Peng-Robinson densities of dense fluids are typically 5-20 % off (no volume translation).");
      out.notes.push("Density, enthalpy and cp from Peng-Robinson: h = h_ideal-gas + h_residual, cp = cp_ideal-gas + cp_residual. Viscosity and thermal conductivity at low pressure.");
      if (POLAR_RESIDUAL_NOTE.has(id)) out.notes.push(POLAR_NOTE);
    }
    out.notes = [...new Set(out.notes)];
    return out;
  }

  /**
   * Liquid enthalpy at saturation, J/mol (reference: ideal gas at 298.15 K):
   *   h_L(T) = h_IG(T) + h_R,V(T, psat) - dHvap(T)
   * with h_R,V the Peng-Robinson residual enthalpy of the saturated vapour, so that the
   * vapour (h_IG + h_R from Peng-Robinson) and the liquid join at saturation:
   * h_V - h_L = dHvap. psat from the vapour-pressure correlation, or from Peng-Robinson
   * when there is none. A dimerizing acid: h_R,V is the enthalpy of the dimers in its saturated vapour.
   */
  function liquidEnthalpy(T, ps = null) {
    const pS = ps ?? (vpRec ? psat(T) : eosPR().psat(0, T));
    return hIdealGas(T) + hResSat(T, pS) - property("heatOfVaporization", T);
  }

  /** Enthalpies of the saturated vapour and liquid at T (J/mol) and the pressure (kPa). */
  function saturation(T) {
    if (!(T < Tc)) throw failRange("OUT_OF_RANGE", `${c.name}: no saturation state at ${T} K (critical temperature ${c.Tc_K} K).`);
    const pS = vpRec ? psat(T) : eosPR().psat(0, T);
    const hV = hIdealGas(T) + hResSat(T, pS);
    const hL = liquidEnthalpy(T, pS);
    return { T_K: T, P_kPa: pS, hV_J_mol: hV, hL_J_mol: hL, dHvap_J_mol: property("heatOfVaporization", T),
      ...(belowTriple(T) ? { belowTriplePoint: { T_K: triple.T_K, label: triple.label }, warning: belowTripleMessage(T, `the saturation state at ${+Number(T).toFixed(2)} K`) } : {}) };
  }

  const base = {
    id, name: c.name, formula: c.formula, cas: c.cas,
    MW: c.MW, Tc_K: c.Tc_K ?? null, Pc_kPa: Number.isFinite(c.Pc_Pa) ? c.Pc_Pa / 1000 : null, omega: c.omega ?? null, Tb_K: c.Tb_K,
    // why there is no normal boiling point when the measured vapour pressures stop below 101.325 kPa, else null
    TbNote: c.Tb_note ?? null,
    // no measured critical constants: { available: false, searched } (critical.js), else null
    critical: crit ? null : (c.critical ?? { available: false, searched: [] }),
    // nonvolatile (proposal 0009, step 5): no vapour pressure, it stays in the liquid
    nonvolatile,
    // melting (triple-point) temperature and enthalpy of fusion with their source, or null (no open data)
    fusion: c.fusion && c.fusion.available !== false
      ? { Tm_K: c.fusion.Tm_K, Hfus_J_mol: c.fusion.Hfus_J_mol, tier: c.fusion.tier, source: c.fusion.source } : null,
    // enthalpy and Gibbs energy of formation at 298.15 K with their source (proposal 0010, step 1;
    // validation/python/formation_data.py), or { available: false, searched } (no open data)
    formation: formationOf(c),
    has, record, property, psat, tsat, normalBoilingPoint, hIdealGas, props, liquidEnthalpy, saturation,
    /** Names of the properties with data, and those marked "no open data". */
    available() {
      const have = PROPERTY_NAMES.filter(has);
      if (vpRec) have.unshift("vapourPressure");
      const none = PROPERTY_NAMES.filter(n => data[n]?.available === false);
      return { have, none };
    },
  };
  if (id !== "water") return base;
  // Water: IAPWS for everything, including the saturation enthalpies (consistent with props()).
  const M = c.MW, h0 = hIdealGasIF97(T_REF);
  // IF97 directly (the same numbers as steamSat, without its viscosity and conductivity, which the enthalpies do not
  // need and which made every liquid enthalpy of an aqueous mixture several times slower)
  const waterSaturation = T => {
    const s = saturationIF97(T, psatMPaIF97(T));
    const hL = M * (s.liquid.h - h0), hV = M * (s.vapour.h - h0);
    return { T_K: T, P_kPa: s.p * 1000, hV_J_mol: hV, hL_J_mol: hL, dHvap_J_mol: hV - hL };
  };
  return { ...base, ...waterMethods(c, base), saturation: waterSaturation, liquidEnthalpy: T => waterSaturation(T).hL_J_mol };
}

// ---------------------------------------------------------------------------------------
// Water: IAPWS standards instead of correlations (proposal 0002, section 2).
// ---------------------------------------------------------------------------------------

const IF97_SOURCE = {
  name: "IAPWS-IF97",
  reference: "IAPWS R7-97(2012), Revised Release on the IAPWS Industrial Formulation 1997 for the " +
    "Thermodynamic Properties of Water and Steam",
  access: "free from IAPWS: https://iapws.org/technical-guidance/release/IF97-Rev",
};
const MU_SOURCE = {
  name: "IAPWS R12-08 (industrial form: mu2 = 1, density from IAPWS-IF97)",
  reference: "IAPWS R12-08, Release on the IAPWS Formulation 2008 for the Viscosity of Ordinary Water Substance",
  access: "free from IAPWS: https://iapws.org/technical-guidance/release/viscosity",
};
const K_SOURCE = {
  name: "IAPWS R15-11 (industrial form, with IAPWS-IF97)",
  reference: "IAPWS R15-11, Release on the IAPWS Formulation 2011 for the Thermal Conductivity of Ordinary Water Substance",
  access: "free from IAPWS: https://iapws.org/technical-guidance/release/ThCond",
};

/**
 * Water's property methods from the IAPWS standards, replacing the correlation-based ones of
 * pure(): psat and tsat from IF97 region 4, hIdealGas from the IF97 ideal-gas part, and every
 * property in PROPERTIES that IAPWS covers (saturated-liquid values for the liquid
 * properties; the dilute-gas limit, rho -> 0, for the "low pressure" vapour viscosity and
 * conductivity). Properties IAPWS does not cover here (surface tension) fall back to the
 * records in components.json. The top-level `vapourPressure` record of water in
 * components.json, used by the VLE models, is not changed or used by these methods.
 */
function waterMethods(c, base) {
  const M = c.MW; // g/mol
  const TT = 273.16, TMIN = 273.15;
  // name: [Tmin, Tmax, source, function of T in engine units]
  const sat = T => steamSat({ T_K: T });
  // the thermodynamic properties from IF97 directly: steamSat adds the viscosity and the conductivity, which they do
  // not need (the liquid enthalpy integrates the heat capacity, so this is called often); the same numbers
  const satIF97 = T => saturationIF97(T, psatMPaIF97(T));
  const IF97_PROPS = {
    vapourPressure: [TMIN, TC_IF97, IF97_SOURCE, T => psatIF97(T)],
    liquidDensity: [TMIN, TC_IF97, IF97_SOURCE, T => satIF97(T).liquid.rho],
    idealGasHeatCapacity: [TMIN, 1073.15, IF97_SOURCE, T => M * cpIdealGasIF97(T)],
    liquidHeatCapacity: [TMIN, 647.0, IF97_SOURCE, T => M * satIF97(T).liquid.cp],
    heatOfVaporization: [TMIN, TC_IF97, IF97_SOURCE, T => M * sat(T).hfg_kJ_kg],
    liquidViscosity: [TT, TC_IF97, MU_SOURCE, T => sat(T).liquid.mu_Pa_s],
    vapourViscosity: [TT, 1173.15, MU_SOURCE, T => viscosityIAPWS(T, 0)],
    liquidThermalConductivity: [TT, 647.0, K_SOURCE, T => sat(T).liquid.k_W_mK],
    vapourThermalConductivity: [TT, 1173.15, K_SOURCE, T => conductivityIAPWS(T, 0, null).k_W_mK],
  };
  const units = name => name === "vapourPressure" ? "kPa" : PROPERTIES[name].units;
  const record = name => {
    const e = IF97_PROPS[name];
    if (!e) return base.record(name);
    return { equation: "IAPWS", units: units(name), Tmin_K: e[0], Tmax_K: e[1], tier: "standard", source: e[2] };
  };
  const has = name => record(name) !== null;
  function property(name, T, opts) {
    const e = IF97_PROPS[name];
    if (!e) return base.property(name, T, opts);
    if (!(T >= e[0] && T <= e[1])) {
      const label = PROPERTIES[name]?.label ?? "Vapour pressure";
      const msg = `Water: ${label} from IAPWS is available from ${e[0]} K to ${e[1]} K; T = ${T} K.`;
      // outside (the maintainer, 2026-11-13): the IAPWS equations beyond their range where they stay finite, with a
      // note; a saturation property above the critical temperature has no continuation; strict: refused
      const sat = e[1] >= 647 && e[1] <= TC_IF97;
      if (strictRanges() || (sat && T > TC_IF97) || !(T > 0)) throw failRange("OUT_OF_RANGE", sat && T > TC_IF97 ? `${msg} Above the critical temperature (${TC_IF97} K) there is no saturated liquid.` : msg);
      const v = quietly(() => e[3](T));
      if (!(Number.isFinite(v) && v > 0)) throw failRange("OUT_OF_RANGE", `${msg} Continued beyond that range the IAPWS equations give ${Number.isFinite(v) ? `a value of ${v.toPrecision(4)}, not physical` : "no finite value"}.`);
      noteExtrapolation({ component: "Water", property: `${label} (IAPWS)`, lo: e[0], hi: e[1], value: T, kind: name,
        how: "the IAPWS equations are evaluated beyond their range of validity (they stay finite there)" });
      return v;
    }
    return e[3](T);
  }
  return {
    has, record, property,
    /** Vapour pressure, kPa (IAPWS-IF97 region 4, Eq. 30), 273.15-647.096 K. */
    psat: T => property("vapourPressure", T),
    /** Saturation temperature at P (kPa), K (IAPWS-IF97 region 4, Eq. 31), 0.611213-22064 kPa. */
    tsat: P => tsatIF97(P),
    /** Ideal-gas enthalpy relative to the ideal gas at 298.15 K, J/mol (IF97 ideal-gas part), 273.15-1073.15 K. */
    hIdealGas(T) {
      if (!(T >= TMIN && T <= 1073.15)) {
        const msg = `Water: IF97 ideal-gas enthalpy is available from 273.15 K to 1073.15 K; T = ${T} K.`;
        if (strictRanges() || !(T > 0)) throw failRange("OUT_OF_RANGE", msg);
        noteExtrapolation({ component: "Water", property: "Ideal-gas heat capacity (IAPWS-IF97)", lo: TMIN, hi: 1073.15, value: T, kind: "idealGasHeatCapacity",
          how: "the IAPWS-IF97 ideal-gas equation is evaluated beyond its range (it stays finite there)" });
      }
      return M * (hIdealGasIF97(T) - hIdealGasIF97(T_REF));
    },
    available() {
      const have = ["vapourPressure", ...PROPERTY_NAMES.filter(has)];
      const none = PROPERTY_NAMES.filter(n => !IF97_PROPS[n] && componentData.components.water.properties?.[n]?.available === false);
      return { have, none };
    },
  };
}

/**
 * Water at T (K) and P (kPa) from IAPWS-IF97 (all phases) with the IAPWS viscosity
 * (R12-08) and thermal conductivity (R15-11) in their industrial forms; see src/thermo/iapws/.
 * Converted to the engine's molar units with the component's molar mass M (g/mol, so
 * kJ/kg x g/mol = J/mol), and to the engine's enthalpy reference (ideal gas at 298.15 K):
 *   h_J_mol = M * (h_IF97(T, P) - h°_IF97(298.15 K)),
 * where h° is the ideal-gas part of IF97 region 2 (R T tau dgamma°/dtau). Throws outside the
 * range of IF97 (273.15-1073.15 K up to 100 MPa; to 2273.15 K up to 50 MPa).
 */
function waterProps(c, T, P) {
  const M = c.MW;
  const st = steam(T, P);
  const src = { tier: "standard", source: IF97_NAME + " (IAPWS R7-97(2012))" };
  const msrc = { tier: "standard", source: VISCOSITY_STANDARD };
  const ksrc = { tier: "standard", source: CONDUCTIVITY_STANDARD };
  const below = T <= TC_IF97;
  const out = {
    component: c.name, T_K: T, P_kPa: P, phase: st.phase, region: st.region,
    psat_kPa: below ? psatIF97(T) : null,
    rho_kg_m3: st.rho_kg_m3,
    cp_J_molK: st.cp_kJ_kgK * M,
    cv_J_molK: st.cv_kJ_kgK * M,
    h_J_mol: M * (st.h_kJ_kg - hIdealGasIF97(T_REF)),
    s_J_molK: st.s_kJ_kgK * M,
    dHvap_J_mol: below ? steamSat({ T_K: T }).hfg_kJ_kg * M : null,
    mu_Pa_s: st.mu_Pa_s,
    k_W_mK: st.k_W_mK,
    sources: {
      psat_kPa: src, rho_kg_m3: src, cp_J_molK: src, cv_J_molK: src, h_J_mol: src, s_J_molK: src,
      dHvap_J_mol: src, mu_Pa_s: msrc, k_W_mK: ksrc,
    },
    notes: [
      "Water: IAPWS-IF97 at the given T and P (all phases); viscosity and thermal conductivity " +
      "from the IAPWS releases (industrial forms).",
      "h_J_mol is relative to the ideal gas at 298.15 K; s_J_molK keeps the IF97 reference " +
      "(saturated liquid at the triple point).",
      ...st.notes,
    ],
  };
  if (!below) out.notes.push("Above the critical temperature: no vapour pressure or heat of vaporization.");
  return out;
}
