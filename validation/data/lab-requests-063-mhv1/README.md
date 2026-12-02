# Inputs from CHEPTA-Lab's run of CHEPTA 0.6.3 on PR + gE (MHV1): findings M7 and M8

The request files of CHEPTA-Lab (https://github.com/FaireDose/CHEPTA-Lab, public, main at commit 8e5ef70, read
2026-12-01) that showed its findings M7 and M8 on CHEPTA 0.6.3, from
`cases/methanol-co2-campos-2022/results-chepta-0.6.3/`, copied unchanged. They are inputs, not data: their stream
values are Lab's readings of Campos et al. (2022), or CHEPTA's own streams of an earlier run, and no number of CHEPTA is
fitted to them. `test/mhv1-flash-m7-m8.test.js` runs them (decision docs/decisions/2026-12-01-03-mhv1-flash-m7-m8.md).

| File | What it is | On 0.6.3 |
|---|---|---|
| mini-ph-H2-CO2-H2O-mhv1.request.json | H2 + CO2 + water (stream 39-REC's mole %), 306.15 K, 100 kPa, an adiabatic heater (a P-H flash), PR + MHV1 | `NO_CONVERGENCE`, "PR: no physical root at 31.36 K" (M7) |
| mini-ph-H2-CO2-H2O-pr.request.json | the same on PR (k_ij), Lab's control | ok, 306.15 K |
| mini-tp-H2-CO2-H2O-mhv1.request.json | the same as a T-P flash at 306.15 K, PR + MHV1, Lab's control | ok |
| u-mixer1-mhv1.request.json, u-mixer4-mhv1.request.json, u-valve1-mhv1.request.json, u-he4-mhv1.request.json, u-he6-mhv1.request.json | the paper's units alone on their inlets, PR + MHV1 | `NO_CONVERGENCE`, "no physical root at 40-84 K" (M7) |
| mini-tp-cp3-300K-7000kPa-mhv1.request.json | the composition CHEPTA reported at CP3 (98 % CO2), a flash at 300 K and 7000 kPa, PR + MHV1 | `PHASE_SPLIT`, "may split into two liquids" (M8) |
| mini-tp-cp3-300K-7000kPa-pr.request.json | the same on PR (k_ij), Lab's control | ok, one liquid |

Lab's other inputs of the same folder (u-he5-dTmin2-mhv1, 13 s, and the plant runs) are not copied: the test would be
slow, and the five units above take the same path.
