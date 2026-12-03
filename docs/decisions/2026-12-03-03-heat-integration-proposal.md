# 2026-12-03: proposal 0031, plant utility targets and tube-side rating (draft)

- **Asked by:** the maintainer, through the coordinator (2026-12-03): a proposal only, no engine code, for release 0.7,
  answering gap 7 of the outside design review (utility targets; tube-side film coefficient and pressure drop).
- **Done:** [proposals/0031-heat-integration.md](../../proposals/0031-heat-integration.md), status Draft. Sources opened
  in the session: Lienhard and Lienhard, A Heat Transfer Textbook 6th ed. (chapter 7, section 11.10); Westphalen and
  Wolf Maciel (1999), Braz. J. Chem. Eng. 16(3), open access; the Northwestern Process Design wiki, "Pinch analysis".
  The two problem-table examples (Northwestern wiki: 2900 kW, 600 kW, shifted pinch 90 °C; Linnhoff et al. 1982 as
  printed by Westphalen and Wolf Maciel: 20 MJ/h, 60 MJ/h, 85 °C) were reproduced by an independent script.
- **Not found open:** a liquid-mixture thermal-conductivity rule (to search in step B1; refused until then); the
  shell-side methods of Kern and Bell-Delaware (the `ht` implementations are digitized from paywalled books).
- **Pending, for the maintainer:** the seven decisions at the end of the proposal (ΔTmin default 10 K; existing
  exchangers taken in; reactors excluded by default; several utilities as step A4; liquid mixtures without an open
  conductivity rule refused; shell-side h given by the user; targets in layer 5). The number 0031 may need changing if
  another open proposal takes it first.
- **The maintainer, 2026-12-03 (through the coordinator):** the pinch is a view inside the simulator; agents use it
  to optimise the flowsheet with cost and rules of thumb. Added to the proposal: "Architecture: three layers" (engine
  numbers only, workbench a view, agents design networks in a later proposal), what the engine exposes for agents
  (`matches` with `cross_pinch_kW`), and the rules of thumb with their sources or "to be sourced".
- **The maintainer's answers, 2026-12-03 (through the coordinator):** decisions 1-8 yes, as recommended. Added as #9
  (yes): a manual network design in the workbench (Part C of the proposal): exchangers drawn on the composite curves
  themselves and placed on a grid diagram, every number from the engine (`evaluateNetwork`, layer 5), the design saved
  in the project and reopened the same, study only first (writing back to the flowsheet later). Steps A5 and A6 add
  about 4.5 days. Status: Accepted.
