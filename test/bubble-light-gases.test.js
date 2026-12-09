/**
 * CHEPTA-Lab's finding T3-1 (decision 2026-12-09-09): the SRK bubble temperature at 250 kPa of a toluene liquid with
 * traces of hydrogen and methane. The method: SRK, as Lab's request (METHOD_SELECTION rule 2, light gases with a
 * hydrocarbon liquid: a cubic equation of state with k_ij); Peng-Robinson for the same cases, as the same rule allows it
 * and the code is shared (src/equilibrium/phi-phi.js).
 *
 * The expected values come from validation/python/reference_bubble_light_gases.py (the open thermo library's SRKMIX and
 * PRMIX, CHEPTA's constants and k_ij; hydrogen + benzene has no k_ij in CHEPTA, so 0 there as in the engine), stored in
 * validation/fixtures/bubble-light-gases.json. On SRK the request has no bubble temperature at 250 kPa: its bubble
 * pressure is above 250 kPa at every temperature, with a minimum of 252.40 kPa near 278.95 K. The refusal must say so,
 * not call the state critical.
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

const systems = new Map();
const sysFor = (model, ids) => {
  const key = `${model}:${ids.join(",")}`;
  if (!systems.has(key)) systems.set(key, system({ components: ids, model }));
  return systems.get(key);
};

test("T3-1: Lab's request on SRK is refused as a liquid with no bubble temperature at 250 kPa, with its least bubble pressure, not as a critical state", () => {
  const r = run(load("t3-1-h2-ch4-toluene-250kPa"));
  assert.equal(r.outcome, "not_converged");
  assert.equal(r.error.code, "NO_CONVERGENCE");
  const m = r.error.message;
  assert.match(m, /^Feed F: SRK bubble temperature at P = 250 kPa: this liquid has no bubble temperature at 250 kPa: it releases vapour at every temperature searched/);
  assert.match(m, /its SRK bubble pressure has a minimum of 252\.40 kPa near 27[89]\.\d K, above 250 kPa/);
  assert.match(m, /Hydrogen \(x = 0\.000212, Tc = 33\.1443 K\) and Methane \(x = 0\.00395, Tc = 190\.564 K\)/);
  assert.match(m, /give a higher pressure \(above 252\.40 kPa\)/);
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
  // (252.40 kPa); with benzene added, SRK misses 250 kPa by 0.51 kPa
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
  // SRK's bubble pressure at 300 K is above 250 kPa (no bubble point there), PR's below it
  assert.ok(sysFor("SRK", ["hydrogen", "methane", "toluene"]).bubbleP(ref.z, 300).P > P);
  assert.ok(sysFor("PR", ["hydrogen", "methane", "toluene"]).bubbleP(ref.z, 300).P < P);
});

test("T3-1: a column fed by this liquid stops at the feed, with the same reason", () => {
  const r = run(load("t3-1-column-feed"));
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
