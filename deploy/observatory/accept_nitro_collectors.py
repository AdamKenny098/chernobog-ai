#!/usr/bin/env python3
"""Install reviewed disabled units and perform one-shot, deny-all collector acceptance."""
import argparse
import datetime
import hashlib
import json
import os
import pathlib
import socket
import stat
import subprocess
import tempfile
import time

SHA = "0dacf8362658ac6387803b5a2195233b2e7bb214"
ROOT = pathlib.Path("/var/lib/chernobog-observatory")
PREP = ROOT / "backend-preparation-_ugs5ae4"
RUNTIME = ROOT / "runtime-acceptance-a03mms8i"
SYSTEM = pathlib.Path("/etc/systemd/system")
POLICY = pathlib.Path("/etc/chernobog-observatory/manageable-services.json")
SMART = "chernobog-observatory-storage-health.service"
SOCKET = "chernobog-observatory-management.socket"
COLLECTORS = {
    "chernobog-observatory-docker.service": "docker-receipt.json",
    "chernobog-observatory-trade-hall-backup.service": "trade-hall-backup-live.json",
    SMART: "storage-health.json",
}
PINS = {
    "chernobog-observatory-docker.service": "be7a852924bd5b4fcec80bbc0c9a819ae9a5f7b5",
    "chernobog-observatory-docker.timer": "29f6e0dfc1f3fa1c5d2cc39fded88afdb293f83f",
    "chernobog-observatory-management.socket": "8ac2eb0e185cb2dffc25362a1b8348bd637ab031",
    "chernobog-observatory-management@.service": "8702a2b85108884294bb1cec106c967b96e93a36",
    "chernobog-observatory-storage-health.service": "8e480582a0c185f16db93250648f076965691da1",
    "chernobog-observatory-storage-health.timer": "c23e2e903f40a47bb1cf381a45908a32dc314699",
    "chernobog-observatory-trade-hall-backup.service": "32ec14a54fdaab4554cc44682da467c5da0fdf95",
    "chernobog-observatory-trade-hall-backup.timer": "3d3e224f7459193e0b9a6da1306807b54567a777",
    "storage-health-nitro.conf.example": "10284fef3ea9b1b786efbe61ab0da7e1e9604b95",
}


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def file_bytes(path, mode=None, limit=1024**2):
    i = path.lstat()
    require(stat.S_ISREG(i.st_mode) and i.st_uid == 0 and i.st_nlink == 1
            and not i.st_mode & 0o022 and i.st_size <= limit, f"untrusted file: {path}")
    if mode is not None:
        require(stat.S_IMODE(i.st_mode) == mode, f"unexpected mode: {path}")
    return path.read_bytes()


def directory(path, mode=None):
    info = path.lstat()
    require(stat.S_ISDIR(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022,
            f"untrusted directory: {path}")
    if mode is not None:
        require(stat.S_IMODE(info.st_mode) == mode, f"directory mode differs: {path}")


def blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()


def read_sources():
    sources = {}
    for name, expected in PINS.items():
        path = PREP / name if name.endswith(".example") else PREP / "units" / name
        data = file_bytes(path, 0o600)
        require(blob(data) == expected, f"reviewed source changed: {name}")
        sources[name] = data
    return sources


def install(path, data):
    if os.path.lexists(path):
        require(file_bytes(path, 0o644) == data, f"existing unit differs: {path}")
        return
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_WRONLY, 0o644)
    with os.fdopen(fd, "wb") as file:
        os.fchown(file.fileno(), 0, 0)
        os.fchmod(file.fileno(), 0o644)
        file.write(data)
        file.flush()
        os.fsync(file.fileno())


def ctl(*args, check=True):
    return subprocess.run(["systemctl", *args], check=check, capture_output=True, text=True)


def preflight():
    script = pathlib.Path(__file__)
    require(os.geteuid() == 0 and script.resolve() == script and script.parent == pathlib.Path("/run")
            and script.stat().st_uid == 0 and not script.stat().st_mode & 0o022,
            "execute only verified root-owned temporary tool in /run")
    for p in (ROOT, PREP, PREP / "units", RUNTIME, SYSTEM, POLICY.parent):
        directory(p)
    prep = json.loads(file_bytes(PREP / "report.json", 0o600))
    runtime = json.loads(file_bytes(RUNTIME / "report.json", 0o600))
    require(prep["candidate"] == runtime["candidate"] == SHA and prep["unitValidationExit"] == 0
            and runtime["error"] is None and runtime["transientServicesStopped"]
            and len(runtime["passed"]) == 7 and not runtime["productionGatewayChanged"],
            "required preparation/runtime receipt not passed")
    require(json.loads(file_bytes(POLICY, 0o600)) == {"version":1,"systemd":{},"docker":{}},
            "management policy must remain deny-all")
    for name, item in prep["artifacts"].items():
        if name.endswith(".py"):
            raw = file_bytes(pathlib.Path("/opt/chernobog-observatory") / name, 0o644)
            require(hashlib.sha256(raw).hexdigest() == item["sha256"], f"helper checksum mismatch: {name}")
    require(stat.S_ISBLK(os.lstat("/dev/nvme0n1").st_mode), "reviewed NVMe unavailable")
    for name in PINS:
        if name.endswith(".example") or "@." in name:
            continue
        require(ctl("is-active", "--quiet", name, check=False).returncode != 0, f"unit already active: {name}")
        enabled = ctl("is-enabled", name, check=False).stdout.strip()
        require(enabled not in ("enabled", "enabled-runtime", "linked", "linked-runtime", "masked", "masked-runtime"),
                f"unexpected enabled/linked unit: {name}")
        for folder in SYSTEM.glob("*.wants"):
            require(not os.path.lexists(folder / name), f"unexpected activation link: {name}")
    require(not os.path.lexists("/run/chernobog-observatory-management.sock"), "management socket already exists")
    return read_sources()


def receipt(name, started):
    data = json.loads(file_bytes(ROOT / name, 0o644))
    observed = datetime.datetime.fromisoformat(data["observedAt"].replace("Z", "+00:00")).timestamp()
    require(started - 2 <= observed <= time.time() + 2 and data["version"] == 1, f"stale or invalid {name}")
    return data


def broker(uid, action):
    code = """import json,socket,sys
s=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM);s.settimeout(8)
s.connect('/run/chernobog-observatory-management.sock')
s.sendall((json.dumps({'kind':'systemd','resource':'observatory-test-noop.service','action':sys.argv[1],'actor':'isolated-denial-fixture'})+'\\n').encode())
print(s.makefile('rb').readline(4097).decode(),end='')
"""
    args = ["/usr/bin/python3", "-I", "-c", code, action]
    if uid == "chernobog":
        args = ["runuser", "-u", uid, "--", *args]
    p = subprocess.run(args, capture_output=True, text=True, timeout=15, check=True)
    return json.loads(p.stdout)


def accept():
    sources = preflight()
    dropin = SYSTEM / (SMART + ".d")
    if os.path.lexists(dropin):
        directory(dropin, 0o755)
    else:
        dropin.mkdir(mode=0o700)
        os.chmod(dropin, 0o755)
    smart_path = dropin / "90-observatory-nvme.conf"
    for name, data in sources.items():
        path = smart_path if name.endswith(".example") else SYSTEM / name
        if os.path.lexists(path):
            require(file_bytes(path, 0o644) == data, f"configuration differs: {path}")
    for name, data in sources.items():
        install(smart_path if name.endswith(".example") else SYSTEM / name, data)
    ctl("daemon-reload")
    results = {}
    for unit, name in COLLECTORS.items():
        started = time.time()
        try:
            require(ctl("start", unit, check=False).returncode == 0, f"oneshot failed: {unit}")
            d = receipt(name, started)
            if name == "docker-receipt.json":
                require(set(d) == {"version","observedAt","containers"} and isinstance(d["containers"], list), "invalid Docker projection")
                results[unit] = {"status":"passed", "containers":len(d["containers"])}
            elif name == "trade-hall-backup-live.json":
                job = d["job"]
                require(set(job) == {"id","status","lastRun","nextRun","outcome"} and job["id"] == "trade-hall-backup",
                        "invalid Trade Hall projection")
                results[unit] = {"status":"passed" if job["status"] == "observed" else "unavailable",
                                 "outcome":job["outcome"]}
            else:
                require(set(d) == {"version","observedAt","drives"}, "invalid storage projection")
                drives = {v["name"]:v["health"] for v in d["drives"]}
                require(all(set(v)=={"name","health"} and v["health"] in ("passed","failed","unavailable") for v in d["drives"]),
                        "invalid SMART projection")
                results[unit] = {"status":"passed" if drives.get("nvme0n1") in ("passed","failed") else "unavailable",
                                 "approvedNvme":drives.get("nvme0n1","unavailable")}
        except (RuntimeError, OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
            results[unit] = {"status":"blocked","reason":str(error)}
        finally:
            ctl("stop", unit, check=False)
    try:
        ctl("start", SOCKET)
        require(broker("chernobog","describe") == {"status":"described","actions":[]}, "empty grant not enforced")
        require(broker("chernobog","start") == {"status":"denied"}, "deny-all mutation not enforced")
        require(broker("root","describe") == {"status":"denied"}, "wrong peer UID not rejected")
        results[SOCKET] = {"status":"passed","policy":"deny-all","wrongPeerDenied":True}
    except (RuntimeError, OSError, ValueError, subprocess.SubprocessError) as error:
        results[SOCKET] = {"status":"blocked","reason":str(error)}
    finally:
        ctl("stop", SOCKET, check=False)
    require(json.loads(file_bytes(POLICY,0o600)) == {"version":1,"systemd":{},"docker":{}}, "policy changed")
    for name in PINS:
        if name.endswith(".example") or "@." in name:
            continue
        require(ctl("is-active","--quiet",name,check=False).returncode != 0, f"unexpected active unit: {name}")
        require(ctl("is-enabled",name,check=False).stdout.strip() not in ("enabled","enabled-runtime"), f"unexpected enable: {name}")
    report = {"candidate":SHA,"results":results,"timersEnabled":False,"socketActive":False,
              "gatewayRestarted":False,"otaPublished":False,
              "remaining":["approved harmless positive management grant fixture","backup coverage and scratch restore","live paired gateway acceptance","explicit production cutover"]}
    path = pathlib.Path(tempfile.mkdtemp(prefix="collector-acceptance-", dir=ROOT))
    (path/"report.json").write_text(json.dumps(report,indent=2)+"\n")
    os.chmod(path/"report.json",0o600)
    print(json.dumps(report,indent=2))
    print("Private collector receipt:",path)
    require(all(v["status"]=="passed" for v in results.values()), "one or more collectors unavailable/blocked; do not broaden privileges")
    print("PASS: reviewed one-shot collectors and deny-all broker; no persistent activation")


def self_test():
    require(len(PINS)==9 and all(len(v)==40 for v in PINS.values()), "invalid pin set")
    require(blob(b"test\n")=="9daeafb9864cf43055ae93beb0afd6c7d144bfa4","blob hashing")
    print("PASS: static self-test; Linux service checks pending")


if __name__ == "__main__":
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode",choices=("accept","self-test"))
    args=parser.parse_args()
    try:
        (accept if args.mode=="accept" else self_test)()
    except (RuntimeError,OSError,ValueError,KeyError,subprocess.SubprocessError) as error:
        print("BLOCKED:",error)
        raise SystemExit(1)

