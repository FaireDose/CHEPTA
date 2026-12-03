// A column's start value that a model refuses as outside its range (OUT_OF_RANGE) is a failed start, recorded and the
// next attempt tried, as a start whose bubble points do not converge is (decision 2026-12-02-05). CHEPTA-Lab's
// col-mhv1-BF0.485 (test/columns-specs-m9.test.js): PR + MHV1, a start sweep's bubble point at 42 K, where the rule's
// NRTL activity coefficients overflow; that refusal ended the run. Here the refusal is made on purpose, by an adapter
// whose bubble point refuses its first call, on the benzene + toluene column of test/columns-specs-m9.test.js (PR,
// docs/METHOD_SELECTION.md rules 2 and 6). The answer's own states, and the strict range mode, still refuse.
import { test } from "node:test";
import assert from "node:assert/strict";
import { system } from "../src/index.js";
import { anyBubbleT } from "../src/equilibrium/bubble-any.js";
import { solveCascade, cascadeThermo } from "../src/units/columns/engine.js";
import { failRange } from "../src/util/errors.js";
import { withRangePolicy } from "../src/util/ranges.js";

const sys = system({ components: ["benzene", "toluene"], model: "PR" }), P = 111.4575, z = [0.5, 0.5];
const T = anyBubbleT(sys, z, P).T, F = 11.75;
const column = thermo => ({ thermo, stages: 10, ends: { condenser: "total" }, feeds: [{ stage: 5, flows: z.map(v => v * F), H_W: F * sys.enthalpy("liquid", T, P, z) }],
  specs: [{ kind: "reflux_ratio", value: 3 }, { kind: "distillate_rate", value: 0.5 * F }] });
// the adapter: its bubble point refuses `refusals` calls (Infinity: every call), as MHV1 refuses a state far outside
// its NRTL parameters
const refusing = (refusals, code = "OUT_OF_RANGE") => {
  const th = cascadeThermo(sys, P);
  let left = refusals;
  const refuse = () => { if (left > 0) { left -= 1; throw failRange(code, "test: this state is refused (a trial state outside the model's range)."); } };
  return { ...th, bubbleT: x => { refuse(); return th.bubbleT(x); }, bubbleTUnchecked: x => { refuse(); return th.bubbleTUnchecked(x); } };
};

test("a start that a model refuses as out of range is a failed start: the column goes on, to the same answer", () => {
  const ref = solveCascade(column(cascadeThermo(sys, P)));
  const r = solveCascade(column(refusing(1)));
  assert.ok(r.solver.tried.some(t => /start .*failed: test: this state is refused/.test(t)), r.solver.tried.join("; "));
  r.stages.forEach((s, j) => assert.ok(Math.abs(s.T_K - ref.stages[j].T_K) < 1e-6, `stage ${j + 1}: ${s.T_K} vs ${ref.stages[j].T_K}`));
});

test("the strict range mode still refuses at once; other refusals still end the column", () => {
  // with the tip that the default mode goes on there (the maintainer, 2026-12-03)
  assert.throws(() => withRangePolicy({ strictRanges: true }, () => solveCascade(column(refusing(1)))),
    e => e.code === "OUT_OF_RANGE" && /test: this state is refused/.test(e.message) && /Tip: without the strict range mode \(strictRanges false, the default/.test(e.message) && /extrapolations are listed in the warnings/.test(e.message));
  assert.throws(() => solveCascade(column(refusing(1, "BAD_INPUT"))), e => e.code === "BAD_INPUT");
});

test("a column whose every start is refused fails loudly, with the refusals named", () => {
  assert.throws(() => solveCascade(column(refusing(Infinity))), e => e.code === "NO_CONVERGENCE" && /test: this state is refused/.test(e.message), "");
});
