// Germany beside the United States in the running cost (decision 2026-12-29-02): against validation/python/country_costs.py, which does not use the JavaScript.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cashFlow, falling, priceAtReturn, termsOf, writeOff } from "../src/cost/after-tax.js";
import { COUNTRY_NOTES, startingTax, withCountry } from "../src/cost/countries.js";
import { checkOperating } from "../src/cost/operating-settings.js";
import { run } from "../src/api/dispatcher.js";
import { operatingText } from "../src/cost/operating-report.js";
import * as L from "../src/ui/cost-running-logic.js";

const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8")), PY = read("validation/fixtures/countries.json");
const near = (a, b, rel, text) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b) + 1e-12, `${text}: ${a} against ${b}`);

test("countries: the starting values, and what the law makes of the tax rate", () => {
  assert.deepEqual([startingTax("US").tax, startingTax("US").losses, startingTax("US").depreciation, startingTax("US").depreciation_years, startingTax("US").startup_raw_materials], [0.21, 1, "US", 5, 0.5]);
  near(startingTax("DE").tax, 0.15 * 1.055 + 0.035 * 4.1, 1e-9, "15 % and 5.5 % of it, 3.5 % times 410 %");
  assert.deepEqual([startingTax("DE").losses, startingTax("DE").depreciation, startingTax("DE").depreciation_years], [0.6, "straight line", 10]);
  for (const k of Object.keys(startingTax("US"))) if (!["tax", "losses", "depreciation", "depreciation_years"].includes(k)) assert.deepEqual(startingTax("DE")[k], startingTax("US")[k], `${k} is kept`);
  near(PY.tax_2032, 0.249, 1e-9, "the rate from 2032");
});

test("countries: the case for a pencil: 150 of old losses, of which 120 in one year and 30 in the next", () => {
  const c = PY.by_hand, terms = { ...termsOf(withCountry({ depreciation_years: 3, building: [1], startup_months: 0 }, "DE"), { interest: 0.1, years: 3 }) };
  // the price is 1 $ for each kg: 500 a year, in the first year 350 less by an extra cost
  const { rows, npv } = cashFlow({ kg: 500, income: 0, raw: 0, variable: 0, fixed: 200, plant: 300, stock: 0, land: 0, extra: { 1: 350 } }, terms, 1), made = rows.filter(r => r.year > 0);
  made.forEach((r, k) => { near(r.profit, c.profit[k], 1e-12, "profit"); near(r.taxed, c.taxed[k], 1e-12, "taxed"); near(r.tax, c.tax[k], 1e-9, "tax"); near(r.flow, c.left[k], 1e-9, "left"); });
  near(npv, c.npv, 1e-9, "worth today");
});

test("countries: falling write-off as German law has it", () => {
  for (const [n, v] of Object.entries(PY.falling)) { v.forEach((x, k) => near(falling(+n)[k], x, 1e-9, `${n} years, year ${k + 1}`)); near(falling(+n).reduce((a, b) => a + b, 0), 1, 1e-12, "all of it"); }
  near(writeOff({ us: false, fall: true, years: 10 }, 30)[0], 0.3, 1e-12, "30 % in the first year");
});

test("countries: the published plant (Davis 2013) with the starting values of both", () => {
  const { plant: p, terms, gal, USD_gal } = PY.plant, price = (country, own = {}) => priceAtReturn({ kg: gal, income: p.income, raw: p.raw, variable: p.variable, fixed: p.fixed, plant: p.plant, stock: p.stock, land: 0 }, termsOf(withCountry(own, country), { interest: terms.interest, years: terms.years }));
  // the by-products are sold beside the product: the report's price is for all sales
  near(price("US"), USD_gal["United States"], 1e-8, "United States"); near(price("DE"), USD_gal.Germany, 1e-8, "Germany");
  near(price("DE", { depreciation: "falling" }), USD_gal["Germany, falling write-off"], 1e-8, "falling"); near(price("DE", { tax: PY.tax_2032 }), USD_gal["Germany, tax from 2032"], 1e-8, "from 2032"); near(price("US", { losses: 0.6 }), USD_gal["US with the German loss rule"], 1e-8, "losses");
});

const SET = { product: { stream: "S3", component: "ethanol" }, streams: { S1: { price: 0.7, per: "kg", currency: "USD", of: "ethanol" }, S6: { price: 5, per: "t", currency: "USD", role: "waste" } }, utilities: { steam: { price: 25, per: "t", currency: "USD" } }, labour: { people: 5, price: 50000, per: "year", currency: "USD" }, plant_cost: { price: 2e7, currency: "USD" }, method: "after tax" };
const cost = more => run({ capability: "cost_flowsheet", input: { project: read("examples/flowsheet-recycle.chepta.json"), operating: { ...SET, ...more } } });

test("countries: in the answer. The United States as before; Germany costs more, says why, and leaves what was typed", () => {
  const none = cost({}), us = cost({ country: "US" }), de = cost({ country: "DE" }), a = none.value.operating, g = de.value.operating;
  assert.equal(de.outcome, "ok"); assert.deepEqual(us.value.operating, a, "the United States are the default"); assert.equal(a.euro, undefined); assert.deepEqual(a.after_tax.notes, []);
  assert.equal(g.cost_per_kg.price, a.cost_per_kg.price, "the simple cost is the same"); assert.ok(g.after_tax.cost_per_kg.price > a.after_tax.cost_per_kg.price);
  near(g.euro.after_tax_per_kg, g.after_tax.cost_per_kg.price / g.euro.usd_per_eur, 1e-12, "euro");
  const text = operatingText(g); for (const x of [/30\.\d+ % income tax \(Germany\)/, /Hebesatz\) of 410 %/, /price level of the United States/, /not tax advice/, /In euros: /, /the same amount in each of 10 years/]) assert.match(text, x);
  assert.doesNotMatch(text, /state taxes/); assert.doesNotMatch(operatingText(a), /Germany/); for (const id of ["de-bgbl-2025-161", "de-solzg-4", "de-gewstg-11", "destatis-realsteuer-2025", "de-afa-chemie", "de-estg-7", "de-gewstg-10a"]) assert.ok(g.sources[id]?.link, id);
  const own = cost({ country: "DE", after_tax: { tax: 0.25, steam_plant: 0.1 } }).value.operating.after_tax; assert.equal(own.assumptions.find(x => x.key === "tax").value, 0.25); assert.match(own.note, /25 % income tax/);
  const simple = cost({ country: "DE", method: "simple" }).value.operating; assert.ok(simple.warnings.some(w => w.code === "COUNTRY_NOT_USED"));
  assert.equal(cost({ country: "FR" }).outcome, "invalid_input"); assert.throws(() => checkOperating({ after_tax: { depreciation_years: 12 } }), /US schedule/); assert.doesNotThrow(() => checkOperating({ country: "DE", after_tax: { depreciation_years: 12 } }));
});

test("countries: owner's costs and a first fill are written off by the German rules too, and stay when the country changes", () => {
  const more = { shares: { owner: 0.1 }, replaced: [{ name: "catalyst", amount: 1000, unit: "kg", price: 50, currency: "USD", life_years: 5, first_fill: true }] };
  const de = cost({ country: "DE", ...more }).value.operating, us = cost(more).value.operating, plant = 2e7 * 1.1 + 50000, written = de.after_tax.years.filter(y => y.year > 0).map(y => y.written);
  written.forEach((w, k) => near(w, k < 10 ? plant / 10 : 0, 1e-9, `written off in year ${k + 1}`));
  assert.equal(de.cost_per_kg.price, us.cost_per_kg.price); assert.ok(de.after_tax.cost_per_kg.price > us.after_tax.cost_per_kg.price);
  const c = L.setCountry({ operating: structuredClone(more) }, "DE"); assert.deepEqual(c.operating, { ...more, country: "DE" });
});

test("countries: on the screen, changing the country never changes what was typed", () => {
  const at = c => c?.operating ?? {}; let c = L.setCountry(null, "DE"); assert.deepEqual(at(c), { country: "DE" }); assert.equal(L.setCountry(c, "US"), null, "back to nothing");
  c = L.setAfterTax(c, "tax", 0.28); c = L.setCountry(c, "US"); assert.deepEqual(at(c), { after_tax: { tax: 0.28 } });
  // a write-off that was chosen stays as it was seen, in both directions
  let w = L.setCountry(L.setDepreciation(null, "7"), "DE"); assert.deepEqual(at(w).after_tax, { depreciation: "US", depreciation_years: 7 }); assert.equal(withCountry(at(w).after_tax, "DE").depreciation, "US"); checkOperating(at(w));
  w = L.setCountry(L.setAfterTax(L.setCountry(null, "DE"), "depreciation_years", 12), "US"); assert.deepEqual(at(w).after_tax, { depreciation: "straight line", depreciation_years: 12 }); checkOperating(at(w));
  w = L.setDepreciation(L.setCountry(null, "DE"), "falling"); assert.deepEqual(at(w).after_tax, { depreciation: "falling" }); assert.deepEqual(at(L.setDepreciation(w, "straight")), { country: "DE" }, "the country's own is not written");
  for (const x of COUNTRY_NOTES.DE) assert.ok(x.length < 330);
});
