/**
 * A rigorous column whose feed carries non-condensable gases (docs/decisions/2026-12-09-12-column-noncondensables.md):
 * toluene with dissolved hydrogen and methane, 10 stages at 250 kPa, reflux ratio 2, a distillate of 2 kmol/h. On
 * main abe544f and on 0.6.4 every case below ended `not_converged` in the column's bubble-point start (a stage liquid of
 * its first sweeps, 18.6 % methane on SRK, has no bubble point at 250 kPa).
 *
 * The method: SRK and Peng-Robinson with the databank's k_ij, as the request asks (METHOD_SELECTION rule 2: light
 * gases with a hydrocarbon liquid, an equation of state).
 *
 * The reference: validation/python/reference_column_noncondensables.py writes validation/fixtures/column-noncondensables.json,
 * the same columns solved by reference_mesh.Column (scipy, no code shared with src/) from its own start, with the
 * cubic of reference_eos.py and the same constants and k_ij. The requests: validation/data/columns/noncondensables/.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "../src/api/dispatcher.js";

const DIR = new URL("../validation/data/columns/noncondensables/", import.meta.url);
// The hydrogen + toluene k_ij these columns were made with (as Lab ran its liquid on 0.6.4): SRK ChemSep's 0.39, PR #13's 0.3989,
// given as the user's own pair, as the reference does (its LAB_0_6_4). Since 2026-12-11 CHEPTA's are k_ij = a + b / T (finding
// T3-2, docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md); the same columns with them are the "default k_ij" tests at the
// end of this file (docs/decisions/2026-12-11-02-column-vf0-new-kij.md). The converged ones closed the energy balance to about
// 3e-6 kW only, until the P-VF flash took the dew point directly (docs/decisions/2026-12-11-03-kij-dT-enthalpy.md;
// test/eos-kij-dT-enthalpy.test.js).
const LAB_KIJ = { pairs: { "hydrogen+toluene": { SRK: { kij: 0.39 }, PR: { kij: 0.3989 },
  source: { name: "CHEPTA's k_ij before 2026-12-11, as Lab ran them on 0.6.4 (docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md)" } } } };
// kij "default": the request as written, with CHEPTA's own sets (docs/decisions/2026-12-11-02-column-vf0-new-kij.md)
const request = (f, kij = "given") => { const r = JSON.parse(readFileSync(new URL(f, DIR), "utf8")); if (kij === "given") r.input.user_data = LAB_KIJ; return r; };
const REF = JSON.parse(readFileSync(new URL("../validation/fixtures/column-noncondensables.json", import.meta.url), "utf8"));
const ref = id => REF.cases.find(c => c.id === id);
const IDS = ["hydrogen", "methane", "toluene"];

/** The converged column against the reference: every stage's temperature and liquid, the duties, the products. */
function checkConverged(file, id, start, kij = "given") {
  const r = run(request(file, kij));
  assert.equal(r.outcome, "ok", r.error?.message);
  const C = r.value.blocks.C1, st = C.state, R = ref(id);
  assert.equal(st.converged, true);
  // a true solution: every group of the MESH residuals within the engine's tolerances
  for (const g of ["material", "equilibrium", "summation", "energy", "specifications"]) {
    assert.ok(st.residuals[g] <= st.tolerances[g], `${g} residual ${st.residuals[g]} above ${st.tolerances[g]}`);
  }
  assert.match(st.solver.start, start);
  // the specifications and the balances of the flowsheet
  assert.ok(Math.abs(st.reflux_ratio - 2) < 1e-9);
  assert.ok(Math.abs(st.D_kmol_h - 2) < 1e-9);
  for (const id2 of IDS) assert.ok(Math.abs(r.value.balance.material_kmol_h[id2]) < 1e-9, `${id2} balance`);
  assert.ok(Math.abs(r.value.balance.energy_kW) < 1e-6);
  // every stage against the independent MESH solution
  assert.equal(C.profile.length, R.stages.length);
  C.profile.forEach((s, j) => {
    const q = R.stages[j];
    assert.ok(Math.abs(s.T_K - q.T_K) < 1e-5, `stage ${j + 1}: ${s.T_K} K, reference ${q.T_K} K`);
    IDS.forEach((c, i) => assert.ok(Math.abs(s.x[c] - q.x[i]) <= 1e-6 * q.x[i] + 1e-13, `stage ${j + 1}, x ${c}: ${s.x[c]}, reference ${q.x[i]}`));
    assert.ok(Math.abs(s.L_kmol_h - q.L_kmol_h) < 1e-6 * q.L_kmol_h, `stage ${j + 1}: L`);
  });
  assert.ok(Math.abs(st.T_distillate_K - R.stages[0].T_K) < 1e-5);
  assert.ok(Math.abs(st.T_bottoms_K - R.stages[R.stages.length - 1].T_K) < 1e-5);
  assert.ok(Math.abs(st.condenser_kW - R.Q_condenser_kW) < 1e-5 * Math.abs(R.Q_condenser_kW));
  assert.ok(Math.abs(st.reboiler_kW - R.Q_reboiler_kW) < 1e-5 * Math.abs(R.Q_reboiler_kW));
  // the vapour distillate leaves at the condenser's temperature, all vapour
  const dv = R.condenser === "vapour_liquid" ? r.value.streams.dv : r.value.streams.d;
  assert.equal(dv.VF, 1);
  assert.ok(Math.abs(dv.T_K - R.stages[0].T_K) < 1e-5);
  return r;
}

test("the request of decision 2026-12-09-09 (SRK, feed at VF 0, partial condenser) converges and agrees with the independent MESH solution", () => {
  // the column's start for non-condensable gases (the bubble-point start failed in its sweeps)
  checkConverged("srk-vf0-partial.request.json", "srk-vf0", /bubble-point method \(Wang-Henke\) for non-condensable gases/);
});

test("Peng-Robinson with ten times the hydrogen (0.03 kmol/h), feed at VF 0: converges and agrees with the reference", () => {
  checkConverged("pr-h2-vf0-partial.request.json", "pr-h2-vf0", /bubble-point method \(Wang-Henke\) for non-condensable gases/);
});

test("SRK with the feed given at 300 K and 250 kPa (subcooled): converges and agrees with the reference", () => {
  // the column converged on main too, by the continuation weighted by the liquid; it failed after, when its vapour
  // distillate was rebuilt by a search for its dew point (VF 1), which now falls back to its enthalpy flow
  checkConverged("srk-tp300-partial.request.json", "srk-tp300", /continuation in the relative volatilities, the mean weighted by the liquid/);
});

test("SRK with 0.03 kmol/h hydrogen given at 300 K (a feed with no bubble point at 250 kPa): converges and agrees with the reference", () => {
  checkConverged("srk-h2-tp300-partial.request.json", "srk-h2-tp300", /continuation in the relative volatilities, the mean weighted by the liquid/);
});

test("SRK with a vapour + liquid condenser (0.7 of the 2 kmol/h distillate as vapour): converges and agrees with the reference", () => {
  checkConverged("srk-vf0-vapour-liquid.request.json", "srk-vf0-vl", /bubble-point method \(Wang-Henke\) for non-condensable gases/);
});

for (const [file, id, model, kij] of [["srk-vf0-total.request.json", "srk-vf0", "SRK", "given"], ["pr-h2-vf0-total.request.json", "pr-h2-vf0", "PR", "given"],
  ["srk-vf0-total.request.json", "srk-vf0-default", "SRK", "default"], ["pr-h2-vf0-total.request.json", "pr-h2-vf0-default", "PR", "default"]]) {
  test(`a total condenser that cannot condense the distillate is refused with the gases named and the remedy (${model}, ${kij === "given" ? "Lab's k_ij given" : "CHEPTA's default k_ij"})`, () => {
    const r = run(request(file, kij));
    assert.equal(r.outcome, "invalid_input");
    assert.equal(r.error.code, "OUT_OF_RANGE");
    const m = r.error.message, d = r.error.details, R = ref(id);
    assert.match(m, /a total condenser cannot condense this column's distillate at 250 kPa/);
    assert.match(m, /non-condensable gases, Hydrogen .*, Methane/);
    assert.match(m, /Add a vapour distillate stream: a partial condenser \(condenser "partial"\)/);
    assert.match(m, /raise the column's pressure/);
    assert.equal(d.reason, "total_condenser_noncondensables");
    assert.deepEqual(d.noncondensable, ["hydrogen", "methane"]);
    // the numbers: the partial condenser's column, as the reference solves it
    assert.ok(Math.abs(d.partial_condenser.T_K - R.stages[0].T_K) < 1e-5);
    d.partial_condenser.x.forEach((v, i) => assert.ok(Math.abs(v - R.x_D[i]) <= 1e-6 * R.x_D[i]));
    // the reference's scan (30-1000 K) finds no bubble root. With the default k_ij continued far below its data (before
    // 2026-12-12), the engine's bubble solver found one below the distillate's freezing point, and the refusal said so (#309);
    // with the k_ij held at its value at 293 K there (decision 2026-12-12-01) it finds none, as the reference. The freezing
    // guard is tested below with the same a + b / T given without a range (no hold).
    assert.equal(R.distillate_has_no_bubble_point_at_P, true);
    assert.match(m, /has no bubble point at 250 kPa on (SRK|PR); its bubble pressure at/);
    assert.doesNotMatch(m, /freezing point/);
    assert.equal(d.partial_condenser.bubble_T_below_freezing_K, undefined);
    assert.ok(Math.abs(d.partial_condenser.bubble_P_kPa_at_T - R.distillate_bubble_P_kPa_at_top_T) < 1e-4 * R.distillate_bubble_P_kPa_at_top_T,
      `bubble pressure ${d.partial_condenser.bubble_P_kPa_at_T} kPa, reference ${R.distillate_bubble_P_kPa_at_top_T} kPa`);
    // the solver's attempts with the total condenser are kept
    assert.match(d.total_condenser.message, /the rigorous column did not converge/);
  });
}

// #309's freezing-point guard, with no hold: PR hydrogen + toluene's a + b / T given as the user's own pair without a range
// (a set without T_range_K keeps a + b / T at every temperature, decision 2026-12-12-01). Its bubble solver then finds a root
// at 90.36 K, far below the distillate's freezing point (165.09 K by the reference), and the refusal says so, as on every
// default k_ij before 2026-12-12. (SRK's a, 1.4081, cannot be given as user data, which keeps |k_ij| < 1.)
test("a k_ij = a + b / T without a range is not held: the total condenser's refusal names the bubble root below the freezing point (PR)", () => {
  const r = request("pr-h2-vf0-total.request.json", "default");
  r.input.user_data = { pairs: { "hydrogen+toluene": { PR: { kij: 0.9388, kij_b_K: -156.05 },
    source: { name: "CHEPTA's PR set (src/data/kij.json) without its range, to test the freezing guard" } } } };
  const out = run(r), d = out.error.details, R = ref("pr-h2-vf0-default");
  assert.equal(out.outcome, "invalid_input");
  assert.equal(d.reason, "total_condenser_noncondensables");
  assert.match(out.error.message, /has no bubble point at 250 kPa on PR where it can be liquid \(the bubble temperature found, [\d.]+ K, lies below its freezing point\)/);
  assert.ok(d.partial_condenser.bubble_T_below_freezing_K < R.distillate_freezing_T_K, `${d.partial_condenser.bubble_T_below_freezing_K} K`);
  assert.ok(Math.abs(d.partial_condenser.T_K - R.stages[0].T_K) < 1e-5);
});

// ---- CHEPTA's own hydrogen + toluene k_ij (docs/decisions/2026-12-11-02-column-vf0-new-kij.md): SRK 1.4081 - 300.46/T, PR
// 0.9388 - 156.05/T since 2026-12-11. The requests as written. On main 7e50f96 the SRK column fed at VF 0 and the SRK column
// with 0.03 kmol/h hydrogen at 300 K ended not_converged, and both total condensers ended without the refusal: the bubble-point
// starts put toluene-rich stages at 115-124 K, bubble roots the k_ij makes far below its data (it is -1.2 there), where
// toluene is solid. The reference solves the same columns with the same sets (the cases "-default"). Since 2026-12-12 these
// k_ij are held at their values at 293 K below their data (decision 2026-12-12-01), and the spurious roots are gone: the
// converged columns are unchanged (every stage lies inside 293-575.15 K), and the reference holds k_ij the same way.

test("default k_ij: the SRK request fed at VF 0 with a partial condenser converges and agrees with the reference", () => {
  checkConverged("srk-vf0-partial.request.json", "srk-vf0-default", /bubble-point method \(Wang-Henke\) for non-condensable gases/, "default");
});

test("default k_ij: Peng-Robinson, 0.03 kmol/h hydrogen, feed at VF 0, partial condenser: converges and agrees with the reference", () => {
  checkConverged("pr-h2-vf0-partial.request.json", "pr-h2-vf0-default", /bubble-point method \(Wang-Henke\) for non-condensable gases/, "default");
});

test("default k_ij: SRK with the feed at 300 K, partial condenser: converges (by the same path) and agrees with the reference", () => {
  checkConverged("srk-tp300-partial.request.json", "srk-tp300-default", /continuation in the relative volatilities, the mean weighted by the liquid/, "default");
});

test("default k_ij: SRK with 0.03 kmol/h hydrogen at 300 K, partial condenser: converges and agrees with the reference", () => {
  // by the continuation weighted by the liquid, as with Lab's k_ij above: from 2026-12-11 to 2026-12-12 (k_ij continued
  // below its data) this column was solved by #305's start for non-condensable gases (decision 2026-12-11-02); with the
  // held k_ij the continuation, which runs first, converges, to the same answer (the reference is unchanged)
  checkConverged("srk-h2-tp300-partial.request.json", "srk-h2-tp300-default", /continuation in the relative volatilities, the mean weighted by the liquid/, "default");
});

test("default k_ij: SRK with a vapour + liquid condenser: converges and agrees with the reference", () => {
  checkConverged("srk-vf0-vapour-liquid.request.json", "srk-vf0-vl-default", /bubble-point method \(Wang-Henke\) for non-condensable gases/, "default");
});

// The vapour distillate of a partial condenser is rebuilt at VF 1 (column.js, saturatedOrByEnthalpy). With CHEPTA's own k_ij
// the vapour's bubble point was a spurious two-liquid root at 109.7 K (SRK) until 2026-12-12 (decision 2026-12-12-01: k_ij held). Before #308 the flash then took its search along T,
// which stopped about 4e-5 K below the dew point: 2.7e-6 kW on the 2 kmol/h distillate, the flowsheet's whole energy mismatch
// (decision 2026-12-11-02). Since #308 the P-VF flash at VF 1 computes the dew point only (decision 2026-12-11-03): the product
// leaves at the stage's temperature and the balance closes to round-off.
test("default k_ij: the partial condenser's vapour distillate leaves at the stage's temperature and the flowsheet's energy balance closes to round-off", () => {
  for (const [f, id] of [["srk-vf0-partial", "srk-vf0-default"], ["pr-h2-vf0-partial", "pr-h2-vf0-default"], ["srk-tp300-partial", "srk-tp300-default"], ["srk-h2-tp300-partial", "srk-h2-tp300-default"]]) {
    const r = run(request(`${f}.request.json`, "default"));
    assert.ok(Math.abs(r.value.streams.d.T_K - ref(id).stages[0].T_K) < 1e-5, `${f}: distillate at ${r.value.streams.d.T_K} K, stage 1 at ${ref(id).stages[0].T_K} K`);
    assert.ok(Math.abs(r.value.streams.d.T_K - r.value.blocks.C1.profile[0].T_K) < 1e-8, `${f}: distillate ${r.value.streams.d.T_K} K, stage 1 ${r.value.blocks.C1.profile[0].T_K} K`);
    assert.ok(Math.abs(r.value.balance.energy_kW) < 1e-8, `${f}: ${r.value.balance.energy_kW} kW`);
  }
});
