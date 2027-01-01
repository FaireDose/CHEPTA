# Documentation

Where to find what. Pages marked *generated* are written by a script and must not be edited
by hand; the script is named at the top of each. CHEPTA stands for Chemical Engineering Process Tools for Agents; until
version 0.3.0 the project was called *Fugacity*.

## Start here: how the project's documents fit together

For contributors, their AI assistants and coding agents. The map shows the order in which to read; the table below it
links each box.

```mermaid
flowchart TD
    R["GitHub README: start here"] --> I["Documentation directory"]
    C["Claude instructions"] --> A["AGENTS: repository rules"]
    I --> A
    I --> D["Roadmap, proposals and dated decisions"]
    A --> H["Handover: current turn and worker brief"]
    H --> Q{"What is the task?"}
    Q -->|"Properties or data"| F["Fitting skill and data rules"]
    Q -->|"Solver, model or interface"| S["Simulator skill and technical guides"]
    Q -->|"Cost"| K["Cost skill, cost method and price rules"]
    Q -->|"Unclear target or competing explanations"| O["Shared process-options skill"]
    F --> E["Validation evidence, tests and decision record"]
    S --> E
    K --> E
    O --> E
```

| Your question | Go to |
|---|---|
| What do I read first? What may I change? | The [README](../README.md), then this page; [CLAUDE.md](../CLAUDE.md) → [AGENTS.md](../AGENTS.md) (Codex and other agents start at AGENTS.md) |
| What is the current assignment, and who owns it? | [docs/HANDOVER.md](HANDOVER.md): the working rules, the worker brief, the release gate and replay |
| Is the work approved, deferred or only proposed? | [ROADMAP.md](../ROADMAP.md) for the order, [proposals/](../proposals/README.md) for proposals, [docs/DECISIONS.md](DECISIONS.md) and [docs/decisions/](decisions/) for the dated decisions and open items |
| Properties or data: fit, refit, reject, or name the missing measurement | [fitting-model-parameters skill](../ai/skills/fitting-model-parameters/SKILL.md) → [DATA_RULES.md](DATA_RULES.md), [METHOD_SELECTION.md](METHOD_SELECTION.md) |
| Solver, model or interface: a failing or suspect result | [building-a-process-simulator skill](../ai/skills/building-a-process-simulator/SKILL.md) → [METHOD_SELECTION.md](METHOD_SELECTION.md), or [UI_GUIDE.md](UI_GUIDE.md) for browser behaviour |
| Cost: a price, a plant total, a cost per kg, or a new price rule | [estimating-process-cost skill](../ai/skills/estimating-process-cost/SKILL.md) → [COST_METHOD.md](COST_METHOD.md), [DATA_RULES.md](DATA_RULES.md) section 14 |
| An unclear target, or competing explanations | [developing-process-options skill](../ai/skills/developing-process-options/SKILL.md) (shared with CHEPTA-Lab) |
| How do I verify a lesson and its limits? | the worked examples in each skill link their `validation/data/` fixture, `test/` file and dated decision; for plant-side application, CHEPTA-Lab's [lessons by topic](https://github.com/FaireDose/CHEPTA-Lab/blob/main/dataset/index/lessons-by-topic.md) |
| I contribute from a chat, or with a plugin | [ai/README.md](../ai/README.md): the skills as downloads and as a Claude Code plugin |

The directory is for finding things, the decision record is the authority, and the skill or guide holds the
instruction itself.

## Main pages

| Page | What it is |
|---|---|
| [../README.md](../README.md) | What CHEPTA is, how to use it, licences |
| [USE_FROM_CODE.md](USE_FROM_CODE.md) | CHEPTA in a web page or from JavaScript, with examples |
| [VALIDATION.md](VALIDATION.md) | How the numbers are checked, and the known limits |
| [COST_METHOD.md](COST_METHOD.md) | How CHEPTA estimates a cost: each step with its formula, sources and reasons, worked examples, limits; which rules are built |
| [COST_USE.md](COST_USE.md) | What does my plant cost, and a kg of its product, in the United States or Germany? What does industry pay for electricity and gas? On the screen, with an assistant or the command line, and how to read the answer |
| [ENERGY_USE.md](ENERGY_USE.md) | How much heat could my plant reuse, and where? The Energy page, trying heat exchangers on it, the command line and an assistant |
| [HANDOVER.md](HANDOVER.md) | For agent sessions: the working rules now in force (at most two workers, CHEPTA and CHEPTA-Lab in turns, Opus or Sonnet only, one task per worker), the release gate, and where the state of each item is kept; the page up to 2026-11-27 is in [history/](history/HANDOVER-to-2026-11-27.md) |
| [DECISIONS.md](DECISIONS.md) | What is pending, and the standing rules; the decisions of each pull request are in [decisions/](decisions/), one file each, by date |
| [../ROADMAP.md](../ROADMAP.md) | Where the project is going: tracks and releases |
| [../ARCHITECTURE.md](../ARCHITECTURE.md) | The layers (data, property package, equilibrium, stream, blocks, flowsheet, interface) |
| [../proposals/README.md](../proposals/README.md) | Design proposals and their status |
| [../AGENTS.md](../AGENTS.md), [../CONTRIBUTING.md](../CONTRIBUTING.md) | Rules for contributors and their AI assistants; how to start |

## Skills for agents, by task

Each skill points to the passage of the guide its task needs; the guide and the dated decisions stay the authority.

| Task | Skill | Its guides and evidence |
|---|---|---|
| Properties or data: a fit, a refit, a rejection, or the exact missing measurement | [fitting-model-parameters](../ai/skills/fitting-model-parameters/SKILL.md) | [DATA_RULES.md](DATA_RULES.md), [METHOD_SELECTION.md](METHOD_SELECTION.md); `validation/data/`, `validation/python/` |
| Solver, model or interface: a failing or suspect result, reduced to its smallest failing operation | [building-a-process-simulator](../ai/skills/building-a-process-simulator/SKILL.md) | [METHOD_SELECTION.md](METHOD_SELECTION.md), [UI_GUIDE.md](UI_GUIDE.md) for browser behaviour; `test/`, the release replay in [HANDOVER.md](HANDOVER.md) |
| Cost: estimate, check or explain a price, a plant or a cost per kg; test a new price rule | [estimating-process-cost](../ai/skills/estimating-process-cost/SKILL.md) | [COST_METHOD.md](COST_METHOD.md), [COST_USE.md](COST_USE.md), [DATA_RULES.md](DATA_RULES.md) section 14; `validation/data/cost/` |
| An unclear target, or several mechanisms that could explain a result (shared with CHEPTA-Lab) | [developing-process-options](../ai/skills/developing-process-options/SKILL.md) | [decisions/](decisions/), [proposals/](../proposals/README.md) |
| Contributing from a chat (data packages, proposals) | [chepta-contributor](../ai/skills/chepta-contributor/SKILL.md) | [../AGENTS.md](../AGENTS.md), [../ai/README.md](../ai/README.md) |

## Models, by topic

| Page | Covers |
|---|---|
| [models/thermodynamics.md](models/thermodynamics.md) | Activity models (NRTL, UNIQUAC), Peng–Robinson and SRK, the gamma-phi vapour, pure-component correlations, mixture enthalpy, IAPWS steam, Henry's law, the Library of parameter sets |
| [models/equilibrium.md](models/equilibrium.md) | Bubble and dew points, flash (vapour-liquid, two liquids, three phases), stability tests, diagrams, azeotropes, residue curves, solid-liquid equilibrium |
| [models/flowsheet.md](models/flowsheet.md) | Streams, blocks, the flowsheet document and the recycle solver |
| [models/heat-exchangers.md](models/heat-exchangers.md) | Heat-exchanger pre-sizing (zones, arrangements, U, utilities, wall thickness), valves and pumps; the least heating and cooling a flowsheet needs (pinch analysis) |
| [models/machines.md](models/machines.md) | From a solved flowsheet to a list of machines with sizes, for the cost estimate |
| [models/cost.md](models/cost.md) | The price of a machine and of a plant, the labels and limits, the answer of `costFlowsheet` with its texts and references, the running cost, the user's own price file |
| [models/tools.md](models/tools.md) | The tool interface: the command line `chepta`, the local MCP server `chepta-mcp` (how to add it to Claude Code and Claude Desktop), the worker that stops a calculation, and the first assistant test |
| [models/reactions.md](models/reactions.md) | Reactions: the description and its checks (element balance), heats of reaction and K(T) from formation data, the rate laws (power law, LHHW, Michaelis–Menten, Monod and the other growth laws) |
| [models/electrolytes-on-the-screen.md](models/electrolytes-on-the-screen.md) | Salts, acids and caustic on the screen: five tasks in steps, the pH of one solution, your own ion pairs |
| [models/electrolytes.md](models/electrolytes.md) | Ions in water (proposal 0035, steps E1 to E5 and E7 to E9): reactors and slow reactions, crystals, heats, density and viscosity, salts, acids and caustic in streams, flashes and flowsheets, the pH of a solution and titration curves, the 14 salts, acids and bases, SO2 in caustic, dissociation constants, Pitzer's model, how good it is for each salt, what it refuses, and the interface for the next steps |
| [SOLUBILITY_CURVES.md](SOLUBILITY_CURVES.md) | The measured solubility curves: every solid + solvent pair of the ThermoML data, written or held, with its deviation, and every component's solid data: melting data, solid density (ChemSep 8.32), curves (generated by solubility_curves.py) |
| [models/solids.md](models/solids.md) | Solids in equilibrium in every stream (proposal 0015, section 5): a solid that dissolves or crystallizes in every block; measured solubility curves (terephthalic acid in water); the TPA recrystallization example |
| [models/crystallizer.md](models/crystallizer.md) | The Crystallizer block (M3): a pure solid in equilibrium with its mother liquor, by cooling or evaporation; the yield, the crystals as a solid in equilibrium (stream v2); succinic acid from water against six measured solubility sets |
| [models/evaporator.md](models/evaporator.md) | The Evaporator block (M3): one effect or several in forward feed, each a heater and a flash heated by the vapour of the one before; the steam, the steam economy and the boiling-point rise; the checks against Subramanian 2019 |
| [models/extraction.md](models/extraction.md) | The Extraction block (M3): countercurrent liquid-liquid equilibrium stages on the column engine (phases "LL"), the jointly fitted sets by default for their ternary, the ternary view; checked against an independent scipy reference and the Kremser example of Glatz and Parker 2004 |
| [models/membrane.md](models/membrane.md) | The Membrane block (M3): gas permeation by the solution-diffusion model in co- or counter-current cells (Aziaba et al. 2022), the area for a stage cut or a recovery, the checks against Binous 2006 |
| [models/columns.md](models/columns.md) | The Column block: the shortcut mode (Fenske, Underwood, Gilliland), its specification, where it holds and what it refuses; and the rigorous mode (MESH on every stage, Newton's method; M2a): the equations, the solver, the checks, the benchmarks |
| [models/columns-benchmarks.md](models/columns-benchmarks.md) | The column cases (constant relative volatility, ethanol + water, missing data, dry stages, infeasible specifications) and their independent references (MESH, Fenske-Underwood-Gilliland), ahead of the column engine |
| [METHOD_SELECTION.md](METHOD_SELECTION.md) | Which property method for which mixture and conditions |

## Data and how good it is

| Page | Covers |
|---|---|
| [DATA_RULES.md](DATA_RULES.md) | **How data are taken, fitted and checked: the rules for people and AI assistants** |
| [DATA_WANTED.md](DATA_WANTED.md) *(generated)* | Pairs with and without parameters |
| [PAIR_SCAN.md](PAIR_SCAN.md) *(generated)* | Every pair: the method it needs, its parameters, the open vapour-liquid data in the NIST TRC ThermoML Archive, the pairs fitted from it |
| [PURE_DATA.md](PURE_DATA.md) *(generated)* | Pure-component records: source and fit quality |
| [PURE_DATA_MEASURED.md](PURE_DATA_MEASURED.md) *(generated)* | Components fitted only to measured data |
| [missing-properties/TO_DOWNLOAD.md](missing-properties/TO_DOWNLOAD.md) | The documents to download by hand (free, but their servers refuse scripts): link, what to look for, what it unlocks |
| [MISSING_PROPERTIES_2026-10-28-2.md](missing-properties/MISSING_PROPERTIES_2026-10-28-2.md) | In the folder [missing-properties/](missing-properties/): pure-component properties still missing on 2026-10-28, after the full-text search for biphenyl, p-terphenyl and cumene hydroperoxide (the latest list; one dated file per update, the earlier ones kept: [2026-10-21](missing-properties/MISSING_PROPERTIES_2026-10-21.md), [2026-10-22](missing-properties/MISSING_PROPERTIES_2026-10-22.md), [2026-10-22-2](missing-properties/MISSING_PROPERTIES_2026-10-22-2.md), [2026-10-22-3](missing-properties/MISSING_PROPERTIES_2026-10-22-3.md), [2026-10-25](missing-properties/MISSING_PROPERTIES_2026-10-25.md), [2026-10-25-2](missing-properties/MISSING_PROPERTIES_2026-10-25-2.md), [2026-10-27](missing-properties/MISSING_PROPERTIES_2026-10-27.md), [2026-10-28](missing-properties/MISSING_PROPERTIES_2026-10-28.md)), and a recommendation for values the maintainer adds |
| [SLE_CHECKS.md](SLE_CHECKS.md) *(generated)* | Ideal solid solubility against measured data |
| [SLE_FITS.md](SLE_FITS.md) *(generated)* | NRTL fitted to solid solubilities |
| [BENCHMARKS.md](BENCHMARKS.md) | Benchmark processes and the pairs they need (proposal 0004) |
| [../src/data/LICENSES.md](../src/data/LICENSES.md) | The licence of every data source |

## Checks of the solvers

| Page | Covers |
|---|---|
| [FLOWSHEET_TESTS.md](FLOWSHEET_TESTS.md) *(generated)* | The flowsheet suite: the Cavett problem, generated recycle flowsheets, metamorphic tests |
| [EXCEL_CONCEPT_CHECK.md](EXCEL_CONCEPT_CHECK.md) *(generated)* | The Excel concept-model export recalculated in LibreOffice |

## Formats

| Page | Covers |
|---|---|
| [schema/project-15.json](schema/project-15.json) | JSON schema of project files (formats 2 to 15: format 15 adds the settings of the cost estimate, `cost`, and of the Energy page, `flowsheet.heatIntegration`; format 14 adds the shortcut column's pressure drop, `dP_kPa` or `P_bottom_kPa`; format 13 adds the feed given by pressure and enthalpy or entropy, `H_kW`, `h_J_mol`, `S_kW_K`, `s_J_molK` with `P_kPa`; format 12 the full set of column specifications; format 11 adds the column's vapour + liquid condenser, `condenser: "vapour_liquid"` and its outlet `vapour_distillate`; format 10 adds the flowsheet's design specifications, `designSpecs`; format 9 the splitter given by flow, format 8 the Pipe, `workbench.pipe` and the flowsheet's pipe block); [project-13.json](schema/project-13.json), [project-12.json](schema/project-12.json), [project-11.json](schema/project-11.json), [project-10.json](schema/project-10.json), [project-9.json](schema/project-9.json), [project-8.json](schema/project-8.json), [project-7.json](schema/project-7.json), [project-6.json](schema/project-6.json) |
| [schema/project-6.json](schema/project-6.json) | JSON schema of project files (formats 2 to 6: the flowsheet, user data, energy streams and the blocks of proposal 0013, the fluid charts, the Column block); [project-5.json](schema/project-5.json), [project-4.json](schema/project-4.json) for the older formats |
| [schema/project-2.json](schema/project-2.json) | JSON schema of project files of format 2 (with the flowsheet) |
| [../ai/README.md](../ai/README.md) | Instructions and skills for AI assistants; contribution packages |
