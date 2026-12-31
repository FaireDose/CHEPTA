"""Fit of the electrolyte NRTL numbers of salts with methanol and ethanol (proposal 0035, step E11, second part): src/data/enrtl-alcohol.json.

    python validation/python/enrtl_alcohol_fit.py                      # every fit, with its deviations (about a minute)
    python validation/python/enrtl_alcohol_fit.py --only NaCl:ethanol
    python validation/python/enrtl_alcohol_fit.py --write

Model: enrtl_alcohol_model.py. The numbers in water (src/data/enrtl.json) and CHEPTA's NRTL pairs are not touched. For each salt and alcohol four numbers at 25 degC, with a
change by temperature where the data show one:  tau_sca, tau_cas (alcohol and salt), t1, t2 (energy of moving the salt from water to the alcohol, on top of the Born term).
Data: validation/data/electrolytes/salts_with_alcohol.json. Every second row of each set is held back; the sets of TESTS are held back as a whole.
CHEPTA's NRTL pairs were fitted at 1 atm: at 25 degC they are off themselves. Where a set has rows without salt, the deviation of the pair there is taken off, so the fit follows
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
PRIOR = {"tau_sca": (6, 2), "tau_cas": (-3, 1.5), "t1": (3, 6), "t2": (3, 4)}
SLOPE = {"tau_sca": 1000, "tau_cas": 500, "t1": 3000, "t2": 3000}   # K, the usual size of a change by 1/T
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
    if s["kind"] in ("solubility",):
        rows = [r for r in rows if r[1] > 0]
    return rows


WEIGHT = {"vle": (25, 25), "pressure": (25,), "activity": (40,), "gamma": (8,), "solubility": (8,), "tie": (4, 4, 4), "vle4": (25, 25, 25)}
TESTS = ("j.fluid.2016.08.030", "acs.jced.8b00081", "souza2014")
"""fits: which numbers change with temperature"""
FITS = {
    ("NaCl", "methanol"): ("t1", "t2", "tau_sca"), ("NaCl", "ethanol"): ("t1", "t2"), ("KCl", "ethanol"): ("t1", "t2"), ("CaCl2", "ethanol"): ("tau_sca", "tau_cas", "t1", "t2"),
    ("KCH3COO", "ethanol"): (), ("K2SO4", "ethanol"): ("t1",), ("Na2SO4", "ethanol"): ("t1",), ("NH4Cl", "ethanol"): (), ("KCl", "methanol"): (),
}


def split(s):
    """fitted and held-back rows: every second one, in the order of composition, then strength"""
    rows = sorted(usable(s), key=lambda r: (round(r[0]), r[1], r[2]))
    return (rows[::2], rows[1::2]) if len(rows) > 3 else (rows, [])


def report(name, salt, alcohol, numbers):
    lines = []
    for s in SETS:
        if s["salt"] != salt or s["alcohol"] != alcohol or s["kind"] in ("split",):
            continue
        if s["kind"] == "solubility" and salt not in CRYSTAL:
            continue
        test = s["source"] in TESTS
        for label, rows in ((("test", usable(s)),) if test else zip(("fitted", "held back"), split(s))):
            if not rows:
                continue
            q = {**s, "rows": rows}
            d, base = deviations(q, model(salt, [alcohol], {alcohol: numbers})), pair_error(q)
            txt = " | ".join(f"{np.mean(np.abs(v)):.4f} {np.max(np.abs(v)):.4f}" for v in d)
            if base:
                txt += "   the salt alone: " + " | ".join(f"{np.mean(np.abs(v - b)):.4f} {np.max(np.abs(v - b)):.4f}" for v, b in zip(d, base))
            lines.append(f"  {s['source']:22s}{s['kind']:11s}{label:10s}{len(rows):4d}  {txt}")
    return lines


def fit(job):
    (salt, alcohol), slopes = job
    data = []
    for s in SETS:
        if s["salt"] == salt and s["alcohol"] == alcohol and s["kind"] in WEIGHT and s["kind"] != "vle4" and s["source"] not in TESTS and not (s["kind"] == "solubility" and salt not in CRYSTAL):
            q = {**s, "rows": split(s)[0]}
            data.append((q, pair_error(q)))
    names = list(KEYS) + [f"{k}'" for k in slopes]

    def numbers(p):
        out = {k: [float(p[i])] for i, k in enumerate(KEYS)}
        for i, k in enumerate(slopes):
            out[k].append(float(p[4 + i]) * SLOPE[k])
        return out

    def off(p):
        mod, out = model(salt, [alcohol], {alcohol: numbers(p)}), []
        for q, base in data:
            for j, (v, w) in enumerate(zip(deviations(q, mod), WEIGHT[q["kind"]])):
                v = v - base[j] if base else v
                out.append(np.nan_to_num(8 * np.tanh(v * w / 8), nan=8) / len(v)**0.25)
        out.append([(p[i] - PRIOR[k][0]) / PRIOR[k][1] * 0.3 for i, k in enumerate(KEYS)] + [0.3 * v for v in p[4:]])
        return np.concatenate(out)
    best = None
    for start in ([6, -3, 3, 3], [4.5, -2.5, 2, 4]):
        r = least_squares(off, start + [0.0] * len(slopes), x_scale=[1, 0.5, 1, 1] + [1] * len(slopes), max_nfev=40)
        best = r if best is None or r.cost < best.cost else best
    n = {k: [float(f"{v:.6g}") for v in q] for k, q in numbers(best.x).items()}
    return (salt, alcohol), n, [f"{salt} with {alcohol}: {best.cost:.2f}  " + "  ".join(f"{k} {v}" for k, v in n.items())] + report("", salt, alcohol, n), names


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    jobs = [(k, v) for k, v in FITS.items() if not a.only or ":".join(k) in a.only]
    print("permittivity", EPS_FIT, "volume", VOLUME)
    with Pool(4) as pool:
        for key, n, lines, _ in pool.imap(fit, jobs):
            print("\n".join(lines), flush=True)
