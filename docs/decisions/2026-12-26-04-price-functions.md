# 2026-12-26-04: the price of a machine and of a plant, built in JavaScript

Branch `claude/cost-prices-c4a`. New: `src/cost/`, `src/data/cost.json`, tests, [docs/models/cost.md](../models/cost.md). No new price, formula or coefficient. Not yet in the command line, the assistant interface or the screen.

## In short

- CHEPTA can now price a list of machines: price, label, range, what the range rests on, what is included. Outside its limits a rule gives no price and names the limit.
- **It gives the same as the accepted Python tables** for the 131 machines of the five plants: same labels, prices, ranges and totals. Three machines differ, by 0.9 % at most; the reasons are below.
- Your own price wins. Your own price file works as you described it. Turton's textbook stands beside, never in a total.
- Building it showed **seven places where the accepted rules disagree or stay silent.** They are listed for you below, with what was built.

| Plant | Tested | Provisional | Rough | **Total, M$** | Range, M$ | Python total |
|---|---|---|---|---|---|---|
| **Methanol, usual reactors (main number)** | 4.9 | 139.7 | 10.6 | **155** | 108 to 203 | 155 |
| Methanol, reactors as drawn | 4.9 | 425.3 | 10.6 | **441** | 248 to 634 | 441 |
| Ethyl acetate | 1.8 | 6.7 | 0.9 | **9.4** | 5.8 to 13.0 | 9.4 |
| Butyl acetate | 1.3 | 13.8 | 0.6 | **15.7** | 7.5 to 23.9 | 15.7 |
| Ethylene glycol | 0.2 | 9.2 | 1.8 | **11.1** | 7.6 to 14.6 | 11.1 |
| Benzene (HDA) | 0.15 | 6.1 | 1.5 | **7.7** | 5.3 to 10.5 | 7.7 |

M$ of 2025, equipment only, not installed.

**New: the installed plants,** by the two accepted routes of section 11:

| Plant | By type of equipment, M$ | By one factor, M$ | Apart |
|---|---|---|---|
| Methanol, usual reactors | 553 | 666 | 20 % |
| Ethyl acetate | 40 | 40 | 1 % |
| Butyl acetate | 70 | 67 | 4 % |
| Ethylene glycol | 51 | 48 | 7 % |
| Benzene (HDA) | 26 | 33 | 26 % |

The first route needs factors that section 11 does not have (point 3 below).

## Equipment that is not simulated

Added after the coordinator's message of 2026-12-26: conveyors, presses and the like arrive as kind "other" with `item_kind` and are priced by the accepted rules of sections 18 and 19.

| Label | Kinds |
|---|---|
| tested | belt conveyor, belt filter press, plate filter press (list prices), chiller, plant air compressor to 60 kW |
| provisional | solid-fuel boiler, dryer, centrifuge, thickener; crushers and screening plants (list prices, no test) |
| rough, one real price each | hammer mill, grinder, pellet mill, crystallizer, vacuum and pressure filter, scrubber |

- One price without a test gets ÷ 2.5 to × 2.5, also the crushers that are "provisional". Section 18 says −40/+60 % for them, which would be narrower than for tested machines.
- Their size exponents are those of Harris (0.8 for solids equipment, 0.6 for packages), because one price gives none.
- A price of yours marked "installed" takes no installation factor.

## The differences from Python

| What | How much | Why |
|---|---|---|
| Benzene reactor | price −0.9 %, plant −0.06 % | Python gives this vessel two shapes: five diameters long in the formula, three in the weight. JavaScript takes one |
| Two vacuum columns of the glycol plant | −0.003 % | Python writes the stress of steel as 137.9 MPa in this one rule, 137.895 elsewhere |
| Range of the glycol plant | 0.04 % | Python counts one of the pumps apart from the other pumps |

**Not calculated in JavaScript:** seven items have no kind in the common format, or no rule: extractor, three evaporators, membrane, gas pretreatment, ejectors. The test passes Python's figure on for them (1.6 M$ of 199). Four items of
the methanol plant (packed column, heater, blower, recycle compressor) are the middle of our figure and the paper's own cost; the test passes the paper's cost on.

## What we found while building

- **Prices jump where one rule ends and the next begins:**

| Where | Just below | Just above |
|---|---|---|
| Motor, 37 kW | 6,800 $ | 4,300 $: a larger motor is cheaper |
| Process gas compressor, 500 kW | 0.94 M$, rough | 2.7 M$, provisional |
| Process gas compressor, 3 MW | 6.0 M$, without motor | 8.6 M$, with motor |
| Pump of 50 m³/h, 7 bar | 11,800 $ | 22,500 $ |
| Condenser under vacuum, 2,000 m² | 1.8 M$, rough | 2.4 M$, provisional |

- **1,000 m² of exchanger cost less at 17 bar than at 5 bar** (441,000 against 455,000 $): above 16 bar the rule allows shells of 1,000 m², below it only 400.
- **Exchangers, condensers and reboilers rest on one rule, but their errors are counted as independent.** Counted as one kind, the ranges grow by one percentage point at most.
- Python gives exchangers the absolute pressure as the design pressure. With the pressure above atmosphere the plants get 0.05 % cheaper at most.
- By production the drawn methanol reactors hold 19 times the usual volume; decision 2026-12-25-16 says about 15, from the gas flow. Both are right.

## Not built

- Proposed, not accepted parts of section 11: full factor only on the ordinary wall, 17.5 % only on process areas, no 10 % for delivery.
- Screw conveyors: one price in decision 2026-12-25-03, no rule in COST_METHOD.md. They come out as missing.
- The CO₂ compressor formula for 245 to 345 bar (section 8): it has no label under the present rules. Such machines are refused.
- The US Department of Energy's compressor formula (section 20): real prices cover the same sizes.
- Price levels of Ukraine, Poland, Czechia and Western Europe, another shop rate, results in euros or in another year.

## For the maintainer to decide

**Decided by the maintainer, 2026-12-26** (built in [2026-12-26-06](2026-12-26-06-cost-of-a-flowsheet.md)):

- Points 1, 2, 3 and 5: as recommended.
- **Point 4: differently.** Exchangers under vacuum, small kettles, carbon steel tanks, and stainless stirred tanks of 0.7 to 45 m³ get a rough estimate with a wide range. It is counted in the total and marked rough.
  For these tanks this replaces "never in a total" of [2026-12-25-09](2026-12-25-09-tanks-with-mixers.md). Special alloys and membranes still need the user's own price.
- The user's own price file: as built.

1. **Where the texts disagree, is this choice right?** Recommended: yes to all.

| Question | One text | The other | Built |
|---|---|---|---|
| Large compressors start at | 3 MW (section 29) | 5 MW (Python) | 3 MW |
| Stirred tanks start at | 45 m³ (section 22, text) | 48 m³ (its table) | 45 m³ |
| Narrowest tray column | 0.6 m (section 25) | 0.57 m (Python) | 0.57 m; one column of the benzene plant is 0.59 m wide |
| Feed pumps start at 7 bar | above atmosphere (the prices) | absolute (Python) | above atmosphere |
| Least range of an installed plant | −22/+28 % (section 11) | −25/+35 % (proposal, section 4) | −22/+28 %, only reached with exact prices |
| Range of a kind with one real price | −40/+60 % (section 18) | ÷ 2.5 to × 2.5 (section 29) | ÷ 2.5 to × 2.5 |
| How far beyond the real sizes | twice the largest (section 5) | blower of the methanol plant: 4.3 times | blowers to 60,000 m³/h, rough |

2. **Limits that stand nowhere, chosen by us. Accept?** Recommended: yes.

| Rule | Limit |
|---|---|
| Drums and reactor vessels, rough | to 70 bar, the highest in the five plants |
| Small process gas compressors, rough | 50 to 500 kW |
| Compressor that raises the pressure by less than 20 % | rough, because it is a circulator |
| Blowers | pressure rise to 0.8 bar |
| Exchangers below 6 m², rough | from 0.25 m² |
| Kettles, "low pressure" | to 16 bar |
| Reactor "far from the usual size" | more than 3 times or less than a third, as in the list of machines (2026-12-26-05) |
| Reactors with tubes | at least 0.47 of a shell 4.8 m wide, the smallest reactor behind the rule |
| Pumps below 1 kW | priced as 1 kW, as in Python, and the answer says so |

3. **Installation factors for kinds that section 11 does not name. Accept the nearest one?** Recommended: yes; the answer names these machines each time.

| Kind | Factor taken |
|---|---|
| Reactor with tubes | exchanger, 2.1 |
| Blower, motor | compressor, 1.6 |
| Turbine, fired heater, membrane, other | turbogenerator, boiler, package: 1.8 |

4. **These common machines get no price today. Leave it so?** Recommended: yes, with your own price as the way out.
   - carbon steel storage tanks (the textbook value is shown beside)
   - exchangers under vacuum, except condensers from 500 m² and kettles from 700 m²; kettles below 700 m²
   - stirred tanks in carbon steel, under pressure, or below 45 m³
   - everything in special alloys
5. **Smooth the jump of the motor price at 37 kW?** Recommended: not now. It is inside the range, and smoothing would be a new rule.

## Fields added to the common format

All optional: `serves` (the other worker's `drives` is read too), `size.train_kW`, `size.gas` for turbines, `size.density_kg_m3`, `size.tubes`, `size.tube_od_m`, `size.tube_wall_m`, `size.tube_length_m`, `size.methanol_t_day`, `size.coil`, `size.jacket`, `built_on_site`, `phase`, `other_figures`,
`name`, `size.value` and `size.unit` (kind "other"), `own_includes`, and `part: "reboiler"` for a heat exchanger that boils a column's bottom. Their meaning: [docs/models/cost.md](../models/cost.md).

Our reading of the format: `pressure_bar`, `p_shell_bar` and `p_tube_bar` are above atmosphere; the area of a reactor with tubes is the inside of the tubes.

**Beside the other half** (pull request 346): one test list of its cost items was priced with a copy of both branches; its flowsheet lists were not. Kinds, units, pressures and the inside area agree. For the pull request that joins them: its turbine is an expander without generator, our
price is for a steam turbine with generator; its list refuses size fields it does not know, among them the optional ones above. One of them matters: without `size.methanol_t_day` the methanol plant shows the drawn reactors, not the usual ones.

## Checks

- `node --test test/cost-price.test.js test/cost-plant.test.js test/cost-own-prices.test.js`: 47 tests, under a second. The 131 machines, 47 other sizes against Python, the worked examples of COST_METHOD.md by hand, 44 limits from both sides, the price file with more than 20 kinds of error.
- `python validation/python/cost_data.py` and `cost_fixtures.py` fail when the shipped numbers differ from the records.
- `python validation/python/make_sources.py --check` fails, also on `main` without this change: it cannot read the citation of the Bechtel study. Not touched here.
- All prices in the examples and tests of the price file are invented.

## Lines proposed for the shared documents

Both workers would change the same lines, so they are only written here.

**docs/COST_METHOD.md**, first lines: replace "Nothing on this page is built into CHEPTA yet." by "The accepted rules are built in `src/cost/` (decision 2026-12-26-04); section 16 says which."

**docs/COST_METHOD.md, section 16:**

| Part | State |
|---|---|
| Steps 3 to 8 | built for pumps, blowers, plant air and piston compressors, steam turbines, with the ±60 % range; the formula of step 8 is not built |
| Section 9, weights | built, only as a part of other rules |
| Section 10, built-up exchanger | built, US shop rate only |
| Section 11, from the item to the plant | both accepted routes built; the proposed changes not |
| Section 17, published formulas | built: stainless pumps, stainless tanks; the others as second opinion |
| Section 18 | built |
| Section 19 | built, without the US Department of Energy's formula |
| Section 22, tanks with mixers | built from 45 m³ |
| Section 25, tray columns | built |
| Section 29, large items and plant totals | built |
| Section 30, motors | built |

**docs/DECISIONS.md**, open items: "Price functions (2026-12-26-04): five points for the maintainer. Next: join them with the list of machines from a flowsheet, then command line, assistant interface and screen."

**ROADMAP.md**, E2: "Price functions for one machine and a plant built (`src/cost/`); not yet connected to the flowsheet."

**Proposal 0032**, status: "Step C4a, price functions, built (decision 2026-12-26-04)."

**docs/README.md**, after the row of `models/sizing.md`: "[models/cost.md](models/cost.md) | The price of a machine and of a plant from the sizes, the labels and limits, the user's own price file".
