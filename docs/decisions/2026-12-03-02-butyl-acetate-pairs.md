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
3. **Whether a CC BY-NC article's tables may be used** if a free copy is found (recommended: yes, as for the CC BY-NC 4.0
   supplement of doi 10.1021/es302276t already used for levoglucosan; measured values are recorded with their source).

No rule exception was applied.
