// How much work the rating of an exchanger is, counted in flashes, not in seconds, and that its answer depends on nothing but its inputs
// (decision 2026-12-30-10; src/units/heat-exchange.js, ratedDuty). Before that decision the first case took 690 flashes and the two exchangers of the recycle 3725.
// Method (docs/METHOD_SELECTION.md): ethanol + water, polar liquids at low pressure: NRTL with an ideal-gas vapour.
import { test } from "node:test";
import assert from "node:assert/strict";
import { system, stream, exchangerArea, exchangerRating, solveFlowsheet } from "../src/index.js";

/** Ethanol + water with its flashes counted. */
const counted = () => {
  const sys = system({ components: ["ethanol", "water"], model: "NRTL" }), flash = sys.flash, n = { flashes: 0 };
  sys.flash = (...a) => { n.flashes++; return flash(...a); };
  return { sys, n };
};
const at = (sys, ethanol, water, spec) => stream(sys, { flow_kmol_h: { ethanol, water }, P_kPa: 101.325, ...spec });
const near = (a, b, rel, what) => assert.ok(Math.abs(a / b - 1) <= rel, `${what}: ${a} against ${b}`);
const STEAM = { utility: { kind: "steam", P_kPa: 300 } };
const TUBES = { film: { cold: { tubeSide: { tubes: { D_i_m: 0.0157, D_o_m: 0.01905, per_pass: 20, passes: 2, length_m: 5 }, dP: "calculated" } }, hot: { h: 1500 }, wall: { k_W_mK: 50 } } };
const CASES = {
  "two liquids": [150, s => ({ hot: { stream: at(s, 5, 95, { T_K: 355 }) }, cold: { stream: at(s, 20, 80, { T_K: 300 }) }, area_m2: 10, U: { value: 500 } })],
  "condensing": [170, s => ({ hot: { stream: at(s, 40, 60, { VF: 1 }) }, cold: { stream: at(s, 40, 460, { T_K: 300 }) }, area_m2: 25, U: { value: 700 } })],
  "boiling": [120, s => ({ hot: STEAM, cold: { stream: at(s, 40, 60, { T_K: 330 }) }, area_m2: 12, U: { value: 900 } })],
  // the hot stream condenses, the cold one boils, and the curves would cross inside if the exchanger were asked for more
  "pinch inside": [700, s => ({ hot: { stream: at(s, 20, 80, { VF: 1, P_kPa: 150 }) }, cold: { stream: at(s, 60, 60, { T_K: 330 }) }, area_m2: 400, U: { value: 900 } })],
  "calculated tubes and pressure drop": [500, s => ({ hot: { stream: at(s, 5, 295, { T_K: 355 }) }, cold: { stream: at(s, 20, 280, { T_K: 300, P_kPa: 400 }) }, U: TUBES })],
};

for (const [name, [most, make]] of Object.entries(CASES)) {
  test(`${name}: few flashes, the area given, and the same duty wherever the search begins`, () => {
    const { sys, n } = counted(), o = make(sys);
    n.flashes = 0;
    const r = exchangerRating(sys, o), used = n.flashes;
    assert.ok(used <= most, `${used} flashes, at most ${most}`);
    // the plain calculation, which knows nothing of the search, gives back the area on the search's zones
    if (o.area_m2 && name !== "pinch inside") near(exchangerArea(sys, { ...o, duty_kW: r.duty_kW, zones: 10 }).area_m2, o.area_m2, 1e-6, "area at the duty found");
    for (const f of [0.5, 0.98, 1.3]) {
      const s = exchangerRating(sys, { ...o, start: { duty_kW: f * r.duty_kW } });
      assert.ok(Math.abs(s.duty_kW - r.duty_kW) <= 2e-7 * r.rating.duty_max_kW, `begun at ${f} times the duty: ${s.duty_kW} against ${r.duty_kW} kW`);
    }
  });
}

test("crossflow close to the jump of its correlation, where three duties need the same area: one answer, wherever the search begins", () => {
  const { sys } = counted();
  const o = { hot: { stream: at(sys, 21.547, 104.684, { T_K: 408.07, P_kPa: 200 }), dP_kPa: 29.577 }, cold: { stream: at(sys, 36.376, 24.274, { T_K: 334.88, P_kPa: 200 }) }, area_m2: 44.95, U: { value: 1200 }, arrangement: "crossflow-unmixed" };
  const r = exchangerRating(sys, o);
  for (const f of [0.99, 1.008]) assert.equal(exchangerRating(sys, { ...o, start: { duty_kW: f * r.duty_kW } }).duty_kW, r.duty_kW);
  near(exchangerArea(sys, { ...o, duty_kW: r.duty_kW, zones: 10 }).area_m2, o.area_m2, 1e-5, "area at the duty found");
});

// feed → X1 (against the drum's liquid) → X2 (against its vapour) → heater → drum without heat: both exchangers rated, a recycle of heat
const plant = (A1, A2, guess) => ({ blocks: [
  { id: "F", type: "feed", spec: { flow_kmol_h: { ethanol: 20, water: 80 }, T_K: 300, P_kPa: 101.325 } },
  { id: "X1", type: "hx", spec: { A_m2: A1, U: { value: 500 } } }, { id: "X2", type: "hx", spec: { A_m2: A2, U: { value: 500 } } },
  { id: "H", type: "heater", spec: { duty_kW: 400 } }, { id: "D", type: "flash", spec: { P_kPa: 101.325, duty_kW: 0 } }, { id: "V", type: "product" }, { id: "L", type: "product" }],
  streams: [{ id: "1", from: "F.out", to: "X1.cold" }, { id: "2", from: "X1.cold", to: "X2.cold" }, { id: "3", from: "X2.cold", to: "H.in" }, { id: "4", from: "H.out", to: "D.in", tear: true, ...(guess ? { guess } : {}) },
    { id: "5", from: "D.liquid", to: "X1.hot" }, { id: "6", from: "X1.hot", to: "L.in" }, { id: "7", from: "D.vapour", to: "X2.hot" }, { id: "8", from: "X2.hot", to: "V.in" }] });

test("two rated exchangers in a recycle: few flashes; from a saved result or from nothing the same plant; nothing passes from one flowsheet to the next", () => {
  const { sys, n } = counted(), pick = r => ({ X1: r.blocks.X1.sizing.duty_kW, X2: r.blocks.X2.sizing.duty_kW, T: Object.values(r.streams).map(s => s.T_K) });
  const first = solveFlowsheet(sys, plant(10, 8)), used = n.flashes, a = pick(first), calls = first.loops[0].iterations + 1;
  assert.ok(used <= 2 * calls * 170, `${used} flashes in ${calls} passes`);
  const s = first.streams["4"], saved = pick(solveFlowsheet(sys, plant(10, 8, { flow_kmol_h: s.flow_kmol_h, T_K: s.T_K, P_kPa: s.P_kPa })));
  near(saved.X1, a.X1, 2e-5, "X1 from the saved result"); near(saved.X2, a.X2, 2e-5, "X2 from the saved result");
  saved.T.forEach((T, i) => assert.ok(Math.abs(T - a.T[i]) < 2e-3, `stream ${i + 1}: ${T} against ${a.T[i]} K`));
  solveFlowsheet(sys, plant(14, 3));   // another plant in between, with the same method
  n.flashes = 0;
  assert.deepEqual(pick(solveFlowsheet(sys, plant(10, 8))), a, "to the last digit the same after another flowsheet");
  assert.equal(n.flashes, used, "and the same work: nothing was kept");
});
