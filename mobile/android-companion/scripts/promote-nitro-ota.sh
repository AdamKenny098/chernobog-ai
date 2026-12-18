#!/usr/bin/env bash
set -euo pipefail
umask 077

# Run only after approving this release, with a retained private stage directory.
mode=${1:?Use publish or rollback}
stage=$(realpath -e -- "${2:?Supply the validated stage directory}")
ota=$(realpath -e -- "${3:?Supply the OTA updates directory}")
expected=${4:?Supply the SHA-256 of the current production manifest}
[[ $mode == publish || $mode == rollback ]]
[[ $expected =~ ^[a-fA-F0-9]{64}$ ]]
[[ $stage != "$ota" && $stage != "$ota/"* ]]
: "${ANDROID_HOME:?Supply the SDK directory}"
: "${ANDROID_BUILD_TOOLS:?Supply the apksigner build-tools version}"
signer="$ANDROID_HOME/build-tools/$ANDROID_BUILD_TOOLS/apksigner"
test -x "$signer"

manifest_apk() {
  python3 - "$1" "$2" <<'PY'
import hashlib, json, re, sys
from pathlib import Path
manifest, directory = Path(sys.argv[1]), Path(sys.argv[2])
data = json.loads(manifest.read_text())
assert type(data["versionCode"]) is int and data["versionCode"] > 0
assert re.fullmatch(r"[a-zA-Z0-9_-]+\.apk", data["file"])
assert re.fullmatch(r"[0-9a-fA-F]{64}", data["sha256"])
apk = directory / data["file"]
assert apk.is_file() and not apk.is_symlink()
with apk.open("rb") as stream:
    assert hashlib.file_digest(stream, "sha256").hexdigest() == data["sha256"].lower()
print(data["versionCode"], apk.name)
PY
}

certificate() {
  "$signer" verify --print-certs "$1" | grep 'certificate SHA-256 digest:'
}

verify_served_apk() {
  local file=$1 digest=$2 served_digest
  if [[ -n ${FOUNDRY_OTA_VERIFY_BASE:-} ]]; then
    served_digest=$(curl --fail --silent --show-error --max-time 120 \
      "$FOUNDRY_OTA_VERIFY_BASE/$file" | sha256sum | cut -d' ' -f1)
    [[ $served_digest == "$digest" ]]
  fi
}

exec 9>"$ota/.publish.lock"
flock -x 9
live="$ota/latest.json"
[[ -f $live && ! -L $live ]]
printf '%s  %s\n' "$expected" "$live" | sha256sum --check --status
validated=$(manifest_apk "$live" "$ota")
read -r live_code live_file <<< "$validated"
live_cert=$(certificate "$ota/$live_file")
[[ -n $live_cert ]]

if [[ $mode == publish ]]; then
  validated=$(manifest_apk "$stage/latest.json" "$stage")
  read -r candidate_code candidate_file <<< "$validated"
  [[ $candidate_code -gt $live_code && ! -e "$ota/$candidate_file" && ! -L "$ota/$candidate_file" ]]
  [[ $(certificate "$stage/$candidate_file") == "$live_cert" ]]
  pending_previous=$(mktemp "$stage/.previous.XXXXXX")
  trap 'rm -f -- "$pending_previous"' EXIT
  install -m 600 "$live" "$pending_previous"
  sync -f "$pending_previous"
  mv -T -- "$pending_previous" "$stage/previous.json"
  sync -f "$stage"
  pending_apk=$(mktemp "$ota/.pending-apk.XXXXXX")
  trap 'rm -f -- "$pending_apk" "${pending_manifest:-}"' EXIT
  install -m 600 "$stage/$candidate_file" "$pending_apk"
  candidate_hash=$(sha256sum "$stage/$candidate_file" | cut -d' ' -f1)
  printf '%s  %s\n' "$candidate_hash" "$pending_apk" | sha256sum --check --status
  sync -f "$pending_apk"
  mv -T -- "$pending_apk" "$ota/$candidate_file"
  sync -f "$ota"
  verify_served_apk "$candidate_file" "$candidate_hash"
  replacement="$stage/latest.json"
else
  cmp -s "$live" "$stage/latest.json"
  validated=$(manifest_apk "$stage/previous.json" "$ota")
  read -r previous_code previous_file <<< "$validated"
  [[ $previous_code -lt $live_code && $(certificate "$ota/$previous_file") == "$live_cert" ]]
  previous_hash=$(sha256sum "$ota/$previous_file" | cut -d' ' -f1)
  verify_served_apk "$previous_file" "$previous_hash"
  replacement="$stage/previous.json"
fi

pending_manifest=$(mktemp "$ota/.pending-manifest.XXXXXX")
trap 'rm -f -- "$pending_manifest"' EXIT
install -m 600 "$replacement" "$pending_manifest"
manifest_apk "$pending_manifest" "$ota" >/dev/null
sync -f "$pending_manifest"
mv -T -- "$pending_manifest" "$live"
sync -f "$ota"
sha256sum "$live"
