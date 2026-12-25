"""The price of a pressure vessel from its weight, against real prices (decision docs/decisions/2026-12-25-08-vessels-by-weight.md;
method and pass rule in its part 1, committed before the first run, adc109c).

Reads validation/data/cost/ (vessel-prices.json, tender-prices.json, prices.json, steel-and-tanks-index.json), writes vessels-by-weight.json there with --write.
Nothing is fitted to a Ukrainian or US price here. Deterministic, standard library, about a second:
python3 validation/python/vessels_by_weight.py [--write]
python3 validation/python/vessels_by_weight.py --file FILE --country PL     the frozen method on other contract prices in the format of tender-prices.json
Recomputed another way by validation/python/vessels_by_weight_check.py.

Sources of the equations: walls, UG-27 and Appendix 1-2 of ASME VIII-1 (price_test.py names the pages); hours and shop rates, exchanger_built_up.py and
shop-work.json; shop hours of vessels, Aswed 1975 (section 4.2) and Oak Ridge 2012 (Tables 3 and 4); the formula, published_formulas.py.
"""
import json
import math
import pathlib
import statistics as st
import sys

import exchanger_built_up as xb
import price_test as pt
import published_formulas as pf

SLOPE = 0.86  # Aswed's 41 vessels, 0.86 +- 0.03
LOW, HIGH = -0.375, 1.5
NEAREST, REACH = 3, 2.0
BOOK = pt.load("vessel-prices.json")
ONE_BUYER = {"39585756": "30019775", "00153100": "30019775"}  # companies of one group


# ---------------------------------------------------------------- weight

def weight(volume=None, d=None, length=None, wall_mm=None, bar=None, stainless=False, printed=None):
    """kg with nozzles and supports. Rule of part 1: printed, else section 9 of COST_METHOD.md with the printed shape and wall."""
    if printed:
        return {"kg": printed, "how": "printed", "d": d, "length": length, "wall_mm": wall_mm}
    bar = 10.0 if bar is None else bar
    if d is None:
        d = (volume / (3 * math.pi / 4 + math.pi / 12)) ** (1 / 3)
        length = 3 * d
    elif length is None:
        length = (volume - math.pi / 12 * d ** 3) / (math.pi / 4 * d * d)
    e, c = (0.85 if bar <= 50 else 1.0), (0 if stainless else pt.CORROSION)
    t = wall_mm / 1000 if wall_mm else max(pt.wall(bar / 10, d, pt.STRESS, e) + c, pt.MIN_WALL)
    u = max(pt.head_wall(bar / 10, d, pt.STRESS, e) + c, pt.MIN_WALL, t if wall_mm else 0)
    kg = (math.pi * (d + t) * t * length + 2 * pt.head_area(d + u) * u) * (pt.STAINLESS if stainless else pt.STEEL) * pt.NOZZLES
    return {"kg": kg, "how": "calculated", "d": d, "length": length, "wall_mm": 1000 * t}


def cylinder_volume(d, length):
    return math.pi / 4 * d * d * length + math.pi / 12 * d ** 3


# ---------------------------------------------------------------- the prices

def item(name, w, volume, bar, real, buyer, **more):
    return {"id": name, "kg": w["kg"], "weight": w["how"], "wall_mm": w["wall_mm"], "d": w["d"], "volume": volume, "bar": bar, "price": real, "source": buyer, **more}


def bar_of(r):
    for f in ("design_pressure", "service_pressure"):
        if isinstance(r.get(f), dict):
            return r[f]["bar"]
    return None


def contract(r, country, shape=None, kind=None, aside=False):
    """A record in the format of tender-prices.json. The price in dollars of 2025 (level) and of the day (built up)."""
    s, t = shape or {}, r["tender"]
    steel = pt.stainless(r)
    v = r["size_SI"]["value"] if r["size_SI"]["unit"] == "m3" else None
    p = bar_of(r)
    w = weight(v, s.get("inside_diameter_m"), s.get("cylinder_length_m"), s.get("wall_mm"), p, steel, s.get("weight_kg") or r.get("weight_kg"))
    day = t["price_each_USD"]
    y = min(r["year"], 2025)
    return item(r["id"], w, v or cylinder_volume(w["d"], w["length"]), p, day * pt.index_ratio("WPU1072", y), ONE_BUYER.get(t["buyer_code"], t["buyer_code"]),
                day=day, year=r["year"], rate_to_usd=t["rate_to_USD"], stainless=steel, country=country, aside=aside,
                kind=kind or ("air receiver" if "receiver" in r["type"] and "air" in r["type"] else "vessel"))


def ukraine():
    out, shapes = [], BOOK["known_shapes"]
    for r in pt.load("tender-prices.json")["prices"]:
        if r["id"] in shapes:
            out.append(contract(r, "UA", shapes[r["id"]], aside=r["size_SI"]["unit"] == "m"))
    for r in BOOK["ukraine"]:
        if not r["in_test"]:
            continue
        t = r["tender"]
        w = weight(r["volume_m3"], r["inside_diameter_m"], r["cylinder_length_m"], r["wall_mm"], r["pressure_bar"], False, r["weight_kg"])
        v = r["volume_m3"] or (cylinder_volume(w["d"], w["length"]) if w["length"] else None)
        out.append(item(r["id"], w, v, r["pressure_bar"], t["price_each_USD"] * pt.index_ratio("WPU1072", min(r["year"], 2025)), ONE_BUYER.get(t["buyer_code"], t["buyer_code"]),
                        day=t["price_each_USD"], year=r["year"], rate_to_usd=t["rate_to_USD"], stainless=False, country="UA", aside=True, kind="filter shell" if r["filter_shell"] else "vessel"))
    return out


def united_states():
    out = []
    for family in ("vessel, carbon steel, ordinary", "vessel, stainless, ordinary"):
        steel = "stainless" in family
        for p in next(f[3] for f in pt.FAMILIES if f[0] == family):
            r = pt.PRICES[p["id"]]
            v, bar = r["size_SI"]["value"], pt.PRINTED_PRESSURE.get(p["id"])
            d, length = (72 * pt.IN, 228 * pt.IN) if p["id"] == "humbird11-t-904" else (None, None)
            w = weight(v, d, length, None, bar, steel)
            out.append(item(p["id"], w, v, bar, p["price"], p["group"], day=p["price"], year=2025, rate_to_usd=1.0, stainless=steel, country="US", aside=False,
                            kind="air receiver" if p["id"] in pf.RECEIVERS else "vessel", epa=p["epa"]))
    return out


# ---------------------------------------------------------------- the routes

def by_weight(kg, like):
    """The three nearest in weight, moved with the fixed slope, geometric mean. None: refused."""
    if not like or not min(q["kg"] for q in like) / REACH <= kg <= max(q["kg"] for q in like) * REACH:
        return None
    near = sorted(like, key=lambda q: (abs(math.log(q["kg"] / kg)), q["id"]))[:NEAREST]
    return math.exp(st.fmean(math.log(q["price"]) + SLOPE * math.log(kg / q["kg"]) for q in near))


def by_volume(p, like):
    like = [{"id": q["id"], "size": q["volume"], "price": q["price"], "epa": False} for q in like if q["volume"]]
    q = pt.predict(like, p["volume"], pt.HARRIS["vessel"]) if like and p["volume"] else None
    return q and q["price"]


ASWED = weight(d=4.0, length=33.0, wall_mm=16)["kg"]
RECORDS = [(ASWED, sum(v for k, v in BOOK["shop_hours"][0]["hours"].items() if not k.startswith("engineering"))), (BOOK["shop_hours"][1]["weight_kg"], 1425)]
W0, H0 = (math.exp(st.fmean(math.log(r[i]) for r in RECORDS)) for i in (0, 1))


def rates(country, year, to_usd):
    """Dollars of the day per production hour, and the share of material in the trade's shipments."""
    if country == "UA":
        y = xb.WORK["trade_ua"]["years"][str(min(year, 2024))]
        return xb.rate_ua(year) / to_usd, 1 - y["value_added"] / y["output"]
    t = xb.WORK["tanks_us"]
    return xb.RATE_US, t["materials_total"] / t["shipments"]


def plate(p):
    thin, thick = ("721922", "721921") if p["stainless"] else ("720852", "720851")
    return p["kg"] * xb.per_kg(thin if (p["wall_mm"] or 8) <= 10 else thick, p["year"])


def built_up(p):
    if p["country"] not in ("UA", "US"):
        return {}
    rate, share = rates(p["country"], p["year"], p["rate_to_usd"])
    a, b = xb.FIT["stainless" if p["stainless"] else "carbon"]
    m = plate(p)
    return {"3a hours of section 10": m + a * p["kg"] ** b * rate, "3b share of material": m / share, "3c hours of shop records": m + H0 * (p["kg"] / W0) ** SLOPE * rate}


def formula(p):
    return pf.vessel(p["volume"], pf.SS if p["stainless"] else pf.CS, 10.0 if p["bar"] is None else p["bar"], p["d"]) if p["volume"] else None


def judge(points, pool, leave_source=True):
    """Every price against each route; its own buyer (or, for one source, only itself) is not in the level."""
    rows = []
    for p in points:
        like = [q for q in pool if q["id"] != p["id"] and q["stainless"] == p["stainless"] and q["country"] == p["country"] and (not leave_source or q["source"] != p["source"])]
        c = {"1 by volume": by_volume(p, like), "2 by weight": by_weight(p["kg"], like), "4 published formula": formula(p)}
        e = {k: (None if v is None else v / p["price"] - 1) for k, v in c.items()}
        e.update({k: v / p["day"] - 1 for k, v in built_up(p).items()})
        rows.append({**{k: p[k] for k in ("id", "kind", "source", "kg", "weight", "volume", "bar", "wall_mm", "price", "aside", "country", "stainless")}, "usd_per_kg": p["price"] / p["kg"], "error": dict(sorted(e.items()))})
    return rows


def inside(e):
    return LOW <= e <= HIGH


def tally(rows, route):
    e = [r["error"][route] for r in rows if r["error"].get(route) is not None]
    out = {"prices": len(e), "refused": len(rows) - len(e), "sources": len({r["source"] for r in rows if r["error"].get(route) is not None})}
    if e:
        out.update(inside=sum(map(inside, e)), median_abs_error=st.median(map(abs, e)), median_error=st.median(e), worst=[min(e), max(e)])
        out["passes"] = out["inside"] / out["prices"] >= 0.8 - 1e-12 if out["prices"] >= 5 and out["sources"] >= 2 else "too few"
    return out


def pressure_class(r):
    p = 10.0 if r["bar"] is None else r["bar"]
    return "to 10 bar" if p <= 10 else "10 to 25 bar" if p <= 25 else "above 25 bar"


def tables(rows):
    cut = {"all": rows}
    for k in sorted({r["kind"] for r in rows}):
        cut[k] = [r for r in rows if r["kind"] == k]
    for k in ("to 10 bar", "10 to 25 bar", "above 25 bar"):
        cut[k] = [r for r in rows if pressure_class(r) == k]
    return {k: {route: tally(v, route) for route in rows[0]["error"]} for k, v in cut.items() if v}


# ---------------------------------------------------------------- output

def show(title, t):
    print(title)
    for k, v in t.items():
        print(f"  {k}: " + "; ".join(f"{r} {x.get('inside', 0)}/{x['prices']}" + (f" med {x['median_abs_error']:.0%} ({x['median_error']:+.0%})" if x["prices"] else "") + (f" refused {x['refused']}" if x["refused"] else "") for r, x in v.items()))


def others(path, country):
    """The frozen method once on contract prices of another country."""
    prices = [r for r in json.loads(pathlib.Path(path).read_text())["prices"] if r["family"] in ("pressure vessel", "air receiver") and r["size_SI"]["unit"] == "m3" and "tender" in r
              and r["tender"]["country"] == country and pt.plain(r) and "bladder" not in r["type"] and r["size_SI"]["value"] >= 0.3]
    pts = [contract(r, country, r.get("shape")) for r in prices]
    if not pts:
        sys.exit("no vessel in this file")
    rows = judge(pts, pts)
    for r in rows:
        print(r["id"], f"{r['kg']:,.0f} kg", {k: v if v is None else round(v, 2) for k, v in r["error"].items()})
    show(f"{country}, a whole buyer out", tables(rows))


def main():
    if "--file" in sys.argv:
        return others(sys.argv[sys.argv.index("--file") + 1], sys.argv[sys.argv.index("--country") + 1])
    ua, us = ukraine(), united_states()
    known, new = [p for p in ua if not p["aside"]], [p for p in ua if p["aside"]]
    out = {"_about": "Vessel prices calculated by five routes against real prices (decision docs/decisions/2026-12-25-08-vessels-by-weight.md). Written by validation/python/vessels_by_weight.py --write. error: calculated over real, less one.",
           "slope": SLOPE, "shop_records": {"weights_kg": [r[0] for r in RECORDS], "hours": [r[1] for r in RECORDS], "W0": W0, "H0": H0}, "tests": {}}
    sets = {"Ukraine, kept aside (blind)": judge(new, known), "Ukraine, all": judge(ua, ua), "US, carbon steel": judge([p for p in us if not p["stainless"]], us),
            "US, stainless, one price out": judge([p for p in us if p["stainless"]], us, leave_source=False)}
    for k, rows in sets.items():
        out["tests"][k] = {"tables": tables(rows), "rows": rows}
        show(k, out["tests"][k]["tables"])
    if "--rows" in sys.argv:
        for r in sets["Ukraine, all"] + sets["US, carbon steel"] + sets["US, stainless, one price out"]:
            print(f"{r['id']:20s} {r['kind'][:8]:8s} {r['kg']:8,.0f} kg {r['weight'][:5]} {r['bar']} bar {r['usd_per_kg']:6.2f} $/kg", {k[:2]: v if v is None else round(v, 2) for k, v in r["error"].items()})
    if "--write" in sys.argv:
        (pt.COST / "vessels-by-weight.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
