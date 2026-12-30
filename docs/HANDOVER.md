# Working rules and current state, for agent sessions

The page every coordinator and worker session reads first, after [AGENTS.md](../AGENTS.md). It holds the rules in
force and where the state of each item is kept; it is not a diary. Replaced on 2026-11-27
([decision](decisions/2026-11-27-01-agent-startup-and-status.md)); the page before that, unchanged, is
[history/HANDOVER-to-2026-11-27.md](history/HANDOVER-to-2026-11-27.md). Where it and a later dated decision differ,
the later decision holds: fix this page in the same pull request.

## Working rules (the maintainer)

1. **At most two worker sessions at a time**, counted across CHEPTA and CHEPTA-Lab together; the coordinator is not
   counted (2026-11-05, 2026-11-11).
2. **CHEPTA and CHEPTA-Lab work in phases, never at the same time** (2026-11-12): while a CHEPTA worker runs, no Lab
   worker runs. The coordinators tell each other when a phase ends.
3. **The coordinators talk directly** (2026-12-09,
   [decision 2026-12-09-01](decisions/2026-12-09-01-scope-0.7-and-lab-requests.md), section 3).
   - **What they discuss.** The CHEPTA and CHEPTA-Lab coordinators send each other public technical questions, saved
     evidence and routine handoffs with `send_message`.
   - **Ownership.** Each coordinator owns the changes and worker dispatch in its own repository.
   - **Clarifying records.** During CHEPTA's turn, Lab may clarify its records while its workers and simulations stay
     idle.
   - **What stays private.** The fifth case's selection and expected results stay private to Lab. Never ask for them.
   - **Turn transfers.** ENGINE TURN COMPLETE goes directly to the Lab coordinator, with a copy to the maintainer, and
     it authorizes Lab's next turn. Lab's engine-safe summary comes back to the engine coordinator.
   - **What goes to the maintainer.** Scope changes and release decisions. Keep the maintainer informed at each
     transfer.
4. **No Fable sessions.** Opus, or Sonnet for routine work (fits with the existing scripts, merges, documentation,
   small fixes); Opus for new models, solvers, proposals and engineering judgement (2026-11-10, 2026-11-12).
5. **One task per worker, one pull request.** A finished worker gets no new task. It may still record the
   maintainer's answers to its own pull request, merge `main` into its branch, or finish its own task (2026-11-10).
6. **Compaction near 150,000 tokens of context** (2026-11-27). A coordinator then brings this page and its running
   log up to date first.
7. **The maintainer merges; agents never do.** Workers report once, when the pull request is open, and once more
   only when blocked; no subscriptions, scheduled check-ins or polling (2026-11-10).
8. **New work starts from `main`.** Pull requests are not stacked (standing rule, [DECISIONS.md](DECISIONS.md)). The
   0.6.3 stack of pull requests built on unmerged pull requests was an exception, and it caused merge trouble (one was
   merged into its base branch instead of `main`).
9. **Read only the guide the task needs** (2026-11-27): AGENTS.md is loaded at startup; DATA_RULES.md before any data
   change, METHOD_SELECTION.md for a model choice, tests or numbers, UI_GUIDE.md for views
   ([CLAUDE.md](../CLAUDE.md), AGENTS.md "Working in the repository").

## Starting a worker

`create_session` with `source_url: "https://github.com/FaireDose/CHEPTA"`, `source_revision: "main"`,
`outcome_branch` set to the one branch it may push, and `model` by rule 4. The prompt names: the task; the guide it
needs (rule 9) and the skill for the kind of task, with the passage the worker needs
([fitting-model-parameters](../ai/skills/fitting-model-parameters/SKILL.md),
[building-a-process-simulator](../ai/skills/building-a-process-simulator/SKILL.md),
[estimating-process-cost](../ai/skills/estimating-process-cost/SKILL.md),
[developing-process-options](../ai/skills/developing-process-options/SKILL.md); the map of the documents:
[docs/README.md, "Start here"](README.md#start-here-how-the-projects-documents-fit-together)); open sources only, no numbers from memory; an independent reference and an open worked example; the
decision file's exact name (`docs/decisions/YYYY-MM-DD-NN-topic.md`, checked unused on `origin`); report once to the
coordinator's session id with the PR link, what to check and what to decide.

## The release gate

- **0.7.0 was released on 2026-12-23** ([decision 2026-12-23-01](decisions/2026-12-23-01-release-0.7.0.md)). Its gate:
  Lab's four plant dispositions (each plant simulated from its paper and compared stream by stream; the maintainer,
  2026-11-13), one comparable fifth case, and the three skills (the maintainer, 2026-12-08). The maintainer decides a
  release. A plant left partial counts as complete only by a clear release decision; a correctly parked investigation
  does not count on its own ([decision 2026-12-09-01](decisions/2026-12-09-01-scope-0.7-and-lab-requests.md)).
- **0.7 → 0.8,** in this order (the maintainer, 2026-12-27, [decision 2026-12-27-02](decisions/2026-12-27-02-cost-last-changes.md)):
  (1) equipment sizing and cost, process costing (proposal 0032); (2) the electrolyte model and the reactions of ions
  (proposal 0035) and heat integration with new heat-exchanger development (proposal 0031), at the same time; (3) the
  electrochemical cell (proposal 0036, not accepted yet: it waits for the maintainer); (4) the P&ID trial (proposal 0034). **Before the release CHEPTA-Lab simulates four more plants** from its list of 20
  (the maintainer, 2026-12-30), to test the new parts and the old ones. The maintainer decides the release.
- **0.7.1,** a repair of boiling recycles, comes from its own branch, which starts at 0.7.0
  ([decision 2026-12-30-07](decisions/2026-12-30-07-version-0.7.1.md)).
- What each step holds: [ROADMAP.md](../ROADMAP.md), section "The next gate".
- Version numbers are not copied here: the version on `main` is in [package.json](../package.json), the published
  ones are the [GitHub releases](https://github.com/FaireDose/CHEPTA/releases) and npm.

## The release replay

`npm run replay` (script `scripts/replay.mjs`; decision [2026-12-03-01](decisions/2026-12-03-01-release-replay.md)) is a
step of release prep, **not** part of `npm test`. Run it (1) when the release candidate is on `main` and before the
version is tagged, and (2) again before a release is handed to CHEPTA-Lab, so that what Lab would find is found here
first. It replays a small list of public requests of this repository through the ordinary command line
(`chepta request ... --summary`, and `chepta section ... --verify`), each with a time limit, and takes about 4 minutes.
It is for the problems that single tests miss: a unit that fails inside a recycle plant, or two changes that each pass
and fail together.

- **Cases:** a limiting case with an analytic answer (recycle of a splitter), the Cavett problem against the independent
  reference and VMGSim, an expected refusal (strict range mode), a unit (a P-H flash on PR), a column (PR + MHV1, Lab's
  methanol column), a section cut from a saved plant with `--verify`, and Lab's closed CO2-to-methanol plant (PR, five
  tears). `npm run replay -- --list` names them; `--only NAME` runs one. Each case says what it checks.
- **How to read it:** the table has one row per case: outcome, time, the key number against its expected value and
  tolerance (✓ or ✗), whether the material and energy balances are closed, and the counts of warnings and of records
  used outside their ranges (extrapolations; their messages are in `replay.json`). The first line gives the engine's
  commit and whether the tree had local changes: a replay of a tree with local changes is not a replay of the commit.
  **A case that fails with the default (accelerated) method is run again with direct substitution as the control**
  and the table shows both: the control ok means the accelerated step is the problem, the control also failing means
  the model or a block is. The cheap recycle cases are always run both ways and must agree.
- **Exit code:** 0 when every case passes its check; 1 otherwise. A failure blocks the release until it is explained in
  a decision file.
- **Archive:** `--out DIR` (default `replay/<UTC time>/`, git-ignored) holds the requests as run, the full results, the
  summaries, `replay.json` (commit, tolerances, extrapolations, per-run input hashes) and `replay.md`. Keep the folder
  with the release notes. `--compare DIR` lists the differences from an earlier replay: outcome, key numbers, balances,
  warning and extrapolation counts, a case more than 1.5 times slower, a changed request.
- **Adding a case:** only a public request that is in this repository (never a CHEPTA-Lab file that is not copied here
  under its README), with an expected outcome, a key number from an independent source (a reference, a published value,
  an analytic result, or the specification itself) and a tolerance set before the run.

## The state of an item: four separate states

Say which of these an item has reached, each with its evidence; one does not imply the next.

| State | Means | Evidence |
|---|---|---|
| Proposal accepted | the maintainer accepted the proposal (only for items that need one) | the proposal's status and its decision file |
| Merged | the pull request is merged into `main` (not into another branch) | the merge commit on `main` |
| Released | a published version contains it | the GitHub release and its tag |
| Verified by Lab | CHEPTA-Lab ran its case on that released version and it passed | Lab's case table |

## Where things live

- [DECISIONS.md](DECISIONS.md): the open items and the standing rules.
- [decisions/](decisions/): one dated file per decision or pull request.
- [proposals/](../proposals/README.md): proposals and their status.
- The coordinators' logs: the outgoing coordinator's, to 2026-12-08, is `docs/HANDOVER.md` and its plan on branch
  `claude/trusting-euler-2prvu8` (not merged; keep it while the incoming work depends on it).
- Lab's state: its latest turn handoff (Turn 1:
  [reports/lab-turn1-handoff.md](https://github.com/FaireDose/CHEPTA-Lab/blob/7d567ac/reports/lab-turn1-handoff.md)),
  which is authoritative for Lab.
- Plant status: CHEPTA-Lab's case table,
  [CANDIDATE_PROCESSES.md](https://github.com/FaireDose/CHEPTA-Lab/blob/main/docs/CANDIDATE_PROCESSES.md).
- Documents a person must download by hand: [missing-properties/TO_DOWNLOAD.md](missing-properties/TO_DOWNLOAD.md).

## Talking to the maintainer

The maintainer is a chemical engineer, not a programmer. Plain language, short messages, tables; "they", never a
guessed pronoun. Each message: what is ready to merge, what to check against a source, what to decide (with a
recommendation for each), and nothing else. Decisions reach workers through the coordinator.
