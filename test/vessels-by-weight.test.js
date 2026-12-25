// Vessel prices with weight or shape, validation/data/cost/vessel*.json, and the price by weight (docs/decisions/2026-12-25-08-vessels-by-weight.md).
// The engine does not use them. Everything is recomputed by validation/python/vessels_by_weight_check.py; here the rules of the records, the slope and one price by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const book = read("vessel-prices.json"), result = read("vessels-by-weight.json"), factors = read("vessels-factors.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);

test("every contract has its tender, place, shape and a price without VAT; what is out says why", () => {
  assert.equal(new Set(book.ukraine.map(r => r.id)).size, 21);
  for (const r of book.ukraine) {
    assert.ok(r.where && r.shape_from && r.price_basis && book.sources[r.source], r.id);
    assert.match(r.tender.link, /^https:\/\/prozorro\.gov\.ua\/tender\/UA-/);
    near(r.price_each / r.tender.rate_to_USD, r.tender.price_each_USD, 1e-4, r.id);
    assert.equal(r.in_test, !r.why_out, r.id);
  }
});

test("the thesis: 41 vessels, 31 with a weight, slips marked and not silently changed", () => {
  const uk = book.uk_1970_1973;
  assert.equal(uk.length, 41);
  assert.equal(uk.filter(r => r.weight_kg).length, 31);
  assert.deepEqual([uk[30].weight_as_printed, uk[30].weight_kg], [12700, 127000]);
  for (const r of uk) if (r.weight_kg && !r.slip) near(1000 * r.cost_GBP / r.weight_kg, r.printed_GBP_per_t, 0.03, `no. ${r.no}`);
});

test("the fixed slope is that of the thesis", () => {
  const [n, se] = factors["british_1970_1973"].all.weight.weight;
  assert.equal(Math.round(100 * n) / 100, result.slope);
  assert.ok(se < 0.04);
});

test("the verdict: passes with a whole buyer out, the blind part does not", () => {
  const t = k => result.tests[k].tables.all["2 by weight"];
  assert.deepEqual([t("Ukraine, all").inside, t("Ukraine, all").prices, t("Ukraine, all").passes], [25, 29, true]);
  assert.deepEqual([t("Ukraine, kept aside (blind)").inside, t("Ukraine, kept aside (blind)").prices, t("Ukraine, kept aside (blind)").passes], [11, 18, false]);
  assert.equal(result.tests["US, carbon steel"].tables.all["2 by weight"].passes, false);
});

test("the worked example, 10 m3 at 10 bar, by hand", () => {
  const D = (12 * 10 / (10 * Math.PI)) ** (1 / 3), L = 3 * D, S = 137.895 * 0.85;
  const t = 1 * D / 2 / (S - 0.6) + 0.0015875, u = 1 * D / (2 * S - 0.2) + 0.0015875;
  const kg = (Math.PI * (D + t) * t * L + 2 * 1.084 * (D + u) ** 2 * u) * 7850 * 1.15;
  const ex = factors.example_10_m3["10"];
  near(kg, ex.kg, 1e-3, "weight");
  const price = Math.cbrt(ex.nearest.reduce((a, [, w, p]) => a * p * (kg / w) ** 0.86, 1));
  near(price, ex.Ukraine_by_weight, 2e-3, "price");
});

test("other countries: calculated and untested, outside the test, and the Ukrainian level is kept apart", () => {
  const c = read("vessels-countries.json"), row = c.same_vessel["10 m3, 10 bar"];
  near(row["measured level, Ukraine"], factors.example_10_m3["10"].Ukraine_by_weight, 1e-9, "one level");
  assert.ok(row.calculated.DE > 2 * row["measured level, Ukraine"]);
  assert.equal(read("shop-accounts-europe.json").values.C2529["2023"].DE.AV_HW_EUR, 51.74);
  assert.ok(!Object.keys(result.tests).some(k => /Europe|German/.test(k)));
});
