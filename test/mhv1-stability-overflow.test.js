// The tangent-plane stability test refuses, with OUT_OF_RANGE, a state where a trial phase's mole numbers overflow,
// and the PS flash then drops its bubble-point start (decision 2026-12-02-03; src/equilibrium/eos-stability.js).
//
// The state is CHEPTA-Lab's methanol plant on PR + MHV1 (cases/methanol-co2-campos-2022, plant-mhv1.request.json):
// the inlet of compressor CP1 in the recycle loop's pass where it stopped, a 97.5 % CO2 gas at 298.56 K and 100 kPa,
// compressed to 412 kPa. PR + MHV1 is the method of that plant, chosen here on purpose to reproduce it. Its isentropic
// flash tested a "bubble point" at 92.46 K, where a trial phase overflowed to NaN and the equation of state refused
// "Mole fractions must be non-negative" (BAD_INPUT); direct substitution stopped there too, so it was not the loop.
//
// Independent check: CoolProp 8.1.0 (Span-Wagner for CO2), run 2026-12-02: pure CO2 from 298.55656 K and 100 kPa,
// isentropic to 412 kPa, gives 403.546 K. The gas is 97.5 % CO2, so its outlet temperature lies within a few kelvin.
import { test } from "node:test";
import assert from "node:assert/strict";
import { system } from "../src/index.js";
import { stream } from "../src/stream/stream.js";
import { tpdStability } from "../src/equilibrium/eos-stability.js";

const sys = system({ components: ["carbon-dioxide", "hydrogen", "carbon-monoxide", "methanol", "water", "nitrogen"], model: "PR", mixing: "MHV1" });
const flows = [5026.191648031567, 39.316587354634684, 1.923463117920595, 49.15606736137397, 31.072686396230328, 9.359955506804665];
const T1 = 298.55655778617046, P1 = 100, P2 = 412;

test("a trial phase that overflows makes the stability test refuse with OUT_OF_RANGE, not a NaN composition", () => {
  const F = flows.reduce((a, b) => a + b, 0), z = flows.map(v => v / F);
  assert.throws(() => tpdStability(sys.eos, 92.46161138752319, P2, z, "liquid"), e => {
    assert.equal(e.code, "OUT_OF_RANGE");
    assert.match(e.message, /Phase stability \(tangent plane\) at 92\.4616 K and 412 kPa: a trial phase's mole numbers overflowed/);
    return true;
  });
});

test("CP1's isentropic flash on PR + MHV1 now gives the outlet, close to CoolProp's pure CO2", () => {
  const s = stream(sys, { flow_kmol_h: flows, T_K: T1, P_kPa: P1 });
  assert.equal(s.VF, 1);
  let s1 = 0;
  for (const p of s.phases) s1 += p.fraction * sys.phase(p.type, s.T_K, s.P_kPa, p.composition, { entropy: true }).s_J_molK;
  const out = sys.flash({ z: s.z, P: P2, S: s1 });
  const T2 = out.T_K ?? out.T;
  assert.ok(Math.abs(T2 - 403.546) < 3, `T2 ${T2} K; CoolProp's pure CO2 403.546 K`);
  // a gas: the outlet is one vapour phase
  assert.ok(out.phases.every(p => p.type === "vapour"), JSON.stringify(out.phases.map(p => p.type)));
});
