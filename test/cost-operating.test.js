// The cost of running a plant and of a kilogram of its product (src/cost/operating.js, utilities.js, economics.js, prices.js; decision 2026-12-26-10).
// References: EPA's cost manual (its worked example and tables), Davis et al. 2013 with its own quantities and prices, a case for paper and calculator; all
// recalculated without this code by validation/python/operating_cost.py. Prices typed in here are invented, except those of the two reports.
// Method (docs/METHOD_SELECTION.md): the examples as they are; methanol + water with NRTL for the column; nothing is judged on the thermodynamics.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as CHEPTA from "../src/index.js";
import { flowsheetRun } from "../src/flowsheet/document.js";
import { costFlowsheet, saveCost } from "../src/cost/cost.js";
import { costCsv, costSummary, costText } from "../src/cost/report.js";
import { pricePlant } from "../src/cost/plant.js";
import { listMachines } from "../src/cost/machines.js";
import { DEFAULTS, checkOperating } from "../src/cost/operating-settings.js";
import { operatingCostOf, perKgText } from "../src/cost/operating.js";
import { operatingText } from "../src/cost/operating-report.js";
import { capitalRecoveryFactor, netPresentValue, paybackYears } from "../src/cost/economics.js";
import { readPrice, suggestedPrices } from "../src/cost/prices.js";
import { chooseUtility, flowsheetUtilities, raisedSteam, utilityAmounts } from "../src/cost/utilities.js";
import { ASSUMPTIONS, degC, utilityExchanger } from "../src/cost/sizes.js";
import { readProject } from "../src/ui/project.js";
import { run } from "../src/api/dispatcher.js";
import { resultSummary } from "../src/api/mcp.js";

const root = new URL("../", import.meta.url), read = f => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const REC = read("validation/data/cost/operating-cost.json"), PY = read("validation/fixtures/operating-cost.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-300), `${what}: ${a} against ${b}`);
const bad = (f, re) => assert.throws(f, e => e.code === "BAD_INPUT" && re.test(e.message), String(re));
const usd = (price, per, more = {}) => ({ price, per, currency: "USD", ...more });
const EXAMPLES = readdirSync(new URL("examples/", root)).filter(f => f.endsWith(".chepta.json")), done = new Map();
const solve = f => done.get(f) ?? (done.set(f, { project: read(`examples/${f}`), result: flowsheetRun(read(`examples/${f}`)).result }), done.get(f));
const RECYCLE = "flowsheet-recycle.chepta.json";
const FULL = { hours_per_year: 8000, product: { stream: "S3", component: "ethanol" }, streams: { S1: usd(0.7, "kg", { of: "ethanol" }), S6: usd(5, "t", { role: "waste" }) }, utilities: { steam: usd(25, "t") }, labour: { people: 5, ...usd(50000, "year") } };

// ---------------------------------------------------------------- 1. EPA

test("EPA's worked example, its recovery factors and its discount factors", () => {
  const e = REC.epa;
  for (const name of ["limestone", "buffered lime"]) {
    const s = e[name], net = s.gypsum - s.om - s.parasitic, flows = [-s.capital, ...Array.from({ length: 10 }, (_, k) => net + (k === 9 ? s.salvage : 0))];
    assert.deepEqual(flows, PY.epa[name].flows); assert.equal(Math.round(netPresentValue(flows, e.interest_that_gives_the_table)), s.npv, name);
  }
  for (const [i, n, v] of e.capital_recovery.rows) assert.ok(Math.abs(capitalRecoveryFactor(i, n) - v) < 1e-5, `${i}, ${n}`);
  e.discount.factors.forEach((v, k) => assert.ok(Math.abs(netPresentValue([...Array(k + 1).fill(0), 1], 0.07) - v) < 1e-4));
  // the simple payback of its text: 200,000 / 1,200 and 180,000 / 600
  assert.deepEqual([paybackYears(200000, 1200), paybackYears(180000, 600)].map(Math.round), e.payback_text_years);
  assert.equal(paybackYears(1, 0), null); assert.equal(capitalRecoveryFactor(0, 20), 0.05);
  bad(() => capitalRecoveryFactor(10, 20), /such as 0.1 for 10 %/); bad(() => capitalRecoveryFactor(0.1, 2.5), /whole number/);
});

// ---------------------------------------------------------------- 2. a published plant

test("Davis et al. 2013, line by line with its own quantities and prices", () => {
  const d = REC.davis, c = d.capital, isbl = Object.values(c.isbl_installed).reduce((a, b) => a + b, 0), lb = 0.45359237, streams = [], prices = {};
  d.raw_materials.forEach((r, k) => { streams.push({ id: `R${k}`, direction: "in", kg_h: r.lb_h * lb }); prices[`R${k}`] = usd(r.USD_per_short_ton, "short ton"); });
  streams.push({ id: "ASH", direction: "out", kg_h: d.waste[0].lb_h * lb }, { id: "RDB", direction: "out", kg_h: d.product.kg_h }); prices.ASH = usd(d.waste[0].USD_per_short_ton, "short ton", { role: "waste" });
  const o = operatingCostOf({ streams, made: d.electricity_sold.map((e, k) => ({ id: `G${k}`, kW: e.kW })), capital: { by_type: { price: c.fixed_capital, range: [c.fixed_capital, c.fixed_capital] }, installed_equipment: isbl } },
    { product: { stream: "RDB" }, streams: prices, utilities: { "electricity sold": usd(0.0572, "kWh") }, sell_power: true, labour: { people: 1, ...usd(d.salaries, "year") } });
  assert.equal(o.complete, true); assert.equal(o.hours_per_year, 7884);
  const year = id => o.lines.find(l => l.id === id).cost_year;
  PY.davis.lines.slice(0, 22).forEach((r, k) => near(year(k < 21 ? `R${k}` : "ASH"), r.MMUSD_year * 1e6, 1e-9, r.name));
  // against the printed table: every line of money to the rounding of its quantity, the totals within 0.1 %
  PY.davis.lines.forEach(r => assert.ok(Math.abs(r.USD_h - r.printed_USD_h) <= r.rounding, r.name));
  near(o.groups["raw materials"] + o.groups.waste + o.groups.utilities, d.variable_total.MMUSD_year * 1e6, 1e-3, "variable cost");
  near(year("overhead"), d.labour_burden, 1e-6, "labour burden"); near(year("maintenance"), d.maintenance, 1e-4, "maintenance"); near(year("insurance"), d.insurance, 1e-4, "insurance");
  near(o.groups.labour + o.groups["plant upkeep"], d.fixed_total_MMUSD * 1e6, 1e-3, "fixed cost");
  // the simple recovery factor, without income tax, construction time and start-up, gives less than the report's cash flow: 4.80 against 5.35 $ per gallon
  const gal = o.year_total.price / 1e6 / d.product.MMgal_year; near(gal, PY.davis.simple.USD_gal, 1e-9, "$ per gallon"); assert.equal(gal.toFixed(2), "4.80");
  near(o.cost_per_kg.price, PY.davis.simple.USD_kg, 1e-9, "$ per kg");
  // and the difference is explained: the report's own worksheet, recalculated in Python, meets its printed sales, and falls to ours when those three are taken out
  near(PY.davis.worksheet.sales, PY.davis.worksheet.printed_sales, 1e-4, "the report's worksheet"); near(PY.davis.worksheet.steps_USD_gal["also without the loan"], gal, 0.003, "what is left");
});

// ---------------------------------------------------------------- 3. by hand

const HAND = PY.by_hand, C = HAND.case;
const plain = () => ({ streams: [{ id: "FEED", direction: "in", kg_h: C.feed_kg_h }, { id: "PRODUCT", direction: "out", kg_h: C.product_kg_h }, { id: "WASTE", direction: "out", kg_h: C.waste_kg_h }],
  uses: [{ id: "E1", utility: "steam", T_K: 398.15, amounts: { GJ: C.steam_kW * 0.0036 } }, { id: "E2", utility: "cooling water", amounts: { GJ: C.cooling_kW * 0.0036 } }], power: [{ id: "P1", kW: C.shaft_kW / C.motor }], capital: { by_type: { price: C.plant, range: [C.low, C.high] } } });
const settings = () => ({ hours_per_year: C.hours, product: { stream: "PRODUCT", price: usd(C.product_price, "kg") }, streams: { FEED: usd(C.feed_price, "kg"), WASTE: usd(C.waste_price_t, "t", { role: "waste" }) },
  utilities: { steam: usd(C.steam_price_GJ, "GJ"), "cooling water": usd(C.cooling_price_GJ, "GJ"), electricity: usd(C.electricity_kWh, "kWh") }, labour: { people: C.people, ...usd(C.salary, "year") }, interest: C.interest, years: C.years });

test("a small plant by hand: every line, the cost per kg, the range, the present value and the payback", () => {
  const o = operatingCostOf(plain(), settings()), cost = id => o.lines.find(l => l.id === id).cost_year;
  for (const [id, k] of [["FEED", "feed"], ["WASTE", "waste"], ["steam 125 °C", "steam"], ["cooling water", "cooling"], ["electricity", "electricity"], ["salaries", "salaries"], ["overhead", "overhead"]]) near(cost(id), HAND.lines[k], 1e-12, k);
  for (const [id, k] of [["maintenance", "maintenance"], ["insurance", "insurance"], ["plant", "recovery"], ["stocks", "stocks"]]) near(cost(id), HAND.per_plant[k] * C.plant, 1e-9, k);
  near(o.cost_per_kg.price, HAND.per_kg, 1e-9, "per kg"); o.cost_per_kg.range.forEach((x, k) => near(x, HAND.range[k], 1e-9, "range")); near(o.running_year, HAND.running, 1e-9, "running");
  near(o.profit.npv.price, HAND.npv, 1e-9, "present value"); near(o.profit.payback_years, HAND.payback, 1e-9, "payback");
  assert.equal(o.complete, true); assert.equal(o.cost_per_kg.text, "0.53 $ per kg"); near(o.lines.reduce((s, l) => s + l.share, 0), 1, 1e-12, "shares");
  // sold at its own cost the plant is worth exactly nothing, whatever the interest
  const s = settings(); s.product.price.price = o.cost_per_kg.price; assert.ok(Math.abs(operatingCostOf(plain(), s).profit.npv.price) < 1e-3);
});

test("what matters most: each end is what a second calculation with that value gives; the reason and the source stand beside it", () => {
  const base = operatingCostOf(plain(), settings()), again = f => { const p = plain(), s = settings(); f(p, s); return operatingCostOf(p, s).cost_per_kg.price - base.cost_per_kg.price; }, of = re => base.matters.find(m => re.test(m.what));
  const same = (re, low, high) => { near(of(re).low.change_per_kg, again(low), 1e-9, `${re}, low`); near(of(re).high.change_per_kg, again(high), 1e-9, `${re}, high`); };
  same(/interest, 5 to 15 %/, (p, s) => { s.interest = 0.05; }, (p, s) => { s.interest = 0.15; }); same(/labour, −50 % to \+50 %/, (p, s) => { s.labour.price *= 0.5; }, (p, s) => { s.labour.price *= 1.5; });
  // the plant: its own range; the feed: as in a published study
  same(/cost of the plant/, p => { p.capital.by_type.price = C.low; }, p => { p.capital.by_type.price = C.high; }); assert.match(of(/cost of the plant/).reason, /range of this estimate/);
  same(/FEED, −33 % to \+33 %/, (p, s) => { s.streams.FEED.price *= 1 - 0.3333333333; }, (p, s) => { s.streams.FEED.price *= 1.3333333333; }); assert.equal(of(/FEED/).source, "swanson-2010"); assert.match(base.matters[0].what, /FEED/);
  same(/hours/, (p, s) => { s.hours_per_year *= 0.9; }, (p, s) => { s.hours_per_year = Math.min(8760, 1.1 * s.hours_per_year); });
  assert.equal(of(/size of the plant/).source, "inl-2022"); assert.ok(base.sources["inl-2022"].link); assert.match(operatingText(base), /Size of the plant: the plant cost grows with the size to the power 0\.65/);
  assert.equal(operatingCostOf(plain(), { ...settings(), ranges: { plant_exponent: 0.8 } }).size_exponents.plant, 0.8); bad(() => operatingCostOf(plain(), { ...settings(), ranges: { size: 2 } }), /ranges: size is \[low, high\]/);
});

test("the range: prices and plant independent, the root of the sum of squares; income turns its ends round", () => {
  const s = settings(); s.streams.FEED = { ...s.streams.FEED, low: 0.2, high: 0.5 }; s.streams.WASTE = usd(40, "t", { role: "by-product", low: 30, high: 90 });
  const o = operatingCostOf(plain(), s), h = C.hours, k = Object.values(HAND.per_plant).reduce((a, b) => a + b, 0), feed = C.feed_kg_h * h, by = C.waste_kg_h / 1000 * h, t = o.year_total;
  near(t.price - t.range[0], Math.hypot(0.1 * feed, 50 * by, k * (C.plant - C.low)), 1e-9, "down"); near(t.range[1] - t.price, Math.hypot(0.2 * feed, 10 * by, k * (C.high - C.plant)), 1e-9, "up");
  assert.equal(o.groups["by-products"], -40 * by);
});

// ---------------------------------------------------------------- 4. missing, never zero

test("whatever has no price is named, the total says at least, and an unsold stream is not guessed to be waste", () => {
  const s = settings(); delete s.streams.WASTE; delete s.utilities.electricity; delete s.labour;
  const o = operatingCostOf({ ...plain(), capital: { ...plain().capital, missing: [{ id: "R1", kind: "reactor vessel" }] } }, s);
  assert.deepEqual(o.missing.map(m => [m.what, m.id, m.effect]), [["price", "WASTE", "unknown"], ["price", "electricity", "raises"], ["labour", "labour", "raises"], ["machine", "R1", "raises"]]);
  assert.match(o.cost_per_kg.text, /^at least .* per kg, before any income from WASTE$/); assert.equal(o.profit.npv.at_most, true); assert.equal(o.lines.find(l => l.id === "electricity").cost_year, null);
  assert.match(operatingText(o).split("\n")[1], /^Not complete, 4 things are missing: price of WASTE, price of electricity, labour, machine R1/);
  // a price of 0 is an answer
  const free = settings(); free.streams.WASTE = usd(0, "t", { role: "waste" }); assert.equal(operatingCostOf(plain(), free).complete, true);
  // no plant cost: named; your own plant cost takes its place
  const none = operatingCostOf({ ...plain(), capital: null }, settings()); assert.equal(none.missing[0].what, "plant"); assert.equal(none.profit, null);
  const own = operatingCostOf({ ...plain(), capital: null }, { ...settings(), plant_cost: { price: C.plant, currency: "USD", low: C.low, high: C.high } }); near(own.cost_per_kg.price, HAND.per_kg, 1e-9, "own plant cost"); assert.equal(own.complete, true);
});

test("a wrong setting is refused with what is known", () => {
  bad(() => checkOperating({ hours: 8000 }), /unknown field "hours"/); bad(() => checkOperating({ hours_per_year: 9000 }), /at most 8760/); bad(() => checkOperating({ interest: 10 }), /0.1 for 10 %/);
  bad(() => checkOperating({ streams: { S1: { price: 5, per: "kg" } } }), /"USD" or "EUR"/); bad(() => checkOperating({ streams: { S1: usd(5, "kWh") } }), /"per" says/); bad(() => checkOperating({ streams: { S1: usd(5, "kg", { role: "gift" }) } }), /role is/);
  bad(() => checkOperating({ streams: { S1: usd(5, "kg", { low: 6 }) } }), /must be at most the price/); bad(() => checkOperating({ utilities: { gas: usd(1, "GJ") } }), /unknown field "gas"/); bad(() => checkOperating({ labour: { people: 3, ...usd(30, "hour") } }), /hours_per_person/);
  bad(() => checkOperating({ utilities: { electricity: { suggested: "gas-us-2025" } } }), /is for fuel, not for electricity.*electricity-us-2025/); bad(() => checkOperating({ utilities: { steam: { suggested: "steam" } } }), /no suggested price/);
  const s = settings(); delete s.streams.WASTE.role; bad(() => operatingCostOf(plain(), s), /say its role/); const w = settings(); w.streams.FEED.role = "waste"; bad(() => operatingCostOf(plain(), w), /enters the plant/);
  const m = settings(); m.utilities.steam = usd(20, "t"); bad(() => operatingCostOf(plain(), m), /steam.*cannot be used, because that amount is not known/);
});

test("suggested prices agree with the printed statistics, and none is used unless it is named", () => {
  const by = Object.fromEntries(suggestedPrices().map(s => [s.id, s]));
  assert.equal(by["electricity-us-2025"].price, 0.0851); near(by["gas-us-2025"].price, 5 / 1.037 / 1.05505585262, 1e-5, "gas"); near(by["electricity-de-2025"].price, (0.1932 + 0.1922) / 2, 1e-5, "Germany");
  for (const s of REC.suggested) assert.ok(by[s.id] && s.where && s.printed.values.length, s.id);
  const p = readPrice({ suggested: "electricity-de-2025" }, "x", { what: "electricity" }); near(p.value, 0.1927 * PY.EUR / 0.0036, 1e-9, "€ per kWh in $ per GJ"); assert.match(p.how, /official statistics, chosen by you: Germany/);
  const s = settings(); delete s.utilities.electricity; assert.equal(operatingCostOf(plain(), s).missing[0].id, "electricity");
  assert.match(readPrice(usd(1, "kg", { year: 2022 }), "x").how, /a price of 2022, not moved to 2025/);
});

// ---------------------------------------------------------------- 5. the utilities

const usual = (over = {}) => k => over[k] ?? ASSUMPTIONS[k]?.value ?? null;

test("the utility is the one of the machine list, over a grid of temperatures, with and without steam levels", () => {
  let steams = 0, cools = 0, fires = 0, none = 0;
  for (const over of [{}, { steam_levels_K: [398, 448, 523] }]) for (let a = 255; a <= 700; a += 12.5) for (let b = 255; b <= 700; b += 12.5) for (const Q of [100, -100]) {
    if (Q > 0 ? b < a : b > a) continue;
    const get = usual(over), u = chooseUtility({ duty_kW: Q, T_in_K: a, T_out_K: b }, get), what = `${Q}, ${a} to ${b}`;
    let x; try { x = utilityExchanger({ duty_kW: Q, T_in_K: a, T_out_K: b, side: "water" }, get); } catch { assert.ok(u.undecided, what); none++; continue; }
    if (x.fired) { assert.equal(u.utility, "fuel", what); fires++; continue; }
    const text = x.assumptions.join(" ");
    if (Q > 0) { assert.ok(text.includes(`condensing steam at ${degC(u.T_K)}`), what); steams++; } else { assert.ok(text.includes(`cooled by ${u.utility}, ${degC(u.T_in_K)} to ${degC(u.T_out_K)}`), what); cools++; }
  }
  assert.ok(steams > 300 && cools > 300 && fires > 50 && none > 5, `${[steams, cools, fires, none]}`);
});

test("amounts: steam by its heat of condensation, water by its warming, fuel by the efficiency", () => {
  near(utilityAmounts(1000, { utility: "steam", T_K: 393.361 }).kg, 3.6e6 / 2201.6, 1e-4, "steam of 2 bar");        // IAPWS: 2,201.6 kJ/kg at 120.2 °C
  near(utilityAmounts(1000, { utility: "cooling water", T_in_K: 293.15, T_out_K: 303.15 }).m3, 3.6e6 / 41.8 / 998.2, 2e-3, "cooling water");
  assert.equal(utilityAmounts(1000, { utility: "fuel" }, 0.8).GJ, 4.5); assert.deepEqual(utilityAmounts(1000, { utility: "fuel" }), {});
});

test("all example projects run; every heated or cooled machine of the list has its utility, and nothing is left out in silence", () => {
  assert.equal(EXAMPLES.length, 16);
  for (const f of EXAMPLES) {
    const { project, result } = solve(f), c = costFlowsheet(project, result, { operating: true }), o = c.operating, u = o.utilities;
    assert.ok(o.missing.length > 0 && o.year_total.at_least, f); assert.equal(o.profit, null);
    // (an exchanger between two streams of the plant needs none: the brine example heats its feed with its product)
    const between = new Set(project.flowsheet.blocks.filter(b => b.type === "hx").map(b => b.id));
    for (const m of listMachines(project, result).machines.filter(m => m.size.duty_kW > 0 && m.block && !between.has(m.block) && !/effect[23]/.test(m.id))) assert.ok([...u.uses, ...o.missing].some(x => x.id === m.id), `${f}: ${m.id}`);
    for (const x of u.uses) { const m = c.machines.find(y => y.id === x.id); if (x.utility === "steam" && !/effect/.test(x.id)) assert.ok(m.assumptions.join(" ").includes(degC(x.T_K)), `${f}: ${x.id}`); }
    const text = operatingText(o); assert.match(text, /To complete it:/); assert.ok(!/undefined|NaN|null/.test(text), f); assert.ok(!("operating" in costFlowsheet(project, result)), "only when asked");
  }
});

test("a recycle is not bought, a purge counts once, and the streams balance", () => {
  const { project, result } = solve(RECYCLE), o = costFlowsheet(project, result, { operating: { ...FULL, streams: { ...FULL.streams, S5: usd(9, "kg") } } }).operating;
  assert.deepEqual(o.lines.filter(l => l.amount?.unit === "kg/h").map(l => l.id), ["S1", "S6"]);
  assert.match(o.warnings.find(w => w.id === "S5").message, /stays inside the plant/);
  near(result.streams.S1.mass_kg_h, result.streams.S3.mass_kg_h + result.streams.S6.mass_kg_h, 1e-6, "in = out"); near(o.lines[1].amount.value, result.streams.S6.mass_kg_h, 1e-9, "purge");
  // only the ethanol of the feed is paid, only the ethanol of S3 is product
  const i = result.components.indexOf("ethanol"), M = 46.068; near(o.lines[0].amount.value, result.streams.S1.flows[i] * M, 1e-4, "ethanol in"); near(o.product.kg_h, result.streams.S3.flows[i] * M, 1e-4, "ethanol out");
});

test("a column with its feed pump: condenser, reboiler and both pumps are found, by the ids of the machine list", () => {
  const doc = { components: ["methanol", "water"], thermo: { model: "NRTL" }, blocks: [{ id: "F", type: "feed", spec: { flow_kmol_h: { methanol: 50, water: 50 }, T_K: 320, P_kPa: 101.325 } }, { id: "P1", type: "pump", spec: { P_kPa: 300, efficiency: 0.7 } },
    { id: "V", type: "valve", spec: { P_kPa: 101.325 } }, { id: "T1", type: "column", spec: { mode: "rigorous", stages: 12, feed_stage: 7, P_kPa: 101.325, condenser: "total", reflux_ratio: 1.5, distillate_kmol_h: 50 } }, { id: "D", type: "product" }, { id: "B", type: "product" }],
    streams: [{ id: "S1", from: "F.out", to: "P1.in" }, { id: "S2", from: "P1.out", to: "V.in" }, { id: "S3", from: "V.out", to: "T1.in" }, { id: "S4", from: "T1.distillate", to: "D.in" }, { id: "S5", from: "T1.bottoms", to: "B.in" }] };
  const { result } = flowsheetRun({ fugacity_project: 2, workbench: {}, flowsheet: doc }), st = result.blocks.T1.state, c = costFlowsheet(doc, result, { operating: true, assumptions: { steam_levels_K: [398.15, 448.15] } }), u = c.operating.utilities;
  assert.deepEqual(u.uses.map(x => [x.id, x.utility, x.T_K ?? null]), [["T1-condenser", "cooling water", null], ["T1-reboiler", "steam", 398.15]]); near(u.uses[0].duty_kW, st.condenser_kW, 1e-12, "condenser"); near(u.uses[1].duty_kW, st.reboiler_kW, 1e-12, "reboiler");
  assert.deepEqual(u.power.map(p => p.id), ["P1", "T1-reflux-pump"]); near(u.power[0].kW, result.blocks.P1.state.power_kW / 0.95, 1e-12, "pump");
  // two pumps side by side share the flow: the power stays that of the simulation
  const two = costFlowsheet(doc, result, { operating: true, machines: { P1: { number: 2 } } }).operating.utilities.power[0]; near(two.kW, u.power[0].kW, 1e-12, "two pumps");
  // a machine that is left out of the list still needs its steam
  const out = costFlowsheet(doc, result, { operating: true, machines: { "T1-reboiler": { leave_out: true } } }).operating.utilities.uses; assert.ok(out.some(x => x.id === "T1-reboiler"));
});

/** Blocks with a hand-made result: pure numbers, nothing is solved. */
function made(blocks, energyStreams = []) {
  const doc = { components: ["water"], thermo: { model: "ideal" }, blocks: [], streams: [], ...(energyStreams.length ? { energyStreams } : {}) }, result = { components: ["water"], blocks: {}, streams: {} };
  for (const [id, { type, spec = {}, T, ...r }] of Object.entries(blocks)) {
    doc.blocks.push({ id, type, spec }, { id: `${id}F`, type: "feed", spec: {} }, { id: `${id}P`, type: "product" }); result.blocks[id] = { type, duty_kW: 0, ...r };
    [[`${id}F.out`, `${id}.in`, T[0]], [`${id}.out`, `${id}P.in`, T[1]]].forEach(([from, to, T_K], k) => { doc.streams.push({ id: `${id}${k}`, from, to }); result.streams[`${id}${k}`] = { F_kmol_h: 10, flows: [10], T_K, P_kPa: 100 }; });
  }
  return [doc, result];
}

test("steam and power made in the plant are an income only when you say so", () => {
  const tubes = { reaction: { kinetic: { kind: "pfr", tubes: 100 } } };
  const [doc, r] = made({ R1: { type: "pfr", duty_kW: -5000, T: [500, 520], ...tubes }, E1: { type: "heater", duty_kW: -1000, T: [600, 480] }, E2: { type: "heater", duty_kW: -1000, T: [360, 320] } });
  const now = flowsheetUtilities(doc, r), get = o => flowsheetUtilities(doc, r, o);
  assert.deepEqual(now.uses.map(u => [u.id, u.utility]), [["E1", "cooling water"], ["E2", "cooling water"]]); assert.deepEqual(now.raised, []); assert.match(now.notes.join(" "), /R1: 5,000 kW leave.*Neither a cost nor an income/); assert.match(now.notes.join(" "), /E1 is hot enough to raise steam/);
  const some = get({ raise_steam: ["R1"], assumptions: { steam_levels_K: [448, 505] } }); assert.deepEqual(some.raised.map(u => [u.id, u.T_K]), [["R1", 505]]); assert.equal(some.uses.length, 2);
  const all = get({ raise_steam: true }); assert.deepEqual(all.raised.map(u => [u.id, u.T_K]), [["R1", 495], ["E1", 455]]); assert.deepEqual(all.uses.map(u => u.id), ["E2"]);
  assert.match(get({ raise_steam: ["E2"] }).undecided[0].reason, /cannot raise steam/); assert.equal(raisedSteam(390, usual()), null);
  const p = { ...plain(), raised: all.raised, made: [{ id: "X1", kW: 200 }] }, o = operatingCostOf(p, settings()), steam = o.lines.filter(l => l.cost_year < 0);
  assert.deepEqual(steam.map(l => l.name), ["steam raised, income, 221.9 °C", "steam raised, income, 181.9 °C"]); near(steam[0].cost_year, -18 * 10 * C.hours, 1e-9, "5 MW at 10 $/GJ"); assert.match(o.notes.join(" "), /X1 could make 200 kW/);
  near(operatingCostOf(p, { ...settings(), sell_power: true }).lines.find(l => l.id === "electricity sold").cost_year, -200 * 0.1 * C.hours, 1e-9, "power sold");
});

test("a fired heater asks for its efficiency; joined blocks need no utility; a duty nobody can place is named", () => {
  const [doc, r] = made({ H1: { type: "heater", duty_kW: 4000, T: [600, 700] }, A: { type: "heater", duty_kW: -500, T: [400, 350] }, B: { type: "heater", duty_kW: 500, T: [300, 340] }, C1: { type: "heater", duty_kW: -300, T: [260, 240] } }, [{ id: "Q1", from: "A", to: "B" }]);
  const u = flowsheetUtilities(doc, r); assert.deepEqual(u.undecided.map(x => [x.id, x.field ?? null]), [["H1", "fired_heater_efficiency"], ["C1", null]]); assert.match(u.undecided[1].reason, /no coolant of the list is cold enough/); assert.deepEqual(u.uses.map(x => x.id), ["H1"]);
  const f = flowsheetUtilities(doc, r, { fired_heater_efficiency: 0.8 }); near(f.uses[0].amounts.GJ, 18, 1e-12, "fuel"); assert.equal(f.undecided.length, 1);
  const s = settings(); s.utilities.fuel = usd(5, "GJ"); near(operatingCostOf({ ...plain(), uses: f.uses }, s).lines.find(l => l.id === "fuel").cost_year, 18 * 5 * C.hours, 1e-12, "fuel cost");
});

test("steam by level: each duty pays the lowest priced level that is hot enough", () => {
  const p = { ...plain(), uses: [398.15, 448.15, 523.15].map((T_K, k) => ({ id: `E${k}`, utility: "steam", T_K, amounts: { kg: 1000, GJ: 2 } })) }, s = settings(); s.utilities.steam = [usd(30, "t", { T_K: 448.15 }), usd(20, "t", { T_K: 398.15 })];
  const o = operatingCostOf(p, s), l = o.lines.filter(x => /^steam/.test(x.id)); assert.deepEqual(l.map(x => x.cost_year), [20 * C.hours, 30 * C.hours, null]); assert.match(o.missing[0].text, /250 °C.*no price for steam that hot/);
});

test("equipment that is not simulated: its power counts, a power that is not given is named, a tank needs none", () => {
  const { project, result } = solve(RECYCLE), items = [{ id: "K-1", kind: "belt-conveyor", size: { width_in: 24, length_m: 20 }, number: 2, power_kW: 7.5 }, { id: "K-2", kind: "belt-conveyor", size: { width_in: 24, length_m: 20 } }, { id: "TK-1", kind: "storage tank", size: { volume_m3: 500 }, material: "carbon steel", pressure_bar: 0 }];
  const o = costFlowsheet({ ...project, fugacity_project: 15, cost: { items } }, result, { operating: FULL }).operating;
  assert.deepEqual(o.utilities.power.map(p => [p.id, p.kW]), [["K-1", 15]]); assert.deepEqual(o.missing.map(m => `${m.what} ${m.id}`), ["power K-2", "price electricity"]);
});

// ---------------------------------------------------------------- 6. project, private prices, command line, assistant

test("the settings are kept in the project, private prices never, and the plain cost answer does not change", () => {
  const { project, result } = solve(RECYCLE), before = costFlowsheet(project, result), c = costFlowsheet(project, result, { operating: FULL }), { operating, cost_section, sources, beside, ...rest } = c, { cost_section: _, sources: __, beside: ___, ...plainRest } = before;
  assert.deepEqual(rest, plainRest); assert.equal(beside.items[0].state, "bought", "a price of steam holds the boiler"); assert.equal(before.beside.items[0].state, "open"); assert.equal(operating.complete, true);
  const saved = readProject(saveCost(project, cost_section)); assert.deepEqual(saved.cost.operating, FULL); near(costFlowsheet(saved, result).operating.cost_per_kg.price, operating.cost_per_kg.price, 1e-12, "from the file");
  assert.equal(costFlowsheet(saved, result, { operating: { hours_per_year: 4000 } }).operating.hours_per_year, 4000); assert.equal(costFlowsheet(saved, result, { operating: false }).operating, undefined);
  // private prices: 71113 and 0.81234 must not be saved
  const { streams, ...open } = FULL, secret = { streams: { S1: usd(0.81234, "kg", { of: "ethanol" }), S6: usd(71.113, "t", { role: "waste" }) } }, p = costFlowsheet(project, result, { operating: open, operating_prices: secret });
  assert.equal(p.operating.complete, true); assert.deepEqual(p.cost_section.operating_price_file, { used: true }); assert.ok(!/81234|71\.113|streams/.test(JSON.stringify(p.cost_section)));
  assert.match(costFlowsheet(saveCost(project, p.cost_section), result).operating.warnings[0].message, /not kept in the project/);
  assert.throws(() => readProject({ ...project, fugacity_project: 15, cost: { operating_price_file: { used: true, prices: 1 } } }), /the prices stay with you/); assert.throws(() => readProject({ ...project, fugacity_project: 15, cost: { operating: { wages: 1 } } }), /cost.operating: the settings: unknown field "wages"/);
  bad(() => costFlowsheet(project, result, { operating_prices: { interest: 0.1 } }), /Your operating prices: unknown field "interest"/);
  const schema = read("docs/schema/project-15.json").properties.cost.properties; for (const k of Object.keys(CHEPTA.costFlowsheet(project, result, { operating: FULL }).cost_section.operating)) assert.ok(schema.operating.properties[k], k); assert.ok(schema.operating_price_file);
  assert.match(costText(c), /^RUNNING THE PLANT\n\nCost of ethanol in S3: /); assert.match(costSummary(c).text, /Cost of ethanol in S3/); assert.match(costCsv(before), /^id,block/);
});

test("command line and assistant give the same number, with the missing things first", async () => {
  const dir = mkdtempSync(join(tmpdir(), "chepta-op-")), cli = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL("bin/chepta.mjs", root)), "cost", ...a], { encoding: "utf8" });
  try {
    const f = join(dir, "s.json"), out = join(dir, "p.json"), example = fileURLToPath(new URL(`examples/${RECYCLE}`, root)); writeFileSync(f, JSON.stringify(FULL));
    const a = cli(example, "--operating-settings", f, "--save", out, "--format", "json"); assert.equal(a.status, 0, a.stderr);
    const { project, result } = solve(RECYCLE), mine = costFlowsheet(project, result, { operating: FULL }).operating.cost_per_kg.price; near(JSON.parse(a.stdout).value.operating.cost_per_kg.price, mine, 1e-9, "command line"); assert.deepEqual(JSON.parse(readFileSync(out, "utf8")).cost.operating, FULL);
    assert.match(cli("--suggested-prices").stdout, /electricity-us-2025 +0.0851 USD per kWh/);
    const r = await run({ capability: "cost_flowsheet", input: { project, form: "summary", operating: true } }); assert.equal(r.outcome, "ok"); assert.match(resultSummary(r), /Not complete, 6 things are missing[\s\S]*Running cost, missing: Which stream is the main product\?/);
    const w = await run({ capability: "cost_flowsheet", input: { project, operating: { hours: 1 } } }); assert.equal(w.outcome, "invalid_input");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the defaults are those of the record, each with its source and place", () => {
  for (const [k, d] of Object.entries(REC.defaults)) { assert.equal(DEFAULTS[k], d.value); assert.ok(d.source && d.where, k); }
  const o = operatingCostOf(plain(), settings()); assert.deepEqual(o.assumptions.filter(a => a.yours).map(a => a.key), ["hours_per_year", "interest", "years"]); assert.ok(o.sources["epa-ccm-2017"].link);
  assert.ok(pricePlant([{ id: "V", kind: "drum", size: { volume_m3: 5 }, pressure_bar: 3, material: "carbon steel", number: 1 }]).installed.by_type.price > 0);
});

test("small costs per kg keep their figures: 0.013 $ is not 0.01 $", () => {
  assert.deepEqual([0.013, 0.099, 0.001, 0.0567, 0.1, 0.861, 1.2, 15.36, 1234, -0.0042, 0].map(perKgText),
    ["0.013 $", "0.099 $", "0.001 $", "0.0567 $", "0.10 $", "0.86 $", "1.20 $", "15.4 $", "1,234 $", "-0.0042 $", "0.00 $"]);
});
