"""Run public CHEPTA-Lab development requests on a candidate CHEPTA checkout.
Save exact inputs and native full outputs in a fresh directory, even for refusals.
"""

import argparse
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

CASE = Path("cases/methanol-co2-campos-2022/results-chepta-0.6.3")
UNIT = "mini-ph-H2-CO2-H2O-mhv1"
COLUMN = "col-mhv1-BF0.48672"


def inspect_run(name, out, req):
    if out.get("outcome") != "ok":
        return {"pass": False, "outcome": out.get("outcome"), "error": out.get("error")}
    checks = out["checks"]
    v = out["value"]
    streams = v["streams"]
    obs = {}

    def check(key, value, tolerance):
        value = float(value)
        obs[key] = {
            "residual": value,
            "abs_tolerance": tolerance,
            "pass": math.isfinite(value) and abs(value) <= tolerance,
        }

    if name == UNIT:
        check("T_out_minus_T_in_K", streams["S2"]["T_K"] - streams["S1"]["T_K"], 1e-6)
        check("VF_minus_one", streams["S2"]["VF"] - 1, 1e-9)
    elif name == COLUMN:
        ratio = streams["30-WATER"]["F_kmol_h"] / streams["in0-29"]["F_kmol_h"]
        target = next(
            b for b in req["input"]["flowsheet"]["blocks"] if b["id"] == "COLUMN"
        )["spec"]["specifications"][0]["value"]
        check("bottoms_over_feed_minus_target", ratio - target, 1e-8)
    else:
        if not v["loops"]:
            raise ValueError("Expected a closed recycle flowsheet.")
        for n, loop in enumerate(v["loops"]):
            check(f"loop_{n}_residual", loop["residual"], loop["tolerance"])
        for k in ("31-MEOH", "30-WATER"):
            if not streams[k]["F_kmol_h"] > 0:
                raise ValueError(f"Zero product flow for {k}")
        column = next(
            b["spec"]
            for b in req["input"]["flowsheet"]["blocks"]
            if b["id"] == "COLUMN"
        )
        check(
            "condenser_temperature_K",
            streams["31-MEOH"]["T_K"] - column["condenser_T_K"],
            1e-5,
        )
        check(
            "reboiler_temperature_K",
            streams["30-WATER"]["T_K"] - column["reboiler_T_K"],
            1e-5,
        )
    for block, details in checks.get("columns", {}).items():
        for equation, residual in details["residuals"].items():
            check(f"{block}_{equation}", residual, details["tolerances"][equation])
    check("material_kmol_h", checks["material_kmol_h"], 0.01)
    check("energy_kW", checks["energy_kW"], 1.0)
    return {
        "pass": all(v["pass"] for v in obs.values()),
        "outcome": "ok",
        "observations": obs,
        "extrapolations": len(v.get("extrapolations", [])),
        "basis": "numerical regression; full native qualifications are in the raw output",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--core", required=True, type=Path)
    parser.add_argument("--lab", required=True, type=Path)
    parser.add_argument(
        "--out",
        required=True,
        type=Path,
        help="New directory for requests, outputs and report",
    )
    parser.add_argument(
        "--plant",
        choices=["broyden", "direct"],
        help="Also run the full MHV1 plant at this method.",
    )
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    report = {"commits": {}, "runs": {}}
    for label, path in (("core", args.core), ("lab", args.lab)):
        git = ["git", "-C", str(path)]
        report["commits"][label] = dict(
            head=subprocess.check_output(
                [*git, "rev-parse", "HEAD"], text=True
            ).strip(),
            dirty=bool(subprocess.check_output([*git, "status", "--porcelain"])),
        )
    for name in [UNIT, COLUMN] + (["plant-mhv1"] if args.plant else []):
        raw = (args.lab / CASE / f"{name}.request.json").read_bytes()
        req = json.loads(raw)
        if name == "plant-mhv1" and args.plant == "direct":
            req["input"]["flowsheet"]["solver"]["method"] = "direct"
            raw = json.dumps(req).encode()
        key = name + (
            "-direct" if name == "plant-mhv1" and args.plant == "direct" else ""
        )
        (args.out / f"{key}.request.json").write_bytes(raw)
        limit = 1100000 if name == "plant-mhv1" else 300000
        proc = subprocess.run(
            [
                "node",
                str(args.core / "bin/chepta.mjs"),
                "request",
                "-",
                "--time-ms",
                str(limit),
                "--compact",
            ],
            input=raw,
            capture_output=True,
            timeout=limit / 1000 + 60,
        )
        (args.out / f"{key}.output.json").write_bytes(proc.stdout)
        (args.out / f"{key}.stderr.txt").write_bytes(proc.stderr)
        try:
            observation = inspect_run(name, json.loads(proc.stdout), req)
        except (ValueError, TypeError, KeyError, ZeroDivisionError) as exc:
            observation = {"pass": False, "reason": str(exc)}
        observation.update(
            input_sha256=hashlib.sha256(raw).hexdigest(),
            output_sha256=hashlib.sha256(proc.stdout).hexdigest(),
            exit_code=proc.returncode,
        )
        if proc.returncode:
            observation["pass"] = False
        report["runs"][key] = observation
        (args.out / "report.json").write_text(
            json.dumps(report, indent=2, allow_nan=False) + "\n"
        )
    print(json.dumps(report, indent=2, allow_nan=False))
    return 0 if all(row["pass"] for row in report["runs"].values()) else 1


if __name__ == "__main__":
    sys.exit(main())
