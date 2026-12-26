# 2026-12-26-02: all five plants above 80 %, prices from customs records, and what our prices are compared with

Branch `claude/cost-rough-items`. Records, scripts, tests and documents; nothing in the engine or the interface.

## In short

- The maintainer accepted points 1 and 2 of [2026-12-26-01](2026-12-26-01-rough-items.md) on 2026-12-26 and postponed point 3, the plan for CHEPTA, until ethylene glycol and benzene are finished. This is that step.
- **Ethylene glycol goes from 79 to 84 %, benzene from 75 to 81 %.** All five plants are then above the aim of 80 %. Benzene needs the new rule for motors to be accepted; without it, it stands at 79 %.
- **New source: customs records.** Every shipment from the EU is declared with its value and its weight. That is money really paid. It gives a price for motors, and a check for heat exchangers and columns.
- **The check found a weak spot:** our heat exchangers of carbon steel at 70 bar cost about half as much per kg as the average heat exchanger shipped to the US.

| Plant | Tested | Provisional | New rule, to decide | Rough | **Total, M$** | Range, M$ | Range, % of the total | Priced share, before → now |
|---|---|---|---|---|---|---|---|---|
| **Methanol, reactors of the usual size (main number)** | 4.9 | 139.7 | 0.1 | 10.6 | **155** | 108 to 203 | 70 to 131 | 93 → 93 % |
| Methanol, reactors as drawn in the paper | 4.9 | 425.2 | 0.1 | 10.6 | **441** | 248 to 634 | 56 to 144 | 98 → 98 % |
| Ethyl acetate | 1.8 | 6.7 | 0 | 0.9 | **9.4** | 5.8 to 13.0 | 62 to 139 | 91 → 91 % |
| Butyl acetate | 1.3 | 13.8 | 0 | 0.6 | **15.7** | 7.5 to 23.9 | 48 to 152 | 96 → 96 % |
| Ethylene glycol | 0.2 | 9.2 | 0 | 1.8 | **11.1** | 7.6 to 14.6 | 69 to 132 | 79 → 84 % |
| Benzene (HDA) | 0.2 | 5.9 | 0.2 | 1.5 | **7.7** | 5.3 to 10.5 | 68 to 135 | 75 → 81 % |

M$ of 2025, equipment only, not installed.

## What our prices are compared with

A test is always the same: we calculate the price of a machine whose price somebody else printed, and look how far apart the two are. The difference is what the other price is. From best to weakest:

1. **Paid:** a purchase order, a public contract, a customs declaration.
2. **Offered:** a maker's quote or bid to a buyer.
3. **Estimated by an engineering company:** a figure in a design study. Such companies know real orders, but nobody paid this sum.

All five plants together cost 199 M$ (methanol with usual reactors). Behind that money stands:

| Kind of equipment | M$ | Compared with | How many, inside ± 60 % | Class |
|---|---|---|---|---|
| Steam turbine with generator | 13.8 | makers' quotes in three US reports | 3 of 3 | offered |
| Ordinary heat exchangers, to 16 bar | 8.1 | the US level: records of engineering contractors in two US reports; the method: signed public contracts in Ukraine, with Ukrainian wages | 4 of 5; 29 of 33 | paid (Ukraine) |
| Gas compressor, 1.1 MW | 3.6 | makers' quotes in US reports | 3 of 3 | offered |
| Large vacuum condenser | 2.6 | quotes of three US makers, one project of 1979 | 6 of 6 | offered |
| Pumps | 1.0 | averages of makers' quotes collected by the US environment agency; prices in reports of a US national laboratory | 26 of 26; 34 of 35; 9 of 9 | offered |
| Large stirred tank | 0.7 | prices of tank and mixer in two US reports, ten from one of them; most are quotes | 11 of 11 | offered |
| Motors (new) | 0.2 | purchase orders of Delaware and Austin, Texas; customs records | 24 of 24 | paid |
| **Together: paid or offered** | **30** | | | **15 %** |
| Large process compressors with motor | **67** | three bids, two makers' quotes, one estimate | 6 of 6 | mostly offered, **34 %** |
| Large and high-pressure heat exchangers | 30.1 | estimates of contractors and of a cost program | 10 of 12; 5 of 5 | estimated |
| Reactors with many tubes, usual size | 27.4 | two US design reports, one maker's figure | 5 of 6 | estimated |
| Tray columns | 19.7 | figures of engineering companies; makers' quotes | 13 of 15; 2 of 3 | estimated |
| Fired heaters | 6.8 | figures of five reports, one maker's letter, quotes | 6 of 6; 4 of 5 | estimated |
| Wide vacuum columns | 3.1 | figures of five reports, some quotes | 5 of 6 | estimated |
| **Together: mostly estimated** | **87** | | | **44 %** |
| No good comparison: drums, packed column, small compressors, membrane and others | **15** | nothing, or the paper's own number | – | rough, **8 %** |

So about half of the money rests on paid or offered prices, and just under half on estimates of engineering companies. That second half is as good as those companies, not better. "Paid" alone is rare: motors, and the exchangers in Ukraine.

## The new rule: motors

> price = weight of a standard motor of that power (catalogue) × middle price per kg of motors shipped from the EU to the US

| Power | $ per kg | Shipments to the US, 2023 to 2025 | Inside ± 60 %, each country judged by the others |
|---|---|---|---|
| 3 to 7.5 kW | 24.5 | 438 | 254 |
| 7.5 to 37 kW | 20.9 | 515 | 314 |
| 37 to 75 kW | 13.2 | 212 | 164 |
| 75 to 375 kW | 11.4 | 94 | 65 |
| 375 to 750 kW | 20.4 | 96 | 84 |
| above 750 kW | 24.8 | 78 | 72 |

- **Test on real orders:** 24 of 24 purchase orders of two US public buyers, 4 to 186 kW, calculated / paid 0.74 to 2.47. None of them was used to set the rule. An older route reached 6 of 10.
- **Above 186 kW there is no order,** only the shipments themselves: 156 of 174 inside.
- From 75 kW up only shipments of one to five motors count, and only motors with half to twice the weight of the catalogue. With one to twenty motors, or no limit, the motor of 1,187 kW stays between 141,000 and 143,000 $.
- **Limits:** 3 to 1,700 kW, standard cast iron motors. The value is at the EU border: no freight, duty or dealer. A buyer who takes one motor from a dealer pays more.
- **Benzene, motor of 1,187 kW:** 5,752 kg × 24.8 = **143,000 $**, before 364,000. **Methanol, 602 kW:** 67,000 $, before 239,000. **Benzene, 63 kW:** 6,500 $, before 115,000.

## Two more changes

- **Pump P-100 of the glycol plant, 35 bar:** it counted as outside the test "to 34 bar". The paper's 35 bar are absolute, 34 bar above the air, and the tested pumps reach 34.5. So it gets the accepted price of feed pumps: 0.20 M$ for two, before 0.28. This is a correction, not a new rule.
- **The two glycol condensers under vacuum, 559 and 652 m²:** a second figure from weight and customs price stands beside the quotes. 0.68 and 0.34 M$ for the first, 0.79 and 0.40 for the second. The two agree within ± 60 % of their middle. **They stay rough,** 0.48 and 0.57 M$: the customs price fails on the quotes of vacuum condensers (1 of 6).

## Heat exchangers and columns beside the customs

A check, no rule: 501 lines of heat exchangers shipped to the US, from 2 t up, and all columns shipped by EU countries. Price per kg, ours / customs:

| What | Ours / customs |
|---|---|
| Heat exchangers to 35 bar | 0.65 to 0.89 |
| **Heat exchangers of carbon steel at 70 bar, methanol, 25 M$** | **0.46 to 0.57** |
| Condensers under vacuum | 1.4 to 2.0 |
| Stainless tray columns above 5 t | 1.6 to 2.3 |
| Carbon steel tray columns | 0.5 to 0.8 |

- Shipments mix carbon steel with stainless steel and titanium. So carbon steel should lie below the middle and stainless steel above it, and it does. How far, nobody can say from these records.
- **The large exchangers of the methanol plant may be too cheap,** by up to a factor of two. They passed their test on estimates of engineering companies (10 of 12), not on paid prices.
- One finishing column of 4 t costs 4.7 times the customs middle. Below 5 t that class holds mostly small stills, so this says little.
- The customs price of heat exchangers against real US quotes: 7 of 10 ordinary ones inside, 0 of 6 near 3,000 psig, 1 of 3 kettles. One short of passing, so it sets no price.

## For the maintainer to decide

**Accepted by the maintainer on 2026-12-26: points 1 and 3.** The rule for motors is a provisional price; web shops may be used as a comparison. Point 2 was not answered: no plan is written until it is.

1. **Accept the rule for motors, 3 to 1,700 kW, as a provisional price?** Recommended: yes.
2. **Now the short plan for the cost method in CHEPTA?** Recommended: yes. All five plants are above 80 % then. The search for paid prices of large exchangers, columns and compressors can go on beside it.
3. **May prices of US web shops be used, only as a comparison?** Our data rules refuse them today, and nothing from a shop is recorded or used here. Some shops print price, power and weight of large motors openly. Recommended: yes for motors, pumps and similar catalogue goods, a few single prices, never to set a level.

## Checks

- `python validation/python/customs_prices.py` prints every test, `customs_prices_check.py` repeats them with the rules written again; `rough_estimates.py --write --tables`, `rough_estimates_check.py`; `test/customs-prices.test.js`, `test/rough-estimates.test.js`.
- `validation/data/cost/customs-shipments.json`: [Eurostat](https://ec.europa.eu/eurostat/api/comext/dissemination/statistics/1.0/data/ds-045409), DS-045409, months of 2023 to 2025, twenty exporting EU countries, value, weight and number; and 35 motor weights from two catalogues of one maker
  ([low voltage](https://library.e.abb.com/public/28e5206d6766e183c1257b130056f4f6/Catalog_process%20performance%20motors_EN_04_2010_lowres.pdf), [high voltage](https://elexim.net/elektrotechnika/wp-content/uploads/sites/5/2019/05/ABB_General_purpose_motors_catalog_LR.pdf)).
- Our own choices: shipments of one to five motors, half to twice the weight, 60 kg per m² of tray.
