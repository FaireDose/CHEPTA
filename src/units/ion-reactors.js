/**
 * Reactors for water with salts, acids and caustic (proposal 0035, step E7; layer 4): the solvers behind the CSTR, the plug-flow reactor and the equilibrium
 * reactor (./kinetic-reactors.js, ./reactors.js) when the method of the unit is one with ions. The specification and the shape of the result are the same.
 *
 * What differs from a reactor for molecules:
 *  - fast reactions (neutralisation, dissociation, crystals, gas that leaves) are no reactions here: the flash of the stream has them at every point. The
 *    listed reactions are the slow ones, written "in water" (src/reactions/aqueous.js). Their rates read the ions and molecules that are really there;
 *  - the state at every point is the flash of the whole mixture, so CO2 can leave and a salt can fall out inside the reactor. The reaction is in the liquid;
 *  - volume: V_m3 (or the tube) holds the solution, whose density comes from the ions (src/thermo/electrolyte/solution.js). With `phases: 1` gas and crystals take
 *    no room; with `phases: 2` the gas has its share (liquidFraction in the tank; its share of the volume flow in the tube). Crystals never have a volume;
 *  - energy: H_out = H_in + duty - sum of x_r dH_r, with dH_r on the zeros of the stream enthalpies. The heat of neutralisation is in H already. The state at a
 *    given duty is a pressure-enthalpy flash, so no search for a temperature is needed.
 *
 * Methods. Tank with one reaction: x = 3.6 S r(x) lies between nothing and the extent where a reactant is used up, found by bisection with false position; the
 * same for one equilibrium. Several reactions: Newton's method (./kinetic-reactors.js), or one reaction after the other in turns. Tube: src/util/ode.js.
 * A substance that is used up (or cannot be written with the components any more) ends a reaction; a note says so where the rate has not faded out.
 * Units: K, kPa, kmol/h, kW, m3, kg.
 */
import { fail, isCheptaError } from "../util/errors.js";
import { stream, molarMasses } from "../stream/stream.js";
import { reactionHeat, reactionProperties, equilibriumConstant } from "../reactions/reaction.js";
import { reactionRate } from "../reactions/kinetics.js";
import { integrateStiff } from "../util/ode.js";
import { quietly } from "../util/ranges.js";
import { waterName } from "../reactions/aqueous.js";
import { isIon } from "../thermo/electrolyte/ions.js";

const R = 8.314462618;
const sum = v => v.reduce((a, b) => a + b, 0);

/** Does the unit's method know ions? */
export const hasIons = sys => sys?.kind === "ions";

/** Refuse a reaction whose phase the unit's method cannot calculate. */
export function checkPhases(sys, reactions, who) {
  for (const r of reactions) {
    if (hasIons(sys) && r.phase !== "aqueous") throw fail("BAD_INPUT", `${who}: ${r.name} is a reaction in the ${r.phase}, and this unit's property method is the one for salts in water. What to do: give the reaction the phase "in water, with ions" ("aqueous"), or give this reactor a property method of its own, for example NRTL, if no salt reaches it.`);
    if (!hasIons(sys) && r.phase === "aqueous") throw fail("BAD_INPUT", `${who}: ${r.name} takes place in water with ions, and this unit's property method (${sys.model}) knows none. What to do: choose the method for salts in water for this reactor or for the whole flowsheet.`);
  }
}

/** What leaves a reactor with ions, in the words of an engineer: pH, density, gas and crystals; null without a method for ions. */
export function waterReport(sys, out) {
  if (!hasIons(sys) || !(out?.F_kmol_h > 0)) return null;
  const L = out.phases.find(p => p.type === "liquid"), MW = molarMasses(sys), mass = p => p.composition.reduce((a, x, i) => a + x * MW[i], 0) * p.fraction * out.F_kmol_h;
  const V = out.phases.find(p => p.type === "vapour" && p.fraction > 1e-12);
  let v = null;
  if (L && !L.aqueous?.heat_only) try { v = quietly(() => sys.water.read(out.T_K, L.composition)); } catch (e) { if (!isCheptaError(e)) throw e; }
  return { pH: L?.aqueous?.pH ?? null, liquid_kg_h: L ? mass(L) : 0, density_kg_m3: v?.kg_m3 ?? L?.aqueous?.heat_only?.density_kg_m3 ?? null, viscosity_Pa_s: L?.aqueous?.viscosity_Pa_s ?? null, gas_kg_h: V ? mass(V) : 0,
    gas: V ? Object.fromEntries(sys.ids.map((id, i) => [id, V.composition[i] * V.fraction * out.F_kmol_h]).filter(([, x]) => x > 0)) : {},
    crystals: out.phases.filter(p => p.type === "solid" && p.crystal).map(p => ({ crystal: p.crystal, kg_h: mass(p) })),
    ...(v?.assumed.length ? { volume_assumed: v.assumed } : {}), ...(v?.beyond ? { density_warning: v.beyond } : {}) };
}

/** Everything the three solvers share: the state at given extents. */
function reacting(sys, inlet, spec, rx, who, P) {
  const w = sys.water, fin = inlet.flows, F0 = sum(fin), nus = rx.map(r => w.change(r)), heats = rx.map(r => reactionHeat(r, { userData: sys.userData })), dH = heats.map(h => h.dH_J_mol / 3600);
  let refusal = null;
  const warnings = [], amounts = x => w.amounts(fin, nus, x);
  /** The flash at extents x and its liquid; null where the mixture cannot be written or calculated. Given T, or H (kW). */
  function at(x, { T = null, H = null, P: p = P }) {
    refusal = null;
    const flows = amounts(x);
    if (!flows) return null;
    try {
      const st = stream(sys, T !== null ? { flow_kmol_h: flows, T_K: T, P_kPa: p } : { flow_kmol_h: flows, P_kPa: p, H_kW: H - x.reduce((a, v, k) => a + v * dH[k], 0) });
      const L = st.phases.find(q => q.type === "liquid"), V = st.phases.find(q => q.type === "vapour");
      if (!L) throw fail("OUT_OF_RANGE", `${who}: no liquid is left at ${st.T_K.toFixed(2)} K and ${+st.P_kPa.toPrecision(5)} kPa, so the reactions in water have no place.`);
      const liquid = w.read(st.T_K, L.composition), F = L.fraction * st.F_kmol_h * 1000 / 3600;   // mol/s; liquid: per mol of it
      const QL = F * liquid.m3, QV = V ? V.fraction * st.F_kmol_h * 1000 / 3600 * R * st.T_K / (p * 1000) : 0;
      return { x, st, liquid, QL, QV };
    } catch (e) { if (!isCheptaError(e)) throw e; refusal = e; return null; }
  }
  const rates = s => rx.map(r => {
    const q = reactionRate(r, { T_K: s.st.T_K, P_kPa: s.st.P_kPa, bases: { C: s.liquid.C, a: s.liquid.a } }, { userData: sys.userData });
    for (const t of q.warnings) if (!warnings.includes(t)) warnings.push(t);
    return q.r;
  });
  /** The largest extent of reaction k in the direction `sign` from x at which the mixture can be written. */
  function room(x, k, sign) {
    let lo = 0, hi = 2 * F0 / Math.min(...nus[k].filter(v => v).map(Math.abs));
    for (let i = 0; i < 80 && hi - lo > 1e-15 * F0; i++) { const m = (lo + hi) / 2; if (amounts(x.map((v, q) => (q === k ? v + sign * m : v)))) lo = m; else hi = m; }
    return lo;
  }
  const notes = () => {
    const out = [...warnings];
    for (const h of heats) for (const n of h.notes) if (!out.includes(n)) out.push(n);
    return out;
  };
  return { w, fin, F0, nus, heats, dH, at, rates, amounts, room, notes, why: () => refusal };
}

/**
 * Where a rising function f of t passes zero in [a, b], a <= 0 <= b, from the first trial t: false position kept inside the bracket, bisection where a value
 * is infinite. f gives { v, s }, or null where there is no state: such a t is a wall, and the search goes on between it and 0, where there is one.
 * @returns {{ s: object, stop: boolean, wall: boolean }}  stop: no zero, the end of the bracket is the answer; wall: the search ended at a place without a state
 */
function rootOf(f, { a, fa = -Infinity, b, fb = Infinity, t, tiny }) {
  let side = 0, walls = 0, best = null, wallA = false, wallB = false, endA = !Number.isFinite(fa), endB = true;
  for (let k = 0; k < 220 && b - a > tiny; k++) {
    if (k) { t = Number.isFinite(fa) && Number.isFinite(fb) && k % 3 !== 2 ? (a * fb - b * fa) / (fb - fa) : (a + b) / 2; if (!(t > a && t < b)) t = (a + b) / 2; }
    const q = f(t);
    // each refusal of the flash can take long: a dozen is enough to know that the search ends there
    if (!q) { if (++walls > 12) return { s: best, stop: false, wall: true }; if (t > 0) { b = t; fb = Infinity; wallB = true; endB = false; } else { a = t; fa = -Infinity; wallA = true; endA = false; } continue; }
    best = q.s;
    if (q.v === 0) return { s: best, stop: false, wall: false };
    if (q.v < 0) { if (t >= b) return { s: best, stop: true, wall: false }; a = t; fa = q.v; endA = wallA = false; if (side === -1 && Number.isFinite(fb)) fb /= 2; side = -1; }
    else { if (t <= a) return { s: best, stop: true, wall: false }; b = t; fb = q.v; endB = wallB = false; if (side === 1 && Number.isFinite(fa)) fa /= 2; side = 1; }
  }
  return { s: best, stop: endA || endB, wall: wallA || wallB };
}

const conversions = (sys, fin, flows) => Object.fromEntries(sys.ids.map((id, i) => [id, fin[i] > 0 && flows[i] < fin[i] * (1 - 1e-12) ? (fin[i] - flows[i]) / fin[i] : null]).filter(([, v]) => v != null));
function answer(sys, rx, c, s, r, inlet, extra) {
  const out = s.st, gen = out.flows.map((v, i) => v - c.fin[i]), heat_kW = sum(s.x.map((v, k) => v * c.dH[k]));
  return { out, reaction: { generation: gen, heat_kW, extents_kmol_h: Object.fromEntries(rx.map((q, k) => [q.id, s.x[k]])), keyConversion: conversions(sys, c.fin, out.flows),
    heats: Object.fromEntries(rx.map((q, k) => [q.id, { dH_J_mol: c.heats[k].dH_J_mol, from: c.heats[k].from, ...inWaterHeat(sys, q, out.T_K) }])),
    ...(r ? { rates: Object.fromEntries(rx.map((q, k) => [q.id, { r: r[k], units: q.rate.units }])) } : {}), water: waterReport(sys, out), ...extra } };
}
/** The heat of the reaction in dilute water at T, for a person to compare with a book; left out where a record is missing. */
export function inWaterHeat(sys, r, T) {
  if (r.phase !== "aqueous") return {};
  try { return { dH_water_J_mol: quietly(() => reactionProperties(r, T, { userData: sys.userData })).dH_J_mol }; } catch (e) { if (!isCheptaError(e)) throw e; return {}; }
}
const dutyOf = (spec, inlet, res) => spec.duty_kW ?? res.out.H_kW - inlet.H_kW + res.reaction.heat_kW;
/**
 * A reaction that ends before its rate or its equilibrium says so: right when a reactant is used up (a note); otherwise what it makes has no name among the
 * components, or the solution cannot be calculated there: an error, not an answer.
 */
function stoppedBy(sys, r, start, end, by) {
  if (by) throw by;
  const gone = Object.keys(r.species).find(q => r.species[q] < 0 && q !== "H2O" && !(end.liquid.C[q] > 1e-3 * start.liquid.C[q]));
  if (gone) return `${r.name}: ${waterName(gone, sys.userData)} is used up.`;
  const makes = Object.keys(r.species).filter(q => r.species[q] > 0 && isIon(q)).map(q => waterName(q, sys.userData)), acid = makes.length ? `the acid or the salt that ${makes.join(" and ")} forms here` : "the salt or the acid that forms here";
  throw fail("BAD_INPUT", `${r.name} goes on further than this simulation can write: what it makes needs a substance that is not a component (${sys.names.join(", ")}). What to do: add ${acid}, for example acetic acid beside sodium acetate; its flow in the feed can be zero.`);
}
const nothing = (c, who) => c.why() ?? fail("NO_CONVERGENCE", `${who}: the feed itself cannot be calculated.`);

// ---------------------------------------------------------------------------------------------------------------
// The stirred tank

export function ionCstr({ sys, inlet, spec, newton }) {
  const who = "CSTR", rx = spec.reactions, P = spec.P_kPa ?? inlet.P_kPa - spec.dP_kPa, c = reacting(sys, inlet, spec, rx, who, P);
  const given = spec.T_K != null ? { T: spec.T_K } : { H: inlet.H_kW + spec.duty_kW };
  const size = rx.map(r => (r.rate.per === "catalyst-mass" ? spec.W_kg : spec.V_m3 * (spec.phases === 2 ? spec.liquidFraction : 1)));
  const at = x => c.at(x, given), G = (s, k, part = 1) => s.x[k] - 3.6 * part * size[k] * c.rates(s)[k], stops = new Map();
  /** Reaction k alone, the others held. The rate at the start bounds the extent as long as it falls with the extent. */
  function solveOne(x, k) {
    const zero = x.map((v, i) => (i === k ? 0 : v)), s0 = at(zero);
    if (!s0) return null;
    const g0 = G(s0, k);
    stops.delete(k);
    if (g0 === 0) return s0;
    const sign = g0 < 0 ? 1 : -1, end = c.room(zero, k, sign);
    let by = null;
    const r = rootOf(t => { const q = at(zero.map((v, i) => (i === k ? sign * t : v))); if (!q) { by = c.why(); return null; } return { v: sign * G(q, k), s: q }; },
      { a: 0, fa: sign * g0, b: end, t: Math.min(end, Math.abs(g0)), tiny: 1e-14 * c.F0 });
    if (r.wall && by) throw by;
    if (r.stop) stops.set(k, null);
    return r.s ?? s0;
  }
  let s = null;
  if (!rx.length) s = at([]);   // a neutralisation tank
  else if (rx.length === 1) s = solveOne([0], 0);
  else {
    const all = part => x => { const q = at(x); if (!q) return null; const r = c.rates(q); return x.map((v, k) => v - 3.6 * part * size[k] * r[k]); }, fits = x => (c.amounts(x) ? [0] : [-1]);
    let x = newton(all(1), rx.map(() => 0), fits, c.F0);
    if (!x) { x = rx.map(() => 0); for (const part of [0.01, 0.03, 0.1, 0.3, 0.6, 1]) if (!(x = newton(all(part), x, fits, c.F0))) break; }
    if (x) s = at(x);
    else {
      x = rx.map(() => 0);
      for (let round = 0, moved = Infinity; round < 300 && moved > 1e-12 * c.F0; round++) {
        moved = 0;
        for (let k = 0; k < rx.length; k++) { s = solveOne(x, k); if (!s) break; moved = Math.max(moved, Math.abs(s.x[k] - x[k])); x = s.x; }
        if (!s) break;
        if (round === 299) s = null;
      }
    }
  }
  if (!s) throw at(rx.map(() => 0)) ? c.why() ?? fail("NO_CONVERGENCE", `${who}: the balance ξ = V r did not converge for ${rx.map(r => r.name).join(", ")}. Check the rate constants and their units (mol/(m3 s) per m3 of solution; 1 L/(mol s) is 0.001 m3/(mol s)).`) : nothing(c, who);
  const r = c.rates(s), res = answer(sys, rx, c, s, r, inlet, { kinetic: { kind: "cstr", T_K: s.st.T_K, P_kPa: P, V_m3: spec.V_m3 ?? null, W_kg: spec.W_kg ?? null,
    residence_s: spec.V_m3 ? spec.V_m3 * (spec.phases === 2 ? spec.liquidFraction : 1) / s.QL : null, Q_m3_h: s.QL * 3600, phases: spec.phases } });
  const notes = c.notes();
  for (const [k, by] of stops) notes.push(stoppedBy(sys, rx[k], at(rx.map(() => 0)), s, by));
  if (spec.phases !== 2 && s.QV > 1e-6 * s.QL) notes.push("Gas forms in the tank: the volume given is that of the solution, and the gas takes no part of it. For a volume shared with gas choose vapour and liquid (phases: 2).");
  if (rx.length && spec.duty_kW != null) notes.push("A CSTR with a given duty can have more than one steady state; this is the one with the smallest conversion that was met.");
  return { outlets: { out: res.out }, duty_kW: dutyOf(spec, inlet, res), notes, reaction: res.reaction };
}

// ---------------------------------------------------------------------------------------------------------------
// The tube

export function ionPfr({ sys, inlet, spec }) {
  const who = "Plug-flow reactor", rx = spec.reactions, nR = rx.length, P0 = spec.P_kPa ?? inlet.P_kPa, c = reacting(sys, inlet, spec, rx, who, P0), L = spec.L_m;
  if (spec.pressureDrop?.particle_m != null) throw fail("BAD_INPUT", `${who}: the Ergun pressure drop is for a gas; here a solution flows. Give the pressure drop itself (dP_kPa).`);
  const A = spec.tubes * Math.PI * spec.D_m ** 2 / 4, perimeter = spec.tubes * Math.PI * spec.D_m, iso = spec.T_K != null, drop = spec.pressureDrop?.dP_kPa ?? 0;
  if (!(P0 - drop > 0)) throw fail("BAD_INPUT", `${who}: the pressure drop (${drop} kPa) is larger than the inlet pressure (${P0} kPa).`);
  const iP = nR + (iso ? 0 : 1), y0 = [...rx.map(() => 0), ...(iso ? [] : [inlet.H_kW]), ...(drop ? [P0] : [])];
  let last = rx.map(() => 0);
  const stopped = new Set();
  let refused = null, times = 0;   // the last state that could not be calculated; after so many the tube ends there (each takes long)
  const state = y => {
    if (times > 25) throw refused;
    const x = y.slice(0, nR), given = { ...(iso ? { T: spec.T_K } : { H: y[nR] }), P: drop ? y[iP] : P0 };
    let s = c.at(x, given);
    if (s) return { s, over: false };
    if (c.why()) { times++; throw (refused = c.why()); }
    // beyond the end of a reactant: the nearest mixture there is, on the way from the last point
    let lo = 0, hi = 1;
    const to = t => x.map((v, k) => last[k] + t * (v - last[k]));
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (c.amounts(to(m))) lo = m; else hi = m; }
    s = c.at(to(lo), given);
    if (!s) throw c.why() ?? fail("NO_CONVERGENCE", "a reactant is used up.");
    return { s, over: true };
  };
  const rates = ({ s, over }) => {
    const r = c.rates(s);
    // a reaction that would take more of what is used up stands still
    const near = 1e-9 * c.F0;
    return r.map((v, k) => { if (!v || (!over && c.amounts(s.x.map((q, i) => (i === k ? q + Math.sign(v) * near : q))))) return v; if (over && c.amounts(s.x.map((q, i) => (i === k ? q + Math.sign(v) * near : q)))) return v; stopped.add(k); return 0; });
  };
  const share = (s, r) => (r.rate.per === "catalyst-mass" ? spec.bed_kg_m3 : spec.phases === 2 ? s.QL / (s.QL + s.QV) : 1);
  const F = y => {
    const q = state(y), r = rates(q), d = rx.map((v, k) => 3.6 * A * share(q.s, v) * r[k]);
    if (!iso) d.push(spec.duty_kW != null ? spec.duty_kW / L : spec.coolant.U_W_m2K * perimeter * (spec.coolant.T_K - q.s.st.T_K) / 1000);
    if (drop) d.push(-drop / L);
    return d;
  };
  const profile = [];
  let time = 0, end = null;
  const keep = (z, y) => {
    const q = state(y), s = q.s;
    last = s.x;
    const speed = A / (spec.phases === 2 ? s.QL + s.QV : s.QL), before = profile.at(-1);
    if (before) time += (z - before.z_m) * (speed + before.speed) / 2;
    profile.push({ z_m: z, V_m3: z * A, T_K: s.st.T_K, P_kPa: s.st.P_kPa, VF: s.st.VF, pH: s.liquid.pH, flows_kmol_h: s.st.flows, rates: rates(q), Q_m3_h: (s.QL + s.QV) * 3600, speed });
    end = s;
  };
  const start = c.at(rx.map(() => 0), { ...(iso ? { T: spec.T_K } : { H: inlet.H_kW }), P: P0 });
  if (!start) throw nothing(c, who);
  // the amounts that matter: a ten-millionth of what each reaction can turn over
  const zero = rx.map(() => 0), room = rx.map((_, k) => Math.max(1e-9 * c.F0, Math.min(1e-2 * c.F0, Math.max(c.room(zero, k, 1), c.room(zero, k, -1)))));
  let res;
  try { res = integrateStiff(F, y0, 0, L, { rtol: 1e-6, atol: [...room.map(v => 1e-7 * v), ...(iso ? [] : [1e-6 * Math.max(1, Math.abs(inlet.H_kW) * 1e-3)]), ...(drop ? [1e-6 * P0] : [])], h0: L / 200, maxSteps: 4000, onStep: keep }); } catch (e) {
    const p = profile.at(-1);
    if (refused && isCheptaError(e)) throw fail(refused.code, `${who}, at ${p ? p.z_m.toPrecision(3) : 0} m of ${L} m: ${refused.message}`, refused.details);
    throw fail(e.code === "OUT_OF_RANGE" ? e.code : "NO_CONVERGENCE", `${who}: the integration along the tube stopped${p ? ` at z = ${p.z_m.toPrecision(4)} m (${(p.T_K - 273.15).toFixed(2)} °C)` : ""}: ${e.message} Check the rate constants and their units, and the feed.`);
  }
  const s = end, r = profile.at(-1).rates, out = answer(sys, rx, c, s, r, inlet, { kinetic: { kind: "pfr", L_m: L, D_m: spec.D_m, tubes: spec.tubes, V_m3: A * L, phases: spec.phases, residence_s: time, steps: res.steps,
    profile: profile.map(({ speed: _s, ...p }) => p) } });
  const notes = c.notes();
  for (const k of stopped) notes.push(stoppedBy(sys, rx[k], start, s, null));
  if (start.liquid.beyond && !s.liquid.beyond) notes.push(`At the inlet of the tube: ${start.liquid.beyond}`);
  if (spec.phases === 2) notes.push("Vapour and liquid flow together without slip: each phase's share of the tube is its share of the volume flow.");
  else if (profile.some((p, i) => p.VF > 0 && i > 0)) notes.push("Gas forms in the tube, and with one phase it takes no room there: the time in the tube is too long. Choose vapour and liquid (phases: 2).");
  return { outlets: { out: out.out }, duty_kW: spec.duty_kW ?? out.out.H_kW - inlet.H_kW + out.reaction.heat_kW, notes, reaction: out.reaction };
}

// ---------------------------------------------------------------------------------------------------------------
// The equilibrium reactor

export function ionEquilibrium({ sys, inlet, spec }) {
  const who = "Equilibrium reactor", rx = spec.steps.map(s => s.reaction), approach = spec.steps.map(s => s.approach), P = spec.P_kPa ?? inlet.P_kPa - spec.dP_kPa, c = reacting(sys, inlet, spec, rx, who, P);
  const given = spec.T_K != null ? { T: spec.T_K } : { H: inlet.H_kW + spec.duty_kW }, at = x => c.at(x, given);
  const constant = (k, T) => equilibriumConstant(rx[k], T + (approach[k]?.dT_K ?? 0), { userData: sys.userData });
  /** ln of the reaction quotient over K: rises with the extent. */
  const g = (s, k) => {
    let up = 0, down = 0, v = -constant(k, s.st.T_K).lnK;
    for (const [id, nu] of Object.entries(rx[k].species)) { const q = s.liquid.lna[id]; if (q === undefined || q === -Infinity) { if (nu > 0) down++; else up++; } else v += nu * q; }
    return up && down ? NaN : up ? Infinity : down ? -Infinity : v;
  };
  const stops = new Map();
  function solveOne(x, k) {
    const a = -c.room(x, k, -1), b = c.room(x, k, 1), here = at(x);
    stops.delete(k);
    if (!here || !(b - a > 1e-14 * c.F0)) return here;
    const v0 = g(here, k);
    if (v0 === 0) return here;
    let by = null;
    // NaN: a reactant and a product are both missing, so nothing can be made
    if (Number.isNaN(v0)) return here;
    const r = rootOf(t => { const s = at(x.map((v, i) => (i === k ? v + t : v))); if (!s) { by = c.why(); return null; } const v = g(s, k); return { v: Number.isNaN(v) ? t : v, s }; },
      { ...(v0 < 0 ? { a: 0, fa: v0, b, t: b / 2 } : { a, b: 0, fb: v0, t: a / 2 }), tiny: 1e-14 * c.F0 });
    if (r.wall && by) throw by;
    if (r.stop) stops.set(k, null);
    return r.s ?? here;
  }
  const first = at(rx.map(() => 0));
  let s = first, x = rx.map(() => 0), rounds = 0;
  if (!s) throw nothing(c, who);
  for (let moved = Infinity; moved > 1e-11 * c.F0;) {
    if (++rounds > 400) throw fail("NO_CONVERGENCE", `${who}: the reactions ${rx.map(r => r.name).join(", ")} did not reach equilibrium together in ${rounds} rounds.`);
    moved = 0;
    for (let k = 0; k < rx.length; k++) { s = solveOne(x, k); if (!s) throw c.why() ?? nothing(c, who); if (rx.length > 1) moved = Math.max(moved, Math.abs(s.x[k] - x[k])); x = s.x; }
  }
  const full = x.slice();
  if (approach.some(a => a?.fraction != null)) { x = x.map((v, k) => v * (approach[k]?.fraction ?? 1)); s = at(x); if (!s) throw c.why() ?? nothing(c, who); }
  const T = s.st.T_K, K = rx.map((_, k) => constant(k, T)), residual = Math.max(0, ...rx.map((_, k) => (stops.has(k) || approach[k]?.fraction != null ? 0 : Math.abs(g(s, k)))));
  const res = answer(sys, rx, c, s, null, inlet, { equilibrium: { T_K: T, P_kPa: P, phase: "aqueous", phases: spec.phases, mode: spec.mode, residual, iterations: rounds,
    reactions: Object.fromEntries(rx.map((r, k) => [r.id, { lnK: K[k].lnK, K: Math.exp(K[k].lnK), T_K: T + (approach[k]?.dT_K ?? 0), from: K[k].from, approach: approach[k], equilibriumExtent: full[k] }])) } });
  const notes = [...new Set([...K.flatMap(k => [...k.warnings, ...k.notes]), ...c.notes()])];
  for (const [k, by] of stops) notes.push(stoppedBy(sys, rx[k], first, approach[k]?.fraction == null ? s : at(full), by));
  return { outlets: { out: res.out }, duty_kW: dutyOf(spec, inlet, res), notes, reaction: res.reaction };
}
