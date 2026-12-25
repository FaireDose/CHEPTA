# 2026-12-25-04: prices for compressors, crushers, conveyors and small gas boilers

Branch `claude/cost-compressors-crushers-c2g`. Records, scripts and documents only, nothing in `src/` except licence lines.

## Part 1: written before the test

Committed before the script was run on any real price. Later changes are listed in Part 2.

### The pass rule

- A shown price of 100 means a real price from 40 to 160: calculated over real, less one, from −37.5 % to +150 %.
- **A kind passes when at least 8 of 10 real prices are inside,** with at least five prices from two sources. Five or more from one source: "passes, one
  source". Fewer than five: "too few to judge", with the numbers shown.
- Also reported: the share within ±30 % and the median error without its sign. Nothing is fitted.

### Which formula, chosen without looking at an error

| Kind | Chosen formula | Shown beside it |
|---|---|---|
| Lubricated screw compressors, packaged, electric, 10 to 5,000 cfm | US Department of Energy (DOE) 2016, Eq. 18 (fixed speed) and 19 (variable speed): made for the US level | the European study of 2014 it was scaled from |
| Oil-free, 13.5 to 360 kW | European study of 2017, Eq. 7: a price to the end customer, and DOE itself draws no conclusion on its own oil-free prices | DOE, Eq. 20 |
| Small piston compressors, 5 to 100 cfm | DOE, Eq. 22 | – |
| Belt conveyors, 18 to 36 in, 10 to 100 ft | Bureau of Mines IC 9170, as in decision 2026-12-25-03 | – |
| Impact crushers | Bureau of Mines IC 9143: the 20 % of the crushing section that it prints for the primary crushers, 16 hours a day | – |
| Gas hot-water boilers, 300 to 5,800 kBtu/h (condensing: to 2,000) | DOE 2016, the lines of Figures 5.5.1 and 5.5.2 | – |

By real prices of others (docs/COST_METHOD.md, steps 5 to 7): plant air compressors, reciprocating gas compressors, centrifugal compressors, filter presses, motors, and the Army's
trailer-mounted compressors against real orders.

### Settings

- **Efficiency: d = 0,** the average machine of the market in both documents. (The coordinator's look had used DOE's level EL 2.)
- **DOE's compressor price is what the maker's first customer pays.** The document names the way to the end customer (distributor, sales tax) but prints no number; its chapter 6 is on a site
  that refuses downloads. Nothing is added, so it should read somewhat low.
- **For boilers DOE prints the number:** 1.39 for the wholesaler. The contractor's 1.52 and the sales tax are left out, because a purchased price is wanted.
- **The factor 1.5 for variable speed** in the European study of 2014 belongs to the whole price, not to the last term as printed: its own table says 27,321 € for 120 l/s; on the whole it gives
  27,424, as printed 25,574.
- **Flow from motor power** where a contract prints only the power: 4.7 cfm per hp, the median of four printed pairs; piston machines 3.14, the only printed pair.
- **Army book:** the compared value is the list price less the book's own 7.5 % discount, **without tax and freight.** They are list prices, not contracts. All its rows are one source; for filter presses
  its two makers count as two. A row with a hopper, feeder, bin, screen or chassis with other machines is not a single machine. Rows without a named maker are not used.
- **Contracts count only when the number of units is printed,** in the text or in a quantity field. The others are shown, not counted.
- **Money:** BLS series WPU114; prices in euros by Eurostat C2813, then 1.13 $/€. A price of 2026 is not moved.
- Sizes outside a formula's printed limits are not counted.

### What was known before

All prices were read while they were collected. The coordinator had compared the DOE and European formulas with Ukrainian contracts, and the conveyor formula with 17 Army rows: all Army conveyors inside the
limits are marked `known_before`. For five reciprocating gas compressors the prices in money of 2025 had been worked out by hand and looked close to each other: marked as well.
**Never compared with anything:** all others.

## Part 2: the runs, in their order

1. **First run** on everything (commit `3108030` holds the rule, the prices and the script as they were).
2. **One wrong record corrected, my own.** NETL's 3,160 kW for the refinery compressor belongs to the case with 90 % capture (6,991,000 $), not 99 % (7,402,000 $). It is in no verdict; nothing changed.
3. **Added later, in no verdict:** the worked examples, the geared CO₂ compressor beside an older formula, the boilers that are not condensing, the conveyors without the Army book.

No formula, setting or limit was changed after the first run. Two choices turned out badly and were left as they are: the European formula for oil-free compressors, and DOE's for boilers.

## Part 3: the result

### Summary

- **Ordinary air compressors have a price now.** Real contracts predict each other within 30 %, 6 of 6. The DOE formula passes too, narrowly, and always reads low.
- **Large piston compressors for process gas:** three independent quotes from 1.7 to 2.7 MW agree within 26 %. Too few for a verdict, but a good provisional route.
- **Belt conveyors and plate filter presses pass,** mostly on the Army's list prices.
- **Crushers and screens have only list prices of one book.** The one formula that can be compared hits both crushers inside its limits, 70 % too high.
- **Not passed:** small piston compressors (7 of 9, one short), small gas boilers, electric motors. **Bad:** oil-free compressors by the chosen formula.
- **The Army book reads about 1.5 times higher than real orders,** where both exist (trailer compressors, 5 orders). Keep that in mind for conveyors, crushers and filter presses.

### Compressors

| Kind | Route | Inside ±60 % | Within ±30 % | Median error | Calculated over real | Prices, sources | Verdict |
|---|---|---|---|---|---|---|---|
| Air, screw, lubricated, 7.5 to 30 kW | **real prices** | **6 of 6** | 6 | 20 % | 1.04 | 6, 6 | **passes** |
| the same | DOE formula | 5 of 6 | 2 | 32 % | 0.68 | 6, 6 | **passes,** narrowly |
| the same (beside) | European formula | 0 of 6 | 0 | 56 % | 0.43 | 6, 6 | does not pass |
| Air, oil-free, 15 and 160 kW | European formula | 0 of 2 | 0 | 59 % | 0.38 | 2, 2 | too few to judge, and bad |
| the same (beside) | DOE formula | 2 of 2 | 1 | 57 % | 1.16 | 2, 2 | too few to judge |
| Air, small piston, 2 to 11 kW | DOE formula | 7 of 9 | 5 | 17 % | 0.78 | 9, 2 | **does not pass** (78 %) |
| Process gas, reciprocating, 1.7 to 2.7 MW (known before) | real prices | 3 of 3 | 3 | 22 % | 0.98 | 3, 3 | too few to judge |
| Centrifugal, air and gas, 3 to 4.7 MW | real prices | 1 of 2 | 0 | 80 % | 0.91 | 2, 2 | too few to judge |
| Trailer-mounted, diesel, 185 and 250 cfm | Army list prices | 5 of 5 | 1 | 59 % | 1.52 | 5, 4 (one city in two years) | **passes;** not for a process plant |

**Shown, in no verdict**

- **66 more federal contracts for screw compressors that do not print the number of units.** By the real prices 54 of 61 are inside (89 %), median 25 %; by the DOE formula 43 of 66 (65 %), median 26 %. Some are surely for two or
  more machines.
- **13 Ukrainian contracts** (a price level of its own): DOE formula 8 inside, 2.2 times too high; European formula 9 of 11, 1.4 times too high. The coordinator had about 1.9 times for both, with another efficiency level.
- Why the DOE formula is low: it is the maker's price to the first customer. The distributor's share, which DOE knows and does not print, is missing. No correction was made.
- **Geared CO₂ compressor,** 3.2 MW to 153 bar, with drying: 11.1 M$ of 2025, one quote. The older formula for 245 to 345 bar, without driver, gives 71 % less.

### Conveyors, crushers, filter presses, boilers, motors

| Kind | Route | Inside ±60 % | Within ±30 % | Median error | Calculated over real | Prices, sources | Verdict |
|---|---|---|---|---|---|---|---|
| Belt conveyors, 24 to 36 in, 50 to 100 ft | Bureau of Mines formula | **18 of 20** | 16 | 19 % | 0.92 | 20, 3 (17 are Army list prices, known before) | **passes** |
| Filter presses, plate type, 25 to 270 ft³ of cake | real prices (list) | **8 of 8** | 6 | 16 % | 1.03 | 8, 2 makers in one book | **passes** |
| Impact crushers, 600 and 1,100 short tons per hour | Bureau of Mines, 20 % of the section | 2 of 2 | 0 | 71 % | 1.71 | 2, 1 | too few to judge |
| Gas hot-water boilers, 180 to 620 kW | DOE formula | 3 of 5 | 0 | 74 % | 0.69 | 5, 3 | **does not pass** |
| Electric motors, 10 to 125 hp | real prices | 6 of 10 | 3 | 53 % | 1.20 | 10, 2 | **does not pass** |

- **Conveyors without the Army book:** 3 of 3, median 28 %, as in decision 2026-12-25-03. So nothing here is a blind test; the 17 rows show that the formula follows width and length well.
- **Boilers:** the three ordinary ones are inside (+121, +74, −36 %). The two condensing ones cost 4 times the formula. Their contract texts break off in the middle of a word, so more than the boiler may be in
  the price. They were not taken out.
- **Motors:** the city's motors and the state's catalogue prices differ too much for the same power (speed, enclosure).

### Crushers and screens: list prices only

Army book, list price less 7.5 %, moved to 2025, without tax and freight. Nothing tests them.

| Machine | Capacity | 2025 $ |
|---|---|---|
| Impact crusher, single, electric | 600 short tons/h, 300 hp | 556,000 |
| | 1,100 short tons/h, 400 hp | 818,000 |
| | 2,100 short tons/h, 800 hp | 1,234,000 |
| Cone crusher plant with hopper and conveyor, on a trailer | 385 short tons/h, 215 hp | 773,000 |
| | 460 short tons/h, 315 hp | 958,000 |
| Jaw crusher plant with grizzly feeder and chassis | 165 short tons/h, 175 hp | 914,000 |
| Screening plant, three decks 6 × 16 ft, with hopper and conveyors | – | 344,000 |
| the same, 6 × 20 ft | – | 407,000 |
| Belt feeder | 15 hp | 41,000 |

One signed contract for a mobile jaw crusher with three screens was found (US, 2011, 390,684 $); it prints no size.

## Part 4: the best route for each kind now

| Equipment | Best route now | Error of that route | Limits | Still missing |
|---|---|---|---|---|
| Air compressors, screw, lubricated, electric | **real prices** | 20 % | tested 7.5 to 30 kW; to 520 kW on two prices of one report (their type is not printed); 7 to 9 bar | contracts above 40 hp that print the number |
| the same, variable speed | **real prices;** DOE formula beside it | 20 %; 32 % | 10 to 5,000 cfm | the distributor's share |
| Air compressors, oil-free | **none;** DOE formula shown, not in a total | 2 of 2 | 10 to 5,000 cfm | three contracts |
| Air compressors, small piston | **none:** 7 of 9 | 17 % | 5 to 100 cfm | – |
| Reciprocating compressors, process gas and CO₂ | **real prices, provisional** | 22 % | about 0.5 to 3 MW | two more quotes; hydrogen; the effect of pressure |
| Centrifugal compressors | **none** | 1 of 2 | – | quotes with gas, pressure and flow |
| Geared CO₂ compressors | **one quote** | not testable | 1.6 to 6.3 MW, to 153 bar, with drying | four quotes |
| Belt conveyors, short | **formula** | 19 % | 18 to 36 in, 10 to 100 ft | real contracts; wider and longer belts |
| Filter presses, plate type | **real prices** (list) | 16 % | 12 to 540 ft³ of cake (0.35 to 15 m³) | a contract |
| Impact crushers, cone and jaw plants, screening plants, belt feeders | **one list price each** | not testable | within a factor of 2 of the table above | any contract with a size |
| Small gas hot-water boilers | **none** | 3 of 5 | – | contracts with the whole text |
| Steam boilers for gas and oil | **none** | – | – | everything |
| Electric motors | **none** | 6 of 10 | – | speed and enclosure in the records |
| Fans | **none** | – | – | DOE prints prices for two diameters of one type only |

## Part 5: what a compressor of 100 kW and one of 1 MW cost

All prices in dollars of 2025, for one machine, purchased, without installation.

### 100 kW: a packaged screw compressor for plant air, 8 bar

1. Take the three real prices nearest in power, moved to 2025 (WPU114): 50,022 $ at 111.85 kW (Humbird 2011, 28,000 $ of 2010 × 358.370/200.600); 30,079 $ at 29.83 kW (City of Austin 2020, 21,070 $ × 358.370/251.033);
   43,156 $ at 29.83 kW (US Department of Commerce 2023, 39,500 $ × 358.370/328.008).
2. The exponent of the eight prices is 0.753. Move each to 100 kW: 50,022 × (100/111.85)^0.753 = 45,980; 30,079 × (100/29.83)^0.753 = 74,790; 43,156 × (100/29.83)^0.753 = 107,310.
3. Cube root of the product: **71,700 $.** By the target of ±60 % the real price should lie between 28,700 and 114,800 $.

**Check by the DOE formula:** 100 kW / 0.7457 × 4.7 = 630 cfm. e = −0.00928 × ln(0.472 × 630)² + 0.139 × ln(0.472 × 630) + 0.271 = 0.762. P = 0.820 × [(4.72 × 630 + 2,500) + (136.88 × 630 + 10,000) × 0.762³]
= 39,400 $ of 2015; × 358.370/225.817 = **62,500 $,** and it should read low. **Check by contracts without a printed number:** 75 kW, 46,400 and 47,600 $ (2026); 150 hp (112 kW), 75,400 $ (2014, moved).

### 1 MW: a reciprocating compressor for process gas

1. The three nearest: 3,039,000 $ at 784 kW (hydrogen, Dutta 2015); 4,574,000 $ at 1,720 kW (CO₂ to 152 bar with drying, NETL); 4,148,000 $ at 1,838 kW (CO₂ to 105 bar, Red Trail 2017).
2. The exponent of the five prices is 0.363. Moved to 1,000 kW: 3,320,000; 3,757,000; 3,326,000 $.
3. Cube root of the product: **3.46 M$,** provisional; by the target between 1.4 and 5.5 M$. The exponent is low because the smallest one, a hydrogen recycle machine of 109 kW, is expensive for its power.

**The same 1 MW for plant air costs about a tenth:** 403,000 $ by the air prices, or 455,000 $: two contracts of 40 hp are equally near, and the method takes
the first by name. That is at the very edge (twice the largest machine), so only an order of size. It shows why air and process gas must never be mixed.

## Part 6: rights (not legal advice)

- **US Government works** (DOE, Army, Bureau of Mines): no copyright in the US ([17 USC 105](https://www.copyright.gov/title17/92chap1.html)). The Army book says "Approved for public release. Distribution is unlimited." DOE's boiler document
  was opened as a copy on a third party's site; the original is in DOE's docket.
- **European study of 2017:** "Reproduction is authorised provided the source is acknowledged." **Study of 2014:** prints no permission; only its two formulas and single numbers are used.
- **City of Austin:** data "offered free and without restriction", "in the public domain" unless noted. **Baton Rouge and Delaware:** licence field "Public Domain". **USAspending:** as before.
- **NETL's report:** single facts only. No supplier or person is recorded. No DACE data, no new formula from the Turton textbook.
- **The DOE and the 2014 European formula are one source,** and are recorded so.

## Part 7: for the maintainer to decide

**All seven accepted by the maintainer, 2026-12-25** ("ok with all recommendations", with the merge of pull request 329; passed on by the coordinator). Point 2 was changed the same day: the
missing DOE document was found, and the formula may now set a price at the US level where no real price of similar size exists
([decision 2026-12-25-07](2026-12-25-07-textbook-formulas.md), Part 2).

1. **Air compressors by real prices,** 4 to 60 kW, and to 520 kW marked provisional? Recommended: yes.
2. **The DOE formula** only beside it, as a second number that reads low, never corrected by a factor? Recommended: yes.
3. **Reciprocating compressors for process gas by real prices,** provisional, 0.5 to 3 MW, though they have 3 judged prices and the rule asks for 5? Recommended: yes.
4. **Short belt conveyors:** from provisional to accepted? Recommended: yes, with a note that most of the evidence is list prices.
5. **Plate filter presses** by the Army's list prices? Recommended: yes, marked "list price".
6. **Crushers and screening plants by one list price each,** within a factor of 2 in size, marked "list price, probably high", in the total? Recommended: yes; without it they stay empty.
7. **Refuse** the oil-free, small piston and gas boiler formulas, and motors? Recommended: yes.

### Documents a person could download by hand

| Document | Why | Link |
|---|---|---|
| DOE, Technical Support Document for the compressor rule, chapters 5 and 6 | the distributor's share between the maker's price and the customer: it would complete the one formula that passed. **The most useful one** | in the docket [EERE-2013-BT-STD-0040](https://www.regulations.gov/docket/EERE-2013-BT-STD-0040); the exact file could not be opened from here |
| DOE, Technical Support Document for packaged boilers, final rule | the original of the copy used here, with the steam boilers | docket [EERE-2013-BT-STD-0030](https://www.regulations.gov/docket/EERE-2013-BT-STD-0030) |

## For a person to check against the source

| # | Value | Where |
|---|---|---|
| 1 | 0.820 × [(4.72 V + 2,500) + (136.88 V + 10,000) e³]; 62,159 $ at 1,000 cfm, EL 3 | [DOE 2016](https://www.energy.gov/sites/prod/files/2016/04/f30/Compressors%20ECS%20NOPR.pdf), PDF pages 138 and 139 |
| 2 | e = −0.00928 ln² + 0.139 ln + 0.271, and d = 0 at EL 3 | the same, PDF pages 118 and 119 |
| 3 | The factor 1.5 for variable speed: 27,321 € at 120 l/s, d = 0 | [EU 2014](https://www.eco-compressors.eu/downloads/FINAL_REPORT_Lot31_Task6-7-8%2020140603.pdf), PDF pages 41 and 42 |
| 4 | 42,140 $ for 2 machines of 40 hp, order CT220020091801199 | [City of Austin](https://datahub.austintexas.gov/d/3ebq-e9iz) |
| 5 | 39,500 $ for one BSD 40T | [contract](https://www.usaspending.gov/award/CONT_AWD_1305M323PNFFP0403_1330_-NONE-_-NONE-) |
| 6 | 64,310 $ for three machines of 30 hp | [contract](https://www.usaspending.gov/award/CONT_AWD_HHSN292201500008P_7529_-NONE-_-NONE-) |
| 7 | CO₂ compression and drying: 3,053 k$ (ethanol), 6,991 k$ (refinery, 90 %); the quote with 1.72 MW | [NETL](https://www.osti.gov/servlets/purl/2007619), PDF pages 76, 109, 47 |
| 8 | Boiler lines 8.2005 x + 4,727.5 and 14.229 x + 4,907.5; markup 1.39 | [DOE boilers](https://mercatus.org/media/47346/download), Figures 5.5.1 and 5.5.2; Table 6.8.1 |
| 9 | Impact crushers S30TS009, 010, 011: 362,710, 537,408, 816,103 $ | [Army book](https://www.nww.usace.army.mil/Portals/28/EP_1110-1-8_Vol_01.pdf), PDF page 221 |
| 10 | Filter presses H13DC001 to 004 and H13EV001 to 005 | the same, PDF pages 123 and 124 |

No person has checked a value yet. **Second reading:** all 56 contract and order prices and the 66 without a number were read again from the portals by their record number: no difference. The formulas give the
tables printed beside them within 0.6 %. The Army rows could not be read a second time, the PDF is not open from here.

## Mistakes found in the sources

- European study 2014, variable speed: the factor 1.5 is printed at the last term; its table needs it on the whole.
- European study 2017, Table 41: two of the nine averages do not follow well from the rounded constants (10 and 2 % off); the one used here does.
- DOE 2016: the text sends the reader to Table IV.25 for the oil-free prices; they are in Table IV.23.
- Army book: as listed in its file (weights of some rows, one machine under two numbers).

## Not done

- **Western Europe:** no contract with a plant compressor's size and net price was found. Searched: the French state's list of contracts (55 with "compresseur"; those with a size are overhauls) and Catalonia's register (756 with
  "compressor"; only small workshop machines). Germany, Italy, Spain as a whole and the UK were not searched this time.
- **Fans and blowers, pumps:** no test. DOE's fan proposal was opened: no price by flow. Its documents for motors and pumps, and the EU study on steam boilers (Lot 7), were not looked for.
- **Process gas:** only NETL's quotes are new. One more search for quotes in open reports found nothing.
- The European formula for low-pressure compressors (2017, Eq. 7) was read and not tested: the blower prices we have print a flow, the formula needs the power.
- NETL's other CO₂ cases are scaled from its quotes and were not taken: **three quotes, not twenty cases.** The third, behind the larger geared cases, is not printed with its own size.

## Checks

- `python validation/python/compressors_crushers.py --rows` shows every price; `--write` stores `validation/data/cost/compressor-crusher-test.json`.
- `python validation/python/compressors_crushers_check.py`: records, printed tables, rows by another route, all counts, the worked examples.
- `python validation/python/check_cost_records.py`; `test/compressors-crushers.test.js`. The search: `validation/data/searches/2026-12-25-compressors-crushers.json`.
