"""Checks published-formulas.json and recomputes published-formula-test.json by another route: natural logarithms, chained yearly index steps, metric
forms of the Guthrie formulas, and every count from the stored rows. Standard library, under a second: python3 validation/python/published_formulas_check.py
"""
import json
import math
import pathlib
import statistics as st

ROOT = pathlib.Path(__file__).resolve().parents[2]
COST = ROOT / "validation/data/cost"
load = lambda n: json.loads((COST / n).read_text())
BOOK, TEST, INDEX = load("published-formulas.json"), load("published-formula-test.json"), load("indexes.json")["series"]
PRICE = {r["id"]: r for n in ("prices.json", "tender-prices.json") for r in load(n)["prices"]}
F = {f["id"]: f for f in BOOK["formulas"]}
ROW = {r["id"]: r for p in ("us", "ukraine") for r in TEST[p]["rows"]}


def close(a, b, tol=2e-5, what=""):
    assert abs(a - b) <= tol * abs(b), f"{what}: {a} against {b}"


def chain(series, year):
    x = 1.0
    for y in range(year, 2025):
        x *= INDEX[series]["annual_mean"][str(y + 1)] / INDEX[series]["annual_mean"][str(y)]
    return x


def K(name, s):
    """exp(ln 10 K1 + K2 ln s + K3 (ln s)^2 / ln 10)."""
    a, b, c = F[name]["K"]
    return math.exp(math.log(10) * a + b * math.log(s) + c * math.log(s) ** 2 / math.log(10))


# 1. the records: every source is named, values come only from CC BY papers, each formula has a second reading (or says it has none)
licences = (ROOT / "src/data/LICENSES.md").read_text()
for name, s in BOOK["sources"].items():
    assert s["citation"] and s["link"].startswith("https://") and s["licence"], name
    assert f"`{name}`" in licences, f"{name}: not in src/data/LICENSES.md"
    assert s["use"] != "values" or s["licence"].startswith("CC BY"), f"{name}: values without a CC BY licence"
    assert "NC" not in s["licence"] and "ND" not in s["licence"], name
for f in F.values():
    assert f["kind"] == "G" and BOOK["sources"][f["source"]]["use"] == "values" and f["where"], f["id"]
    assert all(c in BOOK["sources"] and c != f["source"] for c in f["checked_against"]), f["id"]
    assert f["checked_against"] or f["role"] == "other", f"{f['id']}: a main formula without a second reading"

# 2. the worked numbers printed in the two student reports, to the last printed digit
close(math.exp(math.log(10) * 5.008339735) * 3.484299751 * 3.1, 1101075.094, 1e-6, "nylon report, purchased = base x FP x FM")
close(K("tank", 48.11), 39036, 1e-4, "CERES, tank of 48.11 m3")
close(K("tank", 3141.59), 169327, 1e-4, "CERES, tank of 3,141.59 m3")
close(K("vessel", 11.26), 12240, 1e-3, "CERES, tower of 11.26 m3")
close(K("trays-module", 1.82), 1375, 2e-3, "CERES, tray of 1.82 m2")
close(K("compressor", 74.57), 29993, 1e-3, "CERES, compressor of 74.57 kW")
close(K("exchanger-fixed", 7.915357552), 15288.60865, 1e-6, "nylon report, exchanger of 7.9 m2")

# 3. twelve prices from the raw records
usd = lambda r: r["price_each"] / (r["tender"]["rate_to_USD"] if "tender" in r else 1) * chain(r["index"], min(r["year"], 2025)) / (1.36 if r["basis"] == "installed" else 1)
fp = lambda bar, d: max(1, ((bar + 1) * d / (1700 - 1.2 * (bar + 1)) + 0.00315) / 0.0063)
diameter = lambda v: (6 * v / (5 * math.pi)) ** (1 / 3)  # 3 pi/4 + pi/12 = 5 pi/6
gauge = lambda bar: math.exp(math.log(10) * (0.03881 - 0.11272 * math.log10(bar) + 0.08183 * math.log10(bar) ** 2))
size = lambda n: PRICE[n]["size_SI"]["value"]
metric = lambda a, b, c, d, h: a / 0.3048 ** (b + c) * d ** b * h ** c * 1638.2 / 280  # D and H in m
C72, C75, C14 = (chain(s, 2001) for s in ("WPU1072", "WPU1075", "WPU114"))
H = 76 * 0.3048
expected = {
    "epa-vessel-cs-plint-2000": K("vessel", size("epa-vessel-cs-plint-2000")) * fp(10, diameter(size("epa-vessel-cs-plint-2000"))) * C72,
    "epa-shell-ss-4318": K("vessel", size("epa-shell-ss-4318")) * 3.1 * C72,
    "harris13-a-v-302a": K("vessel", size("harris13-a-v-302a")) * 3.1 * fp(3500 * 0.0689475729, diameter(size("harris13-a-v-302a"))) * C72,
    "wooley99-h-504": K("exchanger-floating", size("wooley99-h-504")) * 1.81 * C75,
    "wooley99-h-505": K("exchanger-fixed", size("wooley99-h-505")) * 1.81 * C75,
    "harris13-b-e-306": K("exchanger-fixed", size("harris13-b-e-306")) * 2.7 * C75,
    "wooley99-m-401": K("compressor", size("wooley99-m-401") * 0.75) * C14,
    "humbird11-p-912": K("pump", 20 * 0.745699872) * 1.5 * C14,
    "humbird11-t-914": K("tank", size("humbird11-t-914")) * C72,
    "ua26-hx-53p9": K("exchanger-fixed", 53.9) * 1.35 * gauge(PRICE["ua26-hx-53p9"]["design_pressure"]["bar"]) * C75,
    "ua24-pv-200": K("vessel", 200) * fp(18, diameter(200)) * C72,
    "wooley99-d-501": (metric(101.9, 1.066, 0.802, 13.5 * 0.3048, H) * 3.67 + metric(4.7, 1.55, 1, 13.5 * 0.3048, H) * 2.7) * chain("WPU1072", 2018)}
for name, x in expected.items():
    close(ROW[name]["formula"], x, 1e-4, name)
    close(ROW[name]["real"], usd(PRICE[name]), 1e-4, name)
    close(ROW[name]["error"] + 1, x / usd(PRICE[name]), 1e-4, name)

contract = next(r for r in TEST["after_the_run"]["us_federal_contracts"] if r["id"] == "us11-pv-259gal")
close(contract["formula"], K("vessel", size("us11-pv-259gal")) * 3.1 * fp(1500 * 0.0689475729, 23 * 0.0254) * C72, 1e-4, "the vessel of 1,500 psi")

# 4. every count from the rows
for place in ("us", "ukraine"):
    for g, c in TEST[place]["groups"].items():
        e = [r["error"] for r in TEST[place]["rows"] if r["group"] == g and not r["outside_limits"]]
        assert len(e) == c["prices"], g
        if e:
            assert sum(0.625 <= 1 + x <= 2.5 for x in e) == c["inside_60"], g
            assert sum(abs(x) <= 0.3 for x in e) == c["within_30"], g
            close(st.median(abs(x) for x in e), c["median_abs_error"], 1e-4, g)
            assert not c["verdict"].startswith("passes") or c["inside_60"] >= 0.8 * c["prices"] and c["prices"] >= 5, g
# 5. the worked example of docs/COST_METHOD.md, section 17
page = (ROOT / "docs/COST_METHOD.md").read_text().split("## 17. Published formulas")[1]
shell, trays = metric(101.9, 1.066, 0.802, 2, 22) * 280 / 1638.2, metric(4.7, 1.55, 1, 2, 22) * 280 / 1638.2
y2018 = (shell * 3.67 + trays * 2.7) * 1638.2 / 280
for x in (shell, shell * 3.67, trays, trays * 2.7, y2018, y2018 * chain("WPU1072", 2018)):
    assert f"{x:,.0f}" in page, f"{x:,.0f} is not in the worked example"
assert TEST["frozen"] is True
print(f"{len(F)} formulas, {len(BOOK['sources'])} sources, 7 worked numbers of the reports, {len(expected)} prices recomputed, all counts, the worked example: no problems")
