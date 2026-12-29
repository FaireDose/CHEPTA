/**
 * The execution envelope of a calculation (proposal 0015, section 9, contract 7): every run has an id, the hash of its
 * input, its limits and its status, and a run that was cancelled, or overtaken by a newer revision of the same input,
 * has its result discarded.
 *
 * Statuses: "running", "done", "failed", "cancelled". In M0 a run is synchronous, on the caller's thread: cancelling it
 * before it starts stops it, and `time_ms` is recorded with the elapsed time but cannot stop a calculation in progress
 * (a timer cannot interrupt a loop on the same thread). The worker of milestone M1 (W9) stops a run by ending its
 * worker, a Web Worker in the browser and a Node worker thread for the command line and the MCP server, and turns an
 * exceeded `time_ms` into the outcome "out_of_time".
 */
import { fail } from "../util/errors.js";

export const RUN_STATUSES = Object.freeze(["running", "done", "failed", "cancelled"]);
/** The default limits: 60 s of calculation, for a request that names none (command line, assistants, a page's own requests). The workbench asks
 *  for no limit (time_ms: null): there a person watches the time and has a Stop button (decision 2026-12-29-08). */
export const LIMIT_DEFAULTS = Object.freeze({ time_ms: 60000 });
/** What the outer limit leaves on top of a time limit saved in the flowsheet (solver.timeLimit_s), which the engine keeps itself and explains
 *  better: the outer one then ends only a calculation stuck in one long step. */
export const SAVED_LIMIT_MARGIN_MS = 10000;

let counter = 0;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** Check the limits of a request: { time_ms } (a positive number, or null for no limit); unknown keys are refused. */
export function checkLimits(limits) {
  if (limits == null) return { ...LIMIT_DEFAULTS };
  if (typeof limits !== "object" || Array.isArray(limits)) throw fail("BAD_INPUT", "limits must be an object such as { \"time_ms\": 60000 }.");
  const bad = Object.keys(limits).filter(k => !(k in LIMIT_DEFAULTS));
  if (bad.length) throw fail("BAD_INPUT", `limits: unknown key ${bad.map(k => `"${k}"`).join(", ")}. Known: ${Object.keys(LIMIT_DEFAULTS).join(", ")}.`);
  const out = { ...LIMIT_DEFAULTS, ...limits };
  if (out.time_ms !== null && !(Number.isFinite(out.time_ms) && out.time_ms > 0)) throw fail("BAD_INPUT", `limits.time_ms must be a positive number of milliseconds, or null for no limit (got ${JSON.stringify(limits.time_ms)}).`);
  return out;
}

/** The time limit saved in the flowsheet of a request's input (solver.timeLimit_s), in ms; null when there is none (a wrong one is the engine's to refuse). */
export function savedLimit_ms(input) {
  let p = input?.project;
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = null; } }
  const s = (input?.flowsheet ?? p?.flowsheet)?.solver?.timeLimit_s;
  return typeof s === "number" && s > 0 && Number.isFinite(s) ? Math.min(1000 * s, Number.MAX_SAFE_INTEGER / 2) : null;
}

/** The limits a request runs with. A time_ms that is given holds; the default does not cut off a longer limit saved in the project. */
export function requestLimits(request) {
  const out = checkLimits(request?.limits), saved = savedLimit_ms(request?.input);
  if (saved == null || (request?.limits != null && "time_ms" in request.limits)) return out;
  return { ...out, time_ms: Math.max(out.time_ms, saved + SAVED_LIMIT_MARGIN_MS) };
}

/** A new run of an input (by its hash), with its limits. */
export function newRun(inputHash, limits = null) {
  counter += 1;
  return { id: `run-${Date.now().toString(36)}-${counter}`, input_hash: inputHash, limits: checkLimits(limits), status: "running", started: now() };
}

/** End a run: "done", "failed" or "cancelled"; a run already cancelled stays cancelled. Returns its public record. */
export function endRun(run, status) {
  if (!RUN_STATUSES.includes(status) || status === "running") throw new Error(`Internal: a run cannot end as "${status}".`);
  if (run.status === "running") run.status = status;
  run.elapsed_ms = now() - run.started;
  return runRecord(run);
}

/** Cancel a run: its result, when it comes, is discarded. */
export function cancelRun(run) {
  if (run.status === "running") run.status = "cancelled";
}

/** What a result says about its run: id, input hash, limits, status and elapsed time. */
export const runRecord = run => ({ id: run.id, input_hash: run.input_hash, limits: { ...run.limits }, status: run.status,
  ...(run.elapsed_ms != null ? { elapsed_ms: run.elapsed_ms } : {}) });

/**
 * A gate for results that arrive late: begin(key) starts a run for the current revision of an input (the project the
 * user is editing); accept(run) is true only for the latest run begun and not cancelled, so the result of an older
 * revision is never shown.
 */
export function resultGate() {
  let latest = null;
  return {
    begin(inputHash, limits = null) { if (latest) cancelRun(latest); latest = newRun(inputHash, limits); return latest; },
    accept(run) { return run === latest && run.status !== "cancelled"; },
  };
}
