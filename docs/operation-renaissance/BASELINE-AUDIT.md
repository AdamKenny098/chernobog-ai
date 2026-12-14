# Phase 0 baseline audit

**Status: source baseline verified. Runtime and release gates are open.**

| Component | Verified source or prior observation |
| --- | --- |
| Core and Android | `AdamKenny098/chernobog-ai`, `integration/operation-unification-phase-2` at `8a4898733a1001be690673dbcb8224b398babc36`. Remote and local refs agree. Candidate source is 3.1.0-rc.2, code 13, package `ai.chernobog.companion`. |
| Village | `AdamKenny098/chernobog-village`, `integration/operation-unification-phase-2` at `2c2c24ab69e49960fe1f9728d39496359f4e573a`. GitHub verified the branch and pinned files. The repository required authenticated content access. |
| Branch selection | Core Phase II contains its default branch and is 53 commits ahead. Village Phase II contains its default branch and is 22 commits ahead. Renaissance is based on Core Phase II to carry forward the unified identity and progression work. |
| GitHub releases | Both GitHub Releases collections returned no entries at audit time. GitHub Releases do not establish Nitro's OTA state. |
| Nitro staging | The prior Phase II handover reports 3.1.0-rc.2 / code 13, independent test builds, and isolated OTA with a disposable signer. The current staging directory and candidate artifact remain unverified. |
| Nitro production | Prior handover and the owner's earlier December 14 verification report 3.0.0-rc.1 / code 11 in the live manifest. SSH from this workspace to the established tailnet endpoint returns network unreachable. Current live server and OTA state remain unverified here. |
| Physical phone | The Galaxy S20 FE, installed package, paired origin, and signing compatibility remain unverified from this workspace. |

## Source findings

- The Command Centre uses a hard-coded operator identity and repetitive module tiles, and has no current character, reminders, objective, or observed host summary.
- Navigation uses integer routes. Its default Back action skips the current parent and goes Home. Top-level icons are Unicode text.
- The active Compose theme uses `#C85B70` and `#F19AA9` accents with default Material typography and shape foundations.
- The generic renderer calls the authenticated gateway, holds UI data as `Any` or `JSONObject`, and renders eight unrelated routes. Character and Quest Log share a full progression panel.
- Vault search is server-side. The progression, recipe and diagnostic interfaces currently render values or forms with limited visual hierarchy. The active Trade Hall route exposes a summary; separate legacy typed parsers exist.
- System exposes separate legacy phone and Village configuration. Navigation and `MainActivity.onStop` both stop active audio and need corresponding regression checks during restructuring.
- Existing app screenshots could not be collected because neither the paired device nor an emulator is available in this workspace. A source approximation would not establish actual baseline rendering.

## Blocking evidence

1. Confirm the current Nitro Core/Village release identity, isolated staging artifacts, OTA manifest, and installed/staged version codes before selecting a 3.2.0 version code.
2. Confirm the existing S20 FE paired HTTPS entry, existing credential compatibility, owner access, and real module reachability without re-enrolment. Keep credentials on the device.
3. Rehearse the systemd cutover and rollback in an isolated production-equivalent setup. If Phone terminates the current paired origin, verify its separate fixed relay routes and recovery.
4. Verify the same signing certificate and an in-place S20 FE upgrade with application data and pairing preserved. Repeat isolated OTA and rollback for the Renaissance candidate.
5. Keep existing native-parity gaps visible. See the [API gap register](API-GAP-REGISTER.md) for relationships, Chronicle, historical vitality, Tracker writes, Trade Hall details and controls, voice and diagnostics coverage.

See the [test report](TEST-REPORT.md) for tests executed here, the [inventory](MODULE-INVENTORY.md) for active routes, and the [implementation tracker](IMPLEMENTATION-TRACKER.md) for the phase gates.
