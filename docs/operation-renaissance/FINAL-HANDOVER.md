# Phase 0 handover

This is an interim source and regression audit for Operation Renaissance.

- **Repository and branch.** Core and Android are in `AdamKenny098/chernobog-ai` on `mobile/operation-renaissance-v3.2`, based on Core Phase II `8a4898733a1001be690673dbcb8224b398babc36`. Village contract reference is `2c2c24ab69e49960fe1f9728d39496359f4e573a`.
- **Version.** Audited source is 3.1.0-rc.2 / code 13. Target is 3.2.0. The proposed release code remains open until the release inventory is verified.
- **Changes.** Baseline records, screen and workflow inventory, API gap register, tracker, and read-only Nitro verification instructions. Application, business rules and gateway behavior were left as found.
- **Tests.** See the [test report](TEST-REPORT.md) for passing, failing, fixture-only, and unexecuted tests.
- **Visual evidence.** Baseline device screenshots remain unavailable. Renaissance prototypes and visual scorecards are pending the Phase 0 gate.
- **Capabilities.** See the [API gap register](API-GAP-REGISTER.md) for feature limitations. Implementation phases I–VI and their release outputs are pending.
- **Release.** No Renaissance APK, signing compatibility result, physical-device test or new OTA rehearsal exists. No production service or manifest was modified by this operation.
- **Remaining prerequisite.** Capture current Nitro runtime and OTA metadata, and the isolated baseline build and smoke evidence where local verification is blocked. Use the existing authorised connection and the [read-only Nitro steps](DEPLOYMENT.md). No production activation is requested.
