"""Shared JSON I/O for the standalone tools."""
import json
import math
import sys
import subprocess
from pathlib import Path


def load(path):
    def reject(token):
        raise ValueError(f"invalid JSON number {token}")
    return json.loads(Path(path).read_text(encoding="utf-8"), parse_constant=reject)


def number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f"expected a finite number, got {value!r}")
    return value


def emit(data):
    print(json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False))


def run(main):
    try:
        sys.exit(main() or 0)
    except (ValueError, OSError, KeyError, TypeError, RuntimeError, ImportError, subprocess.SubprocessError) as error:
        print(f"Error: {error}", file=sys.stderr)
        sys.exit(2)
