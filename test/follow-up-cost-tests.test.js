// Three follow-up tests on recorded prices and three bids for a CO2 compressor, validation/data/cost/follow-up-tests.json
// (docs/decisions/2026-12-25-14-follow-up-tests.md). The engine does not use them. Everything is recomputed by
// validation/python/follow_up_tests_check.py; here the key rules and printed points.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const result = read("follow-up-tests.json"), bids = read("co2-compressor-bids.json"), shop = read("poland-shop-rate.json");
const tender = new Map(read("tender-prices.json").prices.map(r => [r.id, r]));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);
const inside = e => e >= -0.375 && e <= 1.5;

function follows(v, rows, what) {
  const e = rows.filter(r => r.error !== null);
  const n = e.filter(r => inside(r.error)).length, sources = new Set(e.map(r => r.source)).size;
  assert.deepEqual([v.calculated, v.inside, v.sources], [e.length, n, sources], what);
  assert.equal(v.verdict, e.length < 5 || sources < 2 ? "too few to judge" : n >= 0.8 * e.length ? "passes" : "fails", what);
}

test("verdicts follow the rule: 8 of 10 inside, five prices, two sources", () => {
  const { A, B, C } = result;
  follows(A.judged["both countries, a whole buyer left out"], A.rows["buyer left out"], "A, buyers");
  follows(A.judged["both countries, a whole country left out"], A.rows["country left out"], "A, countries");
  follows(B.judged["inside the accepted limits"], B.rows.filter(r => r.judged), "B");
  follows(C.judged["vessel and jacket, without a mixer"], C.rows, "C");
});

test("compressors: the two prices with a pipe network are out; every price is Czech or Polish", () => {
  const rows = result.A.rows["buyer left out"];
  assert.equal(rows.length, 44);
  for (const r of rows) {
    assert.ok(!["pl21-co-45", "pl26-co-23"].includes(r.id));
    assert.match(tender.get(r.id).tender.country, /^(CZ|PL)$/, r.id);
  }
  assert.equal(result.A["one level"], Object.values(result.A.directions).every(d => d.verdict === "passes"));
});

test("a unit whose material is not printed gets no price", () => {
  for (const r of [...result.B.rows, ...result.C.rows]) if (tender.get(r.id).material === "not printed") assert.equal(r.error, null, r.id);
});

test("the Polish shop hour: Eurostat's value of 2023 is the one already recorded, and the hour lies below the US one", () => {
  assert.equal(shop.value_added_per_hour_EUR["2023"], read("shop-accounts-europe.json").values.C2529["2023"].PL.AV_HW_EUR);
  assert.ok(result.shop_rate_PLN_per_production_hour["2022"] / 4.4615 < read("exchanger-built-up.json").inputs.shop_rate_US_2022);
});

test("three bids for one machine: the printed sums add up, and there is no verdict", () => {
  assert.deepEqual(bids.bids.map(b => b.total_USD), [11740300, 12611500, 17132500]);
  for (const b of bids.bids) near(b.price_USD + b.allowance_printed_USD + b.shipping_USD, b.total_USD, 1e-9, b.bidder);
  assert.match(result.D.verdict, /^none/);
  near(result.D.formulas["ig-compressor"].price, 1230000 * 13.3 ** 0.3992 * ratio("2020", "2017"), 1e-5, "Weiland");
});

function ratio(to, from) {
  const m = read("indexes.json").series.WPU114.annual_mean;
  return m[to] / m[from];
}
