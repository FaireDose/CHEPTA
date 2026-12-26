"""Proposal 0036: worked examples of an electrochemical cell, beside published measurements.

    python validation/python/electrochemical_cell.py --rule     the rule alone, no measured value is read
    python validation/python/electrochemical_cell.py            the comparison
    python validation/python/electrochemical_cell.py --write    ... and writes validation/data/electrochemistry/results.json

Every number comes from validation/data/electrochemistry/settings.json (the rule; frozen before the comparison) and
measured.json (the published values), each with its source, page or table. Only the standard library is needed.

    electricity per mol = n F V / CE        (charge exact; V the cell voltage, CE the current efficiency)
    V = E_rev + electrode losses + membrane and solution losses
    E_rev = dG / nF,   heat to remove per mol = n F (V - dH / nF)   for the reaction that takes place
"""
import json
import sys
from math import exp, log, log10
from pathlib import Path

DIR = Path(__file__).resolve().parent.parent / "data" / "electrochemistry"
F, R = 96485.33212, 8.314462618          # C/mol, J/(mol K); CODATA (exact since 2019), as in src/reactions/reaction.js
T0 = 298.15
MW = {"H2": 2.016, "NaOH": 39.997, "Cl2": 70.905, "Na2SO4": 142.04, "H2SO4": 98.08, "succinic acid": 118.09, "CO": 28.010}
S = json.loads((DIR / "settings.json").read_text())


def kwh_per_kg(V, n, M, ce=1.0):
    """kWh per kg of a product that takes n electrons per mol."""
    return V * n * F / ce / 3600 / M


# ------------------------------------------------------------------ level A: the theoretical minimum
def reaction(nu, n):
    """E_rev and thermoneutral voltage (V) at 298.15 K, 1 bar, unit activities, from formation data."""
    f = S["formation_298K_kJ_mol"]["species"]
    g = sum(v * f[k]["Gf"] for k, v in nu.items())
    h = sum(v * f[k]["Hf"] for k, v in nu.items())
    return g * 1000 / (n * F), h * 1000 / (n * F)


REACTIONS = {
    "water to H2 + O2 (liquid, 25 C)": ({"H2O(l)": -1, "H2(g)": 1, "O2(g)": 0.5}, 2),
    "steam to H2 + O2 (25 C)": ({"H2O(g)": -1, "H2(g)": 1, "O2(g)": 0.5}, 2),
    "salt to acid + base, water split in a bipolar membrane": ({"H2O(l)": -1, "H+(aq)": 1, "OH-(aq)": 1}, 1),
    "Na2SO4 to NaOH + H2SO4 with H2 + O2": ({"H2O(l)": -3, "OH-(aq)": 2, "H+(aq)": 2, "H2(g)": 1, "O2(g)": 0.5}, 2),
    "NaCl to NaOH + Cl2 + H2": ({"H2O(l)": -2, "Cl-(aq)": -2, "OH-(aq)": 2, "Cl2(g)": 1, "H2(g)": 1}, 2),
}


def interpolate(rows, x, col):
    for a, b in zip(rows, rows[1:]):
        if a[0] - 1e-9 <= x <= b[0] + 1e-9:
            return a[col] + (b[col] - a[col]) * (x - a[0]) / (b[0] - a[0])
    raise ValueError(f"{x} mol/kg is outside the values recorded ({rows[0][0]}-{rows[-1][0]})")


def molality(weight_fraction, M):
    return weight_fraction / (1 - weight_fraction) / M * 1000


def ln_salt(m, gamma, cation, anion):
    """ln of the activity of a dissolved salt: (cation m gamma)^cation (anion m gamma)^anion."""
    return cation * log(cation * m * gamma) + anion * log(anion * m * gamma)


def sulfate_shift(m_naoh, m_acid, m_salt):
    """The change of the minimum (V, on 2 F) for real concentrations at 25 C, from measured activity coefficients.
    Na2SO4 (salt side) + 2 H2O -> 2 NaOH (base side) + H2SO4 (acid side), one H2O taken from each of the product sides."""
    a = S["activity_298K"]
    g_b, phi = interpolate(a["NaOH"]["m_gamma_phi"], m_naoh, 1), interpolate(a["NaOH"]["m_gamma_phi"], m_naoh, 2)
    ln_aw_b = -phi * 2 * m_naoh * 18.015 / 1000
    g_a, aw_a = (interpolate(a["H2SO4"]["m_gamma_aw"], m_acid, k) for k in (1, 2))
    g_s = interpolate(a["Na2SO4"]["m_gamma_aw"], m_salt, 1)
    ln_q = 2 * ln_salt(m_naoh, g_b, 1, 1) + ln_salt(m_acid, g_a, 2, 1) - ln_salt(m_salt, g_s, 2, 1) - ln_aw_b - log(aw_a)
    return R * T0 / (2 * F) * ln_q


def succinate_minimum():
    """Na2Suc + 2 H2O -> H2Suc + 2 NaOH: per electron, water splitting less half the two ionisation energies."""
    s = S["succinic_acid_ionisation_298K"]
    E, tn = reaction({"H2O(l)": -1, "H+(aq)": 1, "OH-(aq)": 1}, 1)
    return (E - R * T0 * log(10) * (s["pK1"] + s["pK2"]) / 2 / F, tn - (s["dH1_kJ_mol"] + s["dH2_kJ_mol"]) * 1000 / 2 / F)


def psat_bar(T):
    t = S["water_vapour_pressure_kPa"]["T_C"]
    k = str(round(T - 273.15))
    if k not in t or abs(T - 273.15 - float(k)) > 0.01:
        raise ValueError(f"no vapour pressure recorded at {T} K")
    return t[k] / 100


def water_voltage(T, P_bar=1.0):
    c = S["reversible_water_voltage"]
    E0 = c["a"] + c["b"] * T + c["c"] * T * log(T) + c["d"] * T * T
    return E0 + (R * T / (2 * F) * 1.5 * log(P_bar - psat_bar(T)) if P_bar != "standard" else 0)


def water_thermoneutral(T):
    """From the same equation: E - T dE/dT."""
    c = S["reversible_water_voltage"]
    return c["a"] - c["c"] * T - c["d"] * T * T


# ------------------------------------------------------------------ level B: the rules
def pem(i, T, b80=None, P_bar=1.0, parts=False):
    """i in A/cm2."""
    p = S["pem"]
    T80 = 353.15
    b = (p["b_V_per_decade_80C"] if b80 is None else b80) * T / T80
    res = p["R_ohm_cm2_80C"] * exp(p["temperature"]["membrane_factor_K"] * (1 / T - 1 / T80))
    v = (water_voltage(T, P_bar), p["eta_ref_V"] + b * log10(i / p["i_ref_A_cm2"]), i * res)
    return v if parts else sum(v)


def koh_conductivity(T, c):
    """S/m, c in mol/L (Rodriguez and Amores 2020, eq. 6)."""
    return -204.1 * c - 0.28 * c * c + 0.5332 * c * T + 20720 * c / T + 0.1043 * c ** 3 - 0.00003 * c * c * T * T


def exchange_current(d, T):
    (t1, i1), (t2, i2) = ((float(k), v) for k, v in d.items())
    return exp(log(i1) + (log(i2) - log(i1)) * (1 / T - 1 / t1) / (1 / t2 - 1 / t1))


def alkaline(j, T, P_bar, parts=False):
    """j in A/m2."""
    a = S["alkaline"]
    d = a["diaphragm"]
    an = R * T / (a["alpha_a"] * F) * log(j / exchange_current(a["i0_a_A_m2"], T))
    ca = R * T / (a["alpha_c"] * F) * log(j / exchange_current(a["i0_c_A_m2"], T))
    asr = d["thickness_m"] / (koh_conductivity(T, a["KOH_molarity"]) * d["porosity"] / d["tortuosity"])
    v = (water_voltage(T, P_bar), an, ca, j * asr)
    return v if parts else sum(v)


def stack_resistance():
    st = S["salt_splitting_bipolar"]["stack"]
    return (st["V"] - reaction(*REACTIONS["salt to acid + base, water split in a bipolar membrane"])[0]) / st["i_A_cm2"]


def bipolar(i, E_min, three_compartments):
    """Cell-pair voltage by rule M (membranes only) and rule S (another laboratory's stack); i in A/cm2."""
    s = S["salt_splitting_bipolar"]
    res = s["R_CEM_ohm_cm2"]["value"] + (s["R_AEM_ohm_cm2"]["value"] if three_compartments else 0)
    return s["U_BPM_V"]["value"] + i * res, E_min + i * stack_resistance()


def sulfate_electrolysis(i, T):
    """Three-compartment cell with electrodes; i in A/cm2. Returns the parts (V)."""
    s, p, a = S["sulfate_electrolysis"], S["pem"], S["alkaline"]
    E = reaction(*REACTIONS["Na2SO4 to NaOH + H2SO4 with H2 + O2"])[0]
    an = p["eta_ref_V"] + p["b_V_per_decade_80C"] * log10(i / p["i_ref_A_cm2"])
    ca = R * T / (a["alpha_c"] * F) * log(i * 1e4 / exchange_current(a["i0_c_A_m2"], T))
    return E, an, ca, i * (s["R_AEM_ohm_cm2"]["value"] + p["R_ohm_cm2_80C"])


# ------------------------------------------------------------------ output
def minimum_table():
    out = {}
    for name, (nu, n) in REACTIONS.items():
        E, tn = reaction(nu, n)
        out[name] = {"E_rev_V": round(E, 3), "thermoneutral_V": round(tn, 3)}
    E, tn = succinate_minimum()
    out["sodium succinate to succinic acid + NaOH, bipolar membrane"] = {"E_rev_V": round(E, 3), "thermoneutral_V": round(tn, 3)}
    for T in (298.15, 353.15):
        out[f"water, {T - 273.15:.0f} C, LeRoy equation"] = {"E_rev_V": round(water_voltage(T, "standard"), 4), "thermoneutral_V": round(water_thermoneutral(T), 4)}
    return out


def show_rule():
    print("Level A, minimum at 25 C, 1 bar, unit activities")
    for k, v in minimum_table().items():
        print(f"  {k:62s} E_rev {v['E_rev_V']:.3f} V   thermoneutral {v['thermoneutral_V']:.3f} V")
    print("Level B, rules, no comparison")
    for T in (298.15, 353.15):
        print(f"  PEM {T - 273.15:.0f} C, 1 bar: " + ", ".join(f"{i} A/cm2 {pem(i, T):.3f} V" for i in (0.1, 0.5, 1, 2)))
        print(f"  alkaline {T - 273.15:.0f} C, 1 bar: " + ", ".join(f"{j / 1e4} A/cm2 {alkaline(j, T, 1.0):.3f} V" for j in (1000, 3000, 5000)))
    print(f"  apparent resistance of the reference bipolar stack {stack_resistance():.1f} ohm cm2")


if __name__ == "__main__":
    show_rule()
