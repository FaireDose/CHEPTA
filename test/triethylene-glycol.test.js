// Triethylene glycol (registry batch 13, 2026-12-02; docs/decisions/2026-12-02-04-teg-eo-water.md): added from ChemSep
// v8.3, taken as it is; its pairs with water and diethylene glycol are not fitted (held, and the 1 K end-point rule),
// so they are estimated from Modified UNIFAC 2.0. The records themselves are checked against the sampled ChemSep points
// by test/properties.test.js, like every component. Method: NRTL, the activity model for these polar liquids below
// 10 bar (docs/METHOD_SELECTION.md, rule 3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { system, pure } from "../src/index.js";

const load = p => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const teg = load("../src/data/components.json").components["triethylene-glycol"];
const pairs = load("../src/data/binaries.json").pairs;

test("triethylene glycol: ChemSep constants, records ending at 0.95 Tc, DDBST's Mod. UNIFAC 2.0 groups", () => {
  assert.deepEqual([teg.MW, teg.Tc_K, teg.Pc_Pa, teg.omega], [150.173, 769.5, 3.32e6, 0.755952]);
  // Tb is where the vapour-pressure record reaches 101.325 kPa (558.96 K); ChemSep itself lists 561.5 K, and the
  // record's source says so
  assert.match(teg.constants_source, /ChemSep lists 561\.5 K/);
  assert.equal(teg.vapourPressure.tier, "databank");
  assert.equal(teg.vapourPressure.Tmax_K, 731.02);
  assert.deepEqual(teg.modUnifac.groups, { 2: 4, 14: 2, 25: 2 });
  assert.match(teg.modUnifac.source, /the same as DDBST's published assignment/);
  assert.deepEqual([teg.uniquac.r, teg.uniquac.q], [6.5342, 6.12]);
  assert.ok(Math.abs(pure("triethylene-glycol").normalBoilingPoint().T_K - teg.Tb_K) < 1e-3, "Tb");
});

test("water + TEG: NRTL and Wilson fitted to the 2015 and 2018 sets (the maintainer, 2026-12-03), no liquid split", () => {
  const recs = pairs.filter(p => [p.i, p.j].includes("water") && [p.i, p.j].includes("triethylene-glycol"));
  assert.deepEqual(recs.map(r => r.model).sort(), ["NRTL", "WILSON"]);
  for (const r of recs) {
    assert.equal(r.tier, "fitted");
    // outside the main limits (0.5 K), inside the wider ones (2.5 K): written with the warning (DATA_RULES section 5)
    assert.match(r.quality_warning, /within the wider ones/);
    assert.match(r.source, /Mostafazadeh et al\., J\. Chem\. Eng\. Data 54 \(2009\) 876-881 left out/);
  }
  // the measured data: every isobar of the two fitted sets within the wider gate on average (2.5 K would be the gate
  // for the whole fit; the steep TEG-rich end of the 2015 set at 79.99 and 95.99 kPa is the worst, about 3-4 K), and
  // the 2009 set, left out, far off
  const dir = new URL("../validation/data/", import.meta.url);
  const s = system({ components: ["water", "triethylene-glycol"], model: "NRTL" });
  const aad = f => {
    const d = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
    const dev = d.rows.filter(r => r[0] > 0 && r[0] < 1).map(r => Math.abs(s.bubbleT([r[0], 1 - r[0]], d.P_kPa).T - r[1]));
    return dev.reduce((a, b) => a + b, 0) / dev.length;
  };
  for (const f of ["aniya2015_53.33kPa", "aniya2015_66.66kPa", "chouireb2018_50kPa", "chouireb2018_70kPa", "chouireb2018_100kPa"])
    assert.ok(aad(`water_triethylene-glycol_${f}.json`) < 1.5, f);
  for (const f of ["aniya2015_79.99kPa", "aniya2015_95.99kPa"]) assert.ok(aad(`water_triethylene-glycol_${f}.json`) < 4.0, f);
  assert.ok(aad("water_triethylene-glycol_mostafazadeh2009_85kPa.json") > 15, "the left-out set");
  // one liquid where Aniya et al. 2015 measured one (densities, 293.15-313.15 K, whole range), and up to the plant's
  // temperatures: the Modified UNIFAC 2.0 estimate split it at x_water 0.81-0.96
  for (const model of ["NRTL", "WILSON"]) {
    const m = system({ components: ["water", "triethylene-glycol"], model });
    for (const T of [293.15, 313.15, 373.15, 473.15])
      for (let x = 0.05; x < 1; x += 0.05) assert.ok(m.isLiquidStable([x, 1 - x], T), `${model} ${T} K x ${x}`);
  }
});

test("DEG + TEG and the other TEG pairs have no stored set: NRTL estimates them (predicted)", () => {
  for (const other of ["diethylene-glycol", "ethylene-glycol", "ethylene-oxide"]) {
    assert.equal(pairs.filter(p => [p.i, p.j].includes(other) && [p.i, p.j].includes("triethylene-glycol")).length, 0, other);
    const s = system({ components: [other, "triethylene-glycol"], model: "NRTL" });
    assert.equal(s.info.pairs[0].set, "estimated-mod-unifac-2", other);
    assert.equal(s.info.pairs[0].tier, "predicted", other);
  }
  // the estimate followed Yang et al. 2014 (doi 10.1021/je401020e, ThermoML sets 19 and 20) within 1.09 K (mean
  // absolute) when TEG was added (the decision file); here only a guard that the equimolar liquid boils between the
  // two components' boiling points of their records at 20 kPa (465.57 K and 500.71 K)
  const s = system({ components: ["diethylene-glycol", "triethylene-glycol"], model: "NRTL" });
  const T = s.bubbleT([0.5, 0.5], 20).T;
  assert.ok(T > 465.57 && T < 500.71, `between the two boiling points at 20 kPa: ${T}`);
});
