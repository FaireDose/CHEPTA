// More textbook formulas printed in open papers and the compressor formula up to the customer, validation/data/cost/textbook-formulas.json
// (docs/decisions/2026-12-25-07-textbook-formulas.md). The engine does not use them. Everything is recomputed by validation/python/textbook_formulas_check.py;
// here the key rules and points printed in the sources.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const book = read("textbook-formulas.json");
const result = read("textbook-formula-test.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);

test("the values of every formula come from a paper under CC BY and a second document confirms them", () => {
  for (const f of book.formulas) {
    assert.match(book.sources[f.source].licence, /^CC BY(?!-)/, f.id);
    assert.ok(f.checked_against.length > 0 && !f.checked_against.includes(f.source), f.id);
  }
  assert.equal(book.book.rows_now, book.book.rows_before + book.formulas.length);
});

test("a formula that is not judged has no verdict of its own and says why", () => {
  const judged = Object.keys(result.judged.groups);
  assert.equal(judged.length, book.formulas.filter(f => f.status === "judged").length);
  for (const f of book.formulas.filter(x => x.status === "shown, not judged")) assert.ok(f.why_not_judged, f.id);
});

test("DOE's printed compressor prices follow from the formula at two efficiency levels", () => {
  const w = book.compressor_to_customer, eta = { fixed: [-0.00928, 0.139, 0.271], variable: [-0.0155, 0.216, 0.00905] }, k = { fixed: 0.82, variable: 1.302 };
  for (const kind of ["fixed", "variable"]) w.flow_cfm.forEach((v, i) => {
    const ln = Math.log(v * 0.471947), [a, b, c] = eta[kind], e0 = a * ln * ln + b * ln + c;
    const price = d => k[kind] * (4.72 * v + 2500 + (136.88 * v + 10000) * (e0 + (1 - e0) * d / 100) ** 3);
    near(price(w[kind].d_baseline), w[kind].baseline[i], 0.007, `${kind} baseline ${v}`);
    near(price(0), w[kind].EL3[i], 0.005, `${kind} EL 3 ${v}`);
  });
  near(w.markups["below 500 cfm"].baseline, w.distributor_alone.baseline * (1 + w.sales_tax), 0.05, "all routes with tax against the distributor alone with tax");
});

test("verdicts follow the rule: 8 of 10 inside, at least five prices, two sources for a full pass", () => {
  for (const part of ["judged", "shown", "other_countries", "compressors"]) {
    for (const [name, g] of Object.entries(result[part].groups)) {
      const rows = result[part].rows.filter(r => r.group === name && r.counted), inside = rows.filter(r => r.error >= -0.375 && r.error <= 1.5).length;
      const want = rows.length < 5 ? "too few to judge" : inside < 0.8 * rows.length ? "does not pass" : new Set(rows.map(r => r.source)).size > 1 ? "passes" : "passes, one source";
      assert.equal(g.verdict, want, name);
    }
  }
});
