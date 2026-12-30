# 2026-12-30-09: a faster enthalpy of liquid water

Branch `claude/faster-water-enthalpy`. Asked by the coordinator, after a worker reported that flowsheets with water spend most of their time on the enthalpy of water.

## In short

- **The report is right.** With one or two rated exchangers (a given area) in a recycle, about 78 % of the time went into the enthalpy of liquid water.
- **Most of that work was not needed.** The enthalpy adds up the heat capacity of the liquid from the steam tables. For each value CHEPTA also calculated the steam in equilibrium with it, and then threw it away.
- **Now only the heat capacity of the liquid is calculated.** The two exchangers take 13 s instead of 37 s.
- **The results do not change at all,** not even in the last digit. There is no table and no new approximation.

## Where the time went, before

Share of the calculation time in %, from the profiler (`node --cpu-prof`).

| Flowsheet | Enthalpy of liquid water | Everything else |
|---|---|---|
| Two rated exchangers in a recycle | **77** | 23 |
| One rated exchanger in a recycle | **79** | 21 |
| Terephthalic acid, recrystallization | **78** | 22 |
| Citric acid evaporator | **57** | 43 |
| Ethanol and water, flash with a recycle | **50** | 50 |
| Ethanol and water, heater and flash | **39** | 61 |
| Succinic acid crystallizer | 15 | 85 |
| Ethyl acetate with a design specification | 15 | 85 |
| Acetic acid extraction | 3 | 97 |

Of the 77 % with two exchangers, about 46 points were for the steam that was not needed and 27 for the liquid. After the change the enthalpy of water takes 34 % of a much shorter time.

## Before and after

Median time in seconds (5 runs; the rated exchangers 3 runs, but one run for "before" with two exchangers).

| Case | Before | Now | Largest difference in a result |
|---|---|---|---|
| Two rated exchangers in a recycle | 37.1 | **13.2** | 0 |
| One rated exchanger in a recycle | 10.9 | **3.1** | 0 |
| Terephthalic acid, recrystallization | 1.48 | **0.33** | 0 |
| Citric acid evaporator | 0.23 | **0.11** | 0 |
| Ethyl acetate with a design specification | 0.51 | 0.50 | 0 |
| Heat targets, benzene and toluene (no water) | 0.15 | 0.18 | 0 |
| The seven other examples | 0.02 or less | 0.02 or less | 0 |

- The two cases with rated exchangers are ethanol and water (NRTL): a feed of 100 kmol/h, a flash at 360 K, and exchangers of 10 and 8 m² that heat the feed with the hot liquid and the vapour. They were made for this measurement and are not in `examples/`.
- The case without water does not use the changed code; its difference is the spread of the measurement.
- The heat exchanger network of the examples gives the same report as before.

## What changed

- `src/thermo/iapws/if97.js`: `cpSaturatedLiquid` gives the heat capacity of the liquid alone, and `saturatedLiquidT` its full state. Both use the same terms in the same order as before.
- `src/thermo/pure.js`: the heat capacity, density and enthalpy of liquid water use them.

## How it was checked

- **Same numbers:** 30,453 temperatures from 230 K to the critical point, old code beside new: identical in every bit, and the same error messages where there is no value.
- **The comparison with the IAPWS tables** (`test/steam.test.js`) is unchanged, and the new functions are compared with it bit for bit (`test/water-liquid-heat-capacity.test.js`).
- **It stays fast:** a test counts the work, not the seconds. One heat capacity takes 40 calls of the power function instead of 439, and one liquid enthalpy at 360 K takes 965 instead of 10,541.
- **The whole test suite:** 2,561 tests, 2,548 passed, 0 failed, 12 skipped, 1 marked as an open point since before this change (a ternary azeotrope).
- **The release replay:** all 7 cases pass, with the same key numbers, balances and warnings before and after. Its methanol plant (Peng-Robinson) is as fast as before, 171 s: it does not use this enthalpy.

## What was not done

- **Remembering more values** would help little: with two exchangers, 77 of every 100 calculated temperatures are new ones.
- **A table, or sums kept every 25 K,** could save at most the 34 % that is left, but the last digits would change. The gain was not worth it.
- **An exact formula** does not exist for this sum: the pressure of the boiling water changes along the way.

## What is left

Two rated exchangers still take 13 s. This time is in the exchanger's search, which asks for very many flashes (233,000 enthalpies of water in this case). Fewer flashes is a change in the exchanger, which pull request 374 is changing now.
