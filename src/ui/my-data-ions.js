/**
 * My data: a person's own numbers for a pair of ions in water (proposal 0035, step E10), beside CHEPTA's, in the manner of "Pair parameters" (my-data-pairs-groups.js).
 * The checks are those of src/thermo/electrolyte/own-pairs.js. A view (layer 6); the two functions at the top are DOM-free.
 */
import { h } from "./dom.js";
import { icon } from "./icons.js";
import { warning } from "./warning.js";
import { fmtShort } from "./properties-logic.js";
import { putUserData } from "./user-data-file.js";
import { ION_PAIR_PARAMS, ionPairOf, shippedIonPair } from "../thermo/electrolyte/own-pairs.js";
import { listSpecies } from "../thermo/electrolyte/ions.js";
import { solutionSheet } from "../equilibrium/solution-sheet.js";
import { ionText } from "./column-ions.js";

const LABEL = { beta0: "β⁰", beta1: "β¹", beta2: "β²", Cphi: "Cᵠ", tau_wca: "τ water, salt", tau_caw: "τ salt, water", N: "Bound water, places on the positive ion", lnK: "Bound water, ln K" };
const TERMS = { PITZER: ["at 25 °C", "1/T − 1/T₀, K", "ln(T/T₀)", "T − T₀, 1/K", "T² − T₀², 1/K²", "1/T² − 1/T₀², K²"], ENRTL: ["at 25 °C", "1/T − 1/T₀, K", "ln(T/T₀)"] };
const MODELS = [["PITZER", "Pitzer"], ["ENRTL", "Electrolyte NRTL"]];

/** The rows of the table: [{ key: "beta0.1", param, term, label, unit, needed, shipped }]; the change with temperature after the values at 25 °C. */
export function ionPairRows(model, cation, anion) {
  const ship = shippedIonPair(model, cation, anion)?.values ?? {};
  const all = ION_PAIR_PARAMS[model].flatMap(([param, needed, most]) => Array.from({ length: most }, (_, term) => ({ key: `${param}.${term}`, param, term, label: LABEL[param], unit: most > 1 ? TERMS[model][term] : "", needed: needed && !term, shipped: ship[param]?.[term] ?? null })));
  return { first: all.filter(r => !r.term), more: all.filter(r => r.term) };
}
/** The typed column ({ "beta0.0": "0.0765", ... }) as an entry of user data; throws in words. */
export function ionPairEntry(model, typed, { source, T_K = null, I = null }, was = {}) {
  const numbers = {};
  for (const [param] of ION_PAIR_PARAMS[model]) {
    const list = Object.entries(typed).filter(([k, v]) => k.startsWith(`${param}.`) && String(v).trim() !== "").map(([k, v]) => [Number(k.split(".")[1]), Number(String(v).trim().replace(",", "."))]);
    for (const [, v] of list) if (!Number.isFinite(v)) throw new Error(`${LABEL[param]}: type a number.`);
    if (!list.length) continue;
    const a = Array(Math.max(...list.map(q => q[0])) + 1).fill(0);
    for (const [k, v] of list) a[k] = v;
    numbers[param] = a.length === 1 ? a[0] : a;
  }
  for (const [param, needed] of ION_PAIR_PARAMS[model]) if (needed && numbers[param] == null) throw new Error(`Type ${LABEL[param]} at 25 °C.`);
  const other = model === "PITZER" ? "ENRTL" : "PITZER", valid = { ...(T_K ? { T_K } : {}), ...(I != null ? { I_mol_kg: I } : {}) };
  return { ...(was[other] ? { [other]: was[other] } : {}), [model]: numbers, ...(Object.keys(valid).length ? { valid } : {}), source };
}

/** The section. env: { get, set, uid } of myDataPanel; m: its state; draw: draws it again. */
export function ionPairSection(env, m, draw) {
  const p = (m.ions ??= { cation: "", anion: "", model: "PITZER", typed: {}, source: "", Tmin: "", Tmax: "", I: "", loaded: null, error: "", more: false }), ud = env.get().userData;
  const again = patch => { Object.assign(p, patch, { error: "" }); draw(); };
  const choose = (k, label, sign) => h("label", { class: "fa-field", for: `fa-md-ion-${k}-${env.uid}` }, h("span", {}, label), h("select", { id: `fa-md-ion-${k}-${env.uid}`, "data-fk": `mydata-ion-${k}`, on: { change: ev => again({ [k]: ev.target.value, loaded: null }) } },
    h("option", { value: "" }, "Choose"), ...listSpecies().filter(s => s.charge * sign > 0 && s.id !== "").map(s => h("option", { value: s.id, selected: s.id === p[k] }, `${ionText(s.id)}  ${s.name.replace(/ ion$/, "")}`))));
  const out = [h("p", { class: "fa-in-hint" }, "Your own numbers for a positive and a negative ion in water. They replace CHEPTA's in this project, for the ion model you choose."),
    h("div", { class: "fa-in-row fa-wrap" }, choose("cation", "Positive ion", 1), choose("anion", "Negative ion", -1)),
    h("label", { class: "fa-field", for: `fa-md-ion-model-${env.uid}` }, h("span", {}, "Ion model"), h("select", { id: `fa-md-ion-model-${env.uid}`, "data-fk": "mydata-ion-model", on: { change: ev => again({ model: ev.target.value, loaded: null }) } }, ...MODELS.map(([v, t]) => h("option", { value: v, selected: v === p.model }, t))))];
  if (!p.cation || !p.anion) return out;
  let pair;
  try { pair = ionPairOf(`${p.cation} with ${p.anion}`); } catch (e) { out.push(warning(e.message, { attrs: { role: "alert" } })); return out; }
  const entries = Object.entries(ud?.ion_pairs ?? {}), mine = entries.find(([k]) => ionPairOf(k).key === pair.key)?.[1] ?? null, ship = shippedIonPair(p.model, pair.cation, pair.anion), { first, more } = ionPairRows(p.model, pair.cation, pair.anion);
  const key = `${pair.key}|${p.model}`, fill = values => Object.fromEntries(Object.entries(values ?? {}).flatMap(([k, v]) => [v].flat().map((x, i) => [`${k}.${i}`, String(x)])));
  if (p.loaded !== key) Object.assign(p, { loaded: key, typed: fill(mine?.[p.model]), source: typeof mine?.source === "string" ? mine.source : mine?.source?.name ?? "", Tmin: String(mine?.valid?.T_K?.[0] ?? ""), Tmax: String(mine?.valid?.T_K?.[1] ?? ""), I: String(mine?.valid?.I_mol_kg ?? "") });
  const cell = r => h("tr", {}, h("th", { scope: "row" }, r.label, r.unit ? h("small", {}, ` ${r.unit}`) : null), h("td", { class: "fug-num" }, r.shipped == null ? "–" : fmtShort(r.shipped, 6)),
    h("td", { class: "fa-mine-col" }, h("input", { type: "text", inputmode: "decimal", value: p.typed[r.key] ?? "", "aria-label": `Your ${r.label} ${r.unit}`, "data-fk": `mydata-ion-v-${r.key}`, style: "width:8em", placeholder: r.needed ? "" : "0", on: { input: ev => { p.typed[r.key] = ev.target.value; } } })));
  const head = h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Number"), h("th", { scope: "col" }, "CHEPTA's", h("br", {}), ship ? h("span", { class: `fa-tier fa-tier-${ship.record.tier}` }, ship.record.tier) : h("small", {}, "none")), h("th", { scope: "col", class: "fa-mine-col" }, "Mine", h("br", {}), h("span", { class: "fa-tier fa-tier-user" }, "user"))));
  const table = (rows, label) => h("div", { class: "fug-scroll fa-side-table", tabindex: "0", role: "region", "aria-label": label }, h("table", {}, head.cloneNode(true), h("tbody", {}, ...rows.map(cell))));
  out.push(table(first, "Numbers side by side"));
  const fold = h("details", { class: "fa-paste", open: p.more || more.some(r => p.typed[r.key]) }, h("summary", { "data-fk": "mydata-ion-more" }, "Change with temperature"), h("p", { class: "fa-in-hint" }, "Each number is its value at 25 °C plus each factor below times its term. T₀ = 298.15 K. Empty: no change."), table(more, "Change with temperature, side by side"));
  fold.addEventListener("toggle", () => { p.more = fold.open; });
  out.push(fold);
  if (!ship) out.push(h("p", { class: "fa-in-hint" }, "CHEPTA has no numbers for this pair: yours fill the gap."));
  if (p.model === "ENRTL") out.push(h("p", { class: "fa-in-hint" }, "α = 0.2. Published numbers are without bound water: leave those two empty."));
  const field = (k, label, width = "7em") => h("label", { class: "fa-field", for: `fa-md-ion-${k}-${env.uid}` }, h("span", {}, label), h("input", { type: "text", inputmode: k === "source" ? undefined : "decimal", id: `fa-md-ion-${k}-${env.uid}`, value: p[k], style: `width:${width}`, "data-fk": `mydata-ion-${k}`, on: { input: ev => { p[k] = ev.target.value; } } }));
  out.push(comparison(env, p, pair, entry), h("div", { class: "fa-in-row fa-wrap" }, field("Tmin", "Valid from, K (optional)"), field("Tmax", "to, K")), field("I", "Compared up to ionic strength, mol/kg (optional)"), field("source", "Source (where these numbers come from)", "100%"),
    h("div", { class: "fa-in-actions" }, ship ? h("button", { type: "button", class: "fa-mini", "data-fk": "mydata-ion-copy", title: "Start your column from CHEPTA's numbers", on: { click: () => again({ typed: fill(ship.values) }) } }, icon("copy", 13), "Copy CHEPTA's") : null,
      h("button", { type: "button", class: "fa-mini", "data-fk": "mydata-ion-compare", on: { click: () => again({}) } }, icon("calc", 15), "Compare"),
      h("button", { type: "button", class: "fa-mini", "data-fk": "mydata-ion-save", on: { click: save } }, icon("check", 15), "Add to this project")),
    h("p", { class: "fa-in-hint" }, "The solubility of a salt moves with these numbers, because CHEPTA fitted its crystals beside its own."));
  if (p.error) out.push(warning(p.error, { attrs: { role: "alert", "data-fk": "mydata-ion-error" } }));
  return out;

  function entry(source) {
    const n = (t, what) => { const s = String(t).trim(); if (!s) return null; const v = Number(s.replace(",", ".")); if (!(v > 0)) throw new Error(`${what}: type a number above zero.`); return v; };
    const a = n(p.Tmin, "Valid from"), b = n(p.Tmax, "Valid to");
    if ((a == null) !== (b == null) || b < a) throw new Error("The validity range: give From and To in K, From below To.");
    return { ion_pairs: { [pair.key]: ionPairEntry(p.model, p.typed, { source, T_K: a == null ? null : [a, b], I: n(p.I, "Ionic strength") }, mine ?? {}) } };
  }
  function save() {
    p.error = "";
    if (!p.source.trim()) p.error = "Write where these numbers come from in Source, then add them.";
    else try { env.set({ userData: putUserData(env.get().userData, entry(p.source.trim())) }); m.note = `Added to this project: ${pair.key}, ${MODELS.find(([v]) => v === p.model)[1]}. Used from now on; switch back with Databank's in the list above.`; p.loaded = null; } catch (e) { p.error = `Not added: ${e.message}`; }
    draw();
  }
}

/** The activity of water over 1 mol/kg of the salt, with CHEPTA's numbers and with the typed ones: the quickest check of a slip. */
function comparison(env, p, pair, entry) {
  const zc = listSpecies().find(s => s.id === pair.cation).charge, za = -listSpecies().find(s => s.id === pair.anion).charge, k = [1, 2, 3, 6].find(n => n % zc === 0 && n % za === 0);
  const at = userData => { try { return solutionSheet({ molality: { [pair.cation]: k / zc, [pair.anion]: k / za }, model: p.model, userData }).water_activity.toFixed(4); } catch { return "–"; } };
  let mine = "–";
  if (Object.values(p.typed).some(v => String(v).trim())) try { mine = at(entry("comparison only")); } catch { /* not complete yet */ }
  return h("p", { class: "fa-in-hint", "data-fk": "mydata-ion-check" }, h("b", {}, "Activity of water over 1 mol/kg at 25 °C: "), `CHEPTA's ${at(null)}; mine ${mine}.`);
}
