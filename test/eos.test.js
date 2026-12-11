// Peng-Robinson and SRK: the engine against an independent Python implementation and the
// thermo library (validation/python/reference_eos.py -> validation/data/eos/fixtures.json),
// thermodynamic consistency, k_ij data and the programming interface.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { system, createSystem, MODELS, EOS_MODELS, cubicEos, pure, listComponents } from "../src/index.js";
import kij from "../src/data/kij.json" with { type: "json" };

const fixtures = JSON.parse(readFileSync(new URL("../validation/data/eos/fixtures.json", import.meta.url)));
const coolprop = JSON.parse(readFileSync(new URL("../validation/data/eos/coolprop_reference.json", import.meta.url)));
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

test("Z, ln phi and residual enthalpy match the Python reference and thermo", () => {
  for (const s of fixtures.states) {
    const sys = system({ components: s.components, model: s.model });
    const st = sys.state(s.T_K, s.P_kPa, s.x, s.phase);
    const tag = `${s.model} ${s.components.join("+")} ${s.T_K} K ${s.P_kPa} kPa ${s.phase}`;
    assert.ok(rel(st.Z, s.Z) < 1e-9, `${tag}: Z ${st.Z} vs ${s.Z}`);
    assert.ok(rel(st.Z, s.thermo.Z) < 1e-9, `${tag}: Z vs thermo ${s.thermo.Z}`);
    assert.equal(st.roots, s.roots, `${tag}: number of roots`);
    st.lnPhi.forEach((v, i) => {
      assert.ok(Math.abs(v - s.lnPhi[i]) < 1e-7, `${tag}: ln phi ${i} ${v} vs ${s.lnPhi[i]}`);
      assert.ok(Math.abs(v - s.thermo.lnPhi[i]) < 1e-9, `${tag}: ln phi ${i} vs thermo ${s.thermo.lnPhi[i]}`);
    });
    assert.ok(Math.abs(st.hR_J_mol - s.hR_J_mol) < 1e-6 * Math.max(1, Math.abs(s.hR_J_mol)), `${tag}: H_R ${st.hR_J_mol} vs ${s.hR_J_mol}`);
    // thermo's H_R is null where a pair's k_ij = a + b / T (hydrogen + benzene since 2026-12-09): thermo takes a constant
    // k_ij and leaves out the dk_ij/dT term, so H_R is compared with the Python reference's own derivative only
    if (s.thermo.hR != null) assert.ok(Math.abs(st.hR_J_mol - s.thermo.hR) < 1e-6 * Math.max(1, Math.abs(s.thermo.hR)), `${tag}: H_R vs thermo`);
  }
});

test("bubble and dew points match the Python reference and thermo's flash to 1e-6", () => {
  for (const p of fixtures.points) {
    const sys = system({ components: p.components, model: p.model });
    const r = sys[p.kind](p.z, p.given);
    const got = p.kind.endsWith("P") ? r.P : r.T;
    const w = p.kind.startsWith("bubble") ? r.y : r.x;
    const tag = `${p.model} ${p.components.join("+")} ${p.kind} at ${p.given}`;
    assert.ok(rel(got, p.value) < 1e-6, `${tag}: ${got} vs ${p.value}`);
    assert.ok(rel(got, p.thermo.value) < 1e-6, `${tag}: ${got} vs thermo ${p.thermo.value}`);
    w.forEach((v, i) => assert.ok(Math.abs(v - p.thermo.incipient[i]) < 1e-6, `${tag}: composition ${i}`));
  }
});

test("pure-component saturation pressure from the EOS matches the Python reference", () => {
  for (const r of coolprop.psat) {
    const c = pure(r.component);
    for (const model of ["PR", "SRK"]) {
      const e = cubicEos(model, [{ name: c.name, Tc_K: c.Tc_K, Pc_Pa: c.Pc_kPa * 1000, omega: c.omega }]);
      const got = e.psat(0, r.T_K), want = r[`${model}_kPa`];
      assert.ok(rel(got, want) < 1e-7, `${model} ${r.component} ${r.T_K} K: ${got} vs ${want}`);
    }
  }
});

test("thermodynamic consistency: G_R/RT = sum x ln phi, cp_R = dH_R/dT", () => {
  const R = 8.314462618;
  for (const model of EOS_MODELS) {
    const sys = system({ components: ["hydrogen", "methane", "ethane", "benzene"], model });
    const x = [0.05, 0.15, 0.2, 0.6];
    for (const [T, P, ph] of [[300, 3000, "liquid"], [400, 500, "vapour"], [250, 8000, "vapour"]]) {
      const s = sys.state(T, P, x, ph);
      const gR = (s.hR_J_mol - T * s.sR_J_molK) / (R * T);
      const sumLnPhi = x.reduce((a, v, i) => a + v * s.lnPhi[i], 0);
      assert.ok(Math.abs(gR - sumLnPhi) < 1e-10, `${model} ${T} ${P}: G_R/RT ${gR} vs ${sumLnPhi}`);
      const h = 1e-3;
      const dH = (sys.state(T + h, P, x, ph).hR_J_mol - sys.state(T - h, P, x, ph).hR_J_mol) / (2 * h);
      assert.ok(Math.abs(dH - s.cpR_J_molK) < 1e-5 * Math.max(1, Math.abs(dH)), `${model} ${T} ${P}: cp_R ${s.cpR_J_molK} vs dH_R/dT ${dH}`);
    }
  }
});

test("k_ij data: 169 pairs for PR and 168 for SRK (ChemSep for the 49 components, for isopentane and for 1-pentanol, and since 2026-10-13 for the other proposal 0008 components except where a literature fit was rejected; one PR pair refitted, five fitted for the proposal 0004 benchmarks, eleven fitted to open literature, test/eos-literature.test.js; helium + carbon monoxide and n-hexane + isoamyl alcohol since 2026-10-21; benzene + toluene fitted to ThermoML data since 2026-10-29; carbon monoxide + methanol and (2026-11-05) methane + methanol fitted to ThermoML gas-solubility data since 2026-11-04, test/eos-high-pressure.test.js; PR hydrogen + benzene added and methane + benzene refitted on 2026-12-09, SRK hydrogen + benzene added and hydrogen + methane and hydrogen + toluene refitted on 2026-12-11, test/eos-aromatics.test.js), each with a source", () => {
  const ids = new Set(listComponents().map(c => c.id));
  for (const model of ["PR", "SRK"]) {
    const pairs = kij.pairs.filter(p => p.model === model);
    assert.equal(pairs.length, { PR: 169, SRK: 168 }[model], model);   // + hydrogen + benzene (PR 2026-12-09, SRK 2026-12-11)
    for (const p of pairs) {
      assert.ok(ids.has(p.i) && ids.has(p.j), `${p.i} ${p.j}`);
      // helium, a quantum gas, needs large k_ij: ChemSep's helium + carbon monoxide is 0.5463 (PR) and 0.6507 (SRK)
      // a k_ij = a + b / T is held to the limit at the ends of its data range: its a alone is no k_ij at any temperature
      // (hydrogen + benzene, PR: a = 0.92, k_ij 0.32-0.58 at 303-533 K; 2026-12-09)
      const ks = p.kij_b_K ? p.source.T_range_K.map(T => p.kij + p.kij_b_K / T) : [p.kij];
      // hydrogen, a quantum gas like helium, gets the same kind of exception (the maintainer, 2026-12-11: 0.8, then 0.9 for SRK
      // hydrogen + toluene): its k_ij with the aromatics rise with temperature to 0.58-0.89 (docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md)
      const limit = p.i === "helium" || p.j === "helium" ? 0.7 : p.i === "hydrogen" || p.j === "hydrogen" ? 0.9 : 0.6;
      for (const k of ks) assert.ok(Math.abs(k) < limit, `${p.i} + ${p.j}: ${k}`);
      if (p.tier === "fitted") {
        // fitted to open data; where it replaces a databank value contradicted by the data, the
        // old value and the reason are kept
        assert.ok(p.source.fit && p.source.data.length && p.source.T_range_K, `${p.i}-${p.j}`);
        if (p.replaced) assert.ok(p.replaced.reason && p.replaced.tier === "databank", `${p.i}-${p.j}`);
        continue;
      }
      assert.equal(p.tier, "databank");
      assert.ok(Number(p.source.printed) === p.kij && p.source.conditions && p.alternatives.length === p.source.entries_in_file - 1, `${p.i}-${p.j}: printed ${p.source.printed}`);
    }
  }
  const fitted = kij.pairs.filter(p => p.tier === "fitted").map(p => `${p.model} ${p.i}-${p.j}`);
  assert.deepEqual(fitted, [
    // 2026-12-11: hydrogen + methane fitted to cryogenic ThermoML data (valid at 100-121 K only), replacing ChemSep's in place
    "PR hydrogen-methane",
    // since #13; refitted to k_ij = a + b / T on 2026-12-11 (test/eos-aromatics.test.js)
    "PR hydrogen-toluene",
    // 2026-12-09: methane + benzene fitted to ThermoML and IUPAC SDS 27/28 data, replacing ChemSep's sets in place
    // (test/eos-aromatics.test.js)
    "PR methane-benzene",
    // 2026-11-06: k_ij = a + b / T fitted to ThermoML gas-solubility data, replacing ChemSep's sets in place
    // (test/eos-high-pressure.test.js)
    "PR carbon-dioxide-methanol", "PR carbon-dioxide-water", "SRK hydrogen-methane",
    // 2026-12-11: SRK hydrogen + toluene refitted to k_ij = a + b / T, replacing ChemSep's 0.39 in place
    "SRK hydrogen-toluene", "SRK methane-benzene", "SRK carbon-dioxide-methanol", "SRK carbon-dioxide-water",
    "PR ethanol-water", "SRK ethanol-water", "PR ethanol-ethylene-glycol", "SRK ethanol-ethylene-glycol", "PR water-ethylene-glycol", "SRK water-ethylene-glycol", "PR ethyl-acetate-ethanol", "SRK ethyl-acetate-ethanol", "PR dimethyl-ether-methanol", "SRK dimethyl-ether-methanol",
    // open literature beyond the ThermoML Archive (SRK propane + n-decane was outside the gate)
    "PR cyclohexane-n-heptane", "SRK cyclohexane-n-heptane", "PR p-xylene-m-xylene", "SRK p-xylene-m-xylene", "PR p-xylene-o-xylene", "SRK p-xylene-o-xylene",
    "PR m-xylene-o-xylene", "SRK m-xylene-o-xylene", "PR ethane-n-decane", "SRK ethane-n-decane", "PR ethane-n-undecane", "SRK ethane-n-undecane",
    "PR ethane-n-dodecane", "SRK ethane-n-dodecane", "PR propane-n-decane", "PR propane-n-undecane", "SRK propane-n-undecane", "PR propane-n-dodecane",
    "SRK propane-n-dodecane", "PR ethylene-1-butene", "SRK ethylene-1-butene",
    // ThermoML Archive, isobaric T-x-y of Li et al. (2014) (2026-10-29)
    "PR benzene-toluene", "SRK benzene-toluene",
    // 2026-11-04: fitted to the gas-solubility data of the ThermoML Archive (validation/fit_kij_high_pressure.mjs)
    "PR carbon-monoxide-methanol", "SRK carbon-monoxide-methanol", "PR methane-methanol", "SRK methane-methanol",
    // hydrogen + benzene, k_ij = a + b / T (validation/fit_kij_aromatics.mjs): PR 2026-12-09, SRK 2026-12-11
    "PR hydrogen-benzene", "SRK hydrogen-benzene"]);
  assert.equal(kij.pairs.find(p => p.tier === "fitted" && p.j === "toluene").replaced.kij, -0.51);
  const sys = system({ components: ["methane", "nitrogen", "water"], model: "PR" });
  const byPair = Object.fromEntries(sys.info.pairs.map(p => [p.pair.join("+"), p]));
  assert.equal(byPair["Methane+Nitrogen"].kij, 0.0289);
  assert.equal(byPair["Methane+Nitrogen"].tier, "databank");
  assert.equal(byPair["Methane+Water"].kij, 0);
  assert.equal(byPair["Methane+Water"].tier, "none");
  assert.deepEqual(sys.info.missingPairs, [["Methane", "Water"], ["Nitrogen", "Water"]]);
});

test("interface: model PR/SRK, argument orders, density, user k_ij, clear errors", () => {
  assert.deepEqual(MODELS, ["NRTL", "UNIQUAC", "WILSON", "MOD-UNIFAC-2", "ideal"]);   // WILSON: proposal 0016
  assert.deepEqual(EOS_MODELS, ["PR", "SRK"]);
  const s = system({ components: ["methane", "ethane"], model: "pr" });
  assert.equal(s.model, "PR");
  for (const m of ["bubbleT", "bubbleP", "dewT", "dewP", "Z", "lnPhi", "density"]) assert.equal(typeof s[m], "function", m);
  const x = [0.5, 0.5];
  assert.equal(s.Z(300, 5000, x), s.Z(x, 300, 5000));
  assert.deepEqual(s.lnPhi(200, 2000, x, "liquid"), s.lnPhi(x, 200, 2000, "liquid"));
  const MW = 0.5 * pure("methane").MW + 0.5 * pure("ethane").MW;
  const v = s.state(300, 5000, x, "vapour").v_m3_mol;
  assert.ok(rel(s.density(x, 300, 5000), MW / 1000 / v) < 1e-12);
  assert.ok(s.density(x, 200, 2000, "liquid") > 5 * s.density(x, 200, 2000, "vapour") || s.state(200, 2000, x, "liquid").roots === 1);
  // gamma-phi-only methods (the diagrams use the equation of state's own bubble point)
  for (const m of ["gammas", "equilibrium"]) {
    assert.throws(() => s[m](101.325), /equation-of-state|gamma-phi/, m);
  }
  // above the critical region
  assert.throws(() => s.bubbleP([0.9, 0.1], 260), /no two-phase solution found/);
  // user k_ij
  const u = system({ components: ["methane", "ethane"], model: "PR", kij: [[0, 0.05], [0.05, 0]] });
  assert.equal(u.info.pairs[0].tier, "user");
  assert.ok(u.bubbleP(x, 200).P > s.bubbleP(x, 200).P);
  assert.throws(() => system({ components: ["methane", "ethane"], model: "PR", kij: [[0, 1], [2, 0]] }), /symmetric/);
  // activity-model systems are unchanged
  const a = createSystem({ components: ["water", "ethanol"], model: "NRTL" });
  assert.equal(a.kind, undefined);
  assert.throws(() => createSystem({ components: ["water", "ethanol"], model: "BWR" }), /Unknown model/);
});

test("pure(): vapour and supercritical states use Peng-Robinson", () => {
  for (const [id, T, P] of [["nitrogen", 300, 10000], ["methane", 250, 5000], ["benzene", 400, 101.325], ["methanol", 400, 101.325]]) {
    const c = pure(id);
    const st = c.props(T, P);
    assert.ok(["vapour", "supercritical"].includes(st.phase), `${id} ${st.phase}`);
    const e = cubicEos("PR", [{ name: c.name, Tc_K: c.Tc_K, Pc_Pa: c.Pc_kPa * 1000, omega: c.omega }]).state(T, P, [1], "vapour");
    assert.ok(rel(st.rho_kg_m3, c.MW / 1000 / e.v_m3_mol) < 1e-12, id);
    assert.ok(rel(st.Z, e.Z) < 1e-12 && rel(st.hResidual_J_mol, e.hR_J_mol) < 1e-12, id);
    assert.match(st.sources.rho_kg_m3.source, /Peng-Robinson/);
  }
  // a gas below its critical temperature without a vapour-pressure record: phase from PR
  const ethane = pure("ethane");
  if (!ethane.has("vapourPressure")) {
    assert.equal(ethane.props(300, 1000).phase, "vapour");
    assert.equal(ethane.props(300, 6000).phase, "liquid");
  }
});
