"""Project an operator-supplied Restic JSONL listing into counts, never paths.

Run locally with the existing approved Restic credential mechanism. This script
does not launch Restic, load secrets, read backed-up file contents, or publish a receipt.
Exact expected-file membership is one input to an owner-reviewed coverage audit;
it does not establish that the expected-file manifest was comprehensive.
"""
import json
import re
import sys
from pathlib import PurePosixPath

LABELS = {"core-state", "village-state", "overseer-state", "phone-state", "trade-hall-state",
          "managed-files", "foundry-state", "observatory-state"}
HEX = re.compile(r"[a-f0-9]{64}")
MAX_BYTES = 64 * 1024 * 1024


def valid_path(path):
    return (isinstance(path, str) and 1 < len(path) <= 1024 and path.startswith("/")
            and not path.startswith("//") and not any(part in ("", ".", "..") for part in path[1:].split("/"))
            and not any(ord(ch) < 32 for ch in path) and str(PurePosixPath(path)) == path)


def project(mapping, lines):
    if not isinstance(mapping, dict) or set(mapping) != {"snapshotId", "datasets"}:
        raise ValueError("invalid mapping")
    snapshot = mapping["snapshotId"]
    if not isinstance(snapshot, str) or not HEX.fullmatch(snapshot):
        raise ValueError("full snapshot identity required")
    datasets = mapping["datasets"]
    if not isinstance(datasets, dict) or not datasets or not set(datasets).issubset(LABELS):
        raise ValueError("invalid dataset mapping")
    expected = {}
    for label, paths in datasets.items():
        if not isinstance(paths, list) or not paths or len(paths) > 1000 or not all(valid_path(path) for path in paths):
            raise ValueError("explicit expected file paths required")
        expected[label] = set(paths)
    if sum(map(len, expected.values())) > 2000:
        raise ValueError("mapping too large")
    matched = set()
    required = set().union(*expected.values())
    header = False
    total = 0
    for line in lines:
        total += len(line)
        if total > MAX_BYTES or len(line) > 128 * 1024:
            raise ValueError("listing too large")
        if not line.strip():
            continue
        record = json.loads(line)
        if not isinstance(record, dict):
            raise ValueError("invalid listing record")
        if record.get("struct_type") == "snapshot":
            if header or record.get("id") != snapshot:
                raise ValueError("snapshot mismatch")
            header = True
        elif record.get("struct_type") == "node":
            if not header:
                raise ValueError("snapshot header required")
            path = record.get("path")
            if isinstance(path, str) and path in required and record.get("type") == "file":
                matched.add(path)
        else:
            raise ValueError("unrecognized listing record")
    if not header:
        raise ValueError("snapshot header missing")
    return {"snapshotId": snapshot, "datasets": [{"id": label, "expected": len(paths), "matched": len(paths & matched),
            "allExpectedFilesPresent": paths.issubset(matched)} for label, paths in sorted(expected.items())],
            "note": "Expected-file membership only; completeness, exclusions and recovery require separate review."}


if __name__ == "__main__":
    try:
        if len(sys.argv) != 2:
            raise ValueError("local mapping required")
        with open(sys.argv[1], "rb") as file:
            raw = file.read(128 * 1024 + 1)
        if len(raw) > 128 * 1024:
            raise ValueError("mapping too large")
        # Bounded line reader, so oversized input is rejected before buffering it all.
        def lines():
            while True:
                line = sys.stdin.buffer.readline(128 * 1024 + 1)
                if not line:
                    return
                yield line
        print(json.dumps(project(json.loads(raw), lines()), separators=(",", ":")))
    except (OSError, ValueError, TypeError, KeyError):
        print("Membership audit unavailable: invalid, incomplete or unsupported listing.", file=sys.stderr)
        sys.exit(1)
