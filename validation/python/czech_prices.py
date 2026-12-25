"""How well do Czech contract prices predict each other, and how do they compare with Ukrainian and US prices of the same kind
and size (docs/decisions/2026-12-25-05-czech-contract-prices.md, whose Part 1 states the rule and was committed before the run).

- inside Czechia: each price is calculated from the prices of the other buyers with predict() of price_test.py, unchanged;
  inside the target when calculated over real, less one, is between -37.5 % and +150 % (a shown 100 means 40 to 160);
- between countries: one common slope and one factor for each kind, over the sizes both have (within a factor of 2), as in
  tender_prices.py.

Reads validation/data/cost/, writes nothing, no network, standard library, under a second:
python3 validation/python/czech_prices.py [--rows]
"""
import math
import statistics as st
import sys

import price_test as pt
import tender_prices as tp

LOW, HIGH = 100 / 160 - 1, 100 / 40 - 1  # calculated over real, less one
CZ = [r for r in tp.TENDERS if r["tender"]["country"] == "CZ"]


def unit(r):
    return r["size_SI"]["unit"]


def plastic(r):
    return r["material"].startswith("plastic")


GROUPS = [  # name, exponent of price_test.py, records
    ("shell-and-tube exchangers", "exchanger", lambda r: r["family"] == "shell-and-tube exchanger"),
    ("plate exchangers, brazed", "exchanger", lambda r: r["family"] == "plate exchanger"),
    ("pressure vessels", "vessel", lambda r: r["family"] == "pressure vessel"),
    ("tanks, steel", "tank", lambda r: r["family"] == "storage tank" and not plastic(r)),
    ("tanks, plastic", "tank", lambda r: r["family"] == "storage tank" and plastic(r)),
    ("air compressors, screw", "compressor", lambda r: r["family"] == "compressor" and "screw" in r["type"]),
    ("air compressors, piston", "compressor", lambda r: r["family"] == "compressor" and "piston" in r["type"]),
    ("blowers", "compressor", lambda r: r["family"] == "blower"),
    ("pumps, submersible, by flow", "pump", lambda r: r["family"] == "pump" and unit(r) == "m3/h" and "submersible" in r["type"]),
    ("pumps, dry, by flow", "pump", lambda r: r["family"] == "pump" and unit(r) == "m3/h" and "submersible" not in r["type"]),
    ("pumps, by motor power", "pump", lambda r: r["family"] == "pump" and unit(r) == "kW"),
    ("mixers, submersible", "agitator", lambda r: r["family"] == "submersible mixer"),
]


def points(test):
    return [{"id": r["id"], "size": tp.size(r), "price": tp.usd_2025(r), "epa": False, "group": r["tender"]["buyer_code"]} for r in CZ if test(r)]


def buyer_out(pts, exponent):
    """Error of each price that can be calculated from the other buyers, and the number of refused ones."""
    rows = []
    for p in pts:
        train = [q for q in pts if q["group"] != p["group"]]
        q = pt.predict(train, p["size"], pt.HARRIS[exponent]) if train else None
        rows.append((p, q and q["price"] / p["price"] - 1))
    return rows


def result(pts, exponent):
    rows = buyer_out(pts, exponent)
    e = [x for _, x in rows if x is not None]
    out = {"prices": len(pts), "buyers": len({p["group"] for p in pts}), "calculated": len(e), "rows": rows}
    if e:
        out.update(inside=sum(LOW - 1e-9 <= x <= HIGH + 1e-9 for x in e), median=st.median(map(abs, e)), middle=st.median(e))
    if len(e) < 5 or out["buyers"] < 3:
        out["verdict"] = "not testable"
    else:
        out["verdict"] = "passes" if out["inside"] / len(e) >= 0.8 else "fails"
    return out


def make(r):
    """Maker of a brazed plate exchanger, from the type code."""
    return "SWEP" if "SWEP" in r["design"] else "Alfa Laval"


def after_the_run():
    """Asked after the first run, not part of the rule: does the pass of the plate exchangers hold with a stricter reading?"""
    plates = [r for r in CZ if r["family"] == "plate exchanger"]
    exact = [r for r in plates if "calculated" not in r["design"]]
    yield "plate exchangers, only sizes the maker prints for the exact type", result(points(lambda r: r in exact), "exchanger")
    other = [{**p, "group": make(next(r for r in plates if r["id"] == p["id"]))} for p in points(lambda r: r in plates)]
    yield "plate exchangers, a whole maker left out", result(other, "exchanger")


def like(family, words=(), without=(), unit_=None, material=lambda m: True):
    def test(r):
        return (r["family"] == family and (not words or any(w in r["type"] for w in words)) and not any(w in r["type"] for w in without)
                and "size_SI" in r and (unit_ is None or unit(r) == unit_) and material(r["material"]) and not r.get("size_doubt"))
    return test


PAIRS = [  # kind, Czech records, records of the other country, what is not alike
    ("shell-and-tube exchangers", like("shell-and-tube exchanger"), like("shell-and-tube exchanger", without=("high pressure",)), "CZ: small stainless steam heaters from a catalogue"),
    ("plate exchangers, stainless plates", like("plate exchanger"), like("plate exchanger", material=lambda m: "nickel" not in m), "CZ: brazed; UA and US: mostly with a frame and gaskets"),
    ("pressure vessels", like("pressure vessel", unit_="m3"), like("pressure vessel", unit_="m3", without=("internals", "jacketed")), "CZ: small water vessels, partly stainless"),
    ("tanks, steel", like("storage tank", material=lambda m: not m.startswith("plastic")), like("storage tank", without=("glass", "fermentation", "floating", "vertical cylindrical", "flash"), material=lambda m: "steel" in m), "CZ: one stainless, one insulated"),
    ("air compressors, by motor power", like("compressor", ("screw",)), like("compressor", without=("piston", "hydrogen"), unit_="kW"), "packaged screw machines"),
    ("blowers, by flow", like("blower"), like("blower", unit_="m3/h"), "different types"),
    ("pumps, by flow", like("pump", unit_="m3/h"), like("pump", without=("feed",), unit_="m3/h"), "CZ: mostly submersible or lined pumps"),
]


def ratio(cz_test, other_test, country, own=None, extra=()):
    """Common slope of the two countries and the factor Czech over other, over the sizes both have. own: records of another
    country in place of the Czech ones (polish_prices.py); extra: more records for the other side."""
    pool = [*extra] + [r for r in tp.TENDERS if r["tender"]["country"] == country] + ([r for r in tp.PRICES if r["currency"] == "USD"] if country == "US" else [])
    a = [(tp.size(r), tp.usd_2025(r)) for r in (CZ if own is None else own) if cz_test(r)]
    b = [(tp.size(r), tp.usd_2025(r)) for r in pool if other_test(r)]
    if min(len(a), len(b)) < 2:
        return None
    lo, hi = max(min(x for x, _ in g) for g in (a, b)) / 2, min(max(x for x, _ in g) for g in (a, b)) * 2
    a, b = ([p for p in g if lo <= p[0] <= hi] for g in (a, b))
    if min(len(a), len(b)) < 2 or len({x for x, _ in a + b}) < 3:
        return None
    k = tp.slope([a, b])
    la, lb = (st.fmean(math.log(y) - k * math.log(x) for x, y in g) for g in (a, b))
    left = [math.log(y) - k * math.log(x) - m for g, m in ((a, la), (b, lb)) for x, y in g]
    s = math.sqrt(sum(e * e for e in left) / (len(left) - 3)) if len(left) > 3 else float("nan")
    return {"n": (len(a), len(b)), "sizes": (min(x for x, _ in a + b), max(x for x, _ in a + b)), "slope": k, "factor": math.exp(la - lb),
            "error": math.exp(s * math.sqrt(1 / len(a) + 1 / len(b)))}


def main():
    print(f"{len(CZ)} Czech prices of {len({r['tender']['buyer_code'] for r in CZ})} buyers. A whole buyer left out:")
    for name, exponent, test in GROUPS:
        pts = points(test)
        if not pts:
            continue
        r = result(pts, exponent)
        head = f"  {name}: {r['prices']} prices, {r['buyers']} buyers, {min(p['size'] for p in pts):g} to {max(p['size'] for p in pts):g}; {r['calculated']} calculated"
        print(head + (f", {r['inside']} inside, median error {r['median']:.0%}, middle {r['middle']:+.0%}" if r["calculated"] else "") + f": {r['verdict']}")
        if "--rows" in sys.argv:
            for p, e in sorted(r["rows"], key=lambda t: t[0]["size"]):
                print(f"      {p['id']}: {p['size']:g}, {p['price']:,.0f} USD of 2025, " + ("refused, size too far away" if e is None else f"{e:+.0%}"))
    print("Asked after the first run:")
    for name, r in after_the_run():
        print(f"  {name}: {r['prices']} prices, {r['calculated']} calculated, {r.get('inside', 0)} inside, median error {r['median']:.0%}")
    print("Czech over other prices, USD of 2025: factor (its own error), prices, sizes, slope")
    for name, cz_test, other, caution in PAIRS:
        for country in ("UA", "US"):
            c = ratio(cz_test, other, country)
            print(f"  {name}, over {country}: " + (f"{c['factor']:.2f} (x/ {c['error']:.2f}), {c['n'][0]} and {c['n'][1]}, {c['sizes'][0]:.3g} to {c['sizes'][1]:.3g}, {c['slope']:.2f}. {caution}" if c else "cannot be told"))


if __name__ == "__main__":
    main()
