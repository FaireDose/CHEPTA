"""
Independent reference for the inside of an exchanger's tubes (src/units/tube-side.js; proposal 0031, step B1), written anew from
Lienhard and Lienhard, A Heat Transfer Textbook, 6th ed. (2024), eqns. (7.26), (7.29), (7.41)-(7.42), (7.44)-(7.47), (11.119),
and the Pipe's sources for the friction. It stops with an error where a check on itself fails:

- Gnielinski against the open `ht` library, Colebrook (solved here by brentq) and Churchill against `fluids` (both MIT); `fluids` has no
  Filonenko, so that is compared with a smooth tube by Colebrook (within 3 % from Re 1e4);
- the laminar mean (7.29) against the mean of the book's local values (7.28), integrated here;
- Li's rule against `chemicals.DIPPR9I`, the same rule in the open chemicals library, with its printed example;
- Mason and Saxena against the book's air, Example 11.17, pp. 697-699: 0.02531 W/(m K). The example says that it takes the tabled
  conductivities, but its result is that of the calculated ones beside them (the tabled ones give 0.02603);
- Example 7.3, pp. 371-372, to the printed digits.

Then it writes validation/fixtures/tube-side.json: single tubes with given properties, and water at several temperatures with
CoolProp's IAPWS formulations (the engine has its own records there).

Usage: python validation/python/reference_tube_side.py     (a few seconds; needs scipy, CoolProp, ht, fluids, chemicals)
"""
import json
import math
from pathlib import Path

import CoolProp.CoolProp as CP
import fluids
import ht
from chemicals.thermal_conductivity import DIPPR9I
from scipy.integrate import quad
from scipy.optimize import brentq

OUT = Path(__file__).resolve().parents[1] / "fixtures" / "tube-side.json"


def close(a, b, rel, what):
    assert abs(a / b - 1) <= rel, f"{what}: {a} against {b}"


def filonenko(Re):
    return (1.82 * math.log10(Re) - 1.64) ** -2


def gnielinski(Re, Pr):
    f = filonenko(Re)
    return (f / 8) * (Re - 1000) * Pr / (1 + 12.7 * math.sqrt(f / 8) * (Pr ** (2 / 3) - 1))


def laminar_mean(Gz):
    return 3.657 / math.tanh(2.264 / Gz ** (1 / 3) + 1.7 / Gz ** (2 / 3)) + 0.0499 * Gz * math.tanh(1 / Gz)


def laminar_local(Gz):   # (7.28)
    return 3.657 + 0.2362 * Gz ** 0.488 * math.exp(-57.2 / Gz) if Gz <= 1000 else 1.077 * Gz ** (1 / 3) - 0.7


def friction(Re, rough):
    if Re < 2000:
        return 64 / Re
    if Re > 3500:
        return brentq(lambda f: 1 / math.sqrt(f) + 2 * math.log10(rough / 3.7 + 2.51 / (Re * math.sqrt(f))), 1e-3, 1)
    a = (2.457 * math.log(1 / ((7 / Re) ** 0.9 + 0.27 * rough))) ** 16
    return 8 * ((8 / Re) ** 12 + (a + (37530 / Re) ** 16) ** -1.5) ** (1 / 12)


def film(c):
    """h and the pressure drop of case c (SI, one phase, given properties)."""
    D, L, n, passes = c["D"], c["L"], c["per_pass"], c["passes"]
    u = c["mass_kg_s"] / (c["rho"] * n * math.pi * D * D / 4)
    Re, Pr = c["rho"] * u * D / c["mu"], c["mu"] * c["cp"] / c["k"]
    f, hot = friction(Re, c["rough"] / D), c["Tw"] > c["T"]
    if Re < 2300:
        Nu = laminar_mean(Re * Pr * D / L)
    else:
        Nu = gnielinski(Re, Pr)
        if c["gas"]:
            ratio = c["T"] / c["Tw"]
            Nu, f = Nu * (ratio ** 0.47 if hot else 1), f * ratio ** 0.23
        else:
            ratio = c["mu"] / c["mu_wall"]
            Nu *= ratio ** (0.11 if hot else 0.25)
            f *= (7 - ratio) / 6 if hot else ratio ** -0.24
    head = c["rho"] * u * u / 2000
    return {"Re": Re, "Pr": Pr, "Nu": Nu, "h": Nu * c["k"] / D, "f": f, "u": u, "friction_kPa": f * passes * L / D * head, "returns_kPa": f * 50 * (passes - 1) * head}


def mason_saxena(x, k, mu, M):
    out = 0
    for i in range(len(x)):
        s = sum(x[j] * (1 + math.sqrt(mu[i] / mu[j]) * (M[j] / M[i]) ** 0.25) ** 2 / (2 * math.sqrt(2) * math.sqrt(1 + M[i] / M[j])) for j in range(len(x)))
        out += x[i] * k[i] / s
    return out


def checks():
    for Re in (2300, 3000, 1e4, 1e5, 1e6, 5e6):
        if Re >= 1e4:
            close(filonenko(Re), fluids.friction.Colebrook(Re, 0), 0.03, "Filonenko against a smooth tube by Colebrook")
        for Pr in (0.6, 0.71, 7, 100, 1e4):
            close(gnielinski(Re, Pr), ht.conv_internal.turbulent_Gnielinski(Re=Re, Pr=Pr, fd=filonenko(Re)), 1e-12, "Gnielinski")
        for rough in (0, 1e-4, 1e-2):
            if Re > 3500:
                close(friction(Re, rough), fluids.friction.Colebrook(Re, rough), 1e-9, "Colebrook")
    close(friction(2500, 1e-4), fluids.friction.Churchill_1977(2500, 1e-4), 1e-9, "Churchill")
    for Gz in (1, 10, 50, 200, 1000, 1e4):
        # mean over the tube of the local values: at the fraction s of the length the local Graetz number is Gz/s
        near = quad(lambda s: laminar_local(Gz / s), 0, min(1, Gz / 1000))[0]
        rest = quad(lambda s: laminar_local(Gz / s), min(1, Gz / 1000), 1)[0]
        close(laminar_mean(Gz), near + rest, 0.02, f"laminar mean at Gz {Gz}")
    x, V, k = [.682, .318], [1.723e-2, 7.338e-2], [.6037, .1628]
    v = [a * b for a, b in zip(x, V)]
    li = sum(a * b * 2 / (1 / p + 1 / q) for a, p in zip(v, k) for b, q in zip(v, k)) / sum(v) ** 2
    close(li, DIPPR9I(x, V, k), 1e-12, "Li")
    li_case = {"x": x, "V": V, "k": k, "result": li}
    x, M, mu = [.7808, .2095, .0093], [28.01, 32.00, 39.95], [1.789e-5, 2.065e-5, 2.29e-5]
    k_air = [.02525, .02583, .01785]
    air = {"x": x, "M": M, "mu": mu, "k": k_air, "result": mason_saxena(x, k_air, mu, M)}
    close(air["result"], .02531, 0.001, "air")
    return {"li": li_case, "air": air}


BOOK = dict(name="Lienhard and Lienhard, Example 7.3", D=.12, L=10, per_pass=1, passes=1, rough=0, mass_kg_s=21.5, rho=988, mu=5.54e-4, mu_wall=3.16e-4, k=.642, cp=3.61 * .642 / 5.54e-4, T=323.15, Tw=363.15, gas=False)
TUBES = dict(D=.0157, L=4.88, per_pass=100, passes=4, rough=1.5e-6)
GIVEN = [
    BOOK,
    dict(TUBES, name="oil, laminar, two passes", passes=2, mass_kg_s=20, rho=870, mu=.05, mu_wall=.03, k=.13, cp=2100, T=350, Tw=380, gas=False),
    dict(TUBES, name="organic liquid, laminar, short tubes", L=1.2, mass_kg_s=4, rho=870, mu=2e-3, mu_wall=2.4e-3, k=.13, cp=2000, T=330, Tw=310, gas=False),
    dict(TUBES, name="between laminar and turbulent", mass_kg_s=6, rho=850, mu=1.7e-3, mu_wall=1.2e-3, k=.13, cp=2000, T=330, Tw=360, gas=False),
    dict(TUBES, name="organic liquid, cooled", mass_kg_s=30, rho=850, mu=5e-4, mu_wall=8e-4, k=.13, cp=2000, T=380, Tw=330, gas=False),
    dict(TUBES, name="gas, heated", mass_kg_s=.6, rho=5, mu=2e-5, mu_wall=None, k=.03, cp=1040, T=350, Tw=500, gas=True),
    dict(TUBES, name="gas, cooled", mass_kg_s=.6, rho=5, mu=2.5e-5, mu_wall=None, k=.04, cp=1060, T=500, Tw=330, gas=True),
]


def water(T, Tw, P=5e5):
    p = lambda out, t: CP.PropsSI(out, "T", t, "P", P, "Water")
    return dict(TUBES, name=f"water at {T - 273.15:.0f} degC", mass_kg_s=30, rho=p("D", T), mu=p("V", T), mu_wall=p("V", Tw), k=p("L", T), cp=p("C", T), T=T, Tw=Tw, gas=False)


if __name__ == "__main__":
    own = checks()
    b = film(BOOK)
    assert round(b["u"], 3) == 1.924 and abs(b["Nu"] - 1570) < 5 and abs(b["h"] - 8400) < 50 and round(filonenko(b["Re"]), 4) == .0136, b
    assert abs(filonenko(b["Re"]) * (7 - 554 / 316) / 6 - .0119) < 5e-5   # the example prints 1.75 for the ratio, and 1.74 where it is used
    doc = {"_about": "Written by validation/python/reference_tube_side.py; do not edit by hand.",
           "given": [dict(c, result=film(c)) for c in GIVEN],
           "water": [dict(c, result=film(c)) for c in (water(T, T + 15) for T in (283.15, 303.15, 323.15, 353.15, 393.15))],
           "li": own["li"], "air": own["air"]}
    OUT.write_text(json.dumps(doc, indent=1) + "\n")
    for c in doc["given"] + doc["water"]:
        r = c["result"]
        print(f"{c['name']:42s} Re {r['Re']:9.0f} Nu {r['Nu']:7.1f} h {r['h']:7.0f} dP {r['friction_kPa'] + r['returns_kPa']:.3f} kPa")
