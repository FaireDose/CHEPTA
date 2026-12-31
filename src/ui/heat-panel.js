/**
 * The heating and cooling of a solved flowsheet as the plant buys them (decision 2026-12-29-08): each condenser, reboiler, pumparound, heated or cooled
 * stage, heater and cooler on its own side, never a column's reboiler set off against its condenser. For the Results panel, the Excel and the CSV file.
 *
 * Every duty is one of src/flowsheet/heat-duties.js, the list the Energy page and the cost read; nothing is calculated a second time. What differs on
 * purpose: here every duty counts, because the energy balance needs them all; the Energy page leaves out what has no place on its curves (reactors until
 * they are ticked, component separators, membranes, pipes, duties below 0.1 %) and what the person takes the tick from. Heat between two units (an
 * exchanger with two streams of the plant, an energy stream from one block to another) is bought in neither place.
 *
 * The first part is DOM-free (tested in test/heat-panel.test.js). A view helper (layer 6).
 */
import { h } from "./dom.js";
import { boughtHeat } from "../flowsheet/heat-duties.js";
import { placeName, kwFormat } from "./energy-logic.js";

const kept = new WeakMap();
/** { heating_kW, cooling_kW, rows: [{ id, block, name, duty_kW }] } of a solution: the largest duty first; + heats, - cools. */
export function heatSides(fs, res) {
  if (kept.get(res)?.fs === fs) return kept.get(res).sides;
  const blocks = new Map(fs.blocks.map(b => [b.id, b])), { heating_kW, cooling_kW, duties } = boughtHeat(fs, res);
  const rows = duties.map(d => ({ id: d.id, block: d.block, duty_kW: d.duty_kW, name: placeName(d.part === "main" ? { ...d, stream: `${d.block}:${d.duty_kW < 0 ? "hot" : "cold"}` } : d, blocks) }))
    .sort((a, b) => Math.abs(b.duty_kW) - Math.abs(a.duty_kW));
  const sides = { heating_kW, cooling_kW, rows };
  kept.set(res, { fs, sides });
  return sides;
}

/** The lines that add up to the energy balance, [what, kW]; the last one is their sum, what is left over. */
export function balanceLines(fs, res) {
  const { heating_kW, cooling_kW } = heatSides(fs, res), type = new Map(fs.blocks.map(b => [b.id, b.type]));
  const H = (side, t) => fs.streams.filter(s => type.get(s[side].split(".")[0]) === t).reduce((a, s) => a + (res.streams[s.id]?.H_kW ?? 0), 0);
  const work = Object.values(res.energy).filter(q => q.kind === "work").reduce((a, q) => a + q.duty_kW, 0), more = H("to", "product") - H("from", "feed");
  return [["Heating", heating_kW], ["Cooling", -cooling_kW], ...(work ? [["Work (pumps and compressors in, expanders out)", work]] : []),
    ...(res.balance.reaction_kW != null ? [[Object.values(res.blocks ?? {}).some(b => b.reaction?.water) ? "Change of the zeros of the enthalpies by the slow reactions" : `${res.balance.reaction_kW > 0 ? "Taken up" : "Released"} by the reactions`, -res.balance.reaction_kW]] : []),
    [`Carried out by the streams (products ${more < 0 ? "less" : "more"} than feeds)`, -more], ["Left over: the energy balance", res.balance.energy_kW]];
}

/** Whether an energy stream is a block's net duty, with heating and cooling set off against each other inside it (a column). */
export const isNet = (fs, res, q) => { const mine = heatSides(fs, res).rows.filter(r => r.block === q.block); return mine.some(r => r.duty_kW > 0) && mine.some(r => r.duty_kW < 0); };

// ---------------------------------------------------------------- the folds of the Results panel

/** The two folds under the Results table. `to(v)`: a duty in the unit of the Settings, `unit`; `open`: a Set of the folds that are open. */
export function heatFolds({ fs, res, to, unit, open }) {
  const { heating_kW, cooling_kW, rows } = heatSides(fs, res), lines = balanceLines(fs, res);
  // one number of decimals in both tables, set by the largest value
  const write = kwFormat([heating_kW, cooling_kW, ...lines.map(l => l[1])].map(to)), kw = v => write(to(v)), signed = v => { const t = kw(Math.abs(v)); return Number(t) === 0 ? "0" : `${v < 0 ? "−" : "+"}${t}`; };
  const fold = (id, title, ...body) => {
    const d = h("details", { class: "fa-cost-fold", open: open.has(id) }, h("summary", { "data-fk": `fs-fold-${id}` }, title), h("div", { class: "fa-cost-foldbody" }, ...body));
    d.addEventListener("toggle", () => { open[d.open ? "add" : "delete"](id); });
    return d;
  };
  const cell = v => h("td", { class: "fug-num" }, v), row = (name, ...v) => h("tr", {}, h("th", { scope: "row" }, name), ...v.map(cell));
  const table = (fk, label, head, body) => h("table", { class: "fa-kv fa-heat-kv", "aria-label": label, "data-fk": fk }, head, h("tbody", {}, ...body));
  return [
    rows.length ? fold("heat", "Heating and cooling, one by one",
      table("fs-heat-rows", "Heating and cooling, one by one", h("thead", {}, h("tr", {}, h("th", { scope: "col" }, ""), h("th", { scope: "col", class: "fug-num" }, `Heating, ${unit}`), h("th", { scope: "col", class: "fug-num" }, `Cooling, ${unit}`))),
        [...rows.map(r => row(r.name, r.duty_kW > 0 ? kw(r.duty_kW) : "", r.duty_kW < 0 ? kw(-r.duty_kW) : "")), row(h("strong", {}, "Together"), h("strong", {}, kw(heating_kW)), h("strong", {}, kw(cooling_kW)))]),
      h("p", { class: "fug-foot" }, "Heat that one unit gives to another is not in the list. The Energy page leaves out reactors until you tick them, pipes, membranes, separators and very small duties, so it can show less.")) : null,
    fold("balance", "How the energy balance adds up",
      table("fs-balance-rows", "How the energy balance adds up", h("thead", {}, h("tr", {}, h("th", { scope: "col" }, ""), h("th", { scope: "col", class: "fug-num" }, unit))), lines.map(([name, v]) => row(name, signed(v)))),
      h("p", { class: "fug-foot" }, "The lines above add up to the last one, which is close to zero when the balance is closed.")),
  ].filter(Boolean);
}
