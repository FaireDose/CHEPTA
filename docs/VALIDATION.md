# How we know the numbers are right

Every model is checked automatically on each change (`npm test`):

| Check | Result |
|---|---|
| JavaScript engine vs. an independent Python implementation, 446 bubble points in 3 ternaries and 9 binaries | agree to 1e-7 K |
| 10 binary azeotropes at 1 atm vs. handbook values | NRTL within 0.4 K and 0.02 in x; UNIQUAC within 1 K and 0.05 |
| Methanol + acetone + chloroform ternary saddle azeotrope | NRTL 57.1 °C vs. 57.5 °C |
| Acetic acid + ethylene glycol vs. Schmid et al. (2007), P-x at 363.15 K | AAD 1.2 % (NRTL), 0.9 % (UNIQUAC) |
| Water + ethylene glycol vs. T-x-y data at 760 mmHg | AAD 3.0 K (NRTL), 2.6 K (UNIQUAC), within the data scatter |
| Pure-component boiling points at 1 atm | within 0.2 K |
| Steam tables vs. the IAPWS verification tables (IF97, viscosity, thermal conductivity) | all values within 1e-8 relative or to the printed digits |
| Property correlations vs. their sources (CoolProp, ChemSep, NIST WebBook) | within 1 % (thermodynamic) and 3 % (transport); liquid cp and heats of vaporization vs. measured NIST data within about 2 % (worst: ethyl acetate liquid cp, +2.0 %) |
| Peng–Robinson and SRK vs. the `thermo` library and an independent Python implementation | Z, ln φ, bubble and dew points to about 1e-9 |
| Peng–Robinson vs. nitrogen + methane data (Janisch 2007, ThermoML Archive) | average deviation 1.9 % in P |
| Henry constants vs. the IAPWS G7-04 check table | 18 of 18 values reproduced |

On every pull request an **engineering report** compares about 320 results with
independent references (CoolProp, NIST, handbook azeotropes) and posts the table as a
comment, so reviewers judge engineering results, not code.

The source of every parameter is recorded next to it in
[`src/data/`](../src/data) and shown under every diagram; licenses in
[src/data/LICENSES.md](../src/data/LICENSES.md).

## Known limits

The shaded two-liquid region of the diagrams is the spinodal only, so the
real two-liquid region is wider (the flash finds the real one); two liquids
with Peng–Robinson or SRK are calculated in flashes, not on column stages; the UNIQUAC databank set is less accurate than NRTL
for some systems (acetone + chloroform + methanol); no ternary VLE data exist yet to check
water + acetic acid + ethylene glycol; acetic acid and alcohols or glycols slowly
esterify, which the model does not include. Cubic equations of state give poor liquid
densities and underestimate the residual enthalpy of polar vapours (methanol, acetone) by
27–45 %; most pairs have no k_ij yet (treated as 0, with a warning).
Liquid properties are at saturation (pressure effect neglected); acetic acid liquid
enthalpy is not given until association is included.
