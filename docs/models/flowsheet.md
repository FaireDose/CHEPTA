# Streams, blocks and the flowsheet (layers 3 to 5)

How CHEPTA builds and solves a process. Each layer uses only the one below it
([ARCHITECTURE.md](../../ARCHITECTURE.md)):

- a stream is a flash result ([equilibrium.md](equilibrium.md));
- a block turns inlet streams into outlet streams;
- the flowsheet solver orders the blocks and converges the recycles.

As elsewhere, the header comment of each file is the authoritative statement.

## Streams (layer 3)

[`src/stream/stream.js`](../../src/stream/stream.js) (proposal 0006, step 1):

```js
CHEPTA.stream(sys, { flow_kmol_h: { ethanol: 40, water: 60 }, T_K: 351, P_kPa: 101.325 })
CHEPTA.stream(sys, { flow_kmol_h, P_kPa, H_kW })   // given enthalpy flow (P-H flash)
CHEPTA.stream(sys, { flow_kmol_h, P_kPa, S_kW_K }) // given entropy flow (P-S flash, release 0.6.4)
CHEPTA.stream(sys, { flow_kmol_h, P_kPa, VF })     // given vapour fraction
```

- **Always from a flash:** every stream is the result of `sys.flash`, so its phases and enthalpy
  are consistent with the model.
- **Enthalpy reference:** each component as an ideal gas at 298.15 K.
- **Empty streams:** a stream with zero flow carries only T and P.
- **Units:** K, kPa, kmol/h, kg/h, kW.

## Blocks (layer 4)

[`src/units/units.js`](../../src/units/units.js) (proposal 0006, step 2). Every block is registered
with the same shape, `registerUnit({ type, inlets, outlets, checkSpec, solve })`, and runs through
`runUnit`. `runUnit` checks:

- the ports;
- the specification;
- the component balance, which throws if it does not close;
- the energy balance, which is reported.

| Block | What it does |
|---|---|
| `feed` | A stream given by the user: `flow_kmol_h` or `flow_kg_h` and its state, as T and P, P and VF, T and VF, or (release 0.6.4, project format 13) **P with an enthalpy or an entropy**, which DWSIM's Material Stream and OMChemSim's streams also take (the maintainer, 2026-12-02): `P_kPa` with one of `H_kW` (total enthalpy flow, kW: the number a stream reports), `h_J_mol` (per mole), `S_kW_K` (total entropy flow, kW/K) or `s_J_molK` (per mole). A P-H or P-S flash (`phFlash`, src/equilibrium/flash.js), the same as for any stream with `H_kW`; the reference of the enthalpy is the stream's (ideal gas at 298.15 K, h = 0). The total and the molar forms are the same number (the total is the molar value times the feed's flow); any other pair, more than one energy value, `T_K` or `VF` with one, a missing `P_kPa` and a molar value on a feed without flow are refused (BAD_INPUT, or the status "too many specifications") |
| `mixer` | Adds streams; the outlet is flashed at the lowest inlet pressure (or a given one) |
| `splitter` | The same composition in every outlet, split by fractions, or by flow: `flow_kmol_h` or `flow_kg_h`, one total flow per outlet and exactly one `"rest"` (e.g. `[12, "rest"]`); negative flows and flows above the inlet are refused (BAD_INPUT). In a recycle, an inlet short of the asked flow is allowed while the loop iterates (the asked outlets share the inlet, the rest outlet is empty) and refused if the converged loop is still short |
| `separator` | Component splitter: a split fraction per component and outlet |
| `flash` | Flash drum: vapour and liquid outlets at the given conditions or duty; an inert solid leaves with the liquid (a slurry) |
| `heater` | Heater or cooler: outlet T, VF or duty; with an optional `sizing` (a utility and U), also the area and the utility's flow |
| `hx` | Heat exchanger between two process streams (ports `hot` and `cold`): one outlet T or VF, the duty, or the minimum approach; with U, the area (proposal 0013) |
| `valve` | Adiabatic pressure drop: the outlet pressure or the drop |
| `pump` | A liquid to a higher pressure: power = V ΔP / efficiency (0.75 if not given), V from the liquid densities of the liquid phase (a solid rides along, with the warning SLURRY) |
| `compressor`, `expander` | A gas to a higher or lower pressure (P_kPa, dP_kPa or the ratio): the isentropic outlet (P-S flash), then the isentropic efficiency (0.75 and 0.80 if not given); power out of an expander is negative |
| `product` | End of a stream |

Every block with a duty has an energy stream (kW, positive = heat in); the power of a pump, compressor or expander is a
work stream (`W-` and its id). **Energy streams** (proposal 0013, `energyStreams` of the document, format 4): an energy feed gives a heater or a
flash drum its duty, so it needs one specification fewer (a heater calculates its outlet temperature); a heater, drum or
separator can send its heat into a heater or drum. They are edges of the graph: they set the order, and a loop closed by
one is torn on its duty. In the editor, **Energy feed** in the palette places one on the drawing; dragged onto a
heater/cooler or a flash drum it connects (until then `to` is missing and the flowsheet is not ready). A block's own
energy stream can be taken out of the drawing (`"energy": false`): its duty is still calculated, listed and counted in
the energy balance. **Undo** and **Redo** (Edit group; Ctrl + Z, Ctrl + Y) take back and redo every change of the
flowsheet made in its workspace, 100 at most; the history lasts as long as the page.

**Heat-exchanger sizing** ([`src/units/heat-exchange.js`](../../src/units/heat-exchange.js), the reference in
[heat-exchangers.md](heat-exchangers.md)): zones along each side's temperature-heat curve, the arrangement's correction
F from effectiveness-NTU, U from a service, from film coefficients and a wall, or the user's.

**Degrees of freedom:** `specStatus` and `flowsheetStatus` count what each block needs, what is
given, and what is missing or extra. A flowsheet is solved only when every block is complete.

**Shown as "coming later" in the workbench:** compressor (after the mixture entropy, proposal 0013 step 6), reactors,
distillation and extraction. Reactors are designed in proposal 0010 (Draft).

### A unit's own property method

Every unit that calculates a fluid may have a property method of its own (the maintainer, 2026-12-29; `src/units/own-method.js`):

```json
{ "id": "K1", "type": "compressor", "spec": { "P_kPa": 470, "method": { "model": "PR" } } }
```

| Point | What holds |
|---|---|
| Keys | those of the flowsheet's `thermo`: `model`, `vapour`, `sets`, `prefer`, `mixing` |
| Without it | the flowsheet's method |
| Units | all but the splitter and the product, which calculate no fluid. The exchanger between two streams also takes `{ "hot": {...}, "cold": {...} }`, one side or both. The extraction keeps its own liquid method |
| A stream | keeps the method, the temperature and the phases of the unit it leaves (the maintainer, 2026-12-30), also through a splitter and to a product. Where that is not the flowsheet's method, the stream says so: `streams[id].method`, a row "Method" in the table |
| At the next unit | the same method: nothing is converted. Another one: component flows, pressure and enthalpy flow are kept, and the temperature is found by a P-H flash in the method of that unit, which reports the change |
| A temperature you give | is meant in the unit's own method, and it is the one the stream table shows |
| Several inlets of a splitter | one method: kept. Several: mixed in the flowsheet's |
| A tear stream | has the method of the unit it leaves from the first pass on; a guess is meant in it |
| Design specifications | a target on a stream reads the stream table |
| The same method as the flowsheet's | no border: the same digits as without |
| Crystals | go on where both methods hold the solid (`thermo.solids`); an equation of state refuses them |
| Refused | a state that the receiving method cannot represent, and a substance it has no model for (`src/thermo/method-scope.js`), where possible before the solve |

The answer: `blocks[id].method`, `blocks[id].state.boundary` (each converted inlet, with its temperature before and after), and `qualifications.block_methods` of a request, with the parameter sets. Heat targets, sizes and the cost take a block's streams in the block's method.

**Limit:** a method must know every component of the flowsheet, also those that never reach the unit; salts, acids and caustic are the exception: NRTL or Peng–Robinson work beside them and refuse only a stream that carries one ([electrolytes.md](electrolytes.md)). Example: `examples/own-method-co2-compression.chepta.json`. When to use it: [METHOD_SELECTION.md](../METHOD_SELECTION.md#another-method-in-one-unit).

## Flowsheet document (layer 5)

[`src/flowsheet/document.js`](../../src/flowsheet/document.js) (proposal 0006, step 4) holds the
components, the method (`thermo`), the blocks with positions, the streams and the solver settings.

- **Where it is kept:** project files of format 2 (format 4 with energy streams or the blocks of proposal 0013), with
  the schema in [../schema/project-5.json](../schema/project-5.json) ([project-2.json](../schema/project-2.json) for
  format 2).
- **Writing and solving it:** an AI assistant can write the document, check it with
  `CHEPTA.checkProject` and solve it with `CHEPTA.runFlowsheet`.
- **Mixing rule of an equation of state:** `thermo.mixing: "MHV1"` with `model` `"PR"` or `"SRK"` is "PR + gE (MHV1)" or
  "SRK + gE (MHV1)" (proposal 0018; `system({ model, mixing: "MHV1" })`); left out, the classical rule with k_ij. Each
  pair's NRTL parameters come from a set fitted inside the rule, else the databank's NRTL set, else g^E = 0 with a
  warning; a light gas with a polar liquid without a set is refused with the engine's reason. A project that uses it is
  written as format 7 ([schema/project-7.json](../schema/project-7.json)), and the Method page names the rule and lists
  each pair's source, or the refusal. The heat exchanger's own stream methods and the Charts workspace's equation list
  do not offer it yet.
- **Parameter sets:** `thermo.sets` and `thermo.prefer` choose a pair's set as in `system()`. In the workbench the
  flowsheet uses the Library's choice, as the diagrams and the flash do: the rule for every pair (each pair's default,
  fitted to data first, databank only) and a pair's own set chosen in a diagram's Inputs panel, where that set exists
  for the flowsheet's model (`calculatedFlowsheet` in [`src/ui/app-logic.js`](../../src/ui/app-logic.js)). Sets the
  document names itself win. Changing the choice calculates the flowsheet again; its results name the choice.

### Drawing the flowsheet in the workbench

To connect two blocks, drag from an outlet dot (a filled dot, where a stream leaves a block) to an inlet ring (a ring on
the left of a block); the rings that can take the stream light up while you drag. A recycle is the same: drag a later
block's outlet back to an earlier block, usually a mixer. A block's form lists the streams that come in, and **Add a
feed to this inlet** places a feed on an open inlet. (Moved from the block form, decision 2026-12-02-02.)

## Flowsheet solver (layer 5)

[`src/flowsheet/flowsheet.js`](../../src/flowsheet/flowsheet.js) (proposal 0006, step 3). It is
sequential modular:

1. **Order:** the loops are the strongly connected components (Tarjan 1972). They are calculated in
   topological order.
2. **Tear streams:** the streams marked `tear: true`. Otherwise, the smallest set of streams whose
   removal breaks every cycle (as in pyomo.network, after FOQUS).
3. **Convergence of the tear streams' component flows**, `solver: { method, tolerance, maxIterations }`:
   - `broyden` (default): Broyden's quasi-Newton method on all tear flows together (as
     scipy.optimize.broyden1);
   - `wegstein`: Wegstein per flow with q bounded to [−5, 0] (as pyomo.network);
   - `direct`: direct substitution.

   **The accelerated step keeps every component flow non-negative** (decision 2026-12-02-03). A Broyden or Wegstein
   guess in which a tear's component flow would be negative is moved back toward the pass's result, along the same
   direction, until every such flow keeps at least 1 % of its value in that result (the fraction-to-the-boundary rule
   of interior-point solvers, IPOPT's `tau_min` 0.99; DWSIM's simultaneous adjust shortens its step the same way). A
   flow the pass gives as zero, or a negative trace below 0.1 times the tolerance of its tear's flow, takes zero
   without shortening the step. Each bounded step is in the loop's `safeguards` (action `"bounded"`, the factor, the
   flows that would have been negative); traces are counted in `negligibleNegative`. Convergence is still judged on an
   unmodified pass, and the balance is checked as before. Only component flows are bounded: a tear's temperature and
   pressure are those of the pass's result, never extrapolated, and duties and enthalpies keep their sign.
4. **Fail loudly.** A loop that does not converge throws NO_CONVERGENCE, naming the loop, its tear
   streams and what usually helps. So does:
   - a recycle that grows without bound;
   - a converged flowsheet whose overall component balance does not close (within 1000 times the recycle tolerance).
5. **The plant's balance on its own tolerance** (decision 2026-11-18-02), `solver.balanceTolerance` (default 1e-4):
   each component's |feeds + generated - products| within that fraction of the total fresh feed, whatever the recycle
   tolerance, as COFE keeps a "Mass balance relative tolerance" beside its "Recycle relative tolerance". Beyond it the
   strict mode (`strictRanges`) refuses and the default mode warns (`balance.warnings`), naming the components and
   amounts: check the specifications first (a product given by its flow above what is fed or formed, a feed in excess
   with no way out).
6. **Columns restarted from their last answer** (proposal 0027, (a)), `solver.columnRestart`: `"previous"` (the
   default) starts each rigorous column from its own last answer in the run (its stages' flows and temperatures, and
   the free variables its design specifications found) in the next pass of its loop, the Jacobian passes and the next
   design-specification solve, with Newton stopped early when it does not converge from there; then the column's own
   cold path, unchanged. `"cold"` starts every column from its own start every time (the path of 0.6.2). As Aspen
   Plus, which by default "use[s] any available previous results as an initial guess" (User Guide 10, ch. 5,
   "Reinitializing Calculations"). The last answers are kept for the run only, not in the project file.
   `solver.coldColumns` (decision 2026-12-02-02) names the columns that start from their own start every time in that
   run, the others following `columnRestart`: the workbench's **Restart from the beginning** of one column sends it for
   one run. A name that is not a block of the flowsheet is refused.
   **From one solve to the next** (decision 2026-12-02-02): a request's result gives each rigorous column's last
   profile in `run.column_starts` (outside the answer); given back as `input.column_starts` of `solve_flowsheet`
   (`solveFlowsheet(sys, fs, { columnStarts })`), each is that column's start in the next solve, as its last answer in a
   recycle would be. A profile that does not fit the column now (another number of stages or of components) is left
   out, and the column starts from its own start; a column named in `coldColumns`, or a run with `columnRestart:
   "cold"`, ignores it. A start only: the answer is the same within the tolerances, and `column_starts` is not in the
   reproduction's input hash. The workbench keeps these profiles in memory (not in the project file, so a file stays
   small and an answer never depends on a hidden start), one per column, with a key of what it was solved for: the
   components, the flowsheet's method, the column's mode, configuration, stages, feed stage, condenser, reboiler,
   liquids and its own method. A column whose key changed starts from its own start; one whose numbers changed (reflux,
   flows, specifications) starts from its kept profile, which is when it saves time.
7. **Timing and a time limit** (proposal 0027, (b) and (c)). Every solve has its timing, in seconds: per block (the
   calculations and their time), per pass of each loop (its time and its slowest block) and per design-specification
   solve (the varied value, the passes, the time, the outcome); `result.timing` (not enumerable: not part of the
   answer, which stays the same from run to run), and `run.timing` in a request's result. `solver.timeLimit_s` stops
   the solve with `OUT_OF_TIME` once it has passed (checked before every block and between a column's Newton
   iterations), naming the block, the loop's iteration and its last change, the design specification's solve, its
   varied value, the bracket and the best point so far (`error.details.best`, to give as `vary.guess`), and where the
   time went. No partial answer is returned.
   In the workbench (release 0.6.4): the Method page's **Solve settings** has the **Time limit** in seconds (empty:
   none; a page that cannot calculate in the background: 60 s); where the columns start is no setting there (`columnRestart` stays for project files and the API). When the limit passes, the drawing shows where the solve stopped (the block, the recycle and its pass,
   the design specification's solve and its value) and the best point so far, with **Use as start**. Each rigorous
   column's form has **Restart from the beginning**: it solves the flowsheet again at once with that column in
   `coldColumns` for that one run and drops the profile kept for it; the other columns start from their last answers,
   and the canvas and the Results panel say which column was restarted. A request's own `limits.time_ms`, which ends the worker from outside,
   reports the same design-specification progress in its `OUT_OF_TIME` message (CHEPTA-Lab's request 18).

   | Where it runs (decision 2026-12-29-08) | No limit given | `solver.timeLimit_s` saved in the flowsheet | `limits.time_ms` given |
   |---|---|---|---|
   | On the screen, in the background | none; Stop ends it | that one, also above 60 s | – |
   | On the screen, a page without workers | 60 s | that one | – |
   | Command line, requests, assistants | 60 s | that one, also above 60 s | always that one; `null`: none |

   While it solves, the screen shows the time and the place: the design specification's try, the recycle and its round, the unit. "Not finished"
   (stopped by the person or by the limit) and "Did not converge" are two different messages.
8. **The exchangers' duty predictor** (decision 2026-12-01-01; always on, with no user switch: decision 2026-12-02-01) lets
   a heat exchanger given by its minimum approach (`dTmin_K`), in counterflow with no pressure drop on either side,
   guess its duty first, as the two-stream form of the composite-curve (pinch) construction: the smallest over T in
   [T_cold,in, T_hot,in − ΔT] of H_hot,in − H_hot(T + ΔT) + H_cold(T) − H_cold,in, from the two inlets' T-P states.
   The guess is kept only when the full-zone profile at that duty gives the approach within 1e-4 ΔT; otherwise the
   duty search of 0.6.3 runs unchanged (the automatic fallback). The block's
   `sizing.approach.predictor` says which path gave the answer: `"accepted"`, `"rejected"` (the search),
   `"off"` or `"not-applicable"`. The guess's samples record no range warnings; a kept result carries those of its own
   full-zone profile.

## Design specifications (proposal 0022)

[`src/flowsheet/design-specs.js`](../../src/flowsheet/design-specs.js). A design specification varies one number of a
block's specification, within bounds, until one quantity of a stream or block reaches a value: the make-up that keeps a
recycle at 100 kmol/h, the ethanol feed that holds a product's purity, the heater duty that brings a stream to its bubble
point. It is a list in the flowsheet document, `designSpecs`, not a block:

```json
"designSpecs": [{ "id": "DS1",
  "vary":   { "block": "F2", "key": "flow_kmol_h", "component": "water", "min": 0, "max": 500, "guess": 20 },
  "target": { "stream": "S7", "quantity": "flow_kmol_h", "value": 100 },
  "tolerance": 1e-6 }]
```

| | |
|---|---|
| Varied (`vary.key`) | feed: `flow_kmol_h`, `flow_kg_h` (with `component`: that component's flow; without: the total flow, the composition kept), `T_K`, `P_kPa`; splitter: `fractions`, `flow_kmol_h`, `flow_kg_h`, one outlet (`index`, from 0; not the "rest"); heater: `T_K`, `duty_kW`; flash drum: `T_K`, `P_kPa`, `duty_kW`; column (CHEPTA-Lab's request 16): a number its specification gives and its mode uses: rigorous distillation `reflux_ratio`, `boilup_ratio`, `distillate_kmol_h`, `bottoms_kmol_h`, `condenser_duty_kW`, `reboiler_duty_kW`, with the vapour + liquid condenser also `condenser_T_K`, `vapour_distillate_kmol_h`, `vapour_share`, and `side_draws` (`index`: that draw's `flow_kmol_h`); shortcut `reflux_ratio`, `reflux_over_minimum`, the two key recoveries; absorber or stripper `stage_duties_kW` (`index`) and a reboiled stripper's own specification. A number the column does not give is refused (varying it would add a specification); each solve starts the column from its answer at the nearest solved point |
| Bounds | `min` and `max` are required; `guess` is the start (default: the value in the spec; a key left out of the spec is then given by the guess) |
| Target (`target.quantity`) | a stream's `flow_kmol_h`, `flow_kg_h`, `component_flow_kmol_h`, `component_flow_kg_h`, `mole_fraction`, `mass_fraction`, `T_K`, `VF`; a block's `duty_kW`; `ratio_of` (another quantity of the same form) makes the value a ratio |
| Tolerance | relative to the value (absolute for a mole or mass fraction and VF, and for a value of 0); by default 1e-6, or 100 times `solver.tolerance` where that is looser; a tolerance you give is used as given, with a warning in the result when it is tighter than 100 times `solver.tolerance` (the maintainer, 2026-11-14) |
| Limits | `solver.designSpecIterations`: a number (Brent's or Broyden's solves) or `{ bracket: 8, solve: 50 }` |

How it is solved: an **outer loop of whole solves** around the sequential solver, each with its recycles converged and its
tear streams started from the previous solve's answer. In these solves a recycle is accepted from its second pass on,
and only where the error left, estimated from the rate of the last two passes, is below `solver.tolerance` too: a slow
loop started from a nearby answer would otherwise stop at once with the old answer. One specification: the guess and a step of 1 % of the range (at least 100 times `solver.tolerance` of the input's
value, at most a quarter of the range; the same for the finite-difference Jacobian of several),
then one secant step (a bound itself where the root it estimates lies beyond it), then doubling steps towards the side
where the residual falls (at most 8 solves), then the bounds (the other bound at once when the target came closer all
the way to one bound without crossing); inside the bracket,
Brent's method (Brent 1973, chapter 4; as scipy.optimize.brentq), which never leaves it. Several: Broyden's method on
the residuals, the variables scaled to their bounds and kept inside them, started with a finite-difference Jacobian.

The answer lists `designSpecs` (each with the varied value, the target asked and reached, its residual and tolerance,
the method and the solves) and writes the varied value into `blocks[id].spec`, so a plain forward solve reproduces it.
The request format adds `checks.design_specs`. `flowsheet_status` counts each specification as one input freed and one
target given (the degrees of freedom are unchanged) and lists them; it warns when a guess differs from the value given.

Failures (every one throws; no partial answer):

| Case | Code | The message says |
|---|---|---|
| no sign change between the bounds | NO_CONVERGENCE, `reason: "unreachable"` | "not reachable in [min, max]" with the nearest value and where (`details.nearest`), then the target at both bounds and at the start, e.g. "DS1: the total flow of S6 is 262.404 kmol/h at the flow of Water in F2 = 0 kmol/h, ... and 1890.06 kmol/h at 500 kmol/h; 100 kmol/h is not reachable ..." |
| an inner solve fails (a recycle, a block refusing) | the inner error's code | the specification, the varied value where it happened, the solve |
| Brent's or Broyden's limit | NO_CONVERGENCE, `reason: "limit"` | the bracket and the residual reached |
| the target has no value (a fraction of a stream with no flow) | NO_CONVERGENCE, `reason: "undefined"` | where; narrow the bounds |
| the bracket closes on a jump | NO_CONVERGENCE, `reason: "discontinuous"` | where the target jumps |
| several: an input that moves no target, two that act alike, a target beyond the bounds | NO_CONVERGENCE, `no_effect`, `singular`, `unreachable` | which input, which bound |
| malformed: unknown key, bounds missing or reversed, a stream or block that is not there, a guess outside the bounds, an input varied twice or fixed by an energy stream | BAD_INPUT | the field, before anything is solved |

Checked in [`test/design-specs.test.js`](../../test/design-specs.test.js): the make-up of a separator loop against its
closed form and against `scipy.optimize.brentq` and `root` ([`validation/python/reference_design_spec.py`](../../validation/python/reference_design_spec.py));
two specifications together; a ratio; a heater duty that meets the bubble point against the heater given VF = 0; an
ethanol feed that holds an ethyl acetate product's purity inside an NRTL recycle (CHEPTA-Lab's request 15); every failure.

**In the workbench** (release 0.6.4, [decision](../decisions/2026-12-02-02-workbench-catch-up.md)): the Flowsheet
workspace has a **Design specs** view of its own: the canvas's Design specs tab, beside the Drawing and the Table, also
opened by the Setup group's Design specs button ([`src/ui/design-specs-view.js`](../../src/ui/design-specs-view.js), its
logic in [`src/ui/design-specs-logic.js`](../../src/ui/design-specs-logic.js)); in the classic layout of
`CHEPTA.app` the button shows it in place of the drawing. It is the one place to add, edit and remove them, one card
per specification. Each specification has: a name (optional); **Vary**: the
block, the input (only those the engine takes: a number the block's specification gives, a feed's flow of one component
or its total flow, a splitter's outlet that is not the rest, a column's numbers of its mode, a side draw or a stage duty
by its entry; not a duty that comes from an energy stream), the lowest and highest values and the start (empty: the
block's own value); **Until**: the stream or block, the quantity, the component where it needs one, a value or a ratio
to another quantity, and the value to reach; and the tolerance (empty: the default). Temperatures, pressures and duties
are in the workbench's units; flows in kmol/h or kg/h. A block or stream that was deleted, an input the block no longer
gives, or reversed bounds are named on the page before the solve. After a solve, each specification shows whether it is
met, the value reached and asked, the varied value and the number of solves, on its page and in the Results panel. A
refusal (out of reach, with the nearest value and the target at both bounds; the limit; no value; a jump; an input with
no effect; two inputs alike; stalled) is put into plain words above the canvas's tabs, with what to do and the engine's own
message under it; where the solve has a best point, **Use as start** gives it to each specification as its start. A
project file keeps the list (format 10).

A worked example to open in the workbench (File > Project):
[`examples/design-spec-ethyl-acetate.chepta.json`](../../examples/design-spec-ethyl-acetate.chepta.json): ethyl acetate
and water with an ethanol make-up, a flash drum whose vapour is the product and whose liquid is recycled with a purge;
the design specification PURITY finds the ethanol make-up (about 1.46 kmol/h, from a start of 10) that holds the product
at 95 mass % ethyl acetate.

## How the solver is checked

- **Tests:** [test/stream.test.js](../../test/stream.test.js), [test/units.test.js](../../test/units.test.js) and
  [test/flowsheet.test.js](../../test/flowsheet.test.js) check the pieces.
- **The flowsheet test suite** ([../FLOWSHEET_TESTS.md](../FLOWSHEET_TESTS.md),
  [test/flowsheet-suite.test.js](../../test/flowsheet-suite.test.js)):
  - the Cavett problem against published solutions;
  - 16 generated recycle flowsheets against an independent equation-oriented solution (scipy and
    thermo);
  - relations every correct solver must satisfy: tear choice, method, order, scaling and balances.
  - Every case uses the method chosen by [../METHOD_SELECTION.md](../METHOD_SELECTION.md). The
    suite runs in CI on every pull request; regenerate the reference only when the suite itself
    changes.
- **Excel exports:** the "Excel concept model" export is checked in LibreOffice
  ([../EXCEL_CONCEPT_CHECK.md](../EXCEL_CONCEPT_CHECK.md)).
