/**
 * The operating cost (operating.js) as text for a terminal or a chat, as a CSV file, and as a short summary. Only words and rounding here.
 */
import { GROUPS, perKgText, yearText } from "./operating.js";
import { RANGE_SOURCES } from "./matters.js";
import { sig } from "./sizes.js";

const TITLE = { "raw materials": "Raw materials", waste: "Waste", "by-products": "By-products", "leaves without a price": "Leaves, no price", utilities: "Utilities", labour: "Labour", "plant upkeep": "Upkeep of the plant", "replaced parts": "Replaced parts", capital: "The plant itself" };
const signed = x => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(Math.abs(x) < 9.95 ? 1 : 0)} %`;
/** "−13 % to +19 %": what the low and the high value do to the cost. */
export const effectText = m => `${signed(m.low.percent)} to ${signed(m.high.percent)}`;
/** Why these two values: the reason, and the study they come from. */
export const reasonText = m => `${m.reason}${m.source ? ` (${RANGE_SOURCES[m.source].short})` : ""}`;
/** Everything drawn has a price: what a drawing usually does not show. */
export const usuallyMissing = o => `Every stream, utility and machine of the drawing has a price. Usually still missing: storage, spare pumps, control, electrical supply and buildings${o.owner.share > 0 ? "" : "; the owner's costs"}${o.replaced ? "" : "; catalyst and other parts that are replaced"}.`;
/** How the size of the plant is counted, and what that does not see. */
export const sizeRule = o => `Size of the plant: the plant cost grows with the size to the power ${o.size_exponents.plant}, the people to the power ${o.size_exponents.labour}. This holds near the drawn size. It does not see a machine that is no longer built that large, or a second one beside it. To know, draw the other size.`;
const percent = x => `${Math.round(100 * x)} %`, upper = t => t.charAt(0).toUpperCase() + t.slice(1);
/** The limits of the answer in one sentence: of the simple method, or of the calculation with tax and building time. */
export const limitsText = o => `US dollars of 2025. ${o.after_tax ? `The first cost per kg is the simple one, without income tax, land and start-up losses. ${o.after_tax.note}` : "Without income tax, land, start-up losses and the head office."}`;
const amount = l => (l.amount ? `${sig(l.amount.value)} ${l.amount.unit.replace("kWh/h", "kW")}` : "");

const FROM = { report: "R. Davis et al. 2013, NREL" };
/** A value of the method with tax: shares in percent, a list as "8 %, 60 %, 32 %". */
const assumedText = x => { const share = x.unit.startsWith("share") || x.unit === "per year", one = v => (share ? `${sig(100 * v)} %` : sig(v)); return `${[x.value].flat().map(one).join(", ")}${share ? x.unit.replace(/^share|^per year/, "") : ` ${x.unit}`}`; };

/** The answer first: the cost per kg, then what is missing, then where the money goes. */
export function operatingSummary(o) {
  const text = [
    o.cost_per_kg ? `Cost of ${o.product.name}: ${o.cost_per_kg.text} (range ${o.cost_per_kg.range_text}).` : `No cost per kg: ${!o.product ? "the main product is not known" : "nothing has a price yet"}.`,
    ...(o.after_tax?.cost_per_kg ? [`With tax and building time: ${o.after_tax.cost_per_kg.text} (range ${o.after_tax.cost_per_kg.range_text}).`] : []),
    o.missing.length ? `Not complete, ${o.missing.length} ${o.missing.length > 1 ? "things are" : "thing is"} missing: ${o.missing.map(m => (m.id == null ? m.what : m.what === "price" ? `price of ${m.id}` : m.what === "labour" ? "labour" : `${m.what} ${m.id}`)).join(", ")}. Do not compare routes with this number.` : usuallyMissing(o),
    ...(o.lines.some(l => l.cost_year != null) ? [`In a year of ${sig(o.hours_per_year)} hours: ${o.year_total.text}${o.product ? ` for ${sig(o.product.t_year)} t` : ""}: ${GROUPS.filter(g => o.groups[g]).map(g => `${g === "capital" ? "the plant" : g} ${yearText(o.groups[g])}`).join(", ")}.`] : []),
    ...(o.profit ? [o.profit.text] : []),
    ...(o.after_tax?.profit ? [o.after_tax.profit.text] : []),
    ...(o.euro ? [o.euro.text] : []),
    ...(o.matters.length ? [`Matters most${o.after_tax ? " (the simple cost)" : ""}: ${o.matters.slice(0, 3).map(m => `${m.what}: cost ${effectText(m)}`).join("; ")}.`] : []),
  ].join("\n");
  return { chepta_operating_summary: 1, cost_per_kg: o.cost_per_kg, year_total: o.year_total, groups: o.groups, product: o.product, complete: o.complete, missing: o.missing, profit: o.profit, ...(o.after_tax ? { after_tax: Object.fromEntries(["method", "country", "cost_per_kg", "steps", "profit", "note", "notes", "left_out"].map(k => [k, o.after_tax[k]])) } : {}), matters: o.matters, warnings: o.warnings, text };
}

function table(head, rows, right) {
  const width = head.map((h, i) => Math.max(h.length, ...rows.map(r => r[i].length))), line = r => r.map((v, i) => (right.includes(i) ? v.padStart(width[i]) : v.padEnd(width[i]))).join("  ").trimEnd();
  return [line(head), width.map(w => "-".repeat(w)).join("  "), ...rows.map(line)].join("\n");
}

export function operatingText(o) {
  const out = [operatingSummary(o).text], rows = [];
  if (o.missing.length) out.push(`To complete it:\n${o.missing.map(m => `- ${m.text} Give: ${m.give}.`).join("\n")}`);
  for (const g of GROUPS) {
    const own = o.lines.filter(l => l.group === g);
    own.forEach((l, k) => rows.push([k ? "" : TITLE[g], l.name, amount(l), l.price?.text ?? (l.status === "no price" ? "no price" : ""), l.cost_year == null ? "–" : yearText(l.cost_year), l.per_kg == null ? "–" : perKgText(l.per_kg), l.share == null ? "–" : percent(l.share)]));
  }
  if (rows.length) out.push(table(["", "What", "Amount", "Price", "A year", "Per kg", "Share"], rows, [2, 3, 4, 5, 6]));
  if (o.capital) out.push(`The plant: ${yearText(o.capital.price)} installed (range ${yearText(o.capital.range[0])} to ${yearText(o.capital.range[1])}), from ${o.capital.from}.${o.check ? ` Check: ${o.check.text}.` : ""}`);
  out.push(o.owner.text);
  const a = o.after_tax;
  if (a?.steps.length) out.push(`What tax and building time add, one after the other:\n${table(["", "Per kg", "Adds"], a.steps.map(x => [x.text, perKgText(x.per_kg), x.adds == null ? "" : perKgText(x.adds)]), [1, 2])}\nWritten off for the tax: ${a.depreciation}.`);
  const felt = o.matters.filter(m => Math.abs(m.percent) >= 0.05);
  if (felt.length) out.push(`What the ${a ? "simple " : ""}cost${o.product ? " per kg" : " of a year"} does when one thing goes from its low to its high value:\n${table(["What changes", "The cost", "Why these values"], felt.map(m => [m.what, effectText(m), reasonText(m)]), [])}${felt.some(m => m.key === "size") ? `\n${sizeRule(o)}` : ""}`);
  const theirs = o.assumptions.filter(a => !a.yours);
  if (theirs.length) out.push(`Taken by CHEPTA, not by you (${theirs[0].source}; change any of them):\n${theirs.map(a => `- ${a.text}: ${a.unit.startsWith("share") || a.unit === "per year" ? `${sig(100 * a.value)} %${a.unit.startsWith("share") ? a.unit.slice(5) : ""}` : sig(a.value)}`).join("\n")}`);
  const more = (a?.assumptions ?? []).filter(x => !x.yours);
  if (more.length) out.push(`Taken by CHEPTA for tax and building time (${FROM.report}, unless named; change any of them):\n${more.map(x => `- ${x.text}: ${assumedText(x)}${x.source === FROM.report ? "" : ` (${x.source})`}`).join("\n")}`);
  if (a?.notes.length) out.push(`Germany in place of the United States:\n${a.notes.map(x => `- ${x}`).join("\n")}${a.country_sources.length ? `\nSources for Germany:\n${a.country_sources.map(s => `- ${o.sources[s].citation}. ${o.sources[s].link}`).join("\n")}` : ""}`);
  const said = [...o.warnings.map(w => w.message), ...o.notes, ...o.lines.filter(l => l.price?.suggested).map(l => `${l.name}: ${l.price.text}, ${l.price.how}.`)];
  if (said.length) out.push(`Please note:\n${said.map(t => `- ${upper(t)}`).join("\n")}`);
  out.push(`${limitsText(o)} An estimate for comparing ideas, not a budget.`);
  return `${out.join("\n\n")}\n`;
}

const CSV = [["group", l => l.group], ["id", l => l.id], ["what", l => l.name], ["status", l => l.status], ["amount_per_hour", l => l.amount?.value], ["amount_unit", l => l.amount?.unit], ["price", l => l.price?.text], ["cost_USD_per_year", l => l.cost_year], ["low_USD_per_year", l => l.range?.[0]], ["high_USD_per_year", l => l.range?.[1]], ["USD_per_kg_product", l => l.per_kg], ["share", l => l.share], ["how", l => l.how ?? l.price?.how]];
/** The money of every year at the cost per kg after tax; year 0 is the last year of building. */
export const YEARS = [["year", y => y.year], ["product_kg", y => y.kg], ["sales_USD", y => y.sales], ["by_products_USD", y => y.income], ["running_cost_USD", y => y.cost], ["written_off_USD", y => y.written], ["loan_interest_USD", y => y.interest], ["taxable_profit_USD", y => y.taxed], ["income_tax_USD", y => y.tax], ["loan_payment_USD", y => y.loan], ["left_USD", y => y.flow]];
/** One line for each cost, comma separated (RFC 4180); a text that a spreadsheet would read as a formula gets an apostrophe before it. */
export function operatingCsv(o) {
  const cell = v => { if (v == null) return ""; if (typeof v === "number") return String(+v.toPrecision(12)); const t = /^[=+\-@\t]/.test(v) ? `'${v}` : v; return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const rows = [CSV.map(([k]) => k), ...o.lines.map(l => CSV.map(([, f]) => cell(f(l))))], a = o.after_tax, put = (...v) => rows.push(v.map(cell));
  if (a?.cost_per_kg) {
    rows.push([]); put("with tax and building time", "USD_per_kg_product", "adds_USD_per_kg"); for (const s of a.steps) put(s.text, s.per_kg, s.adds);
    put("range, low", a.cost_per_kg.range[0]); put("range, high", a.cost_per_kg.range[1]); put(a.note);
    rows.push([]); put(...YEARS.map(([k]) => k)); for (const y of a.years) put(...YEARS.map(([, f]) => f(y)));
  }
  return `${rows.map(r => r.join(",")).join("\r\n")}\r\n`;
}
