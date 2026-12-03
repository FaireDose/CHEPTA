# 0030: Vapour + two liquids with Peng–Robinson and SRK (and their gE rule, MHV1)

- **Status:** Accepted (the maintainer, 2026-12-03: answers 1-5 yes, and "To make it clear we should get liquid 1,
  liquid 2 and vapour phase"); built, see docs/decisions/2026-12-02-06-eos-three-phase-flash.md
- **Author(s):** worker U (Claude Code), for the maintainer's task of 2026-12-02 (release 0.6.4: "proposal then build")
- **Discussion:** through the coordinator
- **Roadmap item:** layer 2, phase stability and flash ("the flash finds two liquids for NRTL and UNIQUAC, for PR/SRK
  later"); DECISIONS.md, Engineering, item 7 ("the real fix of the P-H flash failure")

## Problem

With an equation of state, every flash that meets a second liquid stops with `PHASE_SPLIT` ("two liquids are not
supported yet with an equation of state"). The activity models (NRTL, UNIQUAC) already return vapour + two liquids.
Other simulators return two liquids with a cubic equation (the maintainer's task names DWSIM; the open thermo library's
`FlashVLN` does, read in this session). This hurts in three places:

1. **CHEPTA-Lab's methanol plant on PR + gE (MHV1).** At CP3's feed (98 % CO2, 300 K, 7000 kPa) the method predicts two
   liquids (tangent-plane distance -0.6174, confirmed by the independent Python reference; decision 2026-12-01-03).
   Measured CO2 + water at 25 degC (King et al. 1992, in `validation/data/eos/king1992_carbon-dioxide_water_lle_298K.json`)
   says the same: liquid CO2 holds about 0.31 % water, and the feed carries more. Today the flash refuses, and only a
   search work-around (step 10 K up from 300 K) let the compressor pass.
2. **A wrong label.** Where Wilson's start gives no split, the flash starts from the stability test's trial phase and
   calls the lighter phase "vapour" even when it is a liquid (CO2 + water at 298.15 K and 7090 kPa on PR + MHV1: the
   CO2-rich liquid is labelled vapour; decision 2026-12-01-03, item 2).
3. **P-H searches that cross a two-liquid temperature** (DECISIONS.md, Engineering, item 7: an ethanol + water +
   diethyl ether reactor outlet on PR whose search tries 300 K, where the cubic predicts two liquids, and the whole
   search fails).

## Proposal

### 1. The T-P flash (`tpCore`, `src/equilibrium/flash.js`), equations of state

Michelsen's two-stage scheme, the one the activity models already follow:

1. **Stability of the feed** (unchanged; `tpdStability`, `src/equilibrium/eos-stability.js`). Stable: one phase.
2. **Two-phase split** (unchanged: successive substitution, then Newton; `splitEos`, `newtonEos`).
3. **Stability of the split.** At a converged split the two phases share one tangent plane, so one test of one phase
   decides (Michelsen 1982). The test already runs on the liquid (`checkLiquid`); what changes is what a negative
   distance does: today it throws `PHASE_SPLIT` if the trial phase is a liquid and is **ignored** if the trial phase is
   vapour-like. Proposed: any negative distance (below the existing threshold, -1e-6) starts step 4, whatever the trial
   phase.
4. **Three-phase split** (new, `splitThreeEos`): unknowns the K-values of phases 2 and 3 relative to a reference phase,
   K_ji = phi_i(ref) / phi_i(j) (each phase's lnPhi from `eos.state` with the root of lower Gibbs energy, as
   `tpdStability` takes it), started from the two phases of step 2 and the trial phase of step 3. Iteration:
   - successive substitution with the phase fractions of every step from the convex function of Okuno, Johns and
     Sepehrnoori (`multiphaseRR`, already in `flash.js`), accelerated every fifth step by the dominant eigenvalue (as
     `splitThree` does now);
   - then Newton's method on the 2n + 2 equations (ln K and the two fraction balances, Jacobian by differences; the
     same formulation as `newtonThree`, with ln phi in place of ln gamma), with step halving;
   - a phase whose fraction goes to zero drops out, and the two that remain are solved as two phases (as
     `splitThree`'s edge handling does today).
   The shared machinery of `splitThree` / `newtonThree` is generalised to take "ln K of phase j relative to the
   reference" from a function, one for activity models and one for equations of state, so there is one three-phase
   code path, not two.
5. **Stability of the three-phase result** (one more test, on the reference liquid). Unstable: `PHASE_SPLIT`, "a
   fourth phase (a third liquid) would form; more than three phases are not supported" (as the activity models do).
6. **The liquid-liquid case with no vapour** (CP3): the two-phase split of step 2 converges to two liquid-like phases;
   step 3 tests it like any other split, and the result is returned as two liquids. The special refusal written for M8
   (`twoEosLiquids`) is removed.

### 2. Which phase is the vapour (the labelling criterion)

Proposed rule, for every equation-of-state result with two or three phases:

- each phase's root is classified as the cubic already does (`src/thermo/eos/cubic.js`): of three real roots the
  smallest is liquid, the largest vapour; of one real root, **liquid-like if v < v_c,EOS** (v_c / b = Z_c / Omega_b of
  the equation, 3.95 for PR, 3.85 for SRK), vapour-like otherwise;
- **at most one vapour**: the phase of lowest molar density, and only if its root is vapour (or vapour-like); every
  other phase is a liquid;
- two liquids are ordered and named as the activity models' are (`liquid`, then `liquid2`; labels "X-rich").

This fixes the "vapour" label of liquid CO2 (problem 2) and gives Lab's CP3 two liquids. The alternative, the phase
identification parameter of Venkatarathnam and Oellrich (2011; the default of thermo's `BulkSettings`, `VL_ID=VL_ID_PIP`), needs second
derivatives of P that the cubic code does not have; the volume rule is already in the engine and in its documentation,
and agrees with the PIP on the cases below (to be checked in the tests). A single phase keeps its label as today.

### 3. The other flashes and the blocks

- **P-H, P-S** (`phFast`, `phSearch`): their searches call `tpCore`, so they see two liquids where they now see a
  refusal. For a **binary**, vapour + two liquids exist at one temperature at given P (Gibbs' phase rule): the flash
  jumps there, as with activity models. The three-phase point is solved directly (Newton on equal fugacities of the
  three phases with T, or P at given T, unknown), and the feed is split over the three phases by the lever rule with
  the enthalpy, entropy or vapour fraction (the existing `threeFromSides`). The M8 work-around in `phFast` (step 10 K up
  from 300 K when 300 K is refused as two liquids) is no longer reached and is removed.
- **P-VF, T-VF**: where the single-liquid bubble or dew point is refused because its liquid splits (`checkLiquid` at
  `flash.js` lines 1011, 1353, 1363, 1558, 1578), the search runs on the three-phase T-P flash instead, as `vfSearch`
  does for activity models: VF = 0 is the first bubble from two liquids.
- **Units**: every block that flashes (flash drum with its `liquid2` port, heater/cooler, valve, mixer, compressor,
  pump, the reactors' P-H outlets) gets it through `stream()`, with no change of their own. A drum without a `liquid2`
  outlet sends both liquids out by `liquid`, with the note it already gives for activity models.
- **Columns: not in this proposal.** A rigorous column with an equation of state keeps phases "VL"; "VLL" stays
  refused with an equation of state (`NOT_AVAILABLE`, `src/units/columns/two-liquids.js`), and a second liquid on a
  stage stays `PHASE_SPLIT`. A feed of two liquids can now cross into a PR column (the P-H boundary flash succeeds);
  the column then refuses if its stages split. Two liquids on equation-of-state stages: a later proposal, if Lab needs it.
- **Unchanged**: `bubbleT`, `bubbleP`, `dewT`, `dewP` and the T-x-y / P-x-y diagrams of an equation of state keep
  refusing a liquid that splits (they are single-liquid functions; the diagrams show the gap as now).

### 4. What stays refused

A fourth phase (a third liquid); two vapour-like phases (one is labelled liquid by the rule above, so this cannot
occur as two vapours); the solid phases with an equation of state (as today); non-convergence (`NO_CONVERGENCE`, naming
T, P and the step that failed). No option turns the three-phase flash off (the maintainer's standing rule: no solver
switches for users).

## Engineering basis

**Equations and open references** (opened in this session unless marked):

- Michelsen's stability test and the two-stage flash: M. L. Michelsen, Fluid Phase Equilib. 9 (1982) 1-19 and 21-40
  (paywalled); the open implementation read: thermo 0.6.1 (MIT), `thermo/flash/flash_vln.py`, class `FlashVLN` (its
  docstring: "A three-phase flash of butanol, water, and ethanol with the SRK EOS", references Michelsen and Mollerup
  2007), and `thermo/flash/flash_utils.py` (`stability_iteration_Michelsen`, `sequential_substitution_NP`,
  `nonlin_equilibrium_NP`). Already cited in the engine (opened by earlier sessions): Penn State PNG 520, "The
  Stability Criteria" (CC BY-NC-SA 4.0), in `eos-stability.js`.
- Phase fractions of several phases: Okuno, Johns and Sepehrnoori, SPE J. 15 (2010) 141; open description in the
  chemicals library documentation (`Rachford_Rice_solutionN`, MIT); already the engine's `multiphaseRR`.
- Acceleration: Crowe and Nishio, AIChE J. 21 (1975) 528, as already used in `splitThree`.
- Phase labelling: the cubic's pseudo-critical volume (`cubic.js`, header); the alternative read in thermo 0.6.1
  `thermo/phase_identification.py` (`vapor_score_PIP`; Venkatarathnam and Oellrich, Fluid Phase Equilib. 301 (2011)
  225-233, doi 10.1016/j.fluid.2010.12.001).

**Independent reference** (new `validation/python/reference_eos_three_phase.py`, sharing no code with the engine):

- the cubic of `reference_eos.py`, with the MHV1 rule of `reference_mhv1_m8.py` (thermo's NRTL inside) for the gE
  cases;
- the three-phase answer as the **minimum of the Gibbs energy** over the mole numbers of three phases (scipy SLSQP from
  several starts), polished by solving the equal-fugacity equations (`scipy.optimize.root`), as
  `reference_three_phase.py` does for activity models;
- for the classical mixing rule also **thermo's `FlashVLN`** with `PRMIX` / `SRKMIX` on the same Tc, Pc, omega and
  k_ij (checked in this session that it runs and returns three phases for water + n-hexane + methane with PR).
- Tolerance engine vs reference: 1e-6 in mole fractions and phase fractions, 1e-4 K in a binary's three-phase
  temperature.

**Cases and open data:**

| Case | Method | Compared with | Tolerance |
|---|---|---|---|
| Lab's CP3 feed, 300 K, 7000 kPa (`mini-tp-cp3-300K-7000kPa-mhv1`) | PR + MHV1 | the stored reference `validation/data/eos/mhv1_m8_check.json` (tm -0.6174, the two liquids); now as a returned result, and checked that no vapour forms | 1e-5, as the M8 test |
| CO2 + water, 298.15 K, 6590-7600 kPa | PR + MHV1, and PR (k_ij a + b/T) | King et al. 1992 (open copy: Spycher, Pruess and Ennis-King 2003, LBNL-50991, OSTI, Appendix A, p. 42): water in liquid CO2, CO2 in water | recorded, not tuned (MHV1: about 20 % low in water in CO2, decision 2026-12-01-03); test bounds at the recorded deviation |
| Water + ethanol + cyclohexane, 101.3 kPa, 11 VLLE tie lines | PR + MHV1 (the NRTL pairs inside: water + cyclohexane fitted to Marche 2006, the others ChemSep) | Gomis et al. 2005, Fluid Phase Equilib. 235, 7, from the NIST ThermoML Archive (`validation/data/lle/water_ethanol_cyclohexane_vlle_gomis2005.json`): three-phase T and the three phases | bounded at the deviations of NRTL (ideal gas) from the same data, already tested; deviations recorded |
| Water + cyclohexane, 101.3 kPa: the binary three-phase point | PR + MHV1 | heteroazeotrope 69.8 degC (`validation/data/water_cyclohexane_azeotrope_101kPa.json`, CRC 1962 via Wikipedia, secondary) | recorded |
| Water + n-hexane + methane (or another water + hydrocarbon + gas), vapour + two liquids | PR with k_ij = 0 (CHEPTA has no water + hydrocarbon k_ij), **a code-path test**, said so in the test's comment | thermo `FlashVLN` and the Gibbs-minimum reference | 1e-6 |
| P-H and P-S through a binary's three-phase point; P-VF = 0 from two liquids | PR + MHV1 on CO2 + water | the reference's three-phase point and lever rule | 1e-6 |

CoolProp: not planned as a reference here (whether its cubic mixtures flash to three phases was not checked in this
session); thermo's `FlashVLN` takes that role.

## Effect on existing work

**Results that change** (each will be listed with old and new in the decision file):

- `test/mhv1-flash-m7-m8.test.js`, "M8: CP3's liquid ... the refusal says so": the flash now returns the two liquids it
  used to name in the refusal. The test's assertions move from `error.details` to the result's phases, against the same
  stored reference (no reference value changes). This is a test change by design; **it needs the maintainer's
  agreement** (AGENTS.md: tests are not changed to make results pass).
- `test/columns-vll.test.js`, "a feed of two liquids into a column in Peng-Robinson is refused, the feed named": the
  feed now crosses into PR; the refusal, if any, comes from the column's stages, with another message. The test's
  intent (a PR column does not return two liquids on its stages) is kept; its message check changes.
- Any equation-of-state result whose liquid was unstable against a **vapour-like** trial phase (ignored today) now
  becomes a three-phase or another two-phase result. How many tests meet this is known only when the suite runs; each
  will be listed.
- High-pressure results where a liquid-like phase was labelled "vapour" (problem 2) now say "liquid".

**Unchanged**: every result of the activity models; equation-of-state flashes that find one phase or a stable
vapour-liquid split (the same code path, the same numbers); `test/dew-errors.test.js` (bubbleT of benzene + water on
PR still `PHASE_SPLIT`) and `test/diagrams-any-model.test.js` (the azeotrope scan's gaps).

**Speed.** A stable feed or a stable two-phase split costs what it costs today: the stability tests already run. The
added cost falls only on states that are refused today (or whose vapour-like instability is ignored today): a
three-phase iteration of about 3 fugacity evaluations per step (each a cubic root and, with MHV1, an NRTL evaluation),
then Newton with a finite-difference Jacobian of 2n + 2 columns. The Lab plant `plant-mhv1` (323 s on #283's code)
will be timed before and after.

**Files, formats, interfaces**: no new option, no change of the request or project formats. A flash result gains
`liquid2` with an equation of state, in the same form as with activity models; pages already read it.

## Decisions for the maintainer

**Answered (the maintainer, 2026-12-03, through the coordinator): 1 yes, 2 yes, 3 yes, 4 yes, 5 yes.** And: "To make it
clear we should get liquid 1, liquid 2 and vapour phase": every phase of a flash result is named `vapour`, `liquid`, or
`liquid 1` and `liquid 2`, with the activity models too, in the stream's phases, the flash table and the results views.
The standing rule of 2026-10-09 is reworded (DECISIONS.md): "No two liquids chosen with a plain cubic equation: the
method guide does not choose the classical mixing rule where a second liquid forms; the engine computes what the method
predicts and warns." What the build changed against the text below (each in the decision file): answer 3's "PIP later
if a case disagrees" was needed at once, and with Kay's pseudo-critical temperature beside it (a near-critical vapour of
methane + ethane); with an equation of state, liquid 1 is the lighter of the two (the activity models keep their order);
a Gibbs-energy minimisation is the fallback where substitution ends on an unstable state.

1. **The standing rule "No two liquids with a plain cubic equation" (2026-10-09; DECISIONS.md) and DECISIONS.md
   Engineering item 7 ("only with CPA").** The task asks for PR and SRK as well as MHV1. Recommended: the engine returns
   what the method predicts with both rules; with the **classical** rule a result with two liquids carries a warning
   ("the classical mixing rule is not reliable for two liquids; METHOD_SELECTION rule 7"), and the method guide keeps
   steering water + hydrocarbons to MHV1 with a fitted NRTL pair (and CPA later, roadmap M3). The standing rule is
   reworded to "the method guide does not choose a plain cubic for two liquids; the engine computes and warns".
2. **The M8 test's refusal assertions** become result assertions against the same reference (above). Recommended: yes.
3. **Labelling criterion**: the pseudo-critical volume of the cubic, at most one vapour (above). Recommended: yes; the
   PIP later if a case disagrees.
4. **Columns**: two liquids on equation-of-state stages left for a later proposal. Recommended: yes.
5. **Order of the two liquids** (which is `liquid` and which `liquid2`): as for activity models. Recommended: yes.

## Alternatives considered

- **Gibbs-energy minimisation for every flash** (thermo's `minimize_gibbs_NP_transformed`): robust but slower, and
  the engine's two-phase path would change for every case. Kept for the independent reference only.
- **Refuse, but name the two liquids** (today's M8 message): stops whole flowsheets (Lab's plant), and is what the task
  replaces.
- **Free water** (water as a pure separate liquid, as some simulators offer for hydrocarbons): an approximation, a user
  switch, and no help for CO2 + water. Not proposed.

## Steps

One pull request (the maintainer's task: build in 0.6.4):

1. The three-phase T-P flash, the labelling, the removal of `twoEosLiquids` and the `phFast` work-around; unit tests;
   the Python reference and its fixture; the CP3, King and Gomis comparisons.
2. P-H, P-S, P-VF, T-VF through it, with the binary three-phase point.
3. Docs: `docs/models/equilibrium.md`, `docs/models/thermodynamics.md` (labelling), METHOD_SELECTION.md (rule 7 and
   the table row "Water + hydrocarbons"), the flash header, ARCHITECTURE.md layer 2; decision file
   `docs/decisions/2026-12-02-06-eos-three-phase-flash.md`; DECISIONS.md open items; this proposal's status.
4. Merge `main` after PR #283 lands (its `tpdStability` throws `OUT_OF_RANGE` on overflow), rerun, time Lab's
   `plant-mhv1`.
