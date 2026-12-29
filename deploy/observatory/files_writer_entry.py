"""Fixed, non-root gateway entrypoint. Deployment remains separately gated."""
import json
import os
import stat
import sys

BASE = "/opt/chernobog-observatory"
STATE = "/var/lib/chernobog-observatory-state"


def main():
    if sys.platform != "linux" or os.geteuid() == 0:
        raise PermissionError("non-root Linux identity required")
    for path in ("/opt", BASE, "/var", "/var/lib"):
        info = os.lstat(path)
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise PermissionError("unsafe parent")
    for name in ("files_writer_entry.py", "files_reader.py", "files_writer.py"):
        info = os.lstat(os.path.join(BASE, name))
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o022:
            raise PermissionError("unsafe helper")
    # -I removes ambient import paths; add only verified literal installation directory.
    sys.path.insert(0, BASE)
    sys.dont_write_bytecode = True
    from files_reader import ManagedReader
    from files_writer import ManagedWriter
    if len(sys.argv) != 2 or sys.argv[1] not in {"probe", "recycle", "mutate"}:
        raise ValueError("invalid operation")
    operation = sys.argv[1]
    with ManagedReader() as reader, ManagedWriter(reader, STATE) as writer:
        if operation == "probe":
            for directory in (reader.root_fd, writer.audit_fd):
                if not os.access(".", os.W_OK | os.X_OK, dir_fd=directory, effective_ids=True):
                    raise PermissionError("write permission unavailable")
            result = {"status": "ready"}
        elif operation == "recycle":
            result = writer.list_recycle()
        else:
            data = sys.stdin.buffer.read(384 * 1024 + 1)
            if len(data) > 384 * 1024:
                raise ValueError("body too large")
            result = writer.mutate(json.loads(data))
        print(json.dumps({"ok": True, "data": result}, ensure_ascii=True))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError):
        print('{"ok":false}')
