# How much heat could my plant reuse? How to ask

For users. A hot stream that is cooled with water could often heat a cold stream that is heated with steam. CHEPTA says how much of that is possible, and where. On `main` since 2026-12-29, not in a release yet.
How it is calculated, and what is counted: [models/heat-exchangers.md](models/heat-exchangers.md#the-least-heating-and-cooling-a-flowsheet-needs).

## On the screen

Open the flowsheet and press the tab **Energy**. It needs a solved flowsheet; after a change it asks you to solve again.

![The Energy page: how much heat could be reused, where, two curves and the streams](ui-review/2026-12-29-energy-page/1-energy-page.png)

*The example `examples/heat-targets-benzene-toluene.chepta.json`.*

1. **Read the first table.** What the plant uses now, the least possible, and what could be saved. It is the limit that the temperatures set, not a design.
2. **"Where it can be saved"** names the heaters, coolers and exchangers. The lines add up to the total. A minus is an exchanger that already works with a smaller temperature difference than the one you typed.
3. **Smallest temperature difference:** how much hotter the stream that gives heat must be. CHEPTA starts with 10 K. A smaller one saves more steam and needs larger exchangers.
4. **The curves:** point at them, tap, or use the arrow keys to read values. All points stand in a table in the fold "The points of the curves".
5. **The streams:** take the tick away from a stream that must not give or take heat, for example because it is too far away or not safe. A column's condenser and reboiler have a box each. Both sides of an exchanger go together.
6. **Reactors are left out** until you tick them: their heat comes from the reaction. A reactor that is not at one temperature cannot be taken in yet; the page says so.

What is not counted stands in one line under the first table. The Results panel counts heating and cooling in the same way, a column's reboiler and condenser each on its own side, but there reactors, pipes and small duties count too, because the energy balance needs them. The words, the limits and remarks are in the folds at the end.

"Undo" in the toolbar takes back a change of this page, as any change of the flowsheet. Your settings are saved with the project (File > Save) and change no result of the flowsheet.

## Try heat exchangers, in five steps

The part "Try heat exchangers" is further down on the same page.

![Two exchangers on the drawing and on the curves](ui-review/2026-12-30-heat-network/1-two-exchangers.png)

1. **Choose two streams.** Press an orange line (gives heat) and a blue line (takes heat), or use the two lists.
2. **Set the heat.** The largest that works there is already typed in, with what limits it. Type less if you like, then "Add exchanger".
3. **Read the table on top:** today, with this design, least possible, saved.
4. **Improve it.** Press an exchanger to change its heat, its streams or its place, or to take it out. If something cannot work, the page says why and what would; the design stays as it was. "Where heat could still be reused" tells where to look next.
5. **Show it.** "Page to print" makes one file for any browser. Excel, CSV and both drawings are there too. File > Save keeps the design in the project.

| On the drawing | Meaning |
|---|---|
| Two joined circles | an exchanger, with its kW below and the temperatures beside it |
| H, C | heat still needed from steam or fuel, and heat still taken away by water or air |
| Broken line | where heat is scarcest. Join orange and blue on the same side of it |
| Slanted exchanger | it brings heat over that line, or its order on the two streams is opposite |
| Light band with a % on the curves | other streams lie at the same temperatures; this part belongs to the exchanger |

**After a change of the flowsheet** an exchanger may have "no place any more". It is listed with the reason and not counted, until you place it again or take it out.
A design with divided streams (from a file) is drawn and calculated; making branches on the page comes later.

## With the command line or an assistant

```
node bin/chepta.mjs heat project.chepta.json                          # with the settings saved in the project
node bin/chepta.mjs heat project.chepta.json --dt-min 15 --leave-out E2,T1:condenser --take-in R1
node bin/chepta.mjs heat project.chepta.json --leave-out "" --take-in ""   # nothing left out by hand, nothing taken in
```

A design of exchangers: `--network saved` (the one from the page), `--network design.json` ([how to write one](models/heat-exchangers.md#trying-a-design-of-exchangers-between-the-streams)) or `--network today`. The assistant's tool is `heat_network`; it takes the saved design by itself.

What you give goes before what is saved. The assistant's tool is `heat_targets`, with `dTmin_K`, `exclude` and `include`; it reads the saved settings in the same way. The answer says when saved settings were used.

In the project file (format 15), only when something differs from the usual values: `"heatIntegration": { "dTmin_K": 15, "exclude": ["E2", "T1:condenser"], "include": ["R1"] }` in the flowsheet.

## What it does not say

- Nothing about cost, distance, safety or start-up. Draw an exchanger, solve again and look at the cost.
- Steam at several pressures is not distinguished yet (step A4).
- A design on this page is a trial. To keep one, draw the exchangers in the flowsheet and solve it.
