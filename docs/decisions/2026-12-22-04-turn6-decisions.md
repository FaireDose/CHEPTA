# 2026-12-22-04: CHEPTA Turn 6, the maintainer's decisions

The engine turn after CHEPTA-Lab's Turn 5. It took Lab's one new request (CR-1) and the two problems found while fixing
it. Everything is on `main` at 73ed65a, after v0.6.4, not released.

| Pull request | What | Decision file |
|---|---|---|
| #312 | CR-1: a shortcut column with a partial condenser takes its distillate at the dew point | [2026-12-22-01](2026-12-22-01-shortcut-partial-condenser.md) |
| #313 | Shortcut column: the feed's dissolved gases left out of the state for q and the volatilities | [2026-12-22-02](2026-12-22-02-shortcut-feed-reference.md) |
| #314 | Rigorous column with more light gas; design specifications walked from a solved column | [2026-12-22-03](2026-12-22-03-rigorous-column-more-gas.md) |

## What the maintainer decided (2026-12-22)

- **#312:** merged, with the condenser's energy balance as the partial condenser's duty, and the refusal's code kept. The
  feed's reference state is fixed before 0.7 ("go with two and fix the feed problem").
- **#313:** merged, with the gas judged by its K-value (5 to 10) and a warning, not a refusal, above half gas in the
  distillate. The rigorous column's failures with more gas are fixed before Lab's turn ("merged ok with your
  proposals").
- **#314:** merged, with the gas start before the continuation, and the walk for design specifications.
- **Ethyl acetate counts for 0.7** (the maintainer, 2026-12-22). It is partial on CHEPTA-Lab's pass criteria: the plant closes
  and the product flow is +0.41 %, but the purity is 99.5607 against 99.90 mass %, the reactor's duty +12.3 % and column
  15's condenser +14.4 %. The cause is not proven; the unchecked candidate is the extraction equilibrium. The misses go into
  the release notes, and the extraction step is checked after 0.7.
- **The lessons go into the skills** (the maintainer asked): three worked cases in
  [building-a-process-simulator](../../ai/skills/building-a-process-simulator/SKILL.md).

The merges are the maintainer's acceptance of the recommendations each pull request and the coordinator's message listed.

## The plants for 0.7

From CHEPTA-Lab's `reports/lab-turn3/PASS_CRITERIA.md` at 477c4b9 and the decision above: methanol, ethylene glycol and
n-butyl acetate count as complete; ethyl acetate counts by the maintainer's release decision. The fifth case (benzene
from toluene, HDA) is rerun in Lab's next turn on 73ed65a. The final 0.7 decision comes after it.

## What a person still checks

- The quoted DWSIM lines and the energy balances of 2026-12-22-01 and -02. The coordinator found the condenser duty's lines
  in DWSIM's file as quoted (2026-12-22); an assistant does not count as a reviewer (AGENTS.md, rule 4).
- The stabiliser advice in [docs/models/columns.md](../models/columns.md).
