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
import kijData from "../src/data/kij.json" with { type: "json" };
import { cubicEos } from "../src/thermo/eos/cubic.js";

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

// Outside a pair's data range its k_ij = a + b / T is held, joined to it smoothly over 10 K: with t the distance from the
// end, k = k_e +- k'_e (t - t^2 / 20 K) for t < 10 K, then k_e +- k'_e 5 K (the maintainer, 2026-12-12;
// docs/decisions/2026-12-12-01-kij-hold-at-range-end.md). The same two references, joining and holding k_ij the same way
// (reference_eos.k_parts, written from the formula), below and above the ranges of every temperature-dependent set, the
// methanol loop's reactor gas (CO2 + methanol and CO2 + water above their ranges) and two states inside the join.
const BRIDGE = 10;
const joined = (a, b, r, T) => {
  const above = T > r[1], Te = above ? r[1] : r[0], ke = a + b / Te, kp = -b / (Te * Te), t = Math.min(Math.abs(T - Te), BRIDGE);
  return ke + (above ? 1 : -1) * kp * (t - t * t / (2 * BRIDGE));
};
test("H^R outside the k_ij's data range: k_ij held after a smooth join, as both references", () => {
  assert.equal(REF.states_outside_range.length, 12);
  const ends = new Set();
  let inJoin = 0;
  for (const s of REF.states_outside_range) {
    const sys = system({ components: s.components, model: s.model }), tag = `${s.model} ${s.components.join(" + ")} ${s.phase} at ${s.T_K} K`;
    // some temperature-dependent pair of the state lies outside its range: its k_ij is the joined one, not a + b / T
    let outside = 0, beyond = true;
    s.range_K.forEach((row, i) => row.forEach((r, j) => {
      if (!r || j <= i) return;
      if (s.T_K < r[0] || s.T_K > r[1]) {
        outside++; ends.add(s.T_K < r[0] ? "below" : "above");
        assert.ok(Math.abs(s.kij_held[i][j] - joined(s.kij_a[i][j], s.kij_b_K[i][j], r, s.T_K)) < 1e-12, tag);
        assert.ok(Math.abs(s.kij_held[i][j] - s.kij_unbounded[i][j]) > 1e-4, tag);
        const d = s.T_K < r[0] ? r[0] - s.T_K : s.T_K - r[1];
        if (d < BRIDGE) { beyond = false; assert.notEqual(s.dkij_dT_held[i][j], 0, tag); } else assert.equal(s.dkij_dT_held[i][j], 0, tag);
      }
    }));
    assert.ok(outside > 0, `${tag}: no pair outside its range`);
    const h = sys.state(s.T_K, s.P_kPa, s.x, s.phase).hR_J_mol;
    for (const key of ["hR_helmholtz_J_mol", "hR_thermo_gibbs_helmholtz_J_mol"]) {
      assert.ok(Math.abs(h - s[key]) <= 1e-7 * Math.max(1, Math.abs(s[key])), `${tag}: H^R ${h}, ${key} ${s[key]}`);
    }
    // beyond the join every temperature-dependent pair is constant: thermo's own H_dep with that k_ij is the whole H^R;
    // inside the join H^R keeps a reduced dk_ij/dT term, so it differs from it
    if (beyond) assert.ok(Math.abs(h - s.hR_thermo_held_kij_J_mol) <= 1e-7 * Math.max(1, Math.abs(h)), `${tag}: H^R ${h}, thermo held ${s.hR_thermo_held_kij_J_mol}`);
    else { inJoin++; assert.ok(Math.abs(h - s.hR_thermo_held_kij_J_mol) > 0.01, `${tag}: a dk_ij/dT term inside the join`); }
    // the range warnings stay: the calculation's warning (beyond its 10 K margin) as before, and the flowsheet's note of a
    // set used outside its data, whose "how" says the k_ij is held
    // (a constant set outside its range, hydrogen + methane at 90 K, keeps its own note, "used as it is")
    const notes = sys.extrapolations(s.T_K).filter(n => n.kind === "pairSet" && / K \/ T /.test(n.message));
    assert.equal(notes.length, outside, tag);
    for (const n of notes) assert.match(n.message, /k_ij set at .* its range .*: its k_ij = .* is held, joined smoothly over 10 K beyond [\d.]+ K, the nearer end of its data .* This is an extrapolation, not data\./, tag);
    if (beyond) assert.equal(sys.warnings(s.T_K, s.P_kPa).filter(w => / K \/ T\) comes from data at .* outside that range/.test(w)).length, outside, tag);
  }
  assert.equal(inJoin, 2);
  assert.deepEqual([...ends].sort(), ["above", "below"]);
});

// The reason for the join: holding k_ij with dk_ij/dT jumping to 0 made H and S jump at each range end (up to about
// 950 J/mol in a CO2 + methanol liquid at 213.15 K), which a P-H flash cannot cross. With the join, a, H^R and S^R are
// continuous at T_min, T_min - 10 K, T_max and T_max + 10 K for every one of the 8 sets, in a liquid and in a gas.
const SETS = kijData.pairs.filter(p => p.kij_b_K);
test("H^R and S^R are continuous across each range end and each end of the join, for the 8 temperature-dependent sets", () => {
  assert.equal(SETS.length, 8);
  for (const p of SETS) {
    const r = p.valid?.T_K ?? p.source.T_range_K;
    assert.ok(Array.isArray(r), `${p.model} ${p.i} + ${p.j}: a range`);
    const sys = system({ components: [p.i, p.j], model: p.model });
    for (const [x, phase, P] of [[[0.05, 0.95], "liquid", 5000], [[0.95, 0.05], "vapour", 1000]]) {
      for (const T0 of [r[0] - BRIDGE, r[0], r[1], r[1] + BRIDGE]) {
        const st = T => sys.state(T, P, x, phase), tag = `${p.model} ${p.i} + ${p.j} ${phase} at ${T0} K`;
        // the change over 2e-6 K across T0, less what the local slope (over 2e-3 K) explains: a jump would remain (the
        // strict hold's were 4-950 J/mol); near a critical point (benzene at 543 K) the slope itself is large
        for (const [key, tol] of [["hR_J_mol", 1e-4], ["sR_J_molK", 1e-6]]) {
          const step = st(T0 + 1e-6)[key] - st(T0 - 1e-6)[key], slope = (st(T0 + 1e-3)[key] - st(T0 - 1e-3)[key]) / 2e-3;
          assert.ok(Math.abs(step - 2e-6 * slope) < tol, `${tag}: ${key} steps by ${step} over 2e-6 K (slope ${slope})`);
        }
        // and the engine's da/dT is the derivative of its a on both sides (inside the join, beyond it, inside the range)
        const mix = sys.eos.mix;
        for (const T of [T0 - 2, T0 + 2]) {
          const fd = (mix(T + 1e-3, x).a - mix(T - 1e-3, x).a) / 2e-3, da = mix(T, x).da;
          assert.ok(Math.abs(da - fd) < 1e-7 * Math.abs(da), `${tag}, at ${T} K: da/dT ${da}, finite difference ${fd}`);
        }
      }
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
  // data at 293-575.15 K, was -0.79; held below 293 K after a smooth join (decision 2026-12-12-01) it finds no two-phase solution at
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

test("a user's own k_ij = a + b / T without a range is not held: a + b / T at every temperature, with a warning (decision 2026-12-12-01, answer 3)", () => {
  const userData = { pairs: { "hydrogen+toluene": { PR: { kij: 0.9388, kij_b_K: -156.05 }, source: { name: "the PR set of src/data/kij.json, without its range" } } } };
  const own = system({ components: ["hydrogen", "toluene"], model: "PR", userData });
  const db = system({ components: ["hydrogen", "toluene"], model: "PR" });
  const x = [0.3, 0.7];
  // inside the databank set's range (293-575.15 K) the two agree; 50 K below it the user's set is a + b / T, the databank's held
  assert.equal(own.eos.mix(400, x).a, db.eos.mix(400, x).a);
  const T = 243, a = own.eos.mix(T, x).a;
  assert.notEqual(a, db.eos.mix(T, x).a);
  const plain = cubicEosOf(own, [[0, 0.9388 - 156.05 / T], [0.9388 - 156.05 / T, 0]]).mix(T, x).a;
  assert.ok(Math.abs(a - plain) < 1e-12 * Math.abs(a), `${a} against ${plain}`);
  assert.ok(own.warnings(T, 1000).some(w => /has no data range: a \+ b \/ T is used as it is at every temperature/.test(w)));
  assert.ok(!db.warnings(T, 1000).some(w => /has no data range/.test(w)));
});
const cubicEosOf = (sys, K) => cubicEos(sys.model, sys.eos.comps, K);
