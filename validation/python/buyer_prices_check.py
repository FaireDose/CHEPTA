"""Independent check of buyer-prices.json and buyer-price-test.json (decision 2026-12-25-15): records against the printed totals, results by formulas
written again, without buyer_prices.py. Standard library: python3 validation/python/buyer_prices_check.py"""
import json
import pathlib
import statistics
import sys

COST = pathlib.Path(__file__).resolve().parents[2] / "validation/data/cost"
read = lambda f: json.loads((COST / f).read_text())
book, out, bids, ix = read("buyer-prices.json"), read("buyer-price-test.json"), read("co2-compressor-bids.json"), read("indexes.json")["series"]
old, sources = read("steel-and-tanks-index.json")["series"]["WPU1072"], read("sources.json")["sources"]
bad = []


def need(ok, text):
    if not ok:
        bad.append(text)


near = lambda a, b, tol=1e-3: abs(a - b) <= tol * abs(b)
trays = [r for r in book["prices"] if r["list"] == "trays only"]
need(len(trays) == 12 and sum(r["units_in_price"] for r in trays) == 123, "12 lines, 123 trays")
need(round(sum(r["tender"]["price_printed"] for r in trays), 2) == book["checks"]["contract_total_with_tax_USD"], "the lines do not add up to the contract")
need(near(19939.05 / 104942.37, book["checks"]["tax"]["rate"], 1e-4), "tax rate")
need(len({r["id"] for r in book["prices"]}) == len(book["prices"]), "an id twice")
for r in book["prices"]:
    need(r["source"] in sources, r["id"] + ": source")
    need(near(r["price_each"] * r["units_in_price"], r["price"], 1e-5), r["id"] + ": price of one")
    need(not {"supplier", "contact", "person"} & (r.keys() | r["tender"].keys()), r["id"] + ": supplier or person")
for r in trays:
    each = r["tender"]["price_printed"] / r["units_in_price"]
    need(abs(each * 100 - round(each * 100)) < 1e-6, r["id"] + ": the printed price of one tray is not whole cents")
    need(near(r["price"], r["tender"]["price_printed"] / 1.19, 1e-6), r["id"] + ": net price")

done = {r["id"]: r for r in out["trays"]["rows"]}
errors = []
for r in trays:
    ft = r["size"]["value"]
    calc = 4.7 * ft ** 1.55 * (0.6 / 0.3048) * 1638.2 / 280 * ix["WPU1072"]["annual_mean"]["2025"] / ix["WPU1072"]["annual_mean"]["2018"]
    real = r["tender"]["price_printed"] / 1.19 / r["units_in_price"] * ix["WPU1072"]["annual_mean"]["2025"] / old["2006"]
    e = calc / real - 1
    errors.append(e)
    need(abs(done[r["id"]]["error"] - e) < 1e-3 and done[r["id"]]["inside"] == (-0.375 <= e <= 1.5), f"{r['id']}: {e} against {done[r['id']]['error']}")
need(abs(out["trays"]["median_error"] - statistics.median(errors)) < 1e-3 and out["trays"]["verdict"].startswith("no verdict"), "median or verdict")
need(all(abs(a - (2.8 * (1 + e) - 1)) < 3e-3 for a, e in zip(out["trays"]["after_the_run"]["bubble_cap_factor_1.8"]["errors"], errors)), "bubble caps")

machine = out["co2_compressor"]
line = 9.15e6 * 1.13 * (bids["machine"]["shaft_power_kW"] / 11500) ** 0.69
need(near(machine["line_USD_2020"], line, 1e-6), "compressor line")
printed = [b["price_USD"] for b in bids["bids"]] + [10200000]
need(all(r["bid_USD"] == p and abs(r["error"] - (line / p - 1)) < 1e-3 for r, p in zip(machine["rows"], printed)) and len(machine["rows"]) == 4, "bids")
gas = next(r for r in book["prices"] if r["id"] == "co18-gc-8")
need(near(gas["tender"]["price_each_USD"], 5516875849 / 2908.7, 1e-6) and out["whole_equipment"][0]["compared"] is False, "Colombian compressor")
need(all(r["price"] > 0 and r["buyer"] and r["number"] for r in book["price_without_size"]), "prices without a size")
print("\n".join(bad) or "no differences")
sys.exit(bool(bad))
