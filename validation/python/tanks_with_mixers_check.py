"""Checks mixing-tank-test.json and the worked examples of decision 2026-12-25-09 by another route than tanks_with_mixers.py: prices moved from the raw records here,
lines by the normal equations, the weight of a tank from closed formulas instead of slices, every error, count and verdict again.
Standard library, about a second: python3 validation/python/tanks_with_mixers_check.py
"""
import json
import math
import pathlib
import statistics
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
COST = ROOT / "validation/data/cost"
bad = []


def read(n):
    return json.loads((COST / n).read_text())


def same(a, b, what, tol=1e-9):
    if (a is None) != (b is None) or a is not None and abs(a - b) > tol * max(abs(b), 1e-12):
        bad.append(f"{what}: {a} against {b}")


IX, RES, NEW = read("indexes.json")["series"], read("mixing-tank-test.json"), read("mixing-tank-prices.json")
OLD = {r["id"]: r for r in read("prices.json")["prices"]}
UA = {r["id"]: r for r in read("tender-prices.json")["prices"]}
MINE = {r["id"]: r for r in NEW["prices"]}


def now(r):
    m = IX[r["index"]]["annual_mean"]
    x = r["price"] / r["units_in_price"] / (r["tender"]["rate_to_USD"] if "tender" in r else 1)
    return x * m["2025"] / m[str(min(r["year"], 2025))] / (1.36 if r["basis"] == "installed" else 1)


def fit(pts):
    n, x, y = len(pts), [math.log(a) for a, _ in pts], [math.log(b) for _, b in pts]
    d = n * sum(a * a for a in x) - sum(x) ** 2
    b = (n * sum(a * c for a, c in zip(x, y)) - sum(x) * sum(y)) / d
    return b, math.exp((sum(y) - b * sum(x)) / n)


def at(pts, size, slope=None):
    if not pts or not min(a for a, _ in pts) / 2 <= size <= 2 * max(a for a, _ in pts):
        return None
    if len(pts) < 3 or max(a for a, _ in pts) < 3 * min(a for a, _ in pts):
        return math.exp(statistics.fmean(math.log(b) + slope * math.log(size / a) for a, b in pts))
    b, c = fit(pts)
    return c * size ** b


# ------------------------------------------------ weight, closed form: S E = 117.215 MPa; t = p r / (S E - 0.6 p), p linear in the depth
SE = 20000 * 0.00689475729 * 0.85


def head(d):  # 2:1 end, exact surface; about 1.084 d2
    return math.pi * d * d / 4 * (1 + 0.25 / (math.sqrt(3) / 2) * math.atanh(math.sqrt(3) / 2))


def heavy(v, d=None, h=None, hd=1.0, gauge=0.0, vac=0.0, jacket=False):
    d = d or (4 * v / math.pi / hd) ** (1 / 3) if not h or d else math.sqrt(4 * v / math.pi / h)
    h = h or 4 * v / math.pi / d ** 2
    p0, k = gauge / 10, 0.00980665
    hold = 0.0
    if vac:  # fixed point of 2.6 E (t/D)^2.5 = 3 p (L/D - 0.45 (t/D)^0.5)
        x = 0.001
        for _ in range(200):
            x = (3 * vac / 10 * (min(d, h) / d - 0.45 * math.sqrt(x)) / 2.6 / 193000) ** 0.4
        hold = x * d
    least = max(0.006, hold)

    def t(z):
        p = p0 + k * z
        return max(least, p * d / 2 / (SE - 0.6 * p))
    # depth where the wall starts to grow; Simpson's rule is exact enough for the smooth part below it
    p_star = least * SE / (d / 2 + 0.6 * least)
    z0 = min(h, max(0.0, (p_star - p0) / k))
    f = lambda z: math.pi * (d + t(z)) * t(z)
    n = 2000
    s = (h - z0) / n
    below = s / 3 * (f(z0) + f(h) + 4 * sum(f(z0 + i * s) for i in range(1, n, 2)) + 2 * sum(f(z0 + i * s) for i in range(2, n, 2))) if h > z0 else 0
    shell = math.pi * (d + least) * least * z0 + below
    if gauge <= 0.1 and vac <= 0.1:
        rest = math.pi / 4 * d * d * (t(h) + 0.005)
    else:
        p = p0 + k * h
        u = max(least, p * d / (2 * SE - 0.2 * p))
        rest = 2 * head(d + u) * u
    ring = 0.1 * shell if vac > 0.1 else 0
    coat = 0.004 * (math.pi * d * 0.8 * h + math.pi / 4 * d * d) if jacket else 0
    return (shell + ring + rest + coat) * 8000 * 1.15


def small(v, bar=10.0, jacket=False, ld=3.0):
    d = (v / (math.pi * ld / 4 + math.pi / 12)) ** (1 / 3)
    t, u = max(0.006, bar / 10 * d / 2 / (SE - 0.06 * bar)), max(0.006, bar / 10 * d / (2 * SE - 0.02 * bar))
    m = math.pi * (d + t) * t * ld * d + 2 * head(d + u) * u + (0.004 * (math.pi * d * 0.8 * ld * d + math.pi / 4 * d * d) if jacket else 0)
    return m * 8000 * 1.15


FT, B = 0.3048, 0.0689475729
FORM = {"humbird11-t-310": (19 * FT, 120 * FT), "humbird11-t-204": (23 * FT, 48 * FT), "humbird11-t-530": (14 * FT, 12 * FT), "humbird11-t-531": (14 * FT, 18 * FT),
        "humbird11-t-703": (12 * FT, 15 * FT), "humbird11-f-400": (5.75, 11.5), "humbird17-200m3": (15 * FT, 40 * FT, 1, B, B / 2), "humbird17-300m3": (None, None, 2.7),
        "humbird17-670m3": (None, None, 6, 45 * B, 1.01325, True), "wooley99-f-400": (36 * FT, 37 * FT, 1, 25 * B)}


def get(i):
    return OLD.get(i) or MINE.get(i) or UA[i]


def weight(i):
    return heavy(get(i)["size_SI"]["value"], *FORM.get(i, ()))


J = RES["judged"]
group = {r["id"]: r["group"] for k in J for r in J[k]["rows"]}

# the direct tests
sizes = {"US: mixers by power": lambda i: get(i)["size_SI"]["value"], "US: large tanks by weight": weight, "US: large tanks by volume": lambda i: get(i)["size_SI"]["value"],
         "Ukraine: glass-lined units, direct": lambda i: get(i)["size_SI"]["value"], "Ukraine: submersible mixers, direct": lambda i: get(i)["size_SI"]["value"]}
FALL = {"Ukraine: glass-lined units, direct": 0.6, "Ukraine: submersible mixers, direct": 0.5}
for k, size in sizes.items():
    ids = [r["id"] for r in J[k]["rows"]]
    for r in J[k]["rows"]:
        same(r["real"], now(get(r["id"])), f"{k}, {r['id']}, real", 1e-6)
        c = at([(size(i), now(get(i))) for i in ids if group[i] != r["group"]], size(r["id"]), FALL.get(k))
        same(r["calculated"], c, f"{k}, {r['id']}", 1e-4)
mix_ids, tank_ids = ([r["id"] for r in J[k]["rows"]] for k in ("US: mixers by power", "US: large tanks by weight"))


def mixer(kw, out=None):
    return at([(get(i)["size_SI"]["value"], now(get(i))) for i in mix_ids if group[i] != out], kw)


def tanks(out=None):
    return [(weight(i), now(get(i))) for i in tank_ids if group[i] != out]


COILED = {"humbird11-f-304": "NREL 2011", "humbird11-f-305": "NREL 2011", "humbird11-f-400": "NREL 2011", "humbird17-300m3": "NREL 2017"}


def coil(out=None):
    t = tanks(out)
    return math.exp(statistics.fmean(math.log(now(get(i)) / at(t, weight(i))) for i, g in COILED.items() if g != out))


# tanks with their mixer, and the skids
pairs = J["US: tank with its mixer, two real prices"]["rows"]
for r in pairs:
    i, g = r["id"], r["group"]
    v = at(tanks(g), weight(i)) * (coil(g) if i in COILED else 1)
    same(r["calculated"], v + mixer(r["kW"], g), f"pair {i}", 1e-4)
    same(r["real"], now(get(i)) + now(get(i.replace("-f-", "-a-").replace("-t-", "-a-"))), f"pair {i}, real")
epa = [(small(OLD[i]["size_SI"]["value"]), now(OLD[i])) for i in OLD if i.startswith("epa-vessel-ss-")]
for r in J["US: complete skids with jacket"]["rows"]:
    v, m = at(epa, small(r["size"], jacket=True)), mixer(r["kW"], "NREL 2011")
    same(r["calculated"], v + m if v and m else None, f"skid {r['id']}", 1e-4)

# Ukraine: complete tanks. Walls printed: mean of six courses 20/3 mm
drums = []
for r in J["Ukraine: tanks without pressure by weight"]["rows"]:
    v, d, h = get(r["id"])["size_SI"]["value"], *((2.76, 5.125) if r["id"] in ("ua24-st-25", "ua26-st-25b") else (None, None))
    d = d or (v / (math.pi * 0.75 + math.pi / 12)) ** (1 / 3)
    h = h or 3 * d
    drums.append(((math.pi * (d + 0.006) * 0.006 * h + 2 * head(d + 0.006) * 0.006) * 7850 * 1.15, now(get(r["id"])), r["group"]))
for r, (kg, real, g) in zip(J["Ukraine: tanks without pressure by weight"]["rows"], drums):
    same(r["real"], real, f"{r['id']} real", 1e-6)
    same(r["calculated"], at([(a, b) for a, b, q in drums if q != g], kg), r["id"], 1e-6)
one = now(MINE["ua18-mx-2p2"]) * math.sqrt(3 / 2.2)
plates = {"ua17-cs-22": math.pi * 2 * 7.00282 * 8 + math.pi * 16, "ua16-cs-120": 4 * 120 / 4.6 * 20 / 3 + math.pi / 4 * 4.6 ** 2 * 13 + 261}
plates["ua17-cs-120"] = plates["ua16-cs-120"]
plates["ua17-cs-104p8"] = 104.8 * 20 / 3 + math.pi / 4 * 16 * 13 + 87 * 104.8 / (4 * 120 / 4.6) * 3
for r in J["Ukraine: complete tanks with jacket and mixer, installed"]["rows"]:
    same(r["calculated"], at([(a, b) for a, b, _ in drums], plates[r["id"]] * 7.85 * 1.15) + one, r["id"], 1e-5)
    same(r["real"], now(MINE[r["id"]]), r["id"] + " real", 1e-6)

# counts and verdicts
for part in ("judged", "shown"):
    for k, t in RES[part].items():
        rows = [r for r in t["rows"] if r["calculated"]]
        for r in rows:
            same(r["error"], r["calculated"] / r["real"] - 1, f"{k} error")
        inside = sum(-0.375 <= r["calculated"] / r["real"] - 1 <= 1.5 for r in rows)
        sources = len({r["group"] for r in rows})
        word = "too few to judge" if len(rows) < 5 else "does not pass" if 5 * inside < 4 * len(rows) else "passes" if sources > 1 else "passes, one source: no full pass"
        if (t["inside"], t["tested"], t["sources"], t["verdict"]) != (inside, len(rows), sources, word):
            bad.append(f"{k}: count or verdict")

# the two examples, and their numbers in the decision file
page = (ROOT / "docs/decisions/2026-12-25-09-tanks-with-mixers.md").read_text()
say = []
e = RES["examples"]
kg = small(30, jacket=True)
b, c = fit(epa)
motor = 1.1 * 24 * 0.1  # below 3 kW the gland takes at least 0.3 kW
motor = (2.4 + 0.3) / 0.8
mb, mc = fit([(get(i)["size_SI"]["value"], now(get(i))) for i in mix_ids])
same(e["30 m3, stainless, jacket, blending"]["typical"]["sum"], c * kg ** b + mc * motor ** mb, "example 30 m3", 1e-6)
say += [f"{kg:,.0f} kg", f"{c:,.0f} × W^{b:.4f}", f"{mc:,.0f} × kW^{mb:.4f}", f"{c * kg ** b:,.0f}", f"{mc * motor ** mb:,.0f}", f"{c * kg ** b + mc * motor ** mb:,.0f}"]
kg = heavy(300, hd=2.0)
tb, tc = fit(tanks())
m2 = 240 * 0.5 * 1.1 / 0.8
total = tc * kg ** tb * coil() + mc * m2 ** mb
same(e["300 m3, stainless, coil, aerated"]["typical"]["sum"], total, "example 300 m3", 1e-4)
say += [f"{kg:,.0f} kg", f"{tc:,.0f} × W^{tb:.4f}", f"{coil():.3f}", f"{tc * kg ** tb:,.0f}", f"{mc * m2 ** mb:,.0f}", f"{total:,.0f}"]
if "--say" in sys.argv:
    print("\n".join(say))
elif [x for x in say if x not in page]:
    bad.append(f"not in the decision file: {[x for x in say if x not in page]}")

# the records
for r in NEW["prices"]:
    same(r["price_each"], r["price"] / r["units_in_price"], r["id"], 1e-4)
    if r["source"] not in NEW["sources"] or "tender" in r and abs(r["tender"]["price_each_USD"] - r["price_each"] / r["tender"]["rate_to_USD"]) > 0.02:
        bad.append(f"{r['id']}: source or dollars")
for d in NEW["power"]["duties"]:
    x = [p[1] for p in d["points"]]
    if not (math.isclose(d["low"], min(x), rel_tol=0.02) and math.isclose(d["high"], max(x), rel_tol=0.02) and d["low"] <= d["typical"] <= d["high"]) or any(p[2] not in NEW["sources"] for p in d["points"]):
        bad.append(f"power: {d['duty']}")
if bad:
    sys.exit("\n".join(bad) + f"\n{len(bad)} problems")
print(f"{sum(len(t['rows']) for t in J.values())} rows of {len(J)} tests, the examples and {len(NEW['prices'])} records: no problems")
