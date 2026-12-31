"""
Density and viscosity of water with salts, acids and bases, alone and mixed (docs/decisions/2026-12-31-04-salt-solution-properties.md).

    python validation/python/solution_properties.py                      # fits, and the tables of errors against data that no fit used
    python validation/python/solution_properties.py --write              # → src/data/solution-properties.json
    python validation/python/solution_properties.py --thermoml FILE.tgz  # the sets of the NIST ThermoML Archive → validation/data/electrolytes/solution_properties_thermoml.json

Mixing rule: M. Laliberte and W. E. Cooper, J. Chem. Eng. Data 49 (2004) 1141 (density) and M. Laliberte, ibid. 52 (2007) 321 (viscosity), as written in the open
documentation of the thermo library (https://thermo.readthedocs.io/thermo.electrochem.html). With w the mass fraction of each solute and W that of all of them:
    1 / rho      = (1 - W) / rho_water + sum of w_i v_i(W, t)
    ln(mu / mu_water)                  = sum of w_i g_i(W, t)
v_i (cm3/g) and g_i are read at the strength W of the whole solution. For the curves themselves this script takes polynomials in place of Laliberte's equations, fitted here
to free measured tables; none of his numbers is used.
    v = sum c_ij W^(i/2) x^j,   g = sum c_ij W^i x^j,   x = (t - 25 C) / 75

Fitted: International Critical Tables III (1928) and V (1929); strong caustic: Erdahl's thesis (1972) and Bousfield and Lowry (1905); for salts whose old table ends early, half of the
values of the articles in EXTEND. Test: everything else (the other half; about 250 articles of the ThermoML Archive; all mixtures).
"""
import argparse
import collections
import json
import math
import re
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DATA = ROOT / "validation" / "data" / "electrolytes"
OUT = ROOT / "src" / "data" / "solution-properties.json"
AW = dict(H=1.0079, Li=6.941, C=12.011, N=14.0067, O=15.9994, Na=22.9898, Mg=24.305, P=30.9738, S=32.065, Cl=35.453, K=39.0983, Ca=40.078, Br=79.904)

# name: (ions of src/data/ions.json, formula in the order of the ThermoML Archive); a molecule that dissolves as itself has one entry without a "|"
SALTS = {
    "NaCl": ("Na+|Cl-", "ClNa"), "KCl": ("K+|Cl-", "ClK"), "LiCl": ("Li+|Cl-", "ClLi"), "NH4Cl": ("NH4+|Cl-", "ClH4N"), "CaCl2": ("Ca+2|Cl-", "CaCl2"), "MgCl2": ("Mg+2|Cl-", "Cl2Mg"),
    "HCl": ("H+|Cl-", "ClH"), "HNO3": ("H+|NO3-", "HNO3"), "H2SO4": ("H+|SO4-2", "H2O4S"), "NaOH": ("Na+|OH-", "HNaO"), "KOH": ("K+|OH-", "HKO"), "LiOH": ("Li+|OH-", "HLiO"),
    "Na2SO4": ("Na+|SO4-2", "Na2O4S"), "K2SO4": ("K+|SO4-2", "K2O4S"), "Li2SO4": ("Li+|SO4-2", "Li2O4S"), "(NH4)2SO4": ("NH4+|SO4-2", "H8N2O4S"), "MgSO4": ("Mg+2|SO4-2", "MgO4S"),
    "NaNO3": ("Na+|NO3-", "NNaO3"), "KNO3": ("K+|NO3-", "KNO3"), "LiNO3": ("Li+|NO3-", "LiNO3"), "NH4NO3": ("NH4+|NO3-", "H4N2O3"), "Ca(NO3)2": ("Ca+2|NO3-", "CaN2O6"), "Mg(NO3)2": ("Mg+2|NO3-", "MgN2O6"),
    "NaBr": ("Na+|Br-", "BrNa"), "KBr": ("K+|Br-", "BrK"), "LiBr": ("Li+|Br-", "BrLi"), "NH4Br": ("NH4+|Br-", "BrH4N"), "CaBr2": ("Ca+2|Br-", "Br2Ca"), "MgBr2": ("Mg+2|Br-", "Br2Mg"), "HBr": ("H+|Br-", "BrH"),
    "Na2CO3": ("Na+|CO3-2", "CNa2O3"), "K2CO3": ("K+|CO3-2", "CK2O3"), "NaHCO3": ("Na+|HCO3-", "CHNaO3"), "KHCO3": ("K+|HCO3-", "CHKO3"), "Na2SO3": ("Na+|SO3-2", "Na2O3S"),
    "NaH2PO4": ("Na+|H2PO4-", "H2NaO4P"), "Na2HPO4": ("Na+|HPO4-2", "HNa2O4P"), "Na3PO4": ("Na+|PO4-3", "Na3O4P"), "KH2PO4": ("K+|H2PO4-", "H2KO4P"), "K2HPO4": ("K+|HPO4-2", "HK2O4P"), "K3PO4": ("K+|PO4-3", "K3O4P"),
    "HCOONa": ("Na+|HCOO-", "CHNaO2"), "HCOOK": ("K+|HCOO-", "CHKO2"), "HCOOLi": ("Li+|HCOO-", "CHLiO2"), "HCOONH4": ("NH4+|HCOO-", "CH5NO2"),
    "CH3COONa": ("Na+|CH3COO-", "C2H3NaO2"), "CH3COOK": ("K+|CH3COO-", "C2H3KO2"), "CH3COOLi": ("Li+|CH3COO-", "C2H3LiO2"), "CH3COONH4": ("NH4+|CH3COO-", "C2H7NO2"),
    "(CH3COO)2Ca": ("Ca+2|CH3COO-", "C4H6CaO4"), "Mg(CH3COO)2": ("Mg+2|CH3COO-", "C4H6MgO4"),
    "sodium propionate": ("Na+|C2H5COO-", "C3H5NaO2"), "potassium propionate": ("K+|C2H5COO-", "C3H5KO2"), "sodium glycolate": ("Na+|CH2(OH)COO-", "C2H3NaO3"), "sodium lactate": ("Na+|CH3CH(OH)COO-", "C3H5NaO3"),
    "sodium benzoate": ("Na+|C6H5COO-", "C7H5NaO2"), "sodium salicylate": ("Na+|C6H4(OH)COO-", "C7H5NaO3"),
    "disodium succinate": ("Na+|C4H4O4-2", "C4H4Na2O4"), "disodium fumarate": ("Na+|trans-C2H2(COO)2-2", "C4H2Na2O4"), "disodium maleate": ("Na+|C4H2O4-2", "C4H2Na2O4"), "disodium malate": ("Na+|C2H3(OH)(COO)2-2", "C4H4Na2O5"),
    "disodium itaconate": ("Na+|C3H4(COO)2-2", "C5H4Na2O4"), "disodium adipate": ("Na+|C4H8(COO)2-2", "C6H8Na2O4"), "disodium phthalate": ("Na+|o-C6H4(COO)2-2", "C8H4Na2O4"),
    "disodium isophthalate": ("Na+|m-C6H4(COO)2-2", "C8H4Na2O4"), "disodium terephthalate": ("Na+|p-C6H4(COO)2-2", "C8H4Na2O4"),
    "sodium hydrogen malate": ("Na+|C2H3(OH)(COOH)COO-", "C4H5NaO5"), "potassium hydrogen succinate": ("K+|C4H5O4-", "C4H5KO4"),
    "trisodium citrate": ("Na+|C6H5O7-3", "C6H5Na3O7"), "tripotassium citrate": ("K+|C6H5O7-3", "C6H5K3O7"), "disodium hydrogen citrate": ("Na+|C6H6O7-2", "C6H6Na2O7"), "sodium dihydrogen citrate": ("Na+|C6H7O7-", "C6H7NaO7"),
    "NH3": ("NH3", "H3N"), "H3PO4": ("H3PO4", "H3O4P"),
    "NaHSO4": ("Na+|HSO4-", "HNaO4S"), "NaHSO3": ("Na+|HSO3-", "HNaO3S"), "KHSO4": ("K+|HSO4-", "HKO4S"), "KHS": ("K+|HS-", "HKS"),
    "aniline hydrochloride": ("C6H5NH3+|Cl-", "C6H8ClN"), "methylamine hydrochloride": ("CH5NH+|Cl-", "CH6ClN"),
}
# An ion of which no salt was measured takes, gram for gram, the numbers of a similar one
LIKE = {
    "rho": {"HO2-": "OH-", "C6H5O-": "C6H5COO-", "C2H3COO-": "C2H5COO-", "CH3CO(CH2)2COO-": "CH3COO-", "HO(CH2)2COO-": "CH3CH(OH)COO-", "C4H3OCOO-": "C6H4(OH)COO-", "C6H4(O)COO-2": "o-C6H4(COO)2-2",
            "C4H3O4-": "C4H5O4-", "trans-C2H2(COOH)COO-": "C4H5O4-", "C3H4(COOH)COO-": "C4H5O4-", "C4H8(COOH)COO-": "C4H5O4-", "(CHOH)4(COOH)COO-": "C2H3(OH)(COOH)COO-", "(CHOH)4(COO)2-2": "C2H3(OH)(COO)2-2",
            "o-C6H4(COOH)COO-": "C6H4(OH)COO-", "m-C6H4(COOH)COO-": "C6H4(OH)COO-", "p-C6H4(COOH)COO-": "C6H4(OH)COO-", "C4H2O(COOH)COO-": "C6H4(OH)COO-", "C4H2O(COO)2-2": "o-C6H4(COO)2-2",
            "C2H7NOH+": "NH4+", "C4H11NO2H+": "NH4+", "CH5NH+": "NH4+", "C5H5NH+": "NH4+", "C6H5NH3+": "NH4+", "C5H13NO2H+": "NH4+"},
    "mu": {"HSO3-": "HSO4-", "SO3-2": "SO4-2", "HS-": "Cl-", "HO2-": "OH-", "C6H5O-": "C6H5COO-", "C2H3COO-": "C2H5COO-", "CH3CO(CH2)2COO-": "CH3COO-", "HO(CH2)2COO-": "CH3CH(OH)COO-", "C4H3OCOO-": "C6H4(OH)COO-", "C6H4(O)COO-2": "o-C6H4(COO)2-2",
           "C4H5O4-": "CH3CH(OH)COO-", "C6H7O7-": "CH3CH(OH)COO-", "C6H6O7-2": "C2H3(OH)(COO)2-2", "C4H3O4-": "CH3CH(OH)COO-", "trans-C2H2(COOH)COO-": "CH3CH(OH)COO-", "C3H4(COOH)COO-": "CH3CH(OH)COO-", "C4H8(COOH)COO-": "CH3CH(OH)COO-",
           "C2H3(OH)(COOH)COO-": "CH3CH(OH)COO-", "(CHOH)4(COOH)COO-": "CH3CH(OH)COO-", "(CHOH)4(COO)2-2": "C2H3(OH)(COO)2-2", "o-C6H4(COOH)COO-": "C6H4(OH)COO-", "m-C6H4(COOH)COO-": "C6H4(OH)COO-", "p-C6H4(COOH)COO-": "C6H4(OH)COO-",
           "C4H2O(COOH)COO-": "C6H4(OH)COO-", "C4H2O(COO)2-2": "o-C6H4(COO)2-2", "C2H7NOH+": "C6H5NH3+", "C4H11NO2H+": "C6H5NH3+", "C5H5NH+": "C6H5NH3+", "C5H13NO2H+": "C6H5NH3+"},
}
# Dissolved gases, cm3/mol at 25 C: the equation and numbers of PHREEQC 3.8.6 (U.S. Geological Survey, pitzer.dat and phreeqc.dat, lines -Vm of CO2 and H2S)
GASES = {"CO2": 34.4, "H2S": 36.3}
# sulfuric acid with a sulfate is a hydrogen sulfate as far as there is enough of both (the program takes the real share of HSO4-); acid of its own: the curve of H2SO4
ACID_SALT = {"Na2SO4": "NaHSO4", "K2SO4": "KHSO4"}
# Articles whose values extend an old table that ends early: every second value is fitted, the others test. "all": the whole set (too few, or the only one)
EXTEND = {
    "rho": {"NaH2PO4": {"10.1016/j.jct.2008.01.018": 2, "10.1016/j.jct.2014.05.011": 1}, "Na2HPO4": {"10.1021/acs.jced.5b00326": 2}, "Na3PO4": {"10.1016/j.fluid.2008.01.004": 2},
            "K2HPO4": {"10.1021/acs.jced.5b00326": 2, "10.1021/acs.jced.8b00160": 2}, "K3PO4": {"10.1021/acs.jced.8b00160": 2, "10.1016/j.jct.2013.01.012": 2}, "KOH": {"10.1021/acs.jced.7b00192": 2},
            "Mg(NO3)2": {"10.1021/je060107n": 2}, "KNO3": {"10.1021/acs.jced.8b01052": 2}, "NaNO3": {"10.1021/acs.jced.8b00415": 1, "10.1021/acs.jced.8b00198": 1}, "Na2SO4": {"10.1021/acs.jced.8b01110": 1, "10.1021/acs.jced.8b00198": 1},
            "NaHCO3": {"10.1021/je301132p": 2}, "(CH3COO)2Ca": {"*": 2}, "Mg(CH3COO)2": {"10.1021/je060107n": 2}, "trisodium citrate": {"10.1021/je5006906": 2}, "tripotassium citrate": {"*": 2},
            "disodium hydrogen citrate": {"*": 2}, "sodium dihydrogen citrate": {"*": 2}, "potassium hydrogen succinate": {"*": 2}, "disodium succinate": {"*": 2}, "sodium benzoate": {"*": 2}, "LiOH": {"*": 2}, "HCOONa": {"*": 2}},
    "mu": {"NaCl": {"10.1016/j.jct.2014.05.011": 1}, "CaCl2": {"10.1016/j.fluid.2005.12.036": 2}, "Na2SO4": {"10.1016/j.fluid.2004.10.028": 2, "10.1016/j.jct.2019.02.017": 1}, "NaNO3": {"10.1021/acs.jced.8b00415": 1}, "Na2CO3": {"10.1016/j.jct.2019.02.017": 1}, "Mg(NO3)2": {"10.1021/je060107n": 2},
           "Ca(NO3)2": {"10.1021/je049853n": 2}, "H3PO4": {"10.1021/je100938j": 2}, "LiNO3": {"10.1021/je301084m": 2}, "MgSO4": {"10.1021/je0604481": 2}, "NaH2PO4": {"10.1021/acs.jced.5b00845": 2, "10.1016/j.jct.2014.05.011": 1},
           "K3PO4": {"10.1021/acs.jced.5b00845": 2}, "K2HPO4": {"10.1016/j.jct.2015.10.017": 2}, "KNO3": {"10.1021/je800637t": 2}, "MgCl2": {"10.1021/acs.jced.7b00520": 2}, "(CH3COO)2Ca": {"*": 2}, "Mg(CH3COO)2": {"*": 2},
           "trisodium citrate": {"*": 2}, "tripotassium citrate": {"*": 2}, "K2CO3": {"10.1016/j.jct.2016.07.026": 2}, "NH3": {"10.1021/je300102d": 2}, "Na2HPO4": {"*": 2}, "K2SO4": {"10.1007/s10765-005-5567-5": 2}},
}
LEFT_OUT = json.loads((DATA / "solution_properties_left_out.json").read_text())["articles"] if (DATA / "solution_properties_left_out.json").exists() else []


def mw(f):
    return sum(AW[a] * (int(n) if n else 1) for a, n in re.findall(r"([A-Z][a-z]?)(\d*)", f))


MW = {k: mw(v[1]) for k, v in SALTS.items()}


# ---- water: IAPWS, at 1 atm or its vapour pressure where that is higher
_water = {}


def water(t):
    """(density kg/m3, viscosity Pa s) of liquid water at t C."""
    k = round(t, 3)
    if k not in _water:
        from chemicals import iapws95_Psat, iapws95_rho, iapws95_rhol_sat
        from chemicals.viscosity import mu_IAPWS
        T = k + 273.15
        rho = iapws95_rhol_sat(T) if T > 372 and iapws95_Psat(T) > 101325 else iapws95_rho(T, 101325.0)
        _water[k] = (rho, mu_IAPWS(T, rho))
    return _water[k]


def water_at(T, P):
    """Density of water at T (K) and P (kPa); None: as water()."""
    from chemicals import iapws95_rho
    return water(T - 273.15)[0] if P is None or P < 150 else iapws95_rho(T, P * 1000.0)


# Measured at 10 MPa, brought to 1 atm (or water's vapour pressure) by the ratio of the densities of water: the only hot values of KOH
PRESSED = {("10.1021/acs.jced.7b00192", "rho")}


# ---- the measured values: { q: "rho" | "mu", W: { salt: mass fraction }, t, v (kg/m3, or over water), from }
def ict():
    out = []
    for q, name in (("rho", "densities"), ("mu", "viscosities")):
        for s, d in json.loads((DATA / f"solution_{name}_ict.json").read_text())["salts"].items():
            for row in d["rows"]:
                if q == "rho":
                    w, t, v = row[0] / 100, row[1], row[2] * 1000
                else:
                    w, t, v = (row[1] / 100 if row[0] == "weight_percent" else row[1] * MW[s] / (1000 + row[1] * MW[s])), row[2], row[3]
                if row[0 if q == "rho" else 1] > 0:
                    out.append(dict(q=q, W={s: w}, t=t, v=v, at="ict"))
    return out


def caustic():
    d = json.loads((DATA / "solution_properties_caustic.json").read_text())
    out = [dict(q="mu", W={"NaOH": w / 100}, t=18.0, v=v, at="bousfield-1905") for w, v in d["bousfield"]["rows"]]
    m = {"NaOH": MW["NaOH"], "KOH": MW["KOH"]}
    for r in d["erdahl"]["rows"]:
        t, xa, share, rho, mu = r[0], r[1], r[2], r[3], r[4]
        M = share * m["NaOH"] + (1 - share) * m["KOH"]
        tot = xa * M + (1 - xa) * mw("H2O")
        W = {k: v for k, v in (("NaOH", xa * share * m["NaOH"] / tot), ("KOH", xa * (1 - share) * m["KOH"] / tot)) if v > 0}
        out += [dict(q="rho", W=W, t=t, v=rho * 1000, at="erdahl-1972"), dict(q="mu", W=W, t=t, v=mu / d["erdahl"]["water_cP"][str(int(t))], at="erdahl-1972")]
    return out


def bisulfite():
    """NaHSO3 at 25 degC to 42 % (Morgan 1960, Table XI)"""
    rows = json.loads((DATA / "sulfite_measured.json").read_text())["NaHSO3_25C"]["density"]["rows"]
    return [dict(q="rho", W={"NaHSO3": m * MW["NaHSO3"] / (1000 + m * MW["NaHSO3"])}, t=25.0, v=v * 1000, at="morgan-1960") for m, v in rows]


def archive():
    out, bad = [], {(a["doi"], a["property"], a.get("salt")) for a in LEFT_OUT}
    for s in json.loads((DATA / "solution_properties_thermoml.json").read_text())["sets"]:
        for r in s["rows"] if s["q"] != "k" else []:
            W = {k: w for k, w in zip(s["salts"], r) if w > 0}
            if not W or any((s["doi"], s["q"], k) in bad for k in [*W, None]):
                continue
            t, v = r[-2] - 273.15, r[-1]
            out.append(dict(q=s["q"], W=W, t=t, v=v if s["q"] == "rho" else v / water(t)[1], at=s["doi"]))
    return out


# ---- curves
class Curve:
    """sum c[j][i] w^(i step) x^j. Beyond the strongest solution it goes on along its last slope, which fades out (REACH; soon for the viscosity). Beyond the temperatures: straight on (density), held (viscosity)."""
    REACH = {"rho": 0.25, "mu": 0.03}

    def __init__(self, q, rows, shape):
        self.q, self.step = q, 0.5 if q == "rho" else 1.0
        w, t, y, u = (np.array(a, float) for a in zip(*rows))
        self.w, self.t, self.shape, self.n = (w.min(), w.max()), (t.min(), t.max()), shape, len(rows)
        X = self.basis(w, t)
        self.strong = self.strong_range(w, t) if q == "mu" else None   # the volume hardly changes its way with temperature
        self.c = np.linalg.lstsq(X * u[:, None], y * u, rcond=None)[0]

    def strong_range(self, w, t):
        """[w0, least, highest t]: the strongest tenth was measured in a narrower range of temperatures than the rest, up to w0; None where not"""
        top = t[w > 0.9 * w.max()]
        lo, hi = top.min(), top.max()
        wider = w[(t < lo - 10) | (t > hi + 10)]
        return [round(float(wider.max()), 3), round(float(lo), 1), round(float(hi), 1)] if len(wider) else None

    def basis(self, w, t):
        x = (t - 25) / 75
        return np.stack([w ** (i * self.step) * x ** j for j, n in enumerate(self.shape) for i in range(n)], -1)

    def at(self, w, t):
        return float(self.basis(np.float64(w), np.float64(t)) @ self.c)

    def __call__(self, w, t):
        lo, hi = self.t
        tc, wm = min(max(t, lo), hi), self.w[1]
        v = self.at(min(w, wm), tc)
        if w > wm:
            h, r = 0.5 * wm, self.REACH[self.q]
            v += (self.at(wm, tc) - self.at(wm - h, tc)) / h * r * (1 - math.exp(-(w - wm) / r))
        if self.q == "rho" and tc != t and hi > lo:
            h = 1.0 if t > hi else -1.0
            v += (self.at(min(w, wm), tc) - self.at(min(w, wm), tc - h)) / h * (t - tc)
        return v

    def json(self):
        k, c = 0, []
        for n in self.shape:
            c.append([float(f"{v:.8g}") for v in self.c[k:k + n]])
            k += n
        return {"c": c, "w": round(float(self.w[1]), 4), "t": [round(float(self.t[0]), 1), round(float(self.t[1]), 1)], **({"strong": self.strong} if self.strong else {}), "n": self.n}


def shape_of(q, rows):
    ws, ts = sorted({round(r[0], 3) for r in rows}), sorted({round(r[1]) for r in rows})
    n, span, reach = len(rows), ts[-1] - ts[0], ws[-1]
    a = 7 if reach > 0.65 and n > 60 else 6 if reach > 0.65 and n > 30 else 5 if n >= 30 else 4 if len(ws) > 5 else max(1, min(3, len(ws) - 1))
    if q == "mu" and a == 5 and reach < 0.2:
        a = 4
    if span < 12 or len(ts) < 2:
        return [a]
    if n < 15 or len(ts) < 4 or span < 30:
        return [a, 1 if n < 9 or len(ws) < 4 else 2]
    # the change with temperature may bend with the strength only where strong solutions were measured over temperatures, too
    strong = [r[1] for r in rows if r[0] > 0.7 * reach]
    if max(strong) - min(strong) < 50:
        return [a, 2, 1 if q == "mu" else 2]
    return [a, max(1, a - 1), 2 if q == "mu" else 3]


def rows_of(q, values):
    out = []
    for r in values:
        (s, w), = r["W"].items()
        if q == "rho":
            v = (1000 / r["v"] - (1 - w) * 1000 / water(r["t"])[0]) / w      # cm3/g; an error dv is an error rho w dv in ln rho
            out.append((w, r["t"], v, w * r["v"] / 1000))
        else:
            out.append((w, r["t"], math.log(r["v"]) / w, w))
    return out


def fits(values):
    """The curves, and the values that no fit used."""
    use, test = collections.defaultdict(list), []
    count = collections.Counter()
    for r in values:
        s = next(iter(r["W"]))
        if len(r["W"]) > 1:
            test.append(r)
            continue
        if r["at"] in ("ict", "morgan-1960"):
            use[r["q"], s].append(r)
        elif r["at"] == "bousfield-1905":
            (use[r["q"], s] if r["W"][s] > 0.34 else test).append(r)
        elif r["at"] == "erdahl-1972":
            (use[r["q"], s] if r["q"] == "mu" and r["t"] not in (45, 65) else test).append(r)
        else:
            e = EXTEND[r["q"]].get(s, {})
            k = e.get(r["at"], e.get("*"))
            if k and -1 < r["t"] < 151:
                count[r["q"], s, r["at"]] += 1
                (use[r["q"], s] if count[r["q"], s, r["at"]] % k == 0 else test).append(r)
            else:
                test.append(r)
    curves = {}
    for (q, s), v in use.items():
        rows = rows_of(q, v)
        curves[q, s] = Curve(q, rows, shape_of(q, rows))
        curves[q, s].used = sorted({r["at"] for r in v})
        e = [100 * (mixture(curves, q, r["W"], r["t"]) / r["v"] - 1) for r in v]
        curves[q, s].fit = (float(np.mean(np.abs(e))), float(max(e, key=abs)))
    return curves, test


def split(W):
    """H2SO4 beside Na2SO4 as NaHSO4: M2SO4 + H2SO4 = 2 MHSO4."""
    out = dict(W)
    for s, acid in ACID_SALT.items():
        if s in out and "H2SO4" in out:
            n = min(out[s] / MW[s], out["H2SO4"] / MW["H2SO4"])
            for k in (s, "H2SO4"):
                out[k] -= n * MW[k]
            out[acid] = out.get(acid, 0) + 2 * n * MW[acid]
    return {k: w for k, w in out.items() if w > 1e-12}


def mixture(curves, q, W, t):
    W = split(W)
    tot = sum(W.values())
    if q == "rho":
        return 1000 / ((1 - tot) * 1000 / water(t)[0] + sum(w * curves[q, s](tot, t) for s, w in W.items()))
    return math.exp(sum(w * curves[q, s](tot, t) for s, w in W.items()))


def write_tests(test):
    """The values that no fit used, for validation/solution_properties_table.mjs and test/solution-properties.test.js."""
    key = {n: k for n, (k, _) in SALTS.items()}
    rows = [json.dumps([r["q"], " + ".join(key[s] for s in r["W"]), [round(w, 5) for w in r["W"].values()], round(r["t"], 2), float(f"{r['v']:.6g}")]) for r in test]
    head = {"about": "Measured values that no fit of src/data/solution-properties.json used. Made by validation/python/solution_properties.py --write from the other solution_*.json files of this folder, which name the articles.",
            "columns": ["rho (kg/m3) or mu (over water at the same temperature)", "salts", "mass fractions", "t, C", "value"], "names": {k: n for n, k in key.items()}}
    (DATA / "solution_properties_tests.json").write_text(json.dumps(head, ensure_ascii=False, indent=1)[:-2] + ',\n "rows": [\n  ' + ",\n  ".join(rows) + "\n ]\n}\n")


def conductivity():
    """{ salt: a } of K = K_water (1 - sum a w): the book's alpha / 1000; HCl, for which it has none, by least squares."""
    d = json.loads((DATA / "solution_conductivities_ict.json").read_text())
    out = {}
    for s, r in d["salts"].items():
        x = [(w / 100, 1 - K / d["water"][str(int(t))]) for w, t, K in r["rows"]]
        out[s] = r["alpha"] / 1000 if r["alpha"] is not None else round(sum(w * y for w, y in x) / sum(w * w for w, _ in x), 3)
    return out


def table_k(out=print):
    from chemicals.thermal_conductivity import k_IAPWS
    a, g = conductivity(), collections.defaultdict(list)
    d = json.loads((DATA / "solution_conductivities_ict.json").read_text())
    rows = [({s: w / 100}, t, K / d["water"][str(int(t))], "ict") for s, r in d["salts"].items() for w, t, K in r["rows"]]
    rows += [({s: p / 100, q: r / 100}, 32, K / d["water"]["32"], "ict") for s, q, p, r, K in d["two_solutes"]["rows"]]
    for s in json.loads((DATA / "solution_properties_thermoml.json").read_text())["sets"]:
        if s["q"] == "k":
            rows += [({n: w for n, w in zip(s["salts"], r) if w > 0}, r[-2] - 273.15, r[-1] / k_IAPWS(r[-2], water(r[-2] - 273.15)[0]), s["doi"]) for r in s["rows"]]
    mean = round(sum(v for s, v in a.items() if s not in ("NH3", "HCl", "H2SO4")) / (len(a) - 3), 2)
    for W, t, y, at in rows:
        g["+".join(sorted(W)), "measured there" if all(s in a for s in W) else "the mean"].append((100 * ((1 - sum(w * a.get(s, mean) for s, w in W.items())) / y - 1), sum(W.values()), t, at))
    out("\nheat conductivity, % off: n, articles, mean, largest (strength, t)")
    for (k, how), v in sorted(g.items()):
        e = np.array([x[0] for x in v])
        i = int(np.argmax(abs(e)))
        out(f"{k:24s} {how:16s} {len(v):4d} {len({x[3] for x in v}):2d}  {abs(e).mean():6.2f} {e[i]:+7.2f} ({100 * v[i][1]:.0f} %, {v[i][2]:.0f} C)")
    return mean


def write(curves):
    ions = json.loads((ROOT / "src/data/ions.json").read_text())["species"]
    salts, k = {}, conductivity()
    for name, (key, _) in SALTS.items():
        assert all(k in ions for k in key.split("|")), key
        rec = {q: curves[q, name].json() for q in ("rho", "mu") if (q, name) in curves}
        if name in k:
            rec["k"] = k[name]
        if rec:
            salts[key] = {"name": name, **rec}
    for q, like in LIKE.items():
        has = {i for k, r in salts.items() if q in r for i in k.split("|")}
        assert all(v in has and k in ions and k not in has for k, v in like.items()), q
        missing = [i for i, r in ions.items() if r["charge"] and i not in has and i not in like and i not in ("H+",)]
        assert not missing, missing
    rows = json.loads((DATA / "solution_viscosities_ict.json").read_text())["molecules"]["rows"]
    g = [math.log(r) / (w / 100) for _, w, _, r in rows]
    used = sorted({a for c in curves.values() for a in c.used if a.startswith("10.")})
    head = {"_about": "Density and viscosity of water with salts, acids and bases: the curves v = sum c[j][i] W^(i/2) x^j (cm3/g) and g = sum c[j][i] W^i x^j, x = (t - 25)/75, t in C, W the mass fraction of everything "
            "dissolved; k: the heat conductivity is that of water times 1 - sum of k w; w: strongest solution fitted, t: least and highest temperature, strong (viscosity): [w0, least, highest temperature measured above the strength w0], n: number of values. Mixing rule and use: src/thermo/electrolyte/solution.js. Made by validation/python/solution_properties.py --write.",
            "source_ids": ["ict-1928-vol3", "ict-1929-vol5", "erdahl-1972-caustic", "bousfield-lowry-1905-naoh", "morgan-1960-sulfite", "thermoml-archive"], "articles": used,
            "molecule": {"g": round(sum(g) / len(g), 1), "g_range": [round(min(g), 1), round(max(g), 1)], "cm3_mol": GASES}, "k_mean": table_k(lambda *_: None), "like": LIKE}
    lines = ",\n  ".join(f"{json.dumps(k)}: {json.dumps(r)}" for k, r in salts.items())
    OUT.write_text(json.dumps(head, ensure_ascii=False, indent=1)[:-2] + ',\n "salts": {\n  ' + lines + "\n }\n}\n")
    print(len(salts), "salts,", OUT.stat().st_size, "bytes")


# ---- the ThermoML Archive
def thermoml(tgz):
    import tarfile
    from concurrent.futures import ProcessPoolExecutor
    jobs = []
    with tarfile.open(tgz) as tar:
        for m in tar:
            if m.name.endswith(".xml"):
                data = tar.extractfile(m).read()
                if b"Mass density" in data or b"Viscosity" in data or b"Thermal conductivity" in data:
                    jobs.append(data)
    with ProcessPoolExecutor(4) as pool:
        sets = [s for part in pool.map(archive_sets, jobs, chunksize=20) for s in part]
    sets.sort(key=lambda s: (s["doi"], s["set"], s["q"]))
    lines = ",\n  ".join(json.dumps(s, ensure_ascii=False) for s in sets)
    head = {"about": "Densities (kg/m3), viscosities (Pa s) and heat conductivities (W/(m K), q: k) of water with one or two salts, acids or bases, up to 1.1 MPa (2 MPa above 100 C) and 0 to 200 C, as stored in the archive; the strengths turned into mass fractions. "
            "Densities below 500 are differences from water in the archive: water's (IAPWS-95) is added. KOH of 10.1021/acs.jced.7b00192 was measured at 10 MPa: brought to 1 atm by the ratio for water. "
            "Of a set with more than 30 values (60 where validation/python/solution_properties.py fits it) every k-th is kept. Made by that script, --thermoml.",
            "source_id": "thermoml-archive", "columns": ["mass fraction of each salt", "T, K", "value"]}
    (DATA / "solution_properties_thermoml.json").write_text(json.dumps(head, ensure_ascii=False, indent=1)[:-2] + ',\n "sets": [\n  ' + lines + "\n ]\n}\n")
    print(len(sets), "sets,", sum(len(s["rows"]) for s in sets), "values")


def archive_sets(data):
    sys.path.insert(0, str(HERE))
    import thermoml_read
    formula = {v[1]: k for k, v in SALTS.items() if k not in ("disodium isophthalate", "disodium phthalate", "disodium terephthalate", "disodium maleate", "disodium fumarate", "aniline hydrochloride", "methylamine hydrochloride")}   # formulas that isomers share
    try:
        rec = thermoml_read.parse(data)
    except Exception:
        return []   # a record the reader cannot parse
    out = []
    for s in rec["sets"]:
        f = {n: (rec["compounds"][n]["formula"] or "").replace(" ", "") for n in s["components"]}
        salts = [n for n in s["components"] if f[n] != "H2O"]
        if "H2O" not in f.values() or not salts or any(f[n] not in formula for n in salts):
            continue
        T_var = next((k for k, v in s["variables"].items() if v["type"].startswith("Temperature")), None)
        P_var = next((k for k, v in s["variables"].items() if v["type"].startswith("Pressure")), None)
        T_c = next((c["value"] for c in s["constraints"] if c["type"].startswith("Temperature")), None)
        P_c = next((c["value"] for c in s["constraints"] if c["type"].startswith("Pressure")), None)
        amounts = [(v["type"], v["compound"], "v" + k, None) for k, v in s["variables"].items() if v["compound"]] + [(c["type"], c["compound"], None, c["value"]) for c in s["constraints"] if c["compound"]]
        rho_key = next(("p" + k for k, v in s["properties"].items() if v["name"].startswith("Mass density")), None)
        for k, p in s["properties"].items():
            q = "rho" if p["name"].startswith("Mass density") else "mu" if p["name"].startswith("Viscosity") else "k" if p["name"].startswith("Thermal conductivity") else None
            if not q:
                continue
            rows, doi = [], rec["citation"]["doi"]
            for r in s["rows"]:
                T, P = r["v" + T_var] if T_var else T_c, r["v" + P_var] if P_var else P_c
                if "p" + k not in r or T is None or not 273 <= T <= 473.5 or (P or 101) > (10200 if (doi, q) in PRESSED else 1100 if T < 373 else 2000):
                    continue
                w = weights([(ty, c, r[key] if key else val) for ty, c, key, val in amounts], f, salts, s["components"], r.get(rho_key))
                if w and min(w) >= 0 and sum(w) > 0:
                    v = r["p" + k]
                    if q == "rho" and v < 500:
                        v = round(v + water_at(T, P), 3)        # the article gives the difference from water
                    if (doi, q) in PRESSED:
                        v = round(v * water_at(T, None) / water_at(T, P), 3)
                    rows.append([*(round(x, 6) for x in w), T, v])
            names = [formula[f[n]] for n in salts]
            e = EXTEND.get(q, {}).get(names[0], {}) if len(names) == 1 else {}
            most = 60 if doi in e or "*" in e else 30
            if rows:
                out.append({"doi": doi, "set": s["number"], "q": q, "salts": names, "rows": rows[::math.ceil(len(rows) / most)]})
    return out


def weights(amounts, f, salts, comps, rho):
    """Mass fractions of the salts from what a record gives, or None."""
    kinds = {re.match(r"(Solvent: )?([A-Za-z ]+)", a[0]).group(2).strip() for a in amounts}
    val = {c: v for _, c, v in amounts}
    if len(kinds) != 1 or None in val.values():
        return None
    kind, M = kinds.pop(), {n: mw(f[n]) for n in comps}
    if kind == "Molality" and set(val) == set(salts):
        g = {n: val[n] * M[n] for n in salts}
        return [g[n] / (1000 + sum(g.values())) for n in salts]
    if kind.startswith("Amount concentration") and rho and set(val) == set(salts):
        return [val[n] * M[n] / rho for n in salts]                 # mol/dm3 x g/mol = kg/m3
    if kind in ("Mass fraction", "Mole fraction"):
        rest = [n for n in comps if n not in val]
        if len(rest) > 1:
            return None
        if rest:
            val[rest[0]] = 1 - sum(val.values())
        g = {n: v * (M[n] if kind == "Mole fraction" else 1) for n, v in val.items()}
        return [g[n] / sum(g.values()) for n in salts]
    return None


# ---- the tables
def table(curves, test, q, out=print):
    groups = collections.defaultdict(list)
    for r in test:
        if all((q, s) in curves for s in split(r["W"])) and r["q"] == q:
            tot = sum(r["W"].values())
            inside = tot <= min(curves[q, s].w[1] for s in split(r["W"])) * 1.001 and all(curves[q, s].t[0] - 15 <= r["t"] <= curves[q, s].t[1] + 15 for s in split(r["W"]))
            groups["+".join(sorted(r["W"])), inside].append((100 * (mixture(curves, q, r["W"], r["t"]) / r["v"] - 1), tot, r["t"], r["at"]))
    out(f"\n{'density' if q == 'rho' else 'viscosity'}, % off, values that no fit used:  n, articles, mean, 9 of 10 within, largest (strength, t)   | the same beyond the fitted strength or temperature")
    for k in sorted({g[0] for g in groups}, key=lambda s: ("+" in s, s)):
        cells = []
        for inside in (True, False):
            v = groups.get((k, inside), [])
            if not v:
                cells.append("-")
                continue
            e = np.array([x[0] for x in v])
            i = int(np.argmax(abs(e)))
            cells.append(f"{len(v):4d} {len({x[3] for x in v}):2d}  {abs(e).mean():6.2f} {np.percentile(abs(e), 90):6.2f} {e[i]:+7.2f} ({100 * v[i][1]:.0f} %, {v[i][2]:.0f} C) to {100 * max(x[1] for x in v):.0f} %, {max(x[2] for x in v):.0f} C")
        out(f"{k:34s} {cells[0]:66s} | {cells[1]}")
    for two in (False, True):
        e = np.array([x[0] for (k, ins), v in groups.items() if ins and ("+" in k) == two for x in v])
        out(f"{'mixtures' if two else 'alone'}, inside: {len(e)} values, mean {abs(e).mean():.2f}, 9 of 10 within {np.percentile(abs(e), 90):.2f}")


def by_article(curves, test, q):
    g = collections.defaultdict(list)
    for r in test:
        if r["q"] == q and len(r["W"]) == 1 and all((q, s) in curves for s in split(r["W"])):
            s = next(iter(split(r["W"])))
            if r["W"][next(iter(r["W"]))] <= curves[q, s].w[1] * 1.001 and curves[q, s].t[0] - 1 <= r["t"] <= curves[q, s].t[1] + 1:
                g[next(iter(r["W"])), r["at"]].append(100 * (mixture(curves, q, r["W"], r["t"]) / r["v"] - 1))
    lim = 0.5 if q == "rho" else 5
    for (s, at), e in sorted(g.items()):
        if np.mean(np.abs(e)) > lim:
            print(f"  {q} {s:26s} {at:32s} n {len(e):3d} mean {np.mean(np.abs(e)):9.2f} bias {np.mean(e):+9.2f} largest {max(e, key=abs):+9.2f}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--thermoml")
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--articles", action="store_true", help="articles that disagree with the curve of their salt")
    a = ap.parse_args()
    if a.thermoml:
        thermoml(a.thermoml)
        sys.exit()
    curves, test = fits(ict() + caustic() + bisulfite() + archive())
    if a.write:
        write(curves)
        write_tests(test)
        sys.exit()
    for q in ("rho", "mu"):
        if a.articles:
            by_article(curves, test, q)
        else:
            table(curves, test, q)
    if not a.articles:
        table_k()
