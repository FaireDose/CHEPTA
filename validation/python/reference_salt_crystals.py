"""Crystals of salts calculated a second time and in another way than src/equilibrium/salt-crystals.js: the independent reference of proposal 0035, step E8.

    python validation/python/reference_salt_crystals.py            # solve the cases and print them
    python validation/python/reference_salt_crystals.py --write    # and write validation/fixtures/salt_crystals.json (test/salt-crystals.test.js)

Method: every choice of crystals is tried. For each, the amounts are found one inside the other with Brent's method, so that the product of the activities is K for every
crystal of the choice; the choice whose amounts are all positive and leaves no other crystal oversaturated is the answer. The ions come from reference_ph.py and
reference_pitzer.py. ln K(T) is integrated numerically from the heat of dissolving and the heat capacities (salt_solubility.py). Enthalpies: reference_electrolyte_heats.py,
ion by ion; a crystal is its ions minus its heat of dissolving. The JavaScript solves all crystals at once by Newton's method, takes ln K from Gibbs energies and
the heat from the slope of the activities. The two share the data files, not the method. Units: K, kPa, kJ, mol per kg of water put in.
"""
import json
import math
import sys
from itertools import combinations
from multiprocessing import Pool
from pathlib import Path

from CoolProp.CoolProp import PropsSI
from scipy.integrate import quad
from scipy.optimize import brentq

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reference_electrolyte_heats import MODEL, enthalpy, solve, standard   # noqa: E402
from reference_pitzer import MW, T0   # noqa: E402
from salt_solubility import IONS, NBS, curve, extra   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CRYSTALS = {c["id"]: c for c in json.loads((ROOT / "src/data/salt-crystals.json").read_text())["crystals"]}
W = 1 / MW


def ln_k(c, T):
    return c["lnK0"] + curve(c["id"].replace("·", " "), T) + extra(T, *c.get("activity_correction", []))


def saturation(n, T, asked):
    """ln(IAP/K) of each crystal over n mol of ions in n['H2O'] mol of water"""
    kg = n["H2O"] * MW
    m, _, _, lg, law = solve(MODEL, {k: v / kg for k, v in n.items() if k != "H2O"}, T)
    return [sum(v * (math.log(m[k]) + lg[k]) for k, v in c["ions"].items()) + c["water"] * law - ln_k(c, T) for c in asked]


def without(n, amounts):
    left = dict(n)
    for c, x in amounts:
        for k, v in c["ions"].items():
            left[k] -= v * x
        left["H2O"] -= c["water"] * x
    return left


def most(n, c):
    return min([n[k] / v for k, v in c["ions"].items()] + ([n["H2O"] / c["water"]] if c["water"] else []))


def amounts_for(n, T, choice):
    """mol of each crystal of the choice, or None: the last one inside, the first one outside"""
    if not choice:
        return []
    c, rest = choice[0], choice[1:]

    def f(x):
        left = without(n, [(c, x)])
        inner = amounts_for(left, T, rest)
        if inner is None:
            return -1.0
        return saturation(without(left, inner), T, [c])[0]
    hi = most(n, c)
    grid = [hi * (1 - 10 ** (-k / 4)) for k in range(0, 13)]
    # from the side where most has fallen out: there the solution is dilute and the ion model sound
    last = None
    for x in reversed(grid):
        try:
            v = f(x)
        except (ValueError, RuntimeError, OverflowError, KeyError):
            continue   # the simple search for the ions stops short at a few compositions: the next point of the grid serves as well
        if v > 0:
            if last is None:
                return None
            x = brentq(f, x, last, xtol=1e-13 * hi)
            inner = amounts_for(without(n, [(c, x)]), T, rest)
            return None if inner is None else [(c, x)] + inner
        last = x
    return None


def equilibrium(salts, T, water=W):
    """{ crystal: mol } and what stays in solution"""
    n = {"H2O": water}
    for s, m in salts.items():
        for k, v in IONS[s].items():
            n[k] = n.get(k, 0) + v * m
    if "H+" in n and "OH-" in n:   # acid and caustic make water; a little of the excess stays
        x = min(n["H+"], n["OH-"]) * (1 - 1e-9)
        n["H+"] -= x
        n["OH-"] -= x
        n["H2O"] += x
    can = [c for c in CRYSTALS.values() if c["id"].replace("·", " ") in NBS and all(n.get(k, 0) > 0 for k in c["ions"])]
    for size in range(1, min(3, len(can)) + 1):
        for choice in combinations(can, size):
            a = amounts_for(n, T, list(choice))
            if a is None:
                continue
            left = without(n, a)
            if all(s < 1e-6 for s in saturation(left, T, can)):
                return {c["id"]: x for c, x in a}, left
    if all(s < 0 for s in saturation(n, T, can)):
        return {}, n
    raise RuntimeError(f"no answer: {salts} at {T}")


def crystal_heat(c, T):
    """J per mol of crystal: its ions and water at 25 degC minus the heat of dissolving, warmed as a solid"""
    return sum(v * standard(k, T0) for k, v in c["ions"].items()) + c["water"] * standard("H2O", T0) - c["dH0_J_mol"] + c["Cp_J_molK"] * (T - T0)


def total_heat(salt, crystals, left_salt, water, T):
    return enthalpy({"H2O": water, salt: left_salt}, T) + sum(x * crystal_heat(CRYSTALS[k], T) for k, x in crystals.items())


STIRRED = [({"NaCl": 8}, 0), ({"NaCl": 8}, 60), ({"NaCl": 8}, 100), ({"KCl": 6}, 20), ({"Na2SO4": 3}, 20), ({"Na2SO4": 4}, 45), ({"Na2CO3": 4}, 25), ({"Na2CO3": 6}, 60),
           ({"(NH4)2SO4": 8}, 30), ({"KNO3": 4}, 15), ({"CaCl2": 7}, 10), ({"NaCl": 5.5, "KCl": 3}, 25), ({"NaCl": 5, "Na2SO4": 1.5}, 60), ({"NaOH": 7, "HCl": 7}, 25), ({"NaCl": 4, "Na2SO4": 2}, 15)]


def one(job):
    salts, t = job
    c, left = equilibrium(salts, t + 273.15)
    kg = left["H2O"] * MW
    return {"molality": salts, "t_C": t, "crystals_mol": c, "left_mol_kg": {k: v / kg for k, v in left.items() if k != "H2O"}}


def cooling():
    """10 t/h of 25 % Na2SO4 from 40 to 10 degC: duty from the ions and the crystal"""
    water, salt = 7500 / 18.015268, 2500 / 142.0421
    per = W / water
    c, left = equilibrium({"Na2SO4": salt * per}, 283.15)
    x = c["Na2SO4·10H2O"]
    q = total_heat("Na2SO4", c, salt * per - x, left["H2O"], 283.15) - enthalpy({"H2O": W, "Na2SO4": salt * per}, 313.15)
    return {"crystals_kg_h": x / per * (142.0421 + 180.15268), "duty_kW": q / per / 3600}


def evaporating():
    """the case of WaterTAP (Tavare 1995, example 11.4): 10.5119 kg/s NaCl and 38.9326 kg/s water at 20 degC, 21.505 kg/s of water boiled off at 55 degC"""
    T, water, salt = 328.15, 38932.6 / 18.015268, 10511.9 / 58.4428
    off = 21505 / 18.015268
    per = W / (water - off)
    c, left = equilibrium({"NaCl": salt * per}, T)
    law = solve(MODEL, {k: v / (left["H2O"] * MW) for k, v in left.items() if k != "H2O"}, T)[4]
    vapour = (PropsSI("HMOLAR", "T", T, "Q", 1, "Water") - PropsSI("H", "T", T0, "P", 101325, "Water") * MW)   # J/mol, on the scale of standard("H2O")
    after = total_heat("NaCl", c, salt * per - c["NaCl"], W, T) / per + off * vapour
    return {"P_kPa": PropsSI("P", "T", T, "Q", 0, "Water") / 1000 * math.exp(law), "crystals_kg_s": c["NaCl"] / per * 58.4428 / 1000, "duty_kW": (after - enthalpy({"H2O": W, "NaCl": salt * W / water}, 293.15) * water / W) / 1000}


def main():
    with Pool() as pool:
        rows = pool.map(one, STIRRED, 1)
    for r in rows:
        print(f"{str(r['molality']):32}{r['t_C']:4} degC ", {k: round(v, 5) for k, v in r["crystals_mol"].items()}, " left", {k: round(v, 4) for k, v in r["left_mol_kg"].items()})
    a, b = cooling(), evaporating()
    print("cooling Na2SO4:", a, "\nevaporating NaCl:", b)
    if "--write" in sys.argv:
        (ROOT / "validation/fixtures/salt_crystals.json").write_text(json.dumps({"about": "Crystals of salts in equilibrium with their solution, made by validation/python/reference_salt_crystals.py. molality, crystals_mol: mol per kg of the water put in; left_mol_kg: ions per kg of the water left.",
                                                                                 "stirred": rows, "cooling": a, "evaporating": b}, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
