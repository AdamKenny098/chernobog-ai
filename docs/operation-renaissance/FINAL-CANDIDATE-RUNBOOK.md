# Renaissance final candidate verification

Use the exact Core and Village source revisions in the handover. Core's development branch is `mobile/operation-renaissance-v3.2`. Village's compatible branch is `integration/operation-renaissance-v3.2` at `653de0d0876451eb20bbf7d741d4cf36bc0e55db`. The previous Village revision `2c2c24ab69e49960fe1f9728d39496359f4e573a` is the rollback baseline. Build and verify both candidate checkouts before exposing the new routes together.

## 1. Build, isolated integration and backup

From the reviewed Core checkout on Nitro, use existing authorised checkouts. The commands touch those checkouts and disposable fixture state. Set the two checkout paths and their exact reviewed revisions as local shell variables first.

```bash
(
  set -euo pipefail
  : "${CORE_STAGE:?Set the candidate Core checkout}"
  : "${VILLAGE_STAGE:?Set the candidate Village checkout}"
  : "${CORE_SHA:?Set reviewed Core revision}"
  : "${VILLAGE_SHA:?Set reviewed Village revision}"
  test "$(git -C "$CORE_STAGE" rev-parse HEAD)" = "$CORE_SHA"
  test "$(git -C "$VILLAGE_STAGE" rev-parse HEAD)" = "$VILLAGE_SHA"
  export NEXT_TELEMETRY_DISABLED=1
  for component in "$CORE_STAGE" "$VILLAGE_STAGE"; do
    (cd "$component" && npm ci --no-audit --no-fund && npm run build)
  done
  (cd "$VILLAGE_STAGE" && npm test)
  RENAISSANCE_NATIVE_SMOKE=1 bash "$CORE_STAGE/ops/test-unification-phase2.sh" "$CORE_STAGE" "$VILLAGE_STAGE"
  # Supply only verified, authorised existing SQLite paths.
  # bash "$CORE_STAGE/ops/rehearse-renaissance-nitro.sh" backup "$CORE_DB" "$VILLAGE_LIFE_DB" "$COOKBOOK_DB"
)
```

Record each backup's integrity result and retain private copies with mode 0600. Protect existing Tracker JSON and any configuration and state outside those SQLite files using the established Nitro backup procedure. Check service and manifest evidence against the owner's December 15 snapshot and record any drift. Preserve Turbopack tracing and the Android debug-derived release signing identity as technical debt.

## 2. Reviewed signing and isolated OTA

The owner inventory found server codes 9, 11, 12 and 13, with live manifest code 11 and physical version name `3.1.0-rc.2`. Code 14 is proposed. Obtain an authoritative installed numerical code using an existing on-device inspection capability or an explicit owner-approved alternative evidence standard before signing. Preserve package `ai.chernobog.companion`, the existing key, and the published certificate SHA-256 `2221f420efc9cc5ce7ffd4124c2ab397151ccaafe11f30ba4ca3c1fc267c67ae`. Keep passwords, the signing certificate's private key, and device tokens on their original hosts.

Load the existing signing environment privately on Nitro. For the accepted numerical evidence, set `CONFIRMED_INSTALLED_VERSION_CODE` locally. Set `SIGNED_STAGE` to the exact validated directory printed by the signing helper before running the rehearsal. Use a staging parent outside the OTA web root.

```bash
export ANDROID_HOME="$HOME/unification-dev/toolchain/sdk"
export JAVA_HOME="$HOME/unification-dev/toolchain/jdk"
export ANDROID_BUILD_TOOLS=36.0.0
export PREVIOUS_OTA_MANIFEST="$HOME/chernobog-mobile-updates/updates/latest.json"
export EXPECTED_COMMIT="$CORE_SHA"
export RENAISSANCE_CANDIDATE_CODE=14
bash "$CORE_STAGE/mobile/android-companion/scripts/build-nitro-release.sh"
# After identifying the exact signed stage printed above:
bash "$CORE_STAGE/ops/rehearse-renaissance-nitro.sh" ota "$SIGNED_STAGE" "$(dirname "$PREVIOUS_OTA_MANIFEST")"
```

Keep `chernobog-mobile-14.apk`, `latest.json`, `badging.txt` and the clean checkout SHA as evidence. Verify both cert continuity and each checksum. The rehearsal copies the current manifest and its APK into a private channel, rejects a stale manifest hash, rolls back the copy, and checks the live manifest hash before and after. The printed device-channel directory contains just the checked manifest and APK. The production digest previously observed was `140dd6640df2bf8479f7884c76dc4bc672d199c0aba69b582046fc0378d359ef`.

## 3. Systemd isolation and existing pairing

Build the pinned candidate and previous baseline checkouts first. From Nitro, the following runs baseline, candidate and baseline again in distinct transient **user** units. It exercises real app startup with disposable data and loopback ports. It does not activate production services.

```bash
bash "$CORE_STAGE/ops/rehearse-renaissance-nitro.sh" systemd \
  "$CORE_STAGE" "$VILLAGE_STAGE" "$BASELINE_CORE_STAGE" "$BASELINE_VILLAGE_STAGE"
```

The root-owned production activation helper targets real unit names. Rehearse that exact drop-in and rollback mechanism on a production-equivalent isolated host before approval. The transient user-unit rehearsal is separate evidence. For live auth, use the existing paired app to check a permitted read through its real gateway origin. Record status only. Keep the bearer in its existing secure storage. Candidate-only module checks require the candidate backends through an authorised route that preserves the actual identity authority and owner allowlist. If the current paired origin cannot route to the candidate safely, leave candidate live auth blocked until the approved cutover rehearsal or an approved test route.

## 4. Galaxy S20 FE wireless acceptance

1. Record the current installed version and confirmed code, existing paired status, a known Vault collection and a known owner record. Keep the installation and pairing in place.
2. Serve the checked `device-channel` through a separate approved HTTPS path accessible only to the owner's phone on the existing tailnet. Keep the production endpoint and manifest in place. If no approved isolated HTTPS route exists, the physical OTA gate remains blocked.
3. In the installed app's existing Updates dialog, temporarily select the isolated HTTPS directory. Check for the reviewed candidate, verify the displayed version and approve the Android in-place install prompt. Do not clear storage, re-enrol, uninstall or transfer the APK manually.
4. Open Host Diagnostics and record `3.2.0`, installed code and the observed gateway. Confirm the original app data, same pairing, Vault collection and shared owner character.
5. Exercise navigation and Back in portrait/landscape, enlarged system font, TalkBack, scroll and touch targets. Measure cold start, large lists and reconnect. Verify chat, voice capture/playback, mute and interruption, keyboard behavior and audio stop on leaving.
6. Verify Vault, Character, Quest Log, Inner Circle, Workshop, Trade Hall, Village, diagnostics, Cookbook, and reminders against the candidate routes. Use disposable data for mutations. Check lost connectivity, retry, stale observation labels and recoverability.
7. Restore the normal update channel in Updates and verify the live manifest digest remains unchanged. Record the result of install, any permission prompts, signer compatibility and preserve-data checks. Rolling back the OTA manifest does not downgrade phones that have already installed a higher code.

Production signing continuity for the new package, backend cutover, and any OTA publication remain subject to these passing checks and explicit owner approval.
