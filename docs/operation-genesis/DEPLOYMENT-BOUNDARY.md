# Genesis deployment boundary (staged, 1 January 2027)

Nitro evidence: Core `848cf69b4a8d4caff747219b8b9724454e8d1ec4` passed 62/62 tests. Live gateway fingerprints match the reviewed unification authority, gateway and Observatory authority blobs; previously the live Overseer mobile session/auth/store were source-reviewed. Existing owner identity is therefore established at source level, not yet exercised against a deployed Genesis endpoint.

## Proposed deployment architecture, not installed

- Keep existing Chernobog, Overseer, Agent Host, Village and phone deployments unchanged during staging. Do not copy their secrets or run a second writer on their state.
- A dedicated non-login service principal, tentatively `chernobog-genesis`, owns one canonical private Genesis state directory and the protected domain store. Use the existing reviewed durable queue implementation with a separate Genesis-only namespace/state path, **not** a second writer on the legacy Agent Host queue. Legacy dispatch continues to reject all Genesis IDs; a future read-only projection represents true Genesis lifecycle to the Village. This is a proposed isolation adjustment, pending integration verification.
- Owner controls enter only through the verified gateway identity boundary and independent Genesis opt-in/allowlist. The new bounded handler is route-less by default and has only challenge/confirm request types. It never trusts caller roles, arbitrary operations, or model output. A private authenticated transport and exact gateway routing must be reviewed before exposure; the phone relay/UI must preserve original owner authentication, not broad service secrets.
- The existing Overseer and Agent Host share the `omen` UID; no privileged assertion can be based on that UID alone. A trusted deterministic supervisory component must enforce owner-approved policy inside the isolated authority host or a distinctly authenticated service. Existing Overseer messages can be proposals, never direct grants. No model can issue tickets or write protected state. Real queue admission, worker identity, and independently observed runtime evidence must be connected and verified separately.
- New deployment must be reversible, owner-approved, and confined to a distinct service/account/state location; verify ownership, single writer, service sandbox, backup membership and restore, and model limits before activation. Do not register/enable founders, expose a route, or modify live services until these gates pass.

## New staged HTTP interface

`lib/genesis/owner-control-http.mjs` accepts exact POST challenge/confirm paths, bounded JSON and bearer syntax, and delegates to the typed owner control plane for actual reauthentication and exact-operation confirmation. No listener or gateway route is included. Disabled by default, no arbitrary command dispatch, no runtime evidence authority. Four focused tests are staged for Nitro. Production authorization, storage and physical restart are still outstanding.


## Nitro host preflight and transient isolation rehearsal

Operator transcript verifies 66/66 Core tests at `0c0fe0533470fb2abda09ff7fe07625d11a2eeb6`. Existing gateway runs as `chernobog` with ProtectSystem=full and NoNewPrivileges=yes. Overseer and Agent Host run as shared `omen` with NoNewPrivileges=yes and ProtectSystem=no. No Genesis service, account or proposed state directory was present. No live change occurred.

The staged `deploy/genesis/probe_service_boundary.mjs` must only be run using a disposable systemd DynamicUser unit with a private runtime directory under /run, strict filesystem protection, private network, empty effective capabilities, protected home, no-new-privileges and restrictive umask. The reviewed source is copied into a uniquely named root-owned temporary /run directory, not into a live application release. The probe verifies actual distinct UID, mode/ownership, immutable source, network namespace, and runs synthetic owner challenges, seed/model/hold/release and protected database reopen. Synthetic owner identity and installed inventory only; no real authentication, registration, network inference or production state. A successful transient run confirms OS-level isolation feasibility, not permanent storage or deployed service authority. The transient unit is collected; code staging remains under /run until cleanup/reboot. A failure is an isolation blocker; never weaken the sandbox to report a pass.


## Transient isolation result, 1 January 2027

Nitro operator evidence `/home/omen/genesis-isolation-retry.u4kOahiF`: all 12 staged source blobs fingerprint-verified, root-owned code traversal corrected to 0755, and transient unit completed with status 0. Distinct UID, private 0700 runtime, no capabilities, no-new-privileges, isolated network, immutable source, typed fixture owner controls and hold persistence passed. This is an actual OS/service boundary test, not production activation.

## Dormant persistent host candidate

`deploy/genesis/passive-host.mjs` opens only its dedicated service-owned empty Genesis database using default-deny authority. It requires a systemd state directory, non-root UID, private permissions and explicit one-shot initialization; existing databases are opened without implicit creation or migration. It refuses populated stores. No listener, worker, model connection, credentials, or agent authority. The unit template uses a stable service account, private persistent StateDirectory and flock single-process exclusion; it is deliberately not install-enabled. Deployment paths and binaries must be verified before installation. The next acceptance test must initialize a separate disposable persistent staging directory, stop the service process, reopen the same database under systemd and verify the same inode and empty state. A persistent unit template alone does not demonstrate production service or real founder persistence. Gateway transport, supervisory authorization, actual queue integration, backup/restore, live projection and full Nitro shutdown/restart remain separate gates.

## Persistent staging result, 1 January 2027

Nitro operator evidence `/home/omen/genesis-persistence.nLTsexlk`: pinned code verified; two independent transient systemd services initialized and reopened the same private persistent database (UID 65038, inode 5019134). Both exited successfully, state empty, no network listener or dispatch. Staging state `/var/lib/genesis-stage-c36bbd49` is separate from all live services. This proves persistent empty database reopen across process exits; not a populated founder store or physical reboot.

## Staged owner Unix transport

An exact gateway route `genesis/owner/{challenge,confirm}` is gated separately by `CHERNOBOG_GENESIS_GATEWAY_ENABLED=1` and both owner device lists, after existing gateway authentication. It relays the original bearer over a fixed Unix socket, never a service token or role assertion. The receiving handler independently checks the existing Overseer session endpoint for each challenge and confirmation. No listener opens on import; no socket/service installation or owner opt-in is present. The fixture test uses a real Unix socket and the production authentication function against a synthetic loopback session endpoint; revocation blocks confirmation. Live session authority and actual socket permissions remain to be tested before exposure.

## Unix transport test result, 1 January 2027

Nitro ran 67/67 Genesis tests successfully at `f001b6ca669d5e9b20a4d7bf1115b39a2f14aa1f`, including actual Unix socket communication with the fixture session authority. The two requested legacy unification test files did not load because the fresh dependency-free checkout lacked `better-sqlite3`; they are not counted as passed. A focused gateway regression now additionally checks that the default-disabled Genesis route, wrong device, wrong method, invalid bearer and unknown operations never reach the socket. Re-run the gateway suites in an isolated checkout with a verified compatible dependency before treating this gate as passed.

## Gateway regression result, 1 January 2027

Nitro evidence `/home/omen/genesis-gateway-acceptance.2Pj2NXbJ`: 10/10 gateway and authority regression tests passed at `a9bd5f85080452869cd48dd340c55081f2401d61` using the existing Overseer better-sqlite3 installation (SQLite 3.53.2) via a staging-only symlink. Existing Observatory, tracker, cookbook, relationship and Trade Hall route tests passed. Genesis default-disabled, owner checks and exact-path rejection passed. No live route was installed.

## Socket-activated owner host candidate

`deploy/genesis/owner-host.mjs` requires one explicitly named systemd socket FD, a dedicated private state directory, non-root UID and restrictive umask, root-owned 0660 local socket with the configured gateway GID, and explicit owner-authority opt-in. It reopens an existing database; no implicit bootstrap or migration. The systemd unit templates share the passive host's state lock, bind no TCP listeners and restrict IP traffic to loopback for the existing session authority. Model revision intentionally remains unavailable pending trusted model inventory. No worker, agent dispatch or production route is enabled. A staging-only `--verify-rejection` probe requires a real negative session response (not just network failure). Positive enrolled-device authentication, actual socket ACL and live gateway rollout remain separate acceptance gates. Templates are not installed.

## Live authority rehearsal, 2 January 2027

Nitro evidence `/home/omen/genesis-owner-host.FuZSFv07`: root:chernobog 0660 socket created; direct legacy `omen` account access denied; the real Overseer endpoint at loopback port 3196 rejected the synthetic credential (explicit `GENESIS_LIVE_AUTH_REJECTION_PASSED`). The full service rehearsal failed at the inherited FD pathname check using Node's `server.address()`; curl did not receive an HTTP result. No production service or agent was activated. The corrected host checks the actual FD's socket inode against the Linux kernel Unix socket table, requiring the exact expected filesystem pathname, listening flag and stream type, in addition to the existing systemd and ownership checks. Rehearsal must be rerun and pass; positive enrolled-device authentication still outstanding.

## Live negative authority acceptance, 2 January 2027

Nitro evidence `/home/omen/genesis-owner-retry.LPsi1bWQ`: 2/2 Linux descriptor tests passed; pinned sources verified; real root:chernobog 0660 socket, legacy account denied, actual Overseer session endpoint rejected invalid credential, kernel descriptor verified, isolated host UID 65038 ready with dispatch/model revision disabled, and private owner challenge returned HTTP 403. Full negative service rehearsal passed and temporary units were removed. The next positive rehearsal explicitly creates one temporary real enrolled mobile device via the existing local administrative enrollment API, opts it into the staging service only, seeds dormant records, revokes it, verifies denial and leaves a revoked audit record. Never use, export or rotate the owner's S26 credential. This is an operator-authorized live enrollment mutation, not a production gateway change or founder activation. The stage must start empty and source fingerprints must match before enrollment.

## Positive authority acceptance, 2 January 2027

Nitro evidence `/home/omen/genesis-positive-8eqcvh5a`: reviewed live enrollment/session/revocation source hashes matched. Actual temporary enrolled-device session succeeded. Exact owner confirmation seeded three dormant founding records. Temporary device revoked, replay and revoked confirmation denied, state verified as three identities and one audit with no hold or execution. No S26 credential used, no production route installed. Staging database remains the single canonical rehearsal state.

## Model inventory and owner profile candidate

Owner-host now has a separately opt-in, read-only local Ollama tags inventory, strict response size/name validation and five-second freshness. Model mutation refreshes before final reauthentication and exact ticket issuance. No generation endpoint is used. Missing/invalid/stale inventory yields no installed models. The updated positive rehearsal can explicitly configure three separate revision-1 `gemma3:4b` profiles in the already seeded stage, rejecting a missing model, rechecking replay/revocation, and leaving a revoked temporary audit enrollment. No execution or production activation. Tests and live inventory rehearsal pending.

## Live owner-confirmed profiles, 2 January 2027

Nitro evidence `/home/omen/genesis-positive-zuru7ocy`: 71/71 Genesis tests passed. Actual local model inventory rejected a missing model. Three independent owner-confirmed revision-1 `gemma3:4b` profiles persisted, exactly four total owner audit rows, no hold or execution; temporary enrollment revoked and replay rejected. No S26 credential or production route involved.

## Fixed commissioning plan candidate

The one-shot `deploy/genesis/commission-host.mjs` uses the existing seeded staging database, reviewed Village staging queue and runner from `23b3f221830c7ab233e620cd776206600c6a52f7`, local Ollama and a distinct deterministic operator-approved supervisory principal. It is not the live Overseer chat process. Only fixed three departmental proposal objectives are permitted; no tools, generic command API, model changes, artifact approval, objective fulfillment or production activation. Each admission is bound to independently queried queue state, model-only payload and private exact-scope ticket. Result receipts are recorded, not semantic approval. Separate `--verify` process checks durable receipts without generation. The run refuses preexisting commissioning state; partial failure requires inspection, never automatic retry. Both modes require a staging-only service directory and explicit operator approval. Actual Nitro execution pending.

## First actual commissioning cycle, 2 January 2027

Nitro evidence `/home/omen/genesis-commissioning.Dzqkrr3q`: pinned Core and Village code verified; the three actual owner-seeded founders generated one local model-only proposal each under the fixed operator-approved policy in 12.503 seconds. Three independently persisted confirmed receipt digests were reopened by a separate systemd process in 217ms; no inference or replay. No production registration, live Overseer chat authority, or semantic goal approval occurred.

## Recovery and status projection candidate

`recover-commissioning.py` requires two distinct staging StateDirectories and exclusive source host lock, a clean offline SQLite database, no runtime writer marker and an empty destination. It copies SQLite using the backup API and validates integrity and logical rows, copies the two private runtime JSON files with hash verification, and syncs files/directories. The destination must be independently reopened by the existing commissioning verifier to prove recovery; this is a local recovery copy, not yet external backup membership or physical restart. `project-commissioning.mjs` exports only bounded identity/profile metadata and historical confirmed receipt counts under the staging host lock; no text, model output, token, private memory, or live worker assertion. The projected status is dormant and execution disabled. A Village consumer may read only a root-owned separately published snapshot, never the state directory.

## Recovery and projection acceptance, 2 January 2027

Nitro evidence `/home/omen/genesis-recovery.vIJFKBXB`: local recovery copy `/var/lib/genesis-stage-e4272407` verified logical SQLite and runtime hashes, reopened all three identical confirmed receipt digests under an independent service, no inference/replay. Actual metadata export accepted by Village parser; 2/2 projection tests passed. Original stage preserved. No external backup coverage or production Village route deployment.

## Permanent dormant resident candidate

A separately approved permanent install may copy the verified recovery state into a new canonical private service-owned /var/lib/chernobog-genesis directory, preserving original commissioning provenance. A dedicated non-login UID and root-owned pinned release host a boot-enabled service, with one exclusive state lock, private network, no tools, no inference or owner socket. The resident verifies historical results at boot and publishes sanitized metadata every 30 seconds in /run/chernobog-genesis-status/status.json, explicitly dormant/dispatch disabled. Production-path commissioning is verification-only; the existing one-shot rehearsal cannot execute there. Resident is a dormant deployment baseline, not live Overseer/worker authority. Service/backup integration, positive actual S26 acceptance, supervised runtime operation and physical shutdown/restart still separate gates.

## Permanent dormant resident installed, 2 January 2027

Nitro evidence `/home/omen/genesis-resident-install.uaPSfjgg`: recovery source and installed hashes matched; 3/3 Village projection tests passed; dedicated non-login account and permanent private state installed, root-owned immutable release `9d98f8b7b049e3f15f7c5f5dbbef398dbb8214f3`. `chernobog-genesis-resident.service` active and enabled, PID 505572 at acceptance; all three original receipt digests verified, actual production metadata read successfully. Dispatch remains disabled; no live owner socket, S26 route, conversational Overseer or Village application rollout. The unrelated xfs_scrub CPUAccounting deprecation did not block unit validation.

`audit-resident.py` performs read-only operator verification of service identity, isolation, private file permissions, current fresh public status, exact original receipt digests in the current invocation and boot ID. A changed boot ID can be required for a later full-machine restart acceptance. This audit is explicitly a dormant-resident gate, not evidence that autonomous work is running. Existing external backup job coverage must be verified before reboot, and existing services must remain stable.

## Resident boot baseline and backup discovery, 2 January 2027

Nitro evidence `/home/omen/genesis-boot-audit.lSN1JYTE`: read-only resident audit passed, boot ID `c05b1e74-4555-48e9-985a-257930c1714f`, resident UID 992, PID 505572 at acceptance, exact original receipt digests, fresh projection age 7s, dispatch disabled. This is the before-reboot baseline; no changed boot ID yet. Existing `homelab-backup.service` and `homelab-backup.timer` are present, timer enabled, Restic executable /usr/bin/restic. Existing backup status and Trade Hall timers enabled. Actual Genesis snapshot membership and backup credential mechanism still require operator inspection; no backup job has been changed or run for Genesis.

## Backup repository boundary, 2 January 2027

Operator inspection: existing root homelab backup uses /usr/local/sbin/homelab-backup.sh, explicit RESTIC_PASSWORD_FILE assignment (no password output), local /srv/backups/restic-repo on the same ext4 root logical volume. Its backup tag is homelab and retention is scoped to homelab. Genesis explicit path was absent. The local recovery copy and same-disk repository do not establish off-machine or disk-failure protection.

`backup-resident.py` is an explicit one-time local Restic backup candidate. It reuses only a validated literal private password-file assignment, does not source the old script or modify retention, checks repository access before briefly stopping the dormant resident, locks state, verifies clean database and confirmed receipts, backs up exact state files and pinned release/unit under separate genesis-state tag, restarts even after backup failure, verifies exact snapshot membership and every file checksum by reading it back. No production worker is active; a future active worker will need coordinated quiescing. No schedule or retention added here; local backup acceptance pending.

## Local Restic snapshot acceptance, 2 January 2027

Nitro evidence `/home/omen/genesis-restic.DNkQQv07`: snapshot `bd46bb4fb1aa2fa149b291e2cd8de6fb4702bcc180c4e95e978139cb0004b0c9` tagged genesis-state, exact 20/20 expected files, all recovered file hashes matched. Resident restarted successfully (invocation e44d558f214a4084a94ac07b2f6e0d6a, PID 526759 at acceptance), UID 992 and all three receipt digests unchanged; resident boot audit passed. Repository is local on the same host/root filesystem, not off-machine redundancy. One-time verified snapshot only; existing homelab backup/timer and retention unchanged. Existing dormant resident can now undergo deliberate machine shutdown and changed-boot audit, but live supervisory execution, actual Village application and S26 owner controls are not released. A later active-runtime restart acceptance is still required if dispatch architecture changes.

## Full-machine restart acceptance, 2 January 2027

Operator-reported Nitro audit returned `GENESIS_RESIDENT_BOOT_AUDIT_PASSED` with changedBoot=true, new boot ID `b593f545-0761-4823-aa5b-18513f16ad1c`, invocation `5e7d0db485064bc7a89ca5586915a97b`, UID 992, PID 6373, projection age 0.3 seconds, dispatch disabled, and all three original receipt digests unchanged. All seven checked services (gateway, Overseer, Village, agent-host, phone, Genesis resident, Ollama) were active. The changed boot ID proves a new kernel boot; physical power-off is operator-reported, not independently instrumented. Dormant state survival passed. Active supervised work, owner controls, actual Village deployment and active-runtime recovery remain separate release gates.

## Village build and real resident HTTP rehearsal, 2 January 2027

Village live-aligned commit `b0bb9ebacc7447687bbd38faf1ba5517ab263899` fixes Cache Components incompatibilities using request-time `connection()` and a Suspense boundary, with a Genesis navigation link. Nitro evidence `/home/omen/genesis-village-build.KWLQBhK6`: package and lockfile matched Phase II; copied dependencies; projection tests 3/3; Next 16.4.5 compilation, TypeScript and production build succeeded. Existing dynamic filesystem tracing and experimental SQLite warnings were nonfatal. Loopback-only preview with clean environment returned 503 when disabled, 200 and no-store with explicit production projection enabled; all three real dormant founders, fresh observation, one confirmed receipt each, execution disabled, and each role rendered in the actual page. `GENESIS_VILLAGE_HTTP_ACCEPTANCE_PASSED`. No live service cutover, live registry change, or agent activation occurred. The existing live service configuration and state paths must be preserved before rollout.

## Live Village read-only cutover, 2 January 2027

Operator Nitro evidence `/home/omen/genesis-village-final.sY6dRWkC`: 97/97 original Phase II source files matched, all five manifests preserved, state and Life System paths absolute. Production-location build passed. Existing public Trade Hall shortcut value could not be verified; owner explicitly deferred shortcut verification as outside Genesis, and no Trade Hall backend changes were made. Initial drop-in precedence check failed and rolled back before production acceptance; old service remained healthy. Higher-priority dedicated 32-z Genesis override selected `/srv/apps/chernobog-village/releases/genesis-b0bb9ebacc7447687bbd38faf1ba5517ab263899` while preserving prior drop-ins and environment files. A transient connection refusal during startup recovered. Before/after native registry and Life System health matched, existing registry/chat/vault route checks passed, all three dormant founders rendered from fresh production projection, and Village, agent-host, resident services active. `GENESIS_VILLAGE_PRODUCTION_CUTOVER_PASSED`. No active Genesis dispatch or production owner gateway enabled. Browser Trade Hall shortcut remains unverified and may be absent; no claim of full visual or authenticated regression acceptance.

## Historical anchor verification acceptance, 2 January 2027

Core `03b6348f5b5e3b678a4a199456a2bd5813aa500c` separates historical commissioning receipts from later state revisions. Nitro `/home/omen/genesis-history-acceptance.kkjyjmtI`: all 77 Genesis tests passed, including six historical anchor tests; isolated read-only verifier against recovery copy `genesis-stage-e4272407` under exclusive lock, private network, dedicated DynamicUser verified all three original digests without inference/replay. Existing permanent resident unchanged.

## Combined owner/resident rehearsal candidate

`combined-owner-resident.mjs` accepts only a disposable staging StateDirectory and exact inherited Unix listener. One systemd/flock process holds state; it verifies pinned historical evidence and publishes staging-only metadata alongside typed device-authenticated owner controls, no worker or dispatch. `rehearse_combined_owner.py` clones the independent recovery copy into a new stage, stages pinned source, uses temporary real enrollment with revocation cleanup, tests explicit model revision, hold, competing lock denial, independent service reopen and updated projection, denies revoked release and verifies exact work counts. The existing production resident, gateway, phone and Village configuration are unchanged. Rehearsal pending; production authority and execution remain disabled.

## Combined resident/owner acceptance, 2 January 2027

Nitro `/home/omen/genesis-combined-acceptance.yI0d4Uzv` and `/home/omen/genesis-combined-_wwrf3g5`: fresh recovery copy `genesis-stage-c0a4da3e` matched original state; temporary live enrollment authenticated; missing model denied, revision 2 and owner hold confirmed, competing state lock denied; independent service reopen verified three original receipt digests and revision-2 dormant projection with hold retained. Temporary enrollment revoked, replay and revoked release denied, no new work or execution. `GENESIS_COMBINED_OWNER_RESIDENT_REHEARSAL_PASSED`. Production resident remains isolated/dormant and gateway/phone owner routing disabled; this is staging-only authority acceptance.

## Gateway and phone transport acceptance, 2 January 2027

Operator Nitro audit: root:chernobog 0750 Observatory release `observatory-0dacf8362658-765dab3e` matches base `0dacf8362658ac6387803b5a2195233b2e7bb214` for route, gateway, authority, package.json and package-lock.json. Genesis branch descends from that exact base. Phone relay candidate adds only canonical Genesis owner challenge/confirm POST paths, bounds JSON and body while preserving original bearer and fixed gateway origin. Negative HTTP fixture initially reset a socket; explicit request framing and non-pooled connection corrected the harness without relaxing relay. Nitro `/home/omen/genesis-gateway-integration.zS0I1Ao1`, Core `0f6fa8e1fdc3eb6cd36d57ad1b8cec2896c441ed`: 4/4 phone relay and 14/14 gateway/Observatory regressions passed. Live gateway and phone untouched and Genesis owner route remains disabled; full build and isolated HTTP release proof still required.
