"""Sodium sulfite, bisulfite and metabisulfite with sulfur dioxide in water: the ion numbers of both methods and three crystals.

    python validation/python/sulfites.py                    # the fits and their tables, both methods
    python validation/python/sulfites.py --write            # and write validation/data/electrolytes/sulfite_fit.json

electrolyte_data.py, enrtl_fit.py and salt_solubility.py read sulfite_fit.json when they write src/data. Measured values: sulfite_measured.json; what is
marked "test", and every second row where "every" is 2, is not seen by the fit.

Species: Na+, HSO3-, SO3-2, SO2 (and SO4-2 or OH- where the measured solution has it). 2 HSO3- = SO3-2 + SO2 + H2O with the constants of Goldberg et al.
2002; H+ is left out (below 1e-4 mol/kg here; the engine has it). S2O5-2, into which strong bisulfite turns in part, is not a species: it is
counted as HSO3-, and the numbers of Na+ with HSO3- carry its effect, as they are fitted to strong solutions.
Metabisulfite is 2 NaHSO3 - H2O, so its crystal takes one water out of the solution when it dissolves.
"""
import json
import math
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from chemicals.iapws import iapws11_Psub, iapws95_Psat
from CoolProp.CoolProp import PropsSI
from scipy.optimize import least_squares

sys.path.insert(0, str(Path(__file__).resolve().parent))
import electrolyte_heats as eh   # noqa: E402
from enrtl_model import Model   # noqa: E402
from reference_pitzer import MW, R, T0, a_phi, j_integral   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "validation" / "data" / "electrolytes"
OUT = DATA / "sulfite_fit.json"
MEASURED = json.loads((DATA / "sulfite_measured.json").read_text())
NA2SO3, NA2S2O5, NA2SO4, MMHG = 126.0418, 190.1046, 142.0412, 0.1333224
SALTING = json.loads((DATA / "so2_salting.json").read_text())["lambda"]   # SO2 with Na+, K+, NH4+, H+, Cl-, from SO2 over salts (validation/so2_salts.mjs); not fitted here
# HSO3- and SO3-2 act on SO2 as SO4-2 does (zero): fitted, the number of HSO3- followed five values over pure NaHSO3, where next to no SO2 is free, and went against
# SO2 in excess over NaHSO3 (Kubelka 1959)
LAMBDA = {"Na+": [SALTING["Na+"]]}
PK = {"1": (1.857, -17800.0, -272.0), "2": (7.172, -3650.0, -262.0)}   # Goldberg et al. 2002: pK, J/mol, J/(mol K)
HENRY = (510.0, 26970.0, -155.0)   # SO2, gas less dissolved: dG, dH, dCp (Goldberg and Parker 1985)
IONS = ["Na+", "HSO3-", "SO3-2", "SO4-2", "OH-"]
Z = np.array([1, -1, -2, -2, -1])


def van_t_hoff(T):
    return -(1 / T - 1 / T0) / R, (T0 / T - 1 + np.log(T / T0)) / R


def ln_k(n, T):
    pk, dh, dc = PK[n]
    a, b = van_t_hoff(T)
    return -pk * math.log(10) + dh * a + dc * b


def ln_henry(T):
    """ln of (partial pressure of SO2, kPa, over its activity)"""
    a, b = van_t_hoff(T)
    return math.log(100) - HENRY[0] / (R * T0) + HENRY[1] * a + HENRY[2] * b


# ---- Pitzer's model for many solutions at once ------------------------------------------------------------------------------------------
A_OF = lru_cache(None)(lambda T: a_phi(T))
_X = np.linspace(0.02, 40, 4000)
_J = np.array([j_integral(x) for x in _X])


def J(x):
    return np.interp(x, _X, _J[:, 0]), np.interp(x, _X, _J[:, 1])


def term(p, T):
    p = list(p) + [0.0] * (4 - len(p))
    return p[0] + p[1] * (1 / T - 1 / T0) + p[2] * np.log(T / T0) + p[3] * (T - T0)


class Pitz:
    """pairs {anion: {beta0, beta1, Cphi}}, theta {(anion, anion)}, psi {(anion, anion)} (with Na+), lam {anion: lambda with SO2}"""

    def __init__(self, pairs, theta, psi, lam):
        self.pairs, self.theta, self.psi, self.lam = pairs, theta, psi, lam

    def activities(self, T, m, s=0.0):
        """ln a_w, [ln gamma of each ion], ln gamma of SO2 of molality s"""
        A = np.array([A_OF(float(t)) for t in T])
        I, Zs = sum(v * z * z for v, z in zip(m, Z)) / 2, sum(v * abs(z) for v, z in zip(m, Z))
        r, na = np.sqrt(I), m[0]
        F = -A * (r / (1 + 1.2 * r) + 2 / 1.2 * np.log(1 + 1.2 * r))
        osm = -A * r**3 / (1 + 1.2 * r)
        lg, CS = [np.zeros_like(I) for _ in Z], 0
        g, gp, e = 2 * (1 - (1 + 2 * r) * np.exp(-2 * r)) / (4 * I), -2 * (1 - (1 + 2 * r + 2 * I) * np.exp(-2 * r)) / (4 * I), np.exp(-2 * r)
        for k in range(1, len(IONS)):
            p = self.pairs[IONS[k]]
            b0, b1, c = term(p["beta0"], T), term(p["beta1"], T), term(p.get("Cphi", [0]), T) / (2 * math.sqrt(abs(Z[k])))
            B = b0 + b1 * g
            F = F + na * m[k] * b1 * gp / I
            osm = osm + na * m[k] * (b0 + b1 * e + Zs * c)
            lg[0] = lg[0] + m[k] * (2 * B + Zs * c)
            lg[k] = lg[k] + na * (2 * B + Zs * c)
            CS = CS + na * m[k] * c
        for i in range(1, len(IONS)):
            for j in range(i + 1, len(IONS)):
                key = (IONS[i], IONS[j])
                th, ps, E, E1 = term(self.theta.get(key, [0]), T), term(self.psi.get(key, [0]), T), 0, 0
                if Z[i] != Z[j]:
                    x = 6 * A * r
                    (a, da), (b, db), (d, dd) = J(2 * x), J(x), J(4 * x)
                    E = 2 / (4 * I) * (a - b / 2 - d / 2)
                    E1 = -E / I + 2 / (8 * I * I) * (da - db / 2 - dd / 2)
                F = F + m[i] * m[j] * E1
                osm = osm + m[i] * m[j] * (th + E + I * E1 + na * ps)
                lg[i] = lg[i] + m[j] * (2 * (th + E) + na * ps)
                lg[j] = lg[j] + m[i] * (2 * (th + E) + na * ps)
                lg[0] = lg[0] + m[i] * m[j] * ps
        lam = [term(self.lam.get(i, [0]), T) for i in IONS]
        lg = [v + z * z * F + abs(z) * CS + 2 * s * q for v, z, q in zip(lg, Z, lam)]
        osm = osm + s * sum(v * q for v, q in zip(m, lam))
        return -MW * (sum(m) + s + 2 * osm), lg, 2 * sum(v * q for v, q in zip(m, lam))


class Enrtl:
    """the electrolyte NRTL; SO2 follows the same lambda as with Pitzer (src/thermo/electrolyte/enrtl.js)"""

    def __init__(self, pairs, lam):
        self.pairs, self.lam = pairs, lam

    def activities(self, T, m, s=0.0):
        use = [0] + [k for k in range(1, len(IONS)) if np.any(m[k] > 0)]
        M = Model([IONS[k] for k in use], [Z[k] for k in use], {("Na+", IONS[k]): self.pairs[IONS[k]] for k in use[1:]})
        la, g = M.activities(T, [np.maximum(m[k], 1e-12) for k in use])
        lam = [term(self.lam.get(i, [0]), T) for i in IONS]
        lg = [np.zeros_like(la) for _ in Z]
        for k, v in zip(use, g):
            lg[k] = v
        lg = [v + 2 * s * q for v, q in zip(lg, lam)]
        return la - MW * (s + 2 * s * sum(v * q for v, q in zip(m, lam))), lg, 2 * sum(v * q for v, q in zip(m, lam))


def equilibrium(model, T, hso3, so3, so2, so4, oh=0.0):
    """Amounts put in, mol per kg of water that is left at the end of 'SO2 + SO3-2 + H2O = 2 HSO3-' for those amounts. Splits 2 HSO3- = SO3-2 + SO2 + H2O.
    ln a_w, ln a of the ions, ln a of SO2"""
    T, h, s3, s2, s4, oh = np.broadcast_arrays(*(np.asarray(v, float) for v in (T, hso3, so3, so2, so4, oh)))
    lk, x = ln_k("2", T) - ln_k("1", T), np.full(T.shape, 1e-6)
    lg2, lg, law = np.zeros(T.shape), [np.zeros(T.shape)] * 5, np.zeros(T.shape)
    for _ in range(25):
        K = np.exp(lk + 2 * lg[1] - lg[2] - lg2 - law)
        # (s3 + x)(s2 + x) = K (h - 2x)^2
        a, b, c = 1 - 4 * K, s3 + s2 + 4 * K * h, s3 * s2 - K * h * h
        d = np.sqrt(np.maximum(b * b - 4 * a * c, 0))
        new = np.where(c < 0, -2 * c / (b + d), -2 * c / (b + d))
        x_old, x = x, np.clip(new, -np.minimum(s3, s2) + 1e-12 * (1 + h), h / 2)
        m = [h + 2 * s3 + 2 * s4 + oh, np.maximum(h - 2 * x, 1e-14), s3 + x, s4, oh]
        law, lg, lg2 = model.activities(T, m, s2 + x)
        if np.max(np.abs(x - x_old) / np.maximum(np.abs(x), 1e-9)) < 1e-8:
            break
    with np.errstate(divide="ignore"):
        return law, [np.log(v) + g for v, g in zip(m, lg)], np.log(np.maximum(s2 + x, 1e-14)) + lg2


# ---- the measured values as arrays ------------------------------------------------------------------------------------------------------
def split(rows, use, every=1):
    """[(row, fitted)]"""
    return [(r, use == "fit" and k % every == 0) for k, r in enumerate(rows)]


def psat(T):
    return PropsSI("P", "T", max(T, 273.16), "Q", 0, "Water") / 1000


def ln_ice(t):
    """ln of the activity of water in a solution that freezes at t degC: the pressure over ice over that of supercooled water (IAPWS R14-08 and IAPWS-95, in the
    open library chemicals)"""
    T = t + 273.15
    return math.log(iapws11_Psub(T) / iapws95_Psat(T)) - math.log(iapws11_Psub(273.155) / iapws95_Psat(273.155)) if T < 273.155 else 0.0


def nacl(m, T=T0):
    from reference_pitzer import Pitzer
    p = eh.shipped()[("Na+", "Cl-")]
    return Pitzer({"pairs": [p], "theta": [], "psi": [], "lambda": [], "zeta": []}, {"Na+": 1, "Cl-": -1}).solve({"Na+": m, "Cl-": m}, T)[2]


def liquid(a, b):
    """mass percent of Na2SO3 and of Na2S2O5 -> mol of HSO3- and SO3-2 per kg of water left"""
    s3, s5 = a / NA2SO3, b / NA2S2O5
    kg = (100 - a - b) / 1000 - s5 * MW
    return 2 * s5 / kg / 1, s3 / kg


def scale(S, C, so4=(0, 100)):
    """S and C per 100 mol of water -> mol per kg of water left: HSO3-, SO3-2, SO4-2"""
    h = 2 * S - C   # as HSO3-
    kg = (100 - h / 2) * MW
    return h / kg, (C - S) / kg, so4[0] / NA2SO4 / so4[1] * 1000 * 100 * MW / kg


def table():
    """name -> dict of arrays: T, h, s3, s2, s4, oh (mol per kg of water), what, value, sigma, fitted. what: w (ln a_w), p (ln of the pressure of SO2, kPa), c (saturated)"""
    d, out = MEASURED, {}

    def put(name, what, rows):
        """rows: (T, h, s3, s2, s4, oh, value, fitted)"""
        a = np.array([r[:7] for r in rows], float).T
        out[name] = {"T": a[0], "h": a[1], "s3": a[2], "s2": a[3], "s4": a[4], "oh": a[5], "value": a[6], "fitted": np.array([r[7] for r in rows]), "what": what}
    q = d["isopiestic_25C"]
    put("water over Na2SO3, 25 °C", "w", [(T0, 0, r[1], 0, 0, 0, nacl(r[0]), f) for r, f in split(q["Na2SO3"]["rows"], "fit", 2)])
    k = "Na2SO3 with NaHSO3, 1 to 1"
    put("water over Na2SO3 + NaHSO3, 25 °C", "w", [(T0, r[1] / 4, r[1] / 4, 0, 0, 0, nacl(r[0]), f) for r, f in split(q[k]["rows"], q[k]["use"], 2)])
    q = d["NaHSO3_25C"]["pressures"]
    put("water over NaHSO3, 25 °C", "w", [(T0, r[0], 0, 0, 0, 0, math.log(r[1] / q["water_alone_mmHg"]), f) for r, f in split(q["rows"], "fit", 2)])
    put("SO2 over NaHSO3, 25 °C", "p", [(T0, r[0], 0, 0, 0, 0, math.log(r[2] * MMHG), f) for r, f in split(q["rows"], q["use_SO2"], 2)])
    for salt, name in (("Na2SO3", "freezing of Na2SO3"), ("Na2S2O5", "freezing of NaHSO3")):
        for s in d["freezing"][salt]:
            rows = []
            for r, f in split(s["rows"], s["use"], s.get("every", 1)):
                h, s3 = liquid(r[1], 0) if salt == "Na2SO3" else liquid(0, r[1])
                rows.append((r[0] + 273.15, h, s3, 0, 0, 0, ln_ice(r[0]), f))
            put(f"{name}, {s['original'].split(',')[0]}", "w", rows)
    q = d["SO2_pressure"]["reason"]
    for s in q["series"]:
        put(f"SO2, Reason, series {s['name']}, {s['t_C']} °C", "p", [(s["t_C"] + 273.15, *(lambda v: (v[0], v[1], 0, v[2], 0))(scale(r[0] * s["C"], s["C"], s["Na2SO4"])), math.log(r[1] * MMHG), f) for r, f in split(s["rows"], s["use"])])
    for s in q["temperature"]:
        v = scale(s["S_over_C"] * s["C"], s["C"], s["Na2SO4"])
        put(f"SO2, Reason, series {s['name']}, 38 to 66 °C", "p", [(r[0] + 273.15, v[0], v[1], 0, v[2], 0, math.log(r[1] * MMHG), False) for r in s["rows"]])
    q = d["SO2_pressure"]["johnstone"]
    for k, t in enumerate((90, 70, 50, 35)):
        rows = [(t + 273.15, *(lambda v: (v[0], v[1], 0, 0, 0))(scale(r[0], r[1])), math.log(r[2 + k] * MMHG), f) for r, f in split(q["rows"], q["use"], q["every"]) if r[2 + k]]
        put(f"SO2, Johnstone 1938, {t} °C", "p", rows)
    for s in d["solubility"]["tables"]:
        put(f"{s['solid']} | {s['original'].split(',')[0].split(' and')[0]}", "c", [(r[0] + 273.15, *(liquid(0, r[1]) if s["solid"] == "Na2S2O5" else liquid(r[1], 0)), 0, 0, 0, 0, s["use"] == "fit") for r in s["rows"]])
    for s in d["solubility"]["both"]:
        for solid in dict.fromkeys(r[2] for r in s["rows"]):
            put(f"{solid} | beside the other salt, {s['original'].split()[0]}, {s['t_C']} °C", "c", [(max(s["t_C"], 0.02) + 273.15, *liquid(r[0], r[1]), 0, 0, 0, 0, s["use"] == "fit") for r in s["rows"] if r[2] == solid])
    for solid in ("Na2SO3 7H2O", "Na2SO3"):
        rows = d["solubility"]["in_NaOH"][solid]
        put(f"{solid} | in water, archive", "c", [(r[2], 0, r[1], 0, 0, 0, 0, False) for r in rows if r[0] == 0])
        put(f"{solid} | in caustic, archive", "c", [(r[2], 0, r[1] / (1 - r[0]), 0, 0, r[0] / (1 - r[0]) / 0.0399971, 0, k % 2 == 0) for k, r in enumerate(r for r in rows if r[0] > 0)])
    return out


# ---- crystals ----------------------------------------------------------------------------------------------------------------------------
HEATS = {(r[0], r[1]): r[2] * 1000 for r in MEASURED["heats"]["rows"]}
DRY = MEASURED["heats"]["Vanderzee"]["value"] * 1000
NA_ION = 1000 * next(r[2] for r in json.loads((DATA / "nbs1982.json").read_text())["rows"] if r[0] == "Na+")
SO2_GAS_TO_HSO3 = 296810 + 285830 + 26970 + 17800   # HSO3- from SO2 gas and water: CODATA -296.81 (as in Goldberg and Parker 1985), -285.83, and their heats of dissolving and of the first step
CRYSTAL = {   # ions, water, heat of dissolving in very much water at 25 degC (J/mol), heat capacity of the crystal (J/(mol K))
    "Na2SO3": ((2, 0, 1), 0, DRY, 120.25),
    "Na2SO3 7H2O": ((2, 0, 1), 7, round(DRY + HEATS["Na2SO3 (crystal)", None] + 7 * -285830 - HEATS["Na2SO3 7H2O (crystal)", None]), round(120.25 + 7 * 43.8, 1)),
    "Na2S2O5": ((2, 2, 0), -1, round(2 * (NA_ION - SO2_GAS_TO_HSO3) + 285830 - HEATS["Na2S2O5 (crystal)", None]), 164.8)}   # 9 atoms with 128.20/7 J/(mol K) each, as in Na2SO4 (NBS tables 1982)


@lru_cache(None)
def cp_of(ion, T):
    if ion == "Na+":
        return eh.curve(ION_CP["Na+"], T)
    water, gas = eh.cp_water(round(T, 2)) * MW, PropsSI("CP0MOLAR", "T", T, "P", 1000, "SulfurDioxide")
    return gas - HENRY[2] + water + PK["1"][2] + (PK["2"][2] if ion == "SO3-2" else 0)


ION_CP = eh.ion_curves(eh.shipped())


@lru_cache(None)
def crystal_curve(solid, T):
    """integral of dH/(R T^2) from 25 degC to T"""
    (na, h, s), w, dH0, Cp = CRYSTAL[solid]
    n = max(4, int(abs(T - T0) / 8) + 1)
    dcp = lambda t: na * cp_of("Na+", t) + h * cp_of("HSO3-", t) + s * cp_of("SO3-2", t) + w * eh.cp_water(round(t, 2)) * MW - Cp   # noqa: E731
    ts = np.linspace(T0, T, 2 * n + 1)
    d = np.array([dcp(t) for t in ts])
    H = dH0 + np.concatenate([[0], np.cumsum((d[1:] + d[:-1]) / 2 * np.diff(ts))])
    f = H / (R * ts * ts)
    return float((ts[1] - ts[0]) / 3 * (f[0] + f[-1] + 4 * f[1:-1:2].sum() + 2 * f[2:-1:2].sum()))


def ln_product(solid, law, la):
    (na, h, s), w, *_ = CRYSTAL[solid]
    return na * la[0] + (h * la[1] if h else 0) + (s * la[2] if s else 0) + w * law


# ---- what a model gives, and the fits ----------------------------------------------------------------------------------------------------
TABLE = table()
KINDS = {"w": 0.004, "p": 0.07, "c": 0.06}   # what a difference in ln weighs as one; water: or 1 % of ln a_w


for _name, _d in TABLE.items():
    if _d["what"] == "c":
        _d["solid"] = _name.split(" | ")[0]
SOLIDS = list(CRYSTAL)


def calculated(model, sets):
    """for each set: ln a_w; ln p(SO2); or for a crystal the ln of the product of the activities less the part of ln K that changes with temperature. All sets go
    through the model at once"""
    law, la, l2 = equilibrium(model, *(np.concatenate([d[k] for d in sets]) for k in ("T", "h", "s3", "s2", "s4", "oh")))
    out, at = [], 0
    for d in sets:
        i = slice(at, at := at + len(d["T"]))
        if d["what"] == "w":
            out.append(law[i])
        elif d["what"] == "p":
            out.append(l2[i] + ln_henry(d["T"]))
        else:
            out.append(ln_product(d["solid"], law[i], [v[i] for v in la]) - np.array([crystal_curve(d["solid"], round(float(t), 4)) for t in d["T"]]))
    return out


FITTED = {n: {k: (v[d["fitted"]] if isinstance(v, np.ndarray) else v) for k, v in d.items()} for n, d in TABLE.items() if d["fitted"].any()}


def residuals(model, lnK, sets):
    """name -> difference in ln"""
    return {n: v - (lnK[SOLIDS.index(d["solid"])] if d["what"] == "c" else d["value"]) for (n, d), v in zip(sets.items(), calculated(model, list(sets.values())))}


def known_pairs():
    """the pairs of pitzer.json that the measured solutions also need"""
    s = eh.shipped()
    return {i: s[("Na+", i)] for i in ("SO4-2", "OH-")}


def weighted(model, lnK, caustic=True):
    """caustic: with the solubilities in NaOH; not for the electrolyte NRTL, which has no number for two negative ions side by side"""
    out = []
    for name, v in residuals(model, lnK, {n: d for n, d in FITTED.items() if caustic or "caustic" not in n}).items():
        d = FITTED[name]
        s = KINDS[d["what"]] if d["what"] != "w" else np.maximum(0.0005, 0.007 * np.abs(d["value"]))
        if name.startswith("water over NaHSO3"):
            s = 0.004   # its standard error is 0.3 %
        if "Johnstone" in name:
            s = 0.15   # its values scatter by more than that around any smooth curve
        out.append(v / s)
    return np.concatenate(out)


def pitzer_of(p):
    q = dict(zip(P_NAMES, p))
    of = lambda i: {k: [q[f"{i} {k}"], q[f"{i} {k} 1"], q.get(f"{i} {k} 2", 0)] for k in ("beta0", "beta1", "Cphi")}   # noqa: E731
    a, b = ("HSO3-", "SO3-2"), ("SO3-2", "OH-")
    return Pitz({"HSO3-": of("HSO3-"), "SO3-2": of("SO3-2"), **known_pairs()}, {a: [q["theta"]], b: [q["theta OH"]]}, {a: [q["psi"]], b: [q["psi OH"]]}, LAMBDA)


P = {   # name: (start, size)
    "HSO3- beta0": (0.02, 0.1), "HSO3- beta1": (0.1, 0.5), "HSO3- Cphi": (0, 0.01), "SO3-2 beta0": (0.06, 0.1), "SO3-2 beta1": (1.2, 0.5), "SO3-2 Cphi": (0, 0.01),
    "theta": (0, 0.05), "psi": (0, 0.01), "theta OH": (0, 0.05), "psi OH": (0, 0.01),
    "HSO3- beta0 1": (0, 60), "HSO3- beta1 1": (0, 300), "HSO3- Cphi 1": (0, 6), "SO3-2 beta0 1": (0, 60), "SO3-2 beta1 1": (0, 300), "SO3-2 Cphi 1": (0, 6),
    "HSO3- beta0 2": (0, 0.3), "SO3-2 beta0 2": (0, 0.3),
    "ln K Na2SO3": (0.4, 1), "ln K 7H2O": (-1.5, 1), "ln K Na2S2O5": (4, 1)}
P_NAMES = list(P)
P_START, P_SCALE = [v[0] for v in P.values()], [v[1] for v in P.values()]


def fit_pitzer():
    size = np.array(P_SCALE)

    def off(q):
        p = q * size
        return np.concatenate([weighted(pitzer_of(p), p[-3:]), thermal(pitzer_of(p)), 0.1 * q[6:-3]])
    r = least_squares(off, np.array(P_START) / size, loss="soft_l1", f_scale=2.0, max_nfev=60)
    return r.x * size, r


DILUTION = (HEATS["Na2SO3 in water", 200] - HEATS["Na2SO3 in water", 800]) / 1000   # kJ/mol, between 0.278 and 0.069 mol/kg
CP_BAND, CP_AT = (-70, 180), [(t, m) for t in (283.15, 323.15, 373.15) for m in (2, 4, 7)]   # J/(mol K): the measured strong solutions of enrtl_fit.py reach 131 at 25 degC


def thermal(model):
    """the heat of dilution of Na2SO3 (within 0.15 kJ/mol), and how far the apparent heat capacity of strong solutions is outside CP_BAND"""
    H = excess_heat(model, 2)
    v = H(np.full(2, T0), np.array([1 / (200 * MW), 1 / (800 * MW)])) * np.array([200, 800]) * MW / 1000
    T, m = (np.array(x) for x in zip(*CP_AT))
    out = [np.array([(v[0] - v[1] - DILUTION) / 0.15])]
    for k in (1, 2):
        cp = apparent_cp(model, k, T, m)
        out.append((np.minimum(0, cp - CP_BAND[0]) + np.maximum(0, cp - CP_BAND[1])) / 40)
    return np.concatenate(out)


def apparent_cp(model, k, T, m):
    H = excess_heat(model, k)
    return (H(T + 2, m) - H(T - 2, m)) / 4 / m + k * np.array([cp_of("Na+", t) for t in T]) + np.array([cp_of(IONS[k], t) for t in T])


# ---- electrolyte NRTL ----------------------------------------------------------------------------------------------------------------------
E_FILE = json.loads((ROOT / "src/data/enrtl.json").read_text())
E_KNOWN = {p["anion"]: {"tau_wca": p["tau_wca"], "tau_caw": p["tau_caw"], "N": p["bound_water"]["N"], "lnK": p["bound_water"]["lnK"]} for p in E_FILE["pairs"] if p["cation"] == "Na+" and p["anion"] in ("SO4-2", "OH-")}
BOUND = {k: E_KNOWN["OH-"][k] for k in ("N", "lnK")}   # the bound water of Na+
E_NAMES = [f"{i} {k}{n}" for i in ("HSO3-", "SO3-2") for k in ("tau_wca", "tau_caw") for n in ("", " 1", " 2")] + ["ln K Na2SO3", "ln K 7H2O", "ln K Na2S2O5"]
E_START = [6.4, 700, 0, -3.0, -100, 0, 6.8, 950, -4, -3.3, 500, 4, -0.3, -1.8, 4.2]
E_SCALE = [1, 1000, 3, 0.5, 500, 2, 1, 1000, 3, 0.5, 500, 2, 1, 1, 1]


def enrtl_of(p):
    q = dict(zip(E_NAMES, p))
    of = lambda i: {**{k: [q[f"{i} {k}"], q[f"{i} {k} 1"], q[f"{i} {k} 2"]] for k in ("tau_wca", "tau_caw")}, **BOUND}   # noqa: E731
    return Enrtl({"HSO3-": of("HSO3-"), "SO3-2": of("SO3-2"), **E_KNOWN}, LAMBDA)


def fit_enrtl():
    size, start = np.array(E_SCALE, float), np.array(E_START, float)

    def off(q):
        p = start + q * size
        m = enrtl_of(p)
        return np.nan_to_num(np.concatenate([weighted(m, p[-3:], caustic=False), thermal(m), 0.1 * q[:-3]]), nan=99.0)
    r = least_squares(off, np.zeros(len(start)), loss="soft_l1", f_scale=2.0, max_nfev=40)
    return start + r.x * size, r


def show(model, lnK):
    up = {n: {**d, "h": d["h"] * 1.01, "s3": d["s3"] * 1.01} for n, d in TABLE.items() if d["what"] == "c"}
    more = dict(zip(up, calculated(model, list(up.values()))))
    lines = {}
    for name, v in residuals(model, lnK, TABLE).items():
        d = TABLE[name]
        f = d["fitted"]
        # water: % of ln a_w (as the osmotic coefficient); SO2: % of the pressure; crystals: % in the solubility, from the change of the product with the amount
        if d["what"] == "w":
            e = 100 * v / np.abs(d["value"])
        elif d["what"] == "p":
            e = 100 * np.expm1(v)
        else:
            e = 100 * v / ((more[name] - v - lnK[SOLIDS.index(d["solid"])]) / math.log(1.01))
        lines[name] = {k: [int(i.sum()), round(float(np.abs(e[i]).mean()), 1), round(float(np.abs(e[i]).max()), 1)] for k, i in (("fitted", f), ("test", ~f)) if i.any()}
        text = lambda k: "{1:6.1f} {2:6.1f} ({0:3})".format(*lines[name][k]) if k in lines[name] else " " * 19   # noqa: E731
        print(f"  {name:62} fitted {text('fitted')}   test {text('test')}   mean {e.mean():+6.1f}")
    return lines


def excess_heat(model, k):
    """(T, m) -> heat content of m mol/kg of the salt of anion k, J per kg of water, zero in very much water; and of its apparent heat capacity"""
    def g_over_rt(T, m):
        n = [m * (1 if k == 1 else 2), *(m * (i == k) + 1e-300 for i in range(1, len(IONS)))]
        law, lg, _ = model.activities(T, n)
        return n[0] * lg[0] + n[k] * lg[k] + (law / MW + n[0] + n[k])
    return lambda T, m, h=0.5: -R * T * T * (g_over_rt(T + h, m) - g_over_rt(T - h, m)) / (2 * h)


def heat_table(model):
    for k, salt in ((1, "NaHSO3"), (2, "Na2SO3")):
        H = excess_heat(model, k)
        for t in (0, 25, 60, 100):
            T, m = np.full(6, t + 273.15), np.array([0.07, 0.5, 1, 2, 4, 7])
            cp = apparent_cp(model, k, T, m)
            print(f"  {salt} {t:3} °C, 0.07 0.5 1 2 4 7 mol/kg: heat of dilution kJ/mol", np.round(H(T, m) / m / 1000, 2), " apparent heat capacity J/(mol K)", np.round(cp))


def acid_pair():
    """H+ with HSO3-: the activity coefficients that Goldberg and Parker (1985) used and checked for SO2 in water, ln gamma = -A sqrt(I) / (1 + 2.0 sqrt(I)) (their
    eqn 4, page 342; Table 1, page 344), as numbers of Pitzer's equations up to an ionic strength of 0.25 mol/kg (about 2.5 mol of SO2 per kg)"""
    I = np.linspace(0.005, 0.25, 40)
    A, r = 3 * A_OF(T0), np.sqrt(I)
    goal = -A * r / (1 + 2.0 * r)
    f = -A / 3 * (r / (1 + 1.2 * r) + 2 / 1.2 * np.log(1 + 1.2 * r))
    g, gp = 2 * (1 - (1 + 2 * r) * np.exp(-2 * r)) / (4 * I), -2 * (1 - (1 + 2 * r + 2 * I) * np.exp(-2 * r)) / (4 * I)
    X = np.array([2 * I, 2 * I * g + I * gp]).T   # a 1-1 salt of molality I: d ln gamma by beta0 and beta1
    b = np.linalg.lstsq(X, goal - f, rcond=None)[0]
    off = float(100 * np.abs(np.expm1(X @ b + f - goal)).max())
    return {"cation": "H+", "anion": "HSO3-", "beta0": tidy([b[0]]), "beta1": tidy([b[1]]), "tier": "databank", "source_ids": ["goldberg-parker-1985-so2"],
            "source": f"The activity coefficients of Goldberg and Parker 1985, eqn 4 with B = 2.0, for SO2 in water at 25 degC; these numbers give them within {off:.1f} %", "T_K": [273.15, 333.15],
            "checked": {"salt": "SO2 in water", "m_max": 2.5, "largest_deviation_percent": round(off, 1), "source_id": "goldberg-parker-1985-so2"}, "I_max": 0.25}


def tidy(v):
    v = [float(f"{x:.6g}") for x in v]
    while len(v) > 1 and v[-1] == 0:
        v.pop()
    return v


def write(p, e, tables):
    """sulfite_fit.json: records for pitzer.json, enrtl.json and the crystals, read by electrolyte_data.py, enrtl_fit.py, salt_solubility.py and enrtl_crystals.mjs"""
    q, w = dict(zip(P_NAMES, p)), dict(zip(E_NAMES, e))
    src = {"HSO3-": ["morgan-1960-sulfite", "reason-2001-wellman-lord", "iupac-sds-26-sulfites"], "SO3-2": ["morgan-1960-sulfite", "reason-2001-wellman-lord", "iupac-sds-26-sulfites", "nist-thermoml-archive"]}
    note = {"HSO3-": "vapour pressures of water over NaHSO3 at 25 degC (0.57 to 7.0 mol/kg), freezing points, the solubility of Na2S2O5 to 97 degC, and pressures of SO2 over Na2SO3 with NaHSO3 from 35 to 90 degC",
            "SO3-2": "activities of water over Na2SO3 at 25 degC (0.2 to 2.1 mol/kg), freezing points, its solubility from 0 to 100 degC in water and with NaOH or Na2S2O5, and pressures of SO2 over Na2SO3 with NaHSO3 from 35 to 90 degC"}
    top, salt = {"HSO3-": (7.0, 7.0), "SO3-2": (2.06, 6.18)}, {"HSO3-": "NaHSO3", "SO3-2": "Na2SO3"}
    water = {"HSO3-": "water over NaHSO3, 25 °C", "SO3-2": "water over Na2SO3, 25 °C"}
    span = {"HSO3-": [273.15, 370.35], "SO3-2": [273.15, 373.15]}

    def pair(i, numbers, t, extra):
        worst = max(v[2] for v in t[water[i]].values())
        r = {"cation": "Na+", "anion": i, **numbers, "tier": "fitted", "source_ids": src[i],
             "source": f"Fitted for CHEPTA (validation/python/sulfites.py), HSO3- and SO3-2 together, to {note[i]}. Osmotic coefficient off by up to {worst} %. S2O5-2 is counted as HSO3-",
             "T_K": span[i], "checked": {"salt": salt[i], "m_max": top[i][0], "largest_deviation_percent": worst, "source_id": src[i][0]}, "I_max": top[i][1], **extra}
        if i == "SO3-2":
            r["heat"] = "One heat of dilution at 25 degC (0.28 to 0.07 mol/kg) and the heat of dissolving Na2SO3 were used; the rest follows from solubilities and pressures, 0 to 100 degC"
        return r
    of = lambda i: {k: tidy([q[f"{i} {k}"], q[f"{i} {k} 1"], q.get(f"{i} {k} 2", 0)]) for k in ("beta0", "beta1", "Cphi")}   # noqa: E731
    en = lambda i: {k: tidy([w[f"{i} {k}"], w[f"{i} {k} 1"], w[f"{i} {k} 2"]]) for k in ("tau_wca", "tau_caw")}   # noqa: E731
    fitted = lambda ids: {"tier": "fitted", "source_ids": ids}   # noqa: E731
    zero = "Taken as zero and tested: the pressures of SO2 over Na2SO3 + NaHSO3 with 6 % of Na2SO4 (Reason 2001) come out as well as without it"
    # the crystals: one formula holds one Na2SO3, or one NaHSO3 (half of a Na2S2O5: NaHSO3 less half a water)
    crystals, half = [], 0.5
    for name, id_, words, salt_, ions, water_, factor in (("Na2SO3", "Na2SO3", "Sodium sulfite without water", "sodium-sulfite", {"Na+": 2, "SO3-2": 1}, 0, 1), ("Na2SO3 7H2O", "Na2SO3·7H2O", "Sodium sulfite with 7 H2O", "sodium-sulfite", {"Na+": 2, "SO3-2": 1}, 7, 1),
                                                                                    ("Na2S2O5", "Na2S2O5", "Sodium metabisulfite, Na2S2O5 (one mole here is half of it: NaHSO3 less half a water)", "sodium-bisulfite", {"Na+": 1, "HSO3-": 1}, -half, half)):
        rows = {n: d for n, d in TABLE.items() if d["what"] == "c" and d["solid"] == name}
        alone = [d for n, d in rows.items() if "beside" not in n and "caustic" not in n]
        T = [d["T"][k] for d in alone for k in range(len(d["T"]))]
        strength = max(float(np.max(d["h"] + 3 * d["s3"])) for d in alone if d["fitted"].any())
        total = lambda t, k: (lambda v: [sum(x[0] for x in v), round(sum(x[0] * x[1] for x in v) / sum(x[0] for x in v), 2), max(x[2] for x in v)])([t[n][k] for n in rows if k in t[n]])   # noqa: E731, B023
        crystals.append({"id": id_, "name": words, "salt": salt_, "ions": ions, "water": water_, "lnK0": round(q["ln K " + name.replace("Na2SO3 7H2O", "7H2O")] * factor, 5), "dH0_J_mol": round(CRYSTAL[name][2] * factor), "Cp_J_molK": CRYSTAL[name][3] * factor,
                         "T_K": [round(max(min(T), 273.15), 2), round(max(T), 2)], "tier": "fitted", "I_saturated": round(strength, 2), "checked": {"used": total(tables[0], "fitted"), "held_back": total(tables[0], "test")},
                         "source": f"ln K0 fitted with the ion pairs (validation/python/sulfites.py); heat of dissolving: " + {"Na2SO3": "-13.26 kJ/mol (Vanderzee, in Goldberg and Parker 1985, page 352)", "Na2SO3 7H2O": "the same with the NBS tables 1982, page 2-306 (PDF page 314)",
                                                                                                               "Na2S2O5": "from the crystal (NBS tables 1982, page 2-308, PDF page 316) and HSO3- (Goldberg and Parker 1985); the heat measured in 700 H2O, 8.6 kJ/mol, does not agree with it (28.5) or with the solubilities"}[name]
                         + {"Na2SO3": "", "Na2SO3 7H2O": "; heat capacity estimated: that of Na2SO3 plus 43.8 J/(mol K) for each water, as in Na2CO3 10H2O", "Na2S2O5": "; heat capacity estimated: for each atom that of Na2SO4, so 164.8 J/(mol K) for Na2S2O5"}[name],
                         "source_ids": ["iupac-sds-26-sulfites", "nbs-tables-1982", "goldberg-parker-1985-so2"], "lnK0_enrtl": round(w["ln K " + name.replace("Na2SO3 7H2O", "7H2O")] * factor, 5)})
    doc = {"about": "Made by validation/python/sulfites.py --write from sulfite_measured.json; read by electrolyte_data.py, enrtl_fit.py, salt_solubility.py and enrtl_crystals.mjs. deviations: number of values, average and largest difference in % (water: of ln a_w; SO2: of the pressure; crystals: of the solubility)",
           "pitzer": {"pairs": [acid_pair()] + [pair(i, of(i), tables[0], {}) for i in ("HSO3-", "SO3-2")],
                      "theta": [{"ions": ["HSO3-", "SO3-2"], "theta": tidy([q["theta"]]), **fitted(src["HSO3-"])}, {"ions": ["OH-", "SO3-2"], "theta": tidy([q["theta OH"]]), **fitted(["nist-thermoml-archive"])},
                                *({"ions": ["SO4-2", i], "theta": [0.0], "tier": "estimate", "source": zero, "source_ids": ["reason-2001-wellman-lord"]} for i in ("HSO3-", "SO3-2"))],
                      "psi": [{"ions": ["Na+", "HSO3-", "SO3-2"], "psi": tidy([q["psi"]]), **fitted(src["HSO3-"])}, {"ions": ["Na+", "OH-", "SO3-2"], "psi": tidy([q["psi OH"]]), **fitted(["nist-thermoml-archive"])}],
                      "lambda": [*({"species": [i, "SO2"], "lambda": [v], **fitted(["iupac-sds-12-so2"])} for i, v in SALTING.items())]},
           "enrtl": {"pairs": [pair(i, en(i), tables[1], {"bound_water": BOUND}) for i in ("HSO3-", "SO3-2")]}, "crystals": crystals, "deviations": {"PITZER": tables[0], "ENRTL": tables[1]}}
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    print(OUT.relative_to(ROOT))


def main():
    p, r = fit_pitzer()
    print("Pitzer", {k: float(f"{v:.4g}") for k, v in zip(P_NAMES, p)}, round(r.cost, 1), r.nfev)
    one = show(pitzer_of(p), p[-3:])
    heat_table(pitzer_of(p))
    if "--pitzer" in sys.argv:
        return
    e, r = fit_enrtl()
    print("Electrolyte NRTL", {k: float(f"{v:.4g}") for k, v in zip(E_NAMES, e)}, round(r.cost, 1), r.nfev)
    two = show(enrtl_of(e), e[-3:])
    heat_table(enrtl_of(e))
    if "--write" in sys.argv:
        write(p, e, (one, two))


if __name__ == "__main__":
    main()
