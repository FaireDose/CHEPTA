# Proposals

Larger changes to CHEPTA start as a short written proposal: new layers, changes to an
interface or file format, the steps of the core track in the
[roadmap](../ROADMAP.md), and changes to the project's rules.

## How it works

1. Copy [`0000-template.md`](0000-template.md) to `NNNN-short-title.md` (next free number).
2. Open a pull request with the file, and a discussion in the **Proposals** category of
   GitHub Discussions with a poll, linking to each other.
3. Discussion stays open for at least 14 days. Update the proposal as comments come in.
4. Maintainers and data reviewers decide by lazy consensus (see [GOVERNANCE.md](../GOVERNANCE.md)).
   Polls are advisory.
5. The status in the file is set to **Accepted** or **Declined**, and the pull request is merged
   either way, so the reasoning stays on record.
6. Accepted proposals are implemented through normal pull requests, by contributors or
   their coding agents.

## Index

| # | Title | Status |
|---|---|---|
| 0001 | [Property package and flash](0001-property-package.md) | Accepted |
| 0002 | [Pure-component properties, gases and Peng–Robinson](0002-pure-component-properties.md) | Accepted |
| 0003 | [The CHEPTA Library: sources you can see and choose](0003-chepta-library.md) | Draft |
| 0004 | [The first 50 components, chosen by process](0004-first-50-components.md) | Accepted |
| 0006 | [The first flowsheet: streams, blocks, recycles and a Flowsheet workspace](0006-first-flowsheet.md) | Accepted |
| 0007 | [Solubility and liquid-liquid equilibria](0007-solubility-and-liquid-liquid.md) | Accepted |
| 0008 | [UNIFAC as the predicted tier, and the next 50 components](0008-unifac-and-next-components.md) | Accepted (UNIFAC part on hold) |
| 0009 | [Components for green and bio-based chemistry](0009-green-chemistry-components.md) | Accepted |
| 0010 | [Reactions and reactors: one reaction description, five reactor blocks](0010-reactions-and-reactors.md) | Accepted |
| 0011 | [Agents on a checked database: from new literature to compared process routes](0011-agents-and-literature.md) | Draft |
| 0012 | [Your own data, kept with the project, in panels that can open as separate windows](0012-user-data.md) | Accepted |
| 0013 | [Heat exchangers, energy streams, pumps, valves and compressors](0013-heat-exchangers-and-energy-streams.md) | Accepted |
| 0014 | [Lessons from the scientific agent skills of K-Dense: finding, reading and checking data](0014-lessons-from-scientific-agent-skills.md) | Accepted (steps 1 and 2) |
| 0015 | [Separation units, and the program that builds them across the roadmap's tracks](0015-separation-units.md) | Accepted |
| 0016 | [The Wilson activity model](0016-wilson.md) | Implemented |
| 0017 | [Henry components: gases dissolved in water in the activity models](0017-henry-components.md) | Proposed |
| 0018 | [An activity model inside the cubic equation of state (gE mixing rule)](0018-gE-mixing-rule-eos.md) | Proposed again (the maintainer, 2026-11-06: "yes reopen 0018"); steps 2-3 built, see docs/decisions/2026-11-06-02-mhv1.md |
| 0019 | [Pairs with two liquids: how they are fitted and used](0019-two-liquid-pairs.md) | Accepted on merge (answers of 2026-11-05) |
| 0020 | [The Pipe block: pressure drop and heat in a pipe](0020-pipe-block.md) | Accepted for steps 1-2 (2026-11-10); built: engine, Pipe workspace under Unit models, flowsheet palette, project format 8; see docs/decisions/2026-11-10-02-pipe-block.md and 2026-11-10-05-pipe-palette-save.md |
| 0021 | [A reorganization of the workbench: the flowsheet in front, one place for the method and the data, panes on a phone](0021-interface-reorganization.md) | Accepted (2026-11-11); prototype behind `CHEPTA.app(el, { layout: "next" })`; step 1 merged, step 2 in review, next step 3; see docs/decisions/2026-11-11-04-interface-reorganization.md |
| 0022 | [Design specifications in the flowsheet: vary one input to meet a target](0022-design-specification.md) | Accepted (2026-11-13, the five recommended answers; CHEPTA-Lab's request 7); steps 1-3 built (2026-11-14: engine, several together, request and project format 10); step 4, the workbench form, to do |
| 0023 | [Sensitivity tables: sweep inputs of a flowsheet and tabulate chosen results](0023-sensitivity-tables.md) | Accepted (2026-11-14, the five recommended answers; CHEPTA-Lab's request 15); not built yet, to be shown on worked examples |
| 0024 | [Two liquids in columns: a decanter warning, a bypass for a small second liquid, and a smooth two-liquid stage](0024-two-liquids-in-columns.md) | Answered (2026-11-14); see docs/decisions/2026-11-14-07-two-liquids-in-columns.md; next step 1 |
| 0025 | [Heterogeneous azeotropic columns: an entrainer start and continuation past turning points](0025-heteroazeotropic-columns.md) | Accepted (2026-11-18); see docs/decisions/2026-11-18-01-vll-columns-rigorous.md; next step 1 (the entrainer start) |
| 0026 | [A condenser with a vapour and a liquid distillate](0026-vapour-liquid-condenser.md) | Accepted (2026-11-18, the seven recommended answers); see docs/decisions/2026-11-18-05-vapour-liquid-condenser-proposal.md; steps 1-2 (engine and API) built, docs/decisions/2026-11-18-06-vapour-liquid-condenser-build.md; step 3 (workbench) built, docs/decisions/2026-11-19-01-vapour-liquid-condenser-workbench.md; step 4 next |
| 0027 | [Faster flowsheet and design-specification runs: columns restarted from their last answer, timing, a time limit](0027-solve-speed.md) | Accepted (2026-11-25, the seven recommended answers); see docs/decisions/2026-11-25-02-solve-speed-proposal.md; step 2 (a, b, c, e1) next |
| 0028 | [Column product specifications among the MESH equations, cheaper second-liquid tests, a faster design-specification search](0028-column-specs-in-mesh.md) | Accepted (2026-11-26, the maintainer's four decisions); built in one pull request, see docs/decisions/2026-11-26-01-column-specs-in-mesh.md |
| 0029 | [The full set of column specifications (condenser, reboiler, side streams, the whole column)](0029-full-column-specifications.md) | Accepted (2026-11-26, all steps in one go); built, see docs/decisions/2026-11-26-09-column-spec-package.md |
| 0030 | [Vapour + two liquids with Peng–Robinson and SRK (and MHV1)](0030-eos-three-phase-flash.md) | Accepted (2026-12-03, answers 1-5); built, see docs/decisions/2026-12-02-06-eos-three-phase-flash.md |
| 0031 | [Plant utility targets (pinch analysis) and tube-side rating of exchangers](0031-heat-integration.md) | Accepted (2026-12-03, decisions 1-9 as recommended); steps A1 to A6, B1 and B2 built (docs/decisions/2026-12-29-04-heat-targets.md, 2026-12-29-05-energy-page.md, 2026-12-29-09-heat-network.md, 2026-12-30-02-heat-network-screen.md, 2026-12-30-08-several-utilities.md, 2026-12-29-10-tube-side.md, 2026-12-30-06-exchanger-tubes.md); release moved from 0.7 to 0.8 (the maintainer, 2026-12-08; docs/decisions/2026-12-09-01-scope-0.7-and-lab-requests.md); see docs/decisions/2026-12-03-03-heat-integration-proposal.md |
| 0032 | [Cost estimation: equipment prices from published quotes, factors by equipment type and phase, an honest range](0032-cost-estimation.md) | Accepted (2026-12-23, with changes; decisions 7 and 8 on 2026-12-24); replaces the version of 2026-12-04; step C1, the price and factor records, and step C2, the price test, are done; steps C3 and C4, the cost of a flowsheet, are built (2026-12-26, [decision](../docs/decisions/2026-12-26-06-cost-of-a-flowsheet.md)), and so are C5, the operating cost, in the library ([decision](../docs/decisions/2026-12-26-10-operating-cost.md)), and C6, the screen, with the equipment ([decision](../docs/decisions/2026-12-27-01-cost-screen.md)) and the running cost ([decision](../docs/decisions/2026-12-27-03-operating-cost-screen.md)). The test found no kind of equipment "good" and stopped the plan; the maintainer then accepted provisional prices with a wide range; see docs/decisions/2026-12-23-03-cost-plan-redone.md, docs/decisions/2026-12-24-01-cost-records.md and docs/decisions/2026-12-24-02-price-test.md. Accepted since (2026-12-25): the built-up exchanger price and published formulas. The general cost block is accepted and built |
| 0033 | [A component above its critical temperature, dilute in an activity-model liquid](0033-dilute-supercritical-solute.md) | Accepted (2026-12-09: option (b), bounds 0.05 and 1.2 T_c, no predicted Henry records); built (#296, CHEPTA-Lab R2), see docs/decisions/2026-12-09-02-r2-dilute-supercritical.md |
| 0034 | [From a flowsheet to a first P&ID (ideas)](0034-pid-draft.md) | Accepted for the trial P1 (2026-12-23), after costing and heat integration |
| 0035 | [Salts, acids, bases and amines in water: ions, pH and their reactions](0035-electrolytes-and-ionic-reactions.md) | Accepted for 0.8 (2026-12-26 and 2026-12-27, with changes: Pitzer and electrolyte NRTL both in 0.8, amines last); steps E1 to E5 and E7 to E9 (ions, Pitzer, pH, flash and flowsheets, heats, reactors, crystals of salts, columns) and strong acid and caustic as feeds built; E11 (electrolyte NRTL) built for water and for methanol and ethanol beside it (docs/decisions/2026-12-31-01-electrolyte-nrtl.md, 2026-12-31-05-salts-with-alcohol.md); see docs/decisions/2026-12-26-07-electrolytes-proposal.md |
