# 2026-12-22-03: the rigorous column with more light gas, partial condenser

One task (the engine coordinator; the maintainer decided on 2026-12-22 that this is fixed before 0.7), from the "Limits"
of [2026-12-22-02](2026-12-22-02-shortcut-feed-reference.md). Skill: building-a-process-simulator. Kind (step 2): **3, a
search failure**: the answers exist, the start did not reach them. No parameter, tolerance or equation changed.

## The problem and the cause

A column at 385 to 418 K (benzene + toluene, SRK, 250 kPa, partial condenser) did not converge when its feed held 5 times
the 0.4 mol % hydrogen and methane of the saved request, nor with 2 kmol/h or more of methane only. The start put every
stage at the bubble point of the **whole feed**, and a little gas pulls that point far below the column. The start's
stage temperatures, printed on `main` 64437f0:

| Gas, times the saved request | Every stage of the start, K | `main` |
|---|---|---|
| 1 | 331 | solved by the continuation |
| 2 | 224 | solved by the continuation |
| 5 | 164 | not converged |
| 10 | 141 | not converged |
| methane only, 1 kmol/h | 239, then the sweeps climbed to 386-418 | solved |
| methane only, 2 / 3 / 40 kmol/h | 182 / 162 / 111 | not converged |

At 164 K benzene and toluene have next to no vapour pressure (benzene is a solid there). Nothing separates in the start's sweeps,
every stage keeps the feed's composition and temperature, and Newton starts more than 200 K away. The other paths could not
help: the continuation in the volatilities begins with the same start, and the start for non-condensable gases (decision
2026-12-09-12) also took 164 K. It then no longer saw methane as a gas (critical temperature 190.6 K, above 164 K), rejected
the better temperatures as unphysical, and kept all 26 stages where they were.

Not the cause: the damping, the tolerances, the trial-temperature bounds of 2026-12-12-01 by themselves. With only the
start's temperature changed (391.8 K, the bubble point of the feed without its gases) every case above converged in 2 Newton
iterations.

## What was built

1. **The start's temperature** (`nonCondensable` in `src/units/columns/engine.js`). The gases taken out are the most
   components, by increasing critical temperature, that at the bubble point of what is left are above their critical
   temperature **and** have a K-value above 10 (the limit of 2026-12-22-02). K alone is not asked because propane is not a
   gas here; the critical temperature alone took methane out of methane + ethane at 1000 kPa (K 7.8), where it is half the
   feed, and that column stopped converging. For the saved request K is 747 (hydrogen) and 201 (methane).
2. **When it runs.** After the ordinary start's Newton has failed, and only where that start is known to be bad: a stage
   liquid without a bubble point or below its freezing point (as before), or, new, **every stage colder than the bubble point
   of the feed without its gases**. The bottoms are heavier than that feed, so a real column has a hotter stage; a start
   without one never left the wrong temperature. It then runs before the continuation, no longer last. A column that the
   ordinary start solves is untouched. (Tried first: always after a failed start when the feed holds gas. CHEPTA-Lab's 30-stage
   methanol column on PR + gE then gave the same answer but took 33 s for 19 s, because its ordinary start is good and only needs
   more iterations.)
3. **Design specifications walked from a solved column** (`walk` in `src/units/columns/specifications.js`). See the
   stabiliser, form (b). Where the search on reflux and distillate stalls, the closest column solved meets its *own* values
   of the specifications exactly. These values are moved in steps to those asked, each a Newton solve with the
   specifications among the MESH equations (proposal 0028's form). Reflux and flows are then results, not guesses. With one
   free variable it runs only where the value asked is more than 150 times off; nearer, the scan has it as before.
4. **A slope lost on traces.** A specification on 1e-17 mol/s of methane was differentiated over a step of 4e-12 mol/s. That
   row now takes a step of the flow's own size.
5. **Messages** (below).

## Results

Columns at the shortcut's stages, feed stage, reflux and distillate:

| Gas | `main` | Now | Top / bottom, K | Condenser / reboiler, kW | Reference |
|---|---|---|---|---|---|
| 1 | ok | ok | 385.694 / 417.524 | 1240.34 / 2349.78 | |
| 2 | ok | ok | 385.457 / 417.527 | 1242.14 / 2348.77 | |
| 5 | not converged | ok | 384.755 / 417.537 | 1247.49 / 2345.49 | agrees |
| 10 | not converged | ok | 383.620 / 417.553 | 1256.17 / 2339.82 | |
| 20 | not converged | ok | 381.469 / 417.583 | 1272.76 / 2327.94 | agrees |
| 50 | not converged | ok | 375.778 / 417.728 | 1317.22 / 2288.78 | top and recovery agree (#313's fixture) |
| methane only: 1 kmol/h | ok | ok | 385.533 / 417.526 | 1241.54 / 2349.23 | |
| 2, 3, 5, 10, 20, 40, 70 kmol/h | not converged | ok | 385.138 to 365.994 at the top | 1244.55 to 1401.27 / 2347.39 to 2192.50 | |

Each takes about 1 s (3 to 6 s to fail before).

### The stabiliser

The saved feed (0.4 mol % gas) at 353.15 K and 280 kPa, column at 280 kPa, 10 stages, feed on stage 4, partial condenser.

| Form | `main` | Now | Result |
|---|---|---|---|
| (a) distillate 0.8 kmol/h, reflux ratio 5 | ok | ok, faster | top 341.853 K, 40.12 / 308.94 kW, methane in the bottoms 3e-11 kmol/h |
| (b) methane in the bottoms 0.01 kmol/h, condenser 311.15 K | refused, "cannot be met together", 57 s | ok, 7 s | reflux ratio 0.3092, distillate 0.6386 kmol/h, 2.23 / 266.13 kW |
| condenser 311.15 K, reflux ratio 5 | ok | ok | distillate 0.6497 kmol/h, 36.21 / 303.79 kW, methane in the bottoms 4e-11 |
| methane in the bottoms 0.01, distillate 0.8 | refused, "cannot be" | ok, 2.4 s | reflux ratio 0.071 |

(a) and (b) also solve on 6, 8, 12 and 15 stages.

- **(a) already worked on `main`.** The gas-rich top was not the failure; (b) was.
- **(b) is feasible, and `main` said it was not.** It is an unusual column: at 10 stages methane in the bottoms rises from
  3e-10 to 0.05 kmol/h while the reboiler's duty falls from 276 to 250 kW. With an ordinary reflux the column strips methane
  to a trace, so "0.01" asks for a *poorer* separation. The old search looked at more reflux and called the stages too few.
- **How to write it.** `condenser_T_K` with `reflux_ratio` (the distillate follows), or `distillate_kmol_h` above the gases in
  the feed (0.596 kmol/h) with `reflux_ratio`. Form (b) only where gas in the bottoms is wanted: it is an equality, not a
  limit. [docs/models/columns.md](../models/columns.md) says so.

### Independent check

`validation/python/reference_column_more_gas.py` (`reference_mesh.Column`, extended by a component's flow in the bottoms; no
code shared with `src/`; its own start) solves 5 and 20 times the gas, the stabiliser (a) and (b), and methanol + water with
9 mol % carbon dioxide on PR + gE (MHV1), which also converged before. **All five reference columns converged** (scaled residual
below 1e-12). `test/columns-more-gas.test.js` compares every stage's temperature (1e-4 K), the product flows and both duties
(1e-5 relative).

| | Top K | Condenser kW | Reboiler kW | Reflux ratio | Distillate kmol/h |
|---|---|---|---|---|---|
| Stabiliser (b), reference | 311.1500 | 2.2333 | 266.1316 | 0.30916 | 0.63855 |
| Stabiliser (b), CHEPTA | 311.150 | 2.23 | 266.13 | 0.30916 | 0.63855 |
| Methanol + water + CO2, reference | 343.4562 | 753.5725 | 1288.9434 | 1.2 | 60 |
| Methanol + water + CO2, CHEPTA | 343.456 | 753.57 | 1288.94 | 1.2 | 60 |

## What still fails, and what it says

- **A distillate below the gases in the feed** (0.5 kmol/h for 0.596): not converged. The message gives both flows and says to
  ask for more distillate or give the condenser's temperature. It is not refused as impossible: the rest of the gas could
  stay dissolved in a cold column.
- **Very little reflux** (0.02 to 0.1 on 8 stages or more; 10 stages at a duty of 260 kW). The gas begins to leave with the bottoms along a
  sharp front inside the column. The message says so, and that form (b) reaches such a column.
- **A gas asked for in the bottoms that no column solved leaves there** (0.01 kmol/h at reflux ratio 5): the message now says
  that the column separates *more* than asked, and no longer advises more reflux or more stages.
- **A total condenser** is refused with the same message as before. At 5 and 20 times the gas that refusal now appears where
  `main` ended with "did not converge", because the partial-condenser column it is based on now solves.

## What did not change

Compared with `main` 64437f0, both versions run at the same time on the same machine:

| | `main`, s | Now, s | Results |
|---|---|---|---|
| `npm run replay` (7 cases) | 342.0 | 342.1 | 7 of 7 pass on both; key numbers, balances and warning counts the same |
| of it: the methanol plant / its 30-stage column | 281.1 / 29.7 | 281.2 / 29.7 | the same |
| Lab's 30-stage methanol column, four product specifications | 18 to 80 | 19 to 80 | identical |
| Lab's PR columns, side-draw column, vapour + liquid column | 10 to 43 | 10 to 44 | identical |
| the columns with non-condensable gases (2026-12-09-12) | 0.3 to 1.6 | 0.1 to 0.6 | agree with the reference as before; only the distance quoted in a range note moved |

- `npm test`: 2104 passed, 0 failed, 12 skipped, 1 known TODO (`main`: 2095, 0, 12, 1; nine tests are new).
- Not compared request by request: Lab's slowest requests (its two-liquid columns, whose activity models hold no gas, two of
  which gave the same time and outcome; the ratio and recovery specifications of the methanol column; the closed ethyl
  acetate plants). The test suite covers these columns.

## Alternatives not taken

- **A continuation in the amount of gas** (solve with less, step up): not needed once the start is right, and each step costs
  a column.
- **Leaving the start last**: no path changes, but every gas-rich column first pays 2 to 5 s of attempts that begin at the
  wrong temperature, again at every trial column of a specification.

## Limits

- The start does not ask whether benzene would freeze: stabilisers with a distillate just above the gases (0.60 to 0.62 kmol/h)
  solve with a condenser at 261 to 294 K, and benzene melts at 278.5 K (`components.json`, NIST WebBook). Look at the condenser's temperature.
- Form (b) takes 2 to 12 s, most of it the search that stalls before the walk.

## What the person must check

- The engineering sense of the stabiliser advice in `docs/models/columns.md`.
- That three assertions in `test/columns-noncondensables.test.js` may change: they named the *path* (the continuation) that
  solved the columns fed at 300 K. The start for non-condensable gases now solves them first. Every number they compare with
  the reference is unchanged and still agrees.

## What the maintainer must decide

1. **The start for gases before the continuation, where the ordinary start is stuck.** Recommended: yes. It is faster, and the
   results agree within the tolerance.
2. **The walk for design specifications**, added because (b) was refused as impossible although it is not. Recommended: keep.
