# Rollback preparation

No Renaissance production activation exists at Phase 0.

The existing [Unification rollback procedure](../operation-unification-phase-2.md#owner-approved-production-gates) covers reversible systemd drop-ins and release directories. Rehearse in isolation with a reviewed activation receipt. Include the paired Phone relay separately if it terminates the existing device origin.

The existing [OTA rollback procedure](../operation-unification.md#approved-ota-publication-and-rollback) restores the saved manifest after validating the published manifest hash. Android devices that have already installed a higher version code need a corrected higher-code build using the original application ID and signing identity. Rehearse fixture publication, stale-manifest rejection, rollback, and preserved production-manifest hash before any production publication.
