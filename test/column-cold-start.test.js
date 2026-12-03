// One column started from its own start, the others from their last answer (decision 2026-12-02-02, the maintainer:
// "the restart from the beginning must be for each independent column"): solver.coldColumns names the columns that
// start cold at every call of the run; every other column follows solver.columnRestart (default "previous").
//
// Independent check: the same flowsheet solved with every column cold (solver.columnRestart "cold", the path of 0.6.2)
// gives the same streams within the recycle's tolerance; a restart changes the path, never the equations.
// Method (docs/METHOD_SELECTION.md): NRTL with an ideal vapour for methanol + water at 101.325 kPa (polar liquids at
// low pressure).
//
// And a column's profile carried from one solve to the next (input.column_starts, run.column_starts): used as the
// column's start, the same answer as from its own start; one that does not fit the column now is left out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { system, solveFlowsheet } from "../src/index.js";
import { run } from "../src/api/dispatcher.js";

const sys = system({ components: ["methanol", "water"], model: "NRTL" });

/** F1 -> M1 -> C1; C1's distillate -> C2; C2's distillate split, 40 % back to M1 (the tear R): two columns in one loop. */
const loop = (solver = {}) => ({
  components: ["methanol", "water"], thermo: { model: "NRTL", vapour: "ideal" },
  blocks: [
    { id: "F1", type: "feed", spec: { flow_kmol_h: { methanol: 40, water: 60 }, T_K: 340, P_kPa: 101.325 } },
    { id: "M1", type: "mixer" },
    { id: "C1", type: "column", spec: { mode: "rigorous", stages: 10, feed_stage: 5, P_kPa: 101.325, condenser: "total", reflux_ratio: 2, distillate_kmol_h: 50 } },
    { id: "C2", type: "column", spec: { mode: "rigorous", stages: 8, feed_stage: 4, P_kPa: 101.325, condenser: "total", reflux_ratio: 2, distillate_kmol_h: 35 } },
    { id: "S1", type: "splitter", spec: { fractions: [0.4, "rest"] } },
    { id: "P1", type: "product" }, { id: "P2", type: "product" }, { id: "P3", type: "product" },
  ],
  streams: [
    { id: "A", from: "F1.out", to: "M1.in" }, { id: "B", from: "M1.out", to: "C1.in" }, { id: "D", from: "C1.distillate", to: "C2.in" },
    { id: "W", from: "C1.bottoms", to: "P2.in" }, { id: "D2", from: "C2.distillate", to: "S1.in" }, { id: "W2", from: "C2.bottoms", to: "P3.in" },
    { id: "R", from: "S1.out", to: "M1.in", tear: true }, { id: "E", from: "S1.out", to: "P1.in" },
  ],
  solver: { tolerance: 1e-9, ...solver },
});

const largest = (a, b) => Math.max(...Object.keys(a.streams).map(id => {
  const s = a.streams[id], t = b.streams[id], F = Math.max(s.F_kmol_h, 1e-12);
  return Math.max(...s.flows.map((v, i) => Math.abs(v - t.flows[i]))) / F;
}));
const WARM = "previous solution";

test("solver.coldColumns: the column named starts from its own start at every pass, the other from its last answer", () => {
  const warm = solveFlowsheet(sys, loop());
  const one = solveFlowsheet(sys, loop({ coldColumns: ["C1"] }));
  const cold = solveFlowsheet(sys, loop({ columnRestart: "cold" }));
  assert.ok(one.loops[0].iterations >= 3, "the loop takes several passes");
  // before: both columns from their last answer
  assert.equal(warm.blocks.C1.state.solver.start, WARM);
  assert.equal(warm.blocks.C2.state.solver.start, WARM);
  // C1 named: C1 from its own start, C2 still from its last answer
  assert.notEqual(one.blocks.C1.state.solver.start, WARM);
  assert.equal(one.blocks.C2.state.solver.start, WARM);
  assert.equal(one.blocks.C1.state.solver.start, cold.blocks.C1.state.solver.start);
  // the same streams by every path
  assert.ok(largest(one, warm) < 1e-6, `streams differ by ${largest(one, warm)} of their flow`);
  assert.ok(largest(one, cold) < 1e-6, `streams differ by ${largest(one, cold)} of their flow`);
  // the run says which columns were cold; the answer has nothing new
  assert.deepEqual(one.timing.coldColumns, ["C1"]);
  assert.equal(one.timing.columnRestart, "previous");
  assert.equal(warm.timing.coldColumns, undefined);
  assert.equal(JSON.stringify(one).includes("coldColumns"), false);
});

test("solver.coldColumns: the other column named instead; through the request path, in run.timing", () => {
  const r = run({ capability: "solve_flowsheet", input: { flowsheet: loop({ coldColumns: ["C2"] }) } });
  assert.equal(r.outcome, "ok", r.error?.message);
  assert.equal(r.value.blocks.C1.state.solver.start, WARM);
  assert.notEqual(r.value.blocks.C2.state.solver.start, WARM);
  assert.deepEqual(r.run.timing.coldColumns, ["C2"]);
});

test("solver.coldColumns: a block that is not in the flowsheet, or not a list, is refused before anything is solved", () => {
  assert.throws(() => solveFlowsheet(sys, loop({ coldColumns: ["C9"] })), e => e.code === "BAD_INPUT" && /coldColumns names C9, which is not a block/.test(e.message));
  assert.throws(() => solveFlowsheet(sys, loop({ coldColumns: "C1" })), e => e.code === "BAD_INPUT" && /must be a list of block ids/.test(e.message));
});

/** F1 -> C1 (rigorous, no recycle): a column calculated once per run. */
const single = (column = {}) => ({
  components: ["methanol", "water"], thermo: { model: "NRTL", vapour: "ideal" },
  blocks: [
    { id: "F1", type: "feed", spec: { flow_kmol_h: { methanol: 50, water: 50 }, T_K: 340, P_kPa: 101.325 } },
    { id: "C1", type: "column", spec: { mode: "rigorous", stages: 12, feed_stage: 6, condenser: "total", P_kPa: 101.325, reflux_ratio: 3, distillate_kmol_h: 45, ...column } },
    { id: "D", type: "product" }, { id: "B", type: "product" },
  ],
  streams: [{ id: "S1", from: "F1.out", to: "C1.in" }, { id: "S2", from: "C1.distillate", to: "D.in" }, { id: "S3", from: "C1.bottoms", to: "B.in" }],
});
const solve = (flowsheet, column_starts) => run({ capability: "solve_flowsheet", input: { flowsheet, ...(column_starts ? { column_starts } : {}) } });

test("column_starts: a column's profile from an earlier solve is its start in the next; the same answer as from its own start", () => {
  const first = solve(single());
  assert.equal(first.outcome, "ok", first.error?.message);
  assert.notEqual(first.value.blocks.C1.state.solver.start, WARM, "a first solve starts from the column's own start");
  const kept = first.run.column_starts;
  assert.equal(kept.C1.stages.length, 12, "one entry per stage");
  // the next solve, with a changed reflux ratio, starts from the kept profile
  const next = solve(single({ reflux_ratio: 3.2 }), kept);
  const cold = solve(single({ reflux_ratio: 3.2 }));
  assert.equal(next.outcome, "ok", next.error?.message);
  assert.equal(next.value.blocks.C1.state.solver.start, WARM);
  assert.notEqual(cold.value.blocks.C1.state.solver.start, WARM);
  assert.ok(largest(next.value, cold.value) < 1e-6, `streams differ by ${largest(next.value, cold.value)} of their flow`);
  // a start, not part of the answer or of the reproduction
  assert.equal(next.reproduction.input_hash, cold.reproduction.input_hash);
  assert.equal(JSON.stringify(next.value).includes("column_starts"), false);
});

test("column_starts: a profile that does not fit the column now is left out, silently; a cold column ignores its own", () => {
  const kept = solve(single()).run.column_starts;
  // more stages
  const moreStages = solve(single({ stages: 14, feed_stage: 7 }), kept);
  assert.equal(moreStages.outcome, "ok", moreStages.error?.message);
  assert.notEqual(moreStages.value.blocks.C1.state.solver.start, WARM);
  // another number of components in the profile
  const wrong = { C1: { ...kept.C1, stages: kept.C1.stages.map(st => ({ ...st, l: [...st.l, 0], v: [...st.v, 0] })) } };
  const other = solve(single(), wrong);
  assert.equal(other.outcome, "ok", other.error?.message);
  assert.notEqual(other.value.blocks.C1.state.solver.start, WARM);
  // a block that is not there or not a column: ignored
  assert.equal(solve(single(), { X9: kept.C1, F1: kept.C1 }).outcome, "ok");
  // named in coldColumns: its own start, whatever was kept
  const cold = solve({ ...single(), solver: { coldColumns: ["C1"] } }, kept);
  assert.notEqual(cold.value.blocks.C1.state.solver.start, WARM);
  assert.ok(cold.run.column_starts.C1, "its new profile is given back all the same");
  // not an object: refused
  assert.equal(solve(single(), [kept.C1]).outcome !== "ok", true);
});
