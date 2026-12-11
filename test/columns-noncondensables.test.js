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
// end of this file (docs/decisions/2026-12-11-02-column-vf0-new-kij.md).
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
  // (with CHEPTA's own temperature-dependent k_ij and a partial condenser the flowsheet closes to about 2.7e-6 kW only: the
  // to-do test below; not loosened here)
  if (kij === "given" || ref(id).condenser === "vapour_liquid") assert.ok(Math.abs(r.value.balance.energy_kW) < 1e-6);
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
  // (with CHEPTA's own k_ij a partial condenser's vapour distillate, rebuilt at VF 1, lands about 4e-5 K below the stage:
  // the to-do test below, with the energy balance; not loosened here)
  if (kij === "given" || R.condenser === "vapour_liquid") assert.ok(Math.abs(dv.T_K - R.stages[0].T_K) < 1e-5);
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
    // (with the default k_ij continued far below its data, the bubble solver finds a root below the distillate's freezing
    // point: no bubble point of a liquid, and the refusal says so; the reference's scan, 30-1000 K, finds no root above it)
    if (kij === "given") assert.equal(R.distillate_has_no_bubble_point_at_P, true);
    else {
      assert.equal(R.distillate_has_no_liquid_bubble_point_at_P, true);
      assert.match(m, /has no bubble point at 250 kPa on (SRK|PR) where it can be liquid \(the bubble temperature found, [\d.]+ K, lies below its freezing point\)/);
      assert.ok(d.partial_condenser.bubble_T_below_freezing_K < R.distillate_freezing_T_K);
    }
    assert.ok(Math.abs(d.partial_condenser.bubble_P_kPa_at_T - R.distillate_bubble_P_kPa_at_top_T) < 1e-4 * R.distillate_bubble_P_kPa_at_top_T,
      `bubble pressure ${d.partial_condenser.bubble_P_kPa_at_T} kPa, reference ${R.distillate_bubble_P_kPa_at_top_T} kPa`);
    // the solver's attempts with the total condenser are kept
    assert.match(d.total_condenser.message, /the rigorous column did not converge/);
  });
}

// ---- CHEPTA's own hydrogen + toluene k_ij (docs/decisions/2026-12-11-02-column-vf0-new-kij.md): SRK 1.4081 - 300.46/T, PR
// 0.9388 - 156.05/T since 2026-12-11. The requests as written. On main 7e50f96 the SRK column fed at VF 0 and the SRK column
// with 0.03 kmol/h hydrogen at 300 K ended not_converged, and both total condensers ended without the refusal: the bubble-point
// starts put toluene-rich stages at 115-124 K, bubble roots the k_ij makes far below its data (it is -1.2 there), where
// toluene is solid. The reference solves the same columns with the same sets (the cases "-default").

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
  checkConverged("srk-h2-tp300-partial.request.json", "srk-h2-tp300-default", /bubble-point method \(Wang-Henke\) for non-condensable gases/, "default");
});

test("default k_ij: SRK with a vapour + liquid condenser: converges and agrees with the reference", () => {
  checkConverged("srk-vf0-vapour-liquid.request.json", "srk-vf0-vl-default", /bubble-point method \(Wang-Henke\) for non-condensable gases/, "default");
});

// The vapour distillate of a partial condenser is rebuilt at VF 1 (column.js, saturatedOrByEnthalpy). With CHEPTA's own k_ij
// the vapour's bubble point is a spurious two-liquid root at 109.7 K (SRK), so the flash takes its search along T instead of
// the dew point, and that search stops where the T-P flash first finds a liquid: about 4e-5 K below the stage (the dew point,
// which eosDewT finds to 2e-12 K), so 4.8e-3 J/mol of vapour enthalpy, 2.7e-6 kW on the 2 kmol/h distillate. That is the
// flowsheet's whole energy mismatch (decision 2026-12-11-02); the item is another worker's (branch claude/kij-dT-enthalpy).
test("default k_ij: the partial condenser's vapour distillate leaves at the stage's temperature and the flowsheet's energy balance closes within 1e-6 kW",
  { todo: "the vapour distillate's VF 1 search stops about 4e-5 K below the dew point (2.7e-6 kW): decision 2026-12-11-02, for branch claude/kij-dT-enthalpy" }, () => {
  for (const [f, id] of [["srk-vf0-partial", "srk-vf0-default"], ["pr-h2-vf0-partial", "pr-h2-vf0-default"], ["srk-tp300-partial", "srk-tp300-default"], ["srk-h2-tp300-partial", "srk-h2-tp300-default"]]) {
    const r = run(request(`${f}.request.json`, "default"));
    assert.ok(Math.abs(r.value.streams.d.T_K - ref(id).stages[0].T_K) < 1e-5, `${f}: distillate at ${r.value.streams.d.T_K} K, stage 1 at ${ref(id).stages[0].T_K} K`);
    assert.ok(Math.abs(r.value.balance.energy_kW) < 1e-6, `${f}: ${r.value.balance.energy_kW} kW`);
  }
});
