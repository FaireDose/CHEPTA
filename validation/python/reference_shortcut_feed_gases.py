"""
Independent reference for the shortcut column's reference state when the feed holds dissolved light gases (decision
docs/decisions/2026-12-22-02-shortcut-feed-reference.md). It shares no code with the JavaScript engine: Peng-Robinson and
SRK from reference_mesh.Eos (constants of src/data/components.json, k_ij of src/data/kij.json), Fenske, Underwood and
Gilliland from reference_fug.fug, the rigorous column from reference_mesh.Column.

What it calculates, for each case:
  - the K-value of every component lighter than the light key (by critical temperature; never a key), at infinite dilution
    in the rest of the feed at that rest's bubble point, at the feed's pressure;
  - the share w of it kept in the reference liquid: 1 up to K = 5, 0 from K = 10, linear in ln K between;
  - the reference state: the bubble point of the feed with those shares, the relative volatilities there (the gases' at
    infinite dilution), and q F = C (H_V - H_F) / (H_V - H_L*), with C the flow kept in the liquid, H_V the feed's
    saturated vapour, H_F the feed's own enthalpy and H_L* the kept part as saturated liquid with the rest as vapour at
    the same temperature;
  - the shortcut's minimum reflux, stages, flows and duties (partial condenser, as decision 2026-12-22-01);
  - the alternatives compared in the decision: the volatilities at the feed's own bubble point (before), at the feed's own
    temperature (DWSIM's choice), and the geometric mean of the column's top and bottom;
  - where "mesh" is set, the rigorous column at the shortcut's whole stages, feed stage, reflux and distillate, all at the
    top pressure: the recoveries it reaches.

Usage: python validation/python/reference_shortcut_feed_gases.py [--write]
       (--write: validation/fixtures/shortcut-feed-gases.json). The cases run in parallel, about a minute together.
"""
import json
import math
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(_v, "1")               # the cases run in parallel; one thread each

import numpy as np  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
import reference_eos  # noqa: E402
import reference_fug  # noqa: E402
import reference_mesh as RM  # noqa: E402
from reference_column_noncondensables import dew_T, tp_feed_h  # noqa: E402
from reference_shortcut_partial_condenser import liquid_of, upper_bubble_T  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "validation" / "fixtures" / "shortcut-feed-gases.json"
KEPT, OUT_K, TRACE = 5.0, 10.0, 1e-12
KMOL_H = 1000 / 3600
SRK = {"model": "SRK", "feed": {"T_K": 353.15, "P_kPa": 280.0}, "keys": ["benzene", "toluene"], "recoveries": [0.99, 0.988572],
       "P_top_kPa": 250.0, "P_bottom_kPa": 280.0}
DEMETH = {"model": "PR", "feed": {"T_K": 160.0, "P_kPa": 1000.0}, "keys": ["methane", "ethane"], "recoveries": [0.98, 0.98],
          "P_top_kPa": 1000.0, "P_bottom_kPa": 1000.0}
BT = {"model": "PR", "feed": {"T_K": 350.0, "P_kPa": 101.325}, "keys": ["benzene", "toluene"], "recoveries": [0.98, 0.98],
      "P_top_kPa": 101.325, "P_bottom_kPa": 101.325}


def saved(g):
    f = {"hydrogen": 0.026 * g, "methane": 0.57 * g} if g else {}
    return {"id": f"saved-request-gas-x{g:g}", **SRK, "flow_kmol_h": {**f, "benzene": 106.0, "toluene": 35.0}, "mesh": g in (0, 1, 5, 20, 50)}


CASES = [saved(g) for g in (0, 0.01, 0.1, 0.5, 1, 1.1, 2, 5, 20, 50)] + [
    {"id": "demethaniser-hydrogen", **DEMETH, "flow_kmol_h": {"hydrogen": 1.0, "methane": 50.0, "ethane": 50.0}},
    {"id": "demethaniser-nitrogen", **DEMETH, "flow_kmol_h": {"nitrogen": 1.0, "methane": 50.0, "ethane": 50.0}},
    {"id": "demethaniser", **DEMETH, "flow_kmol_h": {"methane": 50.0, "ethane": 50.0}},
    {"id": "benzene-toluene-propane", **BT, "flow_kmol_h": {"propane": 1.0, "benzene": 50.0, "toluene": 50.0}, "mesh": True},
    {"id": "benzene-toluene-pentane", **BT, "flow_kmol_h": {"n-pentane": 1.0, "benzene": 50.0, "toluene": 50.0}, "mesh": True},
]


def bubble(th, x):
    """The bubble temperature reached on heating, searched downwards from the dew point (reference_mesh's own search,
    upwards, meets the trivial root K = 1 for methane + ethane at 1000 kPa)."""
    return upper_bubble_T(th, x, dew_T(th, x) - 1e-3)


def reference_state(th, ids, f, hF, lk, hk):
    """The reference state (see the header): T, alpha, q, and K and the kept share of each lighter component."""
    F = f.sum()
    Tc = np.array([reference_eos.COMPS[i]["Tc_K"] for i in ids])
    light = [i for i in range(len(ids)) if i not in (lk, hk) and f[i] > 0 and Tc[i] < Tc[lk]]
    w, Kj = np.ones(len(ids)), {}
    top = dew_T(th, f / F)
    if light:
        x = f.copy(); x[light] *= TRACE; x /= x.sum()
        T0 = bubble(th, x)
        K0 = th.K(x, T0)
        for i in light:
            w[i] = min(1.0, max(0.0, math.log(OUT_K / K0[i]) / math.log(OUT_K / KEPT)))
            Kj[ids[i]] = {"K": float(K0[i]), "kept": float(w[i])}
    x = f * np.maximum(w, TRACE); x /= x.sum()
    T = bubble(th, x)
    K = th.K(x, T)
    kept, out = f * w, f * (1 - w)
    C, G = kept.sum(), out.sum()
    HV = F * th.hV(f / F, top)
    HL = C * th.hL(np.clip(kept / C, 0, None), T) + (G * th.hV(out / G, T) if G > 0 else 0.0)
    return T, K / K[hk], C * (HV - F * hF) / (HV - HL) / F, Kj


def mesh(case, ids, f, hF, r):
    """The rigorous column at the shortcut's whole stages, feed stage, reflux and distillate, at the top pressure."""
    th, nc = RM.Eos(ids, case["P_top_kPa"], case["model"]), len(ids)
    N = math.ceil(r["N"] - 1e-9)
    fs = min(N - 1, max(2, N - round(r["N_below_feed"]) + 1))
    F, D, R = f.sum() * KMOL_H, r["D_mol_s"] * KMOL_H, r["R"]
    z, B = f / f.sum(), F - D
    c = RM.Column(th, nc, N, [(fs, F, z, hF, 1.0)], "partial",
                  [{"kind": "reflux_ratio", "value": R}, {"kind": "distillate_flow_mol_s", "value": D}])
    # its own start: the shortcut's products, the end temperatures from them, linear between, constant molar overflow
    xD, xB = np.array(r["x_D"]), np.clip(np.array(r["x_B"]), 1e-12, None)
    xB = xB / xB.sum()
    T1, TN = dew_T(th, xD), th.bubble_T(xB)
    x1 = liquid_of(th, xD, T1)
    s = np.linspace(0, 1, N)[:, None]
    x, T = x1 * (1 - s) + xB * s, T1 + (TN - T1) * s[:, 0]
    L, V = np.full(N, R * D), np.full(N, (R + 1) * D)
    L[fs - 1:] += r["q"] * F
    V[fs:] -= (1 - r["q"]) * F
    L[-1], V[0] = B, D
    try:
        x, T = c.bubble_point_start(x, T, L, V, sweeps=15)
        u0 = c.pack(x, T, L, V, 0.0, 0.0)
        en = c.groups(u0)[2]
        u, steps = c.newton(c.pack(x, T, L, V, en[0], -en[-1]), 40)
        info = {"scaled_residual": float(np.max(np.abs(c.residual(u)))), "newton_steps": steps}
        if not info["scaled_residual"] < 1e-9:
            raise RuntimeError(f"Newton stopped at a scaled residual of {info['scaled_residual']:.3g}")
    except Exception as e:                                       # reported, not hidden
        return {"stages": N, "feed_stage": fs, "failed": str(e)}
    p = c.profile(u, info)
    lk, hk = (ids.index(k) for k in case["keys"])
    return {"stages": N, "feed_stage": fs, "recovery_light_key": p["D_mol_s"] * p["x_D"][lk] / (F * z[lk]),
            "recovery_heavy_key": p["B_mol_s"] * p["x_B"][hk] / (F * z[hk]), "T_top_K": p["stages"][0]["T_K"],
            "condenser_kW": abs(p["Q_condenser_W"]) / 1000, "scaled_residual": info["scaled_residual"]}


def run(case):
    t0 = time.time()
    ids = list(case["flow_kmol_h"])
    f = np.array([case["flow_kmol_h"][i] for i in ids], float)
    F = f.sum()
    lk, hk = (ids.index(k) for k in case["keys"])
    Pf = min(max(case["feed"]["P_kPa"], case["P_top_kPa"]), case["P_bottom_kPa"])
    at, top, bottom = (RM.Eos(ids, P, case["model"]) for P in (Pf, case["P_top_kPa"], case["P_bottom_kPa"]))
    hF = tp_feed_h(RM.Eos(ids, case["feed"]["P_kPa"], case["model"]), f / F, case["feed"]["T_K"])
    T, alpha, q, judged = reference_state(at, ids, f, hF, lk, hk)
    design = lambda a, qq: reference_fug.fug(a, f / F, F, qq, lk, hk, *case["recoveries"], R_over_Rmin=1.3)
    r = {**design(alpha, q), "q": q}
    y, xB, D, B, R = np.array(r["x_D"]), np.array(r["x_B"]), r["D_mol_s"], r["B_mol_s"], r["R"]
    T1 = dew_T(top, y); x1 = liquid_of(top, y, T1); L = R * D
    y2 = (L * x1 + D * y) / (L + D); hD = top.hV(y, T1)
    Qc = ((L + D) * top.hV(y2, dew_T(top, y2)) - L * top.hL(x1, T1) - D * hD) / 3600
    xB = np.clip(xB, 1e-300, None)
    TB = bubble(bottom, xB)
    Qr = (D * hD + B * bottom.hL(xB, TB) - F * hF) / 3600 + Qc
    a_top, a_bottom = (y / x1)[lk] / (y / x1)[hk], (lambda K: K[lk] / K[hk])(bottom.K(np.clip(xB, 1e-300, None), TB))
    out = {**{k: case[k] for k in ("id", "model", "feed", "keys", "recoveries", "P_top_kPa", "P_bottom_kPa", "flow_kmol_h")},
           "judged": judged, "T_reference_K": T, "q": q, "alpha": dict(zip(ids, alpha.tolist())), "N_min": r["N_min"], "R_min": r["R_min"],
           "R": R, "N": r["N"], "D_kmol_h": D, "T_top_K": T1, "T_bottoms_K": TB, "condenser_kW": Qc, "reboiler_kW": Qr,
           "alpha_keys_top": float(a_top), "alpha_keys_bottom": float(a_bottom)}
    # the alternatives, with q as above except "before"
    alt = {}
    try:
        Tb = upper_bubble_T(at, f / F, dew_T(at, f / F) - 0.5)
        K = at.K(f / F, Tb); hd, hb = at.hV(f / F, dew_T(at, f / F)), at.hL(f / F, Tb)
        qb = (hd - hF) / (hd - hb); a = design(K / K[hk], qb)
        alt["before"] = {"T_K": Tb, "q": qb, "alpha_keys": K[lk] / K[hk], "R_min": a["R_min"], "N": a["N"]}
    except Exception as e:
        alt["before"] = {"failed": str(e)}
    try:
        K = at.K(f / F, case["feed"]["T_K"]); a = design(K / K[hk], q)
        alt["feed_temperature"] = {"T_K": case["feed"]["T_K"], "alpha_keys": K[lk] / K[hk], "R_min": a["R_min"], "N": a["N"]}
    except Exception as e:
        alt["feed_temperature"] = {"failed": str(e)}
    K = bottom.K(np.clip(xB, 1e-15, None), TB)
    a2 = np.sqrt((y / x1) / (y / x1)[hk] * K / K[hk]); a = design(a2, q)
    alt["top_bottom_mean"] = {"alpha_keys": a2[lk], "R_min": a["R_min"], "N": a["N"]}
    out["alternatives"] = json.loads(json.dumps(alt, default=float))
    if case.get("mesh"):
        out["rigorous"] = mesh(case, ids, f, hF, r)
    print(f"{case['id']}: {time.time() - t0:.1f} s", file=sys.stderr, flush=True)
    return out


def main():
    with ProcessPoolExecutor(4) as pool:
        cases = list(pool.map(run, CASES))
    for c in cases:
        print(json.dumps({k: c.get(k) for k in ("id", "judged", "T_reference_K", "q", "R_min", "N", "condenser_kW", "reboiler_kW", "alternatives", "rigorous")}))
    if "--write" in sys.argv:
        OUT.write_text(json.dumps({"about": "reference_shortcut_feed_gases.py: the shortcut column's reference state with dissolved light "
                                            "gases in the feed; decision 2026-12-22-02", "cases": cases}, indent=1) + "\n")
        print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
