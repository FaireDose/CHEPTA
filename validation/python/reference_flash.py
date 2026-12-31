"""The flash of salt solutions, solved a second time and in another way than src/equilibrium/ion-flash.js: the independent reference of
proposal 0035, step E4.

    python validation/python/reference_flash.py            # solve the cases and print them
    python validation/python/reference_flash.py --write    # and write validation/fixtures/ion_flash.json (test/electrolyte-flash.test.js)

Method: the ions from reference_ph.py (electrical neutrality, Brent's method) and reference_pitzer.py; the vapour pressure of water from
CoolProp (IAPWS-95); the constants of the gases from src/data/ion-gases.json and src/data/henry.json. A boiling
point is one Brent search on the total pressure. A flash at T and P is a loop on the amounts in the liquid, one component after the other,
each by a Brent search on its own equilibrium, repeated until nothing changes. The JavaScript solves all equations at once with Newton's
method and exact derivatives. Units: K, kPa, mol per kg of water.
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
from reference_ph import IONS, PITZER, Z, solve, species_of   # noqa: E402
from reference_pitzer import MW, R, T0, Pitzer   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
GASES = json.loads((ROOT / "src/data/ion-gases.json").read_text())["gases"]
HENRY = json.loads((ROOT / "src/data/henry.json").read_text())
MODEL = Pitzer(PITZER, Z)
NAMES = {"HCl": "hydrogen-chloride", "HNO3": "nitric-acid", "ammonia": "ammonia", "CO2": "carbon-dioxide", "SO2": "sulfur-dioxide", "nitrogen": "nitrogen"}
SPECIES = {"CO2": {"CO2": 1}}


def p_water(T):
    """Vapour pressure of water, kPa: CoolProp (IAPWS-95)"""
    return PropsSI("P", "T", T, "Q", 0, "Water") / 1000


@lru_cache(None)
def ln_k(name, T):
    """ln of partial pressure (kPa) over the product of activities (molality scale)"""
    g = GASES.get(NAMES[name])
    if g and g["form"] == "heat":   # by numerical integration of the heat capacities; the JavaScript has the integrals as formulas
        c, b, d = IONS["heat"]["ions"]["Cl-" if name == "HCl" else "NO3-"]["Cp"]
        dcp = lambda t: g["Cp_gas_J_molK"] - (c + b * (1 / (t - 228)**2 - 1 / (T0 - 228)**2) + d * (1 / (600 - t) - 1 / (600 - T0)))
        dh = lambda t: g["dH_J_mol"] + quad(dcp, T0, t)[0]
        return math.log(100) - g["dG_J_mol"] / (R * T0) + quad(lambda t: dh(t) / (R * t * t), T0, T)[0]
    if g:
        return math.log(100) - g["dG_J_mol"] / (R * T0) - g["dH_J_mol"] / R * (1 / T - 1 / T0) + g["dCp_J_molK"] / R * (T0 / T - 1 + math.log(T / T0))
    p, w = next(p for p in HENRY["pairs"] if p["gas"] == NAMES[name]), HENRY["solvents"]["water"]["vapourPressure"]
    tau, tr = 1 - T / w["Tc_K"], T / w["Tc_K"]   # IAPWS G7-04, eqns 3 and 4
    ps = 1000 * w["pc_MPa"] * math.exp(sum(a * tau**b for a, b in zip(w["a"], w["b"])) / tr)
    return math.log(ps * MW) + p["A"] / tr + p["B"] * tau**0.355 / tr + p["C"] * tr**-0.41 * math.exp(tau)


def pressures(l, T):
    """Partial pressures over l, mol of each component with l['H2O'] mol of water"""
    kg = l["H2O"] * MW
    a = {k: v / kg for k, v in l.items() if k != "H2O"}
    m, w, ph, lg, law = solve(MODEL, species_of([(k, v) for k, v in a.items() if k != "nitrogen"]), T)
    act = {s: v * math.exp(lg.get(s, 0)) for s, v in m.items()}
    if "nitrogen" in a:
        law -= MW * a["nitrogen"] / w
    p = {"H2O": p_water(T) * math.exp(law)}
    for k in a:
        if k == "nitrogen":
            p[k] = math.exp(ln_k(k, T)) * a[k] / w
        elif k in NAMES:
            sp = GASES[NAMES[k]]["species"] if NAMES[k] in GASES else SPECIES[k]
            p[k] = math.exp(ln_k(k, T) + sum(nu * math.log(act[s]) for s, nu in sp.items()))
    return p, ph


def flash_tp(n, T, P):
    """Amounts in the liquid at T and P: each volatile component in turn"""
    l, vol = dict(n), [k for k in n if k == "H2O" or k in NAMES]
    for k in vol:
        l[k] = n[k] * (0.7 if k == "H2O" else 1e-3 if k == "nitrogen" else 0.5)
    for _ in range(400):
        change = 0
        for k in vol:
            def f(x, k=k):
                q = {**l, k: n[k] / (1 + math.exp(x))}
                V = sum(n[j] - q[j] for j in vol)
                return math.log(pressures(q, T)[0][k]) - math.log(n[k] / (1 + math.exp(-x)) / V * P)
            x0 = math.log((n[k] - l[k]) / l[k])
            lo, hi = x0 - 0.5, x0 + 0.5
            while f(lo) < 0:
                lo -= 1
            while f(hi) > 0:
                hi += 0.3
            x = brentq(f, lo, hi, xtol=1e-13)
            change = max(change, abs(x - x0))
            l[k] = n[k] / (1 + math.exp(x))
        if change < 1e-10:
            break
    else:
        raise RuntimeError("no convergence")
    return l, {k: n[k] - l[k] for k in vol}


BOIL = [({"NaCl": 1}, 101.325), ({"NaCl": 6}, 101.325), ({"NaCl": 3}, 20), ({"CaCl2": 3}, 101.325), ({"NaOH": 6}, 101.325), ({"KOH": 5}, 50), ({"H2SO4": 3}, 101.325),
        ({"Na2SO4": 2}, 101.325), ({"HCl": 5}, 101.325), ({"HNO3": 4}, 101.325), ({"ammonia": 2}, 101.325), ({"NaCl": 1, "KNO3": 1}, 101.325), ({"KCl": 1, "NaNO3": 1}, 101.325),
        ({"Na2SO3": 2}, 101.325), ({"NaOH": 4, "SO2": 3}, 101.325)]
FLASH = [({"NaCl": 3}, 378.15, 101.325), ({"NaOH": 3, "CO2": 3.5}, 340.0, 101.325), ({"NaCl": 2, "CO2": 1}, 320.0, 500.0), ({"HCl": 4}, 380.0, 101.325),
         ({"ammonia": 3, "NaCl": 1}, 365.0, 101.325), ({"NaCl": 1, "CO2": 0.5, "nitrogen": 2}, 330.0, 101.325),
         ({"NaOH": 4, "SO2": 3, "nitrogen": 20}, 330.0, 101.325), ({"NaOH": 3, "SO2": 3.2, "nitrogen": 5}, 345.0, 101.325), ({"Na2SO4": 1, "SO2": 0.8, "nitrogen": 3}, 315.0, 101.325),
         ({"Na2SO3": 1, "SO2": 0.8, "NaCl": 1, "nitrogen": 10}, 325.0, 101.325)]


def main():
    doc = {"about": "Boiling points and flashes of salt solutions, made by validation/python/reference_flash.py. molality: mol per kg of the water put in; liquid and vapour: mol per kg of the water put in.", "boiling": [], "flash": []}
    for a, P in BOIL:
        T = brentq(lambda t: sum(pressures({"H2O": 1 / MW, **a}, t)[0].values()) - P, 300, 420, xtol=1e-11)
        p, ph = pressures({"H2O": 1 / MW, **a}, T)
        doc["boiling"].append({"molality": a, "P_kPa": P, "T_K": T, "pH": ph, "p_kPa": p})
        print(f"{str(a):34} {P:8} kPa  boils at {T - 273.15:8.4f} degC  pH {ph:7.4f}")
    for a, T, P in FLASH:
        l, v = flash_tp({"H2O": 1 / MW, **a}, T, P)
        doc["flash"].append({"molality": a, "T_K": T, "P_kPa": P, "liquid": l, "vapour": v})
        print(f"{str(a):50} {T} K {P} kPa  vapour {({k: round(x, 6) for k, x in v.items()})}")
    if "--write" in sys.argv:
        (ROOT / "validation/fixtures/ion_flash.json").write_text(json.dumps(doc, indent=1) + "\n")


if __name__ == "__main__":
    main()
