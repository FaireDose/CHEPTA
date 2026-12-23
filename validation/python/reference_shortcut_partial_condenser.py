"""
Independent reference for the shortcut column with a partial condenser whose vapour distillate holds dissolved light
gases (decision docs/decisions/2026-12-22-01-shortcut-partial-condenser.md). It shares no code with the JavaScript
engine: SRK from reference_mesh.Eos (reference_eos.Cubic with the constants of src/data/components.json and the k_ij of
src/data/kij.json, read here), Fenske, Underwood and Gilliland from reference_fug.fug.

What it calculates, for each case:
  - the reference state for q and the relative volatilities, without the feed's non-condensable gases, from
    reference_shortcut_feed_gases.reference_state (decision 2026-12-22-02; until then the feed's own bubble point, 312.0 K
    with the gases), then the shortcut's flows, minimum reflux and stages;
  - the top with a partial condenser: the dew point of the vapour distillate y at the top pressure and the liquid x in
    equilibrium with it (reference_column_noncondensables.dew_T: x = y / K, sum x = 1);
  - the condenser's duty from the energy balance around it: Q_C = (L + D) h_V(y_2, T_2) - L h_L(x, T_1) - D h_V(y, T_1),
    with L = R D, y_2 = (L x + D y) / (L + D) the vapour from the stage below and T_2 its dew point;
  - the older form for comparison, L (h_V,sat - h_L,sat) of the distillate's composition, where that composition has a
    bubble point (DWSIM, GPL-3.0, ShortcutColumn.vb, branch "windows", read 2026-12-22: m_Qc = -(HL - HD) * L / 1000);
  - the reboiler's duty from the column's energy balance.
A second view of the dew point: the same dew point with the fugacity coefficients of the open thermo library (Caleb
Bell, MIT; thermo.eos_mix.SRKMIX), where it is installed.

Usage: python validation/python/reference_shortcut_partial_condenser.py [--write]
       (--write: validation/fixtures/shortcut-partial-condenser.json)
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import brentq

sys.path.insert(0, str(Path(__file__).resolve().parent))
import reference_fug  # noqa: E402
import reference_mesh as RM  # noqa: E402
from reference_column_noncondensables import dew_T, tp_feed_h  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "validation" / "fixtures" / "shortcut-partial-condenser.json"
SPEC = {"light_key": "benzene", "heavy_key": "toluene", "recovery_light_key_in_distillate": 0.99,
        "recovery_heavy_key_in_bottoms": 0.988572, "reflux_over_minimum": 1.3, "P_kPa": 250.0, "dP_kPa": 30.0}
FEED = {"T_K": 353.15, "P_kPa": 280.0}
CASES = [
    {"id": "gases", "flow_kmol_h": {"hydrogen": 0.026, "methane": 0.57, "benzene": 106.0, "toluene": 35.0}},
    {"id": "no-gases", "flow_kmol_h": {"benzene": 106.0, "toluene": 35.0}},
]


def liquid_of(th, y, T):
    """The liquid in equilibrium with the vapour y at its dew temperature T: x = y / K(x), by substitution."""
    x = np.asarray(y, float)
    for _ in range(500):
        xn = y / th.K(x, T)
        xn = xn / xn.sum()
        if np.max(np.abs(xn - x)) < 1e-15:
            break
        x = xn
    return xn


def upper_bubble_T(th, x, start):
    """The upper bubble temperature of x (the one a liquid reaches on heating): a scan downwards from `start`, inside
    the two-phase region, to the first T where sum K x falls below 1; then brentq."""
    f = lambda T: float(np.sum(th.K(x, T) * x)) - 1
    T = start
    while f(T) > 0:
        T -= 1.0
        if T < 150:
            raise RuntimeError("no bubble temperature")
    return brentq(f, T, T + 1.0, xtol=1e-12)


def thermo_dew(ids, y, P, T0):
    """The dew temperature and its liquid with thermo's SRK (k_ij evaluated at each T as reference_eos does)."""
    try:
        import thermo
        from thermo import SRKMIX
    except ImportError:
        return None
    from reference_bubble_light_gases import Model
    m = Model("SRK", ids)
    T = brentq(lambda t: m.f_dew(t, P, np.asarray(y)), T0 - 3, T0 + 3, xtol=1e-11)
    x = np.asarray(y, float)
    for _ in range(500):
        K = np.exp(m.lnphi(T, P, x, "liquid") - m.lnphi(T, P, y, "vapour"))
        x = y / K
        x = x / x.sum()
    return {"library": f"thermo {thermo.__version__}", "T_K": T, "x": x.tolist()}


def run(case):
    ids = list(case["flow_kmol_h"])
    f = np.array([case["flow_kmol_h"][i] for i in ids])
    F, z = f.sum(), f / f.sum()
    lk, hk = ids.index("benzene"), ids.index("toluene")
    P, Pb = SPEC["P_kPa"], SPEC["P_kPa"] + SPEC["dP_kPa"]
    feed, top, bottom = RM.Eos(ids, FEED["P_kPa"], "SRK"), RM.Eos(ids, P, "SRK"), RM.Eos(ids, Pb, "SRK")
    Td = dew_T(feed, z)
    from reference_shortcut_feed_gases import reference_state  # (it imports this file's functions)
    hF = tp_feed_h(feed, z, FEED["T_K"])
    Tb, alpha, q, _ = reference_state(feed, ids, f, hF, lk, hk)
    r = reference_fug.fug(alpha, z, F, q, lk, hk, SPEC["recovery_light_key_in_distillate"],
                          SPEC["recovery_heavy_key_in_bottoms"], R_over_Rmin=SPEC["reflux_over_minimum"])
    y, xB, D, B = np.array(r["x_D"]), np.array(r["x_B"]), r["D_mol_s"], r["B_mol_s"]     # (in kmol/h here)
    T1 = dew_T(top, y)
    x1 = liquid_of(top, y, T1)
    L = r["R"] * D
    y2 = (L * x1 + D * y) / (L + D)
    T2 = dew_T(top, y2)
    kW = 1 / 3600
    hD = top.hV(y, T1)
    Qc = kW * ((L + D) * top.hV(y2, T2) - L * top.hL(x1, T1) - D * hD)
    old = None
    if case["id"] == "no-gases":
        TDb = upper_bubble_T(top, y, T1 - 1e-3)
        old = kW * L * (hD - top.hL(y, TDb))
    TB = bottom.bubble_T(xB)
    Qr = kW * (D * hD + B * bottom.hL(xB, TB) - F * hF) + Qc
    a1 = y / x1
    return {**case, "T_reference_K": Tb, "T_feed_dew_K": Td, "q": q, "alpha_feed": dict(zip(ids, alpha.tolist())),
            "R_min": r["R_min"], "R": r["R"], "N_min": r["N_min"], "N": r["N"], "D_kmol_h": D,
            "y_D": y.tolist(), "T_dew_K": T1, "x_reflux": x1.tolist(), "alpha_keys_top": float(a1[lk] / a1[hk]),
            "T_vapour_below_K": T2, "condenser_kW": Qc, "condenser_old_form_kW": old, "T_bottoms_K": TB, "reboiler_kW": Qr,
            "thermo_dew": thermo_dew(ids, y, P, T1)}


def main():
    out = {"about": "reference_shortcut_partial_condenser.py: the shortcut column with a partial condenser, SRK, with and "
                    "without dissolved light gases; decision 2026-12-22-01",
           "model": "SRK", "feed": FEED, "column": SPEC, "cases": [run(c) for c in CASES]}
    for c in out["cases"]:
        print(json.dumps(c, indent=1))
    if "--write" in sys.argv:
        OUT.write_text(json.dumps(out, indent=1) + "\n")
        print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
