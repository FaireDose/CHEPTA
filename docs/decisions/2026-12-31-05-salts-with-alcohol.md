# 2026-12-31-05: Salts in water with methanol and ethanol

Branch `claude/salts-with-alcohol`. The second part of step E11 of [proposal 0035](../../proposals/0035-electrolytes-and-ionic-reactions.md); it builds on [electrolyte NRTL](2026-12-31-01-electrolyte-nrtl.md), [crystals](2026-12-30-12-salt-crystals.md) and [columns with ions](2026-12-31-03-ion-columns.md).

## In short

- **Electrolyte NRTL now takes methanol and ethanol as solvents beside water,** from pure water to 95 mol % ethanol and more, as far as free measured data go.
- **Salt in the reflux breaks the azeotrope of ethanol and water, as measured.** The new example column gives 97.6 mol % ethanol with CaCl2 and 83.5 without it.
- **NaCl and KCl fall out when alcohol is added,** within 1 to 7 % of most measured solubilities; from 35 to 80 mol % ethanol up to three times too much NaCl stays dissolved, and the result says so.
- **Without alcohol nothing changed:** 1,560 random flashes and 22 example plants are the same to the last digit. Without salt it is CHEPTA's NRTL pair.
- **What is not known is refused, with what to do:** other salts above 5 mol % alcohol, two liquids, other solvents.

## Which salts, how far

One place holds these limits: `src/data/enrtl-alcohol.json`.

| Salt | Alcohol | Up to mol % alcohol | Up to mol salt per kg of solvent | Measured at, °C | Kind |
|---|---|---|---|---|---|
| NaCl | methanol | 100 | 5.4 | 25 to 124 | fitted |
| NaCl | ethanol | 100 | 5.7 | 15 to 50 | fitted |
| KCl | ethanol | 100 | 5.3 | 25 to 80 | fitted |
| CaCl2 | ethanol | 100 | 6.6 | 25 to 92 | fitted |
| CaCl2 | methanol (also with ethanol) | 100 | 2.6 | 25 to 85 | fitted |
| Potassium acetate | ethanol | 100 | 1.8 in mixtures, 7 in water or ethanol alone | 25 | fitted |
| Na2SO4 | ethanol | 28 | 2.6 | 5 to 35 | fitted |
| K2SO4 | ethanol | 11 | 0.7 | 5 to 45 | fitted |
| (NH4)2SO4 | ethanol | 30 | 5 | 25 | fitted to 7 pairs of liquids |
| Na2CO3 | ethanol | 26 | 3.8 | 25 | fitted to 3 pairs of liquids |
| NaOH | ethanol | 44 | 11 | 25 | fitted to 3 pairs of liquids |
| Sodium acetate | ethanol | 95 | 3 | 81 | estimate from potassium acetate |
| KCl | methanol | 100 | 4.8 | 25 to 60, without water only | estimate |
| Any other salt, acid or base | both | 5 | 4 (ionic strength) | — | estimate from KCl or NaCl, with a warning |

- **Weak acids and bases, CO2, SO2, ammonia:** as in water up to 10 mol % alcohol, named as an estimate; refused above.
- **pH:** not given above 1 mol % alcohol, because its scale is that of water. No open data for another scale were looked for.
- **Always refused:** a second liquid beside salts; acetone, glycols, other alcohols above 1 mol %; crystals of a salt beside more alcohol than was measured.
- **Pitzer keeps its limit of 1 mol %;** its message names electrolyte NRTL where that calculates the case.

## How good it is

"Held back": rows that no fit used (every second row of a set, or a whole set). Average / largest.

| What | System | Rows held back | Error | Source |
|---|---|---|---|---|
| Vapour pressure, % | NaCl, methanol, water, 40 to 124 °C | 30 | 3.9 / 9 | doi 10.1021/je049783k |
| | CaCl2, ethanol, water, 25 °C | 16 | 2.5 / 6 | Mishima 1987 |
| | CaCl2, ethanol, water, boiling at 1 atm, 20 to 42 % CaCl2 | 6 | **14 / 20** (4 to 6 °C) | Hashitani 1968 |
| | CaCl2, both alcohols, water, 1 atm, 16.7 % CaCl2 | 19 | 4.3 / 16 | Ohe 1971 |
| | Potassium acetate, ethanol, water, 25 °C | 13 | 5 / 14 (the salt alone 2.5 / 7) | Matsuyama 1995 |
| Alcohol in the vapour, mol % | the same five, in this order | | 2.4 / 6; 2.6 / 5; 1.8 / 4; 2.2 / 6; 2.2 / 4 | |
| Dissolved salt, % | NaCl, ethanol to 9 mol %, 25 to 50 °C (all 47 rows) | 23 of 47 | 1.4 / 3 | doi 10.1021/je049782s |
| | NaCl, ethanol above 92 mol %, 50 °C (all rows) | 3 of 5 | 9 / 16 | doi 10.1016/j.fluid.2004.07.017 |
| | **NaCl, ethanol 5 to 78 mol %** | 5 | 9 / 46 below 35 mol %; **above, 1.6 to 3.5 times too much** | doi 10.1021/je020173z |
| | KCl, ethanol, a set that no fit used | 3 | 3 / 5 | doi 10.1021/acs.jced.8b00081 |
| | KCl, ethanol above 78 mol % (all rows) | 13 of 27 | 7 / 21 | doi 10.1021/je049922y |
| | K2SO4, ethanol to 11 mol % (all rows) | 25 of 56 | 3 / 14 | doi 10.1021/je100979d |
| | Na2SO4, ethanol, two sets (all rows) | 23 of 50 | 6 / 21 and 8 to 21 / 34 | je100979d; doi 10.1016/j.fluid.2014.10.025 |
| Activity of NaCl, % | ethanol, 15 to 45 °C | 58 | 6 / 23 | doi 10.1016/j.fluid.2015.12.012 |
| Heat of mixing with salt and alcohol | | | **no open data** | |

- **Compared with a second calculation in Python** (own code, other method for the slopes): the same to 0.01 %, boiling points within 0.01 °C.
- **Consistent:** Gibbs-Duhem to 1e-9; heat is the exact temperature slope of the activities; every flash is found again from its own enthalpy.
- **500 random mixtures** (15 salts, methanol or ethanol, 0 to 95 mol %, 5 to 95 °C): 262 calculate; of 1,500, 796. None wrong: each is found again from its enthalpy and its vapour fraction; heat capacities 1.8 to 4.2 kJ/(kg K). Every flash and every refusal takes less than a second.

| Why the other 238 do not | |
|---|---|
| No measured values of the salt with this alcohol, above 5 mol % | 140 |
| Too concentrated | about 25 |
| Crystals or more alcohol than was measured | about 55 |
| Would split into two liquids | 8 |
| Two ions without numbers even in water | about 10 |

- **No jump at 1 mol %:** boiling point and vapour run on smoothly.

## Known tests

| Test | Calculated | Measured |
|---|---|---|
| Azeotrope of ethanol and water without salt, 1 atm | 88.1 mol % | CHEPTA's pair, unchanged |
| Vapour over 90 mol % ethanol with 5, 10, 15 % potassium acetate, 25 °C | 92.2, 93.2, 93.5 % | 92.2, 93.3, 94.7 % (Matsuyama 1995): no azeotrope any more |
| Column with 20 to 25 % CaCl2 in the reflux | 97.6 mol % (example, 8 % CaCl2) | 96.5 to 97.2 mol % at total reflux (Hashitani 1968, Table 4) |
| Azeotrope with NaCl, 1 atm | 89.8 mol %, when saturated (0.2 % NaCl): so little dissolves there | no open data found (ThermoML, J-STAGE, OpenAlex and CORE searched) |

## The example

`examples/ethanol-calcium-chloride.chepta.json`: 100 kmol/h with 30 mol % ethanol, 16 stages, reflux ratio 1. 3 kmol/h CaCl2 go in dissolved in 24 ethanol and 3 water.

| | With CaCl2 | Without |
|---|---|---|
| Top product | 97.6 mol % ethanol | 83.5 mol % |
| Ethanol lost with the water, kmol/h | 2.3 | 9.7 |
| Salt | all in the bottoms; an evaporator at 123 °C makes 44 % brine of it | — |

## How it is calculated

- **The equations are published and open:** electrolyte NRTL for several solvents (Song and Chen 2009, as written in the free IDAES package), the electrical terms with the permittivity and the volume of the mixture, Born's energy of moving an ion, bound water as before; the alcohol competes for the water's places.
- **One addition is CHEPTA's own:** a fitted term for what Born's equation leaves of the energy of moving a salt into alcohol. The published form alone did not fit.
- **A condition in the fit:** the numbers may not split a solution that was measured as one liquid (NaCl, KCl, CaCl2, potassium acetate with ethanol). Without it the best fit gave a false second liquid in warm saturated brine. For CaCl2 it made the vapour better and the pressure worse.
- **Density:** volumes added, named as an estimate: six measured solutions are 1 to 3 % denser. Viscosity: the mixture's times the salt's effect in water, an estimate.
- **Columns with alcohol** get a better first profile (constant molar flows); strong-salt columns that stopped before now converge.

Details: [docs/models/electrolytes.md](../models/electrolytes.md#alcohols).

## What to know

- **Cold mixing of water with ethanol comes out too cold,** by up to 15 °C. This is CHEPTA's own NRTL pair, fitted to boiling points: its heat of mixing is 0.7 kJ/mol too high at 25 to 50 °C (compared with Nagamachi 2006). It was so before; the result now warns below 60 °C.
- **Strong caustic with ethanol** is refused as two liquids too early: at 11 mol % ethanol one liquid was measured to 7 mol/kg.
- **CaCl2 crystals beside more than 10 mol % alcohol** are not known (CaCl2·6H2O would fall out where the solution was measured clear): the salt stays dissolved, with a warning.
- **Strong CaCl2 had a false second answer:** at a given temperature a flash could jump to a brine without any ethanol (360 to 368 K in one case). Found by asking for the same state by temperature, enthalpy and vapour fraction; now the answer with ethanol is taken, or the mixture refused.
- **Refusals once took up to 90 s:** searches that came no closer went on, and were started again from every side. They stop now, and below the boiling point no vapour is looked for.

## Data left out, and why

- NaI, KBr, KI in methanol (doi 10.3389/fchem.2020.00192): three tables nearly the same, strengths above the solubility.
- NaBr, NaNO3, NH4Cl with alcohol: only near dry alcohol, or no crystal in CHEPTA to compare with.
- NaCH3COO at 10 to 20 %: the authors call these solutions supersaturated.
- One of two contradicting rows of Ohe 1971; the correction of 1969 to Hashitani 1968 is applied; NaCl solubilities below 1 mol/kg of je020173z (its own uncertainty is as large).
- Other salts with ethanol and water in J-STAGE articles of 1952 and 1964: only as graphs.
- **Not obtained:** articles of J-STAGE of 1975, 1983 and 1990 (the site did not give them), the heats of NaCl solutions in ethanol and water, salts in Vercher's articles (paywalled).

## Tests changed

Ethanol formed by a reaction is now a solvent, not an ideal trace. Three tolerances in `test/ion-reactions.test.js` between the two ion methods became wider: temperature 0.25 → 0.35 K, density 0.3 → 0.5 kg/m³, conversion 0.002 → 0.005. The refusal test in `test/enrtl.test.js` uses acetone, because ethanol is no longer refused. No measured value was changed.

## To check

1. The hand-typed tables: Mishima 1987 (p. 851), Matsuyama 1995 (p. 231), Hashitani 1968 (pp. 184, 185), Ohe 1971 (p. 106), Magalhães 2014 (Table 1), in `validation/python/salts_with_alcohol_data.py`.
2. The example column, as an engineer: is 97.6 mol % believable?

## To decide

- **Refit CHEPTA's NRTL pair of ethanol and water with the measured heats of mixing too, as its own step?** Recommended: yes; it touches every calculation with this pair, so not here.

## Look at it again

`node validation/salts_with_alcohol_table.mjs` (every measured row), `node validation/salts_with_alcohol_random.mjs 500 1/4` (to `4/4`), `python validation/python/enrtl_alcohol_fit.py` (the fit and its report).
