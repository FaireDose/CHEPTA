# Decisions and open items

A running record of what the maintainer decided while working with the AI assistant, and of
what is still pending. Anyone picking up the work, people or assistants, should start here. The
record in force is each pull request and proposal; this page points to them.

Pull requests are in `FaireDose/CHEPTA` (formerly `FaireDose/Fugacity`; the old links redirect).

## Open items (state on 2026-12-27)

### Waiting for the maintainer

- **Version 0.7.1, a repair** (docs/decisions/2026-12-30-07-version-0.7.1.md): asked for by the maintainer on 2026-12-30; prepared, with the steps and the notes to publish it.
- **Six more plants by CHEPTA-Lab before 0.8** (the maintainer, 2026-12-30), to test new and old parts: a small LNG plant; acetone + chloroform; acetic acid + water with an entrainer;
  a brine concentrator (needs E4 and E5); and, with the general cell of proposal 0036, sodium sulfate split into caustic and sulfuric acid, and a hydrogen plant after a published simulation.
- **The least heating and cooling of a plant** (docs/decisions/2026-12-29-04-heat-targets.md; proposal 0031, steps A1 and A2): built, with a request, a command and an assistant's tool. To check: the four streams of the Northwestern example
  against the page (the site did not answer on 2026-12-29).
- **The Energy page** (docs/decisions/2026-12-29-05-energy-page.md; proposal 0031, step A3): built. To check: are the words of its two tables clear? Next steps of the proposal: the tube side (B1, B2), several utilities (A4).
- **Steam at several pressures, cooling water and refrigeration** (docs/decisions/2026-12-30-08-several-utilities.md; proposal 0031, step A4): built: the least amount of each utility, its cost per year, and the utility of each heater and cooler. To check: Table 5.8 of NPTEL lecture 31
  against the first test, and the words of the new part. Nothing to decide.
- **No fixed 60 s on the screen, and heating and cooling separately in the Results panel** (docs/decisions/2026-12-29-08-solve-time-and-heat-panel.md): **decided by the maintainer, 2026-12-29;** built. To check: the words while it solves and after Stop.
- **The order of the work for 0.8** (the maintainer, 2026-12-27; docs/decisions/2026-12-27-02-cost-last-changes.md): (1) cost; (2) the electrolyte model and heat integration (proposal 0031), at the same time; (3) the electrochemical cell;
  (4) the P&ID trial (proposal 0034). Release decisions are the maintainer's.
- **Trying a design of heat exchangers** (docs/decisions/2026-12-29-09-heat-network.md; proposal 0031, step A5): built, engine only, with a request, a command and an assistant's tool. To check: Fig. 5.23 of the NPTEL lecture against the first test.
  The Northwestern page could still not be opened. **Placing exchangers on the Energy page** (docs/decisions/2026-12-30-02-heat-network-screen.md; step A6): built, saved in the project, with a page to print. To check: its words.
- **What complete process studies teach** (docs/decisions/2026-12-27-05-complete-process-studies.md): **accepted by the maintainer, 2026-12-29,** all three points.
- **The plant cost and what a complete process needs** (docs/decisions/2026-12-29-01-complete-process.md): built. The plant by type of machine is the plant cost, one factor is the check; realistic low and high values; the checklist beside the process;
  owner's costs and replaced parts. **Accepted by the maintainer, 2026-12-29,** both points: 0.19 stays as the scatter for factors by type; the choice "new site" is removed.
- **The last changes of the cost work** (docs/decisions/2026-12-27-02-cost-last-changes.md): exchangers with hydrogen-rich gas get a film from the gas's own properties, size "rough", wider price range: the simulated methanol plant falls from 220 to 152 million $.
  Added drums and exchangers need only the volume or the area. The estimate speaks in plain words. **Accepted by the maintainer, 2026-12-29:** the price of a machine whose size is rough is called rough too.
- **The cost of a flowsheet** (docs/decisions/2026-12-26-06-cost-of-a-flowsheet.md): machine list and prices joined in `costFlowsheet`, `chepta cost` and the request `cost_flowsheet`; project format 15. **Accepted by the maintainer, 2026-12-26,** all seven points.
- **Exchangers with hydrogen-rich gas** (docs/decisions/2026-12-26-09-hydrogen-exchangers.md): **accepted by the maintainer, 2026-12-27,** all three points: the rule from the gas's own properties, labelled rough (9 of 12, goal 10), a warning that names the
  temperature difference too, the limit of 50 % hydrogen. Wanted for "tested": data sheets of five real exchangers from two owners.
- **Operating cost and the cost of a kg of product** (docs/decisions/2026-12-26-10-operating-cost.md): **accepted by the maintainer, 2026-12-27,** all six points: 10 % interest and 30 years, 90 % overhead, 3 % maintenance, 0.7 % insurance and 7,884 hours as visible
  defaults; no default utility price; the efficiency of a fired heater is asked. Later options: income tax and building time; a steam price from the fuel price.
- **Income tax and building time in the cost per kg** (docs/decisions/2026-12-27-06-tax-and-building-time.md): built as an option, 2026-12-29. **Accepted by the maintainer, 2026-12-29:** the starting values (US tax 21 %, no loan, raw materials at 50 % during start-up, 5 years of write-off, old losses in full).
- **The inside of the tubes** (docs/decisions/2026-12-29-10-tube-side.md; proposal 0031, step B1): built. An open rule for the conductivity of liquid mixtures was found and holds for water too. A better viscosity for water
  mixtures before step B2: **agreed by the maintainer, 2026-12-30,** and built, the next line.
- **The viscosity of liquid mixtures** (docs/decisions/2026-12-30-04-liquid-mixture-viscosity.md): built. 240 pairs fitted to measurements (30 with water), one general rule for water with anything else. Mean error with water 43 % before, 5 % now. Nothing to decide.
  Wanted: measured viscosities of water with furfural, furfuryl alcohol, 1-butanol, propionic and levulinic acid, GVL. Later: solutions of sugars. Salts: built 2026-12-31.
- **Exchangers with calculated tubes** (docs/decisions/2026-12-30-06-exchanger-tubes.md; proposal 0031, step B2): built. Area, length, velocity and pressure drop from the tubes and the shell side you give; what holds the exchanger back; how wrong the area can be.
  Nothing to decide. To check: two published examples. Later: a rough area for the exchangers designed on the Energy page; a faster enthalpy of liquid water.
- **Germany beside the USA, and energy prices by country** (docs/decisions/2026-12-29-02-germany-and-energy-prices.md): built, 2026-12-29. **Accepted by the maintainer, 2026-12-29,** all six points: today's tax rate (30.2 %), the plant cost at US level,
  0.7 % for insurance and local tax, write-off in equal amounts over 10 years, two sizes of customer, euros only beside the cost per kg.
- **The cost on the screen** (docs/decisions/2026-12-27-01-cost-screen.md): **accepted by the maintainer, 2026-12-27,** all three points: largest machine first; the volume or the area alone is enough for added drums and exchangers; the price file is forgotten when
  another project is opened.
- **The running cost on the screen** (docs/decisions/2026-12-27-03-operating-cost-screen.md; merged 2026-12-27): the cost per kg of product in the Cost tab. **Accepted by the maintainer, 2026-12-29,** all three points: two parts with a switch; private running prices as a JSON file for now;
  a stream's role (sold or waste) saved without a price, later. **Later work:** that role in the project file, and an Excel table for private running prices.
- **Electrolytes and the reactions of ions** (roadmap M5, proposal 0035; docs/decisions/2026-12-26-07-electrolytes-proposal.md): **accepted by the maintainer, 2026-12-26 and 2026-12-27, with changes:** Pitzer and electrolyte NRTL (step E11) both in 0.8, on one shared ion
  solver; salts, acids and caustic first, amines last and dropped first if time runs short; no paper downloads now; the rest as recommended. Sour water and amines stay refused until their steps are built.
  **E1 and E2 built, 2026-12-29** (docs/decisions/2026-12-29-03-ions-and-pitzer.md): ions, dissociation, Pitzer; no flash uses them yet. **E3 built, 2026-12-29** (docs/decisions/2026-12-29-06-ions-at-equilibrium-and-ph.md): ions at equilibrium, pH, titration curves.
  **E4 built, 2026-12-30** (docs/decisions/2026-12-30-05-electrolyte-flash.md): salts, acids and caustic in flashes and flowsheets, beside units in NRTL or Peng–Robinson. Small and useful before E9: fit how salts drive ammonia out (measured data found).
  **E5 built, 2026-12-30** (docs/decisions/2026-12-30-11-electrolyte-heats.md): heats of dilution, neutralisation and evaporation, heat capacities.
  **Strong acid and caustic as feeds, 2026-12-30** (docs/decisions/2026-12-30-13-strong-acid-and-caustic-feeds.md): **decided by the maintainer, 2026-12-30:** yes, with their heat only; built. Nothing to decide. For stronger solutions that boil: E11.
  **E10 built, 2027-01-01** (docs/decisions/2027-01-01-02-ion-screens.md): salts, acids and caustic on the screen, the tool "pH and ions", a pH target, own numbers of ion pairs.
  **E11 built for water, 2026-12-31** (docs/decisions/2026-12-31-01-electrolyte-nrtl.md): electrolyte NRTL with bound water beside Pitzer; strong HCl, HNO3, H2SO4 to 73 %, NaOH and KOH can be boiled and flashed.
  **E11 with methanol and ethanol, 2026-12-31** (docs/decisions/2026-12-31-05-salts-with-alcohol.md): built; salt in the reflux breaks the ethanol azeotrope. **Waits for the maintainer:** the hand-typed tables to check. The refit of ethanol and water with its heats: **decided by the maintainer, 2027-01-01: yes;** built, the next line.
  **Water and ethanol with the heat of mixing, 2027-01-01** (docs/decisions/2027-01-01-01-ethanol-water-heat.md): built: 50/50 at 25 °C warms by 6.7 K, boiling as good as before; the old sets stay by name. **Waits for the maintainer:** Bose's tables to check; refit methanol, 2-propanol and 1-propanol with water too (recommended: yes, methanol first); water + ethanol + cyclohexane up to 0.3 K worse (recommended: accept).
  **Waits for the maintainer:** the values to check; a vapour pressure table for H2SO4 of 73 to 98 % (recommended: only when needed).
  **E8 built, 2026-12-30** (docs/decisions/2026-12-30-12-salt-crystals.md): crystals of 14 salts with and without water, in every flash, the evaporator and the crystallizer. Not calculated: NaOH, NaNO3, double salts, organic acids that fall out beside a salt.
  **E7 built, 2026-12-31** (docs/decisions/2026-12-31-02-ion-reactions.md): reactors with salts, acids and caustic, slow reactions of ions, a pH as target. Nothing to decide; values to check. Later: the heat of dissolving of alcohols and esters; a given pressure drop in a tube without salts is ignored (an older gap).
  **E9 built, 2026-12-31** (docs/decisions/2026-12-31-03-ion-columns.md): absorber, stripper and distillation with salts, acids and caustic; amines come with E6. **Waits for the maintainer:** the values to check; a slower CO2 on the stages (recommended: later, with the amines).
  **SO2 in caustic, 2026-12-31** (docs/decisions/2026-12-31-06-so2-in-caustic.md): built; sodium sulfite and bisulfite are components, a caustic scrubber is an example. Nothing to decide; values to check. No open data: viscosity of these solutions; left for later: sulfite with K+, NH4+, Ca+2, Mg+2, ammonium carbonate.
  **Density and viscosity of salt solutions, 2026-12-31** (docs/decisions/2026-12-31-04-salt-solution-properties.md): built; pipes take brine and caustic. Nothing to decide; values to check. No free data: viscosity of hot 50 % caustic, mixtures of NaCl with NaOH, surface tension.
  **Organic acids and bases as ions, 2026-12-29** (docs/decisions/2026-12-29-07-organic-acids-as-ions.md): built. **Waits for the maintainer:** the values to check; one free paper to download (number 12 of docs/missing-properties/TO_DOWNLOAD.md; number 13 came on 2026-12-30 and confirms the estimate for disodium terephthalate, docs/decisions/2026-12-30-03-disodium-terephthalate-check.md);
  may the FDCA constants stay an estimate (recommended: yes)? Later: phthalic acid as a full component (ChemSep has everything).
  **To do, from the maintainer, 2026-12-29:** (1) make all acids and bases among CHEPTA's components electrolytes, with furoic and phthalic acid new; (2) ion pairs without measurements may take the numbers of a similar salt, marked "estimate";
  (3) every unit gets its own property method, as the column has (flows, pressure and enthalpy kept at the border; the flowsheet's method without a choice): its own pull request, before E4.
  **Point (3) built, 2026-12-30:** see "A property method for every unit" below.
  Five pairs were refitted where measured data that were not fitted agree; Na2SO4, K2SO4, CaCl2 and Li2SO4 keep the Survey's numbers. **Waits for the maintainer:** the values to check. Open: a measured set of NaOH or KOH mixed with a chloride.
- **A property method for every unit** (docs/decisions/2026-12-30-01-own-method-every-unit.md): **decided by the maintainer, 2026-12-29;** built. **Decided by the maintainer, 2026-12-30:** the stream table shows the
  temperature of the unit a stream leaves; built. To check: the example (CO2 to 20 bar) and the words on the screen. A solver error found on the way: a boiling recycle with the default solver could lose its heat of evaporation; corrected.
- **Electrochemical cell** (proposal 0036, decision 2026-12-26-08; both on pull request 350, kept open on purpose): **not accepted; waits for the maintainer,** who looks at it more closely after the electrolyte model is there.
- **Machine list** (docs/decisions/2026-12-26-05-machine-list.md): **decided by the maintainer, 2026-12-26:** design pressure = operating pressure + 10 %, at least + 1.7 bar; the ten small sizing choices; reactors without a volume always ask; project format 15.
- **Price functions** (docs/decisions/2026-12-26-04-price-functions.md): **decided by the maintainer, 2026-12-26:** points 1, 2, 3 and 5 as recommended; point 4 differently: a rough estimate with a wide range, counted in the total, for exchangers under vacuum, small kettles,
  carbon steel tanks and stainless stirred tanks of 0.7 to 45 m³ (replaces "never in a total" of 2026-12-25-09 for these). Special alloys and membranes need the user's own price.
- **How other simulators get their prices** (docs/decisions/2026-12-26-03-how-other-simulators-price.md): most open programs use the same three textbooks; no published test of a program's prices, machine by machine, on real purchase prices was
  found; many go on outside their limits without a word. Beside our 17 machines: BioSTEAM inside our range for 13 of 17, IDAES 13 of 16, Turton's book 11 of 15 (by their index); the textbooks are far below our compressor prices. NeqSim and OpenPyTEA
  were read, not run. **Decided by the maintainer, 2026-12-26:** estimates only, calculated from the size; no further search for prices; Chile's import records not used (weight and value, mostly no dimensions); #344 merged; and all five
  points as recommended: the eight lessons as the frame for step 1; Turton's value as a second opinion in the details; our indexes stay; compressor prices stay; no later run of NeqSim and OpenPyTEA.
- **Three follow-up tests on recorded prices** (docs/decisions/2026-12-25-14-follow-up-tests.md): Czech and Polish screw compressors together pass (37 of 44), but do not share one level; the built-up exchanger price with the Polish
  shop rate has too few prices for a verdict (process units −19 and −29 %, helical heaters 17 to 31 times too high); stirred tanks in Poland fail (4 of 15). Three bids for one CO₂ compressor shown beside the formulas. Nothing in the
  engine. **Accepted by the maintainer, 2026-12-25**, all six points: Polish compressors 5 to 75 kW tested, narrow; no common level with Czechia; exchangers in Poland provisional; built-up method refused for helical and catalogue
  heaters everywhere; no price for Polish stirred tanks; quote formula for CO₂ refused below 245 bar. By hand: five rows to check.
- **All five plants above 80 %, customs records, what the prices are compared with** (docs/decisions/2026-12-26-02-customs-and-comparison.md): motors by catalogue weight and customs price per kg, 24 of 24 real US orders inside ± 60 %. Priced share: methanol 93,
  ethyl acetate 91, butyl acetate 96, ethylene glycol 84, benzene 81 % (79 without the motors). About half of the money rests on paid or offered prices, 44 % on estimates of engineering companies. Weak spot: exchangers at 70 bar may be too cheap.
  **Accepted by the maintainer, 2026-12-26**: the rule for motors as a provisional price, and web shops as a comparison only. Open: when to write the plan for CHEPTA.
- **Fired heaters, vacuum columns, tubular reactors** (docs/decisions/2026-12-26-01-rough-items.md): a rule for each passed the ± 60 % test (6 of 6, 4 of 5, 5 of 6, 5 of 6). **Accepted by the maintainer, 2026-12-26**, points 1 and 2: the rules are provisional prices within
  their limits; methanol with reactors of the usual size, 155 million $, is the main number, 441 as drawn beside it. Point 3, the plan for CHEPTA, waits until all plants are above 80 %.
- **Estimates and full totals of the five plants** (docs/decisions/2026-12-25-16-rough-estimates.md): methanol 391 (151 with reactors of the usual size), ethyl acetate 9.4, butyl acetate 15.7, ethylene glycol 12.1, benzene 7.9 million $ of 2025, purchased
  equipment, all inside ± 60 % by the rule there. New rules for large compressors, exchangers to 207 bar, large kettles and vacuum condensers passed their tests. **Accepted by the maintainer, 2026-12-26**, all three points: the four rules are provisional
  prices within their limits; methanol shown with both reactor sizes; next the items still rough.
- **Vacuum condensers, kettles, fired heaters** (docs/decisions/2026-12-25-13-condensers-kettles-heaters.md): ten real US prices of 1978 and 1979 found; the built-up price fails on them (3 of 10 inside, too low). Fired heaters: no verdict. **Accepted by the maintainer, 2026-12-25**, six points: "failed" for these kinds; the real prices per m²
  shown for orientation; no new fit; no more search in old US reports; ordinary exchangers unchanged; heaters without a price. By hand: 10 values to check.
- **All equipment of the five published plants** (docs/decisions/2026-12-25-11-five-plants-equipment.md): 131 items with sizes. Tested prices cover 6 % of the cost of the average plant (1 to 19 %), provisional ones 42 %;
  the aim is 80 %. **Accepted by the maintainer, 2026-12-25** (merge of #335), five points: search tray columns first, then vacuum condensers and kettles, then fired heaters; totals of methanol and ethylene glycol as "at least";
  the glycol paper's reactor cost not used; vacuum condensers and kettles not provisional before two or three real prices; the ethyl acetate reactor priced as a stirred tank, provisional. Still open: one paper to download, 11 values to check.
- **Release 0.7.0** (docs/decisions/2026-12-23-01-release-0.7.0.md: the gate, the checks, the release notes with every
  known miss): released 2026-12-23 (`v0.7.0`, `3722c93`, npm `chepta@0.7.0`). Ethylene glycol counts as complete (the
  maintainer, with the release). It holds everything the items below call "on `main` after v0.6.4, not released", and
  since Turn 6: #316 (first page, chat installation notes), #318 (condenser temperature with a small
  distillate; "impossible" only when shown, otherwise "not reached"), #319 (Save and Download inside a Claude page).

  Save and Download Excel work in a real Claude page (the maintainer's test, 2026-12-23).

  Still open: the engineering sense of the reasons for "impossible"
  (2026-12-22-06, point 3). After 0.7, from CHEPTA-Lab's Turn 7: the decanter's wrong advice, a flash drum with its own
  property method, a poor recycle guess reported as BAD_INPUT.
- **CHEPTA Turn 6 (2026-12-22): light gases in columns** (docs/decisions/2026-12-22-04-turn6-decisions.md). Merged:
  #312 (shortcut column, partial condenser with dissolved gases), #313 (its feed's reference state without the gases),
  #314 (rigorous column with more light gas; design specifications wrongly refused as impossible). On `main` after
  v0.6.4, not released. **Ethyl acetate counts for 0.7**, its misses reported in the release notes.

  Still open:
  - done on 2026-12-22: CHEPTA-Lab's HDA rerun and its replay of the four plants on 73ed65a (Lab's Turn 7);
  - the person checks: the DWSIM lines and energy balances of 2026-12-22-01 and -02, the stabiliser advice in
    docs/models/columns.md;
  - after 0.7: ethyl acetate's extraction equilibrium, the unchecked candidate for its purity miss (99.56 for 99.90
    mass %); a warning where a condenser is colder than a main component's melting point (2026-12-22-03, "Limits").
- **CHEPTA Turn 4 (2026-12-09 to 2026-12-12): CHEPTA-Lab's Turn 3 findings and BA-CR2**
  (docs/decisions/2026-12-12-02-turn4-decisions.md, which lists every pull request with its decision file and the
  maintainer's answers). Merged: #302-#310 (on `main` after v0.6.4, not released). In short:
  - **BA-CR2** (#302): acetic acid + 1-butanol fitted to Grob 2004 (`fitted-grob2004`, the default); the products
    renormalized out; the wrong sign of H^E against Golikova 2023 is a known issue (`src/data/known-issues.json`).
  - **T3-1** (#303): Lab's 250 kPa toluene liquid had no bubble temperature on SRK with ChemSep's k_ij; T + VF gives the
    bubble or dew pressure ("make it boil"), and the refusal says so with numbers.
  - **T3-3** (#304): the shortcut column takes `dP_kPa` or `P_bottom_kPa` (DWSIM's convention; project format 14).
  - **Non-condensable gases in a rigorous column** (#305, #309, #310): partial condensers converge; a total condenser
    that cannot hold them is refused with the remedy; column starts reject unphysical trial temperatures (below the
    liquid's freezing point, or below the highest T_c of the feed's non-condensable gases).
  - **T3-2** (#306): hydrogen and methane k_ij with benzene and toluene fitted to open data; hydrogen + toluene chosen by
    citations (Aslam 2016), the maintainer's explicit exception to DATA_RULES section 3, point 3.
  - **The engine commit in the saved result** (#307): `reproduction.engine_commit` and `engine_local_changes`.
  - **Energy balance with k_ij = a + b/T** (#308): VF 0 or 1 on an EOS computes only that saturation point.
  - **k_ij = a + b/T outside its data** (#310): held, joined smoothly over 10 K (H and S continuous).

  Still open:
  - the person checks of transcribed values: Grob 2004 Table D.11 (pp. 131-134) and Golikova 2023 Table 2 (#302); the
    IUPAC SDS pages listed in #306; proposal 0033's checks (below);
  - CHEPTA-Lab: rerun n-butyl acetate's T-101 with `fitted-grob2004`; rerun the held-out case on the new engine. On
    SRK, the T3-1 liquid now boils at 283.83 K by only about 0.3 kPa, inside the 10 K join: borderline;
  - the missing measurement: hydrogen in toluene at 290-320 K and 1-8 MPa, from a third laboratory;
  - `test/mcp.test.js` hangs instead of failing when an assertion throws before its server is closed (#307);
  - after 0.7: a pressure profile for the rigorous column (#304); a predictive EOS k_ij (PPR78 or PSRK), proposed for
    0.8 only if its group tables are openly published (#310).
- **CHEPTA-Lab's R2: dilute ethylene oxide above its critical temperature, proposal 0033** (docs/decisions/2026-12-09-02-r2-dilute-supercritical.md):
  **accepted** (the maintainer, 2026-12-09) and merged (#296): option (b). A component above T_c, dilute (≤ 0.05) in an activity-model liquid with
  an ideal-gas vapour, up to 1.2 T_c, is a hypothetical liquid with a warning; refused outside. R2 and the MEG column's
  start (which met the refusal through EO's trace, and through the column's 1e-30 floor even at zero flow) now solve.
  Decided (2026-12-09): accept 0033; the bounds 0.05 and 1.2 T_c; no "predicted" Henry records; Lab's 195 °C cap
  lifted. Still to do: the person checks listed in the decision file. Released: not yet (on `main` after v0.6.4).
- **CHEPTA-Lab R1 and R3, the ethylene glycol plant on 0.6.4** (docs/decisions/2026-12-09-03-column-searches-r1-r3.md):
  a bubble or dew point is bracketed by the components present, not by every listed one (ethylene oxide at 3534 kPa
  with triethylene glycol listed: 422.686 K, as alone); a free side draw is searched up to the feed less the other
  products, its restart from the last answer keeps the bottoms specification on the draw's row, and a refusal tells
  "not reached in the range searched" from "exceeded at every feasible rate". Lab's R3 loop converges (side draw
  1113.02 kmol/h, about 32 s). Merged (#298, 2026-12-09); not yet released. The whole plant also needs R2 (#296,
  merged).
- **The 0.6.4 → 0.7 scope, the coordinators' channel and Lab's Turn 1 requests**
  (docs/decisions/2026-12-09-01-scope-0.7-and-lab-requests.md). Recorded:
  - the maintainer's order of 2026-12-08: 0.7 holds the three skills, the README map, Lab's four dispositions and a
    fifth case; heat integration (0031) and costing (0032) move to 0.8;
  - the corrected methanol attribution: the plant result accepted is PR with k_ij, with the bottoms fixed at
    4,581 kmol/h; PR + MHV1 is a capability demonstration;
  - the direct channel between the two coordinators (2026-12-09);
  - the triage of Lab's requests: R2 and R3 + R1 are in work; W1, L1 and BA-CR1 stay open; BA-CR2 is a data request.

  Decided (the maintainer, 2026-12-09, "ok with all decisions"; docs/decisions/2026-12-09-08-turn2-decisions.md):
  - **the pass criteria:** a written pass criterion for each plant comes before the fifth case. CHEPTA-Lab drafts it in
    Turn 3, the engine coordinator reviews it, and the maintainer approves it;
  - **BA-CR3:** accepted in principle, to be built after 0.7;
  - **BA-CR2:** a data task to fit acetic acid + 1-butanol to Grob 2004, Table D.11, checked against Golikova 2023's
    excess enthalpies, in CHEPTA's next turn;
  - **W1:** the browser test and the manual go with the W1 fix, and enter 0.7 only if 0.7 is to be the public release.

  The pass criteria were approved by the maintainer in CHEPTA-Lab's session on 2026-12-09 (CHEPTA-Lab
  `reports/lab-turn3/PASS_CRITERIA.md`), with this page's engine review in them.
- **Release 0.6.4** (docs/decisions/2026-12-04-02-release-0.6.4.md): released 2026-12-04 (`v0.6.4`, `53769a5`, npm
  `chepta@0.6.4`). Still to do: delete the branch `version-0.6.3`. Branch clean-up waits until the incoming work no
  longer depends on the log and evidence branches.
- **Water + 1,4-butanediol: Wilson fitted to Seo et al. 2024, for 0.6.4**
  (docs/decisions/2026-12-04-01-water-bdo-wilson.md): built, as the maintainer asked on 2026-12-04 ("if we get better
  answers"). The constant Wilson set follows the four isobars within 3.61 K against 20.9 K for ChemSep's Wilson set, and
  is the default with a quality warning; ChemSep's is kept as an alternative. The temperature-dependent set (2.46 K) was
  not used: its excess enthalpy is about 21.5 kJ/mol off the measured values. Waiting for review and merge.
- **The workbench caught up with the engine, for 0.6.4** (docs/decisions/2026-12-02-02-workbench-catch-up.md): a
  Design specs main view (the flowsheet canvas's own tab), the column's two-liquid options, the time limit, and the new
  layout as the default of `CHEPTA.app` and of the website (`layout: "classic"` for the earlier one; `next.html` sends
  to the home page). Restart per column (`solver.coldColumns`); each column's last profile carried from one solve to the
  next (`column_starts` in, `run.column_starts` out; kept by the workbench in memory, not in the project), dropped by
  its Restart; the Method page's "Columns start from" switch removed (`columnRestart` stays for files and the API).
  Decided (the maintainer, 2026-12-02 and 03): no control for the design specifications' solve limits; all of the
  above. Open: for the next column work, solve small purity or ratio specifications on the logarithm of the impurity
  (the 1.5e-4 bottoms ratio took 398 s).
- **The n-butyl acetate plant's missing pairs and heat capacities, for 0.6.4**
  (docs/decisions/2026-12-03-02-butyl-acetate-pairs.md). Acetic acid + 1-butanol, acetic acid + 1,4-butanediol, n-butyl
  acetate + 1,4-butanediol: no open data, the Modified UNIFAC 2.0 estimate stays. Liquid heat capacities beyond the
  records: no open measured values. 1,4-Butanediol + water: constant NRTL and UNIQUAC sets fitted to Seo et al. 2024
  (CC BY-NC 3.0) are the default by the maintainer's exception (2026-12-04): AAD 3.92 K (NRTL) and 3.84 K (UNIQUAC)
  against the 2.5 K wider limit, with a quality warning and a fit-quality known issue; one liquid at 263-523 K; ChemSep
  sets kept as alternatives. Water + 2,3-butanediol: not fitted (levo form). Built, waiting for review and merge.
- **Vapour + two liquids with PR and SRK (and MHV1), proposal 0030, for 0.6.4**
  (docs/decisions/2026-12-02-06-eos-three-phase-flash.md): built. Proposal accepted (the maintainer, 2026-12-03:
  answers 1-5 yes, "liquid 1, liquid 2 and vapour"). The T-P, P-H, P-S and vapour-fraction flashes of an equation of
  state return two liquids, or vapour + two liquids, instead of PHASE_SPLIT; every flash result names its phases
  `vapour`, `liquid`, `liquid 1`, `liquid 2`. Lab's CP3 feed gives its two liquids (as the stored M8 reference to
  1e-6); liquid CO2 is no longer labelled vapour. The vapour is named by the PIP and Kay's temperature together (the
  proposal's volume rule failed near the methane + ethane critical point). Checked against thermo's FlashVLN and a new
  Python reference (the Gibbs minimum over three phases); against data: water + cyclohexane's three-phase temperature
  0.19 K below the measured, Gomis et al.'s first bubbles 1.5-4.3 K above, PR (k_ij) 6.9-7.8 times the measured water
  in liquid CO2 (it warns). To decide: the order of two liquids (an equation of state: liquid 1 the lighter; activity
  models unchanged; recommended: keep). Open: two liquids on equation-of-state column stages (answer 4: later).
- **Prices of distillation columns** (docs/decisions/2026-12-25-12-column-prices.md): three real prices from three sources, none a tray column of useful size, so no verdict. Shell by weight on the tank line reads 59 and
  88 % too low on the two large ones; the published formula was 30 and 54 % too low there and 44 to 58 % too high on the two of 1996. **Decided by the maintainer, 2026-12-25:** the published formula is the initial price of tray columns to 5 m,
  aim ±60 %, **provisional**: 13 of 15 figures of engineering companies agree with it, real prices do not prove it. No shell by weight; no further textbook formulas, except one compressor line to test; next a search by buyer (state oil companies, US states).
- **Tanks with mixers as a sum of parts** (docs/decisions/2026-12-25-09-tanks-with-mixers.md): 27 new real prices; rule fixed before the run, nothing changed after it. US, stainless, 48 to 3,785 m³ near ordinary
  pressure: 11 of 11 inside ±60 % (ten from one report, most prices known before), though the mixers alone (15 of 20) and the tanks alone (15 of 19) just miss. 0.7 to 45 m³ with jacket: 3 of 4. No route for Ukraine, pressure
  or vacuum, US carbon steel, glass-lined and high-pressure reactors. Nothing in the engine. **Accepted by the maintainer, 2026-12-25:**
  all seven points as recommended. The frozen test on the Polish units gave no proof: the sum could not be calculated (Part 8). Still open: the person's check of ten values.
- **Vessels by weight** (docs/decisions/2026-12-25-08-vessels-by-weight.md): 41 British vessels, 21 new Ukrainian contracts. Slope 0.86 with weight. Ukraine: 25 of 29 inside ±60 % with a whole buyer left out, but only 11 of 18 of the
  prices never tried before; US: 3 of 8; Western Europe: calculated only, untested. Nothing in the engine. **Accepted by the maintainer, 2026-12-25**
  (merge of #332): all six points as recommended: "provisional" at the Ukrainian level (0.4 to 4.5 t), no US price, filter shells apart, the thesis table as cited facts in the repository only. Still open: the person's check of the values listed there.
- **More textbook formulas in open papers, and the compressor formula up to the customer** (docs/decisions/2026-12-25-07-textbook-formulas.md): the DOE formula with the distributor's share hits 6 of 6 US contracts (median 12 %) and is accepted for use as
  recorded there. Eleven more Turton rows (19 now, none of Perry): none is good enough to set a price; plant coverage stays at 28 and 38 %. **Accepted by the maintainer, 2026-12-25**
  (merge of #331): all six points of its Part 7 as recommended. Still open: the person's check of ten values, the DOE markups among them.
- **Prices for compressors, crushers and conveyors** (docs/decisions/2026-12-25-04-compressors-crushers.md): real contracts and orders, US Government formulas, the Army's list prices; rule fixed before the run, nothing
  fitted. Air screw compressors pass by real prices (6 of 6, median 20 %) and narrowly by the DOE formula (5 of 6); conveyors 18 of 20; plate filter presses 8 of 8 (list prices); large process gas piston compressors 3 of 3, too
  few. Small piston compressors, gas boilers and motors do not pass; crushers have list prices only. Nothing in the engine. **Accepted by the maintainer, 2026-12-25** (merge of #329): all seven points as recommended; point 2
  (the DOE formula) then changed by 2026-12-25-07. Still open: the person's check of ten rows.
- **Prices for equipment that had no route** (docs/decisions/2026-12-25-03-missing-equipment.md): 61 records and 19 US Government formulas, tested without fitting. Belt filter presses
  (6 of 6) and air-cooled chillers (5 of 6) pass; solid-fuel boilers (4 of 4, median 10 %) and steam turbines (3 of 3, 7 %) have too few prices for a verdict; Bureau of Mines formulas for
  conveyors, dryers, centrifuges and thickeners hit 7 of 7. EPA's formulas for refrigeration units and bag filters and the compressor formula miss. With boilers and turbines 28 and 38 % of the equipment cost of the two
  plants is covered. Nothing in the engine. **Accepted by the maintainer, 2026-12-25** (merge of #328): boilers and turbines provisional; the four Bureau formulas provisional; the three bad ones refused (for compressors
  only the old formula of 2026-12-25-01); "not tested" formulas shown outside the total; no textbook formulas now; the general cost block with its five answers as recommended. Still open: the person's check of nine rows.
- **The built-up exchanger price** (docs/decisions/2026-12-24-04-exchanger-built-up.md): material at a small shop's price plus shop hours times what
  the trade earns per hour, no fitted factor. On 17 Ukrainian contract prices kept aside: 14 within ±60 %, median error 36 %, a narrow pass. US,
  ordinary: 4 of 5. Near 3,000 psig: 0 of 6, the gap stays open. Nothing in the engine. **Accepted by the maintainer, 2026-12-25** ("ok with all recommendations"): for ordinary exchangers up to 16 bar, carbon steel body, about
  6 to 400 m²; 21-25 bar and all stainless provisional; high pressure refused; three like real prices first, else built up with the formula beside it at the US level, else no price; the US
  shop rate as the start. Still open: the person's check of 10 rows of values.
- **A release replay through the command line, for 0.6.4** (docs/decisions/2026-12-03-01-release-replay.md): built.
  `npm run replay` (not in `npm test`) replays seven public requests through `chepta request --summary` and
  `chepta section --verify` with a time limit each: an analytic recycle, Cavett, an expected refusal, a P-H flash, a
  column, a section with `--verify`, Lab's closed methanol plant. A recycle case that fails on the accelerated method is
  run again with direct substitution as the control; the table, `replay.json` (commit, tolerances, extrapolations) and
  every result are archived; `--compare` lists differences from an earlier replay. To decide: the list of cases, and that
  a failed replay blocks a release (recommended: keep the list, yes).
- **The price test, step C2 of proposal 0032** (docs/decisions/2026-12-24-02-price-test.md): done, and a **stop**. Each price
  predicted from the others, with pass rules written before. No kind of equipment is "good": carbon steel pumps pass against
  another source (23 % median error); blowers, feed pumps, packed column shells and internals pass only against their own
  source; tanks, vessels, exchangers, tray columns, compressors fail. High pressure fails. Plant factors alone: +19 and +23 % on
  Davis 2013. Nothing in the engine. Part of the failure was mixing unlike goods (air receivers among
  vessels); the 1998 program tables stand beside it as a comparison. **The maintainer (2026-12-24): ±60 % is the target for each kind and the whole plant,
  no longer ±30 %.** Six recommendations listed there are not accepted yet. The paper on 410 exchangers was read: it prints a formula,
  not the prices. Also open: the check of 11 rows of values.
- **Price formulas printed in free papers** (docs/decisions/2026-12-25-01-published-formulas.md): tested without fitting. Pumps pass (26 of 26, 9 of 9, 34 of 35 inside ±60 %);
  stainless tanks 16 of 17 contractors' prices, not judged; ordinary exchangers 7 of 7 and tray columns 2 of 2 (+44, +58 %), too few; vessels, carbon steel tanks and high pressure
  fail. Nothing in the engine. **Accepted by the maintainer, 2026-12-25** ("ok with all recommendations"): kind G "published formula" after A and B; stainless tanks provisional; exchangers built up first, formula beside
  it; tray columns as a first guess, never in a total; the formulas for vessels, carbon steel tanks, compressors and high pressure refused; no more rows from the same book without asking. Still open: the person's check of nine rows of values.
- **The cost records, step C1 of proposal 0032** (docs/decisions/2026-12-24-01-cost-records.md): decisions 7 and 8 accepted
  2026-12-24. 426 published prices, formulas, factors, indexes and trade prices in `validation/data/cost/`; rules in
  DATA_RULES section 14; nothing in the engine. The second reading corrected 0032: EPA's prices are installed prices, the
  one Harris exchanger is four units, the motor formulas come from Aspen. Vessels and tanks agree less well than 0032 said.
  Still open: the person's check of 18 rows of values (listed there).
- **Cost estimation, proposal 0032 redone** (docs/decisions/2026-12-23-03-cost-plan-redone.md; #291): **accepted
  2026-12-23** with two changes by the maintainer. The 1998 US tables (ICARUS output) are a comparison only; factors go by
  equipment type and material, checked by phase class. Real prices set the level and the slope with size; no real price
  means "missing". C1 and C2 are done (above). Order for 0.8: C1-C4, heat
  integration (0031) with C5, C6, then the P&ID trial (proposal 0034, accepted for the trial). It replaces the version
  accepted on 2026-12-04 (2026-12-03-04).
- **Prices searched by buyer** (docs/decisions/2026-12-25-15-prices-by-buyer.md): no whole column, condenser, kettle, heater or reactor with price and size. 123 column trays (Peru 2006, one contract): the tray part of the
  provisional column price is 66 to 88 % too low, no verdict. The methanol paper's compressor line is within −27 to +7 % of three bids for one machine. **Accepted by the maintainer, 2026-12-25:** 13 prices as kind A, trays marked "trays only"; column price kept, with a warning; compressor line for orientation only; no files by hand; search in open documents ended. **Open:** the person's check of the values.
- **Czech contract prices** (docs/decisions/2026-12-25-05-czech-contract-prices.md): 88 prices of 47 buyers from the public register of contracts, in
  `tender-prices.json`; nothing in the engine. Reuse is allowed. A whole buyer left out, brazed plate exchangers (19 of 21) and screw compressors of 5.5 to
  11 kW (14 of 16) are within ±60 %; dry pumps are not; the rest is too few. No stable ratio to Ukrainian or US prices; three shell-and-tube prices only.
  **Accepted by the maintainer, 2026-12-25** (merge of #330): all five points as recommended (kind A; the area per plate; brazed plate exchangers and small
  screw compressors in the estimate; the Polish search; no common level with Ukraine). Still open: the person's check of 12 records (listed there).
- **Polish tender prices** (docs/decisions/2026-12-25-06-polish-tender-prices.md): 117 chosen offers of 97 buyers, in `tender-prices.json`; first
  prices of tanks and reactors with agitator, dryers, shredders, steam generators. No kind passes (screw compressors 23 of 29); Polish and Czech
  compressors at one level; eight exchangers as a blind set. **Accepted by the maintainer, 2026-12-25:** all seven points as recommended.
  Still open: compressors again with the Czech prices and without two pipe networks, the built-up exchanger on the blind set, agitated tanks by parts; the person's check of 11 records.
- **Prices in Western Europe** (docs/decisions/2026-12-25-10-western-europe-prices.md): 124 contract prices of 92 buyers (Catalonia 48, Portugal 41, Italy 19, Germany 9,
  Austria 6, France 1) in `western-europe-prices.json`, 99 Italian list prices apart; nothing in the engine. **No West European level for process equipment:** no exchanger with an area, no
  tower. Hot-water cylinders (7 of 7) and, narrowly, submersible pumps (14 of 17) pass; one level for several countries only for the cylinders. **Accepted by the maintainer, 2026-12-25:** all six
  (kind A; no West European level; cylinders yes, pumps provisional; lists never alone; no more registers now). Still open: the person's check of ten records.
- **Contract prices from public tenders** (docs/decisions/2026-12-24-03-tender-prices.md): 158 signed prices, 152 of them
  Ukrainian, in `validation/data/cost/tender-prices.json`, apart from `prices.json`; nothing in the engine. First prices of air
  coolers, 22 prices between 21 and 200 bar. Ukrainian prices are about 0.3 to 0.6 of our US prices for simple steel equipment.
  To decide: accept them as kind A (recommended: yes); mix them with the US prices (no: a level of their own, with its
  name); what counts as one source in the price test; what share of prices must lie within ±60 %. Still open: the person's check
  of 14 records (listed there).
- **The recycle loop's accelerated step kept non-negative, and CP1's flash, for 0.6.4**
  (docs/decisions/2026-12-02-03-recycle-step-nonnegative.md): built. Lab's methanol plant on PR + MHV1 stopped in CP1
  with direct substitution too: the cause was CP1's isentropic flash, where the stability test's trial phase overflowed
  to NaN at a 92 K "bubble point". The test now refuses that with OUT_OF_RANGE, and the flash drops that start (as for
  M7). Broyden's step had also put five flows of a tear below zero, clipped without a record. A Broyden or Wegstein step
  is now shortened toward the pass's result so that every flow keeps at least 1 % of it (IPOPT's fraction to the
  boundary), recorded as "bounded"; negative traces below 0.1 × tolerance are zeroed and counted. The plant now
  **converges** (51 iterations, 323 s), not yet compared with the paper. Lab's ethyl acetate case takes the same path
  as before. One test's loop input changed, its assertions kept (the coordinator, 2026-12-02): its trigger was the
  silent clip itself. To decide: τ = 0.99 and the trace threshold (recommended: keep both).
- **Triethylene glycol and ethylene oxide + water, CHEPTA-Lab's ethylene glycol plant, for 0.6.4**
  (docs/decisions/2026-12-02-04-teg-eo-water.md): TEG added from ChemSep, taken as it is (no gaps; Mod. UNIFAC 2.0
  groups as DDBST's).
  - Water + TEG fitted by the maintainer's decision (2026-12-03, "fit it"): the 2015 and 2018 sets, with Mostafazadeh
    2009 left out (21.6 K mean off the pooled curve) and the 1 K end-point rule waived for the 2015 set. NRTL AAD
    1.59 K, Wilson 1.47 K, both with the quality warning. UNIQUAC was rejected (6.2 K). The pair is classed "miscible
    below 313 K", and neither set predicts a split from 273 to 573 K.
  - Decided: DEG + TEG keeps the estimate; ethylene oxide + water is ChemSep's Wilson set for Lab; ethylene oxide
    above its critical temperature has no open data, and Lab's 195 °C stands.
  - MEG + TEG and EO + TEG: no open data.
  - To check: the ChemSep values, the data files and the set numbers listed in the decision file.
- **Column specifications that ran out of time, CHEPTA-Lab M9, for 0.6.4** (docs/decisions/2026-12-01-04-column-specs-m9.md):
  built. A ratio of the bottoms, the distillate or a side draw to the feed is solved as that flow, from the column's
  feed at every call (as distillate_to_feed), the ratio kept in the result with its residual. The search for one free
  variable no longer steps again and again into a band of unsolved columns, and a trial column there gets the stage
  solver's full path at once. A time-out carries the closest column in `error.details.best`. Lab's six cases converge:
  0.48672 in 20 s (693 s on main), the recoveries in 179 and 101 s, the methanol/water ratios in 398 and 237 s (611 to
  1,369 s on main); Lab's ethyl acetate case unchanged (220 s against 222 s). plant-vl-boilup converges on main and on
  the proposal 0029 branch's last commit, the same answer, so it is no longer open under proposal 0029. To decide: whether 398 s for the ratio of
  1.5e-4 is acceptable for 0.6.4 (recommended: yes; faster needs the stage solver itself, later).
- **A column start refused as out of range, main red on Lab's col-mhv1-BF0.485, for 0.6.4**
  (docs/decisions/2026-12-02-05-column-mhv1-trial-range.md): fixed. #279 made MHV1 refuse (OUT_OF_RANGE) a state
  where its NRTL activity coefficients overflow; a column's bubble-point start met one at 42 K and the run ended. A
  start refused as out of range is now a failed start, as one that does not converge was; the strict range mode, the
  answer's own states and every other error are unchanged. Decided (the maintainer, 2026-12-03): strict mode keeps
  refusing at a start, with a tip to run without it (extrapolated, with warnings); built. To decide: nothing.
- **A feed given by P and enthalpy or P and entropy, section without its heater, no solver switches, for 0.6.4**
  (docs/decisions/2026-12-02-01-feed-ph-ps.md): built: a feed takes `P_kPa` with `H_kW`/`h_J_mol` or
  `S_kW_K`/`s_J_molK` (the five pairs of DWSIM's Material Stream and OMChemSim), project format 13, the workbench form,
  and `chepta section --state PH` as such a feed; `solver.exchangerPredictor` removed. To decide: nothing; to
  check: the two simulators' pages, the key names (total `H_kW`, `S_kW_K`; molar `h_J_mol`, `s_J_molK`).
- **Three agent tools, for 0.6.4** (docs/decisions/2026-12-01-02-agent-tools-section.md): `chepta section` (a plant's
  blocks as a small request, its inlets at the saved T-P or P-H state, `--verify` to 1e-8 + 1e-7), `fit_job.py` (a
  pair's sets, hits and fit definitions; `--run` refits in a clone of HEAD, an experiment, not a data change), and the
  run summary's commit read only from CHEPTA's own clone (Lab's report). Decided (the maintainer, 2026-12-02):
  `fit_job.py` lists the working tree and runs in a clone of HEAD. Built (2026-12-02-01): feeds by pressure and enthalpy (and entropy), as
  in DWSIM and OMChemSim, replace the P-H boundary's feed and heater. Open: `section` as an MCP tool (recommended:
  after Lab's M7 and M8).
- **A first guess of an exchanger's duty from its minimum approach, for 0.6.4**
  (docs/decisions/2026-12-01-01-hx-duty-predictor.md): built. In counterflow with no pressure drop, the duty is guessed by
  the two-stream composite-curve construction and kept only when the full-zone profile meets the approach within
  1e-4 ΔT. Otherwise the search of 0.6.3 runs unchanged. The user switch `solver.exchangerPredictor` was removed (the maintainer, 2026-12-02, "no switching solvers there in the
  simulator"; the search stays as the automatic fallback; the internal option `predictor: false` of `exchangerApproach` is for the tests), and `sizing.approach.predictor` says which path gave the duty. On Lab's warm methanol plant, HE5 went from 68.8 s to
  6.7 s and the solve from 218 s to 151 s, with the same answer (HE5's duty within 0.007 kW of 93,681 kW). On by
  default (the maintainer, 2026-12-02). The open source for the pinch construction is a Wikipedia revision. The NRCan guide could
  not be opened.
- **Flashes on PR + gE (MHV1), CHEPTA-Lab M7 and M8, for 0.6.4** (docs/decisions/2026-12-01-03-mhv1-flash-m7-m8.md):
  M7 fixed (a P-H flash no longer starts from a "bubble point" at 31-84 K where MHV1's activity coefficients
  overflow); M8 decided: PR + MHV1 does predict two liquids at 300 K and 7000 kPa (checked with an independent Python
  reference and against King et al.'s measured CO2 + water solubilities), and the refusal now says so with both
  liquids; the compressor's P-S search no longer stops at that 300 K start. Lab's plant on PR + MHV1 then stopped at loop
  iteration 7 in CP1 (solved by 2026-12-02-03, below). Decided (the maintainer, 2026-12-02): an equation of state
  that returns two liquids, with the "vapour" label of a liquid CO2 phase found here, waits for a proposal after the
  plant runs (done: proposal 0030, docs/decisions/2026-12-02-06-eos-three-phase-flash.md, above); the loop's
  accelerated step is kept non-negative in 0.6.4. To check: the
  four measured values against Appendix A, p. 42, of the open report.
- **A short run summary from the command line** (docs/decisions/2026-11-27-02-cli-run-summary.md): built:
  `chepta request FILE --summary [--out FULL.json]` writes the full result unchanged to a file and prints a short
  summary; `chepta summary RESULT.json` summarises a saved one. Lab's 379,266-byte result gives a 17,222-byte summary
  with all 35 warnings. Decided (the maintainer, 2026-11-27): the block notes stay in full for 0.6.3; `chepta summary`
  exits 0; the commit only from a clone. Open for 0.6.4: tag the notes that carry a qualification as warnings, so the
  plain method descriptions can move to `left_out`.
- **Agent start-up and status, for 0.6.3** (docs/decisions/2026-11-27-01-agent-startup-and-status.md): CLAUDE.md
  loads AGENTS.md only, with a routing paragraph to DATA_RULES.md, METHOD_SELECTION.md and UI_GUIDE.md; a short
  HANDOVER.md with the working rules, the release gate, the four states of an item and where things live (the old page
  in docs/history/); ROADMAP.md's section "The next gate"; two guidance cards in the contributor skill. To check:
  that the new HANDOVER.md states the rules as the maintainer meant them (the decision file lists two places where an
  older rule differs).
- **Skills and manual, split** (the maintainer, 2026-11-27, reordered on 2026-12-08: decision 2026-12-09-01; ROADMAP.md,
  "The next gate", items 5 and 7). These come **before 0.7**:
  - the `fitting-model-parameters`, `building-a-process-simulator` and shared `developing-process-options` skills;
  - the README navigation map.

  Built in Turn 2 (2026-12-09; decisions 2026-12-09-04, -05, -06 and -07, all in pull requests waiting for review):
  the three skills, the README map and their registration in the worker route and the plugin. The two guidance cards
  are folded into the fitting skill (check 6, "the exact missing measurement") and the simulator skill (step 3,
  "explain a fix in engineering units"); no separate cards.

  These are separate items, each decided on its own:
  - **the public user manual:** after the skills; in 0.7 only if 0.7 is to be the public release;
  - **the browser test on a large plant:** with the W1 fix;
  - **the property-value cache:** after 0.7, measured first;
  - **the two guidance cards:** folded into the fitting and simulator skills;
  - **Lab's side:** Lab's phase.
- **A faster solve target, later** (the maintainer, 2026-11-27: "we should aim later for even faster solutions"): the
  0.6.3 target is Lab's ethanol design-specification case under 10 minutes on the cloud machine, run alone, with a
  fixed-feed re-run that agrees within the case's tolerances (ROADMAP.md, "The next gate", item 2): met today (about
  5 minutes, and the re-run agrees). The later number is still to be set.
- **Proposal 0029 built: the full set of column specifications** (docs/decisions/2026-11-26-09-column-spec-package.md;
  proposals/0029-full-column-specifications.md, accepted 2026-11-26: all steps in one go; the survey in
  research_notes/column-specifications/). Step 1 (CHEPTA-Lab M6): the vapour + liquid condenser given by its temperature
  reached from a column at a vapour share; Lab's column at 53 C converges with PR and PR + MHV1, and so do 9 of the 10
  closed plant runs with PR (with #270's exchanger fix); with PR + MHV1 the closed plant stops before the column (MIXER1,
  CP3). Steps 2-7: reflux flow, distillate share, subcooling, end temperatures, side heaters, draws by
  share or found among the MESH equations, pumparounds, stage temperature and two ratios among the MESH equations, the
  workbench and project format 12. Open: the correction that the end temperatures fix a composition
  (a purity's path, not MESH cold).
- **CHEPTA-Lab's request 16: a design specification varies a column's numbers**
  (docs/decisions/2026-11-26-08-column-design-specs.md): built. The numbers are the distillate or bottoms flow, the
  reflux or boil-up ratio, the duties, the vapour + liquid condenser's own number, a side draw's flow and an absorber's
  stage duty, each one that the column already gives. A target out of reach is said after the two bounds, with the
  nearest value. The first step is at least 100 times the recycle tolerance. A design specification's solve accepts a slow recycle
  only once the error left is below the tolerance. At Broyden's limit, an input held at its bound is named. On Lab's
  plant, 99.90 % ester is not reachable with column 11's distillate in [235, 260] kmol/h: 99.19 % at 260 alone, 99.79 %
  at 260 with the ethanol feed varied too. The maintainer agreed the three answers (2026-11-26): the two-specification message
  is kept for 0.6.3; the step rule is kept. Open: the convergence test of a design specification's solves for every
  flowsheet, as a separate, later change.
- **The minimum approach along the whole exchanger, CHEPTA-Lab M4 "still open"**
  (docs/decisions/2026-11-25-04-minimum-approach-along-exchanger.md): built: the smallest temperature difference is
  taken along the whole exchanger (the zone boundaries, each side's bubble and dew points inside a zone, golden-section
  refinement between the boundaries), not only at the zone boundaries; a cross is refused at its deepest point, named
  "inside the exchanger". Lab's HE5 with the plant's streams 20 and 28 now solves at 93,483 kW (2 K at the cold side's
  bubble point) instead of ending on a cross; checked against CoolProp (n-butane against boiling n-butane). Decided
  (the maintainer, 2026-11-26): the refinement stays as it is. Open: split the area at the phase boundaries too, with
  proposal 0013's next step. Note for Lab: drop the `zones: 10` workaround on HE5 and rerun the plant runs.
- **Speed of flowsheet and design-specification runs, Lab's priority 1 for 0.6.3 and request 18** (proposal 0027;
  docs/decisions/2026-11-25-02-solve-speed-proposal.md): every loop pass and design-specification evaluation starts
  every rigorous column cold (74 % of the time is the columns' cold start); proposed: columns restarted from their last
  answer and the two-liquid stage's failed old K-values forgotten (prototype: Lab's design-specification run 108 min to
  16 min, the same answer within its tolerance), timing in the result, `solver.timeLimit_s` with an `OUT_OF_TIME` that
  names the solve and the varied value. Accepted 2026-11-25 (the seven recommended answers); next: step 2, the build
  of (a), (b), (c) and (e1), re-measured on Lab's plant; then (e2) as its own proposal.
- **CHEPTA-Lab's requests 17 and 19, and the rest of 8, 13 and M2** (docs/decisions/2026-11-20-03-lab-requests-17-19.md):
  built: the strict range mode refuses a block outside every loop at once, and a loop that stops names its last pass's
  records outside their ranges (17); a purity every column exceeds is refused as exceeded, the scan going to 1e-6 of the
  feed (19); a two-liquid column that fails starts from the one-liquid column (8: column 5 with 14 stages, at the plant's iteration 5; the plant then stops in it at iteration 14, open until the warm starts of proposal 0027); a trial
  column inside a bracket is tried from the cold start (13, M2: both of Lab's inputs solved). The maintainer agreed the three
  answers (2026-11-25). Open: whether a purity may be met as "at least" (the maintainer's remark on request 19);
  Lab's rerun of request 13 in the plant; request 18 (left to proposal 0027).
- **CO2 in the methanol + water condensate of CHEPTA-Lab's separator** (docs/decisions/2026-11-20-01-co2-methanol-water.md):
  measured ternary data (Xia 2004, Bezanehtak 2004, Xie 2005; ThermoML) show the paper's 18.5 mol % CO2 is not
  physical and CHEPTA's PR with k_ij (3.4 %) is too high (+77 % in solubility in a 1:1 solvent); PR + gE (MHV1) is
  within 9 % and gives about 2.6 % (without N2). Built: the data, the check, the test, four known issues and the method
  rule. Decided (2026-11-25): nitrogen + water and nitrogen + methanol MHV1 sets, by a separate worker (built in #268:
  nitrogen + water fitted to its ThermoML data, not IAPWS G7-04 as first written here; the maintainer, 2026-11-26);
  then Lab's separator and the methanol examples move to PR + gE (MHV1); Lab does not tune toward the paper's CO2
  recycle. Open: the maintainer's check of the transcribed rows (rule 4); the nitrogen sets (nitrogen + methanol has
  no ThermoML data: search the open literature).
- **Nitrogen inside MHV1; pair coverage** (docs/decisions/2026-11-25-01-nitrogen-mhv1.md): built: N2 + methanol
  fitted inside the rule to IUPAC SDS Vol. 10 (4 sets; PR 2.8 %, SRK 3.7 % in P, within the gate; ChemSep's k_ij 22-25 %),
  N2 + water to its ThermoML articles (5.4 / 5.6 %, written with a fit-quality warning as a proposal); PR + gE (MHV1)
  now runs Lab's separator with N2 (2.38 % CO2, 0.42 % H2 in the liquid); `validation/pair_coverage.mjs` prints the
  sets of every gas + liquid pair. Decided (the maintainer, 2026-11-26, "ok with your recommendation"): the ThermoML
  N2 + water set stays (it replaces the "IAPWS G7-04" of the 2026-11-25 wording); IUPAC SDS Vol. 10 and Boyer 1960 at
  1 atm partial pressure confirmed; SRK + gE (MHV1) stays refused for CO2 + water; nothing for ethylene until a case
  dissolves it in a liquid. The maintainer agrees to #268 as it stands (2026-11-26: "I will not check data now but
  agree"). Open: the maintainer's check of the transcribed rows (rule 4), deferred: the SDS Vol. 10 rows (PDF pages 491,
  225, 226, 227, 219) and the three ThermoML nitrogen + water files.
- **Recycle solver safeguards, Lab's request 14** (docs/decisions/2026-11-14-08-recycle-safeguards.md): built: Broyden
  rejects a pass ten times worse (a step reduction, as COFE's line search), a finite-difference Jacobian on a stall
  (COFE's "Jacobian ... when required"); a block that fails in a loop stops it at once, named (the maintainer,
  2026-11-18; the first version's retry was removed: no simulator read documents it); an early warning when a component
  keeps accumulating or draining (the maintainer, 2026-11-18). The flowsheet suite takes the same steps as before. The
  plateau of Lab's plant is its specification (column 11's product fixed at 141.5 kmol/h takes 0.42 kmol/h more ester
  than is formed; the excess ethanol has no way out). The maintainer's answers (2026-11-18): Lab specifies the ethanol
  feed by a design specification and column 11 by its distillate or a purity; the growth limit stays 10^6; an absolute
  per-component balance check follows in PR #257; the numbers are kept; Lab's plant tests stay opt-in. Closed once
  merged.
- **Proposal 0028 built: column specifications among the MESH equations, cheaper second-liquid tests, a faster
  design-specification search** (docs/decisions/2026-11-26-01-column-specs-in-mesh.md; proposals/0028-column-specs-in-mesh.md,
  accepted by the maintainer 2026-11-26): a column on purity, recovery or component-flow specifications with a restart
  profile solves them among its MESH equations (any condenser, VL and VLL; the outer loop cold and as the fallback); a
  clearly stable second-liquid verdict reused at a stage's Jacobian points, the full test kept at the answer; one
  secant step and the nearest solved point as the start in a design specification; the tolerance warning of a fraction
  relative to its target. The maintainer's answers (2026-11-26): the MESH form also for a start given by a person (as
  built); free side-draw rates on the outer loop for now (proposal 0029). Open: the default tolerance of a fraction
  target relative to the target, as a separate change.
- **Proposal 0027 built: faster flowsheet and design-specification runs** (docs/decisions/2026-11-25-03-solve-speed-build.md;
  the proposal and the maintainer's seven answers: docs/decisions/2026-11-25-02-solve-speed-proposal.md): the rigorous
  columns restarted from their last answer (`solver.columnRestart`), the two-liquid stage's failed old K-values
  forgotten, the timing per block, pass and design-specification solve (`run.timing`), and `solver.timeLimit_s` with an
  `OUT_OF_TIME` naming the solve, the varied value and the best point (Lab's request 18). Measured on Lab's plant in the
  decision file. Next: (e2) as its own proposal.
- **The plant's balance on its own tolerance** (docs/decisions/2026-11-18-02-flowsheet-balance-absolute.md): built
  `solver.balanceTolerance` (1e-4 of the fresh feed, per component, not loosened with the recycle tolerance, as COFE
  keeps a mass balance tolerance beside its recycle tolerance; DWSIM only reports its residual); beyond it the strict
  mode refuses and the lenient mode warns, "check the specifications first". Decided (the maintainer, 2026-11-18):
  1e-4 of the fresh feed; one switch (the range mode, its Settings hint says so); the total feed as the scale (per
  component only when a case needs it); the "grows without bound" refusal says whether the loop drains or accumulates.
  Nothing open; closed once merged.
- **Column fixes from CHEPTA-Lab's 0.6.2 requests** (docs/decisions/2026-11-14-05-column-fixes-lab-062.md): built
  EA-12/M3 (max_iterations governs; a last long Newton attempt), EA-13/M2 (a purity inside the reached range is never
  OUT_OF_RANGE), EA-9/M1 for CO and N2 traces, the EA-8 message, M4. Open: (a) acetic acid traces in two-liquid
  column 11 (EA-9): the cause is the kink of the whole-liquid K-values where a stage crosses the edge of the two-liquid
  region. The maintainer (2026-11-14) asked for a warning and a decanter first where a large second liquid enters, and
  a simpler treatment of a small immiscible part (out at the top or the bottom): a short proposal next; (b) M5, a
  condenser with a vapour and a liquid distillate at a given pressure and vapour ratio: accepted in principle, proposal
  then build; proposal 0026 accepted 2026-11-18 (docs/decisions/2026-11-18-05-vapour-liquid-condenser-proposal.md: the
  seven recommended answers; feed_second_liquid "top" mixes into the liquid distillate); steps 1-2 (engine, API,
  validation) built in docs/decisions/2026-11-18-06-vapour-liquid-condenser-build.md; the workbench (step 3: button,
  "Condenser fixed by", outlet, results, Excel, project format 11) built in
  docs/decisions/2026-11-19-01-vapour-liquid-condenser-workbench.md, the maintainer agreed the short button names and format 11,
  and asked for McCabe-Thiele with this condenser (drawn: the condenser the first step, the line through the whole
  distillate);
  step 4 (IDAES cross-check) next; open there: a recovery specification of a product's lightest component that fails to start the outer loop (pre-existing); (c) LONG_NEWTON = 100 and the 0.1 mol % trace level: kept; (d) the recycle plateau near 1e-3: taken
  up in docs/decisions/2026-11-14-08-recycle-safeguards.md. Follow-up answers (2026-11-14): the three-part proposal
  aimed at heterogeneous azeotropic distillation with an entrainer (proposal 0024; its share and the bypass's direction
  are in the item below); the condenser takes T, the vapour flow or the vapour share.
- **Two liquids in columns** (proposal 0024; docs/decisions/2026-11-14-07-two-liquids-in-columns.md): answered on
  2026-11-14 and confirmed to the coordinator on 2026-11-17: a warning above 1 mol % of the column's feed (not 5 %: this
  replaces the follow-up of docs/decisions/2026-11-14-05), the bypass of a smaller one to the top or the bottom chosen
  by the user (no default by volatility), refused above 1 mol %; the smooth two-liquid stage the default once its tests
  pass; validated case ethanol + water + cyclohexane with a decanter.
  Built 2026-11-17 (docs/decisions/2026-11-17-01-two-liquid-columns.md): the warning, the bypass, the smooth stage
  behind `two_liquid_stage: "smooth"`, the three-phase reference, F4 against Gomis et al. 2005. Lab's column 11
  converges with acid (all seven inputs; the cause was the continuation's plain mean of ln K, now retried with the mean
  weighted by the liquid). The smooth stage is **not** the default: with it Lab's column 5 does not converge. Waiting
  for the maintainer: release 0.6.3; keep "smooth" an option; the weighted mean first; F4 without the high-reflux
  azeotrope column (four questions in the decision file). The maintainer (2026-11-18): no release now; columns must
  calculate VLL rigorously as RadFrac does. Checked: CHEPTA's default VLL stage is RadFrac's stage model (rigorous,
  validated against ChemSep's three-phase stage); RadFrac's outer-loop split was tried and was not more robust here.
  The maintainer agreed with all four recommendations (2026-11-18): no release now; "smooth" stays an option; the
  continuation order unchanged until Lab's plants are rerun with the weighted mean first; F4 accepted as built.
  Column 11 checked for multiple steady states near the paper's flow (136-141 kmol/h, swept up and down): one solution, the jump in the
  two-liquid stages is the binodal crossed.
  Done 2026-11-18 (docs/decisions/2026-11-18-01-vll-columns-rigorous.md, PR #256): the three-phase flash fixed (all 11
  Gomis tie lines, checked against a new independent reference; the bubble-point boundary); the classic entrainer
  column still does not converge (a start without the entrainer, a reflux pinned at 1.39 by the decanter, turning
  points and two steady states): proposal 0025 drafted instead of a new solver; "smooth" still fails Lab's column 5 at
  55,000 kg/h, so it stays an option. Answered by the maintainer (2026-11-18): the flash fixes accepted; proposal 0025
  accepted, step 1 (the entrainer start) to a new worker, then step 2; the decanter option to reflux a share of the
  other liquid waits for CHEPTA-Lab's answer on whether its flowsheets need it; "smooth" stays an option.
  Built 2026-11-18 (docs/decisions/2026-11-18-03-entrainer-start.md): proposal 0025 step 1, the entrainer start, tried
  only where every bubble-point start's condensate holds one liquid; F6 and F7 (12 % water, 3 % cyclohexane, 20 and 30
  stages) converge and match the three-phase reference; the "dry-ethanol" specification of 2026-11-18-01 (B = 66.0 with
  1.17 % cyclohexane) has no solution with this decanter, and near-dry columns (B = 67) still do not converge.
  Answered by the maintainer (2026-11-18; docs/decisions/2026-11-18-04-entrainer-start-last.md): the entrainer start
  also as the very last attempt (built: F4's column with 10 % cyclohexane converges); step 2 a bottoms purity among the
  MESH equations first, arc-length continuation only if that is not enough; the dehydration case specified by bottoms
  purity. Built 2026-11-18 (docs/decisions/2026-11-18-07-purity-in-mesh.md): step 2, the bottoms purity among the
  MESH equations for a column with a decanter (DWSIM's row, in place of the reboiler's energy balance; every other
  specification keeps the outer loop); F9, F10 and the near-dry column F11/F12 (12 % water, 3.3 % cyclohexane, 0.1 mol %
  water in the bottoms, 30 and 40 stages) converge and match the reference; with 1.17 % cyclohexane (and F4 with 1-2 %)
  still not: the branches found end where the bottoms run out of cyclohexane, not at a turning point, so arc-length
  continuation was not built. Answered by the maintainer (2026-11-19): all five recommendations agreed (F11 the
  dehydration validation case; no arc-length continuation). Open: ask CHEPTA-Lab about the decanter option or an
  entrainer recycle (the coordinator, at its next phase).
- **Acetic acid below its triple point** (Lab's request 3; docs/decisions/2026-11-12-05-acetic-acid-supercooled.md;
  decided 2026-11-12, built in #236): ChemSep's own lower ends are kept (density 273.15 K, viscosity and surface tension
  288.15 K, thermal conductivity 274.09 K, heat capacity 289.69 K); the liquid heat capacity is extrapolated up to 10 K below its record
  with a warning (general), refused farther; in mixtures the vapour pressure is only warned about (a refusal beyond 10 K
  broke six validated vapour-liquid sets: the maintainer decides). Still open: a
  follow-up proposal to restate METHOD_SELECTION rule 8 (the mixture's solid-liquid equilibrium, not the pure melting
  point); whether a person tries to get Steele et al. 1997 and Martin and Andon 1982 (a measured value would replace the
  extrapolation).
- **Widen the vapour-pressure records** (data follow-up from #236, 2026-11-13): gamma-butyrolactone, 1,3-propanediol,
  diethyl ether, methanol and water at the hot end, and the other components the refusal trial of
  docs/decisions/2026-11-12-05-acetic-acid-supercooled.md found (re-run the trial for the full list). The mixture path
  only warns until then.
- **Rule-8 proposal** (follow-up from #236): restate METHOD_SELECTION rule 8 with the mixture's solid-liquid
  equilibrium, and correct the description of column case G3 (benzene feed at 265 K, now accepted within the 10 K
  extension) in the same proposal.
- **Lab requests 2-5** (docs/decisions/2026-11-11-09-lab-requests-1.md): check the MHV1 source ids against the data
  (none was wrong; the Pokki 2018 id is named after the article's other system), and decide whether the articles
  that measured several systems should get one source id per system.
- **A reorganization of the workbench** (proposal 0021, accepted 2026-11-11; docs/decisions/2026-11-11-04-interface-reorganization.md;
  the review is docs/ui-review/2026-11-11-reorganization.md): the prototype is merged behind
  `CHEPTA.app(el, { layout: "next" })`. Step 1, the shell's contract (method, data, units, missing inputs and sources
  as functions; the Method button everywhere, Charts included; arrow keys in the menus), is merged
  (docs/decisions/2026-11-12-01-ui-0021-shell-contract.md; answered 2026-11-12: `api.shell` hidden until step 4, the
  Method page for Flowsheet/Column/Reactor, an empty flowsheet opening on Inputs on a phone). Step 2, the canvas tabs
  (Plot, Table, Data, Warnings) in every workspace of the new layout, is built and in review
  (docs/decisions/2026-11-12-04-ui-0021-canvas-tabs.md; the four questions answered 2026-11-12 as recommended, and the
  warnings shown in two steps, one line then the text). Step 3, the numbered steps of the Flash, the Heat exchanger
  and the Pipe (each folded with a one-line summary when complete), with an opened warning reading its first sentence
  once and the Data button opening the Data tab, is built and in review (docs/decisions/2026-11-13-01-ui-0021-numbered-steps.md;
  the four questions answered 2026-11-13 as recommended). Open: the classic layout's empty band of the heat exchanger
  (finding 9), to be fixed in a small pull request of its own. Next: the first additions (measured VLE points on T-x-y, the x-y, gamma and alpha diagrams, the flowsheet's tabs
  and examples). The new layout becomes the default only after steps 1-3 and a check by users; "classic" is kept for
  two released versions. Flowsheet mode (docs/decisions/2026-11-13-08-ui-0021-flowsheet-mode.md; in review): a switch [Flowsheet |
  Calculations], no rail in Flowsheet mode, the rail's "Units" headed "Unit calculations", the toolbar's "Blocks" named
  "Place a block", the Settings button taken out (the Units button opens the Settings), the background switch only in
  the toolbars of Phase eq., Charts and Solubility ("Grid and shading"); its four questions answered 2026-11-13 as
  recommended (the classic layout unchanged until step 7). Step 4: preview published at /next.html (docs/decisions/2026-11-13-06-site-next-preview.md; answered 2026-11-13 as
  recommended: testers in a chat load `chepta@0.6.2` from jsDelivr, results go to the maintainer and to one public issue
  "Layout check, proposal 0021", Task 4 opens examples/flowsheet-recycle.chepta.json through File > Project); waiting for
  the user check (docs/ui-review/TESTING-0021.md). Open: open that issue.
- **A pure component below its triple point** (the maintainer, 2026-11-13; docs/decisions/2026-11-13-07-below-triple-point.md):
  built and in review; the three questions answered 2026-11-13 as recommended. A pure-component property or saturation state there says that the stable phase is the solid and
  the liquid value a supercooled extrapolation; a normal boiling point below the triple point is "none (sublimes)"
  (carbon dioxide); the engineering report marks continued values "report only". Mixtures unchanged. Open: an open
  measured sublimation-pressure record for carbon dioxide (its sublimation temperature stays "none" until then).
- **Measured points and the x-y, γ and α plots** (proposal 0021, answer 7, (a) and (b);
  docs/decisions/2026-11-11-07-ui-0021-step1.md): the open vapour-liquid sets of `validation/data/` are drawn on the
  T-x-y and the P-x-y with their source and what the parameter set did with them; a switch above the diagram shows
  x-y, activity coefficients and relative volatility; built, in review (#230). Decided (2026-11-12): the data stay
  inside the package (+0.36 MB), a set is drawn within 0.5 % in P or 0.5 K, the switch stays. Follow-ups accepted:
  `fit_parameters.py` writes a reason per data set it did not fit; the methanol + water check-file deviations that no
  longer match the engine are looked into with the next data task.
  Next of answer 7: (c) the flowsheet's tabs and examples.
- **CHEPTA-Lab on Claude** (docs/decisions/2026-11-11-05-chepta-lab-on-claude.md): its own coordinator session starts
  when two worker slots are free; held-out evaluation cases reviewed by the maintainer or another model family
  (ROADMAP.md, "CHEPTA and CHEPTA-Lab", rule 7). Open: attach the CHEPTA-Lab repository to that session.
- **Release procedure** (docs/decisions/2026-11-11-03-release-0.6.0.md): 0.6.0 live on npm; from now on release,
  approve on npmjs.com (wait until the staged version has finished validating), then open and merge the version pull
  request from the link in the workflow's summary.
- **High-pressure gases in methanol and water** (docs/decisions/2026-11-04-13-kij-high-pressure.md, 2026-11-05-03,
  2026-11-06-01, 2026-11-06-02-mhv1.md): k_ij = a + b/T in the engine; SRK/PR + gE (MHV1) built, its methanol pairs
  written with fit-quality warnings (2026-11-07), CO2 + water's PR set with alpha fitted (11.4 % in P against 13.8 % for
  a + b/T), H2 and CO + water fitted to IAPWS G7-04 (no ThermoML data): CHEPTA-Lab's separator runs under PR + gE
  (MHV1). Open: confirm IAPWS G7-04 for H2 and CO + water; CH4 + water held (Campos 2010 and Kim 2008 disagree with the
  other seven articles); SRK's CO2 + water alpha fit (better in P and solubility, 2 more points without a bubble
  pressure) not written; CPA (M3) for water's association.
- **Gas-liquid flow in the Pipe block** (proposal 0020, step 4; docs/decisions/2026-11-10-06-pipe-two-phase.md):
  Lockhart-Martinelli in Chisholm's form (Filip et al. 2014; ANL/CP-74646), no-slip holdup for elevation and
  acceleration; built, in review. Check the C table and the Brennen quotes. Decided (2026-11-10): Re 1500 for C, an
  elevation change warns, fittings in gas-liquid flow stay refused, no worked example needed before merging. Next:
  Beggs-Brill, once open sources are found.
- **MHV1 in the interface** (docs/decisions/2026-11-10-03-mhv1-interface.md): "PR + gE (MHV1)" and "SRK + gE (MHV1)" in
  the Model selector, the flowsheet's Method page, a column's own method, project format 7, `CHEPTA.run`, the command line
  and MCP (`thermo.mixing`); merged (#216). The maintainer's four answers (2026-11-10) are built in
  docs/decisions/2026-11-10-04-mhv1-followups.md (in review): the advisor recommends the rule above 10 bar for a gas with
  a polar liquid where the engine runs it, the heat exchanger's stream methods and the Charts Equation list offer it, and
  the Library lists its sets (`library.sets(a, b, "PR", { mixing: "MHV1" })`). The advisor's wording and its 10 bar
  accepted (2026-11-10). Later: align the flowsheet Method page's pair notes with the Inputs panel's (a small change).
- **Review and merge:**
  - [#85](https://github.com/FaireDose/Fugacity/pull/85): method advisor; older tests reviewed against the method rules.
  - [#86](https://github.com/FaireDose/Fugacity/pull/86): Newton flash; P-H search without workarounds.
  - The pull request that adds this page.
- **The Pipe block, its workspace, palette and project file** (proposal 0020, accepted for steps 1-2 on 2026-11-10;
  docs/decisions/2026-11-10-02-pipe-block.md and 2026-11-10-05-pipe-palette-save.md): check the Pipe workspace under
  Unit models, the Pipe in the flowsheet's palette, the DOE Leq/D table and the three worked examples. Two-phase
  flow: Lockhart-Martinelli in the item above; Beggs-Brill next, once open sources are found.
- **The Extraction block and its view** (proposal 0015, step 8; docs/decisions/2026-10-30-10-extraction-view.md):
  check the comparison with Glatz and Parker 2004 (Runs 1 and 3); an adiabatic option (one temperature for all stages), the
  refusal of boiling outlets and the condensing of a little feed vapour are built (docs/decisions/2026-11-12-03-extraction-lab-requests.md:
  decided 2026-11-12: refuse boiling liquids, one temperature for all stages (a per-stage profile only when a case needs it), VF limit 0.1 kept); decide whether
  the ternary view should offer mass fractions, and whether the flowsheet should take the joint sets by itself when it
  holds an Extraction block of that ternary.
  Still open from #196 (docs/decisions/2026-10-30-08-extraction.md): compare the transcribed tie lines with the ThermoML
  records, and check Roque 2018's second isotherm (313.2 K in the record, 303.2 K in the title).
- **Formation data** (proposal 0010, step 1; docs/decisions/2026-10-22-03-formation-data.md): xylitol is held (two
  crystal energies of combustion disagree by about 100 kJ/mol); five records are uncertain (the values disagree by more
  than 10 kJ/mol: 2-methoxyethanol, 1,3-propanediol, limonene, gamma-butyrolactone, levoglucosan); 22 components have no
  open data. Compare the transcribed values with their sources.
- **Supplier data** (docs/decisions/2026-10-22-06-supplier-data.md): the rule is written (3 suppliers within 2 K or
  1 %, assay of at least 98 %, single constants only, tier `supplier`); no record uses it yet.
- **Reactors, step 3** (proposal 0010; docs/decisions/2026-10-22-10-reactors.md): confirm the energy basis (the
  stream enthalpies against each ideal gas at 298.15 K, the heat of reaction on the same basis) and parallel
  conversions as the default; the yield reactor's element balance is reported, not enforced (the maintainer,
  2026-10-22: "it is ok to report the imbalances"). The views came next (step 7,
  docs/decisions/2026-10-22-11-reactor-views.md): check the Reactions page and the reactor blocks in the workbench.
  HMF rehydration (step 8) waits for an open ideal-gas heat capacity of levulinic acid. The flash of hydrogen with
  the "ideal" model that did not finish is now refused with the remedy (Peng-Robinson or SRK; 2026-10-27).
- **Reactors, steps 5, 6 and 9** (proposal 0010; docs/decisions/2026-10-28-01-reactors.md): two phases in the
  equilibrium reactor, the CSTR and the PFR; Gibbs as a mode of the equilibrium reactor; one Reactor button; your own
  kinetics; the PFR's profiles; the Reactor workspace. Confirm the choices under "To check" there. Step 8 and the
  vapour-viscosity mixing rule: done 2026-10-28 (below). Two liquids in reactors and the P-H flash with Peng–Robinson
  that fails through a two-liquid region: "Engineering", item 7.
- **Reactors, round 2** (docs/decisions/2026-10-28-02-reactors-round-2.md): the Gibbs reactor as a block again, global
  reactions, more units in Settings, biphenyl, p-terphenyl (para isomer: to confirm) and cumene hydroperoxide. The
  flash failure: no small fix; the real fix later, as an item of "Engineering" below, not a proposal (the maintainer,
  2026-10-28).
- **Proposal 0015, the separation units: accepted** (2026-10-29; docs/decisions/2026-10-29-01-separation-units-accepted.md),
  with the recommendations under its ten questions. The program's state, by the active workstreams:
  - **M0** done (2026-10-29; docs/decisions/2026-10-29-02-m0-contracts.md): the contracts in ARCHITECTURE.md, the
    request path `CHEPTA.run`, the execution envelope, the column and sizing contracts refusing until built, and the
    heater and flash example through the whole path, in Node and in the browser.
  - **M1, W2: the shortcut column, built, to review** (docs/decisions/2026-10-29-05-shortcut-column.md): the Column
    block in shortcut mode (Fenske, Underwood, Gilliland) in the palette, its result table, project format 6,
    `solve_column` through `CHEPTA.run`, the command line and the MCP server. To check: the equation forms against
    DWSIM's source, the 20 % volatility warning, the net duty as the block's one energy stream.
  - **M2a, W2: the rigorous column, built, to review** (docs/decisions/2026-10-29-10-rigorous-column.md; W7's M2a cases merged in, B2 within 0.37 K and 0.006 of The
    ChemSep Book's stages, P1 1.9 s cold): the column
    engine (`solveCascade`, contract 3) and the Column block's rigorous mode, through the worker, `CHEPTA.run`, the
    command line and the MCP server, saved in format 6, its profile under the drawing. To check: W7's cases A1, A2, A3,
    B1, D1 within their tolerances, the refusals (two liquids on the stages, no convergence), the budgets. Decided: the
    vapour's dry-stage warning at the bubble-cap turndown (1/5), the tolerances kept at 1e-10. To decide: the
    continuation.
  - **M2b, W2: the column's own method, two liquids on the stages and the decanter, built, to review**
    (docs/decisions/2026-10-30-02-column-method-vll.md): `phases: "VLL"` (activity models), `condenser: "decanter"`,
    `method` with the P-H boundary at every stream, end to end (panel, profile table, format 6, request path, command
    line, MCP, worker); checked against W2's own reference (W7's M2b reference was not on main yet). To check: the
    equations, the boundary's tests, the panel. To decide: the choices listed in the decision file. Waiting for: W7's
    M2b cases, to run against the engine. Next for W2, when the maintainer says so: absorber and stripper (M3).
  - **M1, W8 with W9: built, to review** (docs/decisions/2026-10-29-03-cli-mcp-worker.md): the command line, the local
    MCP server, the worker. The first assistant test passed in Claude Code, in the session and on your computer
    (2026-10-29).
  - **W8, the authoring contract, and W9, steadier speed tests: built, to review**
    (docs/decisions/2026-10-29-09-authoring-contract.md): an unknown key in a flowsheet's `thermo` or in a block's
    `spec` is refused with the key and the known keys (`invalid_input` with `where` on the request path); the
    missing-pair message names the user's data and another method first; the speed tests compare the fastest of five
    timings with the same budgets. To check: each block's list of keys (the decision file), and that the message reads
    well to a user. Next for W8: the authoring contract and messages of each new block as it lands (the rigorous
    column, M2a).
  - **W7, M1 done** (2026-10-29; docs/decisions/2026-10-29-04-column-cases.md): nine column cases and the MESH and
    shortcut references, ahead of W2. To check: the tolerances, and the equation forms against DWSIM's source.
  - **W7, M2a cases: built, to review** (docs/decisions/2026-10-29-08-benchmark-column.md): the complete benchmark,
    The ChemSep Book's benzene + toluene column (public domain) with its published stage results, and five more cases
    (two feeds, near an azeotrope, two liquids on the stages, an iteration limit, the performance benchmark); the
    reference extended (several feeds, saturated feeds, the phase-stability check). To check: every transcribed number
    against Figures 1.18 to 1.21 of the book (checked by the maintainer, 2026-10-29); B2 uses Peng–Robinson, and
    METHOD_SELECTION.md rule 6 sends nonpolar hydrocarbons to an equation of state at any reduced temperature (the
    maintainer, 2026-10-29). To confirm: the agreement tolerances (1.0 K, 0.02), k_ij = 0 for the pair. Next for W7: the cases of
    W2's M2b tasks, then the benchmark separations' pairs.
  - **W7, M2b cases: built, to review** (docs/decisions/2026-10-30-01-m2b-cases.md): two liquids on the stages (F1 with
    phases "VLL", F2 a decanter column, F3 a ternary with two liquids on some stages), the column's own method across
    the P-H boundary (G1, G2 in a recycle, G3 a refusal), and Fair's flooding and the diameter for W4 (H1 the Trieste
    worked example, H2 the largest required area); the reference gained two-liquid stages, the decanter and the
    boundary. To check: H1's numbers against the slides. To decide: F2's branch, G3's outcome. Next for W7: the
    benchmark separations' pairs, and the engine comparisons when W2's and W4's M2b tasks land.
  - **W4, M1: the drum and decanter sizes, built, to review** (docs/decisions/2026-10-29-06-drum-sizing.md): a vertical
    or horizontal flash drum and a decanter from the flash block's result (`sizeDrum`, `sizeDecanter`, the `size_drum`
    capability, the size under the drum's results). To check: the constants and rules against the four open sources
    (University of Trieste and Oklahoma slides, Coker 1993, the University of Baghdad notes; the list in the decision
    file); to decide: the defaults (85 % of the permitted velocity, 2 min of liquid, 150 μm drops).
  - **W4, M2b: the column diameter, flooding and weeping, built, to review**
    (docs/decisions/2026-10-30-03-column-hydraulics.md): Fair's method on every tray of the rigorous column (the
    Column block's `sizing` option, `columnDiameter`, `solve_column`, the workbench), the diameter from the largest
    required area, FLOODING above the design fraction and WEEPING below the trays' turndown, a given diameter checked.
    Fair's chart is read off the Trieste slides' graph (no open fitted form with its tray spacing found). To check: the
    96 values read off slide 37 (validation/data/sizing/), the K corrections of slide 38, η of slide 44; to confirm:
    the defaults (80 % of flooding, trays 0.6 m apart, η = 0.90, sieve trays). Next for W4: run W7's hydraulics
    worked example when it lands; then the membrane area (M3).
  - **W10, M1 step 14: the guide and the review merged; round 1 of fixes to review**
    (docs/decisions/2026-10-29-07-ui-fixes-round-1.md): ten of the review's 17 items fixed. To check: the 1 mW
    threshold for a zero duty; which of the items left for later come next. Then W10 checks W5's and W6's new views.
  - **W5 and W6, M2b: the Column workspace, built, to review** (docs/decisions/2026-10-30-04-column-workspace.md): the
    workspace under Unit models (shortcut or rigorous, in the worker), McCabe-Thiele for binaries checked against the
    shortcut and the rigorous column, the column's sheet in the flowsheet's Excel workbook, SVG and PNG of the column
    charts. To check: the construction against The ChemSep Book, section 1.3.3; to decide: the check's tolerances,
    and whether SVG and PNG go on every chart next. Then W10 checks the screenshots.
  - **W2, M3 step 7: the absorber, the stripper and columns with nonvolatile components, built, to review**
    (docs/decisions/2026-10-30-07-absorber-stripper.md): `configuration` "absorber" or "stripper" on the Column block
    (no condenser; a stripper's reboiler optional), stage duties, the sum-rates start, the method refusals for gases
    dissolving in polar liquids, nonvolatile components in every column with DRY_STAGE when a stage boils dry; eight
    cases against an independent reference (Kremser exactly; The ChemSep Book's ammonia absorber). To check: Table
    1.4's numbers against the book. Answered 2026-11-04: outlets "gas out" and "liquid out"; the factor of 1000
    accepted; the refluxed absorber and two liquids postponed. The equation of state with a light gas and a polar liquid:
    **decided** 2026-11-04 (docs/decisions/2026-11-04-07-henry-absorber.md): the activity model with Henry's law, and
    PR or SRK where the pairs have a k_ij.
  - **W2, M3: Henry components and the equation of state in an absorber, built, to review**
    (docs/decisions/2026-11-04-07-henry-absorber.md, proposal 0017; after #194): ten gases dissolve in water by
    Henry's law in the activity models; PR/SRK with a light gas and a polar liquid needs a k_ij; sour water and amines
    refused until M5. To check: Carroll et al. (1991) Table 3 as transcribed; to decide: water as the only solvent,
    the 3.5 % tolerance, the ammonia + water fit.
  - **W3 and W4, M3 step 9: the Membrane block, built, to review** (docs/decisions/2026-10-30-09-membrane.md): gas
    permeation by the solution-diffusion model over well-mixed co- or counter-current cells, the area for a stage cut
    or a recovery (`membraneArea`), under the Separator button; `solve_membrane`. The maintainer answered on
    2026-11-04 (the Separator button, 20 cells, isothermal, counter-current and GPU; an adiabatic module and
    pervaporation postponed). Still open: the choice of Aziaba et al. 2022 as the model's source. To check: the worked
    example of Binous 2006 and the example's permeances against Aziaba et al.'s Table 1.
  - **W3, M3 step 10: the Evaporator block, built, to review** (docs/decisions/2026-11-04-09-evaporator-crystallizer.md):
    one effect or several in forward feed, each a heater and a flash heated by the vapour of the one before; the
    steam for a product concentration or a steam flow, the steam economy, each effect's boiling-point rise and, with U,
    its area; under the Separator button; `solve_evaporator`. To check: Example 1 of Subramanian 2019 (slides 16-20).
    Answered 2026-11-05: keep the block, one condensate outlet, other feed arrangements and equal areas later; sugar
    solutions on the ideal solution with a note. Still open: a data task, NRTL pairs of water + glucose and water +
    sucrose fitted to open data (sucrose to be proposed for addition).
  - **W3, M3 step 10: the Crystallizer block, built, to review** (docs/decisions/2026-11-04-11-crystallizer.md): a pure
    solid in equilibrium with its mother liquor (the solubility of sle.js), cooling (T) or evaporative (the solvent
    evaporated, with T or P); the yield, the crystals as a solid in equilibrium (stream v2, h = h_L − ΔH_fus), the duty;
    `solve_crystallizer`. NRTL sets fitted to the measured solubilities of succinic acid in ten solvents (fit_sle.py,
    whose rewrite dropped the earlier sets: fixed). To check: the six articles' solubilities of succinic acid in water;
    to decide: crystals only into a Product until a flash holds a solid, and hydrates (not modelled).
  - **W3, proposal 0015 section 5: solids in equilibrium in every stream, built, to review**
    (docs/decisions/2026-11-05-02-solids-everywhere.md): measured solubility curves (a new record kind, from open data
    and in My data), the flowsheet's `thermo.solids` making every block dissolve or crystallize the solid, the TPA
    recrystallization example. The answers on #207 recorded there. To decide: which set of TPA in water (Takebayashi
    2012, used provisionally, or Sunsandee 2013; Su 2024 to download, TO_DOWNLOAD.md item 6), the enthalpy of solution
    from the curve's slope, one solid at a time.
  - **W3: the Crystallizer's slurry outlet, solubility curves (49 for 15 solids) and 52 NRTL sets fitted to the new
    solubilities, a pump that takes a slurry, ChemSep 8.32 solid densities, built, to review**
    (docs/decisions/2026-11-05-04-slurry-and-curves.md; the maintainer's answers of 2026-11-06 recorded there). The
    pump's power from the liquid only, with a SLURRY warning (no solids limit; the Hydraulic Institute FAQ is
    TO_DOWNLOAD.md item 7); pooling by DATA_RULES.md section 3, 10 % where no uncertainty is stated (this project's
    choice). To check: the solid densities against ChemSep 8.32. Later: the slurry's own viscosity and density as input.
  - Waiting: W1.
- **Column specifications and side draws, built, to review** (proposal 0015, step 11, M4;
  docs/decisions/2026-11-11-01-column-specifications.md): purity, recovery, component flow and stage temperature as an
  outer loop around the stage solver; side draws in the stage solver. Decided 2026-11-11 (the recommendations taken):
  the outer loop, the tolerance (1e-6, scaled), the 25 % agreement limit with The ChemSep Book's reflux ratio, the
  search limits, no new project format, slow refusals next to a pinch accepted. Still to check: the sources, the
  refusals' wording and units, the panel. Next: inequalities ("at least", "at most"), then a draw of one of two
  liquids, pumparounds, side draws on absorbers.
- **Vapour + two liquids with acetic acid's chemical theory, decided 2026-11-13**
  (docs/decisions/2026-11-12-02-acid-chemical-theory-vlle.md, PR #237): built and accepted with all four
  recommendations. Follow-ups, as data tasks: (a) fit an acetic acid + cyclohexane pair to open data, so that the
  measured VLLE of Liu et al. 2013 tests a fitted model: **done 2026-11-13** (docs/decisions/2026-11-13-04-acetic-acid-cyclohexane.md):
  NRTL and Wilson fitted to the one open set (Yang et al. 2010, point test 0.0118, quality warning; UNIQUAC rejected);
  Liu 2013 vapour + two liquids at all 13 points, three-phase T 0.15-1.85 K above the measured (Modified UNIFAC 2.0: 4.28 K),
  vapour within 0.049 (0.040). Still open: the ternary liquid-liquid data `10.1021/je400704a` for a joint fit, and a
  better binary set (it would replace this one); (b) search the ThermoML Archive again for measured VLLE of
  water + acetic acid + ethyl acetate when its search interface answers (it returned 503 on 2026-11-12). Still to
  check against the sources: the 14 rows of Liu et al. 2013 and the quotation from Pirola et al. 2013.
- **How the agents work** (docs/decisions/2026-11-10-01-working-method.md, updated by
  docs/decisions/2026-11-27-01-agent-startup-and-status.md): every session starts from [HANDOVER.md](HANDOVER.md), the
  rules in force; one task per worker; at most two workers, CHEPTA and CHEPTA-Lab in turns; no Fable; Sonnet for
  routine work, Opus for engineering; CLAUDE.md loads AGENTS.md only, and each task reads the guide it needs.
- **The program after M4 and CHEPTA-Lab** (docs/decisions/2026-11-04-08-program-after-m4.md): phases P5 cost
  (bounded), P6 agentic design with CHEPTA-Lab, P7 advanced thermodynamics, P8 stability and bridges, then reactive
  distillation and the rest after 1.0. Lab pins releases, files capability requests, and does G2 to G5.
- **When in doubt, check other simulators** (docs/decisions/2026-11-04-05-check-other-simulators.md): a method rule in
  METHOD_SELECTION.md; first cases: Henry's law for gases in water (proposal 0017), PR/SRK with a light gas and a polar
  liquid offered with a warning where a k_ij exists, sour water and amines refused until M5.
- **The methods track** (docs/decisions/2026-10-30-05-methods-track.md): Wilson (M1, v0.6) starts when M2b's pull
  requests are merged; M2 (PSRK or MHV2, else Modified UNIFAC 2.0 in a gE mixing rule) after M1; CPA, PC-SAFT,
  electrolytes and ionic liquids (M3-M6, v0.9) in that order, each with the open parameters found and My data for the
  rest. Each needs its proposal accepted.
- **Version 0.5.0 and publishing** (docs/decisions/2026-10-29-12-release-0.5.0-and-publishing.md): the version now comes
  from the release's tag. To publish 0.5.0: merge, then Actions, "Publish to npm", "Run workflow", and approve on npmjs.com.
- **Benzene + toluene k_ij** (docs/decisions/2026-10-29-11-benzene-toluene-kij.md): PR and SRK k_ij fitted to the
  ThermoML data of Li et al. (2014); B2's reference regenerated. Check the 11 rows against the ThermoML record; decide
  whether to fit the other nonpolar pairs without k_ij in a batch after v0.5 (12 with activity sets, 116 with open data).
- **The roadmap's statuses** (2026-10-28): every item is Open, On-going or Closed; check them.
- **Reactors, finished** (docs/decisions/2026-10-28-03-reactors-finish.md): the worked examples of step 8, the Ergun
  gas viscosity by Wilke's rule, the full-text search for the three new components. Check the transcribed constants of
  the ethanol example against Aali and Hadi 2023, Tables 8 and 9. Waiting for open data: benzene pyrolysis,
  esterification kinetics, HMF rehydration.
- **Reactions, step 2** (proposal 0010; docs/decisions/2026-10-22-05-reactions.md): confirm the standard pressure of
  100 kPa, the pure-liquid standard state and its paths (through the saturated vapour, for acetic acid with its
  monomers and dimers; crystal to liquid with ΔHfus); compare the WebBook liquid values of
  validation/data/reactions/liquid_formation_webbook.json with their pages. Acetic acid enthalpies now work everywhere
  (flowsheets included), and so do those of acids that are solid at 25 °C. Formic acid has its dimer constants (Chao and
  Zwolinski 1978) and the WebBook gas ΔfH°; propionic and acrylic acid have none open yet (their liquid values are
  12-26 kJ/mol off). No open source with the Eley–Rideal and Mars–van Krevelen forms was found.
- **Values the maintainer adds** (2026-10-21; the latest list: [MISSING_PROPERTIES_2026-10-28-2.md](missing-properties/MISSING_PROPERTIES_2026-10-28-2.md)):
  a new tier for them (for example `contributed`), and its name; whether numbers from paywalled articles may be used
  with their citation (a change to AGENTS.md rule 1); whether CHEPTA publishes its own measurements on Zenodo.
- **Missing properties, round 3** (docs/decisions/2026-10-22-07-missing-round3.md): levoglucosenone's vapour
  pressure and density from Baird et al. 2019 (open access); compare the transcribed values. Supplier pages to
  download: glycerol carbonate and 5-(ethoxymethyl)furfural liquid densities.
- **The Library rule "Best available"** (2026-10-17): it is each pair's default set, which is not the best for every
  use (until 2027-01-01 ethanol + water: the default followed the 1 atm T-x-y data, the "-etal" set the excess enthalpies). Rename it,
  for example "Default sets (fitted to data where there are any)"? One model for the whole project (diagrams and
  flowsheet) was discussed as a proposal, not asked for now.
- **Proposal 0011:** merged in [#83](https://github.com/FaireDose/Fugacity/pull/83) with status **Draft**. Accept
  or decline it, then set its status in the file and in `proposals/README.md`. Proposal 0010 was accepted on
  2026-10-22 (docs/decisions/2026-10-22-02-reactions-proposal.md), proposal 0009 on 2026-10-11.
- **Search tools and the new search** (proposal 0014, steps 1 and 2 accepted; docs/decisions/2026-10-22-09-search-tools.md):
  check solketal's seven vapour pressures read off Figure 7 of Türck et al. 2026
  (validation/data/pure/measured/article_solketal_acsomega2026.json), and the values transcribed from the downloaded
  articles (Nikitin et al. 2023 for furfuryl alcohol and THFA; Bogatishcheva et al. 2026 for the lactates, whose
  critical points the maintainer accepted with the larger vapour-pressure misses). To decide: tripalmitin's single heat
  of vaporization, ethyl lactate's melting data from a thesis whose enantiomer enthalpies disagree fourfold, adding
  furfuryl acetate. CORE agreed to its personal licence (2026-10-23; docs/decisions/2026-10-23-01-light-gases-core.md):
  CORE was asked for every gap on 2026-10-25 (docs/decisions/2026-10-25-01-core-search.md); steps 3 to 5 of proposal
  0014 are not decided.
- **Supplements and the two search reports of 2026-10-27** (docs/decisions/2026-10-27-01-supplements.md): check the
  added values against their sources (alpha-angelica lactone and levoglucosenone heat capacities, levoglucosenone's
  enthalpy of formation, the lactide melt and its Gibbs energy of formation, BHET's melting data). HMF's liquid enthalpy of
  formation was accepted (2026-10-27). To decide: methyl lactate's -646.5 kJ/mol (method not stated in the free
  supplement; the article that would say, doi:10.1016/j.jct.2018.07.029, is still needed), and whether a copy on
  ResearchGate counts as open (glycolic acid).
- **CORE search** (docs/decisions/2026-10-25-01-core-search.md): to decide whether limonene's vapour pressures of
  Gowda 2018 (an open MEng thesis, 40.0-101.4 kPa) join the pooled curve with both narrow misses accepted (Gowda
  +1.38 % against its stated 0.88 %, Wu 2019 -2.49 % against 1.62 %), which moves the curve by about 2 % (normal
  boiling point 450.47 K instead of 450.20 K), or stay out. Since the rule of
  docs/decisions/2026-10-25-02-tb-extension.md limonene has its boiling point without the thesis. For next week: the
  list of articles whose servers refused the scripts, with their links, for the maintainer to download. Download the thesis PDF (https://scholar.sun.ac.za/handle/10019.1/103666) and compare
  Table 8.12 with validation/data/searches/held/article_limonene_gowda2018.json.
- **Make the new name official** (decided 2026-10-09: **CHEPTA**, *Chemical Engineering Process Tools
  for Agents*). In this order:
  1. GitHub: Settings → General → Repository name: `CHEPTA`. GitHub redirects the old links,
     clones and pull requests to the new name.
  2. Merge the rename pull request (it already uses the new links).
  3. Settings → Pages: check that the site is served at `https://fairedose.github.io/CHEPTA/`
     (the Pages workflow runs on the merge).
  4. npm (the name `chepta` was free on 2026-10-10). npm adds a trusted publisher only to a package
     that exists, so the first upload uses a token, once:
     1. npmjs.com → profile picture → Access Tokens → Generate New Token → Granular Access Token:
        expiry 1 day, Packages and scopes: Read and write, All packages. Copy the token.
     2. GitHub → Settings → Secrets and variables → Actions → New repository secret: name `NPM_TOKEN`,
        the token as value.
     3. Publish the v0.3.0 GitHub release (Releases → the draft, or Draft a new release with tag
        `v0.3.0`). The Publish workflow stages `chepta@0.3.0` with the token and attaches the skills
        (if the release already exists: Actions → Publish to npm → Run workflow, from `main`).
     3b. npmjs.com: approve the staged version with your 2FA code (the package's Staged Packages, or the
        link in npm's e-mail). Direct publishing with a token is refused by npm since 2026; staging is
        how a token can create a new package (GitHub changelog, 2026-10-02).
     4. npmjs.com → Packages → chepta → Settings → Trusted publishing → GitHub Actions: owner
        `FaireDose`, repository `CHEPTA`, workflow `publish.yml` (made again on 2026-10-22: the first one had
        expired, unused for 2 days; docs/decisions/2026-10-22-01-publish-trusted.md).
     5. Delete the `NPM_TOKEN` secret on GitHub and the token on npmjs.com (done 2026-10-22). Later releases are staged
        by the workflow without a token and approved on npmjs.com.
  5. npm: deprecate the old package with a pointer, `npm deprecate fugacity "Renamed: use chepta"`.
  6. Optional: check for an existing trademark (for example in the EUIPO and USPTO search
     tools) before wider promotion, and register the name where you want it protected.
  The file formats keep their keys (`fugacity_project`, `fugacity_package`), so files and
  contribution packages made under the old name stay valid.
- **The two free component places** of proposal 0008: use them now, or keep them.
- **M2: postponed** (docs/decisions/2026-11-04-10-m2-source-check.md): PSRK's and MHV2's tables are not open; the
  maintainer (2026-11-04): "PR and SRK should be ok for now". Proposal 0018 is postponed with its findings. Open: PR and
  SRK k_ij fitted to the open high-pressure data (CO2, H2, CO, CH4 + methanol; CO2 + water), whose deviations decide
  whether 0018 is reopened.
- **Wilson fits (M1, proposal 0016 step 2; docs/decisions/2026-11-04-06-wilson-fits.md):** review the pull request;
  the five pairs are decided by proposal 0019, answer 4. The three "miscibility-unchecked" Wilson fits wait for roadmap
  D9 (proposal 0019, step 2).
- **Pairs with two liquids (D9, proposal 0019; docs/decisions/2026-11-04-12-two-liquid-pairs.md):** step 1, the
  proposal and the evidence survey (57 pairs: 22 partly miscible, 17 miscible, 18 not known); accepted with the
  maintainer's answers of 2026-11-05 (gates as a start, "miscible below the measured temperature, not known above it",
  Wilson: refuse diethyl carbonate + water, keep the other four; contradicted ChemSep sets not the default where another
  set exists). Steps 2-5 (docs/decisions/2026-11-05-01-two-liquid-refit.md): classes of 379 pairs, joint fits, labels,
  the engine's statements and the Wilson refusal. Pending: a person checks the classes and tie lines against the ThermoML
  records; decide on the joint fits that miss the gates (1-butanol + water, aniline + n-octane, ...) and on the fitted
  sets of 1-propanol + water and acetonitrile + water now labelled "predicted-contradicted" (no uncontradicted set of
  the same model exists for them); benzene + methanol's contradicted fitted NRTL default gave way to its ChemSep NRTL
  set on 2026-11-10 (docs/decisions/2026-11-10-07-benzene-methanol-default.md; no other pair has that case); a person
  checks that default. Main merged into the branch on 2026-11-10, labels unchanged. The labels are reproducible
  (docs/decisions/2026-11-11-02-two-liquid-labels-reproducible.md): the 2026-11-10 "drift" was the file order and the
  known issues' sources; the re-run took off the stale labels of the benzene + methanol Wilson sets. To decide: the
  sources of a "phase-split" known issue, the set's own and the ThermoML Archive (recommended) or every set's of the pair.
  Follow-up (docs/decisions/2026-11-11-06-two-liquid-refit-followup.md): no more open data for the pairs not refitted;
  tie-line weights 1-10 in the joint fit and the tie lines in the comparison with a databank set; 1-butanol + water
  NRTL written as a non-default set with a quality warning, the other pairs still held with their reasons. To decide:
  decided 2026-11-12: the fitted 1-butanol + water NRTL stays non-default until F1, F2 and W2 are re-derived on purpose, in a separate pull request; the tie-line weights (1, 3, 5, 7, 10) and the tie lines in the set comparison are a rule of DATA_RULES section 5.
- **Proposal 0005** (association models, [#48](https://github.com/FaireDose/Fugacity/pull/48)): deferred, on hold.

### Engineering, in the suggested order

- **Rated exchangers in a recycle:** done (docs/decisions/2026-12-30-10-faster-exchanger-rating.md), 0.4 s for two instead of 2.9 s, with the same answers. Left: an exchanger far too large, whose streams touch inside it, can still need many flashes.
- Extrapolation policy follow-ups (decided 2026-11-13, [decision 2026-11-13-03](decisions/2026-11-13-03-extrapolation-policy.md)):
  (a) a lenient twin of column case G3, a data PR that checks the warning beside the unchanged strict-mode case;
  (b) a small PR that gathers the pair parameter sets used outside their data range into `result.extrapolations`,
  once per pair, with no 10 K margin: built with the missing-pair estimate (decision 2026-11-13-05, #243).
- Missing-pair follow-up (decided 2026-11-13, [decision 2026-11-13-05](decisions/2026-11-13-05-missing-pairs-estimated.md)):
  a lenient twin of column case C1 (methanol + water + ethylene glycol), a data PR that checks the estimate's warning
  beside the unchanged strict-mode case, as for G3. The per-flowsheet setting exists since 2026-11-14 (`thermo.missingPairs`,
  asked by CHEPTA-Lab, EA-11).
- Strict range mode (built 2026-11-14, [decision 2026-11-14-06](decisions/2026-11-14-06-strict-mode-refuses.md)): it
  refuses an answer that would carry an extrapolation; `thermo.missingPairs` in a flowsheet; an `out_of_time` result
  says where the recycle loops were; the single-block requests keep `extrapolations`; the Settings switch. Answered by
  the maintainer on 2026-11-14 (all four as recommended): the stricter strict mode stays, run by the switch's "Refuse"
  in the Flowsheet, Column and Reactor workspaces; the calculations outside a flowsheet keep the old strict margins; no
  project format change. Nothing left open.

1. Equation-of-state pairs: fit PR and SRK k_ij to the archive data of the 92 nonpolar or gas pairs
   that have none (docs/PAIR_SCAN.md, "Coverage by the method each pair needs"), and import the
   ChemSep k_ij of the proposal 0008 components that the batches did not bring in (for example
   methane + n-nonane).
   - **Import done (2026-10-13, asked by the maintainer):** `eos_kij_from_chemsep.py --add-new` appended 40 ChemSep
     entries (20 pairs, PR and SRK) that kij.json did not have; the fitted and literature entries are unchanged.
     - Left out, with the reason printed by the script: PR and SRK carbon dioxide + n-decane and SRK propane +
       n-decane. Their literature fits were rejected (no constant k_ij reaches the 5 % gate), so a databank value
       would only hide that.
     - New reference solutions, by their own scripts:
       - the hard flashes (reference_flash_hard.py): 11 of 77 cases change, the same 77 points;
       - three flowsheet-suite cases (reference_flowsheet_suite.py): the Cavett problem, G03 and G07, whose
         components now have these k_ij. In the Cavett problem CHEPTA's vapour flows move by up to 1.7 kmol/h,
         mostly towards the two published solutions.
   - Still to do: fitting the archive pairs.
2. Gases in polar liquids (139 pairs with archive data): Henry's-law constants for gases in water
   from the archive; other solvents need PSRK or MHV2, not in CHEPTA yet.
3. Review the two pairs whose 1-atm data sets disagree by more than 1 K (methanol + 2-propanol,
   water + 2-propanol; docs/PAIR_SCAN.md).
4. Compressor, pump and valve blocks: done (proposal 0013, 2026-10-20 and 2026-10-21). Optionally, the energy side
   of the Cavett problem (no published values to compare with).
5. A "measured solubility" option next to the model, for a future crystallizer block.
6. Grow the flowsheet suite: more seeds, P-H drums, and reactive cases once proposal 0010 exists.
7. Two liquids with an equation of state: the flash done (proposal 0030, 2026-12-03: PR and SRK, classical with a
   warning or + gE (MHV1); docs/decisions/2026-12-02-06-eos-three-phase-flash.md). Still open: CPA (roadmap M3), two
   liquids on equation-of-state column stages, and in the reactors (below).
   - **The real fix of the P-H flash failure** (the maintainer, 2026-10-28: "do only the real fix later", kept in this
     list, not a proposal): with Peng–Robinson, the P-H search of a reactor's outlet (ethanol, water and diethyl ether)
     tries 300 K, where the cubic predicts two liquids, and the flash refuses ("no vapour-liquid split"), so the whole
     search fails. The fix is the vapour-liquid-liquid flash for equations of state, then two liquids in the
     equilibrium reactor, the CSTR and the PFR. The flash part is done (proposal 0030: the P-H search now finds two
     liquids at 300 K a state like any other); two liquids inside the reactors are not. NRTL or UNIQUAC remains the
     method for such liquids (docs/METHOD_SELECTION.md). The proposal for the separation units (proposal 0015) lists the liquid-liquid
     thermodynamics it needs.

### After the proposals are accepted

- **0022, design specifications in the flowsheet** (accepted 2026-11-13 with its five recommended answers;
  docs/decisions/2026-11-13-02-splitter-flow.md): steps 1-3 built on 2026-11-14 (docs/decisions/2026-11-14-04-design-specs.md;
  project format 10). Step 4, the workbench form, built for 0.6.4 (docs/decisions/2026-12-02-02-workbench-catch-up.md);
  a column's numbers can be varied (decision 2026-11-26-08). Tolerance: a default the person
  may change (decided 2026-11-14, built); a splitter outlet's `index` from 0 (agreed).
- **0023, sensitivity tables** (accepted 2026-11-14 with its five recommended answers; CHEPTA-Lab's request 15): to
  build by its steps, and to show the maintainer on worked examples in `examples/` that open in the workbench.

- **0009, green chemistry components** (accepted 2026-10-11):
  1. batch 1, 16 components from ChemSep and CoolProp (in a pull request, 2026-10-11);
  2. batch 2, lipids;
  3. batch 3, platform molecules from the WebBook and ThermoML, in small pull requests;
     - 3a (furans, 1,3-propanediol) and 3b (levulinate esters; levulinic acid with a gap between its vapour-pressure
       and density records) done; levulinic acid's gap: wanted liquid densities above 375 K, or vapour pressures between
       343 and 375 K by a static or ebulliometric method, from an open source;
     - 3c done (GVL, CPME, tetrahydrofurfuryl alcohol, 2,3-butanediol, methyl and ethyl lactate, limonene, furfuryl
       alcohol, through the path for components without critical constants; gamma-butyrolactone, with its gap); **closed**
       on 2026-10-14 (isoamyl alcohol added, 2-methylfuran refitted; docs/decisions/2026-10-14-11-batch-3-closed.md);
       HMF, lactic acid and lactide move to the nonvolatile class; solketal and alpha-angelica lactone wait for open
       vapour pressures;
     - batch 3 pairs: 24 NRTL pairs written (6 with a quality warning); water + gamma-valerolactone has no NRTL set (the
       only usable set, Zaitseva 2016, gives a spurious liquid split with every alpha): wanted, open T-x-y or P-x-y data
       over the whole range with pure-component points within 1 K of the records;
       docs/decisions/2026-10-14-09-batch-3-pairs.md;
     - Modified UNIFAC 2.0: the furans are built from other groups (CHO, C=C, ring CH), a rough prediction; maleic
       anhydride and the small gases have no groups; check the furans against open binary VLE data when a pair needs them;
     - Modified UNIFAC 2.0 groups chosen by the user (asked 2026-10-14): part of the work on adding the user's own
       data, not before (tier "user", subgroups and atom balance checked, a group picker in the interface);
  4. the "nonvolatile" component class: done (lactic acid; predicted heat capacity, Ruzicka-Domalski;
     docs/decisions/2026-10-14-12-nonvolatile-class.md); check the transcribed groups against the tables;
  5. batch 4: 17 nonvolatile components added (HMF, sugars, sugar alcohols, polyacids, FDCA, BHET, diphenolic acid;
     docs/decisions/2026-10-16-01-batch-4.md). Still open:
     - the ten held for want of an open liquid vapour pressure: added 2026-10-20
       (docs/decisions/2026-10-20-02-no-vapour-pressure.md). Glycerol carbonate has measured vapour pressures after
       all (the archive calls it "glycerine carbonate"); the other nine (solketal, alpha-angelica lactone, lactide,
       isosorbide, levoglucosan, dimethyl FDCA, BHMF, levoglucosenone, EMF) have a "no open data" marker: VLE refuses
       them until the user gives a vapour pressure (My data). Wanted: open measured liquid vapour pressures of the nine;
       liquid heat capacities of all ten but glycerol carbonate; groups for BHMF, dimethyl FDCA and levoglucosenone
       (the subgroups cannot describe them);
     - xylose (58-86-6) and cis,cis-muconic acid (1119-72-8): added 2026-10-20 with their identity from PubChem
       (docs/decisions/2026-10-20-01-xylose-muconic-acid.md); muconic acid has no open melting data (its aqueous
       solubility is open: Scelfo et al. 2017, Iran. J. Chem. Chem. Eng. 36(4) 129, which needs melting data to be used);
     - FDCA has no Modified UNIFAC 2.0 groups (no ether subgroup without a hydrogen); citric acid's predicted heat
       capacity is far above its one measured value (236 J/(mol K) at 424.9 K): check when more data appear;
     - nonvolatile components in every flowsheet block with volatile ones, alone, and at the end of their heat-capacity
       record: done (docs/decisions/2026-10-16-04-nonvolatile-alone.md, 2026-10-16-06-nonvolatile-units.md). In
       reactors (proposal 0010: liquid formation data, pure-liquid standard state) and columns (roadmap v0.5) when
       those come.
- **The maintainer's order after batch 4 (2026-10-15):**
  1. an interface where a user adds their own properties (and Modified UNIFAC 2.0 groups) and saves them with the
     project, labelled as user data: a proposal first;
  2. the missing properties (docs/decisions/2026-10-17-02-liquid-heat-capacity.md): liquid heat capacity done for
     all 21 (terephthalic acid a nonvolatile liquid to 400 °C; dichloromethane a constant from single values,
     292.5 K to its boiling point, 313.1 K, 2026-10-18); surface tension, viscosity, density and
     fusion: 23 records added on 2026-10-17 and -18 (same file); **on hold** (the maintainer, 2026-10-18): the ideal-gas
     heat capacity of 2-methoxyethanol, the levulinates, levulinic acid, THFA and 2,3-butanediol, and of all 15 above
     the range derived from their liquid, by an open group-contribution method (tier "predicted", its group values
     open and without a non-commercial licence, checked on the CHEPTA components with an ideal-gas record); still
     open: the remaining thermal conductivities, surface tensions and viscosities (leads: Sharma et al. 2024, J. Chem.
     Eng. Data, paywalled; Nikitin et al. 2020-2023 critical constants of GVL, furfuryl alcohol and THFA, no open copy
     verified; levulinate conductivity from the diffusivities of Nikitin et al. 2019), else an open prediction method,
     then the water + lactic acid solution density and
     viscosity (open: Simion et al. 2012, Food and Environment Safety XI(4), Tables 1-2, 9-85 wt %, 293-353 K); a
     mixture density and viscosity model is needed to use them.
- **0013, heat exchangers, energy streams, pumps, valves and compressors** (accepted 2026-10-20;
  docs/decisions/2026-10-20-04-heat-exchanger-proposal.md): Lienhard and Lienhard's free textbook as a source; the
  allowable stress is the user's; no material recommendation; the low end of a U range; typical efficiencies from an
  open source as defaults; recycles through a two-stream exchanger and loops closed by energy streams are torn; no
  pinch analysis. Steps:
  1-5 done (2026-10-20, docs/decisions/2026-10-20-06-heat-exchangers.md): the heat-exchange calculation (Lienhard
  and Lienhard's tables, transcribed: the maintainer to compare them with the book), the Heat exchanger workspace in
  Unit models (Rating locked), energy streams, the heater's sizing, the two-stream block, valve and pump (75 % by
  default, NC State Extension AG-452-6); project format 4; open: CHEPTA's flash of pure water takes the vapour as an
  ideal gas or Peng-Robinson, not IAPWS (latent heat about 1.2 % above IF97 at 300 kPa), which a water process stream
  in an exchanger carries;
  review of 2026-10-21 (same decision file): one mode switch (Utility exchanger, Process exchanger), each stream of a
  process exchanger with its own components (at most 3) and method, the energy feed in the flowsheet's palette, a
  block's own energy stream can be taken out of the drawing, the canvas scrolls instead of shrinking; open: film
  coefficients calculated from correlations with the stream's own properties and the exchanger's geometry (Lienhard
  and Lienhard, chapters 7-9) instead of the single examples of Table 1.1, proposed, for the maintainer to decide;
  the canvas's size and drawing speed for large flowsheets, later (the maintainer, 2026-10-21: "not now");
  6. mixture entropy, the P-S flash, compressor and expander (done 2026-10-21,
     docs/decisions/2026-10-21-03-entropy-compressor-charts.md; efficiencies 75 % and 80 % by default, from NETL's
     Process Modeling Design Parameters, 2019);
  7. Charts: the gas phase envelope traced through the critical point (done 2026-10-21,
     docs/decisions/2026-10-21-01-phase-envelope.md; neopentane, helium and methylcyclohexane added for its natural
     gases); P-H, T-S and H-S charts, with the steam charts (done 2026-10-21, with step 6: the Steam workspace is now
     Charts; project format 5);
  every error of the workbench as a small warning that opens its details when pressed, by the maintainer's request
  (done 2026-10-21, docs/decisions/2026-10-21-05-warnings.md), with the new logo (docs/decisions/2026-10-21-04-logo.md);
  8. Rating (done 2026-10-21, docs/decisions/2026-10-21-06-rating.md): the duty and outlets of a given area, U and
     arrangement, in the workspace (Design or Rating) and as the flowsheet block's A_m2;
  Then 0010.
- **0010, reactions** (accepted 2026-10-22; kinetics defined with the reaction in a Reactions setup block; the
  user's own kinetics in a text box later, step 9):
  1. formation data (ΔfH°, ΔfG°);
  2. the reaction description and its checks;
  3. conversion and yield reactors (pull request of docs/decisions/2026-10-22-10-reactors.md);
  4. equilibrium reactor;
  5. CSTR and plug flow;
  6. Gibbs reactor;
  7. views (pull request of docs/decisions/2026-10-22-11-reactor-views.md: the Reactions page, the reactor blocks, Excel);
  8. benchmarks;
  9. the user's own kinetics (a text box).
- **0012, your own data** (accepted 2026-10-16): property records, components, pairs and Modified UNIFAC 2.0 groups
  of the user's own, in the project and in a file of their own; My data docked, with an optional separate window:
  1. the engine overlay (done); 2. project format 3, the My data file, the contribution-package export (done); 3. the My data panel (done);
  4. the separate window (done); 5. pairs and the groups panel (the database's groups as a proposal, or the user's own),
  with the databank's coefficients next to an empty table for one's own, and the Modified UNIFAC 2.0 parameters next
  to the selection of the groups (the maintainer, 2026-10-16) (done, waiting for the maintainer's review: every step
  of 0012 is then in).
  - inert solids (class "solid", the user's own components) pass through the flowsheet as a solid phase; a component
    separator serves as a filter (the maintainer, 2026-10-16: "for the moment"). A real solid phase (dissolving,
    crystallizing, drying, solids in the databank) needs a proposal first.
- **0011, agents:**
  0. the AI chat panel (a new chat with Claude, ChatGPT, Gemini or HuggingChat that loads the workbench; the page as a file for
     Ollama): done, 2026-10-20 (docs/decisions/2026-10-20-03-open-in-claude.md); Claude tested by the maintainer; to try:
     ChatGPT's canvas and Gemini's Canvas; a CHEPTA connector (MCP) later, with step 1;
  1. the tool interface;
  2. the route-file format and its checker;
  3. two-pass extraction;
  4. the design-method file and decision records (first confirm the licence of the Northwestern
     open process-design textbook);
  5. route to flowsheet;
  6. comparison page;
  7. literature watch.

### On hold

- **UNIFAC:** until DDBST answers about the parameter licence (proposal 0008, Part A). DDBST was
  asked; nothing is installed.

## Standing rules from the maintainer

These apply to every piece of work, on top of [AGENTS.md](../AGENTS.md).

- **Users get no solver switches (2026-12-02):** "No switching solvers there in the simulator." A user does not choose
  between solving methods or solver tricks; the engine picks the right one and falls back by itself (an internal
  option for tests that compare two paths is allowed). Choices that are engineering decisions stay, for example
  restarting a column from its beginning (`solver.columnRestart`) and the two-liquid stage model (`two_liquid_stage`).
  [Decision 2026-12-02-01](decisions/2026-12-02-01-feed-ph-ps.md).

- **Pull requests:**
  - Every change goes through a pull request that the maintainer reviews and merges. The
    assistant never merges.
  - Each pull request starts from `main`; pull requests are not stacked.
- **No credit-consuming monitoring:** the assistant does not watch pull requests or schedule
  check-ins.
- **Method first (2026-10-09):** every test, benchmark and example first chooses the property
  method from the literature ([METHOD_SELECTION.md](METHOD_SELECTION.md)), then tests with it.
  For example, nobody uses an equation of state for water + ethanol, so no test should rely on
  one for that. A test that uses another method on purpose says so in a comment.
- **Rigorous methods, not patches:** when a solver fails, fix the method (as commercial
  simulators do), not the symptom.
- **Components, not reactions (2026-10-09):** the simulator ships components; users write the
  reactions of their own process, and Fugacity checks them. Reaction routes in green chemistry
  only guide which intermediates and products to add as components.
- **No two liquids chosen with a plain cubic equation (2026-10-09; reworded 2026-12-03, proposal 0030):** the method
  guide does not choose the classical mixing rule where a second liquid forms; the engine computes what the method
  predicts (two liquids with PR or SRK, classical or + gE (MHV1)) and warns with the classical rule
  (docs/decisions/2026-12-02-06-eos-three-phase-flash.md). Before: "if nobody uses it, Fugacity doesn't either".
- **Strict data, lenient use (2026-11-13):** "our software does not allow calculations because we are too strict with
  the data ... this does not allow the simulation to flow". Records keep their sources, fits, tiers and stated ranges;
  outside a range the engine calculates and warns ("This is an extrapolation, not data."), once per component and
  property in a flowsheet, and refuses only physically impossible states, missing records and solvers that do not
  converge. `strictRanges: true` restores the refusals. DATA_RULES section 3, "Ranges";
  [decision 2026-11-13-03](decisions/2026-11-13-03-extrapolation-policy.md).
- **Missing pairs estimated, not refused (2026-11-13; decision 2026-11-13-05):** with NRTL, UNIQUAC or Wilson a pair
  with no stored set is estimated from Modified UNIFAC 2.0 at run time, tier "predicted", with a warning in every
  result; never stored, never "fitted". Ideal (louder warning) where a component has no groups; a light gas without
  groups refused, the message naming an equation of state or Henry's law. Scheme: b_ij, b_ji only, NRTL alpha 0.3,
  over the boiling range; the warnings of one calculation keep their 10 K margin for pair sets.
  `strictRanges: true` (or `missingPairs: "refuse"`) refuses as before. DATA_RULES sections 5 and 7; decided by the
  maintainer 2026-11-13.
- **Data:**
  - The list of missing properties is a new dated file at every update, `docs/missing-properties/MISSING_PROPERTIES_<date>.md`, made by
    `validation/python/missing_properties.py`; the earlier files stay, so the gaps can be followed over time
    (2026-10-22; DATA_RULES section 12).
  - Good data and fits for everything. When ChemSep lacks something, go on to the NIST WebBook,
    the ThermoML Archive and other open sources (2026-10-06).
  - Known deviations go in the engineering report rather than being hidden (for example
    mesitylene, 2026-10-07).
  - Several measured sets (2026-10-14): a small stated uncertainty is the authors' claim, not
    proof. Pool the sets (each article with the same weight) only when they agree; judge the
    result by independent evidence (measured boiling points of other articles, calorimetric
    enthalpies of vaporization); when they disagree, choose or leave out a set only with a stated
    physical reason, or hold the component.
  - Paywalled articles (2026-10-15): look for a legal free copy in Unpaywall before setting an
    article aside (`open_copy.py`; contact address info@cheptasim.org).
- **Your files are yours:** files and results made with Fugacity belong to the people who
  make them ([#68](https://github.com/FaireDose/Fugacity/pull/68)).
- **Two licences on purpose:** MIT for the code, and the Artistic License 2.0 that must travel
  with the ChemSep data (README, [#81](https://github.com/FaireDose/Fugacity/pull/81)).

## Log

One file per entry in [decisions/](decisions/), named by date (`YYYY-MM-DD-NN-topic.md`), so the folder lists
them in date order. Each pull request adds its own new file there and does not edit this page's log, so two open pull
requests never change the same lines. Open items and standing rules stay on this page.
