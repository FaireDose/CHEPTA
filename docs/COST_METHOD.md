# How CHEPTA estimates a cost

For a chemical engineer. Every step can be repeated with a calculator. Money is US dollars of 2025, for one unit, unless it
says otherwise.

**Read this first.** The accepted rules are built into CHEPTA (`src/cost/`); [section 16](#16-what-is-accepted-proposed-and-built) says which, and [COST_USE.md](COST_USE.md) how to ask for a cost. The method was tested on published prices on 2026-12-24, and
no kind of equipment came out "good". The built-up exchanger price was redone the same day and meets the ±60 % target for ordinary exchangers,
narrowly ([decision](decisions/2026-12-24-04-exchanger-built-up.md)); the maintainer accepted it on 2026-12-25. The measured errors are in [section 13](#13-how-far-off-it-is), the full result in
[the price test](decisions/2026-12-24-02-price-test.md).

**The target is ±60 %** for each kind of equipment and for the whole plant (the maintainer, 2026-12-24): a shown price of 100 means a
real price from 40 to 160, for at least 8 of 10 prices. Some ranges in the worked examples are older; the program uses this one.

Each step carries one of three marks:

- **Accepted:** the maintainer agreed to it in [proposal 0032](../proposals/0032-cost-estimation.md).
- **Reading:** the accepted text left it open; it was fixed in writing before the test (commit `c0d620a`).
- **Proposed:** suggested by the test, waiting for a decision.

This page was written after the test, from that fixed text. The method did not change.

## 1. The way from flowsheet to plant cost

CHEPTA knows the size of each item from the simulation. Published prices of similar items are moved to that size and to
today's money, which gives a purchase price with a range. A factor adds the installation. More factors add the rest of the plant.
A second route goes straight from all the equipment to the plant, as a check.

The step from the flowsheet to sizes is built: [models/machines.md](models/machines.md). So is the way from there to the plant total: [models/cost.md](models/cost.md).

```mermaid
flowchart TD
    A["Flowsheet: size, pressure, material of each item"] --> B{"Published prices for it?"}
    B -->|yes| C["Move each price to today and to this size"]
    B -->|no| D["Next kind of evidence, or no price"]
    C --> E["Purchase price with a range"]
    D --> E
    E --> F["Route 1: factor of each type of equipment"]
    E --> G["Check: one factor for solids, mixed or fluids"]
    F --> H["Plant cost by type with its range, the check beside it"]
    G --> H
```

## 2. Size of the item

| Item | Size used | Unit |
|---|---|---|
| Vessels, tanks, column shells | volume V | m³ |
| Exchangers | heat transfer area A | m² |
| Pumps, blowers | volume flow | m³/h |
| Pumps from 7 to 34 bar | flow × discharge pressure | kW |
| Compressors, agitators | shaft power | kW |
| Trays, support plates, distributors | area of the column | m² |

**Why:** a price is only compared with prices given in the same measure. A blower priced by power is never compared with one priced
by flow. (Reading.)

## 3. Which prices are used, and which are refused

**Used, in this order** (accepted). A lower kind is used only where the ones above it are empty.

| Kind | What it is |
|---|---|
| A | a published real price: a quote, an average of quotes, a purchase, a contractor's own project prices |
| B | a formula that a public laboratory fitted to quotes, only inside its limits |
| G | a formula printed in a free paper that passed its test (section 17; accepted 2026-12-25) |
| C | a similar part that has real prices, such as a support plate for a tray |
| D | a price built up from weight, material price and work |
| E | the output of a cost program or a textbook table: **shown for comparison only, never used** |
| F | a price the user types in: it wins when there is one |

**Refused** (accepted): web shops (allowed since 2026-12-26 as a comparison only), cost guides, confidential files, paywalled books, and any price without its size and year.

**One family** (reading) is one kind of equipment, one class of material, and ordinary or high-pressure service.

- An item with an extra part in its description (coil, jacket, agitator) stays out.
- **Proposed:** goods made in series (air receivers), floating roofs, small propeller mixers and complete packages each form their own family.
- The same printed price counts once.
- The records, each with source and page, are in [prices.json](../validation/data/cost/prices.json). The rules for taking them
  are in [DATA_RULES.md, section 14](DATA_RULES.md#14-equipment-prices-factors-and-indexes-proposal-0032-step-c1).

## 4. Purchased and installed prices

A **purchased** price is the item at the factory gate. An **installed** price also holds delivery, erection and the
contractor's profit. The two are never mixed (accepted).

The prices of the US Environmental Protection Agency (EPA) are installed. To compare them with the others:

> purchased = installed / 1.36

EPA prints 1.36 as the average of its own multipliers, which run from 1.03 to 1.73 (packed tower manual, PDF page 88). It does not
print them by type of equipment. That spread is carried into the range in step 7. (Reading.)

**Why:** without this the installation would be counted twice.

## 5. Moving a price in size

> C₂ = C₁ (S₂ / S₁)ⁿ

| Symbol | Meaning | Unit |
|---|---|---|
| C₁, C₂ | known price, wanted price | $ |
| S₁, S₂ | their sizes, in the same unit | see step 2 |
| n | exponent: how fast the price grows with size | – |

**Where n comes from** (accepted): the family's own prices, when there are at least three and the largest is three times the
smallest. It is the slope of the straight line through ln C against ln S:

> n = Σ (x − x̄)(y − ȳ) / Σ (x − x̄)², with x = ln S and y = ln C

Otherwise n is the value of Table 5-1 in Harris 2013 (PDF page 25): 0.7 for vessels, tanks and exchangers, 0.8 for pumps,
0.6 for compressors and blowers, 0.5 for agitators. That report takes them from a study of 1994, not from quotes.

**Limit** (accepted): a price is moved at most to half the smallest or twice the largest size of the family. Beyond that: no
price.

## 6. Moving a price in time and currency

> C(2025) = C(year) × I(2025) / I(year)

I is the yearly mean of a price index of the US Bureau of Labor Statistics (accepted). Each kind of equipment has its own:

| Equipment | Series | 2009 | 2012 | 2021 | 2025 |
|---|---|---|---|---|---|
| Vessels, tanks, columns and their internals | WPU1072, metal tanks | 191.450 | 191.525 | 262.212 | 388.817 |
| Exchangers | WPU1075, heat exchangers and condensers | 247.225 | 264.392 | 349.079 | 494.102 |
| Pumps, compressors, blowers, agitators | WPU114, general purpose machinery | 199.158 | 213.875 | 265.490 | 358.370 |

All years are in [indexes.json](../validation/data/cost/indexes.json). **Why not one index for all:** tanks doubled in price from
2012 to 2025, general machinery rose by two thirds.

One euro is 1.129983 $ in 2025 (European Central Bank, yearly mean). A price printed in euros first moves with the European index, then
changes currency. No correction is made for the country, because no open one was found.

Plastic items have no index. They have no price in today's money.

## 7. The price and its range

**Price** (accepted; "three" is a reading): take the three prices nearest in size. Move each to the wanted size with step 5. The price is
their geometric mean, the cube root of their product.

**Range:** how far the family's prices scatter about their line. It is built to hold 8 of 10 (reading):

> h = t s √(1 + 1/m)
>
> low = price × e^(−√(h² + (w ln(1.73/1.36))²)), high = price × e^(+√(h² + (w ln(1.36/1.03))²))

| Symbol | Meaning |
|---|---|
| s | scatter: √( Σ (distance of ln C from the line)² / f ), no unit |
| f | number of prices − 2, or − 1 when n comes from Harris |
| t | Student's factor for 8 of 10: 3.078, 1.886, 1.638, 1.533, 1.476, 1.440, 1.415 for f = 1 to 7; 1.28 for very many |
| m | number of nearest prices used, usually 3 |
| w | share of EPA prices among them, 0 to 1 |

- The range is never narrower than −30 % / +30 % (accepted).
- One price only: −40 % / +60 % (accepted).
- **Proposed:** never narrower than −40 % / +60 % when all prices come from one source.

## 8. When there is no price

The next kind of evidence of step 3 is used, with its own range and its name beside the price (accepted). If there is none, the
item is called "missing". It is never counted as zero. The plant total then reads "at least ..." and is not used to compare
routes.

For geared compressors kind B gives (Weiland 2019, PDF page 12), without the motor, in 2017 dollars:

> C = 1,230,000 × P^0.3992, with P the shaft power in MW, 1.5 to 200 MW, −40 % / +48 %

It rests on quotes for carbon dioxide at 245 to 345 bar. **Proposed:** use it for nothing else; it missed both ordinary
compressors in its size range.

## 9. Higher pressure: wall, weight, price

**Wall** of the cylinder, by the thin-wall formula of the ASME vessel code (printed in NRC document ML040150682, PDF page 179):

> t = P R / (S E − 0.6 P) + c, valid up to P = 0.385 S E and t = R/2; above that t = R (√((S E + P)/(S E − P)) − 1) + c

**Wall** of the two rounded ends (2:1 ellipsoidal; same document):

> u = P D / (2 S E − 0.2 P) + c

| Symbol | Meaning | Value | From |
|---|---|---|---|
| P | design pressure, MPa (10 bar = 1 MPa) | wanted | flowsheet or user |
| R, D | inside radius, inside diameter, m | from the volume | V = (π/4) D² L + (π/12) D³ |
| L | length of the cylinder, m | 3 D | our own choice |
| S | allowable stress, MPa | 137.9 (20,000 psi), steel SA-516 grade 70 | same document, PDF page 399 |
| E | weld factor | 0.85 to 50 bar, 1.0 above | values: same document, UW-12; the 50 bar limit is our own choice |
| c | corrosion allowance, m | 0.0015875 (1/16 inch); 0 for stainless | US Code of Federal Regulations, 46 CFR 54.01-35 |

The wall is never less than 6 mm (our own choice).

**Weight:**

> W = [π (D + t) t L + 2 × 1.084 (D + u)² u] × 7,850 × 1.15

W is in kg, t is the wall of the cylinder and u the wall of the ends, both in m and with corrosion. 7,850 kg/m³ is steel, and 1.15 allows for
nozzles and supports (our own choice). 1.084 D² is the surface of one rounded end.
The formula gives 36,300 lb for a vessel whose weight Nexant 2008 prints as 36,900 lb.

**Price:** steps 5 and 7 once more, with weight in place of volume. The line comes from the nine ordinary carbon steel vessels.

**Why weight:** a thick vessel has the same volume as a thin one but far more steel. (Accepted as a route to test. **It failed the test,**
see section 13. **Proposed:** no price above 21 bar.)

## 10. The built-up exchanger

> price = material at the price a small shop pays + shop hours × what the trade earns per production hour

(**Accepted** by the maintainer, 2026-12-25. The first form of this route failed, always 38 to 93 % too low; this one replaces it. Its result is
in section 13, the whole story in [the decision file](decisions/2026-12-24-04-exchanger-built-up.md).)

**Why this form:** it is how the trade's own accounts add up. Value of shipments = cost of materials + value added. Wages, supervision,
engineering, sales, overhead and profit are all in the hourly rate, so none is added a second time, and no factor is fitted to an exchanger price.

| Part | How | From |
|---|---|---|
| Number of tubes | N = A / (π d L), d = 0.01905 m, L = 6.1 m, unless known | our own choice of tube |
| Shell diameter | D = √(N × 0.866 × (1.25 d)² × 4/π) / 0.95 | geometry, triangular pattern; 1.25 and 0.95 our own choice |
| Shell and channel wall | step 9; 15 % more weight for nozzles and supports | step 9 |
| Tube sheets, two | thickness 0.5 D √(P/S), at least 25 mm | Caputo 2016, Eq. 21 and text |
| Flanges (six), covers (two) | as thick as a tube sheet, 1.2 D wide | our own choice; shapes from Caputo 2016 |
| Channels, two | one diameter long | our own choice |
| Baffles | 10 mm, cut at a quarter of the diameter, which leaves 80 % of the circle; one every 0.6 D, rounded down | distance from Caputo 2016, Eq. 27; the rest our own choice |
| Material price | weight × 2025 value per kg of EU exports / (1 − 0.182), the metal merchant's margin; round parts are cut from squares: × 4/π | Eurostat, [trade-prices.json](../validation/data/cost/trade-prices.json); US Census 2022 |
| Bolts | 2.1 % of all material | US Census 2022 |
| Tube joints | 0.081 h for each rolled end; 0.151 h welded and expanded | Foster Wheeler, Table H-17 |
| Drilling | 0.600 h per metre of hole | the same |
| Cutting, inserting, handling, testing the tubes | 0.551 h per tube | the same, Tables H-3 and H-10: 1.02 h per tube in all, less joints and holes |
| Body: rolling, welding, nozzles, inspection, water test, papers | 11.30 × W^0.4075 h in carbon steel, 21.53 × W^0.4673 h in stainless, W in kg | prices of ordinary US vessels less their plate, divided by the shop rate |
| Seams above 25 mm | 0.638 h per foot at 2 in, with the square of the wall | Foster Wheeler, Table H-17 |
| Shop rate, United States | 110.0 $ per hour in 2022, 123.4 $ in 2025 | US Census 2022, NAICS 332410: value added / production hours; moved with wages (BLS) |
| Shop rate, Ukraine | 6 to 25 $ per hour, 2017 to 2026 | State Statistics Service of Ukraine, activity 25.3 |

Caputo 2016 is A. C. Caputo, P. M. Pelagagge and P. Salini, *Applied Thermal Engineering* 94 (2016) 513-533,
[author copy](https://core.ac.uk/download/53953115.pdf). Foster Wheeler's hours are in Lockheed's report to the US Department of Energy, 1978
([OSTI 6944727](https://www.osti.gov/servlets/purl/6944727), PDF pages 102, 386, 393 and 411 to 413). Every value with its place:
[shop-work.json](../validation/data/cost/shop-work.json).

**Where it may be used (accepted 2026-12-25):** up to 16 bar, carbon steel body, tubes of brass, carbon or stainless steel, about 6 to 400 m². From 21 to 25 bar there is
one price. All-stainless units at ordinary pressure are provisional (2 of 3 inside). Above 25 bar and in other alloys: no price.

**Which route (accepted 2026-12-25):** published prices first (step 3) where at least three like ones exist, of the same country and kind and within a factor of 2
in size. Otherwise the built-up price, with its name beside it, and at the US level the published formula of section 17 beside it as a check. Else no price. The shop rate starts with the United States; the user can
choose another country or type a rate.

## 11. From the item to the plant

### The plant cost: a factor for each type of equipment (accepted)

**This is the plant cost of CHEPTA** (the maintainer, 2026-12-29). Cost per kg, maintenance and ranges rest on it alone. It came within +7, +11 and
+22 % of the three published studies that print a machine list ([decision 2026-12-27-05](decisions/2026-12-27-05-complete-process-studies.md)).

> installed item = purchased price × F
>
> plant = Σ installed items × 1.175 × 1.60

| Equipment | F, carbon steel | F, stainless |
|---|---|---|
| Pumps | 3.1 | 2.3 |
| Pressure vessels | 3.1 | 2.0 |
| Storage tanks, workshop built | 2.6 | 1.8 |
| Tanks built on site | 1.7 | 1.5 |
| Shell-and-tube exchangers | – (2.1 for both, 1999) | 2.2 |
| Columns | 3.0 (1999) | 2.4 |
| Compressors | 1.6 | 1.6 |
| Agitators | 1.6 | 1.5 |
| Solids handling, filters | 1.7 | 1.7 |

The factors are from Table 25 of Humbird 2011 (PDF page 69); those marked 1999 from Table 17 of Wooley 1999 (PDF page 56). All are in
[factors.json](../validation/data/cost/factors.json).

- 1.175 adds warehouse 4 %, site 9 % and extra piping 4.5 %.
- 1.60 adds field costs, engineering, contingency and others, 60 % (Harris 2013, Table 5-3, PDF pages 26-27).
- Working capital is not in it.

**Why stainless is lower:** the item costs more, but its foundation and labour do not.

**Two rules.** F is never applied to an EPA price: it is installed already. For a thick wall, F applies only to what the same item would cost
at ordinary pressure (**proposed**; the sources themselves use the full factor):

> installed = price + (F − 1) × ordinary price

**Proposed:** apply the 17.5 % only to the process areas, as the sources do.

### The check: one factor for the whole plant (accepted)

Shown smaller, beside the plant cost, and named "check". It has no range and never enters another number.

> check = purchased equipment × G

| Plant | G, existing site |
|---|---|
| Solids | 3.05 |
| Solids and fluids | 3.2 |
| Fluids | 3.9 |

G is the sum of the cost shares in Table 3 of the US Energy Information Administration's guide of 2015 (PDF page 11). "Existing site" leaves out
buildings, yard and service facilities; that cut is our own choice.

A plant with solids in some sections is split. Each section takes its own factor, and the plant is the sum.

**No 1.10 for delivery** (out since 2026-12-29). The table of the source has it, but on 92 real fluid plants 3.9 fits 60 within ±30 % and 3.9 × 1.10 only 46.
In the eleven published studies 3.9 without it fits 6, with it 5.

**No factor for a new site** (the choice is out since 2026-12-29). The same table gives 4.0, 4.3 and 5.0. They are too high in all eleven studies, by 19 to 197 %, and
the 92 real plants fit 3.9 better than 5.0.

### The total and its range

If the check differs by more than 30 %, CHEPTA says so (accepted). Look at the largest machines first.

> range = e^(± √((1.2816 × 0.19)² + (ln k)²))

0.19 is the scatter of the factor in 92 real plants (Wijoseno 2023), in ln. k says how good the equipment total is:

| Equipment total good to a factor k of | Range of the plant, 8 of 10 |
|---|---|
| 1 (exact) | −22 % / +28 % |
| 1.3 | −30 % / +43 % |
| 1.6 | −41 % / +70 % |
| 2 | −52 % / +108 % |

**The range belongs to the main way alone** (2026-12-29). Until then the operating cost took the lowest and the highest end of both ways. That mixed two questions: how
well the plant cost is known, and whether a second, coarser formula gives another number. A check that is wrong would have made the range wider, and for a new site
it was wrong in all eleven studies. What the range rests on:

- the equipment total: from the price tests of the machines;
- the step to the plant: 0.19, the scatter of real plants around **one** factor. Factors by type use more knowledge, so 0.19 should not be too small for them. No
  open list of real plants with their machines is known that could prove it. The three studies lie inside: 0.07 to 0.20 in ln, the range at exact equipment is ± 0.24. **0.19 stays** (the maintainer, 2026-12-29).

**What stands beside the process.** Boiler, cooling tower, waste water, electrical supply, control, storage and buildings stand in a checklist with each estimate: drawn, bought, not needed,
left out by the user, or not answered. CHEPTA makes up no size and no price for them. In seven published studies they held 9 to 54 % of the capital. The factors by type hold the wiring and
the instruments **at each machine** (Humbird 2011, PDF page 68) and 1.175 holds a warehouse and the site; a price of steam holds the boiler; a price of electricity does **not** hold the plant's transformers.

**First plant of its kind.** All this is for a proven kind of plant. In one study the first plant needs 2.2 to 2.3 times the investment and its product costs 57 to
90 % more (Swanson 2010, Table 20, PDF page 57). CHEPTA says so with every estimate and applies no factor.

## 12. Worked examples

Computed by `validation/python/cost_examples.py`, which also checks that this page still shows its numbers. The last digits may differ by one if you
use rounded values.

### Example 1: an ordinary vessel, 10 m³, carbon steel, 10 bar

<!-- example: vessel -->
The nine ordinary carbon steel vessels. "Installed" prices are divided by 1.36. The weight is used in example 2.

| Price record | Volume, m³ | Printed price, one unit | Year | Basis | Price, 2025 $ | Weight, kg |
|---|---|---|---|---|---|---|
| `epa-vessel-cs-plint-180` | 0.68 | 17,250 | 2021 | installed | 18,808 | 259 |
| `humbird11-t-533` | 5.11 | 8,000 | 2010 | purchased | 16,548 | 2,103 |
| `epa-vessel-cs-plint-1400` | 5.30 | 32,550 | 2021 | installed | 35,490 | 1,181 |
| `epa-vessel-cs-plint-2000` | 7.57 | 49,234 | 2021 | installed | 53,680 | 1,644 |
| `humbird11-t-904` | 14.38 | 16,000 | 2009 | purchased | 32,494 | 3,468 |
| `epa-vessel-cs-plint-6800` | 25.74 | 71,941 | 2021 | installed | 78,439 | 5,202 |
| `humbird11-t-534` | 34.07 | 8,500 | 2010 | purchased | 17,583 | 6,997 |
| `epa-vessel-cs-plint-27100` | 102.58 | 142,935 | 2021 | installed | 155,845 | 19,595 |
| `humbird11-t-706` | 105.99 | 98,000 | 2010 | purchased | 202,717 | 20,225 |

1. **One price moved to 2025.** `epa-vessel-cs-plint-2000`: 49,234 $ installed, 2021. Index 388.817 / 262.212 = 1.4828. 49,234 × 1.4828 / 1.36 = **53,680 $**.
2. **Slope.** The nine sizes span a factor of 156, more than 3. The straight line through ln(price) against ln(volume) has n = **0.4243** and a scatter s = **0.6791**.
3. **The three nearest prices,** moved to 10 m³:

| Price record | Size, m³ | Price, 2025 $ | Moved to 10 m³ |
|---|---|---|---|
| `epa-vessel-cs-plint-2000` | 7.57 | 53,680 | 60,408 |
| `humbird11-t-904` | 14.38 | 32,494 | 27,849 |
| `epa-vessel-cs-plint-1400` | 5.30 | 35,490 | 46,463 |

4. **Price** = geometric mean of the three = **42,757 $** of 2025, purchased.
5. **Range.** t = 1.4149 for 9 − 2 = 7. t s √(1 + 1/3) = 1.1095. Two of the three are EPA prices: 0.667 × ln(1.73/1.36) = 0.1604. Together √(1.1095² + 0.1604²) = 1.1210, so the low end is e^−1.1210 = 0.326 times the price. The high end is 3.080 times: **−67 % / +208 %**, from 13,936 to 131,682 $.
<!-- end: vessel -->

### Example 2: the same vessel for 100 bar

<!-- example: pressure -->
1. **Size.** 10 m³ = (3 π/4 + π/12) D³, so D = **1.5632 m** and the cylinder is L = 3 D = 4.6896 m.
2. **Wall at 100 bar.** P = 10 MPa, R = 0.7816 m, S = 137.90 MPa, E = 1. t = 10 × 0.7816 / (137.90 − 0.6 × 10) = 59.26 mm; with 1.59 mm for corrosion **60.85 mm**. Heads: 10 × 1.5632 / (2 × 137.90 − 0.2 × 10) = 57.09 mm, with corrosion 58.68 mm.
3. **Weight.** Cylinder π (D + t) t L = 1.4558 m³. Two heads of 2.8514 m² = 0.3346 m³. × 7,850 × 1.15 = **16,163 kg**.
4. **At 10 bar** the same steps (E = 0.85) give 8.29 mm and 2,132 kg: 100 bar needs 7.6 times the steel.
5. **Price from weight.** Line through the nine vessels, price against weight: n = **0.4699**, s = 0.7113. The three nearest in weight:

| Price record | Size, kg | Price, 2025 $ | Moved to 16,163 kg |
|---|---|---|---|
| `epa-vessel-cs-plint-27100` | 19,594.86 | 155,845 | 142,366 |
| `humbird11-t-706` | 20,224.53 | 202,717 | 182,452 |
| `humbird11-t-534` | 6,996.68 | 17,583 | 26,059 |

6. **Price at 100 bar = 87,802 $,** 5.43 $ per kg, range −69 % / +221 %. By the same weight route the 10 bar vessel costs 29,667 $ (13.92 $ per kg); example 1 gave 42,757 $ from the volume. The two routes differ by 31 %.

**This price must not be used.** No price between 21 and 200 bar exists to check it, and the one welded vessel above 200 bar is missed by 93 %.
<!-- end: pressure -->

### Example 3: a shell-and-tube exchanger, 200 m²

<!-- example: exchanger -->
200 m², one shell, stainless tubes, carbon steel body, 10 bar, made in the United States.

1. **Tubes.** Each has π × 0.01905 × 6.1 = 0.36507 m², so N = **547.8**. Weight 2,411 kg.
2. **Shell.** Diameter √(N × 0.8660 × (1.25 × 0.01905)² × 4/π) / 0.95 = **0.6161 m**. Tube sheets 0.5 D √(P/S) = 26.2 mm. Baffles: 6.1 / (0.6 D), rounded down = 16.
3. **Weight without the tubes,** in kg: shell 646, channels 130, covers 177, flanges 162, tube sheets 180, baffles 301: **1,596 kg**. The tube sheets are stainless.
4. **Prices per kg** = trade value × 1.129983 / (1 − 0.182): stainless tube 9.609 $, steel plate to 10 mm 1.323 $, thicker 1.303 $, steel flanges 6.621 $, thick stainless plate 5.881 $.
5. **Material.** Tubes 2,411 × 9.609 = 23,171 $. Body (646 + 130) × 1.323 + 162 × 6.621 + 4/π × (177 × 1.303 + 180 × 5.881 + 301 × 1.323) = 4,250 $. Bolts, 2.11 % of all material: 591 $.
6. **Hours for the tubes.** Handling 547.8 × 0.5507 = 301.7. Joints 2 × 547.8 × 0.0813 = 89.1. Drilling 547.8 × 0.1812 m of hole per tube × 0.6004 = 59.6.
7. **Hours for the body** = 11.30 × W^0.4075 = 228.2 for W = 1,596 kg.
8. **Shop rate** = 3,179.334 M$ / 28.9 M hours × 27.2817 / 24.3208 = 123.40 $ per hour.
9. **Built-up price** = 23,171 + 4,250 + 591 + 678.6 × 123.40 = **111,755 $**. With the ±60 % rule the real price lies between 44,702 and 178,808 $.

**From the published prices** (step 3): n = 0.6830, s = 0.6065, three nearest:

| Price record | Size, m² | Price, 2025 $ | Moved to 200 m² |
|---|---|---|---|
| `harris13-b-e-306` | 302.40 | 119,418 | 90,041 |
| `wooley99-h-505` | 385.18 | 264,986 | 169,366 |
| `wooley99-h-504` | 81.75 | 90,848 | 167,364 |

Price **136,660 $**, range −68 % / +215 %: 1.2 times the built-up price. The three are not alike (one is all stainless, one has a floating head), and the range is too wide to be of use.
<!-- end: exchanger -->

### Example 4: a small plant, and the check beside it

<!-- example: plant -->
Four kinds of equipment, only liquids and vapours, on an existing site. The exchanger and the tank have prices the test calls "not good enough": the example shows the arithmetic, not a cost.

| Item | Number | Price each, 2025 $ | Purchased | Factor | Installed |
|---|---|---|---|---|---|
| Vessel, 10 m³, carbon steel, 10 bar (example 1) | 1 | 42,757 | 42,757 | 3.1 | 132,546 |
| Exchanger, 200 m² (example 3, published prices) | 1 | 136,660 | 136,660 | 2.2 | 300,653 |
| Centrifugal pump, 50 m³/h, carbon steel | 2 | 11,838 | 23,675 | 3.1 | 73,393 |
| Storage tank, 100 m³, stainless | 1 | 260,683 | 260,683 | 1.8 | 469,230 |
| **Total** | | | **463,776** | | **975,822** |

- **The plant, by type:** 975,822 × 1.175 × 1.60 = **1,834,546 $**.
- **Check** (fluids, existing site): 463,776 × 3.9 = 1,808,726 $.
- The check is 1 % lower, less than 30 %, so no warning.
- **Range,** with an equipment total good to a factor of 2: −52 % / +108 %, from 880,071 to 3,824,188 $.
- The tank alone is 56 % of the equipment cost. Above 50 % one item deserves a warning, because errors no longer cancel.
<!-- end: plant -->

## 13. How far off it is

Measured by leaving out a whole source and predicting its prices from the others. Half of the prices were missed by less than the error shown.

| Equipment | Error | Verdict |
|---|---|---|
| Centrifugal pumps, carbon steel or for water | 23 % | usable with a wide range |
| Blowers, feed pumps to 34 bar, packed column shells and internals, mixers | cannot be tested against another source; 3 to 26 % inside their own | usable with a wide range |
| Storage tanks, carbon steel; stainless | 96 %; 66 % | not good enough |
| Ordinary carbon steel vessels, by volume; by weight | 72 %; 82 % | not good enough |
| Vessels above 200 bar, by weight | two gas bottles −19 % and −23 %; one welded drum −93 % | not good enough |
| Shell-and-tube exchangers, ordinary, built up (section 10; new form) | 36 % on 17 Ukrainian prices kept aside, 14 within ±60 %; 34 % on five US prices known before, 4 within | meets ±60 %, narrowly |
| Shell-and-tube exchangers near 3,000 psig, built up | 65 %, always low, 0 of 6 within ±60 % | not good enough |
| Shell-and-tube exchangers, published prices, near 3,000 psig | 63 % | not good enough |
| Tray columns from support plates | −52 % and −68 % | not good enough |
| Compressors by the formula | 0 of 6 ordinary ones inside its range | not good enough |
| Vessels in carbon steel without the air receivers | 25 %, two prices only; added after the test | not a verdict |
| Plant total, factors only (Davis 2013; Wooley 1999) | by type +19 %; +39 %. By phase +23 %; +45 % | too high |

**Part of the error was sorting,** found after the test. Air receivers stood among process vessels, small propellers among tank agitators, a complete
station system among bare compressors. **Proposed:** step 3 compares only like with like. For exchangers, ordinary compressors and everything
above 200 bar, "not good enough" then really means "too few comparable prices to test". For stainless tanks and stainless pumps the sources truly
disagree.

**Beside a cost program.** The 1998 tables of the US Department of Energy, computed with the program ICARUS, are kind E: shown beside a price, never used. Median
difference from the published prices: pumps 13 to 20 %, ordinary exchangers 13 % (five prices, from −13 to +234 %), stainless tanks 35 %, agitators 141 %, compressors
321 %. A method that takes its shape from these tables was tried and is **not recommended now**. Details: [the price test, Part
1b](decisions/2026-12-24-02-price-test.md#part-1b-added-after-the-first-run).

## 14. All assumptions and what they do to the price

How much the price changes when one assumption is replaced:

<!-- example: effects -->
"+0 %" for the vessel means that the assumption cancels: it changes the weight of the priced vessels and of the wanted one alike.

| Assumption | Where from | Effect on the price |
|---|---|---|
| *Vessel of example 2, 10 m³ at 100 bar* | | |
| EPA's vessels are for 10 bar | our own choice (EPA prints none) | 3.5 bar: +30 %; 20 bar: −26 % |
| Length is 3 × diameter | our own choice | 2 ×: +0 %; 5 ×: −0 % |
| 15 % more weight for nozzles and supports | our own choice | none: +0 %; 30 %: +0 % |
| Wall at least 6 mm | our own choice | 3 mm: −0 %; 10 mm: +1 % |
| Allowable stress 20,000 psi, SA-516 grade 70 | from a source: NRC ML040150682, PDF page 399 | 17,500 psi, the older rule: +1 % |
| Steel weighs 7,850 kg/m³ | our own choice, checked: gives 36,300 lb where Nexant prints 36,900 | 2 % more: +0 % |
| *Exchanger of example 3, built up* | | |
| Welded tubes | our own choice | seamless: +59 % |
| Tubes 19.05 × 1.65 mm | our own choice | wall 2.1 mm: +5 % |
| Tubes 6.1 m long | our own choice | 3 m: +56 %; 9 m: −14 % |
| Tube distance 1.25 × diameter | our own choice | 1.5 ×: +5 % |
| Tube handling 0.55 h per tube | from a source: Lockheed 1978, Tables H-3 and H-10 | half: −17 %; double: +33 % |
| Body hours from ordinary vessels | from the vessel prices | 30 % fewer: −8 %; 30 % more: +8 % |
| Metal merchant's margin 18.2 % | from a source: US Census | none: −5 % |
| 10 bar where no pressure is printed | our own choice | 20 bar: +4 % |
<!-- end: effects -->

EPA's carbon steel vessels fit the 1998 table for 15 psig (1 bar) much better than the one for 150 psig (10 bar): 13 % against 38 % off. So "10 bar" may be
too high, and the price of a thicker vessel would then be higher than example 2 shows.

Other assumptions, with their effect:

| Assumption | Where from | Effect on the price |
|---|---|---|
| Installed / purchased = 1.36 for EPA | from a source: EPA manual, PDF page 88 | with 1.03 the EPA price is 32 % higher, with 1.73 it is 21 % lower |
| Three nearest prices | our own choice | with all prices on the line, the error was no smaller. Prices can jump: a 5 m³ vessel comes out slightly cheaper for 50 bar than for 20 |
| Range built for 8 of 10 | our own choice | none on the price; it sets the range |
| "Existing site" leaves out buildings, yard, services | our own choice | with them the plant costs about 30 % more |
| Delivery 10 % in route 2 | from a source: EIA 2015, Table 3 | without it 9 % less |
| No correction for the country | our own choice: no open source | not known |
| Stainless plate has the same allowable stress as SA-516 grade 70 | our own choice: no open table found | not calculated |

## 15. Limits: when CHEPTA gives no price

The sizes with prices for each kind of equipment are in the two tables at the top of
[the price test](decisions/2026-12-24-02-price-test.md#part-1-the-result).

| Limit | State |
|---|---|
| More than a factor of 2 outside the sizes with prices | accepted |
| No published price, formula, similar part or weight route | accepted |
| Vessels, column shells and exchangers above 21 bar, pumps above 34 bar | proposed |
| Shell-and-tube exchangers outside the limits of section 10 | accepted 2026-12-25; since 2026-12-26 a rough estimate under vacuum (section 26) |
| Tray columns outside section 25, compressors other than for carbon dioxide to 245-345 bar | proposed, until comparable prices are found |
| Vacuum, high or low temperature, materials other than carbon steel, 304 and 316 stainless | proposed: no prices were found |
| Plastic items in today's money | proposed: no index |
| A single plant total while a main item is missing | accepted: "at least ..." only |

## 16. What is accepted, proposed and built

| Part | State |
|---|---|
| Records of prices, indexes and factors | built and checked, in `validation/data/cost/` |
| The price test | built, `validation/python/price_test.py`; it is not part of CHEPTA itself |
| The machines of a flowsheet with their sizes; the general cost block | **built** (decisions 2026-12-26-05 and -06) |
| Design pressure = operating pressure + 10 %, at least + 1.7 bar | accepted 2026-12-26, a rule of thumb the user can change. **Built** |
| Steps 2 to 8 | accepted. **Built** for pumps, blowers, plant air and piston compressors, steam turbines, with the ±60 % range; the formula of step 8 is not |
| Step 11, from the item to the plant | by type of machine: the plant cost; one factor: the check, without the 1.10 (accepted 2026-12-29). **Built.** The 17.5 % only for process areas: proposed, not built |
| Step 9, higher pressure | tested and failed. **Not built** |
| Step 10, built-up exchanger | accepted 2026-12-25 for ordinary exchangers, higher pressure by section 29. **Built,** US shop rate only |
| Section 17, published formulas (kind G) | accepted 2026-12-25. **Built:** stainless pumps, stainless tanks; carbon steel tanks as a rough estimate (2026-12-26-06); the others as second opinion |
| Section 18, boilers, turbines, solids equipment | accepted 2026-12-25. **Built** |
| Section 19, compressors, crushers, conveyors, filter presses | accepted 2026-12-25. **Built,** without the US Department of Energy's formula |
| Section 20, the compressor formula up to the customer; more textbook formulas | the first accepted 2026-12-25, the second proposed. **Not built** |
| Section 21, vessels by weight | accepted 2026-12-25: provisional, Ukrainian level only. Not built: the program knows only the US level |
| Section 22, tanks with mixers | accepted 2026-12-25. **Built:** provisional from 45 m³; from 0.7 to 45 m³ rough, counted in the total (2026-12-26-06) |
| Section 23, sizes for five published plants | the test of the machine list and of the prices |
| Section 24, Western Europe | accepted 2026-12-25: no level for process equipment. **Not built** |
| Section 25, tray columns | accepted 2026-12-25: provisional, on figures of engineering companies. **Built** |
| Section 26, vacuum condensers, kettles, fired heaters | accepted 2026-12-25: no price. Since 2026-12-26 a rough estimate for exchangers under vacuum and small kettles, with the wall of this section. **Built** |
| Section 27, follow-up tests: Czech and Polish compressors, exchangers and stirred tanks in Poland | accepted 2026-12-25. **Not built** |
| Section 28, prices searched by buyer | accepted 2026-12-25: nothing in the method changes; the compressor line for orientation only. **Not built** |
| Section 29, four rules for large items, full totals of the five plants | accepted 2026-12-26 as provisional. **Built** |
| Section 29, fired heaters, vacuum columns, tubular reactors; methanol with usual reactors as the main number | accepted 2026-12-26 as provisional. **Built** |
| Section 30, motors by weight and customs price | accepted 2026-12-26 as provisional. **Built** |
| Section 31, other simulators beside our prices | a comparison; eight lessons accepted 2026-12-26 as the frame of the program |
| Checklist beside the process, owner's costs, replaced parts, realistic low and high values | accepted 2026-12-29. **Built** |
| Operating cost, cost per kg, net present value (section 32) | accepted, with its defaults (2026-12-27). **Built.** Income tax and building time: built as an option, 2026-12-27-06. A steam price from the fuel price: later |
| Exchangers with hydrogen-rich gas: film from the gas's own properties | accepted 2026-12-27 with the size "rough" (9 of 12, goal 10). **Built,** with the price range widened by 0.5 to 2 times |
| Pumps: the pressure at the outlet, not the design pressure, against 7, 34 and 100 bar | accepted 2026-12-26. **Built** |
| A cost view on the screen | accepted 2026-12-27. **Built,** with the running cost and the cost per kg |

## 17. Published formulas

**Accepted** by the maintainer on 2026-12-25 as kind G, after A and B and before C and D. A price formula printed in a free paper may give a price where the real prices of that kind fail, if it
passes the same test. The rule, the test and the rights: [decision 2026-12-25-01](decisions/2026-12-25-01-published-formulas.md).

| Equipment | Tested on US prices, inside ±60 % | Median error | Accepted use |
|---|---|---|---|
| Pumps: carbon steel; stainless; 7 to 34 bar | 26 of 26; 9 of 9; 34 of 35 | 10; 39; 23 % | yes, 1 to 300 kW |
| Storage tanks, stainless, 48 to 4,540 m³ | 16 of 17 contractors' prices | 27 % | provisional |
| Exchangers, ordinary | 7 of 7 | 24 % | beside the built-up price |
| Tray columns, stainless | 2 of 2, both too high | 51 % | first guess only; since 2026-12-25 provisional for tray columns to 5 m, section 25 |
| Storage tanks, carbon steel, 23.7 to 4,540 m³ | 5 of 10; twice too high in the middle | 99 % | rough since 2026-12-26: ÷ 4 to × 2.5, which holds all ten |
| Vessels, column shells, compressors, high pressure | fail, or too few prices | 50 to 390 % | no |

### Worked example: a stainless tray column

2 m wide, 22 m high, 30 sieve trays 24 inches apart, all stainless steel, ordinary pressure. The formulas are Guthrie's, as printed in Molecules 27 (2022) 3802, Equations 7
and 9, here in metres (101.9 / 0.3048^1.868 = 937.6; 4.7 / 0.3048^2.55 = 97.24):

> shell = 937.6 D^1.066 H^0.802 × 3.67 × M/280
>
> trays = 97.24 D^1.55 H × (1 + 1.7) × M/280

| Symbol | Meaning | Value |
|---|---|---|
| D, H | diameter and height, m | 2; 22 |
| 3.67 | shell in stainless steel, against 1 for carbon steel | printed in the paper |
| 1 + 1.7 | trays 24 inches apart, plus stainless steel | printed in the paper |
| M/280 | Marshall and Swift index over Guthrie's base; 1638.2 for 2018 | 5.851 (Di Pretoro 2022, PDF page 18) |

1. **Shell:** 2^1.066 = 2.0936 and 22^0.802 = 11.930. 937.6 × 2.0936 × 11.930 = 23,418 $; × 3.67 = **85,945 $** of Guthrie's base.
2. **Trays:** 2^1.55 = 2.9282. 97.24 × 2.9282 × 22 = 6,264 $; × 2.7 = **16,914 $**, all 30 together.
3. **To 2018:** (85,945 + 16,914) × 5.851 = **601,799 $**.
4. **To 2025:** × 388.817 / 191.625 (metal tanks, BLS) = 2.0291: **1,221,080 $**, purchased. By the target of ±60 % the real price should lie between 488,000 and 1,954,000 $.

**How far to trust it:** this formula came out 44 and 58 % too high on the only two US columns with a known price, so the real price is probably in the lower half. "Purchased = base × 3.67" is our
reading of the printed "installed = base × (2.18 + 3.67)", not a printed statement.

## 18. Boilers, turbines and solids equipment

**Accepted** by the maintainer on 2026-12-25, with the merge of pull request 328, as proposed in the last column; not built. "Refuse compressors" means only the old formula of decision 2026-12-25-01;
compressors are in section 19. The rule, the test and all prices: [decision 2026-12-25-03](decisions/2026-12-25-03-missing-equipment.md).

| Equipment | Route | Inside ±60 % | Median error | Use |
|---|---|---|---|---|
| Belt filter presses, 1 to 3 m wide | real prices | 6 of 6 | 7 % | yes |
| Air-cooled chillers, 175 to 490 kW of cold | real prices | 5 of 6 | 45 % | yes |
| Solid-fuel boilers, 200 to 340 t/h of steam | real prices | 4 of 4 | 10 % | provisional |
| Steam turbine-generators, 15 to 60 MW | real prices | 3 of 3 | 7 % | provisional |
| Belt conveyors to 36 in and 30 m; dryers; centrifuges; thickeners | formulas of the US Bureau of Mines (kind B) | 3 of 3; 2 of 2; 1 of 1; 1 of 1 | 28; 26; 0; 23 % | provisional |
| Hammer mill, grinder, pellet mill, crystallizer, vacuum and pressure filter, scrubber | one real price | – | – | −40/+60 %, within a factor of 2 in size |
| Refrigeration units and bag filters by EPA's formulas; compressors | – | 1 of 6; 0 of 5; 1 of 4 | 67 to 349 % | no |
| Crushing and grinding sections, screens, feeders, kilns | formula | not tested | – | shown, never in a total |

**Worked example: a steam boiler for biomass, 250 t/h.** Four quotes, moved to 2025 with WPU114 (358.370):

| Quote | Steam, t/h | Printed price | Index of its year | 2025 $ |
|---|---|---|---|---|
| Harris Group, 2010 | 238.14 | 28.55 M$ | 200.600 | 51.00 M$ |
| Foster Wheeler, 1994 | 314.79 | 22.9 M$ | 134.783 | 60.89 M$ |
| ABB, 1990 | 196.86 | 19.8 M$ | 123.658 | 57.38 M$ |
| Foster Wheeler, 1998 | 341.10 | 24.9 M$ | 147.225 | 60.61 M$ |

1. The sizes span less than a factor of 3, so the exponent is 0.6 (packages, Harris Table 5-1).
2. The three nearest, moved to 250 t/h: 51.00 × (250/238.14)^0.6 = 52.51; 60.89 × (250/314.79)^0.6 = 53.03; 57.38 × (250/196.86)^0.6 = 66.23 M$.
3. Price = cube root of the product = **56.92 M$**, purchased. By the target of ±60 % the real price should lie between 22.8 and 91.1 M$.

## 19. Compressors, crushers, conveyors and filter presses

**Accepted** by the maintainer on 2026-12-25, with the merge of pull request 329, as in the last column; not built. The rule, the test and all prices: [decision 2026-12-25-04](decisions/2026-12-25-04-compressors-crushers.md).

| Equipment | Route | Inside ±60 % | Median error | Accepted use |
|---|---|---|---|---|
| Air compressors, screw, lubricated, electric, 7 to 9 bar | real prices | 6 of 6 | 20 % | yes, 4 to 60 kW; to 520 kW provisional |
| the same | formula of the US Department of Energy (kind B): the maker's price, without the distributor | 5 of 6 | 32 %, always low | with the way to the customer (section 20): a price at the US level to 110 kW where no real price of similar size exists |
| Reciprocating compressors for process gas, 0.5 to 3 MW | real prices | 3 of 3 | 22 % | provisional |
| Belt conveyors to 36 in and 30 m | formula of the US Bureau of Mines | 18 of 20 | 19 % | yes |
| Plate filter presses, 0.35 to 15 m³ of cake | list prices of the US Army book | 8 of 8 | 16 % | yes, marked "list price" |
| Impact crushers, cone and jaw plants, screening plants | one list price each | not testable | – | provisional, probably high |
| Oil-free and small piston compressors, small gas boilers, motors | – | 0 of 2; 7 of 9; 3 of 5; 6 of 10 | 17 to 74 % | no |

Air and process gas are never mixed: at 1 MW they differ by a factor of 9. Where both exist, the Army's list prices are about 1.5 times real orders.

**Worked example: 100 kW, plant air.** The exponent of the eight prices is 0.753. The three nearest, in 2025 $: 50,022 × (100/111.85)^0.753 = 45,980; 30,079 × (100/29.83)^0.753 = 74,790; 43,156 × (100/29.83)^0.753 = 107,310.
Cube root of the product: **71,700 $.** The formula gives 62,500 $.

**Worked example: 1 MW, process gas, reciprocating.** The exponent of the five prices is 0.363. The three nearest, moved to 1,000 kW: 3,320,000; 3,757,000; 3,326,000 $. Price: **3,461,900 $,** provisional. Plant air of the same power: 403,200 $, at
the edge of its evidence (exponent 0.753; two contracts are equally near, with the other one it is 454,800 $).

## 20. The compressor formula up to the customer, and more textbook formulas

The rule, the test and all prices: [decision 2026-12-25-07](decisions/2026-12-25-07-textbook-formulas.md).

**Air compressors, screw, lubricated, electric.** The US Department of Energy prints the maker's price (section 19) and also what the distributor and the contractor add. **Accepted** by the
maintainer on 2026-12-25: a price at the US level only, up to about 110 kW, when no real price of similar size exists. Never for Czech or Ukrainian prices: it reads 1.9 and 2.8 times too high there.

| Real prices | Inside ±60 % | Median error |
|---|---|---|
| Six US contracts that print the number of machines | 6 of 6 | 12 % |
| 65 more US contracts that do not print it | 54 of 65 | 20 % |

### Worked example: 75 hp (56 kW), fixed speed, 350 cfm

> maker's price P = 0.820 × [(4.72 V + 2,500) + (136.88 V + 10,000) × e³], V in cfm
>
> e₀ = −0.00928 ln²(0.472 V) + 0.139 ln(0.472 V) + 0.271; e = e₀ + (1 − e₀) d/100
>
> customer's price = [B × 1.44 + (P − B) × 1.29] / 1.0711, where B is P for the simplest machine on the market

1. **Efficiency:** 0.472 × 350 = 165.2; ln = 5.107; e₀ = 0.7388. The average machine has d = 0, so e = 0.7388. The simplest one has d = −49: e = 0.6109.
2. **Maker's price,** average machine: 0.820 × [4,152 + 57,908 × 0.4033] = **22,560 $** of 2015. The simplest machine: B = 0.820 × [4,152 + 57,908 × 0.2280] = **14,230 $**.
3. **Customer's price:** 14,230 × 1.44 = 20,490 $; (22,560 − 14,230) × 1.29 = 10,740 $; together 31,230 $ with 7.11 % sales tax; without it **29,160 $** of 2015.
4. **To 2025:** × 358.370 / 225.817 = **46,270 $.** By the target of ±60 % the real price should lie between 18,500 and 74,000 $.

From 500 cfm the two factors are 1.40 and 1.26. For variable speed the first factor is 1.302, the efficiency −0.0155 ln² + 0.216 ln + 0.00905, and the simplest machine has d = −30.

**More textbook formulas.** Eleven more formulas were found in open papers. **None is good enough to set a price:**

| Equipment | Result | Proposed use |
|---|---|---|
| Jacketed vessels with agitator, stainless, 0.3 to 30 m³ | 4 of 5 inside, one source, median error 83 %, from −33 % to +275 % and rising with size | first guess up to 10 m³, never in a total |
| Fans | one price, formula 69 % too low | no |
| Plate exchangers | 0 of 3 US prices; 4 to 11 times too high | no |
| Fired heaters | one package, +31 % | shown, never in a total |
| Crystallizers, drum filters, kettle and double-pipe exchangers, steam boilers for gas and oil, packing, small gas turbines | not tested | shown, never in a total |
| Evaporators, mixers, centrifuges, dryers, conveyors, crushers, dust collectors, cooling towers, vacuum equipment, blowers | no usable formula in an open paper | – |

## 21. Vessels by weight

**Accepted** by the maintainer on 2026-12-25, not built. The rule, the test, the factors and all prices: [decision 2026-12-25-08](decisions/2026-12-25-08-vessels-by-weight.md). It replaces the last line of section 9: the slope no longer
comes from nine unlike vessels.

> W = printed weight, or section 9
>
> price = geometric mean of the three like prices nearest in weight, each × (W / W_i)^0.86

0.86 is the slope of 41 British vessels of 1970 to 1973 (± 0.03). Like: same country, same class of steel.

| Prices | By weight, inside ±60 % | By volume | Use |
|---|---|---|---|
| Ukraine, carbon steel, a whole buyer left out | 25 of 29, median 18 % | 23 of 27, 29 % | provisional, 0.4 to 4.5 t, to 63 bar |
| the part never tried before | 11 of 18, 41 % | 14 of 17, 31 % | the reason for "provisional" |
| US, carbon steel | 3 of 8, 79 % | 4 of 8, 72 % | no |
| Stainless, clad, reactors, above 4.5 t | too few prices | – | no |
| Western Europe | no real price | – | no; calculated figures by country in the decision, untested |

The Ukrainian prices never set the level of another country.

**Worked example: 10 m³, Ukrainian level.** 10 bar: 2,132 kg, 14,200 $. 40 bar: 7,507 kg, 33,300 $ (heavier than any vessel tested). Every step is in the decision.

**Steel price.** +10 % on steel goes with about +3 % on tanks in the same year and +1.5 % in the next. So prices move with the tank index (section 6).

## 22. Tanks with mixers

**Accepted** by the maintainer on 2026-12-25 ([decision 2026-12-25-09](decisions/2026-12-25-09-tanks-with-mixers.md), with two worked examples, the table of power by duty and the limits). US level, stainless steel, dollars of 2025:

> price = vessel + mixer with motor and gear
>
> from 45 m³: vessel = 1,033 × W^0.6478, with a coil × 1.565; from 0.7 to 45 m³: vessel = 1,821 × W^0.5361
>
> mixer = 7,336 × P^0.7815

W is the weight in kg: section 9 below 45 m³; above it a cylinder full of water with flat bottom and 5 mm roof, wall at least 6 mm; a jacket adds 4 mm of plate. P is the motor power in kW. All from real prices, by the line through all of them.

| Case | Inside ±60 % | Middle error | Use |
|---|---|---|---|
| Large stainless tank with mixer, 48 to 3,785 m³, ordinary pressure | 11 of 11, ten from one report; the mixers alone 15 of 20, the tanks alone 15 of 19 | 10 % | provisional |
| Stainless with jacket, 0.7 to 45 m³ | 3 of 4, one source | 32 % | rough, ÷ 2.5 to × 2.5, counted in the total (maintainer, 2026-12-26) |
| Pressure above about 1 psig, vacuum; carbon steel (US); glass-lined; high-pressure reactors | – | – | no price |

## 23. Five published plants: what has a price today

131 items of methanol, ethyl acetate, butyl acetate, ethylene glycol and benzene plants, each with a size and the state of its price ([decision 2026-12-25-11](decisions/2026-12-25-11-five-plants-equipment.md)). Tested prices cover 1 to 19 % of the
equipment cost of a plant, 6 % on average; the aim is 80 %. Pumps and exchangers up to 16 bar are done. With provisional prices (section 25) ethyl acetate reaches 90 % and butyl acetate 95 %. Reactors, vacuum condensers, large compressors and vacuum columns hold the rest.

Where a paper prints no size, simple rules give one. Example: condenser E-104 of the ethylene glycol plant.

> A = Q / (U ΔT), ΔT = (ΔT₁ − ΔT₂) / ln(ΔT₁ / ΔT₂)

12,886 kW from 174.4 to 143.5 °C against water from 20 to 30 °C: ΔT₁ = 144.4 K, ΔT₂ = 123.5 K, ΔT = 133.7 K. With U = 1,500 W/(m² K): A = **64.3 m²**.

On the methanol paper these rules give 0.7 to 1.03 times the printed area for heavy gases and steam, but 2 to 5 times for hydrogen-rich gas, because the film for gas was that of air. **Since 2026-12-27** the film of hydrogen-rich gas (half hydrogen or more, from 10 bar) comes from the gas's own properties. On the paper's streams its exchangers HE4 and HE5 then come out at 0.70 and 0.85 times the printed area. In the simulated plant they stay about twice as large: half of the old error was the temperature difference inside the exchanger, not the coefficient ([decision](decisions/2026-12-26-09-hydrogen-exchangers.md)). Drums come out at 0.5 to 2 times the printed volume.

## 24. Prices in Western Europe

The rule, the test and all prices: [decision 2026-12-25-10](decisions/2026-12-25-10-western-europe-prices.md). **Accepted by the maintainer, 2026-12-25.**

**There is no West European level for process equipment.** 124 public contracts of six countries hold no exchanger with an area, no tower and three pressure vessels. The estimate stays at the US level and says so.

| Kind | Inside ±60 %, a buyer left out | A country left out | Use |
|---|---|---|---|
| Hot-water cylinders, 0.8 to 3 m³ | 7 of 7, median error 28 % | 6 of 7 | three nearest real prices; Portugal, Spain, Italy at one level |
| Submersible and well pumps, 3 to 75 kW | 14 of 17, 30 %; with erection inside 13 of 21 | 14 of 17 | provisional; the countries differ by 1.58 |
| Dry pumps; pumps by flow; membrane elements | 5 of 7; 4 of 16; 2 of 5 | – | no |
| All others | too few | – | shown only |

**Worked example: a hot-water cylinder of 2.5 m³.** The slope of the seven prices without erection is 0.156. The three nearest in size, in euros of 2025: 5,133 × (2.5/3)^0.156 = 4,989; 9,969 × (2.5/3)^0.156 = 9,690;
9,074 × (2.5/2)^0.156 = 9,395. Cube root of the product: **7,690 EUR.** By the target the real price should lie between 3,100 and 12,300 EUR.

## 25. Distillation columns

**Provisional: an initial price for tray columns** (set by the maintainer, 2026-12-25; [decision 2026-12-25-12](decisions/2026-12-25-12-column-prices.md)). 0.6 to 5 m wide, 1 to 6.5 bar, carbon or stainless steel. Not for vacuum, wider columns or packing.

> shell = 101.9 × D^1.066 × H^0.802 × f, trays = 4.7 × D^1.55 × H_t × g, both × M/280

D width, H height, H_t height of the tray stack, in feet; 1 ft = 0.3048 m. f = 1 for carbon and 3.67 for stainless steel; g = 1 for carbon and 2.7 for stainless trays. M is the Marshall and Swift index, 1638.2 for 2018; then × 2.03, the index for tanks from
2018 to 2025. Trays = stages / 0.65; H_t = 0.6 m per tray; H = H_t + 4 m.

| The formula against | Inside ±60 % |
|---|---|
| figures of engineering companies, 1978 to 2019 | 13 of 15, middle error 21 % |
| makers' quotes for three shells, 3.8 to 11.8 m | 2 of 3 |

This shows that the formula agrees with engineering studies. It is no proof on real prices: only three were found, five are needed. The two quotes for shells of 3.8 and 6.7 m were 1.4 and 2.2 times the formula.

**Worked example:** column 11 of the ethyl acetate plant, stainless, D = 2.732 m = 8.96 ft, 51 trays, H_t = 30.6 m = 100.4 ft, H = 34.6 m = 113.5 ft. Shell 2,046,000 $, trays 453,000 $, together **2.50 million $** of 2025. By the target the real price lies between 1.0 and 4.0 million $.

**Warning: the trays are probably too low.** Beside 123 replacement trays bought in Peru in 2006 the tray part was 66 to 88 % too low (section 28; one contract, no verdict). In the example, trays 3.7 times dearer would make the column 3.7 million $.

**Not to be used:** the shell by weight on the line of section 22. It is 59 and 88 % too low on the two large quotes.

## 26. Vacuum condensers, kettles and fired heaters

**Section 29 has newer rules for the large ones (accepted) and for fired heaters (accepted). Outside their limits this section holds.**

**No price.** The built-up price of section 10 was tested on ten real US prices of 1978 and 1979, 290 to 5,400 m²: 3 inside ±60 %, the middle one 61 % too low ([decision 2026-12-25-13](decisions/2026-12-25-13-condensers-kettles-heaters.md)). It may rank such items, never price them.

**Since 2026-12-26 a rough estimate** (maintainer; [decision 2026-12-26-06](decisions/2026-12-26-06-cost-of-a-flowsheet.md)) for exchangers under vacuum, condensers there below 500 m², and kettles below 700 m²: this built-up price with the two walls below. The real prices were 1.5 to 4.4 times
the calculated ones under vacuum and 1.5 to 3.5 times for kettles, so the ranges are ÷ 2.5 to × 4.5 and ÷ 2.5 to × 3.5.

Two rules were added for the test. Wall of a shell that holds a vacuum, thickest of this and section 9:

> 3 × 0.1013 = 2.60 E (t/D)^2.5 / (L/D − 0.45 √(t/D)), then + c

E = 200,000 MPa, L = distance of the baffles, in a kettle the whole length ([Windenburg and Trilling 1934](https://dome.mit.edu/handle/1721.3/48059), formula 10; the 3 is our own choice). A kettle's shell is twice as wide as its bundle ([NPTEL](https://archive.nptel.ac.in/content/storage2/courses/103103027/pdf/mod1.pdf), PDF page 36).

Example: a kettle of 533 m² with a bundle of 1.01 m. D = 2.01 m, L = 6.1 m: t = 10.0 mm, with corrosion **11.6 mm**. Calculated weight 14.1 t, printed 12.3 t. Calculated price 282,000 $, real price 411,000 $ in dollars of 2025.

Fired heaters: one real price inside the limits of the textbook formula, which is 77 % above it. No verdict.

## 27. Follow-up tests: compressors in Czechia and Poland, exchangers and stirred tanks in Poland

**Accepted by the maintainer, 2026-12-25**, not built. The rule, the tests and all numbers: [decision 2026-12-25-14](decisions/2026-12-25-14-follow-up-tests.md). None of these prices sets the US level.

| Equipment | Route | Inside ±60 % | Middle error | Use |
|---|---|---|---|---|
| Air screw compressors, Czech and Polish prices, a whole buyer left out | real prices | 37 of 44 | 23 % | Poland 5 to 75 kW; Czechia stays at 5.5 to 11 kW |
| the same, a whole country left out | real prices | 34 of 44 | 30 % | no common level |
| Process exchangers, stainless, Poland | section 10 with the Polish shop rate | 2 of 2, one buyer | 24 %, low | provisional |
| Heaters with helical tubes | the same | 0 of 4, 17 to 31 times too high | – | never |
| Stirred tanks and reactors, Poland | weight, jacket, hours; no mixer price | 4 of 15 | 65 %, low | no price |
| One CO₂ compressor, 13.3 MW to 83 bar, three US bids | formula of section 8 | – | 65 to 76 % low | refuse the formula below 245 bar |

**Worked example: a stainless exchanger of 80 m² in Poland, 2022** (`pl22-hx-80`, tubes 8 bar, shell 5 bar).

1. **Shop hour:** 25.15 € of value added × 1.053049 $/€ × 4.4615 zł/$ = 118.2 zł per hour of all employees; divided by the two US shares of section 10 = **212.0 zł** per production hour, 52.4 $ at the rate of the offer.
2. **Size:** 80 / (π × 0.01905 × 6.1) = 219 tubes, shell 0.39 m, tubes 965 kg, body 872 kg.
3. **Material:** tubes 8,270 + body 6,900 + bolts 330 = 15,500 $.
4. **Work:** drilling 1,790 + joints 1,870 + handling 6,330 + body 26,720 = 36,700 $.
5. **Price: 52,200 $** of 2022. The real price was 64,500 $, with installation: 19 % too low.

## 28. Prices searched by buyer

State oil companies and public buyers of eight countries ([decision 2026-12-25-15](decisions/2026-12-25-15-prices-by-buyer.md)). **Nothing in the method changes.** No price of a whole column, condenser, kettle, heater or reactor with a size was found.

| Found | Beside our route | Verdict |
|---|---|---|
| 123 column trays, 0.9 to 2.3 m, Peru 2006, one contract | tray part of the provisional column price 66 to 88 % too low, 0 of 12 inside | none, one source; a warning |
| propane compressor package, 8 MMscfd, Colombia 2018, 1.9 million USD | not possible: no power printed | – |
| three bids for one CO₂ compressor, 13.3 MW, 10.7 to 15.6 million USD of about 2020 | line of the methanol paper +7, −6, −27 % | none, one project |

**Worked example, the line of the methanol paper** (textbook line, not tested, for orientation only):

> price = 9.15 million EUR × 1.13 USD/EUR × (13.3 / 11.5)^0.69 = **11.4 million USD** of 2020

The 11.5 MW, the exponent and 9.15 million EUR stand in Table S17 of the paper's supplement (compared by the coordinator, 2026-12-25).

## 29. Items without a price: supported and rough estimates, and a full total for each plant

**All rules here are accepted as provisional prices** (maintainer, 2026-12-26; decisions [2026-12-25-16](decisions/2026-12-25-16-rough-estimates.md) and [2026-12-26-01](decisions/2026-12-26-01-rough-items.md)), the one for motors in [2026-12-26-02](decisions/2026-12-26-02-customs-and-comparison.md). All tests are there. Every total shows its parts apart.

| Kind | Price, dollars of 2025 | Test | State |
|---|---|---|---|
| Large compressors for process gas, with motor, 3 to 59 MW | middle of four machines, each × (kW / its kW)^0.69: 22.3 M$ at 11.9 MW. Not for low-pressure air | 6 of 6 | provisional |
| Exchangers up to 207 bar, carbon steel body, 20 m² and more, shells to 1,000 m² | built-up price of section 21 | 10 of 12 | provisional |
| Large exchangers from 385 m², kettles from 700 m², low pressure | built-up price of section 21 | 5 of 5 | provisional |
| Vacuum condensers above 2,000 m², with ejectors | 1,216 $/m² | 6 of 6, one report | provisional |
| Fired heaters, plain tubes, 1.7 to 140 MW | 381,000 $ × MW^0.6 | 6 of 6 | provisional |
| Fired heaters, 316 or 347 stainless tubes, 0.6 to 35 MW | the same × 1.62 | 4 of 5 | provisional |
| Tray columns of carbon steel under vacuum, 4.8 to 8 m wide | formula of section 25, its shell × w, all × 1.18; w = wall for vacuum with a ring every 3 m / wall for 3.45 bar | 5 of 6, none under vacuum | provisional |
| Tubular reactors with boiling water, shells 4.8 m wide | built-up price × 2.07 | 5 of 6 | provisional |
| Motors, 3 to 1,700 kW | section 30 | 24 of 24 | provisional |
| The rest | geometric mean of the figures we have | – | rough, never a price |

> range = 40 to 160 % where the rule passed or two figures agree; else ÷ 2.5 to × 2.5 or wider
>
> total = tested + provisional + proposed + rough

Range of the total: errors of one kind of equipment add up, errors of different kinds are combined as the root of the sum of squares.

| Plant | Tested | Provisional | Rough | **Total, M$** | Range, M$ | Range, % of the total |
|---|---|---|---|---|---|---|
| **Methanol, reactors of the usual size (main number)** | 4.9 | 139.8 | 10.6 | **155** | 108 to 203 | 70 to 131 |
| Methanol, reactors as drawn in the paper | 4.9 | 425.3 | 10.6 | **441** | 248 to 634 | 56 to 144 |
| Ethyl acetate | 1.8 | 6.7 | 0.9 | **9.4** | 5.8 to 13.0 | 62 to 139 |
| Butyl acetate | 1.3 | 13.8 | 0.6 | **15.7** | 7.5 to 23.9 | 48 to 152 |
| Ethylene glycol | 0.2 | 9.2 | 1.8 | **11.1** | 7.6 to 14.6 | 69 to 132 |
| Benzene (HDA) | 0.2 | 6.1 | 1.5 | **7.7** | 5.3 to 10.5 | 68 to 135 |

**Methanol is shown twice** because the reactors drawn in the paper are about 15 times larger than usual for the same gas. CHEPTA should warn when a reactor is far from the usual size.

**Worked example: the hydrogen compressor of 11,939 kW.** The three bids for 13,300 kW have the middle 18.0 M$ in dollars of 2025. Moved: 18.0 × (11,939 / 13,300)^0.69 = 16.7. The other three machines give 23.0, 24.7 and 26.2. Fourth root of the product: **22.3 million $**, range 8.9 to 35.7.

**Worked example: the furnace of the benzene plant,** 5.81 MW, stainless tubes. 381,000 × 5.81^0.6 = 1,094,000 $; × 1.62 = **1.8 million $**, range 0.7 to 2.8.

## 30. What our prices are compared with, and motors by weight

**The rule for motors is accepted as a provisional price** (maintainer, 2026-12-26; [decision 2026-12-26-02](decisions/2026-12-26-02-customs-and-comparison.md), which also holds the full table by kind of equipment).

Every rule is tested the same way: calculate the price of a machine whose price somebody else printed, and see how far apart the two are. Behind the 199 million $ of the five plants stand:

| What the other price is | Share of the money | Examples |
|---|---|---|
| Paid or offered: purchase orders, public contracts, customs records, makers' quotes, contractors' records | 15 % | steam turbine, ordinary exchangers, pumps, motors |
| Mostly offered: three bids, two makers' quotes, one estimate | 34 % | large process compressors |
| Estimated by engineering companies | 44 % | reactors, large exchangers, columns, fired heaters |
| Nothing good | 8 % | drums, packed column, membrane |

**Motors, 3 to 1,700 kW, dollars of 2023 to 2025 at the EU border, for the US:**

> price = weight × price per kg
>
> weight: catalogue of standard cast iron motors, 4 poles, between two sizes on a straight line of the logarithms

| kW | to 7.5 | to 37 | to 75 | to 375 | to 750 | above |
|---|---|---|---|---|---|---|
| $ per kg | 24.5 | 20.9 | 13.2 | 11.4 | 20.4 | 24.8 |

Test: 24 of 24 purchase orders of two US public buyers, 4 to 186 kW. Above that only the shipments themselves, 156 of 174 inside.

**Worked example: 1,187 kW.** The catalogue has 1,170 kW with 5,600 kg and 1,250 kW with 6,340 kg. ln(1,187 / 1,170) / ln(1,250 / 1,170) = 0.216; 5,600 × (6,340 / 5,600)^0.216 = 5,752 kg. × 24.8 = **143,000 $,** range 57,000 to 229,000.

## 31. How other simulators do it

A comparison, no rule: [decision 2026-12-26-03](decisions/2026-12-26-03-how-other-simulators-price.md). The maintainer decided on 2026-12-26 that CHEPTA gives estimates only, calculated from the size of each machine, and that the search for more prices stops.

- Most open programs take their prices from the same textbooks (Turton, Seider, Towler and Sinnott). No published test on real prices, machine by machine, was found.
- For 17 machines of the five plants BioSTEAM is inside our range 13 times, IDAES 13 of 16, Turton's book 11 of 15, each with the plant index CEPCI. Far apart are the compressors (theirs lower) and the 35 bar pump (Seider's higher).
- From 2013 to 2025 the indexes of section 6 rose 15 to 42 % more than the plant index. A price must therefore always show its index.

## 32. The cost of running the plant, and of a kilogram of product

Built 2026-12-27 ([decision 2026-12-26-10](decisions/2026-12-26-10-operating-cost.md)). Code: `src/cost/operating.js`.

> cost per kg = (raw materials + waste − by-products + utilities + labour + upkeep + yearly charge of the plant) / kg of main product in a year

**Two rules.** There is no default price: a price is yours, or an official statistic that you choose by name. What has no price is named, and the result then says "at least".

| Part | How | From |
|---|---|---|
| Raw materials, by-products, waste | streams that cross the plant's border × your price. A recycle costs nothing; a purge counts once, where it leaves | the simulation |
| Steam | duty / heat of condensation (IAPWS). The level is the one of the machine list: your lowest level that is 10 K hotter, else 25 K above the process | section 23; [machines.md](models/machines.md) |
| Cooling water, chilled water | duty / warming of the water (IAPWS): 20 to 30 °C, 5 to 15 °C | the same |
| Brine, your own fluid | duty, priced per GJ | the same |
| Fuel | duty / efficiency of the fired heater, which you give | – |
| Electricity | shaft power / 0.95 for pumps and compressors; motor power of mixers; the power you typed for other equipment | the simulation, the machine list |
| Salaries | people × cost of one | you |
| Social cost, laboratory, services | 90 % of the salaries | Davis 2013, Table 30 |
| Maintenance materials | 3 % of the installed machines (plant / 1.175 / 1.60) | the same |
| Insurance, local tax | 0.7 % of the installed plant | the same |
| The plant, paid back | installed plant × recovery factor, 30 years, 10 % | EPA, equation 2.8a; Davis 2013, Table 32 |
| Interest on stocks and open bills | 5 % of the installed plant × 10 % | Davis 2013, Table 32 |
| Hours in a year | 7,884, which is 90 % | Davis 2013, Table 33 |

Every share can be changed. EPA's manual takes other ones: supervision 15 % of operators' pay, overhead 60 % of labour and maintenance, and 4 % of the plant for tax, insurance and administration.

**Recovery factor** (EPA cost manual, equation 2.8a), i the interest and n the years:

> F = i (1 + i)ⁿ / ((1 + i)ⁿ − 1)

**Net present value** = (income − cost of a year) / F. **Payback** = installed plant / (income − running cost). Both need a selling price.

**Range.** The plant cost (its own range, section 11) and every price with a low and a high are taken as independent: root of the sum of squares.

**Worked example, for a calculator.** 2,000 kg/h of feed at 0.30 $/kg give 1,500 kg/h of product and 500 kg/h of waste at 40 $/t; 8,000 h; plant 4 million $ (2 to 8), 20 years, 10 %.

| Line | Calculation | $ a year |
|---|---|---|
| Feed | 2,000 × 0.30 × 8,000 | 4,800,000 |
| Waste | 0.5 × 40 × 8,000 | 160,000 |
| Steam | 1,000 kW = 3.6 GJ/h; × 10 $/GJ × 8,000 | 288,000 |
| Cooling water | 900 kW = 3.24 GJ/h; × 0.50 × 8,000 | 12,960 |
| Electricity | 9.5 kW / 0.95 × 0.10 × 8,000 | 8,000 |
| Labour | 5 × 50,000 × 1.9 | 475,000 |
| Maintenance | 0.03 × 4,000,000 / 1.88 | 63,830 |
| Insurance | 0.007 × 4,000,000 | 28,000 |
| Plant | F = 0.11746; × 4,000,000 | 469,838 |
| Stocks | 0.05 × 0.10 × 4,000,000 | 20,000 |
| **Total** | / 12,000,000 kg = **0.527 $/kg**, range 0.503 to 0.576 | **6,325,628** |

### Owner's costs and replaced parts

Built 2026-12-29 ([decision](decisions/2026-12-29-01-complete-process.md)). Nothing is counted until the user gives it.

> owner's costs in a year = share × installed plant × F
>
> replaced part in a year = (first fill + Σ fill × (1 + i)^−t) × F, for t = L, 2L, 3L … before the last year; F as above, L the life in years

A purchase within a year is paid at its end. The one that would fall on the last day of the plant is not bought. The first fill is paid with the plant, or left out if a machine's price holds it.
Maintenance and insurance do not rise with the owner's costs. **Printed owner's costs:** 22 to 29 % of the plant in five NETL plants. One of them lists 2 % and six months of operators for
start-up, 0.5 % spare parts, 2.7 % fees, 15 % other (NETL 2022, CO₂ from industry, Exhibit 3-2, PDF pages 39 and 40). With the method for tax and building time, do not count start-up twice.

**With tax and building time** (the option below) they are treated like this:

| | Owner's costs and first fills | Later fills |
|---|---|---|
| Paid | with the plant, in the shares of the building years | in the year in which they are bought, in full, also during the start-up |
| Loan | the loan's share is borrowed for them too | own money |
| Tax | written off with the plant, on the same schedule | a cost of that year |
| "What each part adds" | in the first line, the simple cost. The lines for loan, building time and tax then hold their share too | the same |

Stocks stay a share of the plant alone. **Our simplification:** tax law may treat fees, start-up and a catalyst's first fill differently. Checked by `validation/python/process_ranges.py`: 0.6865 $ per kg with them, 0.6588 without.

### What matters most

Each thing goes from a low to a high value, alone, and the cost per kg is calculated again. **It is always the simple cost,** also when the other method is chosen; the answer says so.

| Thing | Low and high | From |
|---|---|---|
| Cost of the plant | its own range, section 11. Your own plant cost without a range: −10 / +30 % | Dutta 2011, section 5.1, PDF page 69 |
| Interest | × 0.5 and × 1.5: 5 to 15 % | Wendt 2022 (INL), Figure 14, PDF page 56 |
| Price of raw materials | ± 33 %, or your own low and high | Swanson 2010, Figure 12, PDF page 55 |
| Price of by-products and waste | ± 33 %, or your own: no range of their own was found | the same |
| Size of the plant | × 0.5 and × 1.5 | Wendt 2022, Figure 14 |
| Price of utilities | ± 33 %, or your own | Wendt 2022, Figure 14, energy |
| Labour | ± 50 % | Wendt 2022, Figure 14, all fixed running costs |
| Hours in a year | ± 10 %, never above 8,760 | Wendt 2022, Figure 14 |
| Life of a replaced part | −25 / +75 % | Wendt 2022, Figure 14, cells |

**Size of the plant.** Streams and utilities grow with the size s. The plant cost grows with s^0.65, the middle of the 0.6 to 0.7 that Dutta 2011 prints for machines (PDF page 17; Humbird 2011, page 69, says
the same). People grow with s^0.25 (Wendt 2022, Table 9, PDF page 51). Both can be changed.

- **Checked against our own price rules:** the five published plants at half and one and a half times the size. 9 of 10 within ±15 % (goal 8). The miss: ethylene glycol at half size, 34 % too high.
  Our rules give exponents from 0.46 to 1.07 (`validation/plant_size_exponent.mjs`).
- **What it does not see:** a machine that is no longer built that large, a second one beside it, dearer feed from farther away. To know, draw the other size.

**What it leaves out:** income tax, land, construction time, losses at start-up, head office and sales. On a published plant these leave the result 10 % too low (4.80 against 5.35 $ per gallon): [the comparison](decisions/2026-12-26-10-operating-cost.md#a-published-plant-recalculated). The option below counts them, except the head office.

### With income tax, building time and start-up

An option beside the simple method ([decision 2026-12-27-06](decisions/2026-12-27-06-tax-and-building-time.md)). Code: `src/cost/after-tax.js`. It follows the cash-flow table of Davis et al. 2013 (section 4.5; Appendix B, PDF pages 128 and 129).

> The cost per kg is the price at which the money of all years, each brought to today with the wanted return, adds up to zero.

| Part | How | Starting value, and from |
|---|---|---|
| Building | the plant is paid in shares, year by year. Year 0 is the last year of building | 8, 60, 32 %; Table 32, PDF page 81 |
| Stocks | paid in year 0, back in the last year | 5 % of the plant, as above |
| Land | paid in the first year of building, back in the last | none; you give it |
| Start-up | part of the product, of the raw materials, of utilities and waste, of people and upkeep | 6 months; 50, 50, 75, 100 %; Table 32 and Appendix B |
| Income tax | rate × taxable profit. Profit = income − running cost − loan interest − write-off | 21 %, today's US federal rate: US Code, Title 26, § 11(b) |
| Write-off | the US schedule, or equal amounts. What is left when the plant stops is written off in the last year (our rule) | US, 5 years, the class of chemical plants; IRS Publication 946 (2025), Table A-1, PDF page 71, and class 28.0, PDF page 102. The report took 7 |
| Power plant | the part that the US schedule writes off over 20 years | none; you give it |
| Losses | lower the profit of later years. No tax is paid back | in full, as in the report. US law today: up to 80 % of a year's profit (§ 172) |
| Loan | drawn while building; its interest in those years is paid at once. Then equal yearly payments | none; you give its share. Then 8 %, 10 years; Table 32 |

**Raw materials at start-up.** Table 32 says 75 % of all variable cost. The report's own cash-flow table takes 50 % for the feedstock and 75 % for the rest. CHEPTA does what the cash-flow table does, for all raw materials.

**How the price is found.** Without a year of loss, the money of every year follows the price in a straight line, and one division gives it. A year of loss pays no tax, so the line bends there. The calculation then goes from one straight piece to the next; each step is exact.

**What each part adds** is found by adding land, loan, building time, start-up and tax one after the other. Without any of them, the result is that of the simple method.

**The return** (with a selling price) is the yearly interest at which the money of all years adds up to zero. With a loan it is the return on your own money.

**Worked example, for a calculator.** Plant 900,000 $, half paid in each of two years; stocks 45,000 $. Three years of production, 100,000 kg a year; raw materials 200,000 $ and people 100,000 $ a year. In the first year six months of start-up with half the product and half the raw materials, so 75 % of both. Tax 25 %, written off in three equal parts, return 10 %.

| Year | −1 | 0 | 1 | 2 | 3 |
|---|---|---|---|---|---|
| To today | × 1.1 | × 1 | / 1.1 | / 1.21 | / 1.331 |
| Paid for plant and stocks, $ | 450,000 | 495,000 | | | −45,000 |
| Product, kg | | | 75,000 | 100,000 | 100,000 |
| Running cost, $ | | | 250,000 | 300,000 | 300,000 |
| Written off, $ | | | 300,000 | 300,000 | 300,000 |
| Cost after tax: 0.75 × running cost − 0.25 × written off, $ | | | 112,500 | 150,000 | 150,000 |

- Everything paid, brought to today: 495,000 + 495,000 − 33,809 + 102,273 + 123,967 + 112,697 = 1,295,128 $.
- The product, brought to today, after tax: 0.75 × (68,182 + 82,645 + 75,131) = 169,468 kg.
- **Cost: 1,295,128 / 169,468 = 7.64 $ per kg.** The simple method gives 6.66 $.
- Check that no year has a loss: year 1 sells for 573,172 $, which is more than 250,000 + 300,000. So the one division is enough.

**What it still leaves out:** state taxes, subsidies, price changes over the years, and the head office unless you give a share for it.

### Germany beside the United States

A choice of the country for the starting values ([decision 2026-12-29-02](decisions/2026-12-29-02-germany-and-energy-prices.md)). Code: `src/cost/countries.js`. The United States are the default. A country changes starting values only; what you typed always counts. This is an estimate, not tax advice.

| Value | United States | Germany | Source for Germany |
|---|---|---|---|
| Tax on the profit | 21 % | 30.175 % | law of 14 July 2025; § 4 SolZG; § 11 GewStG; Destatis 2025 |
| Old losses that may be used | all | 60 % of a year's profit | § 10a GewStG, § 10d EStG |
| Written off for the tax | US schedule, 5 years | equal amounts, 10 years | § 7 EStG; the ministry's table for chemical plants (AfA-Tabelle) |
| Everything else | as above | the same | no official German value found |

> German tax rate = 15 % × 1.055 + 3.5 % × 4.10 = 15.825 % + 14.35 % = 30.175 %

The parts: corporation tax (Körperschaftsteuer) 15 %; solidarity surcharge (Solidaritätszuschlag) 5.5 % of it; trade tax (Gewerbesteuer), the basic rate 3.5 % times the municipal rate (Hebesatz), 410 % on average in 2025. Trade tax may not be deducted from the profit, so the two rates add up.

**A case for a pencil.** A plant of 300 $, written off over 3 years. Sales 150, 500, 500; running cost 200 a year.

| Year | Profit after write-off | Old losses used | Taxed | Tax, 30.175 % | Tax in the United States, 21 % |
|---|---|---|---|---|---|
| 1 | 150 − 200 − 100 = −150 | – | 0 | 0 | 0 |
| 2 | 200 | 120, which is 60 % of 200 | 80 | 24.14 | 21 % of 50 = 10.50 |
| 3 | 200 | the other 30 | 170 | 51.30 | 42.00 |

**Falling amounts** (degressive AfA) are a choice: each year up to 30 % of what is left, equal amounts of the rest as soon as that is more. The law allows it for machines bought or made from 1 July 2025 to 31 December 2027.

**Owner's costs and first fills** are written off like the plant, for Germany too: in equal amounts over 10 years.

**Euros.** For Germany the cost per kg is also said in euros, at the mean rate of 2025. All other results stay in dollars.

### Prices of electricity and gas by country

An indication, never used by itself. `src/data/energy-prices.json`, written by `validation/python/energy_prices.py`.

- **Sources:** Eurostat nrg_pc_205 and nrg_pc_203, the US Energy Information Administration, the UK energy department.
- **Two sizes of customer,** by a rule written before the prices were read: medium, 2,000 to 19,999 MWh of electricity and 100,000 to 999,999 GJ of gas a year; large, 70,000 to 149,999 MWh and 1 to 4 million GJ. The United States publish one average of all industrial customers.
- **In it:** network cost and all taxes that a company cannot get back; no VAT. In the United States the price as delivered.
- **A year** is the mean of its two half-years. If one is missing or secret, the year is missing.
- **US gas:** price per 1,000 cubic feet / heat content (1,037 Btu per cubic foot) × 3.412 million Btu per MWh. 5.00 $ gives 16.5 $ per MWh.

**Once a year, in November:** set `LAST` in `energy_prices.py` to the new year, run it with `--fetch`, read the changes with `git diff`, correct the dates in `sources.json`, run the tests. The euro rate of that year must stand in `src/data/cost.json` first. Named prices such as `electricity-de-2025` that projects use must stay: keep the old year in `operating-cost.json`.
