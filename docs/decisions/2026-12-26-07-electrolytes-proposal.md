# 2026-12-26-07: Proposal 0035, electrolytes and the reactions of ions (M5, for 0.8)

## The request

The maintainer, 2026-12-26: "Besides what we wanted to do from 0.7 to 0.8 I want also the electrolytes thermodynamics. And
for reactions." It moves M5 from phase P7 (0.9) to 0.8. A proposal only; no engine code.

**How it was read:** one electrolyte model for phase equilibrium and for reactions: dissociation, acids and bases, pH, CO2
and H2S with amines or caustic, neutralisation, precipitation, in the flash, the reactors and the columns. The maintainer
should correct this if it was meant otherwise.

## What was done

- [Proposal 0035](../../proposals/0035-electrolytes-and-ionic-reactions.md): uses, models, open data with their rights,
  reactions, what the user sees, the engine, other simulators, steps E1 to E13 with a cut line, dangers.
- `validation/python/reference_electrolytes.py`: the feasibility calculation, kept as an independent reference. It is not
  used by the engine and writes no file.

**Added on the coordinator's message of the same day** (the maintainer also wants a general electrochemical cell block in
0.8; another worker writes it): Na2SO4, NaOH, KOH, H2SO4 and water's dissociation among the first systems, with formation
data, and a short section on what the model must offer such a cell. The cell itself is not designed.

## What was searched

| Where | Result |
|---|---|
| PHREEQC 3.8.6 (USGS): 19 database files and the notice | `pitzer.dat` usable with its notice; the other files come from other institutions |
| NIST reprints and the NBS tables of 1982 | activity, osmotic, dissociation and formation data: usable; the NBS tables are scanned pictures |
| NIST ThermoML Archive, whole bulk file (11,921 records) | amines with CO2 well covered; H2S + NH3 + water: nothing |
| OSTI, HAL, universities of Groningen, Twente and Delft | electrolyte NRTL for MEA, acids to 16 mol/kg, H2S with MDEA, kinetics |
| IDAES 2.14.0, thermo and chemicals (PyPI), Reaktoro (package metadata only) | read; IDAES's MEA constants have no printed origin |
| Sites that refuse automated access: OGST, MDPI, ScienceDirect, eScholarship, UT Austin, Hindawi, AIDIC, Murdoch, MATEC, Wiley, De Gruyter | not worked around; eight papers to download by hand are in section 3 of the proposal |

**The main finding:** Pitzer with free parameters gives NaCl within 0.5 % (0.1 to 6 mol/kg, 25 °C). A model with two
constants gives the CO2 pressure over 30 wt% MEA within 13 % on average; a published electrolyte NRTL set, 29 %.

## Questions for the maintainer

> **Accepted by the maintainer on 2026-12-26 and 2026-12-27, with changes:**
>
> | Question | Answer |
> |---|---|
> | 1, 5, 6, 7 | as recommended |
> | 2, which model first | **both in 0.8:** Pitzer and electrolyte NRTL (step E11, now above the cut line), on one shared ion solver |
> | 3 and 4, what comes first | **salts, acids and caustic first; amines last,** and dropped first if time runs short |
> | 8, papers | no downloads now |
>
> The work starts after the cost work, at the same time as heat integration (proposal 0031). Order for 0.8: [2026-12-27-02](2026-12-27-02-cost-last-changes.md).

| # | Question | Recommendation |
|---|---|---|
| 1 | Is the reading of "and for reactions" right? | yes, as above |
| 2 | Which model first? | Pitzer and the simple amine model; electrolyte NRTL second, after 0.8 |
| 3 | What belongs to 0.8? | E1 to E10; if time runs short, drop E8 (crystals of salts), then E9 with E6 (amines) |
| 4 | Which plant matters most to you: amine treating, caustic and neutralisation, or salts? | amine treating. Your answer may reverse the order of dropping |
| 5 | Apparent components in streams (NaCl, MEA), ions on request? | yes |
| 6 | May these 12 components be added (AGENTS.md rule 8)? NaCl, KCl, NaOH, KOH, HCl, H2SO4, HNO3, Na2SO4, Na2CO3, NaHCO3, CaCl2, (NH4)2SO4 | yes |
| 7 | May the USGS parameters be shipped with their notice in LICENSES.md? | yes |
| 8 | Will you download the papers of section 3? Numbers 1 and 2 are the most useful (H2S with amines; sour water) | 1 and 2 first; none blocks E1 to E5 |

## To check against the source

- NaCl at 1 and 6 mol/kg: γ 0.657 and 0.986, φ 0.936 and 1.270 (Hamer and Wu 1972, Table 16; PDF page 22 of
  https://srd.nist.gov/jpcrdreprint/1.3253108.pdf).
- NaCl at 100 °C and 6 mol/kg: γ 0.868 (Pitzer, Peiper and Busey 1984, Table A-8; PDF page 54 of
  https://srd.nist.gov/jpcrdreprint/1.555709.pdf).
- CO2 over MEA: 0.465 kPa at 40 °C, 7 mol/kg MEA, 3.024 mol/kg CO2 (Dugas and Rochelle 2011, ThermoML record je101234t).
- Formation data of Na+, K+, OH-, SO4 2-, HSO4- and water (proposal, section "What an electrochemical cell needs")
  against the NBS tables, pages 2-38, 2-57, 2-299 and 2-328 (PDF pages 46, 65, 307 and 336 of
  https://srd.nist.gov/JPCRD/jpcrdS2Vol11.pdf).

## Lines proposed for other files (not edited here)

- **ROADMAP.md**, row M5: "**Electrolytes** (proposal 0035): Pitzer and a simple amine model first, electrolyte NRTL
  second | ... | **Proposed for 0.8** (the maintainer, 2026-12-26)". Row A13: add "ions and pH: proposal 0035". Phase P7:
  take electrolytes out. Phase P5 or P6 (v0.8), and the checklist of v0.8: "[ ] Electrolytes and the reactions of ions
  (M5, proposal 0035), steps E1 to E10".
- **docs/DECISIONS.md**, open items: "**Electrolytes (M5, proposal 0035)**: proposed 2026-12-26, eight questions in
  docs/decisions/2026-12-26-07-electrolytes-proposal.md. Sour water and amines stay refused until steps E9 and E12."
- **docs/HANDOVER.md**, "0.7 → 0.8": add "electrolytes and the reactions of ions (proposal 0035)".
- **docs/README.md**, where the reference scripts are listed, if they are: `validation/python/reference_electrolytes.py`.
