"""src/data/cost.json, the numbers the price functions of src/cost/ need at run time, taken from validation/data/cost/ (decision
docs/decisions/2026-12-26-04-price-functions.md). Nothing is fitted or typed in here: every constant comes from the records or from the scripts that
hold the accepted rules, so that the file cannot drift from them. The limits of each rule are those printed in docs/COST_METHOD.md; the few that stand
nowhere are marked "own_choice" and listed in the decision file.
Deterministic, standard library, about two seconds:
    python3 validation/python/cost_data.py [--write]      without --write: fails when the file differs from the records
"""
import json
import math
import statistics as st
import sys

import column_prices as cp
import compressors_crushers as cc
import condensers_kettles as ck
import customs_prices as cu
import engineering_figures as ef
import exchanger_built_up as hx
import missing_equipment as me
import price_test as pt
import published_formulas as pf
import rough_estimates as rough
import tanks_with_mixers as tm
import textbook_formulas as tb

OUT = pt.ROOT / "src/data/cost.json"
BOOKS = ["sources.json", "published-formulas.json", "textbook-formulas.json", "missing-equipment-prices.json", "compressor-crusher-prices.json", "mixing-tank-prices.json", "column-prices.json",
         "engineering-figures.json"]
FAMILY = {f[0]: f for f in pt.FAMILIES}
CS_PUMP, FEED, BLOWER = "centrifugal pump, carbon steel or water pump", "feed pump, 7 to 34 bar (size: hydraulic power)", "blower, centrifugal"


def digits(x):
    if isinstance(x, float):
        return float(f"{x:.10g}")
    if isinstance(x, dict):
        return {k: digits(v) for k, v in x.items()}
    return [digits(v) for v in x] if isinstance(x, (list, tuple)) else x


def points(pts):
    """[id, size, USD of 2025], one unit, purchased."""
    return [[p["id"], p["size"], p["price"]] for p in pts]


def record_sources(ids):
    out = set()
    for i in ids:
        r = pt.PRICES.get(i) or me.NEW.get(i) or cc.NEW.get(i) or tm.NEWP.get(i)
        out.add(r["source"])
    return out


def family_sources(pts):
    return sorted(record_sources(p["id"] for p in pts))


def tested(inside, of, what):
    return {"inside": inside, "of": of, "what": what}


def inside(rows):
    e = [r["error"] for r in rows if r["error"] is not None]
    return sum(hx.LOW <= x <= hx.HIGH for x in e), len(e)


def line_of(pts, exponent):
    """The straight line of the logarithms through all points: price = a x size^n."""
    f = pt.line(pts, exponent)
    a = math.exp(sum(math.log(p["price"]) - f["slope"] * math.log(p["size"]) for p in pts) / len(pts))
    return {"a": a, "n": f["slope"], "from": min(p["size"] for p in pts), "to": max(p["size"] for p in pts)}


def log_form(f, base=None, **more):
    fm = (base or f)["material_factor"]
    return {"K": f["K"], "unit": f["unit"], "range": f["range"], "material_factor": {k: v for k, v in fm.items() if "copper" not in k}, **more}


def rules():
    figures, built = ef.summary(), pt.load("exchanger-built-up.json")
    price_test, formula_test = pt.load("price-test.json")["families"], pt.load("published-formula-test.json")
    mixing, columns = pt.load("mixing-tank-test.json")["judged"], pt.load("column-price-test.json")["initial_price"]
    motors = pt.load("customs-test.json")["motors"]
    fam = cc.families()
    air, gas = (fam[k][0] for k in ("plant air compressors, electric, 7 to 9 bar", "reciprocating gas compressors"))
    turbines = me.points("steam turbine-generator")
    large, small, mixers = [tm.large_tank(i) for i in tm.LARGE], [tm.small_vessel(i) for i in tm.EPA_VESSELS], tm.shaft_mixers()
    lurgi = next(f for f in ef.DATA["tubular_reactors"]["figures"] if f["id"] == "doe91-methanol-cs")
    level = ef.geo([ef.geo(v) for v in ef.reactor_ratios().values()])
    guthrie_shell, guthrie_trays = pf.F["column-shell-guthrie"], pf.F["trays-guthrie"]
    fig = lambda key, what: tested(figures[key]["inside"], figures[key]["figures"], what)
    us, ua = built["tests"]["US, ordinary"], built["tests"]["Ukraine, all"]
    direct = {g: c for g, c in {**pt.load("missing-equipment-test.json")["real_prices"]["groups"], **pt.load("compressor-crusher-test.json")["real_prices"]["groups"]}.items()}
    group = lambda key, what: tested(direct[key]["inside_60"], direct[key]["prices"], what)
    condensers = [r for r in pt.load("condenser-test.json")["rows"] if r["group"] == "vacuum condensers"]
    tanks = formula_test["after_the_run"]["stainless_tanks_contractors"]
    by_vendor = [r["error"] for r in columns["engineering_companies"]]
    return {
        "centrifugal pump": {"section": "3 to 7", "label": "tested", "points": points(FAMILY[CS_PUMP][3]), "size": "flow, m3/h", "exponent": 0.8, "below_bar": 7,
                             "tested": tested(*inside(price_test[CS_PUMP]["source_out_rows"]), "real prices, a whole source left out"), "source_ids": family_sources(FAMILY[CS_PUMP][3])},
        "feed pump": {"section": "3 to 7, 29", "label": "provisional", "points": points(FAMILY[FEED][3]), "size": "hydraulic power, kW", "exponent": 0.8, "bar": [7, 34],
                      "tested": tested(*inside(price_test[FEED]["one_out_rows"]), "real prices of one source, one left out"), "source_ids": family_sources(FAMILY[FEED][3])},
        "stainless pump": {"section": "17", "label": "provisional", "shaft_kW": pf.F["pump"]["range"], "to_bar": 34, "beyond_to_bar": pf.F["pump"]["pressure_limits_barg"][1],
                           "tested": tested(formula_test["us"]["groups"]["pumps, stainless"]["inside_60"], formula_test["us"]["groups"]["pumps, stainless"]["prices"], "real prices, one source"),
                           "source_ids": [pf.F["pump"]["source"], "geothermal-2023", "dipretoro-2022"]},
        "blower": {"section": "3 to 7, 29", "label": "rough", "points": points(FAMILY[BLOWER][3]), "size": "flow at suction, m3/h", "exponent": 0.6, "beyond_exponent": rough.SIX_TENTHS, "beyond_to": 60000, "rise_to_bar": 0.8, "own_choice": ["beyond_to", "rise_to_bar"],
                   "tested": tested(*inside(price_test[BLOWER]["source_out_rows"]), "real prices, a whole source left out"), "source_ids": family_sources(FAMILY[BLOWER][3])},
        "air compressor": {"section": "19", "points": points(air), "size": "shaft power, kW", "exponent": 0.6, "tested_kW": [4, 60], "provisional_to_kW": 520, "p_out_barg": [7, 9],
                           "tested": group("plant air compressors, electric, 7 to 9 bar", "real prices, the other sources"), "source_ids": family_sources(air)},
        "reciprocating compressor": {"section": "19", "label": "provisional", "points": points(gas), "size": "shaft power, kW", "exponent": 0.6, "kW": [500, 3000],
                                     "tested": group("reciprocating gas compressors", "real prices, the other sources"), "source_ids": family_sources(gas)},
        "large compressor": {"section": "29", "label": "provisional", "machines": [[i, kw, ef.geo(p)] for i, kw, p, c in ef.machines() if c], "exponent": ef.EXPONENT, "kW": [3000, 59000], "to_bar_abs": 207,
                             "tested": fig("compressors, process gas", "bids, quotes and one estimate"), "source_ids": ["bechtel-feed-2022", "nrel-51400", "netl-bbr4a-2022", "netl-2023"]},
        "small compressor": {"section": "29, the rest", "label": "rough", "a": pf.F["compressor-guthrie"]["a"], "b": pf.F["compressor-guthrie"]["b"], "kW_per_hp": pf.HP, "money": pf.MS["value"] / pf.MS["divided_by"] * pt.index_ratio("WPU114", pf.MS["of_year"]), "kW": [50, 500], "own_choice": ["kW"],
                             "source_ids": [pf.F["compressor-guthrie"]["source"], "dipretoro-2022"]},
        "circulator": {"below_pressure_ratio": 1.2, "own_choice": ["below_pressure_ratio"]},
        "steam turbine": {"section": "18", "label": "provisional", "points": points(turbines), "size": "shaft power, kW", "exponent": pt.HARRIS["package"], "kW": [15000, 60000],
                          "tested": group("steam turbine-generator", "makers' quotes, the other sources"), "source_ids": family_sources(turbines)},
        "motor": {"section": "30", "label": "provisional", "kW": list(cu.MOTOR_KW), "kW_kg": cu.DATA["motor_weights"]["kW_kg"], "USD_per_kg": [[None if math.isinf(k) else k, cu.per_kg(c)] for k, c in cu.CLASSES],
                  "tested": tested(motors["public purchase orders"]["inside"], motors["public purchase orders"]["figures"], "purchase orders of two US public buyers, 4 to 186 kW"),
                  "source_ids": ["eurostat-comext", *cu.DATA["motor_weights"]["sources"]]},
        "exchanger": {
            "section": "10, 26, 29",
            "ordinary": {"to_bar": 16, "from_m2": 6, "shell_m2": 400, "tested": tested(us["inside_60"] + ua["inside_60"], us["n"] + ua["n"], f"real prices: {us['inside_60']} of {us['n']} US, {ua['inside_60']} of {ua['n']} Ukrainian contracts at their own wages")},
            "stainless": {"tested": tested(built["groups"]["all stainless, ordinary"]["inside_60"], built["groups"]["all stainless, ordinary"]["n"], "US prices")},
            "high pressure": {"to_bar": 207, "from_m2": 20, "shell_m2": 1000, "tested": fig("exchangers, high pressure", "figures of a cost program at 207 bar")},
            "large kettle": {"from_m2": 700, "to_bar": 16, "own_choice": ["to_bar"], "tested": fig("exchangers, large, low pressure", "figures of two contractors, large exchangers and kettles")},
            "rough": {"from_m2": 0.25, "own_choice": ["from_m2"]},
            "small kettle": rough_kettle(), "under vacuum": rough_vacuum(), "kettle_shell_over_bundle": ck.SHELL_OVER_BUNDLE,
            "vacuum condenser": {"USD_per_m2": rough.vacuum_per_m2(), "from_m2": 2000, "to_m2": 2 * max(r["m2"] for r in condensers), "rough_from_m2": 500, "customs_USD_per_kg_at_10_t": cu.exchanger_line()[0], "customs_exponent": cu.exchanger_line()[1],
                                 "customs_from_kg": cu.HEAVY, "modulus_MPa": ck.MODULUS, "safety": ck.SAFETY, "tested": fig_condensers(), "source_ids": sorted({r["source"] for r in condensers}) + ["eurostat-comext"]},
            "least_design_bar": 10, "tube": {"od": pt.TUBE_OD, "wall": pt.TUBE_WALL, "length": pt.TUBE_LENGTH, "pitch": pt.PITCH, "density": {"730431": pt.STEEL, "730640": pt.STAINLESS}},
            "USD_per_kg": {c: hx.per_kg(c) for c in ("730431", "730640", "720851", "720852", "721921", "721922", "730791", "730721")}, "bolts_share": hx.BOLTS, "shop_rate_USD_h": hx.RATE_US,
            "hours": {"roll": hx.ROLL, "drill_per_m": hx.DRILL, "handle": hx.HANDLE, "seam_per_m_m2": hx.SEAM, "body": {k: list(v) for k, v in hx.FIT.items()}},
            "source_ids": ["lockheed-otec-1978", "nrc-ml040150682", "cfr-46-54.01-35", "census-2022-basic", "census-2022-matfuel", "census-awts-2022", "bls-ces", "eurostat-comext", "roma-tre-2016", "nrel-51400", "wooley-1999"]},
        "tubular reactor": {"section": "29", "label": "provisional", "level": level, "tubes_per_shell": ef.DATA["tubular_reactors"]["figures"][0]["tubes"], "tube_od_m": ef.REACTOR_OD, "shell_m": ef.REACTOR_D,
                            "least_share_of_a_shell": min(f["tubes"] for f in ef.DATA["tubular_reactors"]["figures"]) / lurgi["tubes"], "tube_bar_to": max(f["tube_bar"] for f in ef.DATA["tubular_reactors"]["figures"]),
                            "shell_bar_to": max(f["shell_bar"] for f in ef.DATA["tubular_reactors"]["figures"]), "usual": {k: lurgi[k] for k in ("tubes", "tube_od_m", "tube_wall_m", "tube_length_m", "tube_bar", "shell_bar")},
                            "usual_methanol_t_day": ef.DATA["tubular_reactors"]["industrial_load"]["methanol_t_day"], "far_factor": 3, "own_choice": ["far_factor", "least_share_of_a_shell"],
                            "tested": fig("tubular reactors", "figures of three reports, no paid price"), "source_ids": ["doe-reactors-1991", "nrel-51400", "bechtel-reactors-1990"]},
        "fired heater": {"section": "29", "label": "provisional", "exponent": ef.HEATER_EXPONENT, "USD": ef.heater(1.0), "stainless": ef.stainless_factor(), "MW": {"plain": [1.7, 140], "stainless": [0.6, 35]},
                         "tested": {"plain": fig("fired heaters, plain tubes", "figures of five reports, one maker's letter"), "stainless": fig("fired heaters, alloy tubes", "quotes and one program figure, two reports")},
                         "source_ids": ["soleras-exxon-1985", "erda-oil-1977", "netl-hydrogen-2022", "pnnl-23053", "nrel-biochemical-2018", "dutta-2015", "nrel-sunshot-2014"]},
        "tray column": {"section": "25, 29", "label": "provisional", "D_m": [cp.INITIAL_D[0] * 0.95, cp.INITIAL_D[1]], "bar_abs": list(cp.INITIAL_BAR), "ft_m": pf.FT, "shell": [guthrie_shell[k] for k in ("a", "b", "c")], "trays": [guthrie_trays[k] for k in ("a", "b", "c")],
                        "shell_factor": guthrie_shell["material_factor"], "tray_factor": {"carbon steel": 1, "stainless steel": 1 + guthrie_trays["sum_of_factors"]["stainless steel"]},
                        "money": pf.MS["value"] / pf.MS["divided_by"] * pt.index_ratio("WPU1072", pf.MS["of_year"]), "tray_spacing_m": cp.SPACING_M, "ends_m": cp.ENDS_M,
                        "tested": tested(sum(hx.LOW <= e <= hx.HIGH for e in by_vendor), len(by_vendor), f"figures of engineering companies; {columns['makers_inside'][0]} of {columns['makers_inside'][1]} makers' quotes"),
                        "vacuum": {"D_m": [4.8, 8], "level": ef.wide_factor(), "ring_m": ef.DATA["wide_columns"]["vacuum"]["ring_distance_m"], "wall_bar": ef.DATA["wide_columns"]["vacuum"]["formula_wall_bar"],
                                   "tested": fig("wide columns", "figures of five reports, none of them under vacuum")}, "source_ids": ["molecules-2022", "dipretoro-2022"]},
        "packed column": {"section": "29, the rest", "label": "rough", "D_m": list(cp.INITIAL_D), "bar_abs": list(cp.INITIAL_BAR), "packing_K": tb.F["packing-loose"]["K"], "own_choice": ["D_m", "bar_abs"], "source_ids": ["molecules-2022", "dipretoro-2022", tb.F["packing-loose"]["source"]]},
        "vessel": {"section": "9, 22, 29", "label": "rough", "m3": pf.F["vessel"]["range"], "least_m3": 0.1, "to_bar": 77, "own_choice": ["least_m3", "to_bar"], "stainless_lines": [[None if math.isinf(k) else k, a, n] for k, a, n in rough.STEEL_LINES],
                   "stainless_over_carbon": cp.CARBON, "kg": [min(p["size"] for p in small) / 2, max(p["size"] for p in large) * 2], "source_ids": [pf.F["vessel"]["source"], *sorted({s for s in record_sources([*tm.LARGE, *tm.EPA_VESSELS])})]},
        "stirred tank": {"section": "22", "label": "provisional", "m3": [45, 3785], "to_bar": 0.07, "vessel": line_of(large, tm.VESSEL_EXPONENT), "mixer": line_of(mixers, tm.MIXER_EXPONENT), "coil": tm.coil_factor(large),
                         "floor_m": tm.FLOOR, "roof_m": tm.ROOF, "jacket_m": tm.JACKET_WALL,
                         "small": {"m3": [0.7, 45], "wall_bar": 10, "seen": small_tanks(mixing)}, "tested": tested(mixing["US: tank with its mixer, two real prices"]["inside"], mixing["US: tank with its mixer, two real prices"]["tested"], "real prices of tank and mixer, ten from one report"),
                         "source_ids": sorted(record_sources([*tm.LARGE, *tm.COILED, *[p["id"] for p in mixers]]))},
        "storage tank": {"section": "17", "label": "provisional", "m3": [48, 4540], "to_bar": 0.07, "own_choice": ["to_bar"], "tested": tested(tanks["inside_60"], tanks["prices"], "contractors' prices"), "source_ids": [pf.F["tank"]["source"], pf.F["vessel"]["source"]], "carbon steel": carbon_tanks(formula_test)},
    }


def half_up(x):
    """The next half: 3.47 gives 3.5."""
    return math.ceil(2 * x) / 2


def seen_range(real_over_calculated, what):
    """Range of a rough estimate, as shares of the price: divided and multiplied by 2.5, or as wide as our own tests need (maintainer, 2026-12-26)."""
    r = sorted(real_over_calculated)
    return {"share": [1 / max(rough.LEAST, half_up(1 / r[0])), max(rough.LEAST, half_up(r[-1]))], "real_over_calculated": [r[0], r[-1]], "of": len(r), "what": what}


def kettle_and_condenser_rows():
    return pt.load("condenser-test.json")["rows"]


def rough_kettle():
    return seen_range([r["real"] / r["calculated"] for r in kettle_and_condenser_rows() if r["group"] == "kettles"], "real kettles of 1978, 294 to 552 m²")


def rough_vacuum():
    rows = [r for r in kettle_and_condenser_rows() if r["group"] == "vacuum condensers" or r["id"] == "mti78-kettle-steam"]
    return seen_range([r["real"] / r["calculated"] for r in rows], "real prices of 1978 and 1979: six condensers with their ejectors, one kettle")


def carbon_tanks(formula_test):
    """The published tank formula on carbon steel tanks with a fixed roof, inside its limits (section 17): 5 of 10 inside 60 %, so rough."""
    rows = [r for r in formula_test["us"]["rows"] if r["group"] == "tanks, carbon steel, fixed roof" and not r["outside_limits"]]
    ratios = sorted(r["formula"] / r["real"] for r in rows)
    return {"m3": [pf.F["tank"]["range"][0], 4540], "own_choice": ["m3, upper"], "middle_formula_over_real": st.median(ratios), **seen_range([1 / x for x in ratios], "US prices of tanks with a fixed roof"), "source_ids": [pf.F["tank"]["source"]]}


def small_tanks(mixing):
    rows = [r for r in mixing["US: complete skids with jacket"]["rows"] if r["calculated"]]
    return seen_range([r["real"] / r["calculated"] for r in rows], "complete stainless units with jacket and mixer, one report")


def items():
    """Equipment that is not simulated (sections 18 and 19), by the item_kind of the machine list. size: its field; unit: the unit of a price file."""
    missing, crushers = pt.load("missing-equipment-test.json"), pt.load("compressor-crusher-test.json")
    seen = lambda book, route, key, what: tested(book[route]["groups"][key]["inside_60"], book[route]["groups"][key]["prices"], what)
    solids, package = pt.HARRIS["solids"], pt.HARRIS["package"]

    def direct(label, field, unit, pts, exponent, limits, test, includes, factor=1.0, **more):
        return {"label": label, "size": field, "unit": unit, "points": [[i, z * factor, p] for i, z, p in points(pts)], "exponent": exponent, "limits": limits, **({"tested": test} if test else {}), "includes": includes, "source_ids": family_sources(pts), **more}

    def one(field, unit, name, exponent, includes):
        r = me.NEW[name]
        z = r["size_SI"]["value"]
        return {"label": "rough", "size": field, "unit": unit, "points": [[name, z, me.money(r)]], "exponent": exponent, "limits": [z / 2, z * 2], "includes": includes, "remark": "one real price, no test", "source_ids": [r["source"]]}

    def army(field, unit, rows, exponent, includes):
        sizes = [z for _, z in rows]
        return {"label": "provisional", "size": field, "unit": unit, "points": [[n, z, cc.list_price(cc.ROWS[n])] for n, z in rows], "exponent": exponent, "limits": [min(sizes) / 2, max(sizes) * 2], "includes": includes,
                "remark": "list prices of the US Army book, probably high; no test", "source_ids": ["usace-ep-1110-1-8-2016"]}

    def formula(label, field, unit, name, test, includes, per_unit=1.0):
        f = me.F[name]
        return {"label": label, "size": field, "unit": unit, "a": f["a"] * me.W114 / f["index_value"], "b": f["b"], "per_unit": per_unit, "limits": [x / per_unit for x in f["range"]], "tested": test, "includes": includes, "source_ids": [f["source"]]}
    belt, short_ton, deck = me.F["conveyor-usbm"], 0.90718474, 6 * 0.3048 ** 2
    presses = cc.presses()
    return {
        "belt-conveyor": {"label": "tested", "width_in": {f"{12 * float(w):g}": v for w, v in belt["flow_by_width_ft"].items()}, "a": belt["purchased_share"] * belt["a"] * me.W114 / belt["index_value"] * belt["length_factor"][0], "b": belt["b"], "c": belt["length_factor"][1],
                          "limits": [x * 0.3048 for x in belt["length_range_ft"]], "ft_m": 0.3048, "unit": "m2", "tested": seen(crushers, "formula", "belt conveyors", "real prices, 17 of them list prices"), "includes": "short belt conveyor with motor", "source_ids": [belt["source"]]},
        "belt-filter-press": direct("tested", "width_m", "m", me.points("belt filter press"), solids, [1, 3], seen(missing, "real_prices", "belt filter press", "real prices, the other sources"), "belt filter press"),
        "chiller": direct("tested", "cooling_kW", "kw", me.points("refrigeration unit"), package, [175, 493], seen(missing, "real_prices", "refrigeration unit", "public contracts, the other buyers"), "air-cooled water chiller"),
        "solid-fuel-boiler": direct("provisional", "steam_t_h", "t/h", me.points("solid-fuel boiler"), package, [196, 342], seen(missing, "real_prices", "solid-fuel boiler", "makers' quotes, the other sources"), "steam boiler for biomass, 63 to 104 bar", factor=1e-3),
        "plate-filter-press": {"label": "tested", "size": "cake_m3", "unit": "m3", "points": [[p["id"], p["size"] * 0.3048 ** 3, p["price"]] for p in presses], "exponent": solids, "limits": [0.35, 15], "tested": seen(crushers, "real_prices", "filter presses, plate type, stationary", "list prices"),
                               "includes": "stationary plate filter press, list price without tax and freight", "remark": "list price: the Army's list prices are about 1.5 times real orders", "source_ids": ["usace-ep-1110-1-8-2016"]},
        "dryer": formula("provisional", "solids_t_d", "t/d", "dryer-usbm", seen(missing, "formula", "dryers", "quotes"), "rotary dryer with cyclone, wet scrubber, fan and conveyor"),
        "centrifuge": formula("provisional", "solids_t_d", "t/d", "centrifuge-usbm", seen(missing, "formula", "centrifuges", "quote"), "screen bowl centrifuge, stainless steel"),
        "thickener": formula("provisional", "area_m2", "m2", "thickener-usbm", seen(missing, "formula", "thickeners", "price"), "thickener with tank, rake and pumps", 1 / 0.77),
        "hammer-mill": one("solids_t_d", "t/d", "mbi15-hammer", solids, "hammer mill for straw"), "grinder": one("solids_t_d", "t/d", "mbi15-grinder", solids, "bale grinder"),
        "pellet-mill": one("solids_t_d", "t/d", next(i for i, r in me.NEW.items() if r["family"] == "pelletizer"), solids, "pellet mill"),
        "crystallizer": one("feed_m3_h", "m3/h", "davis18-crystallizer", package, "two crystallizers of the Oslo type in series, 316 stainless"), "vacuum-filter": one("area_m2", "m2", "davis15-s-205", solids, "vacuum belt filter, 304 stainless"),
        "pressure-filter": one("area_m2", "m2", "aden02-s-205", solids, "automatic pressure filter, 316 stainless"), "scrubber": one("gas_m3_h", "m3/h", "dutta11-m-703", package, "flue gas scrubber, 304 stainless"),
        "impact-crusher": army("solids_t_h", "t/h", [(n, t * short_ton) for n, t in (("S30TS009", 600), ("S30TS010", 1100), ("S30TS011", 2100))], solids, "impact crusher, electric"),
        "cone-crusher-plant": army("solids_t_h", "t/h", [("S30KJ068", 385 * short_ton), ("S30KJ069", 460 * short_ton)], solids, "cone crusher plant with hopper and conveyor, on a trailer"),
        "jaw-crusher-plant": army("solids_t_h", "t/h", [("S30KJ056", 165 * short_ton)], solids, "jaw crusher plant with feeder and chassis"),
        "screening-plant": army("area_m2", "m2", [("S30KJ048", 16 * deck), ("S30KJ049", 20 * deck)], solids, "screening plant, three decks, with hopper and conveyors"),
    }


def fig_condensers():
    real = [r["real_USD_m2"] for r in pt.load("condenser-test.json")["rows"] if r["group"] == "vacuum condensers"]
    ratios = [rough.vacuum_per_m2() / x for x in real]
    return tested(sum(ef.LOW <= r <= ef.HIGH for r in ratios), len(ratios), "quotes of three makers, one report of 1979")


def textbook():
    """Turton's book by the formulas of the repository, for the second opinion."""
    book, f = {}, pf.F
    for name, x, base, series, more in (("vessel", f["vessel"], None, "WPU1072", {}), ("exchanger", f["exchanger-fixed"], None, "WPU1075", {"pressure_barg": f["exchanger-fixed"]["pressure_limits_barg"]}),
                                        ("pump", f["pump"], None, "WPU114", {"pressure_barg": f["pump"]["pressure_limits_barg"]}), ("compressor", f["compressor"], None, "WPU114", {}),
                                        ("tank", f["tank"], None, "WPU1072", {}), ("trays", f["trays-module"], None, "WPU1072", {}), ("fired heater", tb.F["fired-heater"], None, "WPU114", {}),
                                        ("fan", tb.F["fan-radial"], None, "WPU114", {}), ("agitated vessel", tb.F["agitated-vessel"], None, "WPU1072", {})):
        book[name] = {**log_form(x, base, **more), "index": series, "source_id": x["source"], "material_source_ids": {}}
    book["exchanger"]["material_source_ids"] = {"carbon steel shell, stainless tubes": "geothermal-2023"}
    book["tank"]["material_factor"]["stainless steel"] = f["vessel"]["material_factor"]["stainless steel"]
    book["compressor"]["fluid_over_shaft"] = pf.EFFICIENCY
    return {"_about": "log10 of USD of 2001 = K1 + K2 log10 S + K3 (log10 S)^2, then the index of the kind to 2025. A comparison, never a price of its own, except where a rule says that it rests on it.", "year": 2001, "formulas": book}


TYPE = {  # kind of machine: (row of factors.json for carbon steel, for stainless, stands in the table of section 11)
    "pump": ("pump", "pump", True), "pressure vessel": ("pressure vessel", "pressure vessel", True), "storage tank": ("storage tank", "storage tank", True), "tank built on site": ("tank, field erected", "tank, field erected", True),
    "exchanger": (None, "shell-and-tube exchanger", True), "column": (None, "distillation column", True), "compressor": ("compressor, motor driven", "compressor, motor driven", True), "agitator": ("agitator", "agitator", True),
    "turbine": ("turbogenerator", "turbogenerator", False), "boiler": ("boiler", "boiler", False), "package": ("skidded equipment", "skidded equipment", False),
    "solids": ("solids handling, filters included", "solids handling, filters included", True)}
OLD = {"exchanger": ("shell-and-tube exchanger", "carbon steel and stainless steel (one value for both)"), "column": ("distillation column", "carbon steel")}      # printed in 1999 only


def factors():
    rows = pt.FACTORS["by_type"]

    def find(name, steel, source):
        return next(r["factor"] for r in rows if r["equipment"] == name and r["material"] in (steel, "not printed") and r["source"] == source)
    out = {}
    for k, (cs, ss, printed) in TYPE.items():
        a = find(*OLD[k], "wooley-1999") if cs is None else find(cs, "carbon steel", "humbird-2011")
        out[k] = {"carbon steel": a, "stainless": find(ss, "stainless steel", "humbird-2011"), "in_section_11": printed}
    m, phase = pt.FACTORS["plant_multiplier"], pt.FACTORS["by_phase"]
    return {"by_type": out, "additional_direct": 1 + sum(m["additional direct, share of installed equipment"].values()), "indirect": 1 + sum(m["indirect, share of total direct cost"].values()),
            "delivery": 1 + phase["fractions_of_delivered_equipment"]["delivery, share of purchased equipment"][2],
            "by_phase": {k: {"solids": v["solid"], "mixed": v["solid-fluid"], "fluids": v["fluid"]} for k, v in phase["plant_factor"].items()},
            "scatter": 0.19, "z": 1.2816,  # printed in section 11: scatter of the factor in 92 plants, 8 of 10
             "installed_over_purchased": pt.EPA["average"], "warn_apart": 0.30, "warn_one_item": 0.5, "source_ids": ["humbird-2011", "wooley-1999", "harris-2013", "eia-2015", "wijoseno-2023"]}


def sources(ids):
    found = {}
    for name in BOOKS:
        for k, s in pt.load(name).get("sources", {}).items():
            if "see " in str(s.get("citation", "see ")) or "see " in str(s.get("link", "")):
                continue
            found.setdefault(k, {"citation": s["citation"], "link": s.get("link") or s.get("open_copy")})
    bids = pt.load("co2-compressor-bids.json")["source"]
    if isinstance(bids, dict) and "citation" in bids:
        found.setdefault("bechtel-feed-2022", {"citation": bids["citation"], "link": bids.get("link")})
    lost = sorted(set(ids) - set(found))
    if lost:
        raise SystemExit(f"no citation found for {lost}")
    return {k: found[k] for k in sorted(set(ids))}


def all_ids(x):
    if isinstance(x, dict):
        return [i for k, v in x.items() for i in (v if k == "source_ids" else v.values() if k == "material_source_ids" else [v] if k in ("source_id", "source") and isinstance(v, str) else all_ids(v))]
    return [i for v in x for i in all_ids(v)] if isinstance(x, list) else []


def build():
    s = pt.INDEX["series"]
    out = {"_about": "Written by validation/python/cost_data.py --write from validation/data/cost/: do not edit. The numbers behind the price functions of src/cost/. USD of 2025, one unit, purchased, US price level. Method: docs/COST_METHOD.md; use: docs/models/cost.md.",
           "year": 2025, "currency": "USD", "price_level": "US", "range": list(rough.AIM), "rough_factor": rough.LEAST,
           "steel": {"stress_MPa": pt.STRESS, "density": pt.STEEL, "density_stainless": pt.STAINLESS, "corrosion_m": pt.CORROSION, "nozzles": pt.NOZZLES, "least_wall_m": pt.MIN_WALL},
           "index": {k: {"title": s[k]["title"], "place": s[k]["place"], "source": s[k]["source"], "annual_mean": s[k]["annual_mean"]} for k in ("WPU1072", "WPU1075", "WPU114", "C2529", "C2813", "C28")},
           "usd_per_eur": {"source": pt.INDEX["usd_per_eur"]["source"], "annual_mean": pt.INDEX["usd_per_eur"]["annual_mean"]},
           "rules": rules(), "items": items(), "textbook": textbook(), "plant": factors()}
    out["sources"] = sources(all_ids(out))
    return digits(out)


def main():
    text = pt.dump(build()) + "\n"
    if "--write" in sys.argv:
        OUT.write_text(text)
    elif not OUT.exists() or OUT.read_text() != text:
        sys.exit("src/data/cost.json differs from the records of validation/data/cost: run cost_data.py --write")
    print(f"src/data/cost.json: {len(text):,} characters")


if __name__ == "__main__":
    main()
