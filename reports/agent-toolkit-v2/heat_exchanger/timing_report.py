#!/usr/bin/env python3
"""Show cost per call and cumulative cost of each exchanger in a saved CHEPTA result."""
import argparse
import json
from pathlib import Path


def summarize(result, top_blocks=0):
    timing = result.get("run", {}).get("timing") or {}
    total = timing.get("total_s")
    rows = []
    for bid, block in (result.get("value") or {}).get("blocks", {}).items():
        if block.get("type") != "hx":
            continue
        timer = timing.get("blocks", {}).get(bid, {})
        seconds, calls = timer.get("s"), timer.get("calls")
        sizing = block.get("sizing") or {}
        rows.append({"id":bid,"calls":calls,"total_s":seconds,
                     "mean_s_per_call":round(seconds/calls,3) if calls and seconds is not None else None,
                     "share_of_solve_pct":round(100*seconds/total,2) if total and seconds is not None else None,
                     "final_duty_kW":sizing.get("duty_kW"),"internal_or_end_min_K":sizing.get("dT_min_K"),
                     "zone_boundary_min_K":sizing.get("dT_min_zones_K"),"pinch":sizing.get("pinch")})
    rows.sort(key=lambda r: -(r["total_s"] or 0))
    report = {"outcome":result.get("outcome"),"error":(result.get("error") or {}).get("code"),
              "solver_seconds":total,"exchangers":rows}
    if top_blocks:
        ranks = sorted(timing.get("blocks", {}).items(), key=lambda item: -(item[1].get("s") or 0))
        report["most_expensive_blocks"] = [
            {"id":bid, "type":result["value"]["blocks"].get(bid, {}).get("type"),
             "calls":item.get("calls"), "total_s":item.get("s")}
            for bid, item in ranks[:top_blocks]]
    return report


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("result",type=Path,help="full CHEPTA output JSON")
    p.add_argument("--block",help="report just this exchanger")
    p.add_argument("--top-blocks",type=int,default=0,help="also rank N blocks by cumulative time, across all types")
    a = p.parse_args()
    try:
        result=json.loads(a.result.read_bytes())
        if not isinstance(result,dict) or "chepta_result" not in result:
            p.error("expected full CHEPTA result")
        if a.top_blocks < 0:
            p.error("--top-blocks must be zero or greater")
        report=summarize(result,a.top_blocks)
        if a.block:
            report["exchangers"]=[r for r in report["exchangers"] if r["id"]==a.block]
            if result.get("outcome")=="ok" and not report["exchangers"]:
                p.error(f"no exchanger named {a.block}")
        print(json.dumps(report,indent=2))
    except (OSError,ValueError) as exc:
        p.error(str(exc))


if __name__ == "__main__":
    main()
