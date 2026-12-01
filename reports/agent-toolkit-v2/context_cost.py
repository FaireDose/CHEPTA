#!/usr/bin/env python3
"""Count tokens in two sets of UTF-8 files an agent might read for the same task."""
import argparse
import json
from pathlib import Path


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--before", nargs="+", type=Path, required=True)
    p.add_argument("--after", nargs="+", type=Path, required=True)
    p.add_argument("--encoding", default="o200k_base")
    args = p.parse_args()
    try:
        import tiktoken
    except ImportError:
        p.error("install the optional tiktoken package for this command")
    try:
        encoding = tiktoken.get_encoding(args.encoding)
        def count(files):
            return sum(len(encoding.encode_ordinary(f.read_text(encoding="utf-8"))) for f in files)
        before, after = count(args.before), count(args.after)
    except (OSError, ValueError) as exc:
        p.error(str(exc))
    print(json.dumps({"encoding": args.encoding, "before_text_tokens": before, "after_text_tokens": after,
                      "tokens_saved": before - after,
                      "percent_saved": round(100 * (before - after) / before, 2) if before else None}))


if __name__ == "__main__":
    main()
