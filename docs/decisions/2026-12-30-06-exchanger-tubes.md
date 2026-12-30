# 2026-12-30-06: size and rating of an exchanger with calculated tubes (proposal 0031, step B2)

Branch `claude/exchanger-tubes-b2`. The proposal and its decisions were accepted on 2026-12-03; the coefficient of the shell side is given by the person.

## In short

- **You no longer have to guess U.** You say which stream is in the tubes, how many tubes and passes, and the coefficient of the shell side. CHEPTA finds the area, the length of the tubes, the velocity and the pressure drop.
- **It says what holds the exchanger back** (tubes, shell, dirt or wall, in %), what would help, and what the area would be if one of your numbers is wrong.
- **It works both ways:** a size for a heat duty, or the duty of an exchanger you have.
- **A typed U works as before,** and stays the default. 43 results were compared with the main branch: not a digit changed.

## The example

`examples/exchanger-tubes-ethanol.chepta.json`: 1000 kmol/h of water with 4 % ethanol is warmed by the hot water that leaves the flash drum, then by steam.

| | Preheater | Steam heater |
|---|---|---|
| Heat, kW | 978 | 973 |
| Tubes | 168 of 6.75 m (3 shells, 2 passes of 28) | 112 of 2.64 m (4 passes of 28) |
| Area, m² | 67.9 | 17.7 |
| U, W/(m² K) | 758 | 1312 |
| Pressure drop in the tubes, kPa | 36 | 9 |
| Held back most by | shell side, 38 % | dirt, 45 % |
| If the shell side is 30 % worse, m² | 79 | 19 |
| If there is twice as much dirt, m² | 91 | 26 |

The dirt matters more than the shell side in both. Pictures: [the preheater](../ui-review/2026-12-30-exchanger-tubes/1-exchanger.png), [the heater, dark](../ui-review/2026-12-30-exchanger-tubes/2-steam-heater-dark.png), [on a phone](../ui-review/2026-12-30-exchanger-tubes/3-phone.png).

## Published examples

With the property values that the sources give.

| | Published | CHEPTA | Why they differ |
|---|---|---|---|
| **NPTEL, kerosene in the tubes, gasoline outside** (pp. 17-26) | | | |
| Correction for 2 or more passes, F | 0.802 | 0.802 | |
| Reynolds number | 11 571 | 11 639 | 366 tubes here, 368 there |
| Coefficient in the tubes, W/(m² K) | 802 | 949 | a chart of Kern there, Gnielinski's equation here |
| U, W/(m² K) | 304 | 368 | the line above, and the source multiplies by the square of the diameter ratio |
| U with the source's coefficient | 304 | 304 with the square, 340 without | the heat passes a surface, which grows with the diameter itself |
| Friction for 24 ft tubes, kPa | 40 | 30 | Kern's chart is for commercial tubes, CHEPTA's are smooth unless you give a roughness |
| **Lewin, ethylbenzene and styrene in the tubes, steam outside** (pp. 7-32 to 7-41) | | | |
| Mean temperature difference, K | 49.33 | 49.33 | |
| Reynolds number | 42 304 | 43 254 | 104 tubes here, 106 there |
| Coefficient in the tubes, W/(m² K) | 1789 | 2052 | a chart there |
| U, W/(m² K) | 879 | 953 | the line above |
| U with CHEPTA's own ethylbenzene and styrene | 879 | 890 | |

**So the charts of the old design books give 13 to 16 % less than Gnielinski's equation.** That is inside the 20 % the equation claims, and the table "If a number is wrong" shows it.

## Independent calculation

`validation/python/reference_exchanger_tubes.py` uses no zones: it integrates along the exchanger, with CoolProp's water.

| Water in the tubes | Area, m² | CHEPTA |
|---|---|---|
| Heated, one temperature outside | 22.325 | 22.326 |
| Cooled by cooling water | 52.453 | 52.443 |
| Slow, passes Reynolds number 2300 | 16.346 | 16.349 |
| Laminar only | 4.286 | 4.288 |

Pressure drops agree within 0.3 %. By hand: with a very large shell-side coefficient, no dirt and no wall, the area is that of the tubes alone. A design put back as a rating gives the same duty within 0.0001 %, also with the calculated pressure drop.

## At Reynolds number 2300

The coefficient jumps there by up to 2.7 times, and nobody can say where between 2000 and 3500 the real flow changes.

| Case | What happens |
|---|---|
| The usual one: the fluid gets warmer and thinner, and passes 2300 somewhere inside | the zone is cut at that point. The point moves smoothly when the flow changes, so area and duty do too, and a recycle converges |
| You typed one viscosity for all temperatures | the whole exchanger jumps at once. A recycle may then have no steady answer: it is refused, and the message names the exchanger |
| Any part between 2000 and 3500 | a warning with the area if that part is laminar and if it is turbulent |

## Choices made

| Choice | Why |
|---|---|
| Tubes and passes are given, the length is found | they set the velocity. A length outside 1.8 to 7.3 m gives a warning (usual lengths, NPTEL p. 8) |
| Area and U belong to the outer surface of the tubes | usual for shell-and-tube exchangers, and what the price needs |
| "Passes" are those in one shell | shells in series multiply them |
| Boiling, condensing or two liquids in the tubes: your own coefficient, for that part only | step B1 has no method. Without it the exchanger is refused, with the kW concerned |
| On the way through a recycle such a part takes the shell side's coefficient | a stream can boil in the third pass and not in the answer. An answer that still needs it is refused |
| The calculated pressure drop replaces the typed one only if you choose "Use it for the stream" | decided in the task. Not possible for a utility, nor where a part boils |
| The wall temperature is that of the surface the fluid touches, so of the dirt | the correction in the source is for that surface |
| Dirt starts with "most industrial liquids" (Table 2.3 of the book), steam and water with their own rows | an open source; the shell side has none, so its field is empty |
| Tube sizes offered: 1 inch in two walls | the only ones found with an open source. Any other size can be typed |
| "30 % worse" for the shell side | a "what if", not a measured error |
| Cost: the stream you put in the tubes is priced there | before, the side with the higher pressure was taken; without calculated tubes it still is |

## Where to find it

| Way | How |
|---|---|
| Screen | Heat exchanger block: Area, U "Calculated inside the tubes". Heater/Cooler: Sizing, the same. Calculations, Exchanger: U from "Tubes" |
| Library | `exchangerArea`, `exchangerApproach`, `exchangerRating` with `U.film.<side>.tubeSide` |
| Request and assistants | `size_exchanger` (example: `examples/exchanger-tubes-ethylbenzene.json`), and any flowsheet |
| Saved project | format 15 (not released yet) |
| Excel | sheet "Exchanger tubes" |

## Also changed

- A heater or cooler that is rated and has no flow yet (the first pass of a recycle) lets the empty stream pass. It stopped with an error before.
- "Shells in series" can now be typed in the flowsheet.
- Friction, fittings and gas mixture rules moved, unchanged, from the Pipe and the reactors to `src/units/flow-properties.js`.

## Speed

The example takes about 5 s to design. Rating both exchangers takes about 20 s, as with a typed U. Most of it is the enthalpy of liquid water, which is integrated from the steam tables each time. A faster way there would help every flowsheet with water: a task of its own.

## Left out

- The shell side's coefficient and pressure drop (no open method).
- Boiling and condensing in the tubes; rough tubes for the heat transfer (on the safe side).
- "This many metres, how many tubes?" Change the tubes until the length fits.
- **A rough area for the exchangers designed on the Energy page (step A6).** The design knows the heat and all temperatures; only a U is missing. Needed: for each stream whether it is a gas, a liquid, boiling or condensing, which the page knows, and a typical coefficient for each.
  The cost estimate has such a table (`src/cost/sizes.js`). The area would be "rough", wrong by up to 2 times. Calculated tubes would need tubes and a shell side for each exchanger: too much for a study.

## To check

- NPTEL, pp. 22-24: the 141.3 and 155.3 Btu/(h ft² °F), and the square of the diameters in the sum. Lewin, pp. 7-37 and 7-38: 1538 and 756 kcal/(h m² °C).
- The words of the two tables on the screen.

## To decide

Nothing.
