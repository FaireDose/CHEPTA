"""The worked examples of docs/COST_METHOD.md, computed with price_test.py and exchanger_built_up.py (proposal 0032, step C2).

--write puts them into the page, between the lines <!-- example: NAME --> and <!-- end: NAME -->. Without it the page is
compared with the calculation, and any difference is an error. Standard library only, about a second:
python3 validation/python/cost_examples.py [--write]
"""
import math
import pathlib
import re
import statistics as st
import sys

import exchanger_built_up as b
import price_test as t

PAGE = pathlib.Path(__file__).resolve().parents[2] / "docs/COST_METHOD.md"
FAM = {f[0]: f for f in t.FAMILIES}
VESSELS, EXCHANGERS = FAM["vessel, carbon steel, ordinary"][3], FAM["shell-and-tube exchanger, ordinary"][3]
PUMPS, TANKS = FAM["centrifugal pump, carbon steel or water pump"][3], FAM["storage tank, stainless"][3]
VOLUME, HIGH, AREA = 10.0, 100.0, 200.0


def usd(x):
    return f"{x:,.0f}"


def percent(low, high):
    return f"{100 * (low - 1):+.0f} % / {100 * (high - 1):+.0f} %".replace("-", "−")


def spread(q, points):
    share = sum(p["epa"] for p in points if p["id"] in q["near"]) / len(q["near"])
    half = t.T90[q["dof"]] * q["scatter"] * math.sqrt(1 + 1 / len(q["near"]))
    lo = math.hypot(half, share * math.log(t.EPA["high"] / t.EPA["average"]))
    return share, half, lo


def nearest(points, q, size, unit):
    rows = [f"| Price record | Size, {unit} | Price, 2025 $ | Moved to {size:,.0f} {unit} |", "|---|---|---|---|"]
    for name in q["near"]:
        p = next(x for x in points if x["id"] == name)
        rows.append(f"| `{name}` | {p['size']:,.2f} | {usd(p['price'])} | {usd(p['price'] * (size / p['size']) ** q['slope'])} |")
    return rows


def vessel():
    q, r = t.predict(VESSELS, VOLUME, 0.7), t.PRICES["epa-vessel-cs-plint-2000"]
    ratio = t.index_ratio(r["index"], r["year"])
    share, half, lo = spread(q, VESSELS)
    weights = {p["id"]: p for p in t.ordinary_vessels()}
    out = ["The nine ordinary carbon steel vessels. \"Installed\" prices are divided by 1.36. The weight is used in example 2.", "",
           "| Price record | Volume, m³ | Printed price, one unit | Year | Basis | Price, 2025 $ | Weight, kg |", "|---|---|---|---|---|---|---|"]
    for p in sorted(VESSELS, key=lambda x: x["size"]):
        x = t.PRICES[p["id"]]
        out.append(f"| `{p['id']}` | {p['size']:.2f} | {usd(x['price_each'])} | {x['year']} | {x['basis']} | {usd(p['price'])} | {usd(weights[p['id']]['size'])} |")
    out += ["", f"1. **One price moved to 2025.** `{r['id']}`: {usd(r['price_each'])} $ installed, 2021. Index 388.817 / 262.212 = {ratio:.4f}. "
            f"{usd(r['price_each'])} × {ratio:.4f} / 1.36 = **{usd(t.money(r))} $**.",
            f"2. **Slope.** The nine sizes span a factor of {VESSELS and max(p['size'] for p in VESSELS) / min(p['size'] for p in VESSELS):.0f}, more than 3. "
            f"The straight line through ln(price) against ln(volume) has n = **{q['slope']:.4f}** and a scatter s = **{q['scatter']:.4f}**.",
            "3. **The three nearest prices,** moved to 10 m³:", ""] + nearest(VESSELS, q, VOLUME, "m³")
    out += ["", f"4. **Price** = geometric mean of the three = **{usd(q['price'])} $** of 2025, purchased.",
            f"5. **Range.** t = {t.T90[q['dof']]:.4f} for 9 − 2 = 7. t s √(1 + 1/3) = {half:.4f}. Two of the three are EPA prices: "
            f"{share:.3f} × ln(1.73/1.36) = {share * math.log(1.73 / 1.36):.4f}. Together √({half:.4f}² + {share * math.log(1.73 / 1.36):.4f}²) = {lo:.4f}, so the low end is "
            f"e^−{lo:.4f} = {q['low']:.3f} times the price. The high end is {q['high']:.3f} times: **{percent(q['low'], q['high'])}**, from {usd(q['price'] * q['low'])} to {usd(q['price'] * q['high'])} $."]
    return out


def pressure():
    base = t.ordinary_vessels()
    low, high = t.vessel(VOLUME, 10), t.vessel(VOLUME, HIGH)
    a, up = t.predict(base, low["kg"], 0.7), t.predict(base, high["kg"], 0.7)
    d, p, s = high["d"], HIGH / 10, t.STRESS
    shell, head = t.wall(p, d, s, 1.0), t.head_wall(p, d, s, 1.0)
    out = [f"1. **Size.** 10 m³ = (3 π/4 + π/12) D³, so D = **{d:.4f} m** and the cylinder is L = 3 D = {high['length']:.4f} m.",
           f"2. **Wall at 100 bar.** P = 10 MPa, R = {d / 2:.4f} m, S = {s:.2f} MPa, E = 1. t = 10 × {d / 2:.4f} / ({s:.2f} − 0.6 × 10) = {1000 * shell:.2f} mm; with 1.59 mm for corrosion **{high['wall_mm']:.2f} mm**. "
           f"Heads: 10 × {d:.4f} / (2 × {s:.2f} − 0.2 × 10) = {1000 * head:.2f} mm, with corrosion {1000 * (head + t.CORROSION):.2f} mm.",
           f"3. **Weight.** Cylinder π (D + t) t L = {math.pi * (d + high['wall_mm'] / 1000) * high['wall_mm'] / 1000 * high['length']:.4f} m³. "
           f"Two heads of {t.head_area(d + head + t.CORROSION):.4f} m² = {2 * t.head_area(d + head + t.CORROSION) * (head + t.CORROSION):.4f} m³. × 7,850 × 1.15 = **{usd(high['kg'])} kg**.",
           f"4. **At 10 bar** the same steps (E = 0.85) give {low['wall_mm']:.2f} mm and {usd(low['kg'])} kg: 100 bar needs {high['kg'] / low['kg']:.1f} times the steel.",
           f"5. **Price from weight.** Line through the nine vessels, price against weight: n = **{up['slope']:.4f}**, s = {up['scatter']:.4f}. The three nearest in weight:", ""]
    out += nearest(base, up, high["kg"], "kg")
    out += ["", f"6. **Price at 100 bar = {usd(up['price'])} $,** {up['price'] / high['kg']:.2f} $ per kg, range {percent(up['low'], up['high'])}. By the same weight route the 10 bar vessel costs {usd(a['price'])} $ "
            f"({a['price'] / low['kg']:.2f} $ per kg); example 1 gave {usd(t.predict(VESSELS, VOLUME, 0.7)['price'])} $ from the volume. The two routes differ by {100 * (1 - a['price'] / t.predict(VESSELS, VOLUME, 0.7)['price']):.0f} %.",
            "", "**This price must not be used.** No price between 21 and 200 bar exists to check it, and the one welded vessel above 200 bar is missed by 93 %."]
    return out


def exchanger():
    x, q, i = b.build(AREA), t.predict(EXCHANGERS, AREA, 0.7), t.USD_PER_EUR
    kg, parts, h, d = x["kg"], x["parts"], x["hours"], x["shell_d"]
    tube, thin, thick, ring, clad = (b.per_kg(c) for c in ("730640", "720852", "720851", "730791", "721921"))
    sheet, holes, (c, n) = x["sheet_mm"] / 1000, h["drilling"] / b.DRILL / x["tubes"], b.FIT["carbon"]
    handling, body = h["cutting, inserting, handling, testing the tubes"], h["body, with nozzles, inspection, test and papers"]
    return ["200 m², one shell, stainless tubes, carbon steel body, 10 bar, made in the United States.", "",
            f"1. **Tubes.** Each has π × 0.01905 × 6.1 = {math.pi * t.TUBE_OD * 6.1:.5f} m², so N = **{x['tubes']:.1f}**. Weight {usd(x['tube_kg'])} kg.",
            f"2. **Shell.** Diameter √(N × 0.8660 × (1.25 × 0.01905)² × 4/π) / 0.95 = **{d:.4f} m**. Tube sheets 0.5 D √(P/S) = {1000 * sheet:.1f} mm. Baffles: 6.1 / (0.6 D), rounded down = {math.floor(x['length'] / (0.6 * d))}.",
            "3. **Weight without the tubes,** in kg: " + ", ".join(f"{k} {usd(v)}" for k, v in kg.items() if k != "tubes") + f": **{usd(x['body_kg'])} kg**. The tube sheets are stainless.",
            f"4. **Prices per kg** = trade value × {i:.6f} / (1 − 0.182): stainless tube {tube:.3f} $, steel plate to 10 mm {thin:.3f} $, thicker {thick:.3f} $, steel flanges {ring:.3f} $, thick stainless plate {clad:.3f} $.",
            f"5. **Material.** Tubes {usd(x['tube_kg'])} × {tube:.3f} = {usd(parts['tube material'])} $. Body ({usd(kg['shell'])} + {usd(kg['channels'])}) × {thin:.3f} + {usd(kg['flanges'])} × {ring:.3f} + 4/π × ({usd(kg['covers'])} × {thick:.3f} + {usd(kg['tube sheets'])} × {clad:.3f} + "
            f"{usd(kg['baffles'])} × {thin:.3f}) = {usd(parts['body material'])} $. Bolts, 2.11 % of all material: {usd(parts['bolts'])} $.",
            f"6. **Hours for the tubes.** Handling {x['tubes']:.1f} × {b.HANDLE:.4f} = {handling:.1f}. Joints 2 × {x['tubes']:.1f} × {b.ROLL:.4f} = {h['tube joints']:.1f}. Drilling {x['tubes']:.1f} × {holes:.4f} m of hole per tube × {b.DRILL:.4f} = {h['drilling']:.1f}.",
            f"7. **Hours for the body** = {c:.2f} × W^{n:.4f} = {body:.1f} for W = {usd(x['body_kg'])} kg.",
            f"8. **Shop rate** = 3,179.334 M$ / 28.9 M hours × 27.2817 / 24.3208 = {b.RATE_US:.2f} $ per hour.",
            f"9. **Built-up price** = {usd(parts['tube material'])} + {usd(parts['body material'])} + {usd(parts['bolts'])} + {sum(h.values()):.1f} × {b.RATE_US:.2f} = **{usd(x['price'])} $**. "
            f"With the ±60 % rule the real price lies between {usd(0.4 * x['price'])} and {usd(1.6 * x['price'])} $.", "",
            f"**From the published prices** (step 3): n = {q['slope']:.4f}, s = {q['scatter']:.4f}, three nearest:", ""] + nearest(EXCHANGERS, q, AREA, "m²") + \
           ["", f"Price **{usd(q['price'])} $**, range {percent(q['low'], q['high'])}: {q['price'] / x['price']:.1f} times the built-up price. The three are not alike (one is all stainless, one has a floating head), and the range is too wide to be of use."]


def plant_items():
    return [("Vessel, 10 m³, carbon steel, 10 bar (example 1)", 1, t.predict(VESSELS, VOLUME, 0.7)["price"], {"type": "vessel", "material": "carbon steel"}),
            ("Exchanger, 200 m² (example 3, published prices)", 1, t.predict(EXCHANGERS, AREA, 0.7)["price"], {"type": "exchanger", "material": "stainless steel"}),
            ("Centrifugal pump, 50 m³/h, carbon steel", 2, t.predict(PUMPS, 50, 0.8)["price"], {"type": "pump", "material": "carbon steel"}),
            ("Storage tank, 100 m³, stainless", 1, t.predict(TANKS, 100, 0.7)["price"], {"type": "storage", "material": "stainless steel"})]


def plant():
    rows, bought, installed = [], 0, 0
    for name, n, each, kind in plant_items():
        f = t.type_factor(kind)
        bought, installed = bought + n * each, installed + n * each * f
        rows.append(f"| {name} | {n} | {usd(each)} | {usd(n * each)} | {f} | {usd(n * each * f)} |")
    by_type, x = installed * 1.175 * 1.60, t.FACTORS["by_phase"]["plant_factor"]["existing site"]["fluid"]
    by_phase, wide = bought * 1.10 * x, t.plant_range()["range"][-1]
    return ["Four kinds of equipment, only liquids and vapours, on an existing site. The exchanger and the tank have prices the test calls \"not good enough\": the example shows the arithmetic, not a cost.", "",
            "| Item | Number | Price each, 2025 $ | Purchased | Factor | Installed |", "|---|---|---|---|---|---|"] + rows + \
           [f"| **Total** | | | **{usd(bought)}** | | **{usd(installed)}** |", "",
            f"- **By type:** {usd(installed)} × 1.175 × 1.60 = **{usd(by_type)} $**.",
            f"- **By phase** (fluids, existing site): {usd(bought)} × 1.10 × {x} = **{usd(by_phase)} $**.",
            f"- The routes differ by {100 * (max(by_type, by_phase) / min(by_type, by_phase) - 1):.0f} %, less than 30 %, so no warning.",
            f"- **Range,** with an equipment total good to a factor of 2: −{-100 * wide['low']:.0f} % / {100 * wide['high']:+.0f} %, from {usd(by_type * (1 + wide['low']))} to {usd(by_type * (1 + wide['high']))} $ by the first route.",
            f"- The tank alone is {100 * plant_items()[3][2] / bought:.0f} % of the equipment cost. Above 50 % one item deserves a warning, because errors no longer cancel."]


def with_values(function, **values):
    old = {k: getattr(t, k) for k in values}
    try:
        for k, v in values.items():
            setattr(t, k, v)
        t.MAKING = t.making()
        return function()
    finally:
        for k, v in old.items():
            setattr(t, k, v)
        t.MAKING = t.making()


def effects():
    def thick(bar=10.0, ld=3.0):
        return t.predict(t.ordinary_vessels(bar, ld), t.vessel(VOLUME, HIGH, ld)["kg"], 0.7)["price"]

    def hx(**k):
        return b.build(AREA, **k)["price"]

    def hours(**change):
        old = {k: getattr(b, k) for k in change}
        try:
            for k, v in change.items():
                setattr(b, k, v)
            return hx()
        finally:
            for k, v in old.items():
                setattr(b, k, v)

    def body(f):
        return hours(FIT={k: (f * c, n) for k, (c, n) in b.FIT.items()})
    v0, x0 = thick(), hx()

    def row(what, origin, values, base):
        return f"| {what} | {origin} | " + "; ".join(f"{name}: {100 * (v / base - 1):+.0f} %".replace("-", "−") for name, v in values) + " |"
    ours, source = "our own choice", "from a source"
    return ["\"+0 %\" for the vessel means that the assumption cancels: it changes the weight of the priced vessels and of the wanted one alike.", "", "| Assumption | Where from | Effect on the price |", "|---|---|---|", "| *Vessel of example 2, 10 m³ at 100 bar* | | |",
            row("EPA's vessels are for 10 bar", ours + " (EPA prints none)", [("3.5 bar", thick(3.5)), ("20 bar", thick(20))], v0),
            row("Length is 3 × diameter", ours, [("2 ×", thick(ld=2)), ("5 ×", thick(ld=5))], v0),
            row("15 % more weight for nozzles and supports", ours, [("none", with_values(thick, NOZZLES=1.0)), ("30 %", with_values(thick, NOZZLES=1.3))], v0),
            row("Wall at least 6 mm", ours, [("3 mm", with_values(lambda: t.predict([{**p} for p in _floor(0.003)], t.vessel(VOLUME, HIGH)["kg"], 0.7)["price"])), ("10 mm", with_values(lambda: t.predict(_floor(0.010), t.vessel(VOLUME, HIGH)["kg"], 0.7)["price"]))], v0),
            row("Allowable stress 20,000 psi, SA-516 grade 70", source + ": NRC ML040150682, PDF page 399", [("17,500 psi, the older rule", with_values(thick, STRESS=17500 * t.PSI))], v0),
            row("Steel weighs 7,850 kg/m³", ours + ", checked: gives 36,300 lb where Nexant prints 36,900", [("2 % more", with_values(thick, STEEL=7850 * 1.02))], v0),
            "| *Exchanger of example 3, built up* | | |",
            row("Welded tubes", ours, [("seamless", hx(tube="730441"))], x0),
            row("Tubes 19.05 × 1.65 mm", ours, [("wall 2.1 mm", hx(tw=0.0021))], x0),
            row("Tubes 6.1 m long", ours, [("3 m", hx(length=3.0)), ("9 m", hx(length=9.0))], x0),
            row("Tube distance 1.25 × diameter", ours, [("1.5 ×", with_values(hx, PITCH=1.5))], x0),
            row("Tube handling 0.55 h per tube", source + ": Lockheed 1978, Tables H-3 and H-10", [("half", hours(HANDLE=b.HANDLE / 2)), ("double", hours(HANDLE=b.HANDLE * 2))], x0),
            row("Body hours from ordinary vessels", "from the vessel prices", [("30 % fewer", body(0.7)), ("30 % more", body(1.3))], x0),
            row("Metal merchant's margin 18.2 %", source + ": US Census", [("none", hours(MARGIN=1.0))], x0),
            row("10 bar where no pressure is printed", ours, [("20 bar", hx(bar=20.0))], x0)]


def _floor(m):
    return [{**p, "size": t.vessel(d=72 * t.IN, length=228 * t.IN, bar=10, floor=m)["kg"] if p["id"] == "humbird11-t-904"
             else t.vessel(t.PRICES[p["id"]]["size_SI"]["value"], t.PRINTED_PRESSURE.get(p["id"], 10.0), 3.0, floor=m)["kg"]} for p in VESSELS]


def main():
    text = PAGE.read_text()
    new = text
    for name, make in (("vessel", vessel), ("pressure", pressure), ("exchanger", exchanger), ("plant", plant), ("effects", effects)):
        a, z = f"<!-- example: {name} -->\n", f"<!-- end: {name} -->"
        if text.count(a) != 1 or text.count(z) != 1:
            sys.exit(f"{PAGE.name}: the marks of {name} are missing")
        new = re.sub(re.escape(a) + ".*?" + re.escape(z), lambda _: a + "\n".join(make()) + "\n" + z, new, flags=re.S)
    if "--write" in sys.argv:
        PAGE.write_text(new)
    elif new != text:
        sys.exit("docs/COST_METHOD.md differs from the calculation: run cost_examples.py --write")
    print("the worked examples agree with the calculation")


if __name__ == "__main__":
    main()
