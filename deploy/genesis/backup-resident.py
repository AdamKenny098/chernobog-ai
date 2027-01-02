#!/usr/bin/env python3
"""Explicit root-operator backup of dormant permanent Genesis, existing local Restic repository."""
import fcntl
import hashlib
import json
import os
import re
import shlex
import sqlite3
import stat
import subprocess
import sys
from pathlib import Path

UNIT = "chernobog-genesis-resident.service"
STATE = Path("/var/lib/chernobog-genesis")
RELEASE = Path("/opt/chernobog-genesis/releases/9d98f8b7b049e3f15f7c5f5dbbef398dbb8214f3")
UNITFILE = Path("/etc/systemd/system") / UNIT
REPO = Path("/srv/backups/restic-repo")
SCRIPT = Path("/usr/local/sbin/homelab-backup.sh")

def check(condition, message):
    if not condition:
        raise RuntimeError(message)

def root_file(path):
    info=path.lstat()
    check(stat.S_ISREG(info.st_mode) and info.st_uid==0 and not info.st_mode&0o022 and info.st_nlink==1,
          "unsafe existing root-controlled file")
    return info

def credential_path():
    root_file(SCRIPT)
    matches=[]
    for line in SCRIPT.read_text().splitlines():
        match=re.fullmatch(r"\s*(?:export\s+)?RESTIC_PASSWORD_FILE\s*=\s*(.+)",line)
        if match:
            parts=shlex.split(match[1],comments=True)
            check(len(parts)==1 and re.fullmatch(r"/[A-Za-z0-9_./-]+",parts[0]),"password file assignment is not an absolute literal; review locally")
            matches.append(Path(parts[0]))
    check(len(matches)==1,"expected one literal existing password file assignment")
    password=matches[0]
    info=root_file(password)
    check(not info.st_mode&0o077 and password.resolve()==password,"password file is not private or canonical")
    check(REPO.is_dir() and REPO.resolve()==REPO,"existing local Restic repository not canonical")
    return password

def run(*args,timeout=30):
    return subprocess.check_output(args,timeout=timeout,text=True).strip()

def restic(password,*args,timeout=180):
    # Existing password file only. Never print its path or contents.
    result=subprocess.run(["/usr/bin/restic","--repo",str(REPO),"--password-file",str(password),*args],
        env={"PATH":"/usr/bin:/bin","HOME":"/root","LANG":"C.UTF-8"},
        stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=timeout)
    check(result.returncode==0,"Restic operation failed; no retention or cleanup attempted")
    return result.stdout

def sha(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file,"sha256").hexdigest()

def main():
    check(sys.argv[1:]==["--authorize-local-genesis-snapshot"] and os.geteuid()==0,"explicit root authorization required")
    os.umask(0o077)
    password=credential_path()
    # Read-only preflight before stopping the resident.
    listing=json.loads(restic(password,"snapshots","--json"))
    check(isinstance(listing,list),"existing Restic repository unavailable")
    check(run("systemctl","is-active",UNIT)=="active" and run("systemctl","is-enabled",UNIT)=="enabled","resident must be active and enabled")
    check(run("systemctl","show",UNIT,"-p","WorkingDirectory","--value")==str(RELEASE/"core"),"resident release mismatch")
    state_files=[STATE/"genesis.sqlite",STATE/"commissioning-runtime/tasks.json",STATE/"commissioning-runtime/lifecycle.json"]
    code_files=[]
    for file in sorted(RELEASE.rglob("*")):
        check(not file.is_symlink(),"unexpected release symlink")
        if file.is_file():
            root_file(file); code_files.append(file)
    check(0<len(code_files)<100,"unexpected release file count")
    root_file(UNITFILE)
    expected=state_files+code_files+[UNITFILE]
    print("PASS: existing Restic repository accessible; exact Genesis file set",len(expected),flush=True)
    stopped=False
    hashes={}
    snapshot=None
    try:
        # All state writers share host.lock; stop only this dormant service.
        subprocess.run(["systemctl","stop",UNIT],check=True,timeout=30)
        stopped=True
        with (STATE/"host.lock").open("rb") as lock:
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            check(not (STATE/"commissioning-runtime/.genesis-runtime-writer.lock").exists(),"runtime writer marker requires review")
            for suffix in ("-journal","-wal","-shm"):
                check(not os.path.lexists(str(STATE/"genesis.sqlite")+suffix),"database sidecar requires review")
            with sqlite3.connect((STATE/"genesis.sqlite").as_uri()+"?mode=ro",uri=True) as db:
                check(db.execute("PRAGMA quick_check").fetchone()[0]=="ok","database integrity failure")
                check(db.execute("SELECT count(*) FROM work_result_confirmations").fetchone()[0]==3,"expected commissioned receipts missing")
            hashes={str(file):sha(file) for file in expected}
            report=restic(password,"backup","--json","--tag","genesis-state","--",
                *(str(file) for file in state_files),str(RELEASE),str(UNITFILE),timeout=300)
            rows=[json.loads(line) for line in report.splitlines() if line.strip()]
            summaries=[row for row in rows if row.get("message_type")=="summary"]
            check(len(summaries)==1,"backup summary missing")
            snapshot=summaries[0].get("snapshot_id")
            check(isinstance(snapshot,str) and re.fullmatch(r"[a-f0-9]{8,64}",snapshot),"invalid backup snapshot ID")
    finally:
        if stopped:
            subprocess.run(["systemctl","start",UNIT],check=True,timeout=30)
    check(run("systemctl","is-active",UNIT)=="active","resident failed to restart")
    print("PASS: dormant resident restarted",flush=True)
    check(snapshot is not None,"no backup snapshot")
    listing=json.loads(restic(password,"snapshots","--json",snapshot))
    check(len(listing)==1 and re.fullmatch(r"[a-f0-9]{64}",listing[0]["id"]) and "genesis-state" in listing[0].get("tags",[]),"snapshot identity or tag mismatch")
    full=listing[0]["id"]
    print("Snapshot ID:",full,flush=True)
    nodes=[json.loads(line) for line in restic(password,"ls","--json",full).splitlines() if line.strip()]
    headers=[n for n in nodes if n.get("struct_type")=="snapshot"]
    check(len(headers)==1 and headers[0].get("id")==full,"snapshot listing mismatch")
    present={n.get("path") for n in nodes if n.get("struct_type")=="node" and n.get("type")=="file"}
    check(set(hashes)<=present,"snapshot missing expected file")
    for file,expected_hash in hashes.items():
        check(hashlib.sha256(restic(password,"dump",full,file)).hexdigest()==expected_hash,"snapshot file checksum mismatch")
    print(json.dumps({"snapshotId":full,"expectedFiles":len(hashes),"matchedFiles":len(hashes),
        "checksumVerified":True,"residentRestarted":True,"repositoryLocation":"local-same-host"},indent=2))
    print("GENESIS_LOCAL_RESTIC_BACKUP_PASSED")

if __name__=="__main__":
    try:
        main()
    except Exception as error:
        # Do not echo subprocess arguments, credential paths or raw Restic output.
        print("STOP:",str(error) if isinstance(error,RuntimeError) else type(error).__name__,flush=True)
        sys.exit(1)
