# 2026-12-03-04: cost estimation from free information (proposal 0032)

Branch `claude/proposal-cost-estimation`, for release 0.7 (P5 Cost, bounded). Task from the coordinator (2026-12-03).

## What was asked

The maintainer (2026-12-03) asked for a cost calculation proposal, and: "I am curious how we get our estimations of
costs with free information online". This is a proposal only: no engine code, no data in `src/data`.

## What was done

- **A recorded search** (`validation/data/searches/2026-12-03-cost-sources.json`), following DATA_RULES.md section 1.
  It covers each equipment family, the cost index, installation and plant factors, prices and accuracy classes. Each
  source was opened in this session, with its licence, its origin (open, or reprinted from a paywalled source) and
  the numbers read. It also lists what could not be reached: nrel.gov (502), NETL's 2021 methodology (connection
  reset), EPA's equipment chapters (403), and BLS's second request (the keyless daily limit).
- **Proposal 0032** (`proposals/0032-cost-estimation.md`):
  - purchased and installed cost from the printed tables of DOE/NETL-2002/1169, interpolated in log-log;
  - escalation by BLS producer price indexes;
  - plant factors from NREL/TP-5100-60223;
  - operating cost from CHEPTA's duties, with the user's prices;
  - economics by EPA chapter 2's formulas;
  - the accuracy statement, the coverage and the "never zero" rule;
  - the interface, the validation plan, five steps.

## What the person must check

- In the search record and the proposal, each number quoted from the opened documents:
  - Loh 2002's Appendix B rows and pages 3, 46 and 51;
  - EPA chapter 2's Table 2.4 and its sentences on the PPI and the five-year limit;
  - Davis 2013's capital summary;
  - the BLS values;
  - Hubbard 2021's Tables 1-4;
  - Merkel 2016's module costs;
  - WaterTAP's crystallizer parameters and references.
- The anomalies flagged in Loh's tables (two horizontal-vessel rows, the 2 MMBtu/h furnace).

## To decide

The seven questions at the end of the proposal, each with a recommendation:

1. Loh 2002 as the open source: yes.
2. Factors that a government document adopts from paywalled sources: not used.
3. Default prices: none.
4. The index: BLS PPI shipped, plus the user's own index.
5. The range: +50/−30 % at 1998, "unquantified" past 10 years of escalation.
6. Interpolate the printed tables rather than fit them.
7. Scope for 0.7: steps 1-4, with the view if time allows.
