"""Unprivileged Linux-only read authority. No writes or arbitrary root configuration."""
import ctypes
import base64
import hashlib
import errno
import json
import os
import platform
import re
import stat
import sys

ROOT = "/srv/storage/observatory"
MAX_ENTRIES = 400
MAX_SCAN = 2000
MAX_PREVIEW = 32 * 1024
MAX_DOWNLOAD = 256 * 1024
COMPONENT = re.compile(r"[A-Za-z0-9][A-Za-z0-9_. -]{0,127}")
SENSITIVE = re.compile(r"(?:^|[._ -])(?:credentials?|secrets?|tokens?|passwords?|keys?|keystore|signing|auth|private|database|backups?|state)(?:$|[._ -])", re.I)
SENSITIVE_EXT = re.compile(r"\.(?:pem|pfx|p12|jks|key|kdbx|sqlite[0-9]?|db|env|bak|backup)$", re.I)
TEXT_EXT = {".txt", ".md", ".csv", ".json", ".yaml", ".yml", ".ini", ".cfg"}
RESOLVE_NO_XDEV = 0x01
RESOLVE_NO_MAGICLINKS = 0x02
RESOLVE_NO_SYMLINKS = 0x04
RESOLVE_BENEATH = 0x08


class OpenHow(ctypes.Structure):
    _fields_ = [("flags", ctypes.c_uint64), ("mode", ctypes.c_uint64), ("resolve", ctypes.c_uint64)]


def valid_component(name):
    return (isinstance(name, str) and COMPONENT.fullmatch(name) is not None
            and not name.endswith((".", " ")) and not SENSITIVE.search(name)
            and not SENSITIVE_EXT.search(name))


def validate(action, parts):
    if action not in {"list", "metadata", "preview", "download"} or not isinstance(parts, list) or len(parts) > 32:
        raise ValueError("invalid operation")
    if any(not valid_component(part) for part in parts) or len("/".join(parts)) > 1024:
        raise ValueError("invalid path")
    if action in {"preview", "download"} and not parts:
        raise ValueError("file required")


def openat2(dirfd, relative, flags, no_xdev=True):
    if sys.platform != "linux" or platform.machine() not in ("x86_64", "aarch64"):
        raise OSError(errno.ENOSYS, "openat2 unavailable")
    # Linux x86_64 and aarch64 use syscall 437. No insecure compatibility fallback.
    libc = ctypes.CDLL(None, use_errno=True)
    libc.syscall.restype = ctypes.c_long
    resolve = RESOLVE_BENEATH | RESOLVE_NO_SYMLINKS | RESOLVE_NO_MAGICLINKS
    if no_xdev:
        resolve |= RESOLVE_NO_XDEV
    how = OpenHow(flags | os.O_CLOEXEC, 0, resolve)
    fd = libc.syscall(ctypes.c_long(437), ctypes.c_int(dirfd), ctypes.c_char_p(os.fsencode(relative)),
                      ctypes.byref(how), ctypes.c_size_t(ctypes.sizeof(how)))
    if fd < 0:
        code = ctypes.get_errno()
        raise OSError(code, os.strerror(code))
    return int(fd)


def safe_inode(info, directory=False):
    if info.st_uid != os.geteuid() or info.st_mode & 0o022:
        return False
    if directory:
        return stat.S_ISDIR(info.st_mode)
    return stat.S_ISREG(info.st_mode) and info.st_nlink == 1


def describe(info, name):
    if safe_inode(info, directory=True):
        return {"name": name, "kind": "directory", "sizeBytes": None, "modifiedMs": info.st_mtime_ns // 1_000_000}
    if safe_inode(info):
        return {"name": name, "kind": "file", "sizeBytes": info.st_size, "modifiedMs": info.st_mtime_ns // 1_000_000}
    return {"name": name, "kind": "restricted", "sizeBytes": None, "modifiedMs": None}


class ManagedReader:
    def __init__(self, root=ROOT):
        if sys.platform != "linux" or os.geteuid() == 0:
            raise PermissionError("dedicated non-root Linux identity required")
        if not os.path.isabs(root):
            raise ValueError("absolute approved root required")
        base = os.open("/", os.O_PATH | os.O_DIRECTORY | os.O_CLOEXEC)
        try:
            # Root itself may be a mount, but no symlink may occur along its path.
            self.root_fd = openat2(base, root.lstrip("/"), os.O_PATH | os.O_DIRECTORY, no_xdev=False)
        finally:
            os.close(base)
        info = os.fstat(self.root_fd)
        if not safe_inode(info, directory=True) or info.st_mode & 0o077:
            self.close()
            raise PermissionError("managed root must be private and owned by the service identity")

    def close(self):
        if getattr(self, "root_fd", None) is not None:
            os.close(self.root_fd)
            self.root_fd = None

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def _checked_open(self, parts, flags):
        # Validate each parent ownership and mode, then open the full relative path
        # with openat2 beneath the root in one kernel resolution. No symlinks/mount crossing.
        for depth in range(1, len(parts)):
            parent = openat2(self.root_fd, "/".join(parts[:depth]), os.O_PATH | os.O_DIRECTORY)
            try:
                if not safe_inode(os.fstat(parent), directory=True):
                    raise PermissionError("restricted parent")
            finally:
                os.close(parent)
        return openat2(self.root_fd, "/".join(parts) or ".", flags)

    def run(self, action, parts):
        validate(action, parts)
        if action == "list":
            fd = self._checked_open(parts, os.O_RDONLY | os.O_DIRECTORY)
            try:
                if not safe_inode(os.fstat(fd), directory=True):
                    raise PermissionError("restricted directory")
                entries = []
                scanned = 0
                truncated = False
                with os.scandir(fd) as directory:
                    for entry in directory:
                        scanned += 1
                        if scanned > MAX_SCAN or len(entries) >= MAX_ENTRIES:
                            truncated = True
                            break
                        if not valid_component(entry.name):
                            continue
                        try:
                            # Inspect using the same no-symlink/no-cross-mount kernel
                            # confinement as actual open, not a dereferenced path.
                            child = openat2(fd, entry.name, os.O_PATH)
                            try:
                                entries.append(describe(os.fstat(child), entry.name))
                            finally:
                                os.close(child)
                        except OSError:
                            entries.append({"name": entry.name, "kind": "restricted", "sizeBytes": None, "modifiedMs": None})
                entries.sort(key=lambda e: (e["kind"] != "directory", e["name"].casefold(), e["name"]))
                return {"components": parts, "entries": entries, "truncated": truncated}
            finally:
                os.close(fd)
        if action == "metadata":
            fd = self._checked_open(parts, os.O_PATH)
            try:
                result = describe(os.fstat(fd), parts[-1] if parts else "managed-storage")
                if result["kind"] == "restricted":
                    raise PermissionError("restricted inode")
                return result
            finally:
                os.close(fd)
        if action == "preview" and os.path.splitext(parts[-1])[1].lower() not in TEXT_EXT:
            raise ValueError("unsupported preview")
        limit = MAX_PREVIEW if action == "preview" else MAX_DOWNLOAD
        fd = self._checked_open(parts, os.O_RDONLY | os.O_NONBLOCK)
        try:
            info = os.fstat(fd)
            if not safe_inode(info) or info.st_size > limit:
                raise PermissionError("restricted or oversized file")
            data = bytearray()
            while len(data) <= limit:
                chunk = os.read(fd, min(8192, limit + 1 - len(data)))
                if not chunk:
                    break
                data.extend(chunk)
            if len(data) > limit:
                raise ValueError("oversized file")
            if action == "download":
                return {"name": parts[-1], "base64": base64.b64encode(data).decode("ascii"), "sizeBytes": len(data)}
            if b"\0" in data:
                raise ValueError("unsupported preview")
            return {"name": parts[-1], "text": data.decode("utf-8", errors="strict"), "sizeBytes": len(data),
                    "sha256": hashlib.sha256(data).hexdigest()}
        finally:
            os.close(fd)


def main():
    # Fixed root, action and components only; no external-program execution or write path.
    # A caller cannot provide a root override.
    try:
        action, *parts = sys.argv[1:]
        with ManagedReader() as reader:
            print(json.dumps({"ok": True, "data": reader.run(action, parts)}, ensure_ascii=True))
    except (OSError, ValueError, UnicodeError):
        print('{"ok":false}')


if __name__ == "__main__":
    main()

