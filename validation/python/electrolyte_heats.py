"""Heats of salts, acids and bases in water (proposal 0035, step E5): the temperature terms of the Pitzer numbers and the heat capacities of
the ions, fitted to the measured heats of validation/data/electrolytes/heats_measured.json. Called by electrolyte_data.py, which writes
src/data/pitzer.json and src/data/ions.json.

    python validation/python/electrolyte_heats.py        # every fit with its deviations, and the same fit with half of the heats held back

Heat content of a solution with one salt, per mol of salt, zero at infinite dilution, and its heat capacity:
    phi_L  = -R T^2 d(g/m)/dT      g = Gex/(R T) of 1 kg of water (src/thermo/electrolyte/pitzer.js)
    phi_Cp = Cp0(T) + d phi_L / dT
A number of the model changes with temperature as P(T) = P0 + a1 (1/T - 1/T0) + a2 ln(T/T0), so -T^2 dP/dT = a1 - a2 T: the heat is a straight
line in T and its heat capacity is constant. This form was chosen because it stays tame outside the data (Hovey, Pitzer and Rard 1991 found it as
good as any other for Na2SO4 from 0 to 100 degC). P0, the value at 25 degC, is never touched here: activities at 25 degC stay as they are.

Heat capacity of an ion at infinite dilution, J/(mol K): c + b (1/(T - 228)^2 - 1/(T0 - 228)^2) + d (1/(600 - T) - 1/(600 - T0)); H+ is zero
at every temperature. The curve of NaCl (Pitzer, Peiper and Busey 1984) is known to 300 degC; Cl-, Br- and NO3- take its shape, checked with NaBr and
LiCl from 5 to 120 degC. OH- follows from the dissociation of water.
"""
import copy
import json
import math
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from CoolProp.CoolProp import PropsSI
from scipy.integrate import quad
from scipy.optimize import brentq, least_squares

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reference_pitzer import MW, R, T0, Pitzer, a_phi   # noqa: E402

DATA = Path(__file__).resolve().parents[2] / "validation" / "data" / "electrolytes"
CAL, B = 4.184, 1.2
THETA, TOP = 228.0, 600.0
SALTS = {"HCl": ("H+", "Cl-"), "HNO3": ("H+", "NO3-"), "HBr": ("H+", "Br-"), "NH4Cl": ("NH4+", "Cl-"), "NH4NO3": ("NH4+", "NO3-"), "LiOH": ("Li+", "OH-"),
         "LiCl": ("Li+", "Cl-"), "LiBr": ("Li+", "Br-"), "LiNO3": ("Li+", "NO3-"), "NaOH": ("Na+", "OH-"), "NaCl": ("Na+", "Cl-"), "NaBr": ("Na+", "Br-"),
         "NaNO3": ("Na+", "NO3-"), "CH3COONa": ("Na+", "CH3COO-"), "KOH": ("K+", "OH-"), "KCl": ("K+", "Cl-"), "KBr": ("K+", "Br-"), "KNO3": ("K+", "NO3-"),
         "CH3COOK": ("K+", "CH3COO-"), "CaCl2": ("Ca+2", "Cl-"), "MgCl2": ("Mg+2", "Cl-"), "Mg(NO3)2": ("Mg+2", "NO3-"), "Na2SO4": ("Na+", "SO4-2"),
         "K2SO4": ("K+", "SO4-2"), "(NH4)2SO4": ("NH4+", "SO4-2"), "NaHCO3": ("Na+", "HCO3-"), "Na2CO3": ("Na+", "CO3-2")}
Z = {"H+": 1, "Li+": 1, "Na+": 1, "K+": 1, "NH4+": 1, "Mg+2": 2, "Ca+2": 2, "OH-": -1, "Cl-": -1, "Br-": -1, "NO3-": -1, "CH3COO-": -1, "HCO3-": -1,
     "SO4-2": -2, "CO3-2": -2, "HSO4-": -1}
KEYS = ("beta0", "beta1", "beta2", "Cphi")
# log10 K of water: A + B T + C/T + D log10 T + E/T^2 + F T^2, fitted to IAPWS R11-24 along 1 atm or the vapour pressure, 0 to 200 degC, together with
# the measured heat (55.836 kJ/mol) and heat capacity (-223.8 J/(mol K)) of the reaction at 25 degC (NBS tables 1982): water_constant() below
WATER = [-2168.171441, -0.6287029748, 90658.32907, 837.3747218, -4591293.78, 0.0001932379794]
# salt: the terms that are fitted (number, 1: a1, 2: a2), the largest molality of the heats, and whether the terms the pair has are kept and added to
ALL = ("beta0-1", "beta1-1", "Cphi-1", "beta0-2", "beta1-2", "Cphi-2")
# HNO3: its pressure over hot strong acid (Ellis and Thwaites 1957, quoted in INEEL/EXT-03-01167, Table 17) is fitted too, with a third term of beta0;
# with the heats alone, which are known at 25 degC only, it came out half as high as measured
FITS = {"HCl": (ALL, 8, False), "HNO3": (ALL + ("beta0-3",), 8, False), "HBr": (ALL, 8, False), "NH4Cl": (ALL, 6, False), "NH4NO3": (ALL, 10, False), "LiOH": (ALL, 4, False),
        "LiNO3": (("beta0-1", "beta1-1", "beta0-2", "beta1-2"), 2, False), "NaOH": (ALL, 8, False), "NaNO3": (ALL, 6, False), "KOH": (ALL, 8, False),
        "KNO3": (ALL, 3.5, False), "CH3COONa": (ALL, 6, False), "CH3COOK": (ALL, 6, False), "(NH4)2SO4": (("beta0-1", "beta1-1", "Cphi-1"), 6, False),
        "NaBr": (ALL, 8, False), "KBr": (ALL, 5, False),
        # the terms of pitzer.dat follow measured activities up to 100 degC and stay; the slope at 25 degC is corrected (CaCl2: also the heat capacity of strong solutions)
        "CaCl2": (("beta0-1", "beta1-1", "Cphi-1", "beta0-2", "Cphi-2"), 6.5, True), "MgCl2": (("beta0-1", "beta1-1", "Cphi-1"), 6, True), "K2SO4": (("beta0-1", "beta1-1"), 0.6, True),
        "Na2CO3": (("beta0-1", "beta1-1", "Cphi-1"), 3, True)}
# not taken: Na2SO4. The same correction halves the error of its heats (0.40 to 0.18 kJ/mol) but moves its activities at 50 to 100 degC away from the
# measured ones (6.0 to 6.5 % in the osmotic coefficient)
COMPARED = {"NaCl": 6, "KCl": 5, "LiCl": 8, "LiBr": 8, "NaHCO3": 1.2, "Na2SO4": 3}   # the numbers of pitzer.dat are good enough; not fitted
RANGE = {"KOH": [273.15, 373.15], "NaOH": [273.15, 373.15], "CaCl2": [273.15, 373.15]}   # the others: 0 to 60 degC, as the Survey's pairs with temperature terms


@lru_cache(None)
def measured():
    return json.loads((DATA / "heats_measured.json").read_text())["sets"]


@lru_cache(None)
def slopes(T):
    """dA/dT and d2A/dT2 of the Debye-Hueckel slope; the pressure changes at 100 degC, so no step goes across it"""
    t = max(T, 275.2)
    if abs(t - 373.13) < 3:
        return tuple((a + b) / 2 for a, b in zip(slopes(369.5), slopes(377.0)))
    h = 1.5
    up, mid, down = a_phi(t + h), a_phi(t), a_phi(t - h)
    d2 = (up - 2 * mid + down) / h**2
    return (up - down) / (2 * h) + d2 * (T - t), d2


@lru_cache(None)
def cp_water(T, P_kPa=None):
    """J/(kg K), liquid"""
    if P_kPa:
        return PropsSI("C", "T", T, "P", P_kPa * 1000, "Water")
    return PropsSI("C", "T", max(T, 273.16), "P", 101325, "Water") if T < 372.5 else PropsSI("C", "T", T, "Q", 0, "Water")


def g(x):
    return 2 * (1 - (1 + x) * math.exp(-x)) / x**2


def stoichiometry(salt):
    c, a = SALTS[salt]
    zc, za = Z[c], -Z[a]
    k = math.gcd(zc, za)
    return za // k, zc // k, zc, za


def factors(salt, m):
    """d(g/m)/dP for beta0, beta1, beta2, Cphi, and the ionic strength"""
    nc, na, zc, za = stoichiometry(salt)
    I = m * (nc * zc**2 + na * za**2) / 2
    a1 = 1.4 if zc > 1 and za > 1 else 2
    return m * nc * na * np.array([2, 2 * g(a1 * math.sqrt(I)), 2 * g(12 * math.sqrt(I)), 2 * nc * zc * m / (2 * math.sqrt(zc * za))]), I


def coulomb(salt, m, T):
    """the Debye-Hueckel part of phi_L and of phi_Cp"""
    _, I = factors(salt, m)
    f, (d1, d2) = 4 * I / B * math.log(1 + B * math.sqrt(I)) / m, slopes(T)
    return R * T * T * d1 * f, R * (2 * T * d1 + T * T * d2) * f


def numbers(pair, T):
    """first and second temperature derivative of the four numbers of a pair"""
    out = []
    for k in KEYS:
        a = list(pair.get(k) or [0]) + [0] * 6
        out.append((-a[1] / T**2 + a[2] / T + a[3] + 2 * a[4] * T - 2 * a[5] / T**3, 2 * a[1] / T**3 - a[2] / T**2 + 2 * a[4] + 6 * a[5] / T**4))
    return np.array(out).T


def phi_L(salt, pair, m, T=T0):
    return coulomb(salt, m, T)[0] - R * T * T * factors(salt, m)[0] @ numbers(pair, T)[0]


def phi_Cp_excess(salt, pair, m, T=T0):
    x, d = factors(salt, m)[0], numbers(pair, T)
    return coulomb(salt, m, T)[1] - R * (2 * T * x @ d[0] + T * T * x @ d[1])


# ---- the heat capacities of the ions -------------------------------------------------------------------------------------------
def f1(T):
    return 1 / (T - THETA)**2 - 1 / (T0 - THETA)**2


def f2(T):
    return 1 / (TOP - T) - 1 / (TOP - T0)


def curve(c, T):
    return c[0] + c[1] * f1(T) + c[2] * f2(T)


def least(rows, values, weights):
    A, w = np.array(rows, float), np.array(weights)
    s = np.abs(A * w[:, None]).max(0)
    return np.linalg.lstsq(A * w[:, None] / s, np.array(values) * w, rcond=None)[0] / s


def dH_water(T):
    a = WATER
    return math.log(10) * R * T * T * (a[1] - a[2] / T**2 + a[3] / (T * math.log(10)) - 2 * a[4] / T**3 + 2 * a[5] * T)


def heats_of(salt, top=math.inf):
    """[(T, m, phi_L)] in J/mol"""
    out = []
    for s in measured():
        if s["salt"] != salt:
            continue
        if s["what"] == "phi_L":
            out += [(s["T_K"], m, v * CAL) for m, v in s["rows"]]
        if s["what"] == "dfH":
            out += [(s["T_K"], 1 / (n * MW), (v - s["infinite_dilution"]) * 1000) for n, v in s["rows"]]
    if salt == "Na2CO3":   # a part of CO3-2 takes H+ from water: its heat is taken out, for the fit of the salt alone
        out = [(T, m, v - hydrolysis(m) * (dH_water(T0) - 14700)) for T, m, v in out if m >= 0.3]
    return [r for r in out if 0.05 <= r[1] <= top * 1.001]


@lru_cache(None)
def hydrolysis(m):
    """the share of CO3-2 that becomes HCO3- in m mol/kg Na2CO3 at 25 degC"""
    doc = json.loads((DATA.parents[2] / "src/data/pitzer.json").read_text())
    ions = ("Na+", "CO3-2", "HCO3-", "OH-")
    model = Pitzer({**{k: [r for r in doc[k] if set(r["ions"]) <= set(ions)] for k in ("theta", "psi")}, "lambda": [], "zeta": [],
                    "pairs": [p for p in doc["pairs"] if p["cation"] in ions and p["anion"] in ions]}, Z)
    a = WATER
    ln_kw = math.log(10) * (a[0] + a[1] * T0 + a[2] / T0 + a[3] * math.log10(T0) + a[4] / T0**2 + a[5] * T0**2)

    def f(x):
        lg, _, lw = model.solve({"Na+": 2 * m, "CO3-2": m * (1 - x), "HCO3-": m * x, "OH-": m * x}, T0)
        return lg["HCO3-"] + lg["OH-"] - lg["CO3-2"] + math.log(m * x * x / (1 - x)) - lw - ln_kw - 10.329 * math.log(10)
    return brentq(f, 1e-6, 0.9, xtol=1e-9)


def capacities_of(salt, top=math.inf, below=math.inf):
    """[(T, m, phi_Cp)] in J/(mol K)"""
    out = []
    for s in measured():
        if s["salt"] != salt:
            continue
        if s["what"] == "phi_Cp":
            out += [(s["T_K"], m, v * CAL) for m, v in s["rows"] if m > 0]
        if s["what"] == "phi_Cp_T":
            out += [tuple(r) for r in s["rows"]]
        if s["what"] == "cp_T":
            P = s["P_kPa"] if s["P_kPa"] > 200 else None
            out += [(T, m, (v * (1 / MW + m) - cp_water(T, P)) / m) for T, m, v in s["rows"]]
    return [r for r in out if r[1] <= top * 1.001 and r[0] <= below]


def infinite_25(salt):
    s = next(s for s in measured() if s["salt"] == salt and s["what"] == "phi_Cp" and s["T_K"] == T0)
    return s["rows"][0][1] * CAL


@lru_cache(None)
def shipped():
    return {(p["cation"], p["anion"]): p for p in json.loads((DATA.parents[2] / "src/data/pitzer.json").read_text())["pairs"]}


def ion_curves(pairs):
    """{ion: [c, b, d]}: the ions whose heat capacity follows from no reaction. pairs: {(cation, anion): record}"""
    s = next(s for s in measured() if s["what"] == "Cp0")
    T, v = [t + 273.15 for t, _ in s["rows"]], [x * R for _, x in s["rows"]]
    nacl = least([[1, f1(t), f2(t)] for t in T], v, [1 / (3 + 0.03 * abs(x)) for x in v])
    shape = lambda c: [c, nacl[1], nacl[2]]
    cl = infinite_25("HCl")
    out = {"Cl-": shape(cl), "Br-": shape(infinite_25("HBr")), "NO3-": shape(infinite_25("HNO3")), "Na+": [nacl[0] - cl, 0, 0], "K+": [infinite_25("KCl") - cl, 0, 0],
           "Li+": [infinite_25("LiCl") - cl, 0, 0]}

    def rest(salt, other, n, k, below=math.inf, last=None):
        """the curve of an ion from measured heat capacities of a salt: what is left of phi_Cp after the excess and the other ion"""
        rows = capacities_of(salt, below=below)
        y = [(v - phi_Cp_excess(salt, pairs[SALTS[salt]], m, t) - k * curve(out[other], t)) / n for t, m, v in rows]
        w = [1 / (5 + 3 / m) for _, m, _ in rows]
        if last:   # the shape of another ion: only the constant is found
            y = [a - last[1] * f1(t) - last[2] * f2(t) for a, (t, _, _) in zip(y, rows)]
            return [float(least([[1]] * len(y), y, w)[0]), last[1], last[2]]
        return list(least([[1, f1(t), f2(t)] for t, _, _ in rows], y, w))
    out["SO4-2"] = rest("Na2SO4", "Na+", 1, 2)
    out["Mg+2"] = rest("Mg(NO3)2", "NO3-", 1, 2)
    out["Ca+2"] = rest("CaCl2", "Cl-", 1, 2, last=out["Mg+2"])
    return {k: [float(f"{x:.6g}") for x in v] for k, v in out.items()}


def cp0(salt, T, ions):
    nc, na, *_ = stoichiometry(salt)
    c, a = SALTS[salt]
    one = {"H+": 0, "NH4+": 79.9, "OH-": dH_water(T + 0.5) - dH_water(T - 0.5) + cp_water(round(T, 3)) * MW,
           "CH3COO-": infinite_25("CH3COONa") - ions["Na+"][0] + curve(ions["Cl-"], T) - ions["Cl-"][0]}   # NH4+: NBS tables 1982
    return sum(n * (one[i] if i in one else curve(ions[i], T)) for n, i in ((nc, c), (na, a)))


# ---- the fits of the temperature terms --------------------------------------------------------------------------------------------
def capacity_rows(salt, top):
    rows = capacities_of(salt, top, 440)
    return [r for r in rows if not (salt in ("HCl", "NaOH") and r[0] != T0)]   # Parker's 15, 20 and 30 degC are held back


def ln_gas(gas, ions, T):
    """ln of the partial pressure (kPa) of HCl or HNO3 over the product of the activities of its ions, as in src/thermo/electrolyte/liquid.js"""
    q = json.loads((DATA.parents[2] / "src/data/ion-gases.json").read_text())["gases"][gas]
    c = ions[{"hydrogen-chloride": "Cl-", "nitric-acid": "NO3-"}[gas]]
    dH = lambda t: q["dH_J_mol"] + quad(lambda u: q["Cp_gas_J_molK"] - curve(c, u), T0, t)[0]
    return math.log(100) - q["dG_J_mol"] / (R * T0) + quad(lambda t: dH(t) / (R * t * t), T0, T)[0]


def hot_acid(pair, ions):
    """[(T, m, twice the measured ln of the mean activity coefficient of HNO3)] over boiling acid under 1 atm"""
    s = next(s for s in json.loads((DATA / "flash_measured.json").read_text())["sets"] if s["name"].startswith("HNO3, boiling"))
    return [(t + 273.15, m, math.log(p * 101.325) - ln_gas("nitric-acid", ions, t + 273.15) - 2 * math.log(m)) for t, m, p in s["rows"]]


def ln_gamma(salt, pair, m, T):
    """nu ln(mean activity coefficient) of a salt alone"""
    nc, na, *_ = stoichiometry(salt)
    c, a = SALTS[salt]
    lg = Pitzer({"pairs": [pair], "theta": [], "psi": [], "lambda": [], "zeta": []}, Z).solve({c: nc * m, a: na * m}, T)[0]
    return nc * lg[c] + na * lg[a]


def osmotic(salt, pair, m, T):
    nc, na, *_ = stoichiometry(salt)
    c, a = SALTS[salt]
    return Pitzer({"pairs": [pair], "theta": [], "psi": [], "lambda": [], "zeta": []}, Z).solve({c: nc * m, a: na * m}, T)[1]


def fit(salt, pair, ions, terms, top, keep, every=1):
    L, C = heats_of(salt, top)[::every], capacity_rows(salt, top)[::every]
    p = {k: (list(pair[k]) if keep else [pair[k][0]]) for k in KEYS if pair.get(k)}
    start = {**pair, **p}
    A, y, w = [], [], []
    for T, m, v in L:
        x = factors(salt, m)[0]
        A.append([R * x[KEYS.index(t[:-2])] * {"1": 1, "2": -T, "3": -T * T}[t[-1]] for t in terms])
        y.append(v - phi_L(salt, start, m, T))
        w.append(1 / (60 + 0.015 * abs(v)))
    for T, m, v in C:
        x = factors(salt, m)[0]
        A.append([R * x[KEYS.index(t[:-2])] * {"1": 0, "2": -1, "3": -2 * T}[t[-1]] for t in terms])
        y.append(v - cp0(salt, T, ions) - phi_Cp_excess(salt, start, m, T))
        w.append(1 / (4 + 4 / m))
    def one_step(t):
        """the pair with one unit more of a term: activities are linear in the numbers"""
        one = {k: list(start[k]) for k in KEYS if start.get(k)}
        q = one[t[:-2]]
        q += [0.0] * (4 - len(q))
        q[int(t[-1])] += 1
        return {**start, **one}
    if salt == "CaCl2":   # the osmotic coefficients that the numbers of pitzer.dat give at 100 degC, right within 0.7 %, are held
        for m in (0.5, 1, 1.5, 2.3, 3, 4):
            base = osmotic(salt, start, m, 373.15)
            A.append([osmotic(salt, one_step(t), m, 373.15) - base for t in terms])
            y.append(0.0)
            w.append(1 / 0.002)
    if salt == "HNO3":
        for T, m, v in hot_acid(pair, ions):
            base = ln_gamma(salt, start, m, T)
            A.append([ln_gamma(salt, one_step(t), m, T) - base for t in terms])
            y.append(v - base)
            w.append(1 / 0.1)
    found = least(A, y, w)
    for t, v in zip(terms, found):
        a = p.setdefault(t[:-2], [0.0])
        a += [0.0] * (1 + int(t[-1]) - len(a))
        a[int(t[-1])] = float(f"{a[int(t[-1])] + v:.6g}")
    return {**start, **p}


def deviations(salt, pair, ions, top, rows=None):
    L = rows if rows is not None else heats_of(salt, top)
    d = [abs(phi_L(salt, pair, m, T) - v) / 1000 for T, m, v in L]
    return sum(d) / len(d), max(d), max(abs(v) for *_, v in L) / 1000


# ---- sulfuric acid: H+, HSO4- and SO4-2 -------------------------------------------------------------------------------------------------
ACID = (("HSO4-", "beta0"), ("HSO4-", "beta1"), ("SO4-2", "beta0"), ("SO4-2", "Cphi"))


def second_step():
    r = next(r for r in json.loads((DATA / "dissociation_goldberg2002.json").read_text())["rows"] if r[0] == "sulfate-2")
    return r[3], r[4] * 1000, r[5]


def acid_model(pairs, x):
    out = []
    for a in ("HSO4-", "SO4-2"):
        p = copy.deepcopy(pairs[("H+", a)])
        for q, (ion, k) in enumerate(ACID):
            if ion == a:
                p[k] = [p[k][0], x[2 * q], x[2 * q + 1]]
        out.append(p)
    return Pitzer({"pairs": out, "theta": [], "psi": [], "lambda": [], "zeta": []}, Z)


def split(model, m, T):
    """mol of SO4-2 per kg of water in m mol/kg of sulfuric acid"""
    pk, dh, dc = second_step()
    lnk = -pk * math.log(10) - dh / R * (1 / T - 1 / T0) + dc / R * (T0 / T - 1 + math.log(T / T0))

    def f(s):
        lg = model.solve({"H+": m + s, "HSO4-": m - s, "SO4-2": s}, T)[0]
        return lg["H+"] + lg["SO4-2"] - lg["HSO4-"] + math.log((m + s) * s / (m - s)) - lnk
    return brentq(f, 1e-9 * m, m * (1 - 1e-9), xtol=1e-12)


def acid_heat(model, m, T, s=None):
    """phi_L of sulfuric acid, J/mol: from H+ and SO4-2 in very much water"""
    s = split(model, m, T) if s is None else s
    _, dh, dc = second_step()
    n, h = {"H+": m + s, "HSO4-": m - s, "SO4-2": s}, 0.05
    a, b = model.solve(n, T + h), model.solve(n, T - h)
    slope = (sum(n[k] * (a[0][k] - b[0][k]) for k in n) - sum(n.values()) * (a[1] - b[1])) / (2 * h)
    return (-R * T * T * slope - (m - s) * (dh + dc * (T - T0))) / m


def acid_capacities():
    """phi_Cp of sulfuric acid to 40 % by mass, from the partial heat capacities"""
    out = []
    for wt, _, cw, _, ca in next(s for s in measured() if s["what"] == "partial")["rows"]:
        if wt <= 40:
            m = 1000 * wt / (100 - wt) / 98.0776
            out.append((m, ((cw / MW + ca * m) * CAL - cp_water(T0)) / m))
    return out


def fit_acid(pairs, ions, every=1):
    L, C = heats_of("H2SO4", 7)[::every], acid_capacities()
    at25 = acid_model(pairs, [0] * 8)
    s = {m: split(at25, m, T0) for _, m, _ in L}

    def off(x):
        M = acid_model(pairs, x)
        a = [(acid_heat(M, m, T0, s[m]) - v) / (100 + 0.01 * abs(v)) for _, m, v in L]
        c = [((acid_heat(M, m, T0 + 4) - acid_heat(M, m, T0 - 4)) / 8 + ions["SO4-2"][0] - v) / 8 for m, v in C]
        return np.array(a + c + [1e-4 * v * k for v, k in zip(x, [1, 300, 0.3, 100, 1, 300, 10, 3000])])   # a weak pull to zero: eight numbers
    return [float(f"{v:.6g}") for v in least_squares(off, [0] * 8, x_scale=[100, 0.3, 300, 1, 100, 0.3, 10, 0.03], diff_step=1e-3).x]


def ion_heats(doc):
    """The "heat" part of ions.json: enthalpy h0, Gibbs energy g0 (J/mol) at 298.15 K and heat capacity of the ions that no reaction gives. The
    zeros are chosen so that they agree with what else is in a stream: HCl and HNO3 as gases at 25 degC, dry NaCl, KCl, CaCl2 and MgCl2 and pure
    liquid H2SO4 are zero (NBS tables 1982); H+ is zero at every temperature, which is only a convention."""
    rows = {(r[0], r[1]): r for r in json.loads((DATA / "nbs1982.json").read_text())["rows"]}
    H = lambda s, st: rows[(s, st)][2]
    curves = ion_curves({(p["cation"], p["anion"]): p for p in doc["pairs"]})
    gases = json.loads((DATA.parents[2] / "src/data/ion-gases.json").read_text())["gases"]
    h = {"Cl-": -gases["hydrogen-chloride"]["dH_J_mol"] / 1000, "NO3-": -gases["nitric-acid"]["dH_J_mol"] / 1000, "SO4-2": H("H2SO4", "ai") - H("H2SO4", "l")}
    for ion, salt, n in (("Na+", "NaCl", 1), ("K+", "KCl", 1), ("Ca+2", "CaCl2", 2), ("Mg+2", "MgCl2", 2)):
        h[ion] = H(ion, "ao") + n * H("Cl-", "ao") - H(salt, "cr") - n * h["Cl-"]
    h["Li+"], h["Br-"] = -h["Cl-"], -h["Na+"]   # no dry salt was read: LiCl and NaBr in very much water are zero
    atm = R * T0 * math.log(100 / 101.325) / 1000   # the constants are for 1 bar, CHEPTA's gases are zero at 1 atm
    g = {"Cl-": atm - gases["hydrogen-chloride"]["dG_J_mol"] / 1000, "NO3-": atm - gases["nitric-acid"]["dG_J_mol"] / 1000}
    text = {"Cl-": "at 25 degC: HCl in NSRDS-NBS 2 (Parker 1965), Table II; change with temperature: that of NaCl", "Br-": "at 25 degC: HBr, the same, Table III; change with temperature: that of NaCl",
            "NO3-": "at 25 degC: HNO3, the same, Table III; change with temperature: that of NaCl", "Na+": "NaCl (Pitzer, Peiper and Busey 1984, Table A-4) minus Cl-", "K+": "KCl at 25 degC (Parker 1965, Table VII) minus Cl-",
            "Li+": "LiCl at 25 degC (Parker 1965, Table V) minus Cl-", "SO4-2": "fitted to Na2SO4, 5 to 200 degC", "Mg+2": "fitted to Mg(NO3)2, 5 to 120 degC",
            "Ca+2": "fitted to CaCl2, 5 to 25 degC; change with temperature: that of Mg+2, an estimate"}
    ids = {"SO4-2": ["rogers-pitzer-1981", "thermoml-archive"], "Mg+2": ["thermoml-archive"], "Ca+2": ["thermoml-archive"], "Na+": ["pitzer-1984-nacl", "parker-1965"]}
    return {"about": "Dissolved ions at infinite dilution, made by validation/python/electrolyte_heats.py: h0 and g0 in J/mol at 298.15 K (the zeros are explained in docs/models/electrolytes.md, Heat); Cp = c + b (1/(T - 228)^2 - 1/(T0 - 228)^2) "
            "+ d (1/(600 - T) - 1/(600 - T0)), J/(mol K). Every other ion follows from its reaction: OH- from water, HSO4- from SO4-2, NH4+ from ammonia, HCO3- from carbon dioxide, an acid's ion from the acid. H+ is zero.",
            "ions": {i: {"h0_J_mol": round(1000 * h[i], 1), "g0_J_mol": round(1000 * g.get(i, h[i]), 1), "Cp": curves[i], "tier": "estimate" if i == "Ca+2" else "fitted",
                         "source": "Heat capacity " + text[i], "source_ids": ["nbs-tables-1982"] + ids.get(i, ["parker-1965", "pitzer-1984-nacl"])} for i in curves}}


def temperature_terms(doc):
    """pitzer.json with the temperature terms fitted here; the numbers at 25 degC are not changed"""
    pairs = {(p["cation"], p["anion"]): p for p in doc["pairs"]}
    ions = ion_curves(pairs)

    def put(p, new, text, source_ids, T_K):
        old = {k: p[k] for k in KEYS if k in p}
        if "usgs-phreeqc-pitzer" in p["source_ids"]:
            p.setdefault("survey", old)
        for k in KEYS:
            if k in new:
                p[k] = new[k]
        p["heat"] = text
        p["source_ids"] = list(dict.fromkeys(p["source_ids"] + source_ids))
        p["T_K"] = T_K
    for salt, (terms, top, keep) in FITS.items():
        p = pairs[SALTS[salt]]
        new = fit(salt, p, ions, terms, top, keep)
        mean, worst, size = deviations(salt, new, ions, top)
        put(p, new, f"Temperature terms fitted for CHEPTA (validation/python/electrolyte_heats.py) to measured heats of dilution at 25 degC, to {top:g} mol/kg, and heat capacities: "
            f"off by {mean:.2f} kJ/mol on average, {worst:.2f} at most, where the heat reaches {size:.1f}", ["nbs-tables-1982"] if salt in ("CaCl2", "MgCl2", "K2SO4", "(NH4)2SO4", "Na2CO3") else ["parker-1965"], RANGE.get(salt, [273.15, 333.15]))
        if salt == "HNO3":
            p["heat"] += "; the pressure of HNO3 over boiling acid (3 values, 106 to 109 degC) was fitted too"
            p["source_ids"].append("ineel-2003-pitzer-acids")
    for salt, top in COMPARED.items():
        p = pairs[SALTS[salt]]
        mean, worst, size = deviations(salt, p, ions, top)
        p["heat"] = f"Not fitted; heats of dilution at 25 degC compared with measured ones to {top:g} mol/kg (validation/python/electrolyte_heats.py): off by {mean:.2f} kJ/mol on average, {worst:.2f} at most, where the heat reaches {size:.1f}"
    x = fit_acid(pairs, ions)
    M = acid_model(pairs, x)
    d = [abs(acid_heat(M, m, T0) - v) / 1000 for _, m, v in heats_of("H2SO4", 7)]
    text = (f"Temperature terms fitted for CHEPTA (validation/python/electrolyte_heats.py) to measured heats of dilution of H2SO4 at 25 degC, to 7 mol/kg, and heat capacities: "
            f"off by {sum(d) / len(d):.2f} kJ/mol on average, {max(d):.2f} at most, where the heat reaches 31.2")
    for a in ("HSO4-", "SO4-2"):
        p = pairs[("H+", a)]
        put(p, {k: [p[k][0], x[2 * q], x[2 * q + 1]] for q, (ion, k) in enumerate(ACID) if ion == a}, text, ["nbs-tables-1982", "gmitro-1963-sulfuric"], [273.15, 333.15])
    return doc


def main():
    pairs = copy.deepcopy(shipped())
    ions = ion_curves(pairs)
    print("Heat capacity of the ions, c b d:", json.dumps(ions))
    print("phi_L, kJ/mol: average and largest deviation; its largest value; the rows held back when only every second one is fitted")
    for salt in SALTS:
        p = pairs[SALTS[salt]]
        terms, top, keep = FITS.get(salt, ((), 6, True))
        if not heats_of(salt, top):
            continue
        now = "{:.2f} {:.2f} {:5.1f}".format(*deviations(salt, p, ions, top))
        half = ""
        if terms:
            q = fit(salt, {**p, **p.get("survey", {})} if keep else p, ions, terms, top, keep, every=2)
            half = "held back: {:.2f} {:.2f}".format(*deviations(salt, q, ions, top, heats_of(salt, top)[1::2])[:2])
        print(f"  {salt:10} {'fitted' if terms else 'not fitted':10} {now}   {half}")
        C = capacities_of(salt, 8, 474)
        for T in sorted({r[0] for r in C})[::1 if len({r[0] for r in C}) < 6 else 6]:
            e = [(m, cp0(salt, T, ions) + phi_Cp_excess(salt, p, m, T) - v) for t, m, v in C if t == T and m > 0.15]
            if e:
                print(f"      phi_Cp at {T:6.1f} K, J/(mol K): " + " ".join(f"{m:.2f}:{d:+.0f}" for m, d in sorted(e)))
    x = [v for a, k in ACID for v in pairs[("H+", a)][k][1:3]]
    M = acid_model(pairs, x)
    print("  H2SO4      " + " ".join(f"{m:.2f}:{v / 1000:.2f}{(acid_heat(M, m, T0) - v) / 1000:+.2f}" for _, m, v in heats_of("H2SO4", 9)))
    h = acid_model(pairs, fit_acid(pairs, ions, every=2))
    d = [abs(acid_heat(h, m, T0) - v) / 1000 for _, m, v in heats_of("H2SO4", 7)[1::2]]
    print(f"             held back: {sum(d) / len(d):.2f} {max(d):.2f}")


if __name__ == "__main__":
    main()
