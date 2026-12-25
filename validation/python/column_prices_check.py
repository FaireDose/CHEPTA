"""Independent check of column_prices.py: the records against their printed words, and the results by formulas written again here.

Imports nothing of the scripts it checks. Constants of the tank lines as printed in docs/COST_METHOD.md, section 22; Guthrie's as in section 17.
Standard library, about a second: python3 validation/python/column_prices_check.py
"""
import json
import math
import pathlib
import re
import statistics as st

COST = pathlib.Path(__file__).resolve().parents[2] / "validation/data/cost"


def load(n):
    return json.loads((COST / n).read_text())


BOOK, TEST = load("column-prices.json"), load("column-price-test.json")
P = {r["id"]: r for r in BOOK["prices"]}
NEW, OLD = load("indexes.json")["series"]["WPU1072"]["annual_mean"], load("steel-and-tanks-index.json")["series"]["WPU1072"]
errors, checks = [], 0


def same(a, b, tol, what):
    global checks
    checks += 1
    if a is None or b is None or abs(a - b) > tol * abs(b):
        errors.append(f"{what}: {a} against {b}")


def usd25(p, y):
    return p * NEW["2025"] / (NEW.get(str(y)) or OLD[str(y)])


# 1. the records
for r in P.values():
    assert r["list"] in ("real", "unclear") and r["source"] in BOOK["sources"] and r["where"], r["id"]
    same(r["price_each"] * r["units_in_price"], r["price"], 1e-9, r["id"] + " units")
    if r["in_test"]:
        assert r["list"] == "real" and r["evidence"] in ("quote", "actual purchase") and (r["diameter_m"] or 0) <= 8, r["id"]
    m = re.search(r"([\d.]+) in x ([\d.]+) ft, (\d+) psig, ([\d,]+) lb", r["printed"])
    if m:
        d, h, p, w = (float(x.replace(",", "")) for x in m.groups())
        same(r["diameter_m"], d * 25.4 / 1000, 1e-4, r["id"] + " width")
        same(r["height_m"], h * 0.3048, 1e-4, r["id"] + " height")
        same(r["design_pressure_barg"], p / 14.5037738, 1e-4, r["id"] + " pressure")
        same(r["weight_kg"], w / 2.20462262, 1e-4, r["id"] + " weight")
same(8322.90 + 71578.00, P["okstate-paid"]["price"], 1e-9, "paid sum")
same(8322.90 + 71578.00 + 16677.01, 96577.91, 1e-9, "paid sum with internals")
same(14300 + 11200 + 23 * 620 + 4 * 1063 + 2500 + 2000 + 1000, 49500, 1e-3, "Sulzer's total")      # 4 x 1,063 is printed as 4,250
same(7338900 + 2 * 6419300, 20177500, 1e-9, "Bechtel, bidder 1")
same((1.1 * 20177500 + 31351126) / 2, 26773188, 1e-6, "Bechtel's average takes bidder 2 as the sum of three vessels")
same((1200000 + 7000000 + 935000 + 4735000) * 1.1 / 2, 7628500, 1e-9, "Bechtel, internals")
same(10200000 + 56000 + 42000 + 75000 + 300000, 10673000, 1e-9, "compressor bid")


# 2. the results
def kg(d, h, barg, stainless, t=None):
    p, s = barg / 10, 20000 * 0.00689475729
    c = 0 if stainless else 0.0254 / 16
    wall = t or max(p * d / 2 / (s * 0.85 - 0.6 * p) + c, 0.006)
    end = max(p * d / (2 * s * 0.85 - 0.2 * p) + c, 0.006, t or 0)
    a = (d + end) / 2
    e = math.sqrt(0.75)
    head = math.pi * a * a * (1 + 0.25 / e * math.log((1 + e) / (1 - e)) / 2)
    return (math.pi * (d + wall) * wall * h + 2 * head * end) * (8000 if stainless else 7850) * 1.15


def shell(w):
    return 1033 * w ** 0.6478 if w >= 3763 else 1821 * w ** 0.5361


BED = st.fmean([usd25(1067500, 2020) / (math.pi / 4 * 6.7 ** 2 * 20), usd25(2933750, 2020) / (math.pi / 4 * 11.8 ** 2 * 19)])
MS = 1638.2 / 280 * NEW["2025"] / NEW["2018"]


def tray_part(d, h, ss):
    return 4.7 * (d / .3048) ** 1.55 * (h / .3048) * (2.7 if ss else 1) * MS


def guthrie_shell(d, h, ss):
    return 101.9 * (d / .3048) ** 1.066 * (h / .3048) ** 0.802 * (3.67 if ss else 1) * MS


same(TEST["packing_per_m3"], BED, 1e-5, "packing")
for part in ("real", "first_run", "shown", "unclear", "above_21_bar"):
    for t in TEST[part]:
        r = P[t["id"]]
        ss, d = "304" in r["material"] or r["material"] == "not printed", r["diameter_m"]
        h = r["height_m"] or d and (r["trays"] - 1) * r.get("spacing_m", 0.6) + 4
        ws = r.get("weights_each_kg") or [r["weight_kg"] or kg(d, h, r["design_pressure_barg"], ss, r["wall_mm"] and r["wall_mm"] / 1000)]
        real = usd25(r["price_each"], r["year"])
        inner = BED * math.pi / 4 * d * d * h / 2 if "packed" in r["covers"] else tray_part(d, h, ss) if "tray" in r["covers"] else 0
        half = 1 if ss else 2
        same(t["real"], real, 1e-5, t["id"] + " price")
        same(t["kg"], sum(ws), 1e-5, t["id"] + " kg")
        same(t["by_weight"], sum(map(shell, ws)) / half + inner, 2e-3, t["id"] + " route 1")
        same(1 + t["by_weight_error"], t["by_weight"] / real, 1e-4, t["id"] + " error")
        if d:
            same(t["guthrie"], guthrie_shell(d, h, ss) + inner, 2e-3, t["id"] + " Guthrie")
        if not (r["weight_kg"] or r.get("weights_each_kg") or r["wall_mm"] or r["design_pressure_barg"] >= 10) and t["heavier"]:
            same(t["heavier"], shell(2.3 * ws[0]) / half + inner, 2e-3, t["id"] + " route 1b")
for t in TEST["plants"]:
    h = math.ceil(t["trays"] / t["shells"]) * 0.6 + 4
    same(t["h"], h, 1e-9, t["item"] + " height")
    same(t["guthrie"], t["shells"] * (guthrie_shell(t["d"], h, t["stainless"]) + tray_part(t["d"], h, t["stainless"])), 2e-3, t["item"] + " Guthrie")
for name, rows in (("real_tally", TEST["real"]), ("first_run_tally", TEST["first_run"]), ("unclear_tally", TEST["unclear"])):
    for route, v in TEST[name].items():
        e = [r[route + "_error"] for r in rows if r[route + "_error"] is not None]
        checks += 1
        if (sum(-.375 <= x <= 1.5 for x in e), len(e)) != (v["inside"], v["tested"]):
            errors.append(f"{name} {route}")
if errors:
    raise SystemExit("\n".join(errors))
print(f"column prices: {len(P)} prices, {len(BOOK['side_prices'])} side prices, {checks} checks, no difference")
