"""Recomputes the evidence tables of proposal 0032 from the search record of 2026-12-23, corrected by the second
reading of step C1 (validation/data/cost/): the EPA prices are installed prices, and the Harris exchanger is four units.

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
COST = ROOT / "validation/data/cost"
C1 = {r["id"]: r for r in json.loads((COST / "prices.json").read_text())["prices"]}
COOLER = C1["harris13-b-e-306"]  # 3,255 ft2, 63,900 USD of 2012
# EPA's prices hold delivery, installation and the contractor's profit; its manual prints the average multiplier only
EPA_INSTALLED = json.loads((COST / "sources.json").read_text())["sources"]["epa-wbs-2023"]["installation_multiplier"]["average"]
LOH = json.loads((ROOT / "validation/data/searches/2026-12-24-cost-prices-c1.json").read_text())["comparison_only"]["loh_1998_exchanger_ft2"]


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
    hx_index = json.loads((COST / "indexes.json").read_text())["series"][hx]["annual_mean"]
    v, t, p, x = (ITEMS[k] for k in ("cs_vessel_gal", "cs_tank_gal", "pump_gpm", "exchanger_ft2"))
    for gal in (1400, 5000):
        show(f"vessel {gal} gal", {
            "DOE": at(v["loh_1998_150psig"], gal) * to_2025(tank, 1998),
            "EPA": at(v["epa_2021_ss_internals"], gal) / EPA_INSTALLED * to_2025(tank, 2021),
            "Matches": (73.601 * at(v["loh_weight_lb"], gal) ** 0.684 + 12281) * to_2025(tank, 2014)})
    eur_kg = SRC["eurostat-trade"]["EUR_per_kg"]["730900 steel tanks"]["2025"]
    for gal in (50000, 289000):
        show(f"tank {gal} gal", {
            "DOE": at(t["loh_1998_cone_roof"], gal) * to_2025(tank, 1998),
            "EPA": at(t["epa_2021"], gal) / EPA_INSTALLED * to_2025(tank, 2021),
            "Matches": 53.607 * gal ** 0.65 * to_2025(tank, 2014),
            "weight": at(t["loh_weight_lb"], gal) / 2.20462 * eur_kg * REC["usd_per_eur"]["2025"]})
    for gpm in (200, 1000):
        show(f"pump {gpm} gpm", {
            "DOE": at(p["loh_1998"], gpm) * to_2025(machine, 1998),
            "EPA": at(p["epa_2021"], gpm) / EPA_INSTALLED * to_2025(machine, 2021)})
    show("exchanger 5000 ft2", {
        "DOE": at(x["loh_1998_cs"], 5000) * to_2025(hx, 1998),
        "Matches": 401.4 * 5000 ** 0.68 * to_2025(hx, 2014)})
    area = COOLER["size"]["value"]
    show(f"exchanger {area} ft2, stainless tubes", {
        "DOE": at(LOH, area) * x["loh_factor_304_tubes"] * to_2025(hx, 1998),
        "Harris": COOLER["price"] * hx_index["2025"] / hx_index[str(COOLER["year"])]})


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


def phases():
    """Plant factor by phase, from the fractions of the EIA guide, and its test on 92 fluid plants."""
    table = SRC["eia-2015"]["fraction_of_delivered_equipment"]
    outside = ("buildings", "yard", "service facilities")
    real = [t / e for _, t, e in SRC["wijoseno-2023"]["plants_total_and_equipment_cost_USD"]]
    for i, phase in enumerate(table["order"]):
        direct = {k: v[i] for k, v in table["direct"].items()}
        indirect = sum(v[i] for v in table["indirect"].values())
        extras = sum(v[i] for v in table["fee and contingency"].values())
        base = sum(direct.values()) + indirect
        new_site = base + extras
        inside = (base - sum(direct[k] for k in outside)) * (1 + extras / base)
        print(f"{phase}: new site {new_site:.2f}, existing site {inside:.2f}")
    for name, f in (("existing site", inside), ("new site", new_site)):
        print(f"fluid, {name}, {f:.2f}: {sum(abs(f / x - 1) <= 0.30 for x in real)} of {len(real)} plants within 30 %")


def shell_weight(volume_m3, pressure_pa=8.6e5):
    """kg of a carbon steel vessel, length 2 D, 1.5 mm corrosion, 15 % for nozzles and supports."""
    d = (2 * volume_m3 / math.pi) ** (1 / 3)
    wall = max(pressure_pa * d / 2 / (138e6 * 0.85 - 0.6 * pressure_pa) + 0.0015, 0.006)
    return (2 * math.pi * d * d + 2 * 1.09 * d * d) * wall * 7850 * 1.15


def exchanger_built_up():
    """Blind test: a 3,255 ft2 exchanger from weights and trade prices, against the printed 63,900 USD of 2012.

    Assumed: tubes 19.05 x 1.65 mm, 6.1 m, one shell, 10 bar. EPA's vessel pressure (8.6 bar) is assumed too: no EPA
    document prints it. EPA's vessel prices are divided by its average installation multiplier.
    """
    index = json.loads((COST / "indexes.json").read_text())
    tank = index["series"]["WPU1072"]["annual_mean"]
    year = str(COOLER["year"])
    points = SRC["epa-wbs-2023"]["prices_2021_USD_by_size"]["Carbon Steel Pressure Vessels - Plastic Internals (gal)"]
    xs = [math.log(shell_weight(g * 0.00378541)) for g, _ in points]
    ys = [math.log(p / EPA_INSTALLED) for _, p in points]
    mx, my = statistics.mean(xs), statistics.mean(ys)
    slope = sum((a - mx) * (b - my) for a, b in zip(xs, ys)) / sum((a - mx) ** 2 for a in xs)
    od, wall, length, area = 0.01905, 0.00165, 6.1, COOLER["size"]["value"] * 0.09290304
    tubes = area / (math.pi * od * length)
    tube_kg = math.pi * (od - wall) * wall * 8000 * tubes * length
    d = 1.05 * math.sqrt(tubes * 0.866 * (1.25 * od) ** 2 * 4 / math.pi)
    t = max(1e6 * d / 2 / (138e6 * 0.85 - 0.6e6) + 0.003, 0.0095)
    body_kg = (math.pi * d * t * (length + 1.6 * d) * 7850 * 1.25
               + 2 * math.pi / 4 * (1.12 * d) ** 2 * max(0.03, 0.045 * d) * 7850
               + length / (0.45 * d) * math.pi / 4 * d * d * 0.75 * 0.0095 * 7850)
    body = math.exp(my + slope * (math.log(body_kg) - mx)) * tank[year] / tank["2021"]
    trade = {p["code"]: p["years"][year]["EUR_per_kg"] for p in json.loads((COST / "trade-prices.json").read_text())["products"]}
    for kind, code in (("welded", "730640"), ("seamless", "730441")):
        total = tube_kg * trade[code] * index["usd_per_eur"]["annual_mean"][year] + body
        print(f"exchanger built up, {kind} tubes: {total:,.0f} USD of {year}, {100 * (total / COOLER['price'] - 1):+.0f} %")


if __name__ == "__main__":
    plants()
    factors()
    phases()
    slopes()
    exchanger_built_up()
    prices()
