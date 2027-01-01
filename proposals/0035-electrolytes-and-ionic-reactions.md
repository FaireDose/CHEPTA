# 0035: Salts, acids, bases and amines in water: ions, pH and their reactions

- **Status:** Accepted for 0.8 (the maintainer, 2026-12-26 and 2026-12-27) with changes that go before the text below:
  Pitzer **and** electrolyte NRTL (step E11) are both in 0.8, on one shared ion solver; salts, acids and caustic first,
  amines (E6, E9) last and dropped first if time runs short; no paper downloads now
  **Step E11 is built** for water (2026-12-31, docs/decisions/2026-12-31-01-electrolyte-nrtl.md) and for methanol and ethanol beside it (docs/decisions/2026-12-31-05-salts-with-alcohol.md); two liquids with salts are still to do.
  **Step E9 is built for salts, acids and caustic** (2026-12-31, docs/decisions/2026-12-31-03-ion-columns.md); amine columns come with E6.
- **Author(s):** a coding agent working for the maintainer
- **Discussion:** the pull request that adds this file; docs/decisions/2026-12-26-07-electrolytes-proposal.md
- **Roadmap item:** M5 (electrolytes), with A13 (reactions) and D8 (reaction data); moved from phase P7 (0.9) to 0.8 by
  the maintainer (2026-12-26)

**How the request was read.** The maintainer: "I want also the electrolytes thermodynamics. And for reactions." Read as:
one electrolyte model that serves both phase equilibrium **and** chemical reactions: dissociation, acids and bases, pH,
CO2 and H2S with amines or caustic, neutralisation, precipitation, in the flash, the reactors and the columns. **If you
meant something else by "for reactions", correct it here first; it changes steps E3, E7 and E9.**

## In short

- **It is feasible with open numbers.** Calculated for this proposal and compared with measured values:

  | Case | Model | Result |
  |---|---|---|
  | NaCl in water, 25 °C, 0.1 to 6 mol/kg | Pitzer | activity coefficient within 0.5 %, on average 0.1 % |
  | NaCl solubility, 0 to 100 °C | Pitzer | within 0.7 % |
  | the same NaCl activity coefficients | electrolyte NRTL | within 4.8 %, on average 1.8 % |
  | CO2 pressure over 30 wt% MEA, 40 to 100 °C, 12 points | two equilibrium constants, no activity model | off by 13 % on average, 41 % at worst |
  | the same 12 points | electrolyte NRTL, published parameters | off by 29 % on average, a factor 2.1 at worst |

- **Recommended first: Pitzer** for salts, strong acids and caustic in water. It is the most accurate, and its
  parameters are free to use (U.S. Geological Survey). **With it, a simple amine model** for MEA, DEA and MDEA.
  **Second: electrolyte NRTL**, for mixed solvents and high concentrations, after 0.8.
- **The rest of the engine hardly notices.** Streams, flashes and columns keep the components you type (NaCl, MEA, CO2).
  The ions are worked out inside the liquid. Work without electrolytes stays exactly as it is.
- **For 0.8:** ten pull requests, E1 to E10. **Cut line:** after E10. If time runs short, drop E8 (crystals of salts)
  first, then E9 (amine columns). Electrolyte NRTL, sour water and rate-based columns wait.
- **The largest gap is sour water** (NH3 + H2S + CO2): no open measured H2S + NH3 data was found.

## Problem

CHEPTA has no ions. Today it refuses amines (MEA, DEA, MDEA) and sour water in every column. A crystallizer cannot see
the pH, there is no salt, no strong acid and no caustic among the 178 components, and a reaction between ions cannot be
written: the liquid standard state of a reaction is the pure liquid, which an ion does not have.

## 1. What you could do afterwards

Most useful first.

| Task | What you would get | CHEPTA has | Must be added | In 0.8? |
|---|---|---|---|---|
| **Gas treating with amines** (MEA, DEA, MDEA; CO2, H2S) | loading, CO2 slip, reboiler duty with the heat of reaction | the amines, CO2, H2S, absorber, stripper | constants fitted to open data | yes (E6, E9), equilibrium stages |
| **Caustic scrubbing** of CO2, H2S, SO2 | caustic use, pH, spent caustic composition | the gases, absorber | NaOH, KOH, Na2CO3, NaHCO3 | CO2 yes; H2S and SO2 when the pairs of Na with HS and SO3, missing in `pitzer.dat`, are fitted |
| **Neutralisation** | pH against acid added, heat released | reactors, mixer | HCl, H2SO4, HNO3, NaOH | yes (E7) |
| **Brines and evaporation** | boiling-point rise, steam use | evaporator | NaCl, KCl, Na2SO4, CaCl2 | yes (E4, E5) |
| **Crystallising salts** | yield; which hydrate forms | crystallizer (no hydrates) | salts and their hydrates | yes if time allows (E8) |
| **Organic acids by pH** (succinic, citric, fumaric, adipic, benzoic) | yield when a salt is acidified | the acids and their solubility curves | Na+ and NH4+ salts of the acids | the dissociation yes; the yield as a first estimate |
| **Strong acids as products** (HCl, HNO3, H2SO4) | vapour pressure of the acid, heat of dilution | nothing | the acids | HCl and HNO3 to about 6 mol/kg; concentrated acids later |
| **Sour water strippers** (NH3, H2S, CO2) | NH3 and H2S in the stripped water | the three gases, stripper | measured data and NH3 parameters | no (E12) |
| **Salting out** of gases | less CO2 dissolved in brine | Henry's law in water | nothing for CO2 and H2S in NaCl | yes (E4) |
| **Salting out** of organics (ethanol and salt) | second liquid, shifted azeotrope | NRTL pairs | an electrolyte NRTL model | the shifted azeotrope: yes (E11); the second liquid: refused |

Examples in the repository that would gain: the succinic acid crystallizer, the citric acid evaporator and the acetic
acid extraction (all treat the acid as one molecule today).

## 2. Models

| Model | In two sentences | Good for | Not for | Open parameters | Heat effects |
|---|---|---|---|---|---|
| **Pitzer** | Adds, to the electrical attraction between ions, measured correction terms for each pair and triple of ions. Very accurate where the terms exist. | Salts, strong acids and bases, CO2 and H2S in brine. Water only, to about 6 mol/kg | Mixed solvents, amines at 30 wt%, very concentrated acids | **Best.** `pitzer.dat` of PHREEQC: 54 ion pairs, 25 of them with temperature terms | from the temperature terms |
| **Electrolyte NRTL** (Chen; symmetric form of Song and Chen) | NRTL extended to ions, with an electrical term added. Two numbers per salt and solvent; CHEPTA's NRTL pairs can be used for the solvents. | Mixed solvents, amines, high concentration, salting out | The last per cent of accuracy with only two numbers | **Few.** NaCl and KCl (IDAES), one MEA set (OSTI); the rest we fit | from the temperature terms |
| **Extended UNIQUAC** (Thomsen) | UNIQUAC plus an electrical term. Its authors fit one set of numbers to many salts, or to amines with CO2 and H2S. | Salts, amines | Adding a pair of one's own: the set is fitted as a whole | **Not complete in what could be opened.** The DTU manuscript of 2017 prints only the added pairs; two more papers could not be opened | good |
| **Two or three constants for amines** (Kent and Eisenberg's idea) | Every activity coefficient is 1; the equilibrium constants are fitted to measured loadings instead. Simple, fast and good inside its data. | One amine with CO2 and H2S at working strength | Anything outside the fitted amine, strength and temperature; the species shares are only indicative | We fit them to open data (section 3) | from the slope of the constants |
| **Davies, Debye-Hueckel** | Only the electrical attraction. | Dilute water, below about 0.5 mol/kg | Process brines | complete | small |

**The equations' open sources:** Pitzer, [USGS Report WRI 88-4153](https://pubs.usgs.gov/wri/1988/4153/report.pdf) (free, U.S. government);
symmetric electrolyte NRTL, the accepted manuscript of Akula et al. (2022, OSTI 1963954, appendices A to E) and IDAES
2.14.0 (BSD-type licence, may be read and reused with its notice).

**Recommendation.** First **Pitzer**, with the **simple amine model** beside it. Second **electrolyte NRTL**. Reasons:

1. Pitzer's parameters exist, are free, and gave 0.5 % here without any fitting. Electrolyte NRTL needs fits for nearly
   every salt, and two numbers per salt leave 0.3 to 7 % (section "Proof").
2. For MEA, the simple model came closer to the measured pressures than the published electrolyte NRTL set.
3. The part both need (ions, dissociation, pH, heats) is the same. Electrolyte NRTL is then one more activity model.

## 3. Data

**Rights.** "Usable" means: the numbers may enter CHEPTA's data with a citation and, where asked, a notice.

| What | Source (all opened on 2026-12-26 unless said) | Rights | Range | Usable |
|---|---|---|---|---|
| Pitzer parameters: Na, K, Li, Mg, Ca, Sr, Ba, Mn, Fe, H with Cl, Br, SO4, HSO4, CO3, HCO3, OH, borates; CO2 and H2S with salts | `pitzer.dat` in [PHREEQC 3.8.6](https://water.usgs.gov/water-resources/software/PHREEQC/index.html) | USGS User Rights Notice: use, change and distribute free; ship the notice, say what was changed | 25 °C; 25 pairs with temperature terms; NaCl checked 0 to 100 °C | **yes** |
| Solubility constants of its solids (74 minerals and gases; halite, sylvite, thenardite and mirabilite with temperature) | the same file | the same | per solid | **yes** |
| **Missing there:** ammonium, nitrate, hydrogen sulfide ion (HS), sulfite, amines. In the dissociation table below: MDEA | – | – | – | we fit; MDEA's constant from an open article (paper 8, or those on H2S and CO2 over MDEA) |
| Activity and osmotic coefficients, 1:1 salts, acids and bases, 25 °C (HCl, HNO3, NaOH, KOH, NaNO3 ...) | Hamer and Wu 1972, [NIST reprint](https://srd.nist.gov/jpcrdreprint/1.3253108.pdf) | free NIST reprint; © U.S. Secretary of Commerce | 0.001 mol/kg to saturation | **yes**, as other NIST reprints in CHEPTA |
| The same: H2SO4; CaCl2; alkali sulfates and carbonates; other 2:1 salts | Staples 1981 [reprint](https://srd.nist.gov/jpcrdreprint/1.555648.pdf); Staples and Nuttall 1977 [reprint](https://srd.nist.gov/jpcrdreprint/1.555551.pdf); Goldberg 1981 [reprint](https://srd.nist.gov/jpcrdreprint/1.555646.pdf) and Goldberg and Nuttall 1978 [reprint](https://srd.nist.gov/jpcrdreprint/1.555569.pdf) | the same | H2SO4 to 27.5, CaCl2 to 10 mol/kg | **yes** |
| NaCl solutions with temperature: activity, enthalpy, heat capacity, solubility | Pitzer, Peiper and Busey 1984, [reprint](https://srd.nist.gov/jpcrdreprint/1.555709.pdf) | the same | 0 to 300 °C, to 6 mol/kg | **yes** |
| **Dissociation constants, with heat and heat capacity**: MEA, DEA, ammonia, methylamine, carbonic, acetic, succinic, citric, maleic, phosphoric, sulfuric (2nd), sulfurous acid | Goldberg, Kishore and Lennen 2002, section 8, pp. 359-360, [reprint](https://srd.nist.gov/jpcrdreprint/1.1416902.pdf) | the same | 25 °C, usable over a moderate range | **yes** |
| Formation enthalpy, Gibbs energy, entropy, heat capacity of ions and salts | [NBS tables 1982](https://srd.nist.gov/JPCRD/jpcrdS2Vol11.pdf), 407 pages | the same | 25 °C | **yes**; scanned pictures, each number read by eye |
| HCl and HNO3: Henry constants, HNO3 dissociation, mixtures HCl + NaCl + KCl | Idaho report INEEL/EXT-03-01167, [OSTI 819868](https://www.osti.gov/servlets/purl/819868), Tables 3 to 20 | U.S. government report; its text quotes measured data of others | 0 to 110 °C | own constants yes; the quoted data as tests |
| CO2 over MEA, DEA, MDEA; water + salts: activity, vapour pressure, solubility, heat | [NIST ThermoML Archive](https://doi.org/10.18434/mds2-2422), bulk file, whole archive counted | NIST open licence | amines mostly 25 to 120 °C | **yes** |
| H2S and CO2 over MDEA | [HAL manuscript 04930264](https://hal.science/hal-04930264v1/document) (2025), Table 5; [Huttenhuis et al. 2007](https://pure.rug.nl/ws/files/14491655/2007J.-Pet.-Sci.-Eng.Huttenhuis-P.pdf), Tables 1 to 4 | free repository copies, no open licence stated | 50 and 80 °C, 50 wt%; 10 and 25 °C, 35 and 50 wt% | numbers yes, as "free copy" (DATA_RULES) |
| Electrolyte NRTL parameters of MEA + CO2 + water | Akula et al. 2022, [OSTI 1963954](https://www.osti.gov/servlets/purl/1963954), Tables B1 to D6 | accepted manuscript, free by U.S. public-access rule | 40 to 120 °C | as a comparison; see the warning in "Proof" |
| Constants of the simple MEA model | IDAES 2.14.0 | code BSD-type; **where the constants come from is not printed there** | – | **no**, only to compare; we fit our own |
| Other PHREEQC files | `minteq.v4.dat` (organic acids; 985 of 1,334 constants marked "NIST46"), `llnl.dat` (from Livermore's thermo.com), `sit.dat` (ThermoChimie), Thermoddem (BRGM) | shipped by USGS, but **the origin of each file is another institution** | 25 °C, some with temperature | only number by number, after its origin is checked |
| Reaktoro | version 2.13.0, LGPL-2.1; its website refused (403) | copyleft | – | read and cite only |

**How much measured data the ThermoML archive holds** (counted over all 11,921 readable files; some tables are
stored twice, as p(x) and as x(p)):

| System | Articles, any property | of these with gas and liquid in equilibrium | Points of gas and liquid |
|---|---|---|---|
| CO2 + MEA + water | 34 | 25 | 561 |
| CO2 + MDEA + water | 22 | 20 | 511 |
| CO2 + DEA + water | 8 | 5 | 87 |
| H2S + MDEA + water | 2 | 2 | 45 |
| CO2 + NH3 + water | 1 | 1 | 73 |
| H2S + NH3 + water | **0** | **0** | **0** |

For water with salts and acids (counted by name, so the count is approximate): osmotic coefficients in 33 articles,
mean activity coefficients in 34, heats of solution in 67.

**What a first version could cover with sources actually opened:** 13 ions (H, Na, K, Li, Ca, Mg, Cl, Br, SO4, HSO4, CO3,
HCO3, OH) with 33 of the 54 Pitzer pairs, plus nitrate and ammonium salts to be fitted, and three amines with CO2, one of
them (MDEA) also with H2S.

**Papers a person could download** (the sites refuse automated access; not worked around):

| # | Paper | What it would give |
|---|---|---|
| 1 | Barreau et al. 2006, doi 10.2516/ogst:2006038a (CC BY) | H2S and CO2 over alkanolamines, measured, with electrolyte NRTL parameters |
| 2 | Wilson 1980, report EPA-600/2-80-067 (no working address found) | sour water: NH3 + CO2 + H2S, the correlation and its data |
| 3 | Kawazuishi and Prausnitz 1987, doi 10.1021/ie00067a036 (free copy at eScholarship) | NH3 + CO2 + water model, 100 to 205 °C |
| 4 | "Open access ... electrolyte NRTL model for piperazine, AMP ...", 2024, doi 10.1016/j.seppur.2024.127924 (CC BY) | a complete electrolyte NRTL parameter set |
| 5 | "Using Reaktoro ... with the Extended UNIQUAC model", 2024, doi 10.1016/j.apgeochem.2024.106274 (CC BY) | extended UNIQUAC parameters for salts |
| 6 | Thomsen 2005, doi 10.1351/pac200577030531 | extended UNIQUAC, equations and use |
| 7 | "Kinetics of Carbon Dioxide with Amines. I", 2013, doi 10.2516/ogst/2013150 (CC BY) | review of rate constants |
| 8 | "Thermodynamics of protonation of alkanolamines", 2011, doi 10.1016/j.egypro.2011.01.091 (CC BY-NC-ND) | dissociation of MDEA with temperature |

## 4. Reactions

**Two kinds of reaction, kept apart.**

- **Dissociation** (water, acids, bases, amine + CO2, salts) is taken as instantaneous. It belongs to the *liquid*, like
  its activity coefficients, and CHEPTA ships it, because it is property data. It is solved wherever a liquid exists:
  flash, mixer, heater, every column stage.
- **Your reactions** (slow or chosen: saponification, a neutraliser with incomplete conversion) stay as in proposal 0010,
  in reactors only. They may now name ions.

| Point | Today | With this proposal |
|---|---|---|
| Balance of a reaction | elements | elements **and charge**, refused with the imbalance named |
| Standard state in a liquid | the pure liquid at T | a third choice, `"phase": "aqueous"`: water is the pure liquid; every other species is at 1 mol/kg, infinitely dilute |
| K from formation data | gas or liquid records | plus the aqueous record of each ion (enthalpy, Gibbs energy, heat capacity) |
| Rate law | concentration, activity ... of the component | the same, of the **true species** (`OH-`, free MEA) |
| Heat of reaction | from formation enthalpies | the same path: heats of solution, dilution and neutralisation come out of the energy balance; nobody types them |
| pH | none | a result of every aqueous liquid |

- **Counted twice?** A reaction in a reactor that the liquid already has (NaOH + HCl) is refused with that reason. The
  heat of neutralisation then appears in a plain mixer.
- **Precipitation:** a solid forms when the product of the ions' activities passes its solubility constant.
  `solid-flash.js` holds one pure solid today; step E8 extends it to salts and hydrates.
- **pH convention:** pH = −log10 of the activity of H+ on the molality scale. The activity of a single ion cannot be
  measured, so in strong brines the number can differ from a pH meter by a few tenths or more. The result says so.

**Kinetics that matter.**

| Reaction | Why it matters | Open numbers read |
|---|---|---|
| CO2 + MEA | fast: an equilibrium stage is a fair first estimate | Littel et al. 1992 ([free copy](https://ris.utwente.nl/ws/files/6649964/Littel92kinetics2.pdf)), Table 1: 10.4 m³/(mol s) at 318 K, 25.7 at 333 K |
| CO2 + DEA | slower, order above 1 | the same table |
| CO2 + MDEA | **about 1,500 times slower than MEA** (Derks 2006, [thesis](https://ris.utwente.nl/ws/files/6086891/thesis_Derks.pdf), Table 1.1): this is why MDEA takes H2S and leaves CO2. **An equilibrium stage gets this wrong** | the ratio only: the thesis prints its unit as m³/(kmol s), which differs 1,000 times from Littel's for MEA. To be settled before use |
| Saponification of ethyl acetate | teaching case for OH- in a rate law | two articles opened (doi 10.30492/ijcce.2013.6743; azbuki.bg 2017): one prints no constant, the other one in titration units. Another source is needed at E7 |

## 5. How you see it

**Recommendation: you type and read apparent components** (NaCl, MEA, CO2), as in a feed list; **the true species**
(Na+, Cl-, MEAH+, carbamate) are shown on request.

- **Streams and reports:** the flow table keeps the components you typed. A liquid with electrolytes gets an extra block:
  pH, ionic strength, molality of each species, amine loading.
- **Why not true species in streams:** every column, recycle and saved project would have 10 to 15 components in place of
  4, and one feed could be written in many ways.
- **Data entry:** choose "Salts, acids and bases in water" or "Amines with CO2 and H2S"; CHEPTA lists the ions and
  equilibria it will use; you can switch one off, with a warning.
- **My data:** your own ion pair (Pitzer numbers), equilibrium constant (A + B/T + C ln T), ion (charge, formation data)
  or solubility constant, each with source and temperature range, tier "user".

```json
{
  "components": ["water", "mea", "carbon-dioxide", "nitrogen"],
  "model": "AMINE",
  "vapour": "ideal"
}
```

What a liquid phase would add to its result (layout only; the zeros are placeholders, not data):

```json
"aqueous": {
  "pH": 0, "pH_convention": "molality scale, single-ion activity of the model",
  "ionic_strength_mol_kg": 0, "loading": { "carbon-dioxide": 0 },
  "species_mol_kg": { "MEA": 0, "MEAH+": 0, "MEACOO-": 0, "HCO3-": 0, "CO2(aq)": 0, "OH-": 0 },
  "tiers": ["fitted"], "warnings": []
}
```

## 6. How it touches the engine

The liquid's property call receives the apparent composition, works out the ions inside, and returns what it returns
today: the fugacity and the enthalpy of each apparent component. The flash, the columns and the flowsheet see a very
non-ideal liquid, not ions.

| Part | Change |
|---|---|
| Components | a new class "electrolyte" for salts: no vapour pressure, dissolves into ions, may be a crystal. Ions are in their own file, not among the components |
| Formulas | accept a charge |
| Property system | three new `model` values: `"PITZER"`, `"AMINE"`, later `"ENRTL"` |
| Flash | unchanged code path; HCl and HNO3 get their volatility from the ions' activities |
| Enthalpy | sum over the true species; an apparent salt's zero is its crystal at 25 °C |
| Columns | unchanged equations; the refusals of amines are lifted for `"AMINE"` only; sour water stays refused |
| Saved projects | a new format number; old projects open unchanged; a project without electrolytes gives the same numbers |
| Speed | every liquid call solves a small system of equations (about 4 to 10 unknowns), restarted from the last answer, with derivatives from the same solution. Measured in E4; limit for columns, set in E9: 1 second for 10 stages (measured 0.05 to 0.45 s) |

**What stays exactly as it is:** every present model, record and result. A test compares the release replay before and
after, digit for digit.

## 7. What other simulators do (read 2026-12-26)

| Program | What it does | What we take |
|---|---|---|
| **DWSIM** | [Property Packages Guide](https://dwsim.org/tutorials/en/reference/property-packages-guide.html): seawater, "Sour Water: Specialized for gas treating", and electrolyte NRTL only in the "Plus / Patreon edition" | sour water as its own specialised method |
| **Aspen Plus** | A wizard builds the ions and reactions from the components. The user picks the "true component" or the "apparent component" approach; feeds may be typed as apparent in both ([public course copy of the guide](https://sites.chemengr.ucsb.edu/~ceweb/courses/che184b/aspenplus/GettingStartedElectrolytes.pdf)) | the automatic list of ions; apparent entry |
| **ProSim** (Simulis) | "define apparent species of the system, and choose an electrolyte thermodynamic model"; the true species follow ([guide](https://www.prosim.net/wp-content/uploads/2019/08/SIMULIS_GS11_EN-reactive-models-editor.pdf)) | the same order of work |
| **IDAES** | electrolyte NRTL on true or apparent species; its MEA column uses **the simple two-constant model** with apparent components | the simple model is accepted practice for MEA |
| **PHREEQC** | geochemistry: speciation, pH, solids, Pitzer; no columns | parameters, and **the independent program our tests compare with** |
| **Reaktoro** | general equilibrium by Gibbs energy; LGPL | nothing copied |

## Proof that it is feasible

`python validation/python/reference_electrolytes.py` (7 seconds) reproduces the numbers of 1 to 3 below. It is
kept as the independent reference for steps E2, E6 and E11. The engine does not use it.

**1. NaCl in water at 25 °C** (measured: Hamer and Wu 1972, Table 16; Pitzer parameters: `pitzer.dat`; electrolyte NRTL:
9.0234 and −4.5916 from IDAES):

| mol/kg | γ measured | Pitzer | eNRTL | φ measured | Pitzer | eNRTL |
|---|---|---|---|---|---|---|
| 0.1 | 0.779 | 0.778 | 0.772 | 0.933 | 0.933 | 0.928 |
| 0.5 | 0.681 | 0.681 | 0.662 | 0.921 | 0.922 | 0.910 |
| 1 | 0.657 | 0.657 | 0.636 | 0.936 | 0.936 | 0.928 |
| 3 | 0.714 | 0.714 | 0.714 | 1.045 | 1.045 | 1.064 |
| 6 | 0.986 | 0.991 | 0.939 | 1.270 | 1.274 | 1.236 |

(γ: mean activity coefficient. φ: osmotic coefficient, which gives the vapour pressure and boiling-point rise.) The
script's Pitzer values agree with PHREEQC's own within 0.0002 (γ and φ at 1, 3 and 6 mol/kg).

**2. The same salt with temperature** (Pitzer, Peiper and Busey 1984, Tables 5 and A-8): at 100 °C and 6 mol/kg γ = 0.866
against 0.868. Solubility 6.13, 6.13, 6.28 and 6.73 mol/kg at 0, 25, 50 and 100 °C, against 6.10, 6.15, 6.28 and 6.68.

**3. CO2 over 30 wt% MEA** (measured: Dugas and Rochelle 2011, ThermoML record je101234t, kPa):

| °C | Loading (mol CO2/mol MEA) | Measured | Two constants | eNRTL |
|---|---|---|---|---|
| 40 | 0.252 | 0.0157 | 0.0178 | 0.0174 |
| 40 | 0.432 | 0.465 | 0.543 | 0.337 |
| 40 | 0.496 | 4.22 | 4.81 | 2.02 |
| 60 | 0.496 | 16.2 | 22.7 | 9.53 |
| 80 | 0.366 | 4.44 | 4.72 | 4.11 |
| 100 | 0.366 | 19.0 | 22.3 | 21.9 |

Over all 50 points, up to 13 mol/kg MEA, the simple model is off by a factor 1.25 on average and the electrolyte NRTL
set by 1.50. The measurements themselves carry about ±10 %.

**4. Harder cases, run with PHREEQC and `pitzer.dat`** (not in the script):

| Case | Result | Measured |
|---|---|---|
| H2SO4, 0.5 to 6 mol/kg, osmotic coefficient | within 1.1 % | Staples 1981, Table 42 |
| CaCl2, 1 to 5 mol/kg | within 1.0 % | Staples and Nuttall 1977, Table 26 |
| CaCl2, 6 mol/kg | **3.5 % too high**: the edge of the range | the same |
| NaCl solubility in 1 mol/kg HCl | 5.06 mol/kg | 5.07 and 5.10 (INEEL report, Table 7) |

**A warning from this work.** The newest electrolyte NRTL parameters for MEA (Akula et al., Table 6), used as printed,
gave a CO2 pressure that *falls* as the loading rises, which is impossible. Whether the table is misprinted or its form
was misread is open. The older set in the same paper works and is the one shown. **Published electrolyte parameters
cannot be taken without recalculating a measured curve.** This is why every parameter set gets that test.

## What an electrochemical cell needs from this model

A general cell block for 0.8 is a separate proposal by another worker; the example is splitting Na2SO4 into NaOH and
H2SO4 with membranes. The cell is not designed here. This is what the electrolyte model offers it:

| The cell asks for | The model gives | Step |
|---|---|---|
| Activities of the ions on each side of a membrane | each side is its own aqueous liquid: activity of every ion and of water. Only electrically neutral combinations (Na+ with OH-) are free of a convention | E2, E3 |
| Gibbs energy of the reaction at the real concentrations | ΔrG = ΔrG°(T) + RT Σ ν ln a, each species taken from its own side | E3, E7 |
| Heat of the reaction | from the enthalpies of the real solutions | E5 |
| pH of each side | as in section 4 | E3 |
| Conductivity | an open method exists: PHREEQC calculates it from the ions' diffusion coefficients in `pitzer.dat`; a small addition to E10 or to the cell's own work | – |

**The first systems therefore include Na2SO4, NaOH, KOH, H2SO4 (with HSO4-) and water's own dissociation.** All their
Pitzer pairs are in `pitzer.dat`. Formation data at 25 °C, read from the NBS tables 1982 (scanned; **to be checked by a
person**):

| Species | ΔfH°, kJ/mol | ΔfG°, kJ/mol | Page |
|---|---|---|---|
| H+ (aq) | 0 | 0 | 2-38 |
| OH- (aq) | -229.994 | -157.244 | 2-38 |
| H2O (liquid) | -285.830 | -237.129 | 2-38 |
| Na+ (aq) | -240.12 | -261.905 | 2-299 |
| K+ (aq) | -252.38 | -283.27 | 2-328 |
| SO4 2- (aq) | -909.27 | -744.53 | 2-57 |
| HSO4- (aq) | -887.34 | -755.91 | 2-57 |

Two checks: they give pK = 13.995 for water, and 1.994 for HSO4- (Goldberg et al. 2002: 1.987).

**Example** (these data, activities from PHREEQC): Na2SO4 + 2 H2O → 2 NaOH + H2SO4, the two products kept apart, 25 °C,
feed of 1 mol/kg Na2SO4. The standard values are ΔrG° = 159.8 and ΔrH° = 111.7 kJ per mol Na2SO4. At real strength:

| NaOH and H2SO4 made, each at | 0.1 mol/kg | 1 mol/kg | 2 mol/kg |
|---|---|---|---|
| ΔrG, kJ per mol Na2SO4 | 118.9 | 152.2 | 164.4 |

This is the least work in theory; a real cell needs more. Product strength changes it by more than a third, so the cell
cannot use standard values.

**Conductivity check** (PHREEQC 3.8.6 against McCleskey 2011, ThermoML record je101012n, 5 to 90 °C):

| Solution | Up to, mol/kg | Average difference | Largest |
|---|---|---|---|
| NaCl | 1.0 | 2.4 % | 8.3 % |
| Na2SO4 | 0.5 | 3.4 % | 6.8 % |
| NaOH | 1.0 | 2.6 % | 8.3 % |
| H2SO4 | 0.47 | 1.9 % | 11.8 % |

A cell works at higher strengths than these: that range is not checked. Membranes, voltages and current efficiency are
not part of this model.

## Engineering basis

Equations and sources: sections 2 and 3. Tests: each step below compares with measured values **and** with an independent
program (PHREEQC, or `reference_electrolytes.py`).

## 8. Steps

Each is one pull request. "Files" shows who may work at the same time.

| Step | What | Test against open numbers | Files |
|---|---|---|---|
| **E1** | Ions and salts as data; charges in formulas; charge balance of reactions; dissociation constants with temperature | K from the NBS formation data against Goldberg et al. 2002, section 8 | `src/data/ions.json`, `thermo/formula.js`, `reactions/reaction.js` |
| **E2** | Pitzer: activity and osmotic coefficients, with fitted NH4 and NO3 pairs | Hamer and Wu, Staples, Goldberg (γ, φ); NaCl 0 to 100 °C. Goal 1 % to 4 mol/kg | new `src/thermo/electrolyte/pitzer.js`, `src/data/pitzer.json` |
| **E3** | The ion equilibrium solver; pH | PHREEQC: water, acetic acid, carbonate; 1 mol/kg NaOH taking up CO2 (PHREEQC gives pH 11.6 at 0.5 and 7.7 at 1.0 mol CO2) | new `src/equilibrium/speciation.js` |
| **E4** | The model in the property system and the flash; ranges and refusals; speed measured | boiling points and vapour pressures of brines (ThermoML; φ at 100 °C); CO2 in brine; HCl vapour pressure (INEEL, Tables 1, 2) | `thermo/system.js`, `flash.js` |
| **E5** | Enthalpy: heats of solution, dilution, neutralisation | NaCl: Pitzer et al. 1984, Tables A-11 and A-13; H2SO4 and NaOH: NBS tables; ThermoML, 67 articles | new `electrolyte/enthalpy.js` |
| **E6** | Amine model: MEA, DEA, MDEA with CO2, MDEA with H2S; our own fit, part of the data held back as a test | ThermoML (CO2); HAL 2025 and Huttenhuis 2007 (H2S). Goal: factor 1.25 on average on the held-back data | new `electrolyte/amine.js`, a fit script, data |
| **E7** | `"aqueous"` reactions in the equilibrium and kinetic reactors; neutralisation | titration curves against PHREEQC; an analytic second-order case; an open saponification constant if one is found | `reactions/`, `units/*reactors.js` |
| **E8** | Salts and hydrates as solids; crystallizer, evaporator | NaCl 0 to 100 °C (Pitzer et al. 1984); NaCl in HCl (INEEL, Table 7); Na2SO4 and its hydrate (a measured set to be chosen from ThermoML) | `solid-flash.js`, `crystallizer.js`, `evaporator.js` |
| **E9** | Amine absorber and stripper on equilibrium stages; warning for CO2 with MDEA | an independent stage-by-stage calculation; the reboiler duty of an open pilot-plant report (**to be found**) | `units/columns/` |
| **E10** | Workbench: choosing the method, the pH and species block, My data | interface tests; an example project | `src/ui/` |
| | **— cut line for 0.8 —** | | |
| **E11** | Electrolyte NRTL: mixed solvents, salting out | the script of this proposal; mixed-solvent data | `electrolyte/enrtl.js` |
| **E12** | Sour water: NH3 + H2S + CO2 | paper 2 and 3 of the list; ThermoML (1 article); a 1979 Delft thesis (free) | data, `electrolyte/` |
| **E13** | Rate-based absorption (MDEA selectivity); extended UNIQUAC if still wanted; concentrated acids | Littel 1992, Derks 2006 | later proposal |

**Two workers at the same time:** E2 with E3 (after E1); E5 with E6 (after E4); E7 with E8, then E9 with E10.
E1 and E4 are done alone, as others build on them.

**What is realistic for 0.8.** E1 to E5 and E7 are low risk: free parameters, tested here. E6 is medium risk: enough
data, but the fit is still to do; if it misses its goal, amines are not released. E8 and E9 depend on the ones before.
0.8 also holds costing and heat integration, so the order of dropping is E8 first, then E9 with E6.

## 9. Limits and dangers

| Danger | Rule |
|---|---|
| A missing ion pair silently taken as zero | **refuse** when both ions are main ones (above 0.1 mol/kg; the limit is a proposal); otherwise warn and name the pair |
| Too concentrated: Pitzer's error grows fast outside its data | each pair keeps its largest molality: warn above it, refuse above 1.5 times (a proposal) |
| Temperature: many pairs are known at 25 °C only | warn beyond 15 to 35 °C for those; strict mode refuses |
| A second solvent (ethanol, glycol) with Pitzer | **refuse** above 1 mol% on a salt-free basis (a proposal); offer electrolyte NRTL when it exists |
| Amine strength, loading or temperature outside the fit | warn; **refuse** any amine or blend that was not fitted |
| Two liquids with salts | **refuse** (found by a stability test beside methanol and ethanol) |
| CO2 with MDEA on equilibrium stages: far too much CO2 absorbed | a warning on every such column, with the reason |
| pH taken as a meter reading | the convention stands next to the number; no pH without water as the main solvent |
| Feed not electrically neutral | cannot be typed with apparent components; My data and reactions are checked |
| Redox, corrosion, trace metals, scaling rates | not covered, said in the method's description |

## Effect on existing work

None for projects without electrolytes. New: a data file with the USGS notice, a project format number, about 12 new
apparent components (AGENTS.md rule 8; list in the decision file). `docs/METHOD_SELECTION.md` rule 5 and its tables
change with E4 and E9.

## Alternatives considered

- **Electrolyte NRTL first**, as Aspen Plus does. One model for everything, but nearly every salt must be fitted first, and
  it was the less accurate in both cases tested. It stays second.
- **Extended UNIQUAC first.** Attractive (one consistent set for salts and amines), but its full parameter tables could
  not be opened. Papers 5 and 6 may change this.
- **Calling PHREEQC or Reaktoro from CHEPTA.** PHREEQC is free to use, but it has no columns and no
  mixed solvents; Reaktoro is LGPL. Used for checking only.
- **True species as stream components.** See section 5.
- **Only the amine model.** The fastest way to amine columns, but no salts, acids or caustic, and the ion solver is
  needed anyway.
