# 2026-12-25-16: rough estimates for the items without a price, and a full total for each plant

Branch `claude/cost-rough-estimates`. Records, scripts, a test and documents; nothing in the engine or the interface.

## In short

- **Every plant now has a full total,** in dollars of 2025, purchased equipment at the US price level.
- **A rough estimate is not a price.** It keeps its own column, never changes the state of an item and never counts for the aim of 80 %.
- 67 of the 131 items had no price. 62 now have a rough estimate; four motors are inside the price of their compressors; the steam ejectors have no size and no number.
- **Ethyl acetate and butyl acetate hardly need them:** 9 and 4 % of the total. Methanol and ethylene glycol are almost only rough estimates.
- **Methanol's six reactors are a third of its total** and rest on one textbook figure. A first version had 261 M$; the maintainer doubted it, rightly (see below).

| Plant | Tested | Provisional | Rough | **Total, M$** | Range, M$ | Rough part |
|---|---|---|---|---|---|---|
| Methanol | 4.9 | 13.8 | 182 | **201** | 142 to 347 | 91 % |
| Ethyl acetate | 1.8 | 6.7 | 0.9 | **9.4** | 5.8 to 13.1 | 9 % |
| Butyl acetate | 1.3 | 13.8 | 0.6 | **15.7** | 7.5 to 23.9 | 4 % |
| Ethylene glycol, without its steam ejectors | 0.2 | 0.1 | 16.4 | **16.7** | 9.5 to 34.7 | 98 % |
| Benzene (HDA) | 0.2 | 4.0 | 3.8 | **7.9** | 5.4 to 11.5 | 48 % |

Tested and provisional prices: ± 60 %. Rough estimates: at least ÷ 2.5 to × 2.5. **The ranges are our own rule, not a proven accuracy.**

## The rule

The maintainer agreed on 2026-12-25: if the last search finds little, show the missing items as clearly marked rough estimates.

1. **Number:** the geometric mean of the one or two figures we have for the item.
2. **Range:** ÷ 2.5 to × 2.5; wider where two figures lie further apart.
3. **Total of a plant:** tested + provisional + rough, always shown apart.
4. **Range of a total:** errors of one kind of equipment add up; errors of different kinds are taken as independent (root of the sum of squares).

| Kind | Rests on |
|---|---|
| Compressors of 10 to 12 MW, with motor | three bids for one CO₂ compressor of 13.3 MW, moved with the exponent 0.69 of the methanol paper's line |
| Vacuum condensers; kettles | real prices per m² of 1978 and 1979: 1,216 and 1,291 $/m² in the middle. **Not** a new level for the built-up price |
| Methanol reactors | the paper's textbook cost only |
| Exchangers above 16 bar or below 6 m² | the built-up price outside its limits |
| Drums, other reactors | published vessel formula, and weight × US price of steel vessels (half the stainless price for carbon steel) |
| Vacuum columns | two published formulas; packed column: formula and the paper's cost |
| Fired heaters | quote formula or textbook formula; methanol also the paper's cost |
| The rest | our best number so far, or the paper's assumption |

**"Never in a total" still holds for the priced part.** Decisions 2026-12-25-13 and -15 say that real prices per m² and the compressor line are for orientation, never in a total. Here they stand only in the rough part, which is shown apart.

## What to keep in mind

- **Methanol:** the paper's own total is 157 M$ in dollars of 2025, all from one textbook, and it leaves out pressure for the drums. Ours is 1.3 times that. Without the reactors: ours 133, the paper 89.
- **Ethylene glycol:** condensers and kettles are two thirds of the total. The largest kettle has 4,708 m², the real ones 290 to 550 m². A constant price per m² is probably too high for it.
- **Probably too low:** reactors calculated as empty vessels; exchangers above 25 bar.
- **Probably far too high:** the motor of 63 kW (benzene).
- **Sizes** may be wrong too: a factor of 2 in an exchanger's area is not in the ranges.

## Is the methanol plant too expensive?

**The question of the maintainer:** 261 M$ bought, times about 4 installed, is more than 1,000 M$. Is the plant so large?

- **One mistake was ours.** The first version took the middle of two figures for the six reactors: the paper's 68 M$ and our built-up price of 241 M$. That price draws each reactor as one shell 10.4 m wide with tube sheets 1.17 m thick, 9,700 t. Nobody builds that. It is no
  longer used. The other exchangers above 16 bar were checked: shells of 0.6 to 1.4 m, 5 to 40 t, 490 to 620 $/m², reasonable shapes.
- **The plant is very large.** 145.8 t/h of methanol, about 1.17 million t a year at 8,000 h. The benzene, butyl acetate and glycol plants are far smaller.
- **Installed, with the factor 3.9 for fluids of COST_METHOD.md:** 201 × 3.9 = **about 780 M$** of 2025, range 550 to 1,350.

| Compared with | Methanol a year | Investment |
|---|---|---|
| The paper: 85.5 M€ × 4.86 (Table S15) | 1.17 million t | 416 M€, 470 M$ of 2020 |
| Ours | 1.17 million t | about 780 M$ of 2025 |
| [Methanex, Geismar 3](https://opportunitylouisiana.gov/news/methanex-announces-investment-in-third-louisiana-methanol-plant), announced, from natural gas | 1.8 million t | 1,300 to 1,400 M$, 2019 |

- **780 M$ is possible, but probably on the high side.** The real plant also makes its own synthesis gas from natural gas; ours buys hydrogen and CO₂.
- **One factor for all is too simple for very large machines.** The four compressors (64 M$) and the turbine (14 M$) are bought as packages; their installation probably costs less than the factor says. We have no tested factor for them.

## For the maintainer to decide

1. **Use these totals as "rough total", with the three parts always shown apart?** Recommended: yes.
2. **Keep the least range at ÷ 2.5 to × 2.5?** Recommended: yes. The built-up price and the formulas missed by up to that and more in their tests, so narrower would promise too much.
3. **Stop here with the prices of the five plants and build the method into CHEPTA next?** Recommended: yes. Tested and provisional prices first; rough estimates marked as such.

## Every item

M$ of 2025.

### Methanol

| Item | Size | Rests on | Rough, M$ | Range, M$ | Remark |
|---|---|---|---|---|---|
| CP1-CO2 | 10,929 kW shaft | three bids for one CO2 compressor of 13.3 MW, exponent 0.69 | 15.74 | 6.29 to 39.34 | – |
| CP1-CO2 motor | 11,504 kW | – | – | – | in the price of the compressor |
| CP2-CO2 | 10,612 kW shaft | three bids for one CO2 compressor of 13.3 MW, exponent 0.69 | 15.42 | 6.17 to 38.55 | – |
| CP2-CO2 motor | 11,171 kW | – | – | – | in the price of the compressor |
| CP3-CO2 | 10,806 kW shaft | three bids for one CO2 compressor of 13.3 MW, exponent 0.69 | 15.62 | 6.25 to 39.04 | – |
| CP3-CO2 motor | 11,375 kW | – | – | – | in the price of the compressor |
| CP-H2 | 11,939 kW shaft | three bids for one CO2 compressor of 13.3 MW, exponent 0.69 | 16.73 | 6.69 to 41.82 | for hydrogen the same line, as in the paper |
| CP-H2 motor | 12,568 kW | – | – | – | in the price of the compressor |
| CP-REC | 572.3 kW shaft | our best number, not tested; the paper's textbook cost | 1.54 | 0.62 to 3.85 | – |
| CP-REC motor | 602.4 kW | a program's motor formula | 0.24 | 0.095 to 0.60 | – |
| HE2 | 3,610 m2 | built-up price outside its limits | 1.96 | 0.78 to 4.90 | above 25 bar probably too low |
| HE3 | 1,160 m2 | built-up price outside its limits | 0.63 | 0.25 to 1.58 | above 25 bar probably too low |
| HE4 | 27,270 m2 | built-up price outside its limits | 14.84 | 5.94 to 37.10 | above 25 bar probably too low |
| HE5 | 8,520 m2 | built-up price outside its limits | 4.62 | 1.85 to 11.56 | above 25 bar probably too low |
| HE6 | 240 m2 | built-up price outside its limits | 0.14 | 0.056 to 0.35 | above 25 bar probably too low |
| HE7 | 4,280 m2 | built-up price outside its limits | 2.32 | 0.93 to 5.79 | above 25 bar probably too low |
| FLASH1 | 123.5 m3 | published vessel formula; weight, US price of steel vessels | 0.27 | 0.11 to 0.67 | – |
| FLASH2 | 46 m3 | published vessel formula; weight, US price of steel vessels | 0.32 | 0.13 to 0.80 | – |
| FLASH3 | 164.8 m3 | published vessel formula; weight, US price of steel vessels | 3.64 | 1.40 to 9.42 | – |
| FLASH4 | 115.6 m3 | published vessel formula; weight, US price of steel vessels | 0.16 | 0.065 to 0.41 | – |
| REACTOR1, REACTOR2 | 6 × 48,596 m2 inside the tubes | the paper's textbook cost | 68.42 | 27.37 to 171.05 | one figure only; our built-up price is not used: it draws one shell 10 m wide of 9,700 t |
| COLUMN | 2 × 5 m diameter | published formulas, shell and packing; the paper's textbook cost | 3.64 | 1.46 to 9.10 | – |
| COLUMN reboiler | 2 × 2,580 m2 | real prices of kettles per m2, 1978 to 1979 | 6.66 | 2.67 to 16.66 | far larger than the real ones |
| COLUMN reflux drum | 95.75 m3 | published vessel formula; weight, US price of steel vessels | 0.14 | 0.057 to 0.35 | – |
| FIRED-HT, HE9-FH, HE10-FH | 51 MW | quote formula; the paper's textbook cost | 8.40 | 3.36 to 21.00 | – |
| air blower | 54,606 m3/h | two largest real blowers, exponent 0.6; the paper's textbook cost | 0.60 | 0.24 to 1.50 | – |
| PUMP | 2 × 152.7 m3/h | published pump formula beyond its limits | 0.26 | 0.10 to 0.65 | – |

### Ethyl acetate

| Item | Size | Rests on | Rough, M$ | Range, M$ | Remark |
|---|---|---|---|---|---|
| 8 | 2 × 42.12 m3 per stage | published vessel formula | 0.60 | 0.24 to 1.51 | empty vessel |
| 11 reflux drum | 13.18 m3 | published vessel formula; weight, US price of steel vessels | 0.11 | 0.046 to 0.29 | – |
| 15 reflux drum | 15.44 m3 | published vessel formula; weight, US price of steel vessels | 0.12 | 0.050 to 0.31 | – |
| finishing decanter | 0.486 m3 | published vessel formula; weight, US price of steel vessels | 0.026 | 0.011 to 0.066 | – |

### Butyl acetate

| Item | Size | Rests on | Rough, M$ | Range, M$ | Remark |
|---|---|---|---|---|---|
| V-101 | 3.528 m3 | published vessel formula; weight, US price of steel vessels | 0.060 | 0.024 to 0.15 | – |
| R-101 | 41 m3 | published vessel formula; weight, US price of steel vessels | 0.23 | 0.093 to 0.58 | empty vessel, without filling, lining or cooling: probably too low |
| T-101 reflux drum | 28.15 m3 | published vessel formula; weight, US price of steel vessels | 0.19 | 0.075 to 0.47 | – |
| T-102 reflux drum | 0.4582 m3 | published vessel formula; weight, US price of steel vessels | 0.026 | 0.010 to 0.065 | – |
| T-103 reflux drum | 3.455 m3 | published vessel formula; weight, US price of steel vessels | 0.059 | 0.024 to 0.15 | – |

### Ethylene glycol

| Item | Size | Rests on | Rough, M$ | Range, M$ | Remark |
|---|---|---|---|---|---|
| Hydration Reactor | 18.48 m3 | published vessel formula; weight, US price of steel vessels | 0.13 | 0.052 to 0.33 | empty vessel, without filling, lining or cooling: probably too low |
| E-105 | 193.9 m2 | built-up price outside its limits | 0.12 | 0.048 to 0.30 | above 25 bar probably too low |
| E-100 | 523.3 m2 | built-up price outside its limits | 0.30 | 0.12 to 0.74 | above 25 bar probably too low |
| EVA_1 | 182.4 m2 | built-up exchanger plus vessel | 0.21 | 0.085 to 0.53 | – |
| EVA_2 | 132.4 m2 | built-up exchanger plus vessel | 0.14 | 0.056 to 0.35 | – |
| EVA_3 | 126.8 m2 | built-up exchanger plus vessel | 0.11 | 0.046 to 0.29 | – |
| E-101 | 559.1 m2 | real prices of vacuum condensers per m2, 1978 to 1979 | 0.68 | 0.27 to 1.70 | the real ones are all stainless and hold ejectors |
| Dehydration Tower | 7.985 m diameter | published formula, shell and trays; published formulas, vessel and sieve trays | 2.32 | 0.93 to 5.80 | vacuum |
| Dehydration Tower condenser | 2,094 m2 | real prices of vacuum condensers per m2, 1978 to 1979 | 2.55 | 1.02 to 6.37 | the real ones are all stainless and hold ejectors |
| Dehydration Tower reflux drum | 27.63 m3 | published vessel formula; weight, US price of steel vessels | 0.068 | 0.027 to 0.17 | – |
| Dehydration Tower reboiler | 4,708 m2 | real prices of kettles per m2, 1978 to 1979 | 6.08 | 2.43 to 15.20 | far larger than the real ones |
| Purification Tower | 4.811 m diameter | published formula, shell and trays; published formulas, vessel and sieve trays | 1.26 | 0.50 to 3.15 | vacuum |
| Purification Tower condenser | 651.7 m2 | real prices of vacuum condensers per m2, 1978 to 1979 | 0.79 | 0.32 to 1.98 | the real ones are all stainless and hold ejectors |
| Purification Tower reflux drum | 9.035 m3 | published vessel formula; weight, US price of steel vessels | 0.038 | 0.015 to 0.095 | – |
| Purification Tower reboiler | 1,046 m2 | real prices of kettles per m2, 1978 to 1979 | 1.35 | 0.54 to 3.38 | far larger than the real ones |
| ejectors | 2 × not sized | – | – | – | not sized: no number |
| P-100 | 2 × 184.1 m3/h | published pump formula beyond its limits | 0.28 | 0.11 to 0.70 | – |

### Benzene (HDA)

| Item | Size | Rests on | Rough, M$ | Range, M$ | Remark |
|---|---|---|---|---|---|
| heater | 369.1 m2 | built-up price outside its limits | 0.18 | 0.072 to 0.45 | above 25 bar probably too low |
| furnace | 5.807 MW | textbook formula | 1.59 | 0.64 to 3.97 | – |
| reactor | 26.73 m3 | published vessel formula; weight, US price of steel vessels | 0.52 | 0.21 to 1.30 | empty vessel, without filling, lining or cooling: probably too low |
| effluent cooler | 202.5 m2 | built-up price outside its limits | 0.19 | 0.076 to 0.48 | – |
| high-pressure flash | 0.7553 m3 | published vessel formula; weight, US price of steel vessels | 0.018 | 0.007 to 0.044 | – |
| low-pressure flash | 0.496 m3 | published vessel formula; weight, US price of steel vessels | 0.014 | 0.005 to 0.034 | – |
| heater after the flash | 2.525 m2 | built-up price outside its limits | 0.011 | 0.005 to 0.029 | – |
| stabiliser condenser | 0.2997 m2 | built-up price outside its limits | 0.007 | 0.003 to 0.017 | – |
| benzene column reflux drum | 4.548 m3 | published vessel formula; weight, US price of steel vessels | 0.027 | 0.011 to 0.068 | – |
| recycle compressor | 59.65 kW shaft | our best number, not tested | 0.16 | 0.066 to 0.41 | – |
| recycle compressor motor | 62.79 kW | a program's motor formula | 0.12 | 0.046 to 0.29 | probably far too high for a small motor |
| added compressor motor | 1,187 kW | a program's motor formula | 0.36 | 0.15 to 0.91 | – |
| membrane | 4,000 m2 | the paper's assumption | 0.40 | 0.16 to 1.00 | – |
| pretreatment | not sized | the paper's assumption, installed | 0.15 | 0.060 to 0.38 | – |

## Checks

- `python validation/python/rough_estimates.py --write` writes `validation/data/cost/rough-estimates.json`; `rough_estimates_check.py` repeats all with the formulas written again; `test/rough-estimates.test.js`.
- No new source and no new price was recorded.
