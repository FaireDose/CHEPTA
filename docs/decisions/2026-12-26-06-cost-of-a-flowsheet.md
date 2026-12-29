# 2026-12-26-06: the cost of a flowsheet, from the drawing to the total

Branch `claude/cost-connect-c4c`. Joins the list of machines ([2026-12-26-05](2026-12-26-05-machine-list.md)) with the prices ([2026-12-26-04](2026-12-26-04-price-functions.md)). No new price search and no new formula. No view on the screen yet.

## In short

- **One request now gives the cost of a flowsheet:** every machine with size, price, range and label, the total, the installed plant, and what is missing. In the library, on the command line (`chepta cost`) and for assistants (`cost_flowsheet`).
- **All eight example projects run through.** 18 of 24 machines have a price; the other six say what to give.
- **The design pressure rule moves the five plants by 0 to 0.9 %,** methanol with the drawn reactors by 3.2 %. Two pumps pass a limit; one of them gets cheaper, which is wrong (point 1 below).
- **Do not trust an exchanger with hydrogen-rich gas yet.** In the simulated methanol plant two of them come out about five times too large and make up 104 of 220 million $. CHEPTA now warns by name (point 7).
- **Four gaps are closed with rough estimates.** Their ranges are as wide as our own tests need: up to 4.5 times the price.
- **Your changes are saved in the project** (format 15). The content of your price file is not.

## What a user sees

`chepta cost examples/evaporator-citric-acid.chepta.json`, unchanged:

```text
Machine           What            Size     Material                         Units      Price  Range                Label
----------------  --------------  -------  -------------------------------  -----  ---------  -------------------  -----
EV1-effect1       heat exchanger  79.8 m²  carbon steel, stainless tubes *  1       57,000 $  23,000 to 260,000 $  rough
EV1-effect1-drum  drum            2.9 m³   stainless *                      1       56,000 $  22,000 to 90,000 $   rough
EV1-effect2       heat exchanger  144 m²   carbon steel, stainless tubes *  1       86,000 $  35,000 to 390,000 $  rough
EV1-effect2-drum  drum            5.65 m³  stainless *                      1       76,000 $  31,000 to 120,000 $  rough
EV1-effect3       heat exchanger  210 m²   carbon steel, stainless tubes *  1      120,000 $  47,000 to 530,000 $  rough
EV1-effect3-drum  drum            24.4 m³  stainless *                      1      160,000 $  65,000 to 260,000 $  rough

* a proposal, not your choice: please confirm it. Units: working + standing by; the price is for all of them.

Equipment: 560,000 $, range 320,000 $ to 1.5 million $ (US dollars of 2025, US price level, machines at the factory gate, not installed).
Installed plant: 2.2 million $ by a factor for each type of machine (range 790,000 $ to 6.0 million $); 2.4 million $ by one factor for the plant. fluids, existing site, without working capital.
What it rests on: rough 100 % of the money (6).
Largest: EV1-effect3-drum 160,000 $ (drum, 24.4 m³, rough); EV1-effect3 120,000 $ (heat exchanger, 210 m², rough); EV1-effect2 86,000 $ (heat exchanger, 144 m², rough); EV1-effect2-drum 76,000 $ (drum, 5.65 m³, rough); EV1-effect1 57,000 $ (heat exchanger, 79.8 m², rough).
Every machine has a price.

Please note:
- EV1: the condenser of the last effect's vapour and the pumps between the effects are not in the simulation, so not in the list. Add them as cost items.
- EV1-effect1, EV1-effect1-drum, EV1-effect2, EV1-effect2-drum, EV1-effect3, EV1-effect3-drum run under vacuum. The ejectors or vacuum pumps are not in the simulation: add them as cost items.
- An exchanger's area from a typical U can be wrong by a factor of 2, which changes its price by 0.57 to 2 times (decision 2026-12-25-11). Give your own U or area where you have one.
- The material of 6 machines is a proposal, not your choice: EV1-effect1, EV1-effect1-drum, EV1-effect2, EV1-effect2-drum, EV1-effect3, EV1-effect3-drum. Please confirm or change it.

tested: the rule passed on real prices. provisional: it passed on few. rough: no test, only how large the item is. An estimate, not an offer.
```

How to ask, with an assistant or the command line: [docs/COST_USE.md](../COST_USE.md).

## The eight examples

Dollars of 2025, purchased equipment, with CHEPTA's own proposals for the material.

| Example | Machines with a price | Total | Range | Plausible? What is missing? |
|---|---|---|---|---|
| Heater and flash | 2 of 2 | 32,000 | 17,000 to 46,000 | Yes for a heater of 18 m² and a drum of 0.26 m³. Pumps are not drawn |
| Flash with recycle | 2 of 2 | 30,000 | 17,000 to 44,000 | Yes, the same size. The recycle has no pump in the drawing |
| Ethyl acetate, design specification | 2 of 2 | 38,000 | 20,000 to 55,000 | Yes. One heater of 25 m² is 71 % of it |
| Extraction of acetic acid | 2 of 2 | 240,000 | 100,000 to 390,000 | High: five stainless settlers. One extraction column would do the same. The mixers are missing |
| Citric acid evaporator | 6 of 6 | 560,000 | 320,000 to 1.5 million | Low: the last condenser, the pumps and the vacuum are not in it. The areas rest on the U written in the example, 3,000 W/(m² K) in the first effect: check it |
| Succinic acid crystallizer | 1 of 2 | at least 13,000 | 5,300 to 33,000 | Says nothing yet: the crystallizer itself needs a residence time. The filter is missing too |
| CO₂ membrane | 0 of 1 | no price | – | Right: there is no rule for membranes. The area, 0.07 m², is a laboratory module |
| Terephthalic acid | 3 of 7 | at least 87,000 | 45,000 to 190,000 | Says little: two small pumps for 79 bar are 78 %. Three drums with slurry and the crystallizer are missing, and they are the plant |

**Three larger flowsheets of the repository** were tried too:

| Flowsheet | Total, M$ | Range, M$ | Remark |
|---|---|---|---|
| Glycol column under vacuum, 5.3 m | 3.4 | 2.0 to 5.6 | every machine has a price |
| Cavett gas plant | at least 4.6 | 2.3 to 6.8 | two drums lack a liquid density, one is above 520 m³ |
| **Methanol plant, closed recycles, 30 machines** | **at least 220** | 140 to 301 | with the drawn reactors at least 512. The machine list made from the paper gives 156 |

**Why 220 and not 156 for methanol,** the same process:

| Part | From the paper's list, M$ | From the simulated flowsheet, M$ | Reason |
|---|---|---|---|
| Exchangers HE4 and HE5 | 19 | 104 | our areas are 148,500 and 41,300 m², the printed ones 27,270 and 8,520. The coefficient is made for heavier gas (known since 2026-12-25-11) |
| CO₂ compressor, three casings | 44 | 50 | the paper's list prices them as one train; a flowsheet has three blocks. Give `train_kW` if they share one motor |
| Column, one drum, a separator | in it | no price | the column is 8.5 m wide, tray columns end at 5 m |
| Fired heater, steam turbine | in it | not in this flowsheet | – |

**Judgement of the assistant, to be checked:** without HE4 and HE5 the two agree roughly. With them the total is too high, and its range does not say so.

## The design pressure, before and after

Operating pressure + 10 %, at least + 1.7 bar (25 psi); the user can change it.

| Plant, M$ | Before | After | Change |
|---|---|---|---|
| Methanol, usual reactors (main number) | 155 | 156 | +0.6 % |
| Methanol, reactors as drawn | 441 | 455 | +3.2 % |
| Ethyl acetate | 9.4 | 9.4 | 0.0 % |
| Butyl acetate | 15.7 | 15.7 | +0.4 % |
| Ethylene glycol | 11.1 | 11.2 | +0.9 % |
| Benzene (HDA) | 7.7 | 7.8 | +0.5 % |

- **No total moves by more than 5 %.** The usual reactors do not change, because they carry their own printed pressures.
- **Single machines move more:** thin drums become 5 to 27 % dearer, the drawn methanol reactors 4.3 %, exchangers at 70 bar 1.4 to 1.7 %.
- **"Before" is the machine list exactly as it went in on 2026-12-26-04;** the test still checks those totals. For "after", exchangers start from the pressure above atmosphere; the list has them absolute.

**Which rules were tested on which pressure, and does the margin push a machine over a limit?**

| Group | Pressure behind the prices | Limits, bar | In the five plants |
|---|---|---|---|
| Pumps | the pressure at the outlet, as printed | 7, 34, 100 | **two cross:** benzene reflux pump 5.8 → 7.5, 19,400 → 13,700 $, tested → provisional; glycol pump P-100 34 → 37.4, 199,000 → 286,000 $, provisional → rough |
| Exchangers | mostly working pressure, a few design | 16, 207 | none crosses; E-102 of the glycol plant stops at 15.65 |
| Kettles | hardly printed; "low pressure" is our choice | 16 | none |
| Drums, vessels | design pressure where printed, else 10 bar | 70 | one would: the 68 bar drum of the methanol plant. See the next section |
| Tray columns | atmospheric; the formula has no pressure | 6.5 absolute | none; no price changes |
| Reactors with tubes | design pressures of three reports | 228 tubes, 93 shell | none |
| Tanks, stirred tanks | atmospheric | 0.07 | **all would be refused.** So an open tank gets no margin |
| Compressors, blowers | pressure of the gas, not of the wall | – | not touched |
| Motors, turbines, fired heaters | none in the rule | – | not touched |

## The rough estimates

Decided by the maintainer: a rough price with a wide range, counted in the total, instead of "no price". The range is ÷ 2.5 to × 2.5, or wider where our own tests were further off.

| Machine | Price from | What our tests say: real over calculated | Range |
|---|---|---|---|
| Exchangers under vacuum; condensers below 500 m² | built-up price, wall for vacuum (section 26) | 1.5 to 4.4 times, seven prices of 1978 and 1979; six hold ejectors | ÷ 2.5 to **× 4.5** |
| Kettles below 700 m² | built-up price, shell twice as wide as the bundle (section 26) | 1.5, 2.3 and 3.5 times | ÷ 2.5 to **× 3.5** |
| Carbon steel tanks, 23.7 to 4,540 m³ | the published formula, until now the second opinion | 0.26 to 1.9 times, ten US tanks: **the formula reads about twice too high** | **÷ 4** to × 2.5 |
| Stainless stirred tanks, 0.7 to 45 m³ | section 22 | 0.49 to 1.9 times, four units | ÷ 2.5 to × 2.5 |

- **Effect on the five plants: none.** None of their 131 machines is of these kinds.
- **Effect on the examples:** the citric acid evaporator went from "at least 0.3 million $" to 560,000 $ with every machine priced.
- **Tanks outside the ten:** two floating-roof tanks cost 2.5 and 2.8 times the formula, two fuel tanks of a US agency 4.1 and 4.2 times. Their contracts may hold more than the tank. The range does not cover them.
- **A small exchanger under vacuum costs the same as one without:** its wall, made for 10 bar, already holds a vacuum. Only the range is wider.
- **Jumps:** a vacuum condenser of 499 m² costs 217,000 $, one of 500 m² 434,000 $ (makers' quotes with ejectors). Kettles at 700 m² and stirred tanks at 45 m³ change by about 5 %.

Still without a price: special alloys, membranes, stirred tanks in carbon steel or under pressure, columns wider than 5 m without vacuum or narrower than 4.8 m with it.

## Small gaps between the two halves

| Gap | Now |
|---|---|
| An expander could take a steam turbine's price | the list says what it runs on; only steam has a price. Without that word: missing |
| A steam turbine that drives a compressor | rough: the quotes hold a generator it does not have, so probably too high |
| Air from a flowsheet is "nitrogen, oxygen" to the list, "air" to the prices; process gas costs about four times as much | 15 to 25 % oxygen in nitrogen is named air |
| Methanol made by a reactor | from its balance; so the usual reactors are the main number and the drawn ones stand beside |
| Shell of a cooled reactor with tubes: its pressure was the gas pressure | steam at the reactor's temperature, the highest it can reach |
| Size fields known to one half only (density, coil, jacket, tubes and others) | accepted by both |
| Drums from 0.1 to 0.3 m³ | priced as 0.3 m³, the smallest of the formula. Below 0.1 m³: no price |
| A pressure typed for an exchanger was ignored when both sides were known | it holds for both sides |
| Your price in another currency than USD or EUR stopped the whole estimate | that machine is missing, with the reason |

## What the project file keeps

- **Format 15,** only with a `cost` section: equipment that is not simulated, changes to machines, plant-wide assumptions, site, phase.
- **Files without costs are written as before,** and older files open as before. A `cost` section in a file with a lower number is refused with a clear message, like every earlier addition.
- **Your price file:** the note that one was used, and for which machines. The section refuses any other field there.
- **A saved change for a machine that is gone** gives a warning and is not used.

## Limits

- The list does not hold what the drawing does not hold: pumps, vacuum, storage, refrigeration, filters. Every total is low by that much.
- An exchanger area from a typical U can be wrong by 2 times, with hydrogen-rich gas by 5 times. The range of the price does not hold this error.
- For exchangers under vacuum the list puts the process in the tubes, the price makes the shell strong enough. That is on the safe side.
- The answer solves the flowsheet each time; a large plant takes as long as solving it.
- A result you save holds the prices found in your file for single machines, never its rows.

## For the maintainer to decide

> **All seven accepted by the maintainer on 2026-12-26, as recommended.** Points 2 to 7 were built so. Point 1 was built on 2026-12-27: a pump's price goes by the pressure at its outlet. No pump of the five plants passes a limit any more:
> the benzene reflux pump is back at 19,400 $ (tested), glycol pump P-100 at 199,000 $ (provisional). The design pressure now moves the glycol plant by 0.1 % (before: 0.9 %) and its total is 11.1 million $; the other totals in the table above stay. Point 7, the coefficient for hydrogen-rich gas, followed on 2026-12-27 ([2026-12-27-02](2026-12-27-02-cost-last-changes.md)): the simulated methanol plant falls from 220 to 152 million $. Of the eight examples only terephthalic acid moves, from at least 87,000 to at least 85,000 $.

1. **Pumps: compare the pressure at the outlet, not the design pressure, with 7 and 34 bar?** Recommended: yes. The pump prices are printed with that pressure. With the margin a pump of 5.8 bar becomes 30 % cheaper, which is wrong. Built now: the design pressure, as decided.
2. **Drums to 77 bar design pressure instead of 70?** Recommended: yes. 70 was the operating pressure of the drum behind the limit; 77 is the same drum with the margin. Built so.
3. **An open tank (up to 0.07 bar) gets no margin?** Recommended: yes, else no tank has a price. Built so.
4. **The four ranges above?** Recommended: yes.
5. **Small drums, 0.1 to 0.3 m³, at the price of 0.3 m³?** Recommended: yes.
6. **Shell of a cooled reactor with tubes: steam at the reactor's temperature?** Recommended: yes; the user can type another pressure.
7. **Exchangers with hydrogen-rich gas: warn, or give no price until the user gives U or the area?** Recommended: warn, as built, and look for an open coefficient for such gas as a task of its own. A missing price would hide the largest exchangers of every methanol or ammonia plant.

## Checks

- `node --test test/cost-*.test.js`: 88 tests, under 10 seconds. New: `test/cost-flowsheet.test.js` (the eight examples, the five plants before and after, format 15 both ways, command line, assistant request, price file).
- The rough exchanger prices agree with the Python side (`condensers_kettles.py`) to 6 digits.
- The five plants keep 155, 441, 9.4, 15.7, 11.1 and 7.7 M$ when the machine list goes in as before.
- The numbers behind the new ranges come from the test records by `python validation/python/cost_data.py`, nothing is typed in.
- Invented prices of a test file were looked for in every answer, table, CSV, summary and saved project: none found.
- The full test run is done by CI.

**Please check:** the table of the examples, with your own feeling for such machines, the methanol comparison, and the four ranges.

There is no CHANGELOG file in the repository. For the notes of the next release: "New: the cost of a flowsheet, `chepta cost` and the request `cost_flowsheet`; project format 15 for its settings."
