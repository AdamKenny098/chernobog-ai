#!/usr/bin/env python3
"""Offline staging-only, locked database+runtime recovery copy. No production restore."""
import fcntl
import hashlib
import json
import os
import re
import shutil
import sqlite3
import stat
import sys
from pathlib import Path

def check(ok, message):
    if not ok:
        raise RuntimeError(message)

def directory(name):
    check(re.fullmatch(r"genesis-stage-[a-f0-9]{8}", name), "invalid staging name")
    visible = Path("/var/lib") / name
    resolved = visible.resolve(strict=True)
    check(resolved in (visible, Path("/var/lib/private") / name), "unexpected state path")
    meta = resolved.lstat()
    check(stat.S_ISDIR(meta.st_mode) and meta.st_uid == os.getuid() and stat.S_IMODE(meta.st_mode) == 0o700, "unsafe state directory")
    return resolved

def private_file(path):
    meta = path.lstat()
    check(stat.S_ISREG(meta.st_mode) and meta.st_nlink == 1 and meta.st_uid == os.getuid() and stat.S_IMODE(meta.st_mode) == 0o600, "unsafe private file")
    return path

def sha(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()

def sync_dir(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)

def sync_file(path):
    with path.open("rb") as file:
        os.fsync(file.fileno())

def main():
    check(len(sys.argv) == 3 and os.getuid() != 0 and os.umask(0o077) == 0o077, "invalid service context")
    source, target = map(directory, sys.argv[1:])
    check(source != target, "source and restore must differ")
    configured = os.environ.get("STATE_DIRECTORY", "").split(":")
    check(set(configured) == {"/var/lib/" + name for name in sys.argv[1:]}, "unexpected service state directories")
    check(not any(target.iterdir()), "restore directory must be empty")
    with private_file(source / "host.lock").open("rb") as source_lock:
        fcntl.flock(source_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        runtime = source / "commissioning-runtime"
        meta = runtime.lstat()
        check(stat.S_ISDIR(meta.st_mode) and meta.st_uid == os.getuid() and stat.S_IMODE(meta.st_mode) == 0o700, "unsafe runtime directory")
        check(not (runtime / ".genesis-runtime-writer.lock").exists(), "runtime writer marker requires inspection")
        for suffix in ("-journal", "-wal", "-shm"):
            check(not os.path.lexists(str(source / "genesis.sqlite") + suffix), "database has sidecar; inspect before recovery")
        source_db = private_file(source / "genesis.sqlite")
        dest_db = target / "genesis.sqlite"
        with sqlite3.connect(source_db.as_uri() + "?mode=ro", uri=True) as original:
            check(original.execute("PRAGMA quick_check").fetchone()[0] == "ok", "source database integrity")
            check(original.execute("SELECT count(*) FROM work_result_confirmations").fetchone()[0] == 3, "expected three confirmed receipts")
            with sqlite3.connect(dest_db) as restored:
                original.backup(restored)
                check(restored.execute("PRAGMA quick_check").fetchone()[0] == "ok", "restore database integrity")
                for table in ("identities", "profiles", "audit", "objective_proposals", "work_admissions", "work_results", "work_result_confirmations"):
                    check(original.execute("SELECT * FROM " + table + " ORDER BY rowid").fetchall() == restored.execute("SELECT * FROM " + table + " ORDER BY rowid").fetchall(), "logical database mismatch: " + table)
        private_file(dest_db)
        sync_file(dest_db)
        output = target / "commissioning-runtime"
        output.mkdir(mode=0o700)
        files = {"genesis.sqlite": sha(dest_db)}
        for name in ("tasks.json", "lifecycle.json"):
            original = private_file(runtime / name)
            restored = output / name
            with original.open("rb") as src, restored.open("xb") as dst:
                shutil.copyfileobj(src, dst)
                dst.flush()
                os.fsync(dst.fileno())
            check(sha(original) == sha(private_file(restored)), "runtime copy hash mismatch")
            files["commissioning-runtime/" + name] = sha(restored)
        manifest = target / "recovery-manifest.json"
        with manifest.open("x") as out:
            json.dump({"version": 1, "source": source.name, "files": files}, out, indent=2)
            out.write("\n")
            out.flush()
            os.fsync(out.fileno())
        sync_dir(output)
        sync_dir(target)
        print("GENESIS_RECOVERY_COPY_PASSED", json.dumps({"target":target.name,"files":files}))

if __name__ == "__main__":
    main()
