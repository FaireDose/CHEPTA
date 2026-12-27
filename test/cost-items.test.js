// The general cost block (src/cost/items.js; proposal 0032, "The general cost block (accepted)"): equipment that is not
// simulated, in cost.items of the project file. It never touches the balance; a project file with it is read and saved
// again, and one without it is written as before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { flowsheetRun } from "../src/flowsheet/document.js";
import "../src/index.js";
import { itemMachines, ITEM_KINDS } from "../src/cost/items.js";
import { listMachines } from "../src/cost/machines.js";
import { projectOf, projectText, readProject, stateFromProject, checkProject } from "../src/ui/project.js";

const example = f => JSON.parse(readFileSync(new URL(`../examples/${f}.chepta.json`, import.meta.url), "utf8"));
// the two items printed in the proposal
const COST = { items: [
  { id: "K-101", kind: "belt-conveyor", size: { width_in: 24, length_m: 20 }, material: "carbon steel", number: 2, power_kW: 7.5, section: "solids" },
  { id: "X-1", kind: "other", note: "bagging line", price: { value: 180000, currency: "EUR", year: 2024, basis: "purchased" } }] };

test("the proposal's two items become machines with simulated: false", () => {
  const [k, x] = itemMachines(COST);
  assert.deepEqual([k.id, k.block, k.kind, k.item_kind, k.name, k.size, k.number, k.spare, k.power_kW, k.section, k.phase, k.simulated, k.missing],
    ["K-101", null, "other", "belt-conveyor", "belt conveyor", { width_in: 24, length_m: 20 }, 2, 0, 7.5, "solids", "solids", false, undefined]);
  assert.deepEqual(x.own_price, { price: 180000, currency: "EUR", year: 2024, includes: "purchased" });
  assert.deepEqual([x.name, x.material, x.power_kW, x.missing], ["bagging line", "not given", undefined, undefined]);
  assert.ok(x.assumptions.some(t => /Electric power: not given/.test(t)) && x.assumptions.some(t => /installs_like/.test(t)));
  assert.deepEqual(itemMachines(null), []); assert.deepEqual(itemMachines({ items: [] }), []);
});

test("every kind takes its own size; without size and price the item stays, as missing", () => {
  for (const [kind, d] of Object.entries(ITEM_KINDS)) {
    const size = Object.fromEntries(Object.keys(d.size).map(k => [k, 5]));
    assert.equal(itemMachines({ items: [{ id: "A", kind, size }] })[0].missing, undefined, kind);
    assert.match(itemMachines({ items: [{ id: "A", kind }] })[0].missing, /size is not given.*or your own price/, kind);
  }
  assert.equal(itemMachines({ items: [{ id: "P", kind: "Heat-Exchanger", size: { area_m2: 5, duty_kW: 10 }, pressure_bar: 6 }] })[0].kind, "heat exchanger");
  assert.match(itemMachines({ items: [{ id: "X", kind: "other", size: { length_m: 3 } }] })[0].missing, /only your own price/);
});

test("a wrong item is refused, and the message names it", () => {
  const no = (item, re) => assert.throws(() => itemMachines({ items: [item] }), e => e.code === "BAD_INPUT" && re.test(e.message), String(re));
  no({ kind: "dryer" }, /needs a name in "id"/); no({ id: "A" }, /"kind" is needed/); no({ id: "A", kind: "spaceship" }, /A: unknown kind "spaceship".*use "other"/);
  no({ id: "A", kind: "dryer", colour: 1 }, /unknown field "colour"/); no({ id: "A", kind: "dryer", size: { length_m: 2 } }, /solids_t_d.*"length_m" is not known/);
  no({ id: "A", kind: "dryer", size: { solids_t_d: 0 } }, /above 0/); no({ id: "A", kind: "dryer", number: 1.5 }, /whole number/);
  const price = { value: 5, currency: "EUR", year: 2024, basis: "purchased" };
  no({ id: "A", kind: "other", price: { ...price, year: undefined } }, /year is needed/); no({ id: "A", kind: "other", price: { ...price, basis: undefined } }, /basis is needed/);
  no({ id: "A", kind: "other", price: { ...price, currency: "euro" } }, /three capital letters/); no({ id: "A", kind: "other", price: { ...price, value: 0 } }, /positive number/);
  no({ id: "A", kind: "dryer", power_kW: -1 }, /power_kW/);
  assert.throws(() => itemMachines({ items: [COST.items[0], COST.items[0]] }), /K-101 is there twice/);
  assert.throws(() => itemMachines({ item: [] }), /unknown field "item"/);
});

test("the solver never sees the items: the solved result is the same, byte for byte", () => {
  const p = example("heater-flash"), a = flowsheetRun(p).result, b = flowsheetRun({ ...p, cost: COST }).result;
  assert.equal(JSON.stringify(b), JSON.stringify(a));
  const l = listMachines({ ...p, cost: COST }, b), without = listMachines(p, a);
  assert.deepEqual(l.machines.filter(m => m.simulated), without.machines);
  assert.deepEqual(l.machines.filter(m => !m.simulated).map(m => m.id), ["K-101", "X-1"]);
  assert.ok(!JSON.stringify(b.energy).includes("K-101"));
  // an item cannot be the end of a stream, and "cost" is not a key of the flowsheet
  assert.throws(() => flowsheetRun({ ...p, cost: COST, flowsheet: { ...p.flowsheet, streams: [...p.flowsheet.streams, { id: "SX", from: "V1.liquid", to: "K-101.in" }] } }));
  assert.throws(() => flowsheetRun({ ...p, flowsheet: { ...p.flowsheet, cost: COST } }), /unknown key "cost"/);
  assert.throws(() => listMachines({ ...p, cost: { items: [{ id: "V1", kind: "other" }] } }, a), /V1 is also the id of a machine/);
});

test("project files: the cost section is read, kept and saved; a file without it is as before", () => {
  const p = example("heater-flash"), now = new Date("2026-12-26T00:00:00Z"), save = q => projectOf(stateFromProject(q), { version: "1", now });
  const plain = save(p), withCost = save({ ...p, fugacity_project: 15, cost: COST });
  assert.ok(!("cost" in plain));
  assert.deepEqual(withCost.cost, COST);
  assert.equal(withCost.fugacity_project, 15);   // decision 2026-12-26-06
  const { cost, ...rest } = withCost;
  assert.deepEqual({ ...rest, fugacity_project: plain.fugacity_project }, plain);
  assert.deepEqual(save(projectText(withCost)), withCost);
  assert.throws(() => readProject({ ...p, fugacity_project: 15, cost: { items: [{ id: "K-1", kind: "other", price: { value: 1, currency: "EUR", basis: "purchased" } }] } }), /K-1.*year is needed/);
  assert.match(checkProject({ ...p, fugacity_project: 15, cost: { items: 3 } }).problems[0], /cost\.items must be a list/);
  for (const f of ["crystallizer-succinic-acid", "design-spec-ethyl-acetate", "evaporator-citric-acid", "extraction-acetic-acid", "flowsheet-recycle", "membrane-co2", "tpa-recrystallization"]) assert.ok(readProject(example(f)), f);
});
