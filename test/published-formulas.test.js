// Price formulas printed in open papers, validation/data/cost/published-formulas.json, and how far they are from the real prices
// (docs/decisions/2026-12-25-01-published-formulas.md). The engine does not use them. Everything is recomputed by
// validation/python/published_formulas_check.py; here the key rules and three points.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const book = read("published-formulas.json");
const result = read("published-formula-test.json");
const formula = Object.fromEntries(book.formulas.map(f => [f.id, f]));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);
const log = (id, s) => 10 ** (formula[id].K[0] + formula[id].K[1] * Math.log10(s) + formula[id].K[2] * Math.log10(s) ** 2);

test("values come only from CC BY papers, and every formula that calculates a price has a second reading", () => {
  for (const f of book.formulas) {
    const s = book.sources[f.source];
    assert.ok(s.use === "values" && s.licence.startsWith("CC BY") && !/NC|ND/.test(s.licence), f.id);
    assert.ok(f.where && f.range_from !== "", f.id);
    if (f.role === "main") assert.ok(f.checked_against.length > 0, `${f.id}: no second reading`);
  }
});

test("worked numbers of two open reports: a tank, and purchased = base x pressure x material", () => {
  near(log("tank", 3141.59), 169327, 1e-4, "tank of 3,141.59 m3, 2001 dollars");
  near(10 ** 5.008339735 * 3.484299751 * 3.1, 1101075.094, 1e-6, "reactor");
});

test("verdicts follow the rule: 8 of 10 inside, at least five prices; prices outside the printed limits are not counted", () => {
  for (const place of ["us", "ukraine"]) {
    for (const [name, g] of Object.entries(result[place].groups)) {
      const e = result[place].rows.filter(r => r.group === name && !r.outside_limits.length).map(r => r.error);
      assert.equal(e.length, g.prices, name);
      const inside = e.filter(x => x >= -0.375 && x <= 1.5).length;
      if (e.length) assert.equal(inside, g.inside_60, name);
      if (g.verdict.startsWith("passes")) assert.ok(e.length >= 5 && inside >= 0.8 * e.length, name);
      if (g.verdict === "does not pass") assert.ok(inside < 0.8 * e.length, name);
    }
  }
  assert.equal(result.us.groups["pumps, carbon steel or water"].verdict, "passes");
});
