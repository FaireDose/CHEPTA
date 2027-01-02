---
name: building-a-process-simulator
description: Diagnose and fix a failing or suspect CHEPTA result (a flash, a unit, a column, a recycle loop or a whole plant that refuses, times out, converges somewhere odd or disagrees with a reference), for CHEPTA engine workers and for CHEPTA-Lab workers who reduce a plant failure into a small request. Use when a solve fails or looks wrong and the cause is not yet known. It keeps the smallest failing operation, sorts the cause into one of four kinds (the specification, properties and data, a search failure, an unsupported state), and explains a fix in engineering units. A parameter set to fit, refit or judge goes to ai/skills/fitting-model-parameters/SKILL.md; tuning that repeats without new information, or a result that more than one mechanism could explain, goes to ai/skills/developing-process-options/SKILL.md.
---

# Building a process simulator: diagnosing a failing result

This skill is the **method** for one failing or suspect result. The **rules** stay where they are, and they win where
this page differs: [AGENTS.md](../../../AGENTS.md), the property method by
[docs/METHOD_SELECTION.md](../../../docs/METHOD_SELECTION.md), the dated decision files in
[docs/decisions/](../../../docs/decisions/), and the tests. This page points to the passage; it does not restate it.
Numbers below are quoted from the linked records; never use a number from memory (AGENTS.md rule 2).

## When to use it

- A flash, a unit, a column or a recycle loop refuses, stops at its time limit, or ends with `not_converged`.
- A result converges but looks wrong: a phase that should not be there, a purity on the wrong side, a flow that
  jumped after an update.
- A CHEPTA-Lab plant fails and the failure must become a small request that CHEPTA can reproduce.

Not for: whether a parameter set is good enough ([fitting-model-parameters](../fitting-model-parameters/SKILL.md)); choosing between several
plausible explanations or process options ([developing-process-options](../developing-process-options/SKILL.md)).

## Step 1: keep the smallest failing operation

Before any change, save the case that fails, exactly as it failed:

| Keep | Why | How |
|---|---|---|
| The **actual feed at the failure** (T, P or H, every component flow), not the paper's feed | inside a recycle the block sees an iterate, not the design feed; M7 and M8 failed only on certain inlets | the full result's stream at the failing block; `chepta section` (below) |
| The **property method** and its options (mixing rule, `sets`, strict or lenient ranges) | the same state can be fine on PR (k_ij) and fail on PR + gE (MHV1): M7 | copy the request's `thermo` block unchanged |
| The **phase constraints** (`phases: "VL"` or `"VLL"`, the condenser kind, which outlets are connected) | a two-liquid state behaves differently from a one-liquid one | copy the block unchanged |
| The **time limit** (`limits.time_ms`, `solver.timeLimit_s`) | a time-out is not a refusal; M9 ran out of time, it was not unreachable | note the limit and the time the run took |

How to cut it:

1. Run with a summary first: `node bin/chepta.mjs request R.json --summary`. The summary names the outcome, the
   slowest blocks, the error with its reason and best point, and the paths to what was left out
   ([docs/models/tools.md](../../../docs/models/tools.md), "A short run summary";
   [decision 2026-11-27-02](../../../docs/decisions/2026-11-27-02-cli-run-summary.md)).
2. Open the full result (`R.result.json`) only for `error.details`: the failing block, its inlet state, the trial
   phase, `best` (the closest point a search reached), `range`, `extrapolations`, `two_liquids`.
3. Cut the failing blocks out of the plant:
   `node bin/chepta.mjs section --request R.json --result R.result.json --block ID [--block ID ...] --verify`.
   Cut inlets become feeds at the saved state; `--verify` replays the section and compares every stream
   ([decision 2026-12-01-02](../../../docs/decisions/2026-12-01-02-agent-tools-section.md)). If the section passes
   while the plant fails, the cause is in the loop, not the block.
4. Save the small request under `validation/data/` with a README that says where it came from (as
   [validation/data/lab-requests-063-mhv1/](../../../validation/data/lab-requests-063-mhv1/README.md) does), and write
   the test before the fix.

## Step 2: sort the cause into one of four kinds

Ask the questions in this order. The first "yes" is usually the kind.

| Kind | The question | What to do |
|---|---|---|
| **1. The specification** | Can any column or unit meet this value with this feed? Is the target already exceeded by the feed? Is the variable the one the user meant (which flow, which basis)? | Check reachability before engine work: the feed's own purity, the limits of the free variable, a solved neighbour. Refuse with the right advice, or suggest an independent specification that is reachable. |
| **2. Properties and data** | Is the state inside the range of the records used? Does the method suit the mixture (METHOD_SELECTION rules 1-8)? Does the result carry range or estimated-pair warnings? | Look for an out-of-range state first (rule 8, "Physical sense"). A set to refit goes to fitting-model-parameters. |
| **3. A search failure** | Does the answer exist, but the search started badly, bracketed the wrong interval, took a step too far, or left the range of its search variable? Does direct substitution or a cold start reach it? | Fix the start, the bracket, the step or the range, never the target. Run the control (direct substitution, the same block alone). |
| **4. An unsupported state** | Is the state real, but CHEPTA has no model for it (two liquids where the method returns one, electrolytes, a solid)? | Refuse clearly, naming the state and what is missing. A new capability needs an accepted proposal first ([proposals/](../../../proposals/README.md)). |

A cause of kind 2 or 4 is never fixed by tuning a solver; a cause of kind 3 is never fixed by changing data or a
test (AGENTS.md rule 6).

## Step 3: fix, then explain what changed in engineering units

After a fix, run the same input on the same revision before and after (same request, same commit apart from the fix,
same time limit, one run at a time) and report, in the units an engineer reads:

- the stream flows (kmol/h or kg/h) and compositions of the streams that changed, with the largest change named;
- temperatures in K, pressures in kPa;
- duties in kW and shaft power in kW;
- the product purities and recoveries the specifications ask for;
- which warnings appeared and which went (range, estimated pair, phase), counted per block;
- the outcome, the iterations and the time, measured like for like (below).

When the fix removes a refusal, also check that the new answer is the right size: against a stricter or independent
method, and against the same case without the trace or feature that caused the refusal (CR-1 below).

Say "unchanged to every printed digit" when it is. A fix that changes no result on the cases it was not aimed at is
the usual goal; when it does change them, list them.

## Worked cases

Each case: the lesson, its record, its test, its fixture, and the range the test covers. The numbers stay in the
records.

### M7: a pressure-enthalpy flash failing far below its parameters' range (kind 2, then 3)

- **Lesson:** look for an out-of-range start first. On PR + gE (MHV1), a gas-rich H2 + CO2 + water feed had a
  "bubble point" at 31.36 K, far below the 273-398 K of the rule's CO2 + water NRTL parameters; the P-H flash started
  there and the cubic had no root. The rule now says so (`OUT_OF_RANGE`) and the flash starts from 300 K.
- **Record:** [decision 2026-12-01-03](../../../docs/decisions/2026-12-01-03-mhv1-flash-m7-m8.md), section M7.
- **Test:** [test/mhv1-flash-m7-m8.test.js](../../../test/mhv1-flash-m7-m8.test.js), the three M7 tests.
- **Fixture:** [validation/data/lab-requests-063-mhv1/](../../../validation/data/lab-requests-063-mhv1/README.md)
  (Lab's mini heater and single units).
- **Range:** Lab's methanol-plant units on the paper's inlets, PR + gE (MHV1) against PR (k_ij).

### M8: a real two-liquid state at an intermediate search point (kind 4, then 3)

- **Lesson:** a refusal at a trial state is not the answer's state. Compressor CP3's outlet is vapour, but its
  search from 300 K met a real two-liquid state at 300 K and 7000 kPa first, and the refusal there stopped the plant.
  Check whether the split is real (an independent reference and measured data) before calling it a defect; then let
  the search step past it. Proposal 0030 later made the equation-of-state flash return both liquids.
- **Record:** [decision 2026-12-01-03](../../../docs/decisions/2026-12-01-03-mhv1-flash-m7-m8.md), section M8;
  [proposal 0030](../../../proposals/0030-eos-three-phase-flash.md) and
  [decision 2026-12-02-06](../../../docs/decisions/2026-12-02-06-eos-three-phase-flash.md).
- **Tests:** [test/mhv1-flash-m7-m8.test.js](../../../test/mhv1-flash-m7-m8.test.js) (the M8 tests),
  [test/eos-three-phase.test.js](../../../test/eos-three-phase.test.js).
- **Reference and data:** [validation/python/reference_mhv1_m8.py](../../../validation/python/reference_mhv1_m8.py),
  [validation/data/eos/mhv1_m8_check.json](../../../validation/data/eos/mhv1_m8_check.json),
  [validation/data/eos/king1992_carbon-dioxide_water_lle_298K.json](../../../validation/data/eos/king1992_carbon-dioxide_water_lle_298K.json).
- **Range:** CP3's feed at 300 K and 7000 kPa; CO2 + water at 25 °C and 65.9-76.0 bar; the test file's other
  three-phase cases (water + cyclohexane, water + ethanol + cyclohexane at 101.325 kPa).

### R19: a purity specification the feed already exceeds (kind 1)

- **Lesson:** check reachability before engine work. The feed was 0.99996 mass fraction water and the bottoms were
  asked at 0.9999 as an equality; every column was purer than asked, and the old refusal advised more reflux, the
  opposite of what helps. The refusal now says the specification is exceeded, not out of reach.
- **Record:** [decision 2026-11-20-03](../../../docs/decisions/2026-11-20-03-lab-requests-17-19.md), request 19 (the
  maintainer's note there: a purer product is not a problem in engineering; whether a purity is met as "at least" is
  open).
- **Test:** [test/lab-requests-063.test.js](../../../test/lab-requests-063.test.js), "EA-19".
- **Fixture:** [validation/data/columns/lab-requests-main-415da41/](../../../validation/data/columns/lab-requests-main-415da41/README.md),
  `R19-column-purity-always-exceeded.request.json`.
- **Range:** Lab's column 15 alone (18 stages, R 2).

### M9: ratio and recovery specifications that time out (kind 3)

- **Lesson:** a time-out is not "unreachable". A ratio of a product to the feed is a flow, so solve it as that flow;
  a search that runs out of time returns its closest column in `error.details.best`. When a specification sits at a
  steep knee, offer the independent specification instead (the product flow given), which the same feed reaches
  quickly.
- **Record:** [decision 2026-12-01-04](../../../docs/decisions/2026-12-01-04-column-specs-m9.md).
- **Test:** [test/columns-specs-m9.test.js](../../../test/columns-specs-m9.test.js) (the slow M9 cases run with
  `CHEPTA_SLOW_TESTS=1`).
- **Fixture:** [validation/data/columns/lab-requests-0.6.3/](../../../validation/data/columns/lab-requests-0.6.3/README.md).
- **Range:** benzene + toluene on PR; Lab's 30-stage methanol column on PR + gE (MHV1) with the vapour + liquid
  condenser.

### Total versus phase-specific distillate (kind 1)

- **Lesson:** define at the interface which flow a specification means. With the vapour + liquid condenser,
  `distillate_kmol_h` is the whole distillate (liquid plus vapour), while the outlet and the design-specification
  product `distillate` are the **liquid** distillate and `vapour_distillate` the vapour; the reflux ratio is over the
  liquid distillate. A "distillate" read from the wrong one can look like a large error.
- **Records:** [decision 2026-11-18-05](../../../docs/decisions/2026-11-18-05-vapour-liquid-condenser-proposal.md)
  (answers 2 and 3), [decision 2026-11-18-06](../../../docs/decisions/2026-11-18-06-vapour-liquid-condenser-build.md),
  [decision 2026-11-19-01](../../../docs/decisions/2026-11-19-01-vapour-liquid-condenser-workbench.md) (the labels),
  [decision 2026-11-26-08](../../../docs/decisions/2026-11-26-08-column-design-specs.md) (the condenser's keys among the
  design specifications).
- **Test:** [test/columns-vapour-liquid.test.js](../../../test/columns-vapour-liquid.test.js), "design specifications on
  the two distillates".
- **Fixture:** [validation/data/columns/vapour-liquid/](../../../validation/data/columns/vapour-liquid/) (H1-H4).
- **Range:** constant relative volatility (H1, H2); Lab's methanol column on PR (H3, H4).

### Recycle loops: the non-negative step, the control, like-for-like timing, the replay (kind 3)

- **Lesson 1, the control:** when a loop stops in a block on an accelerated guess, rerun with direct substitution
  (`solver.method: "direct"`). If it stops in the same block, the block is the problem (here a flash, M7's kind), not
  the acceleration.
- **Lesson 2, the step:** an accelerated step that would make a component flow negative is moved back toward the
  pass's result (τ = 0.99) and recorded in `loops[].safeguards`; flows are never clipped silently.
  [Decision 2026-12-02-03](../../../docs/decisions/2026-12-02-03-recycle-step-nonnegative.md);
  [test/flowsheet-step-bound.test.js](../../../test/flowsheet-step-bound.test.js) (a one-separator recycle started
  from a tear guess 100 times its answer; Broyden and Wegstein).
- **Lesson 3, timing:** compare times only from like-for-like starts, one run at a time on the same machine. A run that
  reads loops that had not moved is faster without being more exact
  ([decision 2026-11-26-08](../../../docs/decisions/2026-11-26-08-column-design-specs.md), "Lab's runs").
- **Lesson 4, combined changes:** two changes that each pass can fail together. Run `npm run replay` at release prep;
  a failed case is rerun with direct substitution as the control, and a failure blocks the release until a decision
  file explains it ([decision 2026-12-03-01](../../../docs/decisions/2026-12-03-01-release-replay.md);
  [docs/HANDOVER.md](../../../docs/HANDOVER.md), "The release replay").

### T3-1: no bubble temperature exists at the given pressure (kind 1, not 3)

- **Lesson:** before fixing a search that "fails", check physically whether the answer exists. Lab's toluene liquid
  with traces of hydrogen and methane, on SRK with ChemSep's k_ij, had a bubble pressure above 250 kPa at every
  temperature (at least 252.40 kPa near 278.95 K), so a bubble temperature at 250 kPa did not exist. An independent
  reference (thermo) agreed on all seven of Lab's cases. The fix was the message, not the solver: it no longer calls
  the state "critical", and it hands over the working route with numbers. Give T and VF instead of P, and CHEPTA
  returns the bubble (VF 0) or dew (VF 1) pressure ("make it boil", the maintainer).
- **Records:** [decision 2026-12-09-09](../../../docs/decisions/2026-12-09-09-bubble-light-gases.md); the answer then
  depended on a k_ij checked against open data ([decision 2026-12-09-13](../../../docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md)).
- **Test:** [test/bubble-light-gases.test.js](../../../test/bubble-light-gases.test.js).

### Unphysical trial points in a column start (kind 3)

- **Lesson:** a start that solves a bubble point on a rough trial liquid can land on a mathematical root that no
  liquid can have: toluene-rich liquids at 110-124 K (below toluene's freezing point), liquid hydrogen at 23.8 K. The
  column then stalls or diverges, though its answer exists (the independent MESH solution finds it). Reject such trial
  points: below the liquid's ideal freezing point, or below the highest critical temperature of the feed's
  non-condensable gases. Never accept a start only because its equation was satisfied.
- **Records:** [decision 2026-12-09-12](../../../docs/decisions/2026-12-09-12-column-noncondensables.md) (the start for
  non-condensable gases), [decision 2026-12-11-02](../../../docs/decisions/2026-12-11-02-column-vf0-new-kij.md) (the
  freezing-point test), [decision 2026-12-12-01](../../../docs/decisions/2026-12-12-01-kij-hold-at-range-end.md) (the
  bound on gas-rich trial liquids).
- **Test:** [test/columns-noncondensables.test.js](../../../test/columns-noncondensables.test.js).

### A spurious phase split inside a search leaves a small energy error (kind 3)

- **Lesson:** an energy balance that misses by a tiny amount (2.7e-6 kW) is still a finding. Trace it to the stream
  that carries it before blaming the thermodynamics. Here the k_ij's temperature derivative was right everywhere. The
  vapour distillate was rebuilt by a VF 1 flash, whose bubble-point search went to 90 K, met a spurious split there
  (a k_ij far outside its data) and fell back to a blurred boundary search: 4.2e-5 K below the dew point. At VF 0 or
  1 an equation of state's flash now computes only that saturation point.
- **Records:** [decision 2026-12-11-03](../../../docs/decisions/2026-12-11-03-kij-dT-enthalpy.md).
- **Test:** [test/eos-kij-dT-enthalpy.test.js](../../../test/eos-kij-dT-enthalpy.test.js).

### CR-1: a removed refusal is not yet a right answer (kind 3, then a wrong reference state)

- **Lesson 1, ask for the state the equipment has.** A partial condenser's distillate is a vapour, so its state is the
  dew point. The shortcut column asked for its bubble point, which does not exist at 250 kPa with a little dissolved
  hydrogen and methane, and refused an ordinary column.
- **Lesson 2, once it solves, check the size of the answer.** With the refusal gone the request converged with closed
  balances, and its design was far too small: minimum reflux 0.628 against 1.115 without the gases. Two checks found
  it. **The trace test:** 0.4 mol % of gas must change a design a little, not halve it, so run the same case without the
  trace and with the trace growing from zero. **The stricter method:** the rigorous column at the shortcut's stages and
  reflux recovered 95.4 % of the benzene, not 99 %.
- **Lesson 3, look at where the properties are taken.** The shortcut took q and the volatilities at the feed's bubble
  point, and the gas pulled that point to 312 K, 74 K colder than the column's top. They are now taken without the
  gases. What counts as a gas is judged by its K-value at the column's conditions, not by its critical temperature:
  propane in benzene + toluene is below its critical temperature and has K = 38. The limits (K from 5 to 10) are this
  project's choice; no open source was found for them.
- **Records:** [decision 2026-12-22-01](../../../docs/decisions/2026-12-22-01-shortcut-partial-condenser.md),
  [decision 2026-12-22-02](../../../docs/decisions/2026-12-22-02-shortcut-feed-reference.md).
- **Tests:** [test/columns-shortcut-partial.test.js](../../../test/columns-shortcut-partial.test.js),
  [test/columns-shortcut-feed-gases.test.js](../../../test/columns-shortcut-feed-gases.test.js).
- **Fixture:** [validation/data/columns/shortcut-partial/](../../../validation/data/columns/shortcut-partial/README.md).
- **Range:** the gas sweep from 0 to 50 times the request's gas; light components with K up to 5 still pull the
  reference state down a little.

### A rule from a paper for a new range (the inside of tubes, kind 2)

- **Lesson 1, test all open rules on measured data before choosing,** and keep some data back. The rule that software prefers for liquid conductivity misses water mixtures by 19 %; one that its source gives for hydrocarbons only is within 3.4 %.
- **Lesson 2, test the properties beside the one you were asked about.** The search was for conductivity. The larger error was in the viscosity rule in use since the Pipe: half the measured value in water mixtures.
- **Lesson 3, state an error as its effect on the answer.** "The coefficient would be 3440 in place of 4640" says more than "the viscosity is uncertain".
- **Lesson 4, a worked example can contradict itself.** One prints 1.75 and uses 1.74; another names one set of numbers and calculates with a second. Find which numbers give the printed result, and write it down.
- **Record:** [decision 2026-12-29-10](../../../docs/decisions/2026-12-29-10-tube-side.md). **Test:** [test/tube-side.test.js](../../../test/tube-side.test.js).

### An equation that jumps, inside a search (exchangers with calculated tubes, kind 3)

- **Lesson 1, cut where it jumps.** The coefficient jumps at Reynolds number 2300 and where boiling starts. Judged by the middle of each zone, area and duty jumped too and a search could stop beside the answer. With the zone cut at the point itself the point moves smoothly, and nothing had to be smoothed or frozen.
- **Lesson 2, refuse the answer, not the way to it.** In the third pass of a recycle a stream boiled that does not in the answer. Such a state gets a stand-in while the loop runs, and the converged answer is refused if it still needs it.
- **Lesson 3, find the case that really has no answer** and test its message: here one viscosity for all temperatures.
- **Lesson 4, compare step by step with a published design.** The last number differed by 21 %; the steps showed a chart (16 %) and a squared diameter ratio in the source (12 %).
- **Record:** [decision 2026-12-30-06](../../../docs/decisions/2026-12-30-06-exchanger-tubes.md). **Test:** [test/exchanger-tubes.test.js](../../../test/exchanger-tubes.test.js).

### A column that starts at the wrong temperature (kind 3)

- **Lesson 1, print the start before touching the solver.** A column that works at 385-418 K was started with every
  stage at 164 K, the bubble point of its feed with the gas in it. Nothing separates there, so neither the damping nor
  more iterations could help.
- **Lesson 2, prove the cause by changing one thing.** With only the start's temperature changed (392 K, the feed without
  its gases), every failing case converged in 2 Newton iterations. That is evidence of a cause; a setting that happens
  to work is not.
- **Lesson 3, limit a new path to the case it is for.** Used after every failed start, the new start slowed a good column
  from 19 to 33 s for the same answer. It now runs only where every stage of the ordinary start is colder than the
  gas-free feed's bubble point.
- **Record:** [decision 2026-12-22-03](../../../docs/decisions/2026-12-22-03-rigorous-column-more-gas.md).
- **Test:** [test/columns-more-gas.test.js](../../../test/columns-more-gas.test.js).
- **Range:** partial condenser, to 50 times the request's gas, and methane only to 70 kmol/h.

### Ions in water: a model from published numbers (kind 2)

- **Lesson 1, let a table check itself.** The osmotic and the mean activity coefficient of one salt are tied by Gibbs-Duhem. Integrating one
  and comparing it with the other finds a misread digit without a second reader. In formation tables, the row of a dissolved salt must be the
  sum of its ions: this showed that the NBS row of NO3- (-205.0 kJ/mol) disagrees with four others (-207.36).
- **Lesson 2, recalculate a measured curve for every pair, also from the best source.** The newest file of the U.S. Geological Survey misses
  NaHCO3 by 6 %, its report of 1988 by 0.2 %. The newer number had been changed together with another constant.
- **Lesson 3, look at pure water first.** Three published sets of brines were worthless: at low strength their vapour pressure did not go to
  that of water. Compare the dilute end before blaming the model.
- **Lesson 4, write the model as one function and take its derivatives.** From one excess Gibbs energy, the activities of the ions, that of
  water and all slopes follow, and Gibbs-Duhem holds by itself. The check is a second program that uses the published sums instead.
- **Lesson 5, a better fit of the pure salt can worsen its mixtures; judge by unfitted data.** Refitting K2SO4 cut its own error from 3.7 to 0.1 % and
  raised the largest error of its mixtures with Na2SO4 from 2 to 9 %, because its table ends at saturation. For CaCl2 the "error" was mostly the
  difference between two evaluated tables. MgCl2 passed: the sets that were not fitted got better too.
- **Lesson 6, a percentage needs its quantity.** 8 % in the osmotic coefficient of a dilute solution was 0.2 % in water activity, half the
  uncertainty of the measurement.
- **Record:** [decision 2026-12-29-03](../../../docs/decisions/2026-12-29-03-ions-and-pitzer.md); the model and the interface for the next steps:
  [docs/models/electrolytes.md](../../../docs/models/electrolytes.md).
- **Test:** [test/electrolytes.test.js](../../../test/electrolytes.test.js). **Data:** [validation/data/electrolytes/](../../../validation/data/electrolytes/).
- **Range:** 15 ions, 25 °C to about 6 mol/kg; NaCl, CaCl2 and Na2SO4 to 100 °C.

### Ions at equilibrium and the pH (kind 2 or 3)

- **Lesson 1, take a start that cannot fail, then the fast method.** With all activity coefficients at 1 the amount of H+ only rises with its activity, so halving
  an interval always finds it. Newton's method then needs 2 to 3 steps. In 9 000 random mixtures none failed.
- **Lesson 2, count what is conserved by the reactions, not by element names.** The program finds these amounts from the reactions themselves. Then a new acid is data,
  and 1 mol of acid with 1.000000001 mol of base still gives the right pH.
- **Lesson 3, an amount of zero is a trace, not a case.** Carrying 1e-20 mol/kg removed every special branch for absent ions.
- **Lesson 4, an exact ion model has false solutions far outside its range,** for example with most of the water split into ions. Bound the unknowns by what was put in, and
  restart only from near states.
- **Lesson 5, first the same numbers, then the measurement.** With the same constants PHREEQC and CHEPTA agree within 0.0002 in pH; that proves the solver, not the pH. The
  certified buffers showed what is missing: phosphate was 0.06 off for want of ion pairs, and 0.01 once they were added. They also confirmed the choice of NaHCO3 numbers made before.
- **Lesson 6, two programs can define the pH differently.** PHREEQC scales single ions (`-macinnes`) unless told not to: 11.57 against 11.50 for the same solution.
- **Record:** [decision 2026-12-29-06](../../../docs/decisions/2026-12-29-06-ions-at-equilibrium-and-ph.md). **Test:** [test/speciation.test.js](../../../test/speciation.test.js).

### The heat of a salt solution (kind 2 or 3)

- **Lesson 1, take the heat from the Gibbs energy you already have.** H = -RT² d(G/RT)/dT needs only d ln a/dT at equilibrium. Balances, evaporation and neutralisation then agree without a rule for each.
- **Lesson 2, one value per ion, not per salt.** With "every dry salt is zero" NaOH + HCl and NaCl + water would differ. Test: write one mixture in two ways and compare to the last digit.
- **Lesson 3, sweep, then go back.** Flash a grid of T and P, then find each state again from H, VF and S. This showed a false answer near dryness that no single test had met.
- **Lesson 4, a second program should take another road.** Here it adds up the ions one by one; repeating the derivative would have repeated a mistake.
- **Record:** [decision 2026-12-30-11](../../../docs/decisions/2026-12-30-11-electrolyte-heats.md). **Test:** [test/electrolyte-heats.test.js](../../../test/electrolyte-heats.test.js).

### Two property methods in one flowsheet (kind 2 or 3)

- **Lesson 1, keep the enthalpy, not the temperature,** where a stream passes from one method into another; else heat is made or lost at every border.
- **Lesson 2, energy closes and the temperature can still look wrong.** CO2 cooled to 40 °C at 20 bar in Peng–Robinson reads 18 °C in NRTL. So a stream keeps the method of the unit it leaves, and only the next unit converts it. Check `state.boundary` before you look for a bug.
- **Lesson 3, build it once around the units,** and test every kind of unit against flashes done by hand; and that the same method gives the same digits as none.
- **Lesson 4, look for everything that calculates again after the solve** (heat targets, sizes, cost, charts, exports): each needs the block's method too.
- **Lesson 5, T and P do not say whether a boiling stream is liquid or vapour.** A torn distillate was flashed again at T and P, and the default solver "converged" with 900 kW missing. Look at the energy balance of the plant, not only at the change per pass; compare with direct substitution. A correction in the recycle solver needs `npm run replay`: the first one passed every test and stopped the methanol plant. Since 0.7.1 the engine warns itself (`ENERGY_BALANCE`): a balance that only stands in the result is not read by anyone.
- **Lesson 6, a new path meets old gaps.** A dry gas in a Henry's law system had no P-H flash, and the screen refused gases that the engine takes.
- **Record:** [decision 2026-12-30-01](../../../docs/decisions/2026-12-30-01-own-method-every-unit.md). **Test:** [test/own-method.test.js](../../../test/own-method.test.js).

### Salts in the flash (kind 2 or 3)

- **Lesson 1, choose unknowns that cannot leave the range.** With ln(vapour / liquid) of each component, and T solved together with the enthalpy, pure water, a trace of salt and CO2 in caustic need no case of their own.
- **Lesson 2, leave the old path alone.** Salts got their own flash; the other methods calculate without the salt and only keep its place in the lists. "Not a digit changes" is then true by construction, and a test proves it.
- **Lesson 3, the total can be right and a part wrong.** The pressure over hydrochloric acid is within 2 %, that of HCl alone 2.6 times too high. Compare every component with a measurement, not the sum.
- **Lesson 4, two extrapolations at once are not the sum of two.** Too strong was fine, too hot was fine; both together gave 2.5 times.
- **Lesson 5, look at what is slow before you make it faster.** Half of the time was the steam tables, not the ions; most of the rest were trial states without water left, each failing slowly.
- **Lesson 6, a note inside a stream is not seen.** What is not calculated must reach the Warnings page and the summary of the result.
- **Lesson 7, doubt the measurement too.** One set of CO2 in brine was up to 6 times off; Henry's law of pure water showed it.
- **Record:** [decision 2026-12-30-05](../../../docs/decisions/2026-12-30-05-electrolyte-flash.md). **Test:** [test/electrolyte-flash.test.js](../../../test/electrolyte-flash.test.js).

### A second ion model behind the same interface (electrolyte NRTL; kind 2 or 3)

- **Published activity coefficients can disagree with their own Gibbs energy** in mixtures, because the mixing of the parameters is left out. Write one Gibbs energy and derive all from it; test Gibbs-Duhem in a mixture, not only with one salt.
- **An unknown inside the model** (bound water) needs a cheap inner search: only the part that depends on it. This made it five times faster.
- **A start value of the wrong sign:** the heat capacity without the ions' share is below zero in strong sulfuric acid, and the search for the temperature ran away.
- **Record and test:** [decision 2026-12-31-01](../../../docs/decisions/2026-12-31-01-electrolyte-nrtl.md), [test/enrtl.test.js](../../../test/enrtl.test.js).

### Crystals of salts in the flash (kind 3, once kind 2)

- **Lesson 1:** a phase set that solves its own equations can still be wrong. Test every answer against the crystals and the liquid that are *not* there; far too strong solutions gave false roots, false dryness and the wrong hydrate.
- **Lesson 2:** where one crystal turns into another the temperature stands still while the heat changes. A search by temperature must notice the jump and share the two states; it must not hunt between them.
- **Lesson 3:** an independent program found what no own test could: the vapour's Gibbs energy of water was 70 J/mol beside its enthalpy, and ten waters in a crystal made 1 % per 10 °C of it. Follow the enthalpy.
- **Lesson 4:** nearly dry states cost the most time, because the ion model tries long before it says no. Limit how much stronger one step may make the liquid (195 ms became 9 ms).
- **Lesson 5:** test mixtures whose ions come from *other* components (CO2 + NaOH), at random, beside the same flash with the new feature switched off. A slope by a component that is absent is zero, and the search stood still.
- **Record and test:** [decision 2026-12-30-12](../../../docs/decisions/2026-12-30-12-salt-crystals.md), [test/salt-crystals.test.js](../../../test/salt-crystals.test.js).

### A stream that only half of the model knows (strong acid and caustic, heat only; kind 2 or 3)

[Decision 2026-12-30-13](../../../docs/decisions/2026-12-30-13-strong-acid-and-caustic-feeds.md).

- **Ask the old model first.** The table answers only where the ion model has refused, so no result that existed changes by a digit.
- **Take the zero from the old model,** then balances close without any correction at the border.
- **Two sources never meet exactly.** Keep the old model's value at the border and let the difference fade out; then test the step in steps of 0.05 %, at several temperatures.
- **Say it in the state, refuse in the units.** The stream carries "heat only"; a short list names the units that may take it. A new unit is refused until someone adds it.
- **A refusal needs its own words.** "So much water would leave" was wrong for a mixture that was too strong from the start.

### "Cannot be met" needs a proof, and an equality is not a limit (kind 1 or 3)

- **Lesson 1, a stalled search does not show that a column is impossible.** A stabiliser asked for 0.01 kmol/h of methane in
  the bottoms and a condenser at 311.15 K was refused as impossible; the independent column solved it. The search now walks
  in steps from a solved column to the values asked for. Refuse as impossible only with a physical reason, such as a
  balance; otherwise say "not reached", and what to try.
- **Lesson 2, ask what the specification means.** An ordinary reflux leaves less than 1e-9 kmol/h of methane in those
  bottoms, so "0.01" asks for a *poorer* separation (reflux ratio 0.31). For an ordinary stabiliser, give the
  condenser's temperature and a reflux ratio. The same trap as R19 above.
- **Lesson 3, know the steep region.** Lowering the reboiler's duty from 276 to 250 kW (10 %) raised the methane in the
  bottoms from 3e-10 to 0.05 kmol/h: just too little vapour is left to strip the gas, along a sharp front inside the column.
  There, specify the quantity that changes (the gas in the bottoms), not the reflux or the duty.
- **Lesson 4, "the whole range" must be the range solved.** The same stabiliser with its condenser temperature and a reflux
  ratio of 0.5 was refused (CR-2): the scan stepped from 2.4 times the feed's gases to 0.7 times, where no column could be
  solved, stopped, and still wrote "over the whole range". The answer lay between, at 1.09 times. When a search stops at a
  failed point, close in on it, and say which part was not solved.
- **Lesson 5, look for the physical end and solve it.** At a reflux ratio of 0.2 the same request really is impossible. The
  proof is one easy column: the reboiler with 0.1 % of its duty, whose top (331.6 K) is the coldest this reflux gives. Other
  proofs: a tiny product leaves the other at the feed's composition (balance), or the value no longer changes (a limit).
- **Record:** [decision 2026-12-22-03](../../../docs/decisions/2026-12-22-03-rigorous-column-more-gas.md), "The
  stabiliser"; lessons 4 and 5: [decision 2026-12-22-06](../../../docs/decisions/2026-12-22-06-condenser-temperature-search.md)
  and [its test](../../../test/columns-condenser-search.test.js); how to write it: [docs/models/columns.md](../../../docs/models/columns.md).
- **Test:** [test/columns-more-gas.test.js](../../../test/columns-more-gas.test.js).
- **Range:** 6 to 15 stages at 280 kPa.

### A design that a person or an assistant makes (heat exchanger networks)

- **Lesson 1, give the next step with the answer.** Beside each duty stands the largest one that would work there, and a refusal names the exchanger and that number. An assistant then improves a design in a few tries.
- **Lesson 2, put positions on the heat, not on the temperature.** Two exchangers in a row in counterflow look like a circle when you follow temperatures. Along the heat of each stream both have a fixed place, and nothing has to be solved.
- **Lesson 3, a load exactly at the pinch has no side by its temperature.** The side is where the heat flow is zero. The reference and the engine first differed there, and the energy identity showed which was right.
- **Lesson 4, a saved design must not heal itself.** When one exchanger loses its stream, those after it would get other temperatures. Take them out too and say why.
- **Lesson 5, a number that is offered must work for the whole design.** The largest duty of one exchanger alone took the heat that another one used; the page offered it and then refused it. Look for it with all others in place.
- **Lesson 6, test a drawing by its rules, on random cases.** Order along each line, no two circles at one place, no line through a foreign circle: 80 random designs check more than a few pictures.
- **Record:** [decision 2026-12-29-09](../../../docs/decisions/2026-12-29-09-heat-network.md), on the screen [2026-12-30-02](../../../docs/decisions/2026-12-30-02-heat-network-screen.md). **Tests:** [test/heat-network.test.js](../../../test/heat-network.test.js), [test/heat-network-screen.test.js](../../../test/heat-network-screen.test.js); in a browser: `scripts/check-heat-network-screen.mjs`.

### A cheapest choice with limits (several utilities)

- **Lesson 1, write the limits as one small linear program,** also where a rule of thumb works. "Cheapest first" is exact for steam that condenses at one temperature, not for water that warms up.
- **Lesson 2, solve the check another way:** the engine takes each side on the curve; the reference takes all streams and utilities in one program. 80 random cases agreed at the first run, so the few printed ones were not luck.
- **Lesson 3, an option must cost nothing to who does not use it.** Compare the old answer with the new one key by key, with the option off.
- **Record:** [decision 2026-12-30-08](../../../docs/decisions/2026-12-30-08-several-utilities.md). **Test:** [test/heat-utilities.test.js](../../../test/heat-utilities.test.js); in a browser: `scripts/check-heat-utilities-screen.mjs`.

### A total that is a small difference of large ones (heat targets)

- **Lesson 1, find an identity that must hold for every case.** Heat above the target = heaters below the pinch + coolers above it + heat carried across it. It is calculated on another road than the target, so it checks a whole
  plant for which no published answer exists.
- **Lesson 2, set a tolerance on the scale of the parts.** 5 056 against 5 323 kJ/h looks like an error of 5 %; it is 0.03 % of the 980 000 kJ/h exchanged. Say which scale you use.
- **Lesson 3, one list for one quantity.** Two parts of the program that each find the plant's duties will differ one day. Move the list to the lower layer and let both read it; keep the old tests of the first as the proof.
- **Lesson 4, prefer a flash at given T.** With a solid, a pressure-enthalpy flash took 0.5 s and one at given temperature 0.002 s. A curve at one pressure needs only the second.
- **Record:** [decision 2026-12-29-04](../../../docs/decisions/2026-12-29-04-heat-targets.md). **Test:** [test/heat-targets.test.js](../../../test/heat-targets.test.js).

### A page on top of a finished calculation (the Energy page)

- **Lesson 1, let the lines add up to the headline.** Show the identity of the calculation as a table with its sum, also the line with a minus. The reader then checks the page without knowing the method.
- **Lesson 2, a setting that changes no result must not be part of the solver's key.** Else each press solves the plant again. Take it out in one place, where the calculated flowsheet is made.
- **Lesson 3, give reasons as codes, not only as sentences.** A page that has to offer "take it in again" must know why something is out; reading that from a sentence breaks when the sentence is improved.
- **Lesson 4, settings that name blocks die with the block.** Names are given again: a new block would inherit the old one's exclusion without a word.
- **Lesson 5, look at the numbers beside the page.** The Results panel said 627 kW and the new table 3,144 kW, both right. Say why, or make them agree.
- **Record:** [decision 2026-12-29-05](../../../docs/decisions/2026-12-29-05-energy-page.md). **Test:** [test/energy-view.test.js](../../../test/energy-view.test.js); in a browser: `scripts/check-energy-screen.mjs`.

### A field on the screen that a hidden outer limit overruled (the time limit)

- **Lesson 1, look for a second limit around the one the person sets.** The field said "empty: none", and a fixed 60 s outside it ended every run. Test a setting above and below every default around it.
- **Lesson 2, taking a limit away shows what it was covering.** Runs of a changed or replaced flowsheet had been ended by the 60 s; without it they would go on unseen. List what else ends a run before removing one end.
- **Lesson 3, a timer has a largest value.** `setTimeout` above 2 147 483 647 ms fires at once; wait in pieces. "No limit" in JSON is `null`, not Infinity.
- **Lesson 4, a total that sets off opposite signs hides both.** Heating and cooling are bought separately; keep the net only where a balance needs it, and show the lines that add up to it.
- **Record:** [decision 2026-12-29-08](../../../docs/decisions/2026-12-29-08-solve-time-and-heat-panel.md). **Tests:** [test/solve-time.test.js](../../../test/solve-time.test.js), [test/heat-panel.test.js](../../../test/heat-panel.test.js); in a browser: `scripts/check-solve-time-screen.mjs`.

### A slow calculation: look for work that is thrown away first

- **Lesson:** measure with the profiler (`node --cpu-prof`), then ask what each slow function returns and what its caller
  uses. The enthalpy of liquid water took 77 % of a plant with two exchangers; more than half of that was the steam's state,
  which nobody used. Leaving it out made the plant almost 3 times faster with identical results, so no table was needed.
- **Test:** count the work (here the calls of `Math.pow`), not the seconds:
  [test/water-liquid-heat-capacity.test.js](../../../test/water-liquid-heat-capacity.test.js).
- **Record:** [decision 2026-12-30-09](../../../docs/decisions/2026-12-30-09-faster-water-enthalpy.md).
- **Lesson 2, let a rough model choose the next trial and the full one decide.** The rating of an exchanger tried 10 to 30
  duties; a rough area from the temperatures already known brings it to 3, with the same answer.
- **Lesson 3, compare old and new on random cases, not only on the examples.** They showed what the examples could not:
  a correlation with three answers, and refusals that depended on the last digit.
  [Test](../../../test/rating-speed.test.js), [decision 2026-12-30-10](../../../docs/decisions/2026-12-30-10-faster-exchanger-rating.md).

### A second solvent (step E11)

- **Lesson:** where water was the only solvent, code says "strength per kg of water" and "the vapour is water" without saying so. Alcohol-rich mixtures were refused by such a shortcut although another specification of the same state calculated.
- **Lesson:** go round in circles: flash at T, at a vapour fraction and at the enthalpy of the answer. Every specification has its own start and its own faults: the vapour fraction showed a false second solution that temperature and enthalpy alone had hidden. Let a check script count a failed way back as wrong, not as one more refusal.
- **Lesson:** test each answer against a plain bound: no component above the pressure of its own pure liquid. It found ethanol boiling off at 42 °C.
- **Lesson:** a slow refusal is a search without progress. Count the steps that came no closer and stop; a time limit only hides the cause.
- **Records:** [decision 2026-12-31-05](../../../docs/decisions/2026-12-31-05-salts-with-alcohol.md). **Test:** [test/salts-with-alcohol.test.js](../../../test/salts-with-alcohol.test.js).

### Screens for a calculation that is already built (step E10)

- **Lesson:** build the tasks from an empty project, with the screen only. Every earlier check opened a finished example, so nobody saw that an evaporating crystallizer had no vapour outlet to connect, or that half of My data could not be reached on a phone.
- **Lesson:** a default that depends on the order of connecting needs to be shown. An absorber took the first stream at the top; with the gas connected first it did not converge, and the message named another cause.
- **Lesson:** an input that is ignored must say so. A tank placed before its reaction was written ran without it, in silence.
- **Lesson:** a refusal that names a way out gets a button for it, and its first line must say something: a line cut at a colon showed only "Pitzer model".
- **Lesson:** own numbers go through the same door as the shipped ones. Test: the shipped numbers typed again give the same digits.
- **Records:** [decision 2027-01-01-02](../../../docs/decisions/2027-01-01-02-ion-screens.md). **Test:** [test/ion-screens.test.js](../../../test/ion-screens.test.js); in a browser: `scripts/check-ion-tasks-screen.mjs`.

### Reactors with ions (step E7)

- **Lesson:** a mixture of salts can be written in many ways. Follow what is conserved (ions, atoms), and write it back with the components at the end; a search over the flows of whole salts stops at a wall that is not there.
- **Lesson:** a search that ends because a state could not be calculated must say so. Taken as "the reactant is used up", it hid an unfinished answer.
- **Lesson:** random feeds find what examples do not: traces beside a buffer, slurries, a crystal that appears half way. Compare with a mixer: what it calculates, the reactor must calculate.
- **Records:** [decision 2026-12-31-02](../../../docs/decisions/2026-12-31-02-ion-reactions.md). **Test:** [test/ion-reactions.test.js](../../../test/ion-reactions.test.js).

### Columns with ions (step E9, kind 3)

- **Lesson 1, choose the unknowns for the steepest place.** With caustic the pressure of an acid gas falls by ten and more decades on one stage. The logarithm of each amount can follow that; the amount itself cannot.
- **Lesson 2, a second way that cannot get lost.** Where the fast method fails, the column is started up in time, as a real one, until nothing changes. A front that climbs slowly looks finished: make the last steps long and sharp.
- **Lesson 3, judge a step by what matters.** The balance against the feed decides, not the relative error of a trace.
- **Lesson 4, give every solved stage to another program** (a flash), and mix up the order of the components. Both found real faults.
- **Lesson 5, an equilibrium stage is the best case, not the design.** CO2 reacts slowly with caustic: three stages leave nothing, 3 m of real packing took air from 400 to 250 ppm. Say so beside the result.
- **Record:** [decision 2026-12-31-03](../../../docs/decisions/2026-12-31-03-ion-columns.md). **Test:** [test/ion-columns.test.js](../../../test/ion-columns.test.js); random columns: [validation/ion_columns_random.mjs](../../../validation/ion_columns_random.mjs).

### Checking a finished change before it is merged

What the second look found after the worker's own tests had passed (steps E9 to E11 and the ethanol set).

- **Use other cases than the worker's.** 100 to 200 random mixtures, each with a time, and each state found again from its enthalpy.
- **Time the refusals too.** A mixture that was refused took 83 s; the answers took less than one. Nobody had measured the "no".
- **Ask for the plain physical sign:** a second liquid where nobody has seen one, a gas above the pressure of its own pure liquid, a heat capacity below zero, a liquid that gets heavier when heated.
- **Compare the screen with the engine on a fresh build.** Five of five screen checks failed on an old `dist/` folder, and nothing was wrong. Run `node scripts/build.mjs` first.
- **Look at units in the data file** before you believe a factor of 1000 (kJ and J stand side by side in the heats).
- **Say "ready" only when the last check is green,** not when it was green a moment ago.
- **Record:** [decision 2027-01-01-03](../../../docs/decisions/2027-01-01-03-skills-lessons.md).

## What the engine already does

Before building, check this list: the lesson may already be in the engine. States are kept separate (HANDOVER.md,
"The state of an item"). Source: section 5 of [decision 2026-12-09-01](../../../docs/decisions/2026-12-09-01-scope-0.7-and-lab-requests.md).

| Lesson | Rule or test on `main` | Merged | Released | Lab-observed (0.6.4) |
|---|---|---|---|---|
| M7: look for an out-of-range start first | [test](../../../test/mhv1-flash-m7-m8.test.js) | yes | 0.6.4 | 6 of 6 single units pass |
| M8: a real two-liquid state at a search point | [test](../../../test/eos-three-phase.test.js) | yes | 0.6.4 | resolved in Lab's high-pressure test |
| M9: a time-out returns `error.details.best` | [test](../../../test/columns-specs-m9.test.js) | yes | 0.6.4 | 6 isolated specifications solve |
| R19: check reachability first | [test](../../../test/lab-requests-063.test.js) | yes | 0.6.4 | — |
| Non-negative recycle step; direct substitution as control | [test](../../../test/flowsheet-step-bound.test.js) | yes | 0.6.4 | the methanol plant on PR + MHV1 converges (51 iterations) |
| Like-for-like timing | [rule](../../../docs/decisions/2026-11-26-08-column-design-specs.md) | yes | 0.6.4 | the same answer, 122 s |
| Replay of combined changes before tagging | [rule](../../../docs/decisions/2026-12-03-01-release-replay.md) | yes | 0.6.4 | — |
| T3-1: a state with no solution is refused with the working route | [test](../../../test/bubble-light-gases.test.js) | yes | 0.7.0 | — |
| Column starts reject unphysical trial points | [test](../../../test/columns-noncondensables.test.js) | yes | 0.7.0 | — |
| EOS flash at VF 0 or 1 computes only that saturation point | [test](../../../test/eos-kij-dT-enthalpy.test.js) | yes | 0.7.0 | — |
| Shortcut column: partial condenser at the dew point; feed gases left out of the reference state | [test](../../../test/columns-shortcut-feed-gases.test.js) | yes | 0.7.0 | — |
| Rigorous column: a start stuck too cold by gases is replaced | [test](../../../test/columns-more-gas.test.js) | yes | 0.7.0 | — |
| Design specifications walked from a solved column | [test](../../../test/columns-more-gas.test.js) | yes | 0.7.0 | — |
| Columns with ions: solve in ln of the amounts; judge a step by the balances against the feed, not by traces; a front that climbs slowly looks converged, so solve late time steps sharply | [test](../../../test/ion-columns.test.js) | yes | not yet | — |
| Check every solved stage again with another algorithm (a flash), and shuffle the order of the components: both found real faults | [script](../../../validation/ion_columns_random.mjs) | yes | not yet | — |
| **L1:** the three-phase flash fails at scattered points of a grid | none | — | — | **open** |
| **W1:** browser solves stopped at 60 s: no limit now but the typed one | [test](../../../test/solve-time.test.js) | yes | not yet | — |

Released: [0.6.4](../../../docs/decisions/2026-12-04-02-release-0.6.4.md), [0.7.0](../../../docs/decisions/2026-12-23-01-release-0.7.0.md). While L1 is open:

- **L1:** before calling a phase capability done, run a grid of T and P over the user's range (not one point) and
  report the points that fail; one converged point is not an envelope.

## Report

Say, in plain language and short tables: the smallest failing request and where it is saved; the kind of cause and the
evidence (the control run, the reference, the range); the fix and its test; the before/after in engineering units;
what the person must check against a source; and what the maintainer must decide. Do not call a result validated beyond
what the tests show.
