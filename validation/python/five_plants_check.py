"""Independent check of five-plants-equipment.json: sizes and prices recomputed from five-plants-lab.json, five-plants-paper.json and the raw records
by other routes than validation/python/five_plants.py, which is not imported.

Temperature differences by adding up 20,000 slices; drum diameter by trying diameters; column diameter from the printed governing tray; prices of pumps,
tanks, columns, compressors and exchangers from their constants. Standard library, about two seconds: python3 validation/python/five_plants_check.py
"""
import json
import math
import pathlib
import sys

COST = pathlib.Path(__file__).resolve().parents[1] / "data/cost"
OUT, LAB, PAPER, INDEX = (json.loads((COST / f"{n}.json").read_text()) for n in ("five-plants-equipment", "five-plants-lab", "five-plants-paper", "indexes"))
ITEMS = {(i["plant"], i["item"]): i for i in OUT["items"]}
errors, done = [], 0


def same(what, a, b, tol=2e-3):
    global done
    done += 1
    if not abs(a - b) <= tol * abs(b):
        errors.append(f"{what}: check {a:.6g}, file {b:.6g}")


def move(series, year):
    m = INDEX["series"][series]["annual_mean"]
    return m["2025"] / m[str(year)]


def mean_dt(hot_in, hot_out, cold_in, cold_out, n=20000):
    """Q/(UA) by slices of equal heat."""
    return n / sum(1 / (hot_in + (hot_out - hot_in) * (k + 0.5) / n - (cold_out + (cold_in - cold_out) * (k + 0.5) / n)) for k in range(n))


water, organic = 34500 * 0.1 ** 0.8, 2600 / 3 ** 0.8
R = {"water": 1 / water + 4e-4, "organic": 1 / organic + 2e-4, "condensing organic": 1 / 1700 + 2e-4, "steam": 1 / 15000 + 1e-4, "boiling": 1 / 4000 + 2e-4}


def u(a, b):
    return 1 / (R[a] + R[b])


# --- areas
p = {k: v["streams"] for k, v in LAB["plants"].items()}
q = {k: v["duties"] for k, v in LAB["plants"].items()}
ea, ba, eg, hda = (p[k] for k in ("ethyl acetate", "butyl acetate", "ethylene glycol", "benzene (HDA)"))
T = lambda s, k: s[k]["T_K"]
cases = [("ethyl acetate", "2", q["ethyl acetate"]["HTXR2"], u("steam", "organic"), mean_dt(398, 398, T(ea, "S3"), T(ea, "S4"))),
         ("ethyl acetate", "6", -q["ethyl acetate"]["HTXR6"], u("condensing organic", "water"), mean_dt(T(ea, "S8"), T(ea, "S9"), 293.15, 303.15)),
         ("ethyl acetate", "17", -q["ethyl acetate"]["HTXR17"], u("water", "water"), mean_dt(T(ea, "S22"), T(ea, "S24"), 278.15, 288.15)),
         ("butyl acetate", "E-101", -q["butyl acetate"]["E101"], u("organic", "water"), mean_dt(T(ba, "6v"), T(ba, "7"), 293.15, 303.15)),
         ("butyl acetate", "E-102", -q["butyl acetate"]["E102"], u("organic", "water"), mean_dt(T(ba, "13"), T(ba, "14"), 293.15, 303.15)),
         ("ethylene glycol", "E-105", q["ethylene glycol"]["E105C"], u("water", "organic"), mean_dt(T(eg, "21"), T(eg, "MEG-To-Storage"), T(eg, "2"), T(eg, "22"))),
         ("ethylene glycol", "E-104", -q["ethylene glycol"]["E104"], 1500, mean_dt(T(eg, "16"), T(eg, "20"), 293.15, 303.15)),
         ("ethylene glycol", "EVA_2", q["ethylene glycol"]["EVA2"], u("steam", "boiling"), T(eg, "7") - T(eg, "16")),
         ("benzene (HDA)", "product cooler", -q["benzene (HDA)"]["PCOOL"], u("organic", "water"), mean_dt(T(hda, "dist"), T(hda, "15"), 293.15, 303.15)),
         ("benzene (HDA)", "effluent cooler", -q["benzene (HDA)"]["COOL"], 300, mean_dt(T(hda, "9"), T(hda, "9c"), 293.15, 303.15))]
for plant, tag, kw, uu, dt in cases:
    same(f"area of {plant} {tag}", 1000 * kw / uu / dt, ITEMS[plant, tag]["size"])

# --- columns: the diameter at which the governing tray runs at 80 % of flooding through 90 % of the cross-section
NAMES = {"ethyl acetate": {"SCDS5": "5", "SCDS11": "11", "SCDS15": "15", "FIN": "finishing column"}, "butyl acetate": {"T101": "T-101", "T102": "T-102", "T103": "T-103"},
         "ethylene glycol": {"DEH": "Dehydration Tower", "MEGCOL": "Purification Tower"}, "benzene (HDA)": {"STAB": "stabiliser", "COL": "benzene column"}}
for plant, names in NAMES.items():
    for key, tag in names.items():
        c, i = LAB["plants"][plant]["columns"][key], ITEMS[plant, tag]
        g = c["governing_tray"]
        same(f"diameter of {plant} {tag}", math.sqrt(4 / math.pi * g["vapour_m3_s"] / (0.9 * 0.8 * g["u_flood_m_s"])), i["size"])
        # price: shell 101.9 D^1.066 H^0.802 and trays 4.7 D^1.55 H in feet, Marshall and Swift 1638.2/280, tank index from 2018
        d, x, steel = i["size"] / 0.3048, i["dimensions"], i["material"] == "stainless steel"
        shells = x["shells"]
        shell = shells * 101.9 * d ** 1.066 * (x["height_m"] / 0.3048) ** 0.802 * (3.67 if steel else 1)
        tray = 4.7 * d ** 1.55 * x["trays"] * 0.6 / 0.3048 * (1 + (1.7 if steel else 0))
        same(f"price of {plant} {tag}", (shell + tray) * 1638.2 / 280 * move("WPU1072", 2018), i["price_USD_2025"])

# --- drums: the narrowest circle in which the vapour is slow enough, by trying
def drum_diameter(liquid, vapour):
    wl, wv, rl, rv = liquid["kg_h"] / 3600, vapour["kg_h"] / 3600, liquid["rho"], vapour["rho"]
    f = max(0.006, min(5.5, wl / wv * (rv / rl) ** 0.5))
    k = 0.3048 * math.exp(sum(c * math.log(f) ** n for n, c in enumerate((-1.877478, -0.814580, -0.187074, -0.014523, -0.001015))))
    limit, d = 0.85 * k * (rl / rv - 1) ** 0.5, 0.01
    while wv / rv / (math.pi / 4 * d * d) > limit:
        d *= 1.0002
    return d


for tag, vap, liq in (("EVA_1", "7", "5"), ("EVA_2", "16", "6"), ("EVA_3", "18", "1")):
    same(f"drum of {tag}", drum_diameter(eg[liq]["liquid"], eg[vap]["vapour"]), ITEMS["ethylene glycol", tag]["dimensions"]["drum_diameter_m"])
m, s = PAPER["methanol"], LAB["methanol_paper_streams"]["streams"]
for row, (vap, liq) in zip(OUT["method_check"]["drums"], (("5", "40"), ("8", "42"), ("33", "24"), ("37", "28"))):
    same(f"check drum {row['item']}", drum_diameter({"kg_h": s[liq]["kg_h"], "rho": s[liq]["liquid"]["rho"]}, {"kg_h": s[vap]["kg_h"], "rho": s[vap]["vapour"]["rho"]}), row["our_D_m"])
    same(f"volume {row['item']}", math.pi / 4 * m["drums"][row["item"]]["D_m"] ** 2 * m["drums"][row["item"]]["H_m"], m["drums"][row["item"]]["volume_m3"], 0.01)   # the printed sizes agree with each other

# --- the methanol paper: its areas follow from its own duties, U and temperatures; its turbine and compressors from its enthalpies
for row in OUT["method_check"]["exchangers"]:
    v = m["exchangers"][row["item"]]
    same(f"paper dT {row['item']}", 1e6 * v["duty_MW"] / v["U"] / v["area_m2"], row["paper_dT_K"])
    same(f"paper dT against its own temperatures {row['item']}", row["our_dT_K"], row["paper_dT_K"], 0.11)
work = sum(ITEMS["methanol", k]["size"] for k in ("CP1-CO2", "CP2-CO2", "CP3-CO2"))
same("CO2 compression, 32.35 MW in CHEPTA-Lab's own table", work, 32350)
C = lambda mw, a, b: a * mw ** b * move("WPU114", 2017)
for k in ("CP1-CO2", "CP-H2"):
    i = ITEMS["methanol", k]
    same(f"price {k}", C(i["size"] / 1000, 1230000, 0.3992), i["price_USD_2025"])
if abs(sum(m["cost_MEUR_2020"].values()) - m["equipment_cost_MEUR_2020_printed"]) > 0.05:
    errors.append("the costs of Table S17 do not add up to the printed total")
t = PAPER["ethylene glycol"]
same("Table 7 adds up", sum(t["cost_USD_installed"].values()), t["cost_total_printed"], 1e-9)

# --- pumps, stainless, by the published formula (index of 2001)
for (plant, tag), i in ITEMS.items():
    if i["kind"] == "pump" and i["material"] == "stainless steel":
        rise = {"ethyl acetate": 3, "butyl acetate": 2}[plant] if "reflux" not in tag else 4
        x = math.log10(max(1.0, i["size"] / 36 * rise / 0.75))
        same(f"pump {tag}", 10 ** (3.3892 + 0.0536 * x + 0.1538 * x * x) * 2.3 * move("WPU114", 2001), i["price_each_USD_2025"])

# --- the stirred reactor of ethyl acetate: a cylinder as high as wide, full of water; vessel and mixer by the lines of COST_METHOD.md, section 22
i, dd = ITEMS["ethyl acetate", "4"], (4 * 300 / math.pi) ** (1 / 3)
same("weight of the stirred reactor", i["dimensions"]["vessel_kg"], 13321, 0.001)
same("price of the stirred reactor", 1033 * i["dimensions"]["vessel_kg"] ** 0.6478 + 7336 * i["dimensions"]["motor_kW"] ** 0.7815, i["price_USD_2025"], 0.005)
if not 1.15 * 7900 * 0.006 * (math.pi * dd * dd + math.pi / 4 * dd * dd) < i["dimensions"]["vessel_kg"] < 1.15 * 7900 * 0.012 * (math.pi * dd * dd + math.pi / 2 * dd * dd):
    errors.append("the stirred reactor weighs less than 6 mm plate or more than 12 mm plate")

# --- rules of the marks and the sums
for (plant, tag), i in ITEMS.items():
    priced = i["state"] in ("tested", "provisional")
    if priced != (i["use"] == "price") or priced != ("range_USD_2025" in i):
        errors.append(f"{tag}: the mark and the use disagree")
    if i["state"] == "tested" and i["kind"] not in ("pump", "heat exchanger", "condenser", "reboiler"):
        errors.append(f"{tag}: no route for a {i['kind']} has passed a test")
    if i["state"] == "tested" and i["pressure_bar"] > 16:
        errors.append(f"{tag}: tested above 16 bar")
    same(f"units {tag}", i["price_each_USD_2025"] * (i["number"] + i["spare"]), i["price_USD_2025"], 1e-4) if i["price_USD_2025"] else None
for plant, row in OUT["summary"].items():
    if plant == "all five":
        continue
    mine = [i for i in OUT["items"] if i["plant"] == plant]
    same(f"shares of {plant}", sum(i["share"] for i in mine), 1.0)
    for word in ("tested", "provisional"):
        same(f"{word}, {plant}", sum(i["share"] for i in mine if i["state"] == word), row["share"][word])
        same(f"{word} by our numbers, {plant}", sum(i["price_USD_2025"] for i in mine if i["state"] == word) / sum(i["price_USD_2025"] for i in mine), row["share_by_our_numbers"][word])
same("gaps and prices fill the five plants", sum(g["mean_share_of_five"] for g in OUT["gaps"]) + OUT["summary"]["all five"]["plants_equal"]["tested"] + OUT["summary"]["all five"]["plants_equal"]["provisional"], 1.0)

if errors:
    sys.exit("\n".join(errors))
print(f"{done} values recomputed, all agree")
