// Prices from customs records, validation/data/cost/customs-*.json (docs/decisions/2026-12-26-02-customs-and-comparison.md).
// The engine does not use them. Everything is recomputed by validation/python/customs_prices_check.py; here the rules and some values by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const data = read("customs-shipments.json"), out = read("customs-test.json");

test("every line has a country, a month of 2023 to 2025, a value and a weight", () => {
  for (const [code, p] of Object.entries(data.products)) for (const r of p.rows) {
    assert.equal(r.length, p.columns.length, code);
    assert.match(r[0], /^[A-Z]{2}$/);
    assert.match(r[1], /^202[345]-(0[1-9]|1[0-2])$/);
    assert.ok(r.slice(2).every(x => x > 0), `${code} ${r}`);
  }
  const kg = data.motor_weights.kW_kg;
  for (let i = 1; i < kg.length; i++) assert.ok(kg[i][0] > kg[i - 1][0] && kg[i][1] >= kg[i - 1][1]);
});

test("the motor rule passes on real purchase orders from two buyers", () => {
  const t = out.motors["public purchase orders"];
  assert.ok(t.figures >= 5 && t.inside >= 0.8 * t.figures);
  assert.ok(new Set(t.rows.map(r => r.id.slice(0, 2))).size >= 2);
});

test("the motor of 1,187 kW by hand", () => {
  const kg = 5600 * (6340 / 5600) ** (Math.log(1186.83 / 1170) / Math.log(1250 / 1170));
  const price = out["motors of the five plants"]["1186.83"];
  assert.ok(Math.abs(price / (kg * out.motors["85015399"].USD_per_kg) - 1) < 1e-3, `${price} against ${kg} kg`);
});

test("the customs price of heat exchangers fails on real quotes, so it sets no price alone", () => {
  const t = out["heat exchangers"].tests;
  assert.ok(t.ordinary.inside < 0.8 * t.ordinary.figures);
  const rough = read("rough-estimates.json").items.filter(r => r.estimates.some(e => e.from.includes("customs")) && r.kind !== "motor");
  assert.ok(rough.length === 2 && rough.every(r => !r.supported));
});
