# Inputs from CHEPTA-Lab's check of CHEPTA 0.6.4 (ethylene glycol plant)

The reduced request files of CHEPTA-Lab (https://github.com/FaireDose/CHEPTA-Lab, public, main at commit 7d567ac,
folder `cases/ethylene-glycol-shehata-2024/chepta-0.6.4/reduced/`) that showed the faults it reported as R1 and R3 in
`reports/lab-turn1-handoff.md` ("Technical detail"), copied unchanged with Lab's saved outputs. They are inputs, not
data: their stream values are Lab's readings of the plant of Shehata et al. (2024), or CHEPTA's own streams of an
earlier round, and no number of CHEPTA is fitted to them. `test/lab-requests-064-columns.test.js` runs them (decision
2026-12-09-03).

| File | Lab's request | Fault on 0.6.4 |
|---|---|---|
| r1-eo-teg-bubble.request.json, .output.json | R1: a feed of ethylene oxide, 1160 kmol/h, at 3534 kPa and VF 0 (its bubble point), Wilson, triethylene glycol listed at zero flow | `OUT_OF_RANGE`: triethylene glycol's vapour-pressure curve extrapolated to 775 K has no finite value |
| r1-control-eo-only.request.json, .output.json | R1's control: the same feed without triethylene glycol listed | none: 422.69 K |
| component-info-teg.request.json, .output.json | triethylene glycol's record as 0.6.4 gives it (critical temperature 769.5 K, critical pressure 3320 kPa) | none (Lab's evidence for R1) |
| r3-side-draw-free-in-loop.request.json | R3: the MEG column (rigorous, 28 stages, feed 14, 13 kPa, total condenser, distillate 5 kmol/h and condenser duty given, a liquid side draw on stage 4 without a rate), the ethylene glycol in the bottoms asked (0.4719 kmol/h), inside a recycle (distillate to the mixer before the column). No saved output in Lab's folder | `OUT_OF_RANGE` after 43 s: the side draw searched only up to 252.9 mol/s, 80 % of the feed, and "the specification is exceeded, not out of reach" (reproduced by the coordinator on 53769a5) |

Lab's R2 input of the same folder (`r2-eo-water-200C`, dilute ethylene oxide above its critical temperature) is not
copied here: it is another worker's task.
