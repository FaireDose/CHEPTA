# 2026-12-25-09: the price of a tank with a mixer, as a sum of parts

Branch `claude/cost-mixing-tanks-c2k`. Records, scripts and documents only, nothing in the engine or the interface.

## Part 1: written before the comparison

Committed with the records and the script before the script was run on any price. Only its option `--weights`, which reads no price, had been run.

### The rule

> price = vessel (with jacket or coil) + mixer with motor and gear

| Part | How | Its prices |
|---|---|---|
| **Vessel, 45 m³ and more,** stainless | by weight: the line through all like prices, ln(price) against ln(kg) | 19 large stainless tanks without a coil, of six US reports |
| **Vessel below 45 m³,** stainless | by weight, 10 bar, length 3 times the diameter (section 9 of COST_METHOD.md) | EPA's five stainless pressure vessels, 0.7 to 103 m³, divided by 1.36 |
| **Jacket** | more weight: 4 mm of plate around 80 % of the cylinder and the bottom | the same line |
| **Coil** | a factor on the vessel: real prices of the four tanks with a coil over the line of the tanks without | the same reports |
| **Mixer** | by motor power, the line through all like prices | top-mounted mixers with shaft and gear, stainless |

- **Weight of a tank:** cylinder full of water, wall from the head of liquid plus the design pressure (ASME formula, 137.9 MPa, weld factor 0.85), at least 6 mm; up to 0.1 bar a flat bottom and a 5 mm roof, above that two
  rounded ends; 15 % for nozzles and supports. Vacuum: the formula of Windenburg and Trilling (US Navy, 1934) with a factor of 3 on collapse, rings one diameter apart, 10 % weight for the rings. Height = diameter where the
  source prints no shape. Tanks by volume are shown beside it.
- **Alike:** stainless with stainless. **Apart:** side-mounted mixers, propellers at 1,800 rpm, slow mixers for flocculation, submersible mixers, EPA's small mixers (no material printed), carbon steel, glass-lined units,
  and horizontal mud mixers.
- **Why the line and not the three nearest prices,** the usual rule of COST_METHOD.md: few and scattered prices make "three nearest" jump, as decisions 2026-12-24-02 and 2026-12-25-08 found. The three nearest are shown beside it.
- **Limit:** no price more than a factor of 2 outside the weights or powers of the like prices.
- **Country:** every part comes from prices of the same country. No factor from one country to another. The US prices set the US level, Ukrainian prices the Ukrainian one.
- **Money:** as before: dollars of the day, then WPU1072 for vessels and complete units, WPU114 for mixers, to 2025.

### The tests

| Test | Left out |
|---|---|
| US: mixers by power; large tanks by weight | the whole report. Quotes of 2009 printed in the report of 2018 count as the report of 2011 |
| US: a tank with its mixer: 11 tanks for which one report prints both real prices (48 to 3,785 m³) | the whole report |
| US: the six complete skids with jacket (0.08 to 30 m³) | the whole report. The mixer powers are those printed for these vessels |
| Ukraine: tanks without pressure, by weight | the whole buyer |
| Ukraine: four complete fermentation and mash tanks of 22 to 120 m³. Weight from the printed walls; mixer 3 kW (for 22 m³ not printed, 3 kW taken) from the one Ukrainian shaft mixer. The real price holds installation and removal of the old tank, the calculated one does not | – |
| Ukraine: glass-lined units, direct: the line of the other buyers' units by volume | the whole buyer |

**Pass:** calculated over real, less one, between −37.5 and +150 %, for at least 8 of 10, with at least 5 prices from 2 sources. Five or more from one source: "no full pass". A refused price is counted as refused.
**Nothing is changed after the result is seen.** What is added later is marked and is in no verdict.

### Known before

- **No US result here is blind.** The coordinator had tried the mixers (one line: 15 of 17 inside, median 20 %), six large tanks by volume, and the sum for 300 m³. All US prices except the three of Gwinnett and Santa Fe were known.
- While I typed the 80 hp mixer of the 2018 report I saw that it is well below the coordinator's line.
- **New, their error not known:** the mixers of 0.75, 8, 80 and 15 hp; Wooley's tank of 1,000 m³; all Ukrainian units.
- **The Polish units are the blind test.** They were not opened. Frozen command, prices of Poland only:
  `python validation/python/tanks_with_mixers.py --file FILE --country PL`
