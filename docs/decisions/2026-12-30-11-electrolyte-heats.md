# 2026-12-30-11: The heats of salts, acids and caustic (proposal 0035, step E5)

Branch `claude/electrolyte-heats-e5`. It builds on [salts in flashes and flowsheets](2026-12-30-05-electrolyte-flash.md).

## In short

- **Diluting, neutralising and heating now give the right temperature and duty.** 1 mol/kg HCl with 1 mol/kg NaOH warms from 25.0 to 31.9 °C. Before, it stayed at 25 °C.
- **Heats of dilution at 25 °C** are on average within 0.05 kJ/mol for HCl, HNO3, NaOH, KOH, NaCl and KCl; 0.15 for H2SO4, 0.23 for CaCl2, 0.40 for Na2SO4.
- **Heat of neutralisation:** within 0.25 of 59 kJ/mol for 18 measured values, 15 to 32 °C.
- **Vapour pressures changed too,** mostly for the better: HCl over hot acid was up to 2.6 times too high, now 0.85 to 1.05 times the measured value above 3.8 mol/kg.
- **Commercial strengths stay refused:** 98 % sulfuric acid, 50 % caustic, 37 % HCl. See "To decide".

## Two examples

| | CHEPTA | Published |
|---|---|---|
| HCl and NaOH, 1.00 mol/L each, both at 22.0 °C, mixed in a cup | 29.1 °C | 28.9 °C ([OpenStax, Chemistry 2e](https://openstax.org/books/chemistry-2e/pages/5-2-calorimetry), example 5.5); a real cup takes a little of the heat |
| 1 t/h of 35 % sulfuric acid diluted to 15 % with water, all at 25 °C | 27.3 °C | 27.4 °C, by hand from [Craig and Vinal 1940](https://nvlpubs.nist.gov/nistpubs/jres/24/jresv24n4p475_A1b.pdf), tables 1 and 2 |
| then neutralised with 20 % caustic | 63.0 °C | 63.2 °C, by hand from the [NBS tables](https://srd.nist.gov/JPCRD/jpcrdS2Vol11.pdf) and measured heat capacities |
| cooler to 30 °C | 126 kW | – |

The last three rows are `examples/acid-dilution-neutralisation.chepta.json`.

**The brine evaporator of step E4** (10 to 25 % salt, 6,000 kg/h evaporated): 7,267 kg/h of steam before, 7,280 now. The cooled product leaves at 49.7 °C, before 47.2 °C, because brine holds less heat than the water in it.

## Measured against calculated

Heat of dilution to very much water, 25 °C, kJ per mol:

| Salt | To, mol/kg | Points | Largest heat | Average difference | Largest | Fitted? |
|---|---|---|---|---|---|---|
| NaCl | 6 | 8 | 2.0 | 0.04 | 0.05 | no |
| NaOH | 8 | 9 | 2.0 | 0.04 | 0.05 | yes |
| KOH | 8 | 9 | 4.4 | 0.05 | 0.10 | yes |
| HCl | 8 | 9 | 8.2 | 0.01 | 0.02 | yes |
| H2SO4 | 6.9 | 18 | 31.2 | 0.15 | 0.37 | yes |
| H2SO4, a second table (1940) | 6.9 | 10 | 12.0 | 0.30 | 0.61 | no |
| CaCl2 | 5.6 | 14 | 14.4 | 0.23 | 0.49 | yes |
| Na2SO4 | 2.8 | 13 | 7.1 | 0.40 | 0.83 | no |

**Held back:** each fit was repeated with every second value only. The values left out are met as well: HCl 0.01, NaOH 0.04, KOH 0.05, H2SO4 0.17, CaCl2 and Na2CO3 0.15 to 0.3 kJ/mol. Weak where few values exist: LiNO3 0.13, (NH4)2SO4 0.35, NH4NO3 0.14.

Heat capacity of the solution:

| Salt | °C | Points | Average difference | Largest | Used in a fit? |
|---|---|---|---|---|---|
| NaCl | 25 | 9 | 0.1 % | 0.7 % | no |
| HCl, NaOH | 15 to 30 | 24 each | 0.6, 0.5 % | 3.8, 3.1 % | only 25 °C |
| KOH | 25 to 188 | 88 | 1.1 % | 9.3 % at 188 °C | to 167 °C |
| H2SO4 | 20 | 8 | 1.9 % | 3.1 % | no |
| CaCl2 | 5 to 25 | 30 | 1.8 % | 5.4 % | yes |
| Na2SO4 | 5 to 177 | 80 | 0.3 % | 2.7 % | yes |
| K2CO3, KHCO3 | 5 to 120 | 336 | 0.3, 0.1 % | 1.7, 0.7 % | no |

**Heats of dilution at a higher temperature: no free measured values were found,** except through the heat capacities above (they are the change of the heat of dilution with temperature). Searched: ThermoML, OSTI, CORE, OpenAlex, eScholarship, NIST.

Heat of neutralisation, kJ/mol (Parker 1965, table XVII; six of 18 rows):

| | °C | Measured | Calculated |
|---|---|---|---|
| HCl + NaOH, 100 mol of water each | 15.7 | 59.05 | 59.10 |
| HCl + KOH, 100 each | 15.6 | 59.49 | 59.50 |
| HNO3 + NaOH, 100 each | 16.8 | 58.53 | 58.61 |
| HCl + NaOH, 550 each | 25.0 | 56.78 | 56.61 |
| HCl + NaOH, 17 each | 25.0 | 59.89 | 60.13 |
| HCl + NaOH, 260 each | 32.3 | 55.53 | 55.48 |

**A second program in Python,** which adds up the ions one by one: 11 mixtures, heats within 0.002 kJ, temperatures within 0.01 K.

## Vapour pressure and pH, before and after

The heats fix how the ion numbers change with temperature, so these moved. None of the pressures below was fitted, except HNO3.

| | Average difference before | Now |
|---|---|---|
| HCl, total pressure, 50 to 121 °C | 2.0 % | 0.9 % |
| HCl alone, at 107 °C and 5.3 mol/kg | 1.8 times too high | 0.92 of measured |
| the same at 6.5 mol/kg, 108 °C | 2.6 times too high | 1.05 |
| HCl alone, 1.3 and 2.2 mol/kg (very small) | about half of measured | the same |
| HNO3 alone, 107 °C (now fitted to these) | 1.06 and 1.48 | 0.97 and 1.04 |
| KOH, 0 to 40 °C | 1.7 % | 1.6 % |
| NaOH, 0 to 40 °C | 1.4 % | 1.2 % |
| NaOH, lowering of the pressure, 120 to 200 °C | 9.8 % | 7.7 % |
| **H2SO4, 25 to 100 °C** | 0.5 % | **0.7 %** |
| **CaCl2, 0 to 34 °C (values of 1918)** | 2.4 % | **2.7 %** |
| **NaNO3, 25 and 45 °C, osmotic coefficient** | 1.0 % | **1.9 %** (0.19 % in water activity) |
| NaCl, NaCl with Na2SO4, CO2 over brine, ammonia | | unchanged |
| pH of the certified buffers | | unchanged within 0.003; one with caustic at 20 °C 0.024 → 0.026 |

## Decided while building

| Point | Choice | Why |
|---|---|---|
| Model for the heat | none of its own: the slope with temperature of the Gibbs energy that gives pressure and pH | evaporation, dilution and neutralisation then fit together, and balances close by themselves |
| Zero of each salt | dry NaCl, KCl, CaCl2, MgCl2 and pure liquid H2SO4 at 25 °C; HCl and HNO3 as gases; the rest follows | one value per ion is needed so that one mixture has one temperature. The proposal's "every dry salt is zero" is impossible: NaOH + HCl gives NaCl + water |
| Values at 25 °C of the ion pairs | not touched | activities at 25 °C stay as reviewed |
| Dissociation of water | a new equation, fitted to the IAPWS standard, 0 to 200 °C, with the measured heat | the old one was up to 0.016 off in log K; now 0.007 |
| Gas constants of HCl and HNO3 | from the NBS tables and the measured heat capacity | HCl: within 8 % of the constant used before |
| Na2SO4 | not refitted | a correction halves the error of its heat but makes its measured activities at 50 to 100 °C worse |
| Organic acids | a dissolved molecule has the heat of its pure liquid | no measured heats of mixing; NRTL's own are not reliable (ethanol comes out with the wrong sign) |

## Every salt has an answer

| Answer | Which |
|---|---|
| Calculated and compared | the 12 salts, acids and bases, and 13 more: nitrates, bromides, acetates, NH4Cl, MgCl2, K2SO4, LiCl, LiOH ... |
| Calculated, not compared; the answer says "estimate" | NaHSO4 (half-neutralised sulfuric acid), formates, phosphates, salts of the other organic acids, bicarbonates of calcium and magnesium |
| Refused | too strong (H2SO4 above 47 %, NaOH 32 %, KOH 40 %, HCl 25 %, HNO3 43 %, NaCl 34 %, CaCl2 45 %), dry salt, MEA, DEA, MDEA with CO2 |

**Still weak:** ammonia is 10 % too low in pressure, as before. HCl's heat capacity below 20 °C is up to 4 % off. Phosphoric acid has no heat capacity (said in the answer).

## An error found and corrected

Strong solutions near dryness (7 mol/kg KOH at 91 °C and 0.4 bar) could land on a false answer, 25 mol/kg in place of 9.7: far above its data the ion model lets water's pressure rise again when water leaves.
Such liquids are now rejected. In a sweep of 2,344 flashes each state is found again from its enthalpy, vapour fraction and entropy; the same sweep with step E4 failed 15 times.

## Speed (one test machine)

| Flash | Before | Now |
|---|---|---|
| temperature and pressure given | 0.11 to 0.45 ms | 0.14 to 0.54 ms (between 0 and 20 % more, within the scatter of the timing for most) |
| enthalpy given, liquid | 0.39 to 0.55 ms | 0.28 to 0.48 ms |
| enthalpy given, two phases | 0.7 to 0.9 ms | 0.9 to 1.1 ms (1.2 to 1.35 times) |

## Checked

- Border to another method: enthalpy and flows are the same on both sides for acetic, formic, citric and succinic acid and CO2, there and back. The temperature moves by up to 0.7 K at 1 mol % (NRTL) because NRTL has a heat of mixing.
- A flowsheet with two feeds, heater, drum, splitter and recycle closes within 0.05 of 900 kW with three convergence methods.
- Flowsheets without salts: the seven cases of the replay give the same digits as before; the whole test suite passes.
- Project format: unchanged.

## For step E7

`validation/data/electrolytes/solids_nbs1982.json`: 23 dry salts and hydrates with formation enthalpies. Nothing uses them yet.

## To check against the source

| What | Values | Where |
|---|---|---|
| H2SO4 in water | in 5 H2O -871.477, in 10 -880.527, in 100 -887.636, dissolved -909.27 | [NBS tables](https://srd.nist.gov/JPCRD/jpcrdS2Vol11.pdf), PDF page 66 |
| CaCl2 in water | in 10 H2O -862.74, in 20 -870.06, dissolved -877.13 | the same, PDF page 275 |
| Na2SO4 in water | in 20 H2O -1396.619, in 50 -1393.222, dissolved -1389.51; with 10 H2O (solid) -4327.26 | the same, PDF page 315 |
| MgCl2 | dry -641.32; in 10 H2O -781.65; dissolved -801.15 | the same, PDF page 268 |
| NaOH, cal/mol | at 1, 3, 6, 10 mol/kg: 78, -22, 161, 903 | [Parker 1965](https://nvlpubs.nist.gov/nistpubs/Legacy/NSRDS/nbsnsrds2.pdf), PDF pages 63 and 64 |
| HCl, cal/mol | at 1, 3, 6 mol/kg: 405, 838, 1498 | the same, PDF pages 58 and 59 |
| KNO3 (hard to read as text) | at 0.5, 1, 3 mol/kg: -376, -715, -1586 | the same, PDF page 68 |
| Sulfuric acid, partial heat capacities | 20 %: 17.775 and 25.650; 40 %: 18.662 and 14.900 | [UCRL-10886](https://www.osti.gov/servlets/purl/876220), table IV, PDF page 33 |
| Na2SO4, heat capacities | 76 °C, 1.0089 mol/kg: 3.7280 J/(g K), 68.4 J/(mol K) | [Rogers and Pitzer 1981](https://escholarship.org/uc/item/0h16k3xc), table I, page 7. eScholarship refuses programs: read in the text that CORE holds, so please look at the PDF |

All values: `validation/data/electrolytes/heats_measured.json`. Test: `test/electrolyte-heats.test.js`. All tables: `node validation/ion_heats_table.mjs`.

## To decide

**May strong acid and caustic (98 % H2SO4, 50 % NaOH, 37 % HCl) be a feed?** The heats of H2SO4 to 100 % and of NaOH to 47 % are in the same free NBS tables, so a feed could carry its heat into a mixer, without a vapour pressure of its own.
Recommended: yes, as a small step of its own, because this is how acid and caustic are bought.
