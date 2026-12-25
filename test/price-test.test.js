// The results of the price test (proposal 0032, step C2; docs/decisions/2026-12-24-02-price-test.md): the stored file
// follows the pass rules that were written before the test, counts no price twice, and holds no program price.
// The numbers are recomputed by validation/python/price_test_check.py. The engine uses none of this.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const load = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url)));
const result = load("price-test.json");
const prices = new Map(load("prices.json").prices.map(r => [r.id, r]));
const { plants } = load("plant-totals.json");
const families = Object.entries(result.families);

test("each held-out row is a stored price, used once in its family, and the counts are the counts of the rows", () => {
  assert.ok(families.length >= 25);
  for (const [name, f] of families) {
    for (const [rows, s] of [[f.one_out_rows, f.one_out], [f.source_out_rows, f.source_out]]) {
      assert.equal(new Set(rows.map(r => r.id)).size, rows.length, name);
      const done = rows.filter(r => r.error !== null);
      assert.equal(done.length, s.n, name);
      if (s.n) assert.equal(done.filter(r => r.inside).length, s.inside, name);
      for (const r of rows) assert.equal(prices.get(r.id)?.kind, "A", r.id);
      for (const r of done) {
        assert.ok(r.low <= 0.7 && r.high >= 1.3, `${r.id}: a range narrower than 30 %`);
        assert.equal(r.inside, r.printed / r.predicted >= r.low && r.printed / r.predicted <= r.high, r.id);
      }
    }
    const same = f.one_out_rows.map(r => prices.get(r.id)).map(r => `${r.source} ${r.price_each} ${r.year}`);
    assert.equal(new Set(same).size, same.length, `${name}: the same printed price twice`);
  }
});

test("the verdicts follow the rules set before the test", () => {
  for (const [name, f] of families) {
    const a = f.one_out, b = f.source_out;
    let expected;
    if (b.n >= 5) {
      const narrow = b.median_range?.[0] >= -0.4 - 1e-6 && b.median_range?.[1] <= 0.6 + 1e-6;
      expected = b.share_inside < 0.8 ? "not good enough" : b.median_abs_error <= 0.3 && narrow ? "good" : "usable with a wide range";
    } else expected = f.prices >= 5 && a.share_inside >= 0.8 ? "usable with a wide range" : "not good enough";
    assert.equal(f.verdict, expected, name);
  }
});

test("the lines of the two plants add up to their printed installed totals; the gap in Davis's purchased total is kept", () => {
  const davis = plants["davis-2013"], sum = (area, key) => davis.items.filter(i => i.area === area).reduce((s, i) => s + i[key], 0);
  for (const [area, printed] of Object.entries(davis.area_installed_printed)) assert.ok(Math.abs(sum(+area, "printed_installed") - printed) <= 3, `area ${area}`);
  for (const [area, printed] of Object.entries(davis.area_purchased_printed)) {
    const gap = { 300: 14250001, 500: 1189740 }[area] ?? 0;
    assert.ok(Math.abs(printed - sum(+area, "purchased") - gap) <= 3, `area ${area}`);
  }
  const wooley = plants["wooley-1999"].items.reduce((s, i) => s + i.printed_installed, 0);
  assert.ok(Math.abs(wooley - 135025047) <= 5, `${wooley}`);
});

test("every published exchanger is in the built-up test, and the two with an unclear number of shells are apart", () => {
  const rows = result.exchangers_built_up.rows;
  assert.equal(rows.length, 13);
  assert.deepEqual(rows.filter(r => !r.shells_known).map(r => r.id).sort(), ["wooley99-h-501", "wooley99-h-517"]);
  assert.equal(result.exchangers_built_up.tests.ordinary.n + result.exchangers_built_up.tests["near 3,000 psig"].n, 11);
});

test("a reader can repeat example 1 of docs/COST_METHOD.md from the numbers printed there", () => {
  const page = readFileSync(new URL("../docs/COST_METHOD.md", import.meta.url), "utf8");
  const part = page.split("<!-- example: vessel -->")[1].split("<!-- end: vessel -->")[0];
  const num = s => Number(s.replaceAll(",", ""));
  const rows = [...part.matchAll(/^\| `[^`]+` \| ([\d.]+) \| [\d,]+ \| \d{4} \| (installed|purchased) \| ([\d,]+) \|/gm)].map(m => ({ x: Math.log(num(m[1])), y: Math.log(num(m[3])), S: num(m[1]) }));
  assert.equal(rows.length, 9);
  const mean = k => rows.reduce((s, r) => s + r[k], 0) / 9, mx = mean("x"), my = mean("y");
  const n = rows.reduce((s, r) => s + (r.x - mx) * (r.y - my), 0) / rows.reduce((s, r) => s + (r.x - mx) ** 2, 0);
  const s = Math.sqrt(rows.reduce((t, r) => t + (r.y - my - n * (r.x - mx)) ** 2, 0) / 7);
  const near = [...rows].sort((a, b) => Math.abs(Math.log(a.S / 10)) - Math.abs(Math.log(b.S / 10))).slice(0, 3);
  const price = Math.exp(near.reduce((t, r) => t + r.y + n * (Math.log(10) - r.x), 0) / 3);
  const h = Math.hypot(1.4149 * s * Math.sqrt(4 / 3), 2 / 3 * Math.log(1.73 / 1.36));
  const shown = num(part.match(/geometric mean of the three = \*\*([\d,]+) \$/)[1]), low = Number(part.match(/= ([\d.]+) times the price/)[1]);
  assert.ok(Math.abs(price / shown - 1) < 1e-3, `${price} against ${shown}`);
  assert.ok(Math.abs(Math.exp(-h) - low) < 2e-3, `${Math.exp(-h)} against ${low}`);
});

test("the 1998 program tables stay a comparison: no price record, no family and no verdict uses them", () => {
  const tables = load("program-tables-1998.json"), beside = load("price-compare.json");
  assert.equal(tables.source, "loh-2002");
  for (const r of prices.values()) assert.notEqual(r.source, "loh-2002", r.id);
  assert.ok(!JSON.stringify(result).includes("loh-2002"));
  const { rows } = beside.program_1998;
  assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
  for (const r of rows) assert.ok(Math.abs(r.table_now / r.printed - 1 - r.error) < 1e-4 * (1 + Math.abs(r.error)), r.id);
  // every family that failed is split, and no price is lost in the split
  const failed = families.filter(([, f]) => f.verdict === "not good enough").map(([n]) => n).sort();
  assert.deepEqual(Object.keys(beside.split).sort(), failed);
  for (const n of failed) assert.equal(Object.values(beside.split[n].kinds).reduce((s, k) => s + k.prices, 0), result.families[n].prices, n);
});
