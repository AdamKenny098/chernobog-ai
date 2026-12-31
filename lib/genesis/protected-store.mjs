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
import { COLLABORATION_SCHEMA, createCollaborationBoundary } from "./collaboration.mjs";
import { composeFoundingModelPayload } from "./model-context.mjs";
import { DEPARTMENT_SCHEMA, createDepartmentProposalBoundary } from "./department-proposals.mjs";

const APPLICATION_ID = 0x47454e31;
const VERSION = 4;
const IDS = new Set(FOUNDING_IDENTITY_IDS);
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const bounded = (value, max) => typeof value === "string" && value.trim() === value &&
  value.length > 0 && value.length <= max && !value.includes("\u0000");
const deny = () => { throw new Error("GENESIS_AUTHORIZATION_DENIED"); };
const invalid = reason => { throw new Error(`GENESIS_INVALID: ${reason}`); };
const checkId = id => { if (!IDS.has(id)) invalid("unknown founding agent"); return id; };
const MAX_ADMISSION_MS = 15 * 60_000;
const MAX_EVIDENCE_AGE_MS = 30_000;

/** Canonical model-only payload; unknown fields or tool requests are rejected. */
export function genesisModelTaskDigest(payload) {
  if (!payload || ![Object.prototype, null].includes(Object.getPrototypeOf(payload)) ||
      Reflect.ownKeys(payload).length !== 3) invalid("model-only payload shape");
  for (const key of ["executionMode", "prompt", "toolRequests"]) {
    const descriptor = Object.getOwnPropertyDescriptor(payload, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) invalid("model-only payload data");
  }
  if (payload.executionMode !== "model-only" || !bounded(payload.prompt, 16_000) ||
      !Array.isArray(payload.toolRequests) || payload.toolRequests.length !== 0 ||
      Reflect.ownKeys(payload.toolRequests).length !== 1) invalid("model-only payload required");
  return digest({ executionMode: "model-only", prompt: payload.prompt, toolRequests: [] });
}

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

// Additive schema only. Admissions do not form a second task queue, and
// receipts do not assert completion until the trusted existing queue does.
const WORK_SCHEMA = `
  CREATE TABLE work_admissions (
    id TEXT PRIMARY KEY NOT NULL, agent_id TEXT NOT NULL, objective_id TEXT NOT NULL REFERENCES objective_proposals(id),
    payload_digest TEXT NOT NULL, identity_revision INTEGER NOT NULL,
    profile_revision INTEGER NOT NULL, model TEXT NOT NULL,
    expires_at INTEGER NOT NULL, issuer TEXT NOT NULL, created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE work_bindings (
    admission_id TEXT PRIMARY KEY NOT NULL REFERENCES work_admissions(id),
    task_id TEXT NOT NULL UNIQUE, binder TEXT NOT NULL, created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE work_revocations (
    admission_id TEXT PRIMARY KEY NOT NULL REFERENCES work_admissions(id),
    reason TEXT NOT NULL, reviewer TEXT NOT NULL, created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE work_results (
    admission_id TEXT PRIMARY KEY NOT NULL REFERENCES work_bindings(admission_id),
    attempt_owner TEXT NOT NULL, model TEXT NOT NULL, body TEXT NOT NULL,
    result_digest TEXT NOT NULL, evidence_id TEXT NOT NULL UNIQUE,
    staged_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE work_result_confirmations (
    admission_id TEXT PRIMARY KEY NOT NULL REFERENCES work_results(admission_id),
    evidence_id TEXT NOT NULL UNIQUE, confirmed_at TEXT NOT NULL
  ) STRICT;
`;

export function openGenesisStore({ file, create = false, migrate = false, authorize = deny, getInstalledModels = () => [], verifyRuntimeEvidence = deny } = {}) {
  if (typeof file !== "string" || typeof authorize !== "function" || typeof getInstalledModels !== "function" ||
      typeof verifyRuntimeEvidence !== "function") invalid("host configuration");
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
          ${WORK_SCHEMA}
          ${COLLABORATION_SCHEMA}
          ${DEPARTMENT_SCHEMA}
          PRAGMA application_id = ${APPLICATION_ID};
          PRAGMA user_version = ${VERSION};
        `);
      });
    } else if (app !== APPLICATION_ID || ![1, 2, 3, VERSION].includes(version)) invalid("foreign or unsupported database");
    else if (version !== VERSION && migrate !== true) invalid("explicit migration required");
    db.exec("PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; PRAGMA journal_mode=DELETE; PRAGMA trusted_schema=OFF");
    if (db.prepare("PRAGMA quick_check").get().quick_check !== "ok") invalid("database integrity");
    // Validate identity records and topology at open, not only on use.
    for (const row of db.prepare("SELECT agent_id, revision, body, digest FROM identities").all()) decodeIdentity(row);
    const ids = db.prepare("SELECT DISTINCT agent_id FROM identities").all().map(row => row.agent_id);
    if (ids.length !== 0 && (ids.length !== IDS.size || ids.some(id => !IDS.has(id)))) invalid("partial founding set");
    if (!created && version !== VERSION) transaction(() => {
      if (version === 1) db.exec(WORK_SCHEMA);
      if (version < 3) db.exec(COLLABORATION_SCHEMA);
      db.exec(DEPARTMENT_SCHEMA);
      db.exec(`PRAGMA user_version = ${VERSION}`);
    });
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
    const resolution = db.prepare("SELECT disposition FROM objective_resolutions WHERE objective_id=?").get(id);
    return { ...row, status: resolution?.disposition ?? row.disposition ?? "pending", executionAuthorized: false };
  }
  function workRow(id) {
    const row = db.prepare(`SELECT a.*, b.task_id, r.reason AS revoked_reason
      FROM work_admissions a LEFT JOIN work_bindings b ON b.admission_id=a.id
      LEFT JOIN work_revocations r ON r.admission_id=a.id WHERE a.id=?`).get(id);
    if (!row) invalid("unknown admission");
    return row;
  }
  function currentProfile(id) {
    return db.prepare("SELECT revision, model FROM profiles WHERE agent_id=? ORDER BY revision DESC LIMIT 1").get(id);
  }
  function assertCurrentWork(row) {
    collaboration.guards.assertNotHeld(row.agent_id);
    collaboration.guards.assertObjectiveGoalOpen(row.objective_id);
    if (db.prepare("SELECT admission_id FROM work_abandonments WHERE admission_id=?").get(row.id)) invalid("work abandoned");
    if (row.revoked_reason !== null || row.expires_at <= Date.now()) invalid("admission revoked or expired");
    const identity = currentIdentity(row.agent_id);
    const profile = currentProfile(row.agent_id);
    if (!identity || identity.identityRevision !== row.identity_revision ||
        !profile || profile.revision !== row.profile_revision || profile.model !== row.model) invalid("admission identity or model revision changed");
    const installed = getInstalledModels();
    if (!Array.isArray(installed) || !installed.includes(row.model)) invalid("approved model unavailable");
  }
  function checkWorkId(id) { if (!bounded(id, 128)) invalid("admission ID"); }
  function checkTaskId(id) { if (!bounded(id, 128)) invalid("task ID"); }
  function runtimeEvidence(request) {
    // Must be independently observed by the trusted host adapter, not derived
    // from a caller's claimed status, prompt or model output.
    const evidence = verifyRuntimeEvidence(Object.freeze({ ...request }));
    const now = Date.now();
    if (!evidence || evidence.verified !== true || !bounded(evidence.evidenceId, 128) ||
        !Number.isSafeInteger(evidence.observedAt) || evidence.observedAt > now ||
        now - evidence.observedAt > MAX_EVIDENCE_AGE_MS ||
        Object.entries(request).some(([key, value]) => evidence[key] !== value) ||
        (request.taskState === "running" &&
          (!Number.isSafeInteger(evidence.leaseExpiresAt) || evidence.leaseExpiresAt <= now))) deny();
    return evidence;
  }
  function assertUnusedEvidence(id) {
    if (db.prepare(`SELECT evidence_id FROM work_results WHERE evidence_id=?
      UNION ALL SELECT evidence_id FROM work_result_confirmations WHERE evidence_id=?
      UNION ALL SELECT evidence_id FROM work_abandonments WHERE evidence_id=?`).get(id, id, id)) invalid("runtime evidence replay");
  }
  function workView(row) {
    const result = db.prepare(`SELECT r.result_digest, c.confirmed_at FROM work_results r
      LEFT JOIN work_result_confirmations c ON c.admission_id=r.admission_id WHERE r.admission_id=?`).get(row.id);
    return {
      id: row.id, agentId: row.agent_id, objectiveId: row.objective_id,
      payloadDigest: row.payload_digest, identityRevision: row.identity_revision,
      profileRevision: row.profile_revision, model: row.model, expiresAt: row.expires_at,
      taskId: row.task_id ?? null, revoked: row.revoked_reason !== null,
      expired: row.expires_at <= Date.now(),
      resultState: db.prepare("SELECT admission_id FROM work_abandonments WHERE admission_id=?").get(row.id) ?
        "abandoned" : result ? (result.confirmed_at ? "confirmed" : "staged") : "absent",
      executionAuthorized: false,
    };
  }
  function issueWorkAdmission(context, { id, agentId, objectiveId, payload, expiresAt } = {}) {
    checkWorkId(id); checkId(agentId);
    if (!bounded(objectiveId, 128) || !Number.isSafeInteger(expiresAt) ||
        expiresAt <= Date.now() || expiresAt > Date.now() + MAX_ADMISSION_MS) invalid("objective or admission lifetime");
    const payloadDigest = genesisModelTaskDigest(payload);
    const auth = decision(context, "work.admit", agentId, { id, agentId, objectiveId, payloadDigest, expiresAt }, ["owner", "overseer"]);
    return transaction(() => {
      collaboration.guards.assertNotHeld(agentId);
      collaboration.guards.assertObjectiveGoalOpen(objectiveId);
      const identity = currentIdentity(agentId);
      const profile = currentProfile(agentId);
      const objective = db.prepare(`SELECT p.agent_id, d.disposition FROM objective_proposals p
        LEFT JOIN objective_decisions d ON d.proposal_id=p.id WHERE p.id=?`).get(objectiveId);
      if (!identity || !profile || objective?.agent_id !== agentId || objective.disposition !== "approved") invalid("approved own objective and configured profile required");
      if (db.prepare(`SELECT a.id FROM work_admissions a LEFT JOIN work_bindings b ON b.admission_id=a.id
        LEFT JOIN work_result_confirmations c ON c.admission_id=a.id LEFT JOIN work_abandonments w ON w.admission_id=a.id
        LEFT JOIN work_revocations r ON r.admission_id=a.id WHERE a.objective_id=? AND c.admission_id IS NULL
        AND w.admission_id IS NULL AND (b.task_id IS NOT NULL OR (a.expires_at>? AND r.admission_id IS NULL)) LIMIT 1`).get(objectiveId, Date.now())) {
        invalid("unresolved prior admission");
      }
      const installed = getInstalledModels();
      if (!Array.isArray(installed) || !installed.includes(profile.model)) invalid("approved model unavailable");
      if (expiresAt <= Date.now()) invalid("admission expired");
      audit(auth);
      db.prepare("INSERT INTO work_admissions VALUES(?,?,?,?,?,?,?,?,?,?)").run(
        id, agentId, objectiveId, payloadDigest, identity.identityRevision, profile.revision, profile.model, expiresAt, auth.principalId, new Date().toISOString());
      return workView(workRow(id));
    });
  }
  function bindWorkAdmission(context, { id, taskId, payload } = {}) {
    checkWorkId(id); checkTaskId(taskId);
    const payloadDigest = genesisModelTaskDigest(payload);
    const auth = decision(context, "work.bind", id, { id, taskId, payloadDigest }, ["owner", "overseer"]);
    return transaction(() => {
      const row = workRow(id);
      assertCurrentWork(row);
      if (row.task_id !== null || row.payload_digest !== payloadDigest) invalid("already bound or payload mismatch");
      runtimeEvidence({ admissionId: id, taskId, agentId: row.agent_id, payloadDigest, taskState: "queued" });
      audit(auth);
      db.prepare("INSERT INTO work_bindings VALUES(?,?,?,?)").run(id, taskId, auth.principalId, new Date().toISOString());
      return workView(workRow(id));
    });
  }
  function checkWorkAdmission(context, { id, taskId, payload, attemptOwner } = {}) {
    checkWorkId(id); checkTaskId(taskId);
    if (!bounded(attemptOwner, 256)) invalid("attempt owner");
    const payloadDigest = genesisModelTaskDigest(payload);
    const auth = decision(context, "work.check", id, { id, taskId, payloadDigest, attemptOwner }, ["owner", "overseer"]);
    return transaction(() => {
      const row = workRow(id);
      assertCurrentWork(row);
      if (row.task_id !== taskId || row.payload_digest !== payloadDigest) invalid("task or payload mismatch");
      runtimeEvidence({ admissionId: id, taskId, agentId: row.agent_id, payloadDigest, taskState: "running", attemptOwner });
      if (auth.expiresAt <= Date.now()) deny();
      return { ...workView(row), matched: true }; // host still owns dispatch authority
    });
  }
  function revokeWorkAdmission(context, { id, reason } = {}) {
    checkWorkId(id); if (!bounded(reason, 1024)) invalid("revocation reason");
    const auth = decision(context, "work.revoke", id, { id, reason }, ["owner", "overseer"]);
    return transaction(() => {
      const row = workRow(id);
      if (row.revoked_reason !== null) invalid("already revoked");
      audit(auth);
      db.prepare("INSERT INTO work_revocations VALUES(?,?,?,?)").run(id, reason, auth.principalId, new Date().toISOString());
      return workView(workRow(id));
    });
  }
  function stageWorkResult(context, { id, taskId, attemptOwner, model, text, done } = {}) {
    checkWorkId(id); checkTaskId(taskId);
    if (!bounded(attemptOwner, 256) || !bounded(model, 128) || !bounded(text, 8192) || done !== true) invalid("bounded complete model result required");
    const resultDigest = digest({ taskId, attemptOwner, model, text, done });
    const auth = decision(context, "work.stage-result", id, { id, taskId, attemptOwner, model, resultDigest }, ["owner", "overseer"]);
    return transaction(() => {
      const row = workRow(id);
      assertCurrentWork(row);
      if (row.task_id !== taskId || row.model !== model) invalid("result does not match admission");
      const evidence = runtimeEvidence({ admissionId: id, taskId, agentId: row.agent_id,
        payloadDigest: row.payload_digest, taskState: "running", attemptOwner, resultDigest });
      assertUnusedEvidence(evidence.evidenceId);
      audit(auth);
      db.prepare("INSERT INTO work_results VALUES(?,?,?,?,?,?,?)").run(id, attemptOwner, model, text, resultDigest, evidence.evidenceId, new Date().toISOString());
      return { ...workView(row), resultDigest };
    });
  }
  function confirmWorkResult(context, { id, taskId, attemptOwner, resultDigest } = {}) {
    checkWorkId(id); checkTaskId(taskId);
    if (!bounded(attemptOwner, 256) || typeof resultDigest !== "string" || !/^[a-f0-9]{64}$/.test(resultDigest)) invalid("result confirmation");
    const auth = decision(context, "work.confirm-result", id, { id, taskId, attemptOwner, resultDigest }, ["owner", "overseer"]);
    return transaction(() => {
      const row = workRow(id);
      if (db.prepare("SELECT admission_id FROM work_abandonments WHERE admission_id=?").get(id)) invalid("work abandoned");
      const result = db.prepare("SELECT * FROM work_results WHERE admission_id=?").get(id);
      if (row.task_id !== taskId || result?.attempt_owner !== attemptOwner || result.result_digest !== resultDigest ||
          digest({ taskId, attemptOwner, model: result.model, text: result.body, done: true }) !== resultDigest) invalid("staged result mismatch");
      // Recording historical completion does not retroactively grant execution.
      // Even if admission expired/revoked after staging, actual queue evidence
      // may establish completion. Revocation/expiry remains visible.
      const evidence = runtimeEvidence({ admissionId: id, taskId, agentId: row.agent_id,
        payloadDigest: row.payload_digest, taskState: "completed", attemptOwner, resultDigest });
      assertUnusedEvidence(evidence.evidenceId);
      audit(auth);
      db.prepare("INSERT INTO work_result_confirmations VALUES(?,?,?)").run(id, evidence.evidenceId, new Date().toISOString());
      return { ...workView(row), resultDigest };
    });
  }
  function readWorkResult(context, id) {
    checkWorkId(id);
    const auth = decision(context, "work.read-result", id, { id }, ["owner", "overseer", "agent"]);
    const row = workRow(id);
    if (auth.role === "agent" && row.agent_id !== auth.principalId) deny();
    const result = db.prepare("SELECT * FROM work_results WHERE admission_id=?").get(id);
    const view = workView(row);
    if (!result) return { ...view, text: null };
    if (digest({ taskId: row.task_id, attemptOwner: result.attempt_owner, model: result.model, text: result.body, done: true }) !== result.result_digest) invalid("result integrity");
    // Staged work is not a completed result. Only the supervising authority
    // can inspect it for reconciliation; never automatically replay or finish.
    if (view.resultState !== "confirmed" && auth.role === "agent") deny();
    return { ...view, text: result.body, resultDigest: result.result_digest };
  }
  function abandonWork(context, { id, taskId, attemptOwner, reason } = {}) {
    checkWorkId(id); checkTaskId(taskId);
    if (!bounded(attemptOwner, 256) || !bounded(reason, 1024)) invalid("abandonment reason or attempt");
    const auth = decision(context, "work.abandon", id, { id, taskId, attemptOwner, reason }, ["owner", "overseer"]);
    return transaction(() => {
      const row = workRow(id);
      if (row.task_id !== taskId ||
          db.prepare("SELECT admission_id FROM work_result_confirmations WHERE admission_id=?").get(id)) invalid("not an unresolved bound task");
      const result = db.prepare("SELECT attempt_owner FROM work_results WHERE admission_id=?").get(id);
      if (result && result.attempt_owner !== attemptOwner) invalid("staged attempt mismatch");
      const evidence = runtimeEvidence({ admissionId: id, taskId, agentId: row.agent_id,
        payloadDigest: row.payload_digest, taskState: "failed", attemptOwner });
      assertUnusedEvidence(evidence.evidenceId);
      audit(auth);
      db.prepare("INSERT INTO work_abandonments VALUES(?,?,?,?,?,?)").run(
        id, evidence.evidenceId, attemptOwner, reason, auth.principalId, new Date().toISOString());
      return workView(row);
    });
  }
  function buildPlanningPayload(context, { agentId, objectiveId, instruction } = {}) {
    checkId(agentId);
    if (!bounded(objectiveId, 128) || !bounded(instruction, 2000)) invalid("planning payload");
    const auth = decision(context, "planning.compose", agentId, { agentId, objectiveId, instruction }, ["owner", "overseer", "agent"]);
    if (auth.role === "agent" && auth.principalId !== agentId) deny();
    return transaction(() => {
      collaboration.guards.assertNotHeld(agentId);
      collaboration.guards.assertObjectiveGoalOpen(objectiveId);
      const row = db.prepare(`SELECT p.agent_id, p.objective, d.disposition FROM objective_proposals p
        LEFT JOIN objective_decisions d ON d.proposal_id=p.id WHERE p.id=?`).get(objectiveId);
      if (row?.agent_id !== agentId || row.disposition !== "approved") invalid("approved own objective required");
      const identity = currentIdentity(agentId);
      const profile = currentProfile(agentId);
      if (!identity || !profile) invalid("configured founding identity and model required");
      const messages = db.prepare(`SELECT m.body FROM council_objectives l JOIN council_members member ON member.goal_id=l.goal_id
        JOIN council_messages m ON m.goal_id=l.goal_id JOIN council_message_reviews r ON r.message_id=m.id
        WHERE l.objective_id=? AND member.agent_id=? AND r.disposition='approved'
        ORDER BY m.created_at DESC, m.id LIMIT 20`).all(objectiveId, agentId).map(m => m.body);
      const development = db.prepare(`SELECT p.kind, p.target_agent_id, p.note FROM development_proposals p
        JOIN development_reviews r ON r.proposal_id=p.id WHERE p.agent_id=? AND r.disposition='approved'
        ORDER BY p.created_at DESC, p.id LIMIT 20`).all(agentId).map(d => JSON.stringify(d));
      const composed = composeFoundingModelPayload({ identity, objective: row.objective, instruction, messages, development });
      if (auth.expiresAt <= Date.now()) deny();
      return { ...composed, payloadDigest: genesisModelTaskDigest(composed.payload),
        identityRevision: identity.identityRevision, profileRevision: profile.revision, model: profile.model };
    });
  }
  function close() { if (!closed) { db.close(); closed = true; } }
  const collaboration = createCollaborationBoundary({ db, transaction, decision, audit, bounded, invalid, deny, checkId, requireSeeded });
  const departments = createDepartmentProposalBoundary({ db, transaction, decision, audit, bounded, invalid, deny, checkId, requireSeeded });
  return Object.freeze({ seed, getIdentity, reviseIdentity, setModel, getModel, appendMemory, readMemory,
    proposeObjective, decideObjective, readObjective, issueWorkAdmission, bindWorkAdmission,
    checkWorkAdmission, revokeWorkAdmission, stageWorkResult, confirmWorkResult, readWorkResult,
    ...collaboration.api, ...departments, abandonWork, buildPlanningPayload, close });
}
