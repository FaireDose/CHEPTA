# 2026-12-25-04: prices for compressors, crushers, conveyors and small gas boilers

Branch `claude/cost-compressors-crushers-c2g`. Records, scripts and documents only, nothing in `src/` except licence lines.

## Part 1: written before the test

Committed before the script was run on any real price. Later changes are listed in Part 2.

### The pass rule

- A shown price of 100 means a real price from 40 to 160: calculated over real, less one, from −37.5 % to +150 %.
- **A kind passes when at least 8 of 10 real prices are inside,** with at least five prices from two sources. Five or more from one source: "passes, one
  source". Fewer than five: "too few to judge", with the numbers shown.
- Also reported: the share within ±30 % and the median error without its sign. Nothing is fitted.

### Which formula, chosen without looking at an error

| Kind | Chosen formula | Shown beside it |
|---|---|---|
| Lubricated screw compressors, packaged, electric, 10 to 5,000 cfm | US Department of Energy (DOE) 2016, Eq. 18 (fixed speed) and 19 (variable speed): made for the US level | the European study of 2014 it was scaled from |
| Oil-free, 13.5 to 360 kW | European study of 2017, Eq. 7: a price to the end customer, and DOE itself draws no conclusion on its own oil-free prices | DOE, Eq. 20 |
| Small piston compressors, 5 to 100 cfm | DOE, Eq. 22 | – |
| Belt conveyors, 18 to 36 in, 10 to 100 ft | Bureau of Mines IC 9170, as in decision 2026-12-25-03 | – |
| Impact crushers | Bureau of Mines IC 9143: the 20 % of the crushing section that it prints for the primary crushers, 16 hours a day | – |
| Gas hot-water boilers, 300 to 5,800 kBtu/h (condensing: to 2,000) | DOE 2016, the lines of Figures 5.5.1 and 5.5.2 | – |

By real prices of others (docs/COST_METHOD.md, steps 5 to 7): plant air compressors, reciprocating gas compressors, centrifugal compressors, filter presses, motors, and the Army's
trailer-mounted compressors against real orders.

### Settings

- **Efficiency: d = 0,** the average machine of the market in both documents. (The coordinator's look had used DOE's level EL 2.)
- **DOE's compressor price is what the maker's first customer pays.** The document names the way to the end customer (distributor, sales tax) but prints no number; its chapter 6 is on a site
  that refuses downloads. Nothing is added, so it should read somewhat low.
- **For boilers DOE prints the number:** 1.39 for the wholesaler. The contractor's 1.52 and the sales tax are left out, because a purchased price is wanted.
- **The factor 1.5 for variable speed** in the European study of 2014 belongs to the whole price, not to the last term as printed: its own table says 27,321 € for 120 l/s; on the whole it gives
  27,424, as printed 25,574.
- **Flow from motor power** where a contract prints only the power: 4.7 cfm per hp, the median of four printed pairs; piston machines 3.14, the only printed pair.
- **Army book:** the compared value is the list price less the book's own 7.5 % discount, **without tax and freight.** They are list prices, not contracts. All its rows are one source; for filter presses
  its two makers count as two. A row with a hopper, feeder, bin, screen or chassis with other machines is not a single machine. Rows without a named maker are not used.
- **Contracts count only when the number of units is printed,** in the text or in a quantity field. The others are shown, not counted.
- **Money:** BLS series WPU114; prices in euros by Eurostat C2813, then 1.13 $/€. A price of 2026 is not moved.
- Sizes outside a formula's printed limits are not counted.

### What was known before

All prices were read while they were collected. The coordinator had compared the DOE and European formulas with Ukrainian contracts, and the conveyor formula with 17 Army rows: all Army conveyors inside the
limits are marked `known_before`. For five reciprocating gas compressors the prices in money of 2025 had been worked out by hand and looked close to each other: marked as well.
**Never compared with anything:** all others.
