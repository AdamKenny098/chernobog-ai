# Operation Observatory — Chernobog Mobile 3.4.0

Development only. Budget €0. No production deployment or OTA authorization.

## Phase tracker (2026-12-28)

| Phase | Status | Acceptance evidence required |
|---|---|---|
| 0 — audit and reconciliation | Partial | Foundry asset-only divergence reconciled; live gateway authorization, effective namespace permissions, backup coverage and isolated restore remain open |
| 1 — authority | In progress | Existing capability module and assertions; bind only to authenticated paired owner and explicit device grants; negative authorization tests |
| 2 — discovery and registry | Pending | Device-scoped bounded observations, unavailable distinguished from empty |
| 3 — files | Pending | Allowlisted managed roots, race-resistant paths, sensitive exclusions, atomic writes, audit, recoverable deletion, bounded transfers |
| 4 — services | Pending | Read-only discovery; exact action allowlist and narrowly scoped privileged helper; logs/config sanitized |
| 5 — storage/backup | Pending | Mount and capacity evidence; recovery evidence not inferred from job success |
| 6 — Android | Pending | Native device hub and Files UI; preserve Home/Overseer/navigation |
| 7 — integration | Pending | Host security, regression, Android build/tests and staging |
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
