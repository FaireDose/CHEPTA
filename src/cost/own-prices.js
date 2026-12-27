/**
 * The user's own prices (docs/models/cost.md, "Your own price file"; the maintainer, 2026-12-26). A simple table read on the user's side, CSV or JSON:
 *
 *   equipment, size, unit, material, max. pressure in bar, price, currency, year, includes
 *
 *   readOwnPrices(text or rows) → { rows, errors: [{ row, column, message }], remarks }
 *   ownPriceFor(machine, own)   → { price_each, rows, ... } or { price_each: null, reason }
 *
 * CHEPTA takes the two rows of the same equipment, unit, material and "includes", with enough pressure, whose sizes enclose the wanted size, and goes
 * between them on a straight line of the logarithms. Nothing that fits: no price, no guess, never beyond the sizes. Nothing of the file is stored.
 */
import DATA from "../data/cost.json" with { type: "json" };
import { fail } from "../util/errors.js";
import { n0 } from "./textbook.js";

const RATE = DATA.usd_per_eur.annual_mean;
const firstYear = { USD: 1996, EUR: 2010 };

/** One price in USD of 2025. A price in euros first moves with the European index of its kind, then changes currency (section 6). `series`: [US, European]. */
export function toBaseYear({ price, currency, year }, series, who) {
  const bad = checkMoney({ price, currency, year });
  if (bad) throw fail("BAD_INPUT", `${who}: ${bad.message}`);
  const cur = String(currency).trim().toUpperCase(), y = Math.min(year, DATA.year), means = DATA.index[series[cur === "EUR" ? 1 : 0]].annual_mean;
  const usd = price * means[DATA.year] / means[y] * (cur === "EUR" ? RATE[DATA.year] : 1), remarks = [];
  if (year > DATA.year) remarks.push(`a price of ${year} is not moved: the index ends in ${DATA.year}`);
  else if (year < DATA.year) remarks.push(`moved from ${year} to ${DATA.year} with the price index "${DATA.index[series[cur === "EUR" ? 1 : 0]].title}", × ${n0(means[DATA.year] / means[y])}`);
  if (cur === "EUR") remarks.push(`1 euro = ${RATE[DATA.year]} $, the mean of ${DATA.year}`);
  return { price: usd, remarks, index: series[cur === "EUR" ? 1 : 0] };
}

/** What is wrong with a price of the user, { column, message }, or null. */
export function checkMoney({ price, currency, year }) {
  if (!(typeof price === "number" && Number.isFinite(price) && price > 0)) return { column: "price", message: `the price must be a number above zero (got ${JSON.stringify(price)})` };
  const cur = String(currency ?? "").trim().toUpperCase();
  if (!firstYear[cur]) return { column: "currency", message: `the currency must be USD or EUR (got ${JSON.stringify(currency ?? "")})` };
  if (!(Number.isInteger(year) && year <= 2099)) return { column: "year", message: `the year must be a whole number such as 2024 (got ${JSON.stringify(year)})` };
  if (year < firstYear[cur]) return { column: "year", message: `a price in ${cur} can be moved to ${DATA.year} only from ${firstYear[cur]} on (got ${year})` };
  return null;
}

/* ------------------------------------------------------------------ reading the file */

const COLUMNS = ["equipment", "size", "unit", "material", "max_pressure_bar", "price", "currency", "year", "includes"];
const PRINT = { max_pressure_bar: "max. pressure in bar" }, print = c => PRINT[c] ?? c;
const key = h => {
  const k = String(h).toLowerCase().replace(/[^a-z]/g, "");
  return /^(max(imum)?)?pressure(in)?(bar)?$/.test(k) ? "max_pressure_bar" : COLUMNS.find(c => c === k) ?? null;
};
const plain = s => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const unitName = u => plain(u).replace(/²|\^2/g, "2").replace(/³|\^3/g, "3").replace(/\s/g, "").replace(/\/hr$/, "/h");
const steelName = s => plain(s) === "not given" ? "" : ({ "stainless steel": "stainless", "carbon steel shell, stainless tubes": "carbon steel, stainless tubes" })[plain(s)] ?? plain(s);

/** CSV text into [{ line, cells }]; quotes as in RFC 4180, the delimiter (comma, semicolon or tab) read from the first line. */
function parseCsv(text) {
  const first = text.split(/\r?\n/).find(l => l.trim()) ?? "", bare = first.replace(/"[^"]*"/g, ""), delimiter = [";", "\t", ","].find(d => bare.includes(d)) ?? ",";
  const out = [];
  let cells = [], cell = "", quoted = false, line = 1, start = 1, was = false;
  const endCell = () => { cells.push(was ? cell : cell.trim()); cell = ""; was = false; };
  const endRow = () => { endCell(); if (cells.some(c => c.trim())) out.push({ line: start, cells }); cells = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false;
      else { if (ch === "\n") line++; cell += ch; }
    } else if (ch === '"' && !cell.trim()) { quoted = true; was = true; cell = ""; }
    else if (ch === delimiter) endCell();
    else if (ch === "\n") { endRow(); line++; start = line; }
    else if (ch !== "\r" && !(was && /\s/.test(ch))) cell += ch;
  }
  if (quoted) return { out, delimiter, open: start };
  endRow();
  return { out, delimiter };
}

/** A number as written. `comma`: a comma is the decimal mark (files with semicolons). A thousands mark is refused, because 20.000 and 20,000 mean different things in different places. */
function toNumber(v, comma, money) {
  if (typeof v === "number") return { value: v };
  const s = String(v ?? "").trim();
  if (!s) return { empty: true };
  if (money ? /^[1-9]\d{0,2}([.,' ]\d{3})+$/.test(s) : /^[1-9]\d{0,2}([.,' ]\d{3}){2,}$/.test(s)) return { error: `write ${s} without a thousands mark: ${s.replace(/[^\d]/g, "")}` };
  const t = comma ? s.replace(",", ".") : s;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return { error: `${JSON.stringify(s)} is not a number` };
  return { value: Number(t) };
}

/**
 * Read a table of the user's prices: CSV text, JSON text, or an array of rows (or { prices: [...] }). Rows with an error are left out and named in
 * `errors` with their number: the line of a CSV file (the first line, with the names of the columns, is 1), the place in a JSON list from 1.
 */
export function readOwnPrices(input) {
  const errors = [], remarks = [], rows = [], bad = (row, column, message) => errors.push({ row, column: column && print(column), message: `${row == null ? "The file" : `Row ${row}`}${column ? `, column "${print(column)}"` : ""}: ${message}` });
  const done = () => ({ rows, errors, remarks });
  let raw = [], comma = false;
  if (typeof input === "string" && !/^\s*[[{]/.test(input.replace(/^\uFEFF/, ""))) {
    const { out, delimiter, open } = parseCsv(input.replace(/^\uFEFF/, ""));
    if (open != null) { bad(open, null, "a quotation mark is opened and never closed"); return done(); }
    if (!out.length) { bad(null, null, "it is empty"); return done(); }
    comma = delimiter === ";";
    const head = out[0].cells.map(key);
    const lost = COLUMNS.filter(c => !head.includes(c));
    if (lost.length) { bad(out[0].line, null, `the first line must name the columns ${COLUMNS.map(print).join(", ")}; missing: ${lost.map(print).join(", ")}`); return done(); }
    if (new Set(head.filter(Boolean)).size < head.filter(Boolean).length) { bad(out[0].line, null, "a column stands there twice"); return done(); }
    out[0].cells.forEach((c, i) => { if (!head[i] && c.trim()) remarks.push(`column "${c.trim()}" is not used`); });
    for (const { line, cells } of out.slice(1)) {
      if (cells.length > head.length) { bad(line, null, `it has ${cells.length} fields, the first line has ${head.length}: put a text with the separator in quotation marks`); continue; }
      raw.push([line, Object.fromEntries(head.map((h, i) => [h, cells[i]]).filter(([h]) => h))]);
    }
  } else {
    let list = input;
    if (typeof input === "string") try { list = JSON.parse(input.replace(/^\uFEFF/, "")); } catch (e) { bad(null, null, `it is not valid JSON (${e.message})`); return done(); }
    if (list && !Array.isArray(list) && Array.isArray(list.prices)) list = list.prices;
    if (!Array.isArray(list)) { bad(null, null, "give CSV text, or a JSON list of rows"); return done(); }
    raw = list.map((r, i) => [i + 1, r]);
  }
  for (const [n, r] of raw) {
    if (r == null || typeof r !== "object" || Array.isArray(r)) { bad(n, null, "it must be an object with the names of the columns"); continue; }
    const v = {}, before = errors.length;
    for (const [k, x] of Object.entries(r)) { const c = key(k); if (c) v[c] = x; }
    const number = (c, optional) => {
      const q = toNumber(v[c], comma, c === "price");
      if (q.error) { bad(n, c, q.error); return NaN; }
      if (q.empty) { if (!optional) bad(n, c, "it is empty"); return null; }
      return q.value;
    };
    for (const c of ["equipment", "unit"]) if (!String(v[c] ?? "").trim()) bad(n, c, "it is empty");
    const size = number("size"), pressure = number("max_pressure_bar", true), price = number("price"), year = number("year");
    if (size != null && size <= 0) bad(n, "size", `it must be above zero (got ${size})`);
    if (pressure != null && pressure < 0) bad(n, "max_pressure_bar", `it must not be negative (got ${pressure})`);
    if (errors.length === before) { const m = checkMoney({ price, currency: v.currency, year }); if (m) bad(n, m.column, m.message); }
    if (errors.length > before) continue;
    const row = { row: n, equipment: plain(v.equipment), size, unit: unitName(v.unit), material: steelName(v.material), max_pressure_bar: pressure, price, currency: String(v.currency).trim().toUpperCase(), year, includes: String(v.includes ?? "").trim() };
    if (!UNITS[row.equipment] && !DATA.items[row.equipment.replace(/ /g, "-")]) remarks.push(`row ${n}: "${row.equipment}" is none of CHEPTA's kinds (${Object.keys(UNITS).join(", ")}); it serves only a machine of kind "other" with this name`);
    else if (UNITS[row.equipment] && !UNITS[row.equipment][row.unit]) remarks.push(`row ${n}: for "${row.equipment}" the unit is ${Object.keys(UNITS[row.equipment]).join(" or ")}; "${row.unit}" fits no machine`);
    rows.push(row);
  }
  return done();
}

/* ------------------------------------------------------------------ the price of one machine from the file */

const field = name => s => s[name], shellVolume = s => s.diameter_m > 0 && s.height_m > 0 ? Math.PI / 4 * s.diameter_m ** 2 * s.height_m : undefined;
/** For each kind the units a file may use and the size of the machine they are compared with. */
const UNITS = {
  pump: { "m3/h": field("flow_m3_h"), kw: field("shaft_kW") }, compressor: { kw: field("shaft_kW"), "m3/h": field("flow_m3_h") }, blower: { "m3/h": field("flow_m3_h"), kw: field("shaft_kW") },
  turbine: { kw: field("shaft_kW") }, motor: { kw: field("shaft_kW") }, "heat exchanger": { m2: field("area_m2") }, condenser: { m2: field("area_m2") }, "kettle reboiler": { m2: field("area_m2") },
  "fired heater": { kw: field("duty_kW"), mw: s => s.duty_kW / 1000 }, "tray column": { m3: shellVolume, m: field("diameter_m") }, "packed column": { m3: shellVolume, m: field("diameter_m") },
  drum: { m3: field("volume_m3") }, "reactor vessel": { m3: field("volume_m3") }, "tubular reactor": { m2: field("area_m2"), m3: field("volume_m3") }, "stirred tank": { m3: field("volume_m3") }, "storage tank": { m3: field("volume_m3") }, membrane: { m2: field("area_m2") },
};
const itemUnits = k => k === "air-compressor" ? UNITS.compressor : k === "belt-conveyor" ? { m2: s => s.width_in * 0.0254 * s.length_m } : DATA.items[k] ? { [DATA.items[k].unit]: field(DATA.items[k].size) } : {};
const NO_STEEL = ["motor", "turbine", "compressor", "blower", "fired heater", "membrane", "other"];   // an empty material in the file is enough

export function ownPriceFor(m, own, series) {
  const read = Array.isArray(own) ? readOwnPrices(own) : own;
  if (read !== own && read.errors.length) throw fail("BAD_INPUT", `own_prices: ${read.errors.map(e => e.message).join(" | ")}`);
  const rows = read.rows, no = why => ({ price_each: null, reason: `no price in your file: ${why}` });
  if (!rows) throw fail("BAD_INPUT", "own_prices: give what readOwnPrices returned.");
  const s = m.size ?? {}, name = m.kind === "other" ? plain(m.name ?? m.item_kind) : m.kind, kindName = plain(m.item_kind).replace(/-/g, " ");
  const mine = rows.filter(r => r.equipment === name || (kindName && r.equipment.replace(/-/g, " ") === kindName));
  if (!mine.length) return no(`no row for "${name}"`);
  if (m.vacuum) return no("the file does not say whether a machine holds a vacuum");
  const steel = steelName(m.material), sameSteel = mine.filter(r => r.material === steel || (!r.material && NO_STEEL.includes(m.kind)));
  if (!sameSteel.length) return no(`no row for "${name}" in ${m.material ? `"${m.material}"` : "a material that is not stated"}`);
  const bars = [m.pressure_bar, s.p_shell_bar, s.p_tube_bar].filter(Number.isFinite), bar = bars.length ? Math.max(...bars) : null;
  const strong = sameSteel.filter(r => bar == null || bar <= 0 || (r.max_pressure_bar != null && r.max_pressure_bar >= bar));
  if (!strong.length) return no(`no row is good for ${n0(bar)} bar`);
  const wanted = m.own_includes == null ? strong : strong.filter(r => plain(r.includes) === plain(m.own_includes));
  if (!wanted.length) return no(`no row includes "${m.own_includes}"`);
  const sizes = m.kind === "other" ? (s.unit ? { [unitName(s.unit)]: field("value") } : itemUnits(m.item_kind)) : UNITS[m.kind], groups = new Map(), found = [], why = [];
  for (const r of wanted) { const k = `${r.unit}|${plain(r.includes)}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
  for (const g of groups.values()) {
    const { unit, includes } = g[0], size = sizes[unit]?.(s);
    if (!(size > 0)) { why.push(`the machine has no size in ${unit}`); continue; }
    // the same size twice: the row with the least pressure that is enough, then the youngest
    const order = (a, b) => (a.max_pressure_bar ?? 0) - (b.max_pressure_bar ?? 0) || b.year - a.year || a.row - b.row;
    const near = (list, pick) => { const z = pick(...list.map(r => r.size)); return list.filter(r => r.size === z).sort(order)[0]; };
    const same = r => Math.abs(r.size / size - 1) < 1e-9, below = g.filter(r => r.size <= size || same(r)), above = g.filter(r => r.size >= size || same(r));
    if (!below.length || !above.length) { why.push(`${n0(size)} ${unit} is outside the sizes of the file (${n0(Math.min(...g.map(r => r.size)))} to ${n0(Math.max(...g.map(r => r.size)))} ${unit}${includes && `, ${includes}`})`); continue; }
    const a = near(below, Math.max), b = near(above, Math.min), used = a === b || same(a) ? [a] : same(b) ? [b] : [a, b], now = used.map(r => toBaseYear(r, series, `Row ${r.row}`));
    const price = used.length === 1 ? now[0].price : now[0].price * (now[1].price / now[0].price) ** (Math.log(size / a.size) / Math.log(b.size / a.size));
    const remarks = [...new Set(used.flatMap((r, i) => now[i].remarks.map(t => `row ${r.row}: ${t}`)))];
    if (unit === "m" && /column/.test(m.kind)) remarks.push("only the diameter is compared, not the height");
    found.push({ price_each: price, year: DATA.year, currency: DATA.currency, size, unit, includes, rows: used, remarks, index: now[0].index });
  }
  if (!found.length) return no(why.join("; "));
  if (found.length > 1) return { ...no(`several rows fit that do not mean the same (${found.map(f => `${f.unit}, includes "${f.includes}"`).join("; ")}): say which text of the column "includes" is meant`), candidates: found };
  return found[0];
}
