"""Operating cost and cost of the product (docs/decisions/2026-12-26-10-operating-cost.md), calculated again without the JavaScript:

- src/data/operating-cost.json, the defaults and the prices of official statistics, from validation/data/cost/operating-cost.json;
- EPA's worked example (Tables 2.5 and 2.6), its discount and recovery factors;
- Davis et al. 2013 (NREL/TP-5100-60223) line by line, with its own quantities and prices, by the method of CHEPTA; and its full cash-flow worksheet
  with loan, income tax, construction and start-up, to see what makes the difference;
- the small case that can be done by hand (docs/COST_METHOD.md), for test/cost-operating.test.js.

Standard library, about a second:  python3 validation/python/operating_cost.py [--write]      without --write: fails when a file is out of date
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
REC = json.loads((ROOT / "validation/data/cost/operating-cost.json").read_text())
SRC = json.loads((ROOT / "validation/data/cost/sources.json").read_text())["sources"]
COST = json.loads((ROOT / "src/data/cost.json").read_text())
OUT, FIX = ROOT / "src/data/operating-cost.json", ROOT / "validation/fixtures/operating-cost.json"
GJ_PER_MMBTU, LB_PER_TON = 1.05505585262, 2000
EUR = COST["usd_per_eur"]["annual_mean"]["2025"]
problems = []


def need(ok, text):
    if not ok:
        problems.append(text)


def digits(x):
    if isinstance(x, float):
        return float(f"{x:.12g}")
    if isinstance(x, dict):
        return {k: digits(v) for k, v in x.items()}
    return [digits(v) for v in x] if isinstance(x, (list, tuple)) else x


# ------------------------------------------------------------------ the numbers CHEPTA ships
def price_of(s):
    """The printed value in the currency and unit of the record; two half-years: their mean."""
    v, unit = sum(s["printed"]["values"]) / len(s["printed"]["values"]), s["printed"]["unit"]
    if unit.startswith("US cents"):
        return v / 100
    if "cubic feet" in unit:
        return v / (REC["heat_content_btu_cf"]["value"] / 1000) / GJ_PER_MMBTU   # $ per 1000 cf -> per million Btu -> per GJ
    return v


def shipped():
    names = {d["source"] for d in REC["defaults"].values()} | {s["source"] for s in REC["suggested"]} | {"epa-ccm-2017", REC["heat_content_btu_cf"]["source"]}
    for n in names:
        need(n in SRC, f"source {n} is not in sources.json")
    keys = ("id", "what", "place", "year", "currency", "per", "includes", "source")
    return {"_about": "Written by validation/python/operating_cost.py --write from validation/data/cost/operating-cost.json: do not edit. Defaults of the operating cost, and prices of official statistics that a user can choose by name; none is used unless it is chosen.",
            "defaults": {k: {f: d[f] for f in ("value", "unit", "text", "source")} for k, d in REC["defaults"].items()},
            "suggested": [{**{k: s[k] for k in keys}, "price": float(f"{price_of(s):.6g}")} for s in REC["suggested"]],
            "sources": {n: {"citation": SRC[n]["citation"], "link": SRC[n]["link"]} for n in sorted(names) if n in SRC}}


# ------------------------------------------------------------------ the formulas, written from EPA's text
def crf(i, n):
    return i / (1 - (1 + i) ** -n)


def annuity(i, n):
    return sum((1 + i) ** -t for t in range(1, n + 1))


def epa():
    e, i = REC["epa"], REC["epa"]["interest_that_gives_the_table"]
    out = {}
    for name in ("limestone", "buffered lime"):
        s = e[name]
        flows = [-s["capital"]] + [s["gypsum"] - s["om"] - s["parasitic"] + (s["salvage"] if t == e["years"] else 0) for t in range(1, e["years"] + 1)]
        need([flows[1], flows[10]] == s["net_years_1_and_10"], f"EPA {name}: net flows")
        pv = [f * (1 + i) ** -t for t, f in enumerate(flows)]
        need(all(abs(a - b) <= 1 for a, b in zip(pv[1:], s["present_value_years_1_to_10"])), f"EPA {name}: present values {pv}")
        need(abs(sum(pv) - s["npv"]) <= 1, f"EPA {name}: {sum(pv)} against {s['npv']}")
        out[name] = {"flows": flows, "npv": sum(pv), "printed": s["npv"], "npv_at_7_percent": sum(f * 1.07 ** -t for t, f in enumerate(flows))}
    for i, n, v in e["capital_recovery"]["rows"]:
        need(abs(crf(i, n) - v) < 1e-5, f"EPA recovery factor {i}, {n}: {crf(i, n)}")
    for t, v in enumerate(e["discount"]["factors"], 1):
        need(abs(1.07 ** -t - v) < 1e-4, f"EPA discount factor of year {t}")
    return out


# ------------------------------------------------------------------ Davis 2013
def davis_lines():
    """Every line of Tables 29 and 30 with the printed quantity and price, beside the printed result."""
    d, h, gal, rows = REC["davis"], REC["defaults"]["hours_per_year"]["value"], REC["davis"]["product"]["MMgal_year"], []

    def line(name, group, per_h, printed, rounding):
        year = per_h * h / 1e6
        rows.append({"name": name, "group": group, "USD_h": per_h, "printed_USD_h": printed.get("USD_h"), "MMUSD_year": year, "printed_MMUSD_year": printed["MMUSD_year"], "cent_gal": 100 * year / gal, "printed_cent_gal": printed["cent_gal"], "rounding": rounding})

    def mass(r):        # the printed quantity is rounded to 1 lb/h, the price and the result to 0.01
        return 0.5 * r["USD_per_short_ton"] / LB_PER_TON + r["lb_h"] * 0.005 / LB_PER_TON + 0.01
    for r in d["raw_materials"]:
        line(f"{r['name']} {r['area']}".strip(), "raw materials", r["lb_h"] * r["USD_per_short_ton"] / LB_PER_TON, r, mass(r))
    for r in d["waste"]:
        line(r["name"], "waste", r["lb_h"] * r["USD_per_short_ton"] / LB_PER_TON, r, mass(r))
    for r in d["electricity_sold"]:
        line(r["name"], "credit", -r["kW"] * r["USD_kWh"], {k: -r[k] for k in ("USD_h", "MMUSD_year", "cent_gal")}, 0.5 * r["USD_kWh"] + r["kW"] * 0.00005 + 0.01)
    return rows


def davis_simple(rows):
    """By the method of CHEPTA: running cost + recovery factor x plant + interest on the stocks; no tax, loan, construction time or start-up."""
    d, D = REC["davis"], {k: v["value"] for k, v in REC["defaults"].items()}
    c, isbl = d["capital"], sum(d["capital"]["isbl_installed"].values())
    variable = sum(r["MMUSD_year"] for r in rows)
    fixed = {"salaries": d["salaries"] / 1e6, "overhead": D["overhead"] * d["salaries"] / 1e6, "maintenance": D["maintenance"] * isbl / 1e6, "insurance": D["insurance"] * c["fixed_capital"] / 1e6}
    capital = crf(D["interest"], D["years"]) * c["fixed_capital"] / 1e6 + D["interest"] * D["working_capital"] * c["fixed_capital"] / 1e6
    total, kg = variable + sum(fixed.values()) + capital, d["product"]["kg_h"] * D["hours_per_year"] / 1e6
    return {"variable": variable, "fixed": fixed, "fixed_total": sum(fixed.values()), "isbl": isbl, "capital_charge": capital, "total": total, "USD_gal": total / d["product"]["MMgal_year"], "USD_kg": total / kg, "million_kg_year": kg,
            "printed_USD_gal": d["price"]["USD_gal"], "printed_USD_kg": d["price"]["USD_gal"] * d["product"]["MMgal_year"] / kg,
            "printed_capital_MMUSD": sum(d["price"]["contributions_cent_gal"][k] for k in ("Capital Depreciation", "Average Income Tax", "Average Return on Investment")) / 100 * d["product"]["MMgal_year"]}


def declining(cost, years, rate):
    """US tax depreciation: declining balance, half a year in the first and the last year, straight line as soon as that gives more."""
    left, out = cost, [cost / years * rate * 0.5]
    left -= out[0]
    for y in range(1, years):
        out.append(max(left * rate / years, left / (years - y + 0.5)))
        left -= out[-1]
    return out + [left]


def davis_worksheet(tax=None, startup=True, spread_building=True, loan=True):
    """The whole worksheet of Appendix B from the inputs: the price at which the net present value is zero."""
    d, w, t = REC["davis"], REC["davis"]["worksheet"], REC["davis"]["terms"]
    i, n, rate = t["interest"], t["years"], t["tax"] if tax is None else tax
    fci, land, stock = d["capital"]["fixed_capital"], w["land"], w["working_capital"]
    equity = t["equity"] if loan else 1.0
    build = t["construction"] if spread_building else [0, 0, 1]
    debt, spent, owed = fci * (1 - equity), 0.0, 0.0
    for k, share in enumerate(build):
        year = k - 2
        owed += debt * share
        cash = fci * equity * share + owed * t["loan_interest"] + (land if k == 0 else 0) + (stock if k == 2 else 0)
        spent += cash * (1 + i) ** -year
    pay = debt * crf(t["loan_interest"], t["loan_years"]) if debt else 0
    steam = w["steam_plant"]
    general = w["general_plant"] * fci / d["capital"]["fixed_capital"]
    dep = [a + b for a, b in zip(declining(general, 7, 2) + [0] * 30, declining(steam, 20, 1.5) + [0] * 30)]

    def worth(sales):
        total, balance, losses, taxes = 0.0, debt, 0.0, []
        for y in range(1, n + 1):
            half = t["startup_months"] / 12 if (startup and y == 1) else 0
            income = (sales + w["by_product"]) * (1 - half + half * t["startup_revenue"])
            # the worksheet lets the feedstock follow the income (50 %) and only the other variable costs the 75 % of Table 32
            variable = w["feedstock"] * (1 - half + half * t["startup_revenue"]) + w["other_variable"] * (1 - half + half * t["startup_variable"])
            costs = variable + w["fixed"] + (w["baghouse_bags"] if y in w["baghouse_years"] else 0)
            interest = balance * t["loan_interest"] if y <= t["loan_years"] else 0
            payment = pay if y <= t["loan_years"] else 0
            balance -= payment - interest
            net = income - costs - interest - dep[y - 1] + losses
            losses = min(net, 0)
            due = max(net, 0) * rate
            taxes.append(due)
            total += (income - costs - payment - due) * (1 + i) ** -y
        total += (land + stock) * (1 + i) ** -n
        return total - spent, taxes
    lo, hi = 0.0, 1e9
    for _ in range(200):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if worth(mid)[0] < 0 else (lo, mid)
    return lo, worth(lo)[1], spent


# ------------------------------------------------------------------ a case for paper and calculator
def by_hand():
    """2,000 kg/h of a feed at 0.30 $/kg give 1,500 kg/h of product; steam 1 MW, cooling 900 kW, a pump of 9.5 kW at the shaft."""
    c = {"hours": 8000, "feed_kg_h": 2000, "feed_price": 0.30, "product_kg_h": 1500, "waste_kg_h": 500, "waste_price_t": 40, "steam_kW": 1000, "steam_price_GJ": 10, "cooling_kW": 900, "cooling_price_GJ": 0.5,
         "shaft_kW": 9.5, "motor": 0.95, "electricity_kWh": 0.10, "people": 5, "salary": 50000, "overhead": 0.9, "plant": 4e6, "low": 2e6, "high": 8e6, "maintenance": 0.03, "insurance": 0.007, "interest": 0.10, "years": 20, "stock": 0.05, "product_price": 0.90}
    h = c["hours"]
    lines = {"feed": c["feed_kg_h"] * c["feed_price"] * h, "waste": c["waste_kg_h"] / 1000 * c["waste_price_t"] * h, "steam": c["steam_kW"] * 3600 / 1e6 * c["steam_price_GJ"] * h, "cooling": c["cooling_kW"] * 3600 / 1e6 * c["cooling_price_GJ"] * h,
             "electricity": c["shaft_kW"] / c["motor"] * c["electricity_kWh"] * h, "salaries": c["people"] * c["salary"], "overhead": c["overhead"] * c["people"] * c["salary"]}
    per_plant = {"maintenance": c["maintenance"] / COST["plant"]["additional_direct"] / COST["plant"]["indirect"], "insurance": c["insurance"], "recovery": crf(c["interest"], c["years"]), "stocks": c["stock"] * c["interest"]}
    running = sum(lines.values()) + c["plant"] * (per_plant["maintenance"] + per_plant["insurance"])
    total, kg = running + c["plant"] * (per_plant["recovery"] + per_plant["stocks"]), c["product_kg_h"] * h
    k, income = sum(per_plant.values()), c["product_price"] * kg
    left = income - running
    worth = -c["plant"] * (1 + c["stock"]) + left * annuity(c["interest"], c["years"]) + c["plant"] * c["stock"] * (1 + c["interest"]) ** -c["years"]
    return {"case": c, "lines": lines, "per_plant": per_plant, "running": running, "total": total, "kg": kg, "per_kg": total / kg, "range": [(total - k * (c["plant"] - c["low"])) / kg, (total + k * (c["high"] - c["plant"])) / kg], "npv": worth, "payback": c["plant"] / left}


def main():
    ship, e, rows, hand = shipped(), epa(), davis_lines(), by_hand()
    simple, w = davis_simple(rows), REC["davis"]["worksheet"]
    for r in rows:
        need(abs(r["USD_h"] - r["printed_USD_h"]) <= r["rounding"], f"Davis {r['name']}: {r['USD_h']} against {r['printed_USD_h']}")
    sales, taxes, spent = davis_worksheet()
    cases = {"as printed": sales}
    cases["without income tax"] = davis_worksheet(tax=0)[0]
    cases["also without start-up losses"] = davis_worksheet(tax=0, startup=False)[0]
    cases["also built in one year"] = davis_worksheet(tax=0, startup=False, spread_building=False)[0]
    cases["also without the loan"] = davis_worksheet(tax=0, startup=False, spread_building=False, loan=False)[0]
    gal = REC["davis"]["product"]["MMgal_year"]
    ws = {"spent_at_start": spent, "printed_spent": sum(w["present_value_construction"]), "sales": sales, "printed_sales": w["fuel_sales"], "tax": {y: taxes[int(y) - 1] for y in w["income_tax"]}, "printed_tax": w["income_tax"], "steps_USD_gal": {k: v / 1e6 / gal for k, v in cases.items()}}
    need(abs(sales / w["fuel_sales"] - 1) < 1e-3, f"Davis worksheet: {sales} against {w['fuel_sales']}")
    fixture = digits({"epa": e, "davis": {"lines": rows, "simple": simple, "worksheet": ws}, "by_hand": hand, "EUR": EUR})
    text = json.dumps(ship, ensure_ascii=False, indent=1) + "\n"
    fix = json.dumps(fixture, ensure_ascii=False, indent=1) + "\n"
    for f, t in ((OUT, text), (FIX, fix)):
        if "--write" in sys.argv:
            f.write_text(t)
        else:
            need(f.exists() and f.read_text() == t, f"{f.relative_to(ROOT)} is out of date: run operating_cost.py --write")
    if "--show" in sys.argv:
        for r in rows:
            print(f"{r['name']:28} {r['USD_h']:10.2f} {r['printed_USD_h']:10.2f} {r['MMUSD_year']:8.3f} {r['printed_MMUSD_year']:7.2f} {r['cent_gal']:8.2f} {r['printed_cent_gal']:8.2f}")
        print(json.dumps(digits({"simple": simple, "worksheet": ws, "by_hand": hand, "epa": e}), indent=1))
    print("\n".join(problems) or "operating cost: EPA's example, Davis 2013 and the data file agree")
    sys.exit(1 if problems else 0)


main()
