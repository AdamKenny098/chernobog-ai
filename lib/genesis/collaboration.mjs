/**
 * Internal protected-store extension. Deliberately no network, scheduler,
 * model calls, grants, registry or task queue. Trusted host authorization and
 * the parent store transaction/audit are required for every mutation.
 */
export const COLLABORATION_SCHEMA = `
  CREATE TABLE work_holds (
    agent_id TEXT PRIMARY KEY NOT NULL, reason TEXT NOT NULL, imposed_by TEXT NOT NULL,
    imposed_role TEXT NOT NULL CHECK(imposed_role IN ('owner','overseer')),
    imposed_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE work_abandonments (
    admission_id TEXT PRIMARY KEY NOT NULL REFERENCES work_bindings(admission_id),
    evidence_id TEXT NOT NULL UNIQUE, attempt_owner TEXT NOT NULL, reason TEXT NOT NULL,
    reviewer TEXT NOT NULL, abandoned_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE council_goals (
    id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, purpose TEXT NOT NULL,
    proposer TEXT NOT NULL, created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE council_members (
    goal_id TEXT NOT NULL REFERENCES council_goals(id), agent_id TEXT NOT NULL,
    PRIMARY KEY(goal_id, agent_id)
  ) STRICT;
  CREATE TABLE council_reviews (
    goal_id TEXT PRIMARY KEY NOT NULL REFERENCES council_goals(id),
    disposition TEXT NOT NULL CHECK(disposition IN ('approved','rejected')),
    reason TEXT NOT NULL, reviewer TEXT NOT NULL, reviewed_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE council_closures (
    goal_id TEXT PRIMARY KEY NOT NULL REFERENCES council_goals(id),
    reason TEXT NOT NULL, reviewer TEXT NOT NULL, closed_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE council_objectives (
    objective_id TEXT PRIMARY KEY NOT NULL REFERENCES objective_proposals(id),
    goal_id TEXT NOT NULL REFERENCES council_goals(id)
  ) STRICT;
  CREATE TABLE objective_resolutions (
    objective_id TEXT PRIMARY KEY NOT NULL REFERENCES objective_proposals(id),
    disposition TEXT NOT NULL CHECK(disposition IN ('fulfilled','closed')),
    reason TEXT NOT NULL, result_admission_id TEXT REFERENCES work_result_confirmations(admission_id),
    reviewer TEXT NOT NULL, resolved_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE council_messages (
    id TEXT PRIMARY KEY NOT NULL, goal_id TEXT NOT NULL REFERENCES council_goals(id),
    sender TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE council_message_reviews (
    message_id TEXT PRIMARY KEY NOT NULL REFERENCES council_messages(id),
    disposition TEXT NOT NULL CHECK(disposition IN ('approved','rejected')),
    reason TEXT NOT NULL, reviewer TEXT NOT NULL, reviewed_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE development_proposals (
    id TEXT PRIMARY KEY NOT NULL, agent_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('style','relationship')),
    target_agent_id TEXT, note TEXT NOT NULL, source_admission_id TEXT NOT NULL REFERENCES work_result_confirmations(admission_id),
    proposer TEXT NOT NULL, created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE development_reviews (
    proposal_id TEXT PRIMARY KEY NOT NULL REFERENCES development_proposals(id),
    disposition TEXT NOT NULL CHECK(disposition IN ('approved','rejected')),
    reason TEXT NOT NULL, reviewer TEXT NOT NULL, reviewed_at TEXT NOT NULL
  ) STRICT;
`;

const now = () => new Date().toISOString();
const supervisors = ["owner", "overseer"];
const participants = ["owner", "overseer", "agent"];

export function createCollaborationBoundary({ db, transaction, decision, audit, bounded, invalid, deny, checkId, requireSeeded }) {
  const identifier = id => { if (!bounded(id, 128)) invalid("record ID"); return id; };
  const reviewFields = (disposition, reason) => {
    if (!["approved", "rejected"].includes(disposition) || !bounded(reason, 1024)) invalid("review decision");
  };
  function own(auth, id) { if (auth.role === "agent" && auth.principalId !== id) deny(); }
  function getHold(id) {
    return db.prepare("SELECT * FROM work_holds WHERE agent_id=?").get(id) ?? null;
  }
  function assertNotHeld(id) { if (getHold(id)) invalid("agent work is held by supervisor"); }
  function imposeWorkHold(context, { agentId, reason } = {}) {
    checkId(agentId); if (!bounded(reason, 1024)) invalid("hold reason");
    const auth = decision(context, "work.hold", agentId, { agentId, reason }, supervisors);
    return transaction(() => {
      requireSeeded(agentId);
      if (getHold(agentId)) invalid("already held");
      audit(auth);
      db.prepare("INSERT INTO work_holds VALUES(?,?,?,?,?)").run(agentId, reason, auth.principalId, auth.role, now());
      // Releasing a hold cannot resurrect a previously issued work admission.
      db.prepare(`INSERT INTO work_revocations
        SELECT a.id, ?, ?, ? FROM work_admissions a LEFT JOIN work_revocations r ON r.admission_id=a.id
        LEFT JOIN work_result_confirmations c ON c.admission_id=a.id
        WHERE a.agent_id=? AND r.admission_id IS NULL AND c.admission_id IS NULL`).run(
        "Supervisor hold: " + reason, auth.principalId, now(), agentId);
      return { agentId, held: true, executionAuthorized: false };
    });
  }
  function releaseWorkHold(context, { agentId, reason } = {}) {
    checkId(agentId); if (!bounded(reason, 1024)) invalid("release reason");
    const auth = decision(context, "work.release-hold", agentId, { agentId, reason }, supervisors);
    return transaction(() => {
      const hold = getHold(agentId);
      if (!hold) invalid("no active hold");
      if (hold.imposed_role === "owner" && auth.role !== "owner") deny();
      audit(auth);
      db.prepare("DELETE FROM work_holds WHERE agent_id=?").run(agentId);
      return { agentId, held: false, executionAuthorized: false };
    });
  }
  function readWorkHold(context, agentId) {
    checkId(agentId);
    const auth = decision(context, "work.read-hold", agentId, { agentId }, participants);
    own(auth, agentId);
    return { agentId, held: getHold(agentId) !== null, executionAuthorized: false };
  }
  function goal(id) {
    const row = db.prepare(`SELECT g.*, r.disposition, c.closed_at FROM council_goals g
      LEFT JOIN council_reviews r ON r.goal_id=g.id LEFT JOIN council_closures c ON c.goal_id=g.id WHERE g.id=?`).get(id);
    if (!row) invalid("unknown council goal");
    return { ...row, status: row.closed_at ? "closed" : row.disposition ?? "pending",
      members: db.prepare("SELECT agent_id FROM council_members WHERE goal_id=? ORDER BY agent_id").all(id).map(m => m.agent_id) };
  }
  function agentCanReadGoal(auth, row) {
    if (auth.role === "agent" && auth.principalId !== row.proposer &&
        (row.status !== "approved" && row.status !== "closed" || !row.members.includes(auth.principalId))) deny();
  }
  function assertGoalOpen(id) {
    const row = goal(id);
    if (row.status !== "approved") invalid("council goal not open");
    return row;
  }
  function assertObjectiveGoalOpen(objectiveId) {
    if (db.prepare("SELECT objective_id FROM objective_resolutions WHERE objective_id=?").get(objectiveId)) invalid("objective already resolved");
    const link = db.prepare("SELECT goal_id FROM council_objectives WHERE objective_id=?").get(objectiveId);
    if (link) assertGoalOpen(link.goal_id);
  }
  function resolveObjective(context, { objectiveId, disposition, reason, resultAdmissionId = null } = {}) {
    identifier(objectiveId);
    if (!["fulfilled", "closed"].includes(disposition) || !bounded(reason, 1024) ||
        (disposition === "fulfilled" ? !bounded(resultAdmissionId, 128) : resultAdmissionId !== null)) invalid("objective resolution");
    const auth = decision(context, "objective.resolve", objectiveId, { objectiveId, disposition, reason, resultAdmissionId }, supervisors);
    return transaction(() => {
      const objective = db.prepare(`SELECT p.agent_id, d.disposition FROM objective_proposals p
        LEFT JOIN objective_decisions d ON d.proposal_id=p.id WHERE p.id=?`).get(objectiveId);
      if (objective?.disposition !== "approved") invalid("approved objective required");
      if (disposition === "fulfilled") {
        const receipt = db.prepare(`SELECT a.objective_id, a.agent_id FROM work_admissions a
          JOIN work_result_confirmations c ON c.admission_id=a.id WHERE a.id=?`).get(resultAdmissionId);
        if (receipt?.objective_id !== objectiveId || receipt.agent_id !== objective.agent_id) invalid("confirmed objective result required");
      }
      audit(auth);
      db.prepare("INSERT INTO objective_resolutions VALUES(?,?,?,?,?,?)").run(objectiveId, disposition, reason, resultAdmissionId, auth.principalId, now());
      db.prepare(`INSERT INTO work_revocations
        SELECT a.id, ?, ?, ? FROM work_admissions a LEFT JOIN work_revocations r ON r.admission_id=a.id
        LEFT JOIN work_result_confirmations c ON c.admission_id=a.id
        WHERE a.objective_id=? AND r.admission_id IS NULL AND c.admission_id IS NULL`).run(
        "Objective resolved: " + reason, auth.principalId, now(), objectiveId);
      return { objectiveId, disposition, executionAuthorized: false };
    });
  }
  function proposeCouncilGoal(context, { id, title, purpose, members } = {}) {
    identifier(id);
    if (!bounded(title, 160) || !bounded(purpose, 4096) || !Array.isArray(members) ||
        members.length < 2 || members.length > 3 || new Set(members).size !== members.length) invalid("council goal");
    const memberIds = [...members].map(checkId).sort();
    const auth = decision(context, "council.propose", id, { id, title, purpose, members: memberIds }, participants);
    if (auth.role === "agent" && !memberIds.includes(auth.principalId)) deny();
    return transaction(() => {
      for (const member of memberIds) requireSeeded(member);
      audit(auth);
      db.prepare("INSERT INTO council_goals VALUES(?,?,?,?,?)").run(id, title, purpose, auth.principalId, now());
      for (const member of memberIds) db.prepare("INSERT INTO council_members VALUES(?,?)").run(id, member);
      return { id, status: "pending", executionAuthorized: false };
    });
  }
  function reviewCouncilGoal(context, { id, disposition, reason } = {}) {
    identifier(id); reviewFields(disposition, reason);
    const auth = decision(context, "council.review", id, { id, disposition, reason }, supervisors);
    return transaction(() => {
      if (goal(id).status !== "pending") invalid("goal already reviewed");
      audit(auth);
      db.prepare("INSERT INTO council_reviews VALUES(?,?,?,?,?)").run(id, disposition, reason, auth.principalId, now());
      return { id, status: disposition, executionAuthorized: false };
    });
  }
  function closeCouncilGoal(context, { id, reason } = {}) {
    identifier(id); if (!bounded(reason, 1024)) invalid("closure reason");
    const auth = decision(context, "council.close", id, { id, reason }, supervisors);
    return transaction(() => {
      assertGoalOpen(id);
      audit(auth);
      db.prepare("INSERT INTO council_closures VALUES(?,?,?,?)").run(id, reason, auth.principalId, now());
      db.prepare(`INSERT INTO work_revocations
        SELECT a.id, ?, ?, ? FROM work_admissions a JOIN council_objectives l ON l.objective_id=a.objective_id
        LEFT JOIN work_revocations r ON r.admission_id=a.id LEFT JOIN work_result_confirmations c ON c.admission_id=a.id
        WHERE l.goal_id=? AND r.admission_id IS NULL AND c.admission_id IS NULL`).run(
        "Council goal closed: " + reason, auth.principalId, now(), id);
      return { id, status: "closed", executionAuthorized: false };
    });
  }
  function readCouncilGoal(context, id) {
    identifier(id);
    const auth = decision(context, "council.read", id, { id }, participants);
    const row = goal(id);
    agentCanReadGoal(auth, row);
    return { ...row, executionAuthorized: false };
  }
  function linkCouncilObjective(context, { goalId, objectiveId } = {}) {
    identifier(goalId); identifier(objectiveId);
    const auth = decision(context, "council.link-objective", goalId, { goalId, objectiveId }, supervisors);
    return transaction(() => {
      const row = assertGoalOpen(goalId);
      const objective = db.prepare(`SELECT p.agent_id, d.disposition FROM objective_proposals p
        LEFT JOIN objective_decisions d ON d.proposal_id=p.id WHERE p.id=?`).get(objectiveId);
      if (!objective || objective.disposition !== "approved" || !row.members.includes(objective.agent_id)) invalid("approved member objective required");
      assertObjectiveGoalOpen(objectiveId);
      if (db.prepare("SELECT id FROM work_admissions WHERE objective_id=? LIMIT 1").get(objectiveId)) invalid("cannot link objective after work admission");
      audit(auth);
      db.prepare("INSERT INTO council_objectives VALUES(?,?)").run(objectiveId, goalId);
      return { goalId, objectiveId, executionAuthorized: false };
    });
  }
  function proposeCouncilMessage(context, { id, goalId, body } = {}) {
    identifier(id); identifier(goalId); if (!bounded(body, 4096)) invalid("message body");
    const auth = decision(context, "council.message-propose", goalId, { id, goalId, body }, participants);
    return transaction(() => {
      const row = assertGoalOpen(goalId);
      if (auth.role === "agent" && !row.members.includes(auth.principalId)) deny();
      audit(auth);
      db.prepare("INSERT INTO council_messages VALUES(?,?,?,?,?)").run(id, goalId, auth.principalId, body, now());
      return { id, status: "pending", executionAuthorized: false };
    });
  }
  function reviewCouncilMessage(context, { id, disposition, reason } = {}) {
    identifier(id); reviewFields(disposition, reason);
    const auth = decision(context, "council.message-review", id, { id, disposition, reason }, supervisors);
    return transaction(() => {
      const row = db.prepare("SELECT goal_id FROM council_messages WHERE id=?").get(id);
      if (!row) invalid("unknown message");
      assertGoalOpen(row.goal_id);
      audit(auth);
      db.prepare("INSERT INTO council_message_reviews VALUES(?,?,?,?,?)").run(id, disposition, reason, auth.principalId, now());
      return { id, status: disposition, executionAuthorized: false };
    });
  }
  function readCouncilMessages(context, { goalId, limit = 50 } = {}) {
    identifier(goalId); if (!Number.isInteger(limit) || limit < 1 || limit > 100) invalid("message limit");
    const auth = decision(context, "council.message-read", goalId, { goalId, limit }, participants);
    const row = goal(goalId);
    agentCanReadGoal(auth, row);
    const fields = `SELECT m.*, r.disposition FROM council_messages m LEFT JOIN council_message_reviews r ON r.message_id=m.id
      WHERE m.goal_id=?`;
    return auth.role === "agent"
      ? db.prepare(fields + " AND (m.sender=? OR r.disposition='approved') ORDER BY m.created_at DESC, m.id LIMIT ?").all(goalId, auth.principalId, limit)
      : db.prepare(fields + " ORDER BY m.created_at DESC, m.id LIMIT ?").all(goalId, limit);
  }
  function proposeDevelopment(context, { id, agentId, kind, targetAgentId = null, note, sourceAdmissionId } = {}) {
    identifier(id); checkId(agentId); identifier(sourceAdmissionId);
    if (!["style", "relationship"].includes(kind) || !bounded(note, 1024)) invalid("development proposal");
    if (kind === "relationship") { checkId(targetAgentId); if (targetAgentId === agentId) invalid("self relationship"); }
    else if (targetAgentId !== null) invalid("style has no relationship target");
    const request = { id, agentId, kind, targetAgentId, note, sourceAdmissionId };
    const auth = decision(context, "development.propose", agentId, request, participants);
    own(auth, agentId);
    return transaction(() => {
      requireSeeded(agentId);
      if (targetAgentId !== null) requireSeeded(targetAgentId);
      const source = db.prepare(`SELECT a.agent_id FROM work_admissions a
        JOIN work_result_confirmations c ON c.admission_id=a.id WHERE a.id=?`).get(sourceAdmissionId);
      if (source?.agent_id !== agentId) invalid("confirmed own result evidence required");
      audit(auth);
      db.prepare("INSERT INTO development_proposals VALUES(?,?,?,?,?,?,?,?)").run(id, agentId, kind, targetAgentId, note, sourceAdmissionId, auth.principalId, now());
      return { id, status: "pending", executionAuthorized: false };
    });
  }
  function reviewDevelopment(context, { id, disposition, reason } = {}) {
    identifier(id); reviewFields(disposition, reason);
    const auth = decision(context, "development.review", id, { id, disposition, reason }, supervisors);
    return transaction(() => {
      if (!db.prepare("SELECT id FROM development_proposals WHERE id=?").get(id)) invalid("unknown development proposal");
      audit(auth);
      db.prepare("INSERT INTO development_reviews VALUES(?,?,?,?,?)").run(id, disposition, reason, auth.principalId, now());
      return { id, status: disposition, executionAuthorized: false };
    });
  }
  function readDevelopment(context, { agentId, limit = 50 } = {}) {
    checkId(agentId); if (!Number.isInteger(limit) || limit < 1 || limit > 100) invalid("development limit");
    const auth = decision(context, "development.read", agentId, { agentId, limit }, participants);
    own(auth, agentId);
    return db.prepare(`SELECT p.*, r.disposition FROM development_proposals p
      LEFT JOIN development_reviews r ON r.proposal_id=p.id WHERE p.agent_id=?
      ORDER BY p.created_at DESC, p.id LIMIT ?`).all(agentId, limit);
  }
  function planningCandidates(context, { agentId, limit = 20 } = {}) {
    checkId(agentId); if (!Number.isInteger(limit) || limit < 1 || limit > 50) invalid("planning limit");
    const auth = decision(context, "planning.read", agentId, { agentId, limit }, participants);
    own(auth, agentId);
    requireSeeded(agentId);
    const held = getHold(agentId) !== null;
    // Read-only, no scheduling: a prior unresolved bound task is a blocker,
    // not proof that the approved objective should be automatically rerun.
    const rows = db.prepare(`SELECT p.id, p.title, p.objective, l.goal_id, z.disposition AS resolution,
      (SELECT count(*) FROM work_admissions a LEFT JOIN work_result_confirmations c ON c.admission_id=a.id
        LEFT JOIN work_bindings b ON b.admission_id=a.id LEFT JOIN work_revocations r ON r.admission_id=a.id
        LEFT JOIN work_abandonments w ON w.admission_id=a.id
        WHERE a.objective_id=p.id AND c.admission_id IS NULL AND w.admission_id IS NULL AND (b.task_id IS NOT NULL OR (a.expires_at>? AND r.admission_id IS NULL))) AS unresolved,
      (SELECT count(*) FROM work_admissions a JOIN work_abandonments w ON w.admission_id=a.id WHERE a.objective_id=p.id) AS abandoned
      FROM objective_proposals p JOIN objective_decisions d ON d.proposal_id=p.id
      LEFT JOIN council_objectives l ON l.objective_id=p.id LEFT JOIN objective_resolutions z ON z.objective_id=p.id
      WHERE p.agent_id=? AND d.disposition='approved'
      ORDER BY p.created_at DESC, p.id LIMIT ?`).all(Date.now(), agentId, limit);
    return { agentId, held, executionAuthorized: false, candidates: rows.map(row => ({
      id: row.id, title: row.title, objective: row.objective, goalId: row.goal_id,
      disposition: row.resolution ? row.resolution : held ? "held" : row.goal_id && goal(row.goal_id).status !== "approved" ? "goal-closed" :
        row.unresolved > 0 ? "unresolved-admission" : row.abandoned > 0 ? "review-required" : "proposal-only",
    })) };
  }
  return {
    guards: { assertNotHeld, assertObjectiveGoalOpen },
    api: { imposeWorkHold, releaseWorkHold, readWorkHold, proposeCouncilGoal, reviewCouncilGoal, closeCouncilGoal,
      readCouncilGoal, linkCouncilObjective, resolveObjective, proposeCouncilMessage, reviewCouncilMessage, readCouncilMessages,
      proposeDevelopment, reviewDevelopment, readDevelopment, planningCandidates },
  };
}
