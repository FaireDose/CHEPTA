# 2026-12-31-04: Density and viscosity of salt solutions

Branch `claude/salt-solution-properties`. It builds on [salts in flashes](2026-12-30-05-electrolyte-flash.md), [strong feeds](2026-12-30-13-strong-acid-and-caustic-feeds.md) and [reactors with salts](2026-12-31-02-ion-reactions.md).

## In short

- **Every stream with salts, acids or caustic now has a density and a viscosity,** and a heat conductivity. They stand in the stream table, in the units, in Excel and in the assistants' answers.
- **50 % caustic was 27 % too light; now it is within 0.3 %.** Brine and the common salts are within 0.1 % on average.
- **A pipe takes salt solutions,** and so do the tubes of an exchanger, without values of your own. The pump counts the salt in its volume.
- **An estimate is always named.** Without measured numbers, or outside the measured strengths and temperatures, the result says so.
- **Results without salts are the same to the last digit.**

## How it is calculated

- **Density:** each kilogram of the solution takes the volume of its water plus that of each dissolved salt; the salt's volume is a curve of strength and temperature, fitted to measured tables.
- **Viscosity:** the same way, with the logarithm of (viscosity / water's).
- **Both rules are published and open** (Laliberté and Cooper 2004; Laliberté 2007; as written in the documentation of the free `thermo` library). Laliberté's own numbers are not used: his tables are not free. The curves are CHEPTA's own.
- **Heat conductivity:** water's, less what each salt takes off (International Critical Tables V, page 229). It was easy to add: 18 salts.
- **The ion volumes of 2026-12-31-02 are gone,** in one sentence: one curve per salt from pure water to the strongest solution is simpler, right for strong caustic, and has no step where a stream becomes "heat only".

**Data, all free and read in this work:** International Critical Tables III and V (1928, 1929), about 70 salts, read by eye from the pages; a thesis on NaOH and KOH (Erdahl 1972); NaOH to 50 % at 18 °C (Bousfield and Lowry 1905);
530 sets of 2003 to 2019 from the ThermoML Archive. 74 salts have a density curve, 68 a viscosity curve.

## How good it is

Against 4,479 densities and 1,495 viscosities that **no fit used.** Percent off:

| | Values | Average | 9 of 10 within |
|---|---|---|---|
| Density, one salt | 2,907 | 0.14 | 0.4 |
| Density, mixtures | 497 | 0.34 | 0.7 |
| Density, where the result carries a warning | 1,075 | 1.1 | 1.6 alone, 3.9 mixed |
| Viscosity, one salt | 935 | 2.1 | 5.1 |
| Viscosity, mixtures | 194 | 4.7 | 11 |
| Viscosity, where the result carries a warning | 366 | 10 | 14 alone, 27 mixed |

**The main solutions, before and after:**

| At 20 °C, % off | Before | Now, average and largest (not fitted) | Measured to |
|---|---|---|---|
| NaOH | 30 %: −5; 40 %: −13; 50 %: −27 | 0.07, 0.3 | 50 %, 0 to 100 °C |
| KOH | 50 %: −20 | 0.05, 0.25 | 52 %, 15 to 150 °C |
| H2SO4 | 70 %: +2.5 | 0.15, 2.4 (one article, at 75 %) | 100 %, 0 to 100 °C |
| HNO3 | 65 %: −3.5 | one value only: 0.2 | 100 %, 0 to 100 °C |
| HCl | 36 %: −0.1 | weak acid only: 0.01 | 40 %, 0 to 100 °C |
| NaCl | 0.2 | 0.09, 1.4 | 26 %, 0 to 130 °C |
| Sodium acetate | up to 3 | 0.09, 1.6 | 28 %, 10 to 70 °C |
| Na2SO4, Na2CO3, CaCl2 | 0.2 to 0.4 | 0.1, 0.24, 0.3; largest 2.5, 2.0, 3.7 | 33, 30, 40 % |

The strong solutions were fitted to the tables of 1928 themselves; for HCl and HNO3 no second free source of strong solutions was found, so the small errors there show the fit, not an independent check.

| Viscosity, % off | Average | Largest | Measured to |
|---|---|---|---|
| NaCl | 0.7 | 10 (26 % at 25 °C); with a warning 47 (one article, 26 % at 0 °C) | 27 %, 0 to 100 °C |
| H2SO4 | 1.4 | 4.9 | 98 %, 0 to 80 °C |
| NaOH | 5.9 | 25 (the values of 1905 at 14 to 25 % lie below the other two sources, which agree) | 36 % to 75 °C; **50 % at 18 °C only** |
| CaCl2 | 0.7 | 1.5 | 40 % |
| KNO3, LiCl, Na2SO4 | 3.5, 3.0, 2.6 | 16, 14, 12 | |

| Mixtures (not one was fitted) | Density: average, largest | Viscosity: average, largest |
|---|---|---|
| KCl + NaCl | 0.06, 0.2 | one value: −10 |
| NaOH + KOH, to 43 % | 0.14, 0.3 | 3.5, 11 |
| NaCl + CaCl2 | 0.11, 1.4 | 1.4, 5 |
| NaCl + MgCl2 | 0.2, 0.5 | 3, 8 |
| NaCl + Na2SO4 | 1.2, 5.5 | 16, 29 (few articles, and they do not agree with each other) |
| H2SO4 + K2SO4 | 0.7, 2.1 | 8, 24 |
| KCl + H3PO4, strong | 0.6, 1.2 | **51, 88** (with a warning) |
| NaCl + NaOH; Na2SO4 + H2SO4 | **no free data found** | **no free data found** |

All: `node validation/solution_properties_table.mjs`.

**Nothing unphysical in between:** 45,942 mixtures of two salts, 0 to 90 % and 0 to 200 °C: none below 700 or above 3,000 kg/m³, no jump, viscosity always positive.

**By hand, in Python** (`validation/python/reference_salt_flow.py`): 10 t/h through 100 m of 50 mm pipe, a pump over 400 kPa, and brine in tubes. CHEPTA agrees within 0.3 %.

| 25 °C | Density, kg/m³ | Viscosity, mPa s | Pressure drop, kPa | Pump, kW |
|---|---|---|---|---|
| 20 % NaCl | 1146 | 1.39 | 41.9 | 1.29 |
| 50 % NaOH | 1522 | 52 | 62.0 (laminar) | 0.97 |

## What is an estimate, and says so

| Case | What is done | How far off, tested by leaving measured salts out |
|---|---|---|
| Pair of ions without a table (LiOH, calcium lactate) | from three other salts by exchanging ions | density 0.2 % at 10 % salt, 0.5 % at 20 %, 1.8 % at 30 %; viscosity 2, 8, 20 % |
| Ion without any salt measured (levulinate, amine ions, second ions of organic acids) | the numbers of a similar ion | not testable; the ion is named |
| Organic molecule beside a salt | volume of its pure liquid; one viscosity number for all | the number ranges from 0.6 to 2.8, mean 2.2 |
| Stronger or hotter than measured | the curve goes on and fades out | a warning with the measured range |
| **50 % caustic warmer than about 33 °C** | the temperature change of 36 % caustic | viscosity only; a warning. Above 11 % KOH and 10 % HCl likewise, away from 25 °C |
| Heat conductivity of salts without a value (also NaOH, HNO3) | the mean of the others | 5 % for most; LiNO3 15 % |

## What changed in existing results

| Example | Before | Now |
|---|---|---|
| Salt crystallizer: recycle pump | 5.10 m³/h, 0.154 kW, with a warning | 5.82 m³/h, 0.175 kW |
| Salt crystallizer: temperature of the crystallizer's feed | 40.624 °C | 40.625 °C |
| Saponification: tank R1, conversion | 76.86 %, 1796 s, 998.1 kg/m³ | 76.88 %, 1797 s, 998.7 kg/m³ |
| Saponification: tube R2, conversion | 92.08 % | 92.10 % |
| Saponification: water with acid to pH 7 | 52.75 kg/h | 52.73 kg/h |
| Strong acid and caustic: acid pump | 0.5461 m³/h | 0.5462 m³/h |
| Other 16 examples | | the same to the last digit |

**Costs** (the price of machines; every example without salts is the same to the last digit):

| Example | Before | Now |
|---|---|---|
| Brine evaporator: drum | 2.09 m³, 19,318 | 1.90 m³, 18,533 |
| Neutralisation: tank | 1.80 m³, 48,949 | 1.60 m³, 46,766 |
| Hydrogen chloride from acid: two drums | no size, so no price | 0.094 and 0.025 m³ |
| Salt crystallizer: pump | no size, so no price | 5.8 m³/h, 7 m |

- A tank with strong caustic now comes out smaller by up to 27 %, because the liquid is heavier.
- Changed on purpose in the tests: the list of old errors for strong acid and caustic is now a limit of 0.3 %; the calculation of the reactors in Python uses the new densities; two texts.

## Decided while building

| Point | Choice | Why |
|---|---|---|
| Fit or test | tables of 1928 and 1929 are fitted, newer articles are tests; where an article reaches further, every second value is fitted | another laboratory is the harder test |
| Shape of a curve | terms with temperature bend with strength only where strong solutions were measured hot | otherwise hot 50 % KOH got heavier when heated |
| Left out | five properties in four articles, with the reason in `solution_properties_left_out.json` | 8 % off where four others agree, for example |
| NaHSO4 and KHSO4 | curves of their own | as sulfate plus acid the viscosity was up to 44 % off |
| Effect of pressure | none | water changes 0.05 % per 10 bar |

## For columns with ions

One call gives all three: `sys.solution(T, x)` → `{ rho, mu, k, notes }`, or null without a salt. Surface tension of salt solutions is not known here; columns need it for flooding by some rules.

## To check (for a person)

1. Ten densities of `solution_densities_ict.json` against the book (volume III, pages 54 to 90), above all NaOH, KOH and H2SO4; ten viscosities (volume V, pages 12 to 21).
2. The table of Bousfield and Lowry (page 292): the 50 % value decides the viscosity of strong caustic.
3. Erdahl's thesis was read as text with scanning errors, corrected by comparing two columns; compare three rows of its Tables 1 to 20 with the pages.
4. Your own plant's viscosity of 50 % caustic at 40 to 60 °C, if you have it: it would replace the weakest number here.

## Nothing to decide

Next, when wanted: a free table of hot 50 % caustic's viscosity; mixtures of NaCl with NaOH; surface tension.
