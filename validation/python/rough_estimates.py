"""Rough estimates for the items of the five plants without a tested or provisional price, and a full total for each plant
(decisions docs/decisions/2026-12-25-16-rough-estimates.md, which holds the rule, 2026-12-26-01-rough-items.md and
2026-12-26-02-customs-and-comparison.md).

Rules that passed their test and that the maintainer accepted (2026-12-26) count as provisional prices. Rules that passed and wait for the maintainer are
"supported". A rough estimate is not a price: it never counts for the aim of 80 %, and stands apart in every total.
Reads validation/data/cost/ (five-plants-equipment.json and the records named below), writes rough-estimates.json with --write.
Deterministic, standard library, about a second:
    python3 validation/python/rough_estimates.py [--write] [--tables]
Recomputed another way by validation/python/rough_estimates_check.py.
"""
import json
import math
import sys

import column_prices as cp
import customs_prices as cu
import engineering_figures as ef
import five_plants as fp
import price_test as pt
import vessels_by_weight as vw

LEAST = 2.5              # rough and not confirmed: / 2.5 to x 2.5
AIM = (0.4, 1.6)         # shown 100, real 40 to 160
SIX_TENTHS = 0.6         # beyond the largest real blower
STEEL_LINES = ((36000.0, 1821.0, 0.5361), (math.inf, 1033.0, 0.6478))      # USD of 2025 from kg, stainless: section 22 of COST_METHOD.md; the small line to twice its largest vessel
ITEMS = pt.load("five-plants-equipment.json")["items"]
PLANTS = ["methanol", "ethyl acetate", "butyl acetate", "ethylene glycol", "benzene (HDA)"]
PRICED = ("tested", "provisional")
WAITING = ()      # groups that passed the test and are not yet accepted
RECYCLE_DP = pt.load("five-plants-lab.json")["plants"]["ethylene glycol"]["pumps"]["P100"]["dP_kPa"] / 100      # the one pump to 35 bar
METHANOL_T_DAY = 3500                                                       # 1.17 million t a year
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
    if kind == "motor":
        return "motors", [("weight from a catalogue, customs price per kg", cu.motor(size))], "at the EU border, without the dealer", True
    if kind == "pump" and 34 < i["pressure_bar"] <= 35:      # absolute; the test reaches 500 psi above the air, 35.5 bar absolute
        return "feed pumps", [("real prices of feed pumps to 35.5 bar", feed_pump(size, RECYCLE_DP))], "", True
    if kind == "tubular reactor" and i["plant"] == "methanol":
        total, shells = ef.reactors(198000, 0.0415, 0.002, 12.5, 70, 38.07)
        return "tubular reactors", [("built-up price at the level of three reports", total / i["number"])], f"as {shells:.0f} shells 4.8 m wide; the paper's 6 would be 10 m wide", True
    if kind == "condenser" and i["state"] == "failed":
        quotes = ("six real quotes of vacuum condensers per m2, one report", vacuum_per_m2() * size)
        if size > 2000:
            return "vacuum condensers", [quotes], "ejectors included; the real ones are all stainless", True
        return "vacuum condensers", [quotes, ("weight with the wall for vacuum, customs price per kg", cu.vacuum_condenser(size)[1])], "the quotes hold ejectors, are all stainless and three times larger; the customs price holds no ejectors", False
    if kind == "reboiler" and i["state"] == "failed":
        return "exchangers", [("built-up price, tested on large exchangers", ours)], "small kettles of 1978 were 2 to 5 times dearer", True
    if kind in ("heat exchanger", "condenser", "reboiler"):
        good = "carbon steel" in i["material"] and i["size"] >= 20
        return "exchangers", [("built-up price, tested at 207 bar" if good else "built-up price outside its limits", ours)], "", good
    if kind == "tray column":
        x = i["dimensions"]
        return "wide vacuum columns", [("published formula at the level of six wide columns, wall for vacuum", ef.vacuum_column(x["diameter_m"], x["height_m"], ours))], "no large column under vacuum was found to test the wall", True
    if kind == "packed column":
        return "packed columns", [("published formulas, shell and packing", ours), ("the paper's textbook cost", each)], "", False
    if kind == "fired heater":
        alloy = "alloy" in i["material"]
        return "fired heaters", [("five sources, exponent 0.6" + (", stainless tubes" if alloy else ""), ef.heater(size, alloy))] + ([("the paper's textbook cost", each)] if each else []), \
            "" if alloy else "plain tubes; steam of 529 °C needs some alloy tubes", True
    if kind == "blower":
        return "blower", [("two largest real blowers, exponent 0.6", blower(size)), ("the paper's textbook cost", each)], "", False
    if kind == "drum" or tag in ("R-101", "Hydration Reactor", "reactor"):
        name = "drums" if kind == "drum" else "other reactors"
        return name, [("published vessel formula", ours), ("weight, US price of steel vessels", by_weight(i))], "" if kind == "drum" else "empty vessel, without filling, lining or cooling: probably too low", False
    if kind == "compressor":
        return "small compressors", [("our best number, not tested", ours)] + ([("the paper's textbook cost", each)] if each else []), "", False
    if kind == "steam ejector":
        return "other", None, "in the quotes of the vacuum condensers", False
    names = {"membrane": ("other", "the paper's assumption", ""), "package": ("other", "the paper's assumption, installed", ""),
             "pump": ("other", "published pump formula beyond its limits", ""), "extractor": ("other", "published vessel formula", "empty vessel"), "evaporator": ("other", "built-up exchanger plus vessel", "")}
    group, what, remark = names[kind]
    return group, [(what, ours)], remark, False


def rough(i):
    group, list_, remark, supported = estimates(i)
    row = {"plant": i["plant"], "item": i["item"], "kind": i["kind"], "group": group, "size": i["size"], "unit": i["unit"], "state": i["state"], "number": i["number"] + i["spare"], "remark": remark, "supported": supported, "accepted": supported and group not in WAITING}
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


def feed_pump(m3_h, dp_bar):
    return fp.pump(m3_h, dp_bar, 34, fp.CS)[0]          # 34 bar above the air: the test reaches 500 psi, 34.5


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
        part["provisional"] += sum(r["rough_USD_2025"] for r in mine if r["accepted"])
        waiting = sum(r["rough_USD_2025"] for r in mine if r["supported"] and not r["accepted"])
        plants[p] = {**{f"{k}_USD_2025": v for k, v in part.items()}, "supported_USD_2025": waiting, "rough_USD_2025": sum(r["rough_USD_2025"] for r in mine if not r["supported"]), "total_USD_2025": total, "range_USD_2025": span,
                     "share_priced": sum(part.values()) / total, "share_priced_if_accepted": (sum(part.values()) + waiting) / total,
                     "share_rough": sum(r["rough_USD_2025"] for r in mine if not r["supported"]) / total, "inside_60": span[0] >= 0.4 * total and span[1] <= 1.6 * total,
                     "rough_groups": dict(sorted(groups.items(), key=lambda x: -x[1]))}
        if p == "methanol":
            one = ef.usual_reactors(METHANOL_T_DAY)
            total, span = spread(parts + [(r["group"], r["rough_USD_2025"], *r["range_USD_2025"]) for r in mine if r["group"] != "tubular reactors"] + [("tubular reactors", one, AIM[0] * one, AIM[1] * one)])
            provisional = part["provisional"] - groups["tubular reactors"] + one
            plants[p]["usual_reactors"] = {"reactors_USD_2025": one, "provisional_USD_2025": provisional, "total_USD_2025": total, "range_USD_2025": span,
                                           "share_priced": (part["tested"] + provisional) / total, "share_priced_if_accepted": (part["tested"] + provisional + waiting) / total}
    return {"_about": "Written by validation/python/rough_estimates.py --write (decisions 2026-12-25-16, 2026-12-26-01 and 2026-12-26-02). accepted: counts as a provisional price. supported and not accepted: passed its test, waits for the maintainer. The rest is rough and never counts as a price. USD of 2025, purchased equipment.",
            "test": ef.summary(), "plants": plants, "items": rows}


def money(x):
    return f"{x / 1e6:.2f}" if x >= 1e5 else f"{x / 1e6:.3f}"


def tables(o):
    print("| Plant | Tested | Provisional | Supported | Rough | **Total** | Range | Range, % | Priced | Priced if accepted |\n|---|---|---|---|---|---|---|---|---|---|")
    lines = [(p, v) for p, v in o["plants"].items()]
    lines.insert(0, ("methanol, reactors of the usual size (main number)", {**o["plants"]["methanol"], **o["plants"]["methanol"]["usual_reactors"]}))
    for p, v in lines:
        t, (lo, hi) = v["total_USD_2025"], v["range_USD_2025"]
        print(f"| {p} | " + " | ".join(money(v[k + '_USD_2025']) for k in ("tested", "provisional", "supported", "rough")) + f" | **{money(t)}** | {money(lo)} to {money(hi)} | {100 * lo / t:.0f} to {100 * hi / t:.0f} | {100 * v['share_priced']:.0f} % | {100 * v['share_priced_if_accepted']:.0f} % |")
    for p in PLANTS:
        print(f"\n**{p}**\n\n| Item | Size | Rests on | State | M$ | Range, M$ | Remark |\n|---|---|---|---|---|---|---|")
        for r in o["items"]:
            if r["plant"] == p:
                size = f"{r['size']:,.4g} {r['unit']}" if r["size"] else "not sized"
                size = f"{r['size']:,.0f} {r['unit']}" if r["size"] and r["size"] >= 1000 else size
                n = f"{r['number']} × " if r["number"] > 1 else ""
                span = f"{money(r['range_USD_2025'][0])} to {money(r['range_USD_2025'][1])}" if r["range_USD_2025"] else "–"
                print(f"| {r['item']} | {n}{size} | {'; '.join(e['from'] for e in r['estimates']) or '–'} | {'provisional' if r['accepted'] else 'supported' if r['supported'] else 'rough'} | {money(r['rough_USD_2025']) if r['range_USD_2025'] else '–'} | {span} | {r['remark'] or '–'} |")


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
