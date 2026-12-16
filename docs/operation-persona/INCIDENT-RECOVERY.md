# Incident and recovery

The gateway returns deduplicable component observations, state, observation time and severity. A confirmed failure of an essential unit produces a critical state. An upstream transport failure is reported separately from the service manager. Missing observations cannot imply a successful health check.

The future incident ledger must group repeat observations by stable component and failure class, record chronology and close an incident only after a successful independent recheck. Incidents should store a reviewed proposal with its evidence identifier, affected component, confirmed or suspected cause, exact action, expected effect, risk, recovery path and deterministic verification steps. Only registered adapters may act. Treat ambiguous timeouts as unknown outcomes and escalate. Resume only after inspecting persistent policy and pending action state.

The policy ledger has fixture coverage for scopes, exact one-time approvals, target contention, revocation and persisted suspension. Persistent incident lifecycle, automatic agent reports, active action cancellation and live verification remain open.
