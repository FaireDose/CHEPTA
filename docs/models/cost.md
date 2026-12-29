# The price of a machine and of a plant

From a list of machines with their sizes to a price for each and a total ([proposal 0032](../../proposals/0032-cost-estimation.md); decision
[2026-12-26-04](../decisions/2026-12-26-04-price-functions.md)). How the prices are found and how far off they are: [COST_METHOD.md](../COST_METHOD.md). Code: `src/cost/`.

**What a price is here:** an estimate calculated from the size, in US dollars of 2025, at the US price level, for the machine at the factory gate, not installed.

```js
import { priceMachine } from "./src/cost/price.js";          // one machine
import { pricePlant } from "./src/cost/plant.js";            // a list of machines
import { readOwnPrices } from "./src/cost/own-prices.js";    // the user's own price file
```

For a whole flowsheet use `costFlowsheet`, the command `chepta cost` or the request `cost_flowsheet` ([COST_USE.md](../COST_USE.md)). On the screen: the Cost tab of the flowsheet, with the parts The machines (`src/ui/cost-view.js`) and Running the plant (`src/ui/cost-running.js`).

## The answer of costFlowsheet

```js
const cost = CHEPTA.costFlowsheet(project, result, { own_prices, use_own_prices: ["E-101"] });
CHEPTA.costText(cost); CHEPTA.costCsv(cost); CHEPTA.costSummary(cost);      // a table, a CSV file, the short form
const kept = CHEPTA.saveCost(project, cost.cost_section);                   // the project with these settings, format 15
```

`result` is the answer of `solveFlowsheet`. Everything a table needs is in the answer:

| Field | Holds |
|---|---|
| `currency`, `year`, `price_level`, `basis`, `phase` | what every price means |
| `machines` | one entry for each machine, in the order of the flowsheet; see below |
| `missing` | `{ id, block, part, kind, name, status, reason, give: { fields, text } }` for each machine without a price |
| `no_machine` | `{ block, type, reason }`: mixers, valves, machines left out |
| `total` | `{ price, range, range_share, at_least, text, range_text }` |
| `labels` | for tested, provisional, rough and user: `{ machines, price, share }`; the same as `parts` and `share` |
| `installed` | `{ by_type, check, apart, range_share, estimate, remarks }`; `by_type` is the plant cost and looks like `total`; `check` is `{ price, text, against_main }`, one factor for the whole plant, without a range. null without a price |
| `first_plant` | `{ text, source }`: the estimate is for a proven kind of plant |
| `beside` | `{ items: [{ id, name, state, how, yours, found }], left_out, open, text, share }`: what stands beside the process |
| `largest` | ids of the five most expensive machines |
| `reactors`, `as_drawn` | "usual" or "as drawn" when methanol reactors are far from the usual size; the other total with its parts |
| `warnings` | `{ code, id, message }`, with `references` where a record stands behind it |
| `operating` | only when asked for: the cost of running the plant, below |
| `cost_section` | what to save in the project; null when nothing was set |
| `sources` | citation and link of every source id |

**A machine:** `id`, `block`, `part`, `kind`, `name`, `service`, `simulated`, `size`, `size_text`, `pressure_text`, `pressure_bar`, `vacuum`, `material`, `material_assumed`, `number`, `spare`, `units`, `assumptions`, then

| Field | Holds |
|---|---|
| `status` | "priced", "inside", "missing" or "refused" |
| `price_each`, `price`, `range`, `range_share`, `label`, `range_rests_on`, `includes`, `index` | as in the table below; `price` is for all units |
| `in_total` | `{ price, range, share }`: what is counted. For methanol reactors of the usual size it differs from `price` |
| `installed` | `{ factor, type, note, price }` |
| `second_opinion` | the textbook beside it, for one unit |
| `own_file` | the price in your file: `{ price_each, includes, rows, remarks }`, `rows` only as numbers; or `{ price_each: null, reason }` |
| `estimate` | CHEPTA's own figure, when your price is used |
| `reason`, `limit`, `give` | without a price: why, and what to do |
| `pressure_text` | the design pressure in words, ready to show; see below |
| `size_label`, `size_factor` | "rough" and [0.5, 2] where the rule behind the size did not pass its test (hydrogen-rich gas); `range` already holds it |
| `references` | the project's records behind the assumptions: decisions, sections of COST_METHOD.md, files |
| `remarks`, `warnings`, `figures`, `shells`, `weight_kg`, `source_ids` | the details |

### What a person reads

Reasons, warnings, remarks and assumptions are plain sentences: no decision numbers, section numbers, index codes or names of fields. What they rest on stands beside them, for a program or a "more" link:

| Text | The reference beside it |
|---|---|
| `assumptions`, `reason` when a size is missing | `references` of the machine |
| `warnings[].message` | `warnings[].references` |
| `reason`, `give.text` | `limit.field`, `missing_field`, `give.fields`: the names to use in a request or a project file |
| `index.title` | `index.id`, the code of the price index |
| the price as a whole | `section`, in COST_METHOD.md; `source_ids` |

An error about wrong input (`BAD_INPUT`) still names the field, because it answers the one who typed it.

**`pressure_text`**, always above atmosphere:

| Machine | Text |
|---|---|
| Pressure only | "11.7 bar" |
| Vacuum only | "vacuum" |
| Exchanger with pressure on one side and a vacuum on the other | "2.69 bar in the shell, vacuum in the tubes" |
| One wall that sees both, or your own pressure for a machine under vacuum | "1.7 bar, also a vacuum" |
| Tank open to the air | "atmospheric" |
| No pressure known, or none (a motor) | "" |

`vacuum_side` ("shell", "tubes" or "both") says the same for a program. An exchanger with two pressures shows the higher one; both are in `size.p_shell_bar` and `size.p_tube_bar`.

## The answer of the operating cost

`costFlowsheet(project, result, { operating, operating_prices })` adds `operating` to its answer. `operating` is `true` or the settings below; `operating_prices` holds private prices. Without them, and without saved settings, the answer is as before.
`CHEPTA.operatingText`, `operatingCsv` and `operatingSummary` print it. `operatingCostOf(numbers, settings)` does the same without a flowsheet.

| Field | Holds |
|---|---|
| `complete`, `missing` | `{ what, id, text, give, effect }`; `effect` says what the missing thing does to the cost: "raises", "lowers" or "unknown" |
| `product` | `{ stream, component, kg_h, t_year, name, chosen }`, null when it is not known |
| `cost_per_kg`, `year_total` | `{ price, range, at_least, text, range_text }`; `cost_per_kg` is null without a product |
| `check` | `{ price, text }`: the cost per kg with one factor for the whole plant |
| `lines` | `{ group, id, name, amount: { value, unit, per_year }, price: { text, how, suggested }, cost_year, range, per_kg, share, status, how }`; an income is negative; status "priced", "no price" or "no amount" |
| `groups` | the sum of each group, $ a year |
| `running_year` | the total without the plant itself |
| `capital` | `{ price, range, from, check, interest, years, recovery_factor, stock_share, owner_share }` |
| `profit` | with a selling price: `{ income_year, left_year, npv: { price, range, at_most }, payback_years, text }`, else null |
| `matters` | what moves the result, the largest first: `{ key, what, low, high, percent, change_per_kg, change_year, reason, source, yours }`; `low` and `high` are `{ text, change_per_kg, change_year, percent }`, the other fields the larger of the two |
| `size_exponents` | `{ plant, labour }`: how the plant cost and the people grow with the size |
| `owner` | `{ share, low, high, text }`: the owner's costs, and the printed 22 to 29 % |
| `utilities` | `uses`, `raised`, `power`, `made`: each machine with its utility, temperature, duty and amount |
| `assumptions` | the defaults: `{ key, value, unit, text, yours, source }` |
| `notes`, `warnings`, `sources` | what a reader must know |

## The settings of the operating cost

They stand in the project under `cost.operating` (format 15).

| Field | Meaning | Without it |
|---|---|---|
| `product` | `stream`, `component` (else the whole stream counts), `price` for which you sell a kg | asked; the only stream that leaves is taken |
| `streams` | a price for each stream id, with `role` ("by-product", "waste") where it leaves and `of` for one component | asked |
| `utilities` | prices of `electricity`, `steam`, `cooling water`, `chilled water`, `hot water`, `brine`, `own fluid`, `fuel`, `electricity sold` | asked |
| `labour` | `people` and what one costs: `price`, `per` "year", or "hour" with `hours_per_person`. 0 people is an answer | asked |
| `hours_per_year`, `interest`, `years`, `working_capital` | see [COST_METHOD.md, section 32](../COST_METHOD.md#32-the-cost-of-running-the-plant-and-of-a-kilogram-of-product) | 7,884; 0.10; 30; 0.05 |
| `shares` | `overhead`, `maintenance` (of the installed machines), `insurance`, `supervision`, `administration`, `owner` (start-up, spare parts, first fill, fees: once, of the installed plant) | 0.90; 0.03; 0.007; 0; 0; 0 |
| `replaced` | a list of `{ name, amount, unit, price, currency, year, low, high, life_years, first_fill }`; without `amount` the price is one fill | nothing is replaced |
| `ranges` | `plant`, `raw_materials`, `energy`, `labour`, `hours`, `size`, `life` as `[-0.3, 0.5]`; `interest` as `[0.05, 0.15]`; `plant_exponent`, `labour_exponent` | published ranges, [COST_METHOD.md, section 32](../COST_METHOD.md#what-matters-most) |
| `plant_cost` | your own installed plant: `price`, `currency`, `low`, `high` | from the machine list |
| `fired_heater_efficiency` | share of the fuel's heat that reaches the process | asked, if there is a fired heater |
| `raise_steam`, `sell_power` | count steam from hot units, power from expanders, as income | not counted |
| `method` | "simple", or "after tax": also the cost per kg with income tax, building time and start-up | "simple" |
| `country` | "US" or "DE" (Germany): whose starting values for `tax`, `losses`, `depreciation` and `depreciation_years` are taken | "US" |
| `after_tax` | the settings of the method "after tax", below. Used only with it | CHEPTA's values |

### The settings of the method "after tax"

The simple answer stays as it is. The new one stands beside it, under `after_tax`: `cost_per_kg`, `steps` (what each part adds), `years` (the money of every year), `profit` (net present value and return, with a selling price), `assumptions`, `note` and `left_out`.

| Field | Meaning | Without it |
|---|---|---|
| `tax` | income tax, a share of the profit | 0.21 |
| `losses` | how much of a year's profit the losses of earlier years may lower; 0: not at all | 1 |
| `depreciation`, `depreciation_years` | "US" with 3, 5, 7, 10, 15 or 20 years, or "straight line" with any number | "US", 5 |
| `steam_plant` | the share of the plant that the US schedule writes off over 20 years | 0 |
| `building` | the share of the plant paid in each year of building; together 1 | [0.08, 0.6, 0.32] |
| `startup_months` | length of the start-up, 0 to 36 | 6 |
| `startup_product`, `startup_raw_materials`, `startup_variable`, `startup_fixed` | shares during the start-up: product and by-products; raw materials; utilities and waste; people and upkeep | 0.5; 0.5; 0.75; 1 |
| `land` | `price`, `currency`, `low`, `high` | not counted |
| `loan`, `loan_interest`, `loan_years` | the share of the plant paid with a loan; its interest; its years | 0; 0.08; 10 |

For `"country": "DE"` the values are: `tax` 0.30175, `losses` 0.6, `depreciation` "straight line", `depreciation_years` 10. `depreciation` can also be "falling": up to 30 % of what is left each year, as German law allows until the end of 2027. The answer then has `country`, `notes` and `country_sources`, and beside `after_tax` a field `euro` with the cost per kg in euros.

`interest` is then the return that the plant must earn after tax, and `years` the years of production. Method and sources: [COST_METHOD.md, section 32](../COST_METHOD.md#with-income-tax-building-time-and-start-up).

**A price** is `{ "price": 25, "per": "t", "currency": "EUR", "year": 2025, "low": 18, "high": 35 }`, or `{ "suggested": "electricity-de-2025" }`. Units: kg, t, lb, short ton, kmol; m3; GJ, MWh, kWh, MMBtu. Euros change at the mean rate of 2025. A price of another year is not moved; the answer says so.

## Energy prices by country

`energyPrices({ what, country })`, the capability `energy_prices` and `chepta cost --energy-prices` give the same table: `rows` with `country`, `energy`, `size`, `customers`, `currency`, `values` by year (per MWh, null where missing), `flags`, `usd`, and `take`, the name to give as `{ "suggested": ... }`. A named price is used only where the user names it.

## From a machine to its price

An exchanger of 108 m², carbon steel, 2.8 bar above atmosphere:

```js
priceMachine({ id: "E-101", kind: "heat exchanger", size: { area_m2: 108 }, pressure_bar: 2.8, material: "carbon steel" })
```

| Field of the answer | Value | Means |
|---|---|---|
| `price` | 63,289 | all units, dollars of 2025 |
| `label` | tested | the rule passed a test on real prices |
| `range` | 25,316 to 101,262 | 40 to 160 % of the price |
| `range_rests_on` | 33 of 38 inside 40 to 160 % (4 of 5 US, 29 of 33 Ukrainian prices) | what the range is worth |
| `includes` | all carbon steel; without valves, supports on site and insulation | what the price holds |
| `index` | none: material prices and shop rate of 2025 | how the price came to 2025; other kinds name a price index |
| `second_opinion` | 69,659, "textbook, not a price", 1.10 times ours | Turton's formula beside it |

**By hand:** material 8,659 $ (tubes, plates, flanges, bolts) plus 442.7 shop hours × 123.40 $ = 63,289 $. The steps are example 3 of COST_METHOD.md.

## The labels

| Label | Means | Range |
|---|---|---|
| tested | the rule passed on real prices of more than one source | 40 to 160 % |
| provisional | it passed on few prices, one source, or figures of engineering companies | 40 to 160 % |
| rough | no test passed, for the price or for the size behind it (`size_factor`). The number says only how large the item is | ÷ 2.5 to × 2.5, wider where our own tests were further off; 40 to 160 % where two figures agree |
| user | your own price | taken as it is |

## When there is no price

- `status: "inside"`: a motor or ejector whose price stands in another machine's. Price 0, with the remark "in the price of K1".
- `status: "refused"`: the machine is outside a limit; `reason` and `limit` say which. Example: "the volume, 1,000 m³, is above 520: drums are priced from 0.1 to 520 m³", with `limit.field` "size.volume_m3".
- `status: "missing"`: a size is not given; the reason says it in words, `missing_field` names the field.
- In a plant such a machine is listed under `missing`, never counted as zero. The total then reads "at least ..." and must not be used to compare routes.

## A machine

| Field | Meaning |
|---|---|
| `id` | its name, once in the list |
| `kind`, `size` | see the next table |
| `pressure_bar` | design pressure in bar **above atmosphere** |
| `outlet_bar` | pumps: pressure at the outlet, bar above atmosphere. Their price goes by it, not by the design pressure; without it by `pressure_bar` |
| `vacuum` | true when the shell holds a vacuum |
| `material` | "carbon steel", "stainless", "carbon steel, stainless tubes" or "alloy" (alloy has no price) |
| `number`, `spare` | units working and standing by; all are priced |
| `own_price` | `{ price, currency, year, includes }` for one unit: it wins |
| `missing` | the reason why no size is known |
| `size_factor` | [low, high]: how far the real size may lie from the given one; the range of an exchanger, drum or any machine is widened by it |
| `block`, `part`, `simulated`, `assumptions` | passed on; `block` also tells which motor belongs to which compressor |

| Kind | Sizes needed | Priced |
|---|---|---|
| pump | flow_m3_h; shaft_kW for stainless and from 7 bar | to 34 bar; to 100 bar rough |
| compressor | shaft_kW, gas, p_in_bar_abs, p_out_bar_abs | process gas 0.5 to 59 MW, from 50 kW rough; plant air 4 to 520 kW, 7 to 9 bar |
| blower | flow_m3_h | 34 to 60,000 m³/h, rough |
| turbine | shaft_kW, gas ("steam") | steam, 15 to 60 MW, with generator; rough when it drives a compressor; no price for an expander |
| motor | shaft_kW | 3 to 1,700 kW |
| heat exchanger, condenser | area_m2 | to 207 bar; larger ones are split into shells, and the answer says how many |
| condenser under vacuum | area_m2 | to 10,776 m²; to 2,000 m² rough |
| other exchangers under vacuum | area_m2 | rough, ÷ 2.5 to × 4.5; also condensers below 500 m² |
| kettle reboiler | area_m2 | to 16 bar; below 700 m² rough, ÷ 2.5 to × 3.5 |
| fired heater | duty_kW, tubes | plain 1.7 to 140 MW, stainless 0.6 to 35 MW |
| tray column | diameter_m, height_m, trays | 0.6 to 5 m, 1 to 6.5 bar absolute; under vacuum 4.8 to 8 m, carbon steel |
| packed column | diameter_m, height_m, packing_m3 | 0.6 to 5 m, carbon steel, rough |
| drum, reactor vessel | volume_m3; diameter_m and length_m if you know them, else three times as long as wide | 0.3 to 520 m³, to 77 bar, rough; from 0.1 m³ at the price of 0.3 m³ |
| tubular reactor | area_m2 (inside the tubes) or tubes | with boiling water outside, in shells 4.8 m wide |
| stirred tank | volume_m3, mixer_kW | stainless, no pressure, 0.7 to 3,785 m³; below 45 m³ rough |
| storage tank | volume_m3 | stainless, 48 to 4,540 m³; carbon steel, 23.7 to 4,540 m³, rough, ÷ 4 to × 2.5: probably about twice too high |
| membrane, other | – | only with your own price or a given figure |

**Equipment that is not simulated** is kind "other" with `item_kind`; its material is the one behind the prices:

| item_kind | Size | Priced |
|---|---|---|
| belt-conveyor | width_in, length_m | 18, 24, 30 or 36 inches; 3 to 30 m |
| belt-filter-press; plate-filter-press | width_m; cake_m3 | 1 to 3 m; 0.35 to 15 m³ |
| chiller; solid-fuel-boiler | cooling_kW; steam_t_h | 175 to 493 kW; 196 to 342 t/h |
| dryer; centrifuge; thickener | solids_t_d; solids_t_d; area_m2 | 4 to 400 t/d; from 5 t/d; from 3.9 m² |
| air-compressor | shaft_kW | as the compressor for plant air |
| impact-crusher, cone-crusher-plant, jaw-crusher-plant; screening-plant | solids_t_h; area_m2 of one deck | half to twice the sizes with a list price; no test |
| hammer-mill, grinder, pellet-mill; crystallizer; vacuum-filter, pressure-filter; scrubber | solids_t_d; feed_m3_h; area_m2; gas_m3_h | half to twice the one real price, rough |

**Further optional fields:**

| Field | For | Meaning |
|---|---|---|
| `size.p_shell_bar`, `size.p_tube_bar` | exchangers, tubular reactors | when the two sides differ; above atmosphere |
| `size.density_kg_m3`, `size.head_m` | pumps from 7 bar | else the hydraulic power is taken as 75 % of the shaft power |
| `size.train_kW` | compressor | shaft power of the whole train, when this is one casing of it |
| `serves` (or `drives`) | motor, ejector | id of the machine (or a list) whose price may already hold it |
| `size.tubes`, `tube_od_m`, `tube_wall_m`, `tube_length_m` | tubular reactor | else the width from `area_m2` and `volume_m3` (both inside the tubes), the rest from the usual methanol reactor |
| `size.methanol_t_day` | tubular reactor | tonnes a day of all units together: compares them with the usual size |
| `size.coil`, `size.jacket` | stirred tank | true or false |
| `built_on_site` | tanks | true: the installation factor of a tank built on site |
| `phase` | any | "solids", "mixed" or "fluids", when a section differs from the rest of the plant |
| `other_figures` | any | `[{ from, price, currency, year }]`: other people's estimates; the middle with ours is taken |
| `installs_like` | other | "solids" (factor 1.7) or "package" (1.8) |
| `name`, `size.value`, `size.unit` | other | what it is and how large |
| `own_includes` | any | which "includes" of your price file is meant |

## A plant

```js
const plant = pricePlant(machines, { phase: "fluids" });
plant.total        // { price, range, at_least, text: "7.7 million $" }
plant.share        // tested, provisional, rough, user: parts of the money
plant.missing      // [{ id, status, reason }]
plant.installed    // { by_type, check, apart, remarks }: the installed plant, and the check with one factor
plant.warnings
```

- **Range of the total:** errors of one kind of equipment add up; errors of different kinds are combined as the root of the sum of squares.
- **Installed plant:** by a factor for each type of equipment, with its own range. One factor for the whole plant is only a check beside it; more than 30 % apart gives a remark. It is the factor for an existing site. Without working capital.
- **Reactors:** when methanol reactors hold more than three times or less than a third of the usual volume, the total takes reactors of the usual size and `as_drawn` shows the other one. `reactors: "as drawn"` turns this off.

## Your own price file

A table with these columns, as CSV text or as a JSON list. The prices below are invented.

```text
equipment,size,unit,material,max. pressure in bar,price,currency,year,includes
heat exchanger,50,m2,carbon steel,10,20000,USD,2025,
heat exchanger,200,m2,carbon steel,10,50000,USD,2025,
```

```js
const own_prices = readOwnPrices(text);                              // { rows, errors, remarks }
pricePlant(machines, { own_prices });                                // stands beside CHEPTA's estimate, as own_file
pricePlant(machines, { own_prices, use_own_prices: ["E-101"] });     // replaces it for one machine; true: for all
```

- CHEPTA takes the two rows of the same equipment, unit, material and "includes", with enough pressure, whose sizes enclose the wanted one, and goes between them on a straight line of the logarithms.
  100 m² in the example: 20,000 × 2.5^(ln 2 / ln 4) = **31,623 $**.
- Beyond the sizes of the file, or when nothing fits: "no price in your file" with the reason. Never a guess.
- `equipment` is the kind of the table above; for "other" it is the name. Units: m2, m3, m3/h, kW, MW; for columns m3 of the shell, or m of width.
- Currency USD (from 1996) or EUR (from 2010). Each price is moved to 2025 first. Write numbers without a thousands mark.
- A file cannot say that a machine holds a vacuum, so it gives no price for one.
- `errors` name the row and the column. Such rows are left out, and the plant warns about them. **Nothing of the file is stored.**

## Where the numbers come from

`src/data/cost.json`, written by `python validation/python/cost_data.py --write` from the records in `validation/data/cost/`. Without `--write` the script fails when the two differ.
The tests compare 131 machines of five plants and a grid of single sizes with the Python side: `test/cost-price.test.js`, `test/cost-plant.test.js`, `test/cost-own-prices.test.js`.
After a change of a price or rule run `cost_data.py --write`, then `cost_fixtures.py --write`.
