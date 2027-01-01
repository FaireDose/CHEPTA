# 2027-01-01-01: Water and ethanol: boiling and the heat of mixing from one set

Branch `claude/ethanol-water-heat`. The maintainer, 2027-01-01: "Yes refit to fix the temperature". It answers the question of [2026-12-31-05](2026-12-31-05-salts-with-alcohol.md).

## In short

- **Mixing cold water with cold ethanol now warms it, as in reality:** 50/50 by weight at 25 °C gives +6.7 K (measured heats: +6.7). It was -6.2 K.
- **The boiling data at 1 atm are followed a little better than before,** with all three models.
- **One new default set per model,** `fitted-vle-heat`, for NRTL, UNIQUAC and Wilson. It has one more number per direction, c, in the term c ln T.
- **The old sets keep their names and numbers:** a project that names `fitted-kamihama2012` calculates as before. A project that names no set gets the new one.
- **Nothing without water and ethanol together changed.** Salts with ethanol were fitted again on the new pair.

## Before and after

Mean / largest deviation. "Held back": no fit saw these data.

| | NRTL before | NRTL now | UNIQUAC before | UNIQUAC now | Wilson before | Wilson now |
|---|---|---|---|---|---|---|
| 50/50 by weight at 25 °C, K (measured +6.7) | -6.2 | **+6.7** | -4.4 | **+5.9** | -8.1 | **+6.7** |
| Boiling point at 1 atm, K | 0.12 / 0.32 | 0.09 / 0.23 | 0.09 / 0.26 | 0.08 / 0.26 | 0.11 / 0.21 | 0.07 / 0.42 |
| Ethanol in the vapour, mol % | 0.37 / 1.0 | 0.28 / 0.8 | 0.33 / 0.8 | 0.29 / 0.7 | 0.44 / 1.4 | 0.45 / 1.5 |
| Azeotrope at 1 atm, mol % (measured 89.1, 89.5) | 88.0 | 88.3 | 87.8 | 87.4 | 86.0 | 87.0 |
| Its temperature, °C (measured 78.15, 78.17) | 78.22 | 78.22 | 78.19 | 78.17 | 78.04 | 78.10 |
| Heat at 25 °C, J/mol (data to -770) | 856 | 118 | 785 | 180 | 1120 | 100 |
| Heat at 50 °C (data to -414) | 537 | 68 | 455 | 92 | 805 | 61 |
| Heat at 150 °C (data to +910) | 130 | 29 | 273 | 18 | 182 | 84 |
| **Held back:** heat at 60 °C, another laboratory | 489 | **56** | 379 | **81** | 687 | **46** |
| the same at 90 °C | 276 | **43** | 136 | **50** | 490 | **63** |
| the same at 110 °C | 164 | **42** | 101 | **48** | 371 | **82** |
| **Held back:** boiling point at 13 to 33 kPa, K | 0.44 / 2.1 | **0.20** / 0.5 | 0.39 / 1.6 | **0.19** / 0.5 | 0.80 / 2.2 | **0.25** / 0.4 |
| **Held back:** pressure at 40 °C, % | 4.1 / 11 | **0.8** / 2.0 | 2.6 / 7.3 | **0.8** / 2.0 | 5.9 / 12 | **1.1** / 2.9 |
| **Held back:** pressure at 120 °C, % | 0.9 / 2.7 | 1.2 / 2.7 | 0.9 / 1.9 | 1.1 / 2.3 | 1.0 / 1.9 | 1.4 / 3.8 |
| Activity coefficient of a little ethanol in water, 0 to 99 °C, % | 71 / 302 | 10 / 41 | 49 / 206 | 18 / 68 | 87 / 329 | 16 / 36 |

- **One liquid everywhere** from -20 to 200 °C. The heat capacity of mixing stays between 0 and 38 J/(mol K).
- **The older set with heats** (`-etal`) missed the boiling data by 0.94 K.

## Data

| Used for | Set | Source |
|---|---|---|
| Fit | T-x-y at 101.3 kPa, 21 points | Kamihama 2012 |
| Fit | heats at 25 and 50 °C; at 150 °C | Nagamachi 2006; Fang 2014 |
| Fit, a third of the weight | heats at 0 °C, 19 points | **Bose 1907, in the International Critical Tables V (1929), p. 159:** free, public domain in the USA |
| Fit | a little ethanol in water, 0 to 99 °C, 13 points | Vrbka 2005, doi 10.1016/j.fluid.2005.08.018 |
| Held back | heats at 60, 90, 110 °C, 56 points | Brandt 2014, doi 10.1016/j.fluid.2014.05.031 |
| Held back | heats at 17 and 42 °C, 38 points | Bose 1907, pp. 159 and 160 |
| Held back | T-x-y at 13, 20 and 33 kPa, 45 points | Voutsas 2011, doi 10.1016/j.fluid.2011.06.009 |
| Held back | P-x-y at 40 and 120 °C | Vu 2006, doi 10.1021/je050537y; Matsuda 2019, doi 10.1016/j.fluid.2019.03.019 |

All others are free in the NIST ThermoML Archive.

## Why c ln T

- With a + b/T the heat hardly changes with the temperature. The measured one goes from -1100 J/mol at 0 °C to +900 at 150 °C.
- c ln T lets it run nearly straight in the temperature, and it does not run away outside the data. The open thermo library has the same term in its NRTL, UNIQUAC and Wilson.
- A further term d T was tried. The cold heats came no closer, those at 90 to 110 °C got much worse.
- **Weights:** 0.05 K, 0.00125 in y, 20 J/mol. With the usual 0.5 K and 0.01 the azeotrope disappears.
- The term is optional in the library, in My data and on the Pairs screen. Without it every result is the same to the last digit.

## Salts with ethanol

All salts with ethanol, and CaCl2 with methanol, were fitted again (`src/data/enrtl-alcohol.json`). Held-back rows, mean / largest, %:

| | Before | Now |
|---|---|---|
| Pressure, CaCl2, 25 °C (Mishima) | 2.5 / 6 | **3.4 / 12** (all 33 rows: 3.3 / 15 before, 3.3 / 12 now) |
| Pressure, CaCl2, boiling at 1 atm | 14 / 20 | 14 / 19 |
| Pressure, CaCl2 with both alcohols | 4.3 / 16 | 4.4 / 17 |
| Pressure, potassium acetate, 25 °C | 5 / 14 | 2.5 / 7 |
| Dissolved Na2SO4, three sets (average) | 7, 6 and 2 | 4, 2 and 2 |
| Dissolved K2SO4 | 2.1 / 9 | 2.1 / 8 |
| Dissolved NaCl, to 9 mol % ethanol | 1.9 / 4 | 1.9 / 3 |
| Dissolved NaCl, 5 to 78 mol % | 6 / 23 | 7 / 24 |
| Dissolved KCl, above 78 mol % | 5 / 13 | 5 / 16 |
| Activity of NaCl | 6.2 / 21 | 6.6 / 23 |

- **A correction is gone.** The old fit took 0.24 off one article's activities and blamed the pair. With the new pair the same article is 0.03 off.
- **The warning about cold mixing** now comes for methanol only, where it is still true.
- **500 random mixtures with salts:** 262 calculate, as before, none wrong.
- **Strong caustic with a trace of ethanol** needed one more starting point in the flash.

## What else changed

| Calculation | Before | Now |
|---|---|---|
| Example with CaCl2: top product, mol % ethanol | 97.6 (83.5 without salt) | 97.5 (83.7) |
| its condenser, kW | 217 | 175 (the feed at 340 K brings less heat) |
| Example `heater-flash`: heat to 355 K, kW | 678 | 682 |
| Example `flowsheet-recycle`: heat of the drum, kW | 850 | 880 |
| Example `exchanger-tubes-ethanol`: area, m²; heater, kW | 67.9; 973 | 68.2; 1020 |
| Example `design-spec-ethyl-acetate` | | the same within 0.02 K |
| The other 17 example plants | | the same to the last digit |
| Mixer, 60 water + 20 ethanol at 25 °C | 18.8 °C | 31.8 °C |
| and then heated to 80 °C, kW | 121 | 107 |
| Ethanol column B1: top, mol % ethanol; reboiler, kW | 80.1; 3020 | 80.5; 3016 |
| Column with cyclohexane F6: reflux; water in the bottoms, % | 1.392; 3.12 | 1.403; 3.13 |
| The release replay, 7 cases (none holds this pair) | pass | pass |

- **Worse: water + ethanol + cyclohexane.** The boiling points of Gomis 2005 are up to 0.80 K off (0.51 before), the vapour up to 2.7 mol % (2.4). The azeotrope of the three is at 62.3 °C (62.3 before; measured 62.45).
  With Peng-Robinson + MHV1: 1.7 to 4.5 K too high (1.5 to 4.3).
- **Checks:** every reference with this pair was calculated again in Python, with the thermo library's own c ln T term where it is used. Of all fixtures only cases with water and ethanol changed.
- **300 random mixtures,** a third alone, a third with another liquid, a third with a salt: 284 calculate and are found again from their enthalpy; 16 with salt are refused as too concentrated (`node validation/ethanol_water_random.mjs`).

## Tests changed

- **New numbers** where a test states what this pair gives: F6, F7, F9 to F12, the cyclohexane azeotrope and tie lines (wider, see above), the exchanger areas, the two messages on ethyl acetate + ethanol + water.
- **Wider tolerances, each down to what the search itself promises:** heat of a valve 1e-6 → 1e-5 J/mol and heat between two blocks 1e-9 → 1e-7 kW (the flash stops within 1e-9 K); the material balance of column B1
  1e-9 → 3.6e-8 kmol/h (the column's own tolerance); two searches of one exchanger compared to 1e-4, as elsewhere in that file.
- **Salt falling out of a mixer:** at least 25 % instead of 30 %, because the mixer is warmer.
- **Another case for the same check:** an exchanger designed back from its rating at 10 m² instead of 15 (beside the step where the cold side starts to boil); a stream that boils in one method only, with the two methods exchanged.
- **The old set by name** in the test of a flash that failed at three exact temperatures (the new set is tested beside it), and in the test of the iteration limit (E4): with the new set that column needs only one iteration.
- New: `test/ethanol-water-heat.test.js`.

## Found on the way

- `reference_flash.py`, the independent flash of ordinary mixtures, had been overwritten by the one for salts on 2026-12-30. It is back as `reference_flash_molecules.py`.
- `reference_eos_three_phase.py` could jump to a wrong answer (9 K off on one line, the engine was right). It now goes up one kelvin at a time.
- `reference_mesh_vll.py` without an option (the butanol columns) stops with an error. It does not touch this pair and was left as it is.

## The same test for the other water pairs (nothing refitted)

50/50 by weight at 25 °C, K. "Measured": from the measured heats, with CHEPTA's heat capacities.

| Water with | Measured | NRTL | UNIQUAC | Wilson | Measured heats |
|---|---|---|---|---|---|
| **Methanol** | **+10 to +11** | **-4.6** | +6.4 | **-1.1** | ThermoML (Behbehani 2006), 25 °C; Bose 1907, 0 to 42 °C |
| **2-Propanol** | **about +4** | **-6.1** | **-5.1** | **-6.7** | ThermoML (Grigiante 2008), 40 to 80 °C, carried down to 25 °C |
| **1-Propanol** | **about +2** | **-3.5** | **-6.6** | **-6.4** | Bose 1907, 0 to 43 °C |
| Glycerol | +4.9 | **+11.3** | +5.9 | +2.2 | ThermoML (Zehioua 2009), 25 °C |
| Ethylene glycol | +7.4 | +4.6 | +5.9 | +6.0 | the same |
| Acetic acid | about -1 | -2.5 | **+5.2** | -5.6 | International Critical Tables V, p. 159; no temperature printed |
| Acetone | none found at this strength | -3.4 | -2.8 | -6.5 | a trace of water in it, 25 °C: measured +4.3 kJ/mol; 3.0, 3.3, 6.1 |
| THF | none found at this strength | -4.5 | -4.4 | -4.6 | the same: +4.3 kJ/mol; 3.2, 5.0, 7.8 |

- Searched: the ThermoML Archive to 2020 (the whole file) and the International Critical Tables V.
- Some of these numbers differ by up to 1.3 K from those in the task (2-propanol -5.2, 1-propanol -2.7, THF -3.2), which were calculated in another way.
- **No warning was added:** it would come in every cold mixer with these liquids.

## What is weak

- **The shape over the composition.** At 25 °C the largest heat is measured at 15 mol % ethanol; NRTL puts it at 29, UNIQUAC at 38, Wilson at 26. At 15 mol % the heat is too small by 28, 45 and 22 %,
  at 50 mol % too large by 35, 46 and 25 %. The mixture 50/50 by weight (28 mol %) lies where the curves cross.
- **At 0 °C** the heat is 250 J/mol off on average, of -1100.
- **The azeotrope at low pressure** moves the right way but not far enough: 91.8 mol % at 13 kPa, where the measured boiling points are lowest near 95 to 97.
- **Above 150 °C and below 0 °C** there are no data; the result says so.
- **UNIQUAC** has the largest error in the heat at 25 °C of the three.

## To check

1. Bose's tables, pages 159 and 160 of the scan (https://archive.org/details/international-critical-tables_1929_5), against `validation/data/ethanol_water_HE_bose1907.json` (57 rows). The methanol and 1-propanol files are used for the table only.
2. A few rows of the new ThermoML files against the archive.

## To decide

1. **Refit more water pairs in the same way?** Recommended: methanol first (wrong sign, good data, and it also mends the salts with methanol), then 2-propanol and 1-propanol. Glycerol and ethylene glycol later.
2. **Water + ethanol + cyclohexane is up to 0.3 K worse.** Accept it? Recommended: yes; the two cyclohexane pairs were fitted without this mixture, and the heats matter more often.

## Look at it again

`python validation/python/ethanol_water_heat.py --stored` (the table of errors, a second), without `--stored` the fit (5 seconds).
