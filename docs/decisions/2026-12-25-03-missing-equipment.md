# 2026-12-25-03: prices for equipment that had no route

Branch `claude/cost-missing-equipment-c2f`. Records, scripts and documents only, nothing in `src/` except licence lines.

## Part 1: written before the test

Committed before the script was run. Later changes are listed in Part 2.

### The pass rule

- A shown price of 100 means a real price from 40 to 160: calculated over real, less one, from −37.5 % to +150 %.
- **A kind passes when at least 8 of 10 real prices are inside,** with at least five prices from two sources. Five or more from one source: "passes, one
  source". Fewer than five: "too few to judge", with the numbers shown.
- Also reported: the share within ±30 % and the median error without its sign. Nothing is fitted.
- A formula without a real price of the same thing is recorded as **"not tested"** and may not set a price.

### Two routes

1. **Printed formula.** Only from US Government documents, which are free of copyright in the US. Used inside the printed size limits only.
2. **Real prices,** by the accepted method (docs/COST_METHOD.md, steps 5 to 7): each price is predicted from the other sources only, at most a factor of 2 outside
   their sizes. A source is who gave the price: a vendor, a contractor or a federal office.

### Which formula, chosen without looking at an error

Where two documents have a formula for one kind, the one for a single machine is taken before the one for a whole section.

| Kind | Chosen formula | Real prices to test it |
|---|---|---|
| Refrigeration units, air-cooled, 10 to 174 tons | EPA manual, Eq. 2.26, at its warmest level, 40 °F | federal contracts for air-cooled water chillers that print the number of units |
| Belt conveyors, 18 to 36 in, to 100 ft | Bureau of Mines IC 9170, flow by width as printed there | Aden 2002, Humbird 2011, one federal contract |
| Dryers, 4 to 400 t/d | Bureau of Mines IC 9143, small dryers | two quotes |
| Centrifuges, by solids | IC 9143, screen bowl | one quote |
| Thickeners, by area at 0.77 m² per t/d | IC 9143 | one price |
| Bag filters, large | EPA manual, Figure 1.12, with the constant that fits its own line | one quote |
| Dust collectors, complete | EPA manual, Figure 1.8, cloth area at 7 ft/min, the value of Table 1.1 for paint pigments, iron oxide, plastics and silica; fan and bags are not in it | federal contracts that print the number |
| Compressors | the formula accepted for a test in decision 2026-12-25-01 | the two old prices and five new ones, inside 450 to 3,000 kW |
| Stainless vessels | the same decision | one reactor |

Recorded, "not tested": crushing, impact crushing, grinding and roller mill sections, vacuum and sand filters, rotary kilns, long conveyors, feeders, trommels, vibrating
screens, venturi scrubbers.

By real prices only: solid-fuel boilers, steam turbine-generators, belt filter presses, cooling towers, pressure filters; and beside the formula conveyors and refrigeration units.

### Settings

- Money: BLS series WPU114 for machinery, boilers and turbines, as in `prices.json`; extended to 1984 for the formulas. A price of 2026 is not moved.
- A contract counts only when it prints the number of units. Texts in the singular are shown, not counted. One conveyor is counted although its text is in the singular; it is marked.
- An undated quote of a project that ran from 2011 to 2015 is put in 2013.
- Slope where the prices give none: Harris 2013, Table 5-1 (0.8 solids, 0.6 packages).

### What was known before

All prices were read while they were collected. For four an error had been estimated by hand: the press of Aden 2002 against EPA (about −14 %), its thickener (about −23 %), its
bag filter (far too low) and the 10,000 hp compressor. They are marked `known_before`. **Kept aside, never compared with anything:** all others.
