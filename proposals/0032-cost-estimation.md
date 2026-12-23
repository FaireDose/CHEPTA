# 0032: Cost estimation: equipment prices from several independent open sources, one plant factor, an honest range

- **Status:** Revised draft (2026-12-23), waiting for the maintainer. It replaces the text accepted on 2026-12-04 (in
  this file's git history); what stays from it is listed under "What stays".
- **Author(s):** the CHEPTA coordinator (Claude Code); first version by worker Z
- **Discussion:** pull request #291
- **Roadmap item:** Cost engineering track E2, E3, E4, E6; release plan **P5** (v0.8)

> The maintainer, 2026-12-23: "we stopped the cost estimation but this needs to be redone. […] I think it is hard to get
> numbers ok because these are kept by companies but maybe you find something deeper hidden. In addition we can have
> just a 30+/-% estimation using the Lange factors but then the numbers for the main equipment and parts need to be very
> good."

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
5. **The accepted fallback breaks our own rule.** The DOE/NETL 1998 tables were generated with ICARUS, Aspen's cost
   program (the report says so). The rule accepted on 2026-12-04 says Aspen outputs are never taken. Decision 1 settles it.

## What the evidence shows

### The plant factor

| Source | What it gives | Result |
|---|---|---|
| Wijoseno, *PM World Journal* 12(6), 2023, Appendix 1: 92 plants, Balikpapan (Indonesia), 12 M$ to 1.1 G$ | total plant cost and total equipment cost of each | factor 2.55 to 5.00, median 3.35 |
| Rochelle et al., GHGT-16, 2022 (OSTI 2397337): FEED study of a CO₂ capture plant, class 2, 698 M$ | direct cost of each system, split into equipment, foundations, piping, steel, instruments | equipment 183 M$ of 384 M$ direct: 2.1 direct, 3.8 for the whole project |
| Harris Group for NREL, 2013 (SR-5100-60462), Table 5-2 | installation factor by equipment kind | vessels 2.0, exchangers 2.2, pumps 2.3, compressors 1.6, field tanks 1.5 (stainless) |

The 87-of-92 result is measured on the same plants that gave the median, all on one site, with their equipment cost
known. A new plant will do worse. Combining the scatter of the 92 factors (0.19 in ln) with an equipment total good to
0.20 in ln gives a range for 8 estimates out of 10 of about **−30 % to +42 %**. That is a class 4 estimate. If the
equipment total were exact it would be −22 % to +28 %.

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
| Shell-and-tube exchanger, 1,288 m², stainless tubes | 849,800 ² | 470,900 ³ | – | – | 1.80 |

¹ with stainless internals, so a bare vessel costs less. ² carbon steel price × the report's factor 1.67. ³ not EPA: the
Harris Group 2013 list.

A ratio of 1.8 between highest and lowest is +34 % / −25 % around the middle. So agreement is good for vessels and mid-size
pumps, acceptable for tanks, and **not proven for exchangers**: the one real price found is far below the table.

DOE and Matches are not independent evidence of a true price. DOE is a program's output; Matches names textbooks and
estimating manuals as references.

## Proposal

### 1. Four kinds of price evidence, never mixed silently

| Kind | Sources found | Use |
|---|---|---|
| **A. Real prices** (quotes, averages of quotes, purchases, awards) | EPA workbooks (14 files: vessels, tanks, pumps, blowers, packing, distributors, tower shells, valves, pipe, instruments); Harris Group/NREL lists (2009-2013, each with year of quote and size); Humbird 2017; FEED studies; EU pump review 2018 (average € prices); EU tender awards | **sets the price level** |
| **B. Weight × price per kg** | shell thickness and weight from CHEPTA's sizing; Eurostat trade value per kg, yearly to 2025 (steel tanks 6.51 €/kg, heat exchangers 24.81 €/kg for EU exports) | an independent check for tanks and large vessels; not for exchangers, where the trade code mixes plate, small and large units |
| **C. Program or textbook tables** | DOE/NETL 2002 (ICARUS); Matches 2014 | DOE: how price changes with size, and the only value where A is empty, labelled "program estimate". Matches: compared by hand only, "all rights reserved", never shipped |
| **D. The user's own quote** | My data | always wins |

Not every line in a report that has vendor quotes is a quote. The Harris list mixes quotes with that company's own
database, and PNNL's and NREL's other lists use Aspen for most items. Each record says which it is; an Aspen line is
kind C.

**Harris Group's sizes need care:** some items print a duty and no area. Those are not taken.

### 2. From evidence to one price (this answers the deferred decision 2)

The maintainer said on 2026-12-04: "we judge after we have the data and we see what we have". With what we have now:

- the **slope** (how price grows with size) comes from the family's own real prices when they span a factor of 3 in
  size, otherwise from the DOE table;
- the **level** comes from real prices only: the middle (geometric mean) of the real prices nearest in size, each
  first moved to the target size along the slope;
- the **range** is the spread of the evidence around that price, and never narrower than ±30 % for one item;
- one real price only: the range is −40 % to +60 %, marked "one price". No real price: "program estimate, no range";
- materials are not mixed: carbon and stainless steel have separate records, and a ratio between them is used only when
  one source prices both (EPA does for vessels).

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

### 4. The plant cost

- **Default:** total equipment × one factor for a fluid plant: **3.4**, usable from 2.7 to 4.5 (the middle 8 of 10 of
  the 92 plants), with the source shown. The user can type another.
- **Second route, always shown beside it:** each item × its own installation factor (Harris Table 5-2), then the
  indirect costs in the proportions of the FEED study. If the two differ by more than 30 %, CHEPTA says so.
- **The range** combines the equipment range and the factor's scatter, as above. It is never printed narrower than
  −25 % / +35 %, and it says "class 4 estimate".
- **Few items, wide range:** a plant with one item holding more than half of the equipment cost gets a warning,
  because errors no longer cancel.
- **Missing prices are named.** The total becomes "at least …" and is never used to rank routes.

### 5. Operating cost and economics

Unchanged from the accepted version: utilities from CHEPTA's duties with the user's prices, no default prices; capital
recovery, cost per kg of product, net present value and payback by EPA's formulas.

### 6. Interface

```js
CHEPTA.costUnit(block, { sys, year: 2025, currency: "EUR", myData })
// → { purchased, range: { low, high, from }, currency, year,
//     basis: "real prices" | "one real price" | "program estimate" | "European unit cost" | "your quote",
//     evidence: [ { kind, source, size, material, year, printed, moved_to_target } ], status, warnings }
CHEPTA.costFlowsheet(project, result, { year, currency, factor, prices, economics })
// → { equipment, plant, range, second_route, items: [...], missing: [...], status, warnings }
```

The workbench gets a Cost tab: one row per unit (size, price, range, kind of evidence), the plant total by both routes,
and the missing items at the top.

## What each unit has today

| Unit | Evidence now | State |
|---|---|---|
| Storage tanks | EPA quotes, DOE table, weight route | ready |
| Vessels, drums, decanters | EPA quotes (carbon and stainless, to 103 m³), Humbird (stainless), DOE | ready at low pressure; high pressure through the weight route, to be tested |
| Centrifugal pumps | EPA quotes, DOE, EU average prices | ready |
| Packed columns | EPA: tower shells, packing, distributors, support plates | ready up to 102 m³ of shell |
| Blowers, agitators, small parts | EPA, Harris | ready |
| Boilers, electric boilers, heat pumps, vapour recompression | Danish and Dutch agency costs (accepted 2026-12-04) | ready |
| Shell-and-tube exchangers | one usable Harris price, DOE | **weak** |
| Tray columns | DOE only for trays | **weak** |
| Compressors | DOE; one FEED system; one 3 MW tender award | **weak** |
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
- M. F. van Amsterdam, MSc thesis, TU Delft (2018), Chapter 4.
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
| C1 | Price records from EPA, Harris, Davis, Humbird, the EU pump review; the indexes; the rule text in DATA_RULES | second reading of every value; indexes against their source |
| C2 | **Price test before any interface:** the method of section 2 on every family, with the hold-out result, brought to the maintainer | the hold-out test |
| C3 | Shell thickness and weight in sizing, and the weight route | hand calculation; DOE's printed weights |
| C4 | `costUnit` and `costFlowsheet` with both plant routes | Davis 2013; the HDA plant as the worked example |
| C5 | Operating cost and economics | EPA's worked example |
| C6 | Cost tab and manual | interface checks |

A search for more exchanger, tray-column and compressor quotes runs beside C1 and C2. **C2 is a stop point:** if a
family's prices are not good enough, that is known before anything is built on them.

**Order with the other v0.8 work:** C1-C4, then heat integration (0031, steps A1-A3) together with C5, because both
need the utility prices, then C6, then the P&ID trial ([0034](0034-pid-draft.md)).

## Decisions for the maintainer

1. **The DOE 1998 tables (ICARUS output).** Keep them only for the slope with size, and as a labelled "program
   estimate" where no real price exists. Recommended. The strict alternative is to drop them: tray columns and most
   compressors then have no price.
2. **The price rule of section 2** (slope, level from real prices, range from the spread). Recommended.
3. **The plant factor 3.4 with the range 2.7 to 4.5**, and the second route shown beside it. Recommended.
4. **Textbook correlations printed in open articles.** Recommended: not used, not even as a check in the product.
5. **Stop after C2** and look at the price test together before building the rest. Recommended.
6. **Help with real prices.** Any quote or purchase the maintainer may share for shell-and-tube exchangers, tray
   columns and compressors: size, material, pressure, price and year are enough. Company and project names are not
   needed and should be left out.
