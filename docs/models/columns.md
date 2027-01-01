# The Column block

One block for distillation ([proposal 0015](../../proposals/0015-separation-units.md), Part I, section 1). Its
modes: **shortcut** (milestone M1) and **rigorous** (MESH on equilibrium stages, milestone M2a: vapour and one
liquid; milestone M2b: two liquids on the stages, a decanter on the condenser, and the column's own property method;
proposal 0026: a condenser with a vapour and a liquid distillate).
Its configurations: **distillation**, and the **absorber** and the **stripper** (milestone M3, below); extraction comes
later. Code:
`src/units/columns/shortcut.js` (the shortcut's equations), `src/units/columns/engine.js` (the column engine, the
rigorous solver), `src/units/columns/two-liquids.js` (two liquids on the stages), `src/units/columns/column.js` (the
block, and the P-H boundary of its own method). Tests: `test/columns-shortcut.test.js`,
`test/columns-rigorous.test.js`, `test/columns-vll.test.js` (M2b), `test/columns-absorber.test.js` (M3), against W7's
cases ([columns-benchmarks.md](columns-benchmarks.md)) and the absorber cases (below).

## The shortcut mode

**Specification:** the light and the heavy key; the fraction of the light key's feed recovered in the distillate and
of the heavy key's feed recovered in the bottoms; the reflux ratio or the reflux as a multiple of the minimum; the
condenser, total (liquid distillate, the default) or partial (vapour distillate); the pressure `P_kPa`, the top's
(default the feed's), and optionally a pressure drop (below, "A pressure drop"; without it, none). The shortcut takes recoveries; purities, the other design specifications and side draws are the
rigorous column's (below, "Design specifications and side draws").

**The equations** (as the open source code of DWSIM documents them, `ShortcutColumn.vb`, GPL-3.0, read 2026-10-29;
the original articles are paywalled and not used), with α the relative volatilities to the heavy key and q the feed's
liquid fraction:

- Fenske: N_min = ln[(d_LK / b_LK)(b_HK / d_HK)] / ln(α_LK / α_HK); each non-key by d_i / b_i = (d_HK / b_HK)(α_i / α_HK)^N_min.
- Underwood: Σ α_i z_i / (α_i − θ) = 1 − q with θ between the keys; R_min = Σ α_i x_D,i / (α_i − θ) − 1.
- Gilliland in Eduljee's form: X = (R − R_min)/(R + 1), Y = 0.75 (1 − X^0.5668), N = (Y + N_min)/(1 − Y).
- The feed stage: N_S = N_min,S N / N_min, with N_min,S Fenske's equation between the feed and the bottoms.
- q = (H_dew − H_F)/(H_dew − H_bub) of the feed at the column's pressure; the total condenser's duty from the
  distillate's saturated vapour and liquid; the reboiler's from the energy balance.
- A partial condenser is an equilibrium stage ([decision 2026-12-22-01](../decisions/2026-12-22-01-shortcut-partial-condenser.md)):
  the distillate y_D is a vapour at its dew point T₁, the reflux the liquid x₁ in equilibrium with it, and
  Q_C = (L + D) h_V(y₂, T₂) − L h_L(x₁, T₁) − D h_V(y_D, T₁), with y₂ = (L x₁ + D y_D)/(L + D) the vapour from the stage
  below at its dew point T₂. DWSIM condenses a reflux of the distillate's composition instead, L (h_V,sat − h_L,sat).
  The profile's condenser row gives the reflux as `x` and the distillate as `y`.

N counts equilibrium stages, the reboiler included and a total condenser not. The whole stages are numbered from the
top (1 the condenser), with the feed stage between the condenser and the reboiler.

**The thermodynamics:** the relative volatilities are the K-values of the flowsheet's method at the feed's bubble
point, without its non-condensable gases (DWSIM takes them at the feed's conditions), held constant through the column.

**Dissolved light gases in the feed**
([decision 2026-12-22-02](../decisions/2026-12-22-02-shortcut-feed-reference.md)). A little gas pulls the feed's own bubble
point far below every temperature in the column. In the column the gas leaves with the vapour, so q and the relative
volatilities are taken at the bubble point of the feed without it. A component lighter than the light key is left out by
its K-value at the bubble point of the rest of the feed: kept up to K = 5, left out from K = 10 on, in between in part, so
the design does not jump. It is never a key. q is a balance on the whole feed's enthalpy with the gases as vapour; the gases
keep their volatility in Fenske and Underwood and leave in the distillate. A note names them, and `state.feed_reference`
holds the temperature, each K and the gases' share of the distillate.

**Where it holds, and what it does where it does not:**

| Situation | What the block does |
|---|---|
| reflux ratio at or below Underwood's minimum | refuses (invalid input), naming R_min (case E1) |
| boil-up of zero or less | refuses, naming the specifications to change (case E2) |
| the keys' relative volatility at 1 or below at the top or the bottom (an azeotrope or a pinch between the keys) | refuses, naming the azeotrope |
| the keys' relative volatility changes by more than 20 % between the top, the feed and the bottom | warns (`VOLATILITY_VARIES`) with the three values (B1's mixture); the 20 % is this project's choice |
| dissolved light gases, a total condenser: the distillate has no bubble point at P | refuses, naming the gases and the remedy: a partial condenser, or removing the gases first |
| dissolved light gases, a partial condenser | solves: the vapour distillate at its dew point, q and the volatilities without the gases (above). Gases above 50 mol % of the distillate: warns (`METHOD_RANGE`) |
| much of a light component with K up to 10, a partial condenser: the reference is colder than the column's top | a note (or the `VOLATILITY_VARIES` warning) says that the minimum reflux, the stages and the duties can be too low: check with the rigorous column |
| a non-key between the keys in volatility | refuses as not built (Underwood's several roots): choose adjacent keys |
| a pair without parameters | estimated from Modified UNIFAC 2.0 with a warning; missing data, the pair named, in the strict range mode (case C1, decision 2026-11-13-05) |
| a purity, another design specification or a side draw | refuses (invalid input): they are the rigorous column's (case E3 names the azeotrope there) |

Gilliland's correlation is a fit to columns: its N is an estimate, never a check.

**A pressure drop** (finding T3-3 of CHEPTA-Lab;
[decision 2026-12-09-11](../decisions/2026-12-09-11-shortcut-pressure-drop.md); project format 14). `P_kPa` is the
top (condenser) pressure; add **one** of `dP_kPa` (the pressure drop from the condenser to the reboiler, 0 or more) or
`P_bottom_kPa` (the bottom pressure, not below the top). The pressures are used as DWSIM's shortcut column uses its
condenser and reboiler pressures (`ShortcutColumn.vb`, GPL-3.0, read 2026-12-09):

| What | At which pressure |
|---|---|
| the distillate, the condenser's duty, the keys' relative volatility at the top | the top, `P_kPa` |
| the bottoms (its bubble point), the reboiler's duty, the keys' relative volatility at the bottom | the bottom, `P_kPa + dP_kPa` or `P_bottom_kPa` |
| the feed's q and the relative volatilities of Fenske and Underwood (at the feed's bubble point) | the feed's own pressure, held within [top, bottom] (DWSIM takes them at the feed's conditions; the hold is this project's choice) |

Without either key, or with `dP_kPa: 0`, the three pressures are `P_kPa` and the result is the one without a pressure
drop, to every digit (`test/columns-shortcut-pressure.test.js`). Refused (invalid input): both keys at once, a
negative `dP_kPa`, a bottom pressure below the top; the rigorous column, the absorber and the stripper refuse the
keys (they run at one pressure). The stages between the ends are not given pressures. On benzene + toluene (ideal
solution) at 101.325 kPa, a 30 kPa drop makes the bottoms 9.39 K hotter, as the vapour-pressure curves give
(`validation/python/reference_shortcut_pressure.py`), and the reboiler's duty about 2 % higher; the stages and the
condenser do not change while the feed enters at the top pressure.

**The result:** the distillate (saturated at the top pressure) and the bottoms (saturated at the bottom pressure);
`P_kPa` and `P_top_kPa` (the top), `P_bottom_kPa`, `dP_kPa` and `P_feed_kPa` (where q and the relative volatilities
were taken); the block's duty, its one energy
stream, is the reboiler's duty minus the condenser's, and the two are given apart; N_min, R_min, θ, N, the whole
stages and the feed stage; the minimal profile (the condenser, the feed stage, the reboiler: temperature, liquid and
vapour flows by constant molar overflow, duty, the keys' relative volatility, the liquid composition). In the
workbench: the block's panel, and the column's table under the drawing when it is selected. Through the request path:
`solve_column` (`CHEPTA.run`, `chepta request`, the MCP tool), or the block in `solve_flowsheet`. Saved in project
format 6.

## The rigorous mode

**Specification:** the number of stages, counted from the top with the condenser and the reboiler (1 the condenser,
N the partial reboiler; W7's convention); the feed stage, from 2 to N − 1 (one per feed: the rigorous mode takes
several feeds, each entering its stage as one stream); the condenser, total (liquid distillate), partial (vapour
distillate) or vapour + liquid (both; below, "The vapour + liquid condenser"); the pressure (default the first feed's; no pressure drop); and **two** of: the reflux ratio L₁/D, the
boil-up ratio V_N/B, the distillate or the bottoms flow, the condenser duty (heat removed) or the reboiler duty. Not
both product flows (they add up to the feed), not both duties, and not two specifications of the same end (the reflux
ratio with the condenser duty, the boil-up ratio with the reboiler duty). In place of any of them a design
specification (a purity, a recovery, a component's flow, a stage temperature), and side draws: milestone M4, below
("Design specifications and side draws"). Two liquids on the stages, the decanter and the column's own property method (M2b) are below.

**The equations** (the engine's file header has them in full): for every stage the component balances, the
equilibrium y = K x with the flowsheet's method (activity models with their vapour model, or an equation of state), and
the energy balance, in the variables of Naphtali and Sandholm (the component flows of the liquid and of the vapour
leaving each stage, and its temperature), as the open source code of DWSIM documents them (`NewtonRaphson.vb`, class
NaphtaliSandholmMethod, GPL-3.0, read 2026-10-29; written anew, not translated). A total condenser is not an
equilibrium stage: its liquid, the reflux and the distillate, is at its bubble point. The condenser's and the
reboiler's energy balances give their duties; the two specifications take their place.

**The solver**, as NeqSim's column documentation describes its Naphtali-Sandholm solver (a finite-difference
block-tridiagonal Jacobian, a guarded Newton step, a robust start; https://equinor.github.io/neqsim/wiki/distillation_column,
read 2026-10-29):

1. a start by constant molar overflow, then the bubble-point method of Wang and Henke as DWSIM's `BubblePoint.vb`
   documents it (compositions by one tridiagonal system per component, temperatures at the bubble points, vapour flows
   from the energy balances); or a previous solution of the same column;
2. Newton's method on all equations together: the Jacobian by central differences, stage by stage; the step in the
   logarithms of the component flows (a trace never turns negative), at most 20 K per stage, halved until the residual
   falls; given up when the residual has not fallen a thousandfold in 12 iterations. For the start only, a stage's
   bubble point that is not found because of traces (ppm of CO or N2 with Peng-Robinson) is taken without the
   components below 0.1 mol % of its liquid; Newton then solves the column with them.
   Where that fails, and non-condensable gases in the feed kept the start too cold (gases: components above their critical temperature, and with a K-value
   above 10, at the bubble point of the rest of the feed), the same start is made from the bubble point of the feed
   **without** these gases. With them the feed can boil 200 K below every temperature of the column, where nothing
   separates ([decision 2026-12-22-03](../decisions/2026-12-22-03-rigorous-column-more-gas.md));
3. if that fails, continuation: the column is first solved with every component's ln K replaced by their mean (no
   separation), and the differences come back in steps, each solve started from the last. Long columns with very pure
   products need it (A2 at 101 stages and 0.99999 of the minimum reflux; four alcohols and water on 40 stages). This is
   this project's choice of a continuation method;
4. if that fails too, Newton resumed from where each start of step 2 stopped, to 100 iterations in all, without the
   early stop: on two-liquid columns Newton can sit on a plateau of the residual for 30-40 iterations and then converge
   quadratically (CHEPTA-Lab's ethyl acetate column 5, 2026-11-14; docs/decisions/2026-11-14-05-column-fixes-lab-062.md).

**Solved means** every group of residuals within its tolerance, given with the result (`state.residuals`,
`state.tolerances`, and `checks.columns` through the request path): material 1e-10 of the total feed (mol/s), energy
1e-10 of the feed times 10 kJ/mol (W), equilibrium and summation 1e-10 in mole fraction, the specifications 1e-10
relative. Converged is not validated against data. The maintainer kept 1e-10 (2026-10-29): measured against 1e-8 on
B1, B2, B3 and P1 it costs at most one Newton step and no measurable time (Newton's method squares the error each
step), the flowsheet checks every block's material balance to 1e-9 of its flow (the column's overall balance is the sum
of its stages' errors), and W7's case E4 needs it. An optional `max_iterations` (the engine's `maxIterations`) is the
Newton iterations of each attempt (each start, each continuation step), which then runs to it without the early stop of
step 2; a column that reaches it is not converged (E4). Until 0.6.2 it could only lower the limits, never raise them.

**A column whose vapour distillate is mostly gas** (a stabiliser; partial condenser). The gases leave with the vapour, so
the distillate has a least flow: the gases in the feed. Give, in this order of preference:

1. `condenser_T_K` with `reflux_ratio`: the distillate's flow follows, and cannot be asked below the gases. A reflux ratio
   has a coldest top it can reach: where the reboiler has nothing left to do. For CHEPTA-Lab's stabiliser at 280 kPa that is
   331.6 K at a reflux ratio of 0.2 and 291.5 K at 0.35, so for a colder condenser take more reflux
   ([decision 2026-12-22-06](../decisions/2026-12-22-06-condenser-temperature-search.md)). Such a request is refused with that
   temperature;
2. `distillate_kmol_h` (above the feed's gases) with `reflux_ratio`: fastest, but near the least flow a few percent of
   the distillate move the condenser by tens of kelvin;
3. `condenser_T_K` with the gas left in the bottoms (`specifications: [{ kind: "component_flow", product: "bottoms",
   component: "methane", flow_kmol_h: 0.01 }]`), only where that much gas is wanted in the bottoms. It is an equality, not
   a limit: a column with an ordinary reflux often leaves far less, and this specification then asks for a reflux and a
   boil-up small enough to let the gas through.

**What the engine refuses, and what it warns:**

| Situation | What the column does |
|---|---|
| a second liquid on a stage with phases "VL" (Michelsen's tangent-plane test of each stage's liquid, after convergence) | refuses (`PHASE_SPLIT`, outcome "unsupported"), naming the stages and the liquid that splits off, and the remedy: "look for two liquids on the stages" (phases "VLL") |
| a third liquid on a stage with phases "VLL" (each of a stage's two liquids tested) | refuses (`PHASE_SPLIT`), as the flash does |
| phases "VLL" with an equation of state, or the dimerizing acids' chemical theory | refuses (`NOT_AVAILABLE`): two liquids need an activity model without the chemical theory, as in the flash drum (the three-phase flash with it is not built) |
| a decanter whose two liquids come out the same (the condensate holds one liquid) | `NO_CONVERGENCE`, saying so; use a total condenser |
| a stream the column's own method (or, leaving, the flowsheet's) cannot represent: no P-H solution, a phase it cannot have (two liquids in Peng-Robinson) | refuses with that method's reason (for example `PHASE_SPLIT`), naming the stream |
| the solver does not converge | `NO_CONVERGENCE` (outcome "not_converged"), with what it tried, the last residuals by group, a hint where constant molar overflow gives no boil-up (W7's E2) or where the last iterate holds two liquids; never a statement that the column has no solution |
| a stage's liquid below 1 % of the column's largest vapour flow (stages 2 to N − 1) | warns `DRY_STAGE`, with the stages, the cause and the remedy (W7's D1: stages 2 to 5); the 1 % is this project's choice: no open source gives a threshold for equilibrium stages without the trays' geometry (searched 2026-10-29) |
| a stage's vapour below 1/5 of the column's largest vapour flow (stages 2 to N) | warns `DRY_STAGE` (vapour): outside the turndown of bubble-cap trays, 5 (sieve 2, valve 4; Fermeglia, "Staged column design", University of Trieste, 2021, slide 54), so with one diameter the trays would weep; the maintainer's choice, 2026-10-29. The checks with the trays' geometry (flooding, weeping) come with M2b |
| a pair without parameters | estimated, with a warning; missing data in the strict range mode (C1) |
| a design specification no column can meet | refuses (invalid input, `OUT_OF_RANGE`) with what the column reaches and what would make it feasible (below) |
| a side draw on an absorber or a stripper, two liquids on their stages, a condenser without a reboiler | not built yet: unsupported |
| inert solids | not built yet: unsupported |
| a dimerizing acid in the vapour (acetic acid, formic acid; the chemical theory) | solved: monomers and dimers in equilibrium on every stage, in apparent mole fractions; the vapour's enthalpy holds the enthalpy of dimerization; a note says so. Cases K1 to K5 (`validation/data/columns/acid/cases.json`, `test/columns-acid.test.js`), with purity and recovery specifications; decision 2026-11-11-08. Two liquids on the stages with it stay refused (above) |
| nonvolatile components (milestone M3) | solved: they stay in the liquid (below) |

**The result:** the distillate and the bottoms (saturated at the column's pressure), the block's duty (the reboiler's
minus the condenser's) and the two apart, the reflux and boil-up ratios, and the profile of every stage: T, P, the
liquid and vapour leaving it, x, y and the duty. In the workbench: the block's panel (the method, the stages, the two
specifications), its results, and the profile table under the drawing when it is selected; solved in the worker, with
the Stop button. Through the request path: `solve_column` or the block in `solve_flowsheet`. Saved in project format 6.

## Two liquids on the stages (milestone M2b)

**The option** "look for two liquids on the stages" (`phases: "VLL"`), off by default (proposal 0015, Part I,
section 3: a three-phase calculation on every stage costs time); activity models only (NRTL, UNIQUAC, Modified UNIFAC
2.0), as the flash drum. With it, a stage holds a vapour and one or two liquids; **the phase-stability check decides
where a second liquid exists**: at each stage's temperature, Michelsen's tangent-plane test of the stage's whole liquid
(`src/equilibrium/stability.js`), and where it would split, the two liquids by the liquid-liquid flash at that
temperature (`splitLL` of `src/equilibrium/flash.js`; near a plait point, where its successive substitution falls back
to one liquid, Newton's method on the same equations from the trial phase, the neighbouring stages' splits or a liquid
rich in each component).

**The equations.** Both liquids of a stage leave it together (to the stage below, or as the reboiler's or the total
condenser's product), so the MESH equations are those of one liquid written for the stage's whole liquid x, with: the
vapour in equilibrium with both liquids, y_i = K_i(x′) x′_i, so the whole liquid's K-values are K_i(x′) x′_i / x_i; the
liquid's molar enthalpy (1 − β) h_L(x′) + β h_L(x″); and the bubble temperature of a liquid that splits where
Σ K_i(x′) x′_i = 1. Where a stage holds one liquid these are the one-liquid equations exactly. This is the usual way to
write a three-phase stage when its two liquids are not separated (the "effective K-value" of the whole liquid), written
here from the phase-equilibrium conditions, not taken from a source. A binary with two liquids and a vapour boils at
one temperature (Gibbs' phase rule): the stages that hold two liquids sit at the heterogeneous boiling point.

**The two liquids are named by density** (proposal 0015, section 5), light and heavy, from the components' liquid
densities at T mixed ideally (the volumes add); without a density record, by the component each is richest in.

**The decanter** (`condenser: "decanter"`, with `phases: "VLL"`): the condensate splits at its bubble point; one liquid,
`reflux_liquid` (`"light"`, the default, or `"heavy"`), returns to stage 2 entirely, the other is the distillate. Stage
1's equations: the component balances, both liquids in equilibrium with one vapour (equal activities), the reflux at its
bubble point; the condenser's energy balance gives its duty. A decanter fixes the reflux, so the column takes **one**
specification: the boil-up ratio, the reboiler duty, or a product flow (not the reflux ratio nor the condenser duty).
No outlet port is added: the decanter's distillate leaves by the distillate port; where both liquids of a condensate
are wanted as products, the flash drum's liquid2 outlet already does it.

**Two liquids in a column: proposal 0024** (the maintainer's answers of 2026-11-14; decision
[2026-11-17-01](../decisions/2026-11-17-01-two-liquid-columns.md)):

- *A feed that holds two liquids.* Every column feed is flashed at its own T and P in the column's method (the stream's
  three-phase flash); its second liquid is its smaller one. Above `feed_second_liquid_limit` (default 0.01, a share of
  the column's feed in mol; this project's choice, the user can change it per column) the result carries the warning
  `FEED_TWO_LIQUIDS` ("put a decanter before the column", with the mol and mass shares); the column is still calculated.
- *A small second liquid around the stages:* `feed_second_liquid` `"stages"` (the default: the whole feed onto its
  stage), `"top"` or `"bottom"` (the user's choice; no default by volatility). With `"top"` the second liquid is mixed
  into the distillate (with a decanter: it is the decanter's feed, split there with the condensate); with `"bottom"`
  into the bottoms; mixing is a P-H flash at the product's pressure. The stages see the rest of the feed; the duties do
  not include heating or vaporizing the bypassed liquid (with a decanter, its condenser duty includes bringing it to the
  decanter's temperature). Refused above the limit (`BAD_INPUT`), naming a decanter, `"stages"`, top and bottom.
  `state.feed_second_liquid` lists each feed's second liquid and what was bypassed.
  In the workbench (release 0.6.4): the rigorous distillation column's form has "A feed's second liquid goes: onto the
  stages / to the top / to the bottom" and, for the top or the bottom, the largest share that may go around
  (`feed_second_liquid_limit`, empty: 0.01).
- *The smooth two-liquid stage,* `two_liquid_stage: "smooth"` (`"split"`, the default, is the stage above). On each
  stage the second liquid's fraction β and the tangent-plane distance s of a trial liquid W are complementary,
  0 ≤ β ⊥ s ≥ 0, smoothed as β + s − √((β − s)² + ε²) = 0 (Dabadghao et al., AIChE J. 2023, doi:10.1002/aic.18029,
  section 2.4; free copy https://www.osti.gov/servlets/purl/1924675, the submitted manuscript), with
  x′ = (x − β w)/(1 − β) and ln W_i + ln γ_i(w) = ln x′_i + ln γ_i(x′); these c + 2 stage-local equations are solved
  for each stage's (x, T), so the engine keeps its 2c + 1 variables per stage. ε is lowered from 1e-3 to its final
  value 1e-5 (the largest at which every two-liquid column test still passes; 1e-4 fails five), each column started
  from the last. Where the smoothed equations have no root (near a plait point) the stage takes their limit ε → 0:
  one liquid if its liquid is stable, else the split above. After convergence every stage on the one-liquid side
  (β ≤ s) is checked stable by the tangent-plane test (`solver.two_liquid_stage.check`). It matches every
  independent reference as `"split"` does, but is not the default: with it CHEPTA-Lab's column 5 does not converge
  (see the decision). In the workbench (release 0.6.4): "Two-liquid stage model: Split / Smooth" in the rigorous
  column's form, shown with "Look for two liquids"; going back to one liquid removes it, since the engine refuses it
  without `phases: "VLL"`.
- *The continuation's mean* (2026-11-17): as the column's very last attempt (no `max_iterations`), the continuation in
  the relative volatilities is tried again with the mean of ln K weighted by each stage's liquid. With the plain mean a
  trace component weighs as much as the main ones: 0.001 mass % of acetic acid stopped CHEPTA-Lab's column 11 at
  90.92 % of the way; with the weighted mean it converges.

**Checked against ChemSep's full three-phase stage** (`test/columns-heteroazeotropic.test.js`): the cases F3, F4 (water +
ethanol + cyclohexane with a decanter, proposal 0024's validated case) and F5 (CHEPTA-Lab's column 11 without acid;
F4 and F5 in `validation/data/columns/vll/`)
solved by `validation/python/reference_mesh_vll.py --three-phase` on The ChemSep Book's eqs. 13.35-13.44 (both liquid
flows and compositions as unknowns; the two-liquid stages given and confirmed after the solution), fixture
`validation/fixtures/columns-vll-three-phase.json`, with both stage formulations, within F1's tolerances. F4's model
against the measured VLLE of Gomis et al. (2005, ThermoML Archive): the decision file states the deviations.

**The result:** each stage's whole liquid (x) as before, and `liquids` (null for one liquid): the light and the heavy
liquid, their flows and compositions and densities (for the decanter, which one is the reflux); `state.two_liquid_stages`.
In the workbench: "Liquids on the stages: One / Look for two", the Decanter and the refluxed liquid in the panel; the
profile table adds the light and heavy flows and x′, x″ of every stage that holds two.

**Checked** (`test/columns-vll.test.js`) against W2's independent reference `validation/python/reference_mesh_vll.py`
(fixture `validation/fixtures/columns-vll.json`: W7's MESH equations of `reference_mesh.py` with an independent Python
liquid-liquid split; written by W2 because W7's M2b reference was not on main on 2026-10-30), within F1's numerical
tolerances: W7's F1 (1-butanol + water, NRTL, 6 stages) with two liquids, stages 1 and 2 two-liquid, within 2e-10 K and
1e-11 in mole fraction; a ternary of W2 (1-butanol + water + methanol, NRTL, 10 stages: one liquid on stages 1 and 2,
two below) within 6e-11 K; F1's column with a decanter (the butanol-rich liquid refluxed, D = 35 mol/s) within 2e-10 K.
F1 with phases "VL" is still refused. **W7's M2b cases** (merged 2026-10-30; `reference_mesh.py`): F1 with phases "VLL",
F2 (1-butanol + water, 10 stages, a decanter, a water-rich feed of two liquids; the case's branch, 0.994 butanol at the
bottom) and F3 (ethyl acetate + ethanol + water, two liquids on stages 5 to 10 only) agree within about 1e-10 K, with
the same two-liquid stages. **The start with two liquids:** the compositions start on a straight line between
estimates of the products (as W7's reference does), not at the feed's composition, which leads F2 to its other
solution (two liquids on every stage); a decanter, which fixes no reflux ratio, tries the start reflux ratios 1, 3,
0.5, 2 and 5 in turn (only the start; this project's choice), skipping a start whose condensate holds one liquid.
Times on the development container (2026-10-30, Node 22): F1 0.3 s, the ternary
0.5 s, the decanter 0.3 s; a ternary of ethanol, water and ethyl acetate with stages near a plait point took 7 s.

## The column's own property method (milestone M2b)

**The option** `method: { model, vapour, sets, prefer, mixing }` (as a flowsheet's thermo; `mixing: "MHV1"` with PR or SRK is "PR + gE (MHV1)" / "SRK + gE (MHV1)", proposal 0018): the column is solved with that
method (for example NRTL with liquid-liquid parameters) while the flowsheet uses another. **The P-H boundary**
(proposal 0015, Part I, section 3): a shared enthalpy reference (each ideal gas at 298.15 K) does not make two methods
agree at the same T and P (their departure and excess enthalpies differ), so every stream that enters or leaves the
column keeps its **component flows, its pressure and its enthalpy flow**, and its temperature is found by a P-H flash in
the receiving method: each feed in the column's method, each product in the flowsheet's (the product's enthalpy flow is
the column's own, from its last stage). The change of temperature is reported (`state.boundary`, the block's notes, the
panel; through the request path `qualifications.block_methods` and `reproduction.block_methods`). A state the
receiving method cannot represent (no P-H solution, a phase it cannot have) is refused with that method's reason and
the stream named. The block's and the flowsheet's energy balances close because the enthalpy flows are kept.

**Checked** (`test/columns-vll.test.js`): the boundary in both directions (a UNIQUAC flowsheet with an NRTL column, and
an NRTL flowsheet with a UNIQUAC column, 1-butanol + water with a decanter): each feed's temperature in the column's
method equals an independent P-H flash, the same temperature in the other method would differ by more than 1 kW, each
product taken back into the column's method returns to the column's temperature within 1e-6 K, and the block's and the
flowsheet's energy balances close within 1e-6 kW; in a recycle (part of the distillate back to the feed) the flowsheet's
energy balance closes; a feed of two liquids into a column in Peng-Robinson is refused (`PHASE_SPLIT`, the feed named).
W7's cases G1 (benzene + toluene, the column in NRTL inside a Peng-Robinson flowsheet), G2 (the same with half of the
bottoms recycled) and G3 (a PR feed at 265 K that NRTL cannot represent: refused, `OUT_OF_RANGE`, naming benzene's
liquid heat-capacity record from 278.68 K) agree with W7's reference: every crossing's temperature within 2e-8 K, the
duties within 2e-10, the energy balance within the case's limit.
On the butanol + water example the feed at 360 K in UNIQUAC enters the NRTL column at 363.8 K, the distillate leaves at
+0.22 K and the bottoms at −0.53 K.

**The benchmarks** (`test/columns-rigorous.test.js`): W7's A1, A3 and D1 agree with the independent reference within
about 1e-11 (the cases allow 1e-6 in flows, 1e-7 in mole fractions, 1e-5 K); B1 (ethanol + water, NRTL) within
3e-12 in mole fraction and 2e-11 K; A2's rigorous reflux at 101 stages gives the light key's recovery of 0.98 to
2e-13. The performance budgets, measured on the development container (2026-10-29, Node 22, one thread):

| Benchmark | Components, stages, method | Tolerances | Cold start | Budget in the test |
|---|---|---|---|---|
| B1 | ethanol + water, 20, NRTL with an ideal-gas vapour | TOLERANCES (1e-10) | 0.2-0.3 s, 2 Newton iterations | 10 s |
| four alcohols and water | methanol, ethanol, 1-propanol, water, 40, NRTL | the same | 7.5 s (Newton gives up after 12 iterations, 5.5 s; continuation in 4 steps, 2 s) | 60 s |

W7's M2a cases (`test/columns-rigorous-m2a.test.js`): A4 (two feeds), B2, B3 (acetone + methanol, pinched 0.0012 below
the model's azeotrope; it needs the continuation) and P1 agree with the reference within the cases' numerical
tolerances; E4 (one iteration) is not converged; F1 (1-butanol + water) is refused with PHASE_SPLIT on stages 1 and 2,
the stages the reference finds. **B2, the complete benchmark** (The ChemSep Book, 2nd ed., section 1.2, benzene +
toluene, 10 stages; public domain): the engine is within 0.373 K and 0.0059 in benzene's mole fraction of the published
stages (W7's agreement tolerances 0.6 K and 0.01: two property methods, not a check against measured data). **P1** (the
named performance benchmark: methanol, ethanol, 1-propanol, water; NRTL; 40 stages; phase check on every stage):
cold start 1.9 s (6 Newton iterations), warm start at R = 3.3 0.6 s (5 iterations), on the development container
(2026-10-29, Node 22); W9 sets the budget.

The engine's limits: extremely pure products (impurities below about 1e-30, for example 101 stages at five times the
minimum reflux) may not converge; they are refused as not converged.

## The vapour + liquid condenser (proposal 0026)

`condenser: "vapour_liquid"` ("Vapour + liquid" in the column's form; rigorous mode only), accepted by the maintainer on
2026-11-18 ([proposal 0026](../../proposals/0026-vapour-liquid-condenser.md); decisions
[2026-11-18-05](../decisions/2026-11-18-05-vapour-liquid-condenser-proposal.md) and
[2026-11-18-06](../decisions/2026-11-18-06-vapour-liquid-condenser-build.md)). Stage 1 is an equilibrium stage at the
column's pressure, as with the partial condenser: its vapour V₁ leaves as the **vapour distillate**, and its liquid is
split, with one composition, into the reflux L₁ and the **liquid distillate** U₁ (The ChemSep Book, 2nd ed., section
13.2, pp. 192-195, stage 1 with a liquid side stream and a vapour product; DWSIM's `Partial_Condenser`; IDAES's partial
condenser). The unknown r = U₁/L₁ adds one degree of freedom, so the column takes **three** specifications:

- **the condenser's own one**, exactly one of `condenser_T_K` (its temperature), `vapour_distillate_kmol_h` (the
  vapour distillate's flow) or `vapour_share` (V₁ / (V₁ + U₁), between 0 and 1, both excluded). In the form: the row
  "Condenser fixed by" (Temperature, in the project's units | Vapour distillate flow | Vapour share of the distillate)
  with one input. Switching between them in the form after a solve starts the new input from the solved column's
  value, which gives back the same column;
- **two of the column's**, as for the other condensers: the reflux ratio, the boil-up ratio, the distillate or bottoms
  flow, a duty, or a design specification.

**Definitions** (the maintainer's answers 2 and 3, 2026-11-18):

- `reflux_ratio` = L₁ / U₁, the reflux over the **liquid** distillate (DWSIM's stream ratio, IDAES's `reflux_ratio`).
  The result also gives `reflux_over_distillate` = L₁ / (U₁ + V₁), over the whole distillate.
- `distillate_kmol_h` = U₁ + V₁, the whole distillate, so that the bottoms are the feed less the distillate. The result
  gives `D_liquid_kmol_h` (U₁), `D_vapour_kmol_h` (V₁), `D_kmol_h` (their sum), `vapour_share`, `condenser_T_K` and
  `condenser_kW`.
- A design specification's `product: "distillate"` is the liquid distillate; `product: "vapour_distillate"` the vapour
  one (accepted only with this condenser).

**Outlets:** `distillate` (the liquid distillate, the port id unchanged) and **`vapour_distillate`**, which this
condenser requires and the others refuse. On the canvas the vapour distillate leaves at the top of the column and the liquid distillate at the right, below
it;
the outlets are labelled "liquid distillate" and "vapour distillate" there and in the stream table. Choosing the
condenser in the form adds a Product on the vapour distillate; choosing another condenser (or the shortcut, or an
absorber) removes that stream with the condenser's own specification and the design specifications written on the
vapour distillate (refused, with a note, when the stream goes to a unit). The results panel and the column's Excel
sheet give both distillates, both reflux ratios, the vapour share and the condenser temperature. McCabe-Thiele's
diagram (Column workspace) is drawn for it (the maintainer, 2026-11-19): the condenser is the first equilibrium step,
from the vapour distillate's y_D to the liquid in equilibrium with it, and the rectifying line goes through the whole
distillate's composition z_D = (U x_D + V y_D) / (U + V) with the reflux over the whole distillate, L / (U + V), as its
ratio. This follows from the material balance around the top (stage 1 has no feed, so the vapour rising to it is
L + U + V); with no liquid distillate it is the partial condenser's construction. On benzene + toluene (15 stages, R = 2
over the liquid distillate, D = 50 kmol/h, share 0.3) the condenser step and the first operating point equal the
rigorous column's stage-1 liquid and stage-2 vapour within 1e-12; the steps give 14.1 stages against the column's 15
(constant molar overflow below the condenser). Projects
with this condenser are written in **format 11** (`docs/schema/project-11.json`); a project without it keeps the
lowest format that holds it, and older projects read unchanged.

**Refused, with the reason:**

| Case | Answer |
|---|---|
| none, or two, of the condenser's three keys | `BAD_INPUT`, naming the three and the column's list |
| one of the three with another condenser; a stream on `vapour_distillate` with another condenser; none with this one | `BAD_INPUT` (the condenser's keys belong to `"vapour_liquid"`; connect the outlet `vapour_distillate`) |
| `mode: "shortcut"` | refused (Fenske-Underwood-Gilliland has one distillate); the rigorous mode is named |
| a temperature at or above the top vapour's dew point (no liquid) or at or below its bubble point (no vapour), a converged column with U₁ or V₁ below 1e-9 of the feed | `OUT_OF_RANGE`, with the top vapour's bubble and dew temperatures at the column pressure ("for no vapour use a total condenser, for no liquid distillate a partial one") |
| two liquids in the condenser (with `phases` `"VL"` or `"VLL"`) | `PHASE_SPLIT`, advising a decanter after the condenser (a flash drum with two liquids) or the decanter condenser if no vapour leaves; no open simulator found has a vented decanter |

**`feed_second_liquid: "top"`** with this condenser: the small bypassed second liquid never enters the condenser
stage; it is mixed after the column into the **liquid distillate** (port `distillate`) by a P-H flash at the column's
pressure, as with a total condenser, and the vapour distillate is not changed (the maintainer's correction to answer 4,
2026-11-18; case 2b of `test/columns-vapour-liquid.test.js`).

**Validation** (`test/columns-vapour-liquid.test.js`, against `validation/python/reference_mesh_condenser.py`): the
constant-alpha column H1 with each of the three specifications, which give the same column; the limits of the share
(H2, against the total and partial condensers); CHEPTA-Lab's methanol column H3 (Peng-Robinson, 53 °C, reflux ratio 2)
within the tolerances of case A3. The workbench: `test/columns-vapour-liquid-workbench.test.js`.

## The column's form in the workbench

Notes that the Flowsheet workspace's column form showed under its fields until 0.6.4; they moved here (decision
2026-12-02-02: labels in the interface, explanations in the manual).

- **Rigorous distillation.** Stages are counted from the top: 1 is the condenser, the last the reboiler. Empty pressure:
  the feed's; no pressure drop. Every stage's balances are solved together, and a stage that runs dry is warned. With
  "Look for two liquids", two liquids are looked for on every stage (activity models only); a decanter refluxes one
  liquid and sends the other out as the distillate. Without it, a stage where a second liquid would form is refused.
  With its own method, each stream that enters or leaves the column keeps its flows, pressure and enthalpy, and its
  temperature is found again in the receiving method (the change is in the results).
- **Specifications.** The column takes two specifications (one with a reboiled stripper). In place of a ratio, a flow
  or a duty you can ask for a result: a purity, a recovery, a component's flow in a product, or a stage's temperature;
  the column then finds the reflux ratio, the distillate flow or the boil-up ratio you left open, and says how closely
  each is met. A specification no column can meet (beyond an azeotrope, too few stages, too little reflux) is refused
  with what the column reaches.
- **Two liquids**: the two-liquid stage model (Split, the default, or Smooth) and where a feed's second liquid goes
  (onto the stages, the default; to the top; to the bottom, with the largest share that may go around) are described
  in "Two liquids on the stages" above.
- **The vapour + liquid condenser.** The condenser is an equilibrium stage at the column's pressure: its vapour leaves
  as the vapour distillate, its liquid is split into the reflux and the liquid distillate. Fix it by one of its
  temperature, the vapour distillate's flow or the vapour's share of the distillate, besides the column's two
  specifications. The reflux ratio is the reflux over the liquid distillate; the distillate flow is both distillates. A
  temperature at which the top vapour does not split (at or above its dew point, at or below its bubble point) is
  refused with the range. A second liquid in the condenser is refused: add a decanter (a flash drum with two liquids) on
  the liquid distillate.
- **Shortcut.** Empty pressure: the feed's. The relative volatilities are taken at the feed's bubble point (without its
  non-condensable gases) and held constant; the column refuses keys that form an azeotrope and a reflux below the minimum, and warns when the
  volatility changes along the column. The rigorous method solves every stage; switching to it takes the shortcut's
  stages, feed stage, reflux and distillate as a start.
- **Absorber and stripper.** Every stage is an equilibrium stage, counted from the top (with a reboiler, the last is
  the reboiler). The first inlet enters the top stage (the liquid), the second the bottom stage (the gas; for a
  stripper, the stripping gas, such as live steam); the gas leaves by "gas out" at the top, the liquid by "liquid out"
  at the bottom. The reboiler takes one specification; without one, nothing else is specified: what leaves follows from
  the feeds and the stages. Heat added to stages: for example "4: -100" removes 100 kW from stage 4; the other stages
  are adiabatic. Empty pressure: the first feed's; no pressure drop. Gases in water: with an activity model, H2, N2, O2,
  CH4, C2H6, Ar, CO, CO2, H2S and ethylene dissolve by Henry's law (water the only solvent); Peng-Robinson or SRK needs a
  k_ij for each gas with a polar liquid; sour water and amines are refused until electrolyte models.
- **Restart from the beginning** (a button on each rigorous column, absorber and stripper): solves the flowsheet again
  with that column started from its own first estimate every time in the run, and drops the profile the workbench
  kept for it; the other columns start from their last answers, also those of the previous solve
  ([flowsheet.md](flowsheet.md), solver item 6, `solver.coldColumns` and `column_starts`).
- **Diameter and flooding** (optional sizing): [sizing.md](sizing.md), "Column diameter, flooding and weeping".

## The Column workspace and McCabe-Thiele

The Column workspace (Unit models) holds one column with its feed, solved as the block above; it draws the rigorous
column's temperature, flows and compositions by stage and, for two components, McCabe-Thiele's diagram
(`src/ui/column-mccabe.js`). The construction is The ChemSep Book's (2nd ed., section 1.3.3, pp. 26-31, eqs. 1.8 to 1.17;
public domain): the equilibrium curve is the column's own method (the bubble point of each liquid at the column's
pressure), the q-line comes from the feed's enthalpy, the operating lines from the solved column's x_D, x_B and reflux
by constant molar overflow; the stages are stepped off from the distillate, changing lines at the column's feed stage
(a rigorous column) or at the lines' intersection (the best feed stage). The minimum reflux is where an operating line
first touches the curve: at the q-line or, for a curve that bends to the diagonal (ethanol + water), at a tangent. Stage
counts follow the block's: a total condenser is not an equilibrium stage.

Checked in `test/column-workspace.test.js` (benzene + toluene, Peng–Robinson): R_min equals Underwood's within 1 %,
N_min Fenske's within 5 % (the curve's volatility changes 15 % along the column), N Gilliland's within one stage, and
four rigorous columns step off to their equilibrium stages within one stage. McCabe-Thiele assumes constant molar
overflow; where the heats of vaporization differ (ethanol + water) it gives fewer stages than the rigorous column, and
the diagram shows the column's own operating points so the difference is seen.

In the flowsheet's Excel workbook each column has a sheet: its inputs, its results with their source, and every stage.

## Absorber and stripper (milestone M3, step 7)

Proposal 0015, Part I, section 1: "the same without condenser or reboiler: a gas washed by a liquid, or a liquid
stripped by a gas". The block's `configuration` is `"absorber"` or `"stripper"`; both are solved by the rigorous engine
(the shortcut is for distillation and refuses them).

| Key | Meaning |
|---|---|
| `stages` | the equilibrium stages, numbered from the top; every one is an equilibrium stage (no condenser) |
| `feed_stage` | one per inlet; default: one feed on stage 1, two on stages 1 (the liquid) and N (the gas; N − 1 with a reboiler) |
| `reboiler` | a stripper's: `"none"` (default; a stripping gas such as live steam is fed below) or `"partial"` (a reboiled stripper) |
| with a reboiler, one of | `boilup_ratio`, `bottoms_kmol_h`, `reboiler_duty_kW`, `distillate_kmol_h` (the gas leaving the top) |
| `stage_duties_kW` | `[{ stage, duty_kW }]`: heat added to a stage (negative: removed, an intercooler); the other stages adiabatic |
| `P_kPa`, `method`, `sizing`, `max_iterations` | as the rigorous column |

Without a reboiler nothing else is specified: what leaves follows from the feeds, the stages and the stage duties. The
outlets are named **"gas out"** (the gas leaving stage 1) and **"liquid out"** (the liquid leaving stage N) wherever the
workbench shows them (the maintainer, 2026-11-04); their port ids stay `distillate` and `bottoms`, so project files and
requests keep working. The block's duty is the reboiler's plus the stage duties, so the flowsheet's energy
balance closes. Through the request path: `solve_column` with `gas_feed` (the second inlet), or the block in
`solve_flowsheet`; saved in project format 6; in the workbench, the block's panel (Distillation / Absorber / Stripper)
and the profile table.

**The equations** are the rigorous column's, with stage 1 and stage N ordinary equilibrium stages: their energy
balances hold (with the stage duty), and a reboiler, when there is one, takes the one specification in place of its
energy balance. **The start** is the sum-rates method of Burningham and Otto as DWSIM's source documents it
(`SumRates.vb`, read 2026-10-30), written anew and simplified (each stage's temperature from its own energy balance,
its neighbours held), or, as a second start, with each stage at its liquid's bubble point. Which is tried first follows
the usual rule: sum-rates' energy temperatures for wide-boiling mixtures (the volatile components' K-values at the
feeds' mean temperature spanning more than a factor of 1000: an absorber's light gas and its solvent), the bubble
points for narrow-boiling ones (a steam stripper). Newton's method on all MESH equations then closes the column, as
for distillation.

**Methods for absorption** ([METHOD_SELECTION.md](../METHOD_SELECTION.md), step 2; [proposal
0017](../../proposals/0017-henry-components.md); the maintainer, 2026-11-04). A gas dissolving in a liquid needs a method
that describes its solubility:

- **an activity model with water** (NRTL, UNIQUAC, Wilson, the ideal solution): the gases with a Henry's law constant
  in water (H₂, N₂, O₂, CH₄, C₂H₆, Ar, CO, CO₂, H₂S, ethylene) are Henry components, f = H x, water by Raoult's law;
  water must be the only solvent. Case H9 (CO₂ and N₂ washed with water at 1000 kPa) checks it against the reference;
- **Peng-Robinson or SRK** with a light gas (N₂, CO₂, H₂S, CO, O₂, Ar, H₂, N₂O, SO₂, NH₃, or a component above its
  critical temperature) and a polar component: runs where each such pair has a k_ij (fitted or databank), with the
  warning `METHOD_RANGE` (its range, and the classical mixing rule's weakness with polar liquids); refused without one;
- refused in every method (`NOT_AVAILABLE`, outcome "unsupported"): sour water (ammonia with H₂S or CO₂ in water) and
  amines (MEA, DEA, MDEA), which react in the liquid and need an electrolyte model (methods track M5); and, with an
  activity model, any other component above its critical temperature.

Hydrocarbons with light gases (a lean-oil absorber) take Peng-Robinson or SRK; a polar liquid stripped by its own
vapour or by steam (methanol from water) takes an activity model.

**Nonvolatile components** (proposal 0009, step 5) in any configuration, distillation included: they keep their
vapour pressure of 1e-20 kPa (docs/DATA_RULES.md, section 10), so they stay in the liquid and leave with the bottoms. A
bottoms flow at or below their feed (a distillate that would take every volatile component) is refused (`BAD_INPUT`):
the bottom stage would boil dry. A stage whose liquid is almost only nonvolatile, its volatile part below 1 % of the
column's largest vapour flow (the dry-stage threshold above), is warned `DRY_STAGE` (phase "volatile liquid"), the
reboiler included: the solvent is nearly all boiled off, and the liquid may crystallize or become too viscous, which
the column does not represent.

**Checks** (`test/columns-absorber.test.js`; cases `validation/data/columns/absorber-stripper/cases.json`, independent
reference `validation/python/reference_mesh_absorber.py`, fixture `validation/fixtures/columns_absorber.json`; flows
within 1e-6 relative, temperatures within 1e-5 K, mole fractions within 1e-8):

| Case | What | Check |
|---|---|---|
| H1 | a model absorber, a solute of constant K in constant flows | the Kremser equation, exactly (1e-9 relative); the reference |
| H2 | ammonia from air into water, 8 stages, adiabatic: The ChemSep Book, 2nd ed., section 1.6.7, Table 1.4 (public domain): the gas, the K-value and enthalpy polynomials as printed; the water flow (400 mol/s) and the stages are the case's choice (the book prints no solution) | the reference; the temperature bulge inside the column |
| H3 | H2 with 100 kW removed from stage 6 | the reference; the overall energy balance with the duty |
| H4 | methanol stripped from water by live steam, NRTL | the reference |
| H5 | a reboiled stripper, boil-up ratio 0.25, NRTL | the reference, its reboiler duty |
| H6 | a lean-oil absorber, light hydrocarbons in n-decane at 2000 kPa, Peng-Robinson | the reference; through `solve_column`, the command line and a project |
| H7 | methanol from water and lactic acid (nonvolatile), total condenser, ideal solution (no NRTL or UNIQUAC pair exists with lactic acid); also Modified UNIFAC 2.0 without a reference | the reference; lactic acid only in the bottoms |
| H8 | water and lactic acid boiled nearly dry in a reboiled stripper | the reference; `DRY_STAGE` on the reboiler; a bottoms at or below the lactic acid refused |
| H9 | CO₂ and N₂ washed with water at 1000 kPa, Henry components (proposal 0017) | the reference, IAPWS G7-04 coded there independently |

The reference first reached the trivial solution (vapour equal to liquid on every stage) on H6; it now refuses such a
solution and starts the equation of state's K-values from Wilson's estimate. The engine had found the physical one.

## Columns with ions

Step E9 of [proposal 0035](../../proposals/0035-electrolytes-and-ionic-reactions.md); decision and all comparisons:
[2026-12-31-03](../decisions/2026-12-31-03-ion-columns.md). Code: `src/units/columns/ion-stages.js` (the stages), `ion-results.js` (what the column says); tests:
`test/ion-columns.test.js`.

With the method `"PITZER"` or `"ENRTL"` an absorber, a stripper and a stage-by-stage distillation take salts, acids, caustic and the gases that react with them
(HCl, SO2, CO2, ammonia, nitric acid). Components stay whole; every stage finds its ions itself. All specifications of the rigorous column work.

| What | How |
|---|---|
| Unknowns | ln of the amounts in the liquid, T and ln V of every stage, all stages together (Newton, exact slopes). The vapour follows from the pressures over the liquid |
| Why not the engine's own | with caustic the pressure of an acid gas falls by 10 and more decades on one stage |
| Second way | the start-up of the column in time: filled with its liquid, a holdup, implicit steps that grow until nothing is held back (relaxation: Komatsu, [J. Chem. Eng. Japan 10 (1977) 200](https://doi.org/10.1252/jcej.10.200)) |
| Salts of a volatile acid or base | solved as gas and caustic (NaHCO3 = NaOH + CO2; NH4Cl = NH3 + HCl), so no amount can fall below zero. The result is in the components of the flowsheet, and given flows and ratios are meant in their moles |
| Not solved | the error says why: all steam condenses in the cold feed, the gas is all taken up, a stage at 0 or 200 °C, far too strong |

| Result | Where |
|---|---|
| pH, ionic strength, water activity, crystals above saturation | `profile[].aqueous`; with `stage_ions: true` also `ions_mol_kg` |
| gas taken out | `state.gas_removed` |
| driven out of the liquid, ammonia held as a salt included | `state.stripped` |
| what the caustic became | `state.base_in_liquid`: the share of its charge beside each ion; OH- is what was not used |

**Carbon dioxide.** It reacts slowly in water, also with caustic. On an equilibrium stage it is taken up at once. Measured: 3 m of packing with 0.1 mol/L caustic bring air from 400 to 250 ppm (Tsai 2010); three equilibrium stages
leave nothing. So the CO2 of such a column is the best that is possible, not a design. HCl, SO2 and ammonia react at once.

**Sulfur dioxide into caustic or soda** ([decision 2026-12-31-06](../decisions/2026-12-31-06-so2-in-caustic.md); example `sulfur-dioxide-scrubber`): at any strength of sodium. Oxygen in the gas turns a part of the sulfite into sulfate; that is
not calculated, and the column warns (`SLOW_REACTION`). Two published scrubbers: 99.35 % taken up against 99.4 to 99.5 % here (pH 6.5), 91 against 93 to 94 % (pH 6.0).

**Refused:** the shortcut, a decanter, two liquids on the stages, a stage outside the range of the ion model (named by its number). **Warned:** a stage near the edge of the range (`METHOD_RANGE`), a salt above its solubility
(`SATURATED`; crystals inside a column are not calculated), CO2, and SO2 with oxygen (`SLOW_REACTION`).

**Diameter:** the density of the measured salt solutions (`sys.solution`), the surface tension of water (assumed; the notes say it). The viscosity of each stage is shown; Fair's rule does not use it.

**Too strong for Pitzer:** where electrolyte NRTL calculates the case, the message says first to choose it in this unit (every unit; `src/units/units.js` tries it before it says so).

## Design specifications and side draws (milestone M4)

Code: `src/units/columns/specifications.js` (the specifications), `src/units/columns/engine.js` (the side draws).
Reference: `validation/python/reference_mesh_specifications.py`; cases:
`validation/data/columns/specifications/cases.json`; tests: `test/columns-specifications.test.js`. The decision file
has the argument and what is left to decide: [decisions/2026-11-11-01-column-specifications.md](../decisions/2026-11-11-01-column-specifications.md).

**What can be asked.** In the rigorous column, each of these takes the place of a reflux ratio, a boil-up ratio, a
product flow or a duty (the column still takes two specifications; one with a decanter or for a reboiled stripper):

| Specification | In the block (`specifications: [...]`) | Meaning |
|---|---|---|
| purity | `{ kind: "purity", product, component, value, basis }` | the mole (default) or mass fraction of a component in the distillate, the bottoms or a side draw (`product: "side_draw"`, `draw: 2` for the second) |
| recovery | `{ kind: "recovery", product, component, value }` | the share of the component's total feed that leaves in that product |
| component flow | `{ kind: "component_flow", product, component, flow_kmol_h }` or `flow_kg_h` | the flow of a component in that product |
| stage temperature | `{ kind: "stage_temperature", stage, T_K }` | the temperature of any stage |

`distillate_purity: { component, value, basis }` and `bottoms_purity` are short forms of a purity.

**How it is solved.** An outer loop around the stage solver. The variables are the engine's own specifications that
were left open, in this order: the reflux ratio, the distillate flow, the boil-up ratio (and the flow of a side draw
given without one). Newton's method on the specifications, in the logarithm of a ratio and the logit of the
distillate's share of the feed, so that every trial point is a column; a purity or a recovery is compared as its logit,
so that 0.999 and an impurity of 0.001 are met to the same relative accuracy. The Jacobian comes from the converged
column itself: the stage solver's Jacobian gives how every stage answers to a ratio or a flow (the implicit function
theorem), so each outer step costs one column and one Jacobian. Every column starts from the last one solved. With
one variable, a scan of its range and a bracketing secant search take over where Newton's method fails. Where the
nearest value lies at an end of the scan, the search goes on toward that end, and where a column there cannot be solved it
halves the way to it. A condenser temperature is first walked from the closest column with the specification among the
MESH equations (decision 2026-12-22-06).

Why not write the specifications among the MESH equations, as DWSIM's Naphtali-Sandholm solver does (one in place of
each end's energy balance; `NewtonRaphson.vb`, read 2026-11-11)? Three reasons: that keeps the block-tridiagonal
Jacobian only for one specification per end, on that end's product (not a purity with a recovery of the same product,
a stage temperature inside the column, or a side draw); this engine reaches long, pure columns by a continuation that
starts from a column without separation, where no purity can be met (The ChemSep Book says the same of its
continuation in the efficiency: "it cannot, without modification, handle problems in which a product stream purity is
specified", section 13.5, p. 224); and a specification that no column can meet would only make Newton's method fail,
where the outer loop can say what the column reaches. The price is several column solutions for one answer.
The independent reference does write the specifications among its equations, so the two reach the same column by
different routes.

**What is reported.** `state.design_specifications` (and `checks.columns` through the request path): each
specification with the value asked, the value reached, their difference and the scaled residual;
`state.adjusted`: the reflux ratio, distillate flow, boil-up ratio or side-draw flow that was found. A column is
returned only when every specification is met within a scaled residual of 1e-6 (for a purity x about 1e-6 x (1 − x);
for a flow a relative 1e-6; for a temperature 1e-5 K).

**What is refused, and how.**

| Situation | What the column does |
|---|---|
| a purity or a recovery outside 0 to 1 (1 included), a component that is not fed, a component flow above its feed, purities of one product adding up to more than 1, a purity that a given product flow cannot hold | refuses before solving (`BAD_INPUT`), with the limit |
| a purity beyond a binary azeotrope, seen from the feed (two components, no decanter) | refuses (`OUT_OF_RANGE`) before solving, naming the azeotrope's composition and temperature by the column's own method, and what would do: a fraction on the feed's side, another pressure, an entrainer with a decanter (case E3) |
| one free variable, and no value of it gives the specification (a reflux ratio fixed below the minimum for a purity; a side-draw flow) | refuses (`OUT_OF_RANGE`): the largest and smallest value the specification reaches over the range solved, and where; names an azeotrope found near the product. Only where the whole range is accounted for: each end solved, a physical end (the reboiler has nothing left to do), or a stated reason why nothing beyond can meet it (the material balance, a limit reached, the top only colder or hotter) |
| one free variable, the value outside every column solved, and a part of the range that could not be solved | `NO_CONVERGENCE`: the closest column, the range solved, the part that was not, and what to try; not a statement that the specification cannot be met |
| two specifications that the stages cannot give even at a reflux ratio of 100 | refuses (`OUT_OF_RANGE`): what each reaches there; more stages, another feed stage, or less strict values |
| anything else that fails | `NO_CONVERGENCE`, with the closest point reached; not a statement that the specifications cannot be met |

Limits to know: the azeotrope test before solving is for two components; with three or more an azeotrope is named
only when the search finds one near the product the column reached. The scan uses a grid (15 distillate flows, 14
ratios, refined next to the best point), so an extremum narrower than the grid can be missed. A refusal next to a
pinch can take tens of seconds (ethanol + water at a fixed reflux ratio of 2 and 0.85 asked: about 27 s), because
the columns near the pinch are slow to solve; a solved case took 0.1 to 4 s in the tests. A purity that has two
solutions (a side draw's purity can pass through a maximum as its flow grows) returns the one nearest the start.

**Side draws.** `side_draws: [{ stage, phase: "liquid" | "vapour", flow_kmol_h }]`: a liquid or a vapour of a given
flow leaves a stage between the condenser and the reboiler, with that stage's composition and temperature (a liquid at
its bubble point, a vapour at its dew point). In the balances the draw is added to what leaves the stage (The ChemSep
Book, section 13.2.1, eqs. 13.1 to 13.3, p. 192); the profile's liquid and vapour flows are those that go on to the
next stage. Each side draw needs one stream on the block's outlet `side`, in the same order. Without `flow_kmol_h`
the flow is found, for one more specification (for example a recovery in the side draw). With two liquids on a
stage a liquid draw takes both in their proportion. Not built: a side draw on an absorber or a stripper, a draw of
one of two liquids. Pumparounds and draws by share: the next section. (A liquid distillate beside the vapour is the vapour + liquid condenser, below.)

**Validation.** Eight cases against the independent reference (flows within 2e-5 relative, mole fractions within
2e-6, temperatures within 1e-4 K): two purities; a recovery at a given reflux; a stage temperature with a component
flow; The ChemSep Book's benzene + toluene column (case B2) asked for its published distillate purity, 0.925473
(Figure 1.21), where CHEPTA's Peng-Robinson column needs a reflux ratio of 2.343 against the book's 2 with UNIFAC and
constant molar overflow (an agreement between two property methods, limit 25 %, for the maintainer to confirm); mass
fractions; ethanol + water with a purity below the azeotrope and a recovery; two side draws of given flows; a
side-draw flow found for a recovery (the reference by Brent's method). Converged is not validated against plant data.

## The full set of column specifications (proposal 0029)

Code: `src/units/columns/engine.js`, `specifications.js`, `column.js`. Reference:
`validation/python/reference_mesh_package.py`; cases: `validation/data/columns/specifications/package-cases.json`;
tests: `test/columns-spec-package.test.js`, and for CHEPTA-Lab's condenser at 53 C `test/columns-condenser-temperature.test.js`.
The survey of what other simulators offer: [research_notes/column-specifications/](../../research_notes/column-specifications/README.md).
Proposal: [0029](../../proposals/0029-full-column-specifications.md); decision:
[2026-11-26-09](../decisions/2026-11-26-09-column-spec-package.md).

| Place | Key | Meaning | Solved |
|---|---|---|---|
| condenser | `reflux_kmol_h` | the reflux flow L1 | among the MESH equations, cold included |
| condenser | `distillate_to_feed` | the distillate over the total feed (DWSIM's Feed_Recovery) | as a distillate flow of that share |
| condenser | `condenser_T_K` (total or partial) | a stage temperature of stage 1 | MESH from a restart profile; the outer loop cold (it fixes a composition) |
| condenser | `subcooling_K` (total) | the reflux and the distillate leave dT below their bubble point (DWSIM's subcooled total condenser) | their enthalpy in the balances; the distillate stream at that temperature |
| condenser | `condenser_T_K` with `"vapour_liquid"` | as before (proposal 0026); cold, by way of a column at a vapour share where the other attempts fail | MESH |
| reboiler | `reboiler_T_K` | a stage temperature of the last stage | as `condenser_T_K` |
| side stream | `side_draws[k].share` | a draw of that part of the stage's liquid or vapour, U = share (L + U) | MESH; cold, the draw at a fixed rate first (a few passes) |
| side stream | a draw without `flow_kmol_h` | its flow found for one more specification | MESH from a restart profile (its rate one more variable of its stage); the outer loop cold |
| side stream | `pumparounds: [{ from_stage, to_stage, flow_kmol_h, duty_kW \| return_T_K }]` | a liquid drawn, cooled, returned to a stage above | MESH (the band of the matrix widens to the two stages); cold, the column without them and their flows brought up in steps (The ChemSep Book, pp. 215-216) |
| stage | `stage_duties_kW` on a distillation column | side heaters and coolers (stages 2 to N - 1) | in the stage's energy balance |
| column | `specifications: [{ kind: "stage_temperature", stage, T_K }]` | any stage's temperature | MESH from a restart profile (new); the outer loop cold |
| column | `{ kind: "component_ratio", product, component, relative_to, value, basis }` | the ratio of two components' flows in a product | as a purity |
| column | `{ kind: "flow_ratio", numerator, denominator, value }` | the ratio of two of the column's flows: reflux, distillate, vapour_distillate, bottoms, boilup, feed, `{ flow: "side_draw", draw }` | as a purity |

Every temperature of a stage at its bubble point fixes a composition, as a purity does: the continuation in the
volatilities, whose first column has no separation, cannot hold one (The ChemSep Book, section 13.5, p. 224). So the
condenser's and the reboiler's temperatures take a purity's path: among the MESH equations from a restart profile,
the outer loop for the cold first call. A pumparound returned above its bubble point is refused (`OUT_OF_RANGE`):
part of it would boil. The block's duty includes the pumparounds' coolers and the stage duties, so the flowsheet's
energy balance closes. Projects with these keys are written in format 12 (`docs/schema/project-12.json`).

**Validation.** Ten cases against the independent reference (flows within 2e-5 relative, mole fractions within 2e-6,
temperatures within 1e-4 K; from a perturbed profile within 1e-7, 1e-8 and 1e-6 K), on the benzene + toluene column of
case M3 (Peng-Robinson): a reflux flow; the distillate's share with 8 K of subcooling; a partial condenser's and a
reboiler's temperature; a side heater with a draw by share; two pumparounds (by duty, by return temperature); a ratio
of two flows with a ratio of two components; a draw whose rate is found for its purity (the reference by Brent's
method); a vapour draw by share. Converged is not validated against plant data.
