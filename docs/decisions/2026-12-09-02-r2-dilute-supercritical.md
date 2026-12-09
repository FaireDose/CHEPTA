# 2026-12-09: CHEPTA-Lab's R2, dilute ethylene oxide above its critical temperature (proposal 0033)

Turn 2 of the 0.6.4 → 0.7 plan. One task: CHEPTA-Lab's request R2 (Lab main 7d567ac, `reports/lab-turn1-handoff.md`,
table "Technical detail", row R2): a liquid holding dilute ethylene oxide (EO) above EO's critical temperature
(468.92 K), with Wilson, is refused; in Lab's ethylene glycol plant the MEG column's bubble-point start meets the same
refusal at 469.03 K. Lab asks for a dilute dissolved gas in an activity-model liquid. Not reopened: decision
2026-12-02-04, section 3(b), no open data for EO in water at 199-203 °C; Huang et al. 2012's Henry's law constants are
simulation results, not data.

## What was found

1. **R2 on 0.6.4**: `OUT_OF_RANGE`, from the liquid enthalpy alone (`src/thermo/enthalpy.js`: above the end of EO's
   liquid heat-capacity record, 416.98 K, the liquid enthalpy uses the heat of vaporization, which `pure.js` refuses at
   and above T_c). The vapour pressure was already continued above T_c in the lenient mode (decision 2026-11-13).
2. **R2 is not "far below its bubble pressure"**: with the continued P_sat of EO (7756 kPa) and Wilson's γ∞ 6.72, the
   bubble pressure is 5086 kPa, above 3480 kPa. With the fix, 10.4 % of the feed is vapour and the liquid holds 0.0452
   EO.
3. **The column start**: yes, it meets the refusal through EO. The MEG column's feed (the dehydration column's bottoms,
   Lab's `f01` on 0.6.4) carries 1.29e-11 kmol/h EO. The start fails as soon as a stage's bubble temperature passes
   468.92 K. **With EO at zero flow it fails the same way**: the column keeps every component's flow at least 1e-30 of
   the feed (`src/units/columns/engine.js`), so a listed component is in every stage's liquid. Reproduced in
   `validation/data/lab-requests-064-r2/megcol-side1116-eo-trace.request.json`: Lab's MEG column with that feed and a
   side draw of 1116 kmol/h, so the bottom stage passes T_c. On 0.6.4 the start failed at 473.87 K, and the two
   continuations stopped at 90 % and 33 % in 400 s. With Lab's 1107.99 kmol/h this feed's bottoms stay at 460.9 K and
   the column solves on 0.6.4.

## What was done (proposal 0033, option b, built on the branch; status "proposed")

- `src/thermo/supercritical.js` (new) and `src/thermo/enthalpy.js`. In an activity-model liquid with an ideal-gas
  vapour, a component at or above its T_c, with no Henry's law constant and not nonvolatile, is a hypothetical liquid:
  - its fugacity is x γ P_sat, with the record continued;
  - its pure-liquid enthalpy follows the ideal gas, with ΔH_vap = 0 at and above T_c, joined continuously;
  - it is allowed inside an envelope: T ≤ 1.2 T_c, the supercritical components together ≤ 0.05 of the liquid, the
    lenient range mode;
  - each liquid that uses it carries a warning that names the convention, the amount and the Henry's law constant it
    implies;
  - outside the envelope it is refused (`OUT_OF_RANGE`), with the reason and the remedy. With an equation-of-state
    vapour it is refused as before, and the message now names proposal 0033.
- Checked in the liquid branch of `phase()`, the one place every reported liquid's enthalpy and entropy pass. The
  K-value searches do not pass there, so only real liquids are judged.
- Other simulators (METHOD_SELECTION, new row): DWSIM (source, commit 1abf72d) does the same without bounds and without
  the activity coefficient; the thermo library warns that the extrapolation is a convergence matter; The ChemSep Book
  has no supercritical K-value rule. Quotes in proposal 0033.

## Results

| Case | 0.6.4 | This branch |
|---|---|---|
| R2, Lab's input unchanged | `OUT_OF_RANGE` (heat of vaporization) | `ok`: VF 0.1040, liquid x_EO 0.0452, vapour y_EO 0.572, with the warning; the independent reference agrees to 1e-9 |
| R2 at 8000 kPa (all liquid, x_EO 0.1) | `OUT_OF_RANGE` (heat of vaporization) | `OUT_OF_RANGE`: "... the liquid holds 0.1000 of it in mole fraction, more than the dilute limit 0.05 of the hypothetical-liquid convention (proposal 0033) ..." |
| water 99 + EO 1 at 570 K, 9000 kPa | `OUT_OF_RANGE` | `OUT_OF_RANGE`: "... more than 1.2 times its critical temperature (562.70 K) ..." |
| MEG column, side draw 1116, EO trace | `NO_CONVERGENCE` (start failed, 400 s) | `ok` in 1.6 s: bubble-point start, Newton in 3 iterations, bottoms 473.95 K |
| Lab's E100 at 200 °C (`a03`) | `OUT_OF_RANGE` | `ok` (VF 0.124, liquid x_EO 0.0446); run here, not a test |
| Lab's reactor at 199 °C (`a05`) | `OUT_OF_RANGE` | `ok` (outlet liquid, x_EO 0.0155); run here, not a test |

- **Independent reference**: `validation/python/reference_supercritical_dilute.py` →
  `validation/fixtures/supercritical-dilute.json`. It uses thermo's Wilson with thermo's own copy of ChemSep's
  parameters, the records' equations, IAPWS-IF97 for water (`iapws`) and a Rachford-Rice flash. Run in this session
  (thermo 0.6.1, chemicals 1.5.2, iapws installed with pip).
- **Open data, analogous system**: ethane in water, IAPWS G7-04, against the convention with the estimated Wilson pair.
  Relative to its value at T_c, the ratio γ∞ P_sat / H is 0.79-1.00 from T_c to 1.2 T_c. It is 1.33-2.02 between 0.9
  and 1.0 T_c, where nothing is continued, and 1.14, 1.80 and 2.67 at 1.3, 1.4 and 1.47 T_c. This is the basis of
  1.2 T_c. The level (0.136 at T_c) is the estimated pair's error.
- **Cross-check, not data** (Huang et al. 2012, Table 8, simulation): the convention's implied constant is 15.5 against
  14.9 MPa at 400 K, 36.8 against 23.7 MPa at 450 K and 75.9 against 32.1 MPa at 500 K. At 473 K the convention gives
  52.1 MPa, the simulation about 27.6 MPa (interpolated). With the simulated constant R2 would have VF 0.051 and liquid
  x_EO 0.074. The convention is uncertain by about a factor 2 here, and no open measurement decides it.
- Tests: `test/lab-requests-064-r2.test.js` (5 tests). One existing assertion changes its text, not its outcome:
  `test/enthalpy.test.js`, ethanol + water at 520 K with x 0.5, still refused, now by the dilute limit.
- `npm test`: 2015 tests, 0 failures (1 to-do, as on `main`). `npm run replay` on commit f67fd08 (no local changes):
  7/7 cases pass (analytic recycle, Cavett, the strict-mode refusal, the P-H flash on PR, the MHV1 column, the Cavett
  section with --verify, Lab's closed CO2-to-methanol plant in 191 s). `chepta request` on Lab's R2 input with
  `--summary`: `ok`, balances closed, 4 stream warnings (the advisor's note above 10 bar, the two continued records, and
  the hypothetical-liquid warning).

## To check (AGENTS.md rule 4)

1. The DWSIM quotes against the source at commit 1abf72d: `ActivityCoefficientBase.vb` (`DW_CalcFugCoeff`,
   `DW_CalcEnthalpy`), `PropertyPackage.vb` (`AUX_HVAPi`, `AUX_PVAPi`, `AUX_KHenry`, `UseHenryConstants`).
2. The ChemSep Book pages 127-129, 138 and 146, and thermo's `GibbsExcessLiquid` docstring.
3. Huang et al. 2012, Table 8, first row: 6.9, 14.9, 23.7, 32.1 MPa at 350, 400, 450, 500 K (cross-check only).
4. Lab's 0.6.4 output of R2 (`r2-eo-water-200C.output.json` at Lab 7d567ac) against the README.

## For the maintainer to decide

1. **Accept proposal 0033 (option b) or not.** Recommended: accept. It is the only option that also frees the column
   start and Lab's E100 and reactor. It adds no number that is not already in CHEPTA, and it names itself in every
   result.
2. **The two bounds**: the dilute limit 0.05 (alternative 0.10) and 1.2 T_c. Recommended: 0.05 and 1.2 T_c.
3. **Data tiers**: whether a "predicted" Henry record (option a: γ∞ × the continued P_sat, or Modified UNIFAC 2.0's γ∞
   × P_sat) may ever be written to `henry.json`. Recommended: no; DATA_RULES has no rule for a predicted mixture record
   other than the estimated pair, and option b already gives the same number without calling it a record.
4. **The 195 °C cap** (2026-11-27, item f): lifted for Lab if 1 is accepted.

## The maintainer's answers (2026-12-09, through the coordinator)

"ok with all decisions": all four as recommended.

1. **Proposal 0033, option (b):** accepted.
2. **The bounds:** 0.05 and 1.2 T_c.
3. **Data tiers:** no "predicted" Henry's-law records are written to `henry.json`.
4. **The 195 °C cap:** lifted for CHEPTA-Lab.

Merged in #296. The record is in [decision 2026-12-09-08](2026-12-09-08-turn2-decisions.md).
