"""Staged, unconnected write authority for a private managed Linux root.

The gateway does not invoke this module. Activation requires real Linux confinement,
exclusive-writer, audit and recovery verification.
"""
import base64
import ctypes
import hashlib
import json
import os
import re
import stat
import time
import uuid
import zipfile

from files_reader import ManagedReader, TEXT_EXT, openat2, safe_inode, valid_component

MAX_CONTENT = 256 * 1024
MAX_TREE = 2000
MAX_ARCHIVE_INPUT = 16 * 1024 * 1024
MAX_AUDIT = 8 * 1024 * 1024
MAX_UPLOAD = 1024**3
UPLOADS = ".observatory-uploads"
TRASH = ".observatory-trash"
ID = re.compile(r"[a-f0-9]{32}")
ACTOR = re.compile(r"[A-Za-z0-9_-]{1,128}")
SHA = re.compile(r"[a-f0-9]{64}")


def logical_parts(parts):
    if not isinstance(parts, list) or not 1 <= len(parts) <= 32 or not all(valid_component(part) for part in parts) or len("/".join(parts)) > 1024:
        raise ValueError("invalid logical path")
    return list(parts)


def validate_mutation(request):
    if not isinstance(request, dict) or not isinstance(request.get("actor"), str) or not ACTOR.fullmatch(request["actor"]):
        raise ValueError("invalid actor")
    action = request.get("action")
    fields = {
        "mkdir": {"parts"}, "create": {"parts", "content"}, "upload": {"parts", "content"},
        "edit": {"parts", "content", "expectedSha256"}, "rename": {"parts", "destination"},
        "move": {"parts", "destination"}, "compress": {"parts", "destination"}, "trash": {"parts"}, "restore": {"trashId"},
        "purge": {"trashId", "confirm"},
        "upload-begin": {"parts", "uploadId", "totalBytes", "sha256"},
        "upload-chunk": {"uploadId", "offset", "content"},
        "upload-status": {"uploadId"}, "upload-finish": {"uploadId"}, "upload-cancel": {"uploadId"},
    }
    if not isinstance(action, str) or action not in fields or set(request) != fields[action] | {"action", "actor"}:
        raise ValueError("invalid mutation request")
    result = dict(request)
    if "parts" in request:
        result["parts"] = logical_parts(request["parts"])
    if "destination" in request:
        result["destination"] = logical_parts(request["destination"])
        if result["destination"][:len(result["parts"])] == result["parts"]:
            raise ValueError("destination inside source")
        if action == "rename" and result["destination"][:-1] != result["parts"][:-1]:
            raise ValueError("rename cannot change parent")
        if action == "compress" and not result["destination"][-1].lower().endswith(".zip"):
            raise ValueError("compression requires a ZIP destination")
    if "content" in request:
        content = request["content"]
        if not isinstance(content, str) or len(content) > 349528:
            raise ValueError("content too large")
        try:
            decoded = base64.b64decode(content, validate=True)
        except (ValueError, TypeError) as error:
            raise ValueError("invalid content") from error
        if len(decoded) > MAX_CONTENT:
            raise ValueError("content too large")
        if action in {"create", "edit"}:
            if os.path.splitext(result["parts"][-1])[1].lower() not in TEXT_EXT or b"\0" in decoded:
                raise ValueError("unsupported text type")
            decoded.decode("utf-8", errors="strict")
        result["content"] = decoded
    if action == "edit" and (not isinstance(request["expectedSha256"], str) or not SHA.fullmatch(request["expectedSha256"])):
        raise ValueError("edit requires expected SHA256")
    if "trashId" in request and (not isinstance(request["trashId"], str) or not ID.fullmatch(request["trashId"])):
        raise ValueError("invalid trash identity")
    if action == "purge" and request["confirm"] != request["trashId"]:
        raise ValueError("explicit matching purge confirmation required")
    if action == "trash":
        # Generate the recoverable identity before audit, so an interrupted mutation
        # can be reconciled against the requested record.
        result["trashId"] = uuid.uuid4().hex
    if action.startswith("upload-"):
        if not isinstance(request.get("uploadId"), str) or not ID.fullmatch(request["uploadId"]):
            raise ValueError("invalid upload identity")
        if action == "upload-begin" and (type(request["totalBytes"]) is not int or not 0 <= request["totalBytes"] <= MAX_UPLOAD or
                not isinstance(request["sha256"], str) or not SHA.fullmatch(request["sha256"])):
            raise ValueError("invalid transfer size or digest")
        if action == "upload-chunk" and (type(request["offset"]) is not int or not 0 <= request["offset"] < MAX_UPLOAD or not result["content"]):
            raise ValueError("invalid chunk")
    return result


def rename_noreplace(source_fd, source, target_fd, target):
    libc = ctypes.CDLL(None, use_errno=True)
    renameat2 = libc.renameat2  # No unsafe overwrite fallback if unavailable.
    renameat2.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
    renameat2.restype = ctypes.c_int
    if renameat2(source_fd, os.fsencode(source), target_fd, os.fsencode(target), 1) != 0:
        code = ctypes.get_errno()
        raise OSError(code, os.strerror(code))


def write_all(fd, content):
    view = memoryview(content)
    while view:
        length = os.write(fd, view)
        if length <= 0:
            raise OSError("incomplete write")
        view = view[length:]


def private_file(parent, name, flags, mode=0o600):
    fd = os.open(name, flags | os.O_NOFOLLOW | os.O_CLOEXEC | os.O_NONBLOCK, mode, dir_fd=parent)
    info = os.fstat(fd)
    if not safe_inode(info) or info.st_mode & 0o077:
        os.close(fd)
        raise PermissionError("restricted private file")
    return fd


class ManagedWriter:
    def __init__(self, reader, audit_directory):
        self.reader = reader
        if not isinstance(reader, ManagedReader) or reader.root_fd is None or not os.path.isabs(audit_directory):
            raise ValueError("verified reader and audit directory required")
        base = os.open("/", os.O_PATH | os.O_DIRECTORY | os.O_CLOEXEC)
        try:
            self.audit_fd = openat2(base, audit_directory.lstrip("/"), os.O_RDONLY | os.O_DIRECTORY, no_xdev=False)
        finally:
            os.close(base)
        info = os.fstat(self.audit_fd)
        if not safe_inode(info, directory=True) or info.st_mode & 0o077:
            self.close()
            raise PermissionError("private audit directory required")

    def close(self):
        if getattr(self, "audit_fd", None) is not None:
            os.close(self.audit_fd)
            self.audit_fd = None

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def parent(self, parts):
        fd = self.reader._checked_open(parts[:-1], os.O_RDONLY | os.O_DIRECTORY)
        if not safe_inode(os.fstat(fd), directory=True):
            os.close(fd)
            raise PermissionError("restricted parent")
        return fd

    def validate_inode_tree(self, parent, name, depth=0, count=None):
        if count is None:
            count = [0]
        count[0] += 1
        if count[0] > MAX_TREE or depth > 32:
            raise ValueError("directory operation exceeds inspected tree limit")
        fd = openat2(parent, name, os.O_PATH)
        try:
            info = os.fstat(fd)
            if safe_inode(info):
                return False
            if not safe_inode(info, directory=True):
                raise PermissionError("restricted inode")
            directory = openat2(parent, name, os.O_RDONLY | os.O_DIRECTORY)
            try:
                actual = os.fstat(directory)
                if (actual.st_dev, actual.st_ino) != (info.st_dev, info.st_ino):
                    raise PermissionError("directory changed")
                with os.scandir(directory) as entries:
                    for entry in entries:
                        if not valid_component(entry.name):
                            raise PermissionError("directory contains excluded entry")
                        self.validate_inode_tree(directory, entry.name, depth + 1, count)
            finally:
                os.close(directory)
            return True
        finally:
            os.close(fd)

    def write_atomic(self, request):
        parts = request["parts"]
        parent = self.parent(parts)
        temporary = ".observatory-write-" + uuid.uuid4().hex
        created = False
        try:
            if request["action"] == "edit":
                existing = openat2(parent, parts[-1], os.O_RDONLY | os.O_NONBLOCK)
                try:
                    info = os.fstat(existing)
                    if not safe_inode(info) or info.st_size > MAX_CONTENT:
                        raise PermissionError("restricted edit")
                    with os.fdopen(existing, "rb", closefd=False) as file:
                        old = file.read(MAX_CONTENT + 1)
                    if len(old) > MAX_CONTENT or hashlib.sha256(old).hexdigest() != request["expectedSha256"]:
                        raise ValueError("file changed")
                finally:
                    os.close(existing)
            temporary_fd = private_file(parent, temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL)
            created = True
            try:
                write_all(temporary_fd, request["content"])
                os.fsync(temporary_fd)
            finally:
                os.close(temporary_fd)
            if request["action"] == "edit":
                # Only approved private, exclusive-writer roots may use this operation.
                os.replace(temporary, parts[-1], src_dir_fd=parent, dst_dir_fd=parent)
            else:
                rename_noreplace(parent, temporary, parent, parts[-1])
            created = False
            os.fsync(parent)
        finally:
            if created:
                os.unlink(temporary, dir_fd=parent)
            os.close(parent)
        return {"sha256": hashlib.sha256(request["content"]).hexdigest()}

    def trash_directory(self, create=True):
        root = openat2(self.reader.root_fd, ".", os.O_RDONLY | os.O_DIRECTORY)
        try:
            if create:
                try:
                    os.mkdir(TRASH, 0o700, dir_fd=root)
                    os.fsync(root)
                except FileExistsError:
                    pass
            fd = openat2(root, TRASH, os.O_RDONLY | os.O_DIRECTORY)
            info = os.fstat(fd)
            if not safe_inode(info, directory=True) or info.st_mode & 0o077:
                os.close(fd)
                raise PermissionError("restricted recycle bin")
            return fd
        finally:
            os.close(root)

    def recycle(self, request):
        bin_fd = self.trash_directory()
        identifier = request.get("trashId") or uuid.uuid4().hex
        entry = None
        try:
            if request["action"] == "trash":
                parts = request["parts"]
                parent = self.parent(parts)
                try:
                    self.validate_inode_tree(parent, parts[-1])
                    os.mkdir(identifier, 0o700, dir_fd=bin_fd)
                    entry = openat2(bin_fd, identifier, os.O_RDONLY | os.O_DIRECTORY)
                    manifest = private_file(entry, "manifest.json", os.O_WRONLY | os.O_CREAT | os.O_EXCL)
                    try:
                        write_all(manifest, json.dumps({"parts": parts}).encode("ascii"))
                        os.fsync(manifest)
                    finally:
                        os.close(manifest)
                    os.fsync(entry)
                    os.fsync(bin_fd)
                    rename_noreplace(parent, parts[-1], entry, "payload")
                    os.fsync(parent)
                    os.fsync(entry)
                finally:
                    os.close(parent)
                return {"trashId": identifier}
            entry = openat2(bin_fd, identifier, os.O_RDONLY | os.O_DIRECTORY)
            info = os.fstat(entry)
            if not safe_inode(info, directory=True) or info.st_mode & 0o077:
                raise PermissionError("restricted recycle entry")
            manifest = private_file(entry, "manifest.json", os.O_RDONLY)
            try:
                with os.fdopen(manifest, "rb", closefd=False) as file:
                    data = file.read(4097)
                if len(data) > 4096:
                    raise ValueError("invalid recycle record")
                parts = logical_parts(json.loads(data)["parts"])
            finally:
                os.close(manifest)
            is_directory = self.validate_inode_tree(entry, "payload")
            if request["action"] == "restore":
                parent = self.parent(parts)
                try:
                    rename_noreplace(entry, "payload", parent, parts[-1])
                    os.fsync(parent)
                finally:
                    os.close(parent)
            elif is_directory:
                # Nonempty recursive permanent deletion is intentionally not implemented.
                os.rmdir("payload", dir_fd=entry)
            else:
                os.unlink("payload", dir_fd=entry)
            os.unlink("manifest.json", dir_fd=entry)
            os.fsync(entry)
            os.close(entry)
            entry = None
            os.rmdir(identifier, dir_fd=bin_fd)
            os.fsync(bin_fd)
            return {"trashId": identifier}
        finally:
            if entry is not None:
                os.close(entry)
            os.close(bin_fd)

    def list_recycle(self):
        try:
            bin_fd = self.trash_directory(create=False)
        except FileNotFoundError:
            return {"entries": [], "truncated": False}
        entries = []
        truncated = False
        try:
            with os.scandir(bin_fd) as directory:
                for scanned, item in enumerate(directory, 1):
                    if scanned > MAX_TREE or len(entries) >= 400:
                        truncated = True
                        break
                    if not ID.fullmatch(item.name):
                        continue
                    entry = None
                    try:
                        entry = openat2(bin_fd, item.name, os.O_RDONLY | os.O_DIRECTORY)
                        info = os.fstat(entry)
                        if not safe_inode(info, directory=True) or info.st_mode & 0o077:
                            continue
                        manifest = private_file(entry, "manifest.json", os.O_RDONLY)
                        try:
                            with os.fdopen(manifest, "rb", closefd=False) as file:
                                raw = file.read(4097)
                            if len(raw) > 4096:
                                continue
                            parts = logical_parts(json.loads(raw)["parts"])
                        finally:
                            os.close(manifest)
                        payload = openat2(entry, "payload", os.O_PATH)
                        try:
                            payload_info = os.fstat(payload)
                            if not safe_inode(payload_info) and not safe_inode(payload_info, directory=True):
                                continue
                            entries.append({"trashId": item.name, "parts": parts,
                                            "kind": "directory" if stat.S_ISDIR(payload_info.st_mode) else "file"})
                        finally:
                            os.close(payload)
                    except (OSError, ValueError, TypeError, KeyError):
                        # Incomplete transactions are not presented as safely recoverable.
                        continue
                    finally:
                        if entry is not None:
                            os.close(entry)
        finally:
            os.close(bin_fd)
        return {"entries": entries, "truncated": truncated}

    def compress(self, request):
        source = self.parent(request["parts"])
        target = None
        temporary = ".observatory-zip-" + uuid.uuid4().hex
        created = False
        inspected = 0
        total = 0
        try:
            target = self.parent(request["destination"])
            temp_fd = private_file(target, temporary, os.O_RDWR | os.O_CREAT | os.O_EXCL)
            created = True
            with os.fdopen(temp_fd, "w+b") as output:
                with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=3, allowZip64=False) as archive:
                    def append(parent, name, relative, depth=0):
                        nonlocal inspected, total
                        inspected += 1
                        if inspected > MAX_TREE or depth > 32 or not valid_component(name):
                            raise ValueError("archive exceeds limits or contains excluded entry")
                        fd = openat2(parent, name, os.O_PATH)
                        try:
                            info = os.fstat(fd)
                            if safe_inode(info, directory=True):
                                directory = openat2(parent, name, os.O_RDONLY | os.O_DIRECTORY)
                                try:
                                    actual = os.fstat(directory)
                                    if (actual.st_dev, actual.st_ino) != (info.st_dev, info.st_ino):
                                        raise PermissionError("directory changed")
                                    archive.writestr(relative + "/", b"")
                                    with os.scandir(directory) as children:
                                        for child in children:
                                            append(directory, child.name, relative + "/" + child.name, depth + 1)
                                finally:
                                    os.close(directory)
                            elif safe_inode(info):
                                if total + info.st_size > MAX_ARCHIVE_INPUT:
                                    raise ValueError("archive input too large")
                                data = openat2(parent, name, os.O_RDONLY | os.O_NONBLOCK)
                                try:
                                    actual = os.fstat(data)
                                    if not safe_inode(actual) or (actual.st_dev, actual.st_ino) != (info.st_dev, info.st_ino):
                                        raise PermissionError("file changed")
                                    with archive.open(relative, "w") as member:
                                        while True:
                                            chunk = os.read(data, 65536)
                                            if not chunk:
                                                break
                                            total += len(chunk)
                                            if total > MAX_ARCHIVE_INPUT:
                                                raise ValueError("archive input too large")
                                            member.write(chunk)
                                finally:
                                    os.close(data)
                            else:
                                raise PermissionError("restricted archive source")
                        finally:
                            os.close(fd)
                    append(source, request["parts"][-1], request["parts"][-1])
                output.flush()
                os.fsync(output.fileno())
                if output.tell() > MAX_ARCHIVE_INPUT + 4 * 1024 * 1024:
                    raise ValueError("archive output too large")
            rename_noreplace(target, temporary, target, request["destination"][-1])
            created = False
            os.fsync(target)
            return {"inputBytes": total, "entries": inspected}
        finally:
            if created:
                os.unlink(temporary, dir_fd=target)
            if target is not None:
                os.close(target)
            os.close(source)

    def transfer(self, request):
        # All transfer operations run under the existing exclusive mutation/audit lock.
        # The staging directory remains inaccessible to the mobile file reader.
        root = openat2(self.reader.root_fd, ".", os.O_RDONLY | os.O_DIRECTORY)
        store = session = None
        identifier, action = request["uploadId"], request["action"]
        try:
            if action == "upload-begin":
                try:
                    os.mkdir(UPLOADS, 0o700, dir_fd=root)
                    os.fsync(root)
                except FileExistsError:
                    pass
            store = openat2(root, UPLOADS, os.O_RDONLY | os.O_DIRECTORY)
            info = os.fstat(store)
            if not safe_inode(info, directory=True) or info.st_mode & 0o077:
                raise PermissionError("restricted transfer directory")
            if action == "upload-begin":
                # Hard session/reservation limit. No implicit eviction of unresolved uploads.
                with os.scandir(store) as items:
                    if next(items, None) is not None and next(items, None) is not None:
                        raise ValueError("transfer slots full")
                fs = os.fstatvfs(store)
                if fs.f_bavail * fs.f_frsize < request["totalBytes"] + 128 * 1024**2:
                    raise ValueError("insufficient free space")
                parent = self.parent(request["parts"])
                try:
                    try:
                        os.stat(request["parts"][-1], dir_fd=parent, follow_symlinks=False)
                    except FileNotFoundError:
                        pass
                    else:
                        raise FileExistsError("destination exists")
                finally:
                    os.close(parent)
                os.mkdir(identifier, 0o700, dir_fd=store)
                session = openat2(store, identifier, os.O_RDONLY | os.O_DIRECTORY)
                metadata = {k: request[k] for k in ("parts", "totalBytes", "sha256")}
                metadata["actorHash"] = hashlib.sha256(request["actor"].encode("ascii")).hexdigest()
                fd = private_file(session, "manifest.json", os.O_WRONLY | os.O_CREAT | os.O_EXCL)
                try:
                    write_all(fd, json.dumps(metadata, separators=(",", ":")).encode("ascii")); os.fsync(fd)
                finally:
                    os.close(fd)
                fd = private_file(session, "payload", os.O_WRONLY | os.O_CREAT | os.O_EXCL)
                try:
                    os.fsync(fd)
                finally:
                    os.close(fd)
                os.fsync(session); os.fsync(store)
                return {"uploadId": identifier, "offset": 0, "totalBytes": metadata["totalBytes"]}
            session = openat2(store, identifier, os.O_RDONLY | os.O_DIRECTORY)
            info = os.fstat(session)
            if not safe_inode(info, directory=True) or info.st_mode & 0o077:
                raise PermissionError("restricted transfer session")
            fd = private_file(session, "manifest.json", os.O_RDONLY)
            try:
                raw = os.read(fd, 8193)
                if len(raw) > 8192:
                    raise ValueError("invalid manifest")
                metadata = json.loads(raw)
            finally:
                os.close(fd)
            if metadata["actorHash"] != hashlib.sha256(request["actor"].encode("ascii")).hexdigest():
                raise PermissionError("transfer owner mismatch")
            parts = logical_parts(metadata["parts"])
            total = metadata["totalBytes"]
            if type(total) is not int or not 0 <= total <= MAX_UPLOAD or not SHA.fullmatch(metadata["sha256"]):
                raise ValueError("invalid manifest")
            if action == "upload-cancel":
                # Cancels only the named staging payload, never its eventual destination.
                for name in ("payload", "manifest.json"):
                    fd = private_file(session, name, os.O_RDONLY)
                    os.close(fd); os.unlink(name, dir_fd=session)
                os.fsync(session); os.rmdir(identifier, dir_fd=store); os.fsync(store)
                return {"uploadId": identifier, "cancelled": True}
            fd = private_file(session, "payload", os.O_RDWR if action == "upload-chunk" else os.O_RDONLY)
            try:
                offset = os.fstat(fd).st_size
                if offset > total:
                    raise ValueError("invalid payload size")
                if action == "upload-status":
                    return {"uploadId": identifier, "offset": offset, "totalBytes": total}
                if action == "upload-chunk":
                    data = request["content"]
                    if request["offset"] != offset or offset + len(data) > total:
                        raise ValueError("offset conflict")
                    space = os.fstatvfs(fd)
                    if space.f_bavail * space.f_frsize < len(data) + 128 * 1024**2:
                        raise ValueError("insufficient free space")
                    os.lseek(fd, offset, os.SEEK_SET)
                    write_all(fd, data); os.fsync(fd)
                    return {"uploadId": identifier, "offset": offset + len(data), "totalBytes": total}
                if action != "upload-finish" or offset != total:
                    raise ValueError("incomplete transfer")
                digest = hashlib.sha256()
                while True:
                    block = os.read(fd, 1024 * 1024)
                    if not block:
                        break
                    digest.update(block)
                if digest.hexdigest() != metadata["sha256"]:
                    raise ValueError("checksum mismatch")
                parent = self.parent(parts)
                try:
                    rename_noreplace(session, "payload", parent, parts[-1])
                    os.fsync(parent); os.fsync(session)
                finally:
                    os.close(parent)
            finally:
                os.close(fd)
            os.unlink("manifest.json", dir_fd=session)
            os.fsync(session); os.rmdir(identifier, dir_fd=store); os.fsync(store)
            return {"uploadId": identifier, "offset": total, "totalBytes": total, "sha256": metadata["sha256"]}
        finally:
            if session is not None:
                os.close(session)
            if store is not None:
                os.close(store)
            os.close(root)

    def dispatch(self, request):
        action = request["action"]
        if action.startswith("upload-"):
            return self.transfer(request)
        if action in {"create", "upload", "edit"}:
            return self.write_atomic(request)
        if action in {"trash", "restore", "purge"}:
            return self.recycle(request)
        if action == "compress":
            return self.compress(request)
        parent = self.parent(request["parts"])
        try:
            if action == "mkdir":
                os.mkdir(request["parts"][-1], 0o700, dir_fd=parent)
                os.fsync(parent)
            else:
                self.validate_inode_tree(parent, request["parts"][-1])
                target = self.parent(request["destination"])
                try:
                    rename_noreplace(parent, request["parts"][-1], target, request["destination"][-1])
                    os.fsync(target)
                    os.fsync(parent)
                finally:
                    os.close(target)
            return {}
        finally:
            os.close(parent)

    def mutate(self, raw):
        import fcntl
        request = validate_mutation(raw)
        audit = private_file(self.audit_fd, "file-mutations.jsonl", os.O_WRONLY | os.O_CREAT | os.O_APPEND)
        try:
            fcntl.flock(audit, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if os.fstat(audit).st_size > MAX_AUDIT - 8192:
                raise PermissionError("audit capacity exhausted")
            transaction = uuid.uuid4().hex
            def append(status):
                event = {"transaction": transaction, "at": int(time.time()), "action": request["action"],
                         "actorHash": hashlib.sha256(request["actor"].encode("ascii")).hexdigest(), "status": status}
                for key in ("parts", "destination", "trashId", "uploadId", "offset", "totalBytes"):
                    if key in request:
                        event[key] = request[key]
                write_all(audit, json.dumps(event, separators=(",", ":")).encode("ascii") + b"\n")
                os.fsync(audit)
            append("requested")
            try:
                result = self.dispatch(request)
            except (OSError, ValueError, TypeError, KeyError, AttributeError):
                # A failure after a rename/fsync may leave an effect. Require reinspection.
                append("uncertain")
                return {"status": "uncertain", "transaction": transaction}
            if "trashId" in result:
                request["trashId"] = result["trashId"]
            try:
                append("succeeded")
            except OSError:
                return {"status": "uncertain", "transaction": transaction}
            return {"status": "succeeded", "transaction": transaction, **result}
        finally:
            os.close(audit)
