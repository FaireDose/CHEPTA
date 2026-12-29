// The cost per kg with income tax, building time, start-up and a loan (src/cost/after-tax.js, operating.js; decision 2026-12-27-06).
// References: the cash-flow tables of Davis et al. 2013 and Humbird et al. 2011 (NREL), as printed; IRS Publication 946, Table A-1; a case for a calculator and
// 150 made-up plants, all calculated without this code by validation/python/after_tax_cost.py. Prices typed in here are invented, except those of the reports.
// Method (docs/METHOD_SELECTION.md): the examples as they are; nothing is judged on the thermodynamics.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import "../src/index.js";
import { flowsheetRun } from "../src/flowsheet/document.js";
import { costFlowsheet, saveCost } from "../src/cost/cost.js";
import { AFTER_TAX_DEFAULTS, cashFlow, priceAtReturn, returnOf, termsOf, writeOff } from "../src/cost/after-tax.js";
import { checkOperating, mergeOperating } from "../src/cost/operating-settings.js";
import { operatingCostOf } from "../src/cost/operating.js";
import { operatingCsv, operatingSummary, operatingText } from "../src/cost/operating-report.js";
import { readProject } from "../src/ui/project.js";
import { run } from "../src/api/dispatcher.js";

const root = new URL("../", import.meta.url), read = f => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const REC = read("validation/data/cost/after-tax-cost.json"), OLD = read("validation/data/cost/operating-cost.json").davis, PY = read("validation/fixtures/after-tax-cost.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-300), `${what}: ${a} against ${b}`);
const within = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a} against ${b}`);
const bad = (f, re) => assert.throws(f, e => e.code === "BAD_INPUT" && re.test(e.message), String(re));
const usd = (price, per, more = {}) => ({ price, per, currency: "USD", ...more });

// ---------------------------------------------------------------- 1. two published cash-flow tables

/** A report's plant in the terms of after-tax.js. */
function report(name) {
  const p = REC[name], q = p.inputs, t = p.terms, plant = q.general_plant + q.steam_plant;
  const set = { tax: t.tax, depreciation_years: 7, steam_plant: q.steam_plant / plant, building: t.building, startup_months: t.startup_months, loan: t.loan, loan_interest: t.loan_interest, loan_years: t.loan_years };
  return { p, q, set, plant: { kg: p.MMgal_year * 1e6, income: q.by_product, raw: q.feedstock, variable: q.other_variable, fixed: q.fixed, plant, stock: q.working_capital, land: q.land, extra: Object.fromEntries(q.bag_years.map(y => [y, q.bags])) }, terms: termsOf(set, { interest: t.interest, years: t.years }) };
}

for (const [name, dollars] of [["davis_2013", 10], ["humbird_2011", 10]]) test(`${name}: every printed line of every year, to ${dollars} $ in millions`, () => {
  const { p, q, plant, terms } = report(name), { rows } = cashFlow(plant, terms, q.sales / plant.kg), run = rows.filter(r => r.year > 0), v = r => (1 + terms.interest) ** -r.year;
  rows.filter(r => r.year <= 0).forEach((r, k) => within(-r.flow * v(r), p.present_value_building[k], dollars, `money of building year ${k + 1}`));
  const pr = p.printed, written = y => (pr.general_depreciation[y] ?? 0) + (pr.steam_depreciation[y] ?? 0);
  pr.net_revenue.forEach((x, y) => {
    const r = run[y], cash = r.flow - r.back;
    for (const [what, ours, printed] of [["written off", r.written, written(y)], ["cost", r.cost, pr.total_cost[y]], ["interest", r.interest, pr.loan_interest[y] ?? 0], ["profit", r.profit, x], ["tax", r.tax, pr.income_tax[y]], ["cash", cash, pr.cash[y]]]) within(ours, printed, dollars, `year ${y + 1}, ${what}`);
    // the last year of humbird_2011 is printed with the discount factor of year 20: a slip of the report
    if (name === "humbird_2011" && y === 29) within(cash * 1.1 ** -20, pr.present_value[y], dollars, "year 30 with the printed factor"); else within(cash * v(r), pr.present_value[y], dollars, `year ${y + 1}, present value`);
  });
});

test("the goal: both prices within 1 %, the four effects of the first report within 0.02 $ per gallon", () => {
  const price = r => priceAtReturn(r.plant, r.terms), d = report("davis_2013"), h = report("humbird_2011");
  near(price(d), 5.35, 0.01, "Davis 2013"); near(price(h), 2.15, 0.01, "Humbird 2011");
  near(price(d) * d.plant.kg, d.q.sales, 1e-7, "its yearly sales"); assert.equal(price(d).toFixed(2), "5.36"); assert.equal(price(h).toFixed(2), "2.17");
  const out = PY.published.davis_2013.steps_USD_gal, set = structuredClone(d.set), at = () => priceAtReturn(d.plant, termsOf(set, { interest: 0.1, years: 30 }));
  let before = at();
  for (const [part, change, effect] of [["tax", { tax: 0 }, 0.34], ["startup", { startup_months: 0 }, 0.07], ["building", { building: [1] }, 0.13], ["loan", { loan: 0 }, 0]]) {
    Object.assign(set, change); const now = at(); within(before - now, effect, 0.02, part); near(now, out[`without ${part}`], 1e-9, part); before = now;
  }
});

test("the first report again, from its quantities and prices, through the settings of a project", () => {
  const d = report("davis_2013"), lb = 0.45359237, streams = [], prices = {}, c = OLD.capital, isbl = Object.values(c.isbl_installed).reduce((a, b) => a + b, 0);
  OLD.raw_materials.forEach((r, k) => { streams.push({ id: `R${k}`, direction: "in", kg_h: r.lb_h * lb }); prices[`R${k}`] = usd(r.USD_per_short_ton, "short ton"); });
  streams.push({ id: "ASH", direction: "out", kg_h: OLD.waste[0].lb_h * lb }, { id: "RDB", direction: "out", kg_h: OLD.product.kg_h }); prices.ASH = usd(OLD.waste[0].USD_per_short_ton, "short ton", { role: "waste" });
  const o = operatingCostOf({ streams, made: OLD.electricity_sold.map((e, k) => ({ id: `G${k}`, kW: e.kW })), capital: { by_type: { price: c.fixed_capital, range: [c.fixed_capital, c.fixed_capital] }, installed_equipment: isbl } },
    { product: { stream: "RDB" }, streams: prices, utilities: { "electricity sold": usd(0.0572, "kWh") }, sell_power: true, labour: { people: 1, ...usd(OLD.salaries, "year") }, method: "after tax", after_tax: { ...d.set, land: { price: c.land, currency: "USD" } } });
  const gal = OLD.product.MMgal_year * 1e6 / (OLD.product.kg_h * 7884), a = o.after_tax;
  assert.equal((o.cost_per_kg.price / gal).toFixed(2), "4.80"); near(a.cost_per_kg.price / gal, 5.35, 0.01, "$ per gallon");
  const adds = Object.fromEntries(a.steps.map(s => [s.key, s.adds / gal]));
  assert.deepEqual(a.steps.map(s => s.key), ["simple", "land", "loan", "building", "startup", "tax"]);
  for (const [k, x] of [["tax", 0.34], ["startup", 0.07], ["building", 0.13], ["loan", 0]]) within(adds[k], x, 0.02, k);
});

// ---------------------------------------------------------------- 2. independent calculations

test("the US tax schedule: each period adds up to the whole plant; a short life writes the rest off in its last year", () => {
  for (const years of [3, 5, 7, 10, 15, 20]) near(writeOff({ years }, 30).reduce((a, b) => a + b), 1, 1.1e-4, `${years} years`);
  writeOff({ years: 7 }, 8).slice(0, 3).forEach((x, k) => near(x, [0.1429, 0.2449, 0.1749][k], 1e-12, "7 years")); near(writeOff({ years: 7 }, 2)[1], 1 - 0.1429, 1e-9, "a life of two years");
  assert.deepEqual(writeOff({ us: false, years: 4 }, 5), [0.25, 0.25, 0.25, 0.25, 0]); near(writeOff({ years: 7, steam: 0.25 }, 30)[0], 0.75 * 0.1429 + 0.25 * 0.0375, 1e-12, "with a power plant");
});

test("150 made-up plants, half of them and more with loss years: the price equals Python's, found by halving", () => {
  let loss = 0;
  for (const [k, g] of PY.grid.entries()) {
    g.size += g.plant.raw + g.plant.variable + g.plant.fixed;
    const { interest, years, ...set } = g.terms, terms = termsOf(set, { interest, years }), p = priceAtReturn(g.plant, terms), r = cashFlow(g.plant, terms, p);
    within(p * g.plant.kg, g.price * g.plant.kg, 1e-9 * g.size, `plant ${k}`); within(r.npv, 0, 1e-9 * g.size, `plant ${k}, worth`); loss += g.loss_years > 0;
    // the slope that the solution rests on is the real one
    const more = cashFlow(g.plant, terms, p + 1e-7 * Math.max(1, Math.abs(p))).npv, less = cashFlow(g.plant, terms, p - 1e-7 * Math.max(1, Math.abs(p))).npv; assert.ok(less < r.npv + 1e-9 * g.size && more > r.npv - 1e-9 * g.size, `plant ${k}: the worth rises with the price`);
  }
  assert.ok(loss > 75, String(loss));
});

const HAND = PY.by_hand, C = HAND.case;
const hand = (more = {}) => operatingCostOf({ streams: [{ id: "FEED", direction: "in", kg_h: 25 }, { id: "PRODUCT", direction: "out", kg_h: C.kg / 8000 }] },
  { hours_per_year: 8000, product: { stream: "PRODUCT", ...more.product }, streams: { FEED: usd(1, "kg") }, labour: { people: 1, ...usd(100000, "year") }, shares: { overhead: 0, maintenance: 0, insurance: 0 }, plant_cost: { price: C.plant, currency: "USD", ...more.plant },
    interest: C.interest, years: C.years, working_capital: C.stock_share, method: "after tax", after_tax: { tax: C.tax, depreciation: "straight line", depreciation_years: 3, building: C.building, startup_months: C.startup_months, ...more.after_tax } });

test("the case for a calculator: price, every year, and what each part adds", () => {
  const o = hand(), a = o.after_tax;
  near(a.cost_per_kg.price, HAND.price, 1e-9, "price"); near(o.cost_per_kg.price, HAND.simple, 1e-9, "simple"); assert.equal(a.cost_per_kg.price.toFixed(2), "7.64");
  a.years.filter(y => y.year > 0).forEach((y, k) => { const p = HAND.years[k]; for (const [x, w] of [["kg", "kg"], ["sales", "sales"], ["cost", "cost"], ["written", "written"], ["profit", "profit"], ["tax", "tax"]]) near(y[x], p[w], 1e-9, `year ${k + 1}, ${x}`); near(y.flow - y.back, p.left, 1e-9, `year ${k + 1}, left`); });
  near(a.steps[0].per_kg, o.cost_per_kg.price, 1e-12, "without any part it is the simple method"); near(a.steps.at(-1).per_kg, a.cost_per_kg.price, 1e-12, "with all it is the answer");
  near(a.steps.slice(1).reduce((s, x) => s + x.adds, a.steps[0].per_kg), a.cost_per_kg.price, 1e-12, "the parts add up");
});

test("a selling price: at its own cost the plant is worth nothing and earns the interest; the return is the one that brings the worth to 0", () => {
  const cost = hand().after_tax.cost_per_kg.price, at = price => hand({ product: { price: usd(price, "kg") } }).after_tax;
  within(at(cost).profit.npv.price, 0, 1e-3, "worth"); near(at(cost).profit.return_per_year, 0.1, 1e-9, "return");
  const rich = at(12), flows = rich.years && cashFlow({ kg: C.kg, income: 0, raw: C.raw, variable: 0, fixed: C.fixed, plant: C.plant, stock: 45000, land: 0 }, termsOf({ tax: C.tax, depreciation: "straight line", depreciation_years: 3, building: C.building }, { interest: 0.1, years: 3 }), 12);
  near(rich.profit.npv.price, flows.npv, 1e-9, "worth at 12 $"); within(flows.flows.reduce((s, x, t) => s + x * (1 + rich.profit.return_per_year) ** -t, 0), 0, 1e-4, "worth at that return"); assert.match(rich.profit.text, /after tax: net present value .* return \d+\.\d % a year\.$/);
  assert.equal(at(1).profit.return_per_year, null); assert.match(at(1).profit.text, /never pays the plant back/);
  assert.equal(returnOf([-1, 3, -2.1]), null); assert.equal(returnOf([1, 1]), null); near(returnOf([-100, 110]), 0.1, 1e-9, "one year");
});

test("the range: prices and plant independent, a dearer plant and a dearer feed cost more", () => {
  const o = hand({ plant: { low: 450000, high: 1800000 } }), [lo, hi] = o.after_tax.cost_per_kg.range, single = p => hand({ plant: { price: p } }).after_tax.cost_per_kg.price;
  near(lo, single(450000), 1e-9, "low"); near(hi, single(1800000), 1e-9, "high");
  const both = hand({ plant: { low: 450000, high: 1800000 }, after_tax: { land: { price: 100000, currency: "USD", high: 300000 } } }).after_tax.cost_per_kg, land = hand({ after_tax: { land: { price: 300000, currency: "USD" } } }).after_tax.cost_per_kg.price;
  const alone = hand({ plant: { price: 1800000 }, after_tax: { land: { price: 100000, currency: "USD" } } }).after_tax.cost_per_kg.price;
  near(both.range[1] - both.price, Math.hypot(alone - both.price, land - both.price), 1e-9, "root of the sum of squares");
});

// ---------------------------------------------------------------- 3. settings, project, words

test("the settings: the starting values have a source and a place, wrong ones are refused in words, two sets are laid over each other", () => {
  for (const [k, d] of Object.entries(REC.defaults)) { assert.deepEqual(AFTER_TAX_DEFAULTS[k], d.value); assert.ok(d.where && read("validation/data/cost/sources.json").sources[d.source], k); }
  assert.equal(AFTER_TAX_DEFAULTS.tax, 0.21); assert.ok(!("loan" in AFTER_TAX_DEFAULTS) && !("land" in AFTER_TAX_DEFAULTS), "no loan and no land unless given");
  const set = a => () => checkOperating({ after_tax: a });
  bad(() => checkOperating({ method: "npv" }), /"simple" or "after tax"/); bad(set({ rate: 1 }), /unknown field "rate"/); bad(set({ tax: 21 }), /such as 0.21 for 21 %/); bad(set({ losses: 2 }), /share from 0 to 1/);
  bad(set({ building: [0.5, 0.4] }), /add up to 1.*they give 0.9/); bad(set({ building: [] }), /list of 1 to 10 shares/); bad(set({ depreciation_years: 8 }), /3, 5, 7, 10, 15, 20 years \(got 8\).*straight line/); bad(set({ depreciation: "sum" }), /"US" or "straight line"/);
  bad(set({ depreciation: "straight line", steam_plant: 0.1 }), /belongs to the US schedule/); bad(set({ startup_months: 40 }), /from 0 to 36/); bad(set({ loan: 0.6, loan_years: 40 }), /longer than the plant \(30 years\)/); bad(() => checkOperating({ years: 5, after_tax: { loan: 0.5 } }), /10 years, longer than the plant \(5 years\)/);
  bad(() => checkOperating({ years: 1, after_tax: { startup_months: 12, startup_product: 0 } }), /never make product/); bad(set({ land: { price: 1, currency: "USD", per: "t" } }), /what the land costs, once/); bad(set({ land: { price: 1 } }), /currency/);
  checkOperating({ after_tax: { depreciation: "straight line", depreciation_years: 12 } }); checkOperating({ years: 5, after_tax: { loan_years: 5, loan: 1 } });
  assert.deepEqual(mergeOperating({ after_tax: { tax: 0.3, loan: 0.5 } }, { after_tax: { tax: 0.2 } }).after_tax, { tax: 0.2, loan: 0.5 });
});

const FULL = { hours_per_year: 8000, product: { stream: "S3", component: "ethanol" }, streams: { S1: usd(0.7, "kg", { of: "ethanol" }), S6: usd(5, "t", { role: "waste" }) }, utilities: { steam: usd(25, "t") }, labour: { people: 5, ...usd(50000, "year") } };
const project = read("examples/flowsheet-recycle.chepta.json"), result = flowsheetRun(project).result, NOT_FOR_PEOPLE = /decision \d|section \d|\b[a-z][a-z0-9]*_[A-Za-z0-9_]+|\b(src|validation|docs)\/|undefined|NaN|\[object/;

test("the simple answer does not change by a digit, with or without the option; the project keeps the choice", () => {
  const simple = costFlowsheet(project, result, { operating: FULL }).operating, c = costFlowsheet(project, result, { operating: { ...FULL, method: "after tax" } }), { after_tax: a, ...rest } = c.operating;
  assert.ok(!("after_tax" in simple)); assert.deepEqual({ ...rest, sources: simple.sources }, simple); assert.deepEqual(costFlowsheet(project, result, { operating: { ...FULL, method: "simple" } }).operating, simple); assert.ok(a.cost_per_kg.price > simple.cost_per_kg.price);
  const kept = readProject(saveCost(project, c.cost_section)); assert.equal(kept.cost.operating.method, "after tax"); assert.deepEqual(costFlowsheet(kept, result).operating.after_tax, a);
  const unused = costFlowsheet(project, result, { operating: { ...FULL, after_tax: { tax: 0.3 } } }).operating; assert.ok(!unused.after_tax); assert.match(unused.warnings[0].message, /they are not used/);
});

test("what is missing stays named, and every text is in plain words", () => {
  const part = costFlowsheet(project, result, { operating: { method: "after tax", product: { stream: "S3" } } }).operating; assert.match(part.after_tax.cost_per_kg.text, /^at least /);
  const none = operatingCostOf({ streams: [] }, { method: "after tax" }); assert.equal(none.after_tax.cost_per_kg, null); assert.match(operatingText(none), /No cost per kg/);
  const loan = { ...FULL, method: "after tax", shares: { administration: 0.02 }, after_tax: { loan: 0.6, land: { price: 50000, currency: "USD" }, steam_plant: 0.1 }, product: { ...FULL.product, price: usd(1.1, "kg") } };
  for (const o of [part, costFlowsheet(project, result, { operating: loan }).operating]) {
    const a = o.after_tax; for (const t of [a.note, a.depreciation, ...a.left_out, ...a.steps.map(s => s.text), ...a.assumptions.map(x => x.text), a.profit?.text ?? "", operatingText(o).replace(/^- .*Give: .*$/gm, ""), operatingSummary(o).text]) assert.doesNotMatch(t, NOT_FOR_PEOPLE);
    assert.match(operatingText(o), /Counted year by year, so that the plant earns 10 % a year after tax: 21 % income tax, 3 years of building, 6 months of start-up/); assert.match(a.note, /Still left out: .*state taxes/);
    assert.match(operatingCsv(o), /with tax and building time/); assert.doesNotMatch(operatingText(o), /Without income tax/);
  }
  const l = costFlowsheet(project, result, { operating: loan }).operating.after_tax; assert.ok(!l.left_out.some(x => /land|loan|head office/.test(x))); assert.ok(part.after_tax.left_out.includes("a loan"));
});

test("the command line and the assistant give the same number", async () => {
  const dir = mkdtempSync(join(tmpdir(), "chepta-")), f = join(dir, "s.json"), at = p => fileURLToPath(new URL(p, root)), set = { ...FULL, method: "after tax" };
  try {
    writeFileSync(f, JSON.stringify(set)); const cli = spawnSync(process.execPath, [at("bin/chepta.mjs"), "cost", at("examples/flowsheet-recycle.chepta.json"), "--operating-settings", f], { encoding: "utf8" });
    const direct = costFlowsheet(project, result, { operating: set }).operating, a = direct.after_tax; assert.equal(cli.status, 0, cli.stderr); assert.ok(cli.stdout.includes(`With tax and building time: ${a.cost_per_kg.text}`)); assert.ok(cli.stdout.includes("the income tax"));
    const reply = await run({ capability: "cost_flowsheet", input: { project, operating: set } }); assert.equal(reply.outcome, "ok", JSON.stringify(reply.error)); near(reply.value.operating.after_tax.cost_per_kg.price, a.cost_per_kg.price, 1e-9, "assistant");
  } finally { rmSync(dir, { recursive: true }); }
});

test("the screen's part without the page: the choice, the settings and the files", async () => {
  const L = await import("../src/ui/cost-running-logic.js"), { AFTER_TAX_WORDS, plainText } = await import("../src/ui/cost-logic.js");
  for (const k of (await import("../src/cost/operating-settings.js")).AFTER_TAX_SETTINGS) assert.ok(AFTER_TAX_WORDS[k], k);
  let cost = L.setMethod({ operating: structuredClone(FULL) }, "after tax"); cost = L.setAfterTax(cost, "tax", 0.3); cost = L.setAfterTax(cost, "startup_months", 6); assert.deepEqual(cost.operating.after_tax, { tax: 0.3 }, "a starting value is not written");
  const straight = L.setDepreciation(L.setAfterTax(cost, "steam_plant", 0.1), "straight").operating.after_tax; assert.deepEqual(straight, { tax: 0.3, depreciation: "straight line" });
  assert.deepEqual(L.setDepreciation({ operating: { method: "after tax", after_tax: { depreciation: "straight line", depreciation_years: 12 } } }, "7").operating.after_tax, { depreciation_years: 7 });
  assert.deepEqual(L.buildingShares("8; 60; 32"), [0.08, 0.6, 0.32]); assert.deepEqual(L.buildingShares("12,5; 87,5"), [0.125, 0.875]); assert.ok(L.buildingShares("half").error); assert.equal(L.buildingShares(""), null);
  assert.deepEqual(L.setMethod(cost, "simple").operating.after_tax, { tax: 0.3 }, "kept for later"); assert.ok(!("method" in L.setMethod(cost, "simple").operating));
  for (const a of [{ building: [0.5] }, { tax: 21 }, { loan: 1, loan_years: 40 }]) { try { checkOperating({ after_tax: a }); assert.fail(); } catch (e) { assert.doesNotMatch(plainText(e.message), /after_tax|operating|_/); } }
  const o = costFlowsheet(project, result, { operating: { ...cost.operating, product: { ...FULL.product, price: usd(1.1, "kg") } } }).operating, csv = L.runCsvFile(o), sheets = L.runSheets(o);
  assert.match(csv, /The same with tax and building time/); assert.deepEqual(sheets.map(s => s.name), ["Cost per kg", "Cost lines", "Year by year"]); assert.equal(sheets[2].rows.length, 2 + 33); assert.doesNotMatch(JSON.stringify(sheets), /undefined|NaN/);
  assert.equal(L.runSheets(costFlowsheet(project, result, { operating: FULL }).operating).length, 2);
});
