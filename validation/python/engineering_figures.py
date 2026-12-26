"""Price rules for the large items of the five plants, and their test against quotes and engineering figures
(decisions docs/decisions/2026-12-25-16-rough-estimates.md and 2026-12-26-01-rough-items.md). Reads validation/data/cost/engineering-figures.json.
"Shown 100, real 40 to 160" is the aim: calculated / real between 0.625 and 2.5.
    python3 validation/python/engineering_figures.py
"""
import math

import column_prices as cp
import condensers_kettles as ck
import exchanger_built_up as hx
import price_test as pt
import published_formulas as pf

DATA = pt.load("engineering-figures.json")
EXPONENT = 0.69            # compressor line of Processes 10 (2022) 1535, Table S17
SHELL = 1000.0             # largest exchanger shell, m2 (section 21 of COST_METHOD.md)
REACTOR_D, REACTOR_OD = 4.8, 0.0381      # the priced methanol reactor: 9,600 tubes of 38.1 mm in 4.8 m
LOW, HIGH = 1 / 1.6, 1 / 0.4
HEATER_EXPONENT = 0.6      # the six-tenths rule, not fitted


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


def usual_reactors(t_day):
    """Methanol reactors as large as the priced Lurgi design, as many (also in part) as the production needs: USD of 2025."""
    f = next(f for f in DATA["tubular_reactors"]["figures"] if f["id"] == "doe91-methanol-cs")
    one = bundle(f["tubes"], f["tube_od_m"], f["tube_wall_m"], f["tube_length_m"], f["tube_bar"], f["shell_bar"], f["tube"])
    return one / geo([geo(v) for v in reactor_ratios().values()]) * t_day / DATA["tubular_reactors"]["industrial_load"]["methanol_t_day"]


def heaters(tubes):
    return [(f["source"], f["id"], f["MW"], now(f["price_USD"], f["year"], "WPU114")) for f in DATA["fired_heaters"]["figures"] if f["tubes"] == tubes]


def by_source(rows, without=None):
    """Middle of the sources, each source first by its own middle. rows: (source, value)."""
    groups = {}
    for s, v in rows:
        groups.setdefault(s, []).append(v)
    return geo([geo(v) for s, v in groups.items() if s != without])


def stainless_factor(without=None):
    return by_source([(s, p / heater(mw)) for s, _, mw, p in heaters("stainless")], without)


def heater(mw, stainless=False, without=None):
    """Fired heater, USD of 2025: middle of five sources, exponent 0.6; tubes of 316 or 347 stainless by the factor of two sources."""
    return by_source([(s, p / m ** HEATER_EXPONENT) for s, _, m, p in heaters("plain")], without) * mw ** HEATER_EXPONENT * (stainless_factor() if stainless else 1)


def wide_figures():
    """(source, id, diameter, figure / published formula) of the columns of 3.5 m and wider."""
    w = DATA["wide_columns"]["sources"]
    x = cp.results()["initial_price"]
    size = {r["id"]: r["diameter_m"] for f in ("prices",) for r in pt.load("column-prices.json")[f] if r.get("diameter_m")}
    return [(w[r["id"]], r["id"], size[r["id"]], r["figure"] / r["formula"]) for r in x["engineering_companies"] + x["makers"] if r["id"] in w]


def wide_factor(without=None):
    return by_source([(s, v) for s, _, _, v in wide_figures()], without)


def vacuum_factor(d):
    """Wall that holds a full vacuum with a ring every 3 m, over the wall for 50 psi; both with 1/16 in for corrosion."""
    v = DATA["wide_columns"]["vacuum"]
    p, c = v["formula_wall_bar"] / 10, 0.0015875
    return (ck.vacuum_wall(d, v["ring_distance_m"]) + c) / (p * d / 2 / (137.9 * 0.85 - 0.6 * p) + c)


def vacuum_column(d, h, trays_and_shell):
    """Wide tray column of carbon steel under vacuum, USD of 2025, from the published formula's price of shell and trays."""
    shell = pf.tray_column([(d, h, 0, 0.0)], "carbon steel", "carbon steel")[0]
    return (trays_and_shell + shell * (vacuum_factor(d) - 1)) * wide_factor()


def test():
    rows = []
    for i, kw, prices, counted in machines():
        for p in prices:
            rows.append(("compressors, process gas" if counted else "compressors, not counted", i, kw, compressor(kw, without=i if counted else None) / p))
    r = reactor_ratios()
    for s, v in r.items():
        other = geo([geo(x) for t, x in r.items() if t != s])
        rows += [("tubular reactors", s, None, x / other) for x in v]
    rows += [("fired heaters, plain tubes", i, mw, heater(mw, without=s) / p) for s, i, mw, p in heaters("plain")]
    rows += [("fired heaters, alloy tubes", i, mw, heater(mw) * stainless_factor(without=s) / p) for s, i, mw, p in heaters("stainless") + heaters("higher")]
    rows += [("wide columns", i, d, wide_factor(without=s) / v) for s, i, d, v in wide_figures()]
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
