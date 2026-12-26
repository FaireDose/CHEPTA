# 2026-12-25-09: the price of a tank with a mixer, as a sum of parts

Branch `claude/cost-mixing-tanks-c2k`. Records, scripts and documents only, nothing in the engine or the interface.

> **Changed on 2026-12-26:** the first guess for stainless tanks of 0.7 to 45 m³ is now a rough estimate that counts in the total ([2026-12-26-06](2026-12-26-06-cost-of-a-flowsheet.md)).

## In short

- **For large stainless tanks at the US level the sum works: 11 of 11 inside the target,** middle error 10 %, from 48 to 3,785 m³, near ordinary pressure. These are tanks for which one report prints a real price
  of the vessel and a real price of the mixer. Ten of the eleven come from one report, and most prices were known before, so this is a good sign and not a proof.
- **The parts alone just miss the rule:** mixers 15 of 20 (75 %), large tanks by weight 15 of 19 (79 %). In the sum the errors of the parts partly cancel.
- **From 0.7 to 45 m³ with jacket: 3 of 4 inside,** one source, too few to judge. Better than the textbook formula at 30 m³ (+103 % against +275 %), but the 30 m³ skid still comes out twice too high.
- **Pressure and full vacuum are not solved.** The one real vessel for 45 psig and vacuum (670 m³) costs 2.2 times the calculated price.
- **New real prices: 27.** The most useful: a stainless tank of 1,000 m³ (US, 1998) that earlier work had missed, a mixer of 80 hp, and from Ukraine 14 complete units, among them glass-lined reactors to 0.63 m³ and jacketed fermentation tanks of
  105 to 120 m³ with mixer.
- **Ukraine: no usable route yet.** The sum comes out 16 to 54 % too low against four tanks whose price holds installation. Glass-lined units: 3 of 5 inside.
- **No price** for US carbon steel units, larger glass-lined reactors and high-pressure reactors. The Polish units, the only blind test, were not on `main` when this was finished.

**Recommended: accept the sum as "provisional" for stainless tanks from 45 to 3,800 m³ at the US level, and show it as a first guess from 0.7 to 45 m³.**

## Part 2: the result

Inside means calculated over real, less one, between −37.5 and +150 %.

| Country | What | Inside | Refused | Middle error | Sources | Verdict |
|---|---|---|---|---|---|---|
| US | Mixers with shaft and gear, stainless, 0.6 to 597 kW | 15 of 20 | 1 | 27 % | 5 | **does not pass** (75 %) |
| US | Large stainless tanks, by weight | 15 of 19 | 0 | 18 % | 5 | **does not pass** (79 %) |
| US | The same tanks, by volume | 17 of 19 | 0 | 33 % | 5 | passes |
| **US** | **Tank with its mixer, two real prices, 48 to 3,785 m³** | **11 of 11** | 0 | **10 %** | 2 | **passes** |
| US | Complete skids with jacket, 0.08 to 30 m³ | 3 of 4 | 2 | 32 % | 1 | too few to judge |
| Ukraine | Steel tanks without pressure, by weight, 8 to 75 m³ | 17 of 20 | 0 | 34 % | 9 buyers | passes |
| Ukraine | Complete tanks with mixer, 22 to 120 m³, installed | 1 of 4 | 0 | 46 % low | 1 buyer | too few to judge |
| Ukraine | Glass-lined units, 0.1 to 0.63 m³, direct | 3 of 5 | 2 | 82 % | 2 buyers | does not pass |
| Ukraine | Submersible mixers, 1.1 to 5.5 kW, direct | 0 of 3 | 1 | 79 % | 2 buyers | too few to judge |

### Tanks with their mixer, US, dollars of 2025

| Tank | Mixer | Real: vessel + mixer | Calculated | Error |
|---|---|---|---|---|
| 48 m³ | 4.1 kW | 207,000 + 18,000 = 225,000 | 220,000 | −2 % |
| 52 m³ | 5.6 kW | 213,000 + 47,000 = 260,000 | 233,000 | −10 % |
| 76 m³, coil | 5.6 kW | 357,000 + 23,000 = 381,000 | 465,000 | +22 % |
| 303 m³ | 7.5 kW | 504,000 + 48,000 = 552,000 | 485,000 | −12 % |
| **303 m³, coil** | **597 kW** | **813,000 + 1,044,000 = 1,857,000** | **2,365,000** | **+27 %** |
| 447 m³ | 7.5 kW | 479,000 + 39,000 = 519,000 | 569,000 | +10 % |
| 757 m³, coil | 7.5 kW | 1,198,000 + 39,000 = 1,237,000 | 1,248,000 | +1 % |
| **1,013 m³** (Wooley 1999) | **447 kW** | **561,000 + 1,339,000 = 1,900,000** | **2,524,000** | **+33 %** |
| 1,136 m³ | 11 kW | 892,000 + 57,000 = 949,000 | 856,000 | −10 % |
| 1,893 m³ | 15 kW | 1,292,000 + 61,000 = 1,353,000 | 1,114,000 | −18 % |
| 3,785 m³ | 22 kW | 1,714,000 + 94,000 = 1,809,000 | 1,754,000 | −3 % |

**How far to trust "11 of 11":**

- Ten tanks are of one report, bought through one contractor in 2009. The test says that the other reports give the level of this one. It is not eleven independent proofs.
- In nine of the eleven the vessel is over 80 % of the price, so they mostly test the vessel. Only the two with large mixers test both parts.
- In the 1,000 m³ tank the errors cancel: vessel +220 %, mixer −45 %. This is luck, not accuracy. The report puts an installation factor of 1 on this vessel, so its price may even hold the erection.

### Where the parts miss

| Part | Outside the target | Likely reason |
|---|---|---|
| Mixers | Gwinnett, 15 hp: +192 % (the real price is low) | a contract of 2025 for eight; the other three bidders asked 1.9 to 4.4 times as much. Drawings and papers were priced apart |
| | 10 hp −42 %, 7.5 hp −54 %, 40 hp −45 %, Wooley's 600 hp −45 % | power alone does not show the speed: a slow mixer needs a larger gear |
| Large tanks | Wooley 1999, 1,013 m³: +220 % | the quotes of 1998 are about half the level of 2009 (the other three +43, +80 and +81 %, still inside). Moving 27 years with one index adds error |
| | 670 m³, 45 psig and vacuum: −55 %; 200 m³: −41 %; 416 m³: −40 % | pressure and vacuum: nozzles, rings and testing cost more than their weight |

**By volume the tanks pass (17 of 19), by weight not (15 of 19).** The middle error is the other way round, 33 against 18 %. Volume cannot see pressure: it reads the 670 m³ vessel 81 % too low, weight 55 %.

**Slow mixers cost far more for the same power.** In one contract the 5 hp flocculator costs 27,600 $ and the 15 hp rapid mixer 17,500 $.

### The skids of 2011: are they the same thing?

| Skid | Mixer | Real | Calculated | Error |
|---|---|---|---|---|
| 0.76 m³ | 3.7 kW | 118,000 | 61,000 | −48 % |
| 3.0 m³ | 6.0 kW | 117,000 | 99,000 | −16 % |
| 7.6 m³ | 18.6 kW | 160,000 | 170,000 | +6 % |
| 30 m³ | 59.7 kW | 194,000 | 394,000 | +103 % |

**Probably not quite.** They come complete on a frame with jacket and mixer, but from 0.08 to 30 m³ (400 times the size) the price only rises 2.5 times. A large fixed share for the frame, pipes and instruments would explain it.
The same report also lists a mixer of 80 hp for the 30 m³ vessel, for 63,000 $. If it is a second price for the same mixer, two thirds of the skid's 95,400 $ would be the mixer; if it is extra, the unit costs 158,400 $. The report does not settle it.

### Ukraine

- The four fermentation and mash tanks (one distillery company) come out 54, 16, 47 and 45 % too low. Their price holds the removal of the old tank and the erection of the new one; the calculated one does not. How much that is, no source prints.
- The two identical 120 m³ tanks were bought 10 months apart for 37,600 and 59,800 $ (2025). No method that knows only the size can be better than that.
- The two buyers of glass-lined units paid 1.9 times as much (in 2025 dollars) for the same type in 2021 as in 2018. So a price is known only to a factor of 2.

### The coordinator's first look, repeated

| Point | Coordinator | Here |
|---|---|---|
| 17 mixers, one line | exponent 0.80, 7,700 $ at 1 kW, 15 of 17, 20 % | **the same:** 0.799, 7,676 $, 15 of 17, 20 % |
| The large mixers from those below 35 kW | up to 90 % too high | the same: +90, +14, +88 % |
| Six large tanks by volume | exponent 0.28, 4 of 6 | exponent 0.281; 3 of 5 inside and one refused as too small. Weak, as he says |
| Sum for 300 m³ | 0.81 + 1.04 = 1.86 M$ | the same |
| Fig. 2 of Humbird 2017 (a cost program, comparison only) | −3 to −52 % | read by eye, my sum with 45 psig and vacuum: −9 and −1 % at 200 m³, about −18 and −12 % at 500 m³, −23 and −19 % at 1,000 m³ (373 and 746 kW). Without the pressure it is 20 to 60 % lower than the figure |

With the four new mixers the count falls from 15 of 17 to 15 of 20. The first pass was narrow.

## Part 3: power when it is not known

Power taken up by the liquid, kW per m³ of liquid. The range is that of the printed points; "typical" is our own choice inside it.

| Duty | Range | Typical | Points |
|---|---|---|---|
| Blending of thin liquids | 0.006 to 0.1 | 0.1 | 0.006 in tanks of 3,785 m³ ([NREL 2011](https://www.osti.gov/servlets/purl/1013269), PDF page 40); 0.02 in 194 m³ ([Trimeric 2020](https://www.osti.gov/servlets/purl/1593904), page 29); 0.0985 for a pH change ([NREL 1999](https://www.osti.gov/servlets/purl/12150), page 24) |
| Heat transfer by a coil | 0.02 to 0.06 | 0.06 | 727 m³ and 72.7 m³ (NREL 1999, page 28) |
| Solids in suspension | 0.09 to 0.39 | 0.2 | cells 0.089 ([NREL 2018](https://www.osti.gov/servlets/purl/1483234), page 47); gypsum 0.0985 and thick slurry 0.394 (NREL 1999, pages 24, 25); 0.197 (Trimeric, page 29) |
| Gas dispersion, tanks above 200 m³ | 0.2 to 1.1 | 0.5 | 0.2 ([NREL 2013](https://www.osti.gov/servlets/purl/1107470), page 40); 0.5 (NREL 1999, page 36); 260 kW in 240 m³ (NREL 2011, page 49) |
| Aerobic fermentation, high oxygen demand | 0.5 to 10 | 2.5 | 0.5 to 10 below 2.6 m³ (NREL 1999, page 35); 600 kW in 240 m³ (NREL 2011, page 49); above 5 for dense cultures ([Schirmer 2019](https://pdfs.semanticscholar.org/5030/699952d8ba566f71ec9f83d2e9b568c407fb.pdf), page 3) |
| Thick liquids | 2 to 11 | 3 | 2 to 4 up to 250 poise, 9 to 11 up to 450 poise ([US patent 11,046,792](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11046792), column 4) |

Anaerobic fermentation belongs to blending. The points for heat transfer and thick liquids come from one source each. **Small tanks need more per m³:** NREL 1999 (page 28) has 2.5 to 9.8 kW/m³ for 7.6 to 0.08 m³, a program's estimate.

**From liquid to motor** ([IS 9522:1980](https://law.resource.org/pub/in/bis/S08/is.9522.1980.pdf), 8.2.2 and 8.2.3, PDF page 12):

> motor = (P + gland) / (1 − 0.20), gland = 10 % of P, at least 0.3 kW

So the motor is 1.375 times P. The real quote of 1998 has 447 kW for 400 kW, only 1.12 times. With 1.12 the mixer of the 300 m³ example costs 15 % less and the whole unit 5 % less. The next motor size on the market is not rounded up here.

**What the choice does to the price,** US, stainless, thousands of 2025 dollars, low / typical / high:

| Duty | 30 m³, jacket | 300 m³, coil |
|---|---|---|
| Blending | 211 / 226 / 226 | 803 / 902 / 902 |
| Heat transfer | 214 / 220 / 220 | 821 / 865 / 865 |
| Solids | 224 / 239 / 261 | 892 / 983 / 1,118 |
| Gas dispersion | 239 / 272 / 327 | 983 / 1,186 / 1,515 |
| Aerobic fermentation | 272 / 438 / 888 | 1,186 / 2,184 / no price |
| Thick liquids | 401 / 473 / 941 | 1,961 / 2,398 / no price |

**For blending, heat transfer and solids the power hardly matters** (up to 25 %). For aerated and thick duties it decides the price: ask the user for the power.

## Part 4: what a user gives, and what they get

| The user gives | If not given |
|---|---|
| Volume, stainless or not | needed |
| Pressure, vacuum | ordinary pressure |
| Height over diameter | 1 from 45 m³, 3 below |
| Motor power | from the duty, Part 3; liquid fills 80 % |
| Coil, jacket or neither | neither |

| Material and country | Size | State |
|---|---|---|
| **Stainless, US** | 45 to 3,800 m³, to about 1 psig, mixer to 600 kW | **provisional:** 11 of 11 |
| | 0.7 to 45 m³ with jacket, ordinary pressure | first guess: 3 of 4, one source |
| | above that pressure, or full vacuum | **no price:** one real unit, calculated 55 % too low |
| | mixer above 1,200 kW | no price: more than twice the largest known |
| Stainless, Ukraine | 0.63 m³ | one real price: 7,200 $ at the time |
| **Carbon steel, US** | – | **no price:** two small mixers (4,800 and 8,500 $ of 2009), no unit |
| Carbon steel, Ukraine | 22 to 120 m³ | four real prices of one buyer, shown as they are |
| **Glass-lined, Ukraine** | 0.1 to 0.63 m³ | seven real prices, 4,600 to 18,400 $ at the time; not predictable within the target |
| Glass-lined, US and Western Europe; above 0.63 m³ | – | **no open price found** |
| High-pressure reactors with mixer | – | **no open price found** |
| Slow, submersible and side-mounted mixers | – | single real prices, no route |

## Part 5: worked examples, for a calculator

US price, dollars of 2025, one unit, at the works. W in kg.

**Example 1: 30 m³, stainless, jacket, blending.**

1. **Size:** length = 3 D, so D = (30 / (3 π/4 + π/12))^(1/3) = 2.254 m and L = 6.764 m.
2. **Vessel:** wall at 10 bar = 1 × 1.127 / (117.2 − 0.6) = 9.67 mm. Cylinder and two rounded ends × 8,000 × 1.15 = 5,263 kg.
3. **Jacket:** π D × 0.8 L + π/4 D² = 42.3 m²; × 0.004 × 8,000 × 1.15 = 1,557 kg. Together **6,820 kg**.
4. **Vessel price** = 1,821 × W^0.5361 = **206,777 $**.
5. **Power:** liquid 24 m³ × 0.1 = 2.4 kW; motor (2.4 + 0.3) / 0.8 = 3.375 kW.
6. **Mixer price** = 7,336 × kW^0.7815 = **18,979 $**.
7. **Sum = 225,756 $.** By the target the real price lies between 90,000 and 361,000 $. State: first guess.

**Example 2: 300 m³, stainless, coil, aerated.**

1. **Size:** height = 2 D, so D = (4 × 300 / 2 π)^(1/3) = 5.759 m, H = 11.518 m.
2. **Weight:** the head of water needs 2.8 mm at the bottom, so 6 mm everywhere. Shell π (D + 0.006) × 0.006 × H = 1.251 m³; flat bottom and roof π/4 D² × 0.011 = 0.287 m³; × 8,000 × 1.15 = **14,150 kg**.
3. **Bare vessel** = 1,033 × W^0.6478 = 504,363 $.
4. **Coil:** × 1.565 (four real tanks with a coil against the line) = **789,191 $**.
5. **Power:** liquid 240 m³ × 0.5 = 120 kW; motor 120 × 1.1 / 0.8 = 165 kW.
6. **Mixer price** = 7,336 × kW^0.7815 = **396,600 $**.
7. **Sum = 1,185,791 $.** By the target the real price lies between 474,000 and 1,897,000 $. State: provisional. With 600 kW, as really quoted, the sum is 1,872,000 $; the two real quotes give 1,857,000 $ (those quotes are themselves in the lines).

## Part 6: assumptions and what they do

| Assumption, our own choice | Changed to | 30 m³ | 300 m³ | Tanks with mixer inside |
|---|---|---|---|---|
| Least wall 6 mm | 5; 8 mm | 0 | −0.4; +0.5 % | 11 of 11 |
| Jacket plate 4 mm | 3; 6 mm | −3; +5 % | 0 | 11 of 11 |
| The line through all prices | three nearest prices | – | – | 9 of 11 |
| Gwinnett's low mixer is in | left out | +0.5 % | +1.3 % | 11 of 11; mixers 16 of 19 |

The coil factor of 1.565 also holds other differences: two of the four tanks are of 316 steel, most of the others of 304. One by one, the four tanks lie at 1.34, 1.62, 1.66 and 1.68 times the line.

## Part 7: the runs, in their order

1. Records, rule and script committed (`c73da5f`). Only `--weights` had been run.
2. One run on all prices. **No rule, record, setting or limit was changed after it.**
3. Added later, in no verdict: the repeated first look, the changed assumptions, the values at the sizes of Fig. 2.
4. The frozen command for another country was tried on the Ukrainian records only to see that it runs. It gives 3 of 4 for the four steel tanks, because it takes the weight of a full water tank and not the printed walls. In no verdict.

## Limits

- Part 1 says that the 19 large tanks come from six reports; it is five. The test did not depend on it.
- The US prices are of 1998 to 2021 and one of 2025, moved up to 27 years with one index.
- Below 45 m³ the level is EPA's: installed prices of water works divided by 1.36, with 10 bar assumed.
- Weights are calculated; most reports print no shape, so height = diameter is taken.
- Seven of the 19 Ukrainian records have no signed document that could be read, only the contract record. For the 170 litre reactor the metal is not printed.
- **Not done:** the Czech years 2016 to 2021 (the scan was slow and broke off). No price of a digester mixer with its power was found, and no price of a coil or jacket alone.

## Part 8: the frozen command on the Polish units (added after the decision)

Run by the coordinator on 2026-12-25 on `tender-prices.json` of pull request 334 (commit 2e49eae).

- **The first run stopped with an error:** two plastic tanks have no price index. The script now leaves tanks without an index out. Nothing else was changed.
- **The sum of the parts gave no result:** 26 of 26 units refused. Poland has no price of a plain stainless tank and none of a mixer alone, and the rule takes no price from another country.
- **Direct, by volume:** 13 of 24 inside, 2 refused, middle error 60 %. Fails. The 26 units also hold mixers for solids and vacuum mixers, which the command does not tell apart.

So the US route for large tanks has no blind proof. It stays "provisional".

## For the maintainer to decide

**All seven accepted by the maintainer, 2026-12-25** (passed on by the coordinator). Point 7 is done, see Part 8.

1. **Accept the sum for stainless tanks with mixer, US level, 45 to 3,800 m³ up to about 1 psig, as "provisional"?** Recommended: yes, always with the parts shown and the target range beside it.
2. **Show it from 0.7 to 45 m³ with jacket as a first guess, never in a total?** Recommended: yes. It replaces the textbook formula for agitated vessels.
3. **Accept the table of power by duty** (Part 3), with a request to the user to type the power for aerated and thick liquids? Recommended: yes.
4. **One line through all prices instead of the three nearest, for these two families?** Recommended: yes; it was fixed before the run, and the three nearest did worse.
5. **No price for pressure above about 1 psig or vacuum, US carbon steel, glass-lined and high-pressure reactors?** Recommended: yes, refuse, and show the real prices that exist.
6. **Ukrainian units:** show the real prices only, no route? Recommended: yes.
7. **Next:** run the frozen command once on the Polish units when they are on `main`. Recommended: yes. Real quotes for large units with pressure would help most.

## For a person to check against the source

| # | Value | Where |
|---|---|---|
| 1 | Tank F-400: 179,952 $, 1998; 267,631 gal, 25 psig, 36 ft wide, 37 ft high | [NREL 1999](https://www.osti.gov/servlets/purl/12150), PDF pages 91, 84 and 36 |
| 2 | Mixer A-400: 550,000 $; 447 kW motor for 400 kW needed | the same, PDF pages 91 and 36 |
| 3 | Mixers 80 hp 63,000 $, 8 hp 11,000 $, 0.75 hp 3,420 $ | [NREL 2018](https://www.osti.gov/servlets/purl/1483234), PDF page 125; **exchanged** in [NREL 2011](https://www.osti.gov/servlets/purl/1013269), PDF page 109 |
| 4 | Skids "complete" for 46,000, 57,500 and 95,400 $ | NREL 2011, PDF page 109, F-401 to F-403 |
| 5 | Eight rapid mixers 139,623.76 $, twelve flocculators 331,226.28 $ | [award tabulation](https://www.gwinnettcounty.com/static/upload/bid/801680/BL047-25%20Award%20Tabulation.pdf), PDF page 2, last column |
| 6 | 15 hp and 5 hp for these mixers | [invitation](https://www.gwinnettcounty.com/static/upload/bid/801460/BL047-25%20INV.pdf), section 44 45 19.01, 2.04 |
| 7 | Glass-lined units, 404,166 and 504,166 UAH without VAT | [UA-2021-04-08-007245-a](https://prozorro.gov.ua/tender/UA-2021-04-08-007245-a), contract, annex 1 |
| 8 | Glass-lined units, 150,000 and 175,000 UAH without VAT | [UA-2018-05-30-002377-a](https://prozorro.gov.ua/tender/UA-2018-05-30-002377-a), contract, annex 1 |
| 9 | Tanks of 120 and 104.8 m³ with mixer, 852,249 and 803,131.80 UAH with VAT | [UA-2017-08-10-000617-a](https://prozorro.gov.ua/tender/UA-2017-08-10-000617-a) |
| 10 | Gland 10 % or 0.3 kW, gear box and belt 20 % | [IS 9522:1980](https://law.resource.org/pub/in/bis/S08/is.9522.1980.pdf), PDF page 12 |

No person has checked a value yet. **Second reading** by another route: `second-reading.json`; no difference in the US values.

**Mistakes found in the sources:** the exchanged mixer prices of NREL 2011 (row 3; the later reports agree, but only the authors know); a contract record that marks prices as with VAT where the signed contract says without (row 8).
The earlier records of this repository had left out Wooley's F-400; no error was found in the others that were used.

## Checks

- `python validation/python/tanks_with_mixers.py --rows` shows every price; `--write` stores `validation/data/cost/mixing-tank-test.json`.
- `python validation/python/tanks_with_mixers_check.py`: every row, count and verdict and the two examples again, by other formulas.
- `python validation/python/check_cost_records.py`; `test/tanks-with-mixers.test.js`. The search: `validation/data/searches/2026-12-25-tanks-with-mixers.json`.
- **Polish units, frozen:** `python validation/python/tanks_with_mixers.py --file FILE --country PL`. It uses only Polish prices.

## Part 1: the rule, written before the comparison

Committed with the records and the script before the script was run on any price. Only its option `--weights`, which reads no price, had been run.

### The rule

> price = vessel (with jacket or coil) + mixer with motor and gear

| Part | How | Its prices |
|---|---|---|
| **Vessel, 45 m³ and more,** stainless | by weight: the line through all like prices, ln(price) against ln(kg) | 19 large stainless tanks without a coil, of six US reports |
| **Vessel below 45 m³,** stainless | by weight, 10 bar, length 3 times the diameter (section 9 of COST_METHOD.md) | EPA's five stainless pressure vessels, 0.7 to 103 m³, divided by 1.36 |
| **Jacket** | more weight: 4 mm of plate around 80 % of the cylinder and the bottom | the same line |
| **Coil** | a factor on the vessel: real prices of the four tanks with a coil over the line of the tanks without | the same reports |
| **Mixer** | by motor power, the line through all like prices | top-mounted mixers with shaft and gear, stainless |

- **Weight of a tank:** cylinder full of water, wall from the head of liquid plus the design pressure (ASME formula, 137.9 MPa, weld factor 0.85), at least 6 mm; up to 0.1 bar a flat bottom and a 5 mm roof, above that two
  rounded ends; 15 % for nozzles and supports. Vacuum: the formula of Windenburg and Trilling (US Navy, 1934) with a factor of 3 on collapse, rings one diameter apart, 10 % weight for the rings. Height = diameter where the
  source prints no shape. Tanks by volume are shown beside it.
- **Alike:** stainless with stainless. **Apart:** side-mounted mixers, propellers at 1,800 rpm, slow mixers for flocculation, submersible mixers, EPA's small mixers (no material printed), carbon steel, glass-lined units,
  and horizontal mud mixers.
- **Why the line and not the three nearest prices,** the usual rule of COST_METHOD.md: few and scattered prices make "three nearest" jump, as decisions 2026-12-24-02 and 2026-12-25-08 found. The three nearest are shown beside it.
- **Limit:** no price more than a factor of 2 outside the weights or powers of the like prices.
- **Country:** every part comes from prices of the same country. No factor from one country to another. The US prices set the US level, Ukrainian prices the Ukrainian one.
- **Money:** as before: dollars of the day, then WPU1072 for vessels and complete units, WPU114 for mixers, to 2025.

### The tests

| Test | Left out |
|---|---|
| US: mixers by power; large tanks by weight | the whole report. Quotes of 2009 printed in the report of 2018 count as the report of 2011 |
| US: a tank with its mixer: 11 tanks for which one report prints both real prices (48 to 3,785 m³) | the whole report |
| US: the six complete skids with jacket (0.08 to 30 m³) | the whole report. The mixer powers are those printed for these vessels |
| Ukraine: tanks without pressure, by weight | the whole buyer |
| Ukraine: four complete fermentation and mash tanks of 22 to 120 m³. Weight from the printed walls; mixer 3 kW (for 22 m³ not printed, 3 kW taken) from the one Ukrainian shaft mixer. The real price holds installation and removal of the old tank, the calculated one does not | – |
| Ukraine: glass-lined units, direct: the line of the other buyers' units by volume | the whole buyer |

**Pass:** calculated over real, less one, between −37.5 and +150 %, for at least 8 of 10, with at least 5 prices from 2 sources. Five or more from one source: "no full pass". A refused price is counted as refused.
**Nothing is changed after the result is seen.** What is added later is marked and is in no verdict.

### Known before

- **No US result here is blind.** The coordinator had tried the mixers (one line: 15 of 17 inside, median 20 %), six large tanks by volume, and the sum for 300 m³. All US prices except the three of Gwinnett and Santa Fe were known.
- While I typed the 80 hp mixer of the 2018 report I saw that it is well below the coordinator's line.
- **New, their error not known:** the mixers of 0.75, 8, 80 and 15 hp; Wooley's tank of 1,000 m³; all Ukrainian units.
- **The Polish units are the blind test.** They were not opened. Frozen command, prices of Poland only:
  `python validation/python/tanks_with_mixers.py --file FILE --country PL`
