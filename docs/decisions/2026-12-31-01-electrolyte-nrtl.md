# 2026-12-31-01: Electrolyte NRTL for strong acid and caustic (proposal 0035, step E11)

Branch `claude/electrolyte-nrtl-e11`. It builds on [salts in flashes](2026-12-30-05-electrolyte-flash.md), [their heats](2026-12-30-11-electrolyte-heats.md), [crystals](2026-12-30-12-salt-crystals.md) and [strong feeds](2026-12-30-13-strong-acid-and-caustic-feeds.md).

## In short

- **37 % HCl, 65 % nitric acid, 50 % caustic, 50 % KOH and 70 % sulfuric acid can now be boiled and flashed,** with the new method "Salts in water: electrolyte NRTL". Before, only their heat was known.
- **Water that is bound to the ions makes the difference.** Without it the pressure of water over strong HCl, caustic or KOH is 21 to 34 % off; with it 0.1 to 2 %.
- **Pitzer stays the method for salts to medium strength.** It is not changed. You choose; no method takes the place of the other by itself.
- **Hot nitric acid of 36 to 48 %** no longer has the heat error of the Pitzer method (up to 25 J/g; now 4), if you choose electrolyte NRTL.
- **Not built: a second solvent** (ethanol, methanol). It is the next step and is refused as before. See "Next step".

## How good it is

**Water vapour pressure at 25 °C, largest error in %.** Evaluated tables: Hamer and Wu 1972, Staples 1981, Staples and Nuttall 1977. Every second value was held back; the errors are over all values.

| | Electrolyte NRTL, two numbers | With bound water | Up to, mol/kg (% by mass) | Pitzer | Up to, mol/kg (% by mass) |
|---|---|---|---|---|---|
| HCl | 21 | 0.7 | 16 (37) | 0.3 | 6 (18) |
| HNO3 | 3.0 | 0.7 | 28 (64) | 0.5 | 8 (34) |
| H2SO4 | 72 | 3.4 | 27 (73) | 0.5 | 6 (37) |
| NaOH | 26 | 2.0 | 29 (54) | 0.1 | 8 (24) |
| KOH | 34 | 0.1 | 20 (53) | 0.04 | 8 (31) |
| CaCl2 | 13 | 0.9 | 10 (53) | 0.4 | 5 (36) |
| NaCl | 0.4 | 0.1 | 6 (26) | 0.1 | 6 (26) |

**Hot, against pressures and boiling points that no fit used** (International Critical Tables 1928, ThermoML; average and largest):

| | To, % by mass | °C | Pressure of water, % | Pressure of the acid, % | Boiling point at 1 atm, K |
|---|---|---|---|---|---|
| HCl | 38 | 25 to 110 | 1.0, 2.9 | 6, 31 (the 31 at 10 % acid, where it is small) | – |
| HNO3 | 70 | 25 to 120 | 7, 26 | 12, 30 | 0.3, 0.8 |
| H2SO4 | 70 | 25 to 140 | 3.3, 19 | – | 1.6, 3.7 |
| NaOH | 44 | 60 to 160 | 4, 15 | – | 1.3 at 36 % |
| NaOH | 49 to 60 | | see below | – | 2.8 at 49 % |
| KOH | 55 | 60 to 100 | 3.2, 11 | – | 0.8 at 44 % |

No pressure of HCl was used in the fit: its pressures follow from the activities at 25 °C and the heats.

| Azeotrope with water, 1 atm | Calculated | Measured |
|---|---|---|
| HCl | 20.4 %, 108.5 °C | 20.2 %, 108.55 °C (between two rows of the Idaho report) |
| HNO3 | 68.9 %, 121.5 °C | 67.7 %, 122 °C (between two rows of the 1928 table) |

Other boiling points at 1 atm (1928; salts of 1 mol/kg to saturation): NaCl, KCl, KBr, NH4Cl (35 %), Na2SO4, K2SO4 within 0.3 K; Na2CO3 0.8; beyond the compared strength KCl of 37 % 0.3, KNO3 of 34 % 0.4, sodium acetate of 29 % 1.0; CaCl2 to 43 % 1; LiCl 2.5; NaBr of 51 % 4.5; NH4NO3 of 66 % 4.2.

**Weaker solutions,** the same measured sets as for Pitzer:

| | Pitzer | Electrolyte NRTL |
|---|---|---|
| NaCl to 130 °C, vapour pressure, average % | 0.2 | 0.2 |
| KOH, NaOH to 40 °C | 1.6, 1.2 | 1.6, 1.3 |
| Heat of dilution, average kJ/mol: HCl, HNO3, H2SO4 | 0.01, 0.03, 0.15 | 0.06, 0.20, 0.38 |
| Heat of neutralisation, 18 values near 59 kJ/mol | 0.09 | 0.10 |
| Solubility of NaCl, Na2SO4, KCl, gypsum, average % | 0.9, 1.1, 1.0, 0.8 | 0.9, 1.2, 1.2, 0.8 |

So Pitzer is the better one for weak and medium solutions, above all for heats. All tables: `node validation/enrtl_table.mjs`.

## Caustic above 45 %: the measured values disagree

| Water over 50 % NaOH (100 g per 100 g of water) | mm Hg |
|---|---|
| 25 °C, Hamer and Wu 1972 (what the fit follows) | 2.0 |
| 20 °C and 40 °C, table of 1928 | 0.9 and 3.6, so about 1.3 at 25 °C |
| 25 °C, over saturated caustic, which is stronger still (Greenspan 1977, National Bureau of Standards) | 2.0 ± 0.5 |

- Two later sources agree against the table of 1928, so its low values below 100 °C are not followed. Against them the model is up to 50 % higher at 50 % NaOH, and twice as high at 55 %.
- At its boiling point the model is within 3 K up to 49 %, and within 3 K at 60 % too, where it is refused all the same.

## Decided while building

| Point | Choice | Why |
|---|---|---|
| Form of the bound water | places on the positive ion, filled according to the activity of the water around it (Schönert's model, printed in Wang, Clegg and Di Tommaso 2022) | a fixed number of water molecules leaves 14 % for caustic; this leaves 2 % |
| How many numbers | HCl, HNO3, H2SO4, NaOH, KOH, LiCl, CaCl2 and MgCl2 have their own bound water. Every other salt takes that of its positive ion and has only two numbers | NaCl with the bound water of NaOH gets better, not worse: 0.4 to 0.1 % |
| Mixtures of salts | one Gibbs energy, everything else derived from it | the published equations for the ions do not fit their own Gibbs energy in mixtures (up to 0.3 in ln γ) |
| Pairs without a table of activities | follow the Pitzer numbers; the answer says so | 140 of 170 pairs, mostly organic acids |
| Heat capacity of hot strong solutions | held near its value at 25 °C in the fit, as in the table of strong feeds | no free measurement above 30 °C was found. Without it, hot 65 % HNO3 came out with none at all |
| Hot pressures used in the fit | 6 values each for HNO3 and NaOH, 4 for H2SO4, one boiling point each for LiCl, CaCl2 and MgCl2 | the heats alone left 50 % caustic 8 K off |
| H2SO4 above 73 %, HNO3 above 70 % | heat only, as before, now joined to electrolyte NRTL | the ions H+, HSO4- and SO4-2 are not enough there |
| Limit | refused above 1.25 times the compared strength (Pitzer: 1.5), but for no pair below Pitzer's limit | errors grow fast at strengths that only this method reaches; elsewhere both know the same |
| Crystals | the same 14, with solubility constants of their own | the activities at saturation differ a little |

## Sulfuric acid and caustic: is a table of vapour pressures needed?

| | Recommendation | Why |
|---|---|---|
| NaOH to 53 % | **no table** | boiling within 3 K; the old table is contradicted below 100 °C |
| H2SO4 to 73 % | **no table** | boiling within 4 K |
| H2SO4, 73 to 98 % | **a table, as a small step of its own, only if you concentrate acid** | free: International Critical Tables III, page 303 (10 to 95 %, 0 to 290 °C). The vapour above 90 % also holds H2SO4 (page 304) |

Not compared here: the calculated pressures of Gmitro and Vermeulen (UCRL-10886) above 30 %.

## Nitric acid of 36 to 48 %, hot (found in decision 2026-12-30-13)

| J/g off the table of measured heats | 30 %, 60 °C | 30 %, 90 °C | 36 to 48 %, 60 to 90 °C |
|---|---|---|---|
| Pitzer | 12 | 43 | up to 25 |
| Electrolyte NRTL | 0.1 | 1.4 | 2 to 4 |

- **The table is measured at 25 °C only.** Its hot values assume a constant heat capacity, and the fit uses the same assumption; so this agreement is not an independent proof. The boiling points within 1 K are.
- The Pitzer numbers are not changed: every result with Pitzer stays as it was. For hot nitric acid choose electrolyte NRTL.

## Repaired after the first check: CO2 in caustic, and a slow mixer

| Found by the coordinator | Cause | Now |
|---|---|---|
| 5 of 40 hot mixtures of NaOH with CO2 refused as too strong, which Pitzer calculates | **wrong numbers, not only a tight limit.** NaHCO3 and Na2CO3 were each fitted alone. That left a little carbonate in strong bicarbonate open: its ln γ was 2 to 3 off Pitzer's | the two are fitted together, with mixtures to 3 mol/kg and 60 °C after Pitzer: at most 0.33 off, their own tables still within 0.1 %. The limit is also never below Pitzer's; measured boiling points in the part this opens (KCl, KNO3, NH4Cl, sodium acetate of 29 to 37 %) are met within 1 K |
| One such flash was not found again from its enthalpy | the same | found again |
| 37 % HCl into 50 % NaOH took 2 to 3 s, with both methods | the search began with no HCl at all in the vapour and could not leave that point, so the slow way was taken | 0.01 to 0.04 s, the temperature the same to 1e-10 K |

- **Against measured values:** Na2CO3 to 30 % boils within 0.8 K (before 1.0); Na2CO3·10H2O dissolves 1.5 % off on average (before 1.2).
- **Mixtures after Pitzer are not measured values.** Its mixing terms for carbonates come from the U.S. Geological Survey's file; no free table of the mixture was read here.
- **The other mixtures:** every two salts with a common ion, 3,623 of them, at 25 and 75 °C and up to 0.7 of the compared strength: ln γ within 0.09 of Pitzer for half, 0.43 for 95 %. The largest differences (1 to 1.9) are traces of a second salt in acids, and ammonium phosphates; in strong acid Pitzer is no measure.
- **Side by side:** 720 random mixtures (caustic or KOH with CO2, HCl with NaOH, three salts, two acids, ammonia with CO2): none is answered by Pitzer only, and every answer of both is found again from its enthalpy. In an earlier run one was: ammonium bicarbonate at the 0.1 mol/kg above which a pair without numbers is refused.
- **60 mixers of acid with base:** electrolyte NRTL answers all, Pitzer 59, the slowest in 0.16 s (before: 5 s). Pitzer's temperatures and vapour are the same as before to 4e-9.

## Repaired after the second check: heat capacities below zero

| Point | |
|---|---|
| Found by the coordinator | strong mixtures with K+ and NO3- had a heat capacity below zero, down to -4.9 kJ/(kg K), so one enthalpy had two temperatures. 25 of 378 pairs of salts |
| Cause | KNO3 has measured heat capacities at 25 °C only, to 3.7 mol/kg. Its four temperature numbers were free above that and grew without limit |
| Condition now in the fit | the apparent heat capacity of every salt at 6 to 15 mol/kg, 10 to 125 °C, stays between -70 and 131 J/(mol K). These are the lowest and highest values of the strongest solutions measured at 25 °C (HBr, Na2SO4). Strong acids, caustic, KOH and LiCl keep the condition they had |
| Now | **1.6 to 4.1 kJ/(kg K) in all 378 pairs** (water 4.2; Pitzer not below 0.9). In 2,369 random mixtures of three salts, 2 to 132 °C: lowest 1.4. 900 random mixtures of K+ with NO3-: each found again from its enthalpy |

- **That the band also holds when hot is an assumption:** no free heat capacity of these strong salt solutions above 25 °C was found, except for a few salts.
- **Better:** boiling points of KNO3 of 34 % (0.9 to 0.4 K), Na2CO3 (1.1 to 0.8); solubility of K2SO4 (1.7 to 1.3 %); heat of dilution of MgCl2 (0.29 to 0.21 kJ/mol).
- **A little worse:** heat of dilution of KNO3 (0.18 to 0.28 kJ/mol); its solubility (3.7 to 4.2 %, now to 40 °C); MgCl2 of 28 % boils 0.4 K off (before 0.2).
- **Not touched:** HCl, HNO3, H2SO4, NaOH and KOH, so all tables of strong acid and caustic above stay as they are.

## Joined with the reactors (step E7, [2026-12-31-02](2026-12-31-02-ion-reactions.md))

- **Tank, tube, conversion, yield and equilibrium reactor take electrolyte NRTL as they take Pitzer;** a pH as target too. At medium strength both agree: conversion within 0.002, pH within 0.07, temperature within 0.25 K.
- **37 % HCl, 50 % NaOH and water straight into a tank:** 78.3 °C, as in a mixer (Pitzer 78.9). Pitzer refused this before; now a reactor mixes its feeds first, with both methods.
- **120 random sets of strong acid, strong caustic and an ester in water:** every mixture that a mixer calculates, the tank and the tube calculate too, and the tank without a reaction gives the mixer's temperature.
- **Density of strong caustic is poor:** 50 % NaOH comes out 27 % too light, 50 % KOH 20 %; 37 % HCl 0.1 %. The reactor says so. A better volume from the measured table is a small step of its own.
- **All 19 examples:** the same digits as in the branch they came from.

## Checked

- **A second program in Python** (`validation/python/reference_enrtl.py`), another road (published equations, bound water by minimising, differences): 15 solutions, ln of activities within 0.00006, boiling points within 0.002 K.
- **Derivatives** against differences; **Gibbs-Duhem** to 1e-9.
- **694 of 696 flashes** at full strength are found again from enthalpy, entropy or vapour fraction. The two others are acid mixtures boiled almost dry, refused with a message (Pitzer: 3 of 245).
- **A plant with a recycle:** `examples/hydrogen-chloride-from-acid.chepta.json`. 1,000 kg/h of 37 % acid give 156 kg/h of HCl gas and leave 843 kg/h of 25 % acid; two ways of solving agree.
- **Pitzer is unchanged:** 700 random mixtures, before and after: the same digits, warnings and refusals. Only flashes that used to take the slow way (above) differ, from the ninth digit on.
- **Speed:** 0.6 to 1.7 times the time of a Pitzer flash.

**The screen** in light and dark, 1280 and 375 px: `docs/ui-review/2026-12-31-electrolyte-nrtl/` (`node scripts/check-ion-models-screen.mjs`). The release replay: 7 of 7 cases.

## Next step: a second solvent

The model is written so that a solvent is one more molecule in it. To be added: CHEPTA's NRTL pairs, the electrical effect of the solvent (Born term, permittivity), and one or two numbers per salt and solvent.
Free data found in the ThermoML Archive:

| System | Data | Good for |
|---|---|---|
| methanol + water + NaCl, 40 to 124 °C | 60 vapour pressures and vapour compositions (doi 10.1021/je049783k) | a fit with half held back |
| ethanol + water + NaCl | 117 activity coefficients of the salt (doi 10.1016/j.fluid.2015.12.012) | a fit |
| isopropanol + water + sodium acetate | 99 boiling points (doi 10.1016/j.fluid.2006.03.021) | a shifted azeotrope |
| isopropanol or 1-propanol + water + NaCl, KCl, CaCl2 | many compositions of two liquids | whether a salt splits the liquid |
| ethanol + water + CaCl2 or potassium acetate | **no vapour-liquid data there**; open articles not searched yet | the azeotrope the proposal names |

## To check against the source

| What | Values | Where |
|---|---|---|
| NaOH | at 14, 20, 25, 29 mol/kg: φ 2.489, 2.771, 2.752, 2.647; γ 8.083, 19.41, 28.26, 32.86 | [Hamer and Wu 1972](https://srd.nist.gov/jpcrdreprint/1.3253108.pdf), Table 19, PDF page 24 |
| HCl | at 12 and 16: φ 2.667, 3.030; γ 17.32, 42.3 | the same, Table 4, PDF page 15 |
| HNO3 | at 18 and 28: φ 1.548, 1.450; γ 2.476, 2.816 | the same, Table 8, PDF pages 17 and 18 |
| KOH | at 14 and 20: φ 2.700, 3.079; γ 16.0, 46.4 | the same, Table 31, PDF page 30 |
| H2SO4 | at 10, 20, 27: φ 1.8817, 2.2775, 2.2827; γ 0.5270, 1.7015, 2.5257 | [Staples 1981](https://srd.nist.gov/jpcrdreprint/1.555648.pdf), Table 42, PDF page 20 |
| CaCl2 | at 7 and 10: φ 3.0833, 3.176; γ 18.215, 43.12 | [Staples and Nuttall 1977](https://srd.nist.gov/jpcrdreprint/1.555551.pdf), Table 26, PDF page 19 |
| Pressures over HCl | 36 %, 60 °C: 34.8 and 860 mm Hg | [International Critical Tables III](https://archive.org/details/international-critical-tables_1928_3), page 301 |
| over HNO3 | 65 %, 100 °C: 238 and 103 | the same, page 305 |
| over NaOH | 100 g per 100 g, 120 °C: 262 | the same, page 370 |
| over H2SO4 | 70 %, 140 °C: 332 | the same, page 303 |
| Boiling-point rise | NaOH at mole fraction 0.3: 136 × 0.3 = 40.8 K; H2SO4: 212.7 × 0.3 = 63.8 K | the same, pages 326 and 325 |

Files: `validation/data/electrolytes/strong_activity_25C.json`, `strong_pressures.json`. Fit: `validation/python/enrtl_fit.py`.

## To decide

1. **A second solvent as the next step of its own?** Recommended: yes, starting with methanol and ethanol with NaCl, where free data exist.
2. **A vapour pressure table for sulfuric acid of 73 to 98 %?** Recommended: only when a plant that concentrates acid is planned.
