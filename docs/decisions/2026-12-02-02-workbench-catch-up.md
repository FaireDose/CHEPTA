# 2026-12-02-02: The workbench caught up with the engine

Branch `claude/workbench-catch-up`, for release 0.6.4. Asked by the maintainer (2026-12-02, through the coordinator):
the workbench (`src/ui/`) is behind the engine; catch it up, "easy for users but powerful", with no solver switches
for users. Only `src/ui/`, its test and the documentation change; no engine number changes.

## What was built

1. **A Design specifications page** (CHEPTA-Lab's request 15; the maintainer: "like in Aspen or HYSYS, a master tab
   where you set fixed targets and the variables to vary"). A fourth Setup button, **Design specs (n)**, opens the page
   in the Inputs panel (`src/ui/design-specs-view.js`, logic in `src/ui/design-specs-logic.js`). Each specification:
   name; Vary (block, input, component or outlet/entry, lowest, highest, start); Until (stream or block, quantity,
   component, a value or a ratio to another quantity, the value to reach); tolerance. Only what the engine takes is
   offered (`VARIABLES` of `src/flowsheet/design-specs.js`, a column's numbers from `variableColumnKeys`, decision
   2026-11-26-08: a number the block's specification gives). Problems the page can see (a deleted block or stream, an
   input no longer given, reversed bounds) are named before the solve. Each answer (met, reached, asked, varied value,
   solves) is shown on the page and in the Results panel. The refusals (`unreachable` with the nearest value and the
   target at both bounds, `limit`, `undefined`, `discontinuous`, `no_effect`, `singular`, `stalled`) are put into plain
   words above the drawing, with what to do and the engine's message under it.
2. **The column form**: **Restart from the beginning** (a button on every rigorous column, absorber and stripper):
   solves again once with `solver.columnRestart: "cold"`. The engine allows this per run only, not per column, so every
   column restarts, and the hint says so; the Results panel says the shown results were solved that way. The
   **two-liquid stage model** (`two_liquid_stage`: Split, the default, or Smooth), shown with "Look for two liquids";
   one liquid removes it (the engine refuses it without `phases: "VLL"`). **Where a feed's second liquid goes**
   (`feed_second_liquid`: onto the stages, the default; to the top; to the bottom; decision 2026-11-17-01), with the
   largest share that may go around (`feed_second_liquid_limit`, empty: 0.01).
3. **Solve settings** on the Method page: "Columns start from: their last answer / the beginning"
   (`solver.columnRestart`; the default "previous" is not written) and the **Time limit** in seconds
   (`solver.timeLimit_s`). When it passes, the drawing shows where the solve stopped and the best point
   (`error.details.best`), with **Use as start**, which gives each design specification that value as its start
   (inside its bounds). The same button appears for a refusal that has a best point.

4. A small fix seen in the browser check: a long value in the Results panel's table (the solve time with its
   design-specification solves) now wraps; before, it widened the panel past its edge.

There is no switch for the exchanger duty predictor (removed by decision).

## Project file

No new format. Every key written is one the engine of 0.6.3 already reads in format 12 (`designSpecs` since format 10;
`solver.columnRestart`, `solver.timeLimit_s`, `two_liquid_stage`, `feed_second_liquid` in 0.6.3). The defaults are not
written, so a project that uses none of them is unchanged. PR #280 (format 13) does not touch these keys.

## Checks

- `test/workbench-catch-up.test.js` (9 tests): what may be varied; add, edit, remove and the engine's answer; the
  page's own problem list; a refusal in words (the ethyl acetate example asked 0.9999); the time limit (a real 0.01 s
  run, and the engine's best-point shape) and Use as start, after which the solve meets the target; the solve
  settings written and read by the engine (`run.timing.columnRestart`); the cold run gives the same reflux ratio; the
  column's two keys and the engine's refusal of a stale `two_liquid_stage`; the project round trip of every new key.
- In Chromium (Playwright), at 1280 px and 375 px, light and dark: a benzene + toluene rigorous column (Peng-Robinson,
  as the Column workspace's example) with one design specification, the reflux ratio that holds the distillate at
  98 mol % benzene (met at R = 1.716 in 8 solves); also the same asked 0.9999 within R ≤ 2.5 (refused, out of reach) and
  with a 0.25 s time limit (stopped, best point shown). No page errors, no sideways scroll. Screenshots (half size) in
  `docs/ui-review/2026-12-02-workbench-catch-up/`.

## To decide (the maintainer)

- Restart per column: the engine restarts every column of the run. Recommended: keep it so (one button, plain
  words); a per-column restart needs an engine change, for a later release if Lab asks for it.
- The design specifications' solve limits (`solver.designSpecIterations`) have no control. Recommended: leave them out
  (the defaults are enough; "no solver switches").
