/**
 * An exchanger whose tube-side coefficient is calculated (layer 4; proposal 0031, Part B, step B2). exchangerArea and exchangerRating
 * (./heat-exchange.js) call it when U is given so:
 *
 *   U: { film: {
 *     cold: { tubeSide: {                       // the cold fluid is in the tubes (or hot: ...); one side only
 *         tubes: { D_i_m: 0.0157, D_o_m: 0.01905, per_pass: 30, passes: 4, length_m, roughness_m },   // length_m: only in rating; passes: in one shell
 *         h_two_phase_W_m2K,                    // your coefficient where this fluid boils, condenses or is two liquids: only those zones use it
 *         dP: "calculated",                     // the calculated pressure drop replaces dP_kPa of this side; else it is only shown
 *         properties: { k_W_mK, mu_Pa_s, ... },  // your own values (./tube-side.js)
 *       }, Rf | RfId },
 *     hot: { h | hId, Rf | RfId },              // the shell side: your coefficient, on the outer surface
 *     wall: { material | k_W_mK } } }           // its thickness is that of the tubes
 *
 * Method, zone by zone (each zone at its middle, on the outer surface of the tubes):
 *   1/U = (Do/Di)(1/h_tube + Rf_tube) + Do ln(Do/Di) / (2 k) + Rf_shell + 1/h_shell
 * U and the area belong to the outer surface. A wall in a round tube on the outer area and the resistances in series: J. H. Lienhard V, J. H. Lienhard IV, A Heat Transfer Textbook, 6th ed. (2024), eqns.
 * (2.22), (2.33) and (2.36), pp. 67, 78 and 83; the same sum in NPTEL, Chemical Engineering Design II, module 1, eqn. (1.6), p. 24. h_tube: ./tube-side.js.
 * The temperature that the fluid meets (the wall's, or the dirt's on it) follows from the share of its own film in the whole resistance; it is repeated
 * until the coefficient stands still. A zone in which the fluid starts to boil or condense, or passes the Reynolds number 2300 where the coefficient jumps, is
 * cut there: the area then changes smoothly when a temperature or a flow does, and a search (rating, a recycle) finds its answer.
 * Friction: each zone's own, for its part of the length; the turns once.
 */
import { fail } from "../util/errors.js";
import { quietly } from "../util/ranges.js";
import { system } from "../system.js";
import { filmH, foulingRf, metalConductivity } from "./heat-exchange.js";
import { tubeSide, tubeNumbers, fluidProperties, onePhase, wallViscosity, laminarNusselt, gnielinski, checkTubes, RE_GNIELINSKI, VELOCITY } from "./tube-side.js";
import { RE_LAMINAR, RE_TURBULENT } from "./flow-properties.js";

const FILM_KEYS = ["hot", "cold", "wall"], TUBE_KEYS = ["tubes", "properties", "h_two_phase_W_m2K", "dP"], SHELL_KEYS = ["h", "hId", "Rf", "RfId", "RfPick"];
const PROPS = ["k_W_mK", "mu_Pa_s", "cp_J_kgK", "rho_kg_m3", "mu_wall_Pa_s"];
const g3 = v => String(+v.toPrecision(3)), g4 = v => String(+v.toPrecision(4));
const bad = text => fail("BAD_INPUT", `${text[0].toUpperCase()}${text.slice(1)}`);
const positive = (v, what, zero = false) => {
  const x = Number(v);
  if (v === "" || typeof v === "boolean" || !Number.isFinite(x) || (zero ? x < 0 : !(x > 0))) throw bad(`${what} must be a ${zero ? "number of at least 0" : "positive number"} (got ${JSON.stringify(v)}).`);
  return x;
};
const known = (o, keys, what) => { const no = Object.keys(o).filter(k => o[k] != null && !keys.includes(k)); if (no.length) throw bad(`${what}: unknown ${no.map(k => `"${k}"`).join(", ")}. Known: ${keys.join(", ")}.`); };

/** Is the tube side to be calculated in this U? */
export const usesTubes = U => !!(U && typeof U === "object" && U.film && Object.values(U.film).some(s => s && typeof s === "object" && s.tubeSide));

/** A heater's film sides by what they are ("process", "utility") → by "hot" and "cold"; a U already written so is returned as it is. */
export function namedSides(U, heats) {
  if (!usesTubes(U) || !(U.film.process || U.film.utility)) return U;
  const { process, utility, ...rest } = U.film;
  if (rest.hot || rest.cold) throw bad("give the two sides as process and utility, or as hot and cold, not mixed.");
  return { ...U, film: { ...rest, ...(heats ? { hot: utility, cold: process } : { hot: process, cold: utility }) } };
}

/** The same U with the pressure drop of the tubes only shown, for a calculation that settles it outside. */
export const dropGiven = U => (usesTubes(U) ? { ...U, film: Object.fromEntries(Object.entries(U.film).map(([k, s]) => [k, s?.tubeSide ? { ...s, tubeSide: { ...s.tubeSide, dP: "given" } } : s])) } : U);
/** Shall the calculated pressure drop replace the given one? */
export const wantsDrop = U => usesTubes(U) && Object.values(U.film).some(s => s?.tubeSide?.dP === "calculated");

/** The checked settings of a U with tubeSide, or null for every other U. */
export function tubeRoute(U) {
  if (!usesTubes(U)) return null;
  known(U.film, FILM_KEYS, "U.film");
  const sides = ["hot", "cold"].filter(s => U.film[s]?.tubeSide);
  if (sides.length !== 1) throw bad("only one fluid is inside the tubes: give tubeSide for the hot or for the cold side.");
  const side = sides[0], other = side === "hot" ? "cold" : "hot", inner = U.film[side], o = inner.tubeSide, shell = U.film[other];
  known(inner, ["tubeSide", "Rf", "RfId", "RfPick"], `the ${side} side (in the tubes)`);
  known(o, TUBE_KEYS, "tubeSide");
  if (shell) known(shell, SHELL_KEYS, `the ${other} side (in the shell)`);
  // what is missing, all at once; details.fields names the keys
  const lacks = [["D_o_m", "the outer diameter of the tubes"], ["D_i_m", "the inner diameter of the tubes"], ["per_pass", "the number of tubes in one pass"]].filter(([k]) => o.tubes?.[k] == null).map(([k, text]) => [`${side}.tubeSide.tubes.${k}`, text]);
  if (shell?.h == null && shell?.hId == null) lacks.push([`${other}.h`, "the coefficient of the shell side in W/(m² K), for which CHEPTA has no open method"]);
  if (lacks.length) throw fail("BAD_INPUT", `Give ${lacks.map(l => l[1]).join("; ")}.`, { fields: lacks.map(l => `U.film.${l[0]}`) });
  const given = o.tubes.length_m ?? null, tubes = checkTubes({ ...o.tubes, length_m: given ?? 1 });
  if (o.dP != null && !["calculated", "given"].includes(o.dP)) throw bad(`dP must be "calculated" or "given" (got ${JSON.stringify(o.dP)}).`);
  if (o.properties != null) { known(o.properties, PROPS, "properties"); for (const k of PROPS) if (o.properties[k] != null) positive(o.properties[k], `properties.${k}`); }
  const dirt = (s, what) => (s.Rf != null ? { R: positive(s.Rf, `the dirt ${what}`, true), from: "your value" } : s.RfId != null ? { R: foulingRf(s.RfId, s.RfPick ?? "high").Rf_m2K_W, from: foulingRf(s.RfId).label } : { R: 0, from: "none counted" });
  const w = U.film.wall;
  if (!w || (w.k_W_mK == null && !w.material)) throw bad("give the wall: { material } or { k_W_mK }.");
  known(w, ["material", "k_W_mK", "t_mm"], "wall");
  if (w.t_mm != null && Math.abs(w.t_mm / (500 * (tubes.Do - tubes.D)) - 1) > 0.02) throw bad(`the wall is ${g3(500 * (tubes.Do - tubes.D))} mm thick by the two diameters, not ${w.t_mm} mm: leave t_mm out.`);
  return { side, other, tubes, length_m: given, properties: Object.fromEntries(PROPS.filter(k => o.properties?.[k] != null).map(k => [k, +o.properties[k]])), dP: o.dP ?? "given",
    h2: o.h_two_phase_W_m2K == null ? null : positive(o.h_two_phase_W_m2K, "h_two_phase_W_m2K"),
    shell: shell.h != null ? { h: positive(shell.h, "the coefficient of the shell side"), from: "your value" } : { h: filmH(shell.hId).h_W_m2K, from: filmH(shell.hId).label },
    dirtIn: dirt(inner, "in the tubes"), dirtOut: dirt(shell, "in the shell"),
    wallK: T => (w.k_W_mK != null ? { k: positive(w.k_W_mK, "wall.k_W_mK"), from: "your value" } : (m => ({ k: m.k_W_mK, from: m.label }))(metalConductivity(w.material, T))) };
}

/** The outer surface of all tubes, m². */
export const tubesArea = (r, shells = 1, L = r.length_m) => Math.PI * r.tubes.Do * L * r.tubes.n * r.tubes.passes * shells;

let WATER = null;
/** The fluid in the tubes after it has given or taken the heat q of Q: { T, kind: "liquid" | "vapour" | "other", why, source }, source as tubeSide takes it. */
function stateOf(S, q, Q, r, flashed = null) {
  if (S.kind === "process") {
    const s = flashed ?? S.at(q, Q), base = { T: s.T_K, sys: S.sys, source: { stream: s }, mass: s.mass_kg_h };
    try { return { ...base, kind: onePhase(s).type }; } catch (e) {
      if (e.code !== "NOT_AVAILABLE") throw e;
      return { ...base, kind: "other", why: e.details?.reason === "SOLID_TUBE_SIDE" ? "it carries a solid" : s.phases.some(p => p.type === "vapour" && p.fraction > 1e-12) ? "it boils or condenses" : "it is two liquids" };
    }
  }
  const T = S.T(q, Q), mass = S.flow(Q);
  if (S.kind === "steam") return { T, mass, kind: "other", why: "steam condenses" };
  if (S.kind === "water") {
    WATER ??= system({ components: ["water"], model: "ideal" });
    const F = mass / WATER.MW[0];
    return { T, mass, kind: "liquid", sys: WATER, source: { stream: { flows: [F], F_kmol_h: F, components: ["water"], T_K: T, P_kPa: S.P_in, VF: 0, mass_kg_h: mass, phases: [{ type: "liquid", fraction: 1, composition: [1] }] } } };
  }
  if (mass == null) return { T, mass, kind: "other", why: "your fluid stays at one temperature" };
  return { T, mass, kind: "liquid", sys: null, source: { fluid: { T_K: T, mass_kg_h: mass } }, properties: { cp_J_kgK: S.cp, ...r.properties } };
}

/** A state's properties, once: { p: as tubeNumbers takes them, muWall(Tw) }. */
function prepared(st, r) {
  if (st.source.fluid) {
    const own = st.properties, need = ["k_W_mK", "mu_Pa_s", "rho_kg_m3"].filter(k => own[k] == null);
    if (need.length) throw bad(`your own fluid is in the tubes: give its ${need.map(k => ({ k_W_mK: "heat conductivity", mu_Pa_s: "viscosity", rho_kg_m3: "density" })[k]).join(", ")}.`);
    return { p: { gas: false, rho: own.rho_kg_m3, mu: own.mu_Pa_s, cp: own.cp_J_kgK, k: own.k_W_mK, T_K: st.T, mass_kg_h: st.mass }, muWall: () => own.mu_wall_Pa_s ?? null };
  }
  const s = st.source.stream, p = fluidProperties(st.sys, s, onePhase(s), r.properties, []);
  return { p: { ...p, T_K: st.T, mass_kg_h: st.mass }, muWall: Tw => (p.gas ? null : wallViscosity(st.sys, p.x, Tw, s.P_kPa, r.properties)) };
}

/**
 * The heats (from the hot inlet) where a zone has to be cut: the fluid in the tubes changes its phase, or its Reynolds number passes 2300.
 * ends: the zones' ends { q, st }, st the stream there where it is known; own: the heat at such a place → the heat the fluid in the tubes has exchanged there.
 */
export function cuts(S, r, Q, places, own) {
  const at = (q, flashed) => { const st = stateOf(S, own(q), Q, r, flashed); return { q, st, kind: st.kind, Re: null }; };
  const Re = a => { if (a.Re == null) a.Re = tubeNumbers(prepared(a.st, r).p, r.tubes).Re; return a.Re; };
  const found = [], ends = places.map(p => at(p.q, p.st)), halve = (a, b, first) => { for (let i = 0; i < 45 && b.q - a.q > 1e-11 * Q; i++) { const m = at((a.q + b.q) / 2); if (first(m)) a = m; else b = m; } return [a, b]; };
  const within = (a, b) => {
    if (a.kind === "other" || a.kind !== b.kind || !(Math.abs(b.q - a.q) > 1e-9 * Q)) return;
    const low = Re(a) < RE_GNIELINSKI;
    if (low !== Re(b) < RE_GNIELINSKI) found.push(halve(a, b, m => m.kind === a.kind && Re(m) < RE_GNIELINSKI === low)[1].q);
  };
  // between two phase changes the temperature goes one way, and the viscosity with it: the ends tell whether 2300 is passed
  let start = ends[0];
  for (let i = 0; i + 1 < ends.length; i++) {
    let a = ends[i];
    const b = ends[i + 1];
    for (let n = 0; n < 4 && a.kind !== b.kind; n++) {   // a zone can hold a dew and a bubble point
      const [x, y] = halve(a, b, m => m.kind === a.kind);
      within(start, x);
      found.push(y.q); a = start = y;
    }
  }
  within(start, ends.at(-1));
  return found.filter(q => q > 1e-10 * Q && q < Q * (1 - 1e-10));
}

/**
 * The exchanger, from its zones [{ q0, q1, lm, Th0, Th1, Tc0, Tc1 }] (kW from the hot inlet, K) and the correction F: H, C the two sides, own(q) as in cuts.
 * light: only the area (a search). → { area_m2, U: [per zone], report }
 */
export function tubeExchanger({ S, r, Q, zones, F, own, shells, arrangement, light = false, iterating = false }) {
  const t = { ...r.tubes, passes: r.tubes.passes * shells }, ratio = t.Do / t.D, heats = r.side === "cold", tubesN = t.n * t.passes;
  const Tm = zones.reduce((a, z) => a + (z.Th0 + z.Th1 + z.Tc0 + z.Tc1) / 4, 0) / zones.length, wall = r.wallK(Tm);
  const Rw = t.Do * Math.log(ratio) / (2 * wall.k), fixed = r.dirtIn.R * ratio + Rw + r.dirtOut.R + 1 / r.shell.h;
  const Z = zones.map(z => {
    const st = stateOf(S, own((z.q0 + z.q1) / 2), Q, r), out = { ...z, st, ua: (z.q1 - z.q0) * 1000 / z.lm / F };
    if (st.kind !== "other") return Object.assign(out, prepared(st, r));
    return out;
  });
  const other = Z.filter(z => z.st.kind === "other" && z.ua > 0);
  let h2 = r.h2, passing = null;
  if (other.length && h2 == null) {
    const kW = other.reduce((a, z) => a + z.q1 - z.q0, 0), all = kW > 0.999 * Q;
    const no = fail("NOT_AVAILABLE", `In ${all ? "the whole exchanger" : `${g3(kW)} of the ${g3(Q)} kW`} the ${r.side} side cannot be calculated in the tubes, because ${[...new Set(other.map(z => z.st.why))].join(" and ")}. Give your own coefficient for ${all ? "it" : "that part only"}${all ? "" : "; CHEPTA calculates the rest"}, or put this fluid in the shell.`, { reason: "TWO_PHASE_TUBE_SIDE", side: r.side, duty_kW: kW, fields: [`U.film.${r.side}.tubeSide.h_two_phase_W_m2K`] });
    // on the way through a recycle a stream may boil that does not in the answer: that pass takes the shell side's coefficient there, and the flowsheet
    // refuses an answer that still needs it
    if (!iterating) throw no;
    passing = no.message; h2 = r.shell.h;
  }
  let guess = 0.5;
  /** One zone with tubes of the length L: its film and the temperature the fluid meets there. */
  const film = (z, L) => {
    if (z.st.kind === "other") return { h: h2, R: ratio / h2, Tw: null };
    const tt = { ...t, L }, drive = (heats ? 1 : -1) * F * z.lm;
    // the wall temperature as the share e of the film in the temperature difference: e = g(e), g nearly flat
    const g = e => { const Tw = z.st.T + drive * e, n = quietly(() => tubeNumbers(z.p, tt, { Tw, muW: z.muWall(Tw) })), R = ratio / n.h; return { ...n, R, Tw, e: R / (R + fixed) }; };
    let x0 = z.e ?? guess, a = g(x0), x = a.e, n = a;
    for (let i = 0; Math.abs(x - x0) > 1e-11; i++) {
      if (i > 60) throw fail("NO_CONVERGENCE", "The wall temperature did not settle.");
      n = g(x);
      const slope = (n.e - a.e) / (x - x0), next = Math.abs(slope) < 0.9 ? x + (n.e - x) / (1 - slope) : (x + n.e) / 2;
      x0 = x; a = n; x = Math.min(1, Math.max(0, next));
    }
    z.e = guess = x;
    return n;
  };
  const areaAt = L => { let A = 0; for (const z of Z) { z.f = film(z, L); z.A = z.ua * (z.f.R + fixed); A += z.A; } return A; };
  let L = r.length_m, area;
  if (L != null) area = areaAt(L);
  else {
    const per = Math.PI * t.Do * tubesN;
    L = 5;   // a first guess: only laminar flow asks for the length
    for (let i = 0; ; i++) {
      area = areaAt(L);
      const next = area / per, laminar = Z.some(z => z.f.regime === "laminar"), still = Math.abs(next / L - 1) < 1e-10;
      L = next;
      if (!laminar || still) break;
      if (i > 100) throw fail("NO_CONVERGENCE", "The length of the tubes did not settle in laminar flow.");
    }
  }
  const U = Z.map(z => 1 / (z.f.R + fixed));
  if (light) return { area_m2: area, U, L, tubes: { dP_kPa: pressureDrop(Z, area), passing } };
  if (r.length_m == null) areaAt(L);   // the friction with the length found
  return { area_m2: area, U, L, report: report({ S, r: h2 === r.h2 ? r : { ...r, h2 }, passing, t, Z, L, area, F, ratio, wall, Rw, fixed, shells, arrangement }) };
}

/** The pressure drop in the tubes: each zone's friction for its part of the length, the turns once; null where no part of the flow can be calculated. */
function pressureDrop(Z, area) {
  const flow = Z.filter(z => z.f.Re != null && z.A > 0), sum = f => flow.reduce((a, z) => a + f(z), 0);
  if (!flow.length) return null;
  const friction = sum(z => z.f.friction * z.A / area), returns = sum(z => z.f.returns * z.A) / sum(z => z.A), boils = Z.some(z => z.st.kind === "other" && z.A > 0);
  return { friction, returns, total: friction + returns, used: false, ...(boils ? { part_calculated: sum(z => z.A) / area } : {}) };
}

/** (What helps on the shell side: "Closer baffle spacing gives greater transfer co-efficient", "the pressure drop is more", NPTEL, the same module, p. 11.) */
/** Usual tube lengths, m: "6, 8, 12, 16, 20 and 24 ft are preferably used", NPTEL, Chemical Engineering Design II, module 1, p. 8. */
export const LENGTHS = Object.freeze([1.8, 7.3]);
const NAMES = { process: { hot: "the hot stream", cold: "the cold stream" }, water: "water", steam: "steam", fluid: "your fluid" };
const range = v => [Math.min(...v), Math.max(...v)];

/** What a person reads: the tubes, the flow, the resistances with what would help, how unsure the size is, and the warnings. */
function report({ S, r, passing, t, Z, L, area, F, ratio, wall, Rw, fixed, shells, arrangement }) {
  const flow = Z.filter(z => z.f.Re != null && z.A > 0), two = Z.filter(z => z.st.kind === "other" && z.A > 0), sum = (zs, f) => zs.reduce((a, z) => a + f(z), 0);
  const tt = { ...t, L }, part = zs => sum(zs, z => z.A) / area, calc = part(flow), inner = NAMES[S.kind], shellName = r.side === "hot" ? "cold side" : "hot side";
  /** The area with other resistances: R(z) of the film in the tubes; dirt, shell: times today's coefficient or dirt. */
  const areaWith = ({ R = z => z.f.R, dirt = 1, shell = 1 } = {}) => sum(Z, z => z.ua * (R(z) + dirt * (r.dirtIn.R * ratio + r.dirtOut.R) + Rw + 1 / (r.shell.h * shell)));
  const UA = sum(Z, z => z.ua);

  const drop = pressureDrop(Z, area);
  const P_in = S.kind === "process" ? S.P_in : S.kind === "water" ? S.P_in : null;

  // the resistances: each one's part of the area
  const mean = (zs, f) => sum(zs, z => z.A * f(z)) / sum(zs, z => z.A), pct = x => `${+(100 * x).toPrecision(2)} %`;
  const h = flow.length ? mean(flow, z => z.f.h) : null, tubeArea = sum(Z, z => z.ua * z.f.R), dirtArea = UA * (r.dirtIn.R * ratio + r.dirtOut.R), wallArea = UA * Rw, shellArea = UA / r.shell.h;
  const faster = { ...tt, n: t.n / 2, passes: 2 * t.passes }, saves = A => pct(1 - A / area);
  let tubeHelp = "Your own coefficient decides it", quicker = null;
  if (flow.length) {
    for (const z of flow) z.fast = quietly(() => tubeNumbers(z.p, faster, { Tw: z.f.Tw, muW: z.muWall(z.f.Tw) }));
    const A2 = areaWith({ R: z => (z.fast ? ratio / z.fast.h : z.f.R) }), dP2 = (sum(flow, z => z.fast.friction * z.A / area) * A2 / area + sum(flow, z => z.fast.returns * z.A) / sum(flow, z => z.A)), v2 = mean(flow, z => z.fast.velocity);
    const wet = S.kind === "water" || flow.some(z => { const i = z.st.sys && !z.p.gas ? z.st.sys.ids.indexOf("water") : -1; return i >= 0 && z.p.x[i] * z.st.sys.MW[i] > 0.5 * z.p.x.reduce((m, x, j) => m + x * z.st.sys.MW[j], 0); });
    quicker = { h_factor: mean(flow, z => z.fast.h / z.f.h), area_factor: A2 / area, dP_kPa: dP2, velocity_m_s: v2 };
    const no = P_in != null && dP2 >= P_in ? ": more than the pressure there is" : wet && v2 > VELOCITY.water_most ? `; but ${g3(v2)} m/s is too fast for water` : "";
    tubeHelp = `Faster flow. Twice the passes, half the tubes in each: ${saves(A2)} less area, ${g3(dP2)} kPa pressure drop${no}`;
  }
  const dirtFrom = [r.dirtIn.R > 0 ? `tubes: ${g3(r.dirtIn.R)}, ${r.dirtIn.from}` : null, r.dirtOut.R > 0 ? `shell: ${g3(r.dirtOut.R)}, ${r.dirtOut.from}` : null].filter(Boolean).join("; ");
  const resistances = [
    { id: "tubes", what: "Inside the tubes", share: tubeArea / area, area_m2: tubeArea, R_m2K_W: tubeArea / UA, from: !flow.length ? "your value" : two.length ? "calculated, and your value where it boils or condenses" : "calculated", help: tubeHelp },
    { id: "shell", what: "Shell side", share: shellArea / area, area_m2: shellArea, R_m2K_W: 1 / r.shell.h, from: r.shell.from, help: `Baffles closer together (more pressure drop). Twice the coefficient: ${saves(areaWith({ shell: 2 }))} less area` },
    { id: "dirt", what: "Dirt", share: dirtArea / area, area_m2: dirtArea, R_m2K_W: dirtArea / UA, from: dirtFrom || "none counted", help: dirtArea > 0 ? `Cleaning. All clean: ${saves(areaWith({ dirt: 0 }))} less area` : "None is counted: a real exchanger needs more area" },
    { id: "wall", what: "Tube wall", share: wallArea / area, area_m2: wallArea, R_m2K_W: Rw, from: `${wall.from}, ${g3(wall.k)} W/(m K)`, help: `Thinner tubes, or a metal that conducts better: at most ${pct(wallArea / area)} less area` },
  ];

  // how unsure the size is: what the area (and U) would be with other values
  const turbulent = flow.filter(z => z.f.regime !== "laminar"), unsure = (id, what, lower, higher, a, b) => ({ id, what, lower, higher, area_m2: [a, b], U_W_m2K: [UA / a, UA / b] });
  const uncertain = [unsure("shell", `Shell side, ${g4(r.shell.h)} W/(m² K)`, "30 % lower", "30 % higher", areaWith({ shell: 0.7 }), areaWith({ shell: 1.3 }))];
  uncertain.push(dirtArea > 0 ? unsure("dirt", `Dirt, ${g3(r.dirtIn.R + r.dirtOut.R)} m² K/W in all`, "twice as much", "none", areaWith({ dirt: 2 }), areaWith({ dirt: 0 }))
    : { ...unsure("dirt", "Dirt, none counted", "0.0002 m² K/W on each side", "none", area + UA * 0.0002 * (1 + ratio), area) });
  if (two.length) uncertain.push(unsure("two_phase", `Where it boils or condenses, ${g4(r.h2)} W/(m² K)`, "30 % lower", "30 % higher", areaWith({ R: z => (z.f.Re == null ? z.f.R / 0.7 : z.f.R) }), areaWith({ R: z => (z.f.Re == null ? z.f.R / 1.3 : z.f.R) })));
  if (turbulent.length) uncertain.push(unsure("tubes", "Inside the tubes, calculated", "20 % lower", "20 % higher (9 of 10 measured liquids lie inside)", areaWith({ R: z => (turbulent.includes(z) ? z.f.R / 0.8 : z.f.R) }), areaWith({ R: z => (turbulent.includes(z) ? z.f.R / 1.2 : z.f.R) })));
  const mixed = flow.filter(z => z.p.found && z.p.found.range[1] > z.p.found.range[0]);
  if (mixed.length) {
    const with_ = i => areaWith({ R: z => (mixed.includes(z) ? ratio / quietly(() => tubeNumbers(z.p, tt, { Tw: z.f.Tw, muW: z.muWall(z.f.Tw), viscosity: z.p.mu * z.p.found.range[i] })).h : z.f.R) });
    const lo = Math.min(...mixed.map(z => z.p.found.range[0])), hi = Math.max(...mixed.map(z => z.p.found.range[1]));
    uncertain.push(unsure("viscosity", "Viscosity of the mixture in the tubes, calculated", `${g3(hi)} times it`, `${g3(lo)} times it (9 of 10 measured values lie inside)`, with_(1), with_(0)));
  }

  // the warnings of every zone, each kind once
  const seen = new Map(), notes = [];
  const tubes = { D_i_m: t.D, D_o_m: t.Do, length_m: L, per_pass: t.n, passes: t.passes, roughness_m: t.eps };
  for (const z of flow) {
    const v = tubeSide(z.st.sys, { ...z.st.source, tubes, T_wall_K: z.f.Tw, properties: z.st.properties ?? r.properties });
    for (const w of v.warnings) {
      const key = w.code + (w.code === "OUT_OF_RANGE" ? w.message.split(" at ")[0] : ""), had = seen.get(key), worst = { VELOCITY_LOW: -v.velocity_m_s, VELOCITY_HIGH: v.velocity_m_s }[w.code] ?? 0;
      if (!had) seen.set(key, { w, worst, part: z.A / area });
      else { had.part += z.A / area; if (worst > had.worst) Object.assign(had, { w, worst }); }
    }
  }
  const warnings = [];
  for (const { part: p, w } of seen.values()) {
    if (w.code === "FLOW_TRANSITION") continue;
    if (w.code === "WATER_MIXTURE_VISCOSITY") { const u = uncertain.find(x => x.id === "viscosity"); warnings.push({ code: w.code, message: `The viscosity of the liquid in the tubes is uncertain: the area may be ${g3(u.area_m2[1])} to ${g3(u.area_m2[0])} m² in place of ${g3(area)} m². Give the measured viscosity if you have it.` }); continue; }
    warnings.push({ code: w.code, message: p < 0.995 ? `In ${pct(p)} of the exchanger, for example: ${w.message}` : w.message });
  }
  const between = flow.filter(z => z.f.Re >= RE_LAMINAR && z.f.Re <= RE_TURBULENT);
  if (between.length) {
    const as = lam => areaWith({ R: z => { if (!between.includes(z)) return z.f.R; const Pr = z.p.mu * z.p.cp / z.p.k; return ratio * t.D / z.p.k / (lam ? laminarNusselt(z.f.Re * Pr * t.D / L) : gnielinski(Math.max(z.f.Re, RE_GNIELINSKI), Pr) * z.f.wallNu); } });
    const a = as(true), b = as(false), cross = flow.some(z => z.f.regime === "laminar") && flow.some(z => z.f.regime !== "laminar");
    warnings.unshift({ code: "FLOW_TRANSITION", message: `In ${pct(part(between))} of the exchanger the Reynolds number in the tubes lies between ${RE_LAMINAR} and ${RE_TURBULENT}, where the flow may be laminar or turbulent and nobody can say which. If laminar there: ${g3(a)} m²; if turbulent: ${g3(b)} m². ${cross ? `CHEPTA changes from one equation to the other at ${RE_GNIELINSKI}, inside this exchanger.` : `CHEPTA changes from one equation to the other at ${RE_GNIELINSKI}: a small change of the flow can move the whole exchanger across it.`} Better change the number of tubes or passes.`, area_laminar_m2: a, area_turbulent_m2: b });
  }
  const ends = [Z[0].Th0 - Z.at(-1).Th1, Z[0].Tc0 - Z.at(-1).Tc1].map(Math.abs), moving = Math.min(...ends) > 0.5;
  if (moving && r.tubes.passes > 1 && ["counterflow", "cocurrent"].includes(arrangement)) warnings.push({ code: "PASSES", message: `The tubes make ${r.tubes.passes} passes, but the temperatures are those of ${arrangement === "cocurrent" ? "cocurrent" : "pure counter"}flow, which only one pass has. Choose the arrangement "shell and tube".` });
  if (moving && r.tubes.passes % 2 === 1 && arrangement === "shell-and-tube") warnings.push({ code: "PASSES", message: `The arrangement "shell and tube" is for 2, 4, 6 ... passes in each shell, not for ${r.tubes.passes}.${r.tubes.passes === 1 ? " With one pass choose counterflow." : ""}` });
  if (r.length_m == null && (L > LENGTHS[1] || L < LENGTHS[0])) warnings.push({ code: "TUBE_LENGTH", message: `The tubes would be ${g3(L)} m long; usual lengths are ${LENGTHS[0]} to ${LENGTHS[1]} m. ${L > LENGTHS[1] ? "More passes, more tubes in each pass or more shells make them shorter." : "Fewer tubes make them longer."}` });
  if (flow.length) notes.push(`Pressure drop in the tubes: friction and the turns between passes. Nozzles and the channels at the ends are not counted.${t.eps > 0 ? "" : " The tubes are taken as smooth: give their roughness if they are not."}`);
  if (two.length) notes.push(`In ${pct(part(two))} of the area the fluid in the tubes ${two[0].st.why.replace(/^it /, "")}: your coefficient is used there${flow.length ? ", and no pressure drop is calculated for that part" : ""}.`);
  if (r.shell.from !== "your value") notes.push(`The shell side's coefficient is a single example of the book (${r.shell.from}), not a value for your fluid.`);
  const shares = {};
  for (const z of flow) shares[z.f.regime] = (shares[z.f.regime] ?? 0) + z.A / area;
  return {
    side: r.side, fluid: typeof inner === "string" ? inner : inner[r.side], shell_side: shellName,
    D_i_m: t.D, D_o_m: t.Do, per_pass: t.n, passes: r.tubes.passes, shells, tubes: t.n * t.passes, length_m: L, area_m2: Math.PI * t.Do * L * t.n * t.passes,
    ...(flow.length ? { h_W_m2K: h, h_range_W_m2K: range(flow.map(z => z.f.h)), velocity_m_s: range(flow.map(z => z.f.velocity)), Re: range(flow.map(z => z.f.Re)), regimes: shares, T_wall_K: range(flow.map(z => z.f.Tw)),
      dP_kPa: drop, faster: quicker } : {}),
    ...(passing ? { passing } : {}),
    ...(two.length ? { h_two_phase_W_m2K: r.h2, two_phase_share: part(two) } : {}),
    h_shell_W_m2K: r.shell.h, wall_W_mK: wall.k, resistances, largest: resistances.reduce((a, b) => (b.share > a.share ? b : a)).id, uncertain, warnings, notes,
    zones: Z.map(z => ({ kW: z.q1 - z.q0, T_K: z.st.T, U_W_m2K: 1 / (z.f.R + fixed), h_W_m2K: z.f.h, T_wall_K: z.f.Tw, Re: z.f.Re ?? null, regime: z.f.regime ?? "your coefficient", velocity_m_s: z.f.velocity ?? null, length_m: L * z.A / area })),
  };
}

/** The tubes of a result in words, for the command line, assistants and saved texts. */
export function exchangerTubesText(v) {
  const big = v.resistances.find(x => x.id === v.largest), mm = x => g3(1000 * x);
  return [`${v.tubes} tubes of ${mm(v.D_i_m)}/${mm(v.D_o_m)} mm, ${v.passes} pass${v.passes === 1 ? "" : "es"} of ${v.per_pass}${v.shells > 1 ? ` in each of ${v.shells} shells` : ""}, ${g3(v.length_m)} m long, with ${v.fluid} inside.`,
    ...(v.dP_kPa ? [`Velocity ${[...new Set(v.velocity_m_s.map(g3))].join(" to ")} m/s, pressure drop in the tubes ${g3(v.dP_kPa.total)} kPa${v.dP_kPa.used ? "" : " (shown only: the stream keeps the pressure drop you gave)"}.`] : []),
    `${big.what} holds the exchanger back most: ${+(100 * big.share).toPrecision(2)} % of the resistance. ${big.help}.`,
    ...v.resistances.map(x => `  ${x.what}: ${+(100 * x.share).toPrecision(2)} % (${x.from})`),
    ...v.uncertain.map(x => `If wrong: ${x.what}: ${x.lower} or ${x.higher} gives ${g3(x.area_m2[0])} or ${g3(x.area_m2[1])} m².`),
    ...v.warnings.map(w => `Warning: ${w.message}`)].join("\n");
}

/**
 * The calculated pressure drop in place of the given one (dP: "calculated"): calculate(dP) → { value, tubes }, tubes as in the result, repeated until the drop
 * put in is the drop found. P: the pressure at the inlet; start: a first guess, where one is known; iterating: inside a recycle that has not converged a part
 * without a drop (boiling) is let pass. calculate may give { tubes, finish() → value } in place of the value: then the whole result is made once, at the end. → value; its tubes then say that the drop was used.
 */
export function settleDrop(calculate, P, { start = 0, iterating = false } = {}) {
  const run = x => {
    const r = calculate(x), d = r.tubes?.dP_kPa;
    if (iterating && r.tubes?.passing) return { ...r, tubes: { ...r.tubes, dP_kPa: d ?? {} }, dP: d?.total ?? 0 };
    if (!d || d.part_calculated != null) throw fail("NOT_AVAILABLE", "The pressure drop is not calculated where the fluid in the tubes boils, condenses or is two liquids. Give the pressure drop of this side yourself.", { reason: "TWO_PHASE_TUBE_SIDE" });
    return { ...r, dP: d.total };
  };
  /** The whole result at the drop found: calculated now where only the drop was, and marked. */
  const settled = r => {
    const value = r.finish ? r.finish() : r.value, tubes = r.finish ? value.tubes : r.tubes;
    if (tubes.dP_kPa) tubes.dP_kPa.used = true;
    return value;
  };
  let x0 = start < 0.9 * P ? start : 0, r = run(x0), g0 = r.dP;
  if (Math.abs(g0 - x0) <= 1e-8 * P) return settled(r);
  let x = g0;
  for (let i = 0; i < 40; i++) {
    if (!(x < P)) throw bad(`the friction in the tubes would take more than the pressure there is (${g4(P)} kPa): give more tubes per pass, fewer passes or shorter tubes.`);
    r = run(x);
    const g = r.dP;
    if (Math.abs(g - x) <= 1e-8 * P) return settled(r);
    const slope = (g - g0) / (x - x0), next = Math.abs(slope) < 0.9 ? x + (g - x) / (1 - slope) : g;
    x0 = x; g0 = g; x = next > 0 ? next : g;
  }
  throw fail("NO_CONVERGENCE", "The calculated pressure drop did not settle: it changes the flow in the tubes too much. Give the pressure drop yourself, or more tubes per pass.");
}
