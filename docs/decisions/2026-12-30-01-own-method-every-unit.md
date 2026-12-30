# 2026-12-30-01: Every unit may have its own property method

Branch `claude/own-method-every-unit`. Decided by the maintainer on 2026-12-29: "Yes, every unit should have its own property method", as the column has. It comes before step E4 of proposal 0035 (ions in the flash).

## In short

- **Each unit's form has a line "Property method: as the flowsheet".** Open it and choose another method for this unit only.
- **A stream keeps the temperature of the unit it leaves.** What you type is what the stream table shows.
- **Energy stays right:** where the next unit has another method, flows, pressure and enthalpy are kept, and its Results show the temperature before and after.
- **Older projects:** flows and duties are unchanged, except where a boiling recycle was wrong (below). Products of a column with its own method now show the column's temperature.

## Which units

| Unit | Own method |
|---|---|
| Feed, mixer, component separator, flash drum, heater/cooler, valve, pump, compressor, expander, pipe, membrane, evaporator, crystallizer, all six reactors | yes |
| Heat exchanger between two streams | yes, for one side or for each |
| Column, extraction | as before |
| Splitter, product | no: they calculate no fluid |

A feed has one because its temperature and pressure mean an enthalpy only together with a method.

## Example: CO2 from a fermenter to 20 bar

`examples/own-method-co2-compression.chepta.json`. The wet gas is cooled and dried at 1.1 bar (NRTL, CO2 dissolved by Henry's law). Two compressors with coolers bring it to 20 bar, and 10 % returns through a valve (Peng–Robinson).
The choice follows [METHOD_SELECTION.md](../METHOD_SELECTION.md), rule 2.

| | All in NRTL | Compressors in Peng–Robinson |
|---|---|---|
| Work of the two compressors, kW | 348.9 | 342.9 |
| Cooler after the second stage, kW | 181.5 | 196.9 |
| Gas after the return valve, °C (valve inlet at 40 °C) | 40.0 | 19.5 |
| Passes of the recycle | 4 | 4 |
| Energy balance, kW | below 1e-6 | below 1e-6 |

NRTL takes the gas for ideal: it sees no cooling in a valve and 15 kW too little heat in the cooler. The second stage gives the same numbers as a plant that is all in Peng–Robinson.

## Decided by the maintainer, 2026-12-30: the temperature in the stream table

**The stream table shows the temperature of the unit a stream leaves.** Reason: it is the temperature you typed. CO2 cooled to 40 °C at 20 bar read 18 °C, because the table was in the flowsheet's NRTL, whose ideal gas has that temperature at the same enthalpy.

| | Before | Now |
|---|---|---|
| CO2 after the last cooler, after the splitter and at the product | 18.2 °C | 40.0 °C |
| Row in the table | a second temperature | "Method", only when a stream has another one than the flowsheet's |
| Between two units with the same method | converted twice | not converted |
| Places where the example converts | 10 | 2, both at 1.1 bar (1.3 K) |

The same temperature stands in the Results, Excel, CSV, requests, the command line and design specifications on a stream. A splitter and a product pass the method on. Mixing streams of different methods in a splitter is done in the flowsheet's.

**Older results that show another temperature:** only the products and side draws of a column with its own method, and what a splitter makes of them. A design specification on the temperature of such a stream now means the column's temperature.

## A solver error found and corrected

A recycle that boils or is at its dew point (the distillate of a total condenser, returned to the feed) could lose its heat of evaporation with the default solver, **also without any own method**. The answer looked converged.

| 1-butanol and water, 30 % of the distillate returned | Default solver before | Now | Direct substitution |
|---|---|---|---|
| Reboiler, kW | 8,493 | 9,402 | 9,402 |
| Energy balance, kW | -909 | 0 | 0 |

The solver flashed the returned stream again at its temperature and pressure, and there a boiling liquid can also be a vapour. Where the heat content would jump by that, it now keeps the vapour fraction. **Worth a new run:** older plants with such a recycle whose energy balance does not close.

## Also changed

| What | Why |
|---|---|
| "Material balance" in the Results | it asked for 1e-6 kmol/h whatever the size. Now it is judged against the plant's feeds, on the solver's own line (0.01 % unless changed), and says how closely feeds and products agree |
| A dry gas with Henry's law has a P-H flash | the calculation stopped with an error: it asked for the boiling point of a gas |
| The screen takes gases with water in NRTL, UNIQUAC, Wilson and the ideal solution | the engine could, the screen refused |
| A message on the size of a drum | it named a field of the program |

## Ready for step E4 (salts)

- `src/thermo/method-scope.js`: one table says what each method can describe. "PITZER" is in it, marked as not built.
- NRTL refuses a salt; Pitzer refuses a stream without water, or with more than 1 mol % of a substance that the ion data do not know. **The 1 % is a placeholder,** E4 sets it.
- What surely arrives is checked before the solve; the rest at the border. Both messages name the unit, the stream, the substance and what to do. E4 marks a salt in the system's list `electrolyte`.
- **A stream between two units with Pitzer never touches the flowsheet's method.** Tried with a stand-in: a flowsheet whose own method can calculate nothing, with a recycle.
- **E4 must still solve:** a method must know every component of the flowsheet, so Peng–Robinson cannot be built beside a salt, even where no salt arrives.

## Checked

- Every kind of unit against flashes done by hand, in at the unit and out at the next one; energy closed; the same method gives the same digits (`test/own-method.test.js`).
- Recycle with three convergence methods, two liquids, boiling liquids, crystals, energy streams, a design specification, heat targets, cost, a section of the plant, save and open.
- The release replay: 7 of 7 cases. It caught a first version of the correction above that stopped the closed CO2-to-methanol plant; now that plant gives the numbers of the main branch.
- The screen in a browser, light and dark, down to 375 px: `node scripts/check-own-method-screen.mjs`. Pictures: `docs/ui-review/2026-12-30-own-method/`.

## To decide

Nothing.
