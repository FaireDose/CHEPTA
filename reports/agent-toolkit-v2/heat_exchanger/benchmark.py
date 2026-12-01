#!/usr/bin/env python3
"""Compare an instrumented CHEPTA baseline with the counterflow duty predictor in disposable clones."""
import argparse
import hashlib
import json
import math
import platform
import shutil
import statistics
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_CASES = ["u-he5-dTmin2-pr", "u-he5-a6streams-dTmin2-pr", "u-he5-dTmin2-mhv1"]
PREFIX = "HX_BENCH "
AT = '  const at = (q, Q) => stream(sys, { flow_kmol_h: st.flows, P_kPa: st.P_kPa - dP * (Q > 0 ? q / Q : 0), H_kW: st.H_kW + sign * q });'


def git(path, *args):
    return subprocess.check_output(["git", "-C", str(path), *args], text=True).strip()


def insert(text, anchor, replacement):
    if text.count(anchor) != 1:
        raise ValueError(f"Instrumentation does not match this CHEPTA revision: {anchor[:60]}")
    return text.replace(anchor, replacement)


def instrument(root, candidate):
    path = root/"src/units/heat-exchange.js"
    text = path.read_text(encoding="utf8")
    # One process/worker per run. Expose counts on stderr per approach call.
    text = insert(text, AT, AT.replace("=> stream", "=> (++hxCounts.ph, stream").replace(" });", " }));"))
    text = insert(text, "function profileMinimum(H, C, Q, pts, co) {",
                  "function profileMinimum(H, C, Q, pts, co) {\n  ++hxCounts.profiles;")
    target = "export function exchangerApproach(sys, o = {}) {"
    wrapper = '''import { writeSync as writeBenchLine } from "node:fs";
let hxCounts = {ph: 0, profiles: 0, predictorTP: 0, accepted: 0};
export function exchangerApproach(sys, o = {}) {
  hxCounts = {ph: 0, profiles: 0, predictorTP: 0, accepted: 0};
  try { return measuredApproach(sys, o); }
  finally { writeBenchLine(2, "HX_BENCH " + JSON.stringify(hxCounts) + "\\n"); }
}
function measuredApproach(sys, o) {'''
    text = insert(text, target, wrapper)
    if candidate:
        text = insert(text, 'const heatAt = (side, T_K) => {', 'const heatAt = (side, T_K) => {\n        ++hxCounts.predictorTP;')
        text = insert(text, ') return checked;', ') { ++hxCounts.accepted; return checked; }')
    path.write_text(text, encoding="utf8")


def execute(root, request, block, budget, plant):
    proc = subprocess.run(["node", str(root/"bin/chepta.mjs"), "request", "--time-ms", str(budget * 1000), str(request)],
                          text=True, capture_output=True, timeout=budget+25)
    if not proc.stdout.strip():
        raise RuntimeError(proc.stderr[-600:])
    result = json.loads(proc.stdout)
    counts = [json.loads(x[len(PREFIX):]) for x in proc.stderr.splitlines() if x.startswith(PREFIX)]
    if not plant and len(counts) != 1:
        raise ValueError(f"Expected one instrumented exchanger call in {request.name}, found {len(counts)}")
    totals = {key: sum(row[key] for row in counts) for key in ("ph", "profiles", "predictorTP", "accepted")}
    datum = {"outcome": result["outcome"], "approach_calls_all_blocks": len(counts), **totals}
    if result["outcome"] == "ok":
        b = result["value"]["blocks"][block]["sizing"]
        timing = result["run"]["timing"]
        datum.update(seconds=timing["blocks"][block]["s"], whole_solve_s=timing["total_s"],
                     block_calls=timing["blocks"][block]["calls"], duty_kW=b["duty_kW"],
                     pinch_K=b["dT_min_K"], zone_min_K=b["dT_min_zones_K"], UA_kW_K=b["UA_kW_K"])
        if plant:
            flowsheet = json.loads(request.read_bytes())["input"]["flowsheet"]
            approach_ids = [b["id"] for b in flowsheet["blocks"]
                            if b["type"] == "hx" and "dTmin_K" in b.get("spec", {})]
            datum["timed_approach_blocks_calls"] = sum(timing["blocks"][bid]["calls"] for bid in approach_ids)
            datum["counter_coverage_matches"] = len(counts) == datum["timed_approach_blocks_calls"]
    else:
        datum.update(code=result.get("error", {}).get("code"))
    return result, datum


def compare(a, b, block):
    if a["outcome"] != b["outcome"]:
        return {"passed": False, "reason": "different outcomes"}
    if a["outcome"] != "ok":
        return {"passed": a.get("error", {}).get("code") == b.get("error", {}).get("code"),
                "scope": "failure outcome and error code"}
    old, new = a["value"], b["value"]
    failures, largest, examples = [], {}, {}

    def check(label, x, y, abs_tol=0, rel_tol=0, location=None):
        if x is None and y is None:
            return
        if x is None or y is None or not math.isclose(x, y, abs_tol=abs_tol, rel_tol=rel_tol):
            failures.append(label)
            examples.setdefault(label, {"location": location or block, "baseline": x, "candidate": y})
        if x is not None and y is not None:
            largest[label] = max(largest.get(label, 0), abs(x-y))

    x, y = old["blocks"][block]["sizing"], new["blocks"][block]["sizing"]
    check("duty_kW", x["duty_kW"], y["duty_kW"], 0.001, 2e-5)
    check("pinch_K", x["dT_min_K"], y["dT_min_K"], 0.001)
    check("UA_kW_K", x["UA_kW_K"], y["UA_kW_K"], 1e-6, 2e-4)
    check("pinch_location_kW", x["pinch"]["q_kW"], y["pinch"]["q_kW"], 0.01, 1e-3)
    if x["pinch"]["inside"] != y["pinch"]["inside"]:
        failures.append("internal pinch classification")
    if old["streams"].keys() != new["streams"].keys():
        failures.append("stream IDs")
    for sid in sorted(old["streams"].keys() & new["streams"].keys()):
        x, y = old["streams"][sid], new["streams"][sid]
        for field, tol, rel in [("T_K",0.005,0), ("P_kPa",1e-8,0), ("H_kW",0.001,2e-5), ("VF",1e-5,0)]:
            check(field, x[field], y[field], tol, rel, sid)
        if x["components"] != y["components"] or x["flow_kmol_h"].keys() != y["flow_kmol_h"].keys():
            failures.append("components")
        for key in sorted(x["flow_kmol_h"].keys() & y["flow_kmol_h"].keys()):
            check("component_flow_kmol_h", x["flow_kmol_h"][key], y["flow_kmol_h"][key], 1e-8, 1e-9, f"{sid}/{key}")
        if [p["type"] for p in x["phases"]] != [p["type"] for p in y["phases"]]:
            failures.append("phase types")
        for p, q in zip(x["phases"], y["phases"]):
            check("phase_fraction",p["fraction"],q["fraction"],1e-5, location=sid)
            for u,v in zip(p["composition"],q["composition"]):
                check("phase_composition",u,v,1e-5, location=sid)
    for key,tol in [("energy_kW",1e-4),("material_kmol_h",1e-7)]:
        check(key,a["checks"][key],b["checks"][key],tol, location="flowsheet balance")
    for k in ("energy_kW","material_kmol_h"):
        if not math.isfinite(a["checks"][k]) or not math.isfinite(b["checks"][k]):
            failures.append(k)
    if a.get("qualifications") != b.get("qualifications"):
        failures.append("qualifications and warnings")
    return {"passed": not failures, "failed_fields": sorted(set(failures)), "max_abs_difference": largest,
            "first_numeric_failure": examples, "balance_residuals": {
                key: {"baseline": a["checks"][key], "candidate": b["checks"][key]}
                for key in ("material_kmol_h", "energy_kW")}}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--chepta", required=True, type=Path, help="trusted local CHEPTA Git checkout")
    p.add_argument("--lab", type=Path, help="Lab checkout for default HE5 cases")
    p.add_argument("--request", action="append", type=Path, help="standalone solve_flowsheet request, repeatable")
    p.add_argument("--block", default="HE5")
    p.add_argument("--repeats", type=int, default=3)
    p.add_argument("--candidate-first", action="store_true", help="reverse the initial run order")
    p.add_argument("--out", type=Path, required=True, help="new JSON file (stdout prints a compact table)")
    p.add_argument("--upstream-tests", action="store_true")
    p.add_argument("--save-full", type=Path, help="new directory for complete solver outputs from every repetition")
    p.add_argument("--plant", action="store_true", help="multiple exchanger calls allowed; also report whole-plant time")
    p.add_argument("--seconds", type=int, default=120, help="per-run CHEPTA time budget")
    args = p.parse_args()
    if args.seconds < 1 or args.repeats < 1 or not (args.lab or args.request):
        p.error("supply --lab or --request, and at least one repetition")
    files = args.request or [args.lab/"cases/methanol-co2-campos-2022/results-chepta-0.6.3"/(i+".request.json")
                             for i in DEFAULT_CASES]
    if args.out.exists():
        p.error("--out already exists; select a new output file")
    if args.save_full:
        args.save_full.mkdir(parents=True, exist_ok=False)
    rev = git(args.chepta,"rev-parse","HEAD")
    report = {"chepta_commit":rev,"first_variant":"candidate" if args.candidate_first else "baseline",
              "node":subprocess.check_output(["node","--version"],text=True).strip(),
              "platform":platform.platform(),"arch":platform.machine(),"cases":[]}
    if args.lab:
        report["lab_commit"] = git(args.lab,"rev-parse","HEAD")
    passed = True
    with tempfile.TemporaryDirectory() as tmp:
        roots = {}
        for mode in ("baseline","candidate"):
            root = Path(tmp)/mode
            git(args.chepta,"clone","--quiet","--no-hardlinks",str(args.chepta.resolve()),str(root))
            git(root,"checkout","--quiet","--detach",rev)
            if mode == "candidate":
                git(root, "apply",str(HERE/"experiment.patch"))
                shutil.copyfile(HERE/"duty-predictor.js", root/"src/units/duty-predictor.js")
                if args.upstream_tests:
                    tests = ["test/heat-exchange.test.js","test/energy-streams.test.js","test/rating.test.js"]
                    result = subprocess.run(["node","--test",*tests],cwd=root,capture_output=True,text=True)
                    report["upstream_tests"] = {"files":tests,"exit":result.returncode,
                                                "tail":result.stdout.splitlines()[-10:]}
                    passed &= result.returncode == 0
            instrument(root, mode == "candidate")
            roots[mode] = root
        for case_number, request in enumerate(files, start=1):
            print("Testing",request.name, file=sys.stderr, flush=True)
            case = {"request":request.name,"sha256":hashlib.sha256(request.read_bytes()).hexdigest(),
                    "runs":{"baseline":[],"candidate":[]},"checks":[]}
            for i in range(args.repeats):
                outputs = {}
                for mode in (("candidate","baseline") if (i+args.candidate_first)%2 else ("baseline","candidate")):
                    outputs[mode], row = execute(roots[mode],request.resolve(),args.block,args.seconds,args.plant)
                    if args.save_full:
                        name = f"{case_number:02d}-{request.stem}-{mode}-{i+1}.json"
                        (args.save_full/name).write_text(json.dumps(outputs[mode])+"\n", encoding="utf8")
                        row["saved_result"] = name
                    case["runs"][mode].append(row)
                check = compare(outputs["baseline"],outputs["candidate"],args.block)
                case["checks"].append(check)
                passed &= check["passed"]
            case["median_seconds"] = {mode:statistics.median(r["seconds"] for r in rows)
                                      for mode,rows in case["runs"].items() if all("seconds" in r for r in rows)}
            if args.plant:
                case["median_plant_seconds"] = {mode:statistics.median(r["whole_solve_s"] for r in rows)
                                                for mode,rows in case["runs"].items() if all("whole_solve_s" in r for r in rows)}
                # A timeout or failure is a useful diagnostic, but does not verify a whole plant.
                passed &= len(case["median_plant_seconds"]) == 2
            report["cases"].append(case)
            print(request.name,case["median_seconds"],"checks:",all(c["passed"] for c in case["checks"]),flush=True)
    report["passed"] = bool(passed)
    with args.out.open("x",encoding="utf8") as out:
        json.dump(report,out,indent=2)
        out.write("\n")
    return int(not passed)


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, KeyError, RuntimeError, ValueError, subprocess.SubprocessError) as error:
        raise SystemExit(f"Benchmark stopped: {error}")
