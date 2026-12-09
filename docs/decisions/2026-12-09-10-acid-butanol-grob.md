# Acetic acid + 1-butanol fitted to Grob 2004 (BA-CR2), checked against Golikova 2023's excess enthalpies

**2026-12-09 · a CHEPTA worker session, on the maintainer's decision of 2026-12-09**
([decision 2026-12-09-08](2026-12-09-08-turn2-decisions.md), BA-CR2: "fit to Grob 2004 (doi 10.31224/6546, CC BY), Table
D.11, with Golikova 2023's excess enthalpies as the independent check. The treatment of near-binary points that carry
reaction products is to be stated in the task's decision. Haase and Lorenz 1985 goes on TO_DOWNLOAD.md"). Method: the
skill [fitting-model-parameters](../../ai/skills/fitting-model-parameters/SKILL.md) and [DATA_RULES.md](../DATA_RULES.md)
sections 1, 5 and 8. No rule exception was applied.

**Result:** NRTL, UNIQUAC and Wilson sets fitted to Grob's 32 points (set `fitted-grob2004`, tier `fitted`), written as
the default of each model in place of the Modified UNIFAC 2.0 estimate. They follow the data within the main limits
(0.23-0.26 K, 0.004 in y). They **fail the independent excess-enthalpy check in sign**: about -500 J/mol where Golikova
measured +475 J/mol. The predicted maximum-boiling azeotrope at 101.325 kPa is **122.45 degC at x_acid 0.487**, 3.5 K
below n-butyl acetate's boiling point (the estimate: about 126.0 degC, above it). The treatment of the reaction products
and the excess-enthalpy disagreement are the maintainer's to decide (below).

## Sources (check 2)

| Set | Kind | Conditions | Points | Stated uncertainty |
|---|---|---|---|---|
| Grob, S., Experimentelle Untersuchung und Modellierung von Reaktion und Phasengleichgewicht am Beispiel des Stoffsystems n-Butanol - Essigsäure - n-Butylacetat - Wasser, Dr.-Ing. thesis, Universität Stuttgart, 2004; doi 10.31224/6546; posted on engrXiv by the author on 2026-03-03, CC BY 4.0 (engrXiv page read 2026-12-09); Appendix D.3, Table D.11, pp. 131-134 | isobaric T-x-y in a circulating still, from binary charges; four-component rows (water and n-butyl acetate from the esterification) | 30, 50, 70, 90 kPa; 82.82-119.15 degC; x_acid (renormalized) 0.074-0.958 | 7 + 9 + 7 + 9 = 32 | none stated for the still (section 3.4, pp. 23-24); GC analysis of quaternary samples typically better than 5 % relative, below 25 % for minor peaks (section 3.2, p. 20) |
| Golikova, A., Shasherina, A., Anufrikov, Y., Misikov, G., Toikka, M., Zvereva, I., Toikka, A., Int. J. Mol. Sci. 24 (2023) 5137, doi 10.3390/ijms24065137, CC BY 4.0 (read in PubMed Central PMC10048811); Table 2 | excess enthalpy, C80 calorimeter | 313.15 K, atmospheric pressure; x_acid 0.052-0.952 | 12 | u(T) 0.05 K, u(x) 0.0001, U_r(H^E) 0.03 |

- **Compound and isomer (check 1):** both sources name acetic acid and n-butanol (1-butanol, CAS 71-36-3 in Golikova's
  Table 5), the components `acetic-acid` and `1-butanol` of CHEPTA.
- **Reading the scan.** The thesis PDF is a scan, and its text layer is OCR. Every value was read from the page images
  (rendered at 400 dpi, each table cropped), not from the OCR. The OCR text was compared afterwards; it agreed except in
  four garbled cells ("Q.0229", "U.1?196", "0.2f546" on p. 131 and "11782" for 117.82 on p. 134). Only the
  "Experiment bei p = ..." tables were taken. The "Berechnung mit NRTL für die Messdaten" tables beside them are Grob's
  model and were not used.
- **What the thesis says about the products** (section 5.3, p. 55): because of the recirculation, the reaction could
  not be avoided completely, so no true binary equilibria were measured. The products' mole fractions were mostly below
  0.01 in both phases; only exceptionally was water near 0.02 measured in the vapour. The author treats the points as a
  good approximation of the binary. On p. 56 the author fits NRTL's butanol + acetic acid parameters to these points,
  takes the other pairs from the literature, and finds differences of about 1 K and 0.01 in the vapour. In the data:
  the products are at most 0.0084 in the liquid and 0.0193 in the vapour, and 9 of the 32 points exceed 0.01 in some
  phase.
- **The pure end points (DATA_RULES section 5, 1 K):** the data have no pure-component rows, so the rule cannot be
  applied as written. The points nearest the ends (x_acid 0.074-0.086 and 0.953-0.958) are followed within 0.45 K at
  every pressure (`acid_butanol_grob.py`), so the vapour-pressure records and the data agree near the ends.
- **Consistency:** the point test of `fit_parameters.py` (Redlich-Kister, T-x only, with the chemical theory) gives a
  mean |dy| of 0.005, which passes.

## How the reaction products were treated (task item 2)

All the fits use the same vapour model as the engine: the chemical theory of the acetic acid dimer (`reference_model.py`
applies it to NRTL, UNIQUAC and Wilson alike; METHOD_SELECTION.md, row "A dimerizing acid"). The three treatments,
NRTL with constant parameters (`python validation/python/acid_butanol_grob.py`):

| Treatment | Points fitted | Deviation on its data | Azeotrope, 101.325 kPa | Azeotrope, 324 kPa | H^E at 313.15 K, AAD |
|---|---|---|---|---|---|
| **R: renormalized to acid + butanol, at the measured T and P (recommended; written)** | 32 | 0.23 K, 0.0038 (max 0.45 K) | 122.45 degC, x 0.487 | 161.59 degC, x 0.630 | 635 J/mol |
| X: as R, without the 9 points where a product exceeds 0.01 | 23 | 0.25 K, 0.0048 | 122.45 degC, x 0.483 | 161.53 degC, x 0.624 | 658 J/mol |
| Q: the four-component liquid as measured, with CHEPTA's default sets of the five other pairs (Grob's own approach, p. 56) | 32 | 0.32 K, 0.0060 (as four components) | 122.71 degC, x 0.491 | 161.83 degC, x 0.622 | 690 J/mol |

**Recommended: R.** It keeps every measured point and needs nothing but the pair. It follows the data best. The three
treatments put the azeotrope within 0.26 K and 0.008 in x of one another, well inside Grob's own 1 K. Q ties the pair to
two ChemSep databank sets (water + 1-butanol, water + n-butyl acetate), and it follows the data less closely. X drops
28 % of the points and changes nothing that matters. In the engine, R's NRTL set with the five other default pairs
follows the measured four-component liquids within 0.44 K (`test/acetic-acid-1-butanol.test.js`).

The data files keep every printed column. The acid's mole fractions are computed by closure (1 minus the three printed
ones), as the thesis defines them (p. 131). The diagrams (`src/data/vle-points.json`) show those x_1 and y_1 as printed,
not renormalized: the difference is at most 0.01. A data file with `reaction_products` now stops any fit that does not
say how to treat them (`fit_parameters.py`, `txy_file`, spec key `products`).

**Constant or temperature-dependent.** With tau = a + b/T, the fit to R follows the data no better (0.22 against
0.23 K). Its H^E is still negative (AAD 489 J/mol, -282 J/mol at the measured maximum), and its azeotrope moves by
+0.16 K at 1 atm and +0.47 K at 324 kPa. With X, the same form gives an H^E of -2.2 kJ/mol (AAD 1774 J/mol). The data
(82-119 degC) do not fix the temperature dependence, so constant parameters were written, as for the other acid pairs
fitted to one kind of data.

## The fitted sets and the independent check (check 3)

| Set (`fitted-grob2004`) | Parameters | Grob 2004, 32 points (fitted) | Golikova 2023, H^E at 313.15 K (not fitted) |
|---|---|---|---|
| NRTL (alpha 0.3) | b_ij 559.90 K, b_ji -386.94 K | AAD 0.23 K, 0.0038 in y (max 0.45 K, 0.0170) | AAD 635 J/mol, max 996; -501 J/mol at x 0.6092 (measured +475.2) |
| UNIQUAC | b_ij -271.24 K, b_ji 187.92 K | AAD 0.26 K, 0.0038 (max 0.51 K, 0.0174) | AAD 575 J/mol, max 891; -416 J/mol at x 0.6092 |
| Wilson (a_ij = ln(V_j/V_i) = 0.468) | b_ij 116.65 K, b_ji -315.15 K | AAD 0.25 K, 0.0039 (max 0.51 K, 0.0172) | AAD 364 J/mol, max 563; -84 J/mol at x 0.6092, -18 to +6 J/mol over the range |
| before: the Modified UNIFAC 2.0 estimate (NRTL) | regressed at run time | AAD 1.62 K, 0.0327 in y (max 3.54 K, 0.0715); always too hot, by 1.61 K on average | -1761 J/mol at x 0.5078, -1778 at x 0.6092 |

i = acetic acid, j = 1-butanol. The engine gives the same deviations as the Python reference
(`test/acetic-acid-1-butanol.test.js`).

**The excess enthalpy, sign and size.** Golikova measured a positive excess enthalpy over the whole range, at most
+475.2 J/mol at x_acid 0.61. Every set fitted to Grob's isobars gives a negative one: NRTL and UNIQUAC about -400 to
-500 J/mol, and Wilson near zero (-94 to +6 J/mol). The estimate gave -1.8 kJ/mol. **The dimer adds nothing to the
liquid's excess enthalpy as the engine computes it.** The chemical theory is a vapour model. Its dimers enter each pure
liquid's enthalpy (h_R,sat of the saturated vapour, `src/thermo/enthalpy.js`), and that term cancels between the
mixture and the pure liquids. The test checks this: mixture minus pure liquids equals `excessEnthalpy` within 1e-6 J/mol.

What it means. Isobaric VLE over 82-119 degC fixes G^E there, not its temperature derivative, and the fitted G^E is
small: G^E/RT at x 0.5 is about -0.001 at 392 K. By Gibbs-Helmholtz, the measured positive H^E means that G^E/RT
falls as T rises; the fitted NRTL set has it rise instead (+0.010 from 119 to 162 degC). If H^E stayed at +469 J/mol,
G^E/RT would fall by about 0.014. The gap, about 0.024 at x 0.5, moves the azeotrope at 324 kPa by about 1.0 K: as a
Margules term of -0.096 added to the fitted NRTL, 162.6 degC at x 0.614 instead of 161.6 degC at x 0.630; +0.096 gives
160.6 degC. That is a sensitivity estimate, not a fit. The azeotrope stays 7.4 K below the ester either way. The skill's
rule (example 1: "a set that fits better but fails an independent check is rejected") was written for a choice between
fitted sets. Here the only alternative is the estimate, which misses both Grob's data (1.6 K) and the enthalpy sign, so
the fitted sets were written, and the failure is the maintainer's question 2.

## Range of use (check 4)

The fitted data cover 30-90 kPa, 355.97-392.30 K. The plant (Al-Rabiah 2022) runs at 111-324 kPa, so at 1 atm and at
every plant pressure **the set is extrapolated** in temperature: up to about 43 K beyond the data at 324 kPa. The
parameters are constant (no T_range_K), so the engine does not warn about this. The data file and the set's `source`
say so.

## The azeotrope (check 5)

NRTL set (written), with n-butyl acetate's boiling point from CHEPTA's record:

| P / kPa | Azeotrope (fitted NRTL) | n-butyl acetate boils at | Gap | The estimate (before) |
|---|---|---|---|---|
| 101.325 | 122.45 degC, x_acid 0.487 | 125.94 degC | 3.5 K below | about 126.0 degC, x about 0.52 (above the ester) |
| 111 | 125.18 degC, x 0.496 | 129.07 degC | 3.9 K below | about 128.7 degC, x about 0.525 |
| 150 | 134.58 degC, x 0.529 | 139.76 degC | 5.2 K below | |
| 200 | 144.13 degC, x 0.563 | 150.55 degC | 6.4 K below | |
| 250 | 151.97 degC, x 0.593 | 159.33 degC | 7.4 K below | |
| 324 | 161.59 degC, x 0.630 | 169.99 degC | 8.4 K below | about 164.8 degC, x about 0.575 |

The estimate's values were read off a 0.005 grid of the old engine (`main`, abe544f); the fitted ones are solved. UNIQUAC
gives 122.46 degC at x 0.495 (101.325 kPa) and 161.71 degC at x 0.625 (324 kPa); Wilson 122.58 degC at x 0.498 and
162.12 degC at x 0.626 (`acid_butanol_grob.py --stored`).

**The engineering effect.** With the estimate, the acid + butanol azeotrope boiled 0.05 K above the ester at 1 atm, so
it, not the product, was the heaviest boiler of the binary pairs (decision 2026-12-03-02; CHEPTA-Lab's BA-CR2). With
the fitted set it boils 3.5-8.4 K below the ester at 1 atm and over the plant's pressures. Over the three
treatments, both forms of tau, the three models and the H^E sensitivity, it moves by at most 1.7 K (Q with a + b/T:
163.31 degC at 324 kPa), so that conclusion holds.
Lab's column T-101 was not rerun here: Lab owns the case. Only the binary azeotrope was checked; the ternary acid +
butanol + ester and the quaternary with water were not.

## The missing measurement (check 6), updated

What would still decide: isobaric T-x-y of acetic acid + 1-butanol **at 101.3 kPa and above**, with the reaction
products analysed at each point; at least the azeotrope at 101.3 kPa (its temperature and composition). An excess
enthalpy at a **second temperature** would test the temperature dependence. Haase and Lorenz 1985 (Z. Naturforsch. A
40, doi 10.1515/zna-1985-0915) is now row 10 of `docs/missing-properties/TO_DOWNLOAD.md`, for a person to open (accepted
by the maintainer, 2026-12-09). The sets' `data_wanted` says the same.

## Files

- Data: `validation/data/acetic-acid_1-butanol_grob2004_{30,50,70,90}kPa.json`,
  `validation/data/acetic-acid_1-butanol_HE_golikova2023.json`.
- Fit: `validation/python/fit_parameters.py` (the FITS entry; `products` in `txy_file`); the alternatives, azeotropes
  and enthalpies: `validation/python/acid_butanol_grob.py`.
- Written by the scripts: `src/data/binaries.json` (three sets), `src/data/sources.json` and `src/data/LICENSES.md`
  (`grob2004-acetic-acid-1-butanol`, open thesis; `golikova2023-acetic-acid-1-butanol`, open-access article; both
  CC BY 4.0), `docs/DATA_WANTED.md`, `src/data/vle-points.json`. `make_fixtures.py` changed nothing.
- Test: `test/acetic-acid-1-butanol.test.js`.
- `docs/missing-properties/TO_DOWNLOAD.md`, row 10.

## For the maintainer to decide

1. **The treatment of the reaction products.** Recommended: R, renormalize every point at the measured T and P, as
   written. The alternatives are X (leave out the 9 points above 0.01) and Q (the four-component liquid with CHEPTA's
   other pairs). All three put the 1-atm azeotrope within 0.26 K of one another.
2. **The excess-enthalpy disagreement.** The fitted sets have the wrong sign of H^E (-500 against +475 J/mol for NRTL).
   Options:
   - (a) keep them as the default, as written, and add a known issue that names the disagreement for enthalpy
     balances (recommended; not added in this pull request);
   - (b) keep them, but as non-default sets beside the estimate: the estimate is worse on both counts, so this is not
     recommended;
   - (c) a fit to Grob's isobars and Golikova's enthalpies together, with tau = a + b/T. This needs your exception,
     because Golikova would then no longer be an independent check. It was not tried.
3. **Wilson.** Its H^E is closest to zero, and so least wrong, but it is still not positive. No change is proposed.
4. **CHEPTA-Lab:** rerun the n-butyl acetate case (column T-101) with the new default, in Lab's next turn.

**To check against the sources (AGENTS.md rule 4):** every row of the four Grob files against the page images of
Table D.11, pp. 131-134 (T, and the six mole fractions of each row); the 12 values of Golikova's Table 2; the pages
cited in the notes (purities p. 15, GC accuracy p. 20, still pp. 23-24, section 5.3 pp. 54-56).
