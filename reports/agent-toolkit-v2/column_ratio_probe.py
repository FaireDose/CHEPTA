#!/usr/bin/env python3
"""Test a bottoms/feed specification through the fixed-flow path for an isolated, fixed-feed column."""
import argparse
import hashlib
import json
import math
import subprocess
from pathlib import Path


def derive(request, column_id):
    if request.get("capability") != "solve_flowsheet" or set(request["input"]) != {"flowsheet"}:
        raise ValueError("expected a single flowsheet solve")
    flowsheet = request["input"]["flowsheet"]
    if set(flowsheet) - {"components", "thermo", "blocks", "streams"}:
        raise ValueError("the probe requires a fixed operating point without other flowsheet settings")
    blocks = {b["id"]: b for b in flowsheet["blocks"]}
    column = blocks[column_id]
    if column["type"] != "column" or any(b["type"] not in ("feed", "product") for bid,b in blocks.items() if bid != column_id):
        raise ValueError("use an isolated column with fixed material feeds and products")
    inlet = [s for s in flowsheet["streams"] if s["to"].split(".")[0] == column_id]
    bottoms = [s for s in flowsheet["streams"] if s["from"] == column_id + ".bottoms"]
    if len(inlet) != 1 or len(bottoms) != 1:
        raise ValueError("this probe supports one feed and one bottoms stream")
    feed = blocks[inlet[0]["from"].split(".")[0]]
    if feed["type"] != "feed" or inlet[0]["from"] != feed["id"] + ".out":
        raise ValueError("the column inlet must come directly from the specified feed")
    spec = column["spec"]
    targets = spec.get("specifications", [])
    if len(targets) != 1 or spec.get("mode") != "rigorous" or "bottoms_kmol_h" in spec:
        raise ValueError("expected a rigorous column with one design specification")
    t = targets[0]
    if set(t) != {"kind","numerator","denominator","value"} or (t["kind"], t["numerator"], t["denominator"]) != ("flow_ratio","bottoms","feed"):
        raise ValueError("expected a molar bottoms/feed flow ratio in the string-port representation")
    flows = feed["spec"]["flow_kmol_h"]
    if not isinstance(flows, dict) or not flows or not all(math.isfinite(f) and f >= 0 for f in flows.values()):
        raise ValueError("the feed needs fixed nonnegative component flows in kmol/h")
    total = math.fsum(flows.values())
    ratio = t["value"]
    if total <= 0 or not 0 < ratio < 1:
        raise ValueError("the feed must be positive and the target ratio strictly between zero and one")
    # Only the private request loaded by this process is modified.
    spec.pop("specifications")
    spec["bottoms_kmol_h"] = total * ratio
    return inlet[0]["id"], bottoms[0]["id"], ratio, total * ratio


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--chepta", type=Path, required=True)
    p.add_argument("--request", type=Path, required=True)
    p.add_argument("--column", default="COLUMN")
    p.add_argument("--work", type=Path, required=True, help="new directory for request, output and comparison")
    p.add_argument("--seconds", type=int, default=300)
    a = p.parse_args()
    try:
        if a.seconds < 1:
            p.error("--seconds must be positive")
        original = a.request.read_bytes()
        request = json.loads(original)
        inlet, bottoms, ratio, target = derive(request, a.column)
        revision = subprocess.check_output(["git", "-C", str(a.chepta), "rev-parse", "HEAD"], text=True).strip()
        a.work.mkdir(parents=True, exist_ok=False)
        generated = a.work/"fixed-flow.request.json"
        generated.write_text(json.dumps(request, indent=2)+"\n", encoding="utf8")
        output = a.work/"fixed-flow.output.json"
        proc = subprocess.run(["node", str(a.chepta/"bin/chepta.mjs"), "request", str(generated),
                               "--time-ms", str(1000*a.seconds)], capture_output=True, timeout=a.seconds+25)
        output.write_bytes(proc.stdout)
        if proc.stderr:
            (a.work/"solver.stderr.txt").write_bytes(proc.stderr)
        result = json.loads(proc.stdout)
        summary = {"original_request": a.request.name, "original_sha256": hashlib.sha256(original).hexdigest(),
                   "engine_head": revision, "target_ratio": ratio, "fixed_bottoms_kmol_h": target,
                   "outcome": result["outcome"], "passed": False}
        if result["outcome"] == "ok":
            streams = result["value"]["streams"]
            actual = streams[bottoms]["F_kmol_h"]/streams[inlet]["F_kmol_h"]
            summary.update(actual_ratio=actual, ratio_residual=actual-ratio,
                           solver_seconds=result["run"]["timing"]["total_s"],
                           material_residual_kmol_h=result["checks"]["material_kmol_h"],
                           energy_residual_kW=result["checks"]["energy_kW"],
                           passed=math.isclose(actual, ratio, rel_tol=1e-8, abs_tol=1e-10))
        else:
            summary["error"] = (result.get("error") or {}).get("code")
        encoded = json.dumps(summary, indent=2)
        (a.work/"comparison.json").write_text(encoded+"\n", encoding="utf8")
        print(encoded)
        return int(not summary["passed"])
    except (OSError, ValueError, KeyError, TypeError, ZeroDivisionError, subprocess.SubprocessError) as e:
        p.error(str(e))


if __name__ == "__main__":
    raise SystemExit(main())
