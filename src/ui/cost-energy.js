/**
 * "Prices by country" beside the prices of electricity and fuel in the Cost view (decision 2026-12-29-02): official statistics as an indication. A click takes a
 * price over into the field, as the person's own choice, with its country and year. Nothing is filled in without that click. A view (layer 6).
 */
import { h } from "./dom.js";
import { ENERGY_NOTES, energyNumber, energyPrices } from "../cost/energy-prices.js";

const SIGN = { USD: "$", EUR: "€", GBP: "£" }, NAME = { electricity: "Electricity", gas: "Natural gas" };
/** The field each energy belongs to. */
export const FIELD_OF = Object.freeze({ electricity: "electricity", gas: "fuel" });

/** The link beside a price field. */
export const energyLink = (id, open) => (id === "electricity" || id === "fuel" ? h("button", { type: "button", class: "fa-link fa-energy-link", "data-fk": `cost-energy-${id}`, on: { click: () => open(id === "fuel" ? "gas" : "electricity") } }, "Prices by country") : null);

/** The table. R: what the window remembers; has(field): the plant buys it; chosen(field): the name of the price in use; take(field, id). */
export function energyTable({ R, seg, again, fold, has, chosen, take }) {
  const what = R.energy ?? "electricity", size = R.energySize ?? "medium", t = energyPrices({ what }), last = String(t.year), before = t.columns.filter(c => c < last), next = t.columns.at(-1), field = FIELD_OF[what], can = has(field);
  const rows = t.rows.filter(r => r.size === size || r.size === "all"), us = rows.find(r => r.states), mark = f => (f ? h("sup", { title: { e: "estimated", p: "provisional", b: "break in the series" }[f[0]] }, f) : null);
  const none = [...new Set(t.rows.map(r => r.country))].filter(c => !rows.some(r => r.country === c));
  const cell = (r, c, name) => h("td", { class: "fug-num c-old", role: "cell", "data-name": name }, energyNumber(r.values[c]), mark(r.flags?.[c]));
  const table = h("div", { class: "fug-scroll fa-energy-scroll", tabindex: "0", role: "region", "aria-label": `${NAME[what]} by country` }, h("table", { class: "fa-table fa-energy-table", role: "table", "data-fk": "cost-energy-table", "aria-label": `Price of ${NAME[what].toLowerCase()} for industry by country, per MWh` },
    h("thead", { role: "rowgroup" }, h("tr", { role: "row" }, h("th", { scope: "col", role: "columnheader" }, "Country"), ...before.map(c => h("th", { scope: "col", role: "columnheader", class: "fug-num c-old" }, c)), h("th", { scope: "col", role: "columnheader", class: "fug-num" }, last, h("small", {}, "per MWh")), h("th", { scope: "col", role: "columnheader", class: "fug-num" }, "In dollars", h("small", {}, "per MWh")),
      h("th", { scope: "col", role: "columnheader", class: "fug-num c-old" }, String(t.year + 1), h("small", {}, "first half")))),
    h("tbody", { role: "rowgroup" }, ...rows.map(r => {
      const text = `${energyNumber(r.values[last])} ${SIGN[r.currency]}`, on = r.take != null && chosen(field) === r.take;
      return h("tr", { role: "row", class: on ? "is-chosen" : "" }, h("th", { scope: "row", role: "rowheader" }, r.country, r.size === "all" ? h("small", {}, "all industrial customers") : null, on ? h("small", {}, "in use") : null),
        ...before.map(c => cell(r, c, c)),
        h("td", { class: "fug-num c-take", role: "cell", "data-name": last }, r.take && can ? h("button", { type: "button", class: "fa-link", "data-fk": `cost-take-${r.take}`, "aria-pressed": String(on), title: `Use this price of ${r.country}, ${last}`, "aria-label": `Use ${text} per MWh, ${r.country}, ${last}`, on: { click: () => take(field, r.take) } }, text) : r.values[last] == null ? "–" : text, mark(r.flags?.[last])),
        h("td", { class: "fug-num", role: "cell", "data-name": "In dollars" }, energyNumber(r.usd)), cell(r, next, "first half"));
    }))));
  return fold("run-energy", "Prices of electricity and gas by country", h("div", { class: "fa-energy" },
    h("p", {}, can ? `Official statistics, as an indication. Click a price of ${last} to put it in the field for ${field}. CHEPTA fills in none by itself.` : `Official statistics, as an indication. This plant buys no ${field === "fuel" ? "fuel" : "electricity"}, so there is no field to fill.`),
    h("div", { class: "fa-energy-choice" }, seg("Energy", [["electricity", "Electricity"], ["gas", "Natural gas"]], what, v => { R.energy = v; again(`cost-energy-what-${v}`); }, "cost-energy-what"),
      seg("Size of the plant", [["medium", "Medium plant"], ["large", "Large plant"]], size, v => { R.energySize = v; again(`cost-energy-size-${v}`); }, "cost-energy-size"), h("span", { class: "fa-in-hint" }, `uses ${t.sizes[size][what]}`)),
    table,
    us ? h("p", { class: "fa-in-hint" }, `United States, states in ${last}: from ${us.states.map(s => `${energyNumber(s.price)} $ (${s.state})`).join(" to ")}.`) : null,
    none.length ? h("p", { class: "fa-in-hint" }, `No price for this size: ${none.join(", ")}.`) : null,
    h("ul", { class: "fa-in-hint" }, ...[ENERGY_NOTES.size, ENERGY_NOTES.eu, ENERGY_NOTES.us, what === "gas" ? ENERGY_NOTES.gas : null, `Dollars at the mean rate of ${last}: 1 euro = ${t.usd_per.EUR.toPrecision(4)} $.`, "e: estimated, p: provisional, b: break in the series.", ENERGY_NOTES.missing, ENERGY_NOTES.others].filter(Boolean).map(x => h("li", {}, x))),
    h("p", { class: "fa-in-hint" }, "Sources: ", ...Object.values(t.sources).flatMap((s, i) => [i ? "; " : null, h("a", { href: s.link, target: "_blank", rel: "noopener", title: s.citation }, s.citation.split(",")[0].replace("US Energy Information Administration", "EIA").replace("UK Department for Energy Security and Net Zero", "UK energy department"))]), ".")));
}
