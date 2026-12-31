"""Measured values of salts in water with methanol or ethanol: validation/data/electrolytes/salts_with_alcohol.json (proposal 0035, step E11, second part).

    python validation/python/salts_with_alcohol_data.py --thermoml DIR [--write]

--thermoml: the unpacked bulk file of the NIST ThermoML Archive (doi 10.18434/mds2-2422, ThermoML.v2020-09-30.tgz). The sets of the archive are read from it; the
tables of the free Japanese articles (J-STAGE) were transcribed by hand from the scans and stand below. Every set is brought to one form:

    vle         [T_K, x, m, P_kPa, y]    x, y: mole fraction of the alcohol without the salt; m: mol of salt per kg of water and alcohol together
    pressure    [T_K, x, m, P_kPa]       total vapour pressure
    activity    [T_K, x, m, a]           activity of the solvent (pure liquid = 1); x = 1: of the alcohol, x = 0: of water
    gamma       [T_K, x, m, gamma]       mean activity coefficient of the salt, mol/kg of mixed solvent, 1 at infinite dilution in the same mixture
    gamma_inf   [T_K, 0, m, gamma]       activity coefficient of a trace of the alcohol in water with the salt (mole fraction, pure liquid = 1)
    solubility  [T_K, x, m]              saturated solution
    split       [T_K, x, m]              a solution that is just about to split into two liquids
    tie         [T_K, x', m', x'', m'']  two liquids in equilibrium
"""
import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import thermoml_read   # noqa: E402

OUT = HERE.parents[1] / "validation/data/electrolytes/salts_with_alcohol.json"
MW = {"water": 18.01528, "methanol": 32.04186, "ethanol": 46.06844}
SALT = {"NaCl": 58.443, "KCl": 74.551, "CaCl2": 110.98, "KCH3COO": 98.142, "NaCH3COO": 82.034, "NaBr": 102.894, "NaNO3": 84.995, "NH4Cl": 53.491, "Na2SO4": 142.04,
        "K2SO4": 174.26, "NaOH": 39.997, "Na2CO3": 105.988, "K2CO3": 138.205, "(NH4)2SO4": 132.14, "LiCl": 42.39, "LiBr": 86.84, "LiNO3": 68.95}


def x_of(w, alcohol):
    """mole fraction of the alcohol from its mass fraction, both without the salt"""
    a, b = w / MW[alcohol], (1 - w) / MW["water"]
    return a / (a + b)


def kg_of(x, alcohol):
    """kg of 1 mol of the mixed solvent"""
    return (x * MW[alcohol] + (1 - x) * MW["water"]) / 1000


# (doi, number of the set in the record, kind, salt, alcohol, how to read a row: r → [T, x, m, ...])
def rows(doi, k, kind, salt, alcohol, read, note=None):
    return {"doi": doi, "set": k, "kind": kind, "salt": salt, "alcohol": alcohol, "read": read, **({"note": note} if note else {})}


ms = lambda ws, salt: 1000 * ws / SALT[salt] / (1 - ws)   # noqa: E731  mol/kg solvent from the mass fraction of the salt


def by_total(salt, alc):   # p1: mass fraction of the salt, v2: of the alcohol, both of the solution
    return lambda r: [r["v1"], x_of(r["v2"] / (1 - r["p1"]), alc), ms(r["p1"], salt)]


def by_solvent(salt, alc, water=False, T=None):   # mass fraction of the alcohol (or water) without the salt
    v = "v2" if T is None else "v1"
    return lambda r: [T or r["v1"], x_of(1 - r[v] if water else r[v], alc), ms(r["p1"], salt)]


def binodal(salt, alc, T=None, salt_first=False):
    def f(r):
        a, b = (r["v1"], r["p1"]) if T else (r["v2"], r["p1"])
        s, e = (a, b) if salt_first else (b, a)
        return [T or r["v1"], x_of(e / (1 - s), alc), ms(s, salt)]
    return f


def tie(salt, salt_first=False):
    """v1, p1: mass fractions of ethanol and salt in one liquid; p2, p3: of ethanol and salt in the other (salt_first: the other way round), as the record names them"""
    def f(r):
        e, w = (r["p3"], r["p2"]) if salt_first else (r["p2"], r["p3"])
        return [298.15, x_of(r["v1"] / (1 - r["p1"]), "ethanol"), ms(r["p1"], salt), x_of(e / (1 - w), "ethanol"), ms(w, salt)]
    return f


THERMOML = [
    rows("10.1021/je049783k", (1, 2), "vle", "NaCl", "methanol", lambda r, q: [r["v1"], r["v2"], r["v3"], r["p1"], q["p1"]], "m: per kg of the mixed solvent, as the record says (solvent: molality)"),
    rows("10.1016/j.jct.2005.03.004", 1, "pressure", "NaCl", "methanol", lambda r: [298.15, 1, r["v1"], r["p1"]]),
    rows("10.1021/je049922y", 4, "solubility", "NaCl", "methanol", lambda r: [r["v1"], 1, ms(r["p1"], "NaCl")]),
    rows("10.1021/je049922y", 6, "solubility", "KCl", "methanol", lambda r: [r["v1"], 1, ms(r["p1"], "KCl")]),
    rows("10.1016/j.fluid.2017.12.034", 0, "solubility", "KCl", "methanol", lambda r: [r["v1"], 1, 1000 * r["p1"] / (1 - r["p1"]) / MW["methanol"]]),
    rows("10.1016/j.fluid.2015.12.012", 0, "gamma", "NaCl", "ethanol", lambda r: [r["v1"], x_of(r["v3"], "ethanol"), r["v2"], r["p1"]]),
    rows("10.1021/je049782s", 0, "solubility", "NaCl", "ethanol", lambda r: [r["v1"], x_of(r["v2"], "ethanol"), r["p1"]]),
    rows("10.1021/je020173z", 15, "solubility", "NaCl", "ethanol", by_total("NaCl", "ethanol")),
    rows("10.1016/j.fluid.2004.07.017", 9, "solubility", "NaCl", "ethanol", lambda r: [323.0, x_of(1 - r["v1"] / (1 - r["p1"]), "ethanol"), ms(r["p1"], "NaCl")]),
    rows("10.1021/je049782s", 1, "solubility", "KCl", "ethanol", lambda r: [r["v1"], x_of(r["v2"], "ethanol"), r["p1"]], "the archive calls the alcohol's share a mole fraction; the rows agree with every other set only as mass fractions, as in the NaCl set of the same article"),
    rows("10.1021/je020173z", 10, "solubility", "KCl", "ethanol", by_total("KCl", "ethanol")),
    rows("10.1021/je049922y", 14, "solubility", "KCl", "ethanol", by_solvent("KCl", "ethanol", water=True)),
    rows("10.1021/je049922y", 8, "solubility", "KCl", "ethanol", lambda r: [r["v1"], 1, ms(r["p1"], "KCl")]),
    rows("10.1021/acs.jced.8b00081", 2, "solubility", "KCl", "ethanol", by_solvent("KCl", "ethanol", T=298.15)),
    rows("10.1016/j.fluid.2016.08.030", 1, "gamma_inf", "KCl", "ethanol", lambda r: [r["v1"], 0, r["v2"], r["p1"]]),
    rows("10.1016/j.fluid.2016.08.030", 2, "gamma_inf", "CaCl2", "ethanol", lambda r: [r["v1"], 0, r["v2"], r["p1"]]),
    rows("10.1021/je0502086", 0, "pressure", "CaCl2", "methanol", lambda r: [r["v1"], 1, r["v2"], r["p1"]]),
    rows("10.1021/je0502086", 1, "pressure", "CaCl2", "ethanol", lambda r: [r["v1"], 1, r["v2"], r["p1"]]),
    rows("10.1021/je400625f", 0, "solubility", "NaCH3COO", "methanol", lambda r: [298.2, x_of(1 - r["v1"], "methanol"), r["p1"] / (1 - r["p1"]) / kg_of(x_of(1 - r["v1"], "methanol"), "methanol")]),
    rows("10.1021/je049922y", 9, "solubility", "NaBr", "methanol", by_solvent("NaBr", "methanol", water=True)),
    rows("10.1021/je049922y", 5, "solubility", "NaBr", "methanol", lambda r: [r["v1"], 1, ms(r["p1"], "NaBr")]),
    rows("10.1021/je049922y", 13, "solubility", "NaBr", "ethanol", by_solvent("NaBr", "ethanol", water=True)),
    rows("10.1021/je049922y", 7, "solubility", "NaBr", "ethanol", lambda r: [r["v1"], 1, ms(r["p1"], "NaBr")]),
    rows("10.1016/j.fluid.2004.07.017", 11, "solubility", "NaNO3", "ethanol", lambda r: [323.0, x_of(1 - r["v1"] / (1 - r["p1"]), "ethanol"), ms(r["p1"], "NaNO3")]),
    rows("10.1016/j.fluid.2004.07.017", 10, "solubility", "NH4Cl", "ethanol", lambda r: [323.0, x_of(1 - r["v1"] / (1 - r["p1"]), "ethanol"), ms(r["p1"], "NH4Cl")]),
    rows("10.1016/j.fluid.2014.10.025", 0, "solubility", "Na2SO4", "ethanol", lambda r: [298.15, x_of(r["v1"], "ethanol"), r["p1"]]),
    rows("10.1016/j.fluid.2014.10.025", 1, "solubility", "Na2SO4", "ethanol", lambda r: [308.15, x_of(r["v1"], "ethanol"), r["p1"]]),
    rows("10.1021/je100979d", 11, "solubility", "Na2SO4", "ethanol", lambda r: [r["v1"], x_of(r["v2"], "ethanol"), r["p1"]]),
    rows("10.1021/je100979d", 14, "solubility", "K2SO4", "ethanol", lambda r: [r["v1"], x_of(r["v2"], "ethanol"), r["p1"]]),
    rows("10.1016/j.tca.2013.06.008", 1, "split", "NaOH", "ethanol", binodal("NaOH", "ethanol", salt_first=True)),
    rows("10.1016/j.jct.2012.07.021", 13, "split", "Na2CO3", "ethanol", binodal("Na2CO3", "ethanol", T=298.15, salt_first=True)),
    rows("10.1021/je400453b", 0, "split", "(NH4)2SO4", "ethanol", binodal("(NH4)2SO4", "ethanol", T=298.15)),
    rows("10.1016/j.tca.2013.06.008", 2, "tie", "NaOH", "ethanol", tie("NaOH", salt_first=True)),
    rows("10.1016/j.jct.2012.07.021", 14, "tie", "Na2CO3", "ethanol", tie("Na2CO3")),
    rows("10.1021/je400453b", 1, "tie", "(NH4)2SO4", "ethanol", tie("(NH4)2SO4")),
    rows("10.1016/j.fluid.2005.07.002", 0, "pressure", "LiBr", "methanol", lambda r: [r["v1"], 1, r["v2"], r["p1"]]),
    rows("10.1016/j.fluid.2005.07.002", 1, "pressure", "LiCl", "methanol", lambda r: [r["v1"], 1, r["v2"], r["p1"]]),
    rows("10.1016/j.fluid.2006.02.012", 0, "pressure", "LiBr", "ethanol", lambda r: [r["v1"], 1, r["v2"], r["p1"]]),
    rows("10.1016/j.fluid.2006.02.012", 1, "pressure", "LiCl", "ethanol", lambda r: [r["v1"], 1, r["v2"], r["p1"]]),
]

JSTAGE = "Free to read on J-STAGE"
ARTICLES = {
    "mishima1987": {"citation": "K. Mishima, K. Matsubara, Y. Arai, M. Hongo, Measurement and correlation of vapor-liquid equilibria of ethanol-water-calcium chloride and methanol-ethanol-calcium chloride systems at 25 °C, Kagaku Kogaku Ronbunshu 13 (1987) 850-853",
                    "doi": "10.1252/kakoronbunshu.13.850", "open_copy": "https://www.jstage.jst.go.jp/article/kakoronbunshu1975/13/6/13_6_850/_pdf", "access": JSTAGE, "tables": "Tables 1 and 2, page 851"},
    "matsuyama1995": {"citation": "K. Matsuyama, K. Mishima, H. Eya, M. Sakemi, M. Nagatani, Y. Arai, Salt effect of potassium acetate on vapor-liquid equilibria of ethanol-water and methanol-ethanol systems, Kagaku Kogaku Ronbunshu 21 (1995) 230-233",
                      "doi": "10.1252/kakoronbunshu.21.230", "open_copy": "https://www.jstage.jst.go.jp/article/kakoronbunshu1975/21/1/21_1_230/_pdf", "access": JSTAGE, "tables": "Tables 1 to 4, page 231"},
    "hashitani1968": {"citation": "M. Hashitani, M. Hirata, Y. Hirose, Salt effect in vapor-liquid equilibrium and distillation with salt (three ternary systems: ethanol-, i-propanol-, n-propanol-, water-calcium chloride), Kagaku Kogaku 32 (1968) 182-187",
                      "doi": "10.1252/kakoronbunshu1953.32.182", "open_copy": "https://www.jstage.jst.go.jp/article/kakoronbunshu1953/32/2/32_2_182/_pdf", "access": JSTAGE, "tables": "Table 1, page 184; Table 4, page 185; correction: 33 (1969) 705"},
    "ohe1971": {"citation": "S. Ohe, K. Yokoyama, S. Nakamura, Vapor-liquid equilibrium data of methanol-ethanol-water-calcium chloride system, Kagaku Kogaku 35 (1971) 104-107",
                "doi": "10.1252/kakoronbunshu1953.35.104", "open_copy": "https://www.jstage.jst.go.jp/article/kakoronbunshu1953/35/1/35_1_104/_pdf", "access": JSTAGE, "tables": "Table 1, page 106"},
    "magalhaes2014": {"citation": "W. A. P. Magalhães, M. F. Mendes, Influence of the sodium acetate on the vapor-liquid equilibrium of the system water-ethanol at normal pressure, Blucher Chemical Engineering Proceedings (2014), COBEQ 2014",
                  "doi": "10.5151/chemeng-cobeq2014-0835-23438-173549", "open_copy": "https://pdf.blucher.com.br/chemicalengineeringproceedings/cobeq2014/0835-23438-173549.pdf", "access": "Open access", "tables": "Table 1, page 5"},
}

# x (salt-free), p(ethanol), p(water), kPa, at 25 degC; the key is the salt in % by mass of the solution
MISHIMA = {0: [(.1, 2.40, 2.91), (.2, 3.54, 2.68), (.3, 4.16, 2.45), (.399, 4.61, 2.38), (.498, 5.19, 2.39), (.5, 5.04, 2.28), (.6, 5.54, 2.15), (.7, 5.89, 1.74), (.798, 6.49, 1.40), (.9, 7.03, .87)],
           5: [(.1, 2.70, 3.00), (.2, 3.99, 2.65), (.3, 4.48, 2.38), (.5, 5.43, 2.09), (.6, 5.84, 1.66), (.7, 6.22, 1.45), (.9, 6.87, .53)],
           10: [(.1, 3.10, 2.69), (.2, 4.30, 2.42), (.303, 4.86, 2.24), (.4, 5.35, 2.07), (.5, 5.47, 1.80), (.6, 6.04, 1.42), (.799, 6.64, .63)],
           15: [(.1, 3.49, 2.56), (.2, 4.21, 2.25), (.3, 5.28, 1.90), (.4, 5.41, 1.63), (.5, 5.65, 1.24), (.6, 6.07, .95), (.75, 6.80, .65), (.798, 6.01, .55), (.9, 7.14, .51)]}
MATSUYAMA = {5: [(.1, 2.61, 2.77), (.2, 3.75, 2.51), (.3, 4.31, 2.28), (.4, 4.74, 2.13), (.5, 5.10, 1.99), (.6, 5.54, 1.80), (.699, 5.94, 1.51), (.795, 6.41, 1.14), (.9, 7.12, .60)],
             10: [(.1, 2.85, 2.59), (.2, 3.97, 2.27), (.3, 4.85, 2.11), (.4, 5.34, 1.91), (.5, 5.39, 1.71), (.599, 5.79, 1.49), (.701, 6.15, 1.25), (.8, 6.71, .91), (.901, 7.25, .52)],
             15: [(.1, 3.06, 2.25), (.2, 4.19, 1.92), (.3, 4.62, 1.72), (.4, 5.25, 1.57), (.499, 5.58, 1.41), (.601, 5.99, 1.19), (.699, 6.40, .94), (.796, 6.60, .74), (.9, 7.28, .41)]}
KAC = {"methanol": [(.501, .980), (1.007, .952), (1.5, .927), (2.002, .903), (2.5, .876), (3.001, .860), (3.499, .838)],
       "ethanol": [(.195, .991), (.4, .980), (.6, .970), (.81, .964), (1.004, .955), (1.198, .944), (1.398, .937), (1.498, .933)],
       "water": [(1.004, .965), (2.018, .929), (3.002, .887), (3.992, .845), (4.995, .805), (6.004, .767), (6.99, .728)]}
# x, y, mole fraction of the salt (undissociated) in the whole liquid, degC; 1 atm
HASHITANI = [(.105, .655, .0636, 85.6), (.426, .836, .0952, 86.1), (.457, .840, .0970, 86.0), (.583, .880, .1052, 86.1), (.791, .931, .0919, 83.5)]
HASHITANI_STRONG = [   # printed as saturated; the authors' correction (Kagaku Kogaku 33 (1969) 705, doi 10.1252/kakoronbunshu1953.33.705) says that they were not, so they are solutions of the strength N
    (.106, .785, .168, 97.5), (.233, .830, .161, 92.0), (.385, .860, .159, 91.0), (.482, .868, .170, 90.6), (.666, .908, .179, 90.5), (.860, .952, .164, 90.8), (.907, .969, .171, 91.5),
                       (.917, .973, .167, 90.7), (.929, .973, .160, 89.7), (.962, .989, .165, 90.0)]
# x methanol, x ethanol, y methanol, y ethanol, degC; 16.7 % CaCl2 by mass, 1 atm
OHE = [(.051, .850, .065, .897, 81.2), (.063, .043, .269, .281, 85.3), (.073, .152, .176, .484, 81.2), (.099, .398, .146, .667, 80.0), (.142, .091, .349, .354, 80.4), (.149, .750, .170, .783, 80.2), (.200, .299, .305, .495, 78.8),
       (.206, .429, .262, .541, 79.3), (.209, .048, .541, .159, 79.6), (.221, .681, .244, .718, 78.7), (.246, .171, .417, .351, 78.3), (.387, .269, .517, .347, 76.6), (.400, .500, .424, .523, 76.7), (.499, .397, .581, .377, 74.9),
       (.542, .377, .553, .388, 74.9), (.543, .377, .335, .626, 77.7), (.548, .127, .728, .155, 74.3), (.600, .299, .685, .273, 74.1), (.698, .199, .704, .247, 73.0), (.100, .700, .123, .799, 80.8), (.200, .600, .235, .686, 79.0),
       (.300, .198, .497, .319, 77.2), (.300, .500, .357, .563, 78.5), (.400, .400, .491, .435, 76.2), (.500, .300, .586, .335, 75.1), (.600, .200, .725, .194, 73.7), (.700, .100, .830, .099, 72.2), (.800, .100, .880, .083, 71.4),
       (.100, .600, .128, .747, 80.8), (.300, .400, .392, .505, 77.4), (.500, .200, .659, .232, 74.9), (.600, .100, .795, .101, 75.0), (.100, .500, .135, .705, 80.6), (.300, .300, .435, .416, 77.7), (.400, .200, .556, .290, 76.4),
       (.500, .100, .731, .133, 74.4), (.300, .200, .484, .329, 77.1), (.100, .300, .178, .584, 79.9), (.300, .100, .541, .209, 77.3)]
# x, y, K at 0.06 mol/L sodium acetate, 1 atm
MAGALHAES = [(.2, .677, 353.95), (.4, .736, 353.25), (.6, .797, 352.55), (.8, .854, 351.85), (.9, .918, 351.85), (.95, .953, 352.05)]


def article(key, kind, salt, alcohol, values, **more):
    return {"source": key, "kind": kind, "salt": salt, "alcohol": alcohol, **more, "rows": [[round(v, 6) for v in r] for r in values]}


def by_hand():
    out = []
    for key, salt, table in (("mishima1987", "CaCl2", MISHIMA), ("matsuyama1995", "KCH3COO", MATSUYAMA)):
        out.append(article(key, "vle", salt, "ethanol", [(298.15, x, ms(w / 100, salt) if w else 0, a + b, a / (a + b)) for w, t in table.items() for x, a, b in t]))
    for s, t in KAC.items():
        out.append(article("matsuyama1995", "activity", "KCH3COO", "ethanol" if s == "water" else s, [(298.15, 0 if s == "water" else 1, m, a) for m, a in t]))
    mol = lambda N, x: N / (1 - N) / kg_of(x, "ethanol")   # noqa: E731
    out.append(article("hashitani1968", "vle", "CaCl2", "ethanol", [(t + 273.15, x, mol(N, x), 101.325, y) for x, y, N, t in HASHITANI + HASHITANI_STRONG],
                       note="the correction of 1969 (Kagaku Kogaku 33, 705) is applied: the rows printed as saturated were not"))
    out.append(article("magalhaes2014", "vle", "NaCH3COO", "ethanol", [(T, x, 0.06 / 0.76, 101.325, y) for x, y, T in MAGALHAES], note="0.06 mol per litre of solution, taken with 0.76 kg/L at the boiling point; the change by the density does not matter at this strength"))
    out.append({**article("ohe1971", "vle4", "CaCl2", "methanol", []), "columns": ["T_K", "x_methanol", "x_ethanol", "m", "P_kPa", "y_methanol", "y_ethanol"],
                "rows": [[round(t + 273.15, 2), a, b, round(ms(0.167, "CaCl2"), 6), 101.325, c, d] for a, b, c, d, t in OHE]})
    return out


def from_archive(folder):
    out, sources, seen = [], {}, {}
    for s in THERMOML:
        doi = s["doi"]
        rec = seen.setdefault(doi, thermoml_read.parse((Path(folder) / f"{doi}.xml").read_bytes()))
        sets = [rec["sets"][k] for k in (s["set"] if isinstance(s["set"], tuple) else (s["set"],))]
        got = [s["read"](*r) for r in zip(*[q["rows"] for q in sets])]
        c = rec["citation"]
        key = doi.split("/")[-1]
        sources[key] = {"citation": f"{', '.join(a.split('[')[0].strip() for a in c['authors'])}, {' '.join(c['title'].split())}, {c['journal']} {c['volume']} ({c['year']}) {c['pages']}", "doi": doi,
                        "open_copy": f"https://trc.nist.gov/ThermoML/{doi}.html", "access": "NIST TRC ThermoML Archive, open data", "tables": "the archive's record"}
        out.append({"source": key, "kind": s["kind"], "salt": s["salt"], "alcohol": s["alcohol"], **({"note": s["note"]} if s.get("note") else {}), "rows": [[round(v, 6) for v in r] for r in got]})
    return out, sources


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--thermoml", required=True)
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    sets, sources = from_archive(a.thermoml)
    sets += by_hand()
    doc = {"_about": "Salts in water with methanol or ethanol: measured values, brought to one form by validation/python/salts_with_alcohol_data.py (the columns of each kind stand there). x, y: mole fractions of the alcohol without the salt; m: mol of salt per kg of water and alcohol together.",
           "sources": {**ARTICLES, **sources}}
    text = json.dumps(doc, ensure_ascii=False, indent=1)[:-2] + ',\n "sets": [\n  ' + ",\n  ".join(json.dumps(s, ensure_ascii=False) for s in sets) + "\n ]\n}\n"
    print(len(sets), "sets,", sum(len(s["rows"]) for s in sets), "rows")
    if a.write:
        OUT.write_text(text)
    elif not OUT.exists() or OUT.read_text() != text:
        sys.exit("the stored file differs; --write updates it")
