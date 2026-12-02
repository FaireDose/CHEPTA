/**
 * The Design specifications page of the Flowsheet workspace (release 0.6.4, decision 2026-12-02-02): one place to add,
 * edit and remove the flowsheet's design specifications (proposal 0022; docs/models/flowsheet.md, "Design
 * specifications"), as the "master" page of Aspen Plus's Design Spec or HYSYS's Adjust the maintainer asked for: the
 * input to vary with its bounds and start, the target with its value, and the tolerance; then each one's answer, and the
 * engine's refusals and the time limit in plain words, with "Use as start" where there is a best point.
 *
 * A view (layer 6): it edits the flowsheet document with design-specs-logic.js; the form helpers (numberField,
 * selectField, segRow) come from flowsheet-view.js as `kit`, so both share one look.
 */
import { h } from "./dom.js";
import { icon } from "./icons.js";
import { warning } from "./warning.js";
import { tLabel, tToDisplay, pToDisplay, dutyToDisplay, dutyFromDisplay, fmtShort } from "./properties-logic.js";
import { parseP, parseT } from "./app-logic.js";
import {
  varyChoices, varyBlocks, targetChoices, targetQuantities, QUANTITY_WORDS, WITH_COMPONENT, unitKind, keyWords,
  addDesignSpec, updateDesignSpec, setVaried, setTargetOf, setTargetQuantity, removeDesignSpec, specProblems, specResult, useAsStart,
} from "./design-specs-logic.js";

/** A number in the engine's unit as the person reads it, and back: temperatures, pressures and duties follow the
 *  workbench's units; the other numbers are shown in the engine's own unit (kmol/h, kg/h, a share). */
export function displayUnit(kind, u) {
  if (kind === "T") return { label: tLabel(u), to: v => +tToDisplay(v, u).toFixed(3), from: t => parseT(t, u) };
  if (kind === "P") return { label: u.P, to: v => +pToDisplay(v, u).toPrecision(6), from: t => parseP(t, u) };
  if (kind === "duty") return { label: u.duty ?? "kW", to: v => +dutyToDisplay(v, u).toPrecision(8), from: t => { const v = Number(String(t).replace(",", ".")); return Number.isFinite(v) ? dutyFromDisplay(v, u) : null; } };
  return { label: kind, to: v => v, from: t => { const v = Number(String(t).replace(",", ".")); return Number.isFinite(v) ? v : null; } };
}

/** "F2 molar flow (Ethanol)", "COL reflux ratio", "SP1 fraction to an outlet, outlet 2" */
export function varyText(d, nameOf = c => c) {
  const v = d.vary ?? {};
  return `${v.block} ${keyWords(v.key).toLowerCase()}${v.component ? ` (${nameOf(v.component)})` : ""}${v.index != null ? `, ${v.key === "side_draws" ? "draw" : v.key === "pumparounds" ? "pumparound" : v.key === "stage_duties_kW" ? "entry" : "outlet"} ${v.index + 1}` : ""}`;
}
/** "the mass fraction of Ethyl acetate in S4", "the duty of H1", with "over ..." for a ratio */
export function targetText(t, nameOf = c => c) {
  if (!t) return "";
  const one = q => `${(QUANTITY_WORDS[q.quantity]?.[0] ?? q.quantity).replace(" of a component", "").toLowerCase()}${q.component ? ` of ${nameOf(q.component)}` : ""} ${q.stream != null ? "in" : "of"} ${q.stream ?? q.block}`;
  return t.ratio_of ? `${one(t)} over ${one(t.ratio_of)}` : one(t);
}

/** One line of a solved specification's answer. */
export function answerLine(r, u, nameOf = c => c) {
  if (!r) return null;
  const vt = displayUnit(unitKind(r.varied.key), u), tt = displayUnit(r.target.ratio_of ? "" : unitKind(r.target.quantity), u);
  const val = (x, du) => `${fmtShort(du.to(x), 6)}${du.label && !/ to |\//.test(du.label) ? ` ${du.label}` : ""}`;
  return `${r.met === false ? "Not met" : "Met"}: ${val(r.target.reached, tt)} (asked ${val(r.target.asked, tt)}), with ${varyText({ vary: r.varied }, nameOf)} = ${val(r.varied.value, vt)}; ${r.solves} solve${r.solves === 1 ? "" : "s"}.`;
}

/**
 * The page's sections. env: { fs, put, f, set, uid, inputsSection, u, result, failure, kit: { numberField, selectField,
 * segRow }, nameOf }. `failure` is explainFailure(...) of the last solve, or null.
 */
export function designSpecSections({ fs, put, f, set, uid, inputsSection, u, result, failure, kit, nameOf }) {
  const { numberField, selectField, segRow } = kit;
  const list = fs.designSpecs ?? [];
  const comps = fs.components.map(c => [c, nameOf(c)]);
  const secs = [inputsSection("4. Design specifications",
    h("p", { class: "fa-in-hint" }, "Hold a result at a value you choose by varying one input of a block between bounds, as Aspen Plus's Design Spec or HYSYS's Adjust: the make-up that keeps a recycle's flow, the feed that holds a product's purity, the duty that brings a stream to its bubble point. The recycles are converged at every step."),
    failure ? failureBox(failure, { fs, put, f, set }) : null,
    list.length ? null : h("div", { class: "fa-empty", "data-fk": "fs-ds-empty" }, "No design specification yet."),
    (() => {
      const can = varyBlocks(fs).length > 0;
      const b = h("button", { type: "button", class: "fa-mini", "data-fk": "fs-ds-add", title: can ? "Add a design specification" : "Give a block an input first (a feed's flows, a heater's temperature or duty, a column's numbers)",
        on: { click: () => { const r = addDesignSpec(fs, result); if (r.note) { f.note = r.note; set({}); } else { f.dsOpen = r.id; put(r.fs); } } } }, icon("plus", 14), "Design specification");
      b.disabled = !can;
      return h("div", { class: "fa-in-actions" }, b);
    })())];

  list.forEach((d, k) => {
    const id = `ds${k}`, v = d.vary ?? {}, t = d.target ?? {};
    const upd = patch => put(updateDesignSpec(fs, k, patch));
    const choices = varyChoices(fs, v.block), c = choices.find(x => x.key === v.key);
    const vu = displayUnit(unitKind(v.key), u);
    const bound = (label, key, ph) => numberField(label, v[key] == null ? "" : String(vu.to(v[key])), t2 => {
      if (t2 === "") { if (key === "guess") return upd({ vary: { guess: null } }); return false; }
      const x = vu.from(t2); if (x == null) return false; upd({ vary: { [key]: x } });
    }, { id: `${id}-${key}`, uid, unit: vu.label, placeholder: ph });
    const tKind = t.ratio_of ? "" : unitKind(t.quantity), tu = displayUnit(tKind, u);
    const targets = targetChoices(fs);
    const tKey = t.stream != null ? `stream:${t.stream}` : `block:${t.block}`;
    const r = specResult(result, d.id);
    const problems = specProblems(fs, d);
    const ratio = !!t.ratio_of;
    const ro = t.ratio_of ?? {};
    secs.push(inputsSection(`${d.id}${d.label ? `: ${d.label}` : ""}`,
      ...problems.map(p => warning(p, { attrs: { role: "alert", "data-fk": `fs-ds-problem-${k}` } })),
      r ? h("p", { class: `fa-dof ${r.met === false ? "is-bad" : "is-ok"}`, role: "status", "data-fk": `fs-ds-answer-${k}` }, answerLine(r, u, nameOf)) : null,
      h("label", { class: "fa-field", for: `fa-fs-${id}-label-${uid}` }, h("span", {}, "Name", h("small", {}, "optional")),
        h("input", { type: "text", id: `fa-fs-${id}-label-${uid}`, value: d.label ?? "", "data-fk": `fs-ds-label-${k}`, style: "width:10em",
          on: { change: ev => upd({ label: ev.target.value.trim() || null }) } })),
      h("h4", { class: "fa-in-sub" }, "Vary"),
      selectField("Block", varyBlocks(fs).map(b => [b.id, b.label ? `${b.label} (${b.id})` : b.id]).concat(fs.blocks.some(b => b.id === v.block) && !varyBlocks(fs).some(b => b.id === v.block) ? [[v.block, v.block]] : []),
        v.block, x => put(setVaried(fs, k, x)), `fs-ds-block-${k}`, uid),
      choices.length ? selectField("Input", choices.map(x => [x.key, x.label]).concat(c ? [] : [[v.key, keyWords(v.key)]]), v.key, x => put(setVaried(fs, k, v.block, x)), `fs-ds-key-${k}`, uid) : null,
      c?.component ? selectField("Component", [["", "Total flow (composition kept)"], ...comps], v.component ?? "", x => upd({ vary: { component: x || null } }), `fs-ds-vcomp-${k}`, uid) : null,
      c?.entries ? selectField(v.key === "fractions" || v.key.startsWith("flow") ? "Outlet" : "Entry", c.entries.map(e => [String(e.index), e.label]), String(v.index ?? c.entries[0].index),
        x => upd({ vary: { index: Number(x) } }), `fs-ds-index-${k}`, uid) : null,
      bound("Lowest", "min"), bound("Highest", "max"), bound("Start", "guess", "as given"),
      h("h4", { class: "fa-in-sub" }, "Until"),
      selectField("Of", targets.map(x => [`${x.kind}:${x.id}`, x.kind === "stream" ? `Stream ${x.id}` : `Block ${x.id} (duty)`]), tKey,
        x => { const [kind, tid] = x.split(":"); put(setTargetOf(fs, k, kind, tid)); }, `fs-ds-of-${k}`, uid),
      selectField("Quantity", targetQuantities(t.block != null ? "block" : "stream").map(q => [q, QUANTITY_WORDS[q][0]]), t.quantity, x => put(setTargetQuantity(fs, k, x)), `fs-ds-q-${k}`, uid),
      WITH_COMPONENT.has(t.quantity) ? selectField("Component", comps, t.component ?? fs.components[0], x => upd({ target: { component: x } }), `fs-ds-tcomp-${k}`, uid) : null,
      segRow(`${d.id} value`, [["value", "A value"], ["ratio", "A ratio to another quantity"]], ratio ? "ratio" : "value",
        x => upd({ target: x === "ratio" ? { ratio_of: t.stream != null ? { stream: t.stream, quantity: "flow_kmol_h" } : { block: t.block, quantity: "duty_kW" } } : { ratio_of: null } }), `fs-ds-ratio-${k}`),
      ...(ratio ? [
        selectField("Over the quantity of", targets.map(x => [`${x.kind}:${x.id}`, x.kind === "stream" ? `Stream ${x.id}` : `Block ${x.id} (duty)`]), ro.stream != null ? `stream:${ro.stream}` : `block:${ro.block}`,
          x => { const [kind, tid] = x.split(":"); const qs = targetQuantities(kind); upd({ target: { ratio_of: { ...(kind === "stream" ? { stream: tid } : { block: tid }), quantity: qs.includes(ro.quantity) ? ro.quantity : qs[0], ...(ro.component && WITH_COMPONENT.has(ro.quantity) ? { component: ro.component } : {}) } } }); }, `fs-ds-rof-${k}`, uid),
        selectField("Its quantity", targetQuantities(ro.block != null ? "block" : "stream").map(q => [q, QUANTITY_WORDS[q][0]]), ro.quantity,
          x => upd({ target: { ratio_of: { ...ro, quantity: x, ...(WITH_COMPONENT.has(x) ? { component: ro.component ?? fs.components[0] } : { component: undefined }) } } }), `fs-ds-rq-${k}`, uid),
        WITH_COMPONENT.has(ro.quantity) ? selectField("Its component", comps, ro.component ?? fs.components[0], x => upd({ target: { ratio_of: { ...ro, component: x } } }), `fs-ds-rcomp-${k}`, uid) : null,
      ] : []),
      numberField(ratio ? "Ratio to reach" : "Value to reach", t.value == null ? "" : String(tu.to(t.value)), t2 => { const x = tu.from(t2); if (x == null) return false; upd({ target: { value: x } }); },
        { id: `${id}-value`, uid, unit: tu.label || "ratio" }),
      numberField("Tolerance", d.tolerance == null ? "" : String(d.tolerance), t2 => {
        if (t2 === "") return upd({ tolerance: null });
        const x = Number(t2.replace(",", ".")); if (!(x > 0 && x < 0.1)) return false; upd({ tolerance: x });
      }, { id: `${id}-tol`, uid, unit: ["mole_fraction", "mass_fraction", "VF"].includes(t.quantity) && !ratio ? "absolute" : "relative", placeholder: "1e-6" }),
      h("p", { class: "fa-in-hint" }, `${varyText(d, nameOf)} is varied between the lowest and the highest value until ${targetText(t, nameOf)} reaches the value asked. Empty start: the block's own value. Empty tolerance: 1e-6, or 100 times the recycle tolerance where that is looser.`),
      h("div", { class: "fa-in-actions" }, h("button", { type: "button", class: "fa-mini", "data-fk": `fs-ds-rm-${k}`, "aria-label": `Remove design specification ${d.id}`,
        on: { click: () => put(removeDesignSpec(fs, k)) } }, icon("trash", 14), "Remove"))));
  });
  return secs;
}

/** The engine's refusal of a design specification, or the time limit, in plain words, with "Use as start" where the
 *  solve has a best point, and the engine's own message folded under it. */
export function failureBox(x, { fs, put, f, set, message = null, open = null }) {
  const buttons = [];
  if (x.best && (fs.designSpecs ?? []).some(d => d.id in x.best)) {
    buttons.push(h("button", { type: "button", class: "fa-mini", "data-fk": "fs-ds-use-best", title: "Give each design specification's best value so far as its start, and solve again",
      on: { click: () => put(useAsStart(fs, x.best)) } }, "Use as start"));
  }
  if (open) buttons.push(h("button", { type: "button", class: "fa-mini", "data-fk": "fs-ds-open", on: { click: open } }, "Design specifications"));
  return warning(x.lines.join(" "), { title: x.title, attrs: { role: "alert", "data-fk": `fs-failure-${x.kind}` }, open: true,
    details: [buttons.length ? h("div", { class: "fa-in-actions" }, ...buttons) : null, message ? h("p", { class: "fa-in-hint" }, message) : null] });
}
