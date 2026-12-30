// The time of a solve and its limits (decision 2026-12-29-08): the screen has no limit unless one is typed, a limit saved in a project is not cut by the
// default of 60 s, a page without workers never runs without a limit; and what the screen says meanwhile and after a stop.
// Method: the example projects as they are (docs/METHOD_SELECTION.md). The page itself: scripts/check-solve-time-screen.mjs, in a browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { requestLimits, checkLimits, SAVED_LIMIT_MARGIN_MS } from "../src/runtime/envelope.js";
import { superviseRun } from "../src/runtime/worker.js";
import { startRun, runOnPage } from "../src/runtime/browser-worker.js";
import { setProgressSink, withTimeLimit, limitInForce } from "../src/util/progress.js";
import { run } from "../src/api/dispatcher.js";
import { explainFailure } from "../src/ui/design-specs-logic.js";
import { timeText, noteReport, whereText, stoppedFailure } from "../src/ui/solve-progress.js";
import { solution } from "../src/ui/flowsheet-view.js";
import { initialState } from "../src/ui/app-logic.js";
import { notYet } from "../src/ui/energy-logic.js";

const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
const project = read("examples/flowsheet-recycle.chepta.json"), fs = project.flowsheet;
const withLimit = (s, base = fs) => ({ ...base, solver: { ...(base.solver ?? {}), timeLimit_s: s } });
const request = (flowsheet, limits) => ({ capability: "solve_flowsheet", input: { flowsheet }, ...(limits ? { limits } : {}) });
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** A worker that never answers (or answers after `ms`), and says whether it was ended. */
const fake = (ms = null, reports = []) => { const w = { ended: false }; w.connect = (onResult, _fail, onProgress) => ({ post: () => { reports.forEach(onProgress); if (ms != null) setTimeout(() => onResult({ outcome: "ok" }), ms); }, terminate: () => { w.ended = true; } }); return w; };

test("limits: 60 s by default, a longer saved limit is not cut, a given time_ms holds, null is no limit", () => {
  assert.deepEqual(requestLimits(request(fs)), { time_ms: 60000 });
  assert.equal(requestLimits(request(withLimit(300))).time_ms, 300000 + SAVED_LIMIT_MARGIN_MS);
  assert.equal(requestLimits({ input: { project: { flowsheet: withLimit(300) } } }).time_ms, 300000 + SAVED_LIMIT_MARGIN_MS);
  assert.equal(requestLimits({ input: { project: JSON.stringify({ flowsheet: withLimit(300) }) } }).time_ms, 300000 + SAVED_LIMIT_MARGIN_MS);
  assert.equal(requestLimits(request(withLimit(5))).time_ms, 60000, "a shorter one is kept by the engine");
  assert.equal(requestLimits(request(withLimit(300), { time_ms: 50 })).time_ms, 50);
  assert.equal(requestLimits(request(withLimit(300), { time_ms: null })).time_ms, null);
  for (const v of [Infinity, NaN, 0, -1, "60", undefined]) assert.throws(() => checkLimits({ time_ms: v }), /positive number of milliseconds, or null/);
  const big = requestLimits(request(withLimit(1e300))); assert.ok(Number.isFinite(big.time_ms)); assert.deepEqual(JSON.parse(JSON.stringify(big)), big);
  assert.equal(run(request(withLimit(300))).run.limits.time_ms, 300000 + SAVED_LIMIT_MARGIN_MS, "the run record says the same");
});

test("the supervisor: a saved limit of 300 s with time_ms 50 ends after 50 ms; no limit and a limit above 2^31 ms do not end at once", async () => {
  const a = fake(), r = await superviseRun(request(withLimit(300), { time_ms: 50 }), a.connect).result;
  assert.equal(r.outcome, "out_of_time"); assert.ok(a.ended);
  for (const limits of [{ time_ms: null }, { time_ms: 3e9 }]) {
    const b = fake(80); assert.equal((await superviseRun(request(fs, limits), b.connect).result).outcome, "ok"); assert.ok(!b.ended);
  }
  const c = fake(), h = superviseRun(request(fs, { time_ms: null }), c.connect); await sleep(30); h.cancel("stopped"); assert.equal((await h.result).outcome, "cancelled"); assert.ok(c.ended);
});

test("the caller gets every report; the result keeps the last one of the loops, not the unit", async () => {
  const loops = { kind: "flowsheet", loops: [{ blocks: ["M1"], tears: ["S2"], iterations: 1, residual: 1, tolerance: 1e-8, converged: false }] }, got = [];
  const r = await superviseRun(request(fs, { time_ms: 30 }), fake(null, [loops, { kind: "unit", unit: "M1" }]).connect, { onProgress: p => { got.push(p.kind); throw new Error("a screen's error"); } }).result;
  assert.deepEqual(got, ["flowsheet", "unit"]); assert.deepEqual(r.error.details.progress, loops);
});

test("the engine says the unit only to a sink that asks for it, and the answer is the same", () => {
  const plain = [], units = [], value = r => JSON.stringify(r.value);
  let before = setProgressSink(p => plain.push(p.kind)); let a; try { a = run(request(fs)); } finally { setProgressSink(before); }
  before = setProgressSink(p => { if (p.kind === "unit") units.push(p.unit); }, { units: true }); let b; try { b = run(request(fs)); } finally { setProgressSink(before); }
  assert.ok(plain.length && !plain.includes("unit")); assert.ok(units.length > fs.blocks.length); assert.ok(units.every(u => fs.blocks.some(x => x.id === u))); assert.equal(value(a), value(b));
});

test("a page without workers: a limit always holds, also when none is asked for", async () => {
  const short = await startRun(request(fs, { time_ms: 0.001 })).result;
  assert.equal(short.outcome, "out_of_time"); assert.equal(short.run.worker, false); assert.match(short.error.message, /limits\.time_ms\) passed/); assert.equal(short.error.details.limit_s, 1e-6);
  assert.equal(runOnPage(request(fs, { time_ms: null })).outcome, "ok");
  // the limit in force while it runs: read from inside, by the engine's reports
  const inForce = r => { let v; const before = setProgressSink(() => { v ??= limitInForce(); }, { units: true }); try { runOnPage(r); } finally { setProgressSink(before); } return v; };
  assert.equal(inForce(request(fs, { time_ms: null })), 60); assert.equal(inForce(request(withLimit(300), { time_ms: null })), 300); assert.equal(inForce(request(withLimit(300))), 300);
  assert.equal(limitInForce(), null); assert.equal(withTimeLimit(5, () => withTimeLimit(9, limitInForce)), 5);
});

test("the line while it solves: the time and the place in words", () => {
  assert.deepEqual([0, 42.9, 60, 84, 3600, 3725].map(s => timeText(s)), ["0 s", "42 s", "1 min", "1 min 24 s", "1 h", "1 h 2 min"]);
  const at = {}, tear = fs.streams.find(s => s.tear) ?? fs.streams[0], [u, v] = fs.blocks.filter(b => !["feed", "product"].includes(b.type)).map(b => b.id), note = p => whereText(noteReport(at, p), fs);
  const loop = more => ({ kind: "flowsheet", loops: [{ blocks: [u], tears: [tear.id], iterations: 11, converged: false, ...more }] });
  assert.equal(whereText({}, fs), ""); assert.match(note({ kind: "unit", unit: u }), new RegExp(`^unit ${u}$`));
  assert.equal(note(loop()), `recycle ${tear.id}, round 12, unit ${u}`);
  assert.equal(note(loop({ jacobian: { pass: 3, of: 8 } })), `recycle ${tear.id}, preparing the next round (3 of 8), unit ${u}`);
  assert.equal(note({ kind: "unit", unit: v }), `unit ${v}`, "a unit after the recycle: the recycle is done");
  assert.match(note({ ...loop(), designSpec: { ids: ["DS1"], solve: 3 } }), /^design specification DS1, try 3, /);
  assert.match(note({ kind: "column", column: { column_solves: 8 } }), /\(try 8 for its specifications\)$/); assert.doesNotMatch(note({ kind: "unit", unit: u }), /try 8/);
});

test("not finished reads differently from did not converge, and names the field, not the keys of a file", () => {
  const keys = /limits|time_ms|timeLimit|solver\./;
  const mine = explainFailure(stoppedFailure({ outcome: "cancelled", error: { message: "x" } }, { ran_s: 84, at: { unit: "FL1" }, fs }), fs);
  assert.equal(mine.title, "Not finished: you stopped the calculation"); assert.match(mine.lines.join(" "), /ran for 1 min 24 s and was at: unit FL1/);
  const outside = explainFailure(stoppedFailure({ outcome: "out_of_time", error: { message: "limits.time_ms" } }, { ran_s: 310, at: { unit: "FL1" }, fs }), withLimit(300));
  assert.match(outside.title, /^Not finished: stopped at the time limit of 300 s$/); assert.match(outside.lines.join(" "), /Stopped at: unit FL1\..*field "Time limit" \(Method page/);
  // on a page without workers (here: Node), through the workspace itself
  const state = flowsheet => ({ ...initialState(), workspace: "flowsheet", flowsheet }), late = solution(state(withLimit(1e-6)), {});
  assert.ok(late.unfinished && !late.result && !late.diverged); assert.match(late.error, /^Not finished: stopped at the time limit/); assert.equal(notYet(late)[0], "The calculation was not finished.");
  const page = explainFailure(startedOnPage(), fs); assert.match(page.lines.join(" "), /This page cannot calculate in the background/);
  for (const t of [mine, outside, page]) assert.doesNotMatch([t.title, ...t.lines].join(" "), keys); assert.doesNotMatch(late.error, keys);
  const never = solution(state({ ...fs, solver: { ...(fs.solver ?? {}), maxIterations: 1, method: "direct" } }), {});
  assert.ok(never.diverged && !never.unfinished); assert.doesNotMatch(never.error, /Not finished/);
});
const startedOnPage = () => { const r = runOnPage(request(fs, { time_ms: 0.001 })); return { code: r.error.code, details: r.error.details }; };
