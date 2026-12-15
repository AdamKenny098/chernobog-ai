# Implementation tracker

The owner authorised repository-side progression with Nitro verification deferred. The table retains the original requirement inventory. Current branch implementation and verification are recorded in the [release checklist](RELEASE-CHECKLIST.md).

| Phase | Current branch scope |
| --- | --- |
| 0 | Source and isolated backend baseline recorded. Owner supplied Nitro baseline inventory and isolated verification. Physical numerical code remains open. |
| I | Visual foundation, four navigation glyphs, shared Compose controls, and rendered 14-view fixture gallery plus states. |
| II | Typed shell, history, retained screen state, module directory and shared gateway extraction. Legacy renderer is retained as inactive source pending parity verification. |
| III | Native Command Centre, paired Overseer text, Vault and settings presentation. |
| IV | Character, Quest Log, Workshop, Trade Hall, Village, diagnostics, Cookbook and Reminders. Inner Circle shares authoritative Village boards and retains browser compatibility. Profile-level parity remains open. |
| V | Voice controls, responsive shell, component contrast, service details and browser fixture layout checks. Device accessibility and performance remain open. |
| VI | Release checklist, prototype evidence and development notes. Candidate version guard and isolated rehearsal helpers are in place. Production signing, device acceptance and Nitro rehearsal remain open. |

| Requirement | Module or scope | Status | Relevant files | Test evidence | Visual evidence or dependency |
| --- | --- | --- | --- | --- | --- |
| 01.2, 02, 24.0, 27 | Source, baseline and branch | Source audited. Runtime gate open. | [Baseline audit](BASELINE-AUDIT.md), [Inventory](MODULE-INVENTORY.md), [API gaps](API-GAP-REGISTER.md) | [Test report](TEST-REPORT.md) | Existing app screenshots unavailable. Nitro and S20 FE evidence needed. |
| 04–05, 20, 24.I | Compose design system and 14 prototypes | Implemented and rendered as fixtures | Theme, components, preview catalog | Contrast and component behavior pending | Home, chat, voice, Character, Quest Log, Vault, Inner Circle, Workshop, Trade Hall, Village, Diagnostics, Cookbook, System, and Cyberdeck. |
| 06–07, 24.II | Shell, navigation, transport/state | Wired | Navigation, shell, gateway and feature repositories | Back stack and owner gateway boundaries passed; device restoration remains open | Retain secure storage and navigation-triggered audio stop. |
| 08, 24.III.1 | Command Centre | Wired | `CommandCentre.kt` | Priority actions and partial authoritative states pending | Independent data sources. |
| 09, 24.III.2 | Overseer | Wired | `CompanionNavigation.kt`, `ConversationViewModel.kt`, `VillageOverseerViewModel.kt` | Text, streaming, permission, capture, playback and interruption pending | Unified voice/history/reset contract open. |
| 13, 24.III.3 | Vault | Wired | `VaultScreen.kt`, `MemoryPanel.kt` | Browse, select, search and read pending | Village status, pagination and nested citation shapes implemented; live upstream and full records remain open. |
| 19, 24.III.4 | System | Wired | `CommandCentre.kt`, `CompanionScreen.kt`, `MobileUpdateControl.kt` | Pairing preservation, settings and updates pending | Live version, same signer and trusted origin. |
| 10, 24.IV.1 | Character | Wired | `ProgressionScreens.kt`, `ProgressionControls.kt` | Shared identity, classes, skills, calibration and vitality pending | Native achievements, newest Chronicle page and recent vitality wired; older history and name remain open. |
| 11, 24.IV.2 | Quest Log | Wired | `ProgressionScreens.kt` | Completion and replay passed through paired fixtures | Dedicated quest detail. |
| 12, 24.IV.3 | Inner Circle | Native owner boards with browser fallback | `InnerCircleScreen.kt`, `VillageLinks.kt` | Owner scope, create/update, status and delete confirmation exercised | Profile and scheduling APIs remain open. |
| 14, 24.IV.4 | Workshop | Native project writes | `OperationsScreens.kt`, `WorkshopEditor.kt`, gateway Tracker | Read/write and stale revision rejection passed | Work-card editing and retry remain in Village. |
| 15, 24.IV.5 | Trade Hall | Native paper summary, performance, ledger and global controls | `OperationsScreens.kt`, gateway Trade | Paper-report and explicit control intent fixture passed | Verify actual Nitro Trade Hall and supported wire version. |
| 16, 24.IV.6 | Village | Native registry | `OperationsScreens.kt`, gateway agent registry | Agent and district validation pending | Verify asset and district coverage. |
| 17, 24.IV.7 | Host Diagnostics | Wired | `DiagnosticsScreen.kt`, `lib/unification/diagnostics.mjs`, `lib/unification/inventory.mjs` | Metrics, safe payload and stale states pending | Some OS observations unavailable by design. |
| 18, 24.IV.8 | Cookbook | Wired | `CookbookScreen.kt`, `lib/unification/cookbook.mjs` | CRUD, editor, checklist and cooking pending | No optional image provider. |
| 19.6, 24.IV.9 | Reminders | Existing delivery redesigned | `ReminderControlPanel.kt`, `ReminderDeliveryWorker.kt` | Permission and delivery pending | Verify native supported actions. |
| 19.5, 21–23, 24.V | Cyberdeck, accessibility and performance | Partial | Landscape shell and feature screens | Large text, TalkBack, offline, start, scroll and memory pending | S20 FE measurements unavailable. |
| 24.VI, 25–30 | Release and handover | Deferred gates tracked | Existing Nitro build and promotion helpers | Isolated signed APK fixture rehearsal passed; Nitro candidate signing and physical compatibility pending | Production owner controls publication. |
