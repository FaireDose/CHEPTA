# Work in progress: remove this folder before the pull request

The choice "Germany" builds on pull request 358 (income tax and building time), which is not merged yet. Pull requests are not stacked here, so its code waits in a patch.
Tried on 2026-12-29 with 358 at 6461aaaa: it applies, and the result is the tested state.

1. `git merge origin/main`, once 358 is in it. Four files conflict (operating.js, cost-running.js, check-cost-screen.mjs, sources.json); before the merge is committed, `python3 wip/resolve.py` keeps both sides.
2. `git apply --3way wip/germany-after-358.patch`, then `git rm -r wip`.
3. `python3 validation/python/country_costs.py`, `npm test`, `npm run build`, `node scripts/check-cost-screen.mjs`.
