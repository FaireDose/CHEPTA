# What does my plant cost? How to ask

For users. CHEPTA takes a solved flowsheet, lists its machines with their sizes, and estimates what they cost. How the prices are found: [COST_METHOD.md](COST_METHOD.md).
All fields and limits: [models/cost.md](models/cost.md) and [models/machines.md](models/machines.md). On `main` since 2026-12-26, not in a release yet.

**What you get:** an estimate from the size of each machine, in US dollars of 2025, at the US price level. Not an offer from a maker. Always read the range with the price.

## On the screen

Open the flowsheet and press the tab **Cost**. It needs a solved flowsheet: after a change it shows no price until the flowsheet is solved again.

The tab has two parts, with the answer of both in the switch at the top: **The machines** (this section) and **Running the plant** ([the cost per kilogram](#the-cost-per-kilogram-on-the-screen)). [A picture of the machines](ui-review/2026-12-27-operating-cost-screen/3-machines-with-switch.png).

1. **Read the total with its range.** "at least" means that machines without a price are missing. The amber box names them and what to give; a press on a name opens the right field.
2. **Confirm the materials.** A star marks a proposal of CHEPTA. Confirm one, or all together.
3. **Press a line** to see where its price comes from, and to change the machine: size or what is behind it, material, design pressure, units, your own price, leave out. Changed fields say "yours"; the arrow beside them, or "Reset this machine", brings CHEPTA's value back. "Undo" takes back one step.
4. **Add equipment** that is not drawn: tanks, conveyors, crushers, vacuum pumps. It never touches the balance. For a vacuum pump you must give your own price.
5. **What stands beside the process:** boiler, cooling tower, waste water, electrical supply, control, storage, buildings. CHEPTA says what it finds: drawn, bought, not needed. Answer the open ones, or say "left out". Nothing is priced here: to count a part, add it as equipment.
6. **Settings:** solids, mixed or fluids (only for the check), methanol reactors, pressure margin, materials.
7. **Your own price file:** choose it, see which machines find a price, and choose for each whether yours counts. The file stays in this window: it is forgotten when you close or reload the page, or open another project.
8. **Download** the table for Excel or as CSV. If your file's price counts for a machine, that one price is in the download, not the rows.

Your changes are saved with the project (File > Save). Prices that you type for a machine are saved too; the price file is not.

## The cost per kilogram on the screen

![Running the plant: the cost per kg and the basic choices on the left, one table of its parts on the right](ui-review/2026-12-29-germany-and-energy-prices/1-germany.png)

*The example `examples/tpa-recrystallization.chepta.json`, with tax, for Germany. The plant cost and the prices of materials, steam and water are invented; electricity and wages are official statistics, chosen by name.*

At the top stands the answer: the cost per kg, and beside it **one table** with every part of the cost, by year, by kilogram and as a share. The last rows are the total with its lowest and highest value.

1. **Press "Running the plant".** The amber box lists what is missing. A press on a name takes you to its field.
2. **Choose the main product.** If only one part of the stream is sold, choose it under "Counts as product".
3. **Operating time:** type the percent of the year in which the plant runs, or the hours. The two fields always show the same time: 90 % is 7,884 hours. CHEPTA starts with 90 %.
4. **Type the prices** beside the amounts, with their unit. For a stream that leaves, say first whether it is a by-product (you get money) or waste (you pay). 0 is an answer; an empty field is not.
5. **Electricity, fuel and wages:** you can choose an official statistic by its name instead. There is none for steam, water or chemicals.
6. **People:** how many are on the payroll in all shifts, and what one costs.
7. **With a selling price** a second table shows the income, the payback and the net present value.
8. **What matters most** shows the five things that move the cost most.

Everything else is folded, one line each. Open what you need:

- **Prices of electricity and gas by country** ([below](#prices-of-electricity-and-gas-by-country)).
- **All low and high values:** what the cost does between a realistic low and high value of each thing, why these values, and fields for your own.
- **Interest, stocks, overhead and maintenance:** CHEPTA's starting values. Change any of them; the arrow brings the value back.
- **Owner's costs and catalyst.** Start-up, spare parts, first fill and fees: one share of the plant, 0 until you give it. Catalyst, membranes or cells: name, amount and price (or a sum), how many years they last, and whether the first fill counts.
- **More settings:** your steam levels, your own installed plant cost, income from steam and electricity.
- **About this estimate:** what is counted, what is left out, and where the starting values come from.

Good to know:

- **Press the name of a line** for its explanation, a lowest and a highest price, and to say that a price is only for one part of the stream.
- **Several steam temperatures:** one price counts for all, until you press "A price for each steam" in an open steam line.
- **Another main product:** the selling price of the first one stays with it, as the price of a by-product.
- **Download Excel** holds the cost per kg, every line and the machines; **Download CSV** the lines.

### With tax and building time

"Simple" pays the plant back in equal yearly amounts. It is good for comparing two of your own ideas. Published studies mostly count more: income tax, the years of building, and a slow start. **To compare with such a study, press "With tax".**

- The table gets one more row, "Tax and building time". The total is then the cost per kg after tax.
- The settings are in the fold "Tax, building time and start-up", with a small table of what each part adds. Set those of the study you compare with: above all the tax rate, the loan and the interest.
- **Interest** is then the return that the plant must earn after tax.
- With a selling price you also get the net present value and the return after tax.
- Land and a loan count only when you give them.
- The Excel file gets a third sheet with the money of every year.
- "Simple" brings the simple answer back. Your settings are kept.

In a settings file or for an assistant: `"method": "after tax"`, and under `"after_tax"` what differs from CHEPTA's values, for example `{ "tax": 0.25, "loan": 0.6 }`. For Germany add `"country": "DE"`. All fields: [models/cost.md](models/cost.md#the-settings-of-the-method-after-tax).

### United States or Germany

Beside "With tax" choose whose starting values you want: **United States** (the default) or **Germany**.

- For Germany the tax rate is 30.2 % in place of 21 %, old losses may lower only 60 % of a year's profit, and the plant is written off in equal amounts over 10 years. All other starting values stay.
- It matters only with "With tax". The simple cost is the same for both.
- What you typed stays when you change the country.
- The plant cost stays at the price level of the United States. The cost per kg is also shown in euros.
- Your town's trade tax may differ from the average: type your own rate. With a municipal rate of 280 % the whole tax is 25.6 %, with 490 % it is 33.0 %.

This is an estimate, not tax advice.

### Prices of electricity and gas by country

You type the prices of electricity and gas. If you have none yet, press **"Prices by country"** beside the field. A table opens with official prices for industry in 41 countries and regions.

![Prices of electricity by country; one is taken over with a click](ui-review/2026-12-29-germany-and-energy-prices/2-energy-prices.png)

1. Choose electricity or natural gas, and a medium or a large plant.
2. Click a price of 2025. It goes into the field, with its country and year beside it.

The years stand in order: 2023, 2024, 2025 with its dollars, and the first half of 2026. So you see how much a price moves. A dash means: not published, secret, or no such customer. Large plants usually pay less than medium ones, and often have contracts of their own.

On the command line: `chepta cost --energy-prices`, or for example `chepta cost --energy-prices gas --country Germany`. The last column is the name to use in a settings file: `{ "suggested": "gas-de-2025-large" }`.

### Private prices for running the plant

Prices that you type are saved with the project. If yours must stay with you, put them in a file and choose it under "Private prices from a file". It is read in this window only and forgotten when you close it. What you download shows the prices that were used.

The file is JSON text, the same as for `--operating-prices`. An assistant can write it for you. It holds only `product`, `streams`, `utilities` and `labour`:

```json
{ "streams": { "S1": { "price": 0.70, "per": "kg", "currency": "USD" } },
  "utilities": { "steam": { "price": 25, "per": "t", "currency": "USD" } } }
```

## With an assistant

An assistant that is connected to CHEPTA ([how to connect one](models/tools.md)) has the request `cost_flowsheet`. Give it your project file (File > Save) and ask, for example:

- "What do the machines of this project cost? Give me the total with its range and the five largest."
- "Which machines have no price, and what do you need from me?"
- "The reboiler T1-reboiler is stainless, and the reactor holds 10 minutes. Ask again."
- "Here is my own price list. Use it for E-101." The list stays in that one request.

A good answer names the range, the machines without a price, and the materials that are only proposals.

## With the command line

```
chepta cost project.chepta.json                              a table
chepta cost project.chepta.json --format csv --out cost.csv  for a spreadsheet
chepta cost project.chepta.json --left-out storage,buildings say what is not counted
chepta cost project.chepta.json --prices my-prices.csv --use-prices E-101,P-3
```

| Option | Means | Without it |
|---|---|---|
| `--phase solids`, `mixed` or `fluids` | what the plant handles, only for the check | fluids |
| `--reactors usual` or `as-drawn` | methanol reactors far from the usual size: which ones are counted | usual |
| `--left-out storage,control` | what stands beside the process and is not counted | asked |
| `--prices FILE` | your own price file | none |
| `--use-prices ID,ID` or `all` | where your price replaces CHEPTA's | it only stands beside (`--format json`) |
| `--operating` and two more | the cost of running the plant: [below](#what-does-a-kilogram-of-product-cost) | not shown |
| `--format text`, `json` or `csv` | the form of the answer | text |
| `--out FILE` | write it to a file | on the screen |
| `--save FILE` | a copy of the project that keeps the settings of this run | nothing is saved |

This is `examples/heater-flash.chepta.json`:

```text
Machine  What            Size      Material        Units     Price  Range              Label
-------  --------------  --------  --------------  -----  --------  -----------------  ------
E1       heat exchanger  17.9 m²   carbon steel *  1      23,000 $  9,100 to 37,000 $  tested
V1       drum            0.256 m³  carbon steel *  1       8,900 $  3,600 to 14,000 $  rough

* a proposal, not your choice: please confirm it. Units: working + standing by; the price is for all of them.

Equipment: 32,000 $, range 17,000 to 46,000 $ (US dollars of 2025, US price level, machines at the factory gate, not installed).
Installed plant: 140,000 $, range 73,000 to 280,000 $, by a factor for each type of machine, without working capital.
Check: 120,000 $ with one factor for the whole plant (fluids), 13 % lower.
Not in the plant cost: boiler, cooling tower, waste water treatment, electrical supply, control, storage and buildings (not answered yet). In published studies what stands beside the process held 9 to 54 % of the capital.
This is for a plant of a proven kind. The first plant of its kind costs more: in one study the investment was 2.2 to 2.3 times as high and the price of the product 57 to 90 % higher (Swanson 2010). CHEPTA adds nothing for that.
What it rests on: tested 72 % of the money (1), rough 28 % of the money (1).
Largest: E1 23,000 $ (heat exchanger, 17.9 m², tested); V1 8,900 $ (drum, 0.256 m³, rough).
Every machine has a price.

Please note:
- An exchanger's area from a typical U can be wrong by a factor of 2, which changes its price by 0.57 to 2 times. Give your own U or area where you have one.
- The material of 2 machines is a proposal, not your choice: E1, V1. Please confirm or change it.
- E1 is 72 % of the equipment cost: errors no longer cancel.

What stands beside the process:
- boiler: open. Not in the machine list.
- cooling tower: open. Not in the machine list.
- waste water treatment: open. Not in the machine list.
- electrical supply: open. The wiring at each machine is in its installation factor. Transformers and switchgear of the plant are not, and the price of electricity does not hold them.
- control: open. The instruments at each machine are in its installation factor. The control system and its room are not.
- storage: open. Not in the machine list.
- buildings: open. The plant cost holds a share for a warehouse and the site. A hall, offices and a laboratory are not in it.

tested: the rule passed on real prices. provisional: it passed on few. rough: no test passed, for the price or for the size, only how large the item is. An estimate, not an offer.
```

## Reading the answer

- **Label.** Tested: the rule passed on real prices. Provisional: it passed on few. Rough: no test passed, for the price or for the size behind it, only how large the item is. User: your own price.
- **"at least".** One or more machines have no price. The list says what to give. Never compare two routes with such a total.
- **Installed plant and check.** The plant cost takes a factor for each type of machine. The check takes one factor for all. More than 30 % apart: look at the largest machines first. Never take a mean of the two.
- **A proven kind of plant.** The first plant of its kind costs more. CHEPTA says it and adds nothing.
- **Beside the process.** What is left out or not answered stands under the plant cost. In published studies these parts held 9 to 54 % of the capital.
- **Exchangers with hydrogen-rich gas** have a rough area: with the rule used, 9 of 12 published exchangers came out inside a factor of 2. Their price range is therefore wider, 20 to 320 % of the price. A small temperature difference inside the exchanger also makes the area grow. CHEPTA names them: give your own U or area where you have one.
- **A star at the material** marks a proposal of CHEPTA. It matters: a stainless storage tank of 100 m³ costs about three times one of carbon steel. Confirm it.

## Changing a machine

Changes stand in the project file under `cost`, and the file then has format 15 (an older CHEPTA refuses it and says so):

```json
"fugacity_project": 15,
"cost": {
  "material": "stainless", "exchanger_material": "carbon steel, stainless tubes",
  "assumptions": { "steam_levels_K": [398, 448] },
  "machines": {
    "R1": { "assume": { "residence_s": 600 } },
    "T1-reboiler": { "kind": "kettle reboiler", "spare": 1 },
    "MB1": { "own_price": { "price": 90000, "currency": "EUR", "year": 2024, "includes": "purchased" } },
    "K2": { "leave_out": true } },
  "items": [ { "id": "TK-1", "kind": "storage tank", "size": { "volume_m3": 500 }, "material": "carbon steel", "pressure_bar": 0 } ]
}
```

- `items` holds equipment that is not in the flowsheet: tanks, conveyors, crushers. It never touches the balance.
- **Reactors without a volume always ask you:** give `volume_m3` or `residence_s`.
- The design pressure is the operating pressure + 10 %, at least + 1.7 bar. Another margin: `pressure_margin_share` and `pressure_margin_bar`; for one machine `pressure_bar`.

## What does a kilogram of product cost?

On the screen: [step by step](#the-cost-per-kilogram-on-the-screen). With an assistant or the command line, the same request also gives the cost of running the plant. **CHEPTA has no price of its own for materials, steam or labour: you give them.**

With an assistant: "What does a kilogram of ethanol from this plant cost? Ask me for the prices you need." It answers with the missing things first.

With the command line:

```
chepta cost project.chepta.json --operating                              what is missing
chepta cost project.chepta.json --operating-settings my-settings.json    with your settings
chepta cost --suggested-prices                                           official statistics to choose from
```

| Option | Means |
|---|---|
| `--operating` | also the running cost, with the settings that the project keeps |
| `--operating-settings FILE` | your settings; `--save` keeps them in the project |
| `--operating-prices FILE` | private prices, only `product`, `streams`, `utilities`, `labour`. Used once, never saved; the answer shows them |

**Example:** `examples/flowsheet-recycle.chepta.json` with these settings. The prices are invented.

```json
{ "hours_per_year": 8000,
  "product": { "stream": "S3", "component": "ethanol", "price": { "price": 1.10, "per": "kg", "currency": "USD" } },
  "streams": { "S1": { "price": 0.70, "per": "kg", "currency": "USD", "of": "ethanol", "low": 0.60, "high": 0.85 },
               "S6": { "price": 5, "per": "t", "currency": "USD", "role": "waste" } },
  "utilities": { "steam": { "price": 25, "per": "t", "currency": "USD", "low": 18, "high": 35 } },
  "labour": { "people": 5, "price": 50000, "per": "year", "currency": "USD" } }
```

```text
RUNNING THE PLANT

Cost of ethanol in S3: 0.86 $ per kg (range 0.75 $ to 1.03 $).
Every stream, utility and machine of the drawing has a price. Usually still missing: storage, spare pumps, control, electrical supply and buildings; the owner's costs; catalyst and other parts that are replaced.
In a year of 8,000 hours: 8.54 million $ a year for 9,891 t: raw materials 7.74 million $, waste 30,000 $, utilities 275,000 $, labour 475,000 $, plant upkeep 3,200 $, the plant 15,000 $.
Sold at 1.1 $/kg: net present value 22.1 million $ (range 6.41 million $ to 32.5 million $); the plant pays itself back in 0.058 years.
Matters most: price of S1, its ethanol, −14 % to +21 %: cost −13 % to +19 %; size of the plant, −50 % to +50 %: cost +3.9 % to −1.5 %; cost of labour, −50 % to +50 %: cost −2.8 % to +2.8 %.

                     What                                                       Amount          Price          A year       Per kg  Share
-------------------  -----------------------------------------------------  ----------  -------------  --------------  -----------  -----
Raw materials        S1, its ethanol                                        1,382 kg/h       0.7 $/kg  7.74 million $       0.78 $   91 %
Waste                S6                                                       758 kg/h          5 $/t        30,000 $    0.00306 $    0 %
Utilities            steam, 111.9 °C                                          1.38 t/h         25 $/t       275,000 $     0.0278 $    3 %
Labour               salaries of 5 people                                               50,000 $/year       250,000 $     0.0253 $    3 %
                     social cost and overhead                                                               225,000 $     0.0227 $    3 %
Upkeep of the plant  maintenance, 3 % of the installed machines (73,000 $)                                    2,200 $   0.000222 $    0 %
                     insurance and local tax                                                                    960 $  0.0000972 $    0 %
The plant itself     the plant, paid back                                                                    15,000 $    0.00147 $    0 %
                     interest on stocks and open bills                                                          690 $  0.0000694 $    0 %

The plant: 137,000 $ installed (range 72,000 $ to 263,000 $), from the machine list, by a factor for each type of machine. Check: 0.86 $ per kg with one factor for the whole plant.

Owner's costs (start-up, spare parts, first fill, fees) are not counted. In five published plants they were 22 to 29 % on top of the plant.

What the cost per kg does when one thing goes from its low to its high value:
What changes                              The cost          Why these values
----------------------------------------  ----------------  ----------------------------------------------------------------------------------------------
price of S1, its ethanol, −14 % to +21 %  −13 % to +19 %    your own low and high price
size of the plant, −50 % to +50 %         +3.9 % to −1.5 %  half the size to one and a half times the size (Wendt 2022, INL)
cost of labour, −50 % to +50 %            −2.8 % to +2.8 %  all fixed running costs of a hydrogen plant (Wendt 2022, INL)
price of steam, 111.9 °C, −28 % to +40 %  −0.9 % to +1.3 %  your own low and high price
hours in a year, 7,200 to 8,760           +0.6 % to −0.5 %  the hours in a year of a hydrogen plant (Wendt 2022, INL)
cost of the plant, −48 % to +91 %         −0.1 % to +0.2 %  the range of this estimate: how well its machines are priced, and how much real plants scatter
price of S6, −33 % to +33 %               −0.1 % to +0.1 %  the price of the raw material in a study of fuels from plants (Swanson 2010)
interest, 5 to 15 %                       −0.1 % to +0.1 %  5 to 15 % where 10 % is usual (Wendt 2022, INL)
Size of the plant: the plant cost grows with the size to the power 0.65, the people to the power 0.25. This holds near the drawn size. It does not see a machine that is no longer built that large, or a second one beside it. To know, draw the other size.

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

This drawing is one heated drum, so the plant is tiny and pays back at once. A real plant has far more machines.

**Reading it**

- **"at least":** something has no price. The list says what to give. Never compare two routes with such a number.
- **"before any income from S4":** a stream leaves and you did not say whether it is sold (`"role": "by-product"`) or waste (`"role": "waste"`).
- **`"of": "ethanol"`:** the price counts only for that part of the stream.
- **Low and high** beside a price widen the range. Without them only the plant cost has a range.
- **What changes the cost:** each thing goes from a low to a high value. The plant takes its own range; the others the ranges of published studies. Your own: `"ranges": { "interest": [0.06, 0.12], "raw_materials": [-0.2, 0.5], "size": [-0.5, 1] }`.
- **Size of the plant** is a quick estimate: the plant cost grows with the size to the power 0.65. To know, draw the other size.
- **Owner's costs:** `"shares": { "owner": 0.25 }`. Nothing is counted until you give it. Five published plants had 22 to 29 %.
- **Replaced parts:** `"replaced": [{ "name": "catalyst", "amount": 1200, "unit": "kg", "price": 30, "currency": "USD", "life_years": 3, "first_fill": true }]`. Without an amount the price is the sum for one fill.
- **Hot units:** steam from a hot reactor is an income only with `"raise_steam": true` or a list of units. Power from an expander: `"sell_power": true`.
- **Steam levels:** give `steam_levels_K` under `assumptions`. The machines and the steam bill use the same ones. A price for each level: a list with `T_K`.
- **An official price:** `"electricity": { "suggested": "electricity-us-2025" }`. There are prices for electricity, natural gas and wages. None for steam, cooling water or chemicals.

All settings: [models/cost.md](models/cost.md#the-settings-of-the-operating-cost).

## Your own price file

A table with nine columns; [an example and the rules](models/cost.md#your-own-price-file). CHEPTA reads it, uses it for this one estimate and forgets it.

- The project only notes that a file was used and for which machines. No row, no price.
- The answer names the price it found for a machine, and the numbers of the rows it used, never the rows. If you save the answer (`--out`), those prices are in it.
- A price that you type under `machines` is part of the project and is saved there.
