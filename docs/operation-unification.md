# Operation Unification

## Architecture

Android uses the existing paired-device endpoint and its encrypted bearer credential to call `/api/unification/v1/*`. The core validates the bearer against its existing device store, checks the server-side owner device allowlist, and routes requests to fixed loopback APIs. Upstream credentials stay on Nitro. The gateway neither accepts arbitrary upstream URLs from clients nor follows upstream redirects.

Village supplies the agent registry, Project Tracker and Trade Hall summary. Overseer supplies chat and Vault. The separate Village integration branch adds a read-only Character Progression API that reads the existing Life System SQLite database. Cookbook uses its own SQLite file. Diagnostics samples host resources and systemd service state and replaces a private registry snapshot atomically when a registry path is configured.

The mobile integration keeps the previous Overseer, voice, memory and Life System controls accessible during migration. The new gateway views cover the main navigation, recipe CRUD and read-only views. The browser-driven legacy Life System interactions and dedicated voice connection remain to be migrated.

## Audit

| Component | Evidence on Nitro |
| --- | --- |
| Core | System service running from `/srv/apps/chernobog/current`; tailnet HTTPS forwards to local port 3000 |
| Overseer | Separate system service; local port 3196 returns the expected method response for its POST Vault endpoint |
| Village | System service on port 3020; agents and public Trade Hall summary returned 200; tracker required its server key |
| Trade Hall and OTA | Both are running under the user's systemd manager |
| Mobile | Existing pairing, encrypted credential store, browser links, and guarded Windows OTA tooling; mobile development base `7f0e314d186835ccbecd20dade120823939b568b` |
| Build host | Node 22.22.1, 14 GiB RAM and 666 GiB available on root at audit; no Java or sdkmanager on PATH |

## Objective status

| Objective | Status | Evidence and gap |
| --- | --- | --- |
| 1. Central configuration | Implemented on branch | Loopback origins, fixed service definitions, conflict validation, migration mappings and server-only credentials. Live configuration remains pending. |
| 2. Unified gateway | Staging verified | Existing paired credentials and revocation passed; routes use separate upstream credentials. Owner data and all upstream modules still need one integrated live test. |
| 3. Infrastructure registry | Partial | Persists service, listener and container observations. Warns on stale or unregistered units, unreachable upstreams, and missing configured listeners. Port owner resolution and backup inventory remain. |
| 4. Diagnostics | Staging verified in part | Structured host and service data, independent probes and native display built. No automatic Overseer context injection, external connectivity probe or journal detail. |
| 5. Standalone Mobile | Partial | Native gateway views built for the eight named modules. Legacy browser-backed controls and the previous direct voice configuration remain; physical device test pending. |
| 6. Cookbook 0.1 | Staging verified in part | Recipe CRUD and persistence tests passed; the Compose UI built. Test entry, editing and deletion confirmation on the phone. |
| 7. Nitro Android and OTA | Staging verified in part | Nitro compiled the unsigned release and passed debug unit tests. Signing, publish and rollback worked in a separate OTA fixture with a disposable test key. Production signing still needs the existing key. |

The operation lives on the `integration/operation-unification` branch in both repositories. The Village progression endpoint is `c2a20a41063301e2170007aa3f36e870701b7c41`. This core handover ships with the reviewed integration commit. Branches remain unmerged.

## Nitro configuration

Add only the required values to each service's existing private environment configuration during an approved cutover. Preserve the existing core data directory and mobile device registry. Read credentials from the server's existing secret store or provision them locally. Confirm local upstream bindings again before promotion.

| Core variable | Value |
| --- | --- |
| `CHERNOBOG_UNIFICATION_OWNER_DEVICES` | Comma-separated enrolled owner device IDs from the existing owner device list |
| `CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN` | `http://127.0.0.1:3196` after confirming the deployed binding |
| `CHERNOBOG_UNIFICATION_OVERSEER_TOKEN` | Existing Vault owner bearer, stored server-side |
| `CHERNOBOG_UNIFICATION_VILLAGE_ORIGIN` | `http://127.0.0.1:3020` after confirming the deployed binding |
| `CHERNOBOG_UNIFICATION_VILLAGE_TOKEN` | Existing Village tracker bearer |
| `CHERNOBOG_UNIFICATION_VILLAGE_PROGRESSION_TOKEN` | Dedicated progression bearer shared with Village |
| `CHERNOBOG_UNIFICATION_COOKBOOK_FILE` | Absolute private state path for a separate cookbook SQLite database |
| `CHERNOBOG_UNIFICATION_REGISTRY_FILE` | Absolute private state path for the latest registry JSON snapshot |

On Village, configure `VILLAGE_PROGRESSION_KEY` and set `VILLAGE_PROGRESSION_CHARACTER_ID` to the owner's existing character UUID on the server. Keep `VILLAGE_LIFE_DB` pointing to the existing state. The API opens it read-only. Where multiple character profiles exist, confirm the owner profile before selecting it. Neither the Android app nor its users enter a character ID or service credential.

Keep the new state files in a private directory writable by the core service account and start with umask 0077. Existing services keep their names and ports. For new modules, document the owning unit, loopback bind and port, dedicated state directory, and safe health path before registration. Diagnostics omits journal text and container metadata, and reports unavailable user systemd, Docker and temperature sources when the core has no access to them.

## Stage on Nitro

Copy the two reviewed commit SHAs from GitHub after branch publication. This block builds isolated releases. It creates a new test state directory and checks the public health endpoint, the private gateway's authentication boundary, and the Village progression authentication boundary. It does not import owner state.

```bash
(
  set -euo pipefail
  umask 077
  : "${CORE_SHA:?Set reviewed core commit SHA}"
  : "${VILLAGE_SHA:?Set reviewed Village commit SHA}"
  branch=integration/operation-unification
  stage=$(mktemp -d "$HOME/operation-unification-stage.XXXXXX")
  test "$(node -p 'process.versions.node.split(".")[0]')" -ge 22
  df -h "$stage"
  for port in 3300 3320; do
    if ss -H -ltn "sport = :$port" | grep -q .; then
      printf 'Staging port occupied: %s\n' "$port" >&2
      exit 1
    fi
  done
  git clone --single-branch -b "$branch" https://github.com/AdamKenny098/chernobog-ai.git "$stage/core"
  git clone --single-branch -b "$branch" https://github.com/AdamKenny098/chernobog-village.git "$stage/village"
  test "$(git -C "$stage/core" rev-parse HEAD)" = "$CORE_SHA"
  test "$(git -C "$stage/village" rev-parse HEAD)" = "$VILLAGE_SHA"
  mkdir "$stage/test-data"
  export CHERNOBOG_DATA_DIR="$stage/test-data" NEXT_TELEMETRY_DISABLED=1
  for component in core village; do
    (cd "$stage/$component" && npm ci --no-audit --no-fund && npm run build)
  done
  (cd "$stage/core" && node --test tests/unification.test.mjs && node_modules/.bin/tsx --test tests/unification-pairing.test.ts)
  (cd "$stage/core" && exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3300) >"$stage/core.log" 2>&1 &
  core_pid=$!
  export VILLAGE_PROGRESSION_KEY="$(openssl rand -hex 32)"
  (cd "$stage/village" && exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3320) >"$stage/village.log" 2>&1 &
  village_pid=$!
  trap 'kill "$core_pid" "$village_pid" 2>/dev/null || true' EXIT
  curl -fsS --retry 20 --retry-connrefused --retry-delay 1 http://127.0.0.1:3300/api/unification/v1/health
  test "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3300/api/unification/v1/diagnostics)" = 401
  test "$(curl -s -o /dev/null -w '%{http_code}' --retry 20 --retry-connrefused --retry-delay 1 http://127.0.0.1:3320/api/progression)" = 401
  printf '\nStage logs: %s\n' "$stage"
)
```

## Approved Nitro production cutover

The current core and Village services use ports 3000 and 3020. The optional promotion helper preserves both bindings. It takes consistent SQLite backups, snapshots the existing systemd definitions and activates a new drop-in per service. The helper is syntax-checked only. The real cutover remains pending approval.

Use the built and reviewed staging checkout paths from the previous section. Set these variables on Nitro first.

| Shell variable | Required value |
| --- | --- |
| `CORE_STAGE`, `VILLAGE_STAGE` | On-host staged checkout paths with successful production builds |
| `CORE_SHA`, `VILLAGE_SHA` | Reviewed Git SHAs, one per checkout |
| `CORE_ENV`, `VILLAGE_ENV` | Root-owned mode 0600 files containing the new server-side configuration only |
| `CORE_DB`, `VILLAGE_LIFE_DB` | Verified live paths for the existing Chernobog SQLite and Village Life System SQLite |

```bash
receipt="/root/unification-$(date -u +%Y%m%dT%H%M%SZ)"
sudo --preserve-env=CORE_STAGE,VILLAGE_STAGE,CORE_SHA,VILLAGE_SHA,CORE_ENV,VILLAGE_ENV,CORE_DB,VILLAGE_LIFE_DB \
  bash "$CORE_STAGE/ops/promote-unification-nitro.sh" promote "$receipt"
```

The helper checks loopback health and rejects anonymous diagnostics. After it returns, test the existing paired device, Overseer, Vault, Project Tracker, Trade Hall, diagnostics, Character Progression and recipe CRUD. Keep the staged Village release at its approved path while running it. The cutover leaves the current symlink and prior drop-ins in place.

If the phone checks fail, use the same receipt path.

```bash
sudo bash "$CORE_STAGE/ops/promote-unification-nitro.sh" rollback "$receipt"
systemctl is-active chernobog.service chernobog-village.service
```

Rollback removes the two new drop-ins and restarts the previous releases. SQLite backup restoration is a separate recovery decision. Retain the recipe database if any new recipes were created during verification.

## Windows Android debug verification

```powershell
$branch = "integration/operation-unification"
if (!$env:CORE_SHA) { throw "Set CORE_SHA to the reviewed core commit SHA." }
git clone --single-branch --branch $branch https://github.com/AdamKenny098/chernobog-ai.git chernobog-unification-test
if ($LASTEXITCODE -ne 0) { throw "Clone failed." }
Set-Location chernobog-unification-test
if ((git rev-parse HEAD).Trim() -ne $env:CORE_SHA) { throw "Unexpected commit." }
Set-Location mobile/android-companion
.\gradlew.bat testDebugUnitTest assembleDebug
if ($LASTEXITCODE -ne 0) { throw "Android verification failed." }
```

A debug APK uses a different signing identity from the production package. Use a disposable device or emulator and back up any data before changing an existing installation. Use a validated, production-signed release to test an in-place upgrade on the S20 FE.

## Nitro Android release staging

`mobile/android-companion/scripts/setup-nitro-sdk.sh` accepts trusted local Linux JDK and Android CLI archives with their SHA-256 values, installs into the supplied private directories, and installs the SDK platform and build-tools package. SDK Manager prompts if a required SDK license has not already been accepted.

`mobile/android-companion/scripts/build-nitro-release.sh` checks the exact commit, runs release tests and APK compilation, signs with the existing key, verifies ZIP alignment and signing continuity against the previous OTA APK and manifest, and writes a candidate APK and compatible manifest outside the OTA root. See its required environment variables at the top of the script. Store signing passwords locally and supply them only in the build environment. Restore the previous manifest atomically if a later approved publication must be withdrawn. Android disallows a normal in-place downgrade to a lower version code, so devices already updated need a corrected higher version code.

## Checks run

- Nitro: both Next.js production compilations passed. Isolated HTTP smoke returned gateway health, rejected anonymous diagnostics and progression, and returned level 2 / 150 XP from the staging Life System fixture.
- Core: five Unification tests, three phone/stream regression tests and the existing device enrollment/revocation integration test passed.
- Village: 41 existing tests passed. A paired loopback device reached the staging Village registry, Character Progression, diagnostic registry and Cookbook CRUD through the built core gateway.
- Windows: Android debug unit tests and APK compilation passed. The first launcher attempt could not write to the existing Gradle cache. The staging build used a separate writable cache and the existing dependencies.
- SDK: verified the JDK archive against its vendor SHA-256 and the Android tools archive against the official repository index. Installed Android API 37.0 and Build Tools 36.0.0 privately on Nitro. The Gradle wrapper is pinned by its published distribution hash.
- Nitro Android: debug unit tests and unsigned release APK build passed. An isolated rehearsal built and signed a candidate with a disposable test key, verified the fixture signing chain, published and rolled back the fixture manifest, and rejected a stale manifest hash. The production manifest hash matched before and after the rehearsal.
- Candidate version is 3.1.0-rc.1 (code 12), above the observed OTA version 3.0.0-rc.1 (code 11).

## Approved OTA publication and rollback

Use the compatible candidate produced by `build-nitro-release.sh`. Record the current production manifest SHA-256 during release review. Run on Nitro as the OTA service account after explicit approval and an in-place phone test. The publisher validates both APK hashes and signing identity, coordinates with the Windows publisher lock, keeps the previous manifest, and swaps the new manifest atomically.

```bash
: "${APPROVED_STAGE:?Set the validated candidate directory}"
: "${REVIEWED_OTA_MANIFEST_SHA:?Set the reviewed current manifest SHA-256}"
: "${ANDROID_HOME:?Set the staged or permanent Android SDK directory}"
export ANDROID_BUILD_TOOLS=36.0.0
bash mobile/android-companion/scripts/promote-nitro-ota.sh publish \
  "$APPROVED_STAGE" "$HOME/chernobog-mobile-updates/updates" "$REVIEWED_OTA_MANIFEST_SHA"
```

To withdraw that release, use the SHA-256 from the successful publication. Already-updated devices still require a newer corrected release.

```bash
: "${PUBLISHED_OTA_MANIFEST_SHA:?Set the published manifest SHA-256}"
bash mobile/android-companion/scripts/promote-nitro-ota.sh rollback \
  "$APPROVED_STAGE" "$HOME/chernobog-mobile-updates/updates" "$PUBLISHED_OTA_MANIFEST_SHA"
```

## Owner actions

1. Review the two integration branches and authorize merge separately from production promotion.
2. Select the existing owner device and, if multiple profiles exist, the intended Village character. Keep the IDs and upstream credentials in Nitro's private configuration.
3. Approve a production-signed S20 FE test, using the existing Android signing key on your side. Approve OTA publication separately after the in-place test passes.

Project tracker registration draft: Operation Unification is in development and ready for integration review. Its next milestone is one paired S20 FE passing the module and upgrade checks through the approved Nitro gateway.

## Remaining verification

- End-to-end owner configuration and physical Android testing require an approved private staging setup or production cutover.
- Registry discovery covers systemd units, names of visible Chernobog containers and listening TCP port numbers. Per-port ownership, arbitrary process discovery, dependency health and backup inventory still need work.
- The diagnostic API is available to authenticated owners. Automatic Overseer use of diagnostic context remains pending.
- The gateway readiness endpoint reports configured upstreams. The diagnostic probes report reachability separately.
- Character Progression is read-only. The legacy quest, relationship and guidance controls still use their existing paths.
- Nitro has the staged SDK and JDK. A reviewed Gradle dependency-verification baseline and the existing production signing setup remain. The release script validates a candidate without publishing it.
- Publish or merge only after owner review and approval.
