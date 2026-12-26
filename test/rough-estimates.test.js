// Estimates for the items of the five plants without a price, validation/data/cost/rough-estimates.json (docs/decisions/2026-12-25-16-rough-estimates.md).
// The engine does not use them. Everything is recomputed by validation/python/rough_estimates_check.py; here the rules and some values by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const out = read("rough-estimates.json"), list = read("five-plants-equipment.json").items;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);

test("only items without a price get an estimate; a range of 40 to 160 % needs a passed test or two figures that agree", () => {
  const priced = new Set(list.filter(i => ["tested", "provisional"].includes(i.state)).map(i => i.plant + i.item));
  assert.equal(out.items.length + priced.size, list.length);
  for (const r of out.items) {
    assert.ok(!priced.has(r.plant + r.item), r.item);
    if (!r.range) continue;
    if (r.range[1] < 2) assert.ok(r.supported || r.estimates.length > 1, r.item);
    else assert.ok(r.range[1] >= 2.5 && !r.supported, r.item);
    for (const e of r.estimates) assert.ok(r.number * e.each_USD_2025 >= 0.999 * r.range_USD_2025[0] && r.number * e.each_USD_2025 <= 1.001 * r.range_USD_2025[1], r.item);
  }
});

test("a rule counts as supported only with five figures and eight of ten inside", () => {
  for (const g of ["compressors, process gas", "exchangers, high pressure", "exchangers, large, low pressure"]) {
    assert.ok(out.test[g].figures >= 5 && out.test[g].inside >= 0.8 * out.test[g].figures, g);
  }
  assert.ok(out.test["tubular reactors"].figures < 5);
  assert.ok(out.items.filter(i => i.group === "tubular reactors").every(i => !i.supported));
});

test("the four parts add up to the total of each plant", () => {
  for (const [name, p] of Object.entries(out.plants)) {
    near(p.tested_USD_2025 + p.provisional_USD_2025 + p.supported_USD_2025 + p.rough_USD_2025, p.total_USD_2025, 1e-5, name);
    assert.ok(p.range_USD_2025[0] < p.total_USD_2025 && p.total_USD_2025 < p.range_USD_2025[1], name);
  }
});

test("the hydrogen compressor by hand: four machines moved to 11,939 kW", () => {
  const at = (usd, kW) => usd * (11939 / kW) ** 0.69;
  const bids = Math.cbrt(10.673e6 * 12.1e6 * 15.575e6) * 358.37 / 251.033;
  const middle = (at(bids, 13300) * at(38716300 * 358.37 / 200.6, 58824) * at(32478000 * 358.37 / 239.192, 31930) * at(6991000 * 358.37 / 239.192, 3160)) ** 0.25;
  near(out.items.find(i => i.item === "CP-H2").rough_USD_2025, middle, 1e-3, "CP-H2");
});
