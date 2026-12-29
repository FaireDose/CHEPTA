"""Pitzer's model of ions in water, written a second time and in another way than src/thermo/electrolyte/pitzer.js:
the independent reference of proposal 0035, step E2, for solutions of any number of ions and neutral species.

    python validation/python/reference_pitzer.py                  # compare with the measured and evaluated values
    python validation/python/reference_pitzer.py --write          # and write validation/fixtures/electrolytes.json
    python validation/python/reference_pitzer.py --refits         # the pairs of pitzer.dat that were refitted, or tried
    python validation/python/reference_pitzer.py --phreeqc EXE DAT # and compare with PHREEQC (U.S. Geological Survey)

The equations are the sums of USGS WRI 88-4153 (F, B, C, Z, Phi, psi, lambda, zeta), term by term; the JavaScript takes the
derivatives of one excess Gibbs function instead. The unsymmetrical mixing term uses the integral that defines J(x), not
the Chebyshev series of the JavaScript. Water's density is CoolProp's IAPWS-95, not IAPWS-IF97. Parameters: src/data/pitzer.json.
Units: mol/kg water, K, kPa.
"""
import json
import math
import subprocess
import sys
import tempfile
from functools import lru_cache
from pathlib import Path

import numpy as np
from CoolProp.CoolProp import PropsSI
from scipy.optimize import brentq

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "validation" / "data" / "electrolytes"
FIXTURE = ROOT / "validation" / "fixtures" / "electrolytes.json"
MW, T0, R = 0.018015268, 298.15, 8.314462618


@lru_cache(None)
def a_phi(T):
    ps = PropsSI("P", "T", max(T, 273.16), "Q", 0, "Water")   # CoolProp starts at the melting line
    P = max(101325.0, ps)
    rho = PropsSI("D", "T", max(T, 273.16), "P", P, "Water") if P > ps else PropsSI("D", "T", T, "Q", 0, "Water")
    bar = P / 1e5
    b = -8.0325e3 + 4.2142e6 / T + 2.1417 * T   # Bradley and Pitzer 1979, constants as in PHREEQC 3.8.6
    eps = 3.4279e2 * math.exp(-5.0866e-3 * T + 9.469e-7 * T * T) + (-2.0525 + 3.1159e3 / (T - 182.89)) * math.log((b + bar) / (b + 1000))
    # e^2/(4 pi eps0 k) from CODATA constants, m K
    l = 1.602176634e-19**2 / (4 * math.pi * 8.8541878128e-12 * 1.380649e-23) / (eps * T)
    return math.sqrt(2 * math.pi * 6.02214076e23 * rho) * l**1.5 / 3


def at(c, T):
    c = list(c) + [0.0] * (6 - len(c))
    return (c[0] + c[1] * (1 / T - 1 / T0) + c[2] * math.log(T / T0) + c[3] * (T - T0) + c[4] * (T * T - T0 * T0)
            + c[5] * (1 / T**2 - 1 / T0**2))


_y, _w = np.polynomial.legendre.leggauss(400)


@lru_cache(100000)
def j_integral(x):
    """J(x) and x J'(x) from the defining integral (Pitzer 1975), y from 0 to 60 with y = 60 s^3."""
    s = (_y + 1) / 2
    y = 60 * s**3
    w = _w / 2 * 180 * s**2
    q = x / y * np.exp(-y)
    j = x / 4 - 1 + np.sum(w * (1 - np.exp(-q)) * y * y) / x
    xj1 = x / 4 - np.sum(w * (1 - (1 + q) * np.exp(-q)) * y * y) / x
    return float(j), float(xj1)


def e_theta(zi, zj, I, A):
    if zi == zj or I <= 0:
        return 0.0, 0.0
    x = lambda a, b: 6 * a * b * A * math.sqrt(I)
    (jij, dij), (jii, dii), (jjj, djj) = j_integral(x(zi, zj)), j_integral(x(zi, zi)), j_integral(x(zj, zj))
    e = zi * zj / (4 * I) * (jij - jii / 2 - jjj / 2)
    return e, -e / I + zi * zj / (8 * I * I) * (dij - dii / 2 - djj / 2)


def g(x):
    return 2 * (1 - (1 + x) * math.exp(-x)) / x**2


def gp(x):
    return -2 * (1 - (1 + x + x * x / 2) * math.exp(-x)) / x**2


class Pitzer:
    """params: the content of src/data/pitzer.json; charges: {species: charge}."""

    def __init__(self, params, charges):
        self.z = charges
        key = lambda *s: tuple(sorted(s))
        self.pair = {key(p["cation"], p["anion"]): p for p in params["pairs"]}
        self.theta = {key(*p["ions"]): p["theta"] for p in params["theta"]}
        self.psi = {key(*p["ions"]): p["psi"] for p in params["psi"]}
        self.lam = {key(*p["species"]): p["lambda"] for p in params["lambda"]}
        self.zeta = {key(*p["species"]): p["zeta"] for p in params["zeta"]}

    def solve(self, m, T, A=None):
        """({species: ln gamma}, osmotic coefficient, ln of the activity of water)"""
        m = {s: v for s, v in m.items() if v > 0}
        key = lambda *s: tuple(sorted(s))
        A = a_phi(T) if A is None else A
        z = self.z
        c, a, n = [s for s in m if z[s] > 0], [s for s in m if z[s] < 0], [s for s in m if z[s] == 0]
        I = sum(v * z[s]**2 for s, v in m.items()) / 2
        Z = sum(v * abs(z[s]) for s, v in m.items())
        r = math.sqrt(I)
        F = -A * (r / (1 + 1.2 * r) + 2 / 1.2 * math.log(1 + 1.2 * r))
        osm = -A * r**3 / (1 + 1.2 * r)
        B, C = {}, {}
        for i in c:
            for j in a:
                p = self.pair.get(key(i, j))
                b0, b1, b2, c0 = (at(p.get(k, [0]), T) for k in ("beta0", "beta1", "beta2", "Cphi")) if p else (0, 0, 0, 0)
                two = abs(z[i]) >= 2 and abs(z[j]) >= 2
                a1, a2 = (1.4, 12.0) if two else (2.0, 12.0)
                B[i, j] = b0 + b1 * g(a1 * r) + b2 * g(a2 * r)
                C[i, j] = c0 / (2 * math.sqrt(abs(z[i] * z[j])))
                F += m[i] * m[j] * (b1 * gp(a1 * r) + b2 * gp(a2 * r)) / I
                osm += m[i] * m[j] * (b0 + b1 * math.exp(-a1 * r) + b2 * math.exp(-a2 * r) + Z * C[i, j])
        phi = {}
        for group in (c, a):
            for k, i in enumerate(group):
                for j in group[k + 1:]:
                    e, e1 = e_theta(abs(z[i]), abs(z[j]), I, A)
                    th = at(self.theta.get(key(i, j), [0]), T)
                    phi[key(i, j)] = th + e
                    F += m[i] * m[j] * e1
                    osm += m[i] * m[j] * (th + e + I * e1)
        psi = lambda *s: at(self.psi.get(key(*s), [0]), T)
        lam = lambda *s: at(self.lam.get(key(*s), [0]), T)
        zet = lambda *s: at(self.zeta.get(key(*s), [0]), T)
        for x, y in ((c, a), (a, c)):
            for k, i in enumerate(x):
                for j in x[k + 1:]:
                    osm += m[i] * m[j] * sum(m[q] * psi(i, j, q) for q in y)
        for k in n:
            osm += m[k]**2 * lam(k, k) / 2 + sum(m[k] * m[s] * lam(k, s) for s in c + a)
            osm += sum(m[k] * m[i] * m[j] * zet(k, i, j) for i in c for j in a)
        csum = sum(m[i] * m[j] * C[i, j] for i in c for j in a)
        lg = {}
        for own, other in ((c, a), (a, c)):
            for i in own:
                v = z[i]**2 * F + abs(z[i]) * csum
                for j in other:
                    k = (i, j) if own is c else (j, i)
                    v += m[j] * (2 * B[k] + Z * C[k])
                for q in own:
                    if q != i:
                        v += m[q] * (2 * phi[key(i, q)] + sum(m[j] * psi(i, q, j) for j in other))
                v += sum(m[j] * m[k] * psi(i, j, k) for x, j in enumerate(other) for k in other[x + 1:])
                v += sum(2 * m[k] * lam(k, i) + sum(m[k] * m[j] * zet(k, i, j) for j in other) for k in n)
                lg[i] = v
        for k in n:
            lg[k] = 2 * m[k] * lam(k, k) + sum(2 * m[s] * lam(k, s) for s in c + a) + sum(m[i] * m[j] * zet(k, i, j) for i in c for j in a)
        tot = sum(m.values())
        osmotic = 1 + 2 * osm / tot
        return lg, osmotic, -osmotic * MW * tot


# ---- comparison with measured and evaluated values --------------------------------------------------------------------
def load():
    from electrolyte_data import CHARGES
    return Pitzer(json.loads((ROOT / "src/data/pitzer.json").read_text()), CHARGES)


def load_survey():
    """The same with the original numbers of pitzer.dat everywhere"""
    from electrolyte_data import CHARGES, with_survey
    return Pitzer(with_survey(json.loads((ROOT / "src/data/pitzer.json").read_text())), CHARGES)


def sulfuric(model, m, T=T0):
    """H2SO4 of molality m: H+, HSO4-, SO4-2 from the dissociation of HSO4-; (molalities, phi, gamma) with phi and gamma for
    full dissociation into three ions, as the tables print them."""
    ions = json.loads((ROOT / "src/data/ions.json").read_text())
    k = next(r for r in ions["reactions"] if r["id"] == "sulfate-2")
    lk = -k["pK"] * math.log(10) - k["dH_J_mol"] / R * (1 / T - 1 / T0) + k["dCp_J_molK"] / R * (T0 / T - 1 + math.log(T / T0))

    def state(s):
        n = {"H+": m + s, "HSO4-": m - s, "SO4-2": s}
        return n, model.solve(n, T)

    def f(s):
        n, (lg, _, _) = state(s)
        return sum(k * (math.log(n[i]) + lg[i]) for i, k in (("H+", 1), ("SO4-2", 1), ("HSO4-", -1))) - lk

    n, (lg, phi, law) = state(brentq(f, 1e-9 * m, m * (1 - 1e-9), xtol=1e-14))
    return n, -law / (3 * MW * m), math.exp((2 * (math.log(n["H+"]) + lg["H+"] - math.log(2 * m)) + math.log(n["SO4-2"]) + lg["SO4-2"] - math.log(m)) / 3)


def molalities(salts):
    from electrolyte_data import nu
    m = {}
    for s, v in salts.items():
        c, a, nc, na = nu(s)
        m[c] = m.get(c, 0) + nc * v
        m[a] = m.get(a, 0) + na * v
    return m


def measured(model):
    """Every ThermoML set as deviations of the osmotic coefficient (or of the mean activity coefficient), in percent, with T and
    the ionic strength. A water activity, a vapour pressure or a boiling point is first turned into an osmotic coefficient, with the
    fugacity coefficients of water's vapour left out (below 0.5 % of phi at 1 atm)."""
    from electrolyte_data import nu
    out = []
    for s in json.loads((DATA / "thermoml_sets.json").read_text())["sets"]:
        rows = []
        for r in s["rows"]:
            q = dict(zip(s["columns"], r))
            salts = {k: q[k] for k in s["salts"] if q[k] > 0}
            if not salts:
                continue
            m = molalities(salts)
            tot = sum(m.values())
            I = sum(v * model.z[i]**2 for i, v in m.items()) / 2
            T = q["value"] if s["property"].startswith("Boiling") else q["T_K"]
            lg, phi, law = model.solve(m, T)
            if s["property"].startswith("Mean ionic"):
                c, a, nc, na = nu(s["salts"][0])
                rows.append((T, I, math.exp((nc * lg[c] + na * lg[a]) / (nc + na)) / q["value"] - 1, 0.0, q))
                continue
            if s["property"].startswith("Osmotic"):
                f, u = q["value"], 0.0
            elif "activity" in s["property"]:
                f, u = -math.log(q["value"]) / (MW * tot), 0.002 / (MW * tot)
            else:   # a vapour pressure at T, or the boiling point at P
                p = q["value"] if not s["property"].startswith("Boiling") else q["P_kPa"]
                ps = PropsSI("P", "T", T, "Q", 0, "Water") / 1000
                f, u = -math.log(p / ps) / (MW * tot), 0.005 / (MW * tot)
            rows.append((T, I, phi / f - 1, math.exp(law) / math.exp(-f * MW * tot) - 1, q))
        out.append((s, rows))
    return out


def show(model):
    pairs = json.loads((ROOT / "src/data/pitzer.json").read_text())["pairs"]
    reach = {(p["cation"], p["anion"]): p.get("I_max", 0) for p in pairs}
    print("ThermoML sets (never fitted): deviation of phi or gamma in %, and of the water activity in %, by temperature")
    for s, rows in measured(model):
        from electrolyte_data import SALT_IONS
        top = max(reach[SALT_IONS[x]] for x in s["salts"])
        print(f"{'+'.join(s['salts']):18} up to I = {top:g}  {s['property'][:24]:24} {s['doi']} #{s['set']}")
        for lo, hi in ((250, 288), (288, 308.2), (308.2, 335), (335, 375), (375, 480)):
            sel = [r for r in rows if lo <= r[0] < hi and 0.3 < r[1] <= top]
            if sel:
                d = np.array([r[2] for r in sel]) * 100
                w = np.array([r[3] for r in sel]) * 100
                print(f"     {lo - 273:4.0f} to {hi - 273:4.0f} degC  n {len(sel):3}  I to {max(r[1] for r in sel):5.1f}  mean |dev| {np.abs(d).mean():5.2f}  bias {d.mean():+5.2f}  largest {np.abs(d).max():6.2f}   a_w {np.abs(w).mean():5.2f}, largest {np.abs(w).max():5.2f}")
    print("H2SO4 against Staples 1981 (phi, gamma):")
    for m, phi, gam in json.loads((DATA / "activity_25C.json").read_text())["salts"]["H2SO4"]["rows"]:
        n, f, y = sulfuric(model, m)
        print(f"     {m:4} {f:.4f} {phi:.4f} {100 * (f / phi - 1):+.2f} %   {y:.4f} {gam:.4f} {100 * (y / gam - 1):+.2f} %   HSO4- {n['HSO4-']:.3f}")


# ---- mixtures: PHREEQC and this reference, stored for test/electrolytes.test.js ------------------------------------------
MIXTURES = [   # name, temperature (degC), totals of a PHREEQC solution (mol/kg)
    ("brine with calcium and sulfate", 25, {"Na": 2, "K": 0.5, "Ca": 0.02, "Cl": 2.34, "S(6)": 0.1}, 7),
    ("the same at 60 degC", 60, {"Na": 2, "K": 0.5, "Ca": 0.02, "Cl": 2.34, "S(6)": 0.1}, 7),
    ("sodium sulfate and sulfuric acid", 25, {"Na": 2, "S(6)": 2}, "charge"),
    ("sodium sulfate and caustic", 25, {"Na": 3, "S(6)": 1}, "charge"),
    ("hydrochloric acid, NaCl and KCl", 25, {"Na": 1, "K": 1, "Cl": 4}, "charge"),
    ("carbonate, bicarbonate, chloride", 25, {"Na": 2, "K": 0.5, "Cl": 0.5, "C(4)": 1.5}, "charge"),
    ("the same at 50 degC", 50, {"Na": 2, "K": 0.5, "Cl": 0.5, "C(4)": 1.5}, "charge"),
    ("CO2 in brine", 25, {"Na": 3, "Cl": 3, "C(4)": 0.5}, 4),
    ("calcium chloride and NaCl at 100 degC", 100, {"Na": 1, "Ca": 2, "Cl": 5}, 7),
    ("potassium hydroxide and KCl", 25, {"K": 3, "Cl": 1}, "charge"),
    ("magnesium and lithium salts with bromide", 25, {"Mg": 1, "Li": 1, "Cl": 1.5, "Br": 0.5, "S(6)": 0.5}, 7),
]


def phreeqc(exe, dat):
    """The mixtures run with PHREEQC and pitzer.dat; molalities of the true species, ln gamma and ln a_w as it prints them.
    The file is used as the Survey ships it."""
    from electrolyte_data import CHARGES
    out = []
    for name, t, totals, ph in MIXTURES:
        species = [s for s in CHARGES if s not in ("NH4+", "NO3-", "NH3")]
        text = ["PITZER", " -macinnes false", "SOLUTION 1", f" temp {t}", " units mol/kgw", " pH 7 charge" if ph == "charge" else f" pH {ph}",
                *[f" {k} {v}" + (" charge" if ph != "charge" and k == "Cl" else "") for k, v in totals.items()],
                "SELECTED_OUTPUT", " -file out.sel", " -reset false", " -high_precision true", "USER_PUNCH", " -headings aw " + " ".join(f"m{i} g{i}" for i in range(len(species))),
                ' 10 PUNCH LA("H2O") * LOG(10)', *[f' {20 + i} PUNCH MOL("{s}"), LG("{s}") * LOG(10)' for i, s in enumerate(species)], "END"]
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "in").write_text("\n".join(text) + "\n")
            done = subprocess.run([str(Path(exe).resolve()), "in", "out", str(Path(dat).resolve())], cwd=d, capture_output=True, text=True, timeout=60)
            if done.returncode:
                sys.exit(f"PHREEQC failed on {name}: {(Path(d) / 'out').read_text()[-1500:]}")
            v = [float(x) for x in (Path(d) / "out.sel").read_text().splitlines()[-1].split()]

        mol = {s: v[1 + 2 * i] for i, s in enumerate(species) if v[1 + 2 * i] > 1e-30}
        out.append({"name": name, "T_K": t + 273.15, "molality": mol, "phreeqc": {"ln_a_w": v[0], "ln_gamma": {s: v[2 + 2 * i] for i, s in enumerate(species) if s in mol}}})

    return out


def compare(model, cases, original=None):
    for c in cases:
        lg, phi, law = model.solve(c["molality"], c["T_K"])
        c["reference"] = {"ln_a_w": law, "osmotic": phi, "ln_gamma": lg}
        if "phreeqc" in c:
            lg, _, law = original.solve(c["molality"], c["T_K"])   # the equations, with the numbers PHREEQC has
            d = {s: lg[s] - v for s, v in c["phreeqc"]["ln_gamma"].items()}
            s = max(d, key=lambda k: abs(d[k]))
            print(f"  {c['name']:42} largest difference of ln gamma from PHREEQC {d[s]:+.5f} ({s}), of ln a_w {law - c['phreeqc']['ln_a_w']:+.6f}")
    return cases


LOG_K = {  # pitzer.dat of PHREEQC 3.8.6: A + B T + C/T + D log10 T + E/T^2 + F T^2
    "halite": ([159.605, 8.4294e-2, -3975.6, -66.857, 0, -4.9364e-5], {"Na+": 1, "Cl-": 1}, 0),
    "gypsum": ([82.381, 0, -3804.5, -29.9952, 0, 0], {"Ca+2": 1, "SO4-2": 1}, 2)}


def solubility(model, crystal, brine, T):
    """mol/kg of a crystal that dissolve in a brine {ion: mol/kg}"""
    (a, b, c, d, e, f), ions, water = LOG_K[crystal]
    lk = (a + b * T + c / T + d * math.log10(T) + e / T**2 + f * T * T) * math.log(10)

    def miss(u):
        m = {**brine, **{i: brine.get(i, 0) + k * math.exp(u) for i, k in ions.items()}}
        lg, _, law = model.solve(m, T)
        return sum(k * (math.log(m[i]) + lg[i]) for i, k in ions.items()) + water * law - lk

    return math.exp(brentq(miss, math.log(1e-5), math.log(9.0)))


def refits():
    """Every pair tried for a refit: the Survey's numbers against the refit, on the table and on what was not fitted (percent,
    average / bias / largest)."""
    from electrolyte_data import CHARGES, REFIT, SALT_IONS, model_values, refit, with_survey
    tables = json.loads((DATA / "activity_25C.json").read_text())["salts"]
    base = with_survey(json.loads((ROOT / "src/data/pitzer.json").read_text()))
    crystals = json.loads((DATA / "thermoml_sets.json").read_text())["solubility"]
    st = lambda v: f"{np.abs(v).mean():6.2f} / {np.mean(v):+6.2f} / {np.abs(v).max():6.2f}"
    for salt, top in {**REFIT, "CaCl2": 5, "Na2SO4": 4, "K2SO4": 0.692, "Li2SO4": 3}.items():
        docs = [base, refit(base, salt, tables[salt], top)] if salt != "CaCl2" else [base] + [refit(base, salt, tables[salt], t) for t in (4, 5, 6)]
        models = [Pitzer(d, CHARGES) for d in docs]
        print(f"## {salt}: {'refitted' if salt in REFIT else 'the Survey kept'}; columns: Survey, refit to {top if salt != 'CaCl2' else '4, 5, 6'} mol/kg")
        for name, lo, hi in (("table to 4 mol/kg", 0, 4), ("table above 4", 4.01, 99)):
            rows = [r for r in tables[salt]["rows"] if lo < r[0] <= hi and r[2]]
            if rows:
                print(f"   gamma, {name:42}", "   ".join(st([100 * (model_values(M, salt, m)[1] / g - 1) for m, _, g in rows]) for M in models))
        cols = [measured(M) for M in models]
        for k, (s, _) in enumerate(cols[0]):
            if salt not in s["salts"]:
                continue
            top_I = max(p.get("I_max", 0) for p in docs[0]["pairs"] if (p["cation"], p["anion"]) in [SALT_IONS[x] for x in s["salts"]])
            for lo, hi in ((250, 290), (290, 308.2), (308.2, 335), (335, 375)):
                sel = [[100 * r[2] for r in c[k][1] if lo <= r[0] < hi and 0.3 < r[1] <= top_I] for c in cols]
                if sel[0]:
                    print(f"   {'gamma' if s['property'].startswith('Mean') else 'phi':5} {'+'.join(s['salts']):13} {s['doi'][-20:]:21}{lo - 273:4.0f} to {hi - 273:3.0f} C", "   ".join(st(v) for v in sel))
        for c in crystals:
            if c["brine"] == salt:
                print(f"   {c['crystal']} in {salt}, {c['doi'][-14:]:28}", "   ".join(st([100 * (solubility(M, c["crystal"], molalities({salt: m}), T) / v - 1) for T, m, v in c["rows"]]) for M in models))


def main():
    if "--refits" in sys.argv:
        refits()
        return
    model = load()
    old = json.loads(FIXTURE.read_text())["mixtures"] if FIXTURE.exists() else []
    if "--phreeqc" in sys.argv:
        k = sys.argv.index("--phreeqc")
        old = phreeqc(sys.argv[k + 1], sys.argv[k + 2])
    print("Mixtures: this reference against PHREEQC 3.8.6")
    old = compare(model, old, load_survey())
    # solutions PHREEQC's file has no numbers for: this reference alone
    own = [{"name": n, "T_K": T, "molality": m} for n, T, m in (
        ("ammonium sulfate, nitrate and chloride", 298.15, {"NH4+": 4, "SO4-2": 1, "NO3-": 1, "Cl-": 1}),
        ("nitric acid and sodium nitrate", 298.15, {"H+": 1, "Na+": 2, "NO3-": 3}),
        ("dissolved CO2, zeta and lambda", 298.15, {"Na+": 2, "SO4-2": 1, "CO2": 0.3}))]
    compare(model, own)
    if "--write" in sys.argv:
        doc = {"about": "Mixtures of ions in water for test/electrolytes.test.js, made by validation/python/reference_pitzer.py. phreeqc: PHREEQC 3.8.6 with pitzer.dat as the U.S. Geological Survey ships it (compare with the numbers under survey in pitzer.json), single-ion coefficients unscaled; reference: the Python reference with pitzer.json as it is. Molality in mol/kg.",
               "mixtures": old, "own": own,
               "A_phi": {str(t): a_phi(t + 273.15) for t in (0, 25, 60, 100, 150)}}
        FIXTURE.write_text(json.dumps(doc, indent=1) + "\n")
    show(model)


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    main()
