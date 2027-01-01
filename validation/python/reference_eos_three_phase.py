"""Independent reference for the three-phase flash of an equation of state (proposal 0030; src/equilibrium/flash.js,
tpEos, eosCore): vapour + two liquids, or two liquids, with Peng-Robinson or SRK, classical (k_ij) or with the MHV1 gE
mixing rule.

Shares no code with the engine (JavaScript); it shares the parameters (src/data) and the Python cubic of this folder:

  - the cubic: reference_eos.Cubic (classical van der Waals rule, k_ij = k + kb / T from src/data/kij.json), or
    reference_mhv1_m8.MHV1CubicN (MHV1 in the PSRK form, thermo's NRTL); ln phi from the numerical derivative of n A_res;
    every phase at the root of lower Gibbs energy at its composition (reference_mhv1_m8.lnphi_min_g);
  - the answer as the MINIMUM OF THE GIBBS ENERGY over the mole numbers of three phases, G/RT = sum_j sum_i n_ji
    (ln x_ji + ln phi_ji), by scipy's SLSQP (bounds 0 <= n <= z) from several starts (the feed's two-phase split from
    Michelsen's tangent plane, the tangent plane of its liquid, near-pure phases), then polished by solving the
    equal-fugacity equations with scipy.optimize.root; a phase below 1e-10 of the feed is dropped, and the two-phase and
    one-phase answers compete on G;
  - which phase is the vapour, by the rule the engine states (eosCore) but computed here: the lightest phase unless its
    phase identification parameter (Venkatarathnam and Oellrich 2011), from numerical derivatives of P(T, v) of this
    cubic, is above 1 AND T is below its Kay's-rule pseudo-critical temperature;
  - for the classical rule also the thermo library's FlashVLN (MIT; Michelsen's stability test and successive
    substitution for N phases), with PRMIX or SRKMIX on the same Tc, Pc, omega and k_ij;
  - a binary's three-phase point at given P (T unknown) by scipy.optimize.root on the equal fugacities of the three
    phases; the first bubble of a ternary's two liquids (P-VF = 0) by root on T, the two liquids and the vapour.

Cases: water + n-hexane + methane (PR and SRK, k_ij = 0: CHEPTA has no water + hydrocarbon k_ij; a code-path case),
CO2 + water at 298.15 K and 6590-7600 kPa (PR + MHV1 and PR with k_ij; King et al. 1992 measured), CHEPTA-Lab's CP3
feed at 300 K and 7000 kPa (PR + MHV1), the CO2 + water three-phase point at 6000 kPa (PR + MHV1), the water +
cyclohexane three-phase point at 101.325 kPa (PR + MHV1; measured heteroazeotrope 69.8 degC), and water + ethanol +
cyclohexane at 101.325 kPa (PR + MHV1): T-P flashes and the first bubble of Gomis et al. (2005)'s two liquids.

Writes validation/data/eos/three_phase_check.json with --write; test/eos-three-phase.test.js compares the engine.
Needs numpy, scipy and thermo (thermo 0.6.1 was used).

Usage: python validation/python/reference_eos_three_phase.py [--write]
"""
import json
import math
import os
import sys

import numpy as np
from scipy.optimize import minimize, root

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from reference_eos import Cubic, R, COMPS  # noqa: E402
from reference_mhv1_m8 import MHV1CubicN, lnphi_min_g, tangent_plane, split  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "validation", "data", "eos", "three_phase_check.json")
DROP = 1e-10


def mu(e, T, P, x):
    """ln x + ln phi at the lower-Gibbs root (the chemical potential over RT, up to the pure ideal-gas reference)."""
    x = np.asarray(x, dtype=float)
    lp, _ = lnphi_min_g(e, T, P, x)
    return np.log(np.maximum(x, 1e-300)) + lp


def gibbs(e, T, P, phases):
    """G/RT of phases [(beta, x)]."""
    return sum(b * float(np.dot(x, mu(e, T, P, x))) for b, x in phases if b > 0)


def minimize_three(e, T, P, z, start):
    """Gibbs minimum over three phases from start = [(beta, x)] * 3; returns [(beta, x)] polished, or None."""
    z = np.asarray(z, dtype=float)
    n = len(z)
    n0 = np.concatenate([start[0][0] * np.asarray(start[0][1]), start[1][0] * np.asarray(start[1][1])])
    n0 = np.minimum(np.maximum(n0, 1e-12), np.concatenate([z, z]) * (1 - 1e-9))

    def unpack(v):
        a, b = v[:n], v[n:]
        c = z - a - b
        return a, b, c

    def G(v):
        a, b, c = unpack(v)
        if np.any(c <= 0):
            return 1e3
        g = 0.0
        for m in (a, b, c):
            s = m.sum()
            g += float(np.dot(m, mu(e, T, P, m / s)))
        return g

    def jac(v):
        a, b, c = unpack(v)
        mc = mu(e, T, P, c / c.sum())
        return np.concatenate([mu(e, T, P, a / a.sum()) - mc, mu(e, T, P, b / b.sum()) - mc])

    cons = [{"type": "ineq", "fun": lambda v: z - v[:n] - v[n:] - 1e-14}]
    r = minimize(G, n0, jac=jac, method="SLSQP", bounds=[(1e-14, zi) for zi in z] * 2, constraints=cons,
                 options={"ftol": 1e-14, "maxiter": 2000})
    v = r.x
    a, b, c = unpack(v)
    out = [(m.sum(), m / m.sum()) for m in (a, b, c) if m.sum() > DROP and np.all(m >= 0)]
    return polish(e, T, P, z, out)


def polish(e, T, P, z, phases):
    """Equal fugacities of the phases given (two or three), mass balance kept: root on the mole numbers."""
    z = np.asarray(z, dtype=float)
    n = len(z)
    k = len(phases)
    if k == 1:
        return phases
    v0 = np.concatenate([b * x for b, x in phases[:-1]])

    def res(v):
        ms = [v[j * n:(j + 1) * n] for j in range(k - 1)]
        last = z - sum(ms)
        ms.append(last)
        if any(np.any(m <= 0) for m in ms):
            return np.full(n * (k - 1), 1e3)
        mus = [mu(e, T, P, m / m.sum()) for m in ms]
        return np.concatenate([mus[j] - mus[-1] for j in range(k - 1)])

    s = root(res, v0, method="hybr", options={"xtol": 1e-14})
    v = s.x
    ms = [v[j * n:(j + 1) * n] for j in range(k - 1)]
    ms.append(z - sum(ms))
    if not s.success or any(np.any(m <= 0) for m in ms) or np.max(np.abs(res(v))) > 1e-9:
        return phases
    return [(m.sum(), m / m.sum()) for m in ms]


def pressure(e, T, v, x):
    a, b = e.ab(T, x)
    return R * T / (v - b) - a / ((v + e.d1 * b) * (v + e.d2 * b))


def pip(e, T, P, x):
    """The phase identification parameter from numerical derivatives of this cubic's P(T, v)."""
    Z, _ = lnphi_min_g(e, T, P, x)[1], None
    v = Z * R * T / P
    hv, hT = 1e-6 * v, 1e-4 * T
    p = lambda TT, vv: pressure(e, TT, vv, x)
    dPdv = (p(T, v + hv) - p(T, v - hv)) / (2 * hv)
    d2Pdv2 = (p(T, v + hv) - 2 * p(T, v) + p(T, v - hv)) / hv ** 2
    dPdT = (p(T + hT, v) - p(T - hT, v)) / (2 * hT)
    d2PdTdv = (p(T + hT, v + hv) - p(T + hT, v - hv) - p(T - hT, v + hv) + p(T - hT, v - hv)) / (4 * hT * hv)
    return v * (d2PdTdv / dPdT - d2Pdv2 / dPdv), Z


def merged(phases):
    """Phases whose compositions agree (max |dx| < 1e-4) are one phase."""
    out = []
    for b, x in phases:
        for k, (b2, x2) in enumerate(out):
            if np.max(np.abs(np.asarray(x) - np.asarray(x2))) < 1e-4:
                out[k] = (b2 + b, (b2 * np.asarray(x2) + b * np.asarray(x)) / (b2 + b))
                break
        else:
            out.append((b, np.asarray(x)))
    return out


def named(e, T, P, phases):
    """Phases sorted lightest first, with the engine's names: at most one vapour (see the header)."""
    rows = []
    for b, x in merged(phases):
        p, Z = pip(e, T, P, x)
        rows.append({"fraction": float(b), "composition": [float(c) for c in x], "Z": float(Z), "pip": float(p),
                     "T_kay_K": float(np.dot(x, e.Tc))})
    rows.sort(key=lambda r: -r["Z"])
    top = rows[0]
    vap = None if (top["pip"] > 1 and T < top["T_kay_K"]) else top
    liq = [r for r in rows if r is not vap]
    for r in rows:
        r["type"] = "vapour" if r is vap else "liquid"
        r["name"] = "vapour" if r is vap else ("liquid" if len(liq) == 1 else f"liquid {liq.index(r) + 1}")
    return [r for r in rows if r is vap] + liq


def three_phase(e, T, P, z, extra_starts=()):
    """The Gibbs minimum among one, two and three phases; phases named."""
    z = np.asarray(z, dtype=float)
    cands = [[(1.0, z)]]
    tm, trial = tangent_plane(e, T, P, z)
    starts = list(extra_starts)
    if trial is not None:
        ph2, _ = split(e, T, P, z, trial)
        two = [(p["fraction"], np.array(p["composition"])) for p in ph2]
        cands.append(polish(e, T, P, z, two))
        heavy = min(two, key=lambda q: lnphi_min_g(e, T, P, q[1])[1])[1]
        tm2, trial2 = tangent_plane(e, T, P, heavy)
        if trial2 is not None:
            starts.append([(two[0][0] * 0.9, two[0][1]), (two[1][0] * 0.9, two[1][1]), (0.1, trial2)])
        for q in two:
            tm3, trial3 = tangent_plane(e, T, P, q[1])
            if trial3 is not None:
                starts.append([(two[0][0] * 0.9, two[0][1]), (two[1][0] * 0.9, two[1][1]), (0.1, trial3)])
    for s in starts:
        try:
            r = minimize_three(e, T, P, z, s)
        except (ValueError, FloatingPointError, np.linalg.LinAlgError):
            continue
        if r:
            cands.append(r)
    best = min(cands, key=lambda ph: gibbs(e, T, P, ph))
    best = polish(e, T, P, z, merged(best))
    return named(e, T, P, best), gibbs(e, T, P, best), float(tm)


def thermo_vln(model, ids, kij, T, P, z):
    """The thermo library's FlashVLN on the same constants (classical rule)."""
    from thermo import ChemicalConstantsPackage, PropertyCorrelationsPackage, HeatCapacityGas, CEOSGas, CEOSLiquid, PRMIX, SRKMIX, FlashVLN
    Tcs = [COMPS[i]["Tc_K"] for i in ids]
    Pcs = [COMPS[i]["Pc_Pa"] for i in ids]
    ws = [COMPS[i]["omega"] for i in ids]
    consts = ChemicalConstantsPackage(Tcs=Tcs, Pcs=Pcs, omegas=ws, MWs=[18.0] * len(ids), CASs=[f"0-0-{k}" for k in range(len(ids))])
    corr = PropertyCorrelationsPackage(consts, HeatCapacityGases=[HeatCapacityGas(poly_fit=(50.0, 1000.0, [0.0] * 8 + [30.0])) for _ in ids])
    kw = dict(Tcs=Tcs, Pcs=Pcs, omegas=ws, kijs=[list(map(float, r)) for r in kij])
    E = PRMIX if model == "PR" else SRKMIX
    gas, liq = CEOSGas(E, kw, HeatCapacityGases=corr.HeatCapacityGases), CEOSLiquid(E, kw, HeatCapacityGases=corr.HeatCapacityGases)
    f = FlashVLN(consts, corr, liquids=[liq, liq], gas=gas)
    r = f.flash(T=T, P=P, zs=list(z))
    return [{"fraction": float(b), "composition": [float(c) for c in ph.zs]} for b, ph in zip(r.betas, r.phases)]


def mu_root(e, T, P, x, root):
    """ln x + ln phi at the given root ("liquid": the smallest, "vapour": the largest)."""
    x = np.asarray(x, dtype=float)
    return np.log(x) + np.array(e.lnphi(T, P, x, root))


def binary_three_point(e, P, guess):
    """T3 at given P and the three phases of a binary: T, x1, x2, y (mole fractions of component 0). The two liquids at
    the cubic's liquid root and the vapour at its vapour root: near a pure component's saturation a liquid and its
    vapour can have nearly the same composition, which the root of lower Gibbs energy cannot tell apart."""
    def res(u):
        T, a, b, c = u
        if not (0 < a < 1 and 0 < b < 1 and 0 < c < 1):
            return [1e3] * 4
        m = [mu_root(e, T, P, np.array([q, 1 - q]), r) for q, r in ((a, "liquid"), (b, "liquid"), (c, "vapour"))]
        return [m[0][0] - m[2][0], m[0][1] - m[2][1], m[1][0] - m[2][0], m[1][1] - m[2][1]]
    s = root(res, guess, method="hybr", options={"xtol": 1e-13})
    if not s.success or max(abs(v) for v in res(s.x)) > 1e-9 or min(abs(s.x[3] - s.x[1]), abs(s.x[3] - s.x[2])) < 1e-8:
        raise RuntimeError(f"three-phase point did not converge (or is trivial): {s.message}")
    return [float(v) for v in s.x]


def incipient_vapour(e, T, P, x):
    """sum_i y_i of the incipient vapour of liquid x (successive substitution y_i = x_i phi_i^L(x) / phi_i^V(y)), and y."""
    x = np.asarray(x, dtype=float)
    lpl = np.array(e.lnphi(T, P, x, "liquid"))
    y = x * np.exp(lpl - np.array(e.lnphi(T, P, x, "vapour")))
    for _ in range(500):
        yn = x * np.exp(lpl - np.array(e.lnphi(T, P, y / y.sum(), "vapour")))
        if np.max(np.abs(np.log(yn / y))) < 1e-12:
            y = yn
            break
        y = yn
    return y.sum(), y / y.sum()


def first_bubble(e, P, z, T_lo, T_hi, two):
    """The first bubble of a feed of two liquids (VF = 0): Brent on T of ln sum y = 0, the incipient vapour of the
    two liquids at T (polished from the last split). Returns T, the two liquids (lighter first) and the vapour."""
    from scipy.optimize import brentq
    state = {"two": two}

    def liquids(T):
        r = polish(e, T, P, z, state["two"])
        if len(r) != 2:
            raise RuntimeError("one liquid")
        state["two"] = r
        return r

    def f(T):
        L = liquids(T)
        return math.log(incipient_vapour(e, T, P, L[0][1])[0])
    # one kelvin at a time until it boils, each split started from the one below: over the whole range at once the split could jump to another branch (decision 2027-01-01-01)
    lo, below = T_lo, liquids(T_lo)
    while f(lo + 1) < 0:
        lo, below = lo + 1, state["two"]
        if lo > T_hi:
            raise RuntimeError("no bubble")

    def g(T):
        state["two"] = below
        return f(T)
    T = brentq(g, lo, lo + 1, xtol=1e-11)
    if abs(g(T)) > 1e-8:
        raise RuntimeError("a jump, not a bubble point")
    L = sorted(liquids(T), key=lambda q: -lnphi_min_g(e, T, P, q[1])[1])
    y = incipient_vapour(e, T, P, L[0][1])[1]
    return {"T_K": float(T), "liquids": [{"fraction": float(b), "composition": x.tolist()} for b, x in L], "y": y.tolist()}


def show(case, rows):
    print(case)
    for r in rows:
        print(f"   {r['name']:9s} {r['fraction']:.8f}  pip {r['pip']:7.3f}  Tkay {r['T_kay_K']:6.1f}  {np.round(r['composition'], 6)}")


def main():
    out = []
    # 1. water + n-hexane + methane, k_ij = 0 (no water + hydrocarbon k_ij in CHEPTA): a code-path case
    ids = ["water", "n-hexane", "methane"]
    for model in ("PR", "SRK"):
        e = Cubic(model, ids)
        e.k, e.kb = np.zeros((3, 3)), np.zeros((3, 3))
        for T, P_kPa, z in ((350.0, 2000.0, [0.5, 0.3, 0.2]), (310.0, 5000.0, [0.4, 0.2, 0.4])):
            rows, G, tm = three_phase(e, T, P_kPa * 1e3, z)
            tv = thermo_vln(model, ids, np.zeros((3, 3)), T, P_kPa * 1e3, z)
            show(f"{model} k_ij = 0, water + n-hexane + methane, {T} K, {P_kPa} kPa (G/RT {G:.8f}); thermo FlashVLN:", rows)
            print("   thermo:", [(round(p["fraction"], 8), np.round(p["composition"], 6).tolist()) for p in tv])
            out.append({"case": "water + n-hexane + methane", "model": model, "mixing": None, "kij_zero": True, "ids": ids, "z": z,
                        "T_K": T, "P_kPa": P_kPa, "phases": rows, "G_RT": G, "tm_feed": tm, "thermo_FlashVLN": tv})
    # 2. CO2 + water at 298.15 K (King et al. 1992's pressures): PR + MHV1 and PR with k_ij (a + b / T)
    ids2 = ["carbon-dioxide", "water"]
    for mixing in ("MHV1", None):
        e = MHV1CubicN("PR", ids2) if mixing else Cubic("PR", ids2)
        for P_kPa in (6590.0, 7090.0, 7600.0):
            z = [0.5, 0.5]
            rows, G, tm = three_phase(e, 298.15, P_kPa * 1e3, z)
            show(f"PR{' + MHV1' if mixing else ' k_ij'}, CO2 + water, 298.15 K, {P_kPa} kPa", rows)
            out.append({"case": "CO2 + water", "model": "PR", "mixing": mixing, "ids": ids2, "z": z, "T_K": 298.15, "P_kPa": P_kPa,
                        "phases": rows, "G_RT": G, "tm_feed": tm})
    # 3. CHEPTA-Lab's CP3 feed (as validation/python/reference_mhv1_m8.py), PR + MHV1: two liquids and no vapour
    ids3 = ["carbon-dioxide", "hydrogen", "carbon-monoxide", "methanol", "water", "nitrogen"]
    flows = [98.19458298, 0.16241503, 0.00894522, 1.16639911, 0.4390136, 0.02864406]
    z3 = (np.array(flows) / sum(flows)).tolist()
    e3 = MHV1CubicN("PR", ids3)
    rows, G, tm = three_phase(e3, 300.0, 7000e3, z3)
    show("PR + MHV1, CHEPTA-Lab CP3, 300 K, 7000 kPa", rows)
    out.append({"case": "CHEPTA-Lab CP3", "model": "PR", "mixing": "MHV1", "ids": ids3, "z": z3, "T_K": 300.0, "P_kPa": 7000.0,
                "phases": rows, "G_RT": G, "tm_feed": tm})
    # 4. the CO2 + water three-phase point at 6000 kPa, PR + MHV1
    e4 = MHV1CubicN("PR", ids2)
    T3, a, b, c = binary_three_point(e4, 6000e3, [295.2, 0.9976, 0.026, 0.9991])
    print(f"PR + MHV1, CO2 + water three-phase point at 6000 kPa: {T3:.6f} K; x_CO2 {a:.6f} {b:.6f} {c:.6f}")
    pts = [{"x_0": v, **dict(zip(("pip", "Z"), pip(e4, T3, 6000e3, np.array([v, 1 - v]))))} for v in (a, b, c)]
    out.append({"case": "CO2 + water three-phase point", "model": "PR", "mixing": "MHV1", "ids": ids2, "P_kPa": 6000.0, "T_K": T3,
                "x_0": [a, b, c], "phases_pip": pts})
    # 5. water + cyclohexane three-phase point at 101.325 kPa, PR + MHV1 (measured heteroazeotrope 69.8 degC)
    ids5 = ["water", "cyclohexane"]
    e5 = MHV1CubicN("PR", ids5)
    T5, a, b, c = binary_three_point(e5, 101325.0, [343.0, 0.9995, 0.0005, 0.3])
    print(f"PR + MHV1, water + cyclohexane three-phase point at 101.325 kPa: {T5:.6f} K ({T5 - 273.15:.3f} degC); x_water {a:.6g} {b:.6g} {c:.6f}")
    out.append({"case": "water + cyclohexane three-phase point", "model": "PR", "mixing": "MHV1", "ids": ids5, "P_kPa": 101.325, "T_K": T5,
                "x_0": [a, b, c], "measured_T_K": 69.8 + 273.15})
    # 6. water + ethanol + cyclohexane at 101.325 kPa, PR + MHV1: Gomis et al. (2005)'s tie lines
    gomis = json.load(open(os.path.join(ROOT, "validation", "data", "lle", "water_ethanol_cyclohexane_vlle_gomis2005.json")))
    ids6 = ["water", "ethanol", "cyclohexane"]
    e6 = MHV1CubicN("PR", ids6)
    lines = []
    for row in gomis["rows"]:
        Tm, e1, e2, ev, w1, w2, wv = row[:7]
        L1 = np.array([w1, e1, 1 - w1 - e1])
        L2 = np.array([w2, e2, 1 - w2 - e2])
        zf = (0.5 * (L1 + L2)).tolist()
        lines.append({"measured_T_K": Tm, "z": zf})
    # T-P flashes of the first line's feed at 330, 336 and 340 K (two liquids; vapour + two liquids or vapour + liquid)
    for T in (330.0, 336.0, 340.0):
        rows, G, tm = three_phase(e6, T, 101325.0, lines[0]["z"])
        show(f"PR + MHV1, water + ethanol + cyclohexane, {T} K, 101.325 kPa (Gomis line 1 feed)", rows)
        out.append({"case": "water + ethanol + cyclohexane", "model": "PR", "mixing": "MHV1", "ids": ids6, "z": lines[0]["z"], "T_K": T,
                    "P_kPa": 101.325, "phases": rows, "G_RT": G, "tm_feed": tm})
    # the first bubble (VF = 0) of each line's feed: two liquids well below, their incipient vapour, Brent on T
    # each answer checked: both liquids clearly apart from the feed (max |x - z| > 0.2) and below the feed's Gibbs
    # energy as one liquid (a split polished from a start far away can drift onto a near-trivial branch, found for
    # line 6); else the next start temperature
    for k, ln in enumerate(lines):
        fb = None
        for dT in (8, 4, 2, 6, 10):
            T0 = ln["measured_T_K"] - dT
            rows, _, _ = three_phase(e6, T0, 101325.0, ln["z"])
            liq = [(r["fraction"], np.array(r["composition"])) for r in rows if r["type"] == "liquid"]
            if len(liq) != 2 or any(r["type"] == "vapour" for r in rows):
                continue
            try:
                cand = first_bubble(e6, 101325.0, ln["z"], T0, ln["measured_T_K"] + 15, liq)
            except (RuntimeError, ValueError):
                continue
            zz = np.array(ln["z"])
            Lc = [(q["fraction"], np.array(q["composition"])) for q in cand["liquids"]]
            apart = all(np.max(np.abs(x - zz)) > 0.2 for _, x in Lc)
            lower = gibbs(e6, cand["T_K"], 101325.0, Lc) < gibbs(e6, cand["T_K"], 101325.0, [(1.0, zz)]) - 1e-6
            if apart and lower and T0 + 1e-6 < cand["T_K"]:
                fb = cand
                break
            print(f"   line {k + 1}: the first bubble from {T0} K ({cand['T_K']:.4f} K) rests on a split near the feed; next start")
        if fb is None:
            print(f"   line {k + 1}: no checked first bubble")
            continue
        print(f"   line {k + 1}: first bubble {fb['T_K']:.4f} K (measured {ln['measured_T_K']} K)")
        out.append({"case": "Gomis 2005 first bubble", "model": "PR", "mixing": "MHV1", "ids": ids6, "line": k + 1, "z": ln["z"],
                    "P_kPa": 101.325, "measured_T_K": ln["measured_T_K"], **fb})
    if "--write" in sys.argv:
        with open(OUT, "w") as f:
            json.dump({"_about": "Reference values for the three-phase flash of an equation of state (proposal 0030), from "
                       "validation/python/reference_eos_three_phase.py: the Gibbs minimum over three phases with CHEPTA's Python "
                       "cubic (classical or MHV1 with thermo's NRTL), polished on the equal fugacities, the phases named by the "
                       "PIP and Kay's rule; thermo's FlashVLN for the classical rule; binary three-phase points and first bubbles "
                       "by root. test/eos-three-phase.test.js compares the engine.", "points": out}, f, indent=1)
            f.write("\n")
        print("wrote", os.path.relpath(OUT, ROOT))


if __name__ == "__main__":
    main()
