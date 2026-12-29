#!/usr/bin/env python3
"""Nitro Observatory 3.4.0 backend preparation. No service activation or OTA."""
import argparse
import hashlib
import json
import os
import pathlib
if os.name == "posix":
    import pwd
import stat
import subprocess
import tempfile

CANDIDATE = "0dacf8362658ac6387803b5a2195233b2e7bb214"
REPO = pathlib.Path("/home/omen/observatory-audit.Ilwl9N/source")
BLOBS = {
    "backup_evidence.py": "7290d03c63b79ddcc9e691e9e9340eba66f186b7",
    "chernobog-observatory-docker.service": "be7a852924bd5b4fcec80bbc0c9a819ae9a5f7b5",
    "chernobog-observatory-docker.timer": "29f6e0dfc1f3fa1c5d2cc39fded88afdb293f83f",
    "chernobog-observatory-management.socket": "8ac2eb0e185cb2dffc25362a1b8348bd637ab031",
    "chernobog-observatory-management@.service": "8702a2b85108884294bb1cec106c967b96e93a36",
    "chernobog-observatory-storage-health.service": "8e480582a0c185f16db93250648f076965691da1",
    "chernobog-observatory-storage-health.timer": "c23e2e903f40a47bb1cf381a45908a32dc314699",
    "chernobog-observatory-trade-hall-backup.service": "32ec14a54fdaab4554cc44682da467c5da0fdf95",
    "chernobog-observatory-trade-hall-backup.timer": "3d3e224f7459193e0b9a6da1306807b54567a777",
    "docker_inventory.py": "fcce7ded9ee6c775cd00f71fa37d612d06147090",
    "files_reader.py": "ac30d438a9539611abd40817dddaa391e565b9fc",
    "files_writer.py": "bf0817c200e1eb9668a36bdc08526db429edee6f",
    "files_writer_entry.py": "10c129df69a83c01ef74f471de055afab67aae88",
    "gateway-observatory.conf.example": "a4434f9db7b3e79b8c99e41948c55bb946c44de4",
    "manageable-services.example.json": "59bb05e19f910d9341596d650e77f92357a3e8df",
    "management_broker.py": "10dcf6f8b0ae085140e46f2850a6c482b54de0e8",
    "storage-health-nitro.conf.example": "10284fef3ea9b1b786efbe61ab0da7e1e9604b95",
    "storage_health.py": "7524b5f81d9e9d569cfe231fd58d1e62fa08b8ec",
    "trade_hall_backup.py": "b0eadb625f41f59023898a1cb8e3328bc64c7b6a",
}
HELPERS = tuple(n for n in BLOBS if n.endswith(".py"))
UNITS = tuple(n for n in BLOBS if n.startswith("chernobog-observatory-"))
EXAMPLES = ("gateway-observatory.conf.example", "storage-health-nitro.conf.example")
ROOTS = {
    "/srv/chernobog-observatory": (999, 981, 0o700),
    "/var/lib/chernobog-observatory-state": (999, 981, 0o700),
    "/opt/chernobog-observatory": (0, 0, 0o755),
    "/var/lib/chernobog-observatory": (0, 0, 0o755),
    "/etc/chernobog-observatory": (0, 0, 0o755),
    "/var/lib/chernobog-observatory-management": (0, 0, 0o700),
}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def command(*args, **kwargs):
    return subprocess.check_output(args, **kwargs)


def git(*args):
    prefix = ("runuser", "-u", "omen", "--") if os.geteuid() == 0 else ()
    return command(*prefix, "git", "-C", str(REPO), *args)


def verify_checkout():
    require(REPO.resolve() == REPO, "audit checkout has unexpected symlink")
    require(git("rev-parse", "HEAD").decode().strip() == CANDIDATE, "candidate SHA mismatch")
    require(not git("status", "--porcelain", "--untracked-files=no").strip(), "tracked source dirty")
    origin = git("remote", "get-url", "origin").decode().strip()
    require(origin in (
        "https://github.com/AdamKenny098/chernobog-ai",
        "https://github.com/AdamKenny098/chernobog-ai.git",
        "git@github.com:AdamKenny098/chernobog-ai.git",
    ), "unexpected checkout origin")


def blob_digest(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()


def reviewed_sources():
    sources = {}
    for name, expected in BLOBS.items():
        data = git("cat-file", "blob", f"{CANDIDATE}:deploy/observatory/{name}")
        require(blob_digest(data) == expected, f"source blob mismatch: {name}")
        sources[name] = data
    require(json.loads(sources["manageable-services.example.json"]) ==
            {"version": 1, "systemd": {}, "docker": {}}, "nonempty management policy")
    return sources


def verify_directory(path, uid, gid, mode):
    info = path.lstat()
    require(stat.S_ISDIR(info.st_mode) and info.st_uid == uid and info.st_gid == gid
            and stat.S_IMODE(info.st_mode) == mode, f"unsafe directory: {path}")
    require(not any(a.startswith("system.posix_acl") for a in
                    os.listxattr(path, follow_symlinks=False)), f"ACL requires review: {path}")


def verify_parent(path):
    for parent in path.parents:
        info = parent.lstat()
        require(stat.S_ISDIR(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022,
                f"unsafe ancestor: {parent}")
        require(not any(a.startswith("system.posix_acl") for a in
                        os.listxattr(parent, follow_symlinks=False)), f"ACL requires review: {parent}")


def preflight_roots():
    for path, (uid, gid, mode) in ROOTS.items():
        target = pathlib.Path(path)
        verify_parent(target)
        if os.path.lexists(target):
            verify_directory(target, uid, gid, mode)
    for container in command("docker", "ps", "-aq", text=True).split():
        mounts = json.loads(command("docker", "inspect", "--format", "{{json .Mounts}}", container, text=True))
        for mount in mounts or []:
            source = mount.get("Source")
            if not source or not source.startswith("/"):
                continue
            source = os.path.realpath(source)
            for path in ROOTS:
                require(os.path.commonpath([source, path]) not in (source, path),
                        f"configured container mount overlaps {path}")


def ensure_directory(path, uid, gid, mode):
    if not os.path.lexists(path):
        path.mkdir(mode=0o700)
        os.chown(path, uid, gid)
        os.chmod(path, mode)
    verify_directory(path, uid, gid, mode)


def file_matches(path, data, mode, owner):
    info = path.lstat()
    return (stat.S_ISREG(info.st_mode) and info.st_nlink == 1
            and info.st_uid == owner[0] and info.st_gid == owner[1]
            and stat.S_IMODE(info.st_mode) == mode
            and not any(a.startswith("system.posix_acl") for a in os.listxattr(path, follow_symlinks=False))
            and path.read_bytes() == data)


def install_file(path, data, mode, owner=(0, 0)):
    if os.path.lexists(path):
        require(file_matches(path, data, mode, owner), f"existing file differs; not overwritten: {path}")
        return "unchanged"
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
    with os.fdopen(fd, "wb") as file:
        os.fchown(file.fileno(), *owner)
        os.fchmod(file.fileno(), mode)
        file.write(data)
        file.flush()
        os.fsync(file.fileno())
    require(file_matches(path, data, mode, owner), f"post-write verification failed: {path}")
    return "installed"


def build_candidate():
    require(os.geteuid() != 0 and pwd.getpwuid(os.geteuid()).pw_name == "omen",
            "build must run as non-root Nitro owner")
    verify_checkout()
    reviewed_sources()
    require((REPO / "node_modules/next/dist/bin/next").is_file(), "locked build dependencies missing")
    for name in (".env", ".env.local", ".env.production", ".env.production.local"):
        require(not os.path.lexists(REPO / name), f"unexpected environment file in isolated checkout: {name}")
    os.umask(0o077)
    env = {"HOME": str(pathlib.Path.home()), "PATH": os.environ["PATH"], "USER": "omen",
           "NEXT_TELEMETRY_DISABLED": "1", "PYTHONDONTWRITEBYTECODE": "1"}
    print("Candidate pinned; building backend only in isolated audit checkout.", flush=True)
    subprocess.run(["npm", "run", "build"], cwd=REPO, env=env, check=True)
    require((REPO / ".next/BUILD_ID").is_file(), "backend build artifact missing")
    verify_checkout()
    print("PASS: isolated backend build; no live service changed")


def probe_namespace():
    pid = command("systemctl", "show", "chernobog.service", "-p", "MainPID", "--value", text=True).strip()
    require(pid.isdecimal() and int(pid) > 0, "gateway has no running MainPID")
    values = dict(line.split(":", 1) for line in pathlib.Path(f"/proc/{pid}/status").read_text().splitlines() if ":" in line)
    require(values["Uid"].split()[1] == "999" and values["Gid"].split()[1] == "981", "gateway identity changed")
    groups = values["Groups"].split()
    group_args = ["--groups", ",".join(groups)] if groups else ["--clear-groups"]
    prefix = ["nsenter", "--target", pid, "--mount", "--", "/usr/bin/setpriv",
              "--reuid", "999", "--regid", "981", *group_args, "--no-new-privs"]
    require(command(*prefix, "/usr/bin/id", "-u", text=True).strip() == "999", "namespace probe identity failed")
    results = {}
    for path in ("/srv/chernobog-observatory", "/var/lib/chernobog-observatory-state"):
        results[path] = {}
        for mode in ("r", "x", "w"):
            status = subprocess.run([*prefix, "/usr/bin/test", f"-{mode}", path],
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode
            results[path][mode] = "yes" if status == 0 else "no-or-probe-failed"
    return results


def stage_sources():
    require(os.geteuid() == 0, "root required for reviewed source staging")
    script = pathlib.Path(__file__)
    require(script.resolve() == script and script.parent == pathlib.Path("/run")
            and script.stat().st_uid == 0 and not script.stat().st_mode & 0o022,
            "execute only verified root-owned temporary installer in /run")
    require(pwd.getpwnam("chernobog").pw_uid == 999
            and pwd.getpwnam("chernobog").pw_gid == 981, "gateway identity mismatch")
    verify_checkout()
    require((REPO / ".next/BUILD_ID").is_file(), "run isolated backend build first")
    source = reviewed_sources()
    preflight_roots()
    destination = pathlib.Path("/opt/chernobog-observatory")
    policy = pathlib.Path("/etc/chernobog-observatory/manageable-services.json")
    # Validate all existing files before creating anything; never overwrite a mismatch.
    for name, path, mode in [(n, destination / n, 0o644) for n in HELPERS] + [
            ("manageable-services.example.json", policy, 0o600)]:
        if os.path.lexists(path):
            require(file_matches(path, source[name], mode, (0, 0)), f"existing file differs: {path}")
    for path, (uid, gid, mode) in ROOTS.items():
        ensure_directory(pathlib.Path(path), uid, gid, mode)

    receipt = pathlib.Path(tempfile.mkdtemp(prefix="backend-preparation-", dir="/var/lib/chernobog-observatory"))
    units = receipt / "units"
    units.mkdir(mode=0o700)
    artifacts = {}
    for name in HELPERS:
        path = destination / name
        artifacts[name] = {"status": install_file(path, source[name], 0o644),
                           "sha256": hashlib.sha256(source[name]).hexdigest()}
    artifacts["deny-all-policy"] = {"status": install_file(policy, source["manageable-services.example.json"], 0o600)}
    for name in UNITS:
        install_file(units / name, source[name], 0o600)
    for name in EXAMPLES:
        install_file(receipt / name, source[name], 0o600)
    # No unit files are installed in /etc/systemd/system and no active unit is changed.
    verification = subprocess.run(["systemd-analyze", "verify", *map(str, sorted(units.iterdir()))],
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT, check=False)
    install_file(receipt / "unit-verification.log", verification.stdout, 0o600)
    fields = ("User", "Group", "ActiveState", "WorkingDirectory", "ProtectHome", "ProtectSystem",
              "NoNewPrivileges", "ReadWritePaths", "ReadOnlyPaths")
    show = command("systemctl", "show", "chernobog.service", *[f"--property={f}" for f in fields], text=True)
    current = pathlib.Path("/srv/apps/chernobog/current")
    report = {
        "candidate": CANDIDATE, "artifacts": artifacts, "unitValidationExit": verification.returncode,
        "gateway": dict(line.split("=", 1) for line in show.splitlines() if "=" in line),
        "namespaceProbeExistingGateway": probe_namespace(),
        "currentReleaseIsSymlink": current.is_symlink(),
        "currentReleaseResolved": str(current.resolve()),
        "backendBuild": "staged in isolated audit checkout",
        "activation": "blocked: runtime acceptance, backup/recovery, owner-approved cutover",
        "servicesStarted": False, "gatewayRestarted": False, "otaPublished": False,
    }
    install_file(receipt / "report.json", (json.dumps(report, indent=2) + "\n").encode(), 0o600)
    print(json.dumps(report, indent=2))
    print("Private preparation receipt:", receipt)
    if verification.returncode:
        raise RuntimeError("unit verification failed; see private receipt, no activation")
    print("PASS: helpers installed, deny-all policy prepared, units staged; no service activation")


def self_test():
    require(blob_digest(b"test\n") == "9daeafb9864cf43055ae93beb0afd6c7d144bfa4", "blob hashing")
    require(len(HELPERS) == 8 and len(UNITS) == 8 and len(BLOBS) == 19, "pinned source set")
    require(all(len(value) == 40 and all(c in "0123456789abcdef" for c in value) for value in BLOBS.values()), "invalid Git blob pin")
    if os.name == "posix":
        with tempfile.TemporaryDirectory() as temporary:
            root = pathlib.Path(temporary)
            path = root / "fixture"
            owner = (os.getuid(), os.getgid())
            require(install_file(path, b"x", 0o600, owner) == "installed", "create")
            require(install_file(path, b"x", 0o600, owner) == "unchanged", "idempotence")
            try:
                install_file(path, b"y", 0o600, owner)
            except RuntimeError:
                pass
            else:
                raise RuntimeError("overwrite accepted")
            require(path.read_bytes() == b"x", "conflict modified bytes")
            link = root / "link"
            link.symlink_to(path)
            try:
                install_file(link, b"x", 0o600, owner)
            except RuntimeError:
                pass
            else:
                raise RuntimeError("symlink accepted")
    print("PASS: self-test")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("build", "stage", "self-test"))
    args = parser.parse_args()
    try:
        {"build": build_candidate, "stage": stage_sources, "self-test": self_test}[args.mode]()
    except (RuntimeError, OSError, subprocess.SubprocessError) as error:
        # Never retry automatically or dump environment/credential values.
        print("BLOCKED:", error)
        raise SystemExit(1)

