# Hydrogen and methane with benzene and toluene: cubic-EOS k_ij checked against open data (CHEPTA-Lab T3-2)

Date: 2026-12-09 (task), work done 2026-12-11. Pull request: this branch, `claude/t3-2-hydrogen-aromatics-kij`.

## The question

CHEPTA-Lab's finding T3-2, widened by the maintainer on 2026-12-09:

1. **Hydrogen + benzene had no SRK or PR k_ij** ("No SRK k_ij for Hydrogen + Benzene: k_ij = 0 used"). Lab saw about
   9 % in a cold high-pressure flash's gas flow from this pair.
2. **Hydrogen + toluene: SRK k_ij 0.39 from ChemSep.** PR #303 ([decision 2026-12-09-09](2026-12-09-09-bubble-light-gases.md))
   found that whether a 250 kPa toluene liquid with traces of H2 + CH4 has a bubble point hinges on it (with 0.30 it
   has, at 308.7 K). Check it against open solubility data.
3. **Sets used outside their data:** H2 + CH4 (ChemSep, data at 103-174 K), CH4 + benzene (ChemSep, 421-501 K), CH4 +
   toluene. Lab's range: about 300-950 K, high pressure (hydrotreating and hydrodealkylation-type flashes and reactors).

Method: PR or SRK with k_ij, for light gases with nonpolar hydrocarbons at any pressure
([METHOD_SELECTION.md](../METHOD_SELECTION.md), rule 2).

## The data found

Every search, including those that found nothing, is in
[validation/data/searches/2026-12-09-hydrogen-aromatics-kij.json](../../validation/data/searches/2026-12-09-hydrogen-aromatics-kij.json).
Two open sources held the data: the NIST TRC ThermoML Archive and the IUPAC-NIST Solubility Data Series (SDS), which
IUPAC publishes open at iupac.github.io (already a source of CHEPTA: H2 + n-decane, N2 + methanol). The SDS
evaluators' class of each set is quoted in its file.

| Pair | Set (file in `validation/data/eos/`) | Source | T, K | P, MPa | Points | Evaluator's class |
|---|---|---|---|---|---|---|
| H2 + benzene | Tsuji et al. 2005 (`thermoml_hydrogen_benzene_…`) | ThermoML | 303.15 | 1.0-4.6 | 9 | - |
| H2 + benzene | Thompson and Edmister 1965 (`sds56_hydrogen_benzene_thompson1965`) | SDS 5/6 p 413 | 338.7-433.1 | 0.5-68.9 | 21 with x | tentative |
| H2 + benzene | Connolly 1962 (`sds56_hydrogen_benzene_connolly1962`) | SDS 5/6 p 412 | 433.15-533.15 | 1.9-17.8 | 49 | tentative |
| H2 + benzene | evaluation at 101.325 kPa of H2, smoothed (`iupac_eval_hydrogen_benzene_101kPa`), **check only** | SDS 5/6 p 160 | 283.15-338.15 | 0.1 | 12 | recommended |
| H2 + toluene | Tsuji et al. 2005, Aslam et al. 2016 (already in CHEPTA since #13) | ThermoML | 293-333 | 0.5-4.4 | 29 | - |
| H2 + toluene | Yin and Tan 2006 (`thermoml_hydrogen_toluene_10-1016-j-fluid-2006-01-013`) | ThermoML | 305-343 | 1.5-7.1 | 16 | - |
| H2 + toluene | Simnick et al. 1978 (`sds56_hydrogen_toluene_simnick1978`) | SDS 5/6 p 417 | 461.83-575.15 | 2.0-25.4 | 25 | tentative |
| H2 + toluene | Saajanlehto et al. 2014 (`thermoml_hydrogen_toluene_10-1016-j-fluid-2014-08-035`) | ThermoML | 501-575 | 5.0-10.0 | 15 | - |
| H2 + toluene | evaluation at 101.325 kPa (`iupac_eval_hydrogen_toluene_101kPa`), **check only** | SDS 5/6 p 169 | 258.15-308.15 | 0.1 | 6 | tentative |
| CH4 + benzene | Hughes et al. 2015 (`thermoml_methane_benzene_…`) | ThermoML | 278-348 | 2.2-9.6 | 18 | - |
| CH4 + benzene | Lin et al. 1979 (`sds2728_methane_benzene_lin1979`) | SDS 27/28 p 520 | 421.1-501.2 | 2.0-24.3 | 18 | tentative, "probably the most accurate" at high T |
| CH4 + toluene | Hughes et al. 2015 (`thermoml_methane_toluene_…`) | ThermoML | 188-313 | 1.9-13.2 | 32 | - |
| CH4 + toluene | Lin et al. 1979 (`sds2728_methane_toluene_lin1979`) | SDS 27/28 pp 530-531 | 422.5-543.2 | 2.0-25.3 | 26 | tentative |
| H2 + CH4 | Hu et al. 2014 (ThermoML), 100-121 K: **not written** (cryogenic) | - | - | - | - | - |

Not used, with the reason in the search record: older sets the evaluators class as doubtful (Ipatiev and coworkers,
Krichevskii and Efremova, Savvina, Elbishlawi and Spencer, Chang and Kobayashi) and one sheet, Laugier et al. 1980 (SDS
5/6 p 418), whose vapour at 295 K (y_H2 0.39-0.69 at 6-29 MPa) cannot be binary hydrogen + toluene, whose vapour
pressure is 3.22 kPa there. The originals of the SDS sets are not open (`open_copy.py --all`: no copy); the SDS
compilations are their open copies, as for the existing `sds10_*` and `sebastian1980_*` files.

## The fits

`validation/fit_kij_aromatics.mjs` (new): the objective and the gate of `fit_kij_high_pressure.mjs` (whose functions it
imports): ln(P_calc/P_exp) of the bubble points, each article the same total weight, a constant k_ij and k_ij = a + b/T,
kept within 5 % AAD in P with a bubble pressure at every point. Its window is 600 K and 30 MPa (that script's 400 K
and 20 MPa are the methanol loop's). The a + b/T form is chosen only where it lowers the AAD by more than a third.
Results: `validation/data/eos/aromatics_fits.json`.

AAD in the bubble pressure, %, on all the points of the pair (in brackets: the gas solubility at the measured T and P):

| Pair, model | Before (k_ij) | Constant k_ij | a + b/T | Outcome |
|---|---|---|---|---|
| H2 + benzene, PR | 27.9 (54.2), k_ij = 0 | 0.3681: 8.7 (13.7) | 0.9207 - 181.1/T: **3.1** (4.7) | **written** (a + b/T; k_ij 0.32 at 303 K, 0.58 at 533 K) |
| H2 + benzene, SRK | 23.5 (42.4), k_ij = 0 | 0.3505: 10.9 (17.7) | 1.3707 - 331.44/T: **3.9** (5.9) | within the gate, **held** (below) |
| H2 + toluene, PR | 10.1 (13.9), 0.3989 (#13) | 0.4171: 9.6 (13.0) | 1.0536 - 204.64/T: 5.9 (6.8) | outside the gate: unchanged |
| H2 + toluene, SRK | 11.4 (16.1), 0.39 (ChemSep) | 0.4126: 11.1 (15.3) | 1.572 - 369.38/T: 6.4 (7.6) | outside the gate: unchanged |
| CH4 + benzene, PR | 6.8 (7.4), 0.0807 (ChemSep) | **0.0993: 4.0** (4.1) | 3.4, gain too small | **written**; ChemSep's kept as an alternative |
| CH4 + benzene, SRK | 4.9 (5.4), 0.08 (ChemSep) | **0.0906: 3.7** (4.0) | 3.4, gain too small | **written**; ChemSep's kept as an alternative |
| CH4 + toluene, PR | 7.4 (4.8), 0.097 (ChemSep) | 0.0927: 5.7 (4.7) | 5.7 | outside the gate: unchanged |
| CH4 + toluene, SRK | 19.0 (7.8), 0.0978 (ChemSep) | 0.0841: 5.5 (4.8) | 5.7 | outside the gate: unchanged |

Independent checks (not fitted):

- **The engine against a separate implementation:** `validation/python/eos_check_literature.py` recomputes four points
  of each written set with `reference_eos.py` (numpy roots, numerical derivatives); `test/eos-literature.test.js`
  requires the engine to agree. `reference_eos.py` now gives the thermo library the k_ij at each state's temperature;
  its fixture `validation/data/eos/fixtures.json` was regenerated (own vs thermo: Z 2e-15, ln φ 2e-8).
- **The evaluated solubility at 101.325 kPa of hydrogen** (SDS 5/6, 283-338 K, not fitted): PR H2 + benzene within
  +8.4 % in x (k_ij = 0: +78 %). For H2 + toluene (258-308 K): ChemSep's 0.39 is -8.8 % with SRK, the a + b/T
  candidate -11.3 %.
- **Each article's own k_ij** shows why a constant fails for hydrogen: H2 + benzene, PR 0.33 (303 K), 0.41
  (339-433 K), 0.55 (433-533 K); H2 + toluene, SRK 0.30 (Tsuji, 303 K), 0.43-0.44 (Aslam, Yin and Tan, 293-343 K),
  0.78 (Simnick, 462-575 K), 1.0 (Saajanlehto, 501-575 K). A temperature-dependent k_ij is needed for hydrogen with
  either aromatic across Lab's range; the engine supports a + b/T (since 2026-11-06).

Effect outside the data (checked with the engine):

- **H2 + CH4:** both gases are supercritical above 191 K, so there is no vapour-liquid data to fit at 300-950 K. In a
  70 % H2 gas at 300-950 K and 5-15 MPa, changing its k_ij from ChemSep's (SRK -0.046, PR -0.004) to 0 or 0.1 moves Z
  by 0.25 % or less and ln φ of methane by 0.006 or less. The set's 103-174 K range does not matter in Lab's range;
  nothing changed.
- **PR H2 + benzene above 533 K:** its a + b/T keeps rising (0.73 at 950 K). In a 95 % H2 gas at 650-950 K it changes
  ln φ of benzene by 0.004-0.010 against holding the 533 K value: small. The engine warns outside 303-533 K.

## H2 + toluene: the verdict on ChemSep's 0.39

**Keep 0.39 for now** (nothing written: no set meets the gate). The evidence:

- **Near 300 K it is as good as any constant:** it lies between the two groups of 293-343 K sets, Tsuji et al. (own
  k_ij 0.30) and Aslam et al. with Yin and Tan (0.43-0.44), which disagree by about 13 % in pressure at 303 K. Nothing
  in the open data says which group is right. The independent 101.325 kPa evaluation (Cook et al.) leans slightly
  toward a lower k_ij (0.39 gives -8.8 % in x).
- **At 460-575 K it dissolves too much hydrogen:** -16 % in the bubble pressure on Simnick et al. and on Saajanlehto
  et al., two laboratories that agree with each other. For hydrotreating-type flashes at 460-575 K, a + b/T
  (1.572 - 369.38/T; 6.7 and 6.3 % on those two sets) is clearly better. It misses the gate (6.4 % pooled) only
  because of the 303 K disagreement.
- **The PR set of #13 (0.3989) behaves the same** (10.1 % pooled, -13.8 % on Simnick et al.); its a + b/T is 5.9 %.

### PR #303's reference case rerun

`validation/python/reference_bubble_light_gases.py` from #303's branch, run unchanged except for paths, k_ij read with
its b term, and the H2 + toluene set swapped (scratch copy; #303's files not edited). Lab's request: H2 0.03 + CH4
0.559 + toluene 140.9 kmol/h, 250 kPa, VF 0:

| H2 + toluene k_ij (SRK; PR alongside) | SRK: bubble T at 250 kPa | SRK: least bubble pressure | PR: bubble T |
|---|---|---|---|
| 0.39 (ChemSep, unchanged by this PR) | **none** | 252.40 kPa at 278.95 K | 314.79 K |
| 0.4126 (constant refit; PR 0.4171) | none | 254.85 kPa at 283.4 K | 310.72 K |
| 0.439 (Yin and Tan's own; PR 0.434) | none | 257.59 kPa at 288.0 K | 305.68 K |
| 0.297 (Tsuji's own; PR 0.335) | **309.27 K** | 241.00 kPa at 257.7 K | 324.21 K |
| a + b/T (0.337 at 299 K; PR 1.0536 - 204.64/T) | **299.36 K** (k_ij extrapolated below 293 K on the way) | - | 314.14 K |

The outcome hinges on k_ij at 280-310 K between about 0.30 and 0.44, which is where the open sets disagree: the least
bubble pressure moves from 241 to 258 kPa against Lab's 250 kPa. **The open data cannot decide whether this liquid
boils at 250 kPa.** #303's route (T + VF 0 gives the bubble pressure) is the robust answer for Lab. With this PR's
sets as merged (PR H2 + benzene, CH4 + benzene; H2 + toluene unchanged), the least bubble pressures of #303's benzene
controls move by +0.05 kPa (SRK, with CH4) and +0.18 and +0.33 kPa (PR), and stay on the same side of 250 kPa; every
other case is unchanged to 0.001 kPa.

## What the maintainer was asked (2026-12-11), as first proposed

Answered on 2026-12-11; the answers and what they produced are in the next section.


1. **SRK hydrogen + benzene (held).** Its a + b/T (1.3707 - 331.44/T; 3.9 % AAD) meets the gate. But its k_ij reaches
   0.75 at 533 K, above the 0.6 limit that `test/eos.test.js` holds every k_ij to (helium alone is allowed 0.7, "a
   quantum gas, needs large k_ij"). Connolly's data alone need 0.71 at 433-533 K. **Recommendation: allow hydrogen
   the same exception as helium (0.8) and write it.** Until then, SRK keeps k_ij = 0 for this pair (23.5 % AAD).
   Lab's 9 % gas-flow finding was on SRK, so it stays until this is decided. PR has the fitted set now.
2. **Hydrogen + toluene (PR and SRK).** **Recommendation: write the a + b/T sets with a "fit-quality" known issue**
   (PR 5.9 %, SRK 6.4 % against the 5 % gate), as was done for CO2 + water and CO2 + methanol
   ([decision 2026-11-06-01](2026-11-06-01-kij-temperature.md)). The reason is that the miss comes from two 303 K sets
   disagreeing with each other, not from the form. It fixes the 16 % error at 460-575 K. It would also give Lab's
   250 kPa liquid a bubble point (299.4 K on SRK). Alternative: keep 0.39 and 0.3989, and record the high-temperature
   error as a known issue. SRK would also need item 1's limit: its a + b/T reaches 0.93 at 575 K.
3. **Methane + toluene.** Keep ChemSep's (5.5-5.7 % for any refit, just outside the gate). Note: ChemSep's SRK 0.0978
   is 19 % off on Hughes et al. at 188-313 K (up to 184 % near 188 K) but 6.6 % on Lin et al. at 422-543 K; in Lab's
   range it is fine.
4. **The exact missing measurement for hydrogen + toluene:** hydrogen solubility (x_H2) in toluene at 290-320 K and
   1-8 MPa from a third laboratory, with a stated uncertainty below 5 %. It would decide between Tsuji et al. and Aslam
   et al. with Yin and Tan, and so whether Lab's 250 kPa liquid boils. Two open theses (University of Michigan Deep
   Blue, doi 10.7302/15721 and 10.7302/14207, 1961 and 1964) were found by OpenAlex and not read; they may hold
   hydrogen + aromatic K-values.

## The maintainer's answers (2026-12-11) and what they produced

Relayed by the CHEPTA coordinator on 2026-12-11.

1. **SRK hydrogen + benzene: accepted.** "Give hydrogen the same |k_ij| exception as helium, at 0.8". Done in
   `test/eos.test.js`. The held set is written: **1.3707 - 331.44/T**, 303.15-533.15 K, 3.9 % AAD in P (k_ij = 0:
   23.5 %). The PR set (0.9207 - 181.1/T, 3.1 %) was already written and is confirmed. Lab's SRK finding (k_ij = 0 for
   this pair) is now resolved for both equations.
2. **Hydrogen + toluene: "take the paper with more reputation and citations"** where the sets near 300 K disagree.
   - **Citations:** OpenAlex (`api.openalex.org/works/doi:...`, `cited_by_count`), read 2026-12-11:

     | Article | Journal | Cited by | Own k_ij near 300 K (SRK) |
     |---|---|---|---|
     | Aslam et al. 2016, doi 10.1021/acs.jced.5b00789 | J. Chem. Eng. Data | **87** | 0.43 |
     | Tsuji et al. 2005, doi 10.1016/j.fluid.2004.07.013 | Fluid Phase Equilib. | 71 | 0.30 |
     | Yin and Tan 2006, doi 10.1016/j.fluid.2006.01.013 | Fluid Phase Equilib. | 50 | 0.44 |

     For reference, the high-temperature sets: Simnick et al. 1978 (J. Chem. Eng. Data) 55, Saajanlehto et al. 2014
     (Fluid Phase Equilib.) 20. Both journals are the field's main data journals, so the journals do not separate the
     papers; the citation count does.
   - **Chosen: Aslam et al. 2016**, fitted with Simnick et al. 1978 and Saajanlehto et al. 2014. **Tsuji et al. is left
     out** with the maintainer's reason (the file's `left_out` in `source`). **Yin and Tan**, which agrees with Aslam et
     al., is **not fitted** and is used as an independent check (`CHOICE` in `validation/fit_kij_aromatics.mjs`).
   - **Fits** (k_ij = a + b/T, as asked), on 60 points, 293-575 K:

     | Model | k_ij | AAD in P (max) | Yin and Tan, not fitted | Tsuji et al., left out | Outcome |
     |---|---|---|---|---|---|
     | PR | **0.9388 - 156.05/T** (0.42 at 300 K, 0.67 at 575 K) | 5.4 % (15.7) | 6.0 %, bias +2.6 % | bias +14.6 % | **written**, outside the 5 % gate, with a quality warning and a "fit-quality" known issue (as for the CO2 pairs); replaces #13's 0.3989 (ChemSep's -0.51 stays under `replaced`) |
     | SRK | 1.4081 - 300.46/T (0.41 at 300 K, 0.89 at 575 K) | 6.4 % (27.1) | 6.1 %, bias +3.3 % | bias +14.7 % | held at first (k_ij reaches 0.89 at 575 K, above 0.8); **written** after the second answer (below), with a quality warning and a known issue; ChemSep's 0.39 under `replaced` |

     The IUPAC 101.325 kPa evaluation (not fitted) is met within -2.7 % in x on average (Yin and Tan and the evaluation
     together; PR and SRK).
   - **Where DATA_RULES differs from choosing by citations** (for the maintainer): DATA_RULES section 3 ("Several
     vapour-pressure sets: when to pool"), point 3: "When the sets disagree ... A set may then be chosen, or left out,
     only with a stated physical reason, for example the method does not suit the substance ... or the set fails the
     independent checks. Without such a reason the component is held, with the data that would decide." It is written
     for pure-component vapour pressures, and the fitting skill applies the same discipline to pairs (check 3). A
     citation count is not a physical reason. The independent checks lean the same way: Yin and Tan, not fitted, follows
     the chosen set within 6 %, against Tsuji et al.'s +15 %. The choice is recorded here and in the set's `source` as
     the maintainer's exception of 2026-12-11.
   - **PR #303's reference case** (Lab's liquid, 250 kPa, VF 0; scratch copy of #303's script, its files not edited),
     with this branch's sets:

     | Sets | Bubble T at 250 kPa |
     |---|---|
     | SRK with ChemSep's 0.39 (before the second answer) | none: least bubble pressure 252.40 kPa at 278.95 K |
     | **SRK as written** (1.4081 - 300.46/T) | **287.22 K** (k_ij 0.36 there, 6 K below the data) |
     | PR, as written (0.9388 - 156.05/T) | **306.93 K** (was 314.79 K with 0.3989) |

     The SRK request still has no bubble point at 250 kPa. #303's T + VF route stays the answer on SRK. With the T + VF
     specification at 278.95 K the bubble pressure is 252.40 kPa.
3. **Hydrogen + methane: fitted** to Hu et al. 2014 (ThermoML, 24 points, 100.1-120.5 K, 0.24-2.27 MPa), for future
   projects. Constant k_ij (the a + b/T form gains less than a third): **PR 0.0247** (4.4 %; ChemSep's -0.0044: 10.3 %)
   and **SRK -0.0346** (4.5 %; ChemSep's -0.0459: 5.7 %). ChemSep's are kept as alternatives. **Valid at cryogenic
   temperatures only:** the record's range is 100.1-120.5 K and says so in its `source.note`. The engine warns outside
   it (above about 191 K both gases are supercritical; there the set's value barely matters, as above).
   `test/eos-high-pressure.test.js` now admits this one ThermoML file down to 90 K.
4. **Accepted:** the missing measurement, hydrogen in toluene at 290-320 K and 1-8 MPa from a third laboratory.
5. **Merge order:** #303 before this PR. Then main is merged into this branch and #303's fixture is regenerated with
   `kmatrix(..., with_b=True)` (below).

### The second answers (2026-12-11, "ok with all recommendations")

1. **SRK hydrogen + toluene: written.** Hydrogen's |k_ij| limit in `test/eos.test.js` is raised to 0.9. The set is
   **1.4081 - 300.46/T** over 293-575.15 K: 6.4 % AAD in P, with a quality warning and a "fit-quality" known issue, as for
   PR. ChemSep's 0.39 is under `replaced`. **#303's reference outcome on SRK: Lab's liquid now has a bubble point at
   250 kPa, at 287.22 K** (k_ij 0.36 there, 6 K below the lowest data temperature; the a + b/T is extrapolated that far).
2. **The choice of Aslam et al. 2016 over Tsuji et al. 2005 by citations is the maintainer's explicit exception to
   DATA_RULES section 3, point 3** ("A set may then be chosen, or left out, only with a stated physical reason"),
   confirmed on 2026-12-11. It holds for this pair only; the rule is unchanged.
3. **Merge order:** #303 first, then main is merged into this branch and #303's fixture is regenerated with
   `kmatrix(..., with_b=True)`. #303's tests that expect Lab's liquid to be refused on SRK will meet a bubble point now:
   their case is to be changed, not the check weakened.

## Interaction with PR #303 (merged first; main merged into this branch on 2026-12-11)

#303 reached main before this PR, as the maintainer ordered. Merging main here:

- `docs/DECISIONS.md`: both PRs added open-items bullets; every bullet is kept, each once. `src/data/vle-points.json`
  regenerated.
- **#303's reference** (`validation/python/reference_bubble_light_gases.py`) now reads k_ij with its b term and evaluates
  it at each state's T (thermo's flash at T and VF gets k_ij(T); its flash at P and VF, where T is the unknown, is
  skipped where a k_ij depends on T, and says so). Its fixture is regenerated.
- **Lab's request and controls** are computed, in the reference and in the tests, with the hydrogen + toluene k_ij Lab
  ran on 0.6.4, given explicitly (`LAB_0_6_4` in the script; `LAB_KIJ`, the user's own pair, in the test): SRK ChemSep's
  0.39 and PR #13's 0.3989. So the refusal tests keep testing the refusal Lab met: on SRK the least bubble pressure is
  252.40 kPa at 278.95 K, as before. No check was weakened. PR is given its old value too. With PR's new a + b / T,
  the H2 0.3 kmol/h control finds a "bubble point" at 112 K, because the set's k_ij is continued from 293 K down to
  -0.45. That is far below its data and below toluene's melting point (178 K): an extrapolation, not a result (below).
- **New test** (`test/bubble-light-gases.test.js`, "T3-1 with T3-2's k_ij"): Lab's request on CHEPTA's sets as they are
  has a bubble point at 250 kPa. SRK: 287.219 K. PR: 306.927 K. Both match the reference's new `request_now`. Lab's
  request file, run as written, now solves.
- **"Make it boil" tests**: they take the regenerated fixture, on the current sets. At 278.95 K and VF 0 the bubble
  pressure is 246.12 kPa (below 250 kPa, consistent with the bubble point at 287.22 K). With Lab's k_ij it is the
  refusal's 252.40 kPa, and both are checked.

- **#305's non-condensable columns** (`test/columns-noncondensables.test.js`; merged with #302-#305): the same Lab
  liquid in a 10-stage column at 250 kPa. They are handled the same way. The test and
  `validation/python/reference_column_noncondensables.py` give the hydrogen + toluene k_ij Lab ran (SRK 0.39, PR
  0.3989) explicitly, and the reference fixture is regenerated (hydrogen + methane changed too). All 7 pass, unchanged.
  With CHEPTA's new sets two things show:
  - **the SRK column fed at VF 0 does not converge** ("the residual stopped falling"; the feed now has a bubble point,
    at 287.2 K, so the column's start differs);
  - **the converged columns close the flowsheet's energy balance to about 2.7e-6 kW**, against about 1e-11 kW with a
    constant k_ij, while the column's own energy residual is 4e-9 W. That is a relative 3e-9 of the duties. With a
    temperature-dependent k_ij, the stream enthalpies outside the column and the stage enthalpies inside it differ by
    that much: probably the dk_ij/dT term, evaluated two ways. It is small, but the test's limit is 1e-6 kW.
    (Found on 2026-12-11: not the dk_ij/dT term, which is right everywhere, but the vapour distillate's P-VF flash,
    4.2e-5 K off its dew point; fixed in [decision 2026-12-11-03](2026-12-11-03-kij-dT-enthalpy.md).)

  Both are engine findings for a separate task (the simulator skill), not data questions.

**For the maintainer (found here):** a k_ij = a + b / T continues far outside its data. Below the data, a negative b
makes k_ij fall without bound. PR hydrogen + toluene is -0.45 at 112 K, where the engine finds a spurious bubble point.
The engine warns ("comes from data at 293-575.15 K; ... outside that range"), but it does not limit the value. Holding
k_ij at its value at the nearer end of the data range outside it would avoid this. That would be an engine change for
a separate task.

## What a person must check (AGENTS.md rule 4)

Every value transcribed from a page image, against the page:

- `sds56_hydrogen_benzene_connolly1962.json`: SDS 5/6 p 412 (PDF p 429), 49 rows (T, P/bar, x, y);
- `sds56_hydrogen_benzene_thompson1965.json`: SDS 5/6 p 413 (PDF p 430), 28 rows, including the vapour-only rows;
- `sds56_hydrogen_toluene_simnick1978.json`: SDS 5/6 p 417 (PDF p 434), 25 rows;
- `sds2728_methane_benzene_lin1979.json`: SDS 27/28 p 520 (PDF p 538), 18 rows (the MPa column);
- `sds2728_methane_toluene_lin1979.json`: SDS 27/28 pp 530-531 (PDF pp 548-549), 26 rows (the MPa column);
- `iupac_eval_hydrogen_benzene_101kPa.json` (SDS 5/6 p 160, Table 1, 12 rows) and
  `iupac_eval_hydrogen_toluene_101kPa.json` (p 169, Table 1, 6 rows).

The ThermoML files were read by `hp_gas_solubility.py` from the archive records (values as stored). The DOIs and
titles of the SDS originals were taken from Crossref.

## Files

- Data: the seven files above, and `thermoml_hydrogen_benzene_…`, `thermoml_hydrogen_toluene_10-1016-j-fluid-2006-01-013`,
  `thermoml_hydrogen_toluene_10-1016-j-fluid-2014-08-035`, `thermoml_methane_benzene_…` and `thermoml_methane_toluene_…`
  (`hp_gas_solubility.py`, the pairs added to its list).
- Fits: `validation/fit_kij_aromatics.mjs`, `validation/data/eos/aromatics_fits.json`; merged by `eos_fit_kij.py`
  (which now reads that file, with the replacement reason for methane + benzene); `src/data/kij.json`,
  `src/data/sources.json`, `src/data/LICENSES.md` (`make_sources.py`), `src/data/vle-points.json`.
- Checks: `validation/python/eos_check_literature.py` (the aromatic fits added), `validation/python/reference_eos.py`
  (k_ij at T for thermo), `validation/data/eos/literature_check.json`, `validation/data/eos/fixtures.json`.
- Tests: `test/eos-aromatics.test.js` (new). Changed because the new data change what they count or use as an example,
  each with a comment: `test/eos.test.js` (169 PR pairs; the fitted list; |k_ij| checked at the ends of an a + b/T
  record's range, since its a alone is no k_ij; thermo's H_R not compared where k_ij depends on T) and
  `test/eos-stability.test.js` (methane + benzene's range is now 278-501 K, so its out-of-range example is 550 K).
- Search record: `validation/data/searches/2026-12-09-hydrogen-aromatics-kij.json`.
- After the maintainer's answers (2026-12-11): `validation/fit_kij_aromatics.mjs` (`CHOICE`, `FORM`, `WARNED`; hydrogen +
  methane added; the known issues of its pairs written to `src/data/known-issues.json`);
  `thermoml_hydrogen_methane_10-1016-j-fluid-2014-01-002.json`; `eos_fit_kij.py` (its own PR hydrogen + toluene fit of #13
  retired, the replacement reasons for hydrogen + methane and hydrogen + toluene); `eos_check_literature.py` (reads
  Aslam et al.'s file). Tests: `test/eos.test.js` (hydrogen's limit 0.8, 168 SRK pairs, the fitted list),
  `test/eos-high-pressure.test.js` (the cryogenic file), `test/eos-reference.test.js` (PR hydrogen + toluene held to
  Aslam et al., the chosen set; Tsuji et al. reported, by the maintainer's choice) and `test/eos-aromatics.test.js`.
