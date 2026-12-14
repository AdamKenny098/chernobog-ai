# Renaissance development handover

Core and Mobile development is on `AdamKenny098/chernobog-ai`, branch `mobile/operation-renaissance-v3.2`, based on Phase II `8a4898733a1001be690673dbcb8224b398babc36`. The Village contract reference is `2c2c24ab69e49960fe1f9728d39496359f4e573a`. Use the exact branch commit supplied with a build for release review.

The owner authorised repository-side progression with Nitro verification deferred. The branch has the shared Compose theme and controls, typed navigation/history, shared gateway transport and dedicated module routes. Home, Overseer text, Vault, System, Character, Quest Log, Workshop, Trade Hall, Village, diagnostics and Cookbook are wired to the existing contracts. Reminders retain their existing scheduling and permission behavior. Inner Circle provides the existing Village Social Codex and Theo links pending a native API. Phone Core and Village conversations retain their distinct transports and foreground microphone restrictions. The generic renderer is inactive and preserved in source for parity comparison.

Existing pairing storage, gateway identity, server progression rules, quest replay protection, Cookbook persistence, and paper-trading logic are preserved in source. See the [test report](TEST-REPORT.md) for what has actually been exercised. The [visual review](VISUAL-REVIEW.md) contains browser-rendered fixture prototypes. Native screenshots, TalkBack, device performance and acceptance scoring remain open.

Android still reports 3.1.0-rc.2 / code 13 in source. Assign 3.2.0 and its release code after reading current Nitro and installed-device metadata. No Renaissance production signing result, physical-device acceptance or OTA rehearsal exists. Repository development did not change production services or the OTA manifest.

The [release checklist](RELEASE-CHECKLIST.md) collects the open release gates and native-parity limitations. The [Nitro verification instructions](DEPLOYMENT.md) use the existing authorised connection when it becomes available. Production activation and OTA publication remain separately controlled by the product owner.
