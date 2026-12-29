"""Socket-activated, root-owned broker with exact resource/action grants. No shell."""
import hashlib
import json
import os
import re
import socket
import stat
import struct
import subprocess
import time

POLICY = "/etc/chernobog-observatory/manageable-services.json"
AUDIT = "/var/lib/chernobog-observatory-management/audit.jsonl"
UNIT = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_@.:-]{0,150}\.service")
CONTAINER = re.compile(r"[a-f0-9]{64}")
ACTOR = re.compile(r"[A-Za-z0-9_-]{1,128}")
SYSTEMD_ACTIONS = {"start", "stop", "restart", "enable", "disable"}
DOCKER_ACTIONS = {"start", "stop", "restart"}
PROTECTED = {"chernobog.service", "chernobog-overseer.service", "chernobog-agent-host.service",
             "chernobog-phone.service", "docker.service", "containerd.service", "ssh.service",
             "sshd.service", "tailscaled.service", "networking.service", "NetworkManager.service",
             "systemd-networkd.service", "systemd-resolved.service"}


def protected_unit(unit):
    lowered = unit.lower()
    return unit in PROTECTED or lowered.startswith(("systemd-", "chernobog-observatory-")) or any(word in lowered for word in ("foundry", "backup", "observatory-management", "mobile-updates"))


def validate_policy(policy):
    if not isinstance(policy, dict) or set(policy) != {"version", "systemd", "docker"} or type(policy["version"]) is not int or policy["version"] != 1:
        raise ValueError("invalid policy")
    for kind, pattern, actions in (("systemd", UNIT, SYSTEMD_ACTIONS), ("docker", CONTAINER, DOCKER_ACTIONS)):
        grants = policy[kind]
        if not isinstance(grants, dict) or len(grants) > 100:
            raise ValueError("invalid grants")
        for resource, verbs in grants.items():
            if not isinstance(resource, str) or not pattern.fullmatch(resource) or (kind == "systemd" and protected_unit(resource)):
                raise ValueError("protected or invalid resource")
            if not isinstance(verbs, list) or not verbs or len(verbs) > len(actions) or any(not isinstance(verb, str) or verb not in actions for verb in verbs):
                raise ValueError("invalid actions")
    return policy


def plan(policy, request):
    policy = validate_policy(policy)
    if not isinstance(request, dict) or set(request) != {"kind", "resource", "action", "actor"}:
        return None
    kind, resource, action, actor = (request[key] for key in ("kind", "resource", "action", "actor"))
    if not all(isinstance(value, str) for value in (kind, resource, action, actor)) or not ACTOR.fullmatch(actor):
        return None
    if kind not in {"systemd", "docker"} or action not in policy[kind].get(resource, []):
        return None
    if kind == "systemd":
        return ["/usr/bin/systemctl", "--no-pager", action, "--", resource]
    return ["/usr/bin/docker", "--host", "unix:///var/run/docker.sock", action, resource]


def describe(policy, request):
    policy = validate_policy(policy)
    if not isinstance(request, dict) or set(request) != {"kind", "resource", "action", "actor"}:
        return []
    kind, resource, action, actor = (request[key] for key in ("kind", "resource", "action", "actor"))
    if not all(isinstance(value, str) for value in (kind, resource, action, actor)) or action != "describe" or not ACTOR.fullmatch(actor):
        return []
    if kind not in {"systemd", "docker"}:
        return []
    return list(dict.fromkeys(policy[kind].get(resource, [])))


def root_directory(path, private=False):
    info = os.lstat(path)
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & (0o077 if private else 0o022):
        raise PermissionError("unsafe root-owned directory")


def trusted_policy():
    root_directory("/etc")
    root_directory("/etc/chernobog-observatory")
    fd = os.open(POLICY, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o022 or info.st_size > 32768:
            raise PermissionError("invalid policy file")
        with os.fdopen(fd, "rb", closefd=False) as file:
            data = file.read(32769)
        if len(data) > 32768:
            raise ValueError("policy too large")
        return validate_policy(json.loads(data))
    finally:
        os.close(fd)


def execute_audited(command, request):
    import fcntl
    root_directory("/var")
    root_directory("/var/lib")
    root_directory("/var/lib/chernobog-observatory-management", private=True)
    fd = os.open(AUDIT, os.O_WRONLY | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW | os.O_CLOEXEC | os.O_NONBLOCK, 0o600)
    try:
        # A non-blocking lock rejects concurrent mutations, including multiple socket connections.
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o077 or info.st_size > 8 * 1024 * 1024 - 8192:
            raise PermissionError("audit unavailable")
        transaction = os.urandom(16).hex()
        def append(status):
            payload = json.dumps({"transaction": transaction, "at": int(time.time()),
                                  "actorHash": hashlib.sha256(request["actor"].encode("ascii")).hexdigest(),
                                  "kind": request["kind"], "resource": request["resource"],
                                  "action": request["action"], "status": status}, separators=(",", ":")).encode("ascii") + b"\n"
            if os.write(fd, payload) != len(payload):
                raise OSError("audit write incomplete")
            os.fsync(fd)
        append("requested")
        try:
            result = subprocess.run(command, timeout=20, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                    env={"PATH": "/usr/bin:/bin", "LC_ALL": "C", "HOME": "/nonexistent"})
            status = "succeeded" if result.returncode == 0 else "failed"
        except subprocess.TimeoutExpired:
            # The manager or daemon may have accepted the operation. Do not retry.
            status = "uncertain"
        except OSError:
            status = "failed"
        try:
            append(status)
        except OSError:
            return "uncertain"
        return status
    finally:
        os.close(fd)


def serve_connection(connection):
    import pwd
    connection.settimeout(4)
    _pid, peer_uid, _gid = struct.unpack("3i", connection.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i")))
    if peer_uid != pwd.getpwnam("chernobog").pw_uid:
        return "denied"
    with connection.makefile("rb") as stream:
        data = stream.readline(4097)
    if not data.endswith(b"\n") or len(data) > 4096:
        return "denied"
    request = json.loads(data)
    policy = trusted_policy()
    if isinstance(request, dict) and request.get("action") == "describe":
        return {"status": "described", "actions": describe(policy, request)}
    command = plan(policy, request)
    if command is None:
        return "denied"
    return execute_audited(command, request)


def main():
    if os.name != "posix" or os.geteuid() != 0:
        raise PermissionError("socket broker requires dedicated root unit")
    # systemd Accept=yes passes the connected Unix stream on stdin. No TCP listener.
    with socket.socket(fileno=0) as connection:
        try:
            status = serve_connection(connection)
        except (OSError, ValueError, KeyError, TypeError):
            status = "denied"
        connection.sendall(json.dumps(status if isinstance(status, dict) else {"status": status}, separators=(",", ":")).encode("ascii") + b"\n")


if __name__ == "__main__":
    main()
