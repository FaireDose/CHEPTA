// Prices and formulas for compressors, crushers, conveyors, small boilers, filter presses and motors, validation/data/cost/compressor-crusher-*.json, and
// how far they are from real prices (docs/decisions/2026-12-25-04-compressors-crushers.md). The engine does not use them. Everything is recomputed by
// validation/python/compressors_crushers_check.py; here the key rules and points printed in the sources.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const { prices, sources, number_not_printed: silent } = read("compressor-crusher-prices.json");
const { formulas } = read("compressor-crusher-formulas.json");
const army = read("ep-1110-1-8-2016-rows.json");
const result = read("compressor-crusher-test.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);

test("every price has a source, a place, a size and a year; ids are unique; no supplier is recorded", () => {
  assert.equal(new Set(prices.map(r => r.id)).size, prices.length);
  for (const r of prices) {
    assert.ok(sources[r.source] && r.where && r.group && r.evidence, r.id);
    assert.ok(r.size.value > 0 && r.price > 0 && Number.isInteger(r.year), r.id);
    assert.ok(!("supplier" in r) && !("vendor" in r), r.id);
  }
});

test("an order that does not print the number of units is in no verdict", () => {
  const rows = [...result.formula.rows, ...result.real_prices.rows];
  for (const r of prices.filter(p => /not printed/.test(p.units_basis))) assert.ok(!rows.some(x => x.id === r.id && x.counted), r.id);
  assert.ok(silent.length > 0 && !silent.some(s => rows.some(x => x.id === s.award)));
});

test("the DOE and the European study are recorded as one source", () => {
  const f = Object.fromEntries(formulas.map(x => [x.id, x]));
  assert.match(f["screw-fixed-doe"].origin, /vhk-2014/);
  assert.match(f["screw-variable-doe"].origin, /vhk-2014/);
});

test("printed points: DOE Table IV.21 (1,000 cfm, EL 3) and IV.25, and the European average machine", () => {
  const q = 1000 * 0.471947, e = -0.00928 * Math.log(q) ** 2 + 0.139 * Math.log(q) + 0.271;
  near(0.82 * (4720 + 2500 + (136880 + 10000) * e ** 3), 62159, 0.005, "fixed speed, 1,000 cfm");
  const p = formulas.find(x => x.id === "piston-doe");
  near(p.a * 25 ** p.b, 1969, 0.002, "piston, 25 cfm");
  const o = formulas.find(x => x.id === "oilfree-fixed-vhk");
  near(Math.exp(o.A + o.b1 * Math.log(o.efficiency_percent) ** o.b2 + o.c1 * Math.log(1350) ** o.c2), 13927, 0.002, "oil-free, 13.5 kW");
});

test("the list prices of the Army book follow from the printed values", () => {
  for (const r of army.rows.filter(x => x.weight_cwt <= 240))
    assert.ok(Math.abs((r.value_USD - r.weight_cwt * 17.43) / 1.058 / 0.925 - r.list_price_back_calculated_USD) <= 1, r.id); // stored in whole dollars
});

test("verdicts follow the rule: 8 of 10 inside, at least five prices", () => {
  for (const route of ["formula", "real_prices"]) {
    for (const [name, g] of Object.entries(result[route].groups)) {
      const e = result[route].rows.filter(r => r.group === name && r.counted).map(r => r.error);
      const inside = e.filter(x => x >= -0.375 && x <= 1.5).length;
      assert.equal(e.length, g.prices, name);
      const want = e.length < 5 ? "too few to judge" : inside < 0.8 * e.length ? "does not pass" : "passes";
      assert.ok(g.verdict.startsWith(want), name);
    }
  }
});
