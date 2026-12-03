# 2026-12-02-06: Vapour + two liquids with Peng–Robinson and SRK (and MHV1): proposal 0030, built

Branch `claude/eos-three-phase-flash`, for release 0.6.4. The maintainer's task (2026-12-02, through the coordinator):
"proposal then build" a three-phase flash for PR and SRK, including PR/SRK + gE (MHV1), so that a flash that finds an
unstable liquid returns two liquids (+ vapour) instead of PHASE_SPLIT; and fix with it the "vapour" label of a liquid
CO2 phase (decision 2026-12-01-03, open item 2). Proposal: [proposals/0030-eos-three-phase-flash.md](../../proposals/0030-eos-three-phase-flash.md).

## The maintainer's answers (2026-12-03, through the coordinator)

1. Yes: the engine returns what the method predicts with both mixing rules; with the classical rule a result with two
   liquids carries a warning (METHOD_SELECTION rule 7). The standing rule of 2026-10-09 is reworded (DECISIONS.md).
2. Yes: the M8 test's refusal assertions become result assertions against the same stored reference.
3. Yes: the labelling rule, with "the PIP later if a case disagrees" (one did at once; below).
4. Yes: two liquids on equation-of-state column stages wait for a later proposal.
5. Yes: the order of the two liquids "as for the activity models" (made precise below).
6. And: "To make it clear we should get liquid 1, liquid 2 and vapour phase."

## What was built

- **The T-P flash of an equation of state** (`src/equilibrium/flash.js`, `tpEos`, `settle`): the feed's stability
  test; the vapour-liquid split (successive substitution, then Newton; from warm K-values, Wilson's, or the stability
  test's trial phase); the stability test of the split, where **any** negative tangent-plane distance counts (before, a
  vapour-like trial phase was ignored); unstable, three phases (`threeEos`), by the activity models' own `splitThree`
  and `newtonThree`, generalised to take ln φ of each phase at its root of lower Gibbs energy (`threeLnK`): one
  three-phase code path for both families. The three-phase result is tested once more; a fourth phase is refused
  (PHASE_SPLIT).
- **A fallback where substitution ends on an unstable state**: two phases from the feed's trial phase, each at its
  root of lower Gibbs energy (`splitTwoMinG`), then the Gibbs energy minimised over the mole numbers of two or three
  phases (`minimizeEos`; Michelsen 1982, Part II, section 4, as thermo's `minimize_gibbs_NP_transformed`; the
  equation-of-state twin of `minimizeLL`, decision 2026-11-18). Found necessary on water + ethanol + cyclohexane with
  PR + MHV1 near its plait point (Gomis et al.'s tie lines), where substitution ended on two identical phases, on a
  saddle, or on an unstable split.
- **Which phase is the vapour** (`eosCore`): at most one, the lightest, unless it is a liquid by **both** the phase
  identification parameter (PIP > 1; Venkatarathnam and Oellrich 2011; computed in `src/thermo/eos/cubic.js` from the
  cubic's derivatives) and Kay's pseudo-critical temperature (T < Σ x_i Tc_i): the two criteria of the thermo library
  (`thermo.phase_identification`). **A change from the proposal's text**: the proposal's rule (the cubic's
  pseudo-critical volume) and the PIP alone both called the dense vapour of methane + ethane near its mixture critical
  point (6428 kPa, 225-227 K) a liquid, which made the vapour fraction jump inside the vapour-liquid region
  (`test/charts.test.js` failed); Kay's temperature alone calls a light CO2 + n-hexane vapour a liquid (thermo's own
  example). Together they keep that vapour a vapour and call liquid CO2 at 25 °C a liquid (PIP 7.6, Kay 305 K).
- **Names** (the maintainer's point 6): every phase of a flash result has `name`: `"vapour"`, `"liquid"`, or
  `"liquid 1"` and `"liquid 2"` when there are two liquids, with the activity models too; two liquids keep their
  `label` ("Water-rich"). Streams carry `name` and `label`; the flash table and the results views show "Liquid 1
  (water-rich)", "Liquid 2 (...)". **Order**: with an equation of state liquid 1 is the lighter (larger molar volume).
  The activity models keep their order (liquid 1 the liquid in which the iteration starts), so no activity result
  changed; the answer "as for the activity models" could not be made literal, since an equation of state has no such
  starting liquid in every path.
- **A binary's three-phase point** (`eosThreePoint`): vapour + two liquids at one temperature at given P (one pressure at
  given T); the P-H, P-S and vapour-fraction searches find it by Newton's method on the equal fugacities of the three
  phases (the liquids at the liquid root, the vapour at the vapour root) and split the feed by the lever rule, which
  closes the balance exactly. Without it the jump was blurred by about 1e-5 K (the stability test's threshold) and the
  balance closed to 2e-9 only.
- **The vapour-fraction flashes** check that a result has the vapour fraction asked; where V(T) jumps across it (a
  binary's three-phase point), the search with the three-phase point takes over. Before, the fast path could return the
  state at the jump with another VF (found here: CO2 + water at 6000 kPa, VF 0.3 asked, 0.487 returned).
- **The P-H search's step past two liquids at 300 K** (decision 2026-12-01-03) is removed: two liquids are a state now.
- **The classical rule's warning**: "PR with the classical mixing rule (k_ij) predicts two liquids here; the classical
  rule is not reliable for the compositions of two liquids (docs/METHOD_SELECTION.md, rule 7). ..."
- **Not changed**: bubble and dew functions and the diagrams of an equation of state (single-liquid functions); the
  columns (one liquid per stage with an equation of state; "VLL" still needs an activity model); every activity-model
  result.

## Checks (test/eos-three-phase.test.js, against validation/python/reference_eos_three_phase.py)

The reference shares no code with the engine: CHEPTA's Python cubic (classical, or MHV1 with thermo's NRTL), the Gibbs
minimum over three phases (SLSQP from several starts, polished on the equal fugacities), the phases named by the same
rule computed there (the PIP by numerical derivatives), thermo's `FlashVLN` for the classical rule, the binary
three-phase points and the first bubbles by root. Stored: `validation/data/eos/three_phase_check.json`.

| Case | Method | Engine against | Result |
|---|---|---|---|
| water + n-hexane + methane, 350 K / 2000 kPa and 310 K / 5000 kPa (k_ij = 0, a code path) | PR, SRK | thermo FlashVLN; the Gibbs minimum | vapour + two liquids, within 2e-6 of FlashVLN (to the 8 digits printed: vapour 0.19470057 at 350 K, PR) and 5e-6 of the reference's minimum (its ln φ by differences) |
| CO2 + water, 298.15 K, 6590, 7090, 7600 kPa | PR + MHV1; PR (k_ij) | the Gibbs minimum | two liquids (liquid 1 CO2-rich, liquid 2 water-rich, no vapour), within 2e-6 |
| CO2 + water against King et al. 1992 | PR (k_ij) | measured | CO2 in water within 2 % (+1.4 % at 76 bar); water in liquid CO2 6.9-7.8 times the measured (2.06-2.41 % against 0.300-0.309 %): recorded, not tuned; PR + MHV1: 20 % low (decision 2026-12-01-03) |
| Lab's CP3, 300 K, 7000 kPa | PR + MHV1 | the stored M8 reference and the Gibbs minimum | two liquids 0.997813 / 0.002187, within 1e-6; no vapour |
| CO2 + water, 6000 kPa: the three-phase point | PR + MHV1 | root on the three phases | 295.196601 K in both; P-VF 0.3, P-H and P-S from that state at the point within 1e-6 K |
| water + cyclohexane, 101.325 kPa: the three-phase point | PR + MHV1 | root; measured heteroazeotrope 69.8 °C (CRC 1962 via Wikipedia) | 342.759075 K in both (69.609 °C, 0.19 K below the measured); P-VF 0 and 0.2 |
| water + ethanol + cyclohexane, 101.325 kPa: T-P flashes at 330, 336, 340 K | PR + MHV1 | the Gibbs minimum | two liquids, within 1e-6 |
| the same: the first bubble of each of Gomis et al.'s 11 tie lines (their two liquids' mean) | PR + MHV1 | root; Gomis et al. 2005 (ThermoML) | all 11 within 1e-5 K of the reference; 1.48-4.26 K above the measured three-phase temperatures (recorded) |
| the PIP | PR, SRK, MHV1 | numerical derivatives of the reference's P(T, v) | within 0.1 % |
| a flash drum with its liquid2 outlet | PR + MHV1 | balance | liquid 1 by `liquid`, liquid 2 by `liquid2`, balanced to 1e-8 |

**Cross-checks from an outside review** (relayed by the coordinator, 2026-12-03; computed again here): CO2 + water at
298.15 K and 70.9 bar, feed 99:1, on PR + MHV1: water in the CO2-rich liquid 0.2415 mol % (the review: 0.242 %;
−21.3 % against King's 0.307 %); Lab's M8 case: the water-rich liquid 0.00218724 of the feed (the review and the stored
reference: 0.00218724).

The reference itself needed two corrections on the way, recorded here: its Gibbs minimisation missed the three-phase
state of water + ethanol + cyclohexane at 339.5 K (it found a vapour + liquid of higher G, -0.96152 against the
engine's -0.98038), and its first bubble of line 6 first rested on a near-trivial split (330.59 K); the first bubbles
are now accepted only with both liquids at least 0.2 from the feed and below the feed's Gibbs energy.

## Results that changed (the tests)

| Test | Before | Now | Why |
|---|---|---|---|
| `test/mhv1-flash-m7-m8.test.js`, "M8: CP3's liquid at 300 K and 7000 kPa ..." | the refusal (PHASE_SPLIT) naming both liquids, checked against the stored reference | the result: liquid 1 (CO2-rich) and liquid 2 (water-rich), checked against the same stored reference (no reference value changed) | answer 2 |
| the same file, "the two liquids of CO2 + water at 25 degC ..." | the CO2-rich liquid labelled "vapour", the label not tested | the names and labels asserted: liquid 1 CO2-rich, liquid 2 water-rich, VF 0 | the label fix |
| the same file, "M8 in the plant: compressor CP3 ..." | comment: the search steps up past the refusal | comment only: the two liquids at 300 K are a state | the work-around removed |
| `test/columns-vll.test.js`, "a feed of two liquids into a column in Peng-Robinson ..." | PHASE_SPLIT at the P-H boundary ("the feed cannot cross into the column's method (PR)") | PHASE_SPLIT at the stages ("a second liquid would form on stages 1, 2, 3, ..."); outcome and no value unchanged | answer 4; the message check changed, the intent kept |
| `test/flash-workspace.test.js`, "stream table ..." | columns "Liquid (...)" twice | "Liquid 1 (...)", "Liquid 2 (...)" | the maintainer's point 6 |

No other test changed. No test line was removed; one assertion (the M8 refusal's message) was replaced by result
assertions, as answer 2 decided.

## Speed

A stable feed or a stable vapour + liquid split costs what it did: the stability test of the split's liquid already
ran. Two liquids and three-phase states cost one more test per phase (the test from one phase can miss a vapour of two
liquids, found at 339-341 K on water + ethanol + cyclohexane), and the three-phase iteration. Typical T-P flashes with
three phases: 2-25 ms; vapour-fraction flashes at a binary's three-phase point: 40-300 ms; the first bubble of the
ternary's two liquids: 100-600 ms. Full suite (after merging main with #283): 1986 tests, 0 failures, 12 skipped,
332 s (main before this branch, on the same machine: 1972 tests, 311 s).

Lab's methanol plant on PR + MHV1 (`plant-mhv1.request.json`, sent by the coordinator, not committed), run one after
the other on the same machine with `node bin/chepta.mjs request FILE --summary --time-ms 3500000`:

| Code | Outcome | Iterations | Last change | Time |
|---|---|---|---|---|
| main 38a9aff (#283 merged) | ok | 51 | 9.31e-10 | 309 s (308.3 s solve) |
| this branch 0cc2a37 | ok | 51 | 9.31e-10 | 322 s (322.0 s solve) |

Every stream of the two results agrees to 1.8e-12 (relative: T, H, VF and every component flow), and no stream of the
converged plant holds two liquids: the plant's answer is unchanged. The 4 % more time is spread over the blocks (HE5
64.9 to 69.1 s, HE2 61.0 to 62.5 s, the column 51.4 to 54.7 s), within the run-to-run spread seen on this machine; no
block took a three-phase path at the solution.

## Open

1. **The check of the numbers** by the maintainer: no new data file; the measured values used are those of decision
   2026-12-01-03 (King et al.) and the existing `water_cyclohexane_azeotrope_101kPa.json` and Gomis et al. (2005)
   files.
2. **Two liquids on equation-of-state column stages**: a later proposal, if Lab needs it (answer 4).
3. **The order of the two liquids** with an activity model (liquid 1 the starting liquid) differs from an equation of
   state's (liquid 1 the lighter). Recommended: keep (changing it would change every activity-model result with two
   liquids); or make both "liquid 1 the lighter" in a later pull request.
4. **A VF = 0 flash far outside a gE rule's range** can find a single-liquid bubble point the extrapolated model has
   (CO2 + water at 6000 kPa on PR + MHV1: 210 K, against the rule's 273-398 K) before the first bubble of two liquids
   (295.2 K). Unchanged by this work; the result carries the extrapolation warning.
