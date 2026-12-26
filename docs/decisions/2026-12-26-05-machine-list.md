# 2026-12-26-05: from a solved flowsheet to a list of machines with sizes

Branch `claude/cost-machines-c4b`. New code in `src/cost/`, tests and documents. No price is calculated. Not yet in the command line, the assistant interface or the screen: a later pull request joins this half with the prices.

## In short

- **CHEPTA now turns a solved flowsheet into a list of machines.** A column gives five: column, condenser, reflux drum, reflux pump, reboiler. All 24 block types are covered.
- **Every assumption stands beside the size.** The material is a proposal until the user gives it.
- **What cannot be sized stays in the list as missing,** with what the user has to give. Most reactors are in this group: their blocks calculate no volume.
- **The sizes of the five plants agree with the ones made in Python.** 77 items were compared: 75 agree within 0.3 %, two tray counts differ on purpose.
- **Equipment that is not simulated** (conveyors, crushers, tanks) can be added in the project file. It never touches the balance.
- **This is a check of the programming, not of the engineering.** Python and CHEPTA use the same rules. An exchanger can still be wrong by a factor of 2.

## What was built

| File | What it does |
|---|---|
| `src/cost/machine.js` | the 18 kinds, their size fields and units, and a check with clear messages |
| `src/cost/sizes.js` | the sizing rules and all plant-wide assumptions, each with its source |
| `src/cost/machines.js` | `listMachines(project, result, options)` |
| `src/cost/items.js` | equipment that is not simulated (`cost.items`) |
| `src/ui/project.js` | small change: a project file's `cost` section is checked, kept and saved again |

How it works: [docs/models/machines.md](../models/machines.md).

## Comparison with the five plants

Same duties, flows and temperatures (`five-plants-lab.json`), sizes against `five-plants-equipment.json`.

| Sizes | Compared | Agree within |
|---|---|---|
| Heaters, coolers, condensers outside columns, one exchanger between two streams, reactor heating surface | 22 | 0.2 % |
| Condensers and reboilers of columns | 19 | 0.3 % |
| Reflux drums and pumps | 16 | 0.2 % |
| Columns: diameter, trays, height | 11 | 0.1 %, **but two tray counts: see below** |
| Evaporator surfaces, flash drums, extractor, one pipe reactor, methanol reactors, mixer | 9 | 0.2 % |

**How far this goes.** The saved file holds no compositions. So each stream in the test is one pure component with the saved temperature and volume flow. That tests the choice of coolant, steam and coefficient, but not the reading of a
real mixture. For that, six example projects and two columns are solved in the tests.

**Differences above 10 %**

| Item | Python | Here | Reason |
|---|---|---|---|
| Dehydration Tower, trays | 15 | 24 | the paper prints 15; the rule (stages / 0.65) gives 24 |
| Purification Tower, trays | 26 | 40 | the paper prints 26; the rule gives 40 |
| Methanol reactors | 6 units | 25 shells | same tube area. Shells to 4.8 m wide, by the later decision 2026-12-26-01 |
| Exchangers of the methanol paper | printed areas | 0.7 to 4.9 times | known since decision 2026-12-25-11, section 4 |

**Machines that differ**

- Here but not in Python: the cooler of the glycol reactor (43 MW), the heat of a drum when it is 1 kW or more, and the stabiliser's very small reflux drum and pump.
- In Python but not here: pumps that no flowsheet draws, and the reactor of the benzene plant. Python guessed 30 s for it; here the user is asked.
- A motor's size is its shaft power. Python lists the electricity, 5 % more; here that is a separate field.
- Pressures are above atmosphere, as the common format asks. Python lists absolute pressures.

## What is new and was not accepted before

Small choices that the five plants did not need. Each is marked in the code as "own choice of this list".

| Choice | Value | Why |
|---|---|---|
| Cooling water is used if it stays colder than the outlet by | 10 K | the smallest difference in the five plants |
| Reactor "far from the usual size" | factor 3 | the methanol paper was at 15 |
| Vacuum starts below | 95 kPa | the five plants count 100 kPa as ordinary |
| Acid in the stream → stainless is proposed | every component named an acid | the five plants did so for acetic acid |
| Hydrogen-rich gas means | half or more | for the coefficient of 300 from the methanol paper |
| A liquid counts as water with | half of its mass or more | for the coefficients |
| Heat of a drum or reactor is ignored below | 1 kW | the rest of a balance, not an exchanger |
| A dissolved gas without a liquid density is left out up to | 10 mol % | else the machine is missing |
| Two process streams: in the tubes goes | the higher pressure | the thinner parts carry it |
| Design pressure | operating pressure, nothing added | no margin was ever accepted |

## What is missing

- **Reactors without a volume, and crystallizers:** no accepted residence time is recorded.
- **Packed columns:** the user has to give the height of the packing.
- **Pressure of cooling water:** not known, so the shell pressure stays empty.
- **Very slim drums:** with little vapour the drum rule gives a tube. The list warns and does not repair it.
- **Your changes are not saved yet** in the project file. Only the equipment that is not simulated is.

## For the maintainer to decide

**Decided by the maintainer, 2026-12-26** (built in [2026-12-26-06](2026-12-26-06-cost-of-a-flowsheet.md)):

- Point 1: design pressure = operating pressure + 10 %, at least + 1.7 bar (25 psi), changeable by the user. A common rule of thumb, no code rule.
- Points 2, 3 and 4: as recommended. The ten small choices hold, reactors without a volume always ask, project format 15.

1. **Design pressure:** how much to add to the operating pressure? Recommended: decide one rule before prices are shown. Until then nothing is added, and thin walls come out too cheap.
2. **The ten small choices above:** accept them? Recommended: yes.
3. **Reactors:** ask for a volume or a residence time each time, and never guess? Recommended: yes.
4. **Project files:** should a file with a `cost` section get a new format number (15)? Recommended: yes, in the pull request that joins both halves. Without it, CHEPTA 0.7.0 opens such a file, ignores the section, and loses it when saving.

## Checks

- `node --test test/cost-machines.test.js test/cost-items.test.js`: 29 tests, under 3 seconds.
- Related tests run here, all passed: project files, user data, sizing, energy streams, design specifications, package, the five plants. The full run is done by CI.
- The solved result is the same, byte for byte, with and without cost items. A project without them is written as before.
- No new data source. No person has checked a value yet.

**Please check:** the table of coefficients and the table of blocks in [docs/models/machines.md](../models/machines.md).

## Lines proposed for the shared documents

For the coordinator to add; both workers would change the same lines.

- **docs/DECISIONS.md, open items:** "Machine list ([2026-12-26-05](decisions/2026-12-26-05-machine-list.md)): design pressure margin; ten small sizing choices; reactors always asked; project format 15 for the `cost` section."
- **docs/COST_METHOD.md, section 1:** "The step from the flowsheet to sizes is built: `listMachines`, [docs/models/machines.md](models/machines.md)."
- **docs/COST_METHOD.md, section 16:** "Built: the list of machines with sizes, and the general cost block (`src/cost/`), without prices."
- **ROADMAP.md, track E1:** "Sizes of all blocks as a list of machines (`src/cost/machines.js`), 2026-12-26."
- **Proposal 0032, state:** "2026-12-26: the list of machines and the general cost block (step C4b, the list) are in the engine; prices follow." Its steps table can mark C4b's list as done.
- **ARCHITECTURE.md, layer 7:** `src/cost/`, above `src/sizing/`; it reads results and never changes them.
- **docs/README.md, models:** "[models/machines.md](models/machines.md): the list of machines and sizes for the cost estimate."
- **CHANGELOG:** "New: a solved flowsheet gives a list of machines with sizes and all assumptions; equipment that is not simulated can be kept in the project file. No prices yet."
