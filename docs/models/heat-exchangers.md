# Heat exchangers, valves and pumps

What CHEPTA calculates for heat exchangers (proposal 0013), where the numbers come from, and how it is checked.
Code: [`src/units/heat-exchange.js`](../../src/units/heat-exchange.js) (the calculation),
[`src/units/units.js`](../../src/units/units.js) (the flowsheet blocks), [`src/ui/hx-logic.js`](../../src/ui/hx-logic.js)
(the Heat exchanger workspace of Unit models). Data: [`src/data/heat-transfer.json`](../../src/data/heat-transfer.json).

## Pre-sizing: Q = U A ΔT along the real curves

- **Zones.** The duty is split into equal heat steps (20 by default). At each step, each side's temperature comes from
  its own curve: a P-H flash of a process stream (with its pressure drop spread evenly), IAPWS-IF97 for steam and
  water, or a straight line for a fluid of the user's own. Each zone has the LMTD of its two ends (Lienhard and
  Lienhard, A Heat Transfer Textbook, 6th ed., eqn. 3.13), paired counterflow or cocurrent, and the zones' UA add up.
  A condensing or boiling stream is therefore sized on its real curve, not one LMTD.
- **Second law.** A temperature difference of zero or less at any zone boundary is an error that says where, never an
  area. The smallest difference (the pinch) is reported.
- **Arrangement.** Shell and tube (one or more shells, two tube passes each) and crossflow (neither stream mixed) use
  the LMTD correction F = NTU(counterflow) / NTU(arrangement), with NTU from the effectiveness-NTU relations of Table
  3.1 and eqns. 3.20-3.21, for ε and R of the terminal temperatures. One F for the exchanger: zone by zone, every
  small zone looks feasible and the temperature cross of a multipass exchanger would be hidden. With a side that
  changes phase, F from the terminal temperatures is an approximation, and the result says so. An effectiveness above
  what the arrangement can give is an error ("put more shells in series"). The crossflow relations of Table 3.1 are
  approximate (≃).
- **Two process streams** (the Process exchanger of the workspace) never mix, so each side may have its own
  system: `hot: { stream, sys }` (its components and method). The flowsheet block uses the flowsheet's one system.
  The minimum approach (`exchangerApproach`): the duty by bisection and regula falsi. In counterflow with no pressure
  drop the duty is first guessed by the two-stream composite-curve construction (decision 2026-12-01-01: the smallest
  over T of H_hot,in − H_hot(T + ΔT) + H_cold(T) − H_cold,in) and kept when the full-zone profile meets the approach
  within 1e-4 ΔT; `predictor: false` (an internal option of `exchangerApproach`, for tests that compare the two paths; a flowsheet has no switch) skips the guess. The
  result's `approach.predictor` says which path gave it.
- **U.** One of:
  - a service of Table 2.2 (typical ranges), the low end by default (the larger, safer area);
  - film coefficients (Table 1.1), fouling resistances (Table 2.3, the high end by default) and a plane wall:
    1/U = 1/h_hot + R_f,hot + t/k + R_f,cold + 1/h_cold (eqn. 2.36), with k of a metal of Table A.1, interpolated
    linearly in temperature at the mean of the two sides; outside the table its end value with a warning (refused in
    the strict range mode, 2026-11-13);
  - the user's own value.

  Film coefficients are not a more rigorous route: Table 1.1 gives single examples of each order of magnitude (water
  at 10 m/s, an aniline-alcohol mixture at 3 m/s), not values for a given stream, so the U from them can lie far from
  a service range of Table 2.2 (with the defaults 1125 against 60 W/(m² K)). Coefficients calculated from the stream's
  properties and the geometry (Lienhard and Lienhard, chapters 7-9) are proposed for later.
- **F = 1 with an isothermal side.** Against condensing steam (or a fluid at one temperature) F is 1 for every
  arrangement ("If one flow remains at constant temperature ... F must go to one", section 3.2, p. 116).
- **Utilities.** Saturated steam at a pressure (condensing; its flow from the latent heat), water between two
  temperatures (IAPWS-IF97), a fluid of the user's own (a constant temperature, or two with a heat capacity), electric
  heating (no area). Utility temperatures and prices are the user's: no open table was found.
- **Wall thickness.** Lamé's thick cylinder (1852, § 80, eqns. 22-23): the hoop stress at the inner wall equals the
  allowable stress times the joint efficiency, R'/R = √((A + P)/(A − P)); plus a corrosion allowance. The allowable
  stress is the user's: ASME Section II, Part D is paywalled, and no open table of allowable stresses was found. No
  material is recommended from the pressure.

## Rating: the duty and outlets of a given exchanger

`exchangerRating` (proposal 0013, step 8) takes the area, U and the arrangement and finds the duty at which the zone
areas of pre-sizing add up to the area given; the outlets follow. Water and a fluid with inlet and outlet give their
flow (`flow_kg_h`) instead of the outlet temperature; steam and a fluid at one temperature need nothing more.

- **The largest duty** of the inlets: each side brought to the other's inlet temperature (a process stream by a P-H
  flash, water by IAPWS-IF97); the effectiveness is the duty over it. Two sides at constant temperature have no bound,
  and are refused.
- **The search.** The area grows with the duty from zero; a duty that would cross the temperatures, or that the
  arrangement cannot reach, counts as an infinite area, so the search stays where the exchanger can work. Bisection
  with the Illinois form of regula falsi, on 10 zones; the result is then calculated with all the zones, and the area
  of that last calculation is said when it differs from the one given by more than 0.2 %.
- **What it is not.** U is the one of section 2 (a service, the films or the user's): the film coefficients are not
  calculated from the exchanger's geometry and flows (a later proposal, as for pre-sizing).
- **Design first, then rate** (the maintainer, 2026-10-21: "the area should be calculated at the design phase as a
  pre-sizing and then it is kept that area and U"). In the workspace, Design or Rating in the ribbon: switching to
  Rating starts from the area the design just calculated, and from the utility's flow; U comes from the same settings.
  The area then replaces the process outlet (utility exchanger) or the specification (process exchanger). The utility
  heats when it enters hotter than the process stream, else it cools; electric heating has no area to rate.
- **In the flowsheet**, a heater with a utility and U, or a two-stream exchanger with U, is designed and solved first;
  "Rate this exchanger" then keeps the area and U of that solution as its specification (`A_m2`; U as a value; water
  or a fluid with its flow of the design instead of its outlet), and remembers the design (`spec.design`): "Back to the
  design" restores it.

## In the flowsheet

- `heater` with `sizing: { utility, U, arrangement }`: the area and the utility's flow; the outlet stays as specified.
  Rated: `A_m2` with the sizing (water or a fluid gives `flow_kg_h`) instead of the outlet: the outlet follows.
- `hx`: two process streams (ports `hot` and `cold`), adiabatic overall; one specification: an outlet temperature or
  vapour fraction of either side, the duty, the minimum approach (`dTmin_K`, found by bisection and regula falsi;
  a target the arrangement cannot reach is an error), or the area of an existing exchanger (`A_m2`, with `U`:
  rating). A recycle through it is torn as any recycle (a feed-effluent
  exchanger). On the first pass of a recycle, a side without flow exchanges nothing.
- `valve`: a P-H flash at the inlet enthalpy and the outlet pressure: a throttle. A gas cools by the Joule-Thomson
  effect and a saturated liquid partly flashes, when the method has a real-gas vapour (Peng-Robinson or SRK); an
  activity model's ideal-gas vapour keeps its temperature, and the valve says so. Checked against CoolProp's
  Peng-Robinson ([`validation/python/reference_valve.py`](../../validation/python/reference_valve.py)): methane from 50
  to 10 bar, 300.00 to 280.21 K; liquid propane and n-butane flashing, within 0.005 K and 0.0015 in vapour fraction.
  CoolProp's reference equations of state give 282.45 K for the methane: the 2.2 K is Peng-Robinson's own.
- `pump`: power = V ΔP / η, with V the inlet's volume flow from the liquid-density records (molar volumes added); the
  outlet from H_out = H_in + power. A vapour at the inlet is refused. **A slurry** (the maintainer, 2026-11-06): only
  the liquid phase's volume counts, as in DWSIM's pump (its open source, `Pump.vb`, branch "windows", lines 686-687);
  the solid rides along, with the warning `SLURRY` (the power ignores the slurry's rheology; no solids limit). A
  component without a liquid density at a mole fraction of at most 1 % in the liquid is left out of the volume, with
  the warning `DENSITY_MISSING`; above that the pump refuses. η defaults to 0.75, the low end of the "target
  pump efficiencies ... 75 to 85 percent" of NC State Extension AG-452-6; the U.S. DOE's Improving Pumping System
  Performance (2006) gives "from 35% to more than 90%".
- `compressor` and `expander` (proposal 0013, step 6): the isentropic outlet is the P-S flash at the inlet's entropy
  ([thermodynamics.md](thermodynamics.md#mixture-entropy)), w_s = h_s − h_in; the work is w_s/η (compressor) or η w_s
  (expander, negative), the outlet from H_out = H_in + power. An inlet with liquid is refused; liquid that forms along
  the isentropic path is said. η defaults to the U.S. NETL's Process Modeling Design Parameters (2019, public domain):
  0.75 for a compressor, the lower of its single-stage compressors' 75 and 84 % (Exhibits 5-7 and 4-8); 0.80 for an
  expander, its boiler feed pump turbine (Exhibit 4-3; its steam turbines 85-93.5 %). Checked against an independent
  Peng–Robinson ([`validation/python/reference_compressor.py`](../../validation/python/reference_compressor.py)):
  methane, nitrogen and carbon dioxide compressed, methane + ethane compressed and expanded, propane expanded from
  saturated vapour into the dome: isentropic outlets within 0.11 K (0.10 K for the mixture: CHEPTA's ethane ideal-gas
  record is 0.6 % below CoolProp's cp0), work within 0.1 %.
- Energy streams: [flowsheet.md](flowsheet.md#blocks-layer-4).

## The least heating and cooling a flowsheet needs

Pinch analysis (proposal 0031, steps A1 and A2; `src/flowsheet/heat-targets.js`). Hot streams could heat cold ones. How much steam and cooling water is then still needed?

```
node bin/chepta.mjs heat examples/heat-targets-benzene-toluene.chepta.json --dt-min 10
This plant uses 3144 kW of heating; 2599 kW would be enough. This plant uses 3071 kW of cooling; 2526 kW would be enough. Pinch: 86.2 °C on the hot side, 76.2 °C on the cold side ...
```

The same from a program, `CHEPTA.utilityTargets(result, { dTmin_K: 10, exclude: ["E2"], include: ["R1"] })` with a solved flowsheet, and as the request or assistant's tool `heat_targets`.
On the screen: the flowsheet's tab Energy ([ENERGY_USE.md](../ENERGY_USE.md)). Without options the settings saved in the flowsheet (`heatIntegration`) are used, else the defaults; `exclude` and `include` also take one stream of a block, `"T1:condenser"`.
A result that was saved needs its project as well: `{ project }`. `CHEPTA.problemTable(streams, { dTmin_K })` takes streams typed by hand.

| Word | Meaning |
|---|---|
| Smallest temperature difference (`dTmin_K`) | how much hotter the giving stream must be; 10 K unless you say otherwise. Smaller: less steam, larger exchangers |
| Pinch | the temperature where the heat is scarcest. Above it the plant only lacks heat, below it the plant only has too much |
| Wrong side | a heater below the pinch, a cooler above it, or an exchanger that carries heat across it. Together they are exactly what the plant uses too much |

**What is counted**

| Block | Its heat is needed or given |
|---|---|
| Heater, cooler, flash drum, first effect of an evaporator | along the real curve from the mixed inlet to the outlet |
| Exchanger between streams | both sides: the target belongs to the process, not to the exchangers it has |
| Condenser | along the curve of the vapour that leaves the stage below it |
| Reboiler | along the curve of the liquid that leaves the stage above it; in the shortcut column all at the temperature of the bottoms |
| Pumparound | along the curve of the liquid drawn |
| Crystallizer, extraction, heated stage | at its own temperature |
| Two blocks joined by an energy stream | both sides, or neither when one is left out |
| **Left out:** reactors | their duty holds the heat of reaction. `include` takes in one that is at one temperature |
| **Left out:** component separator, membrane, heat through a pipe's wall | no path of temperatures |
| **Left out:** a duty below 0.1 % of all duties | shown, not counted |

What is left out stands in the answer with its reason, and counts neither in the target nor in what the plant uses.

**What to draw from the answer** (kW and K): `composite.hot` and `composite.cold` are the two curves as `[heat, temperature]`, already placed so that they come closest at the pinch;
`grand` is the heat flow against the shifted temperature (hot streams `dTmin/2` colder, cold streams `dTmin/2` hotter); `streams` holds every stream with its pieces; `blocks` and `matches` say what lies above and below the pinch.

**Limits.** It is a limit from temperatures, not a design: it says nothing about cost, distance, safety or start-up. One hot and one cold utility: steam levels come with step A4.
A plant whose exchangers work closer than `dTmin_K` can use less than its target; the answer says so. A negative `cross_pinch_kW` means the same for one exchanger.

**Checked** in [`test/heat-targets.test.js`](../../test/heat-targets.test.js): two open worked examples exactly; 60 random sets of streams, hydrocarbon mixtures and boiling butane against an independent calculation
([`validation/python/reference_heat_targets.py`](../../validation/python/reference_heat_targets.py)); the energy balance on every flowsheet; the duties against the cost engine's. Numbers and sources: [the decision](../decisions/2026-12-29-04-heat-targets.md).

## Trying a design of exchangers between the streams

Proposal 0031, step A5; `src/flowsheet/heat-network.js`. The section above says how much heat could be reused. Here you say **which stream heats which**, and see what that gives.

```
node bin/chepta.mjs heat examples/heat-targets-benzene-toluene.chepta.json --network examples/heat-network-benzene-toluene.json
```

On the screen: [ENERGY_USE.md](../ENERGY_USE.md#try-heat-exchangers-in-five-steps). `--network saved` is the design drawn there; `--network today` starts from the exchangers the flowsheet has. From a program: `CHEPTA.evaluateNetwork(CHEPTA.utilityTargets(result), network)`; as the request or assistant's tool: `heat_network`.

**A design**

```json
{ "exchangers": [
    { "id": "X1", "hot": "T1:condenser", "cold": "E1:cold", "duty_kW": 400 },
    { "id": "X2", "hot": "E3:hot", "cold": "E1:cold", "duty_kW": 144, "cold_after": "X1" },
    { "id": "C1", "hot": "E3:hot", "utility": "cold", "hot_after": "X2" } ] }
```

| Key | Meaning |
|---|---|
| `hot`, `cold` | the streams, by the names of the table "stream" that `chepta heat` prints |
| `duty_kW`, or `T_hot_out_K`, or `T_cold_out_K` | one of them. An outlet at the boiling point is refused: it does not say how much boils |
| `hot_after`, `cold_after` | the exchanger this stream leaves just before; nothing: the first one. **A cold stream is followed from its cold end** |
| `utility` | `"cold"`: a cooler; `"hot"`: a heater. Without a duty it takes the rest. You need not place them: what is left over is listed |
| `U` | W/(m² K), or `{ "service": "..." }` as in the exchanger block: then the area too |
| `splits` | `[{ "id": "S1", "stream": "E1:cold", "branches": [0.6, 0.4], "after": "X1" }]`. `"cold_after": "S1.1"` is the start of the first branch, `"S1"` the place after the branches are together again |

**What comes back**

| Answer | Meaning |
|---|---|
| Closest approach (`dT_min_K`) | the smallest temperature difference anywhere along the exchanger, also inside where a stream starts to boil. Below your smallest difference: a warning. Zero or less: refused |
| Could move (`largest_duty_kW`) | the most this exchanger could take at its place with your smallest difference, while the others keep their duties |
| Heat that could still be reused, and where | exchangers that move heat across the pinch, heating below it, cooling above it. The lines add up to what the design needs above the least possible |
| Units | exchangers, heaters and coolers. "Usual" is streams + utilities − 1, counted on each side of the pinch for the least heating (Mann 1999, equations 3.2 and 3.3). A guide: some plants need one more, some fewer |
| `bands` | where each exchanger lies on the two curves, for a drawing |
| Not placed (`unplaced`) | with `on_problem: "unplaced"`, for an old design after the flowsheet changed: what cannot work any more is taken out with all that stands after it |

**How to find a good design.** Join hot streams above the pinch with cold ones above it, and below it the same. Start at the pinch, give each exchanger its largest duty, then look at "where heat could still be reused".

**Limits.** Counterflow; no pressure drop of the new exchangers; no cost, distance, safety or start-up; the flowsheet does not change. To keep a design, draw the exchangers and solve again.

**Checked** in [`test/heat-network.test.js`](../../test/heat-network.test.js): two printed networks, 80 random designs against [`validation/python/reference_heat_network.py`](../../validation/python/reference_heat_network.py), butane against CoolProp, and one design drawn into its flowsheet. Numbers and sources: [the decision](../decisions/2026-12-29-09-heat-network.md).

## How it is checked

[`test/heat-exchange.test.js`](../../test/heat-exchange.test.js),
[`test/energy-streams.test.js`](../../test/energy-streams.test.js),
[`test/hx-workspace.test.js`](../../test/hx-workspace.test.js), [`test/rating.test.js`](../../test/rating.test.js):

- Lienhard and Lienhard's worked examples: Example 3.6 (LMTD 52.79 K, 22.73 m²), the steam condenser of section 3.2
  (LMTD 28.85 K), Example 3.5 sized back (30 m²) and rated (30 m²: ε 0.596, 656.0 kW, 84.4 and 72.8 °C; the book
  rounds ε and reads 655.6 kW);
- rating against the effectiveness-NTU relations of every arrangement (one and two shells, R below and above 1,
  within 0.2 %), against 1 − exp(−NTU) with one side at a constant temperature, and on real curves (a process stream
  against steam and against cooling water, the flowsheet block): sized back by pre-sizing, the area is the one given
  within 0.3 %;
- an independent calculation with CoolProp 8.0.0 ([`validation/python/reference_heat_exchange.py`](../../validation/python/reference_heat_exchange.py)):
  n-butane condensed and subcooled against cooling water, and boiled by steam (Peng-Robinson, IAPWS-IF97), duty, area,
  water and steam flows within 0.5 % (0.05-0.13 % found);
- the effectiveness-NTU relations inverted for every arrangement; the limits of one shell refused; a cross refused;
- Lamé's hoop stress back to the allowable stress; the thin-wall limit;
- energy feeds, a block's heat into another, a loop closed by an energy stream (torn on its duty, with every solver),
  a feed-effluent exchanger with a recycle, the valve and the pump.

**A limit found on the way:** CHEPTA's flash of pure water takes its vapour as an ideal gas (or Peng-Robinson), not
IAPWS, so its latent heat at 300 kPa is about 1.2 % above IF97 (0.7 % with a Peng-Robinson vapour). A process stream of
water sized against steam carries that difference; the steam and water utilities themselves use IF97.
