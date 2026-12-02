"""
A pair's fitting job, as an experiment (release 0.6.4; decision docs/decisions/2026-12-01-02-agent-tools-section.md;
docs/DATA_RULES.md, section 13). Brought in from the agent toolkit v2 (reviewed in reports/agent-toolkit-v2-review.md
on the coordinator's branch), with its helpers inlined.

    python validation/python/fit_job.py --pair A B --model NRTL [--temperature-k T --pressure-kpa P]
        lists, from this working tree: the pair's installed sets of that model (tier, range, quality warning), the
        ThermoML index hits (validation/data/vle/index.json, archive_index.json) and the fit definitions the fitter
        would use (FITS and the generated ones; needs numpy and scipy, else it says so).
    ... --run DIR [--request R.json [--quantity /json/pointer]] [--prepare-data CACHE] [--replay-time-ms N]
        refits that pair with fit_parameters.py (--models M --only A+B --write) in a temporary clone of HEAD (never the
        working tree), and with --request replays that request before and after the refit, each with a time limit.
        DIR receives the hits, the sets before and after, the fit log, the two results, job.json and experiment.patch.

THIS IS AN EXPERIMENT, NOT A DATA CHANGE. The "after" engine is only fit_parameters.py's output: the other scripts of
DATA_RULES section 9 (make_sources.py, make_fixtures.py, npm run wanted, the tests) are not run, the sets are not
checked against the gates of section 5 beyond what the fitter itself checks, and nothing is reviewed or approved. A
real change to a pair goes through a pull request by those rules. The tool takes no number from anywhere: the fitter
fits to the data files already in the clone (or to those vle_batch.py adds with --prepare-data, from the ThermoML
Archive, which needs the network).
"""
import argparse
import hashlib
import json
import math
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EXPERIMENT = ("An experiment, not a data change: only fit_parameters.py ran in a temporary clone; the other scripts of "
              "docs/DATA_RULES.md section 9 were not run, and nothing is reviewed or approved.")
# The command-line flags of fit_parameters.py this job uses (its __main__ block); checked against the fitter's source
# before every run, so that a renamed flag fails here instead of fitting every pair.
FITTER_FLAGS = ("--only", "--models", "--write")
MODELS = ("NRTL", "UNIQUAC", "WILSON")


def load(path):
    """JSON with NaN and Infinity refused."""
    def reject(token):
        raise ValueError(f"invalid JSON number {token} in {path}")
    return json.loads(Path(path).read_text(encoding="utf-8"), parse_constant=reject)


def number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f"expected a finite number, got {value!r}")
    return value


def emit(data):
    print(json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False))


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def pointer_value(value, pointer):
    """The value at a JSON pointer (RFC 6901) of a result."""
    if not pointer:
        return value
    if not pointer.startswith("/"):
        raise ValueError("a JSON pointer must start with /")
    for token in pointer[1:].split("/"):
        if re.search(r"~(?![01])", token):
            raise ValueError(f"invalid JSON pointer escape: {pointer}")
        key = token.replace("~1", "/").replace("~0", "~")
        try:
            if isinstance(value, dict):
                value = value[key]
            elif isinstance(value, list) and re.fullmatch(r"0|[1-9][0-9]*", key):
                value = value[int(key)]
            else:
                raise KeyError(key)
        except (KeyError, IndexError):
            raise ValueError(f"JSON pointer does not exist: {pointer}") from None
    return value


def git(root, *args):
    proc = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)
    if proc.returncode:
        raise RuntimeError(f"git {' '.join(args)}: {proc.stderr.strip()}")
    return proc.stdout.strip()


def check_fitter_flags(root):
    """Each flag this job passes must be read by the fitter's command line."""
    text = (root / "validation/python/fit_parameters.py").read_text(encoding="utf-8")
    main = text[text.rfind('if __name__ == "__main__":'):]
    missing = [f for f in FITTER_FLAGS if f'"{f}"' not in main]
    if missing:
        raise RuntimeError(f"fit_parameters.py no longer reads {', '.join(missing)}; update FITTER_FLAGS and the call in fit_job.py")


def records(root, pair, model):
    return [r for r in load(root / "src/data/binaries.json")["pairs"] if {r["i"], r["j"]} == set(pair) and r["model"] == model]


def index_hits(root, pair):
    hits = {}
    for name in ["index.json", "archive_index.json"]:
        path = root / "validation/data/vle" / name
        if path.is_file():
            for key, refs in load(path)["pairs"].items():
                if set(key.split("+")) == set(pair):
                    for ref in refs:
                        hits.setdefault(ref["doi"], []).append({"index": name, "record": ref})
    return hits


def recipes(root, pair):
    """The fit definitions the fitter itself would use for the pair (FITS and GENERATED), by importing it."""
    sys.path.insert(0, str(root / "validation/python"))
    try:
        import fit_parameters as fitter
    except ImportError as e:
        return None, f"fit_parameters.py could not be imported ({e}); install validation/python/requirements.txt"
    finally:
        sys.path.pop(0)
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
                path = root / "validation/data" / key
                data = load(path)
                row[role].append({"path": key, "source": data.get("source"), "kind": data.get("kind"),
                                  "P_kPa": data.get("P_kPa"), "T_K": data.get("T_K"),
                                  "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
        specs.append(row)
    return specs, None


def replay(root, path, dst, pointer, time_ms):
    """Run a request with the clone's command line, with CHEPTA's own time limit (--time-ms) and a process time limit
    a minute longer; a replay that overruns both is stopped and reported, never waited for."""
    err_path = dst.with_suffix(".stderr.txt")
    try:
        with dst.open("w") as out, err_path.open("w") as err:
            p = subprocess.run(["node", "bin/chepta.mjs", "request", str(path.resolve()), "--time-ms", str(time_ms)],
                               cwd=root, stdout=out, stderr=err, timeout=time_ms / 1000 + 60)
    except subprocess.TimeoutExpired:
        return {"exit": None, "outcome": "stopped", "note": f"the process ran past {time_ms / 1000 + 60:.0f} s and was stopped",
                "quantity": None, "input_hash": None}
    if not dst.stat().st_size:
        raise RuntimeError(f"no result; see {err_path}")
    result = load(dst)
    observation = None
    if pointer and result.get("outcome") == "ok":
        observation = number(pointer_value(result, pointer))
    return {"exit": p.returncode, "outcome": result.get("outcome"), "quantity": observation,
            "input_hash": result.get("reproduction", {}).get("input_hash")}


def listing(root, pair, model, T):
    existing = records(root, pair, model)
    report = {
        "pair": pair, "model": model,
        "installed_sets": [{"set": r.get("set"), "tier": r.get("tier"), "default": r.get("default"), "T_range_K": r.get("T_range_K"),
                            "T_in_recorded_range": (r["T_range_K"][0] <= T <= r["T_range_K"][1]) if (r.get("T_range_K") and T is not None) else None,
                            "quality_warning": r.get("quality_warning")} for r in existing],
        "indexed_dois": sorted(index_hits(root, pair)),
    }
    defs, why = recipes(root, pair)
    report["fit_definitions"] = defs
    if why:
        report["fit_definitions_note"] = why
    report["available_fit"] = None if defs is None else any(model in d["models"] for d in defs)
    return report, existing


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--chepta", type=Path, default=ROOT, help="the CHEPTA clone (default: the one holding this script)")
    p.add_argument("--pair", nargs=2, required=True, metavar=("A", "B"), help="two CHEPTA component ids")
    p.add_argument("--model", choices=MODELS, required=True)
    p.add_argument("--temperature-k", type=float, help="the operating temperature, to check each set's recorded range")
    p.add_argument("--pressure-kpa", type=float, help="the operating pressure (reported; compare it with the sources' pressures)")
    p.add_argument("--run", type=Path, help="a new directory: refit the pair in a temporary clone of HEAD (an experiment, not a data change)")
    p.add_argument("--request", type=Path, help="with --run: a request to replay before and after the refit")
    p.add_argument("--quantity", help="with --request: a JSON pointer to a number of the result to compare, e.g. /value/streams/S3/T_K")
    p.add_argument("--replay-time-ms", type=int, default=300000, help="CHEPTA's time limit for each replay (default 300000)")
    p.add_argument("--prepare-data", type=Path, metavar="CACHE", help="with --run: run vle_batch.py for the pair in the clone first (reads the ThermoML Archive: network)")
    a = p.parse_args()
    if len(set(a.pair)) != 2 or not all(re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]*", x) for x in a.pair):
        p.error("give two distinct CHEPTA component ids")
    for v in (a.temperature_k, a.pressure_kpa):
        if v is not None and not (math.isfinite(v) and v > 0):
            p.error("T and P must be positive")
    if a.quantity and not a.request:
        p.error("--quantity needs --request")
    if (a.request or a.prepare_data) and not a.run:
        p.error("--request and --prepare-data need --run")
    if a.replay_time_ms <= 0:
        p.error("--replay-time-ms must be positive")
    pair, key = list(a.pair), "+".join(sorted(a.pair))
    root = a.chepta.resolve()
    registered = load(root / "src/data/components.json")["components"]
    missing = [x for x in pair if x not in registered]
    if missing:
        raise ValueError(f"{', '.join(missing)} not in CHEPTA: propose to add it (AGENTS.md rule 8; gap_report.py --new ID:CAS)")
    op = {"T_K": a.temperature_k, "P_kPa": a.pressure_kpa}

    if not a.run:
        report, _ = listing(root, pair, a.model, a.temperature_k)
        dirty = git(root, "status", "--porcelain", "--untracked-files=no", "--", "src/data", "validation") != ""
        emit({"note": "A listing of this working tree; nothing was fitted. --run refits in a temporary clone of HEAD, as an experiment, not a data change.",
              "tree": str(root), "commit": git(root, "rev-parse", "HEAD"), "data_local_changes": dirty, "operating_point": op, **report,
              "pressure_applicability": "Compare the sources' pressures, phases and compositions with the operating point."})
        return 0

    check_fitter_flags(root)
    commit = git(root, "rev-parse", "HEAD")
    a.run.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory() as tmp:
        # exactly HEAD, even when the working tree holds changes
        clone = Path(tmp) / "engine"
        git(root, "clone", "--quiet", "--shared", "--no-checkout", str(root), str(clone))
        git(clone, "checkout", "--quiet", "--detach", commit)
        check_fitter_flags(clone)
        report, existing = listing(clone, pair, a.model, a.temperature_k)
        report = {"experiment": EXPERIMENT, "engine_commit": commit, "operating_point": op, **report}
        write_json(a.run / "archive-hits.json", index_hits(clone, pair))
        write_json(a.run / "before-pairs.json", existing)
        if a.request:
            (a.run / "input.request.json").write_bytes(a.request.read_bytes())
            report["baseline_run"] = replay(clone, a.run / "input.request.json", a.run / "before.output.json", a.quantity, a.replay_time_ms)
        if a.prepare_data:
            cmd = [sys.executable, "validation/python/vle_batch.py", "--cache", str(a.prepare_data.resolve()), "--pairs", key]
            with (a.run / "prepare.log").open("w") as out:
                proc = subprocess.run(cmd, cwd=clone, stdout=out, stderr=subprocess.STDOUT)
            if proc.returncode:
                raise RuntimeError(f"data preparation failed; see {a.run / 'prepare.log'}")
            report["fit_definitions"], _ = recipes(clone, pair)
            report["available_fit"] = report["fit_definitions"] is not None and any(a.model in d["models"] for d in report["fit_definitions"])
        if report["fit_definitions"] is None:
            raise RuntimeError(report.get("fit_definitions_note", "the fitter could not be imported"))
        supported = report["available_fit"]
        if supported:
            with (a.run / "fit.log").open("w") as out:
                proc = subprocess.run([sys.executable, "validation/python/fit_parameters.py", "--models", a.model, "--only", key, "--write"],
                                      cwd=clone, stdout=out, stderr=subprocess.STDOUT)
            if proc.returncode:
                raise RuntimeError(f"fit failed; see {a.run / 'fit.log'}")
            after = records(clone, pair, a.model)
            write_json(a.run / "after-pairs.json", after)
            report["pair_records_changed"] = existing != after
            report["status"] = "fit attempted (an experiment): read fit.log for the deviations, the points left out and any refusal"
            if a.request:
                report["candidate_run"] = replay(clone, a.run / "input.request.json", a.run / "after.output.json", a.quantity, a.replay_time_ms)
                before, after_value = report["baseline_run"]["quantity"], report["candidate_run"]["quantity"]
                if before is not None and after_value is not None:
                    report["impact"] = {"pointer": a.quantity, "before": before, "after": after_value, "difference": after_value - before}
        else:
            report["status"] = "no fit definition of this model for the pair; see archive-hits.json for open data to add (DATA_RULES section 5)"
        # the clone's changes (new data files included) as a patch, for a person to read; never applied here
        git(clone, "add", "-A")
        with (a.run / "experiment.patch").open("wb") as patch:
            subprocess.run(["git", "-C", str(clone), "diff", "--cached", "--binary"], stdout=patch, check=True)
        write_json(a.run / "job.json", report)
        emit({"experiment": EXPERIMENT, "status": report["status"], "directory": str(a.run), "fit_definition_available": supported})
        return 0 if supported else 1


if __name__ == "__main__":
    try:
        sys.exit(main() or 0)
    except (ValueError, OSError, KeyError, TypeError, RuntimeError, subprocess.SubprocessError) as error:
        print(f"Error: {error}", file=sys.stderr)
        sys.exit(2)
