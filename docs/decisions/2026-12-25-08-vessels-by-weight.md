# 2026-12-25-08: the price of a pressure vessel from its weight

Branch `claude/cost-vessels-weight-c2j`. Records, scripts and rules only, nothing in `src/`.

## In short

- **More prices:** 41 British vessels with size and cost, 31 of them with weight (1970 to 1973), 21 new Ukrainian contract prices, prices of US water vessels, and a US maker's estimates for thick vessels (1957).
- **Weight is the right measure.** In the British data price goes with weight^0.86 (± 0.03). Once the weight is known, wall and length (British data) and pressure (Ukrainian data) add nothing that can be measured.
- **Inside Ukraine the price by weight passes:** 25 of 29 inside the target with the whole buyer left out, middle error 18 %. By volume 23 of 27 and 29 %. So the count is no better, the middle error is.
- **The blind part fails:** of the prices never tried before, 11 of 18 inside (by volume 14 of 17). The older Ukrainian prices held no water filter shells, which cost about half as much again per weight.
  I therefore recommend "provisional", not "accepted".
- **For the United States nothing passes** except the route whose hours come from those same prices. There is still no usable US or West European vessel price.
- **Ukraine proves nothing about the West.** Its prices test the slope, not the level elsewhere. For Western Europe there are only calculated figures, untested (Part 5).
- **Metal price:** 10 % more for steel goes with about 3 % more for tanks in the same year and 1.5 % in the next. Prices are moved with the tank index, not with steel.

## Part 1: written before the comparison

Committed before any Ukrainian or US vessel price was compared with a price calculated by the method below. **Known before:** the coordinator's first look
at the 14 Ukrainian vessels and receivers of `tender-prices.json` (12 of 14 inside by weight, 9 of 14 by volume), the results of
decisions 2026-12-24-02 and 2026-12-25-01 on the US vessels, and the fit to the thesis of Aswed, repeated here, from which the slope comes. **Not known:** the result
for the 18 new Ukrainian prices in `vessel-prices.json` that enter the test, and for the two separators of 1.4 m, which had no volume and were never tested. These 20 are
called "kept aside".

**Weight, W in kg.** One method for all:

1. The weight printed for the vessel, or in the maker's passport of the same type code.
2. Else section 9 of [COST_METHOD.md](../COST_METHOD.md) as it stands: cylinder and two 2:1 ends, 137.9 MPa, weld factor 0.85 to 50 bar and 1.0 above, corrosion 1.6 mm (none for stainless), wall at least 6 mm,
   × 1.15 for nozzles and supports. A printed wall replaces the calculated wall of the cylinder; the ends are then at least as thick.
3. Shape: printed diameter and length. Only a diameter and a volume: the length follows. Only a volume: length = 3 × diameter.
4. Pressure: the design pressure; else the nominal or working pressure; else 10 bar.

Checked on one drawing in a bid (20 m³, 2,000 × 12 mm, 5,700 mm, for liquefied gas): printed 4,850 kg, calculated 4,866 kg.

**Slope.** Price goes with W^0.86, fixed. From the 41 British vessels: one slope and a level for each of the three groups gives 0.86 ± 0.03. It is not fitted again.

**Level.** The three nearest in weight of the like prices (or as many as there are), each moved with the slope, geometric mean. Not from the same buyer or source as the price tested. No price more
than a factor of 2 outside the weights of the like prices.

**Like** means: same country (public contracts of Ukraine; US prices), same class of material (carbon steel; stainless), unfired, one vessel without pipework on a frame. Air receivers and the shells of ion exchange
filters are in, and are also counted apart. Out: vessels with a coil, jacket, agitator, heater or bladder, below 0.3 m³, modules, two-vessel water systems with valves.

**Money.** Dollars of the day of the contract, then to 2025 with WPU1072; 2026 stays as it is.

**Routes, on the same prices:**

| | Route | How |
|---|---|---|
| 1 | by volume | `predict` of price_test.py as now (its own slope, three nearest), without the same buyer or source |
| 2 | by weight | above |
| 3a | built up, hours of section 10 | W × plate price at a small shop + 11.30 W^0.4075 h (stainless 21.53 W^0.4673) × shop rate of the country and year. For US prices this is no test: the hours come from them |
| 3b | built up, share of material | W × plate price / share of material in the trade's shipments (US Census 2022, metal tanks; Ukraine: 1 − value added / output) |
| 3c | built up, hours of open shop records | W × plate price + H (W/W₀)^0.86 × shop rate; H and W₀ the geometric means of two printed records: Aswed's example vessel (fabrication, drawings, inspection: 922 h) and Oak Ridge's (1,425 h) |
| 4 | published formula | `vessel` of published_formulas.py, with the pressure above |

**Tests.**

- **Blind:** the 20 kept aside, their level only from the 14 known before, without the same buyer.
- **All Ukrainian carbon steel vessels,** a whole buyer left out. The companies of one group (codes 30019775, 39585756, 00153100) are one buyer.
- **US:** carbon steel, a whole source left out; stainless has one source, so one price out, which is no verdict.
- Each also by pressure (to 10, 10 to 25, above 25 bar) and by kind.

**Pass:** calculated over real, less one, between −37.5 and +150 %, for at least 8 of 10, a whole buyer or source left out, with at least 5 prices from 2 sources. The verdict of the
Ukrainian vessels is that of "all"; the blind test is reported beside it. A price that the limits refuse is counted as refused, not as inside.

**Nothing is changed after the result is seen.** What is added later is marked as added and is in no verdict.

**The Polish prices** (branch `claude/cost-polish-tenders-c2h`, not opened): this method is run on them once, unchanged, with
`python validation/python/vessels_by_weight.py --file FILE --country PL`.

## Part 2: the result

Inside means calculated over real, less one, between −37.5 and +150 %. "Refused" are prices more than a factor of 2 outside the weights (or volumes) of the others. Each cell: inside / tested, middle error.

| Prices | By volume (now) | **By weight** | Built up, hours of section 10 | Built up, share of material | Built up, shop records | Published formula |
|---|---|---|---|---|---|---|
| **Ukraine, all, buyer left out** (34 of 16 buyers) | 23/27, 29 % | **25/29, 18 %: passes** | 19/34, 36 % low | 5/34, 54 % low | 1/34, 65 % low | 3/32, +399 % |
| – kept aside, **blind** (20) | 14/17, 31 % | **11/18, 41 %: fails** | 13/20, 33 % low | 2/20 | 1/20 | 2/18 |
| – process vessels | 10/14, 34 % | 11/14, 34 % | 10/19 | 4/19 | 1/19 | 2/19 |
| – filter shells | 8/8, 17 % | 10/10, 14 % | 5/10 | 0/10 | 0/10 | 1/8 |
| – air receivers | 5/5, 22 % | 4/5, 41 % | 4/5 | 1/5 | 0/5 | 0/5 |
| – to 10 bar | 16/16, 24 % | 16/18, 16 % | 11/19 | 2/19 | 0/19 | 2/17 |
| – 10 to 25 bar | 5/7, 32 % | 5/7, 43 % | 6/11 | 2/11 | 1/11 | 1/11 |
| – above 25 bar, to 63 | 2/4, 33 % | 4/4, 20 % | 2/4 | 1/4 | 0/4 | 0/4 |
| **US, carbon steel, source left out** (9) | 4/8, 72 % | 3/8, 79 %: fails | 6/9, 33 % (no test) | 1/9 | 2/9 | 3/9 |
| US, stainless, one price out (5, one source) | 3/3 | 3/3 (no verdict) | 5/5 (no test) | 0/5 | 0/5 | 3/5 |

- **On the 27 prices that both routes answer,** each has 23 inside. The middle error is 18 % by weight and 29 % by volume. That is a small gain, not proof.
- **Where weight helps is pressure.** Volume gives the same price for 10 and for 40 bar. Above 25 bar weight has 4 of 4, volume 2 of 4. Four prices are too few for a verdict.
- **Tested range: 0.4 to 4.5 t.** The five vessels from 21 to 47 t (80 to 200 m³) come from one buyer and are refused in the test.
- **The big misses** by weight: a 0.9 m³ separator with internals (−79 %), a blowdown vessel for 2 bar (+161 %), one separator (−44 %), one receiver (−41 %).
- **Built up is too low in Ukraine,** by about a third with the hours of section 10. Hours from the two open shop records are far too few: they hold no small vessels and no nozzle-rich ones.
- **Compared with the first look** of the coordinator: the slope is the same (0.86), 41 of 41 British vessels inside, middle error 20 % (they had 19 %), by volume 31 of 41, 26 %. Printed weight over shell and ends is 1.21 (they had 1.23).
  Two more rows of the thesis have a cost per m³ ten times too small (30 and 31), and nos. 2, 24 and 38 have other slips.

## Part 3: what each factor does

| Factor | Effect on the price | From | Sure? |
|---|---|---|---|
| **Weight** | +10 % weight: +8.5 % (Britain), +7.5 % (Ukraine; exponent 0.76 ± 0.05) | 41 and 34 prices | **measured** |
| Wall | once weight is known: exponent 0.03 ± 0.10, nothing | Britain | measured |
| Diameter, length, wall together | exponents 1.07 ± 0.20, 0.61 ± 0.12, 0.76 ± 0.09 | Britain | measured |
| Length over diameter | −0.08 ± 0.11, nothing | Britain | measured |
| Pressure, same volume | four times the pressure: about +45 % (exponent 0.27 ± 0.09) | Ukraine | measured, mostly below 25 bar |
| Pressure, same weight | 0.04 ± 0.10, nothing | Ukraine | measured |
| Pressure, water vessels | 125 to 150 psi: +5 and +7 % for a two-vessel system; the bare vessel is about 18 % heavier | US water district | measured, two cases |
| Stainless instead of carbon steel, same volume | 1.6 to 2.3 times, middle 2.0 | EPA, 5 sizes, one source | measured, ordinary pressure |
| Solid stainless instead of clad, 41 to 124 bar | 1.31 to 1.35 times | a maker's estimates, 1957 | an estimate |
| The shop and the steel grade | a factor of 3.7 between the three British groups at equal weight | Britain | measured, cause not printed |
| Code | 1.0 to 1.22 between the codes of the 1970s | Aswed, Table 4.9 | plausible: the author's estimate |
| Inspection | 1.5 to 2 times the inspection hours for a 2 in wall or for stainless | Aswed, Table 4.2 | plausible |
| **Metal price** | steel +10 %: tanks +2.8 % the same year, +1.5 % the next (77 years, R² 0.42). 2020 to 2021: steel +90 %, tanks +27 % | US indexes | **measured** |
| – in one contract | the steel rise of 2021 added 4,709 $ a vessel, 2.5 % of the price | US water district | measured, one case |
| Year | moved with the tank index, five of six contracts of 2017 to 2025 for the same 2 m filter shell agree within 9 %; the sixth is 40 % lower | Ukraine | measured |
| Country | US vessels cost about 3.9 times the Ukrainian ones of the same weight, air receivers 1.3 times | medians at 1 t | not like with like |
| Number of equal vessels (1 to 3) | exponent 0.21 ± 0.19, nothing | Ukraine | not measurable here |

**Level, 1 t of carbon steel, dollars of 2025** (slope 0.86): Ukraine 6,400 $ (process vessels), 9,900 $ (filter shells), 6,600 $ (air receivers); US 24,900 $; Britain of 1972 4,400, 7,000 and 16,200 $ for the three groups.
The British figures use one exchange rate and one US index over 53 years: an indication only.

**Two sets shown, not judged.** The 1957 estimates have the same slope (0.86 clad, 0.91 stainless) at 71 to 314 t, but they are nuclear vessels at 92 to 146 $ per kg. For the US water vessels, half a system costs 284,000 $ (2025) with lining,
pipework and 11 valves; the bare vessel by weight comes to 63,000 $.

## Part 4: added after the result (in no verdict)

| Setting changed | All (25/29, 18 %) | Kept aside (11/18, 41 %) |
|---|---|---|
| slope 0.70 | 25/29, 23 % | 11/18, 41 % |
| slope 1.00 | 25/29, 18 % | 11/18, 38 % |
| five nearest | 27/29, 33 % | 12/18, 21 % |
| all prices | 25/29, 28 % | 15/18, 28 % |
| buyers left in, one price out | 30/34, 17 % (volume 29/32, 21 %) | – |

The slope hardly matters. The blind failure comes from the level: five of the seven misses are 2 m filter shells, compared with air receivers. Averaging more prices would have helped. The method was **not** changed for it.

## Part 5: other countries (added after the result, in no verdict)

Asked by the coordinator after the test had been run: do Ukrainian prices say anything about Western Europe or the US?

**Slope and level are two questions.** The slope comes from British vessels, and Ukrainian prices agree with it. They say nothing about the level elsewhere. The US level has its own test above, and it fails.

**One vessel, 10 m³, carbon steel, dollars of 2025:**

| Country | 10 bar | 40 bar | What it is |
|---|---|---|---|
| **Ukraine** | 14,200 | 33,300 | **measured level**, 34 contracts by weight |
| US | 28,900 | 50,200 | from nine real prices by weight; **failed its test**, not usable |
| US | 34,500 | 62,700 | calculated: plate + hours of section 10 × shop rate; the hours come from those nine prices |
| Belgium | 42,900 | 78,700 | calculated, **untested** |
| Austria | 39,700 | 73,300 | calculated, untested |
| Netherlands | 39,100 | 72,300 | calculated, untested |
| Germany | 34,300 | 64,400 | calculated, untested |
| Italy | 32,300 | 60,900 | calculated, untested |
| France | 26,700 | 51,600 | calculated, untested |
| Spain | 23,500 | 46,300 | calculated, untested |
| Poland | 17,400 | 36,100 | calculated, untested |
| Czechia | 17,300 | 36,000 | calculated; two real prices of other vessels: −24 % and −50 % (the second prints no pressure) |
| Ukraine | 7,500 | 19,600 | calculated the same way: about half the measured level |

The shop rate is Eurostat's value added per hour worked (sbs_ovw_act, C25.29, 2023: Germany 51.74, Netherlands 59.70, Belgium 66.11, Austria 60.71, Italy 48.27, France 38.92, Spain 33.61, Poland 23.33, Czechia 23.21 €),
brought to the US quantity with the two US shares, as for Ukraine. **No real West European vessel price was found, so these are calculations, not prices to use.**

**Are more hours spent where the hour is cheap? Yes, by the accounts of the trade; how many more is open.** No vessel price is used here:

| Tank and vessel shops, 2023, $ per hour of all employees | Value added | Purchased inputs, mostly metal |
|---|---|---|
| Germany | 56 | 97 |
| Czechia | 25 | 62 |
| Ukraine (steam generators) | 7 | 12 |
| US (heat exchangers and boilers, 2022) | 61 | 101 |

- Over 24 European countries the material worked per hour rises in step with the value of an hour (exponent 1.08 ± 0.09, R² 0.86). Ukraine was not in the fit and lies on the line: 12.1 against 12.7.
- So the low hours in Ukraine fit a real cause: hours measured on US prices are too few for a shop with cheap labour.
- **The full correction is wrong too.** It would make a vessel cost nearly the same everywhere, and the Ukrainian prices would come out 4 times too high (10 of 34 inside). The accounts cover different products and bought-in parts. I fitted no number in between.
- For Western Europe it matters little, because the hour costs about as much as in the US: Germany 34,300 or 37,500 $, France 26,700 or 38,300 $.
- Oak Ridge's 1,425 hours against about 960 by our formula is a **US** case, so wages do not explain it. It is a layered, clad vessel for 430 bar; the formula was made from thin ones.

## Worked example, with a calculator

Carbon steel, 10 m³, length = 3 × diameter, level of Ukrainian contracts.

| Step | 10 bar | 40 bar |
|---|---|---|
| Diameter: (12 V / 10 π)^(1/3); length 3 D | 1.563 m; 4.690 m | the same |
| Wall: P R / (117.2 − 0.6 P) + 1.6 mm, P in MPa | 8.29 mm | 28.82 mm |
| Ends: P D / (234.4 − 0.2 P) + 1.6 mm | 8.26 mm | 28.35 mm |
| Cylinder: π (D + t) t L × 7,850 × 1.15 | 1,733 kg | 6,102 kg |
| Two ends: 2 × 1.084 (D + u)² u × 7,850 × 1.15 | 399 kg | 1,406 kg |
| **Weight** | **2,132 kg** | **7,507 kg** |
| Three nearest prices (kg; $ of 2025) | 2,078; 11,495 – 2,322; 21,711 – 1,925; 11,075 | 4,419; 24,867 – 4,119; 19,501 – 4,076; 17,064 |
| Each × (W / its weight)^0.86 | 11,752; 20,176; 12,094 | 39,225; 32,678; 28,851 |
| **Price: cube root of the product** | **14,200 $** | **33,300 $** |
| Real price expected between 40 and 160 % | 5,700 to 22,700 $ | 13,300 to 53,300 $ |
| By volume, as now | 12,500 $ | 12,500 $ |

So 40 bar costs 2.3 times 10 bar. The vessel for 40 bar is heavier than any that was tested (4.4 t): take its price as an extrapolation. A US price would be several times higher and is not given.

## Limits

- **The level is Ukrainian public buying.** It is not a West European or US price.
- **30 of 34 weights are calculated, most of them with a wall from the formula.** Real shells can be thicker than the least wall. 137.9 MPa is used for all steels.
- Filter shells hold stainless distributors, some also lining or valves. For four 2 m filters the length or volume comes from another tender for the same type code.
- 15 % for nozzles and supports: the British vessels print 21 %. With one method on both sides the choice nearly cancels.
- The thesis prints cost "after completion", not whether profit is in it, and no pressure. Its third group may be estimates: it follows its line within 13 %.
- **No reactor, no tray column shell, no clad vessel was tested.** For a column shell without trays the weight route is a reasonable guess, with that name beside it.
- Between 21 and 47 t there is one buyer. Between 10 and 25 bar 5 of 7 are inside, below the rule.
- The Polish prices were not on `main` when this was finished. The command is in Part 1.

## On what terms the sources may be used

| Source | Terms | What is taken |
|---|---|---|
| Aswed 1975, Oxford | copyright of the author; the archive allows one copy for private study or non-commercial research and no use for profit; no open licence | single facts with the citation. The full table stands in the records as numbers: see point 5 below |
| OSTI 4331302 and 1072154 | reports to the US Government, free at OSTI | facts |
| Orange County Water District | agendas of a public agency, no licence printed | facts, no maker named |
| Prozorro | free reuse with a link | facts |
| BLS, Federal Reserve, by FRED | US Government work | yearly means |

## For the maintainer to decide

**All six accepted by the maintainer, 2026-12-25** (merge of pull request 332; passed on by the coordinator). Point 6 was done the same day by the coordinator on the file of pull request 334: it holds only two
Polish pressure vessels, of 1 and 3 m³. Both are refused by the limits of the method, so there is no result, and "provisional" stays.

1. **Price by weight for carbon steel vessels at the Ukrainian level?** Recommended: **yes, "provisional"**, from 0.4 to 4.5 t and up to 63 bar, slope 0.86, named "Ukraine, public contracts". It replaces the price by volume there, because only weight sees the pressure.
2. **Vessels at the US and West European level, stainless, and above 4.5 t:** recommended: still **no price**. The calculated figures of Part 5 may be shown as "calculated, untested", never in a total.
3. **Filter shells as a family of their own?** Recommended: yes, like air receivers. It is also what the blind test showed.
4. **Refuse the two built-up routes from material share and shop records, and the published formula, for vessels?** Recommended: yes.
5. **The thesis table.** Recommended: keep it as cited facts in the repository only, never in the package. If you prefer no whole table without a licence, only the fitted slope and the counts stay.
6. **Next:** run the frozen method once on the Polish prices. If it passes there, "provisional" can go.

## For a person to check against the source

| What | Value | Where |
|---|---|---|
| Thesis no. 11 | 12 m, 3.6 m, 54.5 mm, 82,700 kg, 13,366 £ | [thesis](https://ora.ox.ac.uk/objects/uuid:4f4b49f8-812f-4daf-88c2-e085dcd42482), PDF page 54 |
| Thesis no. 31 | printed 12,700 kg and 0.265 £/kg with 33,700 £; we use 127,000 kg | the same, PDF page 55 |
| Thesis no. 16 | 0.9 m, 9.75 mm, 1,200 kg, 490 £ | the same, PDF page 54 |
| Vessel B, 1957 | clad 78 t net, 650,520 $; stainless 86 t, 856,560 $ | [OSTI 4331302](https://www.osti.gov/servlets/purl/4331302), PDF page 212 |
| Four ammonia vessels | 144,839.46; 120,408.72; 164,907.60; 15,269.22 UAH without VAT | [UA-2018-06-13-002936-a](https://prozorro.gov.ua/tender/UA-2018-06-13-002936-a), contract, annex 1 |
| Condensate drum, 55 bar | 530 × 9 mm, 10,000 mm; 162,696 UAH with VAT | [UA-2021-04-28-001662-b](https://prozorro.gov.ua/tender/UA-2021-04-28-001662-b), OL5 and contract |
| Methanol drum, 16 bar | 1,600 × 2,500 mm; 351,000 UAH | [UA-2023-05-30-003113-a](https://prozorro.gov.ua/tender/UA-2023-05-30-003113-a), OL 1 and contract |
| Gas storage, 200 m³ | 18 bar, 20 mm, 21,000 mm; 4,200,000 UAH net | [UA-2024-09-19-013752-a](https://prozorro.gov.ua/tender/UA-2024-09-19-013752-a), bid specification |
| Filter shell, 0.7 m | 575 kg; 148,333.33 UAH | [UA-2023-09-22-003617-a](https://prozorro.gov.ua/tender/UA-2023-09-22-003617-a), passport, page 2 |
| US water vessels | 446,560 $ at 125 psi, 476,360 $ at 150 psi | [agenda of 9 March 2022](https://www.ocwd.com/wp-content/uploads/wic_202200309.pdf), quote |

## Checks

- Second reading: all 41 rows of the thesis typed again from the turned and enlarged page, no difference; what was read once is said in `vessel-prices.json`.
- `python validation/python/vessels_by_weight.py`, `vessels_factors.py`, `vessels_countries.py`, and the independent `vessels_by_weight_check.py` (formulas written again): no difference. `test/vessels-by-weight.test.js`.
- What was searched and not taken: `validation/data/searches/2026-12-25-vessels-by-weight.json`.
- Order of the commits: rule and records `adc109c`, script, result. The method was not changed after the first run.
- **No person has checked a value yet.**
