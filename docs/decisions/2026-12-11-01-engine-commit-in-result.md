# The engine commit is recorded in the saved result

**2026-12-11 · a CHEPTA worker, on CHEPTA-Lab's finding.** Lab records the engine commit as the engine pin for runs
built from source; the commit appeared only in `chepta request --summary`, and `chepta summary result.json` showed
`commit: null`.

## What was done

- `bin/chepta.mjs` writes `reproduction.engine_commit` and `reproduction.engine_local_changes` into every result it
  makes (`run`, `request`, `capabilities`; with or without `--summary` and `--out`). Values come from `engineCommit()`
  unchanged: `null` when CHEPTA's folder is not itself the top of a clone of CHEPTA (never guessed).
- The library (`CHEPTA.request` in a page) **leaves the fields out**: it has no git, and a page must not claim a commit.
- `summarizeResult` reads the saved values first. A commit passed in is used only if the saved one is missing. If both
  are present and differ, `which.engine.commit` is the saved one, `commit_passed_in` and `local_changes_passed_in` hold
  the other, and `which.engine.note` says so. Nothing is overwritten silently.
- Older results without the fields summarize as before (`commit: null`).

## Compatibility

- `input_hash` hashes the capability and the input only (`src/api/dispatcher.js`), so it does not change.
  `chepta section --verify` and `npm run replay` compare input hashes and values, not the reproduction block.
- The full result file is still byte for byte what the command prints without `--summary`.

## Tests

`test/cli-summary.test.js`: a CLI run in the clone records a 40-character commit; `chepta summary` of the saved file
shows it; a result without the field gives null; the both-present-and-different case.

## Open for the maintainer

- Library without a commit (proposed), or a way for a page to pass one in.
- Differing commits: show both with a note (done), or refuse.
