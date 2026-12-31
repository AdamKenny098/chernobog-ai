# Genesis protected state — isolated M1 candidate

## Implemented
- SQLite schema V1, explicit absolute service-owned private path, foreign DB rejection, transactional writes and unique mutation decision IDs. No registry, dispatcher, endpoint or activation flag.
- Owner-only atomic seed of exactly the three reserved protected identities; consecutive immutable revisions and digest validation at reopen. Stable department/supervisor cannot be changed through this store.
- Independently versioned owner-approved primary Ollama model profiles, checked against a host-injected local inventory. No default, pull or fallback.
- Append-only bounded private, department and explicitly supervised shared notes, authenticated actor metadata and provenance string. An agent cannot directly read/write another founding agent's private/department notes or publish shared notes. Provenance is a claimed description, not verified evidence; no automated copying, extraction or sanitization.
- Durable objective proposals and single owner/Overseer approval/rejection. Approval is not task admission or execution authority.
- Every operation requires a host-injected synchronous trusted adapter. Default deny. Decision must bind exact canonical request digest, action, target, principal, role, decision ID and unexpired lifetime. Mutation decision replay rejected transactionally. Authentication, durable revocation, actual principal mapping and authorization infrastructure are not implemented here.

## Verified
Nine isolated state tests, including reopen for all three agents and negative authorization cases; full locally available Core regression slice 80/80 passing, Node v24.20.0 Windows, `node --test --test-isolation=none tests/*.test.mjs lib/observatory/*.test.mjs` in the assembled pinned checkout. Node 22.22.1 Nitro, Linux permission/ACL, abrupt process/power loss, backup and recovery tests remain pending. Windows test paths do not verify Linux UID/mode protections or Windows ACLs. The file/directory are trusted service-owned paths, not adversarial concurrent filesystem controls. SHA-256 is integrity checking, not a signature or tamper-proof audit.

## Activation gate
No live database created, no registry manifest installed. This module is not wired into the live app or Agent Host. Need actual Overseer authority adapter, verified service ownership/private storage and backup scope, durable execution results and task admission, complete runtime dependency graph, isolated Linux acceptance plus owner approval. Do not copy fixture authority into any live service. Do not depend on this database as a second membership or enable-state authority. No secrets, credentials or runtime private data belongs in Git.
