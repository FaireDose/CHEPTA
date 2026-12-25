"""Prices of process equipment in public contracts of Western Europe: how well they predict each other, their level against the
US, Ukrainian and Czech prices, and the built-up price with the local shop rate
(docs/decisions/2026-12-25-10-western-europe-prices.md, whose Part 1 states the rule and was committed before the first run).

- inside Western Europe: each price is calculated from the prices of the other buyers with predict() of price_test.py, unchanged;
  inside the target when calculated over real, less one, is between -37.5 % and +150 % (a shown 100 means 40 to 160);
- between countries: one common slope and one factor for each kind, over the sizes both have (within a factor of 2);
- built up: weight x plate price + hours x shop rate, as in exchanger_built_up.py, with the rate of the country (Eurostat).

Reads validation/data/cost/, writes western-europe-test.json there with --write, no network, standard library, about a second:
python3 validation/python/western_europe_prices.py [--rows] [--write]
"""
import json
import math
import statistics as st
import sys

import exchanger_built_up as xb
import price_test as pt
import tender_prices as tp

LOW, HIGH = 100 / 160 - 1, 100 / 40 - 1  # calculated over real, less one
FILE = pt.load("western-europe-prices.json")
WE = FILE["prices"]
LISTS = pt.load("western-europe-price-lists.json")["prices"]
RATES = pt.load("western-europe-shop-rates.json")
EUR = pt.INDEX["usd_per_eur"]["annual_mean"]
ERECTED_ANYWAY = {"heat stores", "boilers from 2 MW, gas", "boilers from 2 MW, wood", "steam turbines"}
EXPONENT = {"pumps, submersible or for wells": "pump", "pumps, dry": "pump", "pumps, by flow": "pump", "air compressors": "compressor", "blowers": "compressor",
            "boilers for hot water, below 2 MW": "package", "boilers from 2 MW, gas": "package", "boilers from 2 MW, wood": "package", "steam turbines": "package",
            "shell-and-tube exchangers": "exchanger", "plate exchangers": "exchanger", "mixers": "agitator"}  # all others 0.7, as vessels and tanks


def usd_2025(r):
    """One unit in dollars of 2025: euros moved with the EU index, then the mean rate of 2025. A contract of 2026 stays as it is; plastic has no index."""
    y = str(min(r["year"], 2025))
    move = 1 if r["index"] is None else pt.INDEX["series"][r["index"]]["annual_mean"]["2025"] / pt.INDEX["series"][r["index"]]["annual_mean"][y]
    return r["price_each"] * move * EUR["2025"]


def points(group, records=WE):
    out = []
    for r in records:
        size, unit = r["size_SI"]["value"], r["size_SI"]["unit"]
        if group == "pumps, by flow":
            if r["family"] != "pump":
                continue
            if unit != "m3/h":
                if r.get("size_2", {}).get("unit") != "m3/h":
                    continue
                size = r["size_2"]["value"]
        elif r["group"] != group:
            continue
        out.append({"id": r["id"], "size": size, "price": usd_2025(r), "epa": False, "group": r["tender"]["buyer_code"], "country": r["tender"]["country"], "erected": r["erected"]})
    return out


def groups():
    names = {r["group"] for r in WE if r["group"] and r["group"] != "flow only"}
    return sorted(names | {"pumps, by flow"})


def left_out(pts, exponent, by="group"):
    """Each price from the prices of the other buyers (or countries): predict() of price_test.py, unchanged. None: refused."""
    rows = []
    for p in pts:
        train = [q for q in pts if q[by] != p[by]]
        q = pt.predict(train, p["size"], pt.HARRIS[exponent]) if train else None
        rows.append({"id": p["id"], "size": p["size"], "price": p["price"], "error": q and q["price"] / p["price"] - 1})
    e = [r["error"] for r in rows if r["error"] is not None]
    out = {"prices": len(pts), "sources": len({p[by] for p in pts}), "calculated": len(e), "rows": rows}
    if e:
        out.update(inside=sum(LOW - 1e-9 <= x <= HIGH + 1e-9 for x in e), median_error=st.median(map(abs, e)), middle=st.median(e))
    return out


def verdict(r):
    if r["calculated"] < 5 or r["sources"] < 2:
        return "not testable"
    return "passes" if r["inside"] / r["calculated"] >= 0.8 else "fails"


def test(group):
    exponent, pts = EXPONENT.get(group, "vessel"), points(group)
    judged = pts if group in ERECTED_ANYWAY else [p for p in pts if not p["erected"]]
    out = {"group": group, "countries": sorted({p["country"] for p in pts}), "sizes": [min(p["size"] for p in pts), max(p["size"] for p in pts)],
           "judged": left_out(judged, exponent), "all": left_out(pts, exponent), "country_out": left_out(judged, exponent, "country"), "country_out_all": left_out(pts, exponent, "country")}
    out["verdict"] = verdict(out["judged"])
    c = out["country_out"]
    out["level"] = bool(out["verdict"] == "passes" and len({p["country"] for p in judged}) > 1 and c["calculated"] >= 5 and c["inside"] / c["calculated"] >= 0.8)
    return out


def ratio(a, b):
    """Common slope and the factor a over b with its own error, over the sizes both have (within a factor of 2)."""
    if min(len(a), len(b)) < 2:
        return None
    lo, hi = max(min(x for x, _ in g) for g in (a, b)) / 2, min(max(x for x, _ in g) for g in (a, b)) * 2
    a, b = ([p for p in g if lo <= p[0] <= hi] for g in (a, b))
    if min(len(a), len(b)) < 2 or len({x for x, _ in a + b}) < 3 or not any(len({x for x, _ in g}) > 1 for g in (a, b)):
        return None
    k = tp.slope([a, b])
    la, lb = (st.fmean(math.log(y) - k * math.log(x) for x, y in g) for g in (a, b))
    left = [math.log(y) - k * math.log(x) - m for g, m in ((a, la), (b, lb)) for x, y in g]
    s = math.sqrt(sum(e * e for e in left) / (len(left) - 3)) if len(left) > 3 else float("nan")
    return {"n": [len(a), len(b)], "sizes": [min(x for x, _ in a + b), max(x for x, _ in a + b)], "slope": k, "factor": math.exp(la - lb), "own_error": math.exp(s * math.sqrt(1 / len(a) + 1 / len(b)))}


def steel(r):
    return "plastic" not in r["material"]


def kind(family, unit, test=lambda r: True):
    return lambda r: r["family"] == family and r.get("size_SI", {}).get("unit") == unit and not r.get("size_doubt") and test(r)


OTHERS = {  # group: what is taken from the prices of main, and what is not alike
    "pumps, submersible or for wells": (kind("pump", "kW", lambda r: "submersible" in r["type"]), "Czechia: three by power"),
    "pumps, dry": (kind("pump", "kW", lambda r: "submersible" not in r["type"]), "nearly none by power"),
    "pumps, by flow": (kind("pump", "m3/h", lambda r: "feed" not in r["type"]), "heads and builds differ"),
    "tanks, stainless": (kind("storage tank", "m3", lambda r: "stainless" in r["material"] and not any(w in r["type"] for w in ("fermentation", "flash", "stirred"))), "US: large tanks, EPA with the installation taken out"),
    "tanks, steel or metal": (kind("storage tank", "m3", lambda r: "carbon" in r["material"] or r["material"].startswith("steel")), "Ukraine: mostly buried horizontal tanks"),
    "tanks, plastic and glass-fibre": (kind("storage tank", "m3", lambda r: "plastic" in r["material"]), "polyethylene and glass-fibre together"),
    "hot-water cylinders": (kind("pressure vessel", "m3", lambda r: "internals" not in r["type"] and "jacketed" not in r["type"]), "cylinders for 6 to 10 bar against process vessels and receivers"),
    "pressure vessels": (kind("pressure vessel", "m3", lambda r: "internals" not in r["type"] and "jacketed" not in r["type"]), "different duties"),
    "air compressors": (kind("compressor", "kW", lambda r: not any(w in r["type"] for w in ("piston", "hydrogen", "CO2", "explosion"))), "packaged machines"),
    "blowers": (kind("blower", "m3/h"), "different builds"),
    "shell-and-tube exchangers": (kind("shell-and-tube exchanger", "m2", lambda r: "high pressure" not in r["type"]), "duties differ"),
    "plate exchangers": (kind("plate exchanger", "m2", lambda r: "nickel" not in r["material"]), "brazed and framed together"),
}


def others(test, country):
    pool = [r for r in tp.TENDERS if r["tender"]["country"] == country] + ([r for r in tp.PRICES if r["currency"] == "USD"] if country == "US" else [])
    return [(tp.size(r), tp.usd_2025(r)) for r in pool if test(r)]


def levels():
    out = []
    for g in groups():
        pts = points(g)
        for c in sorted({p["country"] for p in pts}) + ["all"]:
            mine = [(p["size"], p["price"]) for p in pts if c in ("all", p["country"])]
            if g in OTHERS:
                for land in ("US", "UA", "CZ"):
                    q = ratio(mine, others(OTHERS[g][0], land))
                    if q:
                        out.append({"group": g, "country": c, "against": land, **q})
            if c != "all":
                q = ratio(mine, [(p["size"], p["price"]) for p in pts if p["country"] != c])
                if q:
                    out.append({"group": g, "country": c, "against": "the rest of Western Europe", **q})
    return out


# ---------------------------------------------------------------- built up

def shop_rate(country, year):
    """Euros per production hour: value added per hour of the trade C25.29 (Eurostat), made the quantity of the US rate with the two US shares used for Ukraine;
    before 2021 and after 2023 the nearest year, moved with the producer price index of the trade."""
    rates = {int(y): v for y, v in RATES["AV_HW_EUR"][country].items() if v}
    near = min(rates, key=lambda y: (abs(y - year), y))
    mean = pt.INDEX["series"]["C2529"]["annual_mean"]
    return rates[near] * mean[str(min(year, 2025))] / mean[str(min(near, 2025))] / xb.WORKERS / (1 - xb.SERVICES)


def built_up():
    """Vessels with a volume and a pressure, exchangers with an area; euros of the year of the contract against the real price."""
    rows = []
    for r in WE:
        bar = next((r[f]["bar"] for f in ("design_pressure", "service_pressure") if isinstance(r.get(f), dict)), None)
        y, land = r["year"], r["tender"]["country"]
        if r["family"] in ("pressure vessel", "hot-water cylinder") and bar and "cryogenic" not in r["type"]:
            v = pt.vessel(r["size_SI"]["value"], bar)
            a, b = xb.FIT["carbon"]
            price = v["kg"] * xb.per_kg("720852", y) / EUR[str(min(y, 2025))] + a * v["kg"] ** b * shop_rate(land, y)
            rows.append({"id": r["id"], "kg": v["kg"], "rate_EUR": shop_rate(land, y), "calculated_EUR": price, "real_EUR": r["price_each"], "error": price / r["price_each"] - 1})
        elif r["family"] == "shell-and-tube exchanger" and r["size_SI"]["unit"] == "m2":
            q = xb.build(r["size_SI"]["value"], bar=bar or 10.0, shell="stainless" if r["material"].startswith("stainless") else "carbon",
                         rate=shop_rate(land, y), year=y, to_usd=1 / EUR[str(min(y, 2025))])
            price = q["price"] / EUR[str(min(y, 2025))]
            rows.append({"id": r["id"], "rate_EUR": shop_rate(land, y), "calculated_EUR": price, "real_EUR": r["price_each"], "error": price / r["price_each"] - 1})
    return rows


# ---------------------------------------------------------------- regional price lists

def lists():
    """The published reference prices of Italian regions beside the contracts: one slope, one factor. Contracts over list, both in dollars of 2025."""
    out = []
    for name in sorted({r["group"] for r in LISTS}):
        ref = [(r["size_SI"]["value"], usd_2025(r)) for r in LISTS if r["group"] == name]
        mine = [(p["size"], p["price"]) for p in points(name)]
        row = {"group": name, "list_prices": len(ref), "sizes": [min(ref)[0], max(ref)[0]], "contracts_over_list": ratio(mine, ref)}
        if name in OTHERS:
            for land in ("US", "UA", "CZ"):
                row["list_over_" + land] = ratio(ref, others(OTHERS[name][0], land))
        out.append(row)
    return out


def main():
    tests = [test(g) for g in groups()]
    out = {"_about": "Result of validation/python/western_europe_prices.py --write (decision 2026-12-25-10). Dollars of 2025 unless a field says EUR.", "tests": tests, "levels": levels(), "built_up": built_up(), "price_lists": lists()}
    print(f"{len(WE)} prices, {len({r['tender']['buyer_code'] for r in WE})} buyers, {len(LISTS)} list prices")
    for t in tests:
        j, a, c = t["judged"], t["all"], t["country_out"]
        show = lambda x: f"{x['inside']}/{x['calculated']}, {x['median_error']:.0%}" if x["calculated"] else "-"
        print(f"{t['group']} ({', '.join(t['countries'])}; {t['sizes'][0]:g} to {t['sizes'][1]:g}): {j['prices']} prices of {j['sources']} buyers, inside {show(j)}: {t['verdict']}; "
              f"all {a['prices']} of {a['sources']}: {show(a)}; country out {show(c)}, all {show(t['country_out_all'])}; level: {'yes' if t['level'] else 'no'}")
        if "--rows" in sys.argv:
            for r in sorted(a["rows"], key=lambda r: r["size"]):
                print(f"    {r['id']}: {r['size']:g}, {r['price']:,.0f} USD of 2025, " + ("refused" if r["error"] is None else f"{r['error']:+.0%}"))
    for r in out["levels"]:
        print(f"{r['group']}: {r['country']} over {r['against']}: {r['factor']:.2f} (x/ {r['own_error']:.2f}), {r['n'][0]} and {r['n'][1]} prices, {r['sizes'][0]:.3g} to {r['sizes'][1]:.3g}, slope {r['slope']:.2f}")
    for r in out["built_up"]:
        print(f"built up {r['id']}: {r['calculated_EUR']:,.0f} against {r['real_EUR']:,.0f} EUR, {r['error']:+.0%}, {r['rate_EUR']:.0f} EUR/h")
    for r in out["price_lists"]:
        print("list", r["group"], r["list_prices"], {k: (round(v["factor"], 2), round(v["own_error"], 2), v["n"]) for k, v in r.items() if isinstance(v, dict)})
    if "--write" in sys.argv:
        (pt.COST / "western-europe-test.json").write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()
