# CHEPTA-Lab's finding T3-1: a toluene liquid with traces of hydrogen and methane, SRK, 250 kPa

Inputs, not data: no number of CHEPTA is fitted to them. `test/bubble-light-gases.test.js` runs them
(decision 2026-12-09-09).

| File | Where it comes from | On 0.6.4 (npm) and on `main` abe544f |
|---|---|---|
| t3-1-h2-ch4-toluene-250kPa.request.json | CHEPTA-Lab's smallest request for T3-1, case-free, as the engine coordinator sent it on 2026-12-09 (hydrogen 0.03, methane 0.559, toluene 140.9 kmol/h; 250 kPa; VF 0; SRK); `input_hash` 39b05503f5801190 | `not_converged`, exit 5: "Feed F: SRK bubble temperature at P = 250 kPa: no two-phase solution found (non-finite residual from Wilson's K-values, and no sign change found between 103.4 and 861.9 K). The state is probably at or above the mixture's critical region ..." |
| t3-1-column-feed.request.json | built here: the same feed into a 10-stage column at 250 kPa (partial condenser, reflux ratio 2, distillate 2 kmol/h). Lab's column is not in the finding; this column is only a carrier for the feed | `not_converged`, the same message, at the feed F |

The controls of Lab's table are computed in `validation/python/reference_bubble_light_gases.py` (its `CASES`), not
stored as requests. Lab's control "H2 0.03 + benzene + toluene" gives no benzene flow; 1 kmol/h is used, as in Lab's
last row.
