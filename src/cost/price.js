/**
 * The price of one machine from its size (proposal 0032; docs/COST_METHOD.md holds the method and its tests, docs/models/cost.md the use).
 *
 *   priceMachine(machine, { own_prices, use_own_prices }) → { status, label, price_each, price, range, ... }
 *
 * USD of 2025, purchased (at the factory gate, not installed), US price level. The rules, their limits and what they were tested on are those the
 * maintainer accepted; the numbers behind them are in src/data/cost.json, written by validation/python/cost_data.py from validation/data/cost/.
 *
 *  - Outside its limits a rule gives no price and names the limit (status "refused"). A missing field gives status "missing" with its name. Never zero.
 *  - label "tested" | "provisional": the rule passed a test, real price expected between 40 and 160 % of the one shown. "rough": no test, or the figures
 *    disagree; ÷ 2.5 to × 2.5, wider where our own tests were further off (rough_share), or 40 to 160 % where two figures agree. "user": a price typed in or taken from the user's file.
 *  - Only exchangers (and reactors with tubes, by their rule) are split into several shells; never a compressor or a drum.
 *
 * A pump's outlet_bar, the pressure at its outlet above atmosphere, goes before its pressure_bar.
 * Pressures: machine.pressure_bar, size.p_shell_bar and size.p_tube_bar are design pressures above atmosphere; names ending in _abs are absolute.
 */
import DATA from "../data/cost.json" with { type: "json" };
import { fail } from "../util/errors.js";
import { buildExchanger, smallTankWeight, tankWeight, vacuumColumnFactor, vacuumCondenserWeight, vesselWeight } from "./steel.js";
import { indexRatio, logForm, n0, pumpFormula, tankFormula, textbookPrice, vesselFormula } from "./textbook.js";
import { ownPriceFor, toBaseYear } from "./own-prices.js";
import { sizeName, sizeWords } from "./words.js";

const R = DATA.rules, [LOW, HIGH] = DATA.range, ROUGH = DATA.rough_factor;
const CS = "carbon steel", SS = "stainless", MIX = "carbon steel, stainless tubes";
export const MATERIALS = Object.freeze([CS, SS, MIX, "alloy"]);

/** The price index of each kind of machine: [US series, European series for a price in euros]. */
const TANKS = ["WPU1072", "C2529"], HEX = ["WPU1075", "C2529"], MACHINES = ["WPU114", "C2813"], GENERAL = ["WPU114", "C28"];
const KINDS = {
  pump: [pump, MACHINES], compressor: [compressor, MACHINES], blower: [blower, MACHINES], turbine: [turbine, GENERAL], motor: [motor, GENERAL],
  "heat exchanger": [exchanger, HEX], condenser: [exchanger, HEX], "kettle reboiler": [exchanger, HEX], "fired heater": [firedHeater, GENERAL],
  "tray column": [trayColumn, TANKS], "packed column": [packedColumn, TANKS], drum: [vessel, TANKS], "reactor vessel": [vessel, TANKS], "tubular reactor": [tubularReactor, HEX],
  "stirred tank": [stirredTank, TANKS], "storage tank": [storageTank, TANKS], membrane: [noRule, GENERAL], other: [noRule, GENERAL],
};
export const MACHINE_KINDS = Object.freeze(Object.keys(KINDS));

/* ------------------------------------------------------------------ limits: every refusal says which one */

class Stop { constructor(status, reason, more) { Object.assign(this, { status, reason, ...more }); } }
const refuse = (reason, limit) => { throw new Stop("refused", reason, limit ? { limit } : {}); };
const NOT_GIVEN = "not given";
/** field: the program's name, for missing_field and limit; the reason says it in words. */
const missing = (field, m) => { throw new Stop("missing", `the ${m ? sizeName(m, field) : field} is needed for the price and is not given`, { missing_field: field }); };
function need(m, name) {
  const v = m.size?.[name];
  if (v == null) missing(`size.${name}`, m);
  if (!(Number.isFinite(v) && v > 0)) throw new Stop("missing", `the ${sizeName(m, name)} must be a number above zero (got ${JSON.stringify(v)})`, { missing_field: `size.${name}` });
  return v;
}
function pressure(m) {
  if (m.pressure_bar == null) missing("pressure_bar", m);
  if (!Number.isFinite(m.pressure_bar)) throw new Stop("missing", `the design pressure must be a number (got ${JSON.stringify(m.pressure_bar)})`, { missing_field: "pressure_bar" });
  return Math.max(m.pressure_bar, 0);
}
function material(m, allowed, who) {
  if (m.material == null || m.material === NOT_GIVEN) missing("material", m);
  if (!allowed.includes(m.material)) refuse(`${who} are priced only in ${allowed.join(" or ")}; this one is ${JSON.stringify(m.material)}`, { field: "material", value: m.material, allowed });
  return m.material;
}
/** `words`: the field in words where it is not a plain size of the machine kind. */
function within(value, lo, hi, field, unit, who, why = "", words = GENERIC[field] ?? field) {
  if (value >= lo && value <= hi) return value;
  const side = value < lo ? `below ${n0(lo)}` : `above ${n0(hi)}`;
  return refuse(`${words}, ${n0(value)}${unit && " " + unit}, is ${side}: ${who} are priced from ${n0(lo)} to ${n0(hi)}${unit && " " + unit}${why && ` (${why})`}`, { field, value, low: lo, high: hi });
}

/** The limits of the rules by the program's names, in words. */
const GENERIC = { pressure_bar: "the design pressure", "pressure_bar + 1 (absolute)": "the design pressure as an absolute one", weight: "the weight", "calculated weight": "the calculated weight", "hydraulic power": "the hydraulic power", "size.duty_kW / 1000": "the heat duty",
  ...Object.fromEntries([["pump", "flow_m3_h"], ["compressor", "shaft_kW"], ["compressor", "p_out_bar_abs"], ["compressor", "train_kW"], ["heat exchanger", "area_m2"], ["tray column", "diameter_m"], ["drum", "volume_m3"], ["stirred tank", "mixer_kW"], ["tubular reactor", "p_tube_bar"], ["tubular reactor", "p_shell_bar"]].map(([kind, k]) => [`size.${k}`, `the ${sizeWords({ kind }, k).name}`])) };

/* ------------------------------------------------------------------ real prices nearest in size (sections 5 and 7) */

const mean = v => v.reduce((a, b) => a + b, 0) / v.length;
const geo = v => v.length === 1 ? v[0] : Math.exp(mean(v.map(Math.log)));
function nearest(rule, size, field, unit, who) {
  const pts = rule.points, xs = pts.map(p => Math.log(p[1])), ys = pts.map(p => Math.log(p[2]));
  within(size, Math.min(...pts.map(p => p[1])) / 2, Math.max(...pts.map(p => p[1])) * 2, field, unit, who, "half the smallest to twice the largest size with a real price");
  const mx = mean(xs), my = mean(ys), own = pts.length >= 3 && Math.max(...xs) - Math.min(...xs) >= Math.log(3) - 1e-12;
  const slope = own ? xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0) : rule.exponent;
  const near = pts.map(p => [Math.abs(Math.log(p[1] / size)), p]).sort((a, b) => a[0] - b[0] || (a[1][0] < b[1][0] ? -1 : 1)).slice(0, 3).map(x => x[1]);
  return { price: Math.exp(mean(near.map(p => Math.log(p[2]) + slope * Math.log(size / p[1])))), evidence: near.map(p => p[0]), slope };
}
/** What a rule returns: one or more figures for one unit, and what stands behind them. */
const from = (rule, price, what, more) => ({ label: rule.label, section: rule.section, tested: rule.tested, source_ids: rule.source_ids, figures: [{ from: what, price_each: price }], remarks: [], includes: "", ...more });

/** The range of a rough estimate that our own tests set: `s` is a "seen" record of src/data/cost.json. */
const times = x => `${x < 1 ? "÷" : "×"} ${n0(x < 1 ? 1 / x : x)}`;
const seen = s => ({ rough_share: s.share, rough_rests: `no rule passed: ${times(s.share[0])} to ${times(s.share[1])}, because ${s.of} ${s.what} cost ${n0(s.real_over_calculated[0])} to ${n0(s.real_over_calculated[1])} times the calculated price` });

/* ------------------------------------------------------------------ pumps, compressors and drivers */

function pump(m) {
  const mat = material(m, [CS, SS], "pumps"), bar = pressure(m), F = R["feed pump"], P = R["stainless pump"];
  const formula = (label, extra) => {
    let kW = need(m, "shaft_kW");
    const remarks = [];
    if (kW < P.shaft_kW[0]) { remarks.push(`${n0(kW)} kW: priced as a pump of ${P.shaft_kW[0]} kW, the smallest of the formula`); kW = P.shaft_kW[0]; }
    within(kW, ...P.shaft_kW, "size.shaft_kW", "kW", "pumps by the published formula");
    return from({ ...P, label }, pumpFormula(kW, mat, bar), "published pump formula", { includes: "pump without its motor", textbook: true, ...extra, remarks: [...remarks, ...(extra.remarks ?? [])] });
  };
  if (bar > F.bar[1]) {
    within(bar, 0, P.beyond_to_bar, "pressure_bar", "bar", "pumps");
    return formula("rough", { group: "other", tested: null, section: "29, the rest", remarks: [`above ${F.bar[1]} bar no real pump price tests the formula`] });
  }
  if (mat === SS) return formula(P.label, { group: "pump" });
  if (bar < R["centrifugal pump"].below_bar) {
    const q = nearest(R["centrifugal pump"], need(m, "flow_m3_h"), "size.flow_m3_h", "m³/h", "ordinary pumps");
    return from(R["centrifugal pump"], q.price, "three real prices nearest in flow", { group: "pump", evidence: q.evidence, includes: "pump; the sources do not say whether the motor is in the price" });
  }
  const s = m.size ?? {}, remarks = [];
  let kW;
  if (s.density_kg_m3 != null && s.head_m != null) kW = need(m, "flow_m3_h") / 3600 * need(m, "density_kg_m3") * 9.80665 * need(m, "head_m") / 1000;
  else { kW = need(m, "shaft_kW") * 0.75; remarks.push("hydraulic power taken as 75 % of the shaft power, because no density is given"); }
  const q = nearest(F, kW, "hydraulic power", "kW", "feed pumps");
  return from(F, q.price, "three real prices of feed pumps nearest in hydraulic power", { group: "pump", evidence: q.evidence, remarks, includes: "pump; the sources do not say whether the motor is in the price" });
}

function compressor(m) {
  if (m.item_kind === "air-compressor" && m.kind === "compressor" && m.size?.gas == null) return noRule(m);
  const kW = need(m, "shaft_kW"), gas = m.size.gas, pOut = need(m, "p_out_bar_abs"), A = R["air compressor"], L = R["large compressor"], P = R["reciprocating compressor"], S = R["small compressor"];
  if (gas == null || gas === "") missing("size.gas", m);
  if (m.material === "alloy") refuse("no compressor of a special alloy stands behind the rules", { field: "material", value: "alloy" });
  if (/^(plant )?air$/i.test(String(gas).trim())) {
    const barg = pOut - 1.01325, provisional = kW > A.tested_kW[1];
    if (!(barg >= A.p_out_barg[0] - 0.05 && barg <= A.p_out_barg[1] + 0.05)) refuse(`air compressors are priced only for ${A.p_out_barg.join(" to ")} bar above atmosphere (this one: ${n0(barg)}); the rule for process gas must not be used for air, which costs about a quarter`, { field: "size.p_out_bar_abs", value: pOut });
    within(kW, A.tested_kW[0], A.provisional_to_kW, "size.shaft_kW", "kW", "plant air compressors");
    const q = nearest(A, kW, "size.shaft_kW", "kW", "plant air compressors");
    return from({ ...A, label: provisional ? "provisional" : "tested" }, q.price, "three real prices nearest in power", { group: "air compressors", evidence: q.evidence, covers: ["motor"], includes: "packaged screw compressor for plant air, electric, with its motor",
      remarks: provisional ? [`tested only to ${A.tested_kW[1]} kW; above that two prices of one report`] : [] });
  }
  const pIn = need(m, "p_in_bar_abs"), train = m.size.train_kW == null ? kW : need(m, "train_kW");
  if (!(pOut > pIn)) refuse(`the pressure must rise (from ${n0(pIn)} to ${n0(pOut)} bar)`, { field: "size.p_out_bar_abs", value: pOut });
  if (train < kW * 0.999) refuse(`the shaft power of the whole train, ${n0(train)} kW, cannot be smaller than this machine (${n0(kW)} kW)`, { field: "size.train_kW", value: train });
  within(pOut, 0, L.to_bar_abs, "size.p_out_bar_abs", "bar", "compressors", "the highest pressure among the machines behind the rules");
  const circulator = pOut / pIn < R.circulator.below_pressure_ratio, rough = circulator ? { label: "rough", tested: null, group: "small compressors" } : {};
  const remarks = circulator ? [`the pressure rises only from ${n0(pIn)} to ${n0(pOut)} bar: a circulator is another machine than the compressors behind the rule`] : [];
  if (train > L.kW[0]) {
    within(train, ...L.kW, m.size.train_kW == null ? "size.shaft_kW" : "size.train_kW", "kW", "large compressors");
    if (train > kW * 1.001) remarks.push(`its share of one train of ${n0(train)} kW`);
    return from(L, geo(L.machines.map(([, k, usd]) => usd * (train / k) ** L.exponent)) * kW / train, "four real machines, exponent 0.69", { group: "large compressors with motor", evidence: L.machines.map(x => x[0]), covers: ["motor"], includes: "compressor train with its electric motor", remarks, ...rough });
  }
  if (kW >= P.kW[0]) {
    const q = nearest(P, kW, "size.shaft_kW", "kW", "compressors for process gas");
    return from(P, q.price, "three real prices of piston compressors for process gas", { group: "compressor", evidence: q.evidence, remarks, includes: "compressor; the sources mostly do not say whether the motor is in the price, so the motor is priced apart", ...rough });
  }
  within(kW, ...S.kW, "size.shaft_kW", "kW", "small compressors for process gas");
  return from(S, S.a * (kW / S.kW_per_hp) ** S.b * S.money, "published compressor formula, which failed its test", { group: "small compressors", includes: "compressor without its motor", remarks });
}

function blower(m) {
  const q = need(m, "flow_m3_h"), B = R.blower, s = m.size, big = Math.max(...B.points.map(p => p[1]));
  if (s.p_in_bar_abs != null && s.p_out_bar_abs != null && s.p_out_bar_abs - s.p_in_bar_abs > B.rise_to_bar) refuse(`the blowers behind the prices raise the pressure by about 0.4 bar at most; this one by ${n0(s.p_out_bar_abs - s.p_in_bar_abs)} bar: price it as a compressor`, { field: "size.p_out_bar_abs", value: s.p_out_bar_abs });
  within(q, Math.min(...B.points.map(p => p[1])) / 2, B.beyond_to, "size.flow_m3_h", "m³/h", "blowers");
  const more = { group: "blower", includes: "blower; the sources do not say whether the motor is in the price" };
  if (q <= big) { const r = nearest(B, q, "size.flow_m3_h", "m³/h", "blowers"); return from(B, r.price, "three real prices nearest in flow", { ...more, evidence: r.evidence }); }
  const two = [...B.points].sort((a, b) => a[1] - b[1]).slice(-2);
  return from(B, geo(two.map(p => p[2] * (q / p[1]) ** B.beyond_exponent)), "two largest real blowers, exponent 0.6", { ...more, evidence: two.map(p => p[0]), remarks: [`${n0(q / big)} times the largest blower with a real price`] });
}

function turbine(m) {
  const T = R["steam turbine"], gas = m.size?.gas;
  if (gas == null || gas === "") throw new Stop("missing", "the prices are for steam turbines with generator: say what it runs on (\"steam\", or the gas of an expander, which has no price)", { missing_field: "size.gas" });
  if (!/^\s*(steam|water|water vapou?r)\s*$/i.test(gas)) refuse(`only steam turbines have prices, no expander for a process gas; this one runs on ${gas}`, { field: "size.gas", value: gas });
  const kW = within(need(m, "shaft_kW"), ...T.kW, "size.shaft_kW", "kW", "steam turbines");
  const q = nearest(T, kW, "size.shaft_kW", "kW", "steam turbines");
  return from(T, q.price, "three makers' quotes nearest in power", { group: "steam turbine-generator", evidence: q.evidence, includes: "steam turbine with generator",
    // a turbine that drives a compressor is outside the test: the quotes hold a generator that it does not have
    ...(m.drives ?? m.serves ? { label: "rough", tested: null, remarks: ["the quotes hold a generator, which a turbine that drives a machine does not have: probably too high"] } : {}) });
}

function motor(m) {
  const M = R.motor, kW = within(need(m, "shaft_kW"), ...M.kW, "size.shaft_kW", "kW", "motors"), t = M.kW_kg;
  const i = Math.max(1, t.findIndex(p => p[0] >= kW)), [a, x] = t[i - 1], [b, y] = t[i];
  const kg = x * (y / x) ** (Math.log(kW / a) / Math.log(b / a)), usd = M.USD_per_kg.find(c => c[0] == null || kW <= c[0])[1];
  return from(M, kg * usd, "weight from a catalogue, customs price per kg", { group: "motors", weight_kg: kg, index: "none: customs values of 2023 to 2025, not moved", includes: "standard cast iron motor, 4 poles, at the EU border for the US, without freight, duty and dealer",
    remarks: kW > 186 ? ["above 186 kW the test rests on the shipments themselves (156 of 174 inside), not on purchase orders"] : [] });
}

/* ------------------------------------------------------------------ exchangers and fired heaters */

function exchanger(m) {
  const area = need(m, "area_m2"), mat = material(m, [CS, MIX, SS], "exchangers"), s = m.size, kettle = m.kind === "kettle reboiler";
  const one = v => { if (!Number.isFinite(v)) missing("pressure_bar", m); return Math.max(v, 0); };
  const pt = one(s.p_tube_bar ?? pressure(m)), ps = one(s.p_shell_bar ?? s.p_tube_bar ?? pressure(m)), sameSide = s.p_shell_bar == null && s.p_tube_bar != null ? ["the pressure of the shell is not known: that of the tubes is taken"] : [], bar = Math.max(pt, ps), X = R.exchanger, O = X.ordinary, H = X["high pressure"], K = X["large kettle"], V = X["vacuum condenser"];
  const build = (shells, shape) => buildExchanger({ ...shape, area_m2: area, tube_bar: Math.max(pt, X.least_design_bar), shell_bar: Math.max(ps, X.least_design_bar), body: mat === SS ? "stainless" : "carbon", tube: mat === CS ? "730431" : "730640", shells }).price;
  const built = (label, perShell, tested, group, what, remarks = [], shape = {}, more = {}) => {
    const shells = Math.ceil(area / perShell);
    if (shells > 1) remarks = [`${shells} shells of ${n0(area / shells)} m², because the rule goes to ${n0(perShell)} m² in one shell`, ...remarks];
    return from({ label, tested, section: X.section, source_ids: X.source_ids }, build(shells, shape), what, { ...more, group, shells, remarks: [...remarks, ...sameSide], index: "none: material prices and shop rate of 2025", includes: `shell-and-tube exchanger, ${mat === MIX ? "carbon steel body with stainless tubes" : mat === SS ? "all stainless" : "all carbon steel"}; without valves, supports on site and insulation` });
  };
  const other = "exchangers, large, high pressure or outside the test";
  if (kettle) {
    if (mat === SS) refuse("kettles are priced only with a carbon steel body", { field: "material", value: mat });
    within(area, X.rough.from_m2, Infinity, "size.area_m2", "m²", "kettles");
    within(bar, 0, K.to_bar, "pressure_bar", "bar", "kettles");
    if (area < K.from_m2) {
      const V1 = m.vacuum ? X["under vacuum"] : X["small kettle"];
      return built("rough", H.shell_m2, null, other, `built-up price, shell twice as wide as the bundle${m.vacuum ? " and thick enough for a vacuum" : ""}`, [], { kettle: true, vacuum: m.vacuum === true }, seen(V1));
    }
    return built("provisional", H.shell_m2, K.tested, other, "built-up price, tested on large exchangers", ["small kettles of 1978 were 2 to 5 times dearer"]);
  }
  if (m.vacuum && (m.kind !== "condenser" || area < V.rough_from_m2)) {
    within(area, X.rough.from_m2, Infinity, "size.area_m2", "m²", "exchangers under vacuum");
    within(bar, 0, H.to_bar, "pressure_bar", "bar", "exchangers");
    return built("rough", H.shell_m2, null, other, "built-up price, the shell thick enough for a vacuum", ["ejectors or vacuum pumps are not in it"], { vacuum: true }, seen(X["under vacuum"]));
  }
  if (m.vacuum) {
    within(area, V.rough_from_m2, V.to_m2, "size.area_m2", "m²", "condensers under vacuum");
    const quotes = V.USD_per_m2 * area, more = { group: "vacuum condensers", covers: ["ejectors"] };
    const base = { section: X.section, source_ids: V.source_ids };
    if (area > V.from_m2) return from({ ...base, label: "provisional", tested: V.tested }, quotes, "six real quotes of vacuum condensers per m²", { ...more, includes: "condenser under vacuum with its steam ejectors; the quotes are all stainless" });
    const kg = vacuumCondenserWeight(area, mat === SS ? "stainless" : "carbon"), e = from({ ...base, label: "rough" }, quotes, "six real quotes of vacuum condensers per m²", { ...more, weight_kg: kg, includes: "condenser under vacuum, ejectors only in part (see the remark)",
      remarks: ["the quotes hold the ejectors, are all stainless and three times larger; the customs price holds no ejectors"] });
    if (kg < V.customs_from_kg) refuse(`${n0(kg)} kg: the customs price holds only from ${n0(V.customs_from_kg)} kg`, { field: "weight", value: kg, low: V.customs_from_kg });
    e.figures.push({ from: "weight with the wall for vacuum, customs price per kg", price_each: V.customs_USD_per_kg_at_10_t * kg * (kg / 1e4) ** V.customs_exponent });
    return e;
  }
  within(area, X.rough.from_m2, Infinity, "size.area_m2", "m²", "exchangers");
  within(bar, 0, H.to_bar, "pressure_bar", "bar", "exchangers");
  if (bar <= O.to_bar && area >= O.from_m2) return built(mat === SS ? "provisional" : "tested", O.shell_m2, mat === SS ? X.stainless.tested : O.tested, m.part === "reboiler" ? "reboiler" : m.kind, "built-up price: material and shop hours");
  if (bar > O.to_bar && mat !== SS && area >= H.from_m2) return built("provisional", H.shell_m2, H.tested, other, "built-up price, tested at 207 bar", mat === CS && bar > 35 ? ["beside customs records carbon steel exchangers of 70 bar may be too cheap, by up to a factor of two"] : []);
  return built("rough", H.shell_m2, null, other, "built-up price outside its test", [area < O.from_m2 ? `smaller than ${O.from_m2} m²` : area < H.from_m2 ? `above ${O.to_bar} bar the rule was tested only from ${H.from_m2} m²` : `above ${O.to_bar} bar no all-stainless exchanger was tested`]);
}

function firedHeater(m) {
  const H = R["fired heater"], tubes = m.size?.tubes;
  if (tubes == null) missing("size.tubes", m);
  if (!H.MW[tubes]) refuse(`fired heaters are priced with "plain" or "stainless" tubes (got ${JSON.stringify(tubes)})`, { field: "size.tubes", value: tubes });
  const MW = need(m, "duty_kW") / 1000;
  within(MW, ...H.MW[tubes], "size.duty_kW / 1000", "MW", `fired heaters with ${tubes} tubes`);
  return from({ ...H, tested: H.tested[tubes] }, H.USD * MW ** H.exponent * (tubes === "stainless" ? H.stainless : 1), `five sources, exponent 0.6${tubes === "stainless" ? ", stainless tubes × 1.62" : ""}`, { group: "fired heaters", includes: `fired heater with ${tubes} tubes, without erection` });
}

/* ------------------------------------------------------------------ columns, vessels, reactors, tanks */

const guthrie = ([a, b, c], d, h) => a * (d / R["tray column"].ft_m) ** b * (h / R["tray column"].ft_m) ** c * R["tray column"].money;

function trayColumn(m) {
  const T = R["tray column"], d = need(m, "diameter_m"), h = need(m, "height_m"), n = need(m, "trays"), mat = material(m, [CS, SS], "tray columns"), long = mat === SS ? "stainless steel" : CS;
  const shell = guthrie(T.shell, d, h) * T.shell_factor[long], trays = guthrie(T.trays, d, n * T.tray_spacing_m) * T.tray_factor[long], includes = `column shell with ${n} trays, without condenser, reboiler, platforms and erection`;
  if (m.vacuum) {
    if (mat !== CS) refuse("columns under vacuum are priced only in carbon steel", { field: "material", value: mat });
    within(d, ...T.vacuum.D_m, "size.diameter_m", "m", "tray columns under vacuum");
    return from({ ...T, tested: T.vacuum.tested }, (shell * vacuumColumnFactor(d) + trays) * T.vacuum.level, "published formula at the level of six wide columns, wall for vacuum", { group: "wide vacuum columns", includes, remarks: ["no large column under vacuum was found to test the wall"] });
  }
  within(d, ...T.D_m, "size.diameter_m", "m", "tray columns");
  within(pressure(m) + 1, ...T.bar_abs, "pressure_bar + 1 (absolute)", "bar", "tray columns");
  return from(T, shell + trays, "published formula for shell and trays", { group: "tray column", includes, remarks: ["the formula agrees with figures of engineering companies, not proven on real prices; the trays are probably too low"] });
}

function packedColumn(m) {
  const P = R["packed column"], d = need(m, "diameter_m"), h = need(m, "height_m"), v = need(m, "packing_m3");
  material(m, [CS], "packed columns");
  if (m.vacuum) refuse("no rule for a packed column under vacuum", { field: "vacuum", value: true });
  within(d, ...P.D_m, "size.diameter_m", "m", "packed columns");
  within(pressure(m) + 1, ...P.bar_abs, "pressure_bar + 1 (absolute)", "bar", "packed columns");
  if (v > Math.PI / 4 * d * d * h * 1.001) refuse(`the packing, ${n0(v)} m³, is more than the column holds (${n0(Math.PI / 4 * d * d * h)} m³)`, { field: "size.packing_m3", value: v });
  return from(P, guthrie(R["tray column"].shell, d, h) + logForm(P.packing_K, v, "WPU1072"), "published formulas for shell and loose packing, not tested", { group: "packed columns", includes: "column shell with loose packing", textbook: true });
}

function vessel(m) {
  const V = R.vessel, given = need(m, "volume_m3"), mat = material(m, [CS, SS], m.kind === "drum" ? "drums" : "reactor vessels"), bar = pressure(m), who = m.kind === "drum" ? "drums" : "reactor vessels";
  within(given, V.least_m3, V.m3[1], "size.volume_m3", "m³", who);
  // a little below the smallest vessel of the formula: the price of the smallest one, as for pumps below 1 kW
  const small = given < V.m3[0], v = small ? V.m3[0] : given;
  const d = small || m.size.diameter_m == null ? undefined : need(m, "diameter_m"), length = small || m.size.length_m == null ? undefined : need(m, "length_m");
  within(bar, 0, V.to_bar, "pressure_bar", "bar", who);
  const w = vesselWeight({ m3: v, d, length: d == null ? undefined : length, bar, stainless: mat === SS });
  if (!(w.length > 0)) refuse(`${n0(v)} m³ does not fit a vessel ${n0(d)} m wide`, { field: "size.diameter_m", value: d });
  within(w.kg, ...V.kg, "calculated weight", "kg", who);
  const [, a, n] = V.stainless_lines.find(l => l[0] == null || w.kg <= l[0]);
  const e = from(V, vesselFormula(v, mat, bar, d), "published vessel formula", { group: m.kind === "drum" ? "drums" : "other reactors", weight_kg: w.kg, textbook: true, includes: m.kind === "drum" ? "empty vessel without instruments and platforms" : "empty vessel, without filling, lining or cooling",
    remarks: [...(small ? [`${n0(given)} m³: priced as a vessel of ${V.m3[0]} m³, the smallest of the formula`] : []), ...(m.kind === "drum" ? [] : ["priced as an empty vessel: probably too low"]), ...(m.vacuum ? ["the wall for a vacuum is not in this estimate"] : [])] });
  e.figures.push({ from: "weight, US price of steel vessels", price_each: a * w.kg ** n / (mat === SS ? 1 : V.stainless_over_carbon) });
  return e;
}

/** A shell full of tubes with catalyst inside and boiling water outside, by the bundle in a shell 4.8 m wide. */
function tubularReactor(m) {
  const T = R["tubular reactor"], U = T.usual, s = m.size ?? {}, mat = material(m, [CS, MIX], "reactors with tubes"), remarks = [], given = name => s[name] == null ? null : need(m, name);
  const tw = given("tube_wall_m") ?? U.tube_wall_m, bySize = s.tube_od_m == null && s.area_m2 > 0 && s.volume_m3 > 0;      // both of the inside: bore = 4 V / A
  const od = given("tube_od_m") ?? (bySize ? 4 * s.volume_m3 / s.area_m2 + 2 * tw : U.tube_od_m), bore = od - 2 * tw;
  let length = given("tube_length_m") ?? U.tube_length_m;
  if (!(bore > 0)) refuse("the wall of the tubes is too thick for their diameter", { field: "size.tube_wall_m", value: tw });
  // the tubes of a given shell, as close as in the reactors behind the rule
  const inShell = s.tubes == null && s.tube_length_m == null && s.shell_diameter_m > 0 && s.area_m2 > 0 ? T.tubes_per_shell * (s.shell_diameter_m / T.shell_m) ** 2 * (T.tube_od_m / od) ** 2 : null;
  if (inShell) length = s.area_m2 / (Math.PI * bore * inShell);
  const own = ["tube_od_m", "tube_wall_m", "tube_length_m"].filter(k => s[k] == null && !(k === "tube_od_m" && bySize) && !(k === "tube_length_m" && inShell));
  if (own.length) remarks.push(`${own.map(k => sizeWords(m, k).name).join(", ")} not given: taken from the usual methanol reactor (${1000 * U.tube_od_m} mm × ${1000 * U.tube_wall_m} mm, ${U.tube_length_m} m)`);
  const tubes = given("tubes") ?? inShell ?? need(m, "area_m2") / (Math.PI * bore * length);
  const pt = Math.max(s.p_tube_bar ?? pressure(m), 0), ps = Math.max(s.p_shell_bar ?? pressure(m), 0);
  within(pt, 0, T.tube_bar_to, "size.p_tube_bar", "bar", "reactors with tubes");
  within(ps, 0, T.shell_bar_to, "size.p_shell_bar", "bar", "reactors with tubes");
  const tube = mat === MIX ? "730640" : "730431", bundle = (n, x, a, b) => buildExchanger({ area_m2: n * Math.PI * x.tube_od_m * x.tube_length_m, tube_bar: a, shell_bar: b, tube, od: x.tube_od_m, tw: x.tube_wall_m, tubes: n }).price;
  const each = Math.trunc(T.tubes_per_shell * (T.tube_od_m / od) ** 2), shells = tubes / each, shape = { tube_od_m: od, tube_wall_m: tw, tube_length_m: length };
  if (shells < T.least_share_of_a_shell) refuse(`${n0(tubes)} tubes fill ${n0(shells)} of a shell ${T.shell_m} m wide; the smallest reactor behind the rule fills ${n0(T.least_share_of_a_shell)}`, { field: "size.tubes", value: tubes, low: T.least_share_of_a_shell * each });
  const price = (shells < 1 ? bundle(tubes, shape, pt, ps) : bundle(each, shape, pt, ps) * shells) / T.level;
  if (shells > 1.001) remarks.push(`priced as ${n0(shells)} shells ${T.shell_m} m wide, the width of the reactors behind the rule`);
  const e = from(T, price, "built-up price at the level of three reports", { group: "tubular reactors", shells: Math.max(shells, 1), remarks, includes: "shell with empty tubes for boiling water outside, without catalyst and steam drum" });
  if (s.methanol_t_day != null) {
    const working = m.number ?? 1, number = need(m, "methanol_t_day") / T.usual_methanol_t_day, hold = (n, x) => n * Math.PI / 4 * (x.tube_od_m - 2 * x.tube_wall_m) ** 2 * x.tube_length_m;
    const times = working * hold(tubes, shape) / (number * hold(U.tubes, U));
    const usual = { number_of_reactors: number, price: buildExchanger({ area_m2: U.tubes * Math.PI * U.tube_od_m * U.tube_length_m, tube_bar: U.tube_bar, shell_bar: U.shell_bar, tube: "730431", od: U.tube_od_m, tw: U.tube_wall_m, tubes: U.tubes }).price / T.level * number, times_the_usual_volume: times, far: times > T.far_factor || times < 1 / T.far_factor };
    usual.range = [LOW * usual.price, HIGH * usual.price];
    e.usual_size = usual;
    if (usual.far) e.warnings = [`the reactors hold ${n0(times)} times the catalyst of usual methanol reactors for ${n0(s.methanol_t_day)} t a day; ${n0(number)} reactors of the usual size would cost ${n0(usual.price / 1e6)} million $`];
  } else e.remarks.push("whether this reactor is far from the usual size is known only for methanol: give the methanol made in a day");
  return e;
}

function stirredTank(m) {
  const T = R["stirred tank"], v = need(m, "volume_m3"), small = v < T.m3[0];
  material(m, [SS], "stirred tanks");
  if (m.vacuum) refuse("no rule for a stirred tank under vacuum", { field: "vacuum", value: true });
  within(pressure(m), 0, T.to_bar, "pressure_bar", "bar", "stirred tanks");
  within(v, T.small.m3[0], T.m3[1], "size.volume_m3", "m³", "stirred tanks");
  const kW = need(m, "mixer_kW"), w = (small ? smallTankWeight : tankWeight)({ m3: v, d: m.size.diameter_m, h: m.size.length_m, jacket: m.size.jacket === true });
  if (!(w.length > 0 || w.h > 0)) refuse(`${n0(v)} m³ does not fit a tank ${n0(m.size.diameter_m)} m wide`, { field: "size.diameter_m", value: m.size.diameter_m });
  if (small) within(w.kg, ...R.vessel.kg, "calculated weight", "kg", "stirred tanks"); else within(w.kg, T.vessel.from / 2, T.vessel.to * 2, "calculated weight", "kg", "stirred tanks");
  within(kW, T.mixer.from / 2, T.mixer.to * 2, "size.mixer_kW", "kW", "mixers");
  const [, a, n] = R.vessel.stainless_lines[0], coil = m.size.coil === true && !small;      // the line of the small stainless vessels
  const tank = (small ? a * w.kg ** n : T.vessel.a * w.kg ** T.vessel.n) * (coil ? T.coil : 1), mixer = T.mixer.a * kW ** T.mixer.n;
  const rough = small ? { label: "rough", tested: null, ...seen(T.small.seen), remarks: m.size.coil === true ? ["the coil is not in this price: its factor holds only from 45 m³"] : [] } : {};
  return from(T, tank + mixer, "tank by weight and mixer by motor power", { ...rough, group: "stirred tanks", weight_kg: w.kg, parts: { tank, mixer }, index: "metal tanks, for the tank; general purpose machinery, for the mixer", index_ids: ["WPU1072", "WPU114"], covers: ["motor"], includes: `stainless tank${coil ? " with a coil" : ""}${m.size.jacket ? " with a jacket" : ""} and mixer with motor and gear` });
}

function storageTank(m) {
  const T = R["storage tank"], v = need(m, "volume_m3");
  material(m, [CS, SS], "storage tanks");
  if (m.vacuum) refuse("no rule for a storage tank under vacuum", { field: "vacuum", value: true });
  within(Math.max(m.pressure_bar ?? 0, 0), 0, T.to_bar, "pressure_bar", "bar", "storage tanks");
  if (m.material === CS) {
    const C = T["carbon steel"];
    within(v, ...C.m3, "size.volume_m3", "m³", "carbon steel storage tanks");
    return from({ label: "rough", section: T.section, tested: null, source_ids: C.source_ids }, tankFormula(v, CS), "published tank formula, which failed its test", { ...seen(C), group: "storage tanks", includes: "tank with a fixed roof, no pressure", textbook: true,
      remarks: [`probably too high: on ${C.of} ${C.what} this formula gave ${n0(C.middle_formula_over_real)} times the real price in the middle`] });
  }
  within(v, ...T.m3, "size.volume_m3", "m³", "stainless storage tanks");
  return from(T, tankFormula(v, SS), "published tank formula × 3.1 for stainless steel", { group: "storage tanks", includes: "tank with a fixed roof, no pressure", textbook: true });
}

/** Equipment that is not simulated (sections 18 and 19): m.item_kind names the rule. The material of the evidence is part of the price. */
function costItem(m) {
  const I = DATA.items[m.item_kind], who = m.item_kind.replace(/-/g, " ") + "s", base = { ...I, section: "18, 19" }, more = { group: m.item_kind, includes: I.includes, remarks: [...(I.remark ? [I.remark] : []), "the material is the one behind the prices"] };
  if (m.item_kind === "belt-conveyor") {
    const w = need(m, "width_in"), flow = I.width_in[w], L = within(need(m, "length_m"), ...I.limits, "size.length_m", "m", who, "", "the length");
    if (!flow) refuse(`belt conveyors are priced only ${Object.keys(I.width_in).join(", ")} inches wide (this one: ${n0(w)})`, { field: "size.width_in", value: w });
    return from(base, I.a * flow ** I.b * (L / I.ft_m) ** I.c, "formula of the US Bureau of Mines", more);
  }
  const size = within(need(m, I.size), ...I.limits, `size.${I.size}`, UNIT[I.unit] ?? I.unit, who, "", `the ${sizeWords(m, I.size).name}`);
  if (!I.points) return from(base, I.a * (size * I.per_unit) ** I.b, "formula of the US Bureau of Mines", more);
  const q = nearest(I, size, `size.${I.size}`, UNIT[I.unit] ?? I.unit, who);
  return from(base, q.price, I.points.length === 1 ? "one price moved in size" : "real prices nearest in size", { ...more, evidence: q.evidence });
}
const UNIT = { m2: "m²", m3: "m³", "m3/h": "m³/h", kw: "kW" };

/** Membranes and other things: only a figure or a price from the user. */
function noRule(m) {
  if (m.item_kind === "air-compressor") return compressor({ ...m, size: { ...m.size, gas: "air", p_out_bar_abs: m.size?.p_out_bar_abs ?? R["air compressor"].p_out_barg[0] + 1.01325 } });
  if (Object.hasOwn(DATA.items, m.item_kind ?? "")) return costItem(m);
  if (!m.other_figures?.length) throw new Stop("missing", `there is no rule for ${m.kind === "membrane" ? "membranes" : m.name ? `"${m.name}"` : "this kind of machine"}: give your own price`, {});
  return { label: "rough", section: "29, the rest", tested: null, source_ids: [], figures: [], remarks: [], group: "other", includes: "as the figure given says" };
}

/* ------------------------------------------------------------------ one machine */

function count(m) {
  const n = m.number ?? 1, s = m.spare ?? 0;
  if (!(Number.isInteger(n) && n >= 1)) throw fail("BAD_INPUT", `Machine ${m.id ?? "?"}: number (units working) must be a whole number from 1 (got ${JSON.stringify(m.number)}).`);
  if (!(Number.isInteger(s) && s >= 0)) throw fail("BAD_INPUT", `Machine ${m.id ?? "?"}: spare (units standing by) must be a whole number from 0 (got ${JSON.stringify(m.spare)}).`);
  return [n, s, n + s];
}

/** CHEPTA's own estimate for one unit: the figures, their middle, the label and the range as shares of the price. */
function estimate(m) {
  const kind = KINDS[m.kind];
  if (!kind) return new Stop("missing", `kind ${JSON.stringify(m.kind)} is not known; known: ${MACHINE_KINDS.join(", ")}`, { missing_field: "kind" });
  if (m.missing) return new Stop("missing", String(m.missing), {});
  if (m.material != null && m.material !== NOT_GIVEN && !MATERIALS.includes(m.material) && !["motor", "membrane", "other"].includes(m.kind)) return new Stop("missing", `material ${JSON.stringify(m.material)} is not known; known: ${MATERIALS.join("; ")}`, { missing_field: "material" });
  let e;
  try { e = kind[0](m); } catch (x) { if (x instanceof Stop) return x; throw x; }
  for (const f of m.other_figures ?? []) e.figures.push({ from: f.from ?? "a figure given with the machine", price_each: toBaseYear(f, kind[1], `Machine ${m.id ?? "?"}: other_figures`).price });
  const v = e.figures.map(f => f.price_each), price = geo(v), rule = e.label !== "rough" && e.tested != null, apart = Math.max(...v.map(x => Math.max(x / price, price / x)));
  const agree = v.length > 1 && v.every(x => x >= LOW * price && x <= HIGH * price), factor = Math.max(ROUGH, apart);
  const wide = e.rough_share, share = rule || agree ? [LOW, HIGH] : [Math.min(1 / factor, wide?.[0] ?? 1), Math.max(factor, wide?.[1] ?? 1)], t = e.tested;
  const rests = rule ? `${t.inside} of ${t.of} inside 40 to 160 % (${t.what})` : agree ? `${v.length} figures agree within 40 to 160 % of their middle; no test` : wide && v.length === 1 ? e.rough_rests : v.length > 1 ? `no test; the figures lie up to ${n0(apart)} times from their middle` : "no test: divided and multiplied by 2.5";
  // an area that is itself only good to a factor (machine.size_factor) comes on top of the range of the price rule, and a price is never surer than its size
  const k = m.size_factor;
  if (k) return { ...e, label: "rough", price, share: [share[0] * k[0], share[1] * k[1]], rests: `${rests}; and the size itself may be ${n0(k[0])} to ${n0(k[1])} times the one given, which widens the range`, index: e.index ?? kind[1][0] };
  return { ...e, price, share, rests, index: e.index ?? kind[1][0] };
}

const indexOf = (id, ids) => DATA.index[id] ? { id, title: DATA.index[id].title } : { id: null, title: id, ...(ids ? { ids } : {}) };

/**
 * The price of one machine (the format: docs/models/cost.md). options.own_prices: what readOwnPrices returned; options.use_own_prices: true, or the
 * list of machine ids whose price of the file replaces CHEPTA's estimate. Without it the price of the file only stands beside the estimate.
 */
export function priceMachine(machine, options = {}) {
  const bad = Object.keys(options).filter(k => !["own_prices", "use_own_prices"].includes(k));
  if (bad.length) throw fail("BAD_INPUT", `priceMachine: unknown option ${bad.join(", ")}. Known: own_prices, use_own_prices.`);
  if (machine == null || typeof machine !== "object" || Array.isArray(machine)) throw fail("BAD_INPUT", "priceMachine: the machine must be an object.");
  const m = machine.pressure_bar < -0.05 && machine.vacuum == null ? { ...machine, vacuum: true } : machine, [number, spare, units] = count(m);
  // the prices of pumps are printed with the pressure at the outlet: that one is compared with their limits, not the design pressure (decision 2026-12-26-06, point 1)
  const rated = m.kind === "pump" && m.outlet_bar != null ? { ...m, pressure_bar: m.outlet_bar } : m, e = estimate(rated), ok = !(e instanceof Stop), series = KINDS[m.kind]?.[1] ?? GENERAL;
  const head = { id: m.id ?? null, block: m.block ?? null, ...(m.part ? { part: m.part } : {}), kind: m.kind, ...(m.name ? { name: m.name } : {}), number, spare, units, currency: DATA.currency, year: DATA.year, price_level: DATA.price_level, basis: "purchased, not installed" };
  const tail = { simulated: m.simulated ?? null, assumptions: [...(m.assumptions ?? [])] };
  const own = ok && {
    label: e.label, price_each: e.price, price: units * e.price, range: e.share.map(x => x * units * e.price), range_share: e.share, range_rests_on: e.rests, group: e.group, section: e.section, index: indexOf(e.index, e.index_ids), includes: e.includes, covers: e.covers ?? [],
    figures: e.figures, ...(e.evidence ? { evidence: e.evidence } : {}), ...(e.shells ? { shells: e.shells } : {}), ...(e.weight_kg ? { weight_kg: e.weight_kg } : {}), ...(e.parts ? { parts: e.parts } : {}), ...(e.usual_size ? { usual_size: e.usual_size } : {}),
    remarks: e.remarks, warnings: e.warnings ?? [], source_ids: [...new Set([...e.source_ids, ...(/^WPU/.test(e.index) || e.index_ids ? ["bls-ppi"] : [])])],
  };
  const chepta = ok ? { status: "priced", ...own } : { status: e.status, label: null, price_each: null, price: null, range: null, reason: e.reason, ...(e.limit ? { limit: e.limit } : {}), ...(e.missing_field ? { missing_field: e.missing_field } : {}), remarks: [], warnings: [] };

  // the second opinion: never a price
  let second = textbookPrice(rated, e.shells && m.kind !== "tubular reactor" ? e.shells : 1);
  if (second.price_each != null && e.textbook) second = { price_each: null, reason: "this price rests on the textbook formula itself" };
  if (second.price_each != null) {
    second = { ...second, label: "textbook, not a price", year: DATA.year, currency: DATA.currency };
    if (ok) {
      second.ratio = second.price_each / e.price;
      if (second.ratio < LOW || second.ratio > HIGH) second.remark = `far off: ${n0(second.ratio)} times the price shown`;
    }
  }

  // the user's prices
  const file = options.own_prices ? ownPriceFor(m, options.own_prices, series) : null, use = options.use_own_prices;
  if (use != null && typeof use !== "boolean" && !Array.isArray(use)) throw fail("BAD_INPUT", "priceMachine: use_own_prices is true, false or a list of machine ids.");
  const take = file?.price_each != null && (use === true || (Array.isArray(use) && use.includes(m.id)));
  let user = null;
  if (m.own_price != null) { const p = toBaseYear(m.own_price, series, `Machine ${m.id ?? "?"}: own_price`); user = { each: p.price, includes: m.own_price.includes, remarks: p.remarks, index: p.index, from: "typed in for this machine" }; }
  else if (take) user = { each: file.price_each, includes: file.includes, remarks: file.remarks, index: file.index, from: "the user's price file" };
  const beside = { second_opinion: second, ...(file ? { own_file: file } : {}) };
  if (!user) return { ...head, ...chepta, ...beside, ...tail };
  const installed = /install|erect/i.test(user.includes ?? "") ? ["this price seems to hold the installation: the factors of a plant would count it twice"] : [];
  return { ...head, status: "priced", label: "user", price_each: user.each, price: units * user.each, range: [units * user.each, units * user.each], range_share: [1, 1], range_rests_on: `your own price, ${user.from}, taken as it is`, group: "user", index: indexOf(user.index),
    includes: user.includes || "not stated", covers: [...(/motor/i.test(user.includes ?? "") && !/(without|no|excl\w*) (its |the )?motor/i.test(user.includes) ? ["motor"] : []), ...(/ejector/i.test(user.includes ?? "") && !/(without|no|excl\w*) (its |the )?ejector/i.test(user.includes) ? ["ejectors"] : [])], remarks: [...user.remarks, ...installed], warnings: [], source_ids: [], estimate: chepta, ...beside, ...tail };
}
