"""Optional root-owned read-only SMART receipt publisher. Not a gateway handler."""
import datetime
import json
import os
import re
import stat
import subprocess
import tempfile

DIRECTORY = "/var/lib/chernobog-observatory"
PHYSICAL = re.compile(r"(?:sd[a-z]{1,6}|nvme\d{1,3}n\d{1,3})")


def smart_result(raw):
    try:
        value = json.loads(raw).get("smart_status", {}).get("passed")
        return "passed" if value is True else "failed" if value is False else "unavailable"
    except (ValueError, AttributeError):
        return "unavailable"


def collect():
    # Enumerate kernel block names, never accept a device or argument from a caller.
    names = []
    with os.scandir("/sys/block") as devices:
        for item in devices:
            if PHYSICAL.fullmatch(item.name):
                names.append(item.name)
                if len(names) >= 8:
                    break
    result = []
    for name in sorted(names):
        health = "unavailable"
        try:
            path = "/dev/" + name
            info = os.lstat(path)
            if not stat.S_ISBLK(info.st_mode) or info.st_uid != 0:
                raise PermissionError("not a trusted block device")
            with tempfile.TemporaryFile() as output:
                command = subprocess.run(["/usr/sbin/smartctl", "-j", "-H", path], stdout=output, stderr=subprocess.DEVNULL,
                                         timeout=4, env={"PATH": "/usr/sbin:/usr/bin", "LC_ALL": "C", "HOME": "/nonexistent"})
                # Bits 0-2 indicate command, device-open or SMART command failure.
                output.seek(0)
                raw = output.read(128 * 1024 + 1)
                if 0 <= command.returncode <= 255 and not command.returncode & 7 and len(raw) <= 128 * 1024:
                    health = smart_result(raw)
        except (OSError, ValueError, subprocess.SubprocessError):
            pass
        result.append({"name": name, "health": health})
    return result


def publish(drives):
    for path in ("/var", "/var/lib", DIRECTORY):
        info = os.lstat(path)
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise PermissionError("unsafe receipt directory")
    receipt = {"version": 1, "observedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"), "drives": drives}
    fd, temporary = tempfile.mkstemp(prefix=".storage-health-", dir=DIRECTORY)
    try:
        with os.fdopen(fd, "w", encoding="ascii") as output:
            json.dump(receipt, output, separators=(",", ":"))
            output.flush()
            os.fchmod(output.fileno(), 0o644)
            os.fsync(output.fileno())
        os.replace(temporary, os.path.join(DIRECTORY, "storage-health.json"))
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


if __name__ == "__main__":
    if os.name != "posix" or os.geteuid() != 0:
        raise PermissionError("reviewed dedicated collector required")
    publish(collect())
