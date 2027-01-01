"""Fit of the electrolyte NRTL numbers (proposal 0035, step E11): src/data/enrtl.json.

    python validation/python/enrtl_fit.py            # every fit, with its deviations
    python validation/python/enrtl_fit.py --only NaOH HCl
    python validation/python/enrtl_fit.py --write

Step 1, 25 degC: tau(water, salt), tau(salt, water) and, for the strong ones, bound water (N places, K) to the evaluated activity tables
(strong_activity_25C.json, activity_25C.json, organic_activity_25C.json). Every second row is held back.
Step 2, the change with temperature: the heats of dilution and heat capacities of heats_measured.json and strong_solutions.json; for HNO3 and
NaOH also a few hot vapour pressures (strong_pressures.json, "fitted"). The numbers at 25 degC are not touched. A salt that takes the bound water of its
cation takes its change with temperature too. Above the measured strength the apparent heat capacity of every salt is kept in the range of the strongest solutions
measured (BAND): without it the free numbers gave mixtures of K+ with NO3- a heat capacity below zero.
Step 3, sulfuric acid: H+ with HSO4- and with SO4-2 together, with the dissociation of HSO4-.
Step 4, pairs without a table of measured activities: fitted to what the Pitzer model gives for them, tier "estimate" or that of the Pitzer pair, "from": "pitzer".
Step 5, Na+ with HCO3- and with CO3-2 together: their tables and heats, and mixtures of the two. No table of measured activities of the mixtures was read: the Pitzer model, whose
mixing terms were fitted to measured ones, stands in for it. Each salt alone leaves the little carbonate in a strong bicarbonate solution open: ln gamma was 2 to 3 off.
Then the comparison with every pressure and boiling point that was held back.
"""
import argparse
import json
import math
import sys
from functools import lru_cache
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from CoolProp.CoolProp import PropsSI
from scipy.optimize import brentq, least_squares

sys.path.insert(0, str(Path(__file__).resolve().parent))
import electrolyte_heats as eh   # noqa: E402
from enrtl_model import MW, R, T0, Model   # noqa: E402
from reference_pitzer import Pitzer   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "validation" / "data" / "electrolytes"
read = lambda f: json.loads((DATA / f).read_text())   # noqa: E731
STRONG = read("strong_activity_25C.json")["salts"]
TABLES = {**read("organic_activity_25C.json")["salts"], **read("activity_25C.json")["salts"], **STRONG}
eh.SALTS.update({"MgSO4": ("Mg+2", "SO4-2"), "Li2SO4": ("Li+", "SO4-2"), "MgBr2": ("Mg+2", "Br-")})
IONS = eh.SALTS
OWN = ("HCl", "HNO3", "NaOH", "KOH", "LiCl", "CaCl2", "MgCl2")          # these find their own bound water
LIKE = {"Na+": "NaOH", "K+": "KOH", "Li+": "LiCl", "Ca+2": "CaCl2", "Mg+2": "MgCl2"}   # HBr takes that of HCl; every other salt takes that of its cation


def table(salt):
    rows = [r for r in TABLES[salt]["rows"]]
    if salt in STRONG:   # with the low rows of the other table
        low = [r for r in read("activity_25C.json")["salts"][salt]["rows"] if r[0] not in [x[0] for x in rows]]
        rows = sorted(rows + low)
    return rows


def ions_of(salt):
    c, a = IONS[salt]
    nc, na, zc, za = eh.stoichiometry(salt)
    return c, a, nc, na, zc, za


def one(salt, pair):
    c, a, nc, na, zc, za = ions_of(salt)
    return Model([c, a], [zc, -za], {(c, a): pair}), nc, na


def at25(salt, pair, rows):
    """deviations of ln a_w and ln gamma, table and model"""
    M, nc, na = one(salt, pair)
    m = np.array([r[0] for r in rows], float)
    la, lg = M.activities(T0, [nc * m, na * m])
    nu = nc + na
    d = la + nu * m * MW * np.array([r[1] for r in rows])
    g = [(k, (nc * lg[0][k] + na * lg[1][k]) / nu - math.log(r[2])) for k, r in enumerate(rows) if len(r) > 2 and r[2]]
    return m, d, np.array([x[0] for x in g], int), np.array([x[1] for x in g])


def fit25(salt, bound=None, places=False):
    """bound: (N, lnK) of the cation; places: find N and K"""
    rows = [r for r in table(salt) if r[0] >= 0.1]
    fitted = rows[::2] if len(rows) > 7 else rows
    if fitted[-1] is not rows[-1]:
        fitted = fitted + [rows[-1]]

    def pair(p):
        q = {"tau_wca": [p[0]], "tau_caw": [p[1]]}
        if places:
            q.update(N=p[2], lnK=[p[3]])
        elif bound:
            q.update(N=bound[0], lnK=list(bound[1]))
        return q

    def off(p):
        if places and not 0 < p[2] < 40:
            return np.full(2 * len(fitted), 9.0)
        _, d, _, g = at25(salt, pair(p), fitted)
        return np.nan_to_num(np.concatenate([d, 0.4 * g]), nan=9.0)
    best = None
    for s in ([[8, -4.2, 3, 3], [6, -3.2, 10, 0]] if places else [[9, -4.6]]):
        r = least_squares(off, s, max_nfev=60, x_scale=[1, 0.5, 1, 1][:len(s)])
        best = r if best is None or r.cost < best.cost else best
    return pair(best.x), rows


def heats(salt):
    L = [r for r in eh.heats_of(salt)]
    C = [r for r in eh.capacities_of(salt, below=440)]
    s = read("strong_solutions.json").get(salt, {})
    if salt != "H2SO4" and s:
        top = max([m for _, m, _ in L])
        L += [(T0, m, v * 4.184) for m, v in s["phi_L"]["rows"] if m > top]
        if s.get("phi_C"):
            top = max([m for T, m, _ in C if T == T0])
            C += [(T0, m, v * 4.184) for m, v in s["phi_C"]["rows"] if m > top]
    return L, C


STEADY = ("HCl", "HNO3", "NaOH", "KOH", "LiCl")
BEYOND = (6, 10, 15)   # mol/kg: the other salts, beside which a mixture may be this strong
HOT_T = (283.15, 323.15, 348.15, 373.15, 398.15)


def steady(salt, C):
    """Strong solutions, 10 to 125 degC: [(T, m, phi_Cp)], the apparent heat capacity as at 25 degC. No free measurement above 30 degC was found (KOH: to 6 mol/kg only); without
    this the fitted numbers made it fall to zero in hot 65 % HNO3. The table of strong feeds (src/data/strong-solutions.json) rests on the same assumption, KOH: NaOH's less 50."""
    if salt == "KOH":
        C = [(T, m, v - 50) for T, m, v in heats("NaOH")[1]]
    return [(T, m, v) for t, m, v in C if t == T0 and 4 <= m <= 30 for T in HOT_T] if salt in STEADY else []


BAND = (-70, 131)   # J/(mol K): the lowest and highest apparent heat capacity of the strongest solutions measured, 25 degC (HBr of 5.55 mol/kg, Na2SO4 of 2.08)


# heat capacity of the carbonates at infinite dilution at HOT_T, J/(mol K), from the engine (src/thermo/electrolyte/enthalpy.js: CO2 and its two dissociations); K+ in place of Na+ by ions
CARBONATE_CP0 = {"CO3-2": (2, (-329, -233, -213, -215, -233)), "HCO3-": (1, (-83, 0, 23, 29, 24))}


def carbonate_cp0(cation, anion, ions):
    k, v = CARBONATE_CP0[anion]
    return lambda T: float(np.interp(T, HOT_T, v)) + k * (ions[cation][0] - ions["Na+"][0])


def in_band(M, nc, na, cp0):
    """for every other salt: 0, or how far its apparent heat capacity is outside BAND at 6 to 15 mol/kg"""
    T, m = (x.ravel() for x in np.meshgrid(HOT_T, BEYOND))
    x = (M.heat(T + 1, [nc * m, na * m]) - M.heat(T - 1, [nc * m, na * m])) / (2 * m) + np.array([cp0(t) for t in T])
    return (np.minimum(0, x - BAND[0]) + np.maximum(0, x - BAND[1])) / (400 / m + 10) / math.sqrt(len(T) / 5)


def thermal(salt, pair, L, C, ions):
    M, nc, na = one(salt, pair)
    out = []
    if L:
        T, m, v = map(np.array, zip(*L))
        out.append((T, m, v, M.heat(T, [nc * m, na * m]) / m))
    else:
        out.append(None)
    if C:
        T, m, v = map(np.array, zip(*C))
        h = 1.0
        x = (M.heat(T + h, [nc * m, na * m]) - M.heat(T - h, [nc * m, na * m])) / (2 * h * m)
        out.append((T, m, v, x + np.array([eh.cp0(salt, t, ions) for t in T])))
    else:
        out.append(None)
    return out


MASS = {"HCl": 36.4609, "HNO3": 63.0128, "NaOH": 39.9971, "KOH": 56.1056, "H2SO4": 98.0785}
GAS = {"HCl": "hydrogen-chloride", "HNO3": "nitric-acid"}
MMHG = 0.1333224


@lru_cache(None)
def psat(T):
    return PropsSI("P", "T", T, "Q", 0, "Water") / 1000


def pressures(salt, use):
    """[(T, m, ln p_water, ln p_acid or None)] in kPa, of strong_pressures.json"""
    out = []
    for s in read("strong_pressures.json")["sets"]:
        if s["salt"] == salt and s["use"] == use and s["what"].startswith(("partial", "pressure")):
            for w, t, *p in s["rows"]:
                m = 1000 * (w / 100 if s["columns"][0].startswith("g_per") else w / (100 - w)) / MASS[salt]
                out.append((t + 273.15, m, math.log(p[0] * MMHG), math.log(p[1] * MMHG) if len(p) > 1 else None))
    return out


def boiling_rows(salt, use):
    """[(m, T)] at 1 atm"""
    out = []
    for s in read("strong_pressures.json")["sets"]:
        if s["salt"] == salt and s["what"].startswith("boiling") and s["use"] == use:
            for x, t in s["rows"]:
                m = x if s["columns"][0] == "mol_kg" else x / (1 - x) / MW
                out.append((m, t if s["columns"][1] == "T_K" else 373.124 + t * m / (m + 1 / MW)))
    return out


def ln_p(salt, pair, T, m, ions):
    """ln of the pressure of water and of the acid, kPa"""
    M, nc, na = one(salt, pair)
    la, lg = M.activities(T, [nc * m, na * m])
    w = la + np.log([psat(t) for t in T])
    return w, (np.array([eh.ln_gas(GAS[salt], ions, t) for t in T]) + lg[0] + lg[1] + 2 * np.log(m)) if salt in GAS else None


def fitT(salt, pair, ions, terms=None):
    L, C = heats(salt)
    V = pressures(salt, "fitted")
    if V:
        vT, vm, vw, va = (np.array(x, float) for x in zip(*V))
    B = boiling_rows(salt, "fitted")
    if B:
        bm, bT = (np.array(x) for x in zip(*B))
    if not L and not C:
        return pair, L, C
    m_top = max([r[1] for r in L] + [0])
    terms = terms or (["tau_wca-1", "tau_caw-1"] + (["lnK-1"] + (["lnK-2"] if V else []) if pair.get("N") and salt in OWN else []) + (["tau_wca-2", "tau_caw-2"] if len(C) > 4 else []))
    S = steady(salt, C)
    low = salt not in STEADY   # nothing measured holds its strong solutions, which mixtures reach
    if low and "tau_wca-2" not in terms:
        terms = terms + (["lnK-2"] if salt in OWN else ["tau_wca-2", "tau_caw-2"])   # MgCl2: in its bound water; in the pair it moved the boiling points held back by 1.3 K
    if "lnK-1" in terms and "lnK-2" not in terms and S:
        terms = terms + ["lnK-2"]
    held = lambda r: salt in ("HCl", "NaOH") and r[0] != T0   # Parker's 15, 20 and 30 degC are held back   # noqa: E731
    Cf = [r for r in C if not held(r)]

    def build(p):
        q = {k: (list(v) if isinstance(v, list) else v) for k, v in pair.items()}
        for t, v in zip(terms, p):
            k, i = t.split("-")
            q[k] += [0.0] * (1 + int(i) - len(q[k]))
            q[k][int(i)] = v * (1000 if i == "1" else 1)
        return q

    def off(p):
        a, b = thermal(salt, build(p), L, Cf, ions)
        r = []
        if a:
            r.append((a[3] - a[2]) / (60 + 0.02 * np.abs(a[2])))
        if b:
            r.append((b[3] - b[2]) / (4 + 4 / b[1]) / math.sqrt(max(1, len(Cf) / 20)))
        if S:
            b = thermal(salt, build(p), [], S, ions)[1]
            r.append((b[3] - b[2]) / (170 / b[1] + 3) / math.sqrt(len(S) / (3 if salt == "KOH" else 20)))
        if low:
            r.append(in_band(*one(salt, build(p)), carbonate_cp0(*IONS[salt], ions) if IONS[salt][1] in CARBONATE_CP0 else lambda t: eh.cp0(salt, t, ions)))
        if V:
            w, a = ln_p(salt, build(p), vT, vm, ions)
            r.append((w - vw) / 0.02)
            if a is not None:
                r.append((a - va) / 0.04)
        if B:
            r.append((ln_p(salt, build(p), bT, bm, ions)[0] - math.log(101.325)) / 0.01)
        return np.nan_to_num(np.concatenate(r + [1e-3 * np.array(p)]), nan=99.0)
    r = least_squares(off, [0.0] * len(terms), max_nfev=40)
    return build(r.x), L, C


# ---- sulfuric acid ----------------------------------------------------------------------------------------------------------------------
ACID = (("H+", "HSO4-"), ("H+", "SO4-2"))


def acid_solve(M, T, m):
    """the molalities of H+, HSO4- and SO4-2, ln a_w and ln gamma"""
    pk, dh, dc = eh.second_step()
    T = np.broadcast_to(np.asarray(T, float), m.shape)
    lnk = -pk * math.log(10) - dh / R * (1 / T - 1 / T0) + dc / R * (T0 / T - 1 + np.log(T / T0))
    lo, hi = np.full(m.shape, -14.0), np.full(m.shape, 14.0)   # logit of the share of SO4-2

    def f(u):
        x = 1 / (1 + np.exp(-u))
        n = [m * (1 + x), m * (1 - x), m * x]
        la, lg = M.activities(T, n)
        return u + np.log(n[0]) + lg[0] + lg[2] - lg[1] - lnk, n, la, lg
    fl, fh = f(lo)[0], f(hi)[0]
    for k in range(40):
        u = (lo * fh - hi * fl) / (fh - fl) if k % 3 else (lo + hi) / 2
        v, n, la, lg = f(u)
        lo, fl, hi, fh = np.where(v < 0, u, lo), np.where(v < 0, v, fl), np.where(v < 0, hi, u), np.where(v < 0, fh, v)
        if np.max(np.abs(v)) < 1e-8:
            break
    return n, la, lg


def acid_heat(M, T, m):
    """heat content, J per mol of acid, zero in very much water (all SO4-2)"""
    _, dh, dc = eh.second_step()
    n, _, _ = acid_solve(M, T, m)
    return (M.heat(T, n) - n[1] * (dh + dc * (T - T0))) / m


def fit_acid(ions):
    def model(p):
        q = lambda i, a: [p[i]] + [v * s for v, s in zip(a, (1000, 1))]   # noqa: E731
        b = {"N": p[4], "lnK": [p[5], p[10] * 1000, p[15]]}
        return Model(["H+", "HSO4-", "SO4-2"], [1, -1, -2], {ACID[0]: {"tau_wca": q(0, (p[6], p[11])), "tau_caw": q(1, (p[7], p[12])), **b},
                                                            ACID[1]: {"tau_wca": q(2, (p[8], p[13])), "tau_caw": q(3, (p[9], p[14])), **b}})
    rows = [r for r in table("H2SO4") if r[0] >= 0.5]
    use = rows[::2]
    m, phi, g = np.array(use, float).T
    L = [(T, x, v) for T, x, v in eh.heats_of("H2SO4", 28) if x >= 0.1]
    hT, hm, hv = map(np.array, zip(*L))
    C = [(1000 * w / (100 - w) / 98.0785, cw, ca) for w, _, cw, _, _, ca, _ in read("strong_solutions.json")["H2SO4"]["partial"]["rows"] if w <= 72]
    C = [(x, ((cw / MW + ca * x) * 4.184 - eh.cp_water(T0)) / x) for x, cw, ca in C] + [r for r in eh.acid_capacities() if r[0] < 7]
    cm, cv = map(np.array, zip(*C))
    # hot: the measured change of the heat capacity with temperature (-20 to 25 degC, some to 80), as in the table of strong feeds
    rows_ = [r for r in json.loads((ROOT / "src" / "data" / "strong-solutions.json").read_text())["sulfuric-acid"]["heat"] if 30 <= r[0] <= 72]
    sm, sT, sv = map(np.array, zip(*[(1000 * r[0] / (100 - r[0]) / 98.0785, T, r[2] + r[3] * (T - T0)) for r in rows_[::3] for T in HOT_T[::2]]))

    def parts(p, m, phi, g):
        n, la, lg = acid_solve(model(p), T0, m)
        gam = (2 * (np.log(n[0]) + lg[0]) + np.log(n[2]) + lg[2] - np.log(4 * m**3)) / 3
        return la + 3 * m * MW * phi, gam - np.log(g)
    a = least_squares(lambda p: np.concatenate([x * k for x, k in zip(parts([*p, *[0] * 10], m, phi, g), (1, 0.4))]), [9.4, -5.0, 8.5, -4.0, 1.9, 5.0], max_nfev=30).x

    def hot(q):
        M = model([*a, *q])
        h = acid_heat(M, hT, hm)
        c = (acid_heat(M, T0 + 2 + 0 * cm, cm) - acid_heat(M, T0 - 2 + 0 * cm, cm)) / 4 + eh.curve(ions["SO4-2"], T0)
        w = acid_solve(M, vT, vm)[1] + np.log([psat(t) for t in vT])
        k = (acid_heat(M, sT + 2, sm) - acid_heat(M, sT - 2, sm)) / 4 + np.array([eh.curve(ions["SO4-2"], t) for t in sT])
        return h, c, w, (k - sv) / (170 / sm + 3)
    vT, vm, vw, _ = (np.array(x, float) for x in zip(*pressures("H2SO4", "fitted")))
    q = least_squares(lambda q: np.concatenate([(x - y) / s for (x, y, s) in zip(hot(q), (hv, cv, vw, 0), (200 + 0.01 * np.abs(hv), 12, 0.02, math.sqrt(len(sm) / 20)))] + [0.01 * q]), np.zeros(10), max_nfev=25).x
    M, all_rows = model([*a, *q]), np.array(rows, float).T
    d, g = parts([*a, *q], *all_rows)
    h, c, *_ = hot(q)
    e, k = np.abs(h - hv) / 1000, np.abs(c - cv) * cm / eh.cp_water(T0) * 100
    out = {i: {k: (v if k == "N" else [float(f"{x:.6g}") for x in v]) for k, v in {("tau_wca"): r["tau_wca"], "tau_caw": r["tau_caw"], "N": float(f"{r['N']:.5g}"), "lnK": r["lnK"]}.items()}
           for i, r in ((ACID[0], M.p[0, 1]), (ACID[1], M.p[0, 2]))}
    text = [f"H2SO4     to {rows[-1][0]:g} mol/kg, average / largest deviation in %",
            f"   with bound water   water activity {pct(np.expm1(d))}   gamma {pct(np.expm1(g))}",
            f"   heat of dilution, {len(L)} points to {hm.max():.3g} mol/kg (to {np.abs(hv).max() / 1000:.1f} kJ/mol): {e.mean():.2f} / {e.max():.2f} kJ/mol",
            f"   heat capacity, {len(C)} points, 25 degC, to {cm.max():.3g} mol/kg: {k.mean():.2f} / {k.max():.2f} % of that of the water"]
    note = {"m_max": 27.0, "aw": float(100 * np.abs(np.expm1(d)).max()), "heat": f"{e.mean():.2f} kJ/mol on average, {e.max():.2f} at most, where the heat reaches {np.abs(hv).max() / 1000:.1f}, to {hm.max():.3g} mol/kg"}
    return out, note, "\n".join(text)


# ---- pairs without a table: from the Pitzer model -----------------------------------------------------------------------------------
def from_pitzer(a):
    (c, an), bound, ions = a
    r = eh.shipped()[c, an]
    zc, za = charge(c), -charge(an)
    k = math.gcd(zc, za)
    nc, na = za // k, zc // k
    top = min(r.get("I_max") or 6, 6) / ((nc * zc**2 + na * za**2) / 2)
    m = np.array([0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.7, 0.85, 1.0]) * top
    P = Pitzer({"pairs": [r], "theta": [], "psi": [], "lambda": [], "zeta": []}, {c: zc, an: -za})

    def pitzer(T):
        v = [P.solve({c: nc * x, an: na * x}, T) for x in m]
        return np.array([-(nc + na) * x * MW * y[1] for x, y in zip(m, v)]), np.array([(nc * y[0][c] + na * y[0][an]) / (nc + na) for y in v])

    def model(p):
        q = {"tau_wca": [p[0], p[2] * 1000, p[4]], "tau_caw": [p[1], p[3] * 1000, p[5]]} if len(p) > 4 else {"tau_wca": [p[0], p[2] * 1000], "tau_caw": [p[1], p[3] * 1000]}
        if bound:
            q.update(N=bound[0], lnK=list(bound[1]))
        return Model([c, an], [zc, -za], {(c, an): q}), q
    goal = {T: pitzer(T) for T in (T0, 283.15, 333.15)}

    def off(p, Ts):
        out = []
        for T in Ts:
            la, lg = model(p)[0].activities(T, [nc * m, na * m])
            out += [(la - goal[T][0]) * 3, 0.3 * ((nc * lg[0] + na * lg[1]) / (nc + na) - goal[T][1])]
        return np.nan_to_num(np.concatenate(out), nan=9)
    p = least_squares(lambda p: off([*p, 0, 0], [T0]), [8, -4.2], max_nfev=60).x
    if an in CARBONATE_CP0 and c in ("Na+", "K+"):   # with the band of the heat capacity
        cp0 = carbonate_cp0(c, an, ions)
        q = least_squares(lambda q: np.concatenate([off([*p, *q], [283.15, 333.15]) / 0.01, in_band(model([*p, *q])[0], nc, na, cp0), 1e-3 * q]), [0, 0, 0, 0], max_nfev=60).x
    else:
        q = least_squares(lambda q: off([*p, *q], [283.15, 333.15]), [0, 0], max_nfev=30).x
    d = off([*p, *q], [T0])[:len(m)] / 3
    return (c, an), model([*p, *q])[1], float(top), float(np.abs(np.expm1(d)).max() * 100)


# ---- sodium bicarbonate with carbonate --------------------------------------------------------------------------------------------------
CARBONATES = ("NaHCO3", "Na2CO3")
MIXED = np.array([(.1, .1), (.5, .05), (.5, .5), (1, .02), (1, 1), (2, .05), (2, .5), (1.5, 2), (.3, 2), (3, .1), (3, .5)]).T   # mol/kg of HCO3- and CO3-2
MIXED_T = (T0, 283.15, 313.15, 333.15)   # where the Pitzer numbers are known


def fit_carbonates(bound, ions):
    h, c = MIXED
    names = ("Na+", "HCO3-", "CO3-2")
    P = Pitzer(json.loads((ROOT / "src" / "data" / "pitzer.json").read_text()), dict(zip(names, (1, -1, -2))))
    goal = {}
    for T in MIXED_T:
        v = [P.solve(dict(zip(names, (x + 2 * y, x, y))), T) for x, y in zip(h, c)]
        g = {i: np.array([q[0][i] for q in v]) for i in names}
        goal[T] = (-(2 * h + 3 * c) * MW * np.array([q[1] for q in v]), g["Na+"] + g["HCO3-"], 2 * g["Na+"] + g["CO3-2"], 2 * g["HCO3-"] - g["CO3-2"])
    data = {s: ([r for r in table(s) if r[0] >= 0.1], *heats(s)) for s in CARBONATES}

    def pairs(p):
        return [{"tau_wca": [p[i], p[i + 1] * 1000, p[i + 2]], "tau_caw": [p[i + 3], p[i + 4] * 1000, p[i + 5]], "N": bound[0], "lnK": list(bound[1])} for i in (0, 6)]

    def mixed(p):
        """ln a_w; ln gamma of Na+ HCO3-, of 2 Na+ CO3-2, and of 2 HCO3- against CO3-2 (what the pressure of CO2 follows): model less Pitzer"""
        a, b = pairs(p)
        M, out = Model(list(names), [1, -1, -2], {names[:2]: a, (names[0], names[2]): b}), []
        for T in MIXED_T:
            la, lg = M.activities(T, [h + 2 * c, h, c])
            out.append([x - y for x, y in zip((la, lg[0] + lg[1], 2 * lg[0] + lg[2], 2 * lg[1] - lg[2]), goal[T])])
        return np.array(out)

    def off(p):
        r = []
        for s, q in zip(CARBONATES, pairs(p)):
            rows, L, C = data[s]
            r.append(at25(s, q, rows)[1] / 0.0005)
            t = thermal(s, q, L, [], ions)[0]
            r.append((t[3] - t[2]) / (60 + 0.02 * np.abs(t[2])))
            r.append(in_band(*one(s, q), carbonate_cp0("Na+", IONS[s][1], ions)))
        d = mixed(p)
        return np.nan_to_num(np.concatenate([*r, (d[:, 0] / 0.01).ravel(), (d[:, 1:] / 0.1).ravel(), 1e-3 * np.array(p)]), nan=99.0)
    p = least_squares(off, [6.3, -0.4, 0, -2.9, 0.6, 0, 6.9, 0.7, 0, -3.3, -0.1, 0], max_nfev=80).x
    d, done = np.abs(mixed(p)).max(axis=2).max(axis=0), {}
    note = f"Fitted with {{}}; mixtures to 3 mol/kg, 10 to 60 degC, follow the Pitzer model: ln gamma of the salts within {d[1:3].max():.2f}, of 2 HCO3- against CO3-2 {d[3]:.2f}, water activity {100 * d[0]:.1f} %"
    for s, q in zip(CARBONATES, pairs(p)):
        q = tidy(q)
        t, dw = thermal(s, q, data[s][1], [], ions)[0], np.expm1(at25(s, q, table(s))[1])
        e = np.abs(t[3] - t[2]) / 1000
        heat = f"{e.mean():.2f} kJ/mol on average, {e.max():.2f} at most, where the heat reaches {np.abs(t[2]).max() / 1000:.1f}, to {t[1].max():.3g} mol/kg"
        text = f"{s:9} with the other, to {table(s)[-1][0]:g} mol/kg: water activity {pct(dw)}; heat of dilution {heat}\n   {note.format('the other')}"
        done[s] = [q, text, {"m_max": float(table(s)[-1][0]), "aw": float(100 * np.abs(dw).max()), "heat": heat, "mixture": note.format(CARBONATES[s == CARBONATES[0]])}]
    return done


def tidy(pair):
    return {k: (float(f"{v:.5g}") if k == "N" else [float(f"{x:.6g}") for x in v]) for k, v in pair.items()}


def pct(v):
    v = 100 * np.abs(v)
    return f"{v.mean():.2f} / {v.max():.2f}"


def job(a):
    salt, bound, places, ions = a
    two, rows = fit25(salt)
    text = [f"{salt:9} to {rows[-1][0]:g} mol/kg, average / largest deviation in %"]
    _, d, _, g = at25(salt, two, rows)
    text.append(f"   two numbers        {two['tau_wca'][0]:.4f} {two['tau_caw'][0]:.4f}   water activity {pct(np.expm1(d))}   gamma {pct(np.expm1(g)) if len(g) else '-'}")
    pair = two
    if bound or places:
        pair, _ = fit25(salt, bound, places)
        m, d, k, g = at25(salt, pair, rows)
        text.append(f"   with bound water   {pair['tau_wca'][0]:.4f} {pair['tau_caw'][0]:.4f} N {pair['N']:.3f} lnK {pair['lnK'][0]:.3f}   water activity {pct(np.expm1(d))}   gamma {pct(np.expm1(g)) if len(g) else '-'}")
    pair, L, C = fitT(salt, pair, ions)
    pair = tidy(pair)
    out = {"m_max": float(rows[-1][0]), "aw": 0.0, "heat": None}
    out["aw"] = float(100 * np.abs(np.expm1(at25(salt, pair, rows)[1])).max())
    a, b = thermal(salt, pair, L, C, ions)
    if a:
        e = np.abs(a[3] - a[2]) / 1000
        text.append(f"   heat of dilution, {len(L)} points to {a[1].max():.3g} mol/kg (to {np.abs(a[2]).max() / 1000:.1f} kJ/mol): {e.mean():.2f} / {e.max():.2f} kJ/mol")
        out["heat"] = f"{e.mean():.2f} kJ/mol on average, {e.max():.2f} at most, where the heat reaches {np.abs(a[2]).max() / 1000:.1f}, to {a[1].max():.3g} mol/kg"
    if b:
        e = np.abs(b[3] - b[2]) * b[1] / (1000 + 0) / 4.18 * 100   # as a share of the heat capacity of 1 kg of water
        text.append(f"   heat capacity, {len(C)} points, {b[0].min() - 273.15:.0f} to {b[0].max() - 273.15:.0f} degC: {e.mean():.2f} / {e.max():.2f} % of that of the water")
    return salt, pair, "\n".join(text), out


def charge(ion):
    return SPECIES[ion]["charge"]


SPECIES = json.loads((ROOT / "src" / "data" / "ions.json").read_text())["species"]


def boiling(salt, ln_total, m):
    """K, where the total pressure (ln_total(T, m), kPa, vectorised) is 1 atm"""
    lo, hi = np.full(m.shape, 370.0), np.full(m.shape, 470.0)
    for _ in range(26):
        T = (lo + hi) / 2
        v = ln_total(T, m) - math.log(101.325)
        lo, hi = np.where(v < 0, T, lo), np.where(v < 0, hi, T)
    return (lo + hi) / 2


def compare(a):
    """the pressures and boiling points held back"""
    salt, total, text = a[0], None, []
    if salt == "H2SO4":
        M = Model(["H+", "HSO4-", "SO4-2"], [1, -1, -2], a[1])
        f = lambda T, m: (acid_solve(M, T, m)[1] + np.log([psat(t) for t in T]), None)   # noqa: E731
    else:
        f = lambda T, m: ln_p(salt, a[1], T, m, a[2])   # noqa: E731
    total = lambda T, m: (lambda w, g: w if g is None else np.logaddexp(w, g))(*f(T, m))   # noqa: E731
    for use in ("fitted", "held back"):
        V = pressures(salt, use)
        if not V:
            continue
        T, m, w, g = (np.array(x, float) for x in zip(*V))
        cw, cg = f(T, m)
        text.append(f"   pressure of water, {use}, {len(V)} points: {pct(np.expm1(cw - w))} %, largest at {T[np.abs(cw - w).argmax()] - 273.15:.0f} degC and {m[np.abs(cw - w).argmax()]:.1f} mol/kg"
                    + ("" if cg is None else f"; of the acid {pct(np.expm1(cg - g))} %, largest at {T[np.abs(cg - g).argmax()] - 273.15:.0f} degC and {m[np.abs(cg - g).argmax()]:.1f} mol/kg"))
        if a[3]:
            for i in range(len(V)):
                text.append(f"      {T[i] - 273.15:4.0f} degC {m[i]:5.1f} mol/kg water {math.exp(w[i]) / MMHG:8.2f} {math.exp(cw[i]) / MMHG:8.2f}" + ("" if cg is None else f"   acid {math.exp(g[i]) / MMHG:8.2f} {math.exp(cg[i]) / MMHG:8.2f}"))
    for use in ("fitted", "held back"):
        B = boiling_rows(salt, use)
        if not B:
            continue
        m, t = (np.array(x) for x in zip(*B))
        c = boiling(salt, total, m)
        text.append(f"   boiling at 1 atm, {use}, mol/kg measured calculated: " + ", ".join(f"{q:.3g}: {u - 273.15:.1f} {v - 273.15:.1f}" for q, u, v in zip(m, t, c)))
    return salt, "\n".join(text)


def fit_acid_job(ions):
    pairs, note, text = fit_acid(ions)
    return pairs, text, note


STEPS = {"HCl": 16.8, "HNO3": 37, "H2SO4": 27.5}   # mol/kg: compared with measured pressures to there, beyond the table of activities
I_ACID = 35.0   # mol/kg, the ionic strength of 27.5 mol/kg of sulfuric acid at 25 degC (HSO4- is split to about 14 %)
HOT = {"HCl": 383.15, "HNO3": 398.15, "NaOH": 433.15, "KOH": 440.0, "H2SO4": 413.15, "LiCl": 418.15, "CaCl2": 407.15, "MgCl2": 399.15}


def write(done, lent):
    """src/data/enrtl.json"""
    out = []
    P = eh.shipped()
    for s, (pair, _, note) in done.items():
        for ions, q in (pair.items() if s == "H2SO4" else [(IONS[s], pair)]):
            c, a = ions
            nc, na, zc, za = (1, 1, 1, 1) if s == "H2SO4" else ions_of(s)[2:]
            top = STEPS.get(s, note["m_max"])
            T = [273.15, HOT.get(s, max([round(t, 1) for u in ("fitted", "held back") for m, t in boiling_rows(s, u) if m <= 1.02 * top] or [333.15 if note["heat"] else 298.15]))]
            t = TABLES[s]
            src = [t["source_id"]] + (["parker-1965"] if any(x["salt"] == s and x["source_id"] == "parker-1965" for x in eh.measured()) else []) + (["nbs-tables-1982"] if any(x["salt"] == s and x["source_id"] == "nbs-tables-1982" for x in eh.measured()) else [])
            src += (["ict-1928-vol3"] if any(x["salt"] == s and x["use"] == "fitted" for x in read("strong_pressures.json")["sets"]) else [])
            out.append(record(c, a, q, "fitted", src, T, (I_ACID if s == "H2SO4" else top * (nc * zc**2 + na * za**2) / 2), {"salt": s, "m_max": top, "largest_deviation_water_activity_percent": round(note["aw"], 2)}, note["heat"]))
            if note.get("mixture"):
                out[-1]["mixture"] = note["mixture"]
    for (c, a), q, top, d in lent:
        r = P[c, a]
        e = record(c, a, tidy(q), "estimate" if r["tier"] == "estimate" else r["tier"], r["source_ids"], r["T_K"], r.get("I_max") and min(r["I_max"], 6), r.get("checked"), r.get("heat"))
        out.append({**e, "from": "pitzer", **({"like": r["like"]} if r.get("like") else {}), "largest_deviation_from_pitzer_percent": round(d, 2)})
    out += read("sulfite_fit.json")["enrtl"]["pairs"]   # Na+ with HSO3- and SO3-2: sulfites.py
    order = {i: k for k, i in enumerate(SPECIES)}
    out.sort(key=lambda r: (order[r["cation"]], order[r["anion"]]))
    doc = {"_about": "Electrolyte NRTL numbers for pairs of ions of src/data/ions.json in water (proposal 0035, step E11). Made by validation/python/enrtl_fit.py; do not edit by hand. tau_wca: water and the salt, tau_caw: the salt and water; "
           "bound_water: N places for water on the cation, each filled in the share K a_w / (1 + K a_w), lnK. Each number is [p0, p1, p2]: p(T) = p0 + p1 (1/T - 1/T0) + p2 ln(T/T0), T0 = 298.15 K. alpha = 0.2, closest approach 14.9. from pitzer: no table of "
           "measured activities was read for this pair; the numbers follow those of src/data/pitzer.json. I_max: the largest ionic strength (mol/kg) at which the pair was compared with measured values. T_K: the temperatures it was compared at.",
           "trace": {k: v[0] for k, v in __import__("enrtl_model").TRACE.items()}, "trace_source": "Tables D of Akula et al. 2022 (OSTI 1963954): 8 and -4 for a pair without numbers, used only where one of the two ions is a trace", "alpha": 0.2, "rho": 14.9, "pairs": out}
    f = ROOT / "src" / "data" / "enrtl.json"
    head = {k: v for k, v in doc.items() if k != "pairs"}
    f.write_text(json.dumps(head, indent=1, ensure_ascii=False)[:-2] + ',\n "pairs": [\n  ' + ",\n  ".join(json.dumps(r, ensure_ascii=False) for r in out) + "\n ]\n}\n")
    print(f"{f.relative_to(ROOT)}: {len(out)} pairs")


def record(c, a, q, tier, src, T, top, checked, heat):
    r = {"cation": c, "anion": a, "tau_wca": q["tau_wca"], "tau_caw": q["tau_caw"], "tier": tier, "source_ids": list(dict.fromkeys(src)), "T_K": T}
    if q.get("N"):
        r["bound_water"] = {"N": q["N"], "lnK": q["lnK"]}
    if top:
        r["I_max"] = round(float(top), 3)
    if checked:
        r["checked"] = checked
    if heat:
        r["heat"] = heat if heat[:1].isupper() or heat.startswith("Temp") else f"Heat of dilution at 25 degC off by {heat}"
    return r


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", nargs="+")
    ap.add_argument("--rows", action="store_true", help="every pressure")
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()
    ions = eh.ion_curves(eh.shipped())
    salts = args.only or [s for s in TABLES if s in IONS] + ["H2SO4"]
    first = [s for s in OWN if s in salts or any(s2 != "H2SO4" and LIKE.get(IONS[s2][0]) == s for s2 in salts)]
    with Pool() as pool:
        acid = pool.apply_async(fit_acid_job, (ions,)) if "H2SO4" in salts else None
        done = {s: x for s, *x in pool.map(job, [(s, None, True, ions) for s in first], chunksize=1)}
        water = {c: (done[s][0]["N"], done[s][0]["lnK"]) for c, s in {**LIKE, "H+": "HCl"}.items() if s in done}
        rest = [s for s in salts if s not in done and s != "H2SO4"]
        done.update({s: x for s, *x in pool.map(job, [(s, water.get("H+" if s == "HBr" else IONS[s][0]), False, ions) for s in rest], chunksize=1)})
        if set(CARBONATES) <= set(salts):
            done.update(fit_carbonates(water["Na+"], ions))
        if acid:
            done["H2SO4"] = acid.get()
        seen = dict(pool.map(compare, [(s, done[s][0], ions, args.rows) for s in done], chunksize=1))
        for s in dict.fromkeys([*salts, *first]):
            print(done[s][1])
            if seen[s]:
                print(seen[s])
            print("   ", done[s][0], flush=True)
        if not args.only:
            have = {IONS[s] for s in done if s != "H2SO4"} | set(ACID)
            lent = pool.map(from_pitzer, [(k, water.get(k[0]) if k[0] != "H+" else None, ions) for k in eh.shipped() if k not in have and not (k[0] == "Na+" and k[1] in ("HSO3-", "SO3-2"))], chunksize=4)
            print(f"{len(lent)} pairs from the Pitzer numbers: water activity off by at most", sorted((round(x[3], 2), "/".join(x[0])) for x in lent)[-5:])
            if args.write:
                write(done, lent)
