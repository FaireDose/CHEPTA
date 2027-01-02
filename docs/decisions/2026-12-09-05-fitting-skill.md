# 2026-12-09-05: The skill "fitting model parameters", and a new search for acetic acid + n-butanol

Turn 2 of the 0.6.4 → 0.7 plan (the coordinator, 2026-12-09, from the maintainer's brief of 2026-12-08). One pull
request: a skill for agents who fit or judge model parameters, and a bounded search for the pair behind CHEPTA-Lab's
BA-CR2. **No data change:** nothing in `src/data/` or `validation/data/` changed.

## What the skill covers

[ai/skills/fitting-model-parameters/SKILL.md](../../ai/skills/fitting-model-parameters/SKILL.md) is the method;
[DATA_RULES.md](../DATA_RULES.md) stays the authority, and the skill points to the section each step needs instead of
restating it. It has:

- **the trigger**: a fit, a refit or a rejection is the question, or a plant result depends on an estimated, warned or
  out-of-range set; and where other questions go (ai/skills/building-a-process-simulator/SKILL.md for solver, model and
  interface defects; ai/skills/developing-process-options/SKILL.md when tuning repeats without new information or
  several mechanisms could explain a result; both by path only, as the brief asked: the coordinator links them);
- **six checks**: compound and isomer (CAS, the isomer measured, the component registry); source and conditions (the
  order of AGENTS.md rule 1; T, P, phase and composition of each set; the same vapour model in the fit and the engine);
  fitted versus independent observations (excess enthalpy, LLE, azeotropes, another laboratory's set as tests);
  applicability (the range of use, and what CHEPTA does outside it, default and strict mode); the effect in engineering
  units; the exact missing measurement;
- **decide and record**, with a one-table hand-over;
- **three worked examples** from this repository, each with its decision file, test and data file (the numbers stay in
  those records).

The applicability table was checked in the code: a pair set outside its data temperatures warns beyond 10 K
(`RANGE_MARGIN_K`, `pairWarnings` in `src/thermo/library.js`), is listed as an extrapolation from the first kelvin
(`src/thermo/system.js`), and is not refused in the strict mode ([decision 2026-11-13-03](2026-11-13-03-extrapolation-policy.md),
question 3); a missing pair is estimated, or refused in the strict mode (DATA_RULES section 5).

## What was folded in

| Pending card | Where in the skill | How far |
|---|---|---|
| "Explain what an update changes in engineering units" | check 5 | only for a fit, refit or rejection: before and after on a request (`fit_job.py --run --request --quantity`, `chepta section --verify`), in K, purity, kmol/h, kW, stages with two liquids, against the margin that drives the plant. Solver and model changes stay with the simulator skill. |
| "Find the exact missing measurement" | check 6 and example 2 | the fields (system with CAS, kind, conditions, composition range, why it decides) and where it was searched (gap_report.py, the ThermoML Archive, OpenAlex, fulltext_search.py, open_copy.py --all, TO_DOWNLOAD.md). |

The contributor cards [refit-or-not.md](../../ai/skills/fitting-model-parameters/cards/refit-or-not.md) (pure-component sets
that disagree) and [missing-property.md](../../ai/skills/fitting-model-parameters/cards/missing-property.md) (what works
without a property) are linked from the trigger table, not repeated.

The third example was asked as "a tie line at one temperature against evidence near the boiling point". The water +
TEG case (decision 2026-12-02-04) holds one-liquid densities, not tie lines, so the example uses 1-butanol + water
(decision 2026-11-11-06): 28 of its 36 tie lines lie below 330 K, the column's decanter runs near 366 K, and the fitted
set stayed non-default because it moved the two liquids of case F1. Cyclohexanone + water (tie lines at 298.2 K only,
`validation/data/two_liquids/lle/cyclohexanone_water.json`) is named as the plain form of the trap.

## BA-CR2: acetic acid + n-butanol, searched again on 2026-12-09

**What Lab reports** (public, read this session:
https://github.com/FaireDose/CHEPTA-Lab/blob/7d567ac/reports/lab-turn1-handoff.md, rows BA-CR2): with the Modified
UNIFAC 2.0 estimate, a maximum-boiling azeotrope at 126.0 °C at 1 atm, above n-butyl acetate's 125.9 °C, and acid +
butanol + ester ternary azeotropes up to about 2.5 bar; making the pair ideal halves the case's ester loss (47 → 25
kmol/h) but does not alone make the first column reproducible.

**Reproduced here** (CHEPTA at 53769a5, `system({components: ["acetic-acid", "1-butanol"], model: "NRTL"})`, bubble
temperatures every 0.01 in x): the highest bubble temperature at 101.325 kPa is 125.99 °C at x_acid 0.52 (pure
1-butanol 117.59 °C, acetic acid 117.81 °C; n-butyl acetate 125.94 °C); at 324 kPa, 164.82 °C at x_acid 0.57 (1-butanol
154.52 °C, acetic acid 160.00 °C). The result carries "no measured NRTL parameters; estimated from Modified UNIFAC 2.0".

**What was searched** (bounded; DATA_RULES section 1, "How to search"):

| Where | What | Result |
|---|---|---|
| `fit_job.py --pair acetic-acid 1-butanol --model NRTL` | installed sets, ThermoML index hits | no set; no hit in `index.json` or `archive_index.json` (the 2020 bulk file) |
| ThermoML Archive, `https://trc.nist.gov/ThermoML/<doi>.xml` | 10.1021/je000033u (Muñoz and Krähenbühl 2001), 10.1021/je0003849 (Miyamoto et al. 2001), 10.1021/je700411p (Lladosa et al. 2008) | 404, 404, 200 (the last has no acid + butanol binary: decision 2026-12-03-02) |
| OpenAlex works search | "acetic acid 1-butanol vapor-liquid equilibrium", "acetic acid n-butanol vapor liquid equilibrium", "acetic acid butanol excess enthalpy", "n-butanol acetic acid isobaric VLE", "acetic acid butan-1-ol phase equilibrium" (15 hits each read by title) | the leads below |
| `open_copy.py --all` (and `--supplements` for 10.1021/je0003849) | 10.1021/je000033u, 10.1021/je0003849, 10.31224/6546, 10.3390/ijms24065137, 10.1515/zna-1985-0915, 10.1134/s1070363224140184, 10.2202/1934-2659.1411 | copies only for 10.31224/6546 and 10.3390/ijms24065137 (below); `--fetch` got the first as a PDF |
| Europe PMC full text | PMC10048811 (10.3390/ijms24065137) | read |

**Leads found (reported, not used; fitting is a separate task):**

1. **Grob, S., Experimentelle Untersuchung und Modellierung von Reaktion und Phasengleichgewicht am Beispiel des
   Stoffsystems n-Butanol – Essigsäure – n-Butylacetat – Wasser**, Dr.-Ing. thesis, Universität Stuttgart, 2004
   (Hasse), posted on engrXiv 2026-03-03, doi 10.31224/6546, https://engrxiv.org/preprint/download/6546/10736, licence
   CC BY 4.0 (engrXiv page). An open thesis with its own measurements (DATA_RULES section 1, "Measured values in
   articles"). Section 5.3 (pp. 55-56) and Appendix D.3, **Table D.11** (from p. 131): vapour-liquid equilibria in a
   circulating still **starting from butanol + acetic acid at 30, 50, 70 and 90 kPa**; T, and the liquid and vapour
   mole fractions of water, butyl acetate and butanol (acetic acid by difference). The text says the reaction could
   not be avoided: the products' mole fractions were mostly below 0.01, water in the vapour up to about 0.02, so the
   points are close to, not exactly, the binary; an NRTL fit to them follows them within about 1 K and 0.01 in y
   (the thesis's own statement). The PDF is a scan: its text layer is OCR and unreliable, so the values must be read
   from the page images and checked by a person (AGENTS.md rule 4). Section 5.3 also names ternary sets at 40 and
   70 kPa.
2. **Golikova, A. et al., Excess Enthalpies for Binary Mixtures of the Reactive System Acetic Acid + n-Butanol +
   n-Butyl Acetate + Water: Brief Data Review and Results at 313.15 K and Atmospheric Pressure**, Int. J. Mol. Sci. 24
   (2023) 5137, doi 10.3390/ijms24065137, CC BY 4.0 (Europe PMC PMC10048811). **Table 2:** 12 measured excess
   enthalpies of acetic acid + n-butanol at 313.15 K, positive over the whole range (C80 calorimeter). This is the
   independent check of the skill's check 3, for the estimate now and for any fit later.
3. **Miyamoto, S. et al., Measurement of Isothermal Vapor-Liquid Equilibria for Binary and Ternary Systems Containing
   Monocarboxylic Acid**, J. Chem. Eng. Data 46 (2001) 1225-1230, doi 10.1021/je0003849: cited by Golikova 2023 (ref. 40)
   for acetic acid + n-butanol VLE at 323.15 K. Not in the ThermoML Archive (404), no free copy, no supplement:
   paywalled, not used.
4. Muñoz and Krähenbühl 2001 (10.1021/je000033u): again no archive record and no free copy.
5. Not read: Haase and Lorenz, Z. Naturforsch. A 40 (1985), doi 10.1515/zna-1985-0915 (enthalpies of mixing of acids
   and alcohols; OpenAlex says open, the script got an HTML page; whether it holds this pair is not known);
   Mandagarán and Campanella 2009, doi 10.2202/1934-2659.1411 (a modelling paper; the repository refused the script);
   Golikova et al. 2024, doi 10.1134/s1070363224140184 (paywalled). Ha and Lee 2015 (doi 10.7731/kifse.2015.29.6.045)
   measured flash points of the pair, not phase equilibria.

**The exact missing measurement:** isobaric T-x-y of acetic acid (64-19-7) + 1-butanol (71-36-3) at 101.3 kPa (the
plant: 111-324 kPa), over the whole composition range and densest at x_acid 0.4-0.7, with the reaction products
analysed at each point; at the least, the azeotrope (temperature and composition) at 101.3 kPa. It decides whether a
maximum-boiling azeotrope exists and whether it lies above n-butyl acetate's boiling point. The closest open data are
Grob's points at 90 kPa (lead 1).

## For the maintainer to decide

1. **Grob 2004, Table D.11: open a data task to fit acetic acid + n-butanol to it?** Recommended: yes, as a separate
   pull request. The values are read from the page images and checked by a person. The reaction products are stated in
   the data file. The fit uses the acid's chemical theory, as the engine does. Golikova 2023's excess enthalpies are
   the independent check. Fitting near-binary points that hold up to about 0.02 of reaction products is a choice the
   rules do not settle (DATA_RULES section 5 fits binary data), so it is yours.
2. **Haase and Lorenz 1985: add it to `docs/missing-properties/TO_DOWNLOAD.md` for a person to open?** Recommended:
   yes, only as a second independent check (excess enthalpy). Not added in this pull request.
3. **The skill's six checks and three examples**: accept as written, or say what to change.
