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


def curve(pairs):
    """pairs of (calculated, measured) voltage: mean and largest deviation in %, and the verdict."""
    dev = [100 * (c / m - 1) for c, m in pairs]
    worst = max(dev, key=abs)
    verdict = "design" if abs(worst) <= 5 else "first estimate" if abs(worst) <= 15 else "not good enough"
    return {"points": len(dev), "mean_percent": round(sum(dev) / len(dev), 1), "worst_percent": round(worst, 1), "verdict": verdict}


def compare():
    M = json.loads((DIR / "measured.json").read_text())
    out = {"_about": "Written by validation/python/electrochemical_cell.py --write (proposal 0036). Do not edit.", "minimum": minimum_table()}

    # water, PEM: each temperature, the rule and its upper line (an ordinary anode)
    out["pem"] = {}
    for T, rows in M["pem_curve"]["T_K"].items():
        T = float(T)
        b = S["pem"]["ordinary_anode"]["b_V_per_decade_80C"]
        out["pem"][f"{T - 273.15:.0f} C"] = {"rule": curve([(pem(i, T), v) for i, v in rows]), "upper line": curve([(pem(i, T, b), v) for i, v in rows])}
    # water, alkaline: each temperature and pressure
    out["alkaline"], groups = {}, {}
    for _, amp, P, t, v in M["alkaline_curve"]["rows"]:
        groups.setdefault((t, P), []).append((alkaline(amp * 3000 / 7600, t + 273.15, P), v))
    for (t, P), pairs in groups.items():
        out["alkaline"][f"{t} C, {P} bar"] = curve(pairs)
    out["alkaline"]["all"] = curve([x for g in groups.values() for x in g])
    # AFTER the first comparison, to answer "what repairs it?": one measured point fixes one extra resistance, and the
    # same extra resistance is used for every other point (temperature, pressure and current).
    rows = M["alkaline_curve"]["rows"]
    amp, P, t, v = next(r[1:] for r in rows if r[1] == 7600 and r[2] == 7 and r[3] == 75)
    extra = (v - alkaline(3000, t + 273.15, P)) / 3000
    out["one_point_repair"] = {"note": "tried after the first comparison; not part of the frozen rule",
        "alkaline": {"point": "75 C, 7 bar, 3000 A/m2", "extra_ohm_cm2": round(extra * 1e4, 2),
                     "other_34_points": curve([(alkaline(a * 3000 / 7600, tt + 273.15, p) + extra * a * 3000 / 7600, vv) for _, a, p, tt, vv in rows if (a, p, tt) != (7600, 7, 75)])}}
    i, v = M["pem_curve"]["T_K"]["353.15"][-1]
    extra = (v - pem(i, 353.15)) / i
    out["one_point_repair"]["pem"] = {"point": f"80 C, {i} A/cm2", "extra_ohm_cm2": round(extra, 3)}
    for T, rows in M["pem_curve"]["T_K"].items():
        out["one_point_repair"]["pem"][f"{float(T) - 273.15:.0f} C"] = curve([(pem(a, float(T)) + extra * a, vv) for a, vv in rows if (a, vv) != (i, v)])
    st = M["water_status"]
    out["water_status"] = {
        "PEM": {"rule_V": round(pem(2.0, 353.15), 3), "status_V": 1.9, "rule_kWh_kg": round(kwh_per_kg(pem(2.0, 353.15), 2, MW["H2"], 0.975), 1), "status_kWh_kg": 51},
        "alkaline": {"rule_V": round(alkaline(5000, 353.15, 1.0), 3), "status_V": 1.9, "rule_kWh_kg": round(kwh_per_kg(alkaline(5000, 353.15, 1.0), 2, MW["H2"], 0.975), 1), "status_kWh_kg": 51},
        "solid oxide": {"status_V": 1.28, "from_voltage_kWh_kg": round(kwh_per_kg(1.28, 2, MW["H2"]), 1), "status_kWh_kg": 34},
        "minimum_kWh_kg": {"25 C": round(kwh_per_kg(water_voltage(298.15, "standard"), 2, MW["H2"]), 1), "80 C": round(kwh_per_kg(water_voltage(353.15, "standard"), 2, MW["H2"]), 1)}}

    # sodium sulfate, bipolar membranes
    Eb = reaction(*REACTIONS["salt to acid + base, water split in a bipolar membrane"])[0]
    ce_rule = S["salt_splitting_bipolar"]["stack"]["current_efficiency_NaOH"]
    out["sulfate_minimum"] = {
        "bipolar_V": round(Eb, 3), "bipolar_kWh_kg_NaOH": round(kwh_per_kg(Eb, 1, MW["NaOH"]), 3),
        "bipolar at 0.5 mol/kg H2SO4, 1 mol/kg NaOH, salt 1 mol/kg": round(Eb + sulfate_shift(1.0, 0.5, 1.0), 3),
        "electrodes_V": round(reaction(*REACTIONS["Na2SO4 to NaOH + H2SO4 with H2 + O2"])[0], 3)}
    out["sulfate_bipolar"] = []
    for r in M["sulfate_bipolar"]:
        measured = r.get("kWh_kg_NaOH")
        V = r["V"] or measured * r["CE"] / kwh_per_kg(1, 1, MW["NaOH"])
        if measured is None and r["CE"]:
            measured = kwh_per_kg(V, 1, MW["NaOH"], r["CE"])
        vm, vs = bipolar(r["i_A_cm2"], Eb, r["three"])
        e = {"name": r["name"], "source": r["source"], "i_A_cm2": r["i_A_cm2"], "measured_V": round(V, 2), "V_is": "printed" if r["V"] else "calculated back from kWh/kg and efficiency",
             "rule_M_V": round(vm, 2), "rule_S_V": round(vs, 2), "rule_S_kWh_kg": round(kwh_per_kg(vs, 1, MW["NaOH"], ce_rule), 2), "measured_kWh_kg": measured and round(measured, 2),
             "apparent_ohm_cm2": round((V - Eb) / r["i_A_cm2"], 1)}
        e["rule_S_V_percent"] = round(100 * (vs / V - 1))
        if measured:
            e["rule_S_kWh_percent"] = round(100 * (e["rule_S_kWh_kg"] / measured - 1))
        out["sulfate_bipolar"].append(e)
    # sodium sulfate, electrodes
    r = M["sulfate_electrolysis"]
    parts = sulfate_electrolysis(r["i_A_cm2"], r["T_C"] + 273.15)
    V, vm = sum(parts), sum(r["V"]) / 2
    b, a = molality(sum(r["NaOH_wt"]) / 2, MW["NaOH"]), molality(sum(r["H2SO4_wt"]) / 2, MW["H2SO4"])
    shift = sulfate_shift(b, a, 1.957)
    out["sulfate_electrolysis"] = {"parts_V": [round(x, 3) for x in parts], "rule_V": round(V, 2), "measured_V": vm, "V_percent": round(100 * (V / vm - 1)),
        "rule_kWh_kg_NaOH": round(kwh_per_kg(V, 1, MW["NaOH"], r["CE"]), 2), "measured_kWh_kg_NaOH": round(kwh_per_kg(vm, 1, MW["NaOH"], r["CE"]), 2),
        "minimum_kWh_kg_NaOH": round(kwh_per_kg(parts[0], 1, MW["NaOH"]), 2), "minimum_shift_at_real_concentration_V": round(shift, 3),
        "real_concentration": f"{b:.1f} mol/kg NaOH, {a:.1f} mol/kg H2SO4, saturated Na2SO4, activities at 25 C"}

    # chlor-alkali
    c, m = S["chlor_alkali"], M["chlor_alkali"]
    k = sum(c["K_V_m2_kA"]) / 2
    E = reaction(*REACTIONS["NaCl to NaOH + Cl2 + H2"])[0]
    act = S["activity_298K"]
    dE = R * T0 / F * (ln_salt(12.0, interpolate(act["NaOH"]["m_gamma_phi"], 12.0, 1), 1, 1) - ln_salt(4.0, interpolate(act["NaCl"]["m_gamma_phi"], 4.0, 1), 1, 1)
                       + interpolate(act["NaOH"]["m_gamma_phi"], 12.0, 2) * 2 * 12.0 * 18.015 / 1000)
    out["chlor_alkali"] = {"minimum_V": round(E, 3), "minimum_at_12_mol_kg_NaOH_4_mol_kg_NaCl_V": round(E + dE, 3), "minimum_kWh_t_Cl2": round(1000 * kwh_per_kg(E, 2, MW["Cl2"])),
        "rule_V": [[j, round(c["U0_V"] + k * j, 2), v] for j, v in m["points_kA_m2_V"]],
        "rule_DC_kWh_t_Cl2_at_5.9_kA_m2": round(1000 * kwh_per_kg(c["U0_V"] + k * 5.9, 2, MW["Cl2"], c["current_efficiency"]["value"])),
        "measured_AC_kWh_t_Cl2": m["AC_kWh_t_Cl2"]}

    # succinate
    E, _ = succinate_minimum()
    q, out["succinate"] = M["succinate"], {"minimum_V": round(E, 3), "minimum_kWh_kg_acid": round(kwh_per_kg(E, 2, MW["succinic acid"]), 3), "rows": []}
    for r in q["rows"]:
        s, ac = 2 * r["final_g_L"]["succinate"] / 118.09, r["final_g_L"]["acetate"] / 60.05
        share = s / (s + ac)
        got = r["kWh_lb_succinic"] / 0.45359237
        V = got * r["CE"] * share / kwh_per_kg(1, 2, MW["succinic acid"])
        vm, vs = bipolar(q["i_A_cm2_initial"], E, False)
        calc = kwh_per_kg(vs, 2, MW["succinic acid"], ce_rule)
        out["succinate"]["rows"].append({"example": r["example"], "measured_kWh_kg": round(got, 2), "charge_share_of_succinate": round(share, 2), "cell_pair_V_calculated_back": round(V, 2),
            "rule_M_V": round(vm, 2), "rule_S_V": round(vs, 2), "rule_S_kWh_kg": round(calc, 2), "rule_S_kWh_percent": round(100 * (calc / got - 1))})

    # one worked block: 1000 kg/h Na2SO4 split completely at the design voltage and efficiency published for one stack
    r = M["sulfate_bipolar"][0]
    _, tn = reaction(*REACTIONS["salt to acid + base, water split in a bipolar membrane"])
    eq = 2 * 1000 / MW["Na2SO4"]                                  # kmol/h of charge that does the work
    amp = eq * 1000 * F / 3600 / r["CE"]
    out["worked_block"] = {"feed": "1000 kg/h Na2SO4, complete conversion", "V": r["V"], "CE": r["CE"], "i_A_m2": r["i_A_cm2"] * 1e4,
        "NaOH_kg_h": round(eq * MW["NaOH"]), "H2SO4_kg_h": round(eq / 2 * MW["H2SO4"]), "water_split_kg_h": round(eq * 18.015),
        "minimum_kW": round(eq * F * Eb / 3600), "electricity_kW": round(amp * r["V"] / 1000), "taken_up_by_the_reaction_kW": round(eq * F * tn / 3600),
        "heat_to_remove_kW": round(amp * r["V"] / 1000 - eq * F * tn / 3600), "area_of_cell_pairs_m2": round(amp / (r["i_A_cm2"] * 1e4))}

    # carbon dioxide to carbon monoxide: minimum only
    r = M["co2_to_co"]
    out["co2_to_co"] = {"published_assumption_kWh_kg": round(kwh_per_kg(r["V"], 2, MW["CO"], r["CE"]), 2)}
    return out


def main(argv):
    show_rule()
    if "--rule" in argv:
        return
    out = compare()
    text = json.dumps(out, indent=1, ensure_ascii=False) + "\n"
    print(text)
    if "--write" in argv:
        (DIR / "results.json").write_text(text)


if __name__ == "__main__":
    main(sys.argv[1:])
