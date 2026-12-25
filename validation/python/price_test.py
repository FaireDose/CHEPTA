"""The price test of proposal 0032, step C2: how far off is the method, for each kind of equipment.

The method (docs/COST_METHOD.md) and the pass rules (docs/decisions/2026-12-24-02-price-test.md, part 2) were committed
before the first run, both in commit c0d620a.
Reads validation/data/cost/, writes validation/data/cost/price-test.json with --write. Deterministic, standard library
only, about a second: python3 validation/python/price_test.py [--write]
The key numbers are recomputed another way by validation/python/price_test_check.py.

Sources of the equations: wall thickness, UG-27(c)(1) and Appendix 1-2 of ASME VIII-1 as printed in NRC ML040150682, PDF
pages 178-179 (thin and thick wall); stress of SA-516 grade 70, the same, PDF page 399; joint efficiency, the same, table
UW-12; corrosion allowance, 46 CFR 54.01-35; exchanger geometry and work, Caputo, Pelagagge and Salini 2016 (author copy,
Roma Tre), Eq. 21-28, 36-37, 42, 46-51 and Tables 2 and 4.
"""
import json
import math
import pathlib
import statistics as st
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
COST = ROOT / "validation/data/cost"


def load(name):
    return json.loads((COST / name).read_text())


PRICES = {r["id"]: r for r in load("prices.json")["prices"]}
INDEX = load("indexes.json")
FORMULAS = {f["id"]: f for f in load("formulas.json")["formulas"]}
FACTORS = load("factors.json")
TRADE = {p["code"]: p["years"] for p in load("trade-prices.json")["products"]}
PLANTS = load("plant-totals.json")["plants"]
EPA = load("sources.json")["sources"]["epa-wbs-2023"]["installation_multiplier"]
USD_PER_EUR = INDEX["usd_per_eur"]["annual_mean"]["2025"]
GROUP = {**{s: "NREL/Harris" for s in ("humbird-2011", "davis-2013", "harris-2013", "humbird-2017")}, "epa-wbs-2023": "EPA",
         "wooley-1999": "Wooley 1999", "nexant-2008": "Nexant 2008", "nrel-58564": "NREL 2014", "red-trail-2017": "Red Trail 2017",
         "pnnl-hypowers-2024": "PNNL 2024", "ohio-2015": "Ohio 2015", "eu-pumps-2018": "EU 2018"}
# Harris 2013, Table 5-1 (PDF page 25): used where the family's own prices do not give a slope
HARRIS = {"agitator": 0.5, "compressor": 0.6, "exchanger": 0.7, "vessel": 0.7, "pump": 0.8, "tank": 0.7, "solids": 0.8, "package": 0.6}


# ---------------------------------------------------------------- one price

def index_ratio(series, year, target=2025):
    mean = INDEX["series"][series]["annual_mean"]
    return mean[str(target)] / mean[str(year)]


def money(r):
    """One unit in 2025 USD (no index: in the money of its year); EPA's installation is taken out."""
    x = r["price_each"] * (index_ratio(r["index"], r["year"]) if r["index"] else 1)
    if r["currency"] == "EUR":
        x *= USD_PER_EUR
    return x / (EPA["average"] if r["basis"] == "installed" else 1)


def student(dof, p=0.90):
    """One-sided quantile of Student's t, by bisection on a Simpson integral of the density."""
    c = math.exp(math.lgamma((dof + 1) / 2) - math.lgamma(dof / 2)) / math.sqrt(dof * math.pi)

    def cdf(x, n=400):
        h = x / n
        f = [c * (1 + (i * h) ** 2 / dof) ** (-(dof + 1) / 2) for i in range(n + 1)]
        return 0.5 + h / 3 * (f[0] + f[-1] + 4 * sum(f[1:-1:2]) + 2 * sum(f[2:-1:2]))
    lo, hi = 0.0, 50.0
    for _ in range(60):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if cdf(mid) < p else (lo, mid)
    return lo


T90 = {d: student(d) for d in range(1, 60)}


def line(points, exponent):
    """Slope from the points when there are three that span a factor of 3, else the given exponent; scatter about the line."""
    xs, ys = [math.log(p["size"]) for p in points], [math.log(p["price"]) for p in points]
    mx, my = st.fmean(xs), st.fmean(ys)
    own = len(points) >= 3 and max(xs) - min(xs) >= math.log(3) - 1e-12
    b = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs) if own else exponent
    dof = len(points) - (2 if own else 1)
    s = math.sqrt(sum((y - my - b * (x - mx)) ** 2 for x, y in zip(xs, ys)) / dof) if dof > 0 else None
    return {"slope": b, "own": own, "dof": dof, "scatter": s}


def predict(points, size, exponent, target_epa=False, nearest=3):
    """Section 2 of 0032 as read in the decision file. None: refused, too far outside the sizes of the evidence."""
    sizes = [p["size"] for p in points]
    if not min(sizes) / 2 <= size <= max(sizes) * 2:
        return None
    fit = line(points, exponent)
    near = sorted(points, key=lambda p: (abs(math.log(p["size"] / size)), p["id"]))[:nearest]
    level = st.fmean(math.log(p["price"]) + fit["slope"] * math.log(size / p["size"]) for p in near)
    if len(points) == 1:
        low, high = 0.60, 1.60
    else:
        half = T90[fit["dof"]] * fit["scatter"] * math.sqrt(1 + 1 / len(near))
        share = abs(sum(p["epa"] for p in near) / len(near) - (1 if target_epa else 0))
        low = min(0.70, math.exp(-math.hypot(half, share * math.log(EPA["high"] / EPA["average"]))))
        high = max(1.30, math.exp(math.hypot(half, share * math.log(EPA["average"] / EPA["low"]))))
    return {"price": math.exp(level), "low": low, "high": high, "near": [p["id"] for p in near], **fit}


# ---------------------------------------------------------------- hold-out

def summary(rows):
    done = [r for r in rows if r.get("error") is not None]
    if not done:
        return {"n": 0, "refused": len(rows)}
    e = [r["error"] for r in done]
    mid = st.median(e)
    same = max(sum(x > 0 for x in e), sum(x < 0 for x in e)) / len(e)
    return {"n": len(e), "refused": len(rows) - len(e), "inside": sum(r["inside"] for r in done),
            "share_inside": sum(r["inside"] for r in done) / len(e), "median_abs_error": st.median(map(abs, e)),
            "within_30": sum(abs(x) <= 0.30 for x in e) / len(e), "median_error": mid, "worst": [min(e), max(e)],
            "bias": ("high" if mid > 0 else "low") if abs(mid) > 0.15 and same >= 0.80 else "none",
            "needed_factor": math.exp(quantile80([abs(math.log1p(x)) for x in e])),
            "median_range": [st.median(r["low"] for r in done) - 1, st.median(r["high"] for r in done) - 1]}


def quantile80(xs):
    """The smallest value that holds at least 8 of 10."""
    return sorted(xs)[math.ceil(0.8 * len(xs) - 1e-9) - 1]


def judge(p, train, exponent, nearest=3):
    q = predict(train, p["size"], exponent, p["epa"], nearest) if train else None
    if q is None:
        return {"id": p["id"], "source": p["group"], "error": None, "refused": True}
    ratio = p["price"] / q["price"]
    return {"id": p["id"], "source": p["group"], "size": p["size"], "printed": p["price"], "predicted": q["price"],
            "error": q["price"] / p["price"] - 1, "low": q["low"], "high": q["high"], "inside": q["low"] <= ratio <= q["high"], "slope": q["slope"]}


def holdout(points, exponent):
    one = [judge(p, [q for q in points if q is not p], exponent) for p in points] if len(points) >= 2 else []
    groups = sorted({p["group"] for p in points})
    source = [judge(p, [q for q in points if q["group"] != p["group"]], exponent) for p in points] if len(groups) > 1 else []
    out = {"prices": len(points), "sources": {g: sum(p["group"] == g for p in points) for g in groups},
           "sizes": [min(p["size"] for p in points), max(p["size"] for p in points)], "fit": line(points, exponent) if len(points) > 1 else None,
           "one_out": summary(one), "source_out": summary(source), "one_out_rows": one, "source_out_rows": source}
    out["by_source_left_out"] = {g: summary([r for r in source if r["source"] == g]) for g in groups} if source else {}
    everything = [judge(p, [q for q in points if q["group"] != p["group"]], exponent, 10 ** 6) for p in points] if source else []
    out["after_the_fact_line_level"] = {"one_out": summary([judge(p, [q for q in points if q is not p], exponent, 10 ** 6) for p in points]) if one else None, "source_out": summary(everything)}
    out["one_testable"], out["source_testable"] = len(points) >= 5, out["source_out"]["n"] >= 5
    out["verdict"], out["why"] = verdict(out)
    return out


def verdict(t):
    a, b = t["one_out"], t["source_out"]
    if t["source_testable"]:
        if b["share_inside"] < 0.8:
            return "not good enough", "a whole source out: fewer than 8 of 10 inside the range"
        wide = b["median_range"][0] < -0.4 - 1e-9 or b["median_range"][1] > 0.6 + 1e-9
        if b["median_abs_error"] <= 0.30 and not wide:
            return "good", "a whole source out: passes, error and range small"
        return "usable with a wide range", "a whole source out: passes, but " + ("the range is wider than -40/+60 %" if wide else "the median error is above 30 %")
    if t["one_testable"]:
        if a["share_inside"] >= 0.8:
            return "usable with a wide range", "one price out: passes; not testable against another source"
        return "not good enough", "one price out: fewer than 8 of 10 inside the range"
    return "not good enough", f"not testable, {t['prices']} prices"


# ---------------------------------------------------------------- the families

EXTRA = ("coil", "jacket", "skid", "agitator")


def point(r, size=None):
    return {"id": r["id"], "size": size or r["size_SI"]["value"], "price": money(r), "epa": r["source"] == "epa-wbs-2023", "group": GROUP[r["source"]]}


def pick(test, size=None):
    """Records of a family, the same printed price once."""
    out, seen = [], set()
    for r in PRICES.values():
        if r["id"] == "humbird17-1mmgal" or not test(r):
            continue
        key = (r["source"], r["price_each"], r["year"])
        if key not in seen:
            seen.add(key)
            out.append(point(r, size(r) if size else None))
    return out


def stainless(r):
    return "stainless" in r["material"] and "glass" not in r["material"]


def plain(r):
    return not any(w in r["type"] + r.get("includes", "").replace("no agitator", "") for w in EXTRA)


def is_tank(r):
    return r["family"] == "storage tank" and plain(r) and "glass" not in r["type"]


def centrifugal(r):
    return r["family"] == "pump" and r["type"].startswith("centrifugal pump")


def hydraulic_kw(r):
    return r["size_SI"]["value"] / 3600 * r["service_pressure"]["bar"] * 100


FAMILIES = [  # name, unit, Harris exponent, points
    ("storage tank, carbon steel", "m3", "tank", pick(lambda r: is_tank(r) and "carbon" in r["material"])),
    ("storage tank, stainless", "m3", "tank", pick(lambda r: is_tank(r) and stainless(r))),
    ("vessel, carbon steel, ordinary", "m3", "vessel", pick(lambda r: r["family"] == "pressure vessel" and r["material"].startswith("carbon steel")
        and "clad" not in r["material"] and "stainless internals" not in r["type"])),
    ("vessel, stainless, ordinary", "m3", "vessel", pick(lambda r: r["family"] == "pressure vessel" and stainless(r) and plain(r))),
    ("small jacketed vessel with agitator, stainless", "m3", "package", pick(lambda r: r["type"].startswith("jacketed vessel"))),
    ("packed column shell, stainless", "m3", "vessel", pick(lambda r: r["family"] == "column shell" and stainless(r))),
    ("packed column shell, aluminium", "m3", "vessel", pick(lambda r: r["family"] == "column shell" and r["material"] == "aluminium")),
    ("packed column shell, glass-fibre plastic (2021 money)", "m3", "vessel", pick(lambda r: r["family"] == "column shell" and "glass" in r["material"])),
    ("packing support plate, stainless", "m2", "vessel", pick(lambda r: r["type"] == "packing support plate" and stainless(r))),
    ("liquid distributor, stainless", "m2", "vessel", pick(lambda r: r["type"] == "liquid distributor" and stainless(r))),
    ("liquid redistributor, stainless", "m2", "vessel", pick(lambda r: r["type"] == "liquid redistributor" and stainless(r))),
    ("column internals, plastic (2021 money): support plate", "m2", "vessel", pick(lambda r: r["type"] == "packing support plate" and "PVC" in r["material"])),
    ("column internals, plastic (2021 money): distributor", "m2", "vessel", pick(lambda r: r["type"] == "liquid distributor" and "PVC" in r["material"])),
    ("centrifugal pump, carbon steel or water pump", "m3/h", "pump", pick(lambda r: centrifugal(r) and not stainless(r))),
    ("centrifugal pump, stainless", "m3/h", "pump", pick(lambda r: centrifugal(r) and stainless(r))),
    ("feed pump, 7 to 34 bar (size: hydraulic power)", "kW", "pump", pick(lambda r: r["type"].startswith("high-pressure feed pump"), hydraulic_kw)),
    ("pump above 200 bar", "m3/h", "pump", pick(lambda r: r["id"] in ("harris13-a-p-301a", "ohio15-pump-8p5"))),
    ("blower, centrifugal", "m3/h", "compressor", pick(lambda r: r["type"] == "centrifugal blower")),
    ("blower, positive displacement", "m3/h", "compressor", pick(lambda r: r["type"] == "positive displacement blower")),
    ("blower, regenerative", "m3/h", "compressor", pick(lambda r: r["type"] == "regenerative blower")),
    ("agitator, stainless", "kW", "agitator", pick(lambda r: r["family"] == "agitator" and stainless(r))),
    ("mixer, impeller", "kW", "agitator", pick(lambda r: r["type"] == "impeller mixer")),
    ("mixer, mounted", "kW", "agitator", pick(lambda r: r["type"] == "mounted mixer")),
    ("compressor, air or CO2 (size: shaft power)", "kW", "compressor", pick(lambda r: r["family"] == "compressor" and r["size"]["unit"] == "hp")),
    ("compressor, hydrogen, 414 to 950 bar", "kg/h", "compressor", pick(lambda r: r["family"] == "compressor" and r["size"]["unit"] == "kg/h")),
    ("shell-and-tube exchanger, ordinary", "m2", "exchanger", pick(lambda r: r["family"] == "shell-and-tube exchanger" and r.get("service") != "high pressure"
        and not r.get("size_doubt") and "high pressure" not in r["type"])),
    ("shell-and-tube exchanger, near 3,000 psig", "m2", "exchanger", pick(lambda r: r["family"] == "shell-and-tube exchanger" and "high pressure" in r["type"])),
    ("plate exchanger, stainless", "m2", "exchanger", pick(lambda r: r["family"] == "plate exchanger")),
    ("belt filter press", "m", "solids", pick(lambda r: r["type"].startswith("belt filter press"))),
]


# ---------------------------------------------------------------- walls and weights

PSI = 0.00689475729  # MPa
STRESS = 20000 * PSI
STEEL, STAINLESS = 7850.0, 8000.0  # kg/m3, assumed; the first is checked against a weight Nexant prints
CORROSION = 0.0254 / 16
NOZZLES = 1.15
MIN_WALL = 0.006


def wall(p, d, s, e):
    """Required wall of a cylinder, m; p, s in MPa, d the inside diameter in m."""
    r = d / 2
    if p <= 0.385 * s * e:
        t = p * r / (s * e - 0.6 * p)
        if t <= r / 2:
            return t
    return r * (math.sqrt((s * e + p) / (s * e - p)) - 1)


def head_wall(p, d, s, e):
    return p * d / (2 * s * e - 0.2 * p)


def head_area(d):
    """A 2:1 ellipsoidal head: half of an oblate spheroid."""
    a, e = d / 2, math.sqrt(3) / 2
    return math.pi * a * a * (1 + (1 - e * e) / e * math.atanh(e))


def vessel(volume=None, bar=10.0, ld=3.0, d=None, length=None, s=None, rho=None, corrosion=CORROSION, floor=MIN_WALL):
    """Weight in kg with nozzles and supports, and the wall. Volume: cylinder and two 2:1 heads."""
    s, rho = s or STRESS, rho or STEEL
    p = bar / 10
    e = 0.85 if bar <= 50 else 1.0
    if d is None:
        d = (volume / (math.pi * ld / 4 + math.pi / 12)) ** (1 / 3)
        length = ld * d
    t, th = max(wall(p, d, s, e) + corrosion, floor), max(head_wall(p, d, s, e) + corrosion, floor)
    kg = (math.pi * (d + t) * t * length + 2 * head_area(d + th) * th) * rho * NOZZLES
    return {"kg": kg, "wall_mm": 1000 * t, "d": d, "length": length}


PRINTED_PRESSURE = {"humbird11-t-533": 300 * 0.0689475729, "humbird11-t-534": 150 * 0.0689475729}
FT, IN = 0.3048, 0.0254


def ordinary_vessels(bar=10.0, ld=3.0, printed_only=False):
    """The ordinary carbon steel vessels with their calculated weight as the size."""
    out = []
    for p in next(f[3] for f in FAMILIES if f[0] == "vessel, carbon steel, ordinary"):
        volume = PRICES[p["id"]]["size_SI"]["value"]
        w = vessel(d=72 * IN, length=228 * IN, bar=bar) if p["id"] == "humbird11-t-904" else vessel(volume, PRINTED_PRESSURE.get(p["id"], bar), ld)
        out.append({**p, "size": w["kg"], "wall_mm": w["wall_mm"]})
    return out


def high_pressure_vessels(ld=3.0):
    drum = vessel(PRICES["harris13-a-v-302a"]["size_SI"]["value"], 3500 * 0.0689475729, ld)
    out = [{"id": "harris13-a-v-302a", "kg": drum["kg"], "wall_mm": drum["wall_mm"], "from": "wall calculated"}]
    for name in ("nexant08-vessel-16in", "nexant08-vessel-20in"):
        r = PRICES[name]  # the printed price and price per lb give the weight the seller means
        kg = r["price_each"] / r["steel_price_printed_USD_per_lb"] * 0.45359237
        ro = (16 if "16in" in name else 20) * IN / 2
        p = r["design_pressure"]["value"] * PSI
        z = (2 * STRESS + p) / (2 * STRESS - p)  # 40,000 psi for this steel, Nexant 2008, PDF page 49
        t = 1.648 * IN if "16in" in name else ro * (1 - 1 / math.sqrt(z))
        calc = math.pi * (2 * ro - t) * t * r["size"]["value"] * FT * STEEL
        out.append({"id": name, "kg": kg, "wall_mm": 1000 * t, "from": "printed price / printed price per lb", "kg_calculated_from_wall": calc})
    for v in out:
        v["price"] = money(PRICES[v["id"]])
        v["usd_per_kg"] = v["price"] / v["kg"]
    return out


def vessels_by_weight():
    t, d = 2.5 * IN, 48 * IN  # Nexant 2008, PDF page 49: 48 in x 24 ft, 2.5 in wall, 36,900 lb
    out = {"nexant_check": {"printed_lb": 36900, "calculated_lb": (math.pi * (d + t) * t * 24 * FT + 2 * head_area(d + t) * t) * STEEL / 0.45359237}}
    base = ordinary_vessels()
    out["ordinary"] = holdout(base, HARRIS["vessel"])
    out["ordinary_usd_per_kg"] = [{"id": p["id"], "kg": p["size"], "wall_mm": p["wall_mm"], "usd_per_kg": p["price"] / p["size"]} for p in base]
    out["high_pressure"] = []
    for v in high_pressure_vessels():
        q = predict(base, v["kg"], HARRIS["vessel"])
        row = dict(v)
        if q:
            row.update(predicted=q["price"], error=q["price"] / v["price"] - 1, low=q["low"], high=q["high"], inside=q["low"] <= v["price"] / q["price"] <= q["high"])
        else:
            row["refused"] = "weight more than twice the heaviest ordinary vessel"
            f = line(base, HARRIS["vessel"])
            mx, my = st.fmean(math.log(p["size"]) for p in base), st.fmean(math.log(p["price"]) for p in base)
            row["error_if_extended"] = math.exp(my + f["slope"] * (math.log(v["kg"]) - mx)) / v["price"] - 1
        out["high_pressure"].append(row)
    out["assumed_pressure"] = []
    for bar in (3.5, 7, 10, 20):
        for ld in (2, 3, 5):
            b = ordinary_vessels(bar, ld)
            t = holdout(b, HARRIS["vessel"])
            q = predict(b, vessel(5.0, 20, ld)["kg"], HARRIS["vessel"])
            out["assumed_pressure"].append({"bar": bar, "length_over_diameter": ld, "slope": t["fit"]["slope"], "source_out_inside": t["source_out"].get("inside"),
                                            "source_out_n": t["source_out"]["n"], "price_5m3_20bar": q["price"] if q else None,
                                            "price_5m3_100bar": (predict(b, vessel(5.0, 100, ld)["kg"], HARRIS["vessel"]) or {}).get("price")})
    out["pressure_table_5m3"] = []
    ref = predict(base, vessel(5.0, 10)["kg"], HARRIS["vessel"])["price"]
    for bar in (10, 20, 50, 100, 150, 200, 241):
        w = vessel(5.0, bar)
        q = predict(base, w["kg"], HARRIS["vessel"])
        out["pressure_table_5m3"].append({"bar": bar, "wall_mm": w["wall_mm"], "kg": w["kg"], "price": q["price"] if q else None,
                                          "usd_per_kg": q["price"] / w["kg"] if q else None, "times_10_bar": q["price"] / ref if q else None})
    return out


# ---------------------------------------------------------------- exchangers built up

TUBE_OD, TUBE_WALL, TUBE_LENGTH, PITCH = 0.01905, 0.00165, 6.1, 1.25
ROMA = {"drill_m_min": 0.3, "drill_EUR_h": 31.7, "labour_EUR_h": 22.0, "roll_s": 15.0, "insert_s": 3.0, "year": 2015}
HP_BAR = 3500 * 0.0689475729


def trade(code, year="2025"):
    return TRADE[code][year]["EUR_per_kg"] * INDEX["usd_per_eur"]["annual_mean"][year]


def making():
    """Price of an ordinary carbon steel vessel less its plate, against its weight."""
    return [{**p, "price": p["price"] - p["size"] * trade("720852")} for p in ordinary_vessels()]


MAKING = making()


def making_cost(kg):
    f = line(MAKING, HARRIS["vessel"])
    mx, my = st.fmean(math.log(p["size"]) for p in MAKING), st.fmean(math.log(p["price"]) for p in MAKING)
    return math.exp(my + f["slope"] * (math.log(kg) - mx))


def exchanger(area, bar=10.0, shell_bar=None, carbon_shell=False, tubes="730640", d=None, length=TUBE_LENGTH, overhead=2.0, shells=1):
    """Built-up price in 2025 USD, one item; every part listed."""
    area, p = area / shells, bar / 10
    ps = (shell_bar if shell_bar is not None else bar) / 10
    tw = max(TUBE_WALL, p * TUBE_OD / 2 / (STRESS + 0.4 * p))
    n = area / (math.pi * TUBE_OD * length)
    d = d or math.sqrt(n * math.sqrt(3) / 2 * (PITCH * TUBE_OD) ** 2 * 4 / math.pi) / 0.95
    rho, plate = (STEEL, trade("720852")) if carbon_shell else (STAINLESS, trade("721922"))
    allowance = CORROSION if carbon_shell else 0
    e = 0.85 if max(p, ps) <= 5 else 1.0
    ts, tc = (max(wall(x, d, STRESS, e) + allowance, MIN_WALL) for x in (ps, p))
    sheet = max(0.5 * d * math.sqrt(max(p, ps) / STRESS), 0.025)
    dia = 1.2 * d
    baffles = math.floor(length / (0.6 * d))
    k = math.acos(0.5)  # 25 % cut, Eq. 26
    cut = d * d * (math.pi / 4 * (1 - k / math.pi) + 0.5 * math.sin(k) * 0.25)  # Eq. 25
    kg = {"tubes": n * math.pi * (TUBE_OD - tw) * tw * length * STAINLESS, "shell": math.pi * (d + ts) * ts * length * rho,
          "channels": 2 * math.pi * (d + tc) * tc * d * rho, "covers": 2 * math.pi / 4 * dia ** 2 * sheet * rho,
          "flanges": 6 * math.pi / 4 * (dia ** 2 - d ** 2) * sheet * rho, "tube sheets": 2 * math.pi / 4 * dia ** 2 * sheet * STAINLESS,
          "baffles": baffles * cut * 0.010 * rho}
    body = sum(v for key, v in kg.items() if key != "tubes")
    share = cut / (math.pi / 4 * d * d)
    metres = n * (2 * sheet + baffles * share * 0.010)
    hours_drill = metres / ROMA["drill_m_min"] / 60
    hours_fix = n * (2 * ROMA["roll_s"] + (2 + baffles * share) * ROMA["insert_s"]) / 3600
    work = (hours_drill * ROMA["drill_EUR_h"] + hours_fix * ROMA["labour_EUR_h"]) * overhead * index_ratio("C28", ROMA["year"]) * USD_PER_EUR
    parts = {"tube material": kg["tubes"] * trade(tubes), "body material": (body - kg["tube sheets"]) * plate + kg["tube sheets"] * trade("721922"),
             "making the body": making_cost(body), "drilling and tube fixing": work}
    return {"price": shells * sum(parts.values()), "parts": {k2: shells * v for k2, v in parts.items()}, "tubes": n, "shell_d": d, "body_kg": body,
            "tube_kg": kg["tubes"], "kg": kg, "metres": metres, "hours_drill": hours_drill, "hours_fix": hours_fix, "tube_sheet_mm": 1000 * sheet, "body_kg_in_range": min(q["size"] for q in MAKING) / 2 <= body <= 2 * max(q["size"] for q in MAKING)}


SHELLS = {"wooley99-h-504": (20 * IN, 22 * FT), "wooley99-h-505": (39 * IN, 20 * FT), "wooley99-h-517": (39 * IN, 20 * FT), "wooley99-h-501": (41 * IN, 20 * FT)}


def exchangers():
    rows = []
    for r in PRICES.values():
        if r["family"] != "shell-and-tube exchanger":
            continue
        area, hp = r["size_SI"]["value"], "high pressure" in r["type"]
        d, length = SHELLS.get(r["id"], (None, TUBE_LENGTH))
        args = {"area": area, "bar": HP_BAR if hp else 10.0, "carbon_shell": "carbon steel shell" in r["material"], "d": d, "length": length,
                "shell_bar": 10.0 if hp and "hot-oil" in r["type"] else None}
        doubt = bool(r.get("size_doubt"))
        if doubt:  # as many shells of the printed size as the area needs, tubes 3/4 in on the assumed pitch
            fit = 0.95 ** 2 * math.pi / 4 * d * d / (math.sqrt(3) / 2 * (PITCH * TUBE_OD) ** 2)
            args["shells"] = math.ceil(area / (fit * math.pi * TUBE_OD * length))
        usual, other = ("730441", "730640") if hp else ("730640", "730441")
        q, printed = exchanger(tubes=usual, **args), money(r)
        finished = args.get("shells", 1) * (q["tube_kg"] + q["body_kg"]) * trade("841950")  # after the fact: all weight at the trade value of finished exchangers
        rows.append({"id": r["id"], "area_m2": area, "service": "near 3,000 psig" if hp else "ordinary", "shells_known": not doubt, "shells": args.get("shells", 1),
                     "printed": printed, "printed_per_m2": printed / area, "built_up": q["price"], "error": q["price"] / printed - 1,
                     "inside": 0.60 <= printed / q["price"] <= 1.60, "error_other_tubes": exchanger(tubes=other, **args)["price"] / printed - 1,
                     "error_overhead_1": exchanger(tubes=usual, overhead=1.0, **args)["price"] / printed - 1,
                     "error_overhead_4": exchanger(tubes=usual, overhead=4.0, **args)["price"] / printed - 1, "one_shell_error": exchanger(tubes=usual, **{**args, "shells": 1, "d": None})["price"] / printed - 1 if doubt else None,
                     "after_the_fact_finished_kg_price": finished, "after_the_fact_error": finished / printed - 1, "after_the_fact_inside": 0.60 <= printed / finished <= 1.60,
                     "parts": q["parts"], "shell_d": q["shell_d"], "tubes": q["tubes"], "body_kg": q["body_kg"], "body_kg_in_range": q["body_kg_in_range"]})
    known = [r for r in rows if r["shells_known"]]
    f = line(MAKING, HARRIS["vessel"])
    both = {s: [r for r in known if r["service"] == s] for s in ("ordinary", "near 3,000 psig")}
    return {"rows": rows, "making_the_body": f, "tests": {s: tally(v) for s, v in both.items()}, "all_known": tally(known),
            "after_the_fact": {s: tally([{"error": r["after_the_fact_error"], "inside": r["after_the_fact_inside"]} for r in v]) for s, v in both.items()}}


def tally(rows):
    e = [r["error"] for r in rows]
    return {"n": len(e), "inside": sum(r["inside"] for r in rows), "median_abs_error": st.median(map(abs, e)), "median_error": st.median(e),
            "within_30": sum(abs(x) <= 0.3 for x in e), "worst": [min(e), max(e)]}


# ---------------------------------------------------------------- tray columns, compressors

def tray_columns():
    plates = next(f[3] for f in FAMILIES if f[0] == "packing support plate, stainless")
    base = ordinary_vessels()
    ends = (76 - 32 * 2) * FT  # Humbird 2011, D-501: 76 ft with 32 trays at 24 in

    def shell(sections, bar=3.5, floor=MIN_WALL):
        kg = sum(vessel(d=d, length=h, bar=bar, rho=STAINLESS, corrosion=0, floor=floor)["kg"] for d, h in sections)
        plate = kg * trade("721922")
        return kg, plate + making_cost(kg), min(q["size"] for q in base) / 2 <= kg <= 2 * max(q["size"] for q in base)

    def trays(n, d):
        q = predict(plates, math.pi / 4 * d * d, HARRIS["vessel"], False)
        return None if q is None else n * q["price"]
    cases = [("wooley99-d-501", [(13.5 * FT, 32 * 2 * FT + ends)], [(32, 13.5 * FT)]),
             ("wooley99-d-502", [(11.5 * FT, 44 * 1.5 * FT + ends / 2), (4 * FT, 16 * 1.5 * FT + ends / 2)], [(44, 11.5 * FT), (16, 4 * FT)]),
             ("humbird11-d-501", [(14 * FT, 76 * FT)], [(32, 14 * FT)])]
    rows = []
    for name, sections, sets in cases:
        kg, body, ok = shell(sections)
        t = sum(trays(n, d) for n, d in sets)
        printed = money(PRICES[name])
        thick = shell(sections, floor=0.012)
        rows.append({"id": name, "counted": name != "humbird11-d-501", "printed": printed, "shell_kg": kg, "shell_kg_in_range": ok, "shell": body, "trays": t,
                     "each_tray": t / sum(n for n, _ in sets), "predicted": body + t, "error": (body + t) / printed - 1, "error_shell_12_mm": (thick[1] + t) / printed - 1,
                     "per_tray_that_would_fit": (printed - body) / sum(n for n, _ in sets)})
    return rows


def compressors():
    f = FORMULAS["ig-compressor"]
    lo, hi = (1 + x / 100 for x in f["uncertainty_percent"])

    def formula(mw):
        return f["a"] * mw ** f["b"] * index_ratio("WPU114", f["year"])
    air = {"humbird11-m-505": (460, 300), "humbird11-m-507": (4000, 130), "humbird11-m-904": (400, 125), "wooley99-m-401": (22271, 55), "humbird11-m-401": (8000, 16)}
    kw = {}
    ideal = {k: q * math.log((p + 14.6959) / 14.6959) for k, (q, p) in air.items()}
    ratios = {k: PRICES[k]["size_SI"]["value"] / ideal[k] for k in ideal if k != "humbird11-m-401"}
    kw["humbird11-m-401"] = st.median(ratios.values()) * ideal["humbird11-m-401"]
    h2 = [r for r in PRICES.values() if r["family"] == "compressor" and r["size"]["unit"] == "kg/h"]
    inlet = {"nexant08-hydropac-30": 6250, "nrel14-compressor-33": 20 / 0.0689475729 - 14.6959}

    def h2_ideal(r):
        out = r["service_pressure"]["bar"] + (1.01325 if r["service_pressure"]["unit"] == "psig" else 0)
        inn = (inlet.get(r["id"], 300) + 14.6959) * 0.0689475729
        return r["size"]["value"] / 3600 / 2.01588e-3 * 8.314462618 * 298.15 * math.log(out / inn) / 1000
    known = [r["motor_hp"] * 0.745699872 / h2_ideal(r) for r in h2 if r.get("motor_hp")]
    rows = []
    for r in [x for x in PRICES.values() if x["family"] == "compressor" and x["size"]["unit"] != "kg/h"] + h2:
        name, est = r["id"], False
        if r["size"]["unit"] == "hp":
            p = r["size_SI"]["value"]
        elif r.get("motor_hp"):
            p = r["motor_hp"] * 0.745699872
        else:
            p, est = kw.get(name) or st.median(known) * h2_ideal(r), True
        q, printed = formula(p / 1000), money(r)
        rows.append({"id": name, "kW": p, "kW_estimated": est, "hydrogen": r["size"]["unit"] == "kg/h", "inside_size_limits": f["range"][0] <= p / 1000 <= f["range"][1],
                     "printed": printed, "formula": q, "error": q / printed - 1, "inside_range": lo <= printed / q <= hi})
    return {"rows": rows, "hydrogen_motor_over_ideal": known, "air_shaft_over_ideal_spread": [min(ratios.values()) / st.median(ratios.values()), max(ratios.values()) / st.median(ratios.values())]}


# ---------------------------------------------------------------- the plant

TYPE = {"agitator": "agitator", "exchanger": "shell-and-tube exchanger", "plate": "plate exchanger", "mixer": "inline mixer", "skid": "skidded equipment",
        "solids": "solids handling, filters included", "vessel": "pressure vessel", "pump": "pump", "field": "tank, field erected", "storage": "storage tank",
        "compressor": "compressor, motor driven", "column": "distillation column", "boiler": "boiler", "turbogenerator": "turbogenerator", "cooling tower": "cooling tower"}


def type_factor(item, basis="cran+0.3"):
    if item["type"] == "evaporator":  # the shell-and-tube row in 1999, the evaporator package of davis-2013 after
        name, material = ("evaporator with vapour recompression, package", "stainless steel") if basis == "cran+0.3" else ("shell-and-tube exchanger", None)
    else:
        name, material = TYPE[item["type"]], item["material"]
    rows = [t for t in FACTORS["by_type"] if t["equipment"] == name and t["basis"] == basis and (t["size"] is None or item["type"] == "evaporator")]
    exact = [t for t in rows if t["material"] == material]
    return (exact or rows)[0]["factor"]


def plant(name):
    pl = PLANTS[name]
    items = [i for i in pl["items"] if i["area"] not in pl["not_in_the_total"]]
    bought = sum(i["purchased"] for i in items)
    m = FACTORS["plant_multiplier"]
    direct, indirect = 1 + sum(m["additional direct, share of installed equipment"].values()), 1 + sum(m["indirect, share of total direct cost"].values())
    installed = sum(i["purchased"] * type_factor(i) for i in items)
    own = sum(i["purchased"] * i["printed_factor"] for i in items)
    printed = pl["printed_fixed_capital"]
    isbl = sum(i["purchased"] * type_factor(i) for i in items if i["area"] in pl["isbl_areas"])
    out = {"money_year": pl["money_year"], "purchased_sum_of_lines": bought, "printed_fixed_capital": printed, "printed_over_purchased": printed / bought,
           "by_type": {"installed": installed, "printed_installed": pl["printed_installed_total"], "installed_error": installed / pl["printed_installed_total"] - 1,
                       "average_factor": installed / bought, "fixed_capital": installed * direct * indirect, "error": installed * direct * indirect / printed - 1,
                       "error_extras_on_process_areas_only": (installed + (direct - 1) * isbl) * indirect / printed - 1},
           "printed_factors": {"installed": own, "error": own * direct * indirect / printed - 1}, "by_phase": {}}
    delivery = 1 + FACTORS["by_phase"]["fractions_of_delivered_equipment"]["delivery, share of purchased equipment"][0]
    for site, row in FACTORS["by_phase"]["plant_factor"].items():
        out["by_phase"][site] = {ph: {"fixed_capital": bought * delivery * x, "error": bought * delivery * x / printed - 1} for ph, x in row.items()}
    out["after_the_fact_by_phase_without_delivery"] = {s: bought * row["solid-fluid"] / printed - 1 for s, row in FACTORS["by_phase"]["plant_factor"].items()}
    if "printed_purchased_total" in pl:
        out["gap_in_printed_purchased_total"] = pl["printed_purchased_total"] - bought
        out["by_phase_with_printed_purchased_total"] = {s: pl["printed_purchased_total"] * delivery * row["solid-fluid"] / printed - 1 for s, row in FACTORS["by_phase"]["plant_factor"].items()}
    a, b = out["by_type"]["fixed_capital"], out["by_phase"]["existing site"]["solid-fluid"]["fixed_capital"]
    out["routes_differ"] = max(a, b) / min(a, b) - 1
    big = max(items, key=lambda i: i["purchased"])
    out["largest_item"] = {"id": big["id"], "name": big["name"], "share": big["purchased"] / bought}
    out["type_errors"] = sorted(({"id": i["id"], "type": i["type"], "ours": type_factor(i), "printed": i["printed_factor"],
                                 "effect": i["purchased"] * (type_factor(i) - i["printed_factor"]) / pl["printed_installed_total"]} for i in items), key=lambda x: -abs(x["effect"]))[:6]
    if name == "wooley-1999":
        inst = sum(i["purchased"] * wooley_factor(i) for i in items)
        out["by_type_1999_factors"] = {"installed": inst, "installed_error": inst / pl["printed_installed_total"] - 1, "error": inst * direct * indirect / printed - 1}
    return out


def capture_plant():
    """The CO2 capture design study of rochelle-2022: equipment 183.3 and project 698.3 million USD (search record of 2026-12-23)."""
    note = next(s for s in json.loads((ROOT / "validation/data/searches/2026-12-23-cost-prices-deeper.json").read_text())["sources_opened"] if s["id"] == "rochelle-2022")["note"]
    equipment, project = 183.3, 698.3
    if "183.3 MUSD" not in note or "project 698.3 MUSD" not in note:
        raise ValueError("the search record of the capture plant has changed")
    return {"equipment_MUSD": equipment, "project_MUSD": project, "by_phase_fluid": {s: equipment * 1.10 * row["fluid"] / project - 1 for s, row in FACTORS["by_phase"]["plant_factor"].items()}}


def plant_range():
    """8 of 10 plant totals: scatter of the 92 real factors (wijoseno-2023) with an equipment total good to a factor k."""
    rows = next(s for s in json.loads((ROOT / "validation/data/searches/2026-12-23-cost-prices-deeper.json").read_text())["sources_opened"] if s["id"] == "wijoseno-2023")["plants_total_and_equipment_cost_USD"]
    ln = [math.log(t / e) for _, t, e in rows]
    z = st.NormalDist().inv_cdf(0.9)
    out = [{"equipment_total_within_factor": k, "low": math.expm1(-math.hypot(z * st.stdev(ln), math.log(k))), "high": math.expm1(math.hypot(z * st.stdev(ln), math.log(k)))} for k in (1.0, 1.3, 1.6, 2.0)]
    x = FACTORS["by_phase"]["plant_factor"]["existing site"]["fluid"]
    return {"plants": len(ln), "median_factor": math.exp(st.median(ln)), "range": out,
            "real_plants_within_30": {f"{f:.2f}": sum(abs(f / math.exp(v) - 1) <= 0.30 for v in ln) for f in (math.exp(st.median(ln)), x, x * 1.1)}}


def wooley_factor(i):
    try:
        return type_factor(i, "delta-t")
    except IndexError:
        return {"plate": 2.1, "column": 2.1}.get(i["type"], i["printed_factor"])  # no row of its own in the 1999 table: the printed factor of the line


def contractors_only():
    """After the fact: contractors' prices without EPA, and a fixed range of -40/+60 %."""
    out = {}
    for name in ("storage tank, stainless", "centrifugal pump, stainless", "agitator, stainless"):
        _, _, kind, points = next(f for f in FAMILIES if f[0] == name)
        points = [p for p in points if not p["epa"]]
        both, one = holdout(points, HARRIS[kind]), holdout([p for p in points if p["group"] == "NREL/Harris"], HARRIS[kind])

        def held(rows):
            done = [r for r in rows if r["error"] is not None]
            return {"inside": sum(0.60 <= r["printed"] / r["predicted"] <= 1.60 for r in done), "n": len(done)}
        out[name] = {"two_contractors_fixed_range": {"one_out": held(both["one_out_rows"]), "source_out": held(both["source_out_rows"])},
                     "nrel_harris_only": {"median_abs_error": one["one_out"]["median_abs_error"], "needed_factor": one["one_out"]["needed_factor"], "fixed_range": held(one["one_out_rows"])}}
    return out


def thick_wall_installation():
    """The high-pressure drum: factor on the whole price, against the factor on an ordinary drum of the same volume."""
    r = PRICES["harris13-a-v-302a"]
    vessels = next(f[3] for f in FAMILIES if f[0] == "vessel, stainless, ordinary")
    ordinary = predict(vessels, r["size_SI"]["value"], HARRIS["vessel"])["price"]
    factor, price = 2.0, money(r)
    full, capped = price * factor, price + ordinary * (factor - 1)
    return {"id": r["id"], "price": price, "ordinary_stainless_same_volume": ordinary, "factor": factor, "installed_full_factor": full, "installed_factor_on_ordinary_part": capped, "full_over_capped": full / capped}


# ----------------------------------------------------------------

def run():
    out = {"families": {}}
    for name, unit, kind, points in FAMILIES:
        t = {"unit": unit, **holdout(points, HARRIS[kind])}
        rest = [p for p in points if not p["epa"]]
        if t["sources"].get("EPA") and rest:
            w = holdout(rest, HARRIS[kind])
            t["without_epa"] = {k: w[k] for k in ("prices", "sources", "fit", "one_out", "source_out", "verdict", "why")}
        out["families"][name] = t
    out["after_the_fact_contractors_only"] = contractors_only()
    out["vessels_by_weight"] = vessels_by_weight()
    out["exchangers_built_up"] = exchangers()
    out["tray_columns"] = tray_columns()
    out["compressors_by_formula"] = compressors()
    out["plants"] = {n: plant(n) for n in PLANTS}
    out["capture_plant"], out["plant_range"] = capture_plant(), plant_range()
    out["thick_wall_installation"] = thick_wall_installation()
    return out


def rounded(x):
    if isinstance(x, float):
        return float(f"{x:.6g}")
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    return [rounded(v) for v in x] if isinstance(x, (list, tuple)) else x


def dump(x, depth=0):
    """JSON with one line for each innermost record."""
    if isinstance(x, dict) and (depth < 2 or any(isinstance(v, (dict, list)) for v in x.values())) and x:
        return "{\n" + ",\n".join(" " * (depth + 1) + json.dumps(k) + ": " + dump(v, depth + 1) for k, v in x.items()) + "\n" + " " * depth + "}"
    if isinstance(x, list) and x and isinstance(x[0], dict):
        return "[\n" + ",\n".join(" " * (depth + 1) + json.dumps(v) for v in x) + "\n" + " " * depth + "]"
    return json.dumps(x)


def pct(x):
    return "" if x is None else f"{100 * x:+.0f}"


def report(o):
    print("family | prices (sources) | slope, scatter | one out: inside, median error, within 30, bias, range | source out: the same | verdict")
    for name, t in o["families"].items():
        def cell(s):
            return "-" if not s["n"] else f"{s['inside']}/{s['n']} ({s['refused']} refused), {100 * s['median_abs_error']:.0f} %, {100 * s['within_30']:.0f} %, {s['bias']} {pct(s['median_error'])}, {pct(s['median_range'][0])}/{pct(s['median_range'][1])}, needed x{s['needed_factor']:.2f}"
        f = t["fit"]
        fit = f"{f['slope']:.2f}{'' if f['own'] else ' (Harris)'}, {math.expm1(f['scatter']) * 100:.0f} %" if f else ""
        print(f"{name} | {t['prices']} {t['sources']} | {fit} | {cell(t['one_out'])} | {cell(t['source_out'])} | {t['verdict']}: {t['why']}")
        for g, s in t["by_source_left_out"].items():
            print(f"      {g} out: {cell(s)}")
        if t["by_source_left_out"]:
            print(f"      after the fact, level from the whole line: {cell(t['after_the_fact_line_level']['one_out'])} | {cell(t['after_the_fact_line_level']['source_out'])}")
        if "without_epa" in t:
            w = t["without_epa"]
            print(f"    without EPA: {w['prices']} | {cell(w['one_out'])} | {cell(w['source_out'])} | {w['verdict']}")
    print("\nafter the fact, contractors only:", json.dumps(rounded(o["after_the_fact_contractors_only"])))
    v = o["vessels_by_weight"]
    t = v["ordinary"]
    print("\nvessels by weight:", t["fit"], "\n  one out", t["one_out"], "\n  source out", t["source_out"], "\n ", t["verdict"], v["nexant_check"])
    for r in v["ordinary_usd_per_kg"] + v["high_pressure"] + v["assumed_pressure"] + v["pressure_table_5m3"]:
        print("  ", {k: (round(x, 3) if isinstance(x, float) else x) for k, x in r.items()})
    x = o["exchangers_built_up"]
    print("\nexchangers built up", x["tests"], x["all_known"], x["after_the_fact"], x["making_the_body"])
    for r in x["rows"]:
        print(f"  {r['id']} {r['area_m2']:.0f} m2 {r['service']} shells {r['shells']} printed {r['printed']:,.0f} ({r['printed_per_m2']:.0f}/m2) built {r['built_up']:,.0f} {pct(r['error'])} % other tubes {pct(r['error_other_tubes'])} "
              f"overhead {pct(r['error_overhead_1'])}/{pct(r['error_overhead_4'])} one shell {pct(r['one_shell_error'])} finished kg {pct(r['after_the_fact_error'])} D {r['shell_d']:.2f} body {r['body_kg']:.0f} {r['body_kg_in_range']}", {k: round(p) for k, p in r["parts"].items()})
    for title in ("tray_columns", "thick_wall_installation"):
        print("\n" + title, json.dumps(rounded(o[title]), indent=0)[:3000])
    print("\ncompressors", rounded(o["compressors_by_formula"]["hydrogen_motor_over_ideal"]), rounded(o["compressors_by_formula"]["air_shaft_over_ideal_spread"]))
    for r in o["compressors_by_formula"]["rows"]:
        print(f"  {r['id']} {r['kW']:.0f} kW{'*' if r['kW_estimated'] else ''} limits {r['inside_size_limits']} printed {r['printed']:,.0f} formula {r['formula']:,.0f} {pct(r['error'])} % in range {r['inside_range']}")
    print("\n", rounded(o["capture_plant"]), rounded(o["plant_range"]))
    for n, p in o["plants"].items():
        print("\n" + n, json.dumps(rounded(p)))


if __name__ == "__main__":
    result = run()
    report(result)
    if "--write" in sys.argv:
        head = {"_about": "Results of the price test (proposal 0032, step C2), written by validation/python/price_test.py --write. Money: 2025 USD, purchased, one unit, unless a name says otherwise. error = predicted / printed - 1. low and high: the printed range as factors of the predicted price. The method: docs/COST_METHOD.md. The pass rules: docs/decisions/2026-12-24-02-price-test.md."}
        (COST / "price-test.json").write_text(dump({**head, **rounded(result)}) + "\n")
