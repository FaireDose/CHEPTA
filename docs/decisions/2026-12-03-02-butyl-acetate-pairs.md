# The n-butyl acetate plant's missing pairs and heat capacities: a search, nothing open to fit (2026-12-03)

Asked by the maintainer through the coordinator (2026-12-03: "yes" to starting the butyl acetate pairs for 0.6.4), from
CHEPTA-Lab's watch list of 2026-11-27 for the n-butyl acetate plant (Al-Rabiah et al. 2022; 1-butanol, acetic acid,
n-butyl acetate, water, 1,4-butanediol; 298.2-512.2 K, 111-324 kPa; NRTL). Searched by
[DATA_RULES.md](../DATA_RULES.md) sections 1 and 5. The full record, with every index, record and article checked:
`validation/data/searches/2026-12-03-butyl-acetate-pairs.json`.

**Result: no data change.** Nothing in `src/data/` changed: no open data passes the rules for any of the four pairs or
the three heat-capacity extensions. The pairs keep what they have today.

## What was found

| Item | Result | Why |
|---|---|---|
| Acetic acid + 1-butanol | no open data; the Modified UNIFAC 2.0 estimate stays | not in the ThermoML Archive (search index and the whole 2020 bulk file). Lab's lead, Muñoz and Krähenbühl, J. Chem. Eng. Data 46 (2001), doi 10.1021/je000033u, is paywalled, not in the archive (404) and has no free copy or supplement. Lladosa et al. 2008 (doi 10.1021/je700411p, archive record opened) measured the reactive four-component system but its record has no acetic acid + 1-butanol binary: the pair esterifies. |
| Acetic acid + 1,4-butanediol | no open data; estimate stays | no archive record with both; no article found (OpenAlex, web). The pair esterifies. |
| n-Butyl acetate + 1,4-butanediol | no open data; estimate stays | no archive record with both; no article found. |
| 1,4-Butanediol + water | no open vapour-liquid data; the ChemSep NRTL set stays the default, with its known issue | the archive has only excess enthalpies (298-343 K) and osmotic coefficients (298 K) for the pair. Two vapour-liquid articles exist with no free copy found: Seo et al., Korean J. Chem. Eng. 41 (2024) 1457 (40-101 kPa; openly licensed, CC BY-NC 3.0, by the society's page, but no free PDF found) and Fluid Phase Equilib. (2020) 112518 (353-373 K; paywalled). |
| Liquid heat capacity, 1,4-butanediol above 353.15 K | none open | archive values stop at 353.15 K; the WebBook names Petit and Ter-Minassian (1974; 297-470 K), no open copy. Polyols are excluded from the group-contribution prediction (DATA_RULES section 10). |
| Liquid heat capacity, 1-butanol above 390.81 K (ChemSep record) | none open | archive values stop at 353.15 K; the WebBook names Grigor'ev et al. (1979; to 462 K) and others, no open copy. |
| Liquid heat capacity, acetic acid above 400 K (ChemSep record) | none open | archive values stop at 333.15 K; the WebBook names Martin and Andon (1982; to 450 K), no open copy. |

Outside the records the engine continues the heat capacities linearly from the record's end and warns
(DATA_RULES section 3, "Ranges: strict data, lenient use"), as it does now in Lab's runs.

## 1,4-Butanediol + water: why no new set

- The rules fit a pair to vapour-liquid data (section 5). The pair's only open mixture data are excess enthalpies
  (Nagamachi and Francesconi 2006, archive set 3, 36 points) and osmotic coefficients (Romero and Paez 2006, set 3, 9
  points). As an experiment in a scratch directory (not written, not a rule route), an NRTL set with tau = a + b/T
  fitted to these alone missed the enthalpies by up to 277-339 J/mol, about 30 % of the largest value, and at alpha
  0.3 and 0.47 predicted two liquids over most of 273-473 K: worse than the databank set. Excess enthalpies that change
  this much with temperature need more than a + b/T, and do not fix the activity coefficients at the plant's
  temperatures.
- Where the databank set is wrong, for the plant: it predicts two liquids at 273.15-323.15 K only, for x(bdo)
  0.82-0.98, narrowing to 0.87-0.93 at 323.15 K (`src/data/binaries.json`). Lab's columns T-102 and T-103 run at
  300-470 K, so only their coldest part, below 323 K and rich in 1,4-butanediol, can meet the false split. Above
  323.15 K the set predicts one liquid, as measured, but it has never been compared with vapour-liquid data.
- The ChemSep UNIQUAC set of the pair carries no predicted-split label. It is an alternative for a user who chooses
  UNIQUAC; the plant's planned method is NRTL.

## What a person can do

- Open https://www.kiche.or.kr/journal/kjche/view/all/41/5/1457 in a browser (Seo et al. 2024; `TO_DOWNLOAD.md` row 9).
  The page states that the article is "an Open-Access article distributed under the terms of the Creative Commons
  Attribution Non-Commercial License (http://creativecommons.org/licenses/bync/3.0)", but to a script it shows only the
  abstract and references, with no PDF link; Springer sells the PDF and Korea University's repository has no file. If
  a browser gets a free PDF from either page, its T-x-y tables of water + 1,4-butanediol at 40-101 kPa can be fitted by
  the rules, and the fitted set becomes the default (section 5). Do not buy it.
- The other articles are listed under "Paywalled, no free copy found" in `TO_DOWNLOAD.md`, so they are not searched
  again.

## For the maintainer to decide

1. **Keep the databank NRTL set of 1,4-butanediol + water as the default until open vapour-liquid data are found**
   (recommended), with its phase-split known issue. The alternative, a set fitted to excess enthalpies and osmotic
   coefficients, would be a rule exception, and the experiment above shows it would be worse.
2. **Whether row 9 of `TO_DOWNLOAD.md` should be opened by a person** (recommended: yes, it is the one lead that could
   give the plant a fitted set).
3. **Whether a CC BY-NC article's tables may be used** if a free copy is found (recommended: yes; the measured values
   would be recorded with their source and licence, and the licence listed in `src/data/LICENSES.md`).

No rule exception was applied.

## The maintainer's answers (2026-12-03, through the coordinator)

1. Keep the ChemSep NRTL default of 1,4-butanediol + water until a fit to Seo et al. 2024 is in: yes.
2. Seo et al. 2024: the maintainer downloaded the PDF free from the Springer DOI page, without institutional access.
   It counts as open on the journal owner's statement (CC BY-NC 3.0, KIChE page) plus the free download. The
   conflicting notices are recorded in the data files and `src/data/sources.json`: the PDF's "under exclusive licence"
   line, Springer's page metadata "Open Access N" and OpenAlex "closed". The PDF is not committed.
3. CC BY-NC tables may be used, with the licence in `LICENSES.md` and `sources.json`: yes (`seo2024-water-bdo`).
4. AGENTS.md rule 2: the coordinating session opened the PDF and wrote Table 3 to
   `validation/data/water_bdo_seo2024_{101,80,60,40}kPa.json` (commit ab1ddf3); the fit reads those files.
5. **The 1 K end-point rule is waived for this set** (the maintainer, verbatim: "for this case the differences in
   pressure for K are very small, let's overrule and accept the multiple pressures so we can have something nice in
   the database"), as for the 2015 TEG set. The set's pure end points against CHEPTA's records (IAPWS for water, the
   1,4-butanediol record), computed here:

   | Isobar | Water: set / CHEPTA | 1,4-Butanediol: set / CHEPTA |
   |---|---|---|
   | 101 kPa | 373.15 / 373.03 K (0.12 K) | 501.15 / 500.42 K (0.73 K) |
   | 80 kPa | 368.04 / 366.64 K (1.40 K) | 493.78 / 492.93 K (0.85 K) |
   | 60 kPa | 359.15 / 359.08 K (0.07 K) | 485.11 / 484.05 K (1.06 K) |
   | 40 kPa | 350.12 / 349.01 K (1.11 K) | 474.63 / 472.18 K (2.45 K) |

   The pressure used is the tables' "101 kPa", as printed (the figure captions say 101.3 kPa). The pure rows are not
   fitted (`fit_parameters.txy_file` leaves them out). No value was edited.
6. Water + 2,3-butanediol (Table 2): not fitted. The paper measured levo-2,3-butanediol (CAS 24347-58-8, the (R,R)
   form); CHEPTA's 2,3-butanediol is CAS 513-85-9, stereo form not specified. Diastereomers may not share data
   (DATA_RULES section 3).

## Seo et al. 2024: the fit, and why nothing was written

Fitted with `fit_parameters.py`'s own functions (`fit`, `check_phase_splits`, `gate`, `point_test`), all 40 mixture
points of the four isobars, in a scratch run; nothing was written to `src/data/binaries.json`. The pair is classed
miscible (`validation/data/two_liquids/classes.json`), and these data show one liquid over 350-501 K.

**Point test** (Redlich-Kister fit to T-x, mean |dy|, pass below 0.01): 101 kPa 0.0203 (fails), 80 kPa 0.0064
(passes), 60 kPa 0.0104 (fails, just), 40 kPa 0.0120 (fails); all four together 0.0154. Part of it is the 101 kPa
vapour compositions printed to two digits at x(water) 0.011-0.093.

**Fits** (AAD in T and in y of water; main limits 0.5 K and 0.012, wider limits 2.5 K and 0.02):

| Set | 101 kPa | 80 kPa | 60 kPa | 40 kPa | All | Two liquids |
|---|---|---|---|---|---|---|
| NRTL, tau = a + b/T, alpha 0.3 | 2.27 K, 0.022 | 1.66 K, 0.008 | 1.41 K, 0.009 | 3.67 K, 0.041 | 2.25 K, 0.020 | predicted at 440-492 K, inside the data: never written |
| NRTL, a + b/T, alpha 0.2 | 2.14 K, 0.022 | 1.67 K, 0.008 | 1.45 K, 0.009 | 3.44 K, 0.039 | 2.17 K, 0.020 | predicted at 414-492 K: never written |
| NRTL, a + b/T, alpha 0.47 | 2.49 K, 0.023 | 1.71 K, 0.008 | 1.31 K, 0.010 | 3.81 K, 0.043 | 2.33 K, 0.021 | predicted at 466-492 K: never written |
| UNIQUAC, a + b/T | 2.42 K, 0.023 | 1.60 K, 0.008 | 1.37 K, 0.010 | 3.94 K, 0.045 | 2.33 K, 0.022 | predicted at 440-492 K: never written |
| NRTL, constant (b only), alpha 0.3 | 4.37 K, 0.030 | 3.63 K, 0.025 | 3.41 K, 0.026 | 4.25 K, 0.046 | 3.92 K, 0.032 | none at 263-523 K |
| UNIQUAC, constant | 3.88 K, 0.026 | 3.45 K, 0.022 | 3.50 K, 0.023 | 4.51 K, 0.044 | 3.84 K, 0.029 | none at 263-523 K |
| ChemSep NRTL (the default) | 41.7 K, 0.192 | 43.0 K, 0.186 | 41.2 K, 0.183 | 44.2 K, 0.201 | about 42 K | predicted at 273-323 K (contradicted) |
| ChemSep UNIQUAC | 28.7 K, 0.155 | 30.4 K, 0.154 | 28.6 K, 0.153 | 32.3 K, 0.174 | about 30 K | none labelled |

Each isobar fitted alone (constant parameters) gives 3.1-4.1 K (NRTL) and 3.2-3.8 K (UNIQUAC). The largest misses
lie at x(water) 0.03-0.22, where the bubble temperature falls by about 73 K, and change sign along the curve (at 101 kPa,
constant UNIQUAC: -7.8 K at x 0.032, +6.7 K at x 0.135). The authors report 0.0027 in y with their own correlation.

CHEPTA's engine confirms the ChemSep default's miss: `bubbleT` with the default NRTL set at 101 kPa gives 401.1 K at
x(water) 0.0323, where 482.18 K was measured, and 386.8 K at x 0.2152 against 409.15 K.

**By DATA_RULES section 5 nothing can be written:** the temperature-dependent sets predict two liquids inside the data
of a miscible pair (never written), and the constant sets, which predict one liquid everywhere, miss the data by about
3.9 K, outside the wider limits (2.5 K). The ChemSep NRTL set stays the default.

## For the maintainer to decide (2026-12-03, after the fit)

4. **Write the constant UNIQUAC and NRTL sets as the default anyway, with a quality warning and a "fit-quality" known
   issue** (a rule exception: AAD 3.8-3.9 K, outside the wider limits). Recommended: yes. They follow these data about
   ten times better than the ChemSep default (3.9 K against 30-44 K), predict one liquid from 263 to 523 K, so the false
   split at 273-323 K goes, and Lab's columns T-102 and T-103 would run on measured data rather than on a set that
   misses the bubble point by up to 81 K. The ChemSep sets would stay as alternatives. The set would be NRTL alpha 0.3,
   b_ij 496.50 K, b_ji -303.87 K (i water, j 1,4-butanediol), and UNIQUAC b_ij 122.73 K, b_ji -238.99 K, from this
   scratch run; a written set would come from `fit_parameters.py --write` with a new FITS entry.
5. Alternatively, keep the ChemSep default and treat the data as a check only. Not recommended: the default is the
   worse description by a wide margin.

The fitted numbers above are from a scratch run of the repository's scripts, not stored data; nothing in
`src/data/binaries.json` changed. No rule exception was applied.

## The maintainer's answer (2026-12-04) and what was written

The maintainer, through the coordinator, 2026-12-04: "ok to all", to writing the constant NRTL and UNIQUAC sets of Seo
et al. 2024 as the default, with a quality warning and a "fit-quality" known issue, the ChemSep sets kept as
alternatives.

- `fit_parameters.py`: a FITS entry for water + 1,4-butanediol (the four isobars, constant parameters, no Wilson). A
  hand fit may now carry `exception`, the maintainer's dated and quoted decision. It is still checked for a liquid split
  in the data range, and against the wider limits. Where it misses them, it is written with a `quality_warning` and a
  "fit-quality" known issue, both naming the deviations and the exception. `wilson: False` leaves Wilson out of a
  spec: the exception covers NRTL and UNIQUAC, and the ChemSep Wilson set stays the Wilson default.
- Written (`fit_parameters.py --only water+bdo --write`): NRTL alpha 0.3, b_ij 496.497 K, b_ji -303.868 K, AAD 3.92 K
  and 0.0315 in y (max 9.27 K); UNIQUAC b_ij 122.728 K, b_ji -238.995 K, AAD 3.84 K and 0.0287 in y (max 9.25 K); i
  water, j 1,4-butanediol, a_ij = a_ji = 0. Both default, tier fitted. The ChemSep NRTL and UNIQUAC sets stay as
  non-default sets; on the same data they miss by 42.5 K (NRTL) and 30.0 K (UNIQUAC).
- `test/water-bdo.test.js`: the defaults against each isobar (CHEPTA's engine gives the same 3.92 K and 3.84 K as the
  Python reference), the ChemSep sets still selectable and far off, and one liquid with both defaults from 273 to 523 K.
- The false split: the new defaults predict one liquid everywhere from 263 to 523 K. `two_liquid_labels.py --write`
  then removed the ChemSep Wilson set's borrowed label and its "phase-split" known issue, which came from the ChemSep
  NRTL default. The ChemSep NRTL set, now an alternative, still predicts two liquids at 273-323 K, so it keeps its
  "predicted-contradicted" label and known issue. Then `make_sources.py` named the sets `fitted-seo2024`, and
  `make_fixtures.py` changed no fixture.
