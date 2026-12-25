// Prices found by buyer (docs/decisions/2026-12-25-15-prices-by-buyer.md): what may be compared with what, and that no verdict is drawn from one source.
// The numbers are recomputed by validation/python/buyer_prices_check.py. The engine does not use them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const book = read("buyer-prices.json"), out = read("buyer-price-test.json"), { sources } = read("sources.json");

test("every price has a source, a place, a size, a country and what it includes; no supplier is recorded", () => {
  assert.equal(new Set(book.prices.map(r => r.id)).size, book.prices.length);
  for (const r of book.prices) {
    assert.ok(sources[r.source] && r.where && r.includes && r.evidence && r.tender.country && r.tender.buyer, r.id);
    assert.ok(r.size.value > 0 && r.price > 0 && Number.isInteger(r.year), r.id);
    assert.ok(!("supplier" in r) && !("supplier" in r.tender), r.id);
  }
});

test("the tray prices add up to the signed contract and are never called a column", () => {
  const trays = book.prices.filter(r => r.list === "trays only");
  assert.equal(Math.round(100 * trays.reduce((s, r) => s + r.tender.price_printed, 0)), 34398673);
  assert.ok(trays.every(r => /without the shell/.test(r.family)));
});

test("one source gives no verdict, and errors and limits agree", () => {
  assert.match(out.trays.verdict, /^no verdict/);
  assert.match(out.co2_compressor.verdict, /^no verdict/);
  for (const r of [...out.trays.rows, ...out.co2_compressor.rows]) assert.equal(r.inside, r.error >= -0.375 && r.error <= 1.5);
  assert.ok(out.whole_equipment.every(r => r.compared === false));
});
