# CHEPTA advanced process design review

Start with **CHEPTA-design-brief.pdf** for the gap list and recommendations. **REVIEW.md** explains the models, comparisons and observed failures. **SOURCES.md** links the pinned source code, Lab cases, comparator documentation and measurements.

## What to try first

1. Reproduce the methanol stability failure and review `chepta-stability.patch`. It changes how CHEPTA reports internal stability weights outside numerical range, allowing the existing pressure–enthalpy or pressure–entropy inversion to restart. Two new native tests reproduce the refusal at the trial temperature and verify a valid compressor outlet entropy.
2. Review `chepta-column-start.patch` separately. It supplies a last evaluable temperature during initialisation when the specific MHV1 overflow occurs. The original CHEPTA regression for bottoms/feed = 0.485 exercises the change. Final MESH checks remain in force.
3. Give Lab the solver probes and the same public development requests before the next release. Re-run the released version separately, using Lab's normal pin and evidence practices.

## Quick start

Tested with Python 3.12, NumPy 2.3.5, SciPy 1.17.0, Node 24 and the optional ThermoPack 2.2.3 Linux wheel. The Python examples require Python 3.11+ with compatible binary wheels. The CHEPTA source requires Node 22+ with support for JSON import attributes. The optional Fortran backend runs in a child process so its native refusals are preserved.

From the unzipped directory, use an isolated Python environment.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
```

On Windows use the virtual environment's python executable or activate it from the Scripts directory. To enable SRK-CPA and PC-SAFT comparisons, install `requirements-thermopack.txt` on a platform for which its native runtime is available.

The source-based integrations below use sibling clones at these exact revisions. CHEPTA-Lab's normal production pin remains a separate release check.

```sh
git clone https://github.com/FaireDose/CHEPTA.git ../CHEPTA-review
git -C ../CHEPTA-review checkout --detach 41a9b3640185503144bdb7bf375c2dd52776dd7d
git clone https://github.com/FaireDose/CHEPTA-Lab.git ../CHEPTA-Lab-review
git -C ../CHEPTA-Lab-review checkout --detach 8e5ef705768ee8852b582e55b9aae88a35a1bf08
python case_checks.py --core ../CHEPTA-review --lab ../CHEPTA-Lab-review
python column_case.py --core ../CHEPTA-review --lab ../CHEPTA-Lab-review --raw column-trials
```

Add `--association` to `case_checks.py` to compare both ThermoPack models with CHEPTA's binary transcription. The reactor portion reads and verifies the hashes of six Lab outputs archived for release 0.6.2. The two-liquid check executes the specified CHEPTA checkout. The column driver runs CHEPTA anew at every trial and can save the full inputs and outputs.

## Test the native patches in a separate checkout

The commands below assume the unzipped folder is named `chepta-design-review` and is a sibling of the source clones above. They create a disposable Git worktree. The original checkout stays available as a control.

```sh
git -C ../CHEPTA-review worktree add --detach ../CHEPTA-candidate 41a9b3640185503144bdb7bf375c2dd52776dd7d
git -C ../CHEPTA-candidate apply --check ../chepta-design-review/chepta-stability.patch ../chepta-design-review/chepta-column-start.patch
git -C ../CHEPTA-candidate apply ../chepta-design-review/chepta-stability.patch ../chepta-design-review/chepta-column-start.patch
node --test ../CHEPTA-candidate/test/eos-stability-range.test.js ../CHEPTA-candidate/test/columns-specs-m9.test.js
python preflight.py --core ../CHEPTA-candidate --lab ../CHEPTA-Lab-review --out candidate-runs --plant broyden
```

Without `--plant`, preflight runs the small adiabatic heater and the 30-stage column through the ordinary CHEPTA command line. With `--plant direct`, it additionally runs the full direct-substitution control. Give each invocation a fresh output directory. Reports carry input and output hashes, exit codes, Git revision, working-tree state, residuals and thresholds. Full outputs retain property qualifications. The 0.01 kmol/h and 1 kW preflight limits are this package's regression tolerances for these public requests. They need a case-specific engineering basis before reuse.

## Functions and evidence

| File | Entry points |
|---|---|
| `engines/thermo.py` and `eos_bridge.mjs` | `two_liquid_candidate`, `chepta_eos`, `thermopack_tp`. Local liquid split, shared CHEPTA fugacity calls, external EOS checks. TP at K and kPa. |
| `engines/design.py` | `bracketed_spec`, `continue_design`, `packed_absorber`, `kinetic_pfr`, `tube_rating`, `pinch_targets`, `optimize_design`. Functions document units and bounds. |
| `engines/studies.py` | `calibration`, `tank_transient`. Independent-study validation and a variable-inventory tank example. |
| `tests/` | Working examples, analytical limits, infeasible and ill-posed cases. |
| `evidence/` | Run manifest, test counts, native result, failure controls, column trials summary and independent model comparisons. |

## Sharing and adoption

The original code in this package is supplied under the MIT license. The two patches contain context from CHEPTA, and the reactor comparison implements the Lab reference's rate expressions. Upstream MIT notices are included. Referenced articles, parameter records and Lab source datasets retain their own terms. The package does not republish the source datasets. No upstream change or release has been submitted. For adoption, send the two patches and public regression results to the CHEPTA maintainers for independent review. The domain and published-reference checks listed in REVIEW.md belong with the change.
