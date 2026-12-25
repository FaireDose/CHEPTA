"""Three tests on prices that were already recorded, and one look at three bids (decision docs/decisions/2026-12-25-14-follow-up-tests.md, whose
Part 1 holds the rule and was committed with this script before the first comparison).

A  air screw compressors, Czech and Polish prices together: whole buyers out, then a whole country out
B  the built-up exchanger price of exchanger_built_up.py, unchanged, with the Polish shop rate
C  stirred tanks and reactors, Poland: vessel by weight with its jacket, built up with hours and the Polish shop rate
D  three bids for one CO2 compressor against the compressor formulas of the repository (no verdict)

Reads validation/data/cost/, writes follow-up-tests.json there with --write. Standard library, about a second:
python3 validation/python/follow_up_tests.py             sizes, weights and rates only; no Polish or Czech price is used
python3 validation/python/follow_up_tests.py --compare [--write] [--rows]
Recomputed another way by validation/python/follow_up_tests_check.py.
"""
import json
import math
import statistics as st
import sys

import czech_prices as cz
import exchanger_built_up as xb
import polish_prices as pl
import price_test as pt
import published_formulas as pf
import tanks_with_mixers as tm
import tender_prices as tp
import vessels_by_weight as vw

LOW, HIGH = -0.375, 1.5
SHOP = pt.load("poland-shop-rate.json")
PLN, EUR = pt.INDEX["pln_per_usd"]["annual_mean"], pt.INDEX["usd_per_eur"]["annual_mean"]
REC = {r["id"]: r for r in tp.TENDERS}


def verdict(rows, sources=2):
    """rows: id, source, error (None: refused). At least 5 calculated prices from `sources` sources, 8 of 10 inside."""
    e = [r["error"] for r in rows if r["error"] is not None]
    groups = {r["source"] for r in rows if r["error"] is not None}
    out = {"prices": len(rows), "calculated": len(e), "sources": len(groups)}
    if e:
        out.update(inside=sum(LOW - 1e-9 <= x <= HIGH + 1e-9 for x in e), median_abs_error=st.median(map(abs, e)), median_error=st.median(e), worst=[min(e), max(e)])
    enough = len(e) >= 5 and len(groups) >= sources
    out["verdict"] = "too few to judge" if not enough else "passes" if out["inside"] >= 0.8 * len(e) - 1e-9 else "fails"
    return out


# ---------------------------------------------------------------- the Polish shop hour

def rate_pl(year):
    """PLN per production hour: value added per hour of all employees, made comparable as rate_ua() does. Outside 2021 to 2024 it moves with the labour cost index."""
    va, lci = SHOP["value_added_per_hour_EUR"], SHOP["labour_cost_index"]
    y = str(min(max(year, 2021), 2024))
    move = lci[str(min(year, 2025))] / lci[y]
    return va[y] * EUR[y] * PLN[y] * move / xb.WORKERS / (1 - xb.SERVICES)


def day(r):
    return r["tender"]["price_each_USD"]


# ---------------------------------------------------------------- A: air screw compressors

PIPES = ("pl21-co-45", "pl26-co-23")
AT_KW = (7.5, 15, 55)


def compressors():
    test = pl.kind("compressor", "kW", ("screw",), ("oil-free",))
    return [r for r in tp.TENDERS if r["tender"]["country"] in ("CZ", "PL") and test(r) and r["id"] not in PIPES]


def hold_out(pts, key):
    out = []
    for p in pts:
        q = pt.predict([o for o in pts if o[key] != p[key]], p["size"], pt.HARRIS["compressor"])
        out.append({"id": p["id"], "country": p["country"], "source": p[key], "size": p["size"], "real": p["price"], "calculated": q and q["price"], "error": q and q["price"] / p["price"] - 1})
    return out


def by_size(rows):
    return {"to 11 kW": verdict([r for r in rows if r["size"] <= 11]), "above 11 kW": verdict([r for r in rows if r["size"] > 11])}


def test_a():
    pts = [{"id": r["id"], "size": tp.size(r), "price": tp.usd_2025(r), "epa": False, "buyer": r["tender"]["country"] + " " + r["tender"]["buyer_code"], "country": r["tender"]["country"]} for r in compressors()]
    alone = {c: hold_out([p for p in pts if p["country"] == c], "buyer") for c in ("CZ", "PL")}
    both, out = hold_out(pts, "buyer"), hold_out(pts, "country")
    screw = pl.kind("compressor", "kW", ("screw",), ("oil-free",))
    f = cz.ratio(lambda r: screw(r) and r["id"] not in PIPES, screw, "CZ", own=pl.PL)
    level = {}
    for c in ("CZ", "PL"):
        own = [(p["size"], p["price"]) for p in pts if p["country"] == c]
        level[c] = {f"{kw:g} kW": math.exp(st.fmean(math.log(y) + f["slope"] * math.log(kw / x) for x, y in own)) for kw in AT_KW}
        level[c]["prices"], level[c]["sizes"] = len(own), [min(x for x, _ in own), max(x for x, _ in own)]
    directions = {f"{c} from the other country": verdict([r for r in out if r["country"] == c], 1) for c in ("CZ", "PL")}
    alike = 0.8 <= f["factor"] <= 1.25
    return {"judged": {"both countries, a whole buyer left out": verdict(both), "both countries, a whole country left out": verdict(out)}, "directions": directions,
            "alone, a whole buyer left out": {c: verdict(v) for c, v in alone.items()}, "Poland over Czechia": f, "level_USD_2025": level,
            "one level": alike and all(d["verdict"] == "passes" for d in directions.values()), "by size, buyer left out": by_size(both), "by size, country left out": by_size(out),
            "rows": {"buyer left out": both, "country left out": out}}


# ---------------------------------------------------------------- B: exchangers

HX = {  # tubes bar, shell bar; the reason where a unit stays out of the verdict
    "pl22-hx-80": {"bar": 8.0, "shell_bar": 5.0, "group": "process"},
    "pl23-hx-24p4": {"bar": 8.0, "shell_bar": (5.0, 30.0), "group": "process", "outside": "one price for two units, and the shell of one works at 30 bar; the method is accepted to 16 bar"},
    "pl23-hx-10p2": {"bar": 16.0, "shell_bar": 16.0, "group": "helical tubes"},
    "pl21-hx-5p7": {"bar": 16.0, "shell_bar": 16.0, "group": "helical tubes"},
    "pl21-hx-5p7b": {"bar": 16.0, "shell_bar": 16.0, "group": "helical tubes"},
    "pl21-hx-2p2": {"bar": 16.0, "shell_bar": 16.0, "group": "helical tubes", "outside": "2.2 m2, below the accepted sizes of about 6 to 400 m2"},
    "pl26-hx-10": {"group": "helical tubes", "refused": "the material is not printed"},
    "pl21-hx-2p2b": {"group": "helical tubes", "refused": "the material and the pressure are not printed; 2.2 m2 is below the accepted sizes"}}
PRINTED_TUBES = {"pl22-hx-80": {"od": 0.025, "tw": 0.0026, "length": 4.0}, "pl23-hx-24p4": {"od": 0.025, "length": 2.0}}


def exchanger(i, **more):
    r, h = REC[i], HX[i]
    shells = h["shell_bar"] if isinstance(h["shell_bar"], tuple) else (h["shell_bar"],)
    q = [xb.build(r["size_SI"]["value"], bar=h["bar"], shell_bar=s, shell="stainless", rate=rate_pl(r["year"]), year=min(r["year"], 2025), to_usd=r["tender"]["rate_to_USD"], **more) for s in shells]
    return {"calculated": st.fmean(x["price"] for x in q), "parts": {k: st.fmean(x["parts"][k] for x in q) for k in q[0]["parts"]}, "tubes": q[0]["tubes"], "shell_d": q[0]["shell_d"],
            "body_kg": st.fmean(x["body_kg"] for x in q), "tube_kg": q[0]["tube_kg"], "body_in_range": all(x["body_in_range"] for x in q)}


def test_b():
    rows, cases = [], {"tubes 3 m long, as for Ukraine": {"length": 3.0}, "tubes as printed (the two process units)": None, "US shop rate of 2022": "us"}
    for i, h in HX.items():
        r = REC[i]
        base = {"id": i, "source": r["tender"]["buyer_code"], "group": h["group"], "size": r["size_SI"]["value"]}
        if "refused" in h:
            rows.append({**base, "calculated": None, "error": None, "why": h["refused"], "judged": False})
            continue
        q = exchanger(i)
        rows.append({**base, "real": day(r), **q, "error": q["calculated"] / day(r) - 1, "judged": "outside" not in h, "why": h.get("outside")})
    shown = {}
    for name, c in cases.items():
        e = {}
        for i, h in HX.items():
            if "refused" in h or (c is None and i not in PRINTED_TUBES):
                continue
            if c == "us":
                q = exchanger(i)
                work = sum(q["parts"][k] for k in q["parts"] if k not in ("tube material", "body material", "bolts"))
                p = q["calculated"] + work * (xb.RATE_2022 * REC[i]["tender"]["rate_to_USD"] / rate_pl(REC[i]["year"]) - 1)
            else:
                p = exchanger(i, **(PRINTED_TUBES[i] if c is None else c))["calculated"]
            e[i] = p / day(REC[i]) - 1
        shown[name] = e
    judged, done = [r for r in rows if r["judged"]], [r for r in rows if r["error"] is not None]
    return {"judged": {"inside the accepted limits": verdict(judged)}, "shown": {"all that can be calculated": verdict(done), "process": verdict([r for r in done if r["group"] == "process"]),
            "helical tubes": verdict([r for r in done if r["group"] != "process"])}, "one thing changed, error": shown, "rows": rows}


# ---------------------------------------------------------------- C: stirred tanks and reactors

THICK, THIN = "thick liquids (polymer solution)", "blending of thin liquids"
UNITS = {  # greatest printed pressure inside, vacuum (bar); jacket; duty; printed motor power of the agitator (kW). Not printed: no pressure, no vacuum
    "pl22-ar-3": (4.0, 1.0, True, THICK, None), "pl20-ar-15p5": (3.0, 0.0, True, THICK, 55.0), "pl20-at-15p5": (0.0, 0.0, True, THICK, 22.0), "pl21-ar-1p5": (0.0, 0.0, False, THIN, None),
    "pl21-at-5": (0.0, 0.0, False, THIN, None), "pl23-at-1": (0.0, 0.0, True, THIN, 4.0), "pl24-at-6": (0.5, 1.0, True, THICK, None), "pl21-at-3p2": (6.0, 1.0, True, THICK, None),
    "pl22-at-3p2": (6.0, 1.0, True, THICK, None), "pl20-at-6p5": (6.0, 1.0, True, THICK, None), "pl22-at-0p1": (0.0, 0.6, True, THIN, None), "pl22-at-0p3": (0.4, 0.6, True, THICK, None),
    "pl21-at-4": (3.0, 0.0, True, THIN, None), "pl23-ar-4": (0.0, 0.0, True, THICK, 15.0), "pl23-ar-1": (3.0, 1.0, True, THIN, None), "pl21-at-24p5": (0.0, 0.0, False, THIN, None),
    "pl24-at-2p5": (0.0, 0.0, True, THIN, None), "pl25-at-2": (0.0, 0.0, True, THIN, None), "pl21-at-0p75": (0.0, 0.9, True, THICK, 5.5), "pl21-at-0p35": (0.4, 0.7, True, THICK, None),
    "pl23-at-0p02": (0.0, 0.6, False, THICK, None)}
LEAST_KG = min(kg for kg, _ in xb.BODY["stainless"]) / 2
MOST_KG = 2 * max(kg for kg, _ in xb.BODY["stainless"])


def group_of(r):
    return "reactors" if r["family"] == "agitated reactor" else "vacuum mixers with homogenizer" if "homogenizer" in r["type"] else "tanks"


def vessel_kg(volume, bar, vacuum, jacket, ld=3.0):
    """Section 9 for stainless steel, the wall also thick enough for the vacuum, and 4 mm of plate for the jacket (section 22)."""
    s = pt.vessel(volume, bar, ld, rho=pt.STAINLESS, corrosion=0)
    hold = tm.vacuum_wall(vacuum / 10, s["d"], min(s["d"], s["length"])) if vacuum else 0.0
    if hold > pt.MIN_WALL:
        s = pt.vessel(volume, bar, ld, rho=pt.STAINLESS, corrosion=0, floor=hold)
    coat = tm.JACKET_WALL * tm.jacket_area(s["d"], s["length"]) * pt.STAINLESS * pt.NOZZLES if jacket else 0.0
    return {"kg": s["kg"] + coat, "jacket_kg": coat, "wall_mm": s["wall_mm"], "d": s["d"]}


def vessel_price(kg, wall_mm, r):
    """Material and hours, as route 3a of vessels_by_weight.py, in dollars of the day."""
    a, b = xb.FIT["stainless"]
    y = min(r["year"], 2025)
    material = kg * xb.per_kg("721922" if wall_mm <= 10 else "721921", y)
    return {"material": material, "hours": a * kg ** b, "work": a * kg ** b * rate_pl(r["year"]) / r["tender"]["rate_to_USD"]}


def agitator_kw(i):
    _, _, _, duty, kw = UNITS[i]
    if kw:
        return kw
    typical = next(d["typical"] for d in tm.NEW["power"]["duties"] if d["duty"] == duty)
    return tm.motor(0.8 * REC[i]["size_SI"]["value"] * typical)


def why_not(r, kg):
    if "stainless" not in r["material"] and r["material"] != "acid-resistant steel":
        return "the material is not printed"
    if not LEAST_KG <= kg <= MOST_KG:
        return "lighter or heavier than twice the vessels the hours come from"
    return None


def unit(i, ld=3.0):
    r = REC[i]
    bar, vacuum, jacket, _, printed = UNITS[i]
    w = vessel_kg(r["size_SI"]["value"], bar, vacuum, jacket, ld)
    p = vessel_price(w["kg"], w["wall_mm"], r)
    kw = agitator_kw(i)
    us = tm.us_mixer(kw) / pt.index_ratio("WPU114", min(r["year"], 2025))  # dollars of the day, US level: shown only
    return {"id": i, "source": r["tender"]["buyer_code"], "group": group_of(r), "size": r["size_SI"]["value"], **w, **p, "calculated": p["material"] + p["work"],
            "kW": kw, "kW_printed": bool(printed), "mixer_US_line": us, "refused": why_not(r, w["kg"])}


def test_c():
    rows, shown = [], {k: [] for k in ("with the mixer at the US line", "all materials taken as stainless, no mixer", "all materials taken as stainless, mixer at the US line", "as judged, vessel as tall as wide")}
    for i in UNITS:
        u, real = unit(i), day(REC[i])
        e = u["calculated"] / real - 1
        with_us = (u["calculated"] + u["mixer_US_line"]) / real - 1
        light = u["refused"] and "material" not in u["refused"]
        rows.append({**u, "real": real, "error": None if u["refused"] else e, "error_with_US_mixer": None if u["refused"] else with_us})
        base = {"id": i, "source": u["source"], "group": u["group"]}
        shown["with the mixer at the US line"].append({**base, "error": None if u["refused"] else with_us})
        shown["all materials taken as stainless, no mixer"].append({**base, "error": None if light else e})
        shown["all materials taken as stainless, mixer at the US line"].append({**base, "error": None if light else with_us})
        shown["as judged, vessel as tall as wide"].append({**base, "error": None if u["refused"] else unit(i, 1.0)["calculated"] / real - 1})
    printed = {}
    for i in ("pl20-ar-15p5", "pl20-at-15p5"):
        r = REC[i]
        p = vessel_price(r["weight_kg"], 8.0, r)
        printed[i] = {"kg printed": r["weight_kg"], "kg calculated": unit(i)["kg"], "error with the printed weight": (p["material"] + p["work"]) / day(r) - 1}
    groups = ("tanks", "reactors", "vacuum mixers with homogenizer")
    return {"judged": {"vessel and jacket, without a mixer": verdict(rows)}, "by group": {g: verdict([r for r in rows if r["group"] == g]) for g in groups},
            "shown": {k: verdict(v) for k, v in shown.items()}, "with the mixer at the US line, by group": {g: verdict([r for r in shown["with the mixer at the US line"] if r["group"] == g]) for g in groups},
            "printed weights": printed, "rows": rows}


# ---------------------------------------------------------------- D: three bids for one CO2 compressor

CO2_KW, CO2_YEAR = 13300.0, 2020


def formulas_d(year=CO2_YEAR):
    """Dollars of `year`. The range that the formula prints is checked, never stretched in silence."""
    back = 1 / pt.index_ratio("WPU114", year)
    out = {}
    g, m = pt.FORMULAS["ig-compressor"], pt.FORMULAS["motor-synchronous"]
    ig, motor = (f["a"] * (CO2_KW / 1000) ** f["b"] * pt.index_ratio("WPU114", f["year"]) * back for f in (g, m))
    out["ig-compressor"] = {"price": ig, "limits": "power inside 1.5 to 200 MW; made for 65-90 to 245-345 bar, here to 83 bar; without the driver"}
    out["ig-compressor with motor-synchronous (kind E, comparison only)"] = {"price": ig + motor, "limits": "as above; the motor inside 0.15 to 15 MW, from a cost program"}
    out["compressor"] = {"price": pf.compressor(CO2_KW * pf.EFFICIENCY) * back, "limits": f"outside: {CO2_KW * pf.EFFICIENCY:,.0f} kW of fluid power against 450 to 3,000; without its motor"}
    out["compressor-guthrie"] = {"price": pf.compressor_guthrie(CO2_KW) * back, "limits": "range not printed"}
    return out


def test_d():
    try:
        bids = pt.load("co2-compressor-bids.json")
    except FileNotFoundError:
        return None
    out = {"verdict": "none: one machine is one source", "bids": bids["bids"], "formulas": {}}
    for y in (CO2_YEAR, 2019, 2021):
        for k, f in formulas_d(y).items():
            e = {b["bidder"]: f["price"] / b["price_USD"] - 1 for b in bids["bids"]}
            if y == CO2_YEAR:
                out["formulas"][k] = {**f, "error": e}
            else:
                out["formulas"][k][f"middle error if the bids are of {y}"] = st.median(e.values())
    return out


# ---------------------------------------------------------------- output

def rounded(x):
    if isinstance(x, float):
        return float(f"{x:.6g}")
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    return [rounded(v) for v in x] if isinstance(x, (list, tuple)) else x


def sizes():
    """Nothing here depends on a Polish or Czech price."""
    print("PLN per production hour:", {y: round(rate_pl(y), 1) for y in range(2020, 2026)}, "USD:", {y: round(rate_pl(y) / PLN[str(y)], 1) for y in range(2020, 2026)})
    print("A:", len(compressors()), "compressors:", {c: sum(r["tender"]["country"] == c for r in compressors()) for c in ("CZ", "PL")})
    for i, h in HX.items():
        q = None if "refused" in h else exchanger(i)
        print(f"B {i:14s}", h.get("refused") or f"{q['tubes']:.0f} tubes, shell {q['shell_d']:.2f} m, body {q['body_kg']:.0f} kg, tubes {q['tube_kg']:.0f} kg, body in range {q['body_in_range']}; {h.get('outside', 'judged')}")
    print(f"C: hours known from {2 * LEAST_KG:.0f} to {MOST_KG / 2:.0f} kg, used from {LEAST_KG:.0f} to {MOST_KG:.0f} kg")
    for i in UNITS:
        u = unit(i)
        print(f"C {i:14s} {u['size']:6g} m3 {u['kg']:7.0f} kg (jacket {u['jacket_kg']:.0f}) wall {u['wall_mm']:.1f} mm {u['hours']:5.0f} h {u['kW']:6.1f} kW{' printed' if u['kW_printed'] else ''}  {u['refused'] or ''}")


def main():
    if "--compare" not in sys.argv:
        return sizes()
    out = {"_about": "Results of validation/python/follow_up_tests.py (decision 2026-12-25-14). error: calculated over real, less one; inside: -37.5 to +150 %. A in dollars of 2025; B and C in dollars of the day of the offer; D in dollars of 2020.",
           "shop_rate_PLN_per_production_hour": {str(y): rate_pl(y) for y in range(2020, 2026)}, "A": test_a(), "B": test_b(), "C": test_c(), "D": test_d()}
    out = rounded(out)
    if "--write" in sys.argv:
        (pt.COST / "follow-up-tests.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    rows = "--rows" in sys.argv
    for t in "ABCD":
        print("==", t)
        print(json.dumps({k: v for k, v in (out[t] or {}).items() if k != "rows"}, indent=1, ensure_ascii=False))
        for r in (out[t] or {}).get("rows", []) if rows and t in "BC" else []:
            print("  ", r["id"], r["size"], r.get("real"), r.get("calculated"), r["error"], r.get("error_with_US_mixer", ""), r.get("why") or r.get("refused") or "")


if __name__ == "__main__":
    main()
