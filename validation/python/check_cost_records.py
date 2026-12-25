"""Checks the cost records of validation/data/cost/ (proposal 0032, step C1; rules: docs/DATA_RULES.md section 14).

- every price has its fields, a known unit, basis, currency and origin, a unique id and a source, and its design
  pressure and temperature or "not stated";
- size_SI, price_each and the trade prices per kg are recomputed;
- every price is moved to 2025 with its index, two ways (directly, and year by year), and to euros;
- the two sums of the phase factors are recomputed from the item shares;
- the formulas keep their limits, and no record of a program sits among the prices;
- the prices of public contracts (tender-prices.json) pass the same checks. A contract of 2026 stays in its own money: no index value for 2026
  is stored. Their dollar prices, bids and comparisons are recomputed by tender_prices.py.

Standard library only, about a second: python3 validation/python/check_cost_records.py [--table]
"""
import collections
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
COST = ROOT / "validation/data/cost"
UNITS = {  # printed unit: (SI unit, factor); scfm has no SI size: the reference state is not printed
    "gal": ("m3", 0.003785411784), "ft2": ("m2", 0.3048 ** 2), "m2": ("m2", 1), "m3": ("m3", 1), "ft3": ("m3", 0.3048 ** 3),
    "ft": ("m", 0.3048), "in": ("m", 0.0254), "m": ("m", 1), "hp": ("kW", 0.745699872), "kW": ("kW", 1),
    "gpm": ("m3/h", 0.003785411784 * 60), "cfm": ("m3/h", 0.3048 ** 3 * 60), "psi": ("bar", 0.0689475729),
    "m3/h": ("m3/h", 1), "l/s": ("m3/h", 3.6), "cv": ("kW", 0.73549875), "lb/h": ("kg/h", 0.45359237), "kg/h": ("kg/h", 1), "kg": ("kg", 1), "MMBtu/h": ("MW", 0.29307107), "scfm": None}
FIELDS = ["id", "kind", "family", "type", "material", "size", "design", "design_pressure", "design_temperature", "price", "currency", "year", "units_in_price",
          "units_basis", "price_each", "basis", "includes", "evidence", "index", "source", "where"]
EVIDENCE = {"quote", "average of quotes, may include published cost data", "contractor's own database or experience",
            "quote or contractor's estimate, not told apart", "average price from studies, catalogues and stakeholders", "supplier survey: estimated purchase price", "not stated"}
TENDER = "signed public contract"
CHOSEN = "chosen offer in a public tender, not a signed contract"  # Poland
AWARD = "award of a public contract"  # Western Europe, where the portal gives the award and not the contract
OWN = {"CZ": ("CZK", "czk_per_usd"), "PL": ("PLN", "pln_per_usd")}  # place of an index: its currency and the yearly rates
BAR = {"psi": 0.0689475729, "psig": 0.0689475729, "psia": 0.0689475729, "bar": 1, "atm": 1.01325, "MPa": 10, "kgf/cm2": 0.980665}
NO_INDEX = ("plastic", "polymer")
errors = []


def need(ok, text):
    if not ok:
        errors.append(text)


def close(a, b, tol):
    return abs(a - b) <= tol * max(abs(b), 1e-12)


def load(name):
    return json.loads((COST / name).read_text())


def moved(price, series, year, target=2025):
    """The price in target-year money by its index: directly, checked against the product of the yearly steps."""
    mean = series["annual_mean"]
    direct = price * mean[str(target)] / mean[str(year)]
    steps = price
    for y in range(year, target):
        steps *= mean[str(y + 1)] / mean[str(y)]
    need(close(direct, steps, 1e-9), f"index steps differ from the direct ratio: {year}")
    return direct


def conditions_ok(name, r):
    """Design pressure and temperature are a printed value with its unit, or "not stated"; a service value is kept apart."""
    for f, units in (("design_pressure", BAR), ("service_pressure", BAR), ("design_temperature", None), ("service_temperature", None)):
        v = r.get(f, "not stated" if f.startswith("design") else None)
        if v is None or v == "not stated":
            continue
        if units:
            need(isinstance(v, dict) and v.get("unit") in units and abs(v["bar"] - v["value"] * units[v["unit"]]) <= 1e-3 * v["value"], f"{name}: {f}")
        else:
            to_c = {"degF": lambda t: (t - 32) / 1.8, "degC": lambda t: t}
            need(isinstance(v, dict) and v.get("unit") in to_c and abs(v["degC"] - to_c[v["unit"]](v["value"])) < 0.06, f"{name}: {f}")
        need(not f.startswith("service") or v.get("what"), f"{name}: {f} does not say what it is")


def prices(sources, indexes, file="prices.json", seen=None):
    tenders = file in ("tender-prices.json", "western-europe-prices.json")
    rows = load(file)["prices"]
    seen, families = set() if seen is None else seen, collections.defaultdict(list)
    for r in rows:
        name = r.get("id", "?")
        for f in FIELDS:
            need(f in r, f"{name}: no {f}")
        if any(f not in r for f in FIELDS):
            continue
        need(name not in seen, f"{name}: id used twice")
        seen.add(name)
        need(r["kind"] == "A", f"{name}: kind {r['kind']} among the prices")
        need(("tender" in r and (r["evidence"] == (CHOSEN if r["tender"]["country"] == "PL" else TENDER) or file == "western-europe-prices.json" and r["evidence"] == AWARD)) if tenders else (r["evidence"] in EVIDENCE and "tender" not in r), f"{name}: evidence {r['evidence']}")
        need(r["basis"] in ("purchased", "installed"), f"{name}: basis {r['basis']}")
        need((r["source"] == "epa-wbs-2023") == (r["basis"] == "installed"), f"{name}: only the EPA prices are installed prices")
        need(r["source"] in sources, f"{name}: unknown source {r['source']}")
        need(r["price"] > 0 and r["units_in_price"] >= 1, f"{name}: price or number")
        need(close(r["price_each"], r["price"] / r["units_in_price"], 1e-4), f"{name}: price_each")
        conditions_ok(name, r)
        years = r.get("year_not_printed")
        need(years is None or (years["range"][0] <= r["year"] <= years["range"][1] and years["range"][1] - years["range"][0] <= 3), f"{name}: year")
        value, unit = r["size"]["value"], r["size"]["unit"]
        need(value > 0 and unit in UNITS, f"{name}: size {value} {unit}")
        if UNITS.get(unit):
            si, factor = UNITS[unit]
            need(r.get("size_SI", {}).get("unit") == si and close(r["size_SI"]["value"], value * factor, 1e-4), f"{name}: size_SI")
        else:
            need("size_SI" not in r, f"{name}: a size at an unprinted reference state was converted")
        if r["index"] is None:
            need(any(w in r["material"].lower() for w in NO_INDEX), f"{name}: no index")
            continue
        series = indexes["series"].get(r["index"])
        need(series is not None, f"{name}: unknown index {r['index']}")
        if series is None:
            continue
        own = OWN.get(series["place"])
        if own:  # in crowns or zloty, moved by the index of the country; dollars at the mean rate of 2025
            each, year = r["price_each"] / indexes[own[1]]["annual_mean"]["2025"], min(r["year"], 2025)
        elif tenders and r["currency"] == "EUR":  # stays in euros, moved by the EU index
            each, year = r["price_each"], min(r["year"], 2025)
        elif tenders:  # in dollars of the day of the contract
            each, year = r["price_each"] / r["tender"]["rate_to_USD"], min(r["year"], 2025)
        else:
            each, year = r["price_each"], r["year"]
        need((r["currency"] == "EUR") == (series["place"] == "EU-27") and (own is None or r["currency"] == own[0]), f"{name}: index of another place")
        need(str(year) in series["annual_mean"], f"{name}: no index value for {year}")
        now = moved(each, series, year)
        rate = indexes["usd_per_eur"]["annual_mean"]["2025"]
        eur = now if r["currency"] == "EUR" else now / rate
        need(close(eur * rate, now if r["currency"] == "USD" else eur * rate, 1e-12), f"{name}: currency")
        families[r["family"], r["basis"]].append((r, eur))
    return rows, families


def indexes_ok(ix, sources):
    for name, s in ix["series"].items():
        years = sorted(map(int, s["annual_mean"]))
        need(s["source"] in sources, f"{name}: source")
        need(years == list(range(years[0], 2026)), f"{name}: years are missing")
        need(all(v > 0 for v in s["annual_mean"].values()), f"{name}: value")
    need(ix["usd_per_eur"]["source"] in sources, "exchange rate: source")
    need(ix["czk_per_usd"]["source"] in sources and all(19 < v < 26 for v in ix["czk_per_usd"]["annual_mean"].values()), "crown rate: source or range")
    need(ix["pln_per_usd"]["source"] in sources and all(3 < v < 5 for v in ix["pln_per_usd"]["annual_mean"].values()), "zloty rate: source or range")
    need(all(0.8 < v < 1.7 for v in ix["usd_per_eur"]["annual_mean"].values()), "exchange rate out of its historical range")


def price_lists_ok(sources, indexes, seen):
    """Reference prices of regional price lists: kind B, never among the contracts."""
    for r in load("western-europe-price-lists.json")["prices"]:
        name = r["id"]
        need(name not in seen, f"{name}: id used twice")
        seen.add(name)
        si, factor = UNITS[r["size"]["unit"]]
        need(r["kind"] == "B" and "tender" not in r and "reference price" in r["basis"], f"{name}: kind or basis")
        need(r["source"] in sources and r["index"] in indexes["series"] and r["price_each"] > 0 and r["where"], f"{name}: source, index, price or place")
        need(r["size_SI"]["unit"] == si and close(r["size_SI"]["value"], r["size"]["value"] * factor, 1e-4), f"{name}: size_SI")


def trade_ok(sources):
    t = load("trade-prices.json")
    need(t["source"] in sources, "trade prices: source")
    for p in t["products"]:
        for y, v in p["years"].items():
            need(close(v["EUR_per_kg"], v["value_EUR"] / v["quantity_100kg"] / 100, 1e-3), f"trade {p['code']} {y}: EUR per kg")


def formulas_ok(sources):
    ids = set()
    for f in load("formulas.json")["formulas"]:
        need(f["id"] not in ids, f"{f['id']}: twice")
        ids.add(f["id"])
        need(f["kind"] in ("B", "E"), f"{f['id']}: kind")
        need((f["kind"] == "E") == ("Aspen" in f.get("note", "")), f"{f['id']}: a formula from a program is kind E")
        need(f["source"] in sources and f["a"] > 0 and 0 < f["b"] < 1, f"{f['id']}: values")
        need(f["range"][0] < f["range"][1] and f["uncertainty_percent"][0] < 0 < f["uncertainty_percent"][1], f"{f['id']}: limits")
        need(f["quoted_for"] and f["where"], f"{f['id']}: duty or place")
        need(f["pressure_limits_bar"] == "not stated" or all(lo < hi for lo, hi in f["pressure_limits_bar"].values()), f"{f['id']}: pressure limits")


def factors_ok(sources):
    fx = load("factors.json")
    for t in fx["by_type"]:
        need(t["source"] in sources and t["basis"] in fx["bases"] and 1 <= t["factor"] <= 3.5, f"factor {t['equipment']}, {t['material']}")
    p = fx["by_phase"]
    need(p["source"] in sources, "phase factors: source")
    sh = p["fractions_of_delivered_equipment"]
    out = []
    for i, phase in enumerate(sh["order"]):
        direct = {k: v[i] for k, v in sh["direct"].items()}
        extras = sum(v[i] for v in sh["fee and contingency"].values())
        base = sum(direct.values()) + sum(v[i] for v in sh["indirect"].values())
        new = base + extras
        existing = (base - direct["buildings"] - direct["yard improvement"] - direct["service facilities"]) * (1 + extras / base)
        for site, x in (("new site", new), ("existing site", existing)):
            need(abs(x - p["plant_factor"][site][phase]) < 0.05, f"{phase}, {site}: {x:.3f}, stored {p['plant_factor'][site][phase]}")
        out.append((phase, new, existing))
    return out


def main():
    src = load("sources.json")["sources"]
    licences = (ROOT / "src/data/LICENSES.md").read_text()
    for name, s in src.items():
        need(all(s.get(k) for k in ("citation", "link", "kind", "access", "basis")), f"source {name}: a field is missing")
        need(f"`{name}`" in licences, f"source {name}: not in src/data/LICENSES.md")
    ix = load("indexes.json")
    indexes_ok(ix, src)
    seen = set()
    rows, families = prices(src, ix, seen=seen)
    tenders, tender_families = prices(src, ix, "tender-prices.json", seen)
    western, western_families = prices(src, ix, "western-europe-prices.json", seen)
    price_lists_ok(src, ix, seen)
    trade_ok(src)
    formulas_ok(src)
    phases = factors_ok(src)
    print(f"{len(rows)} prices, {len(tenders)} prices of public contracts, {len(western)} of Western Europe, {len(src)} sources")
    if "--table" in sys.argv:
        print("family, basis: records, sizes in one unit, EUR of 2025 each")
        contracts = [((f"{family} (public contracts)", basis), v) for (family, basis), v in tender_families.items()]
        contracts += [((f"{family} (Western Europe)", basis), v) for (family, basis), v in western_families.items()]
        for (family, basis), v in sorted([*families.items(), *contracts], key=lambda t: t[0]):
            by = collections.defaultdict(list)
            for r, eur in v:
                by[r.get("size_SI", r["size"])["unit"] if r["size"]["unit"] != "scfm" else "scfm"].append((r.get("size_SI", r["size"])["value"], eur))
            for unit, xs in by.items():
                print(f"  {family}, {basis}: {len(xs)}, {min(xs)[0]:g} to {max(xs)[0]:g} {unit}, "
                      f"{min(e for _, e in xs):,.0f} to {max(e for _, e in xs):,.0f}")
    for phase, new, existing in phases:
        print(f"{phase}: new site {new:.2f}, existing site {existing:.2f}")
    if errors:
        print("\n".join(errors))
        sys.exit(f"{len(errors)} problems")
    print("no problems")


if __name__ == "__main__":
    main()
