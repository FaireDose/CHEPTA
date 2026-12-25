"""Rough estimates for the items of the five plants without a tested or provisional price, and a full total for each plant
(decision docs/decisions/2026-12-25-16-rough-estimates.md, which holds the rule).

A rough estimate is not a price. It never changes the state of an item, never counts for the aim of 80 %, and stands apart in every total.
Reads validation/data/cost/ (five-plants-equipment.json and the records named below), writes rough-estimates.json with --write.
Deterministic, standard library, about a second:
    python3 validation/python/rough_estimates.py [--write] [--tables]
Recomputed another way by validation/python/rough_estimates_check.py.
"""
import json
import math
import sys

import column_prices as cp
import engineering_figures as ef
import price_test as pt
import vessels_by_weight as vw

LEAST = 2.5              # rough and not confirmed: / 2.5 to x 2.5
AIM = (0.4, 1.6)         # shown 100, real 40 to 160
SIX_TENTHS = 0.6         # beyond the largest real blower
STEEL_LINES = ((36000.0, 1821.0, 0.5361), (math.inf, 1033.0, 0.6478))      # USD of 2025 from kg, stainless: section 22 of COST_METHOD.md; the small line to twice its largest vessel
ITEMS = pt.load("five-plants-equipment.json")["items"]
PLANTS = ["methanol", "ethyl acetate", "butyl acetate", "ethylene glycol", "benzene (HDA)"]
PRICED = ("tested", "provisional")
CO2_TRAIN = sum(i["size"] for i in ITEMS if i["kind"] == "compressor" and i["item"].endswith("-CO2"))


def geo(values):
    return math.exp(sum(map(math.log, values)) / len(values))


def vacuum_per_m2():
    """Middle of six real quotes per m2, USD of 2025, 2,137 to 5,388 m2, ejectors included."""
    return geo([r["real_USD_m2"] for r in pt.load("condenser-test.json")["rows"] if r["group"] == "vacuum condensers"])


def blower(m3_h):
    """From the two largest real centrifugal blowers by the six-tenths rule."""
    big = sorted((p["size"], p["price"]) for p in next(f for f in pt.FAMILIES if f[0] == "blower, centrifugal")[3])[-2:]
    return geo([p * (m3_h / z) ** SIX_TENTHS for z, p in big])


def by_weight(i):
    """Weight by section 9, price by the US lines for stainless steel, half of it for carbon steel (section 25)."""
    d = i.get("dimensions") or {}
    stainless = "stainless" in i["material"] or i["kind"] == "reactor"
    shape = {"d": d["diameter_m"], "length": d.get("length_m") or d["height_m"]} if "diameter_m" in d else {"volume": i["size"]}
    kg = vw.weight(**shape, bar=max(i["pressure_bar"] - 1, 0), stainless=stainless)["kg"]
    _, a, n = next(x for x in STEEL_LINES if kg <= x[0])
    return a * kg ** n / (1 if stainless else cp.CARBON)


def estimates(i):
    """(kind, [(what it rests on, USD of 2025 for one unit)], remark, supported). An empty list: no number at all; None: inside the price of another item."""
    kind, tag, size, ours, paper = i["kind"], i["item"], i["size"], i["price_each_USD_2025"], i.get("paper_USD_2025")
    each = paper and paper / i["number"]
    if kind == "compressor" and size > 5000:
        if tag.endswith("-CO2"):
            return "large compressors with motor", [("four real machines, exponent 0.69", ef.compressor(CO2_TRAIN) * size / CO2_TRAIN)], "its share of one train of 32 MW, 1 to 70 bar", True
        return "large compressors with motor", [("four real machines, exponent 0.69", ef.compressor(size))], "", True
    if kind == "motor" and size > 5000:
        return "large compressors with motor", None, "in the price of the compressor", True
    if kind == "tubular reactor" and i["plant"] == "methanol":
        total, shells = ef.reactors(198000, 0.0415, 0.002, 12.5, 70, 38.07)
        r = {k: geo(v) for k, v in ef.reactor_ratios().items()}
        return "tubular reactors", [(f"built-up price at the level of {n}", total / i["number"] * geo(list(r.values())) / r[k]) for n, k in (("a methanol reactor of 1991", "doe-reactors-1991"), ("a maker's reactor of 2010", "nrel-51400"))], \
            f"as {shells:.0f} shells 4.8 m wide; the paper's 6 would be 10 m wide", False
    if kind == "condenser" and i["state"] == "failed":
        return "vacuum condensers", [("six real quotes of vacuum condensers per m2, one report", vacuum_per_m2() * size)], "ejectors included; the real ones are all stainless" + ("" if size > 2000 else ", and three times larger"), size > 2000
    if kind == "reboiler" and i["state"] == "failed":
        return "exchangers", [("built-up price, tested on large exchangers", ours)], "small kettles of 1978 were 2 to 5 times dearer", True
    if kind in ("heat exchanger", "condenser", "reboiler"):
        good = "carbon steel" in i["material"] and i["size"] >= 20
        return "exchangers", [("built-up price, tested at 207 bar" if good else "built-up price outside its limits", ours)], "", good
    if kind == "tray column":
        ss = "stainless" in i["material"]
        x = i["dimensions"]
        return "vacuum and packed columns", [("published formula, shell and trays", ours), ("published formulas, vessel and sieve trays", cp.module(x["diameter_m"], x["height_m"], x["trays"], ss))], "vacuum", False
    if kind == "packed column":
        return "vacuum and packed columns", [("published formulas, shell and packing", ours), ("the paper's textbook cost", each)], "", False
    if kind == "fired heater":
        return "fired heaters", [("quote formula" if size > 10 else "textbook formula", ours)] + ([("the paper's textbook cost", each)] if each else []), "", False
    if kind == "blower":
        return "fired heaters", [("two largest real blowers, exponent 0.6", blower(size)), ("the paper's textbook cost", each)], "", False
    if kind == "drum" or tag in ("R-101", "Hydration Reactor", "reactor"):
        name = "drums" if kind == "drum" else "other reactors"
        return name, [("published vessel formula", ours), ("weight, US price of steel vessels", by_weight(i))], "" if kind == "drum" else "empty vessel, without filling, lining or cooling: probably too low", False
    if kind == "compressor":
        return "small compressors and motors", [("our best number, not tested", ours)] + ([("the paper's textbook cost", each)] if each else []), "", False
    if kind == "steam ejector":
        return "other", None, "in the quotes of the vacuum condensers", False
    names = {"motor": ("small compressors and motors", "a program's motor formula", "probably far too high for a small motor" if kind == "motor" and size < 150 else ""), "membrane": ("other", "the paper's assumption", ""), "package": ("other", "the paper's assumption, installed", ""),
             "pump": ("other", "published pump formula beyond its limits", ""), "extractor": ("other", "published vessel formula", "empty vessel"), "evaporator": ("other", "built-up exchanger plus vessel", "")}
    group, what, remark = names[kind]
    return group, [(what, ours)], remark, False


def rough(i):
    group, list_, remark, supported = estimates(i)
    row = {"plant": i["plant"], "item": i["item"], "kind": i["kind"], "group": group, "size": i["size"], "unit": i["unit"], "state": i["state"], "number": i["number"] + i["spare"], "remark": remark, "supported": supported}
    if list_ is None:
        return {**row, "estimates": [], "rough_USD_2025": 0.0, "range_USD_2025": None, "range": None}
    middle = geo([v for _, v in list_])
    factor = max([LEAST] + [max(v / middle, middle / v) for _, v in list_])
    agree = len(list_) > 1 and all(AIM[0] * middle <= v <= AIM[1] * middle for _, v in list_)
    low, high = AIM if supported or agree else (1 / factor, factor)
    n = row["number"]
    return {**row, "estimates": [{"from": a, "each_USD_2025": v} for a, v in list_], "rough_USD_2025": n * middle, "range": [low, high], "range_USD_2025": [n * middle * low, n * middle * high]}


def spread(parts):
    """parts: (group, value, low, high). Inside a group the errors add up, between groups they are taken as independent."""
    down, up = {}, {}
    for g, v, lo, hi in parts:
        down[g], up[g] = down.get(g, 0) + v - lo, up.get(g, 0) + hi - v
    total = sum(p[1] for p in parts)
    return total, [total - math.sqrt(sum(x * x for x in down.values())), total + math.sqrt(sum(x * x for x in up.values()))]


def result():
    rows = [rough(i) for i in ITEMS if i["state"] not in PRICED]
    plants = {}
    for p in PLANTS:
        parts = [("priced: " + i["kind"], i["price_USD_2025"], *i["range_USD_2025"]) for i in ITEMS if i["plant"] == p and i["state"] in PRICED]
        mine = [r for r in rows if r["plant"] == p and r["range_USD_2025"]]
        total, span = spread(parts + [(r["group"], r["rough_USD_2025"], *r["range_USD_2025"]) for r in mine])
        part = {s: sum(i["price_USD_2025"] for i in ITEMS if i["plant"] == p and i["state"] == s) for s in PRICED}
        groups = {}
        for r in mine:
            groups[r["group"]] = groups.get(r["group"], 0) + r["rough_USD_2025"]
        plants[p] = {**{f"{k}_USD_2025": v for k, v in part.items()}, "supported_USD_2025": sum(r["rough_USD_2025"] for r in mine if r["supported"]), "rough_USD_2025": sum(r["rough_USD_2025"] for r in mine if not r["supported"]), "total_USD_2025": total, "range_USD_2025": span,
                     "share_rough": sum(r["rough_USD_2025"] for r in mine if not r["supported"]) / total, "inside_60": span[0] >= 0.4 * total and span[1] <= 1.6 * total,
                     "rough_groups": dict(sorted(groups.items(), key=lambda x: -x[1]))}
    return {"_about": "Written by validation/python/rough_estimates.py --write (decision 2026-12-25-16). Rough estimates are not prices: they never count as tested or provisional. USD of 2025, purchased equipment.",
            "test": ef.summary(), "plants": plants, "items": rows}


def money(x):
    return f"{x / 1e6:.2f}" if x >= 1e5 else f"{x / 1e6:.3f}"


def tables(o):
    print("| Plant | Tested | Provisional | Supported | Rough | **Total** | Range | Rough part |\n|---|---|---|---|---|---|---|---|")
    for p, v in o["plants"].items():
        print(f"| {p} | " + " | ".join(money(v[k + '_USD_2025']) for k in ("tested", "provisional", "supported", "rough")) + f" | **{money(v['total_USD_2025'])}** | {money(v['range_USD_2025'][0])} to {money(v['range_USD_2025'][1])} | {100 * v['share_rough']:.0f} % |")
    for p in PLANTS:
        print(f"\n**{p}**\n\n| Item | Size | Rests on | Supported | M$ | Range, M$ | Remark |\n|---|---|---|---|---|---|---|")
        for r in o["items"]:
            if r["plant"] == p:
                size = f"{r['size']:,.4g} {r['unit']}" if r["size"] else "not sized"
                size = f"{r['size']:,.0f} {r['unit']}" if r["size"] and r["size"] >= 1000 else size
                n = f"{r['number']} × " if r["number"] > 1 else ""
                span = f"{money(r['range_USD_2025'][0])} to {money(r['range_USD_2025'][1])}" if r["range_USD_2025"] else "–"
                print(f"| {r['item']} | {n}{size} | {'; '.join(e['from'] for e in r['estimates']) or '–'} | {'yes' if r['supported'] else 'no'} | {money(r['rough_USD_2025']) if r['range_USD_2025'] else '–'} | {span} | {r['remark'] or '–'} |")


def main():
    o = pt.rounded(result())
    path = pt.COST / "rough-estimates.json"
    if "--tables" in sys.argv:
        tables(o)
    if "--write" in sys.argv:
        path.write_text(pt.dump(o) + "\n")
    elif json.loads(path.read_text()) != json.loads(json.dumps(o)):
        sys.exit("rough-estimates.json differs from the calculation: run rough_estimates.py --write")
    print(f"{len(o['items'])} items without a price, {sum(r['range_USD_2025'] is not None for r in o['items'])} with a rough estimate")


if __name__ == "__main__":
    main()
