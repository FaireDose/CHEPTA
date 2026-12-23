# 2026-12-23: a recycle is a solid line with a cut mark, not a dashed line

The maintainer read the dashed recycle on the README's picture as "not working". Their decision: "a solid line with a
cut in it like two oblique lines that represent a cut".

Built (views only; no engine file and no result changes):

- A tear stream is solid, with one mark: a real gap and a short oblique stroke at each side. It sits on the longest
  straight run, at or near its middle, clear of names, blocks, ports, arrowheads and crossings (the next run where
  there is no room; smaller on a short stream), turned on a vertical run. It follows the selected and broken colours.
  The line that takes the clicks is whole.
- A tooltip on the mark, and in the stream's panel in place of the earlier hint: "Recycle: CHEPTA guesses this stream
  and repeats the calculation until it agrees. In the plant it is a normal pipe."
- UI_GUIDE.md: dashed means incomplete or broken, or an energy stream; it reads as "not working".
- The README's picture retaken.

Checked: the tests (test/flowsheet-cut-mark.test.js); in Chromium at 1100 and 390 px, dark and light: both recycles of
the plant, a click in the gap selects the stream, the selected colour, the sentence, no sideways scroll; a vertical and
short recycles.

Not checked: the broken state on screen; Firefox and Safari; a real touch screen. The flowsheet drawing has no SVG or
PNG export, no Excel drawing and no print layout, so there was nothing to change there.

Not changed: the mark is on the streams marked as tear streams in the document, as the dashes were. A tear the solver
chooses by itself (not marked) has no mark, as before.
