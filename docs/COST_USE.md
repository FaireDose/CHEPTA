# What does my plant cost? How to ask

For users. CHEPTA takes a solved flowsheet, lists its machines with their sizes, and estimates what they cost. How the prices are found: [COST_METHOD.md](COST_METHOD.md).
All fields and limits: [models/cost.md](models/cost.md) and [models/machines.md](models/machines.md). On `main` since 2026-12-26, not in a release yet.

**What you get:** an estimate from the size of each machine, in US dollars of 2025, at the US price level. Not an offer from a maker. Always read the range with the price.

## On the screen

Open the flowsheet and press the tab **Cost**. It needs a solved flowsheet: after a change it shows no price until the flowsheet is solved again.

![The Cost tab: the total with its range, the installed plant, and one line for each machine](ui-review/2026-12-27-cost-screen/1-cost-tab.png)

1. **Read the total with its range.** "at least" means that machines without a price are missing. The amber box names them and what to give; a press on a name opens the right field.
2. **Confirm the materials.** A star marks a proposal of CHEPTA. Confirm one, or all together.
3. **Press a line** to see where its price comes from, and to change the machine: size or what is behind it, material, design pressure, units, your own price, leave out. Changed fields say "yours"; the arrow beside them, or "Reset this machine", brings CHEPTA's value back. "Undo" takes back one step.
4. **Add equipment** that is not drawn: tanks, conveyors, crushers, vacuum pumps. It never touches the balance. For a vacuum pump you must give your own price.
5. **Settings:** existing or new site, solids, mixed or fluids, methanol reactors, pressure margin, materials.
6. **Your own price file:** choose it, see which machines find a price, and choose for each whether yours counts. The file stays in this window: it is forgotten when you close or reload the page, or open another project.
7. **Download** the table for Excel or as CSV. If your file's price counts for a machine, that one price is in the download, not the rows.

Your changes are saved with the project (File > Save). Prices that you type for a machine are saved too; the price file is not.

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
chepta cost project.chepta.json --site new --phase mixed     a new site, solids and fluids
chepta cost project.chepta.json --prices my-prices.csv --use-prices E-101,P-3
```

| Option | Means | Without it |
|---|---|---|
| `--site existing` or `new` | for the installed plant | existing |
| `--phase solids`, `mixed` or `fluids` | what the plant handles, for the installed plant | fluids |
| `--reactors usual` or `as-drawn` | methanol reactors far from the usual size: which ones are counted | usual |
| `--prices FILE` | your own price file | none |
| `--use-prices ID,ID` or `all` | where your price replaces CHEPTA's | it only stands beside (`--format json`) |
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
Installed plant: 140,000 $ by a factor for each type of machine (range 73,000 to 280,000 $); 140,000 $ by one factor for the plant. fluids, existing site, without working capital.
What it rests on: tested 72 % of the money (1), rough 28 % of the money (1).
Largest: E1 23,000 $ (heat exchanger, 17.9 m², tested); V1 8,900 $ (drum, 0.256 m³, rough).
Every machine has a price.

Please note:
- An exchanger's area from a typical U can be wrong by a factor of 2, which changes its price by 0.57 to 2 times (decision 2026-12-25-11). Give your own U or area where you have one.
- The material of 2 machines is a proposal, not your choice: E1, V1. Please confirm or change it.
- E1 is 72 % of the equipment cost: errors no longer cancel.

tested: the rule passed on real prices. provisional: it passed on few. rough: no test, only how large the item is. An estimate, not an offer.
```

## Reading the answer

- **Label.** Tested: the rule passed on real prices. Provisional: it passed on few. Rough: no test passed, only how large the item is. User: your own price.
- **"at least".** One or more machines have no price. The list says what to give. Never compare two routes with such a total.
- **Two installed plants.** One by a factor for each type of machine, one by a single factor. They should lie near each other.
- **Exchangers with hydrogen-rich gas** come out 2 to 5 times too large. CHEPTA names them: give your own U or area.
- **A star at the material** marks a proposal of CHEPTA. It matters: a stainless storage tank of 100 m³ costs about three times one of carbon steel. Confirm it.

## Changing a machine

Changes stand in the project file under `cost`, and the file then has format 15 (an older CHEPTA refuses it and says so):

```json
"fugacity_project": 15,
"cost": {
  "site": "existing", "material": "stainless", "exchanger_material": "carbon steel, stainless tubes",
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

## Your own price file

A table with nine columns; [an example and the rules](models/cost.md#your-own-price-file). CHEPTA reads it, uses it for this one estimate and forgets it.

- The project only notes that a file was used and for which machines. No row, no price.
- The answer names the price it found for a machine, and the numbers of the rows it used, never the rows. If you save the answer (`--out`), those prices are in it.
- A price that you type under `machines` is part of the project and is saved there.
