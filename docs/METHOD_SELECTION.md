# Choosing the property method

A calculation is only as good as its property method, and a test only means something if it uses
the method an engineer would choose for that mixture. Every new test, benchmark and example
first chooses the method by the rules below. A test that uses a method outside its recommended
domain on purpose (to check an error message, or a code path that must work for any method)
says so in a comment.

Skills that apply this page: [fitting-model-parameters](../ai/skills/fitting-model-parameters/SKILL.md) for a fit or a
data question, [building-a-process-simulator](../ai/skills/building-a-process-simulator/SKILL.md) for a failing or
suspect simulator result.

## The rules

From the decision trees of Eric Carlson (Aspen Technology) and the heuristics that follow
them, as presented in the Northwestern University *Chemical Process Design Open Textbook*, page
"Property package", revision 4210
(https://processdesign.mccormick.northwestern.edu/index.php/Property_package, free to read; the
page credits the trees to Carlson without a reference to his original article). The page lists
Towler and Sinnott (2012), Chaves (2015), Ulrich (1984) and Walas (1990) as its references.
Read on 2026-10-09:

1. **Polar or not?** Water, alcohols, acids, ketones, esters, ethers, amines and chlorinated
   solvents are polar. Hydrocarbons and the light gases are not. In gas processing, cubic
   equations of state are used with N₂, CO₂, H₂S, CO, O₂, Ar and H₂ (the Cavett problem uses
   Peng–Robinson with them).
2. **Nonpolar, real components:** Peng–Robinson or SRK, at any pressure. Use fitted k_ij where
   they exist.
   - **Light gases with polar components** (methanol from syngas, CO + 2 H₂ or CO₂ + 3 H₂; hydrogenations): the
     equation of state, as gas-phase reactors and synthesis loops are simulated (for example the DWSIM methanol
     synthesis tutorial, Peng–Robinson; https://dwsim.org/tutorials/en/advanced/07-methanol-synthesis.html, read on
     2026-10-23). An activity model cannot hold the gases: Modified UNIFAC 2.0 has no groups for H₂ or CO, NRTL and
     UNIQUAC no pairs, and an activity model with a cubic vapour (γ-φ) needs every liquid component below its critical
     temperature, as H₂ (33 K) and CO (133 K) are not (dissolved gases need Henry's law, which CHEPTA has for ten gases
     in water: below). CHEPTA refuses them with that remedy; the "ideal" model (Raoult's law) too, where the gas's
     vapour-pressure curve, extrapolated far above its critical temperature, has no finite value (hydrogen above about
     150 K). The polar liquid alone (the methanol–water column) is where
     an activity model is more accurate; PSRK, which puts UNIFAC with gas groups inside an equation of state, would do
     both and is not in CHEPTA yet (step 4).
   - **Gases dissolved in water** (an absorber, a stripper; proposal 0017, the maintainer, 2026-11-04): an activity
     model with water as the only solvent treats the gases that have a Henry's law constant in water (H₂, N₂, O₂, CH₄,
     C₂H₆, Ar, CO, CO₂, H₂S: IAPWS G7-04; ethylene: Sander 2023) as Henry components, f = H x, with water by Raoult's
     law; a mixed solvent is refused. Peng–Robinson or SRK with a light gas and a polar liquid runs only where each such
     pair has a k_ij, with a warning, as the DWSIM Property Packages Guide advises ("Sour gas (with H2S, CO2): PR with
     kij ... Set binary interaction parameters"; Peng–Robinson "performs poorly for water/alcohol mixtures";
     https://dwsim.org/tutorials/en/reference/property-packages-guide.html, read 2026-11-04). Sour water (NH₃ with H₂S
     or CO₂) and amines need an electrolyte model ("Sour water (NH3, H2S, CO2): Sour Water ... Specialized for gas
     treating", the same guide): not in CHEPTA yet (methods track M5), so refused.
   - **CO₂ and H₂ dissolved in methanol + water at high pressure** (the condensate of a methanol plant's separator;
     docs/decisions/2026-11-20-01-co2-methanol-water.md): **PR + gE (MHV1)**. Against the measured ternary data of the
     ThermoML Archive (`validation/co2_methanol_check.mjs`, `test/co2-methanol-water-solubility.test.js`), in a 1:1
     (molar) methanol + water solvent at 313.75 K, PR + gE (MHV1) is +9 % in the CO₂ solubility and PR or SRK with the
     k_ij of the three pairs +77 % (Xia et al. 2004, doi 10.1021/je049803i); with H₂ in the gas, PR + gE (MHV1) meets
     the measured bubble pressures within 12 % (AAD) and PR with k_ij is +132 % on average, as H₂ + methanol has no
     k_ij (Bezanehtak et al. 2004, doi 10.1021/je0301491). Each binary k_ij follows its own data; the error is the
     mixture's. SRK + gE (MHV1) has no CO₂ + water set, and nitrogen + methanol has no set in either rule (no ThermoML
     liquid + gas data): with nitrogen in the mixture PR + gE (MHV1) refuses, and PR with k_ij runs with the known
     issue that states these errors.
3. **Polar, no electrolytes, below 10 bar, with interaction parameters:**
   - an activity model: NRTL or UNIQUAC, or Wilson when there is only one liquid (`WILSON`, proposal 0016; ChemSep's
     Wilson set, tier databank, 165 pairs, and Wilson pairs of one's own in My data);
   - for the vapour, the ideal gas at low pressure, or an equation of state.
4. **Polar, above 10 bar:** PSRK, or a cubic equation with Wong–Sandler or MHV2 mixing rules.
   CHEPTA's rule of this kind is MHV1 in the PSRK form, "PR + gE (MHV1)" and "SRK + gE (MHV1)" (proposal 0018): an
   EoS/gE mixing rule, which Privat and Jaubert (Fluid Phase Equilib. 567 (2023) 113697, open access, CC BY 4.0,
   eqs. 25-27, p. 8) show to be a k_ij(T, z), the form that "k_ij(T) coefficients cannot accurately model" for "the most
   complex mixtures involving polar and associating compounds" (section 3.4, p. 8; as quoted in docs/decisions/2026-11-06-02-mhv1.md). It is only as good as its pairs' NRTL
   sets (the table below lists them). PSRK itself, Wong–Sandler and MHV2 are not in CHEPTA.
5. **Electrolytes** (salts, ionized acids and bases): electrolyte NRTL or Pitzer. CHEPTA has both, for water; you choose, and nothing switches by itself:

   | Solution | Method | Why |
   |---|---|---|
   | salts, acids, caustic to medium strength (HCl 18 %, HNO3 34 %, H2SO4 33 %, NaOH 24 %, KOH 31 %, NaCl to saturation) | **Pitzer, `"PITZER"`** | the more accurate, above all in heats |
   | stronger acid or caustic that boils, is flashed or evaporated: HCl to 38 %, HNO3 to 70 %, H2SO4 to 73 %, NaOH and KOH to 53 %, CaCl2 to 53 % | **electrolyte NRTL, `"ENRTL"`** | Pitzer refuses them; boiling points within 1 to 4 K, HCl pressure 6 %, HNO3 pressure 12 % on average |
   | hot nitric acid above 30 % | electrolyte NRTL | the heat of the Pitzer method is up to 25 J/g off and more |
   | H2SO4 above 73 %, HNO3 above 70 % | either: heat only | no vapour calculated |
   | NaOH above 45 % below 100 °C, vapour pressure | electrolyte NRTL, with care | measured values disagree by 50 % |
   | salts in water with ethanol or methanol above 1 mol % | electrolyte NRTL | NaCl, KCl, CaCl2, potassium acetate up to dry alcohol, sulfates and carbonate as far as measured; other salts to 5 mol % as an estimate ([decision](decisions/2026-12-31-05-salts-with-alcohol.md)) |

   Decision: [2026-12-31-01](decisions/2026-12-31-01-electrolyte-nrtl.md). **Pitzer** is for water
   with salts, strong acids, caustic, dissolved gases and organic acids ([models/electrolytes.md](models/electrolytes.md)): flashes, evaporators, exchangers, valves and pumps.
   - Give it to the units that the salt passes (`method`), or to the whole flowsheet; units without salt keep NRTL or Peng–Robinson.
   - At most 1 mol % of another substance (ethanol, sugar): the model does not know how salt acts on it. For ethanol and methanol take electrolyte NRTL.
   - Heats of dilution and neutralisation are calculated (step E5); the vapour is an ideal gas. Crystals of 14 salts fall out by themselves (step E8). Reactors: a neutralisation needs no reaction, slow reactions get the phase "in water" (step E7), with either method. Not for columns yet.
   - Refused as too strong at 25 °C: above 47 % H2SO4, 32 % NaOH, 40 % KOH, 25 % HCl, 43 % HNO3 ([models/electrolytes.md](models/electrolytes.md#heat)).
   - Stronger, up to 100 % H2SO4, 38 % HCl, 77.8 % HNO3, 52.6 % NaOH and 50.9 % KOH: as a feed alone in water, with its heat only. Mix it (also in a reactor with other feeds), cool it, pump it; no drum, evaporator or pH before it is diluted ([models/electrolytes.md](models/electrolytes.md#strong-feeds)).
   - The pressure of HCl over hot acid is right within 15 % from 3.8 to 6.5 mol/kg. Do not trust that of ammonia over strong caustic (2 to 3 times too low).
6. **Reduced temperature** by Kay's rule, Tr = T / Σ zᵢ Tc,ᵢ:
   - above about 0.75 (with no second liquid expected): an equation of state;
   - below it, for **polar** mixtures: an activity model for the liquid;
   - below it, for **nonpolar hydrocarbons**: Peng–Robinson or SRK, as rule 2 (the maintainer, 2026-10-29, on the
     benzene + toluene benchmark column: "I was expecting Peng Robinson for the hydrocarbons"). The source gives both
     here: its decision tree sends nonpolar real components to an equation of state, and its heuristics 3 and 4 give a
     solution model below 0.75 (Wilson "for C4-C18 hydrocarbons" and "for aromatics"). Its heuristic 8 says when the
     choice matters: where the infinite-dilution activity coefficients are all below 1.3 and there is no azeotrope,
     many models are reasonably accurate (benzene + toluene: about 0.98 with NRTL, and the bubble points of NRTL, SRK,
     Peng–Robinson and Raoult's law at the ChemSep Book's ten stage compositions are within 0.45 K of the book's).

   Activity models can be stretched, with growing error, to about 0.9.
7. **Two liquids:**
   - NRTL and UNIQUAC describe them; Wilson can't (it gives one liquid whatever the parameters). In CHEPTA a Wilson
     system warns at every result where a pair's NRTL (else UNIQUAC) set predicts two liquids at that temperature, and
     the column refuses to look for two liquids (phases "VLL") with Wilson (proposal 0016).
   - A cubic equation of state with the classical mixing rule is not chosen where a second liquid
     forms. Since proposal 0030 (the maintainer, 2026-12-03) the engine computes two liquids with it too, and the result
     warns that the rule is not reliable for their compositions (CO2 + water at 25 °C on PR with its fitted k_ij: 6.9-7.8
     times the measured water in liquid CO2; test/eos-three-phase.test.js). For water + hydrocarbons and a gas with a
     polar liquid: PR or SRK + gE (MHV1) with an NRTL pair fitted to two-liquid data (rule 4); CPA later (roadmap M3).
8. **Physical sense:** no temperature below the melting point of a component that is present
   (it would freeze), and parameters used within the temperature range they were fitted to where possible. Outside
   it the engine continues a record with a warning (2026-11-13, DATA_RULES section 3, "Ranges"): a result that carries
   such a warning is an extrapolation, not data; prefer a method whose records cover the conditions.
   **A pure component** below its triple point (its melting temperature where no triple point is recorded) is a
   different case from a mixture (the maintainer, 2026-11-13): its stable phase is the solid, so a pure-component
   property, a pure saturation state or a normal boiling point there says so in its warning; a normal boiling point
   below the triple point is "none, the component sublimes at this pressure" (carbon dioxide). In a liquid mixture
   nothing changes: a component below its melting point uses the supercooled liquid as its reference state.

## Another method in one unit

Every unit may have a property method of its own (the maintainer, 2026-12-29; how it works: [models/flowsheet.md](models/flowsheet.md#a-units-own-property-method)). Choose each unit's method by the rules above, for what flows through that unit.

| Plant | Flowsheet | Units with their own method |
|---|---|---|
| Brine, caustic or acid beside an organic section | Pitzer: the units the salt passes (rule 5) | NRTL or Peng–Robinson: the rest. A stream with salt is refused there |
| Wet gas, then compression of the dry gas | NRTL, water with dissolved gases (rule 2, Henry's law) | Peng–Robinson: compressors, coolers, valves (rule 2) |
| Gas-phase reactor and its loop, then distillation of the polar products | Peng–Robinson or SRK, with or without MHV1 (rules 2 and 4) | NRTL or UNIQUAC: the columns and drums at low pressure (rule 3) |
| One drum or column with two liquids | the method of the rest | NRTL with a set fitted to liquid-liquid data (rule 7) |

- **Put the border where the pressure is low.** Between two methods only the enthalpy is carried over, so the next unit sees another temperature. For CO2 at 1.1 bar NRTL and Peng–Robinson differ by 1.3 K, at 20 bar by 22 K, because the ideal gas of NRTL does not see the pressure.
- **Give neighbours the same method.** Then nothing is converted between them. A liquid at its boiling point in one method can hold a little vapour in the other; a pump then refuses it, and says so.
- **With gases and an activity model in the flowsheet,** a Peng–Robinson or SRK vapour (`vapour`) narrows the difference to units with that equation; not with Henry's law, which needs the ideal gas.

Example: `examples/own-method-co2-compression.chepta.json`, CO2 from a fermenter to 20 bar. Water condenses and CO2 dissolves in it at 1.1 bar: NRTL with Henry's law. The dry gas is compressed: Peng–Robinson.

## When in doubt: what other simulators do

The maintainer, 2026-11-04: "check again what the other simulators are doing where you have a doubt, put this as a
method in fact". Where the rules above leave a case open, or a choice would refuse a calculation engineers routinely
make (a method, a refusal, a default), check how other simulators handle it before deciding:

1. **Which simulators:** those whose documentation anyone can read for free: DWSIM (its Property Packages Guide and
   tutorials), ChemSep and COCO (The ChemSep Book, the COLAN forum where its authors answer), and open method guides
   (the Northwestern open textbook above). Commercial manuals behind a login are not cited (AGENTS.md rule 1).
2. **What to record:** the page, the date it was read, and the sentences that decide the case, quoted, in the
   decision file and in this page when it changes a rule.
3. **What it decides:** whether a calculation is offered, refused or offered with a warning. Another simulator's
   practice never replaces the sources of the numbers: parameters still come from open data or databanks, and every
   method is still tested against an independent calculation and open data.
4. **Where they differ from CHEPTA's rules,** say so and give the reason (CHEPTA refuses where its parameters cannot
   support the result; another simulator may leave that judgement to the user).

Checked so far:

| Case | Other simulators (read 2026-11-04) | CHEPTA |
|---|---|---|
| Gases dissolved in water (absorbers) | DWSIM's base property package carries Henry's law constants (`UseHenryConstants`, DWSIM class library, https://dwsim.org/api_help/html/P_DWSIM_Thermodynamics_PropertyPackages_PropertyPackage_UseHenryConstants.htm) | an activity model with Henry's law for the gases with an open constant (IAPWS G7-04, Sander 2023), proposal 0017 |
| A light gas with a polar liquid in Peng–Robinson or SRK | DWSIM Property Packages Guide (https://dwsim.org/tutorials/en/reference/property-packages-guide.html): "Sour gas (with H2S, CO2): PR with kij ... Set binary interaction parameters"; "For PR/SRK with strongly polar or quadrupolar compounds (CO2, H2S), the kij values matter"; "Peng-Robinson is excellent for hydrocarbons and gases, but performs poorly for water/alcohol mixtures" | offered, with a warning, where the pair has a k_ij; refused without one; **carbon dioxide + water and carbon dioxide + methanol** with the temperature-dependent k_ij = a + b/T fitted to ThermoML data (held outside its data range, joined to it smoothly over 10 K, the maintainer, 2026-12-12, docs/decisions/2026-12-12-01-kij-hold-at-range-end.md), with a fit-quality known issue (CO2 + water: 14-15 % in P, 10-11 % in solubility; CO2 + methanol: 7 % in P, 13 % in solubility; the maintainer, 2026-11-06; docs/decisions/2026-11-06-01-kij-temperature.md). A temperature-dependent k_ij is established practice (Privat and Jaubert, Fluid Phase Equilib. 567 (2023) 113697; PPR78's k_ij(T)); DWSIM's Peng-Robinson package takes a constant k_ij (PengRobinson.vb, commit 1abf72d). ChemSep's constant k_ij of CO2 + water stays refused in a liquid (not usable, 2026-11-05) |
| A light gas with a polar liquid above 10 bar: a cubic equation with a gE mixing rule (rule 4) | DWSIM (read 2026-11-10): its class library lists no EoS/gE property package (no PSRK, MHV or Wong–Sandler; https://dwsim.org/api_help/html/N_DWSIM_Thermodynamics_PropertyPackages.htm, which lists PengRobinsonPropertyPackage, PRSV2PropertyPackage, PRSV2VLPropertyPackage, SRKPropertyPackage among others), and its Property Packages Guide (the page above) gives "PR or PRSV2" for hydrocarbons at "High pressure (> 100 bar)" ("PRSV2 has better accuracy for polar species") and "PR with kij" for sour gas, with no pressure condition. The open thermo library (Caleb Bell) has a PSRK class, against which CHEPTA's rule is tested (docs/decisions/2026-11-06-02-mhv1.md) | the advisor recommends "PR + gE (MHV1)" or "SRK + gE (MHV1)" above 10 bar where every gas + polar pair of the mixture has an NRTL set the rule can use (one fitted inside the rule, else the databank's), and gives the engine's refusal where one has none; PR or SRK with k_ij stays what runs unless the user switches. CHEPTA follows the method guide's rule 4 and its 10 bar where DWSIM offers no gE rule at all (docs/decisions/2026-11-10-04-mhv1-followups.md) |
| Sour water (NH3, H2S, CO2 in water), amines | the same guide: "Sour water (NH3, H2S, CO2): Sour Water ... Specialized for gas treating"; "Aqueous electrolytes: Electrolyte NRTL" | refused until the electrolyte methods (roadmap M5) |
| A dimerizing acid (acetic acid) in a distillation column (read 2026-11-12) | ChemSep offers the vapour's association on the stages: The ChemSep Book (2nd ed., 2006, public domain, section 10.1.5, pp. 134-135): "Hayden-O'Connell ... You must input the association parameters" and "Chemical theory This is an extension of the Hayden O'Connell virial model that takes into account the association between molecules". DWSIM's Property Packages Guide (the page above) has "Acid/water \| NRTL or UNIQUAC \| NRTL is the safer default" and names no vapour-association model; its class library lists none | the rigorous and the shortcut column with NRTL or UNIQUAC and the chemical theory on every stage (monomers and dimers, the vapour's enthalpy with the dimerization enthalpy), as the flash; not switched off, because the pairs with acetic acid were fitted with it (the same column without it: 0.869 instead of 0.960 water in the distillate) (docs/decisions/2026-11-11-08-acetic-acid-columns.md) |
| A dimerizing acid with two liquids (water + acetic acid + an entrainer; read 2026-11-12) | Pirola et al., Chem. Eng. Trans. 32 (2013) 1897 (free to read, https://www.aidic.it/cet/13/32/317.pdf, section 2) computed "the phase equilibria (vapor-liquid and vapor-liquid-liquid) of the ternary system water/acetic acid/p-xylene" with modified UNIFAC and "the Hayden-O'Connel correlation to take into account the acetic acid association" (PRO/II) | the three-phase flash, the heater and the columns' stages (distillation, absorber, stripper) with the chemical theory and two liquids (docs/decisions/2026-11-12-02-acid-chemical-theory-vlle.md) |
| A pair with no NRTL or UNIQUAC parameters (read 2026-11-13) | DWSIM (source, GPL-3.0, commit 1abf72d of 2026-07-17): `PropertyPackage.vb` has `AutoEstimateMissingNRTLUNIQUACParameters As Boolean = True`; `PropertyPackages/NRTL.vb`, `EstimateMissingInteractionParameters`, regresses the pair's A12, A21 ("ipset.Value.alpha12 = 0.2") to UNIFAC activity coefficients at "T1 = 298.15" and x = 0.25, 0.5, 0.75 ("unifac.GAMMA_MR(T1, New Double() {0.25, 0.75}, ...)"), and gives a pair with a component whose "Normal_Boiling_Point < 200" the values 0.01, 0.01. Aspen Plus is said to offer an estimate by UNIFAC, but its documentation is not open and was not read | estimated, as DWSIM, from Modified UNIFAC 2.0 (open, CC BY 4.0) over x = 0.001-0.999 at the pair's boiling range, labelled "predicted" with a warning in every result; ideal with a louder warning where a component has no groups; a light gas without groups refused (an equation of state is its method); refused in the strict range mode (docs/decisions/2026-11-13-05-missing-pairs-estimated.md) |
| Vapour + two liquids with a cubic equation of state (read 2026-12-03) | the thermo library (Caleb Bell, MIT), `thermo.flash.FlashVLN`: "A three-phase flash of butanol, water, and ethanol with the SRK EOS without BIPs" (its docstring), Michelsen's stability test and successive substitution for N phases; its phase identification defaults to the PIP (`BulkSettings`, `VL_ID=VL_ID_PIP`) | the T-P, P-H, P-S and vapour-fraction flashes return vapour + two liquids with PR and SRK, classical or + gE (MHV1), the vapour named by the PIP and Kay's pseudo-critical temperature together; checked against `FlashVLN` on the same constants (proposal 0030; docs/decisions/2026-12-02-06-eos-three-phase-flash.md). The column stages keep one liquid with an equation of state |
| Two liquids in a column: a second liquid in the feed, or a split that forms on the stages (read 2026-11-14) | DWSIM (source, GPL-3.0, commit 1abf72d): the rigorous column takes each stage's K-values of one liquid, `DW_CalcKvalue(x, y, T, P)` (`RigorousColumnSolvers/NewtonRaphson.vb`), unless the property package sets `ShouldUseKvalueMethod2` or `3` (default `False`, `PropertyPackage.vb`; no package in `DWSIM.Thermodynamics/PropertyPackages` overrides it); its condensers are `Total_Condenser`, `Partial_Condenser`, `Full_Reflux` (`RigorousColumn.vb`), with no decanter or free-water option. ChemSep (The ChemSep Book, 2nd ed., 2006, public domain): "the mixed K-value model", "treat the two liquid phases as a single phase with thermodynamic properties defined by an appropriate averaging of the two liquid phases present" (section 13.7.2, pp. 229-230); its flash "deals only with two different phases leaving, a vapor and a liquid" (chapter 12, p. 183) | the mixed K-value model on the stages with phases "VLL" (as ChemSep), and a decanter condenser; proposal 0024 (draft) adds a warning for a feed with two liquids, a bypass of a small second liquid to the distillate or the bottoms, and a smooth crossing of the two-liquid region, which neither simulator documents |
| A component above its critical temperature, dilute in an activity-model liquid (ethylene oxide in water at 200 °C; read 2026-12-09) | DWSIM (source, GPL-3.0, commit 1abf72d): `ActivityCoefficientBase.vb`, `DW_CalcFugCoeff`, for T_r ≥ 1.02 "If UseHenryConstants And HasHenryConstants(...) Then ... lnfug(i) = Log(hc / P) Else lnfug(i) = Log(AUX_PVAPi(i, T) / (P))" (Henry's constant, else the vapour-pressure equation evaluated above T_c, without the activity coefficient), interpolated between 0.98 and 1.02 T_c; `PropertyPackage.vb`, `AUX_HVAPi`, "If Tr >= 1 Then Return 0.0#"; no dilute or temperature limit. The thermo library's `GibbsExcessLiquid` (MIT): "above the critical point, there is no definition for what vapor pressure is ... extrapolation in the supercritical ... region is critical", with `henry_components` as the alternative. The ChemSep Book (2nd ed., 2006, public domain, pp. 127-129, 138, 146): no supercritical rule for the gamma-phi K-values, the liquid enthalpy -ΔH_vap(T) (0 at T_c), liquid densities from Peng-Robinson above T_c | **proposal 0033 (accepted 2026-12-09; built)**: the hypothetical liquid, f = x γ P_sat with the vapour-pressure record continued above T_c and ΔH_vap = 0 there, the activity coefficient kept, with an ideal-gas vapour only; within 1.2 T_c and a summed mole fraction of 0.05, with a warning that names it; refused outside, in the strict mode and with an equation-of-state vapour. CHEPTA bounds and names what DWSIM leaves to the user, because no open data checks it (docs/decisions/2026-12-09-02-r2-dilute-supercritical.md) |
| Gas-liquid flow in a pipe (read 2026-11-10) | DWSIM's pipe segment offers Lockhart-Martinelli and Beggs-Brill. Its LockhartMartinelli.vb (DWSIM.UnitOperations/FluidFlowCorrelations, GPL-3.0) takes Chisholm's form with C = 20 whatever the regimes ("fi_Ltt = 1 + 20 / X + 1 / X ^ 2"), each phase alone with its own friction factor and the pipe's roughness ("fsl = FrictionFactor(Re_SL, D, k)"), and the elevation with the no-slip holdup ("dPg = (Cg * rhov + Cl * rhol) * g * Math.Sin(teta) * L", Cg = Vsg / Vm) | Lockhart-Martinelli in Chisholm's form with C by the regimes (5, 10, 12, 20; Filip et al. 2014, eq. 17; ANL/CP-74646, Table 1), each phase alone with the block's friction factor and the roughness, as DWSIM; the no-slip holdup for elevation and acceleration, as DWSIM, with a warning on an elevation change; fittings, two liquids and choked flow refused (proposal 0020, step 4; docs/decisions/2026-11-10-06-pipe-two-phase.md). Beggs-Brill: later |

## What this means for CHEPTA today

| Mixture | Method in CHEPTA | Status |
|---|---|---|
| Hydrocarbons and light gases, any pressure and reduced temperature | Peng–Robinson or SRK with the databank's k_ij (0 where it has none, with a warning) | covered |
| Polar liquids below 10 bar | NRTL or UNIQUAC with fitted or databank pairs; ideal-gas or PR/SRK vapour | covered where the pairs exist (docs/DATA_WANTED.md); a missing pair estimated from Modified UNIFAC 2.0, with a warning (2026-11-13) |
| Polar liquids below 10 bar, one liquid | Wilson with pairs fitted to ThermoML data (332 sets) or ChemSep's databank pairs; ideal-gas or PR/SRK vapour | covered where the pairs exist (roadmap M1, proposal 0016); refused or warned where two liquids form |
| Polar mixtures above 10 bar | (PSRK, MHV2, Wong–Sandler, CPA) | **SRK/PR + gE (MHV1)** with NRTL (proposal 0018, the maintainer, 2026-11-06; `mixing: "MHV1"`): pairs fitted inside the rule (CO + methanol and H2 + water within the 5 % gate; H2, CO2 and CH4 + methanol, CO and CH4 + water, and with PR CO2 + water, with fit-quality known issues; the water pairs but CO2 + water fitted to IAPWS G7-04) or the databank's NRTL sets; a light gas with a polar liquid without a set is refused (CO2 + water with SRK, nitrogen + ethanol). Against the k_ij fits on the same ThermoML data: better for every gas in methanol, and with PR for CO2 + water (11.4 % in P against 13.8 %); CHEPTA-Lab's separator runs under PR + gE (MHV1) (docs/decisions/2026-11-06-02-mhv1.md). Water's association: CPA, roadmap M3 (Privat and Jaubert 2023, section 3.4). PSRK's and MHV2's group tables are not open; CPA: roadmap M3 |
| Water + hydrocarbons (two liquids) | (CPA, or a free-water approach) | **PR or SRK + gE (MHV1)** where the water + hydrocarbon pair has an NRTL set fitted to two-liquid data (water + cyclohexane: the three-phase temperature at 101.325 kPa 69.61 °C, measured 69.8 °C; water + ethanol + cyclohexane: the first bubbles of Gomis et al.'s two liquids 1.5-4.3 K above the measured; proposal 0030); PR or SRK with k_ij computes the two liquids and warns (CHEPTA has no water + hydrocarbon k_ij); CPA: roadmap M3 |
| Electrolytes | (eNRTL, Pitzer) | **Electrolyte NRTL** in water for strong acid and caustic, and for salts in water with methanol or ethanol (step E11; docs/decisions/2026-12-31-01-electrolyte-nrtl.md, 2026-12-31-05-salts-with-alcohol.md). **Pitzer** in water: the flash, evaporators and the other units that only heat, press and split (proposal 0035, step E4; docs/decisions/2026-12-30-05-electrolyte-flash.md). NaCl brine within 0.2 % in vapour pressure to 130 °C; heats of dilution and neutralisation (docs/decisions/2026-12-30-11-electrolyte-heats.md). Reactors, with both (docs/decisions/2026-12-31-02-ion-reactions.md). Columns, with both; CO2 on equilibrium stages is far too good (docs/decisions/2026-12-31-03-ion-columns.md). Mixed solvents: later; ionic liquids: M6 |
| Polymers | (Flory–Huggins, PC-SAFT) | **not available**; planned: roadmap M4 |

## Two liquids: extraction and decanting (proposal 0015, Part I, section 6)

- **Method:** NRTL or UNIQUAC. Only the liquid's activity coefficients set the two liquids, so the vapour model does
  not matter for a liquid-liquid calculation. With the acid chemical theory, the vapour-liquid-liquid flash and the
  columns' stages hold two liquids too, the vapour of monomers and dimers in equilibrium with both
  (docs/decisions/2026-11-12-02-acid-chemical-theory-vlle.md).
- **Parameters:** a binary fit reproduces its own pair, not a ternary. Where the pairs were fitted to binary data only,
  check the ternary's tie lines first. Water + acetic acid + ethyl acetate: the default sets miss the measured tie lines
  by up to 0.16 in mole fraction in the ester-rich liquid. For extraction, choose the jointly fitted sets
  `fitted-lle-roque2018` of all three pairs together (`sets`; validation/python/fit_ternary_lle.py). They follow the
  tie lines and still follow each pair's binary data.
- **Fit targets** (the maintainer, 2026-10-29): each record's stated uncertainty, per system, with the solute in view;
  0.01 in mole fraction is not a target for every system.
- **No measured tie lines:** Modified UNIFAC 2.0 gives a prediction (tier "predicted"), to be compared with what data
  there are.

## Where the rules are applied

- **MHV1 as a choice** (proposal 0018; docs/decisions/2026-11-10-03-mhv1-interface.md): "PR + gE (MHV1)" and "SRK +
  gE (MHV1)" are chosen where a method is chosen: the Model selector of the workbench and the flowsheet's Method page
  (the equation list), a column's own method, `thermo.mixing` of a project, of `CHEPTA.run` and of the command line and
  MCP tools (`thermo: { model: "PR", mixing: "MHV1" }`), and `system({ model, mixing: "MHV1" })`. Each pair takes the
  first of a set fitted inside the rule, the databank's NRTL set, else g^E = 0 with a warning; a light gas with a polar
  liquid without a set is refused, and the interface shows the engine's reason. Also in a heat exchanger stream's own
  method and the Charts workspace's Equation list (docs/decisions/2026-11-10-04-mhv1-followups.md). The Library lists
  each set fitted inside the rule (`library.sets(a, b, "PR", { mixing: "MHV1" })`) with its source, tier and fit quality,
  and the Sources browser names what uses each source.

- **The flowsheet test suite** (docs/FLOWSHEET_TESTS.md): every generated case is checked
  against rules 2–8 before it is accepted (`method_check` in
  `validation/python/reference_flowsheet_suite.py`). Draws that fail are rejected and listed
  with the reason.

## The method advisor

`src/thermo/method-advice.js` applies rules 1–4 to every system:

- `system(...).info.advice` holds a note when the method is not the recommended one for the
  components, for example Peng–Robinson with water + ethanol. Calculation results carry the note
  in their `warnings`.
- An activity model above about 10 bar gets a note at that pressure.
- **Above about 10 bar, a light gas (the gases of rule 1, and methane) with a polar component** (rule 4; the maintainer,
  2026-11-10): Peng–Robinson or SRK with k_ij, or an activity model, gets a note that recommends "PR + gE (MHV1)" or
  "SRK + gE (MHV1)", naming where each gas + polar pair's NRTL set comes from (fitted inside the rule, with its
  fit-quality warning, or the databank's set fitted at low pressure). It asks the engine first (`mhv1Availability` in
  `src/thermo/eos/system.js`): the note never recommends a rule the engine would refuse. Where the chosen equation's
  rule is refused but the other's runs (SRK with CO2 + water), it names the one that runs and gives the refusal; where
  both are refused (nitrogen + ethanol: no set in the rule or the databank), it says so with the engine's reason and
  recommends nothing. The pairs with a set fitted inside the rule (`src/data/mhv1.json`): with both PR and SRK, CO2,
  H2, CO and CH4 + methanol, and H2, CO and CH4 + water; with PR only, CO2 + water. With the rule itself chosen there is
  no such note.
- The workbench shows the note above the parameter sets in the Inputs panel, and on the
  flowsheet's Method page.
- `library.sets(...)` marks equation-of-state k_ij of pairs with a polar component
  `recommended: false`, and the Library says why.

The advice is a note, never a refusal: a person may compare methods on purpose.

## Older tests, reviewed (2026-10-09)

Written before these rules, these tests use an equation of state for polar liquids. Each now
says in a comment why it does so on purpose:

- `test/diagrams-any-model.test.js`: draws methanol + water, methanol + chloroform and
  methanol + acetone + chloroform with PR or SRK. It checks that the diagram code works with
  any method, not the method's accuracy.
- `test/benchmark-ethanol-dehydration.test.js`, `test/benchmark-ethyl-acetate.test.js`,
  `test/benchmark-methanol-synthesis.test.js`: PR and SRK k_ij fitted to polar pairs (proposal
  0004). They are kept to show how far a plain cubic equation is from the data, and labelled
  "not recommended" for the liquid. The recommended methods (NRTL, UNIQUAC; PSRK or MHV2 above
  10 bar) are tested elsewhere, or not available yet.
- `test/eos.test.js`, `test/eos-stability.test.js`: methane + water (+ nitrogen) with PR, as in
  gas processing for the water content of a gas. They check the messages and the refusal of a
  second liquid, not the liquid's accuracy.
