# 2026-12-09: a rigorous column whose feed carries non-condensable gases

One task (the engine coordinator, 2026-12-09), from the item "found, not fixed" of
[decision 2026-12-09-09](2026-12-09-09-bubble-light-gases.md) (PR #303). The maintainer (2026-12-09): carrying
non-condensable gases into a column is normal; the column must not fail because of them, and where a vapour product
is needed (a total condenser cannot hold them) the user is told to add a vapour distillate, a partial condenser.
Skill: building-a-process-simulator. Kind (step 2): **3, a search failure** for the partial condenser (the answer
exists; the start did not reach it), and **1, the specification** for the total condenser (there is no answer).

## The case

Toluene with dissolved hydrogen and methane, 10 stages, feed on stage 5, 250 kPa, reflux ratio 2, distillate
2 kmol/h, SRK with the databank's k_ij (METHOD_SELECTION rule 2: light gases with a hydrocarbon liquid). The requests
are in `validation/data/columns/noncondensables/` (they are built here, not Lab files):

| File | Method, feed (kmol/h, 250 kPa), condenser |
|---|---|
| srk-vf0-partial | SRK, H2 0.003 + CH4 0.559 + toluene 140.9, VF 0, partial (PR #303's request) |
| pr-h2-vf0-partial | PR, H2 0.03, VF 0, partial |
| srk-tp300-partial | SRK, H2 0.003, at 300 K, partial |
| srk-h2-tp300-partial | SRK, H2 0.03, at 300 K, partial (this liquid has no bubble point at 250 kPa on SRK: decision 2026-12-09-09) |
| srk-vf0-vapour-liquid | as the first, vapour + liquid condenser, 0.7 kmol/h of the distillate as vapour |
| srk-vf0-total, pr-h2-vf0-total | the first two with a total condenser |

## Reproduced and the cause

On `main` abe544f (a clean worktree) all seven end `not_converged`, as on 0.6.4. Two causes:

1. **The start (VF 0 cases).** The bubble-point start (Wang-Henke) runs its first sweep with every stage at the feed's
   bubble point (358.1 K for the request). At that temperature toluene's K-value is 0.197, so the component balances
   send almost no toluene up, and the normalized liquid of the condenser comes out 18.6 mol % methane. That liquid has
   no bubble point at 250 kPa (its bubble pressure is above 250 kPa at every temperature, as decision 2026-12-09-09
   shows for a far more dilute liquid), so the start throws, the continuation in the volatilities stops at 0 %, and the
   column ends. The start's retry without traces (below 1e-3) does not help: methane is not a trace there.
2. **The vapour distillate (T-P cases).** With the feed at 300 K the column **did converge** on `main`, by the
   continuation weighted by the liquid; it failed after, when `column.js` rebuilt the partial condenser's vapour
   distillate by a search for its saturation point (`VF: 1`). That search brackets with a bubble temperature, and a
   vapour of 28 mol % methane in toluene has none at 250 kPa.

## The fix

No path of a column that converged before changes (below, "What did not change").

1. **A start for non-condensable gases** (`src/units/columns/engine.js`, `bubblePointStartAt(..., { noncondensable:
   true })`). Tried **last**, before a decanter's entrainer start, and only where a bubble-point start failed for a
   stage liquid with no bubble point. It is the same bubble-point start with two changes:
   - a stage liquid without a bubble point keeps its temperature for that sweep, and so does one whose bubble
     temperature is the lower root, where sum K x falls as the temperature rises (`onHeating`; the bubble solver gave
     123.6 K, below toluene's melting point, for a gas-rich stage of the request). The next sweeps raise the
     neighbouring stages, toluene reaches the top, and the condenser liquid falls to 0.14 mol % methane;
   - a feed liquid without a bubble point takes its condensable part's: the gases are taken out, lowest critical
     temperature first, until the rest boils above the critical temperature of every gas taken out
     (`condensableBubbleT`; for SRK with H2 0.03 kmol/h, toluene with the methane).

   Newton then solves all MESH equations with all components, from that start; the result names the start
   (`solver.start`: "bubble-point method (Wang-Henke) for non-condensable gases, the temperature of stages 1, 2 kept
   where their liquids had no bubble point"). The answer is checked as every column's: every residual group within
   TOLERANCES, the liquid-stability test of every stage.
2. **A product rebuilt by its enthalpy where the saturation search fails** (`column.js`, `saturatedOrByEnthalpy`):
   the partial condenser's vapour distillate (VF 1) and the bottoms (VF 0) are built as before; only where that search
   throws `NO_CONVERGENCE` are they built by their enthalpy flow (a P-H flash landing on the stage's temperature), as the
   vapour + liquid condenser's distillates already are (proposal 0029).
3. **The total-condenser refusal** (`column.js`, `totalCondenserCheck`). Where a column with a total condenser does
   not converge and a feed holds a component above its critical temperature at the feed's temperature, the same column
   is solved with a partial condenser. If that converges and its distillate has no bubble point at the column's
   pressure, the column is refused (`OUT_OF_RANGE`, outcome `invalid_input`) with the gases named, the numbers and the
   remedy. The request with a total condenser now reads:

   > Column C1: a total condenser cannot condense this column's distillate at 250 kPa: it carries non-condensable
   > gases, Hydrogen (0.15 mol % of it, critical temperature 33.14 K), Methane (27.95 mol % of it, critical temperature
   > 190.6 K). The same column with a partial condenser (all the distillate as vapour) converges: its distillate,
   > 2 kmol/h at 404.7 K (Hydrogen 0.0015, Methane 0.2795, Toluene 0.719), has no bubble point at 250 kPa on SRK; its
   > bubble pressure at 404.7 K is 16800 kPa. A liquid of this composition cannot exist at the column's pressure, and
   > with the same specifications a total condenser's liquid distillate would have to carry the same gases, so the
   > column has no answer with a total condenser. Add a vapour distillate stream: a partial condenser (condenser
   > "partial") or a vapour + liquid condenser (condenser "vapour_liquid", a vapour and a liquid distillate), or raise
   > the column's pressure (this distillate would need about 16800 kPa to condense at 404.7 K), or remove the gases
   > before the column (a flash drum). (The solver's attempts with the total condenser: error.details.total_condenser.)

   `error.details`: `reason: "total_condenser_noncondensables"`, `noncondensable` (ids), `partial_condenser`
   (`distillate_kmol_h`, `T_K`, `x`, `bubble_P_kPa_at_T`), `total_condenser` (the engine's message and attempts).

### A refusal, not a warning

By the fail-loudly rule. A total condenser returns its whole distillate as a liquid at its bubble point. A liquid with
no bubble point at the column's pressure cannot exist there at any temperature, so a total-condenser answer with these
gases would be physically impossible; the MESH equations of the total condenser have no solution (Newton does not
converge), so there is no answer to attach a warning to. Returning the partial condenser's answer in its place, with a
warning, would change the user's flowsheet silently (a vapour leaves where the user drew a liquid product) and was not
done. The refusal hands over the partial condenser's numbers so the user can see what adding the vapour distillate
gives. Where the partial column also fails, or its distillate can be condensed, the original error stands unchanged.

## Results (before and after, the same request on `main` abe544f and on this branch)

| Case | `main` | This branch | Top / bottom T (K) | Condenser / reboiler (kW) | Start |
|---|---|---|---|---|---|
| srk-vf0-partial | not_converged | ok | 404.693 / 418.900 | 38.25 / 490.70 | non-condensable start |
| pr-h2-vf0-partial | not_converged | ok | 403.915 / 419.104 | 37.93 / 751.54 | non-condensable start |
| srk-tp300-partial | not_converged | ok | 404.693 / 418.900 | 38.25 / 857.29 | continuation (liquid-weighted) |
| srk-h2-tp300-partial | not_converged | ok | 403.923 / 418.900 | 38.41 / 857.15 | continuation (liquid-weighted) |
| srk-vf0-vapour-liquid | not_converged | ok | 360.759 / 418.900 | 45.67 / 483.00 | non-condensable start |
| srk-vf0-total | not_converged | invalid_input, the refusal above (bubble P 16802 kPa at 404.69 K) | — | — | — |
| pr-h2-vf0-total | not_converged | invalid_input (bubble P 19300 kPa at 403.92 K) | — | — | — |

- Distillate of the request: 2 kmol/h, H2 0.0015, CH4 0.2795, toluene 0.719 (all the gases leave in it); bottoms
  139.46 kmol/h toluene with 1.2e-12 methane. Each run 0.3-0.4 s.
- Every converged case warns `DRY_STAGE` for stages 2-5 (6-11 % of the largest vapour flow): reflux ratio 2 on a
  2 kmol/h distillate from a 141 kmol/h feed is a small rectifying section. It is the specification, not the gases.

## Independent check

`validation/python/reference_column_noncondensables.py` writes `validation/fixtures/column-noncondensables.json`:
the five converged columns solved by `reference_mesh.Column` (scipy, Newton then hybr/lm; no code shared with
`src/`), with `reference_eos.Cubic` and the same constants and k_ij, from its own start (the distillate estimate's dew
point at the top, the bottoms estimate's bubble point at the bottom, linear between). It also scans the partial
condenser's distillate for a bubble point between 30 and 1000 K at 250 kPa (none, all five) and finds its bubble
pressure at the condenser's temperature, with the vapour started from Wilson's K-values (16802.14 kPa SRK, 19299.61 kPa
PR). `test/columns-noncondensables.test.js` (7 tests) checks every stage's temperature within 1e-5 K, every liquid
mole fraction within 1e-6 relative, the flows and both duties within 1e-5 relative, the residuals within the engine's
tolerances, the balances, and the refusal's numbers within 1e-4 relative.

## What did not change

- The new start runs only where a bubble-point start failed for a stage without a bubble point and everything before
  it failed too; the product fallback only where the saturation search threw; the refusal only for a total condenser
  that did not converge with a supercritical component in its feed. Each replaces an error that ended the column.
- `npm test`: 2030 tests, 0 failures (12 skipped, 1 to-do, as on `main`), on commit 0690f68 less a header comment; `npm run replay`: 7 of 7 pass (4 min 4 s; the plant 210.75 s).
- A design specification around such a column now gets `OUT_OF_RANGE` instead of `NO_CONVERGENCE` from a failing
  total-condenser trial; `src/flowsheet/design-specs.js` treats both alike (it rethrows any failed solve).

## For the maintainer to decide

1. **Refusal or automatic vapour distillate.** Chosen: a refusal with the partial condenser's numbers. The alternative
   is to solve with a vapour distillate and return that with a warning; it changes the user's flowsheet (a new
   product), so it was not done without your decision.
2. **Where the start runs.** Last, so that no converged path changes. Placed first (after the bubble-point start
   fails) it would save the continuation's 0.2-0.3 s on such columns, but could change the path of columns that now
   converge by the continuation.

## To check (AGENTS.md rule 4)

- Run `python validation/python/reference_column_noncondensables.py` (numpy 2.5.3, scipy 1.18.1) and compare the
  printed temperatures and duties with the table above.
- The engineering sense of the refusal's wording, and of the remedy list (partial condenser, vapour + liquid
  condenser, pressure, a flash drum before the column).
