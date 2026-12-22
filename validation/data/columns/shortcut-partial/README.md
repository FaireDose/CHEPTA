# A shortcut column with a partial condenser and dissolved light gases

`srk-gases-partial.request.json`: the request CHEPTA-Lab reported (CR-1): benzene + toluene with 0.026 kmol/h hydrogen
and 0.57 kmol/h methane on SRK, the shortcut column with a partial condenser at 250 kPa and a pressure drop of 30 kPa.
On commit 939ec66 it was refused (`bubble_pressure_above_P`), because the vapour distillate's bubble point was asked for.
It is an input, not measured data. Reference: `validation/python/reference_shortcut_partial_condenser.py` (fixture
`validation/fixtures/shortcut-partial-condenser.json`); test: `test/columns-shortcut-partial.test.js`; decision:
[2026-12-22-01](../../../../docs/decisions/2026-12-22-01-shortcut-partial-condenser.md).
With the gases its reflux and stages were far too low until decision
[2026-12-22-02](../../../../docs/decisions/2026-12-22-02-shortcut-feed-reference.md) (`validation/python/reference_shortcut_feed_gases.py`,
`test/columns-shortcut-feed-gases.test.js`).
