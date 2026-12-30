/**
 * Heat-exchanger pre-sizing (layer 4; proposal 0013, step 1): Q = U A ΔT along the real temperature-heat curves of
 * both sides, with the arrangement's correction, the overall coefficient U from one of three sources, utilities, and
 * the minimum wall thickness for a pressure.
 *
 *   CHEPTA.exchangerArea(sys, {
 *     hot:  { stream, T_out_K: 320 },                         // a process stream and its outlet (or VF_out)
 *     cold: { utility: { kind: "water", T_in_K: 303.15, T_out_K: 313.15 } },
 *     U: { service: "steam-water-oil" },                      // or { value: 850 } or { film: {...} } (overallU)
 *     arrangement: "counterflow",                            // "cocurrent", "shell-and-tube" (shells), "crossflow-unmixed"
 *   }) → { duty_kW, area_m2, UA_kW_K, dT_min_K, dT_mean_K, zones, hot, cold, outlets, notes }
 *
 * Equations and data: J. H. Lienhard V and J. H. Lienhard IV, A Heat Transfer Textbook, 6th ed., version 6.00 (2024),
 * free from https://ahtt.mit.edu/ (src/data/heat-transfer.json):
 *  - zones: the duty is split into equal heat steps; each side's temperature at each step comes from a P-H flash of
 *    that side (the flash of every stream, src/stream/stream.js) or from the utility; each zone has the LMTD of
 *    eqn. 3.13, paired counterflow or cocurrent, and the zones' UA add up. With constant heat capacities they give
 *    back the single LMTD (test/heat-exchange.test.js);
 *  - multipass and crossflow: the LMTD correction F (eqn. 3.14) from the effectiveness-NTU relation of the
 *    arrangement (Table 3.1, eqns. 3.20-3.21), F = NTU_counterflow / NTU_arrangement, with ε and R = Cmin/Cmax of the
 *    terminal temperatures (constant heat capacities between the inlets and outlets, the basis of Table 3.1), applied
 *    to the counterflow UA of the zones. One F for the whole exchanger, not one per zone: split into small zones,
 *    every zone looks feasible and the temperature cross of a multipass exchanger would be hidden. With a side that
 *    changes phase the terminal F is an approximation (stated in the result); one side at constant temperature gives
 *    R = 0 and F = 1;
 *  - a temperature cross (ΔT <= 0 anywhere along the exchanger: at a zone boundary, at a side's bubble or dew point
 *    inside a zone, or at a minimum between the boundaries; profileMinimum, decision 2026-11-25-04) or a zone that the
 *    arrangement cannot reach (ε above its limit) is an error that names where, never an area; dT_min_K and the pinch
 *    are the smallest difference along the exchanger (dT_min_zones_K: at the zone boundaries only), so the minimum
 *    approach (exchangerApproach) holds everywhere, not only where the zones are cut;
 *  - U: a service's typical range (Table 2.2; the low end by default, the larger area), or film coefficients
 *    (Table 1.1), fouling resistances (Table 2.3; the high end by default) and a plane wall of a metal (Table A.1,
 *    k interpolated linearly in temperature; outside the table its end value with a warning, refused in the strict
 *    range mode), 1/U = 1/h_hot + Rf_hot + t/k + Rf_cold +
 *    1/h_cold (eqn. 2.36 for fouling), or the user's own value.
 *  - or a calculated coefficient inside the tubes (U.film.<side>.tubeSide, proposal 0031, step B2): ./exchanger-tubes.js; each zone then has a U of
 *    its own, and the result has `tubes` (length, velocity, pressure drop, the resistances, how unsure the size is).
 * Rating (proposal 0013, step 8): exchangerRating(sys, { hot, cold, U, area_m2, arrangement }) finds the duty whose
 * required area (the zones above) is the given area, so the outlets of both sides follow; the effectiveness is that
 * duty over the largest one (each side brought to the other's inlet temperature). In rating a water or fluid utility
 * gives its flow (flow_kg_h) instead of its outlet temperature.
 * Wall thickness: G. Lamé, Leçons sur la théorie mathématique de l'élasticité des corps solides (1852), § 80,
 * eqns. (22)-(23), pp. 190-191 (public domain; https://archive.org/details/leonssurlathori05lamgoog): the hoop stress
 * of a thick cylinder is largest at the inner wall, A = P (R² + R'²) / (R'² - R²) with no outer pressure, so the
 * least outer radius is R' = R √((A + P) / (A - P)); A is the allowable stress times the joint efficiency, both the
 * user's (no open table of allowable stresses: proposal 0013, section 4); a corrosion allowance is added.
 * Utilities: saturated steam and water from IAPWS-IF97 (src/thermo/iapws/steam.js).
 * The duty of a minimum approach (exchangerApproach), first guess (decision 2026-12-01-01): the two-stream form of the
 * composite-curve construction of pinch analysis, where the hot and cold curves on a temperature-heat diagram come
 * closest at the pinch and a minimum temperature difference is demanded there (Wikipedia, "Pinch analysis", revision
 * 1369961574, CC BY-SA 4.0, https://en.wikipedia.org/w/index.php?title=Pinch_analysis&oldid=1369961574, lead and
 * "Weaknesses"; the primary sources it cites, Linnhoff et al. 1982 and Kemp 2006, are not open). For two streams in
 * counterflow at constant pressures, a point where the cold side is at T and the hot side at T + ΔT splits the duty
 * into the heat the hot side gives from its inlet to T + ΔT and the heat the cold side takes from its inlet to T
 * (the energy balance of each part, Lienhard and Lienhard § 3.2), so the largest duty with ΔT everywhere is
 *   min over T in [T_cold,in, T_hot,in − ΔT] of  H_hot,in − H_hot(T + ΔT) + H_cold(T) − H_cold,in   (enthalpy flows);
 * with constant heat capacities it is C_min (T_hot,in − T_cold,in − ΔT). It is only a guess, kept when the full-zone
 * profile at that duty (exchangerArea, profileMinimum) gives the approach within 1e-4 ΔT, the search's own tolerance.
 * Units: K, kPa, kW, m², W/(m² K); the interface converts.
 */
import data from "../data/heat-transfer.json" with { type: "json" };
import { fail, CheptaError, ERROR_CODES } from "../util/errors.js";
import { strictRanges, noteExtrapolation, quietly, collectExtrapolations, noteAgain } from "../util/ranges.js";
import { stream } from "../stream/stream.js";
import { steam, steamSat } from "../thermo/iapws/steam.js";
import { usesTubes, dropGiven, tubeRoute, tubeExchanger, tubesArea, cuts, settleDrop } from "./exchanger-tubes.js";

/** The data of src/data/heat-transfer.json (Lienhard and Lienhard): services, film coefficients, fouling, metals. */
export const HEAT_TRANSFER = data;
export const ARRANGEMENTS = ["counterflow", "cocurrent", "shell-and-tube", "crossflow-unmixed"];
const SOURCE = "Lienhard and Lienhard, A Heat Transfer Textbook, 6th ed. (2024)";

const finite = (v, what, { positive = false, min = -Infinity } = {}) => {
  const x = Number(v);
  if (!Number.isFinite(x) || (positive && !(x > 0)) || x < min) throw fail("BAD_INPUT", `${what} must be ${positive ? "a positive number" : "a number"} (got ${JSON.stringify(v)}).`);
  return x;
};
const row = (table, id, what) => {
  const r = data[table].rows.find(x => x.id === id);
  if (!r) throw fail("BAD_INPUT", `Unknown ${what} "${id}". Known: ${data[table].rows.map(x => x.id).join(", ")}.`);
  return r;
};
/** A value from a [low, high] range: "low", "high", "mid" or a number of the person's within it. */
function fromRange([lo, hi], pick, what) {
  if (typeof pick === "number") {
    if ((lo != null && pick < lo) || (hi != null && pick > hi)) throw fail("BAD_INPUT", `${what}: ${pick} is outside the range ${lo ?? "…"}-${hi ?? "…"}.`);
    return pick;
  }
  if (pick === "low") return lo ?? hi;
  if (pick === "high") return hi ?? lo;
  if (pick === "mid") return lo != null && hi != null ? (lo + hi) / 2 : lo ?? hi;
  throw fail("BAD_INPUT", `${what}: pick "low", "high", "mid" or a number (got ${JSON.stringify(pick)}).`);
}

/** U of a service row (Table 2.2): the low end by default (the larger, safer area). */
export function serviceU(id, pick = "low") {
  const r = row("services", id, "service");
  return { U_W_m2K: fromRange(r.U, pick, r.label), range: r.U, bound: r.bound ?? null, label: r.label, source: `${SOURCE}, Table 2.2` };
}

/** Fouling resistance of a fluid (Table 2.3): the high end by default (the larger, safer area). */
export function foulingRf(id, pick = "high") {
  const r = row("fouling", id, "fouling row");
  return { Rf_m2K_W: fromRange(r.Rf, pick, r.label), range: r.Rf, bound: r.bound ?? null, label: r.label, source: `${SOURCE}, Table 2.3` };
}

/** A film coefficient (Table 1.1). */
export function filmH(id) {
  const r = row("film", id, "film coefficient");
  return { h_W_m2K: r.h, label: `${r.group}: ${r.label}`, source: `${SOURCE}, Table 1.1` };
}

/** The thermal conductivity of a wall metal at T (Table A.1, linear between the printed temperatures, with the 20 °C value). */
export function metalConductivity(id, T_K) {
  const r = row("metals", id, "metal");
  const pts = [...r.k.map(([t, k]) => [t, k]), [20, r.k20]].sort((a, b) => a[0] - b[0]);
  const t = finite(T_K, "Wall temperature T_K", { positive: true }) - 273.15;
  const lo = pts[0][0], hi = pts[pts.length - 1][0];
  let ext = null;
  if (t < lo - 1e-9 || t > hi + 1e-9) {
    // outside the table (the maintainer, 2026-11-13): its end value held, with a note; the strict range mode refuses
    const why = `${r.label}: thermal conductivity is tabulated from ${lo} to ${hi} °C (Table A.1); the wall is at ${+t.toFixed(1)} °C.`;
    if (strictRanges()) throw fail("OUT_OF_RANGE", `${why} Give your own conductivity, or choose another material.`);
    noteExtrapolation({ component: r.label, property: "Thermal conductivity of the wall (Table A.1)", lo, hi, value: t, unit: "°C", kind: "table",
      how: "the table's end value is held; give your own conductivity for a better one" });
    ext = `${why} The table's end value is held. This is an extrapolation, not data.`;
  }
  let k = pts[0][1];
  if (t >= hi) k = pts[pts.length - 1][1];
  else if (t > lo) for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) { const [t0, k0] = pts[i - 1], [t1, k1] = pts[i]; k = k0 + (k1 - k0) * (t - t0) / (t1 - t0); break; }
  }
  const marks = r.k.filter(p => p[2]).map(p => `${p[1]}${p[2]} at ${p[0]} °C`);
  return { k_W_mK: k, label: r.label, range_C: [lo, hi], note: [ext, r.note, marks.length ? `Printed with a mark (a little above "+" or below "-"): ${marks.join(", ")}.` : ""].filter(Boolean).join(" "),
    source: `${SOURCE}, Table A.1` };
}

/**
 * The overall heat transfer coefficient, W/(m² K), with how it was made:
 *  - { value }: the person's own;
 *  - { service, pick }: Table 2.2 (pick "low" by default);
 *  - { film: { hot: { h | hId, Rf | RfId, RfPick }, cold: {...}, wall: { material | k_W_mK, t_mm } } } with T_wall_K
 *    (needed for a material): 1/U = 1/h_hot + Rf_hot + t/k + Rf_cold + 1/h_cold, a plane wall.
 */
export function overallU(spec, { T_wall_K = null } = {}) {
  if (typeof spec === "number") spec = { value: spec };
  if (!spec || typeof spec !== "object") throw fail("BAD_INPUT", "U: give { value }, { service } or { film } (see overallU).");
  if (spec.value != null) {
    const U = finite(spec.value, "U", { positive: true });
    return { U_W_m2K: U, how: "your own value", parts: [] };
  }
  if (spec.service != null) {
    const s = serviceU(spec.service, spec.pick ?? "low");
    return { U_W_m2K: s.U_W_m2K, how: `${s.label}: ${s.range[0] ?? "…"}-${s.range[1] ?? "…"} W/(m² K)${s.bound ? ` (${s.bound})` : ""}, ${spec.pick && spec.pick !== "low" ? `${spec.pick} taken` : "the low end taken (the larger area)"}; ${s.source}`, parts: [] };
  }
  if (usesTubes(spec)) throw fail("BAD_INPUT", "U with a calculated tube side (tubeSide) needs the streams: size or rate the exchanger (exchangerArea, exchangerRating, or the Heat exchanger and Heater blocks).");
  if (spec.film) {
    const parts = [];
    const side = (o, which) => {
      if (!o) throw fail("BAD_INPUT", `U from film coefficients: give the ${which} side ({ h } or { hId }).`);
      const h = o.h != null ? finite(o.h, `h of the ${which} side`, { positive: true }) : filmH(o.hId).h_W_m2K;
      parts.push({ what: `${which} film`, R_m2K_W: 1 / h, from: o.h != null ? "your own" : filmH(o.hId).label });
      if (o.Rf != null || o.RfId != null) {
        const Rf = o.Rf != null ? finite(o.Rf, `fouling resistance of the ${which} side`, { min: 0 }) : foulingRf(o.RfId, o.RfPick ?? "high").Rf_m2K_W;
        parts.push({ what: `${which} fouling`, R_m2K_W: Rf, from: o.Rf != null ? "your own" : foulingRf(o.RfId).label });
      }
    };
    side(spec.film.hot, "hot");
    side(spec.film.cold, "cold");
    const w = spec.film.wall;
    if (w) {
      const t = finite(w.t_mm, "wall thickness t_mm", { min: 0 }) / 1000;
      let k, from;
      if (w.k_W_mK != null) { k = finite(w.k_W_mK, "wall conductivity", { positive: true }); from = "your own"; }
      else {
        if (T_wall_K == null) throw fail("BAD_INPUT", "U from film coefficients: the wall temperature is needed for a material's conductivity.");
        const m = metalConductivity(w.material, T_wall_K); k = m.k_W_mK; from = `${m.label}, k = ${+k.toFixed(3)} W/(m K) at ${+(T_wall_K - 273.15).toFixed(1)} °C`;
      }
      parts.push({ what: "wall", R_m2K_W: t / k, from });
    }
    const sum = parts.reduce((a, p) => a + p.R_m2K_W, 0);
    return { U_W_m2K: 1 / sum, how: "from film coefficients, fouling and the wall (1/U = sum of the resistances; Lienhard and Lienhard, eqn. 2.36)", parts };
  }
  throw fail("BAD_INPUT", "U: give { value }, { service } or { film }.");
}

/**
 * Minimum wall thickness of a tube or shell under internal pressure (Lamé 1852, § 80): P_kPa the design pressure
 * difference (inside minus outside), D_in_mm the inside diameter, S_MPa the allowable stress (the person's), E the
 * weld joint efficiency (1 for a seamless tube), c_mm a corrosion allowance.
 */
export function wallThickness({ P_kPa, D_in_mm, S_MPa, E = 1, c_mm = 0 } = {}) {
  const P = finite(P_kPa, "Design pressure P_kPa", { min: 0 }) / 1000;   // MPa
  const R = finite(D_in_mm, "Inside diameter D_in_mm", { positive: true }) / 2;
  const S = finite(S_MPa, "Allowable stress S_MPa", { positive: true });
  const e = finite(E, "Joint efficiency E", { positive: true });
  if (e > 1) throw fail("BAD_INPUT", `Joint efficiency E must be at most 1 (got ${E}).`);
  const c = finite(c_mm, "Corrosion allowance c_mm", { min: 0 });
  const A = S * e;
  if (!(P < A)) throw fail("BAD_INPUT", `The pressure (${+(P * 1000).toFixed(1)} kPa) is not below the allowable stress times the joint efficiency (${+(A * 1000).toFixed(1)} kPa): no wall thickness holds it (Lamé 1852, § 80, eqn. 23).`);
  const Ro = R * Math.sqrt((A + P) / (A - P));
  const t = Ro - R;
  return { t_mm: t + c, t_pressure_mm: t, c_mm: c, thin_wall_mm: P * R / A,
    method: "Lamé (1852), § 80, eqns. (22)-(23): thick-walled cylinder, hoop stress at the inner wall equal to S E; plus the corrosion allowance" };
}

// ---------------------------------------------------------------------------------------
// Effectiveness-NTU (Lienhard and Lienhard, eqns. 3.20-3.21 and Table 3.1): NTU from ε and R = Cmin/Cmax

const coth = x => 1 / Math.tanh(x);
/** ε of an arrangement for NTU and R. */
export function effectiveness(arr, NTU, R, shells = 1) {
  if (R < 1e-12) return 1 - Math.exp(-NTU);
  switch (arr) {
    case "counterflow": return Math.abs(1 - R) < 1e-12 ? NTU / (1 + NTU) : (1 - Math.exp(-(1 - R) * NTU)) / (1 - R * Math.exp(-(1 - R) * NTU));
    case "cocurrent": return (1 - Math.exp(-(1 + R) * NTU)) / (1 + R);
    case "shell-and-tube": {
      const s = Math.sqrt(1 + R * R), n = NTU / shells, G = n * s;
      const ep = 2 / ((1 + R) + s * coth(G / 2));
      if (shells === 1) return ep;
      if (Math.abs(1 - R) < 1e-12) return shells * ep / (1 + (shells - 1) * ep);
      const X = Math.pow((1 - ep * R) / (1 - ep), shells);
      return (X - 1) / (X - R);
    }
    case "crossflow-unmixed":
      if (R > 0.3 && NTU > 1) return (1 + 0.44 * (1 - R)) * (1 - Math.pow(0.92 + Math.pow(Math.PI * Math.pow(R, 0.15) * NTU, 1.25), -0.4));
      return 1 - Math.exp((Math.exp(-Math.pow(R, 1.15) * NTU) - 1) / Math.pow(R, 1.15));
    default: throw fail("BAD_INPUT", `Unknown arrangement "${arr}". Known: ${ARRANGEMENTS.join(", ")}.`);
  }
}

/** NTU for ε and R, or null when the arrangement cannot reach ε (the reason is given by the caller). */
export function ntuFor(arr, eps, R, shells = 1) {
  if (!(eps > 0)) return 0;
  if (!(eps < 1)) return null;
  if (R < 1e-12) return -Math.log(1 - eps);
  if (arr === "counterflow") {
    if (Math.abs(1 - R) < 1e-12) return eps / (1 - eps);
    if (eps * R >= 1) return null;
    return Math.log((1 - eps * R) / (1 - eps)) / (1 - R);
  }
  if (arr === "cocurrent") {
    const x = 1 - eps * (1 + R);
    return x > 0 ? -Math.log(x) / (1 + R) : null;
  }
  if (arr === "shell-and-tube") {
    // ε of one shell from the whole (Table 3.1, N shells), then the one-shell, two-tube-pass relation inverted
    let ep;
    if (shells === 1) ep = eps;
    else if (Math.abs(1 - R) < 1e-12) ep = eps / (shells - (shells - 1) * eps);
    else { const X = Math.pow((1 - eps * R) / (1 - eps), 1 / shells); ep = (X - 1) / (X - R); }
    const s = Math.sqrt(1 + R * R), y = (2 / ep - (1 + R)) / s;
    if (!(y > 1)) return null;
    return shells * Math.log((y + 1) / (y - 1)) / s;   // G/2 = arccoth(y), NTU per shell = G / s
  }
  if (arr === "crossflow-unmixed") {
    // the correlations of Table 3.1 are approximate (≃) and not inverted in closed form: bisection on NTU
    let lo = 0, hi = 60;
    if (effectiveness(arr, hi, R) < eps) return null;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (effectiveness(arr, m, R) < eps) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  throw fail("BAD_INPUT", `Unknown arrangement "${arr}". Known: ${ARRANGEMENTS.join(", ")}.`);
}

// ---------------------------------------------------------------------------------------
// The two sides: a process stream (P-H flashes), or a utility

const fmtK = T => `${+(T - 273.15).toFixed(2)} °C`;

/** Water at P: the temperature where its enthalpy is h (kJ/kg), between T0 and T1 (IF97, bisection). */
function waterT(h, P, T0, T1) {
  let lo = Math.min(T0, T1), hi = Math.max(T0, T1);
  for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (steam(m, P).h_kJ_kg < h) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/**
 * The states of one side that were calculated, kept for the one calculation that made the side (its object: nothing outlives it, nothing passes to another
 * exchanger). Where the state after a heat q does not depend on the whole heat Q (no pressure drop; a utility with a given flow), a state serves every duty that is
 * tried. The records used outside their range are noted each time a state is used, as if it had been calculated again.
 */
function remembered(calculate, anyQ) {
  const kept = new Map(), byQ = new Map();
  const get = (q, Q) => {
    let m = kept;
    if (!anyQ) { m = byQ.get(Q); if (!m) byQ.set(Q, m = new Map()); }
    let s = m.get(q);
    if (!s) m.set(q, s = quietly(() => collectExtrapolations(() => calculate(q, Q))));
    if (s.extrapolations.length) noteAgain(s.extrapolations);
    return s.value;
  };
  /** The states known, by heat: [[q, state]]; with a pressure drop those of the duty Q only. */
  get.known = Q => [...(anyQ ? kept : byQ.get(Q) ?? new Map())].map(([q, s]) => [q, s.value]);
  return get;
}

/** A process side: its inlet, its outlet for a heat Q (kW, > 0 out of the hot side, into the cold), and its curve. */
function processSide(sys, s, role) {
  const st = s.stream;
  if (!st || !Array.isArray(st.flows)) throw fail("BAD_INPUT", `The ${role} side: give a stream (CHEPTA.stream) or a utility.`);
  if (!(st.F_kmol_h > 0)) throw fail("BAD_INPUT", `The ${role} side has no flow.`);
  const dP = s.dP_kPa == null ? 0 : finite(s.dP_kPa, `${role} side: dP_kPa`, { min: 0 });
  if (!(st.P_kPa - dP > 0)) throw fail("BAD_INPUT", `The ${role} side: the pressure drop (${dP} kPa) is larger than its inlet pressure (${st.P_kPa} kPa).`);
  const sign = role === "hot" ? -1 : 1;
  const at = remembered((q, Q) => stream(sys, { flow_kmol_h: st.flows, P_kPa: st.P_kPa - dP * (Q > 0 ? q / Q : 0), H_kW: st.H_kW + sign * q }), dP === 0);
  /** The heat of this side's outlet specification, or null when it has none. */
  const ownQ = () => {
    const has = k => s[k] != null;
    const given = ["T_out_K", "VF_out"].filter(has);
    if (given.length > 1) throw fail("BAD_INPUT", `The ${role} side: give T_out_K or VF_out, not both.`);
    if (!given.length) return null;
    const out = stream(sys, { flow_kmol_h: st.flows, P_kPa: st.P_kPa - dP, ...(has("T_out_K") ? { T_K: finite(s.T_out_K, `${role} side: T_out_K`, { positive: true }) } : { VF: finite(s.VF_out, `${role} side: VF_out`, { min: 0 }) }) });
    const q = sign * (out.H_kW - st.H_kW);
    if (!(q > 0)) throw fail("BAD_INPUT", `The ${role} side's outlet (${fmtK(out.T_K)}${out.VF != null ? `, vapour fraction ${+out.VF.toFixed(4)}` : ""}) would ${role === "hot" ? "take heat in" : "give heat out"}: the ${role} stream must ${role === "hot" ? "cool down" : "heat up"}.`);
    return q;
  };
  return { kind: "process", sys, st, at, ownQ, T_in: st.T_K, P_in: st.P_kPa, dP };
}

/** A utility side: { kind: "steam", P_kPa } (condensing, hot only), { kind: "water", T_in_K, T_out_K, P_kPa },
 *  { kind: "fluid", T_K } (constant temperature) or { kind: "fluid", T_in_K, T_out_K, cp_J_kgK }; in rating the water
 *  and the fluid may give flow_kg_h instead of T_out_K (the outlet then follows from the heat). */
function utilitySide(u, role) {
  const kind = u.kind;
  if (kind === "steam") {
    if (role !== "hot") throw fail("BAD_INPUT", "Steam heats: for cooling choose water or a fluid of your own.");
    const P = finite(u.P_kPa, "Steam pressure P_kPa", { positive: true });
    const sat = steamSat({ P_kPa: P });
    return { kind, T: () => sat.T_K, T_in: sat.T_K, P_in: P, flow: Q => Q / sat.hfg_kJ_kg * 3600,
      describe: Q => `saturated steam at ${P} kPa condensing at ${fmtK(sat.T_K)}: ${+(Q / sat.hfg_kJ_kg * 3600).toPrecision(5)} kg/h (latent heat ${+sat.hfg_kJ_kg.toFixed(1)} kJ/kg, IAPWS-IF97)` };
  }
  if (kind === "water" && u.flow_kg_h != null) {
    // a given flow (rating): the outlet follows from the heat, along IAPWS-IF97 at P, below the boiling point
    const P = u.P_kPa == null ? 101.325 : finite(u.P_kPa, "Water pressure P_kPa", { positive: true });
    const Ti = finite(u.T_in_K, "Water inlet T_in_K", { positive: true }), m = finite(u.flow_kg_h, "Water flow flow_kg_h", { positive: true }) / 3600;
    const Tb = steamSat({ P_kPa: P }).T_K;
    if (!(Ti < Tb)) throw fail("BAD_INPUT", `Water at ${P} kPa boils at ${fmtK(Tb)}; its inlet (${fmtK(Ti)}) must be below that: raise its pressure.`);
    const hi = steam(Ti, P).h_kJ_kg, sign = role === "cold" ? 1 : -1;
    const lo = role === "cold" ? Ti : 273.16, top = role === "cold" ? Tb - 1e-6 : Ti;
    const hTop = steam(top, P).h_kJ_kg, hLo = steam(lo, P).h_kJ_kg;
    return { kind, T_in: Ti, P_in: P, flowGiven: true,
      T: remembered(q => {
        const h = hi + sign * q / m;
        if (h > hTop + 1e-9 || h < hLo - 1e-9) throw fail("BAD_INPUT", `The water (${+(m * 3600).toPrecision(5)} kg/h at ${P} kPa) would ${role === "cold" ? "reach its boiling point" : "freeze"} with ${+q.toPrecision(4)} kW: give more water${role === "cold" ? " or a higher pressure" : ""}.`);
        return waterT(h, P, lo, top);
      }, true),
      // the most heat it can take or give: to `T`, the other side's inlet (bounded by boiling or freezing)
      qTo: T => m * Math.abs(steam(Math.min(Math.max(T, lo), top), P).h_kJ_kg - hi),
      flow: () => m * 3600,
      describe: Q => `water at ${P} kPa, ${+(m * 3600).toPrecision(5)} kg/h, from ${fmtK(Ti)} to ${fmtK(waterT(hi + sign * Q / m, P, lo, top))} (IAPWS-IF97)` };
  }
  if (kind === "water") {
    const P = u.P_kPa == null ? 101.325 : finite(u.P_kPa, "Water pressure P_kPa", { positive: true });
    const Ti = finite(u.T_in_K, "Water inlet T_in_K", { positive: true }), To = finite(u.T_out_K, "Water outlet T_out_K", { positive: true });
    if (role === "cold" ? !(To > Ti) : !(To < Ti)) throw fail("BAD_INPUT", `${role === "cold" ? "Cooling" : "Heating"} water must ${role === "cold" ? "warm up" : "cool down"}: inlet ${fmtK(Ti)}, outlet ${fmtK(To)}.`);
    const Tb = steamSat({ P_kPa: P }).T_K;
    if (Math.max(Ti, To) >= Tb) throw fail("BAD_INPUT", `Water at ${P} kPa boils at ${fmtK(Tb)}; its temperatures (${fmtK(Ti)} to ${fmtK(To)}) must stay below that: raise its pressure.`);
    const hi = steam(Ti, P).h_kJ_kg, ho = steam(To, P).h_kJ_kg, dh = Math.abs(ho - hi);
    return { kind, T_in: Ti, P_in: P,
      // the water's temperature after it has exchanged q of Q: linear in enthalpy
      T: (q, Q) => waterT(hi + Math.sign(ho - hi) * dh * (Q > 0 ? q / Q : 0), P, Ti, To),
      flow: Q => Q / dh * 3600,
      describe: Q => `water at ${P} kPa from ${fmtK(Ti)} to ${fmtK(To)}: ${+(Q / dh * 3600).toPrecision(5)} kg/h (IAPWS-IF97)` };
  }
  if (kind === "fluid") {
    if (u.T_K != null) {
      const T = finite(u.T_K, "Utility T_K", { positive: true });
      return { kind, T: () => T, T_in: T, P_in: null, flow: () => null, describe: () => `a fluid of your own at a constant ${fmtK(T)}` };
    }
    if (u.flow_kg_h != null) {
      // a given flow (rating): the outlet follows from the heat, at a constant heat capacity
      const Ti = finite(u.T_in_K, "Utility T_in_K", { positive: true }), cp = finite(u.cp_J_kgK, "Utility heat capacity cp_J_kgK", { positive: true });
      const C = finite(u.flow_kg_h, "Utility flow flow_kg_h", { positive: true }) / 3600 * cp / 1000;   // kW/K
      const sign = role === "cold" ? 1 : -1;
      return { kind, cp, T_in: Ti, P_in: null, flowGiven: true, T: q => Ti + sign * q / C, qTo: T => C * Math.abs(T - Ti), flow: () => C * 3600 * 1000 / cp,
        describe: Q => `a fluid of your own, ${+(C * 3600 * 1000 / cp).toPrecision(5)} kg/h, cp ${cp} J/(kg K), from ${fmtK(Ti)} to ${fmtK(Ti + sign * Q / C)}` };
    }
    const Ti = finite(u.T_in_K, "Utility T_in_K", { positive: true }), To = finite(u.T_out_K, "Utility T_out_K", { positive: true });
    const cp = finite(u.cp_J_kgK, "Utility heat capacity cp_J_kgK", { positive: true });
    if (role === "cold" ? !(To > Ti) : !(To < Ti)) throw fail("BAD_INPUT", `The utility on the ${role} side must ${role === "cold" ? "warm up" : "cool down"}: inlet ${fmtK(Ti)}, outlet ${fmtK(To)}.`);
    const dT = Math.abs(To - Ti);
    return { kind, cp, T_in: Ti, P_in: null, T: (q, Q) => Ti + (To - Ti) * (Q > 0 ? q / Q : 0), flow: Q => Q * 1000 / (cp * dT) * 3600,
      describe: Q => `a fluid of your own from ${fmtK(Ti)} to ${fmtK(To)}, cp ${cp} J/(kg K): ${+(Q * 1000 / (cp * dT) * 3600).toPrecision(5)} kg/h` };
  }
  throw fail("BAD_INPUT", `Unknown utility "${kind}". Known: steam, water, fluid (electric heating needs no exchanger).`);
}

// ---------------------------------------------------------------------------------------

const phaseWord = v => (v <= 1e-9 ? "liquid" : v >= 1 - 1e-9 ? "vapour" : `vapour fraction ${+v.toFixed(4)}`);
const phaseClass = v => (v == null ? null : v <= 1e-9 ? 0 : v >= 1 - 1e-9 ? 2 : 1);

/**
 * The smallest temperature difference along the whole exchanger, not only at the zone boundaries. Lienhard and
 * Lienhard (6th ed., § 3.2, eqn. 3.2) write the heat balance dQ = U ΔT dA at every point of the exchanger, so ΔT > 0
 * must hold at every point, and a part where a side changes phase is an exchanger of its own in series with the rest
 * (p. 115, Fig. 3.11). Between equal heat steps the two curves may cross unseen where one side starts or ends boiling
 * or condensing, because the curves bend there (CHEPTA-Lab's HE5: a pinch at the bubble point of the cold side). So:
 *  1. the zone boundaries (`pts`);
 *  2. in a zone where a process side changes its phase count (liquid / two phases / vapour), the point where it does,
 *     by bisection on the heat to 1e-6 of the duty (the bubble or dew point inside the exchanger, where the
 *     difference has a corner);
 *  3. around the three smallest local minima of 1-2, golden-section search on the heat between the neighbouring
 *     points, to 1e-4 of the duty (a smooth minimum is flat, so its error in ΔT is of second order).
 * DWSIM's "Pinch Point" mode (HeatExchanger.vb, branch windows, commit 1abf72d) checks its MITA at 26 equal heat steps
 * only; this is the same profile, refined. Returns { min, extra } (extra: the points of 2-3, for the cross check).
 */
function profileMinimum(H, C, Q, pts, co) {
  const T = (s, q) => (s.kind === "process" ? s.at(q, Q) : { T_K: s.T(q, Q), VF: null });
  // (each side only when it is asked for: the search for one side's phase change needs nothing of the other)
  const at = q => { const h = () => T(H, q), c = () => T(C, co ? q : Q - q); return { q, get Th() { return h().T_K; }, get Tc() { return c().T_K; }, get hVF() { return h().VF; }, get cVF() { return c().VF; } }; };
  const d = p => p.Th - p.Tc;
  const extra = [];
  // 2. the phase boundaries inside a zone
  for (let k = 0; k + 1 < pts.length; k++) {
    for (const key of ["hVF", "cVF"]) {
      const ca = phaseClass(pts[k][key]), cb = phaseClass(pts[k + 1][key]);
      if (ca == null || cb == null || ca === cb) continue;
      let lo = pts[k], hi = pts[k + 1];
      for (let i = 0; i < 40 && hi.q - lo.q > 1e-6 * Q; i++) {
        const m = at((lo.q + hi.q) / 2);
        if (phaseClass(m[key]) === ca) lo = m; else hi = m;
      }
      extra.push(lo, hi);
    }
  }
  const all = [...pts, ...extra].sort((a, b) => a.q - b.q);
  // 3. golden-section search around the smallest local minima
  const mins = all.map((p, i) => i).filter(i => (i === 0 || d(all[i]) <= d(all[i - 1])) && (i === all.length - 1 || d(all[i]) <= d(all[i + 1])))
    .sort((i, j) => d(all[i]) - d(all[j])).slice(0, 3);
  const g = (Math.sqrt(5) - 1) / 2;
  for (const i of mins) {
    let a = all[Math.max(0, i - 1)].q, b = all[Math.min(all.length - 1, i + 1)].q;
    if (!(b - a > 1e-4 * Q)) continue;
    let x1 = at(b - g * (b - a)), x2 = at(a + g * (b - a));
    for (let it = 0; it < 60 && b - a > 1e-4 * Q; it++) {
      if (d(x1) <= d(x2)) { b = x2.q; x2 = x1; x1 = at(b - g * (b - a)); }
      else { a = x1.q; x1 = x2; x2 = at(a + g * (b - a)); }
    }
    extra.push(x1, x2);
  }
  const min = [...pts, ...extra].reduce((m, p) => (d(p) < d(m) ? p : m));
  return { min: { ...min }, extra };
}

/**
 * Pre-size an exchanger: the duty, the temperature-heat curves of both sides by zones, and with U the area.
 * @param {object} sys   the system of the process streams (any side may be a utility instead, or carry its own `sys`)
 * @param {object} o
 * @param {object} o.hot, o.cold   { stream, T_out_K | VF_out, dP_kPa, sys? } or { utility }
 * @param {number} [o.duty_kW]     the heat exchanged (> 0), instead of an outlet specification
 * @param {number|object} [o.U]    see overallU; without it, no area
 * @param {string} [o.arrangement="counterflow"]  with `shells` for "shell-and-tube" (one shell pass, two tube passes each)
 * @param {number} [o.zones=20]
 * With calculated tubes a flowsheet also gives o.start { dP_kPa, duty_kW } (its last pass: only where the search begins) and o.iterating (a recycle that has not
 * converged yet: ./exchanger-tubes.js).
 */
export function exchangerArea(sys, o = {}) {
  const route = tubeRoute(o.U);
  if (route?.length_m != null) throw fail("BAD_INPUT", "The length follows from the duty. Leave length_m out, or rate the exchanger you have (exchangerRating, or the area A_m2 in a flowsheet).");
  return withDrop(o, route, x => area(sys, x, route));
}

/** With dP: "calculated" the pressure drop in the tubes replaces the one given for that side; else the calculation as it is. */
function withDrop(o, route, run) {
  if (route?.dP !== "calculated") return run(o);
  const s = o[route.side];
  if (!s?.stream) throw fail("BAD_INPUT", `The ${route.side} side is a utility: its pressure drop is shown, but it cannot replace anything. Leave dP: "calculated" out.`);
  return settleDrop(x => { const r = run({ ...o, [route.side]: { ...s, dP_kPa: x } }); return r.finish ? r : { value: r, tubes: r.tubes }; }, s.stream.P_kPa, { start: o.start?.dP_kPa, iterating: o.iterating });
}

function area(sys, o, route, light = false, sides = null) {
  const arr = o.arrangement ?? "counterflow";
  if (!ARRANGEMENTS.includes(arr)) throw fail("BAD_INPUT", `Unknown arrangement "${arr}". Known: ${ARRANGEMENTS.join(", ")}.`);
  const shells = o.shells == null ? 1 : finite(o.shells, "shells", { positive: true });
  if (!Number.isInteger(shells) || shells > 10) throw fail("BAD_INPUT", `shells must be a whole number from 1 to 10 (got ${o.shells}).`);
  const N = o.zones == null ? 20 : finite(o.zones, "zones", { positive: true });
  if (!Number.isInteger(N) || N > 500) throw fail("BAD_INPUT", `zones must be a whole number from 1 to 500 (got ${o.zones}).`);
  const make = (s, role) => {
    if (!s || typeof s !== "object") throw fail("BAD_INPUT", `Give the ${role} side: a process stream or a utility.`);
    // a process side may carry its own system (two streams that never mix need not share components or a method)
    return s.utility ? utilitySide(s.utility, role) : processSide(s.sys ?? sys, s, role);
  };
  const H = sides?.H ?? make(o.hot, "hot"), C = sides?.C ?? make(o.cold, "cold");
  if (H.kind !== "process" && C.kind !== "process" && o.duty_kW == null) throw fail("BAD_INPUT", "With a utility on both sides, give the duty.");
  if ((H.flowGiven || C.flowGiven) && o.duty_kW == null) throw fail("BAD_INPUT", "A utility with a given flow (rating) takes its outlet from the duty: give the duty, or rate the exchanger (exchangerRating, the area).");
  // the heat: given, or from the one process side with an outlet specification
  const own = [H, C].map(s => (s.kind === "process" ? s.ownQ() : null));
  let Q;
  if (o.duty_kW != null) {
    if (own.some(q => q != null)) throw fail("BAD_INPUT", "Give the duty or an outlet of a process stream, not both.");
    Q = finite(o.duty_kW, "duty_kW", { positive: true });
  } else {
    const given = own.filter(q => q != null);
    if (given.length !== 1) throw fail("BAD_INPUT", given.length ? "Give the outlet of one process stream only: the other follows from the energy balance." : "Give the outlet of a process stream (T_out_K or VF_out) or the duty.");
    Q = given[0];
  }
  // the curves: temperature (and vapour fraction) of each side at each zone boundary, by heat exchanged
  const curve = s => Array.from({ length: N + 1 }, (_, k) => {
    const q = Q * k / N;
    if (s.kind === "process") { const st = s.at(q, Q); return { T: st.T_K, VF: st.VF, P: st.P_kPa, st }; }
    return { T: s.T(q, Q), VF: null, P: s.P_in };
  });
  const hc = curve(H), cc = curve(C);
  // pair the two sides along the exchanger: counterflow (and multipass, crossflow, which are corrected from it):
  // the hot side at k meets the cold side that has still to take Q - q; cocurrent: both from their inlets
  const co = arr === "cocurrent";
  const pts = hc.map((p, k) => ({ q: Q * k / N, Th: p.T, Tc: cc[co ? k : N - k].T, hVF: p.VF, cVF: cc[co ? k : N - k].VF }));
  // the temperature difference everywhere along the exchanger, not only at the zone boundaries (decision
  // 2026-11-25-04): the grid, the points where a side starts or ends a phase change between two boundaries (the
  // curves bend there, so a pinch often sits there), and the smallest grid points refined by golden-section search
  // (a search that asks only for the area can leave this out where it cannot find a cross: the hot side falls and the cold side rises along the exchanger,
  // so inside a zone the difference is at least the hot side's low end minus the cold side's high end; a cold side that boils while its pressure falls need
  // not rise: there the whole search is made)
  const rises = !(C.dP > 0) || cc.every(p => phaseClass(p.VF) === 0) || cc.every(p => phaseClass(p.VF) === 2);
  const clear = light && rises && pts.every((p, k) => k === 0 || Math.min(p.Th, pts[k - 1].Th) - Math.max(p.Tc, pts[k - 1].Tc) > 1e-6);
  const along = clear ? { min: pts[0], extra: [] } : profileMinimum(H, C, Q, pts, co);
  {
    // a cross is named at its deepest point (the smallest difference found along the exchanger)
    const p = along.min;
    if (!(p.Th - p.Tc > 1e-6)) {
      const inside = p.q > 1e-9 * Q && p.q < Q * (1 - 1e-9);
      const vf = v => (v == null ? "" : ` (${phaseWord(v)})`);
      throw fail("BAD_INPUT", `Temperature cross: where ${+p.q.toPrecision(4)} kW of ${+Q.toPrecision(4)} kW has left the hot side, the hot side is at ${fmtK(p.Th)}${vf(p.hVF)} and the cold side at ${fmtK(p.Tc)}${vf(p.cVF)}${co ? " (cocurrent)" : ""}${inside ? ", inside the exchanger" : ""}${p.Th - p.Tc < -1e-6 ? ` (the cold side ${+(p.Tc - p.Th).toFixed(2)} K above the hot, the deepest point of the cross)` : ""}. Heat cannot flow there: lower the duty, change an outlet${co ? ", or use counterflow" : ""}.`, { at: p });
    }
  }
  let U = null, how = null, parts = [];
  if (o.U != null && !route) {
    const Twall = (hc.reduce((a, p) => a + p.T, 0) / hc.length + cc.reduce((a, p) => a + p.T, 0) / cc.length) / 2;
    const u = overallU(o.U, { T_wall_K: Twall });
    U = u.U_W_m2K; how = u.how; parts = u.parts;
  }
  // the arrangement's correction, from the terminal temperatures
  let F = 1, linear = true;
  if (!co && arr !== "counterflow") {
    const ThI = hc[0].T, ThO = hc[N].T, TcI = cc[0].T, TcO = cc[N].T;
    const got = correction(arr, shells, ThI, ThO, TcI, TcO), eps = got.eps;
    if (got.F == null) {
      throw fail("BAD_INPUT", `A ${arr === "shell-and-tube" ? `${shells === 1 ? "one-shell" : `${shells}-shell`} exchanger (two tube passes per shell)` : "crossflow exchanger"} cannot reach these temperatures (hot ${fmtK(ThI)} to ${fmtK(ThO)}, cold ${fmtK(TcI)} to ${fmtK(TcO)}): its effectiveness would be ${eps.toFixed(3)}, above what the arrangement can give. ${arr === "shell-and-tube" ? "Put more shells in series, or use counterflow." : "Use counterflow."}`);
    }
    F = got.F;
    // a side whose temperature does not follow its heat in a straight line (it changes phase): the terminal F is an approximation
    const bend = c => c.some((p, k) => Math.abs(p.T - (c[0].T + (c[N].T - c[0].T) * k / N)) > 0.02 * Math.max(1e-9, Math.abs(c[N].T - c[0].T)));
    linear = !(bend(hc) || bend(cc));
  }
  // a calculated tube side: zones are cut where its coefficient jumps (./exchanger-tubes.js)
  const inTubes = route && { S: route.side === "hot" ? H : C, r: route, own: q => (route.side === "hot" || co ? q : Q - q) };
  if (route) {
    const more = cuts(inTubes.S, route, Q, pts.map((p, k) => ({ q: p.q, st: route.side === "hot" ? hc[k].st : cc[co ? k : N - k].st })), inTubes.own);
    for (const q of more) {
      const T = (s, x) => (s.kind === "process" ? s.at(x, Q) : { T_K: s.T(x, Q), VF: null }), h = T(H, q), c = T(C, co ? q : Q - q);
      pts.push({ q, Th: h.T_K, Tc: c.T_K, hVF: h.VF, cVF: c.VF });
    }
    if (more.length) pts.sort((a, b) => a.q - b.q);
  }
  const zones = [];
  let A = 0, UA = 0, tubes = null;
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1], dQ = (b.q - a.q) * 1000;   // W
    const d1 = a.Th - a.Tc, d2 = b.Th - b.Tc;
    const lm = logMean(d1, d2);
    const ua = dQ / lm / F;   // W/K
    UA += ua;
    const dA = U ? ua / U : null;
    if (dA != null) A += dA;
    zones.push({ q0_kW: a.q, q1_kW: b.q, Th0_K: a.Th, Th1_K: b.Th, Tc0_K: a.Tc, Tc1_K: b.Tc, dT_lm_K: lm, UA_W_K: ua, area_m2: dA, hotVF: b.hVF, coldVF: b.cVF });
  }
  const gap = clear ? null : along.min.Th - along.min.Tc;   // the smallest difference, where it was looked for
  if (light && !route) return { area_m2: A, gap };
  if (route) {
    const t = tubeExchanger({ ...inTubes, iterating: o.iterating === true, Q, F, shells: arr === "shell-and-tube" ? shells : 1, arrangement: arr, light,
      zones: zones.map(z => ({ q0: z.q0_kW, q1: z.q1_kW, lm: z.dT_lm_K, Th0: z.Th0_K, Th1: z.Th1_K, Tc0: z.Tc0_K, Tc1: z.Tc1_K })) });
    A = t.area_m2; U = UA / A;
    if (light) return { area_m2: A, gap, tubes: t.tubes };
    zones.forEach((z, k) => { z.U_W_m2K = t.U[k]; z.area_m2 = z.UA_W_K / t.U[k]; });
    tubes = t.report;
    how = tubes.dP_kPa ? "tube side calculated, shell side given" : "both sides given, on the outer surface of the tubes";
    parts = tubes.resistances.map(p => ({ what: p.what, R_m2K_W: p.R_m2K_W, from: p.from }));
  }
  const Fmin = F;
  const dTminZones = Math.min(...pts.map(p => p.Th - p.Tc));
  const at = along.min, dTmin = at.Th - at.Tc;
  const side = (s, c, role) => s.kind === "process"
    ? { kind: "process", T_in_K: c[0].T, T_out_K: c[N].T, P_in_kPa: c[0].P, P_out_kPa: c[N].P, VF_out: c[N].VF, flow_kg_h: s.st.mass_kg_h }
    : { kind: s.kind, T_in_K: c[0].T, T_out_K: c[N].T, P_kPa: s.P_in, flow_kg_h: s.flow(Q), describe: s.describe(Q) };
  const notes = [];
  if (dTminZones - dTmin > 0.01) notes.push(`The smallest temperature difference, ${+dTmin.toFixed(3)} K, lies between the zone boundaries (${+dTminZones.toFixed(3)} K at the boundaries), where ${+at.q.toPrecision(5)} kW has left the hot side${at.hVF != null || at.cVF != null ? ` (hot side ${at.hVF != null ? phaseWord(at.hVF) : "utility"}, cold side ${at.cVF != null ? phaseWord(at.cVF) : "utility"})` : ""}; the area is from the zones.`);
  if (arr === "shell-and-tube" || arr === "crossflow-unmixed") {
    notes.push(`LMTD correction F = ${F.toFixed(3)} for the ${arr === "shell-and-tube" ? `${shells}-shell exchanger` : "crossflow exchanger"}, from the terminal temperatures${linear ? "" : "; a side changes phase, so its temperature is not linear in its heat and F from the terminal temperatures is an approximation"}${F < 0.75 ? ". F is below 0.75: the arrangement is far from counterflow; more shells in series would help" : ""}.`);
  }
  if (U != null && parts.length && !tubes) notes.push(`U = ${U.toPrecision(4)} W/(m² K): ${parts.map(p => `${p.what} ${p.R_m2K_W.toExponential(3)} m² K/W (${p.from})`).join("; ")}.`);
  return {
    duty_kW: Q, arrangement: arr, shells: arr === "shell-and-tube" ? shells : null,
    U_W_m2K: U, U_how: how, U_parts: parts,
    area_m2: U ? A : null, UA_kW_K: UA / 1000, dT_mean_K: Q * 1000 / UA, dT_min_K: dTmin, dT_min_zones_K: dTminZones,
    pinch: { q_kW: at.q, Th_K: at.Th, Tc_K: at.Tc, hot_VF: at.hVF ?? null, cold_VF: at.cVF ?? null, inside: at.q > 1e-9 * Q && at.q < Q * (1 - 1e-9) }, F, F_min: Fmin,
    zones, hot: side(H, hc, "hot"), cold: side(C, cc, "cold"),
    outlets: { hot: H.kind === "process" ? hc[N].st : null, cold: C.kind === "process" ? cc[N].st : null },
    notes: tubes ? [...notes, ...tubes.notes] : notes, ...(tubes ? { tubes } : {}),
  };
}

/** The logarithmic mean of two temperature differences (Lienhard and Lienhard, eqn. 3.13). */
const logMean = (d1, d2) => (Math.abs(d1 - d2) < 1e-9 * Math.max(d1, d2) ? (d1 + d2) / 2 : (d1 - d2) / Math.log(d1 / d2));

/** The arrangement's correction F from the terminal temperatures, with the effectiveness, its NTU and R = Cmin/Cmax; F null where the arrangement cannot reach them. */
function correction(arr, shells, ThI, ThO, TcI, TcO) {
  const dTh = ThI - ThO, dTc = TcO - TcI, big = Math.max(dTh, dTc), small = Math.min(dTh, dTc);
  const R = big > 0 ? Math.max(0, small) / big : 0;
  const eps = big / (ThI - TcI);
  const nArr = ntuFor(arr, eps, R, shells), nCf = ntuFor("counterflow", eps, R);
  return { eps, R, NTU: nArr, F: nArr == null ? null : nArr > 0 ? nCf / nArr : 1 };
}

/** The predictor's own failure: an enthalpy that is not a finite number at a sampled temperature. */
class NonFiniteHeat extends Error {}

/**
 * True when an error thrown while the duty is guessed or checked sends the exchanger to the search: the predictor's own
 * non-finite heat, or a refusal of the solver (a code of ERROR_CODES: a state its flash cannot solve, a record outside
 * its range in the strict mode, a temperature cross). A time limit or a cancellation (OUT_OF_TIME, CANCELLED) and a
 * programming error (any other error, a RangeError without a code included) go on up.
 */
export function predictorFallsBack(e) {
  return e instanceof NonFiniteHeat || (e instanceof CheptaError && ERROR_CODES.includes(e.code));
}

/**
 * The first guess of exchangerApproach's duty (see the file header): the smallest over T in [T_cold,in, T_hot,in − ΔT]
 * of H_hot,in − H_hot(T + ΔT) + H_cold(T) − H_cold,in, at 17 equally spaced temperatures and refined by golden-section
 * search (20 steps, to 1e-5 K) around every sampled valley, the two end intervals included (an end may limit, and a
 * phase boundary makes a corner). hot and cold: { T_K, H_kW }; heatAt(side, T_K) gives that side's enthalpy flow (kW)
 * at its inlet pressure. Returns the duty (kW), or null when the inlets are not more than ΔT apart or the smallest
 * value is not positive. A non-finite enthalpy throws NonFiniteHeat. The caller checks the guess.
 */
export function approachDutyGuess(hot, cold, dT, heatAt) {
  const low = cold.T_K, high = hot.T_K - dT;
  if (!(high > low)) return null;
  const at = T => {
    const q = hot.H_kW - heatAt("hot", T + dT) + heatAt("cold", T) - cold.H_kW;
    if (!Number.isFinite(q)) throw new NonFiniteHeat(`a non-finite heat at ${T} K`);
    return q;
  };
  const steps = 16;
  const Ts = Array.from({ length: steps + 1 }, (_, i) => low + (high - low) * i / steps);
  const vs = Ts.map(at);
  let best = Math.min(...vs);
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i <= steps; i++) {
    if ((i > 0 && vs[i] > vs[i - 1]) || (i < steps && vs[i] > vs[i + 1])) continue;
    let a = Ts[Math.max(0, i - 1)], b = Ts[Math.min(steps, i + 1)];
    let x = b - g * (b - a), y = a + g * (b - a), fx = at(x), fy = at(y);
    for (let k = 0; k < 20 && b - a > 1e-5; k++) {
      if (fx <= fy) { b = y; y = x; fy = fx; x = b - g * (b - a); fx = at(x); }
      else { a = x; x = y; fx = fy; y = a + g * (b - a); fy = at(y); }
    }
    best = Math.min(best, fx, fy);
  }
  return best > 0 ? best : null;
}

/**
 * The exchanger whose smallest temperature difference is dTmin_K, between two process streams: the duty by bisection
 * and the Illinois variant of regula falsi (the smallest difference falls as the duty grows). o: as exchangerArea, with
 * `dTmin_K` instead of an outlet or the duty; each side may carry its own `sys`. A target the arrangement cannot reach
 * (a shell-and-tube or crossflow exchanger stops the duty first) is an error, never a wrong approach.
 * In counterflow with no pressure drop on either side the duty is first guessed (approachDutyGuess) and kept when the
 * full-zone profile meets the approach within 1e-4 dTmin_K; otherwise, or with `predictor: false`, the search below.
 * The result says which: `approach: { predictor: "accepted" | "rejected" | "off" | "not-applicable" }`.
 */
export function exchangerApproach(sys, o = {}) {
  let near = o.start?.duty_kW ?? null;   // the duty found before (with another pressure drop, or in the last pass of a recycle): the next one lies close to it
  return withDrop(o, tubeRoute(o.U), x => { const hx = approach(sys, x, near); near = hx.duty_kW; return hx; });
}

function approach(sys, o, near0 = null) {
  const dT = finite(o.dTmin_K, "dTmin_K", { positive: true });
  const { dTmin_K, predictor, ...rest } = o;
  rest.U = dropGiven(o.U);   // the pressure drop of calculated tubes is settled outside this search
  const H = o.hot, C = o.cold;
  if (!H?.stream || !C?.stream) throw fail("BAD_INPUT", "The minimum approach needs two process streams.");
  const hot = H.stream, cold = C.stream, sh = H.sys ?? sys, sc = C.sys ?? sys;
  const Ph = hot.P_kPa - (H.dP_kPa ?? 0), Pc = cold.P_kPa - (C.dP_kPa ?? 0);
  // the largest duty: each stream brought to the other's inlet temperature
  const qMax = Math.min(hot.H_kW - stream(sh, { flow_kmol_h: hot.flows, T_K: cold.T_K, P_kPa: Ph }).H_kW,
    stream(sc, { flow_kmol_h: cold.flows, T_K: hot.T_K, P_kPa: Pc }).H_kW - cold.H_kW);
  // the first guess (decision 2026-12-01-01): counterflow, no pressure drop (the pressure along a side would depend on
  // the duty guessed). Its samples note no extrapolation; the check notes its own only when it is kept, so a result
  // carries the notes of the calculation it comes from, and a rejected guess leaves the search's path as it was. Only
  // the solver's refusals (codes) and the guess's own non-finite heat send it to the search; a time limit, a
  // cancellation or a programming error goes on up.
  const usePredictor = predictor !== false;
  let used = usePredictor ? "rejected" : "off";
  if ((o.arrangement ?? "counterflow") !== "counterflow" || (H.dP_kPa ?? 0) !== 0 || (C.dP_kPa ?? 0) !== 0) used = "not-applicable";
  else if (usePredictor) {
    try {
      const heatAt = (side, T_K) => (side === "hot" ? stream(sh, { flow_kmol_h: hot.flows, T_K, P_kPa: Ph }) : stream(sc, { flow_kmol_h: cold.flows, T_K, P_kPa: Pc })).H_kW;
      const guess = quietly(() => approachDutyGuess(hot, cold, dT, heatAt));
      if (guess !== null && guess <= qMax) {
        const { value: hx, extrapolations } = quietly(() => collectExtrapolations(() => exchangerArea(sys, { ...rest, duty_kW: guess })));
        if (Math.abs(hx.dT_min_K - dT) <= 1e-4 * dT) {
          noteAgain(extrapolations);
          return { ...hx, approach: { predictor: "accepted" } };
        }
      }
    } catch (e) {
      if (!predictorFallsBack(e)) throw e;
    }
  }
  // 10 zones while searching, to a duty within 1e-5 of the largest; the result is sized with the full zones and reports
  // its own dT_min; a duty the arrangement cannot reach counts as a temperature cross: the search stays below it.
  // Where the full zones find a tighter pinch than the 10 (a condensing hot side against a boiling cold side), the
  // search is repeated with the full zones (CHEPTA-Lab's methanol plant, M4, 2026-11-14: refused at 1.65 K for 2 K)
  const dminWith = zones => q => {
    try { return exchangerArea(sys, { ...rest, duty_kW: q, U: undefined, zones }).dT_min_K; }
    catch (e) { if (e.code === "BAD_INPUT" && /Temperature cross|cannot reach these temperatures/.test(e.message)) return -1; throw e; }
  };
  if (!(dminWith(10)(qMax * 1e-6) > dT)) throw fail("BAD_INPUT", `Heat exchanger: the inlets are ${+(hot.T_K - cold.T_K).toFixed(2)} K apart, not more than the minimum approach of ${dT} K.`);
  // bisection until the upper end has no temperature cross, then the Illinois variant of regula falsi
  const search = (dmin, lo, hi) => {
    if (near0 != null) {
      const a = near0 * 0.998, b = Math.min(near0 * 1.002, hi), low = dmin(a);
      if (low > dT && dmin(b) < dT) { lo = a; hi = b; }
    }
    let flo = dmin(lo) - dT, fhi = dmin(hi) - dT, cross = fhi <= -1 - dT + 1e-12, side = 0;
    for (let i = 0; i < 60 && hi - lo > 1e-5 * qMax; i++) {
      const m = cross ? (lo + hi) / 2 : (lo * fhi - hi * flo) / (fhi - flo);
      const fm = dmin(m) - dT;
      if (Math.abs(fm) < 1e-4 * dT) { lo = hi = m; break; }
      if (fm > 0) { lo = m; flo = fm; if (side === 1) fhi /= 2; side = 1; }
      else { hi = m; fhi = fm; cross = fm <= -1 - dT + 1e-12; if (side === -1) flo /= 2; side = -1; }
    }
    return lo;
  };
  const near = hx => Math.abs(hx.dT_min_K - dT) <= Math.max(0.05, 0.01 * dT);
  // the approach is the smallest difference along the whole exchanger (exchangerArea, profileMinimum), so the 10-zone
  // search and the full-zone result agree; if the full zones still find a tighter pinch, or a cross, at the duty found
  // (a pinch the coarser grid missed), the search is repeated with the full zones (CHEPTA-Lab, M4, 2026-11-14 and
  // 2026-11-25: the plant's streams 20 and 28 ended on a cross at the cold side's bubble point)
  const crossed = e => e.code === "BAD_INPUT" && /^Temperature cross/.test(e.message);
  const solve = zones => {
    try { return exchangerArea(sys, { ...rest, duty_kW: search(dminWith(zones), qMax * 1e-6, qMax) }); }
    catch (e) { if (crossed(e)) return e; throw e; }
  };
  let hx = solve(10);
  const full = o.zones == null ? 20 : o.zones;
  if ((hx instanceof Error || !near(hx)) && full !== 10 && dminWith(full)(qMax * 1e-6) > dT) hx = solve(full);
  if (hx instanceof Error) {
    throw fail("BAD_INPUT", `Heat exchanger: no duty meets the minimum approach of ${dT} K along the whole exchanger with ${full} zones: at the duty the search found, ${hx.message.replace(/^Temperature cross: where/, "the curves cross where")} Give more zones (zones), or a larger minimum approach.`, hx.details);
  }
  if (!near(hx)) {
    const a = o.arrangement ?? "counterflow";
    const arr = a === "shell-and-tube" ? `${o.shells ?? 1}-shell exchanger` : a === "crossflow-unmixed" || a.startsWith("crossflow") ? "crossflow exchanger" : `${a} exchanger`;
    const cure = a === "counterflow" ? "Give a larger minimum approach, or more zones (zones) if the temperature-heat curves bend sharply." : a === "cocurrent" ? "Use counterflow, or give a larger minimum approach." : "Put more shells in series, use counterflow, or give a larger minimum approach.";
    throw fail("BAD_INPUT", `Heat exchanger: a ${arr} reaches its limit at ${+hx.duty_kW.toPrecision(4)} kW, where the smallest temperature difference is still ${+hx.dT_min_K.toFixed(2)} K: it cannot approach ${dT} K. ${cure}`);
  }
  return { ...hx, approach: { predictor: used } };
}

/** A first guess of U for a rating, W/(m² K): only where the search begins. A tube side still to be calculated counts as good as the shell side. */
function firstU(U, route, T_wall_K) {
  if (route) return 1 / (2 / route.shell.h + route.dirtIn.R + route.dirtOut.R);
  return quietly(() => overallU(U, { T_wall_K })).U_W_m2K;
}

/** Bisection while the upper end has no area, then the Illinois variant of regula falsi: f(q), the area needed less the area there is; flo < 0. */
function illinois(f, lo, hi, flo, fhi, within) {
  for (let i = 0, side = 0; i < 100 && hi - lo > within.q; i++) {
    const inf = !Number.isFinite(fhi);
    const m = inf ? (lo + hi) / 2 : (lo * fhi - hi * flo) / (fhi - flo);
    const fm = f(m);
    if (Math.abs(fm) < within.f) return m;
    if (fm < 0) { lo = m; flo = fm; if (side === 1 && !inf) fhi /= 2; side = 1; }
    else { hi = m; fhi = fm; if (side === -1) flo /= 2; side = -1; }
  }
  return (lo + hi) / 2;
}

/**
 * The duty at which the area needed is the area A: a bracketed search that asks for few full calculations. `needed(q)`, the area at a duty with all its flashes, alone
 * decides (needed.gap: the smallest temperature difference there, where it was looked for); where to try next comes from a rough area, from the temperatures
 * already calculated on both sides (straight lines between them) and the ratio of the needed to the rough area at the last trials. The needed area grows with the duty, so every trial closes the bracket from one side; a guess outside the bracket,
 * or one after a trial that did not come much closer, is replaced by the middle of the bracket. Ends when the area is met within 1e-7 or the bracket is
 * 1e-7 of the largest duty. start: a duty to begin with (a last pass); it changes the number of trials, not the answer beyond these limits.
 * ends: the heat at which each side has the other's inlet temperature. → kW (where the area has no value just above, as at a pinch: the largest duty found
 * that works), or null when even the smallest duty needs more than A.
 */
function ratedDuty({ H, C, N, arr, shells, A, qMax, needed, start, U, ends }) {
  const co = arr === "cocurrent", tol = 1e-7 * qMax;
  /** A side's temperature by the heat it has exchanged, from what is known of it. */
  const line = (S, end, Tend, Q) => {
    const source = S.kind === "process" ? S.at : S.T;
    if (!source.known) return q => S.T(q, Q);
    const pts = [[0, S.T_in], ...source.known(Q).filter(([q]) => q > 0 && q < end).map(([q, s]) => [q, s.T_K ?? s]), [end, Tend]].sort((a, b) => a[0] - b[0]);
    return q => {
      let i = 1, j = pts.length - 1;
      while (i < j) { const m = (i + j) >> 1; if (pts[m][0] < q) i = m + 1; else j = m; }
      const [q0, T0] = pts[i - 1], [q1, T1] = pts[i];
      return q1 > q0 ? T0 + (T1 - T0) * (q - q0) / (q1 - q0) : T1;
    };
  };
  let hot, cold;
  const learn = Q => { hot = line(H, ends.H, C.T_in, Q); cold = line(C, ends.C, H.T_in, Q); };
  const rough = Q => {
    const Th = [], Tc = [];
    for (let k = 0; k <= N; k++) { Th.push(hot(Q * k / N)); Tc.push(cold(Q * k / N)); }
    let UA = 0;
    for (let k = 0; k < N; k++) {
      const d1 = Th[k] - Tc[co ? k : N - k], d2 = Th[k + 1] - Tc[co ? k + 1 : N - k - 1];
      if (!(d1 > 0 && d2 > 0)) return Infinity;
      UA += Q * 1000 / N / logMean(d1, d2);
    }
    const F = co || arr === "counterflow" ? 1 : correction(arr, shells, Th[0], Th[N], Tc[0], Tc[N]).F;
    return F > 0 ? UA / F : Infinity;
  };
  let lo = qMax * 1e-7, hi = qMax * (1 - 1e-9), below = false, above = false;   // below: lo was tried; above: hi was, and has an area
  // the needed over the rough area at the last trials: [q, ln ratio]
  let ratios = [];
  const guess = () => {
    const ln = q => {
      if (!ratios.length) return -Math.log(U());
      const [b, a] = ratios;
      return !a || Math.abs(b[0] - a[0]) < 1e-9 * qMax ? b[1] : b[1] + Math.max(-0.7, Math.min(0.7, (b[1] - a[1]) * (q - b[0]) / (b[0] - a[0])));
    };
    const f = q => rough(q) * Math.exp(ln(q)) - A, flo = f(lo), fhi = f(hi);
    return !(flo < 0) ? lo : illinois(f, lo, hi, flo, fhi, { q: 1e-10 * qMax, f: 1e-10 * A });
  };
  learn(null);
  const taught = (q, a) => {
    learn(q);
    const r = rough(q);
    if (Number.isFinite(a) && Number.isFinite(r)) ratios = [[q, Math.log(a / r)], ...ratios.slice(0, 1)];
  };
  // crossflow: the correlation of the book jumps where NTU passes 1, so close to there more than one duty can need the same area (at a large NTU the area even falls).
  // Which one is taken must not depend on where the search begins: always from the whole range, without a start and without a bracket; close to the jump, at a large
  // NTU, or where that does not come closer, the plain search on the needed area itself (the search of before decision 2026-12-30-10, trial by trial)
  if (arr === "crossflow-unmixed") {
    for (let i = 0, last = Infinity; i < 6; i++) {
      const q = guess(), a = needed(q), off = Math.abs(a - A);
      if (off < 1e-7 * A) {
        const { NTU, R } = correction(arr, shells, hot(0), hot(q), cold(0), cold(q));
        if (NTU < 3 && (R < 0.29 || NTU < 0.9 || NTU > 1.1)) return q;   // (above R = 0.3 one effectiveness can have two NTU, between 0.96 and 1.04)
        break;
      }
      if (!(off < last / 4)) break;
      last = off;
      taught(q, a);
    }
    const f = q => needed(q) - A, flo = f(lo);
    return flo < 0 ? illinois(f, lo, hi, flo, f(hi), { q: tol, f: 1e-7 * A }) : null;
  }
  // gap: the smallest temperature difference along the exchanger at the two ends of the bracket, where it is known (below zero: the curves cross)
  let q = start > lo && start < hi ? start : guess(), last = Infinity, gap = { lo: null, hi: null }, shut = false, width = Infinity;
  for (let i = 0; i < 100; i++) {
    const a = needed(q), off = Math.abs(a - A);
    if (off < 1e-7 * A) return q;
    if (a < A) { lo = q; below = true; gap.lo = needed.gap; } else { hi = q; above = Number.isFinite(a); gap.hi = above ? null : needed.gap; }
    if (!(hi - lo > tol)) break;
    taught(q, a);
    let next = off < last / 4 || i === 0 ? guess() : NaN;
    // the curves meet inside the exchanger before it needs so much area: then where they meet is searched for, by the smallest difference (every second step halves)
    if (shut && !(hi - next > 0.4 * tol)) next = gap.lo > 0 && gap.hi < 0 && hi - lo < 0.6 * width ? lo + (hi - lo) * gap.lo / (gap.lo - gap.hi) : NaN;
    if (!(next === next)) next = (lo + hi) / 2;
    if (!above && hi - next < 0.4 * tol) shut = true;
    last = off; width = hi - lo;
    // a trial as close as the limit to an end of the bracket goes just beyond it, so that the bracket closes
    q = Math.min(Math.max(next, lo + 0.4 * tol), hi - 0.4 * tol);
  }
  return below || needed(lo) < A ? (above ? (lo + hi) / 2 : lo) : null;
}

/**
 * Rate an exchanger (proposal 0013, step 8): given its area, U and arrangement, the duty and the outlets of both sides.
 * o: as exchangerArea, with `area_m2` and `U`, and no outlet specification or duty on either side (a water or fluid
 * utility gives its flow, flow_kg_h; steam and a constant-temperature fluid need nothing more). The duty is found by
 * a bracketed search (ratedDuty) on the required area, which grows with the duty and has no bound
 * as the duty reaches its largest value (a pinch at an end, or an arrangement at its limit); a duty with a temperature
 * cross counts as too large.
 * @returns the exchangerArea result at that duty, with `rating: { area_m2, duty_max_kW, effectiveness }`
 */
export function exchangerRating(sys, o = {}) {
  const route = tubeRoute(o.U);
  if (!route) return rating(sys, o, null);
  if (route.length_m == null) throw fail("BAD_INPUT", "To rate an exchanger give the length of its tubes (tubes.length_m).");
  const A = tubesArea(route, (o.arrangement === "shell-and-tube" ? o.shells : null) ?? 1);
  if (o.area_m2 != null && !(Math.abs(o.area_m2 / A - 1) <= 1e-3)) throw fail("BAD_INPUT", `The tubes have an outer surface of ${+A.toPrecision(6)} m², not ${o.area_m2} m²: give the area of the tubes, or leave it out.`);
  let near = o.start?.duty_kW ?? null;   // as in exchangerApproach
  // while the pressure drop in the tubes is being settled only the duty and the drop are calculated, and the other side, which stays the same, keeps its states
  const other = {}, settling = route.dP === "calculated";
  return withDrop({ ...o, area_m2: A }, route, x => { const r = rating(sys, x, route, near, settling ? { other } : null); near = r.duty_kW; return r; });
}

/** settling: { other }, the side out of the tubes, kept from one pressure drop to the next → { duty_kW, tubes: { dP_kPa, passing }, finish() → the whole result }. */
function rating(sys, o, route, near = null, settling = null) {
  const A = finite(o.area_m2, "area_m2", { positive: true });
  if (o.U == null) throw fail("BAD_INPUT", "Rating needs U: a service, film coefficients or a value.");
  if (o.duty_kW != null) throw fail("BAD_INPUT", "Rating finds the duty from the area: leave the duty out.");
  for (const role of ["hot", "cold"]) {
    const sd = o[role];
    if (!sd || typeof sd !== "object") throw fail("BAD_INPUT", `Give the ${role} side: a process stream or a utility.`);
    if (sd.T_out_K != null || sd.VF_out != null) throw fail("BAD_INPUT", `Rating finds the outlets: leave out the ${role} side's outlet (T_out_K or VF_out).`);
    if (sd.utility && ["water", "fluid"].includes(sd.utility.kind) && sd.utility.T_K == null && sd.utility.flow_kg_h == null) {
      throw fail("BAD_INPUT", `In rating the ${sd.utility.kind === "water" ? "water" : "fluid"} on the ${role} side gives its flow (flow_kg_h) instead of its outlet temperature: the outlet follows from the heat.`);
    }
  }
  const { area_m2, ...rest } = o;
  // the largest duty: each side brought to the other's inlet temperature (a constant-temperature utility sets no bound)
  const sideOf = (sd, role) => (sd.utility ? utilitySide(sd.utility, role) : processSide(sd.sys ?? sys, sd, role));
  const sideKept = role => (settling && role === route.other ? settling.other.side ??= sideOf(o[role], role) : sideOf(o[role], role));
  const H = sideKept("hot"), C = sideKept("cold");
  if (!(H.T_in > C.T_in)) throw fail("BAD_INPUT", `The hot side (${fmtK(H.T_in)}) must enter hotter than the cold side (${fmtK(C.T_in)}).`);
  const bound = (s, role, Tother) => {
    if (s.kind === "process") {
      const P = s.st.P_kPa - (s.dP ?? 0);
      const to = stream(role === "hot" ? o.hot.sys ?? sys : o.cold.sys ?? sys, { flow_kmol_h: s.st.flows, T_K: Tother, P_kPa: P });
      return Math.abs(to.H_kW - s.st.H_kW);
    }
    return s.qTo ? s.qTo(Tother) : Infinity;
  };
  const bounds = [bound(H, "hot", C.T_in), bound(C, "cold", H.T_in)], qMax = Math.min(...bounds);
  if (!Number.isFinite(qMax)) throw fail("BAD_INPUT", "With a constant-temperature utility on both sides the duty has no bound: give a process stream or a utility with a flow.");
  // (a duty that is only tried may make the fluid in the tubes boil: refused at the duty found, not on the way; what it uses outside a record's range is no part of the answer)
  const N = route ? o.zones ?? 20 : 10, arr = o.arrangement ?? "counterflow", shells = o.shells ?? 1;
  let tried = null;
  const needed = q => {
    needed.gap = null;
    try { tried = { q, ...quietly(() => area(sys, { ...rest, duty_kW: q, zones: N, ...(route ? { iterating: true } : {}) }, route, true, { H, C })) }; needed.gap = tried.gap; return tried.area_m2; }
    catch (e) { needed.gap = e.details?.at ? e.details.at.Th - e.details.at.Tc : null; if (e.code === "BAD_INPUT" && /Temperature cross|cannot reach these temperatures|would (reach its boiling point|freeze)/.test(e.message)) return Infinity; throw e; }
  };
  const q = ratedDuty({ H, C, N, arr, shells, A, qMax, needed, start: near, U: () => firstU(o.U, route, (H.T_in + C.T_in) / 2), ends: { H: bounds[0], C: bounds[1] } });
  if (q == null) throw fail("BAD_INPUT", `Heat exchanger: even a very small duty needs more than ${A} m²: check U and the inlets.`);
  const finish = () => {
    const hx = area(sys, { ...rest, duty_kW: q }, route, false, { H, C });
    const summary = `Rated: ${A} m² with U = ${+hx.U_W_m2K.toPrecision(4)} W/(m² K) transfers ${+q.toPrecision(5)} kW, ${+(100 * q / qMax).toFixed(1)} % of the most these inlets allow (${+qMax.toPrecision(5)} kW).`;
    const notes = [];
    if (Math.abs(hx.area_m2 / A - 1) > 2e-3) notes.push(`With all ${o.zones ?? 20} zones the area at this duty is ${+hx.area_m2.toPrecision(5)} m² (the search used 10).`);
    // the area is the one given, also for the price; the area of all zones at this duty can be far from it where the streams almost touch (the note says it)
    return { ...hx, area_m2: A, notes: [...notes, ...hx.notes], rating: { area_m2: A, area_at_duty_m2: hx.area_m2, duty_max_kW: qMax, effectiveness: q / qMax, summary } };
  };
  if (!settling) return finish();
  if (tried?.q !== q) needed(q);
  // (a state that is only let pass on the way through a recycle is refused by the whole result)
  return tried?.q === q && (o.iterating || !tried.tubes.passing) ? { duty_kW: q, tubes: tried.tubes, finish } : finish();
}
