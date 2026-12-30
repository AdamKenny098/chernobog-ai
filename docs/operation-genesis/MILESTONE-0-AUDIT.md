# Operation Genesis — Milestone 0 repository audit and implementation tracker

Date: 2026-12-30. Budget: €0. Status: repository audit and targeted baseline tests complete; **Milestone 0 remains open pending Nitro/agent-host audit and full Linux regression baseline.** No production deployment or OTA authorization is implied. This is a development document, not a release receipt.

## 1. Pinned repository candidates

| Component | Candidate commit | Reason |
|---|---|---|
| Core, Mobile, gateway, Foundry, Observatory | `29f0f0a714d985da6f968ae9529cc126126e034c` (`infrastructure/observatory-relay-hotfix`) | Contains restricted Observatory backend rollout and relay hotfix, including mobile 3.4 candidate |
| Village | `653de0d0876451eb20bbf7d741d4cf36bc0e55db` (`integration/operation-renaissance-v3.2`) | Successor to Unification Phase II, incorporates relationships and fixed Trade Hall routes; candidate for Genesis integration, not asserted to be live |

Both repositories have isolated `development/operation-genesis-v3.5` branches created from these exact commits. Do not fast-forward or merge production branches automatically.

Core default `master` is `546e1a23832094cd6c24d6b8cc73b15f0e54b69d`, predating 3.4. The hotfix tip is 17 commits ahead of mobile 3.4 candidate `0dacf8362658ac6387803b5a2195233b2e7bb214` and 5 ahead of backend rollout `a715afb18b99d58f58d6224a219ca3f95f9ab35e`; both are ancestors. Foundry branch tip `46106f04d18d8bd2ee0a9b568d6613574b38ad0d` diverges one commit from the mobile candidate; comparison from hotfix to Foundry reported no file differences relative to the merge base on the Foundry side. Do not move the production Foundry branch.

Village Renaissance is 26 commits ahead of main `68f6ecbe68551f4be38d156bf18824f967bb1ccc` and 4 ahead of Unification Phase II `2c2c24ab69e49960fe1f9728d39496359f4e573a`. Trade Hall v1 is a separate diverged branch; do not merge it blindly. Confirm Nitro's exact deployed Village revision, including any local changes before integration.

Production is not a single Git checkout: previous release documentation describes separately versioned Core, Phone, Village, authority, and Android OTA deployments. The owner's reported 3.4 success is accepted as historical context, not a new verification of host state.

## 2. Reuse / integration assessment

| Existing component | Repository evidence | Genesis decision |
|---|---|---|
| Agent registry | Village `lib/agent-registry/{manifest,registry,state}.ts`, `app/api/agents/route.ts` | V1 manifests declare identity/model/memory/permission metadata. State is administrative only; registry explicitly reports `runtimeLifecycleBound: false`. Preserve existing records and endpoint; project authoritative Genesis state through a separate adapter, never infer a running agent from a manifest. |
| Agent host | Core `lib/unification/inventory.mjs` declares existing `chernobog-agent-host.service`, port 3021 | Actual service source, lifecycle, persistence and authorization not yet inspected. Reuse if compatible. No replacement or new live daemon before host verification. |
| Core runtime | `packages/runtime/COMPOSITION.md`, `packages/runtime/src/schedulerRuntime.ts`, job control/recovery modules | Existing scheduler/job abstractions and composition boundaries are candidates. Inspect runtime call graph and durability before adopting; avoid duplicating a scheduler or assuming opt-in composition is deployed. |
| Ollama/model gateway | `packages/models/src/gateway.ts`, `reliableOllama.ts`, `app/api/model-control/route.ts` | Reuse provider-neutral generation and modelOverride/telemetry where supported. Add bounded broker adapter and per-agent profiles rather than mutating global roles. Test actual concurrent calls, retry bounds, cancellation and fallback policy; no agent access to the model-control admin endpoint. |
| Overseer and owner authority | `lib/unification/{authority,config,gateway}.mjs`, `docs/operation-unification-phase-2.md` | Reuse device session validation and owner-device allowlist. Agent principal is separate from owner-device credential; deterministic authorizer validates actor, scope and grant. Existing Overseer implementation/source still needs host audit. |
| Project Tracker / Vault | Village `lib/village/{projectTracker,projectTrackerVault}.ts`, Core Vault modules | Preserve revision checks and deterministic project registration IDs. Publish approved, sanitized proposal summaries through a scoped adapter; no agent sees owner Vault token. |
| Observatory | `lib/observatory`, `deploy/observatory`, relay hotfix tests | Use approved read-only observation projections when Sentinel inspects resources. Do not expand filesystem, Docker, management or SMART privileges. Emergency containment is separate, narrowly scoped agent lifecycle capability. |
| Foundry/OTA | `deploy/mobile-foundry/foundry.py`, service/timer and tests | Existing signed mobile release workflow remains owner-controlled. Production agent must not trigger production publication or get release credentials. |
| Village presentation | `components/village/VillageViewport.tsx`, `createVillageGame.ts`, existing isometric assets | Preserve established pixel-art style; status UI consumes projection, not a second authority. No permanent names/chibi requirement. |
| Mobile | `mobile/android-companion` and unified gateway/relay | Functional agent interface may be phased; keep all existing 3.4 routes and pairing intact. New route scopes require explicit policy and fixtures before release. |
| Backup | `deploy/observatory/backup_evidence.py`, `restic_membership.py`, restricted release doc | Prior backup job status does not establish recovery. New dedicated agent state must be included in independently verified snapshot membership and checksum-matched isolated restore. |

Core and Village AGENTS.md require reading the installed Next.js version-specific docs before Next code. Core uses Next 16.2.4, better-sqlite3; Village candidate uses Next 16.4.5, Phaser, node:sqlite. No external paid dependencies or full redesign proposed.

## 3. Baseline evidence (fresh, local subset, 2026-12-30)

- Direct Git transport unavailable in the development sandbox; repository objects fetched through authenticated GitHub connector. Downloaded Core subset: 42 JS files; all 42 exact Git blob SHA-1s verified against pinned candidate. Node v24.20.0, Windows, existing local better-sqlite3 dependencies copied into isolated scratch. No live credentials or state.
- Standard Node separate-process test execution blocked by sandbox spawn EPERM (18 test entries did not execute). Retried with `--test-isolation=none` (single process); **52/52 passing**, exit 0. Scope: Observatory test modules, Unification gateway/authority/inventory, phone relay + hotfix. Includes isolated loopback fixtures, SQLite history/reopen, scoped file and management policies, resource observation and failed authorization. Not full Core/Android/host regression.
- Village subset: 29 files, all 29 verified exact blob SHA-1s. **25/25 passing**, exit 0, same Node runtime and no process isolation. Scope: Chronicle, Life System, owner identity, tracker, tracker-Vault, Social Codex, Trade Hall, vitality. Next route/chat/relationships/Vault integration and asset/world tests omitted because dependencies/complete checkout are unavailable. No build or real service test.
- Historical restricted 3.4 release evidence in `docs/observatory-restricted-release-3.4.0.md`: Android 3.4.0 candidate code 20, published code 21; Linux 17/17 and backend 44/44; prior hotfix code `74b20c594022c59f4a8dd890a70586b82b38bbb2`, relay source hash in hotfix doc. These are historical, not freshly host-verified here.
- Existing limitations remain unchanged: SMART restricted collector unavailable; comprehensive backup coverage/recovery unverified; individual management grants deny-all and management disabled. Genesis may not relax these controls.

Reproduce targeted Core tests in an isolated checkout with dependencies installed and Node compatible with Nitro:

```bash
node --test tests/phone-unification-relay.test.mjs tests/observatory-relay-hotfix.test.mjs tests/unification.test.mjs tests/unification-authority.test.mjs tests/unification-inventory.test.mjs lib/observatory/*.test.mjs
```

On Nitro run complete existing release-specific tests with normal process isolation, Android unit/lint as appropriate, full Village npm test and build (use isolated runtime state). Use fixture credentials and temp data only. Do not test against production writes.

## 4. Proposed architecture (subject to agent-host audit)

One logical Genesis authority, preferably hosted by the existing agent-host service where supported; UI clients are projections, not independent registries. No live service changes in Milestone 0. Separate runtime state from release code and from user-accessible managed Files. Versioned additive SQLite schema using existing supported SQLite library; private state location and service account validated on Nitro. No automatic import/overwrite of legacy manifests; define explicit mappings after host audit.

Data entities:
- agents, protected identity revisions, developed personality versions, independent model profiles, department membership and lifecycle events;
- scoped memory entries with provenance, ACL, retention, append-only revisions, approved relationship observations;
- tasks, dependencies, leases with fencing token/attempt, checkpoints, action intents and idempotency receipts, message envelopes, delegation budget/depth, proposals and decisions, owner audience requests;
- grants with issuer, capability, target scope and expiry; audit events and recovery reports; no model-supplied actor or grant trusted.

Deterministic control boundary: authenticate owner via existing paired authority; authenticate internal service/agent principals through scoped fixed interfaces. Deny by default. Validate operation, target, request size, allowed paths, policy and grant at execution time, not just at scheduling time. Protected identity changes and retirement owner-authorized; Overseer coordinates without privilege self-grant. Agent output is an untrusted proposal. No direct unrestricted shell, systemd, Docker socket, production publishing or owner tokens.

Scheduling: existing scheduler where suitable, transactional claim/lease, priority queues, single concurrent inference by default, bounded queue/context/output/retries, deadline/cancellation and per-agent budgets. Explicit model allowlist and time-limited override; preserve independent identity/memory. Monitor with non-LLM probes even when inference is offline. Allow only bounded, interruptible downtime. Use host benchmark to select models; no specific model mandated yet.

Durability: separate data from binaries, transactions, WAL/checkpoint and verified backups. On process loss, reclaim only expired leases; reconcile intents with authoritative receipts before replay. Unknown external outcome becomes blocked and requires reconciliation, never repeated automatically. Recovery reports derive from measured state (unknown values represented as unknown). Startup failures fail closed rather than inventing activity or state.

Interface: owner-only agent summary/details, direct conversations, task/proposal and audience queue; Village visual projection preserves existing design. Existing gateway and device revocation remain authoritative. Council initially minimal. No permanent names; stable internal IDs, role labels pending owner selection.

Emergency containment: Sentinel may request temporary suspension/quarantine for registered eligible Genesis agents on deterministic qualifying evidence. Reject last-resort action against owner, Overseer, Sentinel itself, infrastructure, external/legacy agent hosts or unknown agents. Preserve all data; audit reason, evidence and actor; stop new task claims; notify Overseer atomically; normal authorized review required to restore. No host administration or general service suspension.

## 5. Migration, rollback, and verification gates

- Stage in isolated worktree/service namespace with disposable database and port, no production authority or OTA access.
- Add feature flags default-off; leave legacy APIs unchanged. Record schema version and migration receipt; produce dry-run/backup evidence and explicit forward-only or reversible migration policy.
- Before any production action: compare live revisions, privileged service ownership/environment configuration without exposing values, state locations and backup coverage; test complete replacement/rollback in isolated environment.
- Backup and restore agent DB and artifacts in isolated location, verify identities, relationships, grants, checksums and in-flight work. Reconcile all external-action intents.
- Acceptance sequence: graceful stop, unexpected **runtime** interruption in isolated environment, then controlled Nitro restart only with explicit owner approval. Do not physically cut power. Preserve 3.4 and existing S26 enrollment.

## 6. Traceable milestone tracker

| Milestone | Status | Exit evidence |
|---|---|---|
| M0 Audit | IN PROGRESS | Pinned branches, repository audit, 52 Core + 25 Village targeted tests complete; host/agent-host source, exact production revisions, full baseline and migration design validation pending |
| M1 Foundation | NOT STARTED | Single runtime/registry, immutable ID, departments, versioned schema and lifecycle transition tests; no production activation |
| M2 Intelligence | NOT STARTED | Model gateway adapter, per-agent profiles, conservative scheduler, bounded inference, cancellation/fallback tests and Nitro benchmark |
| M3 Memory | NOT STARTED | Private/department/shared ACL, provenance, revisions, personality/relationships and task checkpoints; cross-scope denial/reopen tests |
| M4 Governance | NOT STARTED | Deterministic owner/Overseer/agent capability tests, no self-grant, audit, containment eligibility/recovery |
| M5 Organisation | NOT STARTED | Persistent messages, collaboration/shared work, delegation limits, proposal/audience lifecycle, minimal council, interruptible downtime |
| M6 Founding trio | NOT STARTED | Original role configurations and governed work; real owner inspection/communication UI and no fabricated status |
| M7 Genesis acceptance | NOT STARTED | All three contribute to shared objective, survive graceful/runtime/approved host restart, preserve memory/personality/permissions/model/work, safely reconcile and resume under Overseer; full 3.4 regression plus backup restore evidence |

Deferred: full conversational Agent Factory (4.0), high-scale agents, additional departments, retraining, elaborate council, character naming, animated chibi inhabitants (low priority before 5).

## 7. Next required gate: read-only Nitro inventory

Owner to run these read-only commands on Nitro and return output. No sudo, no environment variables, no tokens, no service restart, no secrets. Do not paste full unit contents, environment files, process command lines or Git remote URLs. If any private path is not suitable to share, redact it.

```bash
(
  echo '--- Host capacity ---'
  uname -m
  node --version
  python3 --version
  nproc
  free -h
  df -h /
  echo '--- Service inventory ---'
  for u in chernobog.service chernobog-agent-host.service chernobog-overseer.service chernobog-village.service chernobog-phone.service ollama.service; do
    echo "[$u]"
    systemctl show "$u" --property=LoadState,ActiveState,SubState,User,Group,WorkingDirectory,FragmentPath,MainPID --no-pager
    d=$(systemctl show "$u" -p WorkingDirectory --value)
    if [ -n "$d" ] && [ -d "$d" ]; then
      if git -C "$d" rev-parse --is-inside-work-tree 2>/dev/null | grep -qx true; then
        git -C "$d" rev-parse HEAD
        git -C "$d" status --porcelain --untracked-files=no | wc -l
      else
        printf 'Resolved release path: '; realpath -e -- "$d"
      fi
    fi
  done
  echo '--- Ollama model inventory ---'
  ollama list
)
```

Agent-host and Overseer actual source/API contracts must subsequently be resolved from the verified host paths or corresponding source repositories. Do not assume that an expected port or manifest proves a working runtime. If live paths are versioned non-Git releases, use verified deployment receipts and pinned source, not a blind copy of production data.

**Owner approval gates:** destructive or privileged changes, systemd production activation, changes to access grants, host restart, OTA publication. Development isolation is not production authorization.

This document does not assert any founding agent has been instantiated. All architecture choices above are provisional engineering decisions and may be refined after evidence.
