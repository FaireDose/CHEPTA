"""Three price rules for the large items of the five plants, and their test against quotes and engineering figures
(decision docs/decisions/2026-12-25-16-rough-estimates.md). Reads validation/data/cost/engineering-figures.json.
"Shown 100, real 40 to 160" is the aim: calculated / real between 0.625 and 2.5.
    python3 validation/python/engineering_figures.py
"""
import math

import exchanger_built_up as hx
import price_test as pt

DATA = pt.load("engineering-figures.json")
EXPONENT = 0.69            # compressor line of Processes 10 (2022) 1535, Table S17
SHELL = 1000.0             # largest exchanger shell, m2 (section 21 of COST_METHOD.md)
REACTOR_D, REACTOR_OD = 4.8, 0.0381      # the priced methanol reactor: 9,600 tubes of 38.1 mm in 4.8 m
LOW, HIGH = 1 / 1.6, 1 / 0.4


def geo(v):
    return math.exp(sum(map(math.log, v)) / len(v))


def now(usd, year, series):
    old = DATA["index_before_1996"].get(series, {}).get(str(year))
    return usd * (pt.INDEX["series"][series]["annual_mean"]["2025"] / old if old else pt.index_ratio(series, year))


def machines():
    """[(id, kW, [USD of 2025], counted)]. The three bids are one machine."""
    bids = [b["price_USD"] for b in pt.load("co2-compressor-bids.json")["bids"]]
    return [(f["id"], f["kW"], [now(p, f["year"], "WPU114") for p in (bids if f["id"] == "bids-co2" else [f["price_USD"]])], f["counted"]) for f in DATA["compressors"]["figures"]]


def compressor(kw, without=None):
    """One train with motor for process gas, USD of 2025: middle of the machines, each moved with the exponent."""
    return geo([geo(p) * (kw / k) ** EXPONENT for i, k, p, c in machines() if c and i != without])


def exchanger(area, tube_bar, shell_bar, tube):
    return hx.build(area, bar=tube_bar, shell_bar=max(shell_bar, 1), shell="carbon", tube=tube, shells=math.ceil(area / SHELL))["price"]


def bundle(tubes, od, wall, length, tube_bar, shell_bar, tube):
    return hx.build(tubes * math.pi * od * length, bar=tube_bar, shell_bar=shell_bar, tube=tube, od=od, tw=wall, tubes=tubes)["price"]


def reactor_ratios():
    """{source: [built-up / figure]}"""
    out = {}
    for f in DATA["tubular_reactors"]["figures"]:
        b = bundle(f["tubes"], f["tube_od_m"], f["tube_wall_m"], f["tube_length_m"], f["tube_bar"], f["shell_bar"], f["tube"])
        out.setdefault(f["source"], []).append(b / now(f["price_USD"], f["year"], "WPU1075"))
    return out


def reactors(tubes, od, wall, length, tube_bar, shell_bar):
    """All reactors together, in shells as wide as the priced one: (USD of 2025, number of shells)."""
    each = int(9600 * (REACTOR_OD / od) ** 2)
    level = geo([geo(v) for v in reactor_ratios().values()])
    return bundle(each, od, wall, length, tube_bar, shell_bar, "730431") / level * tubes / each, tubes / each


def test():
    rows = []
    for i, kw, prices, counted in machines():
        for p in prices:
            rows.append(("compressors, process gas" if counted else "compressors, not counted", i, kw, compressor(kw, without=i if counted else None) / p))
    r = reactor_ratios()
    for s, v in r.items():
        other = geo([geo(x) for t, x in r.items() if t != s])
        rows += [("tubular reactors", s, None, x / other) for x in v]
    for f in DATA["exchangers"]["figures"]:
        a = f.get("area_m2") or f["area_ft2"] * 0.09290304
        rows.append(("exchangers, " + f["group"], f["id"], a, exchanger(a, f["tube_bar"], f["shell_bar"], f["tube"]) / now(f["price_USD"], f["year"], "WPU1075")))
    return [{"group": g, "id": i, "size": z, "calculated_over_figure": c, "inside": LOW <= c <= HIGH} for g, i, z, c in rows]


def summary():
    out = {}
    for r in test():
        s = out.setdefault(r["group"], {"figures": 0, "inside": 0, "lowest": 9e9, "highest": 0})
        s["figures"] += 1
        s["inside"] += r["inside"]
        s["lowest"], s["highest"] = min(s["lowest"], r["calculated_over_figure"]), max(s["highest"], r["calculated_over_figure"])
    return out


if __name__ == "__main__":
    for r in test():
        print(f"{r['group']:28} {r['id']:22} {r['calculated_over_figure']:.2f} {'inside' if r['inside'] else 'OUTSIDE'}")
    for g, s in summary().items():
        print(g, s)
