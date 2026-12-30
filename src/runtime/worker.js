/**
 * The worker of the execution envelope (proposal 0015, section 9, contract 7; milestone M1, W9): a request runs in a
 * separate thread, a Web Worker in the browser (src/runtime/browser-worker.js) and a Node worker thread for the command
 * line and the MCP server (src/runtime/node-worker.js), so that a calculation can be stopped: a timer cannot interrupt
 * a loop on the same thread, but the thread that waits can end the worker.
 *
 *   superviseRun(request, connect, { onProgress }) → { id, result: Promise<result>, cancel() }
 *
 * connect(onResult, onFailure, onProgress) starts (or reuses) a worker, posts nothing yet, and returns { post(request),
 * terminate() }. limits.time_ms: 60 s when the request names none, longer where its flowsheet has a longer solver.timeLimit_s, no limit
 * when it is null (requestLimits in ./envelope.js). onProgress receives the engine's progress reports (src/util/progress.js); the caller's own onProgress gets each of them. The last one goes into an
 * "out_of_time" result: error.details.progress, and in words in error.message (CHEPTA-Lab EA-14). The result promise always resolves (never rejects), to:
 *   - the dispatcher's result, as the worker returned it, when it arrives in time and the run was not cancelled;
 *   - outcome "out_of_time" when limits.time_ms passes first: the worker is ended;
 *   - outcome "cancelled" when cancel() comes first: the worker is ended, and a result that arrives later is discarded;
 *   - outcome "error" when the worker itself fails (it could not start, or it died).
 * Such a result carries an error { code, message, where } like the dispatcher's, with code OUT_OF_TIME, CANCELLED or
 * WORKER_FAILED (codes of the runtime, not of the engine: the engine's codes are in src/util/errors.js), and the run record of
 * src/runtime/envelope.js.
 */
import pkg from "../../package.json" with { type: "json" };
import { hash64 } from "../api/hash.js";
import { requestLimits, LIMIT_DEFAULTS, newRun, endRun } from "./envelope.js";

/** The result of a run that the worker did not finish (out of time, cancelled, or the worker failed). */
export function unfinishedResult(request, run, outcome, message, progress = null) {
  const code = outcome === "out_of_time" ? "OUT_OF_TIME" : outcome === "cancelled" ? "CANCELLED" : "WORKER_FAILED";
  return { chepta_result: 1, capability: request?.capability ?? null, outcome,
    // (a rigorous column's search for its design specifications: its closest column so far, as details.best; CHEPTA-Lab M9)
    error: { code, message: progress ? `${message} ${progressText(progress)}` : message, where: [],
      ...(progress ? { details: { progress, ...(progress.column ? { best: progress.column } : {}) } } : {}) },
    reproduction: { library: pkg.version, input_hash: run.input_hash }, run: endRun(run, outcome === "cancelled" ? "cancelled" : "failed") };
}

const sci = v => (Number.isFinite(v) ? Number(v).toExponential(2) : String(v));
/**
 * The last progress report (src/util/progress.js) in words: each recycle loop, its tear streams, iterations and last
 * residual against the tolerance (CHEPTA-Lab EA-14).
 */
export function progressText(p) {
  // a design specification's solve (proposal 0027, (c); CHEPTA-Lab's request 18): which solve, at which value, the
  // bracket and the best point so far
  const d = p?.designSpec;
  const ds = d ? `When it was stopped, design specification${d.ids?.length > 1 ? "s" : ""} ${(d.ids ?? []).join(", ")} ${d.ids?.length > 1 ? "were" : "was"} in solve ${d.solve}, at ${d.at}${d.bracket ? `; the target bracketed between ${+Number(d.bracket[0]).toPrecision(6)} and ${+Number(d.bracket[1]).toPrecision(6)}` : ""}${d.best ? `; the best so far at ${Object.entries(d.best.at).map(([id, v]) => `${id} ${+Number(v).toPrecision(6)}`).join(", ")}, reaching ${Object.entries(d.best.reached).map(([id, v]) => `${+Number(v).toPrecision(6)} (asked ${+Number(d.best.asked[id]).toPrecision(6)})`).join(", ")}` : ""}.` : "";
  const loopText = progressLoops(p);
  const c = p?.column;
  const colText = c ? ` A rigorous column was searching for its design specifications: ${c.column_solves} columns tried in ${+Number(c.elapsed_s).toPrecision(3)} s; the closest so far ${c.specifications.map(q => `${q.label} ${+Number(q.reached).toPrecision(6)} (asked ${+Number(q.asked).toPrecision(6)})`).join(", ")}, at ${Object.entries(c.at).map(([k, v]) => `${k} ${+Number(v).toPrecision(6)}`).join(", ")} (error.details.best).` : "";
  return (ds ? `${ds}${loopText ? ` ${loopText.replace(/^When it was stopped, /, "In that solve, ")}` : ""}` : loopText) + colText;
}

function progressLoops(p) {
  if (p?.kind !== "flowsheet" || !Array.isArray(p.loops) || !p.loops.length) return "";
  const loops = p.loops.map(l => `the loop through ${l.blocks.join(", ")} (tear stream${l.tears.length > 1 ? "s" : ""} ${l.tears.join(", ")}) ${l.converged
    ? `had converged in ${l.iterations} iteration${l.iterations === 1 ? "" : "s"} (residual ${sci(l.residual)})`
    : `was at iteration ${l.iterations}${l.maxIterations ? ` of ${l.maxIterations}` : ""}, the tear stream${l.tears.length > 1 ? "s" : ""} changing by ${sci(l.residual)} per iteration (tolerance ${sci(l.tolerance)}${l.recent?.length > 1 ? `; the last ${l.recent.length}: ${l.recent.map(sci).join(", ")}` : ""})${l.strictOutside?.length ? `; its last pass used ${l.strictOutside.length === 1 ? "a record" : `${l.strictOutside.length} records`} outside ${l.strictOutside.length === 1 ? "its range" : "their ranges"}, which the strict range mode (strictRanges) will refuse in the answer if they remain (${l.strictOutside.join("; ")})` : ""}`}`);
  return `When it was stopped, ${loops.join("; ")}.`;
}

/** The input hash and limits of a request, as the dispatcher computes them (wrong limits: the worker says so). */
function runOf(request) {
  let limits;
  try { limits = requestLimits(request); } catch { limits = { ...LIMIT_DEFAULTS }; }
  let inputHash = null;
  try { inputHash = hash64({ capability: request?.capability ?? null, input: request?.input ?? {} }); } catch { /* not JSON: the worker says so */ }
  return newRun(inputHash, limits);
}

// a timer takes at most 2^31 - 1 ms and fires at once above that: a longer limit is waited for in pieces
const TIMER_MAX = 2147483647;

/** Run a request through a worker; see the top of this file. */
export function superviseRun(request, connect, { onProgress = null } = {}) {
  const run = runOf(request);
  let settle, timer = null, worker = null, finished = false, progress = null;
  const result = new Promise(resolve => { settle = resolve; });
  const finish = (r, end) => {
    if (finished) return;
    finished = true;
    if (timer) clearTimeout(timer);
    if (end && worker) { try { worker.terminate(); } catch { /* already gone */ } }
    settle(r);
  };
  try {
    worker = connect(r => finish(r, false), e => finish(unfinishedResult(request, run, "error",
      `CHEPTA's worker failed: ${e?.message ?? e}. Please report it with the request.`), true), p => {
      if (finished) return;
      if (p?.kind !== "unit") progress = p;   // (a unit report is for a screen only: the result keeps the last report of the loops)
      if (onProgress) { try { onProgress(p); } catch { /* a screen's error never stops a calculation */ } }
    });
    const expire = () => finish(unfinishedResult(request, run, "out_of_time",
      `The calculation did not finish within limits.time_ms = ${run.limits.time_ms} ms, and was stopped. Give it more time (limits.time_ms), or make the problem smaller.`, progress), true);
    const wait = left => { timer = setTimeout(() => (left > TIMER_MAX ? wait(left - TIMER_MAX) : expire()), Math.min(left, TIMER_MAX)); };
    if (run.limits.time_ms != null) wait(run.limits.time_ms);
    worker.post(request);
  } catch (e) {
    finish(unfinishedResult(request, run, "error", `CHEPTA's worker could not start: ${e?.message ?? e}.`), true);
  }
  return {
    id: run.id,
    result,
    cancel(reason = "The calculation was cancelled.") { finish(unfinishedResult(request, run, "cancelled", reason), true); },
  };
}
