# 2026-12-27-02: the last changes of the cost calculation, and the maintainer's answers

Branch `claude/cost-last-engine`. Builds what the maintainer accepted on 2026-12-26 and 2026-12-27. No new price search, no other price changed.

## In short

- **The simulated methanol plant falls from 220 to 152 million $.** Its largest exchangers were too large, because their gas is rich in hydrogen. Their sizes are now marked "rough" and their price ranges are wider.
- **The five published plants and the eight examples do not move by a cent.**
- **An added drum needs only its volume, an added exchanger only its area.**
- **The estimate speaks in plain words.** Decision numbers and names of fields stand apart, in fields of their own.
- **A machine under vacuum says "vacuum", not 0.** Example: "2.69 bar in the shell, vacuum in the tubes".

## 1. Exchangers with hydrogen-rich gas

Built as section 7 of [2026-12-26-09](2026-12-26-09-hydrogen-exchangers.md) says. The gas film comes from the gas's own properties, from half hydrogen and 10 bar.
**Order:** your own area, your own U, the block's own area, then this rule. For gas that partly condenses against cooling water the printed 300 W/(m² K) stays.

**The simulated methanol plant,** every machine that changes (purchased, dollars of 2025):

| Machine | Area before, m² | After, m² | Price before, $ | After, $ | Range before, M$ | After, M$ |
|---|---|---|---|---|---|---|
| HE4, feed against reactor product | 148,547 | 48,399 | 82,310,000 | 26,809,000 | 32.9 to 131.7 | 5.4 to 85.8 |
| HE5, column feed against reactor product | 41,299 | 17,643 | 21,773,000 | 9,300,000 | 8.7 to 34.8 | 1.9 to 29.8 |
| HE2, between compressors | 2,189 | 1,566 | 1,151,000 | 825,000 | 0.46 to 1.84 | 0.17 to 2.64 |
| HE6 | 248 | 127 | 137,000 | 78,000 | 0.055 to 0.219 | 0.016 to 0.251 |
| FLASH3-heater | 14.3 | 6.56 | 20,800 | 15,400 | 0.008 to 0.052 | 0.003 to 0.077 |

| Whole methanol plant, at least | Before | After |
|---|---|---|
| **Equipment, usual reactors** | **220 million $** (140 to 301) | **152 million $** (95 to 248) |
| Equipment, reactors as drawn | 512 (305 to 719) | 443 (245 to 657) |
| Installed, a factor for each type | 804 (481 to 1,346) | 534 (309 to 923) |
| Installed, one factor | 946 (565 to 1,583) | 652 (378 to 1,127) |

HE4 and HE5 are still about twice the printed areas. That part is the small temperature difference inside the exchanger. The warning now says so.

**The five plants of the fixture.** Their lists hold printed or fixed areas, so nothing moves:

| Plant | Before and after, M$ |
|---|---|
| Methanol / ethyl acetate / butyl acetate / ethylene glycol / benzene | 155.2 / 9.35 / 15.7 / 11.1 / 7.74 |

If the benzene plant's feed heater took its area from the new rule (122 instead of 369 m²), it would cost 71,000 instead of 181,000 $ and the plant 7.63 million $, 1.4 % less.

**How the wider range is made.** Both limits of the price range are multiplied: 40 to 160 % becomes 20 to 320 %, because half or twice the area comes on top of the error of the price rule. This is my reading of "widened by 0.5 to 2 times".

**Where the engine and the Python script differ:** 11 of the 12 covered exchangers and HE4, HE5 and the benzene heater agree within 0.1 %. HP-203 comes out 8 % lower (34 instead of 37 W/(m² K)): its other side is flue gas, whose density CHEPTA takes at the hotter end.

## 2. Added equipment

- A drum or vessel by its volume alone: it is taken three times as long as wide. An exchanger, condenser or kettle by its area alone.
- Diameter, length and heat duty are taken as before when they are given.
- The Add equipment form follows by itself: it asks only for the volume or the area. For a machine of the flowsheet the same holds.

## 3. Words

| Before | Now |
|---|---|
| "size.volume_m3 = 1,000 m³ is above 520" | "the volume, 1,000 m³, is above 520" |
| "five plants, decision 2026-12-25-11, section 5" | "as in the five published plants" |
| "Give size.volume_m3, or your own price (own_price: price, currency, year)." | "Give the volume (m³), or your own price." |
| "moved with WPU1075" | "moved with the price index "Heat exchangers and steam condensers"" |
| "area_m2 = 30: given by you" | "Heat transfer area 30 m²: given by you" |

- **The references are kept:** `references` of a machine and of a warning, `limit.field`, `missing_field`, `give.fields`, `index.id`. The list is in [models/cost.md](../models/cost.md#what-a-person-reads).
- **Ready for the screen:** `pressure_text`. The CSV file has it as a column of its own, and no 0 for a vacuum.
- **A message about wrong input still names the field,** because it answers the person who typed it.
- **A test looks for such words** in the eight examples, every kind of machine and every kind of added equipment.

## 4. The maintainer's answers, recorded

| Decision file | Answer |
|---|---|
| [2026-12-26-06](2026-12-26-06-cost-of-a-flowsheet.md), cost of a flowsheet | all seven accepted, 2026-12-26 |
| [2026-12-26-07](2026-12-26-07-electrolytes-proposal.md), electrolytes (0035) | accepted with changes: Pitzer and electrolyte NRTL both in 0.8, on one shared ion solver; salts, acids and caustic first, amines last; no downloads now |
| 2026-12-26-08, electrochemical cell (0036) | accepted, 2026-12-26: after the electrolyte model, so without the simplified salts; CO2 cells only the theoretical minimum in 0.8. The file is on pull request 350 |
| [2026-12-26-09](2026-12-26-09-hydrogen-exchangers.md), hydrogen-rich gas | all three accepted, 2026-12-27 |
| [2026-12-26-10](2026-12-26-10-operating-cost.md), operating cost | all six accepted, 2026-12-27 |
| [2026-12-27-01](2026-12-27-01-cost-screen.md), the screen | all three accepted, 2026-12-27 |

**Order for 0.8** (the maintainer, 2026-12-27): cost; then the electrolyte model and heat integration (0031) at the same time; then the electrochemical cell; then the P&ID trial (0034). The maintainer decides the release.

## 5. Lessons for the skills

Four lines in [building-a-process-simulator](../../ai/skills/building-a-process-simulator/SKILL.md). The other lessons of the cost work already stand in the cost skill of pull request 354, so they are not repeated here.

## For the maintainer to decide

1. **Should the price of a machine be called "rough" too when its size is rough?** Built now: the size is marked rough, the price keeps the label of its price rule ("provisional, size rough"), as the accepted text says. Recommended: yes, call it rough. A price cannot be surer than its size, and the methanol plant now reads "provisional 93 %" although HE4 and HE5 are a quarter of it.

## Limits

- The rule did not pass its test: 9 of 12, and the goal was 10. "Rough" stays until data sheets of real exchangers are found.
- Condensation in the gas is not counted.
- Heating steam below 100 °C is itself under vacuum. The list does not mark the steam side of such an exchanger, as before.

## Checks

- `node --test test/cost-*.test.js test/hydrogen-exchangers.test.js`, all pass. New: `test/cost-words.test.js` and five tests in `test/hydrogen-exchangers.test.js`.
- The methanol plant was solved once from Lab's request and priced with the old and the new program.
- No source was opened and no number was added by hand. The full test run is done by CI.

**Please check:** the table of the methanol plant with your own feeling for such exchangers, and the wording of the warning:

> The area of HE2, HE4, HE5, HE6, FLASH3-heater is rough, because the gas is rich in hydrogen: with the rule used, 9 of 12 published exchangers came out inside a factor of 2. The range of their prices is wider for it. If an area looks too large, look at the temperature difference inside the exchanger too: where it is small the area grows, and no better U changes that, only the process. Give your own U or area where you have one.
