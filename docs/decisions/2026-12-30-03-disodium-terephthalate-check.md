# 2026-12-30-03: The estimate for disodium terephthalate against measurements

Number 13 of [TO_DOWNLOAD.md](../missing-properties/TO_DOWNLOAD.md), sent by the maintainer on 2026-12-30: Rezazadeh and others, J. Chem. Eng. Data (2021), [free manuscript](https://orbit.dtu.dk/en/publications/02c3175d-1d2e-4764-8e95-078ea4af3d92).

## Result

**The estimate stays, and now it is tested.** No number of the model changes. Disodium terephthalate takes the Pitzer numbers of disodium fumarate, with a stated error of up to 17 % in the osmotic coefficient ([2026-12-29-07](2026-12-29-07-organic-acids-as-ions.md)).

Osmotic coefficient (how strongly the salt holds the water), from the freezing points of Table 8, with the NaOH that the bought salt carried:

| Salt, mol per kg of water | NaOH | Measured | CHEPTA | Difference |
|---|---|---|---|---|
| 0.390 | 0.128 | 0.832 | 0.835 | 0 % |
| 0.495 | 0.162 | 0.814 | 0.847 | +4 % |
| 0.556 | 0.182 | 0.805 | 0.855 | +6 % |
| 0.611 | 0.200 | 0.779 | 0.863 | +11 % |

## Why no fit

**The paper's two series contradict each other where the solution is thin.** Near 0.09 mol/kg:

| Series | Osmotic coefficient |
|---|---|
| Salt made from the acid (Table 7) | 1.05 |
| Bought salt with 6 % NaOH (Table 8) | 0.69 |
| CHEPTA's estimate | 0.82 |

Salts of this kind lie near 0.8 there. A fit would carry one of the two errors into every solution. The freezing point also gives the value near 0 °C, while CHEPTA's numbers are for 25 °C.

## For precipitation (step E7)

The solubility is new and useful. In water with a little NaOH 12 to 13 % by weight dissolve, nearly the same from 25 to 70 °C; more NaOH lowers it to 10 %.

| Solubility product, ln K, with CHEPTA's activities | 25 °C | 40 °C | 50 °C | 60 °C | 70 °C |
|---|---|---|---|---|---|
| Titration (Table 4) | -2.66 | -2.89 | -3.03 | -3.11 | |
| Weighing (Table 5) | -2.84 | -2.98 | -3.10 | -3.18 | -3.27 |
| Weighing, more NaOH (Table 6) | -2.81 | -3.00 | | -3.13 | |

With little and with much NaOH the product is the same within 0.05, as it must be. This is a weak test: without any model it differs by only 0.02 at 25 °C. The solid is taken as the salt without water, as the paper calls it. Above 25 °C the ion pairs keep their values of 25 °C.

The paper also has the solubility with ethylene glycol (recycling of PET); it is not transcribed, because CHEPTA's ion model is for water only.

## To check

The rows of `validation/data/electrolytes/organic_disodium_terephthalate.json` against Tables 4 to 8 of the paper. Test: `test/organic-ions.test.js`.
