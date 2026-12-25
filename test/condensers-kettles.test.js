// Real prices of condensers, kettles and fired heaters, validation/data/cost/condenser-*.json (docs/decisions/2026-12-25-13-condensers-kettles-heaters.md).
// The engine does not use them. Everything is recomputed by validation/python/condensers_kettles_check.py; here the rules of the records and some values by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const data = read("condenser-prices.json"), out = read("condenser-test.json"), sources = read("sources.json").sources;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);

test("every price has a source, a place, an area and says what it holds; what is not counted says why", () => {
  const all = [...data.prices, ...data.shown, ...data.heaters];
  assert.equal(new Set(all.map(r => r.id)).size, all.length);
  for (const r of all) {
    assert.ok(sources[r.source] && r.where && r.includes && r.evidence && r.basis === "purchased", r.id);
    near(r.price_each, r.price / r.units_in_price, 1e-9, r.id);
    near(r.size_SI.value, r.size.value * { ft2: 0.3048 ** 2, "MMBtu/h": 0.29307107, MW: 1 }[r.size.unit], 1e-4, r.id);
  }
  for (const r of data.shown) assert.ok(r.why_not_counted, r.id);
  assert.equal(data.heaters.filter(h => !h.why_not_counted).length, 1);
});

test("the contractor's overhead: divided by 1.32 the printed prices are round", () => {
  for (const [printed, round] of Object.entries(data.markup.round)) near(printed / data.markup.factor, round, 0.001, printed);
  for (const r of data.prices.filter(r => r.printed_price)) near(r.price * 1.32, r.printed_price, 1e-4, r.id);
});

test("one price by hand: 750,000 dollars of 1979 in dollars of 2025", () => {
  near(out.rows.find(r => r.id === "gey79-graham-3").real, 750000 * 91.7429 / 78.2667 * 494.102 / 85.2429, 1e-4, "real");
});

test("the wall of the kettle under vacuum holds three atmospheres by formula [10]", () => {
  const r = out.rows.find(r => r.id === "mti78-kettle-steam"), x = (r.shell_wall_mm / 1000 - 0.0254 / 16) / r.kettle_d;
  near(2.6 * 200000 * x ** 2.5 / (6.1 / r.kettle_d - 0.45 * Math.sqrt(x)), 3 * 0.101325, 1e-3, "collapse");
  near(r.kettle_d, 2 * r.bundle_d, 1e-4, "shell over bundle");
});

test("the verdict: 3 of 10 inside, so no condenser, kettle or heater of the five plants has a price", () => {
  const inside = out.rows.filter(r => r.calculated / r.real >= 0.625 && r.calculated / r.real <= 2.5).length;
  assert.deepEqual([out.rows.length, inside, out.tests.all.verdict], [10, 3, "does not pass"]);
  assert.ok(out.five_plants.length === 8 && out.five_plants.every(i => i.state === "without a price"));
});
