# 2026-12-25-07: more textbook formulas printed in open papers, and the compressor formula up to the customer

Branch `claude/cost-textbook-formulas-c2i`. Records, scripts and documents only, nothing in `src/` except licence lines.

## Part 1: written before the test

Committed before the script was run on any real price. Later changes are listed in Part 4.

### The pass rule

- A shown price of 100 means a real price from 40 to 160: calculated over real, less one, from −37.5 % to +150 %.
- **A kind passes when at least 8 of 10 real prices are inside,** with at least five prices from two sources. Five or more from one source: "passes, one
  source", which is not a full pass. Fewer than five: "too few to judge", with the numbers shown.
- Nothing is fitted, and no formula or setting is changed after its result is seen.
- A formula without a real price of the same thing is "not tested". It is shown to the user and never enters a total.

### Which formula

A formula is usable when an open paper under CC BY prints all its constants, a second open document prints the same, and its year is printed. All formulas
that were found go back to Turton's book. No open document quotes a price of Perry's table (base price, base size, exponent).

| Kind | Chosen | Treated as | Real US prices |
|---|---|---|---|
| Agitated vessels, jacketed | `agitated-vessel` | judged | six skids of one contractor |
| Fans | `fan-radial` | judged | one |
| Fired heaters | `fired-heater` | shown: the only price is a package with pumps and tank | one |
| Plate exchangers | `exchanger-plate` | shown: the factor for stainless plates is printed as 1, 2.4, 2.45 and 2.5 without naming the material | three; Czech and Ukrainian ones apart |
| Turbines | `turbine-axial`, a gas turbine or expander | shown: the prices are of steam turbines with generator | two |
| Packing | `packing-loose` | shown: the prices are per ft³, without a volume. **Result seen before** | two |
| Crystallizers, drum filters, steam boilers for gas and oil, kettle and double-pipe exchangers | one formula each | not tested | none of the same thing |
| Evaporators, mixers, centrifuges, dryers | none | the constants stand only in papers under NC or ND, or in student reports without a licence | mixers: about 30 prices wait |
| Vacuum equipment, conveyors, crushers and mills, dust collectors, cooling towers, blowers | none | no formula found | – |

**Mixers are not calculated, on purpose.** Two student reports print the constants. If a licensed paper turns up later, the test on the mixer prices should still be blind.

### Settings

- **Money.** Dollars of 2001, moved to 2025 with the BLS series that moves the real price of that kind: WPU1072 for vessels, WPU1075 for exchangers, WPU114 for machines.
- **Purchased** = base × material factor, as in decision 2026-12-25-01.
- **Agitated vessels in stainless steel: 3.1,** the factor printed for stainless vessels. The paper with the constants treats the row in the same way. Two other papers print one factor for
  all materials, so the result with factor 1 stands beside it. Limits 0.1 to 35 m³.
- **Fans:** the printed flow, limits 1 to 100 m³/s. Blowers (EPA, Wooley, Davis) are shown beside, not judged: a blower gives a higher pressure than a fan.
- **Plate exchangers:** 2.45, and 1 beside it.
- **Packing:** a bed of 1 m³ is assumed.

### The compressor formula up to the customer

- **Maker's price:** the DOE formula already recorded (decision 2026-12-25-04), average machine (EL 3).
- **Baseline price:** the same formula at the efficiency level that gives the printed baseline prices: d = −49 fixed speed, −30 variable speed. This was calculated from the printed table before any
  comparison. It is within 1 % of all twelve baseline values, so the table and the formula confirm each other.
- **Customer's price without sales tax** = [baseline × 1.44 + (price − baseline) × 1.29] / 1.0711 below 500 cfm; 1.40 and 1.26 from 500 cfm.
- Flow as printed, else 4.7 cfm per hp. Counted up to 110 kW (150 hp), the limit the maintainer accepted.
- **Known before:** the coordinator had compared all these prices (6 of 6; 52 of 63; 13 of 17 Czech; 3 of 13 Ukrainian). So it is a repetition, not a blind test.

### What was known before

The US prices themselves had been read in earlier decisions. For the packing the result was seen while the constants were read. No error of any other formula was known.
