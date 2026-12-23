"""
Independent reference for a component above its critical temperature, dilute in an activity-model liquid
(proposal 0033; src/thermo/supercritical.js, src/thermo/enthalpy.js). Writes validation/fixtures/supercritical-dilute.json.

    python validation/python/reference_supercritical_dilute.py

It shares no code with the JavaScript engine:
  - Wilson activity coefficients and excess enthalpy: the open thermo library (Caleb Bell, MIT), thermo.wilson.Wilson,
    with ChemSep's Wilson parameters of water + ethylene oxide read from thermo's own copy of the databank (IPDB
    "ChemSep Wilson"), not from src/data/binaries.json;
  - vapour pressure: the DIPPR 101 records of src/data/components.json (reference_model.psat_kpa), evaluated above the
    critical temperature as the record's equation (the hypothetical-liquid convention: the open DWSIM source evaluates
    its vapour-pressure equation at any T, PropertyPackage.vb, AUX_PVAPi, commit 1abf72d);
  - enthalpies: reference_enthalpy.py (ideal gas from the DIPPR 107 records, water from IAPWS-IF97 via the open
    `iapws` package; liquids on the liquid heat-capacity basis of pull request #34), with the convention above the
    critical temperature written out here: the heat of vaporization 0 (DWSIM, AUX_HVAPi, "If Tr >= 1 Then Return
    0.0#"), so the pure liquid follows the ideal gas, joined at the end of the liquid heat-capacity record:
        h_L,i(T) = h_L,i(T_end) + h_IG,i(T) - [h_IG,i(T_end) - dHvap_i(T_end)],  T >= T_c,i;
  - the flash: Rachford-Rice with K_i = gamma_i(x) P_i^sat / P (ideal-gas vapour), solved by successive substitution.

Cases: CHEPTA-Lab's reduced input R2 (water 90 + ethylene oxide 10 kmol/h, 473.15 K, 3480 kPa, Wilson;
validation/data/lab-requests-064-r2/), and the liquid enthalpy of a dilute solution on both sides of the critical
temperature of ethylene oxide (468.92 K).
"""
import json
import sys
import warnings
from pathlib import Path

import numpy as np
from scipy.integrate import quad
from scipy.optimize import brentq

warnings.filterwarnings("ignore")
sys.path.insert(0, str(Path(__file__).resolve().parent))
from thermo.wilson import Wilson  # noqa: E402
from thermo.interaction_parameters import IPDB  # noqa: E402
from reference_model import COMPONENTS, psat_kpa  # noqa: E402
from reference_enthalpy import h_ig, dhvap, cp_liquid, h_liquid_pure  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "validation" / "fixtures" / "supercritical-dilute.json"
IDS = ["water", "ethylene-oxide"]
T0 = 298.15


def wilson(x, T):
    cas = [COMPONENTS[i]["cas"] for i in IDS]
    a = IPDB.get_ip_asymmetric_matrix(name="ChemSep Wilson", CASs=cas, ip="aij")
    b = IPDB.get_ip_asymmetric_matrix(name="ChemSep Wilson", CASs=cas, ip="bij")
    return Wilson(T=T, xs=list(x), lambda_as=a, lambda_bs=b)


def h_liquid_pure_sc(cid, T):
    """The pure liquid's enthalpy (J/mol), with the hypothetical liquid above the critical temperature."""
    if cid == "water":
        return h_liquid_pure(cid, T, None, 0, 2, COMPONENTS[cid])
    c = COMPONENTS[cid]
    t_end = c["properties"]["liquidHeatCapacity"]["Tmax_K"]
    h_end = -dhvap(cid, T0) + quad(lambda t: cp_liquid(cid, t), T0, t_end, epsabs=1e-9, epsrel=1e-12)[0]
    if T <= t_end:
        return -dhvap(cid, T0) + quad(lambda t: cp_liquid(cid, t), T0, T, epsabs=1e-9, epsrel=1e-12)[0]
    dh = 0.0 if T >= c["Tc_K"] else dhvap(cid, T)
    return h_end + (h_ig(cid, T) - dh) - (h_ig(cid, t_end) - dhvap(cid, t_end))


def liquid_h(x, T):
    return sum(xi * h_liquid_pure_sc(c, T) for c, xi in zip(IDS, x) if xi > 0) + wilson(x, T).HE()


def vapour_h(y, T):
    return sum(yi * h_ig(c, T) for c, yi in zip(IDS, y) if yi > 0)


def flash_tp(z, T, P):
    z = np.asarray(z, float)
    ps = np.array([psat_kpa(COMPONENTS[c], T) for c in IDS])
    x = z.copy()
    for _ in range(500):
        K = np.array(wilson(x, T).gammas()) * ps / P
        f = lambda v: float(np.sum(z * (K - 1) / (1 + v * (K - 1))))
        V = 0.0 if f(0) < 0 else 1.0 if f(1) > 0 else brentq(f, 0.0, 1.0, xtol=1e-15)
        xn = z / (1 + V * (K - 1)); xn /= xn.sum()
        if np.max(np.abs(xn - x)) < 1e-14:
            x = xn
            break
        x = xn
    y = x * K; y /= y.sum()
    return V, x, y


def main():
    z, T, P = [0.9, 0.1], 473.15, 3480.0
    V, x, y = flash_tp(z, T, P)
    hl, hv = liquid_h(x, T), vapour_h(y, T)
    ps = [psat_kpa(COMPONENTS[c], T) for c in IDS]
    g_inf = wilson([1.0, 0.0], T).gammas()[1]
    r2 = {"z": z, "T_K": T, "P_kPa": P, "VF": V, "x": x.tolist(), "y": y.tolist(), "h_liquid_J_mol": hl,
          "h_vapour_J_mol": hv, "h_J_mol": V * hv + (1 - V) * hl, "psat_kPa": ps, "gamma_inf_EO": g_inf,
          "implied_henry_EO_kPa": g_inf * ps[1]}
    liq = [{"x": [0.99, 0.01], "T_K": t, "P_kPa": 3480.0, "h_J_mol": liquid_h([0.99, 0.01], t)} for t in (460.0, 468.0, 470.0, 480.0, 500.0)]
    # named as a cross-check only, never data (docs/DATA_RULES.md section 1): molecular-simulation Henry's law constants
    # of ethylene oxide in water, Huang et al., Ind. Eng. Chem. Res. 51 (2012) 7428, Table 8 (authors' manuscript,
    # https://mb.uni-paderborn.de/fileadmin-mb/tdy/Publikationen/Veroeffentlichungen/EOG.pdf, read 2026-12-09)
    sim = {350.0: 6.9, 400.0: 14.9, 450.0: 23.7, 500.0: 32.1}
    cross = [{"T_K": t, "gamma_inf_psat_MPa": wilson([1.0, 0.0], t).gammas()[1] * psat_kpa(COMPONENTS["ethylene-oxide"], t) / 1000,
              "huang2012_simulation_MPa": h} for t, h in sim.items()]
    out = {"about": "Independent reference for a dilute component above its critical temperature in an activity-model liquid (proposal 0033): validation/python/reference_supercritical_dilute.py.", "r2": r2, "liquid": liq, "crosscheck_simulation_not_data": cross}
    OUT.write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
