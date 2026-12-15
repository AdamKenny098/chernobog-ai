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
| Complete Android JVM tests | **14 passed, 0 failed, 0 skipped.** | The pinned Gradle toolchain ran endpoint policy, notification identity, voice turn detection, Village integration and navigation history tests. |
| Android debug build | **Passed.** | The official SDK tool installed and registered Android 37.0. A checksum-verified Temurin JDK 21 provided javac. Gradle built a debug APK from GitHub source commit `bf1d7442f0223ee36de364dd260c5f09ec2e9b0a`. The app uses the existing package and baseline version metadata. |
| Debug APK integrity | **Passed.** | Android build tools reported package `ai.chernobog.companion`, version `3.1.0-rc.2`, code `13` and min SDK 28. ZIP integrity and the Android Debug signature verified. SHA-256 `20e64bfb5f602201dae522fe7f0ed7352ce0ed5f84260c7075e10f2a4e20150e`. |
| Android unsigned release build | **Passed.** | `:app:assembleRelease` completed including `lintVitalRelease`. The output retains baseline version metadata and is unsigned. ZIP integrity passed. SHA-256 `e346a8d88c8b8765d2ee5c97035bb95ad028f0556c0fb546f2a4cfbcebb21ba2`. |

The workspace initially lacked a recognised SDK installation and a full Java compiler. The Android SDK manager and the local JDK resolved both. Plugin/dependency resolution used a workspace loopback relay to the existing public Maven repositories. That relay and alternate repository configuration are workspace-only. The first compilation overlapped an artwork resource addition and had a stale resource table. A clean build followed by the final-source rebuild and unit run completed successfully. The offline release attempt needed an uncached lint tool. With the dependency relay available, unsigned release assembly and vital lint passed. Physical-device execution, production signing and OTA checks remain separate.

## Final directive verification

The following checks ran against the continuation source or an explicitly separate fixture.

| Check | Result and boundary |
| --- | --- |
| Core phone, gateway, ownership and migration | **26 passed, 0 failed.** Includes fixed authorised upstreams and revision conflict handling. The existing loopback network-interface fixture was used. |
| Village regression | **46 passed, 0 failed.** Includes Social Codex owner isolation, status confirmation and confirmed paper-only Trade Hall control/performance. The Trade Hall tests used a fixture upstream. |
| Production builds and type checking | **Both passed.** Core and Village built in this workspace. The known broad filesystem trace warnings remain documented technical debt. |
| Paired HTTP smoke | **Passed with loopback interface fixture.** Disposable Core, authority and Village checked authentication, Chronicle and achievements, quest replay, relationship actions, Workshop revision conflicts, diagnostics and Cookbook CRUD. |
| OTA rules on JVM | **3 passed.** Strict manifest code and file validation, digest format, strictly newer version ordering and bounded manifest reads. |
| OTA helper rehearsal | **Passed with two synthetic, individually signed APK fixtures.** Isolated publication, stale hash rejection, rollback, and unchanged input manifest verified. Production signing and on-device acceptance remain separate. |
| Backup helper | **Passed with disposable SQLite source.** Verified the copied database with `PRAGMA integrity_check`. Nitro's actual persistent state remains to be verified. |
| Nitro, physical phone and systemd | **Blocked here.** SSH to Nitro's established private address returned network unreachable. The workspace user systemd instance is offline and no acceptance phone is attached. |
| Android candidate-source debug build | **Passed.** All 17 JVM tests passed and the debug APK assembled at Core `f955e41033cd096fa3a51ec85dd6bf32ae375d03`. APK integrity and its workspace debug signature verified. Package `ai.chernobog.companion`, version `3.1.0-rc.2`, code `13`, SHA-256 `d5785b14bc76bdffe79d527381fc86b9e471a6036ab74824f76e988fb345496b`. |
| Candidate signing preflight | **Both rejection cases passed with fixtures.** Missing installed code and a candidate code equal to installed were rejected before build or staging output. |
| Candidate-source unsigned release assembly | **Passed.** `assembleRelease` and `lintVitalRelease` completed. ZIP integrity passed. The unsigned APK retains baseline version metadata. SHA-256 `db736507877fc96a3f2914ca7b2d58fc06210284815cac52c36c06a84765fac2`. |
| Candidate-source full Android lint | **Passed.** `lintDebug` reported 0 errors, 35 warnings and 1 hint. Native accessibility and rendering still require execution on the acceptance device. |
