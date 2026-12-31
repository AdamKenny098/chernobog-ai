import { createHash } from "node:crypto";

export const DEPARTMENT_SCHEMA = `
  CREATE TABLE department_proposals (
    id TEXT PRIMARY KEY NOT NULL, agent_id TEXT NOT NULL, source_admission_id TEXT NOT NULL REFERENCES work_result_confirmations(admission_id),
    body TEXT NOT NULL, digest TEXT NOT NULL, proposer TEXT NOT NULL, created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE department_reviews (
    proposal_id TEXT PRIMARY KEY NOT NULL REFERENCES department_proposals(id),
    disposition TEXT NOT NULL CHECK(disposition IN ('approved','rejected')),
    reason TEXT NOT NULL, reviewer TEXT NOT NULL, reviewed_at TEXT NOT NULL
  ) STRICT;
`;
const SPECS = {
  "genesis-production": ["agent-blueprint", ["kind", "candidateId", "department", "roleLabel", "mission", "checks"]],
  "genesis-visuals": ["village-design", ["kind", "surface", "goal", "changes", "checks", "preserveVillageArt"]],
  "genesis-surveillance": ["incident-review", ["kind", "reportedObservation", "estimatedSeverity", "recommendedChecks", "uncertainty"]],
};
const fail = () => { throw new Error("GENESIS_INVALID: department proposal"); };
const text = (value, max) => {
  if (typeof value !== "string" || value.trim() !== value || !value.length || value.length > max || value.includes("\u0000")) fail();
  return value;
};
function list(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8 || Reflect.ownKeys(value).length !== value.length + 1) fail();
  return Array.from({ length: value.length }, (_, i) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) fail();
    return text(descriptor.value, 500);
  });
}
/** Exactly scoped department artifact, not executable configuration. */
export function parseDepartmentProposal(agentId, value) {
  const spec = Object.hasOwn(SPECS, agentId) ? SPECS[agentId] : null;
  if (!spec || !value || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
      Reflect.ownKeys(value).length !== spec[1].length) fail();
  for (const key of spec[1]) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) fail();
  }
  if (value.kind !== spec[0]) fail();
  if (value.kind === "agent-blueprint") {
    if (typeof value.candidateId !== "string" || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value.candidateId) ||
        value.candidateId.length > 64 || value.candidateId === "genesis" || value.candidateId.startsWith("genesis-") ||
        value.candidateId === "overseer" || !["production", "visuals", "surveillance"].includes(value.department)) fail();
    return { kind: value.kind, candidateId: value.candidateId, department: value.department,
      roleLabel: text(value.roleLabel, 80), mission: text(value.mission, 500), checks: list(value.checks) };
  }
  if (value.kind === "village-design") {
    if (!["village", "mobile-ui", "owner-dashboard"].includes(value.surface) || value.preserveVillageArt !== true) fail();
    return { kind: value.kind, surface: value.surface, goal: text(value.goal, 500),
      changes: list(value.changes), checks: list(value.checks), preserveVillageArt: true };
  }
  if (!["low", "moderate", "high", "unknown"].includes(value.estimatedSeverity)) fail();
  return { kind: value.kind, reportedObservation: text(value.reportedObservation, 2048),
    estimatedSeverity: value.estimatedSeverity, recommendedChecks: list(value.recommendedChecks), uncertainty: text(value.uncertainty, 1024) };
}
const hash = body => createHash("sha256").update(JSON.stringify(body)).digest("hex");
const now = () => new Date().toISOString();
export function createDepartmentProposalBoundary({ db, transaction, decision, audit, checkId, requireSeeded, bounded, invalid, deny }) {
  const idCheck = id => { if (!bounded(id, 128)) invalid("department proposal ID"); };
  function proposeDepartmentArtifact(context, { id, agentId, sourceAdmissionId, artifact } = {}) {
    idCheck(id); checkId(agentId); idCheck(sourceAdmissionId);
    const body = parseDepartmentProposal(agentId, artifact);
    const digest = hash(body);
    const auth = decision(context, "department.propose", agentId, { id, agentId, sourceAdmissionId, digest }, ["owner", "overseer", "agent"]);
    if (auth.role === "agent" && auth.principalId !== agentId) deny();
    return transaction(() => {
      requireSeeded(agentId);
      const source = db.prepare(`SELECT a.agent_id FROM work_admissions a
        JOIN work_result_confirmations c ON c.admission_id=a.id WHERE a.id=?`).get(sourceAdmissionId);
      if (source?.agent_id !== agentId) invalid("confirmed own result evidence required");
      audit(auth);
      db.prepare("INSERT INTO department_proposals VALUES(?,?,?,?,?,?,?)").run(
        id, agentId, sourceAdmissionId, JSON.stringify(body), digest, auth.principalId, now());
      return { id, status: "pending", executionAuthorized: false };
    });
  }
  function reviewDepartmentArtifact(context, { id, disposition, reason } = {}) {
    idCheck(id);
    if (!["approved", "rejected"].includes(disposition) || !bounded(reason, 1024)) invalid("department review");
    const auth = decision(context, "department.review", id, { id, disposition, reason }, ["owner", "overseer"]);
    return transaction(() => {
      if (!db.prepare("SELECT id FROM department_proposals WHERE id=?").get(id)) invalid("unknown department proposal");
      audit(auth);
      db.prepare("INSERT INTO department_reviews VALUES(?,?,?,?,?)").run(id, disposition, reason, auth.principalId, now());
      return { id, status: disposition, executionAuthorized: false };
    });
  }
  function readDepartmentArtifact(context, id) {
    idCheck(id);
    const auth = decision(context, "department.read", id, { id }, ["owner", "overseer", "agent"]);
    const row = db.prepare(`SELECT p.*, r.disposition FROM department_proposals p
      LEFT JOIN department_reviews r ON r.proposal_id=p.id WHERE p.id=?`).get(id);
    if (!row) return null;
    if (auth.role === "agent" && auth.principalId !== row.agent_id) deny();
    const artifact = parseDepartmentProposal(row.agent_id, JSON.parse(row.body));
    if (hash(artifact) !== row.digest) invalid("department proposal integrity");
    return { id, agentId: row.agent_id, sourceAdmissionId: row.source_admission_id,
      artifact, status: row.disposition ?? "pending", verification: "proposal-only",
      registrationAuthorized: false, executionAuthorized: false };
  }
  return { proposeDepartmentArtifact, reviewDepartmentArtifact, readDepartmentArtifact };
}
