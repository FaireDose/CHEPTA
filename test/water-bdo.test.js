// Water + 1,4-butanediol (docs/decisions/2026-12-03-02-butyl-acetate-pairs.md): NRTL and UNIQUAC fitted to the four
// isobars of Seo, Yim, Kang, Lim, Korean J. Chem. Eng. 41 (2024) 1457, Table 3 (validation/data/water_bdo_seo2024_*.json),
// with constant parameters, written as the default by the maintainer's exception (2026-12-04): they miss the data by
// about 3.9 K on average, outside the wider limit of DATA_RULES section 5 (2.5 K), with a quality warning and a
// "fit-quality" known issue. The ChemSep sets stay as alternatives. The same deviations came out of the Python reference
// (validation/python/reference_model.py, through fit_parameters.py) when the sets were fitted: 3.92 K (NRTL) and 3.84 K
// (UNIQUAC) over all 40 points. Method: NRTL and UNIQUAC, the activity models for these polar liquids below 10 bar
// (docs/METHOD_SELECTION.md, rule 3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { system } from "../src/index.js";

const load = p => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const pairs = load("../src/data/binaries.json").pairs;
const known = load("../src/data/known-issues.json").issues;
const ISOBARS = ["101", "80", "60", "40"];
const isobar = P => load(`../validation/data/water_bdo_seo2024_${P}kPa.json`);

// mean and largest absolute deviation of the bubble temperature over a set's mixture rows (columns T_K, x_1, y_1;
// component 1 is water); the pure-component rows test the vapour-pressure records, not the pair
function deviations(s, d) {
  const dev = d.rows.filter(r => r[1] > 0 && r[1] < 1).map(r => Math.abs(s.bubbleT([r[1], 1 - r[1]], d.P_kPa).T - r[0]));
  return { aad: dev.reduce((a, b) => a + b, 0) / dev.length, max: Math.max(...dev), n: dev.length };
}

test("water + 1,4-butanediol: the fitted NRTL and UNIQUAC sets are the default, with the quality warning", () => {
  for (const model of ["NRTL", "UNIQUAC"]) {
    const recs = pairs.filter(p => p.model === model && [p.i, p.j].includes("water") && [p.i, p.j].includes("bdo"));
    const def = recs.filter(r => r.default !== false);
    assert.equal(def.length, 1, model);
    assert.equal(def[0].tier, "fitted", model);
    assert.match(def[0].source, /Seo, Yim, Kang, Lim, Korean J\. Chem\. Eng\. 41 \(2024\) 1457/);
    assert.match(def[0].quality_warning, /maintainer's exception/);
    assert.match(def[0].quality_warning, /2026-12-04/);
    // the ChemSep set stays, as an alternative the user can choose
    assert.ok(recs.some(r => r.set === "chemsep" && r.default === false), `${model}: ChemSep set kept`);
    assert.ok(known.some(k => k.kind === "fit-quality" && k.model === model && k.components.includes("bdo")
      && k.components.includes("water") && /maintainer's exception/.test(k.message)), `${model}: fit-quality issue`);
  }
});

test("water + 1,4-butanediol: the defaults against the four isobars of Seo et al. 2024, and the ChemSep sets", () => {
  for (const model of ["NRTL", "UNIQUAC"]) {
    const s = system({ components: ["water", "bdo"], model });
    let sum = 0, n = 0;
    for (const P of ISOBARS) {
      const d = deviations(s, isobar(P));
      // per isobar 3.4-4.5 K on average, 9.3 K at most (the steep 1,4-butanediol-rich end, x(water) 0.03-0.22)
      assert.ok(d.aad < 4.6 && d.max < 9.5, `${model} ${P} kPa: AAD ${d.aad.toFixed(2)} K, max ${d.max.toFixed(2)} K`);
      sum += d.aad * d.n; n += d.n;
    }
    assert.equal(n, 40);
    // the stated fit quality (3.92 K NRTL, 3.84 K UNIQUAC), outside the wider limit of 2.5 K: the exception
    assert.ok(sum / n < 4.0 && sum / n > 2.5, `${model}: overall AAD ${(sum / n).toFixed(2)} K`);
    // the ChemSep set, the default before, misses the same data by about 30-44 K
    const cs = system({ components: ["water", "bdo"], model, sets: { "water+bdo": "chemsep" } });
    assert.equal(cs.info.pairs[0].set, "chemsep");
    assert.ok(deviations(cs, isobar("101")).aad > 25, `${model} ChemSep at 101 kPa`);
  }
});

test("water + 1,4-butanediol: one liquid from 273 to 523 K with the defaults (measured one liquid; no false split)", () => {
  // the pair was measured as one liquid at 278-353 K (validation/data/two_liquids/classes.json) and these data show one
  // liquid at 350-501 K; the ChemSep NRTL set predicted two at 273-323 K
  for (const model of ["NRTL", "UNIQUAC"]) {
    const s = system({ components: ["water", "bdo"], model });
    for (const T of [273.15, 298.15, 323.15, 373.15, 423.15, 473.15, 523.15])
      for (let x = 0.02; x < 1; x += 0.02) assert.ok(s.isLiquidStable([x, 1 - x], T), `${model} ${T} K x ${x.toFixed(2)}`);
  }
  const cs = system({ components: ["water", "bdo"], model: "NRTL", sets: { "water+bdo": "chemsep" } });
  assert.ok(!cs.isLiquidStable([0.1, 0.9], 298.15), "the ChemSep NRTL set still splits there, as recorded");
});

test("water + 1,4-butanediol: Wilson fitted to the same data (the maintainer, 2026-12-04), closer than ChemSep's Wilson", () => {
  // constant parameters: 3.61 K over the 40 points against 20.9 K for ChemSep's Wilson set (kept as an alternative);
  // the temperature-dependent Wilson set (2.46 K) was not used, its excess enthalpy being about 21.5 kJ/mol off the
  // measured values at 298-343 K (docs/decisions/2026-12-04-01-water-bdo-wilson.md)
  const rec = pairs.filter(p => p.model === "WILSON" && [p.i, p.j].includes("water") && [p.i, p.j].includes("bdo"));
  const def = rec.filter(r => r.default !== false);
  assert.equal(def.length, 1);
  assert.equal(def[0].tier, "fitted");
  assert.match(def[0].quality_warning, /if we get better answers/);
  assert.ok(rec.some(r => r.set === "chemsep" && r.default === false), "ChemSep Wilson kept");
  const s = system({ components: ["water", "bdo"], model: "WILSON" });
  const cs = system({ components: ["water", "bdo"], model: "WILSON", sets: { "water+bdo": "chemsep" } });
  let sum = 0, sumCs = 0, n = 0;
  for (const P of ISOBARS) {
    const d = deviations(s, isobar(P)), c = deviations(cs, isobar(P));
    assert.ok(d.aad < 4.7 && d.max < 9.5, `WILSON ${P} kPa: AAD ${d.aad.toFixed(2)} K, max ${d.max.toFixed(2)} K`);
    assert.ok(d.aad < c.aad, `WILSON ${P} kPa closer than ChemSep's`);
    sum += d.aad * d.n; sumCs += c.aad * c.n; n += d.n;
  }
  assert.ok(sum / n < 3.7 && sumCs / n > 15, `WILSON ${(sum / n).toFixed(2)} K, ChemSep ${(sumCs / n).toFixed(2)} K`);
});
