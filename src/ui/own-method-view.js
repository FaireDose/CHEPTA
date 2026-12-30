/**
 * A unit's own property method on the screen (layer 6; the maintainer, 2026-12-29; src/units/own-method.js): the folded line in every unit's form,
 * the mark in the drawing, the rows of the Results panel, and the temperatures that a unit with its own method has for its streams.
 * No thermodynamics here: the numbers are those the solve reported at the border (state.boundary).
 */
import { h, s as svgEl } from "./dom.js";
import { ACTIVITY_CHOICES, EOS_CHOICES, MHV1_CHOICES, VAPOUR_CHOICES, columnMethod, equationValue } from "./model-picker.js";
import { methodParts } from "../units/own-method.js";
import { unitType } from "../units/units.js";

const NAMES = new Map([...ACTIVITY_CHOICES, ...EOS_CHOICES, ...MHV1_CHOICES].map(([v, t]) => [v.toLowerCase(), t]));
const isEos = m => EOS_CHOICES.some(([v]) => v === String(m).toUpperCase());
/** A method in the words of the list: "Peng–Robinson", "NRTL with an SRK vapour". */
export function methodWords(m) {
  const name = NAMES.get(equationValue(m.model, m.mixing).toLowerCase()) ?? m.model;
  return `${name}${!isEos(m.model) && m.vapour && m.vapour !== "ideal" ? ` with ${m.vapour === "SRK" ? "an SRK" : "a Peng–Robinson"} vapour` : ""}`;
}
/** A block's own method in words, each side of an exchanger named, or null where it takes the flowsheet's. */
export function ownWords(b) {
  const parts = methodParts(b?.spec?.method).filter(p => p.method.model);
  return parts.length ? parts.map(p => `${p.side ? `${p.side} side ` : ""}${methodWords(p.method)}`).join(", ") : null;
}

/** The folded line "Property method: ..." of a unit's form; `open`: a Set of the folds that are open; null for a unit that takes no method here. */
export function ownMethodSection({ b, fs, setS, open, uid }) {
  const u = unitType(b.type);
  if (u.ownMethod !== "border") return null;
  const flowsheet = methodWords(fs.thermo), now = ownWords(b), key = `method-${b.id}`, method = b.spec?.method ?? null;
  const list = (label, value, choices, onPick, fk) => { const id = `fa-fs-${fk}-${uid}`;
    return h("label", { class: "fa-field fa-field-stack", for: id }, h("span", {}, label), h("select", { id, "data-fk": fk, on: { change: ev => onPick(ev.target.value) } }, ...choices.map(([v, t]) => h("option", { value: v, selected: v === value }, t)))); };
  const picker = (label, m, put, tag) => [
    list(label, m ? equationValue(m.model, m.mixing) : "", [["", `As the flowsheet (${flowsheet})`], ...ACTIVITY_CHOICES, ...EOS_CHOICES, ...MHV1_CHOICES], v => put(columnMethod(v, m)), `fs-method${tag}-${b.id}`),
    m && !isEos(m.model) ? list(label === "Method" ? "Vapour" : `${label}, vapour`, m.vapour ?? "ideal", VAPOUR_CHOICES, v => put({ ...m, vapour: v }), `fs-vapour${tag}-${b.id}`) : null];
  const side = k => (method && ("hot" in method || "cold" in method) ? method[k] ?? null : method);
  const setSide = (k, m) => { const next = { hot: side("hot"), cold: side("cold"), [k]: m }; for (const s of ["hot", "cold"]) if (!next[s]) delete next[s]; setS({ method: Object.keys(next).length ? next : null }); };
  const d = h("details", { class: "fa-cost-fold", open: open.has(key) },
    h("summary", { "data-fk": `fs-fold-${key}` }, now ? `Property method: ${now}` : `Property method: as the flowsheet (${flowsheet})`),
    h("div", { class: "fa-cost-foldbody" },
      ...(u.methodSides ? ["hot", "cold"].flatMap(k => picker(k === "hot" ? "Hot side" : "Cold side", side(k), m => setSide(k, m), `-${k}`)) : picker("Method", method, m => setS({ method: m }), "")),
      h("p", { class: "fa-in-hint" }, b.type === "feed" ? "The temperature and pressure above are meant in this method. The stream table shows the feed in the flowsheet's method, with the same enthalpy." : "Temperatures in this form are meant in the unit's method. Streams cross its border with their enthalpy kept, so the stream table can show another temperature.")));
  d.addEventListener("toggle", () => { open[d.open ? "add" : "delete"](key); });
  return h("section", { class: "fa-in-sec" }, d);
}

/** The mark of a unit with its own method, at its upper left corner: an M in a small box, with the method in its tooltip. */
export function ownMethodMark(b, w, hh) {
  const words = ownWords(b);
  if (!words) return null;
  const g = svgEl("g", { class: "fs-own-method", transform: `translate(${-w / 2} ${-hh / 2})`, "data-method": b.id }), tip = svgEl("title", {}), t = svgEl("text", { y: 4, "text-anchor": "middle" });
  tip.textContent = `Property method of its own: ${words}`; t.textContent = "M";
  g.append(tip, svgEl("rect", { x: -7, y: -7, width: 14, height: 14, rx: 3 }), t);
  return g;
}

const change = dT => `${dT >= 0 ? "+" : "−"}${Math.abs(dT).toFixed(2)} K`;
/** The Results rows of a unit with its own method: the method, and each stream's temperature in the unit beside the one of the stream table. */
export function ownMethodRows(b, r, { temp, streamName }) {
  if (!r?.method || unitType(b.type).ownMethod !== "border") return [];
  const at = r.state?.boundary ?? [];
  return [["Property method of this unit", `${ownWords(b) ?? r.method.model}${r.method.same_as_flowsheet ? " (the same as the flowsheet's)" : ""}`],
    ...at.map(q => { const inside = q.into === "unit" ? q.T_after_K : q.T_before_K, table = q.into === "unit" ? q.T_before_K : q.T_after_K;
      return [`${streamName(q.stream)}, ${q.into === "unit" ? "coming in" : "going out"}`, `${temp(inside)} in this unit, ${temp(table)} in the stream table (${change(table - inside)})`]; })];
}

/** The temperature (K) that a stream has in the unit it leaves, where that unit has its own method and it differs; else null. */
export function leavesAt(fs, res, sid) {
  const from = fs.streams.find(s => s.id === sid)?.from.split(".")[0], b = fs.blocks.find(x => x.id === from), r = res?.blocks?.[from];
  if (!b || unitType(b.type).ownMethod !== "border") return null;
  const q = r?.state?.boundary?.find(x => x.into === "flowsheet" && x.stream === sid);
  return q && Math.abs(q.dT_K) >= 0.005 ? { T_K: q.T_before_K, block: b } : null;
}
