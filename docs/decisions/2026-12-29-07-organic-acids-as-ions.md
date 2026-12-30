# 2026-12-29-07: Organic acids and bases as ions (proposal 0035, data)

Branch `claude/electrolytes-organic-acids`. Asked by the maintainer, 2026-12-29: "I want to have all the electrolytes coming from our chemicals as well. For example furanoate,
phthalate, terephthalate and so on." And: a salt without measured activities may take the numbers of a similar measured salt, clearly marked as an estimate.

## In short

- **22 more acids and bases of CHEPTA now have their ions,** and 2-furoic, phthalic and isophthalic acid, which are not components yet. `chepta ph "terephthalic acid=0.2" NaOH=0.4` works.
- **Five have no open data:** muconic, diphenolic, oleic, palmitic, stearic acid.
- **Four acids have estimated constants:** FDCA (± 0.3), glucaric, 3-hydroxypropionic and levulinic acid (about ± 0.05).
- **16 salts of organic acids are fitted to measured values,** one comes from an article. All others are estimates, with the error written in each warning.
- **Phosphate too:** sodium and potassium with H2PO4- and HPO4-2 from the same tables. The certified phosphate buffers are now 0.004 to 0.011 too low in pH, before 0.054 to 0.057.
- **A typical estimate** is off by at most 6 to 12 % in the osmotic coefficient and 14 to 20 % in the activity coefficient. Salts of terephthalic acid, FDCA and adipic acid: 17 and 39 %. Phenolate: nearly a guess.

The table of all acids, the rule of each estimate and its test: [docs/models/electrolytes.md](../models/electrolytes.md#organic-acids-and-bases).

## Decided while building

| Point | Choice | Why |
|---|---|---|
| Source of the constants | NIST Standard Reference Database 46 (free, open licence) | it has nearly all acids at zero ionic strength, with heats. The IUPAC list forbids commercial use: only used to compare |
| NIST warns that its tables were typed over by others | each constant is checked with its own heat and entropy | all agree within 0.06 in pK. One slip found: the heats of glycolic acid at 10 and 40 °C have the wrong sign; not used |
| FDCA | 2-furoic acid, changed as terephthalic acid differs from benzoic acid | no measured value with its conditions was found. Quoted values: 2.1 and 3.4 in one article, 2.3 to 3.5 in a thesis |
| Names of the ions | `p-C6H4(COO)2-2` for terephthalate, `o-` for phthalate, `trans-` for fumarate | the three phthalic acids have the same formula; so have fumaric and maleic acid |
| How far an estimate is used | tested to 2 mol/kg (one charge) or 1 mol/kg (two charges); a warning above, refused above 1.5 times that | beyond it the test says nothing |
| Salts of long-chain acids | none, no estimate either | soaps form micelles; see the table of docs/models/electrolytes.md |
| H+ with the ion of a weak acid | not named as a missing pair | they bind each other |

## How it was checked

| Check | Result |
|---|---|
| Certified pH of the phthalate buffer (NIST SRM 185i), 5 to 50 °C, nothing fitted to it | 0.016 to 0.020 too low; without the estimated pairs 0.024 to 0.028 |
| Certified and measured phosphate buffers (NIST), nothing fitted to them | within 0.011 in pH; before 0.062 |
| Two phosphate solutions with caustic, pH 11.6 to 11.8 | 0.002 to 0.024 too low; before 0.05 to 0.08. Without numbers for PO4-3 they were up to 0.10 too low, so PO4-3 takes those of trisodium citrate, as an estimate |
| Constants measured at other temperatures and not used (formic, propionic, salicylic, phthalic acid, aniline, MDEA) | within 0.03 in pK |
| Measured sets not fitted: potassium acetate; trisodium citrate, second laboratory | water activity within 0.01 % and 0.05 % |
| Sodium formate, vapour pressures of another laboratory | φ 2.7 % on average; water activity 0.11 % |
| The pH program of step E3 with these data | works; three of its tests assumed that these ions have no numbers and were adapted: PHREEQC is compared without them, "no numbers" is tested on sulfite, and the limits for the phosphate buffers are five times tighter |

## Measured sets not used

| Set | Why |
|---|---|
| Mean activity coefficients of Na2HCit, doi 10.1016/j.jct.2014.06.007 | at 0.017 mol/kg 0.55 at 25 °C but 0.68 at 35 °C: no real solution does that |
| Vapour pressures of potassium formate, doi 10.1021/acs.jced.8b01078 | uncertain by 10 to 20 % |
| Lactate numbers in U.S. waste reports (OSTI 1891050) | φ 0.85 at 1 mol/kg, far below acetate, while choline lactate acts like choline acetate |

## What is not good yet

- All salts here are known at 25 °C only: a warning above 35 °C.
- The heats of terephthalic, FDCA, glucaric, itaconic, 3-hydroxypropionic and levulinic acid are taken from similar acids or strong salt solutions.
- No mixing terms (acetate with chloride, for example): taken as zero, with the usual warning.
- Pyridine and aniline salts: tested on ions without a ring only. MDEA, MEA and DEA have numbers with chloride only.
- H2S and hydrogen peroxide have their constant, but no numbers for the salts.

## 2-furoic, phthalic and isophthalic acid as full components: what is missing

`gap_report.py --new`, 2026-12-29. For a later task.

| Acid | There is | Missing |
|---|---|---|
| Phthalic | ChemSep has every property; melting data in the WebBook | nothing |
| 2-furoic | boiling and melting point, heat of fusion (WebBook); vapour pressure and heat of vaporization (ThermoML Archive) | density, heat capacities, viscosity, conductivity, surface tension |
| Isophthalic | one melting temperature | everything else |

## To check against the source

| What | Values | Where |
|---|---|---|
| Sodium formate | at 1 and 3 mol/kg: φ 0.935, 1.003; γ 0.661, 0.678 | [Hamer and Wu 1972](https://srd.nist.gov/jpcrdreprint/1.3253108.pdf), Table 61, PDF page 43 |
| Sodium propionate | at 1 and 3 mol/kg: φ 1.034, 1.254; γ 0.808, 1.160 | the same, Table 68, PDF page 46 |
| Sodium hydrogen succinate | at 1 and 5 mol/kg: φ 0.878, 0.958; γ 0.578, 0.532 | the same, Table 77, PDF page 49 |
| Phosphates | at 1 mol/kg: NaH2PO4 φ 0.778, γ 0.467; KH2PO4 0.737, 0.422; Na2HPO4 0.5955, 0.1911 | Hamer and Wu, Tables 24 and 35, PDF pages 26 and 31; [Goldberg 1981](https://srd.nist.gov/jpcrdreprint/1.555646.pdf), PDF page 39 |
| Disodium fumarate (hard to read) | at 0.5, 1 and 2 mol/kg: φ 0.8107, 0.8687, 0.9948; γ 0.3354, 0.3171, 0.3414 | [Goldberg 1981](https://srd.nist.gov/jpcrdreprint/1.555646.pdf), page 711, PDF page 42 |
| Disodium maleate | at 1 mol/kg: φ 0.7469, γ 0.2293 | the same, page 713, PDF page 44 |
| Phthalic acid | 2.950 / -2.70 / -91; 5.408 / -2.17 / -295 | [Goldberg et al. 2002](https://srd.nist.gov/jpcrdreprint/1.1416902.pdf), PDF page 131 |
| Sodium benzoate | 0.177 and 0.34 | [abstract](https://doi.org/10.4152/pea.200101073) |
| pH of the phthalate buffer | 4.005 at 25 °C, 4.058 at 50 °C | [NIST 185i](https://tsapps.nist.gov/srmext/certificates/185i.pdf), Table 1 |

All transcribed values: `validation/data/electrolytes/organic_*.json`. Rebuild and test: `python validation/python/organic_ions.py`.

## For the maintainer to decide

1. **Download two free papers** that refuse programs (numbers 12 and 13 of [TO_DOWNLOAD.md](../missing-properties/TO_DOWNLOAD.md)). Recommended: number 13 first. Its freezing points of disodium terephthalate would replace the weakest
   estimate that matters by a measurement.
2. **May the FDCA constants stay as an estimate (2.54 and 3.44, ± 0.3)?** Recommended: yes, until a measurement is found; the pH of an FDCA solution is then uncertain by about 0.2.
