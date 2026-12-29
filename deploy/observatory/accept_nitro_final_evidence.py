#!/usr/bin/env python3
"""Final isolated broker fixture and conservative read-only Restic evidence probe."""
import argparse
import datetime
import hashlib
import json
import os
import pathlib
import re
import secrets
import shlex
import stat
import subprocess
import tempfile

SHA = "0dacf8362658ac6387803b5a2195233b2e7bb214"
ROOT = pathlib.Path("/var/lib/chernobog-observatory")
COLLECTOR = ROOT / "collector-acceptance-8z2vn7y0" / "report.json"
POLICY = pathlib.Path("/etc/chernobog-observatory/manageable-services.json")
SYSTEM = pathlib.Path("/etc/systemd/system")
SOCKET = "chernobog-observatory-management.socket"
BACKUP_SCRIPT = pathlib.Path("/usr/local/sbin/homelab-backup.sh")
# Public, static application metadata only; never use a database, credential or private user file.
SAMPLE = pathlib.Path("/srv/apps/chernobog/releases/unification-8a4898733a1001be690673dbcb8224b398babc36/package.json")


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def trusted_file(path, private=False, limit=1024**2):
    i = path.lstat()
    require(stat.S_ISREG(i.st_mode) and i.st_uid == 0 and i.st_nlink == 1
            and not i.st_mode & (0o077 if private else 0o022) and i.st_size <= limit,
            f"unsafe local file: {path.name}")
    return path.read_bytes()


def ctl(*args, check=True):
    return subprocess.run(["systemctl", *args], check=check, capture_output=True, text=True)


def atomic_policy(data):
    fd, name = tempfile.mkstemp(prefix=".fixture-policy-", dir=POLICY.parent)
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(data)
            file.flush()
            os.fchmod(file.fileno(), 0o600)
            os.fsync(file.fileno())
        os.replace(name, POLICY)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def call_broker(unit, action):
    code = """import json,socket,sys
s=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM);s.settimeout(8)
s.connect('/run/chernobog-observatory-management.sock')
s.sendall((json.dumps({'kind':'systemd','resource':sys.argv[1],'action':sys.argv[2],'actor':'isolated-noop-fixture'})+'\\n').encode())
print(s.makefile('rb').readline(4097).decode(),end='')
"""
    result = subprocess.run(["runuser", "-u", "chernobog", "--", "/usr/bin/python3", "-I", "-c", code, unit, action],
                            capture_output=True, text=True, timeout=30, check=True)
    return json.loads(result.stdout)


def broker_fixture():
    deny = trusted_file(POLICY, private=True)
    require(json.loads(deny) == {"version":1,"systemd":{},"docker":{}}, "policy not deny-all")
    require(ctl("is-active", "--quiet", SOCKET, check=False).returncode != 0, "broker socket active; stop for review")
    unit = "observatory-noop-fixture-" + secrets.token_hex(5) + ".service"
    path = SYSTEM / unit
    data = b"[Unit]\nDescription=Disposable Observatory no-op acceptance fixture\n[Service]\nType=oneshot\nRemainAfterExit=yes\nExecStart=/usr/bin/true\nNoNewPrivileges=yes\n"
    grant = json.dumps({"version":1,"systemd":{unit:["start"]},"docker":{}}, separators=(",",":")).encode()
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_WRONLY, 0o644)
    with os.fdopen(fd,"wb") as f:
        os.fchmod(f.fileno(),0o644)
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    passed = []
    try:
        ctl("daemon-reload")
        atomic_policy(grant)
        ctl("start", SOCKET)
        require(call_broker(unit,"describe") == {"status":"described","actions":["start"]}, "exact grant not returned")
        require(call_broker(unit,"restart") == {"status":"denied"}, "ungranted fixture action not denied")
        require(call_broker("chernobog.service","describe") == {"status":"described","actions":[]}, "unexpected production grant")
        result = call_broker(unit,"start")
        require(result.get("status") == "succeeded", "noop fixture start failed or uncertain")
        require(ctl("is-active","--quiet",unit, check=False).returncode == 0, "fixture did not become active")
        passed.append("exact start-only grant; restart denied; disposable true service started")
        audit = pathlib.Path("/var/lib/chernobog-observatory-management/audit.jsonl")
        rows = [json.loads(line) for line in trusted_file(audit,private=True,limit=8*1024**2).splitlines()]
        records = [row for row in rows if row.get("resource") == unit and row.get("action") == "start"]
        require(len(records)==2 and records[0]["transaction"]==records[1]["transaction"]
                and [row["status"] for row in records]==["requested","succeeded"], "audit transaction incomplete")
        passed.append("requested and successful audit records verified")
        atomic_policy(deny)
        require(call_broker(unit,"start") == {"status":"denied"}, "revoked grant still accepted")
        passed.append("grant revoked and next mutation denied")
    finally:
        atomic_policy(deny)
        ctl("stop", SOCKET, check=False)
        ctl("stop", unit, check=False)
        require(ctl("is-active","--quiet",SOCKET,check=False).returncode != 0
                and ctl("is-active","--quiet",unit,check=False).returncode != 0, "temporary unit stop failed")
        if file_bytes_exact(path,data):
            path.unlink()
        else:
            raise RuntimeError("fixture unit changed; retain for review")
        ctl("daemon-reload")
        require(trusted_file(POLICY,private=True)==deny,"deny-all restoration failed")
    return {"status":"passed","checks":passed,"denyAllRestored":True,"fixtureStopped":True}


def file_bytes_exact(path,data):
    return trusted_file(path) == data


def literal_assignments(source):
    # No shell evaluation, substitution, execution, sourcing or credential printing.
    result = {}
    counts = {}
    for line in source.splitlines():
        m = re.fullmatch(r"\s*(?:export\s+)?(RESTIC_REPOSITORY|RESTIC_PASSWORD_FILE)\s*=\s*(.*?)\s*", line)
        if not m:
            continue
        key, raw = m.groups()
        counts[key] = counts.get(key,0)+1
        if any(c in raw for c in ("$", "`", "\\", ";", "|", "&", "<", ">")):
            continue
        try:
            values = shlex.split(raw,comments=True,posix=True)
        except ValueError:
            continue
        if len(values)==1 and values[0].startswith("/"):
            result[key]=values[0]
    return result if all(counts.get(k)==1 for k in ("RESTIC_REPOSITORY","RESTIC_PASSWORD_FILE")) else {}


def restic_json(env,*args,limit=8*1024**2):
    # All raw output remains in a private local temporary file, never in the response.
    with tempfile.TemporaryFile() as output:
        p = subprocess.run(["restic","--no-lock","--no-cache",*args], env=env,
                           stdout=output,stderr=subprocess.DEVNULL,timeout=120,check=False)
        require(p.returncode==0,"approved read-only Restic command failed")
        output.seek(0)
        data = output.read(limit+1)
        require(len(data)<=limit,"Restic response exceeds bounded probe")
        return data


def backup_probe():
    source = trusted_file(BACKUP_SCRIPT).decode()
    values = literal_assignments(source)
    if set(values)!={"RESTIC_REPOSITORY","RESTIC_PASSWORD_FILE"}:
        return {"status":"blocked","reason":"backup script does not use unique literal local Restic repository/password-file assignments; operator-approved invocation needed"}
    repo, password = map(pathlib.Path,(values["RESTIC_REPOSITORY"],values["RESTIC_PASSWORD_FILE"]))
    require(repo.is_dir() and repo.resolve()==repo,"literal Restic repository not a physical local directory")
    i=password.lstat()
    require(stat.S_ISREG(i.st_mode) and i.st_uid==0 and not i.st_mode&0o077
            and password.resolve()==password,"password file is not root-private regular file")
    env={"PATH":"/usr/bin:/bin:/usr/sbin:/usr/local/bin","HOME":"/root","LC_ALL":"C",
         "RESTIC_REPOSITORY":str(repo),"RESTIC_PASSWORD_FILE":str(password)}
    snapshots = json.loads(restic_json(env,"snapshots","--json"))
    require(isinstance(snapshots,list) and snapshots,"no snapshots")
    latest = max(snapshots,key=lambda item:item.get("time",""))
    identifier = latest.get("id","")
    require(re.fullmatch(r"[a-f0-9]{64}",identifier) is not None,"invalid snapshot identity")
    require(SAMPLE.is_file() and SAMPLE.resolve()==SAMPLE and SAMPLE.stat().st_size<=262144,
            "known public static restore sample is unavailable")
    expected = hashlib.sha256(SAMPLE.read_bytes()).hexdigest()
    listing = restic_json(env,"ls","--json",identifier,str(SAMPLE))
    nodes = [json.loads(line) for line in listing.splitlines()]
    require(any(n.get("struct_type")=="snapshot" and n.get("id")==identifier for n in nodes),
            "snapshot listing identity mismatch")
    require(any(n.get("struct_type")=="node" and n.get("type")=="file" and n.get("path")==str(SAMPLE) for n in nodes),
            "static sample not found in exact latest snapshot")
    scratch = pathlib.Path(tempfile.mkdtemp(prefix="restic-scratch-",dir=ROOT))
    restic_json(env,"restore",identifier,"--target",str(scratch),"--include",str(SAMPLE))
    restore = scratch/str(SAMPLE).lstrip("/")
    require(restore.resolve()==restore and restore.is_file() and stat.S_ISREG(restore.lstat().st_mode),
            "restore target not regular or escaped scratch")
    require(hashlib.sha256(restore.read_bytes()).hexdigest()==expected,"restored static sample checksum mismatch")
    return {"status":"sample-restored","snapshot":identifier,"snapshotAt":latest["time"],
            "checksumMatched":True,"scratch":str(scratch),"scope":"one public static package manifest only",
            "fullDatasetCoverage":"unverified","recoveryBadgeAuthorized":False}


def accept():
    script=pathlib.Path(__file__)
    require(os.geteuid()==0 and script.resolve()==script and script.parent==pathlib.Path("/run")
            and script.stat().st_uid==0 and not script.stat().st_mode&0o022,
            "run only checksum-verified root-owned temporary installer")
    prior=json.loads(trusted_file(COLLECTOR,private=True))
    require(prior["candidate"]==SHA and not prior["gatewayRestarted"] and not prior["timersEnabled"],"collector receipt mismatch")
    results=prior["results"]
    require(all(results[k]["status"]=="passed" for k in (
        "chernobog-observatory-docker.service","chernobog-observatory-trade-hall-backup.service",SOCKET)),
        "required collector or deny-all broker not passed")
    require(results["chernobog-observatory-storage-health.service"]["status"]=="unavailable",
            "unexpected SMART disposition; review receipt")
    report={"candidate":SHA,"smart":"unavailable; no broader privileges","gatewayRestarted":False,"otaPublished":False}
    for key,fn in (("managementFixture",broker_fixture),("backupProbe",backup_probe)):
        try:
            report[key]=fn()
        except (RuntimeError,OSError,ValueError,TypeError,KeyError,subprocess.SubprocessError) as error:
            report[key]={"status":"blocked","reason":str(error) if isinstance(error,RuntimeError) else "local execution or validation failed; inspect privately"}
            if key=="managementFixture":
                report["backupProbe"]={"status":"not-run","reason":"management fixture incomplete; stop for review"}
                break
    destination=pathlib.Path(tempfile.mkdtemp(prefix="final-evidence-",dir=ROOT))
    (destination/"report.json").write_text(json.dumps(report,indent=2)+"\n")
    os.chmod(destination/"report.json",0o600)
    redacted=json.loads(json.dumps(report))
    for key in ("snapshot","snapshotAt","scratch"):
        redacted["backupProbe"].pop(key,None)
    print(json.dumps(redacted,indent=2))
    print("Private evidence receipt:",destination)
    require(report["managementFixture"]["status"]=="passed","management acceptance blocked")
    print("Management fixture verified; full backup coverage and complete dataset recovery remain unverified.")


def self_test():
    require(literal_assignments('export RESTIC_REPOSITORY="/local/repo"\nRESTIC_PASSWORD_FILE=/root/file')==
            {"RESTIC_REPOSITORY":"/local/repo","RESTIC_PASSWORD_FILE":"/root/file"},"literal parser")
    require(not literal_assignments('RESTIC_REPOSITORY=$REPO\nRESTIC_PASSWORD_FILE=/a\nRESTIC_PASSWORD_FILE=/b'),"ambiguous parser")
    print("PASS: static self-test; live checks require Nitro")


if __name__=="__main__":
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode",choices=("accept","self-test"))
    args=parser.parse_args()
    try:
        (accept if args.mode=="accept" else self_test)()
    except (RuntimeError,OSError,ValueError,KeyError,TypeError,subprocess.SubprocessError) as error:
        print("BLOCKED:",error)
        raise SystemExit(1)

