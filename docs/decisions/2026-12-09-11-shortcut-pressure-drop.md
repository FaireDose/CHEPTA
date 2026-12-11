# 2026-12-09-11: a pressure drop in the shortcut column (CHEPTA-Lab finding T3-3)

The maintainer approved the task on 2026-12-09. CHEPTA-Lab's finding T3-3, without its case: the shortcut column
(`src/units/columns/shortcut.js`, `column.js`) took a single pressure. In Lab's plant, a column with a top pressure and
a pressure drop of 0.3 bar has its bottoms about 5 K hotter, and a reboiler duty about 2 % higher, than the same column
held at the top pressure. This file records what was built and the convention it follows. The maintainer decides the
open points at the end.

## The input (optional, backward compatible)

- `P_kPa`: the top (condenser) pressure, as before (default the feed's).
- **One** of the following:
  - `dP_kPa`, the pressure drop from the condenser to the reboiler (0 or more);
  - `P_bottom_kPa`, the bottom pressure (not below the top).

The names follow what the code already uses. The rigorous column's only pressure input is `P_kPa`: it has no pressure
drop. Every other block names a pressure drop `dP_kPa` (heater, valve, pump, compressor, the reactors), and refuses
`P_kPa` with `dP_kPa` where both would fix the outlet. Here they do not conflict: `P_kPa` is the top and `dP_kPa` the
drop. `P_bottom_kPa` is new.

Refused with BAD_INPUT, and the message says what to give:
- both `dP_kPa` and `P_bottom_kPa`;
- a negative or non-numeric `dP_kPa`;
- a bottom pressure below the top. This is checked when the spec is read if `P_kPa` is given. Otherwise it is checked at
  the solve, against the feed's pressure, which is then the top.
- the keys on the rigorous column, the absorber or the stripper: they run at one pressure. The message says the
  pressure drop is built for the shortcut only.

Without either key, every number is unchanged. `dP_kPa: 0`, or `P_bottom_kPa` equal to `P_kPa`, gives the same
result to every digit (`test/columns-shortcut-pressure.test.js`, first test). The result adds `P_top_kPa`,
`P_bottom_kPa`, `dP_kPa` and `P_feed_kPa`; `P_kPa` keeps its meaning, the top. The profile's three rows carry their
own pressures, and a note says where each pressure was used.

**Project format 14.** A project file with a column that uses one of the keys is written in format 14
(`src/ui/project.js`, `docs/schema/project-14.json`). A format-13 reader would refuse the key as unknown without saying
why. Every other project keeps its format, as with formats 9 to 13.

## The convention, and its source

**Source:** DWSIM's shortcut column, the open source the shortcut already follows. DWSIM, GPL-3.0, file
`DWSIM.UnitOperations/UnitOperations/ShortcutColumn.vb`, branch "windows",
https://github.com/DanWBR/dwsim/blob/windows/DWSIM.UnitOperations/UnitOperations/ShortcutColumn.vb, read 2026-12-09.
DWSIM has two inputs, "Condenser Pressure" (`m_condenserpressure`) and "Reboiler Pressure" (`m_boilerpressure`). The
lines that decide the convention:

- the K-values for the relative volatilities: `K = feed.PropertyPackage.DW_CalcKvalue(z, T, P)`, with T and P the feed
  stream's. Its q is computed at the feed's pressure P;
- the distillate: `.Properties.pressure = Me.m_condenserpressure`. Its temperature is from a P-VF flash at
  `m_condenserpressure`, and the condenser's duty uses the saturated liquid and vapour at `m_condenserpressure`;
- the bottoms: `.Properties.pressure = Me.m_boilerpressure`. Its temperature is from
  `CalculateEquilibrium2(FlashCalculationType.PressureVaporFraction, m_boilerpressure, 0.0, 0)`;
- the reboiler's duty: `m_Qb = D / 1000 * HD + B / 1000 * HB + m_Qc - F / 1000 * HF`, the energy balance with those
  products.

**What CHEPTA does:**

| What | Pressure |
|---|---|
| the distillate, the condenser's duty, the keys' relative volatility at the top (the azeotrope and VOLATILITY_VARIES checks) | the top |
| the bottoms and its bubble point, the reboiler's duty (energy balance), the keys' relative volatility at the bottom | the bottom |
| the feed's q, and the relative volatilities of Fenske and Underwood at the feed's bubble point | the feed's pressure, held within [top, bottom] |

**Where CHEPTA differs from DWSIM, and why.** Without a pressure drop, CHEPTA already took q and the volatilities at
the feed's bubble point at the column's pressure, not at the feed's own T and P. With a pressure drop it takes them at
the feed's own pressure, held within the column's range. This is **this project's choice, not DWSIM's**, for three
reasons:
- the feed enters on a stage between the top and the bottom;
- the results tend continuously to those without a pressure drop as the drop goes to zero;
- without a pressure drop the result is exactly the one before.

A feed above the bottom pressure is taken at the bottom pressure. A feed at its bubble point at 150 kPa then partly
flashes, q < 1.

**The alternative not taken:** a textbook average. Wankat, *Separation Process Engineering*, 5th ed. (2022),
section 7.1, estimates Fenske's relative volatility, when it is not constant, as a geometric average. Eq. 7-15 is a
first trial from the distillate's and the bottoms' values. Section 7.2 uses "an average volatility" in Underwood's
equations, and Eq. 7-33 is a geometric average for small variations. The chapter is free to read on the publisher's
site, https://informit.com/articles/article.aspx?p=3167983 (sections 7.1 to 7.3; the equations there are images, and no
book page is shown). It was not taken because it would change the result of every shortcut column without a pressure
drop: today's Fenske uses the feed's value. It also says nothing about pressure.

## Tests and the independent check

- `validation/python/reference_shortcut_pressure.py` writes the fixture `validation/fixtures/shortcut-pressure-drop.json`.
  It is independent of the engine:
  - the vapour pressures come from `src/data/components.json`, with Raoult's law;
  - Fenske, Underwood and Gilliland are `reference_fug.fug`.

  It covers three cases on benzene + toluene: no drop; a 30 kPa drop; a 30 kPa drop with the feed at 116.325 kPa. In
  each it checks the distillate's and the bottoms' bubble points at their pressures, the volatilities at the feed's
  pressure, N_min, R_min and N, all to 1e-7 relative.
- **The 30 kPa drop** (ideal solution, feed a saturated liquid at 101.325 kPa):

  | Quantity | No drop | 30 kPa drop |
  |---|---|---|
  | bottoms temperature, K | 383.267 | 392.656 |
  | reboiler duty, kW | 1180.12 | 1204.35 |

  The bottoms are 9.389 K hotter, which is the rise of the bubble point on the vapour-pressure curves between 101.325
  and 131.325 kPa, as the reference gives. The reboiler duty is 2.05 % higher. The distillate (353.418 K), the
  condenser (1159.52 kW) and N (21.103) are unchanged, because the feed enters at the top pressure.
- **On Peng–Robinson**, the method docs/METHOD_SELECTION.md rule 6 gives for this pair: the bottoms are 9.43 K hotter
  (383.392 K to 392.818 K), and the reboiler duty is 1.99 % higher (1186.79 kW to 1210.39 kW).

  Lab's 5 K is for its own mixture, which this task does not see. The 2 % rise of the duty is of the same size.
- The ideal solution is used in the reference cases on purpose, because the reference evaluates the same vapour-pressure
  records. The comment at the top of the test file says so.
- Other tests: the BAD_INPUT cases; the project file (format 14 written, read back, refused by format 13 naming 14).

## What the person must check

- The quoted DWSIM lines against the file at the link above (branch "windows").
- Wankat's section numbers and equation numbers on the publisher's page.

## What the maintainer must decide

1. **The convention:**
   - the feed's pressure held within [top, bottom] for q and the volatilities, as built;
   - or the geometric average of the top and the bottom (Wankat), which changes the results without a pressure drop;
   - or the feed-stage pressure on a linear profile, which needs an iteration with the feed stage.
2. **The names** `dP_kPa` and `P_bottom_kPa`, and project format 14.
3. **The rigorous column** has no pressure profile yet. It refuses these keys. A stage-by-stage pressure profile would be
   a separate task.
