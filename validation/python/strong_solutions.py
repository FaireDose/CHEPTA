"""Strong acids and caustic as feeds (decision 2026-12-30-13): makes src/data/strong-solutions.json from the measured values of
validation/data/electrolytes/strong_solutions.json, and compares the tables with measured values that they do not use.

    python validation/python/strong_solutions.py            # the comparisons
    python validation/python/strong_solutions.py --write    # and the data file

One row per strength, % by mass: L and C, the apparent heat content (J/mol) and heat capacity (J/(mol K)) of the acid or base at 25 degC, and S, the
change of C with temperature. Enthalpy of n mol of water with 1 mol of it:  n H_water(T) + H0 + L + C (T - T0) + S (T - T0)^2 / 2.
H0: the ion model's value at infinite dilution, 25 degC; for H2SO4, whose L starts at the pure liquid, zero (that is its zero in CHEPTA).
"""
import json
import math
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
D = json.loads((ROOT / "validation/data/electrolytes/strong_solutions.json").read_text())
CAL, MW, T0 = 4.184, 18.015268, 298.15
M = {"H2SO4": 98.0785, "HCl": 36.4609, "HNO3": 63.0128, "NaOH": 39.9971, "KOH": 56.1056}
CPW = 75.31   # J/(mol K), water at 25 degC (IAPWS)
ID = {"H2SO4": "sulfuric-acid", "HCl": "hydrogen-chloride", "HNO3": "nitric-acid", "NaOH": "sodium-hydroxide", "KOH": "potassium-hydroxide"}
# ion_to: up to this strength (mol/kg) the ion model answers at 25 degC, as before; hot_from: above it the ion model refuses when it is also hot_K or more
# with a little to spare, because the table is asked only when the ion model has refused (src/thermo/electrolyte/pitzer.js, LIMITS); ramp_from: there the heat capacity starts to change to the table's; max: the end of the measured values, % by mass
LIMITS = {"H2SO4": dict(ion_to_percent=49.0, hot_from_percent=41.0, ramp_from_percent=41.7, hot_K=348.15, max_percent=100.0),
          "HCl": dict(ion_to_m=9, hot_from_m=6.6, hot_K=348.15, max_percent=38.0),
          "HNO3": dict(ion_to_m=12, hot_from_m=8.8, hot_K=348.15, max_percent=77.8),
          "NaOH": dict(ion_to_m=12, hot_from_m=8.8, hot_K=388.15, max_percent=52.6),
          "KOH": dict(ion_to_m=12, hot_from_m=8.8, hot_K=388.15, max_percent=50.9)}
KOH_BELOW_NAOH = 12.0   # cal/(mol K): how far the apparent heat capacity of KOH lies below that of NaOH, seen at 5.6 mol/kg; an assumption above


def percent(s, m):
    return 100 * m * M[s] / (1000 + m * M[s])


def moles_water(s, w):
    return (100 - w) / MW / (w / M[s])


def table(s):
    d = D[s]
    if s == "H2SO4":
        out = []
        for w, L1, C1, a1, L2, C2, a2 in d["partial"]["rows"]:
            n = moles_water(s, w)
            out.append([w, CAL * (n * L1 + L2) if n > 0 else 0.0, CAL * (n * C1 + C2) - n * CPW, CAL * (n * a1 + a2)])
        return out
    C = d["phi_C"]["rows"] if s != "KOH" else [[m, v - KOH_BELOW_NAOH] for m, v in D["NaOH"]["phi_C"]["rows"]]
    cx = [percent(s, m) for m, _ in C]

    def cap(w):
        if w <= cx[-1]:
            return float(np.interp(w, cx, [v for _, v in C]))
        return C[-1][1] + (w - cx[-1]) * (C[-1][1] - C[-2][1]) / (cx[-1] - cx[-2])   # HCl: 36.6 to 38 %
    out = [[percent(s, m), CAL * v, CAL * cap(percent(s, m)), 0.0] for m, v in d["phi_L"]["rows"]]
    if s == "NaOH":
        q = d["liquid_dihydrate"]
        out.append([percent(s, 1000 / MW / 2), 1000 * (q["dfH"] + 2 * 285.830 + 470.114), q["Cp"] - 2 * CPW, 0.0])
    return out


def boiling(s):
    """log10 p (kPa) = A - B/T for each strength"""
    k = math.log10(101.325 / 760)
    if s == "H2SO4":
        return [[w, a + k, b] for w, a, b in D[s]["boiling_AB"]["rows"]]
    by = {}
    for w, t, *p in D[s]["pressures"]["rows"]:
        if D[s]["pressures"]["columns"][0] != "weight_percent":
            w = 100 * w / (100 + w)
        by.setdefault(w, []).append((1 / (t + 273.15), math.log10(sum(p)) + k))
    return [[w, *(lambda f: (f[1], -f[0]))(np.polyfit(*zip(*v), 1))] for w, v in by.items()]


def density(s):
    """kg/m3 at 20 degC and its change per K"""
    q = D[s]["density"]
    if s == "KOH":   # measured at 15 degC only; the change with temperature of NaOH at the same strength
        na = density("NaOH")
        slope = lambda w: float(np.interp(w, [r[0] for r in na], [r[2] for r in na]))
        return [[w, 1000 * d + 5 * slope(w), slope(w)] for w, d in q["rows"]]
    out, last = [], None
    for w, a, b in q["rows"]:
        last = (b - a) * 1000 / 40 if b else last
        out.append([w, 1000 * a, last])
    return out + [[w, 1000 * a, (b - a) * 100] for w, a, b in q.get("rows_20_30", [])]


def rounded(rows, digits):
    return [[float(f"{v:.{d}g}") for v, d in zip(r, digits)] for r in rows]


def main():
    out = {"_about": "Heat, density and boiling limit of strong acids and caustic in water, made by validation/python/strong_solutions.py from validation/data/electrolytes/strong_solutions.json. heat: % by mass, L (J/mol), C (J/(mol K)), S (J/(mol K2)), apparent, 25 degC; H2SO4 from the pure liquid, the others from infinite dilution. boiling: % by mass, A, B of log10 p(kPa) = A - B/T, used only to refuse or warn. density: % by mass, kg/m3 at 20 degC, change per K.", "T_K": [273.15, 393.15], "fade_percent": 5}
    notes = {"H2SO4": ("change of the heat capacity measured from -20 to 25 °C, for a few strengths to 80 °C", 5), "HCl": ("heat capacity measured from 15 to 30 °C", 3), "HNO3": ("heat capacity measured at 25 °C", 3),
             "NaOH": ("heat capacity measured from 15 to 30 °C", 3), "KOH": ("heat capacity above 25 % KOH not measured in a free source: taken from NaOH", 6)}
    for s, i in ID.items():
        L = LIMITS[s]
        ids = {"H2SO4": ["gmitro-1963-sulfuric"], "NaOH": ["parker-1965", "nbs-tables-1982"]}.get(s, ["parker-1965"])
        out[i] = {"formula": s, "MW": M[s], "ion_to_percent": L.get("ion_to_percent") or float(f"{percent(s, L['ion_to_m']) + 0.005:.6g}"), "hot_from_percent": L.get("hot_from_percent") or float(f"{percent(s, L['hot_from_m']) - 0.02:.6g}"), "ramp_from_percent": L.get("ramp_from_percent") or float(f"{percent(s, L['hot_from_m']):.6g}"), "hot_K": L["hot_K"], "max_percent": L["max_percent"],
                  "from_pure_liquid": s == "H2SO4", "heat_capacity": notes[s][0], "heat_capacity_error_percent": notes[s][1], **({"heat_capacity_assumed": True} if s == "KOH" else {}), "heat": rounded(table(s), (7, 7, 6, 5)), "boiling": rounded(boiling(s), (6, 6, 6)), "density": rounded(density(s), (6, 6, 4)), "source_ids": ids + ["ict-1928-vol3"]}
    text = json.dumps(out, ensure_ascii=False, separators=(", ", ": ")).replace('"heat": [[', '\n  "heat": [[').replace('"boiling"', '\n  "boiling"').replace('"density": [[', '\n  "density": [[').replace(', "source_ids"', ',\n  "source_ids"')
    for i in ID.values():
        text = text.replace(f'"{i}": {{', f'\n"{i}": {{')
    if "--write" in sys.argv:
        (ROOT / "src/data/strong-solutions.json").write_text(text + "\n")
    # ---- against values not used
    from scipy.interpolate import PchipInterpolator
    f = {s: [PchipInterpolator([r[0] for r in table(s)], [r[k] for r in table(s)]) for k in (1, 2, 3)] for s in ID}
    print("H2SO4 against the NBS tables, kJ/mol (both go back to the same measurements of 1960)")
    q = D["H2SO4"]["check_dfH"]
    for n, v in q["rows"]:
        w = 100 / (1 + n * MW / M["H2SO4"])
        print(f"  {w:5.1f} %  {v - q['pure_liquid']:8.2f}  {f['H2SO4'][0](w) / 1000:8.2f}")
    print("against Thomsen (18 degC, printed 1908), heat given off from the strongest solution in the table's range, kJ/mol")
    for s in ID:
        rows = [(100 / (1 + n * MW / M[s]), v) for n, v in D[s]["thomsen"]["rows"]]
        if s in ("NaOH", "KOH"):
            rows.insert(0, (100 / (1 + 3 * MW / M[s]), 0))
        lo, hi = table(s)[0][0], LIMITS[s]["max_percent"] + 0.05
        rows = [(w, v) for w, v in rows if lo <= w <= hi]
        g = lambda w: float(f[s][0](w) - 7 * f[s][1](w))
        for w, v in rows[1:]:
            print(f"  {s:6} {rows[0][0]:5.1f} to {w:4.1f} %   measured {(v - rows[0][1]) * CAL / 1000:7.2f}   table {(g(rows[0][0]) - g(w)) / 1000:7.2f}")


if __name__ == "__main__":
    main()
