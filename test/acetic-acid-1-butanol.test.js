// Acetic acid + 1-butanol (BA-CR2; docs/decisions/2026-12-09-10-acid-butanol-grob.md): NRTL, UNIQUAC and Wilson fitted
// to the four isobars of Grob, doctoral thesis, Universitaet Stuttgart (2004), Table D.11 (open thesis, CC BY 4.0;
// validation/data/acetic-acid_1-butanol_grob2004_{30,50,70,90}kPa.json), measured from binary mixtures in a circulating
// still where the esterification left water and n-butyl acetate in every point. The fit renormalizes the mole fractions
// to the pair at the measured T and P (fit_parameters.py, "products": "renormalize"). The independent check is the
// excess enthalpy at 313.15 K of Golikova et al., Int. J. Mol. Sci. 24 (2023) 5137, Table 2 (CC BY 4.0;
// validation/data/acetic-acid_1-butanol_HE_golikova2023.json), which was not fitted.
//
// Method: NRTL, UNIQUAC or Wilson with the chemical theory of the acetic acid dimer in the vapour, the activity models
// for these polar liquids below 10 bar (docs/METHOD_SELECTION.md, rule 3, and its row "A dimerizing acid"). The same
// deviations came out of the Python reference (validation/python/reference_model.py) when the sets were fitted
// (fit_parameters.py: NRTL 0.23 K and 0.0038 in y, UNIQUAC 0.26 K and 0.0038, Wilson 0.25 K and 0.0039), and the
// azeotropes and enthalpies below out of validation/python/acid_butanol_grob.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { system, pure } from "../src/index.js";

const load = p => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const pairs = load("../src/data/binaries.json").pairs;
const sources = load("../src/data/sources.json").sources;
const ISOBARS = [30, 50, 70, 90];
const isobar = P => load(`../validation/data/acetic-acid_1-butanol_grob2004_${P}kPa.json`);
const HE = load("../validation/data/acetic-acid_1-butanol_HE_golikova2023.json");
const MODELS = ["NRTL", "UNIQUAC", "WILSON"];
const IDS = ["acetic-acid", "1-butanol"];
const mean = v => v.reduce((a, b) => a + b, 0) / v.length;
const col = d => Object.fromEntries(d.columns.map((c, i) => [c, i]));

// every row of the four isobars, with the acid's mole fractions on the acid + butanol basis (the fit's treatment) and
// the full four-component liquid as printed (acetic acid by closure)
function rows() {
  const out = [];
  for (const P of ISOBARS) {
    const d = isobar(P), c = col(d);
    for (const r of d.rows) {
      out.push({
        P: d.P_kPa, T: r[c.T_K], page: r[c.page],
        x1: r[c.x_1] / (r[c.x_1] + r[c.x_2]), y1: r[c.y_1] / (r[c.y_1] + r[c.y_2]),
        x4: [r[c.x_1], r[c.x_2], r[c.x_water], r[c["x_n-butyl-acetate"]]],
        y4: [r[c.y_1], r[c.y_2], r[c.y_water], r[c["y_n-butyl-acetate"]]],
      });
    }
  }
  return out;
}

test("Grob 2004, Table D.11: four isobars, 32 rows, the products as printed and acetic acid by closure", () => {
  const n = { 30: 7, 50: 9, 70: 7, 90: 9 }, pages = { 30: [131, 132], 50: [132], 70: [133], 90: [134] };
  for (const P of ISOBARS) {
    const d = isobar(P), c = col(d);
    assert.equal(d.kind, "isobaric-txy");
    assert.deepEqual(d.components, IDS);
    assert.deepEqual(d.reaction_products, ["water", "n-butyl-acetate"]);
    assert.equal(d.P_kPa, P);
    assert.equal(d.rows.length, n[P], `${P} kPa`);
    assert.deepEqual([...new Set(d.rows.map(r => r[c.page]))], pages[P]);
    assert.equal(d.source.doi, "10.31224/6546");
    assert.match(d.source.tables, /Table D\.11/);
    for (const r of d.rows) {
      // the computed columns follow from the printed ones
      assert.ok(Math.abs(r[c.T_K] - r[c.T_C] - 273.15) < 1e-9);
      assert.ok(Math.abs(r[c.x_1] - (1 - r[c.x_water] - r[c["x_n-butyl-acetate"]] - r[c.x_2])) < 5e-5);
      assert.ok(Math.abs(r[c.y_1] - (1 - r[c.y_water] - r[c["y_n-butyl-acetate"]] - r[c.y_2])) < 5e-5);
      // the thesis (section 5.3, p. 55): products mostly below 0.01, water up to about 0.02 in the vapour
      assert.ok(Math.max(r[c.x_water], r[c["x_n-butyl-acetate"]]) < 0.01);
      assert.ok(Math.max(r[c.y_water], r[c["y_n-butyl-acetate"]]) < 0.02);
    }
  }
  assert.equal(sources["grob2004-acetic-acid-1-butanol"].kind, "open thesis");
  assert.equal(sources["golikova2023-acetic-acid-1-butanol"].kind, "open-access article");
});

test("acetic acid + 1-butanol: the sets fitted to Grob 2004 are the default of NRTL, UNIQUAC and Wilson", () => {
  for (const model of MODELS) {
    const recs = pairs.filter(p => p.model === model && p.i === "acetic-acid" && p.j === "1-butanol");
    assert.equal(recs.length, 1, model);
    const r = recs[0];
    assert.equal(r.set, "fitted-grob2004");
    assert.equal(r.tier, "fitted");
    assert.notEqual(r.default, false);
    assert.equal(r.T_range_K, undefined, `${model}: constant parameters`);
    assert.match(r.source, /Grob, doctoral thesis, Universitaet Stuttgart \(2004\), Table D\.11/);
    assert.match(r.source, /renormalized to acetic acid \+ 1-butanol/);
    assert.match(r.source, /Vapour: chemical theory for the acetic acid dimer/);
    assert.deepEqual(r.source_ids, ["grob2004-acetic-acid-1-butanol", "golikova2023-acetic-acid-1-butanol"]);
    const s = system({ components: IDS, model });
    assert.equal(s.info.pairs[0].set, "fitted-grob2004");
  }
});

test("acetic acid + 1-butanol: the engine follows Grob's points within the limits of DATA_RULES section 5", () => {
  // limits: 0.5 K and 0.012 in y (the main limits of a fit); the deviations are those of the Python reference within 0.01 K
  const ref = { NRTL: [0.23, 0.0038], UNIQUAC: [0.26, 0.0038], WILSON: [0.25, 0.0039] };
  for (const model of MODELS) {
    const s = system({ components: IDS, model });
    const dT = [], dy = [];
    for (const r of rows()) {
      const b = s.bubbleT([r.x1, 1 - r.x1], r.P);
      dT.push(Math.abs(b.T - r.T)); dy.push(Math.abs(b.y[0] - r.y1));
    }
    assert.equal(dT.length, 32);
    assert.ok(mean(dT) <= 0.5 && mean(dy) <= 0.012, `${model}: AAD ${mean(dT).toFixed(3)} K, ${mean(dy).toFixed(4)}`);
    assert.ok(Math.abs(mean(dT) - ref[model][0]) < 0.01, `${model}: ${mean(dT)} against ${ref[model][0]} (Python)`);
    assert.ok(Math.abs(mean(dy) - ref[model][1]) < 0.0002, `${model}: ${mean(dy)} against ${ref[model][1]} (Python)`);
    assert.ok(Math.max(...dT) < 0.55, `${model}: max ${Math.max(...dT)} K`);
  }
});

test("acetic acid + 1-butanol: the measured four-component liquids with CHEPTA's other default pairs (a reported comparison)", () => {
  // Grob's points as printed (water and n-butyl acetate in the liquid), the bubble temperature with the default sets of
  // the five other pairs of the quaternary (fitted: water + acetic acid, acetic acid + n-butyl acetate, 1-butanol +
  // n-butyl acetate; ChemSep: water + 1-butanol, water + n-butyl acetate). acid_butanol_grob.py: AAD 0.44 K, 0.0039 in
  // the acid's vapour fraction on the acid + butanol basis. Not a fitted quantity: the bound is that value with a margin
  const s = system({ components: ["acetic-acid", "1-butanol", "water", "n-butyl-acetate"], model: "NRTL" });
  const dT = [], dy = [];
  for (const r of rows()) {
    const b = s.bubbleT(r.x4, r.P);
    dT.push(Math.abs(b.T - r.T)); dy.push(Math.abs(b.y[0] / (b.y[0] + b.y[1]) - r.y4[0] / (r.y4[0] + r.y4[1])));
  }
  assert.ok(Math.abs(mean(dT) - 0.44) < 0.02, `AAD ${mean(dT).toFixed(3)} K`);
  assert.ok(mean(dy) < 0.005, `AAD ${mean(dy).toFixed(4)} in y`);
});

test("acetic acid + 1-butanol: excess enthalpy at 313.15 K against Golikova et al. 2023 (not fitted; the sign is wrong)", () => {
  // The independent check of the fitting skill (check 3). Measured: positive over the whole range, at most 475.2 J/mol
  // (x 0.6092), stated relative uncertainty 3 %. The sets fitted to Grob's isobars give a NEGATIVE excess enthalpy:
  // their temperature dependence of G^E is not what the calorimeter measured (decision 2026-12-09-10). The bounds are the
  // deviations found when the sets were written (acid_butanol_grob.py --stored: AAD 635, 575 and 364 J/mol), with a
  // margin; they record the disagreement, they do not accept it as small.
  const bound = { NRTL: 650, UNIQUAC: 590, WILSON: 380 };
  assert.equal(HE.rows.length, 12);
  assert.ok(HE.rows.every(([, h]) => h > 0));
  for (const model of MODELS) {
    const s = system({ components: IDS, model });
    const calc = HE.rows.map(([x]) => s.excessEnthalpy([x, 1 - x], HE.T_K));
    const aad = mean(HE.rows.map(([, h], k) => Math.abs(calc[k] - h)));
    assert.ok(aad < bound[model], `${model}: AAD ${aad.toFixed(0)} J/mol`);
    // at the measured maximum (x 0.6092, 475.2 J/mol) every set gives a negative value (NRTL -501, UNIQUAC -416,
    // Wilson -84 J/mol); NRTL and UNIQUAC are negative over the whole range, Wilson small and of either sign
    const k = HE.rows.findIndex(([x]) => x === 0.6092);
    assert.ok(calc[k] < 0, `${model}: ${calc.map(h => h.toFixed(0))}`);
  }
});

test("acetic acid + 1-butanol: the dimer adds nothing to the liquid's excess enthalpy as the engine computes it", () => {
  // The chemical theory is a vapour model: the dimers enter each pure liquid's enthalpy (h_R,sat of the saturated
  // vapour, src/thermo/enthalpy.js), and the same term cancels between the mixture and the pure liquids
  const s = system({ components: IDS, model: "NRTL" }), T = 313.15, P = 101.325;
  for (const [x] of HE.rows) {
    const mix = s.enthalpy("liquid", T, P, [x, 1 - x]);
    const ideal = x * s.enthalpy("liquid", T, P, [1, 0]) + (1 - x) * s.enthalpy("liquid", T, P, [0, 1]);
    assert.ok(Math.abs(mix - ideal - s.excessEnthalpy([x, 1 - x], T)) < 1e-6, `x ${x}`);
  }
});

test("acetic acid + 1-butanol: the maximum-boiling azeotrope lies below n-butyl acetate's boiling point (extrapolated)", () => {
  // The data stop at 90 kPa; at 101.325 kPa and the plant's 111-324 kPa the set is extrapolated. The values are those of
  // acid_butanol_grob.py (Python reference, NRTL); the Modified UNIFAC 2.0 estimate used before gave 125.99 degC at x 0.52,
  // above the ester (decision 2026-12-03-02)
  const s = system({ components: IDS, model: "NRTL" });
  const ester = system({ components: ["n-butyl-acetate"], model: "NRTL" });
  const expect = { 101.325: [0.487, 122.45], 111: [0.496, 125.18], 324: [0.630, 161.59] };
  for (const [P, [xRef, tRef]] of Object.entries(expect).map(([k, v]) => [Number(k), v])) {
    let az = null;
    for (let k = 1, prev = null; k < 400 && !az; k++) {
      const x = k / 400, d = s.bubbleT([x, 1 - x], P).y[0] - x;
      if (prev !== null && prev.d * d < 0) {
        let [a, b] = [prev.x, x];
        for (let it = 0; it < 60; it++) {
          const m = (a + b) / 2, dm = s.bubbleT([m, 1 - m], P).y[0] - m;
          if ((s.bubbleT([a, 1 - a], P).y[0] - a) * dm <= 0) b = m; else a = m;
        }
        az = { x: (a + b) / 2, T: s.bubbleT([(a + b) / 2, 1 - (a + b) / 2], P).T - 273.15 };
      }
      prev = { x, d };
    }
    assert.ok(az, `${P} kPa: azeotrope`);
    assert.ok(Math.abs(az.x - xRef) < 0.002 && Math.abs(az.T - tRef) < 0.02, `${P} kPa: x ${az.x}, ${az.T} degC`);
    // a maximum-boiling azeotrope: hotter than either pure component
    assert.ok(az.T > s.bubbleT([0.999, 0.001], P).T - 273.15 && az.T > s.bubbleT([0.001, 0.999], P).T - 273.15);
    const tEster = ester.bubbleT([1], P).T - 273.15;
    assert.ok(az.T < tEster - 3, `${P} kPa: azeotrope ${az.T.toFixed(2)} degC, n-butyl acetate ${tEster.toFixed(2)} degC`);
  }
  assert.ok(Math.abs(pure("n-butyl-acetate").normalBoilingPoint().T_K - 273.15 - 125.94) < 0.02);
});
