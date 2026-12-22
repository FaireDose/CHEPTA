# 2026-12-22-05: a complete plant as the README's picture

The maintainer, 2026-12-22: "update the first page on the repository to show once of our nice simulations we made from
the 5 but make it visible in the flowsheet photo that is there and the units not to overlap".

- **The picture** is a screenshot of the workbench with the solved HDA plant (benzene from toluene, conventional route),
  [docs/images/hda-plant/](../images/hda-plant/README.md): source, licence, project file, and the script that checks
  and retakes it. The README itself is changed
  on another branch (the first page is being rewritten there), which then replaces `docs/images/flowsheet-dark.png`.
- **The workbench's drawing, small fixes that positions could not avoid** (`src/ui/flowsheet-view.js`, `app-styles.js`;
  they change every flowsheet drawing, no result):
  - a recycle that leaves at the top of a vessel, or clearly higher than it returns, goes back over the top; before, all
    went along the bottom, a vapour through its own vessel; an end straight above or below its outlet gets a straight line;
  - a stream's name stands over the middle of its longest straight run, clear of the port marks, and beside a vertical run;
  - the port names at the top and bottom of a vessel no longer share the place of the stream's name;
  - a block's name goes below its open inlet mark;
  - the drawing's height includes the recycle lines (a recycle from a column's bottoms was cut off);
  - the drawing uses the canvas's whole width (it had the charts' limit of 780 px) and more height in a tall window.
- **Checked** on the repository's eight example flowsheets, before and after: no example has more overlaps, five have fewer.
- **Open:** on a crystallizer, an evaporator and a membrane the block's name can still touch the name of the stream
  that leaves beside it (as before).
