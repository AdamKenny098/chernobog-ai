"""Prepare a private local review bundle, not an installer. No sudo, systemctl, or /etc changes."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile

HELPERS = ("files_reader.py", "files_writer.py", "files_writer_entry.py", "docker_inventory.py",
           "management_broker.py", "storage_health.py", "trade_hall_backup.py", "backup_evidence.py")
UNITS = ("chernobog-observatory-docker.service", "chernobog-observatory-docker.timer",
         "chernobog-observatory-management.socket", "chernobog-observatory-management@.service",
         "chernobog-observatory-storage-health.service", "chernobog-observatory-storage-health.timer",
         "chernobog-observatory-trade-hall-backup.service", "chernobog-observatory-trade-hall-backup.timer")
REVIEW = ("gateway-observatory.conf.example", "storage-health-nitro.conf.example", "manageable-services.example.json", "restic_membership.py")


def prepare(source, destination):
    source, destination = Path(source), Path(destination)
    if not destination.is_dir() or any(destination.iterdir()):
        raise ValueError("empty private review directory required")
    manifest = []
    for folder, names, target in (("helpers", HELPERS, "/opt/chernobog-observatory"),
                                   ("units", UNITS, "/etc/systemd/system"),
                                   ("review-only", REVIEW, None)):
        base = destination / folder
        base.mkdir(mode=0o700 if os.name == "posix" else 0o777)
        for name in names:
            original = source / name
            if original.is_symlink() or not original.is_file():
                raise ValueError("missing reviewed source")
            copy = base / name
            shutil.copyfile(original, copy)
            copy.chmod(0o600)
            manifest.append({"file": str(copy.relative_to(destination)).replace("\\", "/"),
                             "sha256": hashlib.sha256(copy.read_bytes()).hexdigest(),
                             "proposedPath": target + "/" + name if target else None})
    (destination / "review-manifest.json").write_text(json.dumps({"reviewOnly": True, "files": manifest}, indent=2) + "\n", encoding="utf-8")
    (destination / "review-manifest.json").chmod(0o600)
    return manifest


if __name__ == "__main__":
    if os.name != "posix" or os.geteuid() == 0:
        raise SystemExit("Run on Nitro as the normal unprivileged audit user, not root.")
    destination = Path(tempfile.mkdtemp(prefix="observatory-install-review-"))
    prepare(Path(__file__).resolve().parent, destination)
    print("Private review bundle (nothing installed):", destination)
