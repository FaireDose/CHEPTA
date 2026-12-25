// The price of a tank with a mixer as a sum of parts, validation/data/cost/mixing-tank-*.json (docs/decisions/2026-12-25-09-tanks-with-mixers.md).
// The engine does not use it. Everything is recomputed by validation/python/tanks_with_mixers_check.py; here the key rules and printed points.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8"));
const rec = read("mixing-tank-prices.json"), result = read("mixing-tank-test.json");
const old = new Map(read("prices.json").prices.map(r => [r.id, r]));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);

test("every record has a source, a size, a year and a price for one unit, and no id stands twice", () => {
  const seen = new Set(old.keys());
  for (const r of rec.prices) {
    assert.ok(rec.sources[r.source] && r.where && r.size_SI.value > 0 && r.year > 1995, r.id);
    assert.ok(!seen.has(r.id), r.id); seen.add(r.id);
    near(r.price_each, r.price / r.units_in_price, 1e-4, r.id);
    if (r.evidence === "signed public contract" && r.source === "prozorro") assert.match(r.tender.link, /^https:\/\/prozorro\.gov\.ua\/tender\/UA-/);
  }
});

test("no price is calculated from another country's prices", () => {
  for (const [name, t] of Object.entries(result.judged)) for (const r of t.rows) {
    const abroad = rec.prices.find(x => x.id === r.id)?.tender || r.id.startsWith("ua");
    assert.equal(Boolean(abroad), name.startsWith("Ukraine"), `${name}: ${r.id}`);
  }
});

test("verdicts follow the rule: 8 of 10 inside, five prices, two sources", () => {
  for (const [name, t] of Object.entries(result.judged)) {
    const rows = t.rows.filter(r => r.error !== null), inside = rows.filter(r => r.error >= -0.375 && r.error <= 1.5).length;
    const want = rows.length < 5 ? "too few to judge" : inside < 0.8 * rows.length ? "does not pass" : new Set(rows.map(r => r.group)).size > 1 ? "passes" : "passes, one source: no full pass";
    assert.equal(t.verdict, want, name);
  }
});

test("a tank with its mixer: the real price is the sum of the two printed ones, moved to 2025", () => {
  const ix = read("indexes.json").series, r = result.judged["US: tank with its mixer, two real prices"].rows.find(x => x.id === "humbird11-f-400");
  const to = (id, s) => old.get(id).price_each * ix[s].annual_mean[2025] / ix[s].annual_mean[2009];
  near(r.real, to("humbird11-f-400", "WPU1072") + to("humbird11-a-400", "WPU114"), 1e-9, "300 m3");
});

test("the motor is larger than the power of the liquid, and Wooley's printed pair is known", () => {
  const m = rec.power.motor, motor = p => (p + Math.max(m.gland_share * p, m.gland_least_kW)) / (1 - m.drive_loss_share_of_input);
  near(motor(400), 550, 1e-9, "IS 9522");
  assert.ok(motor(400) > 447);
  for (const d of rec.power.duties) assert.ok(d.low <= d.typical && d.typical <= d.high, d.duty);
});
