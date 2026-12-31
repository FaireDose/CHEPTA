/**
 * The workbench's design specifications and run settings (release 0.6.4, decision 2026-12-02-02), DOM-free.
 *
 * Design specifications (proposal 0022; docs/models/flowsheet.md, "Design specifications"): a list in the flowsheet
 * document, `designSpecs`, each { id, label, vary: { block, key, component | index, min, max, guess },
 * target: { stream | block, quantity, component, value, ratio_of }, tolerance }. This module builds and edits that list
 * with the engine's own names and limits (VARIABLES and the quantities of src/flowsheet/design-specs.js, a column's
 * numbers from variableColumnKeys of src/units/columns/column.js), offers only what the engine accepts (a number the
 * block's specification gives), and puts the engine's answers and refusals into plain words. The engine still checks
 * every specification when it solves; nothing here decides a number.
 *
 * Run settings (proposal 0027; docs/models/flowsheet.md, solver items 6 and 7): solver.columnRestart ("previous", the
 * default, or "cold") and solver.timeLimit_s (seconds); a column's two_liquid_stage and feed_second_liquid (proposal 0024;
 * docs/models/columns.md).
 *
 * A view helper (layer 6): no thermodynamics here. Units are the engine's (K, kPa, kmol/h, kg/h, kW).
 */
import { VARIABLES, STREAM_QUANTITIES, BLOCK_QUANTITIES } from "../flowsheet/design-specs.js";
import { variableColumnKeys, COLUMN_ENTRY_FIELDS, FEED_SECOND_LIQUID, FEED_SECOND_LIQUID_LIMIT } from "../units/columns/column.js";
import { TWO_LIQUID_STAGES } from "../units/columns/two-liquids.js";
import { COLUMN_RESTARTS } from "../flowsheet/flowsheet.js";
import { unitType } from "../units/units.js";
import { timeText } from "./solve-progress.js";

export { COLUMN_RESTARTS, TWO_LIQUID_STAGES, FEED_SECOND_LIQUID, FEED_SECOND_LIQUID_LIMIT };

const clone = o => JSON.parse(JSON.stringify(o));
const given = v => v !== undefined && v !== null && v !== "";

/** How each varied key or target quantity is shown: its words and the kind of unit ("T", "P", "duty", or a fixed unit). */
const KEY_WORDS = {
  flow_kmol_h: ["Molar flow", "kmol/h"], flow_kg_h: ["Mass flow", "kg/h"], T_K: ["Temperature", "T"], P_kPa: ["Pressure", "P"],
  duty_kW: ["Duty", "duty"], fractions: ["Fraction to an outlet", "0 to 1"],
  reflux_ratio: ["Reflux ratio", "L / D"], boilup_ratio: ["Boil-up ratio", "V / B"], distillate_kmol_h: ["Distillate flow", "kmol/h"],
  bottoms_kmol_h: ["Bottoms flow", "kmol/h"], condenser_duty_kW: ["Condenser duty (removed)", "duty"], reboiler_duty_kW: ["Reboiler duty", "duty"],
  condenser_T_K: ["Condenser temperature", "T"], reboiler_T_K: ["Reboiler temperature", "T"], vapour_distillate_kmol_h: ["Vapour distillate flow", "kmol/h"],
  vapour_share: ["Vapour share of the distillate", "0 to 1"], reflux_kmol_h: ["Reflux flow", "kmol/h"], distillate_to_feed: ["Distillate share of the feed", "D / F"],
  subcooling_K: ["Subcooling", "K"], side_draws: ["Side draw flow", "kmol/h"], stage_duties_kW: ["Heat added to a stage", "duty"],
  pumparounds: ["Pumparound flow", "kmol/h"], reflux_over_minimum: ["Reflux over the minimum", "R / Rmin"],
  recovery_light_key_in_distillate: ["Light key's recovery in the distillate", "0 to 1"], recovery_heavy_key_in_bottoms: ["Heavy key's recovery in the bottoms", "0 to 1"],
};
export const QUANTITY_WORDS = {
  flow_kmol_h: ["Molar flow", "kmol/h"], flow_kg_h: ["Mass flow", "kg/h"], component_flow_kmol_h: ["Molar flow of a component", "kmol/h"],
  component_flow_kg_h: ["Mass flow of a component", "kg/h"], mole_fraction: ["Mole fraction", "0 to 1"], mass_fraction: ["Mass fraction", "0 to 1"],
  T_K: ["Temperature", "T"], VF: ["Vapour fraction", "0 to 1"], duty_kW: ["Duty", "duty"], pH: ["pH", ""],
};
/** The quantities that name a component. */
export const WITH_COMPONENT = new Set(["component_flow_kmol_h", "component_flow_kg_h", "mole_fraction", "mass_fraction"]);
/** The unit kind of a varied key or a target quantity: "T", "P", "duty" (converted to the display units) or a label. */
export const unitKind = key => (KEY_WORDS[key] ?? QUANTITY_WORDS[key] ?? [key, ""])[1];
export const keyWords = key => (KEY_WORDS[key] ?? [key])[0];

/**
 * The inputs of a block that a design specification may vary, as the engine allows them: a feed's or splitter's given
 * key (a feed's flow of one component or its total flow; a splitter's outlet, not the "rest"), a heater's or flash
 * drum's given temperature, pressure or duty (not a duty that comes from an energy stream), a column's numbers that its
 * specification gives and its mode uses (CHEPTA-Lab's request 16; decision 2026-11-26-08).
 * @returns {{key:string, label:string, unit:string, component?:boolean, entries?:{index:number,label:string}[]}[]}
 */
export function varyChoices(fs, blockId) {
  const b = fs.blocks.find(x => x.id === blockId);
  if (!b) return [];
  const spec = b.spec ?? {};
  const out = [];
  if (b.type === "column") {
    for (const [k, kind] of Object.entries(variableColumnKeys(spec))) {
      if (kind === "number" && given(spec[k])) out.push({ key: k, label: keyWords(k), unit: unitKind(k) });
      if (kind === "entry" && Array.isArray(spec[k])) {
        const field = COLUMN_ENTRY_FIELDS[k];
        const entries = spec[k].map((e, i) => ({ index: i, ok: given(e?.[field]),
          label: k === "side_draws" ? `Side draw ${i + 1} (stage ${e?.stage})` : k === "pumparounds" ? `Pumparound ${i + 1} (stage ${e?.from_stage} to ${e?.to_stage})` : `Stage ${e?.stage}` }))
          .filter(e => e.ok).map(({ ok, ...e }) => e);
        if (entries.length) out.push({ key: k, label: keyWords(k), unit: unitKind(k), entries });
      }
    }
    return out;
  }
  const kinds = VARIABLES[b.type];
  if (!kinds) return [];
  const qin = (fs.energyStreams ?? []).some(q => q.to === b.id);
  for (const [k, kind] of Object.entries(kinds)) {
    if (!given(spec[k])) continue;
    if (k === "duty_kW" && qin) continue;
    if (kind === "flows") out.push({ key: k, label: keyWords(k), unit: unitKind(k), component: true });
    else if (kind === "list") {
      const arr = Array.isArray(spec[k]) ? spec[k] : [spec[k]];
      const entries = arr.map((v, i) => ({ index: i, label: `Outlet ${i + 1}`, ok: v !== "rest" })).filter(e => e.ok).map(({ ok, ...e }) => e);
      if (entries.length) out.push({ key: k, label: k === "fractions" ? "Fraction to an outlet" : `${keyWords(k)} to an outlet`, unit: unitKind(k), entries });
    } else out.push({ key: k, label: keyWords(k), unit: unitKind(k) });
  }
  return out;
}

/** The blocks with at least one input a design specification may vary. */
export const varyBlocks = fs => fs.blocks.filter(b => varyChoices(fs, b.id).length);

/** What a target may name: every material stream, and every block with a duty. */
export function targetChoices(fs) {
  const streams = fs.streams.map(s => ({ kind: "stream", id: s.id }));
  const blocks = fs.blocks.filter(b => { try { return !!unitType(b.type)?.duty; } catch { return false; } }).map(b => ({ kind: "block", id: b.id }));
  return [...streams, ...blocks];
}
export const targetQuantities = kind => (kind === "block" ? BLOCK_QUANTITIES : STREAM_QUANTITIES);

/** The value now given for a varied input (the start, where no guess is given). */
export function currentValue(fs, vary) {
  const b = fs.blocks.find(x => x.id === vary.block), spec = b?.spec ?? {}, v = spec[vary.key];
  if (v == null) return null;
  if (vary.key === "flow_kmol_h" || vary.key === "flow_kg_h") {
    if (b.type === "feed") {
      const vals = Array.isArray(v) ? v : Object.values(v);
      if (vary.component == null) return vals.reduce((a, x) => a + Number(x), 0);
      return Array.isArray(v) ? Number(v[fs.components.indexOf(vary.component)] ?? 0) : Number(v[vary.component] ?? 0);
    }
  }
  if (Array.isArray(v)) {
    const e = v[vary.index ?? 0];
    return typeof e === "object" && e ? Number(e[COLUMN_ENTRY_FIELDS[vary.key]]) : Number(e);
  }
  return Number(v);
}

/** Bounds to start from for a value: a share 0 to 1; a temperature ±50 K; a pressure, a flow or a ratio a factor of 10
 *  around it (a flow from 0); a duty ±(its size times 4). The person changes them. */
export function defaultBounds(key, value) {
  const u = unitKind(key), v = Number.isFinite(value) ? value : null;
  const r = x => +x.toPrecision(4);
  if (u === "0 to 1") return { min: key === "fractions" ? 0 : 0.001, max: key === "fractions" ? 1 : 0.999 };
  if (u === "T") return v ? { min: r(Math.max(1, v - 50)), max: r(v + 50) } : { min: 250, max: 500 };
  if (u === "duty") { const a = Math.max(Math.abs(v ?? 100), 1) * 4; return { min: r(-a), max: r(a) }; }
  if (u === "K") return { min: 0, max: r(Math.max(10, (v ?? 0) * 4)) };
  const flow = u === "kmol/h" || u === "kg/h";
  if (!v || v <= 0) return { min: flow ? 0 : 0.01, max: 100 };
  // a column's numbers are above 0 (the engine refuses a min of 0 there)
  return { min: flow && !COLUMN_KEYS.has(key) ? 0 : r(v / 10), max: r(v * 10) };
}
const COLUMN_KEYS = new Set([...Object.keys(variableColumnKeys({ mode: "rigorous", condenser: "vapour_liquid" })), ...Object.keys(variableColumnKeys({ mode: "shortcut" }))]);

/** The next free id: DS1, DS2, ... */
export function nextSpecId(fs) {
  const ids = new Set((fs.designSpecs ?? []).map(d => d.id));
  let k = 1;
  while (ids.has(`DS${k}`)) k++;
  return `DS${k}`;
}

/** A vary block for block `blockId`, key `key` (the first allowed when not given), with bounds around its value. */
export function varyFor(fs, blockId, key = null) {
  const choices = varyChoices(fs, blockId);
  const c = choices.find(x => x.key === key) ?? choices[0];
  if (!c) return { block: blockId, key: key ?? "", min: 0, max: 1 };
  const vary = { block: blockId, key: c.key };
  if (c.entries) vary.index = c.entries[0].index;
  const v = currentValue(fs, vary);
  return { ...vary, ...defaultBounds(c.key, v) };
}

/** The value of a target's quantity in a solved flowsheet, for the molar quantities, the temperature and the vapour
 *  fraction (NaN for the others and where it has none): the start of a new specification's value. */
export function targetValue(result, t) {
  if (!result || !t) return NaN;
  if (t.block != null) return result.blocks?.[t.block]?.duty_kW ?? NaN;
  const s = result.streams?.[t.stream];
  if (!s) return NaN;
  switch (t.quantity) {
    case "flow_kmol_h": return s.F_kmol_h;
    case "flow_kg_h": return s.mass_kg_h;
    case "component_flow_kmol_h": return s.flow_kmol_h?.[t.component] ?? NaN;
    case "mole_fraction": return s.F_kmol_h > 0 ? (s.flow_kmol_h?.[t.component] ?? 0) / s.F_kmol_h : NaN;
    case "T_K": return s.T_K ?? NaN;
    case "VF": return s.VF ?? NaN;
    case "pH": return s.phases?.find(p => p.type === "liquid")?.aqueous?.pH ?? NaN;
    default: return NaN;
  }
}

/**
 * A new design specification: the first block with an input to vary, and the first product stream's molar flow as the
 * target, at its solved value when there is one (the person then sets the value asked).
 * @returns {{fs: object, id: string}|{fs: object, id: null, note: string}}
 */
export function addDesignSpec(fs, result = null) {
  const blocks = varyBlocks(fs);
  if (!blocks.length) return { fs, id: null, note: "No block has an input to vary yet: give a feed its flows, a heater or a flash drum its temperature, pressure or duty, or a column its numbers first." };
  const targets = targetChoices(fs);
  if (!targets.length) return { fs, id: null, note: "The flowsheet has no stream to aim at yet." };
  const id = nextSpecId(fs);
  const productStream = fs.streams.find(s => fs.blocks.find(b => b.id === s.to?.split(".")[0] && b.type === "product")) ?? fs.streams[0];
  const target = productStream ? { stream: productStream.id, quantity: "flow_kmol_h" } : { block: targets[0].id, quantity: "duty_kW" };
  const now = targetValue(result, target);
  target.value = Number.isFinite(now) ? +now.toPrecision(6) : 1;
  const out = clone(fs);
  out.designSpecs = [...(out.designSpecs ?? []), { id, vary: varyFor(fs, blocks[0].id), target }];
  return { fs: out, id };
}

/** Change design specification `k` (a patch of its own keys, or of vary / target, merged); a null drops a key. */
export function updateDesignSpec(fs, k, patch) {
  const out = clone(fs);
  const list = out.designSpecs ?? [];
  if (!list[k]) throw new Error(`No design specification ${k + 1}.`);
  const d = { ...list[k] };
  for (const [key, v] of Object.entries(patch)) {
    if ((key === "vary" || key === "target") && v && typeof v === "object") d[key] = { ...d[key], ...v };
    else d[key] = v;
  }
  for (const part of [d, d.vary, d.target, d.target?.ratio_of]) {
    if (!part) continue;
    for (const key of Object.keys(part)) if (part[key] === null || part[key] === undefined || part[key] === "") delete part[key];
  }
  list[k] = d;
  out.designSpecs = list;
  return out;
}

/** Vary another block or input: the component, index, bounds and guess follow the new input. */
export function setVaried(fs, k, blockId, key = null) {
  const out = clone(fs);
  out.designSpecs[k] = { ...out.designSpecs[k], vary: varyFor(fs, blockId, key) };
  return out;
}

/** Aim at another stream or block: a quantity that the new one has, the component kept where it is needed. */
export function setTargetOf(fs, k, kind, id) {
  const d = fs.designSpecs[k], t = d.target ?? {};
  const qs = targetQuantities(kind);
  const quantity = qs.includes(t.quantity) ? t.quantity : qs[0];
  const next = { ...(kind === "stream" ? { stream: id } : { block: id }), quantity, value: t.value ?? 1,
    ...(WITH_COMPONENT.has(quantity) ? { component: t.component ?? fs.components[0] } : {}), ...(t.ratio_of ? { ratio_of: t.ratio_of } : {}) };
  const out = clone(fs);
  out.designSpecs[k] = { ...d, target: next };
  return out;
}

/** Another quantity of the same stream or block (with a component where it needs one). */
export function setTargetQuantity(fs, k, quantity) {
  const t = fs.designSpecs[k].target;
  return updateDesignSpec(fs, k, { target: { quantity, component: WITH_COMPONENT.has(quantity) ? (t.component ?? fs.components[0]) : null } });
}

/** Remove design specification `k`; the list goes when it is empty (a project without one keeps its older format). */
export function removeDesignSpec(fs, k) {
  const out = clone(fs);
  out.designSpecs = (out.designSpecs ?? []).filter((_, i) => i !== k);
  if (!out.designSpecs.length) delete out.designSpecs;
  return out;
}

/** What is wrong with a specification before the engine sees it, in words: a block or stream that is gone, an input
 *  the block no longer gives, bounds missing or reversed. Empty when nothing is. */
export function specProblems(fs, d) {
  const out = [];
  const v = d.vary ?? {}, t = d.target ?? {};
  const b = fs.blocks.find(x => x.id === v.block);
  if (!b) out.push(`The block to vary (${v.block ?? "none"}) is not in the flowsheet any more: choose another.`);
  else if (!varyChoices(fs, b.id).some(c => c.key === v.key)) out.push(`${b.label ?? b.id} does not give ${keyWords(v.key).toLowerCase()} in its specification now, so it cannot be varied: choose another input, or give it in the block first.`);
  if (!(Number.isFinite(v.min) && Number.isFinite(v.max))) out.push("Give both bounds (lowest and highest).");
  else if (!(v.min < v.max)) out.push("The lowest value must be below the highest.");
  if (t.stream != null && !fs.streams.some(s => s.id === t.stream)) out.push(`The stream ${t.stream} is not in the flowsheet any more: choose another target.`);
  if (t.block != null && !fs.blocks.some(x => x.id === t.block)) out.push(`The block ${t.block} is not in the flowsheet any more: choose another target.`);
  if (!Number.isFinite(t.value)) out.push("Give the value to reach.");
  return out;
}

/** The solved answer of one specification (result.designSpecs, by id). */
export const specResult = (result, id) => (result?.designSpecs ?? []).find(d => d.id === id) ?? null;

/** Plain words for the reasons the engine gives when a design specification is refused (NO_CONVERGENCE details.reason). */
const REASONS = {
  unreachable: "Out of reach between the bounds: the target never crosses the value asked.",
  limit: "Not met within the solver's limit of solves.",
  undefined: "The target has no value at some of the values tried (a fraction or a vapour fraction of a stream with no flow).",
  discontinuous: "The target jumps: between two close values of the input it skips over the value asked.",
  no_effect: "An input does not move any target.",
  singular: "Two inputs act on the targets alike, so they cannot be told apart.",
  stalled: "The solver stopped making progress.",
};
const WHAT_TO_DO = {
  unreachable: "Widen the bounds if the block allows it, vary another input, or ask for a value the flowsheet can reach.",
  limit: "Start from the best point (Use as start), narrow the bounds, or loosen the tolerance.",
  undefined: "Narrow the bounds to where the stream has a flow.",
  discontinuous: "A phase appears or disappears there: ask for a value on one side of the jump, or vary another input.",
  no_effect: "Vary an input that acts on that target.",
  singular: "Vary inputs that act differently, or drop one specification.",
  stalled: "Start from another point, or narrow the bounds.",
};

/**
 * A failed solve in plain words, when it is a design specification's refusal or the time limit: { kind, title, lines,
 * best: { [id]: x } | null, nearest }. Null for other errors (the canvas shows those as the engine words them).
 * @param {{code?:string, message?:string, details?:object}} err
 */
export function explainFailure(err, fs = null) {
  if (!err?.details) return null;
  if (err.code === "CANCELLED") {
    return { kind: "stopped", title: "Not finished: you stopped the calculation", best: null, nearest: null,
      lines: [`It ran for ${timeText(err.details.ran_s ?? 0)}${err.details.at_words ? ` and was at: ${err.details.at_words}` : ""}.`, "This says nothing about whether the flowsheet has a solution."] };
  }
  const d = err.details;
  const fmt = v => (Number.isFinite(v) ? String(+Number(v).toPrecision(6)) : "–");
  const varyOf = id => (fs?.designSpecs ?? []).find(x => x.id === id)?.vary;
  const where = (id, x) => { const v = varyOf(id); return v ? `${v.block} ${keyWords(v.key).toLowerCase()}${v.component ? ` (${v.component})` : ""}${v.index != null ? ` [${v.index + 1}]` : ""} = ${fmt(x)}` : `${id} at ${fmt(x)}`; };
  // (a column's own search reports its closest column in another form: said on its own line below)
  const search = d.best?.kind === "column_design_specifications" ? d.best : null, best = d.best?.at && !search ? d.best.at : null;
  const bestLines = best ? Object.keys(best).map(id => `${id}: best point so far ${where(id, best[id])}, where the target is ${fmt(d.best.reached?.[id])} (asked ${fmt(d.best.asked?.[id])}).`) : [];
  if (err.code === "OUT_OF_TIME") {
    const w = d.where ?? {};
    const lines = [];
    if (w.block) lines.push(`Stopped while calculating ${w.block}${w.loop ? ` in the recycle through ${w.loop.join(", ")}, pass ${w.iteration}${w.residual != null ? ` (the recycle still changing by ${Number(w.residual).toExponential(2)}, tolerance ${w.tolerance})` : ""}` : ""}.`);
    if (d.designSpecs?.length) lines.push(`Design specification${d.designSpecs.length > 1 ? "s" : ""} ${d.designSpecs.join(", ")}: solve ${d.solve ?? "?"}${d.at ? `, at ${Object.entries(d.at).map(([id, x]) => where(id, x)).join(", ")}` : ""}${d.bracket ? `; the answer is between ${fmt(d.bracket[0])} and ${fmt(d.bracket[1])}` : ""}.`);
    // (ended from outside, in the middle of a long step: the last place the screen knew)
    if (!w.block && d.at_words) lines.push(`Stopped at: ${d.at_words}.`);
    if (search) lines.push(`The column was looking for its specifications; the closest so far: ${search.specifications.map(q => `${q.label} ${fmt(q.reached)} (asked ${fmt(q.asked)})`).join(", ")}.`);
    lines.push(...bestLines);
    const limit = d.limit_s ?? d.timing?.timeLimit_s ?? fs?.solver?.timeLimit_s, used = d.timing?.total_s ?? d.ran_s;
    if (used != null) lines.push(`Time used: ${+Number(used).toPrecision(3)} s${limit != null ? ` of the ${limit} s allowed` : ""}.`);
    const slow = Object.entries(d.timing?.blocks ?? {}).sort((a, b) => b[1].s - a[1].s).slice(0, 3).filter(([, b]) => b.s >= 0.01);
    if (slow.length) lines.push(`Most of it went to ${slow.map(([id, b]) => `${id} (${+b.s.toPrecision(3)} s)`).join(", ")}.`);
    // limit_s: not typed, but the limit of a page that cannot calculate in the background (src/runtime/browser-worker.js, runOnPage)
    if (d.limit_s != null) lines.push("This page cannot calculate in the background, so it stops by itself.");
    lines.push(`Type a longer time in the field "Time limit" (Method page, Solve settings)${d.limit_s != null ? "" : ", or empty it for no limit"}${best ? ", or press Use as start to go on from the best point" : ""}.`);
    return { kind: "time", title: `Not finished: stopped at the time limit${limit != null ? ` of ${limit} s` : ""}`, lines, best, nearest: null };
  }
  if (d.reason && (d.designSpec || d.designSpecs || REASONS[d.reason])) {
    const id = d.designSpec ?? (Array.isArray(d.designSpecs) ? d.designSpecs.join(", ") : "");
    const lines = [REASONS[d.reason] ?? `Not met (${d.reason}).`];
    if (d.nearest && d.designSpec) lines.push(`Nearest it came: ${fmt(d.nearest.reached)}, at ${where(d.designSpec, d.nearest.x)}.`);
    if (d.at_bounds && d.designSpec) {
      const ab = d.at_bounds;
      lines.push(`The target is ${[ab.min ? `${fmt(ab.min.reached)} at the lowest (${fmt(ab.min.x)})` : null, ab.start ? `${fmt(ab.start.reached)} at the start (${fmt(ab.start.x)})` : null,
        ab.max ? `${fmt(ab.max.reached)} at the highest (${fmt(ab.max.x)})` : null].filter(Boolean).join(", ")}.`);
    }
    if (d.bracket && !d.at_bounds) lines.push(`The answer was bracketed between ${fmt(d.bracket[0])} and ${fmt(d.bracket[1])}.`);
    lines.push(...bestLines, WHAT_TO_DO[d.reason] ?? "");
    const nearest = d.nearest && d.designSpec ? { [d.designSpec]: d.nearest.x } : null;
    return { kind: "refusal", title: `Design specification ${id} not met`, lines: lines.filter(Boolean), best: best ?? (d.reason !== "unreachable" ? nearest : null), nearest };
  }
  return null;
}

/** Start each specification named in `at` ({ id: x }) from that value (inside its bounds): "Use as start". */
export function useAsStart(fs, at) {
  const out = clone(fs);
  for (const d of out.designSpecs ?? []) {
    if (!(d.id in at) || !Number.isFinite(at[d.id])) continue;
    const x = Math.min(d.vary.max, Math.max(d.vary.min, at[d.id]));
    d.vary = { ...d.vary, guess: +x.toPrecision(10) };
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// Run settings (proposal 0027) and a column's two-liquid options (proposal 0024)

/** Change the solver settings: { columnRestart, timeLimit_s }; null drops a key (its default then). Refuses a value
 *  the engine would refuse. */
export function setSolver(fs, patch) {
  if ("columnRestart" in patch && patch.columnRestart != null && !COLUMN_RESTARTS.includes(patch.columnRestart)) throw new Error(`Columns start from: ${COLUMN_RESTARTS.join(" or ")}.`);
  if ("timeLimit_s" in patch && patch.timeLimit_s != null && !(typeof patch.timeLimit_s === "number" && patch.timeLimit_s > 0 && Number.isFinite(patch.timeLimit_s))) throw new Error("The time limit is a positive number of seconds.");
  const solver = { ...(fs.solver ?? {}), ...patch };
  for (const k of Object.keys(solver)) if (solver[k] == null) delete solver[k];
  // "previous" is the default: not written, so a project keeps what it had
  if (solver.columnRestart === "previous") delete solver.columnRestart;
  const out = { ...fs, solver };
  if (!Object.keys(solver).length) delete out.solver;
  return out;
}

/** The flowsheet of a run with one column started from its own start (its "Restart from the beginning"): the same
 *  flowsheet with that column in solver.coldColumns for this run only; the other columns keep their last answers. */
export const coldRun = (fs, column) => ({ ...fs, solver: { ...(fs.solver ?? {}), coldColumns: [...new Set([...(fs.solver?.coldColumns ?? []), column])] } });

/** The patch of a column's spec for its liquids on the stages: one liquid drops the two-liquid stage model with "VLL". */
export const phasesPatch = (spec, phases) => (phases === "VLL" ? { phases: "VLL" } : { phases: null, two_liquid_stage: null });

/** The patch for where a feed's small second liquid goes: "stages" (the default) is not written, nor its limit. */
export const feedSecondLiquidPatch = mode => (mode === "stages" ? { feed_second_liquid: null, feed_second_liquid_limit: null } : { feed_second_liquid: mode });

/**
 * What a column's kept profile must still match to be its next start (decision 2026-12-02-02): the components and the
 * flowsheet's method, and the column's mode, configuration, stages, feed stages, condenser, reboiler, liquids and its
 * own method. A change of any of them drops the profile: the column starts from its own start. Its numbers (reflux,
 * flows, duties, specifications) may change: that is when a kept profile helps.
 */
export const columnProfileKey = (fs, b) => JSON.stringify([fs.components, fs.thermo ?? null, b.spec?.mode ?? null, b.spec?.configuration ?? null,
  b.spec?.stages ?? null, b.spec?.feed_stage ?? null, b.spec?.condenser ?? null, b.spec?.reboiler ?? null, b.spec?.phases ?? null, b.spec?.method ?? null]);

/** The columns' kept profiles that still fit, as a request's column_starts, or null; never the one restarted now. */
export function columnStartsFor(fs, kept, cold = null) {
  const out = {};
  for (const b of fs.blocks ?? []) {
    const k = kept?.[b.id];
    if (b.type === "column" && b.id !== cold && k && k.key === columnProfileKey(fs, b)) out[b.id] = k.start;
  }
  return Object.keys(out).length ? out : null;
}

/** The kept profiles after a solve: each column's new one (run.column_starts) with its key; the others as they were. */
export function keepColumnStarts(fs, kept, given) {
  const next = { ...(kept ?? {}) };
  for (const [id, start] of Object.entries(given ?? {})) {
    const b = (fs.blocks ?? []).find(x => x.id === id);
    if (b) next[id] = { key: columnProfileKey(fs, b), start };
  }
  return next;
}
