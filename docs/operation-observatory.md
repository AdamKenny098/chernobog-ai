# Operation Observatory — Chernobog Mobile 3.4.0

Development only. Budget €0. No production deployment or OTA authorization.

## Phase tracker (2026-12-28)

| Phase | Status | Acceptance evidence required |
|---|---|---|
| 0 — audit and reconciliation | Partial | Foundry asset-only divergence reconciled; live gateway authorization, effective namespace permissions, backup coverage and isolated restore remain open |
| 1 — authority | Partial, fixture verified | Existing paired owner gateway, server-side owner allowlist, fixed read grants, opt-in and lockdown; live revocation and mutations still open |
| 2 — discovery and registry | Partial, fixture verified | Nitro adapter, bounded fixed systemd/ss/lsblk observations, per-device cache, Docker receipt ingestion and proposed periodic collector; host deployment and durable registry open |
| 3 — files | Partial, native build and policy fixtures verified | Opt-in descriptor-relative reader plus staged disconnected writer, audit/recycle/ZIP; native list/grid/search/sort/navigation. Linux confinement and exclusive-root verification, mutation gateway/UI, full transfers and recursive purge remain open |
| 4 — services | Partial, fixture verified | Exact observed unit details; bounded persistent observations/transitions; independently gated management gateway and root-owned broker source with empty deny-all policy. Exact grant discovery and native confirmation controls, container details, safe systemd properties. Live broker/allowlist, raw logs, richer configuration and container history remain open |
| 5 — storage/backup | Partial, receipt fixture verified | Disk/partition metadata and strict backup receipt parser; live publisher, sizing, health, coverage and restore remain pending |
| 6 — Android | Partial, native build verified | Native green Command Centre, service details, disk/network/backup inventory and locked Files roots; native browsing, file mutations and confirmed service controls; device regression and larger transfer features pending |
| 7 — integration | Partial | Local debug assemble and JVM regression passed; host security and Foundry development/staging still open |
| 8 — RC | Pending | Foundry development/staging receipts for exact reviewed commit; owner review and separate explicit production approval |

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
