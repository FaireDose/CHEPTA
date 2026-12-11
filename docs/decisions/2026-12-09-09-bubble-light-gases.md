# 2026-12-09: CHEPTA-Lab's T3-1, a bubble temperature with traces of hydrogen and methane (SRK)

One task (the engine coordinator, 2026-12-09): Lab's finding T3-1, case-free. A toluene liquid with traces of hydrogen
and methane is refused at its bubble temperature on SRK, and the refusal calls the state critical. The smallest
request: `{"hydrogen": 0.03, "methane": 0.559, "toluene": 140.9}` kmol/h at 250 kPa, VF 0, SRK; on npm `chepta@0.6.4`
it ends `not_converged`, exit 5, `input_hash` 39b05503f5801190. Kind (building-a-process-simulator, step 2): **1, the
specification**, decided by **2, the properties** (the k_ij). It is not a search failure.

## Reproduced

- npm `chepta@0.6.4` and `main` abe544f (built from source, no local changes) give the same outcome, message and
  `input_hash`. Decision 2026-12-09-03 (R1) changed the bracket of the activity-model path (`src/equilibrium/bubble.js`),
  not the equation-of-state path, which is `src/equilibrium/phi-phi.js` (`sys.kind === "eos"`, `bubble-any.js`). So R1
  has no effect here.
- Lab's six controls give the same outcomes on `main` as on 0.6.4 (the table below).

## The cause

**On SRK with CHEPTA's k_ij, this liquid has no bubble temperature at 250 kPa.** Its bubble pressure is above 250 kPa at
every temperature, with a minimum of **252.40 kPa near 278.95 K**. The gases' K-values rise as the temperature falls,
and toluene's rise as it rises, so the bubble pressure has a minimum. At 250 kPa this liquid releases vapour at any
temperature, so "VF 0 at 250 kPa" has no solution. The refusal was right; its message was wrong:

- "non-finite residual": Newton's method from Wilson's start (344.6 K) walks down towards the minimum of sum K x, finds
  the wrong slope beyond it, and steps down until the equation of state has no root (1.2 K). This is harmless, because
  the fallback scan then runs.
- "no sign change between 103.4 and 861.9 K": the scan was right. ln sum K x > 0 at every state where vapour and liquid
  differ (70 of the 121 states). At the other 51, all at high temperature, only the trivial solution was found.
- "probably at or above the mixture's critical region": wrong. The code had not shown it, and the liquid is 99.6 %
  toluene at 279 K.

Independent reference: `validation/python/reference_bubble_light_gases.py` writes
`validation/fixtures/bubble-light-gases.json`. It was run in this session with thermo 0.6.1 (the open thermo library's
SRKMIX and PRMIX, with CHEPTA's constants and k_ij), and a spot check against `reference_eos.Cubic`: ln phi agrees
within 2.2e-8. The k_ij used are those of `src/data/kij.json` for both methods, and the same values are used in the
reference:

| Pair | SRK k_ij | Note |
|---|---|---|
| hydrogen + methane | -0.0459 | ChemSep srk.ipd, 103.15-173.65 K; used outside its range (lenient mode, with a warning) |
| hydrogen + toluene | 0.39 | ChemSep srk.ipd, no range given |
| methane + toluene | 0.0978 | ChemSep srk.ipd, no range given |
| hydrogen + benzene | **0** | **CHEPTA has no pair**: 0 in the engine and in the reference |

| Case (kmol/h, 250 kPa) | Lab on 0.6.4 | SRK bubble T (reference) | SRK least bubble P | PR bubble T (reference) |
|---|---|---|---|---|
| H2 0.03 + CH4 0.559 + toluene 140.9 (the request) | fails | **none** | 252.40 kPa at 278.95 K | 314.789 K |
| H2 0.03 + toluene | ok | 413.407 K | 70.91 kPa at 321.5 K | 413.263 K |
| CH4 0.559 + toluene | ok | 360.698 K | below 61.1 kPa (at 180 K, the edge) | 362.867 K |
| H2 0.03 + benzene 1 + toluene | ok | 413.098 K | 70.56 kPa | 412.979 K |
| H2 0.003 + CH4 0.559 + toluene | ok | 358.095 K | below 94.6 kPa (edge) | 360.474 K |
| H2 0.3 + CH4 0.559 + toluene | fails | **none** | 678.30 kPa at 380.6 K | **none** (688.17 kPa) |
| H2 0.03 + CH4 0.559 + benzene 1 + toluene | fails | **none** | 250.51 kPa at 278.4 K | 318.328 K |

- Every "ok" of Lab's table has a root on SRK, and every "fails" has none: the engine was right in all seven cases.
- Lab's benzene control gives no benzene flow; 1 kmol/h is used here, as in Lab's last row.
- Where the bubble pressure has a minimum below 250 kPa there are two roots. For example, H2 0.03 + toluene on SRK has
  roots at 196.07 and 413.41 K. CHEPTA returns the upper root, the bubble point a liquid reaches on heating, and so does
  thermo's flash.
- thermo's own VL flash (P, VF 0) fails on the SRK request (an internal `UnboundLocalError`). For H2 0.3 on SRK it
  returns 418.62 K, a state whose vapour is the feed itself: the feed's dew point, not a bubble point. The fixture
  notes it.
- **Toluene sanity check:** toluene's DIPPR 101 record (components.json) boils at 250 kPa at 418.936 K. Pure toluene on
  SRK gives 418.900 K, and on PR 419.104 K. Every bubble temperature found is below it.
- **The other paths with the same feed:** the dew temperature at 250 kPa (SRK 418.71 K, PR 418.91 K), the bubble
  pressure at fixed T (SRK 252.40 kPa at 280 K) and the dew pressure at fixed T are all found, on SRK and PR, on 0.6.4
  and now. PR shares the code. It finds the request's bubble point because its least bubble pressure is 239.67 kPa, but
  it refuses H2 0.3 for the same reason as SRK.
- **The k_ij decides it.** With the hydrogen + toluene k_ij at 0.30 instead of 0.39 (a user k_ij, run here, not in the
  tests), the request has a bubble point on SRK at 308.72 K; with 0, at 333.23 K. The 0.39 is ChemSep's value, taken as
  it is (AGENTS.md rule 1.4). No open hydrogen + toluene solubility data were compared in this task.

## The fix (`src/equilibrium/phi-phi.js`)

No result that passed changes. A bubble point that exists is found by the same steps as before. Only the refusal
changes:

1. **A liquid whose bubble pressure is above P at every temperature.** This applies to a bubble temperature where the
   fallback scan found sum K x > 1 at every state where vapour and liquid differ, with its least value at an interior
   point. The solver then finds the least bubble pressure by golden-section search on the bubble pressure (the
   existing bubble-pressure solver, without the stability test), and refuses with:
   - the minimum and where it is;
   - the dissolved components above their critical temperature there;
   - the remedy: a higher pressure, less dissolved gas, or the temperature instead of the vapour fraction;
   - the dependence on the method and its k_ij.

   The code stays `NO_CONVERGENCE` (outcome `not_converged`, exit 5, as before). `error.details` carries
   `reason: "bubble_pressure_above_P"`, `min_bubble_P_kPa`, `at_T_K` and `searched_K`. The request now reads:
   "Feed F: SRK bubble temperature at P = 250 kPa: this liquid has no bubble temperature at 250 kPa: it releases vapour at every temperature searched where vapour and liquid differ (70 of 121 states between 103.4 and 861.9 K; at the others only the trivial solution, vapour = liquid, was found), and its SRK bubble pressure has a minimum of 252.40 kPa near 278.95 K, above 250 kPa. The dissolved light components Hydrogen (x = 0.000212, Tc = 33.1443 K) and Methane (x = 0.00395, Tc = 190.564 K) keep it there: ... To make it boil, specify its temperature and VF = 0 instead of the pressure ... (the remedy as updated after the maintainer's answers, below). The result depends on SRK and its k_ij (the system's pairs)."
2. **"Critical" only where the search showed it.** The generic refusal says "at some of the states searched only the
   trivial solution (vapour = liquid) was found, as happens at or above the mixture's critical region" only when the
   scan met the trivial solution. Otherwise it makes no claim. The gas hint for a gas-rich "liquid" is unchanged.
3. Newton's note says where the residual went non-finite ("non-finite residual at 1.2 K").

The column-feed path: a column fed by this liquid at VF 0 stops at the feed with the same new message.

## Tests

`test/bubble-light-gases.test.js` has 7 tests (5 here, 2 after the maintainer's answers, below):

- the request through the dispatcher: outcome, message, no "critical region", and the least bubble pressure (within
  1e-4 kPa) and its temperature (within 0.05 K) as the reference;
- the request and Lab's six controls on SRK and PR, each bubble temperature within 1e-5 K of the reference (the upper
  root), each refusal with its least bubble pressure within 1e-4 relative;
- the same feed's dew temperature and pressures;
- the column-feed case (`validation/data/lab-t3-1-bubble-light-gases/`);
- the toluene sanity check (the vapour-pressure record, and pure toluene on SRK and PR).

The method is SRK, as Lab's request asks (METHOD_SELECTION rule 2: light gases with a hydrocarbon liquid), and PR for
the same cases.

- `npm test`: 2023 tests, 0 failures (1 to-do, as on `main`), before the new test file was added; the full run with it
  is in the pull request.
- `npm run replay`: in the pull request.

## Found, not fixed here (for the maintainer)

- **A column start with light gases in its condensate.** As a carrier for the feed, I built a 10-stage column at
  250 kPa (partial condenser, reflux ratio 2, distillate 2 kmol/h); Lab's column is not in the finding. Fed by the
  controls that have a bubble point (H2 0.003 + CH4 0.559 + toluene, SRK; the request on PR), or by the request given
  at 300 K, it fails in its bubble-point start. A methane-rich stage liquid of the start has no bubble point at
  250 kPa, and the start's retry without traces (below 1e-3) fails too. It also fails on 0.6.4 (not a regression), and
  the refusal now names the cause correctly. A column start for condensates holding non-condensable gases is a separate
  task; Lab's own column request is needed to reproduce it.
- A pure component's bubble temperature through `bubbleT([1], P)` on an equation of state ends with the trivial
  solution (K = 1). `boilingPoints(P)` is the method for it. This is unchanged here.

## The maintainer's answers (2026-12-09, through the engine coordinator)

1. **"Make it boil."** The maintainer, verbatim: "try the bubble point, you said it exists but needs another pressure.
   i know that in other simulators i can use as specification the vapor fraction so if i chose 1 it goes directly to
   the vapor pressure at the certain temperature, easy peasy. you want to boil, make it boil." The error code stays
   `NO_CONVERGENCE` for 0.7.
   - **Already in CHEPTA:** a feed and a flash drum specified by `T_K` and `VF` (without `P_kPa`) return the pressure
     at which the stream has that vapour fraction: VF 0 gives the bubble pressure, VF 1 the dew pressure, and a VF in
     between the pressure at that fraction (`sys.flash({ z, T, VF })`; the feed's `TVF` spec; the flash drum's
     `flashConditions`). Nothing was added to the engine for it.
   - **Proved on Lab's liquid with SRK**, against the reference (Brent on ln P, and thermo's FlashVL at T and VF), to
     1e-8 relative:

     | T (K) | VF 0: bubble P (kPa) | VF 0.5 (kPa) | VF 1: dew P (kPa) |
     |---|---|---|---|
     | 278.95 | 252.4003 | 1.26445 | 1.25916 |
     | 300 | 254.2134 | 4.07214 | 4.05508 |
     | 350 | 280.7574 | 34.3771 | 34.2315 |

   - **The refusal now hands over the working alternative, with numbers:** "To make it boil, specify its temperature and
     VF = 0 instead of the pressure (T_K and VF, without P_kPa): that gives its bubble pressure at that temperature,
     252.40 kPa at 278.95 K and more at any other (VF = 1 gives the dew pressure). Or give a pressure above 252.40 kPa,
     or less of the dissolved gas, or T and P for a flash (part vapour)."
   - Tests 6 and 7 of `test/bubble-light-gases.test.js`: the feed at T + VF 0 and VF 1 at 278.95, 300 and 350 K; the
     flash drum at 300 K with VF 0, 0.5 and 1.
2. **The hydrogen + toluene k_ij: accepted** as a separate data task (hydrogen + aromatics, against open solubility
   data; another worker). No data change here.
3. **The column start: not in this pull request.** The maintainer: carrying non-condensable gases into a column's
   condensate is normal. The column should not fail; it should warn the user to add a vapour distillate (a partial
   condenser). Another worker does this. The column request that fails here was passed on to the coordinator.

## What was open before the answers (kept as written)

1. **The error code.** "No bubble temperature exists at this pressure" is not a solver failure. It stays
   `NO_CONVERGENCE` (exit 5), so the interface is unchanged. Should it become a specification refusal (for example
   `BAD_INPUT`, outcome `invalid_input`), as R19's "specification exceeded"? Recommended: keep it for 0.7 and decide with
   the other specification refusals.
2. **The hydrogen + toluene k_ij (0.39, ChemSep, no range).** Lab's verdict depends on it: 0.30 gives a bubble point. A
   data task could check it against open H2-in-toluene solubility data (ThermoML Archive), by the fitting skill.
3. **Lab's next step.** On SRK the liquid cannot be saturated at 250 kPa. Lab can give the feed's temperature (a flash),
   a pressure above 252.4 kPa, or PR (whose least bubble pressure is 239.67 kPa). Lab's column case is needed for the
   column-start item above.

## To check (AGENTS.md rule 4)

- Run `python validation/python/reference_bubble_light_gases.py` (thermo 0.6.1, chemicals 1.5.2) and compare its
  printed table with the one above.
- The k_ij table against `src/data/kij.json`.
