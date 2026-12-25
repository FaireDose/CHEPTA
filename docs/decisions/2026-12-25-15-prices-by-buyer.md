# 2026-12-25-15: prices searched by buyer: state oil companies and public buyers

Branch `claude/cost-by-buyer-c2q`. Records, scripts, a test and documents; nothing in the engine or the interface.

## In short

- **No price of a whole tray column, condenser, kettle, fired heater or reactor with its size was found.** The gaps of the five plants stay open. This was the last search of this kind.
- **One useful find: 123 complete column trays,** 0.9 to 2.3 m wide, bought by the Peruvian state refinery in 2006 under one signed contract, with a price for each of 12 lines.
- **Beside them the tray part of our provisional column price is far too low:** 0 of 12 inside, 66 to 88 % too low. One contract in another country gives no verdict, but it is a warning.
- **One compressor package for propane** (Colombia, 2018, about 1.9 million dollars). Its power is not printed, so it cannot be compared.
- **The compressor line of the methanol paper fits the three bids for one CO₂ compressor:** +7, −6 and −27 %. One project, so no verdict.
- **State oil companies do buy what we need, and their prices are open. The sizes are not:** they stand in files on sites that refuse a script. 23 such prices are listed below for a person to open.
- **No person has checked a value yet.**

## The prices

**Trays, Peru.** Trays for existing columns, with caps, weir and downcomer, carbon steel plates of 3.57 mm, small parts of stainless steel 410. Delivered to the refinery, without the shell and without installation. They are not prices of columns.

| Line | Column, inside, m | Trays | Printed, with 19 % tax, USD 2006 | One tray, net, USD 2006 | The same, USD 2025 | Formula, USD 2025 | Error |
|---|---|---|---|---|---|---|---|
| 1 | 0.91 | 5 | 11,341.20 | 1,906 | 4,398 | 603 | −86 % |
| 2 | 1.37 | 14 | 30,504.04 | 1,831 | 4,224 | 1,130 | −73 % |
| 3 | 0.91 | 4 | 10,741.72 | 2,257 | 5,206 | 603 | −88 % |
| 4 | 1.37 | 14 | 30,504.04 | 1,831 | 4,224 | 1,130 | −73 % |
| 5 | 1.68 | 5 | 22,567.75 | 3,793 | 8,750 | 1,543 | −82 % |
| 6 | 1.68 | 6 | 23,907.72 | 3,348 | 7,725 | 1,543 | −80 % |
| 7 | 2.29 | 5 | 30,794.80 | 5,176 | 11,940 | 2,495 | −79 % |
| 8 | 1.52 | 12 | 26,598.72 | 1,863 | 4,297 | 1,331 | −69 % |
| 9 | 1.52 | 15 | 35,553.00 | 1,992 | 4,595 | 1,331 | −71 % |
| 10 | 1.52 | 15 | 35,442.90 | 1,986 | 4,581 | 1,331 | −71 % |
| 11 | 1.98 | 14 | 43,015.42 | 2,582 | 5,957 | 1,999 | −66 % |
| 12 | 1.98 | 14 | 43,015.42 | 2,582 | 5,957 | 1,999 | −66 % |

- The twelve lines add up to the signed total of 343,986.73 USD to the cent.
- "Formula" is the tray part of the provisional column price, one tray = 0.6 m of height, carbon steel.
- **Median error −73 %. No verdict:** 12 prices from 1 source; the rule asks for 2 sources.

**Added after the run, in no verdict:**

| Change | Inside, of 12 | Median error |
|---|---|---|
| Factor 1.8 for bubble caps added. The accepted formula leaves it out; the tender says "caps" and does not say which kind | 7 | −25 % |
| Machinery index in place of the index for tanks | 0 | −70 % |

**Why so far apart?** Not proven. Possible reasons: bubble caps; replacement parts made to old drawings in small numbers; freight and duty to Peru; and the index for tanks, which rose 2.3 times from 2006 to 2025.

**What it could mean:** in our worked example (column 11 of the ethyl acetate plant) trays are 453,000 of 2.50 million dollars. If all trays were 3.7 times dearer, the median here, the column would cost about 3.7 million. That is still inside the range printed there, 1.0 to 4.0 million.

**Compressor, Colombia.** Reciprocating package for propane gas, printed "8 MMSFCD": 5,516,875,849 pesos, signed 12 February 2018, 1.90 million USD of that day. Whether tax is inside is not printed. Engineering, erection and start-up are in a second contract of 3,154,851,291 pesos.

## The CO₂ compressor line

Line: 9.15 million EUR of 2020 at 11.5 MW, exponent 0.69, 1.13 USD per EUR. At 13.3 MW: **11.4 million USD**. The bids are the record of decision 2026-12-25-14 (pull request 341; the same file, no second record).

| Bid | USD, about 2020 | Error | If 11.5 MW is electric power |
|---|---|---|---|
| 1, the only qualified bidder | 10,673,000 | +7 % | +11 % |
| 2, marked "Option" | 12,100,000 | −6 % | −2 % |
| 3, informal quote | 15,575,000 | −27 % | −24 % |
| 1, base price only | 10,200,000 | +12 % | +16 % |

- **No verdict: three bids for one project are one source.**
- **Read by me:** the bids (PDF page 770), 13,300 kW (page 161); in the paper the form of the line and 1.13 USD per EUR (PDF page 11). **Not read by me:** 9.15 is in our record of the paper's supplement; **11.5 MW and 0.69 were given in the task;** the supplement refused the script. The coordinator then compared all three with Table S17 of the supplement: they agree (2026-12-25).
- By our own numbers for that plant this machine has 10.9 MW of shaft power and 11.5 MW of electric power, so the last column may be the right one. It changes little.
- "10.2 million" is the base price of bid 1. With spares and test it is 10,673,000.

## Buyers tried

| Buyer or data | Country | What was read | Outcome |
|---|---|---|---|
| Petroperú | Peru | all 42,221 records 2004 to 2026, tender files to 2015 | **trays**; one drum with a price and no size. A new crude column (1.98 m × 32 m, 45 trays) and two furnaces: size or budget known, **award price missing**. Files from 2016 on: refused (403) |
| Ecopetrol | Colombia | 10,761 contracts, SECOP I | **one compressor**; towers, exchangers and vessels without a size. Files: refused (403) |
| Petroecuador | Ecuador | 7,233 records 2015 to 2026 | about ten whole exchangers and vessels with price, no size. Tender portal: closes the connection |
| ANCAP; UTE | Uruguay | all records 2002 to 2026 | repairs, services, cooling towers; no process equipment |
| Petropar; state cement company | Paraguay | 5,230 records 2011 to 2026, files open | two LPG compressors, refused: the price holds piping, electrical and civil work, the motor is "18.5 to 30 kW" |
| Pemex | Mexico | 12 reports of the federal auditor; open data portals did not answer | nothing with a size |
| Petrobras | Brazil | transparency portal | the company says it has no open data plan; no list with sizes |
| US federal buyers | United States | USAspending, 12 words | repairs, packing, heaters for tents |
| **Contracts and cost papers between oil companies and a state** (asked for by the coordinator during the work) | several | nine web searches (US state filings, North Dakota's grants, contract annexes, regulators in Latin America, gas utilities, state-funded CO₂ projects), four documents opened; resourcecontracts.org refuses scripts | no usable price. Nearest: the Mexican state pipelines' two gas turbine compressors, about 9.2 million USD each, **power not printed** |
| Kyrgyz and Bolivian open data | – | 219 and 90 records | nothing |
| ENAP; Indian state companies; US cities and states | Chile, India, US | **one web search each, no data set** | nothing usable; this part is thin |

- **Not tried:** PetroSA, Petronas, PTT, YPFB directly, TVA, Bureau of Reclamation apart from USAspending, university pilot plants.
- **Why stopped:** the stop rule. More than eight buyers gave no price of a whole machine that can be compared.
- **A trap in the Peruvian data:** the currency field of old records says soles where the award sheet prints US dollars. Never use such a price without the sheet.

## Prices without a printed size: for a person to open

Not usable now. If the drawings or data sheets can be opened by hand, some become real prices. Whether tax is inside is not printed, except for the Peruvian drum (net).

| Buyer | Number | What | Price |
|---|---|---|---|
| Peru, Petroperú | DIR-64-2013-OTL | flare seal drum O-V7 with internals, lining, platform and ladders | 364,973 USD, 2013 |
| Colombia, Ecopetrol | 976203 | process towers (plural), crude unit project, Cartagena | 470,650 USD, 2019 |
| Colombia, Ecopetrol | 976177 | overhead exchanger of a tower, U-001, Cartagena | 94,175 USD, 2019 |
| Colombia, Ecopetrol | 976176 | heat exchangers, same project | 2,167,959,455 COP, 2019 |
| Colombia, Ecopetrol | 976204 | pressure vessels, same project | 1,063,167,037 COP, 2019 |
| Colombia, Ecopetrol | 1993538 | exchangers, alkylation unit, Barrancabermeja | 1,082,501 USD, 2019 |
| Colombia, Ecopetrol | 3027609 | pressure vessels, Etileno II | 967,455 USD, 2019 |
| Colombia, Ecopetrol | 3026254 | pressure vessels R-1701, R-1702, R-1703, aromatics unit | 1,471,329,600 COP, 2019 |
| Colombia, Ecopetrol | 3011188 | neutralisation drum D-4006 | 1,890,000,000 COP, 2017 |
| Colombia, Ecopetrol | 3018704 | heat exchanger HE-81202A, Cusiana | 880,000,000 COP, 2018 |
| Colombia, Ecopetrol | 1926614 | heat exchanger E-525 | 325,720,400 COP, 2019 |
| Ecuador, Petroecuador | RE-2642-CNB-ZSO-15 | coolers and condensers, shell and tube, complete | 986,020 USD, 2015 |
| Ecuador, Petroecuador | SIE-27-CNB-ZO-S-2015 | brine cooler C2E012, type AES | 110,450 USD, 2015 |
| Ecuador, Petroecuador | SIE-EPP-2010073-2016 | vertical pressure vessel, LPG sweetening | 123,200 USD, 2016 |
| Ecuador, Petroecuador | SIE-EPP-2007645-2016 | two vertical pressure vessels, fuel gas sweetening | 60,420 USD, 2016 |
| Ecuador, Petroecuador | SIE-EPP-2016205-18 | nitrogen exchanger E-1758 | 199,868 USD, 2019 |
| Ecuador, Petroecuador | SIE-EPP-2016393-19 | pressure vessels | 258,000 USD, 2019 |
| Ecuador, Petroecuador | SIE-EPP-2015822 | sulphur condenser S-E3 | 148,990 USD, 2019 |
| Ecuador, Petroecuador | SIE-EPP-2020424-21 | reflux drum C2V005 | 44,550 USD, 2021 |
| Ecuador, Petroecuador | LICB-EPP-2021310-21 | air cooler PE2 | 840,653 USD, 2022 |
| Ecuador, Petroecuador | SIE-EPP-2024-089 | vessels for the catalytic units | 1,149,984 USD, 2024 |
| Ecuador, Petroecuador | SIE-EPP-274-2023 | heat exchangers for three catalytic units | 4,660,000 USD, 2023 |
| Mexico, CENAGAS (state gas pipelines) | CENAGAS/SERV/031/2019-P | two gas turbine compressors, Cempoala station | advance 9,234,956 USD, 2019; the order is about 18.4 million by the agent's printed fee of 0.8 % ([audit](https://www.asf.gob.mx/Trans/Informes/IR2019c/Documentos/Auditorias/2019_0377_a.pdf), page 2) |

**The two most valuable, Peru, Petroperú, Conchán refinery:** award price of `CMA-5-2010-OPC` (the tray column above, fabrication and erection, budget 1,074,000 USD) and of `CMA-6-2008-OPC` (two process furnaces, budget 1,847,284.60 USD). A budget is not a price, so neither is recorded.

## For the maintainer to decide

**Accepted by the maintainer, 2026-12-25** (passed on by the coordinator): points 1, 2, 3 and 5 as recommended. **Point 4 is dropped:** the Ecopetrol page was closed for the maintainer too, and no other open source was found for the two award prices or for the size of the towers.
Both Petroperú contracts include erection, so an award price would not be a clean price of the equipment.

1. **Accept the 13 prices as kind A**, Peru and Colombia each apart, the trays marked "trays only"? Recommended: **yes**.
2. **Change the provisional column price because of the trays?** Recommended: **no**, one foreign contract is too little. Add the warning "trays probably too low".
3. **Use the compressor line of the methanol paper** for CO₂ compressors of 10 to 14 MW? Recommended: only as orientation beside the three bids, "not tested", never in a total.
4. **Try to open by hand** the two Petroperú awards and the Ecopetrol towers (976203)? Recommended: **yes, these three only**. The column would be the first real price of a tray column in our size.
5. **End the search in open documents?** Recommended: **yes**. For condensers, kettles, heaters and reactors only makers' budget quotes are left.

## For a person to check against the source

| What | Where |
|---|---|
| Prices with tax and number of trays, 12 lines (line 7: 5 trays) | [award record](https://objectstorage.us-ashburn-1.oraclecloud.com/p/Dzntd99-p_tkMvf4fBb84XnTuATEnKSVs5kmqURV5UKjaREd6MlLfIx6a30XDwUP/n/axx9tnhijsfw/b/BUCKET_PROD_SEACE/o/seacev1/mon/docs/procesos/2005/002433/008938_LP-6-2005-RTL_PETROPERU-CUADRO%20COMPARATIVO.pdf), PDF page 3 |
| Total 343,986.73 USD with tax | [contract](https://objectstorage.us-ashburn-1.oraclecloud.com/p/Dzntd99-p_tkMvf4fBb84XnTuATEnKSVs5kmqURV5UKjaREd6MlLfIx6a30XDwUP/n/axx9tnhijsfw/b/BUCKET_PROD_SEACE/o/seacev1/mon/docs/procesos/2005/002433/009200_LP-6-2005-RTL_PETROPERU-CONTRATO%20U%20ORDEN%20DE%20COMPRA%20O%20DE%20SERVICIO.pdf), page 1 |
| Diameters 3'-0" to 7'-6", carbon steel 10 ga | [tender documents](https://objectstorage.us-ashburn-1.oraclecloud.com/p/Dzntd99-p_tkMvf4fBb84XnTuATEnKSVs5kmqURV5UKjaREd6MlLfIx6a30XDwUP/n/axx9tnhijsfw/b/BUCKET_PROD_SEACE/o/seacev1/mon/docs/procesos/2005/002433/007517_LP-6-2005-RTL_PETROPERU-BASES.doc), Annex 2 |
| Compressor 8 MMSFCD, 5,516,875,849 pesos | [SECOP I record](https://www.datos.gov.co/resource/f789-7hwg.json?numero_de_constancia=18-4-8010319) |
| Three bids | [OSTI 1836563](https://www.osti.gov/servlets/purl/1836563), PDF page 770 |
| 11.5 MW and exponent 0.69 | supplement of [Processes 10 (2022) 1535](https://doi.org/10.3390/pr10081535), Table S17 |

If a link to a Peruvian file stops working: data set [Peru, OECE](https://data.open-contracting.org/en/publication/135), record `ocds-dgv273-seacev2-263749`.

## Limits

- The tax rate of 19 % is printed on another award sheet of the same buyer (January 2005); the contract says only "with tax". With 18 % the prices would be 0.8 % higher.
- The type of cap and the tray spacing are not printed. 0.6 m is our own rule.
- The list was filtered by Spanish words for equipment. An item with an unusual name can be missed.
- **A slip:** seven search requests went to resourcecontracts.org in the same step that read its robots.txt, which turned out to forbid them. All seven were refused, and they were not repeated.
- The group "contracts with a state" was searched by web search only, so it is thin. Its documents are many and have no common index.
- No supplier or person is recorded. The linked files name some.

## Checks

- `python validation/python/buyer_prices.py --write` rebuilds the results; `buyer_prices_check.py` repeats them with formulas written again: no differences. `test/buyer-prices.test.js`.
- The search: `validation/data/searches/2026-12-25-prices-by-buyer.json`.
- Order of the work: records, rule and script (`0c5c123`), then the run. Afterwards only the table "added after the run" was added.

## Part 1: the rule, written before the comparison

Committed with the records and the script, before any tray price was compared.

- **Target:** calculated over real, less one, between −37.5 % and +150 %. **Pass:** at least 8 of 10 inside, with at least 5 prices from at least 2 sources. One contract is one source.
- **Trays.** Twelve lines of one Peruvian contract. They are trays for columns that exist, so they are not prices of columns and cannot test the column price. They are set beside the
  tray part of the column formula only: 4.7 × D^1.55 × height (feet), 0.6 m of height for one tray, factor 1 for carbon steel, with the index for tanks. Known now: one source, so **no verdict**, whatever comes out.
- **The Colombian compressor** prints flow, not power. It is recorded and not compared.
- **The three bids for one CO₂ compressor** are set beside the line of the methanol paper: 9.15 million EUR of 2020 at 11.5 MW, exponent 0.69, 1.13 USD per EUR, moved to the printed 13.3 MW of shaft power.
  The bids are the printed subtotals, as in decision 2026-12-25-14; the base price of the first bid is shown too. One project is one source: **no verdict**. Shown beside it: the same if 11.5 MW is
  the electric power (shaft / 0.95). **Not blind:** the numbers came with the task and the result was estimated by head before this rule was written. No choice was left open by it.
- **Countries stay apart.** A price from Peru or Colombia never sets the US level.
- No formula is new and none is fitted. Nothing is changed after the result is seen.
