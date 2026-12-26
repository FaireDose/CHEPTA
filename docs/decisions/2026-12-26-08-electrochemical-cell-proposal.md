# 2026-12-26-08: the electrochemical cell, proposal and worked examples

Branch `claude/proposal-electrochemical-cell`. New: [proposal 0036](../../proposals/0036-electrochemical-cell.md), `validation/python/electrochemical_cell.py`,
`validation/data/electrochemistry/`, `test/electrochemical-cell-data.test.js`. **No engine code.** Nothing is decided yet.

## The request

The maintainer, 2026-12-26: "Plus an electrolyzer model as a unit. With this the purpose is to calculate some theoretical electricity based on some theory
and knowledge about common membranes used", and "I mean for all processes ... If I want to see how much electricity is needed for example for dissociating
back Na2SO4 into the base and acid. It is not only for hydrogen production".

## In short

| Process | Minimum | Our realistic value | Published | Difference |
|---|---|---|---|---|
| Water, PEM, 2 A/cm², 80 °C | 32.7 kWh/kg H2 | 48.4 | 51 | −7 % in voltage |
| Water, alkaline, 0.5 A/cm², 80 °C | 32.7 | 45.6 | 51 | −12 % in voltage |
| Water, alkaline, 35 measured points | – | – | – | −10 % on average, −14 % at worst |
| Na2SO4, bipolar membranes | 0.55 kWh/kg NaOH | 1.0 to 1.4 | 1.44 to 2.1; a small stack 4.4 to 5.6 | −13 to −80 % |
| Na2SO4, electrodes and membranes | 1.38 kWh/kg NaOH | 3.67 | 3.7 | 0 %, partly luck |
| NaCl to chlorine | 1650 kWh/t Cl2 | 2810 | 2280 to 2870 | not an independent test |
| Sodium succinate, bipolar membranes | 0.24 kWh/kg acid | 1.15 | 1.12 and 1.26 | luck: two errors cancel |

- The **minimum** can be calculated for all of them.
- The **realistic value** from open data alone is a first estimate for water, and **not usable for bipolar membrane stacks**.
- **One measured point** brings the alkaline curve within about 4 % at all other temperatures, pressures and currents. This was tried after the comparison.
- The coordinator's minima (0.83 V, 0.55 kWh/kg; 2.06 V, 1.4 kWh/kg) are right.

## Starting points that were given, checked

| Starting point | Result |
|---|---|
| US DOE: 1.9 V at 2.0 A/cm² (PEM) and at 0.5 A/cm² (alkaline), 51 and 55 kWh/kg | **confirmed** ("2022 status"; 51 includes 2.5 % hydrogen loss) |
| Membranes 2025, 15, 312: about 36 %, 4.7 to 6 kWh/kg NaOH | **confirmed**; the full range is 34 to 49 % and 4.4 to 5.6 at the highest feed strength, and up to 16.8 with a weak feed. Two of its tables disagree for the same test (5.21 and 4.72) |
| US 5,258,106: about 4 kWh/kg | that is its *earlier* art. Its own example gives **3.7** (4.3 to 4.5 V, 80 %) |
| Mine water study, S2213343725045336 | **not checked:** the site refuses automated access |
| Pilot study, S1944398625002383 | **not checked:** the same |

## What was searched

Europe PMC, OpenAlex, Zenodo, NIST reprints, USGS, US DOE and OSTI, Google Patents, the EU chlor-alkali document. ScienceDirect, ACS and Springer refused automated access and were
not worked around. Not found open: a PEM curve at 25 °C, an activation energy for the PEM anode, conductivities for the solutions in a bipolar stack, a measured sodium succinate stack newer
than the patent.

**Worth downloading by hand** (seven):

| Paper | What it would give |
|---|---|
| [S1944398625002383](https://www.sciencedirect.com/science/article/pii/S1944398625002383) (10.1016/j.dwt.2025.101222, open access) | a *pilot* stack for Na2SO4, the best missing piece |
| [S2213343725045336](https://www.sciencedirect.com/science/article/pii/S2213343725045336) | mine water, reported 77 to 93 % efficiency |
| [10.1016/j.jece.2026.121920](https://doi.org/10.1016/j.jece.2026.121920) (CC BY) | bipolar membranes for battery recycling effluent, with economics |
| [10.1016/j.desal.2024.117724](https://doi.org/10.1016/j.desal.2024.117724) (open access) | a pilot plant with model and cost |
| [10.1016/j.ijhydene.2022.07.085](https://doi.org/10.1016/j.ijhydene.2022.07.085) (CC BY) | parameters of many PEM and alkaline curves |
| [10.1016/j.seppur.2014.02.028](https://doi.org/10.1016/j.seppur.2014.02.028) (paywalled) | succinic acid with three stack types |
| [10.1007/s11696-021-01720-w](https://link.springer.com/article/10.1007/s11696-021-01720-w) (CC BY) | overview of organic acids with bipolar membranes |

## Questions for the maintainer

| # | Question | Recommendation |
|---|---|---|
| 1 | One block for all cells, with the type chosen in it? | **Yes.** The calculation is the same; four blocks would repeat it |
| 2 | When nothing is known, show only the minimum and ask for one point? | **Yes.** Published stacks for the same salt differ by nearly a factor of four |
| 3 | Before the electrolyte model: may Na2SO4, NaOH, H2SO4 and NaCl be simple dissolved components that do not evaporate, with a warning? | **Yes,** in the cell and simple blocks only; refused in columns and evaporators. The minimum is then off by −7 to +12 % |
| 4 | May the library hold a rule that is known to be 10 to 14 % low, with that number printed beside the result? | **Yes** for water electrolysis; **no** such rule for bipolar stacks |
| 5 | Cut line for 0.8: calculator, library, block for water and CO2, salts, form, cost line (C1 to C6)? | **Yes.** Real concentrations, leakage and CO2 cells with measured data come after |
| 6 | Start C1 (the calculator) now, before the electrolyte work? | **Yes.** It touches no file of proposal 0035 except one small table of ion values |

## What a person should check

1. `validation/data/electrochemistry/measured.json` against the sources: the 35 rows of [Processes 2024, Table 2](https://www.mdpi.com/2227-9717/12/12/2616); Table 5 of [Membranes 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11677961/); Table 3 of [Membranes 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8468557/); Table 9 of [US 5,143,834](https://patents.google.com/patent/US5143834A/en).
2. `settings.json`: the five ion values from USGS Bulletin 2131, and Table 1 of [Rodríguez and Amores](https://www.mdpi.com/2227-9717/8/12/1634). **My reading:** its ranges of exchange current (1.1 to 9.3 and 21.1 to 93.5 A/m²) belong to the ends of its temperature range, 30 and 70 °C. The paper does not say so in words.
3. The patent prints the membrane resistance as "6.2 Ω/cm2". It is read as 6.2 Ω cm².

## Honest limits

- The rule was frozen before the comparison (commit `d3154165`), but its author had already seen the measured tables. No parameter was adjusted.
- The PEM curve was read off a paywalled figure by others, who state ±7 mV; the pressure and the membrane are not stated there.
- `make_sources.py --check` stops on `main` with an error in a cost file (a Bechtel report). It was not touched here; the sources of this work stand in their own `sources.json` and in LICENSES.md.

## Lines proposed for other files (not edited here)

- **docs/DECISIONS.md**, open items: "Electrochemical cell (proposal 0036): questions 1 to 6 of decision 2026-12-26-08 wait for the maintainer; seven papers to download."
- **ROADMAP.md**, v0.8: "Electrochemical cell (proposal 0036): electricity, heat and area for water, salts and CO2; steps C1 to C6 in 0.8, C7 to C9 later."
- **ARCHITECTURE.md**, layer 4: "`src/electrochemistry/`: cell voltage, minimum electricity and heat (proposal 0036); used by the block `electrochemical-cell`, which has a heat *and* an electricity stream."
- **docs/README.md**, where the scripts or data are listed: "`validation/data/electrochemistry/`: published cell voltages and the worked examples of proposal 0036."
- **proposals/README.md**, index (left out here because proposal 0035's open pull request adds a line at the same place):
  `| 0036 | [The electrochemical cell: electricity for splitting water, salts and other compounds](0036-electrochemical-cell.md) | Proposed (2026-12-26); see docs/decisions/2026-12-26-08-electrochemical-cell-proposal.md |`
