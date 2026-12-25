"""Price formulas printed in open papers (kind G) against the real prices of validation/data/cost/.

Rule, chosen formulas and settings: docs/decisions/2026-12-25-01-published-formulas.md, part 1, committed before the first run (59fe3539).
Formulas and their sources: validation/data/cost/published-formulas.json. Nothing is fitted. Writes published-formula-test.json with --write.
Deterministic, standard library only, about a second: python3 validation/python/published_formulas.py [--write]
Recomputed another way by validation/python/published_formulas_check.py.
"""
import json
import math
import re
import statistics as st
import sys

import price_test as pt

FROZEN = True  # False: only the five prices whose result was known before. Set in a commit of its own, before the first run on the others
KNOWN = {"wooley99-d-501", "wooley99-d-502", "wooley99-e-502", "harris13-a-e-303", "harris13-b-e-306"}
BOOK = pt.load("published-formulas.json")
F = {f["id"]: f for f in BOOK["formulas"]}
TENDERS = {r["id"]: r for r in pt.load("tender-prices.json")["prices"]}
MS = BOOK["families"]["guthrie"]["index_printed"]
FT, M2_FT2, HP = 0.3048, 0.3048 ** 2, 0.745699872
EFFICIENCY = 0.75
LOW, HIGH = -0.375, 1.5
CS, SS, MIXED, BRASS = "carbon steel", "stainless steel", "carbon steel shell, stainless tubes", "carbon steel shell, copper alloy tubes"


# ---------------------------------------------------------------- the formulas, in 2025 dollars, purchased

def log_form(f, size):
    x = math.log10(size)
    return 10 ** (f["K"][0] + f["K"][1] * x + f["K"][2] * x * x)


def to_2025(cost, series, year):
    return cost * pt.index_ratio(series, year)


def vessel_fp(barg, d):
    p = barg + 1
    return max(1.0, (p * d / (2 * (850 - 0.6 * p)) + 0.00315) / 0.0063)


def exchanger_fp(barg):
    if barg < 5:
        return 1.0
    x = math.log10(barg)
    return 10 ** (0.03881 - 0.11272 * x + 0.08183 * x * x)


def pump_fp(barg):
    if barg <= 10:
        return 1.0
    x = math.log10(barg)
    return 10 ** (-0.3935 + 0.3957 * x - 0.00226 * x * x)


def vessel(m3, material=CS, barg=0.0, d=None):
    d = d or (m3 / (3 * math.pi / 4 + math.pi / 12)) ** (1 / 3)
    return to_2025(log_form(F["vessel"], m3) * F["vessel"]["material_factor"][material] * vessel_fp(barg, d), "WPU1072", 2001)


def exchanger(m2, material=CS, barg=0.0, floating=False):
    f = F["exchanger-floating" if floating else "exchanger-fixed"]
    return to_2025(log_form(f, m2) * F["exchanger-fixed"]["material_factor"][material] * exchanger_fp(barg), "WPU1075", 2001)


def guthrie(f, series, *sizes):
    c = f["a"] * sizes[0] ** f["b"] * (sizes[1] ** f["c"] if len(sizes) > 1 else 1)
    return to_2025(c * MS["value"] / MS["divided_by"], series, MS["of_year"])


def exchanger_guthrie(m2, material=CS):
    f = F["exchanger-guthrie"]
    fc = {**f["material_factor"], **f["not_in_a_licensed_paper"]}[material]
    return guthrie(f, "WPU1075", m2 / M2_FT2) * fc


def compressor(kw):
    return to_2025(log_form(F["compressor"], kw), "WPU114", 2001)


def compressor_guthrie(shaft_kw):
    return guthrie(F["compressor-guthrie"], "WPU114", shaft_kw / HP)


def pump(kw, material=CS, barg=0.0):
    return to_2025(log_form(F["pump"], kw) * F["pump"]["material_factor"][material] * pump_fp(barg), "WPU114", 2001)


def tank(m3):
    return to_2025(log_form(F["tank"], m3), "WPU1072", 2001)


def tray_column(sections, shell_material=SS, tray_material=SS, extra_trays=0.0):
    """Sections of (diameter m, height m, trays, extra factor for spacing). Shell and trays by the second family."""
    s, t = F["column-shell-guthrie"], F["trays-guthrie"]
    shell = sum(guthrie(s, "WPU1072", d / FT, h / FT) for d, h, *_ in sections) * s["material_factor"][shell_material]
    trays = sum(guthrie(t, "WPU1072", d / FT, h / FT) * (1 + t["sum_of_factors"][tray_material] + extra_trays + spacing) for d, h, _, spacing in sections)
    return shell, trays


def tray_column_module(sections, shell_material=SS, tray_material=SS, barg=0.0):
    f = F["trays-module"]
    fm = 1 if tray_material == CS else f["not_in_a_licensed_paper"]["stainless steel"]
    shell = sum(vessel(math.pi / 4 * d * d * h, shell_material, barg, d) for d, h, *_ in sections)
    return shell, sum(n * to_2025(log_form(f, math.pi / 4 * d * d), "WPU1072", 2001) * fm for d, _, n, _ in sections)


# ---------------------------------------------------------------- the real prices

def bar_of(r, service=False):
    p = r["design_pressure"]
    if isinstance(p, dict):
        return p["bar"]
    return r["service_pressure"]["bar"] if service and "service_pressure" in r else None


def tender_money(r):
    return r["tender"]["price_each_USD"] * pt.index_ratio(r["index"], min(r["year"], 2025))


def limits(f, size, barg=0.0):
    lo, hi = F[f]["range"]
    out = []
    if (lo and size < lo) or (hi and size > hi):
        out.append("size")
    p = F[f].get("pressure_limits_barg")
    if isinstance(p, list) and barg > p[1]:
        out.append("pressure")
    return out


ENDS = (76 - 32 * 2) * FT
COLUMNS = {  # diameter, height, trays, extra factor of an 18 in spacing (not in a licensed paper): the sections of price_test.tray_columns
    "wooley99-d-501": [(13.5 * FT, 32 * 2 * FT + ENDS, 32, 0)],
    "wooley99-d-502": [(11.5 * FT, 44 * 1.5 * FT + ENDS / 2, 44, 0.4), (4 * FT, 16 * 1.5 * FT + ENDS / 2, 16, 0.4)],
    "humbird11-d-501": [(14 * FT, 76 * FT, 32, 0)],
    "ua23-tc-d1000": [(1.0, 35 * 0.5 + ENDS, 35, 0)]}
SHELLS = {"wooley99-h-501": 3, "wooley99-h-517": 2}
RECEIVERS = {"humbird11-t-533", "humbird11-t-534", "humbird11-t-904"}
FLOATING_ROOF = {"humbird11-t-701", "humbird11-t-710"}


def family(name):
    return [p["id"] for p in next(f[3] for f in pt.FAMILIES if f[0] == name)]


def row(name, group, price, value, out=(), **extra):
    return {"id": name, "group": group, "source": extra.pop("source"), "real": price, "formula": value, "error": value / price - 1,
            "outside_limits": list(out), "known_before": name in KNOWN, **extra}


def columns(name, group, real, source, shell=SS, trays=SS, bar=0.0):
    sec = COLUMNS[name]
    bare = [(d, h, n, 0) for d, h, n, _ in sec]
    a, b = tray_column(bare, shell, trays)
    va, vb = tray_column(sec, shell, trays, extra_trays=0.4)
    ma, mb = tray_column_module(bare, shell, trays, bar)
    return row(name, group, real, a + b, source=source, shell=a, trays=b, with_valve_trays_and_spacing=(va + vb) / real - 1,
               other={"formula": "vessel + trays-module", "error": (ma + mb) / real - 1})


def us_rows():
    P, rows = pt.PRICES, []
    want = lambda name: FROZEN or name in KNOWN
    src = lambda name: pt.GROUP[P[name]["source"]]
    for name in ("wooley99-d-501", "wooley99-d-502", "humbird11-d-501"):
        if want(name):
            rows.append(columns(name, "tray columns, stainless" if name != "humbird11-d-501" else "package of two tray columns", pt.money(P[name]), src(name)))
    for name in family("vessel, carbon steel, ordinary") + family("vessel, stainless, ordinary"):
        if want(name):
            r = P[name]
            v, mat, p = r["size_SI"]["value"], SS if pt.stainless(r) else CS, bar_of(r)
            d = 72 * 0.0254 if name == "humbird11-t-904" else None
            g = "air receivers" if name in RECEIVERS else f"pressure vessels, {mat}"
            rows.append(row(name, g, pt.money(r), vessel(v, mat, 10.0 if p is None else p, d), limits("vessel", v), source=src(name),
                            other={"formula": "vessel, 1 bar where no pressure is printed", "error": vessel(v, mat, 1.0 if p is None else p, d) / pt.money(r) - 1}))
    for name in family("packed column shell, stainless"):
        if want(name):
            v = P[name]["size_SI"]["value"]
            rows.append(row(name, "column shells for packing, stainless", pt.money(P[name]), vessel(v, SS), limits("vessel", v), source=src(name)))
    drum = P["harris13-a-v-302a"]
    if want(drum["id"]):
        v, p = drum["size_SI"]["value"], bar_of(drum)
        rows.append(row(drum["id"], "vessels above 200 bar", pt.money(drum), vessel(v, SS, p), limits("vessel", v), source=src(drum["id"]),
                        other={"formula": "vessel in carbon steel", "error": vessel(v, CS, p) / pt.money(drum) - 1}))
    for name, inch, wall in (("nexant08-vessel-16in", 16, 1.648), ("nexant08-vessel-20in", 20, None)):
        if want(name):
            r = P[name]
            p = bar_of(r)
            d = (inch - 2 * (wall or 1.3)) * 0.0254  # 1.3 in: the 33 mm of decision 2026-12-24-02
            v = math.pi / 4 * d * d * r["size"]["value"] * FT
            rows.append(row(name, "vessels above 200 bar", pt.money(r), vessel(v, CS, p, d), limits("vessel", v), source=src(name)))
    ordinary, high = family("shell-and-tube exchanger, ordinary"), family("shell-and-tube exchanger, near 3,000 psig")
    for name in ordinary + sorted(SHELLS) + high:
        if want(name):
            r, n = P[name], SHELLS.get(name, 1)
            a, p = r["size_SI"]["value"] / n, (bar_of(r, service=name in high) or 0.0)
            mat = MIXED if "carbon steel shell" in r["material"] else SS
            g = "exchangers near 3,000 psig" if name in high else "exchangers, number of shells unclear" if n > 1 else "exchangers, ordinary"
            f = "exchanger-floating" if "floating" in r["type"] else "exchanger-fixed"
            rows.append(row(name, g, pt.money(r), n * exchanger(a, mat, p, f.endswith("floating")), limits(f, a, p), source=src(name), size=a, material=mat,
                            other={"formula": "exchanger-guthrie", "error": n * exchanger_guthrie(a, mat) / pt.money(r) - 1}))
    for name in family("compressor, air or CO2 (size: shaft power)"):
        if want(name):
            kw = P[name]["size_SI"]["value"]
            rows.append(row(name, "compressors, air or CO2", pt.money(P[name]), compressor(kw * EFFICIENCY), limits("compressor", kw * EFFICIENCY), source=src(name), size=kw,
                            other={"formula": "compressor-guthrie", "error": compressor_guthrie(kw) / pt.money(P[name]) - 1}))
    for fam, g in (("centrifugal pump, carbon steel or water pump", "pumps, carbon steel or water"), ("centrifugal pump, stainless", "pumps, stainless"),
                   ("feed pump, 7 to 34 bar (size: hydraulic power)", "feed pumps, 7 to 34 bar"), ("pump above 200 bar", "pumps above 200 bar")):
        for name in family(fam):
            r = P[name]
            hp, p = re.search(r"([\d.,]+) hp", r["design"]), (bar_of(r, True) or 0.0)
            kw = float(hp[1].replace(",", "")) * HP if hp else pt.hydraulic_kw(r) / EFFICIENCY if p else None
            if want(name) and kw:
                mat = SS if "stainless" in r["material"] else CS
                rows.append(row(name, g, pt.money(r), pump(kw, mat, p), limits("pump", kw, p), source=src(name), size=kw))
    for name in family("storage tank, carbon steel") + family("storage tank, stainless"):
        if want(name):
            v, steel = P[name]["size_SI"]["value"], pt.stainless(P[name])
            g = "tanks, stainless (factor not in a licensed paper)" if steel else "tanks, carbon steel, floating roof" if name in FLOATING_ROOF else "tanks, carbon steel, fixed roof"
            rows.append(row(name, g, pt.money(P[name]), tank(v) * (3.1 if steel else 1), limits("tank", v), source=src(name)))
    return rows


def ua_rows():
    rows = []
    if not FROZEN:
        return rows
    for r in TENDERS.values():
        if r["tender"]["country"] != "UA":
            continue
        name, real, fam, kind = r["id"], tender_money(r), r["family"], r["type"]
        size, p, src = r["size_SI"]["value"], bar_of(r, True), r["tender"]["buyer_code"]
        if fam == "shell-and-tube exchanger":
            p = p or 0.0
            mat = MIXED if "stainless" in r["material"] else CS if re.search(r"carbon steel (tubes|\(material)|carbon steel tubes", r["material"]) or "lens" in kind else BRASS
            f = "exchanger-floating" if "floating" in kind else "exchanger-fixed"
            g = "exchanger modules, 160 bar" if "module" in kind else "exchanger, heater sections" if "multi-tube" in kind else "exchangers, complete units"
            rows.append(row(name, g, real, exchanger(size, mat, p, f.endswith("floating")), limits(f, size, p), source=src, size=size, material=mat,
                            other={"formula": "exchanger-guthrie", "error": exchanger_guthrie(size, mat) / real - 1}))
        elif fam == "pressure vessel" and r["size_SI"]["unit"] == "m3":
            p0 = 10.0 if p is None else p
            rows.append(row(name, "air receivers" if "air receiver" in kind else "pressure vessels, carbon steel", real, vessel(size, CS, p0), limits("vessel", size), source=src, pressure=p0))
        elif fam == "tray column":
            rows.append(columns(name, "tray column", real, src, CS, SS, p))
        elif fam == "storage tank" and "stainless" not in r["material"]:
            g = "tanks, vertical, as a kit" if "vertical" in kind else "tanks, horizontal, no pressure"
            rows.append(row(name, g, real, tank(size), limits("tank", size), source=src,
                            other={"formula": "vessel, no pressure", "error": vessel(size) / real - 1}))
        elif fam == "compressor":
            rows.append(row(name, "compressors, air", real, compressor(size * EFFICIENCY), limits("compressor", size * EFFICIENCY), source=src, size=size,
                            other={"formula": "compressor-guthrie", "error": compressor_guthrie(size) / real - 1}))
        elif fam == "air cooler":
            rows.append(row(name, "air coolers (outside area; not judged)", real, to_2025(log_form(F["air-cooler"], size), "WPU1075", 2001), [], source=src, size=size))
    return rows


# ---------------------------------------------------------------- counts

NOT_JUDGED = ("package of two", "exchangers near 3,000 psig", "exchangers, number of shells", "tanks, stainless", "air coolers", "exchanger modules", "tanks, carbon steel, floating")


def inside(e):
    return LOW <= e <= HIGH


def count(rows, error=lambda r: r["error"]):
    e = [error(r) for r in rows]
    if not e:
        return {"prices": 0}
    logs = [math.log1p(x) for x in e]
    return {"prices": len(e), "sources": len({r["source"] for r in rows}), "inside_60": sum(map(inside, e)), "within_30": sum(abs(x) <= 0.3 for x in e),
            "median_abs_error": st.median(map(abs, e)), "ratio": math.exp(st.fmean(logs)), "scatter": st.stdev(logs) if len(e) > 1 else None, "lowest": min(e), "highest": max(e)}


def verdict(group, c, blind):
    if group.startswith(NOT_JUDGED):
        return "shown, not judged"
    if c["prices"] < 5:
        return "too few to judge"
    if c["inside_60"] / c["prices"] < 0.8 - 1e-12:
        return "does not pass"
    return "passes" if c["sources"] >= 2 else "passes, one source"


def groups(rows):
    out = {}
    for g in dict.fromkeys(r["group"] for r in rows):
        mine = [r for r in rows if r["group"] == g]
        ok = [r for r in mine if not r["outside_limits"]]
        c = count(ok)
        out[g] = {**c, "known_before": sum(r["known_before"] for r in ok), "verdict": verdict(g, c, ok), "outside_limits": count([r for r in mine if r["outside_limits"]])}
        others = [r for r in ok if "other" in r]
        if others:
            out[g]["other"] = {"formula": others[0]["other"]["formula"], **count(others, lambda r: r["other"]["error"])}
        for r in ok:  # is the ratio stable? each price divided by the middle ratio of the other sources
            rest = [math.log1p(q["error"]) for q in ok if q["source"] != r["source"]]
            r["error_after_common_ratio"] = (1 + r["error"]) / math.exp(st.median(rest)) - 1 if len(rest) >= 2 else None
        level = [r for r in ok if r["error_after_common_ratio"] is not None]
        if len(level) >= 5:
            out[g]["after_common_ratio"] = count(level, lambda r: r["error_after_common_ratio"])
    return out


# ---------------------------------------------------------------- whole plants, and what was added after the first run

def plant(name, rows):
    """The purchased price of every line that has a counted real price here is multiplied by formula / real; the other lines stay the source's own."""
    pl, m = pt.PLANTS[name], pt.FACTORS["plant_multiplier"]
    items = [i for i in pl["items"] if i["area"] not in pl["not_in_the_total"]]
    extra = (1 + sum(m["additional direct, share of installed equipment"].values())) * (1 + sum(m["indirect, share of total direct cost"].values()))
    prefixes = {"davis-2013": ("davis13-", "humbird11-"), "wooley-1999": ("wooley99-",)}[name]
    test = {r["id"]: r for r in rows if not r["outside_limits"]}
    out = {}
    for label, skip in (("chosen formulas", ("tanks, stainless",)), ("chosen formulas and stainless tanks", ())):
        used, bought, installed, before, covered = [], 0.0, 0.0, 0.0, 0.0
        for i in items:
            r = next((test[k + i["id"].lower()] for k in prefixes if k + i["id"].lower() in test), None)
            if r and r["group"].startswith(skip or ("-",)):
                r = None
            new = i["purchased"] * (1 + r["error"] if r else 1)
            before += i["purchased"]
            bought += new
            installed += new * pt.type_factor(i)
            if r:
                used.append(i["id"])
                covered += i["purchased"]
        out[label] = {"lines": len(used), "of": len(items), "share_of_equipment_cost": covered / before, "these_lines": (bought - before) / covered, "equipment_total": bought / before - 1,
                      "plant_total_by_type": installed * extra / pl["printed_fixed_capital"] - 1, "used": used}
    return out


def federal_contracts():
    """The five US contract prices of tender-prices.json, overlooked in the first run; the same settings, the printed diameter where there is one."""
    rows = []
    for r in TENDERS.values():
        if r["tender"]["country"] == "US":
            v, p, mat = r["size_SI"]["value"], bar_of(r), SS if "stainless" in r["material"] else CS
            if r["family"] == "pressure vessel":
                value = vessel(v, mat, 10.0 if p is None else p, 23 * 0.0254 if r["id"] == "us11-pv-259gal" else None)
            else:
                value = tank(v) * (3.1 if mat == SS else 1)
            rows.append(row(r["id"], r["family"] + ", " + mat, tender_money(r), value, source=r["tender"]["buyer_code"], bar=p))
    return rows


def after_the_run(us):
    """Marked as such in the decision file; in no verdict."""
    ix = lambda s, a, b: pt.index_ratio(s, a, b)
    tanks = [r for r in us if r["group"].startswith("tanks, stainless") and not r["outside_limits"]]
    low = [r for r in us if r["group"].startswith("pressure vessels") and "other" in r]
    ordinary = [r for r in us if r["group"].startswith("exchangers") and "3,000" not in r["group"]]
    return {"us_federal_contracts": federal_contracts(), "stainless_tanks_contractors": count([r for r in tanks if r["source"] != "EPA"]), "stainless_tanks_EPA": count([r for r in tanks if r["source"] == "EPA"]),
            "vessels_at_1_bar_where_not_printed": count(low, lambda r: r["other"]["error"]),
            "all_seven_exchangers_not_near_3000_psig": count(ordinary),
            "index_2001_to_2018": {s: ix(s, 2001, 2018) for s in ("WPU1072", "WPU1075", "WPU114")} | {"Marshall and Swift, 1110 and 1638.2 as printed": 1638.2 / 1110},
            "index_2001_to_2024": {s: ix(s, 2001, 2024) for s in ("WPU1072", "WPU1075", "WPU114")} | {"CEPCI, 397 and 796 as printed": 796 / 397},
            "index_2001_to_2025": {s: ix(s, 2001, 2025) for s in ("WPU1072", "WPU1075", "WPU114")}}


def other_routes(us, ua):
    """The same exchanger prices by the direct route (decision 2026-12-24-02, whole source out) and built up (decision 2026-12-24-04, read from its branch)."""
    built_file = pt.COST / "exchanger-built-up.json"
    stored = pt.COST / "published-formula-test.json"
    if built_file.exists():
        built = {r["id"]: r["error"] for r in json.loads(built_file.read_text())["rows"] if "error" in r}
    else:  # pull request 326 is not merged: the copy made on 2026-12-25 from its branch
        built = json.loads(stored.read_text())["exchangers_by_three_routes"]["built_up_copy"] if stored.exists() else {}
    fam = pt.load("price-test.json")["families"]
    direct = {r["id"]: r["error"] for n in fam if n.startswith("shell-and-tube") for r in fam[n]["source_out_rows"] if r["error"] is not None}
    rows = [{"id": r["id"], "formula": r["error"], "built_up": built.get(r["id"]), "direct": direct.get(r["id"])} for r in us if r["group"].startswith("exchangers")]
    near = {r["id"] for r in us if "3,000" in r["group"]}
    ordinary = [r for r in rows if r["id"] not in near]
    tally = lambda xs, k: {"prices": sum(r[k] is not None for r in xs), "inside_60": sum(r[k] is not None and inside(r[k]) for r in xs),
                           "median_abs_error": st.median(abs(r[k]) for r in xs if r[k] is not None) if any(r[k] is not None for r in xs) else None}
    return {"rows": rows, "ordinary": {k: tally(ordinary, k) for k in ("formula", "built_up", "direct")},
            "near 3,000 psig": {k: tally([r for r in rows if r["id"] in near], k) for k in ("formula", "built_up", "direct")}, "built_up_copy": built}


def rounded(x):
    if isinstance(x, float):
        return float(f"{x:.6g}")
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    return [rounded(v) for v in x] if isinstance(x, (list, tuple)) else x


def main():
    us, ua = us_rows(), ua_rows()
    out = {"_about": "How far the published formulas (kind G) are from the real prices; made by validation/python/published_formulas.py. error = formula / real - 1; inside: -37.5 to +150 %. All 2025 USD, purchased. Rules: docs/decisions/2026-12-25-01-published-formulas.md, part 1.",
           "frozen": FROZEN, "us": {"groups": groups(us), "rows": us}, "ukraine": {"groups": groups(ua), "rows": ua}}
    out["plants"] = {n: plant(n, us) for n in pt.PLANTS}
    out["after_the_run"] = after_the_run(us)
    out["exchangers_by_three_routes"] = other_routes(us, ua)
    out = rounded(out)
    for place in ("us", "ukraine"):
        print("==", place)
        for g, c in out[place]["groups"].items():
            if c["prices"]:
                print(f"{g}: {c['inside_60']} of {c['prices']} inside, {c['within_30']} within 30 %, median {c['median_abs_error']:.0%}, ratio {c['ratio']:.2f}, scatter {c['scatter'] or 0:.2f}, "
                      f"sources {c['sources']}, {c['verdict']}; other {c.get('other', {}).get('inside_60')} ({c.get('other', {}).get('ratio')}); level {c.get('after_common_ratio', {}).get('inside_60')}/{c.get('after_common_ratio', {}).get('prices')}")
            if c["outside_limits"]["prices"]:
                o = c["outside_limits"]
                print(f"   {g}, outside the limits: {o['inside_60']} of {o['prices']}, median {o['median_abs_error']:.0%}, ratio {o['ratio']:.2f}")
        if "--rows" in sys.argv:
            for r in out[place]["rows"]:
                print(f"  {r['id']:28} {r['real']:>12,.0f} {r['formula']:>12,.0f} {r['error']:+.0%} {r.get('other', {}).get('error', 0):+.0%} {r['outside_limits']}")
    for k in ("plants", "after_the_run"):
        print(json.dumps(out[k], indent=1))
    print({k: v for k, v in out["exchangers_by_three_routes"].items() if k not in ("rows", "built_up_copy")})
    if "--write" in sys.argv:
        (pt.COST / "published-formula-test.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
