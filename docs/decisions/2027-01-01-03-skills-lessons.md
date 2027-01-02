# 2027-01-01-03: the lessons of 0.8 in the skills

Asked by the maintainer on 2027-01-01: add to the fitting skill and the others what was learned since each was last updated. Written by the CHEPTA coordinator (an AI session).
**No rule, parameter or model changes.** One small fault was repaired (below).

## What was added

| Skill | New |
|---|---|
| `fitting-model-parameters` | after one fault, screen all pairs before the next refit; judge the prediction first; what got worse by the ethanol + water refit. The worked examples stand in the order of their numbers |
| `building-a-process-simulator` | columns with ions; how to check a finished change before it is merged; the ion cases moved to the other worked cases; the table says what 0.7.0 released |
| `developing-process-options` (last changed 2026-12-12) | collect faults, then order them by what depends on them; how to ask the person who decides; two worked examples (ions inside the liquid, a method for every unit) |
| `estimating-process-cost` | heat recovery, materials for salt and acid, jumps at the limit of a rule |
| `chepta`, and the same text for other assistants (`ai/instructions/use-chepta.md`) | a few lines on salts and heat recovery, and that they are not in the published 0.7.1 |

**Corrected in the `chepta` skill:** "columns refuse salts" (they take them since [2026-12-31-03](2026-12-31-03-ion-columns.md)); cost is in versions after 0.7.1, not after 0.7.0; about 175 components, not 110.

## The contributor skill is removed

Decided by the maintainer on 2027-01-02. It repeated AGENTS.md, which every assistant reads anyway. Its two cards, [refit-or-not](../../ai/skills/fitting-model-parameters/cards/refit-or-not.md) and
[missing-property](../../ai/skills/fitting-model-parameters/cards/missing-property.md), moved unchanged to the fitting skill. The download `contributor-skill.zip` is gone from the website; releases up to 0.7.1 keep theirs.

## A fault found on the way

`CHEPTA.listComponents({ electrolytes: true })`, which the skill names, left the salts out: the page's function did not pass the option on. Repaired in `src/index.js`, with a test in `test/ai-instructions.test.js`.

## The screen of the heats of mixing

`node validation/heat_of_mixing_screen.mjs` compares the default NRTL pairs at 25 °C with Modified UNIFAC 2.0, and both with the measured heats in `validation/data/`.

- 548 default pairs, 539 compared, **152 more than 1000 J/mol apart.** The largest are pairs with solids (citric, succinic, benzoic acid), fitted to solubilities.
- On measured heats (mean distance): methanol + water 888 to 897 J/mol (prediction 274 to 301), glycerol + water 887 (310), acetic acid + 1-butanol 635 (76), 2-propanol + water 310 (184), 1-propanol + water 268 (310), ethanol + cyclohexane 245 (74).
- The prediction is off as well, so this is a list of places to look at, not a list of errors. The refit is the next fitting task (the maintainer, 2027-01-01).

## To check

Nothing against a source: every number was taken from the records linked in the skills or from the script above.
