# From a solved flowsheet to a list of machines

The first half of the cost estimate ([proposal 0032](../../proposals/0032-cost-estimation.md)): which machines a plant needs, and how big they are. **No price is calculated here.** The second half is [cost.md](cost.md);
`costFlowsheet` runs both. How to ask for a cost: [COST_USE.md](../COST_USE.md).

Code: `src/cost/machines.js` (reads the solved blocks), `sizes.js` (the sizing rules), `machine.js` (what a machine is), `items.js` (equipment that is not simulated), `section.js` (what the project file keeps). On the screen: the Cost tab ([COST_USE.md](../COST_USE.md#on-the-screen)).

```js
listMachines(project, result, options)   // → { machines, missing, no_machine, warnings }
```

## The four rules

1. **Every assumption stands beside the size,** in words, with its source. The project's own record of it (a decision, a file) stands apart, in `references`.
2. **The material is asked.** Without an answer the list carries a proposal, marked `material_assumed`, and one warning names all of them.
3. **Missing is never zero.** A machine that cannot be sized stays in the list with the reason and what to give.
4. **No block is forgotten.** A block that is not a machine (a mixer, a valve) is listed under `no_machine` with the reason.

## Which block gives which machines

| Block | Machines | Size from | Main assumptions |
|---|---|---|---|
| Heater / cooler | heat exchanger; fired heater where no steam is hot enough; electric heater | its duty; its own area where the block has a sizing | table of coefficients below; water 20 to 30 °C; steam 25 K above the process |
| Heat exchanger | heat exchanger | its duty and mean temperature difference | coefficients; higher pressure in the tubes |
| Two blocks joined by an energy stream | one heat exchanger | duty, end temperatures of both | coefficients |
| Column | column, condenser, reflux drum (or decanter), reflux pump, reboiler, each pumparound's cooler and pump, stage heaters | 80 % of flooding on the widest tray | trays = stages / 0.65; 0.6 m per tray + 4 m; 5 min in a half-full drum; 4 bar; thermosiphon |
| Flash drum | drum; an exchanger if the drum is heated or cooled by 1 kW or more | permitted vapour velocity (`src/sizing/`) | 85 % of it; 2 min of liquid. No vapour: 5 min, half full. Two liquids: also the settling of drops |
| Pump | pump and one spare | flow, pressure rise, power as simulated | one spare; the motor is not a line of its own |
| Compressor | compressor (a blower up to 1.1 bar absolute) and its motor | power as simulated, flow at the suction | electric drive; you can choose a turbine or none |
| Expander | turbine | power as simulated | without generator; the list says which gas it runs on |
| Plug-flow reactor | tubular reactor; its heat passes the tube walls | tubes as simulated | shells to 4.8 m, tube wall 2 mm; cooled by water that boils at the reactor's temperature |
| CSTR | stirred tank, or a vessel for gas; heater or cooler | volume as simulated | tank 80 % full; mixer 0.1 kW/m³, with solids 0.2 |
| Conversion, yield, equilibrium, Gibbs reactor | reactor vessel, **missing** until you give a volume or a residence time; heater or cooler | – | length 3 times the diameter |
| Evaporator | for each effect a heating surface and a separator | the block's areas, else coefficients | 2 min of liquid |
| Extraction | one settler per stage; heater or cooler | flow | 10 min |
| Crystallizer | stirred tank, **missing** until you give a residence time; cooler | – | tank 80 % full; mixer 0.2 kW/m³ |
| Membrane | membrane | area as simulated | – |
| Component separator | **missing**: it is a balance, not a machine | – | say what does it |
| Feed, product, mixer, splitter, valve, pipe | no machine | – | storage tanks and long pipelines are cost items |

**The id** of a block's main machine is the block's id. Its other machines add their part: `T1-condenser`, `K1-motor`, `EV1-effect2-drum`.

## The rules behind the sizes

The rules are those of the five published plants, accepted on 2026-12-25 ([decision](../decisions/2026-12-25-11-five-plants-equipment.md), section 5).

**Exchangers:** A = Q / (U ΔT), counter-current, with the end temperatures.

| Service | U, W/(m² K) | From |
|---|---|---|
| Steam condenser with cooling water; steam that boils water | 1,500 | Lienhard and Lienhard, Table 2.2, low end |
| Steam to a boiling organic liquid | 803 | Lewin, lecture 7: middle of 100 to 200 Btu/(h ft² °F) |
| Hydrogen-rich gas (half or more) that partly condenses with cooling water | 300 | methanol paper, Table S14 |
| Other hydrogen-rich gas (half or more) from 10 bar, heated or cooled | film from the gas's own properties, then as below; **size rough** | Lienhard and Lienhard, eqs. (7.41), (7.42), (11.119) |
| Everything else | films and fouling of both sides | Lienhard and Lienhard, Tables 1.1 and 2.3 |

- A liquid counts as water when at least half of its mass is water.
- **Coolant:** cooling water if it stays 10 K below the outlet, else chilled water (5 to 15 °C), else brine (−10 to 0 °C), else missing.
- **Steam:** the lowest of your steam levels that is 10 K hotter, else 25 K above the process.
- **An area can be wrong by a factor of 2.**
- **Hydrogen-rich gas** (accepted 2026-12-27): hydrogen conducts heat much better than air, on which the usual gas film rests. So the film is calculated from the gas's own conductivity, viscosity and heat capacity, at the same flow.
  - The size is marked `size_label: "rough"`: 9 of 12 published exchangers came out inside a factor of 2, one fewer than the goal. The price range is widened by 0.5 to 2 times.
  - Your own area goes first, then your own U, then the block's own area, then this rule.
  - Below 10 bar, or when a component has no gas viscosity, conductivity or heat capacity, the usual film stays and the list warns that the area is probably far too large.
  - Condensation in the gas is not counted. **A small temperature difference inside the exchanger is the second reason for a large area;** a better U does not change it, only the process does.
  - The comparison: [decision 2026-12-26-09](../decisions/2026-12-26-09-hydrogen-exchangers.md).

**Design pressure:** the highest operating pressure above atmosphere, + 10 %, at least + 1.7 bar (25 psi). A common rule of thumb, no code rule (the maintainer, 2026-12-26); you can change both numbers.

| Operating, bar above atmosphere | 0 | 10 | 17 | 30 | 70 |
|---|---|---|---|---|---|
| Design | 1.7 | 11.7 | 18.7 | 33 | 77 |

- Each side of an exchanger has its own. The pressure of cooling water is not known, so `p_shell_bar` is empty there.
- **Pumps** also carry `outlet_bar`, the pressure at their outlet without the margin: their price goes by it (accepted 2026-12-26).
- **A vacuum stays a vacuum:** below 95 kPa nothing is added and the machine is marked; an exchanger also says which side holds it (`vacuum_side`).
- **A tank up to 0.07 bar** breathes through a vent and gets nothing.

**Proposed material:** stainless where a component is an acid (exchangers: carbon steel with stainless tubes); above 500 °C stainless exchangers and alloy vessels; else carbon steel. Corrosion is not checked.

**Reactor size.** A methanol reactor is compared with 8,771 m³ of gas (0 °C, 1 atm) per hour and m³. More than a factor of 3 away gives a warning. For other reactions no usual size is recorded; you can give one. For a methanol reactor with tubes the list also gives the tonnes a day, from the reactor's balance (`methanol_t_day`), so that the prices can show reactors of the usual size.

## What you can change

```js
listMachines(project, result, {
  material: "stainless", exchanger_material: "carbon steel, stainless tubes",
  assumptions: { cooling_water_K: [298.15, 308.15], steam_levels_K: [398, 448] },      // for the plant
  machines: {                                                                           // for one machine
    "T1-reboiler": { kind: "kettle reboiler", material: "stainless", spare: 1 },
    "E1": { size: { area_m2: 120 }, pressure_bar: 10 },
    "R1": { assume: { residence_s: 600 } },
    "K2": { leave_out: true } } })
```

- Any field of a machine: kind, size, pressure, vacuum, material, units, spares, your own price, phase, built on site, left out.
- For the plant: every key of `ASSUMPTIONS` in `src/cost/sizes.js`, where each has its value, unit and source.
- For one machine also: `U_W_m2K`, `coolant_K`, `steam_K`, `residence_s`, `packed_height_m`, `driver`, `usual_space_velocity_1_h`.
- What you change is written into the machine's assumptions. A wrong name is refused.
- **The project keeps the same settings** in its `cost` section (format 15), with `site`, `phase` and `reactors` for the prices. What you give in a call goes before what the file holds. A saved change for a machine that is gone gives a warning.

## Equipment that is not simulated

A conveyor, a crusher or a storage tank goes into `cost.items` of the project file, beside `flowsheet`. The solver never sees it, so the balance cannot change.

```json
"cost": { "items": [
  { "id": "K-101", "kind": "belt-conveyor", "size": { "width_in": 24, "length_m": 20 }, "material": "carbon steel", "number": 2, "power_kW": 7.5, "section": "solids" },
  { "id": "X-1", "kind": "other", "note": "bagging line", "price": { "value": 180000, "currency": "EUR", "year": 2024, "basis": "purchased" } } ] }
```

- **Kinds:** those of `ITEM_KINDS` in `src/cost/items.js` (conveyors, crushers, mills, dryers, filters, chillers, boilers and others), every kind of the table above, and `other`, which has only your own price.
- Your own price needs its currency, its year and whether it is `purchased` or `installed`.
- **Give no more than the price needs:** the volume is enough for a drum or a vessel, the area for an exchanger. Diameter, length and heat duty are taken when you give them.
- Power, size or material that you do not give is written as "not given", never as zero.

## Limits

- Rough sizes for a first estimate, not a design.
- Not in the list: storage tanks, cooling towers, refrigeration, boilers, vacuum pumps, filters, catalyst, instruments. Add them as cost items.
- Packed columns need the height of the packing from you, and take the diameter of a tray column.
- A drum with very little vapour comes out much too slim. The list warns; its volume is only a first guess.

## Checks

`test/cost-machines.test.js` and `test/cost-items.test.js`: the sizes of the five plants made in Python, one hand calculation for each kind, every block type, and the changes and refusals.
The comparison is in [decision 2026-12-26-05](../decisions/2026-12-26-05-machine-list.md); the design pressure in [2026-12-26-06](../decisions/2026-12-26-06-cost-of-a-flowsheet.md).
