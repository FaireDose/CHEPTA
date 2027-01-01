# Ions in water: salts, acids and bases

Steps E1 to E5 and E7 to E11 of [proposal 0035](../../proposals/0035-electrolytes-and-ionic-reactions.md). Code: `src/thermo/electrolyte/`, `src/equilibrium/speciation.js`
and `ph.js`; data: `src/data/ions.json`, `src/data/pitzer.json`; tests: `test/electrolytes.test.js`, `test/speciation.test.js`; decisions:
[2026-12-29-03](../decisions/2026-12-29-03-ions-and-pitzer.md), [2026-12-29-06](../decisions/2026-12-29-06-ions-at-equilibrium-and-ph.md), [2026-12-30-05](../decisions/2026-12-30-05-electrolyte-flash.md), [2026-12-30-11](../decisions/2026-12-30-11-electrolyte-heats.md),
[2026-12-30-12](../decisions/2026-12-30-12-salt-crystals.md), [2026-12-30-13](../decisions/2026-12-30-13-strong-acid-and-caustic-feeds.md), [2026-12-31-02](../decisions/2026-12-31-02-ion-reactions.md), [2026-12-31-03](../decisions/2026-12-31-03-ion-columns.md), [2026-12-31-05](../decisions/2026-12-31-05-salts-with-alcohol.md), [2026-12-31-06](../decisions/2026-12-31-06-so2-in-caustic.md).

**On the screen, in steps:** [electrolytes-on-the-screen.md](electrolytes-on-the-screen.md).
**What it does today:** salts, strong acids, caustic, dissolved gases and organic acids in water: the pH, boiling points, flashes, heats of dilution and neutralisation, crystals of salts, the units of a flowsheet that heat, press, split and boil, [reactors](#reactors), and [columns](columns.md#columns-with-ions).
**What it does not do yet:** two liquids with salts, solvents other than [methanol and ethanol](#alcohols) beside water, the vapour of 98 % H2SO4 ([its heat is known](#strong-feeds)), crystals inside a column.

**Two ion models,** chosen by you: Pitzer (`"PITZER"`) and [electrolyte NRTL](#enrtl) (`"ENRTL"`) for strong acid and caustic. Where nothing else is said, this page describes Pitzer; the solver, the heats, the crystals, the reactors and the rules of the flowsheet are the same for both.

<a id="enrtl"></a>
## Electrolyte NRTL: strong acid and caustic

Decision, with all comparisons: [2026-12-31-01](../decisions/2026-12-31-01-electrolyte-nrtl.md). Code: `src/thermo/electrolyte/enrtl.js`; data: `src/data/enrtl.json` (made by `validation/python/enrtl_fit.py --write`), `src/data/enrtl-crystals.json` (`node validation/enrtl_crystals.mjs --write`);
test: `test/enrtl.test.js`; second calculation: `validation/python/reference_enrtl.py`; tables: `node validation/enrtl_table.mjs`.

```
chepta flash HCl=16 --t-c 25 --vf 0 --model ENRTL                    the pressures over 37 % acid
chepta run examples/hydrogen-chloride-from-acid.chepta.json          HCl gas boiled out of 37 % acid
```

| Up to, % by mass | HCl | HNO3 | H2SO4 | NaOH | KOH | CaCl2 | other salts |
|---|---|---|---|---|---|---|---|
| calculated | 38 | 70 | 73 | 54 | 53 | 53 | as measured, to saturation where its solubility is known |
| boiling point at 1 atm, largest error, K | 0.1 (azeotrope) | 0.8 | 3.7 | 2.8 | 0.8 (to 44 %) | 5 | 0.1 to 4.5 |

| Point | Rule |
|---|---|
| Numbers | two for each pair of ions, and the bound water: N places on the positive ion, filled in the share K a_w / (1 + K a_w). Each changes with temperature, from measured heats |
| Bound water of its own | HCl, HNO3, H2SO4, NaOH, KOH, LiCl, CaCl2, MgCl2; every other salt takes that of its positive ion; NH4+ salts have none |
| Pairs without a table of activities | follow the Pitzer numbers; the answer says so |
| Too strong | warning above the compared strength, refused above 1.25 times that; for a pair that is known no further than with Pitzer, never below Pitzer's limit |
| NaHCO3 with Na2CO3 | fitted together, with mixtures of the two after Pitzer: caustic with CO2 gives the same vapour within 0.4 mol % of the stream |
| Heat capacity | the fit keeps every salt in the range of the strongest solutions measured, also hot and in mixtures: 1.6 to 4.1 kJ/(kg K) for any two salts |
| Heat only | H2SO4 above 73 %, HNO3 above 70 % |
| Dissolved gases beside salts | as with Pitzer, the same numbers |
| My data | your own numbers for a pair of ions, for each ion model ([on the screen](electrolytes-on-the-screen.md#your-own-numbers-for-a-pair-of-ions)); in code `userData.ion_pairs`, `src/thermo/electrolyte/own-pairs.js` |

## Salts in streams, flashes and flowsheets

```
chepta flash NaCl=5 --p-kpa 101.325 --vf 0            boiling point: 105.88 °C, 5.91 K above water; pH and ions
chepta flash NaOH=3 CO2=2 --t-c 90 --p-kpa 101.325    what is liquid, what is vapour
chepta run examples/brine-evaporator.chepta.json      a plant
chepta run examples/acid-dilution-neutralisation.chepta.json    acid diluted and neutralised: temperatures and the cooler's duty
chepta crystals Na2SO4=2                              when it crystallises on cooling, which crystal, how much
chepta run examples/salt-crystallizer-nacl.chepta.json    salt from brine; glauber-salt-cooling: by cooling
chepta run examples/strong-acid-caustic-neutralisation.chepta.json    98 % acid and 50 % caustic into waste water
```

```js
const sys = CHEPTA.system({ components: ["water", "NaCl", "HCl"], model: "PITZER" });
sys.flash({ z, T, P });   sys.bubbleT(z, P);          // as with every method: T-P, P-H, P-S, vapour fraction, bubble and dew point
const s = CHEPTA.stream(sys, { flow_kg_h: { water: 900, NaCl: 100 }, T_K: 298.15, P_kPa: 101.325 });
CHEPTA.streamIons(sys, s)                             // pH, every ion with molality and activity, ionic strength
CHEPTA.flashSolution({ molality: { NaCl: 5 }, P_kPa: 101.325, VF: 0 })     // the request and the assistant's tool: flash_solution
```

In a flowsheet: `"thermo": { "model": "PITZER" }`, or `"method": { "model": "PITZER" }` in the units that the salt passes. On the screen: Method, "Salts in water (Pitzer)".

| Point | Rule |
|---|---|
| Components | whole salts: the 15 (disodium terephthalate, NaCl, KCl, NaOH, KOH, HCl, H2SO4, HNO3, Na2SO4, Na2CO3, NaHCO3, CaCl2, (NH4)2SO4, Na2SO3, NaHSO3), or the formula of two known ions (KNO3) |
| One mixture written in two ways | the same answer (NaCl + KNO3, or KCl + NaNO3) |
| What evaporates | water, HCl, HNO3, NH3, CO2, H2S, SO2, organic acids and small amounts of others. Never a salt, NaOH or H2SO4 |
| CO2 in brine | less dissolves than in water (salting out), from the ion data |
| Units | feed, product, mixer, splitter, heater, exchanger, valve, pump, pipe, compressor, expander, flash drum, component separator, evaporator, crystallizer, reactors except the Gibbs reactor |
| Refused before the solve | columns, extraction, Gibbs reactor, membrane |
| Beside NRTL or Peng–Robinson | allowed. Those units calculate as if the salt did not exist, and refuse a stream that carries it |
| Heat | dilution, neutralisation, dissociation and the heat capacity of the solution are calculated: a mixer gives the temperature. See [Heat](#heat) |
| Solids | crystals of salts fall out by themselves, see [Crystals](#crystals). A dry salt that has a crystal can be a feed |
| Vapour | ideal gas; a warning above 10 bar |
| Temperature | 0 to 200 °C for a liquid |
| A gas the feed does not name (CO2 over NaHCO3) | refused where it matters, with the way to write the feed: Na2CO3 + CO2 + H2O |

### How good it is

Average difference of the vapour pressure from measured values that no fit used (more, and the sources: [decision 2026-12-30-05](../decisions/2026-12-30-05-electrolyte-flash.md); before and after step E5: [2026-12-30-11](../decisions/2026-12-30-11-electrolyte-heats.md)):

| NaCl to 130 °C | NaCl + Na2SO4 | H2SO4 to 100 °C | NaOH, KOH to 40 °C | CaCl2 to 34 °C | CO2 over KCl | HCl, total |
|---|---|---|---|---|---|---|
| 0.2 % | 0.1 % | 0.7 % | 1.2 and 1.6 % | 2.7 % | 5 % | 0.9 % |

**Not good:** the pressure of HCl alone over boiling weak acid (half of the measured value at 1 to 2 mol/kg, where it is very small; 0.85 to 1.05 times from 3.8 to 6.5 mol/kg), HNO3 (fitted to three hot values; measured sets differ by 30 %), NH3 (10 % too low at
6.5 mol/kg in water; over 7 mol/kg NaOH the measured pressure is 2 to 3 times the calculated one, because the data have no number for how ions act on it). Each stands in the warning of the answer.

### Heat

Decision: [2026-12-30-11](../decisions/2026-12-30-11-electrolyte-heats.md). Code: `src/thermo/electrolyte/enthalpy.js`. All tables: `node validation/ion_heats_table.mjs`.

**There is no separate heat model.** The enthalpy is the temperature derivative of the Gibbs energy that also gives the vapour pressures and the pH. So what evaporates, dilutes or neutralises takes
the heat that belongs to it, and a recycle closes its balance.

**What is zero.** Only differences count, so the zeros are a choice. They are chosen to fit the rest of CHEPTA:

| Zero at 25 °C | Then follows |
|---|---|
| every gas and volatile substance as an ideal gas (as in all methods), also HCl and HNO3 | water, CO2, NH3, SO2, organic acids; Cl- and NO3- from the heat of dissolving the acid gas |
| dry NaCl, KCl, CaCl2, MgCl2 | Na+, K+, Ca+2, Mg+2 |
| pure liquid H2SO4 | SO4-2 |
| LiCl and NaBr in very much water (no dry salt was read) | Li+, Br- |
| H+ at every temperature | a convention that cancels |

Every other ion follows from its reaction: OH- from water, HSO4- from SO4-2, NH4+ from ammonia, HCO3- from CO2, the ion of an acid from the acid. Each ion has one value, whatever salt brought it: NaCl + KNO3 and
KCl + NaNO3, or HCl + NaOH and NaCl + water, have the same enthalpy. So NaOH, Na2SO4 and the others are *not* zero as dry salts; their numbers, used for the crystals, are in `validation/data/electrolytes/solids_nbs1982.json`.

| Salt, acid or base | Heat of dilution at 25 °C: average and largest difference, kJ/mol (largest heat) | How |
|---|---|---|
| NaCl, KCl | 0.04, 0.05 (2.0) and 0.05, 0.10 (2.0) | compared, not fitted |
| HCl, HNO3 | 0.01, 0.02 (8.2) and 0.03, 0.05 (2.8) | fitted |
| H2SO4 | 0.15, 0.37 (31.2) | fitted |
| NaOH, KOH | 0.04, 0.05 (2.0) and 0.05, 0.10 (4.4) | fitted |
| CaCl2 | 0.23, 0.49 (14.4) | fitted |
| Na2SO4 | 0.40, 0.83 (7.1) | compared, not fitted |
| Na2CO3, NaHCO3 | 0.11, 0.31 (6.3) and 0.02, 0.03 (0.7) | fitted; compared, not fitted |
| (NH4)2SO4 | 0.19, 0.56 (1.9) | fitted |
| MgCl2, K2SO4, nitrates, NH4Cl, bromides, LiOH, acetates of Na and K | 0.01 to 0.10 | fitted |
| every other pair (Na+ with HSO4-, formate, phosphates, other organic acids, bicarbonates of Ca ...) | not compared: the answer says so | from the numbers at 25 °C or from `pitzer.dat` |

Heat capacities of the solutions: NaCl 0.1 %, NaOH 0.5 %, KOH 1.1 % to 190 °C, Na2SO4 0.3 % to 177 °C, CaCl2 1.8 %, H2SO4 1.9 % on average. The heat of HCl or HNO3 with NaOH or KOH, 15 to 32 °C, 18 measured values: within 0.25 of 59 kJ/mol.

**Too strong.** At 25 °C the method warns above and refuses above these strengths, % by mass:

| | H2SO4 | HCl | HNO3 | NaOH | KOH | NaCl | CaCl2 | Na2CO3 |
|---|---|---|---|---|---|---|---|---|
| warning | 33 | 18 | 34 | 24 | 31 | 26 | 35 | 24 |
| refused | 47 | 25 | 43 | 32 | 40 | 34 | 45 | 32 |

Above "refused", H2SO4, HCl, HNO3, NaOH and KOH alone in water go on with their heat only: next section.

<a id="strong-feeds"></a>
#### Strong acid and caustic as feeds

Decision: [2026-12-30-13](../decisions/2026-12-30-13-strong-acid-and-caustic-feeds.md). Code: `src/thermo/electrolyte/strong.js`, `src/units/strong-feeds.js`; data: `src/data/strong-solutions.json`, made by
`python validation/python/strong_solutions.py --write`; second calculation: `reference_strong_feeds.py`; test: `test/strong-feeds.test.js`.

| | H2SO4 | HCl | HNO3 | NaOH | KOH |
|---|---|---|---|---|---|
| Heat only, % by mass | 49 to 100 | 24.7 to 38 | 43.1 to 77.8 | 32.4 to 52.6 | 40.2 to 50.9 |
| Heat of the solution, 25 °C | measured | measured | measured | measured | measured |
| Heat capacity | measured, -20 to 25 °C, some to 80 °C | measured, 15 to 30 °C | measured, 25 °C | measured, 15 to 30 °C | **assumed** (NaOH's, less 50 J/(mol K)) |
| Its likely error when hot | 5 % | 3 % | 3 % | 3 % | 6 % |
| Density | 0 to 100 °C | 0 to 100 °C | 0 to 100 °C | 0 to 100 °C | 15 to 150 °C |
| Viscosity | 0 to 80 °C | 0 to 25 °C, strong at 25 °C | 4 to 40 °C | 18 to 75 °C, above 36 % at 18 °C | 18 to 60 °C, above 11 % at 25 °C |

- **Temperature:** 0 to 120 °C, and below the boiling point. Outside it is refused.
- **Zero:** that of the ion model, so such a stream mixes with every other one and balances close.
- **Handover:** above its data the ion model is up to 12 J/g off the measured heats. Its value is kept at the handover and the difference fades out over 5 % by mass. No step: 0.1 J/g at most.
- **Hot, between "warning" and "refused":** where the ion model refuses a liquid above 75 °C that is also rather strong, the heat goes on the same way.
- **In the code:** the liquid of the answer has `aqueous.heat_only` `{ component, percent, density_kg_m3 }` beside the density and viscosity every salt solution has; its pH is null. `heatOnly(stream)` reads it.
- **Boiling:** old measured vapour pressures (1928) decide when to refuse and when to warn (within 10 K). They are shown nowhere as a result.

**Not known:** the heat capacity of phosphoric acid and its ions (the answer says so), and heats of mixing of organic acids with water: a dissolved acid counts as its pure liquid. At the border to NRTL the enthalpy is
kept; the temperature moves by less than 0.7 K for 1 mol % of an acid, because NRTL has a heat of mixing.

### Crystals

Decision, with all comparisons: [2026-12-30-12](../decisions/2026-12-30-12-salt-crystals.md). Code: `src/equilibrium/salt-crystals.js`, `src/thermo/electrolyte/crystals.js`; data: `src/data/salt-crystals.json`, fitted by `validation/python/salt_solubility.py`; test:
`test/salt-crystals.test.js`.

A crystal falls out when the product of the activities of its ions, and of the water in it, passes its solubility constant.

| Point | Rule |
|---|---|
| Calculated | NaCl, KCl, NH4Cl, K2SO4, (NH4)2SO4, NaHCO3, KNO3, gypsum; Na2SO4 with 0 and 10 H2O; Na2CO3 with 1, 7 and 10 H2O; CaCl2 with 6 H2O; Na2SO3 with 0 and 7 H2O, Na2S2O5 (see [SO2 in caustic](#so2)). Solubility within 0.2 to 2 % on average, KNO3 4 % |
| Estimate | disodium terephthalate |
| Stay dissolved, named in the answer | NaOH, KOH, NaNO3, CaCO3 and all others; double salts such as glaserite |
| Which crystal | the stable one, found by the flash; several at once are possible |
| Every flash | T-P, P-H, P-S and vapour fraction give crystals, boiling included, down to dry salt |
| Salts made by a reaction | NaOH + HCl gives crystals of NaCl if NaCl is among the components |
| What is left in solution | must be writable with the components: H2SO4 + CaCl2 gives CaSO4 and leaves HCl. The answer says what to add |
| Heat | that of the crystal: its ions minus the heat of dissolving (NBS tables), so crystallising, dissolving and evaporating fit together |
| Switch off | "Crystals of salts: stay dissolved", in a file `"solids": []` beside `"model": "PITZER"` |
| Temperature | warning more than 5 °C outside the compared solubilities, refused more than 60 °C outside |
| Organic acids (terephthalic, benzoic, succinic) | stay dissolved; the answer says so. Their solubility beside a salt is not in the data |

```js
CHEPTA.saltSolubility("Na2SO4", 298.15)      // { crystal: "Na2SO4·10H2O", mol_kg, mass_percent, heat_kJ_mol, ... }
CHEPTA.saltCrystallisation({ molality: { Na2SO4: 2 }, T_from_K: 323.15, T_to_K: 273.15 })     // the request salt_crystals
```

**How it is solved.** First the solution without crystals. If it is not saturated, that is the answer, the same digits as before. Otherwise the crystals, the ions and the vapour are found by Newton's method, and each answer is
tested: no crystal that is missing may be oversaturated. Where two crystals change places the temperature stands still, and the shares follow from the heat.

<a id="so2"></a>
### Sulfur dioxide in caustic

Decision, with all comparisons: [2026-12-31-06](../decisions/2026-12-31-06-so2-in-caustic.md). Measured values: `validation/data/electrolytes/sulfite_measured.json`; fit: `validation/python/sulfites.py`; comparison: `node validation/sulfites_table.mjs`; test: `test/sulfites.test.js`.

```
chepta flash NaOH=2 SO2=1.5 --t-c 55 --p-kpa 101.325       pH, sulfite and bisulfite
chepta run examples/sulfur-dioxide-scrubber.chepta.json               flue gas, caustic for pH 6.5, liquid sent round
```

| Point | Rule |
|---|---|
| In the liquid | SO2, HSO3-, SO3-2. Metabisulfite S2O5-2 is counted as HSO3- |
| Components | Na2SO3 and NaHSO3, or NaOH with SO2: the same answer |
| Pressure of SO2 over sulfite with bisulfite | 4 to 6 % off on average, 22 % at most, 38 to 66 °C, about 30 % salts (values no fit has seen) |
| Exactly neutral NaHSO3 | the pressure of SO2 may be twice too high |
| Crystals | Na2SO3·7H2O below about 33 °C, Na2SO3 above; Na2S2O5 out of strong bisulfite. In strong caustic use Pitzer: electrolyte NRTL dissolves too little, by 14 % in 3 to 15 % NaOH and by half in 20 to 30 % (the answer says so) |
| **Oxidation** | **sulfite does not become sulfate here.** With oxygen a part of it does, in minutes or hours. A column warns; feed the part you expect as Na2SO4 |
| Density, viscosity | density measured at 25 °C (NaHSO3) and 19 °C (Na2SO3); viscosity an estimate from Na2SO4 and NaHSO4 |
| K+, NH4+, Ca+2, Mg+2 with sulfite | no numbers: refused above 0.1 mol/kg |

### Reactors

Code: `src/units/ion-reactors.js`, `src/reactions/aqueous.js`, `src/equilibrium/reacting-water.js`, `src/thermo/electrolyte/solution.js`. Tests: `test/ion-reactions.test.js`; second calculation: `validation/python/reference_ion_reactions.py`.

```
chepta run examples/neutralisation-ph-co2-glauber.chepta.json    acid and soda ash to pH 7, CO2 leaves, Glauber's salt falls out
chepta run examples/saponification-tank-tube.chepta.json         a slow reaction in a tank and a tube, then acid to pH 7
```

| Reaction | What to write |
|---|---|
| neutralisation, dissociation, CO2 into caustic or out of carbonate, crystals | nothing: in every unit, with their heat. A neutralisation tank: `"type": "cstr", "spec": { "reactions": [], "V_m3": 5, "duty_kW": 0 }` |
| slow | `"phase": "aqueous"`, with whole substances or ions: `{ "ethyl-acetate": -1, "OH-": -1, "CH3COO-": 1, "ethanol": 1 }` |
| a pH as target | a design specification with `"quantity": "pH"` of a stream; tolerance 0.001 |

- **What a rate reads:** concentrations C (mol per m³ of solution) or activities a (1 at 1 mol/kg, very dilute) of what is really there. NaOH in a rate stands for OH-, HCl for H+, an acid for its molecule. A salt is refused: name the ion.
- **Orders** left empty: the coefficients of the net reaction, without water where the rate is in concentrations.
- **K** from the formation data with temperature, or your own; standard state 1 mol/kg.
- **Heat:** H_out = H_in + duty - extent times heat of reaction, on one zero for molecules and ions. The result also gives the heat in dilute water, to compare with a book.
- **Volume:** from the density of the solution, see [Density and viscosity](#density-and-viscosity).
- **Results:** `reaction.water` = { pH, density_kg_m3, viscosity_Pa_s, liquid_kg_h, gas_kg_h, gas, crystals, volume_assumed, density_warning }; the profile of a tube has the pH at each point.
- **Both methods:** Pitzer or electrolyte NRTL; at medium strength they agree (conversion within 0.002, pH within 0.07). Several feeds are mixed first, so 37 % HCl, 50 % NaOH and water may go straight into a tank, with both.
- **How good:** a measured tube within 0.025 in conversion, heats of neutralisation within 1.5 % of Thomsen's calorimeter: [decision 2026-12-31-02](../decisions/2026-12-31-02-ion-reactions.md).

### Density and viscosity

Code: `src/thermo/electrolyte/solution.js`, numbers `src/data/solution-properties.json`. Fit: `validation/python/solution_properties.py`; comparison: `node validation/solution_properties_table.mjs`; tests: `test/solution-properties.test.js`.

| | Rule (W everything dissolved, w each salt, mass fractions) | One salt, 9 of 10 within | Mixtures |
|---|---|---|---|
| Density | 1/ρ = (1 − W)/ρ(water) + Σ w v(W, T) (Laliberté and Cooper 2004) | 0.4 % | 0.7 % |
| Viscosity | ln(μ/μ(water)) = Σ w g(W, T) (Laliberté 2007) | 5 % | 11 % |
| Heat conductivity | k/k(water) = 1 − Σ a w (table of 1929) | about 3 % | |

- **Where:** `phases[].aqueous` of every liquid with a salt has `density_kg_m3`, `viscosity_Pa_s`, `conductivity_W_mK`; `property_notes` says what is an estimate or beyond the measured solutions. In the engine: `sys.solution(T, x)`, null without a salt.
- **Used by:** pipe, pump, tubes of exchangers, reactors, sizes of drums and tanks, cost. They warn with the code `SOLUTION_PROPERTIES`.
- **Which salts?** Only the ions count: NaCl + KNO3 is KCl + NaNO3.
- **Weak spot:** 50 % caustic was measured for viscosity at 18 °C only; hot it is an extrapolation and says so.
- **Details, errors per salt, estimates:** [decision 2026-12-31-04](../decisions/2026-12-31-04-salt-solution-properties.md).

### Other substances

(Methanol and ethanol with electrolyte NRTL: [the next section](#alcohols).)

A molecule that the ion data do not know (sugar; ethanol with Pitzer) may be up to **1 mol %** of the liquid; the undissociated part of an organic acid counts too. It behaves as in pure water; the salt does not act on it.
Evidence: methanol at 3 to 4 mol % in brine of 0 to 5 mol/kg NaCl, 40 to 124 °C (doi 10.1021/je049783k). The pressure of water is right within 2 % on average; that of methanol is up to half too low, so the total is up to
15 % too low. At 1 mol % this is about 5 %. Ethanol over 1.2 mol/kg Na2SO4: the measured salt effect is a factor 2.4 (doi 10.1021/je0600956). Gases with a Henry's law constant (nitrogen, oxygen ...) have no such limit.

<a id="alcohols"></a>
### Methanol and ethanol as solvents (electrolyte NRTL only)

- **What it does:** water with methanol, ethanol or both and salts: flashes, heats, crystals, reactors, columns. Without salt it is CHEPTA's NRTL pair; without alcohol the model for water.
- **How far, per salt and alcohol:** `src/data/enrtl-alcohol.json`, the one place with the limits; the table and the errors are in [decision 2026-12-31-05](../decisions/2026-12-31-05-salts-with-alcohol.md).
- **Any other salt:** an estimate up to 5 mol % alcohol; refused above. Weak acids, bases and gases: as in water up to 10 mol %, then refused. No pH above 1 mol %.
- **Two liquids:** every answer is tested (tangent plane); a mixture that would split is refused.

One excess Gibbs energy gives everything; the activities are its exact derivatives (`src/util/jets.js`). Code: `src/thermo/electrolyte/enrtl-alcohol.js` (all equations and sources at its top). Its parts:

| Part | Form | From |
|---|---|---|
| Short range | the NRTL sums of electrolyte NRTL with several molecules; between molecules CHEPTA's NRTL pairs | Song and Chen 2009, as written in IDAES 2.14.0 |
| Long range | Pitzer-Debye-Hückel with A = A_w (V_w/V)^½ (ε_w/ε)^1.5; volumes added, permittivity averaged by mass | IDAES, equations 77 and 78 |
| Moving an ion | Born: L z²/(2 r) (1/ε − 1/ε_w), r = 3 Å for every ion | as in the published model |
| What Born leaves | P w_s (t1 + t2 w_w + u P/N) per salt and alcohol | CHEPTA's own, fitted |
| Bound water | as in water; the alcohol competes for the places in proportion to b/(W + b), b = 0.7 n(methanol) + 0.3 n(ethanol); on Ca2+ it counts 0.2 | extends the model for water; the two shares follow the activity of water without salt |

- **Scales:** ions in mol per kg of all water, reference infinite dilution in pure water; an alcohol's activity is 1 for its pure liquid. In the solver an alcohol is the neutral species `solvent ethanol`.
- **Fitting:** `validation/python/enrtl_alcohol_fit.py`; data `validation/data/electrolytes/salts_with_alcohol.json`; second calculation `validation/python/enrtl_alcohol_model.py`.
- **A new salt:** add its rows to `salts_with_alcohol_data.py`, its line to `FITS`, and to `STABLE` if it was seen as one liquid; run the fit with `--only SALT:alcohol --write`, then the reference script and the table script.
- **Known weak spots:** cold mixing of water and methanol is up to 15 °C too cold (the NRTL pair, not the salt; water and ethanol are right since [2027-01-01](../decisions/2027-01-01-01-ethanol-water-heat.md)); 14 % in the boiling pressure of strong CaCl2; NaCl from 35 to 80 mol % ethanol dissolves two to three times less than calculated.

### How it is solved

The liquid takes moles of whole components and gives their partial pressures, with exact derivatives; the ions are solved inside (`src/thermo/electrolyte/liquid.js`). The flash (`src/equilibrium/ion-flash.js`) solves
ln(vapour / liquid) of each volatile component, and the temperature where it is not given, in one Newton iteration. So water that boils at one temperature needs no case of its own. One liquid takes 0.1 ms, a flash 0.4 to 10 ms.

## The activity of single ions

```js
CHEPTA.ionActivities({ T_K: 298.15, molality: { NaCl: 6 } })
// osmotic_coefficient 1.274, water_activity 0.759, activity_coefficient { "Na+": 0.991, "Cl-": 0.991 }, warnings []
CHEPTA.dissociation("ammonia", 298.15).log10K        // -9.245
CHEPTA.formationReaction({ H2O: -1, "H+": 1, "OH-": 1 })   // dG, dH and log10 K from the NBS tables: -13.995
```

## The pH of a solution, and a titration curve

```
chepta ph NaOH=1 CO2=0.5                                                    pH 11.51, and every ion with its amount
chepta ph "acetic acid=0.1" --add NaOH --to 0.2 --steps 20 --strength 1     the pH while 1 mol/kg caustic is added
```

The same as functions of the page (`CHEPTA.solutionPH`, `CHEPTA.titrationCurve`), as requests and as tools of the assistant (`solution_ph`, `titration_curve`):

```js
CHEPTA.solutionPH({ T_K: 298.15, molality: { NaOH: 1, CO2: 0.5 } })        // pH, species, water_activity, tiers, warnings ...
CHEPTA.titrationCurve({ solution: { "acetic acid": 0.1 }, add: "NaOH", to: 0.2, steps: 20, strength_mol_kg: 1 })
```

| Point | Rule |
|---|---|
| Amounts | mol per kg of the water you put in. The water made or used by the reactions is counted (`water_left_kg`) |
| What can be typed | the 14 salts, acids and bases; CO2, NH3, SO2, phosphoric acid; the organic acids and bases of the table [below](#organic-acids-and-bases); a salt of two known ions by its formula (`KH2PO4`); single ions (`HCO3-`), if their charges cancel |
| Reactions | found by the program. One can be switched off (`without: ["sulfate-2"]`, `--without`); the answer carries a warning |
| pH | -log10 of the activity of H+ on the molality scale. In strong solutions a pH meter can differ by some tenths |
| Steepest places | the equivalence points that show on the curve |
| Curve too strong for the model | it stops there and says why |
| Solids | not looked for here: everything is taken as dissolved, also where calcium carbonate or a salt above its solubility would fall out. Every answer says so (`solids`). For salts: `chepta crystals` |

### How good the pH is

| Compared with | Result |
|---|---|
| PHREEQC 3.8.6, 31 solutions, 5 to 60 °C, both with the Survey's numbers | the same within 0.0002 in pH and 0.0002 in ln of each molality |
| A second program in Python, another method | the same within 0.00003 in pH |
| Certified carbonate buffer (NIST), 10 to 35 °C | 0.009 to 0.014 too low; its uncertainty is 0.010 |
| Measured phosphate buffers with HCl, pH 2.3 | within 0.003 |
| Certified phosphate buffers (NIST), 5 to 50 °C | 0.004 to 0.011 too low; its uncertainty is about 0.01 |
| Phosphate with caustic, pH 11.6 to 11.8 | 0.003 to 0.026 too low |

Before 2026-12-29 the phosphate buffers were 0.06 off: there were no Pitzer numbers for sodium and potassium with the phosphate ions. Now H2PO4- and HPO4-2 have measured ones
(within 1.2 % of their tables; Na2HPO4 to 2, K2HPO4 to 0.8 mol/kg), and PO4-3 takes those of trisodium citrate, as an estimate. The buffers were not used for it. Salts without numbers,
potassium sulfite for example, are named in a warning, and above 0.1 mol/kg of both ions the solution is refused.

**CHEPTA and PHREEQC as shipped differ for caustic with CO2,** because CHEPTA uses other numbers for NaHCO3 and NaOH, and PHREEQC another convention for a single ion:

| 1 mol/kg NaOH with | CHEPTA | PHREEQC, CHEPTA's convention | PHREEQC as shipped |
|---|---|---|---|
| 0.5 mol CO2 | 11.51 | 11.50 | 11.57 |
| 0.9 mol CO2 | 8.72 | 8.59 | – |
| 1.0 mol CO2 | 7.82 | 7.73 | 7.70 |

The certified carbonate buffer speaks for CHEPTA's numbers: 0.014 off at 25 °C, against 0.095 with the Survey's newest ones.

## Ions one by one

Molality is mol per kg of water. Ions are written with the charge last: `SO4-2`, `Ca+2`.

## How good it is

The goal was 1 % up to 4 mol/kg. Largest deviation from the evaluated tables at 25 °C, 0.1 to 4 mol/kg (or the table's end):

| Salt | Osmotic coefficient φ | Mean activity coefficient γ | Goal met? |
|---|---|---|---|
| NaCl, KCl, HCl, HBr, HNO3, NaNO3, KNO3, NH4Cl, NH4NO3, LiNO3, NaBr, KBr, LiBr, NaOH, KOH, LiOH, MgCl2 | 0.5 % at most | 0.9 % at most | **yes** |
| (NH4)2SO4, NaHCO3 (to 1), MgSO4 (to 3) | 0.5 % at most | not printed in the source | **yes**, for φ |
| Na2CO3 (to 3), LiCl, MgBr2 | 1.03 %, 0.4 %, 0.5 % | not printed, 1.01 %, 1.1 % | just missed |
| Li2SO4 (to 3) | 1.2 % | 1.8 % | no |
| Mg(NO3)2 | 1.6 % | 2.0 % | no |
| CaCl2 | 1.0 % | 2.2 % | φ only |
| H2SO4 (0.5 to 4) | 0.5 % | 3.0 % | φ only |
| Na2SO4 | 3.2 % (1.1 % to 3 mol/kg) | 3.3 % | no |
| K2SO4 (to 0.69, saturated) | 1.8 % | 3.7 % | no |

**Why some salts stay off.** NaOH, KOH, LiOH, MgCl2 and HBr were refitted here, because the Survey's numbers missed the tables by up to 6 %. For the others a refit helps
the pure salt but not what was measured and not fitted:

| Salt | What a refit does |
|---|---|
| K2SO4 | the table ends at saturation, 0.69 mol/kg. Mixtures with Na2SO4 get worse: 0.9 to 1.4 % on average, 2.2 to 9.2 % at most |
| Na2SO4, Li2SO4 | the measured sets get no better, some slightly worse |
| CaCl2 | two sound evaluations differ by up to 2.4 % in γ, and the Survey's numbers lie between them. A refit to one moves away from the other |
| Mg(NO3)2 | already fitted here; three numbers cannot follow the table closer from 0.1 to 5 mol/kg |

**H2SO4:** the error comes from below 0.5 mol/kg, where HSO4- splits. There φ is off by -3.5 to +2.9 %; above it φ is right within 0.5 % to 4 mol/kg, and the gap in γ,
which sums up all errors from zero on, stays between 2.3 and 3.0 %. Staples (1981) writes that the measured dilute solutions do not follow the theoretical slope either.

NaCl from 0 to 100 °C and to 6 mol/kg: within 0.4 % in φ and 0.7 % in γ of Pitzer, Peiper and Busey (1984).

**Measured values that were never fitted** (ThermoML Archive), average deviation of φ and of the water activity:

| Solution | Points | φ | Water activity |
|---|---|---|---|
| NH4Cl, to 6 mol/kg | 15 | 0.5 % | 0.05 % |
| NH4Cl + NH4NO3 mixed, to 10 mol/kg | 29 | 1.6 % | 0.27 % |
| (NH4)2SO4, 1 and 3 mol/kg | 6 | 1.3 % | 0.11 % |
| (NH4)2SO4, a second laboratory | 4 | 8.0 % | 0.22 % (its uncertainty: 0.4 %) |
| KNO3, 1 and 3 mol/kg | 6 | 1.1 % | 0.05 % |
| NaNO3, to 6 mol/kg, 25 and 45 °C | 20 | 1.9 % (1.0 % before step E5) | 0.19 % |
| Mg(NO3)2, 0.8 to 1.4 mol/kg | 11 | 1.5 % | 0.10 % |
| Mg(NO3)2 + MgSO4 mixed | 67 | 3.0 % | 0.20 % |
| HNO3, vapour pressure, to 8 mol/kg | 11 | 4.2 % | 0.6 % |
| MgCl2, 1 to 3.6 mol/kg | 6 | 0.1 % | 0.03 % |
| MgCl2 + MgSO4 mixed | 28 | 1.8 % | 0.2 % |
| NaOH, 1 and 2 mol/kg | 2 | 1.1 % | 0.07 % |
| CaCl2 at 100 °C, to 2.3 mol/kg | 26 | 0.7 % | 0.04 % |
| Na2SO4, 35 to 100 °C, to 3.4 mol/kg | 54 | 4 to 6 % | 0.2 % |

For KOH, LiOH and HBr, and for hydroxides mixed with chlorides, no open measured set was found: their fits are checked on the pure salt only.

The water activity is what sets the boiling point: 0.2 % is about 0.05 K. The equations were also compared with PHREEQC on eleven
mixtures up to 100 °C, both with the Survey's original numbers: the same within 0.0003 in ln γ.

## What it refuses, and what it warns about

| Case | What happens |
|---|---|
| Two main ions (above 0.1 mol/kg) without numbers for the pair, e.g. Ca+2 with NO3- | **refused**, the pair is named |
| The same, but one ion is below 0.1 mol/kg | calculated, with a warning |
| More concentrated than the tables the pairs were compared with, or than the saturated solutions whose solubility the model follows | warning; **refused** above 1.5 times that, and above 1.1 times where the solution is also more than 15 K outside the temperatures of its pairs |
| Outside the temperatures of a pair (0 to 60 °C for the fitted ones, to 100 °C for NaCl, NaOH, KOH, CaCl2, Na2SO4; 25 °C only: used from 15 to 35 °C) | warning; refused in the strict range mode |
| Below 0 or above 200 °C | **refused** |
| A pair never compared with measured values (e.g. Na+ with HSO4-, K+ with CO3-2) | warning |
| Two ions of the same sign without a mixing term (e.g. Cl- with NO3-) | warning; taken as zero |
| Positive and negative charges do not cancel | **refused** |

The limit in a mixture is the average of the pairs' limits, weighted by the charge each pair carries. This is the project's own rule.

## The data

- **Ions and salts:** NBS tables 1982, read by eye. NO3- is taken from the row of HNO3: the ion's own row disagrees with four other rows and with CODATA.
- **Dissociation:** Goldberg et al. 2002, with temperature (0 to 60 °C). Water: fitted to the IAPWS standard from 0 to 200 °C (within 0.007) with the measured heat of the reaction; until step E5 the equation in PHREEQC's file (within 0.02).
- **Heat:** heats of dilution and heat capacities of Parker 1965 and the NBS tables 1982 (free, U.S. government), ThermoML and others: `validation/data/electrolytes/heats_measured.json`. Fits: `python validation/python/electrolyte_heats.py`. The values at 25 °C of the ion pairs were not changed.
- **Pitzer numbers:** U.S. Geological Survey, `pitzer.dat` (notice and changes: [LICENSES.md](../../src/data/LICENSES.md)). Fitted here, at 25 °C: NH4+ with Cl-, NO3-,
  SO4-2; NO3- with H+, Na+, K+, Li+, Mg+2. Refitted at 25 °C, with the Survey's temperature terms: OH- with Na+, K+, Li+; Mg+2 with Cl-; H+ with Br-. The original numbers stay
  beside the new ones (`survey`).
- **Missing pairs that can matter:** Ca+2 with NO3- or CO3-2; NH4+ with HSO4-, CO3-2, HCO3-, HSO3-, SO3-2; K+, Ca+2 and Mg+2 with HSO3- or SO3-2; Mg+2 with CO3-2 or OH-.

Rebuild: `python validation/python/electrolyte_data.py --pitzer pitzer.dat --write`. Independent check: `python validation/python/reference_pitzer.py`; the refits, taken or
not: the same with `--refits`.

## Organic acids and bases

Every organic acid and base among CHEPTA's components, with its ions; also 2-furoic, phthalic and isophthalic acid, which are not components yet. Decision:
[2026-12-29-07](../decisions/2026-12-29-07-organic-acids-as-ions.md). Script: `validation/python/organic_ions.py` (run it to see every fit and test); test: `test/organic-ions.test.js`.

**Constants at 25 °C, zero ionic strength** (NIST Standard Reference Database 46; phthalic acid: Goldberg et al. 2002), and the salts with Na+, K+ and NH4+:

| Acid or base | pK | Heat, kJ/mol | Sodium salt |
|---|---|---|---|
| formic | 3.744 | -0.2 | measured; K+ too |
| acetic (constant was there) | 4.756 | -0.4 | measured; K+ too |
| propionic | 4.874 | -0.8 | measured |
| acrylic | 4.258 | -1.9 | estimated |
| benzoic | 4.202 | 0.5 | from an article, to 1 mol/kg |
| salicylic | 2.972, 13.7 | 3.0, 35.8 | estimated, weak |
| 2-furoic | 3.162 | -8.4 | estimated |
| levulinic | 4.64 (18 °C) | about -1 | estimated |
| lactic, glycolic | 3.860, 3.832 | -0.3, 0.7 | estimated |
| 3-hydroxypropionic | **4.59 ± 0.05, estimated** | about 1 | estimated |
| succinic (constants were there) | 4.207, 5.636 | 3.0, -0.5 | first step measured, K+ too; second estimated |
| adipic | 4.424, 5.420 | -1.3, -2.7 | first step measured, K+ too; second estimated |
| fumaric | 3.02, 4.48 | 0.5, -2.8 | first step estimated; second measured |
| maleic (constants were there) | 1.92, 6.27 | 1.1, -3.6 | first step estimated; second measured |
| itaconic | 3.85, 5.58 | about 4, 3 | estimated |
| malic | 3.459, 5.097 | 2.8, -1.3 | estimated |
| citric (constants were there) | 3.128, 4.761, 6.396 | 4.1, 2.2, -3.4 | all three measured; K+ third, NH4+ second |
| glucaric | **3.36, 4.38 ± 0.05, estimated** | about 3, 1 | estimated |
| phthalic | 2.950, 5.408 | -2.7, -2.2 | estimated |
| isophthalic | 3.50, 4.50 | 0, -1.7 | estimated |
| terephthalic | 3.58, 4.48 | about 0, -2 | estimated |
| 2,5-furandicarboxylic (FDCA) | **2.54, 3.44 ± 0.3, estimated** | about 0, -2 | estimated |
| phenol | 9.997 | 23.3 | estimated, very weak |
| pyridine, aniline (as BH+) | 5.20, 4.601 | 20.5, 30.3 | chloride: estimated |
| MDEA (as BH+) | 8.54 | 35.1 | chloride: estimated; also MEA, DEA, methylamine |
| hydrogen sulfide | 7.02 | 22.2 | no numbers |
| hydrogen peroxide | 11.65 | 31.8 | no numbers |
| **muconic, diphenolic, oleic, palmitic, stearic** | **no open data** | – | – |

"About": taken from a similar acid; such a constant is used from 15 to 35 °C without a warning, the others from 0 to 60 °C. Sugars and polyols lose a proton only above pH 12 and are left out.

**How an estimate is made, and how wrong it can be.** The pair takes the numbers of a similar measured salt. The error is what the same loan does to salts that *were* measured, from
0.1 mol/kg to 2 mol/kg (one charge) or 1 mol/kg (two charges). It stands in every warning.

| Salt | Takes the numbers of | Tested on | Largest error: osmotic coefficient φ | activity coefficient γ |
|---|---|---|---|---|
| Na+ with a simple acid (acrylic, levulinic, 2-furoic) | sodium propionate; 2-furoic: sodium benzoate | acetate, butyrate, valerate, benzoate | 6 % | 14 % |
| Na+ with lactic, glycolic, 3-hydroxypropionic acid | sodium acetate | choline lactate and glycolate against choline acetate | 12 % | 14 % |
| Na+ with an acid that keeps one COOH | sodium hydrogen succinate | hydrogen malonate, adipate, dihydrogen citrate | 12 % | 20 % |
| Two COO- close together, or with OH groups (phthalic, succinic, itaconic, malic, glucaric) | disodium maleate | hydrogen citrate, tartrates, oxalate | 9 % | 23 % |
| Two COO- far apart (terephthalic, isophthalic, FDCA, adipic) | disodium fumarate | nothing: the only measured salt of its kind. The error is that of taking the other kind. Disodium terephthalate was tested later: within 11 % from 0.4 to 0.6 mol/kg ([2026-12-30-03](../decisions/2026-12-30-03-disodium-terephthalate-check.md)) | 17 % | 39 % |
| Salicylate; phenolate | sodium hydrogen succinate; sodium propionate | nothing similar: the worst case among all measured salts | 27 %; 35 % | 51 %; 91 % |
| K+ with one charge | the sodium salt plus the measured step from sodium to potassium | formate, hydrogen malonate, hydrogen adipate | 2 % more | 6 % more |
| K+ with two charges | the sodium salt | tartrate, citrate | 12 % more | 32 % more |
| NH4+ | the sodium salt | chloride, nitrate, sulfate, hydrogen citrate | 9 % more | 18 % more |
| Organic BH+ with Cl- | ammonium chloride | choline, guanidinium, tetramethylammonium chloride; none with a ring | 5 % | 9 % |

The mean of a family is no better than one neighbour: its worst miss is 21 % in γ (sodium acetate), against 14 %.

**Independent check:** the certified pH of the phthalate buffer (0.05 mol/kg, NIST SRM 185i) from 5 to 50 °C comes out 0.016 to 0.020 too low; without the estimated pairs 0.024 to 0.028.
Its uncertainty is 0.010.

**Fatty acids.** The ions of long chains gather in groups (micelles). Hamer and Wu print ordinary values for sodium salts up to 2.0 mol/kg with 5 carbon atoms, 1.2 with 6, 0.5 with 7, and none
with 8 to 10. With 16 or 18 carbon atoms almost nothing is left of the ordinary range. So no salt stands for a soap here, and soaps need another model.

**Acids that dissolve little.** The solubilities CHEPTA has are totals: molecules and ions together.

| Acid | °C | Measured, mol/kg | Share present as ions | pH |
|---|---|---|---|---|
| terephthalic | 76 | 0.0007 | 43 % | 3.5 |
| FDCA | 25 | 0.0045 | 57 % (constants estimated) | 2.6 |
| salicylic | 25 | 0.015 | 25 % | 2.5 |
| benzoic | 25 | 0.027 | 5 % | 2.9 |
| adipic | 25 | 0.21 | 1.4 % | 2.6 |
| succinic | 25 | 0.72 | 1.0 % | 2.2 |

The solubility curves stay right for the acid in pure water. In water with acid or caustic only the molecules' part stays the same, so for terephthalic acid, FDCA and salicylic acid the curve must
not be used there. For fumaric acid CHEPTA has no measured solubility in water.

## The interface for the next steps

Pitzer and, later, electrolyte NRTL (E11) sit behind the same few lines (`src/thermo/electrolyte/model.js`); the solver never asks which one it has.

```js
const model = ionModel("PITZER", ["Na+", "Cl-", "H+", "OH-"]);     // dissolved species, without water; the order of every list
const r = model.evaluate(T_K, m, { derivatives: true });           // m: mol per kg water, one per species
r.lnGamma[i], r.lnWater                                            // reference: infinite dilution in water; pure liquid water
r.dlnGamma_dm[i][j], r.dlnWater_dm[j], r.dlnGamma_dT[i], r.dlnWater_dT
model.check(T_K, m)                                                // throws, or returns the warnings
```

The ions at equilibrium (E3) stand on top of it, for any model:

```js
const s = aqueousSystem(["NaOH", "CO2"], { model: "PITZER" });     // once per list of components: species and reactions
const r = s.solve(T_K, [1, 0.5], { derivatives: true, start });    // mol per kg of the water put in; start: r.state of an earlier answer
r.lnWater, r.lnActivity[i], r.molality[i], r.water_kg, r.pH        // i in the order of s.species
r.dlnWater[j], r.dlnActivity[i][j]                                 // by the amount of component j
r.dlnWater_dT, r.dlnActivity_dT[i]                                 // at constant amounts
s.check(r)                                                         // throws, or returns the warnings; for the final answer only
s.model.pairs(r.molality)                                          // [{ ions, tier }]: "databank", "fitted", "estimate", or null (no numbers)
```

- **E4, flash:** built; see above. For the solver of `s.solve`: the derivative by the moles of water is −Σ n_j ∂/∂n_j / n_water, since only ratios matter. `solve` makes no range notes; `check` gives them all.
  A component with amount 0 stays in the list and is carried as 1e-20 mol/kg; the derivative of its own `lnActivity` is then about 1e20 (the flash leaves such components out).
  Use `start` only from a nearby state: above about 5 mol/kg a start from far away can end in a second, false solution of the ion model.
- **E5, heats:** built. The liquid's `evaluate(T, l, { slopes: "T" })` gives `h[i]`, the partial molar enthalpy of each component (J/mol); the enthalpy is Σ l_i h_i. It needs only `dlnActivity_dT` and `dlnWater_dT` of the
  solver. `solve(..., { derivatives: "T" })` gives those two alone and is nearly as fast as none.
  A new ion needs either a reaction that leads to it or an entry in `ions.json`, "heat".
- **New weak acids and bases:** a line in the reaction list of `ions.json` (through `electrolyte_data.py`) and its species; `component` links the neutral one to
  CHEPTA's component, whose names then work. No code. A reaction with two reactants of its own (a carbamate) is also only data; none is there yet, so it is not tested.
- **Estimated ion pairs:** a pair in `pitzer.json` with `"tier": "estimate"` and `"like": "Na+ with NO3-"` is used, named in a warning and listed in `estimated_pairs`.
- **E11, electrolyte NRTL:** built for water, and with [methanol and ethanol](#alcohols). A further solvent: `solvents` in `enrtl-alcohol.json` (permittivity, volume, share), its NRTL pair with water, and numbers per salt. Two liquids: the test in `src/equilibrium/ion-split.js` finds the split; the flash with both liquids is not built.
- **Electrochemical cell:** each side of the membrane is its own call with its own ions. Only neutral combinations (Na+ with OH-) are free of a convention; a single
  ion's activity follows Pitzer's own, unscaled. The test repeats the proposal's Na2SO4 example (118.9, 152.2 and 164.4 kJ/mol).

## Equations

USGS report WRI 88-4153 (Plummer et al. 1988) and the PHREEQC source; written as one excess Gibbs energy, from which all else is derived, so the
Gibbs-Duhem equation holds exactly. The unsymmetrical mixing term is included. Pressure: 1 atm, or water's vapour pressure if higher; its effect is left out.
