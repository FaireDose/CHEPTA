"""Prices from customs records: real money for real weight (decision docs/decisions/2026-12-26-02-customs-and-comparison.md).

Motors: price = weight from a maker's catalogue x the middle price per kg of the shipments to the US of that class of power.
Heat exchangers: our calculated weight x the line through the shipments to the US; only a comparison, and one of two figures for vacuum condensers.
Reads validation/data/cost/customs-shipments.json, writes customs-test.json with --write. Standard library, about a second:
    python3 validation/python/customs_prices.py [--write]
Recomputed another way by validation/python/customs_prices_check.py.
"""
import json
import math
import statistics as st
import sys

import condensers_kettles as ck
import exchanger_built_up as hx
import price_test as pt
import vessels_by_weight as vw

DATA = pt.load("customs-shipments.json")
RATE = pt.INDEX["usd_per_eur"]["annual_mean"]
CLASSES = ((7.5, "85015220"), (37, "85015230"), (75, "85015290"), (375, "85015381"), (750, "85015394"), (math.inf, "85015399"))
MOTOR_KW = (3, 1700)          # the catalogue
FEW = 5                       # shipments of one to five motors: nearer to one order than a month's mixed trade
TRAY = 60                     # kg per m2 of a tray with its supports: our own choice
HEAVY = 2000                  # kg: the heat exchangers of the line are at least this heavy (below, the goods are small and dear)


def usd(eur, month):
    return eur * RATE[month[:4]]


def weight(kw):
    """kg, between two motors of the catalogue on a straight line of the logarithms."""
    pts = DATA["motor_weights"]["kW_kg"]
    if not pts[0][0] <= kw <= pts[-1][0]:
        raise ValueError(f"{kw} kW: outside the catalogue")
    for (a, x), (b, y) in zip(pts, pts[1:]):
        if a <= kw <= b:
            return x * (y / x) ** (math.log(kw / a) / math.log(b / a))


def shipments(code):
    """(country, kg of one motor, USD per kg). From 75 kW up only shipments of one to five motors, below the whole trade."""
    big = code in ("85015381", "85015394", "85015399")
    return [(c, w / n, usd(v, m) / w) for c, m, v, w, n in DATA["products"][code]["rows"] if not big or n <= FEW]


def like(code):
    """The shipments whose motors weigh what motors of this class weigh in the catalogue, half to twice."""
    top = [k for k, _ in CLASSES]
    i = [c for _, c in CLASSES].index(code)
    lo, hi = max(top[i - 1] if i else 0.75, MOTOR_KW[0]), min(top[i], MOTOR_KW[1])
    return [s for s in shipments(code) if weight(lo) / 2 <= s[1] <= weight(hi) * 2]


def per_kg(code, without=None):
    return st.median(v for c, _, v in like(code) if c != without)


def motor(kw):
    """USD of 2023 to 2025 at the EU border, for the US."""
    return weight(kw) * per_kg(next(c for top, c in CLASSES if kw <= top))


def exchanger_line(without=None):
    """USD per kg = a x (kg / 10,000)^n, least squares of the logarithms."""
    p = [(math.log(w / 1e4), math.log(usd(v, m) / w)) for c, m, v, w in DATA["products"]["84195080"]["rows"] if w >= HEAVY and c != without]
    mx, my = st.fmean(x for x, _ in p), st.fmean(y for _, y in p)
    n = sum((x - mx) * (y - my) for x, y in p) / sum((x - mx) ** 2 for x, _ in p)
    return math.exp(my - n * mx), n


def exchanger(kg):
    a, n = exchanger_line()
    return a * kg * (kg / 1e4) ** n


def vacuum_condenser(area, shell="carbon"):
    """Weight with the wall for vacuum (section 26), price by the customs line."""
    kg = ck.build(area, "condenser", shell=shell, vacuum=True)["weight_kg"]
    return kg, exchanger(kg)


def inside(ratio):
    return 0.625 <= ratio <= 2.5          # shown 100, real 40 to 160


def tally(ratios):
    return {"figures": len(ratios), "inside": sum(map(inside, ratios)), "middle_ratio": st.median(ratios), "least": min(ratios), "most": max(ratios)}


def beside():
    """Our prices of the heat exchangers and tray columns of the five plants per kg of our calculated weight, beside the customs: a comparison, no test."""
    rough = {(r["plant"], r["item"]): r for r in pt.load("rough-estimates.json")["items"]}
    rows = []
    for i in pt.load("five-plants-equipment.json")["items"]:
        r, d, stainless = rough.get((i["plant"], i["item"])), i.get("dimensions") or {}, "stainless" in i["material"]
        each = (r["rough_USD_2025"] if r else i["price_USD_2025"]) / (i["number"] + i["spare"])
        if i["kind"] in ("heat exchanger", "condenser", "reboiler"):
            n = math.ceil(i["size"] / (1000 if i["size"] > 400 or i["pressure_bar"] > 16 else 400))
            tube, shell = ("730431", "carbon") if i["material"] == "carbon steel" else ("730640", "stainless" if i["material"] == "stainless steel" else "carbon")
            kg = sum(hx.build(i["size"], bar=max(10, i["pressure_bar"]), shell=shell, tube=tube, shells=n)["kg"].values())
            customs = exchanger(kg) / kg
        elif i["kind"] == "tray column":
            n = d.get("shells", 1)
            kg = vw.weight(d=d["diameter_m"], length=d["height_m"], bar=max(i["pressure_bar"] - 1, 0), stainless=stainless)["kg"] + TRAY * d["trays"] / n * math.pi / 4 * d["diameter_m"] ** 2
            customs = next((c["USD_per_kg"][2] for c in DATA["summary"]["84194000"]["classes"] if c["t"][0] <= kg / 1000 < c["t"][1]), None)
        else:
            continue
        if kg >= HEAVY:
            rows.append({"plant": i["plant"], "item": i["item"], "kind": "tray column" if i["kind"] == "tray column" else "heat exchanger", "material": i["material"], "bar": i["pressure_bar"], "pieces": n, "kg_each": kg, "ours_USD_per_kg": each / n / kg, "customs_USD_per_kg": customs, "ratio": each / n / kg / customs})
    return rows


def result():
    out = {"motors": {}, "heat exchangers": {}}
    orders = [p for p in pt.load("compressor-crusher-prices.json")["prices"] if p["family"] == "electric motor"]
    rows = []
    for p in orders:
        kw, real = p["size_SI"]["value"], p["price_each"] * (pt.index_ratio("WPU114", p["year"]) if p["year"] <= 2025 else 1)
        rows.append({"id": p["id"], "kW": kw, "real_USD_2025": real, "calculated": motor(kw), "ratio": motor(kw) / real})
    out["motors"]["public purchase orders"] = {**tally([r["ratio"] for r in rows]), "rows": rows}
    for _, code in CLASSES:
        mine, ratios = like(code), []
        for c in sorted({s[0] for s in mine}):
            level = per_kg(code, without=c)
            ratios += [level / v for k, _, v in mine if k == c]
        out["motors"][code] = {"label": DATA["products"][code]["label"], "USD_per_kg": per_kg(code), "countries": len({s[0] for s in mine}), "shipments, own country left out": tally(ratios)}
    a, n = exchanger_line()
    line = lambda kg: exchanger(kg)
    rows = [{"id": r["id"], "group": "ordinary" if r["group"] == "US, ordinary" else "near 3,000 psig", "kg": r["tube_kg"] + r["body_kg"], "real_USD_2025": r["real"]}
            for r in pt.load("exchanger-built-up.json")["rows"] if r["group"].startswith("US")]
    cond = pt.load("condenser-test.json")
    rows += [{"id": r["id"], "group": {"large condensers, no vacuum": "ordinary"}.get(r["group"], r["group"]), "kg": r["weight_kg"], "real_USD_2025": r["real"]} for r in cond["rows"]]
    rows += [{"id": r["id"], "group": "ordinary", "kg": r["weight_kg"], "real_USD_2025": r["real"]} for r in cond["shown"] if r["id"] in ("mti78-condenser", "mti78-preheater")]
    for r in rows:
        r["calculated"] = line(r["kg"])
        r["ratio"] = r["calculated"] / r["real_USD_2025"]
    out["heat exchangers"] = {"USD_per_kg_at_10_t": a, "exponent": n, "lines": sum(x[3] >= HEAVY for x in DATA["products"]["84195080"]["rows"]), "rows": rows,
                              "tests": {g: tally([r["ratio"] for r in rows if r["group"] == g]) for g in dict.fromkeys(r["group"] for r in rows)}}
    out["motors of the five plants"] = {str(k): motor(k) for k in (62.7942, 602.386, 1186.83)}
    out["five plants beside the customs"] = beside()
    return {"_about": "Written by validation/python/customs_prices.py --write (decision 2026-12-26-02). ratio: calculated / real; inside: 0.625 to 2.5.", **out}


def main():
    o = pt.rounded(result())
    path = pt.COST / "customs-test.json"
    if "--write" in sys.argv:
        path.write_text(pt.dump(o) + "\n")
    elif json.loads(path.read_text()) != json.loads(json.dumps(o)):
        sys.exit("customs-test.json differs from the calculation: run customs_prices.py --write")
    show = lambda t: f"{t['inside']} of {t['figures']}, calculated / real {t['least']:.2f} to {t['most']:.2f}, middle {t['middle_ratio']:.2f}"
    for k, v in o["motors"].items():
        print(k, show(v) if "figures" in v else f"{v['label']}: {v['USD_per_kg']:.1f} $/kg, {v['countries']} countries, " + show(v["shipments, own country left out"]))
    h = o["heat exchangers"]
    print(f"heat exchangers: {h['USD_per_kg_at_10_t']:.1f} $/kg at 10 t, exponent {h['exponent']:.3f}, {h['lines']} lines", *(f"\n  {g}: {show(t)}" for g, t in h["tests"].items()))
    print(o["motors of the five plants"])
    for r in o["five plants beside the customs"]:
        print(f"  {r['plant'][:9]:10}{r['item'][:30]:31}{r['bar']:5.0f} bar {r['pieces']:3d} x {r['kg_each'] / 1000:6.1f} t  ours {r['ours_USD_per_kg']:5.1f}  customs {r['customs_USD_per_kg']:5.1f} $/kg  ratio {r['ratio']:.2f}  {r['material']}")


if __name__ == "__main__":
    main()
