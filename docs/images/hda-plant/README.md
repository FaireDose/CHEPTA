# The plant in the README's picture: benzene from toluene (HDA), conventional route

| File | What it is |
|---|---|
| [hda-plant.request.json](hda-plant.request.json) | the simulation, copied unchanged from CHEPTA-Lab `1edcca8`, `cases/hda-almutaz-2026/chepta-73ed65a/results/s05-conv-R0.5-spec.request.json` |
| [hda-plant.chepta.json](hda-plant.chepta.json) | the same simulation as a workbench project: download it, then open it with **File** in the [workbench](https://fairedose.github.io/CHEPTA/) |
| [take-picture.mjs](take-picture.mjs) | checks the project and takes the picture, [../hda-plant.png](../hda-plant.png) |

**Source.** Almutaz, M.I.; Al-Rabiah, A.A., Processes 14(23), 3786, [doi:10.3390/pr14233786](https://doi.org/10.3390/pr14233786),
open access, CC BY 4.0. CHEPTA-Lab built the case from it and compares it with the paper:
[COMPARISON.md](https://github.com/FaireDose/CHEPTA-Lab/blob/main/cases/hda-almutaz-2026/COMPARISON.md).

**An addition to the paper's flowsheet.** The small stabiliser column (`STAB`) is CHEPTA-Lab's; the paper has a simple
drum there.

**What the project adds to the request.** Positions, names (the ids stay), and `"energy": false`, which leaves the duties
out of the drawing (they are still calculated and listed). The streams are listed in another order, so that each
mixer's upper inlet takes the stream from above; the outlets of each splitter keep their order, because its fractions
follow it. `test/flowsheet-drawing.test.js` checks that nothing else differs.

**To retake the picture** (Playwright with Chromium is needed; it is not a dependency of CHEPTA):

```
npm run build
node docs/images/hda-plant/take-picture.mjs
```

The script opens the project in the workbench, waits for the solution, compares T, P and flow of every stream with the
request solved by the engine, checks that the balances are closed, and tests the boxes of all units, names and lines for
overlaps. It writes the picture only when every check passes. The picture is the workbench's own window, cut off
under the drawing (the Results panel stands below it), and not edited otherwise.
