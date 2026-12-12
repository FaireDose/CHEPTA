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
  // the column's vapour distillate of the test above: its PR bubble-point search at 250 kPa ends on a liquid that splits
  // (k_ij of hydrogen + toluene, a + b / T, is -0.79 at 90 K, far below its data at 293-575.15 K)
  const sys = system({ components: ["hydrogen", "methane", "toluene"], model: "PR" });
  const y = [0.015, 0.2795, 0.7055];
  assert.throws(() => sys.bubbleT(y, 250), e => e.code === "PHASE_SPLIT");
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
