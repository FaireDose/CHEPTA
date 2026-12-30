# 2026-12-30-12: Crystals of salts (proposal 0035, step E8)

Branch `claude/electrolyte-crystals-e8`. It builds on [salts in flashes](2026-12-30-05-electrolyte-flash.md) and [their heats](2026-12-30-11-electrolyte-heats.md).

## In short

- **CHEPTA now says when a salt falls out,** which crystal (with or without water in it), how much, and the heat to take out or put in.
- **14 crystals are calculated and compared with measured solubilities,** on average within 0.2 to 2 % (KNO3 4 %). Disodium terephthalate is an estimate.
- **The crystallizer takes salts,** by cooling or by boiling water off. The evaporator and the flash drum give a slurry when the solution is saturated.
- **A dry salt can be a feed.** It dissolves in water, with its heat.
- **Refused:** crystals of NaOH, KOH, NaNO3 and CaCl2 with 4 or 2 H2O. Their saturated solutions are too strong for the ion model.
- **Left out:** an organic acid that falls out when its salt is acidified. The answer names the acid.

## Two examples

**Salt from brine**, `examples/salt-crystallizer-nacl.chepta.json`: 10 t/h of 25 % brine, 7 t/h of water boiled off at 20 kPa, 90 % of the solution left goes back.

| | Result |
|---|---|
| Salt | 2,314 kg/h of the 2,500 fed; the rest leaves with the purge |
| Temperature | 66.5 °C; water alone boils at 60.1 °C |
| Heat | 4,927 kW, or 7.8 t/h of steam at 91.5 °C (3.4 t per t of salt) |

A free published calculation of one evaporating crystallizer (WaterTAP 1.2.0, its own test; 178 t/h of brine at 20 °C, crystallizer at 55 °C, 77.4 t/h evaporated):

| | WaterTAP | CHEPTA | Difference |
|---|---|---|---|
| Salt, kg/s | 4.082 | 4.109 | +0.7 % |
| Pressure, kPa | 11.99 | 11.79 | -1.7 % |
| Heat, MW | 55.0 | 56.8 | +3.3 % |

**Glauber's salt**, `examples/glauber-salt-cooling.chepta.json`: 10 t/h of 25 % Na2SO4 solution cooled from 40 to 10 °C.

| | CHEPTA | Published |
|---|---|---|
| Crystals (Na2SO4 with 10 H2O) | 4,660 kg/h, 82 % of the salt | 4,670, by hand from the 8.3 % below |
| Solution left | 8.34 % Na2SO4 | 8.3 % (Seidell 1919, page 667) |
| Heat to take out | 552 kW | – |

## Measured against calculated

Solubility in water, difference in %. "Used": the constant was fitted to these points. "Held back": used in no fit.

| Crystal | Used: °C | Points | Average | Largest | Held back: °C | Points | Average | Largest |
|---|---|---|---|---|---|---|---|---|
| NaCl | 18 to 100 | 12 | 0.1 | 0.2 | 0 to 100 | 116 | 0.9 | 3.5 |
| KCl | 25 to 93 | 11 | 0.4 | 0.5 | 0 to 100 | 114 | 1.0 | 11.3 (one point at 100 °C) |
| NH4Cl | 0 to 60 | 7 | 0.4 | 0.9 | 0 to 60 | 16 | 0.8 | 3.7 |
| Na2SO4 with 10 H2O | 20 to 32 | 8 | 1.6 | 2.3 | 0 to 32 | 21 | 1.8 | 11.0 (0 °C) |
| Na2SO4 | 32 to 93 | 11 | 0.4 | 1.2 | 33 to 100 | 23 | 1.5 | 4.0 |
| K2SO4 | 26 to 93 | 6 | 0.1 | 0.3 | 0 to 73 | 33 | 1.4 | 4.4 |
| (NH4)2SO4 | 0 to 60 | 7 | 0.3 | 0.9 | 0 to 55 | 11 | 0.7 | 2.8 |
| CaSO4 with 2 H2O (gypsum) | 0 to 75 | 10 | 0.5 | 1.1 | 5 to 35 | 9 | 1.1 | 4.6 |
| Na2CO3 with 10 H2O | 0 to 31 | 9 | 0.8 | 1.6 | 15 to 25 | 4 | 2.1 | 3.7 |
| Na2CO3 with 7 H2O | 33 to 35 | 2 | 0.4 | 0.4 | – | – | – | – |
| Na2CO3 with 1 H2O | 36 to 100 | 7 | 0.4 | 1.1 | 40 to 90 | 6 | 0.8 | 2.2 |
| NaHCO3 | 0 to 60 | 8 | 0.2 | 0.3 | 15 to 45 | 12 | 0.6 | 1.0 |
| KNO3 | 0 to 31 | 3 | 0.7 | 1.0 | 10 to 40 | 11 | 4.4 | 11.3 |
| CaCl2 with 6 H2O | 5 to 25 | 5 | 1.6 | 2.1 | 0 to 25 | 7 | 2.5 | 6.3 |

**Change of the crystal of Na2SO4:** 32.1 °C calculated, 32.4 °C measured.

**Two substances together.** None was used in a fit:

| | °C | Points | Average | Largest |
|---|---|---|---|---|
| NaCl in HCl (INEEL report, table 7) | 25 | 14 | 3.0 | 13.1, at 8.4 mol/kg HCl; about 2 below 5 mol/kg |
| NaCl and KCl, both as crystals | 0 to 100 | 24 | 3.2 | 11.8 (KCl at 0 °C) |
| Na2SO4 beside NaCl | 60, 80, 100 | 23 | 6.5 | 19.9 |
| NaCl beside Na2SO4 | 60, 80 | 4 | 2.7 | 3.7 |

**Saturated brine, 80 to 130 °C** (Haas 1976, table 30; not used in a fit): solubility within 0.3 %, vapour pressure within 0.4 %. At 150 °C 0.6 and 1.0 %.

**A second program in Python,** which tries every choice of crystals: 15 mixtures agree within 0.0003 mol per kg of water, the heat of the Glauber example within 0.01 %, that of the evaporating one within 0.1 %.
It found an error: for crystals with water in them the constant drifted by about 1 % per 10 °C. Corrected.

All tables: `node validation/salt_crystals_table.mjs` (`--all`: every value).

## Decided while building

| Point | Choice | Why |
|---|---|---|
| Solubility constant | the value at 25 °C is fitted to measured solubilities; the change with temperature follows from the measured heat of dissolving | solubility and heat then belong together |
| Where the ion model is off at saturation (K2SO4, (NH4)2SO4, gypsum, NH4Cl, Na2CO3, NaHCO3, CaCl2) | one or two more numbers, which act on the constant only, not on the heat | they correct the activities, not the crystal |
| Heat capacity of Na2SO4 with 10 H2O, Na2CO3 with 7 H2O, CaCl2 with 6 H2O | from the dry salt and 43.8 J/(mol K) for each water, the step measured for Na2CO3 with 10 H2O | no free measured value was read |
| Too strong? | a saturated solution whose solubility the model follows with one number is allowed, also above the old limit | its strength is measured |
| Temperature | used outside the compared temperatures with a warning from 5 °C on, refused from 60 °C on | |
| Double salts (such as glaserite) | not calculated; the answer names them where they can form | no constant was fitted |
| Saved projects | "Crystals of salts: stay dissolved" is the empty list `solids: []` in the method, format 15 | the name was there already |

## Every salt has an answer

| Answer | Which |
|---|---|
| Calculated and compared | the 14 crystals of the table |
| Calculated, says "estimate" | disodium terephthalate: 8 measured points in caustic, heat capacity a round number |
| Stays dissolved, the answer names it | NaNO3, NaOH, KOH, MgCl2, bromides, phosphates, CaCO3 and all others |
| Refused | a solution above the limit of the ion model |

**Salts that meet in the solution.** Crystals also form where the ions come from other substances: NaHCO3 from CO2 and caustic, NaCl or CaSO4 beside acid. The solution that is left must be writable with
the components: H2SO4 with CaCl2 leaves HCl, so HCl must be a component. If not, the answer says which one to add. About 1,000 random mixtures of ten kinds were compared with the crystals switched
off: one failed, because the crystals leave ammonium with carbonate, for which the ion model has no numbers (the message says so).

**Organic acids** (terephthalic, benzoic, succinic). CHEPTA has their solubility in pure water. Beside a salt less dissolves, and no number for that is in the free data used here. The curve would need this new
assumption, so the acid stays dissolved and the answer says so.

## Speed (one test machine)

| Flash of a solution without crystals | Before | Now |
|---|---|---|
| temperature and pressure given | 0.09 to 0.22 ms | 0.10 to 0.21 ms |
| vapour fraction or heat given | 0.47 to 1.2 ms | 0.48 to 1.2 ms |

The results are the same digits. With crystals a flash takes 0.4 to 25 ms.

## Not modelled

Crystal size, growth, scaling rate, a solution that stays oversaturated, solution that sticks to the crystals (give `slurry_liquid_kg_per_kg`), ice below 0 °C.

## To check against the source

| What | Values | Where |
|---|---|---|
| NaCl, % by mass | 28.64 °C 26.34; 59.78 °C 27.01; 99.99 °C 28.0 | [Potter and Clynne 1978](https://pubs.usgs.gov/journal/1978/vol6issue6/report.pdf), table 1, page 703 (PDF page 11) |
| Na2SO4, g in 100 g of water | the rows of the page | [Seidell 1919](https://archive.org/details/solubilinorganic00seidrich), page 667 (PDF page 695) |
| Na2CO3 and its hydrates | the rows of the page | the same, page 633 (PDF page 661) |
| Gypsum, KNO3, (NH4)2SO4 | the rows of the pages | the same, pages 214, 542 and 63 |
| New formation values: NH4Cl, NaNO3, KNO3, CaSO4, CaSO4 with 2 H2O | `validation/data/electrolytes/solids_nbs1982.json` | [NBS tables](https://srd.nist.gov/JPCRD/jpcrdS2Vol11.pdf), PDF pages 76, 318, 346, 277 |

All values: `validation/data/electrolytes/solubility_measured.json`. Fit: `python validation/python/salt_solubility.py`. Test: `test/salt-crystals.test.js`.

## To decide

Nothing. The strong feeds (98 % sulfuric acid, 50 % caustic) are decided and built: [2026-12-30-13](2026-12-30-13-strong-acid-and-caustic-feeds.md).

The two steps were joined by the coordinator on 2026-12-30: strong acid and strong caustic in water give crystals too (last test of `test/salt-crystals.test.js`).
