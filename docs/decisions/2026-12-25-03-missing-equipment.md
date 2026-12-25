# 2026-12-25-03: prices for equipment that had no route

Branch `claude/cost-missing-equipment-c2f`. Records, scripts and documents only, nothing in `src/` except licence lines.

## Part 1: written before the test

Committed before the script was run. Later changes are listed in Part 2.

### The pass rule

- A shown price of 100 means a real price from 40 to 160: calculated over real, less one, from −37.5 % to +150 %.
- **A kind passes when at least 8 of 10 real prices are inside,** with at least five prices from two sources. Five or more from one source: "passes, one
  source". Fewer than five: "too few to judge", with the numbers shown.
- Also reported: the share within ±30 % and the median error without its sign. Nothing is fitted.
- A formula without a real price of the same thing is recorded as **"not tested"** and may not set a price.

### Two routes

1. **Printed formula.** Only from US Government documents, which are free of copyright in the US. Used inside the printed size limits only.
2. **Real prices,** by the accepted method (docs/COST_METHOD.md, steps 5 to 7): each price is predicted from the other sources only, at most a factor of 2 outside
   their sizes. A source is who gave the price: a vendor, a contractor or a federal office.

### Which formula, chosen without looking at an error

Where two documents have a formula for one kind, the one for a single machine is taken before the one for a whole section.

| Kind | Chosen formula | Real prices to test it |
|---|---|---|
| Refrigeration units, air-cooled, 10 to 174 tons | EPA manual, Eq. 2.26, at its warmest level, 40 °F | federal contracts for air-cooled water chillers that print the number of units |
| Belt conveyors, 18 to 36 in, to 100 ft | Bureau of Mines IC 9170, flow by width as printed there | Aden 2002, Humbird 2011, one federal contract |
| Dryers, 4 to 400 t/d | Bureau of Mines IC 9143, small dryers | two quotes |
| Centrifuges, by solids | IC 9143, screen bowl | one quote |
| Thickeners, by area at 0.77 m² per t/d | IC 9143 | one price |
| Bag filters, large | EPA manual, Figure 1.12, with the constant that fits its own line | one quote |
| Dust collectors, complete | EPA manual, Figure 1.8, cloth area at 7 ft/min, the value of Table 1.1 for paint pigments, iron oxide, plastics and silica; fan and bags are not in it | federal contracts that print the number |
| Compressors | the formula accepted for a test in decision 2026-12-25-01 | the two old prices and five new ones, inside 450 to 3,000 kW |
| Stainless vessels | the same decision | one reactor |

Recorded, "not tested": crushing, impact crushing, grinding and roller mill sections, vacuum and sand filters, rotary kilns, long conveyors, feeders, trommels, vibrating
screens, venturi scrubbers.

By real prices only: solid-fuel boilers, steam turbine-generators, belt filter presses, cooling towers, pressure filters; and beside the formula conveyors and refrigeration units.

### Settings

- Money: BLS series WPU114 for machinery, boilers and turbines, as in `prices.json`; extended to 1984 for the formulas. A price of 2026 is not moved.
- A contract counts only when it prints the number of units. Texts in the singular are shown, not counted. One conveyor is counted although its text is in the singular; it is marked.
- An undated quote of a project that ran from 2011 to 2015 is put in 2013.
- Slope where the prices give none: Harris 2013, Table 5-1 (0.8 solids, 0.6 packages).

### What was known before

All prices were read while they were collected. For four an error had been estimated by hand: the press of Aden 2002 against EPA (about −14 %), its thickener (about −23 %), its
bag filter (far too low) and the 10,000 hp compressor. They are marked `known_before`. **Kept aside, never compared with anything:** all others.

## Part 2: the runs, in their order

1. **First run** on everything (commit `94d6e5a1` holds the script and the rule as they were).
2. **One error of a source corrected, after the first run.** The 2002 report (Aden, Table 19) says that all its boiler prices are in dollars of 1998. The 1999 report
   from which the table comes (Wooley, PDF page 51, Table 16) prints beside the same prices what they are in 1998 dollars per pound of steam: 34.5 × 694,000 =
   23.9 M$ and 50 × 434,000 = 21.7 M$. So 22.9 M$ is money of 1994 and 19.8 M$ money of 1990. Boilers before: 4 of 4, median 6 %; after: **4 of 4, median 10 %**. The other verdicts did not change.
3. **Added later, in no verdict:** the plants, the chillers whose number is not printed, the handbook formulas counted together, the boiler route beside EPA's budget estimate.

No formula, setting or limit was changed after the first run.

## Part 3: the result

### Summary

- **Boilers and steam turbines now have a price, and they are the most expensive items.** From three or four vendor quotes of other makers they come out within 2 to 22 %. They are too
  few for a verdict (4 and 3; the rule asks for 5), so: provisional.
- **Belt filter presses and air-cooled chillers pass.** Both by real prices.
- **Conveyors, dryers, centrifuges and thickeners have a formula of the US Bureau of Mines that hits every price we have:** 7 of 7 inside, median 23 %. For each
  kind alone it is too few.
- **Three government formulas miss badly:** EPA's refrigeration units (4 times too high for chillers), EPA's bag filters (3 to 4 times too low for complete machines). They are refused.
- **Crushers, mills, screens and feeders have formulas but no real price of the same machine.** They stay "not tested". The best price list for them, by the US Army Corps of Engineers, has
  to be downloaded by hand.
- **No price from 25 to 250 bar was found** for vessels or exchangers. Nothing changes there.

### By real prices of others

| Kind | Inside ±60 % | Within ±30 % | Median error | Prices, sources | Known before | Verdict |
|---|---|---|---|---|---|---|
| Belt filter presses, 1 to 3 m wide | **6 of 6** | 6 | 7 % | 6, 2 | 1 | **passes** |
| Air-cooled water chillers, 50 to 140 tons (176 to 492 kW) | **5 of 6** | 2 | 45 % | 6, 6 offices | 0 | **passes,** narrowly |
| Solid-fuel boilers, 197 to 341 t/h of steam | 4 of 4 | 4 | 10 % | 4, 4 | 0 | too few to judge |
| Steam turbine-generators, 30 to 56 MW | 3 of 3 | 3 | 7 % | 3, 3 | 0 | too few to judge |
| Cooling towers, 3,400 to 16,100 m³/h | 1 of 2 | 0 | 42 % | 2, 2 | 0 | too few to judge |
| Belt conveyors | 1 of 5 | 0 | 57 % | 5, 2 | 0 | does not pass |
| Automatic pressure filters | none within a factor of 2 in size | – | – | 3, 2 | 0 | too few to judge |

### By a printed formula

| Kind | Inside ±60 % | Within ±30 % | Median error | Formula over real | Prices, sources | Verdict |
|---|---|---|---|---|---|---|
| Belt conveyors, 24 and 36 in, 50 to 100 ft | 3 of 3 | 2 | 28 % | 0.94 | 3, 2 | too few to judge |
| Dryers, 98 and 277 t/d | 2 of 2 | 1 | 26 % | 1.26 | 2, 2 | too few to judge |
| Centrifuge, 277 t/d | 1 of 1 | 1 | 0 % | 1.00 | 1, 1 | too few to judge |
| Thickener, 24 m wide (known before) | 1 of 1 | 1 | 23 % | 0.77 | 1, 1 | too few to judge |
| Stainless reactor, 19 m³ (formula of decision 2026-12-25-01) | 1 of 1 | 0 | 36 % | 0.64 | 1, 1 | too few to judge |
| Compressors, 450 to 3,000 kW (the same) | 1 of 4 | 1 | 83 % | 0.24 | 4, 3 | too few to judge, and bad |
| Refrigeration units (EPA) | 1 of 6 | 0 | 349 % | 4.03 | 6, 6 | **does not pass** |
| Dust collectors, complete (EPA) | 0 of 4 | 0 | 74 % | 0.28 | 4, 4 | too few to judge, and bad |
| Large bag filter (EPA; known before) | 0 of 1 | 0 | 67 % | 0.33 | 1, 1 | too few to judge |

**What this means**

- **Boilers.** The four quotes come from Foster Wheeler (twice, 1994 and 1998), ABB and the Harris Group. All are fluidized beds for biomass at 63 to 104 bar. As a check from outside: for 118 t/h the route gives 6 %
  less than EPA's budget estimate of 2007 (not a quote, so not a test). Gas-fired package boilers are another kind of goods: no price.
- **Turbines.** Three quotes, helped by three values of a maker for 0.5, 3 and 15 MW. Below 15 MW nothing tests the route.
- **Chillers scatter by nature.** The same 100 tons cost 202,000 and 70,000 $ of 2025 in two contracts. Of 61 more contracts that do not say how many units they buy, 39 are inside (64 %), median 30 %. Two orders for
  dust collectors under one framework contract, with the same words, differ by a factor of 2.08: probably one and two units. So a text in the singular proves nothing.
- **Why EPA's refrigeration formula is wrong here:** it is for the refrigeration part of solvent recovery units, with a second pump, a reservoir and a weatherproof house. A water chiller is a mass product.
- **Compressors got worse.** The three new reciprocating gas compressors (hydrogen and process gas) cost 7 to 25 times the formula. The centrifugal ones cost 2 and 3 times the formula, outside its size limit; for the 10,000 hp air compressor the formula made for CO₂ to 245-345 bar hits it within 2 %. One hit proves nothing.
- **The Bureau of Mines warns:** "The user should not use this handbook to try to determine the cost of any single component" (IC 9143, PDF page 5). Its formulas used here are for one kind of machine, but the warning stands, and the money
  is of 1984, moved by a factor of 3.5.

### Prices recorded without a test

One real price of a kind may be used within a factor of 2 in size, with −40/+60 % (accepted, step 7 of COST_METHOD).

| Item | Size | Price as printed | In 2025 $ | From |
|---|---|---|---|---|
| Hammer mill, straw to 1/4 in | 100 t/d | 91,000 $ | 149,000 | MBI 2015, quote of Bliss |
| Bale grinder to 1 in | 174 t/d | 164,000 $ | 269,000 | MBI 2015, quote of Warren & Baerg |
| Shredder | 610 t/d | 302,000 $ (2000) | 718,000 | Aden 2002, vendor |
| Roller mill, Szego, wet fine milling | 125 t/d | 578,000 $ (2013) | 949,000 | Davis 2018, quote |
| Disc refiner with motor, bins, conveyors | 189 t/d | 2,466,700 $ (2013) | 4,049,000 | Davis 2018, quote |
| Pellet mill | 120 t/d | 296,000 $ | 486,000 | MBI 2015, quote of Bliss |
| Crystallizer, Oslo type, two in series | 43 m³/h feed | 7,104,192 $ (2011) | 12,265,000 | Davis 2018, origin not stated |
| Vacuum belt filter | 170 m² | 2,152,500 $ (2013) | 3,533,000 | Davis 2015, origin not stated |
| Automatic pressure filter | 33 m² | 1,575,000 $ (2000) | 3,744,000 | Aden 2002, quote of Pneumapress |
| Flue gas scrubber, stainless | 272,000 m³/h | 436,250 $ (2010) | 779,000 | Dutta 2011, quote of TurboSonic |
| Screw conveyor, 6 in | 4 m | 23,647 $ (2014) | 38,000 | US contract |
| Water-cooled chiller | 8,265 kW | 637,500 $ (2011) | 1,101,000 | Dutta 2015, Trane |

### Whole plants

A line counts as covered when a route gives its price. "These lines" is how far they are off together.

| Plant | Routes | Share of the equipment cost | These lines | Plant total by type |
|---|---|---|---|---|
| Davis 2013 | accepted ones (pumps, stainless tanks, exchangers) | 6 % | −6 % | +19 % |
| | **with boilers and turbines** | **28 %** | **+6 %** | +21 % |
| Wooley 1999 | accepted ones | 9 % | +15 % | +41 % |
| | **with boilers and turbines** | **38 %** | **+10 %** | +44 % |

With every formula of decision 2026-12-25-01, also those that failed, the shares before were 7 and 14 %. The prices of the plants' own quotes were left out. **What is still missing** in the two plants: the pretreatment
reactors (13 and 15 %), waste water treatment, fermentors and their agitators, evaporators, belt filters, packages.

## Part 4: the best route for each kind today

The table of decision 2026-12-25-01, Part 4, stays for pumps, exchangers, tanks, vessels, columns, blowers and air coolers. New or changed:

| Equipment | Best route now | Error of that route | Size, material | Still missing |
|---|---|---|---|---|
| Belt filter presses | **real prices** | 7 % | 1 to 3 m wide | – |
| Air-cooled chillers | **real prices** | 45 % | 175 to 490 kW of cold | – |
| Solid-fuel boilers | **real prices, provisional** | 10 % | 200 to 340 t/h, 63 to 104 bar, biomass | a fifth quote; smaller and gas-fired boilers |
| Steam turbine-generators | **real prices, provisional** | 7 % | 15 to 60 MW | a quote below 15 MW |
| Belt conveyors, short | **formula, provisional** | 28 % | 18 to 36 in, 3 to 30 m | wider belts |
| Rotary dryers | **formula, provisional** | 26 % | 4 to 400 t/d dry solids | three quotes |
| Centrifuges, by solids | **formula, provisional** | one price, 0 % | 5 t/d and more | four quotes |
| Thickeners | **formula, provisional** | one price, −23 % | 4 m² and more | four quotes |
| Hammer mills, grinders, pellet mills, crystallizers, vacuum and pressure filters, large scrubbers, screw conveyors, large chillers | **one real price each** | not testable | within a factor of 2 of the table above | everything |
| Agitated vessels, stainless, jacketed | real prices, one source (unchanged) | 9 % inside it | 0.08 to 30 m³ | larger vessels |
| Cooling towers | **none:** three quotes disagree by up to a factor of 2 | −33 and −51 % | – | two quotes |
| Compressors | **none** (now clearer) | 1 of 4 | – | prices by gas and pressure |
| Evaporators | none; two packages and one effect | – | – | prices by area |
| Fired heaters | quote formula, not tested (unchanged) | −25/+33 % as printed | 10 to 50 MW | prices |
| Dust collectors, bag filters | **none** | EPA's formula 3 to 4 times too low | – | prices with the cloth area |
| Crushing, grinding and roller mill sections, vibrating screens, trommels, feeders, rotary kilns, vacuum and sand filters, long conveyors, venturi scrubbers | **none:** a formula stands ready, not tested | – | in `missing-equipment-formulas.json` | any real price |
| Vessels and exchangers from 25 to 250 bar | none (unchanged) | – | – | everything |
| Bucket elevators, pneumatic conveying, single crushers, ball mills, bins and silos, cyclones, vacuum systems, electric motors, water treatment | **none** | – | – | not finished, see below |

## Part 5: possible, needs a decision

No constant was recorded. For these kinds the papers found name a textbook as the origin of their numbers:

| Kind | Book named by the papers | Example |
|---|---|---|
| Evaporators | Turton | [10.3390/e23111483](https://doi.org/10.3390/e23111483) |
| Fired heaters | Turton | [10.1021/acs.iecr.5c00543](https://doi.org/10.1021/acs.iecr.5c00543) |
| Spray dryers | Turton; Peters and Timmerhaus; Ulrich | [10.1186/s13068-021-01911-3](https://doi.org/10.1186/s13068-021-01911-3) |
| Rotary dryers | Peters and Timmerhaus; Towler | [10.1186/s13568-022-01494-8](https://doi.org/10.1186/s13568-022-01494-8) |
| Belt conveyors | Peters and Timmerhaus | [10.3390/foods15101654](https://doi.org/10.3390/foods15101654) |
| Crystallizers | Seider | [10.1021/acs.iecr.5c00483](https://doi.org/10.1021/acs.iecr.5c00483) |
| Pellet plants | Turton; Ulrich | [10.1016/j.heliyon.2023.e16359](https://doi.org/10.1016/j.heliyon.2023.e16359) |

The papers were found by words in their full text and name these books in it. Which formula goes back to which book was not traced.

## Part 6: rights (not legal advice)

- **All 19 formulas come from works of the US Government** (EPA, Bureau of Mines). Under [17 USC 105](https://www.copyright.gov/title17/92chap1.html) such works have no copyright in the US. The scan of IC 9143, from the library of the Bureau of Land
  Management, is marked "No Copyright"; the Library of Congress "is unaware of any copyright restrictions" for IC 9170. No Turton formula was added.
- **One doubt:** several sections of IC 9143 were written by a contractor (Pincock, Allen & Holt), among them impact crushing and the roller mill. Both are "not tested" and set no price. For the three in use the table of contents names the staff or an author of the Bureau (thickener, dryer) or nobody (centrifuge); the
  conveyor is of IC 9170, by an author of the Bureau. Outside the US the rule may differ; a single formula is not protected in any case we know of.
- **Reports of contractors and laboratories** (NREL, MBI, the CHP guides of EPA): none of them prints a sentence on copyright or licence. That is not a permission. So only single facts were taken (one price, its size and year), no table.
- **Federal contracts:** as in decision 2026-12-24-03; no supplier is recorded.
- **Refused by a site, not worked around:** the US Army Corps of Engineers, its library, the UNT web archive ("Abusive Bot Scraping"), nepis.epa.gov, HathiTrust. nrel.gov did not answer; the same reports are at OSTI.

## Part 7: the general cost block

The design is in [proposal 0032, "The general cost block"](../../proposals/0032-cost-estimation.md#the-general-cost-block-accepted), accepted on 2026-12-25. In short: a list beside the flowsheet holds items with a cost and no simulation; the price follows the same order
and refusals as for simulated equipment; nothing of it can reach the mass and energy balance.

## Part 8: for the maintainer to decide

**Decided on 2026-12-25:** the maintainer merged pull request 328 and thereby accepted the six recommendations below and the five answers on the general cost block as recommended. In point 3, "the compressor formula"
means only the old formula of decision 2026-12-25-01; new prices for compressors are in [decision 2026-12-25-04](2026-12-25-04-compressors-crushers.md).

1. **Boilers and steam turbines by real prices, provisional,** though they have 4 and 3 prices and the rule asks for 5? Recommended: yes, inside 98 to 680 t/h and 15 to 60 MW, always marked.
2. **The four Bureau of Mines formulas** (short conveyors, dryers, centrifuges, thickeners) provisional, with −60/+60 %? Recommended: yes; 7 of 7 prices are inside. They are kind B.
3. **Refuse** EPA's formulas for refrigeration units and bag filters, and the compressor formula for process gas? Recommended: yes.
4. **Formulas "not tested"** (crushers, mills, screens, kilns): show them as "not tested, not in the total", or not at all? Recommended: show them outside the total.
5. **The general cost block** and its five questions (proposal 0032). Recommended: as written there.
6. **Textbook formulas** for evaporators, crystallizers and spray dryers (Part 5)? Recommended: not now; first the documents below.

### Documents a person could download by hand

| Document | Why | Link |
|---|---|---|
| US Army Corps of Engineers, EP 1110-1-8, volume 1, November 2016 | values of new crushers, screens, conveyors, feeders, compressors by model and size, from list prices. A US Government work. **The most useful one:** it could test five kinds at once | [PDF](https://www.nww.usace.army.mil/Portals/28/EP_1110-1-8_Vol_01.pdf) |
| US EPA, Handbook: Estimating Sludge Management Costs, EPA/625/6-85/010 | thickeners, centrifuges, filters, dryers | search the number at [nepis.epa.gov](https://nepis.epa.gov) |

The 2003 edition of the Corps' book is on a third site, but the first digits of every price are lost there. They were not reconstructed.

## For a person to check against the source

| # | Value | Where |
|---|---|---|
| 1 | Boilers 24.9 M$ (752,000 lb/h, 1998), 22.9 (694,000, 1994), 19.8 (434,000, 1990); 33, 34.5, 50 $ of 1998 per lb/h | [Wooley 1999](https://www.osti.gov/servlets/purl/12150), PDF page 51, Table 16; [Aden 2002](https://www.osti.gov/servlets/purl/15001119), PDF page 59, Table 19 |
| 2 | Turbines: 7,700,000 $ for 30.14 MW (2010); 9,500,000 $ for 42,200 kW (2010); 10,000,000 $ for 52-61 MW (1998) | [Dutta 2011](https://www.osti.gov/servlets/purl/1015885), PDF pages 83, 92; [Davis 2015](https://www.osti.gov/servlets/purl/1176746), PDF page 111; Aden 2002, PDF page 112 |
| 3 | Turbines 668, 401, 392 $/kW for 500, 3,000, 15,000 kW | [EPA CHP catalog](https://www.epa.gov/sites/default/files/2015-07/documents/catalog_of_chp_technologies_section_4._technology_characterization_-_steam_turbines.pdf), PDF page 12 |
| 4 | Belt press 1.5 m, 100,000 $; conveyors 400,000, 50,000, 60,000, 80,000 $ (2000) | Aden 2002, PDF pages 101, 106, 107 |
| 5 | Dryer 48,569.361 X^0.333; centrifuge 1,474.189 X^0.835; thickener 2,568.866 X^0.625 | [IC 9143](https://archive.org/download/bureauofminescos01unse/bureauofminescos01unse.pdf), PDF pages 108, 105, 86 |
| 6 | Conveyor 4,728.36 X^0.287, 0.304 L^0.330, 89 % | [IC 9170](https://archive.org/download/costestimationha00steb/costestimationha00steb.pdf), PDF page 45 |
| 7 | Dryer 350,000 $ for 4.1 t/h dry; hammer mill 91,000 $; pellet mill 296,000 $ for 120 t/d; grinder 164,000 $ for 8 tons/h | [MBI 2015](https://www.osti.gov/servlets/purl/1235580), PDF pages 52 to 56 |
| 8 | Centrifuge 327,680 $ and dryer 555,008 $ for 25,410 lb/h of solids (2011) | [Davis 2018](https://www.osti.gov/servlets/purl/1483234), PDF page 127 |
| 9 | The six chiller contracts, sizes and numbers | links in `missing-equipment-prices.json` |

No person has checked a value yet. **Second reading:** the formulas in use against a picture of the page; all 42 prices from reports found again on the page named, by another way of reading the PDF, and 39 of their sizes; all 18 contracts against the
portal's full record. The other three sizes are worked out: the middle of 52 to 61 MW, 8 tons/h over a day, and the 100 t/d of the depot for the hammer mill.

## Mistakes found in the sources

- Aden 2002, Table 19: "1998 dollars" is wrong for two of its rows (Part 2).
- EPA manual, Figure 1.12: the constant is printed 439,300; the line in the figure needs 43,930.
- EPA manual, Equations 2.25 and 2.26: "exp" is missing; Equation 2.27 and Figure 2.5 show it.
- IC 9143, roller mill: the printed share (82.9 %) and the printed purchase formula do not agree (2 %). Dryer: printed share 71 %, formula 75 %.
- Davis 2015: a turbine of "23.6 KW" scaled with 42,200 KW. MBI 2015: the reactor costs 267,000 $ in the text and 280,000 $ in the table.

No error was found in the results of pull requests 324 to 327.

## Not done

- **Group 1:** nothing new for evaporators, fired heaters, agitated vessels above 30 m³, vessels and exchangers from 25 to 250 bar.
- **Group 2, not finished:** bucket elevators and pneumatic conveying, single crushers and ball mills, bins and silos, cyclones, vacuum systems, electric motors, water treatment. Some contract prices were seen (grain bins, reverse osmosis units, screw compressors, two small cooling
  towers) and not used, because the size, the number or the kind was not clear.
- NETL's scaling guide (OSTI 1893821) was read: it gives exponents for whole systems of power plants, no equipment price. Not used. OSTI 1573493 and IC 9298 were not read.
- The 40-year move of the handbook prices rests on one index (WPU114).

## Checks

- `python validation/python/missing_equipment.py --rows` shows every price; `--write` stores `validation/data/cost/missing-equipment-test.json`.
- `python validation/python/missing_equipment_check.py`: records, five points of printed figures, 22 rows by another route, all counts.
- `python validation/python/check_cost_records.py`; `test/missing-equipment.test.js`. The search: `validation/data/searches/2026-12-25-missing-equipment.json`.
