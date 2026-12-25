"""More price formulas that go back to a textbook and are printed in open papers (kind G), and the US compressor formula up to the customer, on real prices.

Rule, chosen formulas and settings: docs/decisions/2026-12-25-07-textbook-formulas.md, part 1, committed before the first run. Nothing is fitted.
Data: validation/data/cost/textbook-formulas.json, with the older price files. Writes textbook-formula-test.json with --write; --rows prints every price.
Deterministic, standard library, about a second: python3 validation/python/textbook_formulas.py [--write] [--rows]
Recomputed another way by validation/python/textbook_formulas_check.py.
"""
import json
import re
import sys

import compressors_crushers as cc
import missing_equipment as me
import price_test as pt
import published_formulas as pf

BOOK = pt.load("textbook-formulas.json")
F = {f["id"]: f for f in BOOK["formulas"]}
WAY = BOOK["compressor_to_customer"]
SS, CS = "stainless steel", "carbon steel"
ORDINARY = [r["id"] for r in pt.PRICES.values() if r["type"] == "jacketed vessel on a skid, with agitator"]


def value(name, size, factor=1.0):
    """Purchased, dollars of 2025."""
    f = F[name]
    return pf.to_2025(pf.log_form(f, size) * factor, f["index"], 2001)


def limits(name, size):
    lo, hi = F[name]["range"]
    return ["size"] if (lo and size < lo) or (hi and size > hi) else []


def row(name, group, source, real, predicted, out=(), counted=True, known=False, **more):
    return {"id": name, "group": group, "source": source, "real": real, "predicted": predicted, "error": predicted / real - 1, "outside_limits": list(out),
            "known_before": known, "counted": counted and not out, **more}


def old(name, group, formula, size, factor=1.0, **more):
    r = pt.PRICES[name]
    return row(name, group, pt.GROUP[r["source"]], pt.money(r), value(formula, size, factor), limits(formula, size), size=size, **more)


def judged_rows():
    rows = []
    fm = F["agitated-vessel"]["material_factor"][SS]
    for name in ORDINARY:
        v = pt.PRICES[name]["size_SI"]["value"]
        rows.append(old(name, "agitated vessels, jacketed, stainless", "agitated-vessel", v, fm, factor_1_error=value("agitated-vessel", v) / pt.money(pt.PRICES[name]) - 1))
    q = pt.PRICES["harris13-a-b-201"]["size_SI"]["value"] / 3600
    rows.append(old("harris13-a-b-201", "fans", "fan-radial", q))
    return rows


def shown_rows():
    rows = [old("harris13-a-h-401a", "packaged hot-oil heater by the fired heater formula", "fired-heater", pt.PRICES["harris13-a-h-401a"]["size_SI"]["value"] * 1000)]
    for r in pt.PRICES.values():
        if r["type"] in ("centrifugal blower", "aeration blower"):
            q = 15000 * 0.3048 ** 3 / 60 if r["id"] == "davis13-t-608-blowers" else r["size_SI"]["value"] / 3600
            rows.append(old(r["id"], "blowers by the fan formula", "fan-radial", q))
        elif r["type"] == "plate and frame exchanger":
            a = r["size_SI"]["value"]
            rows.append(old(r["id"], "plate exchangers, stainless, US", "exchanger-plate", a, 2.45, factor_1_error=value("exchanger-plate", a) / pt.money(r) - 1))
    for name in ("epachp-turbine-500", "epachp-turbine-3000"):
        r = me.NEW[name]
        kw = r["size_SI"]["value"]
        rows.append(row(name, "steam turbines with generator by the gas turbine formula", r["group"], me.money(r), value("turbine-axial", kw), limits("turbine-axial", kw), size=kw))
    for name in ("epa-packing-2", "epa-packing-3p5"):  # price per ft3; a bed of 1 m3 is assumed; plastic has no index, so the formula is moved to the year of the price
        real = pt.PRICES[name]["price_each"] / pt.EPA["average"] / 0.3048 ** 3
        predicted = pf.log_form(F["packing-loose"], 1.0) * pt.index_ratio("WPU1072", 2001) / pt.index_ratio("WPU1072", pt.PRICES[name]["year"])
        rows.append(row(name, "packing, plastic, a bed of 1 m3", "EPA", real, predicted, known=True, size=1.0))
    return rows


def other_countries():
    rows = []
    for r in pf.TENDERS.values():
        if r["family"] == "plate exchanger" and r["size_SI"]["unit"] == "m2" and r["tender"]["country"] in ("UA", "CZ"):
            land = r["tender"]["country"]
            real = pf.tender_money(r) if land == "UA" else crowns(r)
            a = r["size_SI"]["value"]
            rows.append(row(r["id"], f"plate exchangers, {land}", r["tender"]["buyer_code"], real, value("exchanger-plate", a, 2.45), limits("exchanger-plate", a), size=a,
                            factor_1_error=value("exchanger-plate", a) / real - 1))
    return rows


# ---------------------------------------------------------------- the compressor formula up to the customer

def crowns(r):
    import tender_prices as tp
    return tp.usd_2025(r)


def customer(cfm, kind="fixed"):
    """Maker's price and customer's price without sales tax, in dollars of 2015."""
    name = f"screw-{kind}-doe"
    maker, base = cc.screw(name, cfm), cc.screw(name, cfm, WAY[kind]["d_baseline"])
    m = WAY["markups"]["below 500 cfm" if cfm < 500 else "from 500 cfm"]
    return maker, (base * m["baseline"] + (maker - base) * m["incremental"]) / (1 + WAY["sales_tax"])


def compressor_row(name, group, source, real, cfm, kind, kw, **more):
    maker, price = (cc.to_2025(cc.F["screw-fixed-doe"], x) for x in customer(cfm, kind))
    return row(name, group, source, real, price, ["size"] if cc.limits("screw-fixed-doe", cfm) or kw > WAY["limit_kW"] + 2 else [], known=True, size=kw, cfm=cfm, maker_error=maker / real - 1, **more)


def compressor_rows():
    rows = []
    for r in cc.NEW.values():
        if r["family"] == "screw compressor, lubricated" and r["counted"]:
            rows.append(compressor_row(r["id"], "US, number printed", r["group"], cc.money(r), cc.flow(r), r["flow_control"], r["size_SI"]["value"]))
    for r in cc.DATA["number_not_printed"]:
        hp = r["value"] / (cc.HP if r["unit"] == "kW" else 1)
        real = r["price"] * pt.index_ratio("WPU114", min(r["year"], 2025))
        rows.append(compressor_row(r["award"], "US, number not printed", r["award"], real, r.get("flow_cfm") or hp * cc.CFM["screw"], "fixed", hp * cc.HP))
    for r in cc.TENDER:
        if r["family"] != "compressor" or "screw" not in r["type"] or r["tender"]["country"] not in ("UA", "CZ"):  # the Polish records came later
            continue
        kw, land = r["size_SI"]["value"], r["tender"]["country"]
        flow = next((float(m[1].replace(",", "")) * k for p, k in ((r"([\d.]+) m³/min", 1 / 0.3048 ** 3), (r"([\d.]+) m³/h", 1 / 0.3048 ** 3 / 60), (r"([\d.]+) l/s", 1 / cc.LS))
                     if (m := re.search(p, r["design"])) and " to " not in r["design"]), kw / cc.HP * cc.CFM["screw"])
        kind = "variable" if re.search("variable|frequency", r["design"]) else "fixed"
        rows.append(compressor_row(r["id"], f"{'Czech' if land == 'CZ' else 'Ukrainian'} contracts", r["tender"]["buyer_code"], crowns(r) if land == "CZ" else pf.tender_money(r), flow, kind, kw))
    return rows


def tables():
    """The formula against the tables of the document: largest deviation."""
    worst = {}
    for kind in ("fixed", "variable"):
        for level, d in (("baseline", WAY[kind]["d_baseline"]), ("EL3", 0)):
            worst[f"{kind}, {level}"] = max(abs(cc.screw(f"screw-{kind}-doe", q, d) / p - 1) for q, p in zip(WAY["flow_cfm"], WAY[kind][level]))
    return worst


# ---------------------------------------------------------------- counts and plants

def groups(rows):
    out = {}
    for g in dict.fromkeys(r["group"] for r in rows):
        out[g] = me.judge([r for r in rows if r["group"] == g])
        for key in ("factor_1_error", "maker_error"):
            e = [r[key] for r in rows if r["group"] == g and r["counted"] and key in r]
            if e:
                out[g][key] = me.tally(e)
    return out


def plants(rows):
    """Coverage as in missing_equipment.py, with the new lines beside the accepted ones."""
    result = {}
    vessels = [{"id": r["id"], "group": r["group"], "error": r["error"], "outside_limits": []} for r in rows if r["group"].startswith("agitated vessels") and r["counted"]]
    direct = {f: me.direct_rows(f) for f in me.DIRECT}
    accepted = [r for r in pf.us_rows() if r["group"].startswith(("pumps, ", "feed pumps", "tanks, stainless", "exchangers, ordinary"))]
    for name in pt.PLANTS:
        new = []
        for line, (family, price) in me.SAME_QUOTE[name].items():
            e = next(r["error"] for r in direct[family] if r["id"] == price)
            new.append({"id": {"davis-2013": "davis13-", "wooley-1999": "wooley99-"}[name] + line.lower(), "group": family, "error": e, "outside_limits": []})
        pick = lambda x: pf.plant(name, x)["chosen formulas and stainless tanks"]
        result[name] = {"before": pick(accepted + new), "with agitated vessels": pick(accepted + new + vessels)}
    return result


def main():
    rows, beside, abroad, comp = judged_rows(), shown_rows(), other_countries(), compressor_rows()
    us = [r for r in comp if r["group"] == "US, number not printed" and r["counted"]]
    bands = {f"{a} to {b} hp": me.tally([r["error"] for r in us if a <= r["size"] / cc.HP <= b]) for a, b in ((0, 40), (41, 99), (100, 150))}
    out = {"_about": "How far more textbook formulas printed in open papers, and the US compressor formula with the way to the customer, are from real prices; made by validation/python/textbook_formulas.py. error = predicted / real - 1; inside: -37.5 to +150 %. 2025 USD, purchased. Rules: docs/decisions/2026-12-25-07-textbook-formulas.md, part 1.",
           "judged": {"groups": groups(rows), "rows": rows}, "shown": {"groups": groups(beside), "rows": beside}, "other_countries": {"groups": groups(abroad), "rows": abroad},
           "compressors": {"groups": groups(comp), "rows": comp, "us_number_not_printed_by_size": bands, "formula_against_the_printed_tables": tables()}, "plants": plants(rows)}
    out = pf.rounded(out)
    for part in ("judged", "shown", "other_countries", "compressors"):
        print("==", part)
        for g, c in out[part]["groups"].items():
            if c["prices"]:
                print(f"{g}: {c['inside_60']} of {c['prices']} inside, {c['within_30']} within 30 %, median {c['median_abs_error']:.0%}, ratio {c['ratio']:.2f}, sources {c['sources']}, left out {c['left_out']}: {c['verdict']}")
                for k in ("factor_1_error", "maker_error"):
                    if k in c:
                        print(f"    {k}: {c[k]['inside_60']} of {c[k]['prices']}, median {c[k]['median_abs_error']:.0%}, {c[k]['median_error']:+.0%}")
            else:
                print(f"{g}: none inside the limits, {c['left_out']} left out")
        if "--rows" in sys.argv:
            for r in out[part]["rows"]:
                print(f"  {r['group'][:26]:26} {r['id'][:34]:34} {r['size']:>9,.2f} {r['real']:>12,.0f} {r['predicted']:>12,.0f} {r['error']:+.0%} {'' if r['counted'] else 'not counted'}")
    print(json.dumps({"bands": out["compressors"]["us_number_not_printed_by_size"], "tables": out["compressors"]["formula_against_the_printed_tables"], "plants": out["plants"]}, indent=1))
    if "--write" in sys.argv:
        (pt.COST / "textbook-formula-test.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
