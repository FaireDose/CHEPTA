"""The built-up exchanger price on real prices of vacuum condensers, large condensers and kettles, and the two fired heater formulas on real heaters.

Rule: docs/decisions/2026-12-25-13-condensers-kettles-heaters.md, part 1, committed before the first run. exchanger_built_up.py stays frozen: this file adds only
the wall of a shell under vacuum and the wide shell of a kettle, both from open sources. No factor is fitted to a price.
Data: validation/data/cost/condenser-prices.json. Writes condenser-test.json with --write. Deterministic, standard library, about a second:
python3 validation/python/condensers_kettles.py [--write]
Recomputed another way by validation/python/condensers_kettles_check.py.

Sources: collapse of a shell under outside pressure, Windenburg and Trilling 1934 (US Experimental Model Basin, report 385), formula [10];
bundle of a kettle 40 to 60 % of the shell, NPTEL, Process Design of Heat Exchanger, PDF page 36; all else as in exchanger_built_up.py.
"""
import json
import math
import statistics as st
import sys

import exchanger_built_up as hx
import price_test as pt
import textbook_formulas as tb

DATA = pt.load("condenser-prices.json")
EARLY = DATA["index_before_1980"]
SHELL_OVER_BUNDLE = 2.0            # kettle: the bundle is 40 to 60 % of the shell, the middle is a half
ATM, SAFETY = 0.101325, 3.0        # MPa; the safety factor is our own choice
MODULUS = 200000.0                 # MPa, steel; our own round value
FLOOR_BAR, BIG_SHELL = 10.0, 1000.0  # as in five_plants.py
LOW, HIGH = hx.LOW, hx.HIGH


def vacuum_wall(d, length):
    """Wall of a cylinder that holds a full vacuum: formula [10], p = 2.60 E (t/D)^2.5 / (L/D - 0.45 (t/D)^0.5), solved by bisection."""
    lo, hi = 1e-5, 0.1
    for _ in range(80):
        x = (lo + hi) / 2
        room = length / d - 0.45 * math.sqrt(x)
        lo, hi = (lo, x) if room <= 0 or 2.60 * MODULUS * x ** 2.5 / room > SAFETY * ATM else (x, hi)
    return hi * d


def build(area, kind, shell="carbon", tube="730640", tube_bar=0.0, shell_bar=0.0, vacuum=False, shells=1, tubing=True, floor=FLOOR_BAR, extended=True, ratio=SHELL_OVER_BUNDLE, **known):
    """The frozen price, then the shell again: under vacuum, or twice as wide as the bundle with one rounded end. known: d, tubes, length, od, tw."""
    tb_, sb = max(tube_bar, floor), max(shell_bar, floor)
    q = hx.build(area, bar=tb_, shell_bar=sb, shell=shell, tube=tube, shells=shells, **known)
    one = {k: v / shells for k, v in q["parts"].items()}
    kg, d, length = dict(q["kg"]), q["shell_d"], q["length"]
    if extended and (vacuum or kind != "condenser"):
        rho, allowance = (pt.STEEL, pt.CORROSION) if shell == "carbon" else (pt.STAINLESS, 0)
        e = 0.85 if max(tb_, sb) <= 50 else 1.0
        thin, thick = ("720852", "720851") if shell == "carbon" else ("721922", "721921")

        def usd(w, t):
            return w * hx.per_kg(thin if t <= 0.010 else thick)
        ds = d * ratio if kind == "kettle" else d
        old = max(pt.wall(sb / 10, d, pt.STRESS, e) + allowance, pt.MIN_WALL)
        new = max(pt.wall(sb / 10, ds, pt.STRESS, e) + allowance, pt.MIN_WALL)
        if vacuum:
            new = max(new, vacuum_wall(ds, length if kind == "kettle" else 0.6 * d) + allowance)
        w = math.pi * (ds + new) * new * length * rho * pt.NOZZLES
        if kind == "kettle":
            w += pt.head_area(ds) * new * rho * pt.NOZZLES
        material = one["tube material"] + one["body material"] + usd(w, new) - usd(kg["shell"], old)
        one["body material"] = material - one["tube material"]
        one["bolts"] = material * hx.BOLTS / (1 - hx.BOLTS)
        body = q["body_kg"] + w - kg["shell"]
        a, b = hx.FIT[shell]
        one["body, with nozzles, inspection, test and papers"] = a * body ** b * hx.RATE_US
        seam = 0.0
        for t, run in ((new, length + math.pi * ds * (math.ceil(length / 3) + 1)), (max(pt.wall(tb_ / 10, d, pt.STRESS, e) + allowance, pt.MIN_WALL), 2 * (d + 2 * math.pi * d))):
            seam += run * hx.SEAM * t * t if t > 0.025 else 0
        one["seams of thick walls"] = seam * hx.RATE_US
        kg["shell"], q["shell_wall_mm"], q["kettle_d"] = w, 1000 * new, ds
        q["body_kg"] = body
    if not tubing:
        one["tube joints"] = one["cutting, inserting, handling, testing the tubes"] = 0.0
    return {**q, "kg": kg, "parts": {k: v * shells for k, v in one.items()}, "price": shells * sum(one.values()), "weight_kg": q["body_kg"] + q["tube_kg"]}


def early(year, second="WPU1075", bridge="WPU1072"):
    """A price of 1978 or 1979 to dollars of 2025: the exchanger index starts in June 1980."""
    half = "1980, June to December"
    now = pt.INDEX["series"][second]["annual_mean"]["2025"]
    if str(year) in EARLY[second]:
        return now / EARLY[second][str(year)]
    return EARLY[bridge][half] / EARLY[bridge][str(year)] * now / EARLY[second][half]


def money(r, second="WPU1075", printed=False):
    return (r.get("printed_price", r["price_each"]) if printed else r["price_each"]) * early(r["year"], second)


def calculated(r, **change):
    m = {**r["model"], **change}
    known = {}
    if "tube_od_m" in m:
        known = {"od": m["tube_od_m"], "tw": m["tube_wall_m"]}
    if m.pop("with_printed", False):
        p = r.get("printed", {})
        if "tubes" in p:
            known["tubes"] = p["tubes"]
        if "tube_length_ft" in p:
            known["length"] = p["tube_length_ft"] * hx.FT
    kind = m["kind"].replace("vacuum ", "")
    common = {"kind": kind, "shell": m["shell"], "tube": m["tube"], "vacuum": m.get("vacuum", "vacuum" in m["kind"]), "tubing": m["tubing_included"], **known,
              **{k: m[k] for k in ("floor", "extended", "ratio", "shells") if k in m}}
    area = r["size_SI"]["value"]
    pairs = m.get("pressures") or [[m["tube_bar"], m["shell_bar"]]]
    qs = [build(area, tube_bar=t, shell_bar=s, **common) for t, s in pairs]  # a price for two units with two pressures: the mean of both
    return {"price": st.fmean(q["price"] for q in qs), "weight_kg": st.fmean(q["weight_kg"] for q in qs), "shell_wall_mm": qs[0].get("shell_wall_mm"), "bundle_d": qs[0]["shell_d"], "kettle_d": qs[0].get("kettle_d"),
            "parts": {k: st.fmean(q["parts"][k] for q in qs) for k in qs[0]["parts"]}}


def rows(which="prices", second="WPU1075", printed=False, **change):
    out = []
    for r in DATA[which]:
        q, real = calculated(r, **change), money(r, second, printed)
        e = q["price"] / real - 1
        out.append({"id": r["id"], "group": "kettles" if r["family"] == "kettle" else "vacuum condensers" if "vacuum" in r["family"] else "large condensers, no vacuum" if r["family"] == "large condenser" else "other",
                    "source": r["source"], "m2": r["size_SI"]["value"], "real": real, "calculated": q["price"], "error": e, "inside": LOW <= e <= HIGH, "real_USD_m2": real / r["size_SI"]["value"],
                    "weight_kg": q["weight_kg"], "printed_weight_kg": r.get("weight_kg"), "shell_wall_mm": q["shell_wall_mm"], "bundle_d": q["bundle_d"], "kettle_d": q["kettle_d"], "parts": q["parts"]})
    return out


def verdict(rs):
    n, sources = len(rs), len({r["source"] for r in rs})
    inside = sum(r["inside"] for r in rs)
    e = [r["error"] for r in rs]
    word = "none" if not n else "passes" if n >= 5 and sources >= 2 and inside >= 0.8 * n else "does not pass" if n >= 5 and sources >= 2 else "provisional" if n >= 2 and inside >= 0.8 * n else "no verdict"
    return {"prices": n, "sources": sources, "inside_60": inside, "within_30": sum(abs(x) <= 0.3 for x in e), "median_error": st.median(e) if e else None, "median_abs_error": st.median(map(abs, e)) if e else None, "verdict": word}


def tallies(rs):
    groups = ("vacuum condensers", "large condensers, no vacuum", "kettles")
    return {"all": verdict(rs), **{g: verdict([r for r in rs if r["group"] == g]) for g in groups}, **{f"source {s}": verdict([r for r in rs if r["source"] == s]) for s in dict.fromkeys(r["source"] for r in rs)}}


VARIANTS = {"the frozen price without the two additions": {"extended": False}, "printed pressures, no 10 bar floor": {"floor": 0.0}, "printed number and length of tubes": {"with_printed": True},
            "kettle shell 1.67 times the bundle": {"ratio": 1 / 0.6}, "kettle shell 2.5 times the bundle": {"ratio": 1 / 0.4}, "machinery index WPU114 for all years": {"second": "WPU114"},
            "heat pump quotes as printed, with the contractor's overhead": {"printed": True}, "the tubing work counted for every maker": {"tubing_included": True}}


def split():
    """Large units priced as several shells of at most 1,000 m2, as five_plants.py does it."""
    return [{"id": r["id"], "error": calculated(r, shells=math.ceil(r["size_SI"]["value"] / BIG_SHELL))["price"] / money(r) - 1} for r in DATA["prices"] if r["size_SI"]["value"] > BIG_SHELL]


def heaters():
    out = []
    hot = pt.PRICES["harris13-a-h-401a"]
    quote = pt.FORMULAS["gas-heater"]
    lo, hi = quote["range"]
    for r in DATA["heaters"] + [hot]:
        mw = r["size_SI"]["value"]
        real = pt.money(r) if r is hot else r["price_each"] * (EARLY["WPU114"]["1981"] and pt.INDEX["series"]["WPU114"]["annual_mean"]["2025"] / EARLY["WPU114"]["1981"] if r["year"] == 1981 else pt.index_ratio("WPU114", r["year"]))
        book, few = tb.value("fired-heater", mw * 1000), quote["a"] * mw ** quote["b"] * pt.index_ratio("WPU114", quote["year"])
        out.append({"id": r["id"], "MW": mw, "real": real, "textbook": book, "textbook_error": book / real - 1, "quote_formula": few if lo <= mw <= hi else None, "quote_formula_error": few / real - 1 if lo <= mw <= hi else None,
                    "counted": r["id"] == "soleras81-furnace", "why": "a maker's price inside the printed limits of the textbook formula" if r["id"] == "soleras81-furnace" else r.get("why_not_counted", "a package with pumps and tank; the source does not say that it is a maker's price; known before")})
    return out


def comparison():
    """The formula a contractor made from makers' answers (kind B), on the areas of the vacuum condensers and on its own table."""
    f = DATA["vendor_formula"]
    now = pt.INDEX["series"]["WPU1075"]["annual_mean"]["2025"] / EARLY["WPU1075"]["1986"]
    out = []
    for lb_h, k in f["table_kUSD"].items():
        m2 = float(lb_h) * 1000 / 19000 * hx.FT ** 2   # about 1,000 Btu for each lb of steam: our own round value
        out.append({"m2": m2, "makers_USD_2025": 1000 * k * now, "calculated": build(m2, "condenser", tube="741121", vacuum=True)["price"]})
    return [{**r, "error": r["calculated"] / r["makers_USD_2025"] - 1} for r in out]


def estimates():
    out = []
    for e in DATA["estimates"]:
        m2 = e["area_ft2_total"] / e["units"] * hx.FT ** 2
        q = build(m2, "kettle", tube="730640" if "stainless" in e["what"] else "730431", tube_bar=17.0, shell_bar=17.0)["price"]
        real = e["price"] / e["units"] * pt.index_ratio("WPU1075", e["year"])
        out.append({"what": e["what"], "m2_each": m2, "program": real, "calculated": q, "ratio": q / real})
    return out


def plants(test):
    """Every condenser, kettle and fired heater of the five plants under vacuum, of kettle type or without a price: the price by this file and its state."""
    out = []
    for i in pt.load("five-plants-equipment.json")["items"]:
        text = i["route"] + " " + i.get("note", "")
        special = "vacuum" if "outside its test: vacuum" in text else "kettle" if "kettle" in text and "not a kettle" not in text else None
        if i["kind"] == "fired heater":
            out.append({"plant": i["plant"], "item": i["item"], "kind": i["kind"], "size": i["size"], "unit": i["unit"], "bar": i["pressure_bar"], "before": i["price_each_USD_2025"], "price": None, "state": "without a price", "share": i["share"]})
        if i["kind"] not in ("condenser", "reboiler") or not special or i["size"] < 6:
            continue
        n = math.ceil(i["size"] / BIG_SHELL)
        q = build(i["size"], "kettle" if special == "kettle" else "condenser", tube="730431" if i["material"] == "carbon steel" else "730640", tube_bar=i["pressure_bar"], shell_bar=i["pressure_bar"],
                  vacuum=i["pressure_bar"] < 1.0, shells=n)
        g = test["kettles" if special == "kettle" else "vacuum condensers"]
        good = g["prices"] >= 2 and g["inside_60"] >= 0.8 * g["prices"]
        state = "tested" if test["all"]["verdict"] == "passes" and good else "provisional" if good else "without a price"
        out.append({"plant": i["plant"], "item": i["item"], "kind": special + (" condenser" if special == "vacuum" else ""), "size": i["size"], "unit": i["unit"], "bar": i["pressure_bar"], "shells": n, "number": i["number"],
                    "before": i["price_each_USD_2025"], "price": q["price"], "state": state, "share": i["share"]})
    return out


def main():
    main_rows = rows()
    test = tallies(main_rows)
    out = {"_about": "Built-up price against real prices of condensers and kettles; fired heater formulas against real heaters (decision docs/decisions/2026-12-25-13-condensers-kettles-heaters.md). Written by validation/python/condensers_kettles.py --write. Dollars of 2025. error: calculated over real, less one.",
           "tests": test, "rows": main_rows, "shown": rows("shown"), "variants": {k: {"errors": {r["id"]: r["error"] for r in rs}, **{g: v for g, v in tallies(rs).items() if not g.startswith("source")}} for k, v in VARIANTS.items() for rs in [rows(**v)]},
           "split_in_shells": split(), "makers_formula": comparison(), "estimates": estimates(), "heaters": heaters(), "five_plants": plants(test)}
    if "--write" in sys.argv:
        (pt.COST / "condenser-test.json").write_text(json.dumps(pt.rounded(out), indent=1, ensure_ascii=False) + "\n")
    for r in main_rows + out["shown"]:
        print(f"{r['id']:22s} {r['m2']:6.0f} m2  real {r['real']:10,.0f}  calculated {r['calculated']:10,.0f}  {r['error']:+5.0%} {'in' if r['inside'] else 'OUT'}  {r['weight_kg']:8,.0f} kg, printed {r['printed_weight_kg']}")
    for k in ("tests", "variants"):
        for a, b in out[k].items():
            print(a, json.dumps(b if k == "tests" else {g: (v["inside_60"], v["prices"], round(v["median_error"], 2)) for g, v in b.items() if g != "errors"}))
    for k in ("split_in_shells", "makers_formula", "estimates", "heaters", "five_plants"):
        print(k, *[json.dumps(pt.rounded(x)) for x in out[k]], sep="\n  ")


if __name__ == "__main__":
    main()
