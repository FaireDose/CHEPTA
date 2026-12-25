# 2026-12-24-04: the built-up price of a shell-and-tube exchanger

Branch `claude/cost-exchanger-built-up-c2c`. Records and scripts only, nothing in `src/`.

## Summary

**The ordinary shell-and-tube exchanger now meets the ±60 % target with a built-up price.** On the 17 Ukrainian contract prices kept
aside and never tried before, 14 are inside (82 %; the rule asks 80 %). It is a narrow pass. The old route had 0 of 13 US prices inside.

| Real prices | Inside ±60 % | Within ±30 % | Median error | Blind? |
|---|---|---|---|---|
| **Ukraine, kept aside** | **14 of 17 (82 %)** | 7 of 17 (41 %) | 36 % | **yes** |
| Ukraine, open | 15 of 16 (94 %) | 11 of 16 (69 %) | 21 % | not used to change anything |
| Ukraine, all | 29 of 33 (88 %) | 18 of 33 (55 %) | 26 % | partly |
| US, ordinary | 4 of 5 (old: 0 of 5) | 2 of 5 | 34 % (old: 67 %) | **no**, prices known before |
| US, number of shells unclear | 2 of 2 | 1 of 2 | 25 % | no |
| **US, near 3,000 psig** | **0 of 6** | 0 of 6 | 65 % | no |

- **What was missing was the work on the tubes and the price of a shop hour.** An exchanger maker counts about one hour per tube; the old
  route counted machine minutes. An hour must also carry what the whole firm lives on: 110 $ in the US accounts of 2022, not a wage.
- **One method explains both countries.** Same hours, two shop rates: 123 $ per hour in the US (2025), 6 to 25 $ in Ukraine (2017 to 2026).
  The middle error is −22 % on the US prices and +10 % on the Ukrainian ones. With the US rate in Ukraine only 4 of 33 are inside.
- **No factor was fitted to an exchanger price,** and the method was not changed after the first run. One slip of the script against its
  own method (the size of the baffles) was corrected later; it moved prices by at most 2.3 % and no verdict (Part 2).
- **High pressure is not solved.** Near 3,000 psig the real price is 1.6 to 5.6 times the built-up one. That gap stays open.

## Part 1: written before the first run

This part was committed before the new method was run on any price. Later changes are listed in Part 2 with both results.

### The target

The maintainer, 2026-12-24: "improve the built-up exchanger price", to ±60 %.

- A shown price of 100 means a real price from 40 to 160: calculated over real, less one, from −37.5 % to +150 %.
- **Pass: at least 8 of 10 real prices inside,** counted on the prices kept aside. The share within ±30 % and the median
  error (without its sign) are reported as well.
- No factor is fitted to make prices agree. A gap that remains is shown as a gap.

### What is already known, and what is kept aside

- **The 13 published US prices cannot be a blind test.** Their prices, and the errors of the old route on each, are printed in
  decision 2026-12-24-02 and were read before this method was written.
- **The 33 ordinary Ukrainian contract prices** have not been tried with a built-up route. While this was written, their sizes,
  materials and designs were read with the price fields removed. Known from decision 2026-12-24-03: the lowest, median and
  highest price of each kind, the prices of `ua24-hx-200` and `ua18-hx-96`, and one bid of the tender of `ua21-hx-22p5`.
- **Kept aside by a fixed rule, whole buyers only:** the three buyers of which a price was seen (33126849, 30019775, 03342250) are
  open. The other buyers are put in the order of the SHA-256 of their register code, and taken until half of the 33 prices
  are kept. This gives 17 prices of 8 buyers:
  `ua17-hx-53p9`, `ua18-hx-53p9`, `ua19-hx-53p9`, `ua21-hx-56p8`, `ua25-hx-125`, `ua21-hx-0p83`, `ua23-hx-37`, `ua24-hx-37`,
  `ua25-hx-37`, `ua26-hx-31`, `ua23-hx-53p9`, `ua25-hx-20p6b`, `ua25-hx-28p5b`, `ua22-hx-20p6`, `ua25-hx-140`,
  `ua21-hx-13p8`, `ua21-hx-76p8`.
- The other 16 are open: they show blunders while the script is written. The script refuses to use a price that is kept
  aside until its constant `FROZEN` is set, in a commit of its own.
- The two modules of 160 bar hold pipework and instruments. They are shown, not judged.

### The method

> price = material at the price a small shop pays + shop hours × what the trade earns per production hour

It is the way the trade's own accounts add up: value of shipments = cost of materials + value added. So wages, supervision,
engineering, sales, overhead and profit are all inside the second term, and none is added a second time.

1. **Weight.** The geometry of decision 2026-12-24-02 (walls, tube sheets, flanges, covers, channels, baffles). New: nozzles and
   supports 15 % on shell and channels, as for the vessels there; discs are cut from squares, so their plate is 4/π heavier.
2. **Material price.** Eurostat trade value per kg of the year, by kind: tubes, plate up to 10 mm, plate above 10 mm, flanges.
   Then the metal merchant's margin, US Census, wholesale of metals, 2022: 18.2 % of sales. Bolts: 2.1 % of all material (Census
   2022, materials of boiler and exchanger makers).
3. **Hours for the tubes.** From the exchanger maker Foster Wheeler (Lockheed for the US Department of Energy, 1978, Appendix H,
   labour and overhead at 15 $ per hour). Table H-17 for each joint, each drilled hole and each foot of weld. What is left of the
   total hours per tube (Tables H-3 and H-10, slope of labour against number of tubes) is cutting, insertion, handling and
   testing. Tube ends are rolled; near 3,000 psig they are also welded.
4. **Hours for the body.** From the real prices of ordinary US vessels: price less plate, against weight, divided by the US shop
   rate. Stainless bodies use the stainless vessels. This holds rolling, welding, nozzles, inspection, test and papers of a
   vessel. Walls above 25 mm get the seam hours of Table H-17 on top, in proportion to the square of the wall.
5. **Shop rate, US.** Census 2022, NAICS 332410: value added 3,179.3 M$ / 28.9 M production hours = 110.0 $ per hour, moved with the
   hourly earnings in fabricated metal products (BLS).
6. **Shop rate, Ukraine.** State Statistics Service, activity 25.3, each year: value added / hours of all employees. To make it the
   same quantity as the US one, two US shares are used: production workers among all employees, and bought services in value added.
   After 2024 it moves with the hourly wage in machine building.
7. **The hours are the same in both countries.** Only the shop rate, and the year of the material price, differ.

Assumed where the source prints nothing: US units as in 2026-12-24-02; Ukrainian water heaters and oil coolers have brass tubes of
16 x 1 mm, other units carbon steel tubes; 3 m long; steam-water heaters are complete units, "sections" have no channels and covers.

Compared but never used inside: Roma Tre's times (Caputo and others 2016), and the labour formulas of TRW for the US Department of
Energy (1978), fitted to one maker's estimates for shells of 18 ft and more.

## Part 2: the runs, in their order

1. **Open prices, first run of the script, nothing changed after it.** Ukraine, open: 15 of 16 inside, 10 of 16 within ±30 %, median
   error 21 %. US, ordinary (prices known before): 4 of 5 inside, median error 33 %. US, near 3,000 psig: 0 of 6, median error 64 %.
2. **The method was frozen as it was,** in the commit that sets `FROZEN`. No kept-aside price had been read by the script before.
3. **The prices kept aside, one run:** 14 of 17 inside, 7 within ±30 %, median error 37 %. **Passed.** The reports below (steps, sensitivity,
   direct route, modules) were added to the script later and changed no price.
4. **One correction after that, found when the worked example was redone by hand.** The script gave a baffle 94 % of the full circle; the
   method of decision 2026-12-24-02 (Caputo 2016, Eq. 25) gives 80 %. The formula of the method did not change. Both results:

| | As first run | Corrected |
|---|---|---|
| Ukraine, kept aside: inside; within ±30 %; median error | 14 of 17; 7; 36.8 % | 14 of 17; 7; 35.9 % |
| Ukraine, open | 15 of 16; 10; 20.7 % | 15 of 16; 11; 20.9 % |
| US, ordinary | 4 of 5; 2; 32.8 % | 4 of 5; 2; 33.9 % |
| US, near 3,000 psig | 0 of 6; 0; 64.5 % | 0 of 6; 0; 64.6 % |

No price went in or out. Everything else in this file uses the corrected script.

**How sure is a pass of 14 in 17?** Not very: a method that is right only 7 times in 10 would still get 14 or more in one try out of five.
Several prices are alike (three times the same oil cooler); counted once per buyer and size, all Ukrainian prices give 23 of 27.
The sources for hours and shop rate were searched and chosen while it was known that the old US prices were 38 to 93 % too low. So the US result shows
that the method can explain those prices; only the Ukrainian prices kept aside test it.

## Part 3: what was missing, part by part

Thousands of 2025 dollars. "Old" is the route of decision 2026-12-24-02; each column is what the new route adds.

| Exchanger | Old | Material | Drilling, joints | Tube handling, testing | Body work | Thick seams | New | Real | Error |
|---|---|---|---|---|---|---|---|---|---|
| Harris E-306, cooler, 302 m² | 74 | +17 | +25 | +56 | +67 | 0 | **239** | **119** | +100 % |
| Harris E-303, steam generator, 81 m² | 34 | +5 | +8 | +15 | +41 | 0 | **102** | **191** | −46 % |
| Wooley E-502, evaporator, 2,070 m² | 400 | +184 | +191 | +385 | +204 | 0 | **1,364** | **1,340** | +2 % |
| Wooley H-501, 3 shells assumed | 283 | +56 | +107 | +241 | −3 | 0 | **684** | **487** | +40 % |
| Wooley H-504, condenser, 82 m² | 36 | +3 | +7 | +14 | 0 | 0 | **60** | **91** | −34 % |
| Wooley H-505, condenser, 385 m² | 87 | +17 | +32 | +72 | −1 | 0 | **207** | **265** | −22 % |
| Wooley H-517, 2 shells assumed | 174 | +33 | +64 | +142 | −2 | 0 | **411** | **374** | +10 % |
| *Near 3,000 psig:* | | | | | | | | | |
| Harris B-E-303A, 139 m² | 136 | +36 | +23 | +26 | +119 | +5 | **346** | **1,836** | −81 % |
| Harris DL-E-304, 139 m² | 136 | +36 | +23 | +26 | +119 | +5 | **346** | **1,955** | −82 % |
| Harris DL-E-306, 395 m² | 268 | +97 | +73 | +73 | +151 | +9 | **671** | **2,550** | −74 % |
| Harris A-E-302A, 560 m² | 380 | +153 | +109 | +104 | +192 | +15 | **953** | **1,840** | −48 % |
| PNNL H-100, 134 m² | 132 | +34 | +22 | +25 | +117 | +5 | **335** | **754** | −56 % |
| PNNL H-101, 293 m² | 260 | +87 | +52 | +55 | +182 | +14 | **649** | **1,042** | −38 % |

- **Material** grew by the merchant's margin, the price of flanges, the waste of round parts, nozzles, and bolts.
- **Body work** changed only for stainless bodies: they are now set from stainless vessels, not carbon steel ones.
- E-306 comes out twice too high, E-303 at half. Both have the same source and material. Area and weight do not explain their real prices either.

| Asked for | Where it is now | Share of the built-up price (middle value: US ordinary; Ukraine) | Source |
|---|---|---|---|
| Tube material | weight × trade price × 1.22 | 18 %; 33 % | Eurostat; US Census |
| Body material, flanges, waste | the same; discs × 4/π | 7 %; 11 % | Eurostat; geometry |
| Bolts | 2.1 % of the material | 1 %; 1 % | US Census 2022, materials used |
| Drilling | 0.061 h for each hole through 4 in of steel | 6 %; 3 % | Foster Wheeler, Table H-17 |
| Tube joints | 0.081 h rolled, 0.151 h welded and expanded | 8 %; 5 % | Table H-17 |
| Tube cutting, insertion, handling, testing | 0.55 h per tube: 1.02 h in all, less joints and holes there | 28 %; 18 % | Tables H-3 and H-10 |
| Cutting, rolling, welding, nozzles, supports, inspection, water test, papers of the body | hours of an ordinary vessel of the same weight | 21 %; 22 % | the US vessel prices of step C1 |
| Seams above 25 mm, X-ray of them | 0.64 h per foot at 2 in, with inspection and rework | 0 (1.5 % near 3,000 psig) | Table H-17 |
| Overhead, engineering, sales, profit | inside the shop rate | – | US Census; State Statistics Service of Ukraine |
| Gaskets, pass partitions, packing | **not priced: no open number found** | – | – |

**What one shop hour pays for in the US accounts (2022, 110 $):** wages of the workers 28 %, pay of all other staff 19 %, benefits 13 %, bought services
16 %, depreciation 7 %, and about 17 % for everything else, profit included. Code stamp and engineering are not printed apart.

### How much each choice matters

Tried after the result, for information. The frozen method keeps its values.

| One change | US ordinary, inside | Ukraine, inside | Ukraine, median error |
|---|---|---|---|
| as frozen | 4 of 5 | 29 of 33 | 26 % |
| no merchant's margin | 4 of 5 | 29 of 33 | 23 % |
| Roma Tre's machine times for the tubes, no handling | **1 of 5** | 22 of 33 | 26 % |
| handling of the tubes halved | 3 of 5 | 28 of 33 | 24 % |
| body hours −30 %; +30 % | 3; 5 of 5 | 29; 29 of 33 | 25; 32 % |
| Ukrainian rate without the two US shares | 4 of 5 | 25 of 33 | 21 % |
| **US shop rate in Ukraine** | 4 of 5 | **4 of 33** | 414 % |
| tubes 2 m or 4 m long where not printed | 4 of 5 | 29 of 33 | 30; 24 % |

So the pass rests on two things: the hours per tube, and the country's shop rate. The rest moves the errors, not the answer.

## Part 4: does one method explain both countries?

**Yes, for ordinary exchangers.** The Ukrainian prices are about 0.26 of the US ones. In the built-up price most of the difference is the shop hour (6 to 25 $
against 123 $), and the rest is that they are other goods: brass or carbon steel tubes, simple bodies. Metal is priced the same in both.
Three cautions:

- The body hours come from US vessel prices; only the shop rate turns them into Ukrainian money.
- Ukraine's accounts count the hours of all staff. The share of production workers (66 %) and of bought services (16 %) is taken from the US.
- Complete Ukrainian units come out at −5 % in the middle (21 of 24 inside), **heater sections 44 % too high** (8 of 9 inside). Sections are made in
  series, which the hours do not know.

| Ukrainian price | Set | Real, $ of the day | Built up, $ | Error | Inside |
|---|---|---|---|---|---|
| `ua17-hx-53p9` | kept aside | 9,716 | 9,540 | −2 % | yes |
| `ua18-hx-53p9` | kept aside | 9,362 | 11,776 | +26 % | yes |
| `ua19-hx-53p9` | kept aside | 10,590 | 12,998 | +23 % | yes |
| `ua21-hx-0p83` | kept aside | 1,943 | 957 | −51 % | **no** |
| `ua21-hx-13p8` | kept aside | 2,676 | 4,266 | +59 % | yes |
| `ua21-hx-56p8` | kept aside | 10,060 | 14,482 | +44 % | yes |
| `ua21-hx-76p8` | kept aside | 12,157 | 16,526 | +36 % | yes |
| `ua22-hx-20p6` | kept aside | 12,767 | 5,754 | −55 % | **no** |
| `ua23-hx-37` | kept aside | 14,138 | 13,119 | −7 % | yes |
| `ua23-hx-53p9` | kept aside | 13,668 | 15,675 | +15 % | yes |
| `ua24-hx-37` | kept aside | 13,789 | 15,879 | +15 % | yes |
| `ua25-hx-125` | kept aside | 33,931 | 46,952 | +38 % | yes |
| `ua25-hx-140` | kept aside | 68,105 | 34,643 | −49 % | **no** |
| `ua25-hx-20p6b` | kept aside | 5,284 | 7,904 | +50 % | yes |
| `ua25-hx-28p5b` | kept aside | 6,709 | 10,020 | +49 % | yes |
| `ua25-hx-37` | kept aside | 13,997 | 18,555 | +33 % | yes |
| `ua26-hx-31` | kept aside | 18,379 | 14,991 | −18 % | yes |
| `ua18-hx-92` | open | 10,912 | 14,888 | +36 % | yes |
| `ua18-hx-96` | open | 7,984 | 11,226 | +41 % | yes |
| `ua20-hx-12` | open | 3,998 | 3,191 | −20 % | yes |
| `ua20-hx-125` | open | 26,117 | 28,721 | +10 % | yes |
| `ua20-hx-32` | open | 8,313 | 6,869 | −17 % | yes |
| `ua21-hx-22p5` | open | 4,819 | 4,988 | +3 % | yes |
| `ua21-hx-6` | open | 2,785 | 2,562 | −8 % | yes |
| `ua24-hx-200` | open | 89,395 | 52,533 | −41 % | **no** |
| `ua25-hx-20p6` | open | 7,429 | 7,926 | +7 % | yes |
| `ua25-hx-28p5` | open | 7,731 | 10,046 | +30 % | yes |
| `ua25-hx-41` | open | 23,436 | 16,112 | −31 % | yes |
| `ua25-hx-53p9` | open | 26,577 | 20,507 | −23 % | yes |
| `ua26-hx-20p6` | open | 4,549 | 8,307 | +83 % | yes |
| `ua26-hx-28p5` | open | 8,644 | 10,515 | +22 % | yes |
| `ua26-hx-49` | open | 22,291 | 19,215 | −14 % | yes |
| `ua26-hx-53p9` | open | 23,656 | 20,370 | −14 % | yes |

Calculated weights against the three printed ones: 1,581 kg (printed 1,519), 5,351 (4,550), 878 (1,077).

## Part 5: where it may be used

| Case | Evidence | Use |
|---|---|---|
| Up to 16 bar, carbon steel body, brass, carbon or stainless tubes, about 6 to 400 m² | 30 of 33 inside | **yes**, shown as "built up", range −60/+60 % |
| 21 to 25 bar, carbon steel | 1 of 1 (+41 %) | yes, marked "one price" |
| All stainless, ordinary pressure, 80 to 2,070 m² | 2 of 3 | provisional: three prices, all known before |
| 25 to 200 bar | no price of a bare exchanger. Two modules at 160 bar cost 134,000 and 157,000 $; the exchanger inside comes out at 13,000 $ | **no** |
| Near 3,000 psig | 0 of 6, always too low | **no.** At most as "at least this much" |
| Other alloys | none | no |
| Below about 1 m² | 0 of 1 | no |

**Why it fails at high pressure.** The built-up price gives 9 to 27 t of steel and the right thicker walls, but the real units cost 48 to 211 $ per kg. No open source was
found for heavy stainless forgings, special closures, small numbers of makers, or full testing at this pressure. No number was invented for them.

### Direct or built up?

The same Ukrainian prices, by the direct route (three like prices nearest in size, the whole buyer left out). One price cannot be predicted that way.

| | Direct | Built up |
|---|---|---|
| All 32: inside; within ±30 %; median error | 28 (88 %); 17; 28 % | 29 (91 %); 18; 24 % |
| The 16 of them kept aside | 14 (88 %); 11; **15 %** | 14 (88 %); 7; 34 % |

**Recommended:** the direct route where at least three like prices exist: same country, same kind, size within a factor of 2. Otherwise the built-up
price, inside the limits above. Where both exist show both; if they differ by more than a factor of 2.5, say so.

## Part 6: what it means for vessels and columns

Nothing was rebuilt here.

- **Vessels by weight:** their price per weight can be read as shop hours (carbon steel: 11.3 × kg^0.41; stainless: 21.5 × kg^0.47) and carried to another country with its
  shop rate. That worked for exchanger bodies. The scatter among the US vessel prices themselves stays.
- **Tray columns, 52 to 90 % too low:** the likely cause is the same: work inside the shell that weight does not show. Trays need hours per tray, from a tray
  maker's or fabricator's estimate, times the shop rate. Not proven here.
- **High pressure:** the same gap is to be expected for thick vessels.

## Part 7: worked example, 200 m², stainless tubes, carbon steel body, 10 bar, US, 2025

The same exchanger as example 3 of the method page, which gave 50,620 $. This part and the method in Part 1 are the new text for section 10
of `docs/COST_METHOD.md`, to be moved there when pull request 324 is on `main`.

1. **Tubes:** 547.8 of 19.05 mm and 6.1 m, 2,411 kg. Shell 0.616 m, tube sheets 26.2 mm, 16 baffles.
2. **Body, kg:** shell 646, channels 130, covers 177, flanges 162, tube sheets 180, baffles 301: **1,596 kg**.
3. **Prices per kg** = Eurostat × 1.129983 / (1 − 0.182): stainless tube 6.956 € = 9.609 $; steel plate to 10 mm 0.958 € = 1.323 $; thicker 0.943 € = 1.303 $; steel flanges 4.793 € =
   6.621 $; thick stainless plate 4.257 € = 5.881 $.
4. **Material:** tubes 2,411 × 9.609 = 23,171 $. Body: (646 + 130) × 1.323 + 162 × 6.621 + 1.273 × (177 × 1.303 + 180 × 5.881 + 301 × 1.323) = 4,250 $. Bolts 2.1/97.9 of both = 591 $.
5. **Hours for the tubes:** handling 547.8 × 0.5507 = 301.7; joints 2 × 547.8 × 0.0813 = 89.1; drilling: 547.8 × (2 × 0.02623 + 16 × 0.8045 × 0.010) m = 99.3 m, × 0.6004 h per m = 59.6.
6. **Hours for the body:** 11.30 × 1,596^0.4075 = 228.2.
7. **Shop rate:** 3,179.3 M$ / 28.9 M h × 27.28 / 24.32 = 123.40 $.
8. **Price** = 23,171 + 4,250 + 591 + 678.6 × 123.40 = **111,755 $**. Range −60/+60 %: a real price from about 45,000 to 179,000 $.

## Part 8: for the maintainer

1. **Accept the built-up price for ordinary exchangers,** inside the limits of Part 5? Recommended: yes, always shown with its name and −60/+60 %.
2. **High pressure:** refuse, or show the built-up price as "at least"? Recommended: refuse.
3. **Direct route first, built up second?** Recommended: yes, with the rule of Part 5.
4. **Shop rates by country:** CHEPTA needs one country per estimate. Recommended: start with the US rate, and let the user choose another or type their own.

### For a person to check against the source

| Value | Source, place |
|---|---|
| Value added 3,179,334 thousand $, production hours 28,900 thousand, shipments 7,103,848, materials 4,071,384 | [Census 2022](https://www2.census.gov/programs-surveys/economic-census/data/2022/sector31/EC2231BASIC.zip), line NAICS 332410, United States |
| Bolts 81,263 of 3,851,771 thousand $ | [Census 2022, materials](https://www2.census.gov/programs-surveys/economic-census/data/2022/sector31/EC2231MATFUEL.zip), codes 33272203 and 00772000 |
| Merchant's margin 18.2 % of sales, 2022 | [wholesale survey](https://www2.census.gov/programs-surveys/awts/tables/2022/2022_awts_purchmarg_nomsbo_table4.xlsx), NAICS 4235, sheet row 60 |
| "Labor and overhead were priced at $15 per hour" | [Lockheed 1978](https://www.osti.gov/servlets/purl/6944727), PDF page 102 |
| Tubes 91,000 / 40,444 / 22,750 / 14,560 / 10,110 | the same, PDF page 386, Table H-3 |
| Labour 1,579,245 / 800,505 / 530,055 / 410,895 / 350,730 $ | the same, PDF page 393, Table H-10, first block |
| Joint rolled 1.22 $, welded and expanded 2.26 $; drill and ream steel 1.22 $ at 20 $ per hour | the same, PDF pages 412 and 413, Table H-17 |
| Seam in 2 in steel, submerged arc, 9.57 $ per foot | the same, PDF page 411 |
| Ukraine 2021: value added 407,296 thousand UAH, 1,968,054 hours | [stat.gov.ua](https://stat.gov.ua/uk/datasets/pokaznyky-diyalnosti-pidpryyemstv), activity 25.3 |
| Brass tube 11.152, steel flanges 4.793, stainless flanges 14.466 € per kg, 2025 | Eurostat DS-045409, codes 741121, 730791, 730721 |

## Limits

- Foster Wheeler's hours are for aluminium units with 10,000 to 91,000 tubes, made in series in a full shop, in 1977. They are used here for 5 to 5,700 tubes. No open source with hours for a small,
  single unit was found.
- "One hole" in Table H-17 is read as one hole through the printed stack of four 1 in plates.
- The US prices are 1996 to 2018 lists, moved to 2025 with the exchanger index; the shop rate and the metal are of 2025.
- The tube price per kg is a trade average. Stainless tubes are taken as welded for ordinary service and seamless near 3,000 psig, as in the old route.
- All Ukrainian prices are public contracts, and many include delivery, which is not priced here.

## Not used, and why

- **github.com/fumisujama/Manufacturing-Cost-HEX:** this session had no access to that repository. Not read, nothing taken.
- **Camaraza-Medina and others 2021:** the journal's site shows a check for bots. Not bypassed, not read.
- **TRW for the US Department of Energy, 1978** ([OSTI 5599700](https://www.osti.gov/servlets/purl/5599700), PDF page 233): labour formulas by part, fitted to one maker's estimates for shells of 18 ft and more. Part 1
  announced a comparison; it was not made, because the scan is hard to read and our shells are 5 to 20 times smaller.
- **Textbook tables, price booklets, web shops:** not used.

## Checks

- `python validation/python/exchanger_built_up_check.py` recomputes three prices from the raw records with its own formulas (1e-9) and every count.
- `python validation/python/check_cost_records.py`; `test/exchanger-built-up.test.js`.
- Second reading (`second-reading.json`): the printed sums of Tables H-10 and H-17 and of the Census line agree. **No person has checked a value yet.**
- The scripts need `price_test.py` (pull request 324) and `tender-prices.json` (pull request 325).
- No error was found in the results of 324 or 325.
