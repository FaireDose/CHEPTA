"""An independent check of vessels_by_weight.py and vessels_factors.py: nothing is imported from them or from price_test.py; the formulas are written again.

- records: ids, dates, net prices against the marked ones, dollar prices, printed ratios of the thesis and the 1957 table against cost, weight and size;
- weights: volume of steel from the surface of the shell by numerical integration of the ellipse;
- routes 1, 2 and 3 again, with the counts of the verdict; the fits by numpy's polyfit on numbers with the group mean taken out.

python3 validation/python/vessels_by_weight_check.py      about a second; ends with an error when something differs
"""
import json
import math
import pathlib
import sys

import numpy as np

COST = pathlib.Path(__file__).resolve().parents[2] / "validation/data/cost"
read = lambda f: json.loads((COST / f).read_text())
BOOK, RESULT, FACTORS = read("vessel-prices.json"), read("vessels-by-weight.json"), read("vessels-factors.json")
TENDERS = {r["id"]: r for r in read("tender-prices.json")["prices"]}
TANKS = read("indexes.json")["series"]["WPU1072"]["annual_mean"]
bad = []


def same(a, b, what, tol=1e-6):
    if (a is None) != (b is None) or (a is not None and abs(a - b) > tol * max(abs(b), 1e-9)):
        bad.append(f"{what}: {a} against {b}")


# ---------------------------------------------------------------- records

ids = [r["id"] for r in BOOK["ukraine"]]
if len(set(ids)) != len(ids) or set(ids) & set(TENDERS):
    bad.append("an id is used twice")
for r in BOOK["ukraine"]:
    t = r["tender"]
    same(t["price_each_USD"], r["price_each"] / t["rate_to_USD"], r["id"] + " dollars", 1e-4)
    if t["link"].split("/")[-1] != t["number"] or t["date"][:4] != str(r["year"]) or r["source"] not in BOOK["sources"]:
        bad.append(r["id"] + ": link, date or source")
    if not (r["weight_kg"] or r["volume_m3"] or r["inside_diameter_m"]):
        bad.append(r["id"] + ": no size")
odd = set()
for r in BOOK["uk_1970_1973"]:
    if abs(r["cost_GBP"] / r["capacity_m3"] / r["printed_GBP_per_m3"] - 1) > 0.06:
        odd.add(r["no"])
    if r["weight_kg"] and abs(1000 * r["cost_GBP"] / r["weight_kg"] / r["printed_GBP_per_t"] - 1) > 0.03:
        odd.add(r["no"])
if odd != {2, 24, 27, 28, 29, 30, 31} or not all("slip" in r for r in BOOK["uk_1970_1973"] if r["no"] in odd):
    bad.append(f"slips of the thesis: {sorted(odd)}")
for r in BOOK["fabricator_1957"]:
    per_lb = r["shop_USD_per_gross_lb"] + r["field_USD_per_gross_lb"]
    same(per_lb * r["gross_short_tons"] * 2000, r["total_USD"], f"1957, {r['vessel']} {r['material']}", 0.006)


# ---------------------------------------------------------------- weights

def ends(d):
    """Surface of two half ellipsoids, depth d/4, by integration."""
    a, b = d / 2, d / 4
    x = np.linspace(0, math.pi / 2, 4001)
    y = 2 * math.pi * a * np.sin(x) * np.sqrt((a * np.cos(x)) ** 2 + (b * np.sin(x)) ** 2)
    return 2 * float(np.sum((y[1:] + y[:-1]) / 2) * (x[1] - x[0]))


def weigh(v, d, length, wall, bar, stainless, printed):
    if printed:
        return printed
    p = (10 if bar is None else bar) / 10
    if d is None:
        d = (12 * v / (10 * math.pi)) ** (1 / 3)
        length = 3 * d
    if length is None:
        length = 4 * v / (math.pi * d * d) - d / 3
    s = 20000 * 0.00689475729 * (0.85 if p <= 5 else 1)
    extra = 0 if stainless else 0.0254 / 16
    t = wall / 1000 if wall else max(p * d / 2 / (s - 0.6 * p) + extra, 0.006)
    u = max(p * d / (2 * s - 0.2 * p) + extra, 0.006, t if wall else 0)
    return 1.15 * (8000 if stainless else 7850) * (math.pi * (d + t) * t * length + ends(d + u) * u)


one = {"39585756": "30019775", "00153100": "30019775"}
points = {}
for name, s in BOOK["known_shapes"].items():
    r = TENDERS[name]
    p = next((r[k]["bar"] for k in ("design_pressure", "service_pressure") if isinstance(r.get(k), dict)), None)
    v = r["size_SI"]["value"] if r["size_SI"]["unit"] == "m3" else None
    kg = weigh(v, s.get("inside_diameter_m"), s.get("cylinder_length_m"), s.get("wall_mm"), p, False, s.get("weight_kg") or r.get("weight_kg"))
    points[name] = (kg, r["tender"]["price_each_USD"] * TANKS["2025"] / TANKS[str(min(r["year"], 2025))], one.get(r["tender"]["buyer_code"], r["tender"]["buyer_code"]))
for r in BOOK["ukraine"]:
    if r["in_test"]:
        kg = weigh(r["volume_m3"], r["inside_diameter_m"], r["cylinder_length_m"], r["wall_mm"], r["pressure_bar"], False, r["weight_kg"])
        points[r["id"]] = (kg, r["tender"]["price_each_USD"] * TANKS["2025"] / TANKS[str(min(r["year"], 2025))], one.get(r["tender"]["buyer_code"], r["tender"]["buyer_code"]))
rows = {r["id"]: r for r in RESULT["tests"]["Ukraine, all"]["rows"]}
if set(rows) != set(points):
    bad.append("not the same vessels in the test")
good = n = 0
for name, (kg, price, buyer) in points.items():
    same(rows[name]["kg"], kg, name + " weight", 1e-4)
    same(rows[name]["price"], price, name + " price", 1e-6)
    like = np.array([(math.log(k), math.log(q)) for m, (k, q, b) in sorted(points.items()) if b != buyer])
    x = math.log(kg)
    if not like[:, 0].min() - math.log(2) <= x <= like[:, 0].max() + math.log(2):
        same(rows[name]["error"]["2 by weight"], None, name)
        continue
    near = like[np.argsort(np.abs(like[:, 0] - x), kind="stable")[:3]]
    e = math.exp(np.mean(near[:, 1] - 0.86 * near[:, 0]) + 0.86 * x) / price - 1
    same(rows[name]["error"]["2 by weight"], e, name + " by weight", 1e-3)
    n += 1
    good += -0.375 <= e <= 1.5
t = RESULT["tests"]["Ukraine, all"]["tables"]["all"]["2 by weight"]
if (t["inside"], t["prices"]) != (good, n):
    bad.append(f"count of the verdict: {good} of {n}")

# ---------------------------------------------------------------- built up, one vessel by hand

work, trade = read("shop-work.json"), {p["code"]: p["years"] for p in read("trade-prices.json")["products"]}
fx = read("indexes.json")["usd_per_eur"]["annual_mean"]
r = rows["ua23-pv-5"]  # wall above 10 mm: the thicker plate
plate = r["kg"] * trade["720851"]["2023"]["EUR_per_kg"] * fx["2023"] / (1 - 0.182)
ua = work["trade_ua"]["years"]["2023"]
same(r["error"]["3b share of material"], plate / (1 - ua["value_added"] / ua["output"]) / next(x for x in BOOK["ukraine"] if x["id"] == "ua23-pv-5")["tender"]["price_each_USD"] - 1, "share of material", 1e-6)

# ---------------------------------------------------------------- slopes

ln = np.log
uk = BOOK["uk_1970_1973"]
w = []
shell = lambda r: 7850 * r["wall_mm"] / 1000 * (math.pi * (r["diameter_m"] + r["wall_mm"] / 1000) * r["length_m"] + ends(r["diameter_m"] + r["wall_mm"] / 1000))
extra = float(np.median([r["weight_kg"] / shell(r) for r in uk if r["weight_kg"]]))
same(FACTORS["british_1970_1973"]["weight_over_shell_and_ends"], extra, "nozzles and supports", 1e-4)
g = np.array([r["group"] for r in uk])
centre = lambda z: z - np.array([z[g == k].mean() for k in g])
slope = np.polyfit(centre(ln(np.array([r["weight_kg"] or extra * shell(r) for r in uk]))), centre(ln(np.array([float(r["cost_GBP"]) for r in uk]))), 1)[0]
same(FACTORS["british_1970_1973"]["all"]["weight"]["weight"][0], slope, "slope", 1e-4)
if round(slope, 2) != RESULT["slope"]:
    bad.append("the fixed slope is not that of the thesis")
ix = read("steel-and-tanks-index.json")["series"]
for y, v in TANKS.items():
    same(ix["WPU1072"][y], v, f"WPU1072 {y}", 1e-4)
a, b = (np.diff(ln([ix[k][str(y)] for y in range(1947, 2026)])) for k in ("WPU1072", "WPU1017"))
A = np.column_stack([np.ones(77), b[1:], b[:-1]])
c = np.linalg.solve(A.T @ A, A.T @ a[1:])
same(FACTORS["steel"]["yearly changes 1949 to 2025"]["same year"][0], c[1], "steel, same year", 1e-6)
same(FACTORS["steel"]["yearly changes 1949 to 2025"]["year after"][0], c[2], "steel, year after", 1e-6)

eu, land = read("shop-accounts-europe.json")["values"]["C2529"]["2023"], read("vessels-countries.json")
xy = []
for k, v in eu.items():
    if len(k) == 2 and v["AV_MEUR"] and v["VAL_OUT_MEUR"] and v["HW_NR"]:
        same(v["AV_MEUR"] * 1e6 / v["HW_NR"], v["AV_HW_EUR"], f"Eurostat, {k}: value added per hour", 0.01)
        xy.append((math.log(v["AV_MEUR"]), math.log(v["VAL_OUT_MEUR"] - v["AV_MEUR"]), math.log(v["HW_NR"])))
xy = np.array(xy)
same(land["inputs_against_value_added"]["value added per hour"][0], np.polyfit(xy[:, 0] - xy[:, 2], xy[:, 1] - xy[:, 2], 1)[0], "inputs per hour, exponent", 1e-6)

both = [r for r in rows.values() if r["error"]["1 by volume"] is not None and r["error"]["2 by weight"] is not None]
for k in ("1 by volume", "2 by weight"):
    e = [r["error"][k] for r in both]
    print(k, "on the same", len(e), "prices:", sum(-0.375 <= x <= 1.5 for x in e), "inside, median", round(float(np.median(np.abs(e))), 3), ", within 30 %:", sum(abs(x) <= 0.3 for x in e))
print(len(points), "vessels,", good, "of", n, "inside by weight; slope", round(float(slope), 3))
sys.exit("\n".join(bad)) if bad else print("no differences")
