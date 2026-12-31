# Operation Genesis — Milestone 0 repository audit and implementation tracker

Date: 2026-12-30. Budget: €0. Status: repository audit, targeted baseline tests and first read-only Nitro inventory complete; **Milestone 0 remains open pending agent-host/Overseer source and authority audit and full Linux regression baseline.** No production deployment or OTA authorization is implied. This is a development document, not a release receipt.

## 1. Pinned repository candidates

| Component | Candidate commit | Reason |
|---|---|---|
| Core, Mobile, gateway, Foundry, Observatory | `29f0f0a714d985da6f968ae9529cc126126e034c` (`infrastructure/observatory-relay-hotfix`) | Contains restricted Observatory backend rollout and relay hotfix, including mobile 3.4 candidate |
| Village | `653de0d0876451eb20bbf7d741d4cf36bc0e55db` (`integration/operation-renaissance-v3.2`) | Successor to Unification Phase II, incorporates relationships and fixed Trade Hall routes; candidate for Genesis integration, not asserted to be live |

Core retains isolated `development/operation-genesis-v3.5` from the hotfix tip. Village's original branch of that name remains a comparison candidate; after host inventory, the active Village development branch is [`development/operation-genesis-v3.5-live-aligned`](https://github.com/AdamKenny098/chernobog-village/tree/development/operation-genesis-v3.5-live-aligned), pinned to exact deployed Unification Phase II. Do not fast-forward or merge production branches automatically.

Core default `master` is `546e1a23832094cd6c24d6b8cc73b15f0e54b69d`, predating 3.4. The hotfix tip is 17 commits ahead of mobile 3.4 candidate `0dacf8362658ac6387803b5a2195233b2e7bb214` and 5 ahead of backend rollout `a715afb18b99d58f58d6224a219ca3f95f9ab35e`; both are ancestors. Foundry branch tip `46106f04d18d8bd2ee0a9b568d6613574b38ad0d` diverges one commit from the mobile candidate; comparison from hotfix to Foundry reported no file differences relative to the merge base on the Foundry side. Do not move the production Foundry branch.

Village Renaissance is 26 commits ahead of main `68f6ecbe68551f4be38d156bf18824f967bb1ccc` and 4 ahead of Unification Phase II `2c2c24ab69e49960fe1f9728d39496359f4e573a`. Trade Hall v1 is a separate diverged branch; do not merge it blindly. The owner-supplied service inventory identifies the deployed release as Unification Phase II. Actual local source changes remain unverified. Keep Renaissance changes outside Genesis unless separately approved.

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
| M0 Audit | IN PROGRESS | Pinned branches, repository audit, 52 Core + 25 candidate Village tests, separate 25 deployed Village tests, first Nitro service/model inventory, and 4 source-probe fixture tests complete; actual agent-host/Overseer source, live relay hash, full Linux baseline and migration design validation pending |
| M1 Foundation | IN PROGRESS | Protected identity contract (12), dormant V1 registration plan (7), actual Village registry reservation gate (5), and cross-repository compatibility (3/3) tested. Actual durable protected identity storage, lifecycle integration, provisioning authority, and host verification pending. No manifests installed and no production activation. |
| M2 Intelligence | NOT STARTED | Model gateway adapter, per-agent profiles, conservative scheduler, bounded inference, cancellation/fallback tests and Nitro benchmark |
| M3 Memory | NOT STARTED | Private/department/shared ACL, provenance, revisions, personality/relationships and task checkpoints; cross-scope denial/reopen tests |
| M4 Governance | NOT STARTED | Deterministic owner/Overseer/agent capability tests, no self-grant, audit, containment eligibility/recovery |
| M5 Organisation | NOT STARTED | Persistent messages, collaboration/shared work, delegation limits, proposal/audience lifecycle, minimal council, interruptible downtime |
| M6 Founding trio | NOT STARTED | Original role configurations and governed work; real owner inspection/communication UI and no fabricated status |
| M7 Genesis acceptance | NOT STARTED | All three contribute to shared objective, survive graceful/runtime/approved host restart, preserve memory/personality/permissions/model/work, safely reconcile and resume under Overseer; full 3.4 regression plus backup restore evidence |

Deferred: full conversational Agent Factory (4.0), high-scale agents, additional departments, retraining, elaborate council, character naming, animated chibi inhabitants (low priority before 5).

## 7. First read-only Nitro inventory (completed 2026-12-30)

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

## 8. Owner-provided Nitro evidence, 2026-12-30

The owner returned the output of the requested read-only inventory. Treat the displayed release directory identifiers as reported observations, not proof that all live source hashes match Git.

- Node v22.22.1; Python 3.14.4; 16 logical processors; 14 GiB RAM (11 GiB available at sample); 4 GiB swap (684 MiB used); root filesystem 787 GiB, 116 GiB used, 639 GiB available.
- Core, agent-host, Overseer, Village, Phone and Ollama all reported loaded and active. This establishes service liveness only, not endpoint health or agent activity.
- Core release directory identifies the Observatory mobile candidate revision prefix `0dacf8362658`. Core's Genesis branch retains the later hotfix tip because its runtime delta is the previously shipped relay correction, tests and rollout documentation/helpers; verify actual source hash before claiming live parity.
- Village service release path identifies Phase II `2c2c24ab69e49960fe1f9728d39496359f4e573a`. The current development branch is now `development/operation-genesis-v3.5-live-aligned` in the Village repository. Its starting commit is the Phase II revision; the original Genesis branch is retained untouched for comparison. No unrelated Renaissance or Trade Hall branch changes are being bundled.
- Phone release identifies `8a4898733a1001be690673dbcb8224b398babc36`; the deployed relay was previously hotfixed separately, and its current hash must be checked.
- The existing agent-host working directory is the Village deployment root, not the versioned Village app directory. Agent-host and Overseer run under the regular operator account. Neither runtime source was established from the pinned repository trees; no new daemon or permission grants until exact implementation/contract are identified. The expected port from Core inventory is not a verified listener.
- Overseer identifies a separate release named `0ef863e`; its provenance is unresolved.
- Ollama lists exactly one installed model: `gemma3:4b` (3.3 GB). Initial profile compatibility should be tested using this installed model only. One in-flight Genesis inference maximum initially, with per-agent context and deadline controls, resource reservation for existing services and cancellation/backpressure. No permanent adjustments to the currently running Ollama service, no model pulls, no concurrent saturation benchmark, no costs. Distinct model profile IDs must remain separate from identity even if the same installed model is used. Do not claim specialized coding/vision/monitoring performance until benchmarked locally.

### Additional targeted regression

Exact deployed Phase II Village source tree was compared with the provisional candidate. A separate local fixture replaced the one differing tested source file, Trade Hall implementation, and validated **29/29 Git blobs** against the deployed revision. The same targeted suite passed **25/25**, Node v24.20.0 Windows, `--test-isolation=none`, exit 0. This is a separate baseline, not 25 additional feature tests and not a Nitro or full build verification. It confirms the live-aligned branch has an equivalent tested foundation.

### Remaining source and authority probe

The newly committed `deploy/genesis/inspect_nitro_source.py` is read-only. Its internal use of procfs never emits the command line; only safe relative source filenames within the service working directory, hashes, a verified Git HEAD if available, and bounded source filenames are printed. It reads no environment variables, application records, unit contents, or credentials. It does not interpret source code, does not call service APIs or run any of the identified programs. Four local Python 3.13 tests pass, covering the source-root boundary, argument filtering, fixture hashes and non-source directory exclusion. Initial temporary-directory setup failed owing to Windows sandbox ACL behavior; tests were adjusted to isolated explicitly created fixture directories, then passed 4/4. The live Linux probe has not yet been executed.

Exact reviewed source commit `a6ba0cb049e217d4128bfd1d00ddda988496e671` (script Git blob `d0a55a3a149137ada140658991cacb9cfb13f6cf`, SHA256 `a096c9ec6f5bf6dba23eedf8c608a1e2d59a63f203e874a1bd65240dba260ca0`).

Run the pinned probe as the normal Nitro user. Downloads a single public repository file to an isolated temporary directory and verifies its SHA256 before execution; no service or application-state writes, no sudo.

```bash
(
  set -euo pipefail
  umask 077
  work=$(mktemp -d "$HOME/genesis-source-audit.XXXXXXXX")
  ref=a6ba0cb049e217d4128bfd1d00ddda988496e671
  curl -fsSL --max-time 30 --proto '=https' --proto-redir '=https' \
    "https://raw.githubusercontent.com/AdamKenny098/chernobog-ai/$ref/deploy/genesis/inspect_nitro_source.py" \
    -o "$work/inspect_nitro_source.py"
  printf '%s  %s\n' \
    a096c9ec6f5bf6dba23eedf8c608a1e2d59a63f203e874a1bd65240dba260ca0 \
    "$work/inspect_nitro_source.py" | sha256sum -c
  python3 "$work/inspect_nitro_source.py"
)
```

This step identifies candidate sources; if the host and Overseer source are not in the repositories, owner must supply the relevant sanitized source or point to its authorized repository. Do not request private configs, bearer tokens, raw process command lines, environment files, or live databases. Actual authority behavior, persistence ownership, startup/recovery and model integrations cannot be inferred merely from service status. Milestone 0 remains open. Production and OTA unchanged.

## 9. Second Nitro source inventory and initial Foundation contract — 2026-12-30

The checksum-bound read-only source probe executed successfully on Nitro. Owner-returned observations:

- Agent-host entrypoint: `runtime/agent-host.mjs`, SHA256 `b2125664baf52ce7a18c6b9be504bca80efcff336516e17a45a5dc938919f514` relative to the Village deployment root. That root is not a verified Git checkout. Source inventory contains legacy Village agent registry and artist/world projections, so do not equate it with the versioned deployed web application. The agent-host file is not present in the inspected Village Phase II, Renaissance, main or registry restoration Git trees; default branch path history returned no commits. Source contents and persistent state/authority contracts are still unavailable. Need owner-provided sanitized source or its authorized source repository.
- Overseer Git HEAD `86f5187fdab3ee0cb1178e5898e3f141dcf099b1`. Core GitHub commit/tree endpoints report no matching commit/object, so this is not a verified remotely accessible source revision. Probe could not resolve a direct source argv for Overseer (consistent with a wrapper or package startup, but not proof). Need source revision provenance and relevant API route/authority files. Do not copy entire release/state, extract tokens, or request process command lines/env.
- Phone core source SHA256 `2677e4bfa564d2068b9c5be39a987ecee681af37cc14e69bb09ca0e7e4e493ae` independently matches the downloaded pinned Phase II source (Git blob `7d037f11d13df340497495e769e38e2b965c2a97`). Phone relay SHA256 `8430b3dbfca0b216decd4a1381b299bebad4bb9518a369f4c0389de9cc1f1012` matches the deployed Observatory hotfix receipt. This is live entrypoint file-hash verification, not an authenticated end-to-end live route test.

### Runtime-independent work started while source gate remains open

Implemented `lib/genesis/identity.mjs`, `lib/genesis/founding-identities.mjs`, `tests/genesis-identity.test.mjs` as an isolated, unbound contract. These files are not imported by the active application, do not create an agent, do not modify an existing registry or state, provision services, accept tools, or alter authorization.

- Exact JSON-shaped protected identity schema with version/revision, stable ID, department, role label, supervisor, mission, traits, responsibilities, behavioral boundaries; models, memories, names, developed personality, relationships, grants and live status explicitly separate.
- Original founding role specifications with reserved internal identifiers `genesis-production`, `genesis-visuals`, `genesis-surveillance` reporting to Overseer. Permanent names remain owner-selected later. Protected descriptions do not grant any permission.
- Canonical immutable copy, bounded text/lists, missing/unknown-field rejection, no self-supervision, unique proposed-set IDs, in-set supervision cycle detection, and deterministic SHA256 digest for later trusted persistence/recovery comparison. Digest is not a signature; eventual runtime must protect expected revisions, validate global uniqueness and external supervisors transactionally, and require owner authorization for protected modifications.
- Twelve fixture tests passed on local Node v24.20.0 with `--test-isolation=none`; combined with the previously pinned 52 Core Observatory/gateway/relay tests: **64/64 passing**, exit 0. No true persistent identity, registry integration, service/agent lifecycle, model invocation, real permissions, memory or host acceptance is claimed. Node 22 host test pending.

Full Milestone 0 remains open; M1's runtime-independent contract is started only. The architecture choice of host/extension versus adapter and durable storage ownership remains pending actual source review. No production deployment, OTA, model pulls, or service changes.

## 10. Agent Host v21 entrypoint confirmed and dormant registry integration — 2026-12-30

Owner supplied the deployed Agent Host entrypoint. The supplied text (with shell prompt removed) reconstructs exactly to SHA256 `b2125664baf52ce7a18c6b9be504bca80efcff336516e17a45a5dc938919f514`, matching the previously observed Nitro file. Syntax checked locally with `node --check`. The reviewed source itself is **not copied into this repository**. This verifies the entrypoint, not every dependency or running service behavior.

Observed integration and boundary decisions:
- Host version 21, existing Village V1 registry fetched by fixed registry service contract, which is authoritative for registered-agent membership and administrative enabled state. Legacy in-memory loaded-agent map is not authoritative. Preserve existing registry and do not establish another dispatcher.
- Entrypoint composes the existing durable task queue and lifecycle store, Ollama model providers and per-agent resolution, restricted tool gateway, controlled task runner, execution binding, automatic dispatcher, existing workload scheduler and Steward integration. These are the runtime extension points. Initialization and expired-lease recovery are called before starting dispatcher, but durable schemas, lease fencing, reconciliation, cancellation, global concurrency and backup coverage have not yet been reviewed. Do not equate claims in health metadata with verified persistence.
- Agent administrative enabled state directly affects task participation. Legacy V1 registry defaults a newly introduced manifest to enabled without a stored override; this is unacceptable for Genesis. Keep Genesis manifests absent from active manifest directory. The live-aligned Village development branch now contains a conservative namespace reservation gate that projects all Genesis IDs disabled even with an explicit legacy true override and rejects enabling via its current state writer. Existing legacy IDs retain old behavior. No production registry change.
- External lifecycle mutation is disabled in this entrypoint. The source does not establish an authenticated owner/Overseer control boundary for new Genesis task submission or lifecycle control. Treat legacy internals as untrusted ingress for Genesis until deterministic principal checks, capability enforcement, approval and audit semantics are reviewed. Keep Genesis activation denied. No probing or alteration of running production permissions.
- The V1 registry requires a human-readable name. Provisional Genesis candidates use role labels, never claim a permanent name. The existing reporting metadata does not prove a supervisor's runtime identity. Need explicit verified mapping between protected Overseer identity and existing registry/authority before actual registration.
- Source defaults specify a loopback listener; actual bind/exposure and authority must still be verified without credentials. Ollama provider and resolver implementations determine real profile support; no inference/model changes made.

### Dormant registration contract implemented

Core `lib/genesis/registration-plan.mjs` provides a pure proposal generator from validated protected founding specs, observed registry shape, explicitly supplied supervisor mapping and separate local per-agent model profiles. It refuses incompatible/invalid/inconsistent registry snapshots, duplicate IDs, any already-present reserved Genesis ID (reconciliation required, not blind overwrite), malformed/accessor data fields, missing profiles, unavailable proposed models or a non-local provider. It does not independently prove freshness, supervisor provenance, physical model availability or authorization; no network or disk mutation occurs. Outputs contain only V1 candidate metadata, protected identity digest, explicit disabled administrative state, empty tool/permission/memory declarations and `registrationAuthorized:false` / `activationAuthorized:false`. No candidate manifest is written to the active registry.

Village counterpart: [live-aligned reservation guard commit](https://github.com/AdamKenny098/chernobog-village/commit/aca67b220876e0304d3cb1db8fd5e0053d280917). Actual registry loader/stored state writer changes, pure guard and 5 tests.

Evidence: Core **71/71** locally available combined tests (52 prior Observatory/Unification/relay plus 12 identity and 7 registration-plan tests), Village **30/30** locally available Phase II subset (25 previous plus 5 new actual registry/state tests), exit 0. Node v24.20.0 Windows, `--test-isolation=none`; no full builds or Linux/production tests. Cross-repository check invoked exact live-aligned Village validator on the three generated candidates: 3/3 accepted V1 shape and the reservation gate denied explicit enable for every one. Syntax checked entrypoint only, no execution of production modules. No production changes, downloads of models, permissions changes or OTA.

### Remaining source review

Agent host entrypoint audit is complete within its scope; M0 still needs the actual queue, lifecycle, model adapter/resolver, execution binding, tool gateway and runner contracts, verified Overseer authentication/authority, safe actual runtime health observations, and full isolated Linux baseline. In particular:
- `runtime/task-queue.mjs`
- `runtime/agent-lifecycle.mjs`
- `runtime/controlled-task-runner.mjs`
- `runtime/agent-execution-binding.mjs`
- `runtime/agent-tool-gateway.mjs`
- `runtime/agent-model-resolver.mjs`
- `runtime/ollama-model-adapter.mjs`

Owner to provide the reviewed, sanitized source or accessible canonical repository for these files, plus Overseer route/source inventory. Do not share full process arguments, unit environment, credentials, private data/DB or task payloads. Runtime-specific integration, persistent identity revisions, queue/lifecycle extension, actual sandboxed inference, and owner-authorized controls remain pending this review. No competing runtime and no active manifest registration.

## 11. Runtime bundle and protected state — 2026-12-31

Owner-supplied seven-file Nitro bundle reconstructed byte-for-byte; all seven SHA-256 values matched. Exact source was archived only on the private Village development branch at `45a6c0f7c21a4de65d9b5fa8f470c1b30e622a85` under isolated, incomplete `runtime/genesis-staging`, no entrypoint or service. Candidate recovery changes committed at `ce4ee443b945e8badb55a23d36c24cba23e9ff86` (six fixture tests): expired-lease fencing, distinct claim owner per run, invalid-expiry fail-safe, duplicate task ID rejection, read-only recovery findings. Actual runner does not replay interrupted running work. No distributed writer lock, cancellation, persisted result or automated lifecycle repair proved.

Core isolated protected state V1 implemented and documented in [PROTECTED-STATE.md](PROTECTED-STATE.md), nine added tests and 80/80 full available Core test slice. Identity/model/memory/objective rows survive a controlled database reopen. No host authority adapter or live integration. M0 remains open: missing tool policy and remaining entrypoint imports; actual Overseer authenticated control and state ownership; Node 22 isolated Linux test and physical Nitro restart acceptance still required. No production service, registry, permission, model or OTA changes.
