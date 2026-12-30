/**
 * The least heating and cooling a solved flowsheet needs: pinch analysis (layer 5; proposal 0031, steps A1 and A2; docs/models/heat-exchangers.md).
 *
 *   utilityTargets(result, { dTmin_K: 10, exclude: ["R1"], include: ["R2"], project })
 *     → { dTmin_K, hot_utility_kW, cold_utility_kW, pinch: { T_shifted_K, T_hot_K, T_cold_K } | null, threshold: null | "heating only" | "cooling only",
 *         current: { hot_kW, cold_kW, excess_hot_kW, excess_cold_kW }, streams, cascade, composite: { hot, cold }, grand, blocks, matches, left_out, notes, warnings }
 *   problemTable(streams, { dTmin_K })      the same targets for streams given by hand
 *
 * exclude and include name blocks ("T1") or one stream of a block ("T1:condenser"); the name of the stream goes before that of its block. What is not given is
 * read from the settings saved in the flowsheet (heatIntegration, ./heat-settings.js), else it is the default; a note says when saved settings were used.
 * Each of `streams` says with `left_out` (null when it counts) and `by_default` why: "user", "reactor", "no path", "negligible" or "partner" (then `partner`
 * is the stream it exchanges heat with, which is left out).
 *
 * `result` is what solveFlowsheet or runFlowsheet returned. A result that was saved or came from a worker does not carry its property package: give the
 * project (or the flowsheet document) as `project` too. Numbers and curves only: nothing here changes the flowsheet or designs an exchanger.
 *
 * Method and sources
 *  - The problem table: D. L. Westphalen and M. R. Wolf Maciel, "Pinch analysis based on rigorous physical properties", Braz. J. Chem. Eng. 16(3) (1999),
 *    doi:10.1590/S0104-66321999000300006 (open access, CC BY-NC 4.0; read 2026-12-29), the six steps after Linnhoff and Flower (1978): hot streams shifted
 *    down and cold streams up by dTmin/2; the intervals between the shifted temperatures; the balance of each; the heat cascaded from the top; the most
 *    negative flow is the hot utility; cascaded again from it, the last flow is the cold utility and the pinch is where the flow is zero.
 *  - The same article shows why a stream's real temperature-heat curve is needed, not a constant heat capacity: with a phase change its example's hot
 *    utility is 5883 kJ/h and not 20 000. The article halves a temperature interval until the enthalpy at its middle agrees with the mean of its ends (within 1 %).
 *    Here each stream is halved by itself, until its middle lies within 0.02 K of the straight line.
 *  - A load at one temperature (a boiling pure substance, a stirred vessel) is a step of the cascade at that temperature, exact: no invented width.
 *  - "Energy should not be transferred across the pinch" (Northwestern University Process Design wiki, "Pinch analysis", as read for proposal 0031): a heater
 *    below the pinch, a cooler above it and heat exchanged across it add up to what the plant uses above its target (checked in test/heat-targets.test.js).
 *
 * Streams: heaters, coolers and flash drums from the mixed inlet to the outlet; both sides of every exchanger; the overhead vapour of a condenser and the
 * liquid that enters a reboiler; the feed of an evaporator's first effect; loads at one temperature for crystallizers, extractors, heated stages and, on
 * request, reactors. The duties themselves are read from ./heat-duties.js, as the cost engine reads them.
 * Units: K, kPa, kW.
 */
import { fail } from "../util/errors.js";
import { withRangePolicy, collectExtrapolations } from "../util/ranges.js";
import { checkUserData } from "../thermo/user-data.js";
import { stream } from "../stream/stream.js";
import { methodSystem, blockSystem, intoBlock } from "../units/own-method.js";
import { unitType } from "../units/units.js";
import { flowsheetOfResult } from "./flowsheet.js";
import { normalizeFlowsheet, flowsheetSystem } from "./document.js";
import { heatDuties, flowingStreams } from "./heat-duties.js";
import { DTMIN_DEFAULT_K, blockOfEntry, checkHeatSettings, covers } from "./heat-settings.js";

export { DTMIN_DEFAULT_K };
/** A duty below this share of the sum of all duties is shown and not counted (proposal 0031). */
export const NEGLIGIBLE_SHARE = 1e-3;
const NOISE = 1e-6;          // below this share a duty is a solver's rounding, not heat
const CURVE_K = 0.02;        // the largest error of temperature inside one straight piece of a curve (own choice; halving it changes no target by 0.1 %)
const PIECES = 8, DEPTH = 9; // at least 8 pieces; a piece is halved at most 9 times
const POINT_K = 1e-6;        // a piece narrower than this is a load at one temperature
const ENDS_K = 0.05;         // a curve must end this close to the solved outlet

const REACTORS = ["conversion-reactor", "yield-reactor", "equilibrium-reactor", "gibbs-reactor", "cstr", "pfr"];
const NO_PATH = { separator: "a component separator has no path of temperatures: draw a heater or cooler", membrane: "the heat of a membrane has no path of temperatures", pipe: "heat lost to or taken from the surroundings" };
const sum = v => v.reduce((a, b) => a + b, 0);
const sig = x => +Number(x).toPrecision(4);
const degC = T => `${+(T - 273.15).toFixed(1)} °C`;

// ---------------------------------------------------------------------------------------
// The problem table

const checkDT = v => {
  const d = v == null ? DTMIN_DEFAULT_K : v;
  if (typeof d !== "number" || !Number.isFinite(d) || d < 0) throw fail("BAD_INPUT", `Heat targets: dTmin_K, the smallest temperature difference, must be a number of 0 or more (got ${JSON.stringify(v)}).`, { where: [{ field: "dTmin_K" }] });
  return d;
};

/** The pieces of a stream as loads: { hot, lo, hi, q }, q > 0; lo = hi for a load at one temperature. */
const loadsOf = s => s.segments.filter(g => g.duty_kW > 0).map(g => {
  const lo = Math.min(g.T_from_K, g.T_to_K), hi = Math.max(g.T_from_K, g.T_to_K), mid = (lo + hi) / 2;
  return hi - lo < POINT_K ? { hot: s.kind === "hot", lo: mid, hi: mid, q: g.duty_kW } : { hot: s.kind === "hot", lo, hi, q: g.duty_kW };
});

/** The heat of a load between two temperatures (a < b), without a load at one temperature. */
const between = (l, a, b) => (l.hi > l.lo ? l.q * Math.max(0, Math.min(b, l.hi) - Math.max(a, l.lo)) / (l.hi - l.lo) : 0);

/** The cascade of loads: nodes from the hottest down, each { T, step, flow }; step 0 on arrival, 1 after the hot loads at T, 2 after the cold ones. */
function cascadeOf(loads, dT) {
  const L = loads.map(l => { const d = l.hot ? -dT / 2 : dT / 2; return { ...l, lo: l.lo + d, hi: l.hi + d }; });
  const Ts = [...new Set(L.flatMap(l => [l.lo, l.hi]))].sort((a, b) => b - a);
  const nodes = [], rows = [];
  let flow = 0;
  Ts.forEach((T, i) => {
    if (i > 0) {
      const s = sum(L.map(l => (l.hot ? 1 : -1) * between(l, T, Ts[i - 1])));
      flow += s; rows.push({ from: Ts[i - 1], to: T, surplus: s, out: flow });
    }
    nodes.push({ T, step: 0, flow });
    const at = L.filter(l => l.lo === l.hi && l.lo === T);
    if (at.length) {
      // at one temperature the hot loads can heat the cold ones, so they come first
      const h = sum(at.filter(l => l.hot).map(l => l.q)), c = sum(at.filter(l => !l.hot).map(l => l.q));
      nodes.push({ T, step: 1, flow: flow + h }, { T, step: 2, flow: flow + h - c });
      flow += h - c; rows.push({ from: T, to: T, surplus: h - c, out: flow });
    }
  });
  return { L, nodes, rows, end: flow };
}

/** The curve of the hot or the cold loads together: [[H, T], ...] from the coldest up, the first H given. */
function compositeOf(loads, H0) {
  const Ts = [...new Set(loads.flatMap(l => [l.lo, l.hi]))].sort((a, b) => a - b), out = [];
  let H = H0;
  Ts.forEach((T, i) => {
    if (i > 0) H += sum(loads.map(l => between(l, Ts[i - 1], T)));
    out.push([H, T]);
    const q = sum(loads.filter(l => l.lo === l.hi && l.lo === T).map(l => l.q));
    if (q > 0) { H += q; out.push([H, T]); }
  });
  return out;
}

/** Straight streams { kind, T_supply_K, T_target_K, duty_kW or CP_kW_K } or streams with segments, checked and with segments. */
function given(s, i) {
  const who = `Heat targets: stream ${s?.id ?? i + 1}`, ok = v => typeof v === "number" && Number.isFinite(v);
  if (!["hot", "cold"].includes(s?.kind)) throw fail("BAD_INPUT", `${who}: kind is "hot" (it gives heat) or "cold" (it takes heat).`);
  const segments = s.segments ?? [{ T_from_K: s.T_supply_K, T_to_K: s.T_target_K, duty_kW: s.duty_kW ?? (s.CP_kW_K != null ? s.CP_kW_K * Math.abs(s.T_target_K - s.T_supply_K) : null) }];
  if (!Array.isArray(segments) || !segments.every(g => ok(g.T_from_K) && ok(g.T_to_K) && ok(g.duty_kW) && g.T_from_K > 0 && g.T_to_K > 0 && g.duty_kW >= 0)) throw fail("BAD_INPUT", `${who}: give T_supply_K, T_target_K and duty_kW (or CP_kW_K), or segments { T_from_K, T_to_K, duty_kW }, as numbers; duties are positive.`);
  if (!s.segments && (s.kind === "hot" ? s.T_target_K > s.T_supply_K : s.T_target_K < s.T_supply_K)) throw fail("BAD_INPUT", `${who}: a ${s.kind} stream must ${s.kind === "hot" ? "cool down" : "warm up"} (${s.T_supply_K} to ${s.T_target_K} K).`);
  return { ...s, segments };
}

/**
 * The targets of streams given by hand: { kind: "hot" | "cold", T_supply_K, T_target_K, duty_kW | CP_kW_K } (a constant heat capacity), or with
 * `segments`. Returns the targets, the pinch, the cascade and the curves (the head of this file), and `side(stream)` → { above_kW, below_kW }.
 */
export function problemTable(streams, { dTmin_K } = {}) {
  const dT = checkDT(dTmin_K);
  if (!Array.isArray(streams)) throw fail("BAD_INPUT", "Heat targets: give a list of streams.");
  const list = streams.map(given), loads = list.flatMap(loadsOf), scale = sum(loads.map(l => l.q));
  if (!(scale > 0)) throw fail("BAD_INPUT", "Heat targets: there is no stream to heat or cool, so there is no target.", { reason: "NO_STREAMS" });
  const { nodes, rows, end } = cascadeOf(loads, dT), tol = 1e-9 * scale;
  let least = 0;
  for (const n of nodes) if (n.flow < least) least = n.flow;
  const clean = v => (Math.abs(v) <= tol ? 0 : v), hot = clean(-least), cold = clean(end + hot);
  const flows = nodes.map(n => clean(n.flow + hot));
  // the pinch: a flow of zero with heat both above and below it. The first node has nothing above, the last nothing below
  const worked = nodes.map((_, i) => ({ above: i > 0 && nodes.slice(0, i).some((n, k) => Math.abs(flows[k] - flows[i]) > tol) || (i > 0 && hot > 0), below: nodes.slice(i + 1).some((n, k) => Math.abs(flows[i + 1 + k] - flows[i]) > tol) || cold > 0 }));
  const zero = nodes.map((n, i) => ({ ...n, i })).filter(n => flows[n.i] === 0 && worked[n.i].above && worked[n.i].below);
  const at = zero[0] ?? null, temps = T => ({ T_shifted_K: T, T_hot_K: T + dT / 2, T_cold_K: T - dT / 2 });
  // without a pinch the whole range lies on one side: above it when only heat is missing, below it when only cooling is
  const threshold = at ? null : hot > 0 && cold === 0 ? "heating only" : cold > 0 && hot === 0 ? "cooling only" : "none";
  const side = s => {
    let above = 0, total = 0;
    for (const l of loadsOf(s)) {
      total += l.q;
      if (!at) { if (threshold === "heating only") above += l.q; continue; }
      const d = l.hot ? -dT / 2 : dT / 2, lo = l.lo + d, hi = l.hi + d;
      if (lo === hi) above += lo > at.T || (lo === at.T && at.step >= (l.hot ? 1 : 2)) ? l.q : 0;
      else above += l.q * Math.max(0, hi - Math.max(at.T, lo)) / (hi - lo);
    }
    return { above_kW: above, below_kW: total - above };
  };
  const others = zero.map(n => n.T).filter((T, i, v) => i > 0 && v[i - 1] - T > POINT_K);   // rounding makes no second pinch
  return {
    dTmin_K: dT, hot_utility_kW: hot, cold_utility_kW: cold, pinch: at ? { ...temps(at.T), ...(others.length ? { more: others.map(temps) } : {}) } : null, threshold,
    cascade: rows.map(r => ({ T_from_shifted_K: r.from, T_to_shifted_K: r.to, surplus_kW: r.surplus, heat_flow_kW: clean(r.out + hot) })),
    composite: { hot: compositeOf(loads.filter(l => l.hot), 0), cold: compositeOf(loads.filter(l => !l.hot), cold) },
    grand: nodes.map((n, i) => [flows[i], n.T]).filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]),
    side,
  };
}

// ---------------------------------------------------------------------------------------
// The streams of a flowsheet

const phase = v => (v == null ? null : v <= 1e-9 ? 0 : v >= 1 - 1e-9 ? 2 : 1);

/**
 * The temperature-heat curve of a flow from H0 to H1 (kW) as straight pieces. At one pressure the pieces are halved in temperature, as in the article: a
 * flash at given temperature and pressure tells the heat there (a boiling pure substance closes in on a step at its boiling point). With a pressure drop the
 * pressure is linear in the heat, so the pieces are halved in heat and a pressure-enthalpy flash tells the temperature. `end` is the temperature the curve
 * itself reaches, to compare with the solved flowsheet.
 */
function curve(sys, flows, P0, P1, H0, H1, T0 = null, tol = CURVE_K) {
  const Q = Math.abs(H1 - H0), point = (f, s) => ({ f, T: s.T_K, ph: phase(s.VF) });
  const byHeat = f => point(f, stream(sys, { flow_kmol_h: flows, P_kPa: P0 + (P1 - P0) * f, H_kW: H0 + (H1 - H0) * f }));
  const byT = T => { const s = stream(sys, { flow_kmol_h: flows, P_kPa: P0, T_K: T }); return point((s.H_kW - H0) / (H1 - H0), s); };
  const first = byHeat(0), last = byHeat(1), a0 = T0 != null && Math.abs(first.T - T0) < ENDS_K ? { ...first, T: T0 } : first;
  const run = (middle, depth0) => {
    const segments = [];
    let rough = 0;
    const add = (a, b) => segments.push({ T_from_K: a.T, T_to_K: b.T, duty_kW: Q * (b.f - a.f) });
    const split = (a, b, depth) => {
      if (Math.abs(b.T - a.T) <= tol && middle === "T") { add(a, b); return; }
      const m = middle === "T" ? byT((a.T + b.T) / 2) : byHeat((a.f + b.f) / 2);
      // heat that does not grow with the temperature: not a curve of one pressure
      if (m.f < a.f - 1e-7 || m.f > b.f + 1e-7) return null;
      m.f = Math.min(b.f, Math.max(a.f, m.f));
      const off = b.f > a.f ? Math.abs(m.T - (a.T + (b.T - a.T) * (m.f - a.f) / (b.f - a.f))) : 0;
      // a boiling or dew point inside the piece is closed in on, although the middle may agree by chance
      if ((off > tol || (a.ph !== b.ph && depth > depth0 - 4)) && depth > 0) return split(a, m, depth - 1) === null || split(m, b, depth - 1) === null ? null : undefined;
      rough = Math.max(rough, off);
      add(a, m); add(m, b);
    };
    const pts = [a0];
    for (let i = 1; i < PIECES; i++) {
      const m = middle === "T" ? byT(a0.T + (last.T - a0.T) * i / PIECES) : byHeat(i / PIECES), p = pts.at(-1);
      if (m.f < p.f - 1e-7 || m.f > 1 + 1e-7) return null;
      pts.push({ ...m, f: Math.min(1, Math.max(p.f, m.f)) });
    }
    pts.push(last);
    for (let i = 0; i < PIECES; i++) if (split(pts[i], pts[i + 1], depth0) === null) return null;
    return { segments, start: a0.T, end: last.T, rough };
  };
  if (P0 === P1 && Math.abs(last.T - a0.T) <= tol) return { segments: [{ T_from_K: a0.T, T_to_K: last.T, duty_kW: Q }], start: a0.T, end: last.T, rough: 0 };
  return (P0 === P1 ? run("T", 16) : null) ?? run("heat", DEPTH);
}

/** The inlets of a block as one flow, as the block mixes them (src/units/units.js): flows and enthalpies added, the lowest pressure. */
const inletOf = list => (list.length ? { flows: list[0].flows.map((_, i) => sum(list.map(s => s.flows[i]))), P: Math.min(...list.map(s => s.P_kPa)), H: sum(list.map(s => s.H_kW)), T: list.length === 1 ? list[0].T_K : null } : null);

/** All the heat at one temperature. */
const held = (T, Q) => ({ segments: [{ T_from_K: T, T_to_K: T, duty_kW: Math.abs(Q) }], start: T, end: T, rough: 0 });

/** What enters a column's condenser, its reboiler or a pumparound's cooler, or null where the profile does not hold it: { flows, T, VF, P, end }. */
function columnFlow(d, r, ids) {
  const st = r.state ?? {}, prof = r.profile ?? [], v = (x, F) => (x && F > 0 ? ids.map(c => (x[c] ?? 0) * F) : null), N = prof.length;
  if (d.part === "condenser") {
    const top = prof[0], T_end = d.T.out;
    // the shortcut's profile has no stage below the condenser: the vapour is the reflux and the distillate together
    if (st.mode === "shortcut") {
      const back = v(top.x, top.L_kmol_h), out = st.condenser === "total" ? v(top.x, st.D_kmol_h) : v(top.y, top.V_kmol_h);
      return back && out ? { flows: back.map((f, i) => f + out[i]), T: null, VF: 1, P: top.P_kPa, end: T_end } : null;
    }
    const s = prof[1], flows = v(s?.y, s?.V_kmol_h);
    return flows ? { flows, T: s.T_K, VF: 1, P: s.P_kPa, end: T_end } : null;
  }
  if (d.part === "reboiler") {
    const s = st.mode === "shortcut" ? null : prof[N - 2], flows = v(s?.x, s?.L_kmol_h);
    return flows ? { flows, T: s.T_K, VF: 0, P: s.P_kPa, end: d.T.out } : null;
  }
  const p = st.pumparounds[d.k], s = prof.find(q => q.stage === p.from_stage), flows = v(s?.x, p.flow_kmol_h);
  return flows ? { flows, T: s.T_K, VF: 0, P: s.P_kPa, end: p.return_T_K } : null;
}

/** The property package and the document behind a result. */
function origin(result, project) {
  if (!result || typeof result !== "object" || !result.streams || !result.blocks) throw fail("BAD_INPUT", "Heat targets: the first argument must be a solved flowsheet (what runFlowsheet or solveFlowsheet returned).");
  if (project == null) {
    const o = flowsheetOfResult(result);
    if (!o) throw fail("BAD_INPUT", "Heat targets: this result was saved or copied, so it does not hold its property method: give its project (or flowsheet) as well, utilityTargets(result, { project }).");
    return { sys: o.sys, doc: o.fs };
  }
  const isProject = typeof project === "object" && ("flowsheet" in project || "fugacity_project" in project), userData = checkUserData(isProject ? project.user_data ?? null : null);
  const doc = normalizeFlowsheet(isProject ? project.flowsheet : project, userData), missing = doc.blocks.find(b => !result.blocks[b.id]) ?? doc.streams.find(s => !result.streams[s.id]);
  if (missing) throw fail("BAD_INPUT", `Heat targets: ${missing.id} is in the project and not in the result: solve the project again.`);
  return { sys: flowsheetSystem(doc, userData), doc };
}

/** Why a duty is left out by default; null: it is counted. */
const leftOut = d => (REACTORS.includes(d.type) ? "reactor" : NO_PATH[d.type] ? "no path" : null);
const reasonOf = (code, d) => ({ user: "left out by you", reactor: "a reactor: its duty holds the heat of reaction; take it in with include", "no path": NO_PATH[d?.type], negligible: "negligible: below 0.1 % of all duties" })[code] ?? null;

function targets(result, o) {
  checkDT(o.dTmin_K);
  const tol = o.curve_K ?? CURVE_K, { sys, doc } = origin(result, o.project);
  const known = new Map(doc.blocks.map(b => [b.id, b])), notes = [], warnings = [];
  for (const key of ["exclude", "include"]) {
    const v = o[key] ?? [];
    if (!Array.isArray(v) || !v.every(id => typeof id === "string")) throw fail("BAD_INPUT", `Heat targets: ${key} must be a list of block ids, e.g. ["R1"].`, { where: [{ field: key }] });
  }
  // what is not given comes from the project; an id given in one list goes before the other list as saved
  const saved = checkHeatSettings(doc.heatIntegration) ?? {}, from = (key, other) => o[key] ?? (saved[key] ?? []).filter(id => !(o[other] ?? []).some(g => covers(g, id)));
  const dT = checkDT(o.dTmin_K ?? saved.dTmin_K), exclude = new Set(from("exclude", "include")), include = new Set(from("include", "exclude"));
  for (const [key, set] of [["exclude", exclude], ["include", include]]) {
    const strange = [...set].filter(id => !blockOfEntry(id, known));
    if (strange.length) throw fail("BAD_INPUT", `Heat targets: ${key}${o[key] == null ? " (saved in the project)" : ""}: ${strange.join(", ")} is not a block of the flowsheet.`, { reason: "UNKNOWN_BLOCK", where: [{ field: key }] });
  }
  const used = [o.dTmin_K == null && saved.dTmin_K != null ? `${sig(dT)} K as the smallest temperature difference` : null, o.exclude == null && exclude.size ? `${[...exclude].join(", ")} left out` : null, o.include == null && include.size ? `${[...include].join(", ")} taken in` : null].filter(Boolean);
  if (used.length) notes.push(`Settings saved in the project were used: ${used.join("; ")}.`);
  const both = [...include].find(id => exclude.has(id));
  if (both) throw fail("BAD_INPUT", `Heat targets: ${both} is in exclude and in include: choose one.`, { where: [{ field: "include" }] });

  // 1. every heat duty: the blocks with a duty, and the two sides of each exchanger
  const items = [];
  for (const d of heatDuties(doc, result)) items.push({ d, block: d.block, name: d.id, Q: d.duty_kW, link: d.joined ? `energy ${d.joined}` : null });
  for (const b of doc.blocks.filter(x => x.type === "hx")) {
    const q = result.blocks[b.id]?.state?.duty_kW ?? 0;
    if (q > 0) for (const side of ["hot", "cold"]) items.push({ hx: side, block: b.id, name: `${b.id}:${side}`, Q: side === "hot" ? -q : q, link: `hx ${b.id}` });
  }
  const all = sum(items.map(x => Math.abs(x.Q)));
  const real = items.filter(x => Math.abs(x.Q) > NOISE * all);
  for (const x of real) {
    x.id = `${x.block}:${x.hx ?? (x.d.part === "main" ? (x.Q < 0 ? "hot" : "cold") : x.d.id.slice(x.block.length + 1))}`;
    const byUser = exclude.has(x.id) ? "out" : include.has(x.id) ? "in" : exclude.has(x.block) ? "out" : include.has(x.block) ? "in" : null, taken = byUser === "in";
    x.by_default = (x.d ? leftOut(x.d) : null) ?? (Math.abs(x.Q) < NEGLIGIBLE_SHARE * all ? "negligible" : null);
    if (taken && x.d && NO_PATH[x.d.type]) throw fail("BAD_INPUT", `Heat targets: ${x.block} cannot be taken in: ${NO_PATH[x.d.type]}.`, { where: [{ field: "include", block: x.block }] });
    x.left_out = byUser === "out" ? "user" : taken ? null : x.by_default;
    x.reason = reasonOf(x.left_out, x.d);
  }
  // heat that one block gives to another counts on both sides or on neither
  for (const link of new Set(real.map(x => x.link).filter(Boolean))) {
    const pair = items.filter(x => x.link === link), out = pair.find(x => x.reason);
    if (out) for (const x of pair) if (!x.reason) Object.assign(x, { reason: `it exchanges heat with ${out.name}, which is left out`, left_out: "partner", partner: out.id });
  }

  // 2. the temperature-heat curve of each
  const ids = sys.ids;
  // a block with its own property method: its streams in that method, their enthalpies kept
  const streamsAt = (id, side, port = null) => {
    const b = known.get(id), own = blockSystem(unitType(b.type), sys, b.spec, port);
    return { own, list: flowingStreams(doc, result, id, side, port).map(s => intoBlock(own, sys, s)) };
  };
  const curveOf = x => {
    const { d, Q } = x;
    if (x.hx) {
      const { own, list: [s] } = streamsAt(x.block, "to", x.hx), { list: [e] } = streamsAt(x.block, "from", x.hx);
      return { ...curve(own, s.flows, s.P_kPa, e.P_kPa, s.H_kW, s.H_kW + Q, s.T_K, tol), want: e.T_K };
    }
    const r = result.blocks[d.block];
    if (d.type === "column" && d.part !== "stage") {
      const csys = known.get(d.block).spec?.method ? methodSystem(sys, r.method ?? known.get(d.block).spec.method) : sys, f = columnFlow(d, r, ids), at = d.part === "condenser" ? Math.min(d.T.in, d.T.out) : d.T.out;
      if (d.part === "reboiler" && r.state?.mode === "shortcut") { x.note = "the shortcut column has no stage above its reboiler: all heat at the temperature of the bottoms"; return held(at, Q); }
      // a flow the profile does not hold, or a curve that misses the solved temperature (a feed into the condenser, a decanter): all heat at the outlet's temperature
      try {
        if (!f) throw fail("NOT_AVAILABLE", "the column's profile does not hold the flow");
        const sat = stream(csys, { flow_kmol_h: f.flows, P_kPa: f.P, VF: f.VF }), s = f.T == null || Math.abs(sat.T_K - f.T) < ENDS_K ? sat : stream(csys, { flow_kmol_h: f.flows, P_kPa: f.P, T_K: f.T });
        const c = curve(csys, f.flows, f.P, f.P, s.H_kW, s.H_kW + Q, s.T_K, tol);
        if (!(Math.abs(c.end - f.end) < 10 * ENDS_K)) throw fail("NO_CONVERGENCE", `the curve ends at ${degC(c.end)} and the column at ${degC(f.end)}`);
        return c;
      } catch (e) {
        if (!e.code) throw e;
        warnings.push({ code: "ONE_TEMPERATURE", block: d.block, id: d.id, message: `${d.id}: its temperature-heat curve could not be followed (${e.message}). All its heat is taken at ${degC(at)}, the outlet's temperature: the target can only be too high, not too low.` });
        return held(at, Q);
      }
    }
    if (d.part === "stage" || ["crystallizer", "extraction"].includes(d.type) || REACTORS.includes(d.type)) {
      const along = (r.reaction?.kinetic?.profile ?? []).map(p => p.T_K);
      if (along.length && Math.max(...along) - Math.min(...along) > 1) throw fail("NOT_AVAILABLE", `Heat targets: ${d.block} is not at one temperature (${degC(Math.min(...along))} to ${degC(Math.max(...along))}), so its heat has no place on the curves yet: leave it out.`, { where: [{ field: "include", block: d.block }] });
      const T = ["crystallizer", "extraction"].includes(d.type) ? r.state?.T_K ?? d.T?.out : d.T?.out;
      if (!Number.isFinite(T)) throw fail("BAD_INPUT", `Heat targets: ${d.id} has a duty and no temperature (it has no flow): leave it out (exclude).`, { where: [{ block: d.block }] });
      return held(T, Q);
    }
    // a heater, a cooler, a drum or the first effect of an evaporator: the mixed inlet to the outlet
    const { own, list } = streamsAt(d.block, "to"), s = inletOf(list);
    if (!s) throw fail("BAD_INPUT", `Heat targets: ${d.id} has a duty and no flow: leave it out (exclude).`, { where: [{ block: d.block }] });
    const { list: outs } = streamsAt(d.block, "from"), first = d.type === "evaporator" ? { T_K: r.state.T_effects_K[0], P_kPa: r.state.P_effects_kPa[0] } : d.type === "flash" ? r.state : outs[0];
    return { ...curve(own, s.flows, s.P, first.P_kPa, s.H, s.H + Q, s.T, tol), want: first.T_K };
  };

  const { value: streams, extrapolations } = collectExtrapolations(() => real.map(x => {
    const kind = x.Q < 0 ? "hot" : "cold", duty = Math.abs(x.Q), id = x.id;
    const head = { id, block: x.block, ...(x.d ? { duty_id: x.d.id } : {}), kind, left_out: x.left_out ?? null, by_default: x.by_default, ...(x.partner ? { partner: x.partner } : {}) };
    x.stream = head;
    if (x.reason) return Object.assign(head, { T_supply_K: x.d?.T?.in ?? null, T_target_K: x.d?.T?.out ?? null, duty_kW: duty, segments: [], included: false, reason: x.reason });
    let c;
    try { c = curveOf(x); } catch (e) {
      if (!e.code || e.message.startsWith("Heat targets")) throw e;
      throw fail(e.code, `Heat targets: the temperature-heat curve of ${id} could not be calculated: ${e.message} Leave ${x.block} out (exclude) to get the target of the rest.`, { where: [{ block: x.block }] });
    }
    if (c.want != null && !(Math.abs(c.end - c.want) < ENDS_K)) throw fail("NO_CONVERGENCE", `Heat targets: the temperature-heat curve of ${id} ends at ${degC(c.end)}, the solved flowsheet at ${degC(c.want)}. Leave ${x.block} out (exclude) to get the target of the rest.`, { where: [{ block: x.block }] });
    if (c.rough > 5 * tol) warnings.push({ code: "ROUGH_CURVE", block: x.block, message: `${id}: its curve bends more sharply than it was followed (up to ${sig(c.rough)} K off).` });
    return Object.assign(head, { T_supply_K: c.start, T_target_K: c.end, duty_kW: duty, segments: c.segments, included: true, reason: x.note ?? null });
  }));

  // 3. the targets
  const counted = real.filter(x => !x.reason);
  if (!counted.length) throw fail("BAD_INPUT", `Heat targets: nothing in this flowsheet is heated or cooled${streams.length ? ` but what is left out (${streams.map(s => `${s.block}: ${s.reason}`).join("; ")})` : ""}, so there is no target.`, { reason: "NO_STREAMS", streams, where: [{ field: "flowsheet" }] });
  const { side, ...t } = problemTable(counted.map(x => x.stream), { dTmin_K: dT });

  // 4. what the plant uses now, and where
  const utility = counted.filter(x => !x.link), hot = sum(utility.filter(x => x.Q > 0).map(x => x.Q)), cold = sum(utility.filter(x => x.Q < 0).map(x => -x.Q));
  const scale = sum(counted.map(x => Math.abs(x.Q))), small = 1e-6 * scale, over = v => (Math.abs(v) <= 1e-9 * scale ? 0 : v);
  const blocks = utility.map(x => {
    const { above_kW, below_kW } = side(x.stream), wrong = x.Q > 0 ? below_kW : above_kW, all_ = wrong >= Math.abs(x.Q) - small;
    return { id: x.d.id, block: x.block, stream: x.stream.id, service: x.d.service, duty_kW: x.Q, above_pinch_kW: above_kW, below_pinch_kW: below_kW,
      misplaced_kW: wrong > small ? wrong : 0, note: wrong > small ? `${x.Q > 0 ? "heats below" : "cools above"} the pinch${all_ ? "" : ` with ${sig(wrong)} kW of it`}` : null };
  });
  const place = p => (p.below_kW <= small ? "above" : p.above_kW <= small ? "below" : "across");
  const matches = [...new Set(counted.map(x => x.link).filter(Boolean))].map(link => {
    const pair = counted.filter(x => x.link === link), h = pair.find(x => x.Q < 0), c = pair.find(x => x.Q > 0);
    if (!h || !c) throw fail("BAD_INPUT", `Heat targets: ${pair.map(x => x.name).join(" and ")} are joined by an energy stream and do not exchange heat.`);
    const a = side(h.stream), b = side(c.stream), across = a.above_kW - b.above_kW;
    return { id: h.hx ? h.block : link.slice(7), hot: h.stream.id, cold: c.stream.id, duty_kW: -h.Q, hot_side: place(a), cold_side: place(b), cross_pinch_kW: Math.abs(across) > small ? across : 0,
      dT_min_K: h.hx ? result.blocks[h.block]?.sizing?.dT_min_K ?? null : null };
  });

  // 5. in words
  const near = matches.filter(m => m.dT_min_K != null && m.dT_min_K < dT - 1e-6);
  if (near.length) notes.push(`${near.map(m => `${m.id} works with ${sig(m.dT_min_K)} K`).join(", ")}: closer than the smallest temperature difference of ${sig(dT)} K, so the plant can use less than this target. A smaller difference compares like with like.`);
  if (t.pinch == null) notes.push(t.threshold === "heating only" ? "No pinch: this plant needs only heat, at least with this temperature difference." : t.threshold === "cooling only" ? "No pinch: this plant needs only cooling, at least with this temperature difference." : "No pinch: with this temperature difference the plant's own heat covers everything.");
  if (t.pinch?.more) notes.push(`The heat flow is zero at ${1 + t.pinch.more.length} temperatures; the hottest is given as the pinch.`);
  for (const id of [...exclude, ...include]) if (!real.some(x => x.block === id || x.id === id)) notes.push(`${id} is neither heated nor cooled: leaving it out or taking it in changes nothing.`);
  const out = real.filter(x => x.reason), outUtility = out.filter(x => !x.link);
  if (outUtility.length) notes.push(`Not counted, neither in the target nor in what the plant uses: ${outUtility.map(x => `${x.block} (${sig(Math.abs(x.Q))} kW of ${x.Q > 0 ? "heating" : "cooling"}, ${x.reason})`).join("; ")}.`);
  if (counted.some(x => x.d && REACTORS.includes(x.d.type))) notes.push("A reactor's duty is taken at its outlet temperature.");
  for (const x of counted.filter(q => q.d?.type === "evaporator")) notes.push(`${x.block}: only the steam of its first effect is counted; the condenser of its last vapour is not in the simulation.`);
  return { ...t, current: { hot_kW: hot, cold_kW: cold, excess_hot_kW: over(hot - t.hot_utility_kW), excess_cold_kW: over(cold - t.cold_utility_kW) }, streams, blocks, matches,
    left_out: { hot_kW: sum(outUtility.filter(x => x.Q > 0).map(x => x.Q)), cold_kW: sum(outUtility.filter(x => x.Q < 0).map(x => -x.Q)) }, notes, warnings, ...(extrapolations.length ? { extrapolations } : {}) };
}

/** The targets of a solved flowsheet: the head of this file. */
export function utilityTargets(result, o = {}) {
  if (o == null || typeof o !== "object" || Array.isArray(o)) throw fail("BAD_INPUT", "Heat targets: the options are an object such as { dTmin_K: 10 }.");
  const strange = Object.keys(o).filter(k => !["dTmin_K", "exclude", "include", "project", "curve_K"].includes(k));
  if (strange.length) throw fail("BAD_INPUT", `Heat targets: unknown option ${strange.join(", ")}. Known: dTmin_K, exclude, include, project.`, { where: strange.map(field => ({ field })) });
  // the curves follow the range policy of the solved flowsheet
  return withRangePolicy({ strictRanges: result?.rangeMode === "strict" }, () => targets(result, o));
}
