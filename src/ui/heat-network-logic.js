/**
 * "Try heat exchangers" on the Energy page, without its page (proposal 0031, step A6; docs/ENERGY_USE.md): the change of a design (add, change, move, take
 * out), the engine's answer in everyday words and tables, the places on the grid drawing, and the tables for Excel and CSV. Every number is the engine's
 * (src/flowsheet/heat-network.js): nothing is calculated here a second time. What is saved is the design as the engine takes it (heat-settings.js).
 *
 * DOM-free (tested in test/heat-network-screen.test.js). A view helper (layer 6).
 */
import { relinked, todaysNetwork, without } from "../flowsheet/heat-network.js";
import { deletedBlock } from "../flowsheet/heat-settings.js";
import { kwFormat, placeName } from "./energy-logic.js";
import { utilityTables } from "./heat-utilities-logic.js";

export { without };
/** The design to work on: the saved one, else the exchangers that the flowsheet has today. */
export const startOf = (settings, t) => settings?.network ?? todaysNetwork(t);
/** The settings with another design. A design without exchangers is kept only where the flowsheet has some, else it says nothing. */
export function withNetwork(settings, network, t) {
  const { network: _old, ...rest } = settings ?? {}, empty = !network || (!network.exchangers.length && !network.splits?.length);
  return !network || (empty && !t.matches?.length) ? (Object.keys(rest).length ? rest : null) : { ...rest, network };
}

// ---------------------------------------------------------------- names

/** The page's name of a stream; with its block when another stream has the same name. */
const nameOf = (s, streams, blocks) => { const n = placeName(s, blocks); return streams.some(x => x !== s && x.block !== s.block && placeName(x, blocks) === n) ? `${n} (${s.block})` : n; };
/** The name of a stream of a design, also of one that is gone. */
export function streamName(id, streams, blocks) {
  const s = streams.find(x => x.id === id), gone = deletedBlock(id);
  return s ? nameOf(s, streams, blocks) : gone ?? String(id ?? "?");
}
/** A sentence of the engine with the page's names of the streams. */
export function inWords(text, streams, blocks) {
  let out = String(text).replace(/ With [\d.]+ K it can move at most [\d.]+ kW at this place\.| No duty here leaves [\d.]+ K: the streams meet already too close\./, "");
  for (const s of [...streams].filter(x => x.id.includes(":")).sort((a, b) => b.id.length - a.id.length)) out = out.split(s.id).join(nameOf(s, streams, blocks));
  return out;
}
const sentence = text => { const t = text.trim(); return `${t.charAt(0).toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}`; };

/** The next free name, X1, X2, ...; not one that the design or a block of the flowsheet has. */
export function freeId(network, blocks) {
  const taken = new Set([...network.exchangers, ...(network.splits ?? [])].map(x => x.id));
  let i = 1;
  while (taken.has(`X${i}`) || blocks.has(`X${i}`)) i++;
  return `X${i}`;
}

// ---------------------------------------------------------------- the design, changed

/** The design with exchanger x at its places (hot_after, cold_after): what stood there comes after it. An exchanger of the same id is replaced. */
export function withExchanger(network, x) {
  const at = network.exchangers.findIndex(q => q.id === x.id);
  let out = without(network, x.id);
  for (const side of ["hot", "cold"]) out = relinked(out, x[side], x[`${side}_after`] ?? null, x.id);
  const list = out.exchangers.slice(), clean = Object.fromEntries(Object.entries(x).filter(([, v]) => v != null));
  list.splice(at < 0 ? list.length : at, 0, clean);
  return { ...out, exchangers: list };
}

/**
 * Where an exchanger can stand on a stream: [{ after, label }], the first place first. `d`: the answer of the engine; `id`: the exchanger itself, which is
 * no place for itself. An exchanger on a branch of a split keeps its place ([] here): splits are not edited on the page yet.
 */
export function placesOn(d, network, stream, id = null) {
  const s = d.streams.find(x => x.id === stream), mine = network.exchangers.find(x => x.id === id), own = d.exchangers.find(x => x.id === id);
  if (!s) return [];
  if (own && ["hot", "cold"].some(k => mine[k] === stream && own[k]?.branch)) return [];
  const rest = new Set(network.exchangers.filter(x => x.utility && x.duty_kW == null && x.T_hot_out_K == null && x.T_cold_out_K == null).map(x => x.id));   // it takes all that is left: nothing after it
  return [{ after: null, label: s.kind === "hot" ? "First, at the hot end" : "First, at the cold end" }, ...s.order.filter(o => o !== id && !rest.has(o)).map(o => ({ after: o, label: `After ${o}` }))];
}
/** The place that an exchanger has now on a side. */
export const placeOf = (network, id, side) => network.exchangers.find(x => x.id === id)?.[`${side}_after`] ?? null;

/** The exchanger that a filled-in form asks for; without a duty the largest that works is found by `offer`. `old`: what it was, whose U stays. */
export const asked = (form, id, duty_kW, old = null) => ({ id, hot: form.hot, cold: form.cold, duty_kW, hot_after: form.hot_after ?? null, cold_after: form.cold_after ?? null, ...(old?.U != null ? { U: old.U } : {}) });

/** The largest duty that works for the form at its places: { duty_kW, limit } of the engine; the duty without the digits that are rounding. */
export function offer(study, network, form, id) {
  const r = study.largestDuty(withExchanger(network, asked(form, id, 1)), id);
  return { ...r, duty_kW: +r.duty_kW.toPrecision(10) };
}
/** The places for a new exchanger: the last on both streams; when no heat can flow there, those where the most can. */
export function bestPlaces(study, d, network, form, id) {
  const last = list => list.at(-1)?.after ?? null, H = placesOn(d, network, form.hot, id), C = placesOn(d, network, form.cold, id), end = { hot_after: last(H), cold_after: last(C) };
  if (H.length * C.length <= 1 || H.length * C.length > 48 || offer(study, network, { ...form, ...end }, id).duty_kW > 0) return end;
  let best = { q: 0, at: end };
  for (const a of H) for (const b of C) { const at = { hot_after: a.after, cold_after: b.after }, q = offer(study, network, { ...form, ...at }, id).duty_kW; if (q > best.q) best = { q, at }; }
  return best.at;
}

/**
 * The design with exchanger x, when it and all that worked before still work: { network, d }. Else { refused } with the reason and what would work, and the
 * design before stays.
 */
export function tried(study, network, before, x, say) {
  const next = withExchanger(network, x), d = study.evaluate(next, { on_problem: "unplaced" }), worked = new Set(before.exchangers.map(q => q.id));
  const lost = d.unplaced.find(u => u.id === x.id) ?? d.unplaced.find(u => worked.has(u.id));
  if (!lost) return { network: next, d };
  const why = sentence(say(lost.message.replace(`${lost.id}: `, ""))), most = study.largestDuty(next, x.id).duty_kW;
  return { refused: `${lost.id === x.id ? why : `${lost.id} would not work any more: ${why.charAt(0).toLowerCase()}${why.slice(1)}`} ${most > 0 ? `The largest that works here: ${kwFormat([most])(most)} kW.` : "No other heat works at this place: choose another place or another stream."}` };
}

/** What stops a larger duty, in a few words. T: writes a temperature with its unit. */
export function limitWords(o, id, dT, name, T) {
  const l = o.limit, K = `${+dT.toPrecision(4)} K`;
  if (!(o.duty_kW > 0)) {
    if (l.exchanger && l.exchanger !== id) return l.reason === "TOO_MUCH" ? `No heat is left at this place: ${l.exchanger} uses it.` : `No heat can flow here: ${l.exchanger} would come closer than ${K}.`;
    return l.at ? `Not possible here with ${K}: where they meet, one is at ${T(l.at.T_hot_K)} and the other at ${T(l.at.T_cold_K)}.` : "No heat is left for this place.";
  }
  if (l.reason === "STREAM") return `That is all ${name(l.stream)} has left here.`;
  if (l.reason === "DIFFERENCE") return l.exchanger === id ? `Then the streams come as close as ${K}.` : `Then ${l.exchanger} comes as close as it may.`;
  return `More would not leave enough for ${l.exchanger}.`;
}

// ---------------------------------------------------------------- the tables

/** The first table: [what, today, with this design, least possible, saved], as text. */
export function designRows(d) {
  const all = [d.today, d.remaining, d.targets].flatMap(x => [x.hot_utility_kW, x.cold_utility_kW]), kw = kwFormat(all);
  return [["Heating", "hot_utility_kW"], ["Cooling", "cold_utility_kW"]].map(([what, k]) => [what, kw(d.today[k]), kw(d.remaining[k]), kw(d.targets[k]), kw(d.saved[k])]);
}
/** "2 exchangers, 2 heaters, 3 coolers", and how many are usual. */
export function unitWords(d) {
  const u = d.units, n = (k, one) => `${k} ${one}${k === 1 ? "" : "s"}`;
  return `${n(u.exchangers, "exchanger")}, ${n(u.heaters, "heater")}, ${n(u.coolers, "cooler")}: together ${u.count}. Usual for these streams: ${u.usual.fewest}${u.usual.with_least_heating > u.usual.fewest ? ` to ${u.usual.with_least_heating}` : ""}.`;
}
/** The rows of the exchanger table, in the order of the design: numbers as the engine gives them. */
export function exchangerRows(d, streams, blocks) {
  const name = s => (s ? `${streamName(s.stream, streams, blocks)}${s.branch ? `, branch ${s.branch}` : ""}` : null);
  return d.exchangers.map(x => ({ id: x.id, kind: x.kind, from: name(x.hot) ?? x.level ?? "Steam or fuel", to: name(x.cold) ?? x.level ?? "Cooling water or air", kW: x.duty_kW, hot: x.hot && [x.hot.T_in_K, x.hot.T_out_K], cold: x.cold && [x.cold.T_in_K, x.cold.T_out_K],
    closest_K: x.dT_min_K, near: x.warnings.some(w => w.code === "SMALL_DIFFERENCE"), branch: !!(x.hot?.branch || x.cold?.branch) }));
}
/** What no exchanger covers: [{ id, name, needs, kW, from_K, to_K }]. */
export const openRows = (d, streams, blocks) => d.uncovered.filter(u => !u.little).map(u => ({ id: u.stream, name: streamName(u.stream, streams, blocks), needs: u.needs, kW: u.duty_kW, from_K: u.T_from_K, to_K: u.T_to_K }));

/** Where the heat above the least possible is: { rows: [{ what, kW }], total }. The rows add up to it (src/flowsheet/heat-network.js). */
export function reuseRows(d, streams, blocks) {
  const rows = [...d.exchangers.filter(x => x.kind === "exchanger" && x.cross_pinch_kW).map(x => ({ what: x.cross_pinch_kW > 0 ? `${x.id} gives hot heat to a stream that colder heat could warm` : `${x.id} works closer than the difference you chose, and so saves more`, kW: x.cross_pinch_kW })),
    ...d.splits.filter(s => s.cross_pinch_kW).map(s => ({ what: `The branches of ${s.id} come together at different temperatures`, kW: s.cross_pinch_kW })),
    ...d.exchangers.filter(x => x.misplaced_kW).map(x => ({ what: x.kind === "heater" ? `${x.id} heats what a stream of the plant could heat` : `${x.id} cools away heat that the plant could use`, kW: x.misplaced_kW })),
    ...d.uncovered.filter(u => u.misplaced_kW).map(u => ({ what: `${streamName(u.stream, streams, blocks)} is still ${u.needs === "heating" ? "heated, although a stream of the plant could do it" : "cooled, although the plant could use its heat"}`, kW: u.misplaced_kW }))];
  return { rows: rows.sort((a, b) => b.kW - a.kW), total: d.misplaced.above_least_kW };
}
/** The exchangers that have no place any more: [{ id, why, split }]. */
export function unplacedRows(d, network, streams, blocks) {
  return d.unplaced.map(u => {
    const x = network.exchangers.find(q => q.id === u.id), split = !x, names = x ? [x.hot, x.cold] : [network.splits.find(q => q.id === u.id)?.stream], gone = [...new Set(names.map(deletedBlock).filter(Boolean))];
    const lost = names.find(n => n != null && !streams.some(s => s.id === n));
    const why = u.reason === "UNKNOWN_STREAM" ? (gone.length ? `${gone.join(" and ")} ${gone.length > 1 ? "were" : "was"} deleted from the flowsheet.` : `The flowsheet has no stream ${lost ?? ""} to heat or cool any more.`) : sentence(inWords(u.message.replace(`${u.id}: `, ""), streams, blocks));
    return { id: u.id, why, split, utility: !!x?.utility };
  });
}
/** The engine's remarks that the page does not show in a place of their own. */
export const designNotes = (d, streams, blocks) => d.notes.filter(n => !/^No design was given/.test(n)).map(n => inWords(n, streams, blocks));

// ---------------------------------------------------------------- the grid drawing

const R = 13, ROW = 54, TEXT = 48;   // half of an exchanger's height, one line to the next, the room right of an exchanger for a temperature
const nodeWidth = id => Math.max(2 * R, 7.2 * id.length + 12);

/**
 * The places on the grid, in drawing units of one pixel: hot streams on top from left to right, cold ones below from right to left, each exchanger a pair of
 * points. An exchanger whose two sides cannot stand below each other (its heat passes the place where heat is scarcest, or the order along the two streams
 * is opposite) gets two places and a slanted line. `room`: the width there is; the columns widen to fill it.
 *   → { W, H, lines: [{ stream, kind, x0, x1, y, main }], joins, nodes: [{ id, kind, hot, cold }], temps: [{ x, y, T_K }], shares, scarce: { x0, x1 } | null, rows }
 */
export function gridLayout(d, { room = 0, names = 150 } = {}) {
  const splitOf = new Map(d.splits.map(s => [s.id, s])), unit = new Map(d.exchangers.map(x => [x.id, x])), open = new Map(d.uncovered.filter(u => !u.little).map(u => [u.stream, u]));
  // rows: a split stream has one for each branch
  const rows = [], rowOf = new Map();
  for (const kind of ["hot", "cold"]) for (const s of d.streams.filter(x => x.kind === kind)) {
    const most = Math.max(1, ...s.order.filter(o => splitOf.has(o)).map(o => splitOf.get(o).branches.length));
    rowOf.set(s.id, rows.length); for (let k = 0; k < most; k++) rows.push({ stream: s.id, kind, k });
  }
  const firstCold = rows.findIndex(r => r.kind === "cold"), y = i => 34 + i * ROW + (firstCold >= 0 && i >= firstCold ? 16 : 0);
  // a heater or cooler of the design that stands last on its stream has its place at the edge, as those that are only needed
  const edge = new Map();
  for (const s of d.streams) { const last = unit.get(s.order.at(-1)); if (last && last.kind !== "exchanger" && !open.has(s.id)) edge.set(s.id, last.id); }

  // the nodes: one for an exchanger, or one for each of its sides; the start and the end of a split
  const zone = side => { const x = side.above_pinch_kW / side.q; return !d.targets.pinch ? 0 : x > 0.995 ? 0 : x < 0.005 ? 2 : 1; };
  const nodes = new Map(), keyOf = new Map(), row = (stream, branch) => rowOf.get(stream) + (branch ? +branch.split(".").at(-1) - 1 : 0);
  const add = (key, z, top, bottom, width) => nodes.set(key, { key, z, top: Math.min(top, bottom), bottom: Math.max(top, bottom), width, after: new Set() });
  const part = (x, both) => {
    const h = zone({ ...x.hot, q: x.duty_kW }), c = zone({ ...x.cold, q: x.duty_kW }), a = row(x.hot.stream, x.hot.branch), b = row(x.cold.stream, x.cold.branch), w = nodeWidth(x.id);
    if (both && h === c) { nodes.delete(`${x.id}|cold`); add(`${x.id}|hot`, h, a, b, w); keyOf.set(`${x.id}|hot`, `${x.id}|hot`).set(`${x.id}|cold`, `${x.id}|hot`); return; }
    add(`${x.id}|hot`, h, a, a, w); add(`${x.id}|cold`, c, b, b, w); keyOf.set(`${x.id}|hot`, `${x.id}|hot`).set(`${x.id}|cold`, `${x.id}|cold`);
  };
  const alone = new Set();   // exchangers with a place for each side, because one place does not fit the order
  const build = () => {
    nodes.clear(); keyOf.clear();
    for (const x of d.exchangers) {
      if (x.kind === "exchanger") { part(x, !alone.has(x.id)); continue; }
      const side = x.hot ?? x.cold;
      if (edge.get(side.stream) === x.id) continue;
      const wrong = x.misplaced_kW / x.duty_kW, z = !d.targets.pinch ? 0 : (x.kind === "cooler") === (wrong > 0.5) ? 0 : 2, i = row(side.stream, side.branch), k = `${x.id}|${x.hot ? "hot" : "cold"}`;
      add(k, z, i, i, nodeWidth(x.id)); keyOf.set(k, k);
    }
    const nodeOf = (id, kind) => nodes.get(keyOf.get(`${id}|${kind}`));
    for (const s of d.streams) {
      const link = (a, b) => { if (a && b && a !== b) (s.kind === "hot" ? a : b).after.add((s.kind === "hot" ? b : a).key); };   // a before b along the flow: left of it on a hot stream, right of it on a cold one
      let before = null;
      for (const o of s.order) {
        const q = splitOf.get(o);
        if (!q) { const n = nodeOf(o, s.kind); link(before, n); before = n ?? before; continue; }
        const inside = q.branches.flatMap(b => b.order).map(id => nodeOf(id, s.kind)).filter(Boolean), zs = inside.map(n => n.z), lo = zs.length ? Math.min(...zs) : before?.z ?? 0, hi = zs.length ? Math.max(...zs) : lo, i = rowOf.get(s.id), j = i + q.branches.length - 1;
        add(`${o}|start`, s.kind === "hot" ? lo : hi, i, j, 0); add(`${o}|end`, s.kind === "hot" ? hi : lo, i, j, 0);
        const a = nodes.get(`${o}|start`), e = nodes.get(`${o}|end`);
        link(before, a); link(a, e);
        for (const b of q.branches) { let p = a; for (const id of b.order) { const n = nodeOf(id, s.kind); link(p, n); p = n ?? p; } link(p, e); }
        before = e;
      }
    }
  };
  // from left to right; where the orders go in a circle, one exchanger gets a place for each side
  let order;
  for (;;) {
    build(); order = [];
    const need = new Map([...nodes.keys()].map(k => [k, 0]));
    for (const n of nodes.values()) for (const k of n.after) need.set(k, need.get(k) + 1);
    const ready = [...nodes.values()].filter(n => !need.get(n.key));
    while (ready.length) { ready.sort((a, b) => a.z - b.z); const n = ready.shift(); order.push(n); for (const k of n.after) { need.set(k, need.get(k) - 1); if (!need.get(k)) ready.push(nodes.get(k)); } }
    if (order.length === nodes.size) break;
    const left = [...nodes.values()].filter(n => !order.includes(n)), pair = left.find(n => n.key.endsWith("|hot") && !alone.has(n.key.slice(0, -4)) && keyOf.get(`${n.key.slice(0, -4)}|cold`) === n.key);
    if (!pair) throw new Error("The drawing of the design could not be ordered.");
    alone.add(pair.key.slice(0, -4));
  }
  const col = new Map(), count = [0, 0, 0];
  for (const n of order) {
    let c = Math.max(0, ...order.filter(p => p.z === n.z && p.after.has(n.key)).map(p => col.get(p.key) + 1));
    while (order.some(p => p !== n && col.get(p.key) === c && p.z === n.z && p.top <= n.bottom && n.top <= p.bottom)) c++;
    col.set(n.key, c); count[n.z] = Math.max(count[n.z], c + 1);
  }
  const wide = Math.max(2 * R, ...[...nodes.values()].map(n => n.width), ...[...edge.values()].map(nodeWidth)), line0 = names + 8, xL = line0 + TEXT + wide / 2, gap = d.targets.pinch ? 44 : 0, cols = count[0] + count[1] + count[2];
  const least = wide + TEXT, end = wide / 2 + TEXT + 8, pitch = Math.min(150, Math.max(least, (room - xL - end - 2 * gap) / (cols + 1)));
  const start = [0, 0, 0].map((_, z) => xL + pitch + (z > 0 ? count[0] * pitch + (count[1] ? gap : 0) : 0) + (z > 1 ? count[1] * pitch + gap : 0)), xOf = key => { const n = nodes.get(key); return start[n.z] + col.get(key) * pitch; }, xR = xL + (cols + 1) * pitch + (count[1] ? 2 : 1) * gap, W = Math.ceil(xR + end), x1 = W - 8;
  const middle = start[1] + (count[1] - 1) * pitch / 2, cut = start[2] - Math.max(wide / 2, 30) - 8, scarce = !d.targets.pinch ? null : count[1] === 0 ? { x0: cut, x1: cut } : count[1] === 1 ? { x0: middle, x1: middle } : { x0: start[1] - wide / 2 - 8, x1: start[1] + (count[1] - 1) * pitch + wide / 2 + 8 };

  // the lines and the temperatures: each stands right of what is left of it
  const lines = [], temps = [], joins = [], shares = [], drawn = new Map(), at = (id, kind, x, yy) => { const n = drawn.get(id) ?? { id, kind: unit.get(id)?.kind ?? null, hot: null, cold: null }; n[kind] = { x, y: yy }; drawn.set(id, n); }, ends = [];
  for (const s of d.streams) {
    const hot = s.kind === "hot", y0 = y(rowOf.get(s.id)), half = id => nodeWidth(id) / 2;
    const run = (stops, yy) => { for (let i = 0; i + 1 < stops.length; i++) { const left = hot ? stops[i] : stops[i + 1]; temps.push({ x: left.x + left.half + 4, y: yy - 6, T_K: stops[i].T }); } };
    const main = [{ x: hot ? line0 : x1, half: 0, T: s.T_supply_K }];
    for (const o of s.order) {
      const q = splitOf.get(o), x = unit.get(o);
      if (x) { const px = edge.get(s.id) === o ? (hot ? xR : xL) : xOf(keyOf.get(`${o}|${s.kind}`)); at(o, s.kind, px, y0); main.push({ x: px, half: half(o), T: x[s.kind].T_out_K }); continue; }
      const a = xOf(`${o}|start`), e = xOf(`${o}|end`);
      q.branches.forEach((b, k) => {
        const yy = y(rowOf.get(s.id) + k), stops = [{ x: a, half: 0, T: q.T_in_K }];
        if (k) lines.push({ stream: s.id, kind: s.kind, x0: Math.min(a, e), x1: Math.max(a, e), y: yy, main: false });
        for (const id of b.order) { const px = xOf(keyOf.get(`${id}|${s.kind}`)); at(id, s.kind, px, yy); stops.push({ x: px, half: half(id), T: unit.get(id)[s.kind].T_out_K }); }
        stops.push({ x: e, half: 0, T: b.T_out_K }); run(stops, yy); shares.push({ x: Math.min(a, e) + 4, y: yy + 14, share: b.share, id: b.id });
      });
      const y9 = y(rowOf.get(s.id) + q.branches.length - 1);
      joins.push({ x: a, y0, y1: y9, kind: s.kind }, { x: e, y0, y1: y9, kind: s.kind });
      main.push({ x: a, half: 0, T: null, skip: true }, { x: e, half: 0, T: q.T_joined_K });
    }
    if (open.has(s.id)) { const px = hot ? xR : xL; ends.push({ stream: s.id, kind: hot ? "cooler" : "heater", x: px, y: y0, kW: open.get(s.id).duty_kW }); main.push({ x: px, half: R, T: s.T_target_K }); }
    main.push({ x: hot ? x1 : line0, half: 0, T: null });
    // the stretch inside a split has the temperatures of its branches
    for (let i = 0; i + 1 < main.length; i++) if (!main[i].skip) run([main[i], main[i + 1]], y0);
    lines.push({ stream: s.id, kind: s.kind, x0: line0, x1, y: y0, main: true });
  }
  return { W, H: y(rows.length - 1) + 40, lines, joins, nodes: [...drawn.values()], ends, temps, shares, scarce, radius: R, nodeWidth };
}

// ---------------------------------------------------------------- the files

/** The design as tables for Excel (diagram-export.js), in the units on the screen: { title, file, about, tables }. */
export function designTables(d, { uses = null, withDesign = true, network, streams, blocks, title, T, unit }) {
  const name = id => streamName(id, streams, blocks), tCol = label => ({ label, unit }), kW = label => ({ label, unit: "kW" });
  const why = reuseRows(d, streams, blocks);
  return { title: `Heat exchangers between the streams${title ? `: ${title}` : ""}`, file: ["heat exchangers", title].filter(Boolean).join(" "),
    about: [["Smallest temperature difference, K", d.dTmin_K], ["Exchangers, heaters and coolers", unitWords(d)], ["What this is", "A study from temperatures and heat only: no cost, distance, safety or start-up. The flowsheet is not changed."], ...d.warnings.map(w => ["Warning", inWords(w.message, streams, blocks)]), ...unplacedRows(d, network, streams, blocks).map(u => [`${u.id} is not placed`, u.why])],
    tables: [
      { name: "Heating and cooling", columns: [{ label: "", unit: "" }, kW("Today"), kW("With this design"), kW("Least possible"), kW("Saved by the design")], rows: [["Heating", "hot_utility_kW"], ["Cooling", "cold_utility_kW"]].map(([w, k]) => [w, d.today[k], d.remaining[k], d.targets[k], d.saved[k]]) },
      { name: "Exchangers", columns: [{ label: "Name", unit: "" }, { label: "Gives heat", unit: "" }, { label: "Takes heat", unit: "" }, kW("Heat"), tCol("Hot side in"), tCol("Hot side out"), tCol("Cold side in"), tCol("Cold side out"), { label: "Closest difference", unit: "K" }],
        rows: exchangerRows(d, streams, blocks).map(r => [r.id, r.from, r.to, r.kW, ...(r.hot ?? [null, null]).map(T), ...(r.cold ?? [null, null]).map(T), r.closest_K]) },
      { name: "Still heated or cooled", columns: [{ label: "Stream", unit: "" }, { label: "Needs", unit: "" }, ...(uses ? [{ label: "Utility", unit: "" }] : []), kW("Heat"), tCol("From"), tCol("To")], rows: d.uncovered.map(u => [name(u.stream), u.needs, ...(uses ? [u.level ?? "none fits"] : []), u.duty_kW, T(u.T_from_K), T(u.T_to_K)]) },
      ...(uses ? utilityTables(uses, { T, unit }, withDesign) : []),
      ...(why.rows.length ? [{ name: "Could still be reused", columns: [{ label: "Where", unit: "" }, kW("Heat")], rows: [...why.rows.map(r => [r.what, r.kW]), ["Together", why.total]] }] : [])].filter(t => t.rows.length) };
}
