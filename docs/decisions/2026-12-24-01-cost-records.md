# 2026-12-24-01: the cost records (proposal 0032, step C1)

Branch `claude/cost-records-c1`. Data, a check script, a test and rules; nothing in the engine or the interface.

## What the maintainer decided

2026-12-24, on decisions 7 and 8 of proposal 0032: "I accept". The phase factors (3.05 / 3.2 / 3.9 on an existing site,
4.0 / 4.3 / 5.0 on a new one, "existing site" the default) and the order of evidence where no real price is published
(formula from quotes, stand-in part, built-up price).

## What was built

`validation/data/cost/`, with the rules in docs/DATA_RULES.md section 14:

| File | Holds |
|---|---|
| `prices.json` | 426 published prices, each with its design pressure and temperature or "not stated"; 269 are EPA averages |
| `formulas.json` | 13 formulas of Weiland 2019, 10 from quotes and 3 (motors) from a program, with the pressure and temperature of the quotes |
| `trade-prices.json` | Eurostat export value per kg, 12 customs codes, 2009-2025 |
| `factors.json` | 67 installation factors by type, material and size; the phase factors with their item shares |
| `indexes.json` | three US and three EU price indexes; the ECB rate |
| `sources.json`, `second-reading.json` | 22 sources with their terms; what was read twice, and how |

The search is in `validation/data/searches/2026-12-24-cost-prices-c1.json`.

| Equipment | Prices | Sizes |
|---|---|---|
| Storage tanks | 46 | 3.8 to 4,540 m³ |
| Pressure vessels | 29 | 0.08 to 670 m³; two by their length (22 and 27 ft) |
| Pumps | 126 | 0.45 to 3,660 m³/h (six are averages by power class) |
| Blowers | 34 | 68 to 93,400 m³/h |
| Compressors | 18 | six of 112 to 2,980 kW, one of them by its flow (8,000 scfm); 12 for hydrogen, 9.2 to 251 kg/h |
| Shell-and-tube exchangers | 13 | 81 to 2,070 m²; seven for ordinary service, six near 3,000 psig |
| Plate exchangers | 3 | 72 to 117 m² |
| Tray columns | 3 | 3.5 to 4.3 m wide; one is a package of two columns |
| Column shells | 29 | 0.5 to 102 m³ |
| Distributors, redistributors, support plates, packing | 52 | 0.018 to 7.3 m² |
| Membrane elements and housings | 15 | 4 to 18 inch |
| Agitators | 37 | 0.25 to 597 kW |
| Others (filters, conveyors, centrifuges, evaporators, absorbers, cooling tower, boiler, heater, bin) | 21 | |

## What the second reading changed

All the values agree between the two readings. What was wrong was their **meaning**:

1. **EPA's prices are installed prices.** They hold delivery, installation and the contractor's overhead and profit, and some
   averages hold RSMeans figures (EPA manual, section D.4). 0032 had called them purchased. An installation factor on them
   would count the installation twice.
2. **The one Harris exchanger of 1,210 m² is four units of 302 m²** at 63,900 USD each.
3. **The motor formulas are from Aspen,** not from quotes: comparison only.
4. **The geared compressors were quoted for 245 to 345 bar,** not up to 250 bar.

Changed in 0032: the price table; pumps now agree within about ±10 %, vessels and tanks only within ±20 to ±40 %;
the built-up exchanger is −23 % / +58 % (was −42 % / +37 %). The plant factors and the phase factors did not change.

## The new search

- **Exchangers:** five new prices for ordinary service (880 to 22,278 ft², stainless tubes), all from one 1999 NREL report.
  They are a contractor's project experience, not quotes, and for two of them the printed area needs more than one shell.
  One steam generator of 868 ft² was in the Harris list already.
- **Tray columns:** three, 11.5 to 14 ft wide, stainless. No price of a single tray.
- **Compressors below 1.5 MW:** four air compressors, and two blowers of 642 and 1,000 hp.
- **Factors that were "to find":** columns in carbon steel 3.0, shell-and-tube exchangers 2.1 (one value for carbon and
  stainless), both from 1999 and without instruments.
- 4,782 EU award notices gave no usable price. The last two rounds of queries found nothing, so the search stopped.

**High pressure and other conditions** (the second part of the search):

- **Vessels:** two seamless steel vessels for 5,500 and 7,770 psi (379 and 536 bar), quotes of 2006. With the clad drum
  of the Harris list that makes three above 200 bar, and none between 21 and 200 bar.
- **Compressors:** 12 for hydrogen, to 414-950 bar. For 11 of them the report does not print the year of the price. It
  lies between 2005 and 2008, which moves the price by −9 to +4 % against the 2006 used here; the records say so.
- **Pumps:** one of 8.5 gpm at 3,750 psi (259 bar), a quote of 2014.
- **Exchangers:** nothing new. Six near 3,000 psig were in the records already.
- **EPA's vessels have no pressure class** in any of the 14 manuals or in the workbooks. Their design pressure is
  "not stated".
- The targets and modelled costs of the US hydrogen programme were not taken: they are not prices.

Only 15 of the 426 records state a design pressure, and none a design temperature. Another 150 print a discharge or
operating pressure, which is kept in a field of its own.

## What C2 must look at

- How to use an installed EPA price. Its multiplier is known only as 1.03 to 1.73.
- The real prices disagree. A 250,000-gallon carbon steel tank is 508,000 USD of 2025 from the Harris database and about
  half of that, installed, from EPA. Two exchangers of similar size differ by about 2.
- Plastic and membrane items have no index in the plan.
- Up to which pressure an EPA vessel price holds: the source does not say.
- Whether the weight route meets the three high-pressure vessel prices. Two of them also print a price per lb of steel.

## What a person must check

Compare these with the source (page numbers are those of the PDF file; links in `sources.json`):

| # | Value | Where |
|---|---|---|
| 1 | EPA unit costs include delivery, installation, overhead and profit; multipliers 1.03 to 1.73, average 1.36 | EPA packed tower manual, pages 86-88 |
| 2 | 3,255 ft², 63,900 USD, 2012 (E-306) | Harris 2013, page 76 |
| 3 | 13,020 ft², 255,600 USD, 2013 (E-305) | Harris 2013, page 74 |
| 4 | 4,146 ft², 86,174 USD, 1996 (H-505) | Wooley 1999, pages 85 and 92 |
| 5 | 880 ft², 29,544 USD, 1996 (H-504) | Wooley 1999, pages 85 and 92 |
| 6 | Tray column 13.5 ft, 32 trays, 636,976 USD, 1996 (D-501) | Wooley 1999, pages 85 and 92 |
| 7 | Package of two tray columns, 3,407,000 USD, 2009 (D-501) | Humbird 2011, page 110; text on page 56 |
| 8 | Two compressors of 700 hp, 405,000 USD, 2009 (M-507) | Humbird 2011, page 110 |
| 9 | CO₂ blower 642 hp, 1,360,000 USD; compressor 2,465 hp, 2,680,000 USD | Red Trail 2017, pages 150, 151, 158 |
| 10 | Carbon steel vessel with stainless internals, 6,800 gal, 86,885 USD | EPA workbook `WBS_IX_PFAS_03162023.xlsm`, sheet Cost Data, row 248 |
| 11 | Steel tank 289,000 gal, 178,208 USD | EPA workbook `WBS_IX_PFAS_03162023.xlsm`, sheet Cost Data, row 1089 |
| 12 | Stainless support plate 3.6 m², 7,158 USD | EPA packed tower workbook, sheet Cost Data, row 1078 |
| 13 | Geared compressor 1,230,000 and 0.3992; barrel 6,220,000 against 6,202,000 | Weiland 2019, pages 12 and 10 |
| 14 | Factors: carbon steel column 3.0, exchangers 2.1 | Wooley 1999, page 56 |
| 15 | Item shares by phase | EIA 2015, page 11 |
| 16 | Vessel 16 in × 27 ft, 7,770 psi, 18,000 USD; three vessels 20 in × 22 ft, 5,500 psi, 56,200 USD | Nexant 2008, page 64 |
| 17 | Hydrogen compressors, for example 100 kg/h, 385,000 USD | Nexant 2008, page 76, Table 2-22 |
| 18 | Pump 8.5 gpm, 3,750 psi, 22,212 USD | Ohio thesis 2015, pages 114 and 116 |

## Not done

- The BLS indexes of 2025 have one source only (FRED): the BLS interface refused, and the other copy ends in January.
- Vendor quotes behind the averages and formulas are not published, so no origin can be checked further.
- A carbon steel exchanger with a published price was not found.

## Equipment against condition

What each condition has today. "Price": a published price was found. "Formula" or "weight route": no price, only that.
"Nothing": neither, so C2 must refuse a price or say that it is a price for ordinary service. "–": does not apply.
Ordinary means up to about 20 bar and carbon steel or 304/316.

| Equipment | Ordinary | Above 20 bar | Vacuum | High temperature | Low temperature | Other materials |
|---|---|---|---|---|---|---|
| Storage tanks | price | – | nothing | nothing | nothing | price: glass-lined (two) |
| Pressure vessels, drums | price; EPA's without a pressure class | price: three above 200 bar and one air receiver at 21 bar; between them the weight route | price: one, 670 m³ | nothing | nothing | price: one drum clad with 316L; else the weight route |
| Column shells | price (EPA, water stripping) | weight route | nothing | nothing | nothing | price: glass-fibre plastic |
| Tray columns | price: three | weight route | nothing | nothing | nothing | nothing |
| Shell-and-tube exchangers | price: seven | price: six near 3,000 psig | nothing | formula: compact recuperator only | nothing | nothing; weight route for titanium or nickel tubes not tried |
| Plate exchangers | price: three | nothing | nothing | nothing | nothing | nothing |
| Air coolers | nothing | formula: CO₂ at 54 to 100 bar | – | nothing | nothing | nothing |
| Pumps | price | price: EPA to 34 bar, one of 1,200 gpm near 207 bar, one of 8.5 gpm at 259 bar | – | nothing | nothing | price: duplex (one of 300 gpm; the head of the 259 bar pump) |
| Compressors | price: five for air | price: 12 for hydrogen, one for CO₂ (105 bar); formula: CO₂, 210 to 345 bar | nothing (vacuum pumps) | nothing | nothing | nothing |
| Blowers | price | – | nothing | nothing | nothing | nothing |
| Fired heaters, boilers | price: one hot-oil heater | price: one boiler (62 bar steam); formula: CO₂ heaters, 230 to 310 bar | – | formula: to 730 °C | – | nothing |
| Evaporators | price: two packages | – | nothing | – | – | price: titanium (one) |
| Agitators, filters, centrifuges, conveyors | price | nothing | nothing | nothing | nothing | nothing |
