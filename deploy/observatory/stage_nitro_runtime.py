#!/usr/bin/env python3
"""Stage and exercise Observatory on disposable loopback-only Nitro services."""
import argparse
import base64
import hashlib
import json
import os
import pathlib
import secrets
import shutil
import socket
import stat
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
import uuid

SHA = "0dacf8362658ac6387803b5a2195233b2e7bb214"
REPO = pathlib.Path("/home/omen/observatory-audit.Ilwl9N/source")
RELEASES = pathlib.Path("/srv/chernobog-observatory-releases")
MANAGED = pathlib.Path("/srv/chernobog-observatory")
STATE = pathlib.Path("/var/lib/chernobog-observatory-state")
PREPARATION = pathlib.Path("/var/lib/chernobog-observatory/backend-preparation-_ugs5ae4")
UID, GID = 999, 981


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def out(*args, **kwargs):
    return subprocess.check_output(args, **kwargs)


def as_omen(*args):
    return ["runuser", "-u", "omen", "--", *map(str, args)]


def as_gateway(*args):
    return ["runuser", "-u", "chernobog", "--", *map(str, args)]


def private_dir(path, uid=UID, gid=GID):
    path.mkdir(mode=0o700)
    os.chown(path, uid, gid)
    os.chmod(path, 0o700)
    return path


def verify_dir(path, uid, gid, mode):
    info = path.lstat()
    require(stat.S_ISDIR(info.st_mode) and info.st_uid == uid and info.st_gid == gid
            and stat.S_IMODE(info.st_mode) == mode, f"unexpected directory metadata: {path}")
    require(not any(a.startswith("system.posix_acl") for a in os.listxattr(path, follow_symlinks=False)),
            f"ACL requires review: {path}")


def preflight():
    require(os.geteuid() == 0, "root only for staging orchestration")
    script = pathlib.Path(__file__)
    require(script.resolve() == script and script.parent == pathlib.Path("/run")
            and script.stat().st_uid == 0 and not script.stat().st_mode & 0o022,
            "execute only checksum-verified root-owned temporary tool in /run")
    verify_dir(MANAGED, UID, GID, 0o700)
    verify_dir(STATE, UID, GID, 0o700)
    require(not any(MANAGED.iterdir()), "managed root is not empty; stop for explicit fixture isolation review")
    for container in out("docker", "ps", "-aq", text=True).split():
        mounts = json.loads(out("docker", "inspect", "--format", "{{json .Mounts}}", container, text=True))
        for mount in mounts or []:
            source = mount.get("Source")
            if not source or not source.startswith("/"):
                continue
            source = os.path.realpath(source)
            for path in (MANAGED, STATE, RELEASES):
                require(os.path.commonpath([source, path]) not in (source, str(path)),
                        f"configured container mount overlaps {path}")
    for p in RELEASES.parents:
        i = p.lstat()
        require(stat.S_ISDIR(i.st_mode) and i.st_uid == 0 and not i.st_mode & 0o022,
                f"untrusted releases ancestry: {p}")
        require(not any(a.startswith("system.posix_acl") for a in os.listxattr(p, follow_symlinks=False)),
                f"release parent ACL requires review: {p}")
    if os.path.lexists(RELEASES):
        verify_dir(RELEASES, 0, 0, 0o755)
    report_path = PREPARATION / "report.json"
    i = report_path.lstat()
    require(stat.S_ISREG(i.st_mode) and i.st_uid == 0 and not i.st_mode & 0o077, "unsafe preparation receipt")
    report = json.loads(report_path.read_text())
    require(report["candidate"] == SHA and report["unitValidationExit"] == 0
            and not report["servicesStarted"] and not report["gatewayRestarted"], "preparation receipt mismatch")
    for name, metadata in report["artifacts"].items():
        if not name.endswith(".py"):
            continue
        path = pathlib.Path("/opt/chernobog-observatory") / name
        i = path.lstat()
        require(stat.S_ISREG(i.st_mode) and i.st_uid == 0 and i.st_nlink == 1
                and stat.S_IMODE(i.st_mode) == 0o644
                and hashlib.sha256(path.read_bytes()).hexdigest() == metadata["sha256"],
                f"installed helper mismatch: {name}")
    require(out(*as_omen("git", "-C", REPO, "rev-parse", "HEAD"), text=True).strip() == SHA,
            "audit candidate changed")
    require(not out(*as_omen("git", "-C", REPO, "status", "--porcelain", "--untracked-files=no")).strip(),
            "tracked candidate source dirty")
    for p in (REPO / ".next", REPO / "node_modules"):
        require(p.is_dir() and not p.is_symlink(), f"missing staged build: {p.name}")
    require((REPO / ".next/BUILD_ID").is_file(), "backend build missing")
    size = int(out(*as_omen("du", "-sk", REPO / ".next", REPO / "node_modules"), text=True).splitlines()[0].split()[0])
    size += int(out(*as_omen("du", "-sk", REPO / "node_modules"), text=True).split()[0])
    require(shutil.disk_usage(RELEASES.parent).free > (size * 1024 * 2 + 1024**3), "insufficient release storage")
    return report


def stage_release():
    if not os.path.lexists(RELEASES):
        RELEASES.mkdir(mode=0o700)
        os.chown(RELEASES, 0, 0)
        os.chmod(RELEASES, 0o755)
    verify_dir(RELEASES, 0, 0, 0o755)
    name = "observatory-" + SHA[:12] + "-" + secrets.token_hex(4)
    release = RELEASES / name
    owner = pathlib.Path("/home/omen").stat().st_uid
    group = pathlib.Path("/home/omen").stat().st_gid
    private_dir(release, owner, group)
    # Extract the exact Git tree and copy built artifacts unprivileged. Never root-extract
    # a mutable audit checkout or recursively operate on any existing release.
    shell = 'set -euo pipefail; git -C "$1" archive "$2" | tar -xf - -C "$3"; cp -a -- "$1/.next" "$1/node_modules" "$3/"'
    subprocess.run(as_omen("/bin/bash", "-c", shell, "stage", REPO, SHA, release), check=True)
    require((release / ".next/BUILD_ID").read_bytes() == (REPO / ".next/BUILD_ID").read_bytes(),
            "build ID mismatch")
    # Seal the new staging directory before examining contents. Omen is the trusted host
    # owner; no release path is replaced, and no symlink is followed for ownership changes.
    os.chown(release, 0, GID)
    os.chmod(release, 0o700)
    for root, dirs, files in os.walk(release, followlinks=False):
        for name in dirs + files:
            path = pathlib.Path(root) / name
            info = path.lstat()
            if stat.S_ISLNK(info.st_mode):
                require(path.resolve().is_relative_to(release), f"external link in candidate: {path.relative_to(release)}")
                os.chown(path, 0, GID, follow_symlinks=False)
                continue
            require(stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode), "unexpected special file in release")
            os.chown(path, 0, GID, follow_symlinks=False)
            os.chmod(path, 0o750 if stat.S_ISDIR(info.st_mode) or info.st_mode & 0o111 else 0o640)
    cache = release / ".next/cache"
    if not cache.exists():
        cache.mkdir(mode=0o750)
        os.chown(cache, 0, GID)
        os.chmod(cache, 0o750)
    require(cache.is_dir() and not cache.is_symlink(), "invalid cache path")
    os.chmod(release, 0o750)
    return release


def sandbox_env(home, data, vault):
    return {
        "PATH": "/usr/bin:/bin", "HOME": str(home), "USER": "chernobog",
        "CHERNOBOG_DATA_DIR": str(data), "CHERNOBOG_VAULT_PATH": str(vault),
        "NEXT_TELEMETRY_DISABLED": "1",
    }


def node_fixture(release, env, code, *args):
    # stdout is captured and never logged (enrollment returns disposable bearer tokens).
    result = subprocess.run(as_gateway("/usr/bin/env", "-i", *[f"{k}={v}" for k, v in env.items()],
                            "/usr/bin/node", "--import", "tsx", "-e", code, *args),
                            cwd=release, capture_output=True, check=False)
    require(result.returncode == 0, "disposable enrollment/revocation command failed; no token output")
    return result.stdout


def port_free(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind(("127.0.0.1", port))


def start_fixture(unit, release, scratch, cache, env, port, files=False):
    writable = str(scratch) + (f" {MANAGED} {STATE}" if files else "")
    properties = [
        "User=chernobog", "Group=chernobog", f"WorkingDirectory={release}",
        "ProtectSystem=strict", "ProtectHome=yes", "NoNewPrivileges=yes",
        "CapabilityBoundingSet=", "PrivateTmp=yes", "PrivateDevices=yes",
        "RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6",
        "InaccessiblePaths=/var/lib/chernobog /srv/storage",
        "IPAddressDeny=any", "IPAddressAllow=localhost", "RuntimeMaxSec=300",
        f"ReadWritePaths={writable}", f"BindPaths={cache}:{release / '.next/cache'}",
        "Restart=no",
    ]
    command = ["systemd-run", "--collect", f"--unit={unit}"]
    command += [f"--property={p}" for p in properties]
    command += ["/usr/bin/env", "-i", *[f"{k}={v}" for k, v in env.items()],
                "/usr/bin/node", str(release / "node_modules/next/dist/bin/next"),
                "start", "-H", "127.0.0.1", "-p", str(port)]
    subprocess.run(command, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def request(port, route, token=None, body=None, expected=200):
    url = f"http://127.0.0.1:{port}/api/unification/v1/{route}"
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    data = None if body is None else json.dumps(body).encode()
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(urllib.request.Request(url, data=data, headers=headers), timeout=15) as result:
            status = result.status
            parsed = json.load(result)
    except urllib.error.HTTPError as error:
        status = error.code
        parsed = None
    require(status == expected, f"{route.split('/')[-1]} returned HTTP {status}, expected {expected}")
    if expected < 400:
        require(isinstance(parsed, dict) and parsed.get("ok") is True, "unexpected gateway response")
        return parsed.get("data")


def wait_ready(unit, port):
    for attempt in range(40):
        try:
            pid = out("systemctl", "show", unit, "-p", "MainPID", "--value", text=True).strip()
            require(pid.isdecimal() and int(pid) > 0, "fixture unit not running")
            listened = out("ss", "-H", "-ltnp", f"sport = :{port}", text=True)
            require(f"pid={pid}," in listened, "port not bound by fixture unit")
            request(port, "health")
            return
        except (RuntimeError, urllib.error.URLError, OSError, ValueError):
            time.sleep(1)
    raise RuntimeError(f"loopback fixture readiness failed: {unit}")


def accept():
    preflight()
    ports = (3315, 3316, 3317)
    for port in ports:
        port_free(port)
    release = stage_release()
    scratch = pathlib.Path(tempfile.mkdtemp(prefix="acceptance-", dir=STATE))
    os.chown(scratch, UID, GID)
    os.chmod(scratch, 0o700)
    state = {}
    for key in ("authority", "core", "authority-vault", "core-vault", "authority-cache", "core-cache"):
        state[key] = private_dir(scratch / key)
    auth_env = sandbox_env(scratch, state["authority"], state["authority-vault"])
    enroll = """
import("./packages/personal-assistance/src/mobile/store.ts").then(({default:fallback,...mod})=>{
  const m=mod.createPersonalAssistanceMobileEnrollment?mod:fallback;
  const make=(id)=>{const {pairingCode}=m.createPersonalAssistanceMobileEnrollment();
    const r=m.enrollPersonalAssistanceMobileDevice({pairingCode,installationId:id,displayName:"Isolated Observatory"});
    return {id:r.device.deviceId,token:r.token};};
  process.stdout.write(JSON.stringify([make(process.argv[1]),make(process.argv[2])]));
});
"""
    owner, other = json.loads(node_fixture(release, auth_env, enroll, str(uuid.uuid4()), str(uuid.uuid4())))
    core_env = sandbox_env(scratch, state["core"], state["core-vault"])
    core_env.update({
        "CHERNOBOG_UNIFICATION_OWNER_DEVICES": owner["id"],
        "CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN": "http://127.0.0.1:3315",
        "CHERNOBOG_UNIFICATION_VILLAGE_ORIGIN": "http://127.0.0.1:3317",
        "CHERNOBOG_OBSERVATORY_ENABLED": "1",
        "CHERNOBOG_OBSERVATORY_FILES_READ_ENABLED": "1",
        "CHERNOBOG_OBSERVATORY_FILES_WRITE_ENABLED": "1",
        "CHERNOBOG_OBSERVATORY_LARGE_UPLOAD_ENABLED": "1",
        "CHERNOBOG_OBSERVATORY_MANAGEMENT_ENABLED": "0",
        "CHERNOBOG_OBSERVATORY_JOURNAL_METADATA_ENABLED": "0",
    })
    tag = secrets.token_hex(4)
    units = [f"chernobog-observatory-accept-{tag}-authority.service",
             f"chernobog-observatory-accept-{tag}-core.service"]
    passed = []
    error = None
    prefix = "observatory/devices/nitro/files/"
    fixture = "acceptance-" + tag
    p = ports[1]

    def mutate(body):
        result = request(p, prefix + "managed-storage/mutate", owner["token"], body)
        require(result.get("status") == "succeeded", "uncertain/failed fixture mutation; do not retry")
        return result

    try:
        start_fixture(units[0], release, scratch, state["authority-cache"], auth_env, ports[0])
        wait_ready(units[0], ports[0])
        start_fixture(units[1], release, scratch, state["core-cache"], core_env, p, files=True)
        wait_ready(units[1], p)
        passed.append("two loopback transient gateways")
        request(p, "observatory/devices", expected=401)
        request(p, "observatory/devices", other["token"], expected=403)
        request(p, "observatory/devices", owner["token"])
        passed.append("missing bearer/non-owner rejected; disposable paired owner accepted")
        projection = request(p, prefix.rstrip("/"), owner["token"])
        require(projection.get("status") == "managed", "file root did not unlock in staged gateway")
        request(p, prefix + "unapproved/list", owner["token"], expected=403)
        passed.append("effective Files root and unknown-root denial")
        mutate({"action": "mkdir", "parts": [fixture]})
        payload = b"Observatory isolated acceptance fixture\n"
        mutate({"action": "create", "parts": [fixture, "test.txt"], "content": base64.b64encode(payload).decode()})
        request(p, prefix + f"managed-storage/preview/{fixture}/test.txt", owner["token"])
        request(p, prefix + f"managed-storage/download/{fixture}/test.txt", owner["token"])
        require((MANAGED / fixture / "test.txt").read_bytes() == payload, "fixture content mismatch")
        passed.append("create/preview/download and fixture checksum")
        upload = secrets.token_hex(16)
        digest = hashlib.sha256(payload).hexdigest()
        mutate({"action": "upload-begin", "parts": [fixture, "resumed.txt"], "uploadId": upload,
                "totalBytes": len(payload), "sha256": digest})
        split = 8
        mutate({"action": "upload-chunk", "uploadId": upload, "offset": 0,
                "content": base64.b64encode(payload[:split]).decode()})
        checkpoint = mutate({"action": "upload-status", "uploadId": upload})
        require(checkpoint["offset"] == split, "incorrect resume offset")
        mutate({"action": "upload-chunk", "uploadId": upload, "offset": split,
                "content": base64.b64encode(payload[split:]).decode()})
        mutate({"action": "upload-finish", "uploadId": upload})
        require(hashlib.sha256((MANAGED / fixture / "resumed.txt").read_bytes()).hexdigest() == digest,
                "resumable upload checksum mismatch")
        passed.append("resumable upload checkpoint and final checksum")
        request(p, "observatory/devices/nitro/services/isolated-fixture.service/restart",
                owner["token"], {}, expected=503)
        passed.append("management disabled; no real target dispatched")
        revoke = """import("./packages/personal-assistance/src/mobile/store.ts").then(({default:fallback,...mod})=>{
const m=mod.revokePersonalAssistanceMobileDevice?mod:fallback;
m.revokePersonalAssistanceMobileDevice(process.argv[1]); });"""
        node_fixture(release, auth_env, revoke, owner["id"])
        request(p, "observatory/devices", owner["token"], expected=401)
        passed.append("disposable owner revocation rejected on next request")
    except (RuntimeError, OSError, subprocess.SubprocessError, urllib.error.URLError, ValueError, KeyError, TypeError) as exc:
        error = str(exc)
    finally:
        stopped = True
        for unit in reversed(units):
            result = subprocess.run(["systemctl", "stop", unit], capture_output=True, check=False)
            active = subprocess.run(["systemctl", "is-active", "--quiet", unit], check=False)
            if active.returncode == 0:
                stopped = False
        report = {"candidate": SHA, "release": str(release), "fixtureDirectory": fixture,
                  "passed": passed, "error": error, "transientServicesStopped": stopped,
                  "productionGatewayChanged": False, "otaPublished": False,
                  "remaining": ["actual S26 pairing and disposable live revocation",
                                "reviewed collector and broker acceptance",
                                "backup coverage and isolated restore", "explicit production cutover approval"]}
        receipt = pathlib.Path(tempfile.mkdtemp(prefix="runtime-acceptance-", dir="/var/lib/chernobog-observatory"))
        (receipt / "report.json").write_text(json.dumps(report, indent=2) + "\n")
        os.chmod(receipt / "report.json", 0o600)
        print(json.dumps(report, indent=2))
        print("Private runtime receipt:", receipt)
        require(error is None and stopped, "staged acceptance incomplete; retain fixtures and inspect only transient units")
    print("PASS: staged runtime smoke; production gateway and OTA untouched")


def self_test():
    require(len(SHA) == 40 and len(set((3315, 3316, 3317))) == 3, "invalid static pins")
    require(base64.b64decode(base64.b64encode(b"fixture")) == b"fixture", "fixture encoding")
    print("PASS: static self-test; Linux runtime checks require Nitro")


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("accept", "self-test"))
    args = parser.parse_args()
    try:
        (accept if args.mode == "accept" else self_test)()
    except (RuntimeError, OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError) as error:
        print("BLOCKED:", error)
        raise SystemExit(1)

