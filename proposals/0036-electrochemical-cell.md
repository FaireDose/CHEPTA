# 0036: The electrochemical cell: electricity for splitting water, salts and other compounds

- **Status:** Draft, for the maintainer
- **Author(s):** CHEPTA maintainers (drafted with an AI assistant)
- **Discussion:** the pull request of this file; [decision 2026-12-26-08](../docs/decisions/2026-12-26-08-electrochemical-cell-proposal.md)
- **Roadmap item:** new unit for v0.8; uses the reactions layer (A13) and later the electrolytes (M5, proposal 0035, not merged when this was written)

## In short

- **One block, "Electrochemical cell", for every process,** not only hydrogen. You choose how the cell is built: electrodes
  in one solution, electrodes with one or two membranes, or a stack of bipolar membranes. The calculation is the same:

  > electricity = charge that the reaction needs (exact) × real cell voltage ÷ current efficiency

- **The minimum works for any reaction with formation data.** For water and CO2 CHEPTA has everything today. Salts need
  a few ion values from an open US Geological Survey table.
- **The realistic value was tested against published measurements, and the result is mixed:**

  | | Calculated only from open data on other cells | With one measured point of the cell |
  |---|---|---|
  | Water, PEM | 4 % low at 60 to 80 °C (7 % at worst), up to 16 % low at 30 °C | within 3 % at 60 to 80 °C, up to 10 % at 30 °C |
  | Water, alkaline (industrial size) | 10 % low (14 % at worst) | **34 other points within 4 %** |
  | Salt splitting with bipolar membranes | **useless as a prediction:** 13 to 80 % low | needs the voltage *and* the current efficiency of the stack |

- **So the recommendation is:** the block always shows the minimum; it gives a first estimate for water electrolysis; and it asks for
  **one point from the supplier or a paper** (current density, voltage, efficiency) for anything else. It never fills in a "typical" value.
- **Your Na2SO4 question.** Minimum 0.55 kWh/kg NaOH with bipolar membranes, 1.38 with electrodes. Published: 1.4 to 2.1 kWh/kg for
  good bipolar stacks (up to 5.6 in one small test), 3.7 for electrolysis.
- **The first useful step does not wait for the electrolyte model.**

## Problem

CHEPTA has no block that turns electricity into chemicals. A user cannot answer "how much electricity does this need?" for hydrogen,
for returning a salt to its acid and base, or for chlorine. The maintainer asked for it on 2026-12-26, "for all processes".

## 1. One table for the maintainer

All values are calculated by `validation/python/electrochemical_cell.py`; the published ones are in `validation/data/electrochemistry/`.

| Process | Minimum, 25 °C | Our realistic value | Published | Difference | What decides it |
|---|---|---|---|---|---|
| Water → H2, PEM, 80 °C, 2 A/cm² | 1.23 V, 32.7 kWh/kg H2 | 1.77 V, 48.4 | 1.9 V, 51 (US DOE status) | −7 % V | membrane and contact resistance, anode |
| Water → H2, alkaline, 80 °C, 0.5 A/cm² | the same | 1.67 V, 45.6 | 1.9 V, 51 (US DOE status) | −12 % V | bubbles, electrodes, contacts |
| Water → H2, solid oxide | 1.23 V as liquid; 0.98 V as steam at 800 °C | none calculated | 1.28 V, 34; whole system 47 with its heat (US DOE) | – | the steam is made with heat, not electricity |
| Na2SO4 → NaOH + H2SO4, bipolar membranes | 0.83 V, **0.55 kWh/kg NaOH** | 1.0 to 1.4 | **1.44 to 2.1** in two good stacks; 4.4 to 5.6 in a small one | −13 to −80 % | solution resistance, current efficiency (34 to 90 %) |
| The same with H2 and O2 at electrodes | 2.06 V, **1.38 kWh/kg NaOH** | 4.38 V, 3.67 | 4.3 to 4.5 V, **3.7** (patent example, 80 %) | 0 %, **partly luck**, section 5 | the anion membrane (1.9 V of the 4.4 V) |
| NaCl → Cl2 + NaOH + H2 | 2.19 V, 1650 kWh/t Cl2 | 3.53 V, 2810 at 5.9 kA/m² | 3.38 V; 2280 to 2870, median 2570 (33 plants) | +4 % V, not independent | current density, age of the membrane |
| Sodium succinate → succinic acid + NaOH, bipolar | 0.54 V, 0.24 kWh/kg acid | 1.15 | 1.12 and 1.26 (US patent) | +2 and −8 %, **luck** (section 5) | current efficiency, other acids present |
| CO2 → CO + O2 | 1.33 V, 2.55 kWh/kg CO | none: no measured cell read | 2.3 V, 90 %, 4.9: an *assumption* of a cost study | – | later case |
| CO2 + water → formic acid (pure liquid) + O2 | 1.40 V, 1.63 kWh/kg | none | none read | – | later case |

The coordinator's own numbers for sulfate (0.83 V and 0.55; 2.06 V and 1.4) are confirmed.

**Concentration matters less than one might think, but not nothing.** With measured activity coefficients at 25 °C the sulfate minimum changes from
0.83 to 0.77 V at 0.5 mol/kg H2SO4 and 1 mol/kg NaOH (−7 %). For the strong products of the electrolysis patent (9 mol/kg NaOH, 6.5 mol/kg
H2SO4) it rises from 2.06 to 2.30 V (+12 %). For NaCl with 32 % NaOH it rises from 2.19 to 2.37 V; the EU document prints 2.35 V.

## 2. The three levels, always printed with the result

| Level | When | What you see |
|---|---|---|
| **A. Theoretical minimum** | every reaction whose species have formation data | voltage and kWh/kg below which nobody can go; always shown |
| **B. Realistic** | (1) your own voltage, or one measured point, and your efficiency; or (2) a named cell from the library | the value, its basis ("one point from you", "rule tested to −14 %"), the parts of the voltage |
| **C. No data** | nothing given and no library cell | only the minimum, with "no realistic value: give one point (current density, voltage, current efficiency)" |

## 3. One block, four ways to build the cell

```
 1 GAS CELL                 2 DIVIDED CELL                       3 BIPOLAR STACK                        4 PLAIN ELECTRODIALYSIS (later)
 (water, CO2)               (NaCl; Na2SO4 with electrodes)       (Na2SO4, NaCl, organic salts)          (moves salt, no reaction)

 anode | sep. | cathode     anode | AEM | salt | CEM | cathode   anode [ BPM| acid |AEM| salt |CEM| base ]n cathode    [ CEM| salt out |AEM| brine ]n
  O2   | H+ or|   H2         O2   |     |      |     |   H2            \________ repeated 10-200 x ________/
       | OH-  |             +acid |<-SO4|      |Na+->|  +NaOH      BPM: water -> H+ (acid side) + OH- (base side)
```

`AEM` lets negative ions through, `CEM` positive ions, `BPM` is a bipolar membrane in which water splits. In 1 and 2 every cell makes gas.
In 3 the gas forms only at the two ends, shared by all cell pairs; that is why the voltage per pair is so much lower.

**You enter:** the reaction (from the Reactions list); the type of cell; conversion of a key reactant, or the current; temperature and pressure;
and for level B a library cell or your own point. **You get:** electricity (kW, kWh/kg), voltage and its parts, current, efficiency, area,
water used and carried through the membrane, heat to remove, and the outlets.

```json
{ "type": "electrochemical-cell",
  "spec": { "reaction": "sulfate-splitting", "electrons": 2, "cell": "bipolar-stack",
            "key": "sodium-sulfate", "conversion": 0.75, "T_K": 313.15, "P_kPa": 101.325,
            "performance": { "from": "point", "i_A_m2": 400, "V": 2.5, "current_efficiency": 0.80, "source": "supplier quote" },
            "side": { "sodium-hydroxide": "cathode", "sulfuric-acid": "anode" },
            "water_carried_mol_per_F": 0, "leakage": {} } }
```

`performance.from`: `"point"`, `"library"` (with `cell_id`) or `"none"` (level C). Outlets: `anode`, `cathode` and, for types 2 and 3, `salt`.

**Worked block** (type 3, 1000 kg/h Na2SO4 fully converted, the point above from [Membranes 2021, 11, 718](https://pmc.ncbi.nlm.nih.gov/articles/PMC8468557/), Table 3):

| NaOH | H2SO4 | Water split | Minimum | **Electricity** | Into the reaction | Heat to remove | Cell-pair area |
|---|---|---|---|---|---|---|---|
| 563 kg/h | 691 kg/h | 254 kg/h | 312 kW | **1179 kW** | 218 kW | 961 kW | 1179 m² |

## 4. The theory, part by part

| Part | Rule | Open source | Can it be predicted? |
|---|---|---|---|
| Charge | n F per mol | exact | yes |
| Reversible voltage | E = ΔG/(nF), at T, P and activities (Nernst) | formation data: [USGS Bulletin 2131](https://pubs.usgs.gov/bul/2131/report.pdf); water: eq. (9) of [Rodríguez and Amores 2020](https://www.mdpi.com/2227-9717/8/12/1634) | yes. CHEPTA's own records give water within 1 mV at 25 and 80 °C |
| Heat | heat = nF (V − ΔH/nF). ΔH/nF is the "thermoneutral" voltage: 1.48 V for water, only 0.58 V for water split in a bipolar membrane | the same | yes |
| Electrodes | Tafel: loss = b log(i/i₀) | PEM: [Taie 2020](https://www.osti.gov/servlets/purl/1827322), [Weiss 2019](https://iopscience.iop.org/article/10.1149/2.0421908jes/pdf); nickel in KOH: Rodríguez and Amores, Table 1 | first estimate; depends on the coating |
| Membrane | i × area resistance; with temperature: factor exp(1268 (1/303 − 1/T)) for Nafion; KOH conductivity × porosity/tortuosity for a diaphragm | [Majumdar 2023](https://escholarship.org/uc/item/0bq730xs), eq. (7); Rodríguez and Amores, eqs. (6), (7) | yes for these two |
| Bipolar membrane | maker's voltage, 1.2 V ([Membranes 2023, 13, 197](https://pmc.ncbi.nlm.nih.gov/articles/PMC9961052/), Table 1); 1.2 to 2.2 V for an older type ([Membranes 2021, 11, 152](https://pmc.ncbi.nlm.nih.gov/articles/PMC7927085/), Table 2) | as named | the membrane yes, **the stack no** |
| Solutions between membranes | thickness ÷ conductivity | needs conductivity of mixed salt, acid and base | **no**: this is what breaks the bipolar prediction |
| Gas bubbles | open rules exist ([Energies 2022, 15, 3452](https://www.mdpi.com/1996-1073/15/9/3452), eq. 34) but need bubble coverage | as named | left out |
| Current efficiency | – | – | **must be given.** Below 95 % it is mostly leakage of H⁺ and OH⁻ and falls as products get stronger: from above 85 % to 55 % (acid) and 70 % (base) in one stack (Membranes 2021, 11, 718, Figure 7) |

## 5. The proof: calculated beside measured

**How it was done.** The rule, its settings and the limits (5 % = "design", 15 % = "first estimate") were committed before the first comparison
(commit `d3154165`, `settings.json`). It was not a blind test: the measured tables had been seen during the search. But no parameter comes from, or was
adjusted to, the curve it is compared with. One exception is marked below.

**PEM water electrolysis** against 128 measured points, 0.013 to 1.5 A/cm² (García-Valverde et al. 2012, read off the paywalled figure by the authors of a
[CC BY dataset](https://zenodo.org/records/22112171); membrane and pressure are not stated there, 1 bar assumed):

| | 30 °C | 40 °C | 50 °C | 60 °C | 70 °C | 80 °C |
|---|---|---|---|---|---|---|
| Rule, mean / worst | −9 / −16 % | −7 / −13 % | −8 / −14 % | −4 / −7 % | −4 / −7 % | −4 / −7 % |
| With an ordinary anode (60 mV per decade) | −7 / −13 % | −5 / −10 % | −6 / −11 % | −2 / −4 % | −2 / −4 % | −2 / −4 % |

The rule rests on an excellent laboratory cell, so it comes out low. Below 60 °C it lacks an open value for how the anode slows down with temperature.
At 25 °C there is no open curve; 30 °C is the nearest.

**Alkaline water electrolysis** against all 35 measured points of a 50 kW cell stack with industrial-size plates (1.8 m), 1000 to 3000 A/m², 45 to 85 °C, 7 to 12 bar
([Processes 2024, 12, 2616](https://www.mdpi.com/2227-9717/12/12/2616), Table 2): **−10 % on average, −14 % at worst.** Every point is low, as
expected: bubbles, contacts and electrode resistance are not in the rule. The source does not name the electrode coating or the diaphragm.

**One measured point repairs it** (tried *after* the comparison, so an indication, not a proof). The point at 75 °C, 7 bar, 3000 A/m² gives one extra
resistance (0.85 Ω cm²). With it the other 34 points, at other temperatures, pressures and currents, are within 4.1 %. This is why the form asks for one point.

**A real plant of 3 MW** (added 2026-12-30; [Sakas and others 2022](https://doi.org/10.1016/j.ijhydene.2021.11.126), CC BY; 326 cells of 1.84 m, 25 % KOH, 70 °C, 16 bar, 1718 A/m²), which nothing here was adjusted to:

| | Voltage per cell | Against the plant |
|---|---|---|
| The plant (2757 kW at 9135 A, calculated from the paper's text) | 1.85 V | |
| The rule alone | 1.65 V | −11 % |
| The rule with the one point of the *other*, 50 kW stack | 1.79 V | **−3 %** |

- **Electricity:** 48 kg/h of hydrogen, so **57 kWh/kg**. Of the power 20 % is lost to the overvoltages and 11 % to currents that pass beside the cells; the hydrogen carries 68.5 % (higher heating value).
- **Current efficiency 86 %,** far below the 97.5 to 100 % one may expect: in a long stack with common lye channels the side currents count. The form should not offer 100 % as the usual value for alkaline cells.
- The figures of the paper (mass flows, heat flows) are not read yet: the copy had damaged pictures.

**Na2SO4 with bipolar membranes.** Rule M adds up the membranes; rule S uses the total resistance of another laboratory's stack
([Membranes 2024, 14, 262](https://pmc.ncbi.nlm.nih.gov/articles/PMC11677961/), 13.5 Ω cm²) and its efficiency, 88.9 %:

| Published stack | Measured V per pair | Rule M | Rule S | Measured kWh/kg NaOH | Rule S |
|---|---|---|---|---|---|
| Suez membranes, 400 A/m², 40 °C (design case of the authors) | 2.5 | 1.39 | 1.37 | 2.09 | 1.03 (−51 %) |
| The same at 500 A/m², 41 °C | 2.6 | 1.44 | 1.50 | not printed | 1.13 |
| Neosepta, 800 A/m², 0.2 mol/L products | 2.23 | 1.58 | 1.91 | 1.67 | 1.44 (−14 %) |
| Neosepta, other anion membrane, 0.5 mol/L | 2.20 | 1.58 | 1.91 | 1.66 | 1.44 (−13 %) |
| Two compartments, 250 A/m² ([Membranes 2025, 15, 312](https://pmc.ncbi.nlm.nih.gov/articles/PMC12565748/)) | 3.2, calculated back | 1.25 | 1.17 | 4.39 | 0.88 (−80 %) |
| The same at 450 A/m² | 2.6, calculated back | 1.29 | 1.44 | 4.72 | 1.08 (−77 %) |

Rows 3 and 4 come from the laboratory that rule S was taken from, so they are the easy ones. The stacks' apparent resistances run from 17 to 96 Ω cm². No single number fits.
The last source is not consistent in itself: its voltage would fall as the current rises, and it prints 5.21 and 4.72 kWh/kg for the same test (Tables 3 and 4).

**Na2SO4 with electrodes** ([US 5,258,106](https://patents.google.com/patent/US5258106A/en), Example 1: 3 kA/m², 82 to 85 °C): minimum 2.06 + anode 0.31 + cathode 0.12 + membranes
1.90 = 4.38 V against 4.3 to 4.5 V. **Do not read this as proof:** the anion membrane's resistance is from the same patent, the efficiency (80 %) is the patent's, and two
things are missing that would add voltage (the middle compartment, and 0.24 V for the strong products).

**Succinate** ([US 5,143,834](https://patents.google.com/patent/US5143834A/en), Table 9): the energy agrees within 8 %, but the voltage calculated back from the patent is 1.5 to 1.9 V against our 2.26 V.
Two errors cancel.

**NaCl:** the rule (2.35 V + 0.2 V per kA/m²) and the plant data stand in the same [EU document](https://en.prtr-es.miteco.gob.es/Data/images/BREF_Chlor_alkali_2014.pdf) (pp. 65 to 69): a check of consistency, not a test.

## 6. Membranes and separators in the library

Only values read in the source. "–" means not found in what was opened; it stays empty in the library.

| Type | Example, thickness | Resistance or conductivity | Usual T, current | Limits | Source, rights |
|---|---|---|---|---|---|
| **PEM** (proton) | Nafion 117, about 180 µm | 0.125 to 0.143 Ω cm² at 80 °C, contacts included | 80 °C; 2 A/cm² at 1.9 V | below 60 °C our rule is weak | Taie 2020, pp. 11-12 (free manuscript: single facts); US DOE (public domain) |
| **Alkaline diaphragm** | Zirfon Perl UTP 500, 500 ± 50 µm | 0.25 to 0.3 Ω cm² in 30 % KOH at room temperature | 45 to 85 °C; 1 to 5 kA/m² | 110 °C and 30 % KOH (maker) | [Chem. Rev. 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11117188/), Table 6; [Membranes 2019, 9, 129](https://pmc.ncbi.nlm.nih.gov/articles/PMC6835761/), Table 1; both CC BY |
| **AEM for hydrogen** | Sustainion X37-50 grade T, about 50 µm | 80 mS/cm in 1 M KOH at 30 °C, so about 0.06 Ω cm² | 0.2 to 1 A/cm² | long-term stability | Chem. Rev. 2024, Table 4; [Membranes 2024, 14, 85](https://pmc.ncbi.nlm.nih.gov/articles/PMC11051812/) |
| **Solid oxide** | yttria-stabilised zirconia | whole cell about 0.5 Ω cm², calculated from the DOE point | 0.6 A/cm² at 1.28 V | – | US DOE; [conductivity of zirconia, 2017](https://iopscience.iop.org/article/10.1149/2.0641707jes/pdf), CC BY, not yet taken |
| **CEM for salts** | Neosepta CSE, 148 µm | 2.03 Ω cm² | 25 to 41 °C; 250 to 800 A/m² | about 40 °C in the stacks read | Membranes 2024, 14, 262, Table 3, CC BY |
| **AEM for salts** | Neosepta ASE, 150 µm; ACM (holds back H⁺), 110 µm | 2.77; 3.23 Ω cm² | the same | lets H⁺ leak: acid 61 to 70 %, base 89 to 90 % | the same, Tables 3 and 5 |
| **Bipolar** | Neosepta BP-1E, 220 µm | water splitting at 1.2 V, efficiency ≥ 98 % (maker) | the same | product strength | Membranes 2023, 13, 197, Table 1, CC BY |
| **Chlor-alkali** | two-layer fluoropolymer | cell about 3.0 V at 6 kA/m², above 95 % | 90 °C; 1.4 to 6.5 kA/m² | NaOH 32 ± 1 %; life 3 to 5 years | EU document, pp. 25, 69, 176; reuse with acknowledgement |

Water carried along: 3.5 to 4.5 mol per mol Na⁺ in chlor-alkali cells (EU document, p. 25).

## 7. Processes: what is possible when

| Process | Level A | Level B |
|---|---|---|
| Water → H2 (PEM, alkaline, AEM, solid oxide) | **today** | PEM, alkaline: first estimate or one point. AEM, solid oxide: one point |
| Na2SO4 → NaOH + H2SO4 (both ways) | with four ion values; at real concentration after 0035 | one point with its efficiency |
| NaCl → Cl2 + NaOH | the same; chlorine must be added as a component | the EU plant data, as a named library cell |
| Organic salt → acid + NaOH | acids with open pK values (succinic: [Goldberg 2002](https://srd.nist.gov/JPCRD/jpcrd615.pdf), p. 340) | one point |
| CO2 → CO, formic acid | **today** | one point; a library cell when an open measured one has been read |

## 8. How it fits CHEPTA

- **Reactions.** The reaction comes from the Reactions list; the element balance is checked as now. Two things are new. A reaction there has *one* phase, but a cell
  needs liquid water beside gases, so the cell takes each species in its own state (`speciesProperties` already allows it). And the charge balance:
  the block checks that the electrons you give fit the reaction.
- **Energy.** `units.js` gives a block one energy stream, either heat or work. The cell needs **both**: electricity in (work) and heat out. The balance becomes
  H_in + heat + electricity = H_out + heat of reaction. This small extension touches `units.js` and `flowsheet.js`.
- **Ions before the electrolyte model.** Na2SO4, NaOH, H2SO4 and NaCl would enter streams as *dissolved components that do not evaporate*, with the energies of the dilute standard state
  (USGS). **Errors:** the minimum is off by about −7 to +12 % (section 1); heat of dilution, boiling point rise and pH are missing. The material balance
  and the electricity of level B are not affected. Every result carries this warning. Such streams must not go to an evaporator or column.
- **What the cell needs from proposal 0035:** its ions with formation data (E1), activity coefficients and water activity (E2), speciation of HSO4⁻ and weak acids (E3), heat of dilution (E5).
  **What it does not have to give, but the cell would like:** the electrical conductivity of mixed solutions.
- **Cost.** The machine list gets one line: cell area (m²), number of cells, power supply (kW). CHEPTA has no tested price rule, so the price is **yours**, or the line says "no price".
  The electricity goes into the operating cost with your price per kWh. The EU document gives about EUR 500/m² for chlor-alkali *membranes* (p. 177): a remark, not a rule.

## 9. When it refuses, when it warns

| Situation | Reaction |
|---|---|
| voltage below the reversible one; efficiency above 100 %; electrons that do not fit | **refuse**, with the minimum |
| voltage between reversible and thermoneutral | works; says that heat must be *supplied* |
| no performance given | level C, no realistic number |
| current density or temperature outside the tested range of the library cell | warn, with the range |
| products too strong (for example NaOH away from 32 % in chlor-alkali) | warn, with the source's limit |
| low load, water electrolysis | warn: hydrogen gets into the oxygen. In the 50 kW stack it passed the 2 % safety limit at 1000 A/m² from 55 °C on (Processes 2024, Table 2) |
| water carried or used exceeds the water in the stream | refuse |
| salt stream with the dilute standard state above 1 mol/kg | warn, "minimum approximate" |

## 10. What other programs do

| Program | What it has | Lesson |
|---|---|---|
| [DWSIM](https://dwsim.org/api_help/html/Properties_T_DWSIM_UnitOperations_UnitOperations_WaterElectrolyzer.htm) | a water electrolyzer with number of cells, voltage, current, reversible and thermoneutral voltage, waste heat, and types PEM, alkaline, solid oxide. Water only. Read on its help page, no code used (GPL) | the same outputs make sense |
| [Aspen](https://www.aspentech.com/en/insights/models/applications-by-filters/hydrogen-sustainability-applications) | example files for alkaline and PEM electrolysis; the list is public, the files need an account | – |
| [Aspen HYSYS study, ECOS 2023](https://www.proceedings.com/content/069/069564-0099open.pdf) | a spreadsheet with a fitted voltage curve feeds a conversion reactor and a splitter: "the software does not present pre-build blocks for modeling electrochemical components" | users build this by hand today |
| [WaterTAP](https://watertap.readthedocs.io/en/stable/technical_reference/unit_models/electrodialysis_bipolar_1D.html) (built on IDAES) | electrodialysis, bipolar electrodialysis along the channel, and a chlor-alkali electrolyzer with the efficiency as input; activity coefficients set to one | detailed stack model: a later comparison, not a first step |
| [IDAES](https://github.com/IDAES/idaes-pse/blob/main/idaes/models_extra/power_generation/unit_models/soc_submodels/solid_oxide_cell.py) | a detailed solid oxide cell in two dimensions, for fuel cell and electrolysis use (read: its description) | same: for a later comparison |

## Engineering basis

Equations and sources: section 4 and the head of `validation/python/electrochemical_cell.py`. Tests of each step compare against: the Python script here (1e-6 for the
rule); the 35 alkaline points (−14 % for the bare rule, 5 % with one point); the printed kWh/kg of Membranes 2024 (0.01); and closed material, element and energy
balances (1e-9). `test/electrochemical-cell-data.test.js` already compares the minimum for water with CHEPTA's own records.

## Effect on existing work

Nothing changes for existing files. Blocks without electricity keep their single energy stream. New: the block, `src/electrochemistry/`, one data file of cells, later one form.

## Alternatives considered

- **A hydrogen electrolyzer only** (as DWSIM): smaller, but it does not answer the maintainer's question.
- **Four separate blocks:** the same equations four times. One block with a cell type is easier to test.
- **A "typical voltage" for every process:** rejected. The published bipolar stacks differ by a factor of nearly four in kWh/kg.
- **A detailed membrane model now** (ions through each membrane): needs conductivities and leakage data we do not have open, and still a fit to the user's stack.
- **Waiting for the electrolyte model:** not necessary for water, CO2, or level B of salts.

## 11. Steps

Each step is one pull request with its test.

| Step | What you can do after it | Test | Files | Waits for |
|---|---|---|---|---|
| **C1** | A calculator: type a reaction and one point, get minimum, electricity, area and heat. Water, CO2, and the salts of section 1 from four ion values | the Python script | new `src/electrochemistry/cell.js`, a small ion table | – |
| **C2** | Named library cells: PEM and alkaline rules, bipolar stacks, chlor-alkali plants; the one-point repair | 128 PEM and 35 alkaline points | new `src/data/cells.json`, Python | C1 |
| **C3** | The block in a flowsheet for water and CO2, with electricity *and* heat streams | balances; a small hydrogen plant | `src/units/electrochemical.js`, `units.js`, `flowsheet.js` | C1 |
| **C4** | Salts as dissolved components; divided cell and bipolar stack in a flowsheet | the worked block of section 3 | components, `electrochemical.js` | C3, question 3 |
| **C5** | The form in the workbench, with the level shown in the result | interface tests | `src/ui/` | C3 |
| **C6** | Area and power supply in the machine list; electricity in the operating cost | the worked block | `src/cost/` | C3 |
| *cut line for 0.8* | | | | |
| **C7** | Real concentrations, pH, heat of dilution | the 0.77 and 2.30 V of section 1 | `cell.js` | 0035: E1 to E5 |
| **C8** | Leakage against product strength; hydrogen in oxygen at low load | Membranes 2021, Figure 7; Processes 2024, Table 2 | `cell.js` | open leakage data |
| **C9** | Plain electrodialysis; CO2 cells with measured data | open stacks, to be found | – | C8 |

**Two workers at once:** C2 (data) beside C3 (units and flowsheet). Then C5 (interface) beside C6 (cost). C4 alone. C1 and 0035's E1 both need ion values: whichever is merged first owns
the file, the other uses it.

## Questions for the maintainer

They stand, with a recommendation for each, in the [decision file](../docs/decisions/2026-12-26-08-electrochemical-cell-proposal.md).
