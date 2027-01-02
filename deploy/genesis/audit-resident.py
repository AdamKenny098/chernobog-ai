#!/usr/bin/env python3
"""Read-only permanent resident and boot acceptance. No private result bodies."""
import argparse
import datetime
import json
import os
import pwd
import re
import stat
import subprocess
from pathlib import Path

UNIT = "chernobog-genesis-resident.service"
STATE = Path("/var/lib/chernobog-genesis")
STATUS = Path("/run/chernobog-genesis-status/status.json")
RECEIPTS = {
    "genesis-production": "945034901591c7b0159c8e88fb8ef06d6194c3875acab288c8f084dccc305b5f",
    "genesis-visuals": "f8d1ed42a0fccb2f9556750d879d3b3bfb34cbc16a467e112b7d2eaaaf2369e4",
    "genesis-surveillance": "14ebd39a8887670f4424c9a24ea0ee83b36c1d46962e2567e7ec26ea1870c801",
}

def check(value, message):
    if not value:
        raise RuntimeError(message)

def command(*args):
    return subprocess.check_output(args, text=True, timeout=15).strip()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--previous-boot-id")
    args = parser.parse_args()
    check(os.geteuid() == 0, "root read-only inspection required")
    boot = Path("/proc/sys/kernel/random/boot_id").read_text().strip()
    if args.previous_boot_id:
        check(re.fullmatch(r"[a-f0-9-]{36}", args.previous_boot_id) and boot != args.previous_boot_id, "physical boot ID did not change")
    user = pwd.getpwnam("chernobog-genesis")
    check(user.pw_uid != 0 and user.pw_shell.endswith("/nologin"), "wrong resident account")
    fields = ("ActiveState","UnitFileState","User","MainPID","InvocationID","NoNewPrivileges","PrivateNetwork","ProtectSystem","ProtectHome")
    rows = command("systemctl","show",UNIT,*[f"-p{x}" for x in fields])
    values = dict(line.split("=",1) for line in rows.splitlines())
    check(values["ActiveState"] == "active" and values["UnitFileState"] == "enabled", "resident not active and enabled")
    check(values["User"] == user.pw_name and values["NoNewPrivileges"] == "yes" and
          values["PrivateNetwork"] == "yes" and values["ProtectSystem"] == "strict" and
          values["ProtectHome"] == "yes", "resident isolation changed")
    pid = int(values["MainPID"])
    check(pid > 1, "resident PID unavailable")
    proc = dict(line.split(":",1) for line in Path(f"/proc/{pid}/status").read_text().splitlines() if ":" in line)
    check(int(proc["Uid"].split()[1]) == user.pw_uid and int(proc["CapEff"].strip(),16)==0 and proc["NoNewPrivs"].strip()=="1", "unexpected process privileges")
    check(os.readlink(f"/proc/{pid}/ns/net") != os.readlink("/proc/1/ns/net"), "resident network namespace not isolated")
    for name in ("genesis.sqlite","commissioning-runtime/tasks.json","commissioning-runtime/lifecycle.json"):
        info=(STATE/name).lstat()
        check(stat.S_ISREG(info.st_mode) and info.st_nlink==1 and info.st_uid==user.pw_uid and stat.S_IMODE(info.st_mode)==0o600, "private file ownership/mode changed")
    for directory in (STATE, STATE/"commissioning-runtime"):
        info=directory.lstat()
        check(stat.S_ISDIR(info.st_mode) and info.st_uid==user.pw_uid and stat.S_IMODE(info.st_mode)==0o700, "private directory ownership/mode changed")
    meta=STATUS.lstat()
    check(stat.S_ISREG(meta.st_mode) and meta.st_nlink==1 and meta.st_uid==user.pw_uid and stat.S_IMODE(meta.st_mode)==0o644 and meta.st_size<=16384, "unsafe status projection")
    data=json.loads(STATUS.read_text())
    check(data["source"]=="production" and data["executionEnabled"] is False, "unexpected status source or execution")
    observed=datetime.datetime.fromisoformat(data["observedAt"].replace("Z","+00:00"))
    age=(datetime.datetime.now(datetime.timezone.utc)-observed).total_seconds()
    check(-5<=age<=90,"resident projection stale")
    check(len(data["agents"])==3 and {a["id"] for a in data["agents"]}==set(RECEIPTS), "founders missing")
    check(all(a["status"]=="dormant" and a["confirmedReceipts"]==1 for a in data["agents"]),"unexpected founding state")
    invocation=values["InvocationID"]
    check(re.fullmatch(r"[a-f0-9]{32}",invocation), "invalid invocation ID")
    journal=command("journalctl","_SYSTEMD_INVOCATION_ID="+invocation,"--no-pager","-o","cat")
    for identity,digest in RECEIPTS.items():
        check(f"GENESIS_COMMISSIONING_REOPEN {identity} confirmed {digest}" in journal,"missing original receipt evidence")
    check("GENESIS_COMMISSIONING_REOPEN_PASSED (no inference or replay)" in journal and "GENESIS_RESIDENT_READY" in journal,"missing resident boot evidence")
    print(json.dumps({"bootId":boot,"invocation":invocation,"uid":user.pw_uid,"pid":pid,"receiptDigests":RECEIPTS,
                      "projectionAgeSeconds":round(age,1),"dispatch":"disabled","changedBoot":bool(args.previous_boot_id)},indent=2))
    print("GENESIS_RESIDENT_BOOT_AUDIT_PASSED")

if __name__=="__main__":
    main()
