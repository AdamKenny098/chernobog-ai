# Release and rollback

Target version is 3.3.0 with package `ai.chernobog.companion`. The current branch retains the baseline Gradle defaults and existing Renaissance opt-in build properties. Assign a Persona version code only after checking the actual S20 FE installation, all private staging releases, the current stable manifest and historical release inventory. Record the production signing fingerprint through the existing Nitro trust path.

Rehearse release procedures on isolated Nitro paths and preserve the live channel. Before enabling the optional archive, back up Phone Core's legacy conversation directory and owner-memory storage, and run import against a disposable copy. The archive leaves the legacy JSON files untouched. New archived turns are written to SQLite, so disabling the optional archive would restore the older legacy view. Retain the SQLite database and its integrity receipt for recovery. A tested transcript export or forward rollback is required before live enablement.

Use the existing private OTA verifier and Android's installer consent. A manifest rollback restores the channel pointer. A handset that already received a higher version code requires a signed forward recovery release and migration compatibility. Release signing, Nitro activation, OTA publication and S20 FE evidence remain separate gates.
