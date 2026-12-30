# 2026-12-30-05: Salts, acids and caustic in streams, flashes and flowsheets (proposal 0035, step E4)

Branch `claude/electrolyte-flash-e4`. It builds on [ions and Pitzer](2026-12-29-03-ions-and-pitzer.md), [the pH](2026-12-29-06-ions-at-equilibrium-and-ph.md) and [a method of its own for every unit](2026-12-30-01-own-method-every-unit.md).

## In short

- **Water with salts, acids and caustic now goes through a flowsheet:** boiling, flashing, concentrating, mixing, with a recycle. The method is called "Salts in water (Pitzer)".
- **You type whole salts** (NaCl, NaOH, HCl). The ions and the pH are found inside the liquid. NaCl + KNO3 and KCl + NaNO3 give the same answer.
- **Brine is right within 0.2 %** in vapour pressure from 25 to 130 °C, up to 25 % salt.
- **A salt section can stand beside units in NRTL or Peng–Robinson.** A column in NRTL gives the same digits whether or not there is salt elsewhere.
- **Not in it yet:** heats of solution and neutralisation (E5), solids (E7), columns and reactors with salts (E7, E9).

## Example: brine from 10 % to 25 %

`examples/brine-evaporator.chepta.json`. 10 t/h of brine boil at 1 atm until 25 % salt; the hot product heats the feed.

| | CHEPTA | Published (Haas 1976, U.S. Geological Survey, tables 1 and 17) |
|---|---|---|
| Boiling point of 25 % brine at 1 atm | 106.94 °C | 106.9 °C |
| Rise above water | 6.96 K | 6.9 K |
| Steam needed | 7,270 kg/h for 6,000 kg/h evaporated | – |

The published value is read between two rows of the table (105 and 110 °C).

## Measured against calculated

None of these values was used in a fit.

| Solution | Points | °C | Average difference | Largest |
|---|---|---|---|---|
| NaCl, boiling brine, 10 to 25 % | 24 | 80 to 130 | 0.2 % | 0.5 % |
| NaCl, vapour pressure | 42 | 25 to 90 | 0.2 % | 0.7 % |
| NaCl with Na2SO4 | 53 | 25 to 89 | 0.1 % | 0.3 % |
| CaCl2, to 5.6 mol/kg (source of 1918) | 34 | 0 to 34 | 2.4 % | 13 % |
| KOH, to 11 mol/kg (1918) | 53 | 0 to 40 | 1.7 % | 6 % |
| NaOH, to 11 mol/kg (1918) | 26 | 0 to 30 | 1.4 % | 9 % |
| NaOH, 5 to 20 %, how much it lowers the pressure of water | 18 | 120 to 200 | 10 % | 18 % |
| H2SO4, 10 to 30 % (calculated in the source from measured data) | 16 | 25 to 100 | 0.5 % | 1.6 % |
| CO2 over KCl solution, to 11 bar | 15 | 40 to 160 | 5 % | 10 % |
| How much less CO2 dissolves in brine than in water | 18 | 30 to 80 | 4 % | 8 % |
| HCl, total pressure | 7 | 50 to 114 | 2 % | 8 % |
| **HCl alone, in the vapour, 1 to 6.5 mol/kg** | 5 | 101 to 108 | **73 %** | **2.6 times too high** |
| HNO3 alone, in the vapour, 5.9 and 7.4 mol/kg | 2 | 107 | 27 % | 48 % |
| NH3 over water, 10 % | 7 | 20 to 80 | 10 % too low | 12 % |

For NaOH at 120 °C the 10 % are at most 2 % of the pressure itself. Osmotic coefficients at 100 °C (CaCl2: 0.7 %) stand in [the model page](../models/electrolytes.md).

**A second program in Python** (`validation/python/reference_flash.py`), another method: 13 boiling points the same within 0.003 K, pH within 0.0001; six flashes, amounts in the vapour within 0.2 %. That rest is the vapour pressure of water, taken from another source there.

## Decided while building

| Point | Choice | Why |
|---|---|---|
| Limit for another substance (ethanol, sugar) | stays **1 mol %**, now with evidence | methanol in brine, 15 measured points at 3 to 4 mol %: water within 2 % on average, but the total pressure up to 15 % too low. At 1 mol % that is about 5 % |
| What the model does with it | it behaves as in pure water; the salt does not drive it out; the answer says so | its own pressure is up to half too low over 5 mol/kg NaCl |
| Too strong **and** too hot at once | refused more than 10 % above the tested strength when it is also more than 15 K outside the temperatures of the data | HCl of 8.4 mol/kg at 107 °C came out 2.5 times too high |
| Dissolved ammonia | warning above 3, refused above 15 mol/kg | 10 % too low at 6.5, a quarter at 15 |
| A gas the feed does not name | refused above 0.1 % of the pressure, with the way to write it | NaHCO3 gives off CO2 when it boils. Written as Na2CO3 + CO2 + H2O it works |
| Heat | a salt has no heat of its own; the liquid warms like its water | heat capacities: NaCl within 1 %, KOH 2 %, Na2SO4 6 %, CaCl2 8 % |
| Vapour | ideal gas only | a warning above 10 bar |
| Salts beyond the 12 | any formula of two known ions (KNO3, KH2PO4) | it was there for the pH |
| Power of a brine pump | from the water alone, with a warning | no densities of salt solutions yet; about 10 % too low at 25 % NaCl |
| Constants of the gases over water | HCl: the Idaho report; HNO3 and NH3: the NBS tables; CO2: as before (IAPWS); SO2: Sander's review | free sources; none was adjusted here |

## What is refused, and when

| Before the solve, by name of the unit | While it calculates |
|---|---|
| columns, extraction, reactors, crystallizer, membrane, pipe with this method | boiled almost dry, or below 0 °C, or liquid above 200 °C |
| a salt that reaches a unit in NRTL or Peng–Robinson | too concentrated (as decided: a warning, then refused at 1.5 times) |
| | a salt solution in calculated tubes (step B2), until you give its density, viscosity and heat conductivity |
| more than 1 mol % of another substance; a dry salt; MEA, DEA or MDEA with CO2 (E6) | a second liquid (E11) |

## Speed (one test machine)

| | Time |
|---|---|
| One liquid with all its ions and derivatives | 0.1 ms |
| One flash | 0.4 to 1 ms; 1 to 10 ms with CO2 in caustic |
| The example, with its recycle and the search for the steam (190 flashes) | 0.6 s |
| A column of 20 stages, an estimate: 20 stages × about 90 liquids each | 0.2 s for the ions alone |

So columns (step E9) will not be held up by the ions. Without salts nothing is slower: the same code runs.

## What is not good yet

- **HCl in the vapour above strong hot acid** is up to 2.6 times too high at 107 °C. The numbers of HCl are known to 60 °C. The total pressure is right. Do not size an HCl absorber with it.
- **Ammonia over caustic** comes out too low: the measured pressure is 1.2 times the calculated one over 1 mol/kg NaOH, 1.6 times over 2.5 and 2 to 3 times over 7 mol/kg: how salts drive it out is not in the data. The measured values are there now (NaOH and KOH, 175 points each, ThermoML), so a fit is a small next step.
- **Mixing strong acid with caustic** gives the right salt and pH, but no heat. This is step E5; it has one file to complete, `src/thermo/electrolyte/enthalpy.js`.
- The boiling points of doi 10.1016/j.fluid.2008.02.014 stay rejected. New on that list: doi 10.1021/acs.jced.6b00381, CO2 in brine at 1 to 11 bar, up to 6 times less CO2 than Henry's law allows.

## To check against the source

| What | Values | Where |
|---|---|---|
| HNO3 gas and dissolved | -135.06, -74.72, 53.35; -207.36, -111.25, -86.6 | [NBS tables](https://srd.nist.gov/JPCRD/jpcrdS2Vol11.pdf), PDF page 73 |
| NH3 gas and dissolved | -46.11, -16.45, 35.06; -80.29, -26.50 | the same, PDF page 72 |
| Constant of HCl | 357.4334, 3129.6252, 62.0944, 0.071717 | [INEEL report](https://www.osti.gov/servlets/purl/819868), equation 13, page 12 |
| Boiling brine | 25 %: 0.950 bar at 105 °C, 1.128 at 110 °C | [USGS Bulletin 1421-A](https://pubs.usgs.gov/bul/1421a/report.pdf), table 17 |
| KOH, NaOH, CaCl2 | all rows | [Paranjpe 1918](https://journal.iisc.ac.in/index.php/iisc/article/download/1588/4648), tables 1 to 3 |
| H2SO4 | 20 %: 20.85 mm Hg at 25 °C, 673.2 at 100 °C | [UCRL-10886](https://www.osti.gov/servlets/purl/876220), pages 43 and 44 |

All transcribed values: `validation/data/electrolytes/flash_measured.json`. Test: `test/electrolyte-flash.test.js`.

## To decide

Nothing.
