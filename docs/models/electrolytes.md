# Ions in water: salts, acids and bases

Steps E1 and E2 of [proposal 0035](../../proposals/0035-electrolytes-and-ionic-reactions.md). Code: `src/thermo/electrolyte/`;
data: `src/data/ions.json`, `src/data/pitzer.json`; test: `test/electrolytes.test.js`; decision:
[2026-12-29-03](../decisions/2026-12-29-03-ions-and-pitzer.md).

**What it does today:** for a water solution of known ions it gives the activity of each ion and of water, the osmotic coefficient,
and how these change with temperature and composition. **What it does not do yet:** find the pH or the ions of a weak acid (E3), flash
a brine (E4), heats (E5). No stream, unit or screen uses it. Salts cannot be picked as components; trying says why.

```js
CHEPTA.ionActivities({ T_K: 298.15, molality: { NaCl: 6 } })
// osmotic_coefficient 1.274, water_activity 0.759, activity_coefficient { "Na+": 0.991, "Cl-": 0.991 }, warnings []
CHEPTA.dissociation("ammonia", 298.15).log10K        // -9.245
CHEPTA.formationReaction({ H2O: -1, "H+": 1, "OH-": 1 })   // dG, dH and log10 K from the NBS tables: -13.995
```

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
| NaNO3, to 6 mol/kg | 20 | 1.0 % | 0.07 % |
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
| More concentrated than the tables the pairs were compared with | warning; **refused** above 1.5 times that |
| Outside the temperatures of a pair (25 °C only: used from 15 to 35 °C) | warning; refused in the strict range mode |
| Below 0 or above 200 °C | **refused** |
| A pair never compared with measured values (e.g. Na+ with HSO4-, K+ with CO3-2) | warning |
| Two ions of the same sign without a mixing term (e.g. Cl- with NO3-) | warning; taken as zero |
| Positive and negative charges do not cancel | **refused** |

The limit in a mixture is the average of the pairs' limits, weighted by the charge each pair carries. This is the project's own rule.

## The data

- **Ions and salts:** NBS tables 1982, read by eye. NO3- is taken from the row of HNO3: the ion's own row disagrees with four other rows and with CODATA.
- **Dissociation:** Goldberg et al. 2002, with temperature (0 to 60 °C). Water: the equation in PHREEQC's file, within 0.02 of the IAPWS standard from 0 to 100 °C.
- **Pitzer numbers:** U.S. Geological Survey, `pitzer.dat` (notice and changes: [LICENSES.md](../../src/data/LICENSES.md)). Fitted here, at 25 °C: NH4+ with Cl-, NO3-,
  SO4-2; NO3- with H+, Na+, K+, Li+, Mg+2. Refitted at 25 °C, with the Survey's temperature terms: OH- with Na+, K+, Li+; Mg+2 with Cl-; H+ with Br-. The original numbers stay
  beside the new ones (`survey`).
- **Missing pairs that can matter:** Ca+2 with NO3- or CO3-2; NH4+ with HSO4-, CO3-2, HCO3-; Mg+2 with CO3-2 or OH-.

Rebuild: `python validation/python/electrolyte_data.py --pitzer pitzer.dat --write`. Independent check: `python validation/python/reference_pitzer.py`; the refits, taken or
not: the same with `--refits`.

## The interface for the next steps

Pitzer and, later, electrolyte NRTL (E11) sit behind the same few lines (`src/thermo/electrolyte/model.js`); the solver never asks which one it has.

```js
const model = ionModel("PITZER", ["Na+", "Cl-", "H+", "OH-"]);     // dissolved species, without water; the order of every list
const r = model.evaluate(T_K, m, { derivatives: true });           // m: mol per kg water, one per species
r.lnGamma[i], r.lnWater                                            // reference: infinite dilution in water; pure liquid water
r.dlnGamma_dm[i][j], r.dlnWater_dm[j], r.dlnGamma_dT[i], r.dlnWater_dT
model.check(T_K, m)                                                // throws, or returns the warnings
```

- **E3, ions at equilibrium and pH:** unknowns ln m. For each reaction Σ ν (ln m + ln γ) + ν_water ln a_w = ln K. Take K and its slope from
  `dissociation(id, T, { model })`: with `model: "PITZER"` it returns the equation the Pitzer numbers were made with, where there is one. The derivatives
  above give the exact Newton matrix. Call `evaluate` in the loop and `check` only on the answer. pH = −log10(m γ) of H+.
- **E4, flash:** ln a_w gives water's fugacity; ln γ of the ions that of HCl or HNO3. A call takes about 9 µs, 21 µs with derivatives (10 species, one test machine).
- **E5, heats:** excess enthalpy = −R T² (Σ m_i ∂ln γ_i/∂T + (1/M_w) ∂ln a_w/∂T) per kg of water. For NaCl the slope agrees with the printed one from 25 to 100 °C. Pairs known at 25 °C only have no temperature slope of
  their own: their heats of dilution will be rough.
- **E11, electrolyte NRTL:** must return the same quantities on the same scale (molality, infinite dilution in water). A mixed solvent needs one more argument, the
  solvent's composition; Pitzer will refuse it.
- **Electrochemical cell:** each side of the membrane is its own call with its own ions. Only neutral combinations (Na+ with OH-) are free of a convention; a single
  ion's activity follows Pitzer's own, unscaled. The test repeats the proposal's Na2SO4 example (118.9, 152.2 and 164.4 kJ/mol).

## Equations

USGS report WRI 88-4153 (Plummer et al. 1988) and the PHREEQC source; written as one excess Gibbs energy, from which all else is derived, so the
Gibbs-Duhem equation holds exactly. The unsymmetrical mixing term is included. Pressure: 1 atm, or water's vapour pressure if higher; its effect is left out.
