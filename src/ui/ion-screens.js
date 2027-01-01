/**
 * What the flowsheet's screens need for salts, acids and caustic beside the numbers of the solve (proposal 0035, step E10; layer 6): the ions of each stream, a
 * feed typed as % by mass, a pH target in two fields, which stream enters a column where, and messages without the keys of the file. No thermodynamics here: the
 * ions come from the engine (streamIons), in the method the stream is written in.
 */
import { h } from "./dom.js";
import { icon } from "./icons.js";
import { flowsheetSystem } from "../flowsheet/document.js";
import { streamIons } from "../equilibrium/solution-flash.js";
import { knowsIons } from "../thermo/method-scope.js";
import { isElectrolyte } from "../thermo/components.js";
import { isSolvent } from "../thermo/electrolyte/alcohols.js";
import { ionText } from "./column-ions.js";
import { addDesignSpec, updateDesignSpec, varyFor } from "./design-specs-logic.js";

/** The ion model that fits a list of components: electrolyte NRTL where methanol or ethanol is beside the water, else Pitzer. */
export const ionModelFor = ids => (ids.some(id => isSolvent("ENRTL", id)) ? "ENRTL" : "PITZER");

// ---- the ions of the streams, kept per result
const kept = new WeakMap();
/**
 * The ions of every stream of a solved flowsheet: { [stream]: { pH, ionic_strength_mol_kg, species, saturation } | { error } }; a stream without such a liquid is left out.
 */
export function ionsOfStreams(fs, res, userData = null) {
  if (kept.has(res)) return kept.get(res);
  const systems = new Map(), out = {};
  const systemOf = m => { const k = JSON.stringify(m); if (!systems.has(k)) systems.set(k, flowsheetSystem({ components: fs.components, thermo: m, blocks: [], streams: [] }, userData)); return systems.get(k); };
  for (const [id, s] of Object.entries(res.streams ?? {})) {
    const method = s.method ?? fs.thermo;
    if (!knowsIons(method.model) || !s.phases?.some(p => p.type === "liquid" && p.aqueous && !p.aqueous.heat_only)) continue;
    try { out[id] = streamIons(systemOf(method), s); } catch (e) { out[id] = { error: e.message }; }
  }
  kept.set(res, out);
  return out;
}
const SHOWN = 1e-9;   // mol/kg: an ion below this in every stream gets no row
/** Rows for the stream table, the CSV and Excel: [label, unit, a number per stream or null]. */
export function ionRows(ids, ions) {
  const list = ids.map(id => (ions[id]?.species ? ions[id] : null)), all = new Map();
  for (const q of list) for (const s of q?.species ?? []) all.set(s.id, Math.max(all.get(s.id) ?? 0, s.molality));
  if (!list.some(Boolean)) return [];
  const at = (q, id) => { const v = q?.species.find(s => s.id === id)?.molality; return q ? v ?? 0 : null; }, nearest = q => (q?.saturation?.length ? q.saturation[0] : null);
  return [["Ionic strength", "mol/kg water", list.map(q => q?.ionic_strength_mol_kg ?? null)],
    ...[...all].filter(([, m]) => m >= SHOWN).sort((a, b) => b[1] - a[1]).map(([id]) => [`In the water: ${ionText(id)}`, "mol/kg water", list.map(q => at(q, id))]),
    ...(list.some(nearest) ? [["Nearest crystal", "", list.map(q => nearest(q)?.crystal ?? "–"), "text"], ["Its saturation", "1 = saturated", list.map(q => nearest(q)?.ratio ?? null)]] : [])];
}
const shown = v => (v === 0 ? "0" : Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5 ? v.toExponential(2) : String(+v.toPrecision(4)));
/** The folded table of one stream's ions, for the Results panel. */
export function ionFold({ id, ions, open }) {
  const q = ions[id];
  if (!q) return null;
  const key = `ions-${id}`, body = q.error ? h("p", { class: "fa-in-hint" }, q.error)
    : h("table", { class: "fa-kv" }, h("tbody", {}, h("tr", {}, h("th", { scope: "row" }, "Ionic strength"), h("td", { class: "fug-num" }, `${shown(q.ionic_strength_mol_kg)} mol/kg`)),
      ...q.species.filter(s => s.molality >= SHOWN).sort((a, b) => b.molality - a.molality).map(s => h("tr", {}, h("th", { scope: "row", title: s.name }, ionText(s.id)), h("td", { class: "fug-num" }, `${shown(s.molality)} mol/kg`))),
      ...(q.saturation ?? []).slice(0, 3).map(c => h("tr", {}, h("th", { scope: "row", title: c.name }, `Crystal ${c.crystal}`), h("td", { class: "fug-num" }, `${shown(c.ratio)} of saturation`)))));
  const d = h("details", { class: "fa-cost-fold", open: open.has(key) }, h("summary", { "data-fk": `fs-fold-${key}` }, "Ions in the water"), h("div", { class: "fa-cost-foldbody" }, body));
  d.addEventListener("toggle", () => { open[d.open ? "add" : "delete"](key); });
  return d;
}

// ---- a feed typed as a total and % by mass
/** Can this flowsheet's feeds be typed so? Water takes the rest; offered where there is a salt, acid or base. */
export const percentFeeds = ids => ids.includes("water") && ids.some(isElectrolyte);
/** The total (kg/h) and the percentages without water of a feed given in kg/h. */
export function percentOf(flows) {
  const total = Object.values(flows ?? {}).reduce((a, v) => a + Number(v), 0);
  return { total: total || null, percent: total > 0 ? Object.fromEntries(Object.entries(flows).filter(([c, v]) => c !== "water" && v > 0).map(([c, v]) => [c, +(100 * v / total).toPrecision(10)])) : {} };
}
/** The flows (kg/h) of a total with percentages, water the rest; null while there is no total. Throws where nothing is left for the water. */
export function flowsFromPercent({ total, percent }) {
  const sum = Object.values(percent).reduce((a, v) => a + v, 0);
  if (sum > 100 + 1e-9) throw new Error(`The percentages add up to ${+sum.toPrecision(5)} %. Give at most 100; the rest is water.`);
  if (!(total > 0)) return null;
  return Object.fromEntries([["water", +(total * (100 - sum) / 100).toPrecision(12)], ...Object.entries(percent).map(([c, v]) => [c, +(total * v / 100).toPrecision(12)])].filter(([, v]) => v > 0));
}

// ---- a pH target of a stream
/** The design specification that holds a stream's pH: { k, spec }, or null. */
export const phTargetOf = (fs, stream) => { const k = (fs.designSpecs ?? []).findIndex(d => d.target?.quantity === "pH" && d.target.stream === stream && !d.target.ratio_of); return k < 0 ? null : { k, spec: fs.designSpecs[k] }; };
const totalOf = b => Object.values(b.spec?.flow_kg_h ?? b.spec?.flow_kmol_h ?? {}).reduce((a, v) => a + Number(v), 0);
/** The feeds whose flow can set a pH, the one that is richest in salt, acid or base first. */
export function phFeeds(fs) {
  const share = b => { const f = b.spec?.flow_kg_h ?? b.spec?.flow_kmol_h ?? {}; return Object.entries(f).filter(([c]) => isElectrolyte(c)).reduce((a, [, v]) => a + Number(v), 0) / totalOf(b); };
  return fs.blocks.filter(b => b.type === "feed" && totalOf(b) > 0).map(b => ({ b, s: share(b) })).sort((x, y) => y.s - x.s).map(q => q.b.id);
}
/** The flowsheet with "this stream has this pH, by the flow of that feed", or with its new value. */
export function setPhTarget(fs, stream, { pH, feed }) {
  if (!(pH >= -2 && pH <= 16)) throw new Error("Give a pH between −2 and 16.");
  const now = phTargetOf(fs, stream);
  if (now) return updateDesignSpec(fs, now.k, { target: { value: pH } });
  const b = fs.blocks.find(x => x.id === feed), key = b?.spec?.flow_kg_h ? "flow_kg_h" : "flow_kmol_h", r = addDesignSpec(fs);
  if (r.note || !b) throw new Error(r.note || "Choose the feed whose flow may change.");
  // a tenth to ten times the flow now: a feed that goes to nothing can leave a column without its liquid
  const v = totalOf(b), out = JSON.parse(JSON.stringify(r.fs)), d = out.designSpecs.at(-1);
  out.designSpecs[out.designSpecs.length - 1] = { id: d.id, vary: { ...varyFor(out, feed, key), min: +(v / 10).toPrecision(4), max: +(v * 10).toPrecision(4) }, target: { stream, quantity: "pH", value: pH } };
  return out;
}

// ---- where the streams enter a column
/** [{ stream, stage }] of a column with several inlets, as the engine reads the list of feed stages; null where it cannot be said yet. */
export function inletStages(ids, spec, { ends = false } = {}) {
  const N = Number(spec.stages), given = spec.feed_stage;
  if (ids.length < 2) return null;
  const list = Array.isArray(given) ? given : given != null ? ids.map(() => given) : ends && ids.length === 2 && N > 1 ? [1, N] : null;
  return list?.length === ids.length ? ids.map((stream, k) => ({ stream, stage: list[k] })) : null;
}

// ---- messages without the keys of the file
const WORDS = { T_K: "temperature", P_kPa: "pressure", VF: "vapour fraction", duty_kW: "duty", V_m3: "volume", W_kg: "mass", dP_kPa: "pressure drop", A_m2: "area", dTmin_K: "approach", D_m: "diameter", L_m: "length", U_W_m2K: "heat transfer coefficient",
  evaporated_kg_h: "evaporated", liquidFraction: "share of the volume", steam_kg_h: "steam flow", steam_P_kPa: "steam pressure", feed_stage: "feed stage", reflux_ratio: "reflux ratio", distillate_kmol_h: "distillate flow", permeate_P_kPa: "permeate pressure" };
const ANY = before => new RegExp(`${before.source}\\b(${Object.keys(WORDS).join("|")})\\b`, "g");
/** An engine message as the screen shows it: "the volume V_m3 (or the catalyst mass W_kg)" → "the volume (or the catalyst mass)", "two of T_K, P_kPa" → "two of temperature, pressure". */
export const withoutKeys = text => String(text ?? "").replace(/\s*\(mode "rigorous"\)/g, "")
  .replace(ANY(/([A-Za-z]+),? /), (all, word, key) => (WORDS[key].split(" ").includes(word.toLowerCase()) || (key === "dP_kPa" && word === "rise") ? word : all)).replace(ANY(/()/), (all, none, key) => WORDS[key]);

/** The button that gives a flowsheet with salts the method it needs. */
export const useIonsButton = (state, set) => { const model = ionModelFor(state.flowsheet.components);
  return h("button", { type: "button", class: "fa-mini", "data-fk": "fs-use-ions", on: { click: () => set({ flowsheet: { ...state.flowsheet, thermo: { ...state.flowsheet.thermo, model, vapour: "ideal", mixing: undefined, solids: undefined } } }) } }, icon("flask", 15),
    `Use Salts in water (${model === "ENRTL" ? "electrolyte NRTL" : "Pitzer"})`); };
