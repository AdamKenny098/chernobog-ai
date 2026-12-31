/**
 * Isolated persistent Genesis domain state. NOT a registry, task queue,
 * authenticator, agent enable switch, or production service.
 * The host must inject a trusted authorization boundary; the default denies.
 */
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { closeSync, lstatSync, openSync, realpathSync } from "node:fs";
import path from "node:path";
import { FOUNDING_IDENTITIES, FOUNDING_IDENTITY_IDS } from "./founding-identities.mjs";
import { parseProtectedIdentity, protectedIdentityDigest } from "./identity.mjs";

const APPLICATION_ID = 0x47454e31;
const VERSION = 1;
const IDS = new Set(FOUNDING_IDENTITY_IDS);
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const bounded = (value, max) => typeof value === "string" && value.trim() === value &&
  value.length > 0 && value.length <= max && !value.includes("\u0000");
const deny = () => { throw new Error("GENESIS_AUTHORIZATION_DENIED"); };
const invalid = reason => { throw new Error(`GENESIS_INVALID: ${reason}`); };
const checkId = id => { if (!IDS.has(id)) invalid("unknown founding agent"); return id; };

function inspectPath(file, create) {
  if (!path.isAbsolute(file) || path.normalize(file) !== file) invalid("canonical absolute database path required");
  const parent = path.dirname(file);
  const dir = lstatSync(parent);
  if (!dir.isDirectory() || dir.isSymbolicLink() || realpathSync(parent) !== parent) invalid("real private parent directory required");
  if (process.platform !== "win32" && ((dir.mode & 0o077) || dir.uid !== process.getuid())) invalid("private service-owned directory required");
  let created = false;
  try {
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || realpathSync(file) !== file) invalid("regular private database required");
    if (process.platform !== "win32" && ((stat.mode & 0o077) || stat.uid !== process.getuid())) invalid("private service-owned database required");
    // An empty preexisting file is not an authorized Genesis database.
    if (stat.size === 0) invalid("existing empty database");
  } catch (error) {
    if (error.code !== "ENOENT" || create !== true) throw error;
    closeSync(openSync(file, "wx", 0o600));
    created = true;
  }
  // This store uses DELETE journaling. An existing journal can be legitimate
  // crash recovery; never follow a linked sidecar.
  for (const suffix of ["-journal", "-wal", "-shm"]) {
    try {
      const stat = lstatSync(file + suffix);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 ||
          (process.platform !== "win32" && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) {
        invalid("unsafe database sidecar");
      }
    } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  return created;
}

export function openGenesisStore({ file, create = false, authorize = deny, getInstalledModels = () => [] } = {}) {
  if (typeof file !== "string" || typeof authorize !== "function" || typeof getInstalledModels !== "function") invalid("host configuration");
  const created = inspectPath(file, create);
  const db = new DatabaseSync(file, { allowExtension: false, enableForeignKeyConstraints: true });
  let closed = false;
  const transaction = fn => {
    db.exec("BEGIN IMMEDIATE");
    try { const result = fn(); db.exec("COMMIT"); return result; }
    catch (error) { db.exec("ROLLBACK"); throw error; }
  };
  try {
    const app = db.prepare("PRAGMA application_id").get().application_id;
    const version = db.prepare("PRAGMA user_version").get().user_version;
    if (created) {
      if (app !== 0 || version !== 0 || db.prepare("SELECT count(*) AS n FROM sqlite_schema").get().n !== 0) invalid("unexpected new database");
      transaction(() => {
        db.exec(`
          CREATE TABLE identities (
            agent_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision > 0),
            body TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(agent_id, revision)
          ) STRICT;
          CREATE TABLE profiles (
            agent_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision > 0),
            model TEXT NOT NULL, PRIMARY KEY(agent_id, revision)
          ) STRICT;
          CREATE TABLE memory (
            id TEXT PRIMARY KEY NOT NULL, agent_id TEXT NOT NULL,
            scope TEXT NOT NULL CHECK(scope IN ('private','department','shared')),
            body TEXT NOT NULL, author TEXT NOT NULL, provenance TEXT NOT NULL, created_at TEXT NOT NULL
          ) STRICT;
          CREATE TABLE audit (
            decision_id TEXT PRIMARY KEY NOT NULL, actor TEXT NOT NULL,
            role TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL,
            request_digest TEXT NOT NULL, recorded_at TEXT NOT NULL
          ) STRICT;
          CREATE TABLE objective_proposals (
            id TEXT PRIMARY KEY NOT NULL, agent_id TEXT NOT NULL,
            title TEXT NOT NULL, objective TEXT NOT NULL, proposer TEXT NOT NULL,
            created_at TEXT NOT NULL
          ) STRICT;
          CREATE TABLE objective_decisions (
            proposal_id TEXT PRIMARY KEY NOT NULL REFERENCES objective_proposals(id),
            disposition TEXT NOT NULL CHECK(disposition IN ('approved','rejected')),
            reason TEXT NOT NULL, reviewer TEXT NOT NULL, decided_at TEXT NOT NULL
          ) STRICT;
          PRAGMA application_id = ${APPLICATION_ID};
          PRAGMA user_version = ${VERSION};
        `);
      });
    } else if (app !== APPLICATION_ID || version !== VERSION) invalid("foreign or unsupported database");
    db.exec("PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; PRAGMA journal_mode=DELETE; PRAGMA trusted_schema=OFF");
    if (db.prepare("PRAGMA quick_check").get().quick_check !== "ok") invalid("database integrity");
    // Validate identity records and topology at open, not only on use.
    for (const row of db.prepare("SELECT agent_id, revision, body, digest FROM identities").all()) decodeIdentity(row);
    const ids = db.prepare("SELECT DISTINCT agent_id FROM identities").all().map(row => row.agent_id);
    if (ids.length !== 0 && (ids.length !== IDS.size || ids.some(id => !IDS.has(id)))) invalid("partial founding set");
  } catch (error) { db.close(); throw error; }

  function decodeIdentity(row) {
    if (!row) return null;
    const identity = parseProtectedIdentity(JSON.parse(row.body));
    const original = FOUNDING_IDENTITIES.find(item => item.stableId === row.agent_id);
    if (!original || identity.stableId !== row.agent_id || identity.identityRevision !== row.revision ||
        identity.department !== original.department || identity.reportsTo !== "overseer" ||
        protectedIdentityDigest(identity) !== row.digest) invalid("identity integrity/topology");
    return identity;
  }
  function currentIdentity(id) {
    return decodeIdentity(db.prepare("SELECT * FROM identities WHERE agent_id=? ORDER BY revision DESC LIMIT 1").get(id));
  }
  function requireSeeded(id) { if (!currentIdentity(checkId(id))) invalid("founding identity not seeded"); }
  function decision(context, action, target, request, roles) {
    if (closed) invalid("closed store");
    const requestDigest = digest(request);
    // Context is opaque to this module. Only the trusted host adapter can
    // authenticate it. Never wire this callback to model or request claims.
    const result = authorize(context, Object.freeze({ action, target, requestDigest }));
    if (!result || result.allowed !== true || result.action !== action ||
        result.target !== target || result.requestDigest !== requestDigest ||
        !roles.includes(result.role) || !bounded(result.principalId, 128) ||
        !bounded(result.decisionId, 128) || !Number.isSafeInteger(result.expiresAt) ||
        result.expiresAt <= Date.now() ||
        (result.role === "agent" && !IDS.has(result.principalId))) deny();
    return { principalId: result.principalId, decisionId: result.decisionId, role: result.role, action, target, requestDigest, expiresAt: result.expiresAt };
  }
  function audit(auth) {
    // BEGIN IMMEDIATE may have waited for a concurrent writer.
    if (auth.expiresAt <= Date.now()) deny();
    db.prepare("INSERT INTO audit VALUES(?,?,?,?,?,?,?)").run(
      auth.decisionId, auth.principalId, auth.role, auth.action, auth.target, auth.requestDigest, new Date().toISOString());
  }
  function readScope(auth, id, scope) {
    if (auth.role === "agent" && scope !== "shared" && auth.principalId !== id) deny();
  }
  function seed(context) {
    const auth = decision(context, "identity.seed", "founding-set", FOUNDING_IDENTITIES, ["owner"]);
    return transaction(() => {
      if (db.prepare("SELECT count(*) AS n FROM identities").get().n !== 0) invalid("already seeded");
      audit(auth);
      const insert = db.prepare("INSERT INTO identities VALUES(?,?,?,?)");
      for (const identity of FOUNDING_IDENTITIES) insert.run(identity.stableId, identity.identityRevision, JSON.stringify(identity), protectedIdentityDigest(identity));
      return FOUNDING_IDENTITIES.map(item => item.stableId);
    });
  }
  function getIdentity(context, id) {
    checkId(id);
    const auth = decision(context, "identity.read", id, { id }, ["owner", "overseer", "agent"]);
    if (auth.role === "agent" && auth.principalId !== id) deny();
    return currentIdentity(id);
  }
  function reviseIdentity(context, value) {
    const next = parseProtectedIdentity(value);
    const id = checkId(next.stableId);
    const auth = decision(context, "identity.revise", id, next, ["owner"]);
    return transaction(() => {
      const before = currentIdentity(id);
      if (!before || next.identityRevision !== before.identityRevision + 1 ||
          next.department !== before.department || next.reportsTo !== before.reportsTo) invalid("revision/topology mismatch");
      audit(auth);
      db.prepare("INSERT INTO identities VALUES(?,?,?,?)").run(id, next.identityRevision, JSON.stringify(next), protectedIdentityDigest(next));
      return next;
    });
  }
  function setModel(context, { id, revision, model } = {}) {
    checkId(id);
    if (!Number.isSafeInteger(revision) || revision < 1 || !bounded(model, 128) ||
        !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/.test(model)) invalid("model profile");
    const request = { id, revision, model, provider: "ollama", target: "primary" };
    const auth = decision(context, "model.revise", id, request, ["owner"]);
    const installed = getInstalledModels();
    if (!Array.isArray(installed) || !installed.includes(model)) invalid("model not in trusted local inventory");
    return transaction(() => {
      requireSeeded(id);
      const prior = db.prepare("SELECT max(revision) AS revision FROM profiles WHERE agent_id=?").get(id).revision ?? 0;
      if (revision !== prior + 1) invalid("model revision mismatch");
      audit(auth);
      db.prepare("INSERT INTO profiles VALUES(?,?,?)").run(id, revision, model);
      return request;
    });
  }
  function getModel(context, id) {
    checkId(id);
    const auth = decision(context, "model.read", id, { id }, ["owner", "overseer", "agent"]);
    if (auth.role === "agent" && auth.principalId !== id) deny();
    const row = db.prepare("SELECT revision, model FROM profiles WHERE agent_id=? ORDER BY revision DESC LIMIT 1").get(id);
    return row ? { id, ...row, provider: "ollama", target: "primary" } : null;
  }
  function appendMemory(context, { id, agentId, scope, body, provenance } = {}) {
    checkId(agentId);
    if (!bounded(id, 128) || !["private", "department", "shared"].includes(scope) ||
        !bounded(body, 8192) || !bounded(provenance, 512)) invalid("memory record");
    const request = { id, agentId, scope, body, provenance };
    const auth = decision(context, "memory.append", agentId, request, ["owner", "overseer", "agent"]);
    readScope(auth, agentId, scope);
    // Shared publication is an independently authorized owner/Overseer act.
    // No API copies memory across scopes or accepts model-supplied grants.
    if (auth.role === "agent" && scope === "shared") deny();
    return transaction(() => {
      requireSeeded(agentId);
      audit(auth);
      db.prepare("INSERT INTO memory VALUES(?,?,?,?,?,?,?)").run(id, agentId, scope, body, auth.principalId, provenance, new Date().toISOString());
      return { id, scope, agentId };
    });
  }
  function readMemory(context, { agentId, scope, limit = 50 } = {}) {
    checkId(agentId);
    if (!["private", "department", "shared"].includes(scope) || !Number.isInteger(limit) || limit < 1 || limit > 100) invalid("memory query");
    const auth = decision(context, "memory.read", agentId, { agentId, scope, limit }, ["owner", "overseer", "agent"]);
    readScope(auth, agentId, scope);
    requireSeeded(agentId);
    return db.prepare("SELECT * FROM memory WHERE agent_id=? AND scope=? ORDER BY created_at DESC, id LIMIT ?").all(agentId, scope, limit);
  }
  // Objective approvals are NOT task admission, grants or execution permission.
  // No code, command, tool or scheduling surface is exposed here.
  function proposeObjective(context, { id, agentId, title, objective } = {}) {
    checkId(agentId);
    if (!bounded(id, 128) || !bounded(title, 160) || !bounded(objective, 4096)) invalid("objective proposal");
    const request = { id, agentId, title, objective };
    const auth = decision(context, "objective.propose", agentId, request, ["agent", "overseer", "owner"]);
    if (auth.role === "agent" && auth.principalId !== agentId) deny();
    return transaction(() => {
      requireSeeded(agentId);
      audit(auth);
      db.prepare("INSERT INTO objective_proposals VALUES(?,?,?,?,?,?)").run(
        id, agentId, title, objective, auth.principalId, new Date().toISOString());
      return { id, status: "pending", executionAuthorized: false };
    });
  }
  function decideObjective(context, { id, disposition, reason } = {}) {
    if (!bounded(id, 128) || !["approved", "rejected"].includes(disposition) || !bounded(reason, 1024)) invalid("objective decision");
    const auth = decision(context, "objective.review", id, { id, disposition, reason }, ["owner", "overseer"]);
    return transaction(() => {
      if (!db.prepare("SELECT id FROM objective_proposals WHERE id=?").get(id)) invalid("unknown objective");
      if (db.prepare("SELECT proposal_id FROM objective_decisions WHERE proposal_id=?").get(id)) invalid("already reviewed");
      audit(auth);
      db.prepare("INSERT INTO objective_decisions VALUES(?,?,?,?,?)").run(
        id, disposition, reason, auth.principalId, new Date().toISOString());
      return { id, status: disposition, executionAuthorized: false };
    });
  }
  function readObjective(context, id) {
    if (!bounded(id, 128)) invalid("objective ID");
    const auth = decision(context, "objective.read", id, { id }, ["owner", "overseer", "agent"]);
    const row = db.prepare(`SELECT p.*, d.disposition, d.reason, d.reviewer, d.decided_at
      FROM objective_proposals p LEFT JOIN objective_decisions d ON p.id=d.proposal_id WHERE p.id=?`).get(id);
    if (!row) return null;
    if (auth.role === "agent" && row.agent_id !== auth.principalId) deny();
    return { ...row, status: row.disposition ?? "pending", executionAuthorized: false };
  }
  function close() { if (!closed) { db.close(); closed = true; } }
  return Object.freeze({ seed, getIdentity, reviseIdentity, setModel, getModel, appendMemory, readMemory,
    proposeObjective, decideObjective, readObjective, close });
}
