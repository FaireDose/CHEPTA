"""Independent check of western_europe_prices.py: the same rule (Part 1 of docs/decisions/2026-12-25-10-western-europe-prices.md) written a second
time, from the records, the index and the shop rates only. Nothing is imported from the first script or from price_test.py.

It repeats the money, the three nearest prices, the inside counts, the verdicts, each factor inside Western Europe and the level rule, and compares them with
western-europe-test.json. It also counts how far the countries lie apart. The built-up prices are only checked for their errors against the records. Python, no network, about a second:
python3 validation/python/western_europe_prices_check.py
"""
import json
import math
import pathlib
import statistics

COST = pathlib.Path(__file__).resolve().parents[1] / "data" / "cost"
read = lambda n: json.loads((COST / n).read_text())
prices, stored, ix = read("western-europe-prices.json")["prices"], read("western-europe-test.json"), read("indexes.json")
rate = ix["usd_per_eur"]["annual_mean"]["2025"]
ALWAYS_ERECTED = ("heat stores", "boilers from 2 MW, gas", "boilers from 2 MW, wood", "steam turbines")
EXP = {"pumps": 0.8, "air compressors": 0.6, "blowers": 0.6, "boilers": 0.6, "steam turbines": 0.6}
bad = []


def money(r):
    v = r["price"] / r["units_in_price"]
    if r["index"]:
        s = ix["series"][r["index"]]["annual_mean"]
        v *= s["2025"] / s[str(min(2025, int(r["price_date"][:4])))]
    return v * rate


def flow(r):
    for f in ("size_SI", "size_2"):
        if r.get(f, {}).get("unit") == "m3/h":
            return r[f]["value"]


def members(name):
    if name == "pumps, by flow":
        return [(r["id"], flow(r), money(r), r["tender"]["buyer_code"], r["tender"]["country"], r["erected"]) for r in prices if r["family"] == "pump" and flow(r)]
    return [(r["id"], r["size_SI"]["value"], money(r), r["tender"]["buyer_code"], r["tender"]["country"], r["erected"]) for r in prices if r["group"] == name]


def line(pts):
    """Least squares through the logarithms, by the plain sums."""
    x, y = [math.log(p[1]) for p in pts], [math.log(p[2]) for p in pts]
    n, sx, sy = len(x), sum(x), sum(y)
    return (n * sum(a * b for a, b in zip(x, y)) - sx * sy) / (n * sum(a * a for a in x) - sx * sx)


def close(what, a, b, tol=1e-4):  # the first script starts from the price per unit rounded to cents, this one from the total
    if a is None or b is None:
        ok = a is b
    else:
        ok = abs(a - b) <= tol * max(1, abs(b))
    if not ok:
        bad.append(f"{what}: {a} here, {b} stored")


def pooled(a, b):
    """Common slope of two groups from the sums inside each group; factor a over b, over the sizes both have, within a factor of 2."""
    low, high = max(min(p[1] for p in a), min(p[1] for p in b)) / 2, min(max(p[1] for p in a), max(p[1] for p in b)) * 2
    a, b = ([(math.log(p[1]), math.log(p[2])) for p in g if low <= p[1] <= high] for g in (a, b))
    top = bottom = 0
    mean = []
    for g in (a, b):
        mx, my = statistics.fmean(x for x, _ in g), statistics.fmean(y for _, y in g)
        top += sum((x - mx) * (y - my) for x, y in g)
        bottom += sum((x - mx) ** 2 for x, _ in g)
        mean.append((mx, my))
    k = top / bottom
    return math.exp((mean[0][1] - k * mean[0][0]) - (mean[1][1] - k * mean[1][0])), len(a), len(b)


def exponent(name):
    return next((e for k, e in EXP.items() if name.startswith(k)), 0.7)


def fitted(pts, fallback):
    """The slope of the prices when there are at least three that span a factor of 3, else the exponent of the table."""
    sizes = [p[1] for p in pts]
    return line(pts) if len(pts) >= 3 and max(sizes) / min(sizes) >= 3 * (1 - 1e-12) else fallback


def errors(pts, key, fallback):
    out = {}
    for p in pts:
        rest = [q for q in pts if q[key] != p[key]]
        if not rest or p[1] < min(q[1] for q in rest) / 2 or p[1] > max(q[1] for q in rest) * 2:
            out[p[0]] = None
            continue
        k = fitted(rest, fallback)
        three = sorted(rest, key=lambda q: (max(q[1] / p[1], p[1] / q[1]), q[0]))[:3]
        product = math.prod(q[2] * (p[1] / q[1]) ** k for q in three)
        out[p[0]] = product ** (1 / len(three)) / p[2] - 1
    return out


inside = lambda e: sum(-0.375 - 1e-9 <= x <= 1.5 + 1e-9 for x in e.values() if x is not None)
calculated = lambda e: sum(x is not None for x in e.values())
seen, kinds = 0, []
for t in stored["tests"]:
    name, pts = t["group"], members(t["group"])
    judged = [p for p in pts if name in ALWAYS_ERECTED or not p[5]]
    res = {}
    for block, use, key in (("judged", judged, 3), ("all", pts, 3), ("country_out", judged, 4), ("country_out_all", pts, 4)):
        res[block] = mine = errors(use, key, exponent(name))
        theirs = {r["id"]: r["error"] for r in t[block]["rows"]}
        if mine.keys() != theirs.keys():
            bad.append(f"{name}, {block}: other prices")
        for i in mine:
            close(f"{name}, {block}, {i}", mine[i], theirs.get(i))
            seen += 1
        close(f"{name}, {block}: inside", inside(mine) if calculated(mine) else None, t[block].get("inside"))
    n, buyers = calculated(res["judged"]), len({p[3] for p in judged})
    verdict = "not testable" if n < 5 or buyers < 2 else "passes" if inside(res["judged"]) >= 0.8 * n else "fails"
    m, lands = calculated(res["country_out"]), len({p[4] for p in judged})
    level = verdict == "passes" and lands > 1 and m >= 5 and inside(res["country_out"]) >= 0.8 * m
    if (verdict, level) != (t["verdict"], t["level"]):
        bad.append(f"{name}: {verdict}, level {level} here")
    # the factors of the countries, each against the rest, and how far those with three or more prices lie apart (the second half of the level rule)
    factors = {}
    for r in stored["levels"]:
        if r["group"] == name and r["against"].startswith("the rest"):
            f, a, b = pooled([p for p in pts if p[4] == r["country"]], [p for p in pts if p[4] != r["country"]])
            close(f"{name}, {r['country']} over the rest", f, r["factor"])
            if [a, b] != r["n"]:
                bad.append(f"{name}, {r['country']}: {a}, {b} prices")
            if a >= 3:
                factors[r["country"]] = f
    apart = max(factors.values()) / min(factors.values()) if len(factors) > 1 else None
    kinds.append((name, verdict, level, apart))

# built up: the errors against the prices of the records
for r in stored["built_up"]:
    close(r["id"] + ": error", r["calculated_EUR"] / r["real_EUR"] - 1, r["error"])
    p = next(p for p in prices if p["id"] == r["id"])
    close(r["id"] + ": real price", p["price"] / p["units_in_price"], r["real_EUR"], 1e-3)

if __name__ == "__main__":
    print(f"{len(prices)} records, {seen} calculated or refused prices repeated, {len(stored['tests'])} kinds")
    for name, verdict, level, apart in kinds:
        if verdict != "not testable":
            print(f"{name}: {verdict}; the prices of one country follow from the others: {'yes' if level else 'no'}; countries apart by a factor of {f'{apart:.2f}' if apart else '-'} (at most 1.50 for one level)")
    print("\n".join(bad) or "no differences")
    raise SystemExit(bool(bad))
