# 0031: Plant utility targets (pinch analysis) and tube-side rating of exchangers

- **Status:** Accepted (the maintainer, 2026-12-03: decisions 1-8 as recommended, and #9, the manual network design step, added)
- **Author(s):** CHEPTA maintainers (drafted with an AI assistant, worker session of 2026-12-03)
- **Discussion:** this pull request
- **Roadmap item:** not on the roadmap yet. Proposed as **A6c** (unit operations, after proposal 0013) and as input
  to **E1/E3** of the cost track (exchanger area, utilities); release 0.7 (the maintainer, 2026-12-03), moved to 0.8 (the maintainer, 2026-12-08; decision 2026-12-09-01). It answers gap 7
  of the outside design review (`reports/advanced-design-review/REVIEW.md` on the coordinator's branch): "(a) plant hot
  and cold utility targets by the heat cascade (pinch analysis) over all heaters and coolers; (b) tube-side film
  coefficient (Gnielinski) and pressure drop (Colebrook)".

## Problem

CHEPTA sizes and rates one exchanger at a time (proposal 0013): enthalpy zones along the real T-H curves, the internal
pinch of that exchanger, the area from a U, rating of a given area. Two things are missing.

1. **No plant-wide view of heat.** A solved flowsheet lists the duty of every heater, cooler, condenser and reboiler,
   but nothing says how much of that steam and cooling water the process could do without, at what temperature the
   heat recovery is limited (the pinch), or which heater sits where it should not. A student cannot check a
   flowsheet's energy use; a designer cannot compare two routes on energy before costing them (track E).
2. **U is given, never calculated from the stream.** The film-coefficient route of 0013 takes h from Table 1.1 of
   Lienhard and Lienhard (single examples of orders of magnitude), so the area from it can be far off, and nothing
   gives the tube-side pressure drop. `docs/models/heat-exchangers.md` already says coefficients from the stream's
   properties and the geometry (Lienhard and Lienhard, chapters 7-9) are "proposed for later". This is that proposal
   for the tube side; the shell side is stated as not covered, with the reason.

## Architecture: three layers

The maintainer (2026-12-03): "this will be only a visual for the pinch method inside the simulator ... then the agent can
use this pinch, optimize then the worksheet with the cost and rules of thumb". So the work is split:

1. **Engine (layer 5 for the targets, layer 4 for the tube side).** Numbers and curve data through the API
   (`utilityTargets`, `tubeSide`); no design decisions: it never adds, removes or matches an exchanger, never changes
   the flowsheet. The tube side is a calculation like any other U.
2. **Workbench: the view, and a manual network design** (the maintainer, 2026-12-03, Part C). The composite and grand
   composite curves, the targets against current use, the pinch, the stream list; and a skilled engineer or graduate
   places exchangers on the curves and on a grid diagram, sees the consequences, saves the design. Every number comes
   from the engine; the view draws. Short labels, the manual explains.
3. **Agents (CHEPTA-Lab, roadmap track G, with the cost track E; proposal 0032 in preparation).** They read the targets,
   propose and compare exchanger networks and changes to the flowsheet, optimise with cost, and apply rules of thumb.
   They start from a design saved by a person (Part C) or from nothing. **Not built in this proposal**: a later
   proposal, network design by agents.

**What the engine exposes for the agents** (all in the result of `utilityTargets`, recomputable on any variant of the
flowsheet, with stable stream ids `<block>:<side>`): each stream's segments (T, duty); the cascade and the grand
composite curve; for each utility block its duty above and below the pinch; for each process-to-process exchanger
(`matches`) its duty, its hot side's and cold side's position against the pinch, and the heat it transfers across the
pinch (`cross_pinch_kW`, zero for a match entirely on one side); the per-exchanger minimum approach from 0013's zones.

**Rules of thumb the agent layer will need** (for the later proposal; sources found in this session, or marked):

| Rule | Source |
|---|---|
| Do not transfer heat across the pinch: no cooler above it, no heater below it, no match across it | Northwestern wiki, "Pinch technology"; it also says "in some cases transfer across the pinch is necessary to produce the optimal network" (cost trade-off) |
| ΔTmin per match typically 5-30 °C, chosen by the capital-energy trade-off | Northwestern wiki (quoting Towler and Sinnott 2013) |
| At the pinch, a match above it needs CP_hot ≤ CP_cold, below it CP_hot ≥ CP_cold; split a stream when no match fits | Northwestern wiki, worked example ("Above Pinch CPh ≤ CPc", "Below Pinch CPh ≥ CPc") |
| Few exchangers: "minimizing the size and quantity of heat exchangers plays a large role in decreasing capital costs" | Northwestern wiki, "Pinch technology" |
| Limit stream splits and loops ("lest an unfeasible amount of stream splits and loops be generated") | Northwestern wiki, "Computer tools for HEN design" |
| Minimum number of units (streams + utilities − 1 per side of the pinch) | J. G. Mann, dissertation, Virginia Tech (1999), equations 3.2 and 3.3 (found for step A5, 2026-12-29); a guide, not a limit |
| A minimum duty or area per exchanger; no chains of very small exchangers on one stream | engineering judgment, to be sourced |
| Keep degrees of freedom for control: a bypass on a process-process exchanger, a trim utility exchanger after a recovery exchanger, a margin on the area | engineering judgment, to be sourced |
| A minimum approach in each match not below the plant's ΔTmin (each exchanger's internal pinch, 0013) | follows from the targets' definition; checked by the engine already |

## Proposal

### Part A. Utility targets of a solved flowsheet

```js
CHEPTA.utilityTargets(result, {          // result: a solved flowsheet (runFlowsheet / solveFlowsheet)
  dTmin_K: 10,                           // default 10 K (below)
  exclude: ["R1"],                       // block ids left out, besides the default exclusions
  include: ["R2"],                       // a block excluded by default, taken in (an isothermal reactor's duty)
}) → {
  dTmin_K, hot_utility_kW, cold_utility_kW,
  pinch: { T_shifted_K, T_hot_K, T_cold_K } | null,     // null: a threshold problem (one utility only)
  current: { hot_kW, cold_kW, excess_hot_kW, excess_cold_kW },
  streams: [{ id, block, kind: "hot" | "cold", T_supply_K, T_target_K, duty_kW,
              segments: [{ T_from_K, T_to_K, duty_kW }], included: true, reason }],
  cascade: [{ T_shifted_K, surplus_kW, heat_flow_kW }],
  composite: { hot: [[H_kW, T_K], ...], cold: [[H_kW, T_K], ...] },     // the cold curve shifted to touch at dTmin
  grand: [[H_kW, T_shifted_K], ...],
  blocks: [{ block, duty_kW, above_pinch_kW, below_pinch_kW, note }],  // where each utility block sits
  matches: [{ block, duty_kW, hot_side: "above" | "below" | "across", cold_side: ..., cross_pinch_kW, dT_min_K }],
  notes, warnings
}
```

**1. Streams, extracted from the result.** One stream per block that changes a process stream's enthalpy by heat:

| Block | Stream | Supply → target |
|---|---|---|
| Heater / cooler (also with a utility, 0013) | the process side | inlet → outlet |
| Two-stream exchanger (`hx`) | both sides, as two streams | each inlet → its outlet |
| Flash drum with a duty | the feed | inlet → the drum's T and P (the combined outlets) |
| Column condenser | hot: the top stage's vapour | its dew point → the condenser's outlet (from the column's `profile`) |
| Column reboiler | cold: the liquid leaving the last stage | → the reboiler's outlet (vapour and bottoms) |
| Energy stream from one block to another (0013) | both blocks, as above | |

- **Not constant cp.** Each stream's T-H curve comes from CHEPTA's own P-H flashes of that stream (the same flash as
  the block; pressure linear in H between inlet and outlet when there is a pressure drop), so a condensing or boiling
  stream carries its latent load at its real temperatures. The curve is cut into **linear segments** by the criterion
  of Westphalen and Wolf Maciel (1999): an interval is halved at its mid temperature while the enthalpy at the mid
  temperature differs from the mean of the two ends' enthalpies by more than a tolerance (1 % in their case study); each
  segment is then one constant-CP "stream" of the classic problem table. Their case shows why: on the 4-stream example
  of Linnhoff et al. (1982) with a phase change, the constant-CP problem table gives a hot utility of 20 000 kJ/h, the
  segmented one 5 883 kJ/h ("an error of 240% for the hot utility").
- **Left out by default, with the reason in `streams[].reason`:**
  - reactors (conversion, yield, equilibrium, Gibbs, CSTR, PFR): their duty includes the heat of reaction, which is not
    a stream's sensible and latent load. An isothermal reactor can be taken in with `include`, as a source or sink at
    its temperature (one segment of zero temperature change, spread over 0.1 K so the cascade has an interval);
  - pumps, compressors, expanders, valves (work, not heat) and the Pipe's heat to the surroundings;
  - the component separator's duty (no physical path from inlet to outlet);
  - a block with |duty| below 0.1 % of the sum of all |duties| ("negligible"; shown, not counted); `include` takes such a block back.
- **Process-to-process exchangers already present are taken in, both sides,** as the standard extraction does: the
  target is for the process, not for the network it happens to have. `current` therefore counts only the heaters,
  coolers, condensers, reboilers and duty-bearing drums (the utilities actually used); `excess_hot_kW` is current
  minus target. Keeping an existing exchanger fixed is a later option (below).

**2. ΔTmin.** Chosen by the user; **default 10 K**, the value of the example of Linnhoff et al. (1982) as reproduced by
Westphalen and Wolf Maciel (1999, Table 1 and text), inside the range "typical choices ... between 5 °C and 30 °C"
quoted from Towler and Sinnott (2013) by the Northwestern University Process Design wiki. One ΔTmin for the plant in
this step; per-stream contributions (a gas against a liquid) later.

**3. The problem table (heat cascade).** Hot segments shifted down by ΔTmin/2, cold segments up by ΔTmin/2; the shifted
temperatures sorted into intervals; in each interval the surplus Σ CP_hot − Σ CP_cold times the interval's width;
the surpluses cascaded from the top; the hot utility is the amount that makes every heat flow non-negative, the cold
utility what is left at the bottom, the pinch where the heat flow is zero (the six steps as written by Westphalen and
Wolf Maciel, 1999, and by the Northwestern wiki, "Problem table method"). Exact for piecewise-linear streams: no
iteration, no tolerance besides the segmentation's. A **threshold problem** (no zero flow inside the range: only hot
or only cold utility needed) gives `pinch: null` and says so.

**4. Composite curves and the grand composite curve** come from the same intervals (the cascade's heat flow against
the shifted temperature is the grand composite curve). The workbench draws them.

**5. Where each utility block sits.** For every heater, cooler, condenser and reboiler: the part of its duty above and
below the pinch (on the shifted scale). A heater below the pinch or a cooler above it is marked ("energy should not be
transferred across the pinch", Northwestern wiki, "Pinch technology"). The same for each process-to-process
exchanger (`matches`): the heat it carries across the pinch. It is information for the user and the agents, not a
redesign.

**6. Several utilities (steam levels, cooling water, refrigeration): a later step of this proposal, recommended for
0.7.x after steps A1-A2.** The grand composite curve gives, for a utility at a given temperature, the most it can
supply or take; steam levels come from IAPWS-IF97 (saturation temperature at the user's pressure), cooling water and
refrigeration from the user's temperatures. Prices stay with track E. Step A1 gives one hot and one cold utility,
the classic target.

### Part B. Tube-side film coefficient and pressure drop

```js
CHEPTA.tubeSide(sys, {
  stream,                                // a process stream (one fluid phase)
  tubes: { D_i_m: 0.0157, D_o_m: 0.01905, length_m: 4.88, per_pass: 120, passes: 2, roughness_m: 1.5e-6 },
  T_wall_K,                              // optional; else iterated from the two films (below)
}) → { h_W_m2K, Nu, Re, Pr, regime: "laminar" | "transition" | "turbulent", f_darcy, velocity_m_s,
       dP_kPa: { friction, returns, total }, notes, warnings }
```

and, in the U of 0013, a fourth route beside service, table films and the user's U:

```js
U: { film: { hot: { tubeSide: { tubes: {...} } }, cold: { h_W_m2K: 1500 }, wall: {...} } }
```

With it, `exchangerArea` and `exchangerRating` evaluate h on the tube side **zone by zone** (each zone's mean T and
P), refer U to the tube's outside area (the inside film multiplied by D_o/D_i), and report the tube-side pressure drop
(replacing the given one for that side). In design mode the tube count per pass and the passes are given (they set the
velocity) and the length follows from the area; in laminar flow, where h depends on the length, the two are iterated.

**Correlations (Lienhard and Lienhard, A Heat Transfer Textbook, 6th ed., 2024, chapter 7, opened 2026-12-03):**

- **Turbulent, 2300 ≤ Re_D ≤ 5×10⁶ and 0.6 ≤ Pr ≤ 10⁵:** Gnielinski,
  Nu_D = (f/8)(Re_D − 1000) Pr / (1 + 12.7 √(f/8) (Pr^(2/3) − 1)), eqn. (7.41), p. 369, with the smooth-tube friction
  factor of Filonenko, f = 1 / (1.82 log₁₀ Re_D − 1.64)², eqn. (7.42). "Reproduces more than 90% of the liquid data
  examined to within ±20% and is even more accurate for gases"; for uniform wall temperature or uniform heat flux.
  Outside 0.6 ≤ Pr ≤ 10⁵ or above Re 5×10⁶: refused with the range (or, in the default range mode, extrapolated with a
  warning, as every CHEPTA correlation does).
- **Variable properties:** liquids, Nu × (μ_b/μ_w)^n with n = 0.11 heating, 0.25 cooling, for
  0.025 ≤ μ_b/μ_w ≤ 12.5, eqn. (7.44); gases, Nu × (T_b/T_w)^n with n = 0.47 heating, 0 cooling, for
  0.27 ≤ T_b/T_w ≤ 2.7, eqn. (7.45), p. 371. The wall temperature comes from the series of resistances of the zone
  (a fixed point on T_w, a few steps), unless given.
- **Laminar, Re_D < 2300:** the average Nusselt number of a thermally developing flow in an isothermal tube,
  Nu_D = 3.657 / tanh(2.264 Gz^(−1/3) + 1.7 Gz^(−2/3)) + 0.0499 Gz tanh(Gz^(−1)), eqn. (7.29), p. 362, Gz the Graetz
  number over one pass's length (eqn. 7.26); its long-tube limit is 3.657 (eqn. 7.23). An exchanger's wall is not
  isothermal: a note says so.
- **Transition, 2300 ≤ Re_D < 3500:** Gnielinski still applies by its stated range ("right down to turbulent
  transition"), with the warning `FLOW_TRANSITION` (the same band as the Pipe's friction factor, DOE-HDBK-1012/3-92,
  p. 19, so CHEPTA has one definition of transition).
- **Wall roughness** is not credited to h (smooth-tube Gnielinski; Lienhard eqn. 7.49 for fully rough tubes is a later
  option): a rough tube's h is higher, so the area is on the safe side.
- **Pressure drop:** Darcy, ΔP = f (passes · L / D_i) ρ v²/2, with the friction factor of the Pipe block (64/Re,
  Churchill 1977 in transition, Colebrook above; `src/units/pipe.js`, already validated against `fluids`), corrected
  for variable properties by eqns. (7.46)-(7.47), p. 371; plus one return bend per pass after the first, Leq/D = 50
  ("Return bend", DOE-HDBK-1012/3-92, Table 1, p. 34; the Pipe's `FITTINGS`). Nozzles and channels are not counted
  (a note).
- **Single phase only.** A zone where the tube-side stream is vapour and liquid is refused (`TWO_PHASE_TUBE_SIDE`:
  "give your own h for the condensing or boiling side"); condensation and boiling in tubes are later.

**Transport properties.** Every one of CHEPTA's 177 components has liquid and low-pressure vapour viscosity and
thermal conductivity records (checked 2026-12-03), and water has the IAPWS transport releases. Mixtures:
- gas viscosity by Wilke's rule (already in `src/units/kinetic-reactors.js`), gas conductivity by Mason and Saxena,
  k_m = Σ x_i k_i / Σ_j x_j φ_ij with Wilke's φ_ij, Lienhard and Lienhard eqns. (11.119a-c), p. 697 ("accurate to about
  ... 4% for mixtures of nonpolar gases"). The records are low-pressure values: above 10 bar a warning
  `LOW_PRESSURE_TRANSPORT` (a dense-gas correction is later);
- liquid viscosity by the logarithmic mole-fraction rule the Pipe and sizing already use;
- **liquid mixture conductivity: no open source opened yet.** Step B1 starts by finding one (DATA_RULES order; the
  `thermo` library's implementations name their articles, to be checked for open copies). Until then a liquid with
  more than one component above 1 mol % is **refused** with the reason (`NO_OPEN_METHOD`: "no open mixing rule for the
  liquid's thermal conductivity yet; give k_W_mK"), and the user's `k_W_mK` (and `mu_Pa_s`, `cp`) override the records.

**Shell side: not covered.** Kern's method rests on a friction chart and j-factor curves from Kern's *Process Heat
Transfer* (McGraw-Hill, 1950); Bell-Delaware on correction-factor charts from Bell's 1963 University of Delaware report
and the *Heat Exchanger Design Handbook*. The open `ht` library (MIT) implements both (`dP_Kern`, `Kern_f_Re`,
`baffle_correction_Bell` ...), but as splines digitized from those books: an open library shipping a handbook's table
does not make it open (AGENTS.md, rule 1.4). Bell's 1963 report may be readable for free (a university bulletin); that
search is a later step. The open option found: Žukauskas's correlation for an ideal tube bank in crossflow,
Nu_D = C Re_D^n Pr^(1/3) form, Lienhard and Lienhard section 7.6, eqn. (7.69), p. 393, which has no baffle leakage
and bypass corrections and would over-predict a real shell. **Meanwhile the user gives the shell-side h** (their own,
or Table 1.1 as today), and the result says the U is "tube side calculated, shell side given".

### Part C. Manual network design on the curves (the maintainer, 2026-12-03)

"The interface should have also possibility for a skilled engineer or graduate because you learn this in university
to add on the curves the heat exchangers so you have a feeling how it works and present to your manager. after that
you can optimize with an agent. this should be of course be possible to save in the document ... be sure you add also
the build of the HE s on the curves themselves."

**a. Where the person places exchangers: both views, because they show different things.**
- **On the composite curves themselves** (asked explicitly): each placed exchanger is drawn as the matched segment of
  its hot stream and of its cold stream, a band over the duty it takes, labelled with its id; utility exchangers as
  bands against the hot or cold utility. This is what gives the feeling for the method and what one shows a manager:
  how much of the overlap is used, where the heaters and coolers sit against the pinch.
- **On the grid diagram** (the standard network editor: hot streams left to right at the top, cold streams right to
  left below, the pinch as a vertical line, an exchanger as two circles joined across a hot and a cold stream). The
  composite curves merge the streams, so on them one cannot pick which stream meets which, nor show a split, nor the
  order of exchangers along a stream; the grid can. Placing is done on the grid (pick a hot stream, a cold stream,
  the duty or one outlet temperature, the position along each stream); the curves follow. Dragging a band on the
  curves to change a duty is a convenience of the same model.

**b. What the engine computes for each placed exchanger, and the view shows** (layer 5,
`CHEPTA.evaluateNetwork(targets, network)`, on the streams' own segmented T-H curves of Part A):
- duty, inlet and outlet temperatures of both sides (from each stream's curve at the exchanger's position);
- the minimum approach along the exchanger (zones, as 0013), with a warning below ΔTmin and an error at a temperature
  cross (never a silent result);
- the heat it moves across the pinch;
- for the network: the utilities that remain (the parts of streams no exchanger covers) against the targets; the
  number of units against the minimum. The minimum-units formula is still "to be sourced" (Architecture table): until
  an open source is found, the count is shown alone, without a minimum;
- optionally the area of each exchanger with a U (0013's routes), for the cost track.

```js
network: {
  dTmin_K: 10,
  exchangers: [
    { id: "X1", hot: "E3:hot", cold: "E1:cold", duty_kW: 1200, hot_after: null, cold_after: null },
    { id: "X2", hot: "E3:hot", cold: "R2:cold", T_hot_out_K: 380.0, hot_after: "X1" },   // sequence along E3
    { id: "C1", hot: "E3:hot", utility: "cold", hot_after: "X2" }                       // the rest to cooling
  ],
  splits: [{ stream: "C4:cold", branches: [0.6, 0.4] }]
}
→ { exchangers: [{ id, duty_kW, hot: { T_in_K, T_out_K }, cold: {...}, dT_min_K, cross_pinch_kW, warnings }],
    remaining: { hot_utility_kW, cold_utility_kW }, targets: { ... }, units: { count }, uncovered: [...] }
```

**c. Saved in the project.** The flowsheet's `heatIntegration.network` (the object above) is saved with the project
and reopens the same: the streams are matched by their stable ids (`<block>:<side>`); a stream that has disappeared
after a flowsheet change makes its exchangers "unplaced", with the reason, never silently moved. New key, so a new
project format (14 if it ships with step A3, else 15), written only when a network is drawn; an older version names
the format. An agent (later proposal) reads and writes the same object.

**d. Study only, first.** Recommended for the first step: the network stays a study on the curves; the flowsheet does
not change. Writing it back as `hx`, heater and cooler blocks changes the flowsheet's topology (new recycles through
exchangers, a new tear, splits as splitters), which is a flowsheet edit to be checked by its own step and solve; it is
a later step ("Write to flowsheet"), with the solve's results compared with the study's.

**e. Short labels**; the pinch design method (where to start, the CP rules at the pinch) goes in the manual
(`docs/models/heat-exchangers.md`), not on the page.

## Engineering basis

### Sources (all opened in this session, 2026-12-03)

| Source | Open because | Used for |
|---|---|---|
| J. H. Lienhard V, J. H. Lienhard IV, *A Heat Transfer Textbook*, 6th ed., version 6.00, Phlogiston Press (2024; `lienhard-ahtt-6` in `src/data/sources.json`), https://ahtt.mit.edu/wp-content/uploads/2024/04/AHTTv600.pdf | free to read from the authors' site (already source of 0013) | eqns. (7.23), (7.26), (7.29), p. 361-362; (7.41)-(7.42), p. 369; (7.44)-(7.47), p. 371; Example 7.3, p. 371-372; (7.69), p. 393; (11.119a-c), p. 697 |
| D. L. Westphalen, M. R. Wolf Maciel, "Pinch analysis based on rigorous physical properties", *Braz. J. Chem. Eng.* 16(3) (1999), doi:10.1590/S0104-66321999000300006, https://scielo.br/j/bjce/a/fHNbsGvRbrDkBjnmc8dLwPB/ | open access, CC BY-NC 4.0 (stated on the article) | the problem-table steps, the segmentation criterion, Table 1 (constant-CP example), Table 2 (the same streams as real hydrocarbon mixtures), the results in the text |
| Northwestern University Process Design Open Textbook, "Pinch analysis" (M. Zuckerman, 2015), https://processdesign.mccormick.northwestern.edu/index.php/Pinch_analysis | free to read on the university's site (course material, as Cimbala's notes for the Pipe); no licence stated, so only its method and its worked numbers are cited, nothing copied | the problem-table method in words, the ΔTmin range, a 4-stream worked example (stream data from Towler and Sinnott, Fig. 3.28) |
| U.S. DOE, DOE-HDBK-1012/3-92, module HT-03 (public domain; already in `src/units/pipe.js`) | U.S. government work | the transition band, Leq/D of a return bend |
| `ht` 1.2.0 and `fluids` 1.3.1 (Caleb Bell, MIT licence), PyPI | open-source libraries | independent check of Gnielinski, the laminar and friction functions (not a source of numbers) |

The original articles of Linnhoff and Flower (1978), Linnhoff et al. (1982) and Gnielinski (1976) are paywalled; their
equations are cited from the open sources above, which state them.

### Checked numbers (independent Python, this session)

- Northwestern wiki example (ΔTmin 20 K; hot 40 kW/K 180→40 °C, hot 30 kW/K 150→60 °C, cold 60 kW/K 30→180 °C, cold
  20 kW/K 80→160 °C): the wiki gives hot utility 2900 kW, cold 600 kW, pinch at shifted 90 °C (100 °C hot, 80 °C cold);
  a 20-line problem table written here gives **2900, 600, 90 °C**.
- Linnhoff et al. (1982) as printed in Westphalen and Wolf Maciel, Table 1 (ΔTmin 10 K): the paper gives hot 20 MJ/h,
  cold 60 MJ/h, pinch 85 °C; the same script gives **20, 60, 85 °C**.

### Validation plan

1. **Python reference** `validation/python/reference_heat_targets.py` (new): its own problem table and segmentation
   (written from the sources, not from the engine), the tube-side correlations, and a cross-check of Gnielinski
   (`ht.conv_internal.turbulent_Gnielinski`), the laminar average and the friction factors (`fluids`) when installed,
   as `reference_pipe.py` does. Fixtures through `make_fixtures.py`.
2. **Open worked examples:** the two problem tables above (exact to 1e-9 kW: they are linear); Lienhard Example 7.3
   (water, 21.5 kg/s, 12 cm tube, bulk 50 °C, wall 90 °C: Re 412 300, f 0.0136, Nu 1570, h ≈ 8400 W/m² K, corrected
   f 0.0119) with the book's properties given by the user, to the book's printed digits, and with CHEPTA's IAPWS water
   within 2 % in h.
3. **Limiting cases:** constant-cp streams give the classic table exactly; one stream only gives its whole duty as
   utility; a hot and a cold stream that just meet ΔTmin give zero excess; ΔTmin → 0 lowers both targets monotonically
   and their difference stays the plant's net duty (energy balance: Q_hot − Q_cold = Σ cold duties − Σ hot duties, to
   1e-9 relative); segmentation converges (halving the tolerance changes the targets less than it); Nu → 3.657 as
   Gz → 0; Gnielinski within 1e-12 of `ht`.
4. **Real mixtures:** Westphalen and Wolf Maciel's Table 2 streams (hydrogen to n-butane, all in CHEPTA) under PR:
   recorded against their 5 883 / 45 882 kJ/h, as a comparison, not a gate (their HYSIM Peng-Robinson enthalpies and
   parameters are not open). The constant-CP Table 1 run is the gate.
5. **Demonstration:** CHEPTA-Lab's methanol plant (its exchangers, the reactor cooler, the column's condenser and
   reboiler): the targets, the curves, which blocks cross the pinch, and the reactor effluent cooler rated with the
   tube-side route; written up in `docs/models/heat-exchangers.md`. No pass/fail number: it shows the feature on a
   real plant.

## Interface

- **API:** `CHEPTA.utilityTargets(result, o)`, `CHEPTA.tubeSide(sys, o)`, the `tubeSide` film route of `overallU`.
  In requests (`src/api`, `bin/chepta.mjs`), an optional `heat_targets: { dTmin_K, exclude, include }` returns the
  object above beside the flowsheet result. Errors with codes (`NO_STREAMS`, `TWO_PHASE_TUBE_SIDE`, `NO_OPEN_METHOD`,
  `OUT_OF_RANGE`), never a silent number.
- **Workbench:** in the Flowsheet's results, a tab **Energy**: ΔTmin (one field), the three numbers (hot target, cold
  target, pinch) next to what the plant uses, the composite curves and the grand composite curve (two charts), and the
  stream list with a checkbox per stream (included or not, with the reason). No explanations on the page beyond one
  line; the manual (`docs/models/heat-exchangers.md`, a new section) explains. In the Heat exchanger workspace, the U
  choice gains "Tube side from the stream", with the tube fields, and the results gain h, Re, the regime and ΔP.
- **No solver switches.** Segment tolerance, wall-temperature iteration and correlation choice are fixed; only ΔTmin,
  the stream choice and the geometry are inputs.
- **Project format:** the flowsheet's `heatIntegration: { dTmin_K, exclude, include }` and the tube geometry in an
  `hx` block's or the workspace's U are new keys, so format **14**, written only when used (as formats 8-13).

## Effect on existing work

Nothing changes for existing flowsheets, exchangers and tests: targets are computed only when asked; the new U route
is an addition. Layering: the targets read a flowsheet result and call the stream's P-H flash, so they live in layer 5
(`src/flowsheet/heat-targets.js`); the tube side is layer 4 (`src/units/tube-side.js`, using `pipe.js`'s friction).

## Alternatives considered

- **Constant CP per stream (inlet-outlet average):** simpler and what many tools ask the user for, but wrong with phase
  change (the 240 % of Westphalen and Wolf Maciel); CHEPTA has the enthalpies, so it uses them.
- **Fixed number of segments per stream** instead of the 1 % criterion: hides latent steps at the wrong temperatures
  or wastes intervals; the criterion is from an open source and adapts.
- **Targets by optimization (transshipment LP):** same answer for this problem; the cascade is exact, short and
  checkable by hand.
- **Dittus-Boelter / Colburn on the tube side:** "maximum errors of +25% and −40%" (Lienhard, p. 369) against
  Gnielinski's ±20 % for 90 % of liquid data; Gnielinski also covers 2300-10⁴.
- **Kern or Bell-Delaware from `ht`:** not open (above).
- **Exchanger network synthesis now:** much larger, and needs targets first.

## Steps

Each a pull request with its tests; effort in working days of one session.

| Step | Content | Effort |
|---|---|---|
| A1 | `utilityTargets`: extraction from heaters, coolers, hx, flash drums, energy streams; segmentation; problem table; composite and grand composite data; Python reference; the two open examples; limiting cases | 2 |
| A2 | Columns' condensers and reboilers from the profile; `current` and the per-block above/below pinch; requests and CLI; Westphalen Table 2 comparison | 1.5 |
| A3 | Workbench Energy tab (numbers, two charts, stream checkboxes), project format 14, manual section | 1.5 |
| B1 | `tubeSide`: Gnielinski, laminar, transition, property corrections, friction and returns; Mason-Saxena; the liquid-conductivity source search (or the refusal); Lienhard Example 7.3; `ht`/`fluids` checks | 2 |
| B2 | The `tubeSide` route in `exchangerArea` / `exchangerRating` zone by zone, design and rating; workspace fields; methanol plant demonstration | 1.5 |
| A5 | `evaluateNetwork` (layer 5): placed exchangers on the segmented curves, temperatures, approach, cross-pinch heat, remaining utilities, unit count; Python reference of a network on the Northwestern example (its printed network: 2900 kW of heaters, 600 kW of cooler) | 1.5 |
| A6 | Workbench network design: the grid editor, the exchangers drawn on the composite curves, saving in the project (format 14 or 15), the manual's method section | 3 |
| A4 (0.7.x) | Several utilities on the grand composite curve (steam levels from IAPWS-IF97, cooling water, refrigeration). **Built**, [2026-12-30-08](../docs/decisions/2026-12-30-08-several-utilities.md) | 1.5 |

**Risks.** Segment count on wide-boiling mixtures (many flashes per stream: bounded by a maximum depth, with a
warning); column condenser and reboiler curves depend on the profile's keys (to check in A2); low-pressure transport
records in high-pressure gas loops (warned); liquid-mixture conductivity may stay without an open rule (then refused).

**Left for later:** heat-exchanger network synthesis and design (matches, splits, the pinch design method), by agents
with the rules of thumb above and the cost track (a later proposal); area
targets (Bath formula) and cost targets with track E (supertargeting the ΔTmin); per-stream ΔT contributions;
keeping existing exchangers fixed (retrofit targets); the shell side (an open Bell-Delaware, or the ideal tube bank);
condensation and boiling inside tubes; rough-tube h (Lienhard eqn. 7.49); dense-gas transport properties.

## Decisions for the maintainer

Answered by the maintainer on 2026-12-03: **1-9 yes, as recommended.**


1. **Default ΔTmin 10 K** (the Linnhoff et al. 1982 example; inside the 5-30 °C range quoted by the Northwestern wiki).
   Recommended.
2. **Existing process-to-process exchangers taken in** (targets for the process, not the current network).
   Recommended; "keep fixed" later.
3. **Reactors excluded by default**, an isothermal reactor's duty included on request. Recommended.
4. **Several utilities as step A4 in 0.7.x**, after the one-utility target. Recommended.
5. **Liquid mixtures with no open conductivity rule refused** (the user's k accepted) until an open rule is found.
   Recommended (the other choice, a mole-fraction average, would be an unsourced rule).
6. **Shell side: user-given h** now; a search for Bell's 1963 report as a free copy before anything else. Recommended.
7. **Layer:** targets in layer 5 (`src/flowsheet/`), not the unstarted layer 7. Recommended.
8. **Three layers:** the engine gives numbers and curves only, the workbench shows them (and, by #9, lets a person draw a network), network design and
   optimisation are left to agents (a later proposal, with 0032's cost work). Recommended, as the maintainer asked.
9. **Manual network design in the workbench (Part C).** Both views (exchangers drawn on the composite curves, placed
   on the grid), numbers from the engine, saved in the project, study only first. Recommended: yes. It adds steps A5
   and A6, about 4.5 days to the 9.5 of A1-B2 and A4 (roughly half again), most of it the grid editor.
