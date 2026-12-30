# 2026-12-30-02: placing heat exchangers on the Energy page (proposal 0031, step A6)

Branch `claude/heat-network-screen-a6`. The calculation is the one of [2026-12-29-09](2026-12-29-09-heat-network.md); its numbers are not changed.

## In short

- **The Energy page has a new part, "Try heat exchangers".** You choose a stream that gives heat, one that takes heat, and the kW. The largest heat that works there is already typed in.
- **You see each exchanger in three places:** on the drawing of the streams, in a table, and on the two curves. Point at one and it is marked in all three.
- **You can change it, move it along its stream, take it out and undo.** What cannot work is refused, with the reason and the largest heat that would work. The design before stays.
- **It is saved in the project.** The flowsheet itself does not change.
- **For your manager:** "Page to print" (one file for any browser), Excel, CSV, and both drawings as SVG or PNG.

How to use it in five steps: [ENERGY_USE.md](../ENERGY_USE.md#try-heat-exchangers-in-five-steps). Pictures: [benzene and toluene](../ui-review/2026-12-30-heat-network/1-two-exchangers.png), [a plant with 8 streams, dark](../ui-review/2026-12-30-heat-network/2-plant-dark.png), [phone](../ui-review/2026-12-30-heat-network/3-phone.png), [the page to print](../ui-review/2026-12-30-heat-network/4-page-to-print.png).

## Two examples

| Heating, kW | Today | With the design | Least possible |
|---|---|---|---|
| Benzene and toluene, 2 exchangers | 3 144 | 2 600 | 2 599 |
| The benzene plant in `docs/images/hda-plant`, 4 exchangers | 14 376 | 2 137 | 2 137 |

The second row is what the temperatures allow. It takes no account of cost, distance, safety or start-up.

## Choices made

| Choice | Why |
|---|---|
| Two lists and a number, or a press on two lines of the drawing. No dragging | works the same with mouse, finger and keyboard |
| "The largest that works" also looks at the other exchangers | else the page would offer heat that another exchanger needs |
| An exchanger closer than your chosen difference is placed, with a warning; one whose temperatures cross is refused | the first is a choice, the second is impossible |
| A slanted exchanger on the drawing | its hot and cold side lie on different sides of the line where heat is scarcest, or the order along the two streams is opposite |
| A light band with a % on the curves | other streams lie at the same temperatures; only that part of the stretch belongs to the exchanger |
| Divided streams are drawn and calculated when a design has them; their heat can be changed. Making or moving branches comes later | the form would need a second kind of place |
| A plant that has exchangers starts with them. "Start again" goes back to them | so that "with this design" begins at today's numbers |
| Deleted block: its exchanger stays in the list as "no place any more", under the name `E3 (deleted):hot` | nothing disappears without a word, and a new E3 does not take it over |
| Taking out an exchanger is always done; others that cannot work without it are listed with the reason | "Undo" brings all back |
| `heatIntegration.network` in project format 15 | 15 is not released; older files open as before |

## Added to the engine

Small additions in `src/flowsheet/heat-network.js`: `networkStudy(targets)` keeps the targets for many designs and gives `largestDuty`; the answer also holds `saved` (kW), the part of each side above the pinch, and the order along each branch.
`heat_network` and `chepta heat --network saved` read the saved design; without a network the request takes it by itself, and `"today"` asks for the flowsheet's own exchangers. `heat_targets` says in short what the saved design gives.

**Speed:** on the benzene plant the solution takes about 5 s and the targets 1 s; a change of the design then takes a few milliseconds.

## Checks

- `test/heat-network-screen.test.js` (9 tests): the largest heat against cases solved by hand; the example step by step; refusals; order after adding, moving and taking out; the drawing of the printed NPTEL design and of 80 random designs, with nothing on top of another; saving, older formats, deleted and new blocks; the requests and the command line.
- `scripts/check-heat-network-screen.mjs`, run by hand in Chromium: mouse, keyboard, touch, files, a changed flowsheet, 375 to 1680 px, light and dark, contrast, size of the text. It passes. CI does not run it.

One older test was changed: `test/energy-view.test.js` lists the keys of the Energy settings in the file schema, and `network` is new there.

## Left out

- Making and moving branches of a divided stream on the page.
- Placing heaters and coolers by hand: what is left over is drawn by itself (H and C).
- The browser's own Print command prints the whole workbench: use "Page to print".
- Writing the design into the flowsheet: draw the exchangers there and solve.

## To check

- The words of the new part and the page to print: would you show them to a manager?

## To decide

Nothing blocks this step.
