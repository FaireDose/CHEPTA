// Parts of a complete process around the machines (decision 2026-12-29-01): the ranges of "What matters most", what is replaced, owner's costs, and what stands
// beside the process. Against validation/python/process_ranges.py, which builds the same plant without the JavaScript, year by year.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BESIDE_IDS, besideThePlant, checkBeside } from "../src/cost/beside.js";
import { RANGES, checkRanges, whatMatters, yearCost } from "../src/cost/matters.js";
import { operatingCostOf } from "../src/cost/operating.js";
import { operatingText } from "../src/cost/operating-report.js";
import { boughtAgain, checkReplaced, readReplaced } from "../src/cost/replaced.js";

const F = JSON.parse(readFileSync(new URL("../validation/fixtures/process-cost.json", import.meta.url), "utf8")), P = F.plant;
const near = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) <= tol, `${what}: ${a} against ${b}`), bad = f => assert.throws(f, e => e.code === "BAD_INPUT");
const line = (id, name, group, cost) => ({ id, name, group, cost, low: cost, high: cost });
const model = () => ({ variable: [line("S1", "S1", "raw materials", P.raw), line("electricity", "electricity", "utilities", P.energy)], labour: P.labour, plant: { price: P.plant, low: P.low, high: P.high, own: false }, upkeep: P.upkeep, owner: P.owner, stock: P.stock,
  interest: P.interest, years: P.years, hours: P.hours, kg: P.kg, replaced: P.replaced.map(r => ({ name: r.name, fill: (r.amount ?? 1) * r.price, life: r.life_years, first: r.first_fill })) });

test("owner's costs and what is replaced: the cost per kg of the second calculation", () => {
  near(yearCost(model()).per_kg, F.per_kg, 1e-10, "all"); near(yearCost({ ...model(), replaced: [] }).per_kg, F.per_kg_only_owner, 1e-10, "owner's costs"); near(yearCost({ ...model(), replaced: [], owner: 0 }).per_kg, F.per_kg_without, 1e-10, "neither");
});

test("what matters most: every low and high end is what the changed plant costs, and the largest stands first", () => {
  const m = whatMatters(model()), by = new Map(m.map(x => [x.key, x]));
  for (const [key, [low, high]] of Object.entries(F.changed)) { const x = by.get(key); near(F.per_kg + x.low.change_per_kg, low, 1e-9, `${key}, low`); near(F.per_kg + x.high.change_per_kg, high, 1e-9, `${key}, high`); assert.ok(x.reason, key); }
  assert.deepEqual(m.map(x => Math.abs(x.percent)), m.map(x => Math.abs(x.percent)).sort((a, b) => b - a));
  assert.match(by.get("interest").what, /^interest, 4 to 12 %$/); assert.match(by.get("hours").what, /7,200 to 8,760/, "never more hours than a year has");
  assert.equal(by.get("plant").source, null); assert.match(by.get("plant").reason, /range of this estimate/); assert.equal(by.get("size").source, "inl-2022");
  assert.equal(whatMatters({ ...model(), kg: null }).some(x => ["size", "hours"].includes(x.key)), false);
});

/** The same plant as settings of the operating cost. */
const usd = (price, per) => ({ price, per, currency: "USD" });
const plant = () => ({ streams: [{ id: "S1", direction: "in", kg_h: 1000 }, { id: "S2", direction: "out", kg_h: P.kg / P.hours }], power: [{ id: "K", kW: 1000 }], capital: { by_type: { price: P.plant, range: [P.low, P.high] } } });
const settings = () => ({ hours_per_year: P.hours, interest: P.interest, years: P.years, working_capital: P.stock, streams: { S1: usd(P.raw / P.hours / 1000, "kg") }, utilities: { electricity: usd(P.energy / P.hours / 1000, "kWh") }, labour: { people: 1, ...usd(P.labour, "year") },
  shares: { overhead: 0, maintenance: 0, insurance: P.upkeep, owner: P.owner }, replaced: P.replaced.map(r => ({ currency: "USD", ...r })) });
test("in the cost of a kg: owner's costs and replaced parts, shown as lines, 0 until they are given", () => {
  const o = operatingCostOf(plant(), settings()), s = settings(); near(o.cost_per_kg.price, F.per_kg, 1e-10, "all");
  delete s.replaced; delete s.shares.owner; const none = operatingCostOf(plant(), s); near(none.cost_per_kg.price, F.per_kg_without, 1e-10, "neither");
  assert.equal(none.owner.share, 0); assert.match(none.owner.text, /not counted.*22 to 29 % on top/); assert.match(operatingText(none), /Usually still missing: storage.*; the owner's costs; catalyst/); assert.doesNotMatch(operatingText(o), /; the owner's costs/);
  assert.deepEqual(o.lines.filter(l => l.replaced).map(l => [l.group, l.id]), [["capital", "first fill of catalyst"], ["replaced parts", "catalyst"], ["replaced parts", "membranes"], ["capital", "first fill of carbon"], ["replaced parts", "carbon"]]);
  near(o.lines.reduce((t, l) => t + l.cost_year, 0), o.year_total.price, 1e-12, "the lines add up"); near(Object.values(o.groups).reduce((a, b) => a + b, 0), o.year_total.price, 1e-12, "the groups add up");
  // the money for the owner's costs and the first fills is paid back too
  const sold = { ...settings(), product: { price: usd(2, "kg") } }, q = operatingCostOf(plant(), sold); near(q.profit.payback_years, (P.plant * (1 + P.owner) + F.first_fills) / q.profit.left_year, 1e-12, "payback");
  const open = operatingCostOf(plant(), { ...settings(), replaced: [{ name: "cells" }] }); assert.equal(open.complete, false); assert.match(open.cost_per_kg.text, /^at least/); assert.match(open.missing[0].text, /cells, replaced from time to time: no price and no life in years/);
  // a low and a high price of the catalyst widen the range as one thing, first fill and later ones together
  const w = settings(); Object.assign(w.replaced[0], { low: 30, high: 120 }); const r = operatingCostOf(plant(), w), part = r.lines.filter(l => l.replaced === "catalyst").reduce((t, l) => t + l.cost_year, 0), up = o.year_total.range[1] - o.year_total.price;
  near(r.year_total.range[1] - r.year_total.price, Math.hypot(up, part), 1e-9, "range");
});

test("with tax and building time: paid while building, borrowed for and written off like the plant; later fills in their years", () => {
  const tax = { tax: F.tax.tax, building: F.tax.building, depreciation: "straight line", depreciation_years: F.tax.write_off_years, startup_months: 0, losses: 0.8 }, set = { ...settings(), method: "after tax", after_tax: tax };
  const o = operatingCostOf(plant(), set), bare = settings(); delete bare.replaced; delete bare.shares.owner;
  near(o.after_tax.cost_per_kg.price, F.after_tax, 1e-9, "all"); near(operatingCostOf(plant(), { ...bare, method: "after tax", after_tax: tax }).after_tax.cost_per_kg.price, F.after_tax_without, 1e-9, "neither");
  // the table of what each part adds starts from the simple cost, which holds both already
  assert.equal(o.after_tax.steps[0].key, "simple"); near(o.after_tax.steps[0].per_kg, o.cost_per_kg.price, 1e-9, "first line"); near(o.after_tax.steps.at(-1).per_kg, o.after_tax.cost_per_kg.price, 1e-12, "last line");
  const years = o.after_tax.years, invest = P.plant * (1 + P.owner) + F.first_fills, written = years.filter(y => y.year > 0).reduce((t, y) => t + y.written, 0);
  near(years.filter(y => y.year < 1).reduce((t, y) => t + y.plant, 0), invest, 1e-12, "paid while building"); near(written, invest, 1e-12, "written off"); near(years.find(y => y.year === 0).stock, P.stock * P.plant, 1e-12, "stocks: a share of the plant alone");
  const fixed = P.raw + P.energy + P.labour + P.upkeep * P.plant; for (const y of years.filter(y => y.year > 0)) near(y.cost, fixed + F.payments[y.year], 1e-12, `year ${y.year}`);
  assert.match(o.after_tax.note, /Owner's costs and first fills are paid, borrowed for and written off like the plant/);
  const lent = operatingCostOf(plant(), { ...set, after_tax: { ...tax, loan: 0.4 } }).after_tax.years; near(lent.filter(y => y.year < 1).reduce((t, y) => t + y.plant, 0), 0.6 * invest, 1e-12, "the rest is borrowed");
  // what matters most stays with the simple cost, and says so
  assert.match(operatingText(o), /What the simple cost per kg does/); assert.match(operatingText(o), /Matters most \(the simple cost\)/); assert.deepEqual(o.matters, operatingCostOf(plant(), settings()).matters);
  // a range of the catalyst's price moves the first and the later fills together
  const w = structuredClone(set); w.replaced[0].high = 120; const high = structuredClone(set); high.replaced[0].price = 120; const r = operatingCostOf(plant(), w).after_tax.cost_per_kg, c = o.after_tax.cost_per_kg;
  near(r.range[1] - r.price, Math.hypot(c.range[1] - c.price, operatingCostOf(plant(), high).after_tax.cost_per_kg.price - c.price), 1e-9, "range");
});

test("the user's own ranges go before CHEPTA's; a price with its own low and high keeps them", () => {
  const x = whatMatters(model(), { interest: [0.05, 0.2], plant: [-0.1, 0.1], size: [0, 1], plant_exponent: 1, labour_exponent: 1 }), get = k => x.find(y => y.key === k);
  assert.match(get("interest").what, /5 to 20 %/); assert.equal(get("interest").yours, true); near(get("plant").high.change_per_kg, -get("plant").low.change_per_kg, 1e-9, "both ways alike"); assert.equal(get("size"), undefined, "with exponent 1 the size changes nothing per kg");
  const m = model(); m.variable[0] = { ...m.variable[0], low: 0.9 * P.raw, high: 1.5 * P.raw }; assert.match(whatMatters(m, { raw_materials: [-0.2, 0.2] }).find(y => y.key === "price S1").what, /−10 % to \+50 %/);
  for (const r of [{ plant: [0.1, 0.2] }, { plant: 0.3 }, { interest: [0.2, 0.1] }, { size: [-1, 1] }, { yield: [0, 1] }, { plant_exponent: -1 }, []]) bad(() => checkRanges(r));
  assert.equal(Object.values(RANGES).every(r => r.source && r.text && r.low < 0 && r.high > 0), true);
});

test("what is replaced: the years it is bought in, and lines that cannot be right", () => {
  const all = Array(P.years + 1).fill(0);
  for (const r of P.replaced) for (const [y, n] of Object.entries(boughtAgain(r.life_years, P.years))) all[y] += n * (r.amount ?? 1) * r.price;
  F.payments.forEach((x, y) => assert.ok(Math.abs(all[y] - x) < 1e-6, `year ${y}`));
  assert.deepEqual(boughtAgain(10, 30), { 10: 1, 20: 1 }); assert.deepEqual(boughtAgain(30, 30), {}); assert.deepEqual(boughtAgain(0.5, 2), { 1: 2, 2: 1 });
  const r = { name: "catalyst", amount: 1200, unit: "kg", price: 30, currency: "USD", low: 20, high: 45, life_years: 3 };
  const x = readReplaced(r); assert.deepEqual([x.fill, x.low, x.high, x.first, x.text], [36000, 24000, 54000, true, "30 $/kg"]);
  assert.deepEqual(readReplaced({ name: "cells" }).lacks, ["price", "life in years"]);
  for (const list of [{}, [{}], [r, r], [{ ...r, life_years: 0 }], [{ ...r, amount: -1 }], [{ ...r, price: 0 }], [{ ...r, currency: "GBP" }], [{ ...r, first_fill: "yes" }], [{ ...r, colour: "red" }]]) bad(() => checkReplaced(list));
  checkReplaced([r, { name: "cells" }]);
});

test("beside the process: drawn, bought, not needed, left out or not answered, and never a price", () => {
  const item = (id, more) => ({ id, kind: "other", simulated: false, ...more }), state = (x, a) => Object.fromEntries(besideThePlant(x, a).items.map(i => [i.id, i.state]));
  assert.deepEqual(Object.values(state({})), BESIDE_IDS.map(() => "open"));
  const drawn = state({ machines: [item("U1", { item_kind: "solid-fuel-boiler" }), item("U2", { name: "cooling tower" }), item("U3", { name: "waste water plant" }), item("U4", { name: "transformer" }), item("U5", { name: "control system" }), { id: "TK", kind: "storage tank", simulated: false }, item("U7", { name: "building of the plant" })] });
  assert.deepEqual(Object.values(drawn), BESIDE_IDS.map(() => "drawn"));
  assert.equal(state({ machines: [{ id: "P9", kind: "pump", simulated: false, name: "boiler feed pump" }, item("X", { name: "cooling tower pump" })] }).boiler, "open"); assert.equal(state({ machines: [item("X", { name: "cooling tower pump" })] }).cooling_tower, "open");
  const run = (uses, lines) => ({ operating: { utilities: { uses: uses.map(utility => ({ utility })) }, lines } }), paid = { group: "utilities", id: "steam 120 °C", status: "priced", cost_year: 5 };
  assert.deepEqual([state(run([], [])).boiler, state(run(["steam"], [paid])).boiler, state(run(["steam"], [{ ...paid, status: "no price", cost_year: null }])).boiler], ["not needed", "bought", "open"]);
  assert.equal(state(run([], [{ group: "waste", id: "S6", cost_year: 9 }])).waste_water, "bought");
  // the price of electricity does not hold the plant's own transformers
  assert.equal(state(run(["electricity"], [{ group: "utilities", id: "electricity", status: "priced", cost_year: 9 }])).electrical, "open");
  const b = besideThePlant({}, { storage: "left out", boiler: "bought", cooling_tower: "not needed" });
  assert.deepEqual(b.left_out, ["storage"]); assert.match(b.text, /^Not in the plant cost: storage \(left out by you\); waste water treatment, electrical supply, control and buildings \(not answered yet\).*9 to 54 % of the capital/);
  for (const a of [{ storage: "yes" }, { garage: "drawn" }, []]) bad(() => checkBeside(a));
});
