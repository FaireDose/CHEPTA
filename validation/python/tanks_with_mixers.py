"""The price of a stirred tank as a sum of parts: vessel by weight, jacket as more weight, coil as a factor, mixer by motor power
(decision docs/decisions/2026-12-25-09-tanks-with-mixers.md, where the rule was written before the comparison).

Reads validation/data/cost/ (prices.json, tender-prices.json, mixing-tank-prices.json), writes mixing-tank-test.json with --write.
Deterministic, standard library, about a second:
    python3 validation/python/tanks_with_mixers.py [--write] [--rows] [--weights]
    python3 validation/python/tanks_with_mixers.py --file FILE --country PL     the frozen test on the prices of another country
Recomputed another way by validation/python/tanks_with_mixers_check.py.

Sources of the equations: wall under inside pressure, UG-27(c)(1) of ASME VIII-1 as printed in NRC ML040150682, PDF page 179 (price_test.py);
wall under vacuum, Windenburg and Trilling 1934, equation 10, US Experimental Model Basin (https://dome.mit.edu/handle/1721.3/48059); from
liquid power to motor, IS 9522:1980, 8.2.2 and 8.2.3.
"""
import json
import math
import statistics as st
import sys

import price_test as c2

NEW = c2.load("mixing-tank-prices.json")
OLD = c2.PRICES
LOW, HIGH = -0.375, 1.5  # calculated over real, less one: a shown 100 means a real 40 to 160
ALL = 10 ** 6            # the level is the line through all like prices
FT = 0.3048

# ---------------------------------------------------------------- weight

RHO_WATER, G = 1000.0, 9.80665
FLOOR, ROOF, JACKET_WALL = 0.006, 0.005, 0.004   # m: least wall, cone roof, jacket: our own choice
YOUNG, SAFETY = 193000.0, 3.0                    # MPa, stainless steel; factor on collapse: our own choice
RING_SHARE = 0.10                                # weight of stiffening rings, share of the shell: our own choice


def vacuum_wall(p, d, spacing):
    """Least wall in m for an outside pressure p in MPa, rings `spacing` apart: 2.60 E (t/D)^2.5 / (L/D - 0.45 (t/D)^0.5) = SAFETY p."""
    lo, hi = 1e-4, d / 4
    for _ in range(80):
        t = (lo + hi) / 2
        lo, hi = (lo, t) if 2.60 * YOUNG * (t / d) ** 2.5 / (spacing / d - 0.45 * math.sqrt(t / d)) > SAFETY * p else (t, hi)
    return hi


def tank_weight(volume, d=None, h=None, hd=1.0, gauge=0.0, vacuum=0.0, jacket=False, rho=c2.STAINLESS, steps=200):
    """kg of an upright cylinder full of water, with 15 % for nozzles and supports. gauge, vacuum in bar. Up to 0.1 bar: flat bottom and cone roof;
    above: two 2:1 ends. The shell gets thinner upwards with the head of liquid."""
    if d is None:
        d = (4 * volume / (math.pi * hd)) ** (1 / 3) if h is None else math.sqrt(4 * volume / (math.pi * h))
    if h is None:
        h = 4 * volume / (math.pi * d * d)
    hold = vacuum_wall(vacuum / 10, d, min(d, h)) if vacuum > 0 else 0.0

    def shell_wall(depth):
        return max(FLOOR, hold, c2.wall(gauge / 10 + RHO_WATER * G * depth / 1e6, d, c2.STRESS, 0.85))
    shell = sum(math.pi * (d + t) * t * h / steps for t in (shell_wall((i + 0.5) * h / steps) for i in range(steps)))
    rings = RING_SHARE * shell if vacuum > 0.1 else 0.0
    if gauge <= 0.1 and vacuum <= 0.1:
        ends = math.pi / 4 * d * d * (max(FLOOR, shell_wall(h)) + ROOF)
    else:
        u = max(FLOOR, hold, c2.head_wall(gauge / 10 + RHO_WATER * G * h / 1e6, d, c2.STRESS, 0.85))
        ends = 2 * c2.head_area(d + u) * u
    coat = JACKET_WALL * jacket_area(d, h) if jacket else 0.0
    return {"kg": (shell + rings + ends + coat) * rho * c2.NOZZLES, "d": d, "h": h, "wall_mm": [1000 * shell_wall(h), 1000 * shell_wall(0)], "jacket_kg": coat * rho * c2.NOZZLES}


def jacket_area(d, h):
    """Cylinder up to 80 % of its height and the bottom, m2: our own choice."""
    return math.pi * d * 0.8 * h + math.pi / 4 * d * d


# ---------------------------------------------------------------- prices of the parts

def money(r):
    """One unit in USD of 2025. Contracts abroad: dollars of the day, then the US index of the kind; 2026 stays."""
    if "tender" in r:
        return r["price_each"] / r["tender"]["rate_to_USD"] * c2.index_ratio(r["index"], min(r["year"], 2025))
    return c2.money(r)


REPORT = {"humbird-2011": "NREL 2011", "humbird-2017": "NREL 2017", "davis-2013": "NREL 2013", "harris-2013": "Harris 2013", "wooley-1999": "Wooley 1999", "epa-wbs-2023": "EPA 2021"}
NEWP = {r["id"]: r for r in NEW["prices"]}
BAR = 0.0689475729
SHAPE = {  # printed in the source: diameter, height in m; gauge pressure, vacuum in bar. Not listed: height = diameter, no pressure
    "humbird11-t-310": {"d": 19 * FT, "h": 120 * FT}, "humbird11-t-204": {"d": 23 * FT, "h": 48 * FT}, "humbird11-t-530": {"d": 14 * FT, "h": 12 * FT},
    "humbird11-t-531": {"d": 14 * FT, "h": 18 * FT}, "humbird11-t-703": {"d": 12 * FT, "h": 15 * FT}, "humbird11-f-400": {"d": 5.75, "h": 11.5},
    "humbird17-200m3": {"d": 15 * FT, "h": 40 * FT, "gauge": BAR, "vacuum": 0.5 * BAR}, "humbird17-300m3": {"hd": 2.7},
    "humbird17-670m3": {"hd": 6.0, "gauge": 45 * BAR, "vacuum": 1.01325, "jacket": True}, "wooley99-f-400": {"d": 36 * FT, "h": 37 * FT, "gauge": 25 * BAR}}
LARGE = ["humbird11-f-300", "humbird11-t-301", "humbird11-t-306", "humbird11-t-310", "humbird11-t-410", "humbird11-t-204", "humbird11-t-209", "humbird11-t-530",
         "humbird11-t-531", "humbird11-t-703", "humbird11-t-760", "harris13-bl-t-204", "wooley99-f-300", "wooley99-f-305", "wooley99-t-301", "wooley99-f-400",
         "davis13-t-306", "humbird17-200m3", "humbird17-670m3"]
COILED = ["humbird11-f-304", "humbird11-f-305", "humbird11-f-400", "humbird17-300m3"]
EPA_VESSELS = [k for k in OLD if k.startswith("epa-vessel-ss-")]


def rec(i):
    return OLD.get(i) or NEWP[i]


def report(r):
    return r.get("group") or REPORT[r["source"]]


def as_point(r, size):
    return {"id": r["id"], "size": size, "price": money(r), "epa": False, "group": report(r)}


def large_tank(i, volume=False):
    r = rec(i)
    v = r["size_SI"]["value"]
    return as_point(r, v if volume else tank_weight(v, **SHAPE.get(i, {}))["kg"])


def small_vessel(i, volume=False):
    v = rec(i)["size_SI"]["value"]
    return as_point(rec(i), v if volume else c2.vessel(v, 10.0, rho=c2.STAINLESS, corrosion=0)["kg"])


def shaft_mixers():
    out = [as_point(r, r["size_SI"]["value"]) for r in OLD.values() if r["family"] == "agitator" and c2.stainless(r)
           and "side" not in r["type"] and "1,800 rpm" not in r["design"] and r["source"] != "epa-wbs-2023"]
    return out + [as_point(r, r["size_SI"]["value"]) for r in NEWP.values() if r["family"] == "shaft mixer, stainless"]


VESSEL_EXPONENT, MIXER_EXPONENT = c2.HARRIS["vessel"], c2.HARRIS["agitator"]


def level(points, size, exponent, nearest=ALL):
    q = c2.predict(points, size, exponent, nearest=nearest) if points else None
    return q and q["price"]


def coil_factor(tanks, out=None):
    """Real price of the tanks with a coil over the line of the tanks without one, geometric mean."""
    k = [p["price"] / level(tanks, p["size"], VESSEL_EXPONENT) for p in map(large_tank, COILED) if p["group"] != out]
    return math.exp(st.fmean(map(math.log, k))) if k else None


def us_vessel(volume, coil=False, out=None, nearest=ALL, **shape):
    """From 45 m3 the contractors' tanks, below that EPA's vessels; both by weight. The report `out` is left out."""
    jacket = shape.pop("jacket", False)
    if volume >= 45:
        w = tank_weight(volume, jacket=jacket, **shape)
        train, kg = [p for p in map(large_tank, LARGE) if p["group"] != out], w["kg"]
    else:
        ld = shape.get("hd", 3.0)
        w = c2.vessel(volume, shape.get("gauge", 10.0), ld, rho=c2.STAINLESS, corrosion=0)
        train, kg = [p for p in map(small_vessel, EPA_VESSELS) if p["group"] != out], w["kg"]
        if jacket:
            kg += JACKET_WALL * jacket_area(w["d"], w["length"]) * c2.STAINLESS * c2.NOZZLES
    price = level(train, kg, VESSEL_EXPONENT, nearest)
    if price is None:
        return {"kg": kg, "price": None, "shape": w}
    k = coil_factor([p for p in map(large_tank, LARGE) if p["group"] != out], out) if coil else 1.0
    return {"kg": kg, "bare": price, "coil_factor": k, "price": price * k, "shape": w, "line": c2.line(train, VESSEL_EXPONENT)}


def us_mixer(kw, out=None, nearest=ALL):
    return level([p for p in shaft_mixers() if p["group"] != out], kw, MIXER_EXPONENT, nearest)


def motor(liquid_kw):
    m = NEW["power"]["motor"]
    return (liquid_kw + max(m["gland_share"] * liquid_kw, m["gland_least_kW"])) / (1 - m["drive_loss_share_of_input"])


# ---------------------------------------------------------------- tests

def row(i, real, calc, group, size, **more):
    e = None if calc is None else calc / real - 1
    return {"id": i, "group": group, "size": size, "real": real, "calculated": calc, "error": e, "inside": None if e is None else LOW <= e <= HIGH, **more}


def verdict(rows):
    done = [r for r in rows if r["error"] is not None]
    n, good, groups = len(done), sum(r["inside"] for r in done), len({r["group"] for r in done})
    word = "too few to judge" if n < 5 else "does not pass" if good < 0.8 * n else "passes" if groups > 1 else "passes, one source: no full pass"
    return {"tested": n, "refused": len(rows) - n, "inside": good, "sources": groups, "verdict": word,
            "median_error_without_sign": st.median(abs(r["error"]) for r in done) if done else None, "median_error": st.median(r["error"] for r in done) if done else None}


def leave_group_out(points, exponent, nearest=ALL):
    return [row(p["id"], p["price"], level([q for q in points if q["group"] != p["group"]], p["size"], exponent, nearest), p["group"], p["size"]) for p in points]


PAIRS = [  # vessel, mixer: two real prices for one tank in the same report
    ("humbird11-f-304", "humbird11-a-304"), ("humbird11-f-305", "humbird11-a-305"), ("humbird11-f-400", "humbird11-a-400"), ("humbird11-f-300", "humbird11-a-300"),
    ("humbird11-t-301", "humbird11-a-301"), ("humbird11-t-306", "humbird11-a-306"), ("humbird11-t-209", "humbird11-a-209"), ("humbird11-t-410", "humbird11-a-410"),
    ("humbird11-t-530", "humbird11-a-530"), ("humbird11-t-760", "humbird11-a-760"), ("wooley99-f-400", "wooley99-a-400")]
SKID_POWER = {  # kW printed for the mixer of that vessel; NREL 2018, PDF page 125, and for two of them Wooley 1999, PDF page 28 (a program's estimate of the power)
    "humbird11-f-301": 0.75, "humbird11-f-401": 0.75 * 0.745699872, "humbird11-f-302": 3.7, "humbird11-f-402": 8 * 0.745699872, "humbird11-f-303": 18.6, "humbird11-f-403": 80 * 0.745699872}


def us_pairs(nearest=ALL):
    out = []
    for v, m in PAIRS:
        rv, rm = rec(v), rec(m)
        g = report(rv)
        a = us_vessel(rv["size_SI"]["value"], coil=v in COILED, out=g, nearest=nearest, **SHAPE.get(v, {}))["price"]
        b = us_mixer(rm["size_SI"]["value"], out=g, nearest=nearest)
        out.append(row(v, money(rv) + money(rm), a + b if a and b else None, g, rv["size_SI"]["value"], kW=rm["size_SI"]["value"], vessel=a, mixer=b, real_vessel=money(rv), real_mixer=money(rm)))
    return out


def us_skids():
    out = []
    for i, kw in SKID_POWER.items():
        r = rec(i)
        v = us_vessel(r["size_SI"]["value"], jacket=True, out="NREL 2011")
        b = us_mixer(kw, out="NREL 2011")
        out.append(row(i, money(r), v["price"] + b if v["price"] and b else None, "NREL 2011", r["size_SI"]["value"], kW=kw, vessel=v["price"], mixer=b))
    return out


# Ukraine: tanks without pressure of public contracts, by weight; the one price of a shaft mixer
UA_TANKS = [r for r in c2.load("tender-prices.json")["prices"] if r["tender"]["country"] == "UA" and r["family"] == "storage tank" and "stainless" not in r["material"]
            and "coil" not in r["type"] and "double" not in r["type"] and "kit" not in r["type"]]
UA_SHAPE = {"ua24-st-25": {"d": 2.76, "length": 5.125}, "ua26-st-25b": {"d": 2.76, "length": 5.125}}


def drum_kg(volume, d=None, length=None):
    return c2.vessel(volume, 0.7, 3.0, d=d, length=length, corrosion=0)["kg"]


def printed_plates(volume, d, shell_mm, bottom_mm, cover_mm, jacket_m2=0.0, jacket_mm=3.0):
    """kg from the walls the contract prints: cylinder, flat bottom and cover, jacket; 15 % for nozzles and supports."""
    h = 4 * volume / (math.pi * d * d)
    steel = math.pi * d * h * shell_mm + math.pi / 4 * d * d * (bottom_mm + cover_mm) + jacket_m2 * jacket_mm
    return steel / 1000 * c2.STEEL * c2.NOZZLES


SHELL_MM = (2 * 8 + 4 * 6) / 6          # six courses: two of 8 mm, four of 6 mm
JACKET_SHARE = 87 / (4 * 120 / 4.6)     # 87 m2 is printed for 120 m3; the same share of the shell for the other size
UA_UNITS = {"ua17-cs-22": (22.0, 2.0, 8.0, 8.0, 8.0, 0.0), "ua16-cs-120": (120.0, 4.6, SHELL_MM, 8.0, 5.0, 87.0), "ua17-cs-120": (120.0, 4.6, SHELL_MM, 8.0, 5.0, 87.0),
            "ua17-cs-104p8": (104.8, 4.0, SHELL_MM, 8.0, 5.0, JACKET_SHARE * 4 * 104.8 / 4.0)}


def ua_sum():
    tanks = [as_point({**r, "group": r["tender"]["buyer_code"]}, drum_kg(r["size_SI"]["value"], **UA_SHAPE.get(r["id"], {}))) for r in UA_TANKS]
    mix = [as_point(NEWP["ua18-mx-2p2"], 2.2)]
    out = []
    for i, (v, d, shell, bottom, cover, jacket) in UA_UNITS.items():
        kg = printed_plates(v, d, shell, bottom, cover, jacket)
        a, b = level(tanks, kg, VESSEL_EXPONENT), level(mix, 3.0, MIXER_EXPONENT)  # 22 m3: power not printed, 3 kW taken
        out.append(row(i, money(NEWP[i]), a + b if a and b else None, NEWP[i]["group"], v, kW=3.0, kg=kg, vessel=a, mixer=b))
    return out, tanks


def direct(family):
    return leave_group_out([as_point(r, r["size_SI"]["value"]) for r in NEWP.values() if r["family"] == family], c2.HARRIS["package"])


def tests():
    large, small, mixers = [large_tank(i) for i in LARGE], [small_vessel(i) for i in EPA_VESSELS], shaft_mixers()
    ua, ua_tanks = ua_sum()
    t = {"US: mixers by power": leave_group_out(mixers, MIXER_EXPONENT),
         "US: large tanks by weight": leave_group_out(large, VESSEL_EXPONENT),
         "US: large tanks by volume": leave_group_out([large_tank(i, True) for i in LARGE], VESSEL_EXPONENT),
         "US: tank with its mixer, two real prices": us_pairs(),
         "US: complete skids with jacket": us_skids(),
         "Ukraine: tanks without pressure by weight": leave_group_out(ua_tanks, VESSEL_EXPONENT),
         "Ukraine: complete tanks with jacket and mixer, installed": ua,
         "Ukraine: glass-lined units, direct": direct("complete unit, glass-lined"),
         "Ukraine: submersible mixers, direct": leave_group_out([as_point(r, r["size_SI"]["value"]) for r in NEWP.values() if r["family"] == "submersible mixer" and "tender" in r], MIXER_EXPONENT)}
    shown = {"US: mixers, three nearest instead of the line": leave_group_out(mixers, MIXER_EXPONENT, 3), "US: large tanks by weight, three nearest": leave_group_out(large, VESSEL_EXPONENT, 3),
             "US: tank with its mixer, three nearest": us_pairs(3)}
    return t, shown, {"mixers": c2.line(mixers, 0.5), "large tanks, kg": c2.line(large, 0.7), "large tanks, m3": c2.line([large_tank(i, True) for i in LARGE], 0.7),
                      "EPA vessels, kg": c2.line(small, 0.7), "Ukrainian tanks, kg": c2.line(ua_tanks, 0.7), "coil factor": coil_factor(large)}


# ---------------------------------------------------------------- worked examples and what the power does

def example(volume, liquid_kw_per_m3, fill=0.8, coil=False, **shape):
    v = us_vessel(volume, coil=coil, **shape)
    liquid = volume * fill * liquid_kw_per_m3
    m = motor(liquid)
    b = us_mixer(m)
    return {"volume": volume, "liquid_m3": volume * fill, "kW_per_m3": liquid_kw_per_m3, "liquid_kW": liquid, "motor_kW": m, "vessel_kg": v["kg"], "bare": v.get("bare"), "coil_factor": v.get("coil_factor"),
            "vessel": v["price"], "mixer": b, "sum": v["price"] + b if v["price"] and b else None}


EXAMPLES = {"30 m3, stainless, jacket, blending": (30.0, "blending of thin liquids", {"jacket": True}), "300 m3, stainless, coil, aerated": (300.0, "gas dispersion, aerated tanks above 200 m3", {"coil": True, "hd": 2.0})}


def examples():
    duty = {d["duty"]: d for d in NEW["power"]["duties"]}
    out = {}
    for name, (v, d, how) in EXAMPLES.items():
        out[name] = {k: example(v, duty[d][k], **how) for k in ("typical", "low", "high")}
        out[name]["every duty"] = {x["duty"]: [example(v, x[k], **how)["sum"] for k in ("low", "typical", "high")] for x in NEW["power"]["duties"]}
    return out


# ---------------------------------------------------------------- added after the first run, in no verdict

NEW_MIXERS = {"nrel18-a-401", "nrel18-a-402", "nrel18-a-403", "us25-mx-rapid-15"}


def first_look():
    """The coordinator's first look, repeated: 17 mixers and six large tanks by volume, one line, the whole report left out."""
    mix = [p for p in shaft_mixers() if p["id"] not in NEW_MIXERS]
    six = [large_tank(i, True) for i in ("humbird11-f-304", "humbird11-f-305", "humbird11-f-400", "humbird17-200m3", "humbird17-300m3", "wooley99-f-305")]
    small = [p for p in mix if p["size"] <= 35]
    return {"17 mixers": {**verdict(leave_group_out(mix, 0.5)), "slope": c2.line(mix, 0.5)["slope"], "at 1 kW": c2.predict(mix, 4, 0.5, nearest=ALL)["price"] / 4 ** c2.line(mix, 0.5)["slope"]},
            "large mixers from those to 35 kW": {p["id"]: level(small, 59, 0.5) * (p["size"] / 59) ** c2.line(small, 0.5)["slope"] / p["price"] - 1 for p in mix if p["size"] > 35},
            "six tanks by volume": {**verdict(leave_group_out(six, 0.7)), "slope": c2.line(six, 0.7)["slope"]},
            "300 m3 with coil and 600 kW, two real prices": [money(rec("humbird11-f-400")), money(rec("humbird11-a-400"))]}


def effects():
    """One assumption changed at a time: the two examples, the 11 tanks with their mixers, the large tanks and the mixers."""
    def now():
        t = tests()[0]
        e = [example(v, next(d for d in NEW["power"]["duties"] if d["duty"] == duty)["typical"], **how)["sum"] for v, duty, how in EXAMPLES.values()]
        return e, [f"{verdict(t[k])['inside']} of {verdict(t[k])['tested']}" for k in ("US: tank with its mixer, two real prices", "US: large tanks by weight", "US: mixers by power")]
    base = now()
    out = {"as fixed": {"examples": base[0], "inside": base[1]}}
    for name, var, value in (("least wall 5 mm", "FLOOR", 0.005), ("least wall 8 mm", "FLOOR", 0.008), ("jacket 3 mm", "JACKET_WALL", 0.003), ("jacket 6 mm", "JACKET_WALL", 0.006),
                             ("no rings for vacuum", "RING_SHARE", 0.0)):
        old = globals()[var]
        globals()[var] = value
        x = now()
        globals()[var] = old
        out[name] = {"examples": [a / b - 1 for a, b in zip(x[0], base[0])], "inside": x[1]}
    keep = NEW["prices"], dict(NEWP)
    del NEWP["us25-mx-rapid-15"]
    x = now()
    NEWP.update({k: v for k, v in keep[1].items() if k not in NEWP})
    out["without the Gwinnett mixer"] = {"examples": [a / b - 1 for a, b in zip(x[0], base[0])], "inside": x[1]}
    return out


def beside_the_program():
    """Fig. 2 of Humbird 2017 comes from a cost program: it is never used. Here only what the sum gives at its sizes, bare 316 vessel, 45 psig and vacuum, and without pressure."""
    size = {200: (15 * FT, 40 * FT), 500: (21 * FT, 51 * FT), 1000: (26 * FT, 66.5 * FT)}
    out = {}
    for v, (d, h) in size.items():
        for kw in (373, 746):
            m = us_mixer(kw)
            out[f"{v} m3, {kw} kW"] = [us_vessel(v, d=d, h=h)["price"] + m, us_vessel(v, d=d, h=h, gauge=45 * BAR, vacuum=1.01325)["price"] + m]
    return out


# ---------------------------------------------------------------- another country, frozen

def other_country(file, country):
    """Records in the form of tender-prices.json. Complete units: size in m3 and a mixer in the text or the field `mixer`. Every price only from the same country."""
    with open(file) as f:
        rows = [r for r in json.load(f)["prices"] if r.get("tender", {}).get("country") == country]

    def text(r):
        return " ".join(str(r.get(k, "")) for k in ("family", "type", "design", "includes")).lower()

    def has_mixer(r):
        return bool(r.get("mixer")) or any(w in text(r) for w in ("agitator", "mixer", "stirr", "mieszad"))

    def metal(r):
        m = r["material"].lower()
        return "glass-lined" if "enamel" in m or "glass" in m else "stainless" if "stainless" in m or "1.44" in m or "1.43" in m or "304" in m or "316" in m else "other"

    def usd(r):
        if r["index"] and c2.INDEX["series"][r["index"]]["place"] not in ("US", "USA", "United States"):
            r = {**r, "index": "WPU1072" if r["size_SI"]["unit"] == "m3" else "WPU114"}
        return money(r)
    m3 = [r for r in rows if r.get("size_SI", {}).get("unit") == "m3"]
    units, bare = [r for r in m3 if has_mixer(r)], [r for r in m3 if not has_mixer(r) and "tank" in r["family"]]
    mix = [{"id": r["id"], "size": r["size_SI"]["value"], "price": usd(r), "epa": False, "group": r["tender"]["buyer_code"]} for r in rows
           if r.get("size_SI", {}).get("unit") == "kW" and ("mixer" in r["family"] or "agitator" in r["family"]) and "submers" not in text(r)]
    direct_rows, sum_rows = [], []
    for r in units:
        g, v, kind = r["tender"]["buyer_code"], r["size_SI"]["value"], metal(r)
        like = [{"id": q["id"], "size": q["size_SI"]["value"], "price": usd(q), "epa": False, "group": q["tender"]["buyer_code"]} for q in units if metal(q) == kind and q["tender"]["buyer_code"] != g]
        direct_rows.append(row(r["id"], usd(r), level(like, v, c2.HARRIS["package"]), g, v, metal=kind))
        jacket = "jacket" in text(r) or "płaszcz" in text(r)
        tanks = [{"id": q["id"], "size": tank_weight(q["size_SI"]["value"])["kg"], "price": usd(q), "epa": False, "group": q["tender"]["buyer_code"]} for q in bare if q["index"] and metal(q) == kind and q["tender"]["buyer_code"] != g]
        kw = (r.get("mixer") or {}).get("kW")
        kw = kw if isinstance(kw, (int, float)) else motor(0.8 * v * 0.1)
        a, b = level(tanks, tank_weight(v, jacket=jacket)["kg"], VESSEL_EXPONENT), level([p for p in mix if p["group"] != g], kw, MIXER_EXPONENT)
        sum_rows.append(row(r["id"], usd(r), a + b if a and b else None, g, v, kW=kw, vessel=a, mixer=b))
    return {f"{country}: complete units, direct": direct_rows, f"{country}: complete units, sum of parts": sum_rows}


def show(t, rows=False):
    for name, rs in t.items():
        v = verdict(rs)
        mid = "" if v["median_error"] is None else f", middle error {100 * v['median_error_without_sign']:.0f} % ({100 * v['median_error']:+.0f} %)"
        print(f"{name}: {v['inside']} of {v['tested']} inside, {v['refused']} refused, {v['sources']} sources{mid}: {v['verdict']}")
        for r in rs if rows else []:
            print(f"    {r['id']:<24}{r['group']:<22}{r['size']:>10.4g}{r['real']:>13,.0f}" + (f"{r['calculated']:>13,.0f}{100 * r['error']:>+7.0f} %" if r["error"] is not None else "      refused"))


def main():
    if "--file" in sys.argv:
        show(other_country(sys.argv[sys.argv.index("--file") + 1], sys.argv[sys.argv.index("--country") + 1]), True)
        return
    if "--weights" in sys.argv:  # no price is read here
        for i in LARGE + COILED:
            w = tank_weight(rec(i)["size_SI"]["value"], **SHAPE.get(i, {}))
            print(f"{i:<20}{rec(i)['size_SI']['value']:>9.1f} m3{w['d']:>7.2f} x{w['h']:>6.2f} m{w['wall_mm'][0]:>6.1f} to{w['wall_mm'][1]:>5.1f} mm{w['kg']:>10,.0f} kg")
        for i, a in UA_UNITS.items():
            print(f"{i:<20}{a[0]:>9.1f} m3 {printed_plates(*a):>10,.0f} kg")
        return
    t, shown, lines = tests()
    ex = examples()
    show(t, "--rows" in sys.argv)
    print("shown, not judged:")
    show(shown)
    added = {"first look, repeated": first_look(), "effects": effects(), "at the sizes of Fig. 2 of Humbird 2017, without and with 45 psig and vacuum": beside_the_program()}
    print(json.dumps({"lines": lines, "added": added}, indent=1))
    if "--write" in sys.argv:
        out = {"_about": "Result of validation/python/tanks_with_mixers.py (decision 2026-12-25-09). Dollars of 2025, one unit.", "target": [LOW, HIGH],
               "judged": {k: {**verdict(v), "rows": v} for k, v in t.items()}, "shown": {k: {**verdict(v), "rows": v} for k, v in shown.items()}, "lines": lines, "examples": ex, "added_after_the_first_run": added}
        (c2.COST / "mixing-tank-test.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
