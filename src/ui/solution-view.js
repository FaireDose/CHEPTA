/**
 * The workspace "pH and ions": type what is in the water and its temperature, read the pH, the ions and how near the crystals are. Inputs panel and canvas
 * (UI_GUIDE.md, section 4). The numbers come from solution-logic.js; nothing is calculated here.
 */
import { h } from "./dom.js";
import { icon } from "./icons.js";
import { warning } from "./warning.js";
import { componentPicker } from "./component-picker.js";
import { fmtShort, tLabel, tToDisplay } from "./properties-logic.js";
import { fmtTemp, parseT, userOverlay } from "./app-logic.js";
import { SOLUTION_BASES, SOLUTION_DEFAULTS, ION_MODEL_HELP, calculateSolution, solutionChoices, solutionName, solutionTables, typedSalts } from "./solution-logic.js";

const EXAMPLE = [{ id: "sodium-hydroxide", amount: 1 }, { id: "carbon-dioxide", amount: 0.5 }];
const settings = state => state.solution ?? SOLUTION_DEFAULTS;

/** The sections of the Inputs panel. env: { state, set, uid, inputsSection, field, seg } of app.js. */
export function solutionInputs({ state, set, uid, inputsSection, field, seg }) {
  const s = settings(state), u = state.units, put = solution => set({ solution });
  const unit = s.basis === "molality" ? "mol/kg water" : "% by mass";
  return [
    inputsSection("In the water",
      seg("Amounts in", SOLUTION_BASES, s.basis, basis => put({ basis, items: s.items.map(q => ({ ...q, amount: null })) })),
      ...s.items.map((q, k) => h("div", { class: "fa-sol-row" },
        field(solutionName(q.id), q.amount == null ? "" : String(q.amount), t => {
          const v = t.trim() === "" ? null : Number(t.trim().replace(",", "."));
          if (v != null && !(v >= 0)) return false;
          put({ items: s.items.map((x, i) => (i === k ? { ...x, amount: v } : x)) });
        }, { id: `sol-${q.id}`, width: "5.5em", hint: unit }),
        h("button", { type: "button", class: "fa-chip-x", "aria-label": `Remove ${solutionName(q.id)}`, "data-fk": `sol-rm-${q.id}`, on: { click: () => put({ items: s.items.filter((_, i) => i !== k) }) } }, "×"))),
      h("div", { class: "fa-add" }, componentPicker({ id: `fa-sol-add-${uid}`, fk: "sol-add", label: "Add a salt, acid, base or gas", clearOnPick: true, placeholder: "Add: name or formula, NaOH, CO2…",
        components: solutionChoices().filter(c => !s.items.some(q => q.id === c.id)), more: q => typedSalts(q).filter(c => !s.items.some(x => x.id === c.id)),
        onPick: id => { if (id) put({ items: [...s.items, { id, amount: null }] }); } })),
      s.basis === "mass_percent" ? h("p", { class: "fa-in-hint" }, "The rest up to 100 % is water.") : null),
    inputsSection("Conditions",
      field(`Temperature, ${tLabel(u)}`, String(+tToDisplay(s.T_K, u).toFixed(3)), t => { const v = parseT(t, u); if (v == null) return false; put({ T_K: v }); }, { id: "sol-t" })),
    inputsSection("Ion model",
      seg("Ion model", [["PITZER", "Pitzer"], ["ENRTL", "Electrolyte NRTL"]], s.model, model => put({ model })),
      h("p", { class: "fa-in-hint" }, ION_MODEL_HELP[s.model])),
  ];
}

const number = v => (v === 0 ? "0" : Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5 ? v.toExponential(2) : fmtShort(v, 4));
const table = t => h("div", { class: "fs-tables" }, h("h3", {}, t.title), h("div", { class: "fug-scroll", tabindex: "0", role: "region", "aria-label": t.title }, h("table", { class: "fa-table", "data-fk": `sol-table-${t.name.split(" ")[0].toLowerCase()}` },
  h("thead", {}, h("tr", {}, ...t.columns.map((c, k) => h("th", { scope: "col", class: typeof t.rows[0]?.[k] === "number" ? "fug-num" : undefined }, c.label, c.unit ? h("span", { class: "fa-th-unit" }, c.unit) : null)))),
  h("tbody", {}, ...t.rows.map(r => h("tr", {}, ...r.map((v, k) => (k ? h("td", { class: typeof v === "number" ? "fug-num" : undefined }, typeof v === "number" ? number(v) : v) : h("th", { scope: "row" }, v)))))))));

/** The canvas and the Results panel. ctx: that of app-views.js. */
export function solutionView({ state, set, plot, side, notes }) {
  const s = settings(state), u = state.units;
  let r;
  try { r = calculateSolution(s, userOverlay(state)); } catch (e) {
    const other = s.model === "PITZER" && e.code === "OUT_OF_RANGE" ? "ENRTL" : null;
    plot.replaceChildren(warning(e.message, { attrs: { role: "alert", "data-fk": "sol-refused" }, open: true, details: other ? [h("button", { type: "button", class: "fa-mini", "data-fk": "sol-use-enrtl", on: { click: () => set({ solution: { model: other } }) } }, icon("flask", 15), "Use electrolyte NRTL")] : [] }));
    side.replaceChildren(h("div", { class: "fa-empty" }, "No pH: the reason is beside the inputs."));
    return { data: null, error: e.message };
  }
  if (!r) {
    plot.replaceChildren(h("div", { class: "fa-need-start", role: "status" }, h("p", {}, s.items.length ? "Type an amount for what is in the water." : "Add what is in the water: a salt, an acid, a base or a dissolved gas."),
      s.items.length ? null : h("button", { type: "button", class: "fa-mini", "data-fk": "sol-example", on: { click: () => set({ solution: { ...SOLUTION_DEFAULTS, items: EXAMPLE } }) } }, icon("flask", 15), "Show an example: caustic with CO2")));
    side.replaceChildren(h("div", { class: "fa-empty" }, "The pH appears here."));
    return { data: null };
  }
  const tables = solutionTables(r), top = r.saturation[0], shownModel = s.model === "ENRTL" ? "Electrolyte NRTL" : "Pitzer";
  plot.replaceChildren(h("div", { class: "fa-sol" }, ...tables.map(table),
    h("p", { class: "fug-foot" }, "Everything is taken as dissolved, and no gas leaves. In a flowsheet, crystals fall out and gas escapes.")));
  const rows = [["Temperature", fmtTemp(s.T_K, u, 2)], ["Ionic strength", `${fmtShort(r.ionic_strength_mol_kg, 4)} mol/kg`], ["Activity of water", r.water_activity.toFixed(4)],
    ...(r.density_kg_m3 ? [["Density", `${fmtShort(r.density_kg_m3, 4)} kg/m³`], ["Viscosity", `${fmtShort(1000 * r.viscosity_Pa_s, 3)} mPa s`]] : []),
    ...(top ? [["Nearest crystal", top.crystal], ["Its saturation", `${number(top.times)} (1: falls out)`]] : []), ["Ion model", shownModel],
    ...(r.own_pairs.length ? [["Your own numbers", r.own_pairs.map(p => p.pair).join("; ")]] : [])];
  side.replaceChildren(h("div", { class: "fug-eyebrow" }, "pH"), h("div", { class: "fug-big", "data-fk": "sol-ph" }, r.pH.toFixed(2)),
    h("table", { class: "fa-kv" }, h("tbody", {}, ...rows.map(([k, v]) => h("tr", {}, h("th", { scope: "row" }, k), h("td", { class: "fug-num" }, v))))),
    h("p", { class: "fug-foot" }, "Model prediction, not a measurement. In strong solutions a pH meter can differ by some tenths."));
  for (const w of r.warnings) (w.code === "saturated" ? side : notes).append(warning(w.message, { title: w.code === "saturated" ? `${top.crystal} would fall out` : undefined, attrs: { role: "note" } }));
  if (r.property_notes) notes.append(warning(r.property_notes.join(" "), { title: "Density and viscosity: partly an estimate", attrs: { role: "note" } }));
  return { data: `pH ${r.pH.toFixed(2)}`, export: () => ({ title: "pH and ions", file: "pH and ions",
    about: [["Ion model", shownModel], ["Temperature", fmtTemp(s.T_K, u, 2)], ...s.items.filter(q => q.amount > 0).map(q => [solutionName(q.id), `${q.amount} ${s.basis === "molality" ? "mol per kg of water" : "% by mass"}`]), ["pH", r.pH], ...rows.slice(1).filter(q => q[0] !== "Ion model"),
      ["pH scale", r.pH_convention], ["Solids and gas", r.solids], ...r.warnings.map(w => ["Warning", w.message])], tables }) };
}
