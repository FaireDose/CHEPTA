# 2026-12-26-03: how other simulators and cost programs get their prices, and what CHEPTA should learn

Branch `claude/cost-other-simulators-c3a`. Research, one comparison script with its data, and documents. Nothing in the engine or the interface; no accepted rule or price changes.

## In short

- **Almost everybody uses the same few textbooks.** Seven open programs and tools with prices for general process equipment rest mainly on three books: Turton, Seider, and Towler and Sinnott. Two programs that agree are often one source.
- **Aspen is the exception:** it builds the price up from material, shop work and design. Its price data are its own and closed.
- **We found no published test of a program's prices, machine by machine, against real purchase prices.** What exists are single cases. In the best one, a real plant of 2013, the textbook prices of the machines were 44 % too low.
- **Outside the limits most programs still give a number,** some without a word. BioSTEAM and IDAES priced an exchanger of 27,270 m² as one unit, 24 times beyond the largest size of the formula, without a warning.
- **Our 17 machines beside them:** BioSTEAM is inside our range for 13 of 17, IDAES for 13 of 16, Turton's book for 11 of 15 (with the index those programs use). Outside are mainly compressors (theirs far lower) and the 35 bar pump (theirs higher).
- **The index alone moves a price by 15 to 42 %.** The programs' plant index rose much less than the prices of tanks and exchangers that we use.
- **What CHEPTA would do that no other program we looked at does:** a range measured on real prices, a label tested / provisional / rough, and a refusal outside the limits.
- **Not done:** NeqSim and OpenPyTEA were read but not run (see Limits).

## Decided on 2026-12-26

By the maintainer, passed on by the coordinator:

- CHEPTA gives **estimates only, calculated from the size** of each machine.
- **The search for more prices stops.**
- **Chile's import records are not used:** the lines give weight and value, but mostly no dimensions.
- Pull request 344 is merged.

## Part A: who does what

**How to read it.** "Code" = we read the program's code, at the version linked. "Maker" = the maker's public pages. "Second-hand" = somebody else's description. "Not found" = we looked and found nothing public.

### Where the prices come from

| Program | We read | 1. Source of the prices | 2. Year of the prices, and the index | 3. Size; pressure and material |
|---|---|---|---|---|
| **BioSTEAM** | code | Seider's book, 4th edition ([exchangers][b1]) | 2013, index 567. Moved by the plant index CEPCI; the program's [default is 567.5][b2], so prices are of 2017 until the user changes it; its [table ends in 2021][b3] | area, weight, power, flow and head. It [calculates the wall][b4] and so the weight; exchangers by a [pressure factor][b5]; a factor for material |
| **IDAES** | code | [Seider's book, 3rd edition][i1]. For power plants: [NETL's reference costs, partly from makers' quotes][i2] | [2006, index 500][i3]; [CEPCI to 2023][i4] | the same measures. **The user must give the wall; else it is [1.25 inch][i5] at any pressure** |
| **WaterTAP** | code | single figures from papers, for example [compressors][w1]; the exchanger is ["estimated from multiple sources"][w2] | each its own year, 1990 to 2020; the index of IDAES | mostly one price per unit of size, for example [1.9 $ per watt][w3] of a high-pressure pump |
| **NeqSim** (Equinor) | code | [Turton; motors and a second opinion from Towler and Sinnott and from Seider][n1]; some formulas [without a source][n2] | 2001, index 397; [810 for 2025, "approximate"][n3] | volume, area, power. Vessels by Turton's wall factor, a [step table][n4] for others |
| **OpenPyTEA** | code, in part | [431 formulas][o1]: 208 Seider, 94 Turton, 52 Towler and Sinnott, 46 Perry | 1987 to 2017; [CEPCI to 2024][o2] | vessels by weight of steel, the rest by area, power, flow. Pressure: not found in what we read |
| **COSTIQ** | its description, part of the code | [Turton, 96 kinds][q1] | 2001; CEPCI to 2024, "not yet checked against the primary source" | as in the book |
| **ProEcon** (small web tool, no licence) | its description only | [CAPCOST, 91 kinds][p1] | CEPCI | as in the book |
| **DWSIM** | code and maker | The open code holds [only a window that leads to the paid version][d1]. The maker's guide says ["sizing correlations (Guthrie, Towler, etc.)"][d2]. An add-in, [Capital Cost Estimator][d3], is sold apart | not found | not found |
| **FlowCost** (student tool for DWSIM) | its report | [Turton][d4], PDF text section 3.3 | 2001, CEPCI | as in the book |
| **CAPCOST** | second-hand; the author's page refused us | Turton's book: a survey of makers, May to September 2001 (also stated in [NeqSim's code][n3]) | 2001, index 397 | area, volume, power; factors for both |
| **Aspen Capital Cost Estimator / Process Economic Analyzer** (ICARUS) | maker, two reports by users | Built up: material, shop work, engineering, testing ([US laboratory NETL][a1], PDF page 7). The database comes from makers and engineering companies ([Aromada 2020][a2], section on purchase costs) | the maker's own price level, new with each version; version 12.1 stands at the first quarter of 2019 ([INL 2024][a3]) | a design of each machine, from its size, pressure and material. Default material: carbon steel (second-hand) |
| **HYSYS, Aspen Plus** | second-hand | They hand over to Aspen's estimator: first each unit is *mapped* to its machines (a column becomes column, condenser, drum, reboiler, pump), then *sized*, then priced | as above | the sizing can be checked before the price |
| **UniSim Design** | maker | No prices of its own found. It hands type, size and material to [Cleopatra Enterprise][u1] (PDF pages 3 to 4), a cost database | not found | the simulated size |
| **ProSimPlus** | maker | A textbook, [Chauvel's manual][s1] (PDF page 36), by two methods | not found in the public example | one method by the function, one by size, weight and pressure |
| **SuperPro Designer** | maker | ["Built-in cost model"][g1], source not named; or the user's price or power law | the model's own year; the CE index; an [inflation rate][g2] for years without one | one size per kind; factor for material. The usual default is stainless steel 316 |
| **CHEMCAD** | maker | It has costing; [source not named][c1] | not found | not found |
| **AVEVA PRO/II, AVEVA Process Simulation** | search excerpt only; the help page needs a browser | The user types the price "typically provided by the equipment vendor" | not found | none |
| **OpenPnID** | code | None from size. A parts catalogue: [one price per part, with date and supplier][x1]. Bills and quotes are in the [paid version][x2] | prices older than twelve months turn orange | none |
| **Scott Duncan's repositories** | code of two | P&ID and flow diagram generators: no prices. A third, a list of public datasets, was not read | – | – |

### What they do with the price

| Program | 4. Outside the limits | 5. Range shown? | 6. From machine to plant | 7. Equipment not simulated |
|---|---|---|---|---|
| **BioSTEAM** | warns for [vessels][b6] and [compressors][b7]; nothing for exchangers and motors. Large tanks are split into several | none on a price; the user can vary inputs | a [factor per kind][b8] or [one factor for all][b9] | ready models for cooling tower, boiler, chilled water, fire water |
| **IDAES** | silent: no size limit is checked in the textbook part | no | none in the textbook part ([only purchase][i6]); full plant accounts in the power plant part | power plant accounts |
| **WaterTAP** | not found | no | [one factor, 2.0][w4] | as percentages |
| **NeqSim** | [splits][n5] pumps and compressors into several machines; [cuts off][n6] vessels at the largest size; second opinions are [marked "extrapolated"][n7] | yes, by class: [−30 / +50 %][n8] for this kind. Taken from the class, not measured | Turton's module factors, +25 %, × 1.5 | says ["not costed, vendor quote required"][n9]; adds piping and others for offshore plants |
| **OpenPyTEA** | [refuses][o3] below the limit; splits into several above it | the user can run random variations | factors by type of plant | the user adds it |
| **COSTIQ** | [warns and goes on][q2] | no | module factors | the user's own quote, scaled |
| **FlowCost** | goes on by a power law, with a warning | no | module factors | not found |
| **Aspen** | not found | not found in public pages | designs piping, steel, foundations and work for each machine | library of utilities and buildings (second-hand) |
| **ProSimPlus** | not found | no | "assembled price" by factors per kind | the user's own formula |
| **SuperPro** | the user's model must cover the size; the built-in one: not found | no | [factor per machine][g2], other shares per section | ["unlisted" equipment as a share per section][g2]. **Auxiliaries cost [0 until the user types a price][g3]** |
| **CHEMCAD** | not found | in words: ["first-pass or comparison tool"][c1], not for budgets | not found | not found |
| **UniSim, AVEVA** | not found | not found | Cleopatra: quantities per machine | not found |

### Published tests against real prices

| Test | What was compared | Result |
|---|---|---|
| [Lemmens 2016][t1], CC BY, sections 4.1 to 4.3 | a real heat recovery plant of 375 kW, Belgium, 2013, against textbook prices (mostly Turton) | machines 1,843 against 3,280 €/kW: **−44 %**. The evaporator was 45 % of the estimate and 10 % of the real cost. Whole plant with Turton's factors: +23 %. With one factor for all, 4.16: +82 % |
| [INL 2024][a3], PDF page 31 and later | makers' quotes of end 2021 against Aspen 12.1 for a hydrogen plant | quotes about **52 % higher** than Aspen's early 2019 prices. The authors put it down to inflation. The plant index rose 13 % a year in 2019 to 2021 |
| [Aromada 2020][a2] | a capture plant priced with Aspen against another study with makers' prices | total 18.6 % apart, but the two lists differ in equipment and material. Weak evidence |
| [ProSim example][s1], PDF page 51 | ProSimPlus' two methods against each other, 11 machines | totals 22 % apart. **Single machines up to 12 times apart,** in both directions: a column 11,546 against 140,432 €, a drum 719,491 against 57,237 € |
| Feng and Rangaiah 2011, [Chemical Engineering][t2] | five programs against each other | behind a login, **not read.** It compares programs, not real prices |

- The two errors in the Lemmens case hide each other: machines too cheap, factors too high. The same happens in the ProSim example. **A good total proves nothing about the machines.**
- NeqSim compares itself with two other textbooks and [writes a remark][n10] beyond +50 or −30 %. COSTIQ repeats the worked examples of its book. Neither is a test on real prices.
- NETL gives its curves from ICARUS an accuracy of +50 / −30 % ([PDF page 8][a1]), without showing a test.

## Part B: our 17 machines beside them

The list was chosen and committed before anything was calculated (commit `1c9c7d5`).

**What was run:** BioSTEAM 2.56.2 and IDAES 2.14.0. **Both use Seider's book, two editions: one source, not two.** The third column is Turton's book by the formulas this repository already holds. It is the book behind NeqSim, CAPCOST and COSTIQ, but not a run of them.

Thousand dollars of 2025, one unit, purchased. **Bold: outside our range.** First number: by the plant index of those programs. Second: by the index of [COST_METHOD.md](../COST_METHOD.md), section 6. † = outside the formula's own size.

| Machine | Ours | Our range | Label | BioSTEAM: plant index / our index | IDAES | Turton's book |
|---|---|---|---|---|---|---|
| Pump, 575 m³/h, 5 bar | 32 | 13 to 52 | tested | 51 / **58** | **62** / **78** | 36 / 41 |
| Pump, 184 m³/h, 35 bar | 99 | 40 to 159 | provisional | **281** / **323** | **243** / **306** | 120 / 138 |
| Exchanger, 108 m², 3 bar | 63 | 25 to 101 | tested | 45 / 58 | 47 / 61 | 49 / 70 |
| Exchanger, 476 m², stainless tubes | 259 | 104 to 415 | tested | 338 / **435** | 360 / **471** | 179 / 252 |
| Exchanger, 1,160 m², 70 bar | 634 | 253 to 1,014 | provisional | 261 / 337 | 282 / 369 | **223** † / 315 † |
| Tray column, stainless, 3.3 m wide | 1,204 | 482 to 1,926 | provisional | 613 / 871 | 739 / 1,052 | 690 / 1,018 |
| Tray column, 1.4 m wide | 270 | 108 to 432 | provisional | 284 / 404 | 328 / **467** | 163 / 240 |
| Vacuum column, 8 m wide | 1,610 | 644 to 2,577 | provisional | 1,730 / 2,460 | 2,436 / **3,466** | **3,455** † / **5,094** † |
| Drum FLASH3, 165 m³, 69 bar | 3,635 | 1,403 to 9,422 | rough | 1,436 / 2,043 | 1,533 / 2,181 | 6,389 / 9,422 |
| Drum, stainless, 13 m³ | 115 | 46 to 184 | rough | 66 / 93 | 86 / 123 | 86 / 127 |
| Drum, 4.5 m³ | 27 | 11 to 43 | rough | 24 / 34 | 33 / **47** | 14 / 21 |
| Fired heater, 51 MW | 4,988 | 1,995 to 7,981 | provisional | 3,609 / 4,149 | 4,609 / 5,804 | 4,581 / 5,268 |
| Fired heater, 5.8 MW, alloy tubes | 1,777 | 711 to 2,843 | provisional | **656** / 754 | 1,468 / 1,848 | 1,382 / 1,590 |
| Compressor, 11.9 MW | 22,340 | 8,936 to 35,743 | provisional | **6,019** / **6,919** | **7,334** / 9,234 | **2,354** † / **2,706** † |
| Compressor, 1.1 MW | 3,616 | 1,446 to 5,785 | provisional | **1,248** / **1,435** | 1,634 / 2,057 | **503** / **578** |
| Motor, 1.2 MW | 143 | 57 to 229 | provisional | 82 / 95 | – | – |
| Stirred tank, stainless, 300 m³ | 679 | 272 to 1,086 | provisional | 591 / 840 | 412 / 587 | – |

| Inside our range | By the plant index | By our index | Theirs / ours, middle |
|---|---|---|---|
| BioSTEAM | 13 of 17 | 12 of 17 | 0.70; 0.90 |
| IDAES | 13 of 16 | 10 of 16 | 0.84; 1.13 |
| Turton's book | 11 of 15 | 12 of 15 | 0.64; 0.85 |

### Where they are far apart, and why

- **Large compressor, 11.9 MW: theirs 2.4 to 9.2 million, ours 22.3.** Ours is the middle of four machines; one of them is known from three bids. Behind the rule stand three bids, two makers' quotes and one estimate. The machine is inside Seider's size range, so the textbook is simply low here. Turton's formula ends at 3 MW and even falls behind.
- **Compressor of 1.1 MW: theirs 0.5 to 2.1 million, ours 3.6.** Ours rests on makers' quotes in US reports for process gas compressors.
- **35 bar pump: Seider 0.24 to 0.32 million, ours 0.10.** Seider multiplies by a high factor for several stages and adds the motor. Ours comes from real feed pump prices. Turton agrees with ours.
- **Large ordinary pump: Seider 1.6 to 2.4 times ours.** Part of it is the motor, which his price holds; the price lists behind ours mostly do not say.
- **Exchanger at 70 bar: theirs about half of ours.** The customs records said the opposite: ours may be too low ([decision 2026-12-26-02](2026-12-26-02-customs-and-comparison.md)). So the textbooks are no help for high pressure.
- **Drum FLASH3: from 1.4 to 9.4 million.** BioSTEAM uses an older, weaker steel and gets 328 t; our wall formula gives 200 t. Turton's 9.4 million is not independent: it is one of the two figures from which our rough number was made. The drum stays rough.
- **Vacuum column: Seider 1.7 to 3.5 million, Turton more, ours 1.6.** Seider's wall has no stiffening rings (41 mm); ours has a ring every 3 m. Turton's trays end at about 4 m width.
- **Small heater with alloy tubes:** BioSTEAM has no factor for the material, so it is the lowest.
- **BioSTEAM and IDAES differ by up to a factor of 2.2** on the same machine from the same book, by edition and by what each program leaves out. The largest gap is the heater with alloy tubes (15 machines; the stirred tank not counted, IDAES has no mixer).

**What the comparison is worth.** An agreement with a textbook is no proof, and a disagreement no error. Our own tests showed that Turton's formulas pass for pumps and fail for vessels and compressors ([decision 2026-12-25-01](2026-12-25-01-published-formulas.md)). No price of ours changes because of this table.

### The index

From 2013 to 2025 the plant index rose by 1.43. By the US statistics we use, prices of tanks rose 1.42 times more than that, of exchangers 1.29 times, of machines 1.15 times. The plant index also holds wages, engineering and buildings. So a textbook price brought to today by the plant index comes out lower than by the price of the goods themselves.

The value of 2025 for the plant index, 810, is the one NeqSim prints and calls approximate.

## Part C: what CHEPTA should learn

The four steps: (1) a price for each machine, (2) the whole plant, (3) a general block for what is not simulated, (4) the cost table on the screen.

| # | Lesson | What it changes |
|---|---|---|
| 1 | **Refuse outside the limits, and say which limit.** Most others go on, some in silence. Splitting into several units, as NeqSim and OpenPyTEA do, is fair only for goods bought that way | Step 1: refuse. Exchangers may be split into shells, as our rule already does, and the table then says "3 shells of 380 m²". Never a compressor or a drum |
| 2 | **Say what the range rests on.** NeqSim takes −30 / +50 % from a class; others show none | Step 1: the range and label come from our own tests: "24 of 24 real prices inside". Rough stays rough |
| 3 | **First the list of machines and sizes, then the prices.** Aspen turns each unit into its machines and lets the user check them. An exchanger wrong by 2 in area is wrong by about 2 in price | Steps 1 and 4: the user sees and can change size, pressure, material and spares before any price. Material is asked, never assumed in silence. No hidden default such as the 1.25 inch wall |
| 4 | **Missing is never zero.** SuperPro counts auxiliaries as 0 until a price is typed; NeqSim writes "vendor quote required", which is better | Steps 2 and 4: "missing" in the table, and the total reads "at least" |
| 5 | **A total that fits proves nothing.** Machines 12 times apart gave totals 22 % apart | Step 2: test machines and plant factors apart. Show both routes, and how much of the total is tested, provisional and rough |
| 6 | **Show year, index and what the price includes.** The index moves a price by 15 to 42 %, a motor or trays can do as much | Steps 1 and 4: every price carries its base year, its index and "with motor", "with trays". The user can choose the year. Our indexes stay |
| 7 | **The user's own price wins, with its year.** SuperPro, DWSIM, COSTIQ and AVEVA all allow it | Steps 1 and 4: one field for a quote and its year. It is moved to today and marked "user" |
| 8 | **Say what is not simulated.** SuperPro adds "unlisted" equipment as a share per section; BioSTEAM has models for cooling tower and boiler | Step 3: the accepted cost block, as its own visible line with its percentage, never mixed into the machines |

**What CHEPTA would do that the others do not:** ranges measured on real prices, a label for each price, a refusal outside the limits, and a total split by how good its parts are. We found none of the four in any program above, except OpenPyTEA's refusal of sizes that are too small.

**Not recommended:** taking over Seider's or Towler and Sinnott's formulas. They would add no real prices, Seider misses the compressors by a factor of about 2 to 4, and their rights would have to be cleared first.

## Limits

- **NeqSim and OpenPyTEA were not run.** The safety check of this session refused the installation of the two packages, so they were only read. No way around it was tried. Turton's book stands in for NeqSim's base prices.
- **ProEcon and COSTIQ** were judged from their descriptions and a small part of the code. One of Scott Duncan's repositories (a list of datasets) was not opened: access was refused.
- **Closed programs:** public pages only. Manuals of Aspen that lie on sharing sites were not opened. What is marked second-hand comes from search excerpts and must not be quoted further.
- **Sites that refused us:** the CAPCOST author's page, two theses with comparisons of cost programs (Florida Tech, Louisiana State), Chemical Engineering magazine (login), AVEVA's help pages.
- **"No published test" means we found none** with about ten searches. One may exist.
- **Our settings for the runs:** floating head exchangers; pump liquid as water; IDAES gets BioSTEAM's wall, because it calculates none; BioSTEAM's own mixing power for the stirred tank.

## For the maintainer to decide

**Accepted by the maintainer, 2026-12-26:** all five as recommended.

1. **Accept the eight points as the frame for step 1?** Recommended: yes.
2. **Show Turton's value beside our price as a second opinion,** where the book has the machine and the size is inside its limits, with a remark when it is far off? Recommended: yes, in the details only, marked "textbook, not a price". It needs no new formula.
3. **Keep our indexes instead of the plant index?** Recommended: yes, and show the index at each price.
4. **Leave the compressor prices as they are,** though both textbooks are about 2 to 9 times lower? Recommended: yes, ours rest on bids and quotes.
5. **Should NeqSim and OpenPyTEA be run later?** Recommended: no. They bring no new book except Towler and Sinnott, and no real prices.

## Checks

- `python3 validation/python/other_programs.py` rebuilds the table of part B from the saved files and stops if they differ (standard library, under a second). `test/other-programs.test.js` checks the prices, both ways to 2025 and the counts.
- `validation/python/other_programs_run.py` runs the two programs again; it needs them installed and is not part of the checks.
- Data in `validation/data/cost/`: `other-programs-machines.json`, `other-programs-runs.json`, `other-programs-comparison.json`. All kind E: comparison only, no price record.
- By hand, three to look at: the two tables of [Lemmens][t1] (Tables 4 and 5), the table on PDF page 51 of the [ProSim example][s1], and one line of code, [IDAES' 1.25 inch][i5].

[b1]: https://github.com/BioSTEAMDevelopmentGroup/biosteam/blob/dc482ff78f99b8e3aac774283d55ecacadf03e63/biosteam/units/heat_exchange.py#L42
[b2]: https://github.com/BioSTEAMDevelopmentGroup/biosteam/blob/dc482ff78f99b8e3aac774283d55ecacadf03e63/biosteam/__init__.py#L19
[b3]: https://github.com/BioSTEAMDevelopmentGroup/biosteam/blob/dc482ff78f99b8e3aac774283d55ecacadf03e63/biosteam/units/design_tools/cost_index.py#L59
[b4]: https://github.com/BioSTEAMDevelopmentGroup/biosteam/blob/dc482ff78f99b8e3aac774283d55ecacadf03e63/biosteam/units/design_tools/column_design.py#L153
[b5]: https://github.com/BioSTEAMDevelopmentGroup/biosteam/blob/dc482ff78f99b8e3aac774283d55ecacadf03e63/biosteam/units/heat_exchange.py#L229
[b6]: https://github.com/BioSTEAMDevelopmentGroup/biosteam/blob/dc482ff78f99b8e3aac774283d55ecacadf03e63/biosteam/units/design_tools/pressure_vessel.py#L109
[b7]: https://github.com/BioSTEAMDevelopmentGroup/biosteam/blob/dc482ff78f99b8e3aac774283d55ecacadf03e63/biosteam/units/compressor.py#L284
[b8]: https://github.com/BioSTEAMDevelopmentGroup/biosteam/blob/dc482ff78f99b8e3aac774283d55ecacadf03e63/biosteam/units/heat_exchange.py#L102
[b9]: https://github.com/BioSTEAMDevelopmentGroup/biosteam/blob/dc482ff78f99b8e3aac774283d55ecacadf03e63/biosteam/_tea.py#L129
[i1]: https://github.com/IDAES/idaes-pse/blob/cb3d4bfabd9047f49e742540fd2312ad81759e62/idaes/models/costing/SSLW.py#L14
[i2]: https://github.com/IDAES/idaes-pse/blob/cb3d4bfabd9047f49e742540fd2312ad81759e62/idaes/models/costing/QGESS.py#L1809
[i3]: https://github.com/IDAES/idaes-pse/blob/cb3d4bfabd9047f49e742540fd2312ad81759e62/idaes/core/base/costing_base.py#L65
[i4]: https://github.com/IDAES/idaes-pse/blob/cb3d4bfabd9047f49e742540fd2312ad81759e62/idaes/core/base/costing_base.py#L100
[i5]: https://github.com/IDAES/idaes-pse/blob/cb3d4bfabd9047f49e742540fd2312ad81759e62/idaes/models/costing/SSLW.py#L513
[i6]: https://github.com/IDAES/idaes-pse/blob/cb3d4bfabd9047f49e742540fd2312ad81759e62/idaes/models/costing/SSLW.py#L22
[w1]: https://github.com/watertap-org/watertap/blob/091dccdf090cb065f4ef68f3d478bd65647fadcf/watertap/costing/unit_models/compressor.py#L20
[w2]: https://github.com/watertap-org/watertap/blob/091dccdf090cb065f4ef68f3d478bd65647fadcf/watertap/costing/unit_models/heat_exchanger.py#L25
[w3]: https://github.com/watertap-org/watertap/blob/091dccdf090cb065f4ef68f3d478bd65647fadcf/watertap/costing/unit_models/pump.py#L55
[w4]: https://github.com/watertap-org/watertap/blob/091dccdf090cb065f4ef68f3d478bd65647fadcf/watertap/costing/watertap_costing_package.py#L1013
[n1]: https://github.com/equinor/neqsim/blob/fbc7a4822a50cdc60c2e1135e53bf516b171abac/src/main/java/neqsim/process/costestimation/equipmentlist/EquipmentCostBenchmark.java#L14
[n2]: https://github.com/equinor/neqsim/blob/fbc7a4822a50cdc60c2e1135e53bf516b171abac/src/main/java/neqsim/process/costestimation/compressor/CompressorCostEstimate.java#L257
[n3]: https://github.com/equinor/neqsim/blob/fbc7a4822a50cdc60c2e1135e53bf516b171abac/src/main/java/neqsim/process/costestimation/CostEstimationCalculator.java#L40-L77
[n4]: https://github.com/equinor/neqsim/blob/fbc7a4822a50cdc60c2e1135e53bf516b171abac/src/main/java/neqsim/process/costestimation/CostEstimationCalculator.java#L190
[n5]: https://github.com/equinor/neqsim/blob/fbc7a4822a50cdc60c2e1135e53bf516b171abac/src/main/java/neqsim/process/costestimation/CostEstimationCalculator.java#L234
[n6]: https://github.com/equinor/neqsim/blob/fbc7a4822a50cdc60c2e1135e53bf516b171abac/src/main/java/neqsim/process/costestimation/CostEstimationCalculator.java#L363
[n7]: https://github.com/equinor/neqsim/blob/fbc7a4822a50cdc60c2e1135e53bf516b171abac/src/main/java/neqsim/process/costestimation/equipmentlist/EquipmentCostBenchmark.java#L29
[n8]: https://github.com/equinor/neqsim/blob/fbc7a4822a50cdc60c2e1135e53bf516b171abac/src/main/java/neqsim/process/costestimation/EstimateClass.java#L25
[n9]: https://github.com/equinor/neqsim/blob/fbc7a4822a50cdc60c2e1135e53bf516b171abac/src/main/java/neqsim/process/costestimation/equipmentlist/EquipmentList.java#L2420
[n10]: https://github.com/equinor/neqsim/blob/fbc7a4822a50cdc60c2e1135e53bf516b171abac/src/main/java/neqsim/process/costestimation/equipmentlist/EquipmentList.java#L2620
[o1]: https://github.com/pbtamarona/OpenPyTEA/blob/13c97548af0567585772d0d7ac0b50a29be511ad/src/openpytea/data/cost_correlations.csv
[o2]: https://github.com/pbtamarona/OpenPyTEA/blob/13c97548af0567585772d0d7ac0b50a29be511ad/src/openpytea/data/cepci_values.csv#L36
[o3]: https://github.com/pbtamarona/OpenPyTEA/blob/13c97548af0567585772d0d7ac0b50a29be511ad/src/openpytea/equipment.py#L795-L816
[q1]: https://github.com/lara-montano/COSTIQ/blob/d05f5d3a157fdc3091a2b1fa55af4afd164b14c7/README.md
[q2]: https://github.com/lara-montano/COSTIQ/blob/d05f5d3a157fdc3091a2b1fa55af4afd164b14c7/costiq/engine.py#L75
[p1]: https://github.com/ushcodex/proecon-web/blob/41278439b73b3982d12500d6906300f78b68d2f3/README.md
[d1]: https://github.com/DanWBR/dwsim/blob/1abf72d1b6b41d3e9a8cc770d3cc4e8fc76e5766/DWSIM.ProFeatures/FormCosting.Designer.cs#L72
[d2]: https://dwsim.org/tutorials/en/features/tea-techno-economic-analysis.html
[d3]: https://danwbr.gumroad.com
[d4]: https://static.fossee.in/fossee/reports-2026/Fellowship-2026/DWSIM/Divyansh%20Sharma.pdf
[a1]: https://www.osti.gov/servlets/purl/797810
[a2]: https://www.mdpi.com/1996-1073/13/23/6315
[a3]: https://www.osti.gov/pages/servlets/purl/2371551
[u1]: https://cleopatraenterprise.com/wp-content/uploads/2023/05/improved-process-design-evaluation-through-enhanced-cost-analysis-integration.pdf
[s1]: https://www.prosim.net/wp-content/uploads/2019/12/PSPS_EX_EN-HDA-Toluene-Process-Cost.pdf
[g1]: https://docs.intelligen.com/spd/SPDWebHelp/Bk7/Chapter6/Equipment_Data_Dialog_Purchase_Cost_Tab.htm
[g2]: https://docs.intelligen.com/spd/SPDWebHelp/Bk7/Chapter9/Total_Capital_Investment.htm
[g3]: https://docs.intelligen.com/spd/SPDWebHelp/Bk7/Chapter6/Auxiliary_Equipment_Properties_Dialog_Purchase_Cost_tab.htm
[c1]: https://datacor.com/products/chemcad
[x1]: https://github.com/openpnid/openpnid/blob/3f7f0ab0e664df195a208bae4a8b3bababb794ed/openpnid/help/en/25-parts.md?plain=1#L50
[x2]: https://github.com/openpnid/openpnid/blob/3f7f0ab0e664df195a208bae4a8b3bababb794ed/openpnid/parts_costing.py#L1
[t1]: https://repository.uantwerpen.be/docman/irua/8e122b/134877.pdf
[t2]: https://www.chemengonline.com/evaluating-capital-cost-estimation-programs-3/
