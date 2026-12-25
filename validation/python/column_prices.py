"""The price of a distillation or stripping column: shell by weight plus internals (decision docs/decisions/2026-12-25-12-column-prices.md,
where the rule was written before the comparison).

Reads validation/data/cost/ (column-prices.json, column-estimates.json and the records of the stainless tanks), writes column-price-test.json with --write.
Deterministic, standard library, about a second:
    python3 validation/python/column_prices.py [--write] [--weights]      --weights reads no price
Recomputed another way by validation/python/column_prices_check.py.

Sources of the equations: wall and weight, section 9 of docs/COST_METHOD.md (price_test.py, vessels_by_weight.py); price of stainless steel by weight,
section 22 (tanks_with_mixers.py); trays, Guthrie's formula as printed in Molecules 27 (2022) 3802, Equation 9 (published-formulas.json).
"""
import json
import math
import statistics as st
import sys

import price_test as pt
import published_formulas as pf
import tanks_with_mixers as tm
import vessels_by_weight as vw

BOOK = pt.load("column-prices.json")
PRICES = {r["id"]: r for r in BOOK["prices"]}
LONG = pt.load("steel-and-tanks-index.json")["series"]["WPU1072"]
LOW, HIGH = -0.375, 1.5
CARBON = 2.0            # stainless over carbon steel at the same size: EPA, five sizes (decision 2026-12-25-08, part 3)
SLOPE = vw.SLOPE        # 0.86, the accepted exponent for a weight
ENDS_M = 4.0            # m above and below the trays where only trays and spacing are printed (the choice of pull request 335)
SPACING_M = 0.6         # m, where no spacing is printed
LIMIT_BAR = 21.0
INITIAL_D, INITIAL_BAR = (0.6, 5.0), (0.95, 6.5)     # m and bar absolute: where the published formula is the initial price (maintainer, 2026-12-25); the figures behind it: 0.6 to 4.2 m, to 6.5 bar


def index(year):
    recent = pt.INDEX["series"]["WPU1072"]["annual_mean"]
    return recent.get(str(year)) or LONG[str(year)]


def money(price, year):
    """USD of the year to USD of 2025, index of metal tanks."""
    return price * index(2025) / index(year)


def height(r):
    return r["height_m"] or (r["trays"] - 1) * r.get("spacing_m", SPACING_M) + ENDS_M


def is_stainless(r):
    return "304" in r["material"] or r["material"] == "not printed"


def kilograms(r, printed=True):
    """Weight of each shell in the price: printed, else section 9 with the printed shape, wall and design pressure."""
    if printed and r.get("weights_each_kg"):
        return r["weights_each_kg"]
    if printed and r["weight_kg"]:
        return [r["weight_kg"]]
    return [vw.weight(d=r["diameter_m"], length=height(r), wall_mm=r["wall_mm"], bar=r["design_pressure_barg"], stainless=is_stainless(r))["kg"]]


LARGE = [tm.large_tank(i) for i in tm.LARGE]
SMALL = [tm.small_vessel(i) for i in tm.EPA_VESSELS]
SWITCH_KG = tm.tank_weight(45.0)["kg"]


def shell(kg, carbon=False, out=()):
    """Route 1. Accepted line of section 22 through stainless tanks: the large ones from the weight of a 45 m3 tank up, EPA's vessels below."""
    points = LARGE if kg >= SWITCH_KG else SMALL
    price = tm.level([p for p in points if p["group"] not in out], kg, tm.VESSEL_EXPONENT)
    return price and price / (CARBON if carbon else 1.0)


def packing_per_m3():
    """Real bids for internals of the two Bechtel columns over the packed volume, mean of two bidders, structured stainless steel, USD of 2025."""
    each = []
    for i, bed in (("bechtel-stripper-1", 20.0), ("bechtel-absorber-1", 19.0)):
        r = PRICES[i]
        each.append(money(r["internals_price"], r["year"]) / (math.pi / 4 * r["diameter_m"] ** 2 * bed))
    return st.fmean(each)


def trays(d, h, stainless):
    return pf.tray_column([(d, h, 0, 0)], "stainless steel", "stainless steel" if stainless else "carbon steel")[1]


def calculated(r, printed=True):
    """Route 1 for what the price covers."""
    kg = kilograms(r, printed)
    parts = [shell(w, not is_stainless(r)) for w in kg]
    if not all(parts):
        raise SystemExit(f"{r.get('id')}: {kg} kg is outside the tanks behind the line")
    total = sum(parts)
    if "packed" in r["covers"]:
        total += packing_per_m3() * math.pi / 4 * r["diameter_m"] ** 2 * height(r) / 2      # half the height is packed
    if "tray" in r["covers"]:
        total += trays(r["diameter_m"], height(r), is_stainless(r))
    return total


def shell_real(r):
    """The shell alone, for the level of route 2: a price for the whole column less the calculated packing."""
    p = money(r["price_each"], r["year"])
    return p - packing_per_m3() * math.pi / 4 * r["diameter_m"] ** 2 * height(r) / 2 if "packed" in r["covers"] else p


def by_other_columns(r, pool):
    """Route 2. The real columns of the other sources, each moved with weight^0.86, geometric mean."""
    lev = []
    for o in pool:
        if o["source"] == r["source"] or o["covers"] == "two shells":
            continue
        lev.append(shell_real(o) / kilograms(o)[0] ** SLOPE)
    if not lev:
        return None
    total = sum(math.exp(st.fmean(map(math.log, lev))) * w ** SLOPE for w in kilograms(r))
    return total + (money(r["price_each"], r["year"]) - shell_real(r))


def guthrie(r):
    """Route 3, for comparison: the published formula of section 17, not for printed weights without a shape."""
    if not r["diameter_m"]:
        return None
    a, b = pf.tray_column([(r["diameter_m"], height(r), 0, 0)], "stainless steel" if is_stainless(r) else "carbon steel", "stainless steel" if is_stainless(r) else "carbon steel")
    return a + (b if "tray" in r["covers"] else calculated(r) - sum(shell(w, not is_stainless(r)) for w in kilograms(r)))


def inside(e):
    return e is not None and LOW <= e <= HIGH


def row(r, pool):
    real = money(r["price_each"], r["year"])
    out = {"id": r["id"], "source": r["source"], "covers": r["covers"], "kg": sum(kilograms(r)), "calculated_kg": sum(kilograms(r, False)) if r["diameter_m"] else None, "real": real}
    for name, v in (("by_weight", calculated(r)), ("by_other_columns", by_other_columns(r, pool)), ("guthrie", guthrie(r))):
        out[name] = v
        out[name + "_error"] = v / real - 1 if v else None
    return out


def weights():
    for r in PRICES.values():
        if r["diameter_m"] or r["weight_kg"]:
            print(f"{r['id']:26s} printed {r['weight_kg'] or 0:9.0f}  calculated {sum(kilograms(r, False)) if r['diameter_m'] else 0:9.0f} kg")
    print(f"large tanks from {SWITCH_KG:.0f} kg; lines from {min(p['size'] for p in SMALL):.0f} to {max(p['size'] for p in SMALL):.0f} and {min(p['size'] for p in LARGE):.0f} to {max(p['size'] for p in LARGE):.0f} kg")


def without_nrel(r):
    """Route 1 with the tanks of the NREL reports (Harris Group's quotes) left out."""
    kg = kilograms(r)
    out = {p["group"] for p in LARGE if "NREL" in p["group"] or "Harris" in p["group"]}
    base = sum(shell(w, not is_stainless(r)) for w in kg)
    rest = [shell(w, not is_stainless(r), out) for w in kg]
    return calculated(r) - base + sum(rest) if all(rest) else None      # refused: more than a factor of 2 outside the tanks that remain


TALL = 2.3              # printed over calculated weight of the four columns of Pritchard 1981 up to 2 bar


def heavier(r):
    """Route 1b: calculated weight x 2.3 for a column below 10 bar without a printed weight or wall."""
    if r["weight_kg"] or r.get("weights_each_kg") or r["wall_mm"] or r["design_pressure_barg"] >= 10:
        return calculated(r)
    w = kilograms(r)[0]
    more = shell(TALL * w, not is_stainless(r))
    return more and calculated(r) - shell(w, not is_stainless(r)) + more


def compare(r, pool):
    out = row(r, pool)
    for name, v in (("without_nrel", without_nrel(r)), ("heavier", heavier(r))):
        out[name], out[name + "_error"] = v, v / out["real"] - 1 if v else None
    return out


def wooley():
    """The two US tray columns of 1996, from a contractor's own database; sections as in published_formulas.py."""
    out = []
    for i in ("wooley99-d-501", "wooley99-d-502"):
        real = money(pt.PRICES[i]["price"], 1996)
        kg = [vw.weight(d=d, length=h, bar=0.0, stainless=True)["kg"] for d, h, *_ in pf.COLUMNS[i]]
        tray = sum(trays(d, h, True) for d, h, *_ in pf.COLUMNS[i])
        a, b = sum(map(shell, kg)) + tray, sum(shell(TALL * w) for w in kg) + tray
        g = sum(pf.tray_column(pf.COLUMNS[i]))
        out.append({"id": i, "real": real, "kg": sum(kg), "guthrie": g, "guthrie_error": g / real - 1, "by_weight": a, "by_weight_error": a / real - 1, "heavier": b, "heavier_error": b / real - 1})
    return out


def program(d, n):
    """ICARUS table of Loh 2002 (kind E): valve trays, 15 psig, nearest table widths, straight line in both; x 2.8 for 304 steel; to 2025."""
    t = pt.load("program-tables-1998.json")
    rows = t["tables"]["valve tray column"]["15"]

    def at(width):
        c = sorted((k, p) for w, k, p in rows if w == width)
        lo = max((x for x in c if x[0] <= n), default=c[0])
        hi = min((x for x in c if x[0] >= n), default=c[-1])
        return lo[1] if lo[0] == hi[0] else lo[1] + (hi[1] - lo[1]) * (n - lo[0]) / (hi[0] - lo[0])
    widths = sorted({w for w, *_ in rows})
    ft = d / 0.3048
    if not widths[0] <= ft <= widths[-1]:
        return None
    lo, hi = max(w for w in widths if w <= ft), min(w for w in widths if w >= ft)
    p = at(lo) if lo == hi else at(lo) + (at(hi) - at(lo)) * (ft - lo) / (hi - lo)
    return money(p, 1998)


def estimates():
    """Printed estimates against the same column by the routes."""
    out = []
    for e in pt.load("column-estimates.json")["estimates"]:
        r = {**e, "covers": "whole tray column", "wall_mm": None, "weight_kg": None, "design_pressure_barg": e.get("design_pressure_barg", 0.0)}
        ref = money(e["price"], e["year"])
        out.append({"id": e["id"], "printed": ref, "by_weight_over_printed": calculated(r) / ref, "heavier_over_printed": heavier(r) and heavier(r) / ref, "guthrie_over_printed": guthrie(r) / ref})
    return out


# Tray columns of the five plants, sizes from pull request 335 (five-plants-equipment.json there): plant, item, width m,
# trays in all, shells in series, bar absolute, stainless
PLANTS = [
    ('ethyl acetate', '5', 3.284, 13, 1, 1.0, True),
    ('ethyl acetate', '11', 2.732, 51, 1, 1.0, True),
    ('ethyl acetate', '15', 2.982, 25, 1, 1.0, True),
    ('ethyl acetate', 'finishing column', 1.32, 14, 1, 1.0, True),
    ('butyl acetate', 'T-101', 4.942, 120, 2, 3.24, True),
    ('butyl acetate', 'T-102', 1.577, 59, 1, 1.42, True),
    ('butyl acetate', 'T-103', 1.473, 28, 1, 1.42, True),
    ('ethylene glycol', 'Dehydration Tower', 7.985, 15, 1, 0.2, False),
    ('ethylene glycol', 'Purification Tower', 4.811, 26, 1, 0.13, False),
    ('benzene (HDA)', 'stabiliser', 0.591, 13, 1, 2.8, False),
    ('benzene (HDA)', 'benzene column', 1.39, 39, 1, 2.8, False)]


def plants():
    out = []
    for plant, name, d, total, shells, bar, ss in PLANTS:
        n = math.ceil(total / shells)
        r = {"diameter_m": d, "height_m": n * SPACING_M + ENDS_M, "trays": n, "design_pressure_barg": max(bar - 1.01325, 0.0), "material": "304 stainless steel" if ss else "carbon steel",
             "covers": "whole tray column", "wall_mm": None, "weight_kg": None}
        p = program(d, n)
        out.append({"plant": plant, "item": name, "d": d, "h": r["height_m"], "trays": total, "shells": shells, "stainless": ss, "kg_each": kilograms(r)[0],
                    "by_weight": shells * calculated(r), "heavier": heavier(r) and shells * heavier(r), "guthrie": shells * guthrie(r), "module": shells * module(d, r["height_m"], n, ss), "program_1998": p and shells * p * (2.8 if ss else 1.0)})
    return out


def module(d, h, n, stainless):
    """Added after the run, for the spread only: the other published formula of section 17, vessel + sieve trays."""
    m = "stainless steel" if stainless else "carbon steel"
    return sum(pf.tray_column_module([(d, h, n, 0)], m, m))


def tally(rows, route):
    e = [r[route + "_error"] for r in rows if r.get(route + "_error") is not None]
    return {"inside": sum(map(inside, e)), "tested": len(e), "median_abs_error": st.median(map(abs, e)) if e else None, "geometric_mean_ratio": math.exp(st.fmean(math.log(1 + x) for x in e)) if e else None}


ROUTES = ("by_weight", "heavier", "without_nrel", "by_other_columns", "guthrie")


def results():
    pool = [r for r in PRICES.values() if r["in_test"]]
    real = [compare(r, pool) for r in pool]
    first = [r for r in PRICES.values() if r["in_test"] or r.get("in_first_run")]        # the run as made, before the review moved one price
    before = [compare(r, first) for r in first]
    shown = [compare(PRICES[i], pool) for i in ("bechtel-absorber-1", "okstate-quote")]
    unclear = [r for r in PRICES.values() if r["list"] == "unclear" and r["id"] != "katzen-t-514"]
    low = [compare(r, pool) for r in unclear if r["design_pressure_barg"] <= LIMIT_BAR]
    high = [compare(r, pool) for r in unclear if r["design_pressure_barg"] > LIMIT_BAR]
    return {"_about": "Written by validation/python/column_prices.py --write (decision 2026-12-25-12). Error = calculated over real, less one. USD of 2025.",
            "packing_per_m3": packing_per_m3(), "switch_kg": SWITCH_KG,
            "real": real, "real_tally": {k: tally(real, k) for k in ROUTES}, "verdict": "none: %d prices, five are needed" % len(real) if len(real) < 5 else "see tally",
            "first_run": before, "first_run_tally": {k: tally(before, k) for k in ROUTES}, "shown": shown, "contractor_database": wooley(), "unclear": low, "unclear_tally": {k: tally(low, k) for k in ROUTES}, "above_21_bar": high, "initial_price": initial(low, wooley(), real, shown),
            "estimates": estimates(), "plants": plants()}


def initial(unclear, contractor, real, shown):
    """Added after the run on the maintainer's word: the published formula against the figures of engineering companies (the prices of unclear origin up to
    21 bar and the contractor's own data), and beside it against the makers' quotes. No test on real prices."""
    pick = lambda rows: [{"id": r["id"], "covers": r.get("covers", "whole tray column"), "figure": r["real"], "formula": r["guthrie"], "error": r["guthrie_error"], "inside": inside(r["guthrie_error"])} for r in rows if r.get("guthrie")]
    a, b = pick(unclear + contractor), pick(real + shown)
    count = lambda rows: [sum(r["inside"] for r in rows), len(rows)]
    return {"engineering_companies": a, "inside": count(a), "whole_tray_columns": count([r for r in a if r["covers"] == "whole tray column"]), "median_abs_error": st.median(abs(r["error"]) for r in a),
            "makers": b, "makers_inside": count(b)}


def rounded(x):
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, list):
        return [rounded(v) for v in x]
    return float("%.6g" % x) if isinstance(x, float) else x


def main():
    if "--weights" in sys.argv:
        return weights()
    out = rounded(results())
    if "--write" in sys.argv:
        (pt.COST / "column-price-test.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    pct = lambda e: "    –" if e is None else f"{100 * e:+5.0f}"
    for part in ("real", "first_run", "shown", "unclear", "above_21_bar"):
        print("##", part, "| error in % by", ", ".join(ROUTES))
        for r in out[part]:
            print(f"{r['id']:24s} {r['kg']:8.0f} kg  real {r['real']:11,.0f}  " + " ".join(pct(r[k + "_error"]) for k in ROUTES))
    for k in ("real_tally", "first_run_tally", "unclear_tally"):
        print(k, {a: (b["inside"], b["tested"], round(b["median_abs_error"], 2), round(b["geometric_mean_ratio"], 2)) for a, b in out[k].items()})
    for r in out["contractor_database"]:
        print(r["id"], round(r["real"]), pct(r["by_weight_error"]), pct(r["heavier_error"]))
    for r in out["estimates"]:
        print(r)
    for r in out["plants"]:
        print({k: (round(v) if isinstance(v, float) and v > 100 else v) for k, v in r.items()})
    print("initial price:", {k: v for k, v in out["initial_price"].items() if not isinstance(v, list) or len(v) == 2})
    print("packing", out["packing_per_m3"], out["verdict"])


if __name__ == "__main__":
    main()
