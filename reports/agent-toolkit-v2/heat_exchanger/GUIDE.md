# A faster duty calculation for HE5

CHEPTA-Lab's methanol plant specifies HE5 by the smallest allowed temperature difference anywhere between its streams. The specified approach is 2 K. The question is how much heat the two mixtures can exchange while maintaining that approach. Their compositions are known for each call and both mixtures can change phase.

This folder contains a runnable numerical experiment and the results obtained with it. The rest of the toolkit still works independently. Both repositories can remain in their normal locations.

## 1. Find out what the timer counts

Run this from the toolkit root after setting `CHEPTA` and `LAB` to your checkout paths.

```sh
METHANOL="$LAB/cases/methanol-co2-campos-2022/results-chepta-0.6.3"
python3 heat_exchanger/timing_report.py "$METHANOL/plant-pr-B4581.output.json" --block HE5
python3 heat_exchanger/timing_report.py "$METHANOL/plant-pr-warm-B4581.output.json"
python3 heat_exchanger/timing_report.py "$METHANOL/plant-pr-warm-B4581.output.json" --block HE5 --top-blocks 4
```

On the archived original-start plant run, HE5 took 203.53 seconds over 28 calls (7.27 s per call). On the warm-started run, it took 99.332 seconds over 16 calls (6.21 s per call). The report reads saved output and performs zero simulations. Missing timing fields are returned as null. The reported temperature profile belongs to the final converged state; the timer accumulates work across the solve.

Campos et al. describe their Aspen Plus simulation and give duties, heat-transfer coefficients and areas in supplementary Table S14. I found no elapsed time for HE5 or for solving the flowsheet in the article or supplement. The simulator comparisons below use matched CHEPTA runs. [Article and supporting information](https://doi.org/10.3390/pr10081535)

For a specified duty with constant heat capacities, each outlet temperature follows from the energy balance. For HE5, a guessed duty determines an entire temperature profile. CHEPTA ordinarily repeats a detailed profile calculation at several trial duties. Finding the boiling region and an internal minimum requires many stream calculations from pressure and enthalpy (P-H flashes). The code's 20-zone boundary temperatures give 2.486 K for the paper-inlet HE5 case, while the refined minimum is 2.000 K. Dropping the refinement would change what the specification means.

![Saved HE5 temperature profiles and a closer view of the 2 K internal pinch](paper-inlets-profile.png)

To graph another saved counterflow case, install the optional `matplotlib` package and run `python3 heat_exchanger/plot_profile.py result.json --block HE5 --out profile.png`. The dots on the right show calculated zone boundaries. The diamond shows the minimum reported by CHEPTA's internal search.

## 2. Turn the search around

Consider two streams in counterflow at constant pressures and fixed inlet compositions. Choose a cold-side temperature T. When this location is at the limiting approach, the hot side is at T + ΔT. The energy released as the hot stream moves from its inlet to that location plus the energy gained as the cold stream moves from its inlet to that location equals the total duty. Using enthalpy **flow rates** in kW gives

```text
candidate duty at T =
    H_hot,in − H_hot(T + ΔT, P_hot)
  + H_cold(T, P_cold) − H_cold,in
```

Under the usual monotonic enthalpy profiles at fixed pressure, each such location constrains the feasible duty. Minimize the expression over T from the cold inlet temperature to the hot inlet temperature minus ΔT. An endpoint can be limiting, or a phase transition or a heat-capacity change can cause the minimum to occur inside. With constant heat capacities this gives the familiar minimum heat-capacity flow rate multiplied by (hot inlet temperature − cold inlet temperature − target approach).

**What the prototype does.** It samples 17 temperatures, refines sampled valleys with a golden-section search and proposes a duty. For these samples CHEPTA evaluates enthalpy at a specified temperature and pressure (T-P), which avoids the temperature inversion of a P-H flash. The proposal then goes through CHEPTA's ordinary full-zone exchanger calculation, including its internal pinch search, area or UA calculation, and cross detection. The candidate returns that detailed result only if its minimum difference agrees with the target within 0.0001 times the target. An unsuitable proposal or recognized thermodynamic domain failure goes back through the original search.

The pilot did not require an interpolated property table. It uses CHEPTA's current property method for every state and carries no state across calls. The sampling step is a heuristic. A narrow valley can fall between samples, a pure saturated stream can have multiple enthalpies at the same temperature, and mixture models can admit several phase branches. The final check has the same resolution and model limitations as CHEPTA's existing detailed profile; it does not prove a global optimum or validate the thermodynamics against experiments.

The integration uses the predictor only for **counterflow, two process streams, zero specified pressure drop on both sides**, in minimum-approach mode. For pressure loss, local pressure depends on position and the guessed duty. Multipass arrangements have additional feasibility limits. Those cases follow the existing path. A failed MHV1 case is included to check that a faster search cannot silently convert a solver refusal into a successful PR calculation.

## 3. Reproduce the standalone benchmark

Requirements are Python 3.11+, Git, Node.js 22+, and local trusted CHEPTA and CHEPTA-Lab checkouts. Everything here runs offline after those checkouts are available. From the toolkit root:

```sh
mkdir -p work
node --test heat_exchanger/predictor.test.mjs
python3 heat_exchanger/benchmark.py --chepta "$CHEPTA" --lab "$LAB" \
  --repeats 3 --upstream-tests --out work/he5-replay.json
```

The driver makes two temporary clones of the engine's current committed HEAD. In the candidate clone it applies `experiment.patch` and copies `duty-predictor.js` into `src/units/`. Both clones receive flash and profile counters. Preserve the patch and the JS file together. The driver checks that the expected source locations still exist; an incompatible checkout needs review. The `--out` file must be new. Add `--save-full work/he5-full` to keep every complete engine result in a new directory for diagnosis, streams, warnings and independent review. Use a quiet machine and a single benchmark process at a time. The driver alternates run order by repetition and starts each CLI run in a new process. The reported time is CHEPTA's solver/block timer, excluding Node startup, cloning and report generation.

| Standalone case, same engine and machine | Median HE5 time, baseline → candidate | Profile P-H calls | Candidate T-P calls for prediction | Full temperature profiles |
|---|---:|---:|---:|---:|
| Paper inlet streams, PR | 5.031 → 0.553 s | 950 → 76 | 122 | 14 → 1 |
| Earlier connected-plant inlets, PR | 5.229 → 0.688 s | 1,180 → 108 | 122 | 12 → 1 |
| Paper inlet streams, PR + MHV1 | Both returned NO_CONVERGENCE | 1 → 2 | 122 | 0 → 0 |

Medians use three calls per variant. On the second successful case, the duty changed by 0.0101 kW out of 93,483 kW; the refined approach moved by 0.0000088 K. The first case matched closer. The failed case spent additional trial work before falling back. Full tabulations, file hashes, engine revision and successful upstream tests are in [standalone.json](results/standalone.json). These counts cover the instrumented process profile calls and the predictor's additional T-P queries. They exclude calls made elsewhere in the flowsheet or inside an individual flash.

## 4. Run the plant benchmark

```sh
python3 heat_exchanger/benchmark.py --chepta "$CHEPTA" --lab "$LAB" \
  --request "$METHANOL/plant-pr-warm-B4581.request.json" --plant --block HE5 \
  --seconds 1000 --repeats 1 --out work/he5-warm-plant.json
```

This runs both engines with the identical request, tear guesses, property method and solve limits. The request can take minutes per variant. The median with a single run is an engineering pilot; use three or more repetitions on your deployment machine before adopting a performance target. In plant mode, `seconds` records the selected block's cumulative time and `whole_solve_s` records the entire solver time. P-H, T-P and profile counters cover all instrumented minimum-approach calls combined across the plant. The timing reporter can inspect other archived whole-plant results.

The first paired plant run took **242.451 → 168.488 s**. HE5 accounted for **79.544 → 8.320 s** over 16 calls in each run. The duty changed by 0.0070 kW at 93,681 kW. The refined pinch changed by 0.0000061 K, and the largest stream temperature change was 0.0000068 K. All numerical and qualification comparisons passed. The original worker logger captured internal counters for just the first call, so use this pair for elapsed times and physics only. [First plant comparison](results/warm-plant.json)

The reverse-order repeat took **236.095 → 167.552 s** across the plant and **77.178 → 8.330 s** for HE5. All 16 candidate calls passed their detailed profile check. Across those calls the number of evaluated profiles fell from 192 to 16 and the profile P-H calls fell from 18,880 to 1,728. The predictor used 1,952 extra T-P calls. Both plants converged in 16 recycle iterations and passed the comparison again. The column took 121.642 s, about 73% of the optimized solve. The two full results from this repeat are under `results/full/`; use `timing_report.py --top-blocks 4` to inspect them. [Reverse-order comparison](results/warm-plant-repeat.json)

## 5. What must agree

The benchmark compares outcomes, CHEPTA warning/qualification records, all stream identities and component flows, temperatures, pressures, enthalpy flows, vapour fractions, phase identities, phase fractions and compositions. It also compares the selected exchanger's duty, UA, pinch temperature difference, internal/end classification and pinch location, plus the whole-plant numerical balance residuals. The default duty tolerance is 0.002% relative or 0.001 kW absolute; pinch temperature tolerance is 0.001 K. Every tolerance is visible in `compare()`. Differences in solution residuals and direct process quantities are reported separately. Two failures compare on outcome and error code only. In plant mode a failure cannot pass as a verified plant.

`--upstream-tests` additionally runs 34 tests from the existing heat exchange, energy stream and rating suites in the candidate checkout. These include phase-boundary, dense-profile and temperature-cross checks. The bundled analytical tests cover a limiting hot end, a limiting cold end, an internal breakpoint, and insufficient thermal headroom. The full CHEPTA test suite and other plants remain deployment work.

**Pressure-drop control.** To reproduce the guard test, copy Lab's `u-he5-dTmin2-pr.request.json`, add `"dP_hot_kPa": 10` to HE5's block spec, and pass that request to `benchmark.py --request` with your checkout and output paths. Both variants made 950 profile P-H calls across 14 profiles. The candidate made zero predictor T-P calls, and all compared quantities matched exactly. [Control comparison](results/pressure-drop-control.json)

## 6. How to use these results in development

1. **Keep a simple specification simple.** When the engineering input is a known duty, an outlet temperature or an existing area, select that mode. For HE5 the 2 K internal approach is the problem being solved.
2. **Target the supported regime first.** For a trial PR, keep the original solver as the fallback, expose whether the predictor succeeded, and compare the accepted final state across a wider process set. Test phase-changing mixtures, pure-fluid saturation, very small approaches, infeasible targets, pressure drops and repeated calls with changed composition. Check extrapolation warnings as well as duties.
3. **Investigate failures independently.** A P-H flash that cannot resolve the underlying phase state can still fail during exact confirmation. Fixing that flash is a separate task. Include failure metrics so a faster successful subset cannot hide slower rejections.
4. **Measure the complete plant.** Once HE5 becomes cheaper, the column and recycle iterations may dominate. Use full-plant balances, product purities and run timing to decide the next optimization. A cross-iteration cache would need explicit invalidation for changed composition, method, pressure and phase; the prototype requires no such cache.
5. **For pressure-drop or multipass designs**, consider sparse samples or adaptive tabulation as a way to propose a duty. Reconstruct the true local pressures and verify the final detailed profile. Only pursue this extension after profiling those modes.

**A fixed-feed column result.** Lab's original PR + MHV1 column request for a bottoms-to-feed ratio of 0.48672 timed out after 300 s. Its one fixed feed totals 9,412 kmol/h, so the same specification can be written as a bottoms flow of 4,581.00864 kmol/h. The included column probe used CHEPTA's existing fixed-flow solver for that request. It converged in **15.352 s**, and the ratio recomputed from the solved outlet and inlet flows was 0.48672, with zero residual at the reported precision. The material and energy residuals were 1.18 × 10⁻¹¹ kmol/h and −1.42 × 10⁻⁸ kW. The 300 s limit is an archived outcome on Lab's machine. The direct run is local, so these timings establish feasibility and do not give a like-for-like speedup. [Column result](results/column-ratio/comparison.json)

From the toolkit root, run:

```sh
python3 column_ratio_probe.py --chepta "$CHEPTA" \
  --request "$METHANOL/col-mhv1-BF0.48672.request.json" --work work/column-ratio
```

The probe writes the generated request, full result and ratio comparison. It supports an isolated rigorous column with one direct fixed feed. The closed plant benchmark already used fixed bottoms flow, so this change adds no measured plant-level savings here. An engine implementation could compute the target from the current feed on each column call, preserve the user's original ratio in the output, and verify its residual. Multiple feeds and zero-flow handling need dedicated tests. Recoveries and product composition targets involve unknown outlet compositions and require their own solver approach.

## Literature and repository pointers

- CHEPTA's baseline equations, profile search, source citations and model limits. [Heat exchanger implementation at b6598a5](https://github.com/FaireDose/CHEPTA/blob/b6598a5/src/units/heat-exchange.js)
- The two HE5 inlet cases, Lab's 2 K specification, reference duties, and original plant timings. [Lab run report at 8e5ef70](https://github.com/FaireDose/CHEPTA-Lab/blob/8e5ef70/cases/methanol-co2-campos-2022/results-chepta-0.6.3/README.md)
- DWSIM documents separate heat-duty, UA and minimum-internal-approach calculation modes. [DWSIM calculation modes](https://dwsim.org/api_help/html/T_DWSIM_UnitOperations_UnitOperations_HeatExchangerCalcMode.htm)
- IDAES describes a spatially discretized model for detailed exchanger profiles and a simpler 0-D representation. [IDAES 1-D exchanger](https://idaes-pse.readthedocs.io/en/2.5.0/reference_guides/model_libraries/generic/unit_models/heat_exchanger_1D.html)
- CoolProp documents pressure–enthalpy and pressure–temperature interpolation tables, relevant if reusable property tables are explored later. [CoolProp tabular interpolation](https://coolprop.org/coolprop/Tabular.html)

The temperature-coordinate predictor here is an experimental derivation for CHEPTA. The external references provide engineering context rather than independent validation of its implementation.
