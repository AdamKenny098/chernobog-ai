# Nitro authority boundary: staged adapter

## Reviewed source evidence (31 December 2026)

Nitro source fingerprints established that the real chat and session entry points delegate into Core Host services; the internal core proxy is transport authentication, not an end-user identity claim. Owner authentication in the reviewed chat service is explicitly scoped to memory handling. Natural-language execution approval and authority-bridge decision snapshots are not suitable as independent Genesis credentials. The Village permission policy enforces tool grants but intentionally does not integrate approval execution. Steward authority remains separate. These are source-review findings, not claims about the reachability or security of deployed legacy endpoints.

## Staging-only decision adapter

`lib/genesis/authority-adapter.mjs` issues opaque, in-process, single-use tickets only after an injected trusted verifier attests the exact action, target, request digest, role, principal and short expiration. Unrecognized actions/roles and fabricated, replayed, modified, expired or revoked tickets fail closed. The store additionally enforces its own role, identity, scope, state and audit rules. A ticket is not a network credential, durable authorization, runtime admission, or tool permission.

The verifier must authenticate the real principal and adjudicate the exact request independently, check current authorization and prevent replay/reissuance of any upstream approval. A function that merely reflects caller claims is not a verifier. No existing Vault, Steward or internal transport secret is repurposed; no production credential, endpoint, process, registry or service was changed. The default verifier denies every request. Do not expose ticket issuance to model code or raw HTTP bodies.

## Remaining production gates

1. Bind the real authenticated owner/Overseer control path to a narrow Genesis-only verifier; preserve explicit independent authorization and revocation. Verify the actual ingress and deployment boundaries.
2. Bind trusted runtime evidence and the existing queue, confirm isolated Nitro Linux tests, and establish storage/ownership/rollback boundaries.
3. Admit only model-only work initially; the staged Village execution binding remains dormant for Genesis identities until these gates pass.
4. Perform supervised activation and the deliberate shutdown/restart survival acceptance only with explicit owner approval.

This addition is not a deployment or production authorization.
