/**
 * Genesis protected identity data contract.
 *
 * This module performs validation only. It does not create, register, run,
 * authorize, rename or persist an agent. The existing runtime must integrate
 * the contract through an independently authorized, durable state boundary.
 */
import { createHash } from "node:crypto";

export const IDENTITY_SCHEMA_VERSION = 1;

const ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const CONTROL = /[\u0000-\u001f\u007f]/u;
const REQUIRED_KEYS = Object.freeze([
  "schemaVersion", "identityRevision", "stableId", "department", "roleLabel",
  "reportsTo", "mission", "coreTraits", "responsibilities", "behavioralBoundaries",
]);
const KEY_SET = new Set(REQUIRED_KEYS);

function reject(field, reason) {
  throw new TypeError(`Invalid protected identity: ${field} (${reason})`);
}

function assertRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    reject("identity", "plain object required");
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    reject("identity", "plain object required");
  }
  const fields = Reflect.ownKeys(value);
  if (fields.length !== REQUIRED_KEYS.length ||
      fields.some(key => typeof key !== "string" || !KEY_SET.has(key))) {
    reject("identity", "missing or unknown fields");
  }
  for (const key of REQUIRED_KEYS) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, "value")) {
      reject(key, "own enumerable data property required");
    }
  }
}

function identifier(value, field) {
  if (typeof value !== "string" || value.length > 64 || !ID.test(value)) {
    reject(field, "stable lowercase identifier required");
  }
  return value;
}

function text(value, field, max) {
  if (typeof value !== "string" || value.length < 1 || value.length > max ||
      value.trim() !== value || CONTROL.test(value)) {
    reject(field, "bounded, nonempty, single-line text required");
  }
  return value;
}

function list(value, field, maxItems, maxText) {
  if (!Array.isArray(value) || value.length < 1 || value.length > maxItems) {
    reject(field, "bounded nonempty list required");
  }
  // Reject sparse arrays, accessors and extra own properties. Identity is
  // canonical JSON-shaped data, not an executable object.
  const keys = Reflect.ownKeys(value);
  if (keys.length !== value.length + 1 || !keys.includes("length")) {
    reject(field, "dense list required");
  }
  const items = [];
  for (let i = 0; i < value.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
    if (!descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, "value")) {
      reject(field, "dense data-only list required");
    }
    items.push(text(descriptor.value, field, maxText));
  }
  if (new Set(items).size !== items.length) {
    reject(field, "duplicate item");
  }
  return Object.freeze(items);
}

/**
 * Validate and return an immutable canonical copy. identityRevision is data
 * for a future owner-authorized revision transaction; this parser never grants
 * permission to write a revision. Model, memory, names, live status and grants
 * belong to separate state/contracts, not protected identity.
 */
export function parseProtectedIdentity(value) {
  assertRecord(value);
  if (value.schemaVersion !== IDENTITY_SCHEMA_VERSION) {
    reject("schemaVersion", "unsupported version");
  }
  if (!Number.isSafeInteger(value.identityRevision) || value.identityRevision < 1) {
    reject("identityRevision", "positive safe integer required");
  }
  const stableId = identifier(value.stableId, "stableId");
  const reportsTo = identifier(value.reportsTo, "reportsTo");
  if (stableId === reportsTo) reject("reportsTo", "self-supervision forbidden");

  return Object.freeze({
    schemaVersion: IDENTITY_SCHEMA_VERSION,
    identityRevision: value.identityRevision,
    stableId,
    department: identifier(value.department, "department"),
    roleLabel: text(value.roleLabel, "roleLabel", 80),
    reportsTo,
    mission: text(value.mission, "mission", 500),
    coreTraits: list(value.coreTraits, "coreTraits", 12, 200),
    responsibilities: list(value.responsibilities, "responsibilities", 20, 240),
    behavioralBoundaries: list(value.behavioralBoundaries, "behavioralBoundaries", 16, 300),
  });
}

/**
 * Validate a bounded, ordered set for a single proposed registry import.
 * Uniqueness is scoped to this set; the actual registry must enforce durable
 * global uniqueness and validate supervisors/departments transactionally.
 */
export function parseIdentitySet(values) {
  if (!Array.isArray(values) || values.length < 1 || values.length > 128) {
    reject("identity set", "bounded nonempty array required");
  }
  if (Reflect.ownKeys(values).length !== values.length + 1) {
    reject("identity set", "dense data-only array required");
  }
  const identities = [];
  for (let i = 0; i < values.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(values, String(i));
    if (!descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, "value")) {
      reject("identity set", "dense data-only array required");
    }
    identities.push(parseProtectedIdentity(descriptor.value));
  }
  const byId = new Map();
  for (const identity of identities) {
    if (byId.has(identity.stableId)) reject("stableId", "duplicate identifier in set");
    byId.set(identity.stableId, identity);
  }
  // Detect cycles entirely within this proposed set. The persistent registry
  // must still validate external supervisors and cycles across existing state.
  for (const identity of identities) {
    const visited = new Set();
    let node = identity;
    while (node) {
      if (visited.has(node.stableId)) reject("reportsTo", "supervision cycle in set");
      visited.add(node.stableId);
      node = byId.get(node.reportsTo);
    }
  }
  return Object.freeze(identities);
}

/**
 * Canonical SHA-256 integrity fingerprint, not a signature or authorization.
 * The eventual trusted state store must compare against an independently
 * protected expected digest/revision, not trust a digest provided by a caller.
 */
export function protectedIdentityDigest(value) {
  const canonical = JSON.stringify(parseProtectedIdentity(value));
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}
