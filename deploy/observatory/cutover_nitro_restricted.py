#!/usr/bin/env python3
"""Approved restricted Observatory 3.4.0 backend cutover with local rollback archive."""
import argparse
import hashlib
import json
import os
import pathlib
import re
import shlex
import shutil
import stat
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

SHA = "0dacf8362658ac6387803b5a2195233b2e7bb214"
ROOT = pathlib.Path("/var/lib/chernobog-observatory")
STATE = pathlib.Path("/var/lib/chernobog-observatory-state")
MANAGED = pathlib.Path("/srv/chernobog-observatory")
RUNTIME = ROOT / "runtime-acceptance-a03mms8i" / "report.json"
COLLECTOR = ROOT / "collector-acceptance-8z2vn7y0" / "report.json"
EVIDENCE = ROOT / "final-evidence-uk2w5bol" / "report.json"
NEW = pathlib.Path("/srv/chernobog-observatory-releases/observatory-0dacf8362658-765dab3e")
OLD = pathlib.Path("/srv/apps/chernobog/releases/unification-8a4898733a1001be690673dbcb8224b398babc36")
POLICY = pathlib.Path("/etc/chernobog-observatory/manageable-services.json")
GATEWAY = "chernobog.service"
DROPIN = pathlib.Path("/etc/systemd/system/chernobog.service.d/zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-observatory-3.4.conf")
TIMERS = ("chernobog-observatory-docker.timer", "chernobog-observatory-trade-hall-backup.timer")
COLLECTORS = ("chernobog-observatory-docker.service", "chernobog-observatory-trade-hall-backup.service")
UNAPPROVED = ("chernobog-observatory-storage-health.timer", "chernobog-observatory-management.socket")
DATA = (pathlib.Path("/var/lib/chernobog"), pathlib.Path("/srv/storage/chernobog"))
FLAGS = {
    "CHERNOBOG_OBSERVATORY_ENABLED":"1",
    "CHERNOBOG_OBSERVATORY_FILES_READ_ENABLED":"1",
    "CHERNOBOG_OBSERVATORY_FILES_WRITE_ENABLED":"1",
    "CHERNOBOG_OBSERVATORY_LARGE_UPLOAD_ENABLED":"1",
    "CHERNOBOG_OBSERVATORY_MANAGEMENT_ENABLED":"0",
    "CHERNOBOG_OBSERVATORY_JOURNAL_METADATA_ENABLED":"1",
    "CHERNOBOG_OBSERVATORY_HISTORY_DB":str(STATE/"history.sqlite"),
    "CHERNOBOG_OBSERVATORY_DOCKER_RECEIPT":str(ROOT/"docker-receipt.json"),
    "CHERNOBOG_OBSERVATORY_BACKUP_RECEIPT":str(ROOT/"backup-receipt.json"),
    "CHERNOBOG_OBSERVATORY_TRADE_HALL_BACKUP_RECEIPT":str(ROOT/"trade-hall-backup-live.json"),
    "CHERNOBOG_OBSERVATORY_STORAGE_HEALTH_RECEIPT":str(ROOT/"storage-health.json"),
}


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def cmd(*args, check=True):
    return subprocess.run(args, check=check, capture_output=True, text=True)


def ctl(*args, check=True):
    return cmd("systemctl", *args, check=check)


def property_value(unit, prop):
    return ctl("show", unit, "-p", prop, "--value").stdout.strip()


def sha256sum(path):
    digest=hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda:f.read(1024**2), b""):
            digest.update(chunk)
    return digest.hexdigest()


def trusted_file(path, private=False):
    i=path.lstat()
    require(stat.S_ISREG(i.st_mode) and i.st_uid==0 and i.st_nlink==1
            and not i.st_mode&(0o077 if private else 0o022), f"untrusted file: {path.name}")
    return path.read_bytes()


def safe_dir(path, owner=0, mode=None):
    i=path.lstat()
    require(stat.S_ISDIR(i.st_mode) and i.st_uid==owner and not i.st_mode&0o022,
            f"unsafe directory: {path}")
    if mode is not None:
        require(stat.S_IMODE(i.st_mode)==mode, f"directory mode differs: {path}")


def private_write(path,data):
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,"wb") as target:
        target.write(data)
        target.flush()
        os.fsync(target.fileno())


def process_env(pid):
    # Read privately to validate known paths/flags only; never print or save actual environment.
    values={}
    for pair in pathlib.Path(f"/proc/{pid}/environ").read_bytes().split(b"\0"):
        key,sep,value=pair.partition(b"=")
        if sep:
            values[key.decode(errors="strict")]=value.decode(errors="strict")
    return values


def health(port, invalid=False):
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    def request(route, auth=None):
        headers={} if auth is None else {"Authorization":"Bearer "+auth}
        try:
            with opener.open(urllib.request.Request(
                f"http://127.0.0.1:{port}/api/unification/v1/{route}",headers=headers),timeout=4) as response:
                return response.status
        except urllib.error.HTTPError as error:
            return error.code
    require(request("health")==200,"gateway health endpoint failed")
    require(request("diagnostics")==401,"missing credentials not rejected")
    if invalid:
        require(request("diagnostics","observatory-invalid-fixture-000000000000")==401,
                "invalid credentials not rejected")


def wait_health(port, expected_release):
    for _ in range(45):
        try:
            require(ctl("is-active","--quiet",GATEWAY,check=False).returncode==0,"gateway not running")
            pid=int(property_value(GATEWAY,"MainPID"))
            require(pathlib.Path(f"/proc/{pid}/cwd").resolve()==expected_release,"running release path differs")
            health(port,invalid=True)
            return pid
        except (RuntimeError,OSError,ValueError,urllib.error.URLError):
            time.sleep(1)
    raise RuntimeError("gateway health/authorization/readiness failed")


def exact_exec():
    raw=property_value(GATEWAY,"ExecStart")
    match=re.findall(r"argv\[\]=(.*?)\s+;",raw)
    require(len(match)==1,"unrecognized ExecStart shape")
    argv=shlex.split(match[0])
    require(len(argv)==7 and argv[0]=="/usr/bin/node"
            and argv[1]==str(OLD/"node_modules/next/dist/bin/next") and argv[2]=="start"
            and argv[3] in ("--hostname","-H") and argv[4] in ("0.0.0.0","127.0.0.1","::")
            and argv[5] in ("--port","-p") and argv[6] in ("3000","3192"),
            "existing gateway command differs from reviewed Next.js layout")
    return argv,int(argv[6])


def preflight():
    script=pathlib.Path(__file__)
    require(os.geteuid()==0 and script.resolve()==script and script.parent==pathlib.Path("/run")
            and script.stat().st_uid==0 and not script.stat().st_mode&0o022,
            "execute only verified root-owned temporary tool in /run")
    for p in (ROOT, NEW.parent, NEW, DROPIN.parent):
        safe_dir(p)
    safe_dir(MANAGED,999,0o700)
    safe_dir(STATE,999,0o700)
    require(not os.path.lexists(DROPIN),"new cutover drop-in already exists")
    require(all(p.name<DROPIN.name for p in DROPIN.parent.glob("*.conf")),"later-precedence service drop-in exists")
    for p in (RUNTIME,COLLECTOR,EVIDENCE):
        trusted_file(p,private=True)
    runtime=json.loads(RUNTIME.read_text())
    collector=json.loads(COLLECTOR.read_text())
    evidence=json.loads(EVIDENCE.read_text())
    require(all(x["candidate"]==SHA for x in (runtime,collector,evidence))
            and runtime["release"]==str(NEW) and runtime["error"] is None
            and len(runtime["passed"])==7 and runtime["transientServicesStopped"],
            "staged acceptance receipt differs")
    for name in (*COLLECTORS,"chernobog-observatory-management.socket"):
        require(collector["results"][name]["status"]=="passed",f"collector receipt failed: {name}")
    require(evidence["managementFixture"]["status"]=="passed"
            and evidence["managementFixture"]["denyAllRestored"],"broker fixture not accepted")
    require(json.loads(trusted_file(POLICY,private=True))=={"version":1,"systemd":{},"docker":{}},
            "management policy not deny-all")
    require((NEW/".next/BUILD_ID").is_file() and (NEW/"node_modules/next/dist/bin/next").is_file(),"sealed build missing")
    require(property_value(GATEWAY,"WorkingDirectory")==str(OLD),"active gateway differs from reviewed baseline")
    require(property_value(GATEWAY,"User")=="chernobog" and property_value(GATEWAY,"Group")=="chernobog"
            and property_value(GATEWAY,"NoNewPrivileges")=="yes"
            and property_value(GATEWAY,"ProtectHome")=="yes"
            and property_value(GATEWAY,"ProtectSystem")=="full","gateway protections differ")
    for name in (*TIMERS,*UNAPPROVED):
        require(ctl("is-active","--quiet",name,check=False).returncode!=0
                and ctl("is-enabled",name,check=False).stdout.strip() not in ("enabled","enabled-runtime","linked","linked-runtime"),
                f"unexpected active or enabled unit: {name}")
    argv,port=exact_exec()
    pid=int(property_value(GATEWAY,"MainPID"))
    require(pathlib.Path(f"/proc/{pid}/cwd").resolve()==OLD,"gateway process release differs")
    current=process_env(pid)
    require(current.get("CHERNOBOG_OBSERVATORY_ENABLED","0")!="1","Observatory already enabled")
    # Ensure configured known mutable data locations are covered by explicit rollback archive roots.
    keys=("CHERNOBOG_DATA_DIR","CHERNOBOG_VAULT_PATH","CHERNOBOG_UNIFICATION_COOKBOOK_FILE",
          "CHERNOBOG_UNIFICATION_REGISTRY_FILE","CHERNOBOG_PERSONA_TELEMETRY_FILE")
    require("CHERNOBOG_DATA_DIR" in current,"gateway data location not explicit")
    for key in keys:
        value=current.get(key)
        if value:
            path=pathlib.Path(value)
            require(path.is_absolute() and any(path.resolve().is_relative_to(root) for root in DATA),
                    f"known state location outside rollback roots: {key}")
    del current
    mount_targets=cmd("findmnt","-rn","-o","TARGET").stdout.splitlines()
    for root in DATA:
        require(root.is_dir() and root.resolve()==root,"rollback root missing or symlinked")
        require(not any(target.startswith(str(root)+"/") for target in mount_targets),"nested mount in rollback root")
    size=sum(int(cmd("du","-sk","--one-file-system",str(root)).stdout.split()[0]) for root in DATA)
    require(shutil.disk_usage("/root").free>size*1024*12//10+512*1024**2,"insufficient local rollback storage")
    health(port,invalid=True)
    return argv,port


def make_archive(receipt):
    archive=receipt/"gateway-state.tar"
    args=[str(root).lstrip("/") for root in DATA]
    # Gateway is stopped while the exact known state roots are archived and compared.
    subprocess.run(["tar","--one-file-system","--sparse","--acls","--xattrs","--numeric-owner","-C","/","-cf",str(archive),*args],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    os.chmod(archive,0o600)
    subprocess.run(["tar","--acls","--xattrs","--numeric-owner","-C","/","-df",str(archive)],check=True,
                   stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    digest=sha256sum(archive)
    private_write(receipt/"gateway-state.sha256",(digest+"  gateway-state.tar\n").encode())
    require(sha256sum(archive)==digest,"rollback archive checksum mismatch")
    print("PASS: stopped-gateway state archive compared and SHA-256 verified",flush=True)


def rollback(receipt, port, installed):
    for timer in TIMERS:
        ctl("disable","--now",timer,check=False)
    for service in COLLECTORS:
        ctl("stop",service,check=False)
    if os.path.lexists(DROPIN):
        require(trusted_file(DROPIN)==trusted_file(receipt/"gateway.conf",private=True),
                "cutover drop-in unexpectedly changed; manual rollback required")
        DROPIN.unlink()
        ctl("daemon-reload")
    ctl("restart",GATEWAY)
    wait_health(port,OLD)
    print("PASS: previous gateway restored; archive and state retained",flush=True)


def cutover():
    argv,port=preflight()
    receipt=pathlib.Path(tempfile.mkdtemp(prefix="observatory-cutover-",dir="/root"))
    # Capture original unit and properties only in root-private rollback evidence.
    private_write(receipt/"previous-unit.conf",subprocess.check_output(["systemctl","cat",GATEWAY]))
    old_rw=property_value(GATEWAY,"ReadWritePaths")
    old_ro=property_value(GATEWAY,"ReadOnlyPaths")
    cache=STATE/"production-next-cache"
    require(not os.path.lexists(cache),"production cache path already exists")
    cache.mkdir(mode=0o700)
    os.chown(cache,999,981)
    os.chmod(cache,0o700)
    argv[1]=str(NEW/"node_modules/next/dist/bin/next")
    lines=["[Service]",f"WorkingDirectory={NEW}","ExecStart=","ExecStart="+" ".join(argv),
           f"ReadWritePaths={MANAGED} {STATE} {NEW}/.next/cache",
           f"ReadOnlyPaths={NEW} /opt/chernobog-observatory {ROOT}",
           f"BindPaths={cache}:{NEW}/.next/cache"]
    lines += [f"Environment={key}={value}" for key,value in FLAGS.items()]
    config=("\n".join(lines)+"\n").encode()
    private_write(receipt/"gateway.conf",config)
    private_write(receipt/"metadata.json",(json.dumps({"candidate":SHA,"port":port,"previous":str(OLD),"new":str(NEW)},indent=2)+"\n").encode())
    installed=False
    stopped=False
    try:
        # Mark intent first so even an uncertain stop triggers restoration of the old gateway.
        stopped=True
        ctl("stop",GATEWAY)
        require(ctl("is-active","--quiet",GATEWAY,check=False).returncode!=0,"gateway did not stop")
        make_archive(receipt)
        fd,temp_name=tempfile.mkstemp(prefix=".observatory-cutover-",dir=DROPIN.parent)
        try:
            with os.fdopen(fd,"wb") as f:
                os.fchmod(f.fileno(),0o644)
                f.write(config)
                f.flush()
                os.fsync(f.fileno())
            os.link(temp_name,DROPIN,follow_symlinks=False)
            installed=True
        finally:
            os.unlink(temp_name)
        ctl("daemon-reload")
        require(property_value(GATEWAY,"WorkingDirectory")==str(NEW),"new drop-in not effective")
        require(set(old_rw.split()).issubset(property_value(GATEWAY,"ReadWritePaths").split())
                and set(old_ro.split()).issubset(property_value(GATEWAY,"ReadOnlyPaths").split()),
                "existing sandbox paths not preserved")
        require(property_value(GATEWAY,"NoNewPrivileges")=="yes" and property_value(GATEWAY,"ProtectHome")=="yes"
                and property_value(GATEWAY,"ProtectSystem")=="full" and property_value(GATEWAY,"User")=="chernobog",
                "existing sandbox protections changed")
        ctl("start",GATEWAY)
        pid=wait_health(port,NEW)
        effective=process_env(pid)
        require(all(effective.get(k)==v for k,v in FLAGS.items()),"restricted feature flags not effective")
        del effective
        for timer in TIMERS:
            ctl("enable","--now",timer)
            require(ctl("is-active","--quiet",timer,check=False).returncode==0,"read-only timer not active")
        for unit in UNAPPROVED:
            require(ctl("is-active","--quiet",unit,check=False).returncode!=0,"unapproved unit active")
        require(json.loads(trusted_file(POLICY,private=True))=={"version":1,"systemd":{},"docker":{}},
                "deny-all policy changed")
        private_write(receipt/"cutover-passed",b"restricted backend running; paired S26 check pending\n")
        print("PASS: restricted Observatory backend running; unauthorized requests rejected")
        print("PASS: Docker and Trade Hall read-only timers active; SMART and management disabled")
        print("Private rollback receipt:",receipt)
        print("Verify valid paired S26 diagnostics before Foundry production publication.")
    except BaseException:
        if stopped:
            try:
                rollback(receipt,port,installed)
            except Exception:
                print("CRITICAL: automatic rollback uncertain; do not retry. Private receipt:",receipt)
                raise
        print("BLOCKED: cutover not completed; private receipt:",receipt)
        raise


def explicit_rollback(receipt):
    script=pathlib.Path(__file__)
    require(script.resolve()==script and script.parent==pathlib.Path("/run")
            and script.stat().st_uid==0 and not script.stat().st_mode&0o022,"untrusted rollback tool")
    require(receipt.parent==pathlib.Path("/root") and receipt.name.startswith("observatory-cutover-"),
            "not a cutover receipt")
    safe_dir(receipt,0,0o700)
    metadata=json.loads(trusted_file(receipt/"metadata.json",private=True))
    require(metadata["candidate"]==SHA and metadata["previous"]==str(OLD)
            and metadata["new"]==str(NEW),"receipt mismatch")
    trusted_file(receipt/"cutover-passed",private=True)
    rollback(receipt,int(metadata["port"]),True)


def self_test():
    require(len(SHA)==40 and FLAGS["CHERNOBOG_OBSERVATORY_MANAGEMENT_ENABLED"]=="0"
            and FLAGS["CHERNOBOG_OBSERVATORY_FILES_WRITE_ENABLED"]=="1","restricted flags")
    require("observatory" in DROPIN.name and len(TIMERS)==2 and len(UNAPPROVED)==2,"scope check")
    print("PASS: static self-test; live cutover requires Nitro")


if __name__=="__main__":
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode",choices=("cutover","rollback","self-test"))
    parser.add_argument("receipt",nargs="?",type=pathlib.Path)
    args=parser.parse_args()
    try:
        if args.mode=="self-test":
            self_test()
        elif args.mode=="cutover":
            cutover()
        else:
            require(os.geteuid()==0 and args.receipt is not None,"root and exact rollback receipt required")
            explicit_rollback(args.receipt)
    except (RuntimeError,OSError,ValueError,KeyError,subprocess.SubprocessError) as error:
        print("BLOCKED:",error)
        raise SystemExit(1)

