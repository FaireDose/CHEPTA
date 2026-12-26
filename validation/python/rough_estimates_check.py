"""Recomputes validation/data/cost/rough-estimates.json with the formulas written again (decisions 2026-12-25-16, 2026-12-26-01 and 2026-12-26-02). Imports nothing of the calculation.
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

# fired heaters: five sources, exponent 0.6, tubes of 316 or 347 stainless by the middle of two sources
HEAT = [(f["source"], f["tubes"], to2025(f["price_USD"], f["year"], "WPU114") / f["MW"] ** 0.6) for f in FIG["fired_heaters"]["figures"]]
by = lambda rows: product_root([product_root([v for s, v in rows if s == t]) for t in sorted({s for s, _ in rows})])
PLAIN, STAINLESS = (by([(s, v) for s, t, v in HEAT if t == k]) for k in ("plain", "stainless"))


def held_wall(D, ring):
    """Thinnest wall that holds three times the air pressure: 2.60 E (t/D)^2.5 / (L/D - 0.45 (t/D)^0.5), by small steps."""
    t = 1e-4
    while True:
        room = ring / D - 0.45 * (t / D) ** 0.5
        if room > 0 and 2.6 * 2e5 * (t / D) ** 2.5 / room >= 3 * 0.101325:
            return t
        t += 1e-6


def wide_column(D, H, trays):
    """Shell 101.9 D^1.066 H^0.802 and trays 4.7 D^1.55 H_t in feet; shell by the wall for vacuum; level of six wide columns, given here as figure / formula of the decision."""
    d, m = D / 0.3048, 1638.2 / 280 * to2025(1, 2018, "WPU1072")
    wall = (held_wall(D, 3) + 0.0015875) / (0.345 * D / 2 / (137.9 * 0.85 - 0.6 * 0.345) + 0.0015875)
    level = product_root([0.91, 1.38, 1.43, 0.85, math.sqrt(2.16 * 1.02)])
    return m * (101.9 * d ** 1.066 * (H / 0.3048) ** 0.802 * wall + 4.7 * d ** 1.55 * trays * 0.6 / 0.3048) * level


CUSTOMS = {k: next(v for kw, v in read("customs-test.json")["motors of the five plants"].items() if abs(float(kw) - i["size"]) < 0.01)
           for (_, k), i in LIST.items() if i["kind"] == "motor" and i["size"] < 5000}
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
        if i["size"] < 2000:       # the second figure: plain weight 20 to 30 kg per m2, 25 to 40 $ per kg
            checks += 1
            if not 500 < each[1] / i["size"] < 1200:
                wrong.append(f"{name}: {each[1]} by weight")
    if i["kind"] == "motor":
        same(each[0], CUSTOMS[i["item"]], name + ", customs")
    if r["group"] == "feed pumps":          # 178 kW in the water: the three nearest real pumps are 174, 218 and 130 kW
        checks += 1
        if not 34000 < each[0] < 170000:
            wrong.append(f"{name}: {each[0]} outside the nearest real pumps")
    if i["kind"] == "tubular reactor" and i["plant"] == "methanol":        # against the plain price per m2 of the priced reactors
        m2 = lambda g: to2025(g["price_USD"], g["year"], "WPU1075") / (g["tubes"] * math.pi * g["tube_od_m"] * g["tube_length_m"])
        plain = by([(g["source"], m2(g)) for g in FIG["tubular_reactors"]["figures"] if "-ss" not in g["id"]]) * 198000 * math.pi * 0.0415 * 12.5
        checks += 1
        if not 0.7 < r["rough_USD_2025"] / plain < 1.2:
            wrong.append(f"{name}: {r['rough_USD_2025']} against {plain} by the price per m2")
    if i["kind"] == "fired heater":
        same(each[0], (PLAIN if i["plant"] == "methanol" else STAINLESS) * i["size"] ** 0.6, name + ", five sources")
    if r["group"] == "wide vacuum columns":
        x = i["dimensions"]
        same(each[0], wide_column(x["diameter_m"], x["height_m"], x["trays"]), name + ", wide column", 5e-3)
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
    counted = sum(i["price_USD_2025"] for i in priced) + sum(r["rough_USD_2025"] for r in mine if r["accepted"])
    same(v["share_priced"], counted / total, p + ", priced share")
    same(v["share_priced_if_accepted"], (counted + sum(r["rough_USD_2025"] for r in mine if r["supported"] and not r["accepted"])) / total, p + ", priced share if accepted")
    if "usual_reactors" in v:
        u, drawn = v["usual_reactors"], sum(r["rough_USD_2025"] for r in mine if r["group"] == "tubular reactors")
        same(u["total_USD_2025"], total - drawn + u["reactors_USD_2025"], p + ", usual reactors")
        same(u["share_priced"], (counted - drawn + u["reactors_USD_2025"]) / u["total_USD_2025"], p + ", priced share, usual reactors")
        checks += 1
        lurgi = [to2025(g["price_USD"], g["year"], "WPU1075") * 3500 / 1488 for g in FIG["tubular_reactors"]["figures"] if g["id"] in ("doe91-methanol-cs", "bechtel90-methanol")]
        if not min(lurgi) < u["reactors_USD_2025"] < max(lurgi):
            wrong.append(f"{p}: usual reactors {u['reactors_USD_2025']} outside the two printed prices of that reactor {lurgi}")

if wrong:
    sys.exit("\n".join(wrong))
print(f"rough estimates: {checks} values recomputed, all agree")
