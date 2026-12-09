# 0033: A component above its critical temperature, dilute in an activity-model liquid

- **Status:** Accepted (the maintainer, 2026-12-09: option (b), bounds 0.05 and 1.2 T_c, no predicted Henry records; the
  195 °C cap lifted); built (#296); docs/decisions/2026-12-09-02-r2-dilute-supercritical.md
- **Author(s):** an engine worker (Claude Code), for CHEPTA-Lab's request R2 (turn 2 of the 0.6.4 → 0.7 plan)
- **Discussion:** through the coordinator
- **Roadmap item:** methods; CHEPTA-Lab's ethylene glycol plant (Shehata et al., Sci. Rep. 14, 28375, 2024)

## Problem

An activity model (ideal, NRTL, UNIQUAC, Wilson) describes a liquid by each component's activity coefficient and
vapour pressure, and its enthalpy by each pure liquid's heat of vaporization. Above a component's critical temperature
T_c neither the vapour pressure nor the heat of vaporization has a physical value, so CHEPTA 0.6.4 refuses any liquid
that holds such a component, however little of it there is. Where it is refused:

1. **Lab's reduced input R2** (`validation/data/lab-requests-064-r2/r2-eo-water-200C.request.json`): water 90 +
   ethylene oxide (EO, T_c 468.92 K) 10 kmol/h at 473.15 K and 3480 kPa, Wilson. 0.6.4: `OUT_OF_RANGE` "Ethylene oxide:
   no heat of vaporization at 473.15 K, at or above its critical temperature (468.92 K)". Lab's own heater E100 at
   200 °C (`a03`) and reactor at 199 °C (`a05`) are refused the same way. Lab caps those blocks at 195 °C (the
   maintainer, 2026-11-27, item f).
2. **The MEG column's bubble-point start** in Lab's plant (`p04`, 469.03 K). Found here: the column feed (the
   dehydration column's bottoms) carries 1.29e-11 kmol/h of EO, and the start fails as soon as a stage's bubble
   temperature passes 468.92 K. It fails the same way **with no EO at all**: the column keeps every component's flow at
   least 1e-30 of the feed (`src/units/columns/engine.js`), so a component that is merely listed is in every stage's
   liquid. Reproduced alone in `megcol-side1116-eo-trace.request.json` (side draw 1116 instead of 1107.99 kmol/h, so
   that the bottom stage passes 468.92 K): on 0.6.4 the start fails at 473.87 K and both continuations stop (90 % and
   33 % of the way, 400 s).

One correction to the request: R2 is not "far below its bubble pressure". With the continued vapour pressure of EO
(7756 kPa at 473.15 K) and Wilson's activity coefficient (6.72 at infinite dilution), the feed's bubble pressure is
5086 kPa, above 3480 kPa: 10.4 % of it is vapour, and the liquid holds 0.045 EO. With Huang et al.'s simulated Henry
constant (below, a cross-check only) the bubble pressure would be 4158 kPa: still two phases.

What is already decided (docs/decisions/2026-12-02-04-teg-eo-water.md, section 3(b)): **no open data** for EO dissolved
in water at 199-203 °C. Huang, Merker, Heilig, Hasse, Vrabec, Ind. Eng. Chem. Res. 51 (2012) 7428, Table 8 (authors'
manuscript, https://mb.uni-paderborn.de/fileadmin-mb/tdy/Publikationen/Veroeffentlichungen/EOG.pdf, read again
2026-12-09) gives Henry's law constants of EO in water from **molecular simulation**: 6.9, 14.9, 23.7 and 32.1 MPa at
350, 400, 450 and 500 K. The authors write (p. 13) that "no experimental data were found in the literature". Simulation
results are not data (DATA_RULES section 1). This proposal does not reopen that.

## The mechanisms compared

| | (a) Henry's law with a constant | (b) the hypothetical liquid (recommended) | (c) keep the refusal |
|---|---|---|---|
| What it does | f_EO = H_EO,water(T) x_EO, water by Raoult's law (proposal 0017's form) | f_EO = x_EO γ_EO P_sat,EO(T), the vapour-pressure record continued above T_c; the liquid's heat of vaporization 0 at and above T_c | refuses, with a clearer message and the 195 °C substitute |
| The record it needs | a Henry's law constant of EO in water at 470-480 K: **none is open** | none new: the pure records and the pair CHEPTA has | none |
| R2 (473.15 K, 3480 kPa) | with H = γ∞ P_sat (52.1 MPa) as an "estimated" record: VF 0.116, x_EO 0.038; with Huang's simulated 27.6 MPa (interpolated; **not allowed**): VF 0.051, x_EO 0.074 | **ok**: VF 0.1040, liquid x_EO 0.0452, vapour y_EO 0.572 (the independent reference agrees to 1e-9), with a warning | refused |
| MEG column start | **still refused**: the column's liquid is glycol, not water, and proposal 0017 has no Henry record in a mixed or glycol solvent (it refuses one) | **ok**: the reduced column converges (bubble-point start, Newton in 3 iterations, bottoms 473.95 K) | refused, also with EO at zero flow; Lab's only way out is a column without EO in its component list, which a single flowsheet cannot do |
| Lab's E100 (200 °C), RX (199 °C) | E100 as R2; RX's liquid holds 0.0155 EO in water + glycol: proposal 0017 applies only where water is the only solvent | **ok** (liquid x_EO 0.0446 and 0.0155) | refused; 195 °C stays |
| Data rules | the record would be "estimated": either γ∞ × the continued P_sat (which is (b) at infinite dilution, under another name), or Modified UNIFAC 2.0's γ∞ × the same P_sat. DATA_RULES has no rule for a predicted mixture record other than the estimated pair of decision 2026-11-13-05; simulation values are excluded (section 1). **The maintainer's call**; this proposal does not recommend it | no new number: it continues records that exist, as the lenient range mode already does below T_c, and says so in a warning. Not data | nothing |

### (a) Henry's law with a Henry-constant record

What EO would need: a record `{gas: "ethylene-oxide", solvent: "water", equation, Tmin_K, Tmax_K, source}` in
`src/data/henry.json`, from an open measurement (none: the ThermoML Archive has no EO + water record; Coles and Popper
1950, doi 10.1021/ie50487a046, has no free copy; searched on 2026-12-02 and named in that decision). The "estimated"
route would be H = γ∞ × P_sat, with γ∞ from ChemSep's Wilson set or from Modified UNIFAC 2.0 and P_sat continued above
T_c. That is mechanism (b) at infinite dilution, relabelled as a record, with γ* = 1 at all compositions. It adds a
record that is not data and does not help the column (the solvent there is glycol). Whether DATA_RULES allows a
"predicted" Henry record is the maintainer's decision; I recommend not to.

### (b) The hypothetical-liquid convention, dilute and named (recommended)

As other simulators with open documentation do (METHOD_SELECTION, "When in doubt"), each read on 2026-12-09:

- **DWSIM** (source, GPL-3.0, commit 1abf72d, https://github.com/DanWBR/dwsim):
  - `DWSIM.Thermodynamics/PropertyPackages/ActivityCoefficientBase.vb`, `DW_CalcFugCoeff`: for T_r ≥ 1.02, "If
    UseHenryConstants And HasHenryConstants(...) Then ... lnfug(i) = Log(hc / P) Else lnfug(i) = Log(AUX_PVAPi(i, T) /
    (P))". That is Henry's constant where it has one, else the vapour-pressure equation evaluated above T_c. In the
    second branch the activity coefficient is left out (γ = 1). Between 0.98 and 1.02 T_c the two are interpolated,
    with `AUX_KHenry` at 1.02 T_c. Without a constant for the compound, `AUX_KHenry` (`PropertyPackage.vb`) falls back
    to nitrogen's ("Dim KHCP As Double = 0.0000064 'nitrogen [mol/m3/Pa]").
  - `PropertyPackage.vb`, `AUX_HVAPi`: "If Tr >= 1 Then Return 0.0#", so the heat of vaporization is 0 above T_c.
  - `ActivityCoefficientBase.vb`, `DW_CalcEnthalpy`: the liquid is "H = Me.RET_Hid(298.15, T, Vx) + ... + Hex -
    Me.RET_HVAPM(...)" (mode "Excess"). Above T_c the component's liquid enthalpy is its ideal-gas enthalpy.
  - `PropertyPackage.vb`, `AUX_PVAPi`: the record's equation (`CalcCSTDepProp`) at any T, without a check against T_c.
  - `PropertyPackage.vb`: `Public Property UseHenryConstants As Boolean = True`.
  - DWSIM sets no dilute limit and no upper temperature.
- **The thermo library** (Caleb Bell, MIT, version 0.6.1 run in this session), `thermo.phases.GibbsExcessLiquid`
  docstring: "Note that above the critical point, there is no definition for what vapor pressure is ... extrapolation
  in the supercritical and very low temperature region is critical to ensure the equations will still converge.
  Extrapolation is controlled by the `extrapolation` setting on the VaporPressure objects ... Common choices include
  'DIPPR101_ABC', 'AntoineAB'". It also offers `henry_components`, "whether each component follows Henry's law instead
  of Raoult's law".
- **The ChemSep Book** (2nd ed., 2006, public domain, http://www.chemsep.org/downloads/docs/book2.pdf):
  - section 10.1.1, pp. 127-129: the gamma-phi and DECHEMA K-values γ_i P_i*/P have no supercritical rule. "For
    supercritical extractors an alternative is to use cubic equation of states".
  - section 10.1.7, p. 138: the liquid's reference enthalpy is -ΔH_vap(T), from the record or Pitzer's form
    RT_c(7.08(1 - T_r)^0.354 + ...), which is 0 at T_c.
  - section 10.2.1, p. 146: "Pure component liquid densities are computed from the Peng-Robinson EOS for temperatures
    above a components critical temperature".

**CHEPTA's form (built on the branch).** f_i = x_i γ_i P_sat,i(T), where P_sat,i is the record's DIPPR 101 equation
continued above T_c, as CHEPTA's lenient mode already continues it (decision 2026-11-13). Unlike DWSIM, the activity
coefficient is kept: the pair CHEPTA has (ChemSep's Wilson set for EO + water) is the only information about EO in
water, and γ∞ P_sat is then the Henry's law constant the model implies. The liquid enthalpy of i above T_c is
h_IG,i(T), joined at the end of its liquid heat-capacity record. The heat of vaporization is 0 there; the DIPPR 106
record reaches 0 at T_c, so the enthalpy is continuous (a 2 mK step at T_c moves h by 1.7 J/mol for x_EO = 0.01).
Unlike DWSIM, the convention is bounded, and each liquid that uses it carries a warning that names it:

> Ethylene oxide (critical temperature 468.92 K) is above its critical temperature at 473.15 K: it is dissolved in the
> Wilson liquid as a hypothetical liquid (proposal 0033): its vapour-pressure curve continued above the critical
> temperature, its heat of vaporization 0 there, with its Wilson activity coefficient. This is a convention for a dilute
> gas (here 0.0452 in mole fraction, the limit 0.05; up to 1.2 T_c), not data: no open measurement checks it. The
> Henry's law constant it implies, gamma at infinite dilution times the continued vapour pressure: Ethylene oxide about
> 52.1 MPa.

### (c) Keep the refusal

Clearer message, and Lab keeps 195 °C. The column start stays blocked even with EO at zero flow, so the plant cannot
close. This could be fixed apart from (b) by leaving components below 1e-20 out of the stage enthalpies, but a real
trace (1.29e-11 kmol/h) would still be refused.

## Operating envelope (option b)

| Bound | Value proposed | Basis |
|---|---|---|
| Model | an activity model (ideal, NRTL, UNIQUAC, Wilson) with an **ideal-gas vapour** | a cubic vapour (γ-φ with PR or SRK) needs the saturated vapour's fugacity coefficient and Poynting term, which do not exist above T_c: refused as before ("no saturated vapour"), and the message now names this proposal |
| Temperature | T_c,i ≤ T ≤ **1.2 T_c,i** for each supercritical component; every other component of the liquid is below its own T_c (or it is itself supercritical and counted in the dilute sum) | ethane + water, the one gas with an open Henry's law constant (IAPWS G7-04) and an activity-model pair with water (estimated from Modified UNIFAC 2.0). The ratio γ∞ P_sat / H, relative to its value at T_c: 2.02 at 0.9 T_c and 1.33 at 0.95 T_c (below T_c, where nothing is continued); 0.79-1.00 from T_c to 1.2 T_c; 1.14 at 1.3, 1.80 at 1.4, 2.67 at 1.47 T_c (Wilson; NRTL 0.83-1.00, 1.28, 2.05, 3.07). Up to 1.2 T_c the continued curve adds no more drift than the model already has below T_c; beyond about 1.3 T_c it does. The level (0.136 of H at T_c) is the estimated pair's error, not the convention's |
| Composition | the supercritical components together **≤ 0.05** in mole fraction of the liquid | a gas dissolved in a subcritical solvent, where Henry's law's dilute form holds. R2's liquid holds 0.0452, Lab's E100 liquid 0.0446, the reactor 0.0155, the column 1e-30-1e-12. A round number, not fitted: **the maintainer's call** (0.10 would also cover a liquid of 0.074 EO, what Huang's simulated constant would give for R2) |
| Pressure | any pressure at which the activity model runs | above 10 bar the method advisor's note stays (METHOD_SELECTION rule 4); R2 runs at 3480 kPa with that note |
| Range mode | lenient only | the strict range mode refuses every continued record, and this one with it |
| Henry components | unchanged | a gas with an open Henry's law constant in water (proposal 0017) keeps that constant; the convention applies only to components without one |

**Outside the envelope, the refusal** (`OUT_OF_RANGE`, with the remedy "Use Peng-Robinson or SRK (with the gE rule MHV1
for a polar liquid), or keep the liquid below the critical temperature"):

- R2 at 8000 kPa (all liquid, x_EO 0.1): "Ethylene oxide (critical temperature 468.92 K) is above its critical
  temperature at 473.15 K, and the liquid holds 0.1000 of it in mole fraction, more than the dilute limit 0.05 of the
  hypothetical-liquid convention (proposal 0033) ...";
- 570 K: "Ethylene oxide: at 570.00 K, more than 1.2 times its critical temperature (562.70 K), so the Wilson liquid
  cannot hold it ...";
- the strict mode: "... the strict range mode refuses every continued record".

A known edge: the limit applies only at and above T_c. Lab's reactor feed at 468.15 K (0.77 K below T_c) has a liquid
with 0.0545 EO and runs. The same liquid 1 K hotter would be refused. A hard limit has such a step; the message names
it.

**Success signal.** R2 returns `ok` with the warning, and agrees with the independent reference
(`validation/python/reference_supercritical_dilute.py`: thermo's Wilson with thermo's own copy of ChemSep's
parameters, IAPWS-IF97 for water) to 1e-8 in VF and composition and 0.5 J/mol in enthalpy. The reduced MEG column
converges from its bubble-point start. Lab's plant then closes without the 195 °C cap, or fails for another, named
reason (R3, the side-draw search, is separate).

**What no test can show.** There is no open data for EO in water above 469 K. The only number to compare with is
Huang et al.'s simulation. The convention's implied constant agrees with it at 400 K (15.5 against 14.9 MPa, where
nothing is continued) and is 1.6 times it at 450 K and 2.4 times at 500 K. Named as a cross-check, not data. The EO in
R2's vapour could be off by a factor of up to about 2 (VF 0.104 with the convention, 0.051 with the simulated
constant).

## Engineering basis

- Henry's law and the hypothetical-liquid reference: f_i = x_i γ_i f_i° with f_i° = P_sat,i(T) continued above T_c, so
  that lim x→0 γ_i f_i° is Henry's constant (the unsymmetric convention; as proposal 0017 and its sources).
- The liquid enthalpy on the liquid heat-capacity basis (pull request #34; `src/thermo/enthalpy.js`), above T_c with
  ΔH_vap = 0: DWSIM's `AUX_HVAPi` and the DIPPR 106 form, which is 0 at T_c.
- Validation: the independent Python reference above (R2's flash, the liquid enthalpies at 460-500 K across T_c); the
  ethane + water check against IAPWS G7-04 (open data of an analogous system); the reduced column; Lab's E100 and RX
  inputs (run here, not added as tests).

## Effect on existing work

- A liquid with a dilute component above its T_c is no longer refused in the lenient mode; it gets a warning. Nothing
  below T_c changes, and a Henry component does not change.
- One existing assertion changes its text, not its outcome: `test/enthalpy.test.js` (an ethanol + water liquid at 520 K
  with x 0.5 is still refused, now by the dilute limit).
- The public interface does not change. `src/thermo/supercritical.js` exports `DILUTE_X_MAX` and
  `TR_MAX_SUPERCRITICAL`.

## Alternatives considered

(a) and (c) above. Also: DWSIM's γ = 1 above T_c, which drops the only information about EO in water there and jumps at
T_c, so it is not taken. A cubic equation with MHV1 for the whole plant has no EO + water set (no open data; decision
2026-12-02-04), so it is not available.

## Steps

1. (This pull request) The convention, its envelope and warning, the tests and the reference. To be accepted or
   declined with the two numbers (0.05, 1.2 T_c).
2. If accepted: Lab retries R2, E100, RX and the plant without the 195 °C cap on the merged commit.
3. Later, if open data of EO in water at 470-480 K appear (a free copy of Coles and Popper 1950, or a new measurement):
   a Henry record (mechanism a), which then replaces the convention for that pair.
