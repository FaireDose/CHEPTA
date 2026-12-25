"""The same vessel in different countries: what is measured and what is only calculated; and whether a shop spends more hours where an hour is cheap
(decision docs/decisions/2026-12-25-08-vessels-by-weight.md, part 5). Added after the test: it is in no verdict and changes no price of vessels_by_weight.py.

The question of the hours is answered from the accounts of the trade alone, no vessel price is used:
    purchased inputs per hour = (value of output - value added) / hours of employees, against value added per hour.
Writes validation/data/cost/vessels-countries.json with --write. About a second: python3 validation/python/vessels_countries.py [--write]
"""
import json
import math
import statistics as st
import sys

import exchanger_built_up as xb
import price_test as pt
import vessels_by_weight as vw
from vessels_factors import ols

EU = pt.load("shop-accounts-europe.json")["values"]
TABLE = ("DE", "NL", "BE", "AT", "FR", "IT", "ES", "PL", "CZ")
EUR = pt.INDEX["usd_per_eur"]["annual_mean"]


def accounts():
    """USD per hour of all employees: value added, purchased inputs. Ukraine and the US brought to Eurostat's definition (services bought are inputs)."""
    out = {g: (v["AV_MEUR"] * 1e6 / v["HW_NR"] * EUR["2023"], (v["VAL_OUT_MEUR"] - v["AV_MEUR"]) * 1e6 / v["HW_NR"] * EUR["2023"])
           for g, v in EU["C2529"]["2023"].items() if len(g) == 2 and g != "EA" and v["HW_NR"] and v["AV_MEUR"] and v["VAL_OUT_MEUR"] and v["AV_MEUR"] > 0}
    u = xb.WORK["trade_ua"]["years"]["2023"]
    rate = next(r["tender"]["rate_to_USD"] for r in vw.BOOK["ukraine"] if r["id"] == "ua23-pv-5")
    ukraine = tuple(x * 1000 / u["hours_all_employees"] / rate for x in (u["value_added"], u["output"] - u["value_added"]))
    t = xb.US
    hours = t["production_hours"] / xb.WORKERS
    us = ((t["value_added"] - t["bought_services"]) / hours, (t["shipments"] - t["value_added"] + t["bought_services"]) / hours)
    return out, ukraine, us


def rate_europe(g):
    """USD of 2023 per production hour, the quantity of the US and Ukrainian rates: the two US shares are applied, as in rate_ua."""
    return EU["C2529"]["2023"][g]["AV_HW_EUR"] * EUR["2023"] / xb.WORKERS / (1 - xb.SERVICES)


def calculated(kg, wall_mm, g, k=0.0):
    """Route 3a in USD of 2025. k: hours grow with (US rate / local rate)^k."""
    a, b = xb.FIT["carbon"]
    hours = a * kg ** b
    code = "720852" if wall_mm <= 10 else "720851"
    if g == "US":
        return kg * xb.per_kg(code, 2025) + hours * xb.RATE_US
    rate = rate_europe(g) if g != "UA" else xb.rate_ua(2023) / next(r["tender"]["rate_to_USD"] for r in vw.BOOK["ukraine"] if r["id"] == "ua23-pv-5")
    return (kg * xb.per_kg(code, 2023) + hours * (xb.RATE_2022 / rate) ** k * rate) * pt.index_ratio("WPU1072", 2023)


def main():
    eu, ua, us = accounts()
    fit = ols([math.log(b) for _, b in eu.values()], [[1.0] * len(eu), [math.log(a) for a, _ in eu.values()]], [None, "value added per hour"])
    k = fit["value added per hour"][0]
    level = math.exp(st.fmean(math.log(b) - k * math.log(a) for a, b in eu.values()))
    out = {"_about": "The same vessel by country, and hours against the price of an hour. Added after the test, in no verdict. Written by validation/python/vessels_countries.py --write. Dollars.",
           "per_hour_2023": {"Europe": {g: {"value_added": a, "purchased_inputs": b} for g, (a, b) in sorted(eu.items())}, "UA": {"value_added": ua[0], "purchased_inputs": ua[1]}, "US (2022)": {"value_added": us[0], "purchased_inputs": us[1]}},
           "inputs_against_value_added": fit, "line_at": {"UA": level * ua[0] ** k, "US": level * us[0] ** k}, "rate_USD_per_production_hour_2023": {g: rate_europe(g) for g in TABLE}, "same_vessel": {}}
    pool_ua, pool_us = vw.ukraine(), [p for p in vw.united_states() if not p["stainless"]]
    for bar in (10, 40):
        w = vw.weight(10.0, bar=bar)
        row = {"kg": w["kg"], "measured level, Ukraine": vw.by_weight(w["kg"], pool_ua), "by weight from the nine US prices (failed)": vw.by_weight(w["kg"], pool_us),
               "calculated": {g: calculated(w["kg"], w["wall_mm"], g) for g in ("US", *TABLE, "UA")}, "calculated, more hours where the hour is cheap": {g: calculated(w["kg"], w["wall_mm"], g, k) for g in ("US", *TABLE, "UA")}}
        out["same_vessel"][f"10 m3, {bar} bar"] = row
    cz = []
    for r in pt.load("tender-prices.json")["prices"]:
        if r["id"] in ("cz24-pv-1p6", "cz26-pv-40"):
            w = vw.weight(r["size_SI"]["value"], bar=vw.bar_of(r))
            real = r["tender"]["price_each_USD"] * pt.index_ratio("WPU1072", min(r["year"], 2025))
            cz.append({"id": r["id"], "bar": vw.bar_of(r), "kg": w["kg"], "real": real, "error": calculated(w["kg"], w["wall_mm"], "CZ") / real - 1, "error_more_hours": calculated(w["kg"], w["wall_mm"], "CZ", k) / real - 1})
    out["Czech contracts"] = cz
    more = []
    for p in pool_ua:
        rate = xb.rate_ua(p["year"]) / p["rate_to_usd"]
        a, b = xb.FIT["carbon"]
        more.append({**p, "error": {"x": (vw.plate(p) + a * p["kg"] ** b * (xb.RATE_US / rate) ** k * rate) / p["day"] - 1}})
    out["Ukraine with more hours"] = vw.tally(more, "x")
    print(json.dumps(out, indent=1))
    if "--write" in sys.argv:
        (pt.COST / "vessels-countries.json").write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()
