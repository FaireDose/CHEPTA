# 2026-12-25-07: more textbook formulas printed in open papers, and the compressor formula up to the customer

Branch `claude/cost-textbook-formulas-c2i`. Records, scripts and documents only, nothing in `src/` except licence lines.

## In short

- **The compressor formula of the US Department of Energy is now complete and good.** With the distributor's share it hits 6 of 6 US contracts, median error 12 %. My own calculation gives the same as the coordinator's.
- **Eleven more formulas of Turton's book were found in open papers. None is good enough to set a price.** Three were tested on something: agitated vessels 4 of 5 inside but from one source and with a large
  error, fans 0 of 1, plate exchangers 0 of 3.
- **Nothing of Perry's book was found:** no open document quotes a price of its table.
- **Mixers are the best chance left.** About 30 real prices wait, but the constants stand only in student reports without a licence.
- **Plant coverage does not grow:** 28 % (Davis 2013) and 38 % (Wooley 1999) of the equipment cost, as before.
- **Recommended: stop searching for textbook formulas.** Of 19 rows of this book, only the pump row passed its test, and stainless tanks are provisional. Real prices bring more.

## Part 1: written before the test

Committed before the script was run on any real price. Later changes are listed in Part 4.

### The pass rule

- A shown price of 100 means a real price from 40 to 160: calculated over real, less one, from −37.5 % to +150 %.
- **A kind passes when at least 8 of 10 real prices are inside,** with at least five prices from two sources. Five or more from one source: "passes, one
  source", which is not a full pass. Fewer than five: "too few to judge", with the numbers shown.
- Nothing is fitted, and no formula or setting is changed after its result is seen.
- A formula without a real price of the same thing is "not tested". It is shown to the user and never enters a total.

### Which formula

A formula is usable when an open paper under CC BY prints all its constants, a second open document prints the same, and its year is printed. All formulas
that were found go back to Turton's book. No open document quotes a price of Perry's table (base price, base size, exponent).

| Kind | Chosen | Treated as | Real US prices |
|---|---|---|---|
| Agitated vessels, jacketed | `agitated-vessel` | judged | six skids of one contractor |
| Fans | `fan-radial` | judged | one |
| Fired heaters | `fired-heater` | shown: the only price is a package with pumps and tank | one |
| Plate exchangers | `exchanger-plate` | shown: the factor for stainless plates is printed as 1, 2.4, 2.45 and 2.5 without naming the material | three; Czech and Ukrainian ones apart |
| Turbines | `turbine-axial`, a gas turbine or expander | shown: the prices are of steam turbines with generator | two |
| Packing | `packing-loose` | shown: the prices are per ft³, without a volume. **Result seen before** | two |
| Crystallizers, drum filters, steam boilers for gas and oil, kettle and double-pipe exchangers | one formula each | not tested | none of the same thing |
| Evaporators, mixers, centrifuges, dryers | none | the constants stand only in papers under NC or ND, or in student reports without a licence | mixers: about 30 prices wait |
| Vacuum equipment, conveyors, crushers and mills, dust collectors, cooling towers, blowers | none | no formula found | – |

**Mixers are not calculated, on purpose.** Two student reports print the constants. If a licensed paper turns up later, the test on the mixer prices should still be blind.

### Settings

- **Money.** Dollars of 2001, moved to 2025 with the BLS series that moves the real price of that kind: WPU1072 for vessels, WPU1075 for exchangers, WPU114 for machines.
- **Purchased** = base × material factor, as in decision 2026-12-25-01.
- **Agitated vessels in stainless steel: 3.1,** the factor printed for stainless vessels. The paper with the constants treats the row in the same way. Two other papers print one factor for
  all materials, so the result with factor 1 stands beside it. Limits 0.1 to 35 m³.
- **Fans:** the printed flow, limits 1 to 100 m³/s. Blowers (EPA, Wooley, Davis) are shown beside, not judged: a blower gives a higher pressure than a fan.
- **Plate exchangers:** 2.45, and 1 beside it.
- **Packing:** a bed of 1 m³ is assumed.

### The compressor formula up to the customer

- **Maker's price:** the DOE formula already recorded (decision 2026-12-25-04), average machine (EL 3).
- **Baseline price:** the same formula at the efficiency level that gives the printed baseline prices: d = −49 fixed speed, −30 variable speed. This was calculated from the printed table before any
  comparison. It is within 1 % of all twelve baseline values, so the table and the formula confirm each other.
- **Customer's price without sales tax** = [baseline × 1.44 + (price − baseline) × 1.29] / 1.0711 below 500 cfm; 1.40 and 1.26 from 500 cfm.
- Flow as printed, else 4.7 cfm per hp. Counted up to 110 kW (150 hp), the limit the maintainer accepted.
- **Known before:** the coordinator had compared all these prices (6 of 6; 52 of 63; 13 of 17 Czech; 3 of 13 Ukrainian). So it is a repetition, not a blind test.

### What was known before

The US prices themselves had been read in earlier decisions. For the packing the result was seen while the constants were read. No error of any other formula was known.

## Part 2: the compressor formula, repeated

The document is the DOE's Technical Support Document of December 2016. **I did not open it:** its site refuses scripts. The values were read by the coordinator from the copy that the maintainer downloaded by hand,
and a person must still check them. One check was possible: the 24 prices of its two tables follow from the formula recorded earlier within 0.7 %. The markups have no such check.

| Real prices | Customer's price | Maker's price alone | Coordinator's trial |
|---|---|---|---|
| US contracts with a printed number of machines, 7.5 to 30 kW | **6 of 6, median 12 %** | 5 of 6, 32 % | 6 of 6, 12 %; 5 of 6, 32 % |
| US contracts without a printed number, 4 to 112 kW | **54 of 65, median 20 %** | 43 of 65, 26 % | 52 of 63, 19 % |
| – to 40 hp | 36 of 43, 22 % | | |
| – 41 to 99 hp | 12 of 16, 16 % | | 11 of 15 |
| – 100 hp and more | 6 of 6, 26 % | | |
| Czech contracts | 13 of 17, 77 %, on average 1.9 times too high | 16 of 17, 37 % | 13 of 17 |
| Ukrainian contracts, all sizes | 4 of 14 | | 3 of 13 |
| – to 110 kW | 3 of 6, on average 2.8 times too high | 4 of 6, 99 % | |

- **The trial is confirmed.** I count two more US contracts: one is outside the formula's range (3 hp) and is left out, the other 65 are all kept. The one more Ukrainian contract does not print its flow.
- **It is a pass, but not a blind one:** the numbers were known.
- **For Czech prices the maker's price alone comes closer** (16 of 17). That is chance: no step of the way may be left out because the result looks better. It was not adopted.
- **Use, as the maintainer accepted:** a price at the US level only, up to about 110 kW, when no real price of similar size exists. Never for Czech or Ukrainian prices.

## Part 3: the other formulas

### Judged

| Kind | Inside ±60 % | Within ±30 % | Median error | Formula over real | Prices, sources | Verdict |
|---|---|---|---|---|---|---|
| Agitated vessels, jacketed, stainless, 0.3 to 30 m³ | 4 of 5 | 1 | 83 % | 1.54 | 5, 1 | **passes, one source: no full pass** |
| the same with factor 1 for stainless | 2 of 5 | 0 | 41 % | – | 5, 1 | does not pass |
| Fans | 0 of 1 | 0 | 69 % | 0.31 | 1, 1 | too few to judge |

**The agitated vessels should not be used.** The error rises with the size: −33 % at 0.3 m³, −13 % at 0.8, +83 % at 3, +118 % at 8, +275 % at 30 m³. The real skids hardly grow in price, the formula does.
The count of 4 of 5 is just at the limit, and it hangs on the factor for stainless steel.

### Shown, not judged

| Kind | Result | What it says |
|---|---|---|
| Fired heater against a packaged hot-oil heater, 17.6 MW | +31 % | encouraging, but the package holds more than the heater |
| Plate exchangers, stainless, US, 72 to 117 m² | 0 of 3; 4 times too high with factor 1, 11 times with 2.45 | useless |
| Plate exchangers, Czech and Ukrainian | 0 of 31 | useless: 80 to 90 times too high for these catalogue goods |
| Blowers by the fan formula | 0 of 5, 20 times too low | a blower is not a fan |
| Steam turbines with generator, 0.5 and 3 MW, by the gas turbine formula | −13 %, −56 % | another machine |
| Plastic packing, two sizes (seen before) | −24 %, −26 % | plausible |

**Not tested,** no real price of the same thing: crystallizers, drum filters, steam boilers for gas and oil, kettle and double-pipe exchangers.

### Found, but not usable

| Kind | Why |
|---|---|
| Evaporators | the area formulas stand only in papers under NC or NC-ND and in student reports. One paper under CC BY may print one: its site refuses scripts |
| Mixers (impeller, propeller) | two student reports without a licence, one of them with a lost digit |
| Centrifuges; dryers; screens; leaf filter; mixing tank | one document each, or none with a licence |
| Air coolers | unchanged: no paper says which area is meant |
| Vacuum equipment, conveyors, crushers and mills, dust collectors, cooling towers, blowers | nothing found |

### Whole plants

| Plant | Share of the equipment cost with a route: before → with the agitated vessels | These lines | Plant total by type |
|---|---|---|---|
| Davis 2013 | 27.7 % → 28.3 % | +6 % → +9 % | +21 % → +22 % |
| Wooley 1999 | 37.6 % → 37.6 % | +10 % | +44 % |

As I recommend not to use the vessel formula, **coverage stays at 28 and 38 %.** What is missing in both plants is one large item each time: the pretreatment reactor, waste water treatment, belt filters, evaporators with vapour recompression. No textbook formula describes
them; only quotes can.

## Part 4: the runs, in their order

1. Rule, records and script committed (`089cd76`). The packing result had been seen before.
2. One run on all prices. **No formula, setting or limit was changed after it.** Only the name of one source in the records was changed.

## Part 5: rights (not legal advice)

- **Rows per book: Turton 8 before, 11 added, 19 now. Perry 0.** Eight of the new eleven formulas are only "shown" or "not tested". The size of the book's table is not known, since the book was not opened.
- Each value comes from a paper under CC BY; each paper is cited with its licence. Documents under NC or ND, or without a licence, only confirm or give a size limit.
- **19 rows from one book come closer to what the EU database right may cover** ([Directive 96/9/EC](http://publications.europa.eu/resource/celex/31996L0009), article 7(5), "repeated and systematic extraction"). I think single rows
  for calculation are still not a substantial part, but nobody has ruled on it. Hence point 5 below.
- The DOE document is a work of the US Government.
- Not opened: copies of books on scribd.com, slideshare.net and similar sites, and a list on GitHub, which the web search offered.

## Part 6: limits

- For the drum filter, both papers come from one research group. For fans the CC BY paper rounds to two digits (under 4 % in price).
- The year of the first formula family is 2001; one group prints 394.3 instead of 397 for the index of that year (0.7 %).
- Search words: at first only words, then constants seen in opened documents and a few remembered ones. No value was taken that does not stand in an opened document.
- Sites that refuse scripts (MDPI, ACS, RSC, Elsevier, E3S and others) were left alone. So a licensed paper with the mixer constants may exist.

### Documents a person could open by hand

| Document | Why | Link |
|---|---|---|
| E3S Web of Conferences 118 (2019) 03053 | CC BY; the search index finds constants of an evaporator by area in it | [10.1051/e3sconf/201911803053](https://doi.org/10.1051/e3sconf/201911803053) |
| Processes 6 (2018) 224 | CC BY; constants of a mixing tank by volume | [10.3390/pr6110224](https://doi.org/10.3390/pr6110224) |

Low priority: there is only one evaporator price with an area, and none of a mixing tank.

## Part 7: for the maintainer to decide

**All six accepted by the maintainer, 2026-12-25** (merge of pull request 331; passed on by the coordinator), as recommended below.

1. **DOE compressor formula:** keep the use you accepted? My result agrees. Recommended: yes, marked "formula, US level".
2. **Agitated vessels:** show the formula as a first guess up to 10 m³, never in a total? Recommended: yes. The real prices of the one source stay the route.
3. **Refuse** the formulas for plate exchangers and fans? Recommended: yes.
4. **Fired heaters** (+31 % on one package) **and the untested ones:** show them, never in a total? Recommended: yes.
5. **Stop here with rows of Turton's book,** except one for mixers if a licensed paper prints it? Recommended: yes. If any row is to ship in the npm package, ask a lawyer first.
6. **Next step: real prices instead of formulas** for the large items (reactors, evaporators, belt filters, water treatment)? Recommended: yes.

## For a person to check against the source

| # | Value | Where |
|---|---|---|
| 1 | Compressors, fixed speed: 2,437 to 41,492 $ (baseline) and 3,742 to 62,159 $ (EL 3) | [DOE 2016](https://downloads.regulations.gov/EERE-2013-BT-STD-0040-0082/attachment_1.pdf), PDF page 129, Table 5.9.1 |
| 2 | Variable speed: 3,606 to 68,234 $ and 4,565 to 90,093 $ | the same, PDF page 131, Table 5.9.2 |
| 3 | **Markups 1.44 and 1.29 below 500 cfm, 1.40 and 1.26 from 500 cfm, with tax inside; the most important check** | the same, PDF page 150, Table 6.7.2 |
| 4 | Sales tax 7.11 %; the rule baseline × markup + difference × incremental markup | the same, PDF pages 148 and 149 |
| 5 | Agitated reactor (CSTR) 4.1052, 0.5320, −0.0005; furnace 7.3488, −1.1666, 0.2028 | [RSC Advances 2023](https://doi.org/10.1039/d3ra05367a), Table 3 |
| 6 | The agitated reactor again, with one factor 4.00 | [Saba 2019](https://doi.org/10.3390/en12040630), Table 2 |
| 7 | Crystallizer 4.5097, 0.1731, 0.1344; drum filter 4.8123, 0.2858, 0.0420 | [Ventimiglia 2025](https://iris.unipa.it/bitstream/10447/683384/2/1-s2.0-S0011916425005284-main.pdf), PDF page 6, Table 3 |
| 8 | Fan 3.54, −0.35, 0.45 | [White 2019](https://eprints.whiterose.ac.uk/140474/7/energies-12-00678-1.pdf), PDF page 6, Table 2 |
| 9 | Steam boiler 6.9617, −1.4800, 0.3161; packing 2.4493, 0.9744, 0.0055 | [Borisut 2019](https://www.frontiersin.org/articles/10.3389/fenrg.2019.00081/pdf), PDF page 4, Table 1 |
| 10 | Kettle 4.4646, −0.5277, 0.3955 | [Di Pretoro 2022](https://hal.science/hal-03997256v1/file/DiPretoro2022.pdf), PDF page 18, Table A1 |

No person has checked a value yet. **Second reading:** rows 7, 8 and 9 were read again from a picture of the page; all formulas stand in at least two documents.

## Mistakes found in the papers

- White 2019 prints the agitated reactor as 4.11, 0.47, 0.00. That is the cost per m³ with a lost minus sign. The two forms of one formula differ by 1 in the second constant.
- Ghaebi 2025 uses the cost per m³ of a crystallizer as the cost of a dryer.
- One 2026 paper takes the constants as prices of 2017. More in `textbook-formulas.json`, `copying_errors_found`.

No error was found in the results of pull requests 324 to 330.

## Checks

- `python validation/python/textbook_formulas.py --rows` shows every price; `--write` stores `validation/data/cost/textbook-formula-test.json`.
- `python validation/python/textbook_formulas_check.py`: records, licences, 24 printed compressor prices, 83 rows by another route, all counts, the worked example.
- `python validation/python/check_cost_records.py`; `test/textbook-formulas.test.js`. The search: `validation/data/searches/2026-12-25-textbook-formulas.json`.
