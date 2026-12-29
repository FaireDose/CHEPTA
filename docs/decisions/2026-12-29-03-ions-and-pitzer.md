# 2026-12-29-03: Ions in water and Pitzer's model (proposal 0035, steps E1 and E2)

Branch `claude/electrolytes-ions-pitzer`. The first step of the electrolytes accepted on 2026-12-26 and 2026-12-27.

## In short

- **CHEPTA now knows ions in water** and how strongly each one acts in a real solution, alone or mixed, for 15 ions.
- **No flash, stream or screen uses it yet.** That is step E4. The pH is step E3.
- **NaCl is within 0.7 % from 0 to 100 °C.** 15 of 28 salts meet the goal of 1 % up to 4 mol/kg at 25 °C; three miss it by a hair; ten miss it, mostly by 2 to 3 % (LiOH by 6 %).
- **Nobody can pick a salt by mistake.** Typing NaCl, caustic soda or a CAS number as a component gives a message that says why not yet.

## What was built

| Part | What |
|---|---|
| Ions | 15 ions, dissolved CO2 and NH3, with formation data; 25 more species of weak acids and amines, with their dissociation |
| Dissociation | 21 constants with temperature, water included |
| Salts | the 12 accepted ones, prepared: ions, crystal (or gas, liquid) formation data |
| Reactions | charge is checked beside the elements; a reaction with ions is refused in reactors until E7 |
| Pitzer | activity of each ion and of water, with exact derivatives by temperature and composition |
| Limits | those of section 9 of the proposal |

How good it is for each salt, what it refuses, and how the next steps use it: [docs/models/electrolytes.md](../models/electrolytes.md).

## Decided while building

| Point | Choice | Why |
|---|---|---|
| Do the 12 salts enter the component list now? | **No, in step E4** | in the list, every screen would offer them, and nothing could calculate them |
| NaHCO3 | the Survey's numbers of 1988, not those of its newest file | the newest ones give φ 5.8 % too low at 1 mol/kg; the older ones 0.2 % |
| Nitrate, NO3- | -207.36 and -111.25 kJ/mol, from the row of HNO3 | the ion's own row prints -205.0 and -108.74. Four other rows and CODATA contradict it |
| Second step of sulfuric acid | Goldberg's constant | the Survey's file has the same value at 25 °C but a heat of -16 kJ/mol; Goldberg gives -22.4 and the NBS tables -21.9 |
| (NH4)2SO4 | fitted to six values quoted in a U.S. government report | the original article is not free |
| Ions left out | barium, strontium, manganese, iron, borate, silica | no use planned |

**Measured sets not used, because they contradict pure water or themselves:**

| Set | Why |
|---|---|
| doi 10.1021/je500623w | solutions with a higher vapour pressure than pure water |
| doi 10.1016/j.fluid.2008.02.014 | KCl at 1.5 mol/kg boiling 6 K above water |
| doi 10.1016/j.jct.2016.02.026 | its own NaCl is 2 % off in water activity |

## How it was checked

| Check | Result |
|---|---|
| PHREEQC 3.8.6, ten mixtures, 25 to 100 °C | the same within 0.0003 in ln γ |
| A second program in Python, written from the equations | the same within 0.00005 |
| Measured sets that were not fitted | NH4Cl 0.5 %, NH4Cl + NH4NO3 mixed 1.6 %, KNO3 1.1 %, NaNO3 1.0 % in φ |
| Transcription of the tables | φ and γ of one salt must fit each other; all do |
| The cell example of the proposal | 118.9, 152.2 and 164.4 kJ/mol again |

## What is not good yet

- The ammonium and nitrate pairs are known at 25 °C only. Above 35 °C there is a warning. The same holds for KOH and H2SO4.
- Na2SO4 is 3 % off at 4 mol/kg, and 4 to 6 % in φ from 35 to 100 °C (0.2 % in water activity).
- Ca+2 with nitrate, and ammonium with carbonate or hydrogen sulfate, have no numbers: refused.
- The large sources for temperature exist: the U.S. report "In-Drift Precipitates/Salts Model" (OSTI 828239) names the articles for nitrates and ammonium from 0 to 100 °C and above.

`make_sources.py` runs again: it no longer reads the cost records, whose sources have their own list.

## Question for the maintainer

| # | Question | Recommendation |
|---|---|---|
| 1 | KOH, Na2SO4 and K2SO4 miss the goal (3 to 4 % in γ). Keep the Survey's numbers, or refit these three to the tables? | **Keep them:** the Survey's mixing terms were fitted together with these numbers, so a refit helps the pure salt and may harm mixtures |

## To check against the source

| What | Values | Where |
|---|---|---|
| Nitrate | NO3-: -205.0; HNO3 (ai): -207.36 | [NBS tables](https://srd.nist.gov/JPCRD/jpcrdS2Vol11.pdf), PDF pages 72 and 73 |
| Ions | Na+ -240.12 / -261.905; Ca+2 -542.83 / -553.58; Mg+2 -466.85 / -454.8; NH4+ -132.51 / -79.31; CO3-2 -677.14 / -527.81 | the same, PDF pages 307, 275, 268, 73, 91 |
| Crystals | NaCl -411.153; Na2SO4 -1387.08; Na2CO3 -1130.68; CaCl2 -795.8; (NH4)2SO4 -1180.85 | the same, PDF pages 309, 314, 321, 275, 79 |
| Dissociation | ammonia 9.245 / 51.95 / 8; carbonate 6.351 / 9.15 / -371; sulfate 1.987 / -22.4 / -258 | [Goldberg et al. 2002](https://srd.nist.gov/jpcrdreprint/1.1416902.pdf), PDF pages 130 and 131 |
| (NH4)2SO4 | φ at 1, 3, 6 mol/kg: 0.6420, 0.6382, 0.7138 | [OSTI 828239](https://www.osti.gov/servlets/purl/828239), Table I-22 |
| NH4NO3 | at 6 mol/kg: φ 0.672, γ 0.280 | [Hamer and Wu 1972](https://srd.nist.gov/jpcrdreprint/1.3253108.pdf), Table 57, PDF page 41 |
| NaCl at 100 °C, 6 mol/kg | γ 0.868, φ 1.211 | [Pitzer et al. 1984](https://srd.nist.gov/jpcrdreprint/1.555709.pdf), PDF pages 54 and 60 |

All transcribed values: `validation/data/electrolytes/`.
