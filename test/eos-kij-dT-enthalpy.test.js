/**
 * The residual enthalpy of PR and SRK with a temperature-dependent k_ij = a + b / T, and the flowsheet energy balance of
 * a converged non-condensable column with CHEPTA's default k_ij (docs/decisions/2026-12-11-03-kij-dT-enthalpy.md).
 *
 * The method: PR and SRK with the databank's k_ij, as each pair's data were fitted (METHOD_SELECTION rule 2: light gases
 * with a hydrocarbon liquid; the CO2 pairs are the sets of the methanol plant's high-pressure units).
 *
 * The references: validation/python/reference_kij_dT_enthalpy.py writes validation/data/eos/kij_dT_enthalpy.json, with
 * H^R from the temperature derivative of the residual Helmholtz energy (reference_eos.py) and from the Gibbs-Helmholtz
 * relation on the thermo library's residual Gibbs energy with k_ij(T) at each temperature; no code shared with src/.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { system } from "../src/index.js";
import { run } from "../src/api/dispatcher.js";

const R = 8.314462618;
const REF = JSON.parse(readFileSync(new URL("../validation/data/eos/kij_dT_enthalpy.json", import.meta.url), "utf8"));

test("H^R with k_ij = a + b / T agrees with the Helmholtz-energy derivative and with thermo's Gibbs energy (Gibbs-Helmholtz)", () => {
  for (const s of REF.states) {
    const sys = system({ components: s.components, model: s.model });
    // the databank's sets are the ones the reference used
    assert.ok(s.kij_b_K.flat().some(v => v !== 0), "a temperature-dependent pair");
    const h = sys.state(s.T_K, s.P_kPa, s.x, s.phase).hR_J_mol, tag = `${s.model} ${s.components.join(" + ")} ${s.phase} at ${s.T_K} K`;
    for (const key of ["hR_helmholtz_J_mol", "hR_thermo_gibbs_helmholtz_J_mol"]) {
      assert.ok(Math.abs(h - s[key]) <= 1e-7 * Math.max(1, Math.abs(s[key])), `${tag}: H^R ${h}, ${key} ${s[key]}`);
    }
    // and not the value without the dk_ij/dT term (thermo's constant k_ij), so the test sees that term
    const term = s.hR_helmholtz_J_mol - s.hR_thermo_constant_kij_J_mol;
    assert.ok(Math.abs(h - s.hR_thermo_constant_kij_J_mol - term) <= 1e-7 * Math.abs(s.hR_helmholtz_J_mol) && Math.abs(term) > 0.1, `${tag}: dk_ij/dT term`);
  }
});

// Outside a pair's data range its k_ij = a + b / T is held at its value at the nearer end, and dk_ij/dT = 0 there (the
// maintainer, 2026-12-12; docs/decisions/2026-12-12-01-kij-hold-at-range-end.md). The same two references, holding k_ij the
// same way (reference_eos.k_of_T), below and above the ranges of every temperature-dependent set, and the methanol loop's
// reactor gas (CO2 + methanol and CO2 + water above their ranges).
test("H^R outside the k_ij's data range: k_ij held at the nearer end, no dk_ij/dT term, as both references", () => {
  assert.equal(REF.states_outside_range.length, 10);
  const ends = new Set();
  for (const s of REF.states_outside_range) {
    const sys = system({ components: s.components, model: s.model }), tag = `${s.model} ${s.components.join(" + ")} ${s.phase} at ${s.T_K} K`;
    // some temperature-dependent pair of the state lies outside its range: its held k_ij differs from a + b / T
    let outside = 0;
    s.range_K.forEach((row, i) => row.forEach((r, j) => {
      if (!r || j <= i) return;
      if (s.T_K < r[0] || s.T_K > r[1]) {
        outside++; ends.add(s.T_K < r[0] ? "below" : "above");
        assert.ok(Math.abs(s.kij_held[i][j] - (s.kij_a[i][j] + s.kij_b_K[i][j] / (s.T_K < r[0] ? r[0] : r[1]))) < 1e-12, tag);
        assert.ok(Math.abs(s.kij_held[i][j] - s.kij_unbounded[i][j]) > 1e-3, tag);
        assert.equal(s.dkij_dT_held[i][j], 0, tag);
      }
    }));
    assert.ok(outside > 0, `${tag}: no pair outside its range`);
    const h = sys.state(s.T_K, s.P_kPa, s.x, s.phase).hR_J_mol;
    for (const key of ["hR_helmholtz_J_mol", "hR_thermo_gibbs_helmholtz_J_mol"]) {
      assert.ok(Math.abs(h - s[key]) <= 1e-7 * Math.max(1, Math.abs(s[key])), `${tag}: H^R ${h}, ${key} ${s[key]}`);
    }
    // every temperature-dependent pair of these states is outside its range: thermo's own H_dep with the held (constant)
    // k_ij is the whole H^R
    assert.ok(Math.abs(h - s.hR_thermo_held_kij_J_mol) <= 1e-7 * Math.max(1, Math.abs(h)), `${tag}: H^R ${h}, thermo held ${s.hR_thermo_held_kij_J_mol}`);
    // the range warnings stay: the calculation's warning (beyond its 10 K margin) as before, and the flowsheet's note of a
    // set used outside its data, whose "how" now says the k_ij is held
    // (a constant set outside its range, hydrogen + methane at 90 K, keeps its own note, "used as it is")
    const notes = sys.extrapolations(s.T_K).filter(n => n.kind === "pairSet" && / K \/ T /.test(n.message));
    assert.equal(notes.length, outside, tag);
    for (const n of notes) assert.match(n.message, /k_ij set at .* its range .*: its k_ij = .* is held at its value at [\d.]+ K, the nearer end of its data .* This is an extrapolation, not data\./, tag);
    assert.equal(sys.warnings(s.T_K, s.P_kPa).filter(w => / K \/ T\) comes from data at .* outside that range/.test(w)).length, outside, tag);
  }
  assert.deepEqual([...ends].sort(), ["above", "below"]);
});

test("k_ij(T) across a range end: continuous, and dk_ij/dT jumps to 0 (the engine's da/dT against its own a)", () => {
  // PR hydrogen + toluene (293-575.15 K) and SRK carbon dioxide + water (273.15-393.15 K): a(T) is continuous at each end; its
  // derivative is a + b / T's inside and that of a with a constant k_ij outside (central differences on a, 1e-3 K)
  for (const [model, comps, x, ends] of [["PR", ["hydrogen", "toluene"], [0.3, 0.7], [293, 575.15]], ["SRK", ["carbon-dioxide", "water"], [0.4, 0.6], [273.15, 393.15]]]) {
    const sys = system({ components: comps, model });
    const mix = sys.eos.mix;
    for (const T0 of ends) {
      const a = T => mix(T, x).a;
      assert.ok(Math.abs(a(T0 - 1e-9) - a(T0 + 1e-9)) < 1e-9 * Math.abs(a(T0)), `${model} ${comps.join(" + ")}: a jumps at ${T0} K`);
      for (const T of [T0 - 5, T0 + 5]) {
        const fd = (a(T + 1e-3) - a(T - 1e-3)) / 2e-3, da = mix(T, x).da;
        assert.ok(Math.abs(da - fd) < 1e-7 * Math.abs(da), `${model} ${comps.join(" + ")} at ${T} K: da/dT ${da}, finite difference ${fd}`);
      }
      // the held side's da/dT is that of the constant k_ij at the end, not a + b / T's
      const out = T0 === ends[0] ? T0 - 5 : T0 + 5, inn = T0 === ends[0] ? T0 + 5 : T0 - 5;
      assert.ok(Math.abs(mix(out, x).da - mix(inn, x).da) > 0, "different slopes");
    }
  }
});

test("H^R = -R T^2 d(G^R/RT)/dT at constant P and x, with G^R/RT = sum x ln phi, for every pair with k_ij = a + b / T", () => {
  // ln phi has no da/dT in it, so this ties the engine's da/dT (with dk_ij/dT) to its own fugacities
  for (const s of REF.states) {
    const sys = system({ components: s.components, model: s.model });
    const g = T => sys.state(T, s.P_kPa, s.x, s.phase).lnPhi.reduce((a, v, i) => a + s.x[i] * v, 0);
    const d = hh => (g(s.T_K + hh) - g(s.T_K - hh)) / (2 * hh);
    const fd = -R * s.T_K * s.T_K * (4 * d(1e-3) - d(2e-3)) / 3;
    const h = sys.state(s.T_K, s.P_kPa, s.x, s.phase).hR_J_mol;
    assert.ok(Math.abs(h - fd) <= 1e-6 * Math.max(1, Math.abs(h)), `${s.model} ${s.components.join(" + ")} ${s.phase}: H^R ${h}, finite difference ${fd}`);
  }
});

test("a converged non-condensable column with the default k_ij (a + b / T) closes the flowsheet's energy balance to round-off", () => {
  // finding of decision 2026-12-09-13: with these sets the partial condenser's vapour distillate came 4.2e-5 K below its
  // dew point (the balance 2.6e-6 kW); its bubble-point search stopped on a split liquid at 90 K, so the P-VF flash took
  // the boundary search (decision 2026-12-11-03). The rest of the balance is the bottoms' bubble point (|f| < 1e-11).
  const DIR = new URL("../validation/data/columns/noncondensables/", import.meta.url);
  for (const f of ["pr-h2-vf0-partial.request.json", "srk-tp300-partial.request.json", "srk-vf0-vapour-liquid.request.json"]) {
    const r = run(JSON.parse(readFileSync(new URL(f, DIR), "utf8")));
    assert.equal(r.outcome, "ok", `${f}: ${r.error?.message}`);
    const C = r.value.blocks.C1;
    assert.equal(C.state.converged, true);
    assert.ok(Math.abs(r.value.balance.energy_kW) < 2e-9, `${f}: energy balance ${r.value.balance.energy_kW} kW`);
    // the products leave at their stages' temperatures
    const top = r.value.streams.dv ?? r.value.streams.d;
    assert.ok(Math.abs(top.T_K - C.profile[0].T_K) < 1e-8, `${f}: vapour distillate ${top.T_K} K, condenser ${C.profile[0].T_K} K`);
    assert.ok(Math.abs(r.value.streams.b.T_K - C.profile.at(-1).T_K) < 1e-8, `${f}: bottoms`);
  }
});

test("P-VF and T-VF at VF = 1 on an equation of state: the dew point, also where the bubble-point search fails", () => {
  // the column's vapour distillate of the test above: its PR bubble-point search at 250 kPa fails. Until 2026-12-12 it ended
  // on a liquid that splits at 90 K (PHASE_SPLIT), where the k_ij of hydrogen + toluene, a + b / T continued far below its
  // data at 293-575.15 K, was -0.79; held at its value at 293 K (decision 2026-12-12-01) it finds no two-phase solution at
  // all, as the reference's scan (validation/fixtures/column-noncondensables.json, pr-h2-vf0-default: no root 30-1000 K)
  const sys = system({ components: ["hydrogen", "methane", "toluene"], model: "PR" });
  const y = [0.015, 0.2795, 0.7055];
  assert.throws(() => sys.bubbleT(y, 250), e => e.code === "NO_CONVERGENCE" && /no two-phase solution found/.test(e.message));
  const dew = sys.dewT(y, 250), fl = sys.flash({ z: y, P: 250, VF: 1 });
  assert.ok(Math.abs(fl.T - dew.T) < 1e-9, `P-VF ${fl.T} K, dew point ${dew.T} K`);
  assert.equal(fl.VF, 1);
  const dp = sys.dewP(y, dew.T), ft = sys.flash({ z: y, T: dew.T, VF: 1 });
  assert.ok(Math.abs(ft.P - dp.P) < 1e-9 * dp.P && Math.abs(ft.P - 250) < 1e-6, `T-VF ${ft.P} kPa, dew pressure ${dp.P} kPa`);
});

test("P-VF at VF 0 and 1 on an equation of state against the independent bubble and dew temperatures", () => {
  // on main 7e50f96 these took the boundary search, 3e-5 to 2.5e-4 K off, or refused (NO_CONVERGENCE), because the other
  // saturation point's search failed; the reference is reference_eos.Cubic.point (brentq), so about 1e-7 K
  for (const p of REF.points) {
    const sys = system({ components: p.components, model: p.model });
    const r = sys.flash({ z: p.z, P: p.P_kPa, VF: p.kind === "dewT" ? 1 : 0 });
    assert.ok(Math.abs(r.T - p.T_K) < 1e-6, `${p.model} ${p.components.join(" + ")} ${p.kind} at ${p.P_kPa} kPa: ${r.T} K, reference ${p.T_K} K`);
  }
});
