# 2026-12-23-03: the cost plan redone (proposal 0032), and ideas for a P&ID (proposal 0034)

Branch `claude/proposal-cost-estimation`, pull request #291. Proposals and evidence only; no engine code.

## What was asked

The maintainer, 2026-12-23: redo the cost proposal and look deeper for prices; ±30 % with Lang factors is enough if the
prices of the main equipment are very good; add heat integration and ideas for a P&ID; see what is useful in OpenPnID and
Scott Duncan's projects. "Most important are the cost estimations."

## What was done

- Deeper search: `validation/data/searches/2026-12-23-cost-prices-deeper.json`.
- Proposal 0032 rewritten. It needs a new acceptance; the version of 2026-12-04 is in the file's git history.
- Proposal 0034 (P&ID) as ideas. Heat integration stays as accepted in 0031; 0032 gives the order of the work.
- `validation/python/cost_routes_check.py` recomputes the evidence tables of 0032 from the stored values.

## Findings

- One factor (3.35) reproduces 87 of 92 published plant costs within ±30 % when the equipment cost is known; 4.74
  reproduces 33. Same plants, one site: a new plant will do worse.
- Vessels, tanks and pumps: independent prices agree within about ±30 % in 2025 money.
- Exchangers, tray columns, compressors: too few real prices.
- **Correction to 2026-12-03-04:** the DOE/NETL 1998 tables are ICARUS (Aspen) output, by the report's own pages 1-2.
  They were accepted as a fallback beside a rule that excludes Aspen outputs.

## What the person must check

- The values in the search record, above all the 92 plants and the EPA prices (read once, by script).
- That the 92 plants are independent projects. The paper does not say how the costs were allocated between plants on one
  site.

## To decide

The six decisions at the end of 0032 and the two at the end of 0034.
