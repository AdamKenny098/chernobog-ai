# Operation Unification Phase II

**NOT READY — PRODUCTION BLOCKERS REMAIN.** This branch corrects the identity and progression foundations and has a verified isolated build and smoke route. Complete the production compatibility and native workflow checks before approving a cutover.

This handover supersedes the Phase I instructions for identity, character setup and root deployment. Development branch in both repositories is `integration/operation-unification-phase-2`. The Village implementation is commit `2c2c24ab69e49960fe1f9728d39496359f4e573a`. Pin Core to the exact commit of this handover on the branch. Both Phase I integration branches are preserved.

## Status

| Objective | Result | Remaining |
| --- | --- | --- |
| 1. Unified identity | Core checks a bearer with the existing Overseer device session endpoint on each request; owner-device authorization is centralized at the gateway. Verified valid, invalid, missing, revoked, wrong owner and unavailable authority with fixtures. Phone relay has fixed routes for paired-device and gateway traffic. | Confirm the S20 FE's saved pairing origin and real bearer against the candidate without re-pairing. Rehearse the Phone entry-point cutover if it is the paired origin. |
| 2. Permanent character | Village stores one identity row for the authenticated owner. Native actions and owner-authenticated Village browser sessions share it. The default rules apply, and legacy rows prevent unintended reassignment. | Test the real owner browser and phone after explicitly configuring their access. Review the empty-table assumption immediately before activation. |
| 3. SQLite reliability | Moved debug-state database imports to request time, serialized the legacy Core message migration, coordinated WAL startup, and added disposable build state. Independent-process migration and standard-worker builds passed. | Other legacy routes still have eager persistence imports. Wider runtime concurrency and migration coverage remains. |
| 4. Configuration and discovery | Registry parses listening TCP sockets and process ownership when visible, records declared topology, and reports unknown or stale services. Port 3194 is the host-networked Chernobog Voice container. An optional backup receipt is supported. | Independent systemd user/container observations can be inaccessible to the core account. Backup receipts need an on-host producer and coverage audit. |
| 5. Native Mobile | Added native quest completion, XP, attributes, class confirmation, skill display and unlocking, and today's vitality controls. Existing modules, pairing storage and OTA remain. | Chronicle and social-board workflows, historic vitality, Project Tracker editing and Trade Hall detail/control parity remain. Some legacy screens still open the browser. Physical device verification remains. |
| 6. Diagnostics | Structured host and registry response, port ownership where observable, backup receipt display and an explicit Overseer Nitro status action. An isolated HTTP test verified the action. | Full natural-language diagnostic follow-ups, recent safe error reporting, and complete process and backup coverage remain. |
| 7. Deployment | Stages Core and Village into separate permanent versioned releases and guards the root entry point. Backups and activation receipts are preserved; rollback removes only its drop-ins. | Root cutover was syntax-checked only. No production-equivalent systemd promotion/revert or authenticated live compatibility test. |
| 8. Android independence | Nitro built and tested candidate 3.1.0-rc.2, code 13, with existing headless tooling. Live manifest still reports code 11. | Existing production signing identity, on-device install, and separate publication approval remain. |
| 9. Cookbook | Isolated paired HTTP test passed recipe create, read, update and delete. The separate database remains outside release directories. | Confirm physical UI and production path/backups. |

## Architecture

```mermaid
flowchart TD
  Mobile["Mobile and existing bearer"] --> Entry["Paired HTTPS origin"]
  Entry --> Gateway["Core gateway"]
  Entry --> Identity["Overseer device authority"]
  Gateway --> Identity
  Gateway --> Modules["Overseer, Vault, Project Tracker and Trade Hall"]
  Gateway --> Village["Village and owner progression"]
  Village --> Character["Permanent owner character"]
  Gateway --> Host["Diagnostics and registry"]
  Gateway --> Recipes["Cookbook"]
```

Overseer owns enrollment, token validation, revocation, heartbeat and notification records in its existing SQLite database. Core stores the one explicit authorized device list and routes module requests but does not open or duplicate Overseer's database. Village owns the Life System SQLite database and the single permanent character row. Both interfaces use that row, with the Village browser relying on a separate expiring, signed owner session. Recipes and the diagnostics registry use independent paths owned by Core. Nitro's JDK, SDK and Gradle wrapper build the Android package, with existing production signing and OTA publication separate from compilation.

Read-only production checks found that the Core's mobile session route on 3000 returns 404, while Overseer's session route on 3196 returns 401 for anonymous callers. Phase II uses the existing Overseer session endpoint and never falls back to Core's pairing store. Port 3194 returned OK at its health endpoint and matches the installed voice service's host-network configuration. The three prior SQLite backup files were present and root-owned mode 0600. Their earlier integrity results come from the supplied audit; the unprivileged repeat integrity check could not read them. No production services or data were modified.

## Stage on Nitro

Fill in the reviewed Core SHA before proceeding. The command uses three loopback-only listeners and fresh databases. It exercises paired authentication, default progression, quest replay protection, diagnostics, Overseer status and Cookbook data writes in isolated state.

```bash
(
  set -euo pipefail
  umask 077
  : "${CORE_SHA:?Set reviewed Phase II Core SHA}"
  village_sha=2c2c24ab69e49960fe1f9728d39496359f4e573a
  branch=integration/operation-unification-phase-2
  stage=$(mktemp -d "$HOME/operation-unification-phase2.XXXXXX")
  git clone --single-branch -b "$branch" https://github.com/AdamKenny098/chernobog-ai.git "$stage/core"
  git clone --single-branch -b "$branch" https://github.com/AdamKenny098/chernobog-village.git "$stage/village"
  test "$(git -C "$stage/core" rev-parse HEAD)" = "$CORE_SHA"
  test "$(git -C "$stage/village" rev-parse HEAD)" = "$village_sha"
  export NEXT_TELEMETRY_DISABLED=1
  for component in core village; do
    (cd "$stage/$component" && npm ci --no-audit --no-fund && npm run build)
  done
  bash "$stage/core/ops/test-unification-phase2.sh" "$stage/core" "$stage/village"
  printf 'Staged checkouts: %s\n' "$stage"
)
```

## Checks completed

- Core: two clean production builds at the standard worker configuration succeeded. The build did not create or touch the configured runtime-state sentinel. The independent startup test exercised the same legacy SQLite database from five Node processes and verified the migrated column, preserved row, mobile schema and database integrity.
- Core: 15 targeted tests passed across the gateway, identity, port ownership, backup receipts, Phone relay, existing pairing and phone regressions.
- Village: 43 tests passed and the production build succeeded. Browser guidance resolves the same persisted owner record as the gateway.
- Paired isolated HTTP smoke passed through a separate authority process, including default character state, quest completion and duplicate rejection, Cookbook CRUD, diagnostics and the Overseer host status action.
- Nitro: Android unit tests and release assembly passed. APK metadata confirmed 3.1.0-rc.2, code 13. Disposable signing, isolated OTA publication, stale-manifest rejection and rollback all passed. The rehearsal rechecked that the production manifest hash matched before and after.
- Shell syntax checks passed for the deployment helpers. Production root activation, real bearer compatibility, the full module parity suite and physical Android testing were skipped pending their respective prerequisites.

## Owner-approved production gates

First identify the S20 FE's currently paired HTTPS origin and preserve its enrollment and token. If this origin is Phone, stage its revised relay separately and preserve its legacy voice and owner-memory configuration. Set `CHERNOBOG_UNIFICATION_CORE_ORIGIN` to the verified loopback Core and share the same `CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN` with Core using Nitro's private environment. If another component terminates the paired origin, build the equivalent fixed routing at that existing entry point and verify it before deployment. Keep the existing pairing origin address and Android credential.

Provision the Core and Village private environment files in the Phase I handover plus these changes. Use `CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN` for both Overseer requests and device validation. The explicit owner-device allowlist resides only at the gateway. Configure a separate `VILLAGE_OWNER_BROWSER_KEY` for the Village browser session, and use the existing server-to-server progression credential on each side. The Phase I character ID environment variable is obsolete.

Optional backup receipt uses `CHERNOBOG_UNIFICATION_BACKUP_RECEIPT` pointing to an authorized private JSON file. Its `entries` contain `service`, `checkedAt` (UTC ISO timestamp), `integrity` (passed, failed or unverified), and optional `location`. The collector reports the receipt, and does not probe unrelated filesystem paths or elevate privileges.

Once authenticated verification and rehearsal are ready, independently verify the reviewed deployment helper's SHA-256 after copying it to the root-owned location. Do not execute it from the user-writable checkout as root.

```bash
: "${CORE_STAGE:?Set the pinned and built Core checkout}"
: "${REVIEWED_HELPER_SHA:?Set the independent SHA-256 of the reviewed helper}"
sudo install -o root -g root -m 0755 "$CORE_STAGE/ops/promote-unification-nitro.sh" /usr/local/sbin/promote-unification-nitro.sh
printf '%s  %s\n' "$REVIEWED_HELPER_SHA" /usr/local/sbin/promote-unification-nitro.sh | sha256sum --check
```

After explicit approval, export the Phase I cutover variables for the pinned builds, private environment files and verified live database locations. This helper covers Core and Village only. The Phone entry point needs a separate reviewed and reversible activation if required.

```bash
receipt="/root/unification-phase2-$(date -u +%Y%m%dT%H%M%SZ)"
sudo --preserve-env=CORE_STAGE,VILLAGE_STAGE,CORE_SHA,VILLAGE_SHA,CORE_ENV,VILLAGE_ENV,CORE_DB,VILLAGE_LIFE_DB \
  /usr/local/sbin/promote-unification-nitro.sh promote "$receipt"
```

Activation is provisional. Test the existing phone session, Vault browsing, tracker, Trade Hall, Village, diagnostics and character before accepting it. Run mutating checks with explicit fixture data separately. Rollback keeps user data and retains both installed releases.

```bash
sudo /usr/local/sbin/promote-unification-nitro.sh rollback "$receipt"
systemctl is-active chernobog.service chernobog-village.service
```

## Android release

Use the privately staged SDK and JDK or provision them with the existing SDK setup helper. The signed build requires the existing keystore and local signing environment. See the Phase I handover for signing prerequisites, the candidate directory output, and separate approved publication and recovery procedures. Candidate code 13 is above live code 11. An in-place S20 FE test with the existing signing identity remains mandatory before OTA.

```bash
: "${CORE_SHA:?Set the reviewed Core revision}"
export EXPECTED_COMMIT="$CORE_SHA"
# Supply signing and prior-manifest variables locally as documented in the script.
bash mobile/android-companion/scripts/build-nitro-release.sh
```
