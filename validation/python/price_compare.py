"""After the first run of the price test (proposal 0032, step C2): three things put beside it, none used for a verdict.

1. Like with like: every family that was "not good enough", split by what the item is, and tested again.
2. The 1998 program tables (DOE/NETL-2002/1169, kind E) beside every published price they cover, with and without the prices
   whose origin is not stated. Only comparison: the maintainer decided so on 2026-12-23.
3. A candidate for a decision: the shape of those tables, with the level corrected by the published prices, under the same
   two hold-outs as the accepted method and on the same prices.

Rules fixed before the comparison was computed: log-log interpolation, only inside the sizes of a table; a stainless item takes
the factor of the report's Table 7; a pressure that is not printed counts as 150 psig, the 15 psig value is shown too; vessels
are horizontal unless printed vertical; EPA's prices are divided by 1.36.

python3 validation/python/price_compare.py [--write]     (validation/data/cost/price-compare.json; about a second)
"""
import json
import math
import statistics as st
import sys

import price_test as t

TABLES = t.load("program-tables-1998.json")
TAB, ALLOY = TABLES["tables"], TABLES["alloy_factors"]
P = t.PRICES
FAM = {f[0]: f for f in t.FAMILIES}


# ---------------------------------------------------------------- 1. like with like

def kind_of(r):
    """What the item is, from the words of its record."""
    i, ty = r["id"], r["type"]
    f = r["family"]
    if f == "storage tank":
        if "floating" in ty:
            return "floating roof"
        if stainless(r):
            if "flash" in ty:
                return "flash tank"
            return "tall tank, 120 ft" if "tall" in ty else "plain tank, to 114 m3" if r["size_SI"]["value"] < 120 else "plain tank, 200 m3 and more"
        return "fixed roof or plain"
    if f == "pressure vessel":
        return "air receiver" if "air receiver" in ty else "process or storage vessel"
    if f == "pump" and not ty.startswith("centrifugal pump"):
        return "canned-motor recycle pump" if "canned" in ty else "plunger pump with motor" if "plunger" in ty else ty
    if f == "pump":
        head = r["design"].split(" ft head")[0]
        return "head above 200 ft" if head.isdigit() and int(head) > 200 else "head to 200 ft"
    if f == "agitator":
        return ("fermentor agitator" if "ferment" in ty or "bioreactor" in ty else "propeller, Wooley (1,800 rpm or side-mounted)" if r["source"] == "wooley-1999" else "tank agitator")
    if f == "compressor":
        if r["size"]["unit"] == "kg/h":
            return "complete system to 950 bar" if i.startswith("nrel14") else "diaphragm" if "diaphragm" in ty else "hydraulic" if "hydraulic" in ty else "reciprocating"
        return "centrifugal, air" if "centrifugal" in ty else "reciprocating, CO2, with coolers" if "CO2" in ty else "air compressor, type not printed"
    if f == "shell-and-tube exchanger":
        if "high pressure" in ty:
            return "hot-oil heater, one side at pressure" if "hot-oil" in ty else "type not printed (PNNL)" if i.startswith("hypowers") else "both sides at pressure"
        return "condenser, carbon steel shell" if "condenser" in ty else ty
    return ty


def stainless(r):
    return "stainless" in r["material"]


def split():
    out = {}
    for name, f in FAM.items():
        points = f[3]
        if t.holdout(points, t.HARRIS[f[2]])["verdict"] != "not good enough":
            continue
        kinds = {}
        for p in points:
            kinds.setdefault(kind_of(P[p["id"]]), []).append(p)
        whole = t.holdout(points, t.HARRIS[f[2]])
        row = {"before": short(whole), "kinds": {}}
        for k, pts in kinds.items():
            h = t.holdout(pts, t.HARRIS[f[2]])
            row["kinds"][k] = {"ids": [p["id"] for p in pts], **short(h)}
        after = [r for k, pts in kinds.items() for r in t.holdout(pts, t.HARRIS[f[2]])["source_out_rows"]]
        row["after_source_out"] = t.summary(after)
        # the same held-out prices before and after, so that the change is only the change of evidence
        old = {r["id"]: r for r in whole["source_out_rows"] if r["error"] is not None}
        both = [(old[r["id"]], r) for r in after if r["error"] is not None and r["id"] in old]
        row["same_prices"] = {"n": len(both), "median_abs_ln_before": median_ln([a for a, _ in both]), "median_abs_ln_after": median_ln([b for _, b in both])}
        out[name] = row
    return out


def median_ln(rows):
    return st.median(abs(math.log1p(r["error"])) for r in rows) if rows else None


def short(h):
    a, b = h["one_out"], h["source_out"]
    keep = ("n", "refused", "inside", "median_abs_error", "median_error", "needed_factor")
    testable = "a whole source out" if h["source_testable"] else "one price out only" if h["one_testable"] and a["n"] else "not testable"
    passes = None if testable == "not testable" else (b if h["source_testable"] else a)["share_inside"] >= 0.8
    return {"prices": h["prices"], "sources": h["sources"], "testable": testable, "passes": passes,
            "one_out": {k: a[k] for k in keep if k in a}, "source_out": {k: b[k] for k in keep if k in b}}


# ---------------------------------------------------------------- 2. the 1998 tables

def interp(points, x):
    pts = sorted(points)
    if not pts[0][0] <= x <= pts[-1][0]:
        return None
    for (a, pa), (b, pb) in zip(pts, pts[1:]):
        if a <= x <= b:
            return math.exp(math.log(pa) + (math.log(x / a) / math.log(b / a) if b > a else 0) * math.log(pb / pa))
    return pts[0][1]


def column(table, diameter, trays):
    by = {}
    for d, n, c in table:
        by.setdefault(d, []).append([n, c])
    line = [[d, interp(v, trays)] for d, v in by.items()]
    return None if any(c is None for _, c in line) else interp(line, diameter)


def alloy(r, group):
    if not stainless(r):
        return 1.0
    return ALLOY[group]["316" if "316" in r["material"] else "304"]


def table_price(r, psig=150):
    """1998 dollars, or None where no table covers the item. The second value says which table."""
    f, ty, i, s = r["family"], r["type"], r["id"], r["size"]["value"]
    if f == "storage tank":
        if "glass" in ty:
            return None, None
        roof = "floating" if "floating" in ty else "cone"
        base = interp(TAB["storage tank"][roof], s if r["size"]["unit"] == "gal" else s / 0.003785411784)
        return base and base * alloy(r, "other equipment"), f"storage tank, {roof} roof"
    if f == "pressure vessel":
        if r["size"]["unit"] != "gal" or r["design"] == "300 psig" or "clad" in r["material"] or "jacketed" in ty:
            return None, None
        shape = "vertical vessel" if "vertical" in ty else "horizontal vessel"
        base = interp(TAB[shape][str(psig)], s)
        return base and base * alloy(r, "other equipment"), shape
    if f == "tray column":
        t1 = TAB["valve tray column"]["15"]
        if i == "wooley99-d-501":
            return column(t1, 13.5, 32) * 2.80, "valve tray column"
        if i == "wooley99-d-502":  # 44 trays of 11.5 ft and 16 of 4 ft: the smallest diameter printed is 5 ft
            return (column(t1, 11.5, 44) + column(t1, 5, 16)) * 2.80, "valve tray column"
        return None, None
    if f == "shell-and-tube exchanger":
        if "high pressure" in ty:
            return None, None
        k = ALLOY["heat exchangers"]["carbon steel shell, 304 tubes" if "carbon steel shell" in r["material"] else "304 shell and tubes"]
        return interp(TAB["shell-and-tube exchanger"], s) * k, "shell-and-tube exchanger"
    if f == "pump" and ty.startswith("centrifugal pump") and "duplex" not in r["material"]:
        base = interp(TAB["centrifugal pump"], s)
        return base and base * alloy(r, "pumps, etc."), "centrifugal pump"
    if f == "agitator" and r["size"]["unit"] == "hp" and ty != "mounted mixer":
        base = interp(TAB["agitator"], s)
        return base and base * alloy(r, "other equipment"), "agitator"
    if f == "compressor" and r["size"]["unit"] == "hp":
        kind = "centrifugal compressor" if "centrifugal" in ty else "reciprocating compressor"
        v = r["service_pressure"]
        psia = v["value"] + (14.7 if v["unit"] == "psig" else 0)
        stage = min(TAB[kind], key=lambda k: abs(math.log(psia / float(k))))
        return interp([[h, c] for _, h, c in TAB[kind][stage]], s), f"{kind}, {stage} psia"
    if f == "blower" and r["size"]["unit"] == "cfm":
        if ty == "positive displacement blower":
            return interp(TAB["rotary blower"], s), "rotary blower"
        if ty == "mill air fan":
            return interp(TAB["centrifugal fan"], s), "centrifugal fan"
    return None, None


CLEAR = {"wooley99-a-300", "wooley99-a-301", "wooley99-a-305"}  # vendor quotes by the text, PDF page 35 (printed 27)


def origin(r):
    """What the source says: a quote, EPA's average of quotes, or nothing that rules out a program."""
    if r["source"] == "epa-wbs-2023":
        return "EPA"
    return "quote" if r["evidence"] == "quote" or r["id"] in CLEAR else "origin not proven"


GROUPS = [("exchangers, ordinary, shells known", lambda r: r["family"] == "shell-and-tube exchanger" and not r.get("size_doubt")),
          ("exchangers, shells unclear", lambda r: bool(r.get("size_doubt"))),
          ("tanks, carbon steel, floating roof", lambda r: "floating" in r["type"]),
          ("tanks, carbon steel, fixed roof", lambda r: r["family"] == "storage tank" and not stainless(r) and "floating" not in r["type"]),
          ("tanks, stainless", lambda r: r["family"] == "storage tank" and stainless(r) and "coil" not in r["type"]),
          ("tanks, stainless, with cooling coil", lambda r: r["family"] == "storage tank" and "coil" in r["type"]),
          ("vessels, carbon steel", lambda r: r["family"] == "pressure vessel" and not stainless(r) and "stainless internals" not in r["type"]),
          ("vessels, stainless", lambda r: r["family"] == "pressure vessel" and stainless(r)),
          ("tray columns, stainless", lambda r: r["family"] == "tray column"),
          ("pumps, carbon steel or water pump", lambda r: r["family"] == "pump" and not stainless(r)),
          ("pumps, stainless", lambda r: r["family"] == "pump" and stainless(r)),
          ("compressors", lambda r: r["family"] == "compressor"),
          ("blowers, positive displacement", lambda r: r["type"] == "positive displacement blower"),
          ("fans", lambda r: r["type"] == "mill air fan"),
          ("agitators, stainless", lambda r: r["family"] == "agitator" and stainless(r)),
          ("mixers, EPA impeller", lambda r: r["type"] == "impeller mixer")]


def covered():
    out, seen = [], set()
    for r in P.values():
        c, table = table_price(r)
        key = (r["source"], r["price_each"], r["year"], r["family"], r["material"])
        if c is None or r["id"] == "humbird17-1mmgal" or key in seen:
            continue
        group = next((g for g, test in GROUPS if test(r)), None)
        if group is None:
            continue
        seen.add(key)
        price = t.money(r)
        now = c * t.index_ratio(r["index"], 1998)
        low = table_price(r, 15)[0] * t.index_ratio(r["index"], 1998)
        out.append({"id": r["id"], "group": group, "table": table, "origin": origin(r), "source": t.GROUP[r["source"]], "size": r["size_SI"]["value"] if "size_SI" in r else None,
                    "printed": price, "table_now": now, "error": now / price - 1, "error_15_psig": low / price - 1 if table and "vessel" in table else None,
                    "epa": r["source"] == "epa-wbs-2023"})
    return out


def stats(rows):
    if not rows:
        return {"n": 0}
    ln = [math.log1p(r["error"]) for r in rows]
    return {"n": len(ln), "median_abs_error": st.median(abs(r["error"]) for r in rows), "ratio": math.exp(st.fmean(ln)), "scatter": st.stdev(ln) if len(ln) > 1 else None,
            "within_30": sum(abs(r["error"]) <= 0.30 for r in rows) / len(rows), "worst": [min(r["error"] for r in rows), max(r["error"] for r in rows)]}


def compare(rows):
    out = {}
    for g, _ in GROUPS:
        mine = [r for r in rows if r["group"] == g]
        if mine:
            out[g] = {"all": stats(mine), **{o: stats([r for r in mine if r["origin"] == o]) for o in ("quote", "origin not proven", "EPA")}, "contractors": stats([r for r in mine if not r["epa"]])}
    return out


# ---------------------------------------------------------------- 3. the candidate

def candidate(train, p):
    """Table shape, level = geometric mean of printed / table, range from the scatter of these ratios."""
    ln = [math.log(q["printed"] / q["table_now"]) for q in train]
    level = st.fmean(ln)
    price = p["table_now"] * math.exp(level)
    if len(ln) == 1:
        low, high = 0.60, 1.60
    else:
        half = t.T90[min(len(ln) - 1, 59)] * st.stdev(ln) * math.sqrt(1 + 1 / len(ln))
        share = abs(sum(q["epa"] for q in train) / len(train) - (1 if p["epa"] else 0))
        low = min(0.70, math.exp(-math.hypot(half, share * math.log(t.EPA["high"] / t.EPA["average"]))))
        high = max(1.30, math.exp(math.hypot(half, share * math.log(t.EPA["average"] / t.EPA["low"]))))
    ratio = p["printed"] / price
    return {"id": p["id"], "source": p["source"], "size": p["size"], "printed": p["printed"], "predicted": price, "error": price / p["printed"] - 1, "low": low, "high": high, "inside": low <= ratio <= high}


CANDIDATE = [("exchangers, ordinary, shells known", "exchanger"), ("tanks, carbon steel", "tank"), ("tanks, stainless", "tank"), ("vessels, carbon steel", "vessel"), ("vessels, stainless", "vessel"),
             ("tray columns, stainless", "vessel"), ("pumps, carbon steel or water pump", "pump"), ("pumps, stainless", "pump"), ("compressors", "compressor"),
             ("blowers, positive displacement", "compressor"), ("agitators, stainless", "agitator"), ("mixers, EPA impeller", "agitator")]


def candidates(rows):
    out = {}
    for name, kind in CANDIDATE:
        pts = [r for r in rows if r["group"].startswith(name) and "coil" not in r["group"]]
        for label, use in (("all", pts), ("without EPA", [r for r in pts if not r["epa"]])):
            if label == "without EPA" and (len(use) == len(pts) or len(use) < 2):
                continue
            plain = [{"id": r["id"], "size": r["size"], "price": r["printed"], "epa": r["epa"], "group": r["source"]} for r in use]
            groups = {r["source"] for r in use}
            one = [candidate([q for q in use if q is not p], p) for p in use] if len(use) > 1 else []
            src = [candidate([q for q in use if q["source"] != p["source"]], p) for p in use] if len(groups) > 1 else []
            h = t.holdout(plain, t.HARRIS[kind])
            e = [math.log(r["printed"] / r["table_now"]) for r in use]
            out[f"{name}, {label}"] = {"prices": len(use), "sources": {g: sum(r["source"] == g for r in use) for g in sorted(groups)}, "level": math.exp(st.fmean(e)), "scatter": st.stdev(e) if len(e) > 1 else None,
                                       "candidate": {"one_out": t.summary(one), "source_out": t.summary(src)}, "accepted_method_same_prices": {"one_out": h["one_out"], "source_out": h["source_out"]},
                                       "candidate_rows": {"one_out": one, "source_out": src}}
    return out


def run():
    rows = covered()
    return {"split": split(), "program_1998": {"rows": rows, "groups": compare(rows), "all": {k: stats([r for r in rows if test(r)]) for k, test in
            (("every price", lambda r: True), ("quotes", lambda r: r["origin"] == "quote"), ("origin not proven", lambda r: r["origin"] == "origin not proven"), ("EPA", lambda r: r["epa"]))}},
            "vessel_pressure": vessel_pressure(rows),
            "tray_column_d_502_as_60_trays_of_11_5_ft": column(TAB["valve tray column"]["15"], 11.5, 60) * 2.80 * t.index_ratio("WPU1072", 1998) / t.money(P["wooley99-d-502"]) - 1,
            "candidate": candidates(rows)}


def vessel_pressure(rows):
    """The same table at 15 and at 150 psig, for the vessels whose pressure class is not printed."""
    return {g: {"at_150_psig": stats(mine), "at_15_psig": stats([{**r, "error": r["error_15_psig"]} for r in mine])}
            for g, mine in (("EPA, carbon steel", [r for r in rows if r["group"] == "vessels, carbon steel" and r["epa"]]), ("EPA, stainless", [r for r in rows if r["group"] == "vessels, stainless"]))}


def f1(s):
    return "-" if not s or not s.get("n") else f"{s.get('inside', '')}/{s['n']} med {100 * s['median_abs_error']:.0f}%" + (f" x{s['needed_factor']:.2f} {100 * s['median_range'][0]:+.0f}/{100 * s['median_range'][1]:+.0f}" if "median_range" in s else "")


def report(o):
    for n, r in o["split"].items():
        print(f"{n}: before a {f1(r['before']['one_out'])} b {f1(r['before']['source_out'])} | after, b {f1(r['after_source_out'])} | same prices {r['same_prices']}")
        for k, h in r["kinds"].items():
            print(f"    {k}: {h['prices']} {h['sources']} {h['testable']} {h['passes']} a {f1(h['one_out'])} b {f1(h['source_out'])}")
    print()
    for r in o["program_1998"]["rows"]:
        if not r["epa"]:
            print(f"  {r['group'][:34]:34} {r['id']:22} {r['origin']:18} {r['printed']:12,.0f} {r['table_now']:12,.0f} {100 * r['error']:+.0f}%  15 psig {'' if r['error_15_psig'] is None else round(100 * r['error_15_psig'])}")

    def g1(s):
        return "-" if not s["n"] else f"n{s['n']} med {100 * s['median_abs_error']:.0f}% ratio {s['ratio']:.2f} s {s['scatter'] or 0:.2f} in30 {100 * s['within_30']:.0f}%"
    for g, d in o["program_1998"]["groups"].items():
        print(f"{g}: " + " | ".join(f"{k}: {g1(s)}" for k, s in d.items()))
    print({k: g1(s) for k, s in o["program_1998"]["all"].items()}, "\n")
    print({g: {k: g1(s) for k, s in d.items()} for g, d in o["vessel_pressure"].items()}, "D-502 as 60 trays of 11.5 ft", round(100 * o["tray_column_d_502_as_60_trays_of_11_5_ft"]))
    for n, c in o["candidate"].items():
        print(f"{n} {c['sources']} level {c['level']:.2f} s {c['scatter'] or 0:.2f}\n    candidate a {f1(c['candidate']['one_out'])} b {f1(c['candidate']['source_out'])}\n    accepted  a {f1(c['accepted_method_same_prices']['one_out'])} b {f1(c['accepted_method_same_prices']['source_out'])}")


if __name__ == "__main__":
    result = run()
    report(result)
    if "--write" in sys.argv:
        head = {"_about": "Beside the price test, after its first run: families split by what the item is, the 1998 program tables (kind E, comparison only), and a candidate method for a decision. Written by validation/python/price_compare.py --write. None of it is in a verdict. Errors are predicted or table / printed - 1; money is 2025 USD."}
        (t.COST / "price-compare.json").write_text(t.dump({**head, **t.rounded(result)}) + "\n")
