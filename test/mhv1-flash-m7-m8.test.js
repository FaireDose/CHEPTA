// CHEPTA-Lab's findings M7 and M8 on CHEPTA 0.6.3 (FaireDose/CHEPTA-Lab, cases/methanol-co2-campos-2022/
// CAPABILITY_REQUESTS.md; Lab's inputs copied unchanged into validation/data/lab-requests-063-mhv1/; decision
// docs/decisions/2026-12-01-03-mhv1-flash-m7-m8.md):
//   M7  a P-H flash on PR + gE (MHV1) of H2 + CO2 + water ended at "PR: no physical root at 31 K": the equation of state
//       put a "bubble point" of the gas-rich feed at 31 K (vapour: pure hydrogen), far below the temperatures of the
//       rule's NRTL parameters, where a trial phase's activity coefficients overflow. The rule now says so
//       (OUT_OF_RANGE), and the P-H flash starts from 300 K instead of from such a bubble point.
//   M8  a T-P flash on PR + MHV1 at 300 K and 7000 kPa of a liquid of 98 % CO2 was refused as "may split into two
//       liquids". The method does predict two liquids there (a water-rich liquid of 0.22 % of the feed), checked
//       independently (validation/python/reference_mhv1_m8.py) and against measured mutual solubilities of CO2 + water
//       (King et al. 1992, open in Spycher et al.'s report): the refusal said so, with both liquids; since proposal 0030
//       (decision docs/decisions/2026-12-02-06-eos-three-phase-flash.md) the flash returns them.
// Methods: PR + gE (MHV1), the method the maintainer chose for Lab's plant comparison, on purpose (the defects are in
// that method's flash); PR (k_ij) as Lab's control runs, as in docs/METHOD_SELECTION.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "../src/api/dispatcher.js";
import { system } from "../src/index.js";
import { tpdStability } from "../src/equilibrium/eos-stability.js";

const load = name => JSON.parse(readFileSync(new URL(`../validation/data/lab-requests-063-mhv1/${name}.request.json`, import.meta.url)));
const json = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url)));
const ref = json("validation/data/eos/mhv1_m8_check.json").points;
const king = json("validation/data/eos/king1992_carbon-dioxide_water_lle_298K.json");
const withPR = req => { const q = JSON.parse(JSON.stringify(req)); q.input.flowsheet.thermo = { model: "PR" }; return q; };

test("M7: the adiabatic heater of H2 + CO2 + water on PR + MHV1 returns its inlet temperature, as on PR", () => {
  for (const name of ["mini-ph-H2-CO2-H2O-mhv1", "mini-ph-H2-CO2-H2O-pr"]) {
    const r = run(load(name));
    assert.equal(r.outcome, "ok", `${name}: ${r.error?.message}`);
    assert.ok(Math.abs(r.value.streams.S2.T_K - 306.15) < 1e-6, `${name}: ${r.value.streams.S2.T_K} K`);
    assert.equal(r.value.streams.S2.VF, 1);
  }
  // the T-P flash at the same state was already right (Lab's control)
  assert.equal(run(load("mini-tp-H2-CO2-H2O-mhv1")).outcome, "ok");
});

test("M7: far below its NRTL parameters' temperatures the MHV1 rule says why it has no state (OUT_OF_RANGE)", () => {
  const s = system({ components: ["hydrogen", "carbon-dioxide", "water"], model: "PR", mixing: "MHV1" });
  // nearly pure water at 84 K, 100 kPa: the trial phase of the old failure (MIXER1, "no physical root at 84.2 K")
  assert.throws(() => s.eos.state(84, 100, [0.001, 0.001, 0.998], "liquid"),
    e => e.code === "OUT_OF_RANGE" && /MHV1: the NRTL activity coefficients are not finite at 84 K/.test(e.message));
  // where the parameters hold, the same phase has a root
  assert.ok(s.eos.state(300, 100, [0.001, 0.001, 0.998], "liquid").Z > 0);
});

test("M7: Lab's units on the paper's inlets solve through their P-H flashes on PR + MHV1, near the PR (k_ij) answers", () => {
  // MIXER1, MIXER4, VALVE1, HE4 and HE6 stopped with "no physical root at 40-84 K" on 0.6.3; the outlets are compared
  // with the same request on PR (k_ij), another method, so only within a few kelvin
  for (const name of ["u-mixer1-mhv1", "u-mixer4-mhv1", "u-valve1-mhv1", "u-he4-mhv1", "u-he6-mhv1"]) {
    const req = load(name);
    const r = run(req), p = run(withPR(req));
    assert.equal(r.outcome, "ok", `${name}: ${r.error?.message}`);
    assert.equal(p.outcome, "ok", `${name} on PR: ${p.error?.message}`);
    for (const [id, st] of Object.entries(r.value.streams)) {
      assert.ok(st.T_K > 200, `${name} ${id}: ${st.T_K} K`);
      assert.ok(Math.abs(st.T_K - p.value.streams[id].T_K) < 5, `${name} ${id}: ${st.T_K} K on MHV1, ${p.value.streams[id].T_K} K on PR`);
    }
  }
});

test("M8: CP3's liquid at 300 K and 7000 kPa: PR + MHV1 returns the two liquids it predicts, liquid 1 rich in CO2 and liquid 2 rich in water, as the independent reference", () => {
  // Until proposal 0030 (the maintainer, 2026-12-03, answer 2) this flash was refused (PHASE_SPLIT) with both liquids
  // named in the message; the same liquids are now the result, checked against the same stored reference
  const r = run(load("mini-tp-cp3-300K-7000kPa-mhv1"));
  assert.equal(r.outcome, "ok", r.error?.message);
  const R = ref.find(p => p.case === "CHEPTA-Lab M8, CP3");
  assert.ok(!(r.value.streams.S2.F_kmol_h > 0), "no vapour");
  const L = r.value.streams.S3.phases;
  assert.deepEqual(L.map(p => [p.type, p.name]), [["liquid", "liquid 1"], ["liquid", "liquid 2"]]);
  assert.deepEqual(L.map(p => p.label), ["Carbon dioxide-rich", "Water-rich"]);
  // the reference lists the liquids by their share of the feed, the larger first: here liquid 1, the lighter
  L.forEach((ph, k) => {
    assert.ok(Math.abs(ph.fraction - R.liquids[k].fraction) < 1e-5, `liquid ${k + 1}: ${ph.fraction} vs ${R.liquids[k].fraction}`);
    ph.composition.forEach((v, i) => assert.ok(Math.abs(v - R.liquids[k].composition[i]) < 1e-5, `liquid ${k + 1}, component ${i}: ${v} vs ${R.liquids[k].composition[i]}`));
  });
  // the feed's tangent-plane distance, as the reference's
  const s = system({ components: R.ids, model: "PR", mixing: "MHV1" });
  const st = tpdStability(s.eos, R.T_K, R.P_kPa, R.z, "liquid");
  assert.ok(Math.abs(st.tm - R.tm) < 1e-3, `tm ${st.tm} vs ${R.tm}`);
  // PR (k_ij), Lab's control: one liquid
  const p = run(load("mini-tp-cp3-300K-7000kPa-pr"));
  assert.equal(p.outcome, "ok");
});

test("M8: the two liquids of CO2 + water at 25 degC on PR + MHV1 against the measured mutual solubilities", () => {
  // King et al. (1992), as printed by Spycher et al. (2003), Appendix A: water in liquid CO2 3.07 and 3.09 per mil at 70.9
  // and 76.0 bar, CO2 in water 2.445 % at 76.0 bar. The rule gives the split, with about 20 % less water in the CO2-rich
  // liquid than measured (0.242 and 0.252 %) and 6 % more CO2 in the water (2.594 %): recorded here, not tuned
  // The binary's flash takes another path than CP3's (Wilson's start gives no split, so the split starts from the
  // stability test's trial phase). Until proposal 0030 it labelled the CO2-rich liquid "vapour"; it is now liquid 1.
  const s = system({ components: ["carbon-dioxide", "water"], model: "PR", mixing: "MHV1" });
  for (const [, Pbar, yPermil, xPct] of king.rows.filter(row => row[1] > 70)) {
    const P = Math.round(Pbar * 100);
    const r = s.flash({ z: [0.99, 0.01], T: 298.15, P });
    assert.equal(r.phases.length, 2, `${P} kPa`);
    assert.deepEqual(r.phases.map(p => [p.type, p.name, p.label]), [["liquid", "liquid 1", "Carbon dioxide-rich"], ["liquid", "liquid 2", "Water-rich"]], `${P} kPa`);
    assert.equal(r.VF, 0);
    const [co2Rich, waterRich] = r.phases;
    // the CO2-rich phase is a liquid by its volume (one root, below the pseudo-critical volume)
    assert.equal(s.eos.state(298.15, P, co2Rich.composition, "vapour").rootType, "liquid-like");
    const R = ref.find(p => p.case === "CO2 + water" && p.P_kPa === P);
    assert.ok(Math.abs(co2Rich.composition[1] - R.liquids[0].composition[1]) < 1e-5);
    assert.ok(Math.abs(waterRich.composition[0] - R.liquids[1].composition[0]) < 1e-5);
    const dev = co2Rich.composition[1] / (yPermil / 1000) - 1;
    assert.ok(dev > -0.25 && dev < -0.15, `water in liquid CO2 at ${P} kPa: ${co2Rich.composition[1]} vs ${yPermil / 1000} measured (${(100 * dev).toFixed(1)} %)`);
    if (xPct !== null) {
      const devx = waterRich.composition[0] / (xPct / 100) - 1;
      assert.ok(Math.abs(devx) < 0.08, `CO2 in water at ${P} kPa: ${waterRich.composition[0]} vs ${xPct / 100} measured (${(100 * devx).toFixed(1)} %)`);
    }
  }
  // CP3's feed holds more water (0.439 %) than liquid CO2 dissolves by the measurement (0.31 %): a water-rich liquid
  // forms in the measured binary as well, so the split is not an artefact of the rule
  const zWater = ref.find(p => p.case === "CHEPTA-Lab M8, CP3").z[4];
  assert.ok(zWater > Math.max(...king.rows.map(row => row[2])) / 1000);
});

test("M8 in the plant: compressor CP3's isentropic outlet at 7000 kPa is found past the two liquids at 300 K", () => {
  // CP3's inlet when the plant stopped (CHEPTA's stream at loop iteration 3 of Lab's plant-mhv1, run on this branch),
  // a vapour at 318.15 K and 1698 kPa. The P-S search started at 300 K, where PR + MHV1 predicts two liquids (refused),
  // and stopped there although the outlet is a vapour near 439 K. Decision 2026-12-01-03 made the search step up past the
  // refusal; since proposal 0030 the two liquids at 300 K are a state like any other, below the target, and the search
  // goes on up from there
  const z = [0.97054902062499, 0.007284769161677244, 0.0005757329195382727, 0.015256274148442639, 0.003929788825240608, 0.0024044143201111595];
  const c = ["carbon-dioxide", "hydrogen", "carbon-monoxide", "methanol", "water", "nitrogen"];
  const flowsheet = method => ({
    components: c, thermo: method,
    blocks: [
      { id: "F1", type: "feed", spec: { flow_kmol_h: Object.fromEntries(c.map((id, i) => [id, 100 * z[i]])), T_K: 318.15, P_kPa: 1698 } },
      { id: "CP3", type: "compressor", spec: { P_kPa: 7000 } },
      { id: "P1", type: "product" },
    ],
    streams: [{ id: "S1", from: "F1.out", to: "CP3.in" }, { id: "S2", from: "CP3.out", to: "P1.in" }],
  });
  const r = run({ capability: "solve_flowsheet", input: { flowsheet: flowsheet({ model: "PR", mixing: "MHV1" }) } });
  const p = run({ capability: "solve_flowsheet", input: { flowsheet: flowsheet({ model: "PR" }) } });
  assert.equal(r.outcome, "ok", r.error?.message);
  assert.equal(p.outcome, "ok", p.error?.message);
  assert.equal(r.value.streams.S2.VF, 1);
  assert.ok(r.value.streams.S2.T_K > 400, `${r.value.streams.S2.T_K} K`);
  // PR (k_ij), another method, within a kelvin: the vapour is nearly the same in both
  assert.ok(Math.abs(r.value.streams.S2.T_K - p.value.streams.S2.T_K) < 1, `${r.value.streams.S2.T_K} vs ${p.value.streams.S2.T_K} K`);
});
