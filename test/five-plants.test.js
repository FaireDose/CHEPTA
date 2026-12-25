// The equipment list of the five published plants, validation/data/cost/five-plants-*.json (docs/decisions/2026-12-25-11-five-plants-equipment.md).
// The engine does not use it. Everything is recomputed by validation/python/five_plants_check.py; here the rules of the list and some values by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const out = read("five-plants-equipment.json"), paper = read("five-plants-paper.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);
const STATES = ["tested", "provisional", "too few prices", "failed", "none"];

test("every item has a size or says that it has none, a material, a mark, and where each value comes from", () => {
  assert.equal(new Set(out.items.map(i => i.plant + i.item)).size, out.items.length);
  assert.equal(new Set(out.items.map(i => i.plant)).size, 5);
  for (const i of out.items) {
    assert.ok(i.size > 0 || i.unit === "not sized", i.item);
    assert.ok(STATES.includes(i.state) && i.material && i.route && i.number >= 1, i.item);
    for (const k of ["size", "pressure", "temperature", "material", "number"]) assert.match(i.from[k][0], /^(printed|calculated|assumed|Lab's saved result)$/, `${i.item}: ${k}`);
  }
  assert.deepEqual(out.items.filter(i => i.unit === "not sized").map(i => i.item), ["ejectors", "pretreatment"]);
});

test("a number without a tested or provisional route is never called a price", () => {
  for (const i of out.items) {
    const price = i.state === "tested" || i.state === "provisional";
    assert.equal(i.use, price ? "price" : "for ranking only, not a price", i.item);
    assert.equal("range_USD_2025" in i, price, i.item);
    if (price) { near(i.range_USD_2025[0], 0.4 * i.price_USD_2025, 1e-4, i.item); near(i.range_USD_2025[1], 1.6 * i.price_USD_2025, 1e-4, i.item); }
  }
});

test("the shares of each plant add up to one, and the gaps hold all that has no price", () => {
  for (const p of new Set(out.items.map(i => i.plant))) near(out.items.filter(i => i.plant === p).reduce((a, i) => a + i.share, 0), 1, 1e-4, p);
  const all = out.summary["all five"].plants_equal;
  near(out.gaps.reduce((a, g) => a + g.mean_share_of_five, 0), all["without a price"], 1e-4, "gaps");
});

test("two sizes by hand: the condenser E-104 and a reflux drum", () => {
  // 12,886 kW; 1,500 W/(m2 K); 174.4 to 143.5 C against water 20 to 30 C
  const a = 174.4 - 30, b = 143.5 - 20;
  near(out.items.find(i => i.item === "E-104").size, 12886e3 / 1500 / ((a - b) / Math.log(a / b)), 0.005, "E-104");
  // reflux 59.31 m3/h at reflux ratio 3, five minutes, half full
  near(out.items.find(i => i.item === "11 reflux drum").size, 59.31 * (4 / 3) / 60 * 5 * 2, 0.001, "reflux drum");
});

test("the methanol paper: printed areas follow from its printed duties and U, its printed costs add up to its total", () => {
  for (const r of out.method_check.exchangers) near(r.our_dT_K, r.paper_dT_K, 0.11, r.item);
  near(Object.values(paper.methanol.cost_MEUR_2020).reduce((a, b) => a + b, 0), 85.5, 0.001, "Table S17");
  for (const [k, v] of Object.entries(paper.methanol.cost_MEUR_2020)) near(out.items.find(i => i.plant === "methanol" && i.item === k).share, v / 85.51, 0.001, k);
});
