#!/usr/bin/env bash
# Read from production inputs and write only to freshly allocated private rehearsal directories.
set -euo pipefail
umask 077

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
mode=${1:?Use backup, ota, or systemd}
shift

digest() { sha256sum -- "$1" | awk '{print $1}'; }

case "$mode" in
  backup)
    (( $# > 0 )) || { printf 'Supply one or more absolute SQLite database paths.\n' >&2; exit 2; }
    evidence=$(mktemp -d "$HOME/renaissance-backups.XXXXXX")
    python3 - "$evidence" "$@" <<'PY'
import os
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

destination = Path(sys.argv[1])
for index, argument in enumerate(sys.argv[2:], 1):
    source = Path(argument)
    if not source.is_absolute() or not source.is_file():
        raise SystemExit(f"Input {index} must be an existing absolute SQLite path")
    target = destination / f"database-{index}.sqlite"
    with closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True, timeout=30)) as live:
        with closing(sqlite3.connect(target)) as backup:
            live.backup(backup)
            if backup.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise SystemExit(f"Backup integrity failed for input {index}")
    os.chmod(target, 0o600)
    print(f"SQLite input {index} backup integrity passed")
PY
    printf 'Private backups: %s\n' "$evidence"
    ;;
  ota)
    (( $# == 2 )) || { printf 'Supply signed stage and live OTA directories.\n' >&2; exit 2; }
    stage=$(realpath -e -- "$1")
    live=$(realpath -e -- "$2")
    evidence=$(mktemp -d "$HOME/renaissance-ota-rehearsal.XXXXXX")
    mkdir "$evidence/stage" "$evidence/channel"
    manifest_hash=$(digest "$live/latest.json")
    python3 - "$live" "$stage" "$evidence" <<'PY'
import json
import re
import shutil
import sys
from pathlib import Path

live, stage, output = map(Path, sys.argv[1:])
for source, target in [(live, output / "channel"), (stage, output / "stage")]:
    manifest = source / "latest.json"
    name = json.loads(manifest.read_text())["file"]
    if not re.fullmatch(r"[a-zA-Z0-9_-]+\.apk", name):
        raise SystemExit("Unsafe APK filename")
    for item in [manifest, source / name]:
        if item.is_symlink() or not item.is_file():
            raise SystemExit("Expected a regular release file")
        shutil.copyfile(item, target / item.name)
PY
    channel="$evidence/channel"
    candidate="$evidence/stage"
    promote="$repo/mobile/android-companion/scripts/promote-nitro-ota.sh"
    [[ $(digest "$channel/latest.json") == "$manifest_hash" ]]
    bash "$promote" publish "$candidate" "$channel" "$manifest_hash"
    candidate_hash=$(digest "$channel/latest.json")
    # Keep a shareable copy of only the reviewed APK and manifest for an isolated HTTPS test channel.
    mkdir "$evidence/device-channel"
    python3 - "$channel" "$evidence/device-channel" <<'PY'
import json
import shutil
import sys
from pathlib import Path

source, target = map(Path, sys.argv[1:])
manifest = source / "latest.json"
name = json.loads(manifest.read_text())["file"]
shutil.copyfile(manifest, target / manifest.name)
shutil.copyfile(source / name, target / name)
PY
    if bash "$promote" rollback "$candidate" "$channel" "$manifest_hash"; then
      printf 'Stale hash was incorrectly accepted.\n' >&2
      exit 1
    fi
    bash "$promote" rollback "$candidate" "$channel" "$candidate_hash"
    [[ $(digest "$channel/latest.json") == "$manifest_hash" ]]
    [[ $(digest "$live/latest.json") == "$manifest_hash" ]]
    printf 'Isolated OTA publish, stale hash rejection and rollback passed.\nDevice test files: %s/device-channel\n' "$evidence"
    ;;
  systemd)
    (( $# == 4 )) || { printf 'Supply candidate Core/Village and baseline Core/Village build directories.\n' >&2; exit 2; }
    candidate_core=$(realpath -e -- "$1")
    candidate_village=$(realpath -e -- "$2")
    baseline_core=$(realpath -e -- "$3")
    baseline_village=$(realpath -e -- "$4")
    run_fixture() {
      local label=$1 native=$2 core=$3 village=$4
      systemd-run --user --unit="renaissance-$label-$$" --wait --collect --pipe \
        --property=RuntimeMaxSec=180 \
        /usr/bin/env "PATH=$PATH" "RENAISSANCE_NATIVE_SMOKE=$native" \
        /bin/bash "$repo/ops/test-unification-phase2.sh" "$core" "$village"
    }
    run_fixture baseline 0 "$baseline_core" "$baseline_village"
    run_fixture candidate 1 "$candidate_core" "$candidate_village"
    run_fixture revert 0 "$baseline_core" "$baseline_village"
    printf 'Baseline, candidate and baseline reactivation passed in transient user units.\n'
    ;;
  *) printf 'Use backup, ota, or systemd.\n' >&2; exit 2 ;;
esac
