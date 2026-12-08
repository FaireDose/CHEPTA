# CHEPTA | Final execution plan for 0.7, the shared skill, and decision notes

**8 December 2026 · Engine repository · From the outgoing CHEPTA coordinator (session_01FPbeWU4uw4v3pDoUjAjH7E) to
the maintainer and the incoming coordinator**

This is the deliverable your brief of 8 December asks for:

1. the final CHEPTA execution plan, with the handover;
2. the complete text of `ai/skills/developing-process-options/SKILL.md`, ready to commit;
3. a short note on my most consequential decisions, including where I disagree with the proposal.

**How it was made.**

- **Sources:** `main` at `53769a5` (the `v0.6.4` tag), its decision files and tests, my log, and my retrospective of
  the same date (`reports/CHEPTA-0.6-to-0.7-retrospective.md` on my log branch).
- **Saved engine case for the review:** M8, the two-liquid refusal that stopped Lab's methanol plant at compressor CP3
  ([decision 2026-12-01-03](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/decisions/2026-12-01-03-mhv1-flash-m7-m8.md)).
  Supporting cases: R19 ("column 15") and the timing of the design-specification run.
- **Hold:** dispatch is still on hold. No worker was started, woken or asked, and the Lab coordinator was not
  contacted. Nothing was run, merged or released. The only repository change is this file on my log branch.

---

## Part 1. Final CHEPTA execution plan

### 1.1 Handover: where everything is

**Revision and release**

| Item | State | Link |
|---|---|---|
| Engine revision | `main` = `53769a5` (merge of the 0.6.4 version PR) | [tree](https://github.com/FaireDose/CHEPTA/tree/53769a5) |
| Published release | `v0.6.4`, 2026-12-04 09:09 UTC; npm `chepta@0.6.4` | [release](https://github.com/FaireDose/CHEPTA/releases/tag/v0.6.4) |
| Open review | PR 291, proposal 0032 (cost estimation). Accepted on 12-04 except decision 2 (deferred); kept open by you. Its title still says "for 0.7"; it moves to 0.8 (1.2). | [PR 291](https://github.com/FaireDose/CHEPTA/pull/291) |
| Other open CHEPTA PRs | none | |
| Lab side (not ours; last known on 12-04) | Lab PR 43 (0.6.4 replay table) under AI review; a Lab worker on the butyl acetate plant | [Lab replay at 76be47f](https://github.com/FaireDose/CHEPTA-Lab/blob/76be47f/reports/replay-chepta-0.6.4.md) |

**Branches on `origin`.** All except PR 291's are merged or stale. Deleting branches is your action.

| Branch | State | Recommendation |
|---|---|---|
| `claude/proposal-cost-estimation` | PR 291, open | keep |
| `claude/trusting-euler-2prvu8` | the outgoing coordinator's log (`docs/HANDOVER.md` there, this file, the retrospective); never merged | keep until the incoming coordinator has read it, then archive |
| `claude/butyl-acetate-pairs`, `claude/column-mhv1-trial-range`, `claude/eos-three-phase-flash`, `claude/proposal-heat-integration`, `claude/recycle-step-nonnegative`, `claude/release-replay`, `claude/strict-start-tip`, `claude/teg-eo-water`, `claude/version-0.6.4`, `claude/water-bdo-wilson`, `claude/workbench-catch-up` | merged (PRs 281-293) | delete |
| `version-0.6.3` | never opened as a PR; decision 2026-12-04-02 says delete | delete |
| `version-0.6.2` | released | delete or keep as history (your choice) |

**The actual worker entry points**, in the order a worker meets them:

| Order | File | Who reads it | What it routes |
|---|---|---|---|
| 1 | [CLAUDE.md](https://github.com/FaireDose/CHEPTA/blob/53769a5/CLAUDE.md) | Claude Code sessions | loads AGENTS.md; routing paragraph to DATA_RULES, METHOD_SELECTION, UI_GUIDE; points to HANDOVER |
| 2 | [AGENTS.md](https://github.com/FaireDose/CHEPTA/blob/53769a5/AGENTS.md) | every agent (Codex, Copilot, Cursor read only this) | rules, kinds of contribution, "Working in the repository" |
| 3 | [docs/HANDOVER.md](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/HANDOVER.md) | coordinators and workers | working rules, **"Starting a worker" (the brief template)**, release gate, replay, four states |
| 4 | [DATA_RULES.md](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/DATA_RULES.md), [METHOD_SELECTION.md](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/METHOD_SELECTION.md), [UI_GUIDE.md](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/UI_GUIDE.md) | by task | the task guides |
| secondary | [ai/skills/chepta-contributor](https://github.com/FaireDose/CHEPTA/blob/53769a5/ai/skills/chepta-contributor/SKILL.md), [ai/README.md](https://github.com/FaireDose/CHEPTA/blob/53769a5/ai/README.md), [marketplace.json](https://github.com/FaireDose/CHEPTA/blob/53769a5/.claude-plugin/marketplace.json), the website zips | chat assistants and plugin users | contributor download |

A skill that is linked only from `ai/skills` or the download never reaches an ordinary engine worker. It must be
linked from rows 1-4. Packaging checks:

- `marketplace.json` lists only `chepta` and `chepta-contributor`;
- `pages.yml` zips only those two;
- `publish.yml` attaches every `ai/skills/*` folder to a release automatically.

**Decisions already taken (do not reopen):**

- **Methanol plant:** the PR + MHV1 result is accepted for the paper comparison (your brief). The paper's 18.5 % CO2
  in the separator liquid is not physical
  ([decision 2026-11-20-01](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/decisions/2026-11-20-01-co2-methanol-water.md)).
- **Two liquids with an equation of state:** proposal 0030 is accepted and built, with liquid 1, liquid 2 and vapour
  ([decision 2026-12-02-06](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/decisions/2026-12-02-06-eos-three-phase-flash.md)).
  Two liquids on equation-of-state column stages: later.
- **0.6.4 solver changes:**
  - the accelerated recycle step is kept non-negative;
  - a column start refused as out of range is a failed start;
  - strict mode keeps refusing at a start, with a tip;
  - no switch for the exchanger duty predictor, which is on by default;
  - no control for the design specifications' solve limits.
- **Data exceptions:** water + 1,4-butanediol uses constant Wilson, NRTL and UNIQUAC sets fitted to Seo 2024, as the
  default with a quality warning; the temperature-dependent Wilson set was rejected because its excess enthalpy is
  about 21.5 kJ/mol off. Water + TEG is fitted with Mostafazadeh 2009 left out.
- **The speed target of 0.6.3 is met:** ROADMAP "The next gate", item 2.
- **Your brief of 8 December:**
  - the three skills are built **before 0.7**;
  - proposals 0031 (heat integration) and 0032 (costing) go to **0.8**;
  - the 0.7 comparisons use the existing stream, duty and power calculations;
  - Lab owns the four plant dispositions and one comparable fifth case;
  - you decide 0.7 after those results and the skills.

### 1.2 First architecture decision: record the new order

**One documentation PR (Sonnet)**, with these changes:

| File | Change |
|---|---|
| `ROADMAP.md`, "The next gate" | Items 5-6 become: "5. **Skills before 0.7**: `fitting-model-parameters`, `building-a-process-simulator`, `developing-process-options`, used on the remaining cases and the fifth case. 6. **0.7.0** after Lab's four plant dispositions, the fifth case and the skills; the maintainer decides." Move the other items of the old item 6 to a list "Separate items, each decided on its own" (below). |
| `ROADMAP.md`, "v0.7 – Cost engineering" | Rename to "v0.7 – Four plants verified and skills". Move "Equipment sizing and cost" and "Operating cost and cost of production" to v0.8 with proposals 0031 and 0032. Keep MHV1 (built) under v0.7. |
| `ROADMAP.md`, "v0.8" | Add "Heat integration (proposal 0031, accepted; PR 290 merged the proposal)" and "Process costing (proposal 0032, PR 291)". v0.8's agentic items stay. |
| `docs/decisions/2026-12-DD-NN-skills-before-0.7.md` (new; name checked unused on `origin`) | Your 8 December order, quoted; what moved; what did not. |
| `docs/DECISIONS.md`, open items | Split "After Lab's 4 plants: skills and manual" into the separate items below, each with its own recommendation and criterion. Retitle the 0031/0032 items "for 0.8". |
| `docs/HANDOVER.md`, "The release gate" | Replace the 0.7.0 line with the new order and a link to the new decision file. |

**Separate items.** Each keeps its own identity, recommendation and affected criterion.

| Item | Recommendation | Criterion it affects |
|---|---|---|
| Public user manual (first run, flowsheet, warnings and failed solves, own data, save and share) | after the skills; before 0.7 only if you want 0.7 to be the public release | users without an assistant |
| Browser test of the workbench on a large plant (time, cancel, retry) | do it **with the W1 fix**: W1 makes it fail today | workbench usable for plant-sized solves |
| Property-value cache | after 0.7; measure hit rate and memory first, as decided | solve time only |
| Two guidance cards ("find the exact missing measurement", "explain what an update changes in engineering units") | **fold into** the fitting and simulator skills; no separate cards (one home per method) | discoverability |
| Lab's side (its skills, knowledge rules, reading queue) | Lab's phase, Lab's coordinator | not CHEPTA's |
| A faster solve target | set the number only when a plant or user names a time that matters | none today |

### 1.3 Build sequence (CHEPTA phase, at most two workers, none until you restart dispatch)

Each step is one worker and one PR from `main`. No stacked PRs. The brief names its guide (HANDOVER rule 8).

| Step | PR | Model | Content | Done when |
|---|---|---|---|---|
| 0 | Order record (1.2) | Sonnet | documentation only | merged; the roadmap, decision file and HANDOVER say the same thing |
| 1 | `ai/skills/fitting-model-parameters/SKILL.md` | Opus | as your table, plus the card "find the exact missing measurement" folded in. Worked cases from the repository: water + 1,4-butanediol (kept with a limit: the constant sets; rejected: the temperature-dependent set, 21.5 kJ/mol off in excess enthalpy, [decision 2026-12-04-01](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/decisions/2026-12-04-01-water-bdo-wilson.md)); acid + n-butanol (no open data, estimate kept, association named: [decision 2026-12-03-02](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/decisions/2026-12-03-02-butyl-acetate-pairs.md)); a tie line at one temperature against evidence near the boiling point | linked from DATA_RULES.md (top), METHOD_SELECTION.md, CLAUDE.md's routing paragraph, AGENTS.md "Working in the repository" and the HANDOVER brief template |
| 2 | `ai/skills/building-a-process-simulator/SKILL.md` | Opus | as your table, plus the card "explain what an update changes in engineering units" folded in. Worked cases: M7 (P-H flash), M8 and proposal 0030 (three phases), R19 and M9 (column specification, alternative independent specification). Total versus phase-specific distillate defined at the interface. Each case names its test and operating range. | linked from AGENTS.md "Working in the repository", CLAUDE.md, the HANDOVER brief template and METHOD_SELECTION.md. Any behaviour change: the reduced example run on the combined candidate revision |
| 3 | `ai/skills/developing-process-options/SKILL.md` | Opus (or Sonnet: the text is final, Part 2) | commit Part 2 unchanged. Link it from AGENTS.md, CLAUDE.md, the HANDOVER brief template and the two technical skills. Add all three skills to `marketplace.json`, `pages.yml` and `ai/README.md`. Point `chepta-contributor` to them. | a fresh worker that reads only AGENTS.md and CLAUDE.md can reach it; you get the stable path and revision for Lab's skill index |
| 4 | Retention table (1.4) | Sonnet | each row gets its permanent link, version, what a worker should do and its limit. Transcript-only knowledge moves into the skill or guide. | every row links a rule or test on `main` |

Steps 1 and 2 can run in parallel (two workers). Steps 3 and 4 follow. When you have merged step 4, the CHEPTA
phase ends and Lab's phase starts: the four dispositions, then the fifth case, with the skills on the path. Any
request from Lab comes through you as one public reduced example. It names:

- the case;
- the operation, in plain language;
- the block or stream;
- the engine revision;
- the expected physical result and the actual result;
- the decision sought.

Held-out plant inputs stay in Lab.

**Who checks what.** The maintainer merges. A worker's PR is checked against its "Done when" by a file and link
review. Computing time only for a changed implementation, a specific unsupported claim or a new engineering question.

### 1.4 Retained improvements (reconciled table)

Links are to `53769a5`. "State" uses HANDOVER's four states.

| What the four plants contributed | Rule or test | Version | What a worker should do | Limit | Home | State |
|---|---|---|---|---|---|---|
| Mixed-gas P-H flash failing in mixers, valves and exchangers (M7) | [mhv1-flash-m7-m8.test.js](https://github.com/FaireDose/CHEPTA/blob/53769a5/test/mhv1-flash-m7-m8.test.js), [decision](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/decisions/2026-12-01-03-mhv1-flash-m7-m8.md) | 0.6.4 | when a gE rule fails far below its parameters' range, look first for an out-of-range start, not a wrong model | MHV1's NRTL parameters (CO2 + water, 273-398 K); outside them, `OUT_OF_RANGE` | simulator skill | merged, released; Lab: 6 of 6 single units pass on 0.6.4 |
| Unexpected second liquid in compressed gas (M8; proposal 0030) | same test; [eos-three-phase.test.js](https://github.com/FaireDose/CHEPTA/blob/53769a5/test/eos-three-phase.test.js), [validation/data/eos/king1992_…](https://github.com/FaireDose/CHEPTA/blob/53769a5/validation/data/eos/king1992_carbon-dioxide_water_lle_298K.json) | 0.6.4 | check a split three ways: an independent reference, measured data, and whether the plant's operation needs that state | PR + MHV1 gives about 20 % less water in liquid CO2 than measured (recorded, not tuned) | options skill (worked case), simulator skill | merged, released; Lab: resolved in its high-pressure test |
| Three-phase flash failing at scattered points (L1) | none in CHEPTA; Lab's grid | open | for a phase capability, define a grid over the user's range before it is called done | 28/96 (SRK), 32/96 (PR) grid points fail in Lab's sweep | simulator skill (envelope), options skill | open, on hold; your decision |
| Column ratio and recovery specifications that timed out (M9) | [columns-specs-m9.test.js](https://github.com/FaireDose/CHEPTA/blob/53769a5/test/columns-specs-m9.test.js), [decision](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/decisions/2026-12-01-04-column-specs-m9.md) | 0.6.4 | a time-out returns the closest column (`error.details.best`); report it with its residual | the 1.5e-4 bottoms ratio takes 398 s; the logarithm-of-impurity step is later | simulator skill | merged, released; Lab: 6 isolated specifications solve |
| A specification the feed already exceeds (R19, "column 15") | [lab-requests-063.test.js](https://github.com/FaireDose/CHEPTA/blob/53769a5/test/lab-requests-063.test.js), [R19 input](https://github.com/FaireDose/CHEPTA/blob/53769a5/validation/data/columns/lab-requests-main-415da41/R19-column-purity-always-exceeded.request.json) | 0.6.3 | check reachability against the feed and a limiting case before any engine change | the message is right; a reached but tiny distillate takes minutes | options skill (step 1), simulator skill | merged, released |
| Physical reachability against solver status; an imposed stream that looks like success | [decision 2026-11-26-08](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/decisions/2026-11-26-08-column-design-specs.md) ("unreachable"), M9's `best` | 0.6.3-0.6.4 | say what was prescribed, which outlet was predicted, and the nearest valid solution | | simulator skill, METHOD_SELECTION | merged, released |
| Declaring a plant faster on recycles that had not moved | [decision 2026-11-26-08](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/decisions/2026-11-26-08-column-design-specs.md); ROADMAP "The next gate" item 2 (fixed-feed re-run within 1.8e-6) | 0.6.3 | compare like-for-like starts; check a product, a recycle, a duty and the residuals; report warm or cold start, machine and limits | fixed-feed evidence only for the ethanol case | options skill (step 3), simulator skill | merged, released; Lab: same answer, 122 s on 0.6.4 |
| Accelerated recycle step driving flows negative (CP1) | [flowsheet-step-bound.test.js](https://github.com/FaireDose/CHEPTA/blob/53769a5/test/flowsheet-step-bound.test.js), [decision](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/decisions/2026-12-02-03-recycle-step-nonnegative.md) | 0.6.4 | when a block fails on an accelerated guess, rerun with direct substitution as the control | τ = 0.99 and the trace threshold are still "to decide" (recommended: keep) | simulator skill | merged, released; Lab: methanol plant converges (51 iterations) |
| Two changes that pass alone and fail together (M9 and #279) | [release replay](https://github.com/FaireDose/CHEPTA/blob/53769a5/docs/decisions/2026-12-03-01-release-replay.md), `npm run replay` | 0.6.4 | test ready PRs as a stack in merge order; replay before tagging | seven public cases | HANDOVER (already) | merged, released |
| Browser solves cut off at 60 s (W1) | none | open | treat as an interface issue | blocks a large plant in the workbench | release recommendation (1.6) | open, on hold |

### 1.5 Open questions: recommendation and the consequence of deferring

| # | Question (whose) | Recommendation | If deferred |
|---|---|---|---|
| 1 | **Pass criterion for each plant** (yours, with Lab): streams compared, tolerance, method, pinned version, how to treat a paper value that is not physical | write it before Lab's dispositions; the methanol 18.5 % CO2 is the test case | Lab's dispositions cannot be judged the same way; the 0.7 decision has no common basis (retrospective I1) |
| 2 | L1 priority (yours; asked 12-04) | after the skills, and only if Lab names an affected unit; accept it on a grid sweep, not on points | users of PR/SRK near a three-phase boundary may meet failures at some points; no agreed plant criterion is known to depend on it |
| 3 | W1 priority (yours; asked 12-04) | fix before the manual and the browser test; small interface change | large plants cannot be solved in the workbench; the CLI is unaffected, so Lab's comparisons are not blocked |
| 4 | Liquid order with an equation of state (PR 286: liquid 1 the lighter) | keep | nothing breaks; the convention stays provisional |
| 5 | Replay case list; a failed replay blocks a release | keep the list; yes | the gate stays advisory |
| 6 | τ = 0.99 and the trace threshold | keep both | none |
| 7 | 398 s for the 1.5e-4 ratio | accept; the logarithm-of-impurity step later | none for 0.7 |
| 8 | Person checks (AGENTS rule 4): King 1992 rows, PR 278's citation, PR 268's N2 rows, PR 284's TEG and EO values, Seo 2024 rows | yours, before 0.7 | those records stay unchecked by a person |
| 9 | PR 291 (proposal 0032) | keep open, retitle "for 0.8", no build before 0.7 | none; the title stays misleading |
| 10 | `chepta section` as an MCP tool | after 0.7 | none |
| 11 | Branch clean-up (1.1) | delete the merged branches and `version-0.6.3` | clutter only |

### 1.6 Release recommendation

**No engine release before the skills.** On my records, no engine issue prevents an agreed plant criterion: the four
plants run through the command line, where W1 does not apply. L1 has no named plant use.

- If Lab names a use for L1 during its phase, that use becomes a 0.6.5 item, accepted on a grid sweep.
- W1 goes into the next engine release together with the browser test, so the manual can show a plant solve.

**Engineering consequence:** 0.7 is decided on Lab's four dispositions and the fifth case, against criteria written
in advance. It is not decided on the number of capability requests closed.

---

## Part 2. `ai/skills/developing-process-options/SKILL.md` (final text, ready to commit)

````markdown
---
name: developing-process-options
description: Decide between genuinely different process or simulator options and write a short specification, for CHEPTA engine and CHEPTA-Lab plant work. Use when a fix has moved a failure without changing its kind, when candidate changes look alike, when a target may be unreachable, or when the requirement (a product, a plant specification, a simulator capability) is unclear. A reduced failure with one plausible cause goes to building-a-process-simulator; a fit goes to fitting-model-parameters.
---

# Developing process options and writing a specification

Read [AGENTS.md](../../../AGENTS.md) first; it overrides this skill. Numbers come only from sources opened or
libraries run in this session (rule 2), and validation data and tests are never changed to make an option pass
(rule 6).

## When to use it

Use it when one of these holds:

- a fix moved the failure but not its kind: the same plant or block fails again for the same kind of reason (the
  next adjustment of the same number will not tell you anything new);
- two or more candidate changes are on the table, and you cannot say which result would make you drop one;
- a request names a target but not who needs it, or what observation would settle it;
- the target may be beyond what the feed and the equipment allow;
- the answer would change a flowsheet, a product or the public interface.

Do not use it for:

- a failure with one plausible cause: reduce it and fix it
  ([building-a-process-simulator](../building-a-process-simulator/SKILL.md));
- a parameter fit ([fitting-model-parameters](../fitting-model-parameters/SKILL.md));
- a chain of **different** defects, each fixed and each moving the stop further along. That is progress. Lab's
  methanol plant on PR + MHV1 stopped at MIXER1, then CP3, then CP1, and then converged
  ([decisions 2026-12-01-03](../../../docs/decisions/2026-12-01-03-mhv1-flash-m7-m8.md) and
  [2026-12-02-03](../../../docs/decisions/2026-12-02-03-recycle-step-nonnegative.md)). Only the CP3 stop needed this
  skill.

## 1. Check that the target is reachable, then write the requirement

**Reachability first.** It is the cheapest check, so do it before any change to the engine or the flowsheet. Compare
the target with:

- the feed: a product cannot be less pure than its feed in the component it keeps, and cannot carry more of a
  component than enters or is formed;
- a limiting case: total reflux, all of one component sent to one product, the measured phase behaviour.

If the target lies outside these limits, the answer is a new specification, not an option study.

*Case: R19, "column 15".*

- **Request:** Lab asked for 99.99 mass % water in the bottoms of an 18-stage column whose feed was already
  0.99996 water.
- **What happened:** the engine refused with advice to add reflux and stages, the opposite of what helps.
- **Fix:** the engine now says the specification is exceeded, not out of reach, and advises a purer specification, a
  smaller reflux, fewer stages or a flow specification.
- **Lesson:** the plant needed a different specification (a stage temperature, a ratio, a recovery), not engine work.
- **Records:** input `validation/data/columns/lab-requests-main-415da41/R19-column-purity-always-exceeded.request.json`;
  test `test/lab-requests-063.test.js`;
  [decision 2026-11-20-03](../../../docs/decisions/2026-11-20-03-lab-requests-17-19.md).

**Then the requirement.** Say who needs to decide what.

- **For a product:**
  - use and grade;
  - impurity limits and their test method;
  - flow and acceptable loss.

  Write "not stated in the source" where the paper does not give a value. Never fill one in from memory.
- **For a simulator capability:**
  - the caller (which block, which flash inside it);
  - the supported inputs and the operating range;
  - the expected output;
  - what the user sees when it fails.

Label each statement as either the source's requirement or your design assumption. Before any run, write down the
observable that would settle the decision, with its unit and tolerance.

## 2. Generate genuinely different options

- **The baseline:** the current design, run unchanged, is the control.
- **At least two options that differ in mechanism, not in the value of one number.** If both options would be "fixed"
  by changing the same number (reflux, a tolerance, an iteration limit, a start value), they are one option.
- **For an engine failure, test three explanations separately.** They are not exclusive: two can be true at once.
  1. *The start or the search.* The engine looked in the wrong place.
  2. *The physical description.* The data or the method predict this state.
  3. *The response at a state the engine does not support.* The engine needs a clear refusal now, and possibly a new
     capability later, by proposal.
- **Ways to find a different mechanism.** Use the one that fits the obstacle; one worker does this, in sequence.
  - **Inversion.** Reverse an assumption and ask when the reverse is physically viable. "This failing state is a
    numerical artefact" becomes "this state is real: does the method predict it, and does nature?"
  - **Concept fan** (Edward de Bono's method). Step back from the action to its purpose, then forward to other
    routes. "Raise reflux" steps back to "remove water at the required recovery", which opens other routes: change
    where the water enters, separate it in the column, or finish the product afterwards.
  - **Analogy.** Transfer one named mechanism from elsewhere (for example, inventory accounting for a recycle) and
    state where it breaks.

## 3. Choose the observation, then write a short specification

**The observation.**

- For each option, write what it predicts on the same observable.
- Choose the cheapest observation on which the predictions differ. One observation rarely separates three
  explanations, so plan one per explanation.
- Write in advance what you will do for each outcome, including an inconclusive one.

**Compare on the same basis.**

- Physics, supporting measurements, product recovery at equal saleable production, utilities and equipment.
- Times only from like-for-like starts. State warm or cold start, machine and limits, and check a product, a recycle,
  a duty and the residuals. A design-specification run looked faster partly because some of its solves read recycles
  that had not moved. A re-run with the feed fixed at the value found settled it: the streams agreed within 1.8e-6 of
  their flow ([decision 2026-11-26-08](../../../docs/decisions/2026-11-26-08-column-design-specs.md); ROADMAP.md,
  "The next gate", item 2).

**The specification.** Name:

- the capability;
- its inputs;
- the operating envelope, as a range, not a point;
- the constraints and the exclusions;
- the success signal.

**The envelope is a grid.** A phase capability checked at five points can still fail at about a third of the points
of a user's grid: Lab's sweep of the three-phase flash on 0.6.4 failed at 28 of 96 points with SRK and 32 of 96 with
PR ([Lab's record](https://github.com/FaireDose/CHEPTA-Lab/blob/76be47f/reports/replay-chepta-0.6.4/CAPABILITY_REQUESTS.md)).
Name the grid before you call the capability done.

**Two examples, and run both.**

- Write one example that should succeed and one that should stop, with the message the user sees in each case.
- Run both, and run the existing refusal tests too. In M8, a first version of the fix that returned more splits made a
  test that expects a clear refusal (`test/columns-vll.test.js`, PHASE_SPLIT) fail with NO_CONVERGENCE. It was
  narrowed to the message only.

## 4. Return a decision paragraph

> We recommend ___ for this use because ___. The evidence is ___. The remaining uncertainty could change ___. The
> next justified action is ___.

**Keep these claims apart:**

- numerical convergence;
- agreement with measurements;
- meeting a commercial specification;
- the maintainer's approval.

For an engine item, also keep its four states apart: proposal accepted, merged, released and verified by Lab
([HANDOVER.md](../../../docs/HANDOVER.md)).

**Where it goes.**

- **A changed flowsheet** is a design variant with its own record in CHEPTA-Lab's case. It is never a silent change to
  the paper's plant.
- **An engine decision** goes in a new file of `docs/decisions/`.
- **A new model, algorithm, interface or format** needs a proposal first
  ([proposals/0000-template.md](../../../proposals/0000-template.md)).
- **A request from a plant to the engine** is one public reduced example. It names:
  - the case;
  - the operation, in plain language;
  - the block or stream;
  - the engine revision;
  - the expected physical result and the actual result;
  - the decision sought.

  Held-out plant inputs stay in CHEPTA-Lab.

**Stop rules.**

- No third adjustment of the same kind before steps 1-3 are written.
- If no affordable observation separates the options, say so and hold. The decision is the maintainer's, with the
  measurement that would decide, named exactly.

## Worked case (engine): M8, a second liquid in a compressor's path

Lab's methanol plant (Campos et al. 2022) on PR + MHV1 stopped at compressor CP3 with "may split into two liquids".
The flash was at 300 K and 7000 kPa; the inlet was a vapour at 318.15 K and 1698 kPa. Sources:
[decision 2026-12-01-03](../../../docs/decisions/2026-12-01-03-mhv1-flash-m7-m8.md); test
`test/mhv1-flash-m7-m8.test.js`; reference `validation/python/reference_mhv1_m8.py`; data
`validation/data/eos/king1992_carbon-dioxide_water_lle_298K.json`.

| Explanation | What it predicts | Cheapest observation | Result |
|---|---|---|---|
| The split is a numerical artefact | an independent tangent-plane test finds no negative distance | an independent Python reference (cubic + MHV1, thermo's NRTL, its own stability test) | the same distance, -0.6174, and the same two liquids to 1e-5: **rejected** |
| The method predicts a split that nature does not | measured CO2 + water at 25 °C shows one liquid at the feed's water content | King et al. 1992, read in the open report LBNL-50991, Appendix A | the feed's 0.439 % water exceeds the measured 0.300-0.309 % in liquid CO2, so nature splits too: **rejected** |
| The state is real, but the compressor never reaches it | the compressor's outlet lies elsewhere; 300 K is only where the search starts | the P-S flash to 7000 kPa, with the search stepping up from a two-liquid start | outlet 438.77 K, a vapour (PR with k_ij: 438.66 K): **accepted**. The stop was a search defect, fixed |
| The engine has no response at a real two-liquid state | a plain refusal hides what the method found | the refusal's text | the refusal now names both liquids; returning them came later, by proposal 0030 |

Two explanations were true at once: the split is real, and the plant stop was a search defect. One reduced flash at
300 K could not show that; three observations did. The fix changed the search, and it left the model and the data
alone.

## Worked case (design): a wet ester

This is an illustration with no CHEPTA record. Any numbers must come from sources.

The options for a wet ester product:

- reduce the water entering the column;
- change the existing column's separation;
- condition the product afterwards (a dryer).

A dryer needs a credible water loading, ester loss and regeneration basis. The comparison that can change the choice
is recovery and moisture at equal saleable production. "Add a dryer" without that comparison is an idea awaiting
evidence.
````

---

## Part 3. Notes on the most consequential decisions

### What I kept, changed or removed, and why

| Instruction in the draft | Decision | Case | Engineering reason |
|---|---|---|---|
| "Choose the cheapest observation on which the options predict different results" | **keep** | M8 | The independent tangent-plane distance (-0.6174 in both codes) was cheap and settled "artefact or not" at once. |
| "Write one example that should succeed, one that should stop, and what the user sees" | **keep, and require running it with the existing refusal tests** | M8 | The first fix turned `columns-vll`'s expected PHASE_SPLIT into NO_CONVERGENCE. A refusal example that is written but not run does not catch that. |
| Decision paragraph; convergence, measurement, specification and approval kept apart; a changed flowsheet is a design variant | **keep** | the methanol plant | Convergence on 0.6.4 is not agreement with the paper. The 18.5 % CO2 shows that the paper itself can be the wrong reference. |
| "Each predicts a different result on the reduced flash" (the engine counterpart) | **change** | M8 | The three explanations are not exclusive, and one reduced flash does not separate them. In M8 the split was real **and** the stop was a search defect. It took three observations: the reference, the measurement and the actual operation. |
| "Use when … repeated adjustments have stopped producing new information" | **change: make the trigger concrete, and exclude chains of different defects** | the methanol chain | Four stops in a row were four genuine, different defects, and the plant converged. An options study at each stop would have slowed real progress. |
| (missing) a reachability check before options | **add as step 1** | R19 | Column 15 asked for a purity its feed already exceeded. The feed and a limiting case show that in minutes. My retrospective found this pattern three times (failures reached the engine before anyone sorted them by cause). It is the most consequential change. |
| (missing) "genuinely different" defined | **add the one-number test** | the speed work | If one number "fixes" both options, they are one option. That is how the timing loop could look like progress. |
| "Name the operating envelope" | **change: a grid, named before "done"** | L1 | Five point checks passed, then 28/96 and 32/96 grid points failed. |
| Six-perspective review | **remove** | none supports it | For a single agent worker, it produces balanced-sounding text with no observation that tells the options apart. Step 3 already makes the comparison that matters. |
| Inversion, concept fan, analogy | **keep, shortened; concept fan credited to de Bono** | M8 (the inversion "the state is real") | Each one produces a mechanism, not a parameter value. |
| Wet-ester dryer example | **keep, marked as an illustration** | none in CHEPTA | The logic is sound, but CHEPTA has no record of it. Your brief asks for worked examples from our own cases, so M8 is the main case. |

### Where I disagree with the proposal

1. **Skills before 0.7 are right, but they do not replace a pass criterion.** The gate still has no written
   criterion for each plant (open question 1). Without one, the skills improve how failures are sorted, but nobody
   can say whether a plant passed. My recommendation: you and Lab write the criteria before Lab's dispositions.
2. **The two pending cards should fold into the technical skills, not stand alone.** Your success test is "each
   working method has a discoverable home". Two cards plus two skills on the same topics would give it two homes.
3. **The skills must be linked from AGENTS.md and the HANDOVER brief template, not only from CLAUDE.md and the
   download.** Codex and Cursor read only AGENTS.md. Coordinators start workers from the HANDOVER template. Your
   table names "the ordinary developer task route", and on our files that route is those two pages.
4. **The release recommendation (1.6) is "no engine release before the skills".** Neither L1 nor W1 blocks an agreed
   plant criterion today, because the plants run through the command line. W1 does block the manual and the browser
   test, so it goes with them.

Dispatch remains on hold until you restart it.
