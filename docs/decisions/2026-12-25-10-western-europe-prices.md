# 2026-12-25-10: prices of process equipment in Western Europe

Branch `claude/cost-western-europe-c2l`. Records, scripts, a test and documents; nothing in the engine or the interface.
The rule (Part 1, at the end) was committed before any price was compared, the 124 prices before the first run.

## In short

- **124 prices with a size** from 92 buyers are recorded: Catalonia (Spain) 48, Portugal 41, Italy 19, Germany 9, Austria 6, France 1.
  Netherlands: none with a size. Belgium and the rest of Spain were not read.
- **No West European level can be set for process equipment.** Not one tower, one shell-and-tube or plate exchanger with an area, one evaporator, one fired heater or one process
  gas compressor was found with price and size. There are three pressure vessels and one 20-litre reactor.
- **Two simple kinds pass the ±60 % target** with a whole buyer left out, and also with a whole country left out:
  **hot-water cylinders** of 0.8 to 3 m³ (7 of 7; country left out 6 of 7) and **submersible and well pumps** of 3 to 75 kW (14 of 17; country left out 14 of 17).
- **The pump result is weak.** With the four pumps sold with erection it is 13 of 21, a fail. And Italy and Portugal lie 1.58 apart, more than the 1.5 the rule allows for one common level.
- **So one level for several countries holds for hot-water cylinders only:** Portugal, Catalonia and Italy.
- **Against the other countries** the kinds that are alike read: blowers 2.0 times the US, 1.25 times the Ukrainian and 1.4 times the Czech prices; air compressors 1.9 times the Ukrainian and
  1.2 times the Czech; dry pumps equal to the Czech. Each rests on 2 to 7 West European prices. For vessels and tanks no ratio can be used.
- **The built-up price** could be set against three real vessels only: −20, −28 and −47 %. Always too low; too few for a verdict. For exchangers there is nothing to test it on.
- **Next step, if more is wanted:** documents of single tenders, not more registers. The titles do not print the size of process equipment.

## May the prices be reused? Yes, for every portal used

| Portal | Terms | Where |
|---|---|---|
| Germany, Datenservice Öffentlicher Einkauf | CC0: "The data provided as Open Data is under the Creative Commons CC Zero licence" | [publication policy, open data interface](https://oeffentlichevergabe.de/documentation/swagger-ui/opendata/index.html) |
| Italy, ANAC | CC BY 4.0, printed by the registry | [copy in the registry of the Open Contracting Partnership](https://data.open-contracting.org/en/publication/117) |
| Portugal, Portal BASE | CC BY 4.0, printed by the registry | [copy in the same registry](https://data.open-contracting.org/en/publication/38) |
| Catalonia | reuse of data and documents allowed, also commercially, with the source and its date named | [legal notice](https://web.gencat.cat/ca/avis-legal), Act 37/2007 |
| Austria, core data | CC BY 4.0 on data.gv.at | [daily collection of OffeneVergaben.at](https://offenevergaben.at/downloads) |
| France, essential data | Licence Ouverte 2.0 | [data set](https://www.data.gouv.fr/datasets/68caf6b135f19236a4f37a32/) |
| Price lists of Toscana and Puglia | CC BY 4.0 | [Toscana](https://dati.toscana.it/dataset/prezzario-lavori-2026), [Puglia](https://dati.puglia.it/ckan/dataset/ca4dc50e-4761-4e43-b01c-bc9010a19701) |

Only facts are recorded: price, size, date, buyer, number of the contract. No supplier, person or contact. The maker's type code is kept where it proves the size.

## What was read

| Country | Read by script | With a word for equipment | With a size in the text | Prices used |
|---|---|---|---|---|
| Catalonia, supply contracts | 1,548,215 | 20,516 | not counted | 48 (17 of them with the size from tender documents) |
| Portugal, contracts 2008 to 2020 | 1,153,040 | 5,544 | 256 | 41 |
| Italy, lots 2020 to 2026 | 1,009,811 (522,309 with an award) | 2,443 | 81 | 19 |
| Germany, award notices December 2022 to November 2026 | 326,570 | about 400 texts read | – | 9 |
| Austria, notices | 251,061 (155,580 with a value) | 817 | – | 6 |
| France, 17 of 64 monthly files | 55,023 | 449 | 15 | 1 |
| Netherlands 2025 | 25,781 (6,522 with a value) | 54 | 0 | 0 |

- **The sample rule** (go on only where 1 in 10 gives price and size) was met only among texts that print a size: Portugal 41 of 256, Italy 19 of 81. Counted over all titles with a word for
  equipment, every country is far below it. France was stopped for that reason; the others were read to the end because it costs only computer time.
- **TED was not searched again.** The German file also holds national notices below the EU threshold and the eForms field "value of the winning tender" for each lot. The earlier search used neither.
- **Belgium:** not read. **Spain outside Catalonia:** the state platform closed the connection three times; it was not pursued.
- Read and refused, with the reason: the list `seen_and_not_taken` in the [search log](../../validation/data/searches/2026-12-25-western-europe-prices.json).

## What was found

One unit, without VAT, euros of 2025. "Inside" is the test of Part 1, for the prices without erection (heat stores, large boilers and turbines: all).

| Kind | Prices (buyers) | Countries | Sizes | Euros of 2025: lowest, median, highest | Inside ±60 % | Verdict |
|---|---|---|---|---|---|---|
| Hot-water cylinders | 14 (14) | PT 7, ES 5, IT 2 | 0.8 to 3 m³ | 5,100 / 8,200 / 10,800 | 7 of 7, median error 28 % | **passes** |
| Pumps, submersible or for wells | 21 (11) | ES 10, PT 6, IT 5 | 2.2 to 75 kW | 2,500 / 8,900 / 22,500 | 14 of 17, 30 % | **passes**, narrowly |
| Pumps, dry | 9 (7) | ES 7, IT 1, PT 1 | 1.5 to 90 kW | 2,200 / 7,800 / 11,000 | 5 of 7, 44 % | fails |
| Pumps, by flow | 20 (12) | ES 12, DE 3, PT 3, IT 2 | 20 to 7,200 m³/h | 2,200 / 12,500 / 837,000 | 4 of 16, 75 % | fails |
| Reverse osmosis elements, 8 inch | 5 (2) | ES | 37 to 41 m² | 274 / 475 / 528 | 2 of 5, 42 % | fails |
| Boilers for hot water, below 2 MW | 10 (8) | PT 7, IT 3 | 100 to 1,160 kW | 9,400 / 15,600 / 45,000 | 3 of 3 (all: 7 of 9) | not testable |
| Boilers from 2 MW, wood | 5 (4) | AT 4, DE 1 | 3 to 12 MW | 1.16 / 1.32 / 4.53 million | 3 of 4 | not testable |
| Boilers from 2 MW, gas | 2 (2) | AT, FR | 7 and 9.5 MW | 433,000 and 688,000 | 1 of 2 | not testable |
| Tanks, plastic and glass-fibre | 9 (6) | PT 5, ES 4 | 1 to 60 m³ | 790 / 8,400 / 19,000 | 3 of 4 (all: 3 of 9) | not testable |
| Tanks, stainless | 4 (2) | ES 2, PT 2 | 1 to 20 m³ | 4,300 / 6,200 / 25,100 | – | not testable |
| Tanks, steel or metal | 2 (2) | PT | 50 and 200 m³ | 12,800 and 13,900 | – | not testable |
| Pressure vessels | 3 (3) | PT 2, ES 1 | 0.12, 0.5 and 120 m³ | 6,400 / 9,900 / 749,000 | 1 of 1 | not testable |
| Blowers | 4 (3) | ES | 1,300 to 12,000 m³/h | 29,800 / 127,500 / 168,900 | 2 of 2 (all: 3 of 3, 10 %) | not testable |
| Air compressors | 4 (4) | ES 3, PT 1 | 2.9 to 90 kW | 1,600 / 9,900 / 47,900 | – (all: 1 of 3) | not testable |
| Heat stores without pressure | 2 (2) | DE | 75 and 600 m³ | 82,000 and 290,000 | – | not testable |
| Agitated reactor, 20 litres, stainless | 1 | ES | 0.02 m³ | 69,300 | – | not testable |
| Steam turbine set, 35 MW | 1 | DE | 35 MW | 18.5 million | – | not testable |

Twenty more prices stand in the file without a group, because the text does not print the material or build: fifteen storage tanks, a gas holder of 2,500 m³ (761,295 EUR), two large pumps, a compressor station and a small blower.
Of all 124 prices 42 have erection inside; `includes` says so in capitals.

- **Why "pumps by flow" fails.** It mixes heads and builds. The two German diaphragm pumps (one for brine at 55 bar in a mine, 837,000 EUR; one for waste water, 219,000 EUR) stand beside water pumps of 2,000 to 18,000 EUR
  with about the same flow. I checked both notices again: the prices and sizes are printed so. Flow alone does not make pumps alike.
- **Most useful for a chemical plant:** the four blowers for aeration, the stainless tanks, the wood and gas boilers from 3 MW, the turbine set.

**The two kinds that pass, as numbers** (euros of 2025, line through the prices without erection):

| Hot-water cylinder | 1 m³ | 2 m³ | 3 m³ | | Submersible or well pump | 5 kW | 15 kW | 30 kW |
|---|---|---|---|---|---|---|---|---|
| euros | 7,100 | 7,900 | 8,400 | | euros | 4,800 | 8,800 | 12,900 |

The slope of the cylinders, 0.16, is far below the usual 0.7 for vessels. My reading: insulation, coils and lining, which the texts do not print, weigh as much as the volume.

## The price level of each country

A factor of 2.0 means: West European price twice the other. In brackets the numbers of prices on both sides. "×/ 1.5" is the factor's own error (one standard deviation).

| Kind | over US | over Ukraine | over Czechia | Alike? |
|---|---|---|---|---|
| Blowers (Catalonia) | 1.98 ×/ 1.5 (4, 17) | 1.25 ×/ 1.2 (3, 5) | 1.44 ×/ 1.1 (4, 2) | yes, builds differ |
| Air compressors | – | 1.86 ×/ 1.5 (2, 9) | 1.16 ×/ 1.3 (4, 17) | yes |
| Pumps, dry | – | – | 1.01 ×/ 1.4 (7, 2) | yes |
| Hot-water cylinders | 0.22 (14, 5) | 0.52 (14, 2) | 1.31 ×/ 1.2 (14, 3) | Czechia only: the US and Ukrainian vessels are process vessels |
| Tanks, steel (Portugal) | 0.22 (2, 8) | 0.71 (2, 13) | – | no: water tanks against process and buried tanks |
| Tanks, stainless | 0.50 (2, 9) | – | – | no: small water tanks against process tanks |
| Tanks, plastic | – | – | 0.13 (3, 4) | no: polyethylene against glass-fibre |
| Pressure vessels | 1.2 ×/ 3.0 (2, 12) | 6.4 (2, 14) | 3.8 (2, 6) | no: one is a cryogenic vessel for natural gas |
| Pumps, by flow | 0.81 (20, 57) | 0.29 (18, 5) | 1.64 (17, 23) | no, see above |

**Between the countries of Western Europe** (each against all the others):

| Kind | Portugal | Catalonia | Italy | Largest over smallest |
|---|---|---|---|---|
| Hot-water cylinders | 1.18 (7 prices) | 0.81 (5) | 1.06 (2) | 1.46: one level allowed |
| Submersible or well pumps | 1.26 (6) | 1.05 (10) | 0.80 (5) | 1.58: not allowed |
| Boilers below 2 MW | 0.51 (5) | – | 1.96 (2) | not testable |

Germany, Austria and France have no kind that also stands in the south, except three special pumps. **Whether German prices lie above Spanish ones is not known from these data.**
The factors take all prices, also those with erection.

## The built-up price with the local shop rate

Weight and hours as on `main`; the hour costs what the trade earns per hour in the country (Eurostat, C25.29), so a shop hour of 66 EUR in Spain 2025 and about 33 EUR in Portugal 2015 to 2019.

| Vessel | Built up | Real | Difference |
|---|---|---|---|
| Store 3 m³, 6 bar, Portugal 2015 (`pt15-hc-3`) | 5,790 EUR | 7,190 EUR | −20 % |
| Vessel 0.12 m³, 4 bar, Spain 2025 (`es25-pv-0p12`) | 4,580 EUR | 6,395 EUR | −28 % |
| Vessel 0.5 m³, Portugal 2019 (`pt19-pv-0p5`) | 4,050 EUR | 7,570 EUR | −47 %, outside |

Two of three are inside; five are needed for a verdict. The first real price holds insulation and an anode, which the built-up price leaves out. **Shell-and-tube exchangers: no real price with an area was found.**

For comparison, value added per hour in this trade in 2023, EUR: Belgium 66.1, Austria 60.7, Netherlands 59.7, Germany 51.7, Italy 48.3, France 38.9, Spain 33.6, Portugal 26.0, Czechia 23.2.
By these rates a German or Austrian shop hour costs about twice a Portuguese one. That is a statistic of the trade, not a price of equipment.

## Regional price lists: reference prices, not contracts

Italian regions print a price for goods in public works. 99 of them are recorded as **kind B in a file of their own** (`western-europe-price-lists.json`).

- **How they are made.** Toscana: a yearly survey of makers and dealers; delivered to the site; the printed work price adds 16 % overhead and 10 % profit. Puglia: a survey of selected firms; 15 % and 10 %.
  Only the part for the goods is taken.
- **Against the contracts:** air compressors 0.95 (3 and 8 prices): the same; dry pumps 1.32 (9, 34); hot-water cylinders **2.35** (14, 18).
- For cylinders the contract is more than twice the list. Part of it is that half the contracts include erection. So a price list must not stand in for a contract.

## Limits

- Seven of ten prices come from Catalonia and Portugal. "Western Europe" here means mostly the Iberian peninsula and Italy.
- The Portuguese prices are of 2010 to 2019 and were moved by the EU index over 6 to 15 years.
- The buyers are mostly towns, water companies and heating plants. That is why water pumps, hot-water cylinders and boilers appear and towers do not.
- A text in the singular was taken as one unit. A price that names no erection was taken as without it. Both can be wrong in single cases.
- The size of the 440 ft² membrane elements is printed in the maker's sheet for one of the two types (BW30HRLE-440i); for the other it was read from the type code.
- **What could not be opened:** the Portuguese contract pages (every page answered 404 on that day) and the Italian page of each lot (it refuses scripts). For these 60 prices only the open data were read.
- **Slips.** Four catalogue requests (Toscana, Madrid, Barcelona, dati.gov.it) went out in the same step that read robots.txt, and robots.txt turned out to close that path or to be refused. They
  were not repeated, and nothing from Madrid or Barcelona was used. The Toscana list comes from its open files. The robots.txt of data.gouv.fr could not be read; its files were used one at a time.
- **Changed after the first run:** twelve links that pointed to the wrong one of two data sets, and the label "award" in place of "signed contract" for 36 records. No price, size, group, rule or method.

## For the maintainer to decide

**All six accepted by the maintainer, 2026-12-25** (passed on by the coordinator).

1. **Accept these prices as kind A**, with the label "public contracts of Western Europe" and the country beside each? Recommended: **yes**.
2. **Set a West European level?** Recommended: **no** for process equipment. The estimate goes on with the US level and says so.
3. **Use the prices of hot-water cylinders** (0.8 to 3 m³) in the estimate, for Portugal, Spain and Italy? Recommended: **yes**, as three nearest real prices.
4. **Use the submersible pumps** (3 to 75 kW)? Recommended: **provisional**, marked "country matters", because of the 13 of 21 and the 1.58.
5. **Keep the Italian price lists** as kind B, shown beside a price and never used alone? Recommended: **yes**.
6. **Search further?** Recommended: **not now** in registers. If a West European price of vessels and exchangers is needed, a person's own quotes or tender documents of chemical and pharmaceutical buyers would tell more than another million contract titles.

## For a person to check against the source

Prices without VAT. For Catalonia the link shows the entry of the register.

| Record | What to compare | Link |
|---|---|---|
| `es25-bl-12000` | turbo compressor 12,000 Nm³/h, 168,898.53 EUR | [2025-115](https://analisi.transparenciacatalunya.cat/resource/hb6v-jcbf.json?codi_expedient=2025-115) |
| `es22-co-90` | screw compressor 90 kW, 42,500 EUR | [CO 15/2022](https://analisi.transparenciacatalunya.cat/resource/ybgg-dgi6.json?codi_expedient=CO%2015%2F2022) |
| `es24-hc-2` | hot-water store 2,000 litres, 8,988.67 EUR | [CAR-2024-61](https://analisi.transparenciacatalunya.cat/resource/hb6v-jcbf.json?codi_expedient=CAR-2024-61) |
| `es25-pv-0p12` | vessel 120 litres, 4 bar, 6,395 EUR | [044-2025 ICN2](https://analisi.transparenciacatalunya.cat/resource/hb6v-jcbf.json?codi_expedient=044-2025%20ICN2) |
| `pt15-hc-3` | four stores of 3,000 litres, 6 bar, 28,760 EUR together | [1481043](https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=1481043) |
| `pt10-pv-120` | cryogenic vessel 120 m³, 520,760 EUR; one vessel? | [679970](https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=679970) |
| `it24-bo-350` | condensing boiler 350 kW, 19,115.36 EUR | [B049581997](https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=B049581997) |
| `de26-hs-600` | heat store 600 m³, 289,928.36 EUR (not read a second time) | [notice](https://oeffentlichevergabe.de/ui/de/search/details?noticeId=77421e97-ac1b-44c9-8a34-a02d1d845ea7) |
| `de25-bw-3` | wood boiler 3 MW, 1,533,486.30 EUR as winning tender; the notice also prints 0 EUR | [notice](https://oeffentlichevergabe.de/ui/de/search/details?noticeId=2c326028-5973-478a-b9f1-eab15265136c) |
| `at22-bg-9p5` | two gas boilers of about 9.5 MW, 857,057.04 EUR | [138897](https://offenevergaben.at/aufträge/138897) |

## Checks

- **Second reading:** 104 of the 124 prices were read again by another route, with no difference in price or size (Portugal 41, Catalonia 48, Austria 6, Germany 8, France 1). Two dates were corrected before the comparison.
  The 19 Italian prices could only be read again in the same table.
- **Independent check:** `python validation/python/western_europe_prices_check.py` repeats the money, all 404 calculated or refused prices, the verdicts and the factors between the countries without using the first script. No differences.
- **Test:** `test/western-europe-prices.test.js` (fields, links, erection said in capitals, no contact or supplier, verdicts follow from the rule).
- **Repeat:** `python validation/python/western_europe_prices.py --rows`.

## Part 1: the rule, written before any price was compared

Committed while the search was still running. **Known when it was written:** the printed text and price of about 90 contracts of Portugal, Italy,
Catalonia, Germany and Austria, read to choose them. **Not done:** no price was moved in size or year, and none was set against another price
or against a calculated one. Prices found later enter under the same rule.

**What is recorded.** A signed contract, an award or an accepted order for new equipment, with the price without tax and the size printed in the
same open record or in its tender documents. One kind and one size per price. Left out: a price that also buys other equipment, piping or building
work that is more than the erection of the item; a size printed only as a range wider than a quarter; several units of unclear number; contracts
before 2010 (the European index starts there). A text in the singular that prints no number of units is taken as one unit and marked.

**Money.** Euros without tax. Moved to 2025 with the EU producer price index already in `indexes.json`: C2529 (tanks, vessels, exchangers, boilers),
C2813 (pumps, compressors, blowers), C28 (all other machines). Then the mean rate of 2025. Contracts of 2026 stay as they are. Plastic has no index, as before.

**Alike** means the same group of this list, and nothing else is mixed:

| Group | Size | Exponent if the prices give none |
|---|---|---|
| Pumps, submersible or for wells | motor power | 0.8 |
| Pumps, dry | motor power | 0.8 |
| Pumps, all with a printed flow | flow | 0.8 |
| Tanks without pressure: stainless | volume | 0.7 |
| Tanks without pressure: steel, or metal not named | volume | 0.7 |
| Tanks without pressure: plastic and glass-fibre | volume | 0.7 |
| Heat stores, large hot-water tanks from 50 m³, erected | volume | 0.7 |
| Hot-water cylinders, 0.3 to 6 m³, with or without coil | volume | 0.7 |
| Pressure vessels, all others | volume | 0.7 |
| Air compressors | motor power | 0.6 |
| Blowers | motor power, or flow | 0.6 |
| Boilers for hot water, below 2 MW | heat | 0.6 |
| Boilers for hot water or steam, from 2 MW, and separately by fuel (gas; wood) | heat | 0.6 |
| Steam turbines | electric power | 0.6 |
| Shell-and-tube exchangers; plate exchangers | area | 0.7 |
| Agitated reactors | volume | 0.7 |
| Mixers | motor power | 0.5 |
| Reverse osmosis elements, 8 inch (line added later the same day, still before any comparison) | membrane area | 0.7 |

Which record is in which group stands in the record itself (field `group`), written when the record was made. A record whose text leaves open what it is alike to (material or build not printed)
has no group: it is shown and not compared. "Flow" takes every pump with a printed flow, also those that stand in a power group. A price that names no erection counts as without erection.

**The test inside Western Europe.** The method `predict` of `price_test.py`, unchanged: the three like prices nearest in size, moved to the size asked for,
with a whole buyer left out. A size more than a factor of 2 outside the others is refused and counted apart.

- **Inside** means calculated over real, less one, between −37.5 % and +150 % (a shown 100 is a real 40 to 160).
- **Pass:** at least 8 of 10 inside, with at least 5 calculated prices from at least 2 buyers. Fewer: "not testable", no verdict.
- The verdict is that of the prices **without** erection in the text, except for heat stores, boilers from 2 MW and turbines, which are always sold erected.
  All prices together are shown beside it.
- Reported beside it, not a verdict: a whole **country** left out.

**Between countries.** One common slope with size and one factor, over the sizes both have (within a factor of 2), as in `tender_prices.py`: each country
against the US, the Ukrainian and the Czech prices of `main`, and against the rest of Western Europe. At least 2 prices on each side; the number of prices stands beside each factor.

**A West European level can be set** for a kind only if (1) it passes the test, (2) its prices come from at least two countries, and (3) with a whole country left out
at least 8 of 10 are still inside. One level for several countries needs (3), and the factors of the countries with three or more prices within 1.5 of each other.

**The built-up price.** For vessels with a volume and a pressure and for shell-and-tube exchangers with an area: weight and hours as on `main`
(`price_test.vessel`, `exchanger_built_up.py`), with the value added per hour of the trade in the country (Eurostat, `sbs_ovw_act`, AV_HW_EUR, C25.29), brought to the
same quantity as the US rate with the two US shares used there for Ukraine. Same limits, same pass rule. It is not changed after its result is seen.

**Published reference prices** (regional price lists of public works) are not contracts. They are kept in a file of their own as kind B, and are only set beside the contracts.

**Nothing is changed after the result is seen.** What is added later is marked as added and is in no verdict.
