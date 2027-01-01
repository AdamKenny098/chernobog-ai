/**
 * Staging-only owner confirmation at the authenticated gateway boundary.
 * No HTTP route is registered here. The host derives exact scope from a
 * reviewed operation and passes an explicit challenge ID from confirmation.
 * Never expose this to agent/model code or use it for runtime evidence.
 */
import { randomUUID } from "node:crypto";
import { authenticateOwnerDevice } from "../unification/authority.mjs";
import { createGenesisAuthorityAdapter } from "./authority-adapter.mjs";

const ownerControls = new Set([
  "identity.seed", "identity.revise", "model.revise",
  "objective.review", "objective.resolve", "work.admit", "work.revoke",
  "work.hold", "work.release-hold", "council.review", "council.close",
  "council.link-objective", "council.message-review", "development.review", "department.review",
]);
const denied = () => { throw new Error("GENESIS_OWNER_AUTHORIZATION_DENIED"); };
const list = value => typeof value === "string" ? value.split(",").map(x => x.trim()) : [];
const idValid = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const sameScope = (a, b) => a.action === b.action && a.target === b.target && a.requestDigest === b.requestDigest;
function scopeOf(value, allowed) {
  if (!value || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
      Reflect.ownKeys(value).length !== 3) denied();
  for (const key of ["action", "target", "requestDigest"]) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d?.enumerable || !Object.hasOwn(d, "value")) denied();
  }
  if (!allowed.has(value.action) || typeof value.target !== "string" ||
      !value.target.length || value.target.length > 128 || value.target.trim() !== value.target ||
      value.target.includes("\u0000") || typeof value.requestDigest !== "string" ||
      !/^[a-f0-9]{64}$/.test(value.requestDigest)) denied();
  return Object.freeze({ action: value.action, target: value.target, requestDigest: value.requestDigest });
}

export function createGenesisOwnerDeviceIssuer({
  env = process.env, authenticate = authenticateOwnerDevice, allowedActions = [],
} = {}) {
  if (typeof authenticate !== "function" || !Array.isArray(allowedActions) ||
      allowedActions.some(action => !ownerControls.has(action))) denied();
  const allowed = new Set(allowedActions);
  const approved = new WeakMap();
  const adapter = createGenesisAuthorityAdapter({ verifyGrant: (context, scope) => {
    const grant = approved.get(context);
    approved.delete(context);
    return grant && sameScope(grant, scope) ? grant : null;
  } });
  const challenges = new Map();
  let epoch = 0;
  function currentlyAllowed(id) {
    return env.CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED === "1" && idValid(id) &&
      list(env.CHERNOBOG_UNIFICATION_OWNER_DEVICES).includes(id) &&
      list(env.CHERNOBOG_GENESIS_OWNER_DEVICES).includes(id);
  }
  async function principal(request) {
    if (env.CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED !== "1" || request?.method !== "POST") denied();
    let device;
    try { device = await authenticate(request, env); } catch { denied(); }
    if (!currentlyAllowed(device?.deviceId)) denied();
    return device.deviceId;
  }
  function prune() {
    for (const [id, row] of challenges) if (row.expiresAt <= Date.now() || !currentlyAllowed(row.deviceId)) challenges.delete(id);
  }
  async function challenge(request, exactOperation) {
    const scope = scopeOf(exactOperation, allowed);
    const startedEpoch = epoch;
    const deviceId = await principal(request);
    if (startedEpoch !== epoch) denied();
    prune();
    if (challenges.size >= 128) denied();
    const id = randomUUID(), expiresAt = Date.now() + 60_000;
    challenges.set(id, { deviceId, expiresAt, scope });
    return Object.freeze({ id, expiresAt, ...scope });
  }
  async function confirm(request, challengeId, exactOperation) {
    const scope = scopeOf(exactOperation, allowed);
    let deviceId;
    try { deviceId = await principal(request); }
    catch (error) { challenges.delete(challengeId); throw error; }
    prune();
    const row = challenges.get(challengeId);
    if (!row || row.deviceId !== deviceId) denied();
    challenges.delete(challengeId);
    if (!sameScope(row.scope, scope) || row.expiresAt <= Date.now()) denied();
    const context = Object.freeze({});
    approved.set(context, { ...scope, allowed: true, role: "owner", principalId: deviceId, expiresAt: Date.now() + 10_000 });
    return adapter.issue(context, scope);
  }
  function authorize(ticket, scope) {
    const result = adapter.authorize(ticket, scope);
    return result.allowed === true && currentlyAllowed(result.principalId) ? result : Object.freeze({ allowed: false });
  }
  function revokeAll() { epoch++; challenges.clear(); adapter.revokeAll(); }
  return Object.freeze({ challenge, confirm, authorize, revokeAll });
}
