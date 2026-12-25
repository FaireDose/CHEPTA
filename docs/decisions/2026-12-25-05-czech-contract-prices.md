# 2026-12-25-05: prices of process equipment in Czech public contracts

Branch `claude/cost-czech-contracts-c2d`. Records, a check script, a test and documents; nothing in the engine or the interface.

## In short

- **88 Czech prices with a size**, from 47 buyers, 2019 to 2026, are recorded: 21 plate exchangers, 26 pumps, 20 compressors, 5 pressure
  vessels, 6 tanks, 3 blowers, 4 mixers, 3 shell-and-tube exchangers. No column, no process reactor, no air cooler, no evaporator.
- **Two kinds pass the ±60 % target** with a whole buyer left out: brazed plate exchangers (19 of 21, median error 28 %) and packaged
  screw compressors (14 of 16, median error 17 %). Dry pumps fail (3 of 9). The other nine groups are too small to test.
- **Both passes are narrow.** The compressors that were tested have 5.5 to 11 kW. The plate exchangers come from two makers; with a whole
  maker left out only 14 of 19 are inside (74 %, a fail).
- **No fixed ratio between countries.** Czech over Ukrainian prices: 0.89 to 1.49 for the five kinds that can be compared at all, 3.0 and 0.36 for two
  that are not alike. Against US prices: nothing reliable.
- **The equipment is small and serves heating, water and air.** Large process equipment is hardly bought under this register, or is bought
  with its installation in one price.
- **Poland is worth a worker:** its portal prints the chosen offer's price and a full specification with the size.

## May the prices be reused? Yes

| What | The words | Where |
|---|---|---|
| The register's data | «Metadata zveřejněná v Registru smluv jsou považována za tzv. otevřená data» (metadata published in the register are open data). Who takes the data set becomes the controller of the personal data in it | [open data page of the register](https://smlouvy.gov.cz/stranka/otevrena-data), operator Digitální a informační agentura |
| What open data means | «... jejichž způsob ani účel následného využití není povinným subjektem, který je zveřejňuje, omezen ...» (neither the way nor the purpose of reuse is limited) | [Act 106/1999, section 3(5)](https://www.zakonyprolidi.cz/cs/1999-106) |
| The contracts attached | «Ochrana podle práva autorského se nevztahuje na a) úřední dílo, jímž je ... veřejně přístupný rejstřík a sbírka jeho listin ...» (no copyright in a publicly accessible register and its collection of documents) | [Copyright Act 121/2000, section 3](https://www.zakonyprolidi.cz/cs/2000-121) |
| The register itself | «Registr smluv je přístupný způsobem umožňujícím bezplatný dálkový přístup.» (free remote access) | [Act 340/2015, section 4(3)](https://www.zakonyprolidi.cz/cs/2015-340) |

- That the contracts are "the collection of documents" of the register is my reading of the act, not a sentence of the operator. Only facts are
  recorded from them: price, size, material, pressure, date, the buyer's register number. No document, person, contact or supplier. The maker's type
  code is kept, because it proves the size.
- The national catalogue (data.gov.cz, opendata.gov.cz) did not answer or refused the request; it was not pursued.

## What was found

37 monthly files (all of 2024 and 2025, January to November 2026, May 2019, September 2022) hold 3,378,019 records. 14,697 titles have a word
for the equipment. The documents of 446 of them were read, and 81 orders and contracts gave the 88 prices.

**The sample came first:** May 2019, September 2022 and January 2025 gave 11 prices that could be used, so the search went on.

Prices without VAT, one unit; dollars of 2025 (below).

| Kind | Prices (buyers) | Sizes | One unit, crowns | Dollars of 2025: lowest, median, highest |
|---|---|---|---|---|
| Shell-and-tube, helical tubes, stainless (JAD) | 3 (3) | 4 to 18.4 m² | 58,500 to 172,800 | 2,700 / 3,100 / 7,800 |
| Plate exchangers, brazed | 21 (10) | 4.9 to 54 m² | 52,849 to 296,248 | 2,400 / 4,900 / 13,500 |
| Pressure vessels, water and air | 5 (4) | 0.15 to 6.3 m³ | 48,204 to 242,000 | 2,200 / 5,300 / 11,000 |
| Tanks, steel | 2 (2) | 5 and 28.2 m³ | 354,400 and 715,000 | 16,200 and 32,600 |
| Tanks, plastic | 4 (4) | 2.7 to 12 m³ | 31,550 to 254,650 | 1,300 / 6,200 / 11,600 |
| Air compressors, screw | 17 (14) | 5.5 to 75 kW | 56,869 to 446,500 | 2,600 / 7,200 / 20,600 |
| Air compressors, piston | 2 (2) | 7.5 kW | 68,497 and 72,280 | 3,100 and 3,300 |
| Gas compressor, explosion-proof | 1 | 7.5 kW, 65 m³/h | 483,875 | 22,300 |
| Blowers | 3 (3) | 102 to 8,247 m³/h | 84,982 to 2,543,200 | 3,900 / 28,700 / 116,100 |
| Pumps, submersible | 11 (1) | 16 to 203 m³/h | 62,500 to 1,122,434 | 2,900 / 5,400 / 51,800 |
| Pumps, dry | 12 (4) | 12 to 180 m³/h | 44,564 to 949,915 | 2,100 / 8,100 / 43,300 |
| Pumps, by motor power | 3 (3) | 10 to 22 kW | 144,000 to 211,100 | 7,000 / 7,400 / 9,600 |
| Mixers, submersible, waste water | 4 (3) | 1.5 to 10 kW | 179,427 to 483,081 | 8,200 / 13,800 / 24,800 |

- **Most useful for a chemical plant:** magnetic drive pumps for nitric acid and with ETFE lining, a pump for ammonium salt solution, ion
  exchange pumps, explosion-proof pumps. Almost all were bought by DIAMO, the state company that cleans mine water (23 of the 88).
- **Money:** crowns moved to 2025 with the Czech producer price indexes of Eurostat (C25 for vessels, tanks and exchangers, C28 for machines),
  then 21.91 crowns for a dollar, the mean of 2025. The rate of the day (Czech National Bank) stands in each record. Plastic tanks have no index: dollars of the
  day. Eurostat counts exchangers under C28 and not C25; the rule below was not changed after it was written, and it moves 2024 prices by
  2 %, 2022 prices by 14 %.
- **Installation is inside the price** in 7 records; `includes` says so in capitals. A working or greatest pressure is kept apart from a design pressure.
- The register does not give the other offers, so nothing can be said about the spread of bids.

**Where the size comes from.** Printed in the order for vessels, tanks, blowers and most machines. For exchangers it comes from the maker's document
for the type code: the exact type for 15 of the 24 exchangers, and for **9 plate exchangers** the area per plate that the maker prints for other plate numbers
(for example 0.195 m² for each plate of SWEP B427 less two, the same at 120, 140, 180, 240, 300, 340 and 400 plates). The task asked for the exact
type; these 9 are marked "calculated" in `design`, and the test is also shown without them.

## The test

Rule: Part 1, committed before the records were added. Recompute: `python validation/python/czech_prices.py --rows`.

| Group | Calculated | Inside -37.5 to +150 % | Median error | Verdict |
|---|---|---|---|---|
| **Plate exchangers, brazed** | 21 | 19 (90 %) | 28 % | **passes** |
| **Air compressors, screw** | 16 | 14 (88 %) | 17 % | **passes** |
| Pumps, dry, by flow | 9 | 3 (33 %) | 91 % | **fails** |
| Shell-and-tube | 2 | 2 | 4 % | not testable |
| Pressure vessels, with the earlier one of 40 m³ | 4 | 3 | 51 % | not testable |
| Plastic tanks | 3 | 0 | 67 % | not testable |
| Submersible pumps | 0 | – | – | not testable: one buyer |
| Steel tanks, piston compressors, blowers, pumps by power, mixers | 0 to 3 | – | – | not testable |

- **Asked after the run, so not part of the verdict:** with only the 12 plate exchangers whose exact type has a printed area, 12 of 12 are inside,
  median error 10 %. But all 12 are SWEP. With a whole maker left out, 14 of 19 are inside and the median error is 91 %: the Alfa Laval units cost about
  twice as much per m². So the test shows that a catalogue exchanger has a stable price, not that the price of any plate exchanger is known.
- The dry pumps fail for a plain reason: head, lining and motor differ, and the flow alone does not show it.
- After the first run three more pump orders were read and added (`cz24-pu-48`, `cz24-pu-14a`, `cz24-pu-14b`). They changed the dry pumps from 4 to 3 of 9 inside. No verdict changed.

## Between countries

Factor over the sizes both have; in brackets the numbers of prices. One standard error is a factor of 1.2 to 1.9.

| Kind | Czech over Ukrainian | Czech over US | Alike? |
|---|---|---|---|
| Shell-and-tube | 1.10 (3, 13) | too few | partly: both are heaters from a catalogue |
| Screw compressors | 0.90 (6, 8) | too few | **yes** |
| Blowers | 0.89 (2, 5) | 1.03 (3, 31) | partly: other types |
| Pressure vessels | 1.19 (5, 11) | 0.18 (5, 10) | partly: small water vessels against process vessels |
| Plate exchangers | 1.49 (21, 12) | 0.19 (4, 2) | no: brazed against framed |
| Tanks, steel | 3.0 (2, 19) | 0.82 (2, 16) | no: one stainless, one insulated |
| Pumps, by flow | 0.36 (23, 2) | 0.57 (23, 42) | no: small pumps against boiler and oil pumps |

- By the rule there is **no stable ratio**: the factors spread by far more than 1.5.
- What can be said: where the goods are nearly alike (first four rows), Czech prices lie within about 20 % of the Ukrainian ones. That is the size of the error itself.
- This is a surprise, because "Ukraine is cheap" was the working idea. It points at catalogue goods that are traded everywhere. It says nothing about equipment welded to order.

## Shell-and-tube exchangers and the built-up price

Only three were found, five were asked for. So there is **no blind set** for the method of decision 2026-12-24-04, and that method was not run on them. Nine more
orders name such an exchanger, but not both its price and its area: six ELTE MAX and one HCT (no open area), one JAD with the price blacked out, one JAD inside a larger contract.

## Poland, one look

The [database of tenders of EU-funded projects](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl) opens in a normal browser without login.

- **Price: yes.** A settled notice has a tab "Oferty" with «Została wybrana oferta» (an offer was chosen) and its gross price, and the other offers. Seen: 13,948.20,
  32,988.60 and 93,900.00 PLN (notices 27958, 150350, 71960). A fourth settled notice chose no offer.
- **Size: yes, in the text of the notice.** For example: exchanger type JAD 6.50, at least 5.7 m², 1.6 MPa, six pieces; a tank with agitator, at least 5,000 litres.
- **Terms:** the [rules](https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/regulamin), chapter II, point 5, allow reuse if the ministry is named as the source, with the date and a note
  that the data were processed.
- **Number:** about 720 settled notices answer to "wymiennik płaszczowo-rurowy" (shell-and-tube exchanger), many of them not about exchangers.
- **Limits:** the price has VAT in it, and it is the chosen offer, not a signed contract. The size is what the buyer asked for, often "at least". Installation is often inside.

The buyers are companies, also chemical ones, so tanks with agitators and reactors appear, which no other portal gave. **Recommended: yes, one worker.**

## Limits

- 23 prices come from one buyer (DIAMO), and 13 of the 21 plate exchangers from two buyers.
- Titles were chosen by words. An order called only "purchase contract" was not seen, and some titles were passed over by eye.
- The word filter dropped repairs, hospitals, laboratories and household goods.
- For pumps "at most" flows were taken in four records; `note` says so.
- The years 2016 to 2018, 2020, 2021 and 2023 were not read.

## For the maintainer to decide

**All five accepted by the maintainer, 2026-12-25** ("ok with all recommendations", with the merge of pull request 330; passed on by the coordinator). The Polish search is running.

1. **Accept these prices as kind A**, as the Ukrainian ones? Recommended: yes, shown as "Czech public contracts".
2. **Accept the area per plate** for the 9 plate exchangers? Recommended: yes, only when the maker prints the area for two or more other plate numbers and they agree (the rule is in
   DATA_RULES section 14, marked as proposed).
3. **Use the Czech prices in the estimate?** Recommended: plate exchangers of the brazed type up to 54 m², and screw compressors from 5.5 to 11 kW; nothing else yet.
4. **Send a worker to the Polish database?** Recommended: yes, before more Czech years.
5. **One level for Czech and Ukrainian prices?** Recommended: not yet; the numbers allow it for screw compressors only.

## For a person to check against the source

Open the link, then the attached file. Price is without VAT.

| Record | What to compare | Link |
|---|---|---|
| `cz24-hx-18p4` | JAD X 12.114, 172,800 CZK in the offer; 18.4 m² in the maker's table | [27567639](https://smlouvy.gov.cz/smlouva/27567639) |
| `cz25-hx-4` | JAD X 5.38, 58,500 CZK; 4 m² in the maker's table | [35961105](https://smlouvy.gov.cz/smlouva/35961105) |
| `cz25-hx-5p3` | three JAD X 6.50 with installation, 203,660 CZK | [31886572](https://smlouvy.gov.cz/smlouva/31886572) |
| `cz25-phe-46p4` | SWEP B427M1x240, 149,150 CZK; 46.4 m² in the maker's sheet | [32258708](https://smlouvy.gov.cz/smlouva/32258708) |
| `cz25-phe-33` | CB 300 with 120 plates, 296,248 CZK; is the area right? | [31764136](https://smlouvy.gov.cz/smlouva/31764136) |
| `cz24-pv-1p6` | vessel 1,600 litres, PN 10, 242,000 CZK | [31669316](https://smlouvy.gov.cz/smlouva/31669316) |
| `cz24-pv-6p3` | two heaters of 6,300 litres with a coil, 219,800 CZK each | [27450895](https://smlouvy.gov.cz/smlouva/27450895) |
| `cz25-st-28` | four stainless tanks of 28.2 m³, 1,417,600 CZK together | [36623981](https://smlouvy.gov.cz/smlouva/36623981) |
| `cz24-co-75` | compressor 75 kW, 446,500 CZK | [29843776](https://smlouvy.gov.cz/smlouva/29843776) |
| `cz25-bl-160` | blower 2,290.9 l/s, 160 kW, 2,543,200 CZK with installation | [35679677](https://smlouvy.gov.cz/smlouva/35679677) |
| `cz26-pu-12` | nitric acid pump, 12 m³/h, 143,320 CZK each | [38030817](https://smlouvy.gov.cz/smlouva/38030817) |
| `cz25-pu-50` | pump for salt solution, 50 m³/h at 75 m, 761,363 CZK | [33440784](https://smlouvy.gov.cz/smlouva/33440784) |

## Checks

- Every price of the 88 was found again by a script as digits in the text of its document.
- Second reading of 26 records by another route: the file downloaded again, turned into pictures and read by OCR. 26 of 26 prices the same; 24 of 26 sizes seen, the
  sizes of `cz25-bl-160` and `cz26-pu-12` were not legible that way (`second-reading.json`).
- `python validation/python/check_cost_records.py`, `python validation/python/czech_prices.py`, `test/tender-prices.test.js`.
- **No person has checked a value yet.**

## Part 1: the rule of the test, written before the test was run

Unchanged since commits 5783b244 and 1a135dca, when this file had the number 2026-12-25-01.

Written after the first sample was read and before any price was compared with another by calculation.

- **Target** (the maintainer, 2026-12-24): a shown price of 100 means a real price from 40 to 160. So calculated over real, less
  one, lies between -37.5 % and +150 %. Pass: at least 8 of 10 prices inside, with a whole buyer left out.
- **Method:** the one of `price_test.py` (`predict`), unchanged: the three prices of the same kind nearest in size, moved to the
  size asked for. The slope is that of the other prices when there are three that span a factor of 3, else the exponent of
  that script. A size more than twice outside the other sizes is refused and counted apart.
- **Testable:** at least 5 prices that can be calculated, from at least 3 buyers. Fewer: "not testable", without a verdict.
- **Money:** Czech crowns moved to 2025 with the Czech producer price index of Eurostat (C25 metal products for vessels, tanks and
  exchangers; C28 machinery for pumps, compressors, blowers and mixers), then the mean crown rate of 2025. A contract of 2026 is
  taken as money of 2025, as in decision 2026-12-24-03.
- **The same thing bought again by the same buyer** (same type code) stays in the records; in the test the whole buyer is left out,
  so it cannot predict itself.
- **Between countries:** one common slope and one factor for each kind, over the sizes both have, as in `tender_prices.py`. A ratio
  is called stable only if at least three kinds can be compared and their factors lie within a factor of 1.5 of each other.
- **Shell-and-tube exchangers:** if five or more are found, they are listed here as a blind set for the built-up price of
  decision 2026-12-24-04. That method is not run on them.
- **The groups** are the twelve of `validation/python/czech_prices.py` (list `GROUPS`), committed with this line, before the records
  were added and before the script was run on them. A dry pump and a submersible one, and flow and motor power, are not mixed.
