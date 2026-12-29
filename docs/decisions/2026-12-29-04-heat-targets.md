# 2026-12-29-04: how much heating and cooling a plant needs at least (proposal 0031, steps A1 and A2)

Branch `claude/heat-targets-a1-a2`. Asked through the coordinator; the proposal and its nine decisions were accepted on 2026-12-03.

## In short

- **CHEPTA now says how much heating and cooling a solved flowsheet needs at least,** beside what it uses, and which heaters, coolers and exchangers stand on the wrong side of the pinch.
- **Both open worked examples come out exactly.**
- **The largest plant at hand** (CO2 to methanol) heats with 63.7 MW; 54.0 MW would be enough at 10 K.
- It gives numbers and curves. The Energy page (A3), several utilities (A4), the network design (A5, A6) and the tube side (B1, B2) come later.

## Worked examples

| Example | Source's answer | CHEPTA |
|---|---|---|
| Northwestern wiki, 20 K | 2900 kW, 600 kW, shifted pinch 90 °C | the same |
| Linnhoff et al., printed by Westphalen and Wolf Maciel (1999), Table 1, 10 K | 20 000 and 60 000 kJ/h, 85 °C | the same |

The same article's Table 2: real hydrocarbon mixtures with a phase change (a comparison, not a pass mark). All duties together are about 980 000 kJ/h.

| kJ/h | Article (HYSIM, Peng-Robinson) | Independent calculation (`thermo`, Peng-Robinson) | CHEPTA (Peng-Robinson) |
|---|---|---|---|
| Heating | 5 883 | 5 323 | 5 056 |
| Cooling | 45 882 | 45 876 | 45 807 |

The heating is a small difference between large duties: 0.1 % of the duties moves it by almost 1 000 kJ/h. That explains the spread; with constant heat capacities it would be 20 000.

## What it finds

Smallest temperature difference 10 K.

| Flowsheet | Heats with | Enough | Cools with | Enough | What stands wrong |
|---|---|---|---|---|---|
| Benzene and toluene column (new: `examples/heat-targets-benzene-toluene`) | 3 144 kW | 2 599 kW | 3 071 kW | 2 526 kW | the feed heater heats below the pinch (400 kW), the bottoms cooler cools above it (145 kW) |
| `examples/tpa-recrystallization` | 225.6 kW | 225.0 kW | 49.3 kW | 48.8 kW | almost nothing: its waste heat is too cold |
| `examples/heater-flash` | 678 kW | 678 kW | 0 | 0 | nothing: there is no heat to recover |
| CO2 to methanol, Campos et al. (`validation/data/columns/lab-requests-0.6.3/plant-vl-boilup`), reactors left out | 63.7 MW | 54.0 MW | 189.6 MW | 179.9 MW | coolers HE1 and HE3 cool above the pinch (11.0 MW); HE2 and HE4 carry 7.8 MW across it; HE5 works with only 2 K and takes 9.1 MW back |

Most projects in `examples/` heat one block and cool none, so nothing can be recovered; that is why the column example was added.

## Choices made

| Choice | Why |
|---|---|
| **The cost engine and the targets read one list of duties** (`src/flowsheet/heat-duties.js`) | the same names and numbers; the code moved out of `src/cost/utilities.js`. No cost changes, with one exception: a reboiler that would have to cool (or a condenser that would have to heat) was passed over in silence and is now named as undecided |
| A load at one temperature is taken exactly, not spread over 0.1 K as the proposal says | no invented width; two streams that just meet the smallest difference still exchange |
| Curves are followed to 0.02 K, not to 1 % of the heat | a 1 % error of the duties can be larger than the target itself |
| A crystallizer, an extractor and a heated stage are counted at their own temperature; an evaporator with its first effect | the proposal did not name them; the cost engine counts them |
| Heat that one block gives to another counts on both sides or on neither | else a target would ask for heat that the plant already has |
| A column whose curve cannot be followed is taken at the outlet's temperature, with a warning | the target can then only be too high. The shortcut column's reboiler always is, because it has no stage above |
| An own request `heat_targets` (also the assistant's tool, and `chepta heat`), not a switch inside `solve_flowsheet` | the solved flowsheet is not lost when a target is refused. Both can be added later |
| A reactor that is not at one temperature is refused when taken in | its heat has no single place on the curves (the methanol plant's reactors: 237 to 250 °C) |

A check that holds for every plant: heat above the target = heaters below the pinch + coolers above it + heat carried across it. The tests hold it.

## Sources

- Westphalen and Wolf Maciel, Braz. J. Chem. Eng. 16(3) (1999), [doi:10.1590/S0104-66321999000300006](https://doi.org/10.1590/S0104-66321999000300006), open access (CC BY-NC 4.0): read on 2026-12-29 (the steps, Tables 1 and 2, the results; its equations are pictures and were not read).
- Northwestern University Process Design wiki, "Pinch analysis": **not read again in this session.** The site answered with an error and a certificate of another name. The example's data are those that proposal 0031 wrote down when it was read on 2026-12-03.
- Independent calculation: `validation/python/reference_heat_targets.py`, by another road than the cascade, with the open libraries `thermo` 0.6.1 and CoolProp 8.2.0.

## To check

- The Northwestern example's four streams against the page, when the site answers again.
- Table 2 of the article against `validation/python/reference_heat_targets.py`.

## To decide

Nothing blocks this step. The next one is the Energy page (A3), as the proposal says.
