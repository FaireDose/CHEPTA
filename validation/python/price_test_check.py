"""Recomputes the key numbers of validation/data/cost/price-test.json without price_test.py (proposal 0032, step C2).

Other route: numpy for the slopes (a least-squares solve), index moves chained year by year, Student's factor checked
against its closed form at 1 and 2 degrees of freedom, the hold-out of whole sources counted again from the raw records,
the plant totals summed in the other order, and the exchanger weights on the worked example of Caputo et al. 2016
(author copy, Tables 4 and 5: 240 m2, 22,641 EUR in all).

python3 validation/python/price_test_check.py
"""
import json
import math
import pathlib

import numpy as np

COST = pathlib.Path(__file__).resolve().parents[2] / "validation/data/cost"
R = json.loads((COST / "price-test.json").read_text())
P = {r["id"]: r for r in json.loads((COST / "prices.json").read_text())["prices"]}
IX = json.loads((COST / "indexes.json").read_text())["series"]
bad = []


def same(a, b, what, tol=2e-5):
    if abs(a - b) > tol * max(abs(b), 1e-12):
        bad.append(f"{what}: {a} against {b}")


def moved(r):
    x = r["price"] / r["units_in_price"]
    if r["index"]:
        m = IX[r["index"]]["annual_mean"]
        for y in range(r["year"], 2025):
            x *= m[str(y + 1)] / m[str(y)]
    return x / 1.36 if r["source"] == "epa-wbs-2023" else x


T = {1: math.tan(math.pi * 0.4), 2: 0.8 * math.sqrt(2 / (1 - 0.8 ** 2))}  # closed forms, p = 0.90


def quantile(dof):
    """0.90 quantile of Student's t: numpy trapezoid of the density on a fine grid."""
    x = np.linspace(0, 40, 400001)
    f = np.exp(math.lgamma((dof + 1) / 2) - math.lgamma(dof / 2)) / math.sqrt(dof * math.pi) * (1 + x * x / dof) ** (-(dof + 1) / 2)
    c = np.concatenate([[0], np.cumsum((f[1:] + f[:-1]) / 2 * (x[1] - x[0]))])
    return float(np.interp(0.4, c, x))


for d, t in T.items():
    same(quantile(d), t, f"Student {d}", 1e-4)

held = 0
for name, f in R["families"].items():
    rows = f["source_out_rows"]
    ids = [r["id"] for r in f["one_out_rows"]]
    if not ids:
        continue
    price = {i: moved(P[i]) for i in ids}
    size = {r["id"]: r["size"] for r in f["one_out_rows"] + rows if r.get("size")}
    for r in f["one_out_rows"]:
        if r["error"] is not None:
            same(r["printed"], price[r["id"]], f"{name}, {r['id']}: price moved to 2025")
    for i in ids:  # sizes of the refused ones, from the record
        size.setdefault(i, P[i]["size_SI"]["value"])
    if f["fit"]["own"]:
        x, y = np.log([size[i] for i in ids]), np.log([price[i] for i in ids])
        b, res, *_ = np.linalg.lstsq(np.column_stack([x, np.ones_like(x)]), y, rcond=None)
        same(b[0], f["fit"]["slope"], f"{name}: slope", 1e-4)
        same(math.sqrt(res[0] / (len(ids) - 2)), f["fit"]["scatter"], f"{name}: scatter", 1e-4)
    inside = done = 0
    group = {r["id"]: r["source"] for r in f["one_out_rows"]}
    for r in rows:
        train = [i for i in ids if group[i] != r["source"]]
        i = r["id"]
        lo, hi = min(size[j] for j in train), max(size[j] for j in train)
        if not lo / 2 <= size[i] <= hi * 2:
            if r["error"] is not None:
                bad.append(f"{name}, {i}: should have been refused")
            continue
        done += 1
        tx, ty = np.log([size[j] for j in train]), np.log([price[j] for j in train])
        own = len(train) >= 3 and hi / lo >= 3
        slope = np.polyfit(tx, ty, 1)[0] if own else r["slope"]
        dof = len(train) - (2 if own else 1)
        near = sorted(train, key=lambda j: (abs(math.log(size[j] / size[i])), j))[:3]
        level = np.mean([math.log(price[j]) + slope * math.log(size[i] / size[j]) for j in near])
        epa = np.mean([P[j]["source"] == "epa-wbs-2023" for j in near])
        if dof:
            rest = ty - ty.mean() - slope * (tx - tx.mean())
            half = quantile(dof) * math.sqrt((rest ** 2).sum() / dof * (1 + 1 / len(near)))
            w = abs(epa - (P[i]["source"] == "epa-wbs-2023"))
            low = min(0.7, math.exp(-math.hypot(half, w * math.log(1.73 / 1.36))))
            high = max(1.3, math.exp(math.hypot(half, w * math.log(1.36 / 1.03))))
        else:
            low, high = 0.6, 1.6
        same(math.exp(level), r["predicted"], f"{name}, {i}: predicted", 1e-4)
        hit = low <= price[i] / math.exp(level) <= high
        inside += hit
        if hit != r["inside"]:
            bad.append(f"{name}, {i}: inside {hit} against {r['inside']}")
    if rows and (inside, done) != (f["source_out"].get("inside", 0), f["source_out"]["n"]):
        bad.append(f"{name}: {inside} of {done} against {f['source_out']}")
    held += done

plants = json.loads((COST / "plant-totals.json").read_text())["plants"]
for name, pl in plants.items():
    by_area = {}
    for i in pl["items"]:
        by_area.setdefault(i["area"], [0, 0])
        by_area[i["area"]][0] += i["purchased"]
        by_area[i["area"]][1] += i["printed_installed"]
    bought = sum(v[0] for a, v in by_area.items() if a not in pl["not_in_the_total"])
    same(bought, R["plants"][name]["purchased_sum_of_lines"], f"{name}: purchased")
    same(bought * 1.1 * 3.2 / pl["printed_fixed_capital"] - 1, R["plants"][name]["by_phase"]["existing site"]["solid-fluid"]["error"], f"{name}: by phase", 1e-4)
    for a, printed in pl.get("area_installed_printed", {}).items():
        same(by_area[int(a)][1], printed, f"{name}: installed, area {a}", 1e-6)

# Weights: Caputo 2016, the exchanger "This work" at the paper's own prices per kg
steel = 7850
tubes = 546 * 7.2 * math.pi / 4 * (0.020 ** 2 - 0.016 ** 2) * steel * 3
shell = math.pi * 0.773 * 0.011 * 7.2 * steel * 2
sheets = 2 * math.pi / 4 * (1.2 * 0.762) ** 2 * 0.1 * 0.762 * steel * 3.5
print(f"Caputo 2016: tubes, shell and tube sheets by weight {tubes + shell + sheets:,.0f} EUR of the 22,641 EUR in all")
if not 0.5 < (tubes + shell + sheets) / 22641 < 1:
    bad.append("the weights do not fit the worked example of Caputo 2016")
# The 1998 tables: interpolated by numpy, ratios per group, and the candidate's level with a source left out
C, T98 = json.loads((COST / "price-compare.json").read_text()), json.loads((COST / "program-tables-1998.json").read_text())
name98 = {"centrifugal pump": "centrifugal pump", "shell-and-tube exchanger": "shell-and-tube exchanger", "rotary blower": "rotary blower"}
ratios = {}
for r in C["program_1998"]["rows"]:
    q = P[r["id"]]
    ratios.setdefault(r["group"], []).append(math.log(r["table_now"] / moved(q)))
    table = T98["tables"][name98[r["table"]]] if r["table"] in name98 else T98["tables"]["storage tank"][r["table"].split(", ")[1].split()[0]] if r["table"].startswith("storage") else None
    if table is None:
        continue
    m, a = q["material"], T98["alloy_factors"]
    k = 1.0
    if "stainless" in m:
        k = (a["pumps, etc."] if "pump" in r["table"] else a["other equipment"]).get("316" if "316" in m else "304")
        if "exchanger" in r["table"]:
            k = a["heat exchangers"]["carbon steel shell, 304 tubes" if "carbon steel shell" in m else "304 shell and tubes"]
    size = q["size"]["value"] / (0.003785411784 if q["size"]["unit"] == "m3" else 1)
    table = sorted(table)
    value = math.exp(np.interp(math.log(size), np.log([x for x, _ in table]), np.log([y for _, y in table]))) * k
    s = IX[q["index"]]["annual_mean"]
    same(value * s["2025"] / s["1998"], r["table_now"], f"1998 table, {r['id']}", 1e-4)
for g, v in ratios.items():
    same(math.exp(np.mean(v)), C["program_1998"]["groups"][g]["all"]["ratio"], f"1998 tables, {g}: ratio", 1e-4)
if bad:
    raise SystemExit("\n".join(bad[:40]) + f"\n{len(bad)} differences")
print(f"{held} held-out prices of whole sources recomputed; no differences")
