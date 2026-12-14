# Implementation tracker

The owner authorised repository-side progression with Nitro verification deferred. The table retains the original requirement inventory. Current branch implementation and verification are recorded in the [release checklist](RELEASE-CHECKLIST.md).

| Phase | Current branch scope |
| --- | --- |
| 0 | Source and isolated backend baseline recorded. Live Nitro and current device inventory deferred. |
| I | Visual foundation, four navigation glyphs, shared Compose controls, and rendered 14-view fixture gallery plus states. |
| II | Typed shell, history, retained screen state, module directory and shared gateway extraction. Legacy renderer is retained as inactive source pending parity verification. |
| III | Native Command Centre, paired Overseer text, Vault and settings presentation. |
| IV | Character, Quest Log, Workshop, Trade Hall, Village, diagnostics, Cookbook and Reminders. Inner Circle stays explicitly browser-backed while the native API is absent. |
| V | Voice controls, responsive shell, component contrast, service details and browser fixture layout checks. Device accessibility and performance remain open. |
| VI | Release checklist, prototype evidence and development notes. Final package identity, signing, native visuals, device tests and isolated OTA are unverified. |

| Requirement | Module or scope | Status | Relevant files | Test evidence | Visual evidence or dependency |
| --- | --- | --- | --- | --- | --- |
| 01.2, 02, 24.0, 27 | Source, baseline and branch | Source audited. Runtime gate open. | [Baseline audit](BASELINE-AUDIT.md), [Inventory](MODULE-INVENTORY.md), [API gaps](API-GAP-REGISTER.md) | [Test report](TEST-REPORT.md) | Existing app screenshots unavailable. Nitro and S20 FE evidence needed. |
| 04–05, 20, 24.I | Compose design system and 14 prototypes | Implemented and rendered as fixtures | Theme, components, preview catalog | Contrast and component behavior pending | Home, chat, voice, Character, Quest Log, Vault, Inner Circle, Workshop, Trade Hall, Village, Diagnostics, Cookbook, System, and Cyberdeck. |
| 06–07, 24.II | Shell, navigation, transport/state | Wired | Navigation, shell, gateway and feature repositories | Back, restoration, auth, decode and state tests pending | Retain secure storage and navigation-triggered audio stop. |
| 08, 24.III.1 | Command Centre | Wired | `CommandCentre.kt` | Priority actions and partial authoritative states pending | Independent data sources. |
| 09, 24.III.2 | Overseer | Wired | `CompanionNavigation.kt`, `ConversationViewModel.kt`, `VillageOverseerViewModel.kt` | Text, streaming, permission, capture, playback and interruption pending | Unified voice/history/reset contract open. |
| 13, 24.III.3 | Vault | Wired | `VaultScreen.kt`, `MemoryPanel.kt` | Browse, select, search and read pending | Source provenance and staged record shape. |
| 19, 24.III.4 | System | Wired | `CommandCentre.kt`, `CompanionScreen.kt`, `MobileUpdateControl.kt` | Pairing preservation, settings and updates pending | Live version, same signer and trusted origin. |
| 10, 24.IV.1 | Character | Wired | `ProgressionScreens.kt`, `ProgressionControls.kt` | Shared identity, classes, skills, calibration and vitality pending | Missing name, achievement/Chronicle and historical vitality contract. |
| 11, 24.IV.2 | Quest Log | Wired | `ProgressionScreens.kt` | Completion and replay pending | Dedicated quest detail. |
| 12, 24.IV.3 | Inner Circle | Browser-backed | `InnerCircleScreen.kt`, `VillageLinks.kt` | Legacy profile and Theo navigation pending | Native relationship parity gap. |
| 14, 24.IV.4 | Workshop | Read-only native | `OperationsScreens.kt`, gateway Tracker | Read, protected edit and Vault link pending | Gateway writes missing. |
| 15, 24.IV.5 | Trade Hall | Native summary | `OperationsScreens.kt`, gateway Trade | Authoritative portfolio/trader validation pending | History, profile and control parity gaps. |
| 16, 24.IV.6 | Village | Native registry | `OperationsScreens.kt`, gateway agent registry | Agent and district validation pending | Verify asset and district coverage. |
| 17, 24.IV.7 | Host Diagnostics | Wired | `DiagnosticsScreen.kt`, `lib/unification/diagnostics.mjs`, `lib/unification/inventory.mjs` | Metrics, safe payload and stale states pending | Some OS observations unavailable by design. |
| 18, 24.IV.8 | Cookbook | Wired | `CookbookScreen.kt`, `lib/unification/cookbook.mjs` | CRUD, editor, checklist and cooking pending | No optional image provider. |
| 19.6, 24.IV.9 | Reminders | Existing delivery redesigned | `ReminderControlPanel.kt`, `ReminderDeliveryWorker.kt` | Permission and delivery pending | Verify native supported actions. |
| 19.5, 21–23, 24.V | Cyberdeck, accessibility and performance | Partial | Landscape shell and feature screens | Large text, TalkBack, offline, start, scroll and memory pending | S20 FE measurements unavailable. |
| 24.VI, 25–30 | Release and handover | Deferred gates tracked | Existing Nitro build and promotion helpers | Candidate, signing, physical compatibility and isolated OTA pending | Production owner controls publication. |
