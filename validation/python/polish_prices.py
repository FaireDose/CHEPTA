"""How well do the chosen offers of Polish tenders predict each other, and how do they compare with Czech, Ukrainian and US prices
of the same kind and size (docs/decisions/2026-12-25-06-polish-tender-prices.md, whose Part 1 states the rule and was committed
before the first record).

The method is that of czech_prices.py, imported and unchanged: a whole buyer left out, inside the target when calculated over
real, less one, is between -37.5 % and +150 %; between countries one common slope and one factor for each kind.

Reads validation/data/cost/, writes nothing, no network, standard library, under a second:
python3 validation/python/polish_prices.py [--rows]
"""
import sys

import czech_prices as cz
import tender_prices as tp

PL = [r for r in tp.TENDERS if r["tender"]["country"] == "PL"]


def kind(family, unit, words=(), without=(), material=None):
    """Records of one family and unit whose type has one of the words and none of the others."""
    def test(r):
        return (r["family"] == family and r["size_SI"]["unit"] == unit and (not words or any(w in r["type"] for w in words))
                and not any(w in r["type"] for w in without) and (material is None or material(r)))
    return test


def steel(r):
    return not cz.plastic(r)


GROUPS = [  # name, exponent of price_test.py, records
    ("shell-and-tube exchangers", "exchanger", kind("shell-and-tube exchanger", "m2")),
    ("plate exchangers", "exchanger", kind("plate exchanger", "m2")),
    ("tanks with agitator, no jacket", "vessel", kind("agitated tank", "m3", without=("jacket", "homogenizer"))),
    ("tanks with agitator and jacket or coil", "vessel", kind("agitated tank", "m3", ("jacket",), ("homogenizer",))),
    ("vacuum mixers with homogenizer", "vessel", kind("agitated tank", "m3", ("homogenizer",))),
    ("reactors with agitator", "vessel", kind("agitated reactor", "m3")),
    ("pressure vessels", "vessel", kind("pressure vessel", "m3")),
    ("tanks, steel", "tank", kind("storage tank", "m3", material=steel)),
    ("tanks, plastic", "tank", kind("storage tank", "m3", material=cz.plastic)),
    ("columns, by diameter", "vessel", kind("column", "m")),
    ("evaporators, by water evaporated", "package", kind("evaporator", "kg/h")),
    ("dryers, spray", "package", kind("dryer", "kg/h", ("spray",))),
    ("dryers, other, by throughput", "package", kind("dryer", "kg/h", without=("spray",))),
    ("dryers, by chamber volume", "package", kind("dryer", "m3")),
    ("freeze dryers, by ice", "package", kind("freeze dryer", "kg")),
    ("centrifuges, by flow", "solids", kind("centrifuge", "m3/h")),
    ("centrifuges, by power", "solids", kind("centrifuge", "kW")),
    ("filter presses, by area", "solids", kind("filter press", "m2")),
    ("dust collectors, by flow", "solids", kind("dust collector", "m3/h")),
    ("air coolers and dry coolers, by duty", "exchanger", kind("air cooler", "kW")),
    ("cooling towers, by duty", "package", kind("cooling tower", "kW")),
    ("water chillers, by duty", "package", kind("chiller", "kW")),
    ("crushers and shredders, by power", "solids", kind("crusher", "kW")),
    ("mills, by power", "solids", kind("mill", "kW")),
    ("mills, by throughput", "solids", kind("mill", "kg/h")),
    ("belt conveyors, by length", "solids", kind("conveyor", "m", ("belt",))),
    ("screw conveyors, by length", "solids", kind("conveyor", "m", ("screw",))),
    ("mixers for solids, by volume", "solids", kind("solids mixer", "m3")),
    ("steam boilers and generators, by steam", "package", kind("steam boiler", "kg/h")),
    ("autoclaves, by volume", "vessel", kind("autoclave", "m3")),
    ("air compressors, screw", "compressor", kind("compressor", "kW", ("screw",), ("oil-free",))),
    ("air compressors, screw, oil-free", "compressor", kind("compressor", "kW", ("oil-free",))),
    ("air compressors, piston", "compressor", kind("compressor", "kW", ("piston",))),
    ("blowers, by flow", "compressor", kind("blower", "m3/h")),
    ("pumps, by flow", "pump", kind("pump", "m3/h")),
    ("vacuum pumps, by flow", "pump", kind("vacuum pump", "m3/h")),
]


def points(test):
    return [{"id": r["id"], "size": tp.size(r), "price": tp.usd_2025(r), "epa": False, "group": r["tender"]["buyer_code"]} for r in PL if test(r)]


def main():
    print(f"{len(PL)} Polish prices of {len({r['tender']['buyer_code'] for r in PL})} buyers. A whole buyer left out:")
    for name, exponent, test in GROUPS:
        pts = points(test)
        if not pts:
            continue
        r = cz.result(pts, exponent)
        head = f"  {name}: {r['prices']} prices, {r['buyers']} buyers, {min(p['size'] for p in pts):g} to {max(p['size'] for p in pts):g}; {r['calculated']} calculated"
        print(head + (f", {r['inside']} inside, median error {r['median']:.0%}, middle {r['middle']:+.0%}" if r["calculated"] else "") + f": {r['verdict']}")
        if "--rows" in sys.argv:
            for p, e in sorted(r["rows"], key=lambda t: t[0]["size"]):
                print(f"      {p['id']}: {p['size']:g}, {p['price']:,.0f} USD of 2025, " + ("refused, size too far away" if e is None else f"{e:+.0%}"))


if __name__ == "__main__":
    main()
