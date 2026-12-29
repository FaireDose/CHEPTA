// Parts of a complete process around the machines (decision 2026-12-29-01): the ranges of "What matters most", what is replaced, owner's costs, and what stands
// beside the process. Against validation/python/process_ranges.py, which builds the same plant without the JavaScript, year by year.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BESIDE_IDS, besideThePlant, checkBeside } from "../src/cost/beside.js";
import { RANGES, checkRanges, whatMatters, yearCost } from "../src/cost/matters.js";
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
