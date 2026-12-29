"""Low and high values for "What matters most", and an independent calculation of owner's costs, replaced parts and changed sizes (decision 2026-12-29-01).

- checks validation/data/cost/process-ranges.json: every share follows from the printed low, base and high; the shares for owner's costs and for what stands
  beside the process follow from the eleven studies; writes src/data/process-ranges.json;
- calculates one small plant without the JavaScript, for test/cost-complete.test.js: every year written out in a list of payments, the price found by halving.
Standard library, about a second:  python3 validation/python/process_ranges.py [--write]
"""
import json
import math
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
COST = ROOT / "validation/data/cost"
load = lambda name: json.loads((COST / name).read_text())
REC, SRC, STUDIES, TESTED = load("process-ranges.json"), load("sources.json")["sources"], load("process-studies.json"), load("process-studies-test.json")
OUT, FIX = ROOT / "src/data/process-ranges.json", ROOT / "validation/fixtures/process-cost.json"


def check_records():
    for k, r in REC["ranges"].items():
        if isinstance(r["printed"], list):
            low, base, high = r["printed"]
            assert abs(low / base - 1 - r["low"]) < 0.02 and abs(high / base - 1 - r["high"]) < 0.02, k
        assert r["source"] in SRC, k
    plant = REC["exponents"]["plant"]
    assert abs(plant["value"] - sum(plant["printed"]) / 2) < 1e-12
    owner = [p["owner_costs_over_plant"] for p in TESTED["plants"] if "owner_costs_over_plant" in p]
    assert abs(min(owner) - REC["owner"]["low"]) < 0.006 and abs(max(owner) - REC["owner"]["high"]) < 0.006, owner  # 0.215 to 0.288, said as 22 to 29 %
    beside = [f for f in STUDIES["figures"] if f["topic"] == "beside the process"]
    assert (round(min(f["value"] for f in beside) / 100, 2), round(max(f["value"] for f in beside) / 100, 2)) == (REC["beside"]["low"], REC["beside"]["high"])
    assert {f["study"] for f in beside} == set(REC["beside"]["sources"])
    short = {"dutta-2011": "Dutta 2011", "swanson-2010": "Swanson 2010", "inl-2022": "Wendt 2022, INL"}
    ids = {r["source"] for r in [*REC["ranges"].values(), *REC["exponents"].values()]} | set(REC["owner"]["sources"]) | set(REC["beside"]["sources"])
    keep = ("low", "high", "text", "source")
    return {"_about": "Written by validation/python/process_ranges.py --write from validation/data/cost/process-ranges.json: do not edit.",
            "ranges": {k: {x: r[x] for x in keep} for k, r in REC["ranges"].items()},
            "exponents": {k: {x: r[x] for x in ("value", "text", "source")} for k, r in REC["exponents"].items()},
            "owner": {k: REC["owner"][k] for k in ("low", "high", "sources")}, "beside": {k: REC["beside"][k] for k in ("low", "high", "sources")},
            "sources": {i: {**({"short": short[i]} if i in short else {}), "citation": SRC[i]["citation"], "link": SRC[i]["link"]} for i in sorted(ids)}}


# ------------------------------------------------------------------ a small plant, written out year by year
P = {"kg": 1.0e7, "raw": 4.0e6, "energy": 9.0e5, "labour": 8.0e5, "plant": 5.0e6, "upkeep": 0.023, "owner": 0.25, "stock": 0.05, "interest": 0.08, "years": 12, "hours": 8000,
     "replaced": [{"name": "catalyst", "amount": 2000, "price": 60.0, "life_years": 2.5, "first_fill": True}, {"name": "membranes", "price": 90000.0, "life_years": 4, "first_fill": False},
                  {"name": "carbon", "amount": 10, "price": 700.0, "life_years": 0.4, "first_fill": True}]}
TAX = {"tax": 0.25, "building": [0.4, 0.6], "write_off_years": 5}


def payments(p):
    """What is bought again in each year: walk through the life of the plant day by day of a fill, without a formula."""
    out = [0.0] * (p["years"] + 1)
    for r in p["replaced"]:
        fill, when = r.get("amount", 1) * r["price"], r["life_years"]
        while when < p["years"] - 1e-9:
            out[math.ceil(when - 1e-9)] += fill
            when += r["life_years"]
    return out


def first_fills(p):
    return sum(r.get("amount", 1) * r["price"] for r in p["replaced"] if r["first_fill"])


def price(p, tax=0.0, building=(1.0,), write_off=1):
    """The price per kg at which the plant is worth nothing more and nothing less, by halving."""
    again, n = payments(p), p["years"]
    paid = p["plant"] * (1 + p["owner"]) + first_fills(p)
    fixed = p["raw"] + p["energy"] + p["labour"] + p["upkeep"] * p["plant"]

    def worth(x):
        total, lost = 0.0, 0.0
        for k, share in enumerate(building):
            year = k - len(building) + 1
            out = paid * share + (p["stock"] * p["plant"] if year == 0 else 0)
            total -= out / (1 + p["interest"]) ** year
        for y in range(1, n + 1):
            left = x * p["kg"] - fixed - again[y]
            profit = left - (paid / write_off if y <= write_off else 0)
            used = 0.0
            if profit < 0:
                lost -= profit
            else:
                used = min(lost, 0.8 * profit)
                lost -= used
            total += (left - tax * max(0.0, profit - used) + (p["stock"] * p["plant"] if y == n else 0)) / (1 + p["interest"]) ** y
        return total
    low, high = 0.0, 100.0
    for _ in range(200):
        mid = (low + high) / 2
        low, high = (mid, high) if worth(mid) < 0 else (low, mid)
    return (low + high) / 2


def changed():
    """The same plant with one thing changed, each time by building the changed plant and calculating it anew."""
    grow = lambda s: {**P, "kg": P["kg"] * s, "raw": P["raw"] * s, "energy": P["energy"] * s, "labour": P["labour"] * s ** 0.25, "plant": P["plant"] * s ** 0.65,
                      "replaced": [{**r, "price": r["price"] * s} for r in P["replaced"]]}
    live = lambda f: {**P, "replaced": [{**r, "life_years": r["life_years"] * f} if r["name"] == "catalyst" else r for r in P["replaced"]]}
    run = lambda h: {**P, "kg": P["kg"] * h, "raw": P["raw"] * h, "energy": P["energy"] * h}
    top = 8760 / P["hours"]
    pair = lambda a, b: [price(a), price(b)]
    return {"price S1": pair({**P, "raw": P["raw"] * 2 / 3}, {**P, "raw": P["raw"] * 4 / 3}), "price electricity": pair({**P, "energy": P["energy"] * 2 / 3}, {**P, "energy": P["energy"] * 4 / 3}),
            "labour": pair({**P, "labour": P["labour"] * 0.5}, {**P, "labour": P["labour"] * 1.5}), "plant": pair({**P, "plant": 3.0e6}, {**P, "plant": 9.0e6}),
            "interest": pair({**P, "interest": 0.04}, {**P, "interest": 0.12}), "size": pair(grow(0.5), grow(1.5)), "hours": pair(run(0.9), run(min(1.1, top))), "life catalyst": pair(live(0.75), live(1.75))}


def digits(x):
    if isinstance(x, float):
        return float(f"{x:.12g}")
    if isinstance(x, dict):
        return {k: digits(v) for k, v in x.items()}
    return [digits(v) for v in x] if isinstance(x, (list, tuple)) else x


def main():
    none = {**P, "owner": 0.0, "replaced": []}
    files = {OUT: check_records(),
             FIX: digits({"_about": "Written by validation/python/process_ranges.py --write, for test/cost-complete.test.js.", "plant": {**P, "low": 3.0e6, "high": 9.0e6}, "tax": TAX, "per_kg": price(P), "per_kg_without": price(none),
                          "per_kg_only_owner": price({**P, "replaced": []}), "payments": payments(P), "first_fills": first_fills(P),
                          "after_tax": price(P, TAX["tax"], TAX["building"], TAX["write_off_years"]), "after_tax_without": price(none, TAX["tax"], TAX["building"], TAX["write_off_years"]), "changed": changed()})}
    for path, data in files.items():
        text = json.dumps(data, indent=1, ensure_ascii=False) + "\n"
        if "--write" in sys.argv:
            path.write_text(text)
        elif path.read_text() != text:
            sys.exit(f"{path.relative_to(ROOT)} is out of date: run process_ranges.py --write")
    print("ranges, owner's costs and replaced parts: records checked, one plant calculated again")


if __name__ == "__main__":
    main()
