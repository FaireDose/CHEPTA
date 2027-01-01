// The duty predictor of a minimum approach (decision 2026-12-01-01; src/units/heat-exchange.js, approachDutyGuess):
// the two-stream form of the composite-curve construction, checked by the full-zone profile, with the search of
// 0.6.3 as its fallback. Every case is compared with the search alone (the internal option predictor: false of exchangerApproach; the flowsheet has no switch since
// 2026-12-02), which is the path of 0.6.3; the analytical cases also with the closed form C_min (ΔT_inlets − ΔT).
// Methods (docs/METHOD_SELECTION.md): water alone, a pure liquid or steam at 300 kPa: an activity model reduces to its
// vapour pressure (NRTL, ideal-gas vapour); n-butane alone, a hydrocarbon at 300-1500 kPa: Peng-Robinson (the CoolProp
// case of test/heat-exchange.test.js); the Lab request keeps Lab's own method (Peng-Robinson, as in heat-exchange.test.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { system, stream } from "../src/index.js";
import { exchangerArea, exchangerApproach, approachDutyGuess, predictorFallsBack } from "../src/units/heat-exchange.js";
import { fail, failRange } from "../src/util/errors.js";
import { collectExtrapolations, withRangePolicy } from "../src/util/ranges.js";
import { solveFlowsheet } from "../src/flowsheet/flowsheet.js";
import { run } from "../src/api/dispatcher.js";
import { flowsheetRun } from "../src/flowsheet/document.js";

const water = system({ components: ["water"], model: "NRTL" });
const ref = JSON.parse(readFileSync(new URL("../validation/fixtures/heat-exchange.json", import.meta.url)));
const without = hx => { const { approach, ...rest } = hx; return rest; };

/** Both paths on the same exchanger: the predictor's result and the search's, with the notes each one recorded. */
function both(sys, o) {
  const n = collectExtrapolations(() => exchangerApproach(sys, o));
  const s = collectExtrapolations(() => exchangerApproach(sys, { ...o, predictor: false }));
  return { n: n.value, s: s.value, notesN: n.extrapolations, notesS: s.extrapolations };
}
function sameAnswer({ n, s, notesN, notesS }, what, { duty = 1e-4, dT = 1e-4 } = {}) {
  assert.equal(s.approach.predictor, "off", what);
  assert.ok(Math.abs(n.duty_kW / s.duty_kW - 1) <= duty, `${what}: duty ${n.duty_kW} vs ${s.duty_kW}`);
  assert.ok(Math.abs(n.dT_min_K - s.dT_min_K) <= dT * n.dT_min_K + 1e-6, `${what}: dT_min ${n.dT_min_K} vs ${s.dT_min_K}`);
  assert.equal(n.pinch.inside, s.pinch.inside, `${what}: pinch inside`);
  assert.ok(Math.abs(n.pinch.Tc_K - s.pinch.Tc_K) < 0.05 && Math.abs(n.pinch.Th_K - s.pinch.Th_K) < 0.05, `${what}: pinch ${JSON.stringify(n.pinch)} vs ${JSON.stringify(s.pinch)}`);
  assert.ok(Math.abs(n.hot.T_out_K - s.hot.T_out_K) < 0.01 && Math.abs(n.cold.T_out_K - s.cold.T_out_K) < 0.01, `${what}: outlets`);
  assert.deepEqual(n.notes.map(t => t.replace(/[\d.]+/g, "#")), s.notes.map(t => t.replace(/[\d.]+/g, "#")), `${what}: notes`);
  assert.deepEqual(notesN.map(x => `${x.component}|${x.property}|${x.side}`).sort(), notesS.map(x => `${x.component}|${x.property}|${x.side}`).sort(), `${what}: extrapolations`);
}

test("the guess in closed form: constant heat capacities give C_min (T_hot,in − T_cold,in − ΔT), at the hot or the cold end", () => {
  // H = C T on both sides (kW/K): the smallest of the candidate duties is at an end of [T_cold,in, T_hot,in − ΔT]
  for (const [Ch, Cc] of [[2, 5], [5, 2], [3, 3]]) {
    const hot = { T_K: 400, H_kW: Ch * 400 }, cold = { T_K: 300, H_kW: Cc * 300 };
    const q = approachDutyGuess(hot, cold, 10, (side, T) => (side === "hot" ? Ch : Cc) * T);
    assert.ok(Math.abs(q - Math.min(Ch, Cc) * 90) < 1e-9, `Ch ${Ch}, Cc ${Cc}: ${q}`);
  }
});

test("the guess in closed form: a cold side that boils at 350 K (a jump of 100 kW) puts the pinch inside", () => {
  // cold: 2 kW/K, +100 kW at 350 K; hot: 3 kW/K from 400 K; ΔT 10 K. Candidates: at T just below 350 K, 3 (400 − 360)
  // + 2 (350 − 300) = 220 kW; just above it, 320 kW; at the ends 3·90 = 270 kW (T = 300 K) and 2·90 + 100 = 280 kW
  const Hc = T => 2 * T + (T >= 350 ? 100 : 0);
  const q = approachDutyGuess({ T_K: 400, H_kW: 1200 }, { T_K: 300, H_kW: Hc(300) }, 10, (side, T) => (side === "hot" ? 3 * T : Hc(T)));
  assert.ok(Math.abs(q - 220) < 1e-3, `${q}`);
});

test("the guess: inlets not more than ΔT apart give none; a non-finite heat is the predictor's own error", () => {
  assert.equal(approachDutyGuess({ T_K: 305, H_kW: 0 }, { T_K: 300, H_kW: 0 }, 5, () => 0), null);
  assert.equal(approachDutyGuess({ T_K: 304, H_kW: 0 }, { T_K: 300, H_kW: 0 }, 5, () => 0), null);
  let own;
  try { approachDutyGuess({ T_K: 400, H_kW: 0 }, { T_K: 300, H_kW: 0 }, 5, () => NaN); } catch (e) { own = e; }
  assert.ok(own && predictorFallsBack(own), "its own non-finite heat sends the exchanger to the search");
});

test("only the predictor's own error and the solver's refusals fall back; a time limit, a cancellation and programming errors go on up", () => {
  for (const code of ["BAD_INPUT", "MISSING_DATA", "NO_CONVERGENCE", "PHASE_SPLIT", "NOT_AVAILABLE"]) assert.equal(predictorFallsBack(fail(code, "x")), true, code);
  assert.equal(predictorFallsBack(failRange("OUT_OF_RANGE", "x")), true, "OUT_OF_RANGE (a RangeError with a code)");
  assert.equal(predictorFallsBack(fail("OUT_OF_TIME", "x")), false, "OUT_OF_TIME");
  assert.equal(predictorFallsBack(fail("CANCELLED", "x")), false, "CANCELLED");
  assert.equal(predictorFallsBack(new RangeError("Maximum call stack size exceeded")), false, "a RangeError without a code");
  assert.equal(predictorFallsBack(new TypeError("x is not a function")), false, "a TypeError");
  assert.equal(predictorFallsBack(new Error("x")), false, "an Error without a code");
});

test("a limiting cold end (the hot liquid has the smaller heat-capacity flow): the predictor's answer is the search's", () => {
  const hot = stream(water, { flow_kmol_h: [50], T_K: 360, P_kPa: 300 }), cold = stream(water, { flow_kmol_h: [100], T_K: 300, P_kPa: 300 });
  const r = both(water, { hot: { stream: hot }, cold: { stream: cold }, dTmin_K: 8 });
  assert.equal(r.n.approach.predictor, "accepted");
  assert.ok(!r.n.pinch.inside && Math.abs(r.n.pinch.Tc_K - 300) < 1e-6, `pinch at the cold end: ${JSON.stringify(r.n.pinch)}`);
  // the duty in closed form, along the hot liquid's own enthalpy: brought to T_cold,in + ΔT
  const q = hot.H_kW - stream(water, { flow_kmol_h: [50], T_K: 308, P_kPa: 300 }).H_kW;
  assert.ok(Math.abs(r.n.duty_kW / q - 1) < 1e-6, `${r.n.duty_kW} vs ${q}`);
  sameAnswer(r, "cold end");
});

test("a limiting hot end (the cold liquid has the smaller heat-capacity flow): the predictor's answer is the search's", () => {
  const hot = stream(water, { flow_kmol_h: [100], T_K: 360, P_kPa: 300 }), cold = stream(water, { flow_kmol_h: [50], T_K: 300, P_kPa: 300 });
  const r = both(water, { hot: { stream: hot }, cold: { stream: cold }, dTmin_K: 8 });
  assert.equal(r.n.approach.predictor, "accepted");
  assert.ok(!r.n.pinch.inside && Math.abs(r.n.pinch.Th_K - 360) < 1e-6, `pinch at the hot end: ${JSON.stringify(r.n.pinch)}`);
  const q = stream(water, { flow_kmol_h: [50], T_K: 352, P_kPa: 300 }).H_kW - cold.H_kW;
  assert.ok(Math.abs(r.n.duty_kW / q - 1) < 1e-6, `${r.n.duty_kW} vs ${q}`);
  sameAnswer(r, "hot end");
});

test("an internal pinch at the cold side's bubble point (n-butane boiling against condensing n-butane, the CoolProp case): the predictor's answer is the search's", () => {
  const c = ref.cases.find(x => x.dTmin_K != null);
  const sys = system({ components: [c.component], model: c.model });
  const mk = s => stream(sys, { flow_kmol_h: { [c.component]: s.flow_kmol_h }, T_K: s.T_K, P_kPa: s.P_kPa });
  const r = both(sys, { hot: { stream: mk(c.hot) }, cold: { stream: mk(c.cold) }, dTmin_K: c.dTmin_K });
  assert.equal(r.n.approach.predictor, "accepted");
  assert.ok(r.n.pinch.inside && Math.abs(r.n.pinch.Tc_K - c.pinch.Tc_K) < 0.05, `pinch ${JSON.stringify(r.n.pinch)}`);
  assert.ok(Math.abs(r.n.duty_kW / c.duty_kW - 1) < 0.002, `duty ${r.n.duty_kW} vs CoolProp ${c.duty_kW}`);
  assert.ok(Math.abs(r.n.dT_min_K - c.dTmin_K) <= 1e-4 * c.dTmin_K);
  sameAnswer(r, "internal pinch");
});

test("inlets too close: the same refusal on both paths", () => {
  const hot = stream(water, { flow_kmol_h: [50], T_K: 305, P_kPa: 300 }), cold = stream(water, { flow_kmol_h: [50], T_K: 300, P_kPa: 300 });
  const msg = p => { try { exchangerApproach(water, { hot: { stream: hot }, cold: { stream: cold }, dTmin_K: 6, predictor: p }); } catch (e) { return `${e.code}: ${e.message}`; } return "no error"; };
  assert.match(msg(undefined), /^BAD_INPUT: Heat exchanger: the inlets are 5 K apart, not more than the minimum approach of 6 K/);
  assert.equal(msg(undefined), msg(false));
});

test("a guess the profile rejects (steam condensing against water, the pinch at the steam's dew point): the search's answer, unchanged", () => {
  // the T-P samples of pure steam jump at its saturation temperature, so the guess misses the pinch at the dew point;
  // the full-zone profile finds the approach away from the target and the search of 0.6.3 runs as before
  const hot = stream(water, { flow_kmol_h: [10], T_K: 420, P_kPa: 300 }), cold = stream(water, { flow_kmol_h: [30], T_K: 300, P_kPa: 300 });
  const r = both(water, { hot: { stream: hot }, cold: { stream: cold }, dTmin_K: 5 });
  assert.equal(r.n.approach.predictor, "rejected");
  assert.deepEqual(without(r.n), without(r.s), "every number, note and stream of the search");
  assert.deepEqual(r.notesN, r.notesS, "the same extrapolation records");
});

test("the predictor applies only to counterflow with no pressure drop; elsewhere the search alone, unchanged", () => {
  const hot = stream(water, { flow_kmol_h: [50], T_K: 360, P_kPa: 300 }), cold = stream(water, { flow_kmol_h: [100], T_K: 300, P_kPa: 300 });
  for (const extra of [{ arrangement: "shell-and-tube" }, { arrangement: "cocurrent" }, { hot: { stream: hot, dP_kPa: 10 } }, { cold: { stream: cold, dP_kPa: 5 } }]) {
    // 8 K, and 20 K (which a one-shell exchanger can reach): the same answer, or the same refusal
    for (const dTmin_K of [8, 20]) {
      const o = { hot: { stream: hot }, cold: { stream: cold }, dTmin_K, ...extra };
      const at = p => { try { return exchangerApproach(water, { ...o, predictor: p }); } catch (e) { return `${e.code}: ${e.message}`; } };
      const n = at(undefined), s = at(false);
      if (typeof s === "string") { assert.equal(n, s, JSON.stringify(extra)); continue; }
      assert.equal(n.approach.predictor, "not-applicable", JSON.stringify(extra));
      assert.deepEqual(without(n), without(s), JSON.stringify(extra));
    }
  }
});

test("the existing exchanger cases of test/: the predictor against the search, in a flowsheet and in the units", () => {
  // test/energy-streams.test.js: water-ethanol (NRTL) cooled against its own feed, 15 K
  const sys = system({ components: ["water", "ethanol"], model: "NRTL" });
  const hot = stream(sys, { flow_kmol_h: { water: 60, ethanol: 40 }, T_K: 360, P_kPa: 101.325 }), cold = stream(sys, { flow_kmol_h: { water: 60, ethanol: 40 }, T_K: 300, P_kPa: 101.325 });
  const r = both(sys, { hot: { stream: hot }, cold: { stream: cold }, dTmin_K: 15 });
  assert.equal(r.n.approach.predictor, "accepted");
  sameAnswer(r, "energy-streams");
  // test/hx-workspace.test.js: water (NRTL) against n-hexane (Peng-Robinson), each with its own system, 10 K
  const sh = system({ components: ["water"], model: "NRTL" }), sc = system({ components: ["n-hexane"], model: "PR" });
  const r2 = both(sh, { hot: { stream: stream(sh, { flow_kmol_h: [100], T_K: 393.15, P_kPa: 300 }) }, cold: { stream: stream(sc, { flow_kmol_h: [100], T_K: 298.15, P_kPa: 101.325 }), sys: sc }, dTmin_K: 10 });
  assert.equal(r2.n.approach.predictor, "accepted");
  sameAnswer(r2, "two systems");
  // the strict range mode: the same outcome on both paths
  const strictOutcome = p => withRangePolicy({ strictRanges: true }, () => { try { return exchangerApproach(sys, { hot: { stream: hot }, cold: { stream: cold }, dTmin_K: 15, predictor: p }).duty_kW; } catch (e) { return e.code; } });
  const [a, b] = [undefined, false].map(strictOutcome);   // the same refusal, or the same duty within the search's own tolerance, 1e-4 (as sameAnswer)
  assert.ok(a === b || Math.abs(a / b - 1) <= 1e-4, `${a} vs ${b}`);
});

test("CHEPTA-Lab M4 (HE5, the plant's streams 20 and 28, 2 K inside): the plant's answer is the predictor's, and the search alone (predictor: false) gives the same", () => {
  const req = JSON.parse(readFileSync(new URL("../validation/data/heat-exchange/lab-requests/he5-a6streams-dTmin2.request.json", import.meta.url)));
  const plant = run(req);
  assert.equal(plant.outcome, "ok", plant.error?.message);
  assert.equal(plant.value.blocks.HE5.sizing.approach.predictor, "accepted");
  // the exchanger's own two inlets, from the plant's result, through both paths of the internal option
  const { sys } = flowsheetRun(req.input.flowsheet);
  const inlet = id => { const st = plant.value.streams[id]; return stream(sys, { flow_kmol_h: st.flow_kmol_h, T_K: st.T_K, P_kPa: st.P_kPa }); };
  const r = both(sys, { hot: { stream: inlet("in0-20") }, cold: { stream: inlet("in1-28") }, dTmin_K: 2 });
  assert.equal(r.n.approach.predictor, "accepted");
  sameAnswer(r, "HE5", { dT: 1e-4 });
  const a = plant.value.blocks.HE5.sizing;
  assert.ok(Math.abs(a.duty_kW - r.s.duty_kW) <= 1e-6 * r.s.duty_kW, `duty ${a.duty_kW} vs ${r.s.duty_kW}`);
});

test("predictor: false is an internal option of exchangerApproach (tests only; the flowsheet has no switch)", () => {
  const hot = stream(water, { flow_kmol_h: [50], T_K: 360, P_kPa: 300 }), cold = stream(water, { flow_kmol_h: [100], T_K: 300, P_kPa: 300 });
  const o = { hot: { stream: hot }, cold: { stream: cold }, dTmin_K: 8 };
  assert.equal(exchangerApproach(water, { ...o, predictor: false }).approach.predictor, "off");
  assert.equal(exchangerApproach(water, o).approach.predictor, "accepted");
  // a flowsheet key of the removed switch changes nothing: the predictor is on, with its fallback
  const fs = { components: ["water"], thermo: { model: "NRTL" }, solver: { exchangerPredictor: false },
    blocks: [{ id: "H", type: "feed", spec: { flow_kmol_h: { water: 50 }, T_K: 360, P_kPa: 300 } }, { id: "C", type: "feed", spec: { flow_kmol_h: { water: 100 }, T_K: 300, P_kPa: 300 } },
      { id: "X", type: "hx", spec: { dTmin_K: 8 } }, { id: "P1", type: "product" }, { id: "P2", type: "product" }],
    streams: [{ id: "s1", from: "H.out", to: "X.hot" }, { id: "s2", from: "C.out", to: "X.cold" }, { id: "s3", from: "X.hot", to: "P1.in" }, { id: "s4", from: "X.cold", to: "P2.in" }] };
  assert.equal(flowsheetRun(fs).result.blocks.X.sizing.approach.predictor, "accepted");
  // a duty or an outlet given: no approach, nothing recorded
  assert.equal(exchangerArea(water, { ...o, dTmin_K: undefined, duty_kW: 20 }).approach, undefined);
});
