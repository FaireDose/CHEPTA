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

test("hydrogen + benzene, SRK: the fit within the gate is held for the maintainer (k_ij reaches 0.75), so k_ij = 0 with a warning", () => {
  const r = result("SRK", "hydrogen", "benzene");
  assert.equal(r.held_set, "a + b / T");
  assert.ok(r.temperature.ok && r.temperature.errors.P_pct.aad <= 5);
  assert.ok(r.temperature.a + r.temperature.b_K / r.range.T_K[1] > 0.6);
  assert.equal(entry("SRK", "hydrogen", "benzene"), undefined);
  const s = system({ components: ["hydrogen", "benzene"], model: "SRK" });
  assert.match(s.bubbleP([0.02, 0.98], 450).warnings.join(" "), /No SRK k_ij for Hydrogen \+ Benzene/);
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

test("outside the gate, so unchanged: hydrogen + toluene (ChemSep's SRK 0.39, the PR fit of #13) and methane + toluene (ChemSep)", t => {
  assert.deepEqual([entry("SRK", "hydrogen", "toluene").kij, entry("SRK", "hydrogen", "toluene").tier], [0.39, "databank"]);
  assert.deepEqual([entry("PR", "hydrogen", "toluene").kij, entry("PR", "hydrogen", "toluene").tier], [0.3989, "fitted"]);
  assert.deepEqual([entry("SRK", "methane", "toluene").tier, entry("PR", "methane", "toluene").tier], ["databank", "databank"]);
  for (const model of ["PR", "SRK"]) {
    const r = result(model, "hydrogen", "toluene");
    t.diagnostic(`${model} hydrogen + toluene: constant ${r.constant.kij} AAD ${r.constant.errors.pooled.P_pct.aad} %; a + b / T `
      + `${r.temperature.a} + ${r.temperature.b_K} K / T AAD ${r.temperature.errors.P_pct.aad} %; now ${r.current.label} AAD ${r.current.errors.P_pct.aad} %`);
    assert.equal(r.chosen, "none");
    // the temperature trend the constant cannot follow: each article's own k_ij rises from about 0.3-0.44 near 300 K
    // to 0.6-1.0 at 460-575 K (Simnick et al. 1978, Saajanlehto et al. 2014)
    const own = Object.fromEntries(r.own_kij.map(o => [o.file, o.kij]));
    assert.ok(own["sds56_hydrogen_toluene_simnick1978.json"] > own["aslam2016_hydrogen_toluene.json"] + 0.15, JSON.stringify(own));
    // and the two sets at 303 K that disagree: Tsuji et al. need a lower k_ij than Aslam et al. and Yin and Tan
    assert.ok(own["tsuji2005_hydrogen_toluene.json"] < own["aslam2016_hydrogen_toluene.json"] - 0.09, JSON.stringify(own));
    // the set CHEPTA has under-predicts the bubble pressure at 460-575 K (it dissolves too much hydrogen there)
    const hot = r.current.articles.find(a => a.file === "sds56_hydrogen_toluene_simnick1978.json");
    assert.ok(hot.P_pct.bias < -10, JSON.stringify(hot));
  }
  assert.deepEqual(PAIRS.map(p => p.join("+")), ["hydrogen+benzene", "hydrogen+toluene", "methane+benzene", "methane+toluene"]);
});
