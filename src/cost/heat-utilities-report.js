/** The utilities of a plant (./heat-utilities.js) as rows for a screen, a file or a printed page, and as text for the command line and the assistant's tool. */
import { yearText } from "./operating.js";

const n = x => { const v = +Number(x).toPrecision(4); return (Object.is(v, -0) ? 0 : v).toLocaleString("en-US", { maximumFractionDigits: 6, useGrouping: false }); };
const C = T => (T - 273.15).toFixed(1);
export const COLUMNS = Object.freeze({ today: "today", one: "least, one utility each", least: "least, all utilities", design: "this design" });

/** "steam", "steam made by the plant", "gas or fuel", ... */
export const kindWords = l => (l.made ? "steam made by the plant" : l.utility === "fuel" ? "fired heater" : l.utility === "own fluid" ? (l.side === "hot" ? "hot fluid" : "cold fluid") : l.utility);
/** Its temperature as text; T writes one. "" where it is taken as hot enough for everything. */
export const levelT = (l, T = C) => (l.T_in_K == null ? "" : l.T_in_K === l.T_out_K ? T(l.T_in_K) : `${T(l.T_in_K)} to ${T(l.T_out_K)}`);
/** The cost of a column of the comparison; the known part when a price is missing or a duty is not served. */
export const columnCost = c => (c.cost_year != null ? yearText(c.cost_year) : c.known_cost_year !== 0 ? `${yearText(c.known_cost_year)} and what has no price` : "no price");
/** Why the cost of a column is not complete, or null. */
export const missingWords = u => (u.missing_prices.length ? `Missing for the cost: ${u.missing_prices.map(m => `${m.id}: ${m.lacks}`).join("; ")}.` : null);

const table = (rows, words = [0]) => { const w = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length))); return rows.map(r => r.map((v, i) => (words.includes(i) ? String(v).padEnd(w[i]) : String(v).padStart(w[i]))).join("  ").trimEnd()); };

export function heatUtilitiesText(u) {
  const keys = ["today", "one", "least", "design"].filter(k => u.compare[k]), open = keys.some(k => u.compare[k].not_served_kW > 0), all = u.levels.filter(l => keys.some(k => u.compare[k].by_level[l.id] > 0) || l.kW > 0);
  const lines = ["Least amount of each utility", ...table([["utility", "bar", "°C", "kW", "per hour", "per year"], ...u.levels.map(l => [l.id, l.P_kPa != null ? n(l.P_kPa / 100) : "", levelT(l), n(l.kW), l.amount ? `${n(l.amount.value)} ${l.amount.unit.replace("/h", "")}` : "", l.kW > 0 ? (l.cost_year == null ? "no price" : yearText(l.cost_year)) : ""])]),
    "", ...table([["kW", ...keys.map(k => COLUMNS[k])], ...all.map(l => [l.id, ...keys.map(k => n(u.compare[k].by_level[l.id] ?? 0))]), ...(open ? [["not served", ...keys.map(k => n(u.compare[k].not_served_kW))]] : []), ["per year", ...keys.map(k => columnCost(u.compare[k]))]])];
  lines.push("", `Prices as given, ${u.currency}, ${n(u.hours_per_year)} hours a year.`);
  if (u.pinches.length) lines.push(`New pinches made by the utilities: ${u.pinches.map(p => `${C(p.T_hot_K)} / ${C(p.T_cold_K)} °C`).join(", ")} (hot / cold side).`);
  const none = (u.today ?? []).filter(d => d.level == null);
  for (const d of none) lines.push(`${d.id}: ${d.level_why}`);
  if (u.missing_prices.length) lines.push(missingWords(u));
  return [...lines, ...u.notes].join("\n");
}
/** The text of a heat answer, with its utilities where it has any. */
export const addUtilities = (text, value) => (value.utilities ? `${text}\n${heatUtilitiesText(value.utilities)}\n` : text);
