"""Inspect a binary activity-model data gap and optionally refit it in an isolated checkout."""
import argparse
import hashlib
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from common import emit, load, number, run


def git(root, *args):
    proc = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)
    if proc.returncode:
        raise RuntimeError(proc.stderr.strip())
    return proc.stdout.strip()


def records(root, pair, model):
    return [r for r in load(root/"src/data/binaries.json")["pairs"]
            if {r["i"], r["j"]} == set(pair) and r["model"] == model]


def index_hits(root, pair):
    hits = {}
    for file in ["index.json", "archive_index.json"]:
        path = root/"validation/data/vle"/file
        if path.is_file():
            for key, refs in load(path)["pairs"].items():
                if set(key.split("+")) == set(pair):
                    for ref in refs:
                        hits.setdefault(ref["doi"], []).append({"index": file, "record": ref})
    return hits


def recipes(root, pair):
    # Ask the actual fitter for the definitions it will use, including hand-written cases.
    sys.path.insert(0, str(root/"validation/python"))
    import fit_parameters as fitter
    specs = []
    for raw in fitter.FITS + fitter.GENERATED:
        if set(raw["pair"]) != set(pair):
            continue
        spec = fitter.by_class(raw)
        row = {"description": spec.get("describe"), "models": fitter.spec_models(spec), "data_kind": spec["data"]}
        for role, keys in [("training_files", spec.get("files", [spec["file"]] if "file" in spec else [])),
                           ("check_files", spec.get("check", []))]:
            row[role] = []
            for key in keys:
                path = root/"validation/data"/key
                data = load(path)
                row[role].append({"path": key, "source": data.get("source"), "kind": data.get("kind"),
                                  "P_kPa": data.get("P_kPa"), "T_K": data.get("T_K"),
                                  "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
        specs.append(row)
    return specs


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def replay(root, path, dst, pointer):
    with dst.open("w") as out, dst.with_suffix(".stderr.txt").open("w") as err:
        p = subprocess.run(["node", "bin/chepta.mjs", "request", str(path.resolve())],
                           cwd=root, stdout=out, stderr=err)
    if not dst.stat().st_size:
        raise RuntimeError(f"no result; see {dst.with_suffix('.stderr.txt')}")
    result = load(dst)
    observation = None
    if pointer and result.get("outcome") == "ok":
        from chepta_agent import pointer_value
        observation = number(pointer_value(result, pointer))
    return {"exit": p.returncode, "outcome": result.get("outcome"), "quantity": observation,
            "input_hash": result.get("reproduction", {}).get("input_hash")}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--chepta", type=Path, required=True)
    p.add_argument("--pair", nargs=2, required=True, metavar=("A","B"))
    p.add_argument("--model", choices=["NRTL","UNIQUAC","WILSON"], required=True)
    p.add_argument("--temperature-k", type=float, required=True)
    p.add_argument("--pressure-kpa", type=float, required=True)
    p.add_argument("--run", type=Path, help="create a new experiment directory and run the fitter")
    p.add_argument("--quantity", help="JSON pointer to a scalar result to compare between replays")
    p.add_argument("--request", type=Path, help="optional requesting simulation for a before/after replay")
    p.add_argument("--prepare-data", type=Path, metavar="CACHE", help="use CHEPTA's vle_batch on the isolated copy; may access ThermoML")
    a = p.parse_args()
    key = "+".join(sorted(a.pair))
    if len(set(a.pair)) != 2 or not all(re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]*", x) for x in a.pair):
        p.error("supply two distinct CHEPTA component IDs")
    if min(number(a.temperature_k), number(a.pressure_kpa)) <= 0:
        p.error("T and P must be positive")
    if a.quantity and not a.request:
        p.error("--quantity requires --request")
    if (a.request or a.prepare_data) and not a.run:
        p.error("--request and --prepare-data require --run")
    root = a.chepta.resolve()
    commit = git(root, "rev-parse", "HEAD")
    with tempfile.TemporaryDirectory() as tmp:
        # Use precisely HEAD, even when the working tree contains an experiment.
        clone = Path(tmp)/"engine"
        git(root, "clone", "--quiet", "--no-hardlinks", str(root), str(clone))
        git(clone, "checkout", "--quiet", "--detach", commit)
        registered = load(clone/"src/data/components.json")["components"]
        if any(x not in registered for x in a.pair):
            raise ValueError("component missing from CHEPTA: use its gap_report.py first")
        existing = records(clone, a.pair, a.model)
        hits = index_hits(clone, a.pair)
        report = {"engine_commit": commit, "pair": a.pair, "model": a.model,
                  "operating_point": {"T_K": a.temperature_k, "P_kPa": a.pressure_kpa},
                  "installed_sets": [{"set":r.get("set"), "tier":r.get("tier"), "T_range_K":r.get("T_range_K"),
                                      "T_in_recorded_range": (r["T_range_K"][0] <= a.temperature_k <= r["T_range_K"][1])
                                      if r.get("T_range_K") else None,
                                      "quality_warning":r.get("quality_warning")} for r in existing],
                  "indexed_dois":sorted(hits), "pressure_applicability":"Review source pressures, phase and composition coverage."}
        if a.run:
            a.run.mkdir(parents=True, exist_ok=False)
            write_json(a.run/"archive-hits.json", hits)
            write_json(a.run/"before-pairs.json", existing)
            if a.request:
                (a.run/"input.request.json").write_bytes(a.request.read_bytes())
                report["baseline_run"] = replay(clone, a.run/"input.request.json", a.run/"before.output.json", a.quantity)
            if a.prepare_data:
                cmd = [sys.executable, "validation/python/vle_batch.py", "--cache", str(a.prepare_data.resolve()), "--pairs",key]
                with (a.run/"prepare.log").open("w") as out:
                    proc = subprocess.run(cmd, cwd=clone, stdout=out, stderr=subprocess.STDOUT)
                if proc.returncode:
                    raise RuntimeError(f"data preparation failed; inspect {a.run/'prepare.log'}")
        report["fit_definitions"] = recipes(clone, a.pair)
        supported = any(a.model in recipe["models"] for recipe in report["fit_definitions"])
        report["available_fit"] = supported
        if not a.run:
            emit(report)
            return
        if supported:
            with (a.run/"fit.log").open("w") as out:
                proc = subprocess.run([sys.executable, "validation/python/fit_parameters.py",
                                       "--models", a.model, "--only", key, "--write"], cwd=clone,
                                      stdout=out, stderr=subprocess.STDOUT)
            if proc.returncode:
                raise RuntimeError(f"fit failed; inspect {a.run/'fit.log'}")
            after = records(clone, a.pair, a.model)
            write_json(a.run/"after-pairs.json", after)
            report["pair_records_changed"] = existing != after
            report["status"] = "fit attempted; inspect fit.log for residuals, exclusions and rejections"
            if a.request:
                report["candidate_run"] = replay(clone, a.run/"input.request.json", a.run/"after.output.json", a.quantity)
                before = report["baseline_run"]["quantity"]
                after_value = report["candidate_run"]["quantity"]
                if before is not None and after_value is not None:
                    report["impact"] = {"pointer": a.quantity, "before": before, "after": after_value, "difference": after_value-before}
        else:
            report["status"] = "no applicable fit definition; inspect archive-hits.json and source requirements"
        # Include newly generated, nonignored evidence files alongside tracked edits in the patch.
        git(clone, "add", "-A")
        with (a.run/"experiment.patch").open("wb") as patch:
            subprocess.run(["git", "-C", str(clone), "diff", "--cached", "--binary"], stdout=patch, check=True)
        write_json(a.run/"job.json", report)
        emit({"status": report["status"], "directory": str(a.run), "fit_definition_available": supported})
        return int(not supported)


if __name__ == "__main__":
    run(main)
