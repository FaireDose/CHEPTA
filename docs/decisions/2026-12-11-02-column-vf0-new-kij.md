# 2026-12-11: the non-condensable columns on CHEPTA's new hydrogen + toluene k_ij

One task (the engine coordinator, 2026-12-11), from the last section of
[decision 2026-12-09-13](2026-12-09-13-hydrogen-aromatics-kij.md) (#306): with the new default hydrogen + toluene
k_ij (SRK 1.4081 - 300.46/T, PR 0.9388 - 156.05/T, data at 293-575 K), #305's column fed at VF 0 no longer converged.
Skill: building-a-process-simulator. Kind (step 2): **3, a search failure** (the answers exist; the start did not
reach them), caused by **2, properties outside their range** (a k_ij continued far below its data at a trial state).
Method: SRK and PR with k_ij, as the requests ask (METHOD_SELECTION rule 2: light gases with a hydrocarbon liquid).

## Reproduced on `main` 7e50f96, the requests as written (CHEPTA's own k_ij)

| Request (`validation/data/columns/noncondensables/`) | `main` 7e50f96 | This branch |
|---|---|---|
| srk-vf0-partial | not_converged ("the residual stopped falling") | ok |
| pr-h2-vf0-partial | ok | ok, unchanged |
| srk-tp300-partial | ok | ok, unchanged |
| srk-h2-tp300-partial | **not_converged** (also failing; not in the finding) | ok |
| srk-vf0-vapour-liquid | ok | ok, unchanged |
| srk-vf0-total | not_converged (no refusal) | invalid_input, the refusal of decision 2026-12-09-12 |
| pr-h2-vf0-total | unsupported ("splits into two liquid phases ... at 90.36 K") | invalid_input, the refusal |

## The cause

The column's bubble-point start put toluene-rich stages at **115-124 K**, below toluene's melting point (177.975 K,
NIST WebBook through `components.json`). There the a + b/T k_ij is far outside its data: SRK's is
1.4081 - 300.46/115 = -1.2. With such a k_ij the bubble solver finds spurious roots at those temperatures.

- **srk-vf0-partial.** The ordinary bubble-point start succeeded, with stages 2 and 3 at 122.6 and 115.1 K (the start's
  profile was printed in a scratch copy). Newton from there stalls: residual 1.077 to 0.793, then "stopped falling".
  With Lab's constant 0.39 those stage liquids had no bubble point, so the ordinary start threw. That failure is what
  let #305's start for non-condensable gases run, last. Now the start "succeeds" with the spurious roots, the
  non-condensable start is never tried, and the column ends.
- **srk-h2-tp300-partial.** The non-condensable start ran, but accepted bubble roots at 123.2 and 123.6 K for stages 1
  and 2. They passed its `onHeating` test, because with this k_ij sum K x does rise with T there. Newton stalled.
- **The total condensers.** The refusal solves the column with a partial condenser, then asks whether its distillate
  has a bubble point at 250 kPa. That partial column now converges, but the bubble solver finds a spurious root
  (109.71 K SRK, 90.36 K PR). There the liquid splits (`PHASE_SPLIT`), so the result was "unsupported" instead of the
  refusal.

The three things the task named were checked:

- The Jacobian is not the cause. It is formed by finite differences of the stage properties, so dk_ij/dT enters
  through ln φ(T ± h) as it does in the residuals.
- A start that is too cold *is* the cause.
- #305's start order is the reason the fallback never ran: the non-condensable start runs only after a bubble-point
  start *failed*.

## The fix (start values only; no converged path changes)

1. **`belowFreezing`** (`src/units/columns/engine.js`). It is true where some component with melting data is in the
   liquid above its ideal solubility at T: ln x_i > -(ΔH_fus,i / R T)(1 - T / T_m,i). That is `sleRhs` of
   `src/equilibrium/sle.js` (Gmehling et al. 2012; the open `chemicals` library, `solubility_eutectic`) with γ = 1 and
   ΔC_p = 0. Below that temperature the liquid would freeze, so a bubble root there is no bubble point of a liquid.
   T_m and ΔH_fus come from the databank (`fusionOf`: the activity system's `fusion`, or `pure()` for an equation of
   state). A component without melting data never triggers it.
2. **The ordinary bubble-point start** is not changed. It reports the stages it left below their freezing point
   (`frozen`). Where its Newton fails, that report sets `bubbleFailed`, so #305's start for non-condensable gases runs
   **last**, as for a start that threw.
3. **The non-condensable start** keeps a stage's temperature also where its bubble root is below the freezing point
   (beside "no bubble point" and "the lower root"). This start runs only where everything else failed.
4. **The total-condenser refusal** (`src/units/columns/column.js`, `totalCondenserCheck`). A distillate bubble
   temperature below the distillate's freezing point counts as no bubble point. This holds whether the solver returned
   it or refused it as `PHASE_SPLIT`; the root is then taken without the stability test. The message says so: "...
   has no bubble point at 250 kPa on SRK where it can be liquid (the bubble temperature found, 109.7 K, lies below its
   freezing point) ...". `details.partial_condenser.bubble_T_below_freezing_K` carries the root.

Result: every default case's solve starts from the non-condensable start's profile and converges in 1 Newton
iteration. That start's Wang-Henke sweeps with their energy passes already meet the MESH equations. The exception is
srk-tp300-partial, which keeps its path (the liquid-weighted continuation, 6 iterations).

## Checked against the independent reference

`validation/python/reference_column_noncondensables.py` now solves every case twice: with Lab's k_ij given
(`kij: "given"`, as before) and with CHEPTA's sets as they are (`kij: "default"`, ids `...-default`). It uses
`reference_mesh.Column` and `reference_eos.Cubic`. The cubic evaluates k_ij = a + b/T, and its enthalpy is the
residual Helmholtz energy differentiated numerically, so dk_ij/dT is in it independently of `src/`. For each
distillate it also gives:

- the bubble roots between 30 and 1000 K;
- the ideal freezing point, from the same equation in closed form.

**A correction to the reference.** A feed given at 300 K was taken as all liquid, `h_L(z, 300 K)`. These feeds hold a
little vapour at 250 kPa: 4.42e-5 of the moles with 0.03 kmol/h hydrogen on SRK, and the engine's flash gives
4.418e-5. The reference now flashes the feed (Rachford-Rice, φ-φ). This moved the given case srk-h2-tp300's reboiler
duty from 857.1519 to 857.1512 kW; the engine gives 857.1512 kW. The other given cases are unchanged to every digit.

| Case, default k_ij | Top / bottom T (K), reference | Condenser / reboiler (kW), reference | Engine |
|---|---|---|---|
| srk-vf0 | 404.692781 / 418.900035 | 38.2521 / 493.6178 | 404.69278 / 493.6178 |
| pr-h2-vf0 | 403.915383 / 419.103643 | 37.9292 / 797.5680 | agrees (test) |
| srk-tp300 | 404.692781 / 418.900035 | 38.2521 / 857.2948 | agrees (test) |
| srk-h2-tp300 | 403.923660 / 418.900035 | 38.4066 / 857.1726 | 857.1726 |
| srk-vf0-vl | 360.759022 / 418.900035 | 45.6683 / 485.9169 | agrees (test) |

The total-condenser refusals check the partial condenser's distillate against the reference:

- the bubble pressure at its temperature: SRK 16851.49 kPa, PR 19717.26 kPa, within 1e-4;
- "no bubble point of a liquid": the reference's scan finds no root for SRK or PR, and for the vapour + liquid
  condenser's vapour a root at 113 K, below its 131.3 K freezing point.

`test/columns-noncondensables.test.js` now has 15 tests. The 7 with the given k_ij are kept. There are 7 new ones with
the default k_ij: 5 converged columns and 2 refusals. Each checks every stage's T within 1e-5 K, x within 1e-6
relative, L within 1e-6 relative, both duties within 1e-5, and the residuals within the engine's tolerances. One more
test is a **to-do** (below).

## The 2.7e-6 kW energy mismatch (the other worker's item; fixed by #308, see below)

Decision 2026-12-09-13 suspected that the mismatch is the enthalpy's dk_ij/dT, "evaluated two ways". **It is not.**
With a partial condenser the vapour distillate is rebuilt at VF 1 (`column.js`, `saturatedOrByEnthalpy`). With the
default k_ij that rebuild lands about 4.2e-5 K below the stage: 404.692739 K against 404.692781 K on SRK. The reasons:

- `stream(..., { VF: 1 })` takes the P-VF flash's fast path only where the feed's bubble point is found. This vapour's
  bubble point is now the spurious two-liquid root at 109.71 K (`PHASE_SPLIT`). So the flash falls back to its search
  along T (`vfSearch`).
- That search stops where the T-P flash first finds a liquid. The T-P flash calls this vapour single-phase down to
  4e-5 K below the dew point: at 5e-5 K below, it finds a liquid of 3.2e-6.
- `eosDewT` gives the stage's temperature to 2e-12 K, and the stage's own equilibrium residuals are 4e-14.
- At 4.2e-5 K, h_V changes by 4.80e-3 J/mol; on 0.556 mol/s of distillate that is **2.667e-6 kW, the whole mismatch**
  (2.6667e-6 kW printed by the flowsheet's balance).

The vapour + liquid condenser builds its products by their enthalpy and closes to 5e-11 kW. With Lab's constant k_ij
the VF 1 search threw, so the product was rebuilt by its enthalpy, which is why it closed. As asked, this part stops at
the diagnosis: the enthalpy's dk_ij/dT is untouched. The to-do test ("the partial condenser's vapour distillate leaves
at the stage's temperature and the flowsheet's energy balance closes within 1e-6 kW") records it, and the other
checks are not loosened. Possible fixes, for whoever takes it:

- build the vapour distillate by its enthalpy where the VF 1 result differs from the stage's temperature;
- or let the P-VF flash take the dew point directly for VF 1 when the bubble point fails.

The second is in `src/equilibrium/flash.js` and would change other flows of VF 1.

## What did not change

- The 7 tests with the given k_ij: the converged columns' start, iterations, duties and energy balance are identical
  to every printed digit before and after the change (run on the same tree with and without it).
- `npm test`, in one run: 2071 tests, 0 failures (12 skipped and 2 to-do: the existing azeotrope to-do and this one).
  After merging main (#308): 2076 tests, 0 failures (12 skipped, 1 to-do, the azeotrope one).
  `npm run replay`: 7 of 7 pass (also after the merge).

## The maintainer's decisions (2026-12-12, relayed by the CHEPTA coordinator)

1. **The freezing-point guard in starts is kept.** In addition, every temperature-dependent k_ij (a + b/T) will be held
   at its value at the nearest end of its data range outside that range, with the range warning kept. Another worker
   does that after this pull request is merged; it is not done here.
2. **The VF 1 rebuild is solved by #308** ([decision 2026-12-11-03](2026-12-11-03-kij-dT-enthalpy.md): at VF 0 or 1 an
   equation of state's P-VF flash computes only that saturation point).

## After merging `main` with #308 (2026-12-12)

- One conflict, in the header comment of `test/columns-noncondensables.test.js`; both texts kept. `docs/DECISIONS.md`
  merged without a conflict; every bullet is there once.
- The to-do test is now a real test: with the default k_ij, each partial condenser's vapour distillate leaves at stage
  1's temperature (within 1e-8 K; 2e-12 K on SRK fed at VF 0) and the flowsheet's energy balance closes within
  1e-8 kW (measured: -4.7e-11, -6.6e-10, 1.0e-11 and -4.8e-11 kW for srk-vf0, pr-h2-vf0, srk-tp300, srk-h2-tp300).
  The checks in `checkConverged` that were skipped for those cases (the product's temperature, the balance within
  1e-6 kW) now apply to every case.
- No fixture regenerated: #308 changed neither `reference_eos.py` nor `reference_mesh.py`, and a rerun of
  `reference_column_noncondensables.py` gives the same numbers (only its run-time stamps differ, so it was not written).

## To check (AGENTS.md rule 4)

- Run `python validation/python/reference_column_noncondensables.py` (numpy 2.5.3, scipy 1.18.1) and compare the
  printed temperatures and duties with the table above.
- Toluene's melting point and enthalpy of fusion in `components.json` (177.975 K, 6614.5 J/mol) against the NIST
  WebBook page cited there (they were not changed here).
