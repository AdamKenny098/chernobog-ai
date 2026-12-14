#!/usr/bin/env bash
set -euo pipefail
umask 077

# Supply trusted archive paths and hashes from the JDK and Android vendors.
: "${ANDROID_HOME:?Set an absolute path for the private SDK directory}"
: "${JAVA_HOME:?Set an absolute path for the private JDK directory}"
: "${JDK_ARCHIVE:?Supply a JDK 21 Linux archive}"
: "${ANDROID_CLI_ARCHIVE:?Supply an Android command-line tools Linux archive}"
: "${JDK_SHA256:?Supply the vendor JDK SHA-256}"
: "${ANDROID_CLI_SHA256:?Supply the vendor command-line tools SHA-256}"
: "${ANDROID_BUILD_TOOLS:?Supply the Android build-tools version used for signing}"

[[ $JAVA_HOME = /* && $ANDROID_HOME = /* && $JAVA_HOME != "$ANDROID_HOME" ]]
[[ $JDK_SHA256 =~ ^[[:xdigit:]]{64}$ && $ANDROID_CLI_SHA256 =~ ^[[:xdigit:]]{64}$ ]]
command -v python3 >/dev/null
command -v tar >/dev/null
printf '%s  %s\n' "$JDK_SHA256" "$JDK_ARCHIVE" | sha256sum --check --status
printf '%s  %s\n' "$ANDROID_CLI_SHA256" "$ANDROID_CLI_ARCHIVE" | sha256sum --check --status
available=$(df -Pk "$(dirname "$ANDROID_HOME")" | awk 'END { print $4 }')
(( available >= 12 * 1024 * 1024 ))
[[ ! -e $JAVA_HOME && ! -e "$ANDROID_HOME/cmdline-tools/latest" ]]
mkdir -p "$JAVA_HOME" "$ANDROID_HOME/cmdline-tools"
tar -xf "$JDK_ARCHIVE" -C "$JAVA_HOME" --strip-components=1
stage=$(mktemp -d "$ANDROID_HOME/cmdline-tools/.stage.XXXXXX")
trap 'if [[ -d "$stage/cmdline-tools" ]]; then mv "$stage" "$stage.failed"; else rmdir "$stage" 2>/dev/null || true; fi' EXIT
python3 - "$ANDROID_CLI_ARCHIVE" "$stage" <<'PYTHON'
import os
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1]) as archive:
    for member in archive.infolist():
        target = archive.extract(member, sys.argv[2])
        mode = (member.external_attr >> 16) & 0o777
        if mode and not member.is_dir():
            os.chmod(target, mode)
PYTHON
chmod u+x "$stage/cmdline-tools/bin/sdkmanager"
mv "$stage/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
sdkmanager="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
"$JAVA_HOME/bin/java" -version
"$sdkmanager" --sdk_root="$ANDROID_HOME" "platforms;android-37.0" "build-tools;$ANDROID_BUILD_TOOLS" platform-tools
