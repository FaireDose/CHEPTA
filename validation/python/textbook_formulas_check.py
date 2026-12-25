"""Checks textbook-formulas.json and recomputes textbook-formula-test.json by another route: chained yearly index steps, formulas written out again,
every count from the stored rows, the worked example of docs/COST_METHOD.md. Standard library, under a second:
python3 validation/python/textbook_formulas_check.py
"""
import json
import math
import pathlib
import statistics as st

ROOT = pathlib.Path(__file__).resolve().parents[2]
COST = ROOT / "validation/data/cost"
load = lambda n: json.loads((COST / n).read_text())
BOOK, TEST, INDEX = load("textbook-formulas.json"), load("textbook-formula-test.json"), load("indexes.json")["series"]
OLD = {r["id"]: r for r in load("prices.json")["prices"]}
NEW = {r["id"]: r for r in load("compressor-crusher-prices.json")["prices"]}
SILENT = {r["award"]: r for r in load("compressor-crusher-prices.json")["number_not_printed"]}
FIRST = load("published-formulas.json")
LICENCES = (ROOT / "src/data/LICENSES.md").read_text()
F = {f["id"]: f for f in BOOK["formulas"]}


def close(a, b, tol, what):
    assert abs(a - b) <= tol * abs(b), f"{what}: {a} against {b}"


def chain(series, year):
    mean, x = INDEX[series]["annual_mean"], 1.0
    for y in range(year, 2025):
        x *= mean[str(y + 1)] / mean[str(y)]
    return x


# 1. the records
S = BOOK["sources"]
for f in F.values():
    assert f["kind"] == "G" and f["book"] == "Turton" and len(f["K"]) == 3 and f["where"] and f["range_from"], f["id"]
    assert S[f["source"]]["licence"].startswith("CC BY") and "NC" not in S[f["source"]]["licence"], f"{f['id']}: the values must come from a CC BY paper"
    assert f["checked_against"] and f["source"] not in f["checked_against"], f["id"]
    assert all(c in S or c in FIRST["sources"] for c in f["checked_against"]), f["id"]
    assert f["status"] in ("judged", "shown, not judged", "not tested") and (f["status"] != "shown, not judged" or f["why_not_judged"]), f["id"]
for name, s in S.items():
    assert s["citation"] and s["link"].startswith("https://") and s["licence"] and f"`{name}`" in LICENCES, f"{name}: source or licence line"
before = [f["id"] for f in FIRST["formulas"] if f["family"] == "module"]
assert not set(F) & set(before)
assert BOOK["book"]["rows_before"] == len(before) and BOOK["book"]["rows_added"] == len(F) and BOOK["book"]["rows_now"] == len(before) + len(F), "rows of the book"

# 2. the constants against the forms printed elsewhere
cost = lambda K, x: math.exp(math.log(10) * (K[0] + math.log10(x) * (K[1] + math.log10(x) * K[2])))
for x in (1, 5, 30):
    close(cost(F["crystallizer"]["K"], x) / x, cost((4.5097, -0.8269, 0.1344), x), 1e-9, "crystallizer: the cost per m3 printed in ghaebi-2025")
for x in (1, 10, 100):
    close(cost(F["fan-radial"]["K"], x), cost(F["fan-radial"]["exact_elsewhere"], x), 0.04, "fan: rounded against exact constants")

# 3. the compressor: tables, then the customer's price in another form: price * m1 + baseline * (m0 - m1)
W = BOOK["compressor_to_customer"]
ETA = {"fixed": (-0.00928, 0.139, 0.271), "variable": (-0.0155, 0.216, 0.00905)}


def maker(kind, v, d=0.0):
    ln = math.log(v * 0.3048 ** 3 * 1000 / 60)
    a, b, c = ETA[kind]
    e = a * ln * ln + b * ln + c
    e += (1 - e) * d / 100
    return {"fixed": 0.820, "variable": 1.302}[kind] * (4.72 * v + 2500 + (136.88 * v + 10000) * e ** 3)


for kind in ETA:
    for v, b, p in zip(W["flow_cfm"], W[kind]["baseline"], W[kind]["EL3"]):
        close(maker(kind, v, W[kind]["d_baseline"]), b, 0.007, f"{kind}, baseline, {v} cfm")
        close(maker(kind, v), p, 0.005, f"{kind}, EL 3, {v} cfm")


def customer(kind, v):
    m0, m1 = (1.44, 1.29) if v < 500 else (1.40, 1.26)
    return (maker(kind, v) * m1 + maker(kind, v, W[kind]["d_baseline"]) * (m0 - m1)) / 1.0711


# 4. rows
rows = {(part, r["id"]): r for part in ("judged", "shown", "other_countries", "compressors") for r in TEST[part]["rows"]}
now = lambda r: r["price"] / r["units_in_price"] * chain(r["index"], min(r["year"], 2025))
expected = {}
for n in ("humbird11-f-301", "humbird11-f-302", "humbird11-f-303", "humbird11-f-401", "humbird11-f-402", "humbird11-f-403"):
    expected["judged", n] = (3.1 * cost((4.1052, 0.5320, -0.0005), OLD[n]["size_SI"]["value"]) * chain("WPU1072", 2001), now(OLD[n]))
expected["judged", "harris13-a-b-201"] = (cost((3.54, -0.35, 0.45), OLD["harris13-a-b-201"]["size_SI"]["value"] / 3600) * chain("WPU114", 2001), now(OLD["harris13-a-b-201"]))
expected["shown", "harris13-a-h-401a"] = (cost((7.3488, -1.1666, 0.2028), 17584) * chain("WPU114", 2001), now(OLD["harris13-a-h-401a"]))
for n in ("wooley99-h-512", "wooley99-h-301", "wooley99-h-302"):
    expected["shown", n] = (2.45 * cost((4.6656, -0.1557, 0.1547), OLD[n]["size_SI"]["value"]) * chain("WPU1075", 2001), now(OLD[n]))
for n, r in NEW.items():
    if r["family"] == "screw compressor, lubricated" and r["counted"]:
        expected["compressors", n] = (customer(r["flow_control"], r.get("flow_cfm", 4.7 * r["size"]["value"])) * chain("WPU114", 2015), now(r))
for n, r in SILENT.items():
    hp = r["value"] / (0.745699872 if r["unit"] == "kW" else 1)
    expected["compressors", n] = (customer("fixed", r.get("flow_cfm") or 4.7 * hp) * chain("WPU114", 2015), r["price"] * chain("WPU114", min(r["year"], 2025)))
for key, (x, real) in expected.items():
    close(rows[key]["predicted"], x, 3e-4, " ".join(key))
    close(rows[key]["real"], real, 3e-4, " ".join(key))
    close(1 + rows[key]["error"], x / real, 3e-4, " ".join(key))

# 5. every count and verdict
for part in ("judged", "shown", "other_countries", "compressors"):
    for g, c in TEST[part]["groups"].items():
        mine = [r for r in TEST[part]["rows"] if r["group"] == g]
        e = [r["error"] for r in mine if r["counted"]]
        inside = sum(0.625 <= 1 + x <= 2.5 for x in e)
        assert (c["prices"], c["left_out"]) == (len(e), len(mine) - len(e)), g
        if e:
            assert inside == c["inside_60"], g
            close(st.median(abs(x) for x in e), c["median_abs_error"], 1e-4, g)
        want = "too few to judge" if len(e) < 5 else "does not pass" if inside < 0.8 * len(e) else "passes" if len({r["source"] for r in mine if r["counted"]}) > 1 else "passes, one source"
        assert c["verdict"] == want, g

# 6. the worked example of docs/COST_METHOD.md, section 20: 75 hp, 350 cfm, fixed speed
page = (ROOT / "docs/COST_METHOD.md").read_text().split("## 20. ")[1]
p, b, c = maker("fixed", 350), maker("fixed", 350, -49), customer("fixed", 350)
for x in (p, b, c, c * chain("WPU114", 2015)):
    assert f"{round(x, -1):,.0f}" in page, f"{x:,.0f} not in the worked example"
print(f"{len(F)} formulas, {len(S)} sources, {len(expected)} rows recomputed, all counts, 24 printed compressor prices: no problems")
if __name__ == "__main__" and "--example" in __import__("sys").argv:
    print(p, b, c, c * chain("WPU114", 2015))
