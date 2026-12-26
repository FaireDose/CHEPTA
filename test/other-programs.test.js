// Our prices beside other open programs, validation/data/cost/other-programs-*.json (docs/decisions/2026-12-26-03-how-other-simulators-price.md).
// A comparison only: the engine does not use it and it changes no price. The other programs are not needed here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const list = read("other-programs-machines.json").machines, runs = read("other-programs-runs.json"), out = read("other-programs-comparison.json");
const items = read("five-plants-equipment.json").items, rough = read("rough-estimates.json").items, ix = read("indexes.json").series;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);
const row = id => out.rows.find(r => r.id === id);

test("every machine of the list is in the table, with our accepted price and range", () => {
  assert.deepEqual(out.rows.map(r => r.id), list.map(m => m.id));
  for (const r of out.rows) {
    const same = i => i.plant === r.plant && i.item === r.item, e = rough.find(same), i = items.find(same);
    near(r.ours.price, e ? e.rough_USD_2025 / e.number : i.price_each_USD_2025, 1e-5, r.id);
    near(r.ours.low, r.ours.price * (e ? e.range[0] : 0.4), 1e-5, r.id);
    near(r.ours.high, r.ours.price * (e ? e.range[1] : 1.6), 1e-5, r.id);
  }
});

test("both ways to 2025 by hand: BioSTEAM from 2013, IDAES from 2006", () => {
  const p = out.plant_index, mean = ix.WPU1072.annual_mean, r = row("drum-FLASH3").others;
  const b = runs.prices.BioSTEAM["drum-FLASH3"].price, i = runs.prices.IDAES["drum-FLASH3"].price;
  near(r.BioSTEAM["plant index"], b * p[2025] / p[2013], 1e-5, "BioSTEAM, plant index");
  near(r.BioSTEAM["our index"], b * mean[2025] / mean[2013], 1e-5, "BioSTEAM, our index");
  near(r.IDAES["plant index"], i * p[2025] / p[2006], 1e-5, "IDAES, plant index");
  near(r.IDAES["our index"], i * mean[2025] / mean[2006], 1e-5, "IDAES, our index");
});

test("inside or outside our range is what the numbers say, and the counts of the decision file hold", () => {
  for (const r of out.rows) for (const o of Object.values(r.others)) if (o) for (const way of ["plant index", "our index"])
    assert.equal(o[`${way} inside our range`], o[way] >= r.ours.low && o[way] <= r.ours.high, r.id);
  const s = out.summary, n = (p, way) => [s[p][way]["inside our range"], s[p].machines];
  assert.deepEqual([n("BioSTEAM", "plant index"), n("BioSTEAM", "our index")], [[13, 17], [12, 17]]);
  assert.deepEqual([n("IDAES", "plant index"), n("IDAES", "our index")], [[13, 16], [10, 16]]);
  assert.deepEqual([n("Turton", "plant index"), n("Turton", "our index")], [[11, 15], [12, 15]]);
});

test("the saved table is what the script gives without the other programs", t => {
  try { execFileSync("python3", ["--version"], { stdio: "ignore" }); } catch { return t.skip("no Python here"); }
  execFileSync("python3", [new URL("../validation/python/other_programs.py", import.meta.url).pathname], { stdio: "pipe" });
});
