/**
 * What a design of heat exchangers between hot and cold streams does (layer 5; proposal 0031, step A5; docs/models/heat-exchangers.md). The person or an
 * assistant places the exchangers; this file calculates them, on the streams' own temperature-heat curves. It designs nothing and changes no flowsheet.
 *
 *   evaluateNetwork(targets, network, { on_problem }) → { exchangers, splits, streams, uncovered, remaining, targets, today, saved, units, unplaced, notes, warnings, ... }
 *   networkStudy(targets) → { evaluate, largestDuty }   the same for many designs in a row, and the largest duty that works at a place (a page needs both)
 *
 * targets   what utilityTargets returned (./heat-targets.js; also after JSON), or { dTmin_K, streams } with streams by hand, each with an id, as problemTable takes them
 * network   { dTmin_K, exchangers, splits }; without it the exchangers that the flowsheet has today (todaysNetwork)
 *   exchangers  { id, hot, cold, duty_kW | T_hot_out_K | T_cold_out_K, hot_after, cold_after, U }        between two streams, in counterflow
 *               { id, hot, utility: "cold", hot_after } or { id, cold, utility: "hot", cold_after }      a cooler or a heater; without a duty it takes the rest
 *               hot_after, cold_after: the exchanger that this stream leaves just before; null or left out: the first on that stream. Every stream is followed
 *               from its own inlet, so the cold one from its cold end. U: a number (W/(m² K)), { value }, { service } or { film }: then the area too
 *               level: the id of the utility that a heater or cooler uses; without it the first that fits, see below
 *   splits      { id: "S1", stream, branches: [0.6, 0.4], after }: "S1.1" as hot_after or cold_after is the start of its first branch, "S1" the place after the
 *               branches are together again. A branch has the stream's own curve with its share of the heat. A split inside a branch is refused
 * on_problem  "refuse" (default): the first problem is thrown, its exchanger named in the message and in details.exchanger.
 *             "unplaced": the exchanger is taken out with everything that stands after it, listed in `unplaced` with the reason, and the rest is calculated.
 *             For a design saved before the flowsheet changed: what is left in place has the inlets that its order gives it, nothing moves to another place.
 *
 * levels (step A4): networkStudy(targets, { levels }) and evaluateNetwork(targets, network, { levels }) take the site's utilities (./heat-levels.js, resolveLevels).
 * Every heater and cooler, and every stream that is still open, then has `level`, the id of the cheapest utility that keeps the smallest difference along its
 * whole duty, or null with `level_why`. Without levels nothing changes.
 *
 * Each exchanger comes back with its duty, its four temperatures, dT_min_K (the smallest difference anywhere along it: both curves are straight between their
 * corners, so it lies at a corner of one of them), cross_pinch_kW, largest_duty_kW (what it could move at this place with the smallest difference allowed, while
 * the others keep their duties) and `bands`, its place on the two composite curves: { from, to } as { H_kW, T_K } in the direction of flow, and `share`, its part
 * of the heat of that stretch (below 1 where other streams lie in the same temperatures). A difference of zero or less is an error, never an answer.
 *
 * What holds for every design (test/heat-network.test.js): heating of the design − least heating = heat across the pinch in exchangers and where branches mix
 * + heaters below the pinch + coolers above it. `misplaced` has the parts.
 *
 * Sources
 *  - The number of units: S + L − C, for S streams with their utilities, L loops and C separate parts, so usually S − 1, counted on each side of the pinch for a
 *    design with the least heating: J. G. Mann, Process Integration, dissertation, Virginia Tech (1999), chapter 3, eqns. 3.1 to 3.3, http://hdl.handle.net/10919/29336
 *    (free to read, read 2026-12-29). It is a guide, not a limit: M. Bagajewicz and G. Valtinson, On the Minimum Number of Units in Heat Exchanger Networks (2014, the
 *    author's copy at ou.edu, read 2026-12-29), show a case that needs one more; streams that happen to match exactly need fewer.
 *  - The area of a stretch from the logarithmic mean difference, and U: ../units/heat-exchange.js (Lienhard and Lienhard, eqn. 3.13).
 * Units: K, kW, m², W/(m² K).
 */
import { fail } from "../util/errors.js";
import { overallU } from "../units/heat-exchange.js";
import { problemTable, DTMIN_DEFAULT_K, NEGLIGIBLE_SHARE } from "./heat-targets.js";
import { EXCHANGER_KEYS, checkNetworkShape } from "./heat-settings.js";
import { levelFor } from "./heat-levels.js";

const CROSS_K = 1e-6;     // a difference of this or less is a temperature cross
const CURVE_K = 0.05;     // the curves are followed to 0.02 K: a difference is called too small only when more than this is missing
const LITTLE = 1e-6;      // a part of a stream's heat that is rounding
const sum = v => v.reduce((a, b) => a + b, 0);
const n4 = x => +Number(x).toPrecision(5);
const floor4 = x => { const d = 10 ** (Math.floor(Math.log10(x)) - 3); return +(Math.floor(x / d) * d).toPrecision(4); };
const C = T => `${(T - 273.15).toFixed(1)} °C`;
const num = v => typeof v === "number" && Number.isFinite(v);

/** The utility of each heater and cooler of the flowsheet as it is today: [{ id, stream, side, kW, level, level_why }]. */
export function todaysLevels(targets, levels) {
  const streams = new Map(targets.streams.map(s => [s.id, s]));
  return targets.blocks.map(b => {
    const s = streams.get(b.stream), c = curveOf(s), side = b.duty_kW > 0 ? "hot" : "cold", l = levelFor(part(c, 0, c.total), side, levels, targets.dTmin_K);
    return { id: b.id, stream: b.stream, side, kW: Math.abs(b.duty_kW), level: l.id, ...(l.id == null ? { level_why: l.why } : { dT_min_K: l.dT_min_K }) };
  });
}

/** The exchangers that the flowsheet has now, as a design to start from. */
export const todaysNetwork = targets => ({ exchangers: (targets?.matches ?? []).map(m => ({ id: m.id, hot: m.hot, cold: m.cold, duty_kW: m.duty_kW })) });

/** The design with every unit that stands directly after `from` on `stream` put after `to` instead. */
export function relinked(network, stream, from, to) {
  const put = (x, key) => { const { [key]: was, ...rest } = x; return (was ?? null) === from ? { ...rest, ...(to != null ? { [key]: to } : {}) } : x; };
  return { ...network, exchangers: network.exchangers.map(x => (x.hot === stream ? put(x, "hot_after") : x.cold === stream ? put(x, "cold_after") : x)),
    ...(network.splits ? { splits: network.splits.map(x => (x.stream === stream ? put(x, "after") : x)) } : {}) };
}
/** The design without one exchanger: what stood after it moves up. */
export function without(network, id) {
  const x = network.exchangers.find(q => q.id === id);
  if (!x) return network;
  let out = { ...network, exchangers: network.exchangers.filter(q => q !== x) };
  for (const side of ["hot", "cold"]) if (x[side] != null) out = relinked(out, x[side], id, x[`${side}_after`] ?? null);
  return out;
}

// ---------------------------------------------------------------------------------------
// A stream's curve: straight pieces over the heat it has exchanged, h, from its inlet on

function curveOf(s) {
  const pieces = [];
  let h = 0;
  for (const g of s.segments ?? [{ T_from_K: s.T_supply_K, T_to_K: s.T_target_K, duty_kW: s.duty_kW ?? s.CP_kW_K * Math.abs(s.T_target_K - s.T_supply_K) }]) {
    if (!(g.duty_kW > 0)) continue;
    pieces.push({ a: h, b: h + g.duty_kW, Ta: g.T_from_K, Tb: g.T_to_K });
    h += g.duty_kW;
  }
  return { pieces, total: h };
}
const within = (p, h) => p.Ta + (p.Tb - p.Ta) * Math.min(1, Math.max(0, (h - p.a) / (p.b - p.a)));

/** The part of a curve between two heats, for a branch with `share` of the flow: [{ q, T0, T1 }]. */
function part(curve, h0, h1, share = 1) {
  const out = [];
  for (const p of curve.pieces) {
    const a = Math.max(p.a, h0), b = Math.min(p.b, h1);
    if (b > a) out.push({ q: (b - a) * share, T0: within(p, a), T1: within(p, b) });
  }
  return out;
}
/** The temperature after the heat h; at a step, the side that belongs to what comes next. */
const tempAt = (curve, h) => within(curve.pieces.find(p => h < p.b) ?? curve.pieces.at(-1), h);

/** The heats at which the curve is within w of T: [first, last], or null. */
function heatsAt(curve, T, w) {
  let lo = null, hi = null;
  for (const p of curve.pieces) {
    const f = t => (p.Tb === p.Ta ? null : (t - p.Ta) / (p.Tb - p.Ta));
    let u, v;
    if (p.Ta === p.Tb) { if (Math.abs(p.Ta - T) > w) continue; [u, v] = [0, 1]; } else {
      [u, v] = [f(T - w), f(T + w)].sort((x, y) => x - y);
      if (v < 0 || u > 1) continue;
      u = Math.max(0, u); v = Math.min(1, v);
    }
    lo ??= p.a + u * (p.b - p.a); hi = p.a + v * (p.b - p.a);
  }
  return lo == null ? null : [lo, hi];
}

/** Both sides along an exchanger in counterflow, from the hot inlet: stretches where both curves are straight. */
function along(hot, cold) {
  const H = hot.map(p => ({ ...p })), K = cold.map(p => ({ q: p.q, T0: p.T1, T1: p.T0 })).reverse(), out = [];
  const same = 1e-10 * sum(hot.map(p => p.q));   // corners this close are one corner
  let i = 0, j = 0, x = 0, y = 0, q = 0;   // x, y: the heat already used of piece i and piece j
  const at = (p, u) => p.T0 + (p.T1 - p.T0) * Math.min(1, u / p.q);
  while (i < H.length && j < K.length) {
    const left = H[i].q - x, right = K[j].q - y, d = Math.min(left, right);
    out.push({ q0: q, q1: q + d, Th0: at(H[i], x), Th1: at(H[i], x + d), Tc0: at(K[j], y), Tc1: at(K[j], y + d) });
    q += d;
    if (left <= right + same) { i++; x = 0; } else x += d;
    if (right <= left + same) { j++; y = 0; } else y += d;
  }
  return out;
}
function closest(stretches) {
  let m = null;
  for (const z of stretches) for (const [q, Th, Tc] of [[z.q0, z.Th0, z.Tc0], [z.q1, z.Th1, z.Tc1]]) if (!m || Th - Tc < m.dT) m = { dT: Th - Tc, q, Th, Tc };
  return m;
}
/** U A, W/K, with the logarithmic mean difference of each stretch. */
const conductance = stretches => sum(stretches.map(z => {
  const a = z.Th0 - z.Tc0, b = z.Th1 - z.Tc1, r = a / b;
  return 1000 * (z.q1 - z.q0) / (Math.abs(r - 1) < 1e-6 ? (a + b) / 2 : (a - b) / Math.log(r));
}));

// ---------------------------------------------------------------------------------------
// The input

const problem = (id, reason, text, more = {}) => fail("BAD_INPUT", `Heat network: ${id}: ${text}`, { reason, ...(more.split ? { split: id } : { exchanger: id }), where: [{ exchanger: id, message: text }], ...more });
const broken = text => fail("BAD_INPUT", `Heat network: ${text}`, { reason: "NETWORK", where: [{ field: "network" }] });

/** One exchanger or split of the design, checked against the streams there are. */
function checkUnit(x, streams, all) {
  const strange = Object.keys(x).filter(k => !EXCHANGER_KEYS.includes(k));
  if (strange.length) throw problem(x.id, "UNKNOWN_KEY", `unknown key "${strange[0]}". Known: ${EXCHANGER_KEYS.join(", ")}.`);
  const util = x.utility ?? null;
  if (util != null && !["hot", "cold"].includes(util)) throw problem(x.id, "UTILITY", "utility is \"hot\" (a heater) or \"cold\" (a cooler).");
  if (x.level != null && !util) throw problem(x.id, "LEVEL", "level names the utility of a heater or cooler, and this exchanger has two streams.");
  if (x.level != null && typeof x.level !== "string") throw problem(x.id, "LEVEL", "level is the id of a utility.");
  const sides = util === "hot" ? ["cold"] : util === "cold" ? ["hot"] : ["hot", "cold"];
  for (const side of ["hot", "cold"]) {
    const name = x[side];
    if (!sides.includes(side)) {
      if (name != null || x[`${side}_after`] != null || x[`T_${side}_out_K`] != null) throw problem(x.id, "UTILITY", `with utility "${util}" it is a ${util === "hot" ? "heater of a cold" : "cooler of a hot"} stream: leave the ${side} side out.`);
      continue;
    }
    checkStream(x.id, name, side, streams, all);
    const a = x[`${side}_after`];
    if (a != null && typeof a !== "string") throw problem(x.id, "ORDER", `${side}_after is the id of an exchanger, or null.`);
  }
  const given = ["duty_kW", "T_hot_out_K", "T_cold_out_K"].filter(k => x[k] != null);
  if (given.length > 1 || (!given.length && !util)) throw problem(x.id, "DUTY", "give one of duty_kW, T_hot_out_K and T_cold_out_K.");
  if (given.length && !(num(x[given[0]]) && x[given[0]] > 0)) throw problem(x.id, "DUTY", `${given[0]} must be a number above 0 (got ${JSON.stringify(x[given[0]])}).`);
}
function checkStream(id, name, side, streams, all, split = null) {
  const s = streams.get(name), more = split ? { split } : {};
  if (!s) {
    const out = all.find(q => q.id === name), list = [...streams.values()].filter(q => !side || q.kind === side).map(q => q.id);
    if (out) throw problem(id, "LEFT_OUT", `the stream ${name} is not counted (${out.reason ?? "left out"}), so it cannot exchange heat here.`, more);
    throw problem(id, "UNKNOWN_STREAM", `there is no ${side ? `${side} ` : ""}stream ${JSON.stringify(name ?? null)}. There ${list.length === 1 ? "is" : "are"}: ${list.join(", ") || "none"}.`, more);
  }
  if (side && s.kind !== side) throw problem(id, "WRONG_SIDE", `${name} is a ${s.kind} stream (it ${s.kind === "hot" ? "gives" : "takes"} heat), so it cannot be the ${side} side.`, more);
}

// ---------------------------------------------------------------------------------------
// The order along each stream

/** The chain of units and splits of each stream: Map id → [{ unit | split, chains }]; every unit gets place[side] = { stream, chain, i, split, k }. */
function lineUp(units, splits, streams) {
  const place = new Map(units.map(u => [u.id, {}])), chains = new Map(), unitOf = new Map(units.map(u => [u.id, u])), splitOf = new Map(splits.map(s => [s.id, s]));
  const branch = a => { const m = /^(.*)\.(\d+)$/.exec(a ?? ""), s = m && splitOf.get(m[1]); return s && +m[2] >= 1 && +m[2] <= s.branches.length ? { s, k: +m[2] - 1 } : null; };
  for (const [id, s] of streams) {
    const mine = [...units.filter(u => u[s.kind] === id).map(u => ({ id: u.id, unit: u, after: u[`${s.kind}_after`] ?? null })), ...splits.filter(q => q.stream === id).map(q => ({ id: q.id, split: q, after: q.after ?? null }))];
    const next = new Map(), wrong = (m, text) => problem(m.id, "ORDER", text, m.split ? { split: m.id } : {});
    for (const m of mine) {
      if (m.after != null && !mine.some(q => q.id === m.after) && branch(m.after)?.s.stream !== id) throw wrong(m, unitOf.has(m.after) || splitOf.has(m.after) || branch(m.after) ? `it stands after ${m.after}, which is not on the stream ${id}.` : `it stands after ${m.after}, and there is no exchanger or split of that name.`);
      const other = next.get(m.after);
      if (other) throw wrong(m, m.after == null ? `${other.id} and ${m.id} are both the first on ${id}: say with ${m.split ? "after" : `${s.kind}_after`} which one follows the other.` : `${other.id} and ${m.id} both stand directly after ${m.after} on ${id}.`);
      next.set(m.after, m);
    }
    const seen = new Set(), walk = (start, inside) => {
      const chain = [];
      for (let m = next.get(start); m; m = next.get(m.id)) {
        if (inside && m.split) throw wrong(m, `a split inside a branch (${start}) is not calculated: give the first split more branches.`);
        seen.add(m.id);
        if (m.split) { chain.push({ split: m.split, branches: m.split.branches.map((_, k) => walk(`${m.id}.${k + 1}`, true)) }); continue; }
        place.get(m.id)[s.kind] = { stream: id, chain, i: chain.length, ...(inside ? branch(start) : {}) };
        chain.push({ unit: m.unit });
      }
      return chain;
    };
    chains.set(id, walk(null, false));
    const lost = mine.filter(m => !seen.has(m.id));
    if (lost.length) throw wrong(lost[0], `the order along ${id} goes in a circle: ${lost.map(m => `${m.id} after ${m.after}`).join(", ")}.`);
  }
  return { place, chains };
}

// ---------------------------------------------------------------------------------------
// One calculation; throws at the first problem

function calculate(ctx, units, splits, quick = false) {
  const { streams, all, dT, side, bandOf } = ctx;
  for (const s of splits) {
    const strange = Object.keys(s).filter(k => !["id", "stream", "branches", "after"].includes(k)), bad = (reason, text) => problem(s.id, reason, text, { split: s.id });
    if (strange.length) throw bad("UNKNOWN_KEY", `unknown key "${strange[0]}". Known: id, stream, branches, after.`);
    checkStream(s.id, s.stream, null, streams, all, s.id);
    if (!Array.isArray(s.branches) || s.branches.length < 2 || !s.branches.every(f => num(f) && f > 0) || Math.abs(sum(s.branches) - 1) > 1e-3) throw bad("SHARES", "branches is a list of two or more shares of the flow that add up to 1, for example [0.6, 0.4].");
  }
  for (const u of units) checkUnit(u, streams, all);
  const { place, chains } = lineUp(units, splits, streams), shareOf = p => (p.s ? p.s.branches[p.k] / sum(p.s.branches) : 1);
  const curve = p => streams.get(p.stream).curve;

  // the duties. An outlet temperature asks for the heat exchanged before it on that stream, so those duties come first
  const duty = new Map(), busy = [];
  const itemDuty = it => (it.unit ? dutyOf(it.unit) : sum(it.branches.flat().map(x => dutyOf(x.unit))));
  const splitStart = p => { const top = chains.get(p.stream); return sum(top.slice(0, top.findIndex(it => it.split === p.s)).map(itemDuty)); };
  /** Where an exchanger begins on the stream's curve, h, and what one kW of it moves there. */
  const start = p => { const f = shareOf(p), before = sum(p.chain.slice(0, p.i).map(itemDuty)); return p.s ? splitStart(p) + before / f : before; };
  function dutyOf(u) {
    if (duty.has(u.id)) return duty.get(u.id);
    if (busy.includes(u.id)) { const ring = busy.slice(busy.indexOf(u.id)); throw problem(u.id, "CIRCLE", `the duties of ${ring.join(" and ")} wait for each other, because each is given by an outlet temperature that needs the other: give one of them as duty_kW.`); }
    busy.push(u.id);
    const pl = place.get(u.id), key = u.T_hot_out_K != null ? "hot" : u.T_cold_out_K != null ? "cold" : null;
    let q = u.duty_kW;
    if (key) {
      const p = pl[key], c = curve(p), T = u[`T_${key}_out_K`], h0 = start(p), rest = c.total - h0, ends = [tempAt(c, h0), c.pieces.at(-1).Tb];
      const exact = heatsAt(c, T, 1e-7), wide = heatsAt(c, T, 0.02);
      const h = exact ? (exact[0] + exact[1]) / 2 : Math.abs(T - ends[1]) <= CURVE_K ? c.total : null;
      if (h == null || h - h0 <= LITTLE * c.total) throw problem(u.id, "OUTLET", `${p.stream} is at ${C(ends[0])} where it enters and at ${C(ends[1])} at its end: an outlet of ${C(T)} is not between them.`);
      if (wide && wide[1] - wide[0] > 0.02 * c.total) throw problem(u.id, "OUTLET", `${p.stream} is at ${C(T)} over a long stretch (it boils, condenses or is held there), so this outlet does not tell the duty: give duty_kW (${n4(rest * shareOf(p))} kW are left).`);
      q = (h - h0) * shareOf(p);
    } else if (q == null) {
      const p = pl.hot ?? pl.cold;
      if (p.s || p.i < p.chain.length - 1) throw problem(u.id, "DUTY", p.s ? "on a branch it needs duty_kW or an outlet temperature." : `without duty_kW it takes the rest of ${p.stream}, so nothing can stand after it: give its duty, or put it last.`);
      q = curve(p).total - start(p);
      if (!(q > LITTLE * curve(p).total)) throw problem(u.id, "DUTY", `nothing of ${p.stream} is left for it: take it out.`);
    }
    busy.pop(); duty.set(u.id, q);
    return q;
  }
  for (const u of units) dutyOf(u);
  // an exchanger that wants more than its stream has left
  for (const u of units) for (const p of Object.values(place.get(u.id))) {
    const c = curve(p), f = shareOf(p), left = (c.total - start(p)) * f;
    if (duty.get(u.id) > left + LITTLE * c.total) throw problem(u.id, "TOO_MUCH", `it moves ${n4(duty.get(u.id))} kW, and ${p.stream}${p.s ? ` (branch ${p.s.id}.${p.k + 1})` : ""} has only ${n4(Math.max(0, left))} kW left at this place.`, { available_kW: Math.max(0, left), stream: p.stream });
  }

  /** The part of the stream of place p that a duty q at this place covers. */
  const piece = (p, q) => { const f = shareOf(p), h0 = start(p); return part(curve(p), h0, Math.min(curve(p).total, h0 + q / f), f); };
  /** What the stream could give here while the others keep their duties. */
  const room = (p, q) => {
    // a heater or cooler that takes the rest makes room
    const free = items => sum(items.filter(it => it.unit?.utility && it.unit.duty_kW == null && it.unit.T_hot_out_K == null && it.unit.T_cold_out_K == null).map(itemDuty));
    const c = curve(p), top = chains.get(p.stream), rest = c.total - sum(top.map(itemDuty)) + free(top) + q;
    return p.s ? Math.min(rest, (c.total - splitStart(p)) * shareOf(p) - sum(p.chain.map(itemDuty)) + q) : rest;
  };
  const load = (kind, pieces) => ({ kind, segments: pieces.map(x => ({ T_from_K: x.T0, T_to_K: x.T1, duty_kW: x.q })) });
  const end = (p, pieces) => ({ stream: p.stream, ...(p.s ? { branch: `${p.s.id}.${p.k + 1}` } : {}), T_in_K: pieces[0].T0, T_out_K: pieces.at(-1).T1 });
  /** The utility of a heater or cooler; nothing when no levels were given. */
  const level = (kind, ps, wanted = null, id = null) => {
    if (!ctx.levels) return {};
    const l = levelFor(ps, kind === "hot" ? "cold" : "hot", ctx.levels, dT, wanted);
    if (wanted != null && l.id == null) throw problem(id, "LEVEL", l.why);
    return { level: l.id, ...(l.id != null ? { level_dT_min_K: l.dT_min_K } : { level_why: l.why }) };
  };
  const small = LITTLE * ctx.scale, clean = v => (Math.abs(v) <= small ? 0 : v);

  const exchangers = units.map(u => {
    const pl = place.get(u.id), q = duty.get(u.id), warnings = [];
    if (u.utility) {
      if (quick) return { id: u.id, dT_min_K: null };
      const kind = u.utility === "hot" ? "cold" : "hot", ps = piece(pl[kind], q), s = side(load(kind, ps));
      return { id: u.id, kind: kind === "hot" ? "cooler" : "heater", duty_kW: q, hot: null, cold: null, [kind]: end(pl[kind], ps), dT_min_K: null, misplaced_kW: clean(kind === "hot" ? s.above_kW : s.below_kW), bands: { [kind]: bandOf(kind, ps) }, warnings, ...level(kind, ps, u.level, u.id) };
    }
    const h = piece(pl.hot, q), c = piece(pl.cold, q), z = along(h, c), m = closest(z);
    if (quick) {
      if (!(m.dT > CROSS_K)) throw problem(u.id, "TEMPERATURE_CROSS", "the temperatures cross.", { at: { q_kW: m.q, T_hot_K: m.Th, T_cold_K: m.Tc } });
      return { id: u.id, dT_min_K: m.dT, at: { q_kW: m.q, T_hot_K: m.Th, T_cold_K: m.Tc } };
    }
    // the smallest difference only falls when the duty grows, so the largest duty is found by halving
    const cap = Math.min(room(pl.hot, q), room(pl.cold, q)), fits = v => (closest(along(piece(pl.hot, v), piece(pl.cold, v)))?.dT ?? Infinity) >= dT - 1e-9;
    let largest = cap;
    if (!(cap > small)) largest = Math.max(0, cap); else if (!fits(cap)) { let lo = 0, hi = cap; for (let i = 0; i < 40; i++) { const v = (lo + hi) / 2; if (fits(v)) lo = v; else hi = v; } largest = clean(lo); }
    const could = largest > small ? `With ${n4(dT)} K it can move at most ${floor4(largest)} kW at this place.` : `No duty here leaves ${n4(dT)} K: the streams meet already too close.`;
    const where = m.q <= LITTLE * q ? "where the hot stream enters" : m.q >= q * (1 - LITTLE) ? "where the hot stream leaves" : `inside, after ${n4(m.q)} of its ${n4(q)} kW`;
    if (!(m.dT > CROSS_K)) throw problem(u.id, "TEMPERATURE_CROSS", `the temperatures cross ${where}: ${pl.hot.stream} is at ${C(m.Th)} and ${pl.cold.stream} at ${C(m.Tc)}, so no heat can flow. ${could}`, { at: { q_kW: m.q, T_hot_K: m.Th, T_cold_K: m.Tc }, largest_duty_kW: largest });
    if (m.dT < dT - CURVE_K) warnings.push({ code: "SMALL_DIFFERENCE", exchanger: u.id, message: `${u.id}: only ${n4(m.dT)} K between the streams ${where}, less than the ${n4(dT)} K you chose. ${could}` });
    const above = { hot: side(load("hot", h)).above_kW, cold: side(load("cold", c)).above_kW };
    const out = { id: u.id, kind: "exchanger", duty_kW: q, hot: { ...end(pl.hot, h), above_pinch_kW: clean(above.hot) }, cold: { ...end(pl.cold, c), above_pinch_kW: clean(above.cold) }, dT_min_K: m.dT, dT_min_at: { q_kW: m.q, T_hot_K: m.Th, T_cold_K: m.Tc, inside: m.q > LITTLE * q && m.q < q * (1 - LITTLE) },
      cross_pinch_kW: clean(above.hot - above.cold), largest_duty_kW: largest, bands: { hot: bandOf("hot", h), cold: bandOf("cold", c) }, warnings };
    if (u.U != null) {
      const mean = z2 => sum(z2.map(x => x.q * (x.T0 + x.T1) / 2)) / sum(z2.map(x => x.q)), UA = conductance(z);
      let U;
      try { U = overallU(u.U, { T_wall_K: (mean(h) + mean(c)) / 2 }); } catch (e) { if (!e.code) throw e; throw problem(u.id, "U", e.message); }
      Object.assign(out, { area_m2: UA / U.U_W_m2K, U_W_m2K: U.U_W_m2K, U_how: U.how, UA_kW_K: UA / 1000 });
    }
    return out;
  });

  if (quick) return { exchangers };

  // branches that come together at different temperatures: heat falls from one to the other, perhaps across the pinch
  const splitsOut = splits.map(s => {
    const kind = streams.get(s.stream).kind, p0 = { stream: s.stream, s, k: 0 }, h0 = splitStart(p0), c = streams.get(s.stream).curve, item = chains.get(s.stream).find(it => it.split === s), total = sum(s.branches);
    const branches = s.branches.map((b, k) => { const f = b / total, q = sum(item.branches[k].map(itemDuty)); return { id: `${s.id}.${k + 1}`, share: f, order: item.branches[k].map(x => x.unit.id), duty_kW: q, T_out_K: q > 0 ? part(c, h0, h0 + q / f, f).at(-1).T1 : tempAt(c, h0), pieces: part(c, h0, h0 + q / f, f) }; });
    const q = sum(branches.map(b => b.duty_kW)), joined = part(c, h0, h0 + q), above = list => (list.length ? side(load(kind, list)).above_kW : 0);
    const d = sum(branches.map(b => above(b.pieces))) - above(joined);
    return { id: s.id, stream: s.stream, T_in_K: tempAt(c, h0), T_joined_K: joined.at(-1)?.T1 ?? tempAt(c, h0), branches: branches.map(({ pieces: _p, ...b }) => b), cross_pinch_kW: clean(kind === "hot" ? -d : d) };
  });

  // what each stream still needs
  const list = [...streams.values()].map(s => {
    const items = chains.get(s.id), used = Math.min(s.curve.total, sum(items.map(itemDuty))), left = s.curve.total - used <= LITTLE * s.curve.total ? 0 : s.curve.total - used;
    const own = items.flatMap(it => (it.unit ? [it.unit] : it.branches.flat().map(x => x.unit))), util = sum(own.filter(u => u.utility).map(dutyOf));
    const ps = left ? part(s.curve, used, s.curve.total) : [], p = left ? side(load(s.kind, ps)) : null;
    return { id: s.id, kind: s.kind, T_supply_K: s.curve.pieces[0].Ta, T_target_K: s.curve.pieces.at(-1).Tb, duty_kW: s.curve.total, exchanged_kW: sum(own.filter(u => !u.utility).map(dutyOf)), utility_kW: util, left_kW: left,
      T_reached_K: left ? ps[0].T0 : s.curve.pieces.at(-1).Tb, order: items.map(it => (it.unit ? it.unit.id : it.split.id)), ...(left ? { misplaced_kW: clean(s.kind === "hot" ? p.above_kW : p.below_kW), band: bandOf(s.kind, ps), ...level(s.kind, ps) } : {}) };
  });
  return { exchangers, splits: splitsOut, streams: list };
}

/** A stretch of a composite curve ([[H, T], ...] from the coldest) that belongs to some pieces, in the direction of flow. */
function bandMaker(composite) {
  // at a step of the curve the piece has the heat of the step only when it is at that temperature itself
  const heat = (c, T, low) => {
    if (T <= c[0][1] && !(low === false && T === c[0][1])) return c[0][0];
    const hits = c.filter(p => Math.abs(p[1] - T) <= 1e-6);
    if (hits.length) return low ? hits[0][0] : hits.at(-1)[0];
    const i = c.findIndex(p => p[1] > T);
    return i < 0 ? c.at(-1)[0] : c[i - 1][0] + (c[i][0] - c[i - 1][0]) * (T - c[i - 1][1]) / (c[i][1] - c[i - 1][1]);
  };
  return (kind, pieces) => {
    const c = composite[kind], Ts = pieces.flatMap(p => [p.T0, p.T1]), lo = Math.min(...Ts), hi = Math.max(...Ts), flat = T => pieces.some(p => Math.abs(p.T0 - T) <= 1e-6 && Math.abs(p.T1 - T) <= 1e-6);
    const a = { H_kW: heat(c, lo, flat(lo)), T_K: lo }, b = { H_kW: heat(c, hi, !flat(hi)), T_K: hi }, width = b.H_kW - a.H_kW;
    return { ...(kind === "hot" ? { from: b, to: a } : { from: a, to: b }), share: width > 0 ? Math.min(1, sum(pieces.map(p => p.q)) / width) : 1 };
  };
}

// ---------------------------------------------------------------------------------------

/**
 * Many designs on the same targets, as a page needs them: the problem table is calculated once.
 *   evaluate(network, { on_problem })  what evaluateNetwork returns
 *   largestDuty(network, id)           { duty_kW, limit }: the largest duty of exchanger `id` (whatever duty it has now) with which it keeps the smallest
 *     difference and no other exchanger of the design fails or comes closer than that (one that is closer already may not come closer still). limit says
 *     what stops it: { reason: "DIFFERENCE", exchanger, at: { q_kW, T_hot_K, T_cold_K } | null }, { reason: "STREAM", stream } (it takes all that is left), or the
 *     reason of a refusal with its exchanger and message. duty_kW 0: nothing works at that place.
 */
export function networkStudy(targets, { levels = null } = {}) {
  if (!targets || typeof targets !== "object" || !Array.isArray(targets.streams)) throw fail("BAD_INPUT", "Heat network: the first argument is what utilityTargets returned, or { dTmin_K, streams } with streams of your own.");
  const counted = targets.streams.filter(s => s?.included !== false), ids = counted.map(s => s?.id);
  if (!ids.every(id => typeof id === "string" && id) || new Set(ids).size < ids.length) throw fail("BAD_INPUT", "Heat network: every stream needs its own id.");
  const base = targets.dTmin_K ?? DTMIN_DEFAULT_K, made = new Map();
  /** The problem table and the streams' curves for a smallest difference, once. */
  const ready = dT => {
    if (made.has(dT)) return made.get(dT);
    const { side, ...t } = problemTable(counted, { dTmin_K: dT }), streams = new Map(counted.map(s => [s.id, { id: s.id, kind: s.kind, curve: curveOf(s) }]).filter(([, s]) => s.curve.total > 0)), scale = sum([...streams.values()].map(s => s.curve.total));
    const v = { t, ctx: { streams, all: targets.streams, levels, dT, side, scale, bandOf: bandMaker(t.composite) } };
    made.set(dT, v);
    return v;
  };
  const checked = (network, o) => {
    const strange = Object.keys(o ?? {}).filter(k => k !== "on_problem");
    if (strange.length || !["refuse", "unplaced", undefined].includes(o?.on_problem)) throw fail("BAD_INPUT", "Heat network: the only option is on_problem, \"refuse\" or \"unplaced\".");
    checkNetworkShape(network, broken);
    return ready(network.dTmin_K ?? base);
  };
  return {
    evaluate(network, o = {}) {
      const own = network == null, design = own ? todaysNetwork(targets) : network, { t, ctx } = checked(design, o);
      return report(targets, design, own, base, t, ctx, settle(ctx, design, own || o?.on_problem === "unplaced"));
    },
    largestDuty(network, id) {
      const { ctx } = checked(network), mine = network.exchangers.find(x => x.id === id && !x.utility);
      if (!mine) throw broken(`there is no exchanger ${id} between two streams.`);
      const { duty_kW: _q, T_hot_out_K: _h, T_cold_out_K: _c, ...at } = mine, of = q => ({ ...at, duty_kW: q });
      checkUnit(of(1), ctx.streams, ctx.all);
      const cap = Math.min(ctx.streams.get(mine.hot).curve.total, ctx.streams.get(mine.cold).curve.total), tiny = 1e-5 * cap, dT = ctx.dT - 1e-9, put = (units, q) => units.map(x => (x.id === id ? of(q) : x));
      // with next to no duty: what does not work without this exchanger either does not count against it
      const worked = new Set(settle(ctx, without(network, id), true, true).units.map(u => u.id)), start = settle(ctx, { exchangers: put(network.exchangers, tiny), splits: network.splits }, true, true), lost = start.unplaced.find(u => u.id === id) ?? start.unplaced.find(u => worked.has(u.id));
      if (lost) return { duty_kW: 0, limit: { reason: lost.reason, exchanger: lost.id, message: lost.message, ...(lost.at ? { at: lost.at } : {}) } };
      const before = new Map(start.r.exchangers.map(x => [x.id, x.dT_min_K])), first = start.r.exchangers.find(x => x.id === id), least = x => (x.id === id ? dT : Math.min(dT, before.get(x.id) - 1e-9));
      if (first.dT_min_K < dT) return { duty_kW: 0, limit: { reason: "DIFFERENCE", exchanger: id, at: first.at } };
      const stops = q => {
        let r;
        try { r = calculate(ctx, put(start.units, q), start.splits, true); } catch (e) {
          if (e.code !== "BAD_INPUT" || !e.details?.exchanger) throw e;
          const { reason, exchanger, stream, at: where } = e.details;
          return reason === "TOO_MUCH" ? { reason: "STREAM", stream, exchanger } : reason === "TEMPERATURE_CROSS" ? { reason: "DIFFERENCE", exchanger, at: where } : { reason, exchanger, message: e.message.replace(/^Heat network: /, "") };
        }
        const near = r.exchangers.find(x => x.dT_min_K != null && x.dT_min_K < least(x));
        return near ? { reason: "DIFFERENCE", exchanger: near.id, at: near.at } : null;
      };
      let limit = stops(cap);
      if (!limit) return { duty_kW: cap, limit: { reason: "STREAM", stream: [mine.hot, mine.cold].find(s => ctx.streams.get(s).curve.total <= cap) } };
      let lo = tiny, hi = cap;
      for (let i = 0; i < 44; i++) { const q = (lo + hi) / 2, stop = stops(q); if (stop) { hi = q; limit = stop; } else lo = q; }
      return { duty_kW: lo > 2 * tiny ? lo : 0, limit };
    },
  };
}

/** What the design does: the head of this file. */
export const evaluateNetwork = (targets, network, { levels = null, ...o } = {}) => networkStudy(targets, { levels }).evaluate(network, o);

/** The design calculated; with `drop`, what cannot work is taken out with all that stands after it, each with its reason. */
function settle(ctx, design, drop, quick = false) {
  let units = design.exchangers, splits = design.splits ?? [];
  const unplaced = [];
  for (;;) {
    try { return { r: calculate(ctx, units, splits, quick), units, splits, unplaced }; } catch (e) {
      const id = e.details?.split ?? e.details?.exchanger;
      if (!drop || e.code !== "BAD_INPUT" || id == null) throw e;
      // what stands after it, on either stream, would get other temperatures: it goes too
      const gone = new Map([[id, { id, reason: e.details.reason, message: e.message.replace(/^Heat network: /, ""), ...(e.details.at ? { at: e.details.at } : {}) }]]), known = new Set(units.map(u => u.id)), behind = a => { const s = a == null ? null : gone.has(a) || known.has(a) ? a : String(a).replace(/\.\d+$/, ""); return s != null && gone.has(s) ? s : null; };
      for (let more = true; more;) {
        more = false;
        for (const x of [...units, ...splits]) {
          const first = gone.has(x.id) ? null : [x.hot_after, x.cold_after, x.after].map(behind).find(Boolean);
          if (first) { gone.set(x.id, { id: x.id, reason: "AFTER_UNPLACED", message: `${x.id}: it stands after ${first}, which has no place any more.` }); more = true; }
        }
      }
      unplaced.push(...gone.values()); units = units.filter(u => !gone.has(u.id)); splits = splits.filter(s => !gone.has(s.id));
    }
  }
}

/** The whole answer: what is left to heat and cool, the units, the notes. */
function report(targets, design, own, base, t, ctx, { r, unplaced }) {
  const { streams, scale, side, dT } = ctx, small = LITTLE * scale;
  const of = kind => r.exchangers.filter(x => x.kind === kind), open = kind => r.streams.filter(s => s.kind === kind && s.left_kW > 0), kW = v => sum(v.map(x => x.duty_kW ?? x.left_kW));
  const hot = kW(of("heater")) + sum(open("cold").map(s => s.left_kW)), cold = kW(of("cooler")) + sum(open("hot").map(s => s.left_kW)), clean = v => (Math.abs(v) <= small ? 0 : v);
  const crumb = NEGLIGIBLE_SHARE * scale;   // too little for a heater or cooler of its own
  const uncovered = r.streams.filter(s => s.left_kW > 0).map(s => ({ stream: s.id, needs: s.kind === "hot" ? "cooling" : "heating", duty_kW: s.left_kW, T_from_K: s.T_reached_K, T_to_K: s.T_target_K, misplaced_kW: s.misplaced_kW, little: s.left_kW < crumb, ...("level" in s ? { level: s.level, ...(s.level != null ? { level_dT_min_K: s.level_dT_min_K } : { level_why: s.level_why }) } : {}) }));
  const parts = { above_least_kW: clean(hot - t.hot_utility_kW), across_pinch_kW: clean(sum(of("exchanger").map(x => x.cross_pinch_kW))), mixing_kW: clean(sum(r.splits.map(s => s.cross_pinch_kW))),
    heating_below_kW: clean(sum([...of("heater").map(x => x.misplaced_kW), ...open("cold").map(s => s.misplaced_kW)])), cooling_above_kW: clean(sum([...of("cooler").map(x => x.misplaced_kW), ...open("hot").map(s => s.misplaced_kW)])) };

  // units: a stream that still needs heat or cooling needs one more; crumbs do not
  const heaters = of("heater").length + open("cold").filter(s => s.left_kW >= crumb).length, coolers = of("cooler").length + open("hot").filter(s => s.left_kW >= crumb).length;
  const parted = v => { const s = [...streams.values()].map(x => side({ kind: x.kind, segments: x.curve.pieces.map(p => ({ T_from_K: p.Ta, T_to_K: p.Tb, duty_kW: p.b - p.a })) })[v]).filter(q => q > small).length; return s; };
  const usual = streams.size + (t.hot_utility_kW > 0 ? 1 : 0) + (t.cold_utility_kW > 0 ? 1 : 0) - 1;
  const usual_units = { fewest: usual, with_least_heating: t.pinch ? parted("above_kW") + parted("below_kW") + (t.hot_utility_kW > 0 ? 1 : 0) + (t.cold_utility_kW > 0 ? 1 : 0) - 2 : usual };

  const notes = [];
  if (own) notes.push(of("exchanger").length ? "No design was given: these are the exchangers that the flowsheet has today." : "No design was given and the flowsheet has no exchanger between streams: nothing is placed.");
  if (dT !== base) notes.push(`The design uses ${n4(dT)} K as the smallest temperature difference; the targets were made with ${n4(base)} K and are calculated again.`);
  const crumbs = uncovered.filter(u => u.little);
  if (crumbs.length) notes.push(`Not counted as a heater or cooler, because it is so little: ${crumbs.map(u => `${n4(u.duty_kW)} kW of ${u.stream}`).join(", ")}.`);
  const ignored = ctx.levels ? [] : design.exchangers.filter(x => x.level != null).map(x => x.id);
  if (ignored.length) notes.push(`${ignored.join(", ")} name${ignored.length === 1 ? "s" : ""} a utility, and no list of utilities is given: it is not looked at.`);
  const missing = own ? [] : (targets.matches ?? []).filter(m => !r.exchangers.some(x => x.hot?.stream === m.hot && x.cold?.stream === m.cold));
  if (missing.length) notes.push(`The flowsheet exchanges heat in ${missing.map(m => `${m.id} (${n4(m.duty_kW)} kW)`).join(", ")} today; this design does not, so those streams count as open unless something else covers them.`);
  if (hot < t.hot_utility_kW - small) notes.push(`The design needs less heating than the least possible with ${n4(dT)} K, because some exchangers work closer than that.`);
  const today = targets.current ? { hot_utility_kW: targets.current.hot_kW, cold_utility_kW: targets.current.cold_kW } : null;
  return { dTmin_K: dT, ...r, uncovered, remaining: { hot_utility_kW: clean(hot), cold_utility_kW: clean(cold) }, saved: today ? { hot_utility_kW: clean(today.hot_utility_kW - hot), cold_utility_kW: clean(today.cold_utility_kW - cold) } : null, targets: { hot_utility_kW: t.hot_utility_kW, cold_utility_kW: t.cold_utility_kW, pinch: t.pinch },
    today, misplaced: parts,
    units: { count: of("exchanger").length + heaters + coolers, exchangers: of("exchanger").length, heaters, coolers, usual: usual_units }, unplaced, notes, warnings: r.exchangers.flatMap(x => x.warnings) };
}
