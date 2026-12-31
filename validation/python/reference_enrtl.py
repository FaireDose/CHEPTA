"""Independent check of the engine's electrolyte NRTL (src/thermo/electrolyte/enrtl.js; proposal 0035, step E11).

    python validation/python/reference_enrtl.py           # compares nothing, prints the values
    python validation/python/reference_enrtl.py --write   # validation/fixtures/enrtl.json, read by test/enrtl.test.js

Another road than the engine and the fit: the activity coefficients of the published equations (class Enrtl of reference_electrolytes.py, written for the
proposal) are added up to a Gibbs energy, sum n ln gamma; the bound water is found by MINIMISING the total Gibbs energy over the filled places of every pair,
with the mixing energy of filled and empty places; and every activity and heat is a central difference of that total. The published coefficients
themselves leave out how the mixing of the numbers changes with the composition, so in mixtures of salts they are not the derivative of their own Gibbs energy:
the script prints how much that is.
Only the numbers (src/data/enrtl.json, ion-gases.json, ions.json) and the Debye-Hueckel slope (reference_pitzer.py) are shared.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from CoolProp.CoolProp import PropsSI
from scipy.optimize import brentq, minimize

sys.path.insert(0, str(Path(__file__).resolve().parent))
import electrolyte_heats as eh   # noqa: E402
from reference_electrolytes import EPS0, KB, NA, QE, Enrtl   # noqa: E402
from reference_pitzer import MW, R, T0, a_phi   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DATA = json.loads((ROOT / "src/data/enrtl.json").read_text())
PAIR = {(p["cation"], p["anion"]): p for p in DATA["pairs"]}
Z = {k: v["charge"] for k, v in json.loads((ROOT / "src/data/ions.json").read_text())["species"].items()}


def at(p, T):
    p = list(p) + [0, 0]
    return p[0] + p[1] * (1 / T - 1 / T0) + p[2] * math.log(T / T0)


class Solution:
    def __init__(self, ions):
        self.ions = ions
        self.pairs = [(c, a) for c in ions for a in ions if Z[c] > 0 > Z[a]]

    def model(self, T):
        def tau(i, j, _):
            p = PAIR.get(j if i == "W" else i)
            k = "tau_wca" if i == "W" else "tau_caw"
            return at(p[k], T) if p else DATA["trace"][k]
        v = MW / 997.0
        q = QE**2 / (4 * math.pi * EPS0 * KB * T)
        A = a_phi(T) / math.sqrt(MW)
        eps = q / (3 * A / math.sqrt(2 * math.pi * NA / v)) ** (2 / 3)   # the permittivity that gives this slope
        return Enrtl({"W": 0, **{i: Z[i] for i in self.ions}}, tau, lambda _: {"W": eps}, lambda _: {"W": v}, {"W": MW})

    def published(self, T, free, n):
        """ln gamma (mole fractions, ions at infinite dilution) of the published equations"""
        tot = free + sum(n.values())
        x = {"W": free / tot, **{i: v / tot for i, v in n.items()}}
        return x, self.model(T).ln_gamma(x, T)

    def G(self, T, water, n):
        """Gibbs energy over R T: ions from 1 mol/kg ideal, water from the pure liquid. n: mol of each ion, water: mol"""
        E = -sum(v * Z[i] for i, v in n.items() if Z[i] < 0)
        places = [(n[c] * -Z[a] * n[a] / E * PAIR[c, a]["bound_water"]["N"], math.exp(at(PAIR[c, a]["bound_water"]["lnK"], T))) for c, a in self.pairs
                  if PAIR.get((c, a), {}).get("bound_water") and n[c] * n[a] > 1e-24]

        def solution(free):
            x, g = self.published(T, free, n)
            # ideal part: water x_w; an ion's scale from mole fraction to mol/kg of free water
            return free * (math.log(x["W"]) + g["W"]) + sum(v * (math.log(x[i] / MW) + g[i]) for i, v in n.items())
        if not places:
            return solution(water)

        def total(u):
            s = 1 / (1 + np.exp(-u))
            out, free = 0.0, water
            for (v, K), t in zip(places, s):
                free -= v * t
                out += v * (t * math.log(t) + (1 - t) * math.log1p(-t) - t * math.log(K) + math.log1p(K))
            return out + solution(free) if free > 1e-9 * water else 1e9
        start = np.full(len(places), 1.0)
        if sum(v for v, _ in places) > 0.95 * water:
            start = np.full(len(places), math.log(0.6 * water / sum(v for v, _ in places) / (1 - min(0.99, 0.6 * water / sum(v for v, _ in places)))))
        r = minimize(total, start, method="BFGS", options={"gtol": 1e-10})
        r = minimize(total, r.x, method="Nelder-Mead", options={"xatol": 1e-9, "fatol": 1e-14})
        return r.fun

    def activities(self, T, m):
        """ln a_w and ln (m gamma) of every ion, by differences"""
        w, n = 1 / MW, dict(m)

        def slope(f, h):
            return (8 * (f(h) - f(-h)) - (f(2 * h) - f(-2 * h))) / (12 * h)
        la = slope(lambda d: self.G(T, w + d, n), 0.02)
        out = {}
        for i in n:
            h = 0.002 * n[i]
            out[i] = slope(lambda d: self.G(T, w, {**n, i: n[i] + d}), h)
        return la, out

    def heat(self, T, m):
        """enthalpy, J per kg of water, without that at infinite dilution"""
        h = 0.5
        g = lambda t: self.G(t, 1 / MW, m)   # noqa: E731
        return -R * T * T * (8 * (g(T + h) - g(T - h)) - (g(T + 2 * h) - g(T - 2 * h))) / (12 * h)


CASES = [({"H+": 16, "Cl-": 16}, 298.15), ({"H+": 7, "Cl-": 7}, 381.0), ({"Na+": 25, "OH-": 25}, 298.15), ({"Na+": 20, "OH-": 20}, 400.0), ({"H+": 29, "NO3-": 29}, 393.0),
         ({"K+": 14, "OH-": 14}, 350.0), ({"Ca+2": 4, "Cl-": 8}, 320.0), ({"Na+": 5, "Cl-": 5}, 298.15), ({"Na+": 4, "SO4-2": 2}, 310.0),
         ({"Na+": 2, "K+": 3, "Cl-": 3, "SO4-2": 1}, 320.0), ({"H+": 14, "HSO4-": 8, "SO4-2": 3}, 330.0), ({"H+": 3, "Na+": 4, "Cl-": 7}, 298.15),
         ({"H+": 6, "Cl-": 3, "NO3-": 3}, 340.0), ({"Na+": 3, "HCO3-": 2, "CO3-2": 0.5}, 340.0), ({"Na+": 8, "Cl-": 2, "OH-": 6}, 360.0)]


def neutral(m, act):
    """ln activity of one mole of charge-neutral pairs: free of any convention for single ions"""
    out = {}
    for c in m:
        for a in m:
            if Z[c] > 0 > Z[a]:
                k = math.gcd(Z[c], -Z[a])
                out[f"{c} {a}"] = (-Z[a] // k) * act[c] + (Z[c] // k) * act[a]
    return out


def boiling(salt, m):
    """K at 1 atm of an acid or base alone, with its own vapour: its dissociation taken as complete"""
    c, a = {"HCl": ("H+", "Cl-"), "HNO3": ("H+", "NO3-"), "NaOH": ("Na+", "OH-")}[salt]
    s, ions = Solution([c, a]), eh.ion_curves(eh.shipped())
    gas = {"HCl": "hydrogen-chloride", "HNO3": "nitric-acid"}.get(salt)

    def p(T):
        la, act = s.activities(T, {c: m, a: m})
        w = math.exp(la) * PropsSI("P", "T", T, "Q", 0, "Water") / 1000
        g = math.exp(act[c] + act[a] + eh.ln_gas(gas, ions, T)) if gas else 0
        return w, g
    T = brentq(lambda T: math.log(sum(p(T)) / 101.325), 330, 440, xtol=1e-4)
    w, g = p(T)
    return T, g / (w + g)


if __name__ == "__main__":
    out = {"about": "Electrolyte NRTL with bound water by another road (validation/python/reference_enrtl.py): ln of the activity of water, ln of the activities of neutral pairs of ions (molality scale), heat in J per kg of water "
           "without that at infinite dilution; boiling points at 101.325 kPa and the mole fraction of the acid in the vapour.", "solutions": [], "boiling": []}
    for m, T in CASES:
        s = Solution(list(m))
        la, act = s.activities(T, m)
        h = s.heat(T, m)
        out["solutions"].append({"molality": m, "T_K": T, "ln_water": round(la, 7), "ln_pairs": {k: round(v, 6) for k, v in neutral(m, act).items()}, "heat_J_kg": round(h, 2)})
        print(m, T, f"ln a_w {la:.6f}", {k: round(v, 5) for k, v in neutral(m, act).items()}, f"heat {h:.1f}")
    # the published coefficients in a mixture, without bound water: are they the derivative of their own Gibbs energy?
    s, m, T = Solution(["Na+", "Ca+2", "Cl-", "NO3-"]), {"Na+": 2.0, "Ca+2": 1.0, "Cl-": 3.0, "NO3-": 1.0}, 298.15
    x, g = s.published(T, 1 / MW, m)
    F = lambda n: (lambda q: q["W"] / MW + sum(v * q[i] for i, v in n.items()))(s.published(T, 1 / MW, n)[1])   # noqa: E731
    d = {i: (F({**m, i: m[i] + 1e-4}) - F({**m, i: m[i] - 1e-4})) / 2e-4 for i in m}
    a = {k: v for k, v in neutral(m, {i: g[i] for i in m}).items()}
    b = {k: v for k, v in neutral(m, d).items()}
    print("published ln gamma against the derivative of its own Gibbs energy, 2 NaNO3-like mixture:", {k: (round(a[k], 4), round(b[k], 4)) for k in a})
    for salt, ms in (("HCl", (3, 7, 12)), ("HNO3", (10, 24, 33)), ("NaOH", (12, 25))):
        for q in ms:
            T, y = boiling(salt, q)
            out["boiling"].append({"salt": salt, "molality": q, "T_K": round(T, 4), "y_acid": round(y, 6)})
            print(salt, q, f"boils at {T - 273.15:.3f} degC, acid in the vapour {y:.5f}")
    if "--write" in sys.argv:
        t = json.dumps(out, indent=1)
        (ROOT / "validation/fixtures/enrtl.json").write_text(t + "\n")
