# 2026-12-29-09: trying a design of heat exchangers (proposal 0031, step A5)

Branch `claude/heat-network-a5`. The engine only; placing exchangers on the Energy page is step A6.

## In short

- **You name the exchangers, CHEPTA calculates them:** which hot stream heats which cold one, and with how many kW.
- **For each exchanger:** its four temperatures, the closest approach anywhere along it, and the largest duty it could take at that place.
- **For the plant:** what is still to be heated and cooled, beside today and the least possible, and where heat could still be reused.
- **A design that cannot work is refused,** with the exchanger's name and the reason.
- It is a study: the flowsheet does not change.

## Worked example

`examples/heat-targets-benzene-toluene`, smallest difference 10 K. Two exchangers warm the feed.

| Exchanger | Gives heat | kW | Hot side °C | Cold side °C | Closest |
|---|---|---|---|---|---|
| X1 | column condenser | 400 | 86.2 to 86.1 | 25.0 to 76.2 | 10.0 K |
| X2 | column bottoms | 144 | 116.1 to 86.4 | 76.2 to 93.0 | 10.2 K |

| kW | Today | This design | Least possible |
|---|---|---|---|
| Heating | 3 144 | 2 600 | 2 599 |
| Cooling | 3 071 | 2 527 | 2 526 |

```
node bin/chepta.mjs heat examples/heat-targets-benzene-toluene.chepta.json --network examples/heat-network-benzene-toluene.json
```

## How it was checked

| Check | Result |
|---|---|
| Printed network, NPTEL lecture 28, Fig. 5.23: 5 exchangers, two split streams | all printed duties and temperatures the same; 87 and 40 kW; 7 units |
| Printed network, Mann (1999), Example 2.1, Fig. 3.12: 3 exchangers | the same: 1 505 and 1 375 kW; 7 units |
| 80 random designs, 33 with a split, 5 that cross, against an independent Python calculation (thin slices in place of corners) | temperatures and closest approach within 0.000001 K, area within 0.1 %; the 5 are refused |
| Two n-butane streams, one condensing and one boiling, against CoolProp | temperatures within 0.3 K, area within 1 % |
| One exchanger of the column example, also drawn into the flowsheet and solved | outlets within 0.03 K, heating and cooling within 0.5 kW |
| Every design: heating above the least = heat that is in the wrong place | holds |

**The Northwestern example was not used.** The site answers with a certificate for another name, and the copy in the Internet Archive could not be reached. Its four streams are still not compared with the page. The two networks above took its place.

## Choices made

| Choice | Why |
|---|---|
| Splits are included | a branch has the stream's own curve with its share of the heat, so they cost little. A split inside a branch is refused |
| Counterflow only | the usual arrangement for such a study; the exchanger block has the others |
| The area only with a U you give, or a service of the table in use; not for heaters and coolers | their steam or water is not chosen here |
| "Usual number of units" is a guide, not a limit | the rule (streams + utilities − 1) is in an open source; another open source shows a plant that needs one more |
| The largest possible duty of each exchanger is given too | an assistant, or you, can then improve a design without guessing |
| The flowsheet's own exchangers are not kept: without a design they are the start | the least heating is counted in the same way |
| A leftover below 0.1 % of all heat is not counted as a heater or cooler, and is named | a rounded duty would else add a unit |
| An earlier `heat_targets` answer can be given in place of the project | a large plant takes minutes to solve; a second design then takes no time |

## For step A6 (the screen)

| Needed | Where it is |
|---|---|
| The bands on the two curves | `exchangers[].bands.hot` and `.cold`: `from` and `to`, each with `H_kW` and `T_K`, in the direction of flow. `share` is below 1 where other streams lie in the same temperatures. What is not covered has its own `streams[].band` |
| The grid | `streams[].order`, `splits`, and the four temperatures |
| A changed flowsheet | `evaluateNetwork(targets, network, { on_problem: "unplaced" })`: an exchanger that lost its stream, or cannot work any more, is taken out **with everything that stands after it**, each with its reason. Nothing moves to another place without a word |
| Saving (proposed, not added) | `heatIntegration.network: { "exchangers": [...], "splits": [...] }`, in project format 15. The smallest difference stays in `heatIntegration.dTmin_K` alone, so that it is not saved twice |
| A deleted block | the saved design should keep its exchangers, as "not placed". But a new block with the same name would take them over, as with the other settings: A6 has to rename or drop them |

## Sources

- NPTEL, IIT Roorkee, Process Integration, [module 5, lecture 28](https://archive.nptel.ac.in/content/storage2/courses/103107094/module5/lecture3/lecture3.pdf), Table 5.3, Figs. 5.21 to 5.23, Table 5.4: free course material, read on 2026-12-29.
- J. G. Mann, dissertation, Virginia Tech (1999), [chapter 3](http://hdl.handle.net/10919/29336), Table 2.1, Fig. 3.12, equations 3.1 to 3.4: free to read (in copyright; only facts taken), read on 2026-12-29. Page 3-27 says 1 305 and 1 225 kW in the text; its table and figures say 1 505 and 1 375, which is what the streams give.
- M. Bagajewicz and G. Valtinson, [On the Minimum Number of Units in Heat Exchanger Networks](https://www.ou.edu/class/che-design/pub-papers/On%20the%20Minimum%20Number%20of%20Units%20in%20Heat%20Exchanger%20Networks(Bagajewicz%20and%20Valtinson)-14.pdf) (2014), the copy on the university's site, read on 2026-12-29: when the rule fails.

## To check

- Fig. 5.23 of the NPTEL lecture against the first test of `test/heat-network.test.js`.

## To decide

Nothing blocks this step.
