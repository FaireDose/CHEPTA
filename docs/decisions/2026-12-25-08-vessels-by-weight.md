# 2026-12-25-08: the price of a pressure vessel from its weight

Branch `claude/cost-vessels-weight-c2j`. Records, scripts and rules only, nothing in `src/`.

## Part 1: written before the comparison

Committed before any Ukrainian or US vessel price was compared with a price calculated by the method below. **Known before:** the coordinator's first look
at the 14 Ukrainian vessels and receivers of `tender-prices.json` (12 of 14 inside by weight, 9 of 14 by volume), the results of
decisions 2026-12-24-02 and 2026-12-25-01 on the US vessels, and the fit to the thesis of Aswed, repeated here, from which the slope comes. **Not known:** the result
for the 18 new Ukrainian prices in `vessel-prices.json` that enter the test, and for the two separators of 1.4 m, which had no volume and were never tested. These 20 are
called "kept aside".

**Weight, W in kg.** One method for all:

1. The weight printed for the vessel, or in the maker's passport of the same type code.
2. Else section 9 of [COST_METHOD.md](../COST_METHOD.md) as it stands: cylinder and two 2:1 ends, 137.9 MPa, weld factor 0.85 to 50 bar and 1.0 above, corrosion 1.6 mm (none for stainless), wall at least 6 mm,
   × 1.15 for nozzles and supports. A printed wall replaces the calculated wall of the cylinder; the ends are then at least as thick.
3. Shape: printed diameter and length. Only a diameter and a volume: the length follows. Only a volume: length = 3 × diameter.
4. Pressure: the design pressure; else the nominal or working pressure; else 10 bar.

Checked on one drawing in a bid (20 m³, 2,000 × 12 mm, 5,700 mm, for liquefied gas): printed 4,850 kg, calculated 4,866 kg.

**Slope.** Price goes with W^0.86, fixed. From the 41 British vessels: one slope and a level for each of the three groups gives 0.86 ± 0.03. It is not fitted again.

**Level.** The three nearest in weight of the like prices (or as many as there are), each moved with the slope, geometric mean. Not from the same buyer or source as the price tested. No price more
than a factor of 2 outside the weights of the like prices.

**Like** means: same country (public contracts of Ukraine; US prices), same class of material (carbon steel; stainless), unfired, one vessel without pipework on a frame. Air receivers and the shells of ion exchange
filters are in, and are also counted apart. Out: vessels with a coil, jacket, agitator, heater or bladder, below 0.3 m³, modules, two-vessel water systems with valves.

**Money.** Dollars of the day of the contract, then to 2025 with WPU1072; 2026 stays as it is.

**Routes, on the same prices:**

| | Route | How |
|---|---|---|
| 1 | by volume | `predict` of price_test.py as now (its own slope, three nearest), without the same buyer or source |
| 2 | by weight | above |
| 3a | built up, hours of section 10 | W × plate price at a small shop + 11.30 W^0.4075 h (stainless 21.53 W^0.4673) × shop rate of the country and year. For US prices this is no test: the hours come from them |
| 3b | built up, share of material | W × plate price / share of material in the trade's shipments (US Census 2022, metal tanks; Ukraine: 1 − value added / output) |
| 3c | built up, hours of open shop records | W × plate price + H (W/W₀)^0.86 × shop rate; H and W₀ the geometric means of two printed records: Aswed's example vessel (fabrication, drawings, inspection: 922 h) and Oak Ridge's (1,425 h) |
| 4 | published formula | `vessel` of published_formulas.py, with the pressure above |

**Tests.**

- **Blind:** the 20 kept aside, their level only from the 14 known before, without the same buyer.
- **All Ukrainian carbon steel vessels,** a whole buyer left out. The companies of one group (codes 30019775, 39585756, 00153100) are one buyer.
- **US:** carbon steel, a whole source left out; stainless has one source, so one price out, which is no verdict.
- Each also by pressure (to 10, 10 to 25, above 25 bar) and by kind.

**Pass:** calculated over real, less one, between −37.5 and +150 %, for at least 8 of 10, a whole buyer or source left out, with at least 5 prices from 2 sources. The verdict of the
Ukrainian vessels is that of "all"; the blind test is reported beside it. A price that the limits refuse is counted as refused, not as inside.

**Nothing is changed after the result is seen.** What is added later is marked as added and is in no verdict.

**The Polish prices** (branch `claude/cost-polish-tenders-c2h`, not opened): this method is run on them once, unchanged, with
`python validation/python/vessels_by_weight.py --file FILE --country PL`.
