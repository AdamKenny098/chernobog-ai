# Operation Observatory — Chernobog Mobile 3.4.0

Development only. Budget €0. No production deployment or OTA authorization.

## Phase tracker (2026-12-28)

| Phase | Status | Acceptance evidence required |
|---|---|---|
| 0 — audit and reconciliation | Partial | Foundry asset-only divergence reconciled; live gateway authorization, effective namespace permissions, backup coverage and isolated restore remain open |
| 1 — authority | Partial, fixture verified | Existing paired owner gateway, server-side owner allowlist, fixed read grants, opt-in and lockdown; live revocation and mutations still open |
| 2 — discovery and registry | Partial, fixture verified | Nitro adapter, bounded fixed systemd/ss/lsblk observations, per-device cache, Docker receipt ingestion and proposed periodic collector; host deployment and durable registry open |
| 3 — files | Partial, policy fixture verified | Candidate root projection and logical path rejection; no filesystem operations enabled. Descriptor-level Linux confinement, verified roots, transfers, atomic writes, audit, recycle bin remain open |
| 4 — services | Partial, fixture verified | Exact observed systemd unit detail allowlist, fixed numeric/status properties and bounded commands; no admin controls, logs/config, Docker or incident history yet |
| 5 — storage/backup | Partial, receipt fixture verified | Disk/partition metadata and strict backup receipt parser; live publisher, sizing, health, coverage and restore remain pending |
| 6 — Android | Partial, native build verified | Native green Command Centre, service details, disk/network/backup inventory and locked Files roots; browsing/controls still pending |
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
