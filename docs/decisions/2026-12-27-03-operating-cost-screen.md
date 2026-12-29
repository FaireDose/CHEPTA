# 2026-12-27-03: the cost of running the plant on the screen

Branch `claude/cost-last-screen`, the second half of step C6 of [proposal 0032](../../proposals/0032-cost-estimation.md). The calculation is the one of [2026-12-26-10](2026-12-26-10-operating-cost.md); nothing in it is changed.

## In short

- **The Cost tab now gives the cost per kg of product,** with its range, the cost of a year, and what is still missing.
- **Two parts, "The machines" and "Running the plant".** The switch shows the answer of both.
- **No price is filled in.** You type it, or choose an official statistic by its name.
- **CHEPTA's starting values are marked** and come back with one press.
- **An error was found in the calculation's text,** corrected the same day: small costs per kg lost a digit ([below](#found-while-building)).

How to use it: [COST_USE.md, step by step](../COST_USE.md#the-cost-per-kilogram-on-the-screen).

## What a user sees

| Picture | Shows |
|---|---|
| [Complete](../ui-review/2026-12-27-operating-cost-screen/1-running-complete.png) | citric acid in a triple-effect evaporator. **All prices invented**, except the German wage from Eurostat |
| [What is missing](../ui-review/2026-12-27-operating-cost-screen/2-what-is-missing.png) | the terephthalic acid example as it is, without any price |
| [The machines](../ui-review/2026-12-27-operating-cost-screen/3-machines-with-switch.png) | the first part, with the switch above it and "vacuum" without a 0 |

## Choices made

| Choice | Why |
|---|---|
| A switch, not one long page | with the terephthalic acid example each part alone is longer than a screen, and 16 things are missing. Both answers stay in sight in the switch |
| One table for amount, price and cost | you type a price and see at once what it does |
| What is missing in groups, each name a link | 16 sentences are not read; six lines are |
| "By-product" or "waste" is saved only with a price | the project format has no role without a price. Until then the choice stays in the window, and the page says so |
| Another main product: the selling price stays with the first stream | it was said of that stream. A disposal price is dropped |
| One price for all steam, until you ask for one for each temperature | temperatures move a little with every change of the flowsheet; a price tied to one would be lost |
| A setting that no longer fits takes away only this part | the machines stay visible, and one press forgets that setting |
| Private prices from a file, as on the command line | a typed price is saved with the project; whoever may not do that needs a way |
| The fields of an added machine are asked from the calculation | when it needs less, the form asks less, without a change here |
| An added machine has a field for its electric power | the running cost asks for it, and there was no place to give it |

**With pull request 355** (the other half of the work) the page also shows its new fields, and works without them:

- the design pressure in words, "size rough" beside an area that rests on a rule which missed its test, and the project's records in a fold of their own;
- which fields a machine offers follows from its kind and its utility, no longer from words in a sentence;
- COST_USE.md already describes exchangers with hydrogen-rich gas as they are after 355: merge 355 first, or both together.

## Found while building

1. **Small costs per kg print wrong** (`perKgText` in `src/cost/operating.js`): 0.013 $ is printed as "0.01 $", 0.099 $ as "0.09 $", 0.001 $ as "0.00 $". A digit goes when the third figure is a zero. The calculated number is right. **Corrected 2026-12-27:** the command line, the assistant and the screen now use the same text.
2. **The files say "waste" for a stream with the price 0.** That is right: 0 is the user's answer.

## Decided by the maintainer

**All three accepted as recommended, 2026-12-29.**

1. **Two parts with a switch?** Recommended: yes, as built.
2. **Private prices as a JSON file?** Recommended: keep it for now. A table for Excel, as for the machines, would be easier, but it is a new file format and needs your yes.
3. **What a stream is, saved without a price?** Recommended: yes, later, a small change of the project format. Today the choice is lost when the page is closed before a price is typed.

## Checks

- `test/cost-running.test.js`, 13 tests: every number equals `costFlowsheet`; no example has a price that nobody gave; prices as typed; roles; steam levels; the project saved and opened; the files; private prices in no project.
- `scripts/check-cost-screen.mjs`, by hand in Chromium: every state above, with mouse and keyboard, 375 to 1680 px, light and dark. It passes. CI does not run it. The private prices were looked for in the project, the browser's storage, the console and all requests: not found.
- The full test run is done by CI.
- A made-up flowsheet with two steam temperatures, a hot unit and an expander is part of the browser check.

## Lines proposed for the pages this pull request does not touch

- docs/DECISIONS.md, open items: "Operating cost on the screen: private prices as a table, a stream's role without a price (2026-12-27-03)."
- ROADMAP.md: "C6, the cost screen: complete 2026-12-27, with the operating cost and the cost per kg."
- docs/README.md: "decisions/2026-12-27-03-operating-cost-screen.md: the cost per kg of product on the screen."
- ARCHITECTURE.md, views: "`cost-running.js`, `cost-running-logic.js`: the part Running the plant of the Cost tab."
- docs/models/cost.md: "On the screen: the Cost tab, part Running the plant (`src/ui/cost-running.js`)."
