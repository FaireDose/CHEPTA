# Requests of the release replay

`npm run replay` (scripts/replay.mjs; docs/HANDOVER.md, "The release replay"; decision 2026-12-03-01) replays public
requests through the command line. Two of them are made for it and kept here; the others are already in the repository
(`validation/data/columns/lab-requests-*`, `validation/data/lab-requests-063-mhv1/`). They are inputs, not data: no
number of CHEPTA is fitted to them.

| File | What it is | Made from |
|---|---|---|
| cavett-rosen2005.request.json | the Cavett problem as a `solve_flowsheet` request: 16 components, four flash drums, three recycles, Peng-Robinson with the databank's k_ij | `validation/fixtures/flowsheet-suite.json`, the case of kind "cavett" (flowsheet, components, model), unchanged; the specification is Cavett 1963 as printed by Rosen, CACHE News, Fall 2005, `validation/data/flowsheets/cavett_rosen2005.json` |
| analytic-recycle.request.json | ethanol + water, 100 kmol/h feed, a mixer and a splitter with a 50 % recycle | written for the replay: the recycle at steady state equals the feed, F r/(1-r) = 100 kmol/h |
