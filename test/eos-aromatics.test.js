// Hydrogen and methane with benzene and toluene on Peng-Robinson and SRK (finding T3-2 of CHEPTA-Lab;
// docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md). Method: a cubic equation of state for light gases with
// nonpolar hydrocarbons at any pressure (docs/METHOD_SELECTION.md, rule 2).
// Data: the NIST TRC ThermoML Archive and IUPAC Solubility Data Series Vols. 5/6 and 27/28 (validation/data/eos/);
// fits: validation/fit_kij_aromatics.mjs (validation/data/eos/aromatics_fits.json); the independent Python check of
// sample points is in test/eos-literature.test.js (validation/python/eos_check_literature.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { system } from "../src/index.js";
import { allArticles, checks, errors, PAIRS } from "../validation/fit_kij_aromatics.mjs";

const load = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url)));
const fits = load("validation/data/eos/aromatics_fits.json");
const kij = load("src/data/kij.json");
const entry = (model, a, b) => kij.pairs.find(p => p.model === model && new Set([p.i, p.j]).has(a) && new Set([p.i, p.j]).has(b));
const result = (model, a, b) => fits.results.find(r => r.model === model && r.pair.join() === [a, b].join());

test("the IUPAC SDS transcriptions: source blocks, pressures converted from the printed column, mole fractions in range", () => {
  const files = readdirSync(new URL("../validation/data/eos/", import.meta.url)).filter(f => /^sds(56|2728)_/.test(f) || f.startsWith("iupac_eval_"));
  assert.equal(files.length, 7, files.join());
  for (const f of files) {
    const d = load(`validation/data/eos/${f}`);
    for (const k of ["citation", "open_copy", "access", "tables", "transcription"]) assert.ok(d.source[k], `${f}: source.${k}`);
    assert.match(d.source.open_copy, /^https:\/\/iupac\.github\.io\/SolubilityDataSeries\/volumes\/SDS-/);
    const c = Object.fromEntries(d.columns.map((k, n) => [k, n]));
    const factor = { bar: 100, MPa: 1000 }[d.printed_pressure_unit];
    for (const r of d.rows) {
      if (factor) assert.ok(Math.abs(r[c.P_kPa] - r[c.P_printed] * factor) < 1e-6, `${f}: ${r}`);
      for (const v of [r[c.x_1], r[c.y_1]]) if (v != null) assert.ok(v > 0 && v < 1, `${f}: ${r}`);
    }
  }
});

test("hydrogen + benzene, PR: k_ij = a + b / T within the gate on 303-533 K; the 101.325 kPa evaluation as an independent check", t => {
  const p = entry("PR", "hydrogen", "benzene");
  assert.equal(p.tier, "fitted");
  assert.deepEqual([p.kij, p.kij_b_K], [result("PR", "hydrogen", "benzene").temperature.a, result("PR", "hydrogen", "benzene").temperature.b_K]);
  const arts = allArticles("hydrogen", "benzene");
  const e = errors(["hydrogen", "benzene"], "PR", T => p.kij + p.kij_b_K / T, arts.filter(a => a.rows.some(r => r.x != null)));
  const zero = errors(["hydrogen", "benzene"], "PR", 0, arts.filter(a => a.rows.some(r => r.x != null)));
  const chk = errors(["hydrogen", "benzene"], "PR", T => p.kij + p.kij_b_K / T, checks("hydrogen", "benzene"), { all: true });
  t.diagnostic(JSON.stringify({ fitted: e.pooled, k_zero: zero.pooled, check_101kPa: chk.pooled }));
  // observed 2026-12-09: AAD 3.1 % in P (Connolly 3.2, Thompson and Edmister 1.8, Tsuji 5.0); k_ij = 0: 27.9 %
  assert.equal(e.pooled.no_bubble_pressure, 0);
  assert.ok(e.pooled.P_pct.aad <= 5, JSON.stringify(e.pooled));
  assert.ok(zero.pooled.P_pct.aad > 20, JSON.stringify(zero.pooled));
  // not fitted: the evaluated solubility at 101.325 kPa of hydrogen, 283-338 K (observed +8.4 %; k_ij = 0: +78 %)
  assert.ok(Math.abs(chk.pooled.x_pct.bias) < 10, JSON.stringify(chk.pooled));
  // the engine names the record's range outside it
  const s = system({ components: ["hydrogen", "benzene"], model: "PR" });
  assert.match(s.bubbleP([0.02, 0.98], 545).warnings.join(" "), /303.15-533.15 K; 545.00 K is outside/);
});

test("hydrogen + benzene, SRK: k_ij = a + b / T, written once hydrogen got helium's kind of |k_ij| limit (0.8; the maintainer, 2026-12-11)", () => {
  const p = entry("SRK", "hydrogen", "benzene"), r = result("SRK", "hydrogen", "benzene");
  assert.equal(p.tier, "fitted");
  assert.deepEqual([p.kij, p.kij_b_K, p.source.T_range_K], [1.3707, -331.44, [303.15, 533.15]]);
  // observed 2026-12-11: AAD 3.9 % in P (k_ij = 0: 23.5 %); k_ij 0.28 at 303 K, 0.75 at 533 K
  assert.ok(r.temperature.ok && r.temperature.errors.P_pct.aad <= 5 && r.k_zero.P_pct.aad > 20, JSON.stringify(r.temperature.errors));
  const s = system({ components: ["hydrogen", "benzene"], model: "SRK" });
  assert.equal(s.info.pairs[0].tier, "fitted");
  assert.deepEqual(s.bubbleP([0.02, 0.98], 450).warnings, []);
});

test("methane + benzene: the fitted k_ij is the default, ChemSep's (from 421-501 K) an alternative", () => {
  for (const [model, chemsep] of [["PR", 0.0807], ["SRK", 0.08]]) {
    const p = entry(model, "methane", "benzene");
    assert.equal(p.tier, "fitted");
    assert.equal(p.replaced.kij, chemsep);
    assert.deepEqual(p.source.T_range_K, [278.15, 501.2]);
    const r = result(model, "methane", "benzene");
    // observed: PR 4.0 %, SRK 3.7 % in P; ChemSep's 6.8 and 4.9 % (3.8-4.2 % on Lin et al., the data of its range)
    assert.ok(r.constant.ok && r.constant.errors.pooled.P_pct.aad < r.current.errors.P_pct.aad, model);
  }
});

test("hydrogen + toluene: the more cited set near 300 K (Aslam et al.) with the sets at 460-575 K, k_ij = a + b / T (the maintainer, 2026-12-11)", t => {
  const pr = entry("PR", "hydrogen", "toluene"), srk = entry("SRK", "hydrogen", "toluene");
  // PR: written outside the 5 % gate with a fit-quality known issue, as for the CO2 pairs; the ChemSep PR value stays under "replaced"
  assert.deepEqual([pr.kij, pr.kij_b_K, pr.tier, pr.replaced.kij], [0.9388, -156.05, "fitted", -0.51]);
  assert.match(pr.quality_warning, /AAD 5.4 % in P/);
  const ki = load("src/data/known-issues.json").issues.filter(k => k.kind === "fit-quality" && k.components.join() === "hydrogen,toluene");
  assert.deepEqual(ki.map(k => k.model), ["PR"]);
  // SRK: held; its k_ij reaches 0.89 at 575 K, above hydrogen's limit of 0.8, so ChemSep's 0.39 stays (the maintainer decides)
  assert.deepEqual([srk.kij, srk.tier], [0.39, "databank"]);
  const rs = result("SRK", "hydrogen", "toluene");
  assert.equal(rs.held_set, "a + b / T");
  assert.ok(rs.temperature.a + rs.temperature.b_K / rs.range.T_K[1] > 0.8);
  for (const model of ["PR", "SRK"]) {
    const r = result(model, "hydrogen", "toluene");
    t.diagnostic(`${model}: ${r.temperature.a} + ${r.temperature.b_K} K / T, AAD ${r.temperature.errors.P_pct.aad} %; left out ${JSON.stringify(r.left_out.map(x => [x.file, x.P_pct.bias]))}; `
      + `check ${JSON.stringify(r.independent.map(x => [x.file, x.P_pct.aad, x.P_pct.bias]))}`);
    assert.deepEqual(r.constant.errors.articles.map(a => a.file).sort(),
      ["aslam2016_hydrogen_toluene.json", "sds56_hydrogen_toluene_simnick1978.json", "thermoml_hydrogen_toluene_10-1016-j-fluid-2014-08-035.json"]);
    // the third set near 300 K, not fitted, follows the chosen one (observed: 6.0-6.1 % AAD, bias +2.6 to +3.3 %); Tsuji et al. lies
    // 14.6-14.7 % below the set's pressures
    assert.ok(r.independent[0].P_pct.aad < 8 && Math.abs(r.independent[0].P_pct.bias) < 5, JSON.stringify(r.independent));
    assert.ok(r.left_out[0].P_pct.bias > 10, JSON.stringify(r.left_out));
    // the temperature trend a constant cannot follow
    const own = Object.fromEntries(r.own_kij.map(o => [o.file, o.kij]));
    assert.ok(own["sds56_hydrogen_toluene_simnick1978.json"] > own["aslam2016_hydrogen_toluene.json"] + 0.15, JSON.stringify(own));
  }
});

test("hydrogen + methane: fitted to cryogenic data only (100-121 K), and the engine warns outside that range", () => {
  for (const [model, k, chemsep] of [["PR", 0.0247, -0.0044], ["SRK", -0.0346, -0.0459]]) {
    const p = entry(model, "hydrogen", "methane");
    assert.deepEqual([p.kij, p.tier, p.replaced.kij, p.source.T_range_K], [k, "fitted", chemsep, [100.1, 120.5]]);
    assert.match(p.source.note, /valid at cryogenic temperatures only/);
    // observed: PR 4.4 %, SRK 4.5 % in P (ChemSep's: 10.3 and 5.7 %)
    assert.ok(result(model, "hydrogen", "methane").constant.ok);
    const s = system({ components: ["hydrogen", "methane"], model });
    assert.deepEqual(s.bubbleP([0.01, 0.99], 110).warnings, []);
    assert.match(s.bubbleP([0.01, 0.99], 150).warnings.join(" "), /100.1-120.5 K; 150.00 K is outside/);
  }
});

test("outside the gate, so unchanged: methane + toluene (ChemSep)", () => {
  assert.deepEqual([entry("SRK", "methane", "toluene").tier, entry("PR", "methane", "toluene").tier], ["databank", "databank"]);
  for (const model of ["PR", "SRK"]) assert.equal(result(model, "methane", "toluene").chosen, "none");
  assert.deepEqual(PAIRS.map(p => p.join("+")), ["hydrogen+benzene", "hydrogen+toluene", "methane+benzene", "methane+toluene", "hydrogen+methane"]);
});
