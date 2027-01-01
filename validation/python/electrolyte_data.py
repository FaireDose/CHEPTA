"""The data of ions in water (proposal 0035, steps E1 and E2): src/data/ions.json and src/data/pitzer.json.

    python validation/python/electrolyte_data.py --pitzer PATH/pitzer.dat --write
    python validation/python/electrolyte_data.py --thermoml DIR           # refresh validation/data/electrolytes/thermoml_sets.json

--pitzer: the database file of PHREEQC 3.8.6 (U.S. Geological Survey),
https://water.usgs.gov/water-resources/software/PHREEQC/phreeqc-3.8.6-17100.tar.gz, database/pitzer.dat.
--thermoml: the unpacked bulk file of the NIST ThermoML Archive (doi 10.18434/mds2-2422, ThermoML.v2020-09-30.tgz).

1. ions.json: charge and formula of each species; formation data (validation/data/electrolytes/nbs1982.json); dissociation
   constants (dissociation_goldberg2002.json; water: the equation of pitzer.dat); the 12 apparent components.
2. pitzer.json: the terms of pitzer.dat for the ions CHEPTA has, unchanged, and the pairs with NH4+ and NO3- that the file
   does not have, fitted here to evaluated values at 25 degC (activity_25C.json). The measured sets of the ThermoML Archive
   are never fitted: they test the fit (reference_pitzer.py).
3. The largest ionic strength of each pair: where the model still follows the evaluated table within 2 % in the osmotic
   coefficient and 4 % in the mean activity coefficient.
4. Organic acids and bases: organic_ions.py, whose species, reactions and pairs (fitted, or estimated from a similar salt) are added here.
"""
import json
import math
import re
import sys
from pathlib import Path

import numpy as np
from chemicals.elements import molecular_weight
from scipy.optimize import least_squares

sys.path.insert(0, str(Path(__file__).resolve().parent))
import electrolyte_heats  # noqa: E402
import organic_ions  # noqa: E402
from reference_pitzer import DATA, ROOT, Pitzer  # noqa: E402

T0 = 298.15
IONS = {   # species: (name, charge)
    "H+": ("hydrogen ion", 1), "Li+": ("lithium ion", 1), "Na+": ("sodium ion", 1), "K+": ("potassium ion", 1),
    "NH4+": ("ammonium ion", 1), "Mg+2": ("magnesium ion", 2), "Ca+2": ("calcium ion", 2),
    "OH-": ("hydroxide ion", -1), "Cl-": ("chloride ion", -1), "Br-": ("bromide ion", -1), "NO3-": ("nitrate ion", -1),
    "HSO4-": ("hydrogen sulfate ion", -1), "SO4-2": ("sulfate ion", -2), "HCO3-": ("hydrogen carbonate ion", -1),
    "CO3-2": ("carbonate ion", -2), "CO2": ("dissolved carbon dioxide (with carbonic acid)", 0), "NH3": ("dissolved ammonia", 0),
}
SALTS = {  # id: (name, formula, CAS, ions, standard state of its own formation row)
    "sodium-chloride": ("Sodium chloride", "NaCl", "7647-14-5", {"Na+": 1, "Cl-": 1}, "cr"),
    "potassium-chloride": ("Potassium chloride", "KCl", "7447-40-7", {"K+": 1, "Cl-": 1}, "cr"),
    "sodium-hydroxide": ("Sodium hydroxide", "NaOH", "1310-73-2", {"Na+": 1, "OH-": 1}, "cr"),
    "potassium-hydroxide": ("Potassium hydroxide", "KOH", "1310-58-3", {"K+": 1, "OH-": 1}, "cr"),
    "hydrogen-chloride": ("Hydrogen chloride", "HCl", "7647-01-0", {"H+": 1, "Cl-": 1}, "g"),
    "sulfuric-acid": ("Sulfuric acid", "H2SO4", "7664-93-9", {"H+": 2, "SO4-2": 1}, "l"),
    "nitric-acid": ("Nitric acid", "HNO3", "7697-37-2", {"H+": 1, "NO3-": 1}, "l"),
    "sodium-sulfate": ("Sodium sulfate", "Na2SO4", "7757-82-6", {"Na+": 2, "SO4-2": 1}, "cr"),
    "sodium-carbonate": ("Sodium carbonate", "Na2CO3", "497-19-8", {"Na+": 2, "CO3-2": 1}, "cr"),
    "sodium-bicarbonate": ("Sodium bicarbonate", "NaHCO3", "144-55-8", {"Na+": 1, "HCO3-": 1}, "cr"),
    "calcium-chloride": ("Calcium chloride", "CaCl2", "10043-52-4", {"Ca+2": 1, "Cl-": 2}, "cr"),
    "ammonium-sulfate": ("Ammonium sulfate", "(NH4)2SO4", "7783-20-2", {"NH4+": 2, "SO4-2": 1}, "cr"),
    "sodium-sulfite": ("Sodium sulfite", "Na2SO3", "7757-83-7", {"Na+": 2, "SO3-2": 1}, "cr"),
}
ALIASES = {"hydrogen-chloride": ["hydrochloric acid"], "sodium-hydroxide": ["caustic soda", "caustic"], "potassium-hydroxide": ["caustic potash"],
           "sodium-chloride": ["salt", "halite"], "sodium-bicarbonate": ["sodium hydrogen carbonate"], "sodium-carbonate": ["soda ash"],
           "sodium-sulfite": ["sodium sulphite"]}
STATE = {"cr": "solid", "l": "liquid", "g": "ideal gas"}
SALT_IONS = {"HCl": ("H+", "Cl-"), "HBr": ("H+", "Br-"), "HNO3": ("H+", "NO3-"), "LiCl": ("Li+", "Cl-"), "LiBr": ("Li+", "Br-"),
             "LiOH": ("Li+", "OH-"), "LiNO3": ("Li+", "NO3-"), "NaCl": ("Na+", "Cl-"), "NaBr": ("Na+", "Br-"), "NaOH": ("Na+", "OH-"),
             "NaNO3": ("Na+", "NO3-"), "KCl": ("K+", "Cl-"), "KBr": ("K+", "Br-"), "KOH": ("K+", "OH-"), "KNO3": ("K+", "NO3-"),
             "NH4Cl": ("NH4+", "Cl-"), "NH4NO3": ("NH4+", "NO3-"), "Li2SO4": ("Li+", "SO4-2"), "Na2SO4": ("Na+", "SO4-2"),
             "K2SO4": ("K+", "SO4-2"), "(NH4)2SO4": ("NH4+", "SO4-2"), "Na2CO3": ("Na+", "CO3-2"), "NaHCO3": ("Na+", "HCO3-"),
             "MgSO4": ("Mg+2", "SO4-2"), "MgCl2": ("Mg+2", "Cl-"), "MgBr2": ("Mg+2", "Br-"), "CaCl2": ("Ca+2", "Cl-"),
             "Mg(NO3)2": ("Mg+2", "NO3-")}
FIT = {"NH4Cl": 7.405, "NH4NO3": 8, "(NH4)2SO4": 6, "HNO3": 6, "NaNO3": 6, "KNO3": 3.5, "LiNO3": 6, "Mg(NO3)2": 5}   # salt: largest molality fitted
# Pairs of pitzer.dat refitted at 25 degC to the evaluated tables, the Survey's temperature terms kept: salt, largest molality fitted.
# Only where no measured set that was not fitted gets clearly worse (reference_pitzer.py --refits). Tried and not taken: CaCl2,
# Na2SO4, K2SO4, Li2SO4 (docs/decisions/2026-12-29-03-ions-and-pitzer.md).
REFIT = {"NaOH": 8, "KOH": 8, "LiOH": 3.5, "MgCl2": 5.925, "HBr": 6}
# The file of 2024 changed Na+ with HCO3- together with its calcite equation: 5.8 % too low in the osmotic coefficient of
# NaHCO3 at 1 mol/kg. The numbers of the U.S. Geological Survey's own report of 1988 (Harvie and others 1984) miss by 0.2 %.
WRI88 = {"pair": {"cation": "Na+", "anion": "HCO3-", "beta0": [0.0277, 0, 0, 1.00e-3], "beta1": [0.0411, 0, 0, 1.10e-3]},
         "psi": (("Na+", "Cl-", "HCO3-"), [-0.015])}   # USGS WRI 88-4153, Attachment B, pages 150 to 153 (PDF pages 156 to 159)
# ions that react with each other almost completely: a missing pair between them says nothing
REACT = [["H+", "OH-"], ["H+", "CO3-2"], ["H+", "HCO3-"], ["NH4+", "OH-"], ["HSO4-", "OH-"], ["HSO4-", "CO3-2"], ["HSO4-", "HCO3-"], ["H+", "NH3"],
         ["H+", "SO3-2"], ["HSO3-", "OH-"], ["HSO3-", "CO3-2"], ["HSO4-", "SO3-2"]]
SULFITES = json.loads((DATA / "sulfite_fit.json").read_text())["pitzer"]   # Na+ with HSO3- and SO3-2, SO2: validation/python/sulfites.py
HOTTER = {"sulfite-1": 363.15, "sulfite-2": 363.15}   # K: pressures of SO2 over sulfite with bisulfite were compared to there


def nu(salt):
    c, a = SALT_IONS[salt]
    zc, za = IONS[c][1], -IONS[a][1]
    k = math.gcd(zc, za)
    return c, a, za // k, zc // k


def ionic(salt, m):
    c, a, nc, na = nu(salt)
    return m * (nc * IONS[c][1]**2 + na * IONS[a][1]**2) / 2


def model_values(model, salt, m, T=T0, A=None):
    """(phi, mean gamma) of one fully dissociated salt"""
    c, a, nc, na = nu(salt)
    lg, phi, _ = model.solve({c: nc * m, a: na * m}, T, A)
    return phi, math.exp((nc * lg[c] + na * lg[a]) / (nc + na))


def read_pitzer(path):
    """The PITZER block of pitzer.dat, for the ions of IONS."""
    text = Path(path).read_text(encoding="latin-1")
    block = re.search(r"^PITZER\s*$(.*?)^GAS_BINARY_PARAMETERS", text, re.S | re.M).group(1)
    n = {"B0": 2, "B1": 2, "B2": 2, "C0": 2, "THETA": 2, "LAMBDA": 2, "ZETA": 3, "PSI": 3}
    out, kind = {k: {} for k in n}, None
    for line in block.splitlines():
        words = line.split("#")[0].split()
        if not words:
            continue
        if words[0].startswith("-") and len(words) == 1 and words[0][1:] in n:
            kind = words[0][1:]
            continue
        sp, nums = words[:n[kind]], [float(w) for w in words[n[kind]:]]
        while len(nums) > 1 and nums[-1] == 0:
            nums.pop()
        if all(s in IONS for s in sp):
            assert tuple(sorted(sp)) not in out[kind], (kind, sp)
            out[kind][tuple(sorted(sp))] = nums
    return out


def pitzer_json(raw):
    pairs = {}
    for kind, name in (("B0", "beta0"), ("B1", "beta1"), ("B2", "beta2"), ("C0", "Cphi")):
        for k, v in raw[kind].items():
            c, a = sorted(k, key=lambda s: -IONS[s][1])
            pairs.setdefault((c, a), {"cation": c, "anion": a})[name] = v
    out = []
    order = list(IONS)
    for (c, a), p in sorted(pairs.items(), key=lambda kv: (order.index(kv[0][0]), order.index(kv[0][1]))):
        rec = {"cation": c, "anion": a}
        for name in ("beta0", "beta1", "beta2", "Cphi"):
            if name in p:
                rec[name] = p[name]
        rec["tier"], rec["source_ids"] = "databank", ["usgs-phreeqc-pitzer"]
        out.append(rec)
    group = lambda kind, key, name: [{key: sorted(k, key=order.index), name: v, "tier": "databank", "source_ids": ["usgs-phreeqc-pitzer"]}
                                     for k, v in sorted(raw[kind].items(), key=lambda kv: [order.index(s) for s in sorted(kv[0], key=order.index)])]
    return {"pairs": out, "theta": group("THETA", "ions", "theta"), "psi": group("PSI", "ions", "psi"),
            "lambda": group("LAMBDA", "species", "lambda"), "zeta": group("ZETA", "species", "zeta")}


def earlier_bicarbonate(doc):
    src = {"tier": "databank", "source_ids": ["usgs-wri-88-4153"]}
    doc["pairs"] = [{**WRI88["pair"], **src, "survey": survey(p)} if (p["cation"], p["anion"]) == ("Na+", "HCO3-") else p for p in doc["pairs"]]
    for p in doc["psi"]:
        if set(p["ions"]) == set(WRI88["psi"][0]):
            p["survey"] = {"psi": p["psi"]}
            p["psi"], p["source_ids"] = WRI88["psi"][1], src["source_ids"]
    return doc


def survey(p):
    """The numbers of pitzer.dat that CHEPTA replaced, kept in the record under "survey"."""
    return {k: p[k] for k in ("beta0", "beta1", "beta2", "Cphi") if k in p}


def with_survey(doc):
    """pitzer.json with the original numbers of pitzer.dat, to compare the equations with PHREEQC: without the pairs of organic ions, which PHREEQC does not have"""
    back = lambda p: p if "survey" not in p else {**{k: v for k, v in p.items() if k not in ("beta0", "beta1", "beta2", "Cphi", "psi", "survey")}, **p["survey"]}
    s4 = lambda ions: any(s in ("SO2", "HSO3-", "SO3-2") for s in ions)   # sulfites: PHREEQC's file has none   # noqa: E731
    return {**doc, "pairs": [back(p) for p in doc["pairs"] if not organic_ions.is_organic(p) and not s4((p["anion"],))], "psi": [back(p) for p in doc["psi"] if not s4(p["ions"])],
            "theta": [p for p in doc["theta"] if not s4(p["ions"])], "lambda": [p for p in doc["lambda"] if not s4(p["species"])]}


def refit(doc, salt, table, top):
    """The pair of `salt` with its first coefficients of beta0, beta1 and Cphi fitted to the table up to `top` mol/kg"""
    c, a, *_ = nu(salt)
    old = next(p for p in doc["pairs"] if (p["cation"], p["anion"]) == (c, a))
    new = fit(salt, table, top, old.get("beta2"))   # beta2 stays as it is
    out = []
    for p in doc["pairs"]:
        if (p["cation"], p["anion"]) == (c, a):
            q = {**{k: v for k, v in p.items() if k in ("cation", "anion", "beta2")}, **{k: new[k] + p.get(k, [0])[1:] for k in ("beta0", "beta1", "Cphi")},
                 "tier": "fitted", "source_ids": [table["source_id"], "usgs-phreeqc-pitzer"],
                 "source": new["source"] + ("; temperature terms of pitzer.dat" if any(len(p.get(k, [])) > 1 for k in ("beta0", "beta1", "Cphi")) else ""), "survey": survey(p)}
            out.append(q)
        else:
            out.append(p)
    return {**doc, "pairs": out}


CHARGES = {s: z for s, (_, z) in IONS.items()}
EMPTY = {"theta": [], "psi": [], "lambda": [], "zeta": []}


def fit(salt, table, top=None, beta2=None):
    c, a, *_ = nu(salt)
    rows = [r for r in table["rows"] if r[0] <= (top or FIT[salt]) + 1e-9]

    def record(p):
        return {"cation": c, "anion": a, "beta0": [p[0]], "beta1": [p[1]], "Cphi": [p[2]], **({"beta2": beta2} if beta2 else {})}

    def res(p):
        model = Pitzer({**EMPTY, "pairs": [record(p)]}, CHARGES)
        out = []
        for m, phi, gam in rows:
            f, y = model_values(model, salt, m)
            out.append(f / phi - 1)
            if gam is not None:
                out.append(math.log(y / gam))
        return out

    best = least_squares(res, [0.05, 0.2, 0.0], x_scale=[0.1, 0.5, 0.01], xtol=1e-12, ftol=1e-12)
    p = [float(f"{v:.5g}") for v in best.x]
    r = np.abs(res(p)) * 100
    rec = record(p)
    rec.update({"tier": "fitted", "source_ids": [table["source_id"]],
                "source": f"Fitted for CHEPTA (validation/python/electrolyte_data.py) to the evaluated values of {salt} at 25 degC, "
                          f"{rows[0][0]:g} to {rows[-1][0]:g} mol/kg, {table['table']}: average deviation {r.mean():.2f} %, largest {r.max():.2f} %"})
    return rec


T_CHECKED = {("Na+", "Cl-"), ("Ca+2", "Cl-"), ("Na+", "SO4-2")}   # compared with values up to 100 degC (reference_pitzer.py)


def temperatures(p):
    """Where a pair is known: 0 to 100 degC if compared there; 0 to 60 degC with temperature terms (the range of the U.S. Geological
    Survey's report WRI 88-4153, page 6); else 25 degC only."""
    if (p["cation"], p["anion"]) in T_CHECKED:
        return [273.15, 373.15]
    return [273.15, 333.15] if any(len(p.get(k, [])) > 1 for k in ("beta0", "beta1", "beta2", "Cphi")) else [T0, T0]


def sulfuric_limit(doc, table):
    """H+ with HSO4- and with SO4-2 are compared together, as sulfuric acid"""
    from reference_pitzer import sulfuric
    model, ok, worst, reach = Pitzer(doc, CHARGES), None, 0, 0
    for m, phi, gam in table["rows"]:
        n, f, y = sulfuric(model, m)
        dp, dg = abs(f / phi - 1) * 100, abs(y / gam - 1) * 100
        if m >= 0.5 and (dp > 2 or dg > 4):   # at 0.1 mol/kg phi is 2.4 % too high
            break
        ok, worst, reach = m, max(worst, dp, dg), sum(v * CHARGES[s]**2 for s, v in n.items()) / 2
    for p in doc["pairs"]:
        if p["cation"] == "H+" and p["anion"] in ("HSO4-", "SO4-2"):
            p["checked"] = {"salt": "H2SO4", "m_max": ok, "largest_deviation_percent": round(worst, 2), "source_id": table["source_id"]}
            p["I_max"] = round(reach, 3)


def limits(doc, tables):
    """The largest ionic strength at which each pair still follows its evaluated table, and what was compared."""
    model = Pitzer(doc, CHARGES)
    by_pair = {SALT_IONS[s]: s for s in tables if s != "H2SO4"}
    sulfuric_limit(doc, tables["H2SO4"])
    for p in doc["pairs"]:
        p["T_K"] = temperatures(p)
        salt = by_pair.get((p["cation"], p["anion"]))
        if not salt:
            continue
        ok, worst = None, 0
        for m, phi, gam in tables[salt]["rows"]:
            f, y = model_values(model, salt, m)
            dp, dg = abs(f / phi - 1) * 100, 0 if gam is None else abs(y / gam - 1) * 100
            if dp > 2 or dg > 4:
                break
            ok, worst = m, max(worst, dp, dg)
        if ok is None:   # the pair misses its table from the first row
            p["checked"] = {"salt": salt, "m_max": 0, "largest_deviation_percent": round(max(dp, dg), 2), "source_id": tables[salt]["source_id"]}
            continue
        p["checked"] = {"salt": salt, "m_max": ok, "largest_deviation_percent": round(worst, 2), "source_id": tables[salt]["source_id"]}
        p["I_max"] = round(ionic(salt, ok), 3)
    return doc


# a salt whose formula alone could mean three isomers, so it needs a name of its own (step E8); no formation data
def more_salts():
    return {"sodium-bisulfite": {"name": "Sodium bisulfite", "formula": "NaHSO3", "cas": "7631-90-5", "aliases": ["sodium hydrogen sulfite"], "MW": round(molecular_weight(atoms("NaHSO3")), 4),
                                 "ions": {"Na+": 1, "HSO3-": 1}, "formation": None},   # there is no dry NaHSO3: Na2S2O5 falls out
            "disodium-terephthalate": {"name": "Disodium terephthalate", "formula": "Na2C8H4O4", "cas": None, "aliases": ["sodium terephthalate", "Na2TP"], "MW": round(molecular_weight(atoms("Na2C8H4O4")), 4),
                                       "ions": {"Na+": 2, "p-C6H4(COO)2-2": 1}, "formation": None}}


def ions_json():
    nbs = json.loads((DATA / "nbs1982.json").read_text())
    rows = {(r[0], r[1]): r for r in nbs["rows"]}
    page = lambda r: f"NBS tables 1982, page {r[6]} (PDF page {r[7]})"

    def formation(r, state):
        return {"state": state, "Hf_J_mol": round(r[2] * 1000, 3), "Gf_J_mol": round(r[3] * 1000, 3), "S_J_molK": r[4], "Cp_J_molK": r[5],
                "tier": "databank", "source": page(r), "source_ids": ["nbs-tables-1982"]}

    species = {}
    for s, (name, z) in IONS.items():
        r = rows[(s, "ao")]
        if s == "NO3-":
            r = rows[("HNO3", "ai")]
        species[s] = {"name": name, "formula": s, "charge": z, "MW": round(molecular_weight(atoms(s)), 4), "formation": formation(r, "aqueous, 1 mol/kg ideal")}
        if s == "NO3-":
            species[s]["formation"]["source"] += ", row HNO3 (ai); the row of the ion itself (page 2-64) prints -205.0 and -108.74, which four other rows and CODATA (-206.85 +- 0.40) contradict"
    w = rows[("H2O", "l")]
    diss = json.loads((DATA / "dissociation_goldberg2002.json").read_text())
    reactions = [{
        "id": "water", "stoichiometry": {"H2O": -1, "H+": 1, "OH-": 1},
        "log10K": electrolyte_heats.WATER, "T_K": [273.15, 473.15], "tier": "fitted",
        "source": "Fitted for CHEPTA (validation/python/electrolyte_heats.py) to IAPWS R11-24 along 1 atm or the vapour pressure, 0 to 200 degC (within 0.007 in log10 K), with the heat and heat capacity of the reaction at 25 degC of the NBS tables 1982",
        "source_ids": ["iapws-r11-24", "nbs-tables-1982"]}]
    with_water = {"CO2": 1, "SO2": 1}
    for i, acid, base, pk, dh, dcp, approx, pg in diss["rows"]:
        st = {acid: -1, **({"H2O": -1} if acid in with_water else {}), "H+": 1, base: 1}
        rec = {"id": i, "stoichiometry": st, "pK": pk, "dH_J_mol": round(dh * 1000, 3), "dCp_J_molK": dcp, "T_K": [273.15, HOTTER.get(i, 333.15)], "tier": "databank",
               "source": f"Goldberg, Kishore and Lennen 2002, section 8, page {pg}", "source_ids": ["goldberg-2002-ionization"]}
        if approx:
            rec["approximate"] = [f"{a}_J_molK" for a in approx]
        reactions.append(rec)
    # the equations the Pitzer numbers of pitzer.dat were used with; CHEPTA's ion solver takes them with the PITZER model. Not that
    # of HSO4-: the same K at 25 degC, but a heat of -16.1 kJ/mol where Goldberg et al. give -22.4 and the NBS tables -21.9
    own = {"carbonate-2": [-107.8975, -0.03252849, 5151.79, 38.92561, -563713.9],
           "carbonate-1": [107.8975 - 464.1965, 0.03252849 - 0.09344813, 26986.16 - 5151.79, 165.75951 - 38.92561, 563713.9 - 2248628.9]}
    for r in reactions:
        if r["id"] in own:
            r["with_pitzer"] = {"log10K": [float(f"{v:.10g}") for v in own[r["id"]]], "source_ids": ["usgs-phreeqc-pitzer"]}
    extra = {}
    for r in reactions:
        for s in r["stoichiometry"]:
            if s not in species and s != "H2O":
                extra[s] = 1
    names = {"SO2": "dissolved sulfur dioxide (with sulfurous acid)", "HSO3-": "hydrogen sulfite ion", "SO3-2": "sulfite ion", "H3PO4": "phosphoric acid",
             "H2PO4-": "dihydrogen phosphate ion", "HPO4-2": "hydrogen phosphate ion", "PO4-3": "phosphate ion", "CH3COOH": "acetic acid", "CH3COO-": "acetate ion",
             "C4H6O4": "succinic acid", "C4H5O4-": "hydrogen succinate ion", "C4H4O4-2": "succinate ion", "C6H8O7": "citric acid", "C6H7O7-": "dihydrogen citrate ion",
             "C6H6O7-2": "hydrogen citrate ion", "C6H5O7-3": "citrate ion", "C4H4O4": "maleic acid", "C4H3O4-": "hydrogen maleate ion", "C4H2O4-2": "maleate ion",
             "C2H7NOH+": "monoethanolammonium ion", "C2H7NO": "monoethanolamine", "C4H11NO2H+": "diethanolammonium ion", "C4H11NO2": "diethanolamine",
             "CH5NH+": "methylammonium ion", "CH5N": "methylamine"}
    # the component of src/data/components.json that dissolves as this species: its names and CAS number then work for the pH too
    component = {"CO2": "carbon-dioxide", "NH3": "ammonia", "SO2": "sulfur-dioxide", "CH3COOH": "acetic-acid", "C4H6O4": "succinic-acid", "C6H8O7": "citric-acid",
                 "C2H7NO": "mea", "C4H11NO2": "dea", "CH5N": "methylamine"}
    for s in extra:
        z = charge(s)
        species[s] = {"name": names[s], "formula": s, "charge": z, "MW": round(molecular_weight(atoms(s)), 4), "formation": None}
    for s, c in component.items():
        species[s]["component"] = c
    salts = {}
    for i, (name, formula, cas, ions, st) in SALTS.items():
        salts[i] = {"name": name, "formula": formula, "cas": cas, "aliases": ALIASES.get(i, []), "MW": round(molecular_weight(atoms(formula)), 4), "ions": ions,
                    "formation": formation(rows[(formula, st)], STATE[st])}
    salts.update(more_salts())
    species.update(organic_ions.species_records(atoms, charge, molecular_weight))
    reactions += organic_ions.dissociation_records()
    return {
        "_about": "Ions and other species dissolved in water, their dissociation, and the salts, acids and bases that give them (proposal 0035, step E1). Made by validation/python/electrolyte_data.py; do not edit by hand. "
                  "Standard state of a dissolved species: 1 mol/kg water, ideal (infinite dilution); of water: the pure liquid; H+ is zero by convention. Formation data at 298.15 K and 0.1 MPa. A species id is its formula with the charge last (SO4-2). "
                  "reactions: K(T) from pK, dH and a constant dCp, or log10K = A + B T + C/T + D log10 T + E/T^2 + F T^2 (T in K). component: the component of components.json that dissolves as this species. with_pitzer: the equation to use together with src/data/pitzer.json. "
                  "salts: the 12 apparent components accepted on 2026-12-26, sodium sulfite and bisulfite (2026-12-31), and disodium terephthalate (step E8).",
        "water": {"formula": "H2O", "charge": 0, "MW": 18.015268, "formation": formation(w, "liquid")},
        "species": species, "reactions": reactions, "salts": salts,
        "organic": "Acids and bases among CHEPTA's components, added by validation/python/organic_ions.py. Isomers have the same formula, so their id carries the usual prefix: o-, m-, p- (phthalic, isophthalic, terephthalic acid) and trans- (fumaric acid). "
                   "tier estimate: pK not measured at ionic strength 0 and 25 degC, with uncertainty_pK. approximate: numbers taken from similar acids. no_open_data: components for which nothing usable was found.",
        "no_open_data": organic_ions.NO_OPEN_DATA,
    }


def charge(f):
    m = re.search(r"([+-])(\d*)$", f)
    return 0 if not m else (1 if m[1] == "+" else -1) * int(m[2] or 1)


def atoms(f):
    f = re.sub(r"[+-]\d*$", "", f)
    out = {}
    while "(" in f:
        f = re.sub(r"\(([^()]*)\)(\d*)", lambda m: m[1] * int(m[2] or 1), f)
    for el, n in re.findall(r"([A-Z][a-z]?)(\d*)", f):
        out[el] = out.get(el, 0) + int(n or 1)
    return out


SETS = [   # doi, set number, the salts of its variables in the order of the molality variables, kind
    ("10.1021/acs.jced.8b00400", 4, ["NH4Cl"]), ("10.1016/j.fluid.2005.07.011", 1, ["NH4Cl", "NH4NO3"]),
    ("10.1016/j.jct.2013.10.015", 5, ["(NH4)2SO4"]), ("10.1016/j.jct.2013.08.018", 70, ["(NH4)2SO4"]), ("10.1016/j.jct.2013.08.018", 69, ["KNO3"]),
    ("10.1016/j.jct.2013.08.018", 67, ["NaNO3"]), ("10.1016/j.jct.2013.08.018", 68, ["NaNO3"]), ("10.1016/j.fluid.2018.03.002", 15, ["NaNO3"]),
    ("10.1016/j.fluid.2009.12.028", 1, ["NaNO3"]), ("10.1016/j.jct.2017.05.006", 3, ["Mg(NO3)2"]),
    ("10.1016/j.jct.2017.05.006", 2, ["MgSO4", "Mg(NO3)2"]), ("10.1021/acs.jced.6b00357", 2, ["HNO3"]),
    ("10.1021/acs.jced.5b00203", 2, ["Na2SO4"]), ("10.1021/je900690d", 2, ["KCl"]),
    ("10.1021/je0200766", 1, ["NaCl", "Na2SO4"]), ("10.1021/acs.jced.6b00046", 1, ["CaCl2"]), ("10.1016/j.fluid.2018.03.002", 14, ["Na2CO3"]),
    ("10.1016/j.jct.2016.12.003", 4, ["KCl"]), ("10.1021/acs.jced.5b00260", 4, ["CaCl2"]),
    ("10.1021/acs.jced.8b00400", 1, ["NaOH"]), ("10.1016/j.jct.2015.07.049", 2, ["MgCl2"]), ("10.1021/acs.jced.6b00952", 7, ["MgCl2"]), ("10.1021/acs.jced.7b00459", 4, ["MgCl2"]),
    ("10.1021/je7002176", 1, ["MgCl2", "MgSO4"]), ("10.1021/je300852v", 1, ["CaCl2"]), ("10.1016/j.jct.2015.04.001", 2, ["CaCl2"]), ("10.1016/j.jct.2013.03.021", 2, ["CaCl2"]),
    ("10.1021/acs.jced.8b00003", 5, ["CaCl2"]), ("10.1021/acs.jced.6b00239", 1, ["Li2SO4", "MgSO4"]), ("10.1021/acs.jced.5b00987", 1, ["LiCl", "MgSO4"]),
    ("10.1021/acs.jced.8b00418", 1, ["Na2SO4", "K2SO4"]), ("10.1021/acs.jced.6b00239", 3, ["Li2SO4"]),
]
# solubility of a crystal in a brine: doi, set, brine salt, crystal
SOLUBILITY = [("10.1021/acs.jced.5b00005", 3, "MgCl2", "gypsum"), ("10.1021/acs.jced.5b00005", 5, "CaCl2", "gypsum"), ("10.1021/acs.jced.9b00175", 6, "CaCl2", "halite")]
LEFT_OUT = [   # sets that contradict pure water
    {"doi": "10.1021/je500623w", "sets": [1, 2, 3, 4], "reason": "vapour pressures of CaCl2, MgCl2, K2SO4 and MgSO4 solutions: up to 9 % above that of pure water at the same temperature (K2SO4, 0.2 mol/kg, 309.95 K, 6.8 kPa), which is impossible"},
    {"doi": "10.1016/j.fluid.2008.02.014", "sets": [1, 2, 4, 5], "reason": "boiling points of NaCl, CaCl2, KNO3 and KCl solutions: KCl at 1.49 mol/kg boils 6 K above water at 101.325 kPa, a water activity of 0.81 where every evaluated table gives 0.95"},
    {"doi": "10.1016/j.jct.2016.02.026", "sets": [7, 9], "reason": "boiling points of NaCl and KCl solutions: its own NaCl set misses the evaluated water activity of NaCl (Pitzer, Peiper and Busey 1984) by 2 % on average and 7 % at most"},
]


def thermoml(folder):
    import thermoml_read
    names = {"calcium chloride": "CaCl2", "magnesium chloride": "MgCl2", "potassium sulfate": "K2SO4", "magnesium sulfate": "MgSO4", "sodium sulfate": "Na2SO4",
             "potassium chloride": "KCl", "sodium chloride": "NaCl", "sodium carbonate": "Na2CO3", "ammonium chloride (nh4cl)": "NH4Cl", "ammonium nitrate": "NH4NO3",
             "ammonium sulfate": "(NH4)2SO4", "potassium nitrate": "KNO3", "sodium nitrate": "NaNO3", "magnesium nitrate": "Mg(NO3)2", "nitric acid": "HNO3", "lithium sulfate": "Li2SO4", "lithium chloride": "LiCl", "sodium hydroxide": "NaOH", "water": "water"}
    out = []
    for doi, number, salts in SETS:
        rec = thermoml_read.parse((Path(folder) / f"{doi}.xml").read_bytes())
        c = rec["citation"]
        s = next(x for x in rec["sets"] if x["number"] == number)
        prop, = s["properties"].values()
        const = {q["type"]: q["value"] for q in s["constraints"]}
        rows, cols = [], []
        for k, v in s["variables"].items():
            cols.append(("v" + k, names[thermoml_read.name(rec["compounds"], v["compound"]).lower()] if v["compound"] else v["type"], v["type"]))
        if [x[1] for x in cols if x[2] == "Mole fraction"] == ["water"]:   # the record gives the mole fraction of water
            cols = [(k, salts[0] if w == "water" else w, "Mole fraction of water" if w == "water" else t) for k, w, t in cols]
        assert sorted(x[1] for x in cols if x[1] in SALT_IONS) == sorted(salts), (doi, number, cols)
        for r in s["rows"]:
            row = {"T_K": const.get("Temperature, K")}
            for key, what, kind in cols:
                if what in SALT_IONS:
                    if kind == "Mass fraction":
                        w = r[key]
                        row[what] = round(w / (1 - w) / molecular_weight(atoms(what)) * 1000, 5)
                    elif kind == "Mole fraction of water":
                        row[what] = round((1 - r[key]) / r[key] / 0.018015268, 5)
                    elif kind == "Mole fraction":
                        row[what] = round(r[key] / (1 - r[key]) / 0.018015268, 5)
                    else:
                        row[what] = r[key]
                elif what == "Temperature, K":
                    row["T_K"] = r[key]
                elif what == "Pressure, kPa":
                    row["P_kPa"] = r[key]
            row["value"] = r["p1"]
            rows.append(row)
        keys = list(rows[0])
        given = {k for _, _, k in cols}
        out.append({"doi": doi, "set": number, "authors": [a.split("[")[0] for a in c["authors"]], "title": c["title"], "journal": c["journal"], "year": int(c["year"]),
                    "volume": c["volume"], "pages": c["pages"], "salts": salts, "property": prop["name"], "P_kPa": const.get("Pressure, kPa"),
                    **({"converted": "molality from the " + "/".join(x.lower() for x in given if "raction" in x) + " of the record"} if any("raction" in x for x in given) else {}),
                    "columns": keys, "rows": [[r[k] for k in keys] for r in rows]})
        print(doi, number, salts, prop["name"], len(rows))
    crystals = []
    for doi, number, salt, solid in SOLUBILITY:
        rec = thermoml_read.parse((Path(folder) / f"{doi}.xml").read_bytes())
        s = next(x for x in rec["sets"] if x["number"] == number)
        const = {q["type"]: q["value"] for q in s["constraints"]}
        var = {v["type"]: "v" + k for k, v in s["variables"].items()}
        crystals.append({"doi": doi, "set": number, "title": rec["citation"]["title"], "brine": salt, "crystal": solid, "columns": ["T_K", salt, "solubility"],
                         "rows": [[r[var["Temperature, K"]], r[var["Molality, mol/kg"]] if "Molality, mol/kg" in var else const["Molality, mol/kg"], r["p1"]] for r in s["rows"]]})
    doc = {"about": "Measured sets of the NIST ThermoML Archive for salts in water, as stored in the archive (molality in mol/kg, T in K, pressures in kPa). They test the Pitzer model; none is fitted (proposal 0035, step E2). Made by validation/python/electrolyte_data.py --thermoml.",
           "sources": {"thermoml-archive": {"citation": "ThermoML/Data Archive, National Institute of Standards and Technology", "doi": "10.18434/mds2-2422", "open_copy": "https://data.nist.gov/od/ds/mds2-2422/ThermoML.v2020-09-30.tgz", "access": "NIST open license"}},
           "left_out": LEFT_OUT, "sets": out, "solubility": crystals}
    (DATA / "thermoml_sets.json").write_text(dump(doc))


def dump(doc):
    """JSON with one row, one pair, one reaction per line"""
    def show(v, level):
        pad = "  " * level
        flat = json.dumps(v, ensure_ascii=False)
        if not isinstance(v, (dict, list)) or not v or (level >= 2 and len(flat) < 1500 and not (isinstance(v, dict) and "rows" in v)) or len(flat) < 90:
            return flat
        if isinstance(v, dict):
            return "{\n" + ",\n".join(f"{pad}  {json.dumps(k, ensure_ascii=False)}: {show(x, level + 1)}" for k, x in v.items()) + f"\n{pad}}}"
        return "[\n" + ",\n".join(f"{pad}  {show(x, level + 1)}" for x in v) + f"\n{pad}]"
    return show(doc, 0) + "\n"


def main():
    if "--thermoml" in sys.argv:
        thermoml(sys.argv[sys.argv.index("--thermoml") + 1])
        return
    if "--write" in sys.argv:
        (ROOT / "src/data/ions.json").write_text(dump(ions_json()))
    tables = json.loads((DATA / "activity_25C.json").read_text())["salts"]
    doc = earlier_bicarbonate(pitzer_json(read_pitzer(sys.argv[sys.argv.index("--pitzer") + 1])))
    for salt, top in REFIT.items():
        doc = refit(doc, salt, tables[salt], top)
        p = next(x for x in doc["pairs"] if (x["cation"], x["anion"]) == SALT_IONS[salt])
        print("refit", salt, p["beta0"], p["beta1"], p["Cphi"], p["source"].split(": ")[-1])
    for salt in FIT:
        rec = fit(salt, tables[salt])
        print(salt, rec["beta0"], rec["beta1"], rec["Cphi"], rec["source"].split(": ")[-1])
        doc["pairs"].append(rec)
    doc = limits(doc, tables)
    doc["pairs"] += organic_ions.pair_records()
    doc = electrolyte_heats.temperature_terms(doc)
    for k, records in SULFITES.items():
        doc[k] += records
    for p in doc["pairs"]:
        print(p["cation"], p["anion"], p["tier"], p.get("like") or p.get("checked", "not compared"))
    out = {
        "_about": "Pitzer's ion interaction numbers for species of src/data/ions.json in water (proposal 0035, step E2). Made by validation/python/electrolyte_data.py; do not edit by hand. "
                  "Each term is [a0, a1, ... a5]: P(T) = a0 + a1 (1/T - 1/T0) + a2 ln(T/T0) + a3 (T - T0) + a4 (T^2 - T0^2) + a5 (1/T^2 - 1/T0^2), T0 = 298.15 K. "
                  "beta0, beta1, beta2, Cphi: a cation with an anion (alpha 2, or 1.4 and 12 when both have two charges or more); theta: two cations or two anions; psi: two of one sign and one of the other; lambda: a neutral species with any species; zeta: a neutral species, a cation and an anion. "
                  "I_max: the largest ionic strength (mol/kg) at which the pair was compared with an evaluated table and still followed it (2 % in the osmotic coefficient, 4 % in the mean activity coefficient); checked.m_max 0: it misses the table from the first row; no checked entry: the pair was not compared. T_K: the temperatures a pair is known at.",
        "notice": "Terms with the source usgs-phreeqc-pitzer are from the file pitzer.dat of PHREEQC 3.8.6 of the U.S. Geological Survey. CHANGED by CHEPTA on 2026-12-29: only the terms between the species of src/data/ions.json are kept (no Ba, Sr, Mn, Fe, B, Si, MgOH+ or H2S), written as JSON; the numbers are not changed, except: (1) Na+ with HCO3- and the triple Cl-, HCO3-, Na+ are those of the Survey's report WRI 88-4153 of 1988, because the newer ones miss measured NaHCO3 by 6 %; (2) the 25 degC values of Na+, K+ and Li+ with OH-, Mg+2 with Cl- and H+ with Br- are fitted by CHEPTA to evaluated tables; (3) on 2026-12-30 the temperature terms of the pairs with a heat entry were fitted to measured heats of dilution. Every changed term keeps the original numbers under survey; the pairs with NH4+ and NO3-, and all pairs with ions of organic acids and bases, were added by CHEPTA. You do not have the original file here: https://water.usgs.gov/water-resources/software/PHREEQC/. The USGS User Rights Notice is in src/data/LICENSES.md.",
        "estimates": "tier estimate: the pair was never measured; its numbers are those of the salt named under like, and uncertainty is the largest error in % that the same loan makes for salts that were measured, up to to_mol_kg (validation/python/organic_ions.py).",
        "react": REACT + organic_ions.react_records(), **doc}
    if "--write" in sys.argv:
        (ROOT / "src/data/pitzer.json").write_text(dump(out))
        ions = json.loads((ROOT / "src/data/ions.json").read_text())
        (ROOT / "src/data/ions.json").write_text(dump({**ions, "heat": electrolyte_heats.ion_heats(doc)}))


if __name__ == "__main__":
    main()
