"""
Acetic acid + 1-butanol fitted to Grob 2004 (BA-CR2): the treatments of the reaction products, the azeotrope and the
excess-enthalpy check, for docs/decisions/2026-12-09-10-acid-butanol-grob.md. It writes nothing; the sets themselves are
fitted by fit_parameters.py (its FITS entry for this pair).

    python validation/python/acid_butanol_grob.py            # NRTL: the three treatments, both forms of tau
    python validation/python/acid_butanol_grob.py --stored   # also the stored default sets of NRTL, UNIQUAC, Wilson

Data: validation/data/acetic-acid_1-butanol_grob2004_{30,50,70,90}kPa.json (Grob, doctoral thesis, Universitaet
Stuttgart 2004, Table D.11; CC BY 4.0) and validation/data/acetic-acid_1-butanol_HE_golikova2023.json (Golikova et al.,
Int. J. Mol. Sci. 24 (2023) 5137, Table 2; CC BY 4.0). Model: the Python reference (reference_model.py), the same
NRTL/UNIQUAC/Wilson liquid and chemical-theory vapour (acetic acid dimer) as the engine and as fit_parameters.py.

The treatments of the water and n-butyl acetate that the esterification left in Grob's points:
  R  renormalized to acetic acid + 1-butanol at the measured T and P, every point (fit_parameters.py, "products":
     "renormalize"; the recommended treatment);
  X  the same, without the points where a product's mole fraction in either phase is above 0.01 ("products_max": 0.01);
  Q  the full four-component liquid as measured (acetic acid by closure), its bubble temperature computed with CHEPTA's
     default sets of the five other pairs (water + acetic acid, water + 1-butanol, water + n-butyl acetate, acetic acid +
     n-butyl acetate, 1-butanol + n-butyl acetate); the vapour compared on the acid + butanol basis. This is what Grob did
     (p. 56: the other pairs' parameters from the literature).
Each is fitted by the residuals of fit_parameters.py (bubble T over 0.5 K, y over 0.01), from the same starting values.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import brentq, least_squares

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fit_parameters as F  # noqa: E402
from reference_model import System, BINARIES, COMPONENTS, psat_kpa  # noqa: E402

A, B, W, E = "acetic-acid", "1-butanol", "water", "n-butyl-acetate"
FILES = [f"acetic-acid_1-butanol_grob2004_{P}kPa.json" for P in (30, 50, 70, 90)]
HE_FILE = "acetic-acid_1-butanol_HE_golikova2023.json"
PRESSURES = [101.325, 111.0, 150.0, 200.0, 250.0, 324.0]   # 1 atm and the plant's range (111-324 kPa)


def points():
    """(P, T_K, x[A, B, W, E], y[A, B, W, E], max product mole fraction) of every row, as printed."""
    out = []
    for name in FILES:
        d = F.load(name)
        c = {k: n for n, k in enumerate(d["columns"])}
        for r in d["rows"]:
            x = np.array([r[c["x_1"]], r[c["x_2"]], r[c["x_water"]], r[c["x_n-butyl-acetate"]]])
            y = np.array([r[c["y_1"]], r[c["y_2"]], r[c["y_water"]], r[c["y_n-butyl-acetate"]]])
            out.append((d["P_kPa"], r[c["T_K"]], x, y, max(x[2], x[3], y[2], y[3])))
    return out


def pair(model, p):
    return F.make_params(model, A, B, p)


def deviations(model, params, mode, pts):
    """(dT, dy) per point: model minus data, y of acetic acid on the acid + butanol basis."""
    if mode == "Q":
        s = System([A, B, W, E], model, params=[params] + [q for q in BINARIES if q["model"] == model and {q["i"], q["j"]} != {A, B}])
    else:
        s = System([A, B], model, params=[params])
    out = []
    for P, T, x, y, _ in pts:
        if mode == "Q":
            Tc, yc = s.bubble_t(x, P)
            y1 = yc[0] / (yc[0] + yc[1])
        else:
            x1 = x[0] / (x[0] + x[1])
            Tc, yc = s.bubble_t([x1, 1 - x1], P)
            y1 = yc[0]
        out.append((Tc - T, y1 - y[0] / (y[0] + y[1])))
    return np.array(out)


def fit(model, mode, pts, n=2):
    best = None
    for start in [(100, -100), (-100, 100), (300, -200), (-200, 300), (500, -300), (-300, 500)]:
        f = lambda p: np.nan_to_num((deviations(model, pair(model, p), mode, pts) / [0.5, 0.01]).ravel(), nan=1e4)  # noqa: E731
        try:
            r = least_squares(f, list(start) + [0.0] * (n - 2), method="lm")
        except Exception:
            continue
        if best is None or r.cost < best.cost:
            best = r
    return pair(model, best.x)


def azeotrope(model, params, P):
    """(x of acetic acid, T in degC) of the binary azeotrope at P, or None."""
    s = System([A, B], model, params=[params])
    g = lambda x: s.bubble_t([x, 1 - x], P)[1][0] - x  # noqa: E731
    xs = np.linspace(0.005, 0.995, 199)
    v = [g(x) for x in xs]
    for k in range(len(xs) - 1):
        if v[k] * v[k + 1] < 0:
            x = brentq(g, xs[k], xs[k + 1], xtol=1e-10)
            return x, s.bubble_t([x, 1 - x], P)[0] - 273.15
    return None


def boiling_c(cid, P):
    c = COMPONENTS[cid]
    if "association" in c:
        return System([cid], "NRTL", params=[]).bubble_t([1.0], P)[0] - 273.15
    return brentq(lambda T: psat_kpa(c, T) - P, 250, 700) - 273.15


def he_check(model, params):
    d = F.load(HE_FILE)
    s = System([A, B], model, params=[params])
    calc = np.array([s.excess_enthalpy([x, 1 - x], d["T_K"]) for x, _ in d["rows"]])
    meas = np.array([h for _, h in d["rows"]])
    return calc, meas


def report(label, model, params, pts, mode):
    d = deviations(model, params, mode, pts)
    allR = deviations(model, params, "R", points())
    allQ = deviations(model, params, "Q", points())
    calc, meas = he_check(model, params)
    print(f"\n{label}: {model} b_ij {params['b_ij']:.2f} b_ji {params['b_ji']:.2f} a_ij {params['a_ij']:.4f} a_ji {params['a_ji']:.4f}")
    print(f"  fitted points: {len(pts)}; AAD {np.mean(abs(d[:, 0])):.2f} K in T, {np.mean(abs(d[:, 1])):.4f} in y "
          f"(max {np.max(abs(d[:, 0])):.2f} K, {np.max(abs(d[:, 1])):.4f})")
    print(f"  all 32 points, renormalized: AAD {np.mean(abs(allR[:, 0])):.2f} K, {np.mean(abs(allR[:, 1])):.4f}; "
          f"as four components: AAD {np.mean(abs(allQ[:, 0])):.2f} K, {np.mean(abs(allQ[:, 1])):.4f}")
    for P in PRESSURES:
        az = azeotrope(model, params, P)
        tb = boiling_c(E, P)
        print(f"  azeotrope at {P:g} kPa: " + (f"x_acid {az[0]:.3f}, {az[1]:.2f} degC" if az else "none")
              + f"  (n-butyl acetate boils at {tb:.2f} degC)")
    k = int(np.argmax(meas))
    print(f"  H^E at 313.15 K: model {calc[k]:.0f} J/mol at x {F.load(HE_FILE)['rows'][k][0]} where the measured maximum is "
          f"{meas[k]:.1f}; model range {calc.min():.0f} to {calc.max():.0f}; AAD {np.mean(abs(calc - meas)):.0f}, "
          f"max {np.max(abs(calc - meas)):.0f} J/mol")
    return d


def main(stored):
    pts = points()
    print(f"{len(pts)} points; products: liquid up to {max(max(x[2], x[3]) for _, _, x, _, _ in pts):.4f}, "
          f"vapour up to {max(max(y[2], y[3]) for _, _, _, y, _ in pts):.4f}; "
          f"{sum(1 for p in pts if p[4] > 0.01)} points above 0.01")
    for n in (2, 4):
        form = "constant" if n == 2 else "a + b/T"
        sel = {"R": pts, "X": [p for p in pts if p[4] <= 0.01], "Q": pts}
        for mode in ("R", "X", "Q"):
            params = fit("NRTL", mode, sel[mode], n)
            d = report(f"{mode} ({form})", "NRTL", params, sel[mode], mode)
            if mode == "R" and n == 2:
                # the points nearest the pure ends (the data have no pure rows, so the 1 K end-point rule of DATA_RULES
                # section 5 cannot be applied as written; these show whether the vapour-pressure records and the data
                # agree near the ends)
                x1 = np.array([p[2][0] / (p[2][0] + p[2][1]) for p in pts])
                for P in (30, 50, 70, 90):
                    idx = [k for k, p in enumerate(pts) if p[0] == P]
                    lo, hi = min(idx, key=lambda k: x1[k]), max(idx, key=lambda k: x1[k])
                    print(f"    {P} kPa ends: x_acid {x1[lo]:.4f} dT {d[lo, 0]:+.2f} K; x_acid {x1[hi]:.4f} dT {d[hi, 0]:+.2f} K")
    if stored:
        for model in ("NRTL", "UNIQUAC", "WILSON"):
            rec = next(p for p in BINARIES if p["model"] == model and {p["i"], p["j"]} == {A, B})
            if rec["i"] != A:
                raise ValueError("stored set is written the other way round")
            report(f"stored default ({rec.get('set')})", model, rec, pts, "R")


if __name__ == "__main__":
    main("--stored" in sys.argv[1:])
