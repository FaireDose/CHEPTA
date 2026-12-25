"""Prices for equipment that had no route: formulas of US Government documents and real prices, tested on real prices.

Rule, chosen formulas and what is kept aside: docs/decisions/2026-12-25-03-missing-equipment.md, part 1, committed before the first run.
Data: validation/data/cost/missing-equipment-prices.json and missing-equipment-formulas.json, with prices.json. Nothing is fitted.
Two routes. "formula": a printed formula, inside its limits. "real prices": steps 5 to 7 of docs/COST_METHOD.md, each price predicted from the other
sources only. Writes missing-equipment-test.json with --write; --rows prints every price.
Deterministic, standard library, about a second: python3 validation/python/missing_equipment.py [--write] [--rows]
Recomputed another way by validation/python/missing_equipment_check.py.
"""
import json
import math
import sys

import price_test as pt
import published_formulas as pf

DATA = pt.load("missing-equipment-prices.json")
NEW = {r["id"]: r for r in DATA["prices"]}
BOOK = pt.load("missing-equipment-formulas.json")
F = {f["id"]: f for f in BOOK["formulas"]}
OLD_INDEX = BOOK["index_extension"]["annual_mean"]  # WPU114 before 1996
KNOWN = {"aden02-s-102", "aden02-thickener", "aden02-m-804", "dutta15-k-202"}  # an error was estimated by hand before the rule was written
W114 = pt.INDEX["series"]["WPU114"]["annual_mean"]["2025"]


def money(r):
    """One unit in 2025 USD; a price of 2026 is not moved (no index value)."""
    old = OLD_INDEX.get(str(r["year"]))
    x = r["price_each"] * (W114 / old if old else pt.index_ratio(r["index"], min(r["year"], 2025)))
    return x / (pt.EPA["average"] if r["basis"] == "installed" else 1)


def power(name, x):
    f = F[name]
    return f.get("purchased_share", 1) * f["a"] * x ** f["b"] * W114 / f["index_value"]


def linear(name, x):
    f = F[name]
    return (f["a"] + f["b"] * x) * W114 / f["index_value"]


def refrigeration(tons, temperature=40):
    f = F["refrigeration-epa"]
    return math.exp(f["a"] + f["temperature_coefficient"] * temperature + f["b"] * math.log(tons)) * W114 / f["index_value"]


def conveyor(width_ft, length_ft):
    f = F["conveyor-usbm"]
    c, n = f["length_factor"]
    return power("conveyor-usbm", f["flow_by_width_ft"][f"{width_ft:g}"]) * c * length_ft ** n


def row(name, group, value, out=(), counted=True):
    r = NEW[name]
    return {"id": name, "group": group, "source": r["group"], "real": money(r), "predicted": value, "error": value / money(r) - 1 if value else None,
            "outside_limits": list(out), "known_before": name in KNOWN, "counted": counted and not out}


def limits(name, x):
    lo, hi = F[name]["range"]
    return [] if lo <= x <= hi else ["size"]


def formula_rows():
    rows = []
    of = lambda fam: [r for r in NEW.values() if r["family"] == fam]
    for r in of("refrigeration unit"):
        rows.append(row(r["id"], "refrigeration units, air-cooled", refrigeration(r["size"]["value"]), limits("refrigeration-epa", r["size"]["value"])))
    for r in of("belt conveyor"):
        w, n = r["belt_width_ft"], r["length_ft"]
        ok = f"{w:g}" in F["conveyor-usbm"]["flow_by_width_ft"] and n <= F["conveyor-usbm"]["length_range_ft"][1]
        rows.append(row(r["id"], "belt conveyors", conveyor(w, n) if ok else None, [] if ok else ["size"]))
    for name, fam, f in (("davis18-dr-salt", "dryers", "dryer-usbm"), ("mbi15-dryer", "dryers", "dryer-usbm"), ("davis18-cf-salt", "centrifuges", "centrifuge-usbm")):
        x = NEW[name]["size"]["value"]
        rows.append(row(name, fam, power(f, x), limits(f, x)))
    x = NEW["aden02-thickener"]["size_SI"]["value"] / 0.77
    rows.append(row("aden02-thickener", "thickeners", power("thickener-usbm", x), limits("thickener-usbm", x)))
    x = NEW["aden02-m-804"]["size"]["value"]
    rows.append(row("aden02-m-804", "bag filters, large", linear("bagfilter-epa-custom", x), limits("bagfilter-epa-custom", x)))
    for r in of("dust collector"):
        x = r["size"]["value"] / 7  # ft3/min per ft2, see part 1
        rows.append(row(r["id"], "dust collectors, complete", linear("bagfilter-epa-pulse", x), limits("bagfilter-epa-pulse", x), r.get("counted", True)))
    for r in of("compressor"):
        x = r["size_SI"]["value"] * pf.EFFICIENCY
        rows.append(row(r["id"], "compressors", pf.compressor(x), pf.limits("compressor", x)))
    for name in pt_family("compressor, air or CO2 (size: shaft power)"):
        kw = pt.PRICES[name]["size_SI"]["value"] * pf.EFFICIENCY
        real = pt.money(pt.PRICES[name])
        out = pf.limits("compressor", kw)
        rows.append({"id": name, "group": "compressors", "source": pt.GROUP[pt.PRICES[name]["source"]], "real": real, "predicted": pf.compressor(kw), "error": pf.compressor(kw) / real - 1,
                     "outside_limits": out, "known_before": True, "counted": not out})
    m3 = NEW["mbi15-reactor"]["size_SI"]["value"]
    rows.append(row("mbi15-reactor", "pressure vessels, stainless", pf.vessel(m3, pf.SS, 10.0, 5 * 0.3048), []))
    return rows


def pt_family(name):
    return next(f[3] for f in pt.FAMILIES if f[0] == name) and [p["id"] for p in next(f[3] for f in pt.FAMILIES if f[0] == name)]


DIRECT = {  # family: (records of prices.json with their group, exponent where the prices give none: Harris Table 5-1)
    "solid-fuel boiler": ({"humbird11-m-803": "Harris Group 2010"}, pt.HARRIS["package"]),
    "steam turbine-generator": ({}, pt.HARRIS["package"]),
    "belt filter press": ({f"epa-belt-press-{k}": "EPA" for k in ("1", "1p5", "2", "2p5", "3")}, pt.HARRIS["solids"]),
    "belt conveyor": ({}, pt.HARRIS["solids"]),
    "cooling tower": ({"humbird11-m-902": "Harris Group 2010"}, pt.HARRIS["package"]),
    "refrigeration unit": ({}, pt.HARRIS["package"]),
    "pressure filter": ({"humbird11-s-505": "Harris Group 2010"}, pt.HARRIS["solids"]),
}


def points(family):
    old, _ = DIRECT[family]
    pts = [{"id": r["id"], "size": r["size_SI"]["value"], "price": money(r), "group": r["group"], "epa": False} for r in NEW.values() if r["family"] == family]
    return pts + [{"id": n, "size": pt.PRICES[n]["size_SI"]["value"], "price": pt.money(pt.PRICES[n]), "group": g, "epa": g == "EPA"} for n, g in old.items()]


def direct_rows(family):
    pts, exponent = points(family), DIRECT[family][1]
    rows = []
    for p in pts:
        q = pt.judge(p, [o for o in pts if o["group"] != p["group"]], exponent)
        rows.append({"id": p["id"], "group": family, "source": p["group"], "size": p["size"], "real": p["price"], "predicted": q.get("predicted"), "error": q["error"],
                     "outside_limits": [] if q["error"] is not None else ["size"], "known_before": p["id"] in KNOWN, "counted": q["error"] is not None})
    return rows


def judge(rows):
    ok = [r for r in rows if r["counted"]]
    c = pf.count(ok)
    c["known_before"] = sum(r["known_before"] for r in ok)
    c["left_out"] = len(rows) - len(ok)
    c["verdict"] = "too few to judge" if c["prices"] < 5 else "does not pass" if c["inside_60"] / c["prices"] < 0.8 - 1e-12 else "passes" if c["sources"] >= 2 else "passes, one source"
    return c


# ---------------------------------------------------------------- added after the first run, in no verdict

def tally(errors):
    return {"prices": len(errors), "inside_60": sum(map(pf.inside, errors)), "within_30": sum(abs(e) <= 0.3 for e in errors), "median_abs_error": pt.st.median(map(abs, errors)), "median_error": pt.st.median(errors)}


def after_the_run(direct, rows):
    handbook = [r["error"] for r in rows if r["counted"] and r["group"] in ("belt conveyors", "dryers", "centrifuges", "thickeners")]
    boilers = points("solid-fuel boiler")  # EPA 2007, Table 5-4 (epa-biochp-2007, PDF page 49): budget estimates, no quotes, so a comparison only
    epa = {f"{lb:,} lb/h": pt.predict(boilers, lb * 0.45359237, DIRECT["solid-fuel boiler"][1])["price"] / (usd * pt.index_ratio("WPU114", 2007)) - 1 for lb, usd in ((260000, 19.79e6),)}
    six = points("refrigeration unit")
    singular = []
    for r in DATA["chillers_number_not_printed"]:
        q = pt.predict(six, r["tons"] * 3.516853, DIRECT["refrigeration unit"][1])
        if q:
            singular.append(q["price"] / (r["price"] * pt.index_ratio("WPU114", min(r["year"], 2025))) - 1)
    geared, big = pt.FORMULAS["ig-compressor"], NEW["dutta15-k-202"]
    kw = big["size_SI"]["value"] / 1000
    return {"Bureau of Mines formulas for single machines, all together": tally(handbook), "boiler route against EPA's budget estimate of 2007": epa,
            "chillers whose number of units is not printed, from the six counted ones": tally(singular),
            "10,000 hp centrifugal compressor by the formula for CO2 to 245-345 bar (decision 2026-12-24-02)": geared["a"] * kw ** geared["b"] * pt.index_ratio("WPU114", 2017) / money(big) - 1,
            "plants": {n: plants(n, direct) for n in pt.PLANTS}}


# plant line: the price of this file or of prices.json that is the source of the line's cost
SAME_QUOTE = {"davis-2013": {"M-803": ("solid-fuel boiler", "humbird11-m-803"), "M-811": ("steam turbine-generator", "davis15-m-811")},
              "wooley-1999": {"M-803": ("solid-fuel boiler", "aden02-boiler-752"), "M-811": ("steam turbine-generator", "aden02-m-811")}}


def plants(name, direct):
    """As plant() of published_formulas.py: a line that has a route is multiplied by predicted / real; the others stay the source's own."""
    us = pf.us_rows()
    old = pf.plant(name, us)["chosen formulas and stainless tanks"]
    accepted = [r for r in us if r["group"].startswith(("pumps, ", "feed pumps", "tanks, stainless", "exchangers, ordinary"))]
    new = []
    for line, (family, price) in SAME_QUOTE[name].items():
        e = next(r["error"] for r in direct[family] if r["id"] == price)
        prefix = {"davis-2013": "davis13-", "wooley-1999": "wooley99-"}[name]
        new.append({"id": prefix + line.lower(), "group": family, "error": e, "outside_limits": []})
    pick = lambda rows: pf.plant(name, rows)["chosen formulas and stainless tanks"]
    return {"before, all formulas of decision 2026-12-25-01": old, "routes that passed or are accepted as provisional": pick(accepted),
            "accepted routes with boilers and turbines": pick(accepted + new), "boilers and turbines alone": pick(new)}


def main():
    rows = formula_rows()
    formula = {g: judge([r for r in rows if r["group"] == g]) for g in dict.fromkeys(r["group"] for r in rows)}
    direct = {f: direct_rows(f) for f in DIRECT}
    out = {"_about": "How far the routes for the missing kinds are from the real prices; made by validation/python/missing_equipment.py. error = predicted / real - 1; inside: -37.5 to +150 %. 2025 USD, purchased. Rules: docs/decisions/2026-12-25-03-missing-equipment.md, part 1.",
           "formula": {"groups": formula, "rows": rows}, "real_prices": {"groups": {f: judge(r) for f, r in direct.items()}, "rows": [x for r in direct.values() for x in r]}}
    out["after_the_run"] = after_the_run(direct, rows)
    out = pf.rounded(out)
    for route in ("formula", "real_prices"):
        print("==", route)
        for g, c in out[route]["groups"].items():
            if c["prices"]:
                print(f"{g}: {c['inside_60']} of {c['prices']} inside, {c['within_30']} within 30 %, median {c['median_abs_error']:.0%}, ratio {c['ratio']:.2f}, sources {c['sources']}, left out {c['left_out']}: {c['verdict']}")
            else:
                print(f"{g}: none inside the limits, {c['left_out']} left out")
        if "--rows" in sys.argv:
            for r in out[route]["rows"]:
                print(f"  {r['group'][:26]:26} {r['id']:24} {r['source'][:22]:22} {r['real']:>12,.0f} {r['predicted'] or 0:>12,.0f} {'' if r['error'] is None else format(r['error'], '+.0%')} {'' if r['counted'] else 'not counted'}")
    print(json.dumps(out["after_the_run"], indent=1))
    if "--write" in sys.argv:
        (pt.COST / "missing-equipment-test.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
