# 2026-12-03-01: A release replay through the command line (`npm run replay`)

Branch `claude/release-replay`, for release 0.6.4. Asked by the maintainer (2026-12-03) after an outside review of the
advanced-design workflow proposed that, before a release, a unit, a section and a closed recycle flowsheet are replayed
through the ordinary command line, with the same request and method (A/B), direct substitution as the control when an
accelerated run fails, and the full result archived with the commit, the tolerances and the extrapolations.

## What was found

Two recent problems passed their own tests and were found only afterwards, by CHEPTA-Lab on the plant:

- a compressor's isentropic flash failing inside a recycle plant (decision 2026-12-02-03): a unit test of the flash did
  not meet that inlet;
- two pull requests that each passed and failed together (for example #279's range refusal met by a column's start,
  decision 2026-12-02-05): each branch was green, `main` was red.

`npm test` cannot be the place for the plant (about 3 minutes) and a test of a pull request does not see the other pull
requests. A replay at release prep, on the commit to be released, does.

## What was built

- `scripts/replay.mjs`, `npm run replay` (options `--out DIR`, `--only NAME`, `--compare DIR`, `--list`). Not part of
  `npm test`. Each case runs through `bin/chepta.mjs request FILE --summary --time-ms N` (the section case through
  `chepta section ... --verify`), one process per run, with a time limit.
- Seven cases, all public requests of this repository (`validation/data/replay/` holds the two made for it, with its
  README; the others are Lab's files already copied here): an analytic recycle (R = F r/(1-r)), the Cavett problem (PR;
  the suite's independent thermo reference to 2e-5 of the feed, VMGSim's published values to 10 %), an expected refusal
  (strict range mode: invalid_input, OUT_OF_RANGE), a unit (P-H flash on PR), a column (PR + MHV1), a section of the
  Cavett plant with `--verify`, and Lab's closed CO2-to-methanol plant (PR, five tears). Each states its checks: the
  outcome, a key number with its tolerance, and balances closed (material within the plant's own limit, energy within
  0.1 kW).
- **Control:** a recycle case that fails with the default accelerated method is run again with
  `solver.method: "direct"` (at least 500 iterations: it converges linearly, Cavett needs 221) and both are reported.
  The two cheap recycle cases are run both ways every time and must agree to 1e-4.
- **Output:** `replay.json` (engine version, commit, whether the tracked files had local changes, per run the request as
  run, input hash, outcome, times, key numbers with tolerances, balances, warnings, the extrapolation messages) and
  `replay.md` (the table), plus every request, full result and summary. Exit code 1 when a case fails its check.
  `--compare DIR` lists the differences from an earlier replay.
- Documented in [HANDOVER.md](../HANDOVER.md), "The release replay", and in the command list of AGENTS.md.

## Things worth knowing

- A section replay of a plant with a recycle loop differs from the plant at about 2e-7 relative in a duty when the
  loop's tolerance is the default 1e-8 (tool documentation: "the section's loop converged to another point within its
  tolerance"). The section case therefore solves the plant at a loop tolerance of 1e-13 first; at the default tolerance
  `--verify` reports one difference in a duty of FL2.
- The plant case has no published answer to compare with (the paper's streams are Lab's work). Its key numbers are the
  consistency of the closed plant (the methanol in the products equals what the reactors make) and the specified condenser
  temperature; it does not claim agreement with the paper.

## To decide

- The list of cases: whether the maintainer wants one more (a design specification inside a recycle, an absorber with two
  liquids). Recommended: add them when a release shows a gap, not before; the replay should stay under 10 minutes.
- Whether a failed replay blocks a release as written in HANDOVER.md (recommended: yes, until a decision file explains it).
