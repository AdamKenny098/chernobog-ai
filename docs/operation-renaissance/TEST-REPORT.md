# Phase 0 test report

This report covers the existing Phase II baseline. No Renaissance feature code has been introduced.

| Check | Result | Scope |
| --- | --- | --- |
| Core phone and transport suite | **14 passed, 0 failed.** | Legacy text history, access control, private desktop fallback, voice/text routing, stream framing, truncation, cancellation and relay behavior. |
| Core gateway and Unification suite | **9 passed, 2 failed** on the unmodified host. | Failure paths were backup receipt observations and diagnostics persistence. The host rejects interface enumeration with `uv_interface_addresses` error 1, which prevents the second test from receiving a diagnostic payload. |
| Core gateway and Unification suite with an isolated network-interface fixture | **11 passed, 0 failed.** | Repeated the same test files with a process-only override for `node:os.networkInterfaces` that supplied one loopback interface. This verifies response behavior with a running collector and does not verify physical network observation. The relay test overlaps the phone suite. |
| Deployment helper syntax | **Passed.** | `bash -n` on both Unification scripts and the Android Nitro build/promote helpers. This does not execute activation, signing or OTA. |
| Village regression | **43 passed, 0 failed.** | Pinned files verified by GitHub blob hash. The initial run had one missing asset fixture. After that exact asset was restored, the complete suite passed. |
| Core baseline build | In progress. | Pinned source, existing isolated runtime-state build script. |
| Android baseline build | In progress. | Initial wrapper download failed. Gradle 9.6.0 was subsequently downloaded and verified against the pinned wrapper SHA-256. API 37.0 and Build Tools 36.0.0 archives matched the Google repository index. |
| Isolated paired Core/Village smoke | Pending successful builds. | Requires both builds and host observation support. |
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
