# 2026-12-22-01: the shortcut column's partial condenser (CHEPTA-Lab's request CR-1)

The maintainer agreed on 2026-12-22 that this request goes to CHEPTA. This file records the cause, what was built, the
checks, one limit that is **not** fixed, and what the maintainer must decide.

## The request and the cause

Benzene 106 + toluene 35 kmol/h with 0.026 kmol/h hydrogen and 0.57 kmol/h methane, SRK, shortcut column, partial
condenser, 250 kPa at the top, 30 kPa pressure drop. On 939ec66 it was refused: "this liquid has no bubble temperature
at 250 kPa" (`bubble_pressure_above_P`). Saved as
[validation/data/columns/shortcut-partial/](../../validation/data/columns/shortcut-partial/README.md).

The distillate of a partial condenser is a vapour. The code asked for its **bubble** point twice: for the keys' relative
volatility at the top, and in the condenser's duty, whose reflux was a liquid of the distillate's composition. With
dissolved gases that liquid cannot exist at 250 kPa. The vapour at its **dew** point is an ordinary state (385.71 K).

## What was built (`src/units/columns/column.js`, `shortcut.js`)

- **Partial condenser, the top state:** the dew point T₁ of the vapour distillate y_D, with the liquid x₁ in equilibrium
  with it. The azeotrope check and `VOLATILITY_VARIES` use K = y_D / x₁, and their messages say "dew point".
- **Partial condenser, the duty:** the energy balance around the condenser, an equilibrium stage:
  Q_C = (L + D) h_V(y₂, T₂) − L h_L(x₁, T₁) − D h_V(y_D, T₁), with y₂ = (L x₁ + D y_D)/(L + D) the vapour from the stage
  below at its dew point T₂, and L = R D.
- **The profile's condenser row:** `x` is now the reflux and `y` (new) the vapour distillate, as in the rigorous column.
  Before, `x` held the vapour distillate's composition.
- **Total condenser:** no number changes. With dissolved gases it is still refused, with the same code (`NO_CONVERGENCE`)
  and `reason`; the message now names the gases and the remedy (a partial condenser, or removing the gases first), and
  `error.details` adds `noncondensable` and `partial_condenser`.

**What DWSIM does** (GPL-3.0, `DWSIM.UnitOperations/UnitOperations/ShortcutColumn.vb`, branch "windows",
https://github.com/DanWBR/dwsim/blob/windows/DWSIM.UnitOperations/UnitOperations/ShortcutColumn.vb, read 2026-12-22):
the distillate's temperature from a flash at vapour fraction 1, as here; the duty `m_Qc = -(HL - HD) * L / 1000`, with
`HL` from a flash of the **distillate's composition** at vapour fraction 0. That is the form CHEPTA had. It is not used
any more for a partial condenser, because its liquid is not the one that condenses and need not exist.

## Before and after

Duties in kW. "Rigorous" is CHEPTA's rigorous column with the shortcut's whole stages, feed stage, reflux and distillate
flow. The rigorous column has one pressure, so the fourth row repeats the third without a pressure drop.

| Partial condenser | Condenser before | Condenser after | Rigorous | Reboiler before | Reboiler after | Rigorous |
|---|---|---|---|---|---|---|
| the request | refused | 702.5 | see below | refused | 1821.5 | see below |
| the request without gases (250 + 30 kPa) | 1237.9 | 1239.0 (+0.09 %) | – | 2357.9 | 2359.0 (+0.05 %) | – |
| the same at 250 kPa, no drop | 1201.6 | 1202.6 | 1202.7 | 2312.0 | 2313.1 | 2313.2 |
| benzene + toluene + o-xylene, ideal (the existing test's mixture) | 506.1 | 509.0 (+0.58 %) | – | 815.0 | 818.0 (+0.36 %) | – |
| benzene + toluene + o-xylene, PR | 525.1 | 528.3 (+0.61 %) | 529.3 | 826.3 | 829.5 (+0.39 %) | 830.4 |
| benzene + toluene 50/50, PR, 101.325 kPa | 744.4 | 746.8 (+0.32 %) | – | 1186.8 | 1189.2 (+0.20 %) | – |
| methanol + water, NRTL | 381.4 | 382.5 (+0.28 %) | 384.0 | 889.5 | 890.6 (+0.12 %) | 892.1 |
| ethanol + water, NRTL (case B1's mixture) | 1107.9 | 1108.5 (+0.05 %) | – | 1667.5 | 1668.1 (+0.03 %) | – |
| propane + n-butane, PR, 1500 kPa, 98 % recoveries | 362.8 | 370.6 (+2.2 %) | 379.4 | 548.1 | 555.9 (+1.4 %) | 563.9 |
| propane + n-butane, 90 % recoveries | 277.0 | 292.0 (+5.4 %) | 295.1 | 466.9 | 481.9 (+3.2 %) | 484.3 |

In every row with a rigorous column the new duty is the closer one. The minimum reflux, the stages, the product flows
and the temperatures do not change; the keys' relative volatility at the top does, slightly (it is now the dew point's: 2.5362 to
2.5305 on benzene + toluene + o-xylene with PR, 2.076 to 2.152 on methanol + water). No existing expected value was changed.

## Checks

- **Independent:** `validation/python/reference_shortcut_partial_condenser.py` (no code shared with the engine) repeats
  the whole request and the control without gases. The engine agrees within 1e-6 K and 1e-7 relative. The dew point and
  its liquid also come from the open thermo library's SRK (0.6.1): 385.7141 K.
- **Limits:** with the gases times 1e-2, 1e-4 and 1e-6 the result tends to the column without gases in proportion; more
  gas lowers the top temperature (385.95 K without, 385.71 K with).
- **Balances:** block and flowsheet close to round-off, no BALANCE warning.
- `test/columns-shortcut-partial.test.js` holds these.
- `npm test`: 2074 passed, 0 failed, 12 skipped, 1 known TODO. `npm run replay` on commit 67957fd: 7 of 7 cases passed.

## What this does not fix: the feed's bubble point

**The solved request's reflux, stages and duties are far too low.** The shortcut takes q and the relative volatilities
at the feed's bubble point (decisions 2026-10-29-05 and 2026-12-09-11). The 0.4 mol % of gas pulls that point from
396.5 K down to 312.0 K, 74 K colder than the column's top. The volatility taken there is 3.09, where the column has 2.04
to 2.15:

| | Without gases | With gases |
|---|---|---|
| Feed's bubble point, K | 396.5 | 312.0 |
| q | 1.227 | 0.863 |
| Benzene/toluene volatility used | 2.120 | 3.092 |
| Minimum reflux | 1.115 | 0.628 |
| Equilibrium stages | 25.5 | 18.7 |
| Condenser, kW | 1239 | 703 |

The rigorous column at the shortcut's answer (19 stages, reflux 0.816, 250 kPa) shows both sides. At that reflux its
top is 387.4 K, its condenser 712.5 kW and its reboiler 1821.8 kW, so the new duty is right **for that reflux** (the
condenser within 1.4 %). But it recovers 95.4 % of the benzene, not 99 %. With 26 stages and a reflux of 1.45, about the
gas-free shortcut's answer, it reaches 99.05 % of the benzene and 99.0 % of the toluene, with 1247 kW at the condenser.

With 1.1 times the gas, the request is refused again: the **feed** then has no bubble point at 280 kPa.

This was not in the task, and changing it would also change total-condenser results, so it was not built. What was added
for a partial condenser: where the feed's bubble point is below the top's temperature, the `VOLATILITY_VARIES` warning
(or a note, where that warning does not fire) says so and sends the user to the rigorous column.
Fixed the same day: [2026-12-22-02](2026-12-22-02-shortcut-feed-reference.md).

## What the person must check

- The quoted DWSIM lines at the link above.
- The condenser's energy balance, as an engineer would write it.

## What the maintainer must decide

1. **The duty of a partial condenser.** Recommended: the energy balance, as built, for every mixture. Keeping DWSIM's
   form where a bubble point exists would give a jump between a column with and without gases.
2. **The feed's reference state with dissolved gases** (above). Recommended: a separate task before this shortcut's
   reflux, stages or duties are used for a feed with dissolved gases. One option to examine is q and the
   volatilities from the feed without its non-condensable gases; it would leave feeds without gases unchanged.
3. **The code of the total condenser's refusal.** Kept as `NO_CONVERGENCE`, so nothing that reads it breaks. The rigorous
   column uses `OUT_OF_RANGE` with reason `total_condenser_noncondensables` for the same physics. Recommended: keep.
