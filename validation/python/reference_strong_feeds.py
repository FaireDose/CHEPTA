"""Strong acid and caustic diluted and neutralised, a second time and by another way than src/thermo/electrolyte/strong.js (decision 2026-12-30-13).

    python validation/python/reference_strong_feeds.py            # solve the cases and compare with published values
    python validation/python/reference_strong_feeds.py --write    # and write validation/fixtures/strong_feeds.json (test/strong-feeds.test.js)

The strong solution comes straight from the measured rows of validation/data/electrolytes/strong_solutions.json: H2SO4 from its partial molar enthalpies
and heat capacities (linear between two rows, not the apparent ones of the JavaScript), the others from phi_L and phi_C. The mixed solution is added up ion by ion by
reference_electrolyte_heats.py. Water from CoolProp (IAPWS-95). Units: K, J.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import brentq

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reference_electrolyte_heats import enthalpy, standard   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
D = json.loads((ROOT / "validation/data/electrolytes/strong_solutions.json").read_text())
CAL, MW, T0 = 4.184, 18.015268, 298.15
M = {"H2SO4": 98.0785, "HCl": 36.4609, "HNO3": 63.0128, "NaOH": 39.9971}
IONS = {"HCl": {"H+": 1, "Cl-": 1}, "HNO3": {"H+": 1, "NO3-": 1}, "NaOH": {"Na+": 1, "OH-": 1}}


def strong(s, w, grams, T):
    """J of `grams` of a solution of w % by mass; zeros: pure liquid H2SO4, else the ions at infinite dilution"""
    ns, nw, x = grams * w / 100 / M[s], grams * (1 - w / 100) / MW, T - T0
    if s == "H2SO4":
        r = np.array(D[s]["partial"]["rows"])
        L1, C1, a1, L2, C2, a2 = (np.interp(w, r[:, 0], r[:, k]) for k in range(1, 7))
        return CAL * (nw * (L1 + C1 * x + a1 * x * x / 2) + ns * (L2 + C2 * x + a2 * x * x / 2))
    m = 1000 * ns / (nw * MW)
    L = [tuple(r) for r in D[s]["phi_L"]["rows"]]
    C = [tuple(r) for r in D[s]["phi_C"]["rows"]]
    if s == "NaOH":
        q = D[s]["liquid_dihydrate"]
        L.append((1000 / (2 * MW), 1000 * (q["dfH"] + 2 * 285.830 + 470.114) / CAL))
    L, C = np.array(L), np.array(C)
    # a parabola through the three nearest rows
    k = np.sort(np.argsort(abs(L[:, 0] - m))[:3])
    phi = np.polyval(np.polyfit(L[k, 0], L[k, 1], 2), m)
    H0 = sum(nu * standard(i, T0) for i, nu in IONS[s].items())
    return nw * standard("H2O", T) + ns * (H0 + CAL * (phi + np.interp(m, C[:, 0], C[:, 1]) * x))


def dilute(parts):
    """temperature of strong feeds [(substance, %, g, K)] mixed with water [("H2O", 0, g, K)]"""
    H, n = 0, {"H2O": 0.0}
    for s, w, g, T in parts:
        n["H2O"] += g * (1 - w / 100) / MW
        if s == "H2O":
            H += g / MW * standard("H2O", T)
            continue
        n[s] = n.get(s, 0) + g * w / 100 / M[s]
        H += strong(s, w, g, T)
    acid, grams = n.get("H2SO4", 0) * M["H2SO4"], sum(p[2] for p in parts)
    if acid > 0.42 * grams:   # above the ion model when hot: the table again
        return brentq(lambda t: strong("H2SO4", 100 * acid / grams, grams, t) - H, 275, 395, xtol=1e-8)
    return brentq(lambda t: enthalpy(n, t) - H, 275, 395, xtol=1e-8)


def water(s, w, to):
    """g of water to bring 100 g of w % to `to` %"""
    return 100 * w / to - 100


CASES = [("98 % H2SO4 to 10 %", [("H2SO4", 98, 100, T0), ("H2O", 0, water("H2SO4", 98, 10), T0)]),
         ("98 % H2SO4 to 30 %", [("H2SO4", 98, 100, T0), ("H2O", 0, water("H2SO4", 98, 30), T0)]),
         ("98 % H2SO4 to 45 %, water at 5 degC", [("H2SO4", 98, 100, T0), ("H2O", 0, water("H2SO4", 98, 45), 278.15)]),
         ("50 % NaOH to 20 %", [("NaOH", 50, 100, T0), ("H2O", 0, 150, T0)]),
         ("50 % NaOH at 48.9 degC to 20 %, water at 26.7 degC", [("NaOH", 50, 100, 273.15 + (120 - 32) / 1.8), ("H2O", 0, 150, 273.15 + (80 - 32) / 1.8)]),
         ("37 % HCl to 10 %", [("HCl", 37, 100, T0), ("H2O", 0, 270, T0)]),
         ("65 % HNO3 to 20 %", [("HNO3", 65, 100, T0), ("H2O", 0, 225, T0)]),
         ("98 % H2SO4 and 50 % NaOH in water", [("H2SO4", 98, 100, T0), None, ("H2O", 0, 1500, T0)])]
# the equivalent amount of 50 % caustic: 2 mol NaOH for each mol of acid
CASES[-1][1][1] = ("NaOH", 50, 2 * 98 / M["H2SO4"] * M["NaOH"] / 0.5, T0)


def published():
    """the same dilutions by hand, from heats that the tables do not use; heat capacities: Craig and Vinal 1940 (Biron), Parker 1965"""
    th = lambda n: n * 17860 / (n + 1.7983)   # cal/mol, Thomsen's formula for H2SO4 with n H2O (good to n = 19), page 76
    n = lambda s, w: (100 - w) / MW / (w / M[s])
    hcl = lambda k: (k - 1) / k * 11980 + 5375   # cal/mol of gas, page 80
    nbs = {10: np.interp(n("H2SO4", 10), [40, 50], [-886.46, -886.774]), 30: np.interp(n("H2SO4", 30), [12, 15], [-882.134, -883.623])}   # NBS tables, PDF page 66
    cp = {10: 0.9120, 30: 0.7690}   # cal/(g K) at 1.13 and 4.37 mol/kg, 20 degC, between the rows of Craig and Vinal, Table 2
    out = []
    ns = 98 / M["H2SO4"]
    first = th(n("H2SO4", 98)) * CAL   # J/mol already given off in 98 % acid
    for w in (10, 30):
        g = 100 * 98 / w
        out.append((f"98 % H2SO4 to {w} %", "NBS tables 1982; 98 % acid: Thomsen", 25 + ns * ((-813.989 - nbs[w]) * 1000 - first) / (g * cp[w] * CAL)))
    # 45 %: heat capacity of ICT vol. 5, page 115, 2.417 J/(g K) in 5 H2O and 2.999 in 10 H2O; NBS -871.477 in 5, -874.222 in 6, -876.372 in 7
    g, k = 100 * 98 / 45, n("H2SO4", 45)
    q = ns * ((-813.989 - np.interp(k, [6, 7], [-874.222, -876.372])) * 1000 - first)
    out.append(("98 % H2SO4 to 45 %, water at 5 degC", "NBS tables 1982, ICT 1929", 25 + (q - (g - 100) * 4.19 * 20) / (g * np.interp(45, [35.25, 52.13], [2.999, 2.417]))))
    out.append(("98 % H2SO4 to 30 %", "Thomsen 1908", 25 + ns * (th(n("H2SO4", 30)) * CAL - first) / (100 * 98 / 30 * cp[30] * CAL)))
    out.append(("98 % H2SO4 to 10 %", "Thomsen 1908", 25 + ns * (np.interp(n("H2SO4", 10), [19, 49], [16256, 16684]) * CAL - first) / (980 * cp[10] * CAL)))
    # HCl at 10 %, 3.05 mol/kg: phi_C -20.9 cal/(mol K)
    m = 1000 * 10 / 90 / M["HCl"]
    out.append(("37 % HCl to 10 %", "Thomsen 1908", 25 + 37 / M["HCl"] * (hcl(n("HCl", 10)) - hcl(n("HCl", 37))) / (370 * (1000 * 0.999 - 20.9 * m) / (1000 + m * M["HCl"]))))
    hno3 = lambda k: np.interp(k, [1.5, 2.5, 3, 5, 10, 20], [4160, 5276, 5710, 6655, 7318, 7458])
    m = 1000 * 20 / 80 / M["HNO3"]
    # his formula n 8974 / (n + 1.737) holds up to 5 H2O
    k = n("HNO3", 65)
    out.append(("65 % HNO3 to 20 %", "Thomsen 1908", 25 + 65 / M["HNO3"] * (hno3(n("HNO3", 20)) - k * 8974 / (k + 1.737)) / (325 * (1000 * 0.999 + 2.6 * m) / (1000 + m * M["HNO3"]))))
    out.append(("50 % NaOH at 48.9 degC to 20 %, water at 26.7 degC", "Barton 2007, 142 degF", (142 - 32) / 1.8))
    return out


def main():
    doc = {"about": "Temperatures after mixing strong acid and caustic with water, made by validation/python/reference_strong_feeds.py. parts: substance, % by mass, g, K. published: by hand from values that the tables do not use, degC.", "cases": []}
    hand = published()
    for name, parts in CASES:
        T, pub = dilute(parts), [{"source": q, "T_C": round(t, 2)} for k, q, t in hand if k == name]
        doc["cases"].append({"name": name, "parts": parts, "T_K": T, "published": pub})
        print(f"{name:52} {T - 273.15:7.2f} degC   " + "; ".join(f"{p['T_C']:.1f} ({p['source']})" for p in pub))
    if "--write" in sys.argv:
        (ROOT / "validation/fixtures/strong_feeds.json").write_text(json.dumps(doc, indent=1) + "\n")


if __name__ == "__main__":
    main()
