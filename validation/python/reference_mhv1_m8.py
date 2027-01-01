"""Independent check of CHEPTA-Lab's finding M8 (2026-11-27): is the liquid of 98 % CO2 at 300 K and 7000 kPa unstable
under PR + gE (MHV1), and into what does it split?

The engine (src/equilibrium/eos-stability.js, src/equilibrium/flash.js) found a tangent-plane distance of -0.6174 and,
from the stability test's trial phase, two liquids. This script checks both with code that shares nothing with the
engine but the parameters:

  - the cubic: CHEPTA's Python reference (reference_eos.Cubic), with a(T, x) replaced by the MHV1 rule in its PSRK form
    (reference_mhv1.MHV1Cubic, generalised here to n components), g^E from the thermo library's NRTL (thermo.nrtl.NRTL,
    MIT), and ln phi from the numerical derivative of n A_res (reference_eos.Cubic.lnphi);
  - the NRTL parameters as the engine selects them, read here from the data files: the PR rows of src/data/mhv1.json,
    else the default NRTL set of src/data/binaries.json (methanol + water), else none (g^E = 0, alpha 0.3);
  - the tangent-plane distance by Michelsen's successive substitution from each component nearly pure and from
    Wilson's two guesses, the lower-Gibbs-energy root at each trial composition (written here, not the engine's);
  - the split by successive substitution on K with the Rachford-Rice equation solved by brentq, started from the
    trial phase of the most negative distance;
  - the same for the binary CO2 + water at 298.15 K and 7090 and 7600 kPa, for the comparison with the measured
    mutual solubilities (validation/data/eos/king1992_carbon-dioxide_water_lle_298K.json).

Writes validation/data/eos/mhv1_m8_check.json with --write; test/mhv1-flash-m7-m8.test.js compares the engine.

Usage: python validation/python/reference_mhv1_m8.py [--write]
"""
import json
import math
import os
import sys

import numpy as np
from scipy.optimize import brentq

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from reference_eos import Cubic, R  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA = os.path.join(ROOT, "src", "data")
OUT = os.path.join(ROOT, "validation", "data", "eos", "mhv1_m8_check.json")
U = 1.1


def nrtl_matrices(model, ids):
    """tau = A + B / T + D ln T and alpha of every pair, as the engine selects them (gEMatrices in src/thermo/eos/system.js)."""
    mhv1 = json.load(open(os.path.join(DATA, "mhv1.json")))["pairs"]
    binaries = json.load(open(os.path.join(DATA, "binaries.json")))["pairs"]
    n = len(ids)
    A, B, C, D = np.zeros((n, n)), np.zeros((n, n)), np.full((n, n), 0.3), np.zeros((n, n))
    used = []
    for i in range(n):
        for j in range(i + 1, n):
            fit = next((p for p in mhv1 if p["model"] == model and {p["i"], p["j"]} == {ids[i], ids[j]}), None)
            if fit:
                q, flip = fit["NRTL"], fit["i"] != ids[i]
                aij, aji, bij, bji = (q["a_ji"], q["a_ij"], q["b_ji"], q["b_ij"]) if flip else (q["a_ij"], q["a_ji"], q["b_ij"], q["b_ji"])
                alpha, where = q["alpha"], "mhv1.json"
            else:
                db = next((p for p in binaries if p["model"] == "NRTL" and p.get("default") and {p["i"], p["j"]} == {ids[i], ids[j]}), None)
                if not db:
                    used.append([ids[i], ids[j], "none (g^E = 0)"])
                    continue
                flip = db["i"] != ids[i]
                aij, aji, bij, bji = (db["a_ji"], db["a_ij"], db["b_ji"], db["b_ij"]) if flip else (db["a_ij"], db["a_ji"], db["b_ij"], db["b_ji"])
                D[i, j], D[j, i] = (db.get("c_ji", 0), db.get("c_ij", 0)) if flip else (db.get("c_ij", 0), db.get("c_ji", 0))
                alpha, where = db.get("alpha", 0.3), f"binaries.json, set {db['set']}"
            A[i, j], A[j, i], B[i, j], B[j, i] = aij, aji, bij, bji
            C[i, j] = C[j, i] = alpha
            used.append([ids[i], ids[j], where])
    return A, B, C, D, used


class MHV1CubicN(Cubic):
    """reference_eos.Cubic with the MHV1 (PSRK form) rule for n components; g^E from thermo's NRTL."""

    def __init__(self, model, ids):
        super().__init__(model, ids)
        self.A_mhv1 = -math.log((U + self.d1) / (U + self.d2)) / (self.d1 - self.d2)
        self.tA, self.tB, self.al, self.tD, self.pairs = nrtl_matrices(model, ids)

    def gE_RT(self, T, x):
        from thermo.nrtl import NRTL
        return NRTL(T=T, xs=list(x), tau_as=self.tA.tolist(), tau_bs=self.tB.tolist(), tau_es=self.tD.tolist(), alpha_cs=self.al.tolist()).GE() / (R * T)

    def ab(self, T, n):
        n = np.asarray(n, dtype=float)
        x = n / n.sum()
        ai = self.Oa * R ** 2 * self.Tc ** 2 / self.Pc * (1 + self.m * (1 - np.sqrt(T / self.Tc))) ** 2
        b = x @ self.b_i
        L = sum(x[i] * math.log(b / self.b_i[i]) for i in range(len(x)) if x[i] > 0)
        alpha = sum(x[i] * ai[i] / (self.b_i[i] * R * T) for i in range(len(x))) + (self.gE_RT(T, x) + L) / self.A_mhv1
        return b * R * T * alpha, b


def lnphi_min_g(e, T, P, w):
    """ln phi of the root with the lower Gibbs energy, and whether that root is liquid-like."""
    zl, nroots = e.Z(T, P, w, "liquid")
    ll = np.array(e.lnphi(T, P, w, "liquid"))
    if nroots == 1:
        return ll, zl
    zv, _ = e.Z(T, P, w, "vapour")
    lv = np.array(e.lnphi(T, P, w, "vapour"))
    gl, gv = float(np.dot(w, ll)), float(np.dot(w, lv))
    return (ll, zl) if gl <= gv else (lv, zv)


def wilson_lnK(e, T, P):
    return np.log(e.Pc / P) + 5.373 * (1 + e.w) * (1 - e.Tc / T)


def tangent_plane(e, T, P, z):
    """Michelsen's stationary points: the most negative tm = 1 - sum W, with its trial composition."""
    z = np.asarray(z, dtype=float)
    lz, _ = lnphi_min_g(e, T, P, z)
    d = np.log(z) + lz
    n = len(z)
    starts = [np.where(np.arange(n) == k, 1.0, 1e-3 * z) for k in range(n)]
    lnK = wilson_lnK(e, T, P)
    starts += [z * np.exp(lnK), z * np.exp(-lnK)]
    best = (0.0, None)
    for W in starts:
        W = np.array(W, dtype=float)
        for _ in range(400):
            w = W / W.sum()
            lw, _ = lnphi_min_g(e, T, P, w)
            Wn = np.exp(d - lw)
            if np.max(np.abs(np.log(Wn) - np.log(W))) < 1e-9:
                W = Wn
                break
            W = Wn
        w = W / W.sum()
        if np.sum(np.log(w / z) ** 2) < 1e-4:
            continue   # the trivial solution
        tm = 1 - W.sum()
        if tm < best[0]:
            best = (tm, w)
    return best


def rr(z, K):
    f = lambda V: np.sum(z * (K - 1) / (1 + V * (K - 1)))
    lo, hi = 1 / (1 - K.max()), 1 / (1 - K.min())
    return brentq(f, lo + 1e-12 * abs(lo), hi - 1e-12 * abs(hi), xtol=1e-15)


def split(e, T, P, z, trial):
    """Two phases by successive substitution from the trial phase; phase 'w' is the trial's side."""
    z = np.asarray(z, dtype=float)
    K = trial / z           # K_i = w_i / x_i with 'w' the trial-side phase, x the feed side
    for it in range(2000):
        V = rr(z, K)
        x = z / (1 + V * (K - 1))
        w = K * x
        x, w = x / x.sum(), w / w.sum()
        lx, zx = lnphi_min_g(e, T, P, x)
        lw, zw = lnphi_min_g(e, T, P, w)
        Kn = np.exp(lx - lw)
        if np.max(np.abs(np.log(Kn / K))) < 1e-8:
            K = Kn
            break
        K = Kn
    else:
        raise RuntimeError("split did not converge")
    V = rr(z, K)
    x = z / (1 + V * (K - 1))
    w = K * x
    x, w = x / x.sum(), w / w.sum()
    # liquid-like: v below the pseudo-critical volume, as the engine's rootType (vc / b = 3.95 for PR is not needed
    # here: the reduced volumes are printed)
    out = []
    for frac, comp in ((V, w), (1 - V, x)):
        Zc, _ = lnphi_min_g(e, T, P, comp)[1], None
        b = float(comp @ e.b_i)
        v = Zc * R * T / P
        out.append({"fraction": float(frac), "composition": [float(c) for c in comp], "Z": float(Zc), "v_over_b": v / b})
    return sorted(out, key=lambda p: -p["fraction"]), it


def main():
    rows = []
    # 1. CHEPTA-Lab's CP3 state (mini-tp-cp3-300K-7000kPa-mhv1.request.json, flows as in the request)
    ids = ["carbon-dioxide", "hydrogen", "carbon-monoxide", "methanol", "water", "nitrogen"]
    flows = [98.19458298, 0.16241503, 0.00894522, 1.16639911, 0.4390136, 0.02864406]
    z = np.array(flows) / sum(flows)
    e = MHV1CubicN("PR", ids)
    T, P = 300.0, 7000e3
    tm, trial = tangent_plane(e, T, P, z)
    phases, it = split(e, T, P, z, trial)
    print(f"CP3 at {T} K, {P / 1e3} kPa: tm = {tm:.4f}, trial = {np.round(trial, 5)}")
    for p in phases:
        print(f"  {p['fraction']:.6f} of the feed, Z {p['Z']:.4f}, v/b {p['v_over_b']:.3f}: {np.round(p['composition'], 5)}")
    rows.append({"case": "CHEPTA-Lab M8, CP3", "model": "PR", "ids": ids, "z": z.tolist(), "T_K": T, "P_kPa": P / 1e3, "pairs": e.pairs,
                 "tm": tm, "trial": trial.tolist(), "liquids": phases})
    # 2. the binary CO2 + water at 298.15 K, at the measured pressures, for the measured mutual solubilities
    ids2 = ["carbon-dioxide", "water"]
    e2 = MHV1CubicN("PR", ids2)
    for P_kPa in (7090.0, 7600.0):
        z2 = np.array([0.99, 0.01])
        tm2, trial2 = tangent_plane(e2, 298.15, P_kPa * 1e3, z2)
        ph2, _ = split(e2, 298.15, P_kPa * 1e3, z2, trial2)
        print(f"CO2 + water at 298.15 K, {P_kPa} kPa: tm = {tm2:.4f}; water in the CO2-rich liquid {ph2[0]['composition'][1]:.5f}, "
              f"CO2 in the water-rich liquid {ph2[1]['composition'][0]:.5f}")
        rows.append({"case": "CO2 + water", "model": "PR", "ids": ids2, "z": z2.tolist(), "T_K": 298.15, "P_kPa": P_kPa, "pairs": e2.pairs,
                     "tm": tm2, "trial": trial2.tolist(), "liquids": ph2})
    if "--write" in sys.argv:
        with open(OUT, "w") as f:
            json.dump({"_about": "Reference values for CHEPTA-Lab M8 from validation/python/reference_mhv1_m8.py (CHEPTA's Python cubic with the "
                       "MHV1 rule for n components, thermo's NRTL, Michelsen's tangent plane and a successive-substitution split written "
                       "there); test/mhv1-flash-m7-m8.test.js compares the engine.", "points": rows}, f, indent=1)
            f.write("\n")
        print("wrote", os.path.relpath(OUT, ROOT))


if __name__ == "__main__":
    main()
