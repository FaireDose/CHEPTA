"""Fit of the electrolyte NRTL numbers of salts with methanol and ethanol (proposal 0035, step E11, second part): src/data/enrtl-alcohol.json.

    python validation/python/enrtl_alcohol_fit.py                      # every fit, with its deviations (about a minute)
    python validation/python/enrtl_alcohol_fit.py --only NaCl:ethanol
    python validation/python/enrtl_alcohol_fit.py --write

Model: enrtl_alcohol_model.py. The numbers in water (src/data/enrtl.json) and CHEPTA's NRTL pairs are not touched. For each salt and alcohol four numbers at 25 degC, with a
change by temperature where the data show one:  tau_sca, tau_cas (alcohol and salt), t1, t2 (energy of moving the salt from water to the alcohol, on top of the Born term).
Data: validation/data/electrolytes/salts_with_alcohol.json. Every second row of each set is held back; the sets of TESTS are held back as a whole.
CHEPTA's NRTL pairs are not exact themselves (water + ethanol since 2027-01-01 with heats and dilute data, before at 1 atm only: the activity coefficients at
infinite dilution with KCl, 0.24 too high in ln with the old pair, are now 0.03 off without a correction). Where a set has rows without salt, the deviation of the pair there is taken off, so the fit follows
what the salt does. The solubility constants of the crystals are those of the solutions in water (src/data/enrtl-crystals.json, read through node).
A number that the data leave open is held near that of the well-known salts (PRIOR), so that no number runs away.
"""
import argparse
import json
import math
import subprocess
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from CoolProp.CoolProp import PropsSI
from scipy.optimize import least_squares

sys.path.insert(0, str(Path(__file__).resolve().parent))
from enrtl_alcohol_model import BETA, M, MW, T0, Mixed, Solvents, engine_pairs, nrtl_pairs, polynomial   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
SETS = json.loads((ROOT / "validation/data/electrolytes/salts_with_alcohol.json").read_text())["sets"]
IONS = {"NaCl": ("Na+", 1, "Cl-", 1), "KCl": ("K+", 1, "Cl-", 1), "CaCl2": ("Ca+2", 1, "Cl-", 2), "KCH3COO": ("K+", 1, "CH3COO-", 1), "NaCH3COO": ("Na+", 1, "CH3COO-", 1), "NaBr": ("Na+", 1, "Br-", 1),
        "NaNO3": ("Na+", 1, "NO3-", 1), "NH4Cl": ("NH4+", 1, "Cl-", 1), "Na2SO4": ("Na+", 2, "SO4-2", 1), "K2SO4": ("K+", 2, "SO4-2", 1), "NaOH": ("Na+", 1, "OH-", 1), "Na2CO3": ("Na+", 2, "CO3-2", 1),
        "(NH4)2SO4": ("NH4+", 2, "SO4-2", 1)}
Z = {"Na+": 1, "K+": 1, "Ca+2": 2, "NH4+": 1, "Cl-": -1, "Br-": -1, "NO3-": -1, "CH3COO-": -1, "OH-": -1, "SO4-2": -2, "CO3-2": -2}
KEYS = ("tau_sca", "tau_cas", "t1", "t2")
THIRD = ("CaCl2",)   # the salts whose energy of moving changes with the strength of the solution: a fifth number, u
PRIOR = {"tau_sca": (6, 2), "tau_cas": (0, 4), "t1": (0, 8), "t2": (3, 4), "u": (0, 20)}
SLOPE = {"tau_sca": 1000, "tau_cas": 500, "t1": 3000, "t2": 3000, "u": 3000}   # K, the usual size of a change by 1/T
BORN = 3.0
# ---- the solvents: pure permittivities 15 to 35 degC (doi 10.1021/je800593p, ThermoML), A + B (1/T - 1/T0); the mixture by mass (as in the open IDAES package), checked with doi 10.1016/j.jct.2012.08.009
EPS = {"methanol": [(288.15, 34.62), (293.15, 33.60), (298.15, 32.60), (303.15, 31.65), (308.15, 30.72)], "ethanol": [(288.15, 25.92), (293.15, 25.12), (298.15, 24.35), (303.15, 23.60), (308.15, 22.87)]}


def engine():
    """what the engine knows: water's permittivity, molar volumes, ln K of the crystals; on a grid of temperatures"""
    code = """
import { pure } from "./src/thermo/pure.js"; import { permittivity } from "./src/thermo/electrolyte/water.js"; import { stateTP, saturationT, psat } from "./src/thermo/iapws/if97.js";
import { crystalFunctions, crystalFor, CRYSTALS } from "./src/thermo/electrolyte/crystals.js"; import { ionLiquid } from "./src/thermo/electrolyte/liquid.js";
const o = { T: [], eps: [], water: [], methanol: [], ethanol: [], lnK: {} }, liq = ionLiquid(["water", "sodium-chloride"], null, "ENRTL");
for (let T = 273.15; T <= 425; T += 4) { const p = psat(T), hot = p > 101.325; o.T.push(T); o.eps.push(permittivity(T, Math.max(101.325, p))); o.water.push(0.018015268 / (hot ? saturationT(T).liquid.rho : stateTP(T, 101.325).rho));
  for (const s of ["methanol", "ethanol"]) { const q = pure(s); o[s].push(q.MW / 1000 / q.property("liquidDensity", T)); } }
for (const c of CRYSTALS) { const f = crystalFunctions(crystalFor(c, "ENRTL"), liq.heatOf); o.lnK[c.id] = o.T.map(f.lnK); }
console.log(JSON.stringify(o));"""
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", code], cwd=ROOT, capture_output=True, text=True, check=True).stdout)


ENGINE = engine()
GRID = np.array(ENGINE["T"])
basis = lambda T: np.array([np.ones_like(T), 1 / T - 1 / T0, np.log(T / T0)]).T   # noqa: E731
VOLUME = {k: [float(f"{v:.7g}") for v in np.linalg.lstsq(basis(GRID), np.array(ENGINE[k]) * 1e6, rcond=None)[0]] for k in ("water", "methanol", "ethanol")}   # cm3/mol
LN_EPS_WATER = np.linalg.lstsq(basis(GRID), np.log(ENGINE["eps"]), rcond=None)[0]
EPS_FIT = {}
for _s, _v in EPS.items():
    _t = np.array([r[0] for r in _v])
    _q = np.linalg.lstsq(np.array([np.ones_like(_t), 1 / _t - 1 / T0]).T, np.array([r[1] for r in _v]), rcond=None)[0]
    EPS_FIT[_s] = [round(float(_q[0]), 3), round(float(_q[1]), 1)]
SOLVENTS = Solvents({"water": lambda T: np.exp(polynomial(LN_EPS_WATER, T)), **{s: (lambda T, p=p: polynomial(p, T)) for s, p in EPS_FIT.items()}},
                    {s: (lambda T, p=p: polynomial(p, T)) for s, p in VOLUME.items()}, nrtl_pairs())
WATER = engine_pairs()
_psat = {}


def psat(s, T):
    out = []
    for t in np.atleast_1d(T):
        k = (s, float(t))
        if k not in _psat:
            _psat[k] = PropsSI("P", "T", k[1], "Q", 0, s.capitalize()) / 1000
        out.append(_psat[k])
    return np.array(out)


def model(salt, names, numbers):
    """numbers: {alcohol: {tau_sca, ...}}"""
    c, nc, a, na = IONS[salt]
    return Mixed([c, a], [Z[c], Z[a]], WATER, SOLVENTS, names, {(s, c, a): numbers[s] for s in names}, {c: BORN, a: BORN}), nc, na


def activities(mod, alcohol, T, x, m):
    """x: mole fraction of the alcohol (or a list, one for each) without the salt; m: mol of salt per kg of solvent"""
    M_, nc, na = mod
    xs = [np.clip(np.asarray(v, float), 1e-9, 1 - 1e-7) for v in (x if isinstance(x, list) else [x])]
    m = np.maximum(np.asarray(m, float), 1e-10)
    kg = (1 - sum(xs)) * MW + sum(v * M[s] for v, s in zip(xs, M_.names))
    return M_.activities(np.asarray(T, float), 1 - sum(xs), xs, [nc * m * kg, na * m * kg])


CRYSTAL = {"NaCl": "NaCl", "KCl": "KCl", "NH4Cl": "NH4Cl", "K2SO4": "K2SO4", "Na2SO4": ("Na2SO4·10H2O", 305.5, "Na2SO4")}
HYDRATE = {"Na2SO4·10H2O": 10}


def ln_k(salt, T):
    c = CRYSTAL[salt]
    if isinstance(c, str):
        return np.interp(T, GRID, ENGINE["lnK"][c]), np.zeros_like(T)
    cold = T < c[1]
    return np.where(cold, np.interp(T, GRID, ENGINE["lnK"][c[0]]), np.interp(T, GRID, ENGINE["lnK"][c[2]])), np.where(cold, HYDRATE[c[0]], 0)


def deviations(s, mod, lnk=None):
    """model less measured: vle [ln P, y], pressure [ln P], activity, gamma, gamma_inf [ln], solubility [ln m, about]"""
    R, k, alc, salt = np.array(s["rows"], float), s["kind"], s["alcohol"], s["salt"]
    nc, na = mod[1:]
    nu = nc + na
    if k in ("vle", "pressure"):
        la, (ls,), _ = activities(mod, alc, R[:, 0], R[:, 1], R[:, 2])
        pa, pw = np.exp(ls) * psat(alc, R[:, 0]), np.exp(la) * psat("water", R[:, 0]) * (R[:, 1] < 1)
        return [np.log((pa + pw) / R[:, 3])] + ([pa / (pa + pw) - R[:, 4]] if k == "vle" else [])
    if k == "vle4":
        la, (l1, l2), _ = activities(mod, None, R[:, 0], [R[:, 1], R[:, 2]], R[:, 3])
        p = [np.exp(l1) * psat("methanol", R[:, 0]), np.exp(l2) * psat("ethanol", R[:, 0]), np.exp(la) * psat("water", R[:, 0])]
        return [np.log(sum(p) / R[:, 4]), p[0] / sum(p) - R[:, 5], p[1] / sum(p) - R[:, 6]]
    if k == "activity":
        la, (ls,), _ = activities(mod, alc, R[:, 0], R[:, 1], R[:, 2])
        return [np.where(R[:, 1] == 1, ls, la) - np.log(R[:, 3])]
    if k == "gamma":
        g = [(nc * i[0] + na * i[1]) / nu - np.log(m) for m in (R[:, 2], np.full(len(R), 1e-8)) for _, _, i in [activities(mod, alc, R[:, 0], R[:, 1], m)]]
        return [g[0] - g[1] - np.log(R[:, 3])]
    if k == "gamma_inf":
        x = np.full(len(R), 1e-6)
        _, (ls,), _ = activities(mod, alc, R[:, 0], x, R[:, 2])
        return [ls - np.log(1e-6 / (1 + R[:, 2] * MW * nu)) - np.log(R[:, 3])]
    if k == "solubility":
        la, _, i = activities(mod, alc, R[:, 0], R[:, 1], R[:, 2])
        K, w = ln_k(salt, R[:, 0]) if lnk is None else (lnk[0] + lnk[1] * (1 / R[:, 0] - 1 / T0), 0)
        return [(nc * i[0] + na * i[1] + w * la - K) / nu]
    if k == "tie":   # [T, x', m', x'', m'']: the same activities in both liquids
        a, b = (activities(mod, alc, R[:, 0], R[:, j], R[:, j + 1]) for j in (1, 3))
        return [a[0] - b[0], a[1][0] - b[1][0], ((nc * a[2][0] + na * a[2][1]) - (nc * b[2][0] + na * b[2][1])) / nu]
    raise ValueError(k)


NEUTRAL = {"tau_sca": [6], "tau_cas": [-3], "t1": [3], "t2": [3]}


def pair_error(s):
    """how far CHEPTA's NRTL pair is off without salt, from the rows of the same laboratory; None without such rows"""
    source = {"je049783k": "je049783k", "mishima1987": "mishima1987", "matsuyama1995": "mishima1987"}.get(s["source"])
    if s["kind"] != "vle" or not source:
        return None
    bare = next(q for q in SETS if q["source"] == source and q["kind"] == "vle")
    q = {**bare, "rows": [r for r in bare["rows"] if r[2] == 0]}
    off, Q, out = deviations(q, model("NaCl", [s["alcohol"]], {s["alcohol"]: NEUTRAL})), np.array(q["rows"]), []
    for d in off:
        v = []
        for r in s["rows"]:
            near = np.where(np.abs(Q[:, 0] - r[0]) < 8)[0]
            near = near[np.argsort(Q[near, 1])]
            v.append(np.interp(r[1], Q[near, 1], d[near]))
        out.append(np.array(v))
    return out


def usable(s):
    """the rows a fit may take"""
    rows = s["rows"]
    if s["source"] == "je020173z":   # its stated uncertainty is 0.02 in the mass fraction: worthless where little dissolves
        rows = [r for r in rows if r[2] > 1]
    if s["salt"] == "CaCl2":   # beyond this the numbers in water themselves are not known
        rows = [r for r in rows if r[2] < 7]
    if s["source"] == "ohe1971":   # two rows of the same liquid (0.542 and 0.543 methanol, 0.377 ethanol) with y 0.553 and 0.335: the second contradicts the first and every neighbour
        rows = [r for r in rows if r[1] != 0.543]
    if s["salt"] == "NaBr" and s["kind"] == "solubility":   # the crystal without water only
        rows = [r for r in rows if r[1] > 0.45 or r[0] > 340]
    if s["kind"] in ("solubility",):
        rows = [r for r in rows if r[1] > 0]
    return rows


WEIGHT = {"vle": (25, 25), "pressure": (25,), "activity": (40,), "gamma": (8,), "gamma_inf": (15,), "solubility": (8,), "tie": (4, 4, 4), "vle4": (25, 25, 25)}
CALCIUM = {"vle": (25, 45), "pressure": (15,), "vle4": (25, 45, 45)}   # no set of numbers meets all of its data: the composition of the vapour counts more here
TESTS = ("j.fluid.2016.08.030 KCl", "acs.jced.8b00081", "magalhaes2014")


def is_test(s):
    return s["source"] in TESTS or f"{s['source']} {s['salt']}" in TESTS


"""fits: which numbers change with temperature"""
FITS = {
    ("NaCl", "methanol"): ("t1", "t2", "tau_sca"), ("NaCl", "ethanol"): ("t1", "t2"), ("KCl", "ethanol"): ("t1", "t2"), ("CaCl2", "ethanol"): ("tau_sca", "tau_cas", "t1"),
    ("KCH3COO", "ethanol"): (), ("K2SO4", "ethanol"): ("t1",), ("Na2SO4", "ethanol"): ("t1",), ("KCl", "methanol"): (), ("NaOH", "ethanol"): (), ("Na2CO3", "ethanol"): (), ("(NH4)2SO4", "ethanol"): (),
    ("CaCl2", "methanol"): ("tau_sca",),
}


def split(s):
    """fitted and held-back rows: every second one, in the order of composition, then strength"""
    rows = sorted(usable(s), key=lambda r: (round(r[0]), r[1], r[2]))
    return (rows[::2], rows[1::2]) if len(rows) > 3 else (rows, [])


def numbers_of(s, alcohol, numbers, others):
    """the names of the alcohols in a set and their numbers"""
    return (["methanol", "ethanol"], {alcohol: numbers, **others}) if s["kind"] == "vle4" else ([alcohol], {alcohol: numbers})


def report(salt, alcohol, numbers, others=None, lnk=None):
    lines = []
    for s in SETS:
        if s["salt"] != salt or s["alcohol"] != alcohol or s["kind"] in ("split",):
            continue
        if s["kind"] == "solubility" and salt not in CRYSTAL and lnk is None or s["kind"] == "vle4" and not others:
            continue
        test = is_test(s)
        for label, rows in ((("test", usable(s)),) if test else zip(("fitted", "held back"), split(s))):
            if not rows:
                continue
            q = {**s, "rows": rows}
            d, base = deviations(q, model(salt, *numbers_of(s, alcohol, numbers, others)), lnk), pair_error(q)
            txt = " | ".join(f"{np.mean(np.abs(v)):.4f} {np.max(np.abs(v)):.4f}" for v in d)
            if base:
                txt += "   the salt alone: " + " | ".join(f"{np.mean(np.abs(v - b)):.4f} {np.max(np.abs(v - b)):.4f}" for v, b in zip(d, base))
            lines.append(f"  {s['source']:22s}{s['kind']:11s}{label:10s}{len(rows):4d}  {txt}")
    return lines


# Salts whose solutions were seen as one liquid at every share of ethanol: the numbers may not split them, 25 to 85 degC, up to a strength (mol of salt per kg of solvent) at each
# share of alcohol: for CaCl2 and potassium acetate the strongest solutions measured, for NaCl and KCl about twice what dissolves (je049782s, je020173z; KCl dissolves more in the heat)
SHARES = [0.03, 0.08, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95]
STABLE = {("NaCl", "ethanol"): [10, 8.2, 6.8, 4.4, 2.4, 1.1, 0.5, 0.25, 0.18, 0.1, 0.05], ("KCl", "ethanol"): [9, 7.5, 6, 4.4, 2.7, 1.5, 0.8, 0.35, 0.15, 0.08, 0.05],
          ("KCH3COO", "ethanol"): [3] * 11, ("CaCl2", "ethanol"): [2.5, 3, 3.5, 4.5, 5, 5, 5, 5, 5, 5, 5]}
CURVED = {"CaCl2": 0.03}   # the margin, 0.015 for the others; CaCl2 costs nothing in the misfit and keeps strong brine with little ethanol one liquid


def curvature(mod, alcohol, top):
    """the smaller eigenvalue of the second derivatives of G/RT by the amounts of alcohol and salt, each times the square root of the two amounts: a liquid is stable above 0"""
    nc, na = mod[1:]
    T, x, m = (v.ravel() for v in np.meshgrid([298.15, 325, 358], SHARES, [0.08, 0.2, 0.4, 0.7, 1.0]))
    m = m * np.interp(x, SHARES, top)
    w, n, s = 1 - x, x, m * ((1 - x) * MW + x * M[alcohol])
    h = 1e-4

    def at(n, s):
        _, (la,), i = activities(mod, alcohol, T, n / (n + w), s / (w * MW + n * M[alcohol]))
        return la, nc * i[0] + na * i[1] - (nc + na) * np.log(w * MW)
    p, q, r, t = at(n * (1 + h), s), at(n * (1 - h), s), at(n, s * (1 + h)), at(n, s * (1 - h))
    aa, ss, sa = (p[0] - q[0]) / (2 * h) * n, (r[1] - t[1]) / (2 * h) * s, (r[0] - t[0]) / (2 * h) * n
    a, b, c = aa / n, ss / s / (nc + na), sa / np.sqrt(n * s * (nc + na))
    return (a + b) / 2 - np.sqrt((a - b)**2 / 4 + c**2)


def fit(job):
    (salt, alcohol), slopes, others = job
    KEYS = ("tau_sca", "tau_cas", "t1", "t2") + (("u",) if salt in THIRD else ())
    nk, data = len(KEYS), []
    for s in SETS:
        if s["salt"] == salt and s["alcohol"] == alcohol and s["kind"] in WEIGHT  and (s["kind"] != "vle4" or others) and not is_test(s) and not (s["kind"] == "solubility" and salt not in CRYSTAL and salt != "NaBr"):
            q = {**s, "rows": split(s)[0]}
            data.append((q, pair_error(q)))

    def numbers(p):
        out = {k: [float(p[i])] for i, k in enumerate(KEYS)}
        for i, k in enumerate(slopes):
            out[k].append(float(p[nk + i]) * SLOPE[k])
        return out

    free = 2 if salt == "NaBr" else 0   # ln K of a crystal that CHEPTA does not have, and its change by 1/T

    def constant(p):
        return (p[-2], p[-1] * 1000) if free else None

    def off(p):
        n, out = numbers(p), []
        for q, base in data:
            for j, (v, w) in enumerate(zip(deviations(q, model(salt, *numbers_of(q, alcohol, n, others)), constant(p)), {**WEIGHT, **(CALCIUM if salt == "CaCl2" else {})}[q["kind"]])):
                v = v - base[j] if base else v
                out.append(np.nan_to_num(8 * np.tanh(v * w / 8), nan=8) / len(v)**0.25)
        if (salt, alcohol) in STABLE:
            out.append(3 * np.minimum(0, np.nan_to_num(curvature(model(salt, [alcohol], {alcohol: n}), alcohol, STABLE[salt, alcohol]), nan=-2) - CURVED.get(salt, 0.015)))
        out.append([(p[i] - PRIOR[k][0]) / PRIOR[k][1] * 0.3 for i, k in enumerate(KEYS)] + [0.3 * v for v in p[nk:nk + len(slopes)]])
        return np.concatenate(out)
    best = None
    for start in ([6, -3, 3, 3], [5, 3, -7, 6]):
        r = least_squares(off, start + [0.0] * (nk - 4 + len(slopes)) + [5.0, 0.0][:free], x_scale=[1, 0.5, 1, 1] + [5] * (nk - 4) + [1] * ( len(slopes) + free), max_nfev=40)
        best = r if best is None or r.cost < best.cost else best
    n = {k: [float(f"{v:.6g}") for v in q] for k, q in numbers(best.x).items()}
    return (salt, alcohol), n, [f"{salt} with {alcohol}: {best.cost:.2f}  " + "  ".join(f"{k} {v}" for k, v in n.items())] + report(salt, alcohol, n, others, constant(best.x))


# What else is known of a pair: highest ionic strength (mol per kg of water and alcohol) and the temperatures compared, tier
ESTIMATE = {("KCl", "methanol"): "measured in methanol without water only: between it and water the numbers follow from the general shape"}
ONE_LIQUID = {("CaCl2", "ethanol")}   # boils as one liquid from water to ethanol (Hashitani 1968), so a split that the model finds is its error
FAR_OFF = {("NaCl", "ethanol"): {"I_above": 0, "x_above": 0.35, "x_below": 0.8, "text": "from 35 to 80 mol % of ethanol the one measured set finds a third to two thirds of the NaCl dissolved that is calculated"},
           ("KCl", "ethanol"): {"I_above": 0, "x_above": 0.35, "x_below": 0.8, "text": "from 35 to 80 mol % of ethanol the one measured set finds half to 0.9 of the KCl dissolved that is calculated"},
           ("CaCl2", "ethanol"): {"I_above": 6, "x_below": 2, "text": "with much CaCl2 beside ethanol the pressure is 14 % off on average near 1 atm, up to 25 % (the boiling point up to 6 °C); the share of ethanol in the vapour 2 mol %, up to 4"}}   # where the method is worst, for a warning
LIKE = {("NaCH3COO", "ethanol"): ("KCH3COO", "compared with boiling points and vapour compositions of a dilute solution only (0.08 mol/kg)", 3.0, 0.95)}
DEFAULT = {"ethanol": "KCl", "methanol": "NaCl"}   # any other pair of ions, to 5 mol % of alcohol


def reach(salt, alcohol):
    """largest share of alcohol and ionic strength compared, and the temperatures"""
    c, nc, a, na = IONS[salt]
    k = (nc * Z[c]**2 + na * Z[a]**2) / 2
    x, m, T = [], [], []
    for s in SETS:
        if s["salt"] == salt and (s["alcohol"] == alcohol or s["kind"] == "vle4" and alcohol == "ethanol") and s["kind"] != "split":
            for r in usable(s):
                T.append(r[0])
                x += [r[1], r[3]] if s["kind"] == "tie" else [r[1] + r[2]] if s["kind"] == "vle4" else [r[1]]
                m += [r[2], r[4]] if s["kind"] == "tie" else [r[3] if s["kind"] == "vle4" else r[2]]
    return round(max(x), 3), round(k * max(m), 1), [min(T), max(T)]


def write(done):
    pairs = []
    for (salt, alcohol), n in sorted(done.items(), key=lambda q: (q[0][1], q[0][0])):
        c, _, a, _ = IONS[salt]
        x, I, T = reach(salt, alcohol)
        ids = sorted({"mixed-solvent-" + s["source"] for s in SETS if s["salt"] == salt and s["alcohol"] == alcohol and s["kind"] != "split"})
        note = ESTIMATE.get((salt, alcohol))
        if note:   # what dissolves in dry methanol says nothing on how strong a solution in water may be
            I = 4.8
        pairs.append({"salt": salt, "alcohol": alcohol, "cation": c, "anion": a, **n, "tier": "estimate" if note else "fitted", **({"note": note} if note else {}), **({"one_liquid": True} if (salt, alcohol) in ONE_LIQUID else {}), **({"far_off": FAR_OFF[(salt, alcohol)]} if (salt, alcohol) in FAR_OFF else {}), "x_max": x, "I_max": I, "T_K": T, "source_ids": ids})
    for (salt, alcohol), (like, note, I, x) in LIKE.items():
        q = next(p for p in pairs if p["salt"] == like and p["alcohol"] == alcohol)
        c, _, a, _ = IONS[salt]
        pairs.append({"salt": salt, "alcohol": alcohol, "cation": c, "anion": a, **{k: q[k] for k in KEYS}, "tier": "estimate", "like": like, "note": note, "x_max": x, "I_max": I, "T_K": [298.15, 353.95], "source_ids": q["source_ids"] + ["mixed-solvent-magalhaes2014"]})
    from enrtl_alcohol_model import KAPPA
    doc = {"_about": "Electrolyte NRTL numbers of salts with methanol and ethanol, beside those with water in enrtl.json (proposal 0035, step E11, second part). Made by validation/python/enrtl_alcohol_fit.py; do not edit by hand. "
                     "tau_sca: alcohol and salt, tau_cas: salt and alcohol; t1, t2, u: energy of moving the salt from water into the alcohol over R T, per mole of charge: w (t1 + t2 (1 - w) + u P/N), w the mass fraction of the alcohol in the free solvents. "
                     "Each number is [p0, p1]: p0 + p1 (1/T - 1/T0), T0 = 298.15 K. x_max: largest mole fraction of the alcohol without the salt, I_max: largest ionic strength in mol per kg of water and alcohol, T_K: temperatures at which the pair was compared with measured values. "
                     "eps: relative permittivity A + B (1/T - 1/T0); volume_cm3_mol: [p0, p1, p2] with p2 ln(T/T0); share: water's activity in the mixture without salt is near n_w/(n_w + share n_s); one_liquid: measured as one liquid at every composition; far_off: where the method is worst, for a warning; place: how well alcohol takes a place on the cation against water (1 where not named). default: the numbers any other pair takes, up to its x_max and I_max, as an estimate.",
           "solvents": {s: {"eps": EPS_FIT[s], "volume_cm3_mol": VOLUME[s], "share": BETA[s], "eps_source_ids": ["mixed-solvent-permittivity", "mixed-solvent-permittivity-water"]} for s in ("methanol", "ethanol")},
           "water_volume_cm3_mol": VOLUME["water"], "born_radius_A": BORN, "place": KAPPA,
           "default": {s: {"like": d, "x_max": 0.05, "I_max": 4.0} for s, d in DEFAULT.items()}}
    text = json.dumps(doc, ensure_ascii=False, indent=1)[:-2] + ',\n "pairs": [\n  ' + ",\n  ".join(json.dumps(p, ensure_ascii=False) for p in pairs) + "\n ]\n}\n"
    (ROOT / "src/data/enrtl-alcohol.json").write_text(text)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    jobs = [(k, v, None) for k, v in FITS.items() if not a.only or ":".join(k) in a.only]
    second = [j for j in jobs if j[0] == ("CaCl2", "methanol")]   # its boiling points hold ethanol too, so that comes first
    print("permittivity", EPS_FIT, "volume", VOLUME)
    # with --only, the other pairs keep the numbers of the file
    done = {(p["salt"], p["alcohol"]): {k: p[k] for k in KEYS + ("u",) if k in p} for p in json.loads((ROOT / "src/data/enrtl-alcohol.json").read_text())["pairs"] if a.only and (p["salt"], p["alcohol"]) in FITS}
    with Pool(4) as pool:
        for key, n, lines in pool.imap(fit, [j for j in jobs if j not in second]):
            done[key] = n
            print("\n".join(lines), flush=True)
    for key, slopes, _ in second:
        _, n, lines = fit((key, slopes, {"ethanol": done["CaCl2", "ethanol"]}))
        done[key] = n
        print("\n".join(lines), flush=True)
    if a.write:
        write(done)
