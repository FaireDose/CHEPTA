"""What each factor does to the price of a vessel (decision docs/decisions/2026-12-25-08-vessels-by-weight.md, parts 3 and 4). Added after the test; nothing here
changes a calculated price of vessels_by_weight.py.

Straight-line fits of logarithms by least squares (numpy). Writes validation/data/cost/vessels-factors.json with --write. About a second:
python3 validation/python/vessels_factors.py [--write]
"""
import json
import math
import statistics as st
import sys

import numpy as np

import price_test as pt
import vessels_by_weight as vw

BOOK = vw.BOOK
LN = math.log


def ols(y, cols, names):
    x = np.column_stack(cols)
    y = np.asarray(y, float)
    b, *_ = np.linalg.lstsq(x, y, rcond=None)
    e = y - x @ b
    s2 = e @ e / (len(y) - x.shape[1])
    se = np.sqrt(np.diag(s2 * np.linalg.inv(x.T @ x)))
    return {"n": len(y), "scatter": math.sqrt(s2), "R2": 1 - e @ e / ((y - y.mean()) @ (y - y.mean())), **{n: [float(b[i]), float(se[i])] for i, n in enumerate(names) if n}}


# ---------------------------------------------------------------- the 41 British vessels

def bare(r):
    t = r["wall_mm"] / 1000
    return (math.pi * (r["diameter_m"] + t) * t * r["length_m"] + 2 * pt.head_area(r["diameter_m"] + t) * t) * pt.STEEL


UK = BOOK["uk_1970_1973"]
EXTRA = st.median(r["weight_kg"] / bare(r) for r in UK if r["weight_kg"])  # printed weight over shell and ends


def uk_weight(r):
    return r["weight_kg"] or EXTRA * bare(r)


def uk_fit(rows, *features):
    groups = sorted({r["group"] for r in rows})
    cols = [[1.0 * (r["group"] == g) for r in rows] for g in groups] + [[LN(f(r)) for r in rows] for _, f in features]
    return ols([LN(r["cost_GBP"]) for r in rows], cols, [None] * len(groups) + [n for n, _ in features])


W, V = ("weight", uk_weight), ("volume", lambda r: r["capacity_m3"])
T, LD = ("wall", lambda r: r["wall_mm"]), ("length over diameter", lambda r: r["length_m"] / r["diameter_m"])
D, L = ("diameter", lambda r: r["diameter_m"]), ("length", lambda r: r["length_m"])


def uk_one_out(feature):
    e = []
    for r in UK:
        rest = [q for q in UK if q is not r]
        n = uk_fit(rest, feature)[feature[0]][0]
        level = st.fmean(LN(q["cost_GBP"]) - n * LN(feature[1](q)) for q in rest if q["group"] == r["group"])
        e.append(math.exp(level + n * LN(feature[1](r))) / r["cost_GBP"] - 1)
    return {"inside": sum(map(vw.inside, e)), "of": len(e), "median_abs_error": st.median(map(abs, e))}


def british():
    printed = [r for r in UK if r["weight_kg"]]
    out = {"weight_over_shell_and_ends": EXTRA, "all": {" + ".join(n for n, _ in f): uk_fit(UK, *f) for f in ([W], [V], [W, T], [W, LD], [D, L, T])},
           "printed weights only": uk_fit(printed, W), "each group": {g: uk_fit([r for r in UK if r["group"] == g], W) for g in ("1-19", "20-31", "32-41")},
           "one_out": {"weight": uk_one_out(W), "volume": uk_one_out(V)}}
    level = {g: math.exp(st.fmean(LN(r["cost_GBP"]) - vw.SLOPE * LN(uk_weight(r) / 10000) for r in UK if r["group"] == g)) for g in ("1-19", "20-31", "32-41")}
    out["GBP_for_10_t"] = level
    ix = pt.load("steel-and-tanks-index.json")  # the year of each vessel is not printed: 1972, the middle, for all
    to_2025 = ix["usd_per_gbp"]["annual_mean"]["1972"] * ix["series"]["WPU1072"]["2025"] / ix["series"]["WPU1072"]["1972"]
    out["USD_2025_for_1_t"] = {g: v * to_2025 * 0.1 ** vw.SLOPE for g, v in level.items()}
    return out


# ---------------------------------------------------------------- the maker's estimates of 1957

def fabricator():
    f = BOOK["fabricator_1957"]
    by = {(r["vessel"], r["material"]): r for r in f}
    clad = [by[v, "clad plate"] for v in "ABC"]
    solid = [by[v, "solid stainless"] for v in "ABC"]
    slope = {k: ols([LN(r["total_USD"]) for r in rows], [[1, 1, 1], [LN(r["net_short_tons"]) for r in rows]], [None, "weight"])["weight"][0] for k, rows in (("clad", clad), ("solid", solid))}
    ix = pt.load("steel-and-tanks-index.json")["series"]["WPU1072"]
    kg = 2000 * 0.45359237
    return {"solid_over_clad_price": [s["total_USD"] / c["total_USD"] for s, c in zip(solid, clad)], "solid_over_clad_per_kg": [s["total_USD"] / s["net_short_tons"] / c["total_USD"] * c["net_short_tons"] for s, c in zip(solid, clad)],
            "slope_with_weight": slope, "USD_2025_per_kg_clad": [r["total_USD"] / r["net_short_tons"] / kg * ix["2025"] / ix["1957"] for r in clad],
            "USD_2025_per_kg_solid": [r["total_USD"] / r["net_short_tons"] / kg * ix["2025"] / ix["1957"] for r in solid]}


# ---------------------------------------------------------------- the contracts

def level(p, w0=1000.0):
    return p["price"] * (w0 / p["kg"]) ** vw.SLOPE


def contracts():
    ua, us = vw.ukraine(), vw.united_states()
    y = [LN(p["price"]) for p in ua]
    one = [1.0] * len(ua)
    lw = [LN(p["kg"]) for p in ua]
    units = {r["id"]: r["units"] for r in BOOK["ukraine"]}
    units.update({r["id"]: r["units_in_price"] for r in pt.load("tender-prices.json")["prices"]})
    fits = {"weight": ols(y, [one, lw], [None, "weight"]),
            "volume": ols([LN(p["price"]) for p in ua if p["volume"]], [[1.0 for p in ua if p["volume"]], [LN(p["volume"]) for p in ua if p["volume"]]], [None, "volume"]),
            "weight, pressure, year, units, filter": ols(y, [one, lw, [LN(p["bar"] or 10) for p in ua], [p["year"] - 2021 for p in ua], [LN(units[p["id"]]) for p in ua], [1.0 * (p["kind"] == "filter shell") for p in ua]],
                                                         [None, "weight", "pressure", "per year", "units", "filter shell"]),
            "volume, pressure": ols([LN(p["price"]) for p in ua if p["volume"]], [[1.0 for p in ua if p["volume"]], [LN(p["volume"]) for p in ua if p["volume"]], [LN(p["bar"] or 10) for p in ua if p["volume"]]], [None, "volume", "pressure"])}
    same = [p for p in ua if p["kind"] == "filter shell" and abs(p["d"] - 2) < 0.01]
    med = lambda rows: st.median(level(p) for p in rows)
    kinds = {"Ukraine, vessels": [p for p in ua if p["kind"] == "vessel"], "Ukraine, filter shells": [p for p in ua if p["kind"] == "filter shell"], "Ukraine, air receivers": [p for p in ua if p["kind"] == "air receiver"],
             "US, vessels, carbon steel": [p for p in us if not p["stainless"] and p["kind"] == "vessel"], "US, air receivers": [p for p in us if p["kind"] == "air receiver"], "US, vessels, stainless": [p for p in us if p["stainless"]]}
    pairs = {(p["id"].split("-")[-1]): p for p in us if p["id"].startswith("epa-vessel-ss")}
    plain = {(p["id"].split("-")[-1]): p for p in us if p["id"].startswith("epa-vessel-cs")}
    return {"fits": fits, "price_of_1_t_USD_2025": {k: {"n": len(v), "median": med(v), "lowest": min(map(level, v)), "highest": max(map(level, v))} for k, v in kinds.items()},
            "same_filter_2_m": {"contracts": len(same), "USD_2025": sorted(p["price"] for p in same)}, "EPA_stainless_over_carbon_same_volume": {k: pairs[k]["price"] / plain[k]["price"] for k in pairs}}


def sensitivity():
    """The Ukrainian test with one setting changed: for information, the frozen method keeps its own."""
    out, keep = {}, (vw.SLOPE, vw.NEAREST)
    for name, s, n in (("as frozen", 0.86, 3), ("slope 0.70", 0.70, 3), ("slope 1.00", 1.0, 3), ("five nearest", 0.86, 5), ("all prices", 0.86, 999)):
        vw.SLOPE, vw.NEAREST = s, n
        ua = vw.ukraine()
        t = [vw.tally(rows, "2 by weight") for rows in (vw.judge(ua, ua), vw.judge([p for p in ua if p["aside"]], [p for p in ua if not p["aside"]]))]
        out[name] = {k: [x["inside"], x["prices"], x["median_abs_error"]] for k, x in zip(("all", "kept aside"), t)}
    vw.SLOPE, vw.NEAREST = keep
    ua = vw.ukraine()
    out["buyers left in, one price out"] = {"all": [(t := vw.tally(vw.judge(ua, ua, leave_source=False), "2 by weight"))["inside"], t["prices"], t["median_abs_error"]],
                                            "by volume": [(t := vw.tally(vw.judge(ua, ua, leave_source=False), "1 by volume"))["inside"], t["prices"], t["median_abs_error"]]}
    return out


# ---------------------------------------------------------------- steel price; water vessels

def steel():
    ix = pt.load("steel-and-tanks-index.json")["series"]
    y = range(1948, 2026)
    g = {k: {a: LN(v[str(a)] / v[str(a - 1)]) for a in y} for k, v in ix.items()}
    yy = range(1949, 2026)
    lag = ols([g["WPU1072"][a] for a in yy], [[1.0] * len(yy), [g["WPU1017"][a] for a in yy], [g["WPU1017"][a - 1] for a in yy]], [None, "same year", "year after"])
    jump = {f"{a} to {b}": [ix[k][b] / ix[k][a] - 1 for k in ("WPU1017", "WPU1072")] for a, b in (("2020", "2021"), ("2020", "2022"), ("2020", "2025"))}
    return {"yearly changes 1949 to 2025": lag, "steel and tanks": jump}


def water():
    u = {r["id"]: r for r in BOOK["us_water_systems_2022"]}
    s = {r["what"]: r for r in BOOK["us_water_steps"]}
    r = lambda k: next(v for n, v in s.items() if n.startswith(k))
    each = r("thirty")["USD"] / 30
    d, length = 12 * pt.FT, (16 - 6) * pt.FT
    w = {p: vw.weight(d=d, length=length, bar=p * 0.0689475729)["kg"] for p in (125, 150)}
    now = pt.index_ratio("WPU1072", 2022)
    pool = [p for p in vw.united_states() if not p["stainless"]]
    one = {"kg": w[150], "wall_mm": 13, "stainless": False, "year": 2025, "country": "US", "rate_to_usd": 1.0}
    return {"150_over_125_psi": u["ocwd22-system-150hf"]["price_USD"] / u["ocwd22-system-125hf"]["price_USD"], "weight_ratio": w[150] / w[125], "150_psi_2020": 1 + r("four")["USD"] / 4 / each, "one_size_larger_2021": 1 + r("five")["USD"] / 5 / each,
            "steel_rise_per_vessel_USD": r("steel")["USD"] / 28, "share_of_price": r("steel")["USD"] / 14 / each, "weight_one_vessel_kg": w, "half_a_system_USD_2025": u["ocwd22-system-150"]["price_USD"] / 2 * now,
            "calculated_one_vessel": {"by weight": vw.by_weight(w[150], pool), **vw.built_up(one)}}


def example(volume=10.0):
    out = {}
    ua, us = vw.ukraine(), vw.united_states()
    for bar in (10, 40):
        w = vw.weight(volume, bar=bar)
        p = {"kg": w["kg"], "wall_mm": w["wall_mm"], "stainless": False, "year": 2025, "country": "US", "rate_to_usd": 1.0}
        near = sorted(ua, key=lambda q: (abs(LN(q["kg"] / w["kg"])), q["id"]))[:3]
        out[bar] = {**w, "Ukraine_by_weight": vw.by_weight(w["kg"], ua), "nearest": [[q["id"], q["kg"], q["price"]] for q in near], "Ukraine_by_volume": vw.by_volume({"volume": volume}, ua),
                    "US_hours_of_section_10": vw.built_up(p)["3a hours of section 10"], "plate_USD": vw.plate(p), "hours": vw.xb.FIT["carbon"][0] * w["kg"] ** vw.xb.FIT["carbon"][1], "US_by_weight": vw.by_weight(w["kg"], [q for q in us if not q["stainless"]])}
    return out


def main():
    out = {"_about": "What each factor does to the price of a vessel (decision docs/decisions/2026-12-25-08-vessels-by-weight.md). Written by validation/python/vessels_factors.py --write. Pairs are [value, standard error].",
           "british_1970_1973": british(), "fabricator_1957": fabricator(), "contracts": contracts(), "sensitivity": sensitivity(), "steel": steel(), "water_vessels_2020_2022": water(), "example_10_m3": example()}
    print(json.dumps(out, indent=1, ensure_ascii=False))
    if "--write" in sys.argv:
        (pt.COST / "vessels-factors.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
