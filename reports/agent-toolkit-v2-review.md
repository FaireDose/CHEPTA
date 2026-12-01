# Review of the CHEPTA agent toolkit v2 (2026-12-01)

The toolkit was written by another agent at the maintainer's request. The code reviewed is the copy in
`reports/agent-toolkit-v2/`; the large result files and the plot were left out.

It was tested against CHEPTA b6598a5 (= v0.6.3) and CHEPTA-Lab 8e5ef70. I read every tool. I ran the predictor's tests
(3 pass) and checked the engine patch against `src/units/heat-exchange.js` at v0.6.3.

## Verdict per idea

| Tool or idea | What it does | Usefulness | Bugs and risks found | Decision |
|---|---|---|---|---|
| **Exchanger duty predictor** (`heat_exchanger/duty-predictor.js`, `experiment.patch`) | Proposes the duty of an exchanger given by a minimum approach in one pass over the temperature range: the largest duty that keeps T_hot ≥ T_cold + ΔT at every point, the two-stream form of the composite-curve (pinch) construction. CHEPTA's full profile then checks it, and falls back to today's search when the check fails. | **High.** On Lab's warm methanol plant, HE5 drops from 77-80 s to 8.3 s, and the plant from 236-242 s to 168 s (−30 %). Duty within 0.01 kW of 93,681 kW, pinch within 1e-5 K, all streams and warnings equal. | Sound. The guess is only returned when the full-zone profile meets the approach within 1e-4 ΔT, the same acceptance as today's search. Time-limit errors (OUT_OF_TIME) are not swallowed. Its T-P states lie inside those today's code already evaluates for the largest duty, so it adds no new range warnings. Risks: (1) a `RangeError` of any origin is swallowed; it should catch only its own. (2) A failed guess costs about 122 extra T-P flashes (the PR + MHV1 case). (3) It applies only to counterflow with no pressure drop. | **Build in CHEPTA**, with the fixes, tests for each limiting end and for an internal pinch, and a timing check on Lab's plant. |
| **Column bottoms/feed ratio as a flow** (`column_ratio_probe.py`) | A `flow_ratio` of bottoms to feed, for a column with a known feed, is the bottoms flow r·F. | **High as an engine change; the probe itself is not needed.** Lab's PR + MHV1 column at B/F = 0.48672 timed out at 300 s; as a fixed bottoms flow it converges in 15 s with the ratio exact. | The probe handles only one fixed feed and no other settings. In the engine, the conversion must use the column's feed at each call (inside a recycle), and keep the user's ratio in the output. | **Build in the engine**, as part of Lab's M9 (column specs that time out). |
| **`section.mjs`**: cut a unit or section out of a plant result | Builds an ordinary request for chosen blocks, with the cut inlets as feeds from a saved result (T-P or P-H), checks the result's input hash, and `--verify` replays it and compares every stream to 1e-7. | **High.** It makes the small reproducible cases CHEPTA asks Lab for (M7 and M8 were made by hand) and saves reading 400 k tokens of plant result. | Minor: crashes if a stream has no `phases`; tear flags are removed correctly; refuses design specs (right). | **Build in CHEPTA** as `chepta section`, with tests. |
| **`fit_job.py`**: refit one pair in a throw-away clone and replay a case | Lists the installed sets, ThermoML hits and fit definitions for a pair; optionally runs `fit_parameters.py --only` in a temporary clone and replays a request before and after. | **Medium.** Useful to a data worker. | It works with CHEPTA's real fitter flags. It never installs or builds in the clone; the replay sets no time limit. It does not run the other scripts of DATA_RULES section 9, so its "after" engine is not a full data change. Correctly, it approves nothing. | **Add to CHEPTA's tools** (`validation/python/`), stating that it is an experiment and not a data change. |
| **`audit.py`**: check a paper's stream table and balances with rounding intervals | Decimal interval arithmetic: fraction sums, component and element balances per block, removal claims. | **High for Lab**: Lab audits every paper by hand today. | **One real pitfall:** a fraction printed "0" gets ±0.5 as its rounding, which hides any imbalance unless `fraction_rounding_cap` is set (Shehata sets it). It should treat a bare integer fraction as exact or warn. | **For Lab**, with this fix, in Lab's next phase. |
| **`unknowns.py`**: ranges of unknowns from linear balances | Linear programming, with min and max per variable, or one irreducible conflicting set. | **Medium for Lab.** | None found. | **For Lab.** |
| **`find_chepta_runs.py`**, **`chepta_agent.py`** (case inventory, JSON diff) | Find earlier runs by unit, component and method; list a case's files; diff two results. | **Medium for Lab.** | None found. | **For Lab.** |
| **`screen_paper.py`** | Keyword index of a paper's pages and lines. | **Low-medium.** An agent can grep itself; the first pass is a bit cheaper. | None. | For Lab, optional. |
| **`timing_report.py`** | Per-exchanger time, calls and pinch from a result. | **Low.** `chepta summary` (0.6.3) already gives the slowest blocks with calls. | None. | Not adopted. The exchanger's pinch could go into the summary later. |
| **`context_cost.py`**, **`benchmark.py`** | Token counts; baseline-versus-candidate timing. | Measurement only. | None. | The benchmark's comparisons are used to check the predictor; not added. |

## What I am doing now (CHEPTA's phase)

1. Worker: the exchanger duty predictor in the engine.
2. Worker: `chepta section`, `fit_job.py`, and the run summary's commit bug that Lab reported (the commit read in the
   caller's folder, not CHEPTA's).
3. Then Lab's M7 and M8 (the flashes on PR + MHV1), and M9 with the ratio-as-flow change (the columns).

The Lab tools go to Lab's coordinator for Lab's next phase. CHEPTA and Lab do not work at the same time.
