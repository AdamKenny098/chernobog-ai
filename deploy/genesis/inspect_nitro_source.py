#!/usr/bin/env python3
"""Read-only inventory of existing Genesis-related source entrypoints.

Never emits process arguments, environment, unit file contents, source text,
database contents, model data or credentials. No network or service mutations.
"""
import hashlib
import os
from pathlib import Path
import re
import subprocess

UNITS = ("chernobog-agent-host.service", "chernobog-overseer.service",
         "chernobog-phone.service")
SUFFIXES = {".py", ".js", ".mjs", ".cjs", ".ts", ".sh"}
SAFE_NAME = re.compile(r"^[A-Za-z0-9._/-]{1,220}$")
HEX = re.compile(r"^[0-9a-f]{40,64}$")
SOURCE_DIRS = ("scripts", "src", "app", "lib", "agent-host")
BLOCKED = {"node_modules", ".git", ".next", "data", "state", "secrets",
           "credentials", "releases", "backups", "__pycache__", "venv", ".venv"}
MAX_SOURCE_BYTES = 16 * 1024 * 1024


def run(args):
    try:
        return subprocess.run(args, check=True, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, text=True,
                              timeout=5).stdout.strip()
    except (OSError, ValueError, UnicodeError, subprocess.SubprocessError):
        return ""


def safe_relative(root, path):
    """Return a source-only path inside an explicitly approved root."""
    try:
        lexical = path.relative_to(root)
        if ".." in lexical.parts:
            return None
        resolved = path.resolve(strict=True)
        relative = resolved.relative_to(root)
        name = relative.as_posix()
        if (not resolved.is_file() or resolved.suffix.lower() not in SUFFIXES
                or not SAFE_NAME.fullmatch(name)
                or any(part.lower() in BLOCKED or part.startswith(".")
                       for part in relative.parts)
                or any(word in resolved.name.lower()
                       for word in ("secret", "credential", "password", "token", ".env"))):
            return None
        return name
    except (OSError, ValueError, RuntimeError):
        return None


def entrypoints(root, argv):
    names = set()
    for argument in argv:
        if not argument or argument.startswith("-") or "\0" in argument:
            continue
        try:
            path = Path(argument)
            if not path.is_absolute():
                path = root / path
            name = safe_relative(root, path)
            if name:
                names.add(name)
        except (OSError, ValueError):
            continue
    return sorted(names)


def source_candidates(root):
    """Bounded filename-only discovery, with no symlink directory traversal."""
    names = set()
    for start in [root] + [root / d for d in SOURCE_DIRS]:
        if not start.is_dir() or start.is_symlink():
            continue
        max_depth = 0 if start == root else 2
        for directory, dirs, files in os.walk(start, followlinks=False):
            depth = len(Path(directory).relative_to(start).parts)
            dirs[:] = sorted(d for d in dirs if depth < max_depth
                             and d.lower() not in BLOCKED and not d.startswith(".")
                             and not (Path(directory) / d).is_symlink())
            for file in sorted(files):
                name = safe_relative(root, Path(directory) / file)
                if name:
                    names.add(name)
                if len(names) >= 60:
                    return sorted(names)
    return sorted(names)


def sha256_source(root, name):
    path = root / name
    if safe_relative(root, path) != name:
        return "unavailable"
    try:
        if path.stat().st_size > MAX_SOURCE_BYTES:
            return "unavailable (size limit)"
        with path.open("rb") as stream:
            data = stream.read(MAX_SOURCE_BYTES + 1)
        if len(data) > MAX_SOURCE_BYTES:
            return "unavailable (size limit)"
        return hashlib.sha256(data).hexdigest()
    except OSError:
        return "unavailable"


def inspect_unit(unit):
    print(f"--- {unit} ---")
    raw_root = run(["systemctl", "show", unit, "-p", "WorkingDirectory", "--value"])
    pid = run(["systemctl", "show", unit, "-p", "MainPID", "--value"])
    if not raw_root or not raw_root.startswith("/") or not pid.isdecimal() or int(pid) <= 0:
        print("Source location or running process unavailable")
        return
    try:
        root = Path(raw_root).resolve(strict=True)
        if (not root.is_dir() or root in (Path("/"), Path("/home"), Path("/srv"), Path("/opt"))
                or not any(root.is_relative_to(base) for base in
                           (Path("/home"), Path("/srv"), Path("/opt")))):
            raise OSError("not a directory")
    except (OSError, RuntimeError):
        print("Working directory unavailable")
        return
    print("Working directory:", root)
    revision = run(["git", "-C", str(root), "rev-parse", "HEAD"])
    print("Git HEAD:", revision if HEX.fullmatch(revision) else "not a verified Git checkout")
    try:
        # Never output argv itself. Keep only source files inside this root.
        raw = Path("/proc") / pid / "cmdline"
        with raw.open("rb") as stream:
            payload = stream.read(65537)
        argv = ([os.fsdecode(arg) for arg in payload.split(b"\0")]
                if len(payload) <= 65536 else [])
    except OSError:
        argv = []
    files = entrypoints(root, argv)
    if unit == "chernobog-phone.service":
        relay = "scripts/phone-unification-relay.mjs"
        if safe_relative(root, root / relay) == relay:
            files = sorted(set(files + [relay]))
    print("Entrypoint source files (relative to working directory):")
    for file in files:
        print(f"  {file}  sha256={sha256_source(root, file)}")
    if not files:
        print("  No source argument resolved; no inference about implementation.")
    if unit != "chernobog-phone.service":
        print("Bounded source filename inventory:")
        for file in source_candidates(root):
            print("  " + file)
    if run(["systemctl", "show", unit, "-p", "MainPID", "--value"]) != pid:
        print("WARNING: process changed during observation; repeat later")


def main():
    for unit in UNITS:
        inspect_unit(unit)


if __name__ == "__main__":
    main()
