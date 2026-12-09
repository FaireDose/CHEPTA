# Inputs from CHEPTA-Lab's request R2 on CHEPTA 0.6.4

The request file of CHEPTA-Lab (https://github.com/FaireDose/CHEPTA-Lab, public, main at commit 7d567ac) that showed
request R2 on CHEPTA 0.6.4 (Lab's handoff `reports/lab-turn1-handoff.md`, table "Technical detail", row R2), copied
unchanged, and one column input built here from Lab's inputs. They are inputs, not data: their stream values are Lab's
readings of the paper (Shehata et al., Sci. Rep. 14, 28375, 2024) or CHEPTA's own streams, and no number of CHEPTA is
fitted to them. `test/lab-requests-064-r2.test.js` runs them (proposal 0033; decision 2026-12-09-02).

| File | Lab case, run | On 0.6.4 |
|---|---|---|
| r2-eo-water-200C.request.json | cases/ethylene-glycol-shehata-2024/chepta-0.6.4/reduced: a feed of water 90 + ethylene oxide 10 kmol/h at 473.15 K and 3480 kPa, Wilson | `OUT_OF_RANGE` "Feed F: Ethylene oxide, heat of vaporization: Ethylene oxide: no heat of vaporization at 473.15 K, at or above its critical temperature (468.92 K) ..." (Lab's `.output.json` beside it, read 2026-12-09) |

Built here from a Lab input (not a Lab file):

| File | Built from | On 0.6.4 |
|---|---|---|
| megcol-side1116-eo-trace.request.json | Lab's MEG column MEGCOL of `cases/ethylene-glycol-shehata-2024/chepta-0.6.4/results/p04-plant-closed-deh-free-meg-side-fixed.request.json` (28 stages, feed stage 14, 13 kPa, total condenser, distillate 5 kmol/h, condenser duty 21513.56 kW), behind its valve VLV104 (13 kPa), fed with the dehydration column's bottoms of Lab's `results/f01-deh-P20-fs13.request.json` as CHEPTA 0.6.4 computes them (6 significant digits; ethylene oxide 1.2904e-11 kmol/h; 422.4288 K, 20 kPa). The liquid side draw on stage 4 is 1116 kmol/h instead of Lab's 1107.99, so that the bottom stage passes ethylene oxide's critical temperature as in Lab's plant (469.03 K there); with 1107.99 this feed's bottoms stay at 460.9 K and the column solves on 0.6.4. `limits.time_ms` 400000 | `NO_CONVERGENCE`: "the bubble-point start failed: Ethylene oxide, heat of vaporization: ... no heat of vaporization at 473.87 K, at or above its critical temperature (468.92 K) ..."; then the two continuations stop at 90 % and 33 % of the way. The same with ethylene oxide at zero flow: the column keeps every component's flow at least 1e-30 of the feed (`src/units/columns/engine.js`), so a listed component is always in the stages' liquid |
