# 0032: Cost estimation: equipment prices from real open quotes, factors by equipment type and phase, an honest range

- **Status:** Accepted (the maintainer, 2026-12-23) with two changes, written in below: the 1998 tables are a comparison
  only, and the factors go by equipment type and by phase. It replaces the text accepted on 2026-12-04 (in
  this file's git history); what stays from it is listed under "What stays".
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

The search, the values read and the checks behind this text are in
[validation/data/searches/2026-12-23-cost-prices-deeper.json](../validation/data/searches/2026-12-23-cost-prices-deeper.json).
Nobody has yet checked those transcribed values a second time.

## The short answer

1. **±30 % is realistic for a whole plant, if the equipment prices are good.** A published list of 92 fluid-process plant
   costs (one site, 2017-2022) gives total cost and equipment cost side by side. One factor, the list's own median of
   3.35, reproduces 87 of the 92 within ±30 %. The textbook Lang factor of 4.74 reproduces 33.
2. **The equipment price is the weak part, not the factor.** A TU Delft thesis (2018) tried six factor methods on
   twelve plants. It concludes that the price database mattered more than the factors.
3. **There are more open prices than the first search found.** For vessels, tanks and pumps, sources that are 23 years
   apart agree within about ±30 % once each is moved to 2025 with an index for that kind of equipment.
4. **Heat exchangers, tray columns and compressors are still thin.** They need more real quotes. This is where the
   maintainer's own contacts and old projects would help most.
5. **The 1998 US tables are a comparison only.** They were generated with ICARUS, Aspen's cost program (the report says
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

Three things follow.

- **Equipment type tells more than phase.** In Cran's 90 plants the difference between phases is much smaller than the
  scatter inside each phase.
- **Size matters for the factor too.** In the 92 plants the smallest quarter has a median of 3.68 and the largest 3.16.
  In the NREL list a 3,800-gallon carbon steel vessel has 3.1 and a 250,000-gallon tank 1.7: piping and foundations do
  not shrink as fast as the item.
- **The range.** The 87-of-92 result is measured on the same plants that gave the median, all on one site, with their
  equipment cost known. A new plant will do worse. The scatter of the 92 factors (0.19 in ln) with an equipment total
  good to 0.20 in ln gives a range for 8 estimates out of 10 of about **−30 % to +42 %**, a class 4 estimate. With an
  exact equipment total it would be −22 % to +28 %.

### The equipment prices

All in 2025 US dollars, purchased. "DOE" is the 1998 table, "EPA" the 2021 averages of vendor quotes in EPA's
water-treatment cost workbooks, "Matches" a free website (2014).

| Item | DOE 1998 | EPA 2021 | Matches 2014 | Weight × EU price per kg | Highest / lowest |
|---|---|---|---|---|---|
| Carbon steel pressure vessel, 5.3 m³ (1,400 gal) | 56,000 | 55,300 ¹ | 77,400 | – | 1.40 |
| Carbon steel pressure vessel, 19 m³ (5,000 gal) | 95,000 | 115,500 ¹ | 125,000 | – | 1.32 |
| Carbon steel tank, 189 m³ | 132,100 | 94,200 | 120,100 | 70,100 | 1.89 |
| Carbon steel tank, 1,094 m³ | 339,000 | 264,300 | 375,800 | 261,100 | 1.44 |
| Centrifugal pump, 45 m³/h (200 gpm) | 10,000 | 16,400 | – | – | 1.64 |
| Centrifugal pump, 227 m³/h (1,000 gpm) | 21,200 | 24,800 | – | – | 1.17 |
| Shell-and-tube exchanger, 465 m², carbon steel | 183,500 | – | 239,200 | – | 1.30 |
| Shell-and-tube exchanger, 1,210 m², stainless tubes | 798,100 ² | 470,900 ³ | – | – | 1.69 |

¹ with stainless internals, so a bare vessel costs less. ² carbon steel price × the report's factor 1.67. ³ not EPA: the
Harris Group 2013 list.

A ratio of 1.7 between highest and lowest is +30 % / −23 % around the middle. So agreement is good for vessels and mid-size
pumps, acceptable for tanks, and **not proven for exchangers**: the one real price found is far below the table.

This table is a comparison, nothing more: DOE and Matches are not independent evidence of a true price. DOE is a program's output; Matches names textbooks and
estimating manuals as references.

## Proposal

### 1. Four kinds of price evidence, never mixed silently

| Kind | Sources found | Use |
|---|---|---|
| **A. Real prices** (quotes, averages of quotes, purchases, awards) | EPA workbooks (14 files: vessels, tanks, pumps, blowers, packing, distributors, tower shells, valves, pipe, instruments); Harris Group/NREL lists (2009-2013, each with year of quote and size); Humbird 2017; FEED studies; EU pump review 2018 (average € prices); EU tender awards | **sets the price level** |
| **B. Weight × price per kg** | shell thickness and weight from CHEPTA's sizing; Eurostat trade value per kg, yearly to 2025 (steel tanks 6.51 €/kg, heat exchangers 24.81 €/kg for EU exports) | an independent check for tanks and large vessels; not for exchangers, where the trade code mixes plate, small and large units |
| **C. Program or textbook tables** | DOE/NETL 2002 (ICARUS); Matches 2014 | **comparison only.** DOE: may be shown beside a price, labelled "1998 program estimate, for comparison". Matches: compared by hand, "all rights reserved", never shipped |
| **D. The user's own quote** | My data | always wins |

Not every line in a report that has vendor quotes is a quote. The Harris list mixes quotes with that company's own
database, and PNNL's and NREL's other lists use Aspen for most items. Each record says which it is; an Aspen line is
kind C.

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
- **No real price: no price.** The unit is listed as missing and asks for the user's quote. The 1998 value may be shown
  beside it for comparison and is not added to the total.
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
| Shell-and-tube exchangers | one | – | – | 0.7 |
| Compressors | one or two | – | – | 0.6 |

The two exponents differ clearly for vessels and pumps, so moving a price far in size is itself an error source. The
price test (step C2) reports it.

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
| Shell-and-tube exchangers | to find | 2.2 | Harris |
| Compressors, blowers | 1.6 | – | Davis; Harris |
| Columns | to find | as vessels, 2.0 | FEED stripper system: 1.9 |
| Agitators | – | 1.5 | Davis; Harris |
| Evaporator with vapour recompression | – | 2.0 | Davis |
| Conveyors, hoppers, filters (solids) | 1.7 | 1.7 | Davis; Harris |
| Centrifuges (solids) | 1.6 | 1.6 | Davis |
| Boilers, packages, skids | 1.8 | 1.8 | Davis; Harris |

The stainless factor is lower because the item itself costs more while its foundations and labour do not. Small items
take a higher factor than large ones; the vessel and tank rows already show it, and step C1 collects the size beside
every factor.

Then the plant: installed equipment × 1.175 (site, warehouse, extra piping) × 1.60 (construction indirects, engineering,
contingency, other), from Harris Table 5-3, each share shown and editable. Working capital is separate.

**Check route: the whole equipment total × one factor for the plant's phases.**

| Plant | Factor | From |
|---|---|---|
| Fluids (liquid, vapour) | 3.6 | Cran's 90 plants, 3.15 inside the battery limits, plus 15 % off-sites |
| Solids and fluids | 3.5 | 3.04, plus 15 % |
| Solids | 3.5 | 3.00, plus 15 % |

- CHEPTA reads the phase class from the flowsheet: streams with solids, and the share of the equipment cost in units
  that handle them (crystallizer, filter, dryer, solids handling). The user can change it.
- **Lang's 1948 values** (3.10, 3.63, 4.74) are shown for comparison. 4.74 fails on the 92 fluid plants: it reproduces
  33 of 92, while 3.63 reproduces 78.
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
//     basis: "real prices" | "one real price" | "European unit cost" | "your quote" | "missing",
//     evidence: [ { kind, source, size, material, year, printed, moved_to_target } ],
//     installed, factor: { value, type, material, source }, compare: { doe1998 }, status, warnings }
CHEPTA.costFlowsheet(project, result, { year, currency, factors, phases, prices, economics })
// → { equipment, plant, range, by_phase, items: [...], missing: [...], status, warnings }
```

The workbench gets a Cost tab: one row per unit (size, price, range, kind of evidence), its factor, the plant total by both routes,
and the missing items at the top.

## What each unit has today

| Unit | Evidence now | State |
|---|---|---|
| Storage tanks | EPA quotes, weight route | ready |
| Vessels, drums, decanters | EPA quotes (carbon and stainless, to 103 m³), Humbird (stainless) | ready at low pressure; high pressure through the weight route, to be tested |
| Centrifugal pumps | EPA quotes, Davis, EU average prices | ready |
| Packed columns | EPA: tower shells, packing, distributors, support plates | ready up to 102 m³ of shell |
| Blowers, agitators, small parts | EPA, Harris | ready |
| Boilers, electric boilers, heat pumps, vapour recompression | Danish and Dutch agency costs (accepted 2026-12-04) | ready |
| Shell-and-tube exchangers | one usable Harris price | **weak:** one price |
| Tray columns | shell priced as a vessel; no real price for trays | **missing** until quotes come |
| Compressors | Davis: air compressors of 400 and 8,000 scfm; one FEED system; one 3 MW tender award | **weak** |
| Fired heaters | Harris hot-oil packages, Danish direct firing | weak |
| Crystallizers, evaporator bodies, membranes | not searched in depth this time (EPA has a membrane workbook, unopened) | user's quote |

## What stays from the version accepted on 2026-12-04

European unit costs for energy units; an index that follows the place of the cost; the user's quote wins; no default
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
| C1 | Price and factor records (type, material, size) from EPA, Harris, Davis, Humbird, the EU pump review; the indexes; the rule text in DATA_RULES | second reading of every value; indexes against their source |
| C2 | **Price test before any interface:** the method of section 2 on every family, with the hold-out result, and both factor routes on Davis 2013, brought to the maintainer | the hold-out test |
| C3 | Shell thickness and weight in sizing, and the weight route | hand calculation; a published vessel weight |
| C4 | `costUnit` and `costFlowsheet` with both plant routes | Davis 2013; the HDA plant as the worked example |
| C5 | Operating cost and economics | EPA's worked example |
| C6 | Cost tab and manual | interface checks |

A search for more exchanger, tray-column and compressor quotes, and for carbon steel factors of exchangers and columns, runs beside C1 and C2. **C2 is a stop point:** if a
family's prices are not good enough, that is known before anything is built on them.

**Order with the other v0.8 work:** C1-C4, then heat integration (0031, steps A1-A3) together with C5, because both
need the utility prices, then C6, then the P&ID trial ([0034](0034-pid-draft.md)).

## Decisions for the maintainer

Answered 2026-12-23.

1. **The 1998 tables: comparison only.** Changed by the maintainer. The draft had kept them for the slope with size and as
   a last resort; both are gone.
2. **The price rule of section 2** (real prices set the level, the spread sets the range): accepted. The slope now also
   comes from real prices.
3. **Factors by equipment type and by phase**, not one factor. Changed by the maintainer. The numbers in section 4 are
   the coordinator's reading of open sources; they are checked in C1 and judged with the price test in C2.
4. **Textbook price formulas:** not used. Accepted.
5. **Stop after C2** and look at the price test together: accepted.
6. **Help with real prices** for shell-and-tube exchangers, tray columns and compressors (size, material, pressure, price,
   year; no company or project names): accepted.
