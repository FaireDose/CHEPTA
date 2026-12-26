# The price of a machine and of a plant

From a list of machines with their sizes to a price for each and a total ([proposal 0032](../../proposals/0032-cost-estimation.md); decision
[2026-12-26-04](../decisions/2026-12-26-04-price-functions.md)). How the prices are found and how far off they are: [COST_METHOD.md](../COST_METHOD.md). Code: `src/cost/`.

**What a price is here:** an estimate calculated from the size, in US dollars of 2025, at the US price level, for the machine at the factory gate, not installed.

```js
import { priceMachine } from "./src/cost/price.js";          // one machine
import { pricePlant } from "./src/cost/plant.js";            // a list of machines
import { readOwnPrices } from "./src/cost/own-prices.js";    // the user's own price file
```

The functions are not yet in the command line, the assistant interface or the screen; that comes with the next pull request.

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
| rough | no test. The number says only how large the item is | ÷ 2.5 to × 2.5; 40 to 160 % where two figures agree |
| user | your own price | taken as it is |

## When there is no price

- `status: "inside"`: a motor or ejector whose price stands in another machine's. Price 0, with the remark "in the price of K1".
- `status: "refused"`: the machine is outside a limit; `reason` and `limit` say which. Example: "size.volume_m3 = 1,000 m³ is above 520".
- `status: "missing"`: a size is not given; `missing_field` names it.
- In a plant such a machine is listed under `missing`, never counted as zero. The total then reads "at least ..." and must not be used to compare routes.

## A machine

| Field | Meaning |
|---|---|
| `id` | its name, once in the list |
| `kind`, `size` | see the next table |
| `pressure_bar` | design pressure in bar **above atmosphere** |
| `vacuum` | true when the shell holds a vacuum |
| `material` | "carbon steel", "stainless", "carbon steel, stainless tubes" or "alloy" (alloy has no price) |
| `number`, `spare` | units working and standing by; all are priced |
| `own_price` | `{ price, currency, year, includes }` for one unit: it wins |
| `missing` | the reason why no size is known |
| `block`, `part`, `simulated`, `assumptions` | passed on; `block` also tells which motor belongs to which compressor |

| Kind | Sizes needed | Priced |
|---|---|---|
| pump | flow_m3_h; shaft_kW for stainless and from 7 bar | to 34 bar; to 100 bar rough |
| compressor | shaft_kW, gas, p_in_bar_abs, p_out_bar_abs | process gas 0.5 to 59 MW, from 50 kW rough; plant air 4 to 520 kW, 7 to 9 bar |
| blower | flow_m3_h | 34 to 60,000 m³/h, rough |
| turbine | shaft_kW | steam, 15 to 60 MW, with generator |
| motor | shaft_kW | 3 to 1,700 kW |
| heat exchanger, condenser | area_m2 | to 207 bar; larger ones are split into shells, and the answer says how many |
| condenser under vacuum | area_m2 | 500 to 10,776 m²; to 2,000 m² rough |
| kettle reboiler | area_m2 | from 700 m², to 16 bar |
| fired heater | duty_kW, tubes | plain 1.7 to 140 MW, stainless 0.6 to 35 MW |
| tray column | diameter_m, height_m, trays | 0.6 to 5 m, 1 to 6.5 bar absolute; under vacuum 4.8 to 8 m, carbon steel |
| packed column | diameter_m, height_m, packing_m3 | 0.6 to 5 m, carbon steel, rough |
| drum, reactor vessel | volume_m3 (diameter_m, length_m) | 0.3 to 520 m³, to 70 bar, rough |
| tubular reactor | area_m2 (inside the tubes) or tubes | with boiling water outside, in shells 4.8 m wide |
| stirred tank | volume_m3, mixer_kW | stainless, 45 to 3,785 m³, no pressure |
| storage tank | volume_m3 | stainless, 48 to 4,540 m³ |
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
const plant = pricePlant(machines, { phase: "fluids", site: "existing" });
plant.total        // { price, range, at_least, text: "7.7 million $" }
plant.share        // tested, provisional, rough, user: parts of the money
plant.missing      // [{ id, status, reason }]
plant.installed    // { by_type, by_phase, apart, remarks }: two ways to the installed plant
plant.warnings
```

- **Range of the total:** errors of one kind of equipment add up; errors of different kinds are combined as the root of the sum of squares.
- **Installed plant:** by a factor for each type of equipment, and by one factor for the whole plant. Both are always shown; more than 30 % apart gives a remark. Without working capital.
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
