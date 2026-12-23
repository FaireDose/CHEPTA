# 0034: From a flowsheet to a first P&ID (ideas)

- **Status:** Accepted (the maintainer, 2026-12-23): the trial P1 after costing and heat integration; P2-P4 are decided
  from the drawing
- **Author(s):** the CHEPTA coordinator (Claude Code)
- **Discussion:** pull request #291
- **Roadmap item:** G6, the design-study view (v0.8 or later)

## Problem

A CHEPTA flowsheet shows units and streams. A piping and instrumentation diagram (P&ID) also shows nozzles, line sizes,
valves, spare pumps, instruments and control loops. Most of that is not in a simulation. It comes from design practice
and from an engineer's judgement.

## What the two links offer

| Project | What it is | Useful here |
|---|---|---|
| [AI-PID-Generator](https://github.com/ScottDuncanAI/AI-PID-Generator) (Scott Duncan) | A plant model in one JSON file, 101 written design rules with their reasons, 12 ready arrangements (pump set, control valve station, relief station…), then drawings, equipment, line, valve and instrument lists, and a DEXPI 2.0.1 file. Code MIT; its symbols are stated as CC0 | **Yes, the best fit.** CHEPTA can write the plant model it reads |
| [PID-to-Knowledge-Graph](https://scottduncanai.com/projects) (same author, MIT) | Reads a P&ID back into connected data | Later, as a check that a drawing says what the model says |
| [OpenPnID](https://github.com/openpnid/openpnid) | A chain from block diagram to P&ID, lists and datasheets, with DEXPI import and export | Ideas only. Its licence (AGPL) does not allow copying its code or symbols into CHEPTA (MIT). Files can be exchanged through DEXPI |

Neither converts a simulation into a P&ID, and neither estimates equipment cost.

DEXPI is the open exchange format for P&ID data, meant to be read by other engineering tools.

## Proposal

CHEPTA does not draw P&IDs itself. It exports what it knows as a plant model, and the existing free tool adds the
practice and draws.

| CHEPTA knows | Rules can propose | Only an engineer can decide |
|---|---|---|
| units, sizes, streams, flows, temperatures, pressures, phases, compositions, design specifications | line sizes from flow and velocity, spare pumps, isolation and control valves, basic level, pressure, flow and temperature loops, tags | relief cases and sizes, shutdown logic, hazard review results, materials for corrosion, company standards |

Everything a rule adds is marked "proposed", with its reason. The drawing is marked "not for construction".

One link to costing is worth having: the instrument, valve and line counts could replace part of the installation factors of
[0032](0032-cost-estimation.md) with counted items.

## Steps

| # | Step | Test |
|---|---|---|
| P1 | **Trial, no code in CHEPTA:** one section of the HDA plant (feed pump, heater, reactor, flash drum) written by hand as a plant model and drawn with the tool | the maintainer reads the drawing as an engineer: is it worth continuing? |
| P2 | `CHEPTA.exportPlantModel(project, result)` with line sizing | every unit and stream present once; the tool's own checks pass |
| P3 | Control loops proposed from the flowsheet's units and specifications | each loop has a reason; no quantity is controlled twice |
| P4 | A button in the workbench, and the manual | interface checks |

## Engineering basis

The rule texts of AI-PID-Generator and the DEXPI 2.0.1 model. Before P2, the licence of each file used is read in the
repository itself, and the sources of the line-velocity rules are found or the rule is left to the user.

## Effect on existing work

None until P2. The export is a new function; project files do not change.

## Alternatives considered

- **Draw P&IDs inside CHEPTA:** a large second drawing program to maintain. Rejected.
- **Build on OpenPnID:** the licence prevents it, and it is an early preview.

## Decisions for the maintainer

Both accepted on 2026-12-23.

1. Do the trial P1 after costing and heat integration, and decide on the rest from the drawing. Recommended.
2. Export to the existing tool instead of drawing in CHEPTA. Recommended.
