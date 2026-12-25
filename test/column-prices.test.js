// Prices of distillation columns, validation/data/cost/column-*.json (docs/decisions/2026-12-25-12-column-prices.md).
// The engine does not use them. Everything is recomputed by validation/python/column_prices_check.py; here the rules of the records and one price by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const book = read("column-prices.json"), result = read("column-price-test.json"), estimates = read("column-estimates.json").estimates;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);
const by = id => result.real.find(r => r.id === id);

test("every price has its source and place; only a quote or a paid purchase is tested, one per project", () => {
  assert.equal(new Set(book.prices.map(r => r.id)).size, book.prices.length);
  for (const r of book.prices) {
    assert.ok(book.sources[r.source]?.link && r.where && r.price > 0 && r.covers, r.id);
    if (r.in_test) assert.ok(r.list === "real" && ["quote", "actual purchase"].includes(r.evidence), r.id);
  }
  const tested = book.prices.filter(r => r.in_test);
  assert.equal(new Set(tested.map(r => r.source)).size, tested.length);
  const ids = new Set(book.prices.map(r => r.id));
  for (const e of estimates) assert.ok(e.origin && !ids.has(e.id), e.id);
});

test("three prices give no verdict, and the shell by weight is too low on both large ones; the run with four is kept", () => {
  assert.equal(result.real.length, 3);
  assert.match(result.verdict, /^none/);
  assert.deepEqual([result.real_tally.by_weight.inside, result.real_tally.by_weight.tested], [1, 3]);
  assert.deepEqual([result.first_run_tally.by_weight.inside, result.first_run_tally.by_weight.tested], [1, 4]);
  for (const id of ["ut-stripper", "bechtel-stripper-1"]) assert.ok(by(id).by_weight_error < -0.375, id);
});

test("the Texas stripper by hand: printed wall of 19.05 mm", () => {
  const D = 12.5 * 0.3048, H = (69 + 5 / 12) * 0.3048, t = 0.01905;
  const kg = (Math.PI * (D + t) * t * H + 2 * 1.084 * (D + t) ** 2 * t) * 8000 * 1.15;
  near(by("ut-stripper").kg, kg, 0.002, "weight");
  near(by("ut-stripper").by_weight, 1033 * kg ** 0.6478, 0.003, "price");
  near(by("ut-stripper").real, 1.9e6 * 388.817 / 262.212, 1e-5, "real price in 2025 dollars");
});
