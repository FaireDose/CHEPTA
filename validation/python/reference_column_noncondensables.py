"""Independent reference for a rigorous column whose feed carries non-condensable gases (decision
2026-12-09-12-column-noncondensables): toluene with dissolved hydrogen and methane, 10 stages at 250 kPa, a partial
condenser, reflux ratio 2 and a distillate of 2 kmol/h (the request built by decision 2026-12-09-09's worker).

    python validation/python/reference_column_noncondensables.py      # writes validation/fixtures/column-noncondensables.json

It solves the MESH equations with reference_mesh.Column (scipy; no code shared with src/), with SRK or Peng-Robinson
for both phases from reference_mesh.Eos: reference_eos.Cubic with the constants of src/data/components.json and the
k_ij of src/data/kij.json (the same records the engine reads, evaluated here independently). The engine is not run.

Its start is its own, built here because reference_mesh's start takes the bubble point of the distillate estimate,
which has none at 250 kPa (about 28 mol % methane): the distillate estimate is the most volatile components first (as
reference_mesh does), the condenser starts at that vapour's dew point, the reboiler at the bubble point of the bottoms
estimate, the stages between linear in T and x, the flows by constant molar overflow. Newton's method (then hybr and lm
where it stalls) solves from there to a scaled residual below 1e-10.

Also, for the total-condenser refusal: the partial condenser's distillate composition has no bubble point at 250 kPa
(the bubble-T scan finds no root between 30 and 1000 K), and its bubble pressure at the condenser's temperature.

Cases (flows in kmol/h; feed at 250 kPa):
  srk-vf0     SRK, hydrogen 0.003, methane 0.559, toluene 140.9, saturated liquid (VF 0)
  pr-h2-vf0   PR,  hydrogen 0.03,  methane 0.559, toluene 140.9, saturated liquid (VF 0)
  srk-tp300   SRK, hydrogen 0.003, methane 0.559, toluene 140.9, at 300 K (subcooled liquid)
  srk-h2-tp300  SRK, hydrogen 0.03, methane 0.559, toluene 140.9, at 300 K (this liquid has no bubble point at 250 kPa
              on SRK, decision 2026-12-09-09, so it is given by T and P only)
  srk-vf0-vl  as srk-vf0 with a vapour + liquid condenser: 0.7 kmol/h of the 2 kmol/h distillate as vapour, the reflux
              ratio over the liquid distillate (L_1 / U_1 = 2)
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import brentq

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference_mesh as RM  # noqa: E402
import reference_eos  # noqa: E402

# The hydrogen + toluene k_ij these columns were made with (as Lab ran its liquid on 0.6.4): SRK ChemSep's 0.39, PR the fit of
# #13, 0.3989. Since 2026-12-11 CHEPTA's are k_ij = a + b / T (finding T3-2, docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md);
# given here explicitly, as test/columns-noncondensables.test.js gives them to the engine (the user's own pair), so the columns
# stay the cases they test. The other pairs are CHEPTA's as they are. Each case is also solved with CHEPTA's own sets as they
# are (kij "default": SRK 1.4081 - 300.46/T, PR 0.9388 - 156.05/T; decision 2026-12-11-02), with the id suffix "-default".
LAB_0_6_4 = {"SRK": 0.39, "PR": 0.3989}
DEFAULT = {(p["model"], p.get("set")): (p["kij"], p.get("kij_b_K", 0.0)) for p in reference_eos.KIJ
           if {p["i"], p["j"]} == {"hydrogen", "toluene"}}


def use_kij(kind):
    """Set the hydrogen + toluene entries of reference_eos.KIJ (read when a Cubic is built): "given" Lab's constant
    k_ij, "default" CHEPTA's sets as they are in src/data/kij.json."""
    for p in reference_eos.KIJ:
        if {p["i"], p["j"]} == {"hydrogen", "toluene"} and p["model"] in LAB_0_6_4:
            p["kij"], p["kij_b_K"] = (LAB_0_6_4[p["model"]], 0.0) if kind == "given" else DEFAULT[(p["model"], p.get("set"))]


def freezing_T(x):
    """The ideal freezing point of a liquid x (K): the highest T at which some component i with melting data is at its
    ideal solubility, ln x_i = -(dH_fus,i / R T)(1 - T / T_m,i) (gamma_i = 1, dCp = 0; the equation of
    src/equilibrium/sle.js, solved here in closed form, T = 1 / (1/T_m - R ln x_i / dH_fus)), with T_m and dH_fus from
    src/data/components.json (NIST Chemistry WebBook, ChemSep). Below it the liquid would freeze: a bubble root there is
    not a bubble point of a liquid."""
    best = None
    for i, cid in enumerate(IDS):
        f = reference_eos.COMPS[cid].get("fusion") or {}
        if x[i] > 0 and f.get("Tm_K") and f.get("Hfus_J_mol"):
            T = 1.0 / (1.0 / f["Tm_K"] - 8.314462618 * np.log(x[i]) / f["Hfus_J_mol"])
            best = T if best is None else max(best, T)
    return best


ROOT = HERE.parents[1]
OUT = ROOT / "validation" / "fixtures" / "column-noncondensables.json"
KMOL_H = 1000 / 3600
IDS = ["hydrogen", "methane", "toluene"]
P_KPA = 250.0
CASES = [
    {"id": "srk-vf0", "model": "SRK", "flows_kmol_h": [0.003, 0.559, 140.9], "feed": {"q": 1}},
    {"id": "pr-h2-vf0", "model": "PR", "flows_kmol_h": [0.03, 0.559, 140.9], "feed": {"q": 1}},
    {"id": "srk-tp300", "model": "SRK", "flows_kmol_h": [0.003, 0.559, 140.9], "feed": {"T_K": 300.0}},
    {"id": "srk-h2-tp300", "model": "SRK", "flows_kmol_h": [0.03, 0.559, 140.9], "feed": {"T_K": 300.0}},
    {"id": "srk-vf0-vl", "model": "SRK", "flows_kmol_h": [0.003, 0.559, 140.9], "feed": {"q": 1}, "condenser": "vapour_liquid",
     "vapour_kmol_h": 0.7},
]
N, FEED_STAGE, R, D_KMOL_H = 10, 5, 2.0, 2.0


def dew_T(th, y, lo=150.0, hi=560.0):
    """The dew temperature of y at the column's pressure: sum y / K(x, T) = 1 with x = y / K, by successive substitution
    at each T: a scan downwards in 1 K steps from hi, over the temperatures where only the trivial solution (x = y,
    K = 1) is found and then those where the vapour is superheated (sum y / K < 1), to the first T where sum y / K
    exceeds 1; then brentq."""
    y = np.asarray(y, float)

    def f(T):
        x = y.copy()
        for _ in range(200):
            K = th.K(x, T)
            xn = y / K
            s = xn.sum()
            xn = xn / s
            if np.max(np.abs(xn - x)) < 1e-14:
                break
            x = xn
        K = th.K(x, T)
        if np.max(np.abs(K - 1)) < 1e-9:
            return None                                # the trivial solution
        return float(np.log(np.sum(y / K)))

    T = hi
    while f(T) is None:
        T -= 1.0
        if T < lo:
            raise RuntimeError("only the trivial solution was found")
    if not f(T) < 0:
        raise RuntimeError("the vapour is not superheated at the top of the scan")
    while f(T - 1.0) < 0:
        T -= 1.0
        if T < lo:
            raise RuntimeError("no dew point")
    return brentq(f, T - 1.0, T, xtol=1e-12)


def tp_feed_h(th, z, T):
    """The molar enthalpy of a feed given by T and P (J/mol): a T-P flash, K_i = phi_i^L(x) / phi_i^V(y) by successive
    substitution from Wilson's K-values (the first liquid z), the Rachford-Rice equation solved by brentq, then V h_V(y) + (1 - V) h_L(x).
    (Until decision 2026-12-11-02 this script took h_L(z, T), the feed as all liquid; at 300 K and 250 kPa these feeds
    hold a little vapour, 3e-5 to 4e-5 of the moles with 0.03 kmol/h hydrogen on SRK, which moved the reference's flows
    below the feed by about 1e-6 relative.) A feed below its bubble point (sum K z <= 1) is all liquid."""
    z = np.asarray(z, float)
    c = th.cub
    K = c.Pc / (th.P * 1000) * np.exp(5.373 * (1 + c.w) * (1 - c.Tc / T))
    x, y, V = z.copy(), z.copy(), 0.0
    for _ in range(500):
        g = lambda v: float(np.sum(z * (K - 1) / (1 + v * (K - 1))))
        V = 0.0 if g(0.0) <= 0 else brentq(g, 0.0, 1.0 - 1e-15, xtol=1e-16) if g(1.0 - 1e-15) < 0 else 1.0
        x = z / (1 + V * (K - 1)); x = x / x.sum()
        y = K * x; y = y / y.sum()
        Kn = np.exp(th.lnphi(x, T, "liquid") - th.lnphi(y, T, "vapour"))
        done = np.max(np.abs(Kn / K - 1)) < 1e-13
        K = Kn
        if done:
            break
    if np.sum(K * z) <= 1:
        return th.hL(z, T)
    return V * th.hV(y, T) + (1 - V) * th.hL(x, T)


def own_start(c):
    """The start described in the header (no engine numbers)."""
    th, nc, F, z = c.th, c.nc, c.F, c.z
    D = D_KMOL_H * KMOL_H
    B = F - D
    Kf = th.K(z, th.bubble_T(z))
    d, left = np.zeros(nc), D
    for i in np.argsort(-Kf):
        d[i] = min(0.97 * F * z[i], left) if left > 0 else 0.0
        left -= d[i]
    d = np.clip(d, 1e-6 * F, None)
    b = np.clip(F * z - d, 1e-6 * F, None)
    xD, xB = d / d.sum(), b / b.sum()
    Ttop, Tbot = dew_T(th, xD), th.bubble_T(xB)
    x0 = xD / th.K(xD, Ttop)                       # the condenser's liquid in equilibrium with the distillate (start)
    x0 = x0 / x0.sum()
    x = np.array([x0 + (xB - x0) * j / (N - 1) for j in range(N)])
    T = np.array([Ttop + (Tbot - Ttop) * j / (N - 1) for j in range(N)])
    Dv = (c.vapour_kmol_h * KMOL_H) if c.vl else D       # the vapour distillate
    U1 = D - Dv if c.vl else None                         # the liquid distillate (vapour + liquid condenser)
    L0 = R * U1 if c.vl else R * D
    L, V = np.full(N, L0), np.full(N, L0 + D)
    for fj, Ff, _, _, q in c.feeds:
        L[fj:] += q * Ff
        V[fj + 1:] -= (1 - q) * Ff
    L[-1], V[0] = B, Dv
    u = c.pack(x, T, L, V, 0.0, 0.0, U1)
    _, _, en, _, _ = c.groups(u)
    return c.pack(x, T, L, V, en[0], -en[-1], U1)


def bubble_roots(th, x, lo=30.0, hi=1000.0, step=1.0):
    """The temperatures between lo and hi (scanned in steps of `step` K) where sum K x - 1 changes sign (bubble roots,
    to within `step`)."""
    x = np.asarray(x, float)
    T, prev, roots = lo, None, []
    while T <= hi:
        try:
            v = float(np.sum(th.K(x, T) * x)) - 1
        except (RuntimeError, ValueError, ZeroDivisionError):
            v = None
        if v is not None and abs(np.sum(th.K(x, T)) - len(x)) < 1e-9:
            v = None
        if v is not None and prev is not None and (v > 0) != (prev > 0):
            roots.append(T)
        prev = v if v is not None else prev
        T += step
    return roots


def no_bubble(th, x, lo=30.0, hi=1000.0, step=1.0):
    """True where sum K x - 1 has no root between lo and hi (scanned in steps of `step` K): no bubble temperature."""
    x = np.asarray(x, float)
    T, prev = lo, None
    while T <= hi:
        try:
            v = float(np.sum(th.K(x, T) * x)) - 1
        except (RuntimeError, ValueError, ZeroDivisionError):
            v = None
        if v is not None and abs(np.sum(th.K(x, T)) - len(x)) < 1e-9:
            v = None                                   # the trivial solution (K = 1): not a bubble point
        if v is not None and prev is not None and (v > 0) != (prev > 0):
            return False
        prev = v if v is not None else prev
        T += step
    return True


def bubble_P(th_model, x, T):
    """The bubble pressure of x at T (kPa): sum K(x, T, P) x = 1. At each P the vapour starts from Wilson's K-values
    (ln K_i = ln(Pc_i/P) + 5.373 (1 + omega_i)(1 - Tc_i/T)) and K = phi_L(x) / phi_V(y) by successive substitution
    (reference_mesh.Eos.K starts the vapour at the liquid's composition, which at high pressure falls onto the trivial
    solution K = 1). A scan upwards from the column's pressure in steps of 1 % to the first sign change of ln sum K x,
    skipping pressures where only the trivial solution is found, then brentq on ln P. None where none is found below
    100 MPa."""
    x = np.asarray(x, float)

    def f(lnP):
        P = float(np.exp(lnP))
        e = RM.Eos(IDS, P, th_model)
        c = e.cub
        y = x * c.Pc / (P * 1000) * np.exp(5.373 * (1 + c.w) * (1 - c.Tc / T))
        y = y / y.sum()
        lnL = e.lnphi(x, T, "liquid")
        for _ in range(2000):
            K = np.exp(lnL - e.lnphi(y, T, "vapour"))
            yn = K * x / np.sum(K * x)
            if np.max(np.abs(yn - y)) < 1e-14:
                break
            y = yn
        if np.max(np.abs(K - 1)) < 1e-6:
            return None
        return float(np.log(np.sum(K * x)))

    a = np.log(P_KPA)
    fa = f(a)
    while a < np.log(1e5):
        b = a + np.log(1.01)
        fb = f(b)
        if fa is not None and fb is not None and (fa > 0) != (fb > 0):
            return float(np.exp(brentq(f, a, b, xtol=1e-12)))
        a, fa = b, fb
    return None


def main():
    out = {"chepta_fixture": "column-noncondensables",
           "made_by": "validation/python/reference_column_noncondensables.py (reference_mesh.Column, reference_eos.Cubic; no code shared with src/)",
           "kij_given": {"hydrogen+toluene": LAB_0_6_4},
           "kij_default": {"hydrogen+toluene": {f"{m}{'' if st is None else ' ' + st}": {"a": a, "b_K": b} for (m, st), (a, b) in DEFAULT.items()}},
           "column": {"stages": N, "feed_stage": FEED_STAGE, "P_kPa": P_KPA, "condenser": "partial", "reflux_ratio": R, "distillate_kmol_h": D_KMOL_H},
           "components": IDS, "cases": []}
    for case in [{**c, "kij": "given"} for c in CASES] + [{**c, "id": c["id"] + "-default", "kij": "default"} for c in CASES]:
        use_kij(case["kij"])
        th = RM.Eos(IDS, P_KPA, case["model"])
        Fk = case["flows_kmol_h"]
        F = sum(Fk) * KMOL_H
        z = np.asarray(Fk) / sum(Fk)
        feed = {"stage": FEED_STAGE, "flow_mol_s": F, "z": z.tolist(), **case["feed"]}
        h = th.feed_h(feed) if "q" in feed else tp_feed_h(th, z, feed["T_K"])
        cond = case.get("condenser", "partial")
        specs = [{"kind": "reflux_ratio", "value": R}, {"kind": "distillate_flow_mol_s", "value": D_KMOL_H * KMOL_H}]
        if cond == "vapour_liquid":
            specs.append({"kind": "vapour_flow_mol_s", "value": case["vapour_kmol_h"] * KMOL_H})
        c = RM.Column(th, 3, N, [(FEED_STAGE, F, z, h, 1.0)], cond, specs)
        c.vapour_kmol_h = case.get("vapour_kmol_h")
        u, info = c.solve(own_start(c))
        prof = c.profile(u, info)
        xD = np.asarray(prof["x_D"])
        Ttop = prof["stages"][0]["T_K"]
        roots = bubble_roots(th, xD)
        Tf = freezing_T(xD)
        rec = {"id": case["id"], "kij": case["kij"], "model": case["model"], "condenser": cond, "flows_kmol_h": dict(zip(IDS, Fk)), "feed": case["feed"],
               **({"vapour_distillate_kmol_h": case["vapour_kmol_h"], "y_vapour_distillate": prof["y_vapour_distillate"],
                   "x_liquid_distillate": prof["x_liquid_distillate"]} if cond == "vapour_liquid" else {}),
               "solver": info,
               "stages": [{"stage": s["stage"], "T_K": s["T_K"], "L_kmol_h": s["L_mol_s"] / KMOL_H, "V_kmol_h": s["V_mol_s"] / KMOL_H,
                           "x": s["x"], "y": s["y"]} for s in prof["stages"]],
               "x_D": prof["x_D"], "x_B": prof["x_B"],
               "Q_condenser_kW": prof["Q_condenser_W"] / 1000, "Q_reboiler_kW": prof["Q_reboiler_W"] / 1000,
               "distillate_has_no_bubble_point_at_P": no_bubble(th, xD),
               "distillate_bubble_roots_K": roots, "distillate_freezing_T_K": Tf,
               "distillate_has_no_liquid_bubble_point_at_P": all(T < Tf for T in roots),
               "distillate_bubble_P_kPa_at_top_T": bubble_P(case["model"], xD, Ttop)}
        out["cases"].append(rec)
        print(f"{case['id']}: top {Ttop:.6f} K, bottom {prof['stages'][-1]['T_K']:.6f} K, Qc {rec['Q_condenser_kW']:.4f} kW, "
              f"Qr {rec['Q_reboiler_kW']:.4f} kW, x_D {', '.join(f'{v:.6g}' for v in xD)}, "
              f"no bubble point at {P_KPA} kPa: {rec['distillate_has_no_bubble_point_at_P']} (roots {roots} K, freezing point {Tf:.2f} K), "
              f"bubble P at top T {rec['distillate_bubble_P_kPa_at_top_T']} kPa ({info['solver']})")
    OUT.write_text(json.dumps(out, indent=1) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
