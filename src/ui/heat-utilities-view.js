/**
 * "Steam, cooling water and refrigeration" on the Energy page (proposal 0031, step A4; docs/ENERGY_USE.md): one button for who wants one kind of heating and
 * cooling only; else one table with each utility, its pressure, temperature, least amount, price and cost per year, and one that compares it with today. The
 * list is saved in the flowsheet's heatIntegration.utilities with the flowsheet's Undo; the prices of gas and electricity are those of the Cost page.
 *
 * A view (layer 6).
 */
import { h } from "./dom.js";
import { icon } from "./icons.js";
import { warning } from "./warning.js";
import { typedNumber } from "./cost-logic.js";
import { setRun } from "./cost-running-logic.js";
import { parseT } from "./app-logic.js";
import { kwFormat, withSettings } from "./energy-logic.js";
import * as L from "./heat-utilities-logic.js";

/** The part of the page. p: { site, error, u, settings, state, E, set, get, calm, again, T, tShow, tu, btn, fold, table, head, num, uid, withDesign }, as energy-view.js has them. */
export function utilitiesPart(p) {
  const { u, settings, state, E, calm, again, tShow, tu, btn, fold, table, head, num } = p, S = (E.site ??= { way: {}, wrong: null }), assumptions = state.cost?.assumptions ?? {}, title = h("h3", {}, "Steam, cooling water and refrigeration");
  const box = (...kids) => h("section", { class: "fa-heat-part fa-site", "aria-label": "Steam, cooling water and refrigeration", "data-fk": "energy-site" }, title, ...kids);
  /** Take other settings; what the engine refuses is said at its field and not taken. */
  const save = (make, at, text = null) => calm(() => {
    try {
      const next = make(p.get().flowsheet.heatIntegration ?? null);
      L.siteOf({ settings: next, cost: p.get().cost ?? null, prices: p.prices });
      S.wrong = null; p.set({ flowsheet: withSettings(p.get().flowsheet, next) });
    } catch (e) { if (!e.code) throw e; S.wrong = { at, text: say(e), typed: text }; }
    again();
  });
  const say = e => { const s = e.message.replace(/^.*?holds a wrong level: [^:]*: /, "").replace(/^Utilities: [^:]*: /, ""); return `${s.charAt(0).toUpperCase()}${s.slice(1)}`; };
  const wrongAt = at => (S.wrong?.at === at ? h("small", { class: "fa-cost-wrong", role: "alert", id: `site-e-${p.uid}` }, S.wrong.text) : null);

  if (!settings?.utilities?.length) return box(h("p", { class: "fa-in-hint" }, "Your site has steam at several pressures, chilled water or refrigeration? See how much of each you need at least, and what it costs in a year."),
    h("div", { class: "fa-in-actions" }, btn("Use several utilities", "energy-site-start", () => { S.way = {}; save(s => L.startUtilities(s, assumptions), "start"); }, "plus")), wrongAt("start"));

  const back = btn("Back to one kind of heating and cooling", "energy-site-none", () => { S.way = {}; save(L.noUtilities, "none"); }, "undo");
  if (p.error) return box(warning(p.error.message.replace(/^Utilities: /, ""), { title: "The utilities cannot be calculated", open: true, attrs: { role: "alert", "data-fk": "energy-site-error" }, details: [h("div", { class: "fa-in-actions" }, back)] }));

  // ---- the table: what is typed stands in it
  const of = new Map(u.levels.map(l => [l.id, l])), op = state.cost?.operating ?? null, kw = kwFormat(u.levels.map(l => l.kW));
  const input = (fk, label, value, commit, cls = "") => { const bad = S.wrong?.at === fk; return h("input", { type: "text", inputmode: "decimal", class: cls, "data-fk": fk, "aria-label": label, value: bad ? S.wrong.typed ?? value : value, maxlength: 14, autocomplete: "off", "aria-invalid": bad ? "true" : undefined, "aria-describedby": bad ? `site-e-${p.uid}` : undefined,
    on: { change: ev => {
      const text = ev.target.value.trim(), v = typedNumber(text);
      if (v?.error) { calm(() => { S.wrong = { at: fk, text: v.error, typed: text }; again(); }); return; }
      commit(v, text);
    } } }); };
  const needed = (v, fk, text, words, go) => { if (v == null) calm(() => { S.wrong = { at: fk, text: words, typed: text }; again(); }); else go(); };
  const cell = (name, ...kids) => h("td", { class: "fug-num", "data-name": name }, ...kids);
  const row = e => {
    const l = of.get(e.id), f = k => `energy-site-${k}-${e.id}`, change = (patch, at, text) => save(s => L.changeUtility(s, e.id, patch), at, text), ways = L.priceWays(e, op), way = S.way[e.id] ?? L.wayOf(e) ?? ways[0].key;
    const bar = e.utility === "steam" ? h("div", {}, input(f("p"), `Pressure of ${e.id}, bar`, String(+(l.P_kPa / 100).toPrecision(4)), (v, text) => needed(v, f("p"), text, "Type a pressure in bar.", () => change({ P_kPa: v * 100, T_K: null }, f("p"), text)), "is-num"), wrongAt(f("p"))) : "–";
    const deg = k => input(f(k), `${k === "T_in_K" ? "Inlet" : "Outlet"} temperature of ${e.id}, ${tu}`, String(+tShow(l[k]).toFixed(1)), (v, text) => needed(v, f(k), text, "Type a temperature.", () => change({ T_in_K: l.T_in_K, T_out_K: l.T_out_K, [k]: +parseT(String(v), state.units)?.toFixed(6) }, f(k), text)), "is-num");
    const temp = l.T_in_K == null ? "–" : e.utility === "steam" ? tShow(l.T_in_K).toFixed(1) : h("div", {}, h("span", { class: "fa-site-two" }, deg("T_in_K"), " to ", deg("T_out_K")), wrongAt(f("T_in_K")), wrongAt(f("T_out_K")));
    const select = h("select", { "data-fk": f("way"), "aria-label": `Unit of the price of ${e.id}`, on: { change: ev => {
      const to = ev.target.value, was = L.wayOf(e), money = k => k?.includes("|");
      // the same number in another currency or unit stays; from money to an efficiency it does not
      if (to === "" || ["fuel", "electricity"].includes(to) || (money(was) && money(to))) { delete S.way[e.id]; change({ price: to === "" ? null : L.typedPrice(e, to, money(to) ? e.price.price : null) }, f("way")); return; }
      calm(() => { S.way[e.id] = to; S.wrong = null; again(); });
    } } }, ...ways.map(w => h("option", { value: w.key, selected: w.key === way }, w.label)));
    const price = h("div", {}, h("span", { class: "fa-site-two" }, way === "" || way === "named" ? null : input(f("price"), `Price of ${e.id}`, S.way[e.id] ? "" : L.priceShown(e), (v, text) => { delete S.way[e.id]; change({ price: L.typedPrice(e, way, v) }, f("price"), text); }, "is-num"), select), wrongAt(f("price")), wrongAt(f("way")));
    return h("tr", { class: l.kW > 0 ? "" : "is-out" }, h("th", { scope: "row" }, e.id, l.made ? h("small", {}, "raised from surplus heat, an income") : null), cell("Pressure, bar", bar), cell(`Temperature, ${tu}`, temp), cell("Least needed, kW", l.kW > 0 ? h("b", {}, kw(l.kW)) : "0"), cell("Price", price), cell("Per year, $", L.yearCell(l), l.kW > 0 && l.lacks && l.lacks !== "a price" ? h("small", {}, `missing: ${l.lacks}`) : null),
      num(h("button", { type: "button", class: "fa-mini", "data-fk": f("del"), "aria-label": `Take ${e.id} out`, title: `Take ${e.id} out`, on: { click: () => save(s => L.dropUtility(s, e.id), "del") } }, icon("trash", 14))));
  };
  const main = table("Utilities of the site", "energy-site-table", [head("Utility", null, null), head("Pressure", "bar, absolute"), head("Temperature", tu), head("Least needed", "kW"), head("Price", null), head("Per year", "$"), h("th", {}, h("span", { class: "fa-visually-hidden" }, "Take out"))], settings.utilities.map(row));
  main.classList.add("fa-site-table");
  const add = h("label", { class: "fa-net-field fa-site-add" }, h("span", {}, "Add a utility"), h("select", { "data-fk": "energy-site-add", on: { change: ev => { const kind = ev.target.value; if (kind) save(s => L.addUtility(s, kind, { assumptions, t: p.t }).settings, "add"); } } }, h("option", { value: "" }, "Choose"), ...L.KINDS.map(([k, name]) => h("option", { value: k }, name))));

  // ---- gas and electricity: one price for this page and the Cost page
  const energy = kind => {
    const now = p.prices?.utilities?.[kind] ?? op?.utilities?.[kind] ?? null, name = kind === "fuel" ? "Gas" : "Electricity", fk = `energy-site-${kind}`, own = now && !now.suggested, file = p.prices?.utilities?.[kind] != null, typing = S.way[kind] === "own" || own, unit = own ? `${now.currency}|${now.per}` : "USD|MWh";
    const put = (entry, at, text) => calm(() => {
      try { const cost = setRun(p.get().cost, ["utilities", kind], entry); L.siteOf({ settings: p.get().flowsheet.heatIntegration, cost, prices: p.prices }); delete S.way[kind]; S.wrong = null; p.set({ cost }, { canvas: false }); } catch (e) { if (!e.code) throw e; S.wrong = { at, text: say(e), typed: text }; }
      again();
    });
    if (file) return h("p", { class: "fa-in-hint" }, `${name}: from your file of private prices.`);
    return h("div", { class: "fa-net-field" }, h("label", { for: `${fk}-${p.uid}` }, `${name} price`), h("select", { id: `${fk}-${p.uid}`, "data-fk": fk, on: { change: ev => { const v = ev.target.value; if (v === "own") calm(() => { S.way[kind] = "own"; again(); }); else put(v ? { suggested: v } : null, fk); } } },
      h("option", { value: "", selected: !now && !typing }, "No price yet"), ...L.energyChoices(kind, now).map(c => h("option", { value: c.id, selected: !typing && now?.suggested === c.id }, c.text)), h("option", { value: "own", selected: !!typing }, "Your own price")),
    typing ? h("span", { class: "fa-site-two" }, input(`${fk}-own`, `Your own ${name.toLowerCase()} price`, own ? String(now.price) : "", (v, text) => { const [currency, per] = unit.split("|"); put(v == null ? null : { ...(own ? now : {}), price: v, per, currency, ...(own ? { low: undefined, high: undefined } : {}) }, `${fk}-own`, text); }, "is-num"),
      h("select", { "data-fk": `${fk}-unit`, "aria-label": `Unit of your own ${name.toLowerCase()} price`, disabled: !own, on: { change: ev => { const [currency, per] = ev.target.value.split("|"); put({ price: now.price, per, currency }, fk); } } }, ...[...new Set(["USD|MWh", "EUR|MWh", "USD|kWh", "EUR|kWh", "USD|GJ", "EUR|GJ", ...(kind === "fuel" ? ["USD|MMBtu"] : []), unit])].map(k => h("option", { value: k, selected: k === unit }, k.replace("USD|", "$/").replace("EUR|", "€/"))))) : null, wrongAt(fk), wrongAt(`${fk}-own`));
  };
  const asks = L.energyNeeded(settings), energies = asks.length ? h("div", { class: "fa-site-energy" }, ...asks.map(energy)) : null;

  // ---- beside today
  const c = L.compareRows(u, p.withDesign), side = table("Cost of heating and cooling", "energy-site-compare", [head("", "kW", null), ...c.heads.map(x => head(x, null))],
    [...c.rows.map(r => h("tr", {}, h("th", { scope: "row" }, r[0]), ...r.slice(1).map(x => num(x)))), h("tr", { class: "is-sum" }, h("th", { scope: "row" }, "Cost per year, $"), ...c.cost.map(x => num(x)))]);
  const open = L.unserved(u), lacks = L.missingWords(u), T = K => tShow(K).toFixed(1);
  return box(h("p", { class: "fa-site-line", role: "status", "data-fk": "energy-site-line" }, h("strong", {}, L.costLine(u))), main,
    open.length ? warning("", { title: `${open.length === 1 ? "One place has" : `${open.length} places have`} no utility that fits`, open: true, attrs: { role: "note", "data-fk": "energy-site-open" }, details: [h("ul", { class: "fa-run-notes" }, ...open.map(x => h("li", {}, x)))] }) : null,
    h("div", { class: "fa-site-energy" }, add, ...(energies ? [...energies.childNodes] : [])), wrongAt("add"), wrongAt("del"),
    side, lacks ? h("p", { class: "fa-cost-note", "data-fk": "energy-site-lacks" }, lacks) : null,
    h("div", { class: "fa-in-actions" }, back),
    fold("site", "How this is calculated", h("ul", { class: "fa-run-notes" }, ...[
      "The cheapest utility that is hot or cold enough comes first, as far as the temperatures allow; the next one takes the rest. The smallest temperature difference holds for utilities too.",
      ...(u.pinches.length ? [`Heat is also scarce where one utility takes over from the next: ${u.pinches.map(q => `${T(q.T_hot_K)} / ${T(q.T_cold_K)} ${tu}`).join(", ")} (gives / takes heat).`] : []),
      `"Today": every heater and cooler as it is, each with one utility for all its heat. "Least" is a limit from the temperatures, not a design.`,
      "Steam counts with its heat of condensation, water with its warming (IAPWS-IF97). \"% from gas\": the share of the gas's heat that reaches the steam.",
      "The starting pressures (20, 150 and 400 psig) and 85 % for a gas boiler are typical values of the US Department of Energy's steam tools. The coolants are those of the Cost page.",
      `${u.hours_per_year.toLocaleString("en-US")} hours a year, as on the Cost page. Dollars of ${u.year}.`, ...L.remarksOf(u)].map(x => h("li", {}, x)))));
}
