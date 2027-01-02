#!/usr/bin/env python3
"""Operator-run positive Genesis rehearsal. Live temporary device enrollment; no production owner grant."""
import argparse
import hashlib
import json
import os
import re
import stat
import subprocess
import tempfile
import urllib.error
import urllib.request
import uuid
from pathlib import Path

ORIGIN = "http://127.0.0.1:3196"
BASE = "/api/personal-assistance/mobile/"
STAGE = "genesis-stage-c36bbd49"
SERVICE = STAGE + "-owner.service"
SOCKET = STAGE + "-owner.socket"
SOCKPATH = "/run/" + STAGE + "-owner.sock"
FILES = (
    "deploy/genesis/owner-host.mjs", "lib/genesis/authority-adapter.mjs",
    "lib/genesis/collaboration.mjs", "lib/genesis/department-proposals.mjs",
    "lib/genesis/founding-identities.mjs", "lib/genesis/identity.mjs",
    "lib/genesis/linux-unix-listener.mjs", "lib/genesis/model-context.mjs", "lib/genesis/model-inventory.mjs",
    "lib/genesis/owner-control-http.mjs", "lib/genesis/owner-control-plane.mjs",
    "lib/genesis/owner-device-issuer.mjs", "lib/genesis/owner-unix-transport.mjs",
    "lib/genesis/protected-store.mjs", "lib/unification/authority.mjs",
)
LIVE = {
    "app/api/personal-assistance/mobile/enrollment/route.ts": "c8ef3ec5553beb93c1bd2a8ae810b27aec88052a",
    "app/api/personal-assistance/mobile/enroll/route.ts": "e4ba275563fba9b78733f862d8f2b47c0423c3c4",
    "app/api/personal-assistance/mobile/devices/route.ts": "d487f730ebe3885300207a1bb61dc2e753f9a8d0",
    "app/api/personal-assistance/mobile/session/route.ts": "62cd8a81372e449c25bb6c8c691d13b5702e0ea6",
    "packages/personal-assistance/src/mobile/store.ts": "cb44b5df0c750ee2933ceed1271d66008d69527c",
    "packages/personal-assistance/src/mobile/auth.ts": "90592d8cad0a01e48a59d420d4585c6c4a248964",
}

def check(condition, message):
    if not condition:
        raise RuntimeError(message)

def run(*args, **kwargs):
    return subprocess.run(args, check=True, text=True, **kwargs).stdout

def capture(*args):
    return run(*args, stdout=subprocess.PIPE).strip()

def blob(file):
    data = file.read_bytes()
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())

def api(method, route, body=None, token=None):
    headers = {"Accept": "application/json"}
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode()
    if token is not None:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(ORIGIN + BASE + route, data=data, headers=headers, method=method)
    try:
        with opener.open(req, timeout=5) as res:
            status = res.status
            raw = res.read(1048577)
    except urllib.error.HTTPError as error:
        status = error.code
        raw = error.read(1048577)
    check(len(raw) <= 1048576, "oversized session response")
    return status, json.loads(raw)

def private_request(route, body, token):
    # Bearer only in stdin, never argv, shell history, file or output.
    result = subprocess.run(
        ["sudo", "-u", "chernobog", "--", "/usr/bin/curl", "-q",
         "--noproxy", "*", "--config", "-", "--unix-socket", SOCKPATH,
         "--max-time", "15", "-sS", "-H", "Content-Type: application/json",
         "--data-binary", json.dumps(body), "-w", "\n%{http_code}",
         "http://localhost/internal/genesis/owner/" + route],
        input='header = "Authorization: Bearer ' + token + '"\n',
        text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    check(result.returncode == 0, "private transport failed")
    raw, status = result.stdout.rsplit("\n", 1)
    return int(status), json.loads(raw)

def get_counts():
    # Only the disposable staging DB, never the existing Overseer database.
    return json.loads(capture("sudo", "/usr/bin/python3", "-c",
        "import sqlite3,json; db=sqlite3.connect('file:/var/lib/" + STAGE +
        "/genesis.sqlite?mode=ro',uri=True); print(json.dumps({t:db.execute('SELECT count(*) FROM '+t).fetchone()[0] for t in ('identities','profiles','audit','work_holds')})); db.close()"))

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--authorize-temporary-live-enrollment", action="store_true", required=True)
    parser.add_argument("--configure-models", action="store_true")
    args = parser.parse_args()
    check(os.getuid() != 0, "run as the operator, not root")
    os.umask(0o077)
    repo = Path(__file__).resolve().parents[2]
    live = Path(capture("systemctl", "show", "chernobog-overseer.service", "-p", "WorkingDirectory", "--value"))
    check(live.is_absolute() and live.is_dir(), "invalid live Overseer source root")
    for rel, expected in LIVE.items():
        check(blob(live / rel) == expected, "live source mismatch: " + rel)
    print("PASS: reviewed live enrollment, session and revocation source fingerprints", flush=True)
    check(capture("id", "-g", "chernobog") == "981", "gateway GID changed")
    run("sudo", "-v")
    unit_files = ["/run/systemd/system/" + SERVICE, "/run/systemd/system/" + SOCKET]
    for target in [*unit_files, SOCKPATH]:
        run("sudo", "test", "!", "-e", target)
        run("sudo", "test", "!", "-L", target)
    check(get_counts() == {"identities": 3 if args.configure_models else 0, "profiles": 0, "audit": 1 if args.configure_models else 0, "work_holds": 0}, "unexpected initial stage state")
    work = Path(tempfile.mkdtemp(prefix="genesis-positive-", dir=Path.home()))
    code = capture("sudo", "mktemp", "-d", "/run/genesis-owner-code.XXXXXXXX")
    check(re.fullmatch(r"/run/genesis-owner-code\.[A-Za-z0-9]+", code), "invalid staged code directory")
    run("sudo", "chmod", "0755", code)
    for directory in ("deploy", "deploy/genesis", "lib", "lib/genesis", "lib/unification"):
        run("sudo", "install", "-d", "-m", "0755", str(Path(code) / directory))
    for rel in FILES:
        src = repo / rel
        check(src.is_file() and not src.is_symlink(), "invalid source: " + rel)
        check(blob(src) == capture("git", "-C", str(repo), "rev-parse", "HEAD:" + rel), "source mismatch: " + rel)
        target = Path(code) / rel
        run("sudo", "install", "-m", "0644", str(src), str(target))
        check(blob(target) == blob(src), "staged source mismatch: " + rel)
    # Unique installation identity permits exact cleanup even if enrollment
    # returns an uncertain result. Never revoke any unrelated device.
    installation = str(uuid.uuid4())
    name = "Genesis staging rehearsal " + installation
    print("Temporary installation ID:", installation, flush=True)
    print("Evidence directory:", work, flush=True)
    (work / "installation-id.txt").write_text(installation + "\n")
    device_id = None
    token = None
    installed = []
    revoked = False
    enrollment_attempted = False

    def revoke():
        nonlocal revoked
        status, listing = api("GET", "devices")
        check(status == 200 and listing.get("ok") is True, "device list unavailable during cleanup")
        exact = [d for d in listing["devices"] if d.get("installationId") == installation and d.get("displayName") == name]
        check(len(exact) <= 1, "ambiguous temporary enrollment; manual review required")
        if not exact:
            check(device_id is None, "known temporary enrollment missing during cleanup")
            return
        d = exact[0]
        if device_id is not None:
            check(d.get("deviceId") == device_id, "temporary device mismatch")
        if d.get("status") != "revoked":
            status, response = api("DELETE", "devices", {"deviceId": d["deviceId"]})
            check(status == 200 and response.get("ok") is True and response["device"].get("status") == "revoked",
                  "temporary device revocation failed")
        revoked = True
        print("PASS: temporary enrollment revoked", flush=True)

    try:
        status, response = api("POST", "enrollment", {"expiresInMinutes": 2})
        check(status == 200 and response.get("ok") is True, "local enrollment creation failed")
        pairing = response["enrollment"]["pairingCode"]
        enrollment_attempted = True
        status, response = api("POST", "enroll", {"pairingCode": pairing, "installationId": installation, "displayName": name})
        del pairing
        check(status == 200 and response.get("ok") is True, "local enrollment consumption failed")
        device = response["device"]
        check(device.get("installationId") == installation and device.get("displayName") == name, "temporary device mismatch")
        device_id = device["deviceId"]
        token = response["credential"]["token"]
        check(re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", device_id) and re.fullmatch(r"[a-zA-Z0-9_-]{32,128}", token), "invalid enrollment shape")
        del response
        status, session = api("GET", "session", token=token)
        check(status == 200 and session.get("ok") is True and session["device"]["deviceId"] == device_id, "positive live session failed")
        print("PASS: real temporary enrolled-device session", flush=True)
        service = f"""[Unit]
Description=Genesis staging positive owner authority
[Service]
Type=simple
DynamicUser=yes
User={STAGE}
StateDirectory={STAGE}
StateDirectoryMode=0700
UMask=0077
WorkingDirectory={code}
BindReadOnlyPaths={code}
Environment=CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED=1
Environment=CHERNOBOG_GENESIS_MODEL_INVENTORY_ENABLED={1 if args.configure_models else 0}
Environment=CHERNOBOG_GENESIS_OWNER_DEVICES={device_id}
Environment=CHERNOBOG_UNIFICATION_OWNER_DEVICES={device_id}
Environment=CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN={ORIGIN}
Environment=GENESIS_GATEWAY_GID=981
ExecStart=/usr/bin/flock --no-fork -n /var/lib/{STAGE}/host.lock /usr/bin/node {code}/deploy/genesis/owner-host.mjs --verify-rejection
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
CapabilityBoundingSet=
RestrictSUIDSGID=yes
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
IPAddressDeny=any
IPAddressAllow=localhost
MemoryMax=512M
RuntimeMaxSec=120
Restart=no
"""
        socket = f"""[Unit]
Description=Genesis staging positive owner socket
[Socket]
ListenStream={SOCKPATH}
SocketUser=root
SocketGroup=chernobog
SocketMode=0660
FileDescriptorName=genesis-owner
RemoveOnStop=yes
Service={SERVICE}
"""
        for filename, contents in zip(unit_files, (service, socket)):
            local = work / Path(filename).name
            local.write_text(contents)
            run("sudo", "install", "-m", "0644", str(local), filename)
            installed.append(filename)
        run("sudo", "systemctl", "daemon-reload")
        subprocess.run(["sudo", "systemctl", "reset-failed", SERVICE, SOCKET], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        run("sudo", "systemctl", "start", SOCKET)
        def confirm(command, expected_status=200):
            status, challenge = private_request("challenge", {"command": command}, token)
            check(status == 200 and challenge["data"]["executionAuthorized"] is False, "positive challenge failed")
            challenge_id = challenge["data"]["id"]
            status, result = private_request("confirm", {"command": command, "challengeId": challenge_id}, token)
            check(status == expected_status, "unexpected confirmation status")
            if expected_status == 200:
                check(result["data"]["executionAuthorized"] is False, "unexpected execution authorization")
            status, _ = private_request("confirm", {"command": command, "challengeId": challenge_id}, token)
            check(status == 403, "confirmation replay accepted")
            return result
        if args.configure_models:
            confirm({"kind": "set-model", "agentId": "genesis-production", "revision": 1, "model": "genesis-missing-fixture:never"}, 403)
            print("PASS: missing model rejected by live inventory", flush=True)
            for agent in ("genesis-production", "genesis-visuals", "genesis-surveillance"):
                confirm({"kind": "set-model", "agentId": agent, "revision": 1, "model": "gemma3:4b"})
            print("PASS: three independently confirmed installed model profiles", flush=True)
        else:
            result = confirm({"kind": "seed-founders"})
            check(len(result["data"]["result"]) == 3, "positive seed confirmation failed")
            print("PASS: three dormant founding records seeded by exact confirmed owner operation", flush=True)
        hold = {"kind": "hold", "agentId": "genesis-production", "reason": "temporary revocation rehearsal"}
        status, challenge = private_request("challenge", {"command": hold}, token)
        check(status == 200, "revocation challenge failed")
        revoke()
        status, _ = api("GET", "session", token=token)
        check(status == 401, "revoked session still accepted")
        status, _ = private_request("confirm", {"command": hold, "challengeId": challenge["data"]["id"]}, token)
        check(status == 403, "revoked confirmation accepted")
        print("PASS: replay and revoked confirmation denied", flush=True)
        run("sudo", "systemctl", "stop", SOCKET, SERVICE)
        counts = get_counts()
        check(counts == {"identities": 3, "profiles": 3 if args.configure_models else 0, "audit": 4 if args.configure_models else 1, "work_holds": 0}, "unexpected durable state")
        print("PASS: durable identity/profile counts and exact audit; no hold or execution", flush=True)
        (work / "result.json").write_text(json.dumps({"passed": True, "counts": counts, "revoked": revoked}) + "\n")
        print("GENESIS_LIVE_MODEL_PROFILE_REHEARSAL_PASSED" if args.configure_models else "GENESIS_POSITIVE_OWNER_REHEARSAL_PASSED", flush=True)
    finally:
        try:
            if enrollment_attempted and not revoked:
                revoke()
        finally:
            if installed:
                subprocess.run(["sudo", "systemctl", "stop", SOCKET, SERVICE], check=False)
                for filename in installed:
                    run("sudo", "rm", "-f", "--", filename)
                run("sudo", "systemctl", "daemon-reload")
            token = None

if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Never print HTTP response bodies or exception details that can contain credentials.
        if isinstance(error, RuntimeError):
            print("STOP:", str(error), flush=True)
        else:
            print("STOP:", type(error).__name__, "(check staging evidence; do not disclose credentials)", flush=True)
        raise SystemExit(1)
