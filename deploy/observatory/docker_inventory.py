"""Root-owned periodic Docker inventory publisher, not a gateway command handler."""
import datetime
import json
import os
import re
import stat
import subprocess
import tempfile

DIRECTORY = "/var/lib/chernobog-observatory"
RECEIPT = "docker-receipt.json"
LIMIT = 128 * 1024
MAX_CONTAINERS = 200
DOCKER = ["/usr/bin/docker", "--host", "unix:///var/run/docker.sock"]
PS_FORMAT = '{{json .ID}}\t{{json .Names}}\t{{json .State}}'
STATS_FORMAT = '{{json .ID}}\t{{json .CPUPerc}}\t{{json .MemPerc}}\t{{json .MemUsage}}\t{{json .PIDs}}'
INSPECT_FORMAT = '{{json .Id}}\t{{json .RestartCount}}\t{{json .HostConfig.RestartPolicy.Name}}\t{{json .State.StartedAt}}\t{{if .State.Health}}{{json .State.Health.Status}}{{else}}"none"{{end}}'
ID = re.compile(r"[a-f0-9]{64}")
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}")
STATES = {"created", "running", "paused", "restarting", "removing", "exited", "dead"}


def docker_output(args, timeout=8):
    # The companion systemd unit limits file size and CPU/memory, and the CLI has a hard timeout.
    # Never run a shell, accept a client command, or return raw Docker stderr.
    with tempfile.TemporaryFile() as output:
        subprocess.run(DOCKER + args, check=True, stdout=output, stderr=subprocess.DEVNULL,
                       env={"PATH": "/usr/bin:/bin", "LC_ALL": "C", "HOME": "/nonexistent"},
                       timeout=timeout)
        output.seek(0)
        raw = output.read(LIMIT + 1)
        if len(raw) > LIMIT:
            raise ValueError("inventory too large")
        return raw.decode("utf-8", errors="strict")


def rows(raw, width):
    if len(raw.encode("utf-8")) > LIMIT:
        raise ValueError("inventory too large")
    result = []
    for line in raw.splitlines():
        if not line.strip():
            continue
        fields = [json.loads(field) for field in line.split("\t")]
        if len(fields) != width or not all(isinstance(field, str) for field in fields):
            raise ValueError("invalid inventory row")
        result.append(fields)
        if len(result) > MAX_CONTAINERS:
            raise ValueError("too many containers")
    return result


def percent(value, max_value):
    if not re.fullmatch(r"[0-9]{1,6}(?:\.[0-9]{1,4})?%", value):
        return None
    result = float(value[:-1])
    return result if result <= max_value else None


def memory_bytes(value):
    match = re.fullmatch(r"([0-9]{1,12}(?:\.[0-9]{1,6})?)\s*(B|KiB|MiB|GiB|TiB|kB|MB|GB|TB)", value.split("/", 1)[0].strip())
    if not match:
        return None
    units = {"B": 1, "KiB": 1024, "MiB": 1024**2, "GiB": 1024**3, "TiB": 1024**4,
             "kB": 1000, "MB": 1000**2, "GB": 1000**3, "TB": 1000**4}
    amount = round(float(match[1]) * units[match[2]])
    return amount if amount <= 2**53 - 1 else None


def build_receipt(ps, stats, observed_at, inspection=None):
    containers = {}
    for identifier, name, state in rows(ps, 3):
        if not ID.fullmatch(identifier) or not NAME.fullmatch(name) or state not in STATES or identifier in containers:
            raise ValueError("invalid container identity")
        containers[identifier] = {"id": identifier, "name": name, "state": state,
                                  "cpuPercent": None, "memoryPercent": None, "memoryBytes": None, "pids": None}
    seen = set()
    # Stats are optional: an unavailable stats command must not fabricate usage.
    if stats is not None:
        for identifier, cpu, memory, usage, pids in rows(stats, 5):
            if not ID.fullmatch(identifier) or identifier in seen:
                raise ValueError("invalid stats identity")
            seen.add(identifier)
            if identifier not in containers:
                continue
            containers[identifier].update(cpuPercent=percent(cpu, 100000), memoryPercent=percent(memory, 100),
                                          memoryBytes=memory_bytes(usage),
                                          pids=int(pids) if re.fullmatch(r"[0-9]{1,7}", pids) else None)
    if inspection is not None:
        seen_inspection = set()
        for line in inspection.splitlines():
            fields = [json.loads(field) for field in line.split("\t")]
            if len(fields) != 5:
                raise ValueError("invalid inspection")
            identifier, restarts, policy, started, health = fields
            if not isinstance(identifier, str) or not ID.fullmatch(identifier) or identifier in seen_inspection:
                raise ValueError("invalid inspection identity")
            seen_inspection.add(identifier)
            if len(seen_inspection) > MAX_CONTAINERS:
                raise ValueError("too many inspection rows")
            if identifier not in containers:
                continue
            containers[identifier].update(
                restartCount=restarts if type(restarts) is int and 0 <= restarts <= 10000000 else None,
                restartPolicy=policy if policy in ("no", "always", "unless-stopped", "on-failure") else None,
                startedAt=started[:19] + "Z" if isinstance(started, str) and re.fullmatch(r"20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z", started) else None,
                health=health if health in ("none", "starting", "healthy", "unhealthy") else None)
    return {"version": 1, "observedAt": observed_at, "containers": list(containers.values())}


def publish(receipt):
    # Never accept a path from CLI or client. Root-owned directory must be physically present and trusted.
    for path in ("/var", "/var/lib", DIRECTORY):
        info = os.lstat(path)
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise PermissionError("unsafe receipt directory")
    payload = json.dumps(receipt, separators=(",", ":"), ensure_ascii=True).encode("ascii")
    if len(payload) > LIMIT:
        raise ValueError("receipt too large")
    fd, path = tempfile.mkstemp(prefix=".docker-receipt-", dir=DIRECTORY)
    try:
        with os.fdopen(fd, "wb") as target:
            target.write(payload)
            target.flush()
            os.fchmod(target.fileno(), 0o644)
            os.fsync(target.fileno())
        os.replace(path, os.path.join(DIRECTORY, RECEIPT))
    finally:
        if os.path.exists(path):
            os.unlink(path)


def main():
    if os.name != "posix" or os.geteuid() != 0:
        raise PermissionError("dedicated root collector required")
    ps = docker_output(["ps", "--all", "--no-trunc", "--format", PS_FORMAT])
    try:
        stats = docker_output(["stats", "--all", "--no-stream", "--no-trunc", "--format", STATS_FORMAT])
    except (OSError, ValueError, subprocess.SubprocessError):
        stats = None
    observed_at = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    try:
        identifiers = [identifier for identifier, _, _ in rows(ps, 3) if ID.fullmatch(identifier)]
        inspection = docker_output(["inspect", "--type", "container", "--format", INSPECT_FORMAT, *identifiers]) if identifiers else None
        receipt = build_receipt(ps, stats, observed_at, inspection)
    except (OSError, ValueError, TypeError, subprocess.SubprocessError):
        receipt = build_receipt(ps, stats, observed_at)
    publish(receipt)


if __name__ == "__main__":
    main()
