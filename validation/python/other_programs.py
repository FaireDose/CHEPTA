"""Seventeen machines of the five plants: our price beside other open programs (decision 2026-12-26-03, part B).

A comparison only (kind E): it sets, tests and changes no price. Reads what the programs returned, saved by other_programs_run.py in
validation/data/cost/other-programs-runs.json; the programs themselves are not needed. Our price and range: five-plants-equipment.json and
rough-estimates.json, as accepted. The third column of programs is Turton's book by the formulas this repository already holds
(published_formulas.py, textbook_formulas.py): the same book that NeqSim, CAPCOST and COSTIQ use, but not a run of these programs.
Each price comes to 2025 two ways: by the plant index the programs use (CEPCI) and by the index of COST_METHOD.md, section 6.
Standard library only, about a second:
    python3 validation/python/other_programs.py [--write]
"""
import json
import math
import sys

import published_formulas as pf
import price_test as pt
import textbook_formulas as tf

NAME = "other-programs-comparison.json"
RUNS = pt.load("other-programs-runs.json")
MACHINES = pt.load("other-programs-machines.json")["machines"]
ITEMS = {(i["plant"], i["item"]): i for i in pt.load("five-plants-equipment.json")["items"]}
ROUGH = {(i["plant"], i["item"]): i for i in pt.load("rough-estimates.json")["items"]}
# The plant index (CEPCI) as the open programs print it: 2006 and 2013 in IDAES, 2001 and 2025 in NeqSim, which calls its 2025 value approximate
CEPCI = {2001: 397.0, 2006: 499.6, 2013: 567.3, 2025: 810.0}
SERIES = {"pump": "WPU114", "compressor": "WPU114", "motor": "WPU114", "fired heater": "WPU114", "heat exchanger": "WPU1075", "condenser": "WPU1075", "reboiler": "WPU1075"}
VESSELS = "WPU1072"
FLUID = 0.75                                                                 # fluid power of a compressor over its shaft power, as in decision 2026-12-25-01


def ours(key):
    i, r = ITEMS[key], ROUGH.get(key)
    if r:
        price, low, high = r["rough_USD_2025"] / r["number"], *r["range"]
        label = "provisional" if r["accepted"] else "rough"
    else:
        price, low, high, label = i["price_each_USD_2025"], 0.4, 1.6, i["state"]
    return {"price": price, "low": price * low, "high": price * high, "label": label}


def turton(i, extra):
    """(dollars of 2001, inside the printed size limits). The functions give dollars of 2025, so their index is taken out again."""
    kind, size, bar = i["kind"], i["size"], i["pressure_bar"]
    stainless = "stainless steel" in i["material"]
    material = pf.SS if stainless else pf.CS
    if kind == "pump":
        kw = size / 36 * extra["dp_bar"] / 0.75
        return pf.pump(kw, material, bar - 1), "WPU114", kw <= 300
    if kind in ("reboiler", "condenser", "heat exchanger"):
        m = "carbon steel shell, stainless tubes" if "stainless tubes" in i["material"] else pf.CS
        return pf.exchanger(size, m, bar - 1), "WPU1075", 10 <= size <= 1000
    if kind == "tray column":
        d = i["dimensions"]
        return sum(pf.tray_column_module([(d["diameter_m"], d["height_m"], d["trays"], 0)], material, material, max(bar - 1, 0))), VESSELS, d["diameter_m"] <= 4
    if kind == "drum":
        return pf.vessel(size, material, max(bar - 1, 0), (i.get("dimensions") or {}).get("diameter_m")), VESSELS, 0.3 <= size <= 520
    if kind == "compressor":
        return pf.compressor(size * FLUID), "WPU114", 450 <= size * FLUID <= 3000
    if kind == "fired heater":
        return tf.value("fired-heater", size * 1000), "WPU114", not tf.limits("fired-heater", size * 1000)
    return None, None, None


def money(price, year, series):
    return {"plant index": price * CEPCI[2025] / CEPCI[year], "our index": price * pt.index_ratio(series, year)}


def compare():
    rows = []
    for m in MACHINES:
        key = m["plant"], m["item"]
        i, us = ITEMS[key], ours(key)
        series = SERIES.get(i["kind"], VESSELS)
        row = {"id": m["id"], "plant": m["plant"], "item": m["item"], "kind": i["kind"], "size": i["size"], "unit": i["unit"], "pressure_bar": i["pressure_bar"],
               "material": i["material"], "ours": us, "others": {}}
        for name, p in RUNS["programs"].items():
            price = RUNS["prices"][name][m["id"]]["price"]
            row["others"][name] = None if price is None else money(price, p["year"], series)
        price, index, within = turton(i, m["extra"])
        row["others"]["Turton"] = None if price is None else {**money(price / pt.index_ratio(index, 2001), 2001, series), "inside its size limits": within}
        for o in filter(None, row["others"].values()):
            for way in ("plant index", "our index"):
                o[way + " / ours"] = o[way] / us["price"]
                o[way + " inside our range"] = us["low"] <= o[way] <= us["high"]
        rows.append(row)
    return rows


def summary(rows):
    out = {}
    for name in ("BioSTEAM", "IDAES", "Turton"):
        have = [r["others"][name] for r in rows if r["others"][name]]
        out[name] = {"machines": len(have), **{way: {"inside our range": sum(o[way + " inside our range"] for o in have),
                                                  "middle of theirs / ours": math.exp(sum(math.log(o[way + " / ours"]) for o in have) / len(have))} for way in ("plant index", "our index")}}
    both = [r["others"] for r in rows if r["others"]["BioSTEAM"] and r["others"]["IDAES"] and r["kind"] != "stirred reactor"]
    out["BioSTEAM / IDAES, the same book"] = {"lowest": min(b["BioSTEAM"]["plant index"] / b["IDAES"]["plant index"] for b in both),
                                              "highest": max(b["BioSTEAM"]["plant index"] / b["IDAES"]["plant index"] for b in both), "machines": len(both)}
    out["2025 by our index / by the plant index"] = {s: pt.index_ratio(s, 2013) * CEPCI[2013] / CEPCI[2025] for s in ("WPU1072", "WPU1075", "WPU114")}
    return out


def rounded(x):
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, list):
        return [rounded(v) for v in x]
    return float(f"{x:.6g}") if isinstance(x, float) else x


def table(rows):
    k = lambda v: f"{v / 1000:,.0f}"
    cell = lambda o, way: "–" if not o else f"{k(o[way])} ({o[way + ' / ours']:.2f}{'' if o[way + ' inside our range'] else ', out'}){'' if o.get('inside its size limits', True) else ' *'}"
    for way in ("plant index", "our index"):
        print(f"\nThousand dollars of 2025, by {way}; in brackets theirs / ours\n")
        print("| Machine | Size | Ours (range) | Label | BioSTEAM | IDAES | Turton |\n|---|---|---|---|---|---|---|")
        for r in rows:
            u = r["ours"]
            print(f"| {r['id']} | {r['size']:.4g} {r['unit']} | {k(u['price'])} ({k(u['low'])} to {k(u['high'])}) | {u['label']} | " + " | ".join(cell(r["others"][n], way) for n in ("BioSTEAM", "IDAES", "Turton")) + " |")


def main():
    rows = compare()
    data = rounded({"_about": "Our price of 17 machines beside other open programs, dollars of 2025, one unit, purchased. Written by validation/python/other_programs.py --write "
                              "(decision 2026-12-26-03). Comparison only (kind E): it sets, tests and changes no price.",
                    "plant_index": {str(y): v for y, v in CEPCI.items()}, "summary": summary(rows), "rows": rows})
    if "--write" in sys.argv:
        (pt.COST / NAME).write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n")
    elif (pt.COST / NAME).exists() and pt.load(NAME) != data:
        sys.exit(f"{NAME} is not what the saved runs give: run with --write")
    table(rows)
    print(json.dumps(data["summary"], indent=1))


if __name__ == "__main__":
    main()
