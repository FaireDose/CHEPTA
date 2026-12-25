# 2026-12-25-01: price formulas printed in free papers

Branch `claude/cost-open-formulas-c2e`. Records, scripts and documents only, nothing in `src/` except licence lines.

## Part 1: written before the test

Committed before any price was compared with a formula by this worker. Later changes are listed in Part 2.

### The target and the pass rule

- A shown price of 100 means a real price from 40 to 160: calculated over real, less one, from −37.5 % to +150 %.
- **A kind passes when at least 8 of 10 real prices are inside,** with at least five prices from two sources. Five or more from one
  source: "passes, one source". Fewer than five: "too few to judge", with the numbers shown.
- Also reported: the share within ±30 % and the median error without its sign.
- Nothing is fitted. A formula is not changed, exchanged or corrected after its result is seen.

### Which formula, chosen without looking at an error

A formula can be used when all of this is true:

1. Every constant it needs for the material in question is printed in an open paper that a person can open, with a licence that allows
   reuse (CC BY). A document without a licence, or with NC or ND, can only confirm a value.
2. A second open document prints the same constants. If they contradict each other and it cannot be settled, the formula is not used.
   Material factors are read off a chart by each author: differences up to 10 % are accepted, and the value that most papers print is taken.
3. Its year is printed, as a year or as an index value tied to a year.

Among the usable ones, the most complete is chosen: the one that prints more of size limits, year, purchased basis, material factor and pressure
factor. All others that were found are shown beside it.

| Kind | Chosen | Why | Shown beside it |
|---|---|---|---|
| Pressure vessels, column shells without trays | `vessel` | the only one found | – |
| Exchangers | `exchanger-fixed`; `exchanger-floating` for a floating head | prints limits, year, basis, material and pressure | `exchanger-guthrie` |
| Compressors | `compressor` | prints limits and basis | `compressor-guthrie` |
| Pumps | `pump` | the only one found | – |
| Tanks, carbon steel | `tank` | the only one found | – |
| Tray columns, stainless | `column-shell-guthrie` + `trays-guthrie` | the only one with a stainless tray factor in a licensed paper | `vessel` + `trays-module`, with a tray factor from a report without a licence |
| Air coolers | none; `air-cooler` is shown only | the papers do not say which area they mean, and contradict each other on pressure | – |
| Plate exchangers | none | the material factor is printed as 1, 2.45 and 2.5 without naming the material | – |
| Agitated vessels, evaporators, fired heaters | none | no formula in a licensed paper that a second one confirms | – |

The formulas, with every constant, limit, source, page and second reading: `validation/data/cost/published-formulas.json`.

### Settings

- **Money.** The first formula family is in dollars of 2001. The second is in Marshall and Swift units: the paper prints 1638.2 for 2018, so it
  gives dollars of 2018. From there to 2025 with the BLS series in `indexes.json`, as for the real prices.
- **Purchased and installed.** The real prices are purchased (EPA's are divided by 1.36, as in the accepted test). For the first family, purchased =
  base × material factor × pressure factor. For the second, purchased = base × Fc, which is an assumption.
- **Material:** as the record prints it. Not printed: carbon steel. Ukrainian exchangers with brass tubes, or tubes not printed in a water or oil
  heater: carbon steel shell with copper alloy tubes.
- **Pressure:** the design pressure where printed; for Ukrainian records else the working pressure. Exchangers without one: factor 1. Vessels without one: 10 bar, as in the accepted test, with 1 bar beside it. Column shells of water strippers: no pressure.
- **Vessel diameter:** length 3 diameters, as in the accepted test, unless the size is printed.
- **Column heights:** as in `tray_columns()` of `price_test.py`. Trays: 24 in spacing, sieve; what valve trays and 18 in would add is shown.
- **Fluid power** of a compressor = shaft power × 0.75; **shaft power** of a pump = printed motor power, or hydraulic power / 0.75 (both
  efficiencies as assumed in Borisut 2019, PDF page 4).
- **Limits.** A real price outside the printed size or pressure limits is not counted. It is listed apart. No extension by a factor of 2.
- **What is sorted together:** the families of `price_test.py`; like goods apart as in Part 1b of decision 2026-12-24-02 (air receivers, packages). Exchangers near 3,000 psig are a kind of their own, outside the formula's 140 bar: shown, not judged.

### What was known before

- **Known results, so no test:** the coordinator had tried the second family on `wooley99-d-501` (+11 %), `wooley99-d-502` (+6 %),
  `wooley99-e-502` (+80 %), `harris13-a-e-303` (+54 %) and `harris13-b-e-306` (+480 %). For the tray columns this is the chosen formula, so **the tray column result is not blind**.
- The US prices themselves are printed in earlier decisions and were read. No error of the first family on any of them was known.
- **Kept aside:** everything except those five. The script reads the other prices only when its constant `FROZEN` is set, in a commit of its own.
- The Ukrainian prices are reported apart: the formulas are for the US level. The question there is whether formula over real is stable.
