# Production readiness matrix

Target `3.2.0`, proposed code 14, package `ai.chernobog.companion`. An unqualified Gradle build retains baseline metadata. The staging signing script requires numerical installed-version evidence when the Renaissance candidate flag is used.

| Gate | State | Evidence or blocker |
| --- | --- | --- |
| Compatible Core and Village sources | Passed | Dedicated branches and exact revisions in [handover](FINAL-HANDOVER.md). |
| Existing Nitro infrastructure inventory | Passed | Owner's December 15 evidence for prior baseline. Recheck drift before an approved cutover. |
| Core and Village production build / TypeScript | Passed | Local candidate source builds. Turbopack broad filesystem tracing remains technical debt. |
| Core and Village regression / paired HTTP smoke | Passed | Authorisation, revision conflict, existing Social Codex, paper-control intent, Chronicle, replay, diagnostics and Cookbook. Actual host observation uses separate Nitro evidence. |
| Candidate Android unit tests, APKs and lint | Passed | 17 JVM tests, debug and unsigned release assembly, 0 lint errors. Outputs carry baseline version metadata. See the [test report](TEST-REPORT.md). |
| Native API parity | Blocked | Full relationships and scheduled check-ins, paired Overseer history and voice, full Vault record/upstream coverage, wider Chronicle history, and native Village spatial/activity acceptance. See [contract register](API-GAP-REGISTER.md). |
| Final Android visual evidence and scorecards | Blocked | Fixture prototype renders exist. Capture real Android layouts, before-and-after evidence where available, and confirm accessibility and performance on the S20 FE before scoring. |
| Host backups | Blocked | Owner-side read-only backup and integrity receipts for actual state. The repository helper has a disposable SQLite check. |
| S20 FE installed numerical version | Blocked | Existing version name and server inventory suggest code 13. Obtain authoritative numerical evidence before finalising 14. |
| Candidate signature and in-place compatibility | Blocked | Baseline certificate is known. New candidate must match it and install in place on the existing paired phone. The existing debug-derived signing identity is technical debt. |
| Candidate live gateway/bearer | Blocked | Isolated authentication passed. Actual paired phone and approved candidate backend route need verification. |
| OTA rehearsal on Nitro | Blocked | A local synthetic signed-fixture rehearsal passed. Repeat with the Nitro-signed stage and verify the live manifest hash before and after. |
| Systemd activation and rollback | Blocked | Run transient user-unit rehearsal, then production-equivalent drop-in and reversion in approved isolation. |
| Wireless physical-device acceptance | Blocked | Signed staging channel plus actual S20 FE install, data, pairing, voice, modules, accessibility, network recovery and performance. |
| Production activation and OTA publication | Pending owner approval | Passing mandatory gates and explicit authorisation are required. |

The [consolidated runbook](FINAL-CANDIDATE-RUNBOOK.md) contains the staging, backup, signing, OTA, systemd and device acceptance procedures.
