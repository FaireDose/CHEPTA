// Prices of public contracts in Western Europe, validation/data/cost/western-europe-prices.json, and the reference prices of two regional price lists
// (docs/DATA_RULES.md, section 14; docs/decisions/2026-12-25-10-western-europe-prices.md). The engine does not use them. The comparison is made by
// validation/python/western_europe_prices.py and recomputed here for one kind; the shared checks of all cost records are in check_cost_records.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const text = f => readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8");
const json = f => JSON.parse(text(f));
const { prices } = json("western-europe-prices.json");
const lists = json("western-europe-price-lists.json").prices;
const { sources } = json("sources.json");
const result = json("western-europe-test.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);
const PORTAL = { PT: "pt-base", IT: "it-anac", ES: "es-cat-contractes", DE: "de-oeffentlichevergabe", AT: "at-kerndaten", FR: "fr-decp" };

test("every contract price has its fields, one id, a link that names the contract, and the source of its country", () => {
  const ids = new Set([...json("prices.json").prices, ...json("tender-prices.json").prices].map(r => r.id));
  for (const r of prices) {
    for (const f of ["id", "family", "type", "material", "design", "units_basis", "includes", "where", "price_date"]) assert.ok(typeof r[f] === "string" && r[f].length, `${r.id}: ${f}`);
    assert.ok(!ids.has(r.id), `${r.id}: twice`);
    ids.add(r.id);
    assert.deepEqual([r.kind, r.basis, r.currency], ["A", "purchased", "EUR"], r.id);
    assert.ok(["signed public contract", "award of a public contract"].includes(r.evidence), r.id);
    assert.ok(r.size.value > 0 && r.size_SI.value > 0 && r.price > 0, r.id);
    assert.equal(r.source, PORTAL[r.tender.country], r.id);
    assert.ok(sources[r.source], r.id);
    assert.ok(r.tender.link.startsWith("https://") && decodeURIComponent(r.tender.link).includes(r.tender.number), `${r.id}: link`);
    assert.equal(r.price_date.slice(0, 4), String(r.year), r.id);
    assert.ok(r.year >= 2010, `${r.id}: before the index`);
    near(r.price_each, r.price / r.units_in_price, 1e-3, r.id);
    near(r.tender.price_each_USD, r.price_each / r.tender.rate_to_USD, 1e-4, r.id);
    assert.equal(r.erected, r.includes.startsWith("ERECTION OR INSTALLATION IS INSIDE THE PRICE."), `${r.id}: erection must be said in capitals`);
  }
});

test("price lists are reference prices of kind B, never contracts", () => {
  for (const r of lists) {
    assert.equal(r.kind, "B", r.id);
    assert.ok(!r.tender && !r.price_date && r.basis.includes("without labour, overhead, profit and VAT"), r.id);
    assert.ok(["it-toscana-2026", "it-puglia-2026"].includes(r.source), r.id);
  }
  const pump = lists.find(r => r.where === "TOS26_PR.P30.126.030"); // 75 kW, 9,891.85 EUR without overhead and profit
  assert.deepEqual([pump.size.value, pump.price_each], [75, 9891.85]);
});

test("worked example: two stainless tanks of 10 m3 bought in Portugal in 2017", () => {
  const r = prices.find(p => p.tender.number === "3742758");
  assert.deepEqual([r.price, r.units_in_price, r.price_each, r.size_SI.value, r.material], [9600, 2, 4800, 10, "stainless steel 316L"]);
});

test("the stored verdicts follow from the stored errors and the rule: 8 of 10 inside -37.5 to +150 %, five prices, two buyers", () => {
  for (const t of result.tests) {
    const e = t.judged.rows.map(r => r.error).filter(x => x !== null);
    const inside = e.filter(x => x >= -0.375 - 1e-9 && x <= 1.5 + 1e-9).length;
    assert.equal(e.length, t.judged.calculated, t.group);
    if (e.length) assert.equal(inside, t.judged.inside, t.group);
    const verdict = e.length < 5 || t.judged.sources < 2 ? "not testable" : inside / e.length >= 0.8 ? "passes" : "fails";
    assert.equal(t.verdict, verdict, t.group);
    if (t.level) assert.ok(t.verdict === "passes" && t.countries.length > 1, t.group);
  }
});

test("no person, contact or supplier is recorded", () => {
  assert.doesNotMatch(text("western-europe-prices.json"), /@|\+\d{2} ?\d{3}|supplier_name|contactPoint/i);
});
