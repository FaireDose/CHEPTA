"""Prices for compressors, crushers, conveyors, small gas boilers, filter presses and motors, tested on real prices.

Rule, chosen formulas and settings: docs/decisions/2026-12-25-04-compressors-crushers.md, part 1, committed before the first run. Nothing is fitted.
Data: validation/data/cost/compressor-crusher-prices.json and -formulas.json, ep-1110-1-8-2016-rows.json (list prices), with the older files.
Writes compressor-crusher-test.json with --write; --rows prints every price.
Deterministic, standard library, about a second: python3 validation/python/compressors_crushers.py [--write] [--rows]
Recomputed another way by validation/python/compressors_crushers_check.py.
"""
import json
import math
import re
import sys

import missing_equipment as me
import price_test as pt
import published_formulas as pf

DATA, BOOK, ARMY = (pt.load(n) for n in ("compressor-crusher-prices.json", "compressor-crusher-formulas.json", "ep-1110-1-8-2016-rows.json"))
NEW = {r["id"]: r for r in DATA["prices"]}
F = {f["id"]: f for f in BOOK["formulas"]}
ROWS = {r["id"]: r for r in ARMY["rows"]}
TENDER = pt.load("tender-prices.json")["prices"]
CFM = BOOK["cfm_per_hp"]
HP, LS = 0.745699872, 0.3048 ** 3 * 1000 / 60  # kW per hp; l/s per cfm
BOOK_NAME = "US Army equipment book (list prices)"
KNOWN = {"redtrail-c-201", "netl23-co2-recip", "dutta15-k-201", "dutta15-k-412", "dutta15-k-442"}  # their moved prices were estimated by hand before the rule


def money(r):
    """One unit in 2025 USD; a price of 2026 is not moved."""
    return r["price_each"] * pt.index_ratio(r["index"], min(r["year"], 2025))


def to_2025(f, x):
    if "index_value" in f:
        return x * me.W114 / f["index_value"]
    return x * pt.index_ratio(f["index"], f["year"]) * (pt.USD_PER_EUR if f["index"].startswith("C") else 1)


def efficiency(f, ls, d=0):
    a, b, c = f["efficiency"]
    e = a * math.log(ls) ** 2 + b * math.log(ls) + c
    return e + (1 - e) * d / 100


def screw(name, cfm, d=0):
    """Packaged lubricated screw compressor in the money of the formula: the same bracket in both documents (10 per l/s = 4.72 per cfm)."""
    f, q = F[name], cfm * LS
    per = (4.72 * cfm, 136.88 * cfm) if name.endswith("doe") else (10 * q, 290 * q)
    return f["a"] * ((per[0] + 2500) + (per[1] + 10000) * efficiency(f, q, d) ** 3)


def oilfree(name, cfm, kw):
    f = F[name]
    if name == "oilfree-fixed-doe":
        return f["a"] * screw("screw-fixed-doe", cfm) + f["b"]
    return math.exp(f["A"] + f["b1"] * math.log(f["efficiency_percent"]) ** f["b2"] + f["c1"] * math.log(100 * kw) ** f["c2"])


def value(name, x, kw=None):
    """A formula in 2025 USD."""
    f = F[name]
    if name.startswith("screw"):
        y = screw(name, x)
    elif name.startswith("oilfree"):
        y = oilfree(name, x, kw)
    elif name == "piston-doe":
        y = f["a"] * x ** f["b"]
    elif name.startswith("boiler"):
        y = f["markup"] * (f["a"] + f["b"] * x)
    else:
        y = f["share"] * f["a"] * x ** f["b"]
    return to_2025(f, y)


def limits(name, x):
    lo, hi = F[name]["range"]
    return [] if lo <= x <= hi else ["size"]


def row(r, group, predicted, out=(), counted=None, **more):
    ok = r.get("counted", True) if counted is None else counted
    return {"id": r["id"], "group": group, "source": r["group"], "real": money(r), "predicted": predicted, "error": predicted / money(r) - 1,
            "outside_limits": list(out), "known_before": r["id"] in KNOWN, "counted": ok and not out, **more}


def flow(r, kind="screw"):
    return r.get("flow_cfm") or r["size_SI"]["value"] / HP * CFM[kind]


# ---------------------------------------------------------------- the Army book: a list price less the book's own 7.5 %, without tax and freight

def list_price(r):
    return r["list_price_back_calculated_USD"] * 0.925 * pt.index_ratio("WPU114", 2013)


def belt(r):
    """Width and length in ft of a row that is one belt conveyor and nothing else."""
    m = re.search(r'(\d+)" ?(?:W(?:IDE)?),? ?X? ?(\d+)\'', r["description"])
    single = "CONVEYOR" in r["description"] and not re.search("HOPPER|SURGE|SCREEN DECK|CRUSHER,|CLASSIFY|SCREENS", r["description"])
    return (int(m[1]) / 12, int(m[2])) if m and single else None


def conveyor_rows():
    rows = [dict(r, group="belt conveyors") for r in me.formula_rows() if r["group"] == "belt conveyors"]
    f, seen = me.F["conveyor-usbm"], set()
    for r in ARMY["rows"]:
        size = belt(r)
        if not size:
            continue
        w, n = size
        ok = f"{w:g}" in f["flow_by_width_ft"] and n <= f["length_range_ft"][1]
        real, predicted = list_price(r), me.conveyor(w, n) if ok else None
        twin = (size, r["value_USD"]) in seen
        seen.add((size, r["value_USD"]))
        rows.append({"id": r["id"], "group": "belt conveyors", "source": BOOK_NAME, "size": [w, n], "real": real, "predicted": predicted, "error": predicted / real - 1 if ok else None,
                     "outside_limits": [] if ok else ["size"], "known_before": ok, "counted": ok and not twin})
    return rows


def crusher_rows():
    rows = []
    for n in ("S30TS009", "S30TS010", "S30TS011"):
        tph = int(re.search(r"([\d,]+) TPH", ROWS[n]["description"])[1].replace(",", ""))
        x = tph * 0.90718474 * 16
        real = list_price(ROWS[n])
        rows.append({"id": n, "group": "impact crushers", "source": BOOK_NAME, "size": x, "real": real, "predicted": value("impact-crusher-usbm", x), "error": value("impact-crusher-usbm", x) / real - 1,
                     "outside_limits": limits("impact-crusher-usbm", x), "known_before": False, "counted": not limits("impact-crusher-usbm", x)})
    return rows


# ---------------------------------------------------------------- route 1: printed formulas

def formula_rows(beside=False):
    rows = []
    for r in NEW.values():
        fam = r["family"]
        if fam == "screw compressor, lubricated":
            name = f"screw-{r['flow_control']}-{'vhk' if beside else 'doe'}"
            v = flow(r)
            rows.append(row(r, "screw compressors, lubricated", value(name, v), limits(name, v * LS if beside else v)))
        elif fam == "screw compressor, oil-free":
            name, kw = "oilfree-fixed-" + ("doe" if beside else "vhk"), r["size_SI"]["value"]
            rows.append(row(r, "screw compressors, oil-free", value(name, flow(r), kw), limits(name, flow(r) if beside else kw)))
        elif fam == "piston compressor" and not beside:
            v = flow(r, "piston")
            rows.append(row(r, "piston compressors, small", value("piston-doe", v), limits("piston-doe", v)))
        elif fam == "gas hot-water boiler" and not beside:
            name = "boiler-gas-condensing-doe" if r["condensing"] else "boiler-gas-doe"
            rows.append(row(r, "gas hot-water boilers", value(name, r["size"]["value"]), limits(name, r["size"]["value"])))
    return rows if beside else rows + conveyor_rows() + crusher_rows()


# ---------------------------------------------------------------- route 2: real prices of others

def old(name, group):
    return {"id": name, "size": pt.PRICES[name]["size_SI"]["value"], "price": pt.money(pt.PRICES[name]), "group": group}


def new(family, size=lambda r: r["size_SI"]["value"]):
    return [{"id": r["id"], "size": size(r), "price": money(r), "group": r["group"]} for r in NEW.values() if r["family"] == family and r["counted"]]


def missing(name):
    r = me.NEW[name]
    return {"id": name, "size": r["size_SI"]["value"], "price": me.money(r), "group": r["group"]}


def presses():
    pts = []
    for r in ARMY["rows"]:
        if r["id"].startswith(("H13DC", "H13EV")) and "STATIONARY" in r["description"]:
            pts.append({"id": r["id"], "size": int(re.search(r"(\d+) CF ", r["description"])[1]), "price": list_price(r), "group": f"{BOOK_NAME}, maker {r['id'][3:5]}"})
    return pts


def trailers():
    pts = []
    for r in ARMY["rows"]:
        m = re.search(r"([\d,]+) CFM, (\d+) PSI, TRAILER", r["description"])
        if m and int(m[2]) <= 150:
            pts.append({"id": r["id"], "size": int(m[1].replace(",", "")) * 0.3048 ** 3 * 60, "price": list_price(r), "group": BOOK_NAME, "only_predicts": True})
    return pts


def families():
    return {  # kind: (points, exponent where the prices give none)
        "plant air compressors, electric, 7 to 9 bar": (new("screw compressor, lubricated") + [old("humbird11-m-507", "Harris Group 2010"), old("humbird11-m-904", "Harris Group 2010")], pt.HARRIS["compressor"]),
        "reciprocating gas compressors": (new("reciprocating gas compressor") + [old("redtrail-c-201", "Red Trail 2017")] + [missing(n) for n in ("dutta15-k-201", "dutta15-k-412", "dutta15-k-442")], pt.HARRIS["compressor"]),
        "centrifugal compressors, air and gas": ([old("wooley99-m-401", "Wooley 1999"), missing("dutta15-k-202"), missing("davis15-recycle")], pt.HARRIS["compressor"]),
        "integrally geared CO2 compressors": (new("integrally geared CO2 compressor"), pt.HARRIS["compressor"]),
        "filter presses, plate type, stationary": (presses(), pt.HARRIS["solids"]),
        "electric motors, three-phase, 5 to 250 hp": (new("electric motor"), pt.HARRIS["package"]),
        "trailer-mounted diesel compressors, from the Army book": (new("trailer-mounted diesel compressor") + trailers(), pt.HARRIS["package"]),
    }


def direct_rows(family, pts, exponent):
    rows = []
    for p in pts:
        if p.get("only_predicts"):
            continue
        others = [dict(o, epa=False) for o in pts if o["group"] != p["group"] and (o.get("only_predicts") or not family.startswith("trailer"))]
        q = pt.judge(dict(p, epa=False), others, exponent)
        rows.append({"id": p["id"], "group": family, "source": p["group"], "size": p["size"], "real": p["price"], "predicted": q.get("predicted"), "error": q["error"],
                     "outside_limits": [] if q["error"] is not None else ["size"], "known_before": p["id"] in KNOWN, "counted": q["error"] is not None})
    return rows


# ---------------------------------------------------------------- shown, in no verdict

def shown():
    singular, air = [], families()["plant air compressors, electric, 7 to 9 bar"][0]
    direct = []
    for r in DATA["number_not_printed"]:
        kw = r["value"] * (HP if r["unit"] == "hp" else 1)
        real = r["price"] * pt.index_ratio("WPU114", min(r["year"], 2025))
        singular.append(value("screw-fixed-doe", r.get("flow_cfm") or kw / HP * CFM["screw"]) / real - 1)
        q = pt.predict([dict(p, epa=False) for p in air], kw, pt.HARRIS["compressor"])
        if q:
            direct.append(q["price"] / real - 1)
    ukraine, ukraine_vhk = [], []
    for r in TENDER:
        m = re.search(r"([\d.]+) m³/min", r["design"])
        if r["type"].startswith("screw compressor for air") and m:
            each = r["price_each"] / r["tender"]["rate_to_USD"] * pt.index_ratio("WPU114", min(r["year"], 2025))
            kind = "variable" if "variable" in r["design"] else "fixed"
            v = float(m[1]) / 0.3048 ** 3
            ukraine.append(value(f"screw-{kind}-doe", v) / each - 1)
            if not limits("screw-fixed-vhk", v * LS):
                ukraine_vhk.append(value(f"screw-{kind}-vhk", v) / each - 1)
    beside = formula_rows(True)
    names = dict.fromkeys(r["group"] for r in beside)
    return {"screw compressors, number of units not printed, chosen formula": me.tally(singular), "the same, by the real prices": me.tally(direct),
            "screw compressors, Ukrainian contracts, chosen formula": me.tally(ukraine), "the same, formula of the European study": me.tally(ukraine_vhk),
            "the other formula of the pair": {g: me.judge([r for r in beside if r["group"] == g]) for g in names},
            "plant air compressors of Humbird 2011 (type not printed), chosen formula": {n: value("screw-fixed-doe", v) / pt.money(pt.PRICES[n]) - 1 for n, v in (("humbird11-m-904", 400), ("humbird11-m-507", 4000))}}


# ---------------------------------------------------------------- added after the first run, in no verdict

def examples(fam):
    """Two compressors asked for by the maintainer, by the best route."""
    out = {}
    for name, family, kw in (("air, 100 kW", "plant air compressors, electric, 7 to 9 bar", 100), ("process gas, reciprocating, 1 MW", "reciprocating gas compressors", 1000), ("air, 1 MW", "plant air compressors, electric, 7 to 9 bar", 1000)):
        pts, exponent = fam[family]
        q = pt.predict([dict(p, epa=False) for p in pts], kw, exponent)
        out[name] = {k: q[k] for k in ("price", "slope", "near")}
    cfm = 100 / HP * CFM["screw"]
    out["air, 100 kW, by the DOE formula"] = {"cfm": cfm, "efficiency": efficiency(F["screw-fixed-doe"], cfm * LS), "price_2015": screw("screw-fixed-doe", cfm), "price": value("screw-fixed-doe", cfm)}
    return out


def after_the_run(fam):
    geared, real = pt.FORMULAS["ig-compressor"], NEW["netl23-co2-geared"]
    mw = real["size_SI"]["value"] / 1000
    impact = crusher_rows()
    return {"examples": examples(fam),
            "geared CO2 compressor of NETL (to 153 bar, with drying) by the formula for 245 to 345 bar without driver, outside its limits": geared["a"] * mw ** geared["b"] * pt.index_ratio("WPU114", 2017) / money(real) - 1,
            "boilers that are not condensing": me.tally([r["error"] for r in formula_rows() if r["group"] == "gas hot-water boilers" and r["counted"] and not NEW[r["id"]]["condensing"]]),
            "conveyors without the Army book": me.tally([r["error"] for r in conveyor_rows() if r["counted"] and r["source"] != BOOK_NAME]),
            "impact crushers, all three sizes": me.tally([r["error"] for r in impact])}


def main():
    rows = formula_rows()
    fam = families()
    direct = {f: direct_rows(f, *x) for f, x in fam.items()}
    out = {"_about": "How far the routes for compressors, crushers, conveyors, small boilers, filter presses and motors are from the real prices; made by validation/python/compressors_crushers.py. error = predicted / real - 1; inside: -37.5 to +150 %. 2025 USD, purchased. Rules: docs/decisions/2026-12-25-04-compressors-crushers.md, part 1.",
           "formula": {"groups": {g: me.judge([r for r in rows if r["group"] == g]) for g in dict.fromkeys(r["group"] for r in rows)}, "rows": rows},
           "real_prices": {"groups": {f: me.judge(r) for f, r in direct.items()}, "rows": [x for r in direct.values() for x in r]}, "shown": shown(), "after_the_run": after_the_run(fam)}
    out = pf.rounded(out)
    for route in ("formula", "real_prices"):
        print("==", route)
        for g, c in out[route]["groups"].items():
            if c["prices"]:
                print(f"{g}: {c['inside_60']} of {c['prices']} inside, {c['within_30']} within 30 %, median {c['median_abs_error']:.0%}, ratio {c['ratio']:.2f}, sources {c['sources']}, known {c['known_before']}, left out {c['left_out']}: {c['verdict']}")
            else:
                print(f"{g}: none to judge, {c['left_out']} left out")
        if "--rows" in sys.argv:
            for r in out[route]["rows"]:
                print(f"  {r['group'][:26]:26} {r['id']:18} {r['source'][:30]:30} {r['real']:>12,.0f} {r['predicted'] or 0:>12,.0f} {'' if r['error'] is None else format(r['error'], '+.0%')} {'' if r['counted'] else 'not counted'}")
    print(json.dumps({"shown": out["shown"], "after_the_run": out["after_the_run"]}, indent=1))
    if "--write" in sys.argv:
        (pt.COST / "compressor-crusher-test.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
