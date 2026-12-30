// The heat capacity of saturated liquid water without the vapour state (decision 2026-12-30-09). The liquid enthalpy of
// water in an activity-coefficient model integrates it, so it is the most used of the steam-table functions.
// (1) It is the same number, to the last bit, as the full saturation state gives (which test/steam.test.js compares
//     with the verification tables of IAPWS R7-97(2012)).
// (2) Its work is counted, not timed: the calls of Math.pow, which take nearly all of its time.
// Method (docs/METHOD_SELECTION.md): ethanol + water at low pressure: NRTL with an ideal-gas vapour.
import { test } from "node:test";
import assert from "node:assert/strict";
import { system, pure } from "../src/index.js";
import { saturationT, saturatedLiquidT, cpSaturatedLiquid } from "../src/thermo/iapws/if97.js";

/** The number of calls of Math.pow while fn runs. */
function powCalls(fn) {
  const pow = Math.pow;
  let n = 0;
  Math.pow = (a, b) => { n++; return pow(a, b); };
  try { fn(); } finally { Math.pow = pow; }
  return n;
}

test("saturated liquid water alone: the same numbers, bit for bit, as the full saturation state", () => {
  const w = pure("water");
  // below 273.15 K the equations are continued (supercooled liquid); above 623.15 K region 3 applies
  for (let T = 243.15; T < 647; T += 0.731) {
    const full = saturationT(T).liquid, alone = saturatedLiquidT(T);
    assert.equal(cpSaturatedLiquid(T), full.cp, `cp at ${T} K`);
    for (const k of ["h", "rho", "s", "cp"]) assert.equal(alone[k], full[k], `${k} at ${T} K`);
    assert.equal(w.property("liquidHeatCapacity", T), w.MW * full.cp, `cp of pure("water") at ${T} K`);
    assert.equal(w.liquidEnthalpy(T), w.saturation(T).hL_J_mol, `h of pure("water") at ${T} K`);
  }
});

test("the liquid enthalpy of an aqueous mixture stays cheap: counted calls of Math.pow, not seconds", () => {
  const n = powCalls(() => cpSaturatedLiquid(350));
  // one per term with a second derivative in temperature, one per new power of the pressure term, and the saturation pressure
  assert.ok(n > 0 && n <= 45, `one heat capacity: ${n} calls (the full saturation state: ${powCalls(() => saturationT(350))})`);
  const sys = system({ components: ["ethanol", "water"], model: "NRTL" });
  sys.enthalpy("liquid", 340, 101.325, [0.3, 0.7]);   // the values made once per system
  const h = powCalls(() => sys.enthalpy("liquid", 360, 101.325, [0.3, 0.7]));
  // 24 heat capacities (three pieces of up to 25 K from 298.15 K, 8 points each) and a few calls of the other models
  assert.ok(h > 0 && h <= 24 * 45 + 200, `one liquid enthalpy at 360 K: ${h} calls`);
});
