"""Columns with ions solved a second time and in another way than src/units/columns/ion-stages.js: the independent reference of
proposal 0035, step E9.

    python validation/python/reference_ion_columns.py            # solve the cases and print them (about a minute)
    python validation/python/reference_ion_columns.py --write    # and write validation/fixtures/ion_columns.json (test/ion-columns.test.js)

Absorbers and strippers: one stage after the other as an adiabatic flash of what enters it (the liquid from above, the gas from below), down and up the column
again and again until nothing changes. The distillation: stage by stage from the top, as Sorel did it by hand: the vapour that rises to a stage gives the
liquid it is at equilibrium with (its dew point), and the balances around the top give the next vapour; the one unknown, the acid in the distillate, is searched
until the balance of the acid closes at the bottom. The JavaScript solves all stages at once with Newton's method and exact derivatives.

Properties: ions from reference_ph.py, activities from reference_pitzer.py, pressures from reference_flash.py, heats added up species by species in
reference_electrolyte_heats.py, water, nitrogen, ammonia and carbon dioxide gas from CoolProp. Units: mol, K, kPa, J.
"""
import json
import math
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

import numpy as np
from CoolProp.CoolProp import PropsSI
from scipy.integrate import quad
from scipy.optimize import brentq

sys.path.insert(0, str(Path(__file__).resolve().parent))
import reference_electrolyte_heats as heats   # noqa: E402
from reference_flash import GASES, ln_k, pressures   # noqa: E402
from reference_ph import IONS   # noqa: E402
from reference_pitzer import MW, R, T0   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
VOLATILE = ["H2O", "HCl", "HNO3", "ammonia", "CO2", "SO2", "nitrogen"]
FLUID = {"SO2": "SulfurDioxide", "ammonia": "Ammonia", "CO2": "CO2", "nitrogen": "Nitrogen"}
ION = {"HCl": "Cl-", "HNO3": "NO3-"}
ideal = lru_cache(None)(lambda fluid, T: PropsSI("HMOLAR", "T", T, "D", 1e-6, fluid) - PropsSI("HMOLAR", "T", T0, "D", 1e-6, fluid))


@lru_cache(None)
def h_gas(k, T):
    """J/mol of the ideal gas, on the zeros of reference_electrolyte_heats.py; steam as the steam tables have it at saturation, 0.5 % less than the ideal gas at 100 degC"""
    if k == "H2O":
        return (PropsSI("HMOLAR", "T", T, "Q", 1, "Water") - PropsSI("H", "T", T0, "P", 101325, "Water") * MW)
    if k in FLUID:
        return ideal(FLUID[k], T)
    g, q = GASES[{"HCl": "hydrogen-chloride", "HNO3": "nitric-acid"}[k]], IONS["heat"]["ions"][ION[k]]   # dH: from the solution to the gas, as in ln_k
    return q["h0_J_mol"] + g["dH_J_mol"] + quad(lambda t: g["Cp_gas_J_molK"], T0, T)[0]


_standard = heats.standard


@lru_cache(None)
def standard(s, T):
    if s == "NH3":
        return ideal("Ammonia", T) - R * T * T * (ln_k("ammonia", T + 0.05) - ln_k("ammonia", T - 0.05)) / 0.1
    if s == "NH4+":
        return standard("NH3", T) - heats.heat_of(heats.REACTIONS["ammonia"], T)
    return _standard(s, T)


heats.standard = standard


def h_liquid(l, T):
    """J of the liquid; a little dissolved nitrogen counts as the gas it was"""
    n2 = l.get("nitrogen", 0)
    return heats.enthalpy({k: v for k, v in l.items() if k != "nitrogen"}, T) + n2 * h_gas("nitrogen", T)


def h_vapour(v, T):
    return sum(x * h_gas(k, T) for k, x in v.items())


def flash(n, H, P, start):
    """Adiabatic flash of n with the enthalpy H; start: { T, x: ln(vapour / liquid) of each volatile component }"""
    vol = [k for k in n if k in VOLATILE]

    def state(u):
        l, v = dict(n), {}
        for k, x in zip(vol, u[1:]):
            l[k], v[k] = n[k] / (1 + math.exp(x)), n[k] / (1 + math.exp(-x))
        return 100 * u[0], l, v

    def f(u):
        T, l, v = state(u)
        p, V = pressures(l, T)[0], sum(v.values())
        return [(h_liquid(l, T) + h_vapour(v, T) - H) / (4e4 * V)] + [math.log(p[k] * V / (v[k] * P)) for k in vol]
    u, y = np.array([start["T"] / 100] + [start["x"][k] for k in vol]), None
    y = np.array(f(u))
    for _ in range(60):   # Newton with numerical slopes and short steps
        if np.abs(y).max() < 1e-9:
            break
        J = np.array([(np.array(f(u + d)) - y) / 1e-6 for d in 1e-6 * np.eye(len(u))]).T
        du = np.linalg.solve(J, -y)
        t = min(1, 0.08 / abs(du[0]), 2 / np.abs(du[1:]).max())
        while t > 1e-4:
            try:
                new = np.array(f(u + t * du))
                if np.linalg.norm(new) < np.linalg.norm(y) or t < 1e-3:
                    break
            except (RuntimeError, ValueError, OverflowError):
                pass
            t /= 2
        u, y = u + t * du, new
    if np.abs(y).max() > 1e-7:
        raise RuntimeError(f"a stage did not converge: {y}")
    T, l, v = state(u)
    return {"T": float(T), "x": dict(zip(vol, map(float, u[1:]))), "l": l, "v": v}


def cascade(c):
    """A column of adiabatic stages; c: N, P, feeds {stage: (n, H)}, duty of the last stage"""
    N, feeds = c["N"], c["feeds"]
    S = [dict(c["start"], l=c["liquid"][0], v=(c["gas"] or [{"H2O": c["duty"] / 4.1e4}])[0]) for _ in range(N)]   # the feeds run through the column
    for sweep in range(400):
        change = 0
        for j in [*range(N), *range(N - 2, 0, -1)]:
            n, H = {}, c.get("duty", 0) if j == N - 1 else 0
            parts = [feeds[j]] if j in feeds else []
            if j:
                parts.append((S[j - 1]["l"], h_liquid(S[j - 1]["l"], S[j - 1]["T"])))
            if j < N - 1:
                parts.append((S[j + 1]["v"], h_vapour(S[j + 1]["v"], S[j + 1]["T"])))
            for q, h in parts:
                H += h
                for k, x in q.items():
                    n[k] = n.get(k, 0) + x
            old = S[j]
            start = {"T": old["T"], "x": {k: old["x"].get(k, 0) for k in n if k in VOLATILE}}
            S[j] = flash(n, H, c["P"], start)
            change = max([change, abs(S[j]["T"] - old["T"])] + [abs(x / old["l"].get(k, 1e-30) - 1) for k, x in S[j]["l"].items()])
        if change < 1e-8:
            return S, sweep + 1
    raise RuntimeError(f"no convergence: {change}")


class TooMuch(Exception):
    """More acid in a vapour than any liquid here gives: the guess of the distillate was too high"""


class TooLittle(Exception):
    """Less acid came down than the bottom needs: the guess of the distillate was too low"""


def dew(y, P, start):
    """Molality of the acid and temperature of the liquid at equilibrium with a vapour of water and a share y of acid"""
    memory = {}

    def boil(q):
        """ln of the acid's pressure over what the vapour has, for exp(q) mol/kg at its boiling point"""
        l = {"H2O": 1 / MW, "HNO3": math.exp(q)}
        T = memory[q] = brentq(lambda t: sum(pressures(l, t)[0].values()) - P, 366, 382, xtol=1e-6)
        return math.log(pressures(l, T)[0]["HNO3"] / (y * P))
    lo, hi = math.log(start) - 0.2, math.log(start) + 0.2
    while boil(lo) > 0:
        lo -= 1
    while boil(hi) < 0:
        hi += 0.5
        if hi > math.log(12):
            raise TooMuch
    q = brentq(boil, lo, hi, xtol=1e-7)
    boil(q)
    return math.exp(q), memory[q]


def distillation(c):
    """Total condenser, N stages with condenser and reboiler, the feed on stage f, reflux ratio, distillate rate"""
    N, P, D, RR, (water, acid), Tf = c["N"], c["P"], c["D"], c["R"], c["feed"], c["T_feed"]
    hF, f = h_liquid({"H2O": water, "HNO3": acid}, Tf), c["f"] - 1

    def liquid(L, m):   # L mol of a liquid with m mol/kg
        x = m * MW / (1 + m * MW)
        return {"H2O": L * (1 - x), "HNO3": L * x}

    def march(d):
        xD = d / D
        mD = xD / (1 - xD) / MW
        TD = brentq(lambda t: sum(pressures(liquid(1, mD), t)[0].values()) - P, 340, 380, xtol=1e-11)
        hD = h_liquid(liquid(D, mD), TD)
        out = [{"T": TD, "m": mD, "L": RR * D, "V": 0}]
        V, y, start = (RR + 1) * D, xD, mD * 30
        m, T = dew(y, P, start)
        Qc = V * ((1 - y) * h_gas("H2O", T) + y * h_gas("HNO3", T)) - (RR + 1) * hD
        for j in range(1, N):
            out.append({"T": T, "m": m, "V": V})
            if m > 7:
                return out, acid   # far more acid than there is: the search went too high
            if j == N - 1:
                break
            fed = j >= f

            feed_n, feed_H = (water + acid, hF) if fed else (0, 0)
            L, h1, old = out[-2]["L"] + (feed_n if j == f else 0), h_liquid(liquid(1, m), T), 0
            while abs(L - old) > 1e-7 * L:   # the balances around the top give the liquid, once the enthalpy of the vapour below is known
                old = L
                V2 = L + D - feed_n
                y2 = (liquid(L, m)["HNO3"] + d - (acid if fed else 0)) / V2
                if y2 <= 0:
                    raise TooLittle
                m2, T2 = dew(y2, P, m * 1.3)
                H2 = (1 - y2) * h_gas("H2O", T2) + y2 * h_gas("HNO3", T2)
                L = (hD + Qc - feed_H - (D - feed_n) * H2) / (H2 - h1)
            out[-1]["L"] = L
            V, y, m, T = V2, y2, m2, T2
        B = water + acid - D
        out[-1]["L"] = B
        return out, liquid(B, m)["HNO3"] + d - acid

    def miss(d):
        try:
            return march(d)[1] / acid
        except TooMuch:
            return 1.0
        except TooLittle:
            return -1.0
    lo, hi = c["search"]
    d = math.exp(brentq(lambda q: miss(math.exp(q)), math.log(lo), math.log(hi), xtol=1e-5))
    out = march(d)[0]
    for s in out:
        s["l"] = liquid(s["L"], s["m"])
    return out, d


def liquid_feed(n, t):
    return n, h_liquid(n, t)


def gas_feed(n, t):
    return n, h_vapour(n, t)


W = 1 / MW   # 1 kg of water
CASES = {
    "HCl absorber": {"N": 4, "P": 110.0, "liquid": ({"H2O": W}, 298.15), "gas": ({"nitrogen": 30.0, "HCl": 4.0}, 313.15), "start": {"T": 325.0, "x": {"H2O": -1.5, "HCl": -8.0, "nitrogen": 10.0}}},
    "CO2 in caustic": {"N": 3, "P": 120.0, "liquid": ({"H2O": W, "NaOH": 1.0}, 303.15), "gas": ({"nitrogen": 8.0, "CO2": 0.8, "H2O": 0.2}, 308.15), "start": {"T": 308.0, "x": {"H2O": -4.0, "CO2": -8.0, "nitrogen": 9.0}}},
    "SO2 in strong caustic": {"N": 3, "P": 110.0, "liquid": ({"H2O": W, "NaOH": 3.0, "SO2": 1.5}, 318.15), "gas": ({"nitrogen": 30.0, "SO2": 0.9, "H2O": 3.0}, 328.15), "start": {"T": 325.0, "x": {"H2O": -2.8, "SO2": -4.0, "nitrogen": 10.0}}},
    "ammonia stripper": {"N": 5, "P": 101.325, "liquid": ({"H2O": W, "ammonia": 0.5, "NaCl": 0.5, "NaOH": 0.1}, 363.15), "gas": None, "duty": 3.0e5, "start": {"T": 373.0, "x": {"H2O": -2.5, "ammonia": 0.0}}},
    "nitric acid distillation": {"N": 5, "f": 3, "P": 90.0, "feed": (W, 1.0), "T_feed": 370.0, "D": 0.75 * W, "R": 0.5, "search": (1e-7, 1e-6)},
}


def run(name):
    c = CASES[name]
    if "f" in c:
        S, d = distillation(c)
        return name, {"stages": [{"T_K": s["T"], "liquid_mol": s["l"], "vapour_mol": s["V"]} for s in S], "distillate_acid_mol": d}
    feeds = {0: liquid_feed(*c["liquid"])}
    if c["gas"]:
        feeds[c["N"] - 1] = gas_feed(*c["gas"])
    S, sweeps = cascade({**c, "feeds": feeds})
    return name, {"sweeps": sweeps, "stages": [{"T_K": s["T"], "pH": pressures(s["l"], s["T"])[1], "liquid_mol": s["l"], "vapour_mol": s["v"]} for s in S]}


def main():
    names = [a for a in sys.argv[1:] if a in CASES] or list(CASES)
    with ProcessPoolExecutor() as pool:
        done = dict(pool.map(run, names))
    for name, r in done.items():
        print(name, r.get("sweeps", ""))
        for s in r["stages"]:
            print(f"   {s['T_K'] - 273.15:8.4f} degC  pH {s.get('pH', float('nan')):7.4f}  liquid", {k: float(f"{v:.6g}") for k, v in s["liquid_mol"].items()}, " vapour", s["vapour_mol"] if isinstance(s["vapour_mol"], (int, float)) else {k: float(f"{v:.6g}") for k, v in s["vapour_mol"].items()})
    if "--write" in sys.argv:
        doc = {"about": "Columns with ions, solved by validation/python/reference_ion_columns.py with the Pitzer numbers. mol, K, kPa, J. The first stage is the top; input: what was fed.", "cases": [{"name": k, "input": {a: b for a, b in CASES[k].items() if a not in ("start", "search")}, **done[k]} for k in names]}
        (ROOT / "validation/fixtures/ion_columns.json").write_text(json.dumps(doc, indent=1) + "\n")


if __name__ == "__main__":
    main()
