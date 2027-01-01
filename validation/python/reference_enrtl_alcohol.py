"""Independent check of electrolyte NRTL with methanol and ethanol (src/thermo/electrolyte/enrtl-alcohol.js; decision 2026-12-31-05).

    python validation/python/reference_enrtl_alcohol.py           # prints the values
    python validation/python/reference_enrtl_alcohol.py --write   # validation/fixtures/enrtl_alcohol.json, read by test/salts-with-alcohol.test.js

Another road than the engine and the fit: every molecule and every ion is one entry of one matrix (local composition written pair by pair, ions of like charge kept apart), the bound
water is found by MINIMISING the whole Gibbs energy with the mixing of filled and empty places, and every activity and heat is a central difference of that minimum. Boiling points
by bisection. Shared with the engine: only the numbers of src/data, the slope for water (reference_pitzer.py), and CoolProp in place of the engine's own water and vapour pressures.
"""
import json
import math
import sys
from pathlib import Path

from CoolProp.CoolProp import PropsSI
from scipy.optimize import brentq, minimize_scalar

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reference_pitzer import MW, R, T0, a_phi   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
load = lambda f: json.loads((ROOT / f).read_text())   # noqa: E731
WATER = {(p["cation"], p["anion"]): p for p in load("src/data/enrtl.json")["pairs"]}
DATA = load("src/data/enrtl-alcohol.json")
MIXED = {(p["alcohol"], p["cation"], p["anion"]): p for p in DATA["pairs"]}
NRTL = {(p["i"], p["j"]): p for p in load("src/data/binaries.json")["pairs"] if p["model"] == "NRTL" and p["default"]}
MOLAR = {"methanol": 0.03204186, "ethanol": 0.04606844, "water": MW}
NAME = {"water": "Water", "methanol": "Methanol", "ethanol": "Ethanol"}


def number(p, T):
    return p[0] + (p[1] * (1 / T - 1 / T0) if len(p) > 1 else 0) + (p[2] * math.log(T / T0) if len(p) > 2 else 0)


def between(i, j):
    """(a, b, c, alpha) of tau_ij = a + b/T + c ln T"""
    if (i, j) in NRTL:
        p = NRTL[i, j]
        return p["a_ij"], p["b_ij"], p.get("c_ij", 0), p["alpha"]
    p = NRTL[j, i]
    return p["a_ji"], p["b_ji"], p.get("c_ji", 0), p["alpha"]


def eps_water(T):
    b = -8032.5 + 4.2142e6 / T + 2.1417 * T
    bar = max(101325, PropsSI("P", "T", T, "Q", 0, "Water")) / 1e5
    return 3.4279e2 * math.exp(T * (-5.0866e-3 + 9.469e-7 * T)) + (-2.0525 + 3.1159e3 / (T - 1.8289e2)) * math.log((b + bar) / (b + 1000))


def G(T, free, W, spirit, ion, Z):
    """The Gibbs energy over R T: free, W: mol of free and of all water; spirit, ion: {name: mol}"""
    mol = {"water": free, **spirit}
    plus, minus = [k for k in ion if Z[k] > 0], [k for k in ion if Z[k] < 0]
    charge = {k: n * abs(Z[k]) for k, n in ion.items()}
    E = sum(charge[k] for k in minus)

    def boltz(m, c, a, side):
        if m == "water":
            return math.exp(-0.2 * number(WATER[c, a]["tau_wca" if side == "m" else "tau_caw"], T))
        return math.exp(-0.2 * number(MIXED[m, c, a]["tau_sca" if side == "m" else "tau_cas"], T))
    g = {}
    for i in ion:
        others = minus if Z[i] > 0 else plus
        for m in mol:
            for side in "mi":   # "m": the molecule beside the ion as centre; "i": the ion beside the molecule
                g[m, i, side] = sum(charge[j] * (boltz(m, i, j, side) if Z[i] > 0 else boltz(m, j, i, side)) for j in others) / sum(charge[j] for j in others)
    tau = lambda x: -math.log(x) / 0.2   # noqa: E731
    out = 0
    for m in mol:
        top = low = 0
        for k in mol:
            a, b, c, al = (0, 0, 0, 0) if k == m else between(k, m)
            t = a + b / T + c * math.log(T)
            top, low = top + mol[k] * math.exp(-al * t) * t, low + mol[k] * math.exp(-al * t)
        for i in ion:
            top, low = top + charge[i] * g[m, i, "i"] * tau(g[m, i, "i"]), low + charge[i] * g[m, i, "i"]
        out += mol[m] * top / low
    for i in ion:
        top = sum(mol[m] * g[m, i, "m"] * tau(g[m, i, "m"]) for m in mol)
        low = sum(mol[m] * g[m, i, "m"] for m in mol) + E
        out += charge[i] * (top / low - tau(g["water", i, "m"]) - g["water", i, "i"] * tau(g["water", i, "i"]))
    N, strength = sum(mol.values()) + sum(ion.values()), sum(n * Z[k]**2 for k, n in ion.items()) / 2
    mass = {m: n * MOLAR[m] for m, n in mol.items()}
    eps = {"water": eps_water(T), **{s: number(DATA["solvents"][s]["eps"], T) for s in spirit}}
    vol = {"water": number(DATA["water_volume_cm3_mol"], T), **{s: number(DATA["solvents"][s]["volume_cm3_mol"], T) for s in spirit}}
    e = sum(mass[m] * eps[m] for m in mol) / sum(mass.values())
    v = sum(mol[m] * vol[m] for m in mol) / sum(mol.values())
    A = a_phi(T) / math.sqrt(MW) * math.sqrt(vol["water"] / v) * (eps["water"] / e)**1.5
    out -= 4 * A * strength / 14.9 * math.log(1 + 14.9 * math.sqrt(strength / N))
    out += 2 * strength * 1.671008e5 / T / (2 * DATA["born_radius_A"]) * (1 / e - 1 / eps["water"])
    for c in plus:
        for a in minus:
            P = charge[c] * charge[a] / E
            for s in spirit:
                q, w = MIXED[s, c, a], mass[s] / sum(mass.values())
                out += P * w * (number(q["t1"], T) + number(q["t2"], T) * mass["water"] / sum(mass.values()) + number(q.get("u", [0]), T) * P / N)
    # ideal mixing; ions from 1 mol per kg of all water
    out += sum(n * math.log(n / N) for n in mol.values()) + sum(n * math.log(n / N / MW) for n in ion.values())
    return out


def total(T, W, spirit, ion, Z):
    """with the bound water: the places of the one salt, filled in the share t, at the least Gibbs energy"""
    c, a = next(k for k in ion if Z[k] > 0), next(k for k in ion if Z[k] < 0)
    b = WATER[c, a]["bound_water"]
    K, places = math.exp(number(b["lnK"], T)), ion[c] * b["N"]
    taken = sum(DATA["solvents"][s]["share"] * n for s, n in spirit.items())
    alcohol = DATA["place"].get(c, 1) * taken / (W + taken)

    def at(t):
        free = W - places * t
        if free <= 0:
            return 1e9
        empty = 1 - t   # the places without water: empty, or with alcohol; together a factor 1 + K alcohol
        return G(T, free, W, spirit, ion, Z) + places * (t * math.log(t / K) + empty * math.log(empty / (1 + K * alcohol)) + math.log(1 + K))
    return minimize_scalar(at, bounds=(1e-9, min(1 - 1e-9, W / places * (1 - 1e-9))), method="bounded", options={"xatol": 1e-13}).fun


def solve(T, x, m, salt, Z, nu, spirits):
    """ln of the activities: water, alcohols, the salt (sum nu ln(m gamma)), and the excess heat, J per mol of water and alcohol. x: {alcohol: share}, m: mol/kg of solvent"""
    W = 1 - sum(x.values())
    kg = W * MW + sum(v * MOLAR[s] for s, v in x.items())
    ion = {k: v * m * kg for k, v in zip(salt, nu)}
    h = 1e-4

    def slope(f, n):
        d = h * n
        return (f(n + d) - f(n - d)) / (2 * d)
    water = slope(lambda n: total(T, n, x, ion, Z), W)
    # the zero of the ions lies in 1 mol/kg of the water that is there, so water carries their amounts: taken off again (n ln(1/W) of every ion)
    alcohol = {s: slope(lambda n: total(T, W, {**x, s: n}, ion, Z), v) for s, v in x.items()}
    both = slope(lambda n: total(T, W, x, {k: v * n for k, v in zip(salt, nu)}, Z), m * kg)
    heat = -R * T * T * (total(T + 0.05, W, x, ion, Z) - total(T - 0.05, W, x, ion, Z)) / 0.1
    return {"ln_water": water, "ln_alcohol": alcohol, "ln_salt": both, "heat": heat}


CASES = [("NaCl", "Na+", "Cl-", (1, 1), {"ethanol": 0.1}, 2.0, 298.15), ("NaCl", "Na+", "Cl-", (1, 1), {"ethanol": 0.6}, 0.1, 320.0), ("NaCl", "Na+", "Cl-", (1, 1), {"methanol": 0.3}, 1.5, 350.0),
         ("CaCl2", "Ca+2", "Cl-", (1, 2), {"ethanol": 0.5}, 1.5, 355.0), ("CaCl2", "Ca+2", "Cl-", (1, 2), {"ethanol": 0.3, "methanol": 0.3}, 1.8, 348.0), ("KCH3COO", "K+", "CH3COO-", (1, 1), {"ethanol": 0.8}, 1.6, 298.15),
         ("Na2SO4", "Na+", "SO4-2", (2, 1), {"ethanol": 0.05}, 0.5, 303.15), ("NaOH", "Na+", "OH-", (1, 1), {"ethanol": 0.03}, 1.5, 313.15)]
CHARGE = {"Na+": 1, "K+": 1, "Ca+2": 2, "Cl-": -1, "OH-": -1, "CH3COO-": -1, "SO4-2": -2}


def boiling(salt, c, a, nu, x, m, P=101.325):
    p = lambda T: (lambda q: math.exp(q["ln_water"]) * PropsSI("P", "T", T, "Q", 0, "Water") / 1000 + sum(math.exp(v) * PropsSI("P", "T", T, "Q", 0, NAME[s]) / 1000 for s, v in q["ln_alcohol"].items()))(solve(T, x, m, (c, a), CHARGE, nu, x))   # noqa: E731
    return brentq(lambda T: math.log(p(T) / P), 330, 385, xtol=1e-5)


if __name__ == "__main__":
    out = []
    for salt, c, a, nu, x, m, T in CASES:
        q = solve(T, x, m, (c, a), CHARGE, nu, x)
        q = {k: ({s: round(u, 7) for s, u in v.items()} if isinstance(v, dict) else round(v, 7 if k != "heat" else 3)) for k, v in q.items()}
        out.append({"salt": salt, "ions": {c: nu[0], a: nu[1]}, "x": x, "m": m, "T_K": T, **q})
        print(salt, x, m, T, q)
    boil = [{"salt": s, "x": x, "m": m, "T_K": round(boiling(s, c, a, nu, x, m), 4)} for s, c, a, nu, x, m in
            (("CaCl2", "Ca+2", "Cl-", (1, 2), {"ethanol": 0.426}, 3.511), ("NaCl", "Na+", "Cl-", (1, 1), {"methanol": 0.25}, 2.0), ("CaCl2", "Ca+2", "Cl-", (1, 2), {"methanol": 0.4, "ethanol": 0.2}, 1.8))]
    print(boil)
    if "--write" in sys.argv:
        (ROOT / "validation/fixtures/enrtl_alcohol.json").write_text(json.dumps({"_about": "Made by validation/python/reference_enrtl_alcohol.py. x: mole fractions of the alcohols without the salt, m: mol of salt per kg of water and alcohol; ln_salt: sum of nu ln(m gamma), mol per kg of all water; heat: excess enthalpy, J per mol of water and alcohol, from the pure liquids and the ions at infinite dilution in water.", "cases": out, "boiling_101kPa": boil}, ensure_ascii=False, indent=1) + "\n")
