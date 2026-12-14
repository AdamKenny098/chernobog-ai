# Operation Renaissance

Chernobog Mobile 3.2.0 is a native Android redesign for the Samsung Galaxy S20 FE, backed by Nitro and the Chernobog OS ecosystem. Budget is €0. The product owner controls production deployment. This is a repository summary indexed to the numbered owner specification in the development brief.

| Sections | Requirements |
| --- | --- |
| 00–03 | Verify actual source, staging, and production baselines. Preserve native Kotlin, Compose, Material 3, ViewModels, coroutines, existing persistence, secure storage, gateway, Nitro builds, and OTA. Audit screens, actions, contracts, regressions, and blockers. Preserve all supported workflows and data. Document missing API fields and use honest unavailable states. Small compatible extensions are permitted. Major backend expansion requires separate approval. |
| 04–05 | Establish the Gothic, Slavic-inspired, industrial visual identity with restrained crimson, clear typography, four-dp spacing, vector icons, meaningful reduced-motion-aware animation, and shared Compose components. Cover shell, headings, controls, search, metrics, progress, status, lists, charts, tabs, feedback, dialogs, sheets, and forms. Optional audio is disabled by default. |
| 06–07 | Separate presentation, state, actions, typed domain models, repositories, networking, and business logic. Keep the server authoritative. Replace the generic renderer after achieving verified parity. Use typed navigation and restored screen state. Give Home, Overseer, Modules, and System predictable navigation, including contextual Back. Preserve legacy communication and explain its role. |
| 08 | Build a Command Centre with authoritative character, objectives, reminders, projects, and verified host or service status where available. Prioritise daily actions and independent partial states. |
| 09 | Build a dedicated conversation and voice UI with safe formatted messages, streaming and history where available, a persistent composer, actionable errors, and actual voice state. Preserve capture, permission, playback, interruption, mute, and foreground lifecycle safeguards. |
| 10–11 | Create a read-first character sheet with XP, attributes, class, skills, achievements where available, and separate vitality and editing. Create a dedicated quest journal and detail. Preserve permanent class confirmation and server-confirmed replay-safe quest completion. |
| 12 | Build searchable Inner Circle profiles and a Theo companion dashboard using authoritative relationship records, commitments, dates, memories, and goals where supported. Track the owner's follow-through. Prohibit inferred emotion scores, monitoring, and automated outreach. |
| 13 | Build a structured Vault with server search, collections, records, metadata, source provenance, and recents or related records where supported. Protect private content. |
| 14 | Build Workshop with compact project summaries, detail, supported filters and editing, and Vault links. Preserve metadata protection and sync. Use only authoritative milestones, tasks, and progress. |
| 15 | Build a clearly labelled paper-trading terminal with verified metrics, charts, trader detail, and supported controls. Distinguish paper trading, historical simulation, live feeds, and stale data. Preserve strategies, lifecycle, and financial rules. |
| 16 | Build a Village district and agent overview using verified data and existing artwork where suitable. Add agent details. A native map is conditional on suitable data and assets. |
| 17 | Build Nitro resource, topology, service, storage, and backup views. Distinguish observations, declarations, stale and unknown observations, and reported backup receipts. Preserve safe diagnostic access and protect secrets. |
| 18 | Build searchable Cookbook, recipe detail, local ingredient checks, ordered cooking mode, structured editing, and confirmed deletion. Preserve CRUD. Generation, planning, shopping, pantry, timers, and scaling are outside scope. |
| 19 | Group System settings, keep routine access configure-once, preserve credentials and advanced recovery, show accurate OTA progress and integrity, build deliberate landscape Cyberdeck, and retain reminder management and permissions. |
| 20 | Render fixture-labelled prototypes for all 14 required views before full implementation. Review the layouts together with loading and empty states, portrait and landscape, typography, and iconography. |
| 21–23 | Apply 48 dp targets, accessible labels and traversal, large text, focus, contrast, keyboard support, reduced motion, safe validation and errors. Measure representative phone performance. Preserve authentication, privacy, signing, safe test fixtures, and production boundaries. |
| 24–26 | Follow phase exits in order. Verify real functional, visual, automated, and physical-device workflows. Score every major module with evidence in seven categories. Mandatory failures block acceptance. |
| 27–30 | Use a dedicated branch and reviewable commits, keep a traceable tracker, and produce the requested source, documents, screenshots, release artifacts, checksums, and exact commit. Select the version code after verifying releases. Rehearse staged OTA and rollback. Disclose all skipped, failed, and pending work. |
| 31–32 | Deliver purpose-built native experiences with shared identity and architecture. Preserve legacy browser workflows where necessary and track native gaps. No fabricated data or tests, non-functional actions, unapproved rule changes, production publication, or infrastructure cutover. |

## Phase exits

1. **0 — Baseline and audit.** Verify source, runtime and release baseline, capture existing evidence where available, run baseline builds and regressions, and create the tracker.
2. **I — Design foundation.** Implement shared visual foundations and render 14 reviewed prototypes.
3. **II — Architecture.** Deliver shell, typed destinations, shared transport, state, models, and dedicated feature foundations.
4. **III — Core.** Validate Command Centre, Overseer, Vault, and System in that order.
5. **IV — Specialist.** Validate Character, Quest Log, Inner Circle, Workshop, Trade Hall, Village, Host Diagnostics, Cookbook, and Reminders in that order.
6. **V — Polish.** Verify accessibility, motion, all states, performance, and deliberate landscape/Cyberdeck.
7. **VI — Release preparation.** Produce evidence and a staged, reviewable candidate. Publication requires owner approval.
