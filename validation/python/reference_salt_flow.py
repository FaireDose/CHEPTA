"""A pipe, a pump and the tubes of an exchanger with brine and with 50 % caustic, by hand: the independent check of decision 2026-12-31-04.

    python validation/python/reference_salt_flow.py            # print
    python validation/python/reference_salt_flow.py --write    # and write validation/fixtures/salt_flow.json (test/solution-properties.test.js)

The curves of src/data/solution-properties.json are read again here; water from CoolProp (IAPWS). Pipe: Darcy with Colebrook's equation, 64/Re below 2000 (src/units/pipe.js
names the pages). Tubes: Gnielinski and Filonenko, eqns. (7.41) and (7.42) of A Heat Transfer Textbook (Lienhard and Lienhard, 6th ed.), no correction for the wall.
"""
import json
import math
import sys
from pathlib import Path

from CoolProp.CoolProp import PropsSI
from scipy.optimize import brentq

ROOT = Path(__file__).resolve().parents[2]
DATA = json.loads((ROOT / "src/data/solution-properties.json").read_text())


def properties(W, t):
    """rho kg/m3, mu Pa s, k W/(m K) of { "Na+|Cl-": mass fraction, ... } at t C, inside the measured strengths and temperatures"""
    T, total, x = t + 273.15, sum(W.values()), (t - 25) / 75
    w = {k: PropsSI(k, "T", T, "P", 101325, "Water") for k in ("D", "V", "L")}
    curve = lambda key, q, s: sum(c * s ** i * x ** j for j, row in enumerate(DATA["salts"][key][q]["c"]) for i, c in enumerate(row))
    v = (1 - total) / w["D"] + sum(f * curve(key, "rho", math.sqrt(total)) / 1000 for key, f in W.items())
    g = sum(f * curve(key, "mu", total) for key, f in W.items())
    return 1 / v, w["V"] * math.exp(g), w["L"] * (1 - sum(f * DATA["salts"][key].get("k", DATA["k_mean"]) for key, f in W.items()))


def friction(Re, rough):
    return 64 / Re if Re < 2000 else brentq(lambda f: 1 / math.sqrt(f) + 2 * math.log10(rough / 3.7 + 2.51 / Re / math.sqrt(f)), 1e-3, 1)


def pipe(W, t, kg_h, D, L, eps):
    rho, mu, _ = properties(W, t)
    u = kg_h / 3600 / rho / (math.pi * D * D / 4)
    Re = rho * u * D / mu
    return {"rho": rho, "mu": mu, "velocity": u, "Re": Re, "dP_kPa": friction(Re, eps / D) * L / D * rho * u * u / 2000}


def pump(W, t, kg_h, dP, eta):
    rho = properties(W, t)[0]
    return {"m3_h": kg_h / rho, "kW": kg_h / rho / 3600 * dP / eta}


def tubes(W, t, kg_h, D, L, n, passes, eps, cp):
    rho, mu, k = properties(W, t)
    u = kg_h / 3600 / rho / (n * math.pi * D * D / 4)
    Re, Pr = rho * u * D / mu, cp * mu / k
    f8 = (1.82 * math.log10(Re) - 1.64) ** -2 / 8
    Nu = f8 * (Re - 1000) * Pr / (1 + 12.7 * math.sqrt(f8) * (Pr ** (2 / 3) - 1))
    return {"rho": rho, "mu": mu, "k": k, "velocity": u, "Re": Re, "Pr": Pr, "h_W_m2K": Nu * k / D, "friction_kPa": friction(Re, eps / D) * passes * L / D * rho * u * u / 2000}


def main():
    brine, caustic, mixed = {"Na+|Cl-": 0.2}, {"Na+|OH-": 0.5}, {"Na+|Cl-": 0.1, "Na+|OH-": 0.1}
    line = {"kg_h": 10000, "D_m": 0.05, "L_m": 100, "roughness_m": 5e-5}
    doc = {"about": "Made by validation/python/reference_salt_flow.py: 10 t/h in a level pipe; a pump of 75 % efficiency over 400 kPa; brine in tubes with a heat capacity of 3300 J/(kg K) given.",
           "line": line, "tubes": {"kg_h": 30000, "D_m": 0.0157, "L_m": 4, "n": 40, "passes": 2, "roughness_m": 1.5e-6, "cp": 3300, "t_C": 40}, "cases": []}
    for name, W, t in (("brine", brine, 25), ("caustic", caustic, 25), ("brine with caustic", mixed, 60)):
        doc["cases"].append({"name": name, "W": W, "t_C": t, "pipe": pipe(W, t, *line.values()), "pump": pump(W, t, 10000, 400, 0.75)})
    b = doc["tubes"]
    b["result"] = tubes(brine, b["t_C"], b["kg_h"], b["D_m"], b["L_m"], b["n"], b["passes"], b["roughness_m"], b["cp"])
    print(json.dumps(doc, indent=1))
    if "--write" in sys.argv:
        (ROOT / "validation/fixtures/salt_flow.json").write_text(json.dumps(doc, indent=1) + "\n")


if __name__ == "__main__":
    main()
