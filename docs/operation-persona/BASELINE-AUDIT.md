# Persona baseline audit

The development branch starts at verified Renaissance head `c434e53cd51281748571ab54b9a6ce3b9b311019`. Its last implementation commit is `f955e41033cd096fa3a51ec85dd6bf32ae375d03`. The compatible Village revision is `653de0d0876451eb20bbf7d741d4cf36bc0e55db`. Omen reports the current mobile installation is working. The installed package version, numerical code, signature, and exact deployment source require a device and Nitro receipt.

| Surface | Verified source behavior to preserve |
| --- | --- |
| App shell | Typed destination history includes persistent Home, Overseer, Modules and System entries, a landscape rail and the existing module routes. The Home dashboard currently requests progression, Tracker and diagnostics. |
| Conversation | The gateway and Phone Core expose distinct conversation paths. Phone Core shares an in-memory turn list between its text and voice modes. Village has a separate compatibility interface. Existing server memory and conversation identifiers must survive any migration. |
| Voice | Phone Core acquires microphone permission before capture. Route changes and the activity stop release active audio. Any foreground-service lifecycle requires independent permission, privacy and interruption tests. |
| Modules | Character, Quest Log, Inner Circle, Reminders, Vault, Cookbook, Workshop, Trade Hall, Village, diagnostics and Cyberdeck are reachable. Nested memory, guidance, legacy conversation and browser functionality remain part of the regression inventory. |
| Authentication | Core's existing gateway uses the Overseer device authority, revocation and an owner allowlist. Mobile retains its secure pairing store and explicit legacy recovery settings. |
| System | Device health, permissions, Alkimii integration, reminders, Phone Core settings, diagnostics and update controls ship with existing routes. Diagnostics already collect scoped service, upstream, host and backup observations. |
| OTA | Existing package is `ai.chernobog.companion`. The client checks package, signer, digest, candidate version and required installer consent. Repository defaults and installed artifacts can differ. The exact stable, test and historical inventory is required before assigning a Persona version code. |
| Backup | Renaissance documents Nitro backups and private OTA rehearsal and includes constrained helper commands. Previous synthetic backup/OTA checks passed. Current live database backups, integrity receipts and recovery remain host-dependent. |

Use the [Renaissance release checklist](../operation-renaissance/RELEASE-CHECKLIST.md) and [previous test report](../operation-renaissance/TEST-REPORT.md) for inherited evidence. Persona will retain package identity, configure-once pairing and the existing production OTA route. No Persona deployment has been authorised.
