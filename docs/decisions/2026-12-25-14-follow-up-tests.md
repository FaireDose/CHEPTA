# 2026-12-25-14: three tests on prices already recorded, and three bids for a large CO₂ compressor

Branch `claude/cost-followup-tests-c2p`. Records, scripts, a test and documents; nothing in the engine or the interface.

## Part 1: the rules, written and committed before the first comparison

Script: `validation/python/follow_up_tests.py`, committed together with this part. Without `--compare` it prints sizes, weights and rates only.

**Pass** (the maintainer, 2026-12-24): calculated over real, less one, between −37.5 % and +150 % for at least 8 of 10 prices, with at least five calculated prices from two
sources. A refused price is counted as refused. Nothing is changed after the result is seen; what is added later is marked "added after the result, in no verdict".

### What was already known

No test here is fully blind. What I had seen when I wrote the rules:

| Test | Known before |
|---|---|
| A | Everything but the joint result: Czechia alone 14 of 16 (decision 2026-12-25-05); Poland without the two prices 22 of 27, and Poland over Czechia 1.03 (decision 2026-12-25-06) |
| B | The prices of the two process exchangers (261,000 and 149,875 zloty), and the lowest, middle and highest price of the helical ones: decision 2026-12-25-06 prints them. The prices of the single helical units I did not look up. The method was fixed on 2026-12-24, before any of these prices was recorded |
| C | The prices of seven of the 21 units, by the same decision (`pl20-ar-15p5`, `pl20-at-15p5`, `pl22-ar-3`, `pl24-at-6`, `pl24-at-2p5`, `pl21-at-3p2`) and by one slip of mine (`pl23-at-0p02`: a price stood in a print-out in which I had meant to hide all prices). Also: the frozen US command could calculate none of the 21, and direct scaling by volume had 13 of 24 inside |
| D | The size of the machine, not the bids |

### A. Air screw compressors, Czechia and Poland

- Prices: all screw compressors of both countries, by motor power, without `pl21-co-45` and `pl26-co-23` (they include a pipe network). 17 Czech and 27 Polish prices.
- Method: `predict` of `price_test.py`, unchanged: three nearest in size, slope from the prices themselves, refused beyond a factor of 2 outside the sizes.
- **Judged:** (1) both countries together, a whole buyer left out; (2) a whole country left out: Polish prices from Czech ones only, and the reverse.
- **One level for both countries** only if the factor between them lies between 0.8 and 1.25 **and** each direction of (2) passes by itself.
- The level of each country is stated at 7.5, 15 and 55 kW, on lines with one common slope. Reported also: up to 11 kW and above.

### B. The built-up exchanger price on the eight Polish exchangers

- `build()` of `exchanger_built_up.py`, unchanged. Read from the notice: area, material, pressures, number, year. Everything else is the default of [COST_METHOD.md](../COST_METHOD.md) section 10: tubes 19.05 × 1.65 mm,
  6.1 m long, rolled. The helical tubes of the JAD heaters are not known to the method; they are calculated as straight ones.
- **Shop rate:** as for Ukraine, year by year. Eurostat's value added per hour (C25.29; C25.3 has no Polish value), divided by the two US shares that make it the same quantity as the US rate. The years 2021 and 2024 were
  read from the same Eurostat table; 2020 and 2025 move with the Polish labour cost index. 153.8, 212.0 and 190.3 zloty per production hour in 2021, 2022 and 2023. All in dollars of the day of the offer, as for Ukraine.

| Unit | Can it be calculated? |
|---|---|
| `pl22-hx-80`, 80 m², 304 | yes, judged |
| `pl23-hx-10p2`, `pl21-hx-5p7`, `pl21-hx-5p7b`, helical | yes, judged |
| `pl23-hx-24p4`, 24.4 m², 316L | shown, not judged: one price for two units, and the shell of one works at 30 bar; the method is accepted to 16 bar |
| `pl21-hx-2p2`, helical | shown, not judged: 2.2 m², below the accepted sizes (about 6 to 400 m²) |
| `pl26-hx-10`, helical | **no**: the material is not printed |
| `pl21-hx-2p2b`, helical | **no**: material and pressure are not printed |

**So four units are judged, one fewer than a verdict needs.** This is known before the run. The process exchangers and the helical heaters are reported apart. Shown beside, in no verdict: tubes 3 m long; the printed tubes of the
two process units; the US shop rate.

### C. Stirred tanks and reactors, Poland

> price = weight × price of stainless plate per kg + hours × Polish shop rate

- **Weight:** section 9 for stainless steel, with the greatest printed pressure inside (none printed: no pressure), the wall also thick enough for a printed vacuum, never below 6 mm. A jacket adds 4 mm of plate over 80 % of the height and the bottom (section 22).
- **Hours:** 21.53 × W^0.4673, the stainless line of section 10. **Refused:** weights more than a factor of 2 outside the vessels behind that line (132 to 35,990 kg).
- **The mixer cannot be priced.** The accepted line (section 22) is a US level. For Polish machines the only like comparison is the screw compressor, half the US price (0.51); the only mixer outside the US, one Ukrainian contract,
  costs about a seventh of the US line (1,900 against 13,600 dollars of 2025 at 2.2 kW). The two do not agree, and there is no Polish mixer price. So the judged price is the **vessel with its jacket, without a mixer**, which should come out low.
- Shown beside, in no verdict: the same with the mixer at the US line; motor power as printed, else 0.8 × volume × typical power of section 22 (3 kW/m³ for thick liquids: anchor, scraper, homogenizer, viscous or semi-solid product; 0.1 for the rest).
- **Five units are refused: the material is not printed** (`pl21-ar-1p5`, `pl24-at-6`, `pl25-at-2`, `pl21-at-0p35`, `pl23-at-0p02`). One is too light (`pl22-at-0p1`). 15 are judged. Shown beside: all taken as stainless.
- The weight is calculated also where the notice prints one, because a process study does not know it. The two printed weights, 7,500 and 6,500 kg, are more than twice the calculated 3,105 kg. This was seen before the run and not corrected.
- Reported apart: tanks, reactors, vacuum mixers with homogenizer.

### D. Three bids for one CO₂ compressor

13,300 kW, three stages to 83 bar, with motor, gear and variable speed drive; year about 2020, not printed. **No verdict is possible: one machine is one source.** The formulas already in the repository are used as they stand: the
geared compressor of Weiland (kind B, without the driver), the two published ones (`compressor`, outside its 450 to 3,000 kW; `compressor-guthrie`). Beside them Weiland's compressor with the motor formula of the same paper, which comes
from a cost program and is for comparison only. Formulas move with WPU114 to 2020; shown also for 2019 and 2021. The barrel compressor (dense CO₂ at the inlet) and the air screw formulas are for other machines and are not used.
