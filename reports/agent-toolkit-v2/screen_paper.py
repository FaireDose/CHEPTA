"""Index candidate evidence in local paper and supplement files by page and line."""
import argparse
import hashlib
import re
import subprocess
from pathlib import Path

from common import emit, load, run

CATEGORIES = {
    "stream_tables": r"stream (?:table|data|number|no\.|ID|flow|composition)|material balance|mass balance",
    "equipment_and_settings": r"equipment|reflux ratio|reboiler|operating (?:conditions|pressure)|stages|catalyst loading",
    "measurement_language": r"measured|experimental (?:data|apparatus|uncertainty)|measurement uncertainty",
    "simulation_language": r"simulated|simulation|Aspen|HYSYS|DWSIM|CHEPTA",
    "unknowns_and_assumptions": r"assum(?:e|ed|ption)|not (?:available|reported|measured)|estimated|by difference",
    "supplements": r"supplement(?:al|ary)|supporting information",
    "rights_language": r"creative commons|CC BY|all rights reserved|licen[cs]e",
}
TABLE = re.compile(r"\b(?:table|fig(?:ure)?\.?)\s+[SA]?\d+[a-z]?", re.I)


def read_text(path):
    if path.suffix.lower() == ".pdf":
        proc = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", str(path.resolve()), "-"],
                              capture_output=True, timeout=120)
        if proc.returncode:
            raise ValueError(f"pdftotext failed for {path.name}: {proc.stderr.decode(errors='replace')[:200]}")
        return proc.stdout.decode("utf-8")
    if path.suffix.lower() not in (".txt", ".md"):
        raise ValueError("expected PDF, UTF-8 TXT, or Markdown")
    return path.read_text(encoding="utf-8")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("files", nargs="+", type=Path, help="paper first, then any supplements")
    p.add_argument("--metadata", help="JSON containing reviewer-supplied citation, DOI, rights and decision")
    p.add_argument("--limit", type=int, default=4, help="hits per category per file")
    a = p.parse_args()
    if a.limit < 1:
        p.error("limit must be positive")
    reports = []
    for path in a.files:
        pages = read_text(path).split("\f")
        if len(pages) > 1 and not pages[-1].strip():
            pages.pop()
        hits = {name: [] for name in CATEGORIES}
        counts = dict.fromkeys(CATEGORIES, 0)
        blank = []
        for page_no, page in enumerate(pages, 1):
            if not page.strip():
                blank.append(page_no)
            for line_no, line in enumerate(page.splitlines(), 1):
                for name, pattern in CATEGORIES.items():
                    if re.search(pattern, line, re.I):
                        counts[name] += 1
                        if len(hits[name]) < a.limit:
                            hits[name].append({"page": page_no, "line": line_no, "labels": TABLE.findall(line),
                                               "excerpt": " ".join(line.split())[:160]})
        reports.append({"file": path.name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                        "pages": len(pages), "pages_without_extracted_text": blank, "counts": counts, "leads": hits,
                        "topics_without_keyword_hits": [tag for tag, count in counts.items() if not count]})
    emit({"reviewer_metadata": load(a.metadata) if a.metadata else {},
          "review_state": "screening leads; verify against the original pages",
          "documents": reports})


if __name__ == "__main__":
    run(main)
