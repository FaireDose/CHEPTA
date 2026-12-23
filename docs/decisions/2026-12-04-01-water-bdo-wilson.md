# Water + 1,4-butanediol: Wilson fitted to Seo et al. 2024 (2026-12-04)

Follows [2026-12-03-02-butyl-acetate-pairs.md](2026-12-03-02-butyl-acetate-pairs.md) (pull request #289), where the
constant NRTL and UNIQUAC sets of Seo et al. 2024 became the default by the maintainer's exception. Wilson was left out
there, because that exception covered NRTL and UNIQUAC only.

## The maintainer's request

The maintainer, 2026-12-04, verbatim: "I will merge but do also the Wilson refitting with the same data if we get
better answers. If the deviation is smaller is ok, do not do it". The coordinator read it as: fit Wilson to the same
data, and make it the default only if it follows the data more closely than ChemSep's Wilson set; otherwise write
nothing.

## The fits

Fitted with `fit_parameters.py`'s own functions, on the four isobars of Seo et al. 2024 (40 mixture points; the 1 K
end-point rule waived, as for NRTL and UNIQUAC). AAD in temperature and in the vapour mole fraction of water:

| Set | 101 kPa | 80 kPa | 60 kPa | 40 kPa | All | Excess enthalpy, 298-343 K | Osmotic coefficient, 298 K |
|---|---|---|---|---|---|---|---|
| Wilson, constant (b only; a = ln of the volume ratio) | 3.63 K | 3.11 K | 3.09 K | 4.62 K | **3.61 K, 0.027** (max 9.20 K) | 861 J/mol | 0.051 |
| Wilson, tau = a + b/T | 2.81 K | 1.81 K | 1.25 K | 3.97 K | 2.46 K, 0.022 (max 8.91 K) | **21,519 J/mol** | 0.099 |
| ChemSep Wilson (the default before) | | | | | 20.90 K, 0.118 (max 36.25 K) | 1,140 J/mol | 0.097 |

The last two columns are independent checks, data not fitted. They come from the ThermoML Archive records already in
the search record: the excess enthalpies of Nagamachi and Francesconi 2006 (set 3, 36 points, at most -916 J/mol)
and the osmotic coefficients of Romero and Paez 2006 (set 3, 9 points). They are given as the mean absolute deviation
of the excess enthalpy and of the osmotic coefficient implied by the model's water activity. Wilson cannot give two
liquids, so no split check applies.

**Chosen: the constant set.** It follows the vapour-liquid data far more closely than ChemSep's Wilson set (3.61 K
against 20.9 K), and the water activity at 298 K better too. The temperature-dependent set fits the vapour-liquid data
closer, but its temperature dependence is unphysical: its excess enthalpy is about 20 times the largest measured
value. It would also be extrapolated below 350 K, where the plant's columns run. It is not written.

## What was written

- `src/data/binaries.json`: Wilson, i water, j 1,4-butanediol, a_ij 1.5935, a_ji -1.5935, b_ij -483.270 K,
  b_ji 295.585 K. Default, tier fitted, set `fitted-seo2024`. It carries a quality warning because 3.61 K and 0.027 in y
  are outside the wider limits (2.5 K, 0.02), and the warning quotes the maintainer's request above. ChemSep's Wilson set
  is kept as a non-default alternative.
- `src/data/known-issues.json`: a "fit-quality" entry for the Wilson set, with the same text.
- `validation/python/fit_parameters.py`: the FITS entry of the pair no longer leaves Wilson out (`wilson: False`
  removed); its `exception` text adds the maintainer's Wilson request. Run with `--only water+bdo --models WILSON
  --write`, so the NRTL and UNIQUAC sets of #289 are unchanged.
- `test/water-bdo.test.js`: a fourth test. The Wilson default is checked against each isobar and against ChemSep's
  Wilson set, which stays selectable.
- Scripts run: `two_liquid_labels.py --write`, `make_sources.py`, `make_fixtures.py`, `npm run wanted`, build, tests.

The person checks nothing new beyond pull request #289: the data are the same four files. The excess-enthalpy and
osmotic-coefficient checks read the archive records named above.
