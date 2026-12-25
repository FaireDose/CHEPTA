"""Prices found by buyer, beside the route of the five plants (decision docs/decisions/2026-12-25-15-prices-by-buyer.md, where the rule was
written before the comparison).

Reads validation/data/cost/buyer-prices.json and co2-compressor-bids.json, writes buyer-price-test.json with --write. Deterministic, standard library:
    python3 validation/python/buyer_prices.py [--write]
Recomputed another way by validation/python/buyer_prices_check.py.

Trays: the tray part of the column formula, Guthrie's formula as printed in Molecules 27 (2022) 3802, Equation 9 (published_formulas.py), one tray = 0.6 m
of height, carbon steel. Large compressor: the line of Processes 10 (2022) 1535, Equation 17, with the numbers in buyer-prices.json.
"""
import json
import statistics as st
import sys

import price_test as pt
import published_formulas as pf

LOW, HIGH = -0.375, 1.5
SPACING_M = 0.6
MOTOR = 0.95      # shaft over electric power, the value of the five plants (decision 2026-12-25-11)
BOOK = pt.load("buyer-prices.json")
LONG = pt.load("steel-and-tanks-index.json")["series"]["WPU1072"]


def index(series, year):
    return pt.INDEX["series"][series]["annual_mean"].get(str(year)) or LONG[str(year)]


def inside(e):
    return LOW <= e <= HIGH


def tray(r):
    d = r["size_SI"]["value"]
    real = r["price_each"] * index(r["index"], 2025) / index(r["index"], r["year"])
    calc = pf.tray_column([(d, SPACING_M, 0, 0)], pf.CS, pf.CS)[1]
    return {"id": r["id"], "country": r["tender"]["country"], "diameter_m": d, "trays": r["units_in_price"], "real_each_USD_2025": round(real, 1),
            "calculated_each_USD_2025": round(calc, 1), "error": round(calc / real - 1, 4), "inside": inside(calc / real - 1)}


def after_the_run(rows):
    """Added after the result was seen, in no verdict: what two other choices would change."""
    bubble = 1.8      # published-formulas.json, note of trays-guthrie: the factor for bubble caps, left out of the accepted formula
    cap = [(1 + r["error"]) * (1 + bubble) - 1 for r in rows]
    other = index("WPU1072", 2025) / index("WPU1072", 2006) / (index("WPU114", 2025) / index("WPU114", 2006))
    machine = [(1 + r["error"]) * other - 1 for r in rows]
    return {"bubble_cap_factor_1.8": {"errors": [round(e, 4) for e in cap], "inside": sum(map(inside, cap)), "median_error": round(st.median(cap), 4)},
            "machinery_index": {"inside": sum(map(inside, machine)), "median_error": round(st.median(machine), 4)}}


def verdict(rows, sources):
    if len(rows) < 5 or sources < 2:
        return f"no verdict: {len(rows)} prices from {sources} source, 5 from 2 are needed"
    return "passes" if sum(r["inside"] for r in rows) >= 0.8 * len(rows) else "does not pass"


def line(mw):
    c = BOOK["compressor_line"]
    return c["cost_MEUR_2020"] * 1e6 * c["USD_per_EUR"] * (mw / c["power_MW"]) ** c["exponent"]


def compressor():
    bids = pt.load("co2-compressor-bids.json")
    mw = bids["machine"]["shaft_power_kW"] / 1000
    prices = [(b["bidder"], b["price_USD"]) for b in bids["bids"]] + [("1, base price without spares and test", bids["bids"][0]["lines_USD"]["base"])]
    return {"shaft_MW": mw, "line_USD_2020": round(line(mw)), "if_11.5_MW_is_electric_USD_2020": round(line(mw / MOTOR)), "verdict": "no verdict: one project",
            "rows": [{"bid": b, "bid_USD": p, "error": round(line(mw) / p - 1, 4), "error_if_electric": round(line(mw / MOTOR) / p - 1, 4), "inside": inside(line(mw) / p - 1)} for b, p in prices]}


def result():
    rows = [tray(r) for r in BOOK["prices"] if r["list"] == "trays only"]
    errors = [r["error"] for r in rows]
    whole = [r for r in BOOK["prices"] if r["list"] == "whole equipment"]
    package = [{"id": r["id"], "country": r["tender"]["country"], "USD_2025": round(r["tender"]["price_each_USD"] * index(r["index"], 2025) / index(r["index"], r["year"])),
                "compared": False, "why": r["note"]} for r in whole]
    return {"_about": "Written by validation/python/buyer_prices.py --write. Nothing here sets a price.",
            "trays": {"rows": rows, "inside": sum(r["inside"] for r in rows), "median_error": round(st.median(errors), 4), "verdict": verdict(rows, 1), "after_the_run": after_the_run(rows)},
            "whole_equipment": package, "co2_compressor": compressor()}


if __name__ == "__main__":
    out = result()
    if "--write" in sys.argv:
        (pt.COST / "buyer-price-test.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
    print(json.dumps(out, ensure_ascii=False, indent=1))
