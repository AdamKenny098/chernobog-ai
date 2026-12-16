# Operation Persona — Chernobog Mobile 3.3

Product owner Omen. Project Chernobog AI. Repository `AdamKenny098/chernobog-ai`. Predecessor Operation Renaissance. Target version 3.3.0. Development branch `mobile/operation-persona-v3.3`. Budget €0.

This repository specification records the owner-issued requirements in their original section order. The owner-issued directive governs approval and scope.

## 1. Executive directive

Turn the functional Renaissance application into a recognisable and cohesive personal AI companion. The Overseer is the primary personality through which Omen interacts with the ecosystem. Follow the approved product design and obtain owner approval for material departures.

## 2. Non-negotiable requirements

Preserve all existing 3.2 functions, application data, pairing, credentials, conversation history, memory and OTA behaviour. Retain the single configuration flow, Nitro hosting and Samsung Galaxy S20 FE compatibility. Do not rely on the owner's desktop, paid dependencies or service-specific Android configuration. Keep internal infrastructure private. Every action must be authenticated, authorised and auditable. Never grant unrestricted access, represent unavailable actions as functional, invent successful execution or telemetry, or publish without explicit release approval.

## 3. Application architecture

Home is the Companion, Overseer is the Intelligence, Modules is the Ecosystem and System is the Machinery. Use Home, Modules and System as the only primary tabs. The dedicated Overseer screen is reached through the Home orb and contextual actions. Give each area a distinct purpose.

## 4. Global visual identity

Use an original salvaged retrofuturistic industrial aesthetic inspired by Fallout 4 and raider machinery. Create Chernobog artwork without copying proprietary characters, logos, interface assets or illustrations. Use Raider Crimson with background `#121012`, secondary surfaces `#35191C`, accent `#D93642` and secondary text `#B5B5B5`. Use green for healthy, amber for warnings, red for critical or destructive and grey for unavailable. Keep brand and status meanings clear.

Use legible terminal-inspired technical typography and modern body and chat text. Apply restrained scanlines, industrial textures, metallic detail, mechanical orb housing and responsive movement. Meet accessibility and reduced-motion requirements. Share colours, typography, spacing, controls, cards, charts, dialogues, status, navigation, loading/error/empty states, counters, permission and confirmation components. Supported module identities may extend them.

## 5. Home

Lead with the oversized mechanical Overseer orb, followed by the personal greeting, operational condition and actionable attention. Use breathing for idle, actual audio feedback for listening and speaking, circulation for thinking, distinct warning and critical illumination, and dim inactive appearance when disconnected. Never show listening while the microphone is inactive. Tap starts voice and long-press opens text. Provide an accessible text alternative.

Ground the greeting, agent reports and operational claims in real data. Collapse healthy health details and automatically expand relevant critical issues. Show affected services, observation timestamps and access to diagnostics. Distinguish stale and unknown. Present notifications as Overseer communications with severity, affected component, timestamp, description, available recommendation and permitted executable actions such as inspect, authorise or dismiss. Dismissal leaves the underlying incident intact.

Keep ordinary module shortcuts, progression, quest lists, trading, project tracking and detailed telemetry within their respective destinations. Verify both orb gestures, contextual greetings, expand/collapse, real incident presentation, permissions and disconnected behaviour.

## 6. Overseer

Implement a dedicated voice experience with a reactive orb, actual transcript and response subtitles, listening/speaking indicators, microphone, mute, disconnect, connection and text-mode transition. Expose voice only when supported. Use readable message bubbles, scrollable history, composer, send, loading, errors, retry and supported attachments in text mode. Keep terminal effects out of the conversation flow.

Provide a continuous primary conversation and searchable, revisit-able archives. Keep persistent memory separately from the visible transcript and keep model context bounded. Preserve existing conversations when migrating, use existing Vault and memory services, and share history and conversation identity across text and voice. Prevent duplicate submissions and preserve task context and connection state.

Enable image, camera, document, Vault references, agent delegation, project work or task execution only where the underlying capability works and authority allows it. Upload alone does not establish model interpretation.

Support in-app minimised voice with unobstructed restore, mute and end controls. Support continued user-initiated conversation through other apps, the background and device lock where Android permits. Use supported foreground-service permissions, persistent notification with mute and disconnect, visible microphone state and optional permission-gated overlay. Respect denial, revocation and platform limitations.

Use verified events and schedules for briefings, reminders, agent completions, critical alerts and check-ins. Configure quiet hours and priority, deduplicate unchanged incidents, rate-limit delivery and require explicit opt-in for spoken interruptions. Verify continuity, archival preservation, subtitles, background and floating behaviour, and microphone permission.

## 7. Modules

Build a flat scrollable four-column launcher with illustrated coloured tiles and short labels. Feature Character, Cookbook and Trade Hall. Preserve all remaining module workflows. Future district grouping should fit the design without introducing folders in 3.3. Create original consistent retro cartoon illustrations legible at small size.

Long press enters arrangement mode. Support drag and drop and an accessible alternative. Persist arrangement across restarts and upgrades and append new modules without resetting existing positions. Do not auto-reorder by usage. Use genuine, synchronised and deduplicated unread or actionable counters, hidden at zero. Preserve existing module interfaces pending separate redesign approval. Verify layout, persisted state, access, back behaviour and data preservation on the S20 FE.

## 8. System

Combine truthful live Nitro telemetry and history with infrastructure/services, device management, updates, Overseer configuration, notifications/permissions, diagnostics/logs, authority and emergency categories. Graph CPU, RAM, storage, network and uptime as applicable with current readings, units, range and freshness. Represent missing samples and disconnection explicitly and keep collection low overhead.

Discover service identities, versions, states, dependencies, internal ports, authorised addresses and deployment information through centralised configuration. Keep secrets server-side. Inspect status, uptime and approved logs and run checks. Start, stop and restart only approved services through explicit action and target allowlists. Protect authentication, network, gateway and emergency control. Remote shell commands are outside scope.

The Overseer may detect and recommend, request approval, run approved maintenance and report results after independent verification. Attribute each action and keep recovery history.

## 9. Release management

Show installed/available versions, automatic discovery, changelog, explicit stable and experimental channels, download progress, installation status, release history and update notifications. Retain package and production signing. Verify integrity, selected channel and monotonic version codes. Obtain Android installation approval, preserve app data and pairing, and never silently switch a stable device to experimental.

Audit live, staged and historical inventory before assigning the numerical code. Document forward rollback and recovery when direct Android downgrade is unavailable.

## 10. Intelligent recovery

The incident lifecycle is detection, evidence, component identification, probable cause, plain-English explanation, proposal, authority determination, approval, execution, verification, recorded outcome and escalation. Proposals identify the incident, evidence, cause confidence, action, desired outcome, risk, permissions, rollback and verification steps.

Use registered actions only, never model-generated shell commands or unrestricted root. Limit time, retries and contention, audit attempts, stop a failed repair and escalate according to policy.

## 11. Graduated authority

Level 0 Observe reads approved logs, health, telemetry and service states, and may recommend. Level 1 Maintain is allowlisted routine recovery, with independent execution only under explicit owner policy. Level 2 Modify proposes and executes scoped approved changes with explicit material-change approval. Level 3 Administer covers specific approved deployments and infrastructure procedures and always requires explicit approval.

Enforce deny-by-default per-agent scope, ceiling, revocation, expiry, restrictions, district suspension and complete auditing in the backend. Bind each approval to the exact proposed action and reject reuse, agent self-escalation, self-approval and product-owner restriction overrides.

## 12. Emergency control

Support global, individual and district suspension, permission revocation, read-only safe mode, incident inspection, controlled recovery and explicit resumption. Stop creation of new autonomous work and safely contain active work where possible. Retain essential infrastructure, login, data, diagnostics and available conversation. Record emergency events without relying on the language model. Preserve suspension across restarts. Resumption requires owner action after relevant conditions are verified.

## 13. Backend architecture

Reuse central device pairing, gateway, service discovery and configuration. Apply server-side authorisation and registered adapters. Persist incidents, notifications, policies and attributable execution audits. Inspect existing systems before creating replacements or new data stores.

## 14. Development phases

| Phase | Deliverable and exit gate |
| --- | --- |
| 0 Baseline | Verify branch, installed version, deployment, mobile functions, authentication, OTA, backup and regression. Record unverified facts, create the branch and document a comparison baseline. |
| I Framework | Implement tokens, components, navigation, original visual direction and accessibility. Render Home, Overseer, Modules and System and obtain approval of material visual decisions before finalising. |
| II Home | Implement the companion layout and existing health/notification integration. Verify navigation and pairing. |
| III Overseer | Verify conversation continuity, voice, existing history and supported Android background behaviour. Track dependencies explicitly. |
| IV Modules | Implement and verify the four-column launcher, existing access and durable arrangement. |
| V System | Deliver truthful infrastructure, history, inventory, settings, releases and diagnostics. Preserve OTA and expose securely supported actions only. |
| VI Authority and recovery | Implement restricted adapters, policies, approvals, incident lifecycle, emergency and audit. Test in isolation before production eligibility. |
| VII Integration | Test Android, gateway, Overseer, Village, modules, voice, notification, authority, emergency and OTA. Resolve or document blockers. |
| VIII Controlled release | Prepare audited code, signed APK, changelog, manifest, migration/test evidence and recovery/deployment instructions. Require owner approval before production publication. |

## 15. Testing

Regress pairing, existing tokens, conversations, Vault, Character, Cookbook, Trade Hall, every remaining module, diagnostics, OTA and settings. Test Android launch, restart, background, device lock, network transitions, process death, denied/revoked permissions, configuration changes and in-place upgrades.

Exercise authentication, revoked/insufficient rights, expired/replayed approvals, unauthorised actions, escalation, conflicting actions, emergency suspension, safe mode and persistence across restarts. Verify migration, archives, arrangement, notifications, incidents and policy persistence. Rehearse recovery from failed migration.

Simulate unreachable Nitro, Overseer outage, service failure, stalled agents, missing and stale telemetry, failed maintenance and interrupted downloads or installs with isolated data. On the S20 FE check readability, touch, long press, launcher, voice, background, permissions, notifications, overlay, battery, system resources, updates and pairing. Mark physical results only when observed.

## 16. Autonomy and change control

The owner authorises inspection, branch creation, audit, concepts, approved implementation, backend work, tests, isolated integration and staging, and development pushes. Proceed in order where dependencies permit. Continue independent work during owner visual review or host unavailability. Document blockers. Production changes and activation of autonomous execution require separate authorisation.

## 17. Development documentation

Maintain this specification, baseline, design system, approval record, architecture and dependencies, progress, security and recovery requirements, regression report, physical checklist, release/rollback plan and notes. Record phase scope, changes, commits, verification, results and unresolved work.

## 18. Definition of done

Approved design, three tabs, Companion Home, full approved Overseer, launcher, truthful System, release management, enforceable authority and model-independent emergency controls are required. Preserve existing functionality and data. Security, regression and physical acceptance must pass. Prepare the verified candidate and obtain publication approval. When constrained, report verified partial delivery and exact outstanding requirements.

## 19. Product vision

The Overseer is the ecosystem's personality. Modules expose capabilities, System exposes machinery and authority and emergency control keep the owner in control.

## 20. Execution order

Start with the Renaissance baseline. Follow the phase order and continue independent work where prerequisites permit. Preserve functionality, security and accurate reporting. Production release waits for verification and approval.
