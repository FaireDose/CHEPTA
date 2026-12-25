"""Recomputes validation/data/cost/rough-estimates.json with the formulas written again (decision 2026-12-25-16). Imports nothing of the calculation.
    python3 validation/python/rough_estimates_check.py
"""
import json
import math
import pathlib
import sys

COST = pathlib.Path(__file__).resolve().parents[1] / "data" / "cost"
read = lambda f: json.loads((COST / f).read_text())
OUT, LIST = read("rough-estimates.json"), {(i["plant"], i["item"]): i for i in read("five-plants-equipment.json")["items"]}
wrong, checks = [], 0


def same(a, b, what, tol=2e-4):
    global checks
    checks += 1
    if abs(a - b) > tol * max(abs(b), 1e-9):
        wrong.append(f"{what}: {a} against {b}")


def product_root(x):
    return math.prod(x) ** (1 / len(x))


def kg(D, L, bar, stainless):
    """Section 9 of COST_METHOD.md."""
    P, S, c = bar / 10, 137.9, 0.0 if stainless else 0.0015875
    E = 0.85 if bar <= 50 else 1.0
    t = max(P * D / 2 / (S * E - 0.6 * P) + c, 0.006)
    u = max(P * D / (2 * S * E - 0.2 * P) + c, 0.006)
    return (math.pi * (D + t) * t * L + 2 * 1.084 * (D + u) ** 2 * u) * (8000 if stainless else 7850) * 1.15


def steel_price(w, stainless):
    return (1821 * w ** 0.5361 if w <= 36000 else 1033 * w ** 0.6478) / (1 if stainless else 2)


missing = {k for k, i in LIST.items() if i["state"] not in ("tested", "provisional")}
if {(r["plant"], r["item"]) for r in OUT["items"]} != missing:
    wrong.append("the items are not those without a price")
IX, FIG = read("indexes.json")["series"], read("engineering-figures.json")
OLD = FIG["index_before_1996"]
to2025 = lambda usd, year, k: usd * IX[k]["annual_mean"]["2025"] / (OLD.get(k, {}).get(str(year)) or IX[k]["annual_mean"][str(year)])
bids = [b["price_USD"] for b in read("co2-compressor-bids.json")["bids"]]
train = {f["id"]: (f["kW"], to2025(product_root(bids) if f["id"] == "bids-co2" else f["price_USD"], f["year"], "WPU114")) for f in FIG["compressors"]["figures"] if f["counted"]}
machine = lambda kw: product_root([p * (kw / k) ** 0.69 for k, p in train.values()])
CO2 = sum(i["size"] for i in LIST.values() if i["kind"] == "compressor" and "-CO2" in i["item"])
VACUUM = product_root([r["real_USD_m2"] for r in read("condenser-test.json")["rows"] if r["group"] == "vacuum condensers"])

for r in OUT["items"]:
    i, name = LIST[r["plant"], r["item"]], f"{r['plant']}, {r['item']}"
    each = [e["each_USD_2025"] for e in r["estimates"]]
    if r["range_USD_2025"] is None:
        if not (i["kind"] == "steam ejector" or i["kind"] == "motor" and i["size"] > 5000):
            wrong.append(f"{name}: no number and no reason")
        continue
    n = i["number"] + i["spare"]
    middle = product_root(each)
    same(r["rough_USD_2025"], n * middle, name)
    f = max(2.5, max(each) / middle, middle / min(each))
    good = r["supported"] or len(each) > 1 and max(each) <= 1.6 * middle and min(each) >= 0.4 * middle
    lo, hi = (0.4, 1.6) if good else (1 / f, f)
    same(r["range_USD_2025"][0], n * middle * lo, name + ", low", 5e-4)
    same(r["range_USD_2025"][1], n * middle * hi, name + ", high", 5e-4)
    if i["kind"] == "compressor" and i["size"] > 5000:
        same(each[0], machine(CO2) * i["size"] / CO2 if "-CO2" in i["item"] else machine(i["size"]), name + ", machines")
    if i["kind"] == "condenser" and i["state"] == "failed":
        same(each[0], i["size"] * VACUUM, name + ", per m2")
    if i["kind"] == "tubular reactor" and i["plant"] == "methanol":        # against the plain price per m2 of the priced reactors: longer tubes make it cheaper, by less than a half
        m2 = lambda g: to2025(g["price_USD"], g["year"], "WPU1075") / (g["tubes"] * math.pi * g["tube_od_m"] * g["tube_length_m"])
        plain = product_root([m2(g) for g in FIG["tubular_reactors"]["figures"] if "-ss" not in g["id"]]) * 198000 * math.pi * 0.0415 * 12.5
        checks += 1
        if not 0.6 < r["rough_USD_2025"] / plain < 1:
            wrong.append(f"{name}: {r['rough_USD_2025']} against {plain} by the price per m2")
    if i["kind"] == "drum" or i["item"] in ("R-101", "Hydration Reactor", "reactor"):
        d = i.get("dimensions") or {}
        D = d.get("diameter_m") or (i["size"] / (math.pi * (3 / 4 + 1 / 12))) ** (1 / 3)
        L = d.get("length_m") or d.get("height_m") or 3 * D
        ss = "stainless" in i["material"] or i["kind"] == "reactor"
        same(each[1], steel_price(kg(D, L, max(i["pressure_bar"] - 1, 0), ss), ss), name + ", by weight", 1e-3)

for p, v in OUT["plants"].items():
    priced = [i for (q, _), i in LIST.items() if q == p and i["state"] in ("tested", "provisional")]
    mine = [r for r in OUT["items"] if r["plant"] == p and r["range_USD_2025"]]
    total = sum(i["price_USD_2025"] for i in priced) + sum(r["rough_USD_2025"] for r in mine)
    same(v["total_USD_2025"], total, p)
    down, up = {}, {}
    for key, x, (lo, hi) in [("p" + i["kind"], i["price_USD_2025"], i["range_USD_2025"]) for i in priced] + [("r" + r["group"], r["rough_USD_2025"], r["range_USD_2025"]) for r in mine]:
        down[key], up[key] = down.get(key, 0) + x - lo, up.get(key, 0) + hi - x
    same(v["range_USD_2025"][0], total - math.hypot(*down.values()), p + ", low", 5e-4)
    same(v["range_USD_2025"][1], total + math.hypot(*up.values()), p + ", high", 5e-4)

if wrong:
    sys.exit("\n".join(wrong))
print(f"rough estimates: {checks} values recomputed, all agree")
