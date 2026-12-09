# 2026-12-09-03: CHEPTA-Lab's requests R1 and R3 (ethylene glycol plant, CHEPTA 0.6.4)

CHEPTA-Lab reproduced the ethylene glycol plant of Shehata et al. (2024) unit by unit on 0.6.4 and could not close it.
Its handoff (FaireDose/CHEPTA-Lab, main 7d567ac, `reports/lab-turn1-handoff.md`, "Technical detail", rows R1 and R3)
sent two requests with small public inputs. They are copied unchanged into
`validation/data/columns/lab-requests-064-lab-7d567ac/` (README there) and run by
`test/lab-requests-064-columns.test.js`. R2 (dilute ethylene oxide above its critical temperature) is another worker's
task and is not touched here.

## R1: a bubble point with a heavy glycol listed at zero flow

**Reproduced** on 53769a5: Lab's `r1-eo-teg-bubble` (ethylene oxide, 1160 kmol/h, 3534 kPa, VF 0, Wilson, triethylene
glycol listed at zero flow): `OUT_OF_RANGE`, "Triethylene glycol: its vapour-pressure curve, extrapolated to 775.00 K
(critical temperature 769.5 K), has no finite value". Reduced: the P-VF flash's bubble and dew temperatures
(`bubbleTCore`, `dewT`) took their bracket from the pure boiling point of **every listed** component at P, and the scan
for triethylene glycol's ran to 900 K. Triethylene glycol has no boiling point at 3534 kPa: its critical pressure in
components.json (ChemSep 8.3) is 3320 kPa. Diethylene glycol (critical pressure 4600 kPa) fails the same way, because
its ChemSep curve, which ends at 0.95 Tc, never reaches 3534 kPa below 850 K.

**Which fix is right physically.** Lab offered two: skip zero-flow components, or stop the bracket below the heaviest
present component's critical temperature. The first is the physics: a liquid's bubble point (and a vapour's dew point)
depends only on what it holds, and the bubble point of ethylene oxide with nothing else present is pure ethylene
oxide's. So the bracket now comes from the boiling points of the components **present** (mole fraction above 1e-10;
a component listed at zero flow is held at 1e-12). A present component whose curve has no root at P (no boiling point
at that pressure, as above its critical pressure) is left out of the bracket too, and the others bracket the mixture;
where no present component has one, the bubble or dew point is refused with the reason ("no component of this mixture
has a boiling point at 3534 kPa ... A pressure above a component's critical pressure gives it no boiling point").

The second, a cap at the critical temperature, was not taken: with every listed component's boiling point still in the
bracket it would not have helped (triethylene glycol has none at 3534 kPa whatever the cap), and as the top of the
bracket it would change the search for liquids rich in a heavy component at moderate pressure, which 0.6.4 solves
(ethylene oxide + triethylene glycol at 800 kPa: 349.97 K, unchanged). The public `pureBoilingPoints` is unchanged.

**Validated** against `validation/python/reference_r1_bubble.py` (run in this session, scipy brentq and CoolProp 8.1.0):
ethylene oxide's own vapour-pressure record meets 3534 kPa at 422.686312 K; CHEPTA now gives 422.686312 K with
triethylene glycol, diethylene glycol, or both listed, at VF 0 and at VF 1 (Lab's control without them: the same). The
reference equation of state of ethylene oxide in CoolProp (Thol et al. 2015, the record's source) gives 422.708 K, 0.022
K above. A trace of triethylene glycol present (1e-4) raises the bubble point by less than 0.01 K; pure triethylene
glycol at 3534 kPa is refused with the reason above.

## R3: a free side draw with a bottoms specification, inside a recycle

**Reproduced** by the coordinator on 53769a5: Lab's `r3-side-draw-free-in-loop` (the MEG column, 28 stages, 13 kPa,
distillate 5 kmol/h and condenser duty given, a liquid side draw on stage 4 without a rate, ethylene glycol in the
bottoms 0.4719 kmol/h, the distillate recycled to the column's mixer): `OUT_OF_RANGE` after 43 s, "over the whole range
of the rate of side draw 1 (0.3161 to 252.9 mol/s, 17 columns solved) ... Every column solved is higher than asked ...
the specification is exceeded, not out of reach".

**Reduced** first to the column alone (the loop cut open: the valve's outlet and the tear's guess as two feeds,
1138.1 kmol/h), then in the loop. Three faults, each fixed in `src/units/columns/`:

1. **The search's range** (specifications.js). A side draw's rate was searched up to 0.98 of the feed (Newton's limit)
   and scanned up to 0.8 of it, whatever the other products took. The largest rate a found draw can have is now the
   feed less the side draws of given rate and the product flows given (here the 5 kmol/h distillate): Newton's limit is
   99.9 % of that, the grid keeps its points below it, and beyond the grid the search goes on toward it (90, 95, 98,
   99, 99.5 and 99.9 %, each column from the last one solved, as for the distillate since EA-19). Between those points,
   and after Newton's method stops, a secant step on the rate itself (the value reached against the rate, through the
   two closest columns, at most four columns) is tried first. In the MEG column the glycol in the bottoms falls with
   the draw nearly one mole for one, as the material balance says, until the bottoms hold only the heavy glycols
   (19.94 kmol/h of diethylene and triethylene glycol in the feed); past that rate the columns cannot be solved, and
   both the 99 % point and Newton's steps landed there. The secant steps are only for a side draw's rate; the
   distillate's and the ratios' searches are as before.
2. **The restart from the last answer** (engine.js). Inside the loop the first pass now solved the column, and the
   second failed: "a side draw whose rate is found among the MESH equations takes a product specification". With a
   distillate flow and a condenser duty given, the reboiler's row took the bottoms specification and left the draw's
   row the distillate flow. They now change places (a product flow fills either end). Lab's plant attempt p03 stopped on
   the same message (Lab's COMPARISON.md); with the fix the later passes restart in one Newton solve (141 ms).
3. **The refusal's wording** (specifications.js). "The columns beyond it could not be solved: the specification is
   exceeded, not out of reach" contradicted itself. Where the search stops at columns it cannot solve before the end of
   the variable's range, the refusal is now `NO_CONVERGENCE`, "was not reached in the range searched ... the value
   asked lies outside the searched range, so this is not a statement that the specification is exceeded at every
   feasible rate", with what may help (`details.searched_to`, `details.largest_rate`). Where the search reached the end
   (for a side draw, 99.9 % of its largest rate) and every column still gives more than asked, the refusal stays
   `OUT_OF_RANGE` and says "the specification is exceeded at every feasible rate, not out of reach", with the largest
   rate. Lab's R19 (decision 2026-11-20-03), a distillate search that reaches its end, keeps its message unchanged
   (`test/lab-requests-063.test.js` passes as it was).

**Results** (this branch, `node bin/chepta.mjs request FILE --summary`, default time limit 60 s):

| Case | 0.6.4 (53769a5) | This branch |
|---|---|---|
| R3 in the loop (Lab's input) | `OUT_OF_RANGE` after 43 s (coordinator) | ok, 6 loop iterations, about 32 s; side draw 1113.02 kmol/h, ethylene glycol in the bottoms 0.4719 kmol/h |
| R3 cut open (the column alone, a construction) | `OUT_OF_RANGE` (the same refusal) | ok, about 22 s; side draw 1113.01 kmol/h |

**Validated** by the material balance, not against Lab's number: the column alone closes component by component
(tolerance 1e-6), the loop as a whole too (the fresh feed leaves as the side draw and the bottoms), and the side draw is
the feed less the 5 kmol/h distillate and the bottoms (20.10 kmol/h: the heavy glycols, the glycol asked, traces).
Lab's standalone value, 1107.99 kmol/h (its case h07, a column of its own inlet without the recycle's 5 kmol/h), is a
comparison only; the paper's MEG product is 1113 kmol/h (Lab's COMPARISON.md).

Refusals on a small column (benzene + toluene, Peng-Robinson, the side-draw column of
test/columns-specifications.test.js): a toluene flow in the bottoms below what any feasible draw gives is refused as
exceeded at every feasible rate (58.27 of 58.33 mol/s); with the stage solver made to fail above 53 mol/s, a value met
near 55 mol/s is refused as "not reached in the range searched", not as exceeded.

## What is left, and for whom

- **R3 in the whole plant still needs R2.** Lab's plant attempt p04 stopped in the MEG column's first pass on
  "Ethylene oxide: no heat of vaporization at 469.03 K, at or above its critical temperature" (request R2, the other
  worker). Lab can retry the plant with a free side draw once both are merged.
- **For the maintainer:** nothing to decide for R1 or R3 beyond the review. One choice is recorded for review: the R1
  fix leaves out absent components (physics) rather than capping the bracket at a critical temperature (see above).
- What other simulators do for these brackets was not read; the R1 choice rests on the definition of a bubble point,
  the R3 range on the material balance.
