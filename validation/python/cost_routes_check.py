"""Recomputes the evidence tables of proposal 0032 from the values stored in the search record.

Standard library only: python3 validation/python/cost_routes_check.py
"""
import json
import math
import pathlib
import statistics

ROOT = pathlib.Path(__file__).resolve().parents[2]
REC = json.loads((ROOT / "validation/data/searches/2026-12-23-cost-prices-deeper.json").read_text())
SRC = {s["id"]: s for s in REC["sources_opened"]}
IDX = REC["indexes_annual_mean"]
ITEMS = REC["compared_items"]


def to_2025(series, year):
    values = next(v for k, v in IDX.items() if k.startswith(series))
    return values["2025"] / values[str(year)]


def at(points, x):
    """Log-log interpolation in a printed table."""
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        if x0 <= x <= x1:
            return math.exp(math.log(y0) + math.log(x / x0) / math.log(x1 / x0) * math.log(y1 / y0))
    raise ValueError(f"{x} is outside the stored points")


def show(name, values):
    low, high = min(values.values()), max(values.values())
    print(f"{name}: " + ", ".join(f"{k} {v:,.0f}" for k, v in values.items()) + f"; highest/lowest {high / low:.2f}")


def plants():
    factors = [math.log(t / e) for _, t, e in SRC["wijoseno-2023"]["plants_total_and_equipment_cost_USD"]]
    median = math.exp(statistics.median(factors))
    for lang in (median, 4.74):
        inside = sum(abs(lang / math.exp(f) - 1) <= 0.30 for f in factors)
        print(f"factor {lang:.2f}: {inside} of {len(factors)} plants within 30 %")
    scatter = statistics.stdev(factors)
    for equipment in (0.0, 0.20):
        s = 1.2816 * math.hypot(scatter, equipment)
        print(f"scatter {scatter:.2f}, equipment {equipment:.2f}: 8 of 10 within "
              f"{100 * math.expm1(-s):+.0f} % / {100 * math.expm1(s):+.0f} %")


def prices():
    tank, hx, machine = "WPU1072", "WPU1075", "WPU114"
    v, t, p, x = (ITEMS[k] for k in ("cs_vessel_gal", "cs_tank_gal", "pump_gpm", "exchanger_ft2"))
    for gal in (1400, 5000):
        show(f"vessel {gal} gal", {
            "DOE": at(v["loh_1998_150psig"], gal) * to_2025(tank, 1998),
            "EPA": at(v["epa_2021_ss_internals"], gal) * to_2025(tank, 2021),
            "Matches": (73.601 * at(v["loh_weight_lb"], gal) ** 0.684 + 12281) * to_2025(tank, 2014)})
    eur_kg = SRC["eurostat-trade"]["EUR_per_kg"]["730900 steel tanks"]["2025"]
    for gal in (50000, 289000):
        show(f"tank {gal} gal", {
            "DOE": at(t["loh_1998_cone_roof"], gal) * to_2025(tank, 1998),
            "EPA": at(t["epa_2021"], gal) * to_2025(tank, 2021),
            "Matches": 53.607 * gal ** 0.65 * to_2025(tank, 2014),
            "weight": at(t["loh_weight_lb"], gal) / 2.20462 * eur_kg * REC["usd_per_eur"]["2025"]})
    for gpm in (200, 1000):
        show(f"pump {gpm} gpm", {
            "DOE": at(p["loh_1998"], gpm) * to_2025(machine, 1998),
            "EPA": at(p["epa_2021"], gpm) * to_2025(machine, 2021)})
    show("exchanger 5000 ft2", {
        "DOE": at(x["loh_1998_cs"], 5000) * to_2025(hx, 1998),
        "Matches": 401.4 * 5000 ** 0.68 * to_2025(hx, 2014)})
    show("exchanger 13020 ft2, stainless tubes", {
        "DOE": at(x["loh_1998_cs"], 13020) * x["loh_factor_304_tubes"] * to_2025(hx, 1998),
        "Harris": x["harris_2013_316L_cs"][0][1] * to_2025(hx, 2013)})


def slopes():
    """How price grows with size, from EPA's averaged quotes alone."""
    for name, points in SRC["epa-wbs-2023"]["prices_2021_USD_by_size"].items():
        xs, ys = [math.log(a) for a, _ in points], [math.log(b) for _, b in points]
        mx, my = statistics.mean(xs), statistics.mean(ys)
        slope = sum((a - mx) * (b - my) for a, b in zip(xs, ys)) / sum((a - mx) ** 2 for a in xs)
        rest = [b - my - slope * (a - mx) for a, b in zip(xs, ys)]
        print(f"{name}: exponent {slope:.2f}, scatter {100 * math.expm1(statistics.stdev(rest)):.0f} %, {len(points)} sizes")


def factors():
    rows = sorted(SRC["wijoseno-2023"]["plants_total_and_equipment_cost_USD"], key=lambda r: r[2])
    for name, part in (("smallest", rows[:23]), ("largest", rows[-23:])):
        print(f"{name} 23 plants: median factor {statistics.median(t / e for _, t, e in part):.2f}")
    harris = SRC["harris-2013"]
    direct = 1 + sum(harris["table_5_3"]["additional direct, share of installed equipment"].values())
    indirect = 1 + sum(harris["table_5_3"]["indirect, share of total direct cost"].values())
    print(f"installed equipment to fixed capital: {direct:.3f} x {indirect:.2f} = {direct * indirect:.2f}")
    totals = harris["table_5_10_MUSD_2011"]
    for case, bought, fixed in zip(totals["case"], totals["purchased_equipment"], totals["fixed_capital"]):
        print(f"Harris case {case}: fixed capital / purchased equipment = {fixed / bought:.2f}")


if __name__ == "__main__":
    plants()
    factors()
    slopes()
    prices()
