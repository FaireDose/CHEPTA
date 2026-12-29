# 2026-12-27-06: income tax, building time and start-up in the cost per kg

Branch `claude/cost-tax-building-time`. An option beside the simple method of [2026-12-26-10](2026-12-26-10-operating-cost.md). Finished 2026-12-29.

## In short

- **CHEPTA can now count income tax, the years of building, the start-up, land and a loan.** You choose it; the simple method stays the default, and its numbers are the same.
- **A published plant (NREL, 2013) comes out to the dollar:** yearly sales of 167,641,132 $ against 167,641,133 $ printed. That is 5.36 $ per gallon; the report prints 5.35.
- **A second plant (NREL, 2011) comes out 0.8 % high:** 2.17 against 2.15 $ per gallon. The report brings its last year to today with the factor of year 20. With that slip we get its sales to the dollar.
- **On the screen:** a choice, "Simple" or "With tax and building time", and a table of what each part adds.

## The goal, written before the first comparison

| What | Must be |
|---|---|
| Davis et al. 2013 (NREL), product price | within 1 % of the printed 5.35 $ per gallon |
| Its four effects (tax 0.34, start-up 0.07, building 0.13, loan 0.00 $ per gallon) | each within 0.02 $ |
| Humbird et al. 2011 (NREL), product price | within 1 % of the printed 2.15 $ per gallon |
| The simple method | the same numbers as before, to the last digit |

All four are met. One line of the second report is missed, by its own slip (below).

## The two published plants

Every printed line was compared, year by year: loan interest, write-off, running cost, profit, tax, money left, present value. Money while building too.

| | Davis et al. 2013 | Humbird et al. 2011 |
|---|---|---|
| Where | Appendix B, PDF pages 128, 129 | Appendix B, PDF pages 114, 115 |
| Years compared | 1 to 24 of 30 | all 30 |
| Largest difference in a line | 1.4 $ | 1.3 $, except one |
| Missed | nothing | present value of year 30: 2,065,181 $; printed 5,356,547 |
| Price, $ per gallon | **5.356**; printed 5.35 | **2.167**; printed 2.15 |

Humbird's page prints the factor 0.1486 for year 30. That is year 20's; year 30's is 0.0573. The land and the stocks that come back carry the same wrong factor.

What each part adds, in $ per gallon:

| Part | Davis, ours | In the table of 2026-12-26-10 | Humbird, ours |
|---|---|---|---|
| loan | 0.00 | 0.00 | 0.00 |
| building time | 0.13 | 0.13 | 0.05 |
| start-up | 0.07 | 0.07 | 0.01 |
| income tax | 0.34 | 0.34 | 0.12 |

From the report's rounded quantities and prices, through the settings of a project, Davis comes out within 1 % too.

## What the starting values do

The Davis plant, one thing changed at a time:

| Change | $ per gallon |
|---|---|
| the report's own settings | 5.36 |
| tax of today, 21 % in place of 35 % | 5.19 |
| old losses may lower only 80 % of a profit (US law today) | 5.36 |
| 5 years of write-off in place of 7 | 5.36 |
| no loan | 5.51 |
| CHEPTA's starting values: 21 %, no loan, no land; 5 or 7 years of write-off | 5.25 |
| the same, raw materials at 75 % during start-up | 5.28 |

The write-off hardly matters here: the plant pays no tax in its first eight years anyway.

## Choices made

| Choice | Why |
|---|---|
| Both costs are always shown | the simple one compares your own ideas, the other one compares with studies |
| No loan and no land unless given | both belong to one plant; the report's land price would be an invented price for yours |
| Raw materials at 50 % in the start-up | both reports' cash-flow tables do so for the feedstock; their text says 75 % of all variable cost |
| Interest on the loan while building does not lower the tax | as in both reports |
| Not written off when the plant stops: written off in the last year | our own rule; the reports have no such case |
| No new project format number | format 15 is not released; nothing released can misread the new settings |
| Settings are kept when you go back to "Simple" | you can compare without typing again |

## Limits

- State taxes, subsidies and price changes over the years are not counted. The head office only if you give a share.
- Bags, catalyst and other things bought every few years have no field. In the first report the filter bags are 0.004 $ per gallon.
- "What matters most" still belongs to the simple cost, and says so.
- One tax rate for all years; no tax is paid back in a year of loss.
- The return is not given when the money changes more than once from paying to earning.

## Decided by the maintainer

**All five accepted as recommended, 2026-12-29.** Point 4 is built: the starting value is now 5 years, the US class of chemical plants. A user of the report's plants sets 7.

1. **Tax: today's US rate, 21 %?** Recommended: yes. It is visible, and a user in another country types their own. No European rate was looked for.
2. **No loan as the starting value?** Recommended: yes. On the Davis plant the loan lowers the price by 0.16 $, because its interest lowers the tax. Whoever compares with an NREL study sets 60 %.
3. **Raw materials at 50 % during start-up?** Recommended: yes, as both cash-flow tables. 75 % is more careful and adds 0.5 % here.
4. **Write-off over 7 years, as the report, or 5, as the US table for chemical plants (class 28.0)?** Recommended: 5 is right for CHEPTA's plants, but it hardly changes the result. It was first built with 7, so that all values came from one source.
5. **Old losses in full, or 80 % as US law today?** Recommended: in full, as the report. The difference here is 0.1 %.

## Checks

- `test/cost-after-tax.test.js`, 14 tests: both reports line by line; the goal; a case for a calculator; 150 made-up plants, 112 of them with years of loss; the settings; the simple answer unchanged; every text in plain words; command line and assistant.
- `python validation/python/after_tax_cost.py` calculates all of it without the JavaScript, and in another way: the price by halving, the tax schedule from its rule.
- `scripts/check-cost-screen.mjs` passes: the choice, the settings, a wrong value, the way back, 375 to 1680 px, light and dark. CI does not run it.
- Pictures (all prices and the plant cost invented): [light](../ui-review/2026-12-27-tax-and-building-time/1-with-tax-and-building-time.png), [dark](../ui-review/2026-12-27-tax-and-building-time/2-dark.png), [phone](../ui-review/2026-12-27-tax-and-building-time/3-phone.png).

**Please check against the source:** Davis 2013, Table 32 (PDF page 81) and Appendix B (PDF pages 128, 129; read from pictures); Humbird 2011, Appendix B (PDF pages 114, 115), above all the factor of year 30; IRS Publication 946, Table A-1 (PDF page 71) and class 28.0 (PDF page 102); US Code, Title 26, § 11(b).

## Lines proposed for the pages this pull request does not touch

- ROADMAP.md, E4: "Income tax, building time, start-up and a loan: built 2026-12-29 as an option."
- docs/README.md: "decisions/2026-12-27-06-tax-and-building-time.md: the cost per kg as published studies count it, with two published plants recalculated."
- ARCHITECTURE.md, `src/cost/`: "`after-tax.js`: the cost per kg year by year, with income tax, building time, start-up and a loan."
- Release notes: "New: the cost per kg with income tax, building time and start-up, beside the simple one."
