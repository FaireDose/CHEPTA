# 2026-12-22-06: a stabiliser given its condenser temperature, and what "cannot be met" must show

One task (the engine coordinator; the maintainer decided on 2026-12-22 that this is fixed before 0.7): CHEPTA-Lab's request
CR-2, reported on 73ed65a. Skill: building-a-process-simulator. Kind (step 2): **3, a search failure**, reported as an
impossible specification. No parameter, tolerance or equation of the column changed.

## The problem and the cause

Benzene + toluene with 0.4 mol % hydrogen and methane, SRK, 10 stages at 280 kPa, partial condenser at 311.15 K, reflux ratio
0.5. Refused: "over the whole range of the distillate flow (0.3937 to 38.97 mol/s) it stays between 370.84 and 400.621 ... no
distillate flow gives it". The column exists, at 0.181 mol/s. The trial columns of the search on `main` 2c5f615, in order:

| Step | Distillate, mol/s (times the feed's gases, 0.166) | Top, K |
|---|---|---|
| Newton's method, stopped after two steps cut short by failed columns | 0.1875 (1.13) | 319.4 |
| the scan's grid, 1 % to 99 % of the feed | 0.3937 (2.37) to 38.97 | 370.8 to 400.6 |
| the first point below the grid | 0.1181 (0.71) | not solved, also from the cold start |
| points halfway to it, solved on the way | 0.2159, **0.1857** | 339.3, **317.4** |

So the extension below the grid did run. It jumped from 2.4 times the gases to 0.7 times them, where no column can be solved,
and stopped. Three faults followed: the points solved on the way (317.4 K) were not used by the search; nothing looked between
them and the failed point; and the message still said "whole range". The top falls from 339 to 267 K between 1.3 and 1.01 times
the gases, so the answer nearly always lies in that gap.

## What was built (`src/units/columns/specifications.js`)

1. **The condenser's temperature is walked first.** Where Newton's method on the distillate flow is cut short, the closest
   column is brought to the temperature asked with the specification among the MESH equations (the walk of decision
   2026-12-22-03, until now used with one free variable only when the closest column was far off). The distillate then follows.
2. **The scan closes in on a failed point.** The points solved on the way count, then up to five halvings between the last
   column solved and the first that fails.
3. **"Impossible" needs the whole range accounted for.** Each end of the free variable's range must be:
   - solved to its end; or
   - **a physical end**: at a given reflux ratio, the column whose reboiler has 0.1 % of its duty. A smaller distillate would
     need a reboiler that cools. It is solved directly, with the duty given; or
   - covered by a reason, which the message states: the material balance (a small distillate leaves the bottoms at the
     feed's composition, and the reverse); the top only gets colder with less distillate (hotter with more); or the
     value has stopped changing (the small product below 1 % of every component's feed, or a ratio at total or no reflux).

   Failed columns inside the range count as covered only where both neighbours are far from the value asked (more than twice
   the change between them); the message then names them. Otherwise the outcome is `NO_CONVERGENCE`, with the closest
   column, the range solved, the part that was not, and what to try.
4. **The range quoted is the range solved**, with every column solved in it.

The rule holds for every free variable of that message: the distillate flow (which is also how a bottoms specification is
searched), the reflux ratio and a side draw's rate. The boil-up ratio uses the same code, but with one free variable the search
never picks it (the distillate flow comes first), so it has no test of its own.

The bound proposed in the task, a distillate not smaller than the feed's non-condensable gases, was not built in as a
limit. It is not a true one: near the physical end most of the methane stays in the bottoms, and at a reflux ratio of 0.2 the
last column has a distillate of 0.26 times the gases. The reboiler's duty is the true end.

## Results

CR-2 and its neighbours against the independent reference (`validation/python/reference_condenser_temperature.py`,
`reference_mesh.Column`: no code shared with `src/`, its own start). The test compares every stage's temperature (1e-4 K), the
product flows, both duties (1e-5 relative) and the reflux ratio.

| Case | `main` | Now | Distillate, kmol/h | Condenser / reboiler, kW (reference) |
|---|---|---|---|---|
| CR-2: 311.15 K, reflux 0.5, 10 stages | refused as impossible | solved | 0.65152 | 3.6526 / 271.2948 |
| the same, reflux 0.35 | refused as impossible | solved | 0.65142 | 2.5722 / 270.2137 |
| 290 K, reflux 2, 6 stages | solved | solved | 0.61753 | 14.6966 / 281.9222 |
| 350 K, reflux 1, 15 stages, 5 times the gas | solved | solved | 4.44516 | 43.2111 / 311.3133 |
| 311.15 K, reflux 0.2 | refused as impossible, the reason not shown | refused as impossible, with the coldest top this reflux reaches: 331.615 K | | the reference's column with a duty of 0.37 kW: 331.6150 K |

The 0.65152 kmol/h is the distillate Lab gave to solve the same column.

**The neighbourhood**: reflux ratios 0.2, 0.35, 0.5, 1, 2, 5; condensers at 290, 311.15, 330, 350, 370 K; 6, 10, 15 stages; the
gas at 0.5, 1 and 5 times CR-2's. 270 requests:

| `main` | Now | Requests | Where |
|---|---|---|---|
| solved | solved | 196 | everywhere; 220 s in all for 262 s |
| refused as impossible | **solved** | 38 | reflux 0.35 to 5; typically 2 s, at most 10 s |
| refused as impossible | refused as impossible, with the physical reason | 17 | reflux 0.2 and 0.35, condenser colder than that reflux allows |
| refused as impossible | **not reached** (`NO_CONVERGENCE`) | 19 | the same region, 0.5 and 5 times the gas |

From a reflux ratio of 0.5 up, every request solves. Nothing that solved before fails.

**Nothing else changed.** The 120 columns with design specifications in the column tests have the same outcomes and codes, and
the same temperatures on every stage (no difference), in 221 s for 215 s. The 40 saved requests with a rigorous column: the 28
that solve give the same numbers (212 s for 218 s), the two refusals stay, and ten stop at the 50 s limit used here on both
versions, so they compare nothing.

## Limits

- At a reflux ratio of 0.2 to 0.35 with a condenser colder than that reflux allows, some columns (with half or
  five times CR-2's gas) end as "not reached". They are probably impossible too, but the stage solver does not reach the
  physical end there, so it is not shown. The message gives the closest column and advises more reflux. These answers take 10 to 40 s with four
  running at once (up to 25 s on `main`, which called them impossible without having shown it); the browser stops at 60 s.
- "The top gets colder with less distillate" is used only for the first and the last stage and only where the last three
  columns solved show it. It is an engineering argument, not a proof for a strongly azeotropic mixture.
- The numbers 0.1 % of the duty, 1 % of a component's feed, five halvings and twice the change are this project's choices.

## What the person must check

- The engineering sense of the three reasons in point 3 above and of the stabiliser advice in `docs/models/columns.md`.

## What the maintainer must decide

1. **A specification is called impossible only when the range is accounted for; otherwise "not reached".** Recommended: yes.
   Some requests that were (rightly or wrongly) refused as impossible now say "not reached".
