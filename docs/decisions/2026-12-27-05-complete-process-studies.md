# 2026-12-27-05: what complete, published process studies teach

Branch `claude/skill-cost-estimation`. Numbers with source, page and table: `validation/data/cost/process-studies.json`.

## The rule for the comparison, written before it was calculated

**Question.** From the purchased equipment that a study prints, how close do CHEPTA's two accepted ways (COST_METHOD, section 11) come to the plant cost that the study prints?

| Point | Rule |
|---|---|
| Cases | every plant of the new studies that prints purchased equipment and plant cost: ten plants and one plant area. Two plants print only one factor; their purchased cost is plant / factor |
| Compared with | the plant with engineering and contingency, without land, working capital, owner's costs and interest during building |
| Way 1, by type | Σ (purchased × factor of the type) × 1.175 × 1.60. Only where the study prints single machines: three plants. Kinds without a row take the row that the program takes ("package", "boiler", "turbine") |
| Way 2, one factor | purchased × 1.10 × G. The kind of plant is fixed in the file: solids and fluids for biomass, fluids for gas |
| Site | "new site" is the main result, because all studies assume a new plant. "Existing site", the program's default, is shown beside it |
| Good | within ±30 % of the printed plant |
| Report | every case, misses included. Also way 2 without the 1.10, as proposed in section 11 |
| After the test | no factor is changed |

I had seen the printed totals and factors when I wrote this, because I had to read the tables first. No CHEPTA result had been calculated. The studies' plants are estimates, not built plants: this tests whether CHEPTA agrees with other estimators, not whether it is right.
