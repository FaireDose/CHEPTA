"""Recomputes condenser-test.json from the raw records without the scripts that wrote it: the ten calculated prices, the ten real ones in dollars of 2025,
the heater formulas, every count and state, and the numbers of the worked example. Constants written out by hand; only the raw plate prices and the body
line come from exchanger_built_up_check.py, which has its own way to them. Standard library: python3 validation/python/condensers_kettles_check.py
"""
import json
import math

import pathlib
import types

ic = types.SimpleNamespace()
_file = pathlib.Path(__file__).with_name("exchanger_built_up_check.py")
_code = _file.read_text()
assert _code.count("raise SystemExit") + _code.count("sys.exit") <= 1
try:  # it runs its own checks and then ends the program
    exec(compile(_code, str(_file), "exec"), ic.__dict__.update({"__file__": str(_file), "__name__": "check"}) or ic.__dict__)
except SystemExit as end:
    assert not end.code, end.code
COST, S, handle, pi, rate, ring, usd, wall = ic.COST, ic.S, ic.handle, ic.pi, ic.rate, ic.ring, ic.usd, ic.wall

load = lambda n: json.loads((COST / n).read_text())  # noqa: E731
DATA, OUT = load("condenser-prices.json"), load("condenser-test.json")
PSI, FT2, n_ok = 0.00689475729, 0.09290304, 0


def same(name, a, b, tol=1e-5):
    global n_ok
    assert abs(a - b) <= tol * max(abs(b), 1e-12), f"{name}: {a} against {b}"
    n_ok += 1


def collapse(d, length):
    """Wall by fixed-point steps instead of bisection: t/D = (3 p (L/D - 0.45 sqrt(t/D)) / (2.60 E)) ** 0.4."""
    x = 0.005
    for _ in range(200):
        x = (3 * 0.101325 * (length / d - 0.45 * math.sqrt(x)) / (2.60 * 200000)) ** 0.4
    return x * d


def price(m2, kind, stain, tube, p, ps, vacuum, tubing, tw=0.00165):
    od, L, p, ps = 0.01905, 6.1, max(p, 1.0), max(ps, 1.0)
    n = m2 / (pi * od * L)
    d = math.sqrt(4 / pi * n * math.sqrt(3) / 2) * 1.25 * od / 0.95
    rho, corr, line = (8000, 0, ic.stainless) if stain else (7850, 0.0254 / 16, ic.carbon)
    rho_t = {"741121": 8530, "730431": 7850, "730640": 8000}[tube]
    tw = max(tw, p * od / 2 / (S + 0.4 * p))
    ds = 2 * d if kind == "kettle" else d
    ts, tc = max(wall(ps, ds, 0.85) + corr, 0.006), max(wall(p, d, 0.85) + corr, 0.006)
    if vacuum:
        ts = max(ts, collapse(ds, L if kind == "kettle" else 0.6 * d) + corr)
    sheet, disc, baf = max(0.5 * d * math.sqrt(max(p, ps) / S), 0.025), 0.36 * pi * d * d, int(L / (0.6 * d))
    cut = d * d * ic.QUARTER_CUT
    thin, thick, rings = ("721922", "721921", "730721") if stain else ("720852", "720851", "730791")
    plate = lambda t: usd[thin if t <= 0.010 else thick]  # noqa: E731
    head = 2 * pi * (ds / 2) ** 2 * (1 + 0.25 / (3 ** 0.5 / 2) * math.atanh(3 ** 0.5 / 2)) / 2 if kind == "kettle" else 0
    kg = {"shell": 1.15 * rho * (ring(ds, ts, L, 1) + head * ts), "channels": 1.15 * ring(d, tc, 2 * d, rho), "covers": 2 * disc * sheet * rho, "flanges": 6 * (disc - pi * d * d / 4) * sheet * rho,
          "sheets": 2 * disc * sheet * (rho if tube == "741121" else rho_t), "baffles": baf * cut * 0.01 * rho}
    tubes = n * ring(od - 2 * tw, tw, L, rho_t)
    sheet_code = thick if tube in ("741121", "730431") or stain else "721921"
    mat = tubes * usd[tube] + kg["shell"] * plate(ts) + kg["channels"] * plate(tc) + kg["flanges"] * usd[rings] + 4 / pi * (kg["covers"] * plate(sheet) + kg["sheets"] * usd[sheet_code] + kg["baffles"] * plate(0.01))
    assert max(ts, tc) < 0.025  # no seam of a thick wall
    hours = n * (2 * sheet + baf * cut / (pi / 4 * d * d) * 0.01) * 1.22 / 20 / 0.1016 + (n * (2 * 1.22 / 15 + handle) if tubing else 0) + line[0] * sum(kg.values()) ** line[1]
    return mat / (1 - 81263 / 3851771) + hours * rate, tubes + sum(kg.values()), ts


# 1. the real prices: monthly means written out, one bridge from 1978 and 1979 to June to December 1980
bridge = {1978: 91.7429 / 71.5167, 1979: 91.7429 / 78.2667}
to_2025 = {y: b * 494.102 / 85.2429 for y, b in bridge.items()}
rows = {r["id"]: r for r in OUT["rows"] + OUT["shown"]}
usd_printed = {"gey79-graham-1": 380000, "gey79-delaval-1": 420000, "gey79-ecolaire-1": 554700, "gey79-graham-3": 750000, "gey79-delaval-3": 670000, "gey79-ecolaire-3": 1119000,
               "raft78-condenser": 400000, "raft78-kettles": 320000 / 2, "mti78-kettle-steam": 72893 / 1.32, "mti78-kettle-freon": 67560 / 1.32}
year = lambda i: 1979 if i.startswith("gey") else 1978  # noqa: E731
for i, x in usd_printed.items():
    same(i + " real", x * to_2025[year(i)], rows[i]["real"], 2e-5)
# 2. the calculated prices: area in ft2 and pressures in psi, by hand
vac = {"gey79-graham-1": (28000, True), "gey79-delaval-1": (23000, False), "gey79-ecolaire-1": (26000, False), "gey79-graham-3": (58000, True), "gey79-delaval-3": (45000, False), "gey79-ecolaire-3": (53800, False)}
mine = {i: price(a * FT2, "condenser", True, "730640", 75 * PSI, 0, True, tubed, 0.000711) for i, (a, tubed) in vac.items()}
mine["raft78-condenser"] = price(56996 * FT2, "condenser", False, "730431", 40 * PSI, 65.6 * PSI, False, True)
low, high = (price(5938 * FT2, "kettle", False, "741121", t * PSI, s * PSI, False, True) for t, s in ((150, 191.5), (370, 170)))
mine["raft78-kettles"] = ((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2])
mine["mti78-kettle-steam"] = price(5736 * FT2, "kettle", False, "730640", 50 * PSI, 50 * PSI, True, True)
mine["mti78-kettle-freon"] = price(3160 * FT2, "kettle", False, "730640", 50 * PSI, 150 * PSI, False, True)
for i, (usd_, kg_, t) in mine.items():
    same(i, usd_, rows[i]["calculated"], 5e-5)
    same(i + " weight", kg_, rows[i]["weight_kg"], 5e-5)
    same(i + " error", 1 + rows[i]["error"], usd_ / rows[i]["real"], 5e-5)
    if rows[i]["shell_wall_mm"]:
        same(i + " wall", 1000 * t, rows[i]["shell_wall_mm"], 5e-5)
# 3. counts, verdicts and states
kind = lambda i: "vacuum condensers" if i.startswith("gey") else "large condensers, no vacuum" if i == "raft78-condenser" else "kettles"  # noqa: E731
inside = {i: 0.625 <= mine[i][0] / rows[i]["real"] <= 2.5 for i in mine}
for g in ("vacuum condensers", "large condensers, no vacuum", "kettles", "all"):
    who = [i for i in mine if g in ("all", kind(i))]
    assert (OUT["tests"][g]["prices"], OUT["tests"][g]["inside_60"]) == (len(who), sum(inside[i] for i in who)), g
assert sum(inside.values()) == 3 and OUT["tests"]["all"]["verdict"] == "does not pass" and len(OUT["rows"]) == 10
assert all(p["state"] == "without a price" for p in OUT["five_plants"]) and len(OUT["five_plants"]) == 8
# 4. the heaters
now = 358.37
for h in OUT["heaters"]:
    k = math.log10(h["MW"] * 1000)
    book = 10 ** (7.3488 - 1.1666 * k + 0.2028 * k * k)
    f = next(x for x in load("textbook-formulas.json")["formulas"] if x["id"] == "fired-heater")
    assert f["K"] == [7.3488, -1.1666, 0.2028]
    h["_book_2001"] = book
base = OUT["heaters"][0]["textbook"] / OUT["heaters"][0]["_book_2001"]
for h in OUT["heaters"]:
    same(h["id"] + " formula", h["_book_2001"] * base, h["textbook"], 5e-5)
    same(h["id"] + " error", 1 + h["textbook_error"], h["textbook"] / h["real"], 5e-5)
same("furnace, real", 175000 * now / 94.9667, OUT["heaters"][0]["real"], 2e-5)
same("furnace, index of the formula", base, load("indexes.json")["series"]["WPU114"]["annual_mean"]["2025"] / load("indexes.json")["series"]["WPU114"]["annual_mean"]["2001"], 5e-5)
print(f"{n_ok} values recomputed, all counts and states: no problems")
