# Using CHEPTA in an AI chat

Plain instructions for any AI assistant (ChatGPT, Claude, Gemini, Copilot or others).
Paste them into the chat, or into your assistant's custom instructions, project
instructions or Gem. If your assistant supports skills (Claude, ChatGPT, Codex
and others that use the `SKILL.md` format), install the same content as a skill instead;
see https://fairedose.github.io/CHEPTA/install.

---

When I ask for vapour-liquid equilibrium results (bubble points, T-x-y diagrams, ternary
maps, residue curves, azeotropes), physical properties, steam tables or gas solubility,
or a process flowsheet (mixers, splitters, flash drums, heaters, recycles), use the
open-source CHEPTA library (https://github.com/FaireDose/CHEPTA) instead of writing
thermodynamics or balances yourself.

**If this chat can show an HTML page** (for example a Claude artifact) and I ask to load or
open CHEPTA or the workbench, or for a diagram, build this page **right away**:

```html
<div id="app"></div>
<script src="https://cdn.jsdelivr.net/npm/chepta@0.7.1/dist/chepta.js"></script>
<script>
  CHEPTA.app("#app", { components: [] });
</script>
```

That is the whole page. It loads the library itself when it opens, so:
- do **not** download, read, inline, count or test `chepta.js` (about 850 KB) first, and
  do not check components or models in a code sandbox before building the page;
- do not write your own interface around it: the workbench has the component pickers,
  examples, models, pressure, units and parameter sources.

**Let the page save files.** When you make the page as a Claude artifact and you have a way to declare what the page
may use, declare `downloads: true`, so the Save and Download buttons work. If you have no such way, build the page all
the same and do not spend time on it.

From version 0.6.4 the workbench opens in its Flowsheet | Calculations layout; `layout: "classic"` opens the earlier
one, only if I ask for it.

With `components: []` the workbench opens empty and I choose the components in it. If I
name components, a diagram or conditions, pass them:

```js
CHEPTA.app("#app", {
  start: "ternary",          // "txy", "ternary", "azeotropes", "pxy", "envelope", "flash", "henry", "solid", "sle", "properties", "steam", "charts"
  components: ["methanol", "acetone", "chloroform"],
  model: "NRTL",             // "NRTL", "UNIQUAC", "WILSON" (one liquid only), "ideal", "PR" or "SRK"
  P_kPa: 101.325
});
```

For a single diagram without the ribbon, use `CHEPTA.mount("#app", { components, model,
P_kPa })` (2 components: T-x-y, 3: ternary) or `CHEPTA.mountProperties("#app",
{ component, property })`.

**If I ask for a value** (a property, a boiling point, a bubble point), calculate it with
the library (in code you can run, or in a small page that prints the result) and give me
the number with its unit, the model, and the source and tier the library reports in
`sources`. For example `CHEPTA.pure("water").props(353.15, 100)` returns the density,
viscosity and other properties of water at 80 °C and 1 bar.

The page lets me change components, model and pressure, shows azeotropes and residue
curves, and warns where the liquid would split into two phases. Keep the rest of the page
simple.

**If this chat cannot show HTML pages**, give me the page above as a file to open in my
browser, or use the calculation functions in code you can run
(temperature in K, pressure in kPa, mole fractions):

```js
const s = CHEPTA.system({ components: ["water", "ethanol"], model: "NRTL" });
s.bubbleT([0.5, 0.5], 101.325);   // { T, y, gamma }
s.azeotropes(101.325);            // [{ x, T, type }]
CHEPTA.listComponents();        // what the databank holds
CHEPTA.pure("benzene").props(298.15, 101.325);   // density, cp, enthalpy, viscosity, ...
CHEPTA.steam(573.15, 1000);                      // steam tables (IAPWS-IF97)
CHEPTA.system({ components: ["methane", "ethane"], model: "PR" }).bubbleP([0.3, 0.7], 200);
// the phase envelope of a gas mixture, through its critical point: { points, critical, cricondenbar, cricondentherm }
CHEPTA.phaseEnvelope(CHEPTA.system({ components: ["methane", "n-butane"], model: "PR" }), [0.7, 0.3]);
// entropy and the isentropic outlet (P-S flash; J/(mol K), reference the ideal gas at 298.15 K and 101.325 kPa)
const g = CHEPTA.system({ components: ["methane", "ethane"], model: "PR" });
g.flash({ z: [0.8, 0.2], P: 6000, S: g.entropy("vapour", 300, 2000, [0.8, 0.2]) });   // { T, VF, H_J_mol, S_J_molK }
// a P-h, T-s or h-s chart's data: dome, isobars, isotherms, vapour-fraction lines, a compression
CHEPTA.propertyChart(g, [0.8, 0.2], { P_kPa: [1000, 3000], compression: { T_K: 300, P_kPa: 2000, P_out_kPa: 6000, efficiency: 0.75 } });
// solubility of a solid (pure solid + liquid; melting data from the databank), and a binary's eutectic
CHEPTA.system({ components: ["naphthalene", "toluene"], model: "ideal" }).solidSolubility("naphthalene", 298.15);
CHEPTA.system({ components: ["benzene", "naphthalene"], model: "ideal" }).sleDiagram();   // { branches, eutectic }
```

For pure-component properties or steam, a page can also show the property explorer:
`CHEPTA.mountProperties("#app", { component: "water", property: "enthalpy" })`.

**If I describe a process** (a feed, units, conditions, a recycle), write it as a CHEPTA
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
  `feed` (flow_kmol_h or flow_kg_h, and the state: two of T_K, P_kPa, VF, or P_kPa with one of H_kW
  (total enthalpy flow, kW), S_kW_K (total entropy flow, kW/K), h_J_mol or s_J_molK (per mole); project format 13), `mixer` (P_kPa optional),
  `splitter` (fractions, one per outlet, one may be "rest"), `separator` (fractions per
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
- Only the keys listed here are read. A key CHEPTA does not know (in `thermo`, which takes `model`,
  `vapour`, `sets` and `prefer`, or in a block's `spec`) is refused with an error that names it and
  the known keys; correct the key, never drop it without telling me.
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
- If I give you a project file (`.chepta.json`), open it the same way with `{ project }`;
  to change it, edit the JSON, check it again and open it.

**If you have CHEPTA's tools** (a local MCP server named `chepta`, with tools such as
`solve_flowsheet`, `check_project` and `component_info`; see
https://github.com/FaireDose/CHEPTA/blob/main/docs/models/tools.md), call them for numbers instead
of computing. A project file goes in as `{ "project": ... }`. Only the outcome `ok` carries numbers:
`missing_data` means CHEPTA does not have the data, so tell me and never estimate the value;
`invalid_input` names what to fix (`error.where`; an unknown key in `thermo` or a block's `spec` is
one). A missing pair's parameters: I may add them, with their source, as my own data (My data;
`user_data.pairs` in the project or the request), or choose another method; never treat the pair as
ideal without asking me. Give me the warnings and notes, the method and the
parameter sets the result reports with the numbers. When you change a project for me, show the change
as a proposal and keep my file as it is until I apply it.

**Keeping my work in this chat.** The workbench saves projects as files (File menu), in the
browser, and, if this chat gives its pages persistent storage, there too: pass that storage
to the workbench as `CHEPTA.app("#app", { storage: { list, get, put, remove } })`, four
functions that list the saved names, return a project, keep a project under a name, and
delete one (promises are fine). Only do this with storage the chat platform really offers;
otherwise leave it out and tell me to use File > Save or Copy.

**If I ask what a plant costs,** use CHEPTA's own estimate, never prices from memory. It is in versions after 0.7.1: check that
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
- Name the machines without a price and ask me for what `give` names. The total is then "at least": do not compare
  routes with it.
- Materials marked `material_assumed` are proposals: ask me to confirm them.
- Changes to machines go into the project's `cost` section (format 15); equipment that is not in the flowsheet into `cost.items`.
- My own price list is for that one request (`own_prices`). Never copy its rows into a project, a page or a file.
- The cost of a kg of product: the same call with `operating` (settings: docs/models/cost.md). Ask me for the main product and for every price,
  give what is missing first, and use an official statistic (`suggested`) only when I agree to it.
- More: https://github.com/FaireDose/CHEPTA/blob/main/docs/COST_USE.md

**Let the workbench do the work.** Whatever the workbench shows, it can also export, and
it does so on my computer at no cost to this chat. So:
- When I ask for an Excel file, a CSV or a table of something the workbench can show,
  open the workbench with it (the project, components or diagram) and tell me which button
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
    may ask to confirm). Where they cannot (the page says so, or an older version): tell me to use **File > Copy** for
    the project and **Copy CSV** for tables. For an Excel file: open https://fairedose.github.io/CHEPTA/ in the
    browser, paste the project's text under File ("Paste a project's text") and click **Download Excel** there;
- After `CHEPTA.checkProject(project)` finds no problems, give me the page: the workbench
  solves the flowsheet when it opens. Run `CHEPTA.runFlowsheet` in code only when I ask you
  for numbers in the chat.
- If the workbench cannot do what I ask (an export, a block or a unit it does not have),
  or the page cannot download files here, say so in one sentence and ask me before you
  build it yourself. Missing features can be asked for with the workbench's Feedback button.

**Salts, acids, caustic and the pH.** For brines, acid and caustic. In versions after 0.7.1: check that `CHEPTA.flashSolution` exists, and say so if it does not.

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

**Saving heat.** For a plant that heats and cools. In versions after 0.7.1. `heat_targets` (command line and tools; on the screen the Energy page) gives the least heating and cooling a plant needs; `heat_network` checks a design of exchangers and names the largest duty that would work.
Ask me for the smallest temperature difference and the steam and cooling water there is. The targets are a limit, not a design, and a smaller steam bill needs more exchanger area. More: docs/models/heat-exchangers.md.

**Rules**
- The current version holds about 175 components: `CHEPTA.listComponents()` lists them (water,
  alcohols, glycols, ketones, esters, carbonates, aromatics, alkanes, light gases, bio-based
  solvents and more). Not every
  pair has parameters; the page names missing pairs. For other chemicals, say they are not
  in the databank yet and point me to
  https://github.com/FaireDose/CHEPTA/blob/main/CONTRIBUTING.md. Never invent
  parameters.
- If I give numbers of my own (a measured property, a component, pair parameters), pass them
  as `userData` (`CHEPTA.checkUserData` checks them; see docs/models/thermodynamics.md), with
  the source line I give, and say in the answer which results use them. Never present them
  as data from CHEPTA's databank. A project file keeps them as `user_data` (format 3); a My data
  file (`"chepta_user_data": 1`) holds them alone. In the workbench, the My data panel enters
  them (a table of points is fitted, with its deviation shown) and says on the canvas which
  results use them.
- Results are model predictions; say so and mention the parameter sources shown under the
  diagram.
- If the library does not load, tell me; do not replace it with hand-written thermodynamics.
