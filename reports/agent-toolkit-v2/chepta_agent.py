#!/usr/bin/env python3
"""Read-only development helpers for CHEPTA and CHEPTA-Lab.

From CHEPTA-Lab:
    python3 chepta_agent.py case benzene-toluene-chemsep-b2

From either repository:
    python3 chepta_agent.py diff baseline.json rerun.json
    python3 chepta_agent.py diff baseline.json rerun.json --pointer /result/streams

Exit codes: 0 for a successful inventory or equal values, 1 for a difference,
2 for invalid arguments or an unreadable input. Requires Python 3.9+.
"""

import argparse
import json
import math
import os
import re
from itertools import islice
from pathlib import Path


GROUP_PATTERNS = {
    "scripts": ("*.py", "*.mjs", "*.js", "*.sh"),
    "requests and inputs": ("*request*.json", "*input*.json", "*.chepta.json"),
    "results": ("*result*.json", "*response*.json", "*output*.json"),
    "records": ("*.md", "*.csv", "*.tsv"),
}


def positive_int(text):
    value = int(text)
    if value < 1:
        raise argparse.ArgumentTypeError("expected a positive integer")
    return value


def case_inventory(root, case_id, limit):
    if not case_id or Path(case_id).name != case_id or case_id in (".", ".."):
        raise ValueError("expected a case folder name")
    cases = root / "cases"
    case = cases / case_id
    if case.is_symlink() or not case.is_dir():
        raise ValueError(f"case folder not found: {case}")
    print(f"Case: {case.relative_to(root)}")
    package = root / "package.json"
    if package.is_file():
        manifest = read_json(package)
        dependencies = manifest.get("dependencies", {}) if isinstance(manifest, dict) else {}
        pin = dependencies.get("chepta") if isinstance(dependencies, dict) else None
        if pin is not None:
            print(f"CHEPTA dependency: {pin}")

    groups = {name: [] for name in (*GROUP_PATTERNS, "other JSON")}
    for directory, folders, files in os.walk(case):
        folders[:] = sorted(name for name in folders if not name.startswith("."))
        for name in sorted(files):
            path = Path(directory) / name
            if name.startswith(".") or path.is_symlink():
                continue
            relative = path.relative_to(root)
            for label, patterns in GROUP_PATTERNS.items():
                if any(path.match(pattern) for pattern in patterns):
                    groups[label].append(relative)
                    break
            else:
                if path.suffix.lower() == ".json":
                    label = (
                        "results"
                        if any(part.startswith("results") for part in path.relative_to(case).parts[:-1])
                        else "other JSON"
                    )
                    groups[label].append(relative)

    for label, paths in groups.items():
        if paths:
            print(f"\n{label.capitalize()} ({len(paths)})")
            for path in paths[:limit]:
                print(f"  {path}")
            if len(paths) > limit:
                print(f"  … {len(paths) - limit} more")
    shared = [
        name
        for name in ("rerun_chepta_requests.py", "compare_chepta_reruns.py")
        if (root / "scripts" / name).is_file()
    ]
    if shared:
        print("\nShared Lab scripts")
        for name in shared:
            print(f"  scripts/{name}")
    return 0


def reject_constant(value):
    raise ValueError(f"invalid JSON number: {value}")


def finite_float(value):
    number = float(value)
    if not math.isfinite(number):
        reject_constant(value)
    return number


def read_json(path):
    try:
        with path.open(encoding="utf-8") as handle:
            return json.load(handle, parse_constant=reject_constant, parse_float=finite_float)
    except ValueError as error:
        raise ValueError(f"{path}: {error}") from error


def pointer_value(value, pointer):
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


def child_pointer(pointer, key):
    escaped = str(key).replace("~", "~0").replace("/", "~1")
    return f"{pointer}/{escaped}"


def preview(value):
    if isinstance(value, dict):
        return f"object ({len(value)} keys)"
    if isinstance(value, list):
        return f"array ({len(value)} items)"
    text = json.dumps(value)
    return text if len(text) <= 96 else text[:93] + "..."


def differences(before, after, pointer, tolerance):
    if isinstance(before, dict) and isinstance(after, dict):
        for key in sorted(before.keys() | after.keys()):
            child = child_pointer(pointer, key)
            if key not in before:
                yield child, f"added {preview(after[key])}"
            elif key not in after:
                yield child, f"removed {preview(before[key])}"
            else:
                yield from differences(before[key], after[key], child, tolerance)
        return
    if isinstance(before, list) and isinstance(after, list):
        if len(before) != len(after):
            yield pointer, f"array length {len(before)} → {len(after)}"
        for index, (old, new) in enumerate(zip(before, after)):
            yield from differences(old, new, child_pointer(pointer, index), tolerance)
        return
    if type(before) in (int, float) and type(after) in (int, float):
        same = before == after or (tolerance > 0 and abs(before - after) <= tolerance)
    else:
        same = type(before) is type(after) and before == after
    if not same:
        yield pointer, f"{preview(before)} → {preview(after)}"


def compare(args):
    before = pointer_value(read_json(args.baseline), args.pointer)
    after = pointer_value(read_json(args.rerun), args.pointer)
    changes = list(islice(differences(before, after, args.pointer, args.abs_tol), args.limit + 1))
    if not changes:
        print("No differences in the selected JSON values.")
        return 0
    for pointer, message in changes[:args.limit]:
        print(f"{pointer or '(root)'}: {message}")
    if len(changes) > args.limit:
        print("More differences omitted. Use --pointer or increase --limit.")
    return 1


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    case = commands.add_parser("case", help="show the main files for one Lab case")
    case.add_argument("case_id")
    case.add_argument("--root", type=Path, default=Path.cwd(), help="CHEPTA-Lab checkout")
    case.add_argument("--limit", type=positive_int, default=8, help="paths per category")
    diff = commands.add_parser("diff", help="compare two JSON results")
    diff.add_argument("baseline", type=Path)
    diff.add_argument("rerun", type=Path)
    diff.add_argument("--pointer", default="", help="JSON pointer to a subtree")
    diff.add_argument("--limit", type=positive_int, default=12, help="differences to print")
    diff.add_argument("--abs-tol", type=float, default=0.0, help="optional absolute numeric tolerance")
    args = parser.parse_args()
    try:
        if args.command == "case":
            return case_inventory(args.root.resolve(), args.case_id, args.limit)
        if not math.isfinite(args.abs_tol) or args.abs_tol < 0:
            raise ValueError("--abs-tol must be finite and nonnegative")
        return compare(args)
    except (OSError, ValueError, OverflowError, RecursionError) as error:
        parser.exit(2, f"{parser.prog}: {error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
