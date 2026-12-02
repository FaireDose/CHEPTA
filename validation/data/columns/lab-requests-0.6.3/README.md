# Inputs from CHEPTA-Lab's check of CHEPTA 0.6.3 (finding M9) and the plant run plant-vl-boilup

The request files of CHEPTA-Lab (https://github.com/FaireDose/CHEPTA-Lab, public, main at commit 8e5ef70, read
2026-12-01), copied unchanged. They are inputs, not data: their feed is Lab's reading of the paper's stream 29
(Campos et al. 2022, the methanol column of the CO2-to-methanol plant), and no number of CHEPTA is fitted to them.
`test/columns-specs-m9.test.js` runs them (decision 2026-12-01-04).

All but the last are the methanol column alone: 30 stages, feed on stage 24, 100 kPa, the vapour + liquid condenser at
326.15 K (53 C), reflux ratio 2, PR + MHV1, the paper's feed 29 (9,412 kmol/h), and one more specification.

| File | Lab folder | Specification | On 0.6.3 (Lab, limits.time_ms 300,000) |
|---|---|---|---|
| col-mhv1-BF0.48672.request.json | cases/methanol-co2-campos-2022/results-chepta-0.6.3 | bottoms / feed = 0.48672 (`flow_ratio`) | `out_of_time`, no best point (M9) |
| col-mhv1-BF0.485.request.json | the same | bottoms / feed = 0.485 | `out_of_time` at 1,200,000 ms (M9) |
| col-mhv1-BF0.488.request.json | the same | bottoms / feed = 0.488 | ok, 37 s (a converged neighbour) |
| col-mhv1-recMeOH0.96115.request.json | the same | recovery of methanol in the liquid distillate 0.96115 | `out_of_time` (M9) |
| col-mhv1-recMeOH0.965.request.json | the same | the same, 0.965 | `out_of_time` (M9) |
| col-mhv1-recMeOH0.955.request.json | the same | the same, 0.955 | ok, 72 s (a converged neighbour) |
| col-mhv1-ratioB0.00015.request.json | the same | methanol / water in the bottoms 1.5e-4 (`component_ratio`) | `out_of_time` (M9) |
| col-mhv1-ratioB0.0005.request.json | the same | the same, 5e-4 | `out_of_time` (M9) |
| col-mhv1-ratioB5e-05.request.json | the same | the same, 5e-5 | ok, 289 s (a converged neighbour) |
| col-mhv1-B4581.request.json | the same | bottoms flow 4,581 kmol/h | ok, 21 s (a converged neighbour) |
| plant-vl-boilup.request.json | cases/methanol-co2-campos-2022/results-chepta-main-415da41 | the closed plant (PR), the column with reflux ratio 2 and boil-up ratio 1.17155, its condenser at 53 C | `NO_CONVERGENCE` on main 415da41 and on the proposal 0029 branch (decision 2026-11-26-09) |
