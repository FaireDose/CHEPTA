# 2026-12-01-01: A first guess of the duty for an exchanger given by its minimum approach

Branch `claude/hx-duty-predictor`, for release 0.6.4. Started by the coordinator from the review of the agent toolkit
v2 (`reports/agent-toolkit-v2-review.md` on the coordinator's branch, row "Exchanger duty predictor": "Build in
CHEPTA, with the fixes, tests for each limiting end and for an internal pinch, and a timing check on Lab's plant").

## What was built

- `src/units/heat-exchange.js`, `approachDutyGuess`: for two process streams in counterflow at constant pressures,
  the largest duty that keeps T_hot ≥ T_cold + ΔT everywhere is the smallest over T in [T_cold,in, T_hot,in − ΔT] of
  H_hot,in − H_hot(T + ΔT) + H_cold(T) − H_cold,in (enthalpy flows at the inlet pressures, T-P states). Sampled at 17
  temperatures, every sampled valley refined by golden-section search (the experiment's algorithm, unchanged).
- `exchangerApproach` uses it only for counterflow, two process streams and no pressure drop on either side. The guess
  goes through `exchangerArea` with the full zones and U (the profile, its pinch refinement, the area). It is kept only
  when that result's `dT_min_K` is within 1e-4 ΔT of the target; otherwise the search of 0.6.3 runs, unchanged.
- The review's risks, fixed:
  1. Only the predictor's own non-finite heat (a private error class) and the solver's refusals (an error with a code
     of `ERROR_CODES`: BAD_INPUT, OUT_OF_RANGE, MISSING_DATA, NO_CONVERGENCE, PHASE_SPLIT, NOT_AVAILABLE) fall back
     (`predictorFallsBack`). A RangeError without a code, any other programming error, OUT_OF_TIME and CANCELLED go
     on up.
  2. Warnings: the guess's T-P samples record no range warnings (`quietly`). The check's own records are gathered aside
     and recorded (`noteAgain`, src/util/ranges.js) only when the guess is kept. A rejected guess leaves exactly the
     records of the search. A kept guess carries those of the same full-zone profile that the search's last step
     computes. The notes of the result come from the same `exchangerArea`.
  3. The result says which path gave it, without changing a number: `approach: { predictor: "accepted" | "rejected"
     | "off" | "not-applicable" }`, and in a flowsheet `blocks[id].sizing.approach`.
- The switch: `solver.exchangerPredictor: false` (a flowsheet option, checked as a boolean; docs/models/flowsheet.md,
  item 8), or `predictor: false` in `exchangerApproach`. Default on. **Removed (the maintainer, 2026-12-02, "no switching solvers there in the simulator"; decision 2026-12-02-01):** the flowsheet option is gone and the search stays as the automatic fallback; `predictor: false` of `exchangerApproach` stays as an internal option for the tests that compare the two paths.

## Source

The composite-curve (pinch) construction: Wikipedia, "Pinch analysis", revision 1369961574 (CC BY-SA 4.0), opened in
this session: "The point of closest approach between the hot and cold composite curves is the pinch point" (lead) and
"in practice a minimum temperature difference (ΔT) at the pinch point is demanded" (Weaknesses). This is a secondary
source. The open primary text the coordinator suggested, Natural Resources Canada, *Pinch Analysis: For the Efficient
Use of Energy, Water & Hydrogen* (2003), https://publications.gc.ca/collections/collection_2008/nrcan/M154-1-2003E.pdf,
could not be opened: the archive page of publications.gc.ca returned its notice instead of the PDF to curl and to a
headless browser. The primary sources Wikipedia cites (Linnhoff et al. 1982; Kemp 2006) are books that are not open.
The two-stream formula itself follows from the energy balance of each part of the exchanger (Lienhard and Lienhard,
§ 3.2, already cited in the file). The tests check it against the closed form C_min (T_hot,in − T_cold,in − ΔT). They
also check it against an independent calculation, the CoolProp n-butane case of
validation/python/reference_heat_exchange.py.

## Tests (test/hx-duty-predictor.test.js)

- Closed form: constant heat capacities give C_min (ΔT_inlets − ΔT) at either end. A boiling step gives the pinch
  inside.
- Water against water (NRTL, 300 kPa): a limiting cold end and a limiting hot end. Both match the closed form along the
  liquid's own enthalpy within 1e-6. Both are the same as the search's answer.
- Internal pinch: n-butane boiling against condensing n-butane (PR), the CoolProp case. The duty is within 0.2 % of
  CoolProp. The pinch is at the cold side's bubble point, as the search finds it.
- Inlets too close: the same BAD_INPUT message on both paths.
- A guess the profile rejects: steam condensing against water, where the pinch is at the steam's dew point and the
  T-P samples of pure steam jump at saturation. `approach.predictor` is "rejected", and the result and the range records
  are deep-equal to the search's.
- Not applicable (shell-and-tube, cocurrent, a pressure drop on either side): deep-equal to the search's.
- The exchanger cases already in test/ (energy-streams, two systems from hx-workspace, the strict range mode, Lab's M4
  request) run on both paths with the same answer.
- `predictorFallsBack`: the codes that fall back and the errors that go on up.

## Measured (this cloud machine, one run at a time; CHEPTA-Lab main, cases/methanol-co2-campos-2022/results-chepta-0.6.3)

| Case | Old path (search) | New path (predictor) | Duty difference | Pinch (dT_min) difference | Worst stream |
|---|---:|---:|---:|---:|---|
| u-he5-dTmin2-pr (paper inlets), HE5 | 4.78 s | 0.61 s (accepted) | 7e-9 kW of 113,942 | 6e-12 K | 7e-12 K |
| u-he5-a6streams-dTmin2-pr (plant's streams 20, 28), HE5 | 4.37 s | 0.53 s (accepted) | 0.010 kW of 93,483 | 8.8e-6 K | 9.7e-6 K |
| u-he5-dTmin2-mhv1 (PR + MHV1) | NO_CONVERGENCE | NO_CONVERGENCE (same message) | – | – | – |
| plant-pr-warm-B4581, whole solve | 218.1 s | 151.3 s | HE5: 0.0070 kW of 93,681 | HE5: 6.1e-6 K | 6.8e-6 K (stream 22) |
| plant-pr-warm-B4581, HE5 (16 calls) | 68.8 s | 6.7 s (16 accepted) | | | |
| ethyl acetate new-plant-ds-ethanol0.0004 (Lab, requests-main-415da41-new; 249 s on v0.6.3 on Lab's machine) | 148.8 s | 148.5 s | no exchanger given by dTmin_K: every stream, check and record identical | | |

On the plant both paths converge in 16 recycle iterations, with the same qualifications, the same block notes and the
same 8 range records. Their temperatures differ by 1e-6 K, the stream difference. The other blocks' times move by
noise. The column (112-115 s) is now about 74 % of the solve. The plant command:
`node bin/chepta.mjs request FILE --summary --time-ms 3500000`, with `solver.exchangerPredictor` set to false and to
true in a copy of the request.

## The maintainer's answer (2026-12-02, through the coordinator)

- "yes, turn the new search by default": the predictor is on by default. Every accepted answer passes the same
  full-zone check as the search, within 1e-4 ΔT, at least 100 times tighter than the 0.05 K or 1 % that the search's
  own `near` check accepts. `solver.exchangerPredictor: false` kept the 0.6.3 path (the switch was removed on 2026-12-02 by the maintainer's decision; the search is the automatic fallback).

## Still open

- Pressure drop and multipass exchangers keep the search. A guess there would need the local pressure along the
  exchanger, which depends on the duty.
- A rejected guess costs its samples, about 60 to 120 T-P states and one full-zone profile, before the search.
