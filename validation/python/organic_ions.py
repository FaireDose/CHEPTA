"""Organic acids and bases as ions in water (proposal 0035, data for steps E1 to E3): the records electrolyte_data.py adds to
src/data/ions.json and src/data/pitzer.json, and the test of every estimated ion pair.

    python validation/python/organic_ions.py                    # the leave-one-out tests, the fits and the independent checks
    python validation/python/organic_ions.py --srd46 DIR        # refresh validation/data/electrolytes/organic_srd46.json
    python validation/python/organic_ions.py --thermoml DIR     # refresh validation/data/electrolytes/organic_thermoml.json
    python validation/python/electrolyte_data.py --pitzer pitzer.dat --write     # writes src/data, with these records

--srd46: the unpacked "SRD 46 SQL.zip" of NIST Standard Reference Database 46 (doi 10.18434/M32154).
--thermoml: the unpacked bulk file of the NIST ThermoML Archive, as in electrolyte_data.py.

1. Dissociation constants: SRD 46 at 25 degC and ionic strength 0; its heats (of protonation, so the sign is turned). SRD 46
   warns that its SQL tables were made by a third party: every constant is checked here with its own entropy, dG = dH - T dS.
   Four acids have no constant at ionic strength 0 there: ESTIMATED_PK says how they were estimated.
2. Pitzer numbers of the salts of Na+, K+ and NH4+: fitted at 25 degC where evaluated or measured values are open.
3. All other salts: the numbers of a similar measured salt, tier "estimate", with the salt's name under "like" and, under
   "uncertainty", the largest error the same loan makes for salts that were measured (RULES, loan_errors()).
"""
import json
import math
import re
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reference_pitzer import DATA, MW, Pitzer, T0, a_phi, g  # noqa: E402

RLN10 = 8.314462618 * math.log(10)
SRD, GOLD = "nist-srd-46", "goldberg-2002-ionization"
read = lambda f: json.loads((DATA / f).read_text())

# ---- the acids and bases -------------------------------------------------------------------------------------------------
# reaction id: (acid, base, SRD 46 ligand, definition of the constant there)
HL, H2L = "[HL]/[L][H]", "[H2L]/[HL][H]"
REACTIONS = {
    "formate": ("HCOOH", "HCOO-", 8464, HL),
    "propionate": ("C2H5COOH", "C2H5COO-", 8467, HL),
    "acrylate": ("C2H3COOH", "C2H3COO-", 8493, HL),
    "benzoate": ("C6H5COOH", "C6H5COO-", 8520, HL),
    "salicylate-1": ("C6H4(OH)COOH", "C6H4(OH)COO-", 9257, H2L),
    "salicylate-2": ("C6H4(OH)COO-", "C6H4(O)COO-2", 9257, HL),
    "furoate": ("C4H3OCOOH", "C4H3OCOO-", 8728, HL),
    "levulinate": ("CH3CO(CH2)2COOH", "CH3CO(CH2)2COO-", 8696, HL),
    "lactate": ("CH3CH(OH)COOH", "CH3CH(OH)COO-", 8641, HL),
    "glycolate": ("CH2(OH)COOH", "CH2(OH)COO-", 8640, HL),
    "3-hydroxypropionate": ("HO(CH2)2COOH", "HO(CH2)2COO-", 8673, HL),
    "adipate-1": ("C4H8(COOH)2", "C4H8(COOH)COO-", 8933, H2L),
    "adipate-2": ("C4H8(COOH)COO-", "C4H8(COO)2-2", 8933, HL),
    "fumarate-1": ("trans-C2H2(COOH)2", "trans-C2H2(COOH)COO-", 8917, H2L),
    "fumarate-2": ("trans-C2H2(COOH)COO-", "trans-C2H2(COO)2-2", 8917, HL),
    "itaconate-1": ("C3H4(COOH)2", "C3H4(COOH)COO-", 8919, H2L),
    "itaconate-2": ("C3H4(COOH)COO-", "C3H4(COO)2-2", 8919, HL),
    "malate-1": ("C2H3(OH)(COOH)2", "C2H3(OH)(COOH)COO-", 8953, H2L),
    "malate-2": ("C2H3(OH)(COOH)COO-", "C2H3(OH)(COO)2-2", 8953, HL),
    "glucarate-1": ("(CHOH)4(COOH)2", "(CHOH)4(COOH)COO-", 8957, H2L),
    "glucarate-2": ("(CHOH)4(COOH)COO-", "(CHOH)4(COO)2-2", 8957, HL),
    "phthalate-1": ("o-C6H4(COOH)2", "o-C6H4(COOH)COO-", 8938, H2L),
    "phthalate-2": ("o-C6H4(COOH)COO-", "o-C6H4(COO)2-2", 8938, HL),
    "isophthalate-1": ("m-C6H4(COOH)2", "m-C6H4(COOH)COO-", 8939, H2L),
    "isophthalate-2": ("m-C6H4(COOH)COO-", "m-C6H4(COO)2-2", 8939, HL),
    "terephthalate-1": ("p-C6H4(COOH)2", "p-C6H4(COOH)COO-", 8940, H2L),
    "terephthalate-2": ("p-C6H4(COOH)COO-", "p-C6H4(COO)2-2", 8940, HL),
    "furandicarboxylate-1": ("C4H2O(COOH)2", "C4H2O(COOH)COO-", None, H2L),
    "furandicarboxylate-2": ("C4H2O(COOH)COO-", "C4H2O(COO)2-2", None, HL),
    "phenolate": ("C6H5OH", "C6H5O-", 9192, HL),
    "pyridine": ("C5H5NH+", "C5H5N", 7890, HL),
    "aniline": ("C6H5NH3+", "C6H5NH2", 6817, HL),
    "methyldiethanolamine": ("C5H13NO2H+", "C5H13NO2", 7276, HL),
    "hydrosulfide": ("H2S", "HS-", 10144, H2L),
    "hydroperoxide": ("H2O2", "HO2-", 10143, H2L),
}
SPECIES = {   # id: (name, component of src/data/components.json or None)
    "HCOOH": ("formic acid", "formic-acid"), "HCOO-": ("formate ion", None),
    "C2H5COOH": ("propionic acid", "propionic-acid"), "C2H5COO-": ("propionate ion", None),
    "C2H3COOH": ("acrylic acid", "acrylic-acid"), "C2H3COO-": ("acrylate ion", None),
    "C6H5COOH": ("benzoic acid", "benzoic-acid"), "C6H5COO-": ("benzoate ion", None),
    "C6H4(OH)COOH": ("salicylic acid", "salicylic-acid"), "C6H4(OH)COO-": ("salicylate ion", None), "C6H4(O)COO-2": ("salicylate ion, second proton lost", None),
    "C4H3OCOOH": ("2-furoic acid", None), "C4H3OCOO-": ("2-furoate ion", None),
    "CH3CO(CH2)2COOH": ("levulinic acid", "levulinic-acid"), "CH3CO(CH2)2COO-": ("levulinate ion", None),
    "CH3CH(OH)COOH": ("lactic acid", "lactic-acid"), "CH3CH(OH)COO-": ("lactate ion", None),
    "CH2(OH)COOH": ("glycolic acid", "glycolic-acid"), "CH2(OH)COO-": ("glycolate ion", None),
    "HO(CH2)2COOH": ("3-hydroxypropionic acid", "3-hydroxypropionic-acid"), "HO(CH2)2COO-": ("3-hydroxypropionate ion", None),
    "C4H8(COOH)2": ("adipic acid", "adipic-acid"), "C4H8(COOH)COO-": ("hydrogen adipate ion", None), "C4H8(COO)2-2": ("adipate ion", None),
    "trans-C2H2(COOH)2": ("fumaric acid", "fumaric-acid"), "trans-C2H2(COOH)COO-": ("hydrogen fumarate ion", None), "trans-C2H2(COO)2-2": ("fumarate ion", None),
    "C3H4(COOH)2": ("itaconic acid", "itaconic-acid"), "C3H4(COOH)COO-": ("hydrogen itaconate ion", None), "C3H4(COO)2-2": ("itaconate ion", None),
    "C2H3(OH)(COOH)2": ("malic acid", "malic-acid"), "C2H3(OH)(COOH)COO-": ("hydrogen malate ion", None), "C2H3(OH)(COO)2-2": ("malate ion", None),
    "(CHOH)4(COOH)2": ("glucaric acid", "glucaric-acid"), "(CHOH)4(COOH)COO-": ("hydrogen glucarate ion", None), "(CHOH)4(COO)2-2": ("glucarate ion", None),
    "o-C6H4(COOH)2": ("phthalic acid", None), "o-C6H4(COOH)COO-": ("hydrogen phthalate ion", None), "o-C6H4(COO)2-2": ("phthalate ion", None),
    "m-C6H4(COOH)2": ("isophthalic acid", None), "m-C6H4(COOH)COO-": ("hydrogen isophthalate ion", None), "m-C6H4(COO)2-2": ("isophthalate ion", None),
    "p-C6H4(COOH)2": ("terephthalic acid", "terephthalic-acid"), "p-C6H4(COOH)COO-": ("hydrogen terephthalate ion", None), "p-C6H4(COO)2-2": ("terephthalate ion", None),
    "C4H2O(COOH)2": ("2,5-furandicarboxylic acid", "fdca"), "C4H2O(COOH)COO-": ("hydrogen 2,5-furandicarboxylate ion", None), "C4H2O(COO)2-2": ("2,5-furandicarboxylate ion", None),
    "C6H5OH": ("phenol", "phenol"), "C6H5O-": ("phenolate ion", None),
    "C5H5NH+": ("pyridinium ion", None), "C5H5N": ("pyridine", "pyridine"),
    "C6H5NH3+": ("anilinium ion", None), "C6H5NH2": ("aniline", "aniline"),
    "C5H13NO2H+": ("methyldiethanolammonium ion", None), "C5H13NO2": ("N-methyldiethanolamine", "mdea"),
    "H2S": ("dissolved hydrogen sulfide", "hydrogen-sulfide"), "HS-": ("hydrosulfide ion", None),
    "H2O2": ("hydrogen peroxide", "hydrogen-peroxide"), "HO2-": ("hydroperoxide ion", None),
}
NO_OPEN_DATA = [
    {"component": "muconic-acid", "missing": "dissociation constants of cis,cis-muconic acid; salts", "searched": [
        "NIST SRD 46 (not in it)", "Goldberg et al. 2002 (not in it)", "IUPAC digitized pKa list, Zenodo 19112621 (not in it)", "ThermoML Archive (no salt)",
        "Europe PMC and OpenAlex full texts, 2026-12-29: articles only quote values, and these disagree: 2.9 and 3.4 (doi 10.1016/j.heliyon.2024.e36113), 3.64 (doi 10.1186/s12934-021-01594-3), 3.87 for trans,trans (doi 10.1038/s41598-021-95174-5)"]},
    {"component": "diphenolic-acid", "missing": "dissociation constants; salts", "searched": [
        "NIST SRD 46 (not in it)", "Goldberg et al. 2002 (not in it)", "IUPAC digitized pKa list, Zenodo 19112621 (not in it)", "ThermoML Archive (no salt)", "Europe PMC and OpenAlex full texts, 2026-12-29: no measured value"]},
    *({"component": c, "missing": "dissociation constant of the single molecule in water; activities of its salts below the concentration where the ions gather", "searched": [
        "NIST SRD 46 (not in it)", "Goldberg et al. 2002 (not in it)", "Hamer and Wu 1972 (straight chains to 10 carbon atoms only)", "ThermoML Archive (sodium oleate only with 2-propanol and water)",
        "Europe PMC full texts, 2026-12-29: apparent constants of drops and films, not of the dissolved molecule"],
       "note": "The ions of long chains gather in groups (micelles). Hamer and Wu 1972 print ordinary values up to 2.0 mol/kg for 5 carbon atoms, 1.2 for 6, 0.5 for 7, and none for 8 to 10. With 16 or 18 the ordinary range is far smaller still, so no ion model without micelles can be used for the soap, and no salt here may stand for it."}
      for c in ("oleic-acid", "palmitic-acid", "stearic-acid")),
]
# Acids with no constant at ionic strength 0 in SRD 46. shift: its value at 0.1 mol/kg plus the average step from 0.1 to 0 of the other acids.
ESTIMATED_PK = {
    "3-hydroxypropionate": "shift", "glucarate-1": "shift", "glucarate-2": "shift",
    "levulinate": "18C", "furandicarboxylate-1": "furan", "furandicarboxylate-2": "furan",
}
MONO = ["formate", "propionate", "benzoate", "salicylate-1", "furoate", "lactate", "glycolate"]
FIRST = ["adipate-1", "terephthalate-1", "phthalate-1", "isophthalate-1", "malate-1", "fumarate-1", "itaconate-1"]
SECOND = ["adipate-2", "terephthalate-2", "phthalate-2", "malate-2", "fumarate-2", "itaconate-2"]
# heats that SRD 46 does not give at ionic strength 0: (kJ/mol of the dissociation, where from)
HEATS = {
    "terephthalate-1": (0.0, "that of isophthalic acid"), "terephthalate-2": (-1.7, "that of isophthalic acid"),
    "furandicarboxylate-1": (0.0, "that of isophthalic acid"), "furandicarboxylate-2": (-1.7, "that of isophthalic acid"),
    "itaconate-1": (4.2, "its value at ionic strength 1"), "itaconate-2": (2.9, "its value at ionic strength 1"),
    "3-hydroxypropionate": (1.3, "its value at ionic strength 2"), "levulinate": (-0.8, "that of propionic acid"),
    "glucarate-1": (3.19, "that of tartaric acid (Goldberg et al. 2002)"), "glucarate-2": (0.93, "that of tartaric acid (Goldberg et al. 2002)"),
}
DCP_FROM_K = ["lactate", "glycolate"]   # from the constants at 10 and 40 degC. Glycolic acid: the heats at 10 and 40 degC have the wrong sign, its constants show it
DCP_FROM_H = ["formate", "propionate", "benzoate", "salicylate-1", "salicylate-2", "phenolate", "methyldiethanolamine"]
DCP_FIRST, DCP_SECOND = -128, -204   # averages of Goldberg et al. 2002, section 8: acetic, succinic 1, citric 1, phthalic 1, tartaric 1; succinic 2, citric 2, tartaric 2
BASES = ["pyridine", "aniline", "hydrosulfide", "hydroperoxide"]


@lru_cache(None)
def srd():
    return {(r[0], r[2], r[3], r[4], r[5]): r for r in read("organic_srd46.json")["rows"]}


def value(ligand, definition, kind, T, I):
    r = srd().get((ligand, definition, kind, T, I))
    return None if r is None else r[6]


def pk(rid, I=0.0, T=25):
    _, _, lig, d = REACTIONS[rid]
    return value(lig, d, "K", T, I)


def steps(ids):
    d = np.array([pk(i) - pk(i, 0.1) for i in ids])
    return d.mean(), d.std(ddof=1)


def dissociation_records():
    """The reactions of ions.json, in the order of REACTIONS"""
    phthalate = {"phthalate-1": (2.950, -2.70, -91), "phthalate-2": (5.408, -2.17, -295)}
    out = []
    for rid, (acid, base, lig, d) in REACTIONS.items():
        rec = {"id": rid, "stoichiometry": {acid: -1, "H+": 1, base: 1}}
        if rid in phthalate:
            p, h, c = phthalate[rid]
            rec.update({"pK": p, "dH_J_mol": round(h * 1000, 3), "dCp_J_molK": c, "T_K": [273.15, 333.15], "tier": "databank",
                        "source": "Goldberg, Kishore and Lennen 2002, section 8, page 360", "source_ids": [GOLD]})
            out.append(rec)
            continue
        approx, note, tier, ids, unc = [], "", "databank", [SRD], None
        p = pk(rid) if lig else None
        how = ESTIMATED_PK.get(rid)
        if how == "shift":
            s, sd = steps(MONO if rid == "3-hydroxypropionate" else FIRST if rid.endswith("-1") else SECOND)
            p, unc, tier = round(pk(rid, 0.1) + s, 2), 0.05, "estimate"
            note = f"; pK estimated: {pk(rid, 0.1):g} at ionic strength 0.1, plus {s:.2f}, the average step from 0.1 to 0 of the other acids (they scatter by {sd:.2f})"
        elif how == "18C":
            p, unc, tier = value(lig, d, "K", 18, 0.0), 0.06, "estimate"
            note = f"; pK measured at 18 degC and taken for 25 degC. Its value at 25 degC and ionic strength 0.1, {pk(rid, 0.1):g}, plus the average step to 0 gives {pk(rid, 0.1) + steps(MONO)[0]:.2f}"
        elif how == "furan":
            k = 1 if rid.endswith("-1") else 2
            p, unc, tier = round(pk("furoate") + pk(f"terephthalate-{k}") - pk("benzoate"), 2), 0.3, "estimate"
            note = ("; no open measured value. pK estimated: 2-furoic acid, changed as much as a second COOH group opposite the first changes benzoic acid (terephthalic acid). "
                    "Values quoted without conditions lie near: 2.1 and 3.4 (doi 10.1016/j.heliyon.2024.e34706)")
        h = value(lig, d, "H", 25, 0.0) if lig else None
        if rid in HEATS:
            h, txt = HEATS[rid]
            approx.append("dH_J_mol")
            note += f"; heat: {txt}"
        else:
            h = -h
            s = value(lig, d, "S", 25, 0.0)
            miss = p - (-h * 1000 - T0 * s) / -RLN10 / T0   # the constant that its own heat and entropy give
            assert abs(miss) < 0.06, (rid, "constant, heat and entropy do not agree", miss)
        if rid in DCP_FROM_H:
            pts = [(T, -value(lig, d, "H", T, 0.0)) for T in (0, 10, 25, 40, 50) if value(lig, d, "H", T, 0.0) is not None]
            c = round(1000 * np.polyfit(*zip(*pts), 1)[0])
            note += "; heat capacity from the heats at several temperatures"
        elif rid in DCP_FROM_K:
            f = lambda T: (T0 / T - 1 + math.log(T / T0)) * T0 / T0
            res = lambda x: [(-x[0] * math.log(10) - x[1] * 1000 / 8.314462618 * (1 / T - 1 / T0) + x[2] / 8.314462618 * f(T)) / -math.log(10) - pk(rid, 0.0, t)
                             for t, T in ((10, 283.15), (25, 298.15), (40, 313.15))]
            c = round(least_squares(res, [p, h, -130], x_scale=[1, 1, 100]).x[2])
            note += "; heat capacity from the constants at 10, 25 and 40 degC"
        else:
            c = 0 if rid in BASES else DCP_SECOND if rid.endswith("-2") else DCP_FIRST
            approx.append("dCp_J_molK")
            note += "; heat capacity taken as zero" if c == 0 else "; heat capacity: the average of similar acids in Goldberg et al. 2002"
            if c:
                ids = [SRD, GOLD]
        rec.update({"pK": p, "dH_J_mol": round(h * 1000, 3), "dCp_J_molK": c, "T_K": [288.15, 308.15] if "dH_J_mol" in approx else [273.15, 333.15],
                    "tier": tier, "source": f"NIST SRD 46{f', ligand {lig}' if lig else ''}{note}", "source_ids": ids})
        if unc:
            rec["uncertainty_pK"] = unc
        if approx:
            rec["approximate"] = approx
        out.append(rec)
    return out


def species_records(atoms, charge, molecular_weight):
    out = {}
    for s, (name, component) in SPECIES.items():
        f = re.sub(r"^(trans|cis|[omp])-", "", s)
        out[s] = {"name": name, "formula": f, "charge": charge(s), "MW": round(molecular_weight(atoms(f)), 4), "formation": None, **({"component": component} if component else {})}
    return out


# ---- one salt of a cation with charge 1 ------------------------------------------------------------------------------------
def salt(p, z, m, T=T0):
    """(phi, mean gamma) of a salt C_z A: Pitzer's equations for one salt, p = [beta0, beta1, Cphi]"""
    I = m * z * (z + 1) / 2
    A, r = a_phi(T), math.sqrt(I)
    q, c = 2 * z / (z + 1), 2 * z**1.5 / (z + 1)
    phi = 1 - z * A * r / (1 + 1.2 * r) + m * q * (p[0] + p[1] * math.exp(-2 * r)) + m * m * c * p[2]
    b = 2 * p[0] + p[1] * (g(2 * r) + math.exp(-2 * r))
    return phi, math.exp(-z * A * (r / (1 + 1.2 * r) + 2 / 1.2 * math.log(1 + 1.2 * r)) + m * q * b + 1.5 * m * m * c * p[2])


def solve(z, residuals, cphi):
    x = [0.05, 0.2 if z == 1 else 1.0] + ([0.0] if cphi else [])
    p = least_squares(lambda v: residuals([*v, 0.0][:3]), x, x_scale=[0.1, 0.5, 0.01][:len(x)], xtol=1e-13, ftol=1e-13).x
    return [float(f"{v:.5g}") for v in [*p, 0.0][:3]]


def fit_table(z, rows, cphi=True):
    def res(p):
        out = []
        for m, phi, gam in rows:
            f, y = salt(p, z, m)
            out += [f / phi - 1, math.log(y / gam)]
        return out
    p = solve(z, res, cphi)
    return p, np.abs(res(p)) * 100


def fit_osmotic(z, rows, cphi=True, beta1=None):
    """rows: T, m, phi. The error of a water activity is about the same at every molality, so that of phi m is: weight m"""
    own = lambda p: p if beta1 is None else [p[0], beta1, 0.0]
    p = own(solve(z, lambda p: [m * (salt(own(p), z, m, T)[0] - f) for T, m, f in rows] + ([] if beta1 is None else [p[1]]), cphi))
    return p, np.array([abs(salt(p, z, m, T)[0] / f - 1) * 100 for T, m, f in rows])


# ---- measured salts --------------------------------------------------------------------------------------------------------
@lru_cache(None)
def tables():
    return read("organic_activity_25C.json")["salts"]


@lru_cache(None)
def sets():
    return {s["name"]: s for s in read("organic_thermoml.json")["sets"]}


def osmotic(name):
    """[T, m, phi] of a set of the ThermoML Archive; a water activity or vapour pressure is turned into phi"""
    from CoolProp.CoolProp import PropsSI
    s, out = sets()[name], []
    nu = s["ions"]
    for T, m, v in s["rows"]:
        if m <= 0:
            continue
        if s["property"].startswith("Osmotic"):
            f = v
        else:
            a = v if "activity" in s["property"] else v / (PropsSI("P", "T", T, "Q", 0, "Water") / 1000)
            f = -math.log(a) / (nu * MW * m)
        out.append((T, m, f))
    return out


FORM = {   # measured salt: (cation, anion, charge number of the anion, with Cphi)
    "Na formate": ("Na+", "HCOO-", 1, True), "Na acetate": ("Na+", "CH3COO-", 1, True), "K acetate": ("K+", "CH3COO-", 1, True), "Na propionate": ("Na+", "C2H5COO-", 1, True),
    "Na H succinate": ("Na+", "C4H5O4-", 1, True), "K H succinate": ("K+", "C4H5O4-", 1, True), "Na H adipate": ("Na+", "C4H8(COOH)COO-", 1, False),
    "K H adipate": ("K+", "C4H8(COOH)COO-", 1, False), "Na2 fumarate": ("Na+", "trans-C2H2(COO)2-2", 2, True), "Na2 maleate": ("Na+", "C4H2O4-2", 2, True),
    "K formate": ("K+", "HCOO-", 1, True), "Na H2 citrate": ("Na+", "C6H7O7-", 1, False), "Na2 H citrate": ("Na+", "C6H6O7-2", 2, True), "Na3 citrate": ("Na+", "C6H5O7-3", 3, True),
    "K3 citrate": ("K+", "C6H5O7-3", 3, True), "(NH4)2 H citrate": ("NH4+", "C6H6O7-2", 2, True),
    # not organic, but the same tables and the same way: the phosphate buffers need them
    "Na H2 phosphate": ("Na+", "H2PO4-", 1, True), "K H2 phosphate": ("K+", "H2PO4-", 1, True), "Na2 H phosphate": ("Na+", "HPO4-2", 2, True), "K2 H phosphate": ("K+", "HPO4-2", 2, True),
}
RANGE = {"K formate": (0.5, 8), "Na2 H citrate": (0.25, 2.5), "Na H2 citrate": (0.3, 1.2), "Na3 citrate": (0.4, 1.7), "K3 citrate": (0.2, 3.5), "(NH4)2 H citrate": (0.4, 3.3),
         "K2 tartrate": (0.2, 5), "K2 oxalate": (0.2, 2.5), "NaK tartrate": (0.2, 2.5)}
BETA1 = {"Na H2 citrate": 0.18}   # measured from 0.3 mol/kg on only, which cannot fix the dilute part: beta1 of the other acid salts (0.175 to 0.186)
EXTRA = {"Na butyrate": 1, "Na valerate": 1, "Na H malonate": 1, "K H malonate": 1, "K2 tartrate": 2, "K2 oxalate": 2, "NaK tartrate": 2}   # only to test the loans


@lru_cache(None)
def fitted():
    """{salt: (p, charge number, largest molality, deviations in %, source text, source ids)}"""
    out = {}
    for name in [*FORM, *EXTRA]:
        z, c = FORM[name][2:] if name in FORM else (EXTRA[name], True)
        if name in tables():
            t = tables()[name]
            p, dev = fit_table(z, t["rows"], c)
            lo, hi = t["rows"][0][0], t["rows"][-1][0]
            text, ids = f"the evaluated values at 25 degC, {lo:g} to {hi:g} mol/kg, {t['table']}", [t["source_id"]]
        else:
            lo, hi = RANGE[name]
            rows = [r for r in osmotic(name) if lo <= r[1] <= hi]
            p, dev = fit_osmotic(z, rows, c, BETA1.get(name))
            Ts = sorted({r[0] for r in rows})
            hi = max(r[1] for r in rows)
            s = sets()[name]
            wet = np.mean([abs(math.exp(-(salt(p, z, m, T)[0] - f) * s["ions"] * MW * m) - 1) * 100 for T, m, f in rows])
            text = (f"measured {s['property'].split(',')[0].lower().replace('(relative) activity', 'water activities')}s, {min(r[1] for r in rows):.2g} to {hi:.3g} mol/kg, "
                    f"{Ts[0] - 273.15:.0f}{f' to {Ts[-1] - 273.15:.0f}' if len(Ts) > 1 else ''} degC, ThermoML Archive {s['doi']} set {s['set']}; average deviation of the water activity {wet:.2f} %{'; beta1 not fitted, taken from the other acid salts' if name in BETA1 else ''}").replace("activitys", "activities").replace("activitiess", "activities")
            ids = ["nist-thermoml-archive"]
        out[name] = (p, z, hi, dev, text, ids)
    return out


BENZOATE = [0.177, 0.34, 0.0]   # Na+ with benzoate: the abstract of doi 10.4152/pea.200101073, free to read
INORGANIC = {"NaCl": 1, "KCl": 1, "NH4Cl": 1, "NaNO3": 1, "NH4NO3": 1, "Na2SO4": 2, "(NH4)2SO4": 2}


@lru_cache(None)
def known():
    """{salt: (p, charge number, largest molality)} of everything a loan is tested on"""
    out = {k: v[:3] for k, v in fitted().items()}
    out["Na benzoate"] = (BENZOATE, 1, 1.0)
    t = read("activity_25C.json")["salts"]
    for s, z in INORGANIC.items():
        rows = [r for r in t[s]["rows"] if 0.1 <= r[0] <= 3.5 and r[2]] or [r for r in t[s]["rows"] if 0.1 <= r[0] <= 3.5]
        out[s] = (fit_table(z, rows)[0] if rows[0][2] else fit_osmotic(z, [(T0, r[0], r[1]) for r in rows])[0], z, rows[-1][0])
    return out


# ---- estimates ------------------------------------------------------------------------------------------------------------
REACH = {1: 2.0, 2: 1.0, 3: 0.5}   # an estimate is tested, and used without a further warning, up to this molality of the salt: ionic strength 2 or 3


def error(true, p):
    """The largest error in % of phi and gamma when p stands for the measured salt `true`, from 0.1 mol/kg to REACH"""
    q, z, top = known()[true]
    m = [v for v in (0.1, 0.2, 0.3, 0.5, 0.7, 1.0, 1.5, 2.0) if v <= min(REACH[z], top) + 1e-9]
    d = np.array([[a / b - 1 for a, b in zip(salt(p, z, v), salt(q, z, v))] for v in m]) * 100
    return np.abs(d).max(0)


num = lambda s: np.array(known()[s][0])
STEP = lambda a, b: num(b) - num(a)   # from the sodium salt a to the potassium salt b
SIMPLE = ["Na acetate", "Na butyrate", "Na valerate", "Na benzoate"]
ONE = ["Na formate", "Na propionate", *SIMPLE, "Na H malonate", "Na H succinate", "Na H adipate", "Na H2 citrate"]
RULES = {   # name: (what is said, [(measured salt, the numbers that stand for it)])
    "carboxylate": ("sodium propionate for the salt of another acid with one COOH group", lambda: [(s, num("Na propionate")) for s in SIMPLE]),
    "acid salt": ("sodium hydrogen succinate for the salt of another acid that kept one COOH group", lambda: [(s, num("Na H succinate")) for s in ("Na H malonate", "Na H adipate", "Na H2 citrate")]),
    "acid salt K": ("potassium hydrogen succinate, in the same way", lambda: [(s, num("K H succinate")) for s in ("K H malonate", "K H adipate")]),
    "close": ("disodium maleate for salts with two COO- groups close together or with OH groups", lambda: [(s, num("Na2 maleate")) for s in ("Na2 H citrate", "K2 tartrate", "K2 oxalate", "NaK tartrate")]),
    "apart": ("disodium fumarate for salts with two COO- groups far apart; the only measured salt of this kind, so the error is that of taking the other kind", lambda: [("Na2 fumarate", num("Na2 maleate")), ("Na2 maleate", num("Na2 fumarate"))]),
    "untested": ("an untested likeness (phenol): the largest error of sodium propionate for any measured organic salt with one charge", lambda: [(s, num("Na propionate")) for s in ONE]),
    "ortho": ("an untested likeness (salicylate; its choline salt acts far weaker than choline acetate, so an acid salt stands for it): the largest error of sodium hydrogen succinate for any measured organic salt with one charge", lambda: [(s, num("Na H succinate")) for s in ONE]),
    "three": ("trisodium citrate for the phosphate ion; no other salt with three charges was measured, so the error is that of its sodium salt standing for its potassium salt. Two phosphate solutions with caustic, never fitted, come within 0.024 in pH", lambda: [("K3 citrate", num("Na3 citrate"))]),
    "K step": ("the sodium salt, changed by the measured step from sodium to potassium acetate (tested with acid salts too, there with the step of the succinates)", lambda: [("K formate", num("Na formate") + STEP("Na acetate", "K acetate")),
               ("K H malonate", num("Na H malonate") + STEP("Na H succinate", "K H succinate")), ("K H adipate", num("Na H adipate") + STEP("Na H succinate", "K H succinate"))]),
    "K same": ("the sodium salt as it is", lambda: [("K2 tartrate", num("NaK tartrate")), ("K3 citrate", num("Na3 citrate"))]),
    "NH4": ("the sodium salt as it is", lambda: [("NH4Cl", num("NaCl")), ("NH4NO3", num("NaNO3")), ("(NH4)2SO4", num("Na2SO4")), ("(NH4)2 H citrate", num("Na2 H citrate"))]),
}


def choline(name):
    """The mean osmotic coefficient against choline acetate, 1 to 3 mol/kg: what an OH group does (measured, one laboratory)"""
    f = lambda n: tuple(zip(*sorted((m, y) for _, m, y in osmotic(n))))
    m = np.arange(1.0, 3.01, 0.25)
    return 100 * np.abs(np.interp(m, *f("choline acetate")) / np.interp(m, *f(name)) - 1).max()


def ammonium_like(name):
    """Largest error in % of phi when NH4Cl stands for a chloride of an organic cation, 0.1 to 2 mol/kg"""
    return max(100 * abs(salt(num("NH4Cl"), 1, m, T)[0] / f - 1) for T, m, f in osmotic(name) if 0.1 <= m <= 2)


@lru_cache(None)
def loan_errors():
    """{rule: (phi, gamma)} in %, the largest over the salts it was tested on"""
    out = {k: tuple(np.max([error(s, p) for s, p in f()], axis=0)) for k, (_, f) in RULES.items()}
    a = np.array(out["carboxylate"])
    out["hydroxy"] = (max(a[0], choline("choline lactate"), choline("choline glycolate")), a[1])
    phi = max(ammonium_like(n) for n in ("choline chloride", "guanidinium chloride", "tetramethylammonium chloride"))
    out["organic cation"] = (phi, 2 * phi)   # gamma was not measured: twice the error of phi, as in the other rules
    return out


NA_LIKE = {   # anion: (measured salt whose numbers it takes, rule); the anions with one charge number
    "C2H3COO-": ("Na propionate", "carboxylate"), "CH3CO(CH2)2COO-": ("Na propionate", "carboxylate"), "C4H3OCOO-": ("Na benzoate", "carboxylate"),
    "CH3CH(OH)COO-": ("Na acetate", "hydroxy"), "CH2(OH)COO-": ("Na acetate", "hydroxy"), "HO(CH2)2COO-": ("Na acetate", "hydroxy"),
    "C6H4(OH)COO-": ("Na H succinate", "ortho"), "C6H5O-": ("Na propionate", "untested"),
    **{a: ("Na H succinate", "acid salt") for a in ("trans-C2H2(COOH)COO-", "C4H3O4-", "C3H4(COOH)COO-", "C2H3(OH)(COOH)COO-", "(CHOH)4(COOH)COO-", "o-C6H4(COOH)COO-", "m-C6H4(COOH)COO-", "p-C6H4(COOH)COO-", "C4H2O(COOH)COO-")},
    **{a: ("Na2 maleate", "close") for a in ("C4H4O4-2", "C3H4(COO)2-2", "C2H3(OH)(COO)2-2", "(CHOH)4(COO)2-2", "o-C6H4(COO)2-2", "C6H4(O)COO-2")},
    **{a: ("Na2 fumarate", "apart") for a in ("C4H8(COO)2-2", "m-C6H4(COO)2-2", "p-C6H4(COO)2-2", "C4H2O(COO)2-2")},
    "PO4-3": ("Na3 citrate", "three"),
}
CATIONS = {"C2H7NOH+": "ethanolammonium", "C4H11NO2H+": "diethanolammonium", "C5H13NO2H+": "methyldiethanolammonium", "CH5NH+": "methylammonium", "C5H5NH+": "pyridinium", "C6H5NH3+": "anilinium"}


def both(*rules):
    """Errors of two loans, one after the other: added as squares"""
    e = np.array([loan_errors()[r] for r in rules])
    return np.sqrt((e**2).sum(0))


def is_organic(pair):
    """A pair this file adds to pitzer.json"""
    return any(re.search(r"^C\d?H|COO|CHOH|PO4", s) or s in SPECIES for s in (pair["cation"], pair["anion"]))


def name_of(ion):
    return {"C4H5O4-": "hydrogen succinate", "CH3COO-": "acetate", "C4H2O4-2": "maleate", "Cl-": "chloride"}.get(ion) or SPECIES[ion][0].replace(" ion", "")


def pair_records():
    """The pairs for pitzer.json: fitted, taken from an article, estimated"""
    I = lambda z, m: round(m * z * (z + 1) / 2, 3)
    write = lambda c, a, p: {"cation": c, "anion": a, "beta0": [float(f"{p[0]:.5g}")], "beta1": [float(f"{p[1]:.5g}")], **({"Cphi": [float(f"{p[2]:.5g}")]} if p[2] else {})}
    out, have = [], {}
    for name, (c, a, z, _) in FORM.items():
        p, _, top, dev, text, ids = fitted()[name]
        have[c, a] = (p, z, name)
        out.append({**write(c, a, p), "tier": "fitted", "source_ids": ids,
                    "source": f"Fitted for CHEPTA (validation/python/organic_ions.py) to {text}: average deviation {dev.mean():.2f} %, largest {dev.max():.2f} %",
                    "T_K": [T0, T0], "checked": {"salt": name, "m_max": top, "largest_deviation_percent": round(float(dev.max()), 2), "source_id": ids[0]}, "I_max": I(z, top)})
    have["Na+", "C6H5COO-"] = (BENZOATE, 1, "Na benzoate")
    out.append({**write("Na+", "C6H5COO-", BENZOATE), "tier": "databank", "source_ids": ["mendonca-2001-benzoate"],
                "source": "Cells with NaCl and sodium benzoate at 25 degC; the two numbers are printed in the free abstract, the range and the uncertainty are not. Used to 1 mol/kg: above it the ions of the benzoates gather (abstract of doi 10.1139/v73-320)",
                "T_K": [T0, T0], "I_max": 1.0})

    def estimate(c, a, p, z, like, rule, err):
        have[c, a] = (list(p), z, None)
        f, y = (int(math.ceil(v)) for v in err)
        # the text of the warning names "like", so the error stands there too
        out.append({**write(c, a, p), "tier": "estimate", "like": f"{like}; error up to {f} %, in activity coefficients {y} %",
                    "uncertainty": {"osmotic_percent": f, "activity_percent": y, "to_mol_kg": REACH[z], "rule": rule}, "source_ids": sorted({i for n in RULE_SOURCES[rule] for i in n}),
                    "source": f"Not measured: {like}. The error is the largest that the same loan makes for salts that were measured (validation/python/organic_ions.py)", "T_K": [T0, T0], "I_max": I(z, REACH[z])})

    label = {"Na propionate": "sodium propionate", "Na benzoate": "sodium benzoate", "Na acetate": "sodium acetate", "Na H succinate": "sodium hydrogen succinate", "Na2 maleate": "disodium maleate", "Na2 fumarate": "disodium fumarate", "Na3 citrate": "trisodium citrate"}
    na = {}
    for a, (s, rule) in NA_LIKE.items():
        z = known()[s][1]
        na[a] = rule
        estimate("Na+", a, num(s), z, label[s], rule, loan_errors()[rule])
    anions = list(dict.fromkeys(a for _, a in have))
    for a in anions:
        p, z, measured = have["Na+", a]
        own = na.get(a)
        if ("K+", a) not in have:
            if z == 1 and own in ("acid salt", "ortho") or a == "C6H7O7-":
                rule = own or "acid salt"
                estimate("K+", a, num("K H succinate"), 1, "potassium hydrogen succinate", rule, loan_errors()[rule])
            elif z == 1:
                e = both("K step", own) if own else loan_errors()["K step"]
                estimate("K+", a, np.array(p) + STEP("Na acetate", "K acetate"), 1, f"{'sodium ' + name_of(a) if measured else label[NA_LIKE[a][0]]}, changed by the measured step from sodium to potassium acetate", own or "K step", e)
            else:
                e = both("K same", own) if own else loan_errors()["K same"]
                estimate("K+", a, p, z, f"the sodium salt{'' if measured else ', itself taken from ' + label[NA_LIKE[a][0]]}", own or "K same", e)
        if ("NH4+", a) not in have:
            e = both("NH4", own) if own else loan_errors()["NH4"]
            estimate("NH4+", a, p, z, f"the sodium salt{'' if measured else ', itself taken from ' + label[NA_LIKE[a][0]]}", own or "NH4", e)
    for c in CATIONS:
        estimate(c, "Cl-", num("NH4Cl"), 1, "ammonium chloride" + (" (not tested for an ion with a ring)" if c in ("C5H5NH+", "C6H5NH3+") else ""), "organic cation", loan_errors()["organic cation"])
    return out


HW, GB, TM, FB = ["hamer-wu-1972"], ["goldberg-1981-uni-bivalent"], ["nist-thermoml-archive"], ["mendonca-2001-benzoate"]
RULE_SOURCES = {"carboxylate": [HW, FB], "hydroxy": [HW, TM], "untested": [HW], "ortho": [HW], "acid salt": [HW, TM], "close": [GB, TM], "apart": [GB], "three": [TM], "K step": [HW, TM], "K same": [GB, TM], "NH4": [HW, GB, TM], "organic cation": [HW, TM]}


def react_records():
    """Ions that bind each other almost completely, so that a missing pair says nothing: H+ with the ion of a weak acid, OH- with an acid that still has a proton"""
    earlier = ["H2PO4-", "HPO4-2", "PO4-3", "CH3COO-", "C4H5O4-", "C4H4O4-2", "C6H7O7-", "C6H6O7-2", "C6H5O7-3", "C4H3O4-", "C4H2O4-2"]
    anions = [*earlier, *(s for s in SPECIES if s.endswith("-") or s.endswith("-2"))]
    acids = ["H2PO4-", "HPO4-2", "C4H5O4-", "C6H7O7-", "C6H6O7-2", "C4H3O4-", *(s for s in SPECIES if "(COOH)COO-" in s)]
    return [["H+", a] for a in anions] + [["OH-", a] for a in acids] + [[c, "OH-"] for c in CATIONS]


# ---- refresh the two data files -------------------------------------------------------------------------------------------
def refresh_srd46(folder):
    rows = lambda f: [line.rstrip("\n").split("\t") for line in open(Path(folder) / f"{f}.txt", encoding="latin-1")]
    plain = lambda s: re.sub("<[^>]*>", "", s or "")
    name = {r[0]: r[1] for r in rows("liganden") if len(r) > 3}
    what, kind = {r[0]: plain(r[1]) for r in rows("beta_definition")}, {r[0]: r[1] for r in rows("constanttyp")}
    want = {str(v[2]) for v in REACTIONS.values() if v[2]}
    out = []
    for r in rows("verkn_ligand_metal"):
        if r[1] in want and r[2] == "68" and what.get(r[3]) in (HL, H2L) and r[6] in ("0.0", "0.1") and r[10] in ("\\N", "0", "") or \
                r[1] in want and r[2] == "68" and what.get(r[3]) in (HL, H2L) and r[6] == "0.0":
            v = r[7]
            out.append([int(r[1]), name[r[1]], what[r[3]], kind[r[4]], int(float(r[5])), float(r[6]), float(v.strip("()")), "in brackets" if "(" in v else r[9] if r[9] != "0" else ""])
    out.sort(key=lambda r: (r[0], r[2], r[3], r[5], r[4]))
    lit = {r[0]: r[1] for r in rows("literature_alt")}
    refs = {}
    for r in rows("verkn_ligand_metal_literature"):
        if r[1] in want and r[2] == "68" and r[5] == "0":
            refs.setdefault(name[r[1]], []).append(lit.get(r[4], "?"))
    doc = {"about": "Protonation constants of organic acids and bases (log10 K), heats (kJ/mol) and entropies (J/(mol K)) of protonation in water, NIST Standard Reference Database 46, Version 8.0, read from its SQL tables by validation/python/organic_ions.py --srd46. A pK is the log10 K of its last proton; the heat of dissociation is minus the heat of protonation. in brackets: SRD 46 calls the value questionable. T in degC, I in mol/L. references: the articles the database used for these ligands. SELECTED AND REARRANGED by CHEPTA on 2026-12-29: only these ligands, only ionic strength 0 and 0.1; the numbers are not changed.",
           "sources": {SRD: {"citation": "R. M. Smith, A. E. Martell, R. J. Motekaitis, NIST Critically Selected Stability Constants of Metal Complexes Database, NIST Standard Reference Database 46, Version 8.0, National Institute of Standards and Technology", "doi": "10.18434/M32154", "open_copy": "https://data.nist.gov/od/id/mds2-2154", "access": "NIST open license"}},
           "columns": ["ligand", "name", "constant", "kind", "T_C", "I", "value", "remark"], "rows": out, "references": refs}
    from electrolyte_data import dump
    (DATA / "organic_srd46.json").write_text(dump(doc))
    print(len(out), "rows")


SETS = [   # name, doi, set, ions per formula
    ("K formate", "10.1021/je900487a", 2, 2), ("Na formate, vapour pressure", "10.1021/je900487a", 1, 2), ("K acetate, dilute", "10.1021/je800307g", 1, 2),
    ("Na3 citrate", "10.1021/je034258r", 1, 4), ("Na3 citrate, second laboratory", "10.1016/j.fluid.2018.03.002", 13, 4), ("K3 citrate", "10.1016/j.fluid.2007.03.027", 1, 4),
    ("Na2 H citrate", "10.1021/je100864e", 1, 3), ("Na H2 citrate", "10.1021/je100864e", 5, 2), ("(NH4)2 H citrate", "10.1016/j.jct.2010.08.021", 5, 3),
    ("K2 tartrate", "10.1021/je700751a", 1, 3), ("K2 oxalate", "10.1021/je100760v", 1, 3), ("NaK tartrate", "10.1016/j.jct.2016.04.022", 1, 3),
    ("choline chloride", "10.1016/j.fluid.2013.10.032", 1, 2), ("choline acetate", "10.1016/j.fluid.2013.10.032", 2, 2), ("choline glycolate", "10.1016/j.fluid.2013.10.032", 8, 2),
    ("choline lactate", "10.1016/j.fluid.2013.10.032", 9, 2), ("guanidinium chloride", "10.1021/acs.jced.8b01142", 2, 2), ("tetramethylammonium chloride", "10.1021/je400821q", 5, 2),
]


def refresh_thermoml(folder):
    import thermoml_read
    from electrolyte_data import dump
    out = []
    for name, doi, number, ions in SETS:
        rec = thermoml_read.parse((Path(folder) / f"{doi}.xml").read_bytes())
        s = next(x for x in rec["sets"] if int(x["number"]) == number)
        prop, = s["properties"].values()
        fixed = {q["type"]: q["value"] for q in s["constraints"]}
        v = {x["type"]: "v" + k for k, x in s["variables"].items()}
        rows = []
        for r in s["rows"]:
            T = r[v["Temperature, K"]] if "Temperature, K" in v else fixed["Temperature, K"]
            if "Molality, mol/kg" in v:
                rows.append([T, r[v["Molality, mol/kg"]], r["p1"]])
            else:   # choline salts: mole fraction and activity coefficient of water
                x = r[v["Mole fraction"]]
                rows.append([T, round((1 - x) / x / MW, 4), round(x * r["p1"], 6)])
        c = rec["citation"]
        out.append({"name": name, "doi": doi, "set": number, "authors": [a.split("[")[0] for a in c["authors"]], "title": c["title"], "journal": c["journal"], "year": int(c["year"]), "volume": c["volume"], "pages": c["pages"],
                    "ions": ions, "property": prop["name"] if "Molality, mol/kg" in v else "(Relative) activity", **({} if "Molality, mol/kg" in v else {"converted": "from the mole fraction and the activity coefficient of water"}),
                    "columns": ["T_K", "m", "value"], "rows": rows})
        print(name, len(rows))
    doc = {"about": "Measured sets of the NIST ThermoML Archive for salts of organic acids and bases in water: T in K, molality in mol/kg, and the osmotic coefficient, the water activity or the vapour pressure in kPa. ions: ions per formula of the salt. Which are fitted and which test: validation/python/organic_ions.py, by which this file is made (--thermoml).",
           "sources": {"thermoml-archive": {"citation": "ThermoML/Data Archive, National Institute of Standards and Technology", "doi": "10.18434/mds2-2422", "open_copy": "https://data.nist.gov/od/ds/mds2-2422/ThermoML.v2020-09-30.tgz", "access": "NIST open license"}},
           "sets": out}
    (DATA / "organic_thermoml.json").write_text(dump(doc))


# ---- independent checks: a certified pH, and solubilities -----------------------------------------------------------------
def equilibrium(acid, chain, total, cation=None, alkali=0.0, T=T0, table=None):
    """An acid (0 to 3 steps, all its species in `chain`, most protons first) and alkali salt in water: molalities, ln gamma and ln a_w.
    Halving the ln activity of H+ inside a loop over the activity coefficients; the Pitzer sums of reference_pitzer.py."""
    from electrolyte_data import dump  # noqa: F401  (the same folder)
    root = Path(__file__).resolve().parents[2] / "src" / "data"
    ions, doc = json.loads((root / "ions.json").read_text()), table or json.loads((root / "pitzer.json").read_text())
    charges = {s: r["charge"] for s, r in ions["species"].items()}
    model = Pitzer(doc, charges)
    def lnk(r):
        if "log10K" in r:
            a, b, c, d, e, f = r["log10K"]
            return math.log(10) * (a + b * T + c / T + d * math.log10(T) + e / T**2 + f * T * T)
        return -r["pK"] * math.log(10) - r["dH_J_mol"] / 8.314462618 * (1 / T - 1 / T0) + r["dCp_J_molK"] / 8.314462618 * (T0 / T - 1 + math.log(T / T0))
    ks = [lnk(next(r for r in ions["reactions"] if r["stoichiometry"].get(a) == -1 and r["stoichiometry"].get(b) == 1)) for a, b in zip(chain, chain[1:])]
    kw = lnk(ions["reactions"][0])
    lg, law, m = {}, 0.0, {}
    for _ in range(200):
        G = lambda s: lg.get(s, 0.0)
        def at(x):   # x = ln m of H+
            w = [0.0]
            for (a, b), k in zip(zip(chain, chain[1:]), ks):
                w.append(w[-1] + k - x - G("H+") + G(a) - G(b))
            top = max(w)
            e = [math.exp(v - top) for v in w]
            out = {s: total * v / sum(e) for s, v in zip(chain, e)}
            out["H+"] = math.exp(x)
            out["OH-"] = math.exp(kw + law - x - G("H+") - G("OH-"))
            if cation:
                out[cation] = alkali
            return out
        lo, hi = -40.0, 3.0
        for _ in range(80):
            mid = (lo + hi) / 2
            if sum(v * charges[s] for s, v in at(mid).items()) > 0:
                hi = mid
            else:
                lo = mid
        m = at(lo)
        new, _, law2 = model.solve(m, T)
        step = max(abs(new[s] - G(s)) for s in new)
        lg, law = {s: (new[s] + G(s)) / 2 for s in new}, law2
        if step < 1e-10:
            break
    return m, lg, law


def phthalate_ph():
    """pH of 0.05 mol/kg potassium hydrogen phthalate against the certificate of NIST SRM 185i; without the estimated pairs too"""
    doc = json.loads((Path(__file__).resolve().parents[2] / "src/data/pitzer.json").read_text())
    bare = {**doc, "pairs": [p for p in doc["pairs"] if p["tier"] != "estimate"]}
    out = []
    for t, ph in read("organic_buffer_ph.json")["phthalate"]["rows"]:
        v = []
        for table in (doc, bare):
            m, lg, _ = equilibrium("phthalic", ["o-C6H4(COOH)2", "o-C6H4(COOH)COO-", "o-C6H4(COO)2-2"], 0.05, "K+", 0.05, t + 273.15, table)
            v.append(-(math.log(m["H+"]) + lg["H+"]) / math.log(10))
        out.append((t, ph, *v))
    return out


SOLUBLE = {"terephthalic-acid": ["p-C6H4(COOH)2", "p-C6H4(COOH)COO-", "p-C6H4(COO)2-2"], "fdca": ["C4H2O(COOH)2", "C4H2O(COOH)COO-", "C4H2O(COO)2-2"],
           "salicylic-acid": ["C6H4(OH)COOH", "C6H4(OH)COO-"], "benzoic-acid": ["C6H5COOH", "C6H5COO-"], "adipic-acid": ["C4H8(COOH)2", "C4H8(COOH)COO-", "C4H8(COO)2-2"], "succinic-acid": ["C4H6O4", "C4H5O4-", "C4H4O4-2"]}


def solubility():
    """Measured solubility in water nearest to 25 degC (validation/data/sle): how much of it is ions, and the pH"""
    out = []
    for c, chain in SOLUBLE.items():
        d = json.loads((DATA.parent / "sle" / f"{c}.json").read_text())
        pts = [(r["T_K"], r["x_solute"] / (1 - r["x_solute"]) / MW) for s in d["sets"] if s.get("solvent") == "water" for r in s["rows"] if abs(r["T_K"] - T0) < 1.0]
        extra = ""
        if c == "terephthalic-acid":
            pts = [(r["T_K"], r["x_solute"] / MW) for s in d["sets"] if s.get("solvent") == "water" and "je300263z" in s["doi"] for r in s["rows"][:1]]
            extra = "(coldest measured point)"
        m = float(np.median([p[1] for p in pts]))
        T = pts[0][0] if extra else T0
        r, lg, _ = equilibrium(c, chain, m, T=T)
        out.append((c, T - 273.15, m, 100 * (1 - r[chain[0]] / m), -(math.log(r["H+"]) + lg["H+"]) / math.log(10), len(pts), extra))
    return out


# ---- report ---------------------------------------------------------------------------------------------------------------
def report():
    print("Fits at 25 degC (deviation in %, average and largest)")
    for n, (p, z, top, dev, _, _) in fitted().items():
        print(f"  {n:18} beta0 {p[0]:8.4f} beta1 {p[1]:7.4f} Cphi {p[2]:9.5f}  to {top:5.2f} mol/kg  {dev.mean():5.2f} {dev.max():6.2f}")
    print("Measured sets that were not fitted: osmotic coefficient, average, bias, largest (%)")
    for n, of, lo, hi in (("Na formate, vapour pressure", "Na formate", 0.5, 3.6), ("K acetate, dilute", "K acetate", 0.02, 0.3), ("Na3 citrate, second laboratory", "Na3 citrate", 0.4, 1.7)):
        d = np.array([100 * (salt(num(of), known()[of][1], m, T)[0] / f - 1) for T, m, f in osmotic(n) if lo <= m <= hi])
        w = np.array([100 * (math.exp(-(salt(num(of), known()[of][1], m, T)[0] - f) * sets()[n]["ions"] * MW * m) - 1) for T, m, f in osmotic(n) if lo <= m <= hi])
        print(f"  {n:32} n {len(d):3}  {np.abs(d).mean():5.2f} {d.mean():+6.2f} {np.abs(d).max():6.2f}   water activity {np.abs(w).mean():.2f} %")
    print("Loans: error of phi and of gamma (%) for each measured salt, 0.1 mol/kg to 2 (one charge), 1 (two), 0.5 (three)")
    for k, (text, f) in RULES.items():
        print(f"  {k}: {text}")
        for s, p in f():
            print("      %-18s %5.1f %5.1f" % (s, *error(s, p)))
    print("  hydroxy: choline lactate %.1f, choline glycolate %.1f against choline acetate" % (choline("choline lactate"), choline("choline glycolate")))
    print("  organic cation: " + ", ".join(f"{n} {ammonium_like(n):.1f}" for n in ("choline chloride", "guanidinium chloride", "tetramethylammonium chloride")))
    print("  used:", {k: tuple(round(float(x), 1) for x in v) for k, v in loan_errors().items()})
    print("pH of 0.05 mol/kg potassium hydrogen phthalate: degC, NIST SRM 185i, CHEPTA's numbers, without the estimated pairs")
    for t, ph, a, b in phthalate_ph():
        print(f"  {t:4} {ph:.3f} {a:.3f} {b:.3f}")
    print("Solubility in water: degC, mol/kg measured, % of it as ions, pH")
    for c, t, m, share, ph, n, extra in solubility():
        print(f"  {c:18} {t:5.1f} {m:9.5f} {share:6.1f} {ph:5.2f}  {n} points {extra}")
    print("Dissociation constants")
    for r in dissociation_records():
        print(f"  {r['id']:22} pK {r['pK']:<7} dH {r['dH_J_mol'] / 1000:7.2f}  dCp {r['dCp_J_molK']:5}  {r['tier']}  {r.get('approximate', '')}")


if __name__ == "__main__":
    if "--srd46" in sys.argv:
        refresh_srd46(sys.argv[sys.argv.index("--srd46") + 1])
    elif "--thermoml" in sys.argv:
        refresh_thermoml(sys.argv[sys.argv.index("--thermoml") + 1])
    else:
        report()
