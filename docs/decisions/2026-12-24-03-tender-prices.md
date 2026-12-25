# 2026-12-24-03: contract prices from public tenders

Branch `claude/cost-tender-prices-c2b`. Records, a check script, a test and rules; nothing in the engine or the interface.

## In short

- **158 real contract prices** are recorded: 152 from Ukraine (122 tenders of 49 buyers, 2016 to 2026), 5 from the United
  States, 1 from Czechia. Each has its tender link, date, price without VAT, dollar price and number of bids.
- **They fill holes.** Air coolers had no price at all. Between 21 and 200 bar there are now 22 prices with a printed
  design pressure, 21 of them Ukrainian.
- **Inside Ukraine the kinds become testable.** Shell-and-tube exchangers: median error 28 % with a whole buyer
  left out, 88 % of the prices within ±60 %. Tanks, plate exchangers and air coolers stay far from that (38 to 50 %).
- **Ukrainian prices are much lower than the US prices we have:** for simple steel
  equipment about 0.3 to 0.6 of them. Only air receivers compare the same thing: 0.44 (5 against 2 prices). So the two must not be mixed into one level.
- **±30 % for one item is near the limit.** The same size and pressure, bought in different contracts, already differs so
  much that a median error of about 27 % is left for any method that knows only kind and size.
- **Still too few:** tray columns (1), plain vessels above 21 bar (4), pumps for process duty; agitated vessels (none).

## May the prices be reused?

| Portal | Answer | The words |
|---|---|---|
| Prozorro, Ukraine | **yes**, with a link to the source | below |
| TED, European Union | **yes** | "Unless otherwise noted, the procurement notices published in the Supplement to the Official Journal of the European Union can be freely reused, for commercial or non-commercial purposes." ([legal notice](https://ted.europa.eu/en/legal-notice)) |
| USAspending, United States | **yes** | "The data on this site is available to copy, adapt, redistribute, or otherwise use for non-commercial or for commercial purposes, subject to the Limitation on Permissible Use of Dun & Bradstreet, Inc. Data" ([licensing](https://www.usaspending.gov/about?section=licensing)). Names and addresses of suppliers can be Dun & Bradstreet data: none is recorded |
| Contracts Finder, United Kingdom | yes, but nothing usable found | "All content is available under the Open Government Licence v3.0 except where otherwise stated." |
| CanadaBuys, Canada | yes, but nothing usable found | Open Government Licence – Canada |
| India (eprocure.gov.in, gem.gov.in) | **not clear: nothing recorded** | "All rights reserved", login; the second site did not answer |
| Australia (tenders.gov.au) | not read | access refused, not pursued |

Prozorro, [open data page](https://prozorro.gov.ua/openprocurement), read 2026-12-24: «Дані Єдиної системи електронних
закупівель є дозволеними для їх подальшого вільного використання та поширення. Будь-яка особа може вільно копіювати,
публікувати, поширювати, використовувати, у тому числі в комерційних цілях, у поєднанні з іншою інформацією або шляхом
включення до складу власного продукту, публічну інформацію у формі відкритих даних з обов'язковим посиланням на джерело
отримання такої інформації.» In English: the data of the system may be freely reused and spread; anyone may copy, publish,
spread and use them, also commercially and inside a product of their own, with a link to the source.

- The Law of Ukraine "On Access to Public Information", article 10-1, says the same. The parliament's site asked for proof
  of being human; that was not bypassed, and the text was read at
  [protocol.ua](https://protocol.ua/ua/pro_dostup_do_publichnoi_informatsii_stattya_10_1/).
- Against it: the Open Contracting Partnership's registry notes "The publisher has not declared a license."
- **The files attached to a tender** (drawings, contracts) can have other owners. Only facts are recorded from them (size,
  pressure, material); no file is stored or copied.

## What was recorded

Prices without VAT, one unit, in dollars of 2025 (rate of the National Bank of Ukraine on the day of the contract, then
the US producer price index; contracts of 2026 stay in their own money). All Ukrainian; a buyer is one organisation.

| Kind | Prices (buyers) | Sizes | Pressure printed as design | At the middle size: lowest, median, highest |
|---|---|---|---|---|
| Shell-and-tube: heaters, coolers, condensers | 24 (13) | 0.83 to 200 m² | 8 to 25 bar | 42 m²: 7,900 / 15,700 / 38,000 $ |
| Shell-and-tube: multi-tube heater sections | 9 (4) | 14 to 57 m² | – (work at 10 bar) | 25 m²: 5,200 / 6,900 / 18,200 $ |
| Shell-and-tube, module on a frame | 2 (1) | 50 m² | 160 bar | 134,000 and 157,000 $ |
| Plate exchangers, stainless plates | 14 (3) | 2.3 to 130 m² | – (16 bar) | 27 m²: 1,400 / 3,700 / 10,000 $ |
| Plate exchanger, nickel alloy, sulphuric acid | 1 | 120 m² | 10 bar | 136,000 $ |
| Air coolers with fans | 12 (2) | 2,145 to 11,370 m² outside | 9 to 160 bar | 5,200 m²: 189,000 / 281,000 / 789,000 $ |
| Air cooler bundles without fans | 3 (2) | 558 to 2,977 m² | 6 and 40 bar | 1,040 m²: 22,000 / 29,000 / 35,000 $ |
| Pressure vessels and separators, by volume | 9 (2) | 0.9 to 200 m³ | 6 to 63 bar | 22 m³: 16,700 / 42,800 / 93,700 $ |
| Pressure vessels, by diameter | 3 (2) | 1.2 to 1.4 m | 18 to 62 bar | 22,000 to 32,000 $ |
| Air receivers | 5 (5) | 6.3 to 10 m³ | – (8 bar) | 7,700 to 12,100 $ |
| Separators, module with pipework and valves | 7 (2) | 0.5 to 2.8 m wide; one 4.8 m³ | 25 to 160 bar | 1.8 m: 272,000 / 348,000 / 444,000 $ |
| Gas absorber, module | 1 | 1.6 m wide | 86 bar | 1,114,000 $ |
| Column with 35 valve trays | 1 | 1.0 m wide | 25 bar | 98,000 $ |
| Tanks without pressure, horizontal | 22 (9) | 8 to 75 m³ | – | 24 m³: 4,400 / 8,300 / 57,000 $ |
| Tank, stainless, insulated | 1 | 60 m³ | – | 76,000 $ |
| Tanks, vertical, as a kit without erection | 2 (1) | 1,000 and 2,000 m³ | – | 92,000 and 163,000 $ |
| Compressors, air, screw | 14 (10) | 18 to 630 kW | – (7 to 14 bar) | 115 kW: 14,000 / 35,000 / 95,000 $ |
| Compressors, air, piston | 8 (3) | 45 and 55 kW | – (40 to 227 bar) | 17,000 to 133,000 $ |
| Turbo blowers | 5 (5) | 3,600 to 11,000 m³/h | – (0.4 to 0.6 bar) | 6,900 m³/h: 82,000 / 87,000 / 170,000 $ |
| Pumps, boiler feed | 4 (3) | 65 to 270 m³/h | – | 148 m³/h: 64,000 / 67,000 / 75,000 $ |
| Pumps, other | 5 (4) | 20 to 1,600 m³/h | – | 291 m³/h: 16,000 / 67,000 / 255,000 $ |

From elsewhere: a stainless vessel of 259 US gal at 1,500 psi (58,242 $, 2011, 13 bids); two stainless vessels of 500
litres; two stainless tanks of 10,000 US gal; two fuel tanks of 50,000 US gal (all US federal contracts); a Czech
storage vessel of about 40 m³, 1,667,900 CZK (its pressure is only in an attachment that is not open).

**VAT.** The price is the net amount of the contract record (98 prices), a line of the signed specification without VAT
(42), or the marked amount less 20 % (11); one is marked "without VAT". Records that contradict themselves were left out.
**What the price holds:** for 113 of them delivery to the buyer (DDP); the field `includes` says it each time.

## How far apart are the bidders?

Two different questions. "Median error left" is what remains when the middle of the group is known exactly.

| | Groups | Highest over lowest, median | Median error left |
|---|---|---|---|
| Bids for one contract, all kinds | 87 | 1.12 | 13 % |
| – shell-and-tube heaters and coolers | 11 | 1.18 | 17 % |
| – multi-tube sections | 4 | 1.12 | 9 % |
| – plate exchangers, stainless | 6 | 1.15 | 8 % |
| – air coolers | 11 | 1.03 | 8 % |
| – pressure vessels, by volume | 5 | 1.06 | 20 % |
| – air receivers | 5 | 1.11 | 10 % |
| – separator modules | 3 | 1.13 | 4 % |
| – horizontal tanks | 10 | 1.15 | 10 % |
| – screw compressors | 8 | 1.40 | 18 % |
| – piston compressors | 5 | 1.00 | 3 % |
| – boiler feed pumps | 3 | 1.08 | 6 % |
| **Same size and pressure, different contracts** | 16 | 1.29 | **27 %** |
| – horizontal tanks | 5 | 1.96 | 38 % |
| – multi-tube sections | 2 | 2.08 | 37 % |

The first figure flatters: the bids are the last ones after an auction, the bidders know the buyer's estimate, and a
contract with one bid (many) shows no spread. The last rows are nearer to what a cost estimate meets: details that
size and pressure do not show (steel, wall, coating, order size), and the market of the day.

## Preview: the price test of pull request 324 with these prices

Run in a scratch folder from branch `claude/cost-price-test-c2` as it is, method and pass rules unchanged. **That test is not
accepted yet, so this is a preview.** "Whole source out" means: each price is predicted without any price of its own source.
What counts as one source changes the answer, so both are shown.

The maintainer's target is now ±60 % for each kind and for the whole plant (told by the coordinator on 2026-12-24, instead of
±30 %). Both shares are shown; nothing in the method or the pass rules was changed for it. Each cell: median error; within
±30 %; within ±60 %; (prices tested).

| Kind of the test | New prices | Before | One **buyer** = one source | One **portal** = one source |
|---|---|---|---|---|
| Shell-and-tube, ordinary | 33 | 32 %; 50 %; 75 % (4) | **32 %; 47 %; 81 %** (36) | 208 %; 0 %; 20 % (20) |
| Shell-and-tube, near 3,000 psig | 2 | 63 %; 17 %; 33 % (6) | 62 %; 17 %; 50 % (6) | the same |
| Plate exchangers | 14 | one source only | 154 %; 6 %; 12 % (16) | 410 %; 0 %; 0 % (7) |
| Vessels, carbon steel | 7 | 72 %; 12 %; 38 % (8) | **50 %; 38 %; 56 %** (16) | the same, one buyer |
| Vessels, stainless | 2 | one source only | 73 %; 0 %; 33 % (3) | 37 %; 33 %; 67 % (3) |
| Tanks, carbon steel | 22 | 96 %; 18 %; 18 % (11) | 63 %; 32 %; 44 % (34) | 123 %; 18 %; 26 % (34) |
| Tanks, stainless | 2 | 66 %; 15 %; 45 % (20) | 53 %; 12 %; 58 % (24) | the same |
| Compressors, by power | 22 | 226 %; 0 %; 0 % (2) | 84 %; 11 %; 22 % (27) | 157 %; 7 %; 7 % (14) |
| Centrifugal pumps, water | 2 | 23 %; 67 %; 100 % (46) | 22 %; 62 %; 88 % (48) | the same |

By buyer, both kinds of vessel, shell-and-tube exchangers and compressors move from "not good enough" to "usable with a wide
range". By portal, only the vessels do. No kind reaches "good". The portal column is mostly
the difference between the countries, not scatter.

**Ukrainian prices alone, a whole buyer left out:**

| Kind | Prices, buyers | Median error | Within ±30 % | Within ±60 % |
|---|---|---|---|---|
| Shell-and-tube, all ordinary | 33, 14 | **28 %** | 53 % | **88 %** |
| – heaters, coolers, condensers only | 24, 13 | 27 % | 57 % | 91 % |
| Pressure vessels by volume, with air receivers (and the Czech one) | 15, 8 | 27 % (11 tested) | 55 % | 91 % |
| Screw compressors | 14, 10 | 31 % | 50 % | 79 % |
| Turbo blowers | 5, 5 | 24 % | 60 % | 100 % |
| Tanks, carbon steel | 22, 8 | 60 % (20 tested) | 35 % | 50 % |
| Plate exchangers | 14, 3 | 72 % (13 tested) | 15 % | 38 % |
| Air coolers | 12, 2 | 68 % (43 % with one price out) | 42 % | 50 % (67 %) |

- The groups below "all ordinary", and the vessels, screw compressors, blowers and air coolers, are mine, by type, not part of
  the test's rules.
- Two buyers often buy from the same maker, so buyers are not fully independent.
- Not in the test: modules (separators, absorber), vessels known only by diameter, the one tray column.
- The air coolers spread because their pressure (9 to 160 bar) and build differ; the test looks at size alone.

## Ukraine against other countries

One common slope with size and one factor between the countries, over the sizes both have, dollars of 2025:

| Kind | Ukrainian over US price | Prices | Is it like with like? |
|---|---|---|---|
| Air receivers | 0.44 (0.37 to 0.52) | 5 and 2 | yes, but both US prices are from one report |
| Tanks without pressure, carbon steel | 0.37 (0.30 to 0.45) | 23 and 12 | nearly; most US prices are EPA averages with the installation taken out |
| Pressure vessels, carbon steel | 0.56 (0.44 to 0.71) | 7 and 6 | partly: the US prices do not print a pressure |
| Air compressors, by power | 0.31 (0.24 to 0.40) | 9 and 3 | partly: three US prices, one report |
| Shell-and-tube exchangers | 0.26 (0.20 to 0.33) | 16 and 4 | **no:** catalogue heaters with brass or carbon steel tubes against process exchangers with stainless tubes |
| Plate exchangers | 0.14 (0.11 to 0.18) | 4 and 3 | cannot be told: three US prices of the 1990s |

The brackets are one standard error. **What can be said:** simple steel equipment costs about 0.3 to 0.6 of our US prices.
**What cannot:** how much is the country and how much the older US prices, many of them moved 12 to 29 years by an index.
Above 21 bar one US price exists (small, stainless), so nothing can be compared there. The one Czech vessel (40 m³,
75,000 $, pressure unknown) lies among the Ukrainian ones, but one price proves nothing. Western Europe: no price found.

## What is new in the format

`tender-prices.json` has the fields of `prices.json` plus `tender`: portal, country, number, link, buyer's register code,
procedure, how the price without VAT is known, rate, dollar price, number of bidders, all bids. It is a file of its own so
that nothing that reads `prices.json` changes, the test of pull request 324 included. `check_cost_records.py` learned the
units MPa, kgf/cm² and m³/h; `tender_prices.py` recomputes every number of this page that is not from the preview.

## Limits

- **Three state oil and gas buyers** (codes 30019775, 30019801, 00135390) account for 59 of the 152 Ukrainian prices, and for all the air
  coolers and all vessels above 21 bar.
- 50 of the 152 come from contracts with a single bid (43) or bought directly, without competition (7).
- The modules hold pipework, valves and instruments. They are not prices of a bare vessel.
- Working pressure is kept apart from design pressure, as section 14 of the data rules asks.
- The area of two exchangers comes from a type code and an open textbook (Cherkasy, 2025), others from the same code in
  another tender; `where` and `note` say so.
- Prozorro is not exhausted: at most 1,000 titles were read per query. Left out and why:
  `validation/data/searches/2026-12-24-tender-prices.json`. The nuclear-class tender UA-2024-11-06-006702-a is left out.
- In tender UA-2021-06-07-001393-b the record shows eight bids, up to 800,400 hryvnia for two units.

## For the maintainer to decide

1. **Accept contract prices as kind A?** Recommended: yes, they are signed prices, with bids and links.
2. **Mix them with the US prices?** Recommended: **no.** Keep a Ukrainian level of its own, shown as "Ukraine, public
   contracts". Where no other price exists (air coolers, 21 to 200 bar), show it with that name and do not present it
   as a Western price.
3. **What is one source in the price test?** Recommended: the portal when judging the level for another country, the buyer
   when judging an estimate inside Ukraine. Decide it before the test is run again.
4. **What does "±60 %" ask for?** Recommended: at least 8 of 10 prices within it, a whole source left out, the share the test
   already uses for its ranges. Inside Ukraine, shell-and-tube exchangers, vessels and blowers would meet it and screw
   compressors just miss it (79 %); against another country almost nothing would.
5. **Next search:** Western European contract prices with sizes, because they would settle the level.

## For a person to check against the source

Open the link, then the contract ("Договір") and its specification ("Специфікація"). Price is one unit without VAT.

| Record | What to compare | Link |
|---|---|---|
| `ua26-ac-2930` | air cooler, 2,930 m² outside, 16 MPa; 28,250,000 with VAT = 23,541,666.67 UAH | [UA-2026-06-12-001292-a](https://prozorro.gov.ua/tender/UA-2026-06-12-001292-a) |
| `ua26-ac-9930` | air cooler, 9,930 m²; four at 27,000,000 UAH | [UA-2026-08-14-007919-a](https://prozorro.gov.ua/tender/UA-2026-08-14-007919-a) |
| `ua25-hx-50hp` | exchanger module, at least 50 m², 16.0 / 6.3 MPa; 5,548,333 UAH | [UA-2025-04-25-011250-a](https://prozorro.gov.ua/tender/UA-2025-04-25-011250-a) |
| `ua24-hx-200` | vertical water heater, 200 m²; 3,625,000 UAH | [UA-2024-05-27-008400-a](https://prozorro.gov.ua/tender/UA-2024-05-27-008400-a) |
| `ua18-hx-96` | floating head exchanger, 25 bar; 211,091.55 UAH; area 96 m² from the textbook, PDF page 171 | [UA-2018-04-24-002191-a](https://prozorro.gov.ua/tender/UA-2018-04-24-002191-a) |
| `ua23-phe-120` | plate exchanger, nickel alloy, 120 m²; four at 4,250,000 UAH | [UA-2023-08-02-000599-a](https://prozorro.gov.ua/tender/UA-2023-08-02-000599-a) |
| `ua16-pv-4` | buried drum, 4 m³, 63 bar; 207,500 UAH | [UA-2016-05-18-000444-b](https://prozorro.gov.ua/tender/UA-2016-05-18-000444-b) |
| `ua24-pv-200` | separator, 200 m³, 18 bar; 6,599,000 UAH | [UA-2024-05-24-010401-a](https://prozorro.gov.ua/tender/UA-2024-05-24-010401-a) |
| `ua26-sp-4p8` | separator module, 4.8 m³, 160 bar; two at 19,160,000 UAH | [UA-2026-08-19-002282-a](https://prozorro.gov.ua/tender/UA-2026-08-19-002282-a) |
| `ua23-tc-d1000` | column, 1.0 m, 35 valve trays, 25 bar; 2,997,000 UAH | [UA-2023-10-12-015574-a](https://prozorro.gov.ua/tender/UA-2023-10-12-015574-a) |
| `ua26-st-2000` | vertical tank kit, 2,000 m³; two at 7,067,365 UAH | [UA-2026-01-13-007044-a](https://prozorro.gov.ua/tender/UA-2026-01-13-007044-a) |
| `ua25-st-50` | buried tank, 50 m³; 27 at 783,333.33 UAH (940,000 with VAT in the contract) | [UA-2025-05-09-012987-a](https://prozorro.gov.ua/tender/UA-2025-05-09-012987-a) |
| `ua16-co-630b` | screw compressor, 630 kW, 8 bar; three at 2,660,000 UAH | [UA-2016-09-30-001135-b](https://prozorro.gov.ua/tender/UA-2016-09-30-001135-b) |
| `us11-pv-259gal` | vessel, 304 stainless, 259 US gal, 1,500 psi; 58,242 $ | [award](https://www.usaspending.gov/award/CONT_AWD_NNA11AB58P_8000_-NONE-_-NONE-) |

## Checks

- Second reading by another route (`second-reading.json`): no difference in 152 dates, 152 rates and 152 prices; 140 sizes found
  again as printed text, the other 12 are type codes, sums of sections or scanned pages. The Czech notice was read once.
- `python validation/python/check_cost_records.py`, `python validation/python/tender_prices.py`, `test/tender-prices.test.js`.
- **No person has checked a value yet.**
