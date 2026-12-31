/**
 * The inside of an exchanger's tubes (layer 4; proposal 0031, Part B, step B1): the heat transfer coefficient and the
 * pressure drop of one fluid, one phase, in round tubes.
 *
 *   CHEPTA.tubeSide(sys, {
 *     stream,                                    // a process stream of one phase, at the mean state of the tubes (or of a zone)
 *     tubes: { D_i_m: 0.0157, D_o_m: 0.01905, length_m: 4.88, per_pass: 120, passes: 2, roughness_m: 1.5e-6 },
 *     T_wall_K: 340,                             // the inner surface; without it no correction for the wall
 *     properties: { k_W_mK, mu_Pa_s, cp_J_kgK, rho_kg_m3, mu_wall_Pa_s },   // your own values, in place of the records
 *   }) → { h_W_m2K, Nu, Re, Pr, regime, f_darcy, velocity_m_s, dP_kPa: { friction, returns, total }, wall, properties,
 *          if_flow_doubled, explanation, notes, warnings, extrapolations }
 *
 * In place of the stream, fluid: { T_K, mass_kg_h } with all of its properties given: a liquid that is not one of CHEPTA's components.
 *
 * Equations (J. H. Lienhard V, J. H. Lienhard IV, A Heat Transfer Textbook, 6th ed., version 6.00 (2024), free from
 * https://ahtt.mit.edu/; the printed page numbers):
 *  - turbulent, 2300 <= Re <= 5e6 and 0.6 <= Pr <= 1e5: Gnielinski, eqn. (7.41), p. 369, with Filonenko's friction factor of a
 *    smooth tube, eqn. (7.42): "more than 90% of the liquid data examined to within ±20%". Wall roughness is not credited to h;
 *  - laminar, Re < 2300: the mean over one pass of a developed flow that starts to be heated, wall at one temperature, eqn.
 *    (7.29), p. 362, with the Graetz number Re Pr D/L, eqn. (7.26); long tubes: 3.657;
 *  - properties that change towards the wall, turbulent: liquids eqn. (7.44), gases (7.45), and for the friction (7.46) and
 *    (7.47), p. 371. The book gives none for laminar flow, so none is applied there;
 *  - conductivity of a gas mixture: Mason and Saxena, eqn. (11.119c), p. 697.
 * Friction: Darcy with the Pipe's friction factor (64/Re, Churchill between Re 2000 and 3500, Colebrook above; src/units/pipe.js), and one
 * return bend per pass after the first, Leq/D = 50 (DOE-HDBK-1012/3-92, module HT-03, Table 1, p. 34). Nozzles and channels are not counted.
 * Conductivity of a liquid mixture: src/thermo/liquid-conductivity.js. Usual velocities: VELOCITY below.
 * Units: m, K, kPa, W, J, kg, s.
 */
import { fail } from "../util/errors.js";
import { collectExtrapolations, noteExtrapolation, quietly } from "../util/ranges.js";
import { pure } from "../thermo/pure.js";
import { stream as makeStream } from "../stream/stream.js";
import { liLiquidConductivity, LIQUID_CONDUCTIVITY_ERROR, LI_SOURCE } from "../thermo/liquid-conductivity.js";
import { liquidViscosityOf } from "../thermo/liquid-viscosity.js";
import { HOW } from "../thermo/electrolyte/solution.js";
import { frictionFactor, phaseProps, saltyViscosity, solutionWarnings, mixtureConductivity, FITTINGS, RE_LAMINAR, RE_TURBULENT } from "./flow-properties.js";

/** Where the heat transfer changes from the laminar equation to Gnielinski's (its stated range, eqn. 7.41). */
export const RE_GNIELINSKI = 2300;
/**
 * Usual velocities in tubes, m/s. Liquids, least: the design procedure of NPTEL, Chemical Engineering Design II, module 1, step 6, p. 14
 * ("If u < 1 m/s", change the passes; CC BY-NC-SA, https://archive.nptel.ac.in/content/storage2/courses/103103027/pdf/mod1.pdf).
 * Water, most: 9.5 ft/s, the highest design velocity for fresh water (stainless steel) of Table 3-12, p. 3-36, of U.S. Army TM 5-811-6, Electric
 * Power Plant Design (1984; "public property and not subject to copyright"); its text (p. 3-35): 6 to 9 ft/s, faster water erodes the tubes at
 * their entrances. Copper alloys: 7 to 9 ft/s. No open source was found for the highest velocity of other liquids, nor for gases.
 */
export const VELOCITY = Object.freeze({ liquid_least: 1, water_most: +(9.5 * 0.3048).toFixed(2) });
/** Above this pressure the low-pressure gas records are said to be uncertain (proposal 0031, Part B). */
const P_LOW_kPa = 1000;
/** A dissolved component without a record is left out of a liquid's properties up to this mass fraction (this project's choice). */
const TRACE = 0.01;
const SOURCES = ["lienhard-ahtt-6"];
const g3 = v => String(+v.toPrecision(3));
const g4 = v => String(+v.toPrecision(4));
const celsius = T => `${+(T - 273.15).toFixed(1)} °C`;

/** Filonenko's friction factor of a smooth tube, eqn. (7.42). */
export const filonenko = Re => 1 / (1.82 * Math.log10(Re) - 1.64) ** 2;
/** Gnielinski's Nusselt number, eqn. (7.41). */
export const gnielinski = (Re, Pr) => {
  const f8 = filonenko(Re) / 8;
  return f8 * (Re - 1000) * Pr / (1 + 12.7 * Math.sqrt(f8) * (Pr ** (2 / 3) - 1));
};
/** The mean Nusselt number over a length with the Graetz number Gz, laminar, eqn. (7.29). */
export const laminarNusselt = Gz => 3.657 / Math.tanh(2.264 * Gz ** (-1 / 3) + 1.7 * Gz ** (-2 / 3)) + 0.0499 * Gz * Math.tanh(1 / Gz);

/** A value held inside lo..hi, with a note (refused in the strict range mode) when it lies outside. */
function held(value, lo, hi, property) {
  if (value >= lo && value <= hi) return value;
  noteExtrapolation({ component: null, property, lo, hi, value, unit: "", how: "the correction is held at the end of its range" });
  return Math.min(Math.max(value, lo), hi);
}

/**
 * The numbers alone: one tube, dimensionless. muRatio = mu_bulk/mu_wall (liquids), TRatio = T_bulk/T_wall (gases), null without a wall
 * temperature; hotWall: the wall is hotter than the fluid. → { Nu, regime, f, fRegime, wallNu, wallF }
 */
export function tubeFilm({ Re, Pr, D_L, relRough = 0, gas, muRatio = null, TRatio = null, hotWall = false }) {
  const fr = frictionFactor(Re, relRough);
  if (Re < RE_GNIELINSKI) return { Nu: laminarNusselt(Re * Pr * D_L), regime: "laminar", f: fr.f, fRegime: fr.regime, wallNu: 1, wallF: 1 };
  if (Re > 5e6) noteExtrapolation({ component: null, property: "Reynolds number of Gnielinski's equation", lo: RE_GNIELINSKI, hi: 5e6, value: Re, unit: "", how: "the equation is used beyond its range" });
  if (Pr < 0.6 || Pr > 1e5) noteExtrapolation({ component: null, property: "Prandtl number of Gnielinski's equation", lo: 0.6, hi: 1e5, value: Pr, unit: "", how: "the equation is used beyond its range" });
  let wallNu = 1, wallF = 1;
  if (gas && TRatio != null) {
    if (hotWall) wallNu = held(TRatio, 0.27, 2.7, "Bulk over wall temperature, for the heat transfer") ** 0.47;   // (7.45)
    wallF = held(TRatio, 0.14, 3.3, "Bulk over wall temperature, for the friction") ** 0.23;                      // (7.47)
  } else if (!gas && muRatio != null) {
    wallNu = held(muRatio, 0.025, 12.5, "Bulk over wall viscosity, for the heat transfer") ** (hotWall ? 0.11 : 0.25);   // (7.44)
    const r = held(muRatio, 0.5, 3, "Bulk over wall viscosity, for the friction");                                       // (7.46)
    wallF = hotWall ? (7 - r) / 6 : r ** -0.24;
  }
  return { Nu: gnielinski(Re, Pr) * wallNu, regime: Re <= RE_TURBULENT ? "transition" : "turbulent", f: fr.f * wallF, fRegime: fr.regime, wallNu, wallF };
}

const num = (v, what, { min = null } = {}) => {
  const x = Number(v);
  if (v === "" || v === null || typeof v === "boolean" || !Number.isFinite(x) || (min == null ? !(x > 0) : x < min)) {
    throw fail("BAD_INPUT", `Tube side: ${what} must be ${min == null ? "a positive number" : `a number of at least ${min}`} (got ${JSON.stringify(v)}).`);
  }
  return x;
};
const known = (o, keys, what) => {
  const bad = Object.keys(o).filter(k => !keys.includes(k));
  if (bad.length) throw fail("BAD_INPUT", `Tube side: ${what}: unknown ${bad.map(k => `"${k}"`).join(", ")}. Known: ${keys.join(", ")}.`);
};
const TUBE_KEYS = ["D_i_m", "D_o_m", "length_m", "per_pass", "passes", "roughness_m"];
const PROPERTY_KEYS = ["k_W_mK", "mu_Pa_s", "cp_J_kgK", "rho_kg_m3", "mu_wall_Pa_s"];

export function checkTubes(t) {
  if (!t || typeof t !== "object") throw fail("BAD_INPUT", "Tube side: give the tubes: { D_i_m, length_m, per_pass, passes, roughness_m }.");
  known(t, TUBE_KEYS, "tubes");
  const whole = (v, what) => { const n = num(v, what); if (!Number.isInteger(n)) throw fail("BAD_INPUT", `Tube side: ${what} must be a whole number (got ${v}).`); return n; };
  const c = { D: num(t.D_i_m, "the inner diameter tubes.D_i_m"), Do: t.D_o_m == null ? null : num(t.D_o_m, "the outer diameter tubes.D_o_m"),
    L: num(t.length_m, "the length of one pass tubes.length_m"), n: whole(t.per_pass, "the number of tubes in one pass tubes.per_pass"),
    passes: t.passes == null ? 1 : whole(t.passes, "tubes.passes"), eps: t.roughness_m == null ? 0 : num(t.roughness_m, "tubes.roughness_m", { min: 0 }) };
  if (c.Do != null && !(c.Do > c.D)) throw fail("BAD_INPUT", `Tube side: the outer diameter (${c.Do} m) must be larger than the inner one (${c.D} m).`);
  if (c.eps >= c.D / 2) throw fail("BAD_INPUT", `Tube side: the roughness (${c.eps} m) must be much smaller than the diameter (${c.D} m).`);
  return c;
}

/** The stream's one phase, or a refusal that says why. */
export function onePhase(s) {
  const ps = s.phases.filter(p => p.fraction > 1e-12);
  if (ps.some(p => p.type === "solid")) throw fail("NOT_AVAILABLE", "Tube side: the stream carries a solid; heat transfer to a slurry is not modelled.", { reason: "SOLID_TUBE_SIDE" });
  const V = ps.some(p => p.type === "vapour"), L = ps.filter(p => p.type === "liquid").length;
  if (V && L) throw fail("NOT_AVAILABLE", `Tube side: the stream is part vapour, part liquid (vapour fraction ${g3(s.VF)}) at ${celsius(s.T_K)}: boiling and condensing in tubes follow other laws, which are not in CHEPTA. Give your own coefficient for this side.`, { reason: "TWO_PHASE_TUBE_SIDE" });
  if (L > 1) throw fail("NOT_AVAILABLE", "Tube side: the stream is two liquids; only one phase is modelled. Give your own coefficient for this side.", { reason: "TWO_PHASE_TUBE_SIDE" });
  return ps[0];
}

/** The composition of a liquid without the traces that have no record, and their names; more than a trace is refused. */
function liquidParts(sys, x, T, needed) {
  const M = x.reduce((a, xi, i) => a + xi * sys.MW[i], 0), left = [];
  const y = x.map((xi, i) => {
    if (!(xi > 0)) return 0;
    const c = pure(sys.ids[i], { userData: sys.userData });
    try { for (const p of needed) c.property(p, T); return xi; } catch (e) {
      const w = xi * sys.MW[i] / M;
      if (w <= TRACE) { if (w > 1e-9) left.push(c.name); return 0; }
      e.message = `Tube side: ${c.name} is ${g3(100 * w)} % of the liquid's mass and has no value for a property needed here: ${e.message} Give your own properties of the mixture: ${needed.map(p => NAME_OF[p]).join(", ")}.`;
      throw e;
    }
  });
  const sum = y.reduce((a, v) => a + v, 0);
  if (!(sum > 0)) throw fail("MISSING_DATA", "Tube side: no component of the liquid has the property records needed; give your own properties.");
  return { x: y.map(v => v / sum), left };
}
const NAME_OF = { liquidDensity: "rho_kg_m3", liquidViscosity: "mu_Pa_s", liquidThermalConductivity: "k_W_mK" };

/** The same for water with salts, acids or caustic (src/thermo/electrolyte/solution.js); your own values win. */
function saltSolution(sys, s, x, own, salty, warnings, M) {
  const how = {}, pick = (key, v, words) => { how[key] = own[key] != null ? "your own value" : words; return own[key] ?? v; };
  const h = t => sys.phase("liquid", t, s.P_kPa, x).h_J_mol;
  const rho = pick("rho_kg_m3", salty.rho, HOW.density), mu = pick("mu_Pa_s", salty.mu, HOW.viscosity), k = pick("k_W_mK", salty.k, HOW.conductivity);
  const cp = pick("cp_J_kgK", own.cp_J_kgK ?? (h(s.T_K + 0.5) - h(s.T_K - 0.5)) / M, "the property method: the change of the enthalpy with temperature");
  warnings.push(...solutionWarnings(salty.notes, [["rho", "rho_kg_m3"], ["mu", "mu_Pa_s"], ["k", "k_W_mK"]].filter(([, key]) => own[key] == null).map(([u]) => u)));
  return { gas: false, rho, mu, cp, k, x, n: x.filter(v => v > 0).length, how, found: own.mu_Pa_s == null ? saltyViscosity(salty) : null };
}

/** Density, viscosity, heat capacity and conductivity of the phase at the stream's state, each with how it was found. */
export function fluidProperties(sys, s, ph, own, warnings) {
  const gas = ph.type === "vapour", T = s.T_K, P = s.P_kPa, how = {};
  let x = ph.composition;
  const M = x.reduce((a, xi, i) => a + xi * sys.MW[i], 0) / 1000;   // kg/mol
  if (!gas) {
    const salty = [own.rho_kg_m3, own.mu_Pa_s, own.k_W_mK].some(v => v == null) ? sys.solution?.(T, x) : null;
    if (salty) return saltSolution(sys, s, x, own, salty, warnings, M);
    const needed = [...(own.rho_kg_m3 == null ? ["liquidDensity"] : []), ...(own.mu_Pa_s == null ? ["liquidViscosity"] : []), ...(own.k_W_mK == null ? ["liquidThermalConductivity"] : [])];
    if (own.k_W_mK == null && x.filter(v => v > 0).length > 1 && !needed.includes("liquidDensity")) needed.push("liquidDensity");
    const r = needed.length ? liquidParts(sys, x, T, needed) : { x, left: [] };
    if (r.left.length) warnings.push({ code: "TRACE_LEFT_OUT", message: `${r.left.join(", ")}: no value of a property needed here, and at most ${100 * TRACE} % of the mass each. Left out of the liquid's properties.` });
    x = r.x;
  }
  const n = x.filter(v => v > 0).length, get = (i, name) => pure(sys.ids[i], { userData: sys.userData }).property(name, T);
  let found = null, rho = own.rho_kg_m3, mu = own.mu_Pa_s, k = own.k_W_mK, cp = own.cp_J_kgK;
  for (const [key, v] of [["rho_kg_m3", rho], ["mu_Pa_s", mu], ["cp_J_kgK", cp], ["k_W_mK", k]]) if (v != null) how[key] = "your own value";
  if (rho == null || mu == null) {
    // with your own density the records' one is not needed: a liquid's viscosity alone, or a gas's
    const p = rho != null && !gas ? { viscosity: liquidViscosityOf(sys, x, T, "Tube side") } : phaseProps(sys, ph.type, x, T, P, mu ?? null, "Tube side");
    if (rho == null) { rho = p.rho; how.rho_kg_m3 = gas ? "the property method" : n > 1 ? "the pure liquids' volumes added" : "the component's record"; }
    if (mu == null) { found = p.viscosity ?? null; mu = found?.mu ?? p.mu; how.mu_Pa_s = found?.how ?? (n < 2 ? "the component's record" : "Wilke's rule"); }
  }
  if (cp == null) {
    const h = t => sys.phase(gas ? "vapour" : "liquid", t, P, ph.composition).h_J_mol;
    cp = (h(T + 0.5) - h(T - 0.5)) / M; how.cp_J_kgK = "the property method: the change of the enthalpy with temperature";
  }
  if (k == null) {
    const ks = x.map((xi, i) => (xi > 0 ? get(i, gas ? "vapourThermalConductivity" : "liquidThermalConductivity") : 1));
    if (n < 2) { k = ks[x.findIndex(v => v > 0)]; how.k_W_mK = "the component's record"; }
    else if (gas) { k = mixtureConductivity(x, ks, x.map((xi, i) => (xi > 0 ? get(i, "vapourViscosity") : 1)), sys.MW); how.k_W_mK = "Mason and Saxena's rule (about 4 % for nonpolar gases, less sure with polar ones)"; }
    else {
      k = liLiquidConductivity(x.map((xi, i) => (xi > 0 ? xi * sys.MW[i] / get(i, "liquidDensity") : 0)), ks);
      const e = LIQUID_CONDUCTIVITY_ERROR[waterMixture(sys, x) ? "water" : "other"];
      how.k_W_mK = `Li's rule (${e.mean} % from measured values on average, 95 of 100 within ${e.p95} %, the worst ${e.max} %)`;
    }
  }
  for (const [what, v] of [["density", rho], ["viscosity", mu], ["heat capacity", cp], ["thermal conductivity", k]]) {
    if (!(v > 0 && Number.isFinite(v))) throw fail("OUT_OF_RANGE", `Tube side: the ${what} at ${celsius(T)} is not a positive number (${v}); give your own value in properties.`);
  }
  return { gas, rho, mu, cp, k, x, n, how, found };
}
const waterIndex = sys => sys.ids.indexOf("water");
/** Water with something else: both above 1 % of the molecules. */
const waterMixture = (sys, x) => { const i = waterIndex(sys); return i >= 0 && x[i] > 0.01 && x[i] < 0.99; };

/** The viscosity of a liquid at the wall: your own, else the records'; null with your own viscosity of the fluid and none for the wall. */
export const wallViscosity = (sys, x, Tw, P, own) => own.mu_wall_Pa_s ?? (own.mu_Pa_s != null ? null : phaseProps(sys, "liquid", x, Tw, P, null, "Tube side").mu);

/**
 * Coefficient and friction of a fluid { gas, rho, mu, cp, k, T_K, mass_kg_h } in tubes (checkTubes) with the wall at Tw (null: not counted) and the
 * viscosity muW there. flow: times the flow; viscosity: another one of the fluid, for what the result would then be. Pressures in kPa.
 */
export function tubeNumbers(p, t, { Tw = null, muW = null, flow = 1, viscosity = p.mu } = {}) {
  const G = flow * p.mass_kg_h / 3600 / (t.n * Math.PI * t.D ** 2 / 4), Re = G * t.D / viscosity;
  const film = tubeFilm({ Re, Pr: viscosity * p.cp / p.k, D_L: t.D / t.L, relRough: t.eps / t.D, gas: p.gas,
    hotWall: Tw != null && Tw > p.T_K, muRatio: p.gas || muW == null || Tw === p.T_K ? null : p.mu / muW, TRatio: p.gas && Tw != null ? p.T_K / Tw : null });
  const v2 = G ** 2 / (2 * p.rho) / 1000;
  return { Re, ...film, h: film.Nu * p.k / t.D, velocity: G / p.rho, friction: film.f * t.passes * t.L / t.D * v2, returns: film.f * (t.passes - 1) * FITTINGS["return-bend"][1] * v2 };
}

/** See the file header. */
export function tubeSide(sys, o = {}) {
  const { value, extrapolations } = collectExtrapolations(() => core(sys, o));
  return { ...value, warnings: [...value.warnings, ...extrapolations.map(e => ({ code: "OUT_OF_RANGE", message: e.message }))], extrapolations };
}

function core(sys, o) {
  if (o.fluid) return ownFluid(o);
  if (!sys || typeof sys.flash !== "function") throw fail("BAD_INPUT", "Tube side: the first argument must be a system (CHEPTA.system).");
  known(o, ["stream", "tubes", "T_wall_K", "properties"], "the options");
  const s = o.stream;
  if (!s || !Array.isArray(s.flows)) throw fail("BAD_INPUT", "Tube side: give a stream (CHEPTA.stream).");
  if (s.flows.length !== sys.ids.length || (s.components && s.components.some((id, i) => id !== sys.ids[i]))) throw fail("BAD_INPUT", "Tube side: the stream belongs to another system (other components).");
  if (!(s.F_kmol_h > 0)) throw fail("BAD_INPUT", "Tube side: the stream has no flow.");
  const { t, own, Tw } = checked(o), warnings = [], ph = onePhase(s);
  return answer({ sys, s, ph, p: fluidProperties(sys, s, ph, own, warnings), t, own, Tw, warnings });
}

function checked(o) {
  const t = checkTubes(o.tubes), own = {};
  known(o.properties ?? {}, PROPERTY_KEYS, "properties");
  for (const k of PROPERTY_KEYS) if (o.properties?.[k] != null) own[k] = num(o.properties[k], `properties.${k}`);
  const Tw = o.T_wall_K == null ? null : num(o.T_wall_K, "the wall temperature T_wall_K");
  if (Tw == null && own.mu_wall_Pa_s != null) throw fail("BAD_INPUT", "Tube side: properties.mu_wall_Pa_s needs the wall temperature T_wall_K too (is the wall hotter or colder than the fluid?).");

  return { t, own, Tw };
}

/** A liquid that is not one of CHEPTA's components (a heat transfer oil): fluid { T_K, mass_kg_h }, with its four properties given. */
function ownFluid(o) {
  known(o, ["fluid", "tubes", "T_wall_K", "properties"], "the options");
  const { t, own, Tw } = checked(o), need = PROPERTY_KEYS.slice(0, 4).filter(k => own[k] == null);
  if (need.length) throw fail("BAD_INPUT", `Tube side: a fluid of your own needs its properties: ${need.map(k => `properties.${k}`).join(", ")}.`);
  const s = { T_K: num(o.fluid.T_K, "fluid.T_K"), P_kPa: null, mass_kg_h: num(o.fluid.mass_kg_h, "fluid.mass_kg_h") };
  const p = { gas: false, rho: own.rho_kg_m3, mu: own.mu_Pa_s, cp: own.cp_J_kgK, k: own.k_W_mK, x: null, n: 1, found: null, how: Object.fromEntries(PROPERTY_KEYS.slice(0, 4).map(k => [k, "your own value"])) };
  return answer({ sys: null, s, ph: null, p, t, own, Tw, warnings: [] });
}

function answer({ sys, s, ph, p, t, own, Tw, warnings }) {
  const notes = [], explanation = [], T = s.T_K, P = s.P_kPa, { gas, rho, mu, cp, k } = p, Pr = mu * cp / k;

  // the wall
  let muW = null;
  if (Tw != null && !gas) {
    muW = wallViscosity(sys, p.x, Tw, P, own);
    if (muW == null) notes.push("No correction for the wall: with your own viscosity, give the one at the wall too (properties.mu_wall_Pa_s).");
  }
  const hotWall = Tw != null && Tw > T, at = (flow, viscosity = mu) => tubeNumbers({ gas, rho, mu, cp, k, T_K: T, mass_kg_h: s.mass_kg_h }, t, { Tw, muW, flow, viscosity });
  const r = at(1), velocity = r.velocity, dP = r.friction + r.returns;
  if (P != null && !(dP < P)) throw fail("BAD_INPUT", `Tube side: the friction would take ${g4(dP)} kPa, more than the pressure of the stream (${g4(P)} kPa): give more tubes per pass, fewer passes or shorter tubes.`);

  // what the flow is like, and what holds the coefficient down
  const twice = quietly(() => at(2)), hF = twice.h / r.h, pF = (twice.friction + twice.returns) / dP;
  const change = `Twice the flow: ${g3(hF)} times the coefficient, ${g3(pF)} times the pressure drop.`;
  if (r.regime === "laminar") {
    explanation.push(`Laminar flow (Reynolds number ${g4(r.Re)}, below ${RE_GNIELINSKI}): the fluid moves in layers that do not mix, so heat crosses it by conduction alone. That holds the coefficient down.`);
    explanation.push(twice.regime === "laminar" ? `${change} Narrower tubes help more: the heat has a shorter way.` : `${change} With twice the flow it is no longer laminar.`);
  } else {
    explanation.push(`${r.regime === "turbulent" ? "Turbulent flow" : "Between laminar and turbulent"} (Reynolds number ${g4(r.Re)}): the core is mixed, and the thin layer at the wall holds the coefficient down${gas ? ". A gas conducts heat poorly" : Pr > 50 ? `. This liquid is viscous (Prandtl number ${g3(Pr)})` : ""}.`);
    explanation.push(change);
  }
  if (r.wallNu !== 1) explanation.push(`The wall is ${hotWall ? "hotter" : "colder"} than the fluid: the coefficient is ${g3(r.wallNu)} times, the friction ${g3(r.wallF)} times the value without this.`);

  // warnings
  if (r.Re >= RE_LAMINAR && r.Re <= RE_TURBULENT) {
    const lam = laminarNusselt(r.Re * Pr * t.D / t.L) * k / t.D, turb = gnielinski(Math.max(r.Re, RE_GNIELINSKI), Pr) * k / t.D;
    warnings.push({ code: "FLOW_TRANSITION", message: `Reynolds number ${g4(r.Re)}: between ${RE_LAMINAR} and ${RE_TURBULENT} the flow may be laminar or turbulent, and nobody can say which. If laminar the coefficient is ${g3(lam)}, if turbulent ${g3(turb)} W/(m² K); ${g3(r.h)} is used. Better change the number of tubes or passes.`, h_laminar_W_m2K: lam, h_turbulent_W_m2K: turb });
  }
  if (gas && P > P_LOW_kPa && (own.mu_Pa_s == null || own.k_W_mK == null)) warnings.push({ code: "LOW_PRESSURE_TRANSPORT", message: `The gas is at ${g4(P / 100)} bar: its viscosity and conductivity are values for low pressure, uncertain above 10 bar. Give your own if you have them.` });
  if (p.found?.unsure) {
    const [lo, hi] = p.found.range, thin = quietly(() => at(1, lo * mu)), thick = quietly(() => at(1, hi * mu));
    warnings.push({ code: "WATER_MIXTURE_VISCOSITY", message: `The liquid's viscosity is uncertain${p.found.pairs.length ? `: ${p.found.pairs.join(", ")} has no open measurement in CHEPTA` : " this far from the measured temperatures"}. The true one may be ${g3(lo)} to ${g3(hi)} times the calculated one: the coefficient would be ${g3(thin.h)} to ${g3(thick.h)} in place of ${g3(r.h)} W/(m² K), the friction ${g3(thin.friction + thin.returns)} to ${g3(thick.friction + thick.returns)} in place of ${g3(dP)} kPa. Give the measured viscosity (properties.mu_Pa_s) if you have it.`,
      h_best_W_m2K: thin.h, h_worst_W_m2K: thick.h });
  }
  const iw = sys ? waterIndex(sys) : -1, water = iw < 0 ? 0 : ph.composition[iw] * sys.MW[iw] / ph.composition.reduce((a, xi, i) => a + xi * sys.MW[i], 0);   // mass fraction
  if (!gas && velocity < VELOCITY.liquid_least) warnings.push({ code: "VELOCITY_LOW", message: `${g3(velocity)} m/s is slow for a liquid in tubes (usual: at least ${VELOCITY.liquid_least} m/s): the coefficient is low and dirt settles. More passes or fewer tubes make it faster.` });
  if (!gas && water > 0.5 && velocity > VELOCITY.water_most) warnings.push({ code: "VELOCITY_HIGH", message: `${g3(velocity)} m/s is fast for water in tubes (design values go up to ${g3(VELOCITY.water_most)} m/s, for copper alloys 2.1 to 2.7): it erodes the tubes at their entrance.` });
  if (gas && dP > 0.1 * P) {
    const root = 1 - 2 * dP / P;   // isothermal ideal gas, friction only: P1² − P2² = 2 P1 dP
    warnings.push({ code: "GAS_EXPANDS", message: `The gas loses ${g3(100 * dP / P)} % of its pressure, and gets faster on the way, which is not counted: ${root > 0 ? `the drop would be nearer to ${g3(P * (1 - Math.sqrt(root)))} kPa than ${g3(dP)} kPa` : "it would not get through these tubes"}. Calculate it as a Pipe, or in shorter pieces.` });
  }
  if (Tw != null && sys) {
    try {
      const w = quietly(() => makeStream(sys, { flow_kmol_h: s.flows, T_K: Tw, P_kPa: P })), other = w.phases.some(q => q.fraction > 1e-9 && q.type === (gas ? "liquid" : "vapour"));
      if (other) warnings.push({ code: gas ? "CONDENSES_AT_WALL" : "BOILS_AT_WALL", message: `At the wall's ${celsius(Tw)} the ${gas ? "gas starts to condense" : "liquid starts to boil"}. This is not counted: the coefficient is that of the ${gas ? "dry gas" : "liquid alone"}.` });
    } catch { notes.push("Whether the fluid would boil or condense at the wall could not be checked."); }
  }

  if (Tw == null) notes.push("No wall temperature given: the change of the properties towards the wall is not counted.");
  if (r.regime === "laminar") {
    notes.push("Laminar flow: calculated for a wall at one temperature along the tube, and without the natural circulation of warm fluid.");
    if (Tw != null) notes.push("In laminar flow no correction for the wall is made: the source gives none.");
  } else {
    if (t.L / t.D < 14) notes.push("Very short tubes: near the entrance the coefficient is higher than calculated.");   // Table 7.1, p. 365
    if (t.eps > 0) notes.push("The roughness counts for the friction only. For the heat transfer the tube is taken as smooth, which is on the safe side.");
  }
  notes.push("Pressure drop: friction in the tubes and the turns between passes. Nozzles and the channels at the ends are not counted.");
  return {
    h_W_m2K: r.h, ...(t.Do != null ? { h_outside_W_m2K: r.h * t.D / t.Do } : {}),
    Nu: r.Nu, Re: r.Re, Pr, ...(r.regime === "laminar" ? { Gz: r.Re * Pr * t.D / t.L } : {}), regime: r.regime,
    f_darcy: r.f, friction_regime: r.fRegime, velocity_m_s: velocity, dP_kPa: { friction: r.friction, returns: r.returns, total: dP },
    phase: gas ? "gas" : "liquid", T_K: T, P_kPa: P, T_wall_K: Tw,
    wall: { Nu_factor: r.wallNu, f_factor: r.wallF, ...(muW != null ? { mu_wall_Pa_s: muW } : {}) },
    properties: { rho_kg_m3: rho, mu_Pa_s: mu, cp_J_kgK: cp, k_W_mK: k, how: p.how },
    if_flow_doubled: { h_factor: hF, dP_factor: pF, regime: twice.regime },
    explanation, notes, warnings,
    source_ids: [...SOURCES, ...(p.how.k_W_mK.startsWith("Li's") ? ["ramos-pallares-2017-thesis"] : [])], ...(p.how.k_W_mK.startsWith("Li's") ? { conductivity_rule: LI_SOURCE } : {}),
  };
}

/** The result in words, for the command line and assistants. */
export function tubeSideText(v) {
  return [`Coefficient inside the tubes: ${g4(v.h_W_m2K)} W/(m² K)${v.h_outside_W_m2K ? ` (${g4(v.h_outside_W_m2K)} on the outer surface)` : ""}. Pressure drop: ${g3(v.dP_kPa.total)} kPa, of which ${g3(v.dP_kPa.returns)} in the turns. Velocity: ${g3(v.velocity_m_s)} m/s.`,
    ...v.explanation, `Conductivity of the ${v.phase}: ${g4(v.properties.k_W_mK)} W/(m K), ${v.properties.how.k_W_mK}.`,
    ...v.warnings.map(w => `Warning: ${w.message}`), ...v.notes].join("\n");
}
