#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${ANDROID_HOME:?Set the Android SDK path}"
: "${JAVA_HOME:?Set the JDK path}"
: "${ANDROID_BUILD_TOOLS:?Set the installed build-tools version}"
: "${EXPECTED_COMMIT:?Set the approved source commit}"
: "${PREVIOUS_OTA_MANIFEST:?Set the local last published manifest path}"
: "${CHERNOBOG_ANDROID_KEYSTORE:?Set the existing release keystore path}"
: "${CHERNOBOG_ANDROID_KEY_ALIAS:?Set the release key alias}"
: "${CHERNOBOG_ANDROID_KS_PASS:?Provide the keystore password in the environment}"
: "${CHERNOBOG_ANDROID_KEY_PASS:?Provide the signing-key password in the environment}"
: "${STAGE_PARENT:?Set a private staging directory outside the OTA web root}"

cd "${FOUNDRY_ANDROID_DIR:-$(dirname "$0")/..}"
[[ $(git rev-parse HEAD) = "$EXPECTED_COMMIT" && -z $(git status --porcelain) ]]
export PATH="$JAVA_HOME/bin:$PATH"
tools="$ANDROID_HOME/build-tools/$ANDROID_BUILD_TOOLS"
for executable in aapt apksigner zipalign; do test -x "$tools/$executable"; done
test -r "$CHERNOBOG_ANDROID_KEYSTORE"
test -r "$PREVIOUS_OTA_MANIFEST"
previous_file=$(python3 -c 'import json,re,sys; v=json.load(open(sys.argv[1]))["file"]; assert re.fullmatch(r"[A-Za-z0-9_-]+\.apk", v); print(v)' "$PREVIOUS_OTA_MANIFEST")
previous_apk=$(dirname "$PREVIOUS_OTA_MANIFEST")/"$previous_file"
python3 - "$PREVIOUS_OTA_MANIFEST" "$previous_apk" <<'PY'
import hashlib, json, sys
with open(sys.argv[2], "rb") as apk:
    assert hashlib.file_digest(apk, "sha256").hexdigest() == json.load(open(sys.argv[1]))["sha256"].lower()
PY
previous_cert=$("$tools/apksigner" verify --print-certs "$previous_apk" | grep 'certificate SHA-256 digest:')
[[ -n $previous_cert ]]

candidate_args=()
release_tasks=(testDebugUnitTest assembleRelease)
if [[ -n ${FOUNDRY_VERSION_CODE:-} || -n ${FOUNDRY_VERSION_NAME:-} ]]; then
  : "${FOUNDRY_VERSION_CODE:?Supply the allocated version code}"
  : "${FOUNDRY_VERSION_NAME:?Supply the approved version name}"
  candidate_args+=("-PfoundryVersionCode=$FOUNDRY_VERSION_CODE" "-PfoundryVersionName=$FOUNDRY_VERSION_NAME")
  release_tasks+=(lintRelease)
elif [[ -n ${RENAISSANCE_CANDIDATE_CODE:-} ]]; then
  : "${CONFIRMED_INSTALLED_VERSION_CODE:?Verify the installed numerical version code on the physical device first}"
  python3 - "$RENAISSANCE_CANDIDATE_CODE" "$CONFIRMED_INSTALLED_VERSION_CODE" "$PREVIOUS_OTA_MANIFEST" <<'PY_GATE'
import json, sys

candidate, installed = map(int, sys.argv[1:3])
with open(sys.argv[3], encoding="utf-8") as manifest:
    published = int(json.load(manifest)["versionCode"])
if not 14 <= candidate <= 2147483647 or candidate <= max(installed, published):
    raise SystemExit("Candidate must exceed both the installed and published Android version codes.")
PY_GATE
  candidate_args+=("-PrenaissanceCandidateCode=$RENAISSANCE_CANDIDATE_CODE")
fi

# Keep signing passwords out of Gradle and dependency subprocesses.
env -u CHERNOBOG_ANDROID_KS_PASS -u CHERNOBOG_ANDROID_KEY_PASS \
  -u CHERNOBOG_ANDROID_KEYSTORE -u CHERNOBOG_ANDROID_KEY_ALIAS \
  bash ./gradlew --no-daemon "${candidate_args[@]}" "${release_tasks[@]}"
unsigned=app/build/outputs/apk/release/app-release-unsigned.apk
test -f "$unsigned"
mkdir -p "$STAGE_PARENT"
stage=$(mktemp -d "$STAGE_PARENT/release.XXXXXX")
"$tools/zipalign" -f -P 16 4 "$unsigned" "$stage/aligned.apk"
"$tools/apksigner" sign --ks "$CHERNOBOG_ANDROID_KEYSTORE" --ks-key-alias "$CHERNOBOG_ANDROID_KEY_ALIAS" \
  --ks-pass env:CHERNOBOG_ANDROID_KS_PASS --key-pass env:CHERNOBOG_ANDROID_KEY_PASS \
  --out "$stage/candidate.apk" "$stage/aligned.apk"
"$tools/zipalign" -c -P 16 4 "$stage/candidate.apk"
current_cert=$("$tools/apksigner" verify --print-certs "$stage/candidate.apk" | grep 'certificate SHA-256 digest:')
[[ $current_cert = "$previous_cert" ]]
"$tools/aapt" dump badging "$stage/candidate.apk" > "$stage/badging.txt"
python3 - "$stage" "$PREVIOUS_OTA_MANIFEST" <<'PY_MANIFEST'
from pathlib import Path
import hashlib, json, os, re, sys

stage = Path(sys.argv[1])
previous = json.loads(Path(sys.argv[2]).read_text())
package = re.search(r"^package: name='ai\.chernobog\.companion' versionCode='(\d+)' versionName='([^']+)'",
                    (stage / "badging.txt").read_text(), re.MULTILINE)
assert package, "Wrong application ID or missing package metadata"
code, name = int(package[1]), package[2]
assert code > int(previous["versionCode"]), "Version code must increase"
requested = os.environ.get("FOUNDRY_VERSION_CODE") or os.environ.get("RENAISSANCE_CANDIDATE_CODE")
if requested:
    expected_name = os.environ.get("FOUNDRY_VERSION_NAME", "3.2.0")
    assert code == int(requested) and name == expected_name, "Unexpected APK version"
filename = f"chernobog-mobile-{code}.apk"
apk = stage / "candidate.apk"
with apk.open("rb") as data:
    digest = hashlib.file_digest(data, "sha256").hexdigest()
apk.rename(stage / filename)
(stage / "latest.json").write_text(json.dumps(
    {"versionCode": code, "versionName": name, "sha256": digest, "file": filename},
    indent=2,
) + "\n")
PY_MANIFEST
printf 'Validated staging directory: %s\n' "$stage"
