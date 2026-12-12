# A temperature-dependent k_ij is held outside its data range, joined to it smoothly

**2026-12-12 · a CHEPTA worker, on the maintainer's decision and answers of 2026-12-12.** An engine change (the
simulator skill, [building-a-process-simulator](../../ai/skills/building-a-process-simulator/SKILL.md)). No parameter
changes; the `_about` of `src/data/kij.json` states the rule.

## The decision (the maintainer, 2026-12-12)

Every temperature-dependent cubic-EOS k_ij, k_ij(T) = a + b/T (`kij` and `kij_b_K` in `src/data/kij.json`), is held
outside its data range (`T_range_K`) instead of being continued as a + b/T. The range warning stays.

Why: outside its data, a + b/T drifted to absurd values. The PR hydrogen + toluene set gave -0.79 at 90 K and the SRK
set -1.2 near 110 K. These values made spurious phase splits and bubble roots (#308, #309; decisions
[2026-12-09-13](2026-12-09-13-hydrogen-aromatics-kij.md), [2026-12-11-02](2026-12-11-02-column-vf0-new-kij.md),
[2026-12-11-03](2026-12-11-03-kij-dT-enthalpy.md)).

## The maintainer's answers (2026-12-12, "I accept all your recommendations")

0. **A C1 join (option 2).** A strict hold, with dk_ij/dT jumping to 0 at the end, made H and S jump: up to about
   950 J/mol in a CO2 + methanol liquid at 213.15 K, 160-260 J/mol in liquids at 393-395 K, and 4-60 J/mol for the
   hydrogen pairs. A P-H flash cannot cross such a gap: CHEPTA-Lab M4's HE5 test failed on it.

   Instead, over Δ = 10 K outside each end, k_ij follows k_e ± k'_e (t − t²/(2Δ)), then stays constant at
   k_e ± k'_e Δ/2. Here t is the distance beyond the end, k_e and k'_e are the value and slope of a + b/T at that end,
   and the sign is + above the range and − below it.
1. **Lab's T3-1 request refused again on SRK was accepted** for the strict hold. With the join it is no longer refused;
   see below.
2. **The note says the k_ij is "held, joined smoothly over 10 K".**
3. **A user's own a + b/T without a range keeps a + b/T, with a warning.** It is not refused.
4. **MHV1's NRTL b/T sets are left as they are.** In NRTL, a + b/T is the model's form, not an extrapolated k_ij.
5. **Option (a) for the column that stopped converging** (`srk-h2-tp300-partial`): #305's start for non-condensable
   gases gets a start guard. See "The guard in #305's start" below.

**A proposal candidate for 0.8:** a predictive EOS k_ij (PPR78 or PSRK), for pairs without data and possibly outside
the data ranges with the same smooth join. It is to be drafted only if its group tables are openly published.

## What was done

- **One place.** k_ij(T) is evaluated in `vdwMix` of `src/thermo/eos/cubic.js`.
  - Inside the range, ends included, the arithmetic is unchanged (1 − a − b/T), so results there are unchanged to the
    last bit.
  - Outside, `kijAt` gives k, dk/dT and d²k/dT² of the join.
  - a, da/dT and d²a/dT² come from there, so ln φ, H^R, S^R and Cp^R all use it. That covers the flashes, the column
    MESH equations, the enthalpy and the gamma-phi vapour (`gamma-phi-vapour.js`).
  - k_ij and dk_ij/dT are continuous at every joint, so H and S are continuous. d²k_ij/dT² steps there (Cp^R has a
    finite step).
- **The held value differs from the end value by k'_e · 5 K:**
  - SRK hydrogen + toluene at 293 K: 0.0175 (PR: 0.009);
  - CO2 + methanol: 0.0045 at 213.15 K and 0.0013 at 395 K;
  - CO2 + water at 273.15 K: 0.0073.
- **The range.** `kijMatrix` (`src/thermo/eos/system.js`) passes each pair's `valid.T_K`, or else `T_range_K`, as
  `opts.kijRange`. That is the same range the warnings use.
- **The sets.** `src/data/kij.json` has 8 temperature-dependent sets, all with a range. It has no other
  temperature-dependent form.

  | Pair | PR | SRK | Range (K) |
  |---|---|---|---|
  | hydrogen + toluene | 0.9388 - 156.05/T | 1.4081 - 300.46/T | 293-575.15 |
  | hydrogen + benzene | 0.9207 - 181.1/T | 1.3707 - 331.44/T | 303.15-533.15 |
  | carbon dioxide + methanol | 0.1883 - 40.62/T | 0.1857 - 42.12/T | 213.15-395 |
  | carbon dioxide + water | 0.2484 - 109.44/T | 0.2352 - 111.6/T | 273.15-393.15 |

- **Sets without a range keep a + b/T at every temperature,** with a new warning ("has no data range: a + b / T is used
  as it is at every temperature, not held"). These are a user's own pair with `kij_b_K` but no `valid.T_K`, and a page
  set without `valid.T_K`. No databank set is in this case.
- **The warnings stay.**
  - The calculation's warning, beyond its 10 K margin, is unchanged.
  - The flowsheet's `extrapolations` note (kind `pairSet`, same range, side and distance, "This is an extrapolation,
    not data.") now says, for an a + b/T k_ij: "its k_ij = a + b K / T is held, joined smoothly over 10 K beyond
    T_end K, the nearer end of its data". Constant sets and MHV1's NRTL sets keep "used as it is".
- **The Python references join and hold k_ij the same way, written from the formula and not from `src/`:**
  - `reference_eos.k_parts` and `one_minus_k`, used by `Cubic`, `thermo_values` and `thermo_point`;
  - `reference_mesh.Eos` (ln φ, and H^R with the joined dk_ij/dT);
  - `reference_bubble_light_gases.kij_at`;
  - `reference_kij_dT_enthalpy.thermo_dep`.
- **One speed fix, with no change in results** (`src/equilibrium/flash.js`, `eosBubbleTOnce`):
  - The equation-of-state P-H and P-S flash asks its feed's bubble point at every call. Along an exchanger's curve that
    is the same (system, z, P) each time.
  - Where there is none (the methanol plant's hydrogen-rich recycle at 7000 kPa), the failing search was repeated, and
    with the held k_ij it costs about 0.14 s instead of 0.04 s. This made HE2 4-5 times slower and pushed the plant past
    the replay's 420 s limit.
  - The answer, or the error, is now remembered per system, pressure and composition. `eosBubbleT` is a pure function
    of them, because its warm start is local to one call.
  - The same HE2 call gives the same duty: 6.1 s before, 0.9 s after.

## The guard in #305's start (the maintainer's choice (a))

- **The cause, in plain words.** #305's start sweeps the stages by the bubble-point method and moves each stage to its
  liquid's bubble temperature. The trial liquids of those sweeps can be gas-rich, and for such a liquid the
  bubble-point equation has unphysical roots: a column liquid cannot be at those temperatures. The trial liquids
  accepted in `srk-h2-tp300-partial` were:
  - 99 % methane at 124 K;
  - nearly pure hydrogen at 23.8 K;
  - a toluene liquid holding 31 % hydrogen at 176.4 K.

  #309's freezing test could not reject them. Pure hydrogen at 23.8 K is a liquid at its own boiling point, and 31 %
  hydrogen lowers toluene's freezing point below 176.4 K. The start then held stages there, and Newton diverged.
- **The guard** (`bubblePointStartAt` in `src/units/columns/engine.js`, the start for non-condensable gases only).
  - The feed's non-condensable gases are its components that are supercritical at the feed's bubble point (Tc < Tb, the
    same notion as `condensableBubbleT`): here hydrogen (33.1 K) and methane (190.6 K).
  - A trial stage temperature below the highest of their critical temperatures means that such a gas has condensed.
    The root is rejected, like one below the liquid's freezing point (#309's test, kept as it was).
  - The stage keeps its previous temperature, and the sweep moves on.
- **Scope.** The guard acts only in that start, which runs last, after every other start has failed. A column that
  converged by another start keeps its path and its answer.
- **The result.** `srk-h2-tp300-partial` on the default k_ij converges again, by #305's start as on `main`. It matches
  the reference MESH solution stage by stage (404-419 K). Its test is unchanged.

## Results that moved, and by how much

### npm test

- `main` 062137c: 2063 pass, 0 fail, 12 skipped, 1 todo.
- This branch, with the guard, in one run: 2080 tests, 2067 pass, 0 fail, 12 skipped, 1 todo. The column below converges again, and its
  tests are not changed.
- HE5 of CHEPTA-Lab M4 passes again, unchanged.
- Every test change says why in a comment.

### #308 (`test/eos-kij-dT-enthalpy.test.js`, `validation/data/eos/kij_dT_enthalpy.json`)

- **Unchanged.** The 7 in-range states and 6 bubble and dew points are unchanged to the last digit.
- **New: `states_outside_range`.** These are 12 states:
  - below and above the range of every set;
  - the methanol loop's reactor gas at 523.15 K and 7000 kPa;
  - the column's top liquid at 90 K;
  - two states inside the join: SRK hydrogen + toluene at 288 K, and PR CO2 + methanol at 400 K.

  Results there:
  - H^R agrees with the Helmholtz derivative and with thermo's Gibbs-Helmholtz to 1e-7. The references agree with each
    other to 7e-8 at worst.
  - k_ij is the joined one.
  - Beyond the join, H^R equals thermo's H_dep with that constant k_ij. Inside it, a reduced dk_ij/dT term remains:
    -14.6 J/mol at 288 K and -35.4 J/mol at 400 K.
- **New: H^R and S^R are continuous** at T_min − 10 K, T_min, T_max and T_max + 10 K for all 8 sets, in a liquid and in
  a gas. The step over 2e-6 K, less what the local slope explains, is below 1e-4 J/mol. The strict hold's steps were
  4-950 J/mol. da/dT also matches a finite difference of a on both sides of each joint.
- **New: a user's a + b/T without a range is not held, and warns.**
- **Changed: the column's vapour distillate** (PR, 250 kPa). Its bubble-point search no longer ends on a split liquid
  at 90 K (PHASE_SPLIT). It finds no two-phase solution (NO_CONVERGENCE), like the reference's scan (no root at
  30-1000 K). The P-VF flash at VF 1 still gives the dew point.

### `test/eos.test.js` (`validation/data/eos/fixtures.json`)

The fixture was regenerated by `reference_eos.py --write`. Only PR and SRK hydrogen + methane + ethane + benzene at
300 K change, 3.15 K below hydrogen + benzene's range (inside the join):

- the PR liquid: Z 0.0900679 to 0.0900683, H^R -21 675.4 to -21 647.5 J/mol;
- the PR bubble pressure: 8929.28 to 8933.38 kPa (+0.05 %).

The engine and thermo agree to 1e-9, as before.

### #305/#309 non-condensable columns (`test/columns-noncondensables.test.js`, `validation/fixtures/column-noncondensables.json`)

- **The reference, regenerated with the join.**
  - Every converged column is unchanged to every digit: all stages lie inside 293-575.15 K.
  - One change: `srk-vf0-vl-default`'s distillate had a bubble root at 113 K in the scan. It now has none.
- **The total condensers (SRK and PR)** are still refused (`OUT_OF_RANGE`) with the same numbers. The message no longer
  names a bubble root below the freezing point (109.71 K SRK, 90.36 K PR), because the engine finds no root, like the
  reference.
- **#309's freezing-point guard is kept, and still tested.** The test gives PR's a + b/T as the user's own pair without
  a range (not held). The refusal then names the root at 90.36 K, below the freezing point (165.09 K).
- **SRK with 0.03 kmol/h hydrogen at 300 K, on the default k_ij** (`srk-h2-tp300-partial`). It stopped converging with
  the join and converges again with the guard ("The guard in #305's start", above). How it failed:
  - Main solved it by #305's start for non-condensable gases. The strict hold solved it by the continuation weighted by
    the liquid.
  - With the join, every start stalls.
  - **The cause is a knife edge in the properties.** The feed liquid (H2 2.1e-4, CH4 0.0040, toluene 0.9958) has a
    bubble pressure that dips to about 249.6 kPa between 270 and 285 K, just under the column's 250 kPa. Inside the join
    its k_ij lies below the held value. So the liquid has two bubble roots at 250 kPa, about 266 and 283.8 K:
    - on `main`, one root at 287.2 K;
    - with the strict hold, none (least bubble pressure 251.6 kPa).
  - The bubble-point starts put every stage at 283.8 K.
  - #305's start then accepted bubble roots of gas-rich trial liquids at 23.8 and 176.4 K. Its Newton diverged
    (equilibrium residual 3e46).
  - The reference's MESH solution is unchanged (all its stages are at 404-419 K), so this is a search failure (kind 3),
    not a property failure.
  - The test is not changed.
  - With the guard it converges by #305's start, as on `main`, to the reference's answer.

### #303 bubble point of light gases (`test/bubble-light-gases.test.js`, `validation/fixtures/bubble-light-gases.json`)

The reference was regenerated with the join.

- **Lab's request T3-1 on CHEPTA's own sets, SRK** (H2 0.03 + CH4 0.559 + toluene 140.9 kmol/h, 250 kPa, as written)
  **solves**, at 283.83 K, on the same knife edge as the column above.
  - Its roots are 263.94 and 283.83 K; the bubble point a liquid reaches on heating is the upper one.
  - The bubble pressure at 278.95 K is 249.69 kPa: "make it boil" at T and VF 0 gives that.
  - Before: 287.22 K on `main` (k_ij continued below 293 K); refused with the strict hold (251.59 kPa).
- **PR:** the bubble point is unchanged, 306.93 K. A lower root appears at 227.16 K.
- **Lab's controls with ChemSep's / #13's constant k_ij:**
  - the cases with benzene move slightly, because hydrogen + benzene is held below 303.15 K:
    - SRK H2 + CH4 + benzene + toluene: least bubble pressure 250.68 to 250.73 kPa, still refused;
    - PR: 238.06 to 238.14 kPa;
    - the lower roots move by 0.3-0.5 K; the upper roots are unchanged;
  - the cases without benzene are unchanged.

### `npm run replay`: 7/7, compared with `main` 062137c

- The comparison reports no differences in outcome, key numbers, balances, warning and extrapolation counts, and no
  case more than 1.5 times slower.
- **The methanol plant (plant-pr-closed-recycle)** uses the CO2 + methanol and CO2 + water sets.
  - **Streams outside their ranges.** Ten streams that carry CO2 with methanol and water are above both ranges (395 K
    and 393.15 K):
    - the compressor outlets: 435.8 K at 412 kPa, 442.6 K at 1698 kPa, 465.2 K at 7000 kPa;
    - the reactor feed: 510.65 K;
    - the reactor outlets: 520.89 K;
    - the cooled reactor gas: 399.6 K, inside the join.

    Beyond the join, the k_ij are now 0.0868 (was 0.1103 at 520.89 K) and -0.0264 (was 0.0383).
  - **The warnings.** Both pairs' range notes are still there, on the same blocks; they now say "held, joined smoothly
    over 10 K". There are 8 extrapolation notes before and after.
  - **The outcome.** ok in 58 loop iterations (57 on `main`), balance closed (5.9e-6 kmol/h, 4.9e-4 kW).
  - **What moved:**
    - the methanol product: 4501.12 to 4502.69 kmol/h (+1.57, +0.035 %);
    - the methanol made by the reactors: 4539.93 to 4540.51 kmol/h (+0.58);
    - the methanol in the water product: 34.90 to 33.92 kmol/h;
    - the recycle gas: hydrogen 37 864.6 kmol/h -84.0 (-0.22 %), CO2 11 519.0 kmol/h -25.9;
    - duties: HE4 114 289 to 114 077 kW (-212 kW, -0.19 %), HE5 +66 kW, CP3 -1.0 kW, CPREC -1.1 kW;
    - the column: condenser +51 kW (of 146 959), reboiler -11 kW;
    - temperatures: within 0.055 K everywhere.
  - **Time:** 168 s in the final run (186 s before the guard), against 218 s on `main`, measured alone. HE2 took 43 s (50 s on `main`) thanks to the bubble-point
    memo. Without the memo it took 231 s, and the plant ran out of time at 420 s (iteration 55); given 900 s it converged
    to the same answer in 435 s.
- **The unit P-H flash** (H2 + CO2 + water at 306.15 K, inside both ranges) is unchanged.

### Spurious low-temperature roots (#309)

- **The roots that broke #309's columns are gone:**
  - the total condensers' distillate roots (109.71 K SRK, 90.36 K PR);
  - the start roots at 115-124 K.
- **Not every low-temperature crossing is gone.** With the held, positive k_ij, hydrogen becomes nearly insoluble at
  low temperature, so the bubble pressure of a toluene-rich liquid rises again below about 200 K.
  - A scan of the 55 stage and distillate liquids of the five default columns (bubble pressure, 100-300 K, 1 K steps)
    finds 250 kPa crossed at 110 K (PR) and 114 K (SRK).
  - Both crossings are for the bottom-like liquid (H2 2e-5, CH4 0.0014, toluene 0.9985), below toluene's melting point
    (178 K).
  - The engine's bubble-point search returns the upper root (403.9 K).
  - #309's guard stays.

## For the maintainer

1. **T3-1 on SRK solves again,** at 283.83 K, by 0.3 kPa (least bubble pressure about 249.6 kPa). It sits on the join,
   so it depends on Δ = 10 K.
2. Nothing else is open from this pull request.

## What a person must check

There are no transcribed numbers. Check:

- `kijAt` in `src/thermo/eos/cubic.js` (k, dk/dT, d²k/dT² of the join) against the formula above;
- that `reference_eos.k_parts` does the same independently;
- that the four ranges in the table are those of `src/data/kij.json`;
- that `eosBubbleTOnce` (`src/equilibrium/flash.js`) only remembers, and changes no answer;
- the guard in `bubblePointStartAt` (`src/units/columns/engine.js`): the bound `gasTc` and where it is applied.

## Files

- Engine:
  - `src/thermo/eos/cubic.js` (`kijAt`, `KIJ_BRIDGE_K`, `vdwMix`);
  - `src/thermo/eos/system.js` (the range, the note and the warning);
  - `src/thermo/gamma-phi-vapour.js`;
  - `src/equilibrium/flash.js` (`eosBubbleTOnce`);
  - `src/units/columns/engine.js` (the start guard);
  - the comment in `src/thermo/user-data.js`.
- Data: the `_about` of `src/data/kij.json`, and of its generator `validation/python/eos_kij_from_chemsep.py`.
- References: `validation/python/reference_eos.py`, `reference_mesh.py`, `reference_bubble_light_gases.py`,
  `reference_kij_dT_enthalpy.py`.
- Fixtures:
  - `validation/data/eos/fixtures.json`;
  - `validation/data/eos/kij_dT_enthalpy.json`;
  - `validation/fixtures/bubble-light-gases.json`;
  - `validation/fixtures/column-noncondensables.json`.
- Tests: `test/eos-kij-dT-enthalpy.test.js`, `test/columns-noncondensables.test.js`, `test/bubble-light-gases.test.js`.
- Documentation:
  - `docs/models/thermodynamics.md` (cubic equations, k_ij);
  - `docs/METHOD_SELECTION.md` (the CO2 row);
  - `docs/DATA_RULES.md` (ranges: how records are continued).
