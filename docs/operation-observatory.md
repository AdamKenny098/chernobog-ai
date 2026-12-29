# Operation Observatory — Chernobog Mobile 3.4.0

Development only. Budget €0. No production deployment or OTA authorization.

## Final remediation — 2026-12-29 (current acceptance state)

The owner directly tested commit `5dab504673f60d7f529135c15db51094d32dcc09` in a clean Nitro isolated checkout: Linux 13/13, Node 43/43, zero skips; Python 3.14.4, Node v22.22.1. Earlier Android 26/26 and lint zero errors were local build evidence. Nitro owner also reported:

- UID 999/GID 981, CapEff 0, NoNewPrivileges enabled; ProtectHome=yes, ProtectSystem=full. Existing gateway ReadWritePaths: /var/lib/chernobog, /srv/storage/chernobog, /srv/apps/chernobog/current/.next/cache. Existing ReadOnlyPaths: /srv/apps/chernobog/current.
- /srv/storage is writable by File Browser; previous candidate managed root and private state directory absent. **Retire /srv/storage/observatory permanently as the managed root.** New fixed candidate /srv/chernobog-observatory is outside the shared mount; root-owned non-writable /srv ancestry plus gateway-owned 0700 root required. Private state remains /var/lib/chernobog-observatory-state (0700). No directory created or live configuration changed.
- /dev/nvme0n1 SMART PASSED; /dev/sda unavailable. This is a manual observation, not an installed collector receipt. Proposed exact read-only NVMe device grant reviewed separately; no gateway block access or broader capability.
- Homelab and Trade Hall backup jobs successful. Homelab script /usr/local/sbin/homelab-backup.sh references RESTIC_REPOSITORY, RESTIC_PASSWORD, RESTIC_PASSWORD_FILE and --exclude; no EnvironmentFiles reported. Trade Hall user unit chernobog-trade-hall-backup.service, working directory /home/omen/chernobog-trade-hall. Actual backup method/coverage/restore evidence still missing. Do not inspect or disclose credential values.
- Foundry configured source branch infrastructure/operation-foundry was 12 commits behind 5dab504; zero ahead. No request until the exact reviewed candidate is reachable in that branch. Preserve production release source until review.

### Implemented remediation

- Dedicated Files root /srv/chernobog-observatory, explicit shared storage/application path restriction, trusted parent and state ancestry; stable API root ID retained. Review-only gateway drop-in adds only two private writable paths and two reviewed read-only paths; all feature flags set to 0. No changes to existing sandbox, identity, capabilities, Docker socket or existing services.
- Separate hardened status-only Trade Hall user-manager publisher/timer, fixed omen identity and unit names, fresh root-owned receipt; no backup invocation, home access, raw configuration, or coverage claim. Fails unavailable if user manager is inaccessible.
- V2 backup evidence separates exact snapshot/artifact identity, membership evidence, verified datasets and checksum-matched isolated recovery. V1 declarations do not establish recovery. Local bounded Restic membership projection reports only dataset counts; reviewed comprehensive manifest and actual restore remain required. Manual receipt validator/publisher rejects unknown fields and does not execute backups or access repositories. No receipt fabricated.
- SMART review-only drop-in grants at most /dev/nvme0n1 read-only after owner review; unchanged default DevicePolicy=closed. If unavailable, do not expand permissions. All new Observatory collectors protected from management grants.
- Non-installing manifest review bundle and installation/rollback runbook. No root install, service restart, production activation or OTA.
- Local tests: 44/44 Node entries passed; Python 14 fixtures passed and 3 Linux-only unprivileged cases skipped (17 total); Android offline testDebugUnitTest/assembleDebug/lintDebug succeeded, 26/26 JVM tests, lint 0 errors/37 warnings/1 hint, debug APK SHA-256 69DA3928EC01BC015AEFD22AF20BFC435ECC3C43830CE3EE9118983BDC0BF225. Prior Nitro kernel results cover only 5dab504; this new commit requires a fresh isolated fixture run.

### Gates for Nitro acceptance

| Gate | State |
|---|---|
| Baseline host identity, negative unauthenticated requests, 5dab504 Linux and Node | Owner-reported PASS; preserve evidence |
| Exact paired owner authorization and disposable revocation | OPEN |
| New candidate Linux 17/17 and Node 44/44, Android physical regression | OPEN |
| Dedicated root/state creation, exclusive ownership, effective namespace rights, protected resources | Staged design; actual approval and verification OPEN |
| Controlled app mutations, broker isolation/deny-all then fixture grants | OPEN |
| Trade Hall live receipt and SMART collector under approved sandbox | OPEN |
| Exact snapshot membership/coverage, isolated checksum restore | OPEN |
| Foundry source ancestry reconciliation | OPEN; no build requested |
| Production backend/OTA approval and S26 physical acceptance | NOT authorized |

The complete acceptance and deployment review procedure is [observatory-remediation-acceptance.md](observatory-remediation-acceptance.md). Older audit blocks are historical only. Existing limitations (bounded search/transfers, on-demand thumbnails, metadata-only logs, recursive purge limitation) are still recorded. This is a candidate for isolated Nitro acceptance, not a fully verified production release.

## Historical phase tracker (2026-12-29, superseded by current gates)

| Phase | Status | Acceptance evidence required |
|---|---|---|
| 0 — audit and reconciliation | Partial | Owner-reported Nitro baseline accepted; actual paired gateway, valid owner auth, revocation, effective namespace permissions, coverage/restore still open |
| 1 — authority | Partial, fixture verified | Existing paired owner gateway, server-side owner allowlist, fixed read grants, opt-in and lockdown; live revocation and mutations still open |
| 2 — discovery and registry | Partial, fixture verified | Nitro adapter, bounded fixed systemd/ss/lsblk observations, per-device cache, Docker receipt ingestion and proposed periodic collector; host deployment and durable registry open |
| 3 — files | Partial, native build and policy fixtures verified | Descriptor-relative owner-gated read/write, bounded recursive search and sizing, resumable transfer UI, audit/recycle/ZIP. Changed Linux tests, effective namespace and exclusive-root verification open; recursive purge remains limited |
| 4 — services | Partial, fixture verified | Exact observed unit details; bounded persistent observations/transitions; independently gated management gateway and root-owned broker source with empty deny-all policy. Exact grant discovery, native controls, sampled container history, safe inspection, live journal event metadata. Live broker/allowlist and reviewed raw log publisher remain open |
| 5 — storage/backup | Partial, receipt fixture verified | Disk/partition/device state, bounded logical directory size, optional SMART receipt publisher, fixed homelab timer/job observations and recovery receipt parser. Live SMART/Trade Hall monitoring, coverage and restore remain pending |
| 6 — Android | Partial, native build verified | Native green Command Centre, service details, disk/network/backup inventory and locked Files roots; native browsing, file mutations, resumable transfer and confirmed service controls; physical device regression pending |
| 7 — integration | Partial | Local debug assemble and JVM regression passed; host security and Foundry development/staging still open |
| 8 — RC | Pending | Foundry development/staging receipts for exact reviewed commit; owner review and separate explicit production approval |

## Nitro verified baseline — owner evidence, 2026-12-29

Reviewed commit `577d59b01950e3afded7d34f24836880a70acc41` was directly tested by the owner: Python/Linux 10/10, Node 35/35, Android 25/25, lint zero errors. Reader and writer kernel fixtures, management broker policy, and Docker inventory passed. Ports 3000/3192 rejected missing and invalid credentials (401); 3196 was unrelated (404). Gateway UID 999, GID 981, zero effective capabilities, NoNewPrivileges enabled. Homelab and Trade Hall jobs succeeded; coverage and isolated restore are not established. The actual paired gateway, known-good owner authorization, disposable revocation, effective managed-root permission and isolation, deployed privilege boundaries, and controlled application-level mutation checks remain open. No need to repeat unchanged baseline checks. The Linux reader fixture initially failed under umask 0002 and passed under 077; explicit chmod 0600 files/0700 directories now removes fixture dependency without weakening production policy. Locked dependencies and better-sqlite3 were installed/rebuilt only in the isolated audit checkout.

## Baseline
Observatory head `25bff5295680ae8b0b64ffbaf5b859ad5b58739f` has two capability commits since common ancestor `8f2d2817c4795f3fdeb987511c03906125e82557`. Foundry head `a24cd18a4c83f2a0627d08a28a6c7fce2903d058` adds only the Vault 098 hatch graphic. The reconciliation merge preserves both histories. 3.3.2 wireless installation was reported physically verified by the owner; not independently re-tested here.

## Release gates (all open until documented evidence)
- [ ] Live missing/invalid/revoked credential rejection and valid owner access
- [ ] Effective gateway namespace browse-root permissions; protected resources inaccessible
- [ ] Backup coverage verified and isolated restore demonstrated
- [ ] Unauthorized mutations rejected and exact manageable resources confirmed
- [ ] Device revocation enforced
- [ ] Android regression tests and development/staging Foundry receipts
- [ ] Reviewed backend deployment plan, rollback plan, exact RC commit reachable by Foundry
- [ ] Explicit owner production approval, then wireless OTA, then S26 acceptance

No weakening of systemd protections, shell endpoint, unrestricted Docker access, or secret exposure. Existing File Browser and network infrastructure are untouched. Do not mark live gates complete using fixture results.

## Isolated acceptance (2026-12-28)

- Node v24.20.0: 14 test-runner entries passed (5 new Observatory tests, existing 8 capability assertions counted as one entry, 8 gateway tests including 1 new Observatory integration test).
- Command: `node --test --test-isolation=none lib/observatory/capabilities.test.mjs lib/observatory/authority.test.mjs tests/unification.test.mjs`.
- Direct Git transport is blocked in this workspace; exact branch files obtained through the GitHub connector, tested locally with the existing installed SQLite dependency. Linux command execution and Android build not verified.
- New read-only gateway endpoints are disabled by default; deployment configuration would require `CHERNOBOG_OBSERVATORY_ENABLED=1`. No privileged commands, Docker socket access, filesystem access or mutations added. Container and backup adapters report unavailable, not empty or verified.
- See [host diagnostic procedure](observatory-host-audit.md) for all outstanding host evidence. Do not execute it as a production deployment.

## Additional isolated acceptance

- 21 Node test-runner entries passed (includes the original eight capability assertions and existing gateway regression suite): `node --test --test-isolation=none lib/observatory/*.test.mjs tests/unification.test.mjs`.
- Files endpoint exposes an unverified root projection only; logical candidate /srv/storage/observatory was selected provisionally to avoid treating all File Browser storage as safe. It is not created or enabled. Path policy is not a filesystem resolver or evidence of confinement; no file content or administrative mutation is exposed.
- Backup receipt reader requires explicit configuration pointing to /var/lib/chernobog-observatory/backup-receipt.json, root-owned non-writable parent directories and root-owned regular non-writable receipt. Receipt must have version 1, observedAt, and jobs array (id, lastRun, nextRun, outcome, coverage, optional recovery). Recovery requires a passed isolated restore, dated evidence ID, exact backupRunAt matching the job lastRun and complete coverage in recovery.datasets. Fixture results are not Nitro evidence; no publisher installed.
- Reconstructed exact Android sources in an isolated workspace; cached Gradle 9.6.0 failed before compilation with native-platform.dll initialization error even offline. Android baseline, regression, native UI and Foundry RC remain open. No version bump or release requested.

## Service detail acceptance

- 24 Node test-runner entries passed (includes the original eight capability assertions and existing gateway regression suite): `node --test --test-isolation=none lib/observatory/*.test.mjs tests/unification.test.mjs`.
- Service detail accepts only exact names in the observed registry and fixed properties, uses no shell, limits output/time/concurrency, and ignores environment/command data. CPU time is cumulative, not CPU utilization. No management commands or logs added; Linux execution remains unverified.

## Native Command Centre acceptance — continuation

- Reconstructed exact Android branch sources and recovered Gradle 9.6.0 with isolated writable GRADLE_USER_HOME and shared read-only dependency cache. Offline :app:testDebugUnitTest :app:assembleDebug succeeded after removing reconstruction-only .b64 files. Kotlin daemon access was denied by local sandbox, but compiler fallback succeeded.
- 24 JVM tests passed (22 existing and 2 new route-validation tests); debug APK SHA-256 B64B291CFFEA4B4786944D6017BDFAEDCAFAC25C56AAE7BF9D431F5A4228E9A7. This is a local debug build, not a Foundry receipt, signed production release or physical acceptance.
- System retains legacy telemetry/settings/diagnostics and links to native Observatory Command Centre and Files. Modules includes Files. Home, Overseer and primary navigation unchanged. New route construction rejects traversal and non-service suffixes. Root projection displays restricted/unverified states, not fabricated access. No administrative action buttons enabled.

## Docker inventory acceptance — continuation

- 26 Node test-runner entries and 2 Python collector fixture tests passed. The Node reader accepts only a fixed root-owned receipt path (`/var/lib/chernobog-observatory/docker-receipt.json`), limits schema/bytes/rows, rejects stale/future/invalid/duplicate entries, and returns only explicit metadata and resource readings. Enable ingestion only via `CHERNOBOG_OBSERVATORY_DOCKER_RECEIPT` pointing to that exact path.
- Proposed root-owned one-shot publisher uses fixed Docker ps/stats read-only CLI arguments, no request endpoint, no client commands, no shell, and no gateway Docker socket access. Bounded unit and timer are source files only: not installed or started. Docker CLI and systemd sandbox behavior on Nitro remain unverified. Root collector code/install location must be reviewed and protected against modification before activation. Container control remains locked.

## Files reader, service history and management broker acceptance — continuation

- 32 Node test-runner entries passed (includes the original eight capability assertions and existing gateway regression suite): `node --test --test-isolation=none lib/observatory/*.test.mjs tests/unification.test.mjs`.
- Python fixture suite: 6 tests passed, 1 Linux-only unprivileged openat2 test skipped on Windows (`python -m unittest discover -s deploy/observatory -p 'test_*.py'`). No claims of actual Linux confinement or broker execution. No helpers deployed.
- Files read flag `CHERNOBOG_OBSERVATORY_FILES_READ_ENABLED=1` is separate from master enable. Root projection unlocks only after successful root metadata probe. Fixed root, path validation twice, Linux openat2 beneath root/no symlinks/no child mount crossing, non-root private service-owned managed root; rejects nonregular and multiply linked files, bound listing 400 entries/2000 scanned, 32 KiB UTF-8 previews and 256 KiB downloads. Managed content must be independently reviewed for credentials/state and isolation from other writers. Filename filtering alone cannot prove content safety. No file mutations or large transfers exposed. Read helper must be installed as root-owned non-writable reviewed source at /opt/chernobog-observatory/files_reader.py; no install performed.
- Native Files lists restricted roots and allows navigation, list/grid, current-folder search, sorting, previews and limited download via Android document picker. Download is cancellable at the coroutine/UI level (transport timeout still bounds in-flight request); not a resumable streaming transfer. Service screen displays persistent sampled state observations/transitions only, not continuous uptime. Optional `CHERNOBOG_OBSERVATORY_HISTORY_DB=/var/lib/chernobog-observatory-state/history.sqlite` requires dedicated service-owned mode-0700 directory and mode-0600 DB.
- Management gateway POST requires master flag, independently enabled `CHERNOBOG_OBSERVATORY_MANAGEMENT_ENABLED=1`, active paired owner, exact observed target, and broker approval. Proposed Unix socket root broker independently verifies peer UID and root-owned exact resource/action policy; default example empty (deny all), critical systemd services protected, Docker targets full IDs, no shell or Docker socket access in gateway. Root-private bounded durable requested/outcome audit, exclusive mutation lock, no automatic retry; timeout is uncertain. No native administrative buttons exposed and no target grants or units installed. Review exact unit/container privileges and broker systemd restrictions before any activation.
- Latest Android offline `:app:testDebugUnitTest :app:assembleDebug :app:lintDebug` with in-process Kotlin compilation succeeded: 25 JVM tests passed, 0 failures/errors; lint 0 errors, 36 warnings, 1 hint. Debug APK SHA-256 2E883A37343EB8FDE90E5E714832A7934B6010828957647BB3CA96065215B34D. Local debug build only — no version bump, Foundry receipt, production release or physical acceptance.

## Staged Files write authority — continuation

- Python suite: 7 fixture tests passed, 2 Linux-only unprivileged kernel integration cases skipped. Node suite remains 32 entries passed; latest Android build unaffected by staged writer. Writer is a library only, no executable entrypoint, no gateway dispatch, no production deployment or flag.
- Staged operations: bounded 256 KiB UTF-8 atomic create/edit with expected SHA-256, small binary upload, directory creation, no-overwrite rename/move, protected subtree scan, recycle with recoverable ID recorded before mutation, restore without collision, explicit matching-ID purge of a file or empty directory only, recycle projection, ZIP creation bounded to 16 MiB source / 2000 nodes. No recursive permanent removal, archive extraction, large-directory streaming, multi-select mutation UI or atomic edit integration exposed.
- Writer requires a verified unprivileged reader and a separate private same-user audit directory, uses descriptor-relative openat2/renameat2 and no overwrite fallback, serializes mutations via nonblocking audit lock, fsyncs requested/result records without storing file contents, and returns uncertain on potentially partial effects. The audit and move/recycle implementation must be tested on unprivileged Nitro fixtures including link/mount/rename races, restore collisions, disk-full and interruption before exposing any gateway write operation. Exclusive writer and sensitive-content isolation are mandatory; current File Browser mount does not prove that condition. No native mutation buttons or actual filesystem changes were made.

## Native write and management integration — 2026-12-29

- Node regression: 35 test-runner entries passed (includes the original eight capability assertions and existing gateway integration suite). Python: 8 fixture tests passed, 2 Linux-only reader/writer cases skipped on Windows. The skips are outstanding host evidence, not successful Linux tests.
- File mutation gateway is owner-only and disabled unless master, read AND write flags are enabled. Bounded exact schemas and independent actor assignment, maximum body 384 KiB, content 256 KiB, total body read deadline 5s, at most four concurrent parsers, one writer helper at a time; trusted fixed helper path and non-root private state. New write helper uses isolated Python, verifies root-owned source paths, and has no shell or arbitrary path override. Linux execution and audit durability under interruption are unverified.
- Native Files now exposes create folder/text, text edits with revision hash, bounded Android document-picker uploads, rename/move, ZIP, multi-select recycle, recycle listing/restore and explicitly confirmed permanent purge of supported items. Controls appear only when root projection reports writable; mutations stop on uncertainty, refresh manually and never automatically restart services. Large streaming/resumable uploads/downloads, true transfer progress, visual thumbnails, recursive permanent purge, global search and directory size are still unimplemented.
- Broker description obtains exact resource/action grants from trusted root policy; no mutation for descriptions. Native service/container details offer only granted actions with confirmation; unknown/failed outcomes require a refresh, never auto-retry. Safe systemd properties, no raw config/environment/log output. Container detail uses exact full ID from the receipt, not a user-controlled command. Broker policy defaults to deny all. Raw/live logs, Docker dependency/config/history, measured systemd interval CPU usage and disk health remain outstanding.
- Offline Android :app:testDebugUnitTest :app:assembleDebug :app:lintDebug succeeded: 25 tests, 0 failures, lint 0 errors/36 warnings/1 hint. APK SHA-256 C62D8A02E5978D3A74A969E26DACB95C0C7B4023564AF13A120932A8AB85C31D. Debug build only. No production signing, version reservation, release request or host deployment; no physical validation.
- Next: use the consolidated host runbook to collect live gateway authorization and namespace evidence, test isolated Linux fixtures, verify backup coverage and demonstrate a scratch restore, review staged deployment and exact grants, then resolve findings. Review missing features before calling the candidate full. Foundry development request only after the reviewed exact commit is reachable from its configured source branch. No production or staging publication requested.

## Final-development continuation — 2026-12-29

- Files: bounded descriptor-relative managed-root search and folder logical size (up to 400 results / 2000 inspected entries, omitted protected names, explicit partial status); revision-bound 256 KiB chunks for file reads; native resumable download while the screen remains active (1 GiB cap, byte progress, pause/discard, private cache, explicit Android destination). Image thumbnail on explicit request for supported PNG/JPEG/WebP up to 256 KiB / 8MP, sampled to 512px; not automatic grid thumbnails.
- Large uploads: server-side owner-bound ID, exact byte checkpoints, 256 KiB chunks, 1 GiB per transfer, two concurrent staged-session slots, minimum free-space reserve, private hidden staging, final SHA-256, atomic no-overwrite publication and audit for each operation. Native picker, source checksum, session ID, pause/resume with the same source, acknowledged progress and explicit staging cancellation. Reconcile uncertainty; do not retry an uncertain final publication. Session metadata is hidden from normal browsing; interrupted begin/finish may require owner-reviewed orphan reconciliation. The independent `CHERNOBOG_OBSERVATORY_LARGE_UPLOAD_ENABLED=1` is disabled by default and requires the existing read/write gates. No live session created.
- Services: opt-in refreshable/polling journal event timestamps and severity only, exact observed unit, bounded subprocess and no raw messages or credentials. `CHERNOBOG_OBSERVATORY_JOURNAL_METADATA_ENABLED=1` is separate and disabled by default. Raw log messages and arbitrary config remain excluded because an audited redacted source has not been established; no journal membership or permissions modified.
- Docker: collector's fixed-format inspect projection adds health check state, restart count/policy and start time; no inspect environment, mount sources, labels, secrets or command. Existing receipt freshness gates apply. SQLite bounded sampled CPU/memory/container-state history with derived transitions, not continuous monitoring. No collector installed; live inspect cost and systemd sandbox must be validated.
- Storage: lsblk operational state is not SMART. Optional fixed root-owned SMART publisher reads only discovered physical sd/nvme device names, projects pass/fail/unavailable, no serial/model or raw output. New receipt fixed at /var/lib/chernobog-observatory/storage-health.json and fresh within one hour. Units proposed only; their default device access is closed, with no grant until exact read-only device and collector constraints reviewed. If smartctl is absent or not measurable, report unavailable. No installation or hardware access performed.
- Backup: direct fixed systemd properties for homelab-backup service/timer separate from trusted coverage/recovery receipts. User-level Trade Hall status not available from gateway yet, no claim of verified backup recovery. Owner evidence of successful jobs retained above.
- Outstanding scope caveats: upload/download are capped 1 GiB, scan is bounded (not a complete index for arbitrarily large trees), no native directory transfer larger than existing bounded ZIP, no automatic grid thumbnails, no recursive permanent purge, raw secure log-message publisher and full Docker dependencies/continuous monitoring still outstanding. Do not mark the entire specification complete. Host-side gates remain mandatory.
- Fresh isolated tests: 43/43 Node test-runner entries passed (includes the original eight capability assertions and existing gateway integration suite); 10 Python fixture tests passed, 3 Linux-only unprivileged kernel integration tests skipped on Windows (13 total). Final offline Android :app:testDebugUnitTest :app:assembleDebug :app:lintDebug passed: 26 JVM tests, 0 failures, lint 0 errors/37 warnings/1 hint; debug APK SHA-256 2A06AFA624C6088D3C51B5EBCED725938028224568E8E173A9540D6E7C358EFA. Local debug build only, not a Foundry receipt or physical device acceptance. Prior host verification is not a result for the new commit. No production service changes, signed APK, Foundry request, source branch configuration change or OTA.

## Production phone relay hotfix — 2026-12-29

- Restricted 3.4.0 OTA (version code 21) was published and installed on the S26; nested Observatory routes then produced the phone core's unrelated 401, despite the separate Core gateway rejecting invalid credentials correctly. Existing enrollment is not presumed expired.
- Root cause: deployed phone relay matcher only recognized a single module name and an optional UUID. Source-only correction: explicit nested Observatory endpoint and method allowlist, canonical file paths, query rejection, unchanged bearer forwarding, loopback-only upstreams, unchanged size and time limits. Actual resource and owner authorization remain at Core. No APK, OTA, conversation archive, pairing, credential, service-grant or permission changes.
- Dedicated review branch `infrastructure/observatory-relay-hotfix`; tested code commit `74b20c594022c59f4a8dd890a70586b82b38bbb2`. Local isolated real-loopback HTTP integration with actual gateway/Observatory handler and fixture identity passed. 5/5 relay test entries and 13/13 available Node tests passed; the previous Nitro Linux/backend/Android results remain historical, not hotfix acceptance evidence.
- [Nitro staging, separately authorized one-file installation, rollback and S26 procedure](observatory-relay-hotfix.md). **Pending:** run Nitro staging, owner explicit hotfix production approval, live missing/invalid credential parity, S26 existing paired owner Files and Command Centre, disposable-device revocation, legacy phone/voice/module smoke tests. No production hotfix deployment or OTA has been initiated. Previously accepted SMART, backup recovery and per-target management limitations remain unchanged.
