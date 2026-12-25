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


def index(year):
    recent = pt.INDEX["WPU1072"]["annual_mean"] if hasattr(pt, "INDEX") else json.loads((pt.COST / "indexes.json").read_text())["series"]["WPU1072"]["annual_mean"]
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
    return tm.level([p for p in points if p["group"] not in out], kg, tm.VESSEL_EXPONENT) / (CARBON if carbon else 1.0)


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
    total = sum(shell(w, not is_stainless(r)) for w in kg)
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

if __name__ == "__main__" and "--weights" in sys.argv:
    weights()
