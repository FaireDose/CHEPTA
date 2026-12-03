"""Data files and fit definitions for binary pairs from the NIST TRC ThermoML Archive, a batch at a time.

For each pair asked for, the records listed in validation/data/vle/index.json (archive search, scan_pairs.py) and
archive_index.json (the archive's whole bulk file, scan_archive.py) are opened,
their binary vapour-liquid data sets are read (validation/python/thermoml_read.py: the values as stored,
nothing rounded) and combined per record into isobaric T-x-y curves (bubble temperature and vapour
composition at the same liquid composition and pressure) and isothermal P-x(-y) curves. One data set is
chosen for the fit, by these rules, in order:

  1. isobaric T-x-y between 90 and 110 kPa with at least 8 points between the pure components, passing
     the thermodynamic consistency point test of fit_parameters.point_test (Redlich-Kister fit to T-x,
     mean |dy| < 0.01); among those, the one with the smallest mean |dy|, then the most points;
  2. else isobaric T-x-y at another pressure, the same rules;
  3. else isothermal P-x(-y) with at least 8 points and the pure-component pressures measured with it
     (rows at x = 0 and x = 1), at the temperature closest to 330 K;
  4. else isobaric bubble temperatures alone (T-x, at least 10 points; also those of a T-x-y set whose
     vapour compositions fail the point test), fitted by Barker's method, when the set's pure-component
     boiling points are within 1 K of the vapour-pressure records; nearest to 101.325 kPa, then the most
     points.

A T-x-y set is used only if its pure-component boiling points, where it has them, are within 1 K of the
vapour-pressure records of src/data/components.json.

Up to two further isobaric T-x-y sets of other articles that pass the point test are written as checks
(compared with the fit, not fitted). Each chosen set is written to validation/data/vle/<i>_<j>_<doi>.json
with a source block (citation, DOI, open copy in the archive, access, the record's set numbers) and the
pair's fit definition to validation/data/vle/fits.json, which fit_parameters.py reads with its own FITS.
A pair with no set meeting these rules is reported with the reason and left out.

Two liquids (proposal 0016, step 2; the maintainer, 2026-11-04: "the procedure should be fixed on how the liquid data is
extracted"): the record's sets of the same pair whose phases are two liquids ("Liquid mixture 1" and "Liquid mixture
2", for example the vapour-liquid-liquid points of a P-x set) are read too, and every data file of the record gets them
as a "two_liquids" block: T, P (where given) and the mole fraction of component 1 in each liquid. Before, these sets
were skipped and the P-x or T-x rows at the two liquids' compositions were taken as one liquid's bubble points, so a
fit that rightly predicted the split was refused (fit_parameters.check_phase_splits). fit_parameters.py fits them as
liquid-liquid equilibrium (equal activities) and expects the split there.

    python validation/python/vle_batch.py --cache DIR --two-liquids     # add the block to the existing data files Only pairs for which the
method rules choose an activity model are taken (scan_pairs.needed_method: both condensable, at least one polar).

    python validation/python/vle_batch.py --cache DIR --pairs 1-propanol+water ethanol+1-propanol ...
    python validation/python/vle_batch.py --cache DIR --batch alcohols       # a named batch below
    python validation/python/vle_batch.py --cache DIR --all                  # every pair of the index

A person still compares the transcribed rows with the archive record before the pull request is merged
(AGENTS.md rule 4): the files say which set of which record they come from.
"""
import argparse
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import thermoml_read  # noqa: E402
import fit_parameters  # noqa: E402
from measured_components import get, norm_inchi  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
COMPS = json.loads((ROOT / "src" / "data" / "components.json").read_text())["components"]
VLE_DIR = ROOT / "validation" / "data" / "vle"
def _index():
    """Records per pair: the archive search (index.json, scan_pairs.py) and the whole bulk file (archive_index.json,
    scan_archive.py), each record once."""
    out = {}
    for name in ("index.json", "archive_index.json"):
        f = VLE_DIR / name
        if not f.exists():
            continue
        for k, recs in json.loads(f.read_text())["pairs"].items():
            k = "+".join(sorted(k.split("+")))
            have = {r["doi"] for r in out.setdefault(k, [])}
            out[k] += [r for r in recs if r["doi"] not in have]
    return out


INDEX = _index()
FITS_FILE = VLE_DIR / "fits.json"
ACCESS = "The journal article may be subscription-only; the same data is public in the NIST TRC ThermoML Archive (NIST open license)."

ALCOHOLS = ["methanol", "ethanol", "1-propanol", "2-propanol", "1-butanol", "isobutanol", "2-butanol"]
BATCHES = {
    # the C1-C4 alcohols with water and with each other
    "alcohols": [(a, b) for k, a in enumerate(["water"] + ALCOHOLS) for b in (["water"] + ALCOHOLS)[k + 1:]],
}


# Sets the maintainer accepted although they miss a rule of choose() (a decision file says which and why): pair key -> DOI
# of the T-x-y set taken as the fit. The fit is then written only within the gates of fit_parameters.py, with the quality
# warning where it is outside the main ones.
#   acetic-acid+cyclohexane: the only open binary set (Yang et al. 2010); point test 0.0118 (limit 0.01), no pure-component
#   rows to check the boiling points (the maintainer, 2026-11-13, docs/decisions/2026-11-13-04-acetic-acid-cyclohexane.md)
WAIVED = {"acetic-acid+cyclohexane": "10.1021/je900669t"}
# Pairs whose fit definition in fits.json the maintainer decided (several sets pooled, one left out): a run leaves the
# entry as it is. water + triethylene glycol: the 2015 and 2018 sets, Mostafazadeh et al. 2009 left out (the maintainer,
# 2026-12-03; docs/decisions/2026-12-02-04-teg-eo-water.md; the files by validation/python/water_teg_files.py)
DECIDED = {"triethylene-glycol+water"}


def pair_key(a, b):
    return "+".join(sorted((a, b)))


def inchi_of(cid):
    from chemicals.identifiers import search_chemical
    return norm_inchi(search_chemical(COMPS[cid]["cas"]).InChI)


def record(cache, doi):
    f = cache / (doi.replace("/", "_") + ".xml")
    if not f.exists():
        f.write_bytes(get("https://trc.nist.gov/ThermoML/%s.xml" % doi))
    return thermoml_read.parse(f.read_bytes())


def curves(rec, a, b):
    """Isobaric and isothermal curves of the pair in a record: {(kind, value): {x_a: {"T"|"P": v, "y": y_a}}},
    with the set numbers that contributed. Mole fractions are of component a."""
    ia, ib = inchi_of(a), inchi_of(b)
    num = {n: ("a" if norm_inchi(c["inchi"]) == ia else "b" if norm_inchi(c["inchi"]) == ib else None) for n, c in rec["compounds"].items()}
    out, used = defaultdict(dict), defaultdict(set)
    for s in rec["sets"]:
        if len(s["components"]) != 2 or {num.get(n) for n in s["components"]} != {"a", "b"}:
            continue
        if set(s["phases"]) != {"Liquid", "Gas"}:
            continue
        cons = {c["type"].split(",")[0]: c["value"] for c in s["constraints"] if c["type"] and c["type"].split(",")[0] in ("Temperature", "Pressure")}
        if any(c["type"] and not c["type"].split(",")[0] in ("Temperature", "Pressure") for c in s["constraints"]):
            continue   # a constraint on composition or something else: not a plain binary curve
        if not any((p["name"] or "").startswith(("Boiling temperature", "Vapor or sublimation pressure", "Mole fraction"))
                   for p in s["properties"].values()):
            continue   # not an equilibrium measurement (a density or heat capacity at fixed pressure, for example)
        T_var = any((v["type"] or "").startswith("Temperature") for v in s["variables"].values())
        P_var = any((v["type"] or "").startswith("Pressure") for v in s["variables"].values())
        # a set whose temperature is a variable but stays within 0.5 K (a static apparatus held at one temperature, the
        # small drift recorded per point) is one isotherm, at the mean temperature, not one curve per point
        T_one = None
        if T_var and not P_var and not cons:
            tv = [r.get("v" + vn) for r in s["rows"] for vn, v in s["variables"].items()
                  if (v["type"] or "").startswith("Temperature") and r.get("v" + vn) is not None]
            if tv and max(tv) - min(tv) <= 0.5:
                T_one = round(sum(tv) / len(tv), 2)
        for r in s["rows"]:
            x = y = T = P = None
            for vn, v in s["variables"].items():
                val = r.get("v" + vn)
                t = (v["type"] or "").split(",")[0]
                if t == "Mole fraction":
                    f = val if num.get(v["compound"]) == "a" else 1 - val
                    if v["phase"] == "Liquid":
                        x = f
                    elif v["phase"] == "Gas":
                        y = f
                elif t == "Temperature":
                    T = val
                elif t == "Pressure":
                    P = val
            for pn, p in s["properties"].items():
                val = r.get("p" + pn)
                name = p["name"] or ""
                if name == "Mole fraction":
                    f = val if num.get(p["compound"]) == "a" else 1 - val
                    if p["phase"] == ["Gas"]:
                        y = f
                    elif p["phase"] == ["Liquid"]:
                        x = f
                elif name.startswith("Boiling temperature at pressure P"):
                    T = val
                elif name.startswith("Vapor or sublimation pressure"):
                    P = val
            # a set may hold the bubble temperatures (or pressures) and another the vapour compositions
            # of the same liquids: rows are merged by curve and liquid composition
            if x is None:
                continue
            if "Pressure" in cons and "Temperature" not in cons:
                key, val = ("isobaric", round(cons["Pressure"], 4)), T
            elif "Temperature" in cons and "Pressure" not in cons:
                key, val = ("isothermal", round(cons["Temperature"], 3)), P
            elif not cons and T is not None and P is not None and P_var:
                # T, P and x all varying: rows at the same pressure form an isobaric curve
                key, val = ("isobaric", round(P, 2)), T
            elif T_one is not None and P is not None:
                key, val = ("isothermal", T_one), P
            elif not cons and T is not None and P is not None and T_var:
                # the pressure measured at set temperatures (a static apparatus): rows at the same temperature
                # form an isothermal curve; all rows together are also a T-P-x set, for an apparatus that
                # measures P against T at fixed compositions (no isotherm then has its own pure-component pressures)
                key, val = ("isothermal", round(T, 2)), P
                out[("tpx", 0)][(round(x, 6), round(T, 3))] = {"P": P}
                used[("tpx", 0)].add(s["number"])
            else:
                continue
            if val is None and y is None:
                continue
            pt = out[key].setdefault(round(x, 6), {})
            if val is not None:
                pt["T" if key[0] == "isobaric" else "P"] = val
            if y is not None:
                pt["y"] = y
            used[key].add(s["number"])
    return out, used


def two_liquid_points(rec, a, b, num=None):
    """The pair's two-liquid points in a record: [[T_K, P_kPa or None, x_a in liquid 1, x_a in liquid 2]] and the set
    numbers. ThermoML stores each liquid's composition as a property of a set whose phases are "Liquid mixture 1" and
    "Liquid mixture 2": often one set per liquid with the same T and P (Arango and Villa 2013, doi:10.1016/j.fluid.2012.11.026, sets 10 and 11), merged
    here by T and P; or one set with two rows per temperature, both labelled "Liquid mixture 1" (doi:10.1021/je0505366,
    set 14), taken as the two liquids when exactly two such values share a T and P; or the compositions as variables
    with the three-phase temperature as the property "Triple point temperature" (furfural + water,
    doi:10.1021/je020053r, set 10). Mass fractions are converted to mole fractions with the molar masses of the
    component records. A set of three-phase pressures, cloud points (one liquid per temperature), interfacial tensions
    or mass ratios gives no point."""
    if num is None:   # compound number -> "a" or "b" (the bulk survey passes its own, from its InChI index)
        ia, ib = inchi_of(a), inchi_of(b)
        num = {n: ("a" if norm_inchi(c["inchi"]) == ia else "b" if norm_inchi(c["inchi"]) == ib else None) for n, c in rec["compounds"].items()}
    Ma, Mb = COMPS[a]["MW"], COMPS[b]["MW"]

    def mole(v, compound, mass):
        """Mole fraction of a from a stored mole or mass fraction of `compound` (mass fractions converted with the
        molar masses of the component records)."""
        w = v if num.get(compound) == "a" else 1 - v
        return (w / Ma) / (w / Ma + (1 - w) / Mb) if mass else w
    pts, used = {}, set()
    for s in rec["sets"]:
        if len(s["components"]) != 2 or {num.get(n) for n in s["components"]} != {"a", "b"}:
            continue
        if sum(ph.startswith("Liquid mixture") for ph in s["phases"]) < 2:
            continue
        cons = {c["type"].split(",")[0]: c["value"] for c in s["constraints"] if c["type"]}
        for r in s["rows"]:
            T, P = cons.get("Temperature"), cons.get("Pressure")
            xs = []
            for vn, v in s["variables"].items():
                t = (v["type"] or "").split(",")[0]
                if t == "Temperature":
                    T = r.get("v" + vn)
                elif t == "Pressure":
                    P = r.get("v" + vn)
                elif t in ("Mole fraction", "Mass fraction") and (v["phase"] or "").startswith("Liquid mixture") and r.get("v" + vn) is not None:
                    xs.append((v["phase"], mole(r["v" + vn], v["compound"], t == "Mass fraction")))
            for pn, p in s["properties"].items():
                if (p["name"] or "").startswith("Triple point temperature") and r.get("p" + pn) is not None:
                    T = r["p" + pn]
            if T is None:
                continue
            key = (round(T, 3), None if P is None else round(P, 4))
            for ph, x in xs:
                pts.setdefault(key, []).append((ph, x))
                used.add(s["number"])
            for pn, p in s["properties"].items():
                if (p["name"] or "") not in ("Mole fraction", "Mass fraction") or r.get("p" + pn) is None:
                    continue
                ph = (p["phase"] or [""])[0]
                if not ph.startswith("Liquid mixture"):
                    continue
                x = mole(r["p" + pn], p["compound"], p["name"] == "Mass fraction")
                pts.setdefault(key, []).append((ph, x))
                used.add(s["number"])
    rows = []
    for (T, P), vals in sorted(pts.items(), key=lambda kv: kv[0][0]):
        by = {ph: x for ph, x in vals}
        if "Liquid mixture 1" in by and "Liquid mixture 2" in by and len(vals) == 2:
            rows.append([T, P, by["Liquid mixture 1"], by["Liquid mixture 2"]])
        elif len(vals) == 2 and len(by) == 1 and abs(vals[0][1] - vals[1][1]) > 1e-6:
            rows.append([T, P, vals[0][1], vals[1][1]])
    return rows, sorted(used)


def two_liquids_block(cache, pair, own_doi):
    """The "two_liquids" block of a pair's fitted data file (component 1 = pair[0]): the two-liquid points of every
    record the index lists for the pair, the data file's own record included, each row with the record it comes from;
    or None when no record has any."""
    dois = [own_doi] + [r["doi"] for r in INDEX.get(pair_key(*pair), []) if r["doi"] != own_doi]
    rows, records = [], []
    for doi in dois:
        rec = record(cache, doi)
        pts, sets = two_liquid_points(rec, *pair)
        if not pts:
            continue
        records.append(dict(doi=doi, citation=citation(rec), open_copy=f"https://trc.nist.gov/ThermoML/{doi}.html",
                            sets=f"PureOrMixtureData {', '.join(map(str, sets))} (phases Liquid mixture 1 and 2)"))
        rows += [p + [len(records) - 1] for p in pts]
    if not rows:
        return None
    return dict(columns=["T_K", "P_kPa", "x_1_I", "x_1_II", "record"], rows=rows, records=records, access=ACCESS,
                notes="The two liquids in equilibrium, as stored in the records (mole fraction of component 1 in each; record: "
                      "the index in records). P is the three-phase or the stated pressure where the record gives one. Fitted "
                      "as liquid-liquid equilibrium (fit_parameters.py); rows of the curve strictly between the two liquids "
                      "at the same temperature are not fitted as one liquid. To be checked by a person against the records "
                      "(AGENTS.md rule 4).")


def point_test(P, pts, pair):
    """Mean |dy| of the consistency point test on one isobaric curve (fit_parameters.point_test)."""
    saved = fit_parameters.txy_sets
    fit_parameters.txy_sets = lambda spec: [(P, pts)]
    try:
        return fit_parameters.point_test({"pair": pair, "data": "txy-file"})
    finally:
        fit_parameters.txy_sets = saved


def tsat(cid, P):
    """Boiling temperature (K) of a pure component at P (kPa) from its vapour-pressure record."""
    from scipy.optimize import brentq
    c = COMPS[cid]
    return brentq(lambda T: fit_parameters.psat_kpa(c, T) - P, 150, 800)


def end_points(pair, P, rows):
    """Largest |T - Tsat(P)| (K) of the rows of pure components, against the vapour-pressure records; None without such rows."""
    dev = [abs(T - tsat(pair[0] if x == 1 else pair[1], P)) for x, T, _ in rows if x in (0, 1)]
    return max(dev) if dev else None


def candidates(pair, cache):
    """Every usable curve of the pair, as dicts with the curve, its record and its score."""
    a, b = pair
    out = []
    for entry in INDEX.get(pair_key(a, b), []):
        try:
            rec = record(cache, entry["doi"])
        except Exception as e:
            print(f"  {entry['doi']}: record not read ({e})", file=sys.stderr)
            continue
        cs, used = curves(rec, a, b)
        for (kind, val), pts in cs.items():
            if kind == "tpx":
                rows = sorted((T, x, p["P"]) for (x, T), p in pts.items() if 0 < x < 1)
                if len(rows) >= 10 and len({round(r[0]) for r in rows}) >= 3:
                    out.append(dict(kind="tpx", rows=rows, inner=len(rows), dy=None, ends=None, rec=rec,
                                    T=min(r[0] for r in rows), sets=sorted(used[(kind, val)]), doi=entry["doi"]))
                continue
            if kind == "isobaric":
                # bubble temperatures alone (T-x): a candidate for rule 4
                tx = sorted((x, p["T"], None) for x, p in pts.items() if "T" in p)
                if len([r for r in tx if 0 < r[0] < 1]) >= 10:
                    try:
                        ends_tx = end_points((a, b), val, tx)
                    except Exception:
                        ends_tx = None
                    out.append(dict(kind="isobaric-tx", P=val, rows=tx, inner=len([r for r in tx if 0 < r[0] < 1]), dy=None, ends=ends_tx,
                                    rec=rec, sets=sorted(used[(kind, val)]), doi=entry["doi"]))
                rows = sorted((x, p["T"], p["y"]) for x, p in pts.items() if "T" in p and "y" in p)
                inner = [r for r in rows if 0 < r[0] < 1]
                if len(inner) < 8:
                    continue
                try:
                    dy = point_test(val, inner, (a, b))
                except Exception:
                    dy = None
                try:
                    ends = end_points((a, b), val, rows)
                except Exception:
                    ends = None
                out.append(dict(kind="isobaric-txy", P=val, rows=rows, inner=len(inner), dy=dy, ends=ends, rec=rec, sets=sorted(used[(kind, val)]), doi=entry["doi"]))
            else:
                rows = sorted((x, p["P"], p.get("y")) for x, p in pts.items() if "P" in p)
                xs = [r[0] for r in rows]
                inner = [r for r in rows if 0 < r[0] < 1]
                if len(inner) < 8 or 0 not in xs or 1 not in xs:
                    continue
                out.append(dict(kind="isothermal-px", T=val, rows=rows, inner=len(inner), dy=None, rec=rec, sets=sorted(used[(kind, val)]), doi=entry["doi"]))
    return out


def choose(cands):
    # consistent (point test) and, where the set has them, pure-component boiling points within 1 K of the
    # vapour-pressure records (a set shifted in temperature, or measured at another pressure than stated, fails)
    ok = lambda c: c["dy"] is not None and c["dy"] < 0.01 and (c["ends"] is None or c["ends"] < 1.0)
    near = [c for c in cands if c["kind"] == "isobaric-txy" and 90 <= c["P"] <= 110 and ok(c)]
    other = [c for c in cands if c["kind"] == "isobaric-txy" and ok(c) and c not in near]
    for group in (near, other):
        if group:
            best = sorted(group, key=lambda c: (round(c["dy"], 3), -c["inner"]))[0]
            checks = [c for c in sorted(near + other, key=lambda c: (c["dy"], -c["inner"])) if c is not best and c["doi"] != best["doi"]][:2]
            return best, checks, None
    px = [c for c in cands if c["kind"] == "isothermal-px"]
    if px:
        return sorted(px, key=lambda c: (abs(c["T"] - 330), -c["inner"]))[0], [], None
    # rule 4: bubble temperatures alone (Barker's method), with the pure-component boiling points of the set
    # within 1 K of the vapour-pressure records; nearest to 101.325 kPa, then the most points
    tx = [c for c in cands if c["kind"] == "isobaric-tx" and c["ends"] is not None and c["ends"] < 1.0]
    if tx:
        return sorted(tx, key=lambda c: (not 90 <= c["P"] <= 110, -c["inner"]))[0], [], None
    # T-P-x data of a static apparatus (pressure against temperature at fixed compositions), with the vapour
    # pressures of the component records: the most points
    tpx = [c for c in cands if c["kind"] == "tpx"]
    if tpx:
        return sorted(tpx, key=lambda c: -c["inner"])[0], [], None
    txy = [c for c in cands if c["kind"] == "isobaric-txy"]
    shifted = [c for c in txy if c["dy"] is not None and c["dy"] < 0.01 and c["ends"] is not None and c["ends"] >= 1.0]
    if shifted:
        return None, [], f"{len(txy)} isobaric T-x-y sets; those passing the point test have pure-component boiling points {min(c['ends'] for c in shifted):.1f} K or more from the vapour-pressure records"
    if txy:
        return None, [], f"{len(txy)} isobaric T-x-y sets, none passes the consistency point test (best mean |dy| {min(c['dy'] for c in txy if c['dy'] is not None):.3f})" if any(c["dy"] is not None for c in txy) else "no set could be tested"
    return None, [], "no isobaric T-x-y set with 8 or more points and no isothermal P-x set with its pure-component pressures"


def author(name):
    """ThermoML "Weeks, B. L.[Brandon L.]" as "B. L. Weeks" (the form the source registry reads)."""
    import re
    name = re.sub(r"\[.*?\]", "", name).strip()
    if ", " not in name:
        return name
    last, first = name.split(", ", 1)
    initials = " ".join("-".join(f"{w[0].upper()}." for w in part.split("-") if w) for part in re.split(r"[\s.]+", first) if part)
    return f"{initials} {last}"


def citation(rec):
    c = rec["citation"]
    authors = ", ".join(author(a) for a in c["authors"])
    return f"{authors}, {c['title']}, {c['journal']} {c['volume']} ({c['year']}) {c['pages']}"


def short_ref(rec):
    c = rec["citation"]
    first = (c["authors"][0].split(",")[0] if c["authors"] else "?")
    return f"{first}{' et al.' if len(c['authors']) > 1 else ''}, {c['journal']} {c['volume']} ({c['year']}) {c['pages']}"


def write_file(pair, c):
    a, b = pair
    doi = c["doi"]
    tag = re.sub(r"[^a-z0-9]+", "-", doi.lower()).strip("-")
    name = f"vle/{a}_{b}_{tag}{'_' + str(round(c['P'], 2)) + 'kPa' + ('_tx' if c['kind'] == 'isobaric-tx' else '') if c['kind'].startswith('isobaric') else '_tpx' if c['kind'] == 'tpx' else '_' + str(round(c['T'], 2)) + 'K'}.json"
    na, nb = COMPS[a]["name"], COMPS[b]["name"]
    common = dict(source=dict(citation=citation(c["rec"]), doi=doi, open_copy=f"https://trc.nist.gov/ThermoML/{doi}.html", access=ACCESS,
                              tables=f"ThermoML record, PureOrMixtureData {', '.join(map(str, c['sets']))}. The table number in the article was not checked."),
                  components=[a, b])
    if c["kind"] == "isobaric-tx":
        d = dict(_about=f"{na} (1) + {nb} (2): isobaric bubble temperatures at {c['P']} kPa (no vapour compositions are fitted). Rows: liquid mole fraction of "
                        f"{na.lower()}, boiling temperature in K, as stored in the ThermoML Archive record (mole fractions of the other component converted with x_1 = 1 - x_2).",
                 **common, kind="isobaric-tx", P_kPa=c["P"], columns=["x_1", "T_K"], rows=[[r[0], r[1]] for r in c["rows"]],
                 notes=f"Read with validation/python/vle_batch.py. Fitted to the bubble temperatures alone (Barker's method): no set of this pair with vapour compositions "
                       f"passes the consistency point test, or none was measured. Pure-component boiling points of the set within {c['ends']:.2f} K of the vapour-pressure "
                       "records. To be checked by a person against the record (AGENTS.md rule 4).")
    elif c["kind"] == "isobaric-txy":
        d = dict(_about=f"{na} (1) + {nb} (2): isobaric T-x-y at {c['P']} kPa. Rows: liquid mole fraction of {na.lower()}, boiling temperature in K, "
                        f"vapour mole fraction of {na.lower()}, as stored in the ThermoML Archive record (mole fractions of the other component converted with x_1 = 1 - x_2).",
                 **common, kind="isobaric-txy", P_kPa=c["P"], columns=["x_1", "T_K", "y_1"], rows=[list(r) for r in c["rows"]],
                 notes=f"Read with validation/python/vle_batch.py. Consistency point test (Redlich-Kister fit to T-x): mean |dy| {c['dy']:.4f}"
                       + (" (fails, >= 0.01; taken by decision of the maintainer, see docs/decisions/2026-11-13-04-acetic-acid-cyclohexane.md)." if c["dy"] >= 0.01 else ".")
                       + (f" Pure-component boiling points of the set within {c['ends']:.2f} K of the vapour-pressure records." if c.get("ends") is not None else "")
                       + " To be checked by a person against the record (AGENTS.md rule 4).")
    elif c["kind"] == "tpx":
        Ts = [r[0] for r in c["rows"]]
        d = dict(_about=f"{na} (1) + {nb} (2): total pressures against temperature, {min(Ts):g}-{max(Ts):g} K, at set liquid compositions. Rows: "
                        f"temperature in K, liquid mole fraction of {na.lower()}, pressure in kPa, as stored in the ThermoML Archive record.",
                 **common, kind="tpx", columns=["T_K", "x_1", "P_kPa"], rows=[list(r) for r in c["rows"]],
                 notes="Read with validation/python/vle_batch.py. No isotherm of the set has its own pure-component pressures, so the fit uses "
                       "the vapour pressures of the component records. To be checked by a person against the record (AGENTS.md rule 4).")
    else:
        d = dict(_about=f"{na} (1) + {nb} (2): isothermal total pressures at {c['T']} K. Rows: temperature in K, liquid mole fraction of {na.lower()}, pressure in kPa, as stored "
                        "in the ThermoML Archive record. Rows with x_1 = 0 and 1 are the pure-component pressures measured with the same set.",
                 **common, kind="isothermal-px", columns=["T_K", "x_1", "P_kPa"], rows=[[c["T"], r[0], r[1]] for r in c["rows"]],
                 notes="Read with validation/python/vle_batch.py. To be checked by a person against the record (AGENTS.md rule 4).")
    (ROOT / "validation" / "data" / name).write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n")
    return name


def attach_two_liquids(name, cache, fitted=True):
    """Put the pair's two-liquid points (two_liquids_block) on a data file, or take them off a check file. True when the
    file changed."""
    path = ROOT / "validation" / "data" / name
    d = json.loads(path.read_text())
    tl = two_liquids_block(cache, tuple(d["components"]), d["source"]["doi"]) if fitted else None
    if tl == d.get("two_liquids"):
        return False
    if tl:
        d["two_liquids"] = tl
    else:
        d.pop("two_liquids", None)
    path.write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n")
    return True


def add_two_liquids(cache):
    """Add (or refresh) the "two_liquids" block of the fitted data file of every pair of fits.json, without choosing the
    data sets again. Returns the files changed."""
    fits = json.loads(FITS_FILE.read_text())["fits"]
    changed = []
    for f in fits:
        for name in [f["file"]] + f["check"]:
            if attach_two_liquids(name, cache, fitted=(name == f["file"])):
                changed.append(name)
    return changed


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", required=True, type=Path)
    ap.add_argument("--pairs", nargs="*", default=[])
    ap.add_argument("--batch", choices=sorted(BATCHES))
    ap.add_argument("--all", action="store_true", help="every pair of validation/data/vle/index.json")
    ap.add_argument("--two-liquids", action="store_true", help="add the two-liquid points to the existing data files")
    a = ap.parse_args()
    if a.two_liquids:
        a.cache.mkdir(parents=True, exist_ok=True)
        changed = add_two_liquids(a.cache)
        for name in changed:
            print(f"two liquids: {name}")
        print(f"{len(changed)} data files with two-liquid points")
        return
    pairs = [tuple(p.split("+")) for p in a.pairs] + (BATCHES[a.batch] if a.batch else [])
    if a.all:
        pairs += [tuple(k.split("+")) for k in sorted(INDEX)]
    fits = json.loads(FITS_FILE.read_text()) if FITS_FILE.exists() else {"_about": "", "fits": []}
    fits["_about"] = ("Fit definitions written by validation/python/vle_batch.py and read by fit_parameters.py with its own FITS: "
                      "for each pair the data file fitted and the check files, all in validation/data/vle/.")
    existing_fitted = {pair_key(r["i"], r["j"]) for r in fit_parameters.ALL_BINARIES if r.get("tier") == "fitted"}
    # only pairs for which the method rules choose an activity model (docs/METHOD_SELECTION.md): nonpolar pairs
    # need an equation of state with k_ij instead, gases dissolved in a liquid Henry's law
    from scan_pairs import needed_method
    skipped = [p for p in pairs if needed_method(*p) != "activity"]
    pairs = [p for p in pairs if needed_method(*p) == "activity"]
    fits["fits"] = [f for f in fits["fits"] if needed_method(*f["pair"]) == "activity"]
    report = []
    for i, j in pairs:
        k = pair_key(i, j)
        if k in DECIDED:
            report.append((i, j, "fit definition decided by the maintainer (DECIDED); left as it is"))
            continue
        if k in existing_fitted and not any(f["key"] == k for f in fits["fits"]):
            report.append((i, j, "already fitted (fit_parameters.FITS); left as it is"))
            continue
        cands = candidates((i, j), a.cache)
        best, checks, why = choose(cands)
        if not best and k in WAIVED:
            w = [c for c in cands if c["kind"] == "isobaric-txy" and c["doi"] == WAIVED[k]]
            if w:
                best, checks, why = w[0], [], None
        if not best:
            report.append((i, j, f"not fitted: {why} ({len(INDEX.get(k, []))} records in the index)"))
            continue
        file = write_file((i, j), best)
        check_files = [write_file((i, j), c) for c in checks]
        if best["kind"] == "isobaric-txy":
            what = f"{best['inner']} T-x-y points at {best['P']} kPa"
        elif best["kind"] == "isobaric-tx":
            what = f"{best['inner']} bubble temperatures (T-x, Barker's method; no consistent vapour compositions) at {best['P']} kPa"
        elif best["kind"] == "tpx":
            what = f"{best['inner']} total pressures at {min(r[0] for r in best['rows']):g}-{max(r[0] for r in best['rows']):g} K (T-P-x, with the component vapour pressures)"
        else:
            what = f"{best['inner']} total pressures at {best['T']} K with the measured pure-component pressures"
        describe = (f"Fitted to {what} from {short_ref(best['rec'])} ({fit_parameters.MAC}; validation/data/{file})"
                    + (f"; checked against {', '.join(short_ref(c['rec']) + f' at {c[chr(80)]} kPa' for c in checks)}" if checks else "") + ".")
        entry = dict(key=k, pair=[i, j], file=file, check=check_files, describe=describe)
        fits["fits"] = [f for f in fits["fits"] if f["key"] != k] + [entry]
        report.append((i, j, f"{best['kind']} {what}; {short_ref(best['rec'])}" + (f"; point test {best['dy']:.4f}" if best["dy"] is not None else "") + (f"; {len(checks)} check sets" if checks else "")))
    FITS_FILE.write_text(json.dumps(fits, indent=1, ensure_ascii=False) + "\n")
    # data files of earlier runs that no fit uses any more
    keep = {f["file"] for f in fits["fits"]} | {c for f in fits["fits"] for c in f["check"]}
    for f in VLE_DIR.glob("*.json"):
        if f.name not in ("index.json", "fits.json", "archive_index.json") and f"vle/{f.name}" not in keep:
            f.unlink()
    if skipped:
        report += [(i, j, f"not an activity-model pair ({needed_method(i, j)}): left for the equation-of-state or gas-solubility data") for i, j in skipped]
    for i, j, msg in report:
        print(f"{COMPS[i]['name']} + {COMPS[j]['name']}: {msg}")


if __name__ == "__main__":
    main()
