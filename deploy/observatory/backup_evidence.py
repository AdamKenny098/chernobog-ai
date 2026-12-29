"""Validate/publish a manually reviewed, redacted backup evidence receipt.

Never discovers or opens a repository, runs a backup, reads secrets, or restores data.
The operator must collect membership and checksum evidence using the existing approved
backup method first. A schema-valid receipt is not independent proof of those checks.
"""
import datetime
import json
import os
import re
import stat
import sys
import tempfile

DIRECTORY = "/var/lib/chernobog-observatory"
DATASETS = {"core-state", "village-state", "overseer-state", "phone-state", "trade-hall-state",
            "managed-files", "foundry-state", "observatory-state"}
JOBS = {"homelab-backup", "trade-hall-backup"}
HEX = re.compile(r"[a-f0-9]{64}")
EVIDENCE_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,95}")
TIME = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z")
LIMIT = 64 * 1024


def exact(value, keys):
    if not isinstance(value, dict) or set(value) != set(keys):
        raise ValueError("invalid evidence fields")


def when(value):
    if not isinstance(value, str) or not TIME.fullmatch(value):
        raise ValueError("invalid evidence timestamp")
    return datetime.datetime.fromisoformat(value.replace("Z", "+00:00"))


def identifier(value, pattern):
    if not isinstance(value, str) or not pattern.fullmatch(value):
        raise ValueError("invalid evidence identity")


def labels(value):
    if not isinstance(value, list) or not value or len(value) > len(DATASETS) or any(not isinstance(x, str) or x not in DATASETS for x in value) or len(set(value)) != len(value):
        raise ValueError("invalid dataset list")
    return set(value)


def validate(raw, now=None):
    if len(raw) > LIMIT:
        raise ValueError("receipt too large")
    data = json.loads(raw)
    exact(data, ("version", "observedAt", "jobs"))
    observed = when(data["observedAt"])
    now = now or datetime.datetime.now(datetime.timezone.utc)
    if data["version"] != 2 or observed > now + datetime.timedelta(seconds=5) or not isinstance(data["jobs"], list) or not 1 <= len(data["jobs"]) <= 2:
        raise ValueError("invalid evidence receipt")
    seen = set()
    for job in data["jobs"]:
        exact(job, ("id", "lastRun", "nextRun", "outcome", "coverage", "snapshotId", "snapshotAt", "coverageEvidence", "recovery"))
        if job["id"] not in JOBS or job["id"] in seen or job["outcome"] != "success":
            raise ValueError("invalid verified job")
        seen.add(job["id"])
        last, snapshot_at = when(job["lastRun"]), when(job["snapshotAt"])
        if not snapshot_at <= last <= observed:
            raise ValueError("inconsistent evidence time")
        if job["nextRun"] is not None:
            when(job["nextRun"])
        identifier(job["snapshotId"], HEX)
        coverage = labels(job["coverage"])
        proof = job["coverageEvidence"]
        exact(proof, ("snapshotId", "evidenceId", "method", "datasets"))
        identifier(proof["evidenceId"], EVIDENCE_ID)
        if proof["snapshotId"] != job["snapshotId"] or proof["method"] != "verified_membership" or labels(proof["datasets"]) != coverage:
            raise ValueError("coverage proof mismatch")
        recovery = job["recovery"]
        if recovery is not None:
            exact(recovery, ("snapshotId", "isolated", "result", "checksumMatched", "evidenceId", "verifiedAt", "backupRunAt", "datasets"))
            identifier(recovery["evidenceId"], EVIDENCE_ID)
            if (recovery["snapshotId"] != job["snapshotId"] or recovery["isolated"] is not True or recovery["result"] != "passed"
                or recovery["checksumMatched"] is not True or recovery["backupRunAt"] != job["lastRun"]
                or not last <= when(recovery["verifiedAt"]) <= observed or not coverage.issubset(labels(recovery["datasets"]))):
                raise ValueError("recovery proof mismatch")
    return data


def publish(data):
    if os.name != "posix" or os.geteuid() != 0:
        raise PermissionError("root-owned publication requires explicit operator approval")
    for path in ("/var", "/var/lib", DIRECTORY):
        info = os.lstat(path)
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise PermissionError("unsafe receipt directory")
    fd, temporary = tempfile.mkstemp(prefix=".backup-evidence-", dir=DIRECTORY)
    try:
        with os.fdopen(fd, "w", encoding="ascii") as output:
            json.dump(data, output, separators=(",", ":"), ensure_ascii=True)
            output.flush()
            os.fchmod(output.fileno(), 0o644)
            os.fsync(output.fileno())
        os.replace(temporary, os.path.join(DIRECTORY, "backup-receipt.json"))
        directory_fd = os.open(DIRECTORY, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


if __name__ == "__main__":
    try:
        if sys.argv[1:] not in (["--validate"], ["--publish"]):
            raise ValueError("explicit operation required")
        data = validate(sys.stdin.buffer.read(LIMIT + 1))
        if sys.argv[1] == "--publish":
            publish(data)
        print("Validated schema; publication does not independently verify operator-supplied evidence.")
    except (OSError, ValueError, TypeError, KeyError):
        print("Rejected evidence receipt.", file=sys.stderr)
        sys.exit(1)
