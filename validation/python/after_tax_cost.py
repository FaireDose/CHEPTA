"""Cost of the product with income tax, building time, start-up and a loan (docs/decisions/2026-12-27-06-tax-and-building-time.md), calculated without the JavaScript:

- src/data/after-tax-cost.json, the starting values and the US tax schedule, from validation/data/cost/after-tax-cost.json;
- the published cash-flow tables of Davis et al. 2013 and Humbird et al. 2011 (NREL), year by year and line by line;
- the small case for a calculator (docs/COST_METHOD.md, section 32);
- 150 made-up plants, many of them with loss years, for test/cost-after-tax.test.js.

Written apart from src/cost/after-tax.js: a table of years with cumulative losses, the tax schedule from the declining-balance rule, and the price by halving.
Standard library, a few seconds:  python3 validation/python/after_tax_cost.py [--write] [--show]      without --write: fails when a file is out of date
"""
import json
import pathlib
import random
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
REC = json.loads((ROOT / "validation/data/cost/after-tax-cost.json").read_text())
SRC = json.loads((ROOT / "validation/data/cost/sources.json").read_text())["sources"]
OUT, FIX = ROOT / "src/data/after-tax-cost.json", ROOT / "validation/fixtures/after-tax-cost.json"
problems = []


SHORT = {"usc-26-11": "US Code, Title 26, § 11", "irs-p946-2025": "IRS Publication 946, chemical plants"}

def need(ok, text):
    if not ok:
        problems.append(text)


def digits(x):
    if isinstance(x, float):
        return float(f"{x:.12g}")
    if isinstance(x, dict):
        return {k: digits(v) for k, v in x.items()}
    return [digits(v) for v in x] if isinstance(x, (list, tuple)) else x


def shipped():
    names = {d["source"] for d in REC["defaults"].values()} | {"davis-2013", "irs-p946-2025"}
    return {"_about": "Written by validation/python/after_tax_cost.py --write from validation/data/cost/after-tax-cost.json: do not edit. Starting values for income tax, building time and start-up, and the US tax schedule.",
            "defaults": {k: {f: d[f] for f in ("value", "unit", "text", "source")} for k, d in REC["defaults"].items()},
            "us_schedule": {"source": REC["us_schedule"]["source"], "percent": REC["us_schedule"]["percent"]},
            "sources": {n: {"citation": SRC[n]["citation"], "link": SRC[n]["link"], **({"short": SHORT[n]} if n in SHORT else {})} for n in sorted(names)}}


# ------------------------------------------------------------------ the tax schedule by its rule (IRS Publication 946, "Figuring Depreciation Without the Tables")
def by_rule(years):
    """200 % declining balance (150 % for 15 and 20 years), half a year in the first and the last year, straight line as soon as that gives more."""
    rate, left, out = (1.5 if years >= 15 else 2) / years, 1.0, []
    for y in range(years + 1):
        d = left * rate / 2 if y == 0 else max(left * rate, left / (years - y + 0.5)) if y < years else left
        out.append(d)
        left -= d
    return out


def table(years):
    return [p / 100 for p in REC["us_schedule"]["percent"][str(years)]]


# ------------------------------------------------------------------ the cash flow as a table of years
def years_table(c, t, sales):
    """c: money of a full year; t: terms; sales: $ of a full year. Rows for the years of building and of production."""
    B, rows, debt = len(t["building"]), [], t["loan"] * c["plant"]
    drawn = 0.0
    for k, share in enumerate(t["building"]):
        drawn += share * debt
        spent = share * (c["plant"] - debt) + drawn * t["loan_interest"] + (c["land"] if k == 0 else 0) + (c["stock"] if k == B - 1 else 0)
        rows.append({"year": k + 1 - B, "flow": -spent})
    r, m = t["loan_interest"], t["loan_years"]
    pay = 0 if debt == 0 else debt / m if r == 0 else debt * r * (1 + r) ** m / ((1 + r) ** m - 1)
    carried = 0.0
    for y in range(1, t["years"] + 1):
        slow = max(0, min(1, t["startup_months"] / 12 - (y - 1)))

        def full(share):
            return (1 - slow) + slow * share
        income = (sales + c["income"]) * full(t["startup_product"])
        cost = c["raw"] * full(t["startup_raw_materials"]) + c["variable"] * full(t["startup_variable"]) + c["fixed"] * full(t["startup_fixed"]) + c.get("extra", {}).get(y, 0)
        # what is still owed before the payment of year y, from the formula of an annuity
        owed = 0 if y > m or debt == 0 else debt * (m - y + 1) / m if r == 0 else pay * (1 - (1 + r) ** (y - 1 - m)) / r
        interest = owed * r
        written = c["written"][y - 1] if y < t["years"] else sum(c["written"][y - 1:])
        net = income - cost - interest - written
        used = min(carried, t["losses"] * net) if net > 0 else 0
        carried += -used if net > 0 else -net
        tax = t["tax"] * max(0, net - used)
        rows.append({"year": y, "income": income, "cost": cost, "interest": interest, "written": written, "net_revenue": net, "income_tax": tax,
                     "cash": income - cost - (pay if y <= m else 0) - tax, "flow": income - cost - (pay if y <= m else 0) - tax + (c["land"] + c["stock"] if y == t["years"] else 0)})
    return rows


def worth(rows, i):
    return sum(r["flow"] * (1 + i) ** -r["year"] for r in rows)


def halve(f, lo, hi):
    for _ in range(300):
        mid = (lo + hi) / 2
        if mid in (lo, hi):
            break
        lo, hi = (mid, hi) if f(mid) < 0 else (lo, mid)
    return (lo + hi) / 2


def sales_needed(c, t):
    top = 10 * (c["raw"] + c["variable"] + c["fixed"] + c["income"] + c["plant"] + c["land"] + c["stock"] + 1)
    return halve(lambda s: worth(years_table(c, t, s), t["interest"]), -top, top)


def spread_over(parts, years):
    """parts: [(share or $, schedule)] written off, as one list of years."""
    return [sum(v * (s[y] if y < len(s) else 0) for v, s in parts) for y in range(max(years, 21))]


# ------------------------------------------------------------------ the two published plants
def published(name):
    p = REC[name]
    q, t = p["inputs"], dict(p["terms"], losses=1.0, startup_raw_materials=p["terms"]["startup_product"])
    c = {"plant": q["general_plant"] + q["steam_plant"], "land": q["land"], "stock": q["working_capital"], "income": q["by_product"], "raw": q["feedstock"], "variable": q["other_variable"], "fixed": q["fixed"], "extra": {y: q["bags"] for y in q["bag_years"]}}
    c["written"] = spread_over([(q["general_plant"], table(7)), (q["steam_plant"], table(20))], t["years"])
    rows, pr, largest = years_table(c, t, q["sales"]), p["printed"], {}
    build = [r["flow"] * (1 + t["interest"]) ** -r["year"] for r in rows if r["year"] <= 0]
    for a, b in zip(build, p["present_value_building"]):
        largest["money while building"] = max(largest.get("money while building", 0), abs(-a - b))
    run = [r for r in rows if r["year"] > 0]
    ours = {"loan_interest": [r["interest"] for r in run], "depreciation": [r["written"] for r in run], "total_cost": [r["cost"] for r in run], "net_revenue": [r["net_revenue"] for r in run], "income_tax": [r["income_tax"] for r in run], "cash": [r["cash"] for r in run],
            "present_value": [r["cash"] * (1 + t["interest"]) ** -r["year"] for r in run]}
    n = len(pr["net_revenue"])
    printed = {k: pr[k] for k in ("loan_interest", "total_cost", "net_revenue", "income_tax", "cash", "present_value")}
    g, s = pr["general_depreciation"], pr["steam_depreciation"]
    printed["depreciation"] = [(g[y] if y < len(g) else 0) + (s[y] if y < len(s) else 0) for y in range(n)]
    misses = []
    for k, v in printed.items():
        for y, x in enumerate(v):
            d = abs(ours[k][y] - x)
            if d > 100:
                misses.append({"line": k, "year": y + 1, "ours": ours[k][y], "printed": x})
            else:
                largest[k] = max(largest.get(k, 0), d)
    # the price, and what is left when one part after the other is taken out
    gal, steps, now, sales = p["MMgal_year"] * 1e6, {}, dict(t), sales_needed(c, t)
    steps["all"] = sales / gal
    for part, change in (("tax", {"tax": 0}), ("startup", {"startup_months": 0}), ("building", {"building": [1]}), ("loan", {"loan": 0})):
        now.update(change)
        steps["without " + part] = sales_needed(c, now) / gal
    # Humbird 2011 discounts its last year with the factor of year 20 (printed 0.1486; 1.1^-30 is 0.0573): with that slip its own price comes out
    slip = halve(lambda x: (lambda r: worth(r, t["interest"]) + r[-1]["flow"] * (1.1 ** -20 - 1.1 ** -30))(years_table(c, t, x)), 0, 1e9)
    t75 = dict(t, startup_raw_materials=t["startup_variable"])
    today = dict(t, tax=REC["defaults"]["tax"]["value"])
    return {"sales": sales, "printed_sales": q["sales"], "USD_gal": sales / gal, "printed_USD_gal": p["price_USD_gal"], "largest_difference_USD": largest, "misses": misses, "sales_with_the_factor_of_year_20_in_year_30": slip, "steps_USD_gal": steps,
            "raw_materials_75_percent_USD_gal": sales_needed(c, t75) / gal, "tax_of_today_USD_gal": sales_needed(c, today) / gal, "losses_80_percent_USD_gal": sales_needed(c, dict(t, losses=0.8)) / gal}


# ------------------------------------------------------------------ a case for a calculator: no loss year, so the price is one division
def by_hand():
    c = {"plant": 900000, "stock_share": 0.05, "building": [0.5, 0.5], "years": 3, "interest": 0.10, "tax": 0.25, "kg": 100000, "raw": 200000, "fixed": 100000, "startup_months": 6, "startup_share": 0.5}
    v = [1.1 ** -y for y in (1, 2, 3)]
    first = 1 - 0.5 * 0.5
    kg, raw = [c["kg"] * first, c["kg"], c["kg"]], [c["raw"] * first, c["raw"], c["raw"]]
    stock, off, keep = c["stock_share"] * c["plant"], c["plant"] / 3, 1 - c["tax"]
    start = 0.5 * c["plant"] * 1.1 + 0.5 * c["plant"] + stock
    costs = sum(d * (keep * (r + c["fixed"]) - c["tax"] * off) for d, r in zip(v, raw))
    need_ = start + costs - stock * v[2]
    kg_worth = keep * sum(d * k for d, k in zip(v, kg))
    price = need_ / kg_worth
    simple = (c["raw"] + c["fixed"] + c["plant"] * 0.1 / (1 - 1.1 ** -3) + stock * 0.1) / c["kg"]
    lines = [{"year": y + 1, "kg": kg[y], "sales": price * kg[y], "cost": raw[y] + c["fixed"], "written": off, "profit": price * kg[y] - raw[y] - c["fixed"] - off} for y in range(3)]
    for r in lines:
        r["tax"] = c["tax"] * r["profit"]
        r["left"] = r["sales"] - r["cost"] - r["tax"]
        need(r["profit"] > 0, "the case by hand has a loss year")
    total = -start + sum((r["left"] + (stock if r["year"] == 3 else 0)) * d for r, d in zip(lines, v))
    need(abs(total) < 1e-6, f"the case by hand is worth {total}")
    return {"case": c, "spent": start, "costs": costs, "stock_back": stock * v[2], "needed": need_, "kg_worth": kg_worth, "price": price, "simple": simple, "years": lines}


# ------------------------------------------------------------------ made-up plants
def grid():
    rnd, out = random.Random(20261227), []
    for k in range(150):
        n, us = rnd.choice([1, 2, 5, 10, 20, 30]), rnd.random() < 0.6
        t = {"interest": rnd.choice([0, 0.05, 0.1, 0.2]), "years": n, "tax": rnd.choice([0, 0.21, 0.35, 0.5]), "losses": rnd.choice([0, 0.5, 0.8, 1]), "loan": rnd.choice([0, 0.3, 0.6, 1]), "loan_interest": rnd.choice([0, 0.04, 0.08, 0.15]), "loan_years": rnd.randint(1, n),
             "building": rnd.choice([[1], [0.5, 0.5], [0.08, 0.6, 0.32], [0, 0.2, 0.3, 0.5]]), "startup_months": rnd.choice([0, 3, 6, 11, 18]), "startup_product": rnd.choice([0.2, 0.5, 1]), "startup_raw_materials": rnd.choice([0.5, 0.75, 1]), "startup_variable": 0.75, "startup_fixed": rnd.choice([1, 1.5]),
             "depreciation": "US" if us else "straight line", "depreciation_years": rnd.choice([3, 5, 7, 10, 15, 20]) if us else rnd.choice([1, 4, 12, 30]), "steam_plant": rnd.choice([0, 0.25]) if us else 0}
        c = {"plant": rnd.choice([0, 1e5, 4e6, 5e8]), "kg": 1e6, "raw": rnd.uniform(0, 3e6), "variable": rnd.uniform(0, 5e5), "fixed": rnd.uniform(0, 1e6), "income": rnd.choice([0, 2e5]), "land": rnd.choice([0, 1e5])}
        c["stock"] = rnd.choice([0, 0.05, 0.15]) * c["plant"]
        main = table(t["depreciation_years"]) if us else [1 / t["depreciation_years"]] * t["depreciation_years"]
        c["written"] = spread_over([(c["plant"] * (1 - t["steam_plant"]), main), (c["plant"] * t["steam_plant"], table(20))], max(n, 30))
        s = sales_needed(c, t)
        rows = years_table(c, t, s)
        c.pop("written")
        out.append({"terms": t, "plant": c, "price": s / c["kg"], "loss_years": sum(r.get("net_revenue", 0) < 0 for r in rows), "size": sum(abs(r["flow"]) for r in rows)})
    return out


def main():
    ship = shipped()
    for k, v in REC["us_schedule"]["percent"].items():
        need(abs(sum(v) - 100) < 0.011, f"the US schedule of {k} years gives {sum(v)} %")
        need(all(abs(100 * a - b) < 0.0151 for a, b in zip(by_rule(int(k)), v)), f"the US schedule of {k} years against its rule")
    pub, hand, made = {n: published(n) for n in ("davis_2013", "humbird_2011")}, by_hand(), grid()
    for n, r in pub.items():
        need(abs(r["USD_gal"] / r["printed_USD_gal"] - 1) < 0.01, f"{n}: {r['USD_gal']} against {r['printed_USD_gal']}")
    fixture = digits({"published": pub, "by_hand": hand, "grid": made})
    for f, text in ((OUT, json.dumps(ship, ensure_ascii=False, indent=1) + "\n"), (FIX, json.dumps(fixture, ensure_ascii=False) + "\n")):
        if "--write" in sys.argv:
            f.write_text(text)
        else:
            need(f.exists() and f.read_text() == text, f"{f.relative_to(ROOT)} is out of date: run after_tax_cost.py --write")
    if "--show" in sys.argv:
        print(json.dumps(digits({"published": pub, "by_hand": hand, "grid with loss years": sum(g["loss_years"] > 0 for g in made)}), indent=1))
    print("\n".join(problems) or "cost after tax: the tax schedule and both published plants agree")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
