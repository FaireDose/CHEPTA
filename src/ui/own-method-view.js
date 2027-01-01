/**
 * A unit's own property method on the screen (layer 6; the maintainer, 2026-12-29; src/units/own-method.js): the folded line in every unit's form,
 * the mark in the drawing, the rows of the Results panel, and the method a stream is written in.
 * No thermodynamics here: the numbers are those the solve reported at the border (state.boundary).
 */
import { h, s as svgEl } from "./dom.js";
import { isIonMethod } from "../thermo/method-scope.js";
import { ACTIVITY_CHOICES, EOS_CHOICES, ION_CHOICES, MHV1_CHOICES, VAPOUR_CHOICES, columnMethod, equationValue } from "./model-picker.js";
import { methodParts } from "../units/own-method.js";
import { ION_MODEL_HELP } from "./solution-logic.js";
import { unitType } from "../units/units.js";

const NAMES = new Map([...ACTIVITY_CHOICES, ...EOS_CHOICES, ...MHV1_CHOICES, ...ION_CHOICES].map(([v, t]) => [v.toLowerCase(), t]));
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
    list(label, m ? equationValue(m.model, m.mixing) : "", [["", `As the flowsheet (${flowsheet})`], ...ACTIVITY_CHOICES, ...EOS_CHOICES, ...MHV1_CHOICES, ...ION_CHOICES], v => put(columnMethod(v, m)), `fs-method${tag}-${b.id}`),
    m && ION_MODEL_HELP[String(m.model).toUpperCase()] ? h("p", { class: "fa-in-hint" }, ION_MODEL_HELP[String(m.model).toUpperCase()]) : null,
    m && !isEos(m.model) && !isIonMethod(m.model) ? list(label === "Method" ? "Vapour" : `${label}, vapour`, m.vapour ?? "ideal", VAPOUR_CHOICES, v => put({ ...m, vapour: v }), `fs-vapour${tag}-${b.id}`) : null];
  const side = k => (method && ("hot" in method || "cold" in method) ? method[k] ?? null : method);
  const setSide = (k, m) => { const next = { hot: side("hot"), cold: side("cold"), [k]: m }; for (const s of ["hot", "cold"]) if (!next[s]) delete next[s]; setS({ method: Object.keys(next).length ? next : null }); };
  const d = h("details", { class: "fa-cost-fold", open: open.has(key) },
    h("summary", { "data-fk": `fs-fold-${key}` }, now ? `Property method: ${now}` : `Property method: as the flowsheet (${flowsheet})`),
    h("div", { class: "fa-cost-foldbody" },
      ...(u.methodSides ? ["hot", "cold"].flatMap(k => picker(k === "hot" ? "Hot side" : "Cold side", side(k), m => setSide(k, m), `-${k}`)) : picker("Method", method, m => setS({ method: m }), "")),
      h("p", { class: "fa-in-hint" }, b.type === "feed" ? "The temperature and pressure above are meant in this method." : "Temperatures in this form, and of the streams that leave, are in this method. A stream that comes in another method keeps its enthalpy, so its temperature can change (Results).")));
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
/** The Results rows of a unit: its own method, and each inlet that came in another method, with its temperature before and in this unit. */
export function ownMethodRows(b, r, { temp, streamName }) {
  if (!r || (unitType(b.type).ownMethod !== "border" && b.type !== "extraction" && r.method)) return [];   // (a column's own rows say it)
  return [...(r.method ? [["Property method of this unit", `${ownWords(b) ?? r.method.model}${r.method.same_as_flowsheet ? " (the same as the flowsheet's)" : ""}`]] : []),
    ...(r.state?.boundary ?? []).filter(q => q.into === "unit").map(q => [`${streamName(q.stream)}, coming in`, `${temp(q.T_after_K)} in this unit, ${temp(q.T_before_K)} before (${change(q.T_after_K - q.T_before_K)}; ${methodWords(q.from)} before)`])];
}

/** The method a stream is written in, in words, or null where it is the flowsheet's. */
export const streamMethod = s => (s?.method ? methodWords(s.method) : null);
