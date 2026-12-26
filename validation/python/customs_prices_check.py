"""Recomputes validation/data/cost/customs-test.json with the rules written again (decision 2026-12-26-02). Imports nothing of the calculation.
    python3 validation/python/customs_prices_check.py
"""
import json
import math
import pathlib
import sys

COST = pathlib.Path(__file__).resolve().parents[1] / "data" / "cost"
read = lambda f: json.loads((COST / f).read_text())
OUT, DATA, IX = read("customs-test.json"), read("customs-shipments.json"), read("indexes.json")
RATE, CAT = IX["usd_per_eur"]["annual_mean"], DATA["motor_weights"]["kW_kg"]
wrong, checks = [], 0


def same(a, b, what, tol=2e-4):
    global checks
    checks += 1
    if abs(a - b) > tol * max(abs(b), 1e-9):
        wrong.append(f"{what}: {a} against {b}")


def middle(x):
    x = sorted(x)
    return (x[(len(x) - 1) // 2] + x[len(x) // 2]) / 2


def kg(kw):
    i = max(j for j in range(len(CAT) - 1) if CAT[j][0] <= kw)
    (a, x), (b, y) = CAT[i], CAT[i + 1]
    n = math.log(y / x) / math.log(b / a)
    return x * (kw / a) ** n


LIMITS = {"85015220": (3, 7.5), "85015230": (7.5, 37), "85015290": (37, 75), "85015381": (75, 375), "85015394": (375, 750), "85015399": (750, 1700)}
goods = {}
for code, (lo, hi) in LIMITS.items():
    goods[code] = []
    for land, month, eur, w, n in DATA["products"][code]["rows"]:
        if (lo < 75 or n < 6) and 0.5 * kg(lo) <= w / n <= 2 * kg(hi):
            goods[code].append((land, eur * RATE[month[:4]] / w))
level = {c: middle([v for _, v in g]) for c, g in goods.items()}
price = lambda kw: kg(kw) * level[next(c for c, (_, hi) in LIMITS.items() if kw <= hi)]
good = lambda r: 0.625 <= r <= 2.5

for c, g in goods.items():
    o = OUT["motors"][c]
    same(o["USD_per_kg"], level[c], c)
    ratios = [middle([v for l, v in g if l != land]) / x for land, x in g]
    t = o["shipments, own country left out"]
    same(t["figures"], len(g), c + ", shipments")
    same(t["inside"], sum(map(good, ratios)), c + ", inside")
    same(t["middle_ratio"], middle(ratios), c + ", middle")

index = IX["series"]["WPU114"]["annual_mean"]
orders = {p["id"]: p for p in read("compressor-crusher-prices.json")["prices"] if p["family"] == "electric motor"}
t = OUT["motors"]["public purchase orders"]
if {r["id"] for r in t["rows"]} != set(orders):
    wrong.append("not all purchase orders are in the test")
for r in t["rows"]:
    p = orders[r["id"]]
    real = p["price_each"] * index["2025"] / index.get(str(p["year"]), index["2025"])
    same(r["ratio"], price(p["size_SI"]["value"]) / real, r["id"])
same(t["inside"], sum(good(r["ratio"]) for r in t["rows"]), "orders inside")
for k, v in OUT["motors of the five plants"].items():
    same(v, price(float(k)), f"motor of {k} kW")

h = OUT["heat exchangers"]
line = [(math.log(w), math.log(eur * RATE[m[:4]] / w)) for _, m, eur, w in DATA["products"]["84195080"]["rows"] if w >= 2000]
N, X, Y = len(line), sum(x for x, _ in line), sum(y for _, y in line)
slope = (N * sum(x * y for x, y in line) - X * Y) / (N * sum(x * x for x, _ in line) - X * X)
base = math.exp((Y - slope * X) / N)
same(h["exponent"], slope, "exponent of the exchanger line", 1e-3)
same(h["USD_per_kg_at_10_t"], base * 1e4 ** slope, "exchanger line at 10 t")
for r in h["rows"]:
    same(r["calculated"], base * r["kg"] ** (1 + slope), r["id"], 5e-4)
for g, t in h["tests"].items():
    same(t["inside"], sum(good(r["calculated"] / r["real_USD_2025"]) for r in h["rows"] if r["group"] == g), g)

if wrong:
    sys.exit("\n".join(wrong))
print(f"customs prices: {checks} values recomputed, all agree")
