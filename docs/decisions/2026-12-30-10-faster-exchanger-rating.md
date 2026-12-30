# 2026-12-30-10: faster rating of exchangers (area given, heat found)

Branch `claude/faster-exchanger-rating`. Asked by the coordinator: the open point of [decision 2026-12-30-09](2026-12-30-09-faster-water-enthalpy.md).

## In short

- **Two rated exchangers in a recycle now take 0.5 s instead of 4.0 s.** With calculated tubes: 1.7 s instead of 4.9 s.
- **The answers are the same** within the limits the search already had: the heat within 1 part in 10 million of the most the exchanger could transfer.
- **What took the time:** the search tried 10 to 30 heats for each exchanger, and flashed both streams again along the whole exchanger for each one. Now 3 trials are usually enough.
- **Every example gives the same result to the last digit.** None of them rates an exchanger, so the cases below were made for this.

## What was measured

Ethanol and water (NRTL). A pass is one round of the recycle. "Enthalpies" are calls for the enthalpy of a pure liquid.

@@TABLE@@

- "Asked twice" was not the main cost, except in the first two recycles. There the drum has a fixed temperature, so every pass brings the same streams. This was left: a real recycle brings slightly different streams each time.
- Decision -09 measured 13 s for two exchangers. Its feed composition was not written down, so the plant was made again with 20 % ethanol; it took 4.0 s here before the change.

## Time

Median of 3 runs, seconds.

| Case | Before | Now |
|---|---|---|
| Two exchangers in a recycle, typed U | 4.04 | **0.53** |
| One exchanger in a recycle, typed U | 0.48 | **0.16** |
| The example with calculated tubes, both rated | 4.86 | **1.69** |
| The same plant, typed U | 2.26 | **0.43** |
| Two liquids, one exchanger | 0.24 | **0.03** |
| Boiling / condensing, one exchanger | 0.44 / 0.89 | **0.10 / 0.09** |

## What changed

| Change | Effect |
|---|---|
| The next heat to try comes from a rough area, made with the temperatures already known. The full calculation still decides | 3 trials instead of 10 to 30 |
| Temperatures already calculated are used again, inside one rating only | the final result costs few new flashes |
| While searching, the smallest temperature difference is looked for inside a zone only where the two streams could meet there | about half of each trial |
| The pressure drop in the tubes is settled first, and the whole report is made once, at the end | calculated tubes only |
| The names of the databank's components are listed once. Before, each viscosity searched the whole list | calculated tubes only: about a fifth of its time |

## Are the answers the same?

| Compared | Largest difference |
|---|---|
| All examples (the heat network included) | 0 |
| The cases above: heat | 0.0000085 % |
| The cases above: temperature of a stream | 0.0000013 K |
| @@N@@ random exchangers, old beside new (4 arrangements, 4 mixtures, pressure drops, steam, water, calculated tubes): heat, as a part of the most possible | 0.000007 % |
| The same: outlet temperature | 0.00003 K |

Three things to know:

- **An exchanger that is far too large.** The streams then almost touch, and the area "with all 20 zones" depends on the last digits of the heat. It changed by up to 3 % in the pinched cases above and by more in extreme ones (7000 m² where a few would do). The heat and the temperatures did not. The old value was just as arbitrary.
- **Some of these were refused before by accident.** The old search could stop just beyond the point where the streams touch, and then reported a temperature cross. The new one stops just before it and gives the result. In the random cases about 1 in 15 differed so.
- **Crossflow.** The book's equation jumps at one point (NTU = 1), and close to it up to three heats need the same area. This was so before. The answer no longer depends on where the search begins.

## Does a result depend on what was calculated before?

No. Tested: the search begun at half, at 0.98 and at 1.3 times the answer; the recycle from nothing and from its saved result; the same plant again after another plant (the same to the last digit, with the same number of flashes). The kept temperatures belong to one rating and are dropped with it. The list of names holds only CHEPTA's own databank, never the user's components.

## Checks

@@CHECKS@@

## What is left

- An exchanger that is far too large, with the streams touching inside it, still takes up to about 2000 flashes in the worst random cases. Most take 200.
- The design with a smallest temperature difference (`dTmin_K`) has a search of its own. It was not changed.

## To decide

Nothing.
