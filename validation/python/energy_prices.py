"""Prices of electricity and natural gas for industry, by country (docs/decisions/2026-12-29-02-germany-and-energy-prices.md).

  python3 validation/python/energy_prices.py            check: src/data/energy-prices.json agrees with the printed values and with the named prices
  python3 validation/python/energy_prices.py --write    calculate src/data/energy-prices.json from validation/data/cost/energy-prices.json
  python3 validation/python/energy_prices.py --fetch    read the statistics again from their official addresses into validation/data/cost/energy-prices.json
                                                        (needs curl, and openpyxl for the British tables), then --write

Once a year, in November, when Eurostat has the second half of the last year for all countries: set LAST below to the new year, run --fetch, look at what changed
(git diff), set the euro rate of that year in src/data/cost.json first (its own script), and correct the dates in sources.json.
The rule for the sizes, taxes and missing values: validation/data/cost/energy-prices-rule.json, written before the prices were read.
"""
import csv
import html
import io
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
RAW, OUT = ROOT / "validation/data/cost/energy-prices.json", ROOT / "src/data/energy-prices.json"
RULE = json.loads((ROOT / "validation/data/cost/energy-prices-rule.json").read_text())
SRC = json.loads((ROOT / "validation/data/cost/sources.json").read_text())["sources"]
EUR = json.loads((ROOT / "src/data/cost.json").read_text())["usd_per_eur"]["annual_mean"]
LAST = 2025
YEARS = [LAST - 2, LAST - 1, LAST]
API = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/"
SETS = {"electricity": "nrg_pc_205", "gas": "nrg_pc_203"}
SIZES = {"medium": "medium plant", "large": "large plant"}
MMBTU_PER_MWH = 3.6 / 1.05505585262
UK = "https://www.gov.uk/government/statistical-data-sets/international-industrial-energy-prices"
UK_SHEETS = {"electricity": ("table_541", {"medium": "5.4.2 (Medium incl tax)", "large": "5.4.4 (Very Large incl tax)"}),
             "gas": ("table_581", {"medium": "5.8.3 (Large incl tax)"})}      # its "large" gas user is Eurostat's 100,000 to 999,999 GJ; it has no larger one
NAMES = {"EU27_2020": "European Union, 27 countries", "XK": "Kosovo", "TR": "Turkey", "MK": "North Macedonia", "BA": "Bosnia and Herzegovina"}


# ------------------------------------------------------------------ reading the official addresses
def get(url):
    """With curl, under its own name."""
    return subprocess.run(["curl", "-sSfL", "--max-time", "90", url], check=True, capture_output=True).stdout


def cells(page):
    """The rows of the tables of an EIA page, as text."""
    rows = re.findall(r"(?is)<tr[^>]*>(.*?)</tr>", page)
    return [[re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", c))).strip() for c in re.findall(r"(?is)<t[dh][^>]*>(.*?)(?=<t[dh]|\Z)", r)] for r in rows]


def fetch():
    import openpyxl
    names = dict(line.split("\t")[:2] for line in get(API + "codelist/ESTAT/GEO?format=TSV&lang=en").decode().splitlines() if "\t" in line)
    halves = [f"{y}-S{s}" for y in YEARS for s in (1, 2)] + [f"{LAST + 1}-S1"]
    out = {"_about": "Printed values of official statistics, read by validation/python/energy_prices.py --fetch: do not edit. Eurostat in EUR per kWh, [value, flag] for each half-year: "
                     "e estimated, p provisional, b break in the series, C secret; 0 means no customer of this size. The United States and the United Kingdom as their own statistics print them.",
           "last_year": LAST, "halves": halves, "eurostat": {}, "updated": {}}
    for what, name in SETS.items():
        rows = csv.DictReader(io.StringIO(get(f"{API}data/{name}?startPeriod={halves[0]}&endPeriod={halves[-1]}&format=SDMX-CSV").decode()))
        bands = {RULE["sizes"][long][what]: short for short, long in SIZES.items()}
        for r in rows:
            if (r["tax"], r["currency"], r["unit"]) != ("X_VAT", "EUR", "KWH") or r["nrg_cons"] not in bands or r["geo"] == "EA":
                continue
            out["updated"][what] = r["LAST UPDATE"]
            place = out["eurostat"].setdefault(r["geo"], {"name": NAMES.get(r["geo"], names[r["geo"]].strip()), "electricity": {}, "gas": {}})
            place[what].setdefault(bands[r["nrg_cons"]], {})[r["TIME_PERIOD"]] = [float(r["OBS_VALUE"]) if r["OBS_VALUE"] else None, r["OBS_FLAG"] + r["CONF_STATUS"]]
    out["eurostat"] = dict(sorted(out["eurostat"].items(), key=lambda x: (x[0] != "EU27_2020", x[1]["name"])))

    # United States: cents per kWh, dollars per thousand cubic feet, Btu per cubic foot
    number = lambda t: float(t.replace(",", "")) if re.fullmatch(r"[\d,.]+", t) else None
    us = {"electricity": {}, "gas": {}, "heat": {}, "states": {}}
    for r in cells(get("https://www.eia.gov/electricity/annual/html/epa_02_04.html").decode("utf8", "replace")):
        if r and r[0] in map(str, YEARS) and r[0] not in us["electricity"]:
            us["electricity"][r[0]] = number(r[3])          # the first block is the total electric industry
    states = {}
    for r in cells(get("https://www.eia.gov/electricity/annual/html/epa_02_10.html").decode("utf8", "replace")):
        if len(r) == 11 and number(r[5]) is not None and "Total" not in r[0]:
            states[r[0]] = number(r[5])                     # residential, commercial, industrial ...: this year and the year before
    regions = {"New England", "Middle Atlantic", "East North Central", "West North Central", "South Atlantic", "East South Central", "West South Central", "Mountain",
               "Pacific Contiguous", "Pacific Noncontiguous", "Contiguous U.S."}
    us["states"]["electricity"] = {k: v for k, v in states.items() if k not in regions}
    gas = {}
    for key, page in (("gas", "ng_pri_sum_a_EPG0_PIN_DMcf_a"), ("heat", "ng_cons_heat_a_EPG0_VGTH_btucf_a")):
        # tables inside tables: the cells one after the other, name, six years, "1997-2025"
        text = re.sub(r"(?is)<(script|style).*?</\1>", "", get(f"https://www.eia.gov/dnav/ng/{page}.htm").decode("utf8", "replace"))
        words = [w for w in (html.unescape(x).strip() for x in re.split(r"<[^>]+>", text)) if w]
        at = words.index(str(LAST))
        if words[at - 5:at + 1] != [str(y) for y in range(LAST - 5, LAST + 1)]:
            raise SystemExit(f"EIA, {page}: the last column is not {LAST}")
        for i, w in enumerate(words):
            if re.fullmatch(r"(19|20)\d\d-" + str(LAST), w):
                name, values = words[i - 7], words[i - 6:i]
                if name == "U.S.":
                    us[key] = {str(y): number(v) for y, v in zip(YEARS, values[-3:])}
                elif key == "gas" and number(values[-1]) is not None:
                    gas[name] = number(values[-1])
    us["states"]["gas"] = gas
    out["us"] = us

    # United Kingdom: pence per kWh; the address of the workbook changes with each edition
    page, uk = get(UK).decode(), {}
    for what, (table, sheets) in UK_SHEETS.items():
        book = openpyxl.load_workbook(io.BytesIO(get(re.search(rf"https://assets[^\"\\]*{table}\.xlsx", page)[0])), read_only=True, data_only=True)
        for size, sheet in sheets.items():
            rows = list(book[sheet].iter_rows(values_only=True))
            head = next(r for r in rows if r[0] == "Year")
            col = head.index("United Kingdom")
            uk.setdefault(what, {})[size] = {f"{r[0]}-S{1 if r[1].startswith('Jan') else 2}": round(r[col], 6) for r in rows if isinstance(r[0], int) and r[0] >= YEARS[0]}
    out["uk"] = uk
    rates = csv.DictReader(io.StringIO(get(f"{API}data/ert_bil_eur_a/A.AVG.NAC.GBP?startPeriod={YEARS[0]}&endPeriod={LAST}&format=SDMX-CSV").decode()))
    out["gbp_per_eur"] = {r["TIME_PERIOD"]: float(r["OBS_VALUE"]) for r in rates}
    # one country to a line, so that a change next year can be read
    text = json.dumps(out, ensure_ascii=False, indent=1)
    text = re.sub(r"\[\s+([^\[\]{}]*?)\s+\]", lambda m: "[" + re.sub(r"\s*\n\s*", " ", m[1]) + "]", text)
    RAW.write_text(re.sub(r"\{\s+([^{}]*?)\s+\}", lambda m: "{" + re.sub(r"\s*\n\s*", " ", m[1]) + "}", text) + "\n")


# ------------------------------------------------------------------ the table CHEPTA ships
def shipped(raw):
    half = f"{LAST + 1}-S1"

    def series(by, f):
        """[three years, first half of the next one] per MWh; None where one half is missing, secret or 0. The second item: which of them hold an estimated or provisional value or a break in the series."""
        ok = lambda t: by.get(t) and by[t][0] and "C" not in by[t][1]
        flag = lambda ts: "".join(sorted({c for t in ts for c in by[t][1] if c in "bep"}))
        values, flags = [], []
        for ts in [[f"{y}-S1", f"{y}-S2"] for y in YEARS] + [[half]]:
            good = all(ok(t) for t in ts)
            values.append(float(f"{f * sum(by[t][0] for t in ts) / len(ts):.6g}") if good else None)
            flags.append(flag(ts) if good else "")
        return None if not any(v is not None for v in values) else {"values": values, **({"flags": flags} if any(flags) else {})}

    rows = []
    us = raw["us"]
    gas = lambda v, heat: float(f"{v / (heat / 1000) * MMBTU_PER_MWH:.6g}")
    heat = us["heat"]
    rows.append({"code": "US", "place": "United States", "currency": "USD",
                 "electricity": {"all": {"values": [round(us["electricity"][str(y)] * 10, 6) for y in YEARS] + [None]}},
                 "gas": {"all": {"values": [gas(us["gas"][str(y)], heat[str(y)]) for y in YEARS] + [None]}},
                 "sources": {"electricity": "eia-epa-2-4", "gas": "eia-ng-industrial"}})
    for what in SETS:
        s = us["states"][what]
        low, high = min(s, key=s.get), max(s, key=s.get)
        f = (lambda v: float(f"{v * 10:.6g}")) if what == "electricity" else (lambda v: gas(v, heat[str(LAST)]))
        rows[0][what]["all"]["states"] = [[low, f(s[low])], [high, f(s[high])]]
    for code, p in raw["eurostat"].items():
        entry = {"code": "EU" if code == "EU27_2020" else code, "place": p["name"], "currency": "EUR"}
        for what in SETS:
            entry[what] = {k: v for k, v in ((size, series(p[what].get(size, {}), 1000)) for size in SIZES) if v}
        entry["sources"] = {"electricity": "eurostat-nrg-pc-205", "gas": "eurostat-nrg-pc-203"}
        if entry["electricity"] or entry["gas"]:
            rows.append(entry)
    uk = {"code": "UK", "place": "United Kingdom", "currency": "GBP", "sources": {"electricity": "desnz-qep-5-4", "gas": "desnz-qep-5-8"}}
    for what in SETS:
        uk[what] = {size: series({t: [v, ""] for t, v in by.items()}, 10) for size, by in raw["uk"].get(what, {}).items()}
    rows.append(uk)
    rows[2:] = sorted(rows[2:], key=lambda r: r["place"])
    names = sorted({s for r in rows for s in r["sources"].values()} | {"eurostat-ert-bil-eur-a"})
    return {"_about": "Written by validation/python/energy_prices.py --write from validation/data/cost/energy-prices.json: do not edit. Prices of electricity and natural gas for industry by country, "
                      "money per MWh; gas by its gross heat content. values: the three years, then the first half of the next year; null: missing, secret, or no customer of this size. flags: e estimated, p provisional, b break in the series.",
            "year": LAST, "columns": [*map(str, YEARS), f"first half of {LAST + 1}"],
            "usd": {"USD": 1, "EUR": EUR[str(LAST)], "GBP": float(f"{EUR[str(LAST)] / raw['gbp_per_eur'][str(LAST)]:.6g}")},
            "sizes": {"all": {"electricity": "average of all industrial customers", "gas": "average of all industrial customers"},
                      "medium": {"electricity": "2,000 to 19,999 MWh a year", "gas": "28,000 to 278,000 MWh a year (100,000 to 999,999 GJ)"},
                      "large": {"electricity": "70,000 to 149,999 MWh a year", "gas": "278,000 to 1.1 million MWh a year (1 to 4 million GJ)"}},
            "rows": rows, "sources": {n: {"citation": SRC[n]["citation"], "link": SRC[n]["link"]} for n in names}}


def main():
    if "--fetch" in sys.argv:
        fetch()
    raw = json.loads(RAW.read_text())
    new = shipped(raw)
    lines = json.dumps(new, ensure_ascii=False, indent=1)
    lines = re.sub(r"\[\s+([^\[\]{}]*?)\s+\]", lambda m: "[" + re.sub(r"\s*\n\s*", " ", m[1]) + "]", lines) + "\n"
    if "--write" in sys.argv or "--fetch" in sys.argv:
        OUT.write_text(lines)
    problems = [] if OUT.exists() and OUT.read_text() == lines else ["src/data/energy-prices.json is out of date: run with --write"]
    # the named prices of the running cost are the same statistics, read by hand on another day
    by = {r["code"]: r for r in new["rows"]}
    for s in json.loads((ROOT / "src/data/operating-cost.json").read_text())["suggested"]:
        what = {"electricity": "electricity", "fuel": "gas"}.get(s["what"])
        if what and s["year"] == LAST:
            row = by[s["id"].split("-")[1].upper()][what]
            ours, named = row.get("medium", row.get("all"))["values"][2], s["price"] * {"kWh": 1000, "GJ": 3.6}[s["per"]]
            if abs(ours / named - 1) > 2e-3:
                problems.append(f"{s['id']}: {named} per MWh, the table has {ours}")
    print("\n".join(problems) or f"{len(new['rows'])} places, all agree")
    sys.exit(bool(problems))


if __name__ == "__main__":
    main()
