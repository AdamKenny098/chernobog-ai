# Chernobog Mobile 3.0 release candidate
       
## Scope and guardrails

Development branch: `mobile/overhaul-v2`. Package: `ai.chernobog.companion`.
Candidate: versionName `3.0.0-rc.1`, versionCode 11. The last confirmed
phone installation is 2.0.1 (code 9); 2.1.0 and subsequent source changes
have not been compiled or validated on a device.

No production server modifications, publishing, credentials transfer, real
trading, or new paid infrastructure are performed by this branch. Existing
OTA transport, device enrolment, secure credential storage, memory and
phone-core conversation are retained. The candidate is not a stable release.

## Roadmap ledger

| Milestone | Implemented in source | Remaining acceptance work |
|---|---|---|
| 2.0 OTA | Existing HTTPS, hash, package, signer and downgrade checks | Regression check against previous signed APK |
| 2.1 Hybrid shell | Obsidian/crimson/silver theme, home, navigation and settings | Build and physical device visual tests |
| 2.2 Overseer | Native private Village text, push-to-talk via existing phone-core transcription, opt-in spoken replies, separate core continuous voice and guidance | Verify real responder, text, mic, speech, cancellation and server timeouts; continuous voice with actual Overseer and owner Vault authorization not implemented |
| 2.3 Character | Shared Life System browser entry for sheet, classes, attributes, achievements | Browser session identity and existing data verification; native shared identity/data API absent |
| 2.4 Quest Log | Shared quest, Vitality and Chronicle browser shortcuts | Verify Dublin resets and single XP award with existing browser identity; native quest data API absent |
| 2.5 Inner Circle | Shared Social Codex and Companion goal browser shortcuts | Verify correct browser identity; native relationship profiles, history and reminder configuration remain incomplete |
| 2.6 Workshop/Vault | Native read-only shared project list, expandable tasks, Vault linkage state, existing Vault panel | Tracker key and read-only integration tests; native tracker edits not implemented |
| 2.7 Trade Hall | Native read-only Village paper snapshot, agent names/state/strategy, separate NAV/reserve, stale suppression | Live summary contract and data freshness tests; individual P&L/detail not exposed by this summary |
| 2.8 Notifications | Existing governed periodic worker, manual check and diagnostics, notification tap opens app | Verify permission, DND, pairing, server authorization and acknowledgement; no general autonomous messaging or new push service |
| 2.9 Cyberdeck | Landscape navigation rail, split chat, module shortcuts | Test physical landscape, keyboard, touch and microphone lifecycle |
| 3.0 Integration | Consolidated candidate, unit-test source, guarded build/publish script | Compile, tests, end-to-end live checks, signed OTA and stable acceptance |

## Backend contracts

- Existing phone-core HTTPS origin and bearer token remain in Android's
  encrypted credential store; used only for the existing chat and speech
  services. Native Village Overseer sends a separate session ID and message
  to POST /api/overseer/chat with Origin, useVault=false, and requires the
  response to confirm responder=Overseer and the session. No phone-core
  credential is sent to Village. Native Overseer local history is in memory;
  the server may retain its session. Voice input is first transcribed on
  phone core; optional spoken replies send the verified reply to phone core.
- Configure the actual private HTTPS Village origin in the app. It must
  serve the Village UI, not the phone core or OTA server. Verify live
  /api/life-system/health and /api/trade-hall before relying on them.
- Life System branch village/life-system (Village repository, inspected
  commit 5a84fbbb8a3c26f0c40475dcece4ff1c094c3870) uses HTTP-only browser
  cookies scoped to /life-system. Browser shortcuts preserve the existing
  data store but only the same browser profile and exact origin can access
  that browser character. A different browser or origin creates separate
  progress; do not assume phone and desktop character identities are synced.
  Never export browser cookies or create an independent mobile ledger.
  A future authenticated pairing API is required for native cross-device
  progression and social data.
- Workshop GET /api/project-tracker requires the Village tracker bearer key.
  The user enters it into the native screen; it is not persisted, sent to
  other endpoints, or automatically used for Overseer.
- Trade Hall GET /api/trade-hall must be the Village's validated public
  summary of the virtual-only Trade Hall. No direct brokerage or mutations.
  A timestamp outside the 180-second past / 30-second future window is
  rejected or hidden; missing values are unavailable, not zero.
- Existing reminder authorization and local notification/DND gates remain.
  WorkManager scheduling does not guarantee delivery at a specific time.

## Nitro preflight (read-only)

```bash
systemctl show chernobog-village.service -p WorkingDirectory --value
curl -fsS http://127.0.0.1:3020/api/life-system/health
curl -fsS http://127.0.0.1:3020/api/trade-hall
tailscale serve status
ss -ltn | grep -E ':(3020|10445)[[:space:]]' || true
df -h "$HOME"
```

If no existing HTTPS route points at the Village, an administrator may
separately approve a new unused tailnet-only HTTPS port (10445 is a
candidate, not verified). Do not replace the OTA 10444, phone 10443 or
Trade Hall 10000 routes. Do not expose private Village through Funnel.
If Life System is not live, use its own tested staging and promotion
procedure from the Village repository; do not overwrite the live service
or create a new character to hide missing access.

## Desktop build and release

From the existing Windows checkout, pull the development branch with
`git pull --ff-only origin mobile/overhaul-v2`, review the exact HEAD
and run from mobile/android-companion:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-ota.ps1 -ExpectedCommit <reviewed-40-character-commit>
```

Default mode builds only, runs unit tests and verifies the APK package
metadata/signature. It never uses USB and does not contact Nitro.
After acceptance of the build output, add `-Publish` to explicitly
publish the signed candidate via SSH. Publication checks the currently
published manifest, verifies the previous APK hash and signing identity,
requires a higher version code, stages both files under unique names,
and atomically replaces the manifest only after the APK is ready. A
changed live manifest stops publication. The existing debug signing key
stays on the desktop. Do not uninstall the app to bypass a signing mismatch.

## Required physical-device acceptance

1. Confirm 2.0.1 remains functional; verify private Village HTTPS route
   and existing Life System data before entering new progress.
2. Build and run all unit tests. Verify the signed package and version.
3. Publish as an explicitly approved release candidate. OTA install
   without USB; check existing device enrolment, memory and core chat.
4. Test native Overseer text, wrong origin/unavailable responder, voice,
   interruption, background transition, and switching between core/Village.
5. Check browser shortcuts use the existing character; do not assume
   cross-device sync. Verify one quest awards XP exactly once.
6. Verify tracker authentication, project and task listing; no mutations.
7. Verify Trade Hall ready, paused, missing values, invalid/stale data.
8. Verify reminder diagnostics, permission/DND blocking, server delivery
   and notification opening. Confirm no microphone while backgrounded.
9. Rotate portrait/landscape, test keyboard, nav and chat controls.
10. Check OTA again, document actual results and resolve defects before
    promoting to stable. Android does not permit normal OTA downgrade;
    a rollback must be a higher version code containing known-good source.

Desktop-independent signing/compilation remains a separate infrastructure
task; no signing secret has been exported. The user-approved development
budget is zero. No build/test execution or live verification is implied by
commits alone.
