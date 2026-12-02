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

TIMINGS

## For the maintainer

To check: nothing against a source (no new number). To decide: nothing.
