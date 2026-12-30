# Ions in water: salts, acids and bases

Steps E1 to E4 of [proposal 0035](../../proposals/0035-electrolytes-and-ionic-reactions.md). Code: `src/thermo/electrolyte/`, `src/equilibrium/speciation.js`
and `ph.js`; data: `src/data/ions.json`, `src/data/pitzer.json`; tests: `test/electrolytes.test.js`, `test/speciation.test.js`; decisions:
[2026-12-29-03](../decisions/2026-12-29-03-ions-and-pitzer.md), [2026-12-29-06](../decisions/2026-12-29-06-ions-at-equilibrium-and-ph.md).

**What it does today:** salts, strong acids, caustic, dissolved gases and organic acids in water: the pH, boiling points, flashes, and the units of a flowsheet that heat, press, split and boil.
**What it does not do yet:** heats of solution, dilution and neutralisation (E5), reactions between ions (E7), solids (E7, E8), columns (E9).

## Salts in streams, flashes and flowsheets

```
chepta flash NaCl=5 --p-kpa 101.325 --vf 0            boiling point: 105.88 °C, 5.91 K above water; pH and ions
chepta flash NaOH=3 CO2=2 --t-c 90 --p-kpa 101.325    what is liquid, what is vapour
chepta run examples/brine-evaporator.chepta.json      a plant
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
| Components | whole salts: the 12 (NaCl, KCl, NaOH, KOH, HCl, H2SO4, HNO3, Na2SO4, Na2CO3, NaHCO3, CaCl2, (NH4)2SO4), or the formula of two known ions (KNO3) |
| One mixture written in two ways | the same answer (NaCl + KNO3, or KCl + NaNO3) |
| What evaporates | water, HCl, HNO3, NH3, CO2, H2S, SO2, organic acids and small amounts of others. Never a salt, NaOH or H2SO4 |
| CO2 in brine | less dissolves than in water (salting out), from the ion data |
| Units | feed, product, mixer, splitter, heater, exchanger, valve, pump, compressor, expander, flash drum, component separator, evaporator |
| Refused before the solve | columns, extraction, reactors, crystallizer, membrane, pipe |
| Beside NRTL or Peng–Robinson | allowed. Those units calculate as if the salt did not exist, and refuse a stream that carries it |
| Heat | the liquid warms like the water in it; within 1 % (NaCl) to 8 % (strong CaCl2) of measured heat capacities. No heat of solution, dilution or neutralisation |
| Solids | not looked for. Above the solubility the answer is that of a solution in which nothing falls out; every answer says so |
| Vapour | ideal gas; a warning above 10 bar |
| Temperature | 0 to 200 °C for a liquid |
| A gas the feed does not name (CO2 over NaHCO3) | refused where it matters, with the way to write the feed: Na2CO3 + CO2 + H2O |

### How good it is

Average difference of the vapour pressure from measured values that no fit used (more, and the sources: [decision 2026-12-30-05](../decisions/2026-12-30-05-electrolyte-flash.md)):

| NaCl to 130 °C | NaCl + Na2SO4 | H2SO4 to 100 °C | NaOH, KOH to 40 °C | CaCl2 to 34 °C | CO2 over KCl | HCl, total |
|---|---|---|---|---|---|---|
| 0.2 % | 0.1 % | 0.5 % | 1.4 and 1.7 % | 2.4 % | 5 % | 2 % |

**Not good:** the pressure of HCl alone above 60 °C over more than 4 mol/kg (1.8 times too high at 5.3 mol/kg and 107 °C, 2.6 times at 6.5), HNO3 above 7 mol/kg (1.5 times), NH3 (10 % too low at
6.5 mol/kg in water; over 7 mol/kg NaOH the measured pressure is 2 to 3 times the calculated one, because the data have no number for how ions act on it). Each stands in the warning of the answer.

### Other substances

A molecule that the ion data do not know (ethanol, sugar) may be up to **1 mol %** of the liquid; the undissociated part of an organic acid counts too. It behaves as in pure water; the salt does not act on it.
Evidence: methanol at 3 to 4 mol % in brine of 0 to 5 mol/kg NaCl, 40 to 124 °C (doi 10.1021/je049783k). The pressure of water is right within 2 % on average; that of methanol is up to half too low, so the total is up to
15 % too low. At 1 mol % this is about 5 %. Ethanol over 1.2 mol/kg Na2SO4: the measured salt effect is a factor 2.4 (doi 10.1021/je0600956). Gases with a Henry's law constant (nitrogen, oxygen ...) have no such limit.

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
chepta ph NaOH=1 CO2=0.5                                                    pH 11.52, and every ion with its amount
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
| What can be typed | the 12 salts, acids and bases; CO2, NH3, SO2, phosphoric acid; the organic acids and bases of the table [below](#organic-acids-and-bases); a salt of two known ions by its formula (`KH2PO4`); single ions (`HCO3-`), if their charges cancel |
| Reactions | found by the program. One can be switched off (`without: ["sulfate-2"]`, `--without`); the answer carries a warning |
| pH | -log10 of the activity of H+ on the molality scale. In strong solutions a pH meter can differ by some tenths |
| Steepest places | the equivalence points that show on the curve |
| Curve too strong for the model | it stops there and says why |
| Solids | not looked for yet (step E7): everything is taken as dissolved, also where calcium carbonate or a salt above its solubility would fall out. Every answer says so (`solids`) |

### How good the pH is

| Compared with | Result |
|---|---|
| PHREEQC 3.8.6, 31 solutions, 5 to 60 °C, both with the Survey's numbers | the same within 0.0002 in pH and 0.0002 in ln of each molality |
| A second program in Python, another method | the same within 0.00003 in pH |
| Certified carbonate buffer (NIST), 10 to 35 °C | 0.009 to 0.014 too low; its uncertainty is 0.010 |
| Measured phosphate buffers with HCl, pH 2.3 | within 0.003 |
| Certified phosphate buffers (NIST), 5 to 50 °C | 0.004 to 0.011 too low; its uncertainty is about 0.01 |
| Phosphate with caustic, pH 11.6 to 11.8 | 0.002 to 0.024 too low |

Before 2026-12-29 the phosphate buffers were 0.06 off: there were no Pitzer numbers for sodium and potassium with the phosphate ions. Now H2PO4- and HPO4-2 have measured ones
(within 1.2 % of their tables; Na2HPO4 to 2, K2HPO4 to 0.8 mol/kg), and PO4-3 takes those of trisodium citrate, as an estimate. The buffers were not used for it. Salts without numbers,
sulfite for example, are named in a warning, and above 0.1 mol/kg of both ions the solution is refused.

**CHEPTA and PHREEQC as shipped differ for caustic with CO2,** because CHEPTA uses other numbers for NaHCO3 and NaOH, and PHREEQC another convention for a single ion:

| 1 mol/kg NaOH with | CHEPTA | PHREEQC, CHEPTA's convention | PHREEQC as shipped |
|---|---|---|---|
| 0.5 mol CO2 | 11.52 | 11.50 | 11.57 |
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
| More concentrated than the tables the pairs were compared with | warning; **refused** above 1.5 times that, and above 1.1 times where the solution is also more than 15 K outside the temperatures of its pairs |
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
- **E5, heats:** one place, `excess()` in `src/thermo/electrolyte/enthalpy.js`; the flash already adds it to every liquid. `r.extent_mol[q]` is how far reaction q of `s.reactions` went, per kg of the water put in, and `r.lnK_dT[q]` its slope, so the heat of the
  equilibrium is Σ extent × R T² × lnK_dT. For the excess part: excess enthalpy = −R T² (Σ m_i ∂ln γ_i/∂T + (1/M_w) ∂ln a_w/∂T) per kg of water. For NaCl the slope agrees with the printed one from 25 to 100 °C. Pairs known at 25 °C only have no temperature slope of
  their own: their heats of dilution will be rough.
- **New weak acids and bases:** a line in the reaction list of `ions.json` (through `electrolyte_data.py`) and its species; `component` links the neutral one to
  CHEPTA's component, whose names then work. No code. A reaction with two reactants of its own (a carbamate) is also only data; none is there yet, so it is not tested.
- **Estimated ion pairs:** a pair in `pitzer.json` with `"tier": "estimate"` and `"like": "Na+ with NO3-"` is used, named in a warning and listed in `estimated_pairs`.
- **E11, electrolyte NRTL:** must also give `pairs(m)`; it must return the same quantities on the same scale (molality, infinite dilution in water). A mixed solvent needs one more argument, the
  solvent's composition; Pitzer will refuse it.
- **Electrochemical cell:** each side of the membrane is its own call with its own ions. Only neutral combinations (Na+ with OH-) are free of a convention; a single
  ion's activity follows Pitzer's own, unscaled. The test repeats the proposal's Na2SO4 example (118.9, 152.2 and 164.4 kJ/mol).

## Equations

USGS report WRI 88-4153 (Plummer et al. 1988) and the PHREEQC source; written as one excess Gibbs energy, from which all else is derived, so the
Gibbs-Duhem equation holds exactly. The unsymmetrical mixing term is included. Pressure: 1 atm, or water's vapour pressure if higher; its effect is left out.
