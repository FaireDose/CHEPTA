"""Heats of salt solutions a second time and by another way than src/thermo/electrolyte: the independent reference of proposal 0035, step E5.

    python validation/python/reference_electrolyte_heats.py            # solve the cases and print them
    python validation/python/reference_electrolyte_heats.py --write    # and write validation/fixtures/ion_heats.json (test/electrolyte-heats.test.js)

The JavaScript differentiates the activities at equilibrium by temperature (exactly) and never looks at the single species. Here the enthalpy is added
up species by species, as a chemist would: moles of each ion times its standard enthalpy (heat capacities integrated numerically, reactions with the
numerical slope of ln K), plus the excess enthalpy at frozen composition from numerical differences of reference_pitzer.py. The ions come from
reference_ph.py; water from CoolProp (IAPWS-95). Units: K, kJ, mol per kg of water.
"""
import json
import math
import sys
from functools import lru_cache
from pathlib import Path

from CoolProp.CoolProp import PropsSI
from scipy.integrate import quad
from scipy.optimize import brentq

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reference_flash import MODEL, ln_k   # noqa: E402
from reference_ph import IONS, solve, species_of   # noqa: E402
from reference_pitzer import MW, R, T0   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
REACTIONS = {r["id"]: r for r in IONS["reactions"]}
L10 = math.log(10)


def ln_K(r, T):
    eq = r.get("log10K") or r.get("with_pitzer", {}).get("log10K")
    if eq:
        a, b, c, d, e, f = (list(eq) + [0] * 6)[:6]
        return L10 * (a + b * T + c / T + d * math.log10(T) + e / T**2 + f * T * T)
    return -r["pK"] * L10 - r["dH_J_mol"] / R * (1 / T - 1 / T0) + r["dCp_J_molK"] / R * (T0 / T - 1 + math.log(T / T0))


def heat_of(r, T, h=0.05):
    return R * T * T * (ln_K(r, T + h) - ln_K(r, T - h)) / (2 * h)


@lru_cache(None)
def standard(s, T):
    """J/mol; the zero of water is free here, because only heats of mixing are compared"""
    if s == "H2O":
        return (PropsSI("H", "T", T, "P", 101325 if T < 373 else 2e6, "Water") - PropsSI("H", "T", T0, "P", 101325, "Water")) * MW
    if s == "H+":
        return 0.0
    q = IONS["heat"]["ions"].get(s)
    if q:
        c, b, d = q["Cp"]
        return q["h0_J_mol"] + quad(lambda t: c + b * (1 / (t - 228)**2 - 1 / (T0 - 228)**2) + d * (1 / (600 - t) - 1 / (600 - T0)), T0, T)[0]
    if s == "CO2":   # from the gas, whose heat capacity CoolProp has
        gas = (PropsSI("HMOLAR", "T", T, "D", 1e-6, "CO2") - PropsSI("HMOLAR", "T", T0, "D", 1e-6, "CO2"))
        return gas - R * T * T * (ln_k("CO2", T + 0.05) - ln_k("CO2", T - 0.05)) / 0.1
    if s == "SO2":
        gas = (PropsSI("HMOLAR", "T", T, "D", 1e-6, "SulfurDioxide") - PropsSI("HMOLAR", "T", T0, "D", 1e-6, "SulfurDioxide"))
        return gas - R * T * T * (ln_k("SO2", T + 0.05) - ln_k("SO2", T - 0.05)) / 0.1
    way = {"HSO3-": ("sulfite-1", 1), "SO3-2": ("sulfite-2", 1), "OH-": ("water", 1), "HSO4-": ("sulfate-2", -1), "HCO3-": ("carbonate-1", 1), "CO3-2": ("carbonate-2", 1)}[s]
    r = REACTIONS[way[0]]
    return way[1] * (heat_of(r, T) - sum(nu * standard(k, T) for k, nu in r["stoichiometry"].items() if k != s))


def enthalpy(n, T):
    """J of a solution of n mol of each substance in n['H2O'] mol of water"""
    kg = n["H2O"] * MW
    m, w, _, _, _ = solve(MODEL, species_of([(k, v / kg) for k, v in n.items() if k != "H2O" and v > 0]), T)
    m = {k: v for k, v in m.items() if v > 0}
    h = 0.1
    a, b = MODEL.solve(m, T + h), MODEL.solve(m, T - h)
    excess = -R * T * T * (sum(v * (a[0][k] - b[0][k]) for k, v in m.items()) + (a[2] - b[2]) / MW) / (2 * h)
    return kg * w * (sum(v * standard(k, T) for k, v in m.items()) + standard("H2O", T) / MW + excess)


def mixed(cases):
    n = {}
    for c, _ in cases:
        for k, v in c.items():
            n[k] = n.get(k, 0) + v
    return n


W = 1 / MW
CASES = [   # name, [(mol of each, K), ...]
    ("sulfuric acid 4 mol/kg diluted", [({"H2O": W, "H2SO4": 4}, 298.15), ({"H2O": 3 * W}, 288.15)]),
    ("sulfuric acid 6 mol/kg diluted, hot", [({"H2O": W, "H2SO4": 6}, 333.15), ({"H2O": W}, 333.15)]),
    ("HCl and NaOH, 1 mol/kg each", [({"H2O": W, "HCl": 1}, 298.15), ({"H2O": W, "NaOH": 1}, 298.15)]),
    ("HCl and KOH, 5 mol/kg each", [({"H2O": W, "HCl": 5}, 298.15), ({"H2O": W, "KOH": 5}, 298.15)]),
    ("sulfuric acid and caustic", [({"H2O": W, "H2SO4": 1.5}, 303.15), ({"H2O": W, "NaOH": 3}, 313.15)]),
    ("half of the caustic only", [({"H2O": W, "H2SO4": 1.5}, 298.15), ({"H2O": W, "NaOH": 1.5}, 298.15)]),
    ("caustic 7 mol/kg diluted, hot", [({"H2O": W, "NaOH": 7}, 353.15), ({"H2O": W}, 353.15)]),
    ("CaCl2 5 mol/kg diluted", [({"H2O": W, "CaCl2": 5}, 298.15), ({"H2O": 4 * W}, 298.15)]),
    ("nitric acid and caustic", [({"H2O": W, "HNO3": 3}, 298.15), ({"H2O": W, "NaOH": 3}, 298.15)]),
    ("soda ash with a little acid", [({"H2O": W, "Na2CO3": 1}, 298.15), ({"H2O": W, "HCl": 0.8}, 298.15)]),
    ("two salts and an acid", [({"H2O": W, "NaCl": 2, "KNO3": 1}, 330.0), ({"H2O": 0.5 * W, "H2SO4": 1}, 300.0)]),
]


def main():
    doc = {"about": "Heats of mixing of salt solutions, made by validation/python/reference_electrolyte_heats.py. parts: mol of each substance and K. T_K: temperature after mixing without heat exchange. heat_kJ: heat given off when all parts are at 25 and at 75 degC and the mixture is brought back to it.", "cases": []}
    for name, parts in CASES:
        total, H = mixed(parts), sum(enthalpy(n, T) for n, T in parts)
        T = brentq(lambda t: enthalpy(total, t) - H, 280, 400, xtol=1e-9)
        q = {str(t): (sum(enthalpy(n, t + 273.15) for n, _ in parts) - enthalpy(total, t + 273.15)) / 1000 for t in (25, 75)}
        doc["cases"].append({"name": name, "parts": [{"n": n, "T_K": t} for n, t in parts], "T_K": T, "heat_kJ": q})
        print(f"{name:38} {T - 273.15:8.3f} degC   heat at 25 degC {q['25']:8.3f} kJ, at 75 degC {q['75']:8.3f} kJ")
    if "--write" in sys.argv:
        (ROOT / "validation/fixtures/ion_heats.json").write_text(json.dumps(doc, indent=1) + "\n")


if __name__ == "__main__":
    main()
