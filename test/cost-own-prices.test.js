// The user's own price file (src/cost/own-prices.js). All prices here are invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ownPriceFor, readOwnPrices } from "../src/cost/own-prices.js";
import { priceMachine } from "../src/cost/price.js";

const HEAD = "equipment,size,unit,material,max. pressure in bar,price,currency,year,includes\n";
const near = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) <= tol, `${what}: ${a} against ${b}`);
const HEX = ["WPU1075", "C2529"], hx = (area_m2, bar = 5, more = {}) => ({ id: "E", kind: "heat exchanger", size: { area_m2 }, pressure_bar: bar, material: "carbon steel", ...more });
const file = lines => { const r = readOwnPrices(HEAD + lines.join("\n")); assert.deepEqual(r.errors, []); return r; };
const row = (size, bar, price, more = "USD,2025,") => `heat exchanger,${size},m2,carbon steel,${bar},${price},${more}`;

test("the example of the rule: 50 m² 20,000 and 200 m² 50,000 give about 31,600 at 100 m²", () => {
  const f = file([row(50, 10, 20000), row(200, 10, 50000)]), p = ownPriceFor(hx(100), f, HEX);
  near(p.price_each, 20000 * 2.5 ** (Math.log(2) / Math.log(4)), 1e-12, "line of the logarithms"); near(p.price_each, 31600, 1e-3, "about 31,600"); assert.deepEqual(p.rows.map(r => r.row), [2, 3]);
  assert.equal(ownPriceFor(hx(50), f, HEX).price_each, 20000); assert.equal(ownPriceFor(hx(200), f, HEX).rows.length, 1);
  for (const a of [49.9, 200.1]) { const q = ownPriceFor(hx(a), f, HEX); assert.equal(q.price_each, null); assert.match(q.reason, /^no price in your file: .*outside the sizes of the file \(50 to 200 m2\)/); }
});

test("the nearest rows on both sides; enough pressure; the least pressure that is enough at one size", () => {
  const f = file([row(20, 40, 15000), row(50, 10, 20000), row(80, 10, 26000), row(80, 40, 40000), row(200, 40, 90000)]);
  assert.deepEqual(ownPriceFor(hx(100, 10), f, HEX).rows.map(r => r.row), [4, 6]); assert.deepEqual(ownPriceFor(hx(100, 11), f, HEX).rows.map(r => r.row), [5, 6]);
  assert.deepEqual(ownPriceFor(hx(60, 11), f, HEX).rows.map(r => r.row), [2, 5]); assert.match(ownPriceFor(hx(60, 41), f, HEX).reason, /no row is good for 41 bar/);
  assert.match(ownPriceFor(hx(60, 5), file([row(50, "", 20000), row(80, "", 26000)]), HEX).reason, /no row is good for 5 bar/); assert.ok(ownPriceFor(hx(60, 0), file([row(50, "", 20000), row(80, "", 26000)]), HEX).price_each);
});

test("nothing that fits: no price and the reason, never a guess", () => {
  const f = file([row(50, 10, 20000), row(200, 10, 50000)]), why = m => ownPriceFor(m, f, HEX).reason;
  assert.match(why({ ...hx(100), kind: "drum" }), /no row for "drum"/); assert.match(why({ ...hx(100), material: "stainless" }), /in "stainless"/); assert.match(why({ ...hx(100), vacuum: true }), /vacuum/); assert.match(why({ ...hx(100), size: {} }), /no size in m2/);
});

test("rows with another content are never mixed", () => {
  const f = file([row(50, 10, 20000, "USD,2025,bare"), row(200, 10, 50000, "USD,2025,with insulation")]);
  assert.equal(ownPriceFor(hx(100), f, HEX).price_each, null);
  const g = file([row(50, 10, 20000, "USD,2025,bare"), row(200, 10, 50000, "USD,2025,Bare"), row(50, 10, 30000, "USD,2025,insulated"), row(200, 10, 70000, "USD,2025,insulated")]);
  const p = ownPriceFor(hx(100), g, HEX); assert.equal(p.price_each, null); assert.match(p.reason, /say which text of the column "includes" is meant/); assert.equal(p.candidates.length, 2);
  near(ownPriceFor(hx(100, 5, { own_includes: "bare" }), g, HEX).price_each, 31622.8, 1e-5, "chosen");
});

test("each price is moved to 2025 first, euros by the European index", () => {
  const p = ownPriceFor(hx(100), file([row(50, 10, 20000, "USD,2020,"), row(200, 10, 50000, "eur,2021,")]), HEX), a = 20000 * 494.102 / 320.117, b = 50000 * 1.173 * 1.129983;
  near(p.price_each, Math.sqrt(a * b), 1e-9, "both moved"); assert.match(p.remarks.join(), /row 2: moved from 2020/); assert.match(p.remarks.join(), /1 euro = 1.129983/);
});

test("CSV as programs write it: quotes, semicolons with decimal commas, tabs, blank lines, a byte order mark", () => {
  const a = readOwnPrices(`\uFEFF${HEAD}\r\n"heat exchanger",50,m²,"carbon steel, stainless tubes",10,20000,USD,2025,"with ""big"" flanges, bolts"\r\n\r\nPump,10,m³/h,Stainless Steel,,900,usd,2024,\r\n`);
  assert.deepEqual(a.errors, []); assert.deepEqual([a.rows[0].row, a.rows[0].unit, a.rows[0].material, a.rows[0].includes], [3, "m2", "carbon steel, stainless tubes", 'with "big" flanges, bolts']); assert.deepEqual([a.rows[1].row, a.rows[1].material, a.rows[1].unit, a.rows[1].max_pressure_bar], [5, "stainless", "m3/h", null]);
  const b = readOwnPrices("Equipment;Size;Unit;Material;Max pressure (bar);Price;Currency;Year;Includes\nmotor;7,5;kW;;;1250,50;EUR;2024;\n"); assert.deepEqual(b.errors, []); assert.deepEqual([b.rows[0].size, b.rows[0].price], [7.5, 1250.5]);
  assert.equal(readOwnPrices((HEAD + row(50, 10, 20000)).replace(/,/g, "\t")).rows.length, 1);
  assert.match(readOwnPrices(HEAD + "heatexchanger,5,m2,x,1,1,USD,2025,\npump,5,m2,x,1,1,USD,2025,").remarks.join("|"), /row 2: "heatexchanger" is none.*row 3: for "pump" the unit is m3\/h or kw/);
});

test("JSON: a list, a text, or { prices }", () => {
  const r = { equipment: "motor", size: 10, unit: "kW", price: 500, currency: "USD", year: 2025 };
  for (const x of [[r], JSON.stringify([r]), JSON.stringify({ prices: [r] }), { prices: [r] }]) { const q = readOwnPrices(x); assert.deepEqual(q.errors, []); assert.equal(q.rows[0].row, 1); }
  assert.equal(readOwnPrices([{ ...r, "max. pressure in bar": 6 }]).rows[0].max_pressure_bar, 6); assert.equal(readOwnPrices([{ ...r, max_pressure_bar: 6 }]).rows[0].max_pressure_bar, 6);
  assert.equal(priceMachine({ kind: "motor", size: { shaft_kW: 10 }, id: "M" }, { own_prices: readOwnPrices([r]), use_own_prices: true }).price, 500);
});

test("errors name the row and the column; good rows stay", () => {
  const bad = (line, column, message) => { const r = readOwnPrices(HEAD + row(50, 10, 20000) + "\n" + line); assert.equal(r.rows.length, 1, line); assert.equal(r.errors.length, 1, JSON.stringify(r.errors)); assert.equal(r.errors[0].row, 3); assert.equal(r.errors[0].column, column); assert.match(r.errors[0].message, message); assert.match(r.errors[0].message, /^Row 3/); };
  bad(",50,m2,cs,10,1,USD,2025,", "equipment", /empty/); bad("drum,,m3,cs,10,1,USD,2025,", "size", /empty/); bad("drum,big,m3,cs,10,1,USD,2025,", "size", /"big" is not a number/); bad("drum,-5,m3,cs,10,1,USD,2025,", "size", /above zero/);
  bad("drum,5,,cs,10,1,USD,2025,", "unit", /empty/); bad("drum,5,m3,cs,-1,1,USD,2025,", "max. pressure in bar", /negative/); bad("drum,5,m3,cs,10,0,USD,2025,", "price", /above zero/); bad('drum,5,m3,cs,10,"20,000",USD,2025,', "price", /write 20,000 without a thousands mark: 20000/);
  bad("drum,5,m3,cs,10,20.000,USD,2025,", "price", /thousands mark/); bad("drum,5,m3,cs,10,$500,USD,2025,", "price", /not a number/); bad("drum,5,m3,cs,10,500,GBP,2025,", "currency", /USD or EUR/); bad("drum,5,m3,cs,10,500,USD,25,", "year", /only from 1996/);
  bad("drum,5,m3,cs,10,500,EUR,2005,", "year", /only from 2010/); bad("drum,5,m3,cs,10,500,USD,2024.5,", "year", /whole number/); bad("drum,5,m3,cs,10,500,USD,2025,a,b", null, /10 fields/);
  assert.equal(readOwnPrices(HEAD + "drum,x,,cs,-1,y,USD,2025,").errors.length, 4);
  const whole = (x, message) => { const r = readOwnPrices(x); assert.equal(r.rows.length, 0); assert.equal(r.errors.length, 1); assert.match(r.errors[0].message, message); };
  whole("", /empty/); whole("equipment,size\npump,1", /missing: unit, material, max. pressure in bar/); whole("[{,", /not valid JSON/); whole(5, /CSV text, or a JSON list/); whole(HEAD + '"drum,5', /never closed/); whole([5], /Row 1: it must be an object/); whole(HEAD.replace("size", "price"), /missing: size/);
});

test("other machines by name, columns by volume of the shell or by width", () => {
  const f = readOwnPrices([{ equipment: "Crusher", size: 10, unit: "t/h", price: 100, currency: "USD", year: 2025 }, { equipment: "crusher", size: 40, unit: "t/h", price: 400, currency: "USD", year: 2025 }]);
  near(priceMachine({ kind: "other", name: "crusher", size: { value: 20, unit: "t/h" } }, { own_prices: f }).own_file.price_each, 200, 1e-12, "crusher");
  const col = { kind: "tray column", size: { diameter_m: 2, height_m: 10, trays: 9 }, pressure_bar: 0, material: "carbon steel" }, one = (unit, size) => priceMachine(col, { own_prices: [{ equipment: "tray column", size, unit, material: "carbon steel", max_pressure_bar: 5, price: 7, currency: "USD", year: 2025 }] }).own_file;
  assert.equal(one("m3", Math.PI * 10).price_each, 7); assert.equal(one("m", 2).price_each, 7); assert.match(one("m", 2).remarks.join(), /only the diameter/);
  assert.throws(() => priceMachine(col, { own_prices: [{ equipment: "drum" }] }), e => e.code === "BAD_INPUT" && /Row 1/.test(e.message));      // rows given directly: an error is not passed over
});
