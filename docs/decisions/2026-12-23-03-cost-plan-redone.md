# 2026-12-23-03: the cost plan redone (proposal 0032), and ideas for a P&ID (proposal 0034)

Branch `claude/proposal-cost-estimation`, pull request #291. Proposals and evidence only; no engine code.

## What was asked

The maintainer, 2026-12-23: redo the cost proposal and look deeper for prices; ±30 % with Lang factors is enough if the
prices of the main equipment are very good; add heat integration and ideas for a P&ID; see what is useful in OpenPnID and
Scott Duncan's projects. "Most important are the cost estimations."

## What was done

- Deeper search: `validation/data/searches/2026-12-23-cost-prices-deeper.json`.
- Proposal 0032 rewritten; the version of 2026-12-04 is in the file's git history.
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

## The maintainer's answers, 2026-12-23

Verbatim: "For cost. The 1998 can be indicative but only as comparison. For 3 I want Lange factors for each type of
equipment or type of phase like liquid-vapor, solids, or all three l. The prices will depend of the sizes . I agree with
the rest"

- **Changed, decision 1 of 0032:** the 1998 tables are shown for comparison only. Where no real price exists the unit is
  "missing", not priced from the table. The slope with size now comes from real prices.
- **Changed, decision 3 of 0032:** factors by equipment type and material are the main route; a factor by phase class
  (fluids, solids and fluids, solids) is the check beside it. The published data show little difference between phases
  (Cran, 90 plants), and more between equipment types and sizes.
- **Accepted as recommended:** decisions 2, 4, 5 and 6 of 0032; decisions 1 and 2 of 0034.
- **Corrected by the coordinator:** the Harris exchanger price (255,600 USD, 2013) belongs to 13,020 ft², not 13,863.

## Second round, 2026-12-23

Verbatim: "Toy say prices cone from real quotes but I do not have these. I will not add so you need to look for other
creative ways . The factors for phase are not ok, look better online. Fluids should be higher than solids a bit more than
0.1"

- **Withdrawn, decision 6 of 0032:** no prices will come from the maintainer, and the plan no longer asks for them.
- **Added:** three other ways to a price: formulas fitted to 93 vendor quotes (Weiland 2019), EPA's stainless support plate
  as a stand-in for a tray, and a price built up from weight, trade prices and work.
- **The built-up exchanger is not good enough yet:** −42 % with welded tubes, +37 % with seamless tubes, against the one
  published price.
- **Phase factors replaced:** 3.05 / 3.2 / 3.9 (solids, mixed, fluids) on an existing site, 4.0 / 4.3 / 5.0 on a new one, from
  the item shares in the EIA guide of 2015. The earlier table rested on Cran alone.
- **Against it:** 121 real fluid plants in two lists lie at 3.3 to 3.4, below 3.9. Shown in the proposal.
- **Accepted by the maintainer, 2026-12-24** ("I accept"): decisions 7 and 8 of 0032.
- **Corrected on 2026-12-24** (docs/decisions/2026-12-24-01-cost-records.md): the EPA prices are installed prices, and the
  Harris exchanger is four units, so the agreement stated above for vessels and tanks (±30 %) and the built-up test
  (−42 % / +37 %) no longer hold.

Next: step C1 (price and factor records), then the price test C2, then a stop with the maintainer.
