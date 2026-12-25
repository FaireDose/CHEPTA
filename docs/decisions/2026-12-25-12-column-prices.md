# 2026-12-25-12: prices of distillation columns

Branch `claude/cost-columns-c2n`. Records, scripts and rules only, nothing in `src/`.

## In short

- **No method for columns passes, and no verdict is possible.** The search found three real prices of usable size from three sources; the rule asks for five.
- **No real price of a tray column between 1.3 and 5 m was found.** Two of the three are packed; the third is a pair of 0.3 m columns, one of them with trays.
- **The method I proposed is wrong for columns.** Shell by weight on the price line of stainless tanks reads 59 and 88 % too low on the two large ones (1 of 3 inside ±60 %). It should not be used.
- **The formula we already have is not reliable either.** It read 44 and 58 % too high on the two US tray columns of 1996, and now reads 30 and 54 % too low on the two large quotes. The real price was between 0.6 and 2.2 times the formula.
- **Simulation papers print estimates, not prices.** About 260 papers and reports were searched by machine and about 30 read; four of them, from three projects, hold a real column price.
- **For the five plants the test changes nothing. The maintainer then decided** to use the published formula as an initial, provisional price for tray columns to 5 m: it agrees with 13 of 15 figures of engineering companies.
- **A find on the side:** three bids for a 13.3 MW CO₂ compressor, 10.2 to 15.6 million $ in 2020. The methanol plant needs two of 10 to 11 MW.

- **Corrected in the review, after the run:** the NREL column counted as a quote in the run. Its report calls the price a contractor's cost estimate "based on input from vendors", so by the rule of Part 1 it is "unclear". Both results are shown.

**Recommended: ask two or three column makers for a budget price of our own columns** (question 1). That closes the gap faster than more reading.

## The real prices

| Column | Width × height | Price as printed | In 2025 $, each | What it covers | Source |
|---|---|---|---|---|---|
| Two strippers, 19 mm wall, 10 bar, 304 stainless | 3.81 × 21.2 m | 3.8 million $ for both, 2021, quotes | 2,817,000 | vessels and freight; the packing was a separate package | Texas / AECOM 2022 |
| CO₂ stripper, 304L stainless | 6.7 × 43.6 m | 7,338,900 $, about 2020, bid | 13,808,000 | vessel with platforms, assembled on site | Bechtel 2022 |
| Two small columns, 304 stainless | 0.3 m, 671 and 535 kg | 79,901 $ for both, paid 2011 | 165,800 for both | shells and their fabrication | Oklahoma State 2014 |
| *Not in the test, origin unclear:* solvent column, packed, 304 stainless | 3.05 × 6.1 m | 714,000 $, 2009 | 1,450,000 | whole column | NREL 2014 |
| *Not in the test:* two CO₂ absorbers, 304L | 11.8 × 44.3 m | 6,419,300 $ each | 12,078,000 | as the stripper; wider than 8 m | Bechtel 2022 |

- **Why the Texas strippers count as quoted:** page 74 prints that their shells "were updated as necessary and sent out to relevant suppliers for budgetary bid", after the internals had been bid apart. The report averages several bids
  and disguises a single one (page 60), so 3.8 million $ is not one maker's exact figure.
- **Quoted is not paid.** Sulzer quoted the two small columns at 49,500 $ complete in 2009. The university paid 96,578 $, about twice as much.
- **Bids differ widely.** For Bechtel's three vessels one bidder asked 20.2 and the other 31.4 million $. For the packing and internals of the stripper: 1,200,000 and 935,000 $.
- **A trap:** Bechtel's table prints the 31.4 million in the line of the stripper, but its own average shows that it covers all three vessels. A later federal report (OSTI 17013552) read it as the stripper alone.

## The test

Error = calculated over real, less one, in %. Inside means −37.5 to +150 %.

| Column | Route 1: shell by weight, tank line | Route 1b: the same, weight × 2.3 | Route 2: from the other columns | Route 3: published formula |
|---|---|---|---|---|
| Two small columns | −32 | −32 | +29 | no width and height |
| Texas stripper | −59 | −59 | +191 | −30 |
| Bechtel stripper | −88 | −79 | −66 | −54 |
| **Inside, three prices (now)** | **1 of 3** | 1 of 3 | 1 of 3 | 1 of 2 |
| Inside, four prices (the run as made) | 1 of 4 | 1 of 4 | 2 of 4 | 1 of 3 |
| *NREL solvent column (origin unclear)* | −80 | −68 | −55 | −56 |
| *Two tray columns of 1996 (contractor's own data, not counted)* | −39, −32 | −18, −2 | – | +44, +58 |
| *13 prices of unclear origin with it, up to 21 bar (not counted)* | 10 of 13, middle 26 % | 11 of 13, 25 % | 3 of 13 | 11 of 13, 17 % |

- **What the correction changes:** only route 2, which takes its level from the other real columns: in the run as made it read +72, +243 and −31 %. The rule and the method are the same.
- **Without NREL's tanks** in the price line route 1 is lower still (−75 and −92 % for the Texas and Bechtel strippers).
- **The year of Bechtel's bids** is not printed. With 2021 in place of 2020 its price is 21 % lower in today's money; route 1 is then −84 % and the formula −41 %, both still outside.
- **Why the tank line fails:** my reading, not proven. A tank is a plain shell. These columns carry nozzles, supports for the packing, platforms, pressure and, for the largest, assembly on site.
- **The good fit of the formula to the unclear prices proves little.** They date from 1978 to 2019 and may come from the same kind of cost charts as the formula itself.
- **Trays cannot be tested.** The only real tray price is 620 $ for one cartridge tray 0.3 m wide.

## Estimates: how far they lie apart

The same column by five methods, 2025 $: ethyl acetate column 11, 2.7 m wide, 35 m high, 51 trays, stainless.

| Method | Price |
|---|---|
| Route 1, shell by weight | 1,090,000 |
| Route 1b, weight × 2.3 | 1,500,000 |
| Published formula, vessel + sieve trays | 2,210,000 |
| Published formula, shell + trays (used in the list of the five plants) | 2,560,000 |
| Program ICARUS, table of 1998, × 2.8 for stainless | 2,610,000 |

**For the eleven tray columns of the plants the highest is 1.5 to 7 times the lowest, mostly 2 to 2.5 times.** The published formula against five estimates printed in reports, 2 to 4 m wide: 0.97 to 2.4 times. For the smallest, 0.76 m: 0.3 times.

**Many papers, few origins.** NREL's 1998 column figure comes back scaled in later NREL and PNNL reports; Icarus stands behind others; student design reports use Seider's textbook; the methanol paper of Campos, a butanol
study and a sunflower oil study use textbook or magazine charts (`column-estimates.json`). Not adopted.

## What it means for the five plants

Million 2025 $. "Formula" is what the list of the five plants (decision 2026-12-25-11) uses (its numbers differ by a few percent, because it counts only the height with trays). "Range" is 0.6 to 2.3 times the formula: the spread seen on five US prices of 3 to 7 m, two quotes, the two
columns of 1996 and the NREL column (2.3; without it 2.2).

| Plant | Column | Width, m; trays | Formula | Range | State |
|---|---|---|---|---|---|
| Ethyl acetate | 5; 11; 15 | 3.3; 2.7; 3.0 with 13; 51; 25 | 1.28; 2.56; 1.71 | 0.8–2.9; 1.5–5.9; 1.0–3.9 | without a price |
| | finishing column | 1.3; 14 | 0.47 | 0.3–1.1 | without a price |
| Butyl acetate | T-101, two shells | 4.9; 120 | 11.6 | 7–27 | without a price |
| | T-102; T-103 | 1.6; 1.5 with 59; 28 | 1.51; 0.82 | 0.9–3.5; 0.5–1.9 | without a price |
| Ethylene glycol | dehydration; purification, vacuum | 8.0; 4.8 with 15; 26 | 1.17; 0.90 | not given: no real price in carbon steel or vacuum | without a price |
| Benzene | stabiliser; benzene column | 0.6; 1.4 with 13; 39 | 0.05; 0.28 | not given: no real price in carbon steel | without a price |
| Methanol | two packed columns, 5 m | 30 m of packing | not calculated here | not given: carbon steel | without a price |

The tested share stays at 19 % for ethyl acetate and 8 % for butyl acetate. Both still need columns to reach 80 %.

## Found on the side (recorded, not tested)

| Item | Bids, about 2020 | Size |
|---|---|---|
| CO₂ compressor, three stages to 83 bar, with motor, gear and variable speed drive | 10,200,000 (the only bidder that complied); 12,100,000; 15,575,000 (informal) $ | about 13,300 kW |
| Plate exchangers as reboiler, eight units | 410,400; 555,250 $ each | 855; 845 m² |
| Plate exchangers as overhead condenser | 467,600; 285,000 $ each | 513; 160 m² |

No real price of a vacuum condenser, kettle reboiler with its area, fired heater or tubular reactor was met.

## The search

| Where | What | Result |
|---|---|---|
| OpenAlex (full text), CORE, OSTI | about 80 queries by words such as "vendor quote", "distillation column", "trays"; about 260 texts searched by machine for a column, a price and a quote; about 30 read | 4 documents, 3 projects with a real price |
| US federal contracts (USAspending) | 12 words | repairs, packing and laboratory stills; no column with a size |
| City and state bids, state-owned refineries and chemical plants, permit filings | 8 web searches | no price with a size |
| US EPA documents on steam stripping | 3 | cost equations only |

Contract portals of single states and court files were not searched one by one: this part is thin. Ukrainian, Czech and Polish portals were not searched again; the one Ukrainian column (1.0 m, 35 trays) stays apart.

**To download by hand** (these sites refuse scripts; whether they hold a real column price is not known):

| Document | Link |
|---|---|
| Thesis, biojet fuel plant from soybean or canola oil, North Dakota 2006: names vendor quotations and column trays | [commons.und.edu](https://commons.und.edu/context/theses/article/13190/viewcontent/UND_20CHESTER_20FRITZ_20LIBRARY_203_203100_2002162_200165_20MA) |
| Biodiesel from crop oil, North Dakota 2018 | [commons.und.edu](https://commons.und.edu/context/senior-projects/article/2154/viewcontent/HONORS_20THESIS_203_203100_2002432_200169_20CHESTER_20FRITZ_20LIBR.pdf) |
| CO₂ capture from ethanol plants, Illinois 2018 | [ideals.illinois.edu](https://www.ideals.illinois.edu/items/107988/bitstreams/352576/data.pdf) |
| Two US military reports that came up for steam stripper quotes | [ADA402937](https://apps.dtic.mil/sti/pdfs/ADA402937.pdf), [ADA190376](https://apps.dtic.mil/sti/pdfs/ADA190376.pdf) |

## Limits

- Three prices, three different kinds of column, and what each covers differs.
- Bechtel's vessels are finished on site; the others come from a shop. No correction was made.
- All real prices are stainless steel. Carbon steel is taken as half of stainless, from EPA's vessels.
- Prices move with the US index for metal tanks, which rose 27 % from 2020 to 2021. That makes recent prices sensitive to their year.
- The packed height of the NREL column is not printed; half the height is assumed.

## The initial price for columns (added after the run)

**Decided by the maintainer, 2026-12-25:** use the published formula with the figures of engineering companies behind it as the initial price of a column, aim ±60 %. It is **provisional, not tested**.

> price = shell + trays by the published formula of [COST_METHOD.md](../COST_METHOD.md), section 25

| The formula against | Inside ±60 % | Middle error |
|---|---|---|
| figures of engineering companies (six projects, 1978 to 2019, carbon and stainless steel, 0.6 to 4.2 m wide, to 6.5 bar) | **13 of 15** | 21 % |
| of these, whole tray columns | 6 of 7; stainless ones 2 of 3 | – |
| makers' quotes, shells of 3.8, 6.7 and 11.8 m | 2 of 3 | – |
| the program ICARUS (1998), six columns of the plants | 6 of 6, 0.7 to 1.1 times the program | – |

- **What this proves:** the formula agrees with what engineering companies write in their studies. **What it does not prove:** that a maker sells at this price. Some of these companies may use the same kind of cost charts.
- **Used for** trays, 0.6 to 5 m wide, 1 to 6.5 bar, carbon or stainless steel. Not for vacuum, wider columns or packing.
- **Expect a real price above the formula for wide columns:** the two quotes for shells of 3.8 and 6.7 m were 1.4 and 2.2 times the formula.
- **It changes** with the first five real prices of tray columns.

**In the five plants:** ethyl acetate and butyl acetate now have a tested or provisional price for 90 and 95 % of their equipment cost; tested alone it stays 19 and 8 %.

## For the maintainer to decide

**Accepted by the maintainer, 2026-12-25** (passed on by the coordinator): points 2, 4 and 6 as recommended. Point 1: no quotes for now; first a search by buyer (state oil companies, US states). Point 3: changed, see the section above. Point 5: yes,
also with the scaling line for compressors that the methanol paper prints, the one exception to point 6.

1. **Ask two or three makers for a budget price of our own columns** (for example ethyl acetate 11, butyl acetate T-101 and T-102, ethylene glycol's purification tower)? **Recommended: yes.** Each answer is a real price of exactly the size needed.
2. **Reject shell by weight on the tank line for columns?** Recommended: yes. Section 21 and 22 stay as they are for vessels and tanks.
3. **Keep the published formula as "first guess", with the range 0.6 to 2.3 times, for stainless columns 3 to 7 m wide, never as a tested part of a total?** Recommended: yes. It replaces the note "probably high", which the new prices contradict.
4. **Keep prices of unclear origin out of the test?** Recommended: yes. With them the formula would have passed (11 of 13), and that would tell us little.
5. **Test the compressor formulas on the three CO₂ compressor bids next?** Recommended: yes, as a small task. The largest CO₂ compressor recorded so far has 3.2 MW.
6. **Leave further textbook formulas out** (Seider; Peters, Timmerhaus and West; Hall 1982)? Recommended: yes. They are listed, not adopted.

## For a person to check against the source

| # | Value | Where |
|---|---|---|
| 1 | Stripper 7,338,900 $; absorbers 6,419,300 $ each; second bidder 31,351,126 $ | [Bechtel 2022](https://www.osti.gov/servlets/purl/1836563), PDF page 766 |
| 2 | Internals of the stripper 1,200,000 and 935,000 $ | the same, PDF page 767 |
| 3 | Stripper 6.7 m, 43.6 m, 4.45 bara, 304L | the same, PDF page 157 |
| 4 | CO₂ compressor 10,200,000, 12,100,000, 15,575,000 $; 13,300 kW | the same, PDF pages 770 and 161 |
| 5 | Two strippers 3.8 million $; 12.5 ft, 69.4 ft | [Texas / AECOM 2022](https://www.osti.gov/servlets/purl/1878608), PDF pages 1626 and 1627 |
| 6 | Their wall 3/4 in, 304SS, design 150 psig; shells sent out for budgetary bid | the same, PDF pages 77 and 74 |
| 7 | "supplied cost estimates", "quoted as" 714,000 $, 2009; 10 ft × 20 ft, 304SS | [NREL 2014](https://www.osti.gov/servlets/purl/1159351), PDF page 41 |
| 8 | Paid: 8,322.90, 71,578.00 and 16,677.01 $ | [Oklahoma State 2014](https://openresearch.okstate.edu/server/api/core/bitstreams/9cbfa521-bed0-4fee-8afc-0d425f221f4e/content), PDF page 97 |
| 9 | Quoted: 49,500 $; 1,480 and 1,180 lb | [Oklahoma State 2009](https://openresearch.okstate.edu/server/api/core/bitstreams/2d29caa0-6ad1-4796-8550-9920b634db15/content), PDF page 79 |
| 10 | Sour water stripper 60 in × 74 ft, 28,000 lb: 59,000 $, trays 10,000 $ (unclear origin) | [Pritchard 1981](https://www.osti.gov/servlets/purl/6356638), PDF page 148 |

No person has checked a value yet. A second reading by another route found no difference in the values used.

## Checks

- `python validation/python/column_prices.py --write` rebuilds every calculated number (`column-price-test.json`).
- `python validation/python/column_prices_check.py`: records against the printed words, and the results by formulas written again; no difference.
- `test/column-prices.test.js`. The search: `validation/data/searches/2026-12-25-column-prices.json`.

## The order of the work

1. Records, rule and script committed (`376290a`) before any comparison. Only `--weights` had been run.
2. Three commits to make the comparison run (missing plant sizes, two cases where a route has no price). No result had been printed; no rule was changed. The last of these fixes was made during the run and is in the commit of the result.
3. The run. Nothing was changed after it. **Added after the run:** the second published formula in the table of estimates, and the case "year 2021".
4. **The review:** the coordinator pointed out that the origin of the NREL price is not clear. It was moved to the unclear prices and the results were rebuilt; the run as made stays in `column-price-test.json` (`first_run`).

## Part 1: written before the comparison

Committed before any column price was compared with a calculated one. **Known before:** all prices below, read during the search; the weights by the
formula (option `--weights` reads no price); and from decision 2026-12-25-01 that the published formula reads 44 and 58 % too high on the two US tray columns.

**Which prices count.** Only a maker's quote or a paid purchase, for a column up to 8 m wide. The same goods count once, and a paid price goes before a quote. A source that mixes
quotes with other data and does not say which is which is "unclear": shown, not counted.

**Known now: only four such prices from four sources.** The rule asks for five. So there will be **no verdict**, whatever comes out.

**Route 1, the method proposed.** Price = shell + internals.

- **Weight of the shell:** as printed; else section 9 of [COST_METHOD.md](../COST_METHOD.md) with the printed width, height, wall and design pressure.
- **Price of the shell:** the accepted line of section 22 for stainless steel, 1,033 × W^0.6478 from the weight of a 45 m³ tank (3,763 kg) up, below that 1,821 × W^0.5361. None of the four columns is in these
  lines, so nothing has to be left out. Shown beside it: the same without NREL's tanks, because one contractor (Harris Group) stands behind them and behind one of the columns.
- **Carbon steel:** half of stainless (EPA: 1.6 to 2.3 times, middle 2.0).
- **Packing with its internals:** volume of the bed × the mean of Bechtel's real bids. Where no bed height is printed, half the height.
- **Trays:** Guthrie's published formula (section 17). There is no real price of a tray of useful size, so this part cannot be tested.

**Route 2.** The real columns of the other sources, each moved with weight^0.86 (section 21), geometric mean, the tested source left out.

**Route 3.** Guthrie's published formula for the shell too.

**Seen in the weights, before any comparison:** Pritchard 1981 prints weights. For its four columns up to 2 bar the wall formula gives only 36 to 48 % of them, for the two at 27 bar 93 and 94 %. Wind, skirt and
ladders are not in the formula. Route 1 stays as it is. **Route 1b** is shown beside it: calculated weight × 2.3 for columns below 10 bar without a printed weight or wall (2.3 = geometric mean of the four).

**Also shown, in no verdict:** the two columns of Wooley 1999 (the contractor's own database), the unclear prices, and the estimates of programs and textbooks. Above 21 bar no price is given.

**Pass** would be: calculated over real, less one, between −37.5 and +150 % for at least 8 of 10, at least 5 prices from 2 sources. **Nothing is changed after the result is seen.**
