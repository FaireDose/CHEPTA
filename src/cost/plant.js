/**
 * The equipment cost of a whole plant from its list of machines, and the way to the installed plant (docs/COST_METHOD.md, sections 11 and 29).
 *
 *   pricePlant(machines, { own_prices, use_own_prices, reactors, phase, site }) → { machines, missing, parts, share, total, installed, warnings, ... }
 *
 *  - Every machine is priced by priceMachine. One without a price is listed with its reason and is never zero: the total then reads "at least".
 *  - Range of the total: errors of one kind of equipment add up, errors of different kinds are combined as the root of the sum of squares.
 *  - Installed plant (installed.by_type): a factor for each type of equipment (Humbird 2011, Wooley 1999, Harris 2013; validation/data/cost/factors.json). Its range:
 *    how good the equipment total is, and the scatter from purchased equipment to plant in 92 real plants (Wijoseno 2023).
 *  - installed.check: one factor for the whole plant (US Energy Information Administration 2015), only a check beside it: no range of its own, never in the range of
 *    the main number. For a new site the factor is not supported (decision 2026-12-27-05), and the answer says so.
 */
import DATA from "../data/cost.json" with { type: "json" };
import { fail } from "../util/errors.js";
import { priceMachine } from "./price.js";
import { n0 } from "./textbook.js";
import { NEW_SITE } from "./words.js";

const F = DATA.plant, LABELS = ["tested", "provisional", "rough", "user"];
const million = x => `${x >= 1e8 ? Math.round(x / 1e6) : (x / 1e6).toFixed(x >= 1e5 ? 1 : 3)} million $`;
const OPTIONS = ["own_prices", "use_own_prices", "reactors", "phase", "site"];

/** Sum and range of parts [group, value, low, high]: inside a group the errors add up, between groups they are taken as independent. */
export function spread(parts) {
  const down = {}, up = {}, total = parts.reduce((s, p) => s + p[1], 0), root = o => Math.sqrt(Object.values(o).reduce((s, x) => s + x * x, 0));
  for (const [g, v, lo, hi] of parts) { down[g] = (down[g] ?? 0) + v - lo; up[g] = (up[g] ?? 0) + hi - v; }
  return { price: total, range: [total - root(down), total + root(up)] };
}

/** Range of an installed plant, 8 of 10, as a factor up and down, when the equipment total is good to a factor k (section 11). */
export const plantFactor = k => Math.exp(Math.hypot(F.z * F.scatter, Math.log(k)));

/** The factor from the purchased to the installed machine: { value, type, note }. The types without a row in section 11 say so. */
function factorOf(m) {
  const steel = m.material === "carbon steel" || (m.material == null && m.kind !== "storage tank") ? "carbon steel" : "stainless";
  const row = (type, note) => ({ value: F.by_type[type][steel], type, ...(note || !F.by_type[type].in_section_11 ? { note: note ?? "few figures stand behind the factor of this type" } : {}) });
  const near = type => row(type, `no installation factor was found for this kind; the one for "${type}" is taken`);
  switch (m.kind) {
    case "pump": return row("pump");
    case "drum": case "reactor vessel": return row("pressure vessel");
    case "storage tank": return row(m.built_on_site ? "tank built on site" : "storage tank");
    case "heat exchanger": case "condenser": case "kettle reboiler": return row("exchanger");
    case "tubular reactor": return near("exchanger");
    case "tray column": case "packed column": return row("column");
    case "compressor": return row("compressor");
    case "blower": case "motor": return near("compressor");
    case "turbine": return near("turbine");
    case "fired heater": return near("boiler");
    default: {
      if (m.item_kind === "air-compressor") return row("compressor");
      if (m.item_kind === "solid-fuel-boiler") return near("boiler");
      const like = m.installs_like ?? (m.item_kind && m.phase !== "fluids" && !["chiller", "scrubber"].includes(m.item_kind) ? "solids" : null);
      return like === "solids" ? row("solids") : m.installs_like === "package" ? row("package", "the factor for packages, as chosen") : near("package");
    }
  }
}
/** The user's price says "installed" and nothing else: it takes no installation factor, and counts as price / 1.36 where one factor holds for all (section 4). */
const isInstalled = (m, r) => r.label === "user" && /^\s*installed\s*$/i.test(r.includes ?? "");
/** A stirred tank: the tank with the factor of a tank, the mixer with the one of an agitator. */
function installedItem(m, r, price) {
  if (isInstalled(m, r)) return { factor: { value: 1, type: "your price is an installed one: no factor" }, installed: price };
  if (m.kind !== "stirred tank") { const f = factorOf(m); return { factor: f, installed: f.value * price }; }
  const steel = m.material === "carbon steel" ? "carbon steel" : "stainless", tank = F.by_type[m.built_on_site ? "tank built on site" : "storage tank"][steel], mixer = F.by_type.agitator[steel], p = r.parts;
  const value = p ? (tank * p.tank + mixer * p.mixer) / (p.tank + p.mixer) : tank;
  return { factor: { value, type: p ? "storage tank and agitator" : "storage tank" }, installed: value * price };
}

/** Machines whose price stands inside the price of another one: a motor in a compressor's price, ejectors in a condenser's. */
function insideOf(m, r, results, machines) {
  const what = m.kind === "motor" ? "motor" : m.kind === "other" && /ejector/i.test(m.name ?? "") ? "ejectors" : null;
  if (!what || r.label === "user") return null;
  const byId = what === "motor" && /-motor$/.test(m.id) && results.has(m.id.slice(0, -6)) ? m.id.slice(0, -6) : [], named = [m.serves ?? m.drives ?? byId].flat();
  const hosts = named.length ? named : m.block == null ? [] : machines.filter(h => h !== m && h.block === m.block && (what === "motor" ? ["compressor", "blower", "pump", "stirred tank"] : ["condenser"]).includes(h.kind)).map(h => h.id);
  if (!hosts.length) return null;
  return hosts.every(id => { const h = results.get(id); return h.status === "priced" && h.covers.includes(what); }) ? hosts : null;
}

export function pricePlant(machines, options = {}) {
  const who = "pricePlant", bad = Object.keys(options).filter(k => !OPTIONS.includes(k));
  if (bad.length) throw fail("BAD_INPUT", `${who}: unknown option ${bad.join(", ")}. Known: ${OPTIONS.join(", ")}.`);
  if (!Array.isArray(machines) || !machines.length) throw fail("BAD_INPUT", `${who}: give a list with at least one machine.`);
  const { reactors = "usual", phase = "fluids", site = "existing" } = options;
  if (!["usual", "as drawn"].includes(reactors)) throw fail("BAD_INPUT", `${who}: reactors is "usual" or "as drawn" (got ${JSON.stringify(reactors)}).`);
  const phases = Object.keys(F.by_phase["existing site"]), gOf = p => { const g = F.by_phase[`${site} site`]?.[p]; if (!g) throw fail("BAD_INPUT", `${who}: site is "existing" or "new" and phase is ${phases.join(", ")} (got ${JSON.stringify(site)}, ${JSON.stringify(p)}).`); return g; };
  gOf(phase);
  const ids = machines.map(m => m?.id);
  ids.forEach((id, i) => { if (id == null || id === "") throw fail("BAD_INPUT", `${who}: machine ${i + 1} has no id.`); if (ids.indexOf(id) !== i) throw fail("BAD_INPUT", `${who}: the id ${JSON.stringify(id)} stands there twice.`); });
  for (const m of machines) for (const h of [m.serves ?? m.drives ?? []].flat()) if (!ids.includes(h)) throw fail("BAD_INPUT", `${who}: machine ${JSON.stringify(m.id)} serves ${JSON.stringify(h)}, which is not in the list.`);
  if (Array.isArray(options.use_own_prices)) for (const id of options.use_own_prices) if (!ids.includes(id)) throw fail("BAD_INPUT", `${who}: use_own_prices names ${JSON.stringify(id)}, which is not in the list.`);

  const pass = { ...(options.own_prices ? { own_prices: options.own_prices } : {}), ...(options.use_own_prices != null ? { use_own_prices: options.use_own_prices } : {}) };
  const results = new Map(machines.map(m => [m.id, priceMachine(m, pass)])), warnings = [];
  for (const m of machines) {
    const r = results.get(m.id), hosts = insideOf(m, r, results, machines);
    if (hosts) results.set(m.id, { ...r, status: "inside", label: null, price_each: 0, price: 0, range: null, inside: hosts, reason: undefined, remarks: [`in the price of ${hosts.join(" and ")}`] });
  }
  const list = machines.map(m => results.get(m.id)), priced = list.filter(r => r.status === "priced"), missing = list.filter(r => r.status === "missing" || r.status === "refused").map(r => ({ id: r.id, kind: r.kind, status: r.status, reason: r.reason }));
  const atLeast = missing.length > 0;
  for (const r of priced) for (const w of r.warnings) warnings.push(`${r.id}: ${w}`);
  if (options.own_prices?.errors?.length) warnings.push(`your price file has ${options.own_prices.errors.length} row${options.own_prices.errors.length > 1 ? "s" : ""} with an error, not used: ${options.own_prices.errors.map(e => e.message).join(" | ")}`);
  if (atLeast) warnings.push(`${missing.length} machine${missing.length > 1 ? "s have" : " has"} no price: the total is a least value and must not be used to compare routes`);

  /** Total, parts, shares and installed plant; `usual`: far too large or small reactors replaced by reactors of the usual size. */
  const sum = usual => {
    const swap = r => usual && r.usual_size?.far, value = r => swap(r) ? r.usual_size.price : r.price, range = r => swap(r) ? r.usual_size.range : r.range;
    const { price, range: span } = spread(priced.map(r => [r.group, value(r), ...range(r)])), parts = Object.fromEntries(LABELS.map(l => [l, priced.reduce((s, r) => r.label === l ? s + value(r) : s, 0)]));
    return { total: priced.length ? { price, range: span, range_share: span.map(x => x / price), at_least: atLeast, text: `${atLeast ? "at least " : ""}${million(price)}` } : { price: null, range: null, range_share: null, at_least: atLeast, text: "no price" }, parts, share: Object.fromEntries(LABELS.map(l => [l, price ? parts[l] / price : 0])), installed: priced.length ? installed(value, price, span) : null };
  };
  const installed = (value, total, span) => {
    let byType = 0, byPhase = 0;
    const items = machines.flatMap(m => {
      const r = results.get(m.id);
      if (r.status !== "priced") return [];
      const it = installedItem(m, r.label === "user" ? { label: r.label, includes: r.includes } : r, value(r));
      byType += it.installed; byPhase += value(r) / (isInstalled(m, r) ? F.installed_over_purchased : 1) * gOf(m.phase ?? phase);
      return [{ id: m.id, purchased: value(r), ...it }];
    });
    const a = byType * F.additional_direct * F.indirect, b = byPhase, apart = Math.max(a, b) / Math.min(a, b) - 1;
    const k = Math.max(total / span[0], span[1] / total), e = plantFactor(k), route = x => ({ price: x, range: [x / e, x * e], at_least: atLeast, text: `${atLeast ? "at least " : ""}${million(x)}` });
    const own = items.filter(i => i.factor.note), remarks = ["without working capital"];
    if (apart > F.warn_apart) remarks.push(`the check with one factor for the whole plant (${phase}, ${site} site) is ${Math.round(100 * Math.abs(b / a - 1))} % ${b > a ? "higher" : "lower"}: look at the largest machines first`);
    if (site === "new") remarks.push(NEW_SITE);
    if (own.length) remarks.push(`no installation factor of its own was found for ${own.map(i => i.id).join(", ")}: the nearest type is taken`);
    return { by_type: route(a), check: { price: b, at_least: atLeast, text: `${atLeast ? "at least " : ""}${million(b)}`, against_main: b / a - 1, supported: site !== "new", ...(site === "new" ? { note: NEW_SITE } : {}) }, apart, equipment_good_to: k, range_share: [1 / e, e], estimate: "class 4 estimate", items, remarks };
  };
  const drawn = sum(false), far = priced.some(r => r.usual_size?.far), main = reactors === "usual" && far ? sum(true) : drawn;
  for (const r of priced) {
    const v = main !== drawn && r.usual_size?.far ? r.usual_size.price : r.price;
    if (v / main.total.price > F.warn_one_item && priced.length > 1) warnings.push(`${r.id} is ${Math.round(100 * v / main.total.price)} % of the equipment cost: errors no longer cancel`);
  }
  return {
    currency: DATA.currency, year: DATA.year, price_level: DATA.price_level, basis: "purchased, not installed", index: "the index of each kind of equipment, not the general plant index",
    machines: list, missing, reactors: far ? reactors : null, ...main, ...(main !== drawn ? { as_drawn: drawn } : {}), warnings, source_ids: F.source_ids,
  };
}
