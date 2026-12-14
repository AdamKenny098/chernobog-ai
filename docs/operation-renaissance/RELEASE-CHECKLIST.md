# Renaissance release checklist

Target version is 3.2.0. Gradle retains baseline version 3.1.0-rc.2 and code 13 until the actual release inventory is verified. Any locally assembled APK with baseline metadata is for isolated development.

| Gate | State | Evidence still required |
| --- | --- | --- |
| Source baseline | Verified | Pinned Phase II Core and Village; see [baseline audit](BASELINE-AUDIT.md). |
| Phase 0 Nitro runtime and inventory | Deferred by owner | Live service identities, staging inventory, OTA manifest hash and version, and installed S20 FE version. Keep keys, tokens and credentials on their original hosts. |
| Prototype review | Rendered | Gallery includes 14 product views, loading and empty fixtures, a narrow viewport and wide Cyberdeck. Native rendered evidence remains open. |
| UI implementation | Branch implementation | Dedicated routes wired. Validate remaining presentation, partial/offline states, workflow details, and accessibility on Android. |
| Native API parity | Open | See [API gaps](API-GAP-REGISTER.md). Confirm or implement supported contracts for native relationships, tracker writes, Trade Hall details/history/controls, achievement and Chronicle history, and unified voice/history as applicable. |
| Existing authentication | Open | Verify real paired origin and bearer compatibility, revocation behavior, and owner-only access. Rehearse any Phone relay changes separate from production. |
| Android build and tests | Passed in the workspace | All 14 debug unit tests, debug assembly, unsigned release assembly and vital lint passed. Repeat on Nitro with the reviewed source and production signing prerequisites. |
| Production package version | Deferred | Verify all relevant published, staged, and installed codes. Choose a strictly greater code and set version name 3.2.0 in the approved candidate. |
| Android functional regression | Open | Pairing, voice lifecycle and interruption, Vault select/search/read, progression and replay, rights, trade labels, Village links, diagnostics, Cookbook CRUD, reminders and OTA. Use isolated fixtures for write workflows. |
| Native visual evidence | Open | Capture native before/after, portrait/landscape, loading, empty, error, offline, large text and TalkBack. Record per-module acceptance scores for all seven required categories. |
| Galaxy S20 FE performance | Deferred | Cold start, navigation, scroll, long lists, memory, network recovery and landscape. Compare to the installed baseline where possible. |
| Production signing continuity | Deferred | Compare signing certificate to the currently published APK and test in-place on the S20 FE with data and pairing preserved. |
| Nitro staging build and checksums | Deferred | Retain candidate hash, source commit, version, package ID and signing comparison for review. |
| Isolated OTA and rollback | Deferred | Rehearse publish, stale manifest rejection and rollback in an isolated OTA root. Verify the production manifest's hash is unchanged. |
| Production-equivalent systemd cutover | Deferred | Rehearse activation/revert and check service data, availability and mobile auth. |
| Production deployment | Owner approval | No publication or production activation during this operation's repository work. Revisit only when all mandatory gates pass. |

Prior Phase II evidence remains in the baseline report. The verification instructions are in [Deployment](DEPLOYMENT.md) and [Rollback](ROLLBACK.md).
