// The price of one machine (src/cost/price.js): the worked examples of docs/COST_METHOD.md, every limit from both sides, missing fields, the user's price
// and the second opinion. The reference is the Python side (validation/python/, grid in validation/fixtures/cost-plants.json). Prices typed in are invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MACHINE_KINDS, priceMachine } from "../src/cost/price.js";
import { tankWeight, vacuumCondenserWeight, vesselWeight } from "../src/cost/steel.js";

const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
const grid = read("validation/fixtures/cost-plants.json").grid, DATA = read("src/data/cost.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) <= tol, `${what}: ${a} against ${b}`);
const CS = "carbon steel", SS = "stainless", MIX = "carbon steel, stainless tubes";
const M = (kind, size, more = {}) => ({ id: "X", kind, size, pressure_bar: 0, material: CS, ...more });
const hx = (area_m2, bar = 5, material = CS, more = {}) => M("heat exchanger", { area_m2 }, { pressure_bar: bar, material, ...more });
const gas = (shaft_kW, p_in = 5, p_out = 24, more = {}) => M("compressor", { shaft_kW, gas: "hydrogen", p_in_bar_abs: p_in, p_out_bar_abs: p_out, ...more });
const price = m => { const r = priceMachine(m); assert.equal(r.status, "priced", `${m.kind}: ${r.reason}`); return r; };

test("the same numbers as the Python rules at sizes that no plant has", () => {
  const tol = 4e-6;                                                 // the grid holds six digits
  for (const [a, bar, m, p] of grid.exchanger) near(price(hx(a, bar, m)).price, p, tol, `exchanger ${a} m²`);
  for (const [a, kg, p] of grid["kettle and vacuum"]) {
    near(vacuumCondenserWeight(a), kg, tol, `vacuum condenser ${a} m², kg`);
    near(price(M("condenser", { area_m2: a }, { vacuum: true })).figures[1].price_each, p, tol, `vacuum condenser ${a} m²`);
  }
  for (const [m3, bar, stainless, kg] of grid.vessel_kg) near(vesselWeight({ m3, bar, stainless }).kg, kg, tol, `vessel ${m3} m³`);
  for (const [m3, jacket, kg] of grid.tank_kg) near(tankWeight({ m3, jacket }).kg, kg, tol, `tank ${m3} m³`);
  for (const [kW, p] of grid.motor) near(price(M("motor", { shaft_kW: kW })).price, p, tol, `motor ${kW} kW`);
  for (const [kW, p] of grid["large compressor"]) near(price(gas(kW)).price, p, tol, `compressor ${kW} kW`);
  for (const [MW, ss, p] of grid.heater) near(price(M("fired heater", { duty_kW: 1000 * MW, tubes: ss ? "stainless" : "plain" })).price, p, tol, `heater ${MW} MW`);
  for (const [d, h, n, m, p] of grid["tray column"]) near(price(M("tray column", { diameter_m: d, height_m: h, trays: n }, { material: m })).price, p, tol, `column ${d} m`);
  // Python takes 137.9 MPa in this one rule and 137.895 everywhere else: 0.002 %
  for (const [d, h, n, p] of grid["vacuum column"]) near(price(M("tray column", { diameter_m: d, height_m: h, trays: n }, { vacuum: true })).price, p, 5e-5, `vacuum column ${d} m`);
  for (const [n, p] of grid.reactor) near(price(M("tubular reactor", { tubes: n, p_tube_bar: 60, p_shell_bar: 45 })).price, p, tol, `reactor ${n} tubes`);
});

test("worked examples of COST_METHOD.md by hand", () => {
  // section 10, example 3: 23,171 + 4,250 + 591 + 678.6 h x 123.40
  near(price(hx(200, 10, MIX)).price, 23171 + 4250 + 591 + 678.6 * 123.4, 1e-4, "exchanger 200 m²");
  // section 29: four machines moved to 11,939 kW
  const at = (usd, kW) => usd * (11939 / kW) ** 0.69, bids = Math.cbrt(10.673e6 * 12.1e6 * 15.575e6) * 358.37 / 251.033;
  near(price(gas(11939, 30, 70)).price, (at(bids, 13300) * at(38716300 * 358.37 / 200.6, 58824) * at(32478000 * 358.37 / 239.192, 31930) * at(6991000 * 358.37 / 239.192, 3160)) ** 0.25, 1e-4, "hydrogen compressor");
  // section 29: the furnace, and section 30: the motor
  near(price(M("fired heater", { duty_kW: 5810, tubes: "stainless" })).price, 381000 * 5.81 ** 0.6 * 1.62, 0.004, "furnace");
  near(price(M("motor", { shaft_kW: 1187 })).price, 5600 * (6340 / 5600) ** (Math.log(1187 / 1170) / Math.log(1250 / 1170)) * 24.8, 0.003, "motor");
  // section 19: plant air 100 kW, process gas 1 MW
  near(price(M("compressor", { shaft_kW: 100, gas: "air", p_out_bar_abs: 9 })).price, Math.cbrt(45980 * 74790 * 107310), 1e-3, "air compressor");
  near(price(gas(1000)).price, Math.cbrt(3320000 * 3757000 * 3326000), 1e-3, "gas compressor");
  // section 25: column 11 of the ethyl acetate plant, printed with rounded numbers
  const ft = x => x / 0.3048, k = 1638.2 / 280 * 388.817 / 191.625;
  near(price(M("tray column", { diameter_m: 2.732, height_m: 34.6, trays: 51 }, { material: SS })).price, k * (101.9 * ft(2.732) ** 1.066 * ft(34.6) ** 0.802 * 3.67 + 4.7 * ft(2.732) ** 1.55 * ft(30.6) * 2.7), 1e-6, "column");
  // section 22: 300 m³ with 66 kW, tank and mixer by their lines
  const s = price(M("stirred tank", { volume_m3: 300, mixer_kW: 66 }, { material: SS }));
  near(s.price, 1033 * s.weight_kg ** 0.6478 + 7336 * 66 ** 0.7815, 1e-3, "stirred tank");
  near(price(M("stirred tank", { volume_m3: 300, mixer_kW: 66, coil: true }, { material: SS })).price - s.price, 0.565 * s.parts.tank, 2e-3, "coil");
  // section 12, example 4: the pump of 50 m³/h; section 9: weights of 10 m³ at 10 and 40 bar
  near(price(M("pump", { flow_m3_h: 50 }, { pressure_bar: 4 })).price, 11838, 1e-4, "pump");
  near(vesselWeight({ m3: 10, bar: 10 }).kg, 2132, 1e-3, "10 bar"); near(vesselWeight({ m3: 10, bar: 40 }).kg, 7507, 1e-3, "40 bar");
  // section 29: vacuum condensers above 2,000 m²
  near(price(M("condenser", { area_m2: 2500 }, { vacuum: true })).price, 2500 * 1216.4, 1e-3, "vacuum condenser");
});

// [what, just inside, label, just outside, field of the limit]
const LIMITS = [
  ["pump, flow", M("pump", { flow_m3_h: 0.46 }, { pressure_bar: 3 }), "tested", M("pump", { flow_m3_h: 0.45 }, { pressure_bar: 3 }), "size.flow_m3_h"],
  ["pump, flow, upper", M("pump", { flow_m3_h: 7322 }, { pressure_bar: 3 }), "tested", M("pump", { flow_m3_h: 7323 }, { pressure_bar: 3 }), "size.flow_m3_h"],
  ["feed pump, power", M("pump", { flow_m3_h: 100, shaft_kW: 580 }, { pressure_bar: 20 }), "provisional", M("pump", { flow_m3_h: 100, shaft_kW: 581 }, { pressure_bar: 20 }), "hydraulic power"],
  ["stainless pump", M("pump", { shaft_kW: 300 }, { material: SS }), "provisional", M("pump", { shaft_kW: 301 }, { material: SS }), "size.shaft_kW"],
  ["pump, pressure", M("pump", { shaft_kW: 50 }, { pressure_bar: 100 }), "rough", M("pump", { shaft_kW: 50 }, { pressure_bar: 101 }), "pressure_bar"],
  ["air compressor", M("compressor", { shaft_kW: 520, gas: "air", p_out_bar_abs: 9 }), "provisional", M("compressor", { shaft_kW: 521, gas: "air", p_out_bar_abs: 9 }), "size.shaft_kW"],
  ["air compressor, small", M("compressor", { shaft_kW: 4, gas: "Air", p_out_bar_abs: 9 }), "tested", M("compressor", { shaft_kW: 3.9, gas: "Air", p_out_bar_abs: 9 }), "size.shaft_kW"],
  ["air compressor, pressure", M("compressor", { shaft_kW: 40, gas: "air", p_out_bar_abs: 8.02 }), "tested", M("compressor", { shaft_kW: 7000, gas: "air", p_out_bar_abs: 5 }), "size.p_out_bar_abs"],
  ["gas compressor, small", gas(50), "rough", gas(49), "size.shaft_kW"],
  ["gas compressor, large", gas(59000), "provisional", gas(59001), "size.shaft_kW"],
  ["gas compressor, pressure", gas(9000, 5, 207), "provisional", gas(9000, 5, 208), "size.p_out_bar_abs"],
  ["blower", M("blower", { flow_m3_h: 60000 }), "rough", M("blower", { flow_m3_h: 60001 }), "size.flow_m3_h"],
  ["blower, pressure", M("blower", { flow_m3_h: 900, p_in_bar_abs: 1, p_out_bar_abs: 1.7 }), "rough", M("blower", { flow_m3_h: 900, p_in_bar_abs: 1, p_out_bar_abs: 1.9 }), "size.p_out_bar_abs"],
  ["turbine, lower", M("turbine", { shaft_kW: 15000, gas: "steam" }), "provisional", M("turbine", { shaft_kW: 14999, gas: "steam" }), "size.shaft_kW"],
  ["turbine, upper", M("turbine", { shaft_kW: 60000, gas: "steam" }), "provisional", M("turbine", { shaft_kW: 60001, gas: "steam" }), "size.shaft_kW"],
  ["turbine, gas", M("turbine", { shaft_kW: 20000, gas: "steam" }), "provisional", M("turbine", { shaft_kW: 20000, gas: "hydrogen 55 %, water 45 %" }), "size.gas"],
  ["motor, lower", M("motor", { shaft_kW: 3 }), "provisional", M("motor", { shaft_kW: 2.9 }), "size.shaft_kW"],
  ["motor, upper", M("motor", { shaft_kW: 1700 }), "provisional", M("motor", { shaft_kW: 1701 }), "size.shaft_kW"],
  ["exchanger, area", hx(0.25), "rough", hx(0.24), "size.area_m2"],
  ["exchanger, pressure", hx(500, 207), "provisional", hx(500, 208), "pressure_bar"],
  ["exchanger, vacuum", hx(0.25, 0, CS, { vacuum: true }), "rough", hx(0.24, 0, CS, { vacuum: true }), "size.area_m2"],
  ["exchanger, material", hx(50, 5, SS), "provisional", hx(50, 5, "alloy"), "material"],
  ["kettle", M("kettle reboiler", { area_m2: 0.25 }), "rough", M("kettle reboiler", { area_m2: 0.24 }), "size.area_m2"],
  ["kettle, pressure", M("kettle reboiler", { area_m2: 900 }, { pressure_bar: 16 }), "provisional", M("kettle reboiler", { area_m2: 900 }, { pressure_bar: 17 }), "pressure_bar"],
  ["vacuum condenser, small", M("condenser", { area_m2: 0.25 }, { vacuum: true }), "rough", M("condenser", { area_m2: 0.24 }, { vacuum: true }), "size.area_m2"],
  ["vacuum condenser, large", M("condenser", { area_m2: 10700 }, { vacuum: true }), "provisional", M("condenser", { area_m2: 10800 }, { vacuum: true }), "size.area_m2"],
  ["heater, plain", M("fired heater", { duty_kW: 1700, tubes: "plain" }), "provisional", M("fired heater", { duty_kW: 1690, tubes: "plain" }), "size.duty_kW / 1000"],
  ["heater, stainless", M("fired heater", { duty_kW: 35000, tubes: "stainless" }), "provisional", M("fired heater", { duty_kW: 35100, tubes: "stainless" }), "size.duty_kW / 1000"],
  ["tray column, width", M("tray column", { diameter_m: 5, height_m: 20, trays: 20 }), "provisional", M("tray column", { diameter_m: 5.01, height_m: 20, trays: 20 }), "size.diameter_m"],
  ["tray column, pressure", M("tray column", { diameter_m: 2, height_m: 20, trays: 20 }, { pressure_bar: 5.5 }), "provisional", M("tray column", { diameter_m: 2, height_m: 20, trays: 20 }, { pressure_bar: 5.6 }), "pressure_bar + 1 (absolute)"],
  ["vacuum column", M("tray column", { diameter_m: 4.8, height_m: 20, trays: 20 }, { vacuum: true }), "provisional", M("tray column", { diameter_m: 4.7, height_m: 20, trays: 20 }, { vacuum: true }), "size.diameter_m"],
  ["vacuum column, steel", M("tray column", { diameter_m: 8, height_m: 20, trays: 20 }, { vacuum: true }), "provisional", M("tray column", { diameter_m: 8, height_m: 20, trays: 20 }, { vacuum: true, material: SS }), "material"],
  ["packed column", M("packed column", { diameter_m: 5, height_m: 34, packing_m3: 589 }), "rough", M("packed column", { diameter_m: 5.1, height_m: 34, packing_m3: 589 }), "size.diameter_m"],
  ["drum, small", M("drum", { volume_m3: 0.1 }), "rough", M("drum", { volume_m3: 0.099 }), "size.volume_m3"],
  ["drum, large", M("drum", { volume_m3: 520 }), "rough", M("drum", { volume_m3: 521 }), "size.volume_m3"],
  ["drum, pressure", M("drum", { volume_m3: 20 }, { pressure_bar: 77 }), "rough", M("drum", { volume_m3: 20 }, { pressure_bar: 78 }), "pressure_bar"],
  ["drum, weight", M("drum", { volume_m3: 230 }, { pressure_bar: 65 }), "rough", M("drum", { volume_m3: 400 }, { pressure_bar: 65 }), "calculated weight"],
  ["reactor vessel", M("reactor vessel", { volume_m3: 41 }, { material: SS }), "rough", M("reactor vessel", { volume_m3: 41 }, { material: "alloy" }), "material"],
  ["tubular reactor, size", M("tubular reactor", { tubes: 4500 }, { pressure_bar: 60 }), "provisional", M("tubular reactor", { tubes: 4499 }, { pressure_bar: 60 }), "size.tubes"],
  ["tubular reactor, pressure", M("tubular reactor", { tubes: 9600, p_tube_bar: 228, p_shell_bar: 93 }), "provisional", M("tubular reactor", { tubes: 9600, p_tube_bar: 228, p_shell_bar: 94 }), "size.p_shell_bar"],
  ["stirred tank", M("stirred tank", { volume_m3: 0.7, mixer_kW: 1 }, { material: SS }), "rough", M("stirred tank", { volume_m3: 0.69, mixer_kW: 1 }, { material: SS }), "size.volume_m3"],
  ["stirred tank, pressure", M("stirred tank", { volume_m3: 60, mixer_kW: 5 }, { material: SS, pressure_bar: 0.07 }), "provisional", M("stirred tank", { volume_m3: 60, mixer_kW: 5 }, { material: SS, pressure_bar: 0.5 }), "pressure_bar"],
  ["storage tank", M("storage tank", { volume_m3: 4540 }, { material: SS }), "provisional", M("storage tank", { volume_m3: 4541 }, { material: SS }), "size.volume_m3"],
  ["storage tank, steel", M("storage tank", { volume_m3: 23.7 }), "rough", M("storage tank", { volume_m3: 23.6 }), "size.volume_m3"],
];
test("every limit: just inside a price, just outside none, with the reason", () => {
  for (const [what, inside, label, outside, field] of LIMITS) {
    assert.equal(price(inside).label, label, what);
    const r = priceMachine(outside);
    assert.equal(r.status, "refused", `${what}: ${JSON.stringify(r.price)}`);
    assert.equal(r.price, null, what); assert.equal(r.limit.field, field, what); assert.ok(r.reason.length > 20, what);
  }
});

// The four rough estimates of decision 2026-12-26-06, each with the range that our own tests need
test("rough estimates instead of no price: exchangers under vacuum, small kettles, carbon steel tanks, small stirred tanks", () => {
  const tol = 4e-6, six = { "small kettle": [1 / 2.5, 3.5], vacuum: [1 / 2.5, 4.5] };
  for (const [area_m2, kind, vacuum, material, p] of grid["rough exchangers"]) {
    const r = price(M(kind, { area_m2 }, { vacuum, material })); near(r.price, p, tol, `${kind} ${area_m2} m², Python`); assert.equal(r.label, "rough");
    assert.deepEqual(r.range_share, six[vacuum ? "vacuum" : "small kettle"]); assert.match(r.range_rests_on, vacuum ? /× 4.5, because 7 real prices/ : /× 3.5, because 3 real kettles/);
  }
  assert.equal(price(M("kettle reboiler", { area_m2: 700 })).label, "provisional"); assert.equal(price(M("kettle reboiler", { area_m2: 699 })).label, "rough");
  assert.equal(price(M("condenser", { area_m2: 500 }, { vacuum: true })).figures.length, 2); assert.equal(price(M("condenser", { area_m2: 499 }, { vacuum: true })).figures.length, 1);
  // carbon steel tank of 100 m³: log10 C = 4.8509 - 0.3973 x 2 + 0.1445 x 4, dollars of 2001, tanks x 388.817 / 191.45...
  const t = price(M("storage tank", { volume_m3: 100 }));
  near(t.price, 10 ** (4.8509 - 0.3973 * 2 + 0.1445 * 4) * DATA.index.WPU1072.annual_mean[2025] / DATA.index.WPU1072.annual_mean[2001], 1e-9, "tank"); assert.deepEqual(t.range_share, [0.25, 2.5]); assert.match(t.remarks[0], /probably too high.*1.99 times/);
  // the range holds all ten US prices of tanks with a fixed roof
  const rows = read("validation/data/cost/published-formula-test.json").us.rows.filter(r => r.group === "tanks, carbon steel, fixed roof" && !r.outside_limits.length);
  assert.equal(rows.length, 10); for (const r of rows) assert.ok(r.real >= t.range_share[0] * r.formula && r.real <= t.range_share[1] * r.formula, r.id);
  // section 22 below 45 m³: 1,821 W^0.5361 + 7,336 P^0.7815, W by section 9 for 10 bar
  const s = price(M("stirred tank", { volume_m3: 10, mixer_kW: 5, jacket: true }, { material: SS })), w = vesselWeight({ m3: 10, bar: 10, stainless: true });
  assert.equal(s.label, "rough"); near(s.weight_kg, w.kg + 0.004 * (Math.PI * w.d * 0.8 * w.length + Math.PI / 4 * w.d ** 2) * 8000 * 1.15, 1e-3, "weight with jacket"); near(s.price, 1821 * s.weight_kg ** 0.5361 + 7336 * 5 ** 0.7815, 1e-3, "sum of the parts");
  for (const r of read("validation/data/cost/mixing-tank-test.json").judged["US: complete skids with jacket"].rows.filter(r => r.calculated)) assert.ok(r.real >= s.range_share[0] * r.calculated && r.real <= s.range_share[1] * r.calculated, r.id);
  // still without a price: a special alloy, pressure or vacuum in a tank, a mixer in carbon steel
  for (const m of [M("heat exchanger", { area_m2: 20 }, { vacuum: true, material: "alloy" }), M("stirred tank", { volume_m3: 10, mixer_kW: 5 }), M("stirred tank", { volume_m3: 10, mixer_kW: 5 }, { material: SS, vacuum: true }), M("storage tank", { volume_m3: 100 }, { pressure_bar: 1 })]) assert.equal(priceMachine(m).status, "refused", m.kind);
});

test("small gaps between the two halves: turbines and expanders, very small drums", () => {
  assert.equal(priceMachine(M("turbine", { shaft_kW: 20000 })).missing_field, "size.gas");
  const alone = price(M("turbine", { shaft_kW: 20000, gas: "steam" })), drive = price(M("turbine", { shaft_kW: 20000, gas: "steam" }, { drives: "K1" }));
  assert.equal(drive.label, "rough"); assert.equal(drive.price, alone.price); assert.match(drive.remarks[0], /generator/);
  const least = price(M("drum", { volume_m3: 0.3 })), tiny = price(M("drum", { volume_m3: 0.12, diameter_m: 0.3, length_m: 1.6 })); assert.equal(tiny.price, least.price); assert.match(tiny.remarks[0], /priced as a vessel of 0.3 m³/);
});

test("labels change where the rule changes", () => {
  assert.deepEqual([hx(5.9), hx(6), hx(100, 16), hx(100, 16.1), hx(19, 17), hx(20, 17), hx(100, 17, SS)].map(m => price(m).label), ["rough", "tested", "tested", "provisional", "rough", "provisional", "rough"]);
  assert.deepEqual([499, 500, 3000, 3001].map(kW => price(gas(kW)).label), ["rough", "provisional", "provisional", "provisional"]);
  assert.equal(price(gas(3001)).covers[0], "motor"); assert.equal(price(gas(3000)).covers.length, 0);
  assert.equal(price(M("compressor", { shaft_kW: 61, gas: "air", p_out_bar_abs: 9 })).label, "provisional");
  assert.equal(price(M("pump", { flow_m3_h: 60, shaft_kW: 20 }, { pressure_bar: 6.9 })).label, "tested"); assert.equal(price(M("pump", { flow_m3_h: 60, shaft_kW: 20 }, { pressure_bar: 7 })).label, "provisional");
  assert.equal(price(M("pump", { flow_m3_h: 60, shaft_kW: 80 }, { pressure_bar: 34 })).label, "provisional"); assert.equal(price(M("pump", { flow_m3_h: 60, shaft_kW: 80 }, { pressure_bar: 34.1 })).label, "rough");
  const c = price(gas(1000, 69, 70)); assert.equal(c.label, "rough"); assert.match(c.remarks[0], /circulator/);        // a pressure rise of 1 % is another machine
  assert.equal(price(gas(1000, 10, 12)).label, "provisional");
});

test("only exchangers are split into shells, and the result says so", () => {
  const one = price(hx(400)), two = price(hx(401));
  assert.equal(one.shells, 1); assert.equal(two.shells, 2); assert.match(two.remarks[0], /2 shells of 201 m²/);
  near(two.price, 2 * price(hx(200.5)).price, 1e-12, "two shells");
  assert.equal(price(hx(1001, 70)).shells, 2);
  assert.equal(priceMachine(gas(118000)).status, "refused"); assert.equal(priceMachine(M("drum", { volume_m3: 1000 })).status, "refused");
});

test("one casing of a compressor train takes its share of the train", () => {
  const whole = price(gas(30000)).price, part = price(gas(10000, 5, 24, { train_kW: 30000 }));
  near(part.price, whole / 3, 1e-12, "a third"); assert.match(part.remarks[0], /share of one train/);
  assert.equal(priceMachine(gas(10000, 5, 24, { train_kW: 9000 })).status, "refused");
});

test("units: working and spare are priced alike", () => {
  const one = price(M("pump", { flow_m3_h: 50 })), three = price(M("pump", { flow_m3_h: 50 }, { number: 2, spare: 1 }));
  near(three.price, 3 * one.price, 1e-12, "three pumps"); near(three.range[1], 1.6 * three.price, 1e-12, "range"); assert.equal(three.units, 3);
  for (const bad of [{ number: 0 }, { number: 1.5 }, { spare: -1 }]) assert.throws(() => priceMachine(M("pump", { flow_m3_h: 50 }, bad)), e => e.code === "BAD_INPUT");
});

test("a missing field is named and never becomes a zero", () => {
  const cases = [[M("pump", {}), "size.flow_m3_h"], [M("pump", { flow_m3_h: 5 }, { pressure_bar: undefined }), "pressure_bar"], [M("pump", { flow_m3_h: 5 }, { material: undefined }), "material"], [M("pump", { flow_m3_h: 5 }, { pressure_bar: 20 }), "size.shaft_kW"],
    [M("compressor", { shaft_kW: 5000, p_in_bar_abs: 1, p_out_bar_abs: 9 }), "size.gas"], [M("compressor", { shaft_kW: 5000, gas: "CO2", p_out_bar_abs: 9 }), "size.p_in_bar_abs"], [M("compressor", { shaft_kW: 5000, gas: "CO2" }), "size.p_out_bar_abs"],
    [M("heat exchanger", { duty_kW: 5 }), "size.area_m2"], [M("fired heater", { duty_kW: 5000 }), "size.tubes"], [M("tray column", { diameter_m: 1, height_m: 9 }), "size.trays"], [M("packed column", { diameter_m: 1, height_m: 9 }), "size.packing_m3"],
    [M("drum", { diameter_m: 1 }), "size.volume_m3"], [M("tubular reactor", {}), "size.area_m2"], [M("stirred tank", { volume_m3: 60 }, { material: SS }), "size.mixer_kW"], [M("drum", { volume_m3: NaN }), "size.volume_m3"], [M("drum", { volume_m3: -3 }), "size.volume_m3"], [M("teapot", {}), "kind"]];
  for (const [m, field] of cases) { const r = priceMachine(m); assert.equal(r.status, "missing", field); assert.equal(r.missing_field, field); assert.equal(r.price, null); assert.match(r.reason, /./); }
  assert.equal(priceMachine(hx(5, 5, CS, { missing: "the block did not converge" })).reason, "the block did not converge");
  assert.match(priceMachine(M("membrane", { area_m2: 40 })).reason, /no rule for membranes/); assert.match(priceMachine({ kind: "other", name: "crusher" }).reason, /"crusher"/);
  assert.equal(priceMachine({ kind: "motor" }).missing_field, "size.shaft_kW");
});

test("every price says its year, index, what it includes, its range and what the range rests on", () => {
  for (const [, m] of LIMITS) {
    const r = price(m);
    assert.equal(r.year, 2025); assert.equal(r.currency, "USD"); assert.equal(r.price_level, "US"); assert.ok(r.index.title); assert.ok(r.includes, m.kind); assert.ok(r.group); assert.ok(r.section);
    assert.ok(r.range[0] < r.price && r.price < r.range[1]);
    if (r.label === "rough") assert.match(r.range_rests_on, /no test|no rule passed/); else assert.match(r.range_rests_on, /^\d+ of \d+ inside/);
    for (const s of r.source_ids) assert.ok(DATA.sources[s], `${m.kind}: ${s}`);
  }
  assert.match(price(M("motor", { shaft_kW: 100 })).range_rests_on, /^24 of 24/); assert.match(price(gas(9000)).includes, /with its electric motor/);
  assert.deepEqual(new Set(LIMITS.map(l => l[1].kind)), new Set(MACHINE_KINDS.filter(k => !["membrane", "other"].includes(k))));
});

test("rough: two figures that agree give 40 to 160 %, one alone ÷ 2.5 to × 2.5, figures further apart more", () => {
  const figure = price => [{ from: "a study", price, currency: "USD", year: 2025 }], one = price(gas(200)), P = one.price;
  assert.deepEqual(one.range_share, [1 / 2.5, 2.5]);
  const agree = price({ ...gas(200), other_figures: figure(1.2 * P) }); near(agree.price, P * Math.sqrt(1.2), 1e-12, "middle"); assert.deepEqual(agree.range_share, [0.4, 1.6]); assert.equal(agree.label, "rough");
  const apart = price({ ...gas(200), other_figures: figure(9 * P) }); near(apart.range_share[1], 3, 1e-12, "wide"); near(apart.range_share[0], 1 / 3, 1e-12, "wide");
  const m = price({ kind: "membrane", size: { area_m2: 10 }, other_figures: figure(500) }); assert.equal(m.label, "rough"); assert.equal(m.price, 500);
});

test("the user's own price wins, is marked and moved to 2025; CHEPTA's estimate stays beside it", () => {
  const r = price({ ...hx(100), number: 2, own_price: { price: 10000, currency: "USD", year: 2015, includes: "with insulation" } });
  assert.equal(r.label, "user"); near(r.price_each, 10000 * 494.102 / 280.325, 1e-9, "moved"); near(r.price, 2 * r.price_each, 1e-12, "two"); assert.deepEqual(r.range, [r.price, r.price]);
  assert.equal(r.estimate.label, "tested"); near(r.estimate.price, 2 * price(hx(100)).price, 1e-12, "estimate"); assert.equal(r.includes, "with insulation");
  const e = price({ kind: "other", name: "crusher", own_price: { price: 1000, currency: "EUR", year: 2020 } });          // European index first, then the currency
  near(e.price, 1000 * 119.3 / 97.9 * 1.129983, 1e-9, "euros"); assert.equal(e.index.id, "C28"); assert.equal(e.includes, "not stated");
  const late = price({ ...hx(100), own_price: { price: 10000, currency: "USD", year: 2026 } }); assert.equal(late.price, 10000); assert.match(late.remarks[0], /not moved/);
  assert.match(price({ ...hx(100), own_price: { price: 9, currency: "USD", year: 2025, includes: "with installation" } }).remarks.join(), /count it twice/);
  assert.equal(price({ ...M("drum", { volume_m3: 9999 }), own_price: { price: 7, currency: "USD", year: 2025 } }).estimate.status, "refused");
  for (const own_price of [{ price: 0, currency: "USD", year: 2025 }, { price: 5, currency: "GBP", year: 2025 }, { price: 5, currency: "USD", year: 1980 }, { price: 5, currency: "EUR", year: 2005 }, { price: "5", currency: "USD", year: 2025 }, { price: 5, currency: "USD" }])
    assert.throws(() => priceMachine({ ...hx(100), own_price }), e => e.code === "BAD_INPUT" && /own_price/.test(e.message));
});

test("the textbook stands beside the price, inside its own limits only, and never beside itself", () => {
  const log = (K, s) => 10 ** (K[0] + K[1] * Math.log10(s) + K[2] * Math.log10(s) ** 2);
  const e = price(hx(200)).second_opinion;
  assert.equal(e.label, "textbook, not a price"); near(e.price_each, log([4.3247, -0.303, 0.1634], 200) * 10 ** (0.03881 - 0.11272 * Math.log10(5) + 0.08183 * Math.log10(5) ** 2) * 494.102 / 171.808, 1e-9, "exchanger at 5 bar");
  near(price(hx(200, 3, MIX)).second_opinion.price_each, 1.81 * log([4.3247, -0.303, 0.1634], 200) * 494.102 / 171.808, 1e-9, "stainless tubes");
  assert.match(price(gas(1000)).second_opinion.remark, /far off/); assert.equal(price(hx(200)).second_opinion.remark, undefined);
  for (const m of [M("drum", { volume_m3: 5 }), M("pump", { shaft_kW: 9 }, { material: SS }), M("storage tank", { volume_m3: 100 }, { material: SS })]) { const s = price(m).second_opinion; assert.equal(s.price_each, null); assert.match(s.reason, /rests on the textbook/); }
  for (const m of [hx(9), hx(200, 150), gas(9000), M("kettle reboiler", { area_m2: 900 }), M("storage tank", { volume_m3: 100 })]) { const s = price(m).second_opinion; assert.equal(s.price_each, null, JSON.stringify(m)); assert.match(s.reason, /textbook/); }
});

test("reactors far from the usual methanol reactor are named", () => {
  const usual = { tubes: 9600, p_tube_bar: 60, p_shell_bar: 45 }, r = price(M("tubular reactor", { ...usual, methanol_t_day: 1488 }));
  near(r.usual_size.times_the_usual_volume, 1, 1e-9, "the usual one"); assert.equal(r.usual_size.far, false); assert.deepEqual(r.warnings, []); near(r.usual_size.price, r.price, 1e-9, "its price");
  const big = price(M("tubular reactor", { ...usual, methanol_t_day: 400 })); assert.equal(big.usual_size.far, true); assert.match(big.warnings[0], /3.72 times/);
  assert.match(price(M("tubular reactor", usual)).remarks.join(), /known only for methanol/);
  // tubes from the area inside
  near(price(M("tubular reactor", { area_m2: 9600 * Math.PI * 0.0339 * 7, p_tube_bar: 60, p_shell_bar: 45 })).price, r.price, 1e-9, "from the area");
  const wide = { tubes: 9600, tube_od_m: 0.05, tube_wall_m: 0.0021, tube_length_m: 7 }, A = 9600 * Math.PI * 0.0458 * 7;      // area and volume give the width of the tubes
  near(price(M("tubular reactor", { area_m2: A, volume_m3: A * 0.0458 / 4 })).price, price(M("tubular reactor", wide)).price, 1e-9, "from area and volume");
});

const item = (item_kind, size, more = {}) => ({ id: "I", kind: "other", name: item_kind, item_kind, size, pressure_bar: null, vacuum: false, material: "not given", number: 1, spare: 0, assumptions: [], ...more });
test("equipment that is not simulated: the rules of sections 18 and 19", () => {
  for (const [kind, size, p] of grid.items) near(price(item(kind, size)).price, p, 4e-6, kind);
  near(price(item("solid-fuel-boiler", { steam_t_h: 250 })).price, Math.cbrt(52.51 * 53.03 * 66.23) * 1e6, 1e-3, "boiler, worked example");
  near(price(item("hammer-mill", { solids_t_d: 50 })).price, 91000 * 0.5 ** 0.8 * 358.37 / 218.342, 0.01, "one price, moved in size");
  near(price(item("air-compressor", { shaft_kW: 100 })).price, 71700, 1e-3, "air compressor"); near(price(item("air-compressor", { shaft_kW: 100 }, { kind: "compressor" })).price, 71700, 1e-3, "the same as a compressor");
  const labels = { "belt-conveyor": "tested", "belt-filter-press": "tested", chiller: "tested", "plate-filter-press": "tested", "solid-fuel-boiler": "provisional", dryer: "provisional", centrifuge: "provisional", thickener: "provisional", "impact-crusher": "provisional", "hammer-mill": "rough" };
  const good = { "belt-conveyor": { width_in: 18, length_m: 10 }, "belt-filter-press": { width_m: 1 }, chiller: { cooling_kW: 200 }, "plate-filter-press": { cake_m3: 1 }, "solid-fuel-boiler": { steam_t_h: 200 }, dryer: { solids_t_d: 4 }, centrifuge: { solids_t_d: 5 }, thickener: { area_m2: 4 }, "impact-crusher": { solids_t_h: 600 }, "hammer-mill": { solids_t_d: 200 } };
  for (const [k, l] of Object.entries(labels)) { const r = price(item(k, good[k])); assert.equal(r.label, l, k); for (const s of r.source_ids) assert.ok(DATA.sources[s], s); }
  assert.deepEqual(price(item("impact-crusher", { solids_t_h: 600 })).range_share, [1 / 2.5, 2.5]);         // provisional by decision, but no test: the wide range
  for (const [k, r] of Object.entries(DATA.items)) if (r.size) for (const f of [0.99 * r.limits[0], 1.01 * r.limits[1]]) { const x = priceMachine(item(k, { [r.size]: f })); assert.equal(x.status, "refused", k); assert.equal(x.limit.field, `size.${r.size}`); assert.ok(price(item(k, { [r.size]: r.limits[1] })).price > 0, k); }
  assert.equal(priceMachine(item("belt-conveyor", { width_in: 20, length_m: 9 })).limit.field, "size.width_in"); assert.equal(priceMachine(item("belt-conveyor", { width_in: 24, length_m: 31 })).limit.field, "size.length_m");
  assert.equal(priceMachine(item("dryer", {})).missing_field, "size.solids_t_d"); assert.equal(priceMachine(item("screw-conveyor", { length_m: 4 })).status, "missing");
  const file = [{ equipment: "belt conveyor", size: 10, unit: "m2", price: 7, currency: "USD", year: 2025 }]; assert.equal(priceMachine(item("belt-conveyor", { width_in: 10 / 0.0254 / 10, length_m: 10 }), { own_prices: file }).own_file.price_each, 7);
});

test("fields that may be empty in the list of machines", () => {
  const r = price(hx(200, 9, CS, { size: { area_m2: 200, p_shell_bar: null, p_tube_bar: 9 } })); near(r.price, price(hx(200, 9)).price, 1e-12, "tubes"); assert.match(r.remarks.join(), /pressure of the shell is not known/);
  assert.equal(price(hx(200, null, CS, { size: { area_m2: 200, p_tube_bar: 9 } })).label, "tested");
  assert.equal(priceMachine(hx(200, 5, "not given")).missing_field, "material"); assert.equal(price(M("motor", { shaft_kW: 50 }, { material: null, pressure_bar: null })).label, "provisional"); assert.equal(price(M("turbine", { shaft_kW: 20000, gas: "steam" }, { material: "not given", pressure_bar: null })).label, "provisional");
  // a reactor by area, volume and shell only, as the list gives it: one full shell of the usual design
  const A = 9600 * Math.PI * 0.0339 * 7; near(price(M("tubular reactor", { area_m2: A, volume_m3: A * 0.0339 / 4, shell_diameter_m: 4.8 })).price, price(M("tubular reactor", { tubes: 9600 })).price, 1e-9, "reactor");
});

test("unknown options are refused", () => { assert.throws(() => priceMachine(hx(10), { year: 2030 }), e => e.code === "BAD_INPUT"); assert.throws(() => priceMachine(null), e => e.code === "BAD_INPUT"); });

// python3 validation/python/cost_data.py compares the whole file; here the raw numbers again without Python
test("src/data/cost.json agrees with the records of validation/data/cost/", () => {
  const cost = f => read(`validation/data/cost/${f}.json`), index = cost("indexes"), six = 1e-9;
  for (const [k, s] of Object.entries(DATA.index)) assert.deepEqual(s.annual_mean, index.series[k].annual_mean, k);
  assert.deepEqual(DATA.usd_per_eur.annual_mean, index.usd_per_eur.annual_mean); assert.deepEqual(DATA.rules.motor.kW_kg, cost("customs-shipments").motor_weights.kW_kg);
  const now = (r, usd = r.price_each) => usd * (r.index ? index.series[r.index].annual_mean[2025] / index.series[r.index].annual_mean[r.year] : 1) / (r.basis === "installed" ? 1.36 : 1);
  const records = new Map(["prices", "compressor-crusher-prices", "missing-equipment-prices"].flatMap(f => cost(f).prices.map(r => [r.id, r])));
  let n = 0;
  for (const rule of ["centrifugal pump", "feed pump", "blower", "air compressor", "reciprocating compressor", "steam turbine"]) for (const [id, size, usd] of DATA.rules[rule].points) {
    const r = records.get(id); near(usd, now(r), six, id); n++;
    if (rule !== "feed pump") near(size, r.size_SI.value, six, id);
  }
  assert.ok(n > 100);
  const formulas = [...cost("published-formulas").formulas, ...cost("textbook-formulas").formulas], K = id => formulas.find(f => f.id === id).K;
  for (const [ours, id] of Object.entries({ vessel: "vessel", exchanger: "exchanger-fixed", pump: "pump", compressor: "compressor", tank: "tank", trays: "trays-module", "fired heater": "fired-heater", fan: "fan-radial", "agitated vessel": "agitated-vessel" })) assert.deepEqual(DATA.textbook.formulas[ours].K, K(id), id);
  const licences = readFileSync(new URL("../src/data/LICENSES.md", import.meta.url), "utf8");
  for (const [id, s] of Object.entries(DATA.sources)) { assert.ok(s.citation && s.link, id); assert.ok(licences.includes(`\`${id}\``) || licences.includes(s.link), `${id} is not in LICENSES.md`); }
});
