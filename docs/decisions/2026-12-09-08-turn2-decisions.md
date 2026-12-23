# The maintainer's decisions at the end of Turn 2, and the merge clean-up

**2026-12-09 · the CHEPTA engine coordinator, recording the maintainer's answer "ok with all decisions" to the
recommendations of Turn 2.** Docs only.

## Decided

| Item | Decision | Where it is recorded |
|---|---|---|
| Proposal 0033 (CHEPTA-Lab R2) | Accepted: option (b), the hypothetical liquid. Bounds 0.05 summed mole fraction and 1.2 T_c. No "predicted" Henry's-law records in `henry.json`. Lab's 195 °C cap is lifted. | [proposal 0033](../../proposals/0033-dilute-supercritical-solute.md), [decision 2026-12-09-02](2026-12-09-02-r2-dilute-supercritical.md) |
| R1 and R3 | The bubble or dew point is bracketed by the components present, rather than by a critical-temperature cap, as recommended. | [decision 2026-12-09-03](2026-12-09-03-column-searches-r1-r3.md) |
| The pass criteria | A written pass criterion for each of the four plants, before the fifth case. CHEPTA-Lab drafts it in Turn 3, the engine coordinator reviews the engine items (method, pin, solver states), and the maintainer approves it. The fifth case's own criterion stays private to Lab. | [decision 2026-12-09-01](2026-12-09-01-scope-0.7-and-lab-requests.md), section 6 |
| BA-CR3 (switch off the acetic acid vapour dimer) | Accepted in principle. To be built after 0.7, as a labelled reproduction option whose warning names the pair-consistency limit. | decision 2026-12-09-01, section 4 |
| BA-CR2 (acetic acid + 1-butanol) | A data task, in CHEPTA's next turn: fit to Grob 2004 (doi 10.31224/6546, CC BY), Table D.11, with Golikova 2023's excess enthalpies as the independent check. The treatment of near-binary points that carry reaction products is to be stated in the task's decision. Haase and Lorenz 1985 goes on TO_DOWNLOAD.md. | [decision 2026-12-09-05](2026-12-09-05-fitting-skill.md) |
| The skills | Accepted as written: fitting, simulator and the shared options skill. The two guidance cards are folded into the skills. | decisions 2026-12-09-04, -05, -06 |
| W1 and the 0.7 workbench scope | The browser test and the user manual go with the W1 fix. They enter 0.7 only if 0.7 is to be the public release. | ROADMAP.md, "The next gate", item 7 |

## The merge clean-up

The pull requests of Turn 2 were merged on 2026-12-09 (#294-#300). Where the merges conflicted, both versions were
kept. That left these duplicates on `main` (f2c108e), which this pull request removes. In each case the newer,
intended version is kept:

| File | What was duplicated | Kept |
|---|---|---|
| `ai/skills/building-a-process-simulator/SKILL.md` | the "Not for" lines and the retention table's source line: an unlinked copy next to the linked one | the linked version |
| `ai/skills/developing-process-options/SKILL.md` | the "routine fit" and "diagnosed defect" bullets: an unlinked copy next to the linked one | the linked version |
| `docs/HANDOVER.md` | a line of the "Starting a worker" template, once with the skills and the map and once without | the version with the skills and the map |
| `proposals/README.md` | the 0031 row, once "for release 0.7" and once "moved to 0.8" | the 0.8 row |
| `docs/DECISIONS.md` | the item "Release 0.6.4": an outdated copy ("to do: merge, publish") next to the current one ("released") | the current one |

**No code was affected.** `src/`, `test/`, `validation/`, `bin/` and `scripts/` on `main` are identical to the tested
candidate `f0403bc` that CHEPTA-Lab runs.
