# 2026-12-25-16: estimates for the items without a price, and a full total for each plant

Branch `claude/cost-rough-estimates`. Records, scripts, a test and documents; nothing in the engine or the interface.

**Accepted by the maintainer, 2026-12-26,** all three points. The numbers of the methanol reactors, the fired heaters and the vacuum columns are replaced by [2026-12-26-01](2026-12-26-01-rough-items.md).

## In short

- **Every plant has a full total,** in dollars of 2025, purchased equipment at the US price level, and **every total now stays inside ± 60 %** (40 to 160 % of the number shown).
- The first version gave every missing item ÷ 2.5 to × 2.5. The maintainer refused that: too wide to mean anything. So the items that cause most of the spread were looked up again: large compressors, tubular reactors, large and high-pressure exchangers, kettles, vacuum condensers.
- **Four rules now pass the test of eight in ten inside ± 60 %,** against 29 quotes and engineering figures. 17 of the 67 items without a price use them. For 19 more, two independent figures agree. 26 small items stay at ÷ 2.5 to × 2.5.
- **The paper's methanol reactors are far too large,** about 15 times the volume of a usual methanol reactor for the same gas. As drawn they cost about 259 M$, two thirds of that plant.

| Plant | Tested | Provisional | Supported, new | Rough | **Total, M$** | Range, M$ | Range, % of the total |
|---|---|---|---|---|---|---|---|
| Methanol, reactors as drawn in the paper | 4.9 | 13.8 | 93.5 | 278 | **391** | 229 to 552 | 59 to 141 |
| Ethyl acetate | 1.8 | 6.7 | 0 | 0.9 | **9.4** | 5.8 to 13.0 | 62 to 139 |
| Butyl acetate | 1.3 | 13.8 | 0 | 0.6 | **15.7** | 7.5 to 23.9 | 48 to 152 |
| Ethylene glycol | 0.2 | 0.1 | 5.8 | 6.0 | **12.1** | 8.3 to 18.2 | 69 to 150 |
| Benzene (HDA) | 0.2 | 4.0 | 0.2 | 3.6 | **7.9** | 5.4 to 11.5 | 69 to 145 |

The four parts stand apart in every total. Supported and rough numbers do not count for the aim of 80 %, unless the maintainer accepts point 1 below.

## What supports them

Calculated / figure must lie between 0.625 and 2.5 (shown 100, real 40 to 160). Compressors and reactors were tested with their own figure or report left out; the exchanger price was not fitted to these figures.

| Rule | Tested on | Inside | Calculated / figure |
|---|---|---|---|
| **Large compressors for process gas, with motor:** middle of four machines, exponent 0.69 | 6 figures, 4 machines, 3.2 to 59 MW, 3 institutions: three bids and two makers' quotes, one estimate with a maker's data | 6 of 6 | 0.81 to 1.74 |
| **Exchangers at 207 bar:** the built-up price as it is | all 12 exchangers on the reactor effluent of one report, 20 to 4,583 m² (program ICARUS) | 10 of 12 | 0.43 to 2.58 |
| **Large exchangers and kettles, low pressure:** the built-up price as it is | 5 of two contractors, 385 to 1,752 m² | 5 of 5 | 0.74 to 1.31 |
| **Vacuum condensers above 2,000 m²:** 1,216 $/m² | six real quotes of three makers, 2,137 to 5,388 m², one report | 6 of 6 | 0.78 to 1.29 |
| **Tubular reactors with boiling water:** built-up price ÷ 0.57 | 3 figures, 2 reports | 3 of 3 | 0.71 to 1.44; **too few, stays rough** |

- **Piston compressors for process gas fit the same line** (1.07 and 1.12). **Low-pressure air compressors do not:** they cost about a quarter. The rule must not be used for them.
- **The kettles of 1978 contradict the rule for kettles:** three small ones (294 to 552 m²) cost 2 to 5 times the built-up price. Two large ones (695 and 1,752 m²) fit. So the rule holds from about 700 m²; below, it does not.
- ICARUS and contractors' figures are not real prices. The maintainer accepted such figures as a start for columns (2026-12-25-12); this is the same step.
- The shell pressures of the 207 bar exchangers are not printed; they were assumed from the service.

## The rule

1. **Number:** the rule above, or the geometric mean of the one or two figures we have.
2. **Range:** 40 to 160 % where a rule passed, or where two independent figures both lie inside that band around their middle. Else ÷ 2.5 to × 2.5, or wider.
3. **Total of a plant:** tested + provisional + supported + rough, always shown apart.
4. **Range of a total:** errors of one kind of equipment add up; errors of different kinds are taken as independent (root of the sum of squares).

A total inside ± 60 % follows from these rules. It is not a comparison with a plant that was built.

## The methanol reactors

- **Space velocity.** 72,366 kmol/h of gas over 2,734 m³ of catalyst is 593 m³ (normal) per hour and m³. The Lurgi design in the report of 1991 has 8,771. So the paper uses about **15 times** more reactor for the same gas.
- **Price per m² of tube:** 1,044 $ (methanol, 1991, carbon steel) and 1,162 $ (a maker's figure, 2010): two reports, 11 % apart.
- **As drawn:** 198,000 tubes of 12.5 m. The paper puts 33,000 in a shell, which would be 10 m wide; in shells of 4.8 m, the width of the priced one, there are 24. Together 259 M$, range 104 to 415.
- **The paper's 68 M$ is not used any more.** It moves the textbook price of a small exchanger to 48,600 m² in one piece with the exponent 0.44.
- **With reactors of the usual size:** one makes 1,488 t of methanol a day for 8.4 M$. For 3,500 t a day about 20 M$ instead of 259. The plant would then be about **151 M$**. Gas of CO₂ and H₂ reacts more slowly than the gas of that design, so more is needed; how much was not calculated.

Installed, with the factor 3.9 for fluids of COST_METHOD.md:

| Methanol plant | Equipment | Installed |
|---|---|---|
| Reactors as drawn in the paper | 391 M$ | about 1,520 M$ |
| Reactors of the usual size, at least | 151 M$ | about 590 M$ |
| [Methanex, Geismar 3](https://opportunitylouisiana.gov/news/methanex-announces-investment-in-third-louisiana-methanol-plant), 1.8 million t a year against 1.17, with its own synthesis gas | | 1,300 to 1,400 M$ announced |

Earlier versions had 261 and 201 M$. The first used one shell 10 m wide, the second the paper's textbook figure. Both were wrong for the reactors.

## What to keep in mind

- **Reactors calculated as empty vessels** are probably too low.
- **The motor of 63 kW** (benzene) is probably far too high.
- **One factor for all is too simple for very large machines:** their installation probably costs less than 3.9 says. No tested factor yet.
- **Not used:** a report on hydrogen compressors (OSTI 1874341) covers its cost table with a black-out box, but the numbers are still in the hidden text of the file. They were withheld on purpose, so none is recorded or used here.

## Decided by the maintainer, 2026-12-26: yes to all three

1. **Accept the four supported rules as provisional prices, within their limits?** Recommended: yes. Priced cost then rises from 5 to 29 % (methanol), 2 to 50 % (ethylene glycol) and 52 to 55 % (benzene).
2. **Show the methanol plant twice, with the reactors as drawn and with the usual size?** Recommended: yes, and CHEPTA should warn when a reactor is far from the usual size.
3. **Next: the items that are still rough,** in this order: fired heaters (benzene, methanol), vacuum columns (glycol), tubular reactors (two more figures). Only then the building in CHEPTA. Recommended: yes.

## Every item

M$ of 2025.

### Methanol

| Item | Size | Rests on | Supported | M$ | Range, M$ | Remark |
|---|---|---|---|---|---|---|
| CP1-CO2 | 10,929 kW shaft | four real machines, exponent 0.69 | yes | 15.01 | 6.01 to 24.02 | its share of one train of 32 MW, 1 to 70 bar |
| CP1-CO2 motor | 11,504 kW | – | yes | – | – | in the price of the compressor |
| CP2-CO2 | 10,612 kW shaft | four real machines, exponent 0.69 | yes | 14.58 | 5.83 to 23.33 | its share of one train of 32 MW, 1 to 70 bar |
| CP2-CO2 motor | 11,171 kW | – | yes | – | – | in the price of the compressor |
| CP3-CO2 | 10,806 kW shaft | four real machines, exponent 0.69 | yes | 14.84 | 5.94 to 23.75 | its share of one train of 32 MW, 1 to 70 bar |
| CP3-CO2 motor | 11,375 kW | – | yes | – | – | in the price of the compressor |
| CP-H2 | 11,939 kW shaft | four real machines, exponent 0.69 | yes | 22.34 | 8.94 to 35.74 | – |
| CP-H2 motor | 12,568 kW | – | yes | – | – | in the price of the compressor |
| CP-REC | 572.3 kW shaft | our best number, not tested; the paper's textbook cost | no | 1.54 | 0.62 to 3.85 | – |
| CP-REC motor | 602.4 kW | a program's motor formula | no | 0.24 | 0.095 to 0.60 | – |
| HE2 | 3,610 m2 | built-up price, tested at 207 bar | yes | 1.96 | 0.78 to 3.14 | – |
| HE3 | 1,160 m2 | built-up price, tested at 207 bar | yes | 0.63 | 0.25 to 1.01 | – |
| HE4 | 27,270 m2 | built-up price, tested at 207 bar | yes | 14.84 | 5.94 to 23.74 | – |
| HE5 | 8,520 m2 | built-up price, tested at 207 bar | yes | 4.62 | 1.85 to 7.40 | – |
| HE6 | 240 m2 | built-up price, tested at 207 bar | yes | 0.14 | 0.056 to 0.23 | – |
| HE7 | 4,280 m2 | built-up price, tested at 207 bar | yes | 2.32 | 0.93 to 3.71 | – |
| FLASH1 | 123.5 m3 | published vessel formula; weight, US price of steel vessels | no | 0.27 | 0.11 to 0.67 | – |
| FLASH2 | 46 m3 | published vessel formula; weight, US price of steel vessels | no | 0.32 | 0.13 to 0.80 | – |
| FLASH3 | 164.8 m3 | published vessel formula; weight, US price of steel vessels | no | 3.64 | 1.40 to 9.42 | – |
| FLASH4 | 115.6 m3 | published vessel formula; weight, US price of steel vessels | no | 0.16 | 0.065 to 0.26 | – |
| REACTOR1, REACTOR2 | 6 × 48,596 m2 inside the tubes | built-up price at the level of a methanol reactor of 1991; built-up price at the level of a maker's reactor of 2010 | no | 259.14 | 103.66 to 414.62 | as 24 shells 4.8 m wide; the paper's 6 would be 10 m wide |
| COLUMN | 2 × 5 m diameter | published formulas, shell and packing; the paper's textbook cost | no | 3.64 | 1.46 to 5.83 | – |
| COLUMN reboiler | 2 × 2,580 m2 | built-up price, tested on large exchangers | yes | 2.17 | 0.87 to 3.46 | small kettles of 1978 were 2 to 5 times dearer |
| COLUMN reflux drum | 95.75 m3 | published vessel formula; weight, US price of steel vessels | no | 0.14 | 0.057 to 0.23 | – |
| FIRED-HT, HE9-FH, HE10-FH | 51 MW | quote formula; the paper's textbook cost | no | 8.40 | 3.36 to 13.44 | – |
| air blower | 54,606 m3/h | two largest real blowers, exponent 0.6; the paper's textbook cost | no | 0.60 | 0.24 to 1.50 | – |
| PUMP | 2 × 152.7 m3/h | published pump formula beyond its limits | no | 0.26 | 0.10 to 0.65 | – |

### Ethyl acetate

| Item | Size | Rests on | Supported | M$ | Range, M$ | Remark |
|---|---|---|---|---|---|---|
| 8 | 2 × 42.12 m3 per stage | published vessel formula | no | 0.60 | 0.24 to 1.51 | empty vessel |
| 11 reflux drum | 13.18 m3 | published vessel formula; weight, US price of steel vessels | no | 0.11 | 0.046 to 0.18 | – |
| 15 reflux drum | 15.44 m3 | published vessel formula; weight, US price of steel vessels | no | 0.12 | 0.050 to 0.20 | – |
| finishing decanter | 0.486 m3 | published vessel formula; weight, US price of steel vessels | no | 0.026 | 0.011 to 0.042 | – |

### Butyl acetate

| Item | Size | Rests on | Supported | M$ | Range, M$ | Remark |
|---|---|---|---|---|---|---|
| V-101 | 3.528 m3 | published vessel formula; weight, US price of steel vessels | no | 0.060 | 0.024 to 0.096 | – |
| R-101 | 41 m3 | published vessel formula; weight, US price of steel vessels | no | 0.23 | 0.093 to 0.37 | empty vessel, without filling, lining or cooling: probably too low |
| T-101 reflux drum | 28.15 m3 | published vessel formula; weight, US price of steel vessels | no | 0.19 | 0.075 to 0.30 | – |
| T-102 reflux drum | 0.4582 m3 | published vessel formula; weight, US price of steel vessels | no | 0.026 | 0.010 to 0.041 | – |
| T-103 reflux drum | 3.455 m3 | published vessel formula; weight, US price of steel vessels | no | 0.059 | 0.024 to 0.095 | – |

### Ethylene glycol

| Item | Size | Rests on | Supported | M$ | Range, M$ | Remark |
|---|---|---|---|---|---|---|
| Hydration Reactor | 18.48 m3 | published vessel formula; weight, US price of steel vessels | no | 0.13 | 0.052 to 0.21 | empty vessel, without filling, lining or cooling: probably too low |
| E-105 | 193.9 m2 | built-up price, tested at 207 bar | yes | 0.12 | 0.048 to 0.19 | – |
| E-100 | 523.3 m2 | built-up price, tested at 207 bar | yes | 0.30 | 0.12 to 0.47 | – |
| EVA_1 | 182.4 m2 | built-up exchanger plus vessel | no | 0.21 | 0.085 to 0.53 | – |
| EVA_2 | 132.4 m2 | built-up exchanger plus vessel | no | 0.14 | 0.056 to 0.35 | – |
| EVA_3 | 126.8 m2 | built-up exchanger plus vessel | no | 0.11 | 0.046 to 0.29 | – |
| E-101 | 559.1 m2 | six real quotes of vacuum condensers per m2, one report | no | 0.68 | 0.27 to 1.70 | ejectors included; the real ones are all stainless, and three times larger |
| Dehydration Tower | 7.985 m diameter | published formula, shell and trays; published formulas, vessel and sieve trays | no | 2.32 | 0.93 to 5.80 | vacuum |
| Dehydration Tower condenser | 2,094 m2 | six real quotes of vacuum condensers per m2, one report | yes | 2.55 | 1.02 to 4.08 | ejectors included; the real ones are all stainless |
| Dehydration Tower reflux drum | 27.63 m3 | published vessel formula; weight, US price of steel vessels | no | 0.068 | 0.027 to 0.11 | – |
| Dehydration Tower reboiler | 4,708 m2 | built-up price, tested on large exchangers | yes | 2.30 | 0.92 to 3.67 | small kettles of 1978 were 2 to 5 times dearer |
| Purification Tower | 4.811 m diameter | published formula, shell and trays; published formulas, vessel and sieve trays | no | 1.26 | 0.50 to 2.01 | vacuum |
| Purification Tower condenser | 651.7 m2 | six real quotes of vacuum condensers per m2, one report | no | 0.79 | 0.32 to 1.98 | ejectors included; the real ones are all stainless, and three times larger |
| Purification Tower reflux drum | 9.035 m3 | published vessel formula; weight, US price of steel vessels | no | 0.038 | 0.015 to 0.060 | – |
| Purification Tower reboiler | 1,046 m2 | built-up price, tested on large exchangers | yes | 0.52 | 0.21 to 0.84 | small kettles of 1978 were 2 to 5 times dearer |
| ejectors | 2 × not sized | – | no | – | – | in the quotes of the vacuum condensers |
| P-100 | 2 × 184.1 m3/h | published pump formula beyond its limits | no | 0.28 | 0.11 to 0.70 | – |

### Benzene (HDA)

| Item | Size | Rests on | Supported | M$ | Range, M$ | Remark |
|---|---|---|---|---|---|---|
| heater | 369.1 m2 | built-up price, tested at 207 bar | yes | 0.18 | 0.072 to 0.29 | – |
| furnace | 5.807 MW | textbook formula | no | 1.59 | 0.64 to 3.97 | – |
| reactor | 26.73 m3 | published vessel formula; weight, US price of steel vessels | no | 0.52 | 0.21 to 1.30 | empty vessel, without filling, lining or cooling: probably too low |
| effluent cooler | 202.5 m2 | built-up price outside its limits | no | 0.19 | 0.076 to 0.48 | – |
| high-pressure flash | 0.7553 m3 | published vessel formula; weight, US price of steel vessels | no | 0.018 | 0.007 to 0.028 | – |
| low-pressure flash | 0.496 m3 | published vessel formula; weight, US price of steel vessels | no | 0.014 | 0.005 to 0.034 | – |
| heater after the flash | 2.525 m2 | built-up price outside its limits | no | 0.011 | 0.005 to 0.029 | – |
| stabiliser condenser | 0.2997 m2 | built-up price outside its limits | no | 0.007 | 0.003 to 0.017 | – |
| benzene column reflux drum | 4.548 m3 | published vessel formula; weight, US price of steel vessels | no | 0.027 | 0.011 to 0.043 | – |
| recycle compressor | 59.65 kW shaft | our best number, not tested | no | 0.16 | 0.066 to 0.41 | – |
| recycle compressor motor | 62.79 kW | a program's motor formula | no | 0.12 | 0.046 to 0.29 | probably far too high for a small motor |
| added compressor motor | 1,187 kW | a program's motor formula | no | 0.36 | 0.15 to 0.91 | – |
| membrane | 4,000 m2 | the paper's assumption | no | 0.40 | 0.16 to 1.00 | – |
| pretreatment | not sized | the paper's assumption, installed | no | 0.15 | 0.060 to 0.38 | – |

## Checks

- `python validation/python/engineering_figures.py` prints every test above. `rough_estimates.py --write` writes `validation/data/cost/rough-estimates.json`; `rough_estimates_check.py` repeats it with the formulas written again; `test/rough-estimates.test.js`.
- The figures, with report and page, are in `validation/data/cost/engineering-figures.json`. Single facts only; all reports are free to read at OSTI.
- The index of 1991 comes from the US Bureau of Labor Statistics (WPU1075: 144.242).
