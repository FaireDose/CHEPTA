/**
 * A cost estimate (cost.js) as text: a table for the terminal or a chat, a CSV file for a spreadsheet, and a short summary. Only words and rounding here.
 */
import { n0 } from "./textbook.js";
import { operatingSummary, operatingText } from "./operating-report.js";
import { againstMain } from "./words.js";

/** 1,234,567 → "1.2 million $", 63,289 → "63,000 $": two figures, three from 100 million on. More would promise too much. */
export function moneyText(x) {
  if (x == null) return "–";
  if (x >= 1e6) return `${x >= 1e8 ? Math.round(x / 1e6).toLocaleString("en-US") : (x / 1e6).toFixed(1)} million $`;
  const r = x > 0 ? Number(x.toPrecision(2)) : 0;
  return r >= 1e6 ? "1.0 million $" : `${r.toLocaleString("en-US")} $`;
}
export function rangeText(r) {
  if (!r) return "–";
  const [a, b] = r.map(moneyText), same = /million/.test(a) === /million/.test(b);
  return `${same ? a.replace(/( million)? \$$/, "") : a} to ${b}`;      // "5.8 to 13.0 million $", "320,000 $ to 1.5 million $"
}
const percent = x => `${Math.round(100 * x)} %`;

const S = {
  pump: s => [[s.flow_m3_h, "m³/h"], [s.shaft_kW, "kW"]], compressor: s => [[s.shaft_kW, "kW"], [s.p_out_bar_abs, "bar abs."]], blower: s => [[s.flow_m3_h, "m³/h"]], turbine: s => [[s.shaft_kW, "kW"]], motor: s => [[s.shaft_kW, "kW"]],
  "heat exchanger": s => [[s.area_m2, "m²"]], condenser: s => [[s.area_m2, "m²"]], "kettle reboiler": s => [[s.area_m2, "m²"]], "fired heater": s => [[s.duty_kW, "kW"]],
  "tray column": s => [[s.diameter_m, "m wide"], [s.height_m, "m high"], [s.trays, "trays"]], "packed column": s => [[s.diameter_m, "m wide"], [s.height_m, "m high"], [s.packing_m3, "m³ packing"]],
  drum: s => [[s.volume_m3, "m³"]], "reactor vessel": s => [[s.volume_m3, "m³"]], "tubular reactor": s => [[s.area_m2, "m² inside the tubes"]], "stirred tank": s => [[s.volume_m3, "m³"], [s.mixer_kW, "kW mixer"]], "storage tank": s => [[s.volume_m3, "m³"]], membrane: s => [[s.area_m2, "m²"]],
};
const UNITS = { width_in: "inches wide", length_m: "m long", solids_t_h: "t/h", solids_t_d: "t/day", area_m2: "m²", width_m: "m wide", cake_m3: "m³ of cake", feed_m3_h: "m³/h", cooling_kW: "kW of cold", gas_m3_h: "m³/h", steam_t_h: "t/h of steam", shaft_kW: "kW", power_kW: "kW" };
/** The size of a machine in a few words, "108 m²"; "" when none is known. */
export function sizeText(m) {
  const s = m.size ?? {}, pairs = S[m.kind] ? S[m.kind](s) : s.value != null ? [[s.value, s.unit ?? ""]] : Object.entries(s).map(([k, v]) => [v, UNITS[k] ?? k]);
  return pairs.filter(([v]) => typeof v === "number").map(([v, u]) => `${n0(v)} ${u}`.trim()).join(", ");
}
const what = m => (m.kind === "other" ? m.name ?? m.kind : m.kind), units = m => `${m.number}${m.spare ? ` + ${m.spare}` : ""}`;
const priceOf = m => (m.status === "inside" ? "in " + m.inside.join(", ") : m.in_total ? moneyText(m.in_total.price) : "no price");

/** The one factor for the whole plant, in a line of its own: "140,000 $ with one factor for the whole plant (fluids, existing site), 1 % higher." */
export const checkText = c => { const k = c.installed.check; return `${k.text} with one factor for the whole plant (${c.phase}, ${c.site} site), ${againstMain(k.against_main)}.${k.note ? ` ${k.note}` : ""}`; };

/** Total, range, labels, what is missing and the five largest machines: an object with the same as lines of text. */
export function costSummary(c) {
  const byId = new Map(c.machines.map(m => [m.id, m]));
  const s = {
    chepta_cost_summary: 1, basis: `US dollars of ${c.year}, US price level, machines at the factory gate, not installed`,
    total: { price: c.total.price, range: c.total.range, at_least: c.total.at_least, text: c.total.text, range_text: c.total.range_text },
    installed: c.installed && { by_type: { price: c.installed.by_type.price, range: c.installed.by_type.range, text: c.installed.by_type.text, range_text: c.installed.by_type.range_text }, check: c.installed.check },
    ...(c.as_drawn ? { reactors_as_drawn: { price: c.as_drawn.total.price, range: c.as_drawn.total.range, text: c.as_drawn.total.text } } : {}),
    labels: c.labels, machines: c.machines.length, missing: c.missing.map(m => ({ id: m.id, kind: m.name ?? m.kind, reason: m.reason, give: m.give.text, fields: m.give.fields })),
    largest: c.largest.map(id => { const m = byId.get(id); return { id, kind: what(m), size: m.size_text, price: m.in_total.price, range: m.in_total.range, share: m.in_total.share, label: m.label, text: moneyText(m.in_total.price) }; }),
    first_plant: c.first_plant, beside: c.beside, warnings: c.warnings, ...(c.operating ? { operating: operatingSummary(c.operating) } : {}),
  };
  const used = Object.entries(c.labels).filter(([, l]) => l.machines);
  s.text = [
    `Equipment: ${s.total.text}${s.total.range_text ? `, range ${s.total.range_text}` : ""} (${s.basis}).`,
    ...(c.as_drawn ? [`With the reactors as drawn, not of the usual size: ${c.as_drawn.total.text}, range ${c.as_drawn.total.range_text}.`] : []),
    ...(c.installed ? [`Installed plant: ${s.installed.by_type.text}, range ${s.installed.by_type.range_text}, by a factor for each type of machine, without working capital.`, `Check: ${checkText(c)}`, c.beside.text, c.first_plant.text] : []),
    ...(used.length ? [`What it rests on: ${used.map(([k, l]) => `${k === "user" ? "your own prices" : k} ${percent(l.share)} of the money (${l.machines})`).join(", ")}.`] : []),
    ...(s.largest.length ? [`Largest: ${s.largest.map(m => `${m.id} ${m.text} (${m.kind}, ${m.size}, ${m.label})`).join("; ")}.`] : []),
    s.missing.length ? `Without a price, not counted: ${s.missing.map(m => `${m.id} (${m.kind})`).join(", ")}. The total is a least value; do not compare routes with it.` : c.machines.length ? "Every machine has a price." : "The flowsheet has no machine.",
    ...(s.operating ? [s.operating.text] : []),
  ].join("\n");
  return s;
}

/** Columns filled with spaces; `right`: the columns with numbers. */
function table(head, rows, right = []) {
  const width = head.map((h, i) => Math.max(h.length, ...rows.map(r => r[i].length))), line = r => r.map((v, i) => (right.includes(i) ? v.padStart(width[i]) : v.padEnd(width[i]))).join("  ").trimEnd();
  return [line(head), width.map(w => "-".repeat(w)).join("  "), ...rows.map(line)].join("\n");
}

/** The estimate as a text table with everything a reader must know beside the numbers. */
export function costText(c) {
  const { operating, ...only } = c, s = costSummary(only), out = operating ? [`RUNNING THE PLANT\n\n${operatingText(operating).trimEnd()}`, "THE MACHINES"] : [];
  if (c.machines.length) out.push(table(["Machine", "What", "Size", "Material", "Units", "Price", "Range", "Label"], c.machines.map(m => [m.id, what(m), m.size_text || "–", m.material ? m.material + (m.material_assumed ? " *" : "") : "–", units(m), priceOf(m), m.in_total ? rangeText(m.in_total.range) : "–", m.status === "priced" ? `${m.label}${m.size_label && m.size_label !== m.label ? `, size ${m.size_label}` : ""}` : m.status === "inside" ? "inside" : m.status]), [5]));
  if (c.machines.some(m => m.material_assumed)) out.push("* a proposal, not your choice: please confirm it. Units: working + standing by; the price is for all of them.");
  out.push(s.text);
  if (c.missing.length) out.push(`To complete it:\n${c.missing.map(m => `- ${m.id}: ${m.reason.replace(/\.?$/, ".")}${/\bgive\b/i.test(m.reason) ? "" : ` ${m.give.text}`}`).join("\n")}`);
  if (c.warnings.length) out.push(`Please note:\n${c.warnings.map(w => `- ${w.message.charAt(0).toUpperCase()}${w.message.slice(1).replace(/\.?$/, ".")}`).join("\n")}`);
  if (c.machines.length) out.push(`What stands beside the process:\n${c.beside.items.map(i => `- ${i.name}: ${i.state}. ${i.how.charAt(0).toUpperCase()}${i.how.slice(1).replace(/\.?$/, ".")}`).join("\n")}`);
  out.push("tested: the rule passed on real prices. provisional: it passed on few. rough: no test passed, for the price or for the size, only how large the item is. An estimate, not an offer.");
  return `${out.join("\n\n")}\n`;
}

const CSV = [["id", m => m.id], ["block", m => m.block ?? ""], ["part", m => m.part ?? ""], ["kind", what], ["size", m => m.size_text], ["design_pressure", m => m.pressure_text], ["design_pressure_bar", m => (m.vacuum && !(m.pressure_bar > 0) ? null : m.pressure_bar)], ["vacuum", m => (m.vacuum ? "yes" : "no")], ["material", m => m.material ?? ""], ["material_is_a_proposal", m => (m.material_assumed ? "yes" : "no")],
  ["working", m => m.number], ["spare", m => m.spare], ["status", m => m.status], ["label", m => m.label ?? ""], ["size_label", m => m.size_label ?? ""], ["price_USD_2025", m => m.in_total && Math.round(m.in_total.price)], ["low_USD_2025", m => m.in_total && Math.round(m.in_total.range[0])], ["high_USD_2025", m => m.in_total && Math.round(m.in_total.range[1])],
  ["range_rests_on", m => m.range_rests_on ?? ""], ["includes", m => m.includes ?? ""], ["installation_factor", m => m.installed?.factor], ["installed_USD_2025", m => m.installed && Math.round(m.installed.price)], ["textbook_USD_2025", m => m.second_opinion?.price_each && Math.round(m.second_opinion.price_each * m.units)],
  ["reason", m => m.reason ?? (m.inside ? `in the price of ${m.inside.join(", ")}` : "")], ["to_give", m => m.give?.text ?? ""], ["assumptions", m => m.assumptions.join(" ")]];
/** One line for each machine, comma separated (RFC 4180). A text that a spreadsheet would read as a formula gets an apostrophe before it. */
export function costCsv(c) {
  const cell = v => { if (v == null) return ""; if (typeof v === "number") return String(+v.toPrecision(12)); const t = /^[=+\-@\t]/.test(v) ? `'${v}` : v; return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return `${[CSV.map(([k]) => k), ...c.machines.map(m => CSV.map(([, f]) => cell(f(m))))].map(r => r.join(",")).join("\r\n")}\r\n`;
}
