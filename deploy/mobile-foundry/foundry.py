#!/usr/bin/env python3
"""Poll a locked GitHub issue for owner-authorized Nitro mobile releases."""

import argparse
import datetime as dt
import fcntl
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request

REPOSITORY = "AdamKenny098/chernobog-ai"
OWNER_ID = 122899668
MIN_VERSION_CODE = 14
MAX_VERSION_CODE = 2_147_483_647
MAX_APK = 200 * 1024 * 1024
MOBILE = Path("mobile/android-companion")
VERSION = r"[0-9]+[.][0-9]+[.][0-9]+(?:-[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)*)?"
RELEASE = re.compile(rf"/foundry (development|staging|production) ([0-9a-f]{{40}}) ({VERSION})")
WITHDRAW = re.compile(r"/foundry withdraw ([1-9][0-9]{0,19})")
SCRIPTS = Path(__file__).resolve().parent
API = f"https://api.github.com/repos/{REPOSITORY}"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


HTTP = urllib.request.build_opener(NoRedirect())


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as out:
        pending = Path(out.name)
        try:
            json.dump(data, out, indent=2)
            out.write("\n")
            out.flush()
            os.fsync(out.fileno())
            pending.replace(path)
            directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)
        finally:
            pending.unlink(missing_ok=True)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def request(url, github=False):
    headers = {"User-Agent": "chernobog-mobile-foundry", "Cache-Control": "no-cache"}
    if github:
        headers.update({"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"})
    response = HTTP.open(urllib.request.Request(url, headers=headers), timeout=30)
    if response.status != 200:
        response.close()
        raise ValueError(f"Unexpected HTTP status for {url}")
    return response


def github_json(url):
    with request(url, github=True) as response:
        payload = response.read(8 * 1024 * 1024 + 1)
        if len(payload) > 8 * 1024 * 1024:
            raise ValueError("GitHub response exceeds the request limit")
        return json.loads(payload), 'rel="next"' in response.headers.get("Link", "")


def parse_comment(comment, installed_at):
    if (comment.get("user") or {}).get("id") != OWNER_ID:
        return None
    if comment.get("author_association") != "OWNER" or comment.get("performed_via_github_app"):
        return None
    created = comment["created_at"]
    if created <= installed_at or created != comment["updated_at"]:
        return None
    body = comment.get("body", "").strip()
    match = RELEASE.fullmatch(body)
    if match and len(match[3]) <= 64:
        return {"mode": match[1], "commit": match[2], "name": match[3]}
    match = WITHDRAW.fullmatch(body)
    if match:
        return {"mode": "withdraw", "target": match[1]}
    return None


def run(*args, env=None, capture=False, cwd=None):
    result = subprocess.run(args, cwd=cwd, env=env, check=True, text=True, stdout=subprocess.PIPE if capture else None)
    if capture:
        return result.stdout.strip()


def release(directory):
    manifest = directory / "latest.json"
    if manifest.is_symlink() or not manifest.is_file() or manifest.stat().st_size > 16_384:
        raise ValueError("Invalid OTA manifest file")
    data = read_json(manifest)
    code, name, filename, checksum = (data[key] for key in ("versionCode", "versionName", "file", "sha256"))
    if (type(code) is not int or not 1 <= code <= MAX_VERSION_CODE
            or not isinstance(name, str) or not name.strip() or len(name.encode("utf-16-le")) > 128
            or any(ord(char) < 32 or 127 <= ord(char) <= 159 for char in name)
            or not re.fullmatch(r"[a-zA-Z0-9_-]{1,120}[.]apk", filename)
            or not re.fullmatch(r"[0-9a-f]{64}", checksum.lower())):
        raise ValueError("Manifest is incompatible with the mobile updater")
    apk = directory / filename
    if apk.is_symlink() or not apk.is_file() or not 0 < apk.stat().st_size <= MAX_APK or digest(apk) != checksum.lower():
        raise ValueError("OTA APK size or checksum is invalid")
    return data


def package(aapt, apk, env):
    badging = run(str(aapt), "dump", "badging", str(apk), capture=True, env=env)
    match = re.search(
        r"^package: name='ai[.]chernobog[.]companion' versionCode='([0-9]+)' versionName='([^']+)'",
        badging, re.MULTILINE,
    )
    if not match or not 1 <= int(match[1]) <= MAX_VERSION_CODE:
        raise ValueError(f"Invalid Chernobog package metadata in {apk.name}")
    return int(match[1]), match[2]


def verify_http(base, directory):
    data = release(directory)
    with request(f"{base}/latest.json") as response:
        if response.read(16_385) != (directory / "latest.json").read_bytes():
            raise ValueError("Served OTA manifest differs from the on-disk manifest")
    with request(f"{base}/{data['file']}") as response:
        checksum = hashlib.sha256()
        total = 0
        while chunk := response.read(64 * 1024):
            total += len(chunk)
            if total > MAX_APK:
                raise ValueError("Served APK exceeds the mobile download limit")
            checksum.update(chunk)
    if checksum.hexdigest() != data["sha256"].lower():
        raise ValueError("Served OTA APK checksum differs from the manifest")


def checkout(destination, branch, commit):
    run("git", "init", "--quiet", str(destination))
    git = ("git", "-C", str(destination))
    run(*git, "-c", "fetch.fsckObjects=true", "fetch", "--quiet", "--no-tags",
        f"https://github.com/{REPOSITORY}.git", f"refs/heads/{branch}:refs/remotes/origin/approved")
    run(*git, "merge-base", "--is-ancestor", commit, "refs/remotes/origin/approved")
    run(*git, "checkout", "--quiet", "--detach", commit)
    if run(*git, "rev-parse", "HEAD", capture=True) != commit or run(*git, "status", "--porcelain", capture=True):
        raise ValueError("Checkout does not match the clean approved commit")


class Foundry:
    def __init__(self, config, state):
        self.config = config
        self.state = state
        self.ota = Path(config["ota_dir"]).resolve(strict=True)
        self.base = config["ota_base"].rstrip("/")
        # Validate a deploy-time URL and keep production smoke checks on loopback or the private HTTPS endpoint.
        url = urllib.parse.urlsplit(self.base)
        if (url.username or url.password or url.query or url.fragment
                or not ((url.scheme == "http" and url.hostname in ("127.0.0.1", "::1"))
                        or (url.scheme == "https" and url.hostname and url.hostname.endswith(".ts.net")))):
            raise ValueError("OTA base must be loopback HTTP or private Tailscale HTTPS")
        if state == self.ota or self.ota in state.parents:
            raise ValueError("Foundry state must be outside the OTA web root")
        if type(config["issue"]) is not int or config["issue"] < 1:
            raise ValueError("A positive GitHub issue number is required")
        if type(config["version_floor"]) is not int or not 1 <= config["version_floor"] < MAX_VERSION_CODE:
            raise ValueError("Confirm the highest installed or previously assigned code")
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9/._-]*", config["source_branch"]):
            raise ValueError("Invalid approved source branch")
        run("git", "check-ref-format", f"refs/heads/{config['source_branch']}")
        self.env = dict(os.environ, JAVA_HOME=config["jdk"], ANDROID_HOME=config["sdk"],
                        ANDROID_SDK_ROOT=config["sdk"], ANDROID_BUILD_TOOLS=config["build_tools"])
        self.env["PATH"] = f"{config['jdk']}/bin:{self.env['PATH']}"
        self.tools = Path(config["sdk"]) / "build-tools" / config["build_tools"]
        for executable in ("aapt", "apksigner", "zipalign"):
            if not os.access(self.tools / executable, os.X_OK):
                raise ValueError(f"Missing Android build tool {executable}")
        if not os.access(Path(config["jdk"]) / "bin/javac", os.X_OK):
            raise ValueError("Configured JDK is missing javac")
        for variable in tuple(self.env):
            if variable.startswith(("CHERNOBOG_ANDROID_", "FOUNDRY_VERSION_")) or variable in (
                "RENAISSANCE_CANDIDATE_CODE", "FOUNDRY_OTA_VERIFY_BASE",
            ):
                self.env.pop(variable)
        self.jobs = self.state / "jobs"
        self.jobs.mkdir(mode=0o700, exist_ok=True)

    def allocate(self, live):
        counter = self.state / "version.json"
        last = read_json(counter)["allocated"] if counter.exists() else MIN_VERSION_CODE - 1
        inventory = [package(self.tools / "aapt", apk, self.env)[0] for apk in sorted(self.ota.glob("*.apk"))]
        code = max(last, MIN_VERSION_CODE - 1, self.config["version_floor"], live["versionCode"], *inventory) + 1
        if code > MAX_VERSION_CODE:
            raise ValueError("Android version code space exhausted")
        write_json(counter, {"allocated": code})
        return code

    def promote(self, mode, stage, channel, expected, base=None):
        env = self.env.copy()
        if base:
            env["FOUNDRY_OTA_VERIFY_BASE"] = base
        run("bash", str(SCRIPTS / "promote-nitro-ota.sh"), mode, str(stage), str(channel), expected, env=env)

    def rehearse(self, stage, live_hash, work):
        channel = work / "channel"
        channel.mkdir()
        live = release(self.ota)
        for file in ("latest.json", live["file"]):
            shutil.copyfile(self.ota / file, channel / file)
        self.promote("publish", stage, channel, live_hash)
        candidate_hash = digest(channel / "latest.json")
        if release(channel) != release(stage):
            raise ValueError("Isolated OTA publication differs from the signed candidate")
        self.promote("rollback", stage, channel, candidate_hash)
        if digest(channel / "latest.json") != live_hash or digest(self.ota / "latest.json") != live_hash:
            raise ValueError("Isolated OTA rehearsal did not preserve the live manifest")
        print("Isolated OTA publication and withdrawal verified", flush=True)

    def build(self, job, receipt):
        mode, commit, version = (receipt[key] for key in ("mode", "commit", "name"))
        with tempfile.TemporaryDirectory(prefix="work-", dir=self.state) as tmp:
            work = Path(tmp)
            repo = work / "source"
            checkout(repo, self.config["source_branch"], commit)
            android = repo / MOBILE
            if mode == "development":
                run("bash", "./gradlew", "--no-daemon", f"-PfoundryVersionName={version}",
                    f"-PfoundryVersionCode={MIN_VERSION_CODE}", "testDebugUnitTest", "lintRelease", "assembleDebug",
                    cwd=android, env=self.env)
                apk = android / "app/build/outputs/apk/debug/app-debug.apk"
                if package(self.tools / "aapt", apk, self.env) != (MIN_VERSION_CODE, version):
                    raise ValueError("Development APK did not use the requested Foundry version")
                shutil.copyfile(apk, job / "app-debug.apk")
                receipt["versionCode"] = MIN_VERSION_CODE
                return

            manifest = self.ota / "latest.json"
            live_hash = digest(manifest)
            live = release(self.ota)
            code = self.allocate(live)
            receipt["versionCode"] = code
            write_json(job / "receipt.json", receipt)
            print(f"Allocated Android {version}, code {code}, from {commit}", flush=True)

            signing = self.signing_environment()
            run("bash", str(SCRIPTS / "build-nitro-release.sh"), cwd=android, env=dict(
                self.env, **signing, EXPECTED_COMMIT=commit, PREVIOUS_OTA_MANIFEST=str(manifest),
                FOUNDRY_ANDROID_DIR=str(android),
                STAGE_PARENT=str(job), FOUNDRY_VERSION_NAME=version, FOUNDRY_VERSION_CODE=str(code),
            ))
            stage, = job.glob("release.*")
            candidate = release(stage)
            if (candidate["versionCode"], candidate["versionName"]) != (code, version):
                raise ValueError("Candidate manifest differs from the requested release")
            receipt.update(stage=stage.name, apk_sha256=candidate["sha256"], previous_sha256=live_hash)
            write_json(job / "receipt.json", receipt)
            self.rehearse(stage, live_hash, work)

            if mode == "production":
                verify_http(self.base, self.ota)
                self.promote("publish", stage, self.ota, live_hash, self.base)
                verify_http(self.base, self.ota)
                print("Published manifest and APK verified over HTTP", flush=True)

    def signing_environment(self):
        path = Path(self.config["signing_file"])
        if path.is_symlink() or not stat.S_ISREG(path.stat().st_mode) or path.stat().st_mode & 0o077:
            raise ValueError("Signing config must be a private regular file")
        data = read_json(path)
        keys = ("KEYSTORE", "KEY_ALIAS", "KS_PASS", "KEY_PASS")
        return {f"CHERNOBOG_ANDROID_{key}": data[key] for key in keys}

    def withdraw(self, receipt):
        previous_job = self.jobs / receipt["target"]
        target = read_json(previous_job / "receipt.json")
        if target["mode"] != "production" or not re.fullmatch(r"release[.][A-Za-z0-9]+", target.get("stage", "")):
            raise ValueError("Withdrawal requires a production job with a retained stage")
        stage = previous_job / target["stage"]
        # The promotion helper also rejects a target that is no longer the current manifest.
        self.promote("rollback", stage, self.ota, digest(stage / "latest.json"), self.base)
        verify_http(self.base, self.ota)
        print(f"Withdrew production request {receipt['target']}; already-upgraded devices need a forward recovery", flush=True)

    def process(self, comment_id, command):
        job = self.jobs / str(comment_id)
        if job.exists():
            return
        job.mkdir(mode=0o700)
        receipt_path = job / "receipt.json"
        receipt = {"request": comment_id, **command, "result": "started"}
        write_json(receipt_path, receipt)
        print(f"Starting request {comment_id}: {command['mode']}", flush=True)
        try:
            if command["mode"] == "withdraw":
                self.withdraw(receipt)
            else:
                self.build(job, receipt)
            receipt["result"] = "passed"
        except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
            receipt.update(result="failed", error=str(error))
            print(f"Request {comment_id} failed: {error}", file=sys.stderr, flush=True)
        finally:
            write_json(receipt_path, receipt)
        print(f"Request {comment_id}: {receipt['result']}", flush=True)

    def poll(self):
        started = self.state / "installed.json"
        if not started.exists():
            raise ValueError("Initialize Foundry before polling")
        cutoff = read_json(started)["after"]
        issue = f"{API}/issues/{self.config['issue']}"
        metadata, _ = github_json(issue)
        if metadata["locked"] is not True or "pull_request" in metadata:
            raise ValueError("GitHub trigger must be a locked issue")
        cursor_file = self.state / "cursor.json"
        last_seen = read_json(cursor_file)["updated"] if cursor_file.exists() else cutoff
        # Overlap by one second so comments with the same timestamp are never skipped.
        since = dt.datetime.fromisoformat(last_seen) - dt.timedelta(seconds=1)
        query = urllib.parse.urlencode({"since": since.strftime("%Y-%m-%dT%H:%M:%SZ"), "per_page": 100})
        page = 1
        newest = last_seen
        while True:
            comments, next_page = github_json(f"{issue}/comments?{query}&page={page}")
            for comment in comments:
                command = parse_comment(comment, cutoff)
                if command and type(comment["id"]) is int and comment["id"] > 0:
                    self.process(comment["id"], command)
                newest = max(newest, comment["updated_at"])
            if not next_page:
                if newest != last_seen:
                    write_json(cursor_file, {"updated": newest})
                return
            page += 1


def configure(path):
    if path.exists():
        print(f"Using existing configuration at {path}")
        return
    if not sys.stdin.isatty():
        raise ValueError("First-time configuration requires an interactive Nitro terminal")
    home = Path.home()

    def ask(label, default=None):
        hint = f" [{default}]" if default is not None else ""
        value = input(f"{label}{hint}: ").strip() or default
        if not value:
            raise ValueError(f"{label} is required")
        return value

    def absolute(value):
        return str(Path(value).expanduser().resolve(strict=True))

    signing = path.with_name("signing.json")
    config = {
        "issue": int(ask("Number of the locked GitHub release issue")),
        "source_branch": ask("Reviewed release source branch", "infrastructure/operation-foundry"),
        "version_floor": int(ask("Highest code ever installed on the S20 FE or assigned outside OTA")),
        "jdk": absolute(ask("JDK directory", home / "unification-dev/toolchain/jdk")),
        "sdk": absolute(ask("Android SDK directory", home / "unification-dev/toolchain/sdk")),
        "build_tools": ask("Android build-tools version", "36.0.0"),
        "ota_dir": absolute(ask("Live OTA updates directory", home / "chernobog-mobile-updates/updates")),
        "ota_base": ask("OTA URL to verify from Nitro", "http://127.0.0.1:18765/updates"),
        "signing_file": str(signing),
    }
    if not signing.exists():
        secrets = {
            "KEYSTORE": absolute(ask("Existing production keystore path")),
            "KEY_ALIAS": ask("Existing production key alias"),
            "KS_PASS": getpass.getpass("Keystore password: "),
            "KEY_PASS": getpass.getpass("Signing key password: "),
        }
        write_json(signing, secrets)
    write_json(path, config)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("configure", "initialize", "poll", "audit"))
    parser.add_argument("config", type=Path)
    parser.add_argument("state", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    if args.action == "configure":
        configure(args.config)
        return
    config_path = args.config.resolve(strict=True)
    state = args.state.resolve()
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (state / "foundry.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        foundry = Foundry(read_json(config_path), state)
        if args.action == "poll":
            foundry.poll()
            return
        live = release(foundry.ota)
        code, name = package(foundry.tools / "aapt", foundry.ota / live["file"], foundry.env)
        if (code, name) != (live["versionCode"], live["versionName"]):
            raise ValueError("Live APK metadata differs from its manifest")
        print(run(str(foundry.tools / "apksigner"), "verify", "--print-certs",
                  str(foundry.ota / live["file"]), capture=True, env=foundry.env))
        for apk in sorted(foundry.ota.glob("*.apk")):
            print(apk.name, *package(foundry.tools / "aapt", apk, foundry.env))
        print(f"Live OTA: {name}, code {code}; manifest SHA-256 {digest(foundry.ota / 'latest.json')}")
        verify_http(foundry.base, foundry.ota)
        signing = foundry.signing_environment()
        if not Path(signing["CHERNOBOG_ANDROID_KEYSTORE"]).is_file():
            raise ValueError("Production keystore is unavailable")
        if args.action == "initialize":
            trigger, _ = github_json(f"{API}/issues/{foundry.config['issue']}")
            if trigger["locked"] is not True or "pull_request" in trigger:
                raise ValueError("Lock the GitHub release issue before initializing")
            marker = state / "installed.json"
            if not marker.exists():
                now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                write_json(marker, {"after": now})
            print("Foundry initialized. Comment on GitHub after initialization to request the first job.")


if __name__ == "__main__":
    try:
        main()
    except (EOFError, OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        sys.exit(f"Foundry: {error}")
