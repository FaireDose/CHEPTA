"""
Independent reference for the shortcut column with a pressure drop (finding T3-3 of CHEPTA-Lab; decision
docs/decisions/2026-12-09-11-shortcut-pressure-drop.md). It shares no code with the JavaScript engine: the vapour
pressures are evaluated here from the records of src/data/components.json (the same equation as reference_model.py),
the liquid is ideal (Raoult's law, the "ideal" model of CHEPTA), and Fenske, Underwood and Gilliland are
reference_fug.fug (itself independent of src/units/columns/shortcut.js).

The convention under test, as DWSIM's shortcut column applies it (DWSIM, GPL-3.0,
DWSIM.UnitOperations/UnitOperations/ShortcutColumn.vb, branch "windows", read 2026-12-09): the relative volatilities of
Fenske and Underwood and the feed's q at the feed's conditions; the distillate's temperature (and the condenser) at the
condenser pressure; the bottoms' temperature (and the reboiler) at the reboiler pressure. CHEPTA takes the feed's
pressure held within [top, bottom] and the feed's bubble point there (as without a pressure drop, where it takes the
column's pressure).

What it checks: the bottoms' bubble temperature at the bottom pressure, read off the vapour-pressure curves (Raoult:
sum_i x_B,i Psat_i(T) = P_bottom), against the same at the top pressure (the column without a pressure drop): the
temperature rise of the bottoms. Enthalpies (q other than 1, the duties) are not in this reference: the cases have a
saturated liquid feed at the pressure where it enters (q = 1).

Usage: python validation/python/reference_shortcut_pressure.py [--write]   (--write: validation/fixtures/shortcut-pressure-drop.json)
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import brentq

import reference_fug

ROOT = Path(__file__).resolve().parents[2]
C = json.loads((ROOT / "src" / "data" / "components.json").read_text())["components"]
OUT = ROOT / "validation" / "fixtures" / "shortcut-pressure-drop.json"

IDS = ["benzene", "toluene"]
FEED = {"benzene": 50.0, "toluene": 50.0}        # kmol/h, a saturated liquid at its own pressure
SPEC = {"recovery_light_key_in_distillate": 0.99, "recovery_heavy_key_in_bottoms": 0.99, "reflux_over_minimum": 1.3}
CASES = [
    {"id": "no-drop", "feed_P_kPa": 101.325, "P_top_kPa": 101.325, "P_bottom_kPa": 101.325},
    {"id": "drop-30", "feed_P_kPa": 101.325, "P_top_kPa": 101.325, "P_bottom_kPa": 131.325},
    {"id": "drop-30-feed-mid", "feed_P_kPa": 116.325, "P_top_kPa": 101.325, "P_bottom_kPa": 131.325},
]


def psat_kpa(c, T):
    v = c["vapourPressure"]
    return np.exp(v["A"] + v["B"] / T + v["C"] * np.log(T) + v["D"] * T ** v["E"]) / 1000


def bubble_T(x, P):
    comps = [C[i] for i in IDS]
    return brentq(lambda T: sum(xi * psat_kpa(c, T) for xi, c in zip(x, comps)) - P, 250.0, 550.0, xtol=1e-12)


def run(case):
    F = sum(FEED.values())
    z = [FEED[i] / F for i in IDS]
    Pf = min(case["P_bottom_kPa"], max(case["P_top_kPa"], case["feed_P_kPa"]))
    Tf = bubble_T(z, Pf)
    K = [psat_kpa(C[i], Tf) / Pf for i in IDS]
    alpha = [k / K[1] for k in K]
    r = reference_fug.fug(alpha, z, F, 1.0, 0, 1, SPEC["recovery_light_key_in_distillate"],
                          SPEC["recovery_heavy_key_in_bottoms"], R_over_Rmin=SPEC["reflux_over_minimum"])
    T_D = bubble_T(r["x_D"], case["P_top_kPa"])
    T_B = bubble_T(r["x_B"], case["P_bottom_kPa"])
    T_B_top = bubble_T(r["x_B"], case["P_top_kPa"])
    return {**case, "P_feed_kPa": Pf, "T_feed_bubble_K": Tf, "alpha": dict(zip(IDS, alpha)),
            "N_min": r["N_min"], "R_min": r["R_min"], "R": r["R"], "N": r["N"], "x_D": r["x_D"], "x_B": r["x_B"],
            "T_distillate_K": T_D, "T_bottoms_K": T_B, "T_bottoms_at_top_pressure_K": T_B_top,
            "bottoms_rise_K": T_B - T_B_top}


def main():
    out = {"about": "reference_shortcut_pressure.py: the shortcut column with a pressure drop, benzene + toluene, "
                    "Raoult's law (src/data/components.json vapour pressures); decision 2026-12-09-11",
           "components": IDS, "feed_kmol_h": FEED, "column": SPEC, "cases": [run(c) for c in CASES]}
    for c in out["cases"]:
        print(f"{c['id']}: P_feed {c['P_feed_kPa']} kPa, T_D {c['T_distillate_K']:.4f} K, T_B {c['T_bottoms_K']:.4f} K "
              f"(at the top pressure {c['T_bottoms_at_top_pressure_K']:.4f} K, rise {c['bottoms_rise_K']:.4f} K), "
              f"N_min {c['N_min']:.6f}, R_min {c['R_min']:.6f}, N {c['N']:.6f}")
    if "--write" in sys.argv:
        OUT.write_text(json.dumps(out, indent=1) + "\n")
        print(f"wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
