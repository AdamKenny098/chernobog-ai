# Phase 0 test report

This report covers the existing Phase II baseline. No Renaissance feature code has been introduced.

| Check | Result | Scope |
| --- | --- | --- |
| Core phone and transport suite | **14 passed, 0 failed.** | Legacy text history, access control, private desktop fallback, voice/text routing, stream framing, truncation, cancellation and relay behavior. |
| Core gateway and Unification suite | **9 passed, 2 failed** on the unmodified host. | Failure paths were backup receipt observations and diagnostics persistence. The host rejects interface enumeration with `uv_interface_addresses` error 1, which prevents the second test from receiving a diagnostic payload. |
| Core gateway and Unification suite with an isolated network-interface fixture | **11 passed, 0 failed.** | Repeated the same test files with a process-only override for `node:os.networkInterfaces` that supplied one loopback interface. This verifies response behavior with a running collector and does not verify physical network observation. The relay test overlaps the phone suite. |
| Deployment helper syntax | **Passed.** | `bash -n` on both Unification scripts and the Android Nitro build/promote helpers. This does not execute activation, signing or OTA. |
| Village regression | **43 passed, 0 failed.** | Pinned files verified by GitHub blob hash. The initial run had one missing asset fixture. After that exact asset was restored, the complete suite passed. |
| Core baseline build | **Passed.** | The isolated-state production build completed compilation, TypeScript validation and 99 static pages. Turbopack reported existing broad filesystem trace warnings. |
| Android baseline build and tests | **Blocked before Kotlin compilation.** | The wrapper needed a manual download. Verified Gradle 9.6.0 against its pinned SHA-256 and the SDK platform and build-tools archives against Google's repository index. The official SDK still required a recognised API 37.0 installation and accepted platform licence before `testDebugUnitTest` could start. Gradle did not run its app test task or assemble an APK. |
| Village baseline build and HTTP checks | **Passed.** | The pinned Village source built with one existing filesystem trace warning. A separate disposable instance verified health, anonymous progression rejection, owner state, quest completion and duplicate rejection. |
| Isolated paired Core/Village smoke | **Passed with a network-interface fixture.** | Ran the existing Phase II script against built Core and Village plus a separate authority process with disposable databases. Verified gateway auth, progression and replay rejection, diagnostics persistence, Overseer status and Cookbook CRUD. Port preflight could not read netlink and the collector used the same process-only loopback fixture as the gateway rerun. Actual Nitro observations remain unverified. |
| Android pure JVM baseline | **9 passed, 0 failed.** | Compiled the pinned, unmodified `EndpointPolicy`, `NotificationIdentity`, and `VoiceTurnDetector` sources and their existing tests using Kotlin 2.3.21, JVM target 17, and JUnit 4.13.2. This check covers endpoint validation, notification identity, and voice turn detection. `VillageIntegrationTest`, Compose, Android lifecycle and package installation still need the Android build. |
| Production, device and visual tests | **Not executed.** | No route from this workspace to Nitro, physical S20 FE, or production OTA. No native screenshots or performance measurements. |

## Commands

Core targeted regressions used Node 24.24.0 and the lockfile. The native SQLite dependency was rebuilt with npm's install script enabled for that package.

```bash
node --test tests/phone-unification-relay.test.mjs tests/phoneCore.test.mjs \
  tests/phoneInterface.test.mjs tests/phoneInferenceRouter.test.mjs \
  tests/phoneMemory.test.mjs tests/phoneStream.test.mjs tests/phoneStreamHttp.test.mjs
node --import tsx --test tests/unification*.test.* tests/phone-unification-relay.test.mjs
```

The existing Phase II handover records prior Nitro builds, 15 Core and 43 Village tests, a paired loopback HTTP smoke, and an isolated OTA rehearsal for 3.1.0-rc.2. The historical tests are separate from the Renaissance baseline checks above.

## Continuation checks

| Check | Result |
| --- | --- |
| JVM navigation history | **2 passed.** Tested contextual Back stack, repeated destination and explicit primary history using Kotlin 2.3.21 and JUnit 4.13.2. |
| Core phone and gateway regression | **24 passed, 0 failed.** Combined existing suites with the loopback interface fixture required in this workspace. |
| Village regression | **43 passed, 0 failed.** Repeated all pinned Village tests. |
| Authenticated paired smoke | **Passed with loopback interface fixture.** Enrolled an isolated device through the existing authority and exercised progression, replay rejection, Cookbook CRUD and the Overseer diagnostics action through the paired gateway. |
| Browser prototype rendering | **Passed.** Chromium rendered all 16 samples. Checked fixture labelling, per-sample overflow on a 393 CSS pixel viewport and Cyberdeck width at a 1600 CSS pixel viewport. |
