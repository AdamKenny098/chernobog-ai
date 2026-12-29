"""Root-owned read-only user-manager observation. Never invokes a backup or reads its configuration."""
import datetime
import json
import os
import stat
import subprocess
import tempfile

DIRECTORY = "/var/lib/chernobog-observatory"
UNIT = "chernobog-trade-hall-backup"
PROPERTIES = {"LoadState", "Result", "ExecMainStatus", "ExecMainExitTimestamp", "NextElapseUSecRealtime"}


def project(raw):
    return dict((key, value) for line in raw.splitlines() if "=" in line
                for key, value in [line.split("=", 1)] if key in PROPERTIES and len(value) <= 80)


def timestamp(raw):
    if not raw:
        return None
    try:
        value = datetime.datetime.strptime(raw, "%a %Y-%m-%d %H:%M:%S UTC")
        return value.replace(tzinfo=datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    except ValueError:
        return None


def build_receipt(service, timer, observed_at):
    service, timer = project(service), project(timer)
    last = timestamp(service.get("ExecMainExitTimestamp")) if service.get("LoadState") == "loaded" else None
    result = service.get("Result")
    status = service.get("ExecMainStatus")
    outcome = ("success" if result == "success" and status == "0" else "failure") if last and result and status and status.isdecimal() else "unknown"
    return {"version": 1, "observedAt": observed_at, "job": {
        "id": "trade-hall-backup", "status": "observed" if last else "unavailable",
        "lastRun": last, "nextRun": timestamp(timer.get("NextElapseUSecRealtime")) if timer.get("LoadState") == "loaded" else None,
        "outcome": outcome}}


def query(suffix, properties):
    # Fixed local owner and exact systemd units; no shell, user-provided arguments or secrets.
    command = ["/usr/bin/systemctl", "--user", "--machine=omen@.host", "show", "--no-pager"]
    for prop in properties:
        command.extend(["--property", prop])
    command.extend(["--", UNIT + suffix])
    try:
        with tempfile.TemporaryFile() as output:
            subprocess.run(command, check=True, stdout=output, stderr=subprocess.DEVNULL, timeout=5,
                           env={"PATH": "/usr/bin:/bin", "LC_ALL": "C", "TZ": "UTC", "HOME": "/nonexistent"})
            output.seek(0)
            raw = output.read(8193)
            return raw.decode("utf-8", errors="strict") if len(raw) <= 8192 else ""
    except (OSError, ValueError, subprocess.SubprocessError):
        return ""


def publish(receipt):
    for path in ("/var", "/var/lib", DIRECTORY):
        info = os.lstat(path)
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise PermissionError("unsafe receipt directory")
    fd, path = tempfile.mkstemp(prefix=".trade-hall-backup-", dir=DIRECTORY)
    try:
        with os.fdopen(fd, "w", encoding="ascii") as output:
            json.dump(receipt, output, separators=(",", ":"))
            output.flush()
            os.fchmod(output.fileno(), 0o644)
            os.fsync(output.fileno())
        os.replace(path, os.path.join(DIRECTORY, "trade-hall-backup-live.json"))
    finally:
        if os.path.exists(path):
            os.unlink(path)


if __name__ == "__main__":
    if os.name != "posix" or os.geteuid() != 0:
        raise PermissionError("dedicated root-owned receipt publisher required")
    observed = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    publish(build_receipt(query(".service", ["LoadState", "Result", "ExecMainStatus", "ExecMainExitTimestamp"]),
                          query(".timer", ["LoadState", "NextElapseUSecRealtime"]), observed))
