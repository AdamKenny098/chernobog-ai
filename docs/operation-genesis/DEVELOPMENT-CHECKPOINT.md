# Operation Genesis — development checkpoint 2026-12-31

## Current state

**Milestone 0 remains open. Milestone 1 is partially implemented and isolated. No production activation is authorized.**

Core protected-store revision: `f608f4a51ddee2086be13c961fdc6c433b815167`. Village live-aligned staging revision: `ae5863ac926cbf6704365d97ba2e420268bce78b`. Active branches: `development/operation-genesis-v3.5` (Core) and `development/operation-genesis-v3.5-live-aligned` (Village). Do not use the older Village Genesis candidate branch as the integration baseline.

### Evidence

| Isolated test slice | Result |
| --- | ---: |
| Core existing and Genesis tests | 80/80 |
| Village existing and reserved-ID tests | 30/30 |
| Actual seven-module runtime staging candidate tests | 19/19 |
| Cross-repository controlled reopen/recovery fixture | 1/1 |

All run on local Windows Node 24.20.0 with isolated fixture storage, not real Nitro. The 130 distinct reported tests include prior baseline/regression cases; they are not 130 newly written tests. Remote changed source/test files fetched and byte-for-byte text compared to the locally tested versions. 34 Village branches (33 distinct heads) inspected; only the live-aligned staging branch contains a root runtime tree. The 16 Core branch heads do not match the observed Overseer checkout SHA. This does not establish that no alternate source repository exists.

The cross-repo fixture demonstrated durable founding identity, separate model profile, scoped memory and reviewed objective rows for all three agents. It exercised the existing queue/lifecycle stores with fresh instances: expired unstarted claim is recoverable, interruption after start fails and is not replayed, and orphan lifecycle is reported for review. The later work is fixture-only after manual test review; no production restart or actual model invocation occurred.

### Next evidence gate

1. Obtain the actual deployed `agent-tool-policy.mjs`, and the reviewed Agent Host dependencies for Steward, adapter registrations and workload scheduler/ownership. Obtain the exact accessible Overseer source revision, including principal authentication, approval, revocation, task submission and lifecycle control. Inventory first; disclose source only after inspecting it for credentials or private data. Do not send environment files, raw process arguments, tokens, databases, actual task payloads or log content.
2. Run the exact pinned Core/Village development tests in isolated directories under the operator's home, with Node 22.22.1. Nothing should start existing application entrypoints or modify live runtime state. Core store must use an explicitly private service-owned directory; exercise Linux permissions, refusal of unsafe paths, crash/power-loss and backup restoration in a disposable fixture first.
3. Integrate a real independently verified authority adapter and task-admission contract before ever lifting the dormant registry and execution gates. Verify actual supervisor mapping, protected identity ownership, model profile agreement with registry, agent memory ACL and shared-publication decision. Existing runtime queue/lifecycle remain the only execution-lane authority.
4. Implement a private bounded durable result receipt and reconciliation boundary, single-writer enforcement and safe shutdown/cancellation controls. Current queue does not persist results; current lifecycle inspection is read-only. Running external effects may have occurred before revocation or crash. Do not automatically replay them.
5. Verify bounded local inference on the actual installed Ollama model under load and resource budgets, then perform owner-approved activation and the explicit Nitro power-cycle acceptance only after backup, rollback and authority tests pass.

### Non-goals of present checkpoint

No permanent character names chosen (role labels retained), no real founding agent manifests registered or enabled, no privileges assigned, no model pulled, no real task executed, no deployment, no OTA, no production service changes. Protected model behavior/persistent state contracts are not evidence of consciousness or autonomous authority.
