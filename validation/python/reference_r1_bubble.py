"""Independent check of CHEPTA-Lab's R1 (decision 2026-12-09-03): the bubble temperature of ethylene oxide at 3534 kPa,
with diethylene and triethylene glycol listed at zero flow.

    python validation/python/reference_r1_bubble.py

A liquid that holds only ethylene oxide boils where its vapour pressure equals the pressure, whatever else is listed at
zero flow. Two calculations that share no code with src/:
  1. CHEPTA's own vapour-pressure record of ethylene oxide (src/data/components.json, DIPPR 101) solved with scipy's
     brentq: the number CHEPTA must give;
  2. CoolProp's reference equation of state for ethylene oxide (Thol et al. 2015), the source that record was fitted to:
     how far the record's answer is from the reference.
Also the critical pressures of the glycols in components.json (ChemSep 8.3): triethylene glycol's is below 3534 kPa, so
it has no boiling point at that pressure.
"""
import json
from pathlib import Path

import numpy as np
from scipy.optimize import brentq

ROOT = Path(__file__).resolve().parents[2]
C = json.loads((ROOT / "src" / "data" / "components.json").read_text())["components"]
P_KPA = 3534.0


def psat_kpa(c, T):
    v = c["vapourPressure"]
    return np.exp(v["A"] + v["B"] / T + v["C"] * np.log(T) + v["D"] * T ** v["E"]) / 1000


def main():
    eo = C["ethylene-oxide"]
    t_record = brentq(lambda T: psat_kpa(eo, T) - P_KPA, 250.0, eo["Tc_K"], xtol=1e-12)
    print(f"ethylene oxide, record: T_sat({P_KPA} kPa) = {t_record:.6f} K")
    try:
        import CoolProp
        import CoolProp.CoolProp as CP
        t_ref = CP.PropsSI("T", "P", P_KPA * 1e3, "Q", 0, "EthyleneOxide")
        print(f"ethylene oxide, CoolProp {CoolProp.__version__}: T_sat = {t_ref:.6f} K (record - reference {t_record - t_ref:+.4f} K)")
    except ImportError:
        print("CoolProp not installed: reference comparison skipped")
    for g in ("diethylene-glycol", "triethylene-glycol"):
        print(f"{g}: Pc = {C[g]['Pc_Pa'] / 1e3:.0f} kPa, Tc = {C[g]['Tc_K']} K, "
              f"{'above' if P_KPA > C[g]['Pc_Pa'] / 1e3 else 'below'} the critical pressure at {P_KPA} kPa")


if __name__ == "__main__":
    main()
