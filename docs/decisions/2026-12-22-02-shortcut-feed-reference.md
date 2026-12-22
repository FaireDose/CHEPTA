# 2026-12-22-02: the shortcut column's feed with dissolved light gases

The maintainer decided on 2026-12-22 that the limit left open in
[2026-12-22-01](2026-12-22-01-shortcut-partial-condenser.md) ("What this does not fix") is fixed before 0.7.

## The problem

The shortcut took q and the relative volatilities at the feed's bubble point. A little dissolved gas pulls that point far
below every temperature in the column, so the volatility was too high and the design much too small. The saved request
(benzene + toluene with 0.4 mol % hydrogen and methane, SRK, partial condenser) before and after:

| | Without gases | With gases, before | With gases, now |
|---|---|---|---|
| Temperature for q and the volatilities, K | 396.5 | 312.0 | 396.5 |
| q | 1.227 | 0.863 | 1.222 |
| Benzene/toluene volatility | 2.120 | 3.092 | 2.120 |
| Minimum reflux | 1.115 | 0.628 | 1.109 |
| Equilibrium stages | 25.49 | 18.72 | 25.51 |
| Condenser, kW | 1239.0 | 702.5 | 1240.6 |
| Reboiler, kW | 2359.0 | 1821.5 | 2359.6 |
| **Rigorous column there:** benzene recovery (asked 0.990) | 0.9904 | 0.9541 | 0.9904 |
| toluene recovery (asked 0.9886) | 0.9897 | 0.8798 | 0.9898 |

The rigorous column has one pressure (250 kPa here, without the 30 kPa drop).

## What was built

q and the volatilities are taken at the bubble point of the feed **without its non-condensable gases**
(`feedReference` in `src/units/columns/column.js`; equations and limits in the header of `shortcut.js`).

- **Which components.** Those with a lower critical temperature than the light key, never a key, judged by their K-value at
  infinite dilution at the bubble point of the rest of the feed: kept in the liquid up to K = 5, left out from K = 10 on,
  between the two in part (linear in ln K).
- **Why K and not the critical temperature.** Tried first: left out above T_c, wholly from 1.2 T_c. It failed on two
  mixtures. Carbon dioxide in methanol + water (357 K, 1.17 T_c) stayed in part (14 %), and 2 % of it still pulled the
  reference down to 305 K (recovery 0.949 for 0.975). Propane in benzene + toluene (365 K, just below its T_c of 370 K) has K = 38 and stayed whole. K says how much of
  a component is vapour at the column's own conditions, which is the question.
- **q** is a balance on the whole feed F = C + G (C kept in the liquid, G left out): q F = C (H_V - H_F) / (H_V - H_L*). H_F is the
  feed's own enthalpy, partly vapour or not; H_V the whole feed as saturated vapour; H_L* the C as saturated liquid with
  the G as vapour at the same temperature. All three are the same material. For G = 0 it is the old formula.
- **The gases** keep their volatility in Fenske and Underwood and leave in the distillate.
- **Messages.** A note names the gases, their K and their share of the distillate; `state.feed_reference` holds the same
  (only where a gas was left out). Gases above half of the distillate: a `METHOD_RANGE` warning. The warning of 2026-12-22-01
  about a cold reference stays for light components that are kept (K up to 10), reworded.

## The alternatives

On the saved request, with the same q (from `reference_shortcut_feed_gases.py`):

| Volatilities taken at | Minimum reflux without gases | with gases | Judgement |
|---|---|---|---|
| the feed's bubble point (before) | 1.115 | 0.628 | the problem; no answer at 1.1 times the gas |
| **the bubble point of the feed without its gases** | 1.115 | 1.109 | chosen |
| the feed's own temperature, 353 K (DWSIM) | 0.843 | 0.807 | a subcooled feed gives too high a volatility; changes every column |
| the mean of the column's top and bottom | 1.142 | 1.135 | steady, but changes every column without gases |

**DWSIM** (GPL-3.0, `DWSIM.UnitOperations/UnitOperations/ShortcutColumn.vb`, branch "windows",
https://github.com/DanWBR/dwsim/blob/windows/DWSIM.UnitOperations/UnitOperations/ShortcutColumn.vb, read 2026-12-22):
`K = feed.PropertyPackage.DW_CalcKvalue(z, T, P)` with the feed's T and P; q is the feed's liquid fraction, or for a feed of one
phase `q = 1.0 + (Hbub - H) / (Hdew - Hbub)`. The file does not treat dissolved gases apart. The mean of top and bottom is the
textbook form cited in decision 2026-12-09-11 (Wankat). No open source was found that states a rule for the gases; the
limits 5 and 10 are this project's choice.

## Checks

**The gas sweep** of the saved request. The engine agrees with the independent reference within 1e-6 relative; the
recoveries for 1, 5, 20 and 50 times the gas are those of the reference's own rigorous column.

| Times the gas | Minimum reflux | Stages | Condenser, kW | Reboiler, kW | Top, K | Benzene recovered (rigorous) |
|---|---|---|---|---|---|---|
| 0 | 1.1152 | 25.494 | 1239.0 | 2359.0 | 385.95 | 0.9904 |
| 0.01 | 1.1151 | 25.494 | 1239.0 | 2359.0 | 385.95 | 0.9904 (CHEPTA) |
| 0.1 | 1.1146 | 25.496 | 1239.2 | 2359.1 | 385.93 | 0.9904 (CHEPTA) |
| 0.5 | 1.1120 | 25.503 | 1239.7 | 2359.5 | 385.83 | 0.9904 (CHEPTA) |
| 1 | 1.1090 | 25.511 | 1240.6 | 2359.6 | 385.71 | 0.9904 |
| 1.1 | 1.1084 | 25.513 | 1240.7 | 2359.5 | 385.69 | 0.9904 (CHEPTA) |
| 2 | 1.1030 | 25.528 | 1242.4 | 2358.6 | 385.48 | 0.9904 (CHEPTA) |
| 5 | 1.0856 | 25.576 | 1247.8 | 2355.3 | 384.78 | 0.9905 |
| 20 | 1.0066 | 25.813 | 1273.2 | 2338.0 | 381.51 | 0.9908 |
| 50 | 0.8802 | 26.259 | 1318.3 | 2299.5 | 375.87 | 0.9919 |

Everything is monotonic but the reboiler's duty, which has a flat maximum (0.03 %) near 1 times the gas: from there on the
feed at 353 K is partly vapour. The minimum reflux falls because the distillate grows by the gas; the reflux flow hardly
changes.

**Other mixtures** (light key recovered by CHEPTA's rigorous column at the shortcut's stages and reflux):

| Mixture | Minimum reflux before | now | Recovered before | now | without the light component |
|---|---|---|---|---|---|
| methanol + water, 2 % CO2, PR + gE (MHV1) | 0.268 | 0.578 | 0.910 | 0.976 | 0.975 |
| benzene + toluene, 3 % propane, PR | 0.987 | 1.207 | 0.946 | 0.976 | 0.976 |
| benzene + toluene, 3 % n-butane, PR | 1.106 | 1.186 | 0.968 | 0.976 | 0.976 |
| benzene + toluene, 3 % n-pentane (K = 6.4, kept in part), PR | 1.136 | 1.154 | 0.972 | 0.974 | 0.976 |
| demethaniser, methane + ethane at 1000 kPa, 1 % hydrogen, PR | refused | 0.0111 | – | 0.981 | 0.981 |

The recoveries asked are 0.99 (methanol) and 0.98; the shortcut without gases also falls a little short there.

- **No gas, no change:** seven mixtures with total and partial condensers (SRK, PR, NRTL, ideal; one a demethaniser, one with
  benzene as a light non-key) give byte-identical results to commit f070aee.
- **Total condenser with gas** (it solves only for little gas; above that it is refused as before). At 0.1 times the saved
  request's gas: minimum reflux 1.0883 to 1.1146, stages 25.12 to 25.50, condenser 2126 to 2156 kW, reboiler 2366 to 2396 kW.
  At 0.3 times: 1.0288 to 1.1133, 24.28 to 25.50, 2210 to 2314 kW, 2385 to 2489 kW.
- **No jump:** 5 % n-pentane in benzene + toluene, its K moved from above 10 to below 5 by the pressure (16 to 640 kPa, steps of 5 %): the minimum reflux
  has no step (at most 1.6 % per step of pressure; without pentane 1.5 %).
- **Independent:** `validation/python/reference_shortcut_feed_gases.py`, 15 cases, no code shared with the engine.
- `test/columns-shortcut-feed-gases.test.js` holds these.
- `npm test`: 2095 passed, 0 failed, 12 skipped, 1 known TODO. `npm run replay` on commit 6d5dd34: 7 of 7 cases passed.

**Expected values changed**, because they held the known wrong design of 2026-12-22-01: the "gases" case of
`validation/fixtures/shortcut-partial-condenser.json` (its script now takes the new reference state), and in
`test/columns-shortcut-partial.test.js` the cold-feed warning and the assertion that the rigorous column recovers less than
97 %. The request itself and the "no-gases" case (to round-off) are unchanged.

## Limits

- **Much gas.** At the shortcut's stages and reflux the rigorous column recovers as much as without gas or more: checked to
  49 mol % methane (benzene 0.993) and 67 mol % propane (0.992) in the distillate. The design is then on the large side,
  never too small, so it warns above half and does not refuse.
- **Light non-keys with K up to 5** still pull the reference down as before (10 % ethane in propane + n-butane at 1500 kPa:
  propane recovered 0.954 against 0.968 without ethane). Leaving them out would change columns without gases.
- **CHEPTA's rigorous column does not converge** for the saved request from 5 times the gas (partial condenser), nor for
  benzene + toluene with 3 kmol/h or more of methane only. The reference's rigorous column does. Outside this task; reported.
  Fixed since by [2026-12-22-03](2026-12-22-03-rigorous-column-more-gas.md).

## What the person must check

- The quoted DWSIM lines at the link above.
- The balance for q, as an engineer would write it.

## What the maintainer must decide

1. **Judging a gas by its K-value (5 to 10) and not by its critical temperature.** Recommended: K. It also corrects light
   ends that are not gases in the strict sense (propane, n-butane in benzene + toluene), so those columns change.
2. **A warning, not a refusal, above half gas in the distillate.** Recommended: the warning, since the design errs on the
   large side.
3. **The rigorous column's failures with much light gas** (above). Recommended: a separate task.
