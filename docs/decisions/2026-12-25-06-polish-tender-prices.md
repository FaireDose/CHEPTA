# 2026-12-25-06: prices of process equipment in Polish tenders of EU-funded projects

Branch `claude/cost-polish-tenders-c2h`. Records, a check script, a test and documents; nothing in the engine or the interface.

## In short

- **117 Polish prices with a size**, from 97 buyers, 2020 to 2026, are recorded. For the first time real prices of **tanks with an agitator (16), reactors with an
  agitator (5), dryers (11), shredders and mills (14)** and steam generators (5) stand in the records, and two process shell-and-tube exchangers with their materials.
- **No kind passes the ±60 % target.** Screw compressors miss it by one price (23 of 29 inside, 79 %; the rule asks 80 %), and two of the 29 turned out to hold pipework. Agitated tanks fail clearly (2 of 7): the volume alone
  does not show the price. Steam generators look good (4 of 4) but are one price short of a verdict.
- **Poland and Czechia are at the same level for screw compressors** (factor 1.03, error 1.15). No other kind is alike enough for a statement.
- **A blind set for the built-up exchanger price exists:** eight shell-and-tube exchangers with an area, from three buyers. The method was not run on them.
- **Not found: columns, evaporators, crystallizers and fired heaters** with a price that could be used.
- **These are chosen offers, not signed contracts.** Every record says so.

## May the prices be reused? Yes

[Rules of the database](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/regulamin), in force since 2025-10-08, read 2026-12-25:

| What | The words | In English |
|---|---|---|
| Reuse, chapter II, point 5 | «Internauta, który wykorzystuje treści umieszczane w Bazie w celu innym niż wskazany w punkcie 3., obowiązany jest przestrzegać polityki Ministerstwa zawartej w dokumencie „Warunki ponownego wykorzystania informacji sektora publicznego”» | who uses the content for another purpose must follow the ministry's conditions for reuse of public sector information |
| The conditions, 5.1 to 5.3 | «należy poinformować o źródle pozyskania informacji poprzez podanie pełnej nazwy Ministerstwa», «należy podać datę pozyskania informacji», «należy poinformować o przetworzeniu informacji, jeżeli miało to miejsce» | give the full name of the ministry as the source, the date, and say that the data were processed |
| Access, chapter II, point 1 | «Dostęp do Bazy jest bezpłatny.» | access is free |
| What is forbidden, chapter III, point 7 | «Zabronione są wszelkie czynności mogące utrudnić działanie Bazy.» | anything that could hinder the database |

- **Source, as the rules ask:** Ministerstwo Funduszy i Polityki Regionalnej, Baza Konkurencyjności, read 2026-12-25; the data were processed (VAT taken out, prices divided by the number of units).
- The rules do not forbid reading by a program, and the site has no robots.txt. The pages were read without login, through the same public data calls the page itself makes, one request at a time with a
  pause of two seconds. **One slip:** for a few minutes two of my own scripts ran side by side; I stopped one when I saw it. The site never refused a request.
- Of the notices only facts are recorded. No supplier, person or contact. The buyer is the tax number of the company; a buyer who is a private person or a partnership of persons is only "sole trader" with the number of the notice.

## What was found

194 searches gave about 1,200 fitting titles; 802 settled notices were read, and the attachments of about 170. **The sample came first:** of 44 notices over 25 kinds, 12 gave a usable price and size (27 %; the limit was 10 %).

Prices without VAT, one unit; dollars of 2025.

| Kind | Prices (buyers) | Sizes | One unit, zloty | Dollars of 2025: lowest, median, highest |
|---|---|---|---|---|
| **Shell-and-tube, stainless, process** | 2 (1) | 24.4 and 80 m² | 149,875 and 261,000 | 36,700 and 63,000 |
| Shell-and-tube, helical tubes, stainless (JAD) | 6 (3) | 2.2 to 10.2 m² | 1,126 to 6,573 | 300 / 600 / 1,700 |
| **Tanks with agitator, no jacket** | 2 (2) | 5 and 24.5 m³ | 93,900 and 160,000 | 25,800 and 44,000 |
| **Tanks with agitator and jacket** | 9 (8) | 0.1 to 15.5 m³ | 46,000 to 857,136 | 11,100 / 94,100 / 222,900 |
| **Vacuum mixers with homogenizer** | 5 (5) | 0.02 to 3.2 m³ | 165,200 to 384,265 | 40,500 / 87,300 / 105,600 |
| **Reactors with agitator** | 5 (5) | 1 to 15.5 m³ | 153,500 to 583,412 | 42,200 / 104,100 / 174,300 |
| Pressure vessels | 2 (2) | 1 and 3 m³ | 223,000 and 11,837 | 59,300 and 3,300 |
| Fermentation tank with cooling jacket | 1 | 9 m³ | 155,000 | 42,400 |
| Tanks, steel or material not printed | 5 (4) | 10 to 50 m³ | 70,000 to 185,000 | 19,200 / 22,900 / 48,100 |
| Tanks, plastic, double wall | 2 (1) | 30 m³ | 53,425 and 57,145 | 14,200 and 14,600 |
| Timber and chamber dryers | 7 (7) | 4 to 160 m³ | 51,000 to 840,000 | 14,800 / 34,800 / 228,100 |
| Belt dryer; granulate dryer | 2 (2) | 900 and 150 kg/h | 1,400,000 and 49,950 | 372,500 and 13,300 |
| **Spray dryer** | 1 | 200 kg/h of water | 8,800,451 | 2,311,600 |
| Freeze dryer | 1 | 6 kg of ice | 525,700 | 142,700 |
| Filter presses | 2 (2) | 23 and 33 m² | 439,928 and 138,000 | 117,000 and 40,100 |
| Centrifuge | 1 | 11 kW | 80,000 | 22,300 |
| Shredders and crushers | 9 (8) | 2.2 to 160 kW | 27,000 to 948,500 | 7,800 / 31,000 / 275,300 |
| Mills | 5 (5) | 3 to 37.5 kW | 30,000 to 110,000 | 8,700 / 21,800 / 29,300 |
| Mixers for solids | 5 (5) | 0.1 to 60 m³ | 40,000 to 327,000 | 11,800 / 54,200 / 94,900 |
| Conveyors, belt and screw | 3 (3) | 4 to 7.5 m | 6,550 to 68,500 | 1,700 / 14,000 / 19,100 |
| Water chillers | 6 (6) | 14 to 540 kW | 20,725 to 520,000 | 5,500 / 20,400 / 138,300 |
| Cooling towers | 2 (2) | 50 and 570 kW | 84,500 and 365,000 | 22,900 and 105,900 |
| **Steam generators and boilers** | 5 (5) | 200 to 1,000 kg/h | 252,000 to 583,000 | 73,100 / 84,200 / 155,100 |
| Air compressors, screw | 29 (29) | 5 to 75 kW | 10,800 to 271,600 | 3,100 / 8,700 / 78,800 |

- **Installation is inside the price of 61 records**, and often a dryer, a receiver or a control system too. `includes` says it in capitals.
- **In 50 records the size is the least value the buyer asked for**, not the size that was offered. Where a range is printed, its lower end is taken. The notes say so.
- **Design pressure is printed once.** 49 records have a working or greatest pressure, kept apart as `service_pressure`.
- **Weights are printed for two vessels of one buyer:** a reactor of 15.5 m³ and 7,500 kg (78 zloty per kg, 2020) and a tank with agitator of the same volume and 6,500 kg (50 zloty per kg).

**Net or gross.** The field "Cena brutto" cannot be trusted. By the rule of Part 1: 51 prices are gross and become a round net price without 23 % VAT (case B); 48 are net as printed (D); for 17 a comment or
document prints the net price (A); 1 is case C. For 13 of those 17 it confirms what the numbers alone would have said; for the other four the numbers say nothing. Prices that stayed unclear were left out, among them the only two evaporators.

## The test

Rule: Part 1, committed (a9e32e6) before the first record was made. Recompute: `python validation/python/polish_prices.py --rows`.

| Group | Prices (buyers) | Calculated | Inside -37.5 to +150 % | Median error | Verdict |
|---|---|---|---|---|---|
| Air compressors, screw | 29 (29) | 29 | 23 (79 %) | 36 % | **fails**, by one price |
| Tanks with agitator and jacket | 9 (8) | 7 | 2 | 57 % | **fails** |
| Shredders and crushers | 9 (8) | 8 | 6 (75 %) | 55 % | **fails** |
| Timber and chamber dryers | 7 (7) | 6 | 4 | 53 % | **fails** |
| Mills | 5 (5) | 5 | 3 | 64 % | **fails** |
| Tanks, steel or not printed | 5 (4) | 5 | 3 | 71 % | **fails** |
| Steam generators | 5 (5) | 4 | 4 | 24 % | not testable |
| Vacuum mixers with homogenizer | 5 (5) | 3 | 3 | 24 % | not testable |
| Reactors with agitator | 5 (5) | 4 | 3 | 39 % | not testable |
| Shell-and-tube | 8 (3) | 4 | 2 | 59 % | not testable |
| Water chillers | 6 (6) | 4 | 0 | 158 % | not testable |
| Mixers for solids | 5 (5) | 3 | 2 | 62 % | not testable |
| All others | 1 or 2 each | 0 to 2 | – | – | not testable |

- **Why the agitated tanks fail:** the group holds an ageing tank for ice cream (2.5 m³, 61,000 zloty) and a food tank with vacuum, 6 bar and an anchor agitator (3.2 m³, 390,163 zloty). Pressure, agitator, finish and controls
  set the price more than the volume.
- **The compressor result sits on the line,** and two of its prices are doubtful. After the run I read the notices again and found that `pl21-co-45` holds a compressed air ring main of at least 430 m and `pl26-co-23`
  several hundred metres of pipe. No other compressor does. Without the two, 22 of 27 are inside (81 %, a pass; median error 30 %). **The verdict stays "fails"**, because this was seen only after the result. Both records stay, with the pipework in capitals in `includes`; no
  record was added or taken out after the run.
- One record is odd and was kept: `pl23-ch-80`, a chiller of 80 kW for 22,256 zloty, while the four other offers were 89,000 to 145,850 zloty.

## Between countries

Factor over the sizes both have; in brackets the numbers of prices. One standard error is a factor of 1.15 to 1.4.

| Kind | Poland over | Factor | Alike? |
|---|---|---|---|
| Screw compressors | Czechia (29, 17) | **1.03** | **yes**; the Polish prices hold more dryers and installation |
| Screw compressors | Ukraine (23, 8) | 1.75 | yes |
| Screw compressors | US orders (28, 6) | 0.51 | yes |
| Heaters with helical tubes (JAD) | Czechia (6, 3) | 0.22 | the same type; four of the six Polish prices are for 4 to 8 units at once |
| Process exchangers, stainless | Ukraine (2, 20) | 2.9 | no: stainless against brass and carbon steel |
| Tanks | Ukraine (5, 22) | 2.4 | no: tanks for acid and salt solution, or insulated, against fuel tanks |

By the rule there is **no stable ratio** between the countries: the factors lie much further apart than 1.5.

## Blind set for the built-up exchanger price

For the method of decision 2026-12-24-04. **It was not run on them.** The first two are the ones that matter for a plant.

| Record | Area, m² | Kind and material | Pressure, tubes | Units |
|---|---|---|---|---|
| `pl22-hx-80` | 80 | straight tubes 25 x 2.6 mm, about 4 m, all 304; support frame of carbon steel | 0.8 MPa | 1 |
| `pl23-hx-24p4` | 24.4 | straight tubes DN25, 2 m, 316L; with a support frame | 8 bar | 2 |
| `pl23-hx-10p2` | 10.2 | JAD X 9.88, 304L, 316L or 321 | 16 bar | 6 |
| `pl26-hx-10` | 10 | JAD X, material not printed | 16 bar | 1 |
| `pl21-hx-5p7` | 5.7 | JAD 6.50, 304L or 316L | 1.6 MPa | 6 |
| `pl21-hx-5p7b` | 5.7 | JAD 6.50, 321 | 1.6 MPa | 4 |
| `pl21-hx-2p2` | 2.2 | JAD K 3.18, 321, corrugated tubes | 1.6 MPa | 8 |
| `pl21-hx-2p2b` | 2.2 | JAD 3.18, material not printed | not printed | 1 |

The prices stand in this pull request, so "blind" holds only for whoever fixes the settings of the method before opening them.

## Limits

- A chosen offer can still fail before the contract is signed.
- 40 of the 117 prices come from a notice with a single offer.
- The buyers are mostly small companies; the equipment is small. Food, cosmetics, plastics and wood are more common than chemistry.
- The material of two tanks (for hydrochloric acid and zinc chloride) is not printed. They may be plastic; they were moved with the steel index and stand in the group "steel".
- Notices were chosen by words in the title. For compressors not every notice that was read became a record; the numbers are in the search log.
- For eight machines the printed power is a greatest value ("at most 45 kW"); the Czech records left such machines out. `design` and `note` say so.
- Notices that send the specification only against a promise of secrecy were left out; many larger projects do that (sulphuric acid tanks, a set of reactors for 8.5 million zloty).
- A notice that also allowed a used machine was left out (150582, 90520, 203684).

## For the maintainer to decide

**All seven accepted by the maintainer, 2026-12-25** (passed on by the coordinator). Points 4 to 6 are work still to be done.

1. **Accept these prices as kind A**, with the label "Polish tenders, chosen offer"? Recommended: yes. They are one step weaker than a signed contract, and the label says it.
2. **Accept the rule for net and gross** (cases A to E of Part 1)? Recommended: yes.
3. **Use Polish prices alone for an estimate?** Recommended: no, no kind passed.
4. **Take the two compressor prices with a pipe network out, and test screw compressors again with the Czech and Polish prices together?** Recommended: yes to both. They break the rule "one kind per price", and the two
   countries are at the same level. It must be a new test, with its rule written first; the pass above does not count.
5. **Run the built-up exchanger method on the blind set?** Recommended: yes, judged on the two process exchangers and the JAD heaters apart.
6. **Tanks and reactors with an agitator:** a price from volume alone does not work. Recommended: a built-up price from weight, agitator power and jacket, with these 21 prices as its test.
7. **More from this database?** Recommended: no for the kinds above; columns and evaporators need another source.

## For a person to check against the source

Open the link, then the tab "Oferty" for the price and "Ogłoszenie" for the size.

| Record | What to compare | Link |
|---|---|---|
| `pl22-hx-80` | exchanger, at least 80 m², 304; 261,000 PLN, net (annex 2; the offer form asks for "cena netto") | [86966](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/86966) |
| `pl23-hx-24p4` | two exchangers of 24.4 m², 316L; 299,750 PLN together, net | [172369](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/172369) |
| `pl20-ar-15p5` | reactor 15.5 m³, 55 kW, 240 °C; 583,412 PLN, net (part A) | [14761](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/14761) |
| `pl20-at-15p5` | mixing tank 15.5 m³, 22 kW; 327,483 PLN, net (part C) | [14761](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/14761) |
| `pl22-ar-3` | two reactors of 3 m³ with temperature units; 981,540 PLN gross, 798,000 net | [130581](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/130581) |
| `pl24-at-6` | mixer 6,000 litres; 857,136 PLN, net in the comment | [187674](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/187674) |
| `pl24-dr-200` | spray dryer, 200 kg/h of water; 2,037,000 EUR = 8,800,451.10 PLN | [201032](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/201032) |
| `pl26-fp-23` | filter press 23 m²; 439,927.76 PLN net in the comment | [272921](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/272921) |
| `pl21-sb-500b` | steam generator 500 kg/h; 252,000 PLN net in the comment | [24175](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/24175) |
| `pl21-st-50` | two tanks of 50 m³ for zinc chloride; 140,000 PLN, net | [34572](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/34572) |
| `pl23-ch-80` | chiller 80 kW for 22,256 PLN: a true price? | [178501](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/ogloszenia/178501) |

## Checks

- **Second reading of all 117 prices** by another route: every notice opened in a browser and the price of the chosen offer compared by a script. 117 of 117 the same. The digits of 106 sizes were found in the text of the
  page; the other 11 stand only in attachments, in a type code or as two motors, and were read once (`second-reading.json`).
- What each price includes was read again in the attachments after the first draft: 39 records had left out that installation or start-up is asked for. They were corrected before the test was run.
- 30 of the 97 buyers are private persons or partnerships of persons. Their tax numbers are not recorded.
- `python validation/python/check_cost_records.py`, `python validation/python/polish_prices.py`, `test/tender-prices.test.js`.
- **No person has checked a value yet.**

## Part 1: the rule of the test, written before any record was made

Written after a first sample of notices was read and before any price was put against another.

**Target** (the maintainer, 2026-12-24): a shown price of 100 means a real price from 40 to 160. So calculated over real, less one, lies between
-37.5 % and +150 %. Pass: at least 8 of 10 prices inside, with a whole buyer left out, and at least 5 prices that can be calculated, from at least 3 buyers.
Fewer: "not testable", without a verdict.

**Method:** the one of `czech_prices.py` (`buyer_out`, `result`), imported and unchanged. It is `predict` of `price_test.py`: the three prices of the same
kind nearest in size, moved to the size asked for; a size more than twice outside the others is refused. Nothing is fitted after the result is seen.

**The buyer** is the tax number (NIP) of the company or public body.

**Money:** zloty moved to 2025 with the Polish producer price indexes of Eurostat (C25 for vessels, tanks and exchangers, C28 for machines), then the mean zloty
rate of 2025 of the National Bank of Poland. A price of 2026 is taken as money of 2025, as in the Czech test. Plastic has no index: dollars of the day.

**Net or gross.** The page labels every price "Cena brutto" (gross), but some buyers write net prices into that field (notice 9269 says so in words). So the
label alone does not count. VAT of 23 % is taken out only in these cases:

| Case | What is done |
|---|---|
| A. A document or comment of the notice prints the net price, or both | that net price |
| B. The price divided by 1.23 is a rounder number of whole zloty than the price itself (12,300.00 gives 10,000.00) | gross; net = price / 1.23 |
| C. Neither number is whole zloty, and the notice says that gross prices are compared | gross; net = price / 1.23 |
| D. The price is a rounder number of whole zloty than price / 1.23, and the notice says that net prices are compared or were entered | net as printed |
| E. Everything else, also a bidder from abroad without a printed net price | left out |

"Rounder" means: divisible by a higher one of 1, 10, 100, 1,000 zloty, within one grosz.

**Groups.** A group is one kind of equipment, one unit of size, and one line of the list `GROUPS` in `validation/python/polish_prices.py`, committed with this file.
A tank with an agitator and a jacket is not mixed with one without a jacket, a vacuum mixer with a homogenizer not with either, a reactor with a design
pressure not with a tank. A kind that is not in the list gets no test.

**Between countries:** one common slope and one factor for each kind, over the sizes both have (`ratio` of `czech_prices.py`), only for like goods. A ratio is
called stable only if at least three kinds can be compared and their factors lie within a factor of 1.5 of each other.

**Shell-and-tube exchangers:** if five or more with an area are found, they are listed as a blind set for the built-up price of decision 2026-12-24-04. That
method is not run on them.
