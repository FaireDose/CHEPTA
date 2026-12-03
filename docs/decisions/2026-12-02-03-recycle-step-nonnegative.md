# 2026-12-02-03: The recycle loop's accelerated step keeps flows non-negative; the stability test refuses an overflow

Branch `claude/recycle-step-nonnegative`, for release 0.6.4. Started by the coordinator after the maintainer's answer
to decision 2026-12-01-03 (item 3, 2026-12-02): "a loop-solver item for 0.6.4, done in CHEPTA ... CHEPTA reruns the plant
with direct substitution itself, and keeps the accelerated step's flows non-negative".

## What was found

CHEPTA-Lab's closed methanol plant on PR + MHV1 (`cases/methanol-co2-campos-2022/results-chepta-0.6.3/plant-mhv1.request.json`,
`node bin/chepta.mjs request FILE --summary --time-ms 3500000`), on #279's code (commit 6b5bbd5, before this branch's
changes):

| Run | Outcome | Where it stopped | Time |
|---|---|---|---|
| Broyden (the request's default) | `not_converged`, NO_CONVERGENCE | loop iteration 7, CP1: "Mole fractions must be non-negative with a positive sum", on an accelerated guess | 101 s |
| direct substitution (`solver.method: "direct"`, the request otherwise unchanged) | `not_converged`, NO_CONVERGENCE | loop iteration 4, CP1: the same message | 83 s |

So the stop was **not** caused by the accelerated step: direct substitution, which never extrapolates, stops in the
same block with the same message. Two separate defects were found:

1. **CP1's isentropic flash fails by itself.** Its inlet in that pass (97.5 % CO2 gas, 298.56 K, 100 kPa, to 412 kPa)
   fails in isolation on PR + MHV1. The PS flash tests the liquid at its "bubble point" of 92.46 K. There a trial
   phase of the tangent-plane test overflowed (mole numbers exp(d_i − ln φ_i) infinite), its composition became
   [NaN, 0, 0, 0, 0, 0], and the equation of state refused it as BAD_INPUT. #279 had made the same start drop out on
   the gE rule's own OUT_OF_RANGE (M7), not on this.
2. **Broyden's step went negative, silently.** At iteration 3 the step put five of the six flows of tear 39-REC below
   zero (CO2 −615 kmol/h where the pass gave 226; methanol −142; CO −5.4; water −14.2; N2 −10.3), and they were set to
   zero without a record (`Math.max(0, v)` in the step and in `setTears`).

## What was built

- **The step to the boundary** (`src/flowsheet/flowsheet.js`, safeguard rule 6). An accelerated guess v (Broyden's,
  Wegstein's, or a shortened retry of rule 2) in which a component flow would be negative is moved back toward the
  pass's result g, which the blocks computed and which is never negative: w = g + f (v − g), with one factor f for all
  the tear variables, so the step keeps its direction. f is the largest value up to 1 that keeps every such flow at
  least (1 − τ) of its g, f_i = τ g_i / (g_i − v_i), τ = 0.99.
  - A flow that g gives as zero takes zero (no positive f keeps it non-negative), without shortening the others.
  - A negative trace smaller than 0.1 × tolerance × the tear's total flow takes zero without shortening the step, and
    is counted in the loop's `negligibleNegative` (passes, largest). Without this, Lab's ethyl acetate case lost its
    acceleration. Its tears carry about 1e-13 kmol/h of acetic acid that Broyden takes to −1e-9, which shortened every
    step to 1e-6 to 1e-3 of its length: 443 s instead of 186 s. Such a change of the guess is far below what the
    convergence test sees, and it changes nothing that test judges.
  - Each bounded step is in `loops[].safeguards`: action `"bounded"`, `fraction`, a reason naming the worst flows, and
    `negative` (tear, component, the step's value, the pass's value, the bounded value).
  - Only component flows are bounded. A tear's temperature and pressure are those of the pass's result, never
    extrapolated (unchanged). Duties, enthalpies and H_kW keep their sign (the coordinator, 2026-12-02: "enthalpies
    and duties are negative in normal operation").
  - A converged loop is still judged on the change of an unmodified pass, and the flowsheet balance is checked as
    before. The bound only changes the path.
- **The stability test refuses an overflow** (`src/equilibrium/eos-stability.js`). A trial phase whose mole numbers
  overflow (or vanish) makes `tpdStability` throw OUT_OF_RANGE, naming T and P. The PH/PS flashes' bubble-point start
  already drops itself on OUT_OF_RANGE (#279, M7) and starts from 300 K, as without a bubble point. Every other caller
  stops with the reason, as before (OUT_OF_RANGE instead of the equation of state's BAD_INPUT). No trial is skipped
  silently, so no phase is called stable that the test could not judge (the coordinator, 2026-12-02: "drop that start
  and continue, never return a wrong answer").

## Sources

- **IPOPT**, "Ipopt Options", https://coin-or.github.io/Ipopt/OPTIONS.html (EPL 2.0, open documentation), opened
  2026-12-02. Option `tau_min`: "Lower bound on fraction-to-the-boundary parameter tau ... its default value is 0.99".
  The rule keeps an iterate a fraction 1 − τ inside its bound along the step's direction. It is used here with g as
  the point inside.
- **DWSIM**, `DWSIM.FlowsheetSolver/FlowsheetSolver.vb`, commit 1abf72d (GPL-3.0), opened 2026-12-02 (the same file as
  decision 2026-11-14-08). The simultaneous adjust shortens its Newton step: `If Math.Abs(-dx(i) * dfac) > x(i) Then
  dfac /= 10`, one factor for all variables. Its global Broyden for recycles takes 0.3 of the old and 0.7 of the new
  values on temperature, pressure, mass flow and enthalpy, with compositions from the source stream, and has no
  explicit bound.
- **pyomo.network** (`pyomo/network/decomposition.py`, main, BSD), opened 2026-12-02: Wegstein's q is bounded
  (`accel_min`, `accel_max`, already used here). Neither pyomo.network nor IDAES (which uses it) documents a bound on
  the tear values themselves.
- Independent check of the CP1 fix: **CoolProp 8.1.0** (MIT; Span–Wagner for CO2), run 2026-12-02: pure CO2 from
  298.55656 K and 100 kPa, isentropic to 412 kPa: 403.546 K. CHEPTA, PR + MHV1, the 97.5 % CO2 inlet: 403.9 K.

## Tests

- `test/flowsheet-step-bound.test.js` (new): a one-separator recycle started from a guess 100 times the answer. Broyden's
  step 2 goes to about −317 kmol/h, and Wegstein's step goes negative too. Both are bounded and recorded and converge to
  1e-8. The answer is checked without the solver's claims: the products equal the feed, one pass from the answer
  changes it by less than the tolerance, direct substitution gives the same recycle, and no negative flow reaches the
  block. From no flow the steps stay non-negative, and no record is made.
- `test/flowsheet-safeguards.test.js`, the test "a block that fails on an accelerated guess stops the loop at once"
  (line 93): **its loop input changed, its assertions did not** (the coordinator, 2026-12-02: "You may change only the
  loop input ... Keep its assertions as they are"). The old input, `{ k: 8, guess: 0.3, min: 1e-3 }`, failed only
  because the silent clip set flows to exactly zero and the test separator refused an inlet lacking a component. With
  the bound that loop converges, so the old trigger was the clip itself. The new input, `{ k: 20, guess: 1, min: 0.05 }`
  (separators that need 5 % of each component), fails at iteration 4 on an accelerated guess, as the assertions ask.
  A new test in the same file runs the old input and checks that it converges with "bounded" steps recorded and the
  balance closed.
- `test/mhv1-stability-overflow.test.js` (new): the CP1 state. `tpdStability` at 92.46 K and 412 kPa refuses with
  OUT_OF_RANGE. The isentropic flash gives a vapour within 3 K of CoolProp's pure CO2.
- Every other test unchanged. `npm test` (commit 4fa033f, main 8189455 merged): 1962 tests, 1948 pass, 12 skipped, 1 todo,
  1 failure: "M9: Lab's col-mhv1-BF0.485 converges as the bottoms flow", which fails on main too (#282 was tested
  without #279; the coordinator, 2026-12-02: a known failure, fixed by another worker).

## The plant on PR + MHV1, once (Lab's `plant-mhv1.request.json`, not tuned)

`node bin/chepta.mjs request plant-mhv1.request.json --summary --time-ms 3500000`:

| Code | Outcome | Where it stopped | Time |
|---|---|---|---|
| #279 (6b5bbd5), Broyden | `not_converged` | iteration 7, CP1 flash (above) | 101 s |
| #279, direct substitution | `not_converged` | iteration 4, CP1 flash | 83 s |
| the bound only (before the stability fix) | `not_converged` | iteration 9, CP1 flash; the step at iteration 3 bounded to 0.247 (CO2 in 39-REC: −615 → 17.6 kmol/h) | 110 s |
| this branch, final (main with #279 and #282 merged) | **`ok`, converged** | 51 iterations (30 of them one Jacobian), last change 9.3e-10 (tolerance 1e-7); safeguards: bounded at 3 (0.247) and 16 (0.747), rejected at 8 and 17, Jacobian at 48; balance within 1.24e-6 kmol/h (limit 1.93); COLUMN met its stage-30 temperature | 323 s |

The answer carries range warnings: the MHV1 NRTL sets are used up to 521 K, above the temperatures they were fitted at
(lenient mode, as in Lab's request). It has not been compared with the paper's streams. That is Lab's step.

## Timing: Lab's ethyl acetate design-specification case

`cases/ethyl-acetate-piotrowski-2021/requests-main-415da41-new/new-plant-ds-ethanol0.0004.request.json`, one job at a
time on this cloud machine:

| Code | Outcome | Loop | Time |
|---|---|---|---|
| #279 (6b5bbd5), no bound | ok | 32 iterations; rejected at 5, Jacobian at 29 | 186 s |
| the bound without the trace rule | ok | 31 iterations, 7 bounded steps of factor 1e-6 to 2e-3 | 443 s |
| the bound with the trace rule (before merging main) | ok | 32 iterations, the same safeguards as without the bound, 8 passes with traces zeroed (largest 2.9e-6 kmol/h); every stream identical to the run without the bound | 197 s |
| main (8189455) | ok | | 195 s |
| this branch, final (4fa033f) | ok | 32 iterations, the same safeguards, every stream identical to #279's run | 202 s |

The path is the same as without the bound. The 3 % between main and this branch is within run-to-run variation on
this machine (#279's code alone: 186 s).

## Open

1. **τ = 0.99**, IPOPT's default, is this project's choice for a recycle. With τ = 1 the limiting flow would become
   exactly zero, which is what made Lab's ethyl acetate reactor and the test separator refuse before. Recommended: keep
   0.99.
2. **The trace threshold** (0.1 × tolerance of the tear's flow) was set on Lab's ethyl acetate case. Recommended: keep;
   it cannot change a converged answer.
