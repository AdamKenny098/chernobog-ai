# Android baseline module inventory

The active routes below come from `CompanionNavigation.kt` at the pinned Phase II revision. Sources are under `mobile/android-companion/app/src/main/java/ai/chernobog/companion/`.

| Route | Product surface | Baseline presentation and workflows |
| --- | --- | --- |
| 0 | Command Centre | `CommandCentre.kt` renders a fixed operator label and stacked module entry points. It has no authoritative summary. |
| 1 | Phone Core | `ConversationPanel` or `CyberdeckConversation` retains typed input, streaming, new conversations, single capture, continuous voice, mute, interruption, and playback. Uses separate legacy credentials. |
| 2, 17 | Vault | `UnifiedPanel.kt` offers gateway list/select/browse/search. `MemoryPanel.kt` retains the separate legacy experience. |
| 3 | System | `SystemHub`, `CompanionScreen.kt`, and `ConversationSettings` contain pairing, recovery, session, voice and connection, readiness, notification access, and mobile/device health controls. `MobileUpdateControl.kt` lives in the global header. |
| 4, 18 | Character | Shared progression renderer and `ProgressionControls.kt` provide XP, quests, calibration, permanent class selection, skill unlock, and today's vitality. Legacy Village browser links covers sections such as achievements. |
| 5 | Quest Log | Another entry to the same full progression panel. Includes the existing server-validated completion action. |
| 6 | Inner Circle | `LifeModule` links to Social Codex and Theo in the Village browser. No native relationship client is wired. |
| 7 | Workshop | Generic gateway Tracker list. The separate `WorkshopPanel` and typed read parser exist in `VillageReadClient.kt` and are outside the active destination switch. |
| 8 | Trade Hall | Gateway summary in `UnifiedPanel.kt`. A separate Trade Hall client and view exist outside the active destination switch. |
| 9 | Cyberdeck | `CyberdeckPanel.kt` provides a landscape layout and module shortcuts. The landscape shell exposes a narrow primary navigation rail. |
| 10 | Overseer guidance | Legacy Village browser guidance route for quests and progression. |
| 11 | Reminders | `ReminderControlPanel.kt` and scheduled workers manage policy refresh, permission, local notification channel, and authorised delivery. |
| 12, 16 | Overseer | Paired text-only request in the generic panel, plus dedicated Nitro status action. `VillageOverseerPanel.kt` preserves separately configured Village chat, recording and playback, with links to Phone Core and guidance. |
| 13 | Village | Generic agent registry/status summary through the gateway. |
| 14 | Host Diagnostics | Generic raw host counters, system/user service rows, upstream probes, ports and owner observations, and backup receipts. |
| 15 | Cookbook | Gateway CRUD with recipes loaded into a multiline editor. Confirmed deletion exists. Ingredient checking and cooking steps have no dedicated UI. |

`MainActivity.onStop` and route changes stop active conversation audio. The redesign must preserve both lifecycle paths and permission result boundaries. Device and notification background services are separate from the conversation microphone lifecycle.

Preserve Alkimii-specific access, notification, heartbeat, and reliability workflows exposed by the app while restructuring System. The Android package identity is `ai.chernobog.companion`.
