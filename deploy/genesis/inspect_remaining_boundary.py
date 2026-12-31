#!/usr/bin/env python3
"""Bounded read-only source evidence. No source text, env, logs, DBs or secrets."""
import hashlib
import os
from pathlib import Path
import re
import stat
import subprocess

MAX_BYTES = 512 * 1024
MAX_FILES = 96
SOURCE = {".mjs", ".js", ".cjs", ".ts", ".tsx"}
NAME = re.compile(r"^[A-Za-z0-9._/-]{1,220}$")
SENSITIVE = re.compile(r"secret|credential|password|\.env|token|keyfile", re.I)
INTEREST = re.compile(r"auth|approval|permission|authority|policy|revoc|principal|session|lifecycle|task|agent|control|dispatch|role|security", re.I)
IMPORT = re.compile(r"""(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["'](\.{1,2}/[A-Za-z0-9._/-]+)["']""")
DENY = {"node_modules", ".git", ".next", "data", "state", "secrets", "credentials", "backups", "releases"}


def command(args):
    try:
        return subprocess.run(args, check=True, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, timeout=5).stdout[:2 * 1024 * 1024]
    except (OSError, subprocess.SubprocessError):
        return b""


def safe_name(name):
    parts = Path(name).parts
    return (NAME.fullmatch(name) and parts and not Path(name).is_absolute()
            and all(part not in DENY and not part.startswith(".") for part in parts)
            and not SENSITIVE.search(name) and Path(name).suffix in SOURCE)


def read_source(root, name):
    if not safe_name(name):
        return None
    current = root
    try:
        for part in Path(name).parts:
            current = current / part
            if current.is_symlink():
                return None
        if not current.resolve(strict=True).is_relative_to(root):
            return None
        fd = os.open(current, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
        with os.fdopen(fd, "rb") as stream:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_size > MAX_BYTES:
                return None
            raw = stream.read(MAX_BYTES + 1)
            return raw if len(raw) <= MAX_BYTES else None
    except (OSError, ValueError, RuntimeError):
        return None


def runtime_graph(root):
    pending = ["runtime/agent-host.mjs"]
    seen = set()
    result = []
    while pending and len(seen) < MAX_FILES:
        name = pending.pop(0)
        if name in seen:
            continue
        seen.add(name)
        raw = read_source(root, name)
        if raw is None:
            result.append((name, "unavailable"))
            continue
        result.append((name, hashlib.sha256(raw).hexdigest()))
        # Candidate graph, not a JS parser or proof of dynamic resolution.
        for specifier in IMPORT.findall(raw.decode("utf-8", errors="replace")):
            candidate = os.path.normpath(str(Path(name).parent / specifier)).replace(os.sep, "/")
            if candidate.startswith("runtime/") and safe_name(candidate) and candidate not in seen:
                if len(pending) < MAX_FILES:
                    pending.append(candidate)
    return sorted(result), bool(pending)


def overseer_candidates(root, tracked):
    names = []
    for raw in tracked.split(b"\0"):
        try:
            name = raw.decode("utf-8")
        except UnicodeError:
            continue
        if safe_name(name) and name.startswith(("app/api/", "lib/", "src/", "scripts/")) and INTEREST.search(name):
            names.append(name)
    # Prioritize actual source before scripts, not arbitrary source text.
    ranked = sorted(set(names), key=lambda x: (not x.startswith("app/api/"), x.startswith("scripts/"), x))
    result = []
    for name in ranked[:MAX_FILES]:
        raw = read_source(root, name)
        result.append((name, hashlib.sha256(raw).hexdigest() if raw is not None else "unavailable"))
    return result, len(ranked) > MAX_FILES


def service_root(unit):
    raw = command(["systemctl", "show", unit, "-p", "WorkingDirectory", "--value"]).decode("utf-8", errors="replace").strip()
    try:
        candidate = Path(raw)
        root = candidate.resolve(strict=True)
        if (not candidate.is_absolute() or candidate != root or not root.is_dir()
                or not any(root.is_relative_to(base) and root != base for base in (Path("/srv"), Path("/home"), Path("/opt")))):
            return None
        return root
    except (OSError, RuntimeError):
        return None


def main():
    for unit in ("chernobog-agent-host.service", "chernobog-overseer.service"):
        print("---", unit, "---")
        root = service_root(unit)
        if root is None:
            print("Source root unavailable or not canonical")
            continue
        revision = command(["git", "-C", str(root), "rev-parse", "HEAD"]).decode("ascii", errors="replace").strip()
        print("Git HEAD:", revision if re.fullmatch(r"[a-f0-9]{40,64}", revision) else "unverified checkout")
        if unit == "chernobog-agent-host.service":
            result, limited = runtime_graph(root)
        else:
            result, limited = overseer_candidates(root, command(["git", "-C", str(root), "ls-files", "-z", "--", "app/api", "lib", "src", "scripts"]))
        for name, fingerprint in result:
            print(f"{name} sha256={fingerprint}")
        if limited:
            print("Bounded inventory truncated; further review required")
        if not result:
            print("No candidate source found; no implementation inference")


if __name__ == "__main__":
    main()
