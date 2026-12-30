# 2026-12-29-08: no fixed 60 seconds on the screen, and heating and cooling separately in the Results panel

Branch `claude/solve-time-and-heat-panel`. **Decided by the maintainer, 2026-12-29,** after "why only 60 seconds? Does that count also for a user like me?":
(A) the fixed 60 seconds on the screen go away; (B) the Results panel shows a column's heating and cooling separately, as the Energy page does.

## In short

| | Before | Now |
|---|---|---|
| A solve on the screen | ended after 60 s, also when the field "Time limit" said more | runs until it is done, you press Stop, or the time you typed has passed |
| While it solves | "Solving in the background… Stop" | also the time and the place: "1 min 29 s, recycle 19, 35, 26 and 2 more, round 12, unit REACTOR2" |
| After Stop or the time limit | "Not solved: ...", with names such as `limits.time_ms` | "Not finished: you stopped the calculation" or "... stopped at the time limit of 300 s", with "Solve again" |
| No solution found | "Not solved: ..." | "Did not converge: ..." |
| The CO2 to methanol plant in the browser | could not be solved | solved in 151 s |
| Benzene and toluene, Results panel | heat in 627 kW, heat out 554 kW | heating 3,144 kW, cooling 3,071 kW, as on the Energy page |

Pictures: [while it solves](../ui-review/2026-12-29-solve-time/1-while-it-solves.png), [stopped](../ui-review/2026-12-29-solve-time/2-stopped.png), [the Results panel](../ui-review/2026-12-29-solve-time/3-results-panel.png).

## A: which limit holds

| Where it runs | No limit given | "Time limit" saved in the project | `limits.time_ms` given |
|---|---|---|---|
| Screen, in the background | none | that one, also above 60 s | – |
| Screen, a page that cannot calculate in the background | 60 s | that one | – |
| Command line, requests, assistants | 60 s, as before | that one, also above 60 s | always that one |

- **A page without background calculation** stands still while it solves; Stop cannot be pressed. Before, it had no limit there unless one was typed. Now the engine stops by itself between two units, after 60 s or the time typed. A single long step can still pass the limit.
- **`limits.time_ms: null` means no limit.** Before, it was refused. The workbench uses it. Infinity is still refused.
- **The typed limit** is kept by the engine, which can say where it was. The background calculation is ended from outside 10 s later, only if one step hangs.
- **A changed or replaced flowsheet ends its old calculation at once,** also when the new one is not complete. Before, the 60 s did that.
- **The Solve button starts a stopped calculation again.** Before, it did nothing until something was changed.
- **The place** comes from the reports the engine already sent for recycles, plus one small report before each unit. Sending 3,500 of them, about what the methanol plant needs (an estimate), took 6 ms. The line changes once a second; nothing else is drawn again.

## B: what is counted

Both places read the same list of duties (`src/flowsheet/heat-duties.js`). Heat between two units stays inside in both.

| | Results panel | Energy page |
|---|---|---|
| Heaters, coolers, drums, condensers, reboilers, pumparounds, heated stages | counted | counted |
| Reactors | counted | only when ticked |
| Component separators, membranes, pipes | counted | left out |
| Duties below 0.1 % of all | counted | left out until ticked |
| What you take the tick from | counted | left out |

The panel counts everything because the energy balance needs it. The methanol plant: heating 63,768 kW against 63,704 (a drum of 64 kW); cooling 260,320 against 189,615 (two reactors).
Two folds show the duties one by one, and the lines that add up to the energy balance.

| Other places with the net number of a column | |
|---|---|
| Excel and CSV | a second table: heating and cooling one by one, with sums |
| Table "Energy streams", its panel, the tooltip in the drawing | the number stays; it now says "net: heating less cooling" |
| Left as they are | `energy[id].duty_kW` and `blocks[id].duty_kW` of a result, the saved project's record, a design specification on `duty_kW`, the label in the drawing. The assistants' summary shows no heat total |

## Seen, not changed

- The methanol plant's Results panel says "Material balance: check": the row asks for 1e-6 kmol/h whatever the size of the plant, while the recycle tolerance of this plant is 1e-7 of its flows.
- A change of the time limit solves the flowsheet again, also when it was already solved.

## To check

- The words of the line while it solves and of the two "Not finished" messages.

## Checks

- `test/solve-time.test.js` (7 tests) and `test/heat-panel.test.js` (5 tests).
- `scripts/check-solve-time-screen.mjs`, run by hand in Chromium: typing and focus while it solves, Stop, the typed limit, a page without workers, the panel beside the Energy page at 1280 and 375 px, light and dark. With `--plant`: the methanol plant to its end. CI does not run it.
