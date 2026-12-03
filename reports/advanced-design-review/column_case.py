"""Solve Lab's public M9 trace-bottoms ratio via a measured-response bracket on bottoms flow."""

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

from engines.design import bracketed_spec

CASE = Path("cases/methanol-co2-campos-2022/results-chepta-0.6.3")


def run_case(core, lab, save=None):
    original = (lab / CASE / "col-mhv1-ratioB0.00015.request.json").read_bytes()
    trials = []
    if save is not None:
        save.mkdir(parents=True, exist_ok=False)

    def evaluate(flow):
        req = json.loads(original)
        fs = req["input"]["flowsheet"]
        spec = next(b for b in fs["blocks"] if b["id"] == "COLUMN")["spec"]
        original_spec = spec.pop("specifications")
        if original_spec != [
            dict(
                kind="component_ratio",
                product="bottoms",
                component="methanol",
                relative_to="water",
                value=0.00015,
                basis="mole",
            )
        ]:
            raise ValueError("Unexpected M9 input. Check target and basis.")
        spec["bottoms_kmol_h"] = flow
        raw = json.dumps(req).encode()
        proc = subprocess.run(
            [
                "node",
                str(core / "bin/chepta.mjs"),
                "request",
                "-",
                "--time-ms",
                "120000",
                "--compact",
            ],
            input=raw,
            capture_output=True,
            timeout=140,
        )
        if save is not None:
            index = len(trials) + 1
            (save / f"trial-{index}.output.json").write_bytes(proc.stdout)
            (save / f"trial-{index}.request.json").write_bytes(raw)
        out = json.loads(proc.stdout)
        if proc.returncode or out["outcome"] != "ok":
            raise ValueError(
                f"Trial at {flow} kmol/h refused: {out.get('error', out['outcome'])}"
            )
        streams = out["value"]["streams"]
        bottom = streams["30-WATER"]

        def flows(s):
            return s["flow_kmol_h"]

        feed = flows(streams["in0-29"])
        outlets = [flows(streams[k]) for k in ("30-WATER", "31-MEOH", "32")]
        closure = max(
            abs(sum(prod.get(c, 0) for prod in outlets) - rate)
            for c, rate in feed.items()
        )
        if closure > 0.001 or abs(flow - bottom["F_kmol_h"]) > 0.001:
            raise ValueError(f"Closure above 0.001 kmol/h at {flow}.")
        z = flows(bottom)
        trials.append(
            dict(
                bottoms_kmol_h=flow,
                component_closure_kmol_h=closure,
                run=out.get("run", {}).get("id"),
                native_input_hash=out["reproduction"]["input_hash"],
            )
        )
        return z["methanol"] / z["water"]

    # Lab's converged B4581 and TB374.1 runs bracket the requested product ratio.
    # These are case-specific warm bounds, not design constants for other feeds.
    solved = bracketed_spec(evaluate, (4581, 4583.04), 0.00015, 1e-8)
    return dict(
        case="M9 bottoms methanol/water molar ratio",
        input_sha256=hashlib.sha256(original).hexdigest(),
        solver=solved,
        checks=trials,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--core", required=True, type=Path)
    p.add_argument("--lab", required=True, type=Path)
    p.add_argument(
        "--raw", type=Path, help="Directory for full native requests and outputs."
    )
    a = p.parse_args()
    print(json.dumps(run_case(a.core, a.lab, a.raw), indent=2, allow_nan=False))
