"""validation/fixtures/cost-plants.json: the machines of the five plants in the common format of src/cost/, with what the Python side gives for each
(five-plants-equipment.json, rough-estimates.json), and a grid of single prices by the Python rules (decision docs/decisions/2026-12-26-04-price-functions.md).
    python3 validation/python/cost_fixtures.py [--write]      without --write: fails when the file is out of date
"""
import json
import math
import sys

import compressors_crushers as cc
import condensers_kettles as ck
import customs_prices as cu
import engineering_figures as ef
import exchanger_built_up as hx
import five_plants as fp
import missing_equipment as me
import price_test as pt
import rough_estimates as rough
import tanks_with_mixers as tm
import vessels_by_weight as vw

OUT = pt.ROOT / "validation/fixtures/cost-plants.json"
MATERIAL = {fp.CS: "carbon steel", fp.SS: "stainless", fp.MIX: "carbon steel, stainless tubes"}
STREAMS = {"CP1-CO2": ("2", "3"), "CP2-CO2": ("5", "6"), "CP3-CO2": ("8", "9"), "CP-H2": ("11-H2", "12"), "CP-REC": ("34", "35")}
RISE = {**{k: [fp.LAB["methanol_paper_streams"]["streams"][s]["P_kPa"] / 100 for s in v] for k, v in STREAMS.items()}, "recycle compressor": [24.0, 25.5], "added compressor": [5.0, 23.9]}      # bar absolute: Table S9; the services in five_plants.py
GAS = {"CP-H2": "hydrogen", "CP-REC": "recycle gas", "recycle compressor": "hydrogen and methane", "added compressor": "hydrogen"}
SERVES = {"ejectors": ["Dehydration Tower condenser", "Purification Tower condenser"]}
PAPER = "the paper's textbook cost"


def machine(i, r):
    """One item of five-plants-equipment.json in the common format. r: its row of rough-estimates.json, if any."""
    k, tag, size, d = i["kind"], i["item"], i["size"], i.get("dimensions") or {}
    bar = i["pressure_bar"]
    gauge = None if bar is None else max(bar - 1, 0)
    m = {"id": tag, "block": None, "kind": k, "size": {}, "pressure_bar": gauge, "vacuum": bar is not None and bar < 0.5, "material": MATERIAL.get(i["material"]), "number": i["number"], "spare": i["spare"], "simulated": True, "assumptions": []}
    s = m["size"]
    figures = [{"from": e["from"], "price": e["each_USD_2025"], "currency": "USD", "year": 2025} for e in r["estimates"] if e["from"] == PAPER] if r else []
    if k in ("heat exchanger", "condenser", "reboiler"):
        m["pressure_bar"] = bar        # the Python side takes the absolute pressure of the stream as the design pressure of an exchanger
        s["area_m2"] = size
        if k == "reboiler":
            kettle = i.get("note") == "kettle type is printed"
            m.update(kind="kettle reboiler" if kettle else "heat exchanger", part="reboiler")
    elif k == "pump":
        lift = [x for x in ((36.6, "PUMP"), (rough.RECYCLE_DP, "P-100"), (fp.LAB["plants"]["ethylene glycol"]["pumps"]["P101"]["dP_kPa"] / 100, "P-101"), (fp.LAB["plants"]["benzene (HDA)"]["pumps"]["PUMP"]["dP_kPa"] / 100, "feed pump"),
                             (2, "14"), (2, "P-101"), (2, "P-102"), (2, "P-102 (recycle)"), (2, "solvent pump")) if x[1] == tag and (tag != "P-101" or (x[0] == 2) == (i["plant"] == "butyl acetate"))]
        dp = lift[0][0] if lift else 3 if tag.startswith("pump after") else 4
        s.update(flow_m3_h=size, shaft_kW=size / 36 * dp / 0.75)
        if tag == "PUMP":
            m["pressure_bar"] = bar    # the same for the one pump above 34 bar
    elif k == "compressor":
        s.update(shaft_kW=size, gas=GAS.get(tag, "carbon dioxide"), p_in_bar_abs=RISE[tag][0], p_out_bar_abs=RISE[tag][1])
        if tag.endswith("-CO2"):
            s["train_kW"] = rough.CO2_TRAIN
    elif k == "motor":
        m["serves"] = tag.replace(" motor", "")
        s["shaft_kW"] = size
    elif k == "steam turbine-generator":
        m["kind"] = "turbine"
        s.update(shaft_kW=size, gas="steam")
    elif k == "blower":
        s.update(flow_m3_h=size, gas="air")
    elif k == "fired heater":
        s.update(duty_kW=1000 * size, tubes="stainless" if "alloy" in i["material"] else "plain")
    elif k == "tray column":
        n = d["shells"]
        m["number"] = n                # one column in two shells: two machines with half of the trays
        s.update(diameter_m=d["diameter_m"], height_m=d["height_m"], trays=d["trays"] / n)
    elif k == "packed column":
        s.update(diameter_m=d["diameter_m"], height_m=d["packed_height_m"] + fp.ENDS, packing_m3=math.pi / 4 * d["diameter_m"] ** 2 * d["packed_height_m"])
    elif k == "drum" or k == "reactor" or tag == "Hydration Reactor":
        m["kind"] = "drum" if k == "drum" else "reactor vessel"
        s["volume_m3"] = size
        if d:
            s.update(diameter_m=d["diameter_m"], length_m=d.get("length_m") or d["height_m"])
        if m["material"] is None:
            m["material"] = "stainless"        # the benzene reactor: priced as stainless there, five diameters long in the formula (and three in the weight, see the decision file)
            s["diameter_m"] = (4 * size / 5 / math.pi) ** (1 / 3)
    elif k == "tubular reactor":
        x = fp.PAPER["methanol"]["reactor"]
        s.update(area_m2=size, tubes=x["tubes"], tube_od_m=x["tube_inner_m"] + 0.004, tube_wall_m=0.002, tube_length_m=x["tube_length_m"], volume_m3=d["tube_volume_m3"], shell_diameter_m=10.0, p_tube_bar=70.0, p_shell_bar=38.07,
                 methanol_t_day=rough.METHANOL_T_DAY)
    elif k == "stirred reactor":
        m["kind"] = "stirred tank"
        s.update(volume_m3=size, mixer_kW=d["motor_kW"])
    else:                               # no kind of its own in the common format: the figure of the Python side is passed on
        m.update(kind="membrane" if k == "membrane" else "other", name={"steam ejector": "steam ejectors"}.get(k, k))
        if size:
            s.update({"area_m2": size} if k in ("membrane", "evaporator") else {"value": size, "unit": i["unit"]})
        if tag in SERVES:
            m["serves"] = SERVES[tag]
        figures = [{"from": e["from"], "price": e["each_USD_2025"], "currency": "USD", "year": 2025} for e in r["estimates"]]
    if figures:
        m["other_figures"] = figures
    return m


def plants():
    rows = {(r["plant"], r["item"]): r for r in pt.load("rough-estimates.json")["items"]}
    totals = pt.load("rough-estimates.json")["plants"]
    out = {}
    for p in rough.PLANTS:
        items = [i for i in rough.ITEMS if i["plant"] == p]
        machines, expected = [], {}
        for i in items:
            r = rows.get((p, i["item"]))
            machines.append(machine(i, r))
            if r is None:
                expected[i["item"]] = {"label": i["state"], "price": i["price_USD_2025"], "range": i["range_USD_2025"]}
            elif r["range_USD_2025"] is None:
                expected[i["item"]] = {"inside": True}
            else:
                expected[i["item"]] = {"label": "provisional" if r["accepted"] else "rough", "price": r["rough_USD_2025"], "range": r["range_USD_2025"]}
        t = totals[p]
        part = lambda v: {"tested": t["tested_USD_2025"], "provisional": v["provisional_USD_2025"], "rough": t["rough_USD_2025"], "total": v["total_USD_2025"], "range": v["range_USD_2025"]}
        out[p] = {"machines": machines, "expected": expected, "as_drawn": part(t), **({"usual_reactors": {**part(t["usual_reactors"]), "reactors": t["usual_reactors"]["reactors_USD_2025"]}} if "usual_reactors" in t else {})}
    return out


def grid():
    """Single numbers of the Python rules at sizes that no plant has."""
    out = {"exchanger": [], "kettle and vacuum": [], "vessel_kg": [], "tank_kg": [], "motor": [], "large compressor": [], "heater": [], "tray column": [], "vacuum column": [], "reactor": []}
    for a, bar, mat in ((6.0, 0.0, fp.CS), (30.0, 12.0, fp.SS), (399.0, 16.0, fp.MIX), (401.0, 3.0, fp.MIX), (25.0, 40.0, fp.CS), (950.0, 207.0, fp.CS), (1500.0, 90.0, fp.MIX), (3.0, 5.0, fp.SS)):
        out["exchanger"].append([a, bar, MATERIAL[mat], fp.exchanger(a, bar, mat)[0]])
    for a in (500.0, 1200.0, 2000.0):
        out["kettle and vacuum"].append([a, cu.vacuum_condenser(a)[0], cu.vacuum_condenser(a)[1]])
    out["rough exchangers"] = [[a, "heat exchanger" if kind == "condenser" else "kettle reboiler", vac, MATERIAL[mat], ck.build(a, kind, shell="stainless" if mat == fp.SS else "carbon", tube="730431" if mat == fp.CS else "730640", vacuum=vac)["price"]]
                               for a, kind, vac, mat in ((80.0, "condenser", True, fp.MIX), (900.0, "condenser", True, fp.CS), (210.0, "condenser", True, fp.SS), (300.0, "kettle", False, fp.CS), (690.0, "kettle", False, fp.MIX), (532.892, "kettle", True, fp.MIX))]
    for v, bar, ss in ((0.3, 0.0, False), (10.0, 10.0, False), (10.0, 40.0, False), (60.0, 55.0, True), (520.0, 3.0, False)):
        out["vessel_kg"].append([v, bar, ss, vw.weight(volume=v, bar=bar, stainless=ss)["kg"]])
    for v, jacket in ((45.0, False), (300.0, True), (3785.0, False)):
        out["tank_kg"].append([v, jacket, tm.tank_weight(v, jacket=jacket)["kg"]])
    for kw in (3, 7.5, 20, 37.1, 186, 750, 1187, 1700):
        out["motor"].append([kw, cu.motor(kw)])
    for kw in (3001, 11939, 59000):
        out["large compressor"].append([kw, ef.compressor(kw)])
    for mw, ss in ((1.7, False), (140, False), (5.81, True)):
        out["heater"].append([mw, ss, ef.heater(mw, ss)])
    for d, h, n, mat in ((0.6, 10.0, 10, fp.CS), (5.0, 40.0, 60, fp.SS)):
        out["tray column"].append([d, h, n, MATERIAL[mat], fp.tray_column(d, h, n, mat)[0]])
    for d, h, n in ((4.8, 20.0, 26), (8.0, 13.0, 15)):
        out["vacuum column"].append([d, h, n, ef.vacuum_column(d, h, fp.tray_column(d, h, n, fp.CS, 1, 0.2)[0])])
    for n in (9600, 24000):
        out["reactor"].append([n, ef.reactors(n, 0.0381, 0.0021, 7.0, 60, 45)[0]])
    fam = cc.families()["filter presses, plate type, stationary"]
    direct = lambda name, z: pt.predict(me.points(name), z, me.DIRECT[name][1])["price"]
    out["items"] = [["belt-conveyor", {"width_in": 24, "length_m": 20}, me.conveyor(2, 20 / 0.3048)], ["belt-filter-press", {"width_m": 2.2}, direct("belt filter press", 2.2)], ["chiller", {"cooling_kW": 300}, direct("refrigeration unit", 300)],
                    ["solid-fuel-boiler", {"steam_t_h": 250}, direct("solid-fuel boiler", 250000)], ["dryer", {"solids_t_d": 100}, me.power("dryer-usbm", 100)], ["centrifuge", {"solids_t_d": 100}, me.power("centrifuge-usbm", 100)],
                    ["thickener", {"area_m2": 200}, me.power("thickener-usbm", 200 / 0.77)], ["plate-filter-press", {"cake_m3": 4}, pt.predict([dict(p, epa=False) for p in fam[0]], 4 / 0.3048 ** 3, fam[1])["price"]]]
    return out


def main():
    out = pt.rounded({"_about": "Written by validation/python/cost_fixtures.py --write: do not edit. Machines of the five plants in the common format of src/cost/ and what the Python side gives. USD of 2025.", "plants": plants(), "grid": grid()})
    text = pt.dump(out) + "\n"
    if "--write" in sys.argv:
        OUT.write_text(text)
    elif not OUT.exists() or OUT.read_text() != text:
        sys.exit("validation/fixtures/cost-plants.json is out of date: run cost_fixtures.py --write")
    print(f"{sum(len(p['machines']) for p in out['plants'].values())} machines")


if __name__ == "__main__":
    main()
