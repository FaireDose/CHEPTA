"""Reactions in water with ions, calculated a second time and in another way than src/units/ion-reactors.js: the independent reference of
proposal 0035, step E7.

    python validation/python/reference_ion_reactions.py            # solve the cases and print them
    python validation/python/reference_ion_reactions.py --write    # and write validation/fixtures/ion_reactions.json (test/ion-reactions.test.js)

Method: amounts of ions followed directly (the JavaScript follows whole substances); the ions from reference_ph.py and reference_pitzer.py; densities from
the curves of src/data/solution-properties.json, read again here, with water from CoolProp; the tube with scipy's Radau method, the tank and the equilibrium with Brent's method; gas from reference_flash.py;
heats from reference_electrolyte_heats.py. Units: K, kPa, mol, m3, s.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from CoolProp.CoolProp import PropsSI
from scipy.integrate import solve_ivp
from scipy.optimize import brentq

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reference_electrolyte_heats import enthalpy, standard              # noqa: E402
from reference_flash import MODEL, flash_tp                             # noqa: E402
from reference_ph import Z, solve, species_of                           # noqa: E402
from reference_pitzer import MW, R                                      # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DATA = json.loads((ROOT / "validation/data/electrolytes/ion_reactions.json").read_text())
CURVES = json.loads((ROOT / "src/data/solution-properties.json").read_text())["salts"]
COMP = json.loads((ROOT / "src/data/components.json").read_text())["components"]


def liquid_volume(c, T=298.15):
    """cm3/mol of the pure liquid, equation DIPPR 105"""
    k = COMP[c]["properties"]["liquidDensity"]["coefficients"]
    return 1000 * COMP[c]["MW"] / (k["A"] / k["B"] ** (1 + (1 - T / k["C"]) ** k["D"]))


MASS = {"Na+": 22.98977, "Cl-": 35.453, "OH-": 17.00734, "CH3COO-": 59.04402, "ethyl-acetate": COMP["ethyl-acetate"]["MW"], "ethanol": COMP["ethanol"]["MW"]}
OTHER = {s: liquid_volume(s) for s in ("ethyl-acetate", "ethanol")}


def volume(kg, n, T):
    """m3 of a solution of n mol of each species in kg of water: water and each dissolved salt (Na+ is the only positive ion) take a volume that hangs on the strength;
    ethyl acetate and ethanol that of their liquids at 25 C"""
    salts = {a: v * (MASS["Na+"] + MASS[a]) / 1000 for a, v in n.items() if a in ("Cl-", "OH-", "CH3COO-") and v > 0}
    total = kg + sum(salts.values()) + sum(n.get(s, 0) * MASS[s] / 1000 for s in OTHER)
    root, x, litres = math.sqrt(1 - kg / total), (T - 298.15) / 75, 0
    for a, m in salts.items():
        litres += m * sum(c * root ** i * x ** j for j, row in enumerate(CURVES["Na+|" + a]["rho"]["c"]) for i, c in enumerate(row))
    return kg / PropsSI("D", "T", T, "P", max(101325, PropsSI("P", "T", T, "Q", 0, "Water")), "Water") + litres / 1000 + 1e-6 * sum(n.get(s, 0) * v for s, v in OTHER.items())


def rate_constant():
    """Arrhenius line through the rate constants of the International Critical Tables, m3/(mol s)"""
    x, y = np.array([[1 / (t + 273.15), math.log(k / 60000)] for t, k in DATA["rate_constant"]["rows"]]).T
    b, a = np.polyfit(x, y, 1)
    return {"k0": math.exp(a), "Ea_J_mol": -b * R}


ARR = rate_constant()
k = lambda T: ARR["k0"] * math.exp(-ARR["Ea_J_mol"] / R / T)


def after(f, x):
    """Species after x mol/s of saponification of the feed f (mol/s)"""
    return {"Na+": f["NaOH"] + f.get("NaCl", 0), "Cl-": f.get("NaCl", 0), "OH-": f["NaOH"] - x, "CH3COO-": x, "ethyl-acetate": f["ethyl-acetate"] - x, "ethanol": x}


def rate(f, x, T):
    n = after(f, x)
    V = volume(f["H2O"] * MW, n, T)
    return k(T) * n["OH-"] * n["ethyl-acetate"] / V ** 2, V


def tank(f, V, T):
    top = min(f["NaOH"], f["ethyl-acetate"])
    return brentq(lambda x: x - V * rate(f, x, T)[0], 0, top, xtol=1e-16)


def tube(f, V, T):
    s = solve_ivp(lambda v, y: [rate(f, y[0], T)[0]], (0, V), [0.0], method="Radau", rtol=1e-11, atol=1e-16)
    return s.y[0, -1]


def caustic_for(acid, ph, T=298.15):
    """mol of NaOH per kg of the water put in that gives this pH"""
    return brentq(lambda b: solve(MODEL, species_of([*acid, ("NaOH", b)]), T)[2] - ph, 1e-9, 3, xtol=1e-14)


def esterification(n, lnK, T):
    """ethyl acetate + water = acetic acid + ethanol with K = prod of activities; n: mol of each beside 1/MW mol of water; the extent"""
    def g(x):
        w = 1 / MW - x
        kg = w * MW
        m, left, _, lg, law = solve(MODEL, species_of([("acetic acid", (n["acetic-acid"] + x) / kg), ("HCl", n["HCl"] / kg)]), T)
        q = kg * left   # the molecules without ions stand beside the ions as in an ideal dilute solution
        ea, et = (n["ethyl-acetate"] - x) / q, x / q
        return math.log(m["CH3COOH"]) + lg.get("CH3COOH", 0) + math.log(et) - math.log(ea) - (law - MW * (ea + et)) - lnK
    return brentq(g, 1e-9, n["ethyl-acetate"] - 1e-9, xtol=1e-14)


def soda_and_acid(T=298.15, P=101.325):
    """1 mol soda ash and 2 mol HCl, each in 1 kg of water, meet at T: gas and heat (kJ taken away)"""
    w = 1 / MW
    n = {"H2O": 2 * w + 1, "NaCl": 2, "CO2": 1}
    l, v = flash_tp(n, T, P)
    before = enthalpy({"H2O": w, "Na2CO3": 1}, T) + enthalpy({"H2O": w, "HCl": 2}, T)
    ps = PropsSI("P", "T", T, "Q", 0, "Water")
    steam = standard("H2O", T) + (PropsSI("HMOLAR", "T", T, "P", ps * 0.01, "Water") - PropsSI("HMOLAR", "T", T, "Q", 0, "Water"))   # thin steam: an ideal gas
    gas = PropsSI("HMOLAR", "T", T, "D", 1e-6, "CO2") - PropsSI("HMOLAR", "T", 298.15, "D", 1e-6, "CO2")
    return {"T_K": T, "P_kPa": P, "vapour": v, "heat_kJ": (enthalpy(l, T) + v["H2O"] * steam + v["CO2"] * gas - before) / 1000}


def main():
    doc = {"about": "Reactors with ions, made by validation/python/reference_ion_reactions.py. Feeds in mol/s, volumes in m3; pH: mol NaOH per kg of water; equilibrium: mol beside 1 kg of water.", "arrhenius": ARR}
    w = 1 / MW
    feeds = [({"H2O": 0.99 * w, "NaOH": 0.05, "ethyl-acetate": 0.05}, 1.0, 298.15), ({"H2O": 0.95 * w, "NaOH": 0.3, "ethyl-acetate": 0.2}, 0.02, 313.15),
             ({"H2O": 0.95 * w, "NaOH": 0.1, "ethyl-acetate": 0.25, "NaCl": 1.5}, 0.1, 303.15)]
    doc["reactors"] = []
    for f, V, T in feeds:
        n0 = after(f, 0)
        doc["reactors"].append({"feed": f, "V_m3": V, "T_K": T, "density_kg_m3": (f["H2O"] * MW + f["NaOH"] * 0.03999711 + f["ethyl-acetate"] * COMP["ethyl-acetate"]["MW"] / 1000 + f.get("NaCl", 0) * 0.0584428) / volume(f["H2O"] * MW, n0, T),
                                "tank": tank(f, V, T), "tube": float(tube(f, V, T))})
        print(doc["reactors"][-1])
    acids = [("HCl", 0.5, 7), ("HCl", 0.5, 2), ("acetic acid", 0.3, 7), ("acetic acid", 0.3, 4.75), ("H2SO4", 0.2, 7), ("H2SO4", 0.2, 1.5), ("CO2", 0.02, 8), ("citric acid", 0.1, 5)]
    doc["pH"] = [{"acid": a, "mol_kg": m, "pH": ph, "NaOH": caustic_for([(a, m)], ph)} for a, m, ph in acids]
    for c in doc["pH"]:
        print(c)
    doc["equilibrium"] = []
    for n, lnK, T in [({"ethyl-acetate": 0.2, "acetic-acid": 0, "HCl": 0.1}, 1.0, 298.15), ({"ethyl-acetate": 0.15, "acetic-acid": 0.1, "HCl": 1.0}, -1.5, 330.0)]:
        doc["equilibrium"].append({"feed": n, "lnK": lnK, "T_K": T, "extent": esterification(n, lnK, T)})
        print(doc["equilibrium"][-1])
    doc["soda_and_acid"] = [soda_and_acid(), soda_and_acid(323.15)]
    print(doc["soda_and_acid"])
    if "--write" in sys.argv:
        (ROOT / "validation/fixtures/ion_reactions.json").write_text(json.dumps(doc, indent=1) + "\n")


if __name__ == "__main__":
    main()
