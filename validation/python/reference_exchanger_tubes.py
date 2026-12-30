"""
Independent reference for exchangers with a calculated tube side (src/units/exchanger-tubes.js; proposal 0031, step B2), written anew from Lienhard and
Lienhard, A Heat Transfer Textbook, 6th ed. (2024), eqns. (2.22), (2.33), (2.36), (7.26), (7.29), (7.41)-(7.47), and the friction of reference_tube_side.py.

It does not use zones: the area is the integral of dQ / (U (T_hot - T_cold)) over the heat, by adaptive quadrature, with the wall temperature found by brentq at
every point. Water by CoolProp (IAPWS-95 and its transport equations; the engine has IAPWS-IF97), counterflow. The laminar coefficient depends on the
length of the tubes, so the length is a root of its own. The two published examples are repeated with their own numbers.

Usage: python validation/python/reference_exchanger_tubes.py     (some seconds; needs scipy, CoolProp and the modules of reference_tube_side.py)
Writes validation/fixtures/exchanger-tubes.json.
"""
import json
import math
from pathlib import Path

import CoolProp.CoolProp as CP
from scipy.integrate import quad
from scipy.optimize import brentq

from reference_tube_side import friction, gnielinski, laminar_mean

OUT = Path(__file__).resolve().parents[1] / "fixtures" / "exchanger-tubes.json"
K = 273.15


def water(T, P):
    g = lambda k: CP.PropsSI(k, "T", T, "P", P * 1000, "Water")
    return {"rho": g("D"), "mu": g("V"), "cp": g("C"), "k": g("L")}


def film(p, muw, hot_wall, G, Di, L, rough):
    """Coefficient on the inner surface, friction factor."""
    Re, Pr = G * Di / p["mu"], p["mu"] * p["cp"] / p["k"]
    f = friction(Re, rough / Di)
    if Re < 2300:
        return laminar_mean(Re * Pr * Di / L) * p["k"] / Di, f, Re
    r = p["mu"] / muw
    c = min(max(r, 0.5), 3)
    return gnielinski(Re, Pr) * r ** (0.11 if hot_wall else 0.25) * p["k"] / Di, f * ((7 - c) / 6 if hot_wall else c ** -0.24), Re


def exchanger(c):
    """Water in the tubes; the other side water in counterflow, or one temperature."""
    P, m = c["P_kPa"], c["flow_kg_h"] / 3600
    h = lambda T, P=P: CP.PropsSI("H", "T", T, "P", P * 1000, "Water") / 1000
    T_of = lambda H, P: CP.PropsSI("T", "H", H * 1000, "P", P * 1000, "Water")
    heats = c["T_out_K"] > c["T_in_K"]
    Q = m * abs(h(c["T_out_K"]) - h(c["T_in_K"]))
    G = m / (c["per_pass"] * math.pi * c["Di"] ** 2 / 4)
    ratio, sign = c["Do"] / c["Di"], 1 if heats else -1
    fixed = c["Rf_in"] * ratio + c["Do"] * math.log(ratio) / 2 / c["k_wall"] + c["Rf_out"] + 1 / c["h_shell"]

    def other(q):   # q: the heat the tubes' water has exchanged; the shell side meets it in counterflow
        if "T_shell_K" in c:
            return c["T_shell_K"]
        Ps, a, b = c["P_shell_kPa"], c["Ts_in_K"], c["Ts_out_K"]
        ms = Q / abs(h(a, Ps) - h(b, Ps))
        return T_of(h(a, Ps) - sign * (Q - q) / ms, Ps)

    def at(q, L):
        T = T_of(h(c["T_in_K"]) + sign * q / m, P)
        To = other(q)
        p = water(T, P)

        def gap(e):
            Tw = T + (To - T) * e
            R = ratio / film(p, water(Tw, P)["mu"], heats, G, c["Di"], L, c["rough"])[0]
            return R / (R + fixed) - e
        e = brentq(gap, 1e-9, 1 - 1e-9, xtol=1e-12)
        hi, f, Re = film(p, water(T + (To - T) * e, P)["mu"], heats, G, c["Di"], L, c["rough"])
        dA = 1000 * (ratio / hi + fixed) / abs(To - T)   # m2 per kW
        return dA, f * G * G / 2 / p["rho"] / 1000, Re, ratio / hi / (ratio / hi + fixed)

    Re = lambda q: at(q, 5)[2] - 2300
    cut = [brentq(Re, 0, Q)] if Re(0) * Re(Q) < 0 else []
    ends = [0, *cut, Q]
    over = lambda g: sum(quad(g, a + 1e-9 * Q, b - 1e-9 * Q, epsrel=1e-7)[0] for a, b in zip(ends, ends[1:]))
    per = math.pi * c["Do"] * c["per_pass"] * c["passes"]
    L = brentq(lambda L: over(lambda q: at(q, L)[0]) / per - L, 0.05, 400, xtol=1e-8)
    A = per * L
    dyn = lambda i, g: over(lambda q: at(q, L)[0] * g(at(q, L)[1])) / A
    v2 = dyn(1, lambda x: x)   # the mean of f G2/(2 rho), over the area
    return {"duty_kW": Q, "area_m2": A, "length_m": L, "friction_kPa": v2 * c["passes"] * L / c["Di"], "returns_kPa": v2 * 50 * (c["passes"] - 1),
            "tube_share": over(lambda q: at(q, L)[0] * at(q, L)[3]) / A, "cut_kW": cut}


TUBE = {"Di": 0.0157, "Do": 0.01905, "rough": 1.5e-6, "k_wall": 60.0}
CASES = [
    {"name": "cold water in the tubes, one temperature outside", "T_in_K": 293.15, "T_out_K": 333.15, "P_kPa": 400, "flow_kg_h": 60000, "per_pass": 50, "passes": 4, "h_shell": 8000, "Rf_in": 2e-4, "Rf_out": 1e-4, "T_shell_K": 393.15},
    {"name": "hot water in the tubes against cooling water", "T_in_K": 363.15, "T_out_K": 318.15, "P_kPa": 400, "flow_kg_h": 40000, "per_pass": 60, "passes": 1, "h_shell": 2500, "Rf_in": 0, "Rf_out": 2e-4, "Ts_in_K": 298.15, "Ts_out_K": 313.15, "P_shell_kPa": 101.325},
    {"name": "slow water that passes Reynolds number 2300", "T_in_K": 288.15, "T_out_K": 343.15, "P_kPa": 300, "flow_kg_h": 6000, "per_pass": 90, "passes": 1, "h_shell": 5000, "Rf_in": 0, "Rf_out": 0, "T_shell_K": 393.15},
    {"name": "laminar water only", "T_in_K": 288.15, "T_out_K": 323.15, "P_kPa": 300, "flow_kg_h": 1500, "per_pass": 60, "passes": 2, "h_shell": 5000, "Rf_in": 1e-4, "Rf_out": 0, "T_shell_K": 373.15},
]

if __name__ == "__main__":
    out = []
    for c in CASES:
        c = {**TUBE, **c}
        out.append({"case": c, "result": exchanger(c)})
        print(c["name"], out[-1]["result"])
    OUT.write_text(json.dumps({"_source": "validation/python/reference_exchanger_tubes.py (CoolProp " + CP.get_global_param_string("version") + ")", "cases": out}, indent=1) + "\n")
