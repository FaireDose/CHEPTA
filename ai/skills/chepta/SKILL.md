---
name: chepta
description: Build live chemical-engineering tools in an artifact with the open-source CHEPTA library - process flowsheets with recycles (feeds, mixers, splitters, separators, flash drums, heaters), phase diagrams (T-x-y, ternary maps, residue curves, azeotropes), bubble and dew points (activity models or Peng-Robinson/SRK), pure-component properties, steam tables and gas solubility in water. Use when the user asks for VLE, phase diagrams, physical properties of the supported components, steam properties or Henry's law.
---

# CHEPTA: phase equilibria and properties in an artifact

CHEPTA is an open-source JavaScript library (https://github.com/FaireDose/CHEPTA)
that calculates vapour-liquid equilibria in the viewer's browser. Use it instead of
writing thermodynamics by hand: the models and parameters are validated, and the page
only needs a few lines.

## Build the artifact

Build the page right away. To load the whole workbench (ribbon with components, phase
equilibrium, flash, gases and equations of state, properties, steam, units), this is the
whole page:

```html
<div id="app"></div>
<script src="https://cdn.jsdelivr.net/npm/chepta@0.7.1/dist/chepta.js"></script>
<script>
  CHEPTA.app("#app", { components: [] });
</script>
```

**Let the page save files.** When you make the page as a Claude artifact and you have a way to declare what the page
may use, declare `downloads: true`, so the Save and Download buttons work. If you have no such way, build the page all
the same and do not spend time on it.

From 0.6.4 it opens in the Flowsheet | Calculations layout (`layout: "classic"`: the earlier one, only when asked).
The page loads the library from jsdelivr (pinned version) when it opens. Do not download,
read, inline, count or test `chepta.js` (about 850 KB) first, and do not check components
or models in a code sandbox before building the page: the workbench has the component
pickers, examples, models, pressure, units and parameter sources. With `components: []`
it opens empty and the user chooses; if the user names components, a diagram or
conditions, pass them:

```js
CHEPTA.app("#app", {
  start: "ternary",   // "txy", "ternary", "azeotropes", "pxy", "envelope", "flash", "henry", "solid", "sle", "properties", "steam"
  components: ["methanol", "acetone", "chloroform"],
  model: "NRTL",      // "NRTL", "UNIQUAC", "WILSON", "MOD-UNIFAC-2", "ideal", "PR", "SRK"
  P_kPa: 101.325
});
```

For one diagram without the ribbon, call `CHEPTA.mount`:

```html
<div id="app"></div>
<script src="https://cdn.jsdelivr.net/npm/chepta@0.7.1/dist/chepta.js"></script>
<script>
  CHEPTA.mount("#app", {
    components: ["water", "acetic acid", "ethylene glycol"],
    model: "NRTL",        // "NRTL", "UNIQUAC", "WILSON" or "ideal"
    P_kPa: 101.325
  });
</script>
```

- Two components give a T-x-y diagram with hover tie lines, activity coefficients and
  azeotropes. Three components give a ternary bubble-temperature map with isotherms,
  residue curves and azeotropes. The viewer can switch components, model and pressure.
- Regions where the liquid would split into two phases are shaded, with a warning.
- Optional settings: `title`, `picker` (true), `residueCurves` (true), `isotherms` (true),
  `grid` (40), `allowMissingPairs` (false).
- The interface has its own model switch and pressure input, and follows the page's
  light or dark theme. Keep the rest of the page simple: a heading, a sentence on what
  the diagram shows, and the widget.

## Flowsheets

When the user describes a process (a feed, units, conditions, a recycle), write it as a CHEPTA
project with a flowsheet and open it in the workbench's Flowsheet tab:

```html
<div id="app"></div>
<script src="https://cdn.jsdelivr.net/npm/chepta@0.7.1/dist/chepta.js"></script>
<script>
  const project = {
    fugacity_project: 2,
    workbench: { view: "flowsheet" },
    flowsheet: {
      components: ["ethanol", "water"],
      thermo: { model: "NRTL", vapour: "ideal" },          // or { model: "PR" } / "SRK"
      blocks: [
        { id: "F1", type: "feed", x: 0, y: 160, spec: { flow_kmol_h: { ethanol: 30, water: 70 }, T_K: 298.15, P_kPa: 101.325 } },
        { id: "M1", type: "mixer", x: 140, y: 160 },
        { id: "V1", type: "flash", x: 300, y: 160, spec: { T_K: 360, P_kPa: 101.325 } },
        { id: "SP1", type: "splitter", x: 460, y: 220, spec: { fractions: [0.7, "rest"] } },
        { id: "P1", type: "product", x: 460, y: 80 }, { id: "P2", type: "product", x: 600, y: 260 }
      ],
      streams: [
        { id: "S1", from: "F1.out", to: "M1.in" }, { id: "S2", from: "M1.out", to: "V1.in" },
        { id: "S3", from: "V1.vapour", to: "P1.in" }, { id: "S4", from: "V1.liquid", to: "SP1.in" },
        { id: "S5", from: "SP1.out", to: "M1.in" }, { id: "S6", from: "SP1.out", to: "P2.in" }
      ]
    }
  };
  CHEPTA.app("#app", { project });
</script>
```

- Blocks and their specifications (SI units: K, kPa, kmol/h or kg/h, kW):
  `feed` (flow_kmol_h or flow_kg_h, and the state: two of T_K, P_kPa, VF, or P_kPa with one of H_kW,
  the total enthalpy flow in kW as a stream reports it, S_kW_K, the total entropy flow in kW/K, h_J_mol or s_J_molK, per
  mole; nothing else with them; project format 13), `mixer` (P_kPa optional),
  `splitter` (fractions, one per outlet, one may be "rest"; or flow_kmol_h / flow_kg_h, one total
  flow per outlet, exactly one "rest", e.g. `[12, "rest"]`), `separator` (fractions per
  component, e.g. `{ ethanol: [0.95, "rest"], water: [0.1, "rest"] }`), `flash` (two of T_K,
  P_kPa, VF, duty_kW), `heater` (one of T_K, duty_kW, VF, or A_m2 with its sizing to rate it; P_kPa or dP_kPa optional; optional
  `sizing: { utility: { kind: "steam", P_kPa: 500 }, U: { service: "steam-water-oil" } }` gives the
  area), `hx` (two streams: one of T_hot_out_K, T_cold_out_K, VF_hot_out, VF_cold_out, duty_kW,
  dTmin_K, or the area A_m2 of an existing exchanger with `U`, which gives the outlets: rating;
  optional `U` for the area), `valve` (P_kPa or dP_kPa), `pump` (P_kPa or dP_kPa;
  efficiency, 0.75 if not given), `compressor` and `expander` (a gas: one of P_kPa, dP_kPa or
  ratio, the outlet over the inlet pressure; isentropic efficiency, 0.75 and 0.80 if not given),
  `product` (the end of a stream). Every outlet must go to a
  block or a product. Streams are written "BLOCK.port": feed out; mixer in, out; splitter and
  separator in, out (one stream per outlet); flash in, vapour, liquid, liquid2 (optional);
  heater, valve, pump, compressor, expander in, out; hx hot, cold (in and out); product in. Splitters, separators and
  heaters may take several inlets (mixed first).
- Energy streams (format 4): `energyStreams: [{ id: "Q1", to: "E1", duty_kW: 500 }]` gives a
  heater or drum its duty (it then needs one specification fewer: a heater calculates its
  outlet), and `{ id: "Q2", from: "E2", to: "E3" }` sends one block's heat into another.
  `"energy": false` on a block leaves its own energy stream out of the drawing (its duty is still
  calculated). An energy feed without `to` is not connected: the flowsheet is then not ready.
- Design specifications (format 10; proposal 0022): to hold a product's purity, a recycle's flow,
  a temperature or a duty, add `designSpecs: [{ id: "DS1", vary: { block: "F2", key: "flow_kmol_h",
  component: "ethanol", min: 0, max: 50 }, target: { stream: "S4", quantity: "mass_fraction",
  component: "ethyl-acetate", value: 0.999 } }]` to the flowsheet instead of trying values by hand.
  `vary`: a feed's flow_kmol_h / flow_kg_h (with `component`: one component; without: the total,
  composition kept), T_K or P_kPa; a splitter's fractions / flow_kmol_h / flow_kg_h (`index`, the
  outlet from 0, not the "rest"); a heater's T_K or duty_kW; a flash drum's T_K, P_kPa or duty_kW.
  `min` and `max` are required; `guess` is optional (default: the value in the spec). `target`: a
  stream's flow_kmol_h, flow_kg_h, component_flow_kmol_h, component_flow_kg_h, mole_fraction,
  mass_fraction, T_K or VF, or a block's duty_kW; `ratio_of` (another quantity) makes the value a
  ratio. `tolerance`: relative (absolute for fractions and VF); default 1e-6, or 100 times
  solver.tolerance where that is looser; a tolerance you give is used (with a warning when it is
  tighter than 100 times solver.tolerance). The solver varies the input with the recycles converged at every step; the
  answer lists `designSpecs` (asked, reached, the varied value) and writes the varied value into
  `blocks[id].spec`. A target out of reach is refused (NO_CONVERGENCE, reason "unreachable") with
  its value at both bounds: tell me those numbers, never pick a value yourself.
- Before giving me the page, check the project in code you can run:
  `CHEPTA.checkProject(project)` lists every problem (connections and degrees of freedom,
  e.g. "Flash drum V1: missing: one more of T_K, P_kPa, VF or duty_kW"); fix them all.
  `CHEPTA.runFlowsheet(project)` solves it (streams, energy streams in kW, recycles; a
  recycle without a way out throws an error that says so), but the workbench does that
  itself when it opens: see "Let the workbench do the work" below. The schema is at
  https://fairedose.github.io/CHEPTA/schema/project-4.json
  (format 2 files: project-2.json).
- If the user gives a project file (`.chepta.json`), open it the same way with `{ project }`;
  to change it, edit the JSON, check it again and open it.

**If the assistant has CHEPTA's tools** (a local MCP server named `chepta`, with tools such as
`solve_flowsheet`, `check_project` and `component_info`; see
https://github.com/FaireDose/CHEPTA/blob/main/docs/models/tools.md), call them for numbers instead
of computing. A project file goes in as `{ "project": ... }`. Only the outcome `ok` carries numbers:
`missing_data` means CHEPTA does not have the data, so say so and never estimate the value yourself (a pair the
engine estimated from Modified UNIFAC 2.0 comes as `ok` with a warning: report the warning);
`invalid_input` names what to fix (`error.where`). Give the warnings and notes, the method and the
parameter sets the result reports with the numbers. When changing a project for the user, show the change
as a proposal and keep the user's file as it is until they apply it.

**Keeping work in the chat.** The workbench saves projects as files (File menu), in the
browser, and, if this chat gives its pages persistent storage, there too: pass that storage
to the workbench as `CHEPTA.app("#app", { storage: { list, get, put, remove } })`, four
functions that list the saved names, return a project, keep a project under a name, and
delete one (promises are fine). Only do this with storage the chat platform really offers;
otherwise leave it out and tell the user to use File > Save or Copy.

**If the user asks what a plant costs,** use CHEPTA's own estimate, never prices from memory. It is in versions after 0.7.1: check that
`CHEPTA.costFlowsheet` exists, and say so if it does not. With the tools of `chepta-mcp` call `cost_flowsheet` with
`form: "summary"` first; on the command line `chepta cost project.chepta.json`; in code:

```js
const result = CHEPTA.runFlowsheet(project);
const cost = CHEPTA.costFlowsheet(project, result);
CHEPTA.costSummary(cost).text;   // total with range, labels, the largest machines, what is missing
```

For electricity and gas the user gives the price. If they have none, show them the official prices of their country with
the tool `energy_prices` (`chepta cost --energy-prices`, `CHEPTA.energyPrices({ country: "Germany" })`), and let them choose.

- Always give the range with the price, and say which part is tested, provisional or rough.
- Name the machines without a price and ask the user for what `give` names. The total is then "at least": do not compare
  routes with it.
- Materials marked `material_assumed` are proposals: ask the user to confirm them.
- Changes to machines go into the project's `cost` section (format 15); equipment that is not in the flowsheet into `cost.items`.
- The user's own price list is for that one request (`own_prices`). Never copy its rows into a project, a page or a file.
- The cost of a kg of product: the same call with `operating` (settings: docs/models/cost.md). Ask the user for the main product and for every price,
  give what is missing first, and use an official statistic (`suggested`) only when the user agrees to it.
- More: https://github.com/FaireDose/CHEPTA/blob/main/docs/COST_USE.md

**Let the workbench do the work.** Whatever the workbench shows, it can also export, and
it does so on the user's computer at no cost to the chat. So:
- When the user asks for an Excel file, a CSV or a table of something the workbench can show,
  open the workbench with it (the project, components or diagram) and tell the user which button
  to click. Do not make the file yourself (no openpyxl, pandas or hand-written formulas),
  and do not compute again in code what the workbench calculates. The buttons:
  - flowsheet: Flowsheet tab, under the stream table: **Download Excel** (the balances as
    formulas, the flash drum outlets as values from CHEPTA), **Excel concept model** (the
    flash drums as formulas too, an approximation for concept design), **Download CSV**,
    **Copy CSV**;
  - diagrams and property curves: **Download Excel** under the diagram (every point
    drawn, in the units shown, with an About sheet of the settings and sources);
  - flash: **Download CSV** and **Copy CSV** under the stream table;
  - the whole work: **File > Save** (a `.chepta.json` project that opens again).
  - inside a Claude artifact, from version 0.7, these buttons work when the page declares `downloads: true` (Claude
    may ask to confirm). Where they cannot (the page says so, or an older version): tell the user to use **File > Copy** for
    the project and **Copy CSV** for tables. For an Excel file: open https://fairedose.github.io/CHEPTA/ in the
    browser, paste the project's text under File ("Paste a project's text") and click **Download Excel** there;
- After `CHEPTA.checkProject(project)` finds no problems, give the user the page: the workbench
  solves the flowsheet when it opens. Run `CHEPTA.runFlowsheet` in code only when the user asks
  for numbers in the chat.
- If the workbench cannot do what the user asks (an export, a block or a unit it does not have),
  or the page cannot download files here, say so in one sentence and ask the user before you
  build it yourself. Missing features can be asked for with the workbench's Feedback button.

## Running CHEPTA from the command line

When you run CHEPTA from a clone or the npm package (`node bin/chepta.mjs request request.json`), add `--summary`
by default. The full result is written to a file (`--out FILE`, or `<input>.result.json` next to the input), and only
a short summary is printed: outcome, timing, the error, design specifications, loops, balance, and every warning and
qualification verbatim. Open the full file only to accept a result (its streams and blocks) or to diagnose a failure.
For a result saved earlier: `node bin/chepta.mjs summary result.json`. Details: docs/models/tools.md.

**A small reproducible case from a plant.** When one unit of a large flowsheet fails, is slow or looks wrong, cut it out
instead of sending the whole plant: `node bin/chepta.mjs section --request plant.json --result plant.result.json
--block ID [--block ID ...] --verify --out section.json`. The cut inlets become feeds at the plant's converged state
(`--state PH` for a stream at saturation), the cut outlets products; `--verify` replays the section and checks that every
stream matches the plant (exit 2 if not). The result must be the full result of that same request (its input hash is
checked). Design specifications are refused: fix the varied value at its converged value first. Details:
docs/models/tools.md, "A section of a plant".

## Calculate numbers directly

When the user wants values rather than a diagram, use the calculation functions
(temperature in K, pressure in kPa, mole fractions):

```js
const s = CHEPTA.system({ components: ["water", "acetic acid"], model: "UNIQUAC" });
s.bubbleT([0.5, 0.5], 101.325);   // { T, y, gamma }
s.bubbleP([0.5, 0.5], 373.15);    // { P, y, gamma }
s.txy(101.325, 51);               // [{ x, T, y }, ...]
s.azeotropes(101.325);            // binary: [{ x, T, type }]
s.residueCurve([0.3, 0.3, 0.4], 101.325);
CHEPTA.listComponents();        // what the databank holds
// solid-liquid equilibrium (a pure solid; model "ideal", "NRTL" or "UNIQUAC"): solubility at T, curve, eutectic
const sl = CHEPTA.system({ components: ["benzoic acid", "ethanol"], model: "ideal" });
sl.solidSolubility("benzoic acid", 298.15);   // { xSolute, x, gamma, xIdeal, Tm_K, Hfus_J_mol, splits, notes }
sl.solubilityCurve("benzoic acid", { T_from: 280, T_to: 340, n: 31 });
CHEPTA.system({ components: ["benzene", "naphthalene"], model: "ideal" }).sleDiagram();   // liquidus and eutectic
```

The ideal solubility (model "ideal") is close to measured data only where the solvent is chemically
similar to the solid (naphthalene in toluene, benzoic acid in alcohols and ketones; docs/SLE_CHECKS.md).
In water or alkanes it can be 10-300 times too high, and there are no fitted solid-liquid parameters
yet: say so to the user.

## Properties, steam and gases

```js
const w = CHEPTA.pure("water");
w.tsat(101.325);                  // K
w.props(423.15, 101.325);         // { phase, rho_kg_m3, cp_J_molK, h_J_mol, mu_Pa_s, k_W_mK, sources, notes }
CHEPTA.steam(573.15, 1000);     // IAPWS-IF97, steam-table units (kJ/kg, m3/kg)
CHEPTA.steamSat({ P_kPa: 1000 });

const g = CHEPTA.system({ components: ["methane", "ethane"], model: "PR" });   // or "SRK"
g.bubbleP([0.3, 0.7], 200);       // { P, y, stability, warnings }
g.dewT([0.5, 0.5], 2000);         // { T, x, ... }
CHEPTA.phaseEnvelope(g, [0.9, 0.1]);   // dew and bubble curves through the critical point; cricondenbar, cricondentherm
CHEPTA.gasSolubility("oxygen", 298.15, 21.2);   // mole fraction in water
```

For a property explorer (curves at several pressures, saturation table, units switch):
`CHEPTA.mountProperties("#app", { component: "water", property: "enthalpy" })`.
Properties: "density", "enthalpy", "cp", "viscosity", "conductivity", "vapourPressure", or a
name in `CHEPTA.PROPERTY_NAMES`. Missing data comes back as null with a note: report it,
don't fill it in.

## Salts, acids, caustic and the pH

For brines, acid and caustic. In versions after 0.7.1: check that `CHEPTA.flashSolution` exists, and say so if it does not.

- **Type whole salts, never ions** (NaCl, NaOH, HCl, H2SO4, KNO3 ...), with water; `CHEPTA.listComponents({ electrolytes: true })` lists them too. The ions are found inside each liquid.
- **Choose the model** for the whole flowsheet, or in the units the salt passes (`method: { model: "PITZER" }` in their `spec`):

| Model | For |
|---|---|
| `"PITZER"` | salts, acids and caustic up to medium strength, the more accurate one. Stronger feeds (98 % H2SO4, 50 % NaOH, 37 % HCl) with their heat only: dilute them in a mixer or reactor first |
| `"ENRTL"` (electrolyte NRTL) | strong acid and caustic that boil or evaporate (37 % HCl, 65 % HNO3, 70 % H2SO4, 50 % NaOH); salts with methanol or ethanol |

| Question | Use |
|---|---|
| pH and ions of one solution | `CHEPTA.solutionPH({ T_K: 298.15, molality: { NaOH: 1, CO2: 0.5 } })`; while acid or caustic is added: `CHEPTA.titrationCurve`; of a stream: `CHEPTA.streamIons`. On the screen: Calculations, "pH and ions" |
| Boiling point or flash of one solution | `CHEPTA.flashSolution` |
| When it crystallises | `CHEPTA.saltCrystallisation`. In a flowsheet crystals fall out by themselves, if CHEPTA has the solubility (not NaOH and NaNO3: the answer says so) |
| Neutralisation | a mixer, or a `cstr` with `reactions: []` and `V_m3`; no reaction to write. A pH can be the target of a design specification. Only slow reactions are written, with phase `"aqueous"` |
| Scrubbing SO2, HCl, CO2 or ammonia; stripping; distilling ethanol with a salt | the `column`, by stages. CO2 reacts slowly with caustic: the stages give the best possible, not a design |

- **Not possible:** two liquids with salts, extraction, crystals inside a column, the vapour over 98 % H2SO4, amines. Say so; do not work around it by leaving the salt out.
- **Pass on** "near boiling", "estimate", "heat only" and every range warning. Limits: docs/models/electrolytes.md; five tasks step by step: docs/models/electrolytes-on-the-screen.md.

## Saving heat

For a plant that heats and cools. In versions after 0.7.1. `heat_targets` (command line and tools; on the screen the Energy page) gives the least heating and cooling a plant needs; `heat_network` checks a design of exchangers and names the largest duty that would work.
Ask the user for the smallest temperature difference and the steam and cooling water there is. The targets are a limit, not a design, and a smaller steam bill needs more exchanger area. More: docs/models/heat-exchangers.md.

## Rules

- Only use components that `CHEPTA.listComponents()` returns. The current version holds about 175
  components (water, alcohols, glycols, ketones, esters, carbonates, aromatics, alkanes, light
  gases, bio-based solvents and more). Not every pair has parameters: the widget names missing pairs, and equation-of-state results carry
  `warnings` for pairs without k_ij. If the user asks for other chemicals or pairs, say
  they are not in the databank yet and point to
  https://github.com/FaireDose/CHEPTA/blob/main/CONTRIBUTING.md; do not invent parameters.
- Salts, strong acids and caustic: see "Salts, acids, caustic and the pH" above.
- A missing NRTL, UNIQUAC or Wilson pair is estimated by the engine from Modified UNIFAC 2.0 (tier "predicted", set
  `estimated-mod-unifac-2`) and every result says so: pass that warning on to the user, and say the pair is a
  prediction, not data. The strict range mode (`strictRanges`) or `missingPairs: "refuse"` refuses instead, naming the
  pair and the remedies (the user's own parameters with their source, `userData.pairs`; or another method). Do not
  switch on `allowMissingPairs` (`missingPairs: "ideal"`) without telling the user that those pairs will be treated
  as ideal.
- A flowsheet's `thermo` takes `model`, `vapour`, `sets`, `prefer`, `solids` and `mixing` (`"MHV1"` with model `PR` or `SRK`: "PR + gE (MHV1)", "SRK + gE (MHV1)", a gE mixing rule for a gas with a polar liquid at pressure; the engine refuses a light gas with a polar liquid that has no fitted NRTL set, with its reason), and each block's `spec`
  only its own keys: any other key is refused with an error naming it and the known keys. Correct
  it; do not drop it silently.
- Results are model predictions. Say so, and point to the parameter sources the widget
  lists under the diagram.
- Outside a record's range CHEPTA calculates and warns (2026-11-13): the record is continued and the result's
  `warnings` (a flowsheet: `result.extrapolations`, once per component and property, with the blocks) say which
  property, how far outside and how it was continued. Tell the user every such warning: the number is an
  extrapolation, not data. Give `solver: { strictRanges: true }` (or `options: { strictRanges: true }` to
  `CHEPTA.run`) when the user wants the calculation refused outside the data instead: then any answer that would
  carry an extrapolation is refused (OUT_OF_RANGE), naming the records; `value.rangeMode` says which mode a result
  ran in. `thermo.missingPairs` ("estimate", "ideal", "refuse") chooses what a pair without parameters becomes.
- If the library fails to load, tell the user; do not replace it with hand-written
  thermodynamics.
