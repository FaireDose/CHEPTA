/**
 * Release 0.6.4: the workbench caught up with the engine (the maintainer, 2026-12-02; decision 2026-12-02-02). DOM-free,
 * as the other workbench tests: the controls' logic (src/ui/design-specs-logic.js), what they write into the flowsheet
 * document, that the engine takes it, and the project file round trip.
 *  - the Design specifications page: what may be varied (the engine's own rules), add, edit, remove; the answer;
 *    the refusals and the time limit in plain words, with "Use as start";
 *  - the column form: "Restart from the beginning" (that column in solver.coldColumns for one run), the two-liquid stage model
 *    (two_liquid_stage), where a feed's second liquid goes (feed_second_liquid);
 *  - the solve settings: solver.columnRestart and solver.timeLimit_s.
 * Method (docs/METHOD_SELECTION.md): benzene + toluene with Peng-Robinson, as the Column workspace's own example
 * (src/ui/column-workspace.js, columnExample), a near-ideal hydrocarbon pair at 101.325 kPa; the ethyl acetate example
 * (examples/design-spec-ethyl-acetate.chepta.json, NRTL) for a refusal. These tests check the workbench's wiring, not
 * the numbers, which test/design-specs*.test.js and the column tests check against independent references.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runFlowsheet, flowsheetDocStatus } from "../src/index.js";
import { run } from "../src/api/dispatcher.js";
import { emptyFlowsheet } from "../src/flowsheet/document.js";
import { addBlock, addFeedTo, setSpec, streamsOf } from "../src/ui/flowsheet-logic.js";
import { solution, restartColumn } from "../src/ui/flowsheet-view.js";
import {
  varyChoices, varyBlocks, targetChoices, addDesignSpec, updateDesignSpec, setVaried, setTargetOf, setTargetQuantity, removeDesignSpec,
  specProblems, specResult, explainFailure, useAsStart, setSolver, coldRun, phasesPatch, feedSecondLiquidPatch, defaultBounds, nextSpecId,
} from "../src/ui/design-specs-logic.js";
import { projectOf, readProject, stateFromProject, PROJECT_FORMAT } from "../src/ui/project.js";
import { initialState } from "../src/ui/app-logic.js";

/** Benzene + toluene into a rigorous column (20 stages, feed on 10, R = 2, D = 50 kmol/h), Peng-Robinson. */
function columnFlowsheet() {
  let fs = { ...emptyFlowsheet(), components: ["benzene", "toluene"], thermo: { model: "PR" } };
  ({ fs } = addBlock(fs, "column"));
  ({ fs } = addFeedTo(fs, "C1.in"));
  fs = setSpec(fs, "F1", { flow_kmol_h: { benzene: 50, toluene: 50 }, P_kPa: 101.325, VF: 0 });
  return setSpec(fs, "C1", { mode: "rigorous", stages: 20, feed_stage: 10, reflux_ratio: 2, distillate_kmol_h: 50, P_kPa: 101.325, condenser: "total" });
}
/** The column flowsheet with DS1: the reflux ratio that holds the distillate at 98 mol % benzene, built as the page does. */
function withPurity(fs = columnFlowsheet()) {
  fs = addDesignSpec(fs).fs;
  fs = setVaried(fs, 0, "C1", "reflux_ratio");
  fs = setTargetOf(fs, 0, "stream", streamsOf(fs, "C1").distillate[0]);
  fs = setTargetQuantity(fs, 0, "mole_fraction");
  return updateDesignSpec(fs, 0, { label: "Distillate purity", vary: { min: 0.5, max: 10 }, target: { component: "benzene", value: 0.98 } });
}
const ethylAcetate = () => JSON.parse(readFileSync(new URL("../examples/design-spec-ethyl-acetate.chepta.json", import.meta.url))).flowsheet;

test("what may be varied follows the engine: a number the block gives, a feed's flow by component, a splitter's outlet but not the rest", () => {
  const fs = columnFlowsheet();
  // the rigorous column: the numbers its specification gives (not the ones it leaves open)
  assert.deepEqual(varyChoices(fs, "C1").map(c => c.key).sort(), ["distillate_kmol_h", "reflux_ratio"]);
  // the shortcut: its own numbers
  const sc = setSpec(fs, "C1", { mode: "shortcut", light_key: "benzene", heavy_key: "toluene", recovery_light_key_in_distillate: 0.95, recovery_heavy_key_in_bottoms: 0.95, reflux_over_minimum: 1.3, reflux_ratio: null, distillate_kmol_h: null });
  assert.deepEqual(varyChoices(sc, "C1").map(c => c.key).sort(), ["recovery_heavy_key_in_bottoms", "recovery_light_key_in_distillate", "reflux_over_minimum"]);
  // a feed: its flow, by component or in total; the pressure it gives; not VF (the engine does not vary it)
  const feed = varyChoices(fs, "F1");
  assert.deepEqual(feed.map(c => c.key).sort(), ["P_kPa", "flow_kmol_h"]);
  assert.equal(feed.find(c => c.key === "flow_kmol_h").component, true);
  // a splitter: each outlet except the one that takes the rest
  let g = { ...emptyFlowsheet(), components: ["benzene", "toluene"], thermo: { model: "PR" } };
  ({ fs: g } = addBlock(g, "splitter"));
  ({ fs: g } = addFeedTo(g, "SP1.in"));
  g = setSpec(g, "SP1", { fractions: [0.3, "rest"] });
  assert.deepEqual(varyChoices(g, "SP1")[0].entries.map(e => e.index), [0]);
  // a heater's duty that comes from an energy stream cannot be varied
  let hid;
  ({ fs: g, id: hid } = addBlock(g, "heater"));
  g = setSpec(g, hid, { duty_kW: 100 });
  assert.ok(varyChoices(g, hid).some(c => c.key === "duty_kW"));
  const withQ = { ...g, energyStreams: [{ id: "Q1", to: hid, duty_kW: 100 }] };
  assert.ok(!varyChoices(withQ, hid).some(c => c.key === "duty_kW"));
  // a block with nothing to vary is not offered
  assert.ok(!varyBlocks(fs).some(b => b.type === "product"));
  // targets: every stream, and the blocks with a duty
  const t = targetChoices(fs);
  assert.ok(t.some(x => x.kind === "stream" && x.id === streamsOf(fs, "C1").distillate[0]));
  assert.ok(t.some(x => x.kind === "block" && x.id === "C1"));
});

test("add, edit and remove a design specification; the engine meets it and the answer is shown", () => {
  const fs0 = columnFlowsheet();
  const a = addDesignSpec(fs0);
  assert.equal(a.id, "DS1");
  assert.equal(nextSpecId(a.fs), "DS2");
  assert.equal(a.fs.designSpecs[0].vary.min < a.fs.designSpecs[0].vary.max, true, "bounds around the value");
  const fs = withPurity();
  const d = fs.designSpecs[0];
  assert.deepEqual(d.vary, { block: "C1", key: "reflux_ratio", min: 0.5, max: 10 });
  assert.equal(d.target.quantity, "mole_fraction");
  assert.equal(d.target.component, "benzene");
  assert.deepEqual(specProblems(fs, d), []);
  // a guess set and cleared again
  assert.equal(updateDesignSpec(fs, 0, { vary: { guess: 3 } }).designSpecs[0].vary.guess, 3);
  assert.ok(!("guess" in updateDesignSpec(updateDesignSpec(fs, 0, { vary: { guess: 3 } }), 0, { vary: { guess: null } }).designSpecs[0].vary));
  // the target's quantity without a component drops it
  assert.ok(!("component" in setTargetQuantity(fs, 0, "T_K").designSpecs[0].target));
  // solved through the request path, as the workbench does
  const r = run({ capability: "solve_flowsheet", input: { flowsheet: fs } });
  assert.equal(r.outcome, "ok", r.error?.message);
  const ans = specResult(r.value, "DS1");
  assert.equal(ans.met, true);
  assert.ok(Math.abs(ans.target.reached - 0.98) <= 1e-6);
  assert.ok(ans.varied.value > 0.5 && ans.varied.value < 10);
  // removing the last one removes the list, so the project keeps its older format
  const gone = removeDesignSpec(fs, 0);
  assert.ok(!("designSpecs" in gone));
  assert.ok(flowsheetDocStatus(gone).ready);
});

test("a specification whose block or stream is gone, or whose bounds are reversed, is named before the engine sees it", () => {
  const fs = withPurity();
  assert.match(specProblems(fs, { ...fs.designSpecs[0], vary: { ...fs.designSpecs[0].vary, block: "X9" } }).join(" "), /not in the flowsheet/);
  assert.match(specProblems(fs, { ...fs.designSpecs[0], vary: { ...fs.designSpecs[0].vary, min: 5, max: 1 } }).join(" "), /below the highest/);
  assert.match(specProblems(fs, { ...fs.designSpecs[0], target: { ...fs.designSpecs[0].target, stream: "S99" } }).join(" "), /S99/);
  // a column number the column no longer gives
  const noR = setSpec(fs, "C1", { reflux_ratio: null, boilup_ratio: 2 });
  assert.match(specProblems(noR, noR.designSpecs[0]).join(" "), /cannot be varied/);
});

test("a refusal in plain words: out of reach, with the nearest value and the target at both bounds", () => {
  const fs = ethylAcetate();
  fs.designSpecs[0].target.value = 0.9999;
  const r = run({ capability: "solve_flowsheet", input: { flowsheet: fs } });
  assert.equal(r.outcome, "not_converged");
  const x = explainFailure(r.error, fs);
  assert.equal(x.kind, "refusal");
  assert.match(x.title, /PURITY not met/);
  assert.match(x.lines[0], /Out of reach/);
  assert.match(x.lines.join(" "), /Nearest it came: 0\.962719, at F2 molar flow \(ethanol\) = 0/);
  assert.match(x.lines.join(" "), /at the lowest .* at the highest/);
  assert.equal(x.best, null, "out of reach: no start to offer");
  // a refusal that is not a design specification's is left to the engine's own words
  assert.equal(explainFailure({ code: "BAD_INPUT", message: "x" }), null);
});

test("the time limit: where it stopped and the best point, which Use as start takes as the guess", () => {
  const fs = ethylAcetate();
  const r = run({ capability: "solve_flowsheet", input: { flowsheet: setSolver(fs, { timeLimit_s: 0.01 }) } });
  assert.equal(r.outcome, "out_of_time");
  const x = explainFailure(r.error, fs);
  assert.equal(x.kind, "time");
  assert.match(x.lines.join(" "), /Stopped while calculating/);
  assert.match(x.lines.join(" "), /Design specification PURITY: solve 1/);
  assert.match(x.lines.join(" "), /of the 0\.01 s allowed/);
  // the best point, as the engine gives it (error.details.best; src/flowsheet/design-specs.js, bestSoFar)
  const err = { code: "OUT_OF_TIME", message: "", details: { where: { block: "V1" }, designSpecs: ["PURITY"], solve: 4, at: { PURITY: 2 },
    best: { at: { PURITY: 1.5 }, reached: { PURITY: 0.9499 }, asked: { PURITY: 0.95 } }, timing: { total_s: 2, timeLimit_s: 2 } } };
  const y = explainFailure(err, fs);
  assert.deepEqual(y.best, { PURITY: 1.5 });
  assert.match(y.lines.join(" "), /best point so far F2 molar flow \(ethanol\) = 1\.5, where the target is 0\.9499 \(asked 0\.95\)/);
  assert.equal(useAsStart(fs, y.best).designSpecs[0].vary.guess, 1.5);
  // kept inside the bounds
  assert.equal(useAsStart(fs, { PURITY: 99 }).designSpecs[0].vary.guess, 50);
  // the run from there meets it
  const again = run({ capability: "solve_flowsheet", input: { flowsheet: useAsStart(fs, y.best) } });
  assert.equal(again.outcome, "ok");
  assert.equal(again.value.designSpecs[0].met, true);
});

test("the solve settings: columns start from their last answer (default, not written) or the beginning; the time limit", () => {
  const fs = columnFlowsheet();
  const cold = setSolver(fs, { columnRestart: "cold", timeLimit_s: 30 });
  assert.deepEqual(cold.solver, { columnRestart: "cold", timeLimit_s: 30 });
  assert.ok(!("solver" in setSolver(cold, { columnRestart: "previous", timeLimit_s: null })), "the defaults are not written");
  assert.throws(() => setSolver(fs, { timeLimit_s: -1 }), /positive/);
  assert.throws(() => setSolver(fs, { columnRestart: "warm" }), /previous or cold/);
  // the engine takes both, and says which start it used
  const r = run({ capability: "solve_flowsheet", input: { flowsheet: withPurity(cold) } });
  assert.equal(r.outcome, "ok", r.error?.message);
  assert.equal(r.run.timing.columnRestart, "cold");
  assert.equal(r.run.timing.timeLimit_s, 30);
});

test("Restart from the beginning: one run with this column from its own start (solver.coldColumns), the same answer", () => {
  const fs = withPurity();
  const once = coldRun(fs, "C1");
  assert.deepEqual(once.solver.coldColumns, ["C1"]);
  assert.equal(once.solver.columnRestart, undefined, "the run-wide setting is not touched");
  assert.equal(fs.solver?.coldColumns, undefined, "the flowsheet itself is unchanged");
  const warm = run({ capability: "solve_flowsheet", input: { flowsheet: fs } });
  const coldR = run({ capability: "solve_flowsheet", input: { flowsheet: once } });
  assert.equal(warm.run.timing.coldColumns, undefined);
  assert.deepEqual(coldR.run.timing.coldColumns, ["C1"]);
  assert.ok(Math.abs(warm.value.designSpecs[0].varied.value - coldR.value.designSpecs[0].varied.value) < 1e-4, "the same reflux ratio either way");
});

test("the column's two-liquid stage model and its feed's second liquid write the engine's keys", () => {
  const fs = columnFlowsheet(), spec = () => fs.blocks.find(b => b.id === "C1").spec;
  // the two-liquid stage model needs phases "VLL"; going back to one liquid drops it, else the engine refuses the column
  const smooth = setSpec(fs, "C1", { phases: "VLL", two_liquid_stage: "smooth" });
  const back = setSpec(smooth, "C1", phasesPatch(spec(), "VL"));
  assert.ok(!("two_liquid_stage" in back.blocks.find(b => b.id === "C1").spec));
  assert.ok(!("phases" in back.blocks.find(b => b.id === "C1").spec));
  const stale = setSpec(smooth, "C1", { phases: null });
  assert.throws(() => runFlowsheet(stale), /two_liquid_stage/);
  assert.equal(runFlowsheet(back).blocks.C1.type, "column");
  // where a feed's second liquid goes: "stages" (the default) is not written, nor its limit
  const top = setSpec(fs, "C1", { ...feedSecondLiquidPatch("top"), feed_second_liquid_limit: 0.02 });
  assert.equal(top.blocks.find(b => b.id === "C1").spec.feed_second_liquid, "top");
  const stages = setSpec(top, "C1", feedSecondLiquidPatch("stages"));
  assert.ok(!("feed_second_liquid" in stages.blocks.find(b => b.id === "C1").spec));
  assert.ok(!("feed_second_liquid_limit" in stages.blocks.find(b => b.id === "C1").spec));
  // a one-liquid feed: nothing bypasses, and the engine says so
  const r = runFlowsheet(top);
  assert.match(r.blocks.C1.notes.join(" "), /nothing bypasses the stages/);
  assert.deepEqual(defaultBounds("vapour_share", 0.2), { min: 0.001, max: 0.999 });
});

test("the project file keeps every new control: design specifications, the solve settings, the column's options", () => {
  let fs = withPurity(setSolver(columnFlowsheet(), { columnRestart: "cold", timeLimit_s: 45 }));
  fs = setSpec(fs, "C1", { phases: "VLL", two_liquid_stage: "smooth", feed_second_liquid: "bottom", feed_second_liquid_limit: 0.02 });
  fs = useAsStart(fs, { DS1: 2.5 });
  const state = { ...initialState({ components: [] }), workspace: "flowsheet", view: "flowsheet", flowsheet: fs };
  const doc = projectOf(state, { version: "test" });
  assert.ok(doc.fugacity_project >= 10 && doc.fugacity_project <= PROJECT_FORMAT, "design specifications need format 10");
  const text = JSON.stringify(doc);
  const back = stateFromProject(readProject(text)).flowsheet;
  assert.deepEqual(back.designSpecs, fs.designSpecs);
  assert.equal(back.solver.columnRestart, "cold");
  assert.equal(back.solver.timeLimit_s, 45);
  const c = back.blocks.find(b => b.id === "C1").spec;
  assert.equal(c.two_liquid_stage, "smooth");
  assert.equal(c.feed_second_liquid, "bottom");
  assert.equal(c.feed_second_liquid_limit, 0.02);
  // a project with none of them keeps its older format
  const plain = projectOf({ ...state, flowsheet: columnFlowsheet() }, { version: "test" });
  assert.ok(plain.fugacity_project < 10);
  assert.ok(!("solver" in plain.flowsheet) || !("columnRestart" in plain.flowsheet.solver));
});

test("a column's Restart button (the workbench's path): only that column from its own start, the other keeps its last answer", () => {
  // two rigorous columns in one recycle (methanol + water, NRTL with an ideal vapour: polar liquids at low pressure,
  // docs/METHOD_SELECTION.md rules 3 and 7), solved by the workspace as on the page
  const fs = {
    components: ["methanol", "water"], thermo: { model: "NRTL", vapour: "ideal" },
    blocks: [
      { id: "F1", type: "feed", x: 0, y: 0, spec: { flow_kmol_h: { methanol: 40, water: 60 }, T_K: 340, P_kPa: 101.325 } },
      { id: "M1", type: "mixer", x: 100, y: 0 },
      { id: "C1", type: "column", x: 200, y: 0, spec: { mode: "rigorous", stages: 10, feed_stage: 5, P_kPa: 101.325, condenser: "total", reflux_ratio: 2, distillate_kmol_h: 50 } },
      { id: "C2", type: "column", x: 300, y: 0, spec: { mode: "rigorous", stages: 8, feed_stage: 4, P_kPa: 101.325, condenser: "total", reflux_ratio: 2, distillate_kmol_h: 35 } },
      { id: "S1", type: "splitter", x: 400, y: 0, spec: { fractions: [0.4, "rest"] } },
      { id: "P1", type: "product", x: 500, y: 0 }, { id: "P2", type: "product", x: 300, y: 100 }, { id: "P3", type: "product", x: 400, y: 100 },
    ],
    streams: [
      { id: "A", from: "F1.out", to: "M1.in" }, { id: "B", from: "M1.out", to: "C1.in" }, { id: "D", from: "C1.distillate", to: "C2.in" },
      { id: "W", from: "C1.bottoms", to: "P2.in" }, { id: "D2", from: "C2.distillate", to: "S1.in" }, { id: "W2", from: "C2.bottoms", to: "P3.in" },
      { id: "R", from: "S1.out", to: "M1.in", tear: true }, { id: "E", from: "S1.out", to: "P1.in" },
    ],
  };
  const state = { ...initialState(), workspace: "flowsheet", flowsheet: fs }, ui = {};
  const WARM = "previous solution";
  const before = solution(state, ui);
  assert.equal(before.error, null);
  assert.equal(before.cold, null);
  assert.equal(before.result.blocks.C2.state.solver.start, WARM);
  restartColumn(state, ui, () => {}, "C2");
  const after = solution(state, ui);
  assert.equal(after.error, null);
  assert.equal(after.cold, "C2", "the Results panel can say which column was restarted");
  assert.deepEqual(after.timing.coldColumns, ["C2"]);
  assert.equal(after.result.blocks.C1.state.solver.start, WARM, "the other column keeps its last answer");
  assert.notEqual(after.result.blocks.C2.state.solver.start, WARM, "the restarted column from its own start");
  assert.equal(state.flowsheet.solver, undefined, "nothing written into the project");
  // the next solve (a change) is as before: no column cold
  const changed = { ...state, flowsheet: { ...fs, blocks: fs.blocks.map(b => (b.id === "C1" ? { ...b, spec: { ...b.spec, reflux_ratio: 2.1 } } : b)) } };
  const next = solution(changed, ui);
  assert.equal(next.cold, null);
  assert.equal(next.timing.coldColumns, undefined);
});

test("the workbench keeps each column's last profile between solves: reused, dropped for the column restarted, not for a changed column", () => {
  // two rigorous columns in series, no recycle: each is calculated once per solve, so only a kept profile can start it
  // warm (methanol + water, NRTL with an ideal vapour: docs/METHOD_SELECTION.md rules 3 and 7)
  const fs0 = {
    components: ["methanol", "water"], thermo: { model: "NRTL", vapour: "ideal" },
    blocks: [
      { id: "F1", type: "feed", x: 0, y: 0, spec: { flow_kmol_h: { methanol: 50, water: 50 }, T_K: 340, P_kPa: 101.325 } },
      { id: "C1", type: "column", x: 150, y: 0, spec: { mode: "rigorous", stages: 12, feed_stage: 6, P_kPa: 101.325, condenser: "total", reflux_ratio: 3, distillate_kmol_h: 60 } },
      { id: "C2", type: "column", x: 300, y: 0, spec: { mode: "rigorous", stages: 10, feed_stage: 5, P_kPa: 101.325, condenser: "total", reflux_ratio: 2, distillate_kmol_h: 40 } },
      { id: "P1", type: "product", x: 450, y: 0 }, { id: "P2", type: "product", x: 300, y: 100 }, { id: "P3", type: "product", x: 450, y: 100 },
    ],
    streams: [
      { id: "S1", from: "F1.out", to: "C1.in" }, { id: "S2", from: "C1.distillate", to: "C2.in" }, { id: "S3", from: "C1.bottoms", to: "P2.in" },
      { id: "S4", from: "C2.distillate", to: "P1.in" }, { id: "S5", from: "C2.bottoms", to: "P3.in" },
    ],
  };
  const WARM = "previous solution";
  const withSpec = (fs, id, patch) => ({ ...fs, blocks: fs.blocks.map(b => (b.id === id ? { ...b, spec: { ...b.spec, ...patch } } : b)) });
  const ui = {};
  const solve = fs => solution({ ...initialState(), workspace: "flowsheet", flowsheet: fs }, ui);
  const starts = s => [s.result.blocks.C1.state.solver.start === WARM, s.result.blocks.C2.state.solver.start === WARM];
  const first = solve(fs0);
  assert.equal(first.error, null);
  assert.deepEqual(starts(first), [false, false], "a first solve: each column from its own start");
  assert.ok(ui.fs.profiles.C1 && ui.fs.profiles.C2, "both profiles kept, in memory");
  // a change of a number: both columns start from their last answers
  const fs1 = withSpec(fs0, "C1", { reflux_ratio: 3.2 });
  const second = solve(fs1);
  assert.equal(second.error, null);
  assert.deepEqual(starts(second), [true, true]);
  // the same answer as from their own starts
  const fresh = solution({ ...initialState(), workspace: "flowsheet", flowsheet: fs1 }, {});
  assert.ok(Math.abs(second.result.streams.S4.flows[0] - fresh.result.streams.S4.flows[0]) < 1e-6 * fresh.result.streams.S4.F_kmol_h);
  // C2's Restart: only C2 from its own start, C1 from its last answer
  const state1 = { ...initialState(), workspace: "flowsheet", flowsheet: fs1 };
  restartColumn(state1, ui, () => {}, "C2");
  const restarted = solution(state1, ui);
  assert.deepEqual(starts(restarted), [true, false]);
  // C2 keeps the profile of that run: the next change starts both warm again
  const third = solve(withSpec(fs1, "C1", { reflux_ratio: 3.1 }));
  assert.deepEqual(starts(third), [true, true]);
  // a changed column (more stages) does not reuse its profile: its own start, no error; the other keeps its own
  const fourth = solve(withSpec(withSpec(fs1, "C1", { reflux_ratio: 3.1 }), "C2", { stages: 12, feed_stage: 6 }));
  assert.equal(fourth.error, null);
  assert.deepEqual(starts(fourth), [true, false]);
  // nothing written into the project
  assert.equal(fs1.solver, undefined);
});
