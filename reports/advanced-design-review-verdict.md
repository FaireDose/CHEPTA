# Verdict on the advanced design review (2026-12-03)

The package was written by another agent at the maintainer's request, on CHEPTA main 41a9b36 and CHEPTA-Lab 8e5ef70.
The copy is in `reports/advanced-design-review/` (MIT licence; the two 850 KB plant results in `evidence/` were left
out). Start with its `CHEPTA-design-brief.pdf` and `REVIEW.md`.

## The two engine patches: already done, more generally

| Patch | What it does | CHEPTA's own fix | Decision |
|---|---|---|---|
| `chepta-stability.patch` | The tangent-plane stability test refuses (OUT_OF_RANGE) when a trial phase's weights overflow or vanish, so the P-S search of CP1 restarts. | PR #283 (worker R), the same test, overflow and vanishing both, with a CP1 test against CoolProp (403.9 K against 403.5 K). | Not applied; #283 covers it. |
| `chepta-column-start.patch` | Only for an MHV1 overflow at a column start, reuse the last temperature that could be computed. | PR #285 (merged; worker V): any OUT_OF_RANGE at a column start is a failed start, except in strict range mode; every start refused gives NO_CONVERGENCE naming each. | Not applied; #285 covers it, and covers other models too. |

The package's rejected "bounded Broyden" experiment is not #283's bound. The package is right that the bound did not
fix CP1 (the flash did). #283 keeps the bound for another reason: Broyden steps took flows below zero and they were
clipped silently. Both runs close the plant (package: 50 passes; #283: 51 iterations).

Its plant replay agrees with Lab's and #283's: methanol 4,541.9 kmol/h at 99.835 % (paper 4,542 at 99.667 %); CO2 in
the separator liquid 2.37 % (paper 18.5 %, measurements about 2 %).

## The nine gaps

| # | Gap | State in CHEPTA | Verdict |
|---|---|---|---|
| 1 | Flash inversions on a valid path | #283 | Done in 0.6.4. |
| 2 | Trace column specifications | #282, #285; open item: solve on log(impurity) | Done; the log step is the next column item. |
| 3 | Recycle diagnostics (coupled controls, rank-deficient specs) | Plateau safeguards, design-spec refusals | Later: needs an equation-oriented layer. Keep direct substitution as the control when an accelerated run fails (a release rule, below). |
| 4 | Two liquids with an equation of state; CPA, PC-SAFT | Proposal 0030 (worker U, 0.6.4); CPA and PC-SAFT: roadmap M3, M4 (v0.9) | 0030 in 0.6.4. The package's measured check (King 1992, water in the CO2-rich liquid, 0.307 %) goes into 0030's tests: PR + MHV1 0.242 % (−21 %), ThermoPack PC-SAFT −45 %, SRK-CPA −88 % with default parameters. CPA is no shortcut. |
| 5 | Rate-based packed absorber | Equilibrium stages, tray hydraulics; roadmap E1 names packed columns | Proposal for 0.7.x. |
| 6 | Independent reactor check | Rosenbrock integrator | Cheap: add a BDF/Radau reference in `validation/python/` and compare the PFR. Fits AGENTS.md's independent-validation rule. |
| 7 | Exchanger geometry and plant utility targets | Zones, pinch, area, rating with a given U | **New and valuable:** (a) plant hot and cold utility targets by the heat cascade (pinch analysis) over all heaters and coolers; (b) tube-side film coefficient (Gnielinski) and pressure drop (Colebrook). Proposal for 0.7.x. |
| 8 | Constrained optimization, calibration | Design specs, sensitivity; roadmap "Later" | Later. |
| 9 | Dynamics | Roadmap "Later" | Later. |

## The working rule it proposes (section 4)

Before a model is called ready, and before a release, replay through the ordinary CLI: one analytic limit, one open
example, one refusal, a section and a closed recycle plant, with the same request and method (A/B), direct substitution
as the control when an accelerated step fails, and the full JSON, commit, tolerances and extrapolations archived.
**Adopt** as a release gate: a script in CHEPTA (`npm run replay` or similar) over public requests, run at release prep.
It would have caught CP1 and the M9 clash of #279 and #282 before Lab or main saw them.

## Lab

Its "handoff" table goes to Lab with the 0.6.4 notes (Lab replays the released pin independently; keeps measurements,
paper simulations and fitted inputs apart). Its `case_checks.py`, `column_case.py` and `preflight.py` are Lab-side
diagnostics.
