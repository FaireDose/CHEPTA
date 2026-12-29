# 0032: Cost estimation: equipment prices from published quotes, factors by equipment type and phase, an honest range

- **Status:** Accepted (the maintainer, 2026-12-23) with changes: the 1998 tables are a comparison only; the factors go by
  equipment type and by phase. The second round (new phase factors, and other ways to a price where no quote is
  published: decisions 7 and 8) was accepted on 2026-12-24 ("I accept"). Step C1 (the records) is done; it corrected four
  statements of this text, listed under "Corrected by the second reading". Step C2 (the price test) is done and is a
  **stop**: no kind of equipment is "good", see "What the price test showed". The changes it suggests are open decisions. It replaces the text accepted on 2026-12-04
  (in this file's git history); what stays from it is listed under "What stays".
  **2026-12-26:** steps C3, C4 and C4b (without the drawing) are built: the list of machines, the prices, both ways to the installed plant, the general cost block, the command line and the
  assistant interface ([decision 2026-12-26-06](../docs/decisions/2026-12-26-06-cost-of-a-flowsheet.md)). **2026-12-27:** C5, the operating cost ([decision](../docs/decisions/2026-12-26-10-operating-cost.md)), and C6, the screen, for the equipment ([decision](../docs/decisions/2026-12-27-01-cost-screen.md)), are built and accepted; the running cost and the cost per kg are on the screen too ([decision](../docs/decisions/2026-12-27-03-operating-cost-screen.md)).
- **Author(s):** the CHEPTA coordinator (Claude Code); first version by worker Z
- **Discussion:** pull request #291
- **Roadmap item:** Cost engineering track E2, E3, E4, E6; release plan **P5** (v0.8)

> The maintainer, 2026-12-23: "we stopped the cost estimation but this needs to be redone. […] I think it is hard to get
> numbers ok because these are kept by companies but maybe you find something deeper hidden. In addition we can have
> just a 30+/-% estimation using the Lange factors but then the numbers for the main equipment and parts need to be very
> good."
>
> And on the first draft of this version: "The 1998 can be indicative but only as comparison. For 3 I want Lange factors
> for each type of equipment or type of phase like liquid-vapor, solids, or all three. The prices will depend of the
> sizes. I agree with the rest".
>
> On the second: "[You] say prices [come] from real quotes but I do not have these. I will not add so you need to look for
> other creative ways. The factors for phase are not ok, look better online. Fluids should be higher than solids a bit more
> than 0.1".

The search, the values read and the checks behind this text are in
[validation/data/searches/2026-12-23-cost-prices-deeper.json](../validation/data/searches/2026-12-23-cost-prices-deeper.json).
The values were read a second time in step C1; the records are in
[validation/data/cost/](../validation/data/cost/prices.json), and what follows holds the corrected numbers.

> **State on 2026-12-25.** The maintainer accepted ("ok with all recommendations") the built-up exchanger price
> ([2026-12-24-04](../docs/decisions/2026-12-24-04-exchanger-built-up.md), Part 8) and published formulas as kind G ([2026-12-25-01](../docs/decisions/2026-12-25-01-published-formulas.md), Part 6). The six recommendations
> of the price test (2026-12-24-02) are still open. Accepted with the merge of pull request 328: prices for boilers, turbines, solids equipment ([2026-12-25-03](../docs/decisions/2026-12-25-03-missing-equipment.md)) and
> [the general cost block](#the-general-cost-block-accepted). Proposed since: prices for compressors, crushers, conveyors ([2026-12-25-04](../docs/decisions/2026-12-25-04-compressors-crushers.md)).

## Corrected by the second reading (step C1, 2026-12-24)

1. **EPA's prices are installed prices, not purchased ones.** They hold delivery, installation and the contractor's
   overhead and profit (EPA manual, section D.4). EPA's multipliers run from 1.03 to 1.73, about 1.36 on average, and are
   not printed by equipment type. Below, EPA prices are divided by 1.36 to compare them; C2 must decide how to use them.
2. **The Harris exchanger is four units, not one.** The lists print 3,255, 6,470 and 13,020 ft² at 63,900, 127,800 and
   255,600 $: one, two and four units of 302 m².
3. **The motor formulas come from an Aspen program,** not from quotes. They are kind E, comparison only.
4. **The geared compressors were quoted for 245 to 345 bar,** not "up to 250 bar" (that is the barrel type).

The agreement between sources is therefore weaker than this proposal first said: see "The equipment prices".

## What the price test showed (step C2, 2026-12-24)

The method, step by step with worked examples, is in [docs/COST_METHOD.md](../docs/COST_METHOD.md). The full result, the pass rules written before it, and the maintainer's open decisions are in
[2026-12-24-02](../docs/decisions/2026-12-24-02-price-test.md). Each price was predicted from the others, once with one
price left out and once with its whole source left out.

| Kind | Verdict | Median error, whole source out |
|---|---|---|
| Centrifugal pumps, carbon steel or water | usable with a wide range | 23 % |
| Feed pumps to 34 bar, blowers, packed column shells and internals, mixers, small jacketed vessels, belt presses | usable with a wide range, **one source each** | not testable |
| Storage tanks, carbon steel; stainless | not good enough | 96 %; 66 % |
| Vessels, carbon steel, ordinary; by weight | not good enough | 72 %; 82 % |
| Stainless pumps; agitators | not good enough | 48 %; 76 % |
| Shell-and-tube exchangers, ordinary; near 3,000 psig | not good enough | not testable (3 of 4 inside with one price out); 63 % |
| Tray columns from support plates; compressors | not good enough | −52 and −68 %; formula 0 of 6 ordinary ones |

It disproves these statements of this text:

1. "Ready" for storage tanks and low-pressure vessels: the sources disagree by more than their ranges.
2. "Usable above 1.5 MW" for compressors: the formula misses both ordinary compressors in its size range (+103 %, −41 %). It
   holds for what it was quoted for, CO₂ to 245-345 bar.
3. The support plate as a tray is not "on the high side": the two tray columns come out 52 and 68 % too low.
4. The built-up exchanger is not between −23 and +58 %: with the work included it is too low for all 11 clear exchangers, −38 to −93 %.
5. The weight route does not give prices at high pressure: two gas bottles fit (−19 and −23 %), the welded drum is missed by 93 %.
6. The phase route's 3.9 with 10 % delivery is 4.29, which holds 46 of the 92 real plants, not 60. On Davis 2013 the route by
   type gives +19 % and the route by phase +23 %; on Wooley 1999 +39 and +45 %.
7. The ±30 % for a whole plant needs an equipment total good to about a factor of 1.3. The main equipment is at 2.3 to 4.

The exponents of Harris Table 5-1 are not from quotes: the report takes them from a 1994 study by Chem Systems.

**Part of the failure was sorting:** without the air receivers the carbon steel vessels agree within about 25 % (two prices only), and exchangers,
ordinary compressors and high-pressure items are too unlike each other to be tested at all. Stainless tanks and pumps truly disagree. The 1998
program tables, for comparison only, follow pumps (13 to 20 % off) and two condensers, and miss agitators and compressors.

**Open decisions (not accepted text), six in the decision file:** no plant total yet; compare only like with like; EPA's prices not for process tanks,
and −40/+60 % at least for one source; the 1998 tables stay a comparison; refuse what cannot be tested; no 10 % delivery and site extras on process
areas only. Exchangers wait for one paper with 410 real prices that a person has to open.

## The short answer

1. **±30 % is realistic for a whole plant, if the equipment prices are good.** A published list of 92 fluid-process plant
   costs (one site, 2017-2022) gives total cost and equipment cost side by side. One factor, the list's own median of
   3.35, reproduces 87 of the 92 within ±30 %. The textbook Lang factor of 4.74 reproduces 33.
2. **The equipment price is the weak part, not the factor.** A TU Delft thesis (2018) tried six factor methods on
   twelve plants. It concludes that the price database mattered more than the factors.
3. **There are more open prices than the first search found.** For pumps, sources that are 23 years apart agree within
   about ±10 % once each is moved to 2025 with an index for that kind of equipment. For vessels and tanks the highest is
   1.5 to 1.9 times the lowest, about ±20 to ±40 % around the middle.
4. **Nothing in this plan waits for the maintainer's quotes.** "Real price" means a price somebody else has published: EPA,
   US national laboratories, public tenders.
5. **Heat exchangers, tray columns and compressors have few published prices.** Three other ways are proposed: formulas
   that US laboratories fitted to 93 vendor quotes, a close stand-in part that has quotes, and a price built up from
   material and work.
6. **By phase, fluids are clearly above solids:** 3.9 against 3.05 on an existing site, 5.0 against 4.0 on a new one. Piping
   makes most of the difference.
7. **The 1998 US tables are a comparison only.** They were generated with ICARUS, Aspen's cost program (the report says
   so). They never set, shape or replace a price.

## What the evidence shows

### The plant factor

| Source | What it gives | Result |
|---|---|---|
| Wijoseno, *PM World Journal* 12(6), 2023, Appendix 1: 92 plants, Balikpapan (Indonesia), 12 M$ to 1.1 G$ | total plant cost and total equipment cost of each | factor 2.55 to 5.00, median 3.35 |
| Rochelle et al., GHGT-16, 2022 (OSTI 2397337): FEED study of a CO₂ capture plant, class 2, 698 M$ | direct cost of each system, split into equipment, foundations, piping, steel, instruments | equipment 183 M$ of 384 M$ direct: 2.1 direct, 3.8 for the whole project |
| Harris Group for NREL, 2013 (SR-5100-60462) | installation factor by equipment type, then indirect costs | fixed capital 3.6 to 4.1 times the equipment, four designs |
| Cran 1981, 90 plants, as reprinted by van Amsterdam 2018, Table 3.11 | battery-limit factor by phase, with its scatter | solids 3.00 ± 0.61, solids and fluids 3.04 ± 0.81, fluids 3.15 ± 0.81 |
| Lang 1948, same thesis, Table 3.1 | plant factor by phase | 3.10, 3.63, 4.74 |
| US Energy Information Administration, 2015, Table 3 | share of every cost item by phase | adds up to 4.0, 4.3, 5.0 on a new site |
| Perry's handbook and AACE RP 59R-10, as quoted by Wain 2014 | plant factor by phase | 3.8, 4.1, 4.8 and 3.9, 5.0, 6.2 |
| Wain, *PM World Journal* 3(10), 2014: 29 refinery projects, Indonesia | total and equipment cost of each | mean 3.28, from 1.2 to 8.3 |

Three things follow.

- **Fluids are above solids in every published set.** Lang, Perry, AACE and the EIA put fluids 1.26 to 1.6 times above
  solids. Cran's 90 plants show only 1.05, with a scatter much larger than that; the draft before this one relied on Cran
  alone, which was wrong. The physical reason is piping: 0.68 of the equipment cost for fluids and 0.16 for solids (EIA).
- **The level is less certain than the order.** The two sets of real fluid plants (92 and 29) lie at 3.3 to 3.4, below every
  published fluid factor except Cran's. No open set of real solids plants was found.
- **Size matters for the factor too.** In the 92 plants the smallest quarter has a median of 3.68 and the largest 3.16.
  In the NREL list a 3,800-gallon carbon steel vessel has 3.1 and a 250,000-gallon tank 1.7: piping and foundations do
  not shrink as fast as the item.
- **The range.** The 87-of-92 result is measured on the same plants that gave the median, all on one site, with their
  equipment cost known. A new plant will do worse. The scatter of the 92 factors (0.19 in ln) with an equipment total
  good to 0.20 in ln gives a range for 8 estimates out of 10 of about **−30 % to +42 %**, a class 4 estimate. With an
  exact equipment total it would be −22 % to +28 %.

### The equipment prices

All in 2025 US dollars, purchased. "DOE" is the 1998 table, "EPA" the 2021 averages of vendor quotes in EPA's
water-treatment cost workbooks divided by 1.36 (they are installed prices), "Matches" a free website (2014).

| Item | DOE 1998 | EPA 2021 | Matches 2014 | Weight × EU price per kg | Highest / lowest |
|---|---|---|---|---|---|
| Carbon steel pressure vessel, 5.3 m³ (1,400 gal) | 56,000 | 40,700 ¹ | 77,400 | – | 1.90 |
| Carbon steel pressure vessel, 19 m³ (5,000 gal) | 95,000 | 84,900 ¹ | 125,000 | – | 1.47 |
| Carbon steel tank, 189 m³ | 132,100 | 69,200 | 120,100 | 70,100 | 1.91 |
| Carbon steel tank, 1,094 m³ | 339,000 | 194,300 | 375,800 | 261,100 | 1.93 |
| Centrifugal pump, 45 m³/h (200 gpm) | 10,000 | 12,000 | – | – | 1.21 |
| Centrifugal pump, 227 m³/h (1,000 gpm) | 21,200 | 18,200 | – | – | 1.16 |
| Shell-and-tube exchanger, 465 m², carbon steel | 183,500 | – | 239,200 | – | 1.30 |
| Shell-and-tube exchanger, 302 m², stainless tubes | 232,600 ² | 119,400 ³ | – | – | 1.95 |

¹ with stainless internals, so a bare vessel costs less. ² carbon steel price × the report's factor 1.67. ³ not EPA: the
Harris Group 2013 list.

A ratio of 1.7 between highest and lowest is +30 % / −23 % around the middle; 1.9 is +38 % / −27 %. So agreement is good
for pumps, and only fair for vessels and tanks. Exchangers are **not proven**: the Harris price is half the table. The
five exchangers of a 1999 NREL report, found in step C1, lie higher: one of 385 m² gives 265,000 $ in 2025 money.

**The real prices also disagree with each other.** A 250,000-gallon carbon steel tank from the Harris Group's database
(2009) becomes 508,000 $, about twice EPA's installed price for a slightly larger one (264,000 $). C2 has to show what
range this leaves.

This table is a comparison, nothing more: DOE and Matches are not independent evidence of a true price. DOE is a
program's output; Matches names textbooks and estimating manuals as references.

## Proposal

### 1. The kinds of price evidence, never mixed silently

| Kind | Sources found | Use |
|---|---|---|
| **A. Published real prices** (quotes, averages of quotes, purchases, awards) | EPA workbooks (installed prices; 14 files: vessels, tanks, pumps, blowers, packing, distributors, support plates, tower shells, valves, pipe, instruments); Harris Group/NREL lists (2009-2013, each with year of quote and size); Humbird 2017; FEED studies; EU pump review 2018 (average € prices); EU tender awards | **sets the price level** |
| **B. A formula fitted to vendor quotes** by a public laboratory | Weiland et al. 2019: 93 quotes held by US national laboratories; compressors, heaters, exchangers, air coolers, each with its size limits and range (its motor formulas are kind E) | where A is empty; its own printed range |
| **C. A stand-in part** that has real prices | EPA's stainless support plate, a perforated plate, for a sieve tray | where A and B are empty; marked "stand-in" |
| **D. Built up** from material and work | weight from CHEPTA's sizing × Eurostat trade price of tube and plate, plus the work, set from EPA's real vessel prices | where A is thin; also the check on A, B and C |
| **E. Program or textbook tables** | DOE/NETL 2002 (ICARUS); Matches 2014 | **comparison only.** DOE: may be shown beside a price, labelled "1998 program estimate, for comparison". Matches: compared by hand, "all rights reserved", never shipped |
| **F. A price typed in by a user** | My data | optional; wins when there is one; nothing depends on it |

**What B, C and D give today** (the exchanger test is in `validation/python/cost_routes_check.py`; the other two are the
printed values moved to 2025 with the indexes of section 3):

- **Compressors.** Centrifugal compressor without its motor = 1,230,000 × MW^0.399 (2017 dollars, 1.5 to 200 MW). At 3 MW
  this gives 2.95 M$ in 2025 money. Range −40/+48 %. The quotes are for CO₂ at 245 to 345 bar, so an ordinary compressor
  should cost less. The motor formula of the same paper (0.65 M$ at 3 MW) comes from Aspen: comparison only. Below 1.5 MW
  step C1 found air compressors of 150 and 700 hp and of 8,000 scfm, blowers of 642 and 1,000 hp, and 12 small hydrogen
  compressors for 414 to 950 bar (9 to 251 kg/h).
- **Trays.** A stainless support plate of 3.6 m² (a column of 2.1 m) costs 7,160 $ installed in 2021 and 10,600 $ in
  2025. A column uses one such plate but dozens of trays, so per tray this is probably on the high side. Not tested on
  a real column yet.
- **Shell-and-tube exchangers, first blind test.** The Harris exchanger (302 m², stainless tubes, 63,900 $ in 2012) was
  built up from its weight without using its price. With welded tubes it comes out 23 % low, with seamless tubes 58 % high.
  So the real price lies between the two, but **the method is not good enough yet**. The tube price per kg decides the
  result, and the trade figure mixes all tube sizes. The labour for drilling and tube fixing is not in it either.
- Exchangers in B are compact units for up to 320 bar, sized by UA. They serve as an upper comparison, not as the price of
  an ordinary shell-and-tube unit.

Not every line in a report that has vendor quotes is a quote. The Harris list mixes quotes with that company's own
database, and PNNL's and NREL's other lists use Aspen for most items. Each record says which it is; an Aspen line is
kind E.

**Harris Group's sizes need care:** some items print a duty and no area. Those are not taken.

### 2. From evidence to one price (this answers the deferred decision 2)

The maintainer said on 2026-12-04: "we judge after we have the data and we see what we have". With what we have now:

- **The price always depends on the size.** The slope (how price grows with size) comes from the family's own real
  prices when they span a factor of 3 in size. Otherwise it is the exponent a contractor published with its quotes
  (Harris Table 5-1). The table below shows both.
- The **level** comes from real prices only: the middle (geometric mean) of the real prices nearest in size, each first
  moved to the target size along the slope.
- The **range** is the spread of the evidence around that price, and never narrower than ±30 % for one item.
- One real price only: the range is −40 % to +60 %, marked "one price".
- **No real price:** the next kind of evidence is used, in the order B, C, D of section 1, with its own wider range and its
  name printed beside the price.
- **No evidence of any kind:** the unit is listed as missing. The 1998 value may be shown beside it for comparison and is
  not added to the total.
- Outside the sizes of the evidence: the price is extended by at most a factor of 2 in size, with a warning, and refused
  beyond that.
- Materials are not mixed: carbon and stainless steel have separate records. A ratio between them is used only when one
  source prices both (EPA does for vessels).

| Family | Sizes with real prices | Exponent from the prices | Scatter | Harris exponent |
|---|---|---|---|---|
| Steel tanks | 3.8 to 1,094 m³ | 0.50 | 25 % | 0.7 |
| Stainless storage tanks | 4.2 to 114 m³ | 0.73 | 8 % | 0.7 |
| Carbon steel vessels (two sets) | 0.7 to 103 m³ | 0.42 and 0.46 | 11-12 % | 0.7 |
| Stainless vessels | 0.7 to 103 m³ | 0.45 | 24 % | 0.7 |
| Packed tower shells, stainless | 2 to 102 m³ | 0.43 | 30 % | – |
| Centrifugal pumps | 2 to 2,270 m³/h | 0.47 | 23 % | 0.8 |
| Blowers (two kinds) | 70 to 8,500 m³/h | 0.48 and 0.51 | 36-40 % | 0.6 |
| Shell-and-tube exchangers, ordinary service | seven, 81 to 2,070 m² (step C1) | not fitted yet | – | 0.7 |
| Compressors | six, 112 to 2,983 kW, and 12 for hydrogen, 9 to 251 kg/h (step C1) | not fitted yet | – | 0.6 |

The EPA rows are installed prices, so their exponents hold for installed prices. The two exponents differ clearly for
vessels and pumps, so moving a price far in size is itself an error source. The price test (step C2) reports it.

Every price can be opened to see each source, its year, its size and what it became after the conversion.

### 3. Moving a price to today

Use the index of that kind of equipment, not a general one. All free, US Bureau of Labor Statistics:

| Index | 1998 | 2013 | 2025 | Used for |
|---|---|---|---|---|
| Heat exchangers and condensers (WPU1075) | 167.2 | 268.2 | 494.1 | exchangers |
| Metal tanks (WPU1072) | 124.8 | 191.4 | 388.8 | tanks, vessels, columns (EPA's manual uses the same index for steel vessels) |
| General purpose machinery (WPU114) | 147.2 | 218.3 | 358.4 | pumps, compressors, blowers |

A European price moves with the matching Eurostat index. Dollars become euros at the European Central Bank's rate of the
target year (1.130 in 2025). No location factor is applied, because no open one was found; the result says so.

### 4. From the equipment to the plant: factors by type, checked by phase

**Main route: each item × the factor of its type and material** gives the installed item.

| Equipment | Carbon steel | Stainless steel | Source |
|---|---|---|---|
| Pumps | 3.1 | 2.3 | Davis 2013; Harris |
| Vessels, drums, small | 3.1 | 2.0 | Davis; Harris |
| Large storage tanks | 1.7 | 1.5 to 2.0 | Davis; Harris |
| Shell-and-tube exchangers | 2.1 (one value for carbon and stainless, 1999) | 2.2 | Wooley 1999; Harris |
| Compressors, blowers | 1.6 | – | Davis; Harris |
| Columns | 3.0 (1999, without instruments) | 2.4 | Wooley 1999; Humbird 2011; FEED stripper system: 1.9 |
| Agitators | – | 1.5 | Davis; Harris |
| Evaporator with vapour recompression | – | 2.0 | Davis |
| Conveyors, hoppers, filters (solids) | 1.7 | 1.7 | Davis; Harris |
| Centrifuges (solids) | 1.6 | 1.6 | Davis |
| Boilers, packages, skids | 1.8 | 1.8 | Davis; Harris |

**Never on an EPA price:** those already hold the installation. The stainless factor is lower because the item itself
costs more while its foundations and labour do not. Small items take a higher factor than large ones; the vessel and
tank rows already show it, and step C1 collects the size beside every factor.

Then the plant: installed equipment × 1.175 (site, warehouse, extra piping) × 1.60 (construction indirects, engineering,
contingency, other), from Harris Table 5-3, each share shown and editable. Working capital is separate.

**Check route: equipment total × the factor of the plant's phases.**

| Plant or section | Existing site | New site | Of this, piping | Lang 1948 |
|---|---|---|---|---|
| Solids | 3.05 | 4.0 | 0.16 | 3.10 |
| Solids and fluids | 3.2 | 4.3 | 0.31 | 3.63 |
| Fluids (liquid, vapour) | **3.9** | **5.0** | 0.68 | 4.74 |

- **Where the numbers come from.** The EIA guide prints each cost item as a share of the delivered equipment cost, by
  phase. "New site" is the sum of all of them without working capital. "Existing site" leaves out buildings, yard and
  service facilities, and lowers fee and contingency in proportion; that cut is this proposal's own. Delivery adds 10 % to
  the purchased price. The guide names Lang as its basis; van Amsterdam traces the same shares to the handbook of
  Peters, Timmerhaus and West.
- **Test on the 92 real fluid plants:** 3.9 reproduces 60 of 92 within ±30 %, 5.0 reproduces 27. Their own median is 3.35.
  So 3.9 is probably somewhat high for a plant on an existing site; it is the default because it keeps the fluids and the
  solids on one published basis. No open real data test the two solids rows.
- **A mixed plant is split into sections.** Each section takes its own factor on its own equipment, as the EIA guide
  recommends, and the plant is the sum.
- **The two routes say the same.** With the plant multiplier of 1.88 above, solids equipment (1.6 to 1.7) gives 3.0 to 3.2,
  and carbon steel pumps and small vessels (3.1) give 5.8; stainless fluid equipment (2.0 to 2.3) gives 3.8 to 4.3.
- CHEPTA reads the phase class from the flowsheet: streams with solids, and the share of the equipment cost in units
  that handle them (crystallizer, filter, dryer, solids handling). The user can change it.
- **Both routes are always shown.** If they differ by more than 30 %, CHEPTA says so.
- **The range** combines the equipment range and the factor's scatter, as above. It is never printed narrower than
  −25 % / +35 %, and it says "class 4 estimate".
- **Few items, wide range:** a plant with one item holding more than half of the equipment cost gets a warning, because
  errors no longer cancel.
- **Missing prices are named.** The total becomes "at least …" and is never used to rank routes.

### 5. Operating cost and economics

Unchanged from the accepted version: utilities from CHEPTA's duties with the user's prices, no default prices; capital
recovery, cost per kg of product, net present value and payback by EPA's formulas.

### 6. Interface

```js
CHEPTA.costUnit(block, { sys, year: 2025, currency: "EUR", myData })
// → { purchased, range: { low, high, from }, currency, year,
//     basis: "real prices" | "one real price" | "quote formula" | "stand-in" | "built up" |
//            "European unit cost" | "your price" | "missing",
//     evidence: [ { kind, source, size, material, year, printed, moved_to_target } ],
//     installed, factor: { value, type, material, source }, compare: { doe1998 }, status, warnings }
CHEPTA.costFlowsheet(project, result, { year, currency, factors, phases, prices, economics })
// → { equipment, plant, range, by_phase, items: [...], missing: [...], status, warnings }
```

The workbench gets a Cost tab: one row per unit (size, price, range, kind of evidence), its factor, the plant total by
both routes, and the missing items at the top.

### The general cost block (**accepted**)

> The maintainer: "We need also the conveyers, crushers and so on because maybe even if the equipment is not in chepta we can add it as a
> general block to add the cost".

Accepted by the maintainer on 2026-12-25, no code yet ([decision 2026-12-25-03](../docs/decisions/2026-12-25-03-missing-equipment.md)). **A cost item is a piece of equipment
with a cost and no simulation.**

**What the user gives.**

| Field | Example | Needed |
|---|---|---|
| name | K-101 | yes |
| kind of equipment, from the list of kinds with a route, or "other" | belt conveyor | yes |
| size with its unit; the unit belongs to the kind | 24 in wide, 20 m long | unless a price is typed |
| material | carbon steel | no; else "not given", priced as the evidence prints it |
| number | 2 | no; 1 |
| own price of one unit, its currency and year, purchased or installed | 45,000 EUR, 2024, purchased | no; it wins (kind F) |
| electric power of one unit | 7.5 kW | no |
| plant section, or a block it stands beside | solids handling | no |

**How its price is found.** By the same function, in the same order and with the same refusals as for simulated equipment: the user's price, real prices, a quote formula, a published formula, a stand-in, built up, else no
price. It says which one, with the range and the evidence. "Other" has only the user's price. A formula "not tested" is shown beside the item and never enters a total.

**Lang factor.** By type: the factor of its kind (solids handling 1.7, boilers and packages 1.8, and so on). A price typed as installed gets none. By phase: each kind has a default phase (conveyors, mills, dryers: solids; chillers,
turbines: fluids), counted to the section it is put in; the user can change it. That can move a plant from "fluids" to "solids and fluids", and CHEPTA says so.

**Electric power.** Number × power × operating hours × the user's price of electricity goes into the operating cost, on a line of its own. No power given: the line says "not given", never zero. No power is estimated.

**Without a price** the item stays in the list, marked "no price", with the reason. The plant total then reads "at least ...", as for simulated equipment, and is not used to compare routes.

**It must not touch the balance.** The items are not blocks. They live in `cost.items` of the project file, beside `flowsheet`, not in it: `flowsheet` refuses unknown keys (`src/flowsheet/document.js`), and a block type (`registerUnit`, `src/units/units.js`)
must have ports, a solver and a closed balance. So the solver never sees them, and a file without items is written as today. Tests: the solved result is equal, byte for byte, with and without items; an item cannot be the end of a stream; a power given
here is never added to an energy stream.

```json
"cost": { "items": [
  { "id": "K-101", "kind": "belt-conveyor", "size": { "width_in": 24, "length_m": 20 }, "material": "carbon steel", "number": 2, "power_kW": 7.5, "section": "solids" },
  { "id": "X-1", "kind": "other", "note": "bagging line", "price": { "value": 180000, "currency": "EUR", "year": 2024, "basis": "purchased" } } ] }
```

**In the workbench.** In the Cost tab, under the simulated equipment, a table "Other equipment" with a button "Add equipment": kind, size, number, price, range, evidence. On the drawing, if wanted, a grey box with a dashed border and the price tag as symbol,
without ports; it can stand anywhere and is only a view of the same list entry. Deleting a block never deletes an item.

**In the command line.** `chepta run project.chepta.json` solves as today; the cost request (step C4) reads `cost.items` and returns them with `"simulated": false`. An assistant can add an item to the file by hand.

**Step.** After C4: C4b, the list and the command line (done 2026-12-26); the drawing with C6.

**Questions for the maintainer** (all five answered as recommended, 2026-12-25)

1. A list in the Cost tab first, the symbol on the drawing later? Recommended: yes.
2. May an item be priced by a **provisional** route (boilers, dryers, conveyors)? Recommended: yes, marked, and counted in the total.
3. "Other" with a typed price: which installation factor? Recommended: ask the user; the default is 1.7 (solids) or 1.8 (package), whichever the user picks.
4. If the power is not given, may CHEPTA suggest one? Recommended: no, only "not given".
5. A typed price without a year? Recommended: refuse; the year is needed to move it to today.

## What each unit has today

State before the price test; where the two differ, the table under "What the price test showed" holds.

| Unit | Evidence now | State |
|---|---|---|
| Storage tanks | EPA (installed), NREL lists, weight route | ready, but the sources lie up to a factor of 2 apart |
| Vessels, drums, decanters | EPA (installed; carbon and stainless, to 103 m³), Humbird (stainless); above 200 bar one clad drum and two small seamless vessels | ready at low pressure, but **EPA prints no pressure class** for its vessels, so where "low" ends is not known; high pressure through the weight route, to be tested on the three prices |
| Centrifugal pumps | EPA quotes, Davis, EU average prices; high pressure: EPA to 34 bar, two pumps above 200 bar | ready to 34 bar |
| Packed columns | EPA: tower shells, packing, distributors, support plates | ready up to 102 m³ of shell |
| Blowers, agitators, small parts | EPA, Harris | ready |
| Boilers, electric boilers, heat pumps, vapour recompression | Danish and Dutch agency costs (accepted 2026-12-04) | ready |
| Shell-and-tube exchangers | seven prices for ordinary service, none marked as a quote, two of them with an unclear number of shells; built-up price brackets one (−23 % / +58 %) | **weak:** the first thing C2 must improve |
| Tray columns | three prices (1996, 2009), 3.5 to 4.3 m wide, stainless; else shell as a vessel, trays from the support-plate stand-in | **usable for a first estimate,** not tested |
| Compressors | formula from quotes above 1.5 MW, without motor; six prices, four of them air compressors below 1.5 MW; 12 hydrogen compressors, 11 of them without a printed year | **usable above 1.5 MW,** −40/+48 %; weak below |
| Fired heaters | formula from quotes, 10 to 50 MW, −25/+33 %; Harris hot-oil packages, Danish direct firing | usable above 10 MW |
| Crystallizers, evaporator bodies, membranes | EPA's membrane workbook: elements, housings, feed pumps to 500 psi; two evaporator packages and one evaporator effect | membranes ready (water service); evaporators weak; crystallizers **missing,** body as a vessel |

## What stays from the version accepted on 2026-12-04

European unit costs for energy units; an index that follows the place of the cost; a user's own price wins; no default
utility prices; plant-level reports as cross-checks; a missing cost is never zero; a unit or a simulation never waits
for its cost.

## Engineering basis

- J. T. Loh et al., DOE/NETL-2002/1169 (OSTI 797810): tables, and pages 1-2 on ICARUS.
- US EPA, Work Breakdown Structure cost models, 2023, and their GAC documentation (quotes averaged over vendors; results
  in 2021 dollars).
- Harris Group, NREL/SR-5100-60462 (2013), Section 5 and Appendix C; Davis et al., NREL/TP-5100-60223 (2013), Appendix A.
- G. Rochelle et al., GHGT-16 (2022), Tables 4 and 5; T. Wijoseno, *PM World Journal* 12(6) (2023), Appendix 1.
- M. F. van Amsterdam, MSc thesis, TU Delft (2018): Chapter 4, and Tables 3.1, 3.11 and 3.13, which reprint Lang 1948,
  Cran 1981 and Hand 1958. The originals are paywalled and were not read.
- US EIA, Engineering Economic Analysis Guide: Liquid Fuels Technologies (2015), Table 3; Y. A. Wain, *PM World Journal*
  3(10) (2014), Table 2, which reprints the AACE and Perry factors.
- N. Weiland, B. Lance, S. Pidaparti, ASME GT2019-90493 (OSTI 1601743), Table 2. US Government work.
- Roma Tre, manufacturing cost model for shell-and-tube exchangers (2016): the method of route D. It gives no comparison
  with real prices.
- Eurostat Comext DS-045409; BLS producer price indexes through FRED; ECB reference rates.

**Validation:**

1. Every transcribed value checked by a second reader and by a person's sample.
2. **Hold-out test:** each real price is predicted from the others in its family. Target: 8 of 10 within the printed
   range. If a family misses it, its range is widened, not hidden.
3. The plant total against a plant not used to build the method: Davis et al. 2013's capital summary (its equipment
   list is priced, so the two parts of the error can be separated).
4. An independent Python recomputation of indexes, exchange rates and totals within 1e-9.

## Effect on existing work

New `src/cost/` and `validation/data/cost/`; a cost section in `docs/DATA_RULES.md`; an optional `cost` section in
project files. Vessel weight is added to `src/sizing/`. Nothing existing changes.

## Alternatives considered

- **Textbook correlations (Turton, Seider, Towler, Woods).** Easy, and also printed in open articles. Kept out: the
  thesis found average errors of 33-71 % with them against its reference plants, and our source rule excludes them.
- **Tender awards as the main source.** EU award notices are free and searchable by equipment code. In 489 notices read
  by script, 84 % had a price but only 50 had any size in the notice text, and most of those were not process
  equipment. Kept as a background search.
- **Air-permit files with vendor quotes** (Alaska LNG): they price emission control, and one attached file is marked
  confidential. Not used.
- **Web shop prices and "cost guide" pages:** no traceable origin. Not used.

## Steps (each one pull request)

| # | Step | Test |
|---|---|---|
| C1 (done 2026-12-24) | Price and factor records (type, material, size) from EPA, Harris, Davis, Humbird, the EU pump review; the indexes; the rule text in DATA_RULES | second reading of every value; indexes against their source |
| C2 (done 2026-12-24, [result](../docs/decisions/2026-12-24-02-price-test.md); stopped for the maintainer) | **Price test before any interface:** the method of section 2 on every family, with the hold-out result, and both factor routes on Davis 2013, brought to the maintainer | the hold-out test |
| C3 (done 2026-12-26) | Shell thickness and weight in sizing, and the weight route | hand calculation; a published vessel weight |
| C4 (done 2026-12-26, [result](../docs/decisions/2026-12-26-06-cost-of-a-flowsheet.md)) | `costUnit` and `costFlowsheet` with both plant routes | Davis 2013; the HDA plant as the worked example |
| C5 (done 2026-12-27, [result](../docs/decisions/2026-12-26-10-operating-cost.md)) | Operating cost and economics | EPA's worked example |
| C6 | Cost tab and manual | interface checks |

C1 also takes the vendor-quote formulas, the support plates and the trade prices of tube and plate. C2 adds the drilling and
tube-fixing work to the built-up exchanger and tests it on every published exchanger price that can be found, not on one.
**C2 is a stop point:** if a
family's prices are not good enough, that is known before anything is built on them.

**Order with the other v0.8 work:** C1-C4, then heat integration (0031, steps A1-A3) together with C5, because both
need the utility prices, then C6, then the P&ID trial ([0034](0034-pid-draft.md)).

## Decisions for the maintainer

Answered 2026-12-23.

1. **The 1998 tables: comparison only.** Changed by the maintainer. The draft had kept them for the slope with size and as
   a last resort; both are gone.
2. **The price rule of section 2** (real prices set the level, the spread sets the range): accepted. The slope now also
   comes from real prices.
3. **Factors by equipment type and by phase**, not one factor. Changed by the maintainer. The first phase table (3.6, 3.5,
   3.5) was rejected the same day; section 4 has the new one.
4. **Textbook price formulas:** not used. Accepted.
5. **Stop after C2** and look at the price test together: accepted.
6. **Help with real prices** from the maintainer: withdrawn. There will be none, and nothing depends on them.

Answered 2026-12-24 ("I accept"):

7. **The phase factors of section 4:** 3.05 / 3.2 / 3.9 on an existing site and 4.0 / 4.3 / 5.0 on a new one, with "existing
   site" as the default: accepted.
8. **The order of evidence of section 1** where no real price is published: formula from quotes, stand-in part, built-up
   price, each with its own wider range and name: accepted.
