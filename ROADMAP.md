# Roadmap

## Where CHEPTA is going

**Today:** phase equilibria, pure-component properties, steam tables and cubic equations
of state, running in an AI chat, every number traceable to an open source.

**Next:** flash calculations, streams, unit operations, reaction engineering,
distillation, and flowsheets with recycles: the core of a process simulator, growing
towards models of all the common units (reactors, columns, heat exchangers,
compressors, separators).

**The ambition:** an open process-design studio where AI agents do the legwork and
engineers make the decisions. You ask *"what is the best way to make this product, and
what would it cost?"*. Agents read the open literature and patents, propose a few
process routes, build and simulate a flowsheet for each, size the equipment, estimate
capital and operating cost and the cost per kilogram of product, and compare the routes
side by side. Every assumption, number and source is shown, so an engineer can check
the recommendation, change it and sign it off.

Below is a proposed roadmap to make this happen, starting with track A and building
towards track G. Each item is small enough for one person working with AI tools to pick
up and finish, and each ends with tests. Pick an item, open an issue saying you are taking
it, and follow [CONTRIBUTING.md](CONTRIBUTING.md). The tracks and the release plan:

- **Core track (A):** the design steps that fix the simulator's interfaces, layer by
  layer, from the property package to the flowsheet solver. Each step is a
  [proposal](proposals/README.md) first, then code.
- **Bridges track (B):** getting data and results in and out: exports, imports, sharing,
  and links to other tools and simulators.
- **Assistant compatibility track (C):** CHEPTA working in every AI chat.
- **Data track (D):** more components and better parameters from open sources.
- **Methods track (M):** the thermodynamic methods the method guide names but CHEPTA did not have (Wilson and
  PR/SRK + gE (MHV1), built; CPA, PC-SAFT, electrolytes, ionic liquids). PSRK's and MHV2's own parameters are not
  open, so they are not available.
- **Cost engineering track (E):** equipment sizing, capital and operating cost, cost of
  product.
- **Agentic design track (G):** agents that turn literature into flowsheets and compare
  process routes.
- **Releases:** what users get, and which track items each release needs.

## Core track

The goal is an architecture for simulation tools that live inside AI chat artifacts and
web pages: one script, no server, results that can be traced, and interfaces that
contributors can build on without breaking each other's work. The steps below build it
layer by layer, following [ARCHITECTURE.md](ARCHITECTURE.md).

Each step delivers: an accepted proposal, a specification in `ARCHITECTURE.md` or `docs/`,
an implementation, and tests. A step can start when the steps it depends on are accepted.

| Step | Design question | Depends on | Status (Open, On-going, Closed) |
|---|---|---|---|
| **A1** Property package | One interface for every thermodynamic model: activity coefficients, K-values, enthalpy. Pure-component properties and enthalpy are in place ([proposal 0002](proposals/0002-pure-component-properties.md)); mixture enthalpy and the common interface are not. [Proposal 0001](proposals/0001-property-package.md) covers them together with the flash. | – | **Closed**: [proposal 0001](proposals/0001-property-package.md), steps 1-6 (one interface, mixture enthalpy and entropy, `phase()`, the flash) |
| **A2** Data registry and packs | How chemicals are stored, versioned and loaded in pieces (data packs as scripts), and the size budget per pack. | A1 | **Open**: one component registry for the data scripts; no data packs yet |
| **A3** Quality tiers and prediction | When the engine may use a predicted (UNIFAC) pair, and how every result shows the tier of the data behind it. | A1, A2 | **On-going**: a tier on every parameter and record; Modified UNIFAC 2.0 as the predicted tier; results do not yet show the tier behind them |
| **A4** Equilibrium solver contract | Common rules for bubble, dew and flash solvers: inputs, convergence criteria, and how failures are reported (never a silent wrong answer). | A1 | **Closed**: [proposal 0001](proposals/0001-property-package.md), step 1 (error codes, input checks, convergence rules) |
| **A5** Streams and units | The stream object, internal SI units, and conversion only at the edges (interface, files). | A1, A4 | **On-going**: the stream with flows, T, P, phases and enthalpy ([proposal 0006](proposals/0006-first-flowsheet.md), step 1); units chosen in Settings, converted at the interface. two liquids already (the flash drum's second-liquid outlet). Missing: a solid that forms or dissolves ([proposal 0015](proposals/0015-separation-units.md)) |
| **A6** Unit operation interface | `registerUnit`: ports, specifications with validation, material and energy balance checks, required tests. One interface for every unit, from a mixer to a reactor or a column. | A5 | **On-going**: `registerUnit` with ports, specifications, degrees of freedom and balance checks, used by 18 blocks from the mixer to the plug-flow reactor. Missing: multistage units with internal profiles and warnings, sizing, solids ([proposal 0015](proposals/0015-separation-units.md)) |
| **A7** Flowsheet file format | JSON schema, format versions, and how older files keep working. | A5, A6 | **On-going**: the flowsheet in project files (format 1); no schema with versions yet; planned in [proposal 0015](proposals/0015-separation-units.md), Part II |
| **A8** Flowsheet solver | Calculation order, tear streams, recycle convergence, design specifications, error messages an engineer understands. | A6, A7 | **On-going**: sequential solution with recycles and tear streams, checked by the flowsheet test suite; design specifications open; planned in [proposal 0015](proposals/0015-separation-units.md), Part II |
| **A9** Artifact contract | What a page may rely on: one pinned script, the `mount` configuration, no network access, theming, size and speed budgets (ternary map under 0.5 s, 50-stage column under 5 s), background workers. | A1 | **On-going**: works in Claude artifacts; background workers built (M1: a Web Worker made from the page's own script, with the page's thread as the stated fallback; [docs/models/tools.md](docs/models/tools.md)); budgets not written down yet; planned in [proposal 0015](proposals/0015-separation-units.md), Part II |
| **A10** AI authoring contract | How an assistant writes configurations and flowsheet files: the skill, a schema it can check against, and error messages that tell it what to fix. | A7, A9 | **On-going**: assistants write, check and edit flowsheet files (proposal 0006, steps 4 and 7); the schema follows A7; planned in [proposal 0015](proposals/0015-separation-units.md), Part II |
| **A11** Views | Flowsheet drawing, stream tables, column profiles, results export; views only call the layers below. | A7, A9 | **On-going**: flowsheet drawing, stream tables, reactor profiles, Excel export; column profiles, the Column workspace with McCabe-Thiele (2026-10-30); planned in [proposal 0015](proposals/0015-separation-units.md), Part II, with an interface guide and a visual check of every new view (W10) |
| **A12** Stability policy (for an official release) | Which interfaces are frozen, deprecation rules, long-term support of old versions. | A1–A11 | **Open** |
| **A13** Reactions | How reactions are described: stoichiometry, heats of reaction from the property package, equilibrium constants from Gibbs energies, rate laws and their parameters with sources, so that reactor models (conversion, equilibrium, CSTR, plug flow, batch) share one description. | A1, A6 | **Closed**: [proposal 0010](proposals/0010-reactions-and-reactors.md), steps 1-9: the description, formation data, conversion, yield, equilibrium, Gibbs, CSTR and plug-flow reactors, your own kinetics, worked examples ([docs/models/reactions.md](docs/models/reactions.md)). Three examples wait for open data; two liquids in reactors wait for the liquid-liquid work of proposal 0015. Ions and pH: proposal 0035 |

## Bridges track

Engineers adopt a tool when their data gets in and their results get out. These items
connect CHEPTA to spreadsheets, reports, data sources and other simulators, using open
formats and open standards only.

| Item | What | Depends on | Status |
|---|---|---|---|
| **B1** | Export from every view: tables as CSV (opens in Excel and other spreadsheets), diagrams as SVG and PNG for reports | A9 | **On-going**: every diagram and the property, steam and flash views as an Excel workbook; CSV of the flash; the flowsheet as an Excel workbook with the balances as formulas, each column's profile on its own sheet, and as an "Excel concept model" ([check](docs/EXCEL_CONCEPT_CHECK.md)). SVG and PNG of the column charts (2026-10-30); of the other charts open; planned in [proposal 0015](proposals/0015-separation-units.md), Part II |
| **B2** | Share by link: the workbench state (components, model, conditions, view) in the page address, so a colleague opens exactly the same diagram | A9 | **Open**; planned in [proposal 0015](proposals/0015-separation-units.md), Part II |
| **B3** | Import open data files: read NIST ThermoML XML files and turn them into validation data and contribution packages with the source block filled in, which speeds up the data track | D3 | **Open** |
| **B4** | Project files: save and load a whole study (components, models, overrides, flowsheet) as one readable JSON file | A7 | **Closed**: the whole study in one JSON file: components, models, your data, the flowsheet, the Reactor workspace, global reactions (`src/ui/project.js`) |
| **B5** | Use from notebooks and spreadsheets: call the engine from Python notebooks and from spreadsheet functions, with the same numbers as in the browser | A1, A9 | **Open** |
| **B6** | Other simulators: exchange flowsheets with open-source simulators where the file format is openly documented, and study the CAPE-OPEN interface standard so CHEPTA's thermodynamics can be used by other simulators and the other way round | A1, A7 | **Open** |

## Assistant compatibility track

CHEPTA pages should work in every AI chat that can show HTML. Each item: test the
one-line setup, document what works, and fix or report what doesn't.

| Item | What | Status |
|---|---|---|
| **C1** | Claude artifacts | **Closed**: works (0.1.2, 0.2.0) |
| **C2** | ChatGPT canvas | **Open**; planned in [proposal 0015](proposals/0015-separation-units.md), Part II |
| **C3** | Gemini canvas | **Open**; planned in [proposal 0015](proposals/0015-separation-units.md), Part II |
| **C4** | Other assistants and coding agents that preview HTML | **Open**; planned in [proposal 0015](proposals/0015-separation-units.md), Part II |
| **C5** | A package check page: paste a contribution package, see the check and the data plotted against the current model | **Open** |
| **C6** | Instructions for assistants kept in sync with each release (version numbers in `ai/`) | **Open**; planned in [proposal 0015](proposals/0015-separation-units.md), Part II |

## Data track

| Item | What | Status |
|---|---|---|
| **D1** | Replace the water + ethylene glycol data (secondary compilation) with an open primary source, e.g. Kamihama et al. (2012) via the ThermoML Archive, and refit | **On-going**: the ethylene glycol pairs refitted in part (v0.2); the secondary compilation not yet replaced |
| **D2** | Fit the *databank only* and *missing* pairs in [DATA_WANTED.md](docs/DATA_WANTED.md) to open experimental data | **On-going**: many pairs fitted to ThermoML data; the list in [DATA_WANTED.md](docs/DATA_WANTED.md) |
| **D3** | One common format for all files in `validation/data/` | **Open** |
| **D4** | Ideal-gas heat capacity and heat of vaporization for all components (needed by A1) | **Closed** (0.2.0) |
| **D5** | Grow to about 50 components: common solvents, alcohols, acids, esters, hydrocarbons, with pairs, chosen by benchmark processes ([proposal 0004](proposals/0004-first-50-components.md)) | **Closed**: 177 components, beyond the 50 of [proposal 0004](proposals/0004-first-50-components.md) (with proposals 0008 and 0009); the gaps in the latest `docs/missing-properties/MISSING_PROPERTIES_<date>.md` |
| **D6** | Liquid-liquid data for partly miscible pairs (water with benzene, toluene, chloroform, ethyl acetate) | **On-going**: water + ethyl acetate and water + cyclohexane; the extraction pairs in [proposal 0015](proposals/0015-separation-units.md) |
| **D7** | Ternary VLE data to check ternary predictions, starting with the systems whose ternary azeotropes are tested (methanol + acetone + chloroform, ethanol + water + ethyl acetate) | **Open**; planned in [proposal 0015](proposals/0015-separation-units.md), Part II |
| **D9** | **Pairs with two liquids: how they are fitted and used** (the maintainer, 2026-11-04; proposal 0019 to write). Today a fit that predicts a liquid split inside its data range is never written, so mixtures that really split (and the Wilson fits beside them) are refused although they could be calculated. Instead: (1) classify each pair from open evidence before fitting: *miscible* (liquid-liquid data or a measured single liquid over the range), *partly miscible* (mutual solubilities or tie lines in the ThermoML Archive, or a heterogeneous azeotrope in the VLE data), or *not known*; (2) fit by class: miscible pairs with no split allowed (as now), partly miscible pairs jointly to VLE and liquid-liquid data with the split required to match the measured solubilities (as for the ethyl acetate ternary, 2026-11-04), not-known pairs to VLE alone, with a predicted split kept and labelled "not checked against liquid-liquid data" instead of refused; (3) the engine calculates the split wherever a set predicts it, and the result says which kind of evidence stands behind it; (4) Wilson is refused only for a pair classed partly miscible, inside the split, with NRTL or UNIQUAC as the remedy; (5) check what other simulators with open documentation do, and refit the pairs refused so far for a predicted split (NRTL, UNIQUAC, and the five Wilson pairs of 2026-11-04). Every classification names its sources and the temperature, pressure and composition range they cover: a single liquid seen at sampled conditions is not a claim of miscibility everywhere, and a predicted split is not a measured fact; results, the structured tool results included, say which kind of split they show, and Lab's records carry it (Astra 6 review, 2026-11-04) | **On-going**: [proposal 0019](proposals/0019-two-liquid-pairs.md) accepted; steps 2-5 (classes of 379 pairs with their evidence, joint fits by class, labels on every predicted split, the engine's statements and Wilson refusal) in the pull request of docs/decisions/2026-11-05-01-two-liquid-refit.md |
| **D8** | Reaction data from open sources: heats of formation, equilibrium constants, kinetics for common reactions (esterification, hydrogenation, reforming), needed by reactors and route comparison | **On-going**: enthalpies and Gibbs energies of formation for 125 components; kinetics from open articles in the worked examples |

## Methods track

The thermodynamic methods that [docs/METHOD_SELECTION.md](docs/METHOD_SELECTION.md) recommends for mixtures CHEPTA
cannot describe yet (its table "not available"). Each method needs a proposal first (AGENTS.md: new models), with its
parameters from open sources only, a tier on every parameter set, and a test against an independent implementation
and open data. Added 2026-10-30 at the maintainer's request ("upgrade the methods as well to include Wilson, PC-SAFT,
ionic methods").

**Order and how parameters come** (the maintainer, 2026-10-30: "decide yourself. for the others we find data where we
have and we implement the add data yourself method"):

- **M1 Wilson starts when the four pull requests of proposal 0015's M2b are merged** (the limit of four open pull
  requests), as one session and one pull request: the proposal, the model, ChemSep's Wilson set, and Wilson pairs in
  My data. It ships with v0.6.
- **M2 starts when M1 is merged.** Its first step is a source check: PSRK's own group tables are used only if they are
  open; otherwise the method is built on Modified UNIFAC 2.0 (CC BY 4.0, already in CHEPTA) inside the cubic equation
  of state, through the gE mixing rule the proposal chooses. It ships with the first release after it is done.
  (Result, 2026-11-04 and 2026-11-06: PSRK's and MHV2's group tables are not open, so they are not available; M2 is
  built as PR/SRK + gE (MHV1) with NRTL pairs fitted inside the rule.)
- **M3 to M6, in that order** (PC-SAFT reuses CPA's association term): each ships with **the open parameters a search
  finds** (recorded as in docs/DATA_RULES.md) **and My data for the rest** (proposal 0012): the user adds the method's
  pure-component or pair parameters with their source and the tier "user", as for NRTL, UNIQUAC and k_ij today. A method
  without open parameters for a component works once the user gives them, and says so until then.

| Item | What | For | Open parameters known | Status |
|---|---|---|---|---|
| **M1** | **Wilson** activity model | polar mixtures with one liquid; the method guide's choice for many alcohol and hydrocarbon systems (it cannot predict two liquids) | ChemSep's Wilson set (`wilson.json`, Artistic License 2.0, as its NRTL and UNIQUAC sets); fits to ThermoML data by the same scripts | **Closed**: [proposal 0016](proposals/0016-wilson.md) (accepted, #192): the model, ChemSep's set (165 pairs), Wilson pairs in My data, the interface, two liquids refused or warned, tests against `thermo` and open data; Wilson fits to the ThermoML data of the NRTL/UNIQUAC fits, the default where they pass the same gates (docs/decisions/2026-11-04-06-wilson-fits.md) |
| **M2** | **PR/SRK + gE (MHV1)** (an activity model inside a cubic equation of state; PSRK and MHV2 themselves are not open, so not available) | polar mixtures above 10 bar, gases dissolved in polar solvents | PSRK's and MHV2's group tables are **not open** (checked 2026-11-04); the MHV1 rule (PSRK form) with NRTL pairs fitted to ThermoML high-pressure data | **Built** (proposal 0018 reopened, the maintainer, 2026-11-06): CO + methanol and H2 + water within the gate; H2, CO2 and CH4 + methanol (5.6-6.3 % in P), CO + water (7 % in H) and, with PR, CO2 + water (11.4 % in P) written with fit-quality warnings; CHEPTA-Lab's separator runs under PR + gE (MHV1); CH4 + water held (its articles disagree) ([decision](docs/decisions/2026-11-06-02-mhv1.md)) |
| **M3** | **CPA** (cubic plus association) | water + hydrocarbons with two liquids, glycols and methanol in gas processing; the real fix of the P-H flash with two liquids (DECISIONS.md, Engineering, item 7) | open articles with CPA parameters for water, alcohols, glycols (to be searched) | **Open** |
| **M4** | **PC-SAFT** (and Flory–Huggins for polymer solutions) | polymers, associating and high-pressure systems, ionic liquids with association | open articles and open libraries' parameter tables, where those tables are themselves open (DATA_RULES.md, source 4) | **Open** |
| **M5** | **Electrolytes**: electrolyte NRTL, Pitzer (Debye–Hückel long-range term) | salts and ionized acids and bases in water (amine gas treating, brines, crystallization of salts) | open articles for the ion pairs; species and reactions of dissociation from the reactions layer (A13); Pitzer parameters of the U.S. Geological Survey, free to use | **Accepted for 0.8** (the maintainer, 2026-12-27; [proposal 0035](proposals/0035-electrolytes-and-ionic-reactions.md)): Pitzer and electrolyte NRTL on one shared ion solver; salts, acids and caustic first, amines last. **Built:** E1 to E5, E7 to E9 and E11 for water: ions, Pitzer, electrolyte NRTL, pH, salts in the flash and in flowsheets, heats, reactors, crystals, columns ([docs/models/electrolytes.md](docs/models/electrolytes.md)). Also built: all acids and bases among the components, and estimated ion pairs (the maintainer, 2026-12-29) |
| **M6** | **Ionic liquids** | ionic liquids as solvents (extraction, absorption of CO2) | NRTL or UNIQUAC pairs fitted to ThermoML data (the archive holds many ionic-liquid sets); PC-SAFT (M4) where open parameters exist | **Open** |

## Cost engineering track

Turns simulation results into money: what the plant would cost to build and to run, and
what the product would cost to make. Every cost correlation comes from an open source,
states the year of its cost basis and the index used to bring it to today, and every
estimate states its accuracy range. Cost results are estimates for comparing options,
never quotes.

| Item | What | Depends on | Status |
|---|---|---|---|
| **E1** | Equipment sizing from unit results: vessels and flash drums, column diameter and height, heat-exchanger area, pump and compressor power | A6, A8 | **On-going**: flash drums and decanters built (2026-10-29, [docs/models/sizing.md](docs/models/sizing.md)); the heater's area exists (proposal 0013); the tray column's diameter, flooding and weeping by Fair's method built (2026-10-30, [proposal 0015](proposals/0015-separation-units.md), M2b); the sizes of all blocks as a list of machines built (2026-12-26, [docs/models/machines.md](docs/models/machines.md)) |
| **E2** | Purchased and installed equipment cost from open correlations, with material and pressure factors, and a cost index to move costs between years | E1 | **On-going**: price, range and label for each machine, the plant total and the installed plant built (`src/cost/`, 2026-12-26, [docs/COST_USE.md](docs/COST_USE.md)); hydrogen-rich gas in exchangers from the gas's own properties, size "rough" (2026-12-27); on the screen since 2026-12-27 (E6) |
| **E3** | Utilities and operating cost: steam (from the IAPWS steam tables), cooling water, electricity, fuel, raw materials, labour; prices as user inputs with sourced defaults | A8 | **Built** 2026-12-27 ([decision](docs/decisions/2026-12-26-10-operating-cost.md)): in the library, on the command line and for assistants. No default price: the user's own, or a named official statistic |
| **E4** | Economics of a flowsheet: capital cost, operating cost, cost of production per kg of product, net present value, payback, with a sensitivity chart for the main assumptions | E2, E3 | **Built** 2026-12-27: cost per kg with its range, present value, payback, and what a realistic low and high value of each thing does, the size of the plant too; owner's costs, replaced parts and a checklist beside the process (2026-12-29, [decision](docs/decisions/2026-12-29-01-complete-process.md)). Income tax, building time, start-up and a loan: built 2026-12-29 as an option, with the starting values of the United States or Germany; official prices of electricity and gas by country as an indication ([decision](docs/decisions/2026-12-29-02-germany-and-energy-prices.md)). Later option: a steam price from the fuel price. No chart yet |
| **E5** | Environmental indicators: CO₂ emissions from energy use and feedstocks, water use, simple safety flags (flammable or toxic inventories, high pressure) | E3 | **Open** |
| **E6** | Cost view: a capital and operating cost breakdown next to the flowsheet, with every number traced to its correlation and source | E4, A11 | **On-going**: the Cost tab is built, with the equipment and with the running cost and the cost per kg (2026-12-27, [decision 1](docs/decisions/2026-12-27-01-cost-screen.md), [decision 3](docs/decisions/2026-12-27-03-operating-cost-screen.md)); on the drawing itself no prices yet |

## Agentic design track

Very ambitious on purpose: AI agents that do the work of a process-design study, from
literature to a ranked list of process routes, while an engineer checks and decides.
Agents propose; people approve. Every agent result is a set of files (route, flowsheet,
sources, assumptions) that anyone can re-run and check.

| Item | What | Depends on | Status |
|---|---|---|---|
| **G1** | Tool interface for agents: every calculation callable as JSON in, JSON out, deterministic, with error messages that tell the agent what to fix | A9, A10 | **On-going**: the request dispatcher `CHEPTA.run` with structured results, for the existing blocks (M0); the command line `chepta` and the local MCP server `chepta-mcp` with read-only tools, each run in a worker thread with a time limit, and the first assistant test in Claude Code (M1; [docs/models/tools.md](docs/models/tools.md)); each new block as it lands; planned in [proposal 0015](proposals/0015-separation-units.md), Part II (moved from proposal 0011, step 1) |
| **G2** | Literature to route: an agent reads open papers and expired patents and extracts process routes (reactions, conditions, conversions, yields, separations) into a route file, every value cited | D8 | **In CHEPTA-Lab** (2026-11-04; section "CHEPTA and CHEPTA-Lab"): **Open** |
| **G3** | Route to flowsheet: an agent builds a flowsheet for each route, simulates it with CHEPTA, and closes material and energy balances | G1, G2, A8 | **In CHEPTA-Lab** (2026-11-04; section "CHEPTA and CHEPTA-Lab"): **Open** |
| **G4** | Route comparison: yield, energy use, equipment, cost of production (E4), CO₂ and safety flags side by side, with a recommendation that states its assumptions and uncertainty | G3, E4, E5 | **In CHEPTA-Lab** (2026-11-04; section "CHEPTA and CHEPTA-Lab"): **Open** |
| **G5** | Benchmarks: published open case studies with known answers (for example textbook processes and open techno-economic reports), used to measure how well agents do before anyone trusts them. Starts with G1 and G2 on small reviewed cases (the ethanol reactor, the benzene + toluene column), checking valid tool calls, numerical reproduction, missing information, unsupported capabilities and the reading of warnings; route-comparison benchmarks are added once G4 exists. Development and regression cases are kept apart from held-out evaluation cases, with related papers and process variants in the same group (Astra 6 review, 2026-11-04) | G1, G2 | **In CHEPTA-Lab** (2026-11-04; section "CHEPTA and CHEPTA-Lab"): **Open** |
| **G6** | Design-study view: routes, flowsheets, costs and sources in one page an engineer can review, change and sign off | G4, A11, E6 | **Open** |

## The next gate: Lab's 4 complete plants and the skills, then 0.7.0

**Passed: 0.7.0 was released on 2026-12-23** ([decision 2026-12-23-01](docs/decisions/2026-12-23-01-release-0.7.0.md)).
What follows is point 8 below and the open items of [docs/DECISIONS.md](docs/DECISIONS.md).

The current plan (the maintainer, 2026-11-13, 2026-11-20, 2026-11-27, 2026-12-08 and 2026-12-09;
[decision 2026-12-09-01](docs/decisions/2026-12-09-01-scope-0.7-and-lab-requests.md)). The dated sections below are kept as
history; where they differ, this section holds. The working rules for agent sessions: [docs/HANDOVER.md](docs/HANDOVER.md).

1. **0.6.3**, the release before CHEPTA-Lab's next phase. It holds Lab's requests of 2026-11-20 (the maintainer,
   2026-11-20, in the coordinator's log: all eight in 0.6.3, with the rest of 8, 13, 14 and M2), the full set of column specifications (proposal 0029), and the
   agent start-up and status changes of 2026-11-27. What is built, merged and still open: the open items of
   [docs/DECISIONS.md](docs/DECISIONS.md).
2. **Speed target for 0.6.3** (proposal 0027; the maintainer, 2026-11-27): Lab's ethanol design-specification case
   (`new-plant-ds-ethanol0.0004`) finishes in **under 10 minutes on the cloud machine, run alone**, and a re-run with the
   feed fixed at the value found agrees within the case's tolerances. Measured: 108 minutes before proposal 0027
   ([decision 2026-11-25-02](docs/decisions/2026-11-25-02-solve-speed-proposal.md)); **today about 5 minutes** (297 s
   on the cloud machine, run alone, with request 16's recycle correction, PR #274; the coordinator's log, 2026-11-26).
   The 179 s of [decision 2026-11-26-01](docs/decisions/2026-11-26-01-column-specs-in-mesh.md) was partly fast because
   some of its solves read recycles that had not moved (decision 2026-11-26-08). The fixed-feed re-run (2026-11-27, on
   #274's head, F1 fixed at 6,506.34 kg/h, cold start, recycle tolerance 1e-7) matched the design-specification answer
   within 1.8e-6 of each stream's flow (ethanol in S16 0.0004086 in both; the coordinator's log). The target as defined
   is met.
3. **Later, a faster target** (the maintainer, 2026-11-27: "we should aim later for even faster solutions"): open; the
   number is to be set (DECISIONS.md, open items).
4. **Lab's phase: its 4 complete plants**, each simulated from its paper and compared stream by stream (the
   maintainer, 2026-11-13), and **one comparable fifth case** (the maintainer, 2026-12-08), whose selection and
   expected results stay private to Lab. The plants' dispositions: Lab's case table,
   [CANDIDATE_PROCESSES.md](https://github.com/FaireDose/CHEPTA-Lab/blob/main/docs/CANDIDATE_PROCESSES.md), and Lab's
   turn handoffs.
5. **Skills before 0.7** (the maintainer, 2026-12-08): `fitting-model-parameters`, `building-a-process-simulator` and
   the shared `developing-process-options`, in `ai/skills/`, reached from the ordinary worker route (AGENTS.md,
   CLAUDE.md, the HANDOVER brief template) and from a navigation map on the README; used on the remaining cases and the
   fifth case. With them, the engine requests Lab's cases need (Turn 1: R1, R2, R3).
6. **0.7.0** after Lab's four dispositions, the fifth case and the skills; the maintainer decides. The criterion stays
   four complete plants: a plant left partial counts only by a clear release decision of the maintainer.
7. **Separate items, each decided on its own** (from the old list "after Lab's 4 plants"):
   - a public user manual (first run, flowsheet, warnings and failed solves, own data, save and share), checked in
     the browser: after the skills; in 0.7 only if 0.7 is to be the public release;
   - a browser test of the workbench on a large plant (time, cancel, retry), together with the fix of the 60 s browser
     limit (Lab's W1): the limit is gone and the CO2 to methanol plant ran to its end in the browser
     ([decision](docs/decisions/2026-12-29-08-solve-time-and-heat-panel.md), 2026-12-29);
   - a property-value cache, after 0.7, measured for hit rate and memory first;
   - the two guidance cards "find the exact missing measurement" and "explain what an update changes in engineering
     units": folded into the fitting and simulator skills, not separate cards;
   - Lab's side (its skills, knowledge rules, reading queue): Lab's phase;
   - a faster solve target: set only when a plant or a user names a time that matters.
8. **0.7 → 0.8:** new heat-exchanger development, heat integration (proposal 0031), equipment sizing and cost, and
   process costing (proposal 0032, PR 291). Their accepted decisions stand; only the release moves. **The order for 0.8**
   (the maintainer, 2026-12-27): cost; then the electrolyte model (proposal 0035) and heat integration at the same time;
   then the electrochemical cell (proposal 0036); then the P&ID trial (proposal 0034). Before the release CHEPTA-Lab
   simulates four more plants of its list (the maintainer, 2026-12-30). The maintainer decides the release.

## The program after M4 (v0.7 onward)

Proposal 0015 ends at M4 (specifications, side draws, the first costs). What follows, agreed with the maintainer on
2026-11-04 (docs/decisions/2026-11-04-08-program-after-m4.md). Versions stay 0.x: there is no 1.0 until the maintainer
chooses to release CHEPTA officially (the maintainer, 2026-11-04: "i do not need to have 1.0. i can continue with 0.xxx"). Each phase runs two or three workstreams one after another or
side by side, within the working rules of [docs/HANDOVER.md](docs/HANDOVER.md) (at most two worker sessions at a time,
CHEPTA and CHEPTA-Lab in turns, no Fable sessions; the maintainer, 2026-11-05 and 2026-11-12, which replace the "four
agent sessions" of 2026-11-04), so no single track holds the others back.

| Phase | Release | What | Done when |
|---|---|---|---|
| **P4b Plants verified, skills** | v0.7 | Lab's four plant dispositions and one comparable fifth case; the three skills; the engine requests those cases need (the maintainer, 2026-12-08) | the maintainer's 0.7 decision on Lab's results (ROADMAP "The next gate") |
| **P5 Cost, bounded** | v0.8 | E2 purchased and installed cost of every sized unit, E3 utilities, E4 capital, operating cost and cost of production, E6 the cost view | every unit sized in E1 has a cost or a stated "no open data"; a flowsheet shows its cost of production with the accuracy range |
| **P6 Agentic design with CHEPTA-Lab** | v0.8 | G1 frozen as a versioned tool contract; G6 the design-study view; E5 CO2 and safety indicators; Lab's capability requests (below) | one reviewed reaction-separation case of CHEPTA-Lab runs through the supported interface in a released CHEPTA, meets the product and operating constraints declared before the run (purity, impurities, recovery, limits), closes its material and energy balances, keeps its warnings and sources, and can be reproduced from its saved inputs; any substituted unit, opened recycle or relaxed target is recorded. Costs are shown with their coverage and missing items; a missing cost does not hold back the engineering demonstration |
| **P5b Electrolytes and the electrochemical cell** | v0.8 | M5: salts, acids, caustic, then amines, in the flash, the reactors and the columns (proposal 0035); after it the electrochemical cell, whose proposal 0036 waits for the maintainer (pull request 350) | the steps above the cut line of proposal 0035 pass the goals written there |
| **P7 Advanced thermodynamics** | v0.9 | the methods track M2 to M6 (M2 PR/SRK + gE (MHV1), built, PSRK and MHV2 parameters not available; CPA, PC-SAFT, ionic liquids; electrolytes moved to v0.8) | each method has its proposal, open parameters, My data for the rest, and tests against an independent implementation |
| **P8 Stability and bridges** | v0.10 and later | A12 frozen interfaces and deprecation rules; A2 data packs; A3 the tier on every result; A9 speed and size budgets; B3 ThermoML import; B5 notebooks and spreadsheets; B6 other simulators; C2 to C6 | the public interface is frozen and documented; old project files open; then the maintainer decides on an official release |
| **Later** | – | reactive distillation; sensitivity and optimization; batch and dynamic simulation; solids beyond crystallization; life-cycle assessment | – |

**Cost work must not stall the program** (the maintainer, 2026-11-04: "the agents shouldn't get stuck in the cost
estimations but it is good to start working on this as well"):

- one workstream (W4), in parallel with the others; a unit or a simulation never waits for its cost;
- a recorded, time-bounded search for an open source per equipment family; an applicable source is used, otherwise the
  gap is marked and the user gives a cost of their own in My data (a cost curve or a quote, with its source and year), as
  for parameters; the search is reopened when new evidence or a specific case justifies it;
- every estimate states its currency, cost index year and the basis of its accuracy range; with no defensible range the
  uncertainty is stated as unquantified; an estimate is never presented as a quote;
- a cost result says whether it is **complete within its declared scope**, **partial** or **unavailable**; a missing cost
  stays missing, never zero; a partial estimate lists what it excludes and does not show which route is cheapest;
- routes are compared only on a common capacity, product specification, currency and year, location and boundary;
- a missing cost is a warning on the result, never a refusal of the calculation.

## CHEPTA and CHEPTA-Lab

[CHEPTA-Lab](https://github.com/FaireDose/CHEPTA-Lab) prepares evidence-backed process cases, training data and
evaluations for AI assistants that use CHEPTA. CHEPTA owns the simulator; CHEPTA-Lab owns the literature screening,
the cases, the training examples and the evaluations (the maintainer, 2026-11-04):

1. **Lab uses released versions.** CHEPTA-Lab pins a released `chepta@x.y.z` from npm (tested, never overwritten), and
   names a commit only between releases, saying so.
2. **Lab's blockers are capability requests.** What a Lab case needs and CHEPTA refuses is filed with the
   [Capability request form](https://github.com/FaireDose/CHEPTA/issues/new?template=capability-request.yml): the case,
   the request, CHEPTA's outcome (its code and message) and the evidence. CHEPTA places it in a milestone and links the
   release that delivers it.
3. **The agentic items G2 to G5 are done in CHEPTA-Lab.** CHEPTA keeps G1 (the tool interface) and G6 (the design-study
   view), and takes Lab's reviewed cases as benchmark validation data under docs/DATA_RULES.md.
4. **No training data flows back into the databank.** Numbers in CHEPTA still come only from open sources under
   AGENTS.md rule 1; a model's output is never a source.
5. **A small shared study record.** Lab hands over a study as one record built from what exists: the case id and its
   sources, the CHEPTA version, the contract version and the exact inputs, the outputs, checks and warnings, the
   assumptions and unresolved inputs, the review status, and the cost coverage when costed. Lab writes it; CHEPTA's G6
   view shows it; no interface state goes into it. Lab reuses CHEPTA's contracts, command line and MCP server.
6. **Release coordination.** Before Lab adopts a new CHEPTA release it runs its small compatibility suite against it,
   reviews the changes in outcomes, numbers and warnings, and only then moves its pin; old runs keep their engine version.
   CHEPTA stays 0.x, but the interfaces Lab consumes (the request path, the result format, the project file format) carry
   versions and a documented change policy: a limited early compatibility agreement, not the whole of A12.
7. **An independent check of the evaluations** (the maintainer, 2026-11-11, when Lab moved from Astra 6 to Claude).
   Lab's work is now done by Claude sessions, like CHEPTA's. So that Claude does not grade the use of a simulator it
   builds with tests it wrote itself, Lab's held-out evaluation cases (and their expected answers) are reviewed by the
   maintainer or by an AI model of another family (for example Astra 6) before they are used, and every score is
   reported with who reviewed its cases. No Claude session that writes CHEPTA code sees the held-out cases; development
   and regression cases may be shared. A review by another model is recorded with the model's name and date, and
   counts as a second opinion, never as the person's check of numbers (AGENTS.md rule 4).

8. **The coordinators talk directly** (the maintainer, 2026-12-09): the CHEPTA and CHEPTA-Lab coordinators exchange
   public technical questions, saved evidence and routine handoffs without the maintainer carrying them; each owns
   its own repository's changes and workers; the fifth case's selection and expected results stay private to Lab
   ([docs/HANDOVER.md](docs/HANDOVER.md), rule 3).

**Next, in this order** (the Astra 6 review, accepted by the maintainer, 2026-11-04): agree the study record and the
release Lab pins; run the ethanol and benzene + toluene cases through the same supported interface, keeping actual
results and failures; prepare the first reviewed reaction-separation demonstration; grow costing and the advanced
methods alongside, driven by what the cases need.

## Releases

### v0.1 – Phase-equilibrium workbench (done)

- [x] Water, acetic acid, ethylene glycol with sourced parameters
- [x] NRTL, UNIQUAC, ideal; acetic acid dimerization in the vapour
- [x] Bubble T and P, T-x-y, P-x-y, ternary grid, residue curves
- [x] Interface for 2 and 3 components, usable in AI chat artifacts
- [x] Validation against experimental data and an independent Python model

### v0.1.1 – More chemicals and review workflow (done)

- [x] Seven more components and ChemSep parameters; component picker
- [x] Binary and ternary azeotropes, validated against handbook values
- [x] Warning where the liquid would split into two phases (spinodal check)
- [x] Quality tier on every parameter; data licenses recorded
- [x] Reproducible parameter fitting; issue forms, review checklist, code owners
- [x] ARCHITECTURE.md

### v0.1.2 – Community foundations

- [x] Contributing guide with four ways to help; data wanted list; contributor skill for Claude
- [x] Governance, security policy, code of conduct, proposal process
- [x] Core (architecture) and data tracks in this roadmap
- [x] First release on npm, so artifacts can load CHEPTA with one line; trusted publishing

### v0.1.3 – AI-first contributing

- [x] AGENTS.md for all assistants and coding agents; llms.txt
- [x] Contribution package format with a check (`npm run check-package`, `CHEPTA.checkPackage`)
- [x] Starter prompts, instructions for any assistant, skills in `ai/`
- [x] AI-prepared contribution form; three contribution levels in CONTRIBUTING.md

### v0.2 – Thermodynamic foundation (0.2.0 released)

- [x] Pure-component properties for 16 components (D4), IAPWS-IF97 steam tables
- [x] Peng–Robinson and SRK with k_ij; dew points and P-x-y for equations of state
- [x] Henry's law for gases in water
- [x] Property explorer; engineering report on every pull request
- [x] Refits to open data for the methanol + acetone + chloroform and ethanol + water + ethyl acetate pairs (D1 in part); ternary azeotrope checks
- [x] Workbench interface with a ribbon (`CHEPTA.app`)
- [x] Property package with mixture enthalpy (A1; done in 0.3)
- [ ] Data packs (A2); the `predicted` tier is Modified UNIFAC 2.0 (A3, proposal 0008)

### v0.3 – Flash and streams (0.3.0)

Needs A4, A5 and D6; B1, B2.

- [x] Solver rules (errors with codes, input checks) and dew points for NRTL and UNIQUAC ([proposal 0001](proposals/0001-property-package.md), step 1)
- [x] Vapour model choice for NRTL and UNIQUAC: ideal gas, Peng–Robinson or SRK, with φ_sat and the Poynting correction (proposal 0001, step 2)
- [x] Mixture enthalpy for every model, excess enthalpy from NRTL and UNIQUAC, `phase()` with fugacities (proposal 0001, step 3)
- [x] Two-phase flash for every model: T-P, P-H, P-VF, T-VF, with the heat duty from feed conditions (proposal 0001, step 4)
- [x] Flash with two liquids and with vapour + two liquids for NRTL and UNIQUAC (proposal 0001, step 5; equations of state later)
- [x] Flash workspace in the workbench: feed, specification, model, stream table with flows, heat duty in kW, CSV export (proposal 0001, step 6)
- [x] Every phase-equilibrium diagram with every model (activity models and PR/SRK), and the diagrams drawn in mole fractions or wt %
- [x] Stream object with flows (A5; [proposal 0006](proposals/0006-first-flowsheet.md), step 1)
- [ ] Export of the diagrams (SVG, PNG) and of the other tables (CSV), and share-by-link in the workbench
- [ ] Liquid-liquid and vapour-liquid-liquid equilibria: the flash with two liquids for NRTL and UNIQUAC is done; the
      liquid-liquid fits, views and the equations of state are in [proposal 0015](proposals/0015-separation-units.md)
- [x] Solid solubility, liquidus and eutectic of a pure solid in a liquid (`solidSolubility`, `sleDiagram`), with melting data for 90 components ([proposal 0007](proposals/0007-solubility-and-liquid-liquid.md), step 4: engine and data; the workbench views next)

### v0.4 – Flowsheets (0.4.0)

Needs A6, A7, A8, A10, A11.

- [x] Mixer, splitter, component separator, heater/cooler, flash drum, with degrees of freedom and energy streams (proposal 0006, step 2)
- [x] Pump, valve (proposal 0013, step 5)
- [x] Compressor and expander, with the entropy of every model and the P-S flash; P-h, T-s and h-s charts of any fluid (proposal 0013, steps 6 and 7)
- [x] Flowsheet solver with recycles; flowsheet drawing and stream tables (proposal 0006, steps 3 and 5)
- [x] Flowsheet test suite: the Cavett problem against its published solutions, 16 generated recycle flowsheets of 3 to 7 components against an equation-oriented reference, and solver-independence checks ([docs/FLOWSHEET_TESTS.md](docs/FLOWSHEET_TESTS.md))
- [x] Assistants can write, check and edit flowsheet files (proposal 0006, steps 4 and 7)
- [x] Project files (B4): files, this browser, the host page's storage (proposal 0006, step 6)

### v0.5 – Distillation

Planned with v0.6 in [proposal 0015](proposals/0015-separation-units.md) (Part II: the workstreams and milestones M0 to M4;
v0.5 at M2a, the column with one liquid).

- [x] Shortcut column (Fenske–Underwood–Gilliland; 2026-10-29, the Column block in shortcut mode, [docs/models/columns.md](docs/models/columns.md))
- [x] McCabe–Thiele view, in the Column workspace ([proposal 0015](proposals/0015-separation-units.md); 2026-10-30, to review)
- [x] Rigorous equilibrium-stage column (MESH equations; 2026-10-29, the Column block in rigorous mode, one liquid, milestone M2a, [docs/models/columns.md](docs/models/columns.md))
- [x] Purity, recovery, component-flow and stage-temperature specifications of the rigorous column, and side draws
      (proposal 0015, step 11, milestone M4; 2026-11-11, to review, [docs/models/columns.md](docs/models/columns.md))
- [x] Columns with a dimerizing acid in the vapour (acetic acid: the chemical theory on every stage, with the
      specifications; 2026-11-12, to review, docs/decisions/2026-11-11-08-acetic-acid-columns.md)
- [ ] Two liquids on the stages and the three-phase flash with a dimerizing acid (acetic acid dehydration with an
      entrainer)
- [ ] Columns with nonvolatile components (proposal 0009, step 5): they stay in the liquid and leave with the
      bottoms; the reboiler's bubble point includes the boiling-point rise they cause

### v0.6 – Reactors and more units

Needs A13 and D8.

- [x] Reactors: conversion and yield, equilibrium (one or two phases), Gibbs energy minimization, CSTR, plug flow with
      profiles and the Ergun pressure drop, your own kinetics, a Reactor workspace (proposal 0010)
- [x] Heat exchangers: pre-sizing in Unit models, the heater's sizing and a two-stream block in the flowsheet, energy
      streams (proposal 0013, steps 1-4); rating of a designed exchanger, its area and U kept (step 8; in 0.4.0)
- [x] Compressors and expanders (proposal 0013, step 6; in 0.4.0)
- [x] Pipe: single-phase pressure drop (friction, fittings, elevation, acceleration) and heat, in flowsheet files and a
      Pipe workspace under Unit models, the flowsheet drawing's palette and the project file (format 8)
      ([proposal 0020](proposals/0020-pipe-block.md), steps 1-3; steps 1-2 accepted by the maintainer, 2026-11-10); gas-liquid
      flow by Lockhart-Martinelli (Chisholm's C, no-slip holdup; step 4, to review); Beggs-Brill next, once open
      sources are found
- [ ] Further units towards models of all the common unit operations ([proposal 0015](proposals/0015-separation-units.md))
- [x] The Wilson activity model (M1; [proposal 0016](proposals/0016-wilson.md), with fits to ThermoML data)
- [x] Reactive systems in flowsheets, with heat of reaction in the energy balance (proposal 0010, steps 3-8)

### v0.7 – Four plants verified, and skills

Released only after CHEPTA-Lab's four plant dispositions, one comparable fifth case and the skills (section "The next
gate"; the maintainer, 2026-12-08). Cost engineering moved to v0.8.

- [x] A cubic equation of state with an activity model in its mixing rule (M2): PR/SRK + gE (MHV1), built and in the
      interface (#216); PSRK and MHV2 not available (their parameters are not open)
- [x] The skills `fitting-model-parameters`, `building-a-process-simulator`, `developing-process-options`, and the
      README navigation map
- [x] Lab's Turn 1 engine requests: R2 (dilute ethylene oxide above its critical temperature; proposal 0033), R3 and R1
      (column searches) ([decision 2026-12-09-01](docs/decisions/2026-12-09-01-scope-0.7-and-lab-requests.md))
- [x] Lab's four plant dispositions and the fifth case (Lab), with their misses
      ([decision 2026-12-23-01](docs/decisions/2026-12-23-01-release-0.7.0.md))

### v0.8 – Cost engineering, heat integration and agentic process design

Needs E1–E4, E6, G1–G4, E5, M5. Order (the maintainer, 2026-12-27): cost; electrolytes and heat integration together; the electrochemical cell; the P&ID trial.

- [ ] Heat integration: plant utility targets and tube-side rating ([proposal 0031](proposals/0031-heat-integration.md),
      accepted 2026-12-03; the proposal merged in PR 290), and new heat-exchanger development.
      Built: the least heating and cooling of a flowsheet beside what it uses (steps A1 and A2, 2026-12-29), and the Energy page of the workbench
      (A3, 2026-12-29, [docs/ENERGY_USE.md](docs/ENERGY_USE.md)); trying a design of exchangers, by request, command and assistant
      (A5, 2026-12-29, [decision](docs/decisions/2026-12-29-09-heat-network.md)); placing them on the Energy page
      (A6, 2026-12-30, [decision](docs/decisions/2026-12-30-02-heat-network-screen.md)); several utilities, their least amounts and cost
      (A4, 2026-12-30, [decision](docs/decisions/2026-12-30-08-several-utilities.md)); the inside of the tubes
      (B1, 2026-12-29) and exchangers sized and rated with it (B2, 2026-12-30, [decision](docs/decisions/2026-12-30-06-exchanger-tubes.md))
- [x] Equipment sizing and cost for the units of v0.4 to v0.6
- [x] Operating cost and cost of production of a flowsheet; cost view with both (2026-12-27)
      ([proposal 0032](proposals/0032-cost-estimation.md), accepted 2026-12-23)
- [ ] Electrolytes and the reactions of ions (M5, [proposal 0035](proposals/0035-electrolytes-and-ionic-reactions.md), accepted
      2026-12-27): Pitzer and electrolyte NRTL; amines last, dropped first if time runs short. E1 to E5 (ions, Pitzer, pH, flash and flowsheets, heats), E7 (reactors and slow reactions), E8 (crystals of salts), E9 (columns with salts, acids and caustic), strong acid and caustic as feeds (heat only) and E11 (electrolyte NRTL: strong acid and caustic that boil, salts in water with methanol or ethanol), density and viscosity of salt solutions, SO2 in caustic (sodium sulfite and bisulfite) built; next: E6 (amines, also in columns)
- [ ] Electrochemical cell, after the electrolytes: proposal 0036 is not accepted yet, it waits for the maintainer (pull request 350)
- [ ] P&ID trial ([proposal 0034](proposals/0034-pid-draft.md), step P1)

- [ ] An assistant turns a short literature list into two or three flowsheets and compares them
- [ ] First benchmark case studies (G5)

### v0.9 – Advanced thermodynamics

Needs a proposal for each method (track M). Each method ships with the open parameters found and My data for the rest.

- [ ] CPA for water + hydrocarbons and glycols, with two liquids (M3)
- [ ] PC-SAFT, and Flory–Huggins for polymer solutions (M4)
- [ ] Ionic liquids as solvents (M6)

### Later

The program above, phase "Later" (the maintainer, 2026-11-04: reactive distillation later).

- Reactive distillation, batch reactors and catalyst deactivation
- Sensitivity studies and optimization: the agent varies the design and finds the best
  operating point, with the engineer setting the limits
- Solids handling beyond crystallization (proposal 0015); dynamic simulation
- Life-cycle assessment linked to the cost model
- An official release after A12, when the maintainer decides (versions stay 0.x until then)
