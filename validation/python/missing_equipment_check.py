"""Checks missing-equipment-prices.json and missing-equipment-formulas.json, and recomputes missing-equipment-test.json by another route: chained yearly
index steps, logarithms in place of powers, every count from the stored rows. Standard library, under a second:
python3 validation/python/missing_equipment_check.py
"""
import json
import math
import pathlib
import re
import statistics as st

ROOT = pathlib.Path(__file__).resolve().parents[2]
COST = ROOT / "validation/data/cost"
load = lambda n: json.loads((COST / n).read_text())
DATA, BOOK, TEST, INDEX = load("missing-equipment-prices.json"), load("missing-equipment-formulas.json"), load("missing-equipment-test.json"), load("indexes.json")["series"]
OLD = {r["id"]: r for r in load("prices.json")["prices"]}
NEW = {r["id"]: r for r in DATA["prices"]}
F = {f["id"]: f for f in BOOK["formulas"]}
LICENCES = (ROOT / "src/data/LICENSES.md").read_text()
UNIT = {"gal": 0.003785411784, "ft2": 0.3048 ** 2, "m2": 1, "ft": 0.3048, "m": 1, "hp": 0.745699872, "kW": 1, "gpm": 0.003785411784 * 60, "cfm": 0.3048 ** 3 * 60, "lb/h": 0.45359237, "t/d": 1, "ton": 3.516853, "in": 0.0254}
EXT = BOOK["index_extension"]


def close(a, b, tol, what):
    assert abs(a - b) <= tol * abs(b), f"{what}: {a} against {b}"


def chain(series, year):
    mean, x = INDEX[series]["annual_mean"], 1.0
    if str(year) in EXT["annual_mean"]:
        x, year = mean["1996"] / EXT["annual_mean"][str(year)], 1996
    for y in range(year, 2025):
        x *= mean[str(y + 1)] / mean[str(y)]
    return x


now = lambda r: r["price"] / r["units_in_price"] * chain(r["index"], min(r["year"], 2025)) / (1.36 if r["basis"] == "installed" else 1)
power = lambda f, x: math.exp(math.log(F[f]["a"]) + F[f]["b"] * math.log(x)) * INDEX["WPU114"]["annual_mean"]["2025"] / F[f]["index_value"]

# 1. the records
for r in NEW.values():
    n = r["id"]
    assert r["kind"] == "A" and r["currency"] == "USD" and r["basis"] == "purchased" and r["where"] and r["group"], n
    assert n not in OLD, n
    assert r["source"] in DATA["sources"] or r["source"] == "prices.json", n
    close(r["size_SI"]["value"], r["size"]["value"] * UNIT[r["size"]["unit"]], 2e-4, n + " size")
    close(r["price_each"], r["price"] / r["units_in_price"], 1e-4, n + " price")
    if "year_not_printed" in r:
        a, b = r["year_not_printed"]["range"]
        assert a <= r["year"] <= b and b - a <= 3, n
    assert (r["evidence"] == "signed public contract") == ("tender" in r), n
    if r["family"] == "belt conveyor":
        close(r["size"]["value"], r["belt_width_ft"] * r["length_ft"], 1e-9, n)
close(NEW["humbird11-c-501-area"]["price"], OLD["humbird11-c-501"]["price"], 1e-12, "the conveyor of 2011")
for name, s in DATA["sources"].items():
    assert s["citation"] and s["link"].startswith("https://") and s["rights"], name
    assert f"`{name}`" in LICENCES, f"{name}: not in src/data/LICENSES.md"
for f in F.values():
    assert f["kind"] == "B" and f["source"] in DATA["sources"] and f["where"] and f["status"] in ("tested", "not tested") and f["range"][0] < f["range"][1], f["id"]
    text = f["money"]
    if text in EXT["values"]:
        close(f["index_value"], EXT["values"][text], 1e-9, f["id"])
close(F["refrigeration-epa"]["index_value"], st.fmean(EXT["values"]["July, August, September 1990"]), 1e-5, "third quarter of 1990")
# 2. the printed curves: two readings of figures and one sum of printed parts
close(43930 + 5.943 * 490000, 2.92e6, 0.03, "EPA Figure 1.12, right end")
close(43930 + 5.943 * 75000, 0.45e6, 0.10, "EPA Figure 1.12, left end")
close(math.exp(9.26 - 0.007 * 40 + 0.627 * math.log(100)), 140000, 0.06, "EPA Figure 2.5, 100 tons at 40 degF")
close(1474.189 / 2339.982, 0.63, 0.001, "centrifuge, printed share")
close(48569.361 / 64759.148, 0.75, 0.001, "dryer: 1 - 0.17 - 0.08 by the printed parts, not the printed 71 %")
# 3. eleven rows recomputed
rows = {(route, r["group"], r["id"]): r for route in ("formula", "real_prices") for r in TEST[route]["rows"]}
expected = {
    ("formula", "refrigeration units, air-cooled", "us11-ch-100"): math.exp(9.26 - 0.28) * 100 ** 0.627 * 358.37 / 124.0667,
    ("formula", "belt conveyors", "aden02-c-103"): 0.89 * power("conveyor-usbm", 480) * 0.304 * math.exp(0.33 * math.log(50)),
    ("formula", "belt conveyors", "us16-cv-36x80"): 0.89 * power("conveyor-usbm", 480) * 0.304 * math.exp(0.33 * math.log(80)),
    ("formula", "dryers", "mbi15-dryer"): power("dryer-usbm", 4.1 * 24),
    ("formula", "centrifuges", "davis18-cf-salt"): power("centrifuge-usbm", 25410 * 0.45359237 * 24 / 1000),
    ("formula", "thickeners", "aden02-thickener"): power("thickener-usbm", math.pi / 4 * (80 * 0.3048) ** 2 / 0.77),
    ("formula", "dust collectors, complete", "us18-dc-20000"): (2307 + 7.163 * 20000 / 7) * chain("WPU114", 1998)}
C = lambda kw: 10 ** (2.2897 + 1.3604 * math.log10(kw) - 0.1027 * math.log10(kw) ** 2) * chain("WPU114", 2001)
expected["formula", "compressors", "dutta15-k-201"] = C(3648 * 0.745699872 * 0.75)


def by_neighbours(target, others, exponent):
    """The accepted method again: slope by covariance when the others span a factor of 3, three nearest, geometric mean."""
    x, y = [math.log(s) for s, _ in others], [math.log(p) for _, p in others]
    b = st.covariance(x, y) / st.variance(x) if len(others) >= 3 and max(x) - min(x) >= math.log(3) else exponent
    near = sorted(range(len(x)), key=lambda i: abs(x[i] - math.log(target)))[:3]
    return math.exp(st.fmean(y[i] + b * (math.log(target) - x[i]) for i in near))


pt_ = lambda n: ((NEW.get(n) or OLD[n])["size_SI"]["value"], now(NEW.get(n) or OLD[n]))
boilers = ["aden02-boiler-752", "aden02-boiler-694", "aden02-boiler-434", "humbird11-m-803"]
turbines = ["dutta11-m-602", "davis15-m-811", "aden02-m-811", "epachp-turbine-500", "epachp-turbine-3000", "epachp-turbine-15000"]
chillers = [r["id"] for r in NEW.values() if r["family"] == "refrigeration unit"]
for n in boilers:
    expected["real_prices", "solid-fuel boiler", n] = by_neighbours(pt_(n)[0], [pt_(o) for o in boilers if o != n], 0.6)
for n in turbines[:3]:
    expected["real_prices", "steam turbine-generator", n] = by_neighbours(pt_(n)[0], [pt_(o) for o in turbines if o != n], 0.6)
for n in chillers:
    expected["real_prices", "refrigeration unit", n] = by_neighbours(pt_(n)[0], [pt_(o) for o in chillers if o != n], 0.6)
expected["real_prices", "belt filter press", "epa-belt-press-3"] = pt_("aden02-s-102")[1] * 2 ** 0.8
for key, x in expected.items():
    real = now(NEW.get(key[2]) or OLD[key[2]])
    close(rows[key]["predicted"], x, 2e-4, " ".join(key))
    close(rows[key]["real"], real, 2e-4, " ".join(key))
    close(1 + rows[key]["error"], x / real, 2e-4, " ".join(key))
# 4. every count and verdict
for route in ("formula", "real_prices"):
    for g, c in TEST[route]["groups"].items():
        mine = [r for r in TEST[route]["rows"] if r["group"] == g]
        e = [r["error"] for r in mine if r["counted"]]
        inside = sum(0.625 <= 1 + x <= 2.5 for x in e)
        assert (c["prices"], c["left_out"]) == (len(e), len(mine) - len(e)), g
        if e:
            assert inside == c["inside_60"] and sum(abs(x) <= 0.3 for x in e) == c["within_30"], g
            close(st.median(abs(x) for x in e), c["median_abs_error"], 1e-4, g)
        want = "too few to judge" if len(e) < 5 else "does not pass" if inside < 0.8 * len(e) else "passes"
        assert c["verdict"].startswith(want), g
# 5. the plants: the share of the boiler and turbine lines, from the printed lists
plants = load("plant-totals.json")["plants"]
for name, p in plants.items():
    items = [i for i in p["items"] if i["area"] not in p["not_in_the_total"]]
    share = sum(i["purchased"] for i in items if i["id"] in ("M-803", "M-811")) / sum(i["purchased"] for i in items)
    close(TEST["after_the_run"]["plants"][name]["boilers and turbines alone"]["share_of_equipment_cost"], share, 1e-4, name)
# 6. the worked example of docs/COST_METHOD.md, section 18: a boiler of 250 t/h
page = (ROOT / "docs/COST_METHOD.md").read_text().split("## 18. Boilers")[1]
moved = [now(NEW.get(n) or OLD[n]) * math.exp(0.6 * math.log(250000 / pt_(n)[0])) / 1e6 for n in ("humbird11-m-803", "aden02-boiler-694", "aden02-boiler-434")]
for x in [now(NEW.get(n) or OLD[n]) / 1e6 for n in boilers] + moved + [math.exp(st.fmean(map(math.log, moved)))]:
    assert f"{x:.2f}" in page, f"{x:.2f} is not in the worked example"
close(by_neighbours(250000, [pt_(n) for n in boilers], 0.6) / 1e6, math.exp(st.fmean(map(math.log, moved))), 1e-9, "the three nearest")
print(f"{len(NEW)} prices, {len(F)} formulas, {len(DATA['sources'])} sources, {len(expected)} rows recomputed, all counts: no problems")
