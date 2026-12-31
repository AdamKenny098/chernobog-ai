/**
 * Staging-only, in-process Genesis decision adapter.
 * verifyGrant is a privileged host integration point, not an authenticator
 * implemented here. Default is deny. Never use caller/model approval claims,
 * chat text, transport secrets, or scoped Vault/Steward credentials as grants.
 */
import { randomUUID } from "node:crypto";
import { FOUNDING_IDENTITY_IDS } from "./founding-identities.mjs";

const ownerOnly = new Set(["identity.seed", "identity.revise", "model.revise"]);
const supervisors = new Set([
  "objective.review", "objective.resolve", "work.admit", "work.bind", "work.check",
  "work.revoke", "work.stage-result", "work.confirm-result", "work.abandon",
  "work.hold", "work.release-hold", "council.review", "council.close",
  "council.link-objective", "council.message-review", "development.review", "department.review",
]);
const participants = new Set([
  "identity.read", "model.read", "memory.read", "memory.append", "objective.propose",
  "objective.read", "work.read-result", "work.read-hold", "council.propose",
  "council.read", "council.message-propose", "council.message-read",
  "development.propose", "development.read", "department.propose", "department.read",
  "planning.read", "planning.compose",
]);
const knownAgents = new Set(FOUNDING_IDENTITY_IDS);
const bounded = value => typeof value === "string" && value.length > 0 &&
  value.length <= 128 && value.trim() === value && !value.includes("\u0000");
const denied = () => Object.freeze({ allowed: false });
const scopeValid = scope => scope && bounded(scope.action) && bounded(scope.target) &&
  typeof scope.requestDigest === "string" && /^[a-f0-9]{64}$/.test(scope.requestDigest);
function permitted(role, principalId, action) {
  if (!bounded(principalId) || !["owner", "overseer", "agent"].includes(role)) return false;
  if (role === "agent" && !knownAgents.has(principalId)) return false;
  return (role === "owner" && ownerOnly.has(action)) ||
    (role !== "agent" && supervisors.has(action)) || participants.has(action);
}

export function createGenesisAuthorityAdapter({ verifyGrant = () => null } = {}) {
  if (typeof verifyGrant !== "function") throw new TypeError("Trusted grant verifier required");
  let decisions = new WeakMap();
  function issue(authenticatedContext, scope) {
    if (!scopeValid(scope)) throw new Error("GENESIS_AUTHORIZATION_DENIED");
    const exact = Object.freeze({ action: scope.action, target: scope.target, requestDigest: scope.requestDigest });
    // The host must authenticate independently AND adjudicate this exact action.
    // The verifier may return null. An asynchronous verifier cannot be used here.
    const grant = verifyGrant(authenticatedContext, exact);
    const now = Date.now();
    if (!grant || grant.allowed !== true || grant.action !== exact.action ||
        grant.target !== exact.target || grant.requestDigest !== exact.requestDigest ||
        !permitted(grant.role, grant.principalId, exact.action) ||
        !Number.isSafeInteger(grant.expiresAt) || grant.expiresAt <= now ||
        grant.expiresAt > now + 30_000) throw new Error("GENESIS_AUTHORIZATION_DENIED");
    const ticket = Object.freeze(Object.create(null));
    decisions.set(ticket, Object.freeze({ ...exact, allowed: true, role: grant.role,
      principalId: grant.principalId, expiresAt: grant.expiresAt, decisionId: randomUUID() }));
    return ticket;
  }
  function authorize(ticket, scope) {
    const decision = decisions.get(ticket);
    if (!decision) return denied();
    // Burn even a mismatched attempt. Nothing is serialized or persisted.
    decisions.delete(ticket);
    if (!scopeValid(scope) || decision.expiresAt <= Date.now() ||
        decision.action !== scope.action || decision.target !== scope.target ||
        decision.requestDigest !== scope.requestDigest) return denied();
    return decision;
  }
  function revoke(ticket) { return decisions.delete(ticket); }
  function revokeAll() { decisions = new WeakMap(); }
  return Object.freeze({ issue, authorize, revoke, revokeAll });
}
