"""One list of the equipment of the five published plants that CHEPTA-Lab rebuilt: size, price route, state of the route, share of the cost
(decision docs/decisions/2026-12-25-11-five-plants-equipment.md, which explains every rule in words).

Reads validation/data/cost/five-plants-lab.json (numbers taken from Lab's saved results by scripts/five-plants-extract.mjs), five-plants-paper.json
(numbers printed in the papers) and the price records; writes five-plants-equipment.json with --write, prints the tables of the decision with --tables.
Deterministic, standard library, a few seconds: python3 validation/python/five_plants.py [--write] [--tables]
Recomputed another way by validation/python/five_plants_check.py.
"""
import json
import math
import sys

import column_prices as cp
import compressors_crushers as cc
import exchanger_built_up as hx
import missing_equipment as me
import price_test as pt
import published_formulas as pf
import tanks_with_mixers as tm
import textbook_formulas as tb

LAB, PAPER = pt.load("five-plants-lab.json"), pt.load("five-plants-paper.json")
HEAT = json.loads((pt.ROOT / "src/data/heat-transfer.json").read_text())
FAM = {f[0]: f for f in pt.FAMILIES}
CS, SS, MIX = "carbon steel", "stainless steel", "carbon steel shell, stainless tubes"
CW = (293.15, 303.15)          # cooling water in, out, K: 293 K is printed for butyl acetate (p. 16); 10 K rise is our own choice
CHILLED = (278.15, 288.15)     # chilled water where the product leaves at 20 C: our own choice
APPROACH = 25.0                # K between heating steam and the hottest process temperature, where no steam is printed: our own choice
EFFICIENCY, SPACING, ENDS = 0.65, 0.6, 4.0   # real trays per equilibrium stage; tray distance, m; empty height at the two ends, m: our own choice
HOLDUP = 5.0                   # minutes of liquid in a half-full reflux drum: our own choice
MOTOR = 0.95                   # motor efficiency: our own choice
MAX_SHELL, BIG_SHELL = 400.0, 1000.0         # m2 per shell: the tested limit of the built-up price; the largest shell of the published formula
SOLIDS_KW_M3 = next(d["typical"] for d in tm.NEW["power"]["duties"] if d["duty"] == "solids in suspension")
TESTED, PROVISIONAL, FEW, FAILED, NONE = "tested", "provisional", "too few prices", "failed", "none"


# ---------------------------------------------------------------- sizes

def film(name):
    return next(r["h"] for r in HEAT["film"]["rows"] if r["id"] == name)


def rf(name):
    lo, hi = next(r["Rf"] for r in HEAT["fouling"]["rows"] if r["id"] == name)
    return (lo + hi) / 2


# Films of Lienhard and Lienhard, Table 1.1; liquids moved from the printed velocity to 1 m/s with velocity^0.8 (turbulent tube flow, their section 7.3)
H = {"condensing organic": film("cond-benzene"), "condensing steam": film("cond-steam"), "boiling": film("boil-kettle"),
     "water": film("forced-water-tube") * (1 / 10) ** 0.8, "organic liquid": film("forced-organic-tube") * (1 / 3) ** 0.8}
FOUL = {"condensing organic": rf("industrial-liquids"), "condensing steam": rf("steam-clean"), "boiling": rf("industrial-liquids"), "water": rf("river-water"),
        "organic liquid": rf("industrial-liquids"), "gas": rf("stable-gases")}
STEAM_ORGANIC = math.sqrt(100 * 200) * 5.678263   # steam to light organics, 100 to 200 Btu/(h ft2 F): Lewin, lecture 7, slide 34; geometric mean
CONDENSER = 1500.0                                # steam condensers with water, low end: Lienhard and Lienhard, Table 2.2


def gas_film(rho):
    """The printed air value, 45 at 10 m/s near 1.2 kg/m3, moved with (rho u)^0.8 at the same rho u^2. High for heavy gas, low for hydrogen."""
    return film("forced-gas-tube") * math.sqrt(rho / 1.2) ** 0.8


def overall(a, b):
    """U in W/(m2 K) between two sides; a side is a name of H, or a gas density in kg/m3."""
    r = 0.0
    for side in (a, b):
        r += 1 / gas_film(side) + FOUL["gas"] if isinstance(side, (int, float)) else 1 / H[side] + FOUL[side]
    return 1 / r


def lmtd(hot_in, hot_out, cold_in, cold_out):
    a, b = hot_in - cold_out, hot_out - cold_in
    if min(a, b) <= 0:
        raise ValueError(f"temperature cross: {hot_in, hot_out, cold_in, cold_out}")
    return a if abs(a - b) < 1e-9 else (a - b) / math.log(a / b)


def drum(liquid_kg_h, liquid_rho, vapour_kg_h, vapour_rho, minutes=2.0):
    """Upright vapour-liquid drum by the rule of src/sizing/sizing.js (Fermeglia 2021, slides 81 to 88)."""
    wl, wv = liquid_kg_h / 3600, vapour_kg_h / 3600
    f = min(max(wl / wv * math.sqrt(vapour_rho / liquid_rho), 0.006), 5.5)
    x = math.log(f)
    k = 0.3048 * math.exp(-1.877478 - 0.814580 * x - 0.187074 * x ** 2 - 0.014523 * x ** 3 - 0.001015 * x ** 4)
    d = math.sqrt(4 * wv / vapour_rho / (0.85 * k * math.sqrt((liquid_rho - vapour_rho) / vapour_rho)) / math.pi)
    flow = wl / liquid_rho + wv / vapour_rho
    feed = math.sqrt(4 * flow / math.pi / (60 * 0.3048 / math.sqrt((wl + wv) / flow / 16.01846337)))
    h = max(36 * 0.0254 + feed / 2, 48 * 0.0254) + 12 * 0.0254 + feed / 2 + wl / liquid_rho * 60 * minutes / (math.pi / 4 * d * d)
    h = max(h, 3 * d)
    return d, h, math.pi / 4 * d * d * h


def reflux_drum(m3_h):
    return m3_h / 60 * HOLDUP * 2


def trays(stages, ends):
    return math.ceil((stages - ends) / EFFICIENCY)


def height(n):
    return n * SPACING + ENDS


# ---------------------------------------------------------------- price routes, US level, dollars of 2025, purchased

def old_index(formula, unit_value, series="WPU114"):
    f = pt.FORMULAS[formula]
    return f["a"] * unit_value ** f["b"] * pt.index_ratio(series, f["year"])


def exchanger(area, bar, material=MIX, special=None):
    """Built-up price (tested to 16 bar, 6 to 400 m2 per shell). special: why the route does not hold (kettle, vacuum, ...)."""
    tube, shell = {CS: ("730431", "carbon"), MIX: ("730640", "carbon"), SS: ("730640", "stainless")}[material]
    ok = bar <= 16 and special is None and area >= 6
    n = math.ceil(area / (MAX_SHELL if ok else BIG_SHELL))
    price = hx.build(area, bar=max(bar, 10.0), shell=shell, tube=tube, shells=n)["price"]
    if ok:
        return price, PROVISIONAL if material == SS else TESTED, f"built-up exchanger price, {n} shell{'s' if n > 1 else ''}"
    why = special or ("above 16 bar" if bar > 16 else "below 6 m2")
    if special in ("kettle", "vacuum"):
        return price, FAILED, f"built-up exchanger price, which failed on ten real prices of vacuum condensers and kettles, probably too low: {why}"
    return price, FAILED if bar > 25 and special is None else FEW, f"built-up exchanger price outside its test: {why}"


def pump(m3_h, dp_bar, out_bar, material, rho=None):
    """Two states: ordinary pumps by real prices (carbon steel) or the published formula (stainless); feed pumps from 7 to 34 bar by hydraulic power."""
    kw = m3_h / 36 * dp_bar
    shaft = max(kw / 0.75, 1.0)
    if out_bar > 34:
        return pf.pump(min(shaft, 300), material, min(out_bar, 100)), NONE, "published pump formula with its pressure factor, no test above 34 bar"
    if out_bar >= 7 and material == CS:
        points = FAM["feed pump, 7 to 34 bar (size: hydraulic power)"][3]
        return pt.predict(points, kw, 0.8)["price"], PROVISIONAL, "real prices of feed pumps, one source"
    if material == CS:
        return pt.predict(FAM["centrifugal pump, carbon steel or water pump"][3], m3_h, 0.8)["price"], TESTED, "real prices of centrifugal pumps"
    return pf.pump(shaft, SS, max(out_bar - 1, 0)), PROVISIONAL, "published pump formula, stainless, one source"


def vessel(m3, bar, material, d=None):
    price = pf.vessel(m3, material, max(bar - 1, 0), d)
    if material == SS and bar <= 1.1 and 48 <= m3 <= 4540:
        return pf.tank(m3) * 3.1, PROVISIONAL, "published tank formula, stainless"
    return price, FAILED if bar <= 21 else NONE, "published vessel formula, " + ("which failed its test" if bar <= 21 else "no test at this pressure")


def tray_column(d, h, n, material, shells=1, bar=1.0):
    """n trays in all; the height h is per shell. State: COST_METHOD.md, section 25 (set by the maintainer on figures of engineering companies)."""
    s, t = pf.tray_column([(d, h, n, 0.0)], material, material)
    t *= n * SPACING / (h * shells)       # the tray formula takes the height of the tray stack
    if cp.INITIAL_D[0] * 0.95 <= d <= cp.INITIAL_D[1] and cp.INITIAL_BAR[0] <= bar <= cp.INITIAL_BAR[1]:
        return shells * (s + t), PROVISIONAL, "published formula for shell and trays, initial price: agrees with figures of engineering companies, not proven on real prices"
    return shells * (s + t), FEW, "published formula for shell and trays, outside the figures it was compared with (vacuum, or wider than 5 m)"


def compressor(kw):
    if 500 <= kw <= 3000:
        points, n = cc.families()["reciprocating gas compressors"]
        return pt.predict([dict(x, epa=False) for x in points], kw, n)["price"], PROVISIONAL, "real prices of reciprocating process gas compressors"
    if kw < 500:
        return pf.compressor_guthrie(kw), FAILED, "published compressor formula, which failed its test"
    return old_index("ig-compressor", kw / 1000), FAILED, "quote formula for CO2 at 245 to 345 bar, which failed for ordinary compressors"


def motor(kw):
    return old_index("motor-synchronous" if kw >= 150 else "motor-open", kw / MOTOR / 1000), FAILED, "motor formula from a cost program (kind E), comparison only"


def turbine(kw):
    points, n = me.points("steam turbine-generator"), pt.HARRIS["package"]
    return pt.predict(points, kw, n)["price"], PROVISIONAL, "real prices of steam turbine-generators"


# ---------------------------------------------------------------- the register

ITEMS = []
PRINTED, SAVED, CALC, ASSUMED = "printed", "Lab's saved result", "calculated", "assumed"


def add(plant, tag, service, kind, size, unit, bar, temp_K, material, priced, group, origin, number=1, spare=0, extra=None, share_of=None, dims=None, note=None, lab_addition=False,
        named=True):
    """priced: (price of the item with all its shells, state, route) for one unit; number: equal units; spare: spare units on top."""
    price, state, route = priced
    ITEMS.append({"plant": plant, "item": tag, "service": service, "kind": kind, "size": size, "unit": unit, **({"dimensions": dims} if dims else {}), "pressure_bar": bar,
                  "temperature_C": None if temp_K is None else temp_K - 273.15, "material": material, "number": number, "spare": spare, "from": origin,
                  "route": route, "state": state, "price_each_USD_2025": price, "price_USD_2025": price * (number + spare),
                  "use": "price" if state in (TESTED, PROVISIONAL) else "for ranking only, not a price",
                  **({"range_USD_2025": [0.4 * price * (number + spare), 1.6 * price * (number + spare)]} if state in (TESTED, PROVISIONAL) else {}),
                  "group": group, "in_paper_flowsheet": named, "lab_addition": lab_addition, **({"note": note} if note else {})})
    return ITEMS[-1]


def origin(size, pressure="", material="", number=None, temperature=None):
    return {"size": size, "pressure": pressure, "temperature": temperature or pressure, "material": material, "number": number or [PRINTED, "flowsheet"]}


def column_parts(plant, tag, name, d, bar, material, group, c, real=None, shells=1, top="condensing organic", bottom=None, hot=None, kettle=False, vacuum=False, lab_addition=False, why=None,
                 hx_material=MIX, cond_out=None, drum_group=None):
    """Column with its condenser, reflux drum, reflux pumps and reboiler."""
    where, run = [SAVED, d_file(plant)], c
    mat = [ASSUMED, why]
    ends = {"total": 2, "partial": 2, "vapour_liquid": 2, "none": 0 if run.get("reboiler_kW") is None else 1}[run["condenser"]]
    n = real or trays(run["stages"], ends)
    each = height(math.ceil(n / shells))
    dims = {"diameter_m": d, "height_m": each, "trays": n, "shells": shells}
    add(plant, tag, name, "tray column", d, "m diameter", bar, run["T_bottom_K"], material, tray_column(d, each, n, material, shells, bar), group,
        origin([CALC, f"diameter: 80 % of flooding on the saved profile; {'trays printed' if real else f'{run['stages']} stages less ends / {EFFICIENCY}'}; {SPACING} m per tray + {ENDS:g} m"], where, mat),
        dims=dims, lab_addition=lab_addition)
    if run["condenser"] != "none" and run.get("condenser_kW"):
        t = run["T_top_K"]
        out = cond_out or t
        u = CONDENSER if top == "condensing steam" else overall(top, "water")
        a = 1000 * run["condenser_kW"] / u / lmtd(t + 0.01, out, *CW)
        add(plant, tag + " condenser", "overhead condenser, cooling water", "condenser", a, "m2", bar, t, hx_material, exchanger(a, bar, hx_material, "vacuum" if vacuum else None), group,
            origin([CALC, f"{run['condenser_kW']:.0f} kW, U {u:.0f}, water 20 to 30 C"], where, mat), lab_addition=lab_addition)
    if run.get("reflux_m3_h") and run["reflux_m3_h"] > 0.1:
        q = run["reflux_m3_h"] * (1 + 1 / max(run["reflux_ratio"], 0.05)) if run["condenser"] == "total" else run["reflux_m3_h"]
        v = reflux_drum(q)
        add(plant, tag + " reflux drum", "reflux drum", "drum", v, "m3", bar, run["T_top_K"], material, vessel(v, bar, material), drum_group or group,
            origin([CALC, f"{HOLDUP:g} min of {q:.1f} m3/h, half full"], where, mat), lab_addition=lab_addition, named=False)
        add(plant, tag + " reflux pump", "reflux and distillate", "pump", q, "m3/h", bar + 4, run["T_top_K"], material, pump(q, 4, bar + 4, material), group,
            origin([CALC, "reflux and liquid distillate; 4 bar assumed"], where, mat, [ASSUMED, "one spare"]), spare=1, lab_addition=lab_addition, named=False)
    if run.get("reboiler_kW"):
        t = run["T_bottom_K"]
        steam = hot or t + APPROACH
        u = bottom or STEAM_ORGANIC
        a = 1000 * run["reboiler_kW"] / u / (steam - t)
        add(plant, tag + " reboiler", f"reboiler, heating at {steam - 273.15:.0f} C", "reboiler", a, "m2", bar, t, hx_material, exchanger(a, bar, hx_material, "kettle" if kettle else None), group,
            origin([CALC, f"{run['reboiler_kW']:.0f} kW, U {u:.0f}, {steam - t:.0f} K"], where, mat), lab_addition=lab_addition, note="kettle type is printed" if kettle else "a thermosiphon is assumed, not a kettle")


def d_file(plant):
    return LAB["plants"][plant]["file"].replace("cases/", "") + " at " + LAB["lab_commit"][:7]


def heat(plant, tag, service, kw, u, dt, bar, temp, material, group, how, why, special=None, lab_addition=False, kind="heat exchanger", note=None, named=True):
    a = 1000 * abs(kw) / u / dt
    return add(plant, tag, service, kind, a, "m2", bar, temp, material, exchanger(a, bar, material, special), group,
               origin([CALC, f"{abs(kw):.0f} kW, U {u:.0f}, {dt:.1f} K{how}"], [SAVED, d_file(plant)], [ASSUMED, why]), lab_addition=lab_addition, note=note, named=named)


def methanol():
    p, m, own = "methanol", PAPER["methanol"], "the supplement, as transcribed by CHEPTA-Lab"
    s = LAB["methanol_paper_streams"]["streams"]
    steel = [PRINTED, "article p. 11: carbon steel"]
    all_steel = [PRINTED, "Table S17: all equipment is built with carbon steel"]

    def power(a, b):
        return s[a]["F_kmol_h"] * (s[b]["H_MJ_kmol"] - s[a]["H_MJ_kmol"]) / 3.6
    table9 = [PRINTED, "Table S9, " + own]
    for tag, a, b, group in (("CP1-CO2", "2", "3", "Carbon dioxide compressor"), ("CP2-CO2", "5", "6", "Carbon dioxide compressor"), ("CP3-CO2", "8", "9", "Carbon dioxide compressor"),
                             ("CP-H2", "11-H2", "12", "Hydrogen compressor"), ("CP-REC", "34", "35", "Recycle compressor")):
        kw = power(a, b)
        bar = s[b]["P_kPa"] / 100
        add(p, tag, {"CP-H2": "hydrogen, 30 to 70 bar", "CP-REC": "recycle gas, 69 to 70 bar"}.get(tag, f"CO2, {s[a]['P_kPa'] / 100:.0f} to {bar:.0f} bar"), "compressor", kw, "kW shaft", bar, s[b]["T_K"], CS,
            compressor(kw) if tag != "CP-REC" else (compressor(kw)[0], FEW, "real prices of reciprocating compressors; a circulator with 1 % pressure rise is another machine"), group,
            origin([CALC, f"flow times enthalpy rise {a} to {b}, Table S9"], table9, steel))
        add(p, tag + " motor", "driver", "motor", kw / MOTOR, "kW", None, None, "-", motor(kw), "drivers", origin([CALC, f"shaft power / {MOTOR}"], [ASSUMED, "electric drive"], [ASSUMED, "-"]), named=False,
            note="the paper's cost groups name no driver")
    for tag, v in m["exchangers"].items():
        group = "Reactor preheaters" if tag == "HE4" else "Heat exchangers (except preheaters)"
        add(p, tag, v["service"], "heat exchanger", v["area_m2"], "m2", v["bar"], v["T_C"] + 273.15, CS, exchanger(v["area_m2"], v["bar"], CS), group, origin([PRINTED, "Table S14, " + own], table9, steel))
    for tag, v in m["drums"].items():
        add(p, tag, "vapour-liquid separator", "drum", v["volume_m3"], "m3", v["bar"], v["T_C"] + 273.15, CS, vessel(v["volume_m3"], v["bar"], CS, v["D_m"]), "Flash drums",
            origin([PRINTED, "Table S13, " + own], table9, steel), dims={"diameter_m": v["D_m"], "height_m": v["H_m"]})
    r = m["reactor"]
    area = r["tubes"] * math.pi * r["tube_inner_m"] * r["tube_length_m"]
    price = hx.build(r["tubes"] * math.pi * (r["tube_inner_m"] + 0.004) * r["tube_length_m"], bar=70.0, shell_bar=38.07, tube="730431", od=r["tube_inner_m"] + 0.004, tw=0.002, tubes=r["tubes"])["price"]
    add(p, "REACTOR1, REACTOR2", "methanol synthesis, tubes filled with catalyst, boiling water outside", "tubular reactor", area, "m2 inside the tubes", 70.0, s["19"]["T_K"], CS,
        (price, NONE, "built-up exchanger price of the bare tube bundle, no test for reactors"), "Reactor modules",
        origin([PRINTED, "article p. 4 and Supplement p. 9: 33,000 tubes of 12.5 m, 37.5 mm inside"], table9, steel, [PRINTED, "Supplement p. 9: six modules"]), number=r["modules"],
        dims={"tubes": r["tubes"], "length_m": r["tube_length_m"], "tube_volume_m3": r["tubes"] * math.pi / 4 * r["tube_inner_m"] ** 2 * r["tube_length_m"]})
    c = m["column"]
    shell = pf.guthrie(pf.F["column-shell-guthrie"], "WPU1072", c["D_m"] / pf.FT, (c["packed_m"] + ENDS) / pf.FT)
    packing = pf.log_form(tb.F["packing-loose"], math.pi / 4 * c["D_m"] ** 2 * c["packed_m"]) * pt.index_ratio("WPU1072", 2001)
    column = "Distillation column"
    add(p, "COLUMN", "methanol and water, packed", "packed column", c["D_m"], "m diameter", 1.0, 372.75, CS, (shell + packing, NONE, "published formulas for shell and loose packing, not tested"), column,
        origin([PRINTED, "Supplement p. 24: two columns of 5 m, 30 m of packing"], table9, steel, [PRINTED, "Supplement p. 24"]), number=c["number"], dims={"diameter_m": c["D_m"], "packed_height_m": c["packed_m"]})
    areas = m["column_areas_m2"]
    printed = [PRINTED, "Tables S14 and S17: area of one of two units"]
    two = [PRINTED, "Table S17: two units of each"]
    add(p, "COLUMN condenser", "overhead condenser, cooling water", "condenser", areas["condenser"], "m2", 1.0, 326.15, CS, exchanger(areas["condenser"], 1.0, CS), column, origin(printed, table9, steel, two), number=areas["units"])
    add(p, "COLUMN reboiler", "kettle, condensing turbine steam at 1.43 bar", "reboiler", areas["reboiler"], "m2", 1.43, 372.75, CS, exchanger(areas["reboiler"], 1.43, CS, "kettle"), column, origin(printed, table9, steel, two),
        number=areas["units"], note="kettle type is printed")
    q = 3 * s["31-MEOH"]["kg_h"] / 760.8
    v = reflux_drum(q)
    add(p, "COLUMN reflux drum", "reflux drum", "drum", v, "m3", 1.0, 326.15, CS, vessel(v, 1.0, CS), column, origin([CALC, f"{HOLDUP:g} min of {q:.0f} m3/h (reflux ratio 2), half full"], table9, steel), named=False)
    add(p, "COLUMN reflux pump", "reflux and distillate", "pump", q, "m3/h", 5.0, 326.15, CS, pump(q, 4, 5, CS), column, origin([CALC, "reflux ratio 2; 4 bar assumed"], table9, steel, [ASSUMED, "one spare"]), spare=1, named=False)
    kw = s["47"]["F_kmol_h"] * (s["47"]["H_MJ_kmol"] - s["49-FLUE"]["H_MJ_kmol"]) / 3.6
    fire = "Furnace and blower"
    add(p, "FIRED-HT, HE9-FH, HE10-FH", "purge gas burner that heats water and superheats steam to 529 C", "fired heater", kw / 1000, "MW", 38.07, 801.95, CS,
        (old_index("gas-heater", kw / 1000, "WPU1075"), FEW, "quote formula for gas-fired heaters, 10 to 50 MW, no real price"), fire, origin([CALC, "flue gas 47 to 49, Table S9; Table S17 prints 51.00 MW"], table9, all_steel), note="tubes at 529 C need an alloy; the paper prices carbon steel")
    q = s["46-AIR"]["F_kmol_h"] * 24.465 / 3600
    add(p, "air blower", "combustion air", "blower", 3600 * q, "m3/h", 1.1, 298.15, CS, (tb.value("fan-radial", q), FAILED, "published fan formula, which failed on its one price"), fire,
        origin([CALC, "2,232 kmol/h at 25 C, 1 atm"], [ASSUMED, "near ambient"], steel), named=False, note="Table S17 prints 15.36 m3/s")
    q = s["50W"]["kg_h"] / 958.3
    add(p, "PUMP", "boiler feed water, 1.4 to 38 bar", "pump", q, "m3/h", 38.07, 373.15, CS, pump(q, 36.6, 38.07, CS), "Pump", origin([CALC, "146.3 t/h, Table S9"], table9, steel, [ASSUMED, "one spare"]), spare=1)
    add(p, "TURBINE", "steam 38 to 1.4 bar, with generator", "steam turbine-generator", 1000 * m["turbine_MW"], "kW", 38.07, 801.95, CS, turbine(1000 * m["turbine_MW"]), "Turbine and generator",
        origin([PRINTED, "Supplement p. 11: 30.3 MW; Table S17: 29.82 MW"], table9, all_steel))


def ethyl_acetate():
    p = "ethyl acetate"
    x, why, acid = LAB["plants"][p], "not printed; stainless tubes, carbon steel on the water or steam side", "not printed; stainless because of acetic acid"
    s, q, col = x["streams"], x["duties"], x["columns"]
    g = "all"
    steam_l, steam_v = overall("condensing steam", "organic liquid"), overall("condensing steam", "water")
    steam = 398.0                       # low-pressure steam as printed for butyl acetate
    heat(p, "2", "feed heater, steam 125 C", q["HTXR2"], steam_l, lmtd(steam + 0.01, steam, s["S3"]["T_K"], s["S4"]["T_K"]), 1.0, s["S4"]["T_K"], MIX, g, "", why)
    v = PAPER[p]["reactor_m3"]
    stirred = tm.example(v, SOLIDS_KW_M3)       # COST_METHOD.md, section 22: tank plus mixer; accepted as a stirred tank by the maintainer
    add(p, "4", "reactor-evaporator with solid catalyst, 85 to 90 C", "stirred reactor", v, "m3", 1.0, s["S6"]["T_K"], SS, (stirred["sum"], PROVISIONAL, "stainless tank with mixer, 48 to 3,785 m3"), g,
        origin([PRINTED, "Table 1, p. 11"], [PRINTED, "Table A1"], [ASSUMED, acid]), dims={"motor_kW": stirred["motor_kW"], "vessel_kg": stirred["vessel_kg"]},
        note="priced as a stirred tank (decision 2026-12-25-11, point 5): solids in suspension, 0.2 kW per m3 of liquid, 80 % full; means to hold back the catalyst are not in it")
    heat(p, "4 heating surface", "evaporates the reactor contents, steam 125 C", q["KREA4"], STEAM_ORGANIC, steam - s["S6"]["T_K"], 1.0, s["S6"]["T_K"], MIX, g, ", outside the vessel", why, kind="reboiler", named=False)
    column_parts(p, "5", "azeotropic column, 8 stages", col["SCDS5"]["D_m"], 1.0, SS, g, col["SCDS5"], why=acid)
    cond = overall("condensing organic", "water")
    heat(p, "6", "condenser of column 5, cooling water", q["HTXR6"], cond, lmtd(s["S8"]["T_K"] + 0.01, s["S9"]["T_K"], *CW), 1.0, s["S9"]["T_K"], MIX, g, "", why, kind="condenser")
    flow = s["S10"]["kg_h"] / s["S10"]["liquid"]["rho"] + s["S19"]["kg_h"] / s["S19"]["liquid"]["rho"]
    n, v = PAPER[p]["extraction_stages_lab"], flow / 60 * 10
    add(p, "8", "extraction with water, 2 stages", "extractor", v, "m3 per stage", 1.0, s["S11"]["T_K"], SS, (vessel(v, 1.0, SS)[0], NONE, "published vessel formula; no price of an extractor"), g,
        origin([CALC, f"two settlers, 10 min of {flow:.0f} m3/h (longest hold-up of the decanter notes)"], [PRINTED, "Table A2"], [ASSUMED, acid], [SAVED, "2 equilibrium stages"]), number=n)
    heat(p, "8 cooler", "takes the heat out of the extraction, cooling water to chilled water", q["EXTR8"], overall("organic liquid", "water"), lmtd(s["S10"]["T_K"], s["S11"]["T_K"], *CHILLED), 1.0, s["S10"]["T_K"], MIX, g, "", why, named=False)
    heat(p, "10", "feed heater of column 11, steam 125 C", q["HTXR10"], steam_l, lmtd(steam + 0.01, steam, s["S12"]["T_K"], s["S13"]["T_K"]), 1.0, s["S13"]["T_K"], MIX, g, "", why)
    column_parts(p, "11", "ethyl acetate column, 35 stages", col["SCDS11"]["D_m"], 1.0, SS, g, col["SCDS11"], hot=steam, why=acid)
    v = s["S19"]["kg_h"] / s["S19"]["liquid"]["rho"]
    add(p, "14", "extraction water", "pump", v, "m3/h", 3.0, s["S19"]["T_K"], CS, pump(v, 2, 3, CS), g, origin([SAVED, d_file(p)], [ASSUMED, "2 bar rise"], [ASSUMED, "water"], [ASSUMED, "one spare"]), spare=1)
    column_parts(p, "15", "waste water column, 18 stages", col["SCDS15"]["D_m"], 1.0, SS, g, col["SCDS15"], hot=steam, bottom=CONDENSER, why=acid)
    heat(p, "17", "cools recycled water to 20 C with chilled water", q["HTXR17"], overall("water", "water"), lmtd(s["S22"]["T_K"], s["S24"]["T_K"], *CHILLED), 1.0, s["S22"]["T_K"], CS, g, "", "water",
         note="the chilled water plant is a utility, outside the boundary")
    heat(p, "18", "heats the reflux ester, steam 125 C", q["HTXR18"], steam_l, lmtd(steam + 0.01, steam, s["S26"]["T_K"], s["S27"]["T_K"]), 1.0, s["S27"]["T_K"], MIX, g, "", why)
    heat(p, "19", "feed heater of column 15, steam 125 C", q["HTXR19"], steam_v, lmtd(steam + 0.01, steam, s["S20M"]["T_K"], s["S28"]["T_K"]), 1.0, s["S28"]["T_K"], MIX, g, "", why)
    for a, b, name in (("S10", None, "feed of the extraction"), ("S11", None, "ester layer"), ("S20M", None, "water layer")):
        v = s[a]["kg_h"] / s[a]["liquid"]["rho"]
        add(p, f"pump after {a[1:]}".replace("20M", "20"), name, "pump", v, "m3/h", 4.0, s[a]["T_K"], SS, pump(v, 3, 4, SS), g, origin([SAVED, d_file(p)], [ASSUMED, "3 bar rise"], [ASSUMED, acid], [ASSUMED, "one spare"]), spare=1, named=False)
    c = col["FIN"]
    column_parts(p, "finishing column", "Lab's addition, 10 stages", c["D_m"], 1.0, SS, g, c, hot=steam, why=acid, lab_addition=True)
    heat(p, "finishing condenser", "condenser and cooler to 40 C", q["COND"] + q["COOL"], cond, lmtd(s["SV"]["T_K"], s["SCC"]["T_K"], *CW), 1.0, s["SCC"]["T_K"], MIX, g, "", why, kind="condenser", lab_addition=True)
    v = PAPER[p]["decanter_lab_m3"]
    add(p, "finishing decanter", "separates water at 40 C", "drum", v, "m3", 1.0, 313.15, SS, vessel(v, 1.0, SS), g, origin([SAVED, "size-closed-cooled40-n10-bu1.3-horizontal.output.json"], [SAVED, d_file(p)], [ASSUMED, acid]), lab_addition=True)


def butyl_acetate():
    p = "butyl acetate"
    x, why, acid = LAB["plants"][p], "not printed; stainless tubes, carbon steel on the water or steam side", "not printed; stainless because of acetic acid"
    s, q, col, g = x["streams"], x["duties"], x["columns"], "all"
    v = s["3"]["kg_h"] / s["3"]["liquid"]["rho"] / 60 * 10
    add(p, "V-101", "feed drum", "drum", v, "m3", 1.1, 298.2, SS, vessel(v, 1.1, SS), g, origin([CALC, "5 min of the reactor feed, half full"], [PRINTED, "Table 7"], [ASSUMED, acid]))
    for tag, name, key, bar in (("P-101", "reactor feed", "3", 2.84), ("P-102", "reactor outlet", "4", 3.04), ("P-102 (recycle)", "acid and butanol recycle", "12", 2.42), ("solvent pump", "1,4-butanediol recycle", "14", 2.42)):
        v = s[key]["kg_h"] / s[key]["liquid"]["rho"]
        add(p, tag, name, "pump", v, "m3/h", bar, s[key]["T_K"], SS, pump(v, 2, bar, SS), g, origin([SAVED, d_file(p)], [PRINTED, "p. 11 and Table 7; 2 bar rise assumed"], [ASSUMED, acid], [ASSUMED, "one spare"]), spare=1, named=tag != "solvent pump")
    v = PAPER[p]["reactor_m3"]
    add(p, "R-101", "fixed bed, Amberlyst-15, 90 C", "reactor", v, "m3", 2.84, 363.0, SS, (vessel(v, 2.84, SS)[0], NONE, "published vessel formula for an empty vessel; no price of a reactor"), g,
        origin([PRINTED, "Table 6, p. 12"], [PRINTED, "Table 6, p. 12"], [ASSUMED, acid]))
    steam = 448.0
    heat(p, "R-101 preheater", "feed from 25 to 90 C, steam 125 C", q["R101"], overall("condensing steam", "organic liquid"), lmtd(398.01, 398.0, s["3p"]["T_K"], s["4r"]["T_K"]), 2.84, 363.0, MIX, g, "", why, named=False,
         note="the paper calls the reactor isothermal and draws no exchanger")
    column_parts(p, "T-101", "butyl acetate column, 80 stages", col["T101"]["D_m"], 3.24, SS, g, col["T101"], shells=2, why=acid)
    column_parts(p, "T-102", "extractive column, 40 stages (paper: 29)", col["T102"]["D_m"], 1.42, SS, g, col["T102"], top="condensing steam", why=acid)
    column_parts(p, "T-103", "solvent recovery, 20 stages", col["T103"]["D_m"], 1.42, SS, g, col["T103"], why=acid)
    u = overall("organic liquid", "water")
    heat(p, "E-101", "product cooler to 35 C", q["E101"], u, lmtd(s["6v"]["T_K"], s["7"]["T_K"], *CW), 1.32, s["6v"]["T_K"], MIX, g, "", why)
    heat(p, "E-102", "solvent cooler to 30 C", q["E102"], u, lmtd(s["13"]["T_K"], s["14"]["T_K"], *CW), 1.42, s["13"]["T_K"], MIX, g, "", why)


def glycol():
    p = "ethylene glycol"
    x, why = LAB["plants"][p], "not printed; carbon steel with stainless tubes"
    s, q, col, t = x["streams"], x["duties"], x["columns"], PAPER["ethylene glycol"]
    plain = "not printed"
    columns, hexes, evap, drums = "Columns", "Heat Exchangers", "Evaporators and ejectors", "Vessels and Separators"
    r = t["reactor"]
    v = math.pi / 4 * r["D_m"] ** 2 * r["L_m"]
    add(p, "Hydration Reactor", "ethylene oxide and water, 199 C, cooled", "tubular reactor", v, "m3", 34.8, 472.15, CS, (vessel(v, 34.8, CS, r["D_m"])[0], NONE, "published vessel formula; no price of a pipe reactor"), "Reactors",
        origin([PRINTED, "p. 8: 77.8 m long, 0.55 m wide"], [PRINTED, "p. 8"], [ASSUMED, plain]), dims={"diameter_m": r["D_m"], "length_m": r["L_m"]}, note="one pipe; the paper costs it at 25.2 M$ installed, 36 % of the plant")
    heat(p, "E-105", "reactor feed against product glycol", q["E105C"], overall("water", "organic liquid"), lmtd(s["21"]["T_K"], s["MEG-To-Storage"]["T_K"], s["2"]["T_K"], s["22"]["T_K"]), 35.0, s["21"]["T_K"], MIX, hexes, "", why)
    hot = s["3"]["T_K"] + APPROACH
    heat(p, "E-100", f"reactor feed heater, steam {hot - 273.15:.0f} C", q["E100"], overall("condensing steam", "water"), lmtd(hot + 0.01, hot, s["22"]["T_K"], s["3"]["T_K"]), 34.5, s["3"]["T_K"], MIX, hexes, "", why)
    steam = {"EVA_1": s["7"]["T_K"] + APPROACH, "EVA_2": s["7"]["T_K"], "EVA_3": s["16"]["T_K"]}
    for tag, feed, vap, liq, key in (("EVA_1", "15", "7", "5", "EVA1"), ("EVA_2", "v2", "16", "6", "EVA2"), ("EVA_3", "v3", "18", "1", "EVA3")):
        d, h, v = drum(s[liq]["kg_h"], s[liq]["liquid"]["rho"], s[vap]["kg_h"], s[vap]["vapour"]["rho"])
        bar, dt = s[vap]["P_kPa"] / 100, steam[tag] - s[vap]["T_K"]
        a = 1000 * q[key] / overall("condensing steam", "boiling") / dt
        price = exchanger(a, bar, MIX, "evaporator")[0] + vessel(v, bar, CS, d)[0]
        add(p, tag, "water evaporator, heated by " + ("steam" if tag == "EVA_1" else "the vapour of the one before"), "evaporator", a, "m2", bar, s[vap]["T_K"], MIX,
            (price, FEW, "built-up exchanger price plus published vessel formula; one real evaporator price"), evap,
            origin([CALC, f"{q[key]:.0f} kW, U {overall('condensing steam', 'boiling'):.0f}, {dt:.0f} K; drum by vapour velocity, 2 min"], [PRINTED, "Fig. 5"], [ASSUMED, why]), dims={"drum_diameter_m": d, "drum_height_m": h, "drum_m3": v})
    for tag, a, b, key in (("E-102", "7", "17", "E102"), ("E-104", "16", "20", "E104"), ("E-103", "18", "19", "E103")):
        heat(p, tag, "condenses evaporator vapour, cooling water", q[key], CONDENSER, lmtd(s[a]["T_K"], s[b]["T_K"], *CW), s[b]["P_kPa"] / 100, s[a]["T_K"], MIX, hexes, "", why, kind="condenser")
    heat(p, "E-101", "condenses and chills the water to 1 C with brine", q["E101"], overall("condensing steam", "water"), lmtd(s["WATER-REC"]["T_K"], s["12"]["T_K"], 263.15, 273.15), 0.1, s["12"]["T_K"], MIX, hexes, ", brine −10 to 0 C", why, special="vacuum",
         kind="condenser", note="the refrigeration behind it is a utility, outside the boundary")
    column_parts(p, "Dehydration Tower", "water from glycols, 15 to 20 kPa", col["DEH"]["D_m"], 0.2, CS, columns, col["DEH"], real=t["trays_dehydration"], top="condensing steam", kettle=True, vacuum=True, bottom=STEAM_ORGANIC, why=plain, drum_group=drums)
    column_parts(p, "Purification Tower", "ethylene glycol, 13 kPa", col["MEGCOL"]["D_m"], 0.13, CS, columns, col["MEGCOL"], real=t["trays_purification"], kettle=True, vacuum=True, why=plain, drum_group=drums)
    gas = s["Water-Rec-5"]["F_kmol_h"] + s["MEG"]["F_kmol_h"]
    add(p, "ejectors", "vacuum for both towers", "steam ejector", None, "not sized", 0.13, None, "not printed", (0.0, NONE, "no route"), evap, origin([ASSUMED, "air leakage is not printed"], [PRINTED, "Table 1"], [ASSUMED, plain], [ASSUMED, "one set per tower"]),
        number=2, note=f"named in the paper's cost table; {gas:.0f} kmol/h are condensed, only leaked air is drawn off")
    z = x["pumps"]
    add(p, "P-100", "water recycle to 35 bar", "pump", z["P100"]["volume_m3_h"], "m3/h", 35.0, s["12"]["T_K"], CS, pump(z["P100"]["volume_m3_h"], z["P100"]["dP_kPa"] / 100, 35.0, CS), "Pumps",
        origin([SAVED, d_file(p)], [PRINTED, "Fig. 5"], [ASSUMED, plain], [ASSUMED, "one spare"]), spare=1)
    add(p, "P-101", "glycol to storage, 19 bar", "pump", z["P101"]["volume_m3_h"], "m3/h", 19.0, s["MEG"]["T_K"], CS, pump(z["P101"]["volume_m3_h"], z["P101"]["dP_kPa"] / 100, 19.0, CS), "Pumps",
        origin([SAVED, d_file(p)], [PRINTED, "Fig. 5"], [ASSUMED, plain], [ASSUMED, "one spare"]), spare=1)


def hda():
    p = "benzene (HDA)"
    x, why = LAB["plants"][p], "not printed; no corrosive fluid"
    s, q, w, col, g = x["streams"], x["duties"], x["power"], x["columns"], "conventional plant"
    z = x["pumps"]["PUMP"]
    add(p, "feed pump", "toluene to 25.8 bar", "pump", z["volume_m3_h"], "m3/h", 25.8, s["2"]["T_K"], CS, pump(z["volume_m3_h"], z["dP_kPa"] / 100, 25.8, CS), g, origin([SAVED, d_file(p)], [PRINTED, "Table S2"], [ASSUMED, why], [ASSUMED, "one spare"]), spare=1)
    hot = s["4"]["T_K"] + APPROACH
    heat(p, "heater", f"reactor feed to 225 C, steam {hot - 273.15:.0f} C", q["HTR"], overall("condensing steam", s["4"]["vapour"]["rho"]), lmtd(hot + 0.01, hot, s["4a"]["T_K"], s["4"]["T_K"]), 25.5, s["4"]["T_K"], CS, g, "", why)
    kw = q["FURN"]
    add(p, "furnace", "reactor feed 225 to 600 C", "fired heater", kw / 1000, "MW", 25.2, s["6"]["T_K"], "not printed; alloy tubes needed", (tb.value("fired-heater", kw), FEW, "published fired heater formula, one real price"), g,
        origin([SAVED, d_file(p)], [PRINTED, "Table S2"], [ASSUMED, "600 C"]))
    flow = s["9"]["kg_h"] / s["9"]["vapour"]["rho"] / 3600
    v = flow * PAPER[p]["residence_s_assumed"]
    add(p, "reactor", "toluene and hydrogen to benzene, 594 to 679 C, empty tube", "reactor", v, "m3", 24.0, s["9"]["T_K"], "not printed; heat-resistant lining or alloy needed", (vessel(v, 24.0, SS, (4 * v / 5 / math.pi) ** (1 / 3))[0], NONE, "published vessel formula, stainless; no price above 600 C"), g,
        origin([ASSUMED, f"{PAPER[p]['residence_s_assumed']} s at outlet volume flow; the paper prints no volume"], [PRINTED, "Table S1"], [ASSUMED, "679 C"]))
    u = PAPER["methanol"]["exchangers"]["HE7"]["U"]   # the same service in the methanol paper: hydrogen-rich gas that condenses, against cooling water
    heat(p, "effluent cooler", "reactor outlet 679 to 38 C, benzene condenses, cooling water", q["COOL"], u, lmtd(s["9"]["T_K"], s["9c"]["T_K"], *CW), 24.0, s["9"]["T_K"], SS, g, ", U as printed for the same service in the methanol paper", "679 C at the inlet")
    for tag, name, vap, liq, bar in (("high-pressure flash", "38 C, 23.9 bar", "8", "liq1", 23.9), ("low-pressure flash", "38 C, 2.8 bar", "17", "18", 2.8)):
        gasflow = s["9c"]["vapour"] if tag[0] == "h" else s["17"]["vapour"]
        d, h, v = drum(s[liq]["kg_h"], s[liq]["liquid"]["rho"], gasflow["kg_h"], gasflow["rho"])
        add(p, tag, name, "drum", v, "m3", bar, 311.15, CS, vessel(v, bar, CS, d), g, origin([CALC, "vapour velocity, 2 min of liquid"], [PRINTED, "Table S2"], [ASSUMED, why]), dims={"diameter_m": d, "height_m": h})
    steam = 448.0
    heat(p, "heater after the flash", "to 80 C, steam 175 C", q["HTR18"], overall("condensing steam", "organic liquid"), lmtd(steam + 0.01, steam, s["18"]["T_K"], s["18h"]["T_K"]), 2.8, s["18h"]["T_K"], CS, g, "", why)
    column_parts(p, "stabiliser", "Lab's addition, 10 stages (paper: a heated drum)", col["STAB"]["D_m"], 2.8, CS, g, col["STAB"], hot=steam, why=why, hx_material=CS, lab_addition=True, cond_out=311.15)
    column_parts(p, "benzene column", "27 stages", col["COL"]["D_m"], 2.8, CS, g, col["COL"], hot=steam, why=why, hx_material=CS)
    heat(p, "product cooler", "benzene to 38 C, cooling water", q["PCOOL"], overall("organic liquid", "water"), lmtd(s["dist"]["T_K"], s["15"]["T_K"], *CW), 2.3, s["dist"]["T_K"], CS, g, "", why)
    retrofit = "membrane retrofit"
    add(p, "recycle compressor", "24 to 25.5 bar, hot", "compressor", w["K1"], "kW shaft", 25.5, s["12"]["T_K"], CS, compressor(w["K1"]), g, origin([SAVED, d_file(p)], [PRINTED, "Table S4 note"], [ASSUMED, why]))
    add(p, "recycle compressor motor", "driver", "motor", w["K1"] / MOTOR, "kW", None, None, "-", motor(w["K1"]), g, origin([CALC, f"shaft power / {MOTOR}"], [ASSUMED, "electric drive"], [ASSUMED, "-"]), named=False)
    add(p, "added compressor", "permeate hydrogen, 5 to 23.9 bar", "compressor", w["K2"], "kW shaft", 23.9, s["14"]["T_K"], CS, compressor(w["K2"]), retrofit, origin([SAVED, d_file(p)], [PRINTED, "Table S3"], [ASSUMED, why]))
    add(p, "added compressor motor", "driver", "motor", w["K2"] / MOTOR, "kW", None, None, "-", motor(w["K2"]), retrofit, origin([CALC, f"shaft power / {MOTOR}"], [ASSUMED, "electric drive"], [ASSUMED, "-"]), named=False)
    m = PAPER[p]
    add(p, "membrane", "hollow fibres, hydrogen recovery", "membrane", m["membrane_m2"], "m2", 23.9, 311.15, "polymer", (m["membrane_m2"] * m["membrane_USD_m2"], NONE, "the paper's assumption of 100 $/m2, not a price"), retrofit,
        origin([PRINTED, "Table S3"], [PRINTED, "Table S2"], [PRINTED, "Copolymer IV"]))
    add(p, "pretreatment", "removes benzene and toluene before the membrane", "package", None, "not sized", 23.9, 311.15, "not printed", (m["pretreatment_USD"], NONE, "the paper's assumption, installed, not a price"), retrofit,
        origin([ASSUMED, "the paper prints no size"], [PRINTED, "Table S2"], [ASSUMED, "not printed"]))


# ---------------------------------------------------------------- the sizing method against the methanol paper

def method_check():
    s, m = LAB["methanol_paper_streams"]["streams"], PAPER["methanol"]
    rho = {k: (v.get("vapour") or v.get("liquid") or {}).get("rho") for k, v in s.items()}
    t = {k: v["T_K"] for k, v in s.items()}
    gas = {k: overall(a, b) for k, (a, b) in {"HE1": (rho["3"], "water"), "HE2": (rho["6"], rho["35"]), "HE3": (rho["9"], "water"), "HE4": (rho["14"], rho["19"]), "HE5": (rho["19"], "organic liquid"),
                                              "HE6": (rho["19"], "organic liquid"), "HE7": (rho["33"], "water")}.items()}
    gas["HE8"] = CONDENSER
    dts = {"HE1": lmtd(t["3"], t["4"], *CW), "HE2": lmtd(t["6"], t["7"], t["35"], t["36-REC"]), "HE3": lmtd(t["9"], t["10"], t["51W"], t["52W"]), "HE4": lmtd(t["19"], t["20"], t["13"], t["14"]),
           "HE5": lmtd(t["20"], t["21"], t["28"], t["29"]), "HE6": lmtd(t["21"], t["22"], t["26"], t["27"]), "HE7": lmtd(t["22"], t["23"], *CW), "HE8": lmtd(t["61W"], t["50W"], *CW)}
    areas = []
    for k, v in m["exchangers"].items():
        a = 1000 * v["duty_MW"] * 1000 / gas[k] / dts[k]
        areas.append({"item": k, "paper_U": v["U"], "our_U": gas[k], "paper_dT_K": 1e6 * v["duty_MW"] / v["U"] / v["area_m2"], "our_dT_K": dts[k], "paper_m2": v["area_m2"], "our_m2": a, "ratio": a / v["area_m2"]})
    drums = []
    for k, (vap, liq) in {"FLASH1": ("5", "40"), "FLASH2": ("8", "42"), "FLASH3": ("33", "24"), "FLASH4": ("37", "28")}.items():
        d, h, v = drum(s[liq]["kg_h"], rho[liq], s[vap]["kg_h"], rho[vap])
        z = m["drums"][k]
        drums.append({"item": k, "paper_D_m": z["D_m"], "our_D_m": d, "paper_H_m": z["H_m"], "our_H_m": h, "paper_m3": z["volume_m3"], "our_m3": v, "ratio": v / z["volume_m3"]})
    c = LAB["plants"]["methanol"]["columns"]["COLUMN"]
    one = m["column"]["D_m"] * math.sqrt(m["column"]["number"])
    return {"exchangers": areas, "drums": drums, "column": {"paper_D_m_as_one": one, "our_D_m": c["D_m"], "area_ratio": (c["D_m"] / one) ** 2, "note": "the paper sizes packing, we size sieve trays"},
            "steel_of_FLASH3": steel_of_flash3()}


def steel_of_flash3():
    """Weight of the 165 m3 drum at 69 bar by the wall formula of COST_METHOD.md, section 9, and what its plate alone costs: a floor under any price."""
    z = PAPER["methanol"]["drums"]["FLASH3"]
    kg = pt.vessel(d=z["D_m"], length=z["H_m"] - z["D_m"] / 2, bar=z["bar"])["kg"]
    return {"kg": kg, "plate_USD_2025": kg * hx.per_kg("720851")}


# ---------------------------------------------------------------- shares

PLANTS = ["methanol", "ethyl acetate", "butyl acetate", "ethylene glycol", "benzene (HDA)"]
BUCKET = {TESTED: "tested", PROVISIONAL: "provisional"}


def paper_groups():
    """Printed cost of each group in the paper's own money. Methanol: printed for each item, added up. Ethylene glycol: for the comparison only."""
    printed, sums = PAPER["methanol"]["cost_MEUR_2020"], {}
    for i in ITEMS:
        if i["plant"] == "methanol" and i["item"] in printed:
            i["paper_MEUR_2020"] = printed[i["item"]]
            sums[i["group"]] = sums.get(i["group"], 0) + printed[i["item"]]
    if abs(sum(sums.values()) - sum(printed.values())) > 1e-9:
        raise ValueError("a printed cost has no item")
    return {"methanol": sums, "ethylene glycol": {k: v / 1e6 for k, v in PAPER["ethylene glycol"]["cost_USD_installed"].items()}}


def shares():
    groups = paper_groups()
    for i in ITEMS:
        i["share_by_our_numbers"] = i["price_USD_2025"] / sum(j["price_USD_2025"] for j in ITEMS if j["plant"] == i["plant"])
        costs = groups["methanol"]
        if i["plant"] != "methanol":             # ethylene glycol too: its paper's reactor cost does not fit the printed size (decision 2026-12-25-11, point 3)
            i["share"] = i["share_by_our_numbers"]
        else:
            i["share"] = i.get("paper_MEUR_2020", 0.0) / sum(costs.values())     # nothing printed: motors, reflux drum and pump
    out = {}
    for p in PLANTS:
        mine = [i for i in ITEMS if i["plant"] == p]
        row = {"items": len(mine), "units": sum(i["number"] + i["spare"] for i in mine), "valves_not_listed": PAPER[p]["valves"], "our_total_USD_2025": sum(i["price_USD_2025"] for i in mine)}
        for key in ("share", "share_by_our_numbers"):
            row[key] = {b: sum(i[key] for i in mine if BUCKET.get(i["state"], "without a price") == b) for b in ("tested", "provisional", "without a price")}
        row["items_by_state"] = {b: sum(BUCKET.get(i["state"], "without a price") == b for i in mine) for b in ("tested", "provisional", "without a price")}
        out[p] = row
    # In money: methanol at the paper's cost of 2020 moved to dollars of 2025, because our number for its reactors is far off; the others at our numbers
    printed = sum(1e6 * c * PAPER["methanol"]["USD_per_EUR_printed"] * pt.index_ratio(INDEX_OF[g], 2020) for g, c in groups["methanol"].items())
    weight = {p: printed if p == "methanol" else out[p]["our_total_USD_2025"] for p in PLANTS}
    total = sum(weight.values())
    out["all five"] = {"items": len(ITEMS), "plants_equal": {b: sum(out[p]["share"][b] for p in PLANTS) / 5 for b in ("tested", "provisional", "without a price")},
                       "by_money": {b: sum(out[p]["share"][b] * weight[p] for p in PLANTS) / total for b in ("tested", "provisional", "without a price")}}
    return out


GAPS = [  # name, which items, likely open source
    ("Large compressors for CO2, 10 to 11 MW", lambda i: i["kind"] == "compressor" and i["item"].startswith("CP") and "CO2" in i["item"], "carbon capture design studies of the US Department of Energy (vendor quotes); regulator filings on CO2 pipelines"),
    ("Large hydrogen compressors, 12 MW", lambda i: i["item"] == "CP-H2", "US national laboratory reports on hydrogen with vendor quotes"),
    ("Tubular reactors", lambda i: i["kind"] == "tubular reactor", "court or regulator filings on methanol and ammonia plants; theses with a maker's quote"),
    ("Other reactors, filled or lined", lambda i: i["kind"] == "reactor", "national laboratory reports with vendor quotes; public contracts for fixed-bed vessels"),
    ("Distillation columns with trays or packing", lambda i: i["kind"] in ("tray column", "packed column"), "public contracts of state refineries and chemical plants; national laboratory reports; theses"),
    ("Heat exchangers above 16 bar", lambda i: i["kind"] in ("heat exchanger", "condenser") and i["pressure_bar"] > 16, "public contracts of refineries, power plants and utilities; regulator filings on feedwater heaters"),
    ("Vacuum condensers and kettle reboilers", lambda i: i["kind"] in ("condenser", "reboiler") and i["pressure_bar"] <= 16 and i["size"] >= 6, "public contracts for power plant condensers; regulator filings"),
    ("Exchangers below 6 m2", lambda i: i["kind"] in ("heat exchanger", "condenser", "reboiler") and i["pressure_bar"] <= 16 and i["size"] < 6, "public contracts (not worth a search)"),
    ("Evaporators and steam ejectors", lambda i: i["kind"] in ("evaporator", "steam ejector"), "public contracts (sugar, desalination, waste water)"),
    ("Fired heaters and their blowers", lambda i: i["kind"] in ("fired heater", "blower"), "air permit filings with cost analyses; refinery contracts"),
    ("Process drums, 0.4 to 21 bar", lambda i: i["kind"] in ("drum", "extractor") and i["state"] not in (TESTED, PROVISIONAL) and i["pressure_bar"] <= 21, "public contracts for ASME vessels with a printed size and pressure"),
    ("High-pressure drums, 24 to 70 bar", lambda i: i["kind"] == "drum" and i["pressure_bar"] > 21, "public contracts of gas companies; national laboratory purchases"),
    ("Motors for compressors", lambda i: i["kind"] == "motor", "public contracts of water utilities (motors to 5 MW)"),
    ("Small recycle compressors", lambda i: i["kind"] == "compressor" and i["item"] in ("CP-REC", "recycle compressor"), "public contracts of gas utilities"),
    ("Gas membranes and pretreatment", lambda i: i["kind"] in ("membrane", "package"), "biogas upgrading contracts; national laboratory reports"),
    ("Pumps above 34 bar", lambda i: i["kind"] == "pump" and i["pressure_bar"] > 34, "public contracts for boiler feed pumps"),
]


def gaps():
    out, seen = [], set()
    for name, test, source in GAPS:
        mine = [i for i in ITEMS if i["state"] not in (TESTED, PROVISIONAL) and test(i)]
        for i in mine:
            if id(i) in seen:
                raise ValueError(f"two gaps hold {i['item']}")
            seen.add(id(i))
        plants = [p for p in PLANTS if any(i["plant"] == p for i in mine)]
        sizes = sorted((i["size"], i["unit"]) for i in mine if i["size"] is not None)
        bars = [i["pressure_bar"] for i in mine if i["pressure_bar"] is not None]
        out.append({"gap": name, "items": len(mine), "plants": plants, "sizes": {u: [min(x for x, y in sizes if y == u), max(x for x, y in sizes if y == u)] for u in sorted({y for _, y in sizes})},
                    "pressure_bar": [min(bars), max(bars)] if bars else None, "materials": sorted({i["material"] for i in mine}),
                    "share_in_each_plant": {p: sum(i["share"] for i in mine if i["plant"] == p) for p in plants},
                    "mean_share_of_five": sum(i["share"] for i in mine) / 5, "our_USD_2025": sum(i["price_USD_2025"] for i in mine), "look_in": source})
    left = [i["item"] for i in ITEMS if i["state"] not in (TESTED, PROVISIONAL) and id(i) not in seen]
    if left:
        raise ValueError(f"no gap holds {left}")
    return sorted(out, key=lambda g: -g["mean_share_of_five"])


def reach():
    """How far each plant gets when the gaps are closed one by one, the largest first."""
    out = {}
    for p in PLANTS:
        mine = [i for i in ITEMS if i["plant"] == p]
        done = sum(i["share"] for i in mine if i["state"] == TESTED)
        steps = [("tested today", done), ("provisional routes tested", done + sum(i["share"] for i in mine if i["state"] == PROVISIONAL))]
        parts = sorted(((sum(i["share"] for i in mine if i["state"] not in (TESTED, PROVISIONAL) and test(i)), name) for name, test, _ in GAPS), reverse=True)
        for share, name in parts:
            if steps[-1][1] >= 0.8 or share == 0:
                break
            steps.append((name, steps[-1][1] + share))
        out[p] = [{"step": a, "share_reached": b} for a, b in steps]
    return out


INDEX_OF = {"Reactor modules": "WPU1072", "Carbon dioxide compressor": "WPU114", "Hydrogen compressor": "WPU114", "Recycle compressor": "WPU114", "Reactor preheaters": "WPU1075",
            "Heat exchangers (except preheaters)": "WPU1075", "Furnace and blower": "WPU1075", "Distillation column": "WPU1072", "Turbine and generator": "WPU114", "Flash drums": "WPU1072", "Pump": "WPU114"}
INSTALL = {"Reactors": 3.1, "Columns": 3.0, "Heat Exchangers": 2.1, "Pumps": 3.1, "Vessels and Separators": 3.1, "Evaporators and ejectors": 2.1}   # COST_METHOD.md, section 11; evaporators as exchangers: our own choice


def beside_the_papers():
    out = {"methanol": [], "ethylene glycol": [], "benzene (HDA)": []}
    for g, cost in paper_groups()["methanol"].items():
        mine = [i for i in ITEMS if i["plant"] == "methanol" and i["group"] == g]
        usd = 1e6 * cost * PAPER["methanol"]["USD_per_EUR_printed"] * pt.index_ratio(INDEX_OF[g], 2020)
        ours = sum(i["price_USD_2025"] for i in mine)
        out["methanol"].append({"group": g, "paper_MEUR_2020": cost, "paper_USD_2025": usd, "ours_USD_2025": ours, "ratio": ours / usd if usd else None, "states": sorted({i["state"] for i in mine})})
        for i in mine:
            if "paper_MEUR_2020" in i:
                i["paper_USD_2025"] = 1e6 * i["paper_MEUR_2020"] * PAPER["methanol"]["USD_per_EUR_printed"] * pt.index_ratio(INDEX_OF[g], 2020)
                i["ours_over_paper"] = i["price_USD_2025"] / i["paper_USD_2025"]
    for g, cost in PAPER["ethylene glycol"]["cost_USD_installed"].items():
        ours = sum(i["price_USD_2025"] for i in ITEMS if i["plant"] == "ethylene glycol" and i["group"] == g)
        out["ethylene glycol"].append({"group": g, "paper_USD_installed": cost, "ours_USD_2025_purchased": ours, "ours_USD_2025_installed": ours * INSTALL[g], "ratio": ours * INSTALL[g] / cost if ours else None})
    h = PAPER["benzene (HDA)"]
    paper = h["incremental_capex_USD"] - h["membrane_m2"] * h["membrane_USD_m2"] - h["pretreatment_USD"]
    ours = next(i for i in ITEMS if i["item"] == "added compressor")["price_USD_2025"]
    out["benzene (HDA)"].append({"group": "added compressor, installed", "paper_USD_installed": paper, "ours_USD_2025_purchased": ours, "ours_USD_2025_installed": ours * 1.6, "ratio": ours * 1.6 / paper})
    return out


def uncertainty():
    """What an error in the size does to the price: the route's own price at a larger and a smaller size."""
    rows = []

    def row(kind, f, base, k, why):
        rows.append({"kind": kind, "size_error": k, "why": why, "price_low": f(base / k) / f(base), "price_high": f(base * k) / f(base)})
    row("exchanger, built up, 300 m2", lambda a: exchanger(a, 5.0)[0], 300.0, 2.0, "U and temperatures; on the methanol paper 0.7 to 4.9 times the printed area")
    row("drum, 50 m3", lambda v: pf.vessel(v, CS, 5.0), 50.0, 2.0, "hold-up time")
    row("tray column, diameter 3 m", lambda d: tray_column(d, 30.0, 40, SS)[0], 3.0, 1.15, "flooding chart, 80 % of flooding")
    row("tray column, number of trays 40", lambda n: tray_column(3.0, height(n), n, SS)[0], 40.0, 1.3, "tray efficiency 0.5 to 0.85")
    row("compressor, 1.1 MW", lambda kw: compressor(kw)[0], 1127.0, 1.15, "machine efficiency")
    row("pump, 50 m3/h", lambda q: pump(q, 4, 5, CS)[0], 50.0, 1.25, "pressure rise and margin")
    row("fired heater, 5.8 MW", lambda kw: tb.value("fired-heater", kw), 5807.0, 1.2, "duty")
    row("reactor (HDA), 27 m3", lambda v: pf.vessel(v, SS, 23.0), 27.0, 2.0, "residence time is assumed")
    return rows


def build():
    ITEMS.clear()
    for f in (methanol, ethyl_acetate, butyl_acetate, glycol, hda):
        f()
    summary = shares()
    return {"_about": "Equipment of five published plants: sizes, price routes and shares, by validation/python/five_plants.py. Money: US dollars of 2025, purchased. A number whose 'use' is 'for ranking only, not a price' must never be shown as a price. "
            "share: part of the plant's equipment cost, by the paper's own cost of each item for methanol, else by our numbers.",
            "lab_commit": LAB["lab_commit"], "method_check": method_check(), "summary": summary, "gaps": gaps(), "reach_80": reach(), "beside_the_papers": beside_the_papers(), "size_uncertainty": uncertainty(), "items": ITEMS}


def tables(o):
    def pc(x):
        return f"{100 * x:.0f} %"

    def num(x):
        return "–" if x is None else f"{x:,.0f}" if abs(x) >= 100 else f"{x:.1f}"
    print("| Plant | Items | Tested | Provisional | Without a price | Our total, M$ |\n|---|---|---|---|---|---|")
    for p in PLANTS:
        r = o["summary"][p]
        print(f"| {p} | {r['items']} | {pc(r['share']['tested'])} | {pc(r['share']['provisional'])} | {pc(r['share']['without a price'])} | {r['our_total_USD_2025'] / 1e6:.1f} |")
    for k in ("plants_equal", "by_money"):
        r = o["summary"]["all five"][k]
        print(f"| all five, {k} | {o['summary']['all five']['items']} | {pc(r['tested'])} | {pc(r['provisional'])} | {pc(r['without a price'])} | |")
    print("our numbers only:", {p: {k: pc(v) for k, v in o["summary"][p]["share_by_our_numbers"].items()} for p in PLANTS})
    for g in o["gaps"]:
        sizes = "; ".join(f"{num(a)} to {num(b)} {u}" for u, (a, b) in g["sizes"].items())
        print(f"| {g['gap']} | {sizes} | {g['pressure_bar']} | {', '.join(g['materials'])} | " + ", ".join(f"{p} {pc(v)}" for p, v in g["share_in_each_plant"].items()) + f" | {pc(g['mean_share_of_five'])} | {g['look_in']} |")
    for k in ("reach_80", "beside_the_papers", "size_uncertainty", "method_check"):
        print(k, json.dumps(pt.rounded(o[k]), indent=None)[:6000])
    for p in PLANTS:
        print(f"\n**{p}**\n\n| Item | Kind | Size | bar | °C | Material | Units | State | 2025 $, all units | Share |\n|---|---|---|---|---|---|---|---|---|---|")
        for i in (i for i in o["items"] if i["plant"] == p):
            print(f"| {i['item']} | {i['kind']} | {num(i['size'])} {i['unit']} | {num(i['pressure_bar'])} | {num(i['temperature_C'])} | {i['material']} | {i['number']}{'+' + str(i['spare']) if i['spare'] else ''} | {i['state']} | "
                  f"{'' if i['use'] == 'price' else '('}{num(i['price_USD_2025'])}{'' if i['use'] == 'price' else ')'} | {100 * i['share']:.1f} % |")


def main():
    o = pt.rounded(build())
    path = pt.COST / "five-plants-equipment.json"
    if "--tables" in sys.argv:
        tables(o)
    if "--write" in sys.argv:
        path.write_text(pt.dump(o) + "\n")
    elif json.loads(path.read_text()) != json.loads(json.dumps(o)):
        sys.exit("five-plants-equipment.json differs from the calculation: run five_plants.py --write")
    print(f"{len(ITEMS)} items")


if __name__ == "__main__":
    main()
