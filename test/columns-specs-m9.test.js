// CHEPTA-Lab M9 (cases/methanol-co2-campos-2022/CAPABILITY_REQUESTS.md, results-chepta-0.6.3; decision
// 2026-12-01-04): column specifications that a converged column of the same feed already satisfies ran out of time.
//  - A ratio of a product's flow to the feed (flow_ratio, denominator "feed") is that product's flow, r F, F the
//    column's feed at this call, as distillate_to_feed (proposal 0029, step 2): the same column as with the flow given,
//    the ratio kept in the result with its residual, inside a recycle too.
//  - A search that runs out of time says how far it got: error.details.best (decision 2026-11-25-03), from the
//    flowsheet's own limit (solver.timeLimit_s) and from the worker's (limits.time_ms, by the progress reports).
// Lab's inputs are copied unchanged in validation/data/columns/lab-requests-0.6.3/. Property methods: PR for benzene +
// toluene (docs/METHOD_SELECTION.md rules 2 and 6); Lab's own (PR + MHV1) for its methanol column.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "../src/api/dispatcher.js";
import { unfinishedResult, progressText } from "../src/runtime/worker.js";
import { newRun } from "../src/runtime/envelope.js";
import { system } from "../src/index.js";
import { anyBubbleT } from "../src/equilibrium/bubble-any.js";
import { solveCascade, cascadeThermo } from "../src/units/columns/engine.js";
import { solveSpecified } from "../src/units/columns/specifications.js";
import { withTimeLimit } from "../src/util/progress.js";

const load = name => JSON.parse(readFileSync(new URL(`../validation/data/columns/lab-requests-0.6.3/${name}.request.json`, import.meta.url)));
const slow = { skip: !process.env.CHEPTA_SLOW_TESTS && "set CHEPTA_SLOW_TESTS=1 to run" };
const sumv = o => Object.values(o).reduce((a, b) => a + b, 0);

// benzene + toluene, 10 stages, PR (the column of test/columns-spec-package.test.js)
const btx = (col, extra = {}) => ({ capability: "solve_flowsheet", input: { flowsheet: {
  components: ["benzene", "toluene"], thermo: { model: "PR" },
  blocks: [{ id: "F", type: "feed", spec: { flow_kmol_h: { benzene: 21.15, toluene: 21.15 }, T_K: 368, P_kPa: 111.4575 } },
    { id: "C", type: "column", spec: { mode: "rigorous", stages: 10, feed_stage: 5, ...col } }, { id: "D", type: "product" }, { id: "B", type: "product" },
    ...(extra.blocks ?? [])],
  streams: [{ id: "f", from: "F.out", to: "C.in" }, { id: "d", from: "C.distillate", to: "D.in" }, { id: "b", from: "C.bottoms", to: "B.in" }, ...(extra.streams ?? [])] } } });

test("a ratio of the bottoms or the distillate to the feed is solved as that flow: the same column as with the flow given", () => {
  const F = 42.3;
  for (const [num, key] of [["bottoms", "bottoms_kmol_h"], ["distillate", "distillate_kmol_h"]]) {
    const r = run(btx({ reflux_ratio: 3, specifications: [{ kind: "flow_ratio", numerator: num, denominator: "feed", value: 0.46 }] }));
    assert.equal(r.outcome, "ok", r.error?.message);
    const ref = run(btx({ reflux_ratio: 3, [key]: 0.46 * F }));
    assert.equal(ref.outcome, "ok");
    const st = r.value.blocks.C.state, q = st.design_specifications[0];
    assert.equal(q.kind, "flow_ratio");
    assert.equal(q.asked, 0.46);
    assert.ok(Math.abs(q.achieved - 0.46) <= 1e-9, `${num}: ${q.achieved}`);
    assert.ok(Math.abs(q.scaled_residual) <= 1e-6 && q.met);
    const stream = num === "bottoms" ? "b" : "d";
    assert.ok(Math.abs(r.value.streams[stream].F_kmol_h / r.value.streams.f.F_kmol_h - 0.46) <= 1e-9);
    r.value.blocks.C.profile.forEach((s, j) => assert.ok(Math.abs(s.T_K - ref.value.blocks.C.profile[j].T_K) < 1e-6, `${num} stage ${j + 1}`));
    assert.match(r.value.blocks.C.notes.join(" "), /solved as that flow/);
    assert.match(st.solver.specifications.method, /solved as that flow/);
  }
});

test("a side draw's share of the feed is that draw's flow; with a purity, the outer loop finds the other variable", () => {
  const r = run(btx({ reflux_ratio: 3, side_draws: [{ stage: 3, phase: "liquid" }],
    specifications: [{ kind: "flow_ratio", numerator: { flow: "side_draw", draw: 1 }, denominator: "feed", value: 0.1 },
      { kind: "purity", product: "distillate", component: "benzene", value: 0.95 }] },
  { blocks: [{ id: "SD", type: "product" }], streams: [{ id: "s", from: "C.side", to: "SD.in" }] }));
  assert.equal(r.outcome, "ok", r.error?.message);
  const st = r.value.blocks.C.state;
  assert.deepEqual(st.design_specifications.map(q => q.kind), ["flow_ratio", "purity"]);
  assert.ok(Math.abs(st.side_draws[0].flow_kmol_h - 4.23) < 1e-9);
  st.design_specifications.forEach(q => assert.ok(q.met && Math.abs(q.scaled_residual) <= 1e-6));
  assert.ok(Math.abs(st.design_specifications[1].achieved - 0.95) < 1e-6);
});

test("a ratio of a product to the feed holds inside a recycle: recomputed from the column's feed at every call", () => {
  // the bottoms split, half of it back to the column's feed: the column's feed changes from pass to pass
  // F -> M -> C, C.bottoms -> S, S.out (half) -> M, S.out (half) -> B
  const fs = btx({ reflux_ratio: 3, specifications: [{ kind: "flow_ratio", numerator: "bottoms", denominator: "feed", value: 0.5 }] }).input.flowsheet;
  fs.blocks.push({ id: "M", type: "mixer" }, { id: "S", type: "splitter", spec: { fractions: [0.5, 0.5] } });
  fs.streams = [{ id: "f", from: "F.out", to: "M.in" }, { id: "cf", from: "M.out", to: "C.in" }, { id: "d", from: "C.distillate", to: "D.in" },
    { id: "cb", from: "C.bottoms", to: "S.in" }, { id: "rec", from: "S.out", to: "M.in", tear: true, guess: { flow_kmol_h: { benzene: 1, toluene: 10 }, T_K: 380, P_kPa: 111.4575 } }, { id: "b", from: "S.out", to: "B.in" }];
  const rr = run({ capability: "solve_flowsheet", input: { flowsheet: fs } });
  assert.equal(rr.outcome, "ok", rr.error?.message);
  const v = rr.value.streams;
  assert.ok(v.cf.F_kmol_h > v.f.F_kmol_h * 1.1, "the recycle adds to the column's feed");
  assert.ok(Math.abs(v.cb.F_kmol_h / v.cf.F_kmol_h - 0.5) <= 1e-6, `${v.cb.F_kmol_h / v.cf.F_kmol_h}`);
  assert.ok(Math.abs(rr.value.blocks.C.state.design_specifications[0].achieved - 0.5) <= 1e-9);
});

test("a ratio of a product to the feed of 1 or more is refused, with its reason", () => {
  const r = run(btx({ reflux_ratio: 3, specifications: [{ kind: "flow_ratio", numerator: "bottoms", denominator: "feed", value: 1.2 }] }));
  assert.equal(r.outcome, "invalid_input");
  assert.equal(r.error.code, "BAD_INPUT");
  assert.match(r.error.message, /the ratio of the bottoms to the feed is a share of the feed, below 1 \(got 1\.2\)/);
});

test("a ratio of the reflux to the feed is not a product's flow: the search as before", () => {
  const r = run(btx({ distillate_kmol_h: 20.88, specifications: [{ kind: "flow_ratio", numerator: "reflux", denominator: "feed", value: 1.6 }] }));
  assert.equal(r.outcome, "ok", r.error?.message);
  assert.doesNotMatch(r.value.blocks.C.state.solver.specifications.method, /solved as that flow/);
  assert.ok(Math.abs(r.value.blocks.C.state.design_specifications[0].achieved - 1.6) < 1e-5);
});

test("a time-out of the column's search carries its closest column (error.details.best)", () => {
  // the column's own search, its time limit passing after its second column (a solver that waits past it): no answer,
  // the closest column so far in details.best and in words
  const sys = system({ components: ["benzene", "toluene"], model: "PR" }), P = 111.4575, z = [0.5, 0.5];
  const T = anyBubbleT(sys, z, P).T, F = 11.75;
  const opts = { sys, P_kPa: P, stages: 10, ends: { condenser: "total" }, feeds: [{ stage: 5, flows: z.map(v => v * F), H_W: F * sys.enthalpy("liquid", T, P, z) }],
    specs: [{ kind: "reflux_ratio", value: 3 }, { kind: "purity", product: "distillate", component: 0, value: 0.999 }] };
  let calls = 0;
  const slowSolve = o => { const r = solveCascade(o); if (++calls === 2) { const t = Date.now(); while (Date.now() - t < 400) { /* past the limit */ } } return r; };
  let err = null;
  try { withTimeLimit(0.3, () => solveSpecified(opts, slowSolve, cascadeThermo(sys, P))); } catch (e) { err = e; }
  assert.equal(err?.code, "OUT_OF_TIME", err?.message);
  const b = err.details.best;
  assert.equal(b.kind, "column_design_specifications");
  assert.equal(b.column_solves, 3);
  assert.equal(b.specifications[0].asked, 0.999);
  assert.ok(b.specifications[0].reached > 0.5 && b.specifications[0].reached < 0.999);
  assert.ok(b.at.distillate_kmol_h > 0);
  assert.match(err.message, /The column's search for its design specifications had tried 3 columns in [\d.]+ s; the closest: the mole fraction of Benzene in the distillate [\d.]+ \(asked 0\.999\), at distillate_kmol_h [\d.]+\./);
});

test("a time-out of the worker (limits.time_ms) during a column's search: the last progress report's closest column is details.best", () => {
  const column = { kind: "column_design_specifications", specifications: [{ label: "the recovery of Methanol in the liquid distillate", asked: 0.96115, reached: 0.9608, unit: "fraction of the feed", scaled_residual: -0.01 }],
    at: { distillate_kmol_h: 4830.99 }, column_solves: 12, elapsed_s: 140 };
  const progress = { kind: "column", column };
  const res = unfinishedResult({ capability: "solve_flowsheet", input: {} }, newRun("x", { time_ms: 1000 }), "out_of_time", "The calculation did not finish.", progress);
  assert.deepEqual(res.error.details.best, column);
  assert.match(res.error.message, /A rigorous column was searching for its design specifications: 12 columns tried in 140 s; the closest so far the recovery of Methanol in the liquid distillate 0\.9608 \(asked 0\.96115\), at distillate_kmol_h 4830\.99/);
  assert.match(progressText(progress), /error\.details\.best/);
});

test("M9: Lab's col-mhv1-BF0.48672, the bottoms as 0.48672 of the feed, converges as the bottoms flow it is", () => {
  const r = run(load("col-mhv1-BF0.48672"));
  assert.equal(r.outcome, "ok", r.error?.message);
  const q = r.value.blocks.COLUMN.state.design_specifications[0];
  assert.ok(Math.abs(q.achieved - 0.48672) <= 1e-9 && q.met);
  const v = r.value.streams;
  assert.ok(Math.abs(v["30-WATER"].F_kmol_h - 0.48672 * sumv(load("col-mhv1-BF0.48672").input.flowsheet.blocks[0].spec.flow_kmol_h)) < 1e-6);
  assert.ok(Math.abs(r.value.blocks.COLUMN.state.condenser_T_K - 326.15) < 1e-6);
});

test("M9: Lab's col-mhv1-B4581, the bottoms flow given, the neighbour the ratios are compared with, converges", () => {
  const r = run(load("col-mhv1-B4581"));
  assert.equal(r.outcome, "ok", r.error?.message);
  assert.ok(Math.abs(r.value.streams["30-WATER"].F_kmol_h - 4581) < 1e-6);
});

for (const name of ["col-mhv1-BF0.485", "col-mhv1-BF0.488"]) {
  test(`M9: Lab's ${name} converges as the bottoms flow`, () => {
    const req = load(name), r = run(req);
    assert.equal(r.outcome, "ok", r.error?.message);
    const asked = req.input.flowsheet.blocks.find(b => b.id === "COLUMN").spec.specifications[0].value;
    assert.ok(Math.abs(r.value.blocks.COLUMN.state.design_specifications[0].achieved - asked) <= 1e-9);
  });
}

for (const [name, kind] of [["col-mhv1-recMeOH0.96115", "recovery"], ["col-mhv1-recMeOH0.965", "recovery"], ["col-mhv1-ratioB0.00015", "component_ratio"], ["col-mhv1-ratioB0.0005", "component_ratio"],
  ["col-mhv1-recMeOH0.955", "recovery"], ["col-mhv1-ratioB5e-05", "component_ratio"]]) {
  test(`M9: Lab's ${name} converges (slow; CHEPTA_SLOW_TESTS=1)`, slow, () => {
    const req = load(name), r = run(req);
    assert.equal(r.outcome, "ok", r.error?.message);
    const q = r.value.blocks.COLUMN.state.design_specifications[0];
    assert.equal(q.kind, kind);
    assert.ok(q.met && Math.abs(q.scaled_residual) <= 1e-6);
  });
}

test("plant-vl-boilup: Lab's closed methanol plant with the column's boil-up ratio converges (slow; CHEPTA_SLOW_TESTS=1)", slow, () => {
  const r = run(load("plant-vl-boilup"));
  assert.equal(r.outcome, "ok", r.error?.message);
  const st = r.value.blocks.COLUMN.state;
  assert.ok(Math.abs(st.condenser_T_K - 326.15) < 1e-6 && Math.abs(st.boilup_ratio - 1.17155) < 1e-6);
});
