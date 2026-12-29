"""The starting values of the cost for Germany beside the United States (docs/decisions/2026-12-29-02-germany-and-energy-prices.md), without the JavaScript:

- src/data/countries.json, from validation/data/cost/countries.json: the tax rate put together from its parts;
- a small case that a reader can follow with a pencil (docs/COST_METHOD.md): how old losses and the tax work in Germany;
- the published plant of Davis et al. 2013 (NREL) with the starting values of both countries, and what each German value does alone.

The cash flow is the table of years of after_tax_cost.py, which was written apart from src/cost/after-tax.js and agrees with two published reports.
Standard library, a second:  python3 validation/python/country_costs.py [--write] [--show]      without --write: fails when a file is out of date
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import after_tax_cost as A  # noqa: E402

ROOT = A.ROOT
REC = json.loads((ROOT / "validation/data/cost/countries.json").read_text())
SRC, OUT, FIX = A.SRC, ROOT / "src/data/countries.json", ROOT / "validation/fixtures/countries.json"
DE = REC["DE"]
problems = []


def need(ok, text):
    if not ok:
        problems.append(text)


def tax_rate(corporation, municipal=None):
    """Corporation tax with its surcharge, and trade tax. Trade tax is not a cost for either of the two (§ 4(5b) EStG; Federal Fiscal Court, IV R 16/23), so the rates simply add up."""
    r = DE["rates"]
    return corporation * (1 + r["surcharge"]["value"]) + r["trade_tax_base"]["value"] * (municipal or r["trade_tax_municipal"]["value"])


TAX, TAX_2032 = tax_rate(DE["rates"]["corporation_tax"]["value"]), tax_rate(DE["rates"]["corporation_tax_later"]["2032"])


def shipped():
    r, a = DE["rates"], DE["after_tax"]
    ids = {d["source"] for d in [*r.values(), *a.values(), *DE["labour"].values()]} | {"de-btd-20-9341", "de-estg-10d", "bfh-iv-r-16-23"}
    ids = sorted(i for i in ids if i != "eurostat-lc-lci-lev")
    social = DE["labour"]["social_cost"]
    return {"_about": "Written by validation/python/country_costs.py --write from validation/data/cost/countries.json: do not edit. Starting values by country, only where they differ from the United States.",
            "DE": {"name": DE["name"], "after_tax": {"tax": {"value": round(TAX, 6), "text": "taxes on the profit of a company: corporation tax (Körperschaftsteuer) 15 %, solidarity surcharge (Solidaritätszuschlag) 5.5 % of it, "
                                                              "and trade tax (Gewerbesteuer) 3.5 % x 410 %, the mean municipal rate (Hebesatz) of 2025", "source": "de-bgbl-2025-161",
                                                              "more_sources": ["de-solzg-4", "de-gewstg-11", "destatis-realsteuer-2025", "bfh-iv-r-16-23"]},
                                                      "losses": {**a["losses"], "more_sources": ["de-estg-10d", "de-btd-20-9341"]}, "depreciation": a["depreciation"], "depreciation_years": a["depreciation_years"]},
                   "tax_from_2032": round(TAX_2032, 6), "social_cost_share": round(social["other_EUR_h"] / social["wages_EUR_h"], 3),
                   "full_time_hours": {k: DE["labour"]["full_time_hours"][k] for k in ("value", "year", "source")}},
            "falling": {"rate_at_most": DE["falling"]["rate_at_most"], "times_straight": DE["falling"]["times_straight"]},
            "sources": {i: {"citation": SRC[i]["citation"], "link": SRC[i]["link"]} for i in ids}}


# ------------------------------------------------------------------ write-off
def equal(n):
    return [1 / n] * n


def falling(n, most=DE["falling"]["rate_at_most"], times=DE["falling"]["times_straight"]):
    """§ 7(2) and (3) EStG: a fixed share of what is left, at most 3 times the equal amount and at most 30 %; equal amounts of the rest as soon as that is more."""
    rate, left, out = min(most, times / n), 1.0, []
    for y in range(n):
        d = max(rate * left, left / (n - y))
        out.append(d)
        left -= d
    return out


# ------------------------------------------------------------------ the case for a pencil
def by_hand():
    """Three years, a plant of 300 written off in equal amounts, a bad first year."""
    sales, cost, off = [150, 500, 500], 200, 100
    profit = [s - cost - off for s in sales]                     # -150, 200, 200
    use2 = min(150, 0.6 * 200)                                   # 120: at most 60 % of the profit
    use3 = min(150 - use2, 0.6 * 200)                            # the other 30
    taxed = [0, 200 - use2, 200 - use3]                          # 0, 80, 170
    tax = [TAX * x for x in taxed]
    us = [0, 0.21 * (200 - 150), 0.21 * 200]                     # United States: old losses in full
    left = [s - cost - t for s, t in zip(sales, tax)]
    return {"plant": 300, "sales": sales, "cost": cost, "written": off, "profit": profit, "used": [0, use2, use3], "taxed": taxed, "tax": tax, "left": left, "us_tax": us,
            "npv": -300 + sum(x * 1.1 ** -(y + 1) for y, x in enumerate(left))}


# ------------------------------------------------------------------ the published plant, with CHEPTA's starting values
def plant():
    p, d = A.REC["davis_2013"], A.REC["defaults"]
    q, v = p["inputs"], {k: x["value"] for k, x in d.items()}
    c = {"plant": q["general_plant"] + q["steam_plant"], "land": 0, "stock": q["working_capital"], "income": q["by_product"], "raw": q["feedstock"], "variable": q["other_variable"], "fixed": q["fixed"]}
    base = {"interest": 0.10, "years": 30, "tax": v["tax"], "losses": v["losses"], "loan": 0, "loan_interest": v["loan_interest"], "loan_years": v["loan_years"], "building": v["building"],
            "startup_months": v["startup_months"], "startup_product": v["startup_product"], "startup_raw_materials": v["startup_raw_materials"], "startup_variable": v["startup_variable"], "startup_fixed": v["startup_fixed"]}
    gal = p["MMgal_year"] * 1e6

    def price(off, size=1.0, upkeep=0.0, **change):
        k = dict(c, plant=c["plant"] * size, fixed=c["fixed"] + upkeep * c["plant"])
        k["written"] = A.spread_over([(k["plant"], off)], 30)
        t = dict(base, **change)
        return A.sales_needed(k, t) / gal
    us_off, de = A.table(v["depreciation_years"]), {"tax": TAX, "losses": DE["after_tax"]["losses"]["value"]}
    ten = equal(DE["after_tax"]["depreciation_years"]["value"])
    lev = DE["price_level"]
    ratio = {k: lev[k]["DE"] / lev[k]["US"] for k in ("machinery", "construction", "all_investment")}
    return {"plant": c, "terms": base, "gal": gal, "ratio": ratio,
            "USD_gal": {"United States": price(us_off), "Germany": price(ten, **de),
                        "US with the German tax rate": price(us_off, tax=TAX), "US with the German loss rule": price(us_off, losses=0.6), "US with the German write-off": price(ten),
                        "Germany, tax from 2032": price(ten, **dict(de, tax=TAX_2032)), "Germany, falling write-off": price(falling(10), **de), "Germany, old losses in full": price(ten, tax=TAX),
                        "Germany, municipal rate 280 %": price(ten, **dict(de, tax=tax_rate(0.15, 2.8))), "Germany, municipal rate 490 %": price(ten, **dict(de, tax=tax_rate(0.15, 4.9))),
                        "Germany, insurance and local tax 3 % in place of 0.7 %": price(ten, upkeep=0.03 - 0.007, **de), "Germany, plant cost by all investment prices": price(ten, size=ratio["all_investment"], **de), "Germany, plant cost by machinery prices": price(ten, size=ratio["machinery"], **de)}}


def main():
    need(abs(TAX - 0.30175) < 1e-12, f"the German rate is {TAX}")
    need(abs(sum(falling(10)) - 1) < 1e-12 and abs(falling(10)[0] - 0.3) < 1e-12, "falling write-off")
    fixture = A.digits({"by_hand": by_hand(), "plant": plant(), "falling": {str(n): falling(n) for n in (3, 5, 10, 15, 25)}, "tax": TAX, "tax_2032": TAX_2032})
    for f, text in ((OUT, json.dumps(shipped(), ensure_ascii=False, indent=1) + "\n"), (FIX, json.dumps(fixture, ensure_ascii=False) + "\n")):
        if "--write" in sys.argv:
            f.write_text(text)
        else:
            need(f.exists() and f.read_text() == text, f"{f.relative_to(ROOT)} is out of date: run country_costs.py --write")
    if "--show" in sys.argv:
        print(json.dumps(fixture, indent=1))
    print("\n".join(problems) or "costs by country: agree")
    sys.exit(bool(problems))


if __name__ == "__main__":
    main()
