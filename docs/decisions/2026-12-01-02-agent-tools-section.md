# 2026-12-01-02: Three agent tools: `chepta section`, `fit_job.py`, and the run summary's commit

Branch `claude/agent-tools-section`, for release 0.6.4.

## Where it comes from

Another agent wrote an experiment toolkit at the maintainer's request (agent toolkit v2). The coordinator reviewed it
(`reports/agent-toolkit-v2-review.md` on the coordinator's branch `claude/trusting-euler-2prvu8`, not merged) and
chose three items for CHEPTA: the section tool, the fitting job, and a bug CHEPTA-Lab reported in the run summary.
The toolkit's code was read as code to review; nothing was copied without a check. No engine result changes.

## What was built

1. **`chepta section`** (`bin/chepta.mjs`, logic in `src/api/section.js`): the chosen blocks of a plant as an
   ordinary `solve_flowsheet` request. Cut inlets become boundary feeds at the saved result's state (T-P, or P-H) or
   at cited states from a boundaries file; cut outlets become products; energy feeds into the section are kept, an
   energy stream from a block outside becomes an energy feed of the duty it carried. The result's input hash is
   checked (`src/api/hash.js`); tear flags stay only on remaining cycles. `--verify` replays the section and compares
   every stream (T, P, H, VF, component flows, phases) to 1e-8 absolute + 1e-7 relative, and exits 2 on a mismatch.
   Documented in docs/models/tools.md ("A section of a plant") and the chepta skill, as the way to make a small
   reproducible case from a plant.
   Changes from the toolkit's `section.mjs`:
   - a stream without `phases` no longer crashes the comparison (a missing list on one side is a difference);
   - design specifications and sensitivity tables are refused with what to do instead (fix the varied value first);
   - (Replaced on 2026-12-02: the feed now takes P and H itself, and the heater below is gone; [2026-12-02-01](2026-12-02-01-feed-ph-ps.md).)
   - **the toolkit's P-H mode could not have worked**: it gave a feed `P_kPa` and `H_kW`, and a feed block takes T, P
     or VF only (`src/units/units.js`, `flashConditions`), so the engine refused it. Here a P-H boundary is a feed at
     the saved T-P followed by a heater at the saved pressure whose duty brings it to the saved enthalpy (the duty is
     the saved H less the feed's, by the flowsheet's method);
   - the replay runs in CHEPTA's worker with `--time-ms`, not in a child process without a limit;
   - the component flows are compared over the union of the two results' keys, not the request's component names;
   - a missing or unsourced cited boundary, an unknown block, a failed result are refused with the reason.
2. **`validation/python/fit_job.py`**, with the toolkit's `common.py` helpers and `pointer_value` inlined: lists a
   pair's installed sets, the ThermoML index hits and the fitter's fit definitions; `--run DIR` refits the pair in a
   temporary clone of HEAD and replays a request before and after. Added: a time limit on each replay (CHEPTA's
   `--time-ms`, default 300 s, and a process limit a minute longer); the help, the listing and the run's output say it
   is an experiment, not a data change (DATA_RULES section 9's other scripts are not run, nothing is approved); the
   fitter's flags (`--only`, `--models`, `--write`) are checked against `fit_parameters.py` before each run and in a
   test. The listing reads the working tree (no clone, no network, no fit); `--run` uses a clone of HEAD. Tried once
   here on ethanol + water (NRTL) with the recycle example replayed: it ran in 14 s and wrote its files. Documented in
   AGENTS.md's command list and DATA_RULES.md section 13.
3. **The run summary's commit** (reported by CHEPTA-Lab): git now runs in CHEPTA's own folder (`bin/..`) and its
   answer is used only when that folder is itself the top of a git clone whose `package.json` names `chepta`. A
   CHEPTA copied or vendored inside another project's clone, or installed from npm, gives `commit: null` and
   `local_changes: null`. (The command already ran git with CHEPTA's folder as its working folder; git then found the
   enclosing clone of the caller's project, and reported its commit.)

Tests: `test/cli-section.test.js` (11: a section that keeps the recycle loop and one that cuts it, from
examples/flowsheet-recycle.chepta.json; a tear left without a cycle; a result whose hash does not match; a design
specification and a sensitivity table refused; P-H boundaries from the result and cited; an energy stream cut;
`--verify` passing on a real section and exiting 2 on a changed result; a stream without phases; the commit from
another folder and from a vendored copy) and `test/fit-job.test.js` (3: the flags, the listing of ethanol + water, the
refusals). No existing test or validation data changed.

## For the maintainer to decide (recommendation first)

1. **P-H boundaries as feed + heater.** Recommended: keep it. The other way is to let a feed take `H_kW` with
   `P_kPa`, which changes the feed block and the project format; not worth it for one tool.
2. **`chepta section` as an MCP tool too.** Recommended: later, once Lab has used the command on its plants (M7, M8).
3. **`fit_job.py`'s listing reads the working tree, its run a clone of HEAD.** Recommended: keep it (the listing is
   fast and needs no clone; the run must not touch the working tree). Both say which they used.
