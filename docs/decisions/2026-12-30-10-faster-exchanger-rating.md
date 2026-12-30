# 2026-12-30-10: faster rating of exchangers (area given, heat found)

Branch `claude/faster-exchanger-rating`. Asked by the coordinator: the open point of [decision 2026-12-30-09](2026-12-30-09-faster-water-enthalpy.md).

## In short

- **Two rated exchangers in a recycle now take 0.4 s instead of 2.9 s.** With calculated tubes: 1.6 s instead of 4.3 s.
- **The heat and the temperatures are the same** within the limits the search already had: the heat within 1 part in 10 million of the most the exchanger could transfer.
- **What took the time:** the search tried 10 to 30 heats for each exchanger, and flashed both streams again along the whole exchanger for each one. Now 3 trials are usually enough.
- **Every example gives the same result to the last digit.** None of them rates an exchanger, so the cases below were made for this.

## What was measured

Ethanol and water (NRTL). A pass is one round of the recycle. "Enthalpies" are calls for the enthalpy of a pure liquid.

| Case | Flashes, before | Now | Per pass, before | Now | Asked twice, before | Now | Enthalpies, before | Now |
|---|---|---|---|---|---|---|---|---|
| Two exchangers in a recycle, typed U | 3725 | **543** | 1242 | 181 | 2124 | 273 | 93,862 | 14,162 |
| One exchanger in a recycle, typed U | 1272 | **300** | 424 | 100 | 731 | 151 | 35,472 | 8,388 |
| The example `exchanger-tubes-ethanol`, both rated with their own areas and calculated tubes | 4361 | **1870** | 872 | 374 | 1056 | 39 | 125,534 | 53,324 |
| The same plant, typed U | 4738 | **614** | 948 | 123 | 737 | 11 | 133,588 | 17,250 |
| One exchanger, two liquids, typed U | 690 | **114** | | | 76 | 0 | 19,642 | 3,166 |
| One side boils (steam heats) | 395 | **83** | | | 62 | 0 | 8,886 | 1,958 |
| One side condenses | 934 | **121** | | | 192 | 0 | 24,012 | 3,102 |
| Area far too large: more heat would cross the temperatures | 2468 | **199** | | | 108 | 0 | 62,302 | 4,960 |
| One exchanger, calculated tubes | 846 | **390** | | | 146 | 0 | 24,338 | 11,110 |

- "Asked twice" was not the main cost, except in the first two recycles. There the drum has a fixed temperature, so every pass brings the same streams. This was left: a real recycle brings slightly different streams each time.
- Decision -09 measured 13 s for two exchangers. Its feed composition was not written down, so the plant was made again with 20 % ethanol; it took 2.9 s here before the change, on a computer that may be faster.

## Time

Median of 3 runs, seconds.

| Case | Before | Now |
|---|---|---|
| Two exchangers in a recycle, typed U | 2.87 | **0.36** |
| One exchanger in a recycle, typed U | 0.34 | **0.10** |
| The example with calculated tubes, both rated | 4.32 | **1.60** |
| The same plant, typed U | 1.90 | **0.21** |
| Two liquids, one exchanger | 0.18 | **0.04** |
| Boiling / condensing, one exchanger | 0.31 / 0.76 | **0.11 / 0.10** |

The examples, which rate nothing, take the same time as before within the spread of the measurement: the tubes example (a design) 1.5 and 1.3 s, brine evaporator 0.7 and 0.7 s, ethyl acetate 0.5 and 0.5 s, terephthalic acid 0.4 and 0.4 s, all others 0.2 s or less. The largest difference in any result is 0.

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
| 335 random exchangers, old beside new (4 arrangements, 4 mixtures, pressure drops, steam, water, calculated tubes): heat, as a part of the most possible | 0.000009 % |
| The same: outlet temperature | 0.00002 K |
| 2143 crossflow exchangers, old beside new: heat, as a part of the most possible | 0.000004 % |

Three things to know:

- **An exchanger that is far too large.** The streams then almost touch, and the area "with all 20 zones" depends on the last digits of the heat. It changed by 2 % in the case above and by 37 % in the most extreme random one (7033 m²). The heat and the temperatures did not. The old value was just as arbitrary.
  **Found in the review and repaired here:** the cost estimate took this arbitrary area in place of the one you typed. In 22 of 112 random cases the two differed by more than 2 %, at worst 11 times.
  The result's `area_m2` is now your area; the other is `rating.area_at_duty_m2`, and the note says it as before. The screen showed your area already. CHEPTA 0.7.0 and 0.7.1 have the error.
- **Some of these were refused before by accident.** The old search could stop just beyond the point where the streams touch, and then reported a temperature cross. The new one stops just before it and gives the result. This was so in 8 of the 335 random cases. No case that worked before is refused now.
- **Crossflow.** The book's equation jumps at one point (NTU = 1), and close to it up to three heats need the same area. This was so before. There the old search is kept, trial by trial, so the same one is found. The answer no longer depends on where the search begins.

## Does a result depend on what was calculated before?

No. Tested: the search begun at half, at 0.98 and at 1.3 times the answer; the recycle from nothing and from its saved result; the same plant again after another plant (the same to the last digit, with the same number of flashes). The kept temperatures belong to one rating and are dropped with it. The list of names holds only CHEPTA's own databank, never the user's components.

## Checks

- **New test,** `test/rating-speed.test.js`: it counts flashes, not seconds.
- **The whole test suite:** 2,582 tests, 2,569 passed, 0 failed, 12 skipped, 1 marked as an open point since before this change (a ternary azeotrope). No existing test or datum was changed.
- **The release replay:** all 7 cases pass, with the same key numbers, balances and warnings before and after.

## What is left

- An exchanger that is far too large, with the streams touching inside it, can still take 1000 to 4600 flashes in the worst random cases (up to 5600 before). Half of all random cases take fewer than 125 (before: 700).
- The design with a smallest temperature difference (`dTmin_K`) has a search of its own. It was not changed.

## To decide

Nothing.
