"""Residual enthalpy with a temperature-dependent k_ij = a + b / T: two independent references
(docs/decisions/2026-12-11-03-kij-dT-enthalpy.md).

With k_ij(T) the mixture's a(T) = sum_i sum_j x_i x_j [1 - k_ij(T)] sqrt(a_i a_j) has
  da/dT = sum_i sum_j x_i x_j { [1 - k_ij] d sqrt(a_i a_j)/dT - (dk_ij/dT) sqrt(a_i a_j) },   dk_ij/dT = -b_ij / T^2,
and the residual enthalpy H^R = R T (Z - 1) + (T da/dT - a) / (b (d1 - d2)) ln((Z + d1 B) / (Z + d2 B)) carries the
dk_ij/dT term (Privat and Jaubert, Fluid Phase Equilib. 567 (2023) 113697, open access, CC BY 4.0, eq. (15), p. 6:
a_ij(T) = sqrt(a_i a_j) [1 - k_ij(T)]; the generic H^R of the thermo library's GCEOSMIX, MIT). Two references that
share no code with src/:

  1. reference_eos.Cubic.h_res: a numerical temperature derivative of the residual Helmholtz energy at constant
     volume, with k_ij evaluated at each temperature (H^R = -R T^2 d(a_res)/dT|_V + R T (Z - 1));
  2. the thermo library (PRMIX / SRKMIX): thermo takes a constant k_ij, so the reference is the Gibbs-Helmholtz
     relation on thermo's own residual Gibbs energy, H^R = -R T^2 d(G^R / R T)/dT |_(P, x), with G^R = H_dep - T S_dep
     from thermo at T - h and T + h, each with k_ij(T -+ h) (a central difference, h = 1e-3 K, and Richardson's
     extrapolation with h = 2e-3 K).

Also written: bubble and dew temperatures of the same pairs by reference_eos.Cubic.point (brentq), for the P-VF flash.
And, for the record: thermo's H_dep with the constant k_ij(T), which leaves out the dk_ij/dT term (the
difference is that term's size).

Usage: python validation/python/reference_kij_dT_enthalpy.py [--write]
Writes validation/data/eos/kij_dT_enthalpy.json (test/eos-kij-dT-enthalpy.test.js reads it).
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from reference_eos import COMPS, R, Cubic, kmatrix  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "validation", "data", "eos", "kij_dT_enthalpy.json")

# (model, components, T K, P kPa, composition, phase): each pair with k_ij = a + b / T in src/data/kij.json, at a state
# inside its data's temperature range (hydrogen + toluene 293-575.15 K; the CO2 pairs' ranges in kij.json)
STATES = [
    ("PR", ["hydrogen", "toluene"], 400.0, 2000.0, [0.01, 0.99], "liquid"),
    ("PR", ["hydrogen", "toluene"], 400.0, 2000.0, [0.9, 0.1], "vapour"),
    ("SRK", ["hydrogen", "toluene"], 450.0, 5000.0, [0.03, 0.97], "liquid"),
    ("PR", ["carbon-dioxide", "methanol"], 313.15, 5000.0, [0.2, 0.8], "liquid"),
    ("SRK", ["carbon-dioxide", "water"], 350.0, 5000.0, [0.95, 0.05], "vapour"),
    # the non-condensable column's top (test/columns-noncondensables.test.js): hydrogen + methane + toluene
    ("PR", ["hydrogen", "methane", "toluene"], 403.9, 250.0, [0.015, 0.2795, 0.7055], "vapour"),
    ("PR", ["hydrogen", "methane", "toluene"], 403.9, 250.0, [0.0004, 0.0136, 0.986], "liquid"),
]

# P-VF flashes at VF 1 (dew) or 0 (bubble) where, on main 7e50f96, the other saturation point's search failed and the flash
# took its boundary search (2.5e-4 K off at 5000 kPa) or refused: (model, components, kind, z, P kPa, bracket K)
POINTS = [
    ("PR", ["hydrogen", "methane", "toluene"], "dewT", [0.015, 0.2795, 0.7055], 250.0, (395.0, 410.0)),
    ("PR", ["hydrogen", "methane", "toluene"], "dewT", [0.015, 0.2795, 0.7055], 5000.0, (545.0, 565.0)),
    ("SRK", ["hydrogen", "methane", "toluene"], "dewT", [0.015, 0.2795, 0.7055], 5000.0, (545.0, 565.0)),
    ("PR", ["hydrogen", "benzene"], "dewT", [0.5, 0.5], 1000.0, (380.0, 450.0)),
    ("PR", ["hydrogen", "toluene"], "bubbleT", [0.02, 0.98], 5000.0, (330.0, 400.0)),
    ("PR", ["hydrogen", "carbon-dioxide", "methanol", "water"], "dewT", [0.6, 0.2, 0.15, 0.05], 101.325, (290.0, 340.0)),
]


def thermo_eos(model, ids, T, P, x, k):
    from thermo import PRMIX, SRKMIX
    cls = PRMIX if model == "PR" else SRKMIX
    return cls(Tcs=[COMPS[i]["Tc_K"] for i in ids], Pcs=[COMPS[i]["Pc_Pa"] for i in ids],
               omegas=[COMPS[i]["omega"] for i in ids], zs=list(np.asarray(x) / np.sum(x)), kijs=k, T=T, P=P)


def thermo_dep(model, ids, T, P, x, phase):
    """thermo's (H_dep, S_dep) of the phase at T, P (Pa), with k_ij evaluated at T."""
    k0, kb = kmatrix(model, ids, with_b=True)
    e = thermo_eos(model, ids, T, P, x, (k0 + kb / T).tolist())
    liq = hasattr(e, "V_l") and (phase == "liquid" or not hasattr(e, "V_g"))
    return (e.H_dep_l, e.S_dep_l) if liq else (e.H_dep_g, e.S_dep_g)


def thermo_gibbs_helmholtz(model, ids, T, P, x, phase):
    """H^R = -R T^2 d(G^R / R T)/dT at constant P and x, from thermo's G^R with k_ij(T) at each temperature."""
    def g(t):
        h, s = thermo_dep(model, ids, t, P, x, phase)
        return (h - t * s) / (R * t)

    def d(h):
        return (g(T + h) - g(T - h)) / (2 * h)
    h = 1e-3
    deriv = (4 * d(h) - d(2 * h)) / 3   # Richardson: the O(h^2) error removed
    return -R * T * T * deriv


def main():
    import thermo
    out = {"_about": "Residual enthalpy of PR and SRK mixtures whose k_ij = a + b / T (src/data/kij.json), from two "
                     "references independent of src/: the Helmholtz-energy derivative of validation/python/reference_eos.py "
                     "(hR_helmholtz_J_mol) and the Gibbs-Helmholtz relation on the thermo library's residual Gibbs energy "
                     "with k_ij evaluated at each temperature (hR_thermo_gibbs_helmholtz_J_mol). hR_thermo_constant_kij_J_mol "
                     "is thermo's own H_dep with the constant k_ij(T), which leaves out the dk_ij/dT term. Written by "
                     "validation/python/reference_kij_dT_enthalpy.py; read by test/eos-kij-dT-enthalpy.test.js.",
           "generated_with": {"thermo": thermo.__version__, "numpy": np.__version__}, "states": []}
    worst = 0.0
    for model, ids, T, P, x, phase in STATES:
        Pa = P * 1000
        e = Cubic(model, ids)
        h_helm = e.h_res(T, Pa, x, phase)
        h_gh = thermo_gibbs_helmholtz(model, ids, T, Pa, x, phase)
        h_const = thermo_dep(model, ids, T, Pa, x, phase)[0]
        k0, kb = kmatrix(model, ids, with_b=True)
        d = abs(h_helm - h_gh) / max(abs(h_gh), 1.0)
        worst = max(worst, d)
        print(f"{model:3s} {'+'.join(ids):32s} {T:7.2f} K {P:7.1f} kPa {phase:7s} H_R helmholtz {h_helm:12.4f}  "
              f"thermo G-H {h_gh:12.4f}  (rel {d:.1e})  thermo constant k_ij {h_const:12.4f} (dk/dT term {h_helm - h_const:+.4f})")
        out["states"].append({"model": model, "components": ids, "T_K": T, "P_kPa": P, "x": x, "phase": phase,
                              "kij_a": k0.tolist(), "kij_b_K": kb.tolist(),
                              "hR_helmholtz_J_mol": h_helm, "hR_thermo_gibbs_helmholtz_J_mol": h_gh,
                              "hR_thermo_constant_kij_J_mol": h_const})
    out["points"] = []
    for model, ids, kind, z, P, (lo, hi) in POINTS:
        T, w = Cubic(model, ids).point(kind, z, P * 1000, lo, hi)
        print(f"{model:3s} {'+'.join(ids):40s} {kind} at {P} kPa: {T:.8f} K")
        out["points"].append({"model": model, "components": ids, "kind": kind, "z": z, "P_kPa": P, "T_K": T})
    print(f"worst relative difference of the two references: {worst:.1e}")
    if worst > 1e-6:
        sys.exit("the two references disagree")
    if "--write" in sys.argv:
        with open(OUT, "w") as f:
            json.dump(out, f, indent=1)
            f.write("\n")
        print("wrote", os.path.relpath(OUT, ROOT))


if __name__ == "__main__":
    main()
