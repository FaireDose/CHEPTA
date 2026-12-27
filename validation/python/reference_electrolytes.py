"""Electrolyte models against open measured values: the feasibility check of proposal 0035, kept as an independent
reference for the steps that build them. Not used by the engine; it writes no file.

    python validation/python/reference_electrolytes.py

Written from the published equations; no code of another program is copied.
 1. Pitzer's equations for one salt in water (as in PHREEQC and USGS WRI Report 88-4153), with the parameters of
    `pitzer.dat` of PHREEQC 3.8.6 (U.S. Geological Survey; User Rights Notice in doc/NOTICE: use, copy, modify and
    distribute without fee, with the notice).
 2. The symmetric electrolyte NRTL model (Song and Chen, Ind. Eng. Chem. Res. 48 (2009) 7788), its equations read in
    the open IDAES package 2.14.0 (eos/enrtl.py, BSD-type licence), NaCl and KCl parameters from the same package
    (examples/enrtl_H2O_NaCl_KCl.py).
 3. CO2 over aqueous monoethanolamine (MEA), two ways: (a) eNRTL with the parameters of Zhang et al. (2011) as printed
    in Tables B1, B4 and D1 to D6 of the accepted manuscript of Akula et al., AIChE J. (2022) (doi 10.1002/aic.17935,
    open copy OSTI 1963954); (b) two equilibrium constants on concentrations and no activity coefficients (the
    Kent-Eisenberg idea), numbers of IDAES 2.14.0, column_models/properties/MEA_solvent.py. For a comparison only:
    where IDAES has the constants of (b) from is not printed there, so they may not enter CHEPTA's data.
Compared with: Hamer and Wu, J. Phys. Chem. Ref. Data 1 (1972) 1047 (1:1 salts, 25 degC); Pitzer, Peiper and Busey,
J. Phys. Chem. Ref. Data 13 (1984) 1 (NaCl, Tables 5, A-1, A-8, A-9); both free NIST reprints, evaluated values; and the
CO2 pressures measured by Dugas and Rochelle, J. Chem. Eng. Data 56 (2011) 2187 (NIST ThermoML Archive, je101234t).
Units: mol/kg water, K, kPa.
"""
import math

import numpy as np
from scipy.optimize import brentq, least_squares

R, NA, QE, KB, EPS0 = 8.314462618, 6.02214076e23, 1.602176634e-19, 1.380649e-23, 8.8541878128e-12
MW_W, RHO, T0 = 0.01801528, 14.9, 298.15   # RHO: the closest-approach parameter of the eNRTL long-range term


# ---- 1. Pitzer, one 1:1 salt ------------------------------------------------------------------------------------------
def pitzer_11(m, b0, b1, c0, a_phi):
    """(mean activity coefficient, osmotic coefficient) of a 1:1 salt."""
    s = math.sqrt(m)
    f = -a_phi * (s / (1 + 1.2 * s) + 2 / 1.2 * math.log(1 + 1.2 * s))
    y = 2 * s
    g = 2 * b0 + 2 * b1 / y**2 * (1 - (1 + y - y * y / 2) * math.exp(-y))
    return math.exp(f + m * g + 1.5 * c0 * m * m), 1 - a_phi * s / (1 + 1.2 * s) + m * (b0 + b1 * math.exp(-y)) + m * m * c0


def with_t(c, T):
    """The temperature function of pitzer.dat."""
    c = list(c) + [0] * (6 - len(c))
    return (c[0] + c[1] * (1 / T - 1 / T0) + c[2] * math.log(T / T0) + c[3] * (T - T0) + c[4] * (T * T - T0 * T0)
            + c[5] * (1 / T**2 - 1 / T0**2))


PITZER_25 = {"NaCl": (0.07534, 0.2769, 1.48e-3), "KCl": (0.04808, 0.2168, -7.88e-4), "HCl": (0.1775, 0.2945, 0.0008),
             "NaOH": (0.0864, 0.253, 0.0044), "KOH": (0.1298, 0.32, 0.0041), "LiCl": (0.1494, 0.3074, 0.00359)}
NACL_T = ((7.534e-2, 9598.4, 35.48, -5.8731e-2, 1.798e-5, -5e5), (0.2769, 1.377e4, 46.8, -6.9512e-2, 2e-5, -7.4823e5),
          (1.48e-3, -120.5, -0.2081, 0, 1.166e-7, 11121))


def log_k_halite(T):
    return 159.605 + 8.4294e-2 * T - 3975.6 / T - 66.857 * math.log10(T) - 4.9364e-5 * T * T


# Pitzer, Peiper and Busey 1984 at 1 bar: A_phi (Table A-1), gamma (A-8), phi (A-9), saturation molality (Table 5)
PPB = {0: (0.3767, {1: 0.635, 3: 0.655, 6: 0.908}, {1: 0.917, 3: 1.005, 6: 1.258}, 6.097),
       25: (0.3915, {1: 0.657, 3: 0.714, 6: 0.987}, {1: 0.935, 3: 1.045, 6: 1.272}, 6.146),
       50: (0.4103, {1: 0.657, 3: 0.726, 6: 0.989}, {1: 0.942, 3: 1.057, 6: 1.264}, 6.275),
       100: (0.4606, {1: 0.622, 3: 0.676, 6: 0.868}, {1: 0.933, 3: 1.043, 6: 1.211}, 6.680)}

# Hamer and Wu 1972: B* and the coefficients of log10 gamma = -0.5108 sqrt(m)/(1 + B* sqrt(m)) + beta m + C m2 + ...
HAMER_WU = {"NaCl": (1.4495, (2.0442e-2, 5.7927e-3, -2.8860e-4)), "KCl": (1.295, (7.0e-5, 3.5990e-3, -1.9540e-4)),
            "HCl": (1.525, (1.0494e-1, 6.5360e-3, -4.2058e-4, -4.0700e-6, 5.2580e-7)),
            "HNO3": (1.5824, (6.2432e-2, -1.3137e-3, -1.2866e-5, 4.9168e-7)),
            "NaNO3": (1.30, (-4.65e-2, 9.4e-3, -1.51e-3, 1.05e-4)),
            "KOH": (1.15, (1.0e-1, 2.6270e-3, -1.3e-4, 1.7e-7)),
            "LiCl": (1.305, (1.1603e-1, -7.7726e-3, 2.9279e-3, -3.1953e-4, 1.4068e-5, -2.2498e-7))}
NACL_TABLE = {0.1: (0.779, 0.933), 0.2: (0.734, 0.924), 0.5: (0.681, 0.921), 1: (0.657, 0.936), 2: (0.668, 0.984),
              3: (0.714, 1.045), 4: (0.783, 1.116), 5: (0.874, 1.191), 6: (0.986, 1.270)}   # Table 16: gamma, phi
NAOH_TABLE = {0.1: 0.775, 0.2: 0.731, 0.5: 0.685, 1: 0.674, 2: 0.714, 3: 0.794, 4: 0.911, 5: 1.076, 6: 1.302}  # Table 19


def hamer_wu(salt, m):
    if salt == "NaOH":
        return NAOH_TABLE[m]
    b, c = HAMER_WU[salt]
    s = math.sqrt(m)
    return 10 ** (-0.5108 * s / (1 + b * s) + sum(v * m ** (i + 1) for i, v in enumerate(c)))


# ---- 2. Symmetric eNRTL, general --------------------------------------------------------------------------------------
class Enrtl:
    """charges {species: z}; tau(i, j, T) for molecule-molecule, molecule-salt and salt-molecule, a salt written as the
    pair (cation, anion). alpha 0.2 everywhere; salt-salt tau 0. Reference: infinite dilution in `water` for ions and
    for the molecules in `solutes`, the pure liquid for the others."""

    def __init__(self, charges, tau, eps, volume, molar_mass, water="W", solutes=(), born=False):
        self.z, self.tau, self.eps, self.vol, self.mm = charges, tau, eps, volume, molar_mass
        self.water, self.solutes, self.born = water, solutes, born
        self.mol = [s for s, q in charges.items() if q == 0]
        self.cat = [s for s, q in charges.items() if q > 0]
        self.an = [s for s, q in charges.items() if q < 0]

    def local(self, x, T, y):
        """ln gamma of the local-composition term, y the charge fractions of cations and of anions."""
        al = 0.2
        X = {s: x[s] * (abs(self.z[s]) or 1) for s in self.z}
        G, t = {}, {}

        def put(i, j, g):
            G[i, j], t[i, j] = g, -math.log(g) / al

        for m in self.mol:
            for n in self.mol:
                put(m, n, 1.0 if m == n else math.exp(-al * self.tau(m, n, T)))
            for own, other, order in ((self.cat, self.an, 1), (self.an, self.cat, -1)):
                for i in own:
                    pair = [(k, (i, k)[::order]) for k in other]
                    put(m, i, sum(y[k] * math.exp(-al * self.tau(m, p, T)) for k, p in pair))
                    put(i, m, sum(y[k] * math.exp(-al * self.tau(p, m, T)) for k, p in pair))
        for c in self.cat:
            for a in self.an:
                put(c, a, 1.0)
                put(a, c, 1.0)
        near = {j: list(self.z) if j in self.mol else self.mol + (self.an if j in self.cat else self.cat) for j in self.z}
        D = {j: sum(X[i] * G[i, j] for i in near[j]) for j in self.z}
        S = {j: sum(X[i] * G[i, j] * t[i, j] for i in near[j]) for j in self.z}
        return {i: (abs(self.z[i]) or 1) * (S[i] / D[i] + sum(X[j] * G[i, j] / D[j] * (t[i, j] - S[j] / D[j])
                                                              for j in self.z if i in near[j])) for i in self.z}

    def charge_fractions(self, x):
        out = {}
        for group in (self.cat, self.an):
            tot = sum(x[s] * abs(self.z[s]) for s in group)
            out.update({s: x[s] * abs(self.z[s]) / tot if tot > 0 else 1 / len(group) for s in group})
        return out

    def ln_gamma(self, x, T):
        y = self.charge_fractions(x)
        g = self.local(x, T, y)
        g0 = self.local({s: float(s == self.water) for s in self.z}, T, y)
        solvents = [s for s in self.mol if s not in self.solutes]
        tot = sum(x[s] for s in solvents)
        f = {s: x[s] / tot for s in solvents}
        eps, v = self.eps(T), self.vol(T)
        mass = sum(f[s] * self.mm[s] for s in solvents)
        es = sum(f[s] * self.mm[s] / mass * eps[s] for s in solvents)
        q = QE**2 / (4 * math.pi * EPS0 * KB * T)
        A = math.sqrt(2 * math.pi * NA / sum(f[s] * v[s] for s in solvents)) * (q / es) ** 1.5 / 3
        I = 0.5 * sum(x[s] * self.z[s] ** 2 for s in self.z)
        r = math.sqrt(I)
        out = {}
        for s, z in self.z.items():
            if z:
                z = abs(z)
                out[s] = g[s] - g0[s] - A * (2 * z * z / RHO * math.log(1 + RHO * r) + (z * z * r - 2 * I * r) / (1 + RHO * r))
                if self.born:   # transfer from water to the mixed solvent, ion radius 3 angstrom
                    out[s] += q * z * z / (2 * 3e-10) * (1 / es - 1 / eps[self.water])
            else:
                out[s] = g[s] + 2 * A * I * r / (1 + RHO * r) - (g0[s] if s in self.solutes else 0)
        return out


def enrtl_11(m, tau_w_ca, tau_ca_w):
    model = Enrtl({"W": 0, "c": 1, "a": -1}, lambda i, j, T: tau_w_ca if i == "W" else tau_ca_w,
                  lambda T: {"W": 78.54}, lambda T: {"W": MW_W / 997.05}, {"W": MW_W})
    n = 1 / MW_W + 2 * m
    x = {"W": 1 / MW_W / n, "c": m / n, "a": m / n}
    g = model.ln_gamma(x, T0)
    return math.exp(g["c"]) / (1 + 2 * m * MW_W), -(math.log(x["W"]) + g["W"]) / (2 * m * MW_W)


# ---- 3. CO2 over aqueous MEA ------------------------------------------------------------------------------------------
IONS = {"MEAH+": 1, "MEACOO-": -1, "HCO3-": -1}
MM = {"W": 18.02, "M": 61.08}
TAU = {("M", "W"): (1.5201, -910.30), ("W", "M"): (0.1559, 110.80),
       ("W", ("MEAH+", "MEACOO-")): (6.732, -9.2407), (("MEAH+", "MEACOO-"), "W"): (-3.1628, 39.498),
       ("W", ("MEAH+", "HCO3-")): (8.5721, 0.0), (("MEAH+", "HCO3-"), "W"): (-4.0092, 0.0)}


def tau_mea(i, j, T):
    if (i, j) in TAU:
        a, b = TAU[i, j]
        return a + b / T
    return -4.0 if isinstance(i, tuple) else 8.0 if isinstance(j, tuple) else 0.0


def litre_per_kg(T):
    return {"W": 1 / (-3.2484e-6 * T * T + 1.65e-3 * T + 0.793), "M": 1 / (-5.35162e-7 * T * T - 4.51417e-4 * T + 1.19451)}


MEA = Enrtl({"W": 0, "M": 0, "CO2": 0, **IONS}, tau_mea,
            lambda T: {"W": 78.51 + 31989 * (1 / T - 1 / 298.0), "M": 31.07 + 15128 * (1 / T - 1 / 298.15)},
            lambda T: {s: v * MM[s] * 1e-6 for s, v in litre_per_kg(T).items()}, MM, solutes=("CO2",), born=True)


def henry_water(T):   # Pa, mole fraction
    return math.exp(170.713 - 8477.7 / T - 21.957 * math.log(T) + 0.00578 * T)


def gibbs(T, A, B, C, D, G, H):
    t = T / T0
    return (G * t + H * (1 - t) + A * T0 * (t - 1 - t * math.log(t)) - B * T0**2 / 2 * (t - 1) ** 2
            - C * T0**3 / 6 * (t - 1) ** 2 * (t + 2) - D * T0**4 / 12 * (t - 1) ** 2 * (t * t + 2 * t + 3))


def mea_ln_k(T):
    """ln K of 2 MEA + CO2 = MEAH+ + MEACOO- and MEA + CO2 + H2O = MEAH+ + HCO3-, mole fractions."""
    up = R * T0 * math.log(55.51)   # from molality to mole fraction
    p_w = math.exp(73.649 - 7258.2 / T - 7.3037 * math.log(T) + 4.1653e-6 * T * T)
    p_m = 1e3 * math.exp(165.87 - 13492 / T - 21.9 * math.log(T) + 1.38e-5 * T * T)
    rt = R * T
    g = {"W": gibbs(T, 32.22, 1.923e-3, 10.548e-6, -3.594e-9, -228590, -241820) + rt * math.log(p_w / 101325),
         "M": gibbs(T, 13.207, 0.28158, -0.1513e-3, 3.1287e-8, -103300, -206700) + rt * math.log(p_m / 101325),
         "CO2": gibbs(T, 19.795, 7.3437e-2, -5.6019e-5, 1.7153e-8, -394370, -393510) + rt * math.log(henry_water(T) / 101325),
         "MEAH+": gibbs(T, 739.0, -1.63, 0, 0, -189620 + up, -331640),
         "MEACOO-": gibbs(T, -5.98e-4, 4.23e-2, 0, 0, -492990 + up, -707470),
         "HCO3-": gibbs(T, -29.26, 0, 0, 0, -586770 + up, -691990)}
    return (-(g["MEAH+"] + g["MEACOO-"] - 2 * g["M"] - g["CO2"]) / rt,
            -(g["MEAH+"] + g["HCO3-"] - g["M"] - g["CO2"] - g["W"]) / rt)


def speciate(n_m, n_c, residual):
    """Free CO2 and free MEA from two residuals; the balances of MEA, CO2 and charge hold exactly."""
    def f(u):
        c, m = math.exp(u[0]), math.exp(u[1])
        h = n_c - c             # MEAH+ = MEACOO- + HCO3- (charge) = the bound CO2
        x = n_m - m - h         # MEACOO-
        b = h - x               # HCO3-
        if min(h, x, b) <= 0:
            return [50.0 * (1 + max(0, -h, -x, -b))] * 2
        f.n = {"M": m, "CO2": c, "MEAH+": h, "MEACOO-": x, "HCO3-": b}
        return residual(f.n)

    best = None
    for share in (0.02, 0.05, 0.1, 0.2, 0.4, 0.6):
        for free in (1e-5, 1e-4, 1e-2):
            m = n_m - n_c * (1 - free) * (2 - share)
            if m <= 0:
                continue
            r = least_squares(f, [math.log(n_c * free), math.log(m)], xtol=1e-14, ftol=1e-14, gtol=1e-14)
            if best is None or r.cost < best.cost:
                best = r
    if best is None or best.cost > 1e-10:
        raise RuntimeError("the speciation did not converge")
    f(best.x)
    return f.n


def p_co2_enrtl(loading, T, wt):
    """kPa of CO2 over MEA of mass fraction wt (without CO2), and the share of the bound CO2 held as carbamate."""
    n_m, n_w = wt / MM["M"], (1 - wt) / MM["W"]
    k1, k2 = mea_ln_k(T)

    def activities(n):
        full = {"W": n_w - n["HCO3-"], **n}
        tot = sum(full.values())
        x = {s: v / tot for s, v in full.items()}
        g = MEA.ln_gamma(x, T)
        return x, g, {s: math.log(x[s]) + g[s] for s in x}

    def residual(n):
        a = activities(n)[2]
        return [a["MEAH+"] + a["MEACOO-"] - 2 * a["M"] - a["CO2"] - k1,
                a["MEAH+"] + a["HCO3-"] - a["M"] - a["CO2"] - a["W"] - k2]

    n = speciate(n_m, loading * n_m, residual)
    x, g, _ = activities(n)
    # Henry's constant of the mixed solvent (Akula et al., eqs. 27, 28, D2 to D6)
    y = {"MEAH+": 1.0, "MEACOO-": 1.0, "HCO3-": 0.0}
    inf = {s: MEA.local({q: float(q == s) for q in MEA.z}, T, y)["CO2"] for s in "WM"}
    fm = x["M"] / (x["M"] + x["W"])
    wm = fm / (fm + (1 - fm) / (8.7105 - 1.324 * math.log(T)))
    ln_h = (1 - wm) * (math.log(henry_water(T)) - inf["W"]) + wm * (math.log(6.6434e8 * math.exp(-896.5 / T)) - inf["M"])
    return x["CO2"] * math.exp(g["CO2"] + inf["W"] + ln_h) / 1e3, n["MEACOO-"] / (loading * n_m)


def p_co2_simple(loading, T, wt):
    """kPa of CO2: two constants on concentrations (kmol/m3), Henry's constant of the solvent, no activity coefficients."""
    t = T - 273.15
    h_w = 3.52e6 * math.exp(-2113 / T)
    h_m = 2.448e5 * math.exp(-1348 / T) * h_w / (8.449e6 * math.exp(-2283 / T))
    lwm = 1.70981 + 0.03972 * t - 4.3e-4 * t * t - 2.20377 * (1 - wt)
    h = math.exp(wt * math.log(h_m) + (1 - wt) * math.log(h_w) + wt * (1 - wt) * lwm)   # Pa m3/mol
    k1 = 233.4 - 3410 / T - 36.8 * math.log(T)
    k2 = 176.72 - 2909 / T - 28.46 * math.log(T)
    v = litre_per_kg(T)
    vol = (1 - wt) * v["W"] + wt * v["M"]
    m0, w = wt / MM["M"] * 1000 / vol, (1 - wt) / MM["W"] * 1000 / vol
    n = speciate(m0, loading * m0, lambda c: [
        math.log(c["MEAH+"] * c["MEACOO-"] / (c["CO2"] * c["M"] ** 2)) - k1,
        math.log(c["MEAH+"] * c["HCO3-"] / (c["CO2"] * c["M"] * w)) - k2])
    return n["CO2"] * h


# T (K), CO2 and MEA (mol/kg water), p(CO2) (kPa): Dugas and Rochelle 2011, set 1 of the ThermoML record
DUGAS = """313.15 1.764 7 .0157|313.15 2.079 9 .0104|313.15 2.457 7 .077|313.15 2.871 11 .014|313.15 2.916 9 .034|313.15 3.024 7 .465
313.15 3.276 13 .0123|313.15 3.438 9 .107|313.15 3.472 7 4.216|313.15 3.883 11 .067|313.15 3.969 9 .417|313.15 4.464 9 5.354
313.15 4.708 11 .434|313.15 4.836 13 .084|313.15 5.071 11 1.509|313.15 5.655 13 .491|313.15 6.526 13 8.792|333.15 1.764 7 .109
333.15 2.079 9 .061|333.15 2.457 7 .66|333.15 2.871 11 .096|333.15 2.916 9 .263|333.15 3.024 7 3.434|333.15 3.276 13 .1
333.15 3.438 9 .892|333.15 3.472 7 16.157|333.15 3.883 11 .634|333.15 3.969 9 2.862|333.15 4.464 9 21.249|333.15 4.708 11 3.463
333.15 4.836 13 .694|333.15 5.071 11 8.171|333.15 5.655 13 3.859|333.15 6.526 13 29.427|353.15 1.897 7 1.053|353.15 2.385 9 .979
353.15 2.562 7 4.443|353.15 2.816 11 .86|353.15 3.204 9 4.797|353.15 3.302 13 .873|353.15 3.949 11 3.923|353.15 4.615 13 3.964
373.1 1.897 7 5.297|373.1 2.385 9 4.94|373.1 2.562 7 19.008|373.1 2.816 11 4.274|373.1 3.204 9 21.534|373.1 3.302 13 3.876
373.1 3.949 11 18.657|373.1 4.615 13 18.406"""


def percent(v):
    return f"average {100 * np.mean(np.abs(v)):.2f} %, largest {100 * np.max(np.abs(v)):.2f} %"


def factors(v):
    v = np.array(v)
    return (f"{len(v)} points, average factor {math.exp(np.abs(v).mean()):.2f}, largest {math.exp(np.abs(v).max()):.2f}, "
            f"within 30 %: {int((np.abs(np.exp(v) - 1) < 0.3).sum())}")


def main():
    print("1. NaCl at 25 degC: m, gamma (Hamer-Wu, Pitzer, eNRTL), phi (Hamer-Wu, Pitzer, eNRTL)")
    dev = {"Pitzer gamma": [], "Pitzer phi": [], "eNRTL gamma": [], "eNRTL phi": []}
    for m, (g, phi) in NACL_TABLE.items():
        p, e = pitzer_11(m, *PITZER_25["NaCl"], 0.3915), enrtl_11(m, 9.0234, -4.5916)
        print(f"   {m:4} {g:.3f} {p[0]:.3f} {e[0]:.3f}   {phi:.3f} {p[1]:.3f} {e[1]:.3f}")
        for k, v in zip(dev, (p[0] / g - 1, p[1] / phi - 1, e[0] / g - 1, e[1] / phi - 1)):
            dev[k].append(v)
    for k, v in dev.items():
        print(f"   {k}: {percent(v)}")
    h = 1e-4   # Gibbs-Duhem: d ln a_w = -2 m Mw d ln(m gamma); a check of the eNRTL code
    aw = [-2 * m * MW_W * enrtl_11(m, 9.0234, -4.5916)[1] for m in (2 - h, 2 + h)]
    ag = [math.log(m * enrtl_11(m, 9.0234, -4.5916)[0]) for m in (2 - h, 2 + h)]
    print(f"   Gibbs-Duhem at 2 mol/kg (should be 1): {-(aw[1] - aw[0]) / (2 * 2 * MW_W * (ag[1] - ag[0])):.6f}")

    print("2. NaCl with temperature, Pitzer against Pitzer, Peiper and Busey 1984 (in brackets)")
    for t, (a, gam, phi, sat) in PPB.items():
        T = t + 273.15
        par = [with_t(c, T) for c in NACL_T]
        ms = brentq(lambda m: 2 * math.log10(m * pitzer_11(m, *par, a)[0]) - log_k_halite(T), 1, 12)
        print(f"   {t:3} degC gamma " + " ".join(f"{m}: {pitzer_11(m, *par, a)[0]:.3f} ({v})" for m, v in gam.items())
              + "  phi " + " ".join(f"{m}: {pitzer_11(m, *par, a)[1]:.3f} ({v})" for m, v in phi.items())
              + f"  solubility {ms:.3f} ({sat})")

    print("3. Other salts at 25 degC, 0.1 to 6 mol/kg (KCl to 4): two eNRTL numbers fitted to Hamer-Wu; Pitzer as published")
    for salt in [*HAMER_WU, "NaOH"]:
        ms = [0.1, 0.2, 0.5, 1, 2, 3, 4] + ([] if salt == "KCl" else [5, 6])
        ref = [hamer_wu(salt, m) for m in ms]
        fit = least_squares(lambda p: [math.log(enrtl_11(m, *p)[0] / g) for m, g in zip(ms, ref)], [9, -4.6])
        text = f"   {salt:5} tau {fit.x[0]:.3f} {fit.x[1]:.3f} eNRTL {percent(np.exp(fit.fun) - 1)}"
        if salt in PITZER_25:
            text += f"; Pitzer {percent([pitzer_11(m, *PITZER_25[salt], 0.3915)[0] / g - 1 for m, g in zip(ms, ref)])}"
        print(text)

    print("4. CO2 over aqueous MEA: T, loading, p(CO2) in kPa measured, eNRTL, two constants (7 mol/kg, 30 wt%)")
    out = {7: ([], []), 0: ([], [])}
    for row in DUGAS.replace("\n", "|").split("|"):
        T, c, m, p = map(float, row.split())
        wt = m * MM["M"] / (1000 + m * MM["M"])
        e, s = p_co2_enrtl(c / m, T, wt)[0], p_co2_simple(c / m, T, wt)
        for key in (0, 7) if m == 7 else (0,):
            out[key][0].append(math.log(e / p))
            out[key][1].append(math.log(s / p))
        if m == 7:
            print(f"   {T - 273.15:5.0f} {c / m:.3f} {p:8.4g} {e:8.4g} {s:8.4g}")
    for key, name in ((7, "7 mol/kg"), (0, "7 to 13 mol/kg")):
        print(f"   {name}: eNRTL {factors(out[key][0])}; two constants {factors(out[key][1])}")
    print(f"   carbamate share of the CO2 at 30 degC, loading 0.56: eNRTL {p_co2_enrtl(0.56, 303.15, 0.30)[1]:.2f}, "
          "measured 0.74 (Yamada et al. 2012, doi 10.2495/AIR120451, section 3.5)")


if __name__ == "__main__":
    main()
