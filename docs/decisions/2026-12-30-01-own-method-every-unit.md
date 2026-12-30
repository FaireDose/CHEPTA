# 2026-12-30-01: Every unit may have its own property method

Branch `claude/own-method-every-unit`. Decided by the maintainer on 2026-12-29: "Yes, every unit should have its own property method", as the column has. It comes before step E4 of proposal 0035 (ions in the flash).

## In short

- **Each unit's form has a line "Property method: as the flowsheet".** Open it and choose another method for this unit only.
- **Energy stays right:** where a stream enters or leaves, its flows, pressure and enthalpy are kept. Only its temperature changes, and the Results show both temperatures.
- **Nothing old changes:** the example projects and three columns with their own method give the same digits as before.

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

## What to know

**The stream table is in the flowsheet's method.** The CO2 leaves the last cooler at 40 °C, and the table says 18.2 °C, because NRTL's ideal gas has that temperature at the same enthalpy. The table therefore has a second row, "Temperature in the unit it leaves".
A border at low pressure changes little (1.3 K at 1.1 bar).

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
- **E4 must solve two things:** (1) a method must know every component of the flowsheet, so Peng–Robinson cannot be built beside a salt, even where no salt arrives; (2) a stream between two units with Pitzer is written in the flowsheet's method, which then
  has to be Pitzer.

## Checked

- Every kind of unit against flashes done by hand, both ways; energy closed; the same method gives the same digits (`test/own-method.test.js`).
- Recycle with three convergence methods, two liquids, boiling liquids, crystals, energy streams, a design specification, heat targets, cost, a section of the plant, save and open.
- The screen in a browser, light and dark, down to 375 px: `node scripts/check-own-method-screen.mjs`. Pictures: `docs/ui-review/2026-12-30-own-method/`.

## To decide

**Which temperature should the stream table show first for a stream that leaves a unit with its own method?** Recommended: the one of the unit it leaves, because it is the temperature you typed; it would also solve point (2) for the salts.
