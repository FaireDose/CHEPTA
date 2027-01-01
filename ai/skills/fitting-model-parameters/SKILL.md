---
name: fitting-model-parameters
description: Fit, refit or reject CHEPTA model parameters (NRTL, UNIQUAC or Wilson pairs, k_ij and MHV1 sets, pure-component records fitted to measured data, solubility curves), or judge a set someone else fitted. Use when the question is whether a set should be fitted, kept, replaced or rejected, or when a plant result depends on an estimated, warned or out-of-range set. It checks the compound and isomer, the source and its conditions, fitted against independent observations, the range of use, the effect in engineering units, and, when no open data exist, the exact measurement that would decide. Go to ai/skills/building-a-process-simulator/SKILL.md when the numbers are right but a solver, model or interface misbehaves, and to ai/skills/developing-process-options/SKILL.md when tuning repeats without new information or several mechanisms could explain a result.
---

# Fitting or judging model parameters

This skill is for CHEPTA engine workers and CHEPTA-Lab plant workers who fit a parameter set, or decide whether a set
is fit for use. It gives the **method**. The **rules** are in [docs/DATA_RULES.md](../../../docs/DATA_RULES.md), and they
win where the two differ. Read DATA_RULES in full before any data change (AGENTS.md). This page only points to the
section each step needs.

## When to use it

- Someone asks "fit it?", "refit it?", "is this set good enough?" or "why was this set rejected?".
- A plant result depends on a pair that is **estimated** ("estimated from Modified UNIFAC 2.0"), carries a
  **fit-quality** warning, or is used **outside its data range**.
- New open data turned up for a pair or a property that already has a set.

Not this skill:

| The question is really | Go to |
|---|---|
| The parameters are right, but a flash, a column or an interface gives a wrong or no answer | [building-a-process-simulator](../building-a-process-simulator/SKILL.md) |
| The same case has been tuned again and again with nothing new learned, or several causes could explain the result | [developing-process-options](../developing-process-options/SKILL.md) |
| Measured sets of a **pure-component** property disagree with a record or with each other | [refit-or-not.md](../chepta-contributor/cards/refit-or-not.md) |
| A property is missing and the question is what still works without it | [missing-property.md](../chepta-contributor/cards/missing-property.md) |

## The six checks

Do them in this order. Each check can end the job: a wrong isomer or a closed source stops a fit before any number is
computed.

| # | Check | The question | Authority |
|---|---|---|---|
| 1 | Compound and isomer | Did the source measure the same compound CHEPTA has? | DATA_RULES sections 2 and 3 ("Stereoisomers"); `validation/data/component_registry.json` |
| 2 | Source and conditions | Is the source open, and what T, P, phase and composition does each set cover? | AGENTS.md rule 1; DATA_RULES section 1 |
| 3 | Fitted versus independent | Which data were fitted, and which were kept back to test the fit? | DATA_RULES sections 3 (step 4 of the pooling rule) and 5 |
| 4 | Applicability | Where may the set be used, and what does CHEPTA do outside it? | DATA_RULES sections 3 ("Ranges") and 5 |
| 5 | Effect in engineering units | What does the change do to a boiling point, a purity, a duty, a split? | this page |
| 6 | No open data | Which exact measurement would decide, and where was it searched? | DATA_RULES section 1 ("How to search"), section 13 |

### 1. Compound and isomer

- Match the **CAS number** of the measured compound with the CHEPTA component in
  `validation/data/component_registry.json` (the only list the data scripts read) and `src/data/components.json`.
- Read which isomer the source measured, not only its name. Mirror images (enantiomers, racemate) may share data;
  diastereomers may not (DATA_RULES section 3, "Stereoisomers"). Example: Seo et al. 2024 measured
  levo-2,3-butanediol, a different CAS from CHEPTA's 2,3-butanediol, so that table was not fitted
  ([decision 2026-12-03-02](../../../docs/decisions/2026-12-03-02-butyl-acetate-pairs.md), answer 6).
- A compound CHEPTA does not have is proposed for addition, never replaced by a neighbour (AGENTS.md rule 8).

### 2. Source and conditions

- Go through the open sources in the order of AGENTS.md rule 1. Mixture data come straight from the ThermoML Archive
  and open articles (DATA_RULES section 1, table).
- For **each set**, write one line: article, kind (isobaric T-x-y, isothermal P-x, excess enthalpy, LLE, azeotrope),
  T range, P range, phases, composition range, number of points, stated uncertainty.
- Check that the set's pure end points agree with CHEPTA's vapour-pressure records within 1 K (DATA_RULES section 5).
  Only the maintainer waives this, and the decision file quotes them.
- Use the same vapour model in the fit and in the engine. Acetic acid's pairs are fitted with its chemical theory
  (dimerization) because the engine uses it on every stage (METHOD_SELECTION.md, row "A dimerizing acid").
- `python validation/python/fit_job.py --pair A B --model NRTL` lists the installed sets, their ranges and the
  ThermoML hits, without the network.

### 3. Fitted versus independent observations

A good fit to the data it was fitted to proves little. Before the fit, decide which data will **test** it.

- **Held out on purpose:** excess enthalpies, liquid-liquid data, a one-liquid observation, a measured azeotrope, or
  another laboratory's set. These test the temperature dependence and the phase behaviour that the vapour-liquid fit
  alone does not fix.
- **Left out for a stated reason** (DATA_RULES section 3, rule 3): name the reason and keep the set as a check file, so
  the test can still show how far it lies.
- Report both columns: deviation on the fitted data, deviation on the independent data. A set that fits better but
  fails an independent check is rejected (example 1).
- Pairs that can split into two liquids: classify first (DATA_RULES section 5, "Two liquids"). A vapour-liquid set is
  not evidence of one liquid.

### 4. Applicability

Write down the range the set may be used in: the T, P and composition range of the fitted data, and the class range
of the two-liquid evidence. Then compare it with the plant's operating range. What CHEPTA does outside it:

| Situation | Default mode | Strict range mode (`strictRanges: true`) |
|---|---|---|
| A pair set used outside the temperatures of its data | used as it is; a warning beyond 10 K (`RANGE_MARGIN_K`, `src/thermo/library.js`) and an extrapolation note from the first kelvin | the same: pair sets are not refused ([decision 2026-11-13-03](../../../docs/decisions/2026-11-13-03-extrapolation-policy.md), question 3) |
| A pair with no set | estimated from Modified UNIFAC 2.0, with a warning in every result | refused |
| A pure-component record outside its range | continued in a safe form, with a warning | refused |

So a set used far outside its data warns, but it does not stop the run. The worker must read the warnings and say
whether the plant's operating point is inside the set's range. A temperature-dependent set (a + b/T) is the riskiest
outside its data, because its temperature dependence keeps going. For a cubic-EOS k_ij = a + b/T, CHEPTA holds the
value outside its data range, joined smoothly over 10 K so that enthalpy and entropy stay continuous, with the warning
kept ([decision 2026-12-12-01](../../../docs/decisions/2026-12-12-01-kij-hold-at-range-end.md)): a hydrogen + toluene
set had drifted to -0.79 at 90 K and made spurious phase splits. An NRTL tau = a + b/T is the model's own form and is
not held.

### 5. The effect in engineering units

A deviation of "1.6 K AAD" does not tell an engineer whether the plant changes. For every fit, refit or rejection, state
what it does to a number the plant is designed on:

- a boiling point or azeotrope temperature, in K, and the azeotrope's composition;
- a product purity or a component loss (mol fraction, kmol/h);
- a duty, in kW;
- which stages hold two liquids, or where a split begins.

How:

1. Pick the request or block that uses the set (a Lab case, or a section cut with
   `node bin/chepta.mjs section ... --verify`).
2. Run it before and after. `fit_job.py --pair A B --model M --run DIR --request R.json --quantity /json/pointer`
   refits in a temporary clone and replays the request both ways (DATA_RULES section 13). It is an experiment, not a
   data change.
3. Compare the change with the margin that drives the plant: the boiling-point gap between key components, a purity
   specification, an exchanger's approach. A 0.1 K shift is harmless in a wide split and decisive when two boiling
   points are 0.05 K apart (example 2).

The rest of "explaining an update in engineering units" (solver changes, model changes) belongs to the simulator
skill.

### 6. When no open data exist: name the exact missing measurement

"No open data" is not the end. Write the measurement that would decide, specific enough for a person to order it
or find it:

| Field | Example |
|---|---|
| System | acetic acid (64-19-7) + 1-butanol (71-36-3) |
| Kind | isobaric T-x-y, with a consistency test |
| Conditions | 101.3 kPa (the plant: 111-324 kPa) |
| Composition range | the whole range, densest where the estimate puts its feature (x_acid 0.4-0.7) |
| Why it decides | it shows whether a maximum-boiling azeotrope exists, and whether it lies above the ester's boiling point |

Then record where it was searched, so the next worker starts where you stopped (DATA_RULES section 1, "How to search",
steps 1-7):

- `gap_report.py` (`--new ID:CAS` for a new chemical) for the databases;
- the ThermoML Archive: `validation/data/vle/index.json`, `archive_index.json`, and `https://trc.nist.gov/ThermoML/<doi>.xml`
  for each DOI;
- OpenAlex (`api.openalex.org`) and `fulltext_search.py` for open articles;
- `open_copy.py DOI ... --all` (and `--supplements`) for every DOI found;
- what a person must download by hand goes to `docs/missing-properties/TO_DOWNLOAD.md`.

Write it in the decision file and in a search record under `validation/data/searches/`.

## Decide and record

- Choose one outcome: **fit** (by the rule), **keep** (with a known issue or quality warning), **hold** (with the
  measurement that would decide), or **reject** (with the independent evidence).
- A rule exception is the maintainer's: quote it, dated, in the decision file and in the fit's `exception`.
- Never change validation data or tests to make a fit pass (AGENTS.md rule 6). A test whose expectations a new default
  would move is a reason to ask, not to edit (example 3).
- Ask the person to check every transcribed number against the source (AGENTS.md rule 4).

**Hand-over, one short table:** set and outcome; data fitted (sets, ranges); independent checks and their deviations;
range of use against the plant's range; effect in engineering units; what the maintainer must decide.

## Worked examples

### 1. Water + 1,4-butanediol: a better fit rejected by an independent observation

[Decision 2026-12-04-01](../../../docs/decisions/2026-12-04-01-water-bdo-wilson.md); test `test/water-bdo.test.js`;
data `validation/data/water_bdo_seo2024_{101,80,60,40}kPa.json` (Seo et al. 2024, four isobars).

- Fitted: the constant Wilson, NRTL and UNIQUAC sets, kept as the default with a quality warning (outside the wider
  limits, by the maintainer's exception).
- Rejected: a temperature-dependent Wilson set that followed the isobars more closely. Its excess enthalpy missed
  Nagamachi and Francesconi 2006 (ThermoML Archive; not fitted) by about 21.5 kJ/mol, about 20 times the largest
  measured value.
- Lesson: decide the independent check (here excess enthalpy) before the fit. The temperature dependence is what
  carries a set to the plant's other temperatures, and only an enthalpy tests it.

### 2. Acetic acid + n-butanol: no open data, the estimate kept, the missing measurement named

[Decision 2026-12-03-02](../../../docs/decisions/2026-12-03-02-butyl-acetate-pairs.md) (first search);
[decision 2026-12-09-05](../../../docs/decisions/2026-12-09-05-fitting-skill.md) (this search);
`validation/data/searches/2026-12-03-butyl-acetate-pairs.json`.

- The pair esterifies while it is measured; the ThermoML Archive has no binary set of it. CHEPTA estimates it from
  Modified UNIFAC 2.0 and labels it "predicted". The acid's dimerization is part of the vapour model and must be part
  of any fit (check 2).
- Engineering effect (CHEPTA-Lab, BA-CR2, public:
  https://github.com/FaireDose/CHEPTA-Lab/blob/7d567ac/reports/lab-turn1-handoff.md): the estimate gives a
  maximum-boiling azeotrope at 126.0 °C at 1 atm, above n-butyl acetate's 125.9 °C, so the azeotrope, not the product
  ester, is the heaviest boiler of the column. Lab reports that making the pair ideal halves the case's ester loss, but
  that alone does not make the first column reproducible. A 0.1 K question decides the column (check 5).
- The exact missing measurement is the table in check 6. The search of 2026-12-09 found leads, not data. They are
  listed in the decision file; fitting any of them is a separate task.
- Follow-up: the pair was then fitted to the first lead, Grob 2004's near-binary isobars at 30-90 kPa, with the
  reaction products renormalized out ([decision 2026-12-09-10](../../../docs/decisions/2026-12-09-10-acid-butanol-grob.md)).
  The fit follows its data within 0.25 K but fails the independent check in sign: H^E about -500 J/mol against
  Golikova's measured +475 J/mol. The azeotrope moves to 122.45 °C, 3.5 K below the ester. Check 3 in practice: the
  enthalpy shows what the isobars cannot, the temperature dependence. The maintainer kept the fitted sets as the
  default, because the estimate misses both the isobars and the sign, and the disagreement is a known issue in
  `src/data/known-issues.json` (decision 2026-12-12-02).

### 3. Tie lines at room temperature against a column at the boiling point

[Decision 2026-11-11-06](../../../docs/decisions/2026-11-11-06-two-liquid-refit-followup.md) (1-butanol + water);
tests `test/library.test.js` (`KEPT_NON_DEFAULT`) and `test/benchmark-columns.test.js` (case F1); data
`validation/data/two_liquids/lle/1-butanol_water.json` and the three files
`validation/data/1-butanol_water_*` (Garcia-Cano and Saquete 2020, Gomis et al. 2013).

- Of the 36 tie lines, 28 lie below 330 K. The column's decanter and its top stages run at the heterogeneous
  azeotrope, near 366 K.
- What the worker checked: the split and the azeotrope **at the column's temperature**. One more tie line and two
  azeotrope points measured there were added to the joint fit, and the fitted NRTL set was compared with them. The
  worker also checked what the column does: with the new set, the two liquids moved to other stages of case F1.
- Outcome: the fitted set was written as a **non-default** set. The column cases' expectations are validation data and
  were not changed. Making it the default is the maintainer's decision, with the cases re-derived on purpose.
- The same trap in its plain form: `validation/data/two_liquids/lle/cyclohexanone_water.json` has tie lines at 298.2 K
  only. Without a point near the boiling point, a fit to them says nothing about the split in a column. Name that
  measurement (check 6) and do not trust the split there.

### 4. Hydrogen + toluene: open sets that disagree, decided by the maintainer

[Decision 2026-12-09-13](../../../docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md).

- Near 300 K, Tsuji et al. 2005 and Aslam et al. 2016 (with Yin and Tan 2006) disagree by about 13 % in pressure.
  DATA_RULES section 3 lets a worker choose between disagreeing sets only for a stated physical reason, or when a set
  fails the independent checks; otherwise the sets are held for the maintainer.
- The maintainer chose by reputation and citations (OpenAlex counts, recorded with the date read): Aslam 2016. It is
  an explicit exception, for this pair only. The independent set, Yin and Tan (not fitted), leaned the same way.
- The fit missed the 5 % gate (5.4 % PR, 6.4 % SRK) and was written with a fit-quality known issue. Whether Lab's
  250 kPa liquid boils turned on this pair, so the exact missing measurement was named: hydrogen in toluene at
  290-320 K and 1-8 MPa, from a third laboratory.

### 5. Salts of organic acids: numbers borrowed from a similar salt

[Decision 2026-12-29-07](../../../docs/decisions/2026-12-29-07-organic-acids-as-ions.md); script `validation/python/organic_ions.py`.

- **A first measurement does not always replace an estimate:** compare the paper's own series first. Two series of freezing points of one salt gave 1.05 and 0.69 for the same
  number, so they became a test and not a fit ([2026-12-30-03](../../../docs/decisions/2026-12-30-03-disodium-terephthalate-check.md)).
- **Test the loan before using it.** Leave a measured salt out, give it its neighbour's numbers, and write down the largest error. That error goes into the
  record and the warning. Sodium propionate stands for benzoate within 1 %, but for acetate only within 6 % (φ) and 14 % (γ).
- **The mean of a family is not safer** than its middle member: one odd salt (formate) spoils it.
- **Charge first, then the distance between the charges, then OH groups.** Fumarate and maleate have the same formula and differ by 17 % in φ.
- **Say when no test exists.** If only one salt of its kind was measured, take the error of using the wrong kind.
- **A database typed over by others:** check each constant with its own heat and entropy (dG = dH - T dS). It costs nothing and finds wrong signs.
- **A licence can forbid shipping but not looking.** Use such a list to find and compare, and take each value from an open source.
- **Data that start at 0.3 mol/kg do not fix the dilute part.** Hold beta1 at the value of similar salts, or the fit goes wrong exactly where a buffer works.
- **New data can break tests that assumed a gap** (PHREEQC compared without the new pairs). Change what is compared, never the expected value.

### 6. Viscosity of liquid mixtures: 240 small fits and one general rule

[Decision 2026-12-30-04](../../../docs/decisions/2026-12-30-04-liquid-mixture-viscosity.md); script `validation/liquid_viscosity_fit.mjs`.

- **Look at the shape before adding numbers.** By mole fraction the excess with water needs many terms; by volume fraction three are enough, and all systems look alike.
- **Hold back what the rule will meet:** whole systems for a general rule, whole articles for a pair, the warm half for the temperature, mixtures of three for the way pairs add up.
- **State the error of another laboratory, not of the fit.** One article is followed within 1 %; a second one lies 6 % away on average, 21 % for 1 in 20.
- **Pull a weak fit towards the general rule,** not towards zero: data up to 10 % of a component then stay sensible at 50 %.
- **An archive has typing errors:** Celsius stored as kelvin, zeros, a set 40 % off. Compare the articles with each other first.

### 7. Heats of salt solutions: the temperature terms of an ion model

[Decision 2026-12-30-11](../../../docs/decisions/2026-12-30-11-electrolyte-heats.md); script `validation/python/electrolyte_heats.py`.

- **A heat of dilution fixes the change with temperature,** which activities at 25 °C cannot. HCl fitted to its heats alone met its measured pressures at 107 °C, which had been 2.6 times too high.
- **Choose the form that stays tame.** a (1/T - 1/T0) + b ln(T/T0) makes the heat a straight line in T. Powers of T fit as well and run away outside.
- **Keep the numbers at 25 °C** and fit only the slopes: what was reviewed stays reviewed.
- **Look at what a better heat does to the activities.** For Na2SO4 it made them worse, so it was not taken; for CaCl2 those at 100 °C were held in the fit.
- **Read how a table was made before using it.** A report printed two tables of one acid: in the second the change of the heat capacity had been adjusted until vapour pressures fitted. Only the first is measured
  ([2026-12-30-13](../../../docs/decisions/2026-12-30-13-strong-acid-and-caustic-feeds.md)).
- **Check a table read by eye with thermodynamics:** the partial heats of water and acid must be the tangents of one curve (Gibbs-Duhem). A wrong digit shows at once.
- **Old books are free now:** the International Critical Tables (1926 to 1930) are in the public domain in the USA and hold densities, heat capacities and vapour pressures of acids and bases.
- **Report texts can be free where the PDF refuses programs:** CORE's interface holds the text of old laboratory reports.

### 7b. Strong acid and caustic: electrolyte NRTL with bound water

[Decision 2026-12-31-01](../../../docs/decisions/2026-12-31-01-electrolyte-nrtl.md); script `validation/python/enrtl_fit.py`.

- **When a model misses by 30 %, look for the missing physics before adding numbers.** Water bound to the ions took caustic from 26 to 2 %; a fixed amount of it only to 14 %.
- **Activities at one temperature and heats predict the rest.** HCl pressures to 110 °C came out within 6 % with no pressure in the fit.
- **Look at the heat capacity after a fit of heats and pressures.** The first fit met both, and hot 65 % nitric acid had none left; the flash then found two answers.
- **When an old table contradicts a new one, find a third source** (here the humidity over saturated caustic) before following either.

### 8. Solubility constants of salts

[Decision 2026-12-30-12](../../../docs/decisions/2026-12-30-12-salt-crystals.md); script `validation/python/salt_solubility.py`.

- **Fit one number first,** the constant at 25 °C, and take its change with temperature from the measured heat of dissolving. If the solubility from 0 to 100 °C then comes out, the ion model is good up to saturation.
  If it does not, the model is off there: correct the constant only, and leave the heat alone.
- **Hold back other laboratories, not every second point** of one table: they differ by 1 to 2 %, one table differs from itself by 0.2 %.
- **Two salts together are the hardest test** and need no fit: NaCl with KCl, or a salt in its own acid.
- **Mark the measured solid.** Some tables go on with a crystal that is no longer the stable one; compare such points with their own crystal or leave them out.
- **Old tables have misprints.** A row that breaks the curve while its neighbours fit is left out, with the reason in the file.

### 9. Volumes, heats and rates of ions

[Decision 2026-12-31-02](../../../docs/decisions/2026-12-31-02-ion-reactions.md); script `validation/python/reference_ion_reactions.py` (the ion volumes were replaced by section 10).

- **Read the program, not only its data file.** A factor of 100,000 on one term of the ion volumes stands in PHREEQC's source code alone; without it densities were 4 to 9 % too low. Measured densities showed it at once.
- **Check a zero with the numbers it does not use:** acetate from acetic acid against the NBS table, not only sodium against itself.
- **Old free tables hold rate constants too** (International Critical Tables, volume VII). Read the page picture: in a book of 1908 the text layer had wrong digits.

### 10. Density and viscosity of solutions

[Decision 2026-12-31-04](../../../docs/decisions/2026-12-31-04-salt-solution-properties.md); script `validation/python/solution_properties.py`.

- **A good fit says nothing about the outside.** Every curve fitted within 0.1 %, and hot 50 % KOH still got heavier when heated. Scan all pairs, strengths and temperatures for nonsense before you believe a fit.
- **Give a curve only the terms its data can hold.** Temperature may bend with strength only where strong solutions were measured hot.
- **A range has corners.** "Measured to 50 % and to 75 °C" may mean 50 % at 18 °C only. Keep the range of the strongest solutions apart and warn there.
- **An impossible number may be another quantity.** Densities of 20 kg/m³ in ThermoML were differences from water, not errors.
- **One article against four:** look at each article's own error before you blame the model; leave it out only with the reason written down.

### 11. Sulfite and bisulfite: two salts that turn into each other

[Decision 2026-12-31-06](../../../docs/decisions/2026-12-31-06-so2-in-caustic.md); script `validation/python/sulfites.py`; test [test/sulfites.test.js](../../../test/sulfites.test.js).

- **Fit salts that react with each other in one go,** with every kind of data: water, gas pressure, freezing, solubility. One kind alone gives numbers that fail on the others.
- **Leave each set out once.** The one whose removal halves the misfit of all others is the odd one: write the reason in the data file.
- **At a neutral salt the gas pressure is steepest.** 0.5 % of lost gas makes a factor of two there. Fit beside that point, keep the point as a test, and say how far off it is.
- **Old measurements live on in free theses.** A table of 1938 behind a paywall was printed again in an open thesis of 2001.
- **What a model cannot hold, do not fit.** Electrolyte NRTL has no number for two negative ions: its error with caustic is told, not hidden in the other numbers.

### 12. Salts with a second solvent

[Decision 2026-12-31-05](../../../docs/decisions/2026-12-31-05-salts-with-alcohol.md); script `validation/python/enrtl_alcohol_fit.py`.

- **A small average error can hide a model that bends the wrong way.** The best fit of NaCl with ethanol met its data and split warm brine into two liquids that nobody has seen. Look at the curvature of the Gibbs energy over the whole range, not only at the measured rows.
- **What was seen as one liquid is data too.** Put it into the fit as a condition; it cost little and made the vapour over CaCl2 better.
- **Take the error of the pair without salt off first,** where the same laboratory measured it: else the salt's numbers repair the solvent's.
- **The same column under a wrong unit agrees with itself.** One archive record called a mass fraction a mole fraction; only a second laboratory showed it.
- **Take a correction out again when its cause is mended.** An error of 0.24 blamed on the pair without salt was 0.03 after the pair was refitted.

### 13. One set for boiling and for the heat of mixing

[Decision 2027-01-01-01](../../../docs/decisions/2027-01-01-01-ethanol-water-heat.md); script `validation/python/ethanol_water_heat.py`.

- **Mix the two cold liquids on paper before you trust a boiling fit.** Water and ethanol came out 6 K colder and are 7 K warmer. Boiling points at one pressure say nothing about heat.
- **Count what the form can do.** With a + b/T the heat hardly changes with the temperature; where the measured heat changes its sign, one more term (c ln T) is needed. A second more (d T) did not help: what was left was the shape over the composition.
- **Give the boiling data the small error they have** (0.05 K, 0.001 in y). Ten times looser, the heats moved the azeotrope to pure ethanol with an average error that still looked fine.
- **Start from several points.** UNIQUAC had four minima; the best one depended on the weights.
- **Activities at infinite dilution hold the end** that neither boiling points nor heats fix.
- **Other laboratories' heats at temperatures between the fitted ones are the best test:** 40 to 60 J/mol away here.
- **Old tables reach where new data stop:** the heats at 0 °C are from 1907, and agree with those of 2006 where both measured.
- **Look where the refit got worse, and write it down.** Ethanol with water improved at 1 atm, but at 13 kPa the azeotrope still stops at 91.8 mol % (measured 95 to 97), and the mixture with cyclohexane is up to 0.80 K off (0.51 before).
- **A new default gets its own name** and the old set stays, so a saved project can go back to it.

### 14. One fault found: look for its relatives before the next refit

[Decision 2027-01-01-03](../../../docs/decisions/2027-01-01-03-skills-lessons.md); script `validation/heat_of_mixing_screen.mjs`.

- **A fault of the method is never alone.** The boiling fits that gave ethanol and water a wrong heat were made the same way for the other pairs. A screen of all 548 took a second; 152 lie more than 1000 J/mol from a prediction.
- **Judge the judge first.** Where heats were measured, the prediction itself is 75 to 310 J/mol off. So a distance of 200 says nothing, one of 2000 says "look here". Only a measurement says which of the two is wrong.
- **Two models that agree to the last digit are one model.** A mistyped name gave the same model twice and a table full of zeros, which looked like good news. Let the script stop when nothing differs.
- **Sort by harm, not by distance.** First the pairs with measured heats that are used in plants (methanol, the propanols and glycerol with water). Pairs without data get a warning, not a fit to the prediction.
- **A pair is stored in more than one place.** The ion model with alcohol was fitted on top of a pair: refit the pair, and its salts must be fitted again.
