"""Exchangers with hydrogen-rich gas: a film coefficient from the gas's own properties.

Decision docs/decisions/2026-12-26-09-hydrogen-exchangers.md. RULE below was written and committed BEFORE the collected exchangers
(validation/data/cost/hydrogen-exchangers.json) were compared with it. It is not adjusted afterwards.

Sources of the equations: Lienhard and Lienhard, A Heat Transfer Textbook, 6th ed., version 6.00 (2024), free at https://ahtt.mit.edu/ :
Gnielinski's equation (7.41) and Filonenko's friction factor (7.42), section 7.3; mixtures of gases: viscosity (Wilke) eq. (11.119a, b),
conductivity (Mason and Saxena) eq. (11.119c). Films of the other side and fouling: the same book, Tables 1.1 and 2.3, as in src/cost/sizes.js.
Pure gases: the records of src/data/components.json (low pressure), evaluated here again in Python, independent of the engine.
Units: K, kPa, kW, m, W/(m2 K).

python validation/python/hydrogen_exchangers.py            print the rule at a few states
"""
import json
import math
import os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
R = 8.314462618

RULE = {
    "written": "2026-12-26, before the comparison with the collected exchangers",
    "main": "A",
    "covers": "a gas with 50 mol % hydrogen or more, at 10 bar or more, that is cooled or heated in plain tubes (the limit of 50 % is the one of the warning HYDROGEN_AREA)",
    "A": "same flow as CHEPTA already takes for every gas (Table 1.1: air of 1.2 kg/m3 at 10 m/s in a 20 mm tube, moved with density at the same rho u2 = 120 Pa), "
         "but with the gas's own conductivity, viscosity and heat capacity in Gnielinski's equation. No new setting.",
    "B": "for comparison: the flow that uses a pressure drop of 5 psi on wall friction in 12 m of 20 mm tube. 5 psi: Spath et al., NREL/TP-510-37408 (2005), "
         "table of design parameters, 'Heat exchangers and packed beds = 5 psi'. 12 m: own choice, two passes of 6 m.",
    "table": "for comparison: one row in the table of coefficients, the geometric mean of the printed U of all other sources (the exchanger's own source left out)",
    "both_sides": "films in series with fouling: 0.0003 m2 K/W for a gas as today; the other side exactly as src/cost/sizes.js has it",
    "properties_at": "mean of the inlet and outlet temperature of that side; ideal-gas density and heat capacity",
    "left_out": "Condensation in the gas is not counted (no open source for a method found): the area then comes out on the large side. Corrections for the shell side: none.",
    "pass": "calculated over printed area between 0.5 and 2 for at least 4 of 5 (80 %) of all collected exchangers inside 'covers', from at least two independent sources; "
            "the area is calculated with the printed duty and the printed temperatures",
    "known_before": "The printed coefficients of the methanol paper (HE4 150, HE5 300, HE6 600, HE7 300 W/(m2 K)) and, from the search, those of the NREL reports, a Delft design "
                    "(200) and a Lisbon thesis (50 and 300) had been seen as printed numbers. Nothing had been calculated from them. HE4 and HE5 are the test at the end, never a source.",
}
D_TUBE, RHO_U2, DP_B, L_B = 0.020, 1.2 * 10 ** 2, 5 * 6894.757, 12.0
RF_GAS = 0.0003
MIN_H2, MIN_BAR = 0.5, 10.0


def _json(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return json.load(f)


COMP = _json("src/data/components.json")["components"]


def _record(rec, T):
    c = rec["coefficients"]
    a, b, cc, d, e = (c.get(k, 0.0) for k in "ABCDE")
    if rec["equation"] == "DIPPR102":
        return a * T ** b / (1 + cc / T + d / T ** 2)
    if rec["equation"] == "DIPPR107":
        return a + b * ((cc / T) / math.sinh(cc / T)) ** 2 + d * ((e / T) / math.cosh(e / T)) ** 2
    if rec["equation"] == "DIPPR100":
        return a + T * (b + T * (cc + T * (d + T * e)))
    raise ValueError(rec["equation"])


def gas(z, T, P_kPa):
    """Properties of a gas mixture {id: mole share}: rho, mu, k, cp (J/(kg K)), M (g/mol)."""
    s = sum(z.values())
    z = {i: v / s for i, v in z.items() if v > 0}
    p = {i: COMP[i]["properties"] for i in z}
    mu = {i: _record(p[i]["vapourViscosity"], T) for i in z}
    k = {i: _record(p[i]["vapourThermalConductivity"], T) for i in z}
    M = {i: COMP[i]["MW"] for i in z}
    den = {i: sum(z[j] * (1 + math.sqrt(mu[i] / mu[j]) * (M[j] / M[i]) ** 0.25) ** 2 / math.sqrt(8 * (1 + M[i] / M[j])) for j in z) for i in z}
    Mm = sum(z[i] * M[i] for i in z)
    cp = sum(z[i] * _record(p[i]["idealGasHeatCapacity"], T) for i in z)
    return {"rho": Mm * P_kPa / (R * T), "mu": sum(z[i] * mu[i] / den[i] for i in z), "k": sum(z[i] * k[i] / den[i] for i in z), "cp": 1000 * cp / Mm, "M": Mm}


def friction(Re):
    return (1.82 * math.log10(Re) - 1.64) ** -2


def gnielinski(g, u, D=D_TUBE):
    Re, Pr = g["rho"] * u * D / g["mu"], g["mu"] * g["cp"] / g["k"]
    f = friction(Re)
    Nu = f / 8 * (Re - 1000) * Pr / (1 + 12.7 * math.sqrt(f / 8) * (Pr ** (2 / 3) - 1))
    return {"h": Nu * g["k"] / D, "Re": Re, "Pr": Pr, "u": u}


def film(z, T, P_kPa, rule="A"):
    g = gas(z, T, P_kPa)
    u = math.sqrt(RHO_U2 / g["rho"])
    if rule == "B":
        for _ in range(60):
            f = friction(g["rho"] * u * D_TUBE / g["mu"])
            u = math.sqrt(2 * DP_B * D_TUBE / (f * L_B * g["rho"]))
    return {**g, **gnielinski(g, u)}


# ---- the sides as src/cost/sizes.js has them today
HT = _json("src/data/heat-transfer.json")
FILM = {r["id"]: r["h"] for r in HT["film"]["rows"]}
SIDES = {"water": (FILM["forced-water-tube"] * 0.1 ** 0.8, 0.0004), "organic liquid": (FILM["forced-organic-tube"] * (1 / 3) ** 0.8, 0.0002),
         "boiling": (FILM["boil-kettle"], 0.0002), "condensing steam": (FILM["cond-steam"], 0.0001)}


def resistance(side, rule):
    """side: a name of SIDES or {"z": {...}, "T_K": mean, "P_kPa": ...}. rule: "today", "A" or "B"."""
    if isinstance(side, str):
        h, rf = SIDES[side]
        return 1 / h + rf
    z, total = side["z"], sum(side["z"].values())
    if rule != "today" and z.get("hydrogen", 0) / total >= MIN_H2:
        return 1 / film(z, side["T_K"], side["P_kPa"], rule)["h"] + RF_GAS
    rho = gas(z, side["T_K"], side["P_kPa"])["rho"]
    return 1 / (FILM["forced-gas-tube"] * math.sqrt(rho / 1.2) ** 0.8) + RF_GAS


def overall(hot, cold, rule="A"):
    return 1 / (resistance(hot, rule) + resistance(cold, rule))


def lmtd(h1, h2, c1, c2):
    a, b = h1 - c2, h2 - c1
    return a if abs(a - b) < 1e-9 * abs(a) else (a - b) / math.log(a / b)


if __name__ == "__main__":
    air = gas({"nitrogen": 0.79, "oxygen": 0.21}, 293.15, 101.325)
    print("air at 10 m/s, 20 mm: h = %.1f (Table 1.1 prints 45)" % gnielinski(air, 10)["h"])
    for h2 in (1.0, 0.75, 0.5):
        for bar in (10, 30, 70):
            z = {"hydrogen": h2, "nitrogen": 1 - h2}
            a, b = film(z, 400, 100 * bar), film(z, 400, 100 * bar, "B")
            print(f"H2 {h2:.2f} in N2, {bar:3d} bar, 400 K: k {a['k']:.3f}  Pr {a['Pr']:.2f}  A: {a['u']:4.1f} m/s h {a['h']:5.0f}   B: {b['u']:4.1f} m/s h {b['h']:5.0f}")
