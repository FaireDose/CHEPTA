# For CHEPTA-Lab's next phase (collected by the CHEPTA coordinator)

Send this to Lab's coordinator together with the next release's notes. Keep adding to it until then.

## 1. Agent toolkit v2: tools for Lab's side

Code: `reports/agent-toolkit-v2/` on branch `claude/trusting-euler-2prvu8` of FaireDose/CHEPTA. Review:
`reports/agent-toolkit-v2-review.md`. They belong in Lab's repository. Lab decides where and how to add them.

| Tool | Use | Before adopting |
|---|---|---|
| `audit.py` | Check a paper's stream table: fraction sums, component and element balances per block, removal claims, all with the printed rounding as intervals | **Fix:** a fraction printed as a bare "0" gets ±0.5 as its rounding, which hides any imbalance. Treat a bare integer fraction as exact, or warn, unless `fraction_rounding_cap` is set. |
| `unknowns.py` | Ranges of unknown flows from linear balances, or one conflicting set of observations | Needs numpy and scipy. |
| `find_chepta_runs.py` | Find earlier runs by unit, component, method and outcome, so nothing is re-run | — |
| `chepta_agent.py` | `case`: a case's files in short; `diff`: the JSON differences between two results | A diff is a diagnostic, not acceptance. |
| `screen_paper.py` | Keyword index of a paper's pages and lines (optional; low value) | Needs `pdftotext` for PDFs. |

The toolkit's README (`reports/agent-toolkit-v2/README.md`) also gives a way of working for Lab's sessions,
summarised:
1. Record the paper and supplement identities once (locators, printed digits, basis, assumptions), with the case.
2. Run the audit; list the unresolved quantities; send an inconsistency to its source or to named scenarios. Keep the
   first attempt, the bounds and the failed solves.
3. Start from an existing request. Compare a unit on the paper's inlet with the same unit on the plant's inlet; build up
   by sections, then close the recycle.
4. Send CHEPTA a small reproducible case (`chepta section`) or a named data gap, never a held-out evaluation case.
   Compare the returned result with the case's original targets.
5. Read the short JSON (`--summary`) first; open full results only for unexpected differences or acceptance.

**Already found by the audit on Lab's own case** (the toolkit author's worked example, on Lab's Table 3 transcription
of Shehata 2024, ethylene glycol): 32 checks, 5 outside the printed rounding. Two fraction sums are off; the water
recycle's printed total differs by 3 kmol/h; two equipment water balances exceed rounding. The three evaporators remove
about 29.8 % of the water, against the paper's "about 75 %". Lab should re-check these against the paper before the
ethylene glycol runs (a transcription error, or the paper's own).

Tools that went into CHEPTA instead, and that Lab uses from CHEPTA once released:
- `chepta section` makes a small reproducible case from a plant result. Use it for every request to CHEPTA.
- `validation/python/fit_job.py` (CHEPTA data work).
- The faster exchanger duty search and the run summary's commit fix (CHEPTA's own commit, not Lab's).

**From the advanced design review (2026-12-03, `reports/advanced-design-review/`, verdict in
`reports/advanced-design-review-verdict.md`):** Lab's side of the handoff. Replay the released pin independently on
Lab's own runner; judge a product flow, a trace composition and an upstream recycle or duty, not only "converged";
keep measurements, paper simulations and fitted inputs identified apart; carry an unresolved case forward as a named
limitation; keep held-out evaluation cases out of what is sent to CHEPTA. Its `case_checks.py`, `column_case.py` and
`preflight.py` are Lab-side diagnostics (Python; ThermoPack optional).

## 2. Answers and corrections already sent or due

- Sent 2026-12-01: "column 15" in the 0.6.3 notes meant SCDS15 of the ethyl acetate plant (request 19), not the
  methanol column. Lab records any change it made to the methanol column because of it.
- Due: the maintainer's decision on ethylene oxide at 199-203 °C. That is above ethylene oxide's critical temperature,
  468.92 K (195.8 °C, CoolProp record), so CHEPTA's refusal of liquid ethylene oxide there is physical. The
  coordinator's recommendation: (a) Lab runs at 195 °C as a *stated* deviation for now; (b) CHEPTA treats ethylene
  oxide there as a dissolved gas (PR + MHV1 with a set fitted to measured data), if open data exist.
- Due: whether triethylene glycol has been added (Lab's component request, PR #41). Until it is, the ethylene glycol
  plant is not run (the maintainer's rule of 2026-11-27).

## 3. Lab's findings on 0.6.3: their state in CHEPTA 0.6.4

| Lab's item | State in 0.6.4 | Pull request |
|---|---|---|
| M7, M8: flashes with PR + MHV1 | Fixed; the P-H flash of H2 + CO2 + water gives back its feed temperature (a replay case) | FaireDose/CHEPTA#279 |
| CP1 on PR + MHV1 (methanol plant) | The stability test refuses an overflowing trial phase, so the P-S search restarts; the plant on PR + MHV1 closes (51 iterations, 323 s) | FaireDose/CHEPTA#283 |
| M9: column specs that ran out of time | A bottoms, distillate or side-draw ratio to the feed is solved as that flow; any start refused as out of range is a failed start, the next start is tried | FaireDose/CHEPTA#282, FaireDose/CHEPTA#285 |
| plant-vl-boilup | Closes on the default accelerated method (a replay case, about 3 minutes) | FaireDose/CHEPTA#282, FaireDose/CHEPTA#283 |
| Recycle steps that went below zero | The accelerated step is bounded so no tear flow goes negative (it was clipped silently) | FaireDose/CHEPTA#283 |
| Ethylene glycol plant | Triethylene glycol added (ChemSep); water + TEG fitted to measured data (NRTL, Wilson, with a quality warning); ethylene oxide + water: ChemSep's Wilson set; ethylene oxide at 199-203 °C is above its critical temperature (195.8 °C) and has no open data, so Lab's 195 °C stands as a stated deviation; MEG + TEG and EO + TEG: no open data | FaireDose/CHEPTA#284 |
| Butyl acetate plant | Acetic acid + 1-butanol: no open vapour-liquid data, the existing set stays. 1,4-butanediol + water: NRTL, UNIQUAC and Wilson fitted to Seo et al. 2024 (40-101 kPa) with a quality warning (3.6-3.9 K), the new defaults; the ChemSep sets (29-44 K off these data, and a false liquid split at 273-323 K) stay as alternatives | FaireDose/CHEPTA#289, FaireDose/CHEPTA#292 |
| Liquid CO2 labelled vapour; two liquids with an equation of state | PR and SRK (and MHV1) flashes give vapour + liquid 1 + liquid 2; liquid 1 is the lighter (to be confirmed by the maintainer) | FaireDose/CHEPTA#286 |

Also new in 0.6.4, useful to Lab:
- `chepta section` (a small reproducible case cut from a plant result, with `--verify`): use it for every request;
- feeds given by pressure and enthalpy or entropy (project format 13);
- the exchanger duty search for a minimum approach is faster and on by default;
- strict range mode's refused start says how to go on (the lenient, extrapolated mode);
- the workbench keeps each column's last profile between solves (Restart per column), and `CHEPTA.app` opens the new
  layout (`layout: "classic"` for the earlier one);
- `npm run replay`: the seven-case release check; Lab's own replay of the released pin is still Lab's (section 1).

Please also check, on Lab's plants: save a project from the workbench and open it again; report anything that does not
come back the same (the maintainer asked whether project files still keep the entire work, 2026-12-03).

## 4. Design specifications: a test campaign (the maintainer, 2026-12-02)

The maintainer wants the design specifications tested a lot by an agent. Proposed for Lab's next phase: on each of
Lab's closed plants, and on a few textbook cases, set design specs of every kind the engine allows:
- a feed flow, a splitter fraction, a heater duty or temperature, and a column's numbers;
- targets on purity, flow, temperature and ratio;
- one spec, and two or three together;
- reachable, unreachable and badly bounded targets.
Record for each: met or refused, the message, the number of solves, the time, and whether a fixed-input re-run gives
the same plant. Report the cases where the answer or the message is wrong or unclear. Use the workbench's Design
specs page for some of them, to test the interface too.
