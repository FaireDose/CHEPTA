// Rough estimates of the five plants, validation/data/cost/rough-estimates.json (docs/decisions/2026-12-25-16-rough-estimates.md).
// The engine does not use them. Everything is recomputed by validation/python/rough_estimates_check.py; here the rules and one value by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const out = read("rough-estimates.json"), list = read("five-plants-equipment.json").items;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);

test("only items without a price get a rough estimate, and never a narrow range", () => {
  const priced = new Set(list.filter(i => ["tested", "provisional"].includes(i.state)).map(i => i.plant + i.item));
  assert.equal(out.items.length + priced.size, list.length);
  for (const r of out.items) {
    assert.ok(!priced.has(r.plant + r.item), r.item);
    if (!r.range_USD_2025) continue;
    assert.ok(r.factor >= 2.5, r.item);
    for (const e of r.estimates) assert.ok(r.number * e.each_USD_2025 >= 0.999 * r.range_USD_2025[0] && r.number * e.each_USD_2025 <= 1.001 * r.range_USD_2025[1], r.item);
  }
  assert.deepEqual(out.items.filter(r => r.rough_USD_2025 === null).map(r => r.item), ["ejectors"]);
});

test("the three parts add up to the total of each plant and stay apart", () => {
  for (const [name, p] of Object.entries(out.plants)) {
    near(p.tested_USD_2025 + p.provisional_USD_2025 + p.rough_USD_2025, p.total_USD_2025, 1e-5, name);
    assert.ok(p.range_USD_2025[0] < p.total_USD_2025 && p.total_USD_2025 < p.range_USD_2025[1], name);
  }
});

test("the largest kettle by hand: 4,708 m2 at the middle of three real prices per m2", () => {
  const r = out.items.find(i => i.item === "Dehydration Tower reboiler");
  near(r.rough_USD_2025, 4708.38 * Math.cbrt(2156.62 * 770.542 * 1296.35), 1e-4, "kettle");
});

test("the methanol reactors rest on the paper's figure alone: the built-up price draws a shell 10 m wide", () => {
  const r = out.items.find(i => i.item === "REACTOR1, REACTOR2");
  assert.equal(r.estimates.length, 1);
  near(r.rough_USD_2025, list.find(i => i.item === r.item).paper_USD_2025, 1e-4, "reactors");
});
