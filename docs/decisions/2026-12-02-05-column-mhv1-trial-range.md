# 2026-12-02-05: a column start refused as out of range is a failed start (main red on col-mhv1-BF0.485)

Branch `claude/column-mhv1-trial-range`, for release 0.6.4. Task from the coordinator (2026-12-02).

## What was asked

`main` failed one test after #279 (MHV1 flashes, Lab M7/M8) and #282 (column specifications, Lab M9) were both merged:
test/columns-specs-m9.test.js, "M9: Lab's col-mhv1-BF0.485 converges as the bottoms flow", returned `invalid_input`:
"MHV1: the NRTL activity coefficients are not finite at 42.36 K ... the temperature is far outside the range of the
rule's NRTL parameters" (OUT_OF_RANGE). #282 had been tested without #279.

## What was found

- The 42 K state is not an iterate of the outer search (a bottoms/feed ratio is solved as the bottoms flow, with no
  outer loop) nor of Newton. It is a **start value**: the first step of the continuation in the relative volatilities
  builds a bubble-point start (Wang-Henke sweeps); one sweep's stage liquid has a bubble point at 42.36 K by PR + MHV1,
  and the liquid-stability test of that bubble point (a trial phase in eos-stability.js) asks MHV1 for a composition
  whose activity coefficients overflow.
- Before #279, MHV1 gave a non-finite energy parameter there, the cubic had no root, and the refusal was
  NO_CONVERGENCE: the start's catch in `solveCascade` recorded "the bubble-point start ... failed" and went on, and the
  column converged. #279 made the same state OUT_OF_RANGE (correctly: it says why), which that catch passed up, so the
  whole run ended.
- Newton's own iterations already treat any coded refusal as a failed attempt (engine.js, `allProps`, the Jacobian and
  the line search); the start's catch was the one path of the stage solver that did not.

## What was changed

`src/units/columns/engine.js`, the catch around the bubble-point and sum-rates starts of `solveCascade`: a start that a
model refuses as OUT_OF_RANGE is recorded as a failed start and the next attempt is tried, as a start that does not
converge already was. Not changed: any other error still ends the column; the strict range mode
(`strictRanges: true`) still refuses at once; the answer's own states are not touched (the start is only a start); a
column whose every start is refused still fails loudly (NO_CONVERGENCE, with each refusal in the list of what was
tried). No new option.

## Tests

`test/columns-start-range.test.js` (new): the benzene + toluene column (PR) with an adapter whose bubble point refuses
its first call as OUT_OF_RANGE converges to the same column (every stage temperature within 1e-6 K), the refusal
named in `solver.tried`; in the strict range mode the same refusal ends the column (OUT_OF_RANGE); a BAD_INPUT still
ends it; a column whose every start is refused ends in NO_CONVERGENCE naming the refusal. Two of the three fail without
the change. No existing test or validation data was changed.

`CHEPTA_SLOW_TESTS=1 node --test test/columns-specs-m9.test.js`: 18 of 18 pass (the file alone, 4 cores). Times on this
branch, with #282's own in brackets: BF0.48672 20 s (20), BF0.485 59 s (54), recMeOH0.96115 195 s (179), recMeOH0.965
121 s (101), ratioB0.00015 445 s (398), ratioB0.0005 254 s (237); B4581 19 s, BF0.488 12 s, recMeOH0.955 73 s,
ratioB5e-05 80 s, plant-vl-boilup 152 s. The slow cases take 7 to 20 % longer than on #282's head. These were
measured on another machine and run, so the difference may be partly noise. Part of it may be the start a model now
refuses and records: before #279 it ended as NO_CONVERGENCE on the same path, so the path itself is the one #282 was
timed on. `npm test` (main 41a9b36 with this change): 1,972 tests, 1,959 pass, 0 fail, 12 skipped (the slow ones),
1 todo (a known one).

## For the maintainer

To check: nothing against a source (no new number). To decide: nothing.

## Decided (the maintainer, 2026-12-03), and the tip

The strict range mode keeps refusing at a column start, "but add a tip somewhere to use the expanded extrapolated
version". Built on branch `claude/strict-start-tip`: in the strict range mode, a column start refused as OUT_OF_RANGE
ends the column as before, its message followed by one sentence: without the strict range mode (`strictRanges` false,
the default, in the flowsheet's solver or the request's options) the column is calculated there with the records
extrapolated, and the extrapolations are listed in the warnings. The same line in docs/DATA_RULES.md, section 3, where
the strict mode is described. `test/columns-start-range.test.js` checks the tip in the strict refusal.
