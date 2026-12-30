# 2026-12-30-08: steam at several pressures, cooling water and refrigeration (proposal 0031, step A4)

Branch `claude/several-utilities-a4`. The least heating and cooling ([2026-12-29-04](2026-12-29-04-heat-targets.md)) and the operating cost do not change by a digit.

## In short

- **You list what your site has:** steam levels, a fired heater, hot oil, cooling water, chilled water, refrigeration, each with its price.
- **CHEPTA says how much of each you need at least,** the cheapest that is hot or cold enough first, and what it costs in a year.
- **Beside it stand** today's plant, one hot and one cold utility only, and your own design of exchangers.
- **Every heater and cooler gets its utility,** also in "Try heat exchangers".
- **Who wants one utility only presses nothing.** The page then has one more line with a button.

How to use it: [ENERGY_USE.md](../ENERGY_USE.md#steam-cooling-water-and-refrigeration). Pictures: [the benzene plant](../ui-review/2026-12-30-several-utilities/1-benzene-plant-dark.png), [the levels on the curve](../ui-review/2026-12-30-several-utilities/2-levels-on-the-curve.png), [phone](../ui-review/2026-12-30-several-utilities/3-phone.png).

## The benzene plant (`docs/images/hda-plant`), 10 K

| kW | Today | Least, one hot and one cold | Least, all utilities | With 4 exchangers |
|---|---|---|---|---|
| Fired heater | 11 740 | – | – | – |
| Steam, 11.4 bar | 2 407 | 2 137 | 2 090 | 2 138 |
| Steam, 2.4 bar | 230 | – | 47 | – |
| Cooling water | 15 435 | 3 196 | 3 196 | 3 196 |
| **$ a year, gas price of the USA** | **2 720 000** | **435 000** | **435 000** | **435 000** |
| **$ a year, gas price of Germany** | **9 050 000** | **1 380 000** | **1 380 000** | **1 380 000** |

Assumed: steam and fired heater get 85 % of the gas's heat; cooling water 0.05 $/m³, **an invented price**; 7 884 hours.
The hot gas behind the reactor can do the fired heater's work while the plant runs. A start-up heater is still needed; its cost is not in these numbers.

**Two levels cost the same as one here,** because steam from a gas boiler costs the same per kWh at every pressure. Levels save money only when your low-pressure steam is cheaper, for example behind a turbine. Then type its price.

## Published examples

| Source | Printed | CHEPTA |
|---|---|---|
| NPTEL lecture 31, Table 5.8, 10 K: steam at 252 and 192.85 °C | 4.75 and 5.25 kW; new pinch 192.83 / 182.83 °C | 4.744 and 5.256 kW; 192.85 / 182.85 °C |
| NPTEL tutorial 07, 10 K: cooling at 120 °C and at 35 to 50 °C | 590 and 1 850 kW; new pinch 130 / 120 °C | the same |
| PinchCo case 27, Table 27.3: three steam levels with prices | 15 K: 175, 75, 62.5 kW; 20 K: 212.5, 75, 62.5; 25 K: 250, 75, 62.5 | the same |
| Boğaziçi thesis, Fig. 2.30, 10 K: steam raised at 110 °C | 460 of 2 000 kW | the same |

**Independent calculation:** one linear program for the whole plant (Python, HiGHS). 80 random plants with random utilities and prices, 20 of them not served in full: every amount agrees within 0.00001 kW.

## Choices made

| Choice | Why |
|---|---|
| Cheapest first when all heating (or all cooling) utilities have a price; else the one nearest to the process | without a price nobody knows the cheapest; the answer says so |
| The starting list: steam of 20, 150 and 400 psig (2.4, 11.4, 28.6 bar absolute) | the three headers of the example that the US Department of Energy gives with its steam tools: "a heavy industry site with typical components and common operating conditions". If the machine list has steam levels, those are taken |
| Coolants from the machine list: 20 to 30, 5 to 15, -10 to 0 °C | one set of numbers in CHEPTA |
| No price by itself. Steam "85 % from gas", refrigeration "kW per kW of power", or $/t, $/m³, $/GJ | 85 % is "typical best practice" for gas boilers in the same document, on the same heat content as our gas prices. The gas price is chosen by you, and is the one of the Cost page |
| One utility for the whole duty of a heater or cooler | that is one machine. Two heaters in a row can take two levels |
| Steam counts with its heat of condensation only | as in the operating cost |
| A fired heater is hot enough for everything | as in the operating cost. The heat of its flue gas is not counted |
| Steam made by the plant is included | it follows from the same calculation. It is an income only when you add it to the list, as in the operating cost |
| Saved as `heatIntegration.utilities`, project format 15 | 15 is not released |

## How the operating cost and the Energy page agree

The operating cost stays as it is. It gives each heater the lowest steam level that is 10 K hotter, and each cooler the first of cooling water, chilled water and brine.
With the same levels and 10 K the column "Today" gives the same utility, kW and money for every heater and cooler. A test holds this on the benzene and toluene column. They can differ when:

- you type another smallest difference than 10 K;
- a cheaper steam is hotter (the operating cost does not look at prices);
- a cooler comes closer than 10 K to its water somewhere inside (the operating cost looks at the outlet only);
- no steam levels are given in the machine list: the operating cost then takes steam 25 K above each heater;
- reactors or streams are left out on the Energy page.

## Sources (read on 2026-12-30)

- NPTEL, IIT Roorkee, Process Integration, module 5: [lecture 31](https://archive.nptel.ac.in/content/storage2/courses/103107094/module5/lecture6/lecture6.pdf), [tutorial 07](https://archive.nptel.ac.in/content/storage2/courses/103107094/module5/lecture6/Multiple%20utilities.pdf). Free course material.
- D. Declercq, PinchCo, [case 27](https://pinchco.com/images/site/case27-pinchanalysisincaseofmultipleutilities.pdf). Free to read. Its cooling at 25 K is not compared: water of 5 to 6 °C cannot cool to 25 °C with 25 K between them, and CHEPTA says that 50 kW are not served.
- F. Özgülşen, MSc thesis, [Boğaziçi University](https://digitalarchive.library.bogazici.edu.tr/bitstreams/3c9203a0-8d66-4b55-bcf1-6806eb59b5cf/download) (1988), pages 92 to 101. Open repository. The stream table is a scan, read by eye; its heating of 600 kW and cooling of 2 000 kW come out, which confirms the reading.
- US Department of Energy, [Steam System Tool Suite, Introduction Guide](https://www1.eere.energy.gov/manufacturing/tech_assistance/pdfs/steam_intro_tool_guide.pdf) (2009), pages Welcome-1, SSAT Module-6 and Module-23. Work of the US government.

## Left out

- The least cost of steam, turbines and boiler together; steam let down from one level to the next.
- The flue gas of a fired heater; warming the water before steam is raised.
- Heat pumps.
- Two levels in one heater without drawing two heaters.
- A price for cooling water: no open statistic exists, so you type it.

## To check

- Table 5.8 and Fig. 5.38 of NPTEL lecture 31 against the first test of `test/heat-utilities.test.js`.
- The words of the new part: is the difference between "Today" and "Least" clear?

## To decide

Nothing blocks this step.

## Checks

- `test/heat-utilities.test.js` (12 tests): the four printed examples, the 80 random plants, the limits (one level, a level exactly at a pinch, one that is not hot enough), prices by hand, the operating cost, designs, requests, command line, page.
- `scripts/check-heat-utilities-screen.mjs`, run by hand in Chromium: mouse, keyboard, touch, files, 375 to 1680 px, light and dark, contrast, text size. CI does not run it.
- One older test was changed: `test/energy-view.test.js` lists the keys of the Energy settings in the file schema, and `utilities` is new there.
