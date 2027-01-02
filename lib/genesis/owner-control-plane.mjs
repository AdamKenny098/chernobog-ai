/**
 * Narrow staged owner-control plane. No network listener, generic dispatch,
 * runtime evidence or agent activation. A host may expose typed operations
 * only after reviewing its authenticated gateway and exclusive storage.
 */
import { createHash } from "node:crypto";
import { FOUNDING_IDENTITIES, FOUNDING_IDENTITY_IDS } from "./founding-identities.mjs";
import { openGenesisStore } from "./protected-store.mjs";
import { createGenesisOwnerDeviceIssuer } from "./owner-device-issuer.mjs";

const ids = new Set(FOUNDING_IDENTITY_IDS);
const allowedActions = ["identity.seed", "model.revise", "work.hold", "work.release-hold"];
const deny = () => { throw new Error("GENESIS_OWNER_OPERATION_DENIED"); };
const bounded = (x, max) => typeof x === "string" && x.length > 0 && x.length <= max &&
  x.trim() === x && !x.includes("\u0000");
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
function shape(value, keys) {
  if (!value || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
      Reflect.ownKeys(value).length !== keys.length) deny();
  for (const key of keys) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d?.enumerable || !Object.hasOwn(d, "value")) deny();
  }
}
function plan(value) {
  if (!value || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) deny();
  const kind = Object.getOwnPropertyDescriptor(value, "kind");
  if (!kind?.enumerable || !Object.hasOwn(kind, "value")) deny();
  switch (kind.value) {
    case "seed-founders":
      shape(value, ["kind"]);
      return { command: Object.freeze({ kind: "seed-founders" }),
        scope: { action: "identity.seed", target: "founding-set", requestDigest: digest(FOUNDING_IDENTITIES) },
        detail: { foundingIds: [...FOUNDING_IDENTITY_IDS] },
        apply: (store, ticket) => store.seed(ticket) };
    case "set-model": {
      shape(value, ["kind", "agentId", "revision", "model"]);
      const { agentId: id, revision, model } = value;
      if (!ids.has(id) || !Number.isSafeInteger(revision) || revision < 1 ||
          !bounded(model, 128) || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/.test(model)) deny();
      const request = { id, revision, model, provider: "ollama", target: "primary" };
      return { command: Object.freeze({ kind: "set-model", agentId: id, revision, model }),
        scope: { action: "model.revise", target: id, requestDigest: digest(request) },
        detail: request, apply: (store, ticket) => store.setModel(ticket, { id, revision, model }) };
    }
    case "hold":
    case "release-hold": {
      shape(value, ["kind", "agentId", "reason"]);
      const { agentId, reason } = value;
      if (!ids.has(agentId) || !bounded(reason, 1024)) deny();
      const hold = kind.value === "hold", request = { agentId, reason };
      return { command: Object.freeze({ kind: kind.value, agentId, reason }),
        scope: { action: hold ? "work.hold" : "work.release-hold", target: agentId, requestDigest: digest(request) },
        detail: request,
        apply: (store, ticket) => hold ? store.imposeWorkHold(ticket, request) : store.releaseWorkHold(ticket, request) };
    }
    default: deny();
  }
}

export function openGenesisOwnerControlPlane({ file, create = false, migrate = false,
  env = process.env, authenticate, getInstalledModels, refreshInstalledModels = async () => {} } = {}) {
  // Do not open or create state on a disabled deployment.
  if (env.CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED !== "1" || typeof getInstalledModels !== "function" || typeof refreshInstalledModels !== "function") deny();
  const issuer = createGenesisOwnerDeviceIssuer({ env, authenticate, allowedActions });
  const store = openGenesisStore({ file, create, migrate, getInstalledModels, authorize: issuer.authorize });
  let closed = false;
  function active() { if (closed) deny(); }
  async function challenge(request, command) {
    active(); const operation = plan(command);
    const c = await issuer.challenge(request, operation.scope);
    active();
    return { ...c, command: operation.command, detail: operation.detail, executionAuthorized: false };
  }
  async function confirm(request, challengeId, command) {
    active(); const operation = plan(command);
    // Refresh before issuing the final authenticated ticket; a failed refresh
    // must not allow a stale model inventory or extend an authenticated grant.
    if (operation.command.kind === "set-model") await refreshInstalledModels();
    active();
    const ticket = await issuer.confirm(request, challengeId, operation.scope);
    active();
    // No awaited or caller-controlled code between confirmed ticket and store mutation.
    const result = operation.apply(store, ticket);
    return { operation: operation.command.kind, result, executionAuthorized: false };
  }
  function revokeOutstanding() { issuer.revokeAll(); }
  function close() { if (!closed) { closed = true; issuer.revokeAll(); store.close(); } }
  return Object.freeze({ challenge, confirm, revokeOutstanding, close });
}
