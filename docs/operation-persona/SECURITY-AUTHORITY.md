# Security and authority

| Level | Intended control |
| --- | --- |
| 0 Observe | Existing owner-authorised reads. No executable action registration. |
| 1 Maintain | Exact registered action and target, explicit agent scope, and an approval unless the owner enables routine execution for the scoped profile. |
| 2 Modify | Exact scoped capability and time-limited, single-use owner approval. |
| 3 Administer | Exact scoped capability and time-limited, single-use owner approval. Administrative adapters must be separately reviewed and isolated. |

The isolated SQLite authority foundation validates the exact actor, action, target and incident-evidence identity. It atomically consumes approvals and reserves one active attempt per target. Records distinguish admission, denial and reported adapter outcome. An expired or invalidated approval cannot admit an action. Revocation, district suspension and emergency mode persist through restarts. A return to normal requires an owner principal, a verified recovery indication and no in-flight reservations. These tests use fixture registrations and no external action executor.

Before integration, bind principals to the authenticated owner authority and a service-owned agent identity; prohibit language models from calling the store directly. The verification indication and action outcome must come from deterministic adapters, with protected essential services excluded. Add action-specific timeouts, safe containment, district resumption, retention, private store permissions and signature or digest binding of immutable incident evidence. Verify emergency mode covers all authorised mutation entry points before exposing it as global protection. Connect existing Autonomous/agent execution only after supported cancellation semantics and audit attribution are proven.
