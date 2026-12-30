# 2026-12-30-04: the viscosity of liquid mixtures (proposal 0031, before step B2)

Branch `claude/liquid-mixture-viscosity`. Agreed by the maintainer on 2026-12-30, after [the inside of the tubes](2026-12-29-10-tube-side.md) showed that mixtures with water came out at about half their real viscosity.

## In short

- **With water the mean error falls from 43 % to 5 %** (3,645 measured values, two components), and from 42 % to 11 % for three components that no fit has seen.
- **Without water it falls from 15 % to 3 %** (18,384 values).
- **240 pairs are fitted to measurements,** 30 of them with water. Water with anything else gets one general rule: 17 % on average on systems it had not seen, 9 of 10 values between 0.65 and 1.52 times the result.
- **Every result says how it was found and how sure it is.** The warning about water mixtures now comes only where the uncertainty is still large.
- The page grows by 53 kB (0.8 %).

## Before and after

Deviation from measured values in %: mean / 95 of 100 within / worst. All values count, also those of articles that the fits leave out.

| Mixtures | Values | Before | Now |
|---|---|---|---|
| Two components, with water | 3,645 | 43 / 76 / 91 | **5.4 / 18 / 420** |
| Two components, without water | 18,384 | 15 / 43 / 127 | **3.3 / 11 / 127** |
| Three components, with water | 1,110 | 42 / 73 / 92 | **10.7 / 29 / 60** |
| Three components, without water | 2,094 | 14 / 31 / 82 | **5.9 / 19 / 82** |

The worst value, 420 %, is from an article on triethylene glycol and water that disagrees with two others and was left out of the fit. Among the values that were followed the worst is 101 % (2,3-butanediol, one article).

**On values held back:**

| What was held back | Values | Before | Now |
|---|---|---|---|
| Water, a whole system (the general rule) | 3,406 | about 44 / 76 / 91 | 16.5 / 48 / 112 |
| Water, a whole article (fitted pairs) | 2,881 | 47 / 77 / 91 | 6.3 / 21 / 117 |
| No water, a whole article (fitted pairs) | 2,689 | 21 / 48 / 86 | 4.7 / 23 / 72 |
| Water, more than 10 K above the fitted temperatures | 565 | | 5.8 / 17 / 30 |
| Water, fitted at one temperature, used 16 K and more above | 1,931 | | 13.9 / 43 / 66 |

## What it changes

Water and ethanol, equal masses, 37 °C. Measured: 1.62 to 1.69 mPa s (three articles at 35 and 40 °C, read between them).

| | Before | Now | With the measured 1.64 mPa s |
|---|---|---|---|
| Viscosity, mPa s | 0.74 | **1.63** | 1.64 |
| Tubes (100 t/h; 4 passes of 100 tubes, 15.7 mm inside, 4.88 m): coefficient, W/(m² K) | 4398 | **2921** | 2910 |
| The same tubes: pressure drop, kPa | 38.9 | **47.0** | 47.1 |
| Pipe (10 t/h, 100 m, 50 mm inside, roughness 0.05 mm): pressure loss, kPa | 51.1 | **56.3** | 56.3 |

A pipe with turbulent flow feels the viscosity little; the exchanger's coefficient falls by a third. Slow, thick flow (laminar) feels it fully.

**The engineering report:** none of its 804 results moves. It holds pure liquids only.

## The rules that were compared

On the same values, with CHEPTA's own pure liquids. Mean / 95 of 100, in %.

| Rule | Read in | With water | Without water |
|---|---|---|---|
| Logarithms, mole fractions (before) | the thermo library | 43 / 76 | 15 / 43 |
| Logarithms, mass fractions | the same, other fractions | 28 / 64 | 14 / 42 |
| Logarithms, volume fractions | the same, other fractions | 26 / 62 | 12 / 40 |
| Cube roots, mole fractions | a common mixing form, not from a source; only compared | 36 / 68 | 22 / 68 |
| Eyring without excess energy | Karunarathne and Øi (2019), eqs. (1)-(3) | 50 / 82 | 14 / 40 |
| Eyring with the activity model's excess energy, added | the same | 49 / 85 | 30 / 90 |
| The same, subtracted | the same | 51 / 82 | 14 / 40 |
| Logarithms minus half the excess energy (NRTL) | this project | 44 / 76 | 11 / 34 |
| Equations of AIOMFAC-VISC with CHEPTA's own groups | Gervasi et al. (2020), eqs. (1)-(9), CC BY | 66 / 97 | 34 / 101 |
| ASOG-VISCO, water with alcohols and glycols only | Majstorović, thesis (2016), pp. 85-87 | 19 / 46 (before: 43 / 72) | |
| **General rule, each system unseen** | this project, fitted | **17 / 48** | |
| **Fitted pairs** | Grunberg-Nissan (Ornok et al. 2024, eq. 1), extended here | **5 / 18** | **2 / 5** |

- **The activity model does not help with water:** ethanol and the amines have excess energies of opposite sign, and both make water thicker.
- **AIOMFAC-VISC is not judged by this table.** Its equations were used with other group numbers than its authors'. Their program has a licence (GPL) that CHEPTA cannot take code from.
- **ASOG-VISCO is a real method, and its numbers are open.** On the same alcohols and glycols the general rule is mostly closer, and it covers everything.
- UNIFAC-VISCO (the same thesis) has no numbers for water.

## The rule

The logarithms are added as before; each pair then adds its own excess. It depends on the volume fractions, not the molecules: a water molecule is small, so the thickest mixture lies at much water. Three numbers give its height and shape, a fourth how it fades when the liquid gets hotter.

| Point | Choice | Why |
|---|---|---|
| Water with something never measured | one set of three numbers, the excess proportional to the size of the other molecule | tested by leaving each system out |
| Two components without water, never measured | logarithms, as before | half the excess energy would be better on average (11 instead of 15 %), but worse in the worst case, and the same liquid would get another viscosity with another property method |
| Which pairs without water are shipped | those the logarithms miss by more than 10 % on average and the fit at least halves: 210 of 409 | the others gain little |
| Articles that disagree | left out when they miss the curve by more than 10 % on average and at least two others follow it: 8 articles, named in the data file | DATA_RULES, section 3: the independent articles decide |
| Three and more components | each pair counts with its share of the volume, squared | chosen on mixtures without water; those with water were calculated afterwards |
| Outside the measured temperatures | the pair's equation goes on, never changes its sign, and the stated range gets wider; from 10 K outside the result says so | going on was better than holding the last value: 5.8 against 13.4 % |
| Outside the measured compositions | the stated range is that of the general rule | |
| Two liquids | each liquid with its own composition | the measurements are of one liquid; the general rule stays finite and between sensible bounds on both sides (tested on 1-butanol and water) |
| The warning `WATER_MIXTURE_VISCOSITY` | when the real value may be below 0.7 or above 1.4 times the result | |

One place: `src/thermo/liquid-viscosity.js`. The Pipe, the inside of the tubes and the decanter use it. The user's own viscosity still wins.

## Water: what is measured and what is not

| | |
|---|---|
| **Fitted** | methanol, ethanol, 1- and 2-propanol, 2-butanol, 2-methoxyethanol; ethylene, diethylene, triethylene and propylene glycol, 1,3-propanediol, 1,4- and 2,3-butanediol, glycerol; acetic, formic and benzoic acid; acetone, dioxane, THF, acetonitrile; MEA, DEA, MDEA, ammonia; DMF, DMSO, NMP, GBL, sulfolane |
| Fitted, but thin | formic acid: one temperature (19 °C) and up to 43 % of the molecules. GBL: one temperature. Glycerol: 20 to 35 °C only. DEA up to 10 %, sulfolane up to 3 % of the molecules. 1,4-Butanediol: articles differ, 11 % on average |
| **No open measurement found, general rule** | furfural, furfuryl alcohol, THFA, 2-MeTHF; 1-butanol, isobutanol, isoamyl alcohol; propionic, acrylic, levulinic and adipic acid; GVL, the levulinates and lactates; 2-butanone, phenol, aniline, pyridine, methylamine, hydrogen peroxide, formaldehyde |
| No viscosity at all, refused as before | sugars, HMF, lactic, succinic, citric and the other solid acids: CHEPTA has no viscosity of the pure liquid. The archive has solutions of glucose, fructose, xylose, sorbitol, citric acid: a rule from pure water upwards could use them |

Searched: the ThermoML Archive's whole file, OpenAlex (twelve pairs), the web. Adipic acid is in the archive in a form that the reader skips. Leads not followed: articles before 1923 on archive.org (liquid mixtures 1907, phenol 1916) and one of 2024 on dilute carboxylic acids (doi 10.24996/ijs.2024.65.8.3).

## Water with salts (not in this task)

- **PHREEQC** (U.S. Geological Survey, the source of CHEPTA's Pitzer numbers): the newer `pitzer.dat` and `phreeqc.dat` hold viscosity numbers for the ions (lines `-viscosity`). The first place to look.
- **Laliberté (2007):** closed article. The thermo library ships a table of it; check where that comes from first.
- **Lilek and Zuend, Atmos. Chem. Phys. 22 (2022) 3203** (open): ions added to AIOMFAC-VISC.

## What is still weak

- Unmeasured water pairs: up to a factor of 1.5, and more in 1 of 10. The rule is too high for weakly bound liquids (acetonitrile, GBL, THF, acetone) and too low for long glycols. Furfural is probably nearer to the first group.
- High temperatures: most measurements end at 50 to 80 °C.
- Pressure is not counted (values up to 10 bar).

## To check

- Acetone + water against Table 1 of Howard and McAllister (1958), p. 365 ([free copy](https://texashistory.unt.edu/ark:/67531/metapth1202959/)); formic and acetic acid against Table 1 of Koohyar et al. (2012), pp. 219-220 ([free copy](https://studia.reviste.ubbcluj.ro/index.php/chemia/issue/download/769/2349)). Both are in `validation/data/transport/liquid_viscosity.json`, kind "article".

## To decide

Nothing. `node validation/liquid_viscosity_fit.mjs` repeats the fits and tests, `node validation/liquid_viscosity_rules.mjs` the rules not taken.
