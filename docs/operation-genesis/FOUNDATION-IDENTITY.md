# Genesis Foundation — protected identity contract

Status: initial independent contract implemented and locally tested, not wired to runtime. M0 source review remains open.

The three founding role configurations are immutable versioned specifications, not live agents. Reserved stable IDs follow the existing lowercase hyphenated Village identifier convention. The Foundry Director, Village Architect and Sentinel are department roles only; the owner will select personal names separately. No permission is derived from profile prose. All authority remains deterministic and external to this module.

Files:
- `lib/genesis/identity.mjs`: strict canonical identity parser, set validator and SHA256 fingerprint.
- `lib/genesis/founding-identities.mjs`: original founding specs, schema/revision 1, all reporting to Overseer.
- `tests/genesis-identity.test.mjs`: twelve fixture tests.

Run in an isolated checkout with Node 22 or newer:

```bash
node --test tests/genesis-identity.test.mjs
```

Local test environment was Node 24.20.0 on Windows, process isolation unavailable; `--test-isolation=none` used. 12/12 standalone and 64/64 combined with pinned Observatory gateway/relay suite passed. Host test is pending. No third-party dependency is introduced.

Integration gate: inspect actual agent-host and Overseer source, choose how existing runtime owns authoritative durable state, define additive migrations and transactional identity insertion/update with owner-approved revisions, persisted checksums, global uniqueness and reporting integrity. Verify restart/rollback, permissions and recovery independently. This contract does not confer registration authority, and canonical digest is not a signature or substitute for durable protected storage. No agent process or deployment is created by importing it.

### Dormant V1 registration proposal

`registration-plan.mjs` is a pure planner, not a registry or authority. It requires the existing V1 registry snapshot, explicit proposed external supervisor identity and individually supplied local model profiles/inventory. It rejects invalid/duplicate/colliding registry data; no overwrite or adoption of previously registered Genesis IDs. All proposed candidates are dormant, have empty tools, permissions and memory scope, and false authorization flags. No active manifests added. It does not validate freshness, supervisor authenticity, live model availability or permissions.

The live-aligned Village branch contains the matching namespace reservation gate; its existing V1 defaults continue unchanged for non-Genesis agents. Three projected manifest candidates were checked against that exact validator, and all 3 stayed disabled even with explicit legacy enable. Core total 71/71 targeted combined tests, including 7 new planner cases. Village total 30/30. All local fixtures; no live integration, persistence or agent instantiation.
