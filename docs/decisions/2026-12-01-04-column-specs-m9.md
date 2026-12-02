# 2026-12-01-04: column specifications that ran out of time (CHEPTA-Lab M9), and plant-vl-boilup

Branch `claude/column-specs-m9`, for release 0.6.4. Task from the coordinator (2026-12-01).

## What was asked

CHEPTA-Lab's finding M9 (cases/methanol-co2-campos-2022/CAPABILITY_REQUESTS.md; Lab main 8e5ef70): on 0.6.3, Lab's
methanol column alone (30 stages, the vapour + liquid condenser at 53 C, reflux ratio 2, PR + MHV1, the paper's feed
29) ran out of its 300 s with a bottoms/feed ratio, a methanol recovery or a methanol/water ratio in the bottoms that
converged columns of the same feed bracket, and returned no best point. Expected: converge, or return
`error.details.best`, or refuse an unreachable value with its range. Also: plant-vl-boilup, the one closed-plant run of
10 still open since proposal 0029 (decision 2026-11-26-09).

Lab's inputs are copied unchanged into `validation/data/columns/lab-requests-0.6.3/` (README there).

## What was found

- **A ratio of a product to the feed is a flow.** `flow_ratio` with numerator `bottoms` and denominator `feed` went
  through the outer loop that searches the distillate flow, for a flow it could compute. The same column with its
  bottoms flow given converges in 15 to 21 s (Lab's col-mhv1-B4581; the coordinator's probe on branch
  claude/trusting-euler-2prvu8, reports/agent-toolkit-v2/column_ratio_probe.py, reviewed as code).
- **Why the recovery and the component ratio ran out of time**, from the solver's own log of every trial column (the
  free variable, the outcome, the iterations and the time; kept out of the code):
  - all of Lab's values lie at the distillate flow that holds all the methanol and the lighter components (4,831
    kmol/h = 1,342 mol/s, 9,412 kmol/h fed). Around it the composition front moves by stages for a small change of the
    distillate flow. A trial column started from its neighbour stopped after 4 iterations (the residual fell by a few
    per cent, the line search cut the Newton step to 1/4 to 1/32), and the bubble-point start that follows also failed:
    9 to 18 s per failed trial column (the bubble-point start alone is 6 to 9 s with PR + MHV1);
  - the outer Newton loop then halved its step into that band again and again: in one diagnostic run of the recovery
    (with a longer Newton from the neighbour, to see whether it would converge), 52 trial columns and about 640 s
    before the scan started, most of them failed;
  - the scan of the whole range of the distillate flow (15 grid points, each reached by halving from its neighbour)
    and then the bracketing search, whose fallback for a trial column was a chain of up to 7 more quick failures before
    the cold path. The cold path (bubble-point start, continuation, Newton resumed without the early stop) does reach
    the columns of the band (20 to 60 s), and the columns next to one then start from it in 0.1 to 2 s.
  - Lab's col-mhv1-recMeOH0.965 is reachable after all: it converges at a distillate of 5,127 kmol/h.
- **No best point on a time-out**: the worker that `limits.time_ms` stops is ended; only the progress reports reach
  the result, and the column's search sent none.
- **plant-vl-boilup** converges, and was not changed here. Reproduced with Lab's request unchanged (no limits; the
  closed plant on PR, the column with reflux ratio 2 and boil-up ratio 1.17155, its condenser at 53 C):
  - on `main` b6598a5: ok, 29 recycle iterations, the condenser at 326.15 K, distillate 4,547.33 kmol/h of which 38.76
    kmol/h vapour, bottoms 4,620.72 kmol/h;
  - on 9eb8311, the last commit of the proposal 0029 branch, the one whose decision (2026-11-26-09) recorded it as
    `NO_CONVERGENCE` ("on a Broyden guess the temperature steps reached 325.5 of 326.15 K and stopped"): ok, the same
    answer to every printed digit, 29 iterations;
  - on this branch: the same answer.
  Lab's own failure was on main 415da41, before proposal 0029: the column did not converge from the bubble-point start,
  the continuation stopped at 0 % and Newton resumed ran out of its 100 iterations
  (Lab's results-chepta-main-415da41/plant-vl-boilup.output.json). The `NO_CONVERGENCE` of decision 2026-11-26-09 is
  not reproduced at that branch's own last commit; it may have come from an earlier state of the branch, before its last
  merges of `main`. So the open item is closed as converging, not as fixed here.

## What was built

1. **A ratio of a product to the feed is solved as that flow** (`src/units/columns/specifications.js`,
   `productFlows`): `flow_ratio` with denominator `feed` and numerator `distillate`, `bottoms` or a side draw given
   without a rate becomes the distillate flow, the bottoms flow or the draw's rate r F, F the column's feed at this call,
   as `distillate_to_feed` is (engine.js; proposal 0029, step 2). The feed is known at every call, so the flow is
   recomputed every time and the specification holds inside a recycle. The ratio asked stays in the result
   (`state.design_specifications`: asked, reached in the solved column, its scaled residual), checked against the
   design-specification tolerance (1e-6); a ratio not met fails loudly (`NO_CONVERGENCE`). A ratio of 1 or more is
   refused (`BAD_INPUT`). Where a flow of that end is already given, or the numerator is the reflux, the boil-up or the
   vapour distillate, nothing changes. Other design specifications of the same column go on to the outer loop as before.
2. **The outer loop, for one free variable** (the same file):
   - Newton's method stops when two steps in a row were cut short by trial columns that failed (a wall of unsolved
     columns between it and the answer);
   - then the grid outward from the closest column, stopping at the first change of sign (each grid point by the stage
     solver's full path from its neighbour), and the bracketing search there; each trial column of the bracketing
     search runs, in one call, Newton from its neighbour and then every cold path of the stage solver (the bubble-point
     start is not run twice), before the points halfway. Where that finds no answer, the scan of the whole range and its
     refusals exactly as before (the columns already solved are not solved again).
3. **A time-out says how far the search got** (`error.details.best`, decision 2026-11-25-03): the column's search sends
   its closest column with the progress reports (`src/util/progress.js`, `setColumnProgress`): each specification asked
   and reached, the free variables in the block's units (distillate_kmol_h), the trial columns and the time. A run
   stopped by `limits.time_ms` carries it in `error.details.best` and in words (`src/runtime/worker.js`); a run stopped
   by `solver.timeLimit_s` too, with the block's id (`src/flowsheet/flowsheet.js`). No partial answer.
4. The block's note and `solver.specifications.method` name the path ("the ratio of the bottoms to the feed, 0.48672,
   solved as that flow, ... mol/s of this call's feed of ... mol/s").

No engine file of the stage solver (engine.js), no exchanger and no flash code was changed.

## Times (this cloud machine, `node bin/chepta.mjs request FILE --summary --time-ms 3500000`, one run at a time)

Measured before `main`'s exchanger duty predictor (#278) was merged into this branch: "main" is b6598a5. #278 makes HE5
faster, so the plant's time on today's `main` is lower; the columns alone do not use it.

| Lab's request | main b6598a5 | this branch | result |
|---|---:|---:|---|
| col-mhv1-BF0.48672 (bottoms/feed 0.48672) | 693 s | 20 s | ok, bottoms 4,581.009 kmol/h |
| col-mhv1-BF0.485 | 764 s | 54 s | ok |
| col-mhv1-recMeOH0.96115 | 985 s | 179 s | ok, distillate 4,852.85 kmol/h |
| col-mhv1-recMeOH0.965 | 489 s | 101 s | ok, distillate 5,126.57 kmol/h |
| col-mhv1-ratioB0.00015 | 1,369 s | 398 s | ok, distillate 4,830.53 kmol/h |
| col-mhv1-ratioB0.0005 | 611 s | 237 s | ok, distillate 4,828.89 kmol/h |
| plant-vl-boilup | 297 s (217 s in an earlier run) | 297 s | ok, the same answer |
| Lab's ethyl acetate design-spec case (new-plant-ds-ethanol0.0004), run back to back | 222 s | 220 s | ok, the same answer: ethanol feed 6,506.34 kg/h, 3 solves |

The machine's speed varied by about a third between batches: plant-vl-boilup took 217 s on main in the first batch and
297 s on main and on this branch in a later one, every block slower in the same proportion, the exchangers included,
which this change does not touch. The six column times on main come from the first batch, with a second calculation
running part of the time (4 cores); those on this branch from the later one, each alone. The ethyl acetate case was run
on both, back to back. The branch's times were measured with one more attempt in the search (the specifications among
the MESH equations from the closest column, under 1 s, never converged on these cases), removed afterwards because it
bypassed the stand-in solver of an existing test (EA-13); it changed no trial column, so the times stand. On main every case converges given time; Lab's limit of 300 s
stopped them. On this branch the methanol/water ratio of 1.5e-4 still takes 398 s: its value sits at the knee itself,
where the ratio changes by a factor of 20 within 4 mol/s of distillate, and the bracketing search needs 27 trial
columns. With Lab's 300 s it would now return `out_of_time` with `error.details.best` (the closest column, its ratio and
distillate flow).

## Tests

`test/columns-specs-m9.test.js`: the ratio of the bottoms and of the distillate to the feed against the same column with
the flow given (benzene + toluene, PR, every stage temperature within 1e-6 K); a side draw's share of the feed with a
purity; the ratio inside a recycle (the column's feed 10 % and more above the fresh feed, the ratio met to 1e-6); the
refusal of a ratio of 1.2; a ratio of the reflux to the feed unchanged; a time-out of the column's search with its
closest column (the engine with a time limit that passes after the second column); a worker time-out with the column's
progress; Lab's col-mhv1-B4581, -BF0.48672, -BF0.485 and -BF0.488. Slow, with `CHEPTA_SLOW_TESTS=1`, all passing on
this branch: Lab's recoveries 0.96115 (177 s), 0.965 (100 s) and 0.955 (63 s; 72 s on 0.6.3), the ratios 1.5e-4
(413 s), 5e-4 (238 s) and 5e-5 (80 s; 289 s on 0.6.3), and plant-vl-boilup (311 s). `npm test`, with `main` merged (dd72384, #277 and #278): 1,951 tests, 1,938 pass, 0 fail, 12 skipped (the slow ones), 1 todo (a known one). No
existing test or validation data was changed; one existing test (EA-13, its stand-in solver) led to removing an attempt
that did not help (see the times).

## For the maintainer

To check: nothing against a source (no new number; Lab's inputs are copied unchanged). To decide:

1. Is 398 s for Lab's methanol/water ratio of 1.5e-4 acceptable for 0.6.4, with the best point on a time-out?
   Recommendation: yes. Faster needs the stage solver's own Newton to converge from a neighbour across the knee
   (a smaller step in the outer variable near it, or the specification among the MESH equations with a better line
   search), a change to engine.js for a later release with its own tests.
