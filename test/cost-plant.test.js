// The equipment cost of a plant (src/cost/plant.js) against the Python side: the 131 machines of the five plants, price, label, range and total of each plant
// (validation/fixtures/cost-plants.json, written by validation/python/cost_fixtures.py). And the way to the installed plant, by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plantFactor, pricePlant, spread } from "../src/cost/plant.js";
import { priceMachine } from "../src/cost/price.js";
import { readOwnPrices } from "../src/cost/own-prices.js";

const plants = JSON.parse(readFileSync(new URL("../validation/fixtures/cost-plants.json", import.meta.url), "utf8")).plants;
const near = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) <= tol, `${what}: ${a} against ${b}`);
const TOL = 2e-5;                                                   // the Python files hold six digits
// Differences that are explained in decision 2026-12-26-04, not tuned away:
const EXPLAINED = { "Dehydration Tower": 4e-5, "Purification Tower": 4e-5,      // a stress rounded to 137.9 MPa in one Python rule
  "benzene reactor": 0.01 };                                       // Python gives this one vessel two shapes: five diameters long in the formula, three in the weight
const TOTAL = { "benzene (HDA)": 1e-3, "ethylene glycol": 1e-3 };       // the same reactor; one pump of glycol that Python counts apart from the other pumps

for (const [name, p] of Object.entries(plants)) test(`${name}: the same price, label and range for every machine, the same total`, () => {
  const r = pricePlant(p.machines);
  for (const m of r.machines) {
    const e = p.expected[m.id], tol = EXPLAINED[name === "benzene (HDA)" && m.id === "reactor" ? "benzene reactor" : m.id] ?? TOL;
    if (e.inside) { assert.equal(m.status, "inside", m.id); assert.equal(m.price, 0); assert.match(m.remarks[0], /^in the price of/); continue; }
    assert.equal(m.status, "priced", `${m.id}: ${m.reason}`); assert.equal(m.label, e.label, m.id);
    near(m.price, e.price, tol, m.id); near(m.range[0], e.range[0], tol, `${m.id}, low`); near(m.range[1], e.range[1], tol, `${m.id}, high`);
  }
  assert.equal(r.missing.length, 0); assert.equal(r.total.at_least, false);
  const check = (got, e, what) => {
    const tol = TOTAL[name] ?? TOL;
    near(got.total.price, e.total, tol, `${what}, total`); near(got.total.range[0], e.range[0], tol, `${what}, low`); near(got.total.range[1], e.range[1], tol, `${what}, high`);
    for (const k of ["tested", "provisional"]) near(got.parts[k], e[k], TOL, `${what}, ${k}`);
    near(got.parts.rough, e.rough, 5 * tol, `${what}, rough`);
    near(Object.values(got.share).reduce((a, b) => a + b, 0), 1, 1e-12, `${what}, shares`);
  };
  check(r, p.usual_reactors ?? p.as_drawn, name);
  check(pricePlant(p.machines, { reactors: "as drawn" }), p.as_drawn, `${name}, as drawn`);
  assert.equal(r.total.text, { methanol: "155 million $", "ethyl acetate": "9.4 million $", "butyl acetate": "15.7 million $", "ethylene glycol": "11.1 million $", "benzene (HDA)": "7.7 million $" }[name]);
});

test("methanol: the usual reactors are the main number, the drawn ones stand beside it with a warning", () => {
  const r = pricePlant(plants.methanol.machines);
  assert.equal(r.reactors, "usual"); assert.equal(r.as_drawn.total.text, "441 million $"); near(r.machines.find(m => m.usual_size).usual_size.price, plants.methanol.usual_reactors.reactors, TOL, "reactors");
  assert.match(r.warnings.join(), /times the catalyst of usual methanol reactors/);
  assert.equal(pricePlant(plants.methanol.machines, { reactors: "as drawn" }).as_drawn, undefined);
});

const CS = "carbon steel", own = (price, includes = "") => ({ price, currency: "USD", year: 2025, includes });
// COST_METHOD.md, section 12, example 4: prices as printed there, given as the user's own
const EXAMPLE = [{ id: "V", kind: "drum", size: { volume_m3: 10 }, material: CS, own_price: own(42757) }, { id: "E", kind: "heat exchanger", size: { area_m2: 200 }, material: "carbon steel, stainless tubes", own_price: own(136660) },
  { id: "P", kind: "pump", size: { flow_m3_h: 50 }, material: CS, number: 2, own_price: own(11837.6) }, { id: "T", kind: "storage tank", size: { volume_m3: 100 }, material: "stainless", own_price: own(260683) }];

test("worked example 4: a small plant by type of machine, and the check beside it", () => {
  const r = pricePlant(EXAMPLE), i = r.installed;
  near(r.total.price, 463776, 1e-5, "purchased"); assert.equal(r.share.user, 1);
  near(i.by_type.price, 1834546, 1e-5, "by type"); near(i.check.price, 463776 * 3.9, 1e-5, "check"); near(i.check.against_main, -0.0141, 5e-3, "1 % lower"); assert.equal(i.check.range, undefined); assert.equal(i.check.supported, true);
  assert.ok(!i.remarks.some(x => /differ/.test(x))); assert.match(r.warnings.join(), /T is 56 % of the equipment cost/);
  assert.equal(i.equipment_good_to, 1); near(i.by_type.range[0], 1834546 * plantFactor(1) ** -1, 1e-5, "range");
  // the table of section 11
  for (const [k, down, up] of [[1, 22, 28], [1.3, 30, 43], [1.6, 41, 70], [2, 52, 108]]) { assert.equal(Math.round(100 * (1 - 1 / plantFactor(k))), down); assert.equal(Math.round(100 * (plantFactor(k) - 1)), up); }
  near(1834546 / plantFactor(2), 880071, 1e-3, "example, low"); near(1834546 * plantFactor(2), 3824188, 1e-3, "example, high");
});

test("the check with one factor: phases, site, sections of their own, a remark above 30 %, and \"not supported\" for a new site", () => {
  const by = o => pricePlant(EXAMPLE, o).installed;
  near(by({ phase: "solids" }).check.price, 463775.2 * 3.05, 1e-9, "solids"); near(by({ phase: "mixed", site: "new" }).check.price, 463775.2 * 4.3, 1e-9, "mixed, new"); near(by({ site: "new" }).check.price, 463775.2 * 5, 1e-9, "fluids, new");
  assert.equal(by({ site: "new" }).check.supported, false); assert.match(by({ site: "new" }).check.note, /new site is not supported/); assert.equal(by({}).check.note, undefined);
  assert.match(by({ phase: "solids", site: "new" }).remarks.join(), /^without working capital,The one factor for a new site is not supported/); assert.match(pricePlant(EXAMPLE.slice(3), { site: "new" }).installed.remarks.join(), /is 48 % higher.*not supported/);
  // the check never touches the main number or its range
  assert.deepEqual(by({ site: "new", phase: "solids" }).by_type, by({}).by_type);
  near(pricePlant(EXAMPLE.map(m => m.id === "T" ? { ...m, phase: "solids" } : m)).installed.check.price, (260683 * 3.05 + 203092.2 * 3.9), 1e-9, "one section with solids");
  near(pricePlant(EXAMPLE.map(m => m.id === "T" ? { ...m, built_on_site: true } : m)).installed.by_type.price, 1834546 - 260683 * 0.3 * 1.175 * 1.6, 1e-5, "tank built on site");
  const s = pricePlant([{ id: "S", kind: "stirred tank", size: { volume_m3: 300, mixer_kW: 66 }, pressure_bar: 0, material: "stainless" }]), p = s.machines[0].parts;
  near(s.installed.by_type.price, (1.8 * p.tank + 1.5 * p.mixer) * 1.175 * 1.6, 1e-12, "tank and mixer have factors of their own");
  assert.match(pricePlant([{ id: "M", kind: "motor", size: { shaft_kW: 50 } }]).installed.remarks.join(), /no installation factor of its own was found for M/);
  assert.throws(() => by({ phase: "gas" }), e => e.code === "BAD_INPUT"); assert.throws(() => by({ site: "moon" }), e => e.code === "BAD_INPUT");
});

test("errors of one kind add up, of different kinds they do not", () => {
  assert.deepEqual(spread([["a", 100, 40, 160], ["a", 100, 40, 160]]), { price: 200, range: [80, 320] });
  const r = spread([["a", 100, 40, 160], ["b", 100, 40, 160]]); near(r.range[0], 200 - 60 * Math.SQRT2, 1e-12, "low"); near(r.range[1], 200 + 60 * Math.SQRT2, 1e-12, "high");
});

test("a machine without a price makes the total a least value", () => {
  const r = pricePlant([...EXAMPLE, { id: "D", kind: "drum", size: {}, pressure_bar: 1, material: CS }, { id: "K", kind: "kettle reboiler", size: { area_m2: 20 }, pressure_bar: 1, material: "alloy" }]);
  assert.deepEqual(r.missing.map(m => [m.id, m.status]), [["D", "missing"], ["K", "refused"]]); assert.match(r.missing[0].reason, /the volume \(m³\) is needed/); assert.match(r.missing[1].reason, /"alloy"/);
  assert.equal(r.total.at_least, true); assert.match(r.total.text, /^at least /); assert.match(r.installed.by_type.text, /^at least /); assert.match(r.warnings.join(), /must not be used to compare routes/);
  near(r.total.price, 463776, 1e-5, "sum of the others");
  const none = pricePlant([{ id: "D", kind: "drum", size: {} }]); assert.equal(none.total.price, null); assert.equal(none.installed, null); assert.equal(none.total.at_least, true); assert.equal(none.total.text, "no price");
});

test("motors and ejectors inside another price are not counted twice, others are priced", () => {
  const big = { id: "K", block: "C1", kind: "compressor", size: { shaft_kW: 9000, gas: "H2", p_in_bar_abs: 5, p_out_bar_abs: 30 } }, small = { ...big, size: { ...big.size, shaft_kW: 1000 } };
  const motor = { id: "KM", block: "C1", part: "motor", kind: "motor", size: { shaft_kW: 9400 } }, m2 = { ...motor, size: { shaft_kW: 1050 } };
  const a = pricePlant([big, motor]); assert.equal(a.machines[1].status, "inside"); assert.deepEqual(a.machines[1].inside, ["K"]); assert.equal(a.missing.length, 0); near(a.total.price, a.machines[0].price, 1e-12, "once");
  assert.equal(pricePlant([small, m2]).machines[1].label, "provisional");
  assert.equal(pricePlant([big, { ...motor, block: null }]).machines[1].status, "refused"); assert.equal(pricePlant([big, { ...motor, block: null, serves: "K" }]).machines[1].status, "inside"); assert.equal(pricePlant([big, { ...motor, block: null, drives: "K" }]).machines[1].status, "inside");
  const mine = includes => pricePlant([{ ...small, own_price: own(1e6, includes) }, m2]).machines[1].status;
  assert.equal(mine("with motor"), "inside"); assert.equal(mine("without motor"), "priced"); assert.equal(mine(""), "priced");
  const cond = { id: "C", block: "T", kind: "condenser", size: { area_m2: 2500 }, vacuum: true, pressure_bar: 0, material: CS };
  assert.equal(pricePlant([cond, { id: "J", block: "T", kind: "other", name: "steam ejectors" }]).machines[1].status, "inside");
  assert.equal(pricePlant([{ ...cond, vacuum: false }, { id: "J", block: "T", kind: "other", name: "steam ejectors" }]).machines[1].status, "missing");
});

test("cost items: solids take the factor 1.7; an installed price takes none", () => {
  const item = { id: "B", block: null, kind: "other", name: "belt conveyor", item_kind: "belt-conveyor", size: { width_in: 24, length_m: 20 }, pressure_bar: null, vacuum: false, material: "not given", number: 2, spare: 0, phase: "solids", assumptions: [] };
  const r = pricePlant([item]), p = r.total.price; assert.equal(r.machines[0].label, "tested"); near(r.installed.by_type.price, p * 1.7 * 1.175 * 1.6, 1e-12, "by type"); near(r.installed.check.price, p * 3.05, 1e-12, "check");
  const x = { id: "X", kind: "other", name: "bagging line", own_price: own(1000, "installed") }, i = pricePlant([x]).installed; near(i.by_type.price, 1000 * 1.175 * 1.6, 1e-12, "installed"); near(i.check.price, 1000 / 1.36 * 3.9, 1e-12, "one factor");
  near(pricePlant([{ ...x, own_price: own(1000, "purchased"), installs_like: "solids" }]).installed.by_type.price, 1700 * 1.175 * 1.6, 1e-12, "chosen");
  const K = { id: "K1", kind: "compressor", size: { shaft_kW: 9000, gas: "H2", p_in_bar_abs: 5, p_out_bar_abs: 30 } }; assert.equal(pricePlant([K, { id: "K1-motor", kind: "motor", size: { shaft_kW: 9000 }, material: null, pressure_bar: null }]).machines[1].status, "inside");      // found by its id
});

test("own prices of a file: beside the estimate, in the total only when asked, for one machine or for all", () => {
  const file = readOwnPrices("equipment,size,unit,material,max. pressure in bar,price,currency,year,includes\nheat exchanger,50,m2,carbon steel,10,20000,USD,2025,\nheat exchanger,200,m2,carbon steel,10,50000,USD,2025,\nheat exchanger,x,m2,carbon steel,10,1,USD,2025,\n");
  const e = id => ({ id, kind: "heat exchanger", size: { area_m2: 100 }, pressure_bar: 5, material: CS }), list = [e("A"), e("B")], ours = priceMachine(e("A")).price;
  const beside = pricePlant(list, { own_prices: file }); near(beside.total.price, 2 * ours, 1e-12, "ours"); near(beside.machines[0].own_file.price_each, 31622.8, 1e-5, "beside"); assert.match(beside.warnings.join(), /1 row with an error.*Row 4/);
  const one = pricePlant(list, { own_prices: file, use_own_prices: ["B"] }); near(one.total.price, ours + 31622.8, 1e-5, "one"); near(one.parts.user, 31622.8, 1e-5, "user"); assert.equal(one.machines[1].estimate.label, "tested");
  near(pricePlant(list, { own_prices: file, use_own_prices: true }).total.price, 2 * 31622.8, 1e-5, "all");
  assert.throws(() => pricePlant(list, { own_prices: file, use_own_prices: ["Z"] }), x => x.code === "BAD_INPUT");
});

test("a list that cannot be right is refused", () => {
  for (const list of [[], null, [{ kind: "pump" }], [EXAMPLE[0], EXAMPLE[0]], [{ ...EXAMPLE[0], serves: "nobody" }]]) assert.throws(() => pricePlant(list), e => e.code === "BAD_INPUT");
  assert.throws(() => pricePlant(EXAMPLE, { currency: "EUR" }), e => e.code === "BAD_INPUT");
});
