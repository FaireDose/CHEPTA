# 2026-12-25-14: three tests on prices already recorded, and three bids for a large CO₂ compressor

Branch `claude/cost-followup-tests-c2p`. Records, scripts, a test and documents; nothing in the engine or the interface.

## In short

- **A. Air screw compressors: Czech and Polish prices together pass.** 37 of 44 inside ±60 % with a whole buyer left out (84 %), median error 23 %, from 5 to 75 kW.
- **But the two countries do not get one level.** On average they cost the same (factor 0.99, own error 1.13). Czech prices still predict only 18 of 27 Polish ones; most misses are above 11 kW, where there is a single Czech price.
- **B. The built-up exchanger price with the Polish shop rate has no verdict:** too few prices. The two process exchangers come out 19 and 29 % too low, which is good. The heaters with helical tubes come out **17 to 31 times too high**: the method must never be used for them.
- **C. Stirred tanks and reactors, Poland: fails,** 4 of 15 inside. The mixer cannot be priced at a Polish level. With the US mixer price it also fails, 11 of 15.
- **D. One large CO₂ compressor, three bids of 10.7 to 15.6 million dollars:** the quote formula in the repository is 65 to 76 % too low. No verdict, one machine.
- Polish, Czech and Ukrainian prices never set the US level. **No person has checked a value yet.**

## What it changes

| Kind | Size | Country | State |
|---|---|---|---|
| Air screw compressors | 5 to 75 kW | Poland | **tested**: from Polish prices (22 of 27 inside, a narrow pass) |
| Air screw compressors | 5.5 to 11 kW | Czechia | **tested**, as accepted before; above 11 kW there is one price only: no price |
| Process shell-and-tube exchangers, stainless, to 16 bar | 24 to 80 m² | Poland | **provisional**, built up: two prices of one buyer, one of them for a pair with a 30 bar shell |
| Heaters with helical tubes (JAD) | 2 to 10 m² | Poland | **no price** from the built-up method |
| Stirred tanks, reactors, vacuum mixers | 0.3 to 25 m³ | Poland | **no price** |
| CO₂ compressors to about 80 bar | 13 MW | United States | **no tested price**; the three bids are shown as what they are |

None of this changes a US price.

## A. Air screw compressors

| Test | Prices | Inside | Median error | Verdict |
|---|---|---|---|---|
| **Both countries, a whole buyer left out** | 44 | 37 (84 %) | 23 % | **passes** |
| – of these Czech; Polish | 17; 27 | 15; 22 | – | – |
| **Both countries, a whole country left out** | 44 | 34 (77 %) | 30 % | **fails** |
| – Czech prices from Polish ones | 17 | 16 (94 %) | 17 % | passes |
| – Polish prices from Czech ones | 27 | 18 (67 %) | 37 % | **fails** |
| – up to 11 kW, both directions | 25 | 22 (88 %) | 17 % | reported only |
| – above 11 kW, both directions | 19 | 12 (63 %) | 37 % | reported only |

**The level of each country,** dollars of 2025, one machine, slope 0.72:

| | 7.5 kW | 15 kW | 55 kW |
|---|---|---|---|
| Czechia (17 prices, 16 of them up to 11 kW) | 5,900 | 9,800 | 25,100 |
| Poland (27 prices) | 5,900 | 9,700 | 24,900 |

**May they share one level?** By the rule written before: no. The average is the same, but one direction fails. The Czech figures for 15 and 55 kW rest on one price of 75 kW. The Polish prices also hold more dryers, receivers and installation.

## B. The built-up exchanger price

Dollars of the day of the offer, one unit.

| Unit | Real | Calculated | Error | Counted? |
|---|---|---|---|---|
| **`pl22-hx-80`**, 80 m², 304 | 64,500 | 52,200 | **−19 %** | yes |
| **`pl23-hx-24p4`**, 24.4 m², 316L | 34,500 | 24,600 | **−29 %** | no, one shell at 30 bar |
| `pl23-hx-10p2`, helical, 10.2 m² | 1,030 | 17,000 | +1,550 % | yes |
| `pl21-hx-5p7`, helical, 5.7 m² | 505 | 12,600 | +2,397 % | yes |
| `pl21-hx-5p7b`, helical, 5.7 m² | 655 | 11,700 | +1,685 % | yes |
| `pl21-hx-2p2`, helical, 2.2 m² | 303 | 9,400 | +3,007 % | no, too small |
| `pl26-hx-10`, `pl21-hx-2p2b` | – | – | – | cannot be calculated: material not printed |

- **Judged: 1 of 4 inside, too few for a verdict.**
- **Why the helical ones fail:** they are catalogue heaters, bought at about 90 to 140 dollars per m². The method prices a single exchanger made to order, with 210 to 320 hours of shop work.
- The two process units are from one buyer, and their prices were known. With the tubes as the notice prints them the errors are −3 and −8 %; with 3 m tubes −3 and −23 %; with the US shop rate +43 and +54 %.
- The price of `pl22-hx-80` includes installation, the calculated one does not.

## C. Stirred tanks and reactors, Poland

| Group | Units | Calculated | Vessel and jacket, no mixer: inside, middle error | With the US mixer price: inside, middle error |
|---|---|---|---|---|
| **All** | 21 | 15 | **4, −63 %: fails** | 11, −16 %: fails too |
| Tanks | 11 | 8 | 4, −29 % | 7, +10 % |
| Reactors | 5 | 4 | 0, −67 % | 3, −15 % |
| Vacuum mixers with homogenizer | 5 | 3 | 0, −72 % | 1, −38 % |

- **Could not be calculated:** five units without a printed material (`pl21-ar-1p5`, `pl24-at-6`, `pl25-at-2`, `pl21-at-0p35`, `pl23-at-0p02`) and one that is too light (`pl22-at-0p1`). Taking all as stainless changes nothing: 4 of 20 and 11 of 20 inside.
- **"7 of 8 tanks" is not a pass.** It is one part of a test that failed, with a mixer price whose country level could not be justified. It would need new prices to be tested.
- **What is missing:** the mixer, controls, installation, insulation, and weight. Where a weight is printed, the real vessel weighs more than twice the calculated one; with the printed weight the errors are −47 % (reactor) and −14 % (tank).
- Weight does not order these prices: the 1 m³ reactor `pl23-ar-1` costs more (107,000 dollars) than the 3 m³ one, `pl22-ar-3` (91,000).
- It is no better than direct scaling by volume (13 of 24 inside), which fails too.

## D. Three bids for one large CO₂ compressor

The [report](https://www.osti.gov/servlets/purl/1836563) (133 MB) prints the bids on PDF page 770, as a picture, and the machine on page 161.

| | Bid 1 | Bid 2 | Bid 3 |
|---|---|---|---|
| Subtotal as printed, dollars | **10,673,000** | **12,100,000** | **15,575,000** |
| Allowance; shipping | 0; 1,067,300 | −635,000; 1,146,500 | 0; 1,557,500 |
| Marked | the only qualified bidder | "Option" | "Informal Quote" |

| Formula of the repository, dollars of 2020 | Price | Against bid 1, 2, 3 | Its limits |
|---|---|---|---|
| Weiland, geared compressor (kind B) | 3.75 M$ | −65, −69, −76 % | made for 245 to 345 bar; without the motor |
| the same with the motor formula of the same paper (comparison only) | 4.89 M$ | −54, −60, −69 % | the motor from a cost program |
| `compressor` (Turton form) | 2.01 M$ | −81, −83, −87 % | far above its 3,000 kW |
| `compressor-guthrie` | 9.73 M$ | −9, −20, −38 % | its range is not printed |

- If the bids are of 2019 or 2021, the middle errors move by at most 5 points.
- The machine is an **in-line** compressor with gear, motor and variable speed drive. Weiland's quotes are for geared ones, bare. So the gap is partly a different scope.
- The nearest formula, Guthrie's, is close for one machine only. That is no reason to use it.
- **The comparison uses the printed subtotal,** without allowances and shipping. Part 1 did not say which sum; it was fixed when the bids were recorded, before the formulas were put against them (commit "Three bids ...").
- Pull request 338 (not merged) also records these bids. Nothing of it was read or copied; one of the two records should go when both are merged.

## Limits

- No test is fully blind; what was known is in Part 1.
- The Polish prices are chosen offers, not signed contracts.
- Many Polish compressors include a dryer, a receiver or installation. The method does not tell them apart; it is part of the scatter.
- The Polish shop hour is that of makers of tanks and vessels. No Polish figure for exchanger makers was found.
- After the run nothing was changed in the rules or settings. The script ran a second time when the bids of D were recorded; A, B and C came out the same.

## For the maintainer to decide

**All six accepted by the maintainer, 2026-12-25** (passed on by the coordinator).

1. **Use Polish prices for screw compressors, 5 to 75 kW, at the Polish level?** Recommended: yes, marked "tested, narrow". Czech ones stay as accepted, 5.5 to 11 kW.
2. **One common level for Czechia and Poland?** Recommended: no, until there are Czech prices from 15 to 55 kW.
3. **Built-up exchanger price for Poland?** Recommended: provisional, for stainless process exchangers to 16 bar.
4. **Refuse the built-up method for heaters with helical tubes and other catalogue heaters, in every country?** Recommended: yes.
5. **Stirred tanks and reactors in Poland: no price?** Recommended: yes, no price. Do not try again without Polish mixer prices or printed weights.
6. **Weiland's formula for CO₂ below 245 bar: refuse?** Recommended: yes; the three bids point the same way as the earlier misses. Show the bids beside it.

## For a person to check against the source

| What | Link |
|---|---|
| Bids 10,673,000, 12,100,000 and 15,575,000 dollars, PDF page 770; 13,300 kW, 5, 22 and 83 bara, PDF page 161 | [OSTI 1836563](https://www.osti.gov/servlets/purl/1836563) |
| Value added per hour, Poland, C25.29: 18.75, 25.15, 23.33 and 23.86 € in 2021 to 2024 | [Eurostat sbs_ovw_act](https://ec.europa.eu/eurostat/databrowser/view/sbs_ovw_act/default/table) |
| Labour cost index, Poland, manufacturing, 2020 = 100: 108.1 in 2021, 149.4 in 2024, 162.2 in 2025 | [Eurostat lc_lci_r2_a](https://ec.europa.eu/eurostat/databrowser/view/lc_lci_r2_a/default/table) |
| `pl22-hx-80`: at least 80 m², 304, tubes 0.8 MPa, shell 0.5 MPa | [notice 86966](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/86966) |
| `pl20-ar-15p5` and `pl20-at-15p5`: weights 7,500 and 6,500 kg | [notice 14761](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/14761) |

## Checks

- `python validation/python/follow_up_tests.py --compare --write`: every calculated number. `follow_up_tests_check.py`: the same from the raw records by another route; all agree. `test/follow-up-cost-tests.test.js`.
- The bids were read once from the picture; their sums, the 10 % shipping and the total add up.

## Part 1: the rules, written and committed before the first comparison

Script: `validation/python/follow_up_tests.py`, committed together with this part. Without `--compare` it prints sizes, weights and rates only.

**Pass** (the maintainer, 2026-12-24): calculated over real, less one, between −37.5 % and +150 % for at least 8 of 10 prices, with at least five calculated prices from two
sources. A refused price is counted as refused. Nothing is changed after the result is seen; what is added later is marked "added after the result, in no verdict".

### What was already known

No test here is fully blind. What I had seen when I wrote the rules:

| Test | Known before |
|---|---|
| A | Everything but the joint result: Czechia alone 14 of 16 (decision 2026-12-25-05); Poland without the two prices 22 of 27, and Poland over Czechia 1.03 (decision 2026-12-25-06) |
| B | The prices of the two process exchangers (261,000 and 149,875 zloty), and the lowest, middle and highest price of the helical ones: decision 2026-12-25-06 prints them. The prices of the single helical units I did not look up. The method was fixed on 2026-12-24, before any of these prices was recorded |
| C | The prices of seven of the 21 units, by the same decision (`pl20-ar-15p5`, `pl20-at-15p5`, `pl22-ar-3`, `pl24-at-6`, `pl24-at-2p5`, `pl21-at-3p2`) and by one slip of mine (`pl23-at-0p02`: a price stood in a print-out in which I had meant to hide all prices). Also: the frozen US command could calculate none of the 21, and direct scaling by volume had 13 of 24 inside |
| D | The size of the machine, not the bids |

### A. Air screw compressors, Czechia and Poland

- Prices: all screw compressors of both countries, by motor power, without `pl21-co-45` and `pl26-co-23` (they include a pipe network). 17 Czech and 27 Polish prices.
- Method: `predict` of `price_test.py`, unchanged: three nearest in size, slope from the prices themselves, refused beyond a factor of 2 outside the sizes.
- **Judged:** (1) both countries together, a whole buyer left out; (2) a whole country left out: Polish prices from Czech ones only, and the reverse.
- **One level for both countries** only if the factor between them lies between 0.8 and 1.25 **and** each direction of (2) passes by itself.
- The level of each country is stated at 7.5, 15 and 55 kW, on lines with one common slope. Reported also: up to 11 kW and above.

### B. The built-up exchanger price on the eight Polish exchangers

- `build()` of `exchanger_built_up.py`, unchanged. Read from the notice: area, material, pressures, number, year. Everything else is the default of [COST_METHOD.md](../COST_METHOD.md) section 10: tubes 19.05 × 1.65 mm,
  6.1 m long, rolled. The helical tubes of the JAD heaters are not known to the method; they are calculated as straight ones.
- **Shop rate:** as for Ukraine, year by year. Eurostat's value added per hour (C25.29; C25.3 has no Polish value), divided by the two US shares that make it the same quantity as the US rate. The years 2021 and 2024 were
  read from the same Eurostat table; 2020 and 2025 move with the Polish labour cost index. 153.8, 212.0 and 190.3 zloty per production hour in 2021, 2022 and 2023. All in dollars of the day of the offer, as for Ukraine.

| Unit | Can it be calculated? |
|---|---|
| `pl22-hx-80`, 80 m², 304 | yes, judged |
| `pl23-hx-10p2`, `pl21-hx-5p7`, `pl21-hx-5p7b`, helical | yes, judged |
| `pl23-hx-24p4`, 24.4 m², 316L | shown, not judged: one price for two units, and the shell of one works at 30 bar; the method is accepted to 16 bar |
| `pl21-hx-2p2`, helical | shown, not judged: 2.2 m², below the accepted sizes (about 6 to 400 m²) |
| `pl26-hx-10`, helical | **no**: the material is not printed |
| `pl21-hx-2p2b`, helical | **no**: material and pressure are not printed |

**So four units are judged, one fewer than a verdict needs.** This is known before the run. The process exchangers and the helical heaters are reported apart. Shown beside, in no verdict: tubes 3 m long; the printed tubes of the
two process units; the US shop rate.

### C. Stirred tanks and reactors, Poland

> price = weight × price of stainless plate per kg + hours × Polish shop rate

- **Weight:** section 9 for stainless steel, with the greatest printed pressure inside (none printed: no pressure), the wall also thick enough for a printed vacuum, never below 6 mm. A jacket adds 4 mm of plate over 80 % of the height and the bottom (section 22).
- **Hours:** 21.53 × W^0.4673, the stainless line of section 10. **Refused:** weights more than a factor of 2 outside the vessels behind that line (132 to 35,990 kg).
- **The mixer cannot be priced.** The accepted line (section 22) is a US level. For Polish machines the only like comparison is the screw compressor, half the US price (0.51); the only mixer outside the US, one Ukrainian contract,
  costs about a seventh of the US line (1,900 against 13,600 dollars of 2025 at 2.2 kW). The two do not agree, and there is no Polish mixer price. So the judged price is the **vessel with its jacket, without a mixer**, which should come out low.
- Shown beside, in no verdict: the same with the mixer at the US line; motor power as printed, else 0.8 × volume × typical power of section 22 (3 kW/m³ for thick liquids: anchor, scraper, homogenizer, viscous or semi-solid product; 0.1 for the rest).
- **Five units are refused: the material is not printed** (`pl21-ar-1p5`, `pl24-at-6`, `pl25-at-2`, `pl21-at-0p35`, `pl23-at-0p02`). One is too light (`pl22-at-0p1`). 15 are judged. Shown beside: all taken as stainless.
- The weight is calculated also where the notice prints one, because a process study does not know it. The two printed weights, 7,500 and 6,500 kg, are more than twice the calculated 3,105 kg. This was seen before the run and not corrected.
- Reported apart: tanks, reactors, vacuum mixers with homogenizer.

### D. Three bids for one CO₂ compressor

13,300 kW, three stages to 83 bar, with motor, gear and variable speed drive; year about 2020, not printed. **No verdict is possible: one machine is one source.** The formulas already in the repository are used as they stand: the
geared compressor of Weiland (kind B, without the driver), the two published ones (`compressor`, outside its 450 to 3,000 kW; `compressor-guthrie`). Beside them Weiland's compressor with the motor formula of the same paper, which comes
from a cost program and is for comparison only. Formulas move with WPU114 to 2020; shown also for 2019 and 2021. The barrel compressor (dense CO₂ at the inlet) and the air screw formulas are for other machines and are not used.
