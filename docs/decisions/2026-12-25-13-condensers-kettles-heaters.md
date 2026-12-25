# 2026-12-25-13: real prices of vacuum condensers, kettles and fired heaters, and the test of our price methods on them

Branch `claude/cost-condensers-c2o`. Records, scripts and documents only, nothing in the engine or the interface.

## In short

- **Real prices exist, and our method fails on them.** Ten real US prices of large condensers and kettles from three projects: 3 inside ±60 %, 8 were needed. All ten of our prices are too low, the middle one by 61 %.
- **No condenser or kettle of the five plants gets a price from this.** For vacuum condensers and kettles the built-up price is now known to be too low, not just unproven.
- **The prices are old, 1978 and 1979.** Which index moves them to 2025 matters: with the machinery index 5 of 10 are inside. That still fails.
- **The steel is not the problem.** For two kettles with a printed weight ours is 14 % too heavy and 3 % too light. What is missing is money per kilogram.
- **Fired heaters: no verdict.** One real price fits the test, five are needed. The textbook formula is 77 % above it.
- **Ethylene glycol cannot reach 80 % now:** its condensers and kettles are 55 % of the cost.
- **Poor yield:** about 125 reports searched by program, about 30 read at their tables, 5 with real prices that could be used.

## The real prices and the test

Dollars of 2025, thousands. Error: calculated over real, less one. Inside: −37.5 to +150 %.

| Item | Area, m² | Printed price, USD | Real, 2025 | Calculated | Error | Inside | Error with the machinery index |
|---|---|---|---|---|---|---|---|
| Geysers 1 and 2, maker A | 2,601 | 380,000, 1979 | 2,582 | 1,555 | −40% | no | −11% |
| Geysers 1 and 2, maker B | 2,137 | 420,000, 1979 | 2,854 | 756 | −74% | no | −61% |
| Geysers 1 and 2, maker C | 2,415 | 554,700, 1979 | 3,769 | 855 | −77% | no | −67% |
| Geysers 3 and 4, maker A | 5,388 | 750,000, 1979 | 5,096 | 3,428 | −33% | yes | −1% |
| Geysers 3 and 4, maker B | 4,181 | 670,000, 1979 | 4,552 | 1,577 | −65% | no | −49% |
| Geysers 3 and 4, maker C | 4,998 | 1,119,000, 1979 | 7,603 | 1,946 | −74% | no | −62% |
| Raft River, isobutane condenser | 5,295 | 400,000, 1978 | 2,974 | 2,321 | −22% | yes | +15% |
| Raft River, two kettles, each | 552 | 160,000, 1978 | 1,190 | 343 | −71% | no | −57% |
| Heat pump, kettle under vacuum | 533 | 55,222, 1978 | 411 | 282 | −31% | yes | +2% |
| Heat pump, kettle for R-11 | 294 | 51,182, 1978 | 381 | 165 | −57% | no | −36% |

| Kind | Prices | Projects | Inside | Verdict |
|---|---|---|---|---|
| **All** | 10 | 3 | 3 | **does not pass** |
| Vacuum condensers | 6 | 1 | 1 | no verdict alone: one project |
| Kettles | 3 | 2 | 1 | no verdict alone: three prices |
| Large condenser, no vacuum | 1 | 1 | 1 | no verdict alone |

**What the sources are:**

- **[Geysers retrofit, 1979](https://www.osti.gov/servlets/purl/883325).** Three makers quoted new surface condensers for two sizes of geothermal turbine. Full vacuum in the shell, all 304L stainless. By telephone and data sheet; the report calls the prices of makers B and C accurate within 15 to 20 %. The price
  **holds the steam ejectors and their small condensers**, whose size is not printed. B and C leave out putting the tubes in. The specification sheet in the report is a little younger than the quotes.
- **[Raft River pilot plant, 1983](https://www.osti.gov/servlets/purl/6058153).** Actual cost of the parts of a plant that was built, rounded to 10,000 $. The condenser includes its condensate tank. One of the two kettles has 25.5 bar in the tubes.
- **[Heat pump for industry, 1979](https://www.osti.gov/servlets/purl/6261252).** Fixed price quotations to a specification. One kettle makes steam at 0.64 bar and is built for full vacuum, the nearest to the glycol plant. The report adds its own overhead; it was taken out as the rule says.

**Shown, not counted:** a second offer of maker C (−77%); a condenser with finned tubes (+44%, areas not comparable); an ordinary preheater of 89 m² (−51%, with the machinery index about −29 %).

**Why too low?** Three reasons, and the prices cannot tell them apart:

1. Scope: ejectors and the tank are in the real price only. This does not explain the kettles.
2. The index: exchanger prices rose 5.8 times from 1980 to 2025, machinery 4.0 times.
3. Our hours and shop rate come from small vessels and small exchangers.

**The same test with one thing changed** (for information, the verdict stays):

| Change | Inside, of 10 | Vacuum condensers | Kettles | Middle error |
|---|---|---|---|---|
| The frozen price without the two additions | 3 | 1 of 6 | 1 of 3 | −62% |
| Printed pressures, no 10 bar floor | 2 | 0 of 6 | 1 of 3 | −64% |
| Printed number and length of tubes | 1 | 0 of 6 | 1 of 3 | −69% |
| Kettle shell 1.67 times the bundle | 3 | 1 of 6 | 1 of 3 | −62% |
| Kettle shell 2.5 times the bundle | 3 | 1 of 6 | 1 of 3 | −60% |
| Machinery index WPU114 for all years | 5 | 2 of 6 | 2 of 3 | −42% |
| Heat pump quotes as printed, with the contractor's overhead | 2 | 1 of 6 | 0 of 3 | −66% |
| The tubing work counted for every maker | 3 | 1 of 6 | 1 of 3 | −49% |

## What it means for the five plants

| Plant | Item | Kind | Size | Share of the cost | State |
|---|---|---|---|---|---|
| Methanol | COLUMN reboiler | kettle | 2,580 m² | 0.6% | **without a price** |
| Methanol | FIRED-HT, HE9-FH, HE10-FH | fired heater | 51.0 MW | 4.1% | **without a price** |
| Ethylene glycol | E-101 | vacuum condenser | 559 m² | 3.5% | **without a price** |
| Ethylene glycol | Dehydration Tower condenser | vacuum condenser | 2,094 m² | 12.8% | **without a price** |
| Ethylene glycol | Dehydration Tower reboiler | kettle | 4,708 m² | 28.7% | **without a price** |
| Ethylene glycol | Purification Tower condenser | vacuum condenser | 652 m² | 4.0% | **without a price** |
| Ethylene glycol | Purification Tower reboiler | kettle | 1,046 m² | 6.5% | **without a price** |
| Benzene (HDA) | furnace | fired heater | 5.8 MW | 19.0% | **without a price** |

- **The shares in tested and provisional prices do not change:** these items had no price before.
- **Ethylene glycol:** at most about 45 % is left for all other items together. The two searches named for it in pull request 336 are not enough.
- **Its condensers and kettles are probably undervalued** in the ranking. By the ten prices they cost about 2.5 times our number.
- **Methanol's column condenser** keeps its state. It runs at 1 bar, in shells of up to 400 m².

**The best open number today, for orientation only:**

| Kind | Real prices, 2025 dollars per m² | Holds |
|---|---|---|
| Vacuum condenser, all stainless, 2,100 to 5,400 m² | 950 to 1,560 | ejectors and their condensers |
| Condenser of carbon steel, 5,300 m², 5 bar | 560 | condensate tank |
| Kettle, 290 to 550 m² | 770 to 2,160 | – |

A Sandia report of 1987 prints a formula that a contractor made from the answers of [four condenser makers](https://www.osti.gov/servlets/purl/5692099): price = 0.606 × steam flow in lb/h + 32,124 $, carbon steel shell, brass tubes, ejectors included, 6,600 to 465,000 lb/h. The single prices are not printed, so it was not
counted. With 1,000 Btu per lb of steam (our own round value) our method is 9 % below it at 2,000 m² and 39 % below at 410 m². Because it fits our materials better than the Geysers, it is the best lead for carbon steel.

## Fired heaters

Thousands of dollars of 2025. Only a maker's price inside the limits of the formula and below 40 bar counts.

| Heater | MW | Real | Textbook formula | Quote formula | Counted |
|---|---|---|---|---|---|
| Salt furnace, carbon steel coils, 1981 | 1.7 | 660 | 1,168 (+77%) | too small | **yes** |
| CO₂ heater, 600 °C, 347 stainless | 35 | 5,745 | 4,033 (−30%) | 8,269 (+44%) | no, 233 bar |
| CO₂ heater, 600 °C, lowest of three other makers | 35 | 6,401 | 4,033 (−37%) | 8,269 (+29%) | no, 233 bar |
| CO₂ heater, 700 °C, Inconel | 35 | 7,222 | 4,033 (−44%) | 8,269 (+14%) | no, 233 bar |
| CO₂ heater, highest quote | 35 | 10,504 | 4,033 (−62%) | 8,269 (−21%) | no, 233 bar |
| Hot-oil package of 2012 (known before) | 17.6 | 2,012 | 2,639 (+31%) | 5,471 (+172%) | no, a package |

- **No verdict:** one price from one source. The formulas stay "shown, never in a total".
- **The furnace of the benzene plant** (5.8 MW, 600 °C) and **the heater of the methanol plant** (51 MW) stay without a price.
- **The four CO₂ quotes** ([NREL 2014](https://www.osti.gov/servlets/purl/1117025)) are for 233 bar. The quote formula was made from such quotes, perhaps from these, so its good fit proves nothing.

## The search

| Kind of public source | What was done | Usable real prices |
|---|---|---|
| Reports at OSTI, full text search | about 100 queries, about 125 reports searched by program | 5 reports |
| OpenAlex and CORE | both answer; CORE's search returned nothing that fits | 0 |
| US federal purchases (USAspending) | by words; condensers are ship's parts without an area | 0 |
| Ukrainian tenders (Prozorro) | 13 queries; only retubing and repair | 0 |
| City, utility and university boards, by web search | retubing in Omaha and Jacksonville; a new condenser in Fairbanks without price or area | 0 |
| Utility commissions, by web search | nothing | 0 |
| Air permits | one read; its "29 million" is a CO₂ capture skid | 0 |
| Papers of heater makers | revamps only | 0 |

**Estimates, never counted:** kettles in the [Duke report of 2020](https://www.osti.gov/servlets/purl/1686164) come from Aspen or are scaled; ours are 0.8 to 1.1 times those. Agreement with a program is no proof: on real prices we fail. Also from programs: the kettles of OSTI 842857, 1081314 and 1512446 (PDQ$), the heaters of
OSTI 883336 (ICARUS), 1126275 and 2439694.

**Unclear, not used:** two fired heaters of 24 and 49 MW at 808,000 and 1,595,000 $ (OSTI 1115618): a quote or a cost book, the report does not say which.

**Seen on the way:** one maker's price for two direct contact condensers with their steam ejectors, 1,000,000 $ in 1977 ([OSTI 883361](https://www.osti.gov/servlets/purl/883361), PDF page 75). No real price of columns, tubular reactors or compressors above 1 MW.

## 1. The rule, written before the first run

Committed with the records and the script, before any calculated price was compared with a real one.

**Method for condensers and kettles.** The built-up exchanger price ([COST_METHOD.md](../COST_METHOD.md), section 10) stays frozen. It does not treat a vacuum or a kettle, so two things are added, both from open sources:

| Addition | Rule | From |
|---|---|---|
| Shell under vacuum | wall from p = 2.60 E (t/D)^2.5 / (L/D − 0.45 (t/D)^0.5), p = 3 × 1.013 bar, E = 200,000 MPa; the thicker of this wall and the wall for inside pressure counts. L is the distance of the baffles in a condenser, the whole length in a kettle | Windenburg and Trilling 1934, formula [10]; the factor 3 and E are our own choice |
| Shell of a kettle | twice as wide as the bundle, with one rounded end | [NPTEL lecture](https://archive.nptel.ac.in/content/storage2/courses/103103027/pdf/mod1.pdf), PDF page 36: the bundle is usually 40 to 60 % of the shell; the middle is taken |

**What the method is told:** only what a process study knows: area, materials, pressures, number of shells, and the tube size where the enquiry prints it. Not the printed diameter, length or weight. The pressure is never below 10 bar, as in the list of the five plants. Shells: as printed, one each.

**Which prices count:** a maker's quote or the actual cost of a built plant, with a printed area of plain tubes. Shown but not counted: a second offer of one maker for the same unit; finned tubes; ordinary exchangers; the three condensers of Wooley 1999, which the method had already met.

**Like for like:** where the maker leaves out putting the tubes in, that work is left out of the calculated price too. What the real price holds more (ejectors with their small condensers, a condensate tank) cannot be taken out; this makes our price look low.

**Overhead in the heat pump report:** its prices hold the contractor's overhead, and the percentage is not printed. Divided by 1.32 most of them become round numbers (3,960 is 3,000; 26,400 is 20,000). The counted price is the printed one divided by 1.32; the printed one is shown too.

**Year:** the index for exchangers starts in June 1980. Prices of 1978 and 1979 go to 1980 with the index for tanks and vessels (WPU1072), then on with the one for exchangers (WPU1075).

**Pass:** calculated over real less one between −37.5 % and +150 % for at least 80 % of at least 5 prices from at least 2 sources. One project is one source, also with three makers.

- **All prices together** give the verdict on the method.
- **Each kind** (vacuum condensers, kettles) is counted alone too. An item of a plant is "tested" only when the method passes and its own kind has at least 80 % inside; "provisional" when only its kind has that, with two or more prices; else "without a price".

**Fired heaters:** the textbook formula and the quote formula of the repository, as they stand. Counted: a maker's price of a heater inside the printed limits of the formula, below 40 bar. Fewer than 5 prices from 2 sources: no verdict.

Nothing is changed after the run.

**After the run:** nothing was changed. The run is commit "first run of the frozen test". The columns with the other index and the table of changes were part of the script before the run.

## Limits

- Ten prices, but three projects and two years. The Geysers condensers are six of them and stainless throughout; the glycol plant has a carbon steel shell.
- The move over 45 years rests on one index and a stand-in for 1978 to 1980.
- The 1.32 for the overhead is deduced from round numbers, not printed. With the printed prices 2 of 10 are inside.
- The specification of the shells of the heat pump kettles is not printed; carbon steel was assumed.
- "Second reading" means that the same assistant read the page pictures after the text layer. A person still has to check.

## For a person

**Check these values:**

| # | Value | Where |
|---|---|---|
| 1 | 28,000 ft², 380,000 $ | [Geysers](https://www.osti.gov/servlets/purl/883325), PDF page 26 |
| 2 | 23,000 ft², 420,000 $; 26,000 ft², 554,700 $ | the same page |
| 3 | 58,000 ft², 750,000 $ | the same, PDF page 64 |
| 4 | 45,000 ft², 670,000 $; 53,800 ft², 1,119,000 $ | the same page |
| 5 | Full vacuum, 75 psi, 304L | the same, PDF pages 27 and 65 |
| 6 | Condenser 400, boilers 320 (thousand $) | [Raft River](https://www.osti.gov/servlets/purl/6058153), PDF page 23 |
| 7 | 56,996 ft² and 5,938 ft² | the same, PDF pages 43 and 51 |
| 8 | 5,736 and 3,160 ft²; 27,143 and 16,625 lb | [heat pump](https://www.osti.gov/servlets/purl/6261252), PDF page 82 |
| 9 | 72,893 and 67,560 $ | the same, PDF page 112 |
| 10 | 5.84 million Btu/h, 175,000 $ | [salt furnace](https://www.osti.gov/servlets/purl/5098961), PDF page 363 |

**Get by hand:** the award of the surface condenser of the University of Alaska Fairbanks power plant, 2015, with its area ([board papers](https://www.boarddocs.com/ak/alaska/Board.nsf/files/9WRKW97FFBFA/$file/SDA%20UAF%20Combined%20Heat%20and%20Power%20Plant%20June%202015.pdf)). Even better: **two or three budget quotes** from makers for a
carbon steel vacuum condenser and a kettle of about 1,000 m².

## For the maintainer to decide

**All six accepted by the maintainer, 2026-12-25** (passed on by the coordinator). The route is marked "failed" in the list of the five plants. A last search by buyer (state oil companies, US states) will look at these kinds too, together with all others.

1. **Mark the built-up price as "failed" for vacuum condensers and kettles?** Recommended: yes. It is then shown for ranking only, with the words "probably too low".
2. **Show the real prices per m² above beside it, for orientation?** Recommended: yes, never in a total.
3. **Fit a new level to these ten prices?** Recommended: no. Three old projects, and no other price would be left to test it.
4. **Stop the search in open documents for these two kinds?** Recommended: yes. Ask makers for budget quotes instead; one recent quote says more than ten old ones.
5. **Leave the accepted price of ordinary exchangers as it is?** Recommended: yes. One preheater of 1978 missed, but by the index as much as by the method.
6. **Fired heaters stay without a price?** Recommended: yes, and no further search now.
