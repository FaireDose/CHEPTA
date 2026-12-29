# 2026-12-29-06: Ions at equilibrium and the pH (proposal 0035, step E3)

Branch `claude/electrolytes-ph`. It follows [2026-12-29-03](2026-12-29-03-ions-and-pitzer.md) (ions and Pitzer's model).

## In short

- **CHEPTA now finds the pH** and the ions that are really there, from what you put into the water: salts, acids, bases, CO2, NH3, SO2.
- **Two calculations you can use at once:** the pH of a solution and a titration curve. In a page, as a request, on the command line (`chepta ph NaOH=1 CO2=0.5`) and for assistants. No screen yet.
- **The solver is right:** the same pH as PHREEQC within 0.0002 for 31 solutions.
- **The pH is good for carbonate, sulfate and strong acids and bases.** For phosphate it is 0.05 to 0.08 too low, because ion pairs are missing. The answer says so.

## How good it is

| Solution, 25 °C | CHEPTA | PHREEQC, its own numbers | Measured |
|---|---|---|---|
| Acetic acid 0.1 mol/kg | 2.88 | 2.88 | – |
| 1 mol/kg NaOH with 0.5 mol CO2 | 11.52 | 11.50 | – |
| 1 mol/kg NaOH with 1.0 mol CO2 | 7.82 | 7.73 | – |
| H2SO4 1 mol/kg | 0.03 | 0.03 | – |
| NH3 1 with HCl 0.5 mol/kg | 9.43 | 9.43 | – |
| Citric, acetic and phosphoric acid with NaOH | 4.49 | 4.49 | – |
| Carbonate buffer (NIST) | 10.000 | 9.919 | 10.014 |
| Phosphate buffer, equal amounts (NIST) | 6.809 | – | 6.864 |
| Phosphate with HCl | 2.273 | – | 2.270 |

- PHREEQC here uses the same convention for a single ion as CHEPTA, and the same constants for the weak acids its file does not have. As shipped it uses another convention and gives 11.57 and 7.70 for the
  two caustic solutions: those are the 11.6 and 7.7 of the proposal. The 9.919 is the Survey's numbers in CHEPTA's own equations.
- The carbonate buffer was not fitted. It supports the NaHCO3 numbers chosen in the last step.

**Speed:** 0.04 to 0.2 ms per call with all derivatives, for 6 to 13 species, starting from the last answer.

## Decided while building

| Point | Choice | Why |
|---|---|---|
| Amounts | per kg of the water **put in**; the water the reactions make or use is counted | 1 mol of acid with 1 mol of base makes 18 g of water, 2 % of the strength |
| Salts beyond the 12 | a formula of two known ions is read (`KH2PO4`) | needed for every buffer |
| Water's own dissociation | cannot be switched off | without it there is no pH |
| Pairs of ions without numbers | a new warning, with the size of the error seen in measured buffers | the rule of the last step is silent when both ions are below 0.1 mol/kg |
| Single ion | Pitzer's own convention, not scaled | only then do neutral combinations and the pH fit together |
| Pitzer's code | the same term is calculated once in place of several times | up to 3 times faster, the same digits |

## Measured buffers

| Source | Used | How |
|---|---|---|
| NIST certificates 186g (phosphate) and 191d (carbonate) | yes | free |
| Bates 1962, Bates and others 1942 (NBS) | yes, phosphate only | free NIST copies |
| IUPAC recommendations 2002, "Measurement of pH" | no | the site refused automated access (403); not worked around |
| Phthalate, tartrate, borax, oxalate, malonate buffers | not yet | the acids are not in CHEPTA. Phthalate comes with the next acids |

## News from the maintainer, 2026-12-29 (a later worker does them)

1. **All acids and bases among CHEPTA's own chemicals become electrolytes too:** terephthalic, 2,5-furandicarboxylic (FDCA), adipic, benzoic, salicylic, formic, propionic, acrylic, lactic, malic, fumaric, itaconic,
   glycolic, levulinic, 3-hydroxypropionic, glucaric, muconic, diphenolic, oleic, palmitic and stearic acid; phenol, pyridine, aniline, MDEA. New: furoic and phthalic acid.
   *Prepared:* a weak acid is one line of data with its dissociation; no code.
2. **A salt without measured activities may take the Pitzer numbers of a similar measured salt, clearly marked "estimate".**
   *Prepared:* an answer carries the tiers of its pairs and a warning that names the estimated ones. No such pair was added.
3. **"Every unit should have its own property method",** as the column has today: at its border the flows, the pressure and the enthalpy are kept. Without a choice a unit uses the flowsheet's method.
   (Received through the coordinator.) It is built as its own pull request, before E4. *For E4:* a salt section with Pitzer may stand beside units with NRTL or PR in one flowsheet; a method
   that has no numbers for a salt refuses a stream that carries it.

## What is not good yet

- **Weak acids above 0.1 mol/kg with sodium or potassium are refused**, except carbonate and sulfate: no ion pairs. Point 2 above opens this.
- The constants of the weak acids are known from 0 to 60 °C; above that there is a warning.
- Beyond about 5 mol/kg the ion model has a second, false solution. The program's own start did not end there; a restart from a far state can.
- **Solids are not looked for yet** (step E7): with calcium and carbonate, or above the solubility of a salt, the pH is that of a solution in which nothing falls out. Every answer says so.

## To check against the source

| What | Values | Where |
|---|---|---|
| Phosphate buffers | 6.8640 and 7.4157 at 25 °C | [NIST 186g](https://tsapps.nist.gov/srmext/certificates/186g.pdf), Tables 1 and 2 |
| Carbonate buffer | 10.014 at 25 °C, 10.179 at 10 °C | [NIST 191d](https://tsapps.nist.gov/srmext/certificates/191D.pdf), Table 1 |
| Acidity function of the phosphate buffers | 6.974 and 7.523 at 25 °C | [Bates 1962](https://nvlpubs.nist.gov/nistpubs/jres/66A/jresv66An2p179_A1b.pdf), Table 2, columns D and E, page 181 |
| Phosphate mixtures | solutions 1, 2, 9, 10, 11, 16, 17 | [Bates 1942](https://nvlpubs.nist.gov/nistpubs/jres/29/jresv29n3p183_A1b.pdf), Table 1, page 184 |

All transcribed values: `validation/data/electrolytes/buffers_ph.json`. Rebuild and compare: `python validation/python/reference_ph.py`.

**To decide:** nothing.
