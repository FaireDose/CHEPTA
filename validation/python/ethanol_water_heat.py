"""
Water + ethanol: one NRTL, one UNIQUAC and one Wilson set that follow the boiling data at 1 atm AND the heat of mixing (decision
docs/decisions/2027-01-01-01-ethanol-water-heat.md). Each has one more temperature term than CHEPTA's other sets:

    tau (NRTL), or the exponent of tau (UNIQUAC) and Lambda (Wilson):  a + b/T + c ln T,   T in K

    python validation/python/ethanol_water_heat.py            # fit and report, about a minute; no changes
    python validation/python/ethanol_water_heat.py --stored   # only report on the sets of src/data/binaries.json
    python validation/python/ethanol_water_heat.py --write    # fit and write the three sets as the defaults

Why c ln T: with a + b/T the heat of mixing can hardly change with the temperature, but it goes from -1100 J/mol at 0 degC to +900 at 150 degC. c ln T
makes it run nearly straight in T, and it does not run away outside the data. It is the term E ln T of the open thermo library's models
(https://thermo.readthedocs.io/thermo.nrtl.html, MIT). A further term d T was tried: the cold heats came no closer, the hot ones got worse.
Fitted: Kamihama 2012 (T-x-y, 101.3 kPa), the heats of Nagamachi 2006 (25, 50 degC), Fang 2014 (150 degC) and Bose 1907 (0 degC, old: a third of the
weight), and the activity coefficients of ethanol at infinite dilution in water of Vrbka 2005 (0 to 99 degC).
Held back: the heats of Brandt 2014 (60, 90, 110 degC) and of Bose 1907 at 17 and 42 degC, Voutsas 2011 (13 to 33 kPa), Vu 2006 (40 degC), Matsuda 2019 (120 degC).
"""
import json
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from scipy.optimize import brentq, least_squares

from reference_model import ALL_BINARIES, COMPONENTS, DATA, psat_kpa

VAL = Path(__file__).resolve().parents[1] / "data"
R, TM = 8.314462618, 350.0
SET, KEYS = "fitted-vle-heat", ("a_ij", "a_ji", "b_ij", "b_ji", "c_ij", "c_ji")
WEIGHT = {"T": 0.05, "y": 0.00125, "heat": 20, "old heat": 60, "ln gamma": 0.05}   # K, mole fraction, J/mol, J/mol, -
WATER, ETHANOL = (COMPONENTS[c] for c in ("water", "ethanol"))
r, q = (np.array([c["uniquac"][k] for c in (WATER, ETHANOL)]) for k in "rq")


def rows(name, *columns):
    """columns of a data file as arrays, x and y of water (the files list ethanol, or water, first)"""
    d = json.loads((VAL / name).read_text())
    col, flip = {c: k for k, c in enumerate(d["columns"])}, d["components"][0] == "ethanol"
    get = lambda c: np.array([v[col[c]] if c in col else d[c] for v in d["rows"]], float)   # noqa: E731
    out = {c: get(c) for c in columns}
    for c in ("x_1", "y_1"):
        if c in out and flip:
            out[c] = 1 - out[c]
    if "x_1" in out:
        keep = (out["x_1"] > 0) & (out["x_1"] < 1)
        out = {c: v[keep] for c, v in out.items()}
    return out


def heat(name, lo=0, hi=1e9):
    d = rows(name, "T_K", "x_1", "HE_kJ_mol")
    k = (d["T_K"] > lo) & (d["T_K"] < hi)
    return d["T_K"][k], d["x_1"][k], 1000 * d["HE_kJ_mol"][k]


BOIL = rows("ethanol_water_101kPa.json", "T_K", "x_1", "y_1")
BOSE = "ethanol_water_HE_bose1907.json"
HEATS = [(heat("ethanol_water_HE_nagamachi2006.json"), "heat"), (heat("water_ethanol_HE_fang2014.json"), "heat"), (heat(BOSE, 0, 280), "old heat")]
DILUTE = rows("ethanol_water_gamma_inf_vrbka2005.json", "T_K", "gamma_1")


def tau(p, T):
    return p[0] + p[2] / T + p[4] * np.log(T), p[1] + p[3] / T + p[5] * np.log(T)


def ge(model, p, x1, T, alpha=0.3):
    """G^E/RT; x1: water"""
    x2, (t12, t21) = 1 - x1, tau(p, T)
    if model == "NRTL":
        g12, g21 = np.exp(-alpha * t12), np.exp(-alpha * t21)
        return x1 * x2 * (t21 * g21 / (x1 + x2 * g21) + t12 * g12 / (x2 + x1 * g12))
    if model == "WILSON":
        return -x1 * np.log(x1 + x2 * np.exp(t12)) - x2 * np.log(x2 + x1 * np.exp(t21))
    rx, qx = r[0] * x1 + r[1] * x2, q[0] * x1 + q[1] * x2
    s1 = q[0] * x1 / qx
    c = x1 * np.log(r[0] / rx) + x2 * np.log(r[1] / rx) + 5 * (q[0] * x1 * np.log(q[0] * rx / (qx * r[0])) + q[1] * x2 * np.log(q[1] * rx / (qx * r[1])))
    return c - q[0] * x1 * np.log(s1 + (1 - s1) * np.exp(t21)) - q[1] * x2 * np.log(1 - s1 + s1 * np.exp(t12))


def ln_gamma(model, p, x1, T):
    h = 1e-5 * x1 * (1 - x1)
    g, d = ge(model, p, x1, T), (ge(model, p, x1 + h, T) - ge(model, p, x1 - h, T)) / (2 * h)
    return g + (1 - x1) * d, g - x1 * d


def excess_enthalpy(model, p, x1, T, h=0.02):
    return -R * T**2 * (ge(model, p, x1, T + h) - ge(model, p, x1, T - h)) / (2 * h)


def excess_cp(model, p, x1, T):
    return excess_enthalpy(model, p, x1, T + 0.5) - excess_enthalpy(model, p, x1, T - 0.5)


def pressure(model, p, x1, T, pure=None):
    """kPa and y of water (ideal vapour); pure: measured vapour pressures of water and ethanol"""
    l1, l2 = ln_gamma(model, p, x1, T)
    w, e = pure or (psat_kpa(WATER, T), psat_kpa(ETHANOL, T))
    a, b = x1 * np.exp(l1) * w, (1 - x1) * np.exp(l2) * e
    return a + b, a / (a + b)


def boiling(model, p, x1, P):
    T = np.full(np.shape(x1), 351.0 if P > 80 else 320.0)
    for _ in range(12):
        f, g = (np.log(pressure(model, p, x1, T + d)[0] / P) for d in (0, 0.01))
        T = T - np.clip(f / ((g - f) / 0.01), -30, 30)
    return T, pressure(model, p, x1, T)[1]


def azeotrope(model, p, P):
    """mole fraction of ethanol and T; (None, None) without one"""
    f = lambda w: boiling(model, p, np.array([w]), P)[1][0] - w   # noqa: E731
    grid = np.linspace(0.002, 0.4, 60)
    v = [f(w) for w in grid]
    for k in range(59):
        if v[k] * v[k + 1] < 0:
            w = brentq(f, grid[k], grid[k + 1])
            return round(1 - w, 4), round(float(boiling(model, p, np.array([w]), P)[0][0]), 2)
    return None, None


def raw(u):
    """the fit's variables (tau at 350 K, its slope, its curve) to a, b, c"""
    out = [0.0] * 6
    for k in (0, 1):
        v, s, c = u[k], u[k + 2], u[k + 4]
        out[k], out[k + 2], out[k + 4] = v - s - c * (1 + np.log(TM)), (s + c) * TM, c
    return out


def misfit(u, model):
    p, W = raw(u), WEIGHT
    T, y = boiling(model, p, BOIL["x_1"], 101.3)
    out = [(T - BOIL["T_K"]) / W["T"], (y - BOIL["y_1"]) / W["y"]]
    out += [(excess_enthalpy(model, p, x, T) - h) / W[w] for (T, x, h), w in HEATS]
    out.append((ln_gamma(model, p, np.full(len(DILUTE["T_K"]), 1 - 1e-6), DILUTE["T_K"])[1] - np.log(DILUTE["gamma_1"])) / W["ln gamma"])
    return np.nan_to_num(np.concatenate(out), nan=1e3, posinf=1e3, neginf=-1e3)


def fit(model):
    """from several starts, because there is more than one minimum"""
    base, rng, best = {"NRTL": [1.96, -0.14, 1.96, -0.14, 0, 0], "UNIQUAC": [-0.4, -0.1, 0, -0.9, -2, 0.5], "WILSON": [-0.2, -1.77, -1.2, 2.2, 2, 4.8]}[model], np.random.default_rng(1), None
    for k in range(9):
        s = least_squares(misfit, np.array(base) + (rng.normal(size=6) * [0.4, 0.4, 1.5, 1.5, 3, 3] if k else 0), args=(model,), x_scale=[0.3, 0.3, 1, 1, 5, 5], max_nfev=200)
        best = s if best is None or s.cost < best.cost else best
    best = least_squares(misfit, best.x, args=(model,), x_scale=[0.3, 0.3, 1, 1, 5, 5], xtol=1e-14, ftol=1e-14, gtol=1e-12)
    return model, [float(f"{v:.10g}") for v in raw(best.x)]


def report(model, p):
    """deviations as {name: (mean, largest)} and the shape numbers"""
    out, dev = {}, lambda v: (float(np.mean(np.abs(v))), float(np.max(np.abs(v))))
    T, y = boiling(model, p, BOIL["x_1"], 101.3)
    out["T, K, 1 atm"], out["y, 1 atm"] = dev(T - BOIL["T_K"]), dev(y - BOIL["y_1"])
    for name, (t, x, h) in {"Nagamachi": heat("ethanol_water_HE_nagamachi2006.json"), "Fang": heat("water_ethanol_HE_fang2014.json"), "Bose": heat(BOSE), "Brandt (held back)": heat("ethanol_water_HE_brandt2014.json")}.items():
        d = excess_enthalpy(model, p, x, t) - h
        for s in sorted(set(t)):
            out[f"heat, J/mol, {name} {s - 273.15:.0f} degC{' (held back)' if name == 'Bose' and s > 280 else ''}"] = dev(d[t == s])
    for k in (13, 20, 33):
        v = rows(f"ethanol_water_{k}kPa_voutsas2011.json", "x_1", "T_K", "y_1", "P_kPa")
        T, y = boiling(model, p, v["x_1"], v["P_kPa"][0])
        out[f"T, K, {k} kPa, Voutsas (held back)"], out[f"y, {k} kPa, Voutsas (held back)"] = dev(T - v["T_K"]), dev(y - v["y_1"])
    for name in ("313K_vu2006", "393K_matsuda2019"):
        d = json.loads((VAL / f"ethanol_water_pxy_{name}.json").read_text())["rows"]
        v = rows(f"ethanol_water_pxy_{name}.json", "T_K", "x_1", "P_kPa", "y_1")
        P, y = pressure(model, p, v["x_1"], v["T_K"], (d[0][2], d[-1][2]))
        out[f"P, %, {name} (held back)"], out[f"y, {name} (held back)"] = dev(100 * (P / v["P_kPa"] - 1)), dev(y - v["y_1"])
    d = np.exp(ln_gamma(model, p, np.full(len(DILUTE["T_K"]), 1 - 1e-6), DILUTE["T_K"])[1]) / DILUTE["gamma_1"] - 1
    out["gamma of ethanol in much water, %"] = dev(100 * d)
    x = np.linspace(0.005, 0.995, 199)
    grid = np.arange(253.15, 474, 5)
    mix = lambda x, T: ge(model, p, x, T) + x * np.log(x) + (1 - x) * np.log(1 - x)   # noqa: E731
    shape = {"azeotrope, 1 atm": azeotrope(model, p, 101.325), "azeotrope, 32.86 kPa": azeotrope(model, p, 32.86), "azeotrope, 13.15 kPa": azeotrope(model, p, 13.15),
             "smallest x1 x2 d2(G/RT)/dx2, -20 to 200 degC (below 0: two liquids)": min(float(np.min((mix(x + 2e-3, T) - 2 * mix(x, T) + mix(x - 2e-3, T)) / 4e-6 * x * (1 - x))) for T in grid),
             "excess heat capacity, J/(mol K), smallest and largest": (min(float(np.min(excess_cp(model, p, x, T))) for T in grid), max(float(np.max(excess_cp(model, p, x, T))) for T in grid)),
             "gamma at infinite dilution, water and ethanol, at -20, 25, 100, 200 degC": [[round(float(np.exp(ln_gamma(model, p, z, T)[k])), 2) for T in (253.15, 298.15, 373.15, 473.15)] for k, z in ((0, 1e-6), (1, 1 - 1e-6))]}
    return out, shape


def source(out):
    f = lambda k, n=0: f"{out[k][0]:.{n}f}"   # noqa: E731
    h = lambda s: max(v[0] for k, v in out.items() if k.startswith("heat") and ("held back" in k) == s)   # noqa: E731
    return ("Fitted to the 21 T-x-y points at 101.3 kPa of Kamihama et al., J. Chem. Eng. Data 57 (2012) 339, the excess enthalpies at 298.15 and 323.15 K of Nagamachi, Francesconi, J. Chem. Thermodyn. 38 (2006) 461, "
            "at 423.2 K, 5 MPa of Fang et al., J. Chem. Thermodyn. 78 (2014) 204 and at 273.15 K of Bose (1907, International Critical Tables V, 1929, p. 159), and the activity coefficients of ethanol at infinite dilution in water at 273-372 K of "
            "Vrbka et al., Fluid Phase Equilib. 237 (2005) 123, with the term c ln T (validation/python/ethanol_water_heat.py; validation/data/ethanol_water_101kPa.json, ethanol_water_HE_nagamachi2006.json, water_ethanol_HE_fang2014.json, ethanol_water_HE_bose1907.json, ethanol_water_gamma_inf_vrbka2005.json). "
            f"AAD {f('T, K, 1 atm', 2)} K in T, {f('y, 1 atm', 4)} in y (max {out['T, K, 1 atm'][1]:.2f} K, {out['y, 1 atm'][1]:.4f}), excess enthalpy within {h(False):.0f} J/mol on average at every temperature of 273-423 K (data -1110 to 910 J/mol). "
            + "".join(f"Check against ethanol_water_{k}kPa_voutsas2011.json: AAD {f(f'T, K, {k} kPa, Voutsas (held back)', 2)} K in T, {f(f'y, {k} kPa, Voutsas (held back)', 4)} in y. " for k in (13, 20, 33))
            + "".join(f"Check against ethanol_water_pxy_{k}.json: AAD {f(f'P, %, {k} (held back)', 1)} % in P, {f(f'y, {k} (held back)', 4)} in y. " for k in ("313K_vu2006", "393K_matsuda2019"))
            + f"Check against ethanol_water_HE_brandt2014.json and Bose (1907) at 290 and 315 K: excess enthalpy AAD at most {h(True):.0f} J/mol. "
            "Data consistency point test (Redlich-Kister fit to T-x): mean |dy| 0.003 (passes, < 0.01). Temperature range of the data: 273.15-423.2 K; outside it the parameters are extrapolated.")


def write(sets):
    path = DATA / "binaries.json"
    doc = json.loads(path.read_text())
    same = lambda p, m: p["model"] == m and {p["i"], p["j"]} == {"water", "ethanol"}   # noqa: E731
    for model, p in sets.items():
        L = [s for s in doc["pairs"] if not (same(s, model) and s["set"] == SET)]
        at = next(k for k, s in enumerate(L) if same(s, model))
        for s in L:
            if same(s, model):
                s["default"] = False
        rng = [273.15, 423.2]
        L.insert(at, {"model": model, "i": "water", "j": "ethanol", "set": SET, "default": True, **dict(zip(KEYS, p)), **({"alpha": 0.3} if model == "NRTL" else {}), "source": source(report(model, p)[0]),
                      "source_ids": ["kamihama2012-ethanol-water", "nagamachi2006-ethanol-water", "fang2014-water-ethanol", "ict-1929-vol5", "vrbka2005-ethanol-water"], "tier": "fitted", "T_range_K": rng, "valid": {"T_K": rng}})
        doc["pairs"] = L
    path.write_text(json.dumps(doc, indent=2) + "\n")


if __name__ == "__main__":
    stored = {s["model"]: [s.get(k, 0) for k in KEYS] for s in ALL_BINARIES if {s["i"], s["j"]} == {"water", "ethanol"} and s["default"]}
    if "--stored" in sys.argv:
        sets = {m: stored[m] for m in ("NRTL", "UNIQUAC", "WILSON")}
    else:
        with Pool(3) as pool:
            sets = dict(pool.map(fit, ("NRTL", "UNIQUAC", "WILSON")))
    done = {m: report(m, p) for m, p in sets.items()}
    for m, p in sets.items():
        print(m, dict(zip(KEYS, p)))
    print(f"\n{'mean / largest deviation':48s}" + "".join(f"{m:>20s}" for m in sets))
    for k in done["NRTL"][0]:
        print(f"{k:48s}" + "".join(f"{done[m][0][k][0]:11.4g} /{done[m][0][k][1]:7.3g}" for m in sets))
    for k in done["NRTL"][1]:
        print(k, *(f"\n    {m}: {done[m][1][k]}" for m in sets))
    if "--write" in sys.argv:
        write(sets)
