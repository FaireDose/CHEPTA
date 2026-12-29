/**
 * Two sections of the running cost on the Cost tab (cost-running.js): what matters most, with realistic low and high values that a person can change; and the owner's
 * costs with the parts that wear out and are bought again. All rules are in src/cost/matters.js and src/cost/replaced.js; nothing is calculated here.
 */
import { h } from "./dom.js";
import { EXPONENTS, RANGES } from "../cost/matters.js";
import { effectText, reasonText, sizeRule } from "../cost/operating-report.js";
import { shownNumber } from "./cost-logic.js";
import { felt, setAssumed, setRun } from "./cost-running-logic.js";

const share = v => (v == null ? null : +(v / 100).toPrecision(12)), shown = v => shownNumber(+(100 * v).toPrecision(3));
const RANGE_WORDS = [["plant", "Cost of the plant"], ["interest", "Interest"], ["raw_materials", "Raw materials, products and waste: price"], ["size", "Size of the plant"], ["energy", "Utilities: price"], ["labour", "Cost of labour"], ["hours", "Hours in a year"], ["life", "Life of replaced parts"]];

export function mattersSection(o) {
  const list = felt(o), most = Math.max(...list.map(m => Math.abs(m.percent)));
  if (!list.length) return null;
  return h("section", { class: "fa-run-matters", "data-fk": "cost-run-matters" }, h("h3", {}, "What matters most"),
    h("p", { class: "fa-in-hint" }, `What the ${o.after_tax ? "simple " : ""}cost${o.product ? " per kg" : " of a year"} does when one thing goes from a realistic low to a realistic high value.`),
    h("ol", {}, ...list.map(m => h("li", {}, h("span", {}, m.what, h("small", {}, reasonText(m))), h("i", { "aria-hidden": "true" }, h("b", { style: `width:${Math.max(2, 100 * Math.abs(m.percent) / most).toFixed(0)}%` })), h("em", {}, effectText(m))))),
    list.some(m => m.key === "size") ? h("p", { class: "fa-in-hint" }, sizeRule(o)) : null);
}

export function rangesFold({ o, op, C, run, btn, fold, numberInput }) {
  if (!felt(o).length) return null;
  const own = op.ranges ?? {};
  /** The two values a field shows: the person's, else CHEPTA's; null where the estimate has a range of its own. */
  const now = k => own[k] ?? (k === "plant" && !op.plant_cost ? o.capital?.range.map(x => x / o.capital.price - 1) ?? null : k === "interest" ? [RANGES[k].low, RANGES[k].high].map(x => o.capital?.interest * (1 + x)).map(x => (Number.isFinite(x) ? x : null)) : [RANGES[k].low, RANGES[k].high]);
  const ends = ([k, label]) => {
    const both = now(k) ?? [null, null];
    return ["low", "high"].map((end, i) => { const fk = `cost-range-${k}-${end}`; return numberInput({ label: `${label}, ${end}`, unit: k === "interest" ? "% a year" : "% change", value: both[i] == null ? "" : shown(both[i]).replace("-", "−"), fk, mode: "text", mine: !!own[k], onBack: () => run(x => setRun(x, ["ranges", k], null), fk) }, v => run(x => setRun(x, ["ranges", k], v == null ? null : both.map((z, j) => (j === i ? share(v) : z ?? 0))), fk)); });
  };
  const exponent = (k, label) => { const fk = `cost-range-${k}_exponent`; return numberInput({ label, unit: "exponent of size", value: shownNumber(o.size_exponents[k]), fk, mine: own[`${k}_exponent`] != null, hint: `CHEPTA takes ${EXPONENTS[k].value}. 1 means: twice the size costs twice as much.`, onBack: () => run(x => setRun(x, ["ranges", `${k}_exponent`], null), fk) }, v => run(x => setRun(x, ["ranges", `${k}_exponent`], v), fk)); };
  return fold("run-ranges", "Change the low and high values", h("p", { class: "fa-in-hint" }, "A price that has its own low and high keeps them."), h("div", { class: "fa-run-grid" }, ...RANGE_WORDS.flatMap(ends), exponent("plant", "Plant cost grows with"), exponent("labour", "People grow with")),
      op.ranges ? h("div", { class: "fa-in-actions" }, btn("All back to CHEPTA's", "cost-range-all", () => { for (const x of Object.keys(C.drafts)) if (x.startsWith("cost-range-")) delete C.drafts[x]; run(x => setRun(x, ["ranges"], null), "cost-range-all"); }, { ico: "undo" })) : null);
}

export function ownerSection({ o, op, C, run, btn, field, numberInput }) {
  const list = op.replaced ?? [], put = next => x => setRun(x, ["replaced"], next.length ? next : null), at = (k, patch) => list.map((r, j) => (j === k ? Object.fromEntries(Object.entries({ ...r, ...patch }).filter(([, v]) => v != null && v !== "")) : r));
  const name = () => { for (let n = 1; ; n++) { const t = n === 1 ? "catalyst" : `part ${n}`; if (!list.some(r => r.name === t)) return t; } };
  const card = (r, k) => {
    const fk = f => `cost-repl-${k}-${f}`, set = (f, patch) => run(put(at(k, patch)), fk(f)), num = (f, label, unit, more = {}) => numberInput({ label, unit, value: r[f] == null ? "" : String(r[f]), fk: fk(f), ...more }, v => set(f, { [f]: v }), true);
    return h("li", { "data-fk": `cost-repl-${k}` },
      h("div", { class: "fa-cost-fields" },
        field({ label: "Name", value: r.name, fk: fk("name"), mode: "text", on: v => set("name", { name: v || r.name }) }),
        num("amount", "Amount of one fill", r.unit || null, { placeholder: "empty: the price is the sum" }), field({ label: "Unit of the amount", value: r.unit ?? "", fk: fk("unit"), mode: "text", placeholder: "kg, m², cells", on: v => set("unit", { unit: v }) }),
        num("price", r.amount == null ? "Price of one fill" : `Price for one ${r.unit || "unit"}`, r.currency === "EUR" ? "€" : "$"), field({ label: "Currency", value: r.currency ?? "USD", fk: fk("currency"), options: [["USD", "$"], ["EUR", "€"]], on: v => set("currency", { currency: v }) }),
        r.price != null ? num("low", "Lowest price", null, { placeholder: "not given" }) : null, r.price != null ? num("high", "Highest price", null, { placeholder: "not given" }) : null,
        num("life_years", "Lasts", "years"),
        h("div", { class: "fa-cost-field" }, h("label", { class: "fa-cost-check" }, h("input", { type: "checkbox", "data-fk": fk("first"), checked: r.first_fill ?? true, on: { change: ev => set("first", { first_fill: ev.target.checked ? null : false }) } }), "Count the first fill"), h("p", { class: "fa-in-hint" }, "Leave it out when the price of a machine holds it already."))),
      btn(`Remove ${r.name}`, fk("remove"), () => { for (const x of Object.keys(C.drafts)) if (x.startsWith("cost-repl-")) delete C.drafts[x]; run(put(list.filter((_, j) => j !== k)), "cost-repl-add"); }, { ico: "close" }));
  };
  return h("section", { class: "fa-run-values", "data-fk": "cost-run-owner" }, h("h3", {}, "Owner's costs, and parts that are replaced"),
    h("p", { class: "fa-in-hint" }, o.owner.text),
    h("div", { class: "fa-run-grid" }, numberInput({ label: "Owner's costs", unit: "% of the installed plant", value: op.shares?.owner == null ? "0" : shown(op.shares.owner), fk: "cost-a-owner", mine: op.shares?.owner != null, onBack: () => run(x => setAssumed(x, "owner", null), "cost-a-owner") }, v => run(x => setAssumed(x, "owner", v == null ? null : share(v)), "cost-a-owner"))),
    h("p", { class: "fa-in-hint" }, "Catalyst, adsorbent, membranes, cells: what is bought again after some years. The first fill is paid with the plant."),
    list.length ? h("ul", { class: "fa-run-replaced" }, ...list.map(card)) : null,
    h("div", { class: "fa-in-actions" }, btn("Add a part that is replaced", "cost-repl-add", () => run(put([...list, { name: name(), currency: "USD" }]), `cost-repl-${list.length}-name`), { ico: "plus" })));
}
