# The shared skill `developing-process-options`

**2026-12-09 · the CHEPTA engine coordinator, on the maintainer's brief of 2026-12-08.** Docs only.

## What was written

[ai/skills/developing-process-options/SKILL.md](../../ai/skills/developing-process-options/SKILL.md) is the one
canonical copy of the skill. CHEPTA and CHEPTA-Lab share it. Lab links it at a fixed CHEPTA commit and removes its
interim worker instruction in Turn 3.

- **The wording.** The five steps and the trigger use the maintainer's reconciled text of 2026-12-08. They are
  formatted as lists, and nothing of substance was changed.
- **The worked examples.** M8 (engine) and R19 (engine) carry the outgoing engine coordinator's links. Lab's ethyl
  acetate case is linked at Lab commit `7d567ac`. The numbers stay in the linked records.

## What was changed from the outgoing coordinator's draft, and why

| Draft | Now | Reason |
|---|---|---|
| "A product cannot be less pure than its feed in the component it keeps" (reachability check from the feed) | **replaced** by the maintainer's wording: a product can be richer or leaner than the feed in a component; feed composition alone establishes neither feasibility nor infeasibility; for a minimum specification already exceeded, ask whether the caller needs an inequality, an exact target, a recovery or an outlet flow | the maintainer's reconciled text; it covers R19 without a rule that is false in general (reaction, recovery) |
| A third adjustment of the same kind is forbidden before steps 1-3 are written | **dropped** | the maintainer's text sets the trigger ("tuning repeats without producing new information"). It also lets the worker stop and the coordinator park a target. |
| Six-perspective review | "multiple perspectives are optional when they reveal a missing constraint" | the maintainer's text |
| The M8 table of four explanations, with numbers | **shortened** to what each observation answered, with the numbers left in the linked decision and test | the brief: keep the numerical examples in the linked case material |
| The wet-ester dryer illustration (no record) | **replaced** by Lab's saved ethyl acetate example | the brief: a saved example, with a record |

## Not yet done

The skill is not yet reached from the worker route, the README map, the plugin manifest or the website zips. The
navigation pull request of Turn 2 adds those links, after the two technical skills exist. Until then, the skill names
the two technical skills by path, without links.
