// The prices of signed public contracts and, for Poland, of chosen offers, validation/data/cost/tender-prices.json (docs/DATA_RULES.md, section 14;
// docs/decisions/2026-12-24-03-tender-prices.md, 2026-12-25-05-czech-contract-prices.md, 2026-12-25-06-polish-tender-prices.md). The engine does not use them. The conversions, moves and comparisons are
// recomputed by validation/python/tender_prices.py; the shared checks of all cost records by check_cost_records.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url), "utf8");
const text = read("tender-prices.json");
const { prices } = JSON.parse(text);
const { sources } = JSON.parse(read("sources.json"));
const others = JSON.parse(read("prices.json")).prices;
const CHOSEN = "chosen offer in a public tender, not a signed contract";
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);

test("every contract price has its fields, one id, a link to its tender and a known source", () => {
  const ids = new Set(others.map(r => r.id));
  for (const r of prices) {
    for (const f of ["id", "family", "type", "material", "design", "currency", "units_basis", "includes", "where", "price_date"]) {
      assert.ok(typeof r[f] === "string" && r[f].length, `${r.id}: ${f}`);
    }
    assert.ok(!ids.has(r.id), `${r.id}: twice`);
    ids.add(r.id);
    assert.deepEqual([r.kind, r.basis, r.evidence], ["A", "purchased", r.tender.country === "PL" ? CHOSEN : "signed public contract"], r.id);
    assert.ok(r.size.value > 0 && r.size_SI.value > 0, `${r.id}: size`);
    assert.ok(sources[r.source], `${r.id}: source`);
    assert.ok(r.tender.link.startsWith("https://") && r.tender.link.includes(r.tender.number), `${r.id}: link`);
    assert.equal(r.price_date.slice(0, 4), String(r.year), `${r.id}: year`);
  }
  assert.ok(others.every(r => !r.tender), "prices.json holds no contract price");
});

test("dollar prices follow from the price, the number of units and the rate; the price is not above the bids", () => {
  for (const r of prices) {
    const t = r.tender;
    near(r.price_each, r.price / r.units_in_price, 1e-4, r.id);
    near(t.price_each_USD, r.price / r.units_in_price / t.rate_to_USD, 1e-5, r.id);
    assert.deepEqual(t.bids_net, [...t.bids_net].sort((a, b) => a - b), `${r.id}: order of the bids`);
    if (t.portal === "Prozorro") assert.equal(t.bids_net.length, t.bidders, `${r.id}: number of bids`);
    if (t.bids_net.length && t.bids_cover === "the priced item") assert.ok(r.price <= t.bids_net.at(-1) * 1.001, `${r.id}: price above every bid`);
  }
});

test("the worked example: an air cooler of 2,930 m2 at 16 MPa, bought in 2026", () => {
  const r = prices.find(p => p.tender.number === "UA-2026-06-12-001292-a");
  assert.deepEqual([r.size.value, r.design_pressure.value, r.design_pressure.unit], [2930, 16, "MPa"]);
  near(r.price, 28250000 / 1.2, 1e-8, "without 20 % VAT");
  near(r.tender.price_each_USD, 526732, 1e-5, "dollars");
});

test("Czech prices: crowns without VAT, a buyer number, and what is inside the price", () => {
  const cz = prices.filter(r => r.source === "cz-registr-smluv");
  assert.equal(cz.length, 88);
  for (const r of cz) {
    assert.deepEqual([r.currency, r.tender.country], ["CZK", "CZ"], r.id);
    assert.match(r.tender.buyer_code, /^\d{8}$/, r.id);
    assert.ok(r.index === null ? r.material.startsWith("plastic") : /^CZ-C2[58]$/.test(r.index), `${r.id}: index`);
    assert.ok(r.tender.rate_to_USD > 19 && r.tender.rate_to_USD < 26, `${r.id}: rate`);
  }
  // shell-and-tube, JAD X 12.114: 172,800 CZK without transport, 18.4 m2 in the maker's table
  const hx = cz.find(r => r.tender.number === "27567639");
  assert.deepEqual([hx.price, hx.size.value, hx.units_in_price], [172800, 18.4, 1]);
});

test("Polish prices: a chosen offer, never called a contract; net of VAT by the written rule; no private person", () => {
  const pl = prices.filter(r => r.source === "pl-baza-konkurencyjnosci");
  assert.equal(pl.length, prices.filter(r => r.tender.country === "PL").length);
  assert.ok(pl.length > 0);
  for (const r of pl) {
    const t = r.tender;
    assert.equal(r.currency, "PLN", r.id);
    assert.match(t.status, /^chosen offer; no signed contract/, r.id);
    assert.match(t.buyer_code, /^(\d{10}|sole trader \d+)$/, r.id);
    assert.ok(r.index === null ? r.material.startsWith("plastic") : /^PL-C2[58]$/.test(r.index), `${r.id}: index`);
    assert.ok(t.rate_to_USD > 3.3 && t.rate_to_USD < 5.1, `${r.id}: rate`);
    assert.match(t.net_case, /^[ABCD]$/, r.id);
    // both numbers are kept: the printed one, and the one without 23 % VAT where VAT was in it
    near(r.price, t.vat_percent ? t.price_printed / 1.23 : t.price_printed, 1e-5, `${r.id}: net price`);
    const zeros = x => [1000, 100, 10, 1].find(k => Math.abs(Math.round(x / k) * k - x) < 0.0061) ?? 0;
    const [net, printed] = [t.price_printed / 1.23, t.price_printed].map(zeros);
    if (t.net_case === "B") assert.ok(net > printed && t.vat_percent === 23, `${r.id}: case B`);
    if (t.net_case === "C") assert.ok(net === printed && t.vat_percent === 23, `${r.id}: case C`);
    if (t.net_case === "D") assert.ok(printed > net && t.vat_percent === null, `${r.id}: case D`);
  }
});

test("no person, contact or supplier is recorded, and no nuclear-class equipment", () => {
  assert.doesNotMatch(text, /@|\+380|тел\.|supplier_name|contactPoint/i);
  assert.ok(!prices.some(r => r.tender.number === "UA-2024-11-06-006702-a"));
});
