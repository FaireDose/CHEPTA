"""The data files of the water + triethylene glycol fit (the maintainer, 2026-12-03, "fit it"; decision
docs/decisions/2026-12-02-04-teg-eo-water.md), written from the NIST TRC ThermoML Archive records (NIST open license)
with thermoml_read.py, the values as stored; nothing typed by hand.

  - Aniya et al., Fluid Phase Equilib. 405 (2015) 132-140, doi 10.1016/j.fluid.2015.07.030: sets 7 (bubble T) and 8
    (vapour y) at 53.33, 66.66, 79.99 and 95.99 kPa: one isobaric file per pressure (T-x-y where the vapour
    compositions pass the point test of thermodynamic consistency, else T-x);
  - Chouireb et al., J. Chem. Eng. Data 63 (2018) 2394-2401, doi 10.1021/acs.jced.7b00945: set 6 (bubble T) at 50, 70
    and 100 kPa: one isobaric T-x file per pressure;
  - Mostafazadeh et al., J. Chem. Eng. Data 54 (2009) 876-881, doi 10.1021/je800675u: sets 1 and 2 at 85 kPa: a check
    file only, left out of the fit by the maintainer's decision (it lies 21.6 K on average from the curve pooled with the
    other two sets, against its stated 2.7 K).

    python validation/python/water_teg_files.py --cache DIR      # DIR: the ThermoML records (downloaded if missing)

Writes validation/data/water_triethylene-glycol_*.json. Mole fractions are those of water (component 1).
"""
import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import thermoml_read  # noqa: E402
from measured_components import get  # noqa: E402
import vle_batch  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "validation" / "data"
ACCESS = "The journal article may be subscription-only; the same data is public in the NIST TRC ThermoML Archive (NIST open license)."
PAIR = ("water", "triethylene-glycol")
DECISION = "docs/decisions/2026-12-02-04-teg-eo-water.md"
RECORDS = {
    "aniya2015": ("10.1016/j.fluid.2015.07.030", 7, 8),
    "chouireb2018": ("10.1021/acs.jced.7b00945", 6, None),
    "mostafazadeh2009": ("10.1021/je800675u", 1, 2),
}


def record(cache, doi):
    f = cache / (doi.replace("/", "_") + ".xml")
    if not f.exists():
        cache.mkdir(parents=True, exist_ok=True)
        f.write_bytes(get("https://trc.nist.gov/ThermoML/%s.xml" % doi))
    return thermoml_read.parse(f.read_bytes())


def water_number(rec):
    return next(n for n, c in rec["compounds"].items() if c["formula"] == "H2O")


def isobars(rec, t_set, y_set):
    """{P: {x_water: {"T": T, "y": y_water}}} from a bubble-temperature set and an optional vapour set."""
    w = water_number(rec)
    out = defaultdict(dict)
    for s in rec["sets"]:
        if s["number"] not in (t_set, y_set):
            continue
        cons = {c["type"].split(",")[0]: c["value"] for c in s["constraints"] if c["type"]}
        for r in s["rows"]:
            x = P = None
            for vn, v in s["variables"].items():
                t = (v["type"] or "").split(",")[0]
                if t == "Mole fraction" and v["phase"] == "Liquid":
                    x = r["v" + vn] if v["compound"] == w else 1 - r["v" + vn]
                elif t == "Pressure":
                    P = r["v" + vn]
            P = cons.get("Pressure", P)
            for pn, p in s["properties"].items():
                pt = out[P].setdefault(round(x, 6), {})
                if (p["name"] or "").startswith("Boiling temperature"):
                    pt["T"] = r["p" + pn]
                elif p["name"] == "Mole fraction" and p["phase"] == ["Gas"]:
                    pt["y"] = r["p" + pn] if p["compound"] == w else 1 - r["p" + pn]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", required=True, type=Path)
    a = ap.parse_args()
    written = []
    for tag, (doi, t_set, y_set) in RECORDS.items():
        rec = record(a.cache, doi)
        for P, pts in sorted(isobars(rec, t_set, y_set).items()):
            rows = sorted((x, p["T"], p.get("y")) for x, p in pts.items() if "T" in p)
            inner = [r for r in rows if 0 < r[0] < 1]
            has_y = all(r[2] is not None for r in inner)
            dy = vle_batch.point_test(P, inner, PAIR) if has_y else None
            txy = has_y and dy is not None and dy < 0.01
            if txy:
                columns, data = ["x_1", "T_K", "y_1"], [list(r) for r in rows]
            else:
                columns, data = ["x_1", "T_K"], [[r[0], r[1]] for r in rows]
            role = "left out of the fit by the maintainer's decision; a check only" if tag == "mostafazadeh2009" else "fitted"
            sets = f"PureOrMixtureData {t_set}" + (f", {y_set}" if y_set and has_y else "")
            notes = (f"Written by validation/python/water_teg_files.py from the record. {role.capitalize()} ({DECISION}). "
                     + (f"Consistency point test (Redlich-Kister fit to T-x): mean |dy| {dy:.4f} "
                        f"({'passes' if dy < 0.01 else 'fails, >= 0.01: the vapour compositions are not fitted'}). " if dy is not None else
                        "No vapour compositions: bubble temperatures only (Barker's method). ")
                     + "To be checked by a person against the record (AGENTS.md rule 4).")
            d = {
                "_about": (f"Water (1) + Triethylene glycol (2): isobaric {'T-x-y' if txy else 'T-x'} at {P} kPa. Rows: liquid mole "
                           f"fraction of water, boiling temperature in K{', vapour mole fraction of water' if txy else ''}, as stored "
                           "in the ThermoML Archive record (mole fractions of the other component converted with x_1 = 1 - x_2)."),
                "source": {"citation": vle_batch.citation(rec), "doi": doi,
                           "open_copy": f"https://trc.nist.gov/ThermoML/{doi}.html", "access": ACCESS,
                           "tables": f"ThermoML record, {sets}. The table number in the article was not checked."},
                "components": list(PAIR), "kind": "isobaric-txy" if txy else "isobaric-tx", "P_kPa": P,
                "columns": columns, "rows": data, "notes": notes}
            name = f"water_triethylene-glycol_{tag}_{P:g}kPa.json"
            (OUT / name).write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n")
            written.append((name, len(inner), dy))
    for name, n, dy in written:
        print(f"{name}: {n} inner points" + (f", point test {dy:.4f}" if dy is not None else ""))


if __name__ == "__main__":
    main()
