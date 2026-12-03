# 2026-12-02-02: The workbench caught up with the engine

Branch `claude/workbench-catch-up`, for release 0.6.4. Asked by the maintainer (2026-12-02, through the coordinator):
the workbench (`src/ui/`) is behind the engine; catch it up, "easy for users but powerful", with no solver switches
for users. Only `src/ui/`, its test and the documentation change; no engine number changes. Second round below: one engine key, `solver.coldColumns`.

## What was built

1. **A Design specifications page** (CHEPTA-Lab's request 15; the maintainer: "a master tab where you set fixed
   targets and the variables to vary"). A fourth Setup button, **Design specs (n)**, opens the page (first in the Inputs
   panel; a main view since the second round, below) (`src/ui/design-specs-view.js`, logic in `src/ui/design-specs-logic.js`). Each specification:
   name; Vary (block, input, component or outlet/entry, lowest, highest, start); Until (stream or block, quantity,
   component, a value or a ratio to another quantity, the value to reach); tolerance. Only what the engine takes is
   offered (`VARIABLES` of `src/flowsheet/design-specs.js`, a column's numbers from `variableColumnKeys`, decision
   2026-11-26-08: a number the block's specification gives). Problems the page can see (a deleted block or stream, an
   input no longer given, reversed bounds) are named before the solve. Each answer (met, reached, asked, varied value,
   solves) is shown on the page and in the Results panel. The refusals (`unreachable` with the nearest value and the
   target at both bounds, `limit`, `undefined`, `discontinuous`, `no_effect`, `singular`, `stalled`) are put into plain
   words above the drawing, with what to do and the engine's message under it.
2. **The column form**: **Restart from the beginning** (a button on every rigorous column, absorber and stripper):
   solves again once with that column started cold (second round, item 3; first built with `solver.columnRestart:
   "cold"` for every column). The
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

## Second round (the maintainer, 2026-12-02, through the coordinator; worker T)

1. **Design specs, a main view.** The page left the Inputs panel: it is the flowsheet canvas's own tab, **Design
   specs**, between the Table and the Data (`tabsOf` in `src/ui/canvas-tabs.js`), as roomy as the drawing; the Setup
   group's Design specs button and a refusal's button open it. One card per specification: its id, name, status (Met,
   Not met, Not solved, Check) and Remove; **Vary** and **Until** side by side (stacked on a phone); its answer. No
   Aspen or HYSYS wording, no explanations: short labels, the manual (`docs/models/flowsheet.md`, Design
   specifications) linked once. Every function of the first round is kept (vary within bounds, several specifications,
   value or ratio, tolerance, the answers, the refusals in plain words, Use as start). In the classic layout of
   `CHEPTA.app` (no tabs) the button shows the page in place of the drawing, with "Back to the drawing" in the Inputs
   panel.
2. **The new layout is the website's.** `site/index.html` opens it (`layout: "next"`); the old layout is no longer on
   the website. `site/next.html` stays as a page that sends to `./`, so links to it keep working; the Pages workflow no
   longer stamps it, the README's preview line is gone, the testers' checklist names the new addresses. No test checks
   the site pages, so none was changed. `CHEPTA.app(el)` without `layout` (the chat artefacts, `use.md`) still opens the
   classic layout: not changed here (open item below).
3. **Restart per column.** The engine takes `solver.coldColumns`: a list of block ids started from their own start
   every time in the run; every other column follows `solver.columnRestart` (unchanged; default "previous"). An id that
   is not a block is refused (BAD_INPUT); `run.timing.coldColumns` says which were cold. A column's **Restart from the
   beginning** sends that one column for one run, written nowhere in the project; the canvas says "C2 restarted from
   the beginning; the other columns from their last answers", the Results panel's flowsheet summary "Restarted: C2".
   An action, not a setting. Note: the engine keeps the last answers within one run (recycle passes, design-specification
   solves), not from one workbench solve to the next; so a restart changes the path only where a column is calculated
   more than once in the run. Tests: `test/column-cold-start.test.js` (two columns in one recycle: the named one cold,
   the other from its last answer, the same streams as all cold; the request path; refusals) and the workbench's path
   in `test/workbench-catch-up.test.js`.
4. **Recorded:** no control for the design specifications' solve limits (`solver.designSpecIterations`): the
   maintainer agreed. The restart is per column (item 3).
5. **Explanations to the manual** (the Flowsheet workspace's forms; labels, units and messages kept). Moved, or
   already there and removed from the form:
   - the block description at the top of every block's form (kept as the toolbar button's tooltip);
   - the column form: the rigorous column's note (stages, pressure, two liquids, its own method), the specifications
     note, the vapour + liquid condenser note, the shortcut's note, the absorber and stripper's note, the two-liquid
     stage model's and the feed's second liquid's notes, the first round's Restart note: to `docs/models/columns.md`,
     "The column's form in the workbench" (the two-liquid ones were already in "Two liquids on the stages");
   - how to connect blocks (drag from an outlet dot to an inlet ring): to `docs/models/flowsheet.md`, "Drawing the
     flowsheet in the workbench";
   - the extraction's note (stages, given or adiabatic temperature): already in `docs/models/extraction.md`;
   - the column sizing note (Fair's flooding, weeping): already in `docs/models/sizing.md`;
   - the Method page: the recycle methods' notes, "Columns start from" and the time limit's notes: already in
     `docs/models/flowsheet.md`, solver items 3, 6 and 7;
   - the Design specs page's intro and per-specification notes: already in `docs/models/flowsheet.md`, "Design
     specifications".
   Not yet done (other workspaces): the long notes of the heat exchanger, pipe and My data forms and of File > Project.

## Third round (the maintainer's answers on #281, 2026-12-03, through the coordinator; worker T)

1. **Column profiles from one solve to the next** (answer to (c): yes, in 0.6.4). The engine: `solve_flowsheet` takes
   `input.column_starts` (`solveFlowsheet(sys, fs, { columnStarts })`), each rigorous column's profile used as its
   start as its last answer in a recycle would be; a profile that does not fit (another number of stages or of
   components) is left out silently, and a column in `coldColumns` or a run with `columnRestart: "cold"` ignores it.
   Every column's last profile comes back in `run.column_starts`, outside the answer; `column_starts` is not in the
   reproduction's input hash. The workbench keeps them **in memory, per column id, not in the project file** (chosen:
   a file stays small and portable, and an answer never depends on a start hidden in it), each with a key of what it
   was solved for: the components, the flowsheet's method, the column's mode, configuration, stages, feed stage,
   condenser, reboiler, liquids and own method. A changed key: the column's own start, silently. A column's **Restart
   from the beginning** drops only its profile and runs it cold; the other columns keep theirs. Tests: engine
   (`test/column-cold-start.test.js`: a kept profile is used and gives the same streams as the column's own start, the
   same input hash; one that does not fit is left out; a cold column ignores it) and the workbench
   (`test/workbench-catch-up.test.js`: two columns in series, no recycle: the second solve starts both from their
   profiles, the same answer as fresh; a restart drops one; a column with more stages starts from its own start).
2. **The Method page's "Columns start from" switch is removed** (answer to (b)); `solver.columnRestart` stays for
   project files and the API. Screenshots `*-solver.png` replaced.
3. **`CHEPTA.app(el)` opens the new layout** (answer to (a)): `layout` defaults to `"next"`; `layout: "classic"` opens
   the earlier one (any other value is an error). `use.md` and the chepta skill say so (from 0.6.4, the version they
   pin when it is released); the preview script and `examples/app-next.html` follow.

## Open

- For the next column work: solve small purity or ratio specifications on the logarithm of the impurity, so that the
  steps approach 0 by factors (the maintainer's idea, after the 1.5e-4 bottoms-ratio case took 398 s).
