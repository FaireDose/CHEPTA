"""
Independent reference for CHEPTA-Lab's finding T3-1 (decision 2026-12-09-09): the bubble temperature at 250 kPa of a
toluene liquid holding traces of hydrogen and methane, on SRK and Peng-Robinson. Writes
validation/fixtures/bubble-light-gases.json, which test/bubble-light-gases.test.js compares with the engine.

    python validation/python/reference_bubble_light_gases.py

It shares no code with the JavaScript engine:
  - fugacity coefficients from the open thermo library (Caleb Bell, MIT): thermo.eos_mix.SRKMIX and PRMIX, with the
    critical constants and acentric factors of src/data/components.json and the k_ij of src/data/kij.json (read by
    reference_eos.kmatrix: k_ij = a + b / T evaluated at each state's T, 0 where CHEPTA has no pair; Lab's cases with SRK
    hydrogen + toluene given as ChemSep's 0.39, as Lab ran them on 0.6.4: LAB_0_6_4 below);
  - a spot check of the same states with reference_eos.Cubic (numpy roots of the cubic, ln phi from a numerical
    derivative of the residual Helmholtz energy), written separately from both;
  - the bubble pressure at fixed T: Brent's method on ln P for f = ln sum_i K_i x_i, with the incipient vapour
    converged by successive substitution from Wilson's K-values at each P; scanned upward from 10 kPa, the first sign
    change (+ to -) is the bubble pressure;
  - the least bubble pressure over T: scipy's bounded scalar minimisation of that bubble pressure;
  - the bubble temperatures at 250 kPa: the sign changes of f(T) at 250 kPa on a 1 K grid from 150 K to 600 K, each
    finished by Brent's method. With dissolved gases f(T) can change sign twice (the bubble pressure has a minimum): the
    upper root is the one a liquid reaches on heating, the one CHEPTA's bubble temperature returns (see the test);
  - thermo's own VL flash (thermo.flash.FlashVL at P and VF = 0) as a third view, recorded with its outcome: where no
    bubble point exists it either fails or returns the feed's dew point (its vapour is the feed), noted in the file.
The toluene sanity check: toluene's boiling point at 250 kPa from its DIPPR 101 vapour-pressure record of
src/data/components.json (reference_model.psat_kpa), and from pure toluene on each equation of state.

Cases: Lab's request (H2 0.03 + CH4 0.559 + toluene 140.9 kmol/h at 250 kPa, VF 0) and its six controls; and the
request specified by temperature and vapour fraction instead (the maintainer, 2026-12-09, "make it boil"): its bubble
pressure (VF 0) and dew pressure (VF 1) at 278.95, 300 and 350 K, by Brent's method on ln P (the dew pressure with
the incipient liquid converged by successive substitution), and thermo's FlashVL at T and VF 0, 0.5 and 1.
"""
import json
import math
import sys
import warnings
from pathlib import Path

import numpy as np
from scipy.optimize import brentq, minimize_scalar

warnings.filterwarnings("ignore")
sys.path.insert(0, str(Path(__file__).resolve().parent))
from reference_eos import COMPS, Cubic, k_of_T, kmatrix  # noqa: E402
from reference_model import COMPONENTS, psat_kpa  # noqa: E402
import thermo  # noqa: E402
from thermo import PRMIX, SRKMIX  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "validation" / "fixtures" / "bubble-light-gases.json"
P_KPA = 250.0

CASES = [
    # name, flows in kmol/h (Lab's table, decision 2026-12-09-09), Lab's outcome on 0.6.4
    ("request", {"hydrogen": 0.03, "methane": 0.559, "toluene": 140.9}, "fails"),
    ("H2 0.03 + toluene", {"hydrogen": 0.03, "toluene": 140.9}, "ok"),
    ("CH4 0.559 + toluene", {"methane": 0.559, "toluene": 140.9}, "ok"),
    ("H2 0.03 + benzene 1 + toluene", {"hydrogen": 0.03, "benzene": 1, "toluene": 140.9}, "ok"),
    ("H2 0.003 + CH4 0.559 + toluene", {"hydrogen": 0.003, "methane": 0.559, "toluene": 140.9}, "ok"),
    ("H2 0.3 + CH4 0.559 + toluene", {"hydrogen": 0.3, "methane": 0.559, "toluene": 140.9}, "fails"),
    ("H2 0.03 + CH4 0.559 + benzene 1 + toluene", {"hydrogen": 0.03, "methane": 0.559, "benzene": 1, "toluene": 140.9}, "fails"),
]
# Lab's case for its benzene control has no benzene flow given (only "H2 0.03 + benzene + toluene"); 1 kmol/h as in the
# last row. Named in the decision file.


# The k_ij of Lab's request and controls as Lab ran them on 0.6.4 (lab_0_6_4): SRK hydrogen + toluene was ChemSep's 0.39 until
# 2026-12-11, when the k_ij = a + b / T fitted for finding T3-2 replaced it (docs/decisions/2026-12-09-13-hydrogen-aromatics-kij.md).
# (PR's was #13's 0.3989). These cases give them explicitly (the engine: user_data pairs), so the refusal they test stays the one Lab met;
# REQUEST_NOW below is the request with CHEPTA's sets as they are.
LAB_0_6_4 = {"SRK": {("hydrogen", "toluene"): 0.39}, "PR": {("hydrogen", "toluene"): 0.3989}}   # PR: the fit of #13


def kij_at(model, ids, T, override=None):
    """The k_ij matrix at T: CHEPTA's (k_ij = a + b / T where a set has b, held outside its data range after a smooth
    join over 10 K, reference_eos.k_parts), with constant overrides {(i, j): k}."""
    k0, kb, rng = kmatrix(model, ids, with_range=True)
    k = k_of_T(k0, kb, rng, T)[0]
    for (a, b), v in (override or {}).items():
        if a in ids and b in ids:
            i, j = ids.index(a), ids.index(b)
            k[i, j] = k[j, i] = v
    return k


def k_depends_on_T(model, ids, override=None):
    _, kb = kmatrix(model, ids, with_b=True)
    for (a, b) in (override or {}):
        if a in ids and b in ids:
            kb[ids.index(a), ids.index(b)] = kb[ids.index(b), ids.index(a)] = 0
    return bool(np.any(kb != 0))


class Model:
    def __init__(self, model, ids, override=None):
        self.model, self.ids, self.override = model, ids, override
        self.cls = SRKMIX if model == "SRK" else PRMIX
        self.Tc = [COMPS[i]["Tc_K"] for i in ids]
        self.Pc = [COMPS[i]["Pc_Pa"] for i in ids]
        self.w = [COMPS[i]["omega"] for i in ids]

    def lnphi(self, T, P_kPa, x, phase):
        k = kij_at(self.model, self.ids, T, self.override).tolist()
        e = self.cls(Tcs=self.Tc, Pcs=self.Pc, omegas=self.w, kijs=k, zs=list(x), T=T, P=P_kPa * 1000)
        if phase == "liquid":
            return np.array(e.lnphis_l if hasattr(e, "lnphis_l") else e.lnphis_g)
        return np.array(e.lnphis_g if hasattr(e, "lnphis_g") else e.lnphis_l)

    def f(self, T, P_kPa, z, y_out=None):
        """ln sum K x, with the incipient vapour converged by successive substitution from Wilson's K-values."""
        Tc, Pc, w = map(np.array, (self.Tc, self.Pc, self.w))
        K = Pc / 1000 / P_kPa * np.exp(5.37 * (1 + w) * (1 - Tc / T))
        y = K * z / np.sum(K * z)
        lnL = self.lnphi(T, P_kPa, z, "liquid")
        S = 1.0
        for _ in range(2000):
            t = np.exp(lnL - self.lnphi(T, P_kPa, y, "vapour")) * z
            S = t.sum()
            yn = t / S
            if np.max(np.abs(yn - y)) < 1e-14:
                y = yn
                break
            y = yn
        if np.max(np.abs(lnL - self.lnphi(T, P_kPa, y, "vapour"))) < 1e-6:
            return float("nan")   # trivial solution
        if y_out is not None:
            y_out[:] = y
        return math.log(S)

    def f_dew(self, T, P_kPa, z):
        """ln sum y/K, with the incipient liquid converged by successive substitution from Wilson's K-values."""
        Tc, Pc, w = map(np.array, (self.Tc, self.Pc, self.w))
        K = Pc / 1000 / P_kPa * np.exp(5.37 * (1 + w) * (1 - Tc / T))
        x = (z / K) / np.sum(z / K)
        lnV = self.lnphi(T, P_kPa, z, "vapour")
        S = 1.0
        for _ in range(2000):
            t = z / np.exp(self.lnphi(T, P_kPa, x, "liquid") - lnV)
            S = t.sum()
            xn = t / S
            if np.max(np.abs(xn - x)) < 1e-14:
                x = xn
                break
            x = xn
        return math.log(S)

    def dew_P(self, T, z):
        g = lambda lp: self.f_dew(T, math.exp(lp), z)
        grid = np.linspace(math.log(0.01), math.log(5000), 160)
        a, fa = grid[0], g(grid[0])
        for b in grid[1:]:
            fb = g(b)
            if fa < 0 and fb > 0:
                return math.exp(brentq(g, a, b, xtol=1e-13))
            a, fa = b, fb
        raise ValueError(f"no dew pressure at {T} K")

    def bubble_P(self, T, z):
        g = lambda lp: self.f(T, math.exp(lp), z)
        grid = np.linspace(math.log(10), math.log(5000), 120)
        a, fa = grid[0], g(grid[0])
        for b in grid[1:]:
            fb = g(b)
            if fa > 0 and fb < 0:
                return math.exp(brentq(g, a, b, xtol=1e-13))
            a, fa = b, fb
        raise ValueError(f"no bubble pressure at {T} K")

    def bubble_T_roots(self, z, P_kPa):
        Ts = np.arange(150.0, 600.0, 1.0)
        fs = [self.f(T, P_kPa, z) for T in Ts]
        roots = []
        for k in range(len(Ts) - 1):
            if np.isfinite(fs[k]) and np.isfinite(fs[k + 1]) and np.sign(fs[k]) != np.sign(fs[k + 1]):
                roots.append(brentq(lambda T: self.f(T, P_kPa, z), Ts[k], Ts[k + 1], xtol=1e-10))
        return roots, min(v for v in fs if np.isfinite(v))


def flash_vf0(model, ids, z, P_kPa, override=None):
    if k_depends_on_T(model, ids, override):
        # thermo's flash takes a constant k_ij; at a given P the temperature is the unknown, so k_ij(T) cannot be passed
        return {"skipped": "a k_ij = a + b / T in this mixture; thermo's flash at P takes a constant k_ij"}
    from thermo import CEOSGas, CEOSLiquid, ChemicalConstantsPackage, FlashVL, HeatCapacityGas
    cls = SRKMIX if model == "SRK" else PRMIX
    consts = ChemicalConstantsPackage(Tcs=[COMPS[i]["Tc_K"] for i in ids], Pcs=[COMPS[i]["Pc_Pa"] for i in ids],
                                      omegas=[COMPS[i]["omega"] for i in ids], MWs=[COMPS[i]["MW"] for i in ids],
                                      CASs=[COMPS[i]["cas"] for i in ids])
    cps = [HeatCapacityGas(poly_fit=(50.0, 1500.0, [0, 0, 0, 0, 0, 0, 0, 0, 35.0])) for _ in ids]
    kw = dict(Tcs=consts.Tcs, Pcs=consts.Pcs, omegas=consts.omegas, kijs=kij_at(model, ids, 300.0, override).tolist())   # constant here
    fl = FlashVL(consts, None, liquid=CEOSLiquid(cls, kw, HeatCapacityGases=cps), gas=CEOSGas(cls, kw, HeatCapacityGases=cps))
    try:
        r = fl.flash(P=P_kPa * 1000, VF=0, zs=list(z))
        out = {"T_K": float(r.T)}
        # a result whose vapour is the feed itself is the dew point, not the bubble point (seen for H2 0.3 on SRK)
        if r.gas is not None and max(abs(a - b) for a, b in zip(r.gas.zs, z)) < 1e-9:
            out["note"] = "the flash's vapour has the feed's composition: this is the feed's dew point, not a bubble point"
        return out
    except Exception as e:  # noqa: BLE001 - its outcome is what is recorded
        return {"error": f"{type(e).__name__}: {str(e)[:200]}"}


def thermo_TVF(model, ids, z, T, VF):
    """The pressure (kPa) of thermo's VL flash at T and VF, or its error."""
    from thermo import CEOSGas, CEOSLiquid, ChemicalConstantsPackage, FlashVL, HeatCapacityGas
    cls = SRKMIX if model == "SRK" else PRMIX
    consts = ChemicalConstantsPackage(Tcs=[COMPS[i]["Tc_K"] for i in ids], Pcs=[COMPS[i]["Pc_Pa"] for i in ids],
                                      omegas=[COMPS[i]["omega"] for i in ids], MWs=[COMPS[i]["MW"] for i in ids],
                                      CASs=[COMPS[i]["cas"] for i in ids])
    cps = [HeatCapacityGas(poly_fit=(50.0, 1500.0, [0, 0, 0, 0, 0, 0, 0, 0, 35.0])) for _ in ids]
    kw = dict(Tcs=consts.Tcs, Pcs=consts.Pcs, omegas=consts.omegas, kijs=kij_at(model, ids, T).tolist())   # k_ij(T) at the given T
    fl = FlashVL(consts, None, liquid=CEOSLiquid(cls, kw, HeatCapacityGases=cps), gas=CEOSGas(cls, kw, HeatCapacityGases=cps))
    try:
        return float(fl.flash(T=T, VF=VF, zs=list(z)).P) / 1000
    except Exception as e:  # noqa: BLE001 - its outcome is what is recorded
        return f"{type(e).__name__}: {str(e)[:200]}"


def toluene_sanity():
    c = COMPONENTS["toluene"]
    T_rec = brentq(lambda T: psat_kpa(c, T) - P_KPA, 300, 500, xtol=1e-10)
    out = {"record_T_K": T_rec, "record": "DIPPR 101 vapourPressure of src/data/components.json",
           "record_range_K": [c["vapourPressure"]["Tmin_K"], c["vapourPressure"]["Tmax_K"]]}
    for model in ("SRK", "PR"):
        cls = SRKMIX if model == "SRK" else PRMIX
        e = lambda T: cls(Tcs=[c["Tc_K"]], Pcs=[c["Pc_Pa"]], omegas=[c["omega"]], kijs=[[0]], zs=[1], T=T, P=1e5)
        T_eos = brentq(lambda T: e(T).Psat(T) / 1000 - P_KPA, 300, 550, xtol=1e-10)
        out[f"{model}_T_K"] = T_eos
    return out


def main():
    cases = []
    for model in ("SRK", "PR"):
        for name, flows, lab in CASES:
            ids = list(flows)
            z = np.array([flows[i] for i in ids], dtype=float)
            z /= z.sum()
            m = Model(model, ids, LAB_0_6_4[model])
            roots, fmin = m.bubble_T_roots(z, P_KPA)
            r = minimize_scalar(lambda T: m.bubble_P(T, z), bounds=(180, 450), method="bounded", options={"xatol": 1e-5})
            case = {"model": model, "name": name, "flows_kmol_h": flows, "lab_0_6_4": lab, "P_kPa": P_KPA,
                    "z": list(z), "bubble_T_roots_K": roots, "bubble_T_K": max(roots) if roots else None,
                    "min_ln_sum_Kx_150_600K": fmin,
                    "min_bubble_P_kPa": float(r.fun), "min_bubble_P_at_K": float(r.x),
                    "min_at_bound": bool(r.x < 180.5 or r.x > 449.5),
                    "thermo_flash_VF0": flash_vf0(model, ids, z, P_KPA, LAB_0_6_4[model]),
                    "kij_given": {"+".join(k): v for k, v in LAB_0_6_4[model].items()}}
            cases.append(case)
            print(f"{model:3s} {name:42s} roots {['%.4f' % t for t in roots]}  min Pbub {r.fun:.4f} kPa at {r.x:.2f} K"
                  f"  thermo flash {case['thermo_flash_VF0']}")
    # spot check: the request's bubble pressure near its minimum, with reference_eos.Cubic (Pa inside it)
    z = np.array([0.03, 0.559, 140.9]); z /= z.sum()
    ids = ["hydrogen", "methane", "toluene"]
    spot = []
    for model in ("SRK", "PR"):
        T = next(c["min_bubble_P_at_K"] for c in cases if c["model"] == model and c["name"] == "request")
        cub, m = Cubic(model, ids), Model(model, ids, LAB_0_6_4[model])
        for (a, b), v in LAB_0_6_4[model].items():
            i, j = ids.index(a), ids.index(b)
            cub.k[i, j] = cub.k[j, i] = v
            cub.kb[i, j] = cub.kb[j, i] = 0
        P = m.bubble_P(T, z)
        a = np.array(cub.lnphi(T, P * 1000, z, "liquid"))
        b = np.array(m.lnphi(T, P, z, "liquid"))
        spot.append({"model": model, "T_K": T, "P_kPa": P, "max_abs_diff_lnphi_liquid": float(np.max(np.abs(a - b)))})
        print("spot", spot[-1])
    # the request with CHEPTA's sets as they are (SRK hydrogen + toluene 1.4081 - 300.46 / T since 2026-12-11): it has a bubble
    # point at 250 kPa on SRK too
    now = []
    for model in ("SRK", "PR"):
        m = Model(model, ids)
        roots, _ = m.bubble_T_roots(z, P_KPA)
        now.append({"model": model, "bubble_T_roots_K": roots, "bubble_T_K": max(roots) if roots else None,
                    "bubble_P_at_278_95_K_kPa": m.bubble_P(278.95, z)})
        print("now", now[-1])
    # "make it boil" (the maintainer, 2026-12-09): the request specified by T and VF instead of P. VF 0 is the bubble
    # pressure, VF 1 the dew pressure, at each T; thermo's FlashVL at (T, VF) as a cross-check, VF 0.5 from it alone
    tvf = []
    m = Model("SRK", ids)
    for T in (278.95, 300.0, 350.0):
        row = {"T_K": T, "bubble_P_kPa": m.bubble_P(T, z), "dew_P_kPa": m.dew_P(T, z)}
        row["thermo_flash_kPa"] = {str(VF): thermo_TVF("SRK", ids, z, T, VF) for VF in (0, 0.5, 1)}
        tvf.append(row)
        print("T+VF", row)
    tol = toluene_sanity()
    print("toluene at 250 kPa", tol)
    OUT.write_text(json.dumps({
        "about": "validation/python/reference_bubble_light_gases.py (decisions 2026-12-09-09 and 2026-12-09-13): bubble temperatures at "
                 "250 kPa and least bubble pressures of toluene liquids with dissolved H2 and CH4, SRK and PR with "
                 "CHEPTA's k_ij (k_ij = a + b / T evaluated at T); the cases with SRK hydrogen + toluene given as ChemSep's 0.39, "
                 "as Lab ran them on 0.6.4 (kij_given); request_now with CHEPTA's sets as they are.",
        "thermo_version": thermo.__version__,
        "kij": {model: dict(zip(("ids", "a", "b_K"), (["hydrogen", "methane", "benzene", "toluene"],
                        *[m.tolist() for m in kmatrix(model, ["hydrogen", "methane", "benzene", "toluene"], with_b=True)]))) for model in ("SRK", "PR")},
        "cases": cases, "cubic_spot_check": spot, "request_now": now, "request_T_VF": tvf, "toluene_250kPa": tol,
    }, indent=1) + "\n")
    print("wrote", OUT.relative_to(ROOT))


if __name__ == "__main__":
    main()
