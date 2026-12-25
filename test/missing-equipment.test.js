// Prices and formulas for equipment that had no route, validation/data/cost/missing-equipment-*.json, and how far they are from the real
// prices (docs/decisions/2026-12-25-03-missing-equipment.md). The engine does not use them. Everything is recomputed by
// validation/python/missing_equipment_check.py; here the key rules and three points.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const { prices, sources } = read("missing-equipment-prices.json");
const { formulas } = read("missing-equipment-formulas.json");
const result = read("missing-equipment-test.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);

test("every price has a source, a place, a size and a year; ids are unique", () => {
  assert.equal(new Set(prices.map(r => r.id)).size, prices.length);
  for (const r of prices) {
    assert.ok((sources[r.source] || r.source === "prices.json") && r.where && r.group, r.id);
    assert.ok(r.size.value > 0 && r.price > 0 && Number.isInteger(r.year) && r.evidence, r.id);
  }
});

test("a contract that does not print the number of units is in no verdict, except the one conveyor named in the rule", () => {
  const silent = new Set(prices.filter(r => /not printed/.test(r.units_basis)).map(r => r.id));
  for (const route of ["formula", "real_prices"])
    for (const r of result[route].rows) if (silent.has(r.id) && r.counted) assert.equal(r.id, "us16-cv-36x80");
});

test("a formula without a real price is marked not tested, and only US Government formulas are recorded", () => {
  for (const f of formulas) {
    assert.equal(f.kind, "B", f.id);
    assert.ok(/Government work/.test(sources[f.source].rights), f.id);
  }
  assert.equal(formulas.filter(f => f.status === "not tested").length, 12);
});

test("two printed formulas by hand, in their own money", () => {
  const f = Object.fromEntries(formulas.map(x => [x.id, x]));
  near(f["centrifuge-usbm"].a * 276.6 ** f["centrifuge-usbm"].b, 161252, 1e-3, "centrifuge, 276.6 t/d, 1984 dollars");
  near(f["bagfilter-epa-custom"].a + f["bagfilter-epa-custom"].b * 490000, 2.92e6, 0.03, "bag filter against the line of the figure");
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
  assert.equal(result.real_prices.groups["belt filter press"].verdict, "passes");
});
