# 2026-12-30-13: Strong acid and caustic as feeds, with their heat only

Branch `claude/strong-acid-caustic-feeds`. It builds on [the heats of salts, acids and caustic](2026-12-30-11-electrolyte-heats.md), whose question it answers.
**Decided by the maintainer, 2026-12-30:** strong acid and caustic may be a feed, with their heat only; they can be diluted or neutralised, and cannot be boiled or flashed at that strength.

## In short

- **98 % sulfuric acid, 50 % caustic, 37 % HCl, 65 % nitric acid and 45 % KOH can be typed as a feed.** A mixer gives the temperature after dilution or neutralisation.
- **It agrees with published values** within 1 to 2 K for sulfuric acid and caustic, and within 1.3 K for HCl and nitric acid.
- **No boiling point, pH or fumes** for such a stream; the screen says so. A drum or an evaporator refuses it and says "dilute it in a mixer first".
- **A warning when dilution comes near boiling.** 98 % acid diluted to 45 % with water at 25 °C would boil: refused, with what to do.
- **All results from before stay the same,** to the last digit.

## Final temperatures

Feeds at 25 °C and 1 atm if nothing else is said.

| | CHEPTA | Second program (Python) | Published, not used in the tables |
|---|---|---|---|
| 98 % H2SO4 to 10 % | 43.2 °C | 43.2 | 43.3 (NBS tables 1982); 42.5 (Thomsen 1908) |
| 98 % H2SO4 to 30 % | 87.1 °C | 87.1 | 86.0 (NBS); 83.1 (Thomsen) |
| 98 % H2SO4 to 45 %, water at 5 °C | 106.4 °C | 105.2 | 106.7 (NBS, heat capacity of 1929) |
| 50 % NaOH at 48.9 °C to 20 %, water at 26.7 °C | 60.2 °C | 60.2 | 61.1 ("about 142 °F", [Hanford report 2007](https://www.osti.gov/servlets/purl/899902)) |
| 50 % NaOH to 20 % | 51.1 °C | 51.2 | – |
| 37 % HCl to 10 % | 35.0 °C | 35.0 | 34.2 (Thomsen) |
| 65 % HNO3 to 20 % | 36.9 °C | 36.9 | 35.6 (Thomsen) |
| 100 kg of 98 % H2SO4 and 160 kg of 50 % NaOH in 1,500 kg of water | 61.1 °C | 61.1 | – |

- The last row is the same in every order of mixing.
- The published temperatures are calculated by hand from the published heats: `validation/python/reference_strong_feeds.py`.
- **Thomsen's heats of the acids are 4 to 6 % below today's** (measured before 1886, at 18 °C). They are fully independent. The NBS heats of H2SO4 go back to the same measurements of 1960 as our table; they agree within 0.02 kJ/mol.

## The range of each acid and base

| | H2SO4 | HCl | HNO3 | NaOH | KOH |
|---|---|---|---|---|---|
| Full calculation up to (as before), % by mass, 25 °C | 47 | 25 | 43 | 32 | 40 |
| Heat only up to | 100 | 38 | 77.8 | 52.6 | 50.9 |
| Ends there because | pure acid; oleum stays out | heat capacity known to 36.6 % | last measured value used | last measured value | last measured value |

**Temperature:** 0 to 120 °C, and below the boiling point.

| | Heat capacity | Likely error of it when hot |
|---|---|---|
| H2SO4 | measured from -20 to 25 °C, for a few strengths to 80 °C | 5 % |
| HCl, NaOH | measured from 15 to 30 °C; the change with temperature is small and left out | 3 % |
| HNO3 | measured at 25 °C | 3 % |
| **KOH** | **no free measured value above 25 %: that of NaOH, less 50 J/(mol K), the difference at 24 %** | 6 % |

The 3 % is a judgement from 25 % KOH, where the same assumption is 2 to 3 % off at 100 °C.

## Where the table hands over to the ion model

- **Largest step in the heat: below 0.1 J/g, about 0.03 K.**
- Without smoothing it would be 4 J/g for H2SO4, 9 for NaOH and 12 for KOH at 25 °C (up to 4 K), because the ion model is used beyond its own data there. Its value is kept at the handover, and the difference fades out over the next 5 % by mass.
- So between 40 and 45 % KOH, for example, a part of that error remains.

**Found, not changed: nitric acid of 36 to 48 % above 60 °C.** The ion model's heat is up to 25 J/g off at 75 °C (about 9 K), because only heats at 25 °C were fitted. It was like this before; the answer says "extrapolation". To be repaired with E11.

## What works and what is refused

| Works | Refused | What to do instead |
|---|---|---|
| feed, mixer, splitter, product | drum, evaporator, component separator, compressor | dilute it in a mixer first |
| pump, with a measured density | a vapour fraction or a boiling point | give a temperature and a pressure |
| valve, heater, cooler, heat exchanger | a second salt or acid at that strength; two strong feeds without enough water | add water, or mix them one after the other into the water |
| | above the boiling point, or above 120 °C | colder feeds, more water, a cooler between two mixers |
| | pH and ions | dilute it first |

## Decided while building

| Point | Choice | Why |
|---|---|---|
| Zero of the heat | that of the ion model | balances close, also with a recycle |
| Order | the ion model answers first; the table only where it refuses | nothing from before changes |
| Hot and rather strong (H2SO4 41 to 49 %, HCl 19 to 25 %, HNO3 36 to 43 %, above 75 °C) | heat only too | 98 % acid diluted to 45 % lands there |
| Boiling | measured vapour pressures of 1928 decide when to refuse and to warn (within 10 K); they are not shown as a result | as decided: no vapour pressure is claimed |
| Sulfuric acid, two tables in one report | table III | in table IV the change of the heat capacity had been adjusted to fit vapour pressures |
| Density | measured, International Critical Tables 1928 | 98 % acid: 1,831 kg/m³ at 25 °C. KOH was measured at 15 °C only: the change with temperature of NaOH is used |
| Freezing | not looked for; the answer says so | 50 % caustic freezes near 12 °C |

## Example

`examples/strong-acid-caustic-neutralisation.chepta.json`: 10 t/h of waste water with 1 t/h of 98 % acid and 1.6 t/h of 50 % caustic; a cooler brings it to 35 °C.

## Checked

- A plant with a recycle closes: three convergence methods agree.
- States are found again from their enthalpy.
- 4,000 random mixtures, before and after: the 3,188 that gave an answer give the same answer to the last digit. 100 that were refused now give their heat.
- The screen: `docs/ui-review/2026-12-30-strong-feeds/`.
- Test: `test/strong-feeds.test.js`. Independent calculation: `validation/python/reference_strong_feeds.py`.

## For step E11

A quick fit by the coordinator, 2026-12-30, of electrolyte NRTL to measured osmotic coefficients at 25 °C (Hamer and Wu 1972; Staples 1981). Largest error in the vapour pressure of water:

| | Two numbers | With bound water as a third number |
|---|---|---|
| HCl to 37 % | 38 % | 2 % |
| NaOH to 54 % | 80 % | 24 % |
| H2SO4 to 73 %, with HSO4- | 63 % | – |

So E11 needs bound water, and strong caustic and sulfuric acid may need tables of measured vapour pressure (they are in the International Critical Tables, volume III, pages 303 and 370). To be repeated there.

## To check against the source

| What | Values | Where |
|---|---|---|
| H2SO4, 98 % | -7712, 13.25, -0.024; -44.6, 32.43, 0.0520 | [UCRL-10886](https://www.osti.gov/servlets/purl/876220), table III, PDF page 17 |
| H2SO4, 50 % | -662.9, 17.731, 0.0232; -10445, 20.62, -0.0557 | the same |
| NaOH, cal/mol | at 12.33, 18.50, 22.20 mol/kg: 1513, 3307, 4260 | [Parker 1965](https://nvlpubs.nist.gov/nistpubs/Legacy/NSRDS/nbsnsrds2.pdf), PDF page 64 |
| NaOH with 2 H2O, liquid | -1019.076; 239.41 | [NBS tables](https://srd.nist.gov/JPCRD/jpcrdS2Vol11.pdf), PDF page 308 |
| HCl and HNO3, cal/mol | at 15.86 mol/kg: 3882 and 1770 | Parker, PDF page 59 |
| KOH, cal/mol | at 13.88 and 18.50 mol/kg: 2251 and 3086 | Parker, PDF page 67 |
| Densities at 20 °C | H2SO4 98 %: 1.8361; NaOH 50 %: 1.5253; HCl 36 %: 1.1789 | [International Critical Tables III](https://archive.org/details/international-critical-tables_1928_3), pages 57, 79, 54 |
| Boiling limit | HCl 36 %, 40 °C: 11.4 and 322 mm Hg | the same, page 301 |

All values: `validation/data/electrolytes/strong_solutions.json`.

## To decide

Nothing.
