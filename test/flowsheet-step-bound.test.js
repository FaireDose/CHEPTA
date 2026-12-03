// The accelerated step of a recycle loop keeps every component flow non-negative (decision 2026-12-02-03, rule 6 of
// the safeguards in src/flowsheet/flowsheet.js; CHEPTA-Lab's methanol plant on PR + MHV1, where a Broyden step put five
// flows of a tear stream below zero and they were set to zero without a record).
//
// A small loop: a feed and a recycle mixed, one separator whose recycled share of each component is a sharp function
// of its inlet's composition, the rest to a product. Started from a tear guess 100 times the answer, the first Broyden
// step after direct substitution extrapolates to negative flows (about -317 kmol/h), and Wegstein's per-flow step
// does too at its third iteration. The step is shortened toward the pass's result, recorded, and the loop converges.
// The answer is checked without the solver's own claims: the products equal the feed (no reaction), started from its
// own tear stream the loop changes by less than the tolerance in one pass, and direct substitution, which never
// extrapolates, reaches the same answer.
//
// The separator is a test block (registered here only), not a model of a unit. The property method does not matter to
// the test block, which uses only the flows; NRTL serves the streams' enthalpies (any three components do).
import { test } from "node:test";
import assert from "node:assert/strict";
import { system, solveFlowsheet } from "../src/index.js";
import { registerUnit } from "../src/units/units.js";
import { stream } from "../src/stream/stream.js";

registerUnit({
  type: "test-step-bound-separator", label: "Sharp recycle separator", inlets: [{ port: "in", min: 1, max: 3 }], outlets: [{ port: "top" }, { port: "bottom" }],
  specKeys: ["k", "recycle"],
  solve({ sys, inlets, spec }) {
    const fl = new Array(sys.n).fill(0);
    for (const s of inlets.in) s.flows.forEach((v, i) => { fl[i] += v; });
    // fail loudly if a negative flow ever reached the block
    if (fl.some(v => !(v >= 0))) throw new Error(`a negative flow reached the separator: ${fl}`);
    const F = fl.reduce((a, b) => a + b, 0);
    const top = fl.map((v, i) => (F > 0 ? v * spec.recycle * (0.5 + 0.5 * Math.tanh(spec.k * (v / F - 0.35) * (i === 0 ? 1 : -1))) : 0));
    const { T_K, P_kPa } = inlets.in[0];
    return { outlets: { top: stream(sys, { flow_kmol_h: top, T_K, P_kPa }), bottom: stream(sys, { flow_kmol_h: fl.map((v, i) => v - top[i]), T_K, P_kPa }) }, duty_kW: 0 };
  },
});

const sys = system({ components: ["ethanol", "water", "methanol"], model: "NRTL" });
const at = { T_K: 300, P_kPa: 101.325 };
const FEED = [10, 10, 10];
function loop({ method, guess = [1000, 1000, 1000], k = 8, recycle = 0.9, T_K = at.T_K }) {
  return {
    blocks: [
      { id: "F1", type: "feed", spec: { flow_kmol_h: FEED, ...at } }, { id: "M", type: "mixer" },
      { id: "A", type: "test-step-bound-separator", spec: { k, recycle } }, { id: "P", type: "product" },
    ],
    streams: [
      { id: "S1", from: "F1.out", to: "M.in" }, { id: "S2", from: "M.out", to: "A.in" },
      { id: "R", from: "A.top", to: "M.in", tear: true, guess: { flow_kmol_h: guess, ...at, T_K } },
      { id: "S3", from: "A.bottom", to: "P.in" },
    ],
    solver: { method, maxIterations: 100 },
  };
}

/** One pass from the converged tear stream R (its flows and temperature): its change, as the solver measures it. */
function onePass(r) {
  const fs = loop({ method: "direct", guess: r.streams.R.flows, T_K: r.streams.R.T_K });
  fs.solver.maxIterations = 1;
  try { solveFlowsheet(sys, fs); return 0; } catch (e) { return e.details.history[0]; }
}

test("an accelerated step that would make a flow negative is shortened, recorded, and the loop still converges", () => {
  const direct = solveFlowsheet(sys, loop({ method: "direct" }));
  assert.equal(direct.loops[0].safeguards, undefined, "direct substitution never extrapolates");
  for (const method of ["broyden", "wegstein"]) {
    const r = solveFlowsheet(sys, loop({ method }));
    const l = r.loops[0];
    assert.ok(l.residual < 1e-8, `${method}: residual ${l.residual}`);
    const bounded = (l.safeguards ?? []).filter(s => s.action === "bounded");
    assert.ok(bounded.length > 0, `${method}: the step was never bounded: ${JSON.stringify(l.safeguards)}`);
    for (const s of bounded) {
      assert.ok(s.iteration >= 1 && s.fraction >= 0 && s.fraction < 1, JSON.stringify(s));
      assert.match(s.reason, new RegExp(`the ${method === "broyden" ? "Broyden" : "Wegstein"} step would make \\d+ component flows? negative`));
      assert.ok(s.negative.length > 0);
      for (const n of s.negative) {
        // the unbounded step was negative; the bounded one is not, and keeps at least 1 % of the pass's value
        assert.equal(n.tear, "R");
        assert.ok(sys.ids.includes(n.component));
        assert.ok(n.step_kmol_h < 0, JSON.stringify(n));
        assert.ok(n.bounded_kmol_h >= 0.01 * n.pass_kmol_h * (1 - 1e-12), JSON.stringify(n));
      }
    }
    // Broyden's first extrapolation (iteration 2) is far below zero: hundreds of kmol/h on a recycle of about 20
    if (method === "broyden") assert.ok(bounded[0].iteration === 2 && Math.min(...bounded[0].negative.map(n => n.step_kmol_h)) < -100, JSON.stringify(bounded[0]));
    // the answer, checked without the solver's claims: the products equal the feed, one more pass changes nothing,
    // and direct substitution gives the same streams
    r.streams.S3.flows.forEach((v, i) => assert.ok(Math.abs(v - FEED[i]) < 1e-6, `${method}: product ${v}`));
    for (const d of Object.values(r.balance.material_kmol_h)) assert.ok(Math.abs(d) < 1e-6, `${method}: balance ${d}`);
    const once = onePass(r);
    assert.ok(once < 1e-8, `${method}: one pass from the answer changes it by ${once}`);
    r.streams.R.flows.forEach((v, i) => assert.ok(Math.abs(v - direct.streams.R.flows[i]) < 1e-5 * Math.max(1, v), `${method}: recycle ${v} vs ${direct.streams.R.flows[i]}`));
  }
});

test("a loop whose steps stay non-negative is not bounded", () => {
  // from no flow, Broyden's steps never go negative on this loop: no record
  const r = solveFlowsheet(sys, loop({ method: "broyden", guess: [0, 0, 0] }));
  assert.ok(r.loops[0].residual < 1e-8);
  assert.equal(r.loops[0].safeguards, undefined, JSON.stringify(r.loops[0].safeguards));
});
