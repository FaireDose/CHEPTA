# 2026-12-09-06: The `building-a-process-simulator` skill

Branch `claude/skill-building-a-process-simulator`, for 0.7 (Turn 2 of the 0.6.4 → 0.7 plan). Asked by the coordinator
on the maintainer's brief of 2026-12-08; listed among the open items of [DECISIONS.md](../DECISIONS.md) ("After Lab's 4
plants: skills and manual": a `building-a-process-simulator` skill, and the card "explain what an update changes in
engineering units").

## What was built

`ai/skills/building-a-process-simulator/SKILL.md`, a skill for agents who diagnose and fix a failing or suspect result
(CHEPTA engine workers; CHEPTA-Lab workers who reduce a plant failure into a request). It is the method only: it points
to METHOD_SELECTION.md, the decision files and the tests, and restates none of them.

- **Step 1, the smallest failing operation:** the feed as computed at the failure (not the paper's), the method, the
  phase constraints and the time limit; cut with `chepta request ... --summary`, the full result's `error.details`, and
  `chepta section ... --verify`.
- **Step 2, four kinds of cause:** the specification (reachable?), properties and data (out of range first), a search
  failure (start, bracket, step, range), an unsupported state (refuse; a new capability by proposal).
- **Step 3, a fix explained in engineering units:** the pending card "explain what an update changes in engineering
  units" is folded in here: flows and compositions, K, kPa, kW, purities, warnings that appeared or went, before and
  after on the same input and revision, timed like for like.
- **Worked cases**, each with its decision, test, fixture and range: M7, M8 (with proposal 0030), R19, M9, total versus
  liquid and vapour distillate (decisions 2026-11-18-05, -06, 2026-11-19-01, 2026-11-26-08), and the recycle lessons
  (decisions 2026-12-02-03, 2026-11-26-08, 2026-12-03-01).
- **"What the engine already does":** the reviewed retention table of section 5 of decision 2026-12-09-01 (PR #294, on
  branch `claude/turn2-scope-record`, not yet on `main`), each row linked to a test or rule on `main`, with the states
  merged, released and Lab-observed kept in separate columns. L1 and W1 are marked open, with what a worker does
  meanwhile (L1: a grid over the user's range before a phase capability is called done; W1: the command line for
  plant-sized solves).

Not linked, as asked: PR #296 (R2, dilute ethylene oxide above its critical temperature, proposal 0033) and the R1/R3
column-search PR, both not on `main`; the coordinator may add them after merge. The two sibling skills
(`fitting-model-parameters`, PR #297; `developing-process-options`, PR #295) are named by path without links; the
coordinator links the three skills and registers them in its navigation pull request. No other file was changed
(AGENTS.md, CLAUDE.md, HANDOVER.md, READMEs, DECISIONS.md, marketplace.json and the workflows untouched).

## Numbers

No new number. Every number in the skill is quoted from the linked repository records (decisions 2026-12-01-03,
2026-11-20-03, 2026-12-02-03, and section 5 of 2026-12-09-01 for the Lab-observed column).

## Checks

- Every relative link of the skill resolves on this branch (checked with a script).
- `node --test test/ai-instructions.test.js` passes; `npm test`: 2010 tests, 1997 pass, 0 fail, 12 skipped, 1 todo.

## For the maintainer

To check: that the four kinds of cause and the worked cases say what you meant in the brief of 2026-12-08. Nothing to
check against a source.

To decide:

1. **The "Lab-observed" column** quotes decision 2026-12-09-01, which is not merged yet (PR #294). Recommended: merge
   #294 first, then this; the coordinator then turns the plain reference into a link.
2. **The engineering-units card** is folded into step 3 of this skill, not a separate card. Recommended: keep it here
   and close the card in DECISIONS.md's open items in the coordinator's navigation PR.
