# 2026-12-26-10: the cost of running a plant, and of a kilogram of its product

Branch `claude/cost-operating-c5`, step C5 of [proposal 0032](../../proposals/0032-cost-estimation.md). In the library, on the command line and for assistants. No screen yet: that is C6.

## In short

- **CHEPTA now gives the cost per kg of product,** with a range, the present value, the payback and what matters most.
- **It invents no price.** A stream, a utility or a machine without a price is named first, and the result then says "at least".
- **EPA's worked example comes out to the dollar.** Its table uses 5 % interest, although the text says 7 %.
- **A published plant (NREL, 2013) comes out line by line.** Its variable and fixed costs agree within 0.1 %.
- **Its product price comes out 10 % lower:** 4.80 instead of 5.35 $ per gallon. The report also counts income tax, building time and start-up; EPA's simple method does not.
- **All eight example projects run.** None has prices, so each lists what it needs.

## What a user sees

`chepta cost examples/flowsheet-recycle.chepta.json --operating-settings my-settings.json`, unchanged, without the machine list that follows. The prices are invented; the settings are in [COST_USE.md](../COST_USE.md#what-does-a-kilogram-of-product-cost).

```text
RUNNING THE PLANT

Cost of ethanol in S3: 0.86 $ per kg (range 0.75 $ to 1.03 $).
Every stream, utility and machine of the drawing has a price. What is not drawn (storage, buildings, more pumps) is not in it.
In a year of 8,000 hours: 8.54 million $ a year for 9,891 t: raw materials 7.74 million $, waste 30,000 $, utilities 275,000 $, labour 475,000 $, plant upkeep 3,200 $, the plant 15,000 $.
Sold at 1.1 $/kg: net present value 22.1 million $ (range 6.41 million $ to 32.5 million $); the plant pays itself back in 0.058 years.
Matters most: price of S1, its ethanol, +10 %: +9.1 %; hours in a year, -10 %: +0.6 %; cost of labour, +10 %: +0.6 %.

                     What                                   Amount          Price          A year    Per kg  Share
-------------------  ---------------------------------  ----------  -------------  --------------  --------  -----
Raw materials        S1, its ethanol                    1,382 kg/h       0.7 $/kg  7.74 million $    0.78 $   91 %
Waste                S6                                   758 kg/h          5 $/t        30,000 $  0.0031 $    0 %
Utilities            steam, 111.9 °C                      1.38 t/h         25 $/t       275,000 $  0.0278 $    3 %
Labour               salaries of 5 people                           50,000 $/year       250,000 $  0.0253 $    3 %
                     social cost and overhead                                           225,000 $  0.0227 $    3 %
Upkeep of the plant  maintenance materials                                                2,200 $  0.0002 $    0 %
                     insurance and local tax                                                960 $  0.0001 $    0 %
The plant itself     the plant, paid back                                                15,000 $  0.0015 $    0 %
                     interest on stocks and open bills                                      690 $  0.0001 $    0 %

The plant: 137,000 $ installed (range 68,000 $ to 263,000 $), from the machine list, by a factor for each type of machine; the range covers both routes. The other route gives 0.86 $ per kg with one factor for the whole plant.

What a change of 10 % does to the cost per kg:
- price of S1, its ethanol, +10 %: +9.1 %
- hours in a year, -10 %: +0.6 %
- cost of labour, +10 %: +0.6 %
- price of steam, 111.9 °C, +10 %: +0.3 %

Taken by CHEPTA, not by you (R. Davis et al. 2013, NREL; change any of them):
- interest (discount rate): 10 %
- years over which the plant is paid back: 30
- money tied up in stocks and open bills; it comes back at the end: 5 % of the installed plant
- social cost, safety, general engineering, laboratory, services: 90 % of the salaries
- maintenance materials in a year: 3 % of the installed machines
- insurance and local property tax in a year: 0.7 % of the installed plant

Please note:
- Of S3 only the ethanol counts as product, 65.6 % of its mass; the rest has no value.

US dollars of 2025. Without income tax, land, start-up losses and the head office. An estimate for comparing ideas, not a budget.
```

This drawing is one heated drum. That is why the plant costs almost nothing here.

## A published plant, recalculated

Davis et al. 2013, NREL/TP-5100-60223: diesel from corn stover, 31.3 million gallons a year. Its own quantities and prices went in, in dollars of 2011.

| Line of Table 29 (PDF page 77) | Ours, $/h | Printed | Ours, M$/year | Printed |
|---|---|---|---|---|
| Feedstock (wet) | 7,350.02 | 7,350.00 | 57.95 | 57.95 |
| Sulfuric acid, 93% A200 | 246.63 | 246.62 | 1.94 | 1.94 |
| Caustic (as pure) A200 | 258.03 | 258.02 | 2.03 | 2.03 |
| Ammonia A200 | 143.29 | 143.38 | 1.13 | 1.13 |
| Corn steep liquor A300 | 97.86 | 97.86 | 0.77 | 0.77 |
| Diammonium phosphate A300 | 153.22 | 153.40 | 1.21 | 1.21 |
| Corn oil antifoam A300 | 163.47 | 163.77 | 1.29 | 1.29 |
| Sorbitol A300 | 25.07 | 25.04 | 0.20 | 0.20 |
| Glucose A400 | 863.94 | 863.86 | 6.81 | 6.81 |
| Corn steep liquor A400 | 5.75 | 5.75 | 0.05 | 0.05 |
| Corn oil antifoam A400 | 9.12 | 8.98 | 0.07 | 0.07 |
| Ammonia A400 | 31.70 | 31.75 | 0.25 | 0.25 |
| Host nutrients A400 | 34.27 | 34.05 | 0.27 | 0.27 |
| Sulfur dioxide A400 | 3.04 | 3.07 | 0.02 | 0.02 |
| Hydrogen A500 | 333.67 | 333.84 | 2.63 | 2.63 |
| Ammonia A600 | 95.11 | 95.08 | 0.75 | 0.75 |
| Polymer A600 | 14.88 | 14.97 | 0.12 | 0.12 |
| Boiler chems A800 | 2.78 | 1.40 | 0.02 | 0.01 |
| FGD lime A800 | 46.60 | 46.64 | 0.37 | 0.37 |
| Cooling tower chems A900 | 11.66 | 11.51 | 0.09 | 0.09 |
| Makeup water A900 | 69.40 | 68.95 | 0.55 | 0.54 |
| Disposal of ash | 177.22 | 177.22 | 1.40 | 1.40 |
| Grid electricity | -600.03 | -599.71 | -4.73 | -4.73 |
| Area 100 electricity | -49.13 | -49.13 | -0.39 | -0.39 |

The largest difference in proportion is boiler chemicals: 2.78 against 1.40 $/h. The table prints 1 lb/h, rounded; half a pound explains it. All other lines differ by less than their rounding too.

| Part | Ours, M$/year | Printed |
|---|---|---|
| Variable cost | 74.80 | 74.79 |
| Salaries and 90 % overhead | 5.17 | 5.17 |
| Maintenance, 3 % of 168.0 M$ | 5.04 | 5.04 |
| Insurance, 0.7 % of 553.2 M$ | 3.87 | 3.87 |
| **Yearly charge of the plant** | **61.4** | **78.7** |
| Total | 150.3 | 167.5 |
| **$ per gallon** | **4.80** | **5.35** |
| $ per kg (11,638 kg/h) | 1.64 | 1.83 |

**Why 0.55 $ less.** The report's whole cash-flow table (Appendix B) was recalculated in Python. It gives 5.36 $, as printed. Taking its extra parts out one after the other:

| Taken out | $ per gallon | Effect |
|---|---|---|
| nothing | 5.36 | – |
| income tax, 35 % | 5.01 | −0.34 |
| losses at start-up | 4.94 | −0.07 |
| three years of building | 4.81 | −0.13 |
| the loan | 4.81 | +0.00 |

The rest, 0.01 $, is land and filter bags. In other words, the report charges 13.5 % of the investment each year, CHEPTA 10.6 % of the plant and 0.5 % for stocks.

## What was built

| Part | How |
|---|---|
| Utilities | for every duty the utility of the machine list, at the same steam levels; amounts from IAPWS |
| Streams | only those that cross the border. A recycle costs nothing, a purge counts once |
| Steam and power made in the plant | an income only when the user says so |
| A machine left out of the list | its steam and power still count |
| Range | plant cost and prices independent of each other |
| What matters most | 10 % on each price, labour, plant, interest, hours |
| Project file | `cost.operating` in format 15. No new number: format 15 is not released, and older versions refuse it by its number |
| Private prices | used once, never saved. The project notes only that such a file was used |
| Pumps | point 1 of [2026-12-26-06](2026-12-26-06-cost-of-a-flowsheet.md) |

**One list of prices** (`src/cost/prices.js`) serves this and, later, heat integration (proposal 0031).

## Prices a user can choose by name

Official statistics of 2025, never used unless named: electricity and natural gas for industry in the United States (EIA) and in the EU, Germany, France, the Netherlands and Romania (Eurostat), and wages in manufacturing in the EU, Germany and Romania (Eurostat).

| Example | Price | From |
|---|---|---|
| `electricity-us-2025` | 0.0851 $/kWh | EIA, Electric Power Annual, Table 2.4 |
| `gas-us-2025` | 4.57 $/GJ | EIA: 5.00 $ per 1,000 ft³, 1,037 Btu/ft³ |
| `electricity-de-2025` | 0.1927 €/kWh | Eurostat nrg_pc_205, 2 to 20 GWh a year, mean of two half-years |
| `gas-de-2025` | 0.0566 €/kWh | Eurostat nrg_pc_203, 0.1 to 1 million GJ a year |
| `wage-eu-2025` | 26.40 €/h | Eurostat lc_lci_lev, wages only |

No official statistic was looked for on steam, cooling water or chemicals. Wages in the United States: the website of the Bureau of Labor Statistics refused the automated request (403), so there is none.

## Limits

- What is not drawn is not counted: storage, more pumps, vacuum, treatment of waste.
- Income tax, land, building time, start-up, head office and sales are left out. The published plant shows the size of it: 10 % of the price.
- Labour is asked. An open rule for the number of people was not searched for.
- Steam and water count by their heat only: no losses, no make-up water, no pumping of cooling water.
- A price of another year is not moved to 2025.
- The range does not hold errors of the simulation or of the drawing.
- Maintenance is 3 % of all installed machines; the report takes it only on the process areas.

## For the maintainer to decide

> **All six accepted by the maintainer on 2026-12-27, as recommended.** Points 1, 3, 4 and 6 are as built. Points 2 (income tax and building time) and 5 (a steam price from the fuel price) are later options, not built.

1. **Interest 10 % and 30 years as the visible defaults?** Recommended: yes. Both come from one source, the NREL report. They leave tax out, so the result is on the low side; the answer says so.
2. **Income tax and building time as a later option?** Recommended: yes, small, after C6. Until then a user who wants them can type 13 % interest: its yearly charge, 13.3 % of the plant, is close to the 13.5 % of the report.
3. **90 % overhead, 3 % maintenance, 0.7 % insurance, 7,884 hours as visible defaults?** Recommended: yes, same source.
4. **No default utility price, only the named statistics?** Recommended: keep it so. For a first estimate the user names one, and the answer prints place and year.
5. **A steam price calculated from the user's fuel price?** Recommended: yes, as an option of its own later. Few people know their steam price, many know their gas price. It needs a boiler efficiency from an open source.
6. **Efficiency of a fired heater: ask, or 80 %?** Recommended: ask, as built. The NREL report's "near 80 %" is for a boiler that burns wet lignin.

## Checks

- `test/cost-operating.test.js`, 20 tests: EPA, NREL, a case by hand, the range, every kind of missing thing, the choice of utility against the machine list over a grid, the eight examples, a column with pumps, the project file, the command line, the assistant.
- `python validation/python/operating_cost.py` recalculates everything without the JavaScript, and the report's cash-flow table: its yearly sales come out at 167,647,203 $ against 167,641,133 printed.
- The cost answers without `operating` are the same as before, except pumps.
- The full test run is done by CI.

**Please check against the source:** Davis 2013, Tables 27, 29 and 30 (PDF pages 75, 77, 78); EPA, Table 2.6 (PDF page 39); the five prices above.

## Lines proposed for other documents

- **DECISIONS.md, open items:** "Operating cost: six points of 2026-12-26-10 (defaults for interest, years and shares; tax and building time later; steam from the fuel price; efficiency of fired heaters)." The seven points of 2026-12-26-06 are accepted.
- **ROADMAP.md, E3 and E4:** "Built 2026-12-27: operating cost, cost per kg, present value and payback in the library, the command line and for assistants. The screen comes with C6."
- **docs/README.md:** "decisions/2026-12-26-10-operating-cost.md: the cost of running a plant and of a kg of its product, with a published plant recalculated."
- **ARCHITECTURE.md, `src/cost/`:** "`operating.js` (running cost and cost per kg), `operating-settings.js`, `utilities.js` (which utility each duty needs), `prices.js` (the one list of prices), `economics.js` (EPA's formulas), `operating-report.js` (text, CSV)."
- **Release notes:** "New: the cost of running a plant and of a kilogram of product, `chepta cost --operating`."
