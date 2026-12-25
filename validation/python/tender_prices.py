"""Recomputes what is derived from the prices of public contracts, validation/data/cost/tender-prices.json
(docs/decisions/2026-12-24-03-tender-prices.md; rules: docs/DATA_RULES.md section 14).

- the price of one unit in dollars of the day of the contract, and in dollars of 2025 (US producer price index);
- the move to another size: for each kind the slope of log(price) against log(size), and how far apart the prices still are
  once all are moved to the middle size;
- how far apart the bids for one and the same contract are, and how far apart the prices of the same size of a kind are when it
  was bought in different contracts: a method that reads only kind and size cannot do better than the second;
- the level of the Ukrainian prices against the US prices of the same kind (prices.json and USAspending): one common slope,
  one factor between the countries, only over the sizes that both have (within a factor of 2).

Least squares on logarithms; nothing is written, no network. Standard library, under a second:
python3 validation/python/tender_prices.py [--list]
"""
import json
import math
import pathlib
import statistics as st
import sys

COST = pathlib.Path(__file__).resolve().parents[2] / "validation/data/cost"
LAST = 2025  # the last year of the index; a contract of 2026 is taken as money of 2025


def load(name):
    return json.loads((COST / name).read_text())


TENDERS = load("tender-prices.json")["prices"]
PRICES = load("prices.json")["prices"]
INDEX = load("indexes.json")
EPA = load("sources.json")["sources"]["epa-wbs-2023"]["installation_multiplier"]["average"]


def usd_2025(r):
    """One unit, uninstalled, in dollars of 2025. Plastic has no index here: dollars of the day of the contract."""
    if r["index"] is None:
        return r["price_each"] / r["tender"]["rate_to_USD"]
    mean = INDEX["series"][r["index"]]["annual_mean"]
    rate = {"CZ": "czk_per_usd", "PL": "pln_per_usd"}.get(INDEX["series"][r["index"]]["place"])
    if rate:  # crowns or zloty, moved by the index of the country, then the mean rate of 2025
        return r["price_each"] * mean[str(LAST)] / mean[str(min(r["year"], LAST))] / INDEX[rate]["annual_mean"][str(LAST)]
    each = r["price_each"] / (r["tender"]["rate_to_USD"] if "tender" in r else 1)
    if r["currency"] == "EUR":
        return each * mean[str(LAST)] / mean[str(r["year"])] * INDEX["usd_per_eur"]["annual_mean"][str(LAST)]
    return each * mean[str(LAST)] / mean[str(min(r["year"], LAST))] / (EPA if r["basis"] == "installed" else 1)


def size(r):
    return r["size_SI"]["value"]


def by_volume(r):
    return r["size_SI"]["unit"] == "m3"


def has(r, *words):
    return any(w in r["type"] for w in words)


KINDS = [  # name, family, further condition
    ("shell-and-tube: heaters, coolers, condensers", "shell-and-tube exchanger", lambda r: not has(r, "multi-tube", "high pressure")),
    ("shell-and-tube: multi-tube heater sections", "shell-and-tube exchanger", lambda r: has(r, "multi-tube")),
    ("shell-and-tube: 160 bar, module", "shell-and-tube exchanger", lambda r: has(r, "high pressure")),
    ("plate exchanger, stainless plates", "plate exchanger", lambda r: "nickel" not in r["material"]),
    ("plate exchanger, nickel alloy", "plate exchanger", lambda r: "nickel" in r["material"]),
    ("air cooler", "air cooler", lambda r: True),
    ("air cooler bundle", "air cooler bundle", lambda r: True),
    ("pressure vessel, by volume", "pressure vessel", lambda r: by_volume(r) and not has(r, "air receiver")),
    ("pressure vessel, by diameter", "pressure vessel", lambda r: not by_volume(r)),
    ("air receiver", "pressure vessel", lambda r: has(r, "air receiver")),
    ("separator, module on a frame, by diameter", "separator package", lambda r: not by_volume(r)),
    ("separator, module on a frame, by volume", "separator package", by_volume),
    ("absorber, module", "absorber package", lambda r: True),
    ("tray column", "tray column", lambda r: True),
    ("tank without pressure, horizontal", "storage tank", lambda r: not has(r, "vertical") and "stainless" not in r["material"]),
    ("tank, stainless, insulated, in a frame", "storage tank", lambda r: "stainless" in r["material"]),
    ("tank, vertical, as a kit", "storage tank", lambda r: has(r, "vertical")),
    ("compressor, air, screw", "compressor", lambda r: has(r, "screw")),
    ("compressor, air, piston", "compressor", lambda r: has(r, "piston")),
    ("turbo blower", "blower", lambda r: True),
    ("pump, boiler feed", "pump", lambda r: has(r, "boiler feed")),
    ("pump, other", "pump", lambda r: not has(r, "boiler feed")),
]


def of_kind(name):
    family, test = next((f, t) for n, f, t in KINDS if n == name)
    return [r for r in TENDERS if r["tender"]["country"] == "UA" and r["family"] == family and test(r)]


def slope(groups):
    """Common slope of log(price) against log(size) inside the groups; each group has its own level."""
    sxx = sxy = 0.0
    for g in groups:
        xs, ys = [math.log(x) for x, _ in g], [math.log(y) for _, y in g]
        mx, my = st.fmean(xs), st.fmean(ys)
        sxx += sum((x - mx) ** 2 for x in xs)
        sxy += sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    return sxy / sxx


def moved_to_middle(points):
    """Slope, middle size, and the prices at that size; None when three prices do not span a factor of 3."""
    sizes = [x for x, _ in points]
    if len(points) < 3 or max(sizes) / min(sizes) < 3:
        return None
    b, middle = slope([points]), math.exp(st.fmean(map(math.log, sizes)))
    return b, middle, sorted(y * (middle / x) ** b for x, y in points)


def bid_lists(name):
    """The bids of each contract of a kind once, with two bids or more."""
    return [list(b) for _, b in sorted({(r["tender"]["number"], tuple(r["tender"]["bids_net"])) for r in of_kind(name) if len(r["tender"]["bids_net"]) > 1})]


def bought_again(name):
    """Prices (USD of 2025) of the same size and the same printed pressure in different contracts."""
    groups = {}
    for r in of_kind(name):
        key = (size(r), json.dumps([r["design_pressure"], r.get("service_pressure")]))
        groups.setdefault(key, {}).setdefault(r["tender"]["number"], usd_2025(r))
    return [sorted(g.values()) for _, g in sorted(groups.items()) if len(g) > 1]


def spread(lists):
    """Number of lists; the median of highest over lowest; the median error that is left when the middle of each list is known
    exactly: 0.6745 times the pooled standard deviation of the logarithms inside the lists (normal scatter assumed)."""
    dof = sum(len(b) - 1 for b in lists)
    s2 = sum((math.log(x) - st.fmean(map(math.log, b))) ** 2 for b in lists for x in b) / dof
    return len(lists), st.median(b[-1] / b[0] for b in lists), math.exp(0.6744898 * math.sqrt(s2)) - 1


COMPARE = [  # Ukrainian records against US prices of the same kind; what keeps the comparison from being clean
    ("shell-and-tube exchanger, up to about 25 bar", lambda r: r["family"] == "shell-and-tube exchanger" and not has(r, "high pressure") and r.get("service") != "high pressure" and not r.get("size_doubt"),
     "UA: mostly catalogue heaters for water and steam, brass or carbon steel tubes; US: process exchangers with stainless tubes, from two design reports"),
    ("plate exchanger, stainless plates", lambda r: r["family"] == "plate exchanger" and "nickel" not in r["material"], "US: three prices of one report of 1999"),
    ("tank without pressure, carbon steel", lambda r: r["family"] == "storage tank" and "carbon" in r["material"], "US: mostly EPA prices, with the installation taken out by an average factor"),
    ("air receiver", lambda r: r["family"] == "pressure vessel" and has(r, "air receiver"), "the same duty; the two US prices are from one report, their pressure is not printed"),
    ("pressure vessel, carbon steel, without air receivers", lambda r: r["family"] == "pressure vessel" and by_volume(r) and r["material"].startswith("carbon steel") and "clad" not in r["material"]
     and not has(r, "air receiver", "stainless internals"), "UA: 6 to 20 bar; US: EPA vessels without a printed pressure and one ammonia vessel"),
    ("compressor for air or CO2, by motor power", lambda r: r["family"] == "compressor" and r["size"]["unit"] in ("hp", "kW") and not has(r, "piston"), "UA: packaged screw machines at 8 to 14 bar; US: three plant air compressors of one report"),
]


def compare(test):
    ua = [(size(r), usd_2025(r)) for r in TENDERS if test(r) and r["tender"]["country"] == "UA"]
    us = [(size(r), usd_2025(r)) for r in [*PRICES, *(t for t in TENDERS if t["tender"]["country"] == "US")] if r["currency"] == "USD" and test(r)]
    if min(len(ua), len(us)) < 2:
        return None
    lo, hi = max(min(x for x, _ in g) for g in (ua, us)) / 2, min(max(x for x, _ in g) for g in (ua, us)) * 2
    ua, us = ([p for p in g if lo <= p[0] <= hi] for g in (ua, us))
    if min(len(ua), len(us)) < 2:
        return None
    b = slope([ua, us])
    level = [st.fmean(math.log(y) - b * math.log(x) for x, y in g) for g in (ua, us)]
    left = [math.log(y) - b * math.log(x) - m for g, m in zip((ua, us), level) for x, y in g]
    dof = len(left) - 3
    s = math.sqrt(sum(e * e for e in left) / dof) if dof > 0 else float("nan")
    return {"n": (len(ua), len(us)), "sizes": (lo, hi), "slope": b, "factor": math.exp(level[0] - level[1]), "error_of_factor": math.exp(s * math.sqrt(1 / len(ua) + 1 / len(us)))}


def problems():
    out = []
    for r in TENDERS:
        t, name = r["tender"], r["id"]
        each = r["price"] / r["units_in_price"] / t["rate_to_USD"]
        checks = {"price_each_USD": abs(each - t["price_each_USD"]) <= 0.02 + 1e-6 * each,
                  "rate": (t["rate_to_USD"] == 1) == (r["currency"] == "USD"),
                  "year": str(r["year"]) == r["price_date"][:4],
                  "bids": t["bids_net"] == sorted(t["bids_net"]) and (t["portal"] != "Prozorro" or len(t["bids_net"]) == t["bidders"]),
                  "link": t["link"].startswith("https://") and t["number"].split(" ")[0] in t["link"],
                  "price against the bids": not (t["bids_net"] and t["bids_cover"] == "the priced item") or r["price"] <= t["bids_net"][-1] * 1.001}
        out += [f"{name}: {k}" for k, ok in checks.items() if not ok]
    return out


def main():
    if "--list" in sys.argv:
        for r in TENDERS:
            t = r["tender"]
            print(f"{r['id']}: {r['size']['value']:g} {r['size']['unit']}, {r['units_in_price']} x {r['price_each']:,.2f} {r['currency']} on {r['price_date']} "
                  f"= {t['price_each_USD']:,.0f} USD, {usd_2025(r):,.0f} USD of 2025; {t['bidders']} bids; {t['link']}")
        return
    print("Ukrainian prices by kind: prices (buyers), sizes, slope, USD of 2025 at the middle size: lowest, median, highest")
    for name, _, _ in KINDS:
        rows = of_kind(name)
        points = [(size(r), usd_2025(r)) for r in rows]
        head = f"  {name}: {len(rows)} ({len({r['tender']['buyer_code'] for r in rows})}), {min(points)[0]:g} to {max(points)[0]:g} {rows[0]['size_SI']['unit']}"
        m = moved_to_middle(points)
        print(head + (f"; slope {m[0]:.2f}; at {m[1]:.3g}: {m[2][0]:,.0f}, {st.median(m[2]):,.0f}, {m[2][-1]:,.0f}" if m else f"; not moved; {min(y for _, y in points):,.0f} to {max(y for _, y in points):,.0f} USD"))
    for title, lists_of in (("Bids for one and the same contract", bid_lists), ("The same size and pressure in different contracts", bought_again)):
        print(f"{title}: groups, highest over lowest (median), median error that is left")
        everything = []
        for name, _, _ in KINDS:
            lists = lists_of(name)
            everything += lists
            if lists:
                n, ratio, far = spread(lists)
                print(f"  {name}: {n}, {ratio:.2f}, {far:.0%}")
        n, ratio, far = spread(everything)
        print(f"  all: {n}, {ratio:.2f}, {far:.0%}")
    print("Ukrainian against US prices, both in USD of 2025: factor (its own error), prices UA and US, sizes, slope")
    for name, test, caution in COMPARE:
        c = compare(test)
        print(f"  {name}: " + (f"{c['factor']:.2f} (x/ {c['error_of_factor']:.2f}), {c['n'][0]} and {c['n'][1]}, {c['sizes'][0]:.3g} to {c['sizes'][1]:.3g}, {c['slope']:.2f}. " if c else "cannot be told, too few prices. ") + caution)
    bad = problems()
    if bad:
        sys.exit("\n".join(bad))
    print(f"{len(TENDERS)} prices, no problems")


if __name__ == "__main__":
    main()
