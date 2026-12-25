# 2026-12-25-01: price formulas printed in free papers

Branch `claude/cost-open-formulas-c2e`. Records, scripts and documents only, nothing in `src/` except licence lines.

## Part 1: written before the test

Committed before any price was compared with a formula by this worker. Later changes are listed in Part 2.

### The target and the pass rule

- A shown price of 100 means a real price from 40 to 160: calculated over real, less one, from −37.5 % to +150 %.
- **A kind passes when at least 8 of 10 real prices are inside,** with at least five prices from two sources. Five or more from one
  source: "passes, one source". Fewer than five: "too few to judge", with the numbers shown.
- Also reported: the share within ±30 % and the median error without its sign.
- Nothing is fitted. A formula is not changed, exchanged or corrected after its result is seen.

### Which formula, chosen without looking at an error

A formula can be used when all of this is true:

1. Every constant it needs for the material in question is printed in an open paper that a person can open, with a licence that allows
   reuse (CC BY). A document without a licence, or with NC or ND, can only confirm a value.
2. A second open document prints the same constants. If they contradict each other and it cannot be settled, the formula is not used.
   Material factors are read off a chart by each author: differences up to 10 % are accepted, and the value that most papers print is taken.
3. Its year is printed, as a year or as an index value tied to a year.

Among the usable ones, the most complete is chosen: the one that prints more of size limits, year, purchased basis, material factor and pressure
factor. All others that were found are shown beside it.

| Kind | Chosen | Why | Shown beside it |
|---|---|---|---|
| Pressure vessels, column shells without trays | `vessel` | the only one found | – |
| Exchangers | `exchanger-fixed`; `exchanger-floating` for a floating head | prints limits, year, basis, material and pressure | `exchanger-guthrie` |
| Compressors | `compressor` | prints limits and basis | `compressor-guthrie` |
| Pumps | `pump` | the only one found | – |
| Tanks, carbon steel | `tank` | the only one found | – |
| Tray columns, stainless | `column-shell-guthrie` + `trays-guthrie` | the only one with a stainless tray factor in a licensed paper | `vessel` + `trays-module`, with a tray factor from a report without a licence |
| Air coolers | none; `air-cooler` is shown only | the papers do not say which area they mean, and contradict each other on pressure | – |
| Plate exchangers | none | the material factor is printed as 1, 2.45 and 2.5 without naming the material | – |
| Agitated vessels, evaporators, fired heaters | none | no formula in a licensed paper that a second one confirms | – |

The formulas, with every constant, limit, source, page and second reading: `validation/data/cost/published-formulas.json`.

### Settings

- **Money.** The first formula family is in dollars of 2001. The second is in Marshall and Swift units: the paper prints 1638.2 for 2018, so it
  gives dollars of 2018. From there to 2025 with the BLS series in `indexes.json`, as for the real prices.
- **Purchased and installed.** The real prices are purchased (EPA's are divided by 1.36, as in the accepted test). For the first family, purchased =
  base × material factor × pressure factor. For the second, purchased = base × Fc, which is an assumption.
- **Material:** as the record prints it. Not printed: carbon steel. Ukrainian exchangers with brass tubes, or tubes not printed in a water or oil
  heater: carbon steel shell with copper alloy tubes.
- **Pressure:** the design pressure where printed; for Ukrainian records else the working pressure. Exchangers without one: factor 1. Vessels without one: 10 bar, as in the accepted test, with 1 bar beside it. Column shells of water strippers: no pressure.
- **Vessel diameter:** length 3 diameters, as in the accepted test, unless the size is printed.
- **Column heights:** as in `tray_columns()` of `price_test.py`. Trays: 24 in spacing, sieve; what valve trays and 18 in would add is shown.
- **Fluid power** of a compressor = shaft power × 0.75; **shaft power** of a pump = printed motor power, or hydraulic power / 0.75 (both
  efficiencies as assumed in Borisut 2019, PDF page 4).
- **Limits.** A real price outside the printed size or pressure limits is not counted. It is listed apart. No extension by a factor of 2.
- **What is sorted together:** the families of `price_test.py`; like goods apart as in Part 1b of decision 2026-12-24-02 (air receivers, packages). Exchangers near 3,000 psig are a kind of their own, outside the formula's 140 bar: shown, not judged.

### What was known before

- **Known results, so no test:** the coordinator had tried the second family on `wooley99-d-501` (+11 %), `wooley99-d-502` (+6 %),
  `wooley99-e-502` (+80 %), `harris13-a-e-303` (+54 %) and `harris13-b-e-306` (+480 %). For the tray columns this is the chosen formula, so **the tray column result is not blind**.
- The US prices themselves are printed in earlier decisions and were read. No error of the first family on any of them was known.
- **Kept aside:** everything except those five. The script reads the other prices only when its constant `FROZEN` is set, in a commit of its own.
- The Ukrainian prices are reported apart: the formulas are for the US level. The question there is whether formula over real is stable.

## Part 2: the runs, in their order

1. **The five known prices** (commit `aa523e05`). Exchangers by the second family: +480, +54 and +80 %, as the coordinator had found. **The tray columns
   came out at +44 and +58 %, not +11 and +6 %.** **The coordinator's first look was wrong,** found when it was redone:
   it moved the formula from 2018 with the exchanger index (1.62) and the real price with the vessel index (2.03 from 2018), counted trays only
   over the tray stack, and left out the narrow upper section of D-502. So +44 and +58 % hold.
2. **The method was frozen as it was** (commit `9f216bc1`), then run once on all prices. No formula, setting or limit was changed after that.
3. **Added later,** in no verdict: the plants, the three routes for exchangers, the stainless tanks by source, the comparison of indexes, and the five US federal
   contracts of `tender-prices.json`, which the first run had overlooked (same settings).

## Part 3: the result

### Summary

**Free papers do print usable formulas, and pumps pass.** Stainless storage tanks and ordinary exchangers look good but are not proven. Vessels, column shells
and carbon steel tanks do not pass. **High pressure is no better.**

US prices, inside the printed limits of each formula. Ratio = formula over real, geometric mean.

| Kind | Inside ±60 % | Within ±30 % | Median error | Ratio | Prices, sources | Known before | Verdict |
|---|---|---|---|---|---|---|---|
| Pumps, carbon steel or water | **26 of 26** | 20 | 10 % | 1.09 | 26, 2 | 0 | **passes** |
| Pumps, stainless | **9 of 9** | 2 | 39 % | 1.38 | 9, 1 | 0 | **passes, one source** |
| Feed pumps, 7 to 34 bar | **34 of 35** | 23 | 23 % | 1.05 | 35, 1 | 0 | **passes, one source** |
| Exchangers, ordinary | 4 of 4 | 2 | 25 % | 1.26 | 4, 2 | 2, by the other family | too few to judge |
| Tray columns, stainless | 2 of 2 | 0 | 51 % | 1.50 | 2, 1 | 2 | too few to judge |
| Compressors | 1 of 2 | 1 | 50 % | 0.40 | 2, 2 | 0 | too few to judge |
| Pressure vessels, carbon steel | 3 of 6 | 2 | 90 % | 1.77 | 6, 2 | 0 | does not pass |
| Pressure vessels, stainless | 3 of 5 | 1 | 120 % | 2.32 | 5, 1 | 0 | does not pass |
| Column shells for packing, stainless | 3 of 12 | 1 | 209 % | 2.72 | 12, 1 | 0 | does not pass |
| Tanks, carbon steel, fixed roof | 5 of 10 | 0 | 99 % | 1.94 | 10, 3 | 0 | does not pass |
| Air receivers | 0 of 3 | 0 | 313 % | 5.71 | 3, 1 | 0 | too few to judge |
| Vessels above 200 bar | 0 of 3 | 0 | 386 % | 4.00 | 3, 2 | 0 | too few to judge |
| *Shown, not judged:* tanks, stainless | 16 of 20 | 9 | 38 % | 1.44 | 20, 3 | 0 | – |
| *Shown:* exchangers, number of shells unclear | 2 of 2 | 1 | 33 % | 1.32 | 2, 1 | 0 | – |
| *Outside the 140 bar limit:* exchangers near 3,000 psig | 0 of 6 | 0 | 69 % | 0.29 | 6, 2 | 0 | – |

- **The pump result adds little for carbon steel:** real prices already passed there. For stainless pumps it is new: the direct route had 8 of 13. It always reads
  high (1.38). Outside the limits (below 1 kW) it is up to 2.7 times too high.
  Two things blur it: the formula leaves the motor out and the price lists mostly do not say, and EPA prints no material (1.5 for carbon steel is used; with 1 the formula would be a third lower).
- **Stainless tanks** are not judged because the stainless factor for a tank, 3.1, is confirmed only by a report without a licence (the same 3.1 is
  printed for vessels in a CC BY paper). By source, looked at after the run: **contractors 16 of 17 inside, median 27 %, 48 to 4,540 m³**; EPA 0 of 3,
  formula 3 to 8 times higher. EPA's water-works tanks are another class of goods, as the price test had already found.
- **Vessels hang on the pressure assumed.** The rule takes 10 bar where nothing is printed. With 1 bar, 9 of 11 are inside and the median error is 34 %. That
  was seen after the run and is not a pass.
- **Column shells and EPA:** always too high, up to 3.7 times. EPA's shells are light, for water at no pressure.

**Five US federal contracts,** never compared before, run after the others:

| Contract | Real, 2025 $ | Formula | Error |
|---|---|---|---|
| Vessel, stainless, 0.98 m³, **1,500 psi (103 bar)** design, 2011 | 121,000 | 193,000 | +60 % |
| Vessel, stainless, 0.5 m³, pressure not printed, 2014 | 22,800 | 24,100 | +6 % |
| Tank, stainless, 38 m³, 2016 | 366,000 | 358,000 | −2 % |
| Fuel tank, 189 m³, material not printed, 2010 (perhaps one purchase, placed twice) | 617,000; 627,000 | 149,000 | −76 % |

The three stainless ones are inside, the fuel tanks are not.

### Tray columns, and how sure it is

| Column | Real, 2025 $ | Shell | Trays | Formula | Error | With valve trays and 18 in spacing | The other formula |
|---|---|---|---|---|---|---|---|
| Wooley D-501, 4.1 m, 32 trays | 2,049,000 | 2,295,000 | 647,000 | 2,941,000 | +44 % | +48 % | +70 % |
| Wooley D-502, 3.5 and 1.2 m, 60 trays | 1,691,000 | 2,150,000 | 517,000 | 2,666,000 | +58 % | +67 % | +78 % |
| Ukraine, 1.0 m, 35 trays, 25 bar, carbon steel shell | 98,000 | | | 195,000 | +98 % | | +218 % |

**Not sure.** Both US prices are inside ±60 %, but they are two prices of one contractor, known before, and the formula reads high each time. The heights are
assumed, since the source prints none. "Purchased = base × Fc" is an assumption: no open print of it could be opened. It is supported only by the first family,
where two reports work out purchased = base × material × pressure in numbers. The package of Humbird 2011 (two columns and more) comes out at −56 %, as it must be low.

### High pressure

| Item | Formula | Verdict |
|---|---|---|
| Six exchangers near 3,000 psig | 0.2 to 0.5 of the real price, 0 of 6 inside; the printed limit is 140 bar | **no better** than the built-up price (0 of 6) |
| Small stainless vessel, 103 bar (US contract) | +60 %, inside | one price, the only US one between 21 and 240 bar |
| Welded clad drum, 241 bar | +158 % as solid stainless, −17 % as carbon steel; clad lies between, its factor is in no licensed paper | one price: a hint, not a proof |
| Two seamless vessels, 379 and 536 bar | about 5 times too high | another kind of goods |
| Pumps above 200 bar (two) | 2.7 and 5 times too high; the printed limit is 100 bar | no |
| Two Ukrainian exchanger modules, 160 bar | −14 and −27 % | chance: a US-level formula for a bare exchanger against a module with pipework |

**In short:** for exchangers nothing changed. For vessels two single prices (103 and 241 bar) suggest that the formula's wall thickness term may work for real process vessels. Two prices prove nothing,
but this is the place to look for more. Feed pumps to 34 bar pass.

### Ukrainian prices

The formulas are for the US level, so they read far too high. The question is whether they do so evenly.

| Kind | Formula over real | Scatter (ln) | Inside ±60 % after dividing by the middle ratio of the other buyers |
|---|---|---|---|
| Exchangers, complete units | 4.0 | 0.50 | 18 of 22 |
| Exchanger, heater sections | 8.9 | 0.44 | 7 of 9 |
| Pressure vessels | 6.3 | 0.79 | 7 of 9 |
| Air receivers | 4.9 | 0.24 | 5 of 5 |
| Tanks, horizontal | 8.3 | 0.50 | 13 of 14 |
| Air coolers (area meant by the formula unclear) | 3.8 | 0.47 | 9 of 12 |

**Within a kind the ratio is fairly stable; between kinds it runs from 4 to 9.** So there is no single "Ukraine factor". A formula can carry the size there, but the
level must come from Ukrainian prices, and then the direct or built-up route is simpler.

### Exchangers by three routes, the same US prices

| | Published formula | Built up (decision 2026-12-24-04) | From real prices (whole source out) |
|---|---|---|---|
| Ordinary, with the two of unclear shells and one outside the formula's size | **7 of 7**, median 24 % | 6 of 7, 34 % | 3 of 4, 32 % |
| Near 3,000 psig | 0 of 6 | 0 of 6 | 2 of 6 |

The formula is the closest at the US level. The built-up price is the only one tested blind on a fair number of prices (14 of 17), and it works in two countries.
The other exchanger formula (Guthrie) has 3 of 4 inside the limits and reads 2.7 times too high.

### Whole plants

| Plant | Lines with a formula | Their share of the equipment cost | These lines | Plant total by type, before → after |
|---|---|---|---|---|
| Davis 2013 | 14 of 119; 23 with stainless tanks | 0.7 %; 7 % | −22 %; −8 % | +19 % → +19 % |
| Wooley 1999 | 8 of 181; 11 with stainless tanks | 4 %; 14 % | +4 %; +12 % | +39 % → +40 %; +42 % |

**The totals barely move, and this proves little:** most of the money in both plants is in reactors, boilers, filters and packages for which no formula was found.

### What a move over decades adds

| From 2001 to | Tanks (BLS) | Exchangers (BLS) | Machinery (BLS) | Paid index, single values printed in free papers |
|---|---|---|---|---|
| 2018 | 1.48 | 1.77 | 1.57 | 1.48 (Marshall and Swift, 1110 and 1638.2) |
| 2024 | 2.81 | 2.63 | 2.23 | 2.01 (CEPCI, 397 and 796) |

The choice of index alone moves a formula price of 2001 by 11 to 40 % by 2024. With the general index, vessels and tanks would read 29 % lower. BLS is kept: it is free and the
real prices move with it too. The second family is older still: it goes from Guthrie's base to 2018 by a factor of 5.85 that cannot be checked.

### Could a price and a formula share their origin?

- First family: a survey of manufacturers in 2001. The contractors' prices for pumps, exchangers and columns come from databases whose origin is not told, so
  a shared origin cannot be excluded there. EPA's pump averages are from vendors and independent.
- For one cooler Wooley 1999 says that the program ICARUS "was exactly the same" as the contractor's number. Its columns and exchangers may be formula prices themselves.
- Second family: the papers do not tell where Guthrie's numbers come from.

## Part 4: the best route for each kind today

| Equipment | Best route now | Error of that route | Up to which size, pressure, material | Still missing |
|---|---|---|---|---|
| Pumps, carbon steel or water | **real prices** (39 of 46); formula as a check | 23 %; formula 10 % | formula 1 to 300 kW; about 10 bar | – |
| Pumps, stainless | **published formula** | 39 %, reads high | 1 to 300 kW, ordinary pressure | a second source |
| Feed pumps | **real prices** (38 of 42); formula as a check | 16 %; formula 23 % | 7 to 34 bar | a second source; above 34 bar |
| Exchangers, ordinary | **built up**; published formula beside it | 26 % in Ukraine, 34 % US; formula 24 % | 10 to 1,000 m² per shell, 16 bar; carbon steel, brass, stainless | more US prices |
| Exchangers, high pressure | **none** | 0 of 6 by either | – | everything from 25 bar up |
| Storage tanks, stainless | **published formula, provisional** (decision 2 below) | 27 % against contractors, −2 % on a US contract | 48 to 4,540 m³, no pressure | a licensed paper for the factor 3.1 |
| Storage tanks, carbon steel | **none** | formula 99 %; real prices 96 % | – | contractors' prices |
| Pressure vessels, low pressure | real prices, like with like, provisional | 25 %, two prices only; formula 90 to 120 % | to 106 m³, pressure not printed | prices with a printed pressure |
| Pressure vessels, above 21 bar | **none**; the formula is the only candidate | +60 % at 103 bar; about −17 to +158 % at 241 bar; one price each | – | more US prices from 21 to 240 bar |
| Tray columns, stainless | **published formula, first guess only** | +44 and +58 % | 3.5 and 4.1 m wide, ordinary pressure | at least three more prices |
| Column shells for packing, supports, distributors | real prices, one source (EPA) | 3 to 26 % inside that source | 2 to 102 m³, no pressure, stainless | a process plant's price |
| Compressors | **none** in general; quote formula for CO₂ to 245-345 bar | 1 of 2 | formula 450 to 3,000 kW | prices |
| Blowers | real prices, mostly one source | 6 to 24 % inside it | to 12,600 m³/h | a second source |
| Agitated vessels | real prices, one source | 9 % inside it | 0.08 to 30 m³, jacketed, stainless | a licensed formula; larger vessels |
| Fired heaters | quote formula (kind B) | −25/+33 % as printed, not tested | 10 to 50 MW | prices |
| Air coolers | none at the US level; Ukrainian prices for Ukraine | 43 to 68 % | to 11,400 m² outside | which area the formula means |
| Evaporators, plate exchangers | none; single prices | – | – | a formula whose constants agree |

## Part 5: rights (not legal advice)

**What is used:** twelve single formulas, each from a paper under CC BY that is cited, each with its licence recorded.

- **Formulas are not protected by copyright in the US.** [17 USC 102(b)](https://www.copyright.gov/title17/92chap1.html): protection does not extend to "any idea, procedure, process, system, method of
  operation, concept, principle, or discovery". The Copyright Office's [Compendium, 313.3(A)](https://www.copyright.gov/comp3/chap300/ch300-copyrightable-authorship.pdf), PDF
  chapter page 22 and 23, lists "mathematical principles, formulas, algorithms, or equations" among what cannot be registered.
- **A table can be protected in the EU as a database.** [Directive 96/9/EC](http://publications.europa.eu/resource/celex/31996L0009), article 7: the maker who made a substantial investment can forbid taking the whole or a
  substantial part, and 7(5) also "repeated and systematic extraction" of small parts under certain conditions. Hence the rule: only formulas a kind of equipment needs, never a table row by row.
- **CC BY** ([legal code](https://creativecommons.org/licenses/by/4.0/legalcode.en), section 3) asks to name the authors, link the source and the licence, and say what was changed. The records do.
- **Its limit:** authors can license only what is theirs. The licence text itself says that others may hold rights in the material. A table reprinted from a book is not
  freed by the paper's licence; what carries us is that a single formula is not protected.
- **Not used:** the lists on GitHub, any copy of a book, any NC or ND paper as the source of a value, the DACE booklet.

**Where I am unsure:** eight of the twelve formulas go back to one book (Turton), through six papers. I think eight single rows used for calculation are not a substantial part, but nobody has ruled on it,
and the number of rows of the book was not counted, since the book was not opened. If the number is to grow, or the formulas are to ship in the npm package, ask a lawyer. Rules outside the US and the EU were not read.

## Part 6: for the maintainer to decide

**All six accepted by the maintainer, 2026-12-25** ("ok with all recommendations"), as recommended below.

1. **Accept "published formula" as a kind of its own (G),** after A and B and before C and D, only for a kind that passed its test? Recommended: yes. Today that means pumps: stainless as the
   price, carbon steel and feed pumps as a check beside the real prices.
2. **Stainless tanks from 48 to 4,540 m³ by the formula,** marked provisional? Recommended: yes, with 3.1 as printed for vessels.
3. **Exchangers:** keep the built-up price first and show the formula beside it at the US level? Recommended: yes. They check each other, and only the built-up price was tested blind.
4. **Tray columns:** show the formula as "first guess, probably high", never inside a total? Recommended: yes, until three more prices are found.
5. **Refuse** the formulas for vessels, carbon steel tanks, compressors and everything above the printed pressure limits? Recommended: yes.
6. **The eight rows of one book:** stay at these, no more without asking? Recommended: yes. **Changed by the maintainer, 2026-12-25:** further formulas that go back to Turton's or Perry's book may be used when they are
   printed in open papers ([decision 2026-12-25-07](2026-12-25-07-textbook-formulas.md)). The source rule stays: open sources only, single formulas, never a table.

## For a person to check against the source

| # | Value | Where |
|---|---|---|
| 1 | Vessel 3.4974, 0.4485, 0.1074; exchanger 4.3247, −0.3030, 0.1634; stainless 3.1 and 2.7; index 397 | [Cloete 2020](https://re.public.polimi.it/bitstream/11311/1152172/2/11311-1152172%20Giuffrida.pdf), PDF page 15, Table 5 |
| 2 | The minus sign of −0.3030; trays 2.9949, 0.4465, 0.3961; pressure 0.03881, −0.11272, 0.08183; Marshall and Swift 1638.2 for 2018 | [Di Pretoro 2022](https://hal.science/hal-03997256v1/file/DiPretoro2022.pdf), PDF page 18 |
| 3 | Floating head 4.8306, −0.8509, 0.3187; compressor 2.2897, 1.3604, −0.1027 | [Borisut 2019](https://www.frontiersin.org/articles/10.3389/fenrg.2019.00081/pdf), PDF page 4, Table 1 |
| 4 | Pump 3.3892, 0.0536, 0.1538, 1 to 300 kW; −0.3935, 0.3957, −0.00226 for 10 to 100 bar; survey of May to September 2001 | [Lecompte 2015](https://repository.uantwerpen.be/docman/irua/2b6609/98c00664.pdf), PDF pages 9 and 10 |
| 5 | Tank 4.8509, −0.3973, 0.1445 | [Zendel 2026](https://publikationen.bibliothek.kit.edu/1000195571/185785663), PDF page 7, Eq. 20 |
| 6 | Carbon steel shell with stainless tubes 1.81; stainless pump 2.3 | [Schlagermann 2023](https://www.researchsquare.com/article/rs-3065893/latest.pdf), PDF pages 11 and 10 |
| 7 | Column shell 101.9, 1.066, 0.802, 2.18 + 3.67; trays 4.7, 1.55, 1 + 1.8 + 1.7 | [Molecules 2022](https://doi.org/10.3390/molecules27123802), Eqs. 7 and 9 |
| 8 | Sizes: vessel 0.3 to 520 m³, exchanger 10 to 1,000 m², compressor 450 to 3,000 kW; pressure 5 to 140 bar | [Padova thesis 2023](https://thesis.unipd.it/bitstream/20.500.12608/62299/1/Salgari_Fabio.pdf), PDF pages 110 and 111 |
| 9 | 1.8 is for bubble-cap trays, 0.4 valve, 0 sieve; 1.0 and 1.4 for 24 and 18 in | [Polimi lab sheet](https://pselab.chem.polimi.it/wp-content/uploads/2023/04/E6-Computation-of-the-EP4.pdf), PDF page 1 |

No person has checked a value yet.

## Mistakes found in the papers

Seven papers miscopy something: an exchanger constant 50 times too high (Molecules 2022, Eq. 10), the year of the constants (four papers: 1996, 2009, 2017, and an index of 297 for 397), a lost minus
sign or digit, a plate exchanger called an evaporator. The list is in `published-formulas.json`, `copying_errors_found`. A single paper is therefore never enough.

## Not done

- **MDPI refuses scripts, and that was not worked around.** Not read: Modelling 2025, 6, 34; Processes 2026, 14, 1493; Energies 2021, 14, 2665 (the list of about 25 exchanger formulas); Sustainability 2021, 13, 11133. For these, papers with
  the same formulas were found in repositories. From the coordinator's first look, 937.6, 97.2 and 474.67 are confirmed: they are 101.9, 4.7 and 101.3 in metric units.
- Energies 2020, 13, 6315 was read: its prices come from Aspen, so they stay kind E.
- No licensed formula was found for agitated vessels, evaporators and fired heaters. A stainless factor for a jacketed vessel stands only in a report without a licence.
- No error was found in the results of pull requests 324, 325 and 326.
- No jacketed or agitated vessel, blower, plate exchanger or evaporator price was tested: no usable formula.

## Checks

- `python validation/python/published_formulas.py --rows` shows every price; `--write` stores `validation/data/cost/published-formula-test.json`.
- `python validation/python/published_formulas_check.py`: seven worked numbers of two reports reproduced, twelve prices recomputed from the raw records by other formulas, every count again.
- `python validation/python/check_cost_records.py`; `test/published-formulas.test.js`.
- The search: `validation/data/searches/2026-12-25-published-formulas.json`.
