// CHEPTA-Lab's request R2 on 0.6.4 (FaireDose/CHEPTA-Lab at 7d567ac, reports/lab-turn1-handoff.md, "Technical detail",
// row R2): ethylene oxide (critical temperature 468.92 K) dissolved in hot water, Wilson, refused on 0.6.4 for its heat
// of vaporization above the critical temperature; and the MEG column's bubble-point start, which met the same refusal
// through ethylene oxide's trace (and the column's floor of 1e-30 on every flow). Proposal 0033, option (b): a dilute
// component above its critical temperature is a hypothetical liquid inside an envelope, with a warning; outside it,
// refused. Inputs: validation/data/lab-requests-064-r2/ (README). Independent reference:
// validation/python/reference_supercritical_dilute.py (thermo's Wilson with thermo's copy of ChemSep's parameters,
// IAPWS-IF97 for water), validation/fixtures/supercritical-dilute.json. Open data of an analogous system: ethane in
// water, IAPWS G7-04 (src/data/henry.json), the basis of the temperature limit.
// Methods: Lab's own, Wilson with an ideal-gas vapour (one liquid; ChemSep's Wilson set of water + ethylene oxide, the
// maintainer's choice for this pair on 2026-12-03). At 3480 kPa an activity model is outside the recommended range of
// docs/METHOD_SELECTION.md (rule 4; the advisor's note says so); the case is Lab's, kept as it is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "../src/api/dispatcher.js";
import { createSystem } from "../src/thermo/system.js";
import { henry } from "../src/thermo/henry.js";
import { withRangePolicy } from "../src/util/ranges.js";
import { DILUTE_X_MAX, TR_MAX_SUPERCRITICAL } from "../src/thermo/supercritical.js";

const clone = o => JSON.parse(JSON.stringify(o));
const load = name => JSON.parse(readFileSync(new URL(`../validation/data/lab-requests-064-r2/${name}.request.json`, import.meta.url)));
const REF = JSON.parse(readFileSync(new URL("../validation/fixtures/supercritical-dilute.json", import.meta.url)));
const R2 = load("r2-eo-water-200C");

test("R2: ethylene oxide dissolved in water at 473.15 K and 3480 kPa (Wilson) is solved, as the independent reference", () => {
  const r = run(R2);
  assert.equal(r.outcome, "ok", r.error?.message);
  const s = r.value.streams.s, ref = REF.r2;
  // not a liquid "far below its bubble pressure": with the continued vapour pressure (7756 kPa) and gamma about 6.7,
  // the bubble pressure is 5086 kPa, so 10.4 % of the feed is vapour
  assert.ok(Math.abs(s.VF - ref.VF) < 1e-8, `VF ${s.VF} against ${ref.VF}`);
  const liq = s.phases.find(p => p.type === "liquid"), vap = s.phases.find(p => p.type === "vapour");
  liq.composition.forEach((v, i) => assert.ok(Math.abs(v - ref.x[i]) < 1e-8, `x ${liq.composition} against ${ref.x}`));
  vap.composition.forEach((v, i) => assert.ok(Math.abs(v - ref.y[i]) < 1e-8, `y ${vap.composition} against ${ref.y}`));
  assert.ok(Math.abs(liq.h_J_mol - ref.h_liquid_J_mol) < 0.5, `h_L ${liq.h_J_mol} against ${ref.h_liquid_J_mol}`);
  assert.ok(Math.abs(s.h_J_mol - ref.h_J_mol) < 0.5, `h ${s.h_J_mol} against ${ref.h_J_mol}`);
  assert.ok(liq.composition[1] < DILUTE_X_MAX);
  // the warning names the convention, the dilute amount and the Henry's law constant it implies
  const w = s.warnings.find(t => /hypothetical liquid \(proposal 0033\)/.test(t));
  assert.ok(w, s.warnings.join("\n"));
  assert.match(w, /^Ethylene oxide \(critical temperature 468\.92 K\) is above its critical temperature at 473\.15 K/);
  assert.match(w, /here 0\.0452 in mole fraction, the limit 0\.05/);
  assert.match(w, /not data: no open measurement checks it/);
  assert.match(w, /Ethylene oxide about 52\.1 MPa/);
  assert.ok(Math.abs(REF.r2.implied_henry_EO_kPa / 1000 - 52.1) < 0.05);
});

test("R2 outside the envelope stops with the reason: a liquid that is not dilute, too far above T_c, the strict mode", () => {
  // at 8000 kPa the whole feed is liquid, x(ethylene oxide) = 0.1: more than the dilute limit
  const hp = clone(R2); hp.input.flowsheet.blocks[0].spec.P_kPa = 8000;
  const a = run(hp);
  assert.equal(a.outcome, "invalid_input");
  assert.equal(a.error.code, "OUT_OF_RANGE");
  assert.match(a.error.message, /^Feed F: Ethylene oxide \(critical temperature 468\.92 K\) is above its critical temperature at 473\.15 K, and the liquid holds 0\.1000 of it in mole fraction, more than the dilute limit 0\.05 of the hypothetical-liquid convention \(proposal 0033\)/);
  assert.match(a.error.message, /Use Peng-Robinson or SRK \(with the gE rule MHV1 for a polar liquid\), or keep the liquid below the critical temperature\./);
  // above 1.2 T_c (562.70 K), with water still well below its own critical temperature, at a pressure that keeps a liquid
  const hot = clone(R2); Object.assign(hot.input.flowsheet.blocks[0].spec, { T_K: 570, P_kPa: 9000, flow_kmol_h: { water: 99, "ethylene-oxide": 1 } });
  const b = run(hot);
  assert.equal(b.error?.code, "OUT_OF_RANGE", JSON.stringify(b.error ?? b.outcome));
  assert.match(b.error.message, /Ethylene oxide: at 570\.00 K, more than 1\.2 times its critical temperature \(562\.70 K\)/);
  // the strict range mode refuses every continued record, this one too
  const strict = clone(R2); strict.options = { strictRanges: true };
  const c = run(strict);
  assert.equal(c.error?.code, "OUT_OF_RANGE");
  assert.match(c.error.message, /strict range mode/);
  assert.match(c.error.message, /hypothetical liquid|Ethylene oxide/);
});

test("the liquid enthalpy of a dilute solution is continuous across T_c and follows the independent reference", () => {
  const s = createSystem({ components: ["water", "ethylene-oxide"], model: "WILSON" });
  for (const c of REF.liquid) {
    const h = s.phase("liquid", c.T_K, c.P_kPa, c.x).h_J_mol;
    assert.ok(Math.abs(h - c.h_J_mol) < 0.5, `${c.T_K} K: ${h} against ${c.h_J_mol}`);
  }
  // the heat of vaporization record goes to 0 at T_c (DIPPR 106), so the step across 2 mK at T_c is small
  const below = s.phase("liquid", 468.919, 3480, [0.99, 0.01]).h_J_mol, above = s.phase("liquid", 468.921, 3480, [0.99, 0.01]).h_J_mol;
  assert.ok(Math.abs(above - below) < 2, `${below} -> ${above}`);
  // an equation-of-state vapour still refuses (no saturated vapour, no fugacity coefficient there): unchanged
  const p = createSystem({ components: ["water", "ethylene-oxide"], model: "WILSON", vapour: "PR" });
  assert.throws(() => p.phase("liquid", 473.15, 3480, [0.99, 0.01]), e => e.code === "OUT_OF_RANGE" && /no saturated vapour/.test(e.message));
  // and the strict mode refuses at the source
  assert.throws(() => withRangePolicy({ strictRanges: true }, () => s.phase("liquid", 473.15, 3480, [0.99, 0.01])), e => e.code === "OUT_OF_RANGE");
});

test("analogous system with open data: ethane in water, the convention against IAPWS G7-04 across T_c (the temperature limit)", () => {
  // ethane (T_c 305.322 K) has a Henry's law constant in water from IAPWS G7-04 (fitted to measured solubilities) and
  // an estimated Wilson pair with water (Modified UNIFAC 2.0): the convention's implied constant gamma_inf P_sat
  // against H. The estimate's gamma_inf sets the level (0.136 of H at T_c with Wilson: the estimate, not the convention);
  // what the limit rests on is how the ratio moves with temperature. Relative to its value at T_c it is 2.02 at 0.9 T_c
  // and 1.33 at 0.95 T_c (below T_c, where nothing is continued), 0.79-1.00 from T_c to 1.2 T_c, then 1.14 at 1.3,
  // 1.80 at 1.4 and 2.67 at 1.47 T_c (NRTL: 0.83-1.00, 1.28, 2.05, 3.07). Up to 1.2 T_c the continued curve adds no more
  // drift than the model shows below T_c; beyond about 1.3 T_c it does, so the convention stops at 1.2 T_c
  const s = createSystem({ components: ["water", "ethane"], model: "WILSON", henry: false });
  const Tc = 305.322;
  const ratio = T => s.gammas([1 - 1e-9, 1e-9], T)[1] * s.psat(T)[1] / henry("ethane", "water", T);
  const r0 = ratio(Tc);
  assert.ok(Math.abs(r0 - 0.1355) < 0.001, String(r0));
  for (const tr of [1.02, 1.05, 1.1, 1.15, 1.2]) {
    const q = ratio(tr * Tc) / r0;
    assert.ok(q > 0.75 && q <= 1, `T_r ${tr}: ${q}`);
  }
  assert.ok(ratio(0.9 * Tc) / r0 > 1.9);
  assert.ok(ratio(1.4 * Tc) / r0 > 1.7);
  assert.ok(ratio(1.47 * Tc) / r0 > 2.5);
  assert.equal(TR_MAX_SUPERCRITICAL, 1.2);
});

test("the MEG column's bubble-point start with ethylene oxide's trace above its critical temperature now solves", () => {
  // Lab's MEG column (28 stages, 13 kPa, 5 kmol/h distillate, the condenser duty, a liquid side draw on stage 4) fed
  // with the dehydration column's bottoms of Lab's f01 run on 0.6.4 (1.29e-11 kmol/h ethylene oxide); the side draw
  // raised from Lab's 1107.99 to 1116 kmol/h so that the bottom stage passes 468.92 K, as in Lab's plant (469.03 K).
  // On 0.6.4 the bubble-point start failed ("Ethylene oxide, heat of vaporization ... 473.87 K") and the continuations
  // did not converge in 400 s; the same with no ethylene oxide at all, through the column's floor of 1e-30 on flows
  const r = run(load("megcol-side1116-eo-trace"));
  assert.equal(r.outcome, "ok", r.error?.message);
  const b = r.value.blocks.MEGCOL;
  assert.match(b.notes[0], /started by the bubble-point method \(Wang-Henke\)/);
  assert.ok(b.state.T_bottoms_K > 468.92, String(b.state.T_bottoms_K));
  assert.ok(r.value.streams.heavy.warnings.some(w => /hypothetical liquid \(proposal 0033\)/.test(w)));
});
