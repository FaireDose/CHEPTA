"""Checks compressor-crusher-prices.json and -formulas.json, and recomputes compressor-crusher-test.json by another route: chained yearly index steps,
formulas written out again, every count from the stored rows, the worked examples of docs/COST_METHOD.md. Standard library, under a second:
python3 validation/python/compressors_crushers_check.py
"""
import json
import math
import pathlib
import statistics as st

ROOT = pathlib.Path(__file__).resolve().parents[2]
COST = ROOT / "validation/data/cost"
load = lambda n: json.loads((COST / n).read_text())
DATA, BOOK, TEST, INDEX = load("compressor-crusher-prices.json"), load("compressor-crusher-formulas.json"), load("compressor-crusher-test.json"), load("indexes.json")
ARMY = load("ep-1110-1-8-2016-rows.json")
NEW = {r["id"]: r for r in DATA["prices"]}
OLD = {r["id"]: r for r in load("prices.json")["prices"]}
LATER = {r["id"]: r for r in load("missing-equipment-prices.json")["prices"]}
TENDER = {r["id"] for r in load("tender-prices.json")["prices"]}
F = {f["id"]: f for f in BOOK["formulas"]}
LICENCES = (ROOT / "src/data/LICENSES.md").read_text()
UNIT = {"hp": 0.745699872, "kW": 1, "kBtu/h": 0.29307107, "cfm": 0.3048 ** 3 * 60}
E = math.exp
L = math.log


def close(a, b, tol, what):
    assert abs(a - b) <= tol * abs(b), f"{what}: {a} against {b}"


def chain(series, year):
    mean, x = INDEX["series"][series]["annual_mean"], 1.0
    for y in range(year, 2025):
        x *= mean[str(y + 1)] / mean[str(y)]
    return x


now = lambda r: r["price"] / r["units_in_price"] * chain(r["index"], min(r["year"], 2025))

# 1. the records
for n, r in NEW.items():
    assert r["kind"] == "A" and r["currency"] == "USD" and r["basis"] == "purchased" and r["where"] and r["group"] and r["includes"], n
    assert n not in OLD and n not in LATER and n not in TENDER, n
    assert r["source"] in DATA["sources"], n
    close(r["size_SI"]["value"], r["size"]["value"] * UNIT[r["size"]["unit"]], 2e-4, n + " size")
    close(r["price_each"], r["price"] / r["units_in_price"], 1e-4, n + " price")
    assert not (r["counted"] and "not printed" in r["units_basis"]), f"{n}: counted without a printed number"
    assert (r["evidence"] == "signed public contract") == (r["source"] == "usaspending"), n
for name, s in DATA["sources"].items():
    assert s["citation"] and s["link"].startswith("https://") and s["rights"], name
    assert f"`{name}`" in LICENCES, f"{name}: not in src/data/LICENSES.md"
for f in F.values():
    assert f["kind"] == "B" and f["source"] in DATA["sources"] and f["where"] and f["money"] and f["range"][0] < f["range"][1], f["id"]
taken = [r["award"] for r in DATA["number_not_printed"]] + [r["link"].split("AWD_")[1] for r in NEW.values() if "link" in r]
assert len(set(taken)) == len(taken), "a contract stands twice"
close(st.median(c / h for h, c in BOOK["cfm_per_hp"]["pairs"]), BOOK["cfm_per_hp"]["screw"], 0.01, "cfm per hp")

# 2. the formulas against the tables printed beside them
eta = lambda a, b, c, q: a * L(q) ** 2 + b * L(q) + c
fixed, variable = (-0.00928, 0.139, 0.271), (-0.0155, 0.216, 0.00905)
doe = lambda k, e, v: k * (4.72 * v + 2500 + (136.88 * v + 10000) * eta(*e, 0.3048 ** 3 * 1000 / 60 * v) ** 3)
vhk = lambda k, e, q: k * 0.55 * (10 * q + 2500 + (290 * q + 10000) * eta(*e, q) ** 3)
for v, usd in ((10, 3024), (50, 5506), (200, 13877), (1000, 62159), (5000, 304004)):
    close(doe(0.820, fixed, v), usd, 0.005, f"DOE Table IV.21, EL 3, {v} cfm")
for v, usd in ((10, 3742), (100, 10883), (1000, 90093), (5000, 415616)):
    close(doe(1.302, variable, v), usd, 0.006, f"DOE Table IV.22, EL 3, {v} cfm")
for q, eur in ((7.5, 2324), (120, 11401), (960, 84493)):
    close(vhk(1, fixed, q), eur, 0.005, f"EU Table 2-2, d = 0, {q} l/s")
for q, eur in ((7.5, 2679), (120, 15027), (960, 114432)):
    close(vhk(1.5, variable, q), eur, 0.006, f"EU Table 2-4, d = 0, {q} l/s")
free = lambda kw: E(0.01 + 0.50 * L(44.1) ** 1.30 + 2.45 * L(100 * kw) ** 0.51)
close(free(13.5), 13927, 0.002, "EU 2017, Table 41")
for v, usd in ((5, 588), (25, 1969), (100, 5576)):
    close(175.51 * v ** 0.751, usd, 0.002, f"DOE Table IV.25, EL 3, {v} cfm")

# 3. rows recomputed
rows = {(route, r["group"], r["id"]): r for route in ("formula", "real_prices") for r in TEST[route]["rows"]}
usd15, usd14, eur16 = chain("WPU114", 2015), chain("WPU114", 2014), chain("C2813", 2016) * INDEX["usd_per_eur"]["annual_mean"]["2025"]
expected = {}
for n, r in NEW.items():
    x = r["size"]["value"]
    if r["family"] == "screw compressor, lubricated":
        v = r.get("flow_cfm", 4.7 * x)
        expected["formula", "screw compressors, lubricated", n] = usd15 * (doe(0.820, fixed, v) if r["flow_control"] == "fixed" else doe(1.302, variable, v))
    elif r["family"] == "screw compressor, oil-free":
        expected["formula", "screw compressors, oil-free", n] = eur16 * free(r["size_SI"]["value"])
    elif r["family"] == "piston compressor":
        expected["formula", "piston compressors, small", n] = usd15 * 175.51 * (3.14 * x) ** 0.751
    elif r["family"] == "gas hot-water boiler":
        expected["formula", "gas hot-water boilers", n] = usd14 * 1.39 * (14.229 * x + 4907.5 if r["condensing"] else 8.2005 * x + 4727.5)
army = {r["id"]: r for r in ARMY["rows"]}
plain = lambda n: army[n]["list_price_back_calculated_USD"] * 0.925 * chain("WPU114", 2013)
for n, x in (("S30TS009", 600), ("S30TS010", 1100)):
    expected["formula", "impact crushers", n] = 0.20 * 5461.968 * (x * 0.90718474 * 16) ** 0.609 * 358.37 / 102.2
for n, flow, feet in (("S30KB014", 480, 100), ("L30KJ002", 192, 60), ("S30KJ004", 320, 100)):
    expected["formula", "belt conveyors", n] = 0.89 * 4728.36 * flow ** 0.287 * 0.304 * feet ** 0.33 * 358.37 / 104.7


def by_neighbours(target, others, exponent):
    """The accepted method again: slope by covariance when the others span a factor of 3, three nearest, geometric mean."""
    x, y = [L(s) for s, _ in others], [L(p) for _, p in others]
    b = st.covariance(x, y) / st.variance(x) if len(others) >= 3 and max(x) - min(x) >= L(3) else exponent
    near = sorted(range(len(x)), key=lambda i: abs(x[i] - L(target)))[:3]
    return E(st.fmean(y[i] + b * (L(target) - x[i]) for i in near)), b


point = lambda n: (lambda r: (r["size_SI"]["value"], now(r), r.get("group", r["source"])))(NEW.get(n) or OLD.get(n) or LATER[n])
AIR = [n for n, r in NEW.items() if r["family"] == "screw compressor, lubricated" and r["counted"]] + ["humbird11-m-507", "humbird11-m-904"]
GAS = ["netl23-co2-recip", "redtrail-c-201", "dutta15-k-201", "dutta15-k-412", "dutta15-k-442"]
for family, names in (("plant air compressors, electric, 7 to 9 bar", AIR[:-2]), ("reciprocating gas compressors", GAS[:3])):
    pool = AIR if "air" in family else GAS
    for n in names:
        me = point(n)
        expected["real_prices", family, n] = by_neighbours(me[0], [point(o)[:2] for o in pool if point(o)[2] != me[2]], 0.6)[0]
cake = {"H13DC001": 40, "H13DC002": 97, "H13DC003": 97, "H13DC004": 200, "H13EV001": 25, "H13EV003": 115, "H13EV004": 180, "H13EV005": 270}
for n, x in cake.items():
    expected["real_prices", "filter presses, plate type, stationary", n] = by_neighbours(x, [(cake[o], plain(o)) for o in cake if o[:5] != n[:5]], 0.8)[0]
for key, x in expected.items():
    n = key[2]
    real = now(NEW[n]) if n in NEW else now(OLD.get(n) or LATER[n]) if n in OLD or n in LATER else plain(n)
    close(rows[key]["predicted"], x, 2e-4, " ".join(key))
    close(rows[key]["real"], real, 2e-4, " ".join(key))
    close(1 + rows[key]["error"], x / real, 2e-4, " ".join(key))

# 4. every count and verdict
for route in ("formula", "real_prices"):
    for g, c in TEST[route]["groups"].items():
        mine = [r for r in TEST[route]["rows"] if r["group"] == g]
        e = [r["error"] for r in mine if r["counted"]]
        assert not any(r["counted"] and r["outside_limits"] for r in mine), g
        inside = sum(0.625 <= 1 + x <= 2.5 for x in e)
        assert (c["prices"], c["left_out"]) == (len(e), len(mine) - len(e)), g
        if e:
            assert inside == c["inside_60"] and sum(abs(x) <= 0.3 for x in e) == c["within_30"], g
            close(st.median(abs(x) for x in e), c["median_abs_error"], 1e-4, g)
        want = "too few to judge" if len(e) < 5 else "does not pass" if inside < 0.8 * len(e) else "passes"
        assert c["verdict"].startswith(want), g

# 5. the worked examples of docs/COST_METHOD.md, section 19
page = (ROOT / "docs/COST_METHOD.md").read_text().split("## 19. Compressors")[1]
for name, pool, kw in (("air, 100 kW", AIR, 100), ("process gas, reciprocating, 1 MW", GAS, 1000), ("air, 1 MW", AIR, 1000)):
    price, b = by_neighbours(kw, [point(n)[:2] for n in sorted(pool)], 0.6)  # two contracts of 40 hp tie: the first id is taken, as in price_test.py
    close(TEST["after_the_run"]["examples"][name]["price"], price, 2e-4, name)
    assert f"{b:.3f}" in page and f"{round(price, -2):,.0f}" in page, f"{name}: {b:.3f}, {price:,.0f} not in the worked example"
close(TEST["after_the_run"]["examples"]["air, 100 kW, by the DOE formula"]["price"], usd15 * doe(0.820, fixed, 100 / 0.745699872 * 4.7), 2e-4, "100 kW by the formula")
print(f"{len(NEW)} prices, {len(DATA['number_not_printed'])} contracts without a number, {len(F)} formulas, {len(DATA['sources'])} sources, {len(expected)} rows recomputed, all counts: no problems")
