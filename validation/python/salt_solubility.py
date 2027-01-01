"""Crystals of salts (proposal 0035, step E8): the solubility constants of src/data/salt-crystals.json, fitted to measured solubilities.

    python validation/python/salt_solubility.py                  # every fit, against the values it used and those held back
    python validation/python/salt_solubility.py --write          # and write src/data/salt-crystals.json
    python validation/python/salt_solubility.py --thermoml DIR   # read the unpacked NIST ThermoML Archive again into solubility_measured.json

A crystal is in equilibrium when the product of the activities of its ions, and of water for a hydrate, equals K. The activities at each measured
solubility come from reference_ph.py and reference_pitzer.py. The change of K with temperature is not free: it follows from the heat of dissolving
and the heat capacities (NBS tables 1982, solids_nbs1982.json; the ions as in src/data/ions.json, "heat"),
    ln K(T) = ln K0 + integral of dH(T) / (R T^2) dT + [ - a/R (1/T - 1/T0) + b/R (T0/T - 1 + ln(T/T0)) ],
so for most crystals one number, ln K0, is fitted. a and b are there only where the ion model is not good enough at saturation at every temperature:
they correct the activities, not the heat, so the heat of the crystal stays the measured one. They were added where the error of the values used
falls to less than half and that of the values held back does not rise by more than 1 % (so not for Na2SO4 10H2O: 1.9 to 3.2 %). Units: K, J/mol, mol per kg of water.
"""
import json
import math
import re
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from scipy.integrate import quad
from scipy.optimize import least_squares

sys.path.insert(0, str(Path(__file__).resolve().parent))
from electrolyte_data import dump   # noqa: E402
from reference_electrolyte_heats import MODEL, R, T0, solve, standard   # noqa: E402
from reference_ph import Z   # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "validation" / "data" / "electrolytes"
MEASURED = DATA / "solubility_measured.json"
IONS = {"NaCl": {"Na+": 1, "Cl-": 1}, "KCl": {"K+": 1, "Cl-": 1}, "NH4Cl": {"NH4+": 1, "Cl-": 1}, "CaCl2": {"Ca+2": 1, "Cl-": 2}, "Na2SO4": {"Na+": 2, "SO4-2": 1},
        "K2SO4": {"K+": 2, "SO4-2": 1}, "(NH4)2SO4": {"NH4+": 2, "SO4-2": 1}, "CaSO4": {"Ca+2": 1, "SO4-2": 1}, "Na2CO3": {"Na+": 2, "CO3-2": 1}, "NaHCO3": {"Na+": 1, "HCO3-": 1},
        "KNO3": {"K+": 1, "NO3-": 1}, "NaNO3": {"Na+": 1, "NO3-": 1}, "HCl": {"H+": 1, "Cl-": 1}, "NaOH": {"Na+": 1, "OH-": 1}, "Na2TP": {"Na+": 2, "p-C6H4(COO)2-2": 1}}
MW = {"NaCl": 58.443, "KCl": 74.551, "NH4Cl": 53.491, "CaCl2": 110.98, "Na2SO4": 142.04, "K2SO4": 174.26, "(NH4)2SO4": 132.14, "CaSO4": 136.14, "Na2CO3": 105.988,
      "NaHCO3": 84.007, "KNO3": 101.10, "NaNO3": 84.995, "HCl": 36.461, "NaOH": 39.997}
NBS = {r[0]: r for r in json.loads((DATA / "solids_nbs1982.json").read_text())["rows"]}
AQ = {r[0]: r[2] * 1000 for r in json.loads((DATA / "nbs1982.json").read_text())["rows"] if r[2] is not None} | {"NO3-": -207360.0}   # NO3-: the row of HNO3, as in ions.json
WATER = -285830.0
# heat capacity of a hydrate whose row prints a dash: that of the dry salt plus, for each water, what it is in a hydrate that has a value
CP_WATER = {"Na2SO4": (43.8, "Na2CO3 10H2O"), "Na2CO3": (43.8, "Na2CO3 10H2O"), "CaCl2": (40.6, "MgCl2 6H2O")}
# crystal: the numbers fitted, the temperatures (degC) of the values used, the ids of the salt and of the crystal, and its name in words
CRYSTALS = {
    "NaCl": (1, (0, 101), "sodium-chloride", "Sodium chloride"), "KCl": (1, (0, 101), "potassium-chloride", "Potassium chloride"),
    "NH4Cl": (2, (0, 61), "salt:NH4Cl", "Ammonium chloride"), "Na2SO4 10H2O": (1, (0, 33), "sodium-sulfate", "Sodium sulfate with 10 H2O (Glauber's salt)"),
    "Na2SO4": (1, (32, 101), "sodium-sulfate", "Sodium sulfate without water"), "K2SO4": (3, (0, 101), "salt:K2SO4", "Potassium sulfate"),
    "(NH4)2SO4": (2, (0, 61), "ammonium-sulfate", "Ammonium sulfate"), "CaSO4 2H2O": (2, (0, 76), "salt:CaSO4", "Gypsum (calcium sulfate with 2 H2O)"),
    "Na2CO3 10H2O": (3, (0, 33), "sodium-carbonate", "Sodium carbonate with 10 H2O (washing soda)"), "Na2CO3 7H2O": (1, (30, 36), "sodium-carbonate", "Sodium carbonate with 7 H2O"),
    "Na2CO3 H2O": (3, (29, 101), "sodium-carbonate", "Sodium carbonate with 1 H2O"), "NaHCO3": (3, (0, 61), "sodium-bicarbonate", "Sodium bicarbonate"),
    "KNO3": (1, (0, 34), "salt:KNO3", "Potassium nitrate"), "CaCl2 6H2O": (2, (0, 26), "calcium-chloride", "Calcium chloride with 6 H2O"),
}
NOT_FITTED = {"NaNO3": "its saturated solution has 8.6 mol/kg at 0 degC and 10.8 at 25 degC; the ion pair is known to 6 and refused above 9",
              "CaCl2 4H2O": "its saturated solutions have 9 mol/kg and more; the ion pair is known to 5 and refused above 7.5", "CaCl2 2H2O": "the same, 11.5 mol/kg and more"}


# crystals made of two salts, not calculated: where all their ions are strong the answer says so. Those of pitzer.dat (PHREEQC), and two without a name seen beside
# (NH4)2SO4 + Na2SO4 (doi 10.1021/acs.jced.7b00847)
DOUBLE = [("glaserite, K3Na(SO4)2", ["Na+", "K+", "SO4-2"]), ("burkeite, Na6CO3(SO4)2", ["Na+", "CO3-2", "SO4-2"]), ("trona, Na3H(CO3)2 2H2O", ["Na+", "HCO3-", "CO3-2"]),
          ("glauberite, Na2Ca(SO4)2", ["Na+", "Ca+2", "SO4-2"]), ("syngenite, K2Ca(SO4)2 H2O", ["K+", "Ca+2", "SO4-2"]), ("crystals of sodium and ammonium sulfate together", ["Na+", "NH4+", "SO4-2"])]


def molality(salt, unit, row):
    v = row[1]
    if unit.startswith("mass percent"):
        return v / (100 - v) / MW[salt] * 1000
    if unit.startswith("g of"):
        return v * 10 / MW[salt]
    if unit.startswith("mmol per litre"):
        return v / (1000 * row[2] - v * MW[salt] / 1000)
    return v


def ln_product(job):
    """ln of the product of the activities over a solution: { salt: mol/kg }, at T; for each crystal asked for"""
    feed, T, asked = job
    n = {}
    for s, m in feed.items():
        for k, v in IONS[s].items():
            n[k] = n.get(k, 0) + v * m
    m, _, _, lg, law = solve(MODEL, n, T)
    return [sum(v * (math.log(m[k]) + lg[k]) for k, v in IONS[s].items()) + w * law for s, w in asked]


def heat_25(crystal):
    """Heat of dissolving in very much water at 25 degC, J/mol (positive: taken up), and the crystal's heat capacity"""
    _, salt, w, Hf, *_ = NBS[crystal]
    Cp = NBS[crystal][6]
    note = None
    if Cp is None:
        each, like = CP_WATER[salt]
        Cp, note = round(NBS[salt][6] + w * each, 1), f"heat capacity estimated: that of {salt} plus {each} J/(mol K) for each water, as in {like}"
    return sum(v * AQ[k] for k, v in IONS[salt].items()) + w * WATER - 1000 * Hf, Cp, note


def ion_heat(s, T):
    # NH4+: heat capacity 79.9 J/(mol K), the sum the JavaScript arrives at through dissolved ammonia
    return 79.9 * (T - T0) if s == "NH4+" else standard(s, T) - standard(s, T0)


def curve(crystal, T):
    """integral of dH/(R T^2) from 25 degC to T"""
    _, salt, w, *_ = NBS[crystal]
    dH0, Cp, _ = heat_25(crystal)
    f = lambda t: (dH0 + sum(v * ion_heat(k, t) for k, v in IONS[salt].items()) + w * standard("H2O", t) - Cp * (t - T0)) / (R * t * t)
    return quad(f, T0, max(T, 273.16), epsabs=1e-9)[0]


def extra(T, a=0.0, b=0.0):
    return -a / R * (1 / T - 1 / T0) + b / R * (T0 / T - 1 + math.log(T / T0))


def rows_of(crystal, doc):
    """[(degC, mol/kg, source, used in the fit)]"""
    out = []
    for t in doc["tables"]:
        if t["solid"] == crystal:
            out += [(r[0], molality(t["salt"], t["unit"], r), t["source"], t["use"] == "fit") for r in t["rows"]]
    for s in doc["archive"]:
        if s["solid"] == crystal:
            out += [(r[0], r[1], s["doi"], s["use"] == "fit") for r in s["rows"]]
    return out


def fit(crystal, doc, pool):
    count, (lo, hi), salt_id, name = CRYSTALS[crystal]
    _, salt, w, *_ = NBS[crystal]
    rows = [r for r in rows_of(crystal, doc) if lo <= r[0] <= hi]
    T, m = np.array([r[0] + 273.15 for r in rows]), np.array([r[1] for r in rows])
    up = 1.001
    y = np.array(pool.map(ln_product, [({salt: x}, t, [(salt, w)]) for t, x in zip(T, m)] + [({salt: up * x}, t, [(salt, w)]) for t, x in zip(T, m)]))[:, 0]
    y, slope = y[:len(T)], (y[len(T):] - y[:len(T)]) / math.log(up)
    base, used = np.array(pool.starmap(curve, [(crystal, t) for t in T])), np.array([r[3] for r in rows])
    off = lambda p: 100 * (base + np.array([p[0] + extra(t, *p[1:]) for t in T]) - y) / slope   # % in the solubility
    res = {}
    for k in range(1, count + 1):
        p = least_squares(lambda q: off(q)[used] / 1.0, [np.mean(y - base)] + [0] * (k - 1), x_scale=[1, 1e4, 100][:k], loss="soft_l1", f_scale=2).x
        res[k] = (p, off(p))
    return res, rows, used


def terephthalate(pool):
    """Disodium terephthalate: ln K at each weighed solubility (tables 5 and 6), with the estimated ion pair; ln K0 and the heat fitted, the titrations (table 4) held back"""
    s = json.loads((DATA / "organic_disodium_terephthalate.json").read_text())["solubility"]
    rows = [(r, True) for r in s["weighing_table_5"] + s["weighing_more_NaOH_table_6"]] + [(r, False) for r in s["titration_table_4"]]
    y = np.array(pool.map(ln_product, [({"Na2TP": r[1], "NaOH": r[2]}, r[3] + 273.15, [("Na2TP", 0)]) for r, _ in rows]))[:, 0]
    T, used = np.array([r[3] + 273.15 for r, _ in rows]), np.array([u for _, u in rows])
    b, a = np.polyfit(-(1 / T[used] - 1 / T0) / R, y[used], 1)
    return a, b, y - (a - b / R * (1 / T - 1 / T0)), used


# ---- the measured values of the ThermoML Archive -----------------------------------------------------------------------------------
NAMES = {"sodium chloride": "NaCl", "potassium chloride": "KCl", "sodium sulfate": "Na2SO4", "potassium sulfate": "K2SO4", "sodium carbonate": "Na2CO3", "sodium bicarbonate": "NaHCO3",
         "ammonium sulfate": "(NH4)2SO4", "calcium chloride": "CaCl2", "potassium nitrate": "KNO3", "sodium nitrate": "NaNO3", "calcium sulfate": "CaSO4",
         "calcium sulfate dihydrate": "CaSO4", "ammonium chloride (NH4Cl)": "NH4Cl", "water": "H2O"}
FROM_ARCHIVE = {"10.1016/j.fluid.2017.02.015": ["NH4Cl"], "10.1021/acs.jced.5b00603": ["CaCl2 6H2O"]}   # used in a fit; every other set is held back
WRONG = {"10.1016/j.fluid.2017.10.034": "its NaCl of 0.6 to 3.9 mol/kg is not saturated",
         "10.1021/je500854m": "NaCl with Na2SO4 at 40 degC: a trace of Na2SO4 (0.05 mol/kg) lowers its NaCl by 7 %, and its Na2SO4 falls and rises again along the curve; two other laboratories at 40 degC contradict it",
         "10.1016/j.fluid.2015.10.038": "gypsum 0.1157 mol/kg at 25 degC, eight times what every other source has"}
MIXED = {("NaCl", "Na2SO4"), ("KCl", "NaCl")}


def solid_of(salt, t, phases):
    """Which crystal: the archive names hydrates by numbers only, so the temperature decides"""
    if salt == "Na2SO4":
        return "Na2SO4 10H2O" if t < 32.3 else "Na2SO4"
    if salt == "Na2CO3":
        return "Na2CO3 10H2O" if t < 31.9 else "Na2CO3 H2O" if t >= 35.4 else None
    if salt == "CaCl2":
        return "CaCl2 6H2O" if t <= 30 else "CaCl2 4H2O" if t < 45.2 else "CaCl2 2H2O"
    if salt == "CaSO4":
        return "CaSO4 2H2O" if t < 41 else None
    return salt


def archive(folder):
    jobs = sorted(Path(folder).glob("10.*/*.json"))
    with Pool() as pool:
        found = [x for r in pool.imap(read_one, jobs, 60) for x in r]
    doc = json.loads(MEASURED.read_text())
    sets = {}
    for doi, comps, solids, t, m in found:
        if doi in WRONG or t < 0:
            continue
        if len(comps) == 1:
            s = solid_of(comps[0], t, solids)
            if s:
                sets.setdefault((s, doi), []).append([round(t, 2), round(m[comps[0]], 5)])
    order = list(NBS)
    doc["archive"] = [{"solid": s, "doi": doi, "use": "fit" if s in FROM_ARCHIVE.get(doi, []) else "held back", "rows": sorted(v)} for (s, doi), v in sorted(sets.items(), key=lambda x: (order.index(x[0][0]), x[0][1]))]
    mixed = {}
    for doi, comps, solids, t, m in found:
        if tuple(comps) in MIXED and t >= 0:
            key = (doi, tuple(comps))
            row = [round(t, 2)] + [round(m[c], 5) for c in comps]
            at = mixed.setdefault(key, {})
            at.setdefault(tuple(row), set()).update(solid_of(s, t, solids) if s != "?" else "?" for s in solids)
    doc["mixtures"] = [x for x in doc["mixtures"] if "doi" not in x] + [
        {"salts": list(c), "doi": doi, "unit": "degC, mol per kg of water of each salt, the crystals named in the archive (? a hydrate or another crystal it does not name)", "use": "held back",
         "rows": [list(r) + [" + ".join(sorted(s))] for r, s in sorted(v.items())]} for (doi, c), v in sorted(mixed.items())]
    doc["archive_left_out"] = WRONG
    MEASURED.write_text(dump(doc))
    print(len(doc["archive"]), "sets of one salt,", len(doc["mixtures"]), "of mixtures")


def read_one(path):
    text = path.read_text()
    if '"Crystal' not in text:
        return []
    d, out = json.loads(text), []
    name = {c["RegNum"]["nOrgNum"]: next((NAMES[n] for n in c.get("sCommonName") or [] if n in NAMES), None) for c in d.get("Compound", [])}
    text_of = lambda v: next((x for x in v.values() if isinstance(x, str)), "")
    for p in d.get("PureOrMixtureData", []):
        comps = [name.get(c["RegNum"]["nOrgNum"]) for c in p["Component"]]
        if None in comps or "H2O" not in comps or len(p["Property"]) != 1:
            continue
        salts = [c for c in comps if c != "H2O"]
        if not (len(salts) == 1 or tuple(sorted(salts)) in MIXED or tuple(sorted(salts, reverse=True)) in MIXED):
            continue
        salts = salts if len(salts) == 1 else next(list(x) for x in MIXED if set(x) == set(salts))
        crystals = [x for x in p.get("PhaseID", []) if x["ePhase"].startswith("Crystal")]
        solids = [name.get(x.get("RegNum", {}).get("nOrgNum")) or "?" for x in crystals]
        if not crystals or "H2O" in solids:
            continue
        of = lambda q: name.get(q.get("RegNum", {}).get("nOrgNum"))
        q = p["Property"][0]
        kind = re.search(r'"ePropName": "([^"]*)"', json.dumps(q))[1]
        head = [(text_of(v["VariableID"]["VariableType"]), of(v["VariableID"]), v["nVarNumber"]) for v in p.get("Variable", [])]
        fixed = [(text_of(c["ConstraintID"]["ConstraintType"]), of(c["ConstraintID"]), c["nConstraintValue"]) for c in p.get("Constraint", [])]
        for row in p["NumValues"]:
            got = {v["nVarNumber"]: v["nVarValue"] for v in row.get("VariableValue", [])}
            vals = [(k, c, got[i]) for k, c, i in head] + fixed + [(kind, of(q["Property-MethodID"]), row["PropertyValue"][0]["nPropValue"])]
            T = next((v for k, c, v in vals if k in ("Temperature, K", "Solid-liquid equilibrium temperature, K")), None)
            P = next((v for k, c, v in vals if k == "Pressure, kPa"), 101)
            if T is None or P > 2000:
                continue
            m = {}
            for unit in ("Mass fraction", "Mole fraction", "Molality, mol/kg"):
                part = {c: v for k, c, v in vals if k == unit}
                if len(part) != len(salts):
                    continue
                if "H2O" in part:
                    if len(salts) > 1:
                        continue
                    part = {salts[0]: 1 - part["H2O"]}
                rest = 1 - sum(part.values())
                m = {c: v if unit[:4] == "Mola" else v / rest * (1000 / MW[c] if unit[:4] == "Mass" else 55.508) for c, v in part.items()}
            if set(m) == set(salts):
                out.append((f"{path.parent.name}/{path.stem}", salts, solids, T - 273.15, m))
    return out


def main():
    if "--thermoml" in sys.argv:
        archive(sys.argv[sys.argv.index("--thermoml") + 1])
        return
    doc, out = json.loads(MEASURED.read_text()), []
    text = lambda e: f"{np.abs(e).mean():5.2f} {np.abs(e).max():6.2f}" if len(e) else "    -      -"
    print("Difference between calculated and measured solubility, %: average and largest\ncrystal         numbers fitted     used in the fit      held back      heat of dissolving, kJ/mol")
    with Pool() as pool:
        for crystal, (count, (lo, hi), salt_id, name) in CRYSTALS.items():
            res, rows, used = fit(crystal, doc, pool)
            dH0, Cp, note = heat_25(crystal)
            for k, (p, e) in res.items():
                print(f"{crystal:16}{k}  {text(e[used])} ({used.sum():3})  {text(e[~used])} ({(~used).sum():3})  {dH0 / 1000:7.2f}  {np.round(p, 4)}")
            p, e = res[count]
            T = [r[0] + 273.15 for r in rows]
            _, salt, w, *_ = NBS[crystal]
            src = sorted({r[2] if not r[2].startswith("10.") else "nist-thermoml-archive" for r, u in zip(rows, used) if u})
            out.append({"id": crystal.replace(" ", "·"), "name": name, "salt": salt_id, "ions": IONS[salt], "water": w, "lnK0": round(p[0], 5), "dH0_J_mol": round(dH0), "Cp_J_molK": Cp,
                        **({"activity_correction": [round(x, 3) for x in p[1:]]} if count > 1 else {}), "T_K": [round(min(T), 2), round(max(T), 2)], "tier": "fitted",
                        # the strongest solution compared: the ion pair is then known up to there (src/thermo/electrolyte/pitzer.js)
                        "I_saturated": round(max(r[1] for r, u in zip(rows, used) if u) * sum(v * Z[k]**2 for k, v in IONS[salt].items()) / 2, 2),
                        "checked": {"used": [int(used.sum()), round(float(np.abs(e[used]).mean()), 2), round(float(np.abs(e[used]).max()), 2)],
                                    **({"held_back": [int((~used).sum()), round(float(np.abs(e[~used]).mean()), 2), round(float(np.abs(e[~used]).max()), 2)]} if (~used).any() else {})},
                        "source": f"ln K0 fitted to {int(used.sum())} measured solubilities; heat: NBS tables 1982, page {NBS[crystal][7]} (PDF page {NBS[crystal][8]})" + (f"; {note}" if note else ""),
                        "source_ids": ["nbs-tables-1982"] + src})
        a, b, off, used = terephthalate(pool)
    print(f"disodium terephthalate: ln K0 {a:.4f}, heat of dissolving {b / 1000:.2f} kJ/mol; ln K off by {np.abs(off[used]).mean():.3f} ({np.abs(off[used]).max():.3f}), held back {np.abs(off[~used]).mean():.3f} ({np.abs(off[~used]).max():.3f})")
    out.append({"id": "disodium terephthalate", "name": "Disodium terephthalate", "salt": "disodium-terephthalate", "ions": IONS["Na2TP"], "water": 0, "lnK0": round(a, 5), "dH0_J_mol": round(b), "Cp_J_molK": 220.0,
                "T_K": [298.15, 343.15], "tier": "estimate", "source": "ln K0 and heat of dissolving fitted to 8 measured solubilities in water with NaOH (Rezazadeh et al. 2021, Tables 5 and 6), with the estimated ion pair; taken as the salt without water, as in the paper; "
                "heat capacity: a round number for a crystal of this size, not measured", "source_ids": ["rezazadeh-2021"]})
    # sodium sulfite and metabisulfite: fitted together with their ion pairs (sulfites.py)
    out[-1:-1] = [{k: v for k, v in c.items() if k != "lnK0_enrtl"} for c in json.loads((DATA / "sulfite_fit.json").read_text())["crystals"]]
    if "--write" in sys.argv:
        about = ("Crystals of salts in equilibrium with their solution (proposal 0035, step E8). Made by validation/python/salt_solubility.py; do not edit by hand. K = product of the activities of the ions and of water (water: molecules in the crystal). "
                 "lnK0 at 298.15 K; dH0: heat of dissolving in very much water at 298.15 K, positive when it cools; Cp: heat capacity of the crystal. ln K(T) follows from them and from the ions' heat capacities (src/data/ions.json, heat). "
                 "activity_correction [a, b]: adds -a/R (1/T - 1/T0) + b/R (T0/T - 1 + ln(T/T0)), where the ion model is off at saturation; no heat goes with it. T_K: temperatures of the values compared. I_saturated: the largest ionic strength (mol/kg) among those used. checked: number of measured solubilities, average and largest difference in %.")
        (ROOT / "src/data/salt-crystals.json").write_text(dump({"_about": about, "not_calculated": {k: v for k, v in NOT_FITTED.items()}, "double_salts": [{"name": a, "ions": b} for a, b in DOUBLE], "crystals": out}))


if __name__ == "__main__":
    main()
