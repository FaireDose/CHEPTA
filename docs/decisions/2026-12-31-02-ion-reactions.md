# 2026-12-31-02: Reactors with salts, acids and caustic

Branch `claude/ion-reactions-e7`. Step E7 of [proposal 0035](../../proposals/0035-electrolytes-and-ionic-reactions.md), accepted by the maintainer. It builds on
[the heats](2026-12-30-11-electrolyte-heats.md) and [the crystals](2026-12-30-12-salt-crystals.md) of salts.

## In short

- **The reactors take salts, acids and caustic:** stirred tank, tube, conversion, yield and equilibrium reactor. Result: conversion, heat, pH, density, gas that leaves, crystals that fall out.
- **A neutralisation needs no reaction.** It happens by itself in every unit. A neutralisation tank is a CSTR with a volume and no reaction. Who types one gets that answer.
- **Slow reactions** are written with whole substances or with ions, phase "In water": orders, acid or base catalysis, reversible, K with temperature.
- **A pH can be a target:** how much caustic for pH 7.
- **All results without salts stay the same,** to the last digit (16 examples and 28 reactors without salts compared with `main`; 13 titration curves too).

## Checks

| What | CHEPTA | Compared with |
|---|---|---|
| Second-order reaction, stirred tank and tube | conversion 0.654 and 0.845 for one case | analytic solution: within 1e-7 (tank) and 2e-4 (tube) |
| Three saponifications in a tank and a tube, density included | | Python, solved another way: within 0.02 % |
| Caustic for a pH, 8 cases (HCl, H2SO4, acetic acid, citric acid, CO2; pH 1.5 to 8) | | Python: within 0.3 % of the acid |
| CO2 out of soda ash with HCl, 25 and 50 °C | | Python: 0.002 mol per mol, heat within 0.15 kJ/mol |

**Published values, none used in a fit:**

| Saponification of ethyl acetate in a tube ([Wijayarathne 2014](https://doi.org/10.5281/zenodo.1096288), Table II) | 30 °C | 35 °C | 40 °C | 45 °C |
|---|---|---|---|---|
| Conversion, measured | 0.73 | 0.76 | 0.80 | 0.83 |
| Conversion, CHEPTA | 0.706 | 0.764 | 0.812 | 0.851 |

The rate constant is from another source: International Critical Tables VII (1930), page 130, five temperatures from 9 to 45 °C (0.109 L/(mol s) at 25 °C, 47.1 kJ/mol).

| Heat of neutralisation with NaOH, kJ/mol of acid, 19 °C | HCl | HNO3 | Acetic acid | H2SO4 |
|---|---|---|---|---|
| Measured (Thomsen 1908, Table 11) | 57.7 | 57.2 | 56.1 | 131.3 |
| CHEPTA | 58.2 | 58.0 | 56.6 | 133.2 |

## One zero for the heats

- Molecules start at their formation enthalpy, ions at the NBS table of 1982, an ion of an acid at its acid plus the heat of its dissociation. This is done in one place (`src/reactions/aqueous.js`).
- So a fast reaction has the heat 0 there: it is in the enthalpy of the streams already, and cannot be counted twice.

| Formation in water, kJ/mol | OH- | NH4+ | HSO4- | HCO3- | Acetate |
|---|---|---|---|---|---|
| CHEPTA | -229.8 | -132.0 | -886.9 | -689.3 | -483.3 |
| NBS 1982 (not used for these) | -230.0 | -132.5 | -887.3 | -692.0 | -486.0 |

- **Known error: a dissolved alcohol or ester counts as its pure liquid.** Ethanol gives off 10.6 kJ/mol when it dissolves (NBS), which is missing. At the 1 mol % that the method allows this is about 1 K at most.
  No open heat of dissolving for ethyl acetate was found, so it was not repaired for one side only.

## Volume and density

Each ion has a volume (U.S. Geological Survey, unchanged). Compared with 72 measured densities (International Critical Tables 1928):

| NaCl, KCl, Na2SO4, Na2CO3, CaCl2 | H2SO4, (NH4)2SO4 | HNO3 | HCl | Sodium acetate, 10 to 16 % | NaOH 10 % | NaOH 20 % | NaOH 30 % |
|---|---|---|---|---|---|---|---|
| within 0.2 % | within 0.4 % | up to -0.6 % | up to -1.9 % | -1.8 to -2.9 % | -0.1 to -0.5 % | -1.3 to -2.2 % | -5.2 % |

**Added when both steps were joined (branch `claude/electrolyte-nrtl-e11`):** the reactors work with electrolyte NRTL too, so far stronger solutions reach these volumes. Against measured densities at 20 °C (International Critical Tables 1928, `src/data/strong-solutions.json`):

| HCl 36 % | H2SO4 70 % | HNO3 65 % | NaOH 40 % | NaOH 50 % | KOH 50 % |
|---|---|---|---|---|---|
| -0.1 % | +2.5 % | -3.5 % | -13 % | **-27 %** | **-20 %** |

Above the strength that was compared, the reactor's notes say so, with these numbers for caustic. H2SO4 of 29 % is 1.9 % too heavy with electrolyte NRTL (0.4 % with Pitzer): the two split HSO4- differently. A better volume of strong caustic is left for a later step: the measured table is there.

**Assumed:** organic molecules and their ions take the volume of the pure liquid; crystals take no room; gas takes room only with "Vapour + liquid". The result names what was assumed.

## Two examples

| `examples/neutralisation-ph-co2-glauber.chepta.json` | |
|---|---|
| 10 t/h of 20 % sulfuric acid to pH 7 | 12.7 t/h of 20 % soda ash |
| Gas | 730 kg/h, mostly CO2; the tank at 22.3 °C |
| Cooled to 10 °C, half of the liquor returned | 3.6 t/h of Glauber's salt, 717 kW to remove |

| `examples/saponification-tank-tube.chepta.json` | |
|---|---|
| 5 m³ tank, 30 minutes | 77 % of the ester converted, pH 12.1 |
| Tube, 100 m, 40 °C, 19 minutes | 98 % in total |
| Hydrochloric acid to pH 7 | 53 kg/h of a 4 % solution |

**Time:** a tank 10 to 20 ms, a tube 0.1 to 0.3 s; a tube full of gypsum crystals 3 to 8 s. The examples: 1.4 and 1.1 s.

## Refused, and what to use instead

| Refused | What to do |
|---|---|
| A neutralisation, a dissociation or a crystal written as a reaction | delete it |
| Gibbs reactor with salts | it would count the fast reactions twice: a mixer, or the equilibrium reactor with the slow reactions |
| A reaction with phase liquid or vapour in a unit with salts, and the other way round | the phase "In water", or another method for the unit |
| A salt or acid that forms and is no component | add it (the message names it) |
| More than 1 mol % of ester, alcohol or acid as molecules | dilute: the method does not know them stronger (as before) |
| 98 % H2SO4, or with Pitzer 37 % HCl or 50 % NaOH, as the only feed | several feeds are mixed first; the mixture must be within the method (with electrolyte NRTL the acid and caustic alone work too) |
| Ergun pressure drop | give the pressure drop: here a liquid flows |

## Repaired on the way

- Carbonate with acid was refused even in a mixer when CO2 was a component. Now the gas forms.
- A trace of weak acid beside its salt could stop a flash. Now it is calculated.
- On the Flowsheet screen the buttons for the curves along a tube changed nothing until something else was redrawn.

**500 random feeds** (acids, bases, salts, ester; 10 to 87 °C). The mixer calculated 464 and refused 36.

| Of these 464 | Tank | Tube | Conversion | Yield | Equilibrium |
|---|---|---|---|---|---|
| Refused | 0 | 0 | 7 | 2 | 17 |

These refusals have one of two reasons, and the message says what to add: the acid that forms drives CO2 out and CO2 is no component, or the salt it forms is none. Material closes to 1e-11, energy to 2e-11 of the flow.

## Found, not changed

A tube without salts ignores a given pressure drop ("Given", kPa): only Ergun changes the pressure. The task asked that results without salts stay the same.

## To check, not to decide

The five rate constants (page 130), the four conversions (Table II) and the four heats of Thomsen (pages 95 and 96) against the sources: `validation/data/electrolytes/ion_reactions.json`; the densities: `densities_measured.json`.
**Nothing to decide.**
