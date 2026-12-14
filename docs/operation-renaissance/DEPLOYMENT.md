# Nitro staging and release evidence

Final release verification requires a current read-only snapshot of Nitro. The owner deferred this check while repository development continues. Run the following in the existing authorised Nitro shell. It prints service states and release paths, exact Git revisions when a working directory is a checkout, and OTA version metadata. Existing releases sometimes use directory names or receipts for source metadata instead of a Git working tree.

```bash
(
  set -euo pipefail

  for unit in chernobog chernobog-overseer chernobog-village chernobog-phone chernobog-voice; do
    unit="$unit.service"
    systemctl show "$unit" -p Id -p ActiveState -p SubState -p WorkingDirectory
    directory=$(systemctl show "$unit" -p WorkingDirectory --value)
    if [[ -n "$directory" ]] && [[ -e "$directory/.git" ]]; then
      git -C "$directory" rev-parse --verify HEAD
    fi
  done

  manifest="$HOME/chernobog-mobile-updates/updates/latest.json"
  python3 - "$manifest" <<'PY'
import hashlib
import json
import pathlib
import sys

path = pathlib.Path(sys.argv[1])
raw = path.read_bytes()
release = json.loads(raw)
print('Live OTA version:', release['versionName'])
print('Live OTA version code:', release['versionCode'])
print('Live OTA manifest SHA-256:', hashlib.sha256(raw).hexdigest())
PY
)
```

Record version name/code and exact source commit for any separately staged candidate from its staging metadata. On a device with authorised ADB access, `adb shell dumpsys package ai.chernobog.companion | awk '/versionCode=|versionName=/{print; if (++count == 2) exit}'` reports installed version metadata without clearing data.

Run the Phase II integration and gateway baseline from fresh, pinned Core and Village checkouts using the [existing staging procedure](../operation-unification-phase-2.md#stage-on-nitro). It builds both apps and uses separate loopback ports and databases. The Android check on Nitro uses a full JDK with javac and the provisioned SDK, and runs `bash ./gradlew --no-daemon :app:testDebugUnitTest :app:assembleDebug` from `mobile/android-companion`. Treat that APK as a development build for an isolated device.

For Renaissance, assign the 3.2.0 version code only after confirming the maximum across live, installed, and staged releases. Build the candidate with the existing `build-nitro-release.sh` helper from its reviewed commit. Keep signing material on Nitro. Retain the APK hash, exact source commit, version, certificate digest comparison, and isolated OTA rehearsal results with the candidate. Production activation and OTA publication require separate owner approval.

## Isolated debug APK

The workspace debug APK is compiled from source commit `bf1d7442f0223ee36de364dd260c5f09ec2e9b0a` with package `ai.chernobog.companion`, version `3.1.0-rc.2` and code `13`. Verify its SHA-256 against the [test report](TEST-REPORT.md). Use a separate test device or emulator with `adb install chernobog-mobile-renaissance-debug.apk`. Keep the existing paired S20 FE installation in place. Its production-signed upgrade depends on the verified release inventory, original signing certificate and staged acceptance.
