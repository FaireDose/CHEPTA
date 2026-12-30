/**
 * Several hot and cold utilities on the grand composite curve (layer 5; proposal 0031, step A4; docs/models/heat-exchangers.md): how much of each level of steam,
 * cooling water or refrigeration is needed at least, and which one can serve a given heater or cooler. No price is looked up here: ../cost/heat-utilities.js does.
 *
 *   resolveLevels(list) → the levels with their temperatures   list: heatIntegration.utilities, or the input of a request (below)
 *   shareLevels(targets, levels) → { levels: [{ id, kW, from_K, to_K, line }], pinches, not_served: { hot_kW, cold_kW }, by_price: { hot, cold } }
 *   levelFor(pieces, side, levels, dT) → { id, dT_min_K } or { id: null, why }     one level for the whole duty of a heater ("hot") or cooler ("cold")
 *
 *   { "id": "LP steam", "utility": "steam", "P_kPa": 239 } or T_K         condenses at one temperature (IAPWS-IF97), only its heat of condensation counts
 *   { "id": "Own steam", "utility": "steam", "made": true, "P_kPa": 143 }  steam that the plant raises from water at its boiling point: it cools the plant
 *   { "id": "Cooling water", "utility": "cooling water", "T_in_K": 293.15, "T_out_K": 303.15 }   also chilled water, brine, hot water, own fluid (hot oil)
 *   { "id": "Fired heater", "utility": "fuel" }                            hot enough for everything; so is "electricity"
 *
 * Method: a level is a stream of heat like the others, half the smallest temperature difference colder (hot) or warmer (cold) on the shifted scale. What it brings
 * in at its temperature no longer comes from the top, so the heat flow above it falls by that much, and nowhere may the flow fall below zero. The amounts are the
 * cheapest ones that keep this at every corner, a small linear program (solved here with the simplex method). Without prices for all levels of a side the nearest
 * to the process comes first: the coldest hot one, the warmest cold one. Where the flow falls to zero at a level is a new pinch.
 * As read in: NPTEL, IIT Roorkee, Process Integration, module 5, lecture 31 (Table 5.8, Figs. 5.38 to 5.42) and its tutorial 07; F. Özgülşen, thesis, Boğaziçi
 * University (1988), section 2.2.5, Fig. 2.30 (steam raised below the pinch); D. Declercq, PinchCo case 27 (three steam levels with prices).
 * Units: K, kPa, kW, $/GJ.
 */
import { steamSat } from "../thermo/iapws/steam.js";
import { fail } from "../util/errors.js";

export const LEVEL_KEYS = ["id", "utility", "made", "P_kPa", "T_K", "T_in_K", "T_out_K", "price"];
export const LEVEL_UTILITIES = ["steam", "hot water", "own fluid", "fuel", "electricity", "cooling water", "chilled water", "brine"];
/** The coolants whose temperatures can be left out: the cost engine has them (../cost/heat-utilities.js). */
export const COOLANTS = ["cooling water", "chilled water", "brine"];
const SAME_K = 1e-6, FIT_K = 1e-3, NONE = 1e-9;
const num = v => typeof v === "number" && Number.isFinite(v), sum = v => v.reduce((a, b) => a + b, 0);
const C = T => `${(T - 273.15).toFixed(1)} °C`;

/** The shape of a list of levels; a copy without empty keys. broken(text): the error to throw. The price is checked where it is used (../cost/heat-utilities.js). */
export function checkLevels(list, broken) {
  if (!Array.isArray(list)) throw broken("must be a list of levels such as { id: \"LP steam\", utility: \"steam\", P_kPa: 239 }.");
  const ids = new Set();
  return list.map(x => {
    if (!x || typeof x !== "object" || typeof x.id !== "string" || !x.id.trim()) throw broken("holds a level without an id, a short name such as \"LP steam\".");
    const bad = text => broken(`holds a wrong level: ${x.id}: ${text}`), strange = Object.keys(x).find(k => !LEVEL_KEYS.includes(k));
    if (ids.has(x.id)) throw bad("this id is used twice.");
    ids.add(x.id);
    if (strange) throw bad(`unknown key "${strange}". Known: ${LEVEL_KEYS.join(", ")}.`);
    if (!LEVEL_UTILITIES.includes(x.utility)) throw bad(`utility is ${LEVEL_UTILITIES.map(u => `"${u}"`).join(", ")} (got ${JSON.stringify(x.utility)}).`);
    for (const k of ["P_kPa", "T_K", "T_in_K", "T_out_K"]) if (x[k] != null && !(num(x[k]) && x[k] > 0)) throw bad(`${k} must be a number above 0 (got ${JSON.stringify(x[k])}).`);
    if (x.made != null && typeof x.made !== "boolean") throw bad("made is true or false.");
    if (x.made && x.utility !== "steam") throw bad("only steam can be made by the plant.");
    if (x.price != null && (typeof x.price !== "object" || Array.isArray(x.price))) throw bad("price is an object such as { price: 25, per: \"t\", currency: \"USD\" }.");
    const given = ["P_kPa", "T_K", "T_in_K", "T_out_K"].filter(k => x[k] != null), only = (keys, text) => { if (given.some(k => !keys.includes(k))) throw bad(text); };
    if (x.utility === "steam") { if (given.length !== 1 || !["P_kPa", "T_K"].includes(given[0])) throw bad("steam needs its pressure P_kPa, or the temperature T_K at which it condenses."); }
    else if (["fuel", "electricity"].includes(x.utility)) only([], "it has no temperature here: it is taken as hot enough for everything.");
    else {
      only(["T_in_K", "T_out_K"], "give its two temperatures, T_in_K and T_out_K.");
      if (given.length === 1 || (!given.length && !COOLANTS.includes(x.utility))) throw bad("give its two temperatures, T_in_K and T_out_K.");
      if (given.length && COOLANTS.includes(x.utility) && x.T_out_K < x.T_in_K) throw bad("it cools, so it leaves at least as warm as it comes (T_out_K).");
      if (given.length && x.utility === "hot water" && x.T_out_K >= x.T_in_K) throw bad("it heats, so it leaves colder than it comes (T_out_K).");
      if (given.length && x.utility === "own fluid" && x.T_out_K === x.T_in_K) throw bad("its two temperatures must differ: colder at the outlet it heats, warmer it cools.");
    }
    return JSON.parse(JSON.stringify(Object.fromEntries(LEVEL_KEYS.filter(k => x[k] != null && x[k] !== false).map(k => [k, x[k]]))));
  });
}

/** The levels with what follows from them: side "hot" (it heats) or "cold", T_in_K and T_out_K (null: hot enough for everything), steam with P_kPa. */
export function resolveLevels(list, broken = text => fail("BAD_INPUT", `Utilities: the list ${text}`, { where: [{ field: "utilities" }] })) {
  return checkLevels(list, broken).map(x => {
    const { price: _p, T_K: _t, ...l } = x;
    if (x.utility === "steam") {
      let s;
      try { s = steamSat(x.P_kPa != null ? { P_kPa: x.P_kPa } : { T_K: x.T_K }); } catch (e) { if (!e.code) throw e; throw broken(`holds a wrong level: ${x.id}: steam does not condense there (${e.message})`); }
      return { ...l, side: x.made ? "cold" : "hot", P_kPa: s.P_kPa, T_in_K: s.T_K, T_out_K: s.T_K };
    }
    if (["fuel", "electricity"].includes(x.utility)) return { ...l, side: "hot", T_in_K: null, T_out_K: null };
    if (x.T_in_K == null) throw broken(`holds a wrong level: ${x.id}: give its two temperatures, T_in_K and T_out_K.`);
    return { ...l, side: x.T_out_K < x.T_in_K ? "hot" : "cold" };
  });
}

/** Cheapest first when every level of the side has a price, else the nearest to the process first; equal prices: the nearest. */
const nearest = side => (a, b) => (side === "hot" ? (a.T_in_K ?? Infinity) - (b.T_in_K ?? Infinity) : b.T_in_K - a.T_in_K) || 0;
export function inOrder(levels, side) {
  const mine = levels.filter(l => l.side === side).sort(nearest(side)), by_price = mine.length > 0 && mine.every(l => num(l.usd_per_GJ));
  return { by_price, list: by_price ? mine.map((l, i) => [l, i]).sort(([a, i], [b, j]) => (Math.abs(a.usd_per_GJ - b.usd_per_GJ) <= 1e-9 * Math.max(Math.abs(a.usd_per_GJ), Math.abs(b.usd_per_GJ)) ? i - j : a.usd_per_GJ - b.usd_per_GJ)).map(([l]) => l) : mine };
}

/** max w q with A q <= b, q >= 0, all b >= 0: the simplex method on a full table, with Bland's rule so that it ends. */
function simplex(A, b, w) {
  const n = w.length, m = A.length, t = A.map((r, i) => [...r, ...A.map((_, k) => (k === i ? 1 : 0)), b[i]]), z = [...w.map(v => -v), ...A.map(() => 0), 0], base = A.map((_, i) => n + i), top = Math.max(...w.map(Math.abs));
  for (let step = 0; step < 5000; step++) {
    const j = z.findIndex((v, k) => k < n + m && v < -1e-10 * top);
    if (j < 0) { const q = w.map(() => 0); base.forEach((v, i) => { if (v < n) q[v] = Math.max(0, t[i][n + m]); }); return q; }
    let row = -1, least = Infinity;
    for (let i = 0; i < m; i++) if (t[i][j] > 1e-11) { const r = t[i][n + m] / t[i][j]; if (r < least - 1e-14 || (r <= least + 1e-14 && base[i] < base[row])) { least = Math.min(r, least); row = i; } }
    if (row < 0) break;
    const p = t[row][j];
    for (let k = 0; k <= n + m; k++) t[row][k] /= p;
    for (const r of [...t.filter((_, i) => i !== row), z]) { const f = r[j]; if (f) for (let k = 0; k <= n + m; k++) r[k] -= f * t[row][k]; }
    base[row] = j;
  }
  throw fail("NO_CONVERGENCE", "Utilities: the cheapest amounts were not found.");
}

/** The least amounts of one side. */
function shareSide(t, all, side) {
  const hot = side === "hot", d = (hot ? -1 : 1) * t.dTmin_K / 2, need = hot ? t.hot_utility_kW : t.cold_utility_kW, { list, by_price } = inOrder(all, side), scale = Math.max(t.hot_utility_kW, t.cold_utility_kW, ...t.grand.map(p => p[0]));
  const L = list.map(l => (l.T_in_K == null ? { l, lo: Infinity, hi: Infinity } : { l, lo: Math.min(l.T_in_K, l.T_out_K) + d, hi: Math.max(l.T_in_K, l.T_out_K) + d }));
  if (!(need > 0) || !L.length) return { list, by_price, q: list.map(() => 0), need, open: need, pinches: [], at: () => 0, L, d };
  // the corners of the curve, seen from the side where the heat comes from; at one temperature the first corner is the flow before the level joins it
  const s = hot ? 1 : -1, nodes = (hot ? t.grand : [...t.grand].reverse()).map(([flow, T]) => ({ T, flow })), inside = (T, a, b) => s * (a - T) > SAME_K && s * (T - b) > SAME_K;
  for (const T of new Set(L.flatMap(x => [x.lo, x.hi]).filter(Number.isFinite))) {
    const i = nodes.findIndex((n, k) => k > 0 && inside(T, nodes[k - 1].T, n.T));
    if (i > 0) { const a = nodes[i - 1], b = nodes[i]; nodes.splice(i, 0, { T, flow: a.flow + (b.flow - a.flow) * (T - a.T) / (b.T - a.T) }); }
  }
  nodes.forEach((n, i) => { n.first = i === 0 || Math.abs(nodes[i - 1].T - n.T) > SAME_K; });
  /** The part of a level that has not joined yet at a corner. */
  const later = (x, n) => {
    if (!Number.isFinite(x.lo)) return 0;
    if (x.hi - x.lo <= SAME_K) { const gap = s * (n.T - x.lo); return gap > SAME_K || (Math.abs(gap) <= SAME_K && n.first) ? 1 : 0; }
    const f = (n.T - x.lo) / (x.hi - x.lo);
    return Math.min(1, Math.max(0, hot ? f : 1 - f));
  };
  const rows = [...nodes.map(n => ({ a: L.map(x => later(x, n)), b: n.flow })), { a: L.map(() => 1), b: need }].filter(r => r.a.some(v => v > 0));
  // first as much as can be served at all, then the cheapest; the order breaks a tie
  const c = list.map((l, i) => (by_price ? l.usd_per_GJ : i)), low = Math.min(...c), span = Math.max(...c) - low || 1, w = c.map((v, i) => 1e3 - (v - low) / span - 1e-5 * i);
  const q = simplex(rows.map(r => r.a), rows.map(r => Math.max(0, r.b / need)), w).map(v => (v < 1e-9 ? 0 : v * need)), clean = v => (Math.abs(v) <= NONE * scale ? 0 : v), given = sum(q);
  const pinches = [];
  for (const n of nodes) {
    const below = sum(L.map((x, i) => q[i] * later(x, n)));
    if (n.flow > 1e-7 * scale && n.flow - below <= 1e-7 * scale && need - below > 1e-7 * scale && !pinches.some(p => Math.abs(p - n.T) <= SAME_K)) pinches.push(n.T);
  }
  return { list, by_price, q, need, open: Math.abs(need - given) <= 1e-8 * need ? 0 : clean(need - given), pinches, L, d, later, ends: nodes.length ? [nodes.at(-1).T, nodes[0].T] : null };
}

/**
 * The least amount of each level: the head of this file. targets: what utilityTargets or problemTable returned (also after JSON). levels: from resolveLevels,
 * with usd_per_GJ where the price is known. from_K, to_K: the stretch of the plant's own temperatures that the level serves, between the pinches.
 * line: its place beside the grand composite curve, [[heat flow, shifted T], ...]; T is null for a level that is hot enough for everything.
 */
export function shareLevels(t, levels) {
  const sides = Object.fromEntries(["hot", "cold"].map(k => [k, shareSide(t, levels, k)])), half = t.dTmin_K / 2, temps = T => ({ T_shifted_K: T, T_hot_K: T + half, T_cold_K: T - half });
  const out = levels.map(l => {
    const S = sides[l.side], i = S.list.indexOf(l), kW = S.q[i], hot = l.side === "hot";
    if (!(kW > 0)) return { id: l.id, side: l.side, kW: 0, from_K: null, to_K: null, line: null };
    const x = S.L[i], own = hot ? -half : half, marks = [...S.pinches, ...(t.pinch ? [t.pinch.T_shifted_K, ...(t.pinch.more ?? []).map(p => p.T_shifted_K)] : []), S.ends[0]];
    // from the pinch towards the level: heating starts at the nearest pinch below it, cooling at the nearest one above it
    const start = hot ? Math.max(...marks.filter(T => T < x.lo - SAME_K), Math.min(...S.ends)) : Math.min(...marks.filter(T => T > x.hi + SAME_K), Math.max(...S.ends)), end = hot ? Math.min(x.hi, Math.max(...S.ends)) : Math.max(x.lo, Math.min(...S.ends));
    const before = T => sum(S.L.map((y, k) => (k === i ? 0 : S.q[k] * S.later(y, { T, first: false })))), top = Number.isFinite(x.lo);
    const line = !top ? [[before(Infinity), null], [before(Infinity) + kW, null]] : hot ? [[before(x.lo), x.lo], [before(x.hi) + kW, x.hi]] : [[before(x.hi), x.hi], [before(x.lo) + kW, x.lo]];
    return { id: l.id, side: l.side, kW, from_K: start + own, to_K: end + own, line };
  });
  return { levels: out, pinches: [...sides.hot.pinches, ...sides.cold.pinches].sort((a, b) => b - a).map(temps), not_served: { hot_kW: sides.hot.open, cold_kW: sides.cold.open }, by_price: { hot: sides.hot.by_price, cold: sides.cold.by_price } };
}

/**
 * One level for the whole duty of a heater (side "hot") or cooler ("cold"), in counterflow: the first in the order above that stays dT away from the stream
 * everywhere. pieces: the stream's straight pieces [{ q, T0, T1 }] in the direction of its flow. `wanted`: the id of the level to take.
 */
export function levelFor(pieces, side, levels, dT, wanted = null) {
  const Q = sum(pieces.map(p => p.q)), s = side === "hot" ? 1 : -1, { list } = inOrder(levels, side);
  // both ends: the utility leaves where the stream enters
  const gap = l => {
    if (l.T_in_K == null) return Infinity;
    let h = 0, least = Infinity;
    for (const p of pieces) { for (const [q, T] of [[h, p.T0], [h + p.q, p.T1]]) least = Math.min(least, s * (l.T_out_K + (l.T_in_K - l.T_out_K) * q / Q - T)); h += p.q; }
    return least;
  };
  const Ts = pieces.flatMap(p => [p.T0, p.T1]), far = side === "hot" ? Math.max(...Ts) : Math.min(...Ts), word = side === "hot" ? "hot" : "cold", K = `${+dT.toPrecision(4)} K`;
  const answer = (l, g) => ({ id: l.id, dT_min_K: Number.isFinite(g) ? g : null });
  if (wanted != null) {
    const l = levels.find(x => x.id === wanted);
    if (!l) return { id: null, why: `there is no utility ${JSON.stringify(wanted)}. There ${levels.length === 1 ? "is" : "are"}: ${levels.map(x => x.id).join(", ") || "none"}.` };
    if (l.side !== side) return { id: null, why: `${l.id} ${l.side === "hot" ? "heats" : "cools"}, and this stream must be ${side === "hot" ? "heated" : "cooled"}.` };
    const g = gap(l);
    return g >= dT - FIT_K ? answer(l, g) : { id: null, why: `${l.id} is not ${word} enough: it comes ${g > 0 ? `as close as ${g.toFixed(1)} K` : "closer than 0 K"} to the stream, and ${K} must stay.` };
  }
  for (const l of list) { const g = gap(l); if (g >= dT - FIT_K) return answer(l, g); }
  return { id: null, why: list.length ? `no utility of the list is ${word} enough for ${C(far)} with ${K}.` : `the list has no utility that ${side === "hot" ? "heats" : "cools"}.` };
}
