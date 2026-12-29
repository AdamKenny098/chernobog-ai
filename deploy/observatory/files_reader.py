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

ROOT = "/srv/chernobog-observatory"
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
    if action not in {"list", "metadata", "preview", "download", "scan", "chunk"} or not isinstance(parts, list) or len(parts) > 32:
        raise ValueError("invalid operation")
    if any(not valid_component(part) for part in parts) or len("/".join(parts)) > 1024:
        raise ValueError("invalid path")
    if action in {"preview", "download", "chunk"} and not parts:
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
            if root == ROOT:
                # The dedicated root is deliberately outside File Browser's /srv/storage.
                # Its parent must be controlled by root, not the gateway or another writer.
                parent = openat2(base, "srv", os.O_PATH | os.O_DIRECTORY, no_xdev=False)
                try:
                    info = os.fstat(parent)
                    if info.st_uid != 0 or info.st_mode & 0o022:
                        raise PermissionError("unsafe managed-root parent")
                finally:
                    os.close(parent)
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

    def scan(self, parts):
        # Bounded descriptor-relative walk. Excluded/unsafe entries never reveal names.
        entries, total, visited, partial = [], 0, 0, False
        def walk(fd, prefix):
            nonlocal total, visited, partial
            with os.scandir(fd) as directory:
                for entry in directory:
                    visited += 1
                    if visited > MAX_SCAN or len(entries) >= MAX_ENTRIES:
                        partial = True
                        return
                    path = prefix + [entry.name]
                    if not valid_component(entry.name) or len(path) > 32 or len("/".join(path)) > 1024:
                        partial = True
                        continue
                    try:
                        child = openat2(fd, entry.name, os.O_PATH)
                        try:
                            info = os.fstat(child)
                            result = describe(info, entry.name)
                        finally:
                            os.close(child)
                        if result["kind"] == "restricted":
                            partial = True
                            continue
                        if result["kind"] == "file":
                            total += info.st_size
                        entries.append({**result, "components": path})
                        if result["kind"] == "directory":
                            sub = openat2(fd, entry.name, os.O_RDONLY | os.O_DIRECTORY)
                            try:
                                current = os.fstat(sub)
                                if not safe_inode(current, directory=True) or (current.st_dev, current.st_ino) != (info.st_dev, info.st_ino):
                                    partial = True
                                else:
                                    walk(sub, path)
                            finally:
                                os.close(sub)
                    except OSError:
                        partial = True
                    if visited > MAX_SCAN or len(entries) >= MAX_ENTRIES:
                        partial = True
                        return
        fd = self._checked_open(parts, os.O_RDONLY | os.O_DIRECTORY)
        try:
            if not safe_inode(os.fstat(fd), directory=True):
                raise PermissionError("restricted directory")
            walk(fd, parts)
        finally:
            os.close(fd)
        return {"entries": entries, "logicalBytes": total, "truncated": partial,
                "note": "Logical bytes of visible regular files; restricted or truncated entries are omitted."}

    @staticmethod
    def revision(info):
        return hashlib.sha256(f"{info.st_dev}:{info.st_ino}:{info.st_size}:{info.st_mtime_ns}:{info.st_ctime_ns}".encode()).hexdigest()

    def run(self, action, parts, offset=0, revision=None):
        validate(action, parts)
        if action == "scan":
            return self.scan(parts)
        if action == "chunk":
            if type(offset) is not int or offset < 0 or offset > 2**40 or (revision != "-" and not re.fullmatch(r"[a-f0-9]{64}", revision or "")):
                raise ValueError("invalid chunk request")
            if revision == "-" and offset != 0:
                raise ValueError("initial offset required")
            fd = self._checked_open(parts, os.O_RDONLY | os.O_NONBLOCK)
            try:
                info = os.fstat(fd)
                version = self.revision(info)
                if not safe_inode(info) or info.st_size > 2**40 or offset > info.st_size or (revision != "-" and revision != version):
                    raise PermissionError("file changed or restricted")
                data = os.pread(fd, MAX_DOWNLOAD, offset)
                if self.revision(os.fstat(fd)) != version:
                    raise PermissionError("file changed")
                return {"name": parts[-1], "offset": offset, "revision": version, "totalBytes": info.st_size,
                        "base64": base64.b64encode(data).decode("ascii"), "sizeBytes": len(data), "eof": offset + len(data) == info.st_size}
            finally:
                os.close(fd)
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
            if action == "chunk":
                offset, revision, *parts = parts
                result = reader.run(action, parts, int(offset), revision)
            else:
                result = reader.run(action, parts)
            print(json.dumps({"ok": True, "data": result}, ensure_ascii=True))
    except (OSError, ValueError, UnicodeError):
        print('{"ok":false}')


if __name__ == "__main__":
    main()
