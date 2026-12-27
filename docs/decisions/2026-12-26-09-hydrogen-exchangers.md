# 2026-12-26-09: the size of exchangers with hydrogen-rich gas

Branch `claude/cost-hydrogen-u`. Research, data, a script and tests. **Nothing in the engine changes here** for two reasons (the rule was built later, on 2026-12-27): the rule missed its goal by one exchanger, and pull request 348, which changes the same files, was not in `main`.

## In short

- **The coefficient is only half of the error.** HE4 comes out 5.4 times too large: 2.1 times from the coefficient, 2.35 times from the temperature difference, 1.08 times from the duty.
- **The temperature difference is a difference of method.** The paper uses the end temperatures. CHEPTA looks inside the exchanger, where the gas starts to condense and the two sides come within 6 K. If the gas really condenses there, the paper's area is too small.
- **A simple rule was tried:** the same gas flow as today, but with the gas's own conductivity, viscosity and heat capacity. It was committed before the comparison (49c5461).
- **It missed the goal, narrowly:** 9 of 12 exchangers inside a factor of 2. The goal of 4 of 5 needs 10. Today's coefficient gets 2 of 12.
- **On HE4 and HE5, the test at the end, it does well:** 0.70 and 0.85 times the printed area on the paper's own streams. Today: 2.0 and 2.0 times.
- **The evidence is thin.** Only one of the 12 is a real exchanger. The others are estimates or typical coefficients, and seven come from one thesis.
- **So the warning stays.** With the rule, the simulated methanol plant would cost about 153 instead of 220 million $. Whether to use it with the label "rough" is question 1 below.

## 1. Why the area is too large

Paper: Table S14. Simulated: the closed plant (`plant-vl-boilup.request.json`), solved again for this task.

| | HE4, feed against reactor product | HE5, column feed against reactor product |
|---|---|---|
| Printed area, m² | 27,270 | 8,520 |
| CHEPTA, simulated plant, m² | 148,500 (5.4 times) | 41,300 (4.8 times) |
| **Coefficient:** paper / CHEPTA, W/(m² K) | 150 / 70 → **2.1 times** | 300 / 150 → **2.0 times** |
| **Temperature difference:** paper / CHEPTA, K | 25.8 / 11.0 → **2.35 times** | 40.4 / 15.1 → **2.67 times** |
| **Duty:** CHEPTA / paper, MW | 114 / 105.5 → 1.08 times | 93.6 / 103.3 → 0.91 times |
| The three multiplied | 5.4 | 4.8 |

- **Which coefficient:** air at 10 m/s in a 20 mm tube, 45 W/(m² K), moved with the density of the gas (`src/cost/sizes.js`). At 70 bar the reactor product gets about 155 W/(m² K). It does not know that the gas holds hydrogen.
- **Temperature difference.** From the end temperatures the simulated HE4 would have 28.0 K and HE5 37.4 K, close to the paper. By zones they have 11.0 and 15.1 K. In HE4 the product starts to condense near 150 °C and the smallest difference is 5.7 K, inside the exchanger. In HE5 it is 2 K, where the column feed starts to boil.
- **The paper's coefficients are typical values too.** The article says it assumed "typical global heat transfer coefficients reported by the VDI Atlas". So its areas are no measurement.
- **Units in parallel and plates** play no part: both sides are total areas of plain tubes. A real plant might choose plates or a larger temperature difference for this duty. 148,500 m² of tubes is hardly a sensible design (judgement of the assistant).

## 2. The exchangers found

19 exchangers from four open sources; 12 are inside the limits of the rule (half hydrogen or more, 10 bar or more). Wherever a coefficient is printed, duty, area and temperature difference give it back within 3 %.

| Source | What its areas rest on | Exchangers | Covered |
|---|---|---|---|
| [NREL/TP-5100-62402](https://www.osti.gov/servlets/purl/1215006) (2015), Appendix J, p. 147 | estimate of the design team, with an engineering company | 6 | 2 |
| [NREL/TP-510-37408](https://www.osti.gov/servlets/purl/15016221) (2005), Appendix G, PDF p. 151 | typical coefficients, "primarily Perry" | 5 | 2 |
| [Tovazhnyanskyy et al.](https://www.aidic.it/cet/17/61/245.pdf) (2017), p. 1487 | **a real exchanger** in an ammonia converter, 300 bar | 1 | 1 |
| [Nosherwani](https://fenix.tecnico.ulisboa.pt/downloadFile/1126295043837316/thesis%20v4.pdf), thesis, Lisbon (2020), Tables 11 and 12 | typical coefficients: 300 with water, 50 gas against gas | 7 | 7 |

Two of the four are reports of the same laboratory, ten years apart and by different teams.

**One assumption in the real exchanger:** its duty was measured on the plate exchanger that replaced the tubes. That the tubes did the same duty is ours.

**Left out, and why:** a Delft design of 1994 (it contradicts its own coefficients); two refinery-type designs of PNNL (oil and hydrogen together, no duties beside the areas); a methanol paper without a legal open copy; the LaPorte and Kingsport methanol units (no area printed). `docs.nrel.gov` could not be reached from here; the same reports are on `osti.gov`. CORE's search found nothing; one of five requests ran into its time limit. No list of a refinery or ammonia plant with real data sheets was found.

## 3. The rule

| | What | Main choice |
|---|---|---|
| **A, main** | Gas film from Gnielinski's equation with the gas's own properties, at the flow CHEPTA already takes for every gas (density × velocity² = 120 Pa) | no new setting |
| **B, for comparison** | The same equation, at the flow that uses up 5 psi (0.34 bar) of pressure drop in 12 m of tube | 5 psi printed in the 2005 report; 12 m is our choice |
| **Table, for comparison** | One more row in the table: the mean printed coefficient of the other sources | – |

- **Source of the equations:** Lienhard and Lienhard, A Heat Transfer Textbook, 6th edition, eqs. (7.41), (7.42) and (11.119a to c), free.
- **Check:** for air the equation gives 48 where the same book's table prints 45 W/(m² K).
- **Not in the rule:** condensation in the gas. No open source for a method was found. The area then comes out on the large side.
- **Outside the printed range:** the equation is for Prandtl numbers from 0.6. Mixtures of hydrogen with heavier gas go down to 0.4.
- **Seen before the rule was written:** the printed coefficients of the methanol paper and of most sources. No comparison had been calculated.

**The same choice as proposal [0031](../../proposals/0031-heat-integration.md), part B** (accepted, not built): Gnielinski's equation with the smooth-tube friction factor for the film, and the Mason and Saxena
mixture rule, from the same book. So the later step can use this calculation again. Three differences to know:

- **Pressure drop:** 0031 uses Colebrook's equation, rule B used the smooth-tube factor (7.42). With Colebrook, checked afterwards, the coefficients of rule B move by at most 1.7 % and its count stays 2 of 12. Rule A has no pressure drop in it.
- **Not in rule A:** the corrections of 0031 for gas that is heated, for short tubes and for low flow.
- **Prandtl number below 0.6:** 0031 keeps to the printed range. Hydrogen mixtures go below it (0.4), so part B has to decide what to do there.

## 4. The result

Calculated over printed area. Inside a factor of 2 means 0.5 to 2. **Bold** is outside.

| Exchanger | Service | Printed U | Today | Rule A | Rule B | Table |
|---|---|---|---|---|---|---|
| NREL 2015, HP-203 | flue gas at 2 bar against methanol feed | 171 | **5.5** | **4.6** | **4.3** | 0.55 |
| NREL 2015, HP-303 | synthesis gas against methanol feed | 255 | **4.2** | 1.5 | **0.42** | 0.82 |
| NREL 2005, H-409 | shifted gas with water in it, cooling water | 840 | **7.4** | **3.4** | 1.3 | **3.6** |
| NREL 2005, H-502 | hydrogen, 70 bar, cooling water | 840 | **11** | 1.5 | 0.89 | **3.6** |
| Ammonia converter, real | feed against product, 300 bar | 318 | **3.2** | 0.89 | **0.32** | 1.1 |
| Thesis, W cool 2 | synthesis gas, 18 bar, water | 299 | **4.2** | 1.1 | **0.45** | 0.75 |
| Thesis, W cool 3 | same, 43 bar | 301 | **3.0** | 0.89 | **0.39** | 0.76 |
| Thesis, W cool 4 | same, 67 bar | 299 | **2.4** | 0.78 | **0.36** | 0.75 |
| Thesis, W cool 5 | same, 92 bar | 300 | **2.2** | 0.72 | **0.35** | 0.76 |
| Thesis, W cool 6 | same, 123 bar | 302 | 2.0 | 0.68 | **0.34** | 0.76 |
| Thesis, Cool 7 | ammonia product, water | 300 | **2.02** | 0.66 | **0.34** | 0.76 |
| Thesis, HE-01 | ammonia feed against product | 50 | 0.63 | **0.16** | **0.05** | **0.13** |
| **Inside a factor of 2** | | | **2 of 12** | **9 of 12** | **2 of 12** | **9 of 12** |

**The three failures of rule A**

- **HP-203:** the gas on the other side is flue gas at 2 bar, and it limits the exchanger. The hydrogen rule cannot help there.
- **H-409:** 30 % of the stream is already liquid water, and more condenses. The rule counts dry gas only.
- **HE-01:** the thesis takes 50 W/(m² K) for any gas against any gas, also at 150 bar. The real ammonia exchanger at 300 bar has about 320.

**A or the table?** Both reach 9 of 12. A misses pure hydrogen by 1.5 times, the table by 3.6 times. A uses no exchanger as input; the table row is made of the same exchangers it is judged on, less one source. A is the better base.

**A correction on the way.** In the first run the assistant had marked three exchangers as covered by hand (HP-403, HP-404, HP-405). Their gas has 48 % hydrogen, just under the limit of 50 % written before. That count was 9 of 15. The script now works out the coverage from the limits; the verdict is the same, not passed.

**Looked at afterwards, not a test:** with a limit of 40 % instead of 50 %, A gets 9 of 18. The six new ones come out 2.4 to 3.7 times too large (today 4.5 to 6.2 times). All have a printed coefficient near 170 or from 550 to 720. So the rule helps there too, but not enough.

**HE4 to HE7, the test at the end**

| | Printed, m² | Today, paper's streams | Rule A, paper's streams | Rule A, simulated plant |
|---|---|---|---|---|
| HE4 | 27,270 | 2.0 | **0.70** | 48,400 m², 1.8 times |
| HE5 | 8,520 | 2.0 | **0.85** | 17,600 m², 2.1 times |
| HE6 | 240 | 4.2 | 2.1 | 127 m², 0.53 times (a quarter of the paper's duty) |
| HE7 | 4,280 | 2.1 | **0.99** | 4,640 m², 1.1 times |

What is left in the simulated plant is the temperature difference of section 1. "Today" is a little lower here than in decision 2026-12-25-11 (2.16 and 2.44), because the density is taken at the mean temperature and not at the hotter end.

## 5. What it would do to the price

Purchased price in million $ of 2025, carbon steel, 70 bar, built-up price of the five plants.

| Simulated methanol plant | Today | Rule A | A with half to twice the area |
|---|---|---|---|
| HE4 | 80.9 | 26.4 | 13.2 to 52.7 |
| HE5 | 22.5 | 9.6 | 4.8 to 19.2 |
| Both | 103 | 36 | 18 to 72 |
| **Whole plant** | **220** | **about 153** | about 135 to 189 |

The list made from the paper gives 156. That the two now agree is partly luck: the areas of HE4 and HE5 are still about twice the paper's.

| The five plants of the fixture | Change |
|---|---|
| Methanol | none: its areas are the printed ones |
| Benzene, feed heater (61 % hydrogen, 25 bar, steam) | 369 → 122 m², 181,000 → 71,000 $; the plant's 7.7 million $ falls by 1.4 % |
| Benzene, effluent cooler | 203 → 201 m²: today's printed 300 and the rule's 302 are the same |
| Ethyl acetate, butyl acetate, ethylene glycol | none: no hydrogen-rich gas |

**Range:** at this size the price follows the area. An area wrong by 2 times makes the price 0.5 to 2 times. This comes on top of the price rule's own range.

## 6. For the maintainer to decide

> **All three accepted by the maintainer on 2026-12-27, as recommended.** Built the same day as section 7 says: [2026-12-27-02](2026-12-27-02-cost-last-changes.md), with the plants before and after.

1. **Use rule A with the label "rough", and keep the warning?** Recommended: yes. It did not pass, so it must not be called tested. But today's coefficient is the same formula with the properties of air, and it does far worse: 2 of 12. A warning beside a number that is 3 times too large helps less than a warning beside a better one.
2. **Say in the warning that a small temperature difference is the second reason?** Recommended: yes. The user can then change the process, which no coefficient does.
3. **Keep the limit of 50 % hydrogen?** Recommended: yes for now. Below it the rule was only looked at afterwards.

**What is missing for "tested":** data sheets of real exchangers with area, duty and temperatures: feed against product in a methanol or ammonia plant, a hydrogen cooler, a hydrotreater. Five from two owners would do. Also an open source for gas that partly condenses.

## 7. The change in the engine, if question 1 is a yes

To be made on `main` after pull request 348, nothing else moves:

- **`src/cost/sizes.js`:** a side `{ gas: density, film: h }`. In `resistance`, `1 / side.film + rf("stable-gases")` where `film` is given, else as today. Export `hydrogenFilm({ rho, mu, k, cp })`; the function `film` in `test/hydrogen-exchangers.test.js` is that function, tested.
- **`src/units/kinetic-reactors.js`:** beside `wilke`, the same sum for the conductivity (`mixtureK` in the test).
- **`src/cost/machines.js`, `fluidOf`:** where the gas has half hydrogen or more and at least 1,000 kPa, calculate `film` at the mean temperature of the side. If a component has no vapour viscosity or conductivity, use today's value and say so.
- **Cooling water:** the printed 300 W/(m² K) for hydrogen-rich gas that partly condenses stays; the rule gives 302 and 336 for the same two services.
- **Order:** the user's own area, the user's own U, the block's own area, then the rule.
- **Words beside the size:** "gas film from the gas's own properties, rough: 9 of 12 exchangers inside a factor of 2, decision 2026-12-26-09". `HYDROGEN_AREA` stays, with these numbers and the sentence of question 2. The price range of such an exchanger is widened by 0.5 to 2 times.
- **`src/data/cost.json`:** no change. **`docs/models/machines.md`:** one row in the table of coefficients.

## Checks

- `node --test test/hydrogen-exchangers.test.js`: 4 tests. The engine's own gas properties give the same coefficients as the Python script within 0.1 %.
- `python validation/python/hydrogen_exchangers.py --write` makes every number of sections 4 and 5, except HE4 and HE5 at "today", which are the engine's areas of decision 2026-12-26-06 with the same price formula. The script's own 139,900 and 40,600 m² differ by the density remark above.
- No person has checked a value yet. The compositions of the 2005 report were read from pictures.

**Please check against the source**

| Value | Where |
|---|---|
| HP-303: 15.3 MMBtu/h, 28.0 °F, 45 Btu/(h ft² °F), 12,163 ft² | [NREL 2015](https://www.osti.gov/servlets/purl/1215006), Appendix J, p. 147 |
| H-502: 1.5 MMBtu/h, 25 °F, 150 Btu/(h ft² °F), 396 ft² | [NREL 2005](https://www.osti.gov/servlets/purl/15016221), Appendix G, PDF p. 151 |
| Tubes of 148 m²; 5.55 kg/s; 496 → 190 °C, 78 → 373 °C | [Tovazhnyanskyy 2017](https://www.aidic.it/cet/17/61/245.pdf), Table 2 and below, p. 1487 |
| W cool 4: 820 kW, 43.51 K, 63 m² | [thesis](https://fenix.tecnico.ulisboa.pt/downloadFile/1126295043837316/thesis%20v4.pdf), Table 12, p. 37 |

## Lines proposed for the shared documents

- **docs/DECISIONS.md, open items:** "Exchangers with hydrogen-rich gas ([2026-12-26-09](decisions/2026-12-26-09-hydrogen-exchangers.md)): use the rule from the gas's own properties, labelled rough (9 of 12, goal 10)? Real data sheets wanted."
- **docs/COST_METHOD.md, where exchanger areas are described:** "With hydrogen-rich gas under pressure today's coefficient is mostly 2 to 11 times too low; half of the error in the methanol plant is the temperature difference, not the coefficient (decision 2026-12-26-09)."
- **ROADMAP.md, track E1:** "Hydrogen-rich gas: rule tried 2026-12-26, one exchanger short of its goal; engine unchanged."
- **docs/README.md, ARCHITECTURE.md:** no change.
