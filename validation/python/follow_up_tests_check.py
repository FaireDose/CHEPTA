"""Checks follow-up-tests.json (decision 2026-12-25-14) by another route than follow_up_tests.py, from the raw records: own regression and own choice of
the nearest prices, the exchanger and the vessels written out again as closed formulas, every error, count and verdict again. From other scripts it takes
only the hours and shares stored in exchanger-built-up.json, which exchanger_built_up_check.py recomputes, and the US mixer line stored in mixing-tank-test.json.
Standard library, under a second: python3 validation/python/follow_up_tests_check.py
"""
import json
import math
import pathlib
import statistics
import sys

COST = pathlib.Path(__file__).resolve().parents[2] / "validation/data/cost"
bad = []


def read(n):
    return json.loads((COST / n).read_text())


def same(a, b, what, tol=2e-5):  # results are stored with six digits
    if (a is None) != (b is None) or a is not None and abs(a - b) > tol * max(abs(b), 1e-3):
        bad.append(f"{what}: {a} against {b}")


RES, IX, SHOP, INP, BIDS = read("follow-up-tests.json"), read("indexes.json"), read("poland-shop-rate.json"), read("exchanger-built-up.json")["inputs"], read("co2-compressor-bids.json")
T = {r["id"]: r for r in read("tender-prices.json")["prices"]}
KG = {p["code"]: p["years"] for p in read("trade-prices.json")["products"]}
PLN, CZK, EUR = (IX[k]["annual_mean"] for k in ("pln_per_usd", "czk_per_usd", "usd_per_eur"))


def judge(stored, errors, sources, what, least=2):
    e = [x for x in errors if x is not None]
    n = sum(-0.375 <= x <= 1.5 for x in e)
    word = "too few to judge" if len(e) < 5 or sources < least else "passes" if 5 * n >= 4 * len(e) else "fails"
    if (stored["calculated"], stored.get("inside", 0), stored["sources"], stored["verdict"]) != (len(e), n, sources, word):
        bad.append(f"{what}: stored {stored}, here {len(e)}, {n}, {sources}, {word}")
    same(stored["median_abs_error"], statistics.median(abs(x) for x in e), what)


# ---------------------------------------------------------------- A

def now(r):
    m = IX["series"][r["index"]]["annual_mean"]
    return r["price"] / r["units_in_price"] * m["2025"] / m[str(min(r["year"], 2025))] / (PLN if r["currency"] == "PLN" else CZK)["2025"]


def slope(pts):
    n, x, y = len(pts), [math.log(a) for a, _ in pts], [math.log(b) for _, b in pts]
    return (n * sum(a * c for a, c in zip(x, y)) - sum(x) * sum(y)) / (n * sum(a * a for a in x) - sum(x) ** 2)


A = [{"id": r["id"], "c": r["tender"]["country"], "b": r["tender"]["country"] + r["tender"]["buyer_code"], "kw": r["size"]["value"], "usd": now(r)} for r in T.values()
     if r["family"] == "compressor" and "screw" in r["type"] and "oil-free" not in r["type"] and r["tender"]["country"] in ("CZ", "PL") and r["id"] not in ("pl21-co-45", "pl26-co-23")]


def leave_out(key):
    out = {}
    for p in A:
        q = [o for o in A if o[key] != p[key]]
        if not min(o["kw"] for o in q) / 2 <= p["kw"] <= 2 * max(o["kw"] for o in q):
            bad.append(f"{p['id']} would be refused")
        b = slope([(o["kw"], o["usd"]) for o in q])
        q.sort(key=lambda o: (abs(math.log(o["kw"] / p["kw"])), o["id"]))
        out[p["id"]] = math.prod(o["usd"] * (p["kw"] / o["kw"]) ** b for o in q[:3]) ** (1 / 3) / p["usd"] - 1
    return out


for key, name, long in (("b", "buyer left out", "both countries, a whole buyer left out"), ("c", "country left out", "both countries, a whole country left out")):
    e = leave_out(key)
    for r in RES["A"]["rows"][name]:
        same(r["error"], e[r["id"]], f"A {name} {r['id']}")
    if len(RES["A"]["rows"][name]) != len(A):
        bad.append("A: number of rows")
    judge(RES["A"]["judged"][long], e.values(), len({p[key] for p in A}), long)
    if key == "c":
        for c in ("CZ", "PL"):
            judge(RES["A"]["directions"][f"{c} from the other country"], [e[p["id"]] for p in A if p["c"] == c], 1, c, 1)
# common slope: each country about its own mean
mean = {c: [statistics.fmean(math.log(p[k]) for p in A if p["c"] == c) for k in ("kw", "usd")] for c in ("CZ", "PL")}
dev = [(math.log(p["kw"]) - mean[p["c"]][0], math.log(p["usd"]) - mean[p["c"]][1]) for p in A]
k = sum(x * y for x, y in dev) / sum(x * x for x, _ in dev)
base = {c: mean[c][1] - k * mean[c][0] for c in mean}
same(RES["A"]["Poland over Czechia"]["factor"], math.exp(base["PL"] - base["CZ"]), "A factor")
for c in base:
    for kw in (7.5, 15, 55):
        same(RES["A"]["level_USD_2025"][c][f"{kw:g} kW"], math.exp(base[c]) * kw ** k, f"A level {c} {kw}")
if RES["A"]["one level"] != all(d["verdict"] == "passes" for d in RES["A"]["directions"].values()):
    bad.append("A: one level")

# ---------------------------------------------------------------- the shop hour, and a kilogram

VA, LCI = SHOP["value_added_per_hour_EUR"], SHOP["labour_cost_index"]
known = read("shop-accounts-europe.json")["values"]["C2529"]
for y in ("2022", "2023"):
    same(VA[y], known[y]["PL"]["AV_HW_EUR"], f"shop accounts {y}")
SHARES = INP["production_workers_share"] * (1 - INP["bought_services_share"])
RATE = {y: VA[y] * EUR[y] * PLN[y] / SHARES for y in ("2021", "2022", "2023", "2024")}
RATE["2020"], RATE["2025"] = RATE["2021"] * LCI["2020"] / LCI["2021"], RATE["2024"] * LCI["2025"] / LCI["2024"]
for y, v in RATE.items():
    same(RES["shop_rate_PLN_per_production_hour"][y], v, f"rate {y}")


def kilo(code, y):
    return KG[code][y]["EUR_per_kg"] * EUR[y] * INP["merchant_factor"]


BODY = INP["body_hours"]["stainless"]
SE, RHO = 20000 * 0.00689475729, 8000.0
CAP = 1 + 0.25 / (math.sqrt(3) / 2) * math.atanh(math.sqrt(3) / 2)  # surface of a 2:1 end over the circle


def real(i):
    return T[i]["price"] / T[i]["units_in_price"] / T[i]["tender"]["rate_to_USD"]


# ---------------------------------------------------------------- B: tubes 19.05 x 1.65 mm, 6.1 m, triangular pattern 1.25, a quarter cut away

def exchanger(area, tube_bar, shell_bar, y, fx):
    od, tw, length = 0.01905, 0.00165, 6.1
    n = area / (math.pi * od * length)
    d = 1.25 * od * math.sqrt(2 * math.sqrt(3) * n / math.pi) / 0.95
    p, ps = tube_bar / 10, shell_bar / 10

    def wall(x):
        return max(0.006, x * d / 2 / (SE * 0.85 - 0.6 * x))
    ts, tc = wall(ps), wall(p)
    if max(ts, tc) > 0.010 or max(p, ps) > 5:
        bad.append("B: the check covers walls to 10 mm and 50 bar only")
    sheet = max(0.025, d / 2 * math.sqrt(max(p, ps) / SE))
    disc = math.pi / 4 * (1.2 * d) ** 2
    cut = d * d * (math.pi / 4 - (math.pi / 3 - math.sqrt(3) / 4) / 4)  # circle less a segment of a quarter of the diameter
    baffles = int(length / (0.6 * d))
    shell, channel = math.pi * (d + ts) * ts * length * 1.15 * RHO, 2 * math.pi * (d + tc) * tc * d * 1.15 * RHO
    cover, flange = 2 * disc * sheet * RHO, 6 * (disc - math.pi / 4 * d * d) * sheet * RHO
    plates = baffles * cut * 0.010 * RHO
    thin, thick = kilo("721922", y), kilo("721921", y)
    tubes = n * math.pi * (od - tw) * tw * length * RHO
    material = tubes * kilo("730640", y) + (shell + channel) * thin + 4 / math.pi * (2 * cover * thick + plates * thin) + flange * kilo("730721", y)
    body = shell + channel + 2 * cover + flange + plates
    hours = n * ((2 * sheet + baffles * 0.010 * cut / (math.pi / 4 * d * d)) * INP["drill_h_per_m"] + 2 * INP["roll_h"] + INP["handling_h"]) + BODY["a"] * body ** BODY["exponent"]
    return material / (1 - INP["bolts_share"]) + hours * RATE[y] / fx


PRESSURE = {"pl22-hx-80": (8, [5]), "pl23-hx-24p4": (8, [5, 30]), "pl23-hx-10p2": (16, [16]), "pl21-hx-5p7": (16, [16]), "pl21-hx-5p7b": (16, [16]), "pl21-hx-2p2": (16, [16])}
err = {}
for r in RES["B"]["rows"]:
    if r["error"] is None:
        if T[r["id"]]["material"] != "not printed":
            bad.append(f"B {r['id']}: refused without a reason")
        continue
    t, ss = PRESSURE[r["id"]]
    q = statistics.fmean(exchanger(T[r["id"]]["size"]["value"], t, s, str(T[r["id"]]["year"]), T[r["id"]]["tender"]["rate_to_USD"]) for s in ss)
    err[r["id"]] = q / real(r["id"]) - 1
    same(r["calculated"], q, f"B {r['id']}")
    same(r["error"], err[r["id"]], f"B {r['id']} error", 1e-4)
if {r["id"] for r in RES["B"]["rows"]} != {i for i, r in T.items() if r["tender"]["country"] == "PL" and r["family"] == "shell-and-tube exchanger"}:
    bad.append("B: not the eight exchangers")
judge(RES["B"]["judged"]["inside the accepted limits"], [err[i] for i in ("pl22-hx-80", "pl23-hx-10p2", "pl21-hx-5p7", "pl21-hx-5p7b")], 3, "B judged")

# ---------------------------------------------------------------- C: every wall is the least one, 6 mm; that is shown here, then the weight is a closed formula

LINE = read("mixing-tank-test.json")["lines"]["mixers"]
MIX = {r["id"]: r for r in read("mixing-tank-prices.json")["prices"]}
e, with_us, groups = {}, {}, {}
for r in RES["C"]["rows"]:
    i, t = r["id"], T[r["id"]]
    v, y, fx = t["size"]["value"], str(t["year"]), t["tender"]["rate_to_USD"]
    d = (v / (math.pi * 5 / 6)) ** (1 / 3)  # 3 pi/4 + pi/12
    bar = next((b for b in (t.get("service_pressure", {}).get("bar"),) if b and "jacket;" not in t["service_pressure"]["what"]), 0)
    if bar / 10 * d / 2 / (SE * 0.85 - 0.06 * bar) > 0.006:
        bad.append(f"C {i}: the pressure needs more than 6 mm")
    vacuum = 0.1 if "acuum to -1 bar" in json.dumps(t) or "-1 to" in t["design"] else 0.09  # MPa: full, or more than any other printed value
    s = 0.006 / d
    if "acuum" in json.dumps(t) and 2.6 * 193000 * s ** 2.5 / (1 - 0.45 * math.sqrt(s)) < 3 * vacuum:
        bad.append(f"C {i}: the vacuum needs more than 6 mm")
    jacket = "jacket" in t["type"]
    kg = (math.pi * (d + 0.006) * 0.006 * 3 * d + 2 * math.pi / 4 * (d + 0.006) ** 2 * CAP * 0.006 + (0.004 * (2.4 * math.pi + math.pi / 4) * d * d if jacket else 0)) * RHO * 1.15
    same(r["kg"], kg, f"C {i} weight")
    q = kg * kilo("721922", y) + BODY["a"] * kg ** BODY["exponent"] * RATE[y] / fx
    same(r["calculated"], q, f"C {i}")
    out = t["material"] == "not printed" or v == 0.1
    if bool(r["refused"]) != out:
        bad.append(f"C {i}: refused or not")
    groups[i] = t["tender"]["buyer_code"]
    e[i] = None if out else q / real(i) - 1
    same(r["error"], e[i], f"C {i} error", 1e-4)
    if not out:
        m = IX["series"]["WPU114"]["annual_mean"]
        with_us[i] = (q + r["mixer_US_line"]) / real(i) - 1
        same(r["mixer_US_line"], 7336 * r["kW"] ** LINE["slope"] * m[y] / m["2025"], f"C {i} US mixer line", 5e-4)
        same(r["error_with_US_mixer"], with_us[i], f"C {i} with mixer", 1e-4)
if set(e) != {i for i, r in T.items() if r["tender"]["country"] == "PL" and r["family"] in ("agitated tank", "agitated reactor")}:
    bad.append("C: not the 21 units")
sources = len({groups[i] for i in with_us})
judge(RES["C"]["judged"]["vessel and jacket, without a mixer"], e.values(), sources, "C judged")
judge(RES["C"]["shown"]["with the mixer at the US line"], with_us.values(), sources, "C with the US mixer")

# ---------------------------------------------------------------- D

for b in BIDS["bids"]:
    s = b["price_USD"] + b["allowance_printed_USD"]
    if s + b["shipping_USD"] != b["total_USD"] or abs(s * 0.1 - b["shipping_USD"]) > 1 or sum(b.get("lines_USD", {"x": b["price_USD"]}).values()) != b["price_USD"]:
        bad.append(f"D: the printed sums of bid {b['bidder']} do not add up")
w = IX["series"]["WPU114"]["annual_mean"]
lg = math.log10(9975)
F = {"ig-compressor": 1230000 * 13.3 ** 0.3992 * w["2020"] / w["2017"], "compressor": 10 ** (2.2897 + 1.3604 * lg - 0.1027 * lg * lg) * w["2020"] / w["2001"]}
F["ig-compressor with motor-synchronous (kind E, comparison only)"] = F["ig-compressor"] + 211400 * 13.3 ** 0.6227 * w["2020"] / w["2017"]
for name, price in F.items():
    same(RES["D"]["formulas"][name]["price"], price, f"D {name}", 1e-3)
for name, f in RES["D"]["formulas"].items():
    for b in BIDS["bids"]:
        same(f["error"][b["bidder"]], f["price"] / b["price_USD"] - 1, f"D {name} {b['bidder']}")

print("\n".join(bad) or f"{len(A)} compressors, {len(err)} exchangers, {len(e)} stirred units and 3 bids recomputed: all the same")
sys.exit(bool(bad))
