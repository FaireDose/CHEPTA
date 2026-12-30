/**
 * The Energy page without its page (proposal 0031, step A3; docs/ENERGY_USE.md): the numbers of the heat targets (src/flowsheet/heat-targets.js) in
 * everyday words, and the change of a setting. Nothing is calculated here a second time: every kW is one of the engine's.
 *
 * DOM-free (tested in test/energy-view.test.js). A view helper (layer 6).
 */
import { utilityTargets } from "../flowsheet/heat-targets.js";
import { DTMIN_DEFAULT_K, checkHeatSettings, covers } from "../flowsheet/heat-settings.js";
import { blockName } from "./flowsheet-logic.js";

/** The targets of the solution with these settings (null: the defaults), as the request heat_targets gives them. */
export function heatAnswer({ flowsheet, userData = null, result, settings = null }) {
  return utilityTargets(result, { dTmin_K: settings?.dTmin_K ?? DTMIN_DEFAULT_K, exclude: settings?.exclude ?? [], include: settings?.include ?? [], project: { flowsheet, ...(userData ? { user_data: userData } : {}) } });
}

/** The flowsheet with other settings of the page; none when all are the defaults. */
export function withSettings(fs, settings) {
  const { heatIntegration: _old, ...rest } = fs, s = checkHeatSettings(settings);
  return s ? { ...rest, heatIntegration: s } : rest;
}

// ---------------------------------------------------------------- numbers and names

/** kW for a table: the same number of decimals for all of `values`, four digits for the largest. Returns the function that writes one. */
export function kwFormat(values) {
  const top = Math.max(0, ...values.map(v => Math.abs(v ?? 0))), d = top > 0 ? Math.min(6, Math.max(0, 3 - Math.floor(Math.log10(top)))) : 0;
  return v => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).replace("-", "−");
}
export const share = (part, all) => { const p = 100 * part / all; return !(all > 0) ? "–" : part > 0 && p < 0.5 ? "< 1 %" : `${Math.round(p)} %`; };

const PART = { condenser: "condenser", reboiler: "reboiler", effect1: "first effect", heater: "heating", cooler: "cooling" };
/** The name of a stream or duty on the page: "T1 condenser", "E1 heater", "X1 hot side", or the name the person gave the block. `x`: a stream ({ id, block, kind }), or a block's duty ({ id, block, stream }). */
export function placeName(x, blocks) {
  const b = blocks.get(x.block), name = blockName(b) ?? x.block, part = String(x.stream ?? x.id).slice(x.block.length + 1);
  if (part === "hot" || part === "cold") return b?.type === "hx" ? `${name} ${part} side` : b?.type === "heater" && !b.label ? `${name} ${part === "hot" ? "cooler" : "heater"}` : name;
  return `${name} ${PART[part] ?? part.replace(/^(pumparound|stage)(\d+)$/, "$1 $2")}`;
}

// ---------------------------------------------------------------- the answer

/** The heat that could be reused: more is used than needed ("some"), nothing ("none"), or the plant is better than its limit ("beyond"). */
export function reuse(t) {
  const kW = t.current.excess_hot_kW, small = 1e-6 * (t.current.hot_kW + t.current.cold_kW + t.hot_utility_kW + t.cold_utility_kW);
  return { kW: Math.abs(kW) <= small ? 0 : kW, state: kW > small ? "some" : kW < -small ? "beyond" : "none" };
}

/** The first line of the page and the short line under it. */
export function headline(t) {
  const r = reuse(t), kw = answerKw(t);
  if (r.state === "some") return [`Heat the plant could reuse: ${kw(r.kW)}\u00a0kW`, "This is the limit from the temperatures, not a design."];
  if (r.state === "beyond") {
    const near = t.matches.filter(m => m.dT_min_K != null && m.dT_min_K < t.dTmin_K);
    return ["The plant already reuses more heat than this limit", `${near.length ? `${near.map(m => `${m.id} works with ${+m.dT_min_K.toPrecision(3)} K`).join(", ")}.` : "Its exchangers work with a smaller temperature difference."} Type a smaller difference to compare.`];
  }
  if (!(t.current.cold_kW > 0)) return ["No heat to reuse", "The plant only needs heating; it has no stream to cool that could give heat."];
  if (!(t.current.hot_kW > 0)) return ["No heat to reuse", "The plant only needs cooling; it has no stream that could take the heat."];
  return ["No heat to reuse", `The plant already works at the limit for ${+t.dTmin_K.toPrecision(4)} K.`];
}

/** How the first two tables and the headline write their kW: alike, so that the numbers can be compared. */
export const answerKw = t => kwFormat([t.current.hot_kW, t.current.cold_kW, t.hot_utility_kW, t.cold_utility_kW]);
/** The first table: [what, used now, least possible, could be saved, share], as text. */
export function answerRows(t) {
  const c = t.current, kw = answerKw(t), saved = v => (v < 0 ? "none" : kw(v));
  return [["Heating", c.hot_kW, t.hot_utility_kW, c.excess_hot_kW], ["Cooling", c.cold_kW, t.cold_utility_kW, c.excess_cold_kW]].map(([what, now, least, more]) => [what, kw(now), kw(least), saved(more), more < 0 ? "–" : share(more, now)]);
}

const WHY = {
  heater: "Heated with steam or fuel, although a hot stream of the plant could heat it",
  cooler: "Cooled with water or air, although its heat could warm a cold stream of the plant",
  hx: "Gives its heat to a stream that colder heat could warm; the hotter heat is then missing elsewhere",
  near: "Works with a smaller temperature difference than the one typed, and so saves more than the limit",
};
/**
 * Where heat can be saved: { rows: [{ id, name, why, kW, of }], total }, the largest first. `of`: the whole duty when only a part of it stands wrong.
 * The rows add up to the heat that could be reused (the identity of src/flowsheet/heat-targets.js); a negative row is an exchanger that beats the limit.
 */
export function placeRows(t, blocks) {
  const part = (v, all) => (v < all * (1 - 1e-6) ? all : null);
  const rows = [...t.blocks.filter(b => b.misplaced_kW > 0).map(b => ({ id: b.id, name: placeName(b, blocks), why: b.duty_kW > 0 ? WHY.heater : WHY.cooler, kW: b.misplaced_kW, of: part(b.misplaced_kW, Math.abs(b.duty_kW)) })),
    ...t.matches.filter(m => m.cross_pinch_kW).map(m => ({ id: m.id, name: blockName(blocks.get(m.id)) ?? m.id, why: m.cross_pinch_kW > 0 ? WHY.hx : WHY.near, kW: m.cross_pinch_kW, of: part(Math.abs(m.cross_pinch_kW), m.duty_kW) }))];
  return { rows: rows.sort((a, b) => b.kW - a.kW), total: reuse(t).kW };
}

// ---------------------------------------------------------------- the streams

const REASON = { user: "left out by you", reactor: "a reactor: its heat comes from the reaction", negligible: "too small to matter: below 0.1 % of all duties" };
/** Why a stream does not count, in words; null when it does. */
export function reasonWords(s, streams, blocks) {
  if (!s.left_out) return null;
  if (s.left_out === "partner") return `gives or takes heat from ${placeName(streams.find(x => x.id === s.partner), blocks)}, which is left out`;
  return REASON[s.left_out] ?? s.reason.replace(/: draw a heater or cooler$/, "; draw a heater or a cooler in its place");
}

/** The rows of the stream table. `fixed`: it cannot be taken in, so its box cannot be pressed. */
export const streamRows = (streams, blocks) => streams.map(s => ({ id: s.id, name: placeName(s, blocks), hot: s.kind === "hot", on: s.included, from_K: s.T_supply_K, to_K: s.T_target_K, kW: s.duty_kW, reason: reasonWords(s, streams, blocks), fixed: s.by_default === "no path" }));

/** What is not counted or not in the simulation, as one short row, or null. */
export function notCounted(streams, blocks) {
  const out = streams.filter(s => s.left_out && s.left_out !== "partner"), kw = kwFormat(out.map(s => s.duty_kW)), said = [];
  // both sides of an exchanger are one thing
  const seen = new Set(), list = out.filter(s => { const k = blocks.get(s.block)?.type === "hx" ? s.block : s.id; return !seen.has(k) && seen.add(k); });
  const name = s => (blocks.get(s.block)?.type === "hx" ? blockName(blocks.get(s.block)) : placeName(s, blocks)), short = { user: "left out by you", reactor: "a reactor", negligible: "very small" };
  if (list.length) said.push(`Not counted: ${list.slice(0, 4).map(s => `${name(s)} (${kw(s.duty_kW)} kW, ${short[s.left_out] ?? "no path of temperatures"})`).join(", ")}${list.length > 4 ? ` and ${list.length - 4} more` : ""}.`);
  const last = [...new Set(streams.filter(s => s.included && blocks.get(s.block)?.type === "evaporator").map(s => s.block))];
  if (last.length) said.push(`Not in the simulation: the condenser of the last vapour of ${last.map(id => blockName(blocks.get(id))).join(", ")}.`);
  return said.length ? said.join(" ") : null;
}

/** The engine's remarks that the page does not already show in a place of their own (what is not counted, no pinch, the settings). */
export const remarks = t => t.notes.filter(n => !/^(Not counted|No pinch|Settings saved|The heat flow is zero)|only the steam of its first effect/.test(n));

/**
 * The settings after a press on the box of one stream. A stream that is out because its partner is out brings the partner back. A column's parts are
 * chosen one by one; every other block as a whole.
 */
export function toggled(settings, streams, id, on) {
  const s0 = streams.find(s => s.id === id), s = on && s0.left_out === "partner" ? streams.find(x => x.id === s0.partner) : s0;
  const mine = streams.filter(x => x.block === s.block), whole = new Set(mine.map(x => x.duty_id)).size === 1, entry = whole ? s.block : s.id;
  // a column that is named as a whole becomes the list of its parts, so that the others keep their state
  const spread = list => (list ?? []).flatMap(e => (!whole && e === s.block ? mine.map(x => x.id) : [e])), without = list => spread(list).filter(e => !(whole ? covers(s.block, e) : e === s.id));
  const exclude = without(settings?.exclude), include = without(settings?.include);
  if (on && s.by_default) include.push(entry);
  if (!on && !s.by_default) exclude.push(entry);
  return checkHeatSettings({ ...(settings ?? {}), exclude, include });
}

// ---------------------------------------------------------------- the curves

/** The temperatures of a curve [[heat, T], ...] at a heat, for the value under the pointer: none outside it, two where the curve jumps. */
export function curveAt(curve, H) {
  const out = [];
  for (let i = 1; i < curve.length; i++) {
    const [a, Ta] = curve[i - 1], [b, Tb] = curve[i];
    if (H < Math.min(a, b) || H > Math.max(a, b)) continue;
    for (const T of a === b ? [Ta, Tb] : [Ta + (Tb - Ta) * (H - a) / (b - a)]) if (!out.some(x => Math.abs(x - T) < 1e-6)) out.push(T);
  }
  return out.length ? [Math.min(...out), Math.max(...out)].filter((v, i, a) => !i || v !== a[0]) : [];
}

// ---------------------------------------------------------------- no answer

/** Why there is nothing to show for this solution: [title, what to do, "solve" for a Solve button], or null when it is solved and current. */
export function notYet(sol) {
  if (!sol) return ["No flowsheet yet.", "Choose the components and draw the flowsheet."];
  if (sol.pending) return ["The flowsheet is being solved.", "The answer follows when it is done."];
  if (sol.stale) return ["The flowsheet has changed since it was solved.", "Solve it again to see the answer.", "solve"];
  if (sol.unfinished) return ["The calculation was not finished.", "It was stopped. Solve again to see the answer.", "solve"];
  if (sol.error) return ["The flowsheet is not solved.", "See the message above, correct it and solve again."];
  if (!sol.result) return ["The flowsheet is not complete.", `${sol.status?.message ?? ""} Complete it to see the answer.`.trim()];
  return null;
}

/** An error of the engine in the words of the page: { text, block } with the block that can be left out, or null. */
export function errorWords(e) {
  const text = String(e.message).replace(/^Heat targets: (exclude|include)( \(saved in the project\))?: (.*) is not a block of the flowsheet\.$/, "The settings of this page name $3, which is not in the flowsheet.").replace(/^Heat targets: /, "")
    .replace(/ Leave \S+ out \(exclude\) to get the target of the rest\.$/, "").replace(/: leave it out( \(exclude\))?\.$/, ".").replace(/^[a-z](?=[a-z])/, c => c.toUpperCase());
  return { text, block: e.details?.where?.find(w => w.block)?.block ?? null };
}
