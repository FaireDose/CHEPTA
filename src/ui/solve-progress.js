/**
 * What the screen says about a solve that takes time (decision 2026-12-29-08): while it runs, the time that has passed and where the calculation is,
 * beside the Stop button; after it was stopped, that it was not finished, which is another thing than "did not converge".
 *
 * The place comes from the progress reports of the engine (src/util/progress.js), sent by the worker: they are only noted here (noteReport), and once a
 * second the text of two spans is changed. Nothing else is drawn again, so typing, focus and the drawing are left alone.
 *
 * The first part is DOM-free (tested in test/solve-time.test.js). A view helper (layer 6).
 */
import { h } from "./dom.js";
import { blockName, streamName } from "./flowsheet-logic.js";

/** A time as a person says it: "0 s", "42 s", "1 min 24 s", "1 h 2 min"; below 10 s after the end with `fine`: "0.35 s". */
export function timeText(s, { fine = false } = {}) {
  if (fine && s < 10) return `${+Number(s).toPrecision(2)} s`;
  const t = Math.max(0, Math.floor(s));
  if (t < 60) return `${t} s`;
  if (t < 3600) return `${Math.floor(t / 60)} min${t % 60 ? ` ${t % 60} s` : ""}`;
  return `${Math.floor(t / 3600)} h${Math.floor((t % 3600) / 60) ? ` ${Math.floor((t % 3600) / 60)} min` : ""}`;
}

/** Note a progress report in `at` = { unit, report, column }: the unit now calculated, the last report of the recycles, a column's search. */
export function noteReport(at, p) {
  if (p?.kind === "unit") { at.unit = p.unit; at.column = null; }
  else if (p?.kind === "column") at.column = p.column ?? null;
  else if (p?.kind === "flowsheet") at.report = p;
  return at;
}

/** Where the calculation is, in words: "design specification DS1, try 3, recycle S7, round 12, unit T1"; "" before the first report. */
export function whereText(at, fs) {
  const said = [], l = at?.report?.loops?.at(-1), d = at?.report?.designSpec, unit = at?.unit;
  const block = id => blockName(fs?.blocks?.find(b => b.id === id)) ?? id, stream = id => { const s = fs?.streams?.find(x => x.id === id); return s ? streamName(s) : id; };
  if (d) said.push(`design specification${d.ids?.length > 1 ? "s" : ""} ${(d.ids ?? []).join(", ")}, try ${d.solve}`);
  // the recycle whose units are calculated now (the last report stays when the calculation has gone on to the units after it)
  if (l && !l.converged && (unit == null || l.blocks?.includes(unit))) {
    const names = l.tears.slice(0, 3).map(stream).join(", ") + (l.tears.length > 3 ? ` and ${l.tears.length - 3} more` : "");
    said.push(`recycle ${names}, ${l.jacobian ? `preparing the next round (${l.jacobian.pass} of ${l.jacobian.of})` : `round ${l.iterations + 1}`}`);
  }
  if (unit != null) said.push(`unit ${block(unit)}${at.column?.column_solves ? ` (try ${at.column.column_solves} for its specifications)` : ""}`);
  return said.join(", ");
}

/** The cached failure of a solve that was stopped, for explainFailure (design-specs-logic.js): by the person, or by the time limit from outside. */
export const stoppedFailure = (r, { ran_s, at, fs }) => ({ code: r.outcome === "cancelled" ? "CANCELLED" : "OUT_OF_TIME", details: { ...(r.error?.details ?? {}), ran_s, at_words: whereText(at, fs) } });

// ---------------------------------------------------------------- the line beside Stop

const clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** What a running solve keeps for its line: when it began and where it is. end() stops the ticking. */
export function solveWatch(fs) {
  const t0 = clock(), at = {};
  let time = null, place = null, timer = null;
  const watch = {
    at, seconds: () => (clock() - t0) / 1000,
    note: p => { noteReport(at, p); },
    tick: () => {
      if (!time) return;
      const t = timeText(watch.seconds()), w = whereText(at, fs);
      if (time.textContent !== t) time.textContent = t;
      if (place.textContent !== w) place.textContent = w;
    },
    /** The line, made again at each drawing of the canvas. The numbers are not read out as they change (aria-live off); a screen reader hears
     *  "Solving in the background" once and can go to the line at any time. */
    line: (fk, onStop) => {
      time = h("span", { class: "fa-solving-time" }); place = h("span", { class: "fa-solving-place" });
      watch.tick();
      timer ??= setInterval(watch.tick, 1000);
      return h("div", { class: "fa-in-hint fa-solving", role: "status", "data-fk": `${fk}-solving` }, h("span", {}, "Solving in the background… "),
        h("span", { class: "fa-solving-now", "aria-live": "off", "data-fk": `${fk}-solving-now` }, time, place),
        h("button", { type: "button", class: "fa-mini", "data-fk": `${fk}-stop`, on: { click: onStop } }, "Stop"));
    },
    end: () => { clearInterval(timer); timer = time = place = null; },
  };
  return watch;
}
