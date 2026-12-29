# 2026-12-27-05: what complete, published process studies teach

Branch `claude/skill-cost-estimation`. Eleven open studies were read. No price and no program changes here. Numbers with source, page
and table: `validation/data/cost/process-studies.json`. The method went into the [cost skill](../../ai/skills/estimating-process-cost/SKILL.md),
the figures by topic into its [card](../../ai/skills/estimating-process-cost/cards/complete-process.md).

**Accepted by the maintainer, 2026-12-29:** all three points at the end. Built in [2026-12-29-01](2026-12-29-01-complete-process.md); the factors in the tables below are those before that change.

## Findings

1. **CHEPTA's way by type of machine agrees with other estimators:** +7, +11 and +22 % on the three plants with a machine list.
2. **The one factor for a new site is too high in all eleven cases,** by 31 to 227 %. For an existing site, the program's default, 5 of 11 are
   within ±30 %, and the misses are all too high.
3. **What stands beside the process holds 9 to 54 % of the capital:** boiler, cooling tower, waste water, power supply, control. CHEPTA counts
   only what is drawn or added. To compress the CO₂ of an ammonia plant, the electrical part costs as much as the compressor.
4. **CHEPTA has no place for the owner's costs** (22 to 29 % on top of the plant, 3 to 7 % of the price) **or for catalyst and cell stacks that are replaced**
   (5 % of the price).
5. **A first plant is another case.** In the one study that calculates it, the investment is 2.2 to 2.3 times that of a later plant and
   the price 57 to 90 % higher. All the others print the later, cheaper plant.

## The rule for the comparison, written before it was calculated

**Question.** From the purchased equipment that a study prints, how close do CHEPTA's two accepted ways (COST_METHOD, section 11) come to the plant cost that the study prints?

| Point | Rule |
|---|---|
| Cases | every plant of the new studies that prints purchased equipment and plant cost: ten plants and one plant area. Two plants print only one factor; their purchased cost is plant / factor |
| Compared with | the plant with engineering and contingency, without land, working capital, owner's costs and interest during building |
| Way 1, by type | Σ (purchased × factor of the type) × 1.175 × 1.60. Only where the study prints single machines: three plants. Kinds without a row take the row that the program takes ("package", "boiler", "turbine") |
| Way 2, one factor | purchased × 1.10 × G. The kind of plant is fixed in the file: solids and fluids for biomass, fluids for gas |
| Site | "new site" is the main result, because all studies assume a new plant. "Existing site", the program's default, is shown beside it |
| Good | within ±30 % of the printed plant |
| Report | every case, misses included. Also way 2 without the 1.10, as proposed in section 11 |
| After the test | no factor is changed |

I had seen the printed totals and factors when I wrote this, because I had to read the tables first. No CHEPTA result had been calculated. The studies' plants are estimates, not built plants: this tests whether CHEPTA agrees with other estimators, not whether it is right.

## The result

| Case | Plant / purchased, printed | By type | One factor, new site | One factor, existing site | The same without 1.10 |
|---|---|---|---|---|---|
| Ethanol from wood gas (Dutta) | 3.27 | +22 % | +45 % | +8 % | −2 % |
| Fuels from stover, hot gasifier (Swanson) | 3.62 | +11 % | +31 % | −3 % | −12 % |
| Fuels from stover, cooler gasifier (Swanson) | 3.60 | +7 % | +32 % | −2 % | −11 % |
| Ethanol from corn (McAloon) | 2.75 | – | +72 % | +28 % | +16 % |
| Ethanol from stover (McAloon) | 2.75 | – | +72 % | +28 % | +16 % |
| Methanol from natural gas (NETL) | 1.68 | – | +227 % | +155 % | +132 % |
| Hydrogen from natural gas (NETL) | 2.61 | – | +111 % | +64 % | +50 % |
| Gas-fired power with CO₂ capture (NETL) | 2.62 | – | +110 % | +64 % | +49 % |
| CO₂ of an ammonia plant (NETL) | 2.67 | – | +106 % | +61 % | +46 % |
| CO₂ capture at a cement plant (NETL) | 3.21 | – | +72 % | +34 % | +22 % |
| Dewatering of algae (Davis 2016) | 1.98 | – | +139 % | +78 % | +62 % |
| **Within ±30 %** | | **3 of 3** | **0 of 11** | **5 of 11** | **6 of 11** |

**How to read it.**

- **Methanol and algae are unfair to the factor:** their "purchased" machines are partly already erected, or complete packages. Without them it is still 0 of 9 for a new site.
- **The way by type is not a fully independent test.** Its factors come from the same laboratory as Dutta's. Swanson's come from a textbook.
- **These are estimates.** The 92 real plants behind section 11 fit a factor of 3.9 better than 5.0. So the "existing site" factor has support from real plants, the new-site one from neither.
- The rule was not changed after the result.

## The studies side by side

The steps from machine to plant, people, running cost, what stands beside the process and what decided the price are in the
[card](../../ai/skills/estimating-process-cost/cards/complete-process.md). The financing:

| Study | Return on own money | Years | Loan | Income tax | Written off over | Building | Start-up | Hours a year |
|---|---|---|---|---|---|---|---|---|
| Dutta 2011 | 10 % | 30 | 60 % at 8 % | 35 % | 7 years | 3 years | 3 months | 8,410 |
| Swanson 2010 | 10 % | 20 | none | 39 % | 7 | 2.5 | 6 months | 7,446 |
| Jones 2013 | 10 % | 30 | 60 % at 8 % | 35 % | 7 | 3 | 6 months | 7,884 |
| Davis 2016 | 10 % | 30 | 60 % at 8 % | 35 % | 7 | 3 | 6 months | 7,920 |
| McAloon 2000 | none: written off over 10 years | – | – | – | – | – | – | 7,920 |
| NETL methanol 2014 | 20 %, with inflation | 30 | 50 % at 8 % | 38 % | 20 | 5 | – | 90 % |
| NETL hydrogen 2022 | 3.1 %, without inflation | – | 38 % at 5.15 % | – | – | 3 | – | 7,884 |
| NETL CO₂, ammonia 2022 | 1.5 % | 30 | 54 % at 5.15 % | – | – | 1 | – | 85 % |
| INL 2022 | 10 %, without inflation | 20 | 60 % at 3.7 % | 21 + 6 % | 20 | 1 | 12 months | – |
| Humbird 2021 | 15 % of the capital a year | – | – | – | – | – | – | – |

"–": not looked up or not printed on the pages read. Prices per kg from two laboratories cannot be compared before the return is made equal.

**Utilities.** NREL and PNNL build boiler, turbine and cooling tower and buy the rest. McAloon's corn plant buys steam (4.50 $ per 1,000 lb, 1999) and cooling water. NETL buys power
and builds the cooling tower. **People:** no general rule by number of process steps was found. INL prints one by size: people grow with capacity to the power 0.25.

**What a beginner would not expect**

| Assumption | Effect |
|---|---|
| installation factor of the compressors, 1.2 or 3.0 | +17 % on the price (Swanson) |
| plastic lining of the ponds instead of clay | 126 of 491 $ per ton (Davis 2016) |
| loan guarantee | methanol 1.03 instead of 1.14 $ per gallon (NETL) |
| loan or own money at the same 10 % | only −2 to +3 % (Dutta) |
| "3 % maintenance", of the plant or of the machines | 4 % of the price (Dutta) |

**How the authors check themselves.** Stated accuracy of the investment: −10/+30 % (Dutta), ±25 % (Davis 2016), −15/+30 % (NETL methanol), −15/+25 % (reforming), −25/+50 % (coal gasification).
NETL says that site, labour and first use of new units are not in these ranges. Dutta quotes three fuels already on the market where such models were 1, 13 and 19 % off,
and adds that their authors could compare with real plants and adjust. NETL compares its methanol with a producer's price.

**Slips found in the studies**

| Study | Slip |
|---|---|
| Jones 2013 | investment 665 million $ in Table 16, 700 in Table 19; price 3.39 and 3.35 |
| Jones 2013 | +40 % on the whole investment gives +5.0 % on the price, +40 % on one unit gives +8.8 %: both cannot be right |
| Swanson 2010 | a drum carries the price of the compressor in the line above; a reboiler is missing in a subtotal |
| NETL CO₂ 2022 | the cement case costs 424.9 million $ in the text and 414.0 in the table |
| NETL methanol 2014 | table head says dollars of 2007, text and results say 2011 |

## What CHEPTA misses

Checked in `src/cost` and with `chepta cost examples/flowsheet-recycle.chepta.json --operating-settings ...` on 2026-12-29. Ranked by effect on the price per kg.

| # | What the studies count | In CHEPTA? | Effect in the studies | To build | Recommendation |
|---|---|---|---|---|---|
| 1 | Boiler, cooling tower, waste water, power supply, control, storage | only if drawn or added; the answer says that storage and buildings are missing, not these | 9 to 54 % of the capital | a checklist with each estimate: drawn, bought, or left out. Later: size of boiler and cooling tower from the sum of the utilities | **checklist now**, sizes later |
| 2 | Changes of realistic size, with plant size and yield | every input by 10 %; no plant size, no yield | plant size up to +39 %, return +36 % | low and high for the plant, the interest and the plant size | **now**, small |
| 3 | First plant against a later one | no word about it | price +57 to +90 % | one sentence in the answer; a choice with a factor later, from more than one study | **sentence now**, factor later |
| 4 | Income tax, building time, start-up | being built on `claude/cost-tax-building-time` | tax 6 to 12 % | – | in work |
| 5 | Owner's costs | no; only 5 % for stocks | 3 to 7 % | one share of the plant, visible, 0 until chosen | **now**, small |
| 6 | Catalyst, membranes, stacks: first fill and replacement | no field | about 5 % | a line of its own: name, price, life in years | **now**, small |
| 7 | Prices rising and interest while building | interest perhaps with 4 | 1 to 6 % | with 4 | later |
| 8 | Extra contingency for a new kind of unit | no | 17 to 18 % of that unit | a share per machine | later |
| 9 | Number of people | asked from the user | 5 to 16 places in a shift | show the card's table beside the question | later, small |
| 10 | Learning from unit to unit, seasons | no | small or special | – | no |

**Too simple or doubtful in CHEPTA today**

- **The one factor for a new site** (5.0 × 1.10 for fluids): no support in these studies nor in the 92 real plants.
- **Maintenance is 3 % of the installed machines.** Dutta and Jones take 3 % of the whole plant. Both exist; the answer should say of what.
- **Insurance and local tax 0.7 %** is NREL's. NETL and INL take 2 %.
- **"Every stream, utility and machine of the drawing has a price"** is true but sounds complete. It should name what is usually missing (point 1).

## For the maintainer to decide

1. **Quote the plant by type of machine, and show the one factor only as a check?** Recommended: yes.
2. **Drop the 1.10 and mark the new-site factor "not supported"?** Recommended: yes. Section 11 already proposes to drop the 1.10.
3. **Build points 1, 2, 3, 5 and 6 of the list next, as one task?** Recommended: yes, after the work on tax is merged.

## Limits

- Most equipment prices in these studies come from a cost program or old quotes. They are not price records.
- Three studies print no usable purchased cost (Jones, INL, Humbird) and are not in the comparison.
- The sorting of machines into types is ours. Swanson prints no materials: carbon steel was taken.
- No polymer plant with US authors and a full machine list was found in one search. Solid products are algae and cell mass.
- NREL's own website refused the download (gateway error); its reports came from OSTI. Wiley's page asked for a browser check, so Humbird was read at Europe PMC.

**Please check against the source:** Dutta Table 28 (PDF page 63), Swanson Table 17 (page 53), NETL hydrogen Exhibits 3-13 and 3-14 (pages 92 and 93), and the two charts read from pictures: Dutta
Figure 16 (page 68), Jones Figure 10 (page 39).

## Checks

- `python validation/python/process_studies.py --write` calculates the comparison and the effects; `test/cost-records.test.js` recalculates it from the program's factors.
- The typed figures were searched again on their PDF pages by a script: 227 of 277 were found as printed. The other 50 are chart readings (checked in the picture), sums, or shares written in words.
