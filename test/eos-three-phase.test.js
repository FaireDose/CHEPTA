// Vapour + two liquids, and two liquids, with an equation of state (proposal 0030; src/equilibrium/flash.js tpEos,
// settle, threeEos, eosCore, eosThreePoint; decision docs/decisions/2026-12-02-06-eos-three-phase-flash.md), against the
// independent reference validation/python/reference_eos_three_phase.py (the Gibbs minimum over three phases with the
// Python cubic, thermo's FlashVLN for the classical rule, the binary three-phase points and the first bubbles by root;
// validation/data/eos/three_phase_check.json) and against open measured data.
//
// Methods (docs/METHOD_SELECTION.md): PR + gE (MHV1) for CO2 + water and for water + ethanol + cyclohexane (a gas with a
// polar liquid, and water with a hydrocarbon: the gE rule with NRTL pairs fitted to liquid-liquid data, rule 7 and
// proposal 0030, decision 1). PR and SRK with k_ij = 0 for water + n-hexane + methane ON PURPOSE: a code-path case of
// the classical rule, which CHEPTA has no water + hydrocarbon k_ij for, checked against thermo's FlashVLN on the same
// constants; its numbers are not claimed to be accurate (the result warns). PR with the fitted k_ij for CO2 + water,
// Lab's control method, to record its deviation from the measured solubilities.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { system } from "../src/index.js";
import { run } from "../src/api/dispatcher.js";

const json = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url)));
const ref = json("validation/data/eos/three_phase_check.json").points;
const king = json("validation/data/eos/king1992_carbon-dioxide_water_lle_298K.json");
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (tol ${tol})`);
/** The engine's phases against the reference's, phase by phase in the same order (vapour first, then liquid 1, 2). */
function samePhases(r, R, tol, what) {
  assert.deepEqual(r.phases.map(p => p.name), R.map(p => p.name), `${what}: the phases`);
  r.phases.forEach((p, k) => {
    assert.equal(p.type, R[k].type, `${what}: ${p.name} type`);
    close(p.fraction, R[k].fraction, tol, `${what}: ${p.name} fraction`);
    p.composition.forEach((v, i) => close(v, R[k].composition[i], tol, `${what}: ${p.name} x[${i}]`));
  });
}

test("water + n-hexane + methane, PR and SRK with k_ij = 0 (a code path of the classical rule): vapour + two liquids, as thermo's FlashVLN and the Gibbs minimum, with the classical rule's warning", () => {
  for (const R of ref.filter(p => p.case === "water + n-hexane + methane")) {
    const s = system({ components: R.ids, model: R.model, kij: R.ids.map(() => R.ids.map(() => 0)) });
    const r = s.flash({ z: R.z, T: R.T_K, P: R.P_kPa });
    const what = `${R.model} at ${R.T_K} K, ${R.P_kPa} kPa`;
    // the Gibbs minimum of the reference (its ln phi by numerical derivatives: 5e-6)
    samePhases(r, R.phases, 5e-6, what);
    // thermo's FlashVLN (its own tolerances, 1e-6), matched by composition
    for (const p of r.phases) {
      const t = R.thermo_FlashVLN.reduce((a, q) => (Math.abs(q.composition[0] - p.composition[0]) + Math.abs(q.composition[2] - p.composition[2]) < Math.abs(a.composition[0] - p.composition[0]) + Math.abs(a.composition[2] - p.composition[2]) ? q : a));
      close(p.fraction, t.fraction, 2e-6, `${what}: ${p.name} vs thermo`);
      p.composition.forEach((v, i) => close(v, t.composition[i], 2e-6, `${what}: ${p.name} x[${i}] vs thermo`));
    }
    // liquid 1 is the lighter: n-hexane-rich; liquid 2 water-rich
    assert.deepEqual(r.phases.map(p => p.label ?? null), [null, "n-Hexane-rich", "Water-rich"]);
    assert.ok(r.warnings.some(w => /classical mixing rule \(k_ij\) predicts two liquids here/.test(w)), `${what}: the classical rule's warning`);
  }
});

test("CO2 + water at 25 degC, 65.9-76.0 bar: two liquids (liquid 1 CO2-rich, liquid 2 water-rich, no vapour), as the Gibbs minimum, on PR + MHV1 and on PR (k_ij)", () => {
  for (const R of ref.filter(p => p.case === "CO2 + water")) {
    const s = system({ components: R.ids, model: "PR", ...(R.mixing ? { mixing: R.mixing } : {}) });
    const r = s.flash({ z: R.z, T: R.T_K, P: R.P_kPa });
    const what = `PR${R.mixing ? " + MHV1" : " (k_ij)"} at ${R.P_kPa} kPa`;
    samePhases(r, R.phases, 2e-6, what);
    assert.equal(r.VF, 0);
    assert.deepEqual(r.phases.map(p => p.label), ["Carbon dioxide-rich", "Water-rich"]);
    assert.equal(r.warnings.some(w => /classical mixing rule/.test(w)), !R.mixing, `${what}: the classical rule's warning only without MHV1`);
  }
});

test("CO2 + water at 25 degC on PR (k_ij), Lab's control method, against King et al. (1992): CO2 in water within 2 %, but about 7-8 times too much water in liquid CO2 (recorded, not tuned)", () => {
  // King et al. (1992), printed by Spycher et al. (2003), Appendix A: water in liquid CO2 3.00-3.09 per mil at 65.9-76.0
  // bar, CO2 in water 2.445 % at 76.0 bar. PR with the k_ij = a + b / T fitted to vapour-liquid data (Bermejo et al. 2005
  // and others) gives 2.06-2.41 % water in liquid CO2: the classical rule does not describe the CO2-rich liquid (the
  // warning says so); PR + MHV1 gives 0.23-0.25 % (test/mhv1-flash-m7-m8.test.js)
  const s = system({ components: ["carbon-dioxide", "water"], model: "PR" });
  for (const [, Pbar, yPermil, xPct] of king.rows) {
    const P = Math.round(Pbar * 100);
    const r = s.flash({ z: [0.5, 0.5], T: 298.15, P });
    const [co2Rich, waterRich] = r.phases;
    const ratio = co2Rich.composition[1] / (yPermil / 1000);
    assert.ok(ratio > 6 && ratio < 9, `water in liquid CO2 at ${P} kPa: ${co2Rich.composition[1]} vs ${yPermil / 1000} measured (x ${ratio.toFixed(2)})`);
    if (xPct !== null) close(waterRich.composition[0] / (xPct / 100), 1, 0.02, `CO2 in water at ${P} kPa against the measured`);
  }
});

test("CHEPTA-Lab's CP3 feed at 300 K and 7000 kPa on PR + MHV1: the Gibbs minimum over three phases is the two liquids, no vapour", () => {
  const R = ref.find(p => p.case === "CHEPTA-Lab CP3");
  const s = system({ components: R.ids, model: "PR", mixing: "MHV1" });
  samePhases(s.flash({ z: R.z, T: R.T_K, P: R.P_kPa }), R.phases, 1e-6, "CP3");
});

test("CO2 + water at 6000 kPa on PR + MHV1: vapour + two liquids at one temperature (a binary); P-VF, P-H and P-S find that three-phase point exactly", () => {
  const R = ref.find(p => p.case === "CO2 + water three-phase point");
  const s = system({ components: R.ids, model: "PR", mixing: "MHV1" });
  const z = [0.5, 0.5];
  const r = s.flash({ z, P: R.P_kPa, VF: 0.3 });
  close(r.T, R.T_K, 1e-6, "T3 (P-VF 0.3)");
  assert.deepEqual(r.phases.map(p => p.name), ["vapour", "liquid 1", "liquid 2"]);
  // the vapour, liquid 1 (CO2-rich) and liquid 2 (water-rich) at the point, as the reference's [L1, L2, V] of CO2
  close(r.phases[0].composition[0], R.x_0[2], 1e-6, "the vapour");
  close(r.phases[1].composition[0], R.x_0[0], 1e-6, "liquid 1");
  close(r.phases[2].composition[0], R.x_0[1], 1e-6, "liquid 2");
  close(r.VF, 0.3, 1e-12, "VF");
  // the same state from its enthalpy and from its entropy
  const rs = s.flash({ z, P: R.P_kPa, VF: 0.3 }, { entropy: true });
  const h = s.flash({ z, P: R.P_kPa, H: r.H_J_mol });
  close(h.T, R.T_K, 1e-6, "T3 (P-H)");
  close(h.VF, 0.3, 1e-6, "VF of the P-H flash");
  const sf = s.flash({ z, P: R.P_kPa, S: rs.S_J_molK });
  close(sf.T, R.T_K, 1e-6, "T3 (P-S)");
  close(sf.VF, 0.3, 1e-6, "VF of the P-S flash");
  // (VF = 0 is not checked here: far below the range of the rule's CO2 + water NRTL parameters, 273-398 K, the
  // extrapolated model has a single-liquid bubble point near 210 K, which the vapour-fraction flash finds first; the
  // first bubble of two liquids is checked on water + cyclohexane below)
});

test("water + cyclohexane at 101.325 kPa on PR + MHV1: the three-phase temperature as the reference's, and 0.2 K from the measured heteroazeotrope (69.8 degC)", () => {
  const R = ref.find(p => p.case === "water + cyclohexane three-phase point");
  const s = system({ components: R.ids, model: "PR", mixing: "MHV1" });
  for (const VF of [0, 0.2]) {
    const r = s.flash({ z: [0.5, 0.5], P: R.P_kPa, VF });
    close(r.T, R.T_K, 1e-6, `T3 (P-VF ${VF})`);
  }
  // measured: 69.8 degC, a secondary compilation of the CRC Handbook (1962) (validation/data/water_cyclohexane_azeotrope_101kPa.json)
  close(R.T_K, R.measured_T_K, 0.5, "against the measured heteroazeotrope");
});

test("water + ethanol + cyclohexane at 101.325 kPa on PR + MHV1: T-P flashes and the first bubble of Gomis et al. (2005)'s two liquids, as the reference's; 1.7-4.5 K above the measured", () => {
  const s = system({ components: ["water", "ethanol", "cyclohexane"], model: "PR", mixing: "MHV1" });
  for (const R of ref.filter(p => p.case === "water + ethanol + cyclohexane")) samePhases(s.flash({ z: R.z, T: R.T_K, P: R.P_kPa }), R.phases, 1e-6, `${R.T_K} K`);
  const lines = ref.filter(p => p.case === "Gomis 2005 first bubble");
  assert.ok(lines.length >= 10, `${lines.length} lines in the reference`);
  for (const R of lines) {
    const r = s.flash({ z: R.z, P: R.P_kPa, VF: 0 });
    close(r.T, R.T_K, 1e-5, `line ${R.line}: the first bubble`);
    assert.deepEqual(r.phases.filter(p => p.fraction > 1e-6).map(p => p.name), ["liquid 1", "liquid 2"]);   // at the first bubble: a vapour of 0 within the search's tolerance
    r.incipient.composition.forEach((v, i) => close(v, R.y[i], 1e-5, `line ${R.line}: the first bubble's vapour x[${i}]`));
    // against the measured three-phase temperature: recorded, not tuned (the NRTL pairs inside the rule were fitted to
    // two-liquid data, not to these vapours)
    const dT = r.T - R.measured_T_K;
    assert.ok(dT > 1 && dT < 4.5, `line ${R.line}: ${r.T.toFixed(2)} K vs ${R.measured_T_K} K measured`);
  }
});

test("the phase identification parameter of the cubic, as the reference's numerical derivatives", () => {
  for (const R of ref.filter(p => p.phases && p.case !== "CHEPTA-Lab CP3")) {
    const s = system({ components: R.ids, model: R.model, ...(R.mixing ? { mixing: R.mixing } : {}), ...(R.kij_zero ? { kij: R.ids.map(() => R.ids.map(() => 0)) } : {}) });
    for (const p of R.phases) {
      const st = s.eos.state(R.T_K, R.P_kPa, p.composition, p.type);
      close(st.pip, p.pip, 1e-3 * Math.abs(p.pip), `${R.case} at ${R.T_K} K: ${p.name}'s PIP`);
    }
  }
});

test("a flash drum with its liquid2 outlet on PR + MHV1: liquid 1 by the liquid port, liquid 2 by liquid2, balanced", () => {
  const ids = ["carbon-dioxide", "water"];
  const r = run({ capability: "solve_flowsheet", input: { flowsheet: {
    components: ids, thermo: { model: "PR", mixing: "MHV1" },
    blocks: [{ id: "F", type: "feed", spec: { flow_kmol_h: { "carbon-dioxide": 50, water: 50 }, T_K: 298.15, P_kPa: 7090 } },
      { id: "D", type: "flash", spec: { T_K: 298.15, P_kPa: 7090 } },
      { id: "P1", type: "product" }, { id: "P2", type: "product" }, { id: "P3", type: "product" }],
    streams: [{ id: "S1", from: "F.out", to: "D.in" }, { id: "V", from: "D.vapour", to: "P1.in" },
      { id: "L1", from: "D.liquid", to: "P2.in" }, { id: "L2", from: "D.liquid2", to: "P3.in" }] } } });
  assert.equal(r.outcome, "ok", r.error?.message);
  const st = r.value.streams;
  assert.ok(!(st.V.F_kmol_h > 0), "no vapour");
  assert.ok(st.L1.z[0] > 0.99 && st.L2.z[1] > 0.97, "liquid 1 CO2-rich, liquid 2 water-rich");
  for (const id of ids) close(st.L1.flow_kmol_h[id] + st.L2.flow_kmol_h[id], 50, 1e-8, `balance of ${id}`);
});
