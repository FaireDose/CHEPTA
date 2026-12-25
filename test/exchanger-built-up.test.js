// The built-up exchanger price against real prices (proposal 0032; docs/decisions/2026-12-24-04-exchanger-built-up.md): the
// stored results follow the pass rule written before the run, the prices kept aside are whole buyers chosen by the fixed rule,
// and the shop figures are those of the accounts. The numbers are recomputed by validation/python/exchanger_built_up_check.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const load = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url)));
const result = load("exchanger-built-up.json"), shop = load("shop-work.json"), { sources } = load("sources.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);
const ukraine = result.rows.filter(r => r.group === "Ukraine");

test("a row is inside when the real price is 40 to 160 for a shown price of 100, its parts add up, and the counts are the counts of the rows", () => {
  for (const r of result.rows) {
    near(r.error, r.built_up / r.real - 1, 1e-9, r.id);
    assert.equal(r.inside, r.real / r.built_up >= 0.4 && r.real / r.built_up <= 1.6, r.id);
    near(Object.values(r.parts).reduce((a, b) => a + b, 0), r.built_up, 1e-9, r.id);
  }
  const sets = { "Ukraine, all": ukraine, "Ukraine, kept aside": ukraine.filter(r => r.aside), "Ukraine, open": ukraine.filter(r => !r.aside), "US, near 3,000 psig": result.rows.filter(r => r.group === "US, near 3,000 psig") };
  for (const [name, rows] of Object.entries(sets)) {
    assert.equal(rows.length, result.tests[name].n, name);
    assert.equal(rows.filter(r => r.inside).length, result.tests[name].inside_60, name);
  }
  assert.ok(result.tests["Ukraine, kept aside"].share_inside_60 >= 0.8, "the pass rule");
  assert.equal(result.tests["US, near 3,000 psig"].inside_60, 0, "the gap at high pressure is shown, not closed");
});

test("the prices kept aside are whole buyers, in the order of the hash of their code, until half of the prices are kept", () => {
  assert.equal(result.frozen, true);
  const seen = ["33126849", "30019775", "03342250"], buyers = [...new Set(ukraine.map(r => r.buyer))].filter(b => !seen.includes(b));
  const order = buyers.map(b => [createHash("sha256").update(b).digest("hex"), b]).sort(([a], [b]) => (a < b ? -1 : 1));
  const kept = new Set();
  for (const [, b] of order) if (ukraine.filter(r => kept.has(r.buyer)).length * 2 < ukraine.length) kept.add(b);
  assert.equal(ukraine.length, 33);
  for (const r of ukraine) assert.equal(r.aside, kept.has(r.buyer), r.id);
});

test("the shop rate comes from the accounts of the trade, and the maker's table adds up", () => {
  const us = shop.trade_us;
  near(us.value_added, us.shipments - us.materials_total + 31944 + 114926, 1e-9, "value added");
  near(result.inputs.shop_rate_US_2022, us.value_added / us.production_hours, 1e-12, "US rate");
  // tubes + plate + demister + weld wire of each column, and the printed total
  const rest = [925862, 940349, 1151433, 1405598, 1697790], total = [2505107, 1740854, 1681488, 1816493, 2048520];
  shop.foster_wheeler.labour_against_tubes.labour_USD.forEach((x, i) => assert.equal(x + rest[i], total[i], `Table H-10, column ${i + 1}`));
  for (const [name, part] of Object.entries(shop)) if (part.source) assert.ok(sources[part.source], name);
});
