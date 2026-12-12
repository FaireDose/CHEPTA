# The energy balance of a non-condensable column with k_ij = a + b / T: a P-VF flash, not dk_ij/dT

**2026-12-11 · a CHEPTA worker, on the finding of [decision 2026-12-09-13](2026-12-09-13-hydrogen-aromatics-kij.md)
(#306, last section).** This is an engine fix (the simulator skill). It changes no data.

## The finding

With CHEPTA's new hydrogen + toluene sets (PR 0.9388 - 156.05/T, SRK 1.4081 - 300.46/T), #305's converged
non-condensable columns closed the flowsheet's energy balance to about 2.7e-6 kW. With the constant k_ij Lab ran, they
closed to about 1e-11 kW, while the column's own energy residual was 4e-9 W. The suspicion was that the dk_ij/dT term
of the residual enthalpy was evaluated in two different ways.

## The cause: the vapour distillate's P-VF flash

The dk_ij/dT term is right, and it is the same everywhere:

- **One place computes H^R.** That is `src/thermo/eos/cubic.js` (`vdwMix`, `state`), with
  `da/dT = sum_i sum_j x_i x_j [ f_ij d(sqrt(a_i a_j))/dT + (df_ij/dT) sqrt(a_i a_j) ]`, where
  `f_ij = 1 - k_ij(T)` and `df_ij/dT = b_ij / T^2`. Then
  `H^R = R T (Z - 1) + (T da/dT - a) / (b (d1 - d2)) ln((Z + d1 B)/(Z + d2 B))`. The sources are:
  - Privat and Jaubert, Fluid Phase Equilib. 567 (2023) 113697, doi 10.1016/j.fluid.2022.113697, open access
    (CC BY 4.0), eq. (15), p. 6;
  - the generic H^R of the thermo library's GCEOSMIX (MIT), as cited at the top of `cubic.js`.
- **Every user goes through that one place.** The users are:
  - streams and flashes: `eosPhaseMethods` in `src/thermo/enthalpy.js`, through `system.phase` and `system.enthalpy`;
  - the column's stage MESH equations: `cascadeThermo` in `src/units/columns/engine.js` calls `sys.enthalpy` and
    `sys.lnPhi`;
  - design specifications: they read the same columns and streams;
  - the gamma-phi vapour: `src/thermo/gamma-phi-vapour.js` calls the same `cubicEos` with the same `K` and `KB`.
- **The column's Jacobian has no analytic dk_ij/dT.** It takes central differences of those same functions
  (`engine.js`, `jacobian`), so it cannot disagree with them. This is also why nothing in the Jacobian needs fixing
  for the other worker (`claude/column-vf0-new-kij`).

The 2.7e-6 kW was the **partial condenser's vapour distillate**, built at its dew point (P-VF flash, VF = 1). It left at
403.91534103 K, against a stage temperature and a true dew point of 403.91538334 K: 4.2e-5 K low. Here is why:

1. **The bubble point first.** The P-VF flash (`src/equilibrium/flash.js`, `temperatureBubbleDew`) searched for the
   bubble point first, even at VF = 1.
2. **That search failed with PHASE_SPLIT.** The distillate is 15 % hydrogen, 28 % methane and 71 % toluene. Its PR
   bubble-point search at 250 kPa ended at 90.36 K, on a liquid that splits. That is where k_ij = 0.9388 - 156.05/90.36
   = -0.79, far below the set's data at 293-575.15 K. This is #306's warning about an unbounded a + b/T.
3. **A PHASE_SPLIT took the boundary search.** A PHASE_SPLIT sends the flash to its boundary search (`vfSearch`),
   which bisects T-P flashes. The tangent-plane test's threshold (-1e-6) blurs that boundary by about 1e-5 K (stated in
   `searchSpec`), and here by 4.2e-5 K.
4. **A constant k_ij took the exact path.** With the constant k_ij (0.3989), the same bubble-point search ends in
   NO_CONVERGENCE instead. The column then rebuilt the product by its enthalpy flow (`saturatedOrByEnthalpy`), which
   is exact.

So the stream enthalpy (at the dew point found) and the stage enthalpy (at the stage temperature) differed by
Cp ΔT, about 2.6e-6 kW.

## The fix

At **VF = 0 or 1 on an equation of state**, the P-VF and T-VF flashes now compute only the saturation point asked for:
the bubble point at VF 0, the dew point at VF 1 (`temperatureBubbleDew` and `pressureBubbleDew` in
`src/equilibrium/flash.js`).

- **The same answer.** The answer was always that point: `Tb` or `Td`, also in the narrow-range branch, where
  `Tb + VF (Td - Tb)` is `Td` at VF 1. Where both searches succeed, the result is unchanged to every digit.
- **What changes.** Only the case where the *other* point's search fails changes. Before, the flash took the boundary
  search (up to 2.5e-4 K off at 5000 kPa) or refused. Now it returns the point itself, with its stability check
  (`eosDewT` tests the incipient liquid, `eosBubbleT` the liquid).
- **Kept as before.** Activity models, and feeds with a nonvolatile component (no dew point), keep their paths.
- **Not changed.** The column's start, the column, and the k_ij records are unchanged.

## Verified against independent calculations

`validation/python/reference_kij_dT_enthalpy.py` writes `validation/data/eos/kij_dT_enthalpy.json`. It uses thermo
0.6.1 and numpy 2.5.3, and shares no code with `src/`.

- **H^R by two references.** H^R comes from two references:
  - the residual Helmholtz energy's temperature derivative at constant V (`reference_eos.Cubic.h_res`), with k_ij(T)
    at each T;
  - the Gibbs-Helmholtz relation `H^R = -R T^2 d(G^R/RT)/dT |_P,x` on thermo's own G^R (PRMIX, SRKMIX), with
    k_ij(T ± h) at each temperature.

  The two agree to 1.1e-9 (relative) on 7 states:
  - PR and SRK hydrogen + toluene;
  - PR CO2 + methanol;
  - SRK CO2 + water;
  - the column's top vapour and liquid (hydrogen + methane + toluene).

  The engine agrees with both within 1e-7. The size of the dk_ij/dT term, which thermo's H_dep with a constant k_ij
  leaves out, is recorded per state:

  | State | dk_ij/dT term (J/mol) |
  |---|---|
  | PR hydrogen + toluene, liquid, 400 K | -12.3 |
  | PR CO2 + methanol, liquid, 313 K | -460.8 |
  | the column's top vapour | -0.18 |

- **Bubble and dew temperatures.** Six bubble and dew temperatures come from `Cubic.point` (brentq). These are the
  flashes that on main took the boundary search or refused. The engine's P-VF flash now meets each within 1e-6 K.

## Results that change (main 7e50f96 → this branch)

- **#305's non-condensable columns, flowsheet energy balance:**

  | Column | Before (kW) | After (kW) |
  |---|---|---|
  | PR, VF 0, partial | 2.648e-6 | -6.6e-10 |
  | SRK, T-P 300 K, partial | 2.667e-6 | 1.0e-11 |
  | SRK, vapour + liquid condenser | -4.7e-11 | unchanged (its products were already by enthalpy) |

  - In the PR case the rest (-6.6e-10 kW) is the bottoms' bubble point: |ln Σ K x| < 1e-11, 9e-11 K from the stage.
  - The vapour distillate's temperature moves by +4.23e-5 K (PR) and by a similar amount (SRK). Stage profiles and
    duties are unchanged: the column itself is unchanged.
  - The two columns that did not converge (SRK VF 0, SRK + 0.03 kmol/h hydrogen at 300 K) still do not converge. That
    is the other worker's task.
- **EOS flashes at VF 0 and 1** (a grid of 10 mixtures × 4 pressures × 2 VF; `test/eos-kij-dT-enthalpy.test.js` holds
  six of them against the reference):
  - **Ten flashes move toward the reference**, by +2.9e-5 to +2.5e-4 K. These include hydrogen + methane + toluene at
    101-5000 kPa (PR, SRK), PR hydrogen + CO2 + methanol + water at 1000 and 5000 kPa, and SRK CO2 + water (95 %) at
    5000 kPa.
  - **Six flashes that refused (NO_CONVERGENCE) now give the reference's point:**
    - SRK hydrogen + methane + toluene, dew at 5000 kPa;
    - PR hydrogen + CO2 + methanol + water, dew at 101.3 and 250 kPa;
    - PR hydrogen + benzene (50 %), dew at 1000 and 5000 kPa;
    - PR hydrogen + toluene (2 %), bubble at 5000 kPa.
  - The other 64 are unchanged to every digit.
- **CO2-pair cases and the methanol plant:** unchanged.
  - Every test of the CO2 pairs passes unchanged (`test/co2-methanol-water-solubility.test.js`, `test/eos-*.test.js`,
    `test/mhv1-flash-m7-m8.test.js`).
  - The replay's methanol plant (PR + MHV1 column, five tears) and its unit P-H flash on H2 + CO2 + water give the
    same key numbers, balances and warning counts as on main.

## Test and replay

- **`npm test`, one run on the final tree:** 2068 tests, 2055 pass, 0 fail, 12 skipped, 1 todo (the UNIQUAC ternary
  azeotrope, as on main).
- **`npm run replay`, main 7e50f96 and then this branch, one run at a time:**
  - 7/7 on both;
  - `--compare`: "No differences in outcome, key numbers, balances, warning and extrapolation counts; no case more than
    1.5 times slower";
  - the methanol plant took 145 s.

## Tests

`test/eos-kij-dT-enthalpy.test.js` (new):

1. H^R against both references for every pair with k_ij = a + b / T;
2. H^R against the engine's own `-R T^2 d(Σ x ln φ / RT)/dT`;
3. #305's three converged columns with the **default** k_ij: the energy balance below 2e-9 kW, and the products at
   their stages' temperatures within 1e-8 K;
4. the vapour distillate's P-VF and T-VF at VF 1 equal its dew point, where its bubble-point search fails;
5. P-VF against the six reference points.

Without the fix, tests 3, 4 and 5 fail (3: 2.648e-6 kW; 4: 4.2e-5 K).

The comment in `test/columns-noncondensables.test.js` now says this. That test still runs Lab's constant k_ij, as before.

## For the maintainer

- **Nothing to decide for the fix.** It makes the flashes exact where they were approximate or refused.
- **Still open from #306: the unbounded a + b / T below its data.** The bubble-point search found its split at 90 K
  because k_ij = -0.79 there. The engine warns but does not limit the value. Holding k_ij at the end of its data range
  outside it would remove such spurious states. That is a separate engine change, for the maintainer to decide.
- **The boundary search keeps its blur.** It is still used where neither saturation point is searched first (VF
  between 0 and 1 with no bubble point, nonvolatile feeds), and it still blurs by about 1e-5 K at the tangent-plane
  threshold. Refining its end by the dew or bubble point would be a further step. It is not needed for this finding.

## What a person must check

There are no transcribed numbers. Check that the cited equation (Privat and Jaubert 2023, eq. 15) is the one in
`cubic.js`, and that thermo 0.6.1 is the version recorded in the fixture.
