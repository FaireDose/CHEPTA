# CHEPTA

**An open chemical process simulator that runs in your browser and inside your AI chat.**
Draw a flowsheet, or describe it to your assistant. CHEPTA calculates it and shows the source of every parameter.

### [Open the workbench](https://fairedose.github.io/CHEPTA/) · [Use it in Claude or ChatGPT](https://fairedose.github.io/CHEPTA/install) · [Documentation](docs/README.md) · [Contribute](CONTRIBUTING.md)

[![The CHEPTA workbench with a complete solved plant that makes benzene from toluene: reactor, two drums, two columns, a gas recycle and a toluene recycle](docs/images/hda-plant.png)](https://fairedose.github.io/CHEPTA/)

*Benzene from toluene: a complete plant solved in CHEPTA, rebuilt from an
[open-access paper](https://doi.org/10.3390/pr14233786).
[Open the project file](docs/images/hda-plant/README.md) · [Compare it with the paper](https://github.com/FaireDose/CHEPTA-Lab/blob/main/cases/hda-almutaz-2026/COMPARISON.md)*

## What you can do

- **Simulate a process**: reactors, columns, flash drums, heat exchangers, pumps and compressors, with recycles, balances
  and design specifications.
- **Look up phase equilibria and properties**: phase diagrams, azeotropes, steam tables and about 175 components.
- **Take the results with you**: stream tables in Excel or CSV, and project files that open again.

## Try it in Claude

Nothing to install, any plan. Paste this into a new chat:

> Read https://fairedose.github.io/CHEPTA/use.md and open the CHEPTA workbench as an artifact in this chat.

To keep it at hand, or to use ChatGPT: [the steps](https://fairedose.github.io/CHEPTA/install).

## Can you trust the phase equilibria and properties numbers?

- Every parameter comes from an open source, shown with its quality.
- The models are tested on every change against independent calculations and measured data:
  [the checks and the known limits](docs/VALIDATION.md).
- Five published plants are rebuilt in [CHEPTA-Lab](https://github.com/FaireDose/CHEPTA-Lab), which records what matches
  the paper and what does not.

**Status: early (v0.7.0).** The results are model predictions: compare them with measured data before you use them for design.

## Next

Heat integration and costing; later, AI agents that compare whole process routes for an engineer to judge.
[Roadmap](ROADMAP.md)

## License

Code: [MIT](LICENSE). Data: the license of each source, [listed here](src/data/LICENSES.md). What you make with CHEPTA is
yours, commercial use included.
