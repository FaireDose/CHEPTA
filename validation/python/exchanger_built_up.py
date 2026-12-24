"""The built-up price of a shell-and-tube exchanger: material at a small shop's price + shop hours x what the trade earns
per production hour (decision docs/decisions/2026-12-24-04-exchanger-built-up.md, where the method, the pass rule and the
prices kept aside were written before the first run).

Reads validation/data/cost/ (shop-work.json, trade-prices.json, prices.json, tender-prices.json), writes exchanger-built-up.json
there with --write. No factor is fitted to a price of an exchanger. Deterministic, standard library, about a second:
python3 validation/python/exchanger_built_up.py [--write]
Recomputed another way by validation/python/exchanger_built_up_check.py.

Sources: accounts of the trade, US Census 2022 (NAICS 332410) and State Statistics Service of Ukraine (activity 25.3); hours,
Foster Wheeler in Lockheed's report to the US Department of Energy, 1978 (OSTI 6944727), Tables H-3, H-10 and H-17; walls and weights,
price_test.py. Each value with its place: shop-work.json.
"""
import json
import math
import statistics as st
import sys

import price_test as c2

FROZEN = True  # set in a commit of its own, after which nothing below may change without a line in the decision file
ASIDE = {"ua17-hx-53p9", "ua18-hx-53p9", "ua19-hx-53p9", "ua21-hx-56p8", "ua25-hx-125", "ua21-hx-0p83", "ua23-hx-37", "ua24-hx-37", "ua25-hx-37",
         "ua26-hx-31", "ua23-hx-53p9", "ua25-hx-20p6b", "ua25-hx-28p5b", "ua22-hx-20p6", "ua25-hx-140", "ua21-hx-13p8", "ua21-hx-76p8"}
WORK = c2.load("shop-work.json")
FW, OPS = WORK["foster_wheeler"], WORK["foster_wheeler"]["operations"]
USD_PER_EUR = c2.INDEX["usd_per_eur"]["annual_mean"]
IN, FT = 0.0254, 0.3048
LOW, HIGH = -0.375, 1.5  # calculated over real, less one: a shown 100 means a real 40 to 160

# ---------------------------------------------------------------- what an hour and a kilogram cost

US = WORK["trade_us"]
RATE_2022 = US["value_added"] / US["production_hours"]
RATE_US = RATE_2022 * WORK["wages_us"]["USD_per_hour"]["2025"] / WORK["wages_us"]["USD_per_hour"]["2022"]
WORKERS = WORK["workers_us"]["production_workers_march"] / WORK["workers_us"]["employees"]
SERVICES = US["bought_services"] / US["value_added"]
MARGIN = 1 / (1 - WORK["merchant_margin"]["percent_of_sales"]["2022"] / 100)
BOLTS = WORK["materials_us"]["bolts_nuts_screws"] / WORK["materials_us"]["all_materials"]


def rate_ua(year):
    """UAH per production hour, the quantity the US rate is: value added per hour of all employees, made comparable."""
    y = WORK["trade_ua"]["years"].get(str(min(year, 2024)))
    wage = {k: st.fmean(v) for k, v in WORK["wages_ua"]["UAH_per_hour"].items()}
    return y["value_added"] * 1000 / y["hours_all_employees"] / WORKERS / (1 - SERVICES) * (wage[str(year)] / wage["2024"] if year > 2024 else 1)


def per_kg(code, year=2025):
    """USD per kg for a small order, in the money of the year (2026: the values of 2025, the last ones)."""
    y = str(min(year, 2025))
    return c2.TRADE[code][y]["EUR_per_kg"] * USD_PER_EUR[y] * MARGIN


# ---------------------------------------------------------------- hours

def hours_per_tube_total():
    """Slope of Foster Wheeler's labour against the number of tubes: all work a tube brings with it."""
    t = FW["labour_against_tubes"]
    mx, my = st.fmean(t["tubes"]), st.fmean(t["labour_USD"])
    return sum((x - mx) * (y - my) for x, y in zip(t["tubes"], t["labour_USD"])) / sum((x - mx) ** 2 for x in t["tubes"]) / 15


ROLL, WELD = OPS["roll_joint_USD"] / 15, OPS["weld_and_expand_joint_USD"] / 15
DRILL = OPS["drill_ream_steel_4_plates_1in_USD"] / OPS["drill_rate_USD_h"] / (4 * IN)  # h per m of hole
# there: double tube sheets, two joints welded and expanded, two rolled; four sheets of 1 in gun drilled as one stack
HANDLE = hours_per_tube_total() - 2 * WELD - 2 * ROLL - OPS["gun_drill_aluminium_USD"] / OPS["drill_rate_USD_h"]
SEAM = OPS["seam_steel_2in_submerged_arc_USD_per_ft"] / 15 / FT / (2 * IN) ** 2  # h per m of seam and m2 of wall


def body_lines():
    """Hours against weight, from real prices of ordinary US vessels: (price - plate) / shop rate."""
    out = {}
    out["carbon"] = [(p["size"], (p["price"] - p["size"] * per_kg("720852")) / RATE_US) for p in c2.ordinary_vessels()]
    out["stainless"] = []
    for p in next(f[3] for f in c2.FAMILIES if f[0] == "vessel, stainless, ordinary"):
        kg = c2.vessel(p["size"], rho=c2.STAINLESS, corrosion=0)["kg"]
        out["stainless"].append((kg, (p["price"] - kg * per_kg("721922")) / RATE_US))
    return out


BODY = body_lines()
FIT = {}
for _k, _pts in BODY.items():
    _x, _y = [math.log(a) for a, _ in _pts], [math.log(b) for _, b in _pts]
    _b = sum((x - st.fmean(_x)) * (y - st.fmean(_y)) for x, y in zip(_x, _y)) / sum((x - st.fmean(_x)) ** 2 for x in _x)
    FIT[_k] = (math.exp(st.fmean(_y) - _b * st.fmean(_x)), _b)


# ---------------------------------------------------------------- one exchanger

def build(area, bar=10.0, shell_bar=None, shell="carbon", tube="730640", d=None, length=c2.TUBE_LENGTH, od=c2.TUBE_OD, tw=c2.TUBE_WALL, tubes=None,
          shells=1, section=False, bundle_only=False, welded=False, rate=RATE_US, year=2025, to_usd=1.0):
    """Every part in USD, for `shells` equal units. rate: money per production hour; to_usd: that money for one dollar."""
    area = area / shells
    p, ps = bar / 10, (bar if shell_bar is None else shell_bar) / 10
    tw = max(tw, p * od / 2 / (c2.STRESS + 0.4 * p))
    n = tubes or area / (math.pi * od * length)
    length = area / (math.pi * od * n)
    d = d or math.sqrt(n * math.sqrt(3) / 2 * (c2.PITCH * od) ** 2 * 4 / math.pi) / 0.95
    rho, allowance = (c2.STEEL, c2.CORROSION) if shell == "carbon" else (c2.STAINLESS, 0)
    e = 0.85 if max(p, ps) <= 5 else 1.0
    ts, tc = (max(c2.wall(x, d, c2.STRESS, e) + allowance, c2.MIN_WALL) for x in (ps, p))
    sheet, dia = max(0.5 * d * math.sqrt(max(p, ps) / c2.STRESS), 0.025), 1.2 * d
    disc, k = math.pi / 4 * dia ** 2, math.acos(0.5)
    cut = d * d * (math.pi / 4 * (1 - k / math.pi) + 0.125 * math.sin(k))  # Caputo 2016, Eq. 25, a quarter cut away
    share, baffles = cut / (math.pi / 4 * d * d), math.floor(length / (0.6 * d))
    rho_t = {"741121": 8530.0, "730431": c2.STEEL}.get(tube, c2.STAINLESS)
    kg = {"tubes": n * math.pi * (od - tw) * tw * length * rho_t,
          "shell": 0 if bundle_only else math.pi * (d + ts) * ts * length * rho * c2.NOZZLES,
          "channels": 0 if section else 2 * math.pi * (d + tc) * tc * d * rho * c2.NOZZLES,
          "covers": 0 if section else 2 * disc * sheet * rho, "flanges": (2 if section else 6) * (disc - math.pi / 4 * d * d) * sheet * rho,
          "tube sheets": 2 * disc * sheet * rho_t if tube != "741121" else 2 * disc * sheet * rho, "baffles": baffles * cut * 0.010 * rho}
    square = 4 / math.pi
    thin, thick, ring = ("720852", "720851", "730791") if shell == "carbon" else ("721922", "721921", "730721")
    clad = thick if tube in ("741121", "730431") or shell != "carbon" else "721921"

    def plate(wall):
        return per_kg(thin if wall <= 0.010 else thick, year)
    cost = {"tubes": kg["tubes"] * per_kg(tube, year), "shell": kg["shell"] * plate(ts), "channels": kg["channels"] * plate(tc), "covers": kg["covers"] * square * plate(sheet),
            "flanges": kg["flanges"] * per_kg(ring, year), "tube sheets": kg["tube sheets"] * square * per_kg(clad, year), "baffles": kg["baffles"] * square * plate(0.010)}
    body = sum(v for a, v in kg.items() if a != "tubes")
    bolts = sum(cost.values()) * BOLTS / (1 - BOLTS)
    a, b = FIT[shell]
    joint = WELD if welded else ROLL
    seam = 0.0
    for t, run in ((ts, 0 if bundle_only else length + math.pi * d * (math.ceil(length / 3) + 1)), (tc, 0 if section else 2 * (d + 2 * math.pi * d))):
        seam += run * SEAM * t * t if t > 0.025 else 0
    hours = {"drilling": n * (2 * sheet + baffles * share * 0.010) * DRILL, "tube joints": 2 * n * joint, "cutting, inserting, handling, testing the tubes": n * HANDLE,
             "body, with nozzles, inspection, test and papers": a * body ** b, "seams of thick walls": seam}
    work = {k2: h * rate / to_usd for k2, h in hours.items()}
    parts = {"tube material": cost["tubes"], "body material": sum(cost.values()) - cost["tubes"], "bolts": bolts, **work}
    return {"price": shells * sum(parts.values()), "parts": {k2: shells * v for k2, v in parts.items()}, "hours": {k2: shells * v for k2, v in hours.items()},
            "tubes": n, "length": length, "shell_d": d, "tube_kg": kg["tubes"], "body_kg": body, "kg": kg, "sheet_mm": 1000 * sheet,
            "body_in_range": min(x for x, _ in BODY[shell]) / 2 <= body <= 2 * max(x for x, _ in BODY[shell])}


# ---------------------------------------------------------------- the prices

BRASS, STEEL_TUBE = {"tube": "741121", "od": 0.016, "tw": 0.001, "length": 3.0}, {"tube": "730431", "length": 3.0}
B19 = {**BRASS, "od": 0.019}
UA_DESIGN = {  # what the tender prints; what it does not print follows the rule of the decision file
    "ua17-hx-53p9": {**BRASS, "d": 0.63}, "ua18-hx-53p9": {**BRASS, "d": 0.63}, "ua19-hx-53p9": {**BRASS, "d": 0.63}, "ua23-hx-53p9": {**BRASS, "d": 0.63},
    "ua25-hx-53p9": {**BRASS, "d": 0.63}, "ua25-hx-41": {**BRASS, "d": 0.53}, "ua26-hx-53p9": {**B19, "d": 0.63}, "ua26-hx-49": {**B19, "d": 0.63},
    "ua20-hx-32": BRASS, "ua21-hx-76p8": {"length": 3.0}, "ua20-hx-125": {**B19, "d": 1.02, "tubes": 640, "bar": 14.71}, "ua25-hx-125": {**B19, "d": 1.02, "tubes": 640, "bar": 14.71},
    "ua24-hx-200": {**B19, "tubes": 1020, "bar": 14.71}, "ua25-hx-140": {**STEEL_TUBE, "d": 0.80, "bar": 14.9}, "ua21-hx-22p5": {**STEEL_TUBE, "d": 0.325, "od": 0.020, "length": 4.0, "bar": 16.0},
    "ua20-hx-12": BRASS, "ua21-hx-6": BRASS, "ua21-hx-13p8": {**BRASS, "d": 0.219, "tubes": 61, "section": True}, "ua18-hx-96": {**STEEL_TUBE, "d": 0.60, "od": 0.025, "length": 6.0, "bar": 25.0},
    "ua18-hx-92": {**STEEL_TUBE, "d": 0.90}, "ua23-hx-37": {**BRASS, "tubes": 510}, "ua24-hx-37": {**BRASS, "tubes": 510}, "ua25-hx-37": {**BRASS, "tubes": 510},
    "ua26-hx-31": {**BRASS, "tubes": 370, "bundle_only": True}, "ua21-hx-56p8": {**BRASS, "d": 0.325, "length": 4.0, "section": True, "shells": 2}, "ua21-hx-0p83": STEEL_TUBE,
    **{k: {**BRASS, "d": 0.325, "tubes": 151, "section": True} for k in ("ua25-hx-28p5", "ua26-hx-28p5", "ua25-hx-28p5b")},
    **{k: {**BRASS, "d": 0.273, "tubes": 107, "section": True} for k in ("ua25-hx-20p6", "ua26-hx-20p6", "ua25-hx-20p6b", "ua22-hx-20p6")}}


def row(name, q, real, **more):
    return {"id": name, "real": real, "built_up": q["price"], "error": q["price"] / real - 1, "inside": LOW <= q["price"] / real - 1 <= HIGH, **more,
            "parts": q["parts"], "hours": q["hours"], "tubes": q["tubes"], "shell_d": q["shell_d"], "tube_kg": q["tube_kg"], "body_kg": q["body_kg"], "body_in_range": q["body_in_range"]}


def us_rows():
    out, old = [], {r["id"]: r for r in c2.exchangers()["rows"]}
    for name, o in old.items():
        r = c2.PRICES[name]
        hp = o["service"] != "ordinary"
        d, length = c2.SHELLS.get(name, (None, c2.TUBE_LENGTH))
        q = build(r["size_SI"]["value"], bar=c2.HP_BAR if hp else 10.0, shell_bar=10.0 if hp and "hot-oil" in r["type"] else None, shell="carbon" if "carbon steel shell" in r["material"] else "stainless",
                  tube="730441" if hp else "730640", d=d, length=length, shells=o["shells"], welded=hp)
        out.append(row(name, q, o["printed"], group="US, near 3,000 psig" if hp else "US, ordinary", shells_known=o["shells_known"], old_price=o["built_up"], old_error=o["error"]))
    return out


def ua_rows():
    out = []
    for r in c2.load("tender-prices.json")["prices"]:
        if r["id"] not in UA_DESIGN or (r["id"] in ASIDE and not FROZEN):
            continue
        t = r["tender"]
        q = build(r["size_SI"]["value"], rate=rate_ua(r["year"]), year=r["year"], to_usd=t["rate_to_USD"], **UA_DESIGN[r["id"]])
        out.append(row(r["id"], q, t["price_each_USD"], group="Ukraine", aside=r["id"] in ASIDE, buyer=t["buyer_code"], year=r["year"], printed_kg=r.get("weight_kg")))
    return out


def tally(rows):
    if not rows:
        return {"n": 0}
    e = [r["error"] for r in rows]
    return {"n": len(e), "inside_60": sum(r["inside"] for r in rows), "share_inside_60": sum(r["inside"] for r in rows) / len(e), "within_30": sum(abs(x) <= 0.3 for x in e),
            "median_abs_error": st.median(map(abs, e)), "median_error": st.median(e), "worst": [min(e), max(e)]}


# ---------------------------------------------------------------- reports added after the freeze: they change no price above

def steps():
    """From the old built-up price to the new one, part by part, for the 13 US prices."""
    old = {r["id"]: r for r in c2.exchangers()["rows"]}
    out = []
    for r in us_rows():
        o, n = old[r["id"]]["parts"], r["parts"]
        shells = old[r["id"]]["shells"]
        o = {k: v for k, v in o.items()} if abs(sum(o.values()) - old[r["id"]]["built_up"]) < 1 else {k: v * shells for k, v in o.items()}
        work = n["drilling"] + n["tube joints"]
        out.append({"id": r["id"], "old": sum(o.values()), "material": n["tube material"] + n["body material"] + n["bolts"] - o["tube material"] - o["body material"],
                    "drilling and joints": work - o["drilling and tube fixing"], "tube handling and testing": n["cutting, inserting, handling, testing the tubes"],
                    "body work": n["body, with nozzles, inspection, test and papers"] - o["making the body"], "thick seams": n["seams of thick walls"], "new": r["built_up"], "real": r["real"]})
    return out


def sensitivity():
    """The same tests with one input changed. For information: the frozen method keeps its inputs."""
    g = globals()
    keep = {k: g[k] for k in ("MARGIN", "HANDLE", "ROLL", "DRILL", "BODY", "FIT", "SERVICES", "WORKERS", "rate_ua", "UA_DESIGN", "RATE_US")}

    def run(**new):
        g.update(new)
        try:
            us, ua = us_rows(), ua_rows()
        finally:
            g.update(keep)
        t = {"US, ordinary": tally([r for r in us if r["group"] == "US, ordinary" and r["shells_known"]]), "Ukraine, all": tally(ua), "Ukraine, kept aside": tally([r for r in ua if r["aside"]])}
        return {k: {a: v[a] for a in ("n", "inside_60", "median_abs_error", "median_error")} for k, v in t.items()}
    lengths = {f"tubes {x} m long where not printed": {"UA_DESIGN": {k: ({**v, "length": x} if v.get("length") == 3.0 else v) for k, v in UA_DESIGN.items()}} for x in (2.0, 4.0)}
    fx = {r["year"]: r["tender"]["rate_to_USD"] for r in c2.load("tender-prices.json")["prices"] if r["id"] in UA_DESIGN}
    cases = {"as frozen": {}, "no merchant's margin": {"MARGIN": 1.0}, "Roma Tre's times for tube work, no handling": {"HANDLE": 0.0, "ROLL": 15 / 3600, "DRILL": 1 / 0.3 / 60},
             "tube handling halved": {"HANDLE": HANDLE / 2}, "body hours -30 %": {"FIT": {k: (a * 0.7, b) for k, (a, b) in FIT.items()}}, "body hours +30 %": {"FIT": {k: (a * 1.3, b) for k, (a, b) in FIT.items()}},
             "Ukrainian rate without the two US shares": {"WORKERS": 1.0, "SERVICES": 0.0}, "US shop rate in Ukraine too": {"rate_ua": lambda y: RATE_US * fx[y]}, **lengths}
    return {k: run(**v) for k, v in cases.items()}


def direct(rows):
    """The direct route of price_test.py on the same Ukrainian prices, the whole buyer left out (contract prices moved to 2025 dollars)."""
    size, base = {}, {r["id"]: r for r in rows}
    points = []
    for r in c2.load("tender-prices.json")["prices"]:
        if r["id"] in base:
            size[r["id"]] = r["size_SI"]["value"]
            points.append({"id": r["id"], "size": size[r["id"]], "price": r["tender"]["price_each_USD"] * c2.index_ratio("WPU1075", min(r["year"], 2025)), "epa": False, "group": r["tender"]["buyer_code"]})
    out = [c2.judge(p, [q for q in points if q["group"] != p["group"]], c2.HARRIS["exchanger"]) for p in points]
    done = [{"id": r["id"], "error": r["error"], "inside": LOW <= r["error"] <= HIGH, "aside": base[r["id"]]["aside"]} for r in out if r["error"] is not None]
    return {"rows": done, "refused": [r["id"] for r in out if r["error"] is None], "all": tally(done), "kept aside": tally([r for r in done if r["aside"]]),
            "built up, the same prices": tally([base[r["id"]] for r in done]), "built up, the same prices, kept aside": tally([base[r["id"]] for r in done if r["aside"]])}


def modules():
    """The two 160 bar modules: the bare exchanger inside them, carbon steel prices for the alloy steel. Shown, not judged."""
    out = []
    for r in c2.load("tender-prices.json")["prices"]:
        if r["id"] in ("ua25-hx-50hp", "ua26-hx-50hp"):
            q = build(50, bar=160, shell_bar=63, tube="730431", welded=True, rate=rate_ua(r["year"]), year=r["year"], to_usd=r["tender"]["rate_to_USD"])
            out.append({"id": r["id"], "real_module": r["tender"]["price_each_USD"], "built_up_bare_exchanger": q["price"]})
    return out


def groups(us, ua):
    sect = {k for k, v in UA_DESIGN.items() if v.get("section")}
    old = [r for r in us if r["shells_known"]]
    pick = {"Ukraine: complete units": [r for r in ua if r["id"] not in sect], "Ukraine: heater sections": [r for r in ua if r["id"] in sect],
            "carbon steel body, brass or steel tubes": [r for r in ua if r["id"] != "ua21-hx-76p8"],
            "carbon steel body, stainless tubes": [r for r in us + ua if r["id"] in ("wooley99-h-504", "wooley99-h-505", "ua21-hx-76p8")],
            "all stainless, ordinary": [r for r in old if r["group"] == "US, ordinary" and "wooley99-h" not in r["id"]],
            "US and Ukraine, below 21 bar": [r for r in us + ua if r["group"] != "US, near 3,000 psig" and r["id"] != "ua18-hx-96" and r.get("shells_known", True)],
            "21 to 25 bar": [r for r in ua if r["id"] == "ua18-hx-96"], "US, shells unclear": [r for r in us if not r["shells_known"]],
            "one price per buyer and size": list({(r["buyer"], round(r["tubes"], 1)): r for r in ua}.values())}
    return {k: tally(v) for k, v in pick.items()}


def main():
    us, ua = us_rows(), ua_rows()
    out = {"_about": "The built-up exchanger price against real prices (decision docs/decisions/2026-12-24-04-exchanger-built-up.md). Written by validation/python/exchanger_built_up.py --write. error: calculated over real, less one. US prices in dollars of 2025, Ukrainian ones in dollars of the day of the contract.",
           "inputs": {"shop_rate_US_2022": RATE_2022, "shop_rate_US_2025": RATE_US, "shop_rate_UA_USD": {str(y): rate_ua(y) for y in range(2017, 2027)}, "production_workers_share": WORKERS, "bought_services_share": SERVICES,
                      "merchant_factor": MARGIN, "bolts_share": BOLTS, "hours_per_tube_total": hours_per_tube_total(), "roll_h": ROLL, "weld_expand_h": WELD, "drill_h_per_m": DRILL, "handling_h": HANDLE, "seam_h_per_m_m2": SEAM,
                      "body_hours": {k: {"a": v[0], "exponent": v[1], "vessels": len(BODY[k])} for k, v in FIT.items()}},
           "frozen": FROZEN, "tests": {"US, ordinary": tally([r for r in us if r["group"] == "US, ordinary" and r["shells_known"]]), "US, near 3,000 psig": tally([r for r in us if "3,000" in r["group"]]),
                                       "Ukraine, open": tally([r for r in ua if not r["aside"]]), "Ukraine, kept aside": tally([r for r in ua if r["aside"]]), "Ukraine, all": tally(ua)}, "rows": us + ua}
    out["inputs"]["shop_rate_UA_USD"] = {}
    for r in c2.load("tender-prices.json")["prices"]:
        if r["id"] in UA_DESIGN and (FROZEN or r["id"] not in ASIDE):
            out["inputs"]["shop_rate_UA_USD"].setdefault(str(r["year"]), rate_ua(r["year"]) / r["tender"]["rate_to_USD"])
    out["groups"], out["steps"], out["sensitivity"], out["direct_route"], out["modules_160_bar"] = groups(us, ua), steps(), sensitivity(), direct(ua), modules()
    ex = build(200, bar=10, shell="carbon")
    out["example_200_m2"] = {k: ex[k] for k in ("price", "parts", "hours", "tubes", "shell_d", "kg", "tube_kg", "body_kg", "sheet_mm")}
    if "--write" in sys.argv:
        (c2.COST / "exchanger-built-up.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    print(json.dumps(out["inputs"], indent=1))
    for r in us + ua:
        print(f"{r['id']:20s} real {r['real']:10,.0f}  built up {r['built_up']:10,.0f}  {r['error']:+6.0%} {'in ' if r['inside'] else 'OUT'} body {r['body_kg']:7,.0f} kg tubes {r['tube_kg']:6,.0f} kg {r['tubes']:5.0f} {'' if r['body_in_range'] else 'body out of range'}"
              + (f" printed {r['printed_kg']}" if r.get("printed_kg") else "") + (f" old {r['old_error']:+.0%}" if "old_error" in r else ""))
    for k, v in {**out["tests"], **out["groups"]}.items():
        print(k, {a: (round(b, 3) if isinstance(b, float) else b) for a, b in v.items()})
    for r in out["steps"]:
        print("  ".join(f"{k} {v:,.0f}" if k != "id" else v for k, v in r.items()))
    for k, v in out["sensitivity"].items():
        print(k, {a: (b["inside_60"], b["n"], round(b["median_abs_error"], 2), round(b["median_error"], 2)) for a, b in v.items()})
    print("modules:", out["modules_160_bar"], "example:", json.dumps(out["example_200_m2"]))
    print("direct route, whole buyer out:", {k: (v["inside_60"], v["n"], round(v["median_abs_error"], 3), v["within_30"]) for k, v in out["direct_route"].items() if k not in ("rows", "refused")}, out["direct_route"]["refused"])


if __name__ == "__main__":
    main()
