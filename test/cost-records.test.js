// The cost records of validation/data/cost/ (proposal 0032, step C1; docs/DATA_RULES.md, section 14): their structure,
// the rules that keep unlike prices apart, and the two sums of the phase factors. The engine does not use them yet.
// The full check, with the index and currency conversions, is validation/python/check_cost_records.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const load = f => JSON.parse(readFileSync(new URL(`../validation/data/cost/${f}`, import.meta.url)));
const { prices } = load("prices.json");
const { sources } = load("sources.json");
const { formulas } = load("formulas.json");
const factors = load("factors.json");
const indexes = load("indexes.json");
const trade = load("trade-prices.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a} against ${b}`);

test("every price has its fields, a unique id and a known source", () => {
  const ids = new Set();
  for (const r of prices) {
    for (const f of ["id", "family", "type", "material", "design", "currency", "units_basis", "basis", "includes", "evidence", "source", "where"]) {
      assert.ok(typeof r[f] === "string" && r[f].length, `${r.id}: ${f}`);
    }
    assert.ok(!ids.has(r.id), `${r.id}: twice`);
    ids.add(r.id);
    assert.equal(r.kind, "A", `${r.id}: only published real prices are in this file`);
    assert.ok(r.size.value > 0 && r.size.unit && r.price > 0 && Number.isInteger(r.year), `${r.id}: size, price or year`);
    near(r.price_each, r.price / r.units_in_price, 1e-4, r.id);
    assert.ok(sources[r.source], `${r.id}: source ${r.source}`);
    if (r.index !== null) assert.ok(indexes.series[r.index].annual_mean[r.year] > 0, `${r.id}: index ${r.index}, ${r.year}`);
  }
  assert.ok(prices.length >= 400, `${prices.length} prices`);
});

test("every price states its design pressure and temperature or says not stated; a discharge pressure is kept apart", () => {
  const stated = v => v === "not stated" || (v.value > 0 && v.unit);
  for (const r of prices) assert.ok(stated(r.design_pressure) && stated(r.design_temperature), r.id);
  for (const r of prices.filter(p => p.source === "epa-wbs-2023" && p.family === "pressure vessel")) assert.equal(r.design_pressure, "not stated", r.id);
  const vessel = prices.find(p => p.id === "nexant08-vessel-16in"), pump = prices.find(p => p.id === "epa-pump-500psi-5");
  assert.deepEqual([vessel.design_pressure.value, vessel.design_pressure.unit], [7770, "psi"]);
  assert.deepEqual([pump.design_pressure, pump.service_pressure.value, pump.service_pressure.what], ["not stated", 500, "discharge"]);
  for (const r of prices.filter(p => p.year_not_printed)) assert.equal(r.source, "nexant-2008", r.id);
});

test("installed prices are the EPA ones and are marked, so no installation factor is put on them", () => {
  for (const r of prices) assert.equal(r.basis, r.source === "epa-wbs-2023" ? "installed" : "purchased", r.id);
  assert.match(sources["epa-wbs-2023"].basis, /includes delivery, installation/);
});

test("the water cooler is one unit of 3,255 ft2; the larger printed areas are multiples of it", () => {
  const r = prices.find(p => p.id === "harris13-b-e-306");
  for (const x of r.repeats) near(x.price / r.price, x.area_ft2 / r.size.value, 0.01, `${x.area_ft2} ft2`);
});

test("formulas: kind B from quotes, the motors from a program are kind E, each with its limits", () => {
  for (const f of formulas) {
    assert.equal(f.kind, f.id.startsWith("motor-") ? "E" : "B", f.id);
    assert.ok(f.range[0] < f.range[1] && f.uncertainty_percent[0] < 0 && f.quoted_for && sources[f.source], f.id);
  }
  for (const id of ["ig-compressor", "barrel-compressor"]) assert.ok(formulas.find(f => f.id === id).pressure_limits_bar.outlet[1] <= 345, id);
  const barrel = formulas.find(f => f.id === "barrel-compressor");
  assert.deepEqual([barrel.a, barrel.printed_differently.a], [6220000, 6202000]);
});

test("the phase factors are the sums of the item shares", () => {
  const p = factors.by_phase, s = p.fractions_of_delivered_equipment;
  s.order.forEach((phase, i) => {
    const sum = group => Object.values(group).reduce((a, v) => a + v[i], 0);
    const extras = sum(s["fee and contingency"]), base = sum(s.direct) + sum(s.indirect);
    const outside = ["buildings", "yard improvement", "service facilities"].reduce((a, k) => a + s.direct[k][i], 0);
    assert.ok(Math.abs(base + extras - p.plant_factor["new site"][phase]) < 0.05, `${phase}, new site`);
    assert.ok(Math.abs((base - outside) * (1 + extras / base) - p.plant_factor["existing site"][phase]) < 0.05, `${phase}, existing site`);
  });
  for (const t of factors.by_type) assert.ok(sources[t.source] && factors.bases[t.basis] && t.factor >= 1, `${t.equipment}, ${t.material}`);
});

test("trade prices per kg are value over weight; indexes run without gaps to 2025", () => {
  for (const p of trade.products) for (const [y, v] of Object.entries(p.years)) near(v.EUR_per_kg, v.value_EUR / v.quantity_100kg / 100, 1e-3, `${p.code} ${y}`);
  for (const [id, s] of Object.entries(indexes.series)) {
    const years = Object.keys(s.annual_mean).map(Number);
    assert.equal(Math.max(...years) - Math.min(...years) + 1, years.length, id);
    assert.equal(Math.max(...years), 2025, id);
  }
});

test("complete process studies: known sources, sums, and the saved comparison follows from the program's own factors", () => {
  const studies = load("process-studies.json"), saved = load("process-studies-test.json");
  const plant = JSON.parse(readFileSync(new URL("../src/data/cost.json", import.meta.url))).plant, bySite = load("factors.json").by_phase.plant_factor;
  assert.deepEqual(Object.values(plant.by_phase), Object.values(bySite["existing site"]), "the check takes the factors for an existing site");
  assert.equal(new Set([...studies.comparison, ...studies.figures].map(x => x.study)).size, 11);
  for (const f of studies.figures) {
    assert.ok(sources[f.study] && f.topic && f.what && f.where && f.value != null, `${f.study}: ${f.what}`);
    assert.ok(Number.isInteger(f.pdf_page) || (f.pdf_page === null && f.study === "humbird-2021"), `${f.study}: ${f.what}: page`);
    if (f.parts) near(f.value, 100 * Object.values(f.parts).reduce((a, b) => a + b) / f.of, 0.01, `${f.study}: share`);
  }
  assert.deepEqual(saved.plants.map(p => p.id), studies.comparison.map(p => p.id));
  studies.comparison.forEach((p, i) => {
    const result = saved.plants[i], bought = p.purchased ?? p.printed_plant / p.printed_factor;
    assert.ok(sources[p.study] && p.where, p.id);
    for (const site of ["new site", "existing site"]) {
      const error = bought * bySite[site][{ solids: "solid", mixed: "solid-fluid", fluids: "fluid" }[p.phase]] / p.printed_plant - 1;
      assert.ok(Math.abs(error - result.way_2[site]) < 0.001, `${p.id}, ${site}`);
    }
    if (!p.purchased_by_type) return;
    const sum = key => p.purchased_by_type.reduce((a, r) => a + r[key], 0);
    near(sum("purchased"), bought, 5e-4, `${p.id}: machines`);
    near(sum("printed_installed"), p.printed_installed, 6e-4, `${p.id}: installed machines`);
    const installed = p.purchased_by_type.reduce((a, r) => a + r.purchased * plant.by_type[r.type][r.material === "stainless" ? "stainless" : "carbon steel"], 0);
    assert.ok(Math.abs(installed * plant.additional_direct * plant.indirect / p.printed_plant - 1 - result.way_1.error) < 0.001, `${p.id}: by type`);
  });
});
