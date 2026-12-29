# 2026-12-29-01: the plant cost, its check, and what a complete process needs

Branch `claude/cost-complete-process`. Builds what the maintainer accepted on 2026-12-29 from [2026-12-27-05](2026-12-27-05-complete-process-studies.md).

## Result

1. **One plant cost.** The factor for each type of machine gives it. The one factor for the whole plant stands beside it as "check".
2. **No plant cost and no cost per kg moved.** Only ranges and the check did. For the five published plants the upper end falls for methanol (1,031 → 855 million $) and benzene (52 → 41);
   the lower end rises for butyl acetate (30.9 → 32.1) and ethylene glycol (30.5 → 32.8).
3. **The 1.10 is out of the check.** The choice "new site" is gone.
4. **"What matters most" uses realistic low and high values,** with their reason and source, also for the size of the plant. The user can change them.
5. **A checklist** says what stands beside the process: drawn, bought, not needed, left out or not answered.
6. **Owner's costs and replaced parts** count in the cost per kg, 0 until the user gives them.

## The range: what is right

**Question.** `operating.js` took the lowest and the highest end of both ways. Right?

**No.** The range must say how far the main number can be off. A second, coarser formula is no measure of that. For a new site it was too high in all eleven studies, and it only made the range wider upwards.

**Now** the range has two parts: how well the machines are priced, and 0.19, the scatter of 92 real plants around one factor (COST_METHOD, section 11). **Open point:** 0.19 was not measured for factors by type.
It should not be too small, because factors by type use more knowledge. No open list of real plants with their machines is known that could show it.

| Installed plant, million $ | Plant cost | Range before | Range now | Check before | Check now |
|---|---|---|---|---|---|
| Methanol | 553 | 357 to 1,031 | 357 to 855 | 666 | 605 (+10 %) |
| Ethyl acetate | 39.8 | 23.1 to 68.9 | 23.1 to 68.3 | 40.1 | 36.5 (−8 %) |
| Butyl acetate | 69.8 | 30.9 to 151.9 | 32.1 to 151.9 | 67.3 | 61.2 (−12 %) |
| Ethylene glycol | 51.2 | 30.5 to 80.0 | 32.8 to 80.0 | 47.6 | 43.3 (−15 %) |
| Benzene | 26.3 | 16.6 to 52.4 | 16.6 to 41.5 | 33.2 | 30.2 (+15 %) |

With "new site" the old range went higher still: methanol to 1,321, benzene to 67.
**Example** `flowsheet-recycle` with the invented prices of COST_USE: plant 137,000 $, range 68,000 to 263,000 before, 72,000 to 263,000 now. Cost per kg 0.86 $, 0.75 to 1.03: as before.

## The eleven studies again

The rule is the one of 2026-12-27-05, ±30 %, unchanged. Added: does the printed plant lie in the range that CHEPTA gives with exact machine prices (−22 / +28 %)? I knew the errors when I added this line.

| Case | By type, the plant cost | Check, existing site | Check, new site: not supported |
|---|---|---|---|
| Ethanol from wood gas | +22 % | −2 % | +32 % |
| Fuels from stover, hot gasifier | +11 % | −12 % | +19 % |
| Fuels from stover, cooler gasifier | +7 % | −11 % | +20 % |
| Ethanol from corn; from stover | – | +16 %; +16 % | +56 %; +56 % |
| Methanol from natural gas | – | +132 % | +197 % |
| Hydrogen from natural gas | – | +50 % | +92 % |
| Gas-fired power with CO₂ capture | – | +49 % | +91 % |
| CO₂ of an ammonia plant | – | +46 % | +87 % |
| CO₂ capture at a cement plant | – | +22 % | +56 % |
| Dewatering of algae | – | +62 % | +117 % |
| **Within ±30 %** | **3 of 3** | **6 of 11** (5 with the 1.10) | **2 of 11** (0 with the 1.10) |

All three printed plants lie in the range by type. The new-site factor comes within ±30 % twice now, but is still too high in all eleven. So it was taken out.

## The size of the plant

**Way.** Not every machine is sized again. The plant cost grows with size^0.65: Dutta 2011 prints 0.6 to 0.7 for machines (PDF page 17). People grow with size^0.25 (Wendt 2022, INL, PDF page 51: one study). Both are visible and can be changed.

**Goal, committed before the first run** (`validation/plant_size_exponent.mjs`): within ±15 % of our own price rules in 8 of 10 cases, the five plants at half and one and a half times the size.

**Result: 9 of 10.** Miss: ethylene glycol at half size, +34 %. Our rules alone give exponents from 0.46 to 1.07. Machines without a price at one of the sizes were left out: 4 of methanol, 1 of butyl acetate, 3 of ethylene glycol, 4 of benzene.

**Limits.** No largest machine that can be built, no second one beside it, no dearer feed from farther away. This is a check against our rules, not against real plants.

## Choices

- **Low and high values** come from the sensitivity charts of three published studies; the table with pages is in [COST_METHOD, section 32](../COST_METHOD.md#what-matters-most). For by-products and waste no range was found: they take that of raw materials.
  A price with the user's own low and high keeps them. The plant takes its own range.
- **Electrical supply is not "bought"** when electricity has a price: that price ends at the fence. In the study of an ammonia plant the electrical part cost as much as the compressor.
- **A fifth state, "not needed",** for a boiler or a cooling tower that nothing uses. Without it the list would ask about things that are not there.
- **The first plant:** one sentence, no factor.
- **Owner's costs** are paid back like the plant. Maintenance and insurance do not rise with them.
- **Replaced parts:** paid at the end of the year in which they are bought, spread over the plant's life with the interest. The first fill is paid with the plant unless the user says no.
- **Field names:** `installed.check` in place of `by_phase`, `check` in place of `other_route`. The cost has not been released, so no released file or program changes.

## Checks

- `validation/python/process_ranges.py` builds one plant again, year by year, without the JavaScript: cost per kg with and without the new parts, and 16 ends of the ranges. They agree to 1 in 10⁹.
- `test/cost-complete.test.js`, `test/cost-plant.test.js`, `test/cost-operating.test.js`; `scripts/check-cost-screen.mjs` uses the new fields in a browser.
- Screens: [the checklist](../ui-review/2026-12-29-complete-process/1-machines.png), [the running cost](../ui-review/2026-12-29-complete-process/2-running.png), [dark](../ui-review/2026-12-29-complete-process/3-dark.png), [phone](../ui-review/2026-12-29-complete-process/4-phone.png). **All prices in them are invented.**

**Please check against the source:** Wendt 2022, Figure 14 (PDF page 56) and Table 9 (51); Swanson 2010, Figure 12 (55) and Table 20 (57); Dutta 2011, pages 17 and 69; NETL 2022 on CO₂ from industry, Exhibit 3-2 (39 and 40).
Jones 2013 was not opened again: its site refused the download. No new number comes from it.

## With tax and building time

The method of [2026-12-27-06](2026-12-27-06-tax-and-building-time.md) counts the new parts too.

- **Owner's costs and first fills** are money for the plant: paid in the shares of the building years, borrowed for with the loan's share, written off on the plant's schedule.
- **Later fills** are a cost of the year in which they are bought.
- **"What each part adds"** starts from the simple cost, which holds both. Loan, building time and tax then act on them as on the plant.
- **Stocks** stay a share of the plant alone.
- **Simplification:** tax law may treat fees, start-up and first fills differently.

The target was in the fixture before this was built: 0.6865 $ per kg with the new parts, 0.6588 without. Both are met to 1 in 10⁹. "What matters most" belongs to the simple cost, and says so.

## The maintainer's answers, 2026-12-29

1. **0.19 stays** as the scatter for factors by type.
2. **The choice "new site" is removed:** from the settings, the assistant's tool, the command line, the screen and the texts. The check takes the factor for an existing site. The table of the eleven studies above keeps its
   column as a record. A project saved from `main` with `"site"` in its cost section is refused with a message that names the field; format 15 was never released.
