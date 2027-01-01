"""Independent reference for rigorous columns with a partial condenser whose feed carries much non-condensable gas
(decision docs/decisions/2026-12-22-03-rigorous-column-more-gas.md).

    python validation/python/reference_column_more_gas.py [--write]     # validation/fixtures/column-more-gas.json

It solves the MESH equations with reference_mesh.Column (scipy; no code shared with src/). The engine is not run.

  - srk-gas-x5, srk-gas-x20: the saved request of validation/data/columns/shortcut-partial/ with 5 and 20 times its
    hydrogen and methane, SRK, at the shortcut's whole stages, feed stage, reflux ratio and distillate, taken from the
    independent shortcut reference (validation/fixtures/shortcut-feed-gases.json), one pressure (250 kPa);
  - stabiliser-*: the same feed at 353.15 K and 280 kPa to a small column at 280 kPa, 10 stages, feed on stage 4,
    whose vapour distillate is mostly gas: (a) distillate 0.8 kmol/h and reflux ratio 5; (b) methane in the bottoms
    0.01 kmol/h and a condenser at 311.15 K, the two specifications solved with the MESH equations;
  - mhv1-co2: methanol + water with dissolved carbon dioxide on PR + gE (MHV1): the cubic of reference_eos with the
    PSRK form of the rule, g^E and the activity coefficients from the thermo library's NRTL (thermo.nrtl.NRTL, MIT).

The start is this script's own (start below): the distillate estimate holds the gases and then the rest by critical temperature,
the condenser at its dew point, the reboiler at the bubble point of the bottoms estimate, linear between; the liquids
from the component balances at those temperatures and constant molar overflow. No bubble point of a gas-rich liquid is
needed. Newton's method (then hybr and lm) solves to a scaled residual below 1e-10. Case (b) is started from
column (a): the condenser's temperature and a reflux ratio of 1 reached in steps, then the bottoms' methane raised in
steps (a factor of e) in place of the reflux ratio.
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
from scipy.linalg import solve_banded  # noqa: E402
from scipy.optimize import brentq  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference_mesh as RM  # noqa: E402
from reference_column_noncondensables import tp_feed_h  # noqa: E402

FIXTURES = HERE.parents[1] / "validation" / "fixtures"
OUT = FIXTURES / "column-more-gas.json"
KMOL_H = 1000 / 3600
R_GAS = RM.R_GAS
NRTL_R = 8.31446261815324                          # the gas constant of the thermo library


class EosMHV1(RM.Eos):
    """Both phases by Peng-Robinson with a(T, x) from the MHV1 rule in the PSRK form (the equations in the header of
    reference_mhv1.py), alpha = a / (b R T) = sum x_i alpha_i + (g^E/RT + sum x_i ln(b/b_i)) / A. In closed form:
      d(n alpha)/dn_i = alpha_i + (ln gamma_i + ln(b/b_i) + b_i/b - 1) / A,
      ln phi_i = b_i/b (Z - 1) - ln(Z - B) - d(n alpha)/dn_i ln((Z + d1 B)/(Z + d2 B)) / (d1 - d2),
      H - H_ig = R T (Z - 1) + R T (T dalpha/dT) ln((Z + d1 B)/(Z + d2 B)) / (d1 - d2),
    dalpha/dT by a five-point central difference. They follow from the cubic's residual Helmholtz energy with alpha."""

    def __init__(self, ids, P, model):
        from reference_mhv1_m8 import MHV1CubicN
        super().__init__(ids, P, model)
        self.cub = MHV1CubicN(model, ids)

    def _alpha(self, x, T, partial=False):
        from thermo.nrtl import NRTL
        c = self.cub
        ai = c.Oa * R_GAS ** 2 * c.Tc ** 2 / c.Pc * (1 + c.m * (1 - np.sqrt(T / c.Tc))) ** 2 / (c.b_i * R_GAS * T)
        b = x @ c.b_i
        g = NRTL(T=T, xs=list(x), tau_as=c.tA.tolist(), tau_bs=c.tB.tolist(), tau_es=c.tD.tolist(), alpha_cs=c.al.tolist())
        if partial:
            return ai + (np.log(np.array(g.gammas())) + np.log(b / c.b_i) + c.b_i / b - 1) / c.A_mhv1, b
        return x @ ai + (g.GE() / (NRTL_R * T) + x @ np.log(b / c.b_i)) / c.A_mhv1, b

    def _ZBL(self, x, T, phase):
        c, P = self.cub, self.P * 1000
        Z, _ = c.Z(T, P, x, phase)
        B = (x @ c.b_i) * P / (R_GAS * T)
        return Z, B, math.log((Z + c.d1 * B) / (Z + c.d2 * B)) / (c.d1 - c.d2)

    def lnphi(self, x, T, phase):
        key = ("phi", phase, T, *x)
        if key not in self.memo:
            x = np.asarray(x, float) / np.sum(x)
            Z, B, L = self._ZBL(x, T, phase)
            ab, b = self._alpha(x, T, partial=True)
            self.memo[key] = self.cub.b_i / b * (Z - 1) - math.log(Z - B) - ab * L
        return self.memo[key]

    def h_res(self, z, T, phase):
        Z, _, L = self._ZBL(z, T, phase)
        h, a = 0.5, lambda t: self._alpha(z, t)[0]            # (a small step's rounding would show in the energy balances)
        dal = (8 * (a(T + h) - a(T - h)) - (a(T + 2 * h) - a(T - 2 * h))) / (12 * h)
        return R_GAS * T * (Z - 1 + T * dal * L)


def dew(th, y):
    """The dew temperature of y and its liquid: sum y / K = 1 with K = phi_L(x) / phi_V(y), x = y / K from Wilson's
    K-values by successive substitution. (dew_T of reference_column_noncondensables starts the liquid at the vapour's
    composition, which for a vapour of mostly methane finds only the trivial solution.)"""
    c = th.cub

    def at(T):
        K = c.Pc / (th.P * 1000) * np.exp(5.373 * (1 + c.w) * (1 - c.Tc / T))
        for _ in range(200):
            x = y / K
            Kn = np.exp(th.lnphi(x / x.sum(), T, "liquid") - th.lnphi(y, T, "vapour"))
            done = np.max(np.abs(Kn / K - 1)) < 1e-10
            K = Kn
            if done:
                break
        x = y / K
        return math.log(x.sum()), x / x.sum()

    T = 430.0
    while at(T - 2.0)[0] < 0:
        T -= 2.0
        if T < 150:
            raise RuntimeError("no dew point")
    T = brentq(lambda t: at(t)[0], T - 2.0, T, xtol=1e-6)
    return T, at(T)[1]


def start(c, D, R):
    """The start of the header, for a distillate D (mol/s) and a reflux ratio R."""
    th, N, nc, F, z = c.th, c.N, c.nc, c.F, c.z
    B = F - D
    d, left = np.zeros(nc), D
    for i in np.argsort(th.cub.Tc):
        d[i] = min(0.999 * F * z[i], left)
        left -= d[i]
    d = np.clip(d, 1e-6 * D, None)
    b = np.clip(F * z - d, 0, None)
    gas = th.cub.Tc < 310                                # hydrogen, methane, carbon dioxide: none in the bottoms start
    b[gas] = 0
    b = np.clip(b, 1e-12 * F, None)
    y, xB = d / d.sum(), b / b.sum()
    (T1, x1), TN = dew(th, y), th.bubble_T(xB)
    s = np.arange(N)[:, None] / (N - 1)
    x, T = x1 * (1 - s) + xB * s, T1 + (TN - T1) * s[:, 0]
    L, V = np.full(N, R * D), np.full(N, (R + 1) * D)
    for fj, Ff, _, _, q in c.feeds:
        L[fj:] += q * Ff
        V[fj + 1:] -= (1 - q) * Ff
    L[-1], V[0] = B, D
    feed = np.zeros((N, nc))
    for fj, Ff, zf, _, _ in c.feeds:
        feed[fj] += Ff * zf
    for _ in range(3):                                   # the component balances at these temperatures
        K = np.array([th.K(x[j], T[j]) for j in range(N)])
        xn = np.empty_like(x)
        for i in range(nc):
            ab = np.zeros((3, N))
            ab[0, 1:], ab[1], ab[2, :-1] = V[1:] * K[1:, i], -(L + V * K[:, i]), L[:-1]
            xn[:, i] = solve_banded((1, 1), ab, -feed[:, i])
        x = np.clip(xn, 1e-300, None)
        x /= x.sum(axis=1, keepdims=True)
    u = c.pack(x, T, L, V, 0.0, 0.0)
    en = c.groups(u)[2]
    return c.pack(x, T, L, V, en[0], -en[-1])


SRK_IDS = ["hydrogen", "methane", "benzene", "toluene"]
STAB = {"model": "SRK", "ids": SRK_IDS, "flows_kmol_h": [0.026, 0.57, 106.0, 35.0], "feed": {"T_K": 353.15, "P_kPa": 280.0},
        "stages": 10, "feed_stage": 4, "P_kPa": 280.0}


def cases():
    saved = {c["id"]: c for c in json.loads((FIXTURES / "shortcut-feed-gases.json").read_text())["cases"]}
    out = []
    for g in (5, 20):
        s = saved[f"saved-request-gas-x{g}"]
        out.append({"id": f"srk-gas-x{g}", "model": "SRK", "ids": list(s["flow_kmol_h"]), "flows_kmol_h": list(s["flow_kmol_h"].values()),
                    "feed": s["feed"], "stages": s["rigorous"]["stages"], "feed_stage": s["rigorous"]["feed_stage"], "P_kPa": s["P_top_kPa"],
                    "reflux_ratio": s["R"], "distillate_kmol_h": s["D_kmol_h"]})
    out.append({"id": "stabiliser-a", **STAB, "reflux_ratio": 5.0, "distillate_kmol_h": 0.8})
    out.append({"id": "stabiliser-b", **STAB, "condenser_T_K": 311.15, "bottoms_methane_kmol_h": 0.01})
    out.append({"id": "mhv1-co2", "model": "PR", "mixing": "MHV1", "ids": ["carbon-dioxide", "methanol", "water"], "flows_kmol_h": [10.0, 50.0, 50.0],
                "feed": {"T_K": 330.0, "P_kPa": 150.0}, "stages": 12, "feed_stage": 7, "P_kPa": 150.0, "reflux_ratio": 1.2, "distillate_kmol_h": 60.0})
    return out


def run(case):
    t0 = time.time()
    ids, f = case["ids"], np.array(case["flows_kmol_h"]) * KMOL_H
    F, z = f.sum(), f / f.sum()
    make = (lambda P: EosMHV1(ids, P, case["model"])) if case.get("mixing") else (lambda P: RM.Eos(ids, P, case["model"]))
    th = make(case["P_kPa"])
    h = tp_feed_h(make(case["feed"]["P_kPa"]), z, case["feed"]["T_K"])

    def column(specs, q=1.0):
        return RM.Column(th, len(ids), case["stages"], [(case["feed_stage"], F, z, h, q)], "partial", specs)

    try:
        if "distillate_kmol_h" in case:
            D, R = case["distillate_kmol_h"] * KMOL_H, case["reflux_ratio"]
            c = column([{"kind": "reflux_ratio", "value": R}, {"kind": "distillate_flow_mol_s", "value": D}])
            u, info = c.solve(start(c, D, R))
        else:
            T1, m = case["condenser_T_K"], ids.index("methane")
            # column (a) first, then the condenser's temperature and the reflux ratio brought to T1 and 1 in steps
            D, R = 0.8 * KMOL_H, 5.0
            c = column([{"kind": "reflux_ratio", "value": R}, {"kind": "distillate_flow_mol_s", "value": D}])
            u, info = c.solve(start(c, D, R))
            Ta = float(c.unpack(u)[1][0])
            for w in np.linspace(0, 1, 9)[1:]:
                c = column([{"kind": "reflux_ratio", "value": R ** (1 - w)}, {"kind": "condenser_T_K", "value": Ta + w * (T1 - Ta)}])
                u, info = c.solve(u)
            goal = case["bottoms_methane_kmol_h"] * KMOL_H
            now = float(c.unpack(u)[0][-1][m] * c.unpack(u)[2][-1])          # methane in the bottoms, mol/s
            for v in np.geomspace(now, goal, 1 + math.ceil(math.log(goal / now)))[1:]:
                c = column([{"kind": "condenser_T_K", "value": T1}, {"kind": "bottoms_component_mol_s", "component": m, "value": v}])
                u, info = c.solve(u)
        p = c.profile(u, info)
    except Exception as e:                               # reported, not hidden
        print(f"{case['id']}: FAILED {e} ({time.time() - t0:.1f} s)", file=sys.stderr, flush=True)
        return {**case, "failed": str(e)}
    r = {**case, "T_K": [s["T_K"] for s in p["stages"]], "L_mol_s": [s["L_mol_s"] for s in p["stages"]], "V_mol_s": [s["V_mol_s"] for s in p["stages"]],
         "distillate_flow_kmol_h": {i: p["D_mol_s"] * v / KMOL_H for i, v in zip(ids, p["x_D"])},
         "bottoms_flow_kmol_h": {i: p["B_mol_s"] * v / KMOL_H for i, v in zip(ids, p["x_B"])},
         "reflux_ratio_reached": p["stages"][0]["L_mol_s"] / p["D_mol_s"], "condenser_kW": p["Q_condenser_W"] / 1000,
         "reboiler_kW": p["Q_reboiler_W"] / 1000, "scaled_residual": info["scaled_residual"], "solver": info["solver"]}
    print(f"{case['id']}: T {r['T_K'][0]:.4f} / {r['T_K'][-1]:.4f} K, R {r['reflux_ratio_reached']:.5f}, Qc {r['condenser_kW']:.4f}, Qr {r['reboiler_kW']:.4f} kW, "
          f"D {sum(r['distillate_flow_kmol_h'].values()):.5f}, {info['solver']} {info['scaled_residual']:.1e} ({time.time() - t0:.1f} s)", file=sys.stderr, flush=True)
    return r


def main():
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    todo = [c for c in cases() if not only or c["id"] in only]
    with ProcessPoolExecutor(3) as pool:
        done = list(pool.map(run, todo))
    if "--write" in sys.argv:
        OUT.write_text(json.dumps({"about": "reference_column_more_gas.py (reference_mesh.Column; no code shared with src/): rigorous columns with a "
                                            "partial condenser and much non-condensable gas; decision 2026-12-22-03", "cases": done}, indent=1) + "\n")
        print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
