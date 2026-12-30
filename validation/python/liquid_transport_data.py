"""
Measured thermal conductivities and viscosities of liquid mixtures, to test the mixing rules of the tube side
(proposal 0031, step B1; docs/decisions/2026-12-29-10-tube-side.md).

    python validation/python/liquid_transport_data.py ThermoML.v2020-09-30.tgz --write   # the conductivity sets → validation/data/transport/
    python validation/python/liquid_transport_data.py ThermoML.v2020-09-30.tgz --viscosity FILE.json   # all viscosity sets, to a file of your own
    python validation/python/liquid_transport_data.py ThermoML.v2020-09-30.tgz --viscosity --write     # → validation/data/transport/liquid_viscosity.json
    node validation/liquid_transport_check.mjs [FILE.json]                                # the deviations of the rules, with CHEPTA's records

Source: the bulk file of the NIST TRC ThermoML Archive (doi 10.18434/mds2-2422, open license), every liquid set of two or
more components that are all in CHEPTA. Values as stored in the record, nothing converted; T in K, conductivity in W/(m K),
viscosity in Pa s. The sets read from articles by hand (kind "article" in the stored file) are kept as they stand.
Needs the chemicals library (the InChI of each component). About half a minute.
"""
import argparse
import json
import re
import sys
import tarfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
import thermoml_read  # noqa: E402

OUT = ROOT / "validation" / "data" / "transport" / "liquid_conductivity.json"
OUT_MU = OUT.with_name("liquid_viscosity.json")
WANT = {"k": ("Thermal conductivity", "Thermal conductivity"), "mu": ("Viscosity, Pa", "Viscosity")}


def inchis():
    from chemicals import search_chemical
    comps = json.loads((ROOT / "src/data/components.json").read_text())["components"]
    out = {}
    for cid, c in comps.items():
        try:
            out[search_chemical(c["cas"]).InChI] = cid
        except ValueError:
            pass   # not in the library: no set of it is found
    return out


def sets_of(job):
    data, what, ids = job
    try:
        rec = thermoml_read.parse(data)
    except Exception:
        return []   # a record the reader cannot parse (the bulk file has a few)
    out = []
    for s in rec["sets"]:
        prop = next((k for k, v in s["properties"].items() if (v["name"] or "").startswith(WANT[what][1])), None)
        members = [ids.get((rec["compounds"][n]["inchi"] or "").replace("InChI=1S/", "")) for n in s["components"]]
        if prop is None or len(members) < 2 or None in members or s["phases"][0] != "Liquid":
            continue
        place = {n: i for i, n in enumerate(s["components"])}
        T_var = next((v for v, d in s["variables"].items() if d["type"].startswith("Temperature")), None)
        P_var = next((v for v, d in s["variables"].items() if d["type"].startswith("Pressure")), None)
        T_const = next((c["value"] for c in s["constraints"] if c["type"].startswith("Temperature")), None)
        basis, rows = None, []
        for r in s["rows"]:
            fr = [None] * len(members)
            for d, value in [(d, r["v" + v]) for v, d in s["variables"].items()] + [(c, c["value"]) for c in s["constraints"]]:
                if d["type"] in ("Mole fraction", "Mass fraction"):
                    fr[place[d["compound"]]] = value
                    basis = d["type"].split()[0].lower()
            if fr.count(None) != 1 or (P_var and r["v" + P_var] > 1000):
                continue   # molalities and the like, or above 10 bar
            fr[fr.index(None)] = round(1 - sum(f for f in fr if f is not None), 6)
            rows.append([r["v" + T_var] if T_var else T_const, *fr[:-1], r["p" + prop]])
        if rows:
            c = rec["citation"]
            who = ", ".join(re.sub(r"\[.*?\]", "", a) for a in c["authors"])
            out.append({"kind": "thermoml", "doi": c["doi"], "citation": f"{who}, {c['title']}, {c['journal']} {c['volume']} ({c['year']}) {c['pages']}",
                        "components": members, "basis": basis, "rows": rows})
    return out


def read(tgz, what):
    ids = {k: v for k, v in inchis().items()}
    needle = WANT[what][0].encode()
    jobs = []
    with tarfile.open(tgz) as tar:
        for m in tar:
            if m.name.endswith(".xml"):
                data = tar.extractfile(m).read()
                if needle in data:
                    jobs.append((data, what, ids))
    with ProcessPoolExecutor(4) as pool:
        found = [s for part in pool.map(sets_of, jobs, chunksize=8) for s in part]
    return sorted(found, key=lambda s: (s["doi"], s["components"]))


def dump(doc):
    head = {k: v for k, v in doc.items() if k != "sets"}
    lines = [json.dumps(s, ensure_ascii=False) for s in doc["sets"]]
    return json.dumps(head, ensure_ascii=False, indent=1)[:-2] + ',\n "sets": [\n  ' + ",\n  ".join(lines) + "\n ]\n}\n"


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("tgz")
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--viscosity", nargs="?", const="")
    a = ap.parse_args()
    if a.viscosity is not None:
        found = read(a.tgz, "mu")
        if a.viscosity:
            Path(a.viscosity).write_text(json.dumps({"sets": found}))
        else:
            # left out: rows without a temperature, and one article whose temperatures are plainly Celsius typed as kelvin (20 to 100)
            for s in found:
                s["rows"] = [r for r in s["rows"] if r[0] is not None and r[0] > 100]
            found = [s for s in found if s["rows"]]
            doc = json.loads(OUT_MU.read_text())
            doc["sets"] = found + [s for s in doc["sets"] if s["kind"] != "thermoml"]
            if a.write:
                OUT_MU.write_text(dump(doc))
            elif dump(doc) != OUT_MU.read_text():
                sys.exit("the stored file differs; --write updates it")
        print(len(found), "sets,", sum(len(s["rows"]) for s in found), "values")
    else:
        found = read(a.tgz, "k")
        doc = json.loads(OUT.read_text())
        doc["sets"] = found + [s for s in doc["sets"] if s["kind"] != "thermoml"]
        print(len(found), "sets,", sum(len(s["rows"]) for s in found), "values from the archive")
        if a.write:
            OUT.write_text(dump(doc))
        elif dump(doc) != OUT.read_text():
            sys.exit("the stored file differs; --write updates it")
