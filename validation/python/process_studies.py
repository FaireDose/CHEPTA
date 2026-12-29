"""CHEPTA's way from purchased equipment to the plant, and its check with one factor (docs/COST_METHOD.md, section 11), against complete published studies.

The rule was written down and committed before the first run: docs/decisions/2026-12-27-05-complete-process-studies.md.
Reads validation/data/cost/process-studies.json and the factors that the program uses (src/data/cost.json).
    python validation/python/process_studies.py            prints the table
    python validation/python/process_studies.py --write    also saves validation/data/cost/process-studies-test.json
"""
import json
import math
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
COST = ROOT / "validation/data/cost"
F = json.loads((ROOT / "src/data/cost.json").read_text())["plant"]
GOOD = 0.30
BY_SITE = json.loads((COST / "factors.json").read_text())["by_phase"]["plant_factor"]  # both sites; the program uses the existing one only since 2026-12-29
PHASE = {"solids": "solid", "mixed": "solid-fluid", "fluids": "fluid"}
SCATTER = math.exp(F["z"] * F["scatter"])  # the range of the plant when the equipment total is exact
OLD_DELIVERY = 1.10  # stood in the one factor until 2026-12-29 (decision 2026-12-29-01)


def compare(p):
    bought = p["purchased"] or p["printed_plant"] / p["printed_factor"]
    printed = p["printed_plant"]
    out = {"id": p["id"], "purchased": round(bought), "printed_plant": printed, "printed_plant_over_purchased": round(printed / bought, 2)}
    err = lambda x: round(x / printed - 1, 3)
    if "purchased_by_type" in p:
        rows = p["purchased_by_type"]
        factor = lambda r: F["by_type"][r["type"]]["stainless" if r["material"] == "stainless" else "carbon steel"]
        installed = sum(r["purchased"] * factor(r) for r in rows)
        way_1 = installed * F["additional_direct"] * F["indirect"]
        out["way_1"] = {"printed_inside_scatter_range": bool(way_1 / SCATTER <= printed <= way_1 * SCATTER), "installed": round(installed), "installed_error": round(installed / p["printed_installed"] - 1, 3),
                        "error": err(installed * F["additional_direct"] * F["indirect"])}
    g = {s: BY_SITE[s][PHASE[p["phase"]]] for s in ("new site", "existing site")}
    out["way_2"] = {s: err(bought * x) for s, x in g.items()}
    out["way_2_until_2026_12_29"] = {s: err(bought * OLD_DELIVERY * x) for s, x in g.items()}
    if "overnight" in p:
        out["owner_costs_over_plant"] = round(p["overnight"] / printed - 1, 3)
        out["as_spent_over_overnight"] = round(p["as_spent"] / p["overnight"] - 1, 3)
    return out


def effects(data):
    """What a missing or different part does to the price, in % of the printed price, worked out from printed numbers."""
    plant = {p["id"]: p for p in data["comparison"]}

    def get(study, topic, what):
        found = [f["value"] for f in data["figures"] if (f["study"], f["topic"], f["what"]) == (study, topic, what)]
        assert len(found) == 1, (study, topic, what, found)
        return found[0]

    share = {"netl-methanol": get("netl-methanol-2014", "price parts", "capital") / get("netl-methanol-2014", "result", "price of crude methanol, with loan guarantee"),
             "netl-hydrogen": get("netl-hydrogen-2022", "price parts", "capital") / get("netl-hydrogen-2022", "result", "cost of hydrogen"),
             "netl-power-capture": get("netl-baseline-2022", "price parts", "capital") / get("netl-baseline-2022", "result", "cost of electricity without CO2 transport"),
             "netl-ammonia-co2": get("netl-industrial-2022", "price parts", "capital") / get("netl-industrial-2022", "result", "cost of capturing CO2, ammonia plant")}
    owner = {k: s * (1 - plant[k]["printed_plant"] / plant[k]["overnight"]) for k, s in share.items()}
    building = {k: s * (1 - plant[k]["overnight"] / plant[k]["as_spent"]) for k, s in share.items()}
    dutta = "dutta-2011"
    parts = sum(f["value"] for f in data["figures"] if f["study"] == dutta and f["topic"] == "price parts")
    ethanol_sales = get(dutta, "running", "ethanol made") * get(dutta, "result", "price of ethanol")  # million USD a year
    hydrogen_sales = get("inl-2022", "running", "hydrogen made") * 365 * get("inl-2022", "result", "cost of hydrogen") / 1000
    first = lambda what: (lambda v: v[1] / v[0] - 1)(get("swanson-2010", "accuracy", what))
    d = plant["dutta-ethanol"]
    out = {"owner's costs": owner, "price rises and interest while building": building,
           "income tax": {"dutta-2011": get(dutta, "price parts", "income tax") / parts, "swanson-2010": get("swanson-2010", "price parts", "income tax") / 100},
           "catalyst or cell stacks replaced": {"dutta-2011": get(dutta, "price parts", "catalysts") / parts, "inl-2022": get("inl-2022", "running", "yearly replacement of cell stacks") / hydrogen_sales},
           "maintenance: 3 % of the plant instead of 3 % of the installed machines": {"dutta-2011": 0.03 * (d["printed_plant"] - d["printed_installed"]) / 1e6 / ethanol_sales},
           "first plant instead of a later one": {"swanson, hot": first("first plant: price, hot gasifier"), "swanson, cooler": first("first plant: price, cooler gasifier")}}
    return {k: {a: round(100 * x, 1) for a, x in v.items()} for k, v in out.items()}


def main():
    data = json.loads((COST / "process-studies.json").read_text())
    plants = [compare(p) for p in data["comparison"]]
    good = lambda errors: f"{sum(abs(e) <= GOOD for e in errors)} of {len(errors)}"
    summary = {"way_1": good([p["way_1"]["error"] for p in plants if "way_1" in p]),
               "way_1_printed_inside_scatter_range": f'{sum(p["way_1"]["printed_inside_scatter_range"] for p in plants if "way_1" in p)} of {sum("way_1" in p for p in plants)}'}
    for way in ("way_2", "way_2_until_2026_12_29"):
        summary[way] = {s: good([p[way][s] for p in plants]) for s in ("new site", "existing site")}
    pc = lambda x: f"{100 * x:+.0f} %"
    for p in plants:
        a, b, c = p.get("way_1"), p["way_2"], p["way_2_until_2026_12_29"]
        print(f"{p['id']:20} plant/purchased {p['printed_plant_over_purchased']:5} | way 1 {pc(a['error']) if a else '-':>7} (installed {pc(a['installed_error']) if a else '-':>6}) | way 2 new "
              f"{pc(b['new site']):>7} existing {pc(b['existing site']):>6} | with the old 1.10: {pc(c['new site']):>7} {pc(c['existing site']):>6} | owner {p.get('owner_costs_over_plant', '-')} building {p.get('as_spent_over_overnight', '-')}")
    print("within 30 %:", summary)
    effect = effects(data)
    for k, v in effect.items():
        print(f"{k}: {v} % of the price")
    if "--write" in sys.argv:
        out = {"_about": "Result of validation/python/process_studies.py: errors as a share of the printed plant. Rule and reading: decision 2026-12-27-05.", "within_30_percent": summary, "plants": plants, "effect_on_the_price_percent": effect}
        (COST / "process-studies-test.json").write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()
