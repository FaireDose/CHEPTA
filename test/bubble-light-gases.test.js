/**
 * CHEPTA-Lab's finding T3-1 (decision 2026-12-09-09): the SRK bubble temperature at 250 kPa of a toluene liquid with
 * traces of hydrogen and methane. The method: SRK, as Lab's request (METHOD_SELECTION rule 2, light gases with a
 * hydrocarbon liquid: a cubic equation of state with k_ij); Peng-Robinson for the same cases, as the same rule allows it
 * and the code is shared (src/equilibrium/phi-phi.js).
 *
 * The expected values come from validation/python/reference_bubble_light_gases.py (the open thermo library's SRKMIX and
 * PRMIX, CHEPTA's constants and k_ij; hydrogen + benzene has no k_ij in CHEPTA, so 0 there as in the engine), stored in
 * validation/fixtures/bubble-light-gases.json. On SRK, with the k_ij Lab ran on 0.6.4 (hydrogen + toluene: ChemSep's 0.39),
 * the request has no bubble temperature at 250 kPa: its bubble pressure is above 250 kPa at every temperature, with a
 * minimum of 252.40 kPa near 278.95 K. The refusal must say so, not call the state critical.
 *
 * Since 2026-12-11 CHEPTA's SRK hydrogen + toluene k_ij is 1.4081 - 300.46 / T (finding T3-2,
 * docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md), with which the request had a bubble point at 250 kPa, 287.22 K,
 * until 2026-12-12; since then the k_ij is held below its data after a smooth join over 10 K (decision 2026-12-12-01),
 * and the request's bubble point on SRK is 283.83 K, inside the join.
 * Lab's cases therefore give the hydrogen + toluene k_ij Lab ran explicitly (SRK ChemSep's 0.39, PR #13's 0.3989; LAB_KIJ,
 * as the user's own pairs), as the reference does (its LAB_0_6_4), so the refusal tests keep testing the refusal Lab met.
 * (With PR's new a + b / T, continued far below its data at 293 K, the H2 0.3 control would find a "bubble point" at 112 K,
 * below toluene's melting point: an extrapolation, not a result.) "The request on CHEPTA's sets as they are" tests the new
 * outcome against the reference's request_now.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "../src/api/dispatcher.js";
import { system, pure } from "../src/index.js";
import { brent } from "../src/util/solve.js";

const REF = JSON.parse(readFileSync(new URL("../validation/fixtures/bubble-light-gases.json", import.meta.url)));
const load = name => JSON.parse(readFileSync(new URL(`../validation/data/lab-t3-1-bubble-light-gases/${name}.request.json`, import.meta.url)));
const P = 250;
// the hydrogen + toluene k_ij Lab ran on 0.6.4 (SRK: ChemSep's 0.39; PR: the fit of #13), given as the user's own pair
const LAB_KIJ = { pairs: { "hydrogen+toluene": { SRK: { kij: 0.39 }, PR: { kij: 0.3989 },
  source: { name: "CHEPTA's k_ij before 2026-12-11, as Lab ran them on 0.6.4 (docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md)" } } } };
const labRequest = name => ({ ...load(name), input: { ...load(name).input, user_data: LAB_KIJ } });

const systems = new Map();
const sysFor = (model, ids) => {
  const key = `${model}:${ids.join(",")}`;
  if (!systems.has(key)) systems.set(key, system({ components: ids, model, userData: LAB_KIJ }));
  return systems.get(key);
};

test("T3-1: Lab's request on SRK is refused as a liquid with no bubble temperature at 250 kPa, with its least bubble pressure, not as a critical state", () => {
  const r = run(labRequest("t3-1-h2-ch4-toluene-250kPa"));
  assert.equal(r.outcome, "not_converged");
  assert.equal(r.error.code, "NO_CONVERGENCE");
  const m = r.error.message;
  assert.match(m, /^Feed F: SRK bubble temperature at P = 250 kPa: this liquid has no bubble temperature at 250 kPa: it releases vapour at every temperature searched/);
  assert.match(m, /its SRK bubble pressure has a minimum of 252\.40 kPa near 278\.9\d K, above 250 kPa/);
  assert.match(m, /Hydrogen \(x = 0\.000212, Tc = 33\.1443 K\) and Methane \(x = 0\.00395, Tc = 190\.564 K\)/);
  // the working alternative, with numbers (the maintainer, 2026-12-09: "you want to boil, make it boil")
  assert.match(m, /To make it boil, specify its temperature and VF = 0 instead of the pressure \(T_K and VF, without P_kPa\): that gives its bubble pressure at that temperature, 252\.40 kPa at 278\.9\d K and more at any other \(VF = 1 gives the dew pressure\)/);
  assert.match(m, /Or give a pressure above 252\.40 kPa/);
  assert.doesNotMatch(m, /critical region/);
  // the least bubble pressure and its temperature, as the independent reference
  const ref = REF.cases.find(c => c.model === "SRK" && c.name === "request");
  assert.deepEqual(ref.bubble_T_roots_K, []);
  const sys = sysFor("SRK", ["hydrogen", "methane", "toluene"]);
  let e;
  try { sys.bubbleT(ref.z, P); } catch (err) { e = err; }
  assert.ok(e, "SRK bubble temperature should be refused");
  assert.equal(e.details.reason, "bubble_pressure_above_P");
  assert.ok(Math.abs(e.details.min_bubble_P_kPa - ref.min_bubble_P_kPa) < 1e-4, `${e.details.min_bubble_P_kPa} against ${ref.min_bubble_P_kPa}`);
  assert.ok(Math.abs(e.details.at_T_K - ref.min_bubble_P_at_K) < 0.05, `${e.details.at_T_K} against ${ref.min_bubble_P_at_K}`);
  // the engine's bubble pressure at the reference's temperature of the minimum
  assert.ok(Math.abs(sys.bubbleP(ref.z, ref.min_bubble_P_at_K).P - ref.min_bubble_P_kPa) < 1e-4);
});

test("T3-1: Lab's six controls and the request, on SRK and Peng-Robinson, as the independent reference", () => {
  assert.equal(REF.cases.length, 14);
  for (const c of REF.cases) {
    const ids = Object.keys(c.flows_kmol_h);
    const sys = sysFor(c.model, ids);
    const label = `${c.model} ${c.name}`;
    if (c.bubble_T_K != null) {
      // with two roots (the bubble pressure has a minimum), the upper one: the bubble point a liquid reaches on heating
      const r = sys.bubbleT(c.z, P);
      assert.ok(Math.abs(r.T - c.bubble_T_K) < 1e-5, `${label}: ${r.T} against ${c.bubble_T_K}`);
      if (c.model === "SRK") assert.equal(c.lab_0_6_4, "ok", label);
    } else {
      // no root: the reference finds no sign change from 150 to 600 K, and its least bubble pressure is above 250 kPa
      assert.ok(c.min_bubble_P_kPa > P && !c.min_at_bound, label);
      assert.throws(() => sys.bubbleT(c.z, P), e => {
        assert.equal(e.details?.reason, "bubble_pressure_above_P", `${label}: ${e.message}`);
        assert.ok(Math.abs(e.details.min_bubble_P_kPa - c.min_bubble_P_kPa) < 1e-4 * c.min_bubble_P_kPa, `${label}: ${e.details.min_bubble_P_kPa} against ${c.min_bubble_P_kPa}`);
        assert.doesNotMatch(e.message, /critical region/);
        return true;
      });
      if (c.model === "SRK") assert.equal(c.lab_0_6_4, "fails", label);
    }
  }
  // the knife edge, said plainly: the request has a bubble point on PR (least bubble pressure 239.67 kPa), not on SRK
  // (252.40 kPa); with benzene added, SRK misses 250 kPa by 0.73 kPa (0.68 kPa before 2026-12-12, when hydrogen +
  // benzene's k_ij = a + b / T was continued below its data at 303.15 K; since then it is held there after a smooth
  // join, decision 2026-12-12-01)
  assert.ok(REF.cases.find(c => c.model === "PR" && c.name === "request").bubble_T_K > 300);
});

test("T3-1: the same feed's dew temperature and bubble and dew pressures are found, on SRK and PR", () => {
  const ref = REF.cases.find(c => c.model === "SRK" && c.name === "request");
  for (const model of ["SRK", "PR"]) {
    const sys = sysFor(model, ["hydrogen", "methane", "toluene"]);
    const d = sys.dewT(ref.z, P);
    assert.ok(d.T > 410 && d.T < 420, `${model} dew T ${d.T}`);
    // at the dew temperature the dew pressure is 250 kPa again
    assert.ok(Math.abs(sys.dewP(ref.z, d.T).P - P) < 1e-6 * P);
  }
  // with the k_ij Lab ran, SRK's bubble pressure at 300 K is above 250 kPa (no bubble point there), PR's below it
  assert.ok(sysFor("SRK", ["hydrogen", "methane", "toluene"]).bubbleP(ref.z, 300).P > P);
  assert.ok(sysFor("PR", ["hydrogen", "methane", "toluene"]).bubbleP(ref.z, 300).P < P);
});

test("T3-1: a column fed by this liquid stops at the feed, with the same reason", () => {
  const r = run(labRequest("t3-1-column-feed"));
  assert.equal(r.outcome, "not_converged");
  assert.match(r.error.message, /^Feed F: SRK bubble temperature at P = 250 kPa: this liquid has no bubble temperature at 250 kPa/);
  assert.doesNotMatch(r.error.message, /critical region/);
});

test("T3-1 sanity: toluene's boiling point at 250 kPa from its vapour-pressure record, and the mixtures' bubble points below it", () => {
  const tol = pure("toluene");
  const Tb = brent(T => tol.saturation(T).P_kPa - P, 380, 460, { xtol: 1e-9 });
  assert.ok(Math.abs(Tb - REF.toluene_250kPa.record_T_K) < 1e-6, `${Tb} against ${REF.toluene_250kPa.record_T_K}`);
  for (const model of ["SRK", "PR"]) {
    // pure toluene on the equation of state, as the reference, and within 0.3 K of the record
    const Teos = sysFor(model, ["toluene"]).boilingPoints(P)[0];
    assert.ok(Math.abs(Teos - REF.toluene_250kPa[`${model}_T_K`]) < 1e-5, `${model} ${Teos}`);
    assert.ok(Math.abs(Teos - Tb) < 0.3, `${model} ${Teos} against the record ${Tb}`);
  }
  // dissolved gases and a little benzene only lower the bubble point of toluene
  for (const c of REF.cases.filter(c => c.bubble_T_K != null)) assert.ok(c.bubble_T_K < Tb, `${c.model} ${c.name}`);
});

// "Make it boil" (the maintainer, 2026-12-09): the same liquid specified by its temperature and vapour fraction, without
// the pressure. The feed and the flash drum already take T_K + VF (the pressure is the answer); these tests prove it on
// Lab's liquid with SRK, against the reference (Brent on ln P for VF 0 and 1, thermo's FlashVL for VF 0, 0.5 and 1).
const withTVF = (T, VF) => {
  const r = load("t3-1-h2-ch4-toluene-250kPa");
  const spec = r.input.flowsheet.blocks[0].spec;
  delete spec.P_kPa;
  Object.assign(spec, { T_K: T, VF });
  return r;
};

test("T3-1, make it boil: Lab's feed at T and VF = 0 gives its bubble pressure, at VF = 1 its dew pressure, as the reference", () => {
  assert.equal(REF.request_T_VF.length, 3);
  for (const row of REF.request_T_VF) {
    for (const [VF, Pref] of [[0, row.bubble_P_kPa], [1, row.dew_P_kPa]]) {
      const r = run(withTVF(row.T_K, VF));
      assert.equal(r.outcome, "ok", r.error?.message);
      const s = r.value.streams.s;
      assert.equal(s.T_K, row.T_K);
      assert.ok(Math.abs(s.VF - VF) < 1e-9, `VF ${s.VF}`);
      assert.ok(Math.abs(s.P_kPa - Pref) < 1e-8 * Pref, `${row.T_K} K, VF ${VF}: ${s.P_kPa} against ${Pref}`);
      // thermo's own flash at (T, VF) agrees
      assert.ok(Math.abs(s.P_kPa - row.thermo_flash_kPa[String(VF)]) < 1e-8 * Pref);
    }
  }
  // with CHEPTA's sets as they are (SRK hydrogen + toluene 1.4081 - 300.46 / T since 2026-12-11; since 2026-12-12 held
  // below its data at 293 K after a smooth join over 10 K, decision 2026-12-12-01), the bubble pressure at 278.95 K is
  // 249.69 kPa, as the reference (which joins and holds k_ij the same way): just below 250 kPa, so the liquid boils at
  // 250 kPa (at 283.83 K, the next test). With k_ij continued as a + b / T below 293 K it was 246.12 kPa.
  const low = run(withTVF(278.95, 0)).value.streams.s;
  assert.ok(low.P_kPa < 250 && Math.abs(low.P_kPa - REF.request_T_VF[0].bubble_P_kPa) < 1e-3, `${low.P_kPa} against ${REF.request_T_VF[0].bubble_P_kPa}`);
  // with the k_ij Lab ran (ChemSep's 0.39), it is the least bubble pressure of the refusal: above 250 kPa
  const r = withTVF(278.95, 0);
  r.input.user_data = LAB_KIJ;
  const lab = run(r).value.streams.s;
  const ref = REF.cases.find(c => c.model === "SRK" && c.name === "request");
  assert.ok(lab.P_kPa > 250 && Math.abs(lab.P_kPa - ref.min_bubble_P_kPa) < 1e-3, `${lab.P_kPa} against ${ref.min_bubble_P_kPa}`);
});

test("T3-1 with T3-2's k_ij held outside its data after a smooth join: the request on CHEPTA's sets as they are, as the reference", () => {
  // SRK hydrogen + toluene 1.4081 - 300.46 / T and PR 0.9388 - 156.05 / T since 2026-12-11 (docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md);
  // since 2026-12-12 held below 293 K after a smooth join over 10 K (docs/decisions/2026-12-12-01-kij-hold-at-range-end.md).
  // From 2026-12-11 to 2026-12-12 (k_ij continued below 293 K) SRK had one bubble point at 250 kPa, 287.22 K. Now the
  // reference finds two roots on each model, and the bubble point a liquid reaches on heating is the upper one: SRK
  // 283.83 K (inside the join, a knife edge: the least bubble pressure is just below 250 kPa), PR 306.93 K (unchanged).
  assert.equal(REF.request_now.length, 2);
  for (const ref of REF.request_now) {
    assert.equal(ref.bubble_T_roots_K.length, 2, ref.model);
    assert.equal(ref.bubble_T_K, ref.bubble_T_roots_K[1], ref.model);
    const sys = system({ components: ["hydrogen", "methane", "toluene"], model: ref.model });
    const z = REF.cases.find(c => c.model === ref.model && c.name === "request").z;
    assert.ok(Math.abs(sys.bubbleT(z, P).T - ref.bubble_T_K) < 1e-5, `${ref.model}: ${sys.bubbleT(z, P).T} against ${ref.bubble_T_K}`);
  }
  // Lab's request as written (no sets given, SRK) solves, at the reference's upper root
  const r = run(load("t3-1-h2-ch4-toluene-250kPa"));
  assert.equal(r.outcome, "ok", r.error?.message);
  assert.ok(Math.abs(r.value.streams.s.T_K - REF.request_now.find(q => q.model === "SRK").bubble_T_K) < 1e-5, `${r.value.streams.s.T_K}`);
});

test("T3-1, make it boil: a flash drum at T and VF (0, 0.5, 1) on the same liquid gives the reference's pressure", () => {
  const row = REF.request_T_VF.find(q => q.T_K === 300);
  for (const VF of [0, 0.5, 1]) {
    const r = run({ capability: "solve_flowsheet", input: { flowsheet: {
      components: ["hydrogen", "methane", "toluene"], thermo: { model: "SRK" },
      blocks: [
        { id: "F", type: "feed", spec: { flow_kmol_h: { hydrogen: 0.03, methane: 0.559, toluene: 140.9 }, T_K: 300, P_kPa: 300 } },
        { id: "V1", type: "flash", spec: { T_K: 300, VF } },
        { id: "PV", type: "product", spec: {} }, { id: "PL", type: "product", spec: {} }],
      streams: [{ id: "f", from: "F.out", to: "V1.in" }, { id: "v", from: "V1.vapour", to: "PV.in" }, { id: "l", from: "V1.liquid", to: "PL.in" }] } } });
    assert.equal(r.outcome, "ok", r.error?.message);
    const Pref = row.thermo_flash_kPa[String(VF)];
    assert.equal(typeof Pref, "number");
    const P = r.value.blocks.V1.state.P_kPa;
    assert.ok(Math.abs(P - Pref) < 1e-8 * Pref, `VF ${VF}: ${P} against ${Pref}`);
    const v = r.value.streams.v.F_kmol_h, l = r.value.streams.l.F_kmol_h;
    assert.ok(Math.abs(v / (v + l) - VF) < 1e-8, `VF ${VF}: vapour ${v}, liquid ${l}`);
  }
});
