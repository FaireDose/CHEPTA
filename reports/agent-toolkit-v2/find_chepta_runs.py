#!/usr/bin/env python3
"""Find a small, previously attempted simulation inside a CHEPTA-Lab run directory.

Example:
  python3 find_chepta_runs.py cases/methanol-co2-campos-2022/results-chepta-0.6.3 \
      --unit FLASH3 --component carbon-dioxide --model PR --mixing MHV1 --outcome ok

Searches sibling *.request.json files only. The method filters refer to the
flowsheet (or standalone column) method. An individual block may override it.
A recorded 'ok' is an execution outcome, not an engineering acceptance.
Prints one JSON document. Exit 0 for matches, 1 for none, 2 for usage errors.
"""
import argparse
import json
import sys
from pathlib import Path


def read_object(path):
    data = json.loads(path.read_bytes())
    if not isinstance(data, dict):
        raise ValueError("expected a JSON object")
    return data


def examine(request, args):
    data = request.get("input", {})
    capability = request.get("capability")
    if capability == "solve_flowsheet":
        model = data["flowsheet"]
        blocks = model["blocks"]
    elif capability == "solve_column":
        model = data
        blocks = [{"type": "column"}]
    else:
        return None
    thermo = model.get("thermo", {})
    components = model.get("components", [])
    if any(item not in components for item in args.component):
        return None
    if args.model and thermo.get("model") != args.model:
        return None
    if args.mixing and thermo.get("mixing") != args.mixing:
        return None
    units = [b for b in blocks if b.get("type") not in ("feed", "product")]
    matches = [b for b in units if args.unit in (b.get("type"), b.get("id"))] if args.unit else units
    if args.unit and not matches:
        return None
    return {"equipment_count": len(units), "matching_equipment": [
        {"id": b.get("id"), "type": b["type"]} for b in matches[:8]
    ], "matching_equipment_count": len(matches), "thermo": thermo}


def recorded_result(path, issues):
    prefix = path.name[:-len(".request.json")]
    for suffix in (".summary.json", ".output.json"):
        result_path = path.with_name(prefix + suffix)
        if not result_path.is_file():
            continue
        try:
            result = read_object(result_path)
            outcome = result.get("outcome")
            if not isinstance(outcome, str) or not outcome:
                raise ValueError("missing outcome")
            return {"outcome": outcome, "result": result_path.name}
        except (ValueError, OSError) as error:
            issues.append(f"{result_path.name}: {error}")
    return {"outcome": "unrecorded", "result": None}


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("folder", type=Path, help="one development-case results directory")
    parser.add_argument("--unit", help="exact block id or type, e.g. FLASH3 or flash")
    parser.add_argument("--component", action="append", default=[], help="required component id, repeatable")
    parser.add_argument("--model", help="base method, e.g. PR")
    parser.add_argument("--mixing", help="mixing rule, e.g. MHV1")
    parser.add_argument("--outcome", help="recorded engine outcome, or unrecorded")
    parser.add_argument("--limit", type=int, default=5)
    args = parser.parse_args()
    if not args.folder.is_dir() or args.limit < 1:
        parser.error("provide an existing run directory and a positive limit")
    results, issues = [], []
    files = sorted(args.folder.glob("*.request.json"))
    for path in files:
        try:
            info = examine(read_object(path), args)
            if info is None:
                continue
            result = recorded_result(path, issues)
            if not args.outcome or args.outcome == result["outcome"]:
                results.append({"request": path.name, **info, **result})
        except (ValueError, KeyError, TypeError, AttributeError, OSError) as error:
            issues.append(f"{path.name}: {error}")
    results.sort(key=lambda row: (row["equipment_count"], row["request"]))
    print(json.dumps({"folder": str(args.folder), "requests_searched": len(files),
                      "matches": len(results), "runs": results[:args.limit],
                      "read_issues": len(issues), "first_issues": issues[:3]}, indent=2))
    return 0 if results else 1


if __name__ == "__main__":
    sys.exit(main())
