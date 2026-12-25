"""Recomputes three prices of exchanger-built-up.json from the raw records, without importing the script that wrote them:
a US condenser, a US exchanger near 3,000 psig and a Ukrainian heater; then every count of the tests from its rows.
Written out by hand from the decision file (docs/decisions/2026-12-24-04-exchanger-built-up.md). Standard library:
python3 validation/python/exchanger_built_up_check.py
"""
import json
import math
import pathlib

COST = pathlib.Path(__file__).resolve().parents[2] / "validation/data/cost"
load = lambda n: json.loads((COST / n).read_text())  # noqa: E731
pi, S = math.pi, 20000 * 0.00689475729
W, ix, out = load("shop-work.json"), load("indexes.json"), load("exchanger-built-up.json")
rows = {r["id"]: r for r in out["rows"]}
prices = {r["id"]: r for r in load("prices.json")["prices"]}
kgp = {p["code"]: p["years"]["2025"]["value_EUR"] / p["years"]["2025"]["quantity_100kg"] / 100 for p in load("trade-prices.json")["products"]}
eur = ix["usd_per_eur"]["annual_mean"]["2025"]
usd = {c: round(v, 3) * eur / (1 - 0.182) for c, v in kgp.items()}
rate = 3179334 / 28900 * 27.2817 / 24.3208


m_ = 400000
QUARTER_CUT = sum(math.sqrt(0.25 - (-0.25 + 0.75 * (i + 0.5) / m_) ** 2) for i in range(m_)) * 2 * 0.75 / m_  # disc of diameter 1 less a segment of height 1/4, integrated


def ring(d, t, length, rho):
    return pi * ((d + 2 * t) ** 2 - d * d) / 4 * length * rho


def wall(p, d, e):
    t = p * d / 2 / (S * e - 0.6 * p)
    return t if t <= d / 4 and p <= 0.385 * S * e else d / 2 * (math.sqrt((S * e + p) / (S * e - p)) - 1)


def vessel_kg(v, rho, corr, d=None, length=None, p=1.0):
    if d is None:
        d = (v / (3 * pi / 4 + pi / 12)) ** (1 / 3)
        length = 3 * d
    t, th = max(wall(p, d, 0.85) + corr, 0.006), max(p * d / (2 * S * 0.85 - 0.2 * p) + corr, 0.006)
    a, ec = (d + th) / 2, math.sqrt(3) / 2
    return (ring(d, t, length, rho) + 2 * pi * a * a * (1 + 0.25 / ec * math.log((1 + ec) / (1 - ec)) / 2) * th * rho) * 1.15


def body_line(ids, rho, corr, plate):
    pts = []
    for i in ids:
        r = prices[i]
        mean = ix["series"][r["index"]]["annual_mean"]
        price = r["price_each"] * mean["2025"] / mean[str(r["year"])] / (1.36 if r["basis"] == "installed" else 1)
        psi = {"humbird11-t-533": 300, "humbird11-t-534": 150}.get(i)
        kg = vessel_kg(r["size_SI"]["value"], rho, corr, *((72 * 0.0254, 228 * 0.0254) if i == "humbird11-t-904" else (None, None)), p=psi * 0.00689475729 if psi else 1.0)
        pts.append((math.log(kg), math.log((price - kg * plate) / rate)))
    n, sx, sy = len(pts), sum(x for x, _ in pts), sum(y for _, y in pts)
    b = (n * sum(x * y for x, y in pts) - sx * sy) / (n * sum(x * x for x, _ in pts) - sx * sx)
    return math.exp((sy - b * sx) / n), b


def ids(test):
    return [i for i, r in prices.items() if r["family"] == "pressure vessel" and test(r)]


carbon = body_line(ids(lambda r: r["material"].startswith("carbon steel") and "clad" not in r["material"] and "stainless internals" not in r["type"]), 7850, 0.0254 / 16, usd["720852"])
stainless = body_line(ids(lambda r: r["material"] == "stainless steel" and r["basis"] == "installed"), 8000, 0, usd["721922"])
t = W["foster_wheeler"]["labour_against_tubes"]
n_, X, Y = 5, t["tubes"], t["labour_USD"]
slope = (n_ * sum(x * y for x, y in zip(X, Y)) - sum(X) * sum(Y)) / (n_ * sum(x * x for x in X) - sum(X) ** 2) / 15
handle = slope - 2 * 2.26 / 15 - 2 * 1.22 / 15 - 0.04 / 20


def price(area, d, L, od, tw, p, ps, stain, tube, rho_t, ring_code, sheet_code, joint, usd_kg, hour, n=None):
    """d=None: from the tube count. sheet_code: the plate of the tube sheets."""
    n = n or area / (pi * od * L)
    d = d or math.sqrt(n * math.sqrt(3) / 2 * (1.25 * od) ** 2 * 4 / pi) / 0.95
    rho, corr, line = (8000, 0, stainless) if stain else (7850, 0.0254 / 16, carbon)
    tw, e = max(tw, p * od / 2 / (S + 0.4 * p)), 0.85 if max(p, ps) <= 5 else 1
    ts, tc = max(wall(ps, d, e) + corr, 0.006), max(wall(p, d, e) + corr, 0.006)
    sh = max(0.5 * d * math.sqrt(max(p, ps) / S), 0.025)
    disc, nb = pi * 0.36 * d * d, int(L / (0.6 * d))
    cut = d * d * QUARTER_CUT
    thin, thick = ("721922", "721921") if stain else ("720852", "720851")
    q = lambda w: usd_kg[thin if w <= 0.010 else thick]  # noqa: E731
    k = {"tube": n * ring(od - 2 * tw, tw, L, rho_t), "shell": 1.15 * ring(d, ts, L, rho), "chan": 1.15 * ring(d, tc, 2 * d, rho), "cov": 2 * disc * sh * rho,
         "fl": 6 * (disc - pi * d * d / 4) * sh * rho, "sheet": 2 * disc * sh * (rho if tube == "741121" else rho_t), "baf": nb * cut * 0.01 * rho}
    mat = (k["tube"] * usd_kg[tube] + k["shell"] * q(ts) + k["chan"] * q(tc) + k["fl"] * usd_kg[ring_code] + 4 / pi * (k["cov"] * q(sh) + k["sheet"] * usd_kg[sheet_code] + k["baf"] * q(0.01)))
    mat /= 1 - 81263 / 3851771
    body = sum(k.values()) - k["tube"]
    seams = sum(run * 9.57 / 15 / 0.3048 * (w / 0.0508) ** 2 for w, run in ((ts, L + pi * d * (math.ceil(L / 3) + 1)), (tc, 2 * d + 4 * pi * d)) if w > 0.025)
    hours = n * (2 * sh + nb * cut / (pi / 4 * d * d) * 0.01) * 1.22 / 20 / 0.1016 + n * (2 * joint / 15 + handle) + line[0] * body ** line[1] + seams
    return mat + hours * hour


failed = []


def same(name, a, b, tol=1e-9):
    if abs(a - b) > tol * max(abs(b), 1e-12):
        failed.append(f"{name}: {a} against {b}")


same("US condenser", price(prices["wooley99-h-505"]["size_SI"]["value"], 39 * 0.0254, 20 * 0.3048, 0.01905, 0.00165, 1.0, 1.0, False, "730640", 8000, "730791", "721921", 1.22, usd, rate), rows["wooley99-h-505"]["built_up"])
hp = 3500 * 0.00689475729
same("US, 3,500 psig", price(prices["harris13-dl-e-304"]["size_SI"]["value"], None, 6.1, 0.01905, 0.00165, hp, hp, True, "730441", 8000, "730721", "721921", 2.26, usd, rate), rows["harris13-dl-e-304"]["built_up"])
if (COST / "tender-prices.json").exists():
    tender = next(r for r in load("tender-prices.json")["prices"] if r["id"] == "ua25-hx-53p9")
    y, w = W["trade_ua"]["years"]["2024"], W["wages_ua"]["UAH_per_hour"]
    hour = y["value_added"] * 1000 / y["hours_all_employees"] * 21387 / 14109 / (1 - 493702 / 3179334) * sum(w["2025"]) / sum(w["2024"]) / tender["tender"]["rate_to_USD"]
    same("Ukrainian heater", price(53.9, 0.63, 3.0, 0.016, 0.001, 1.0, 1.0, False, "741121", 8530, "730791", "720851", 1.22, usd, hour), rows["ua25-hx-53p9"]["built_up"])
    same("its real price", tender["price_each"] / tender["tender"]["rate_to_USD"], rows["ua25-hx-53p9"]["real"], 1e-6)
for name, sel in {"US, ordinary": lambda r: r["group"] == "US, ordinary" and r["shells_known"], "US, near 3,000 psig": lambda r: r["group"] == "US, near 3,000 psig", "Ukraine, open": lambda r: r["group"] == "Ukraine" and not r["aside"],
                  "Ukraine, kept aside": lambda r: r["group"] == "Ukraine" and r["aside"], "Ukraine, all": lambda r: r["group"] == "Ukraine"}.items():
    e = sorted(abs(r["built_up"] / r["real"] - 1) for r in out["rows"] if sel(r))
    inside = sum(0.4 <= r["real"] / r["built_up"] <= 1.6 for r in out["rows"] if sel(r))
    m = len(e) // 2
    same(f"{name}: count", len(e), out["tests"][name]["n"])
    same(f"{name}: inside", inside, out["tests"][name]["inside_60"])
    same(f"{name}: median", e[m] if len(e) % 2 else (e[m - 1] + e[m]) / 2, out["tests"][name]["median_abs_error"])
print("\n".join(failed) or f"three prices recomputed, the counts of {len(out['tests'])} tests agree")
raise SystemExit(bool(failed))
