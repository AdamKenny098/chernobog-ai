import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { openGenesisStore, genesisModelTaskDigest } from "../lib/genesis/protected-store.mjs";
import { FOUNDING_IDENTITY_IDS, FOUNDING_IDENTITIES } from "../lib/genesis/founding-identities.mjs";
import { parseDepartmentProposal } from "../lib/genesis/department-proposals.mjs";
const [production, visuals, surveillance] = FOUNDING_IDENTITY_IDS;
const owner = { role: "owner", principalId: "fixture-owner" };
const overseer = { role: "overseer", principalId: "fixture-overseer" };
const agent = principalId => ({ role: "agent", principalId });
const payload = { executionMode: "model-only", prompt: "Fixture planning", toolRequests: [] };
const model = "gemma3:4b";
const goal = { id: "g1", title: "Shared objective", purpose: "Prepare an isolated design review", members: [production, visuals] };
const approve = id => ({ id, disposition: "approved", reason: "Fixture review" });
function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "genesis-council-"));
  const file = path.join(dir, "genesis.sqlite");
  const stores = [];
  t.after(() => { for (const store of stores) store.close(); rmSync(dir, { recursive: true, force: true }); });
  let observed;
  const open = (create = false, extra = {}) => {
    const store = openGenesisStore({
      file, create, getInstalledModels: () => [model],
      authorize: (context, request) => ({ ...request, ...context, allowed: true, decisionId: randomUUID(), expiresAt: Date.now() + 10000 }),
      verifyRuntimeEvidence: () => observed, ...extra,
    });
    stores.push(store);
    return store;
  };
  const seed = s => {
    s.seed(owner);
    for (const id of FOUNDING_IDENTITY_IDS) {
      s.setModel(owner, { id, revision: 1, model });
      s.proposeObjective(agent(id), { id: id + "-objective", agentId: id, title: "Fixture", objective: "Prepare isolated report" });
      s.decideObjective(overseer, approve(id + "-objective"));
    }
  };
  const admit = (s, id = "a1") => s.issueWorkAdmission(overseer, {
    id, agentId: production, objectiveId: production + "-objective", payload, expiresAt: Date.now() + 120000,
  });
  const openGoal = s => {
    s.proposeCouncilGoal(agent(production), goal);
    s.reviewCouncilGoal(overseer, approve(goal.id));
    s.linkCouncilObjective(overseer, { goalId: goal.id, objectiveId: production + "-objective" });
  };
  const evidence = (state, resultDigest) => { observed = {
    verified: true, observedAt: Date.now(), evidenceId: randomUUID(), admissionId: "a1",
    taskId: "t1", agentId: production, payloadDigest: genesisModelTaskDigest(payload), taskState: state,
    ...(state !== "queued" ? { attemptOwner: "fixture-attempt" } : {}),
    ...(state === "running" ? { leaseExpiresAt: Date.now() + 60000 } : {}),
    ...(resultDigest ? { resultDigest } : {}),
  }; };
  function completed(s) {
    admit(s);
    evidence("queued");
    s.bindWorkAdmission(overseer, { id: "a1", taskId: "t1", payload });
    const body = { taskId: "t1", attemptOwner: "fixture-attempt", model, text: "Fixture confirmed", done: true };
    const resultDigest = createHash("sha256").update(JSON.stringify(body)).digest("hex");
    evidence("running", resultDigest);
    s.stageWorkResult(overseer, { id: "a1", ...body });
    evidence("completed", resultDigest);
    s.confirmWorkResult(overseer, { id: "a1", taskId: body.taskId, attemptOwner: body.attemptOwner, resultDigest });
  }
  return { file, open, seed, admit, openGoal, evidence, completed };
}
test("council goal requires independent review and survives reopening; third agent cannot read private team goal", t => {
  const f = fixture(t); let s = f.open(true); f.seed(s);
  assert.throws(() => s.proposeCouncilGoal(agent(surveillance), goal), /DENIED/);
  s.proposeCouncilGoal(agent(production), goal);
  assert.throws(() => s.readCouncilGoal(agent(visuals), goal.id), /DENIED/);
  assert.throws(() => s.reviewCouncilGoal(agent(production), approve(goal.id)), /DENIED/);
  s.reviewCouncilGoal(overseer, approve(goal.id));
  assert.equal(s.readCouncilGoal(agent(visuals), goal.id).status, "approved");
  assert.throws(() => s.readCouncilGoal(agent(surveillance), goal.id), /DENIED/);
  s.close(); s = f.open();
  assert.deepEqual(s.readCouncilGoal(owner, goal.id).members, [production, visuals].sort());
  assert.equal(s.readCouncilGoal(owner, goal.id).executionAuthorized, false);
});
test("approved individual objective links only to own approved team before work admission", t => {
  const f = fixture(t), s = f.open(true); f.seed(s); f.openGoal(s);
  assert.throws(() => s.linkCouncilObjective(overseer, { goalId: goal.id, objectiveId: surveillance + "-objective" }), /member objective/);
  assert.throws(() => s.linkCouncilObjective(agent(visuals), { goalId: goal.id, objectiveId: visuals + "-objective" }), /DENIED/);
  f.admit(s);
  assert.equal(s.planningCandidates(agent(production), { agentId: production }).candidates[0].disposition, "unresolved-admission");
  s.closeCouncilGoal(overseer, { id: goal.id, reason: "Closed fixture" });
  assert.equal(s.planningCandidates(owner, { agentId: production }).candidates[0].disposition, "goal-closed");
  assert.throws(() => f.admit(s, "another"), /goal not open/);
  f.evidence("queued");
  assert.throws(() => s.bindWorkAdmission(overseer, { id: "a1", taskId: "t1", payload }), /goal not open/);
});
test("council messages are private drafts until reviewed; rejection never publishes", t => {
  const f = fixture(t), s = f.open(true); f.seed(s); f.openGoal(s);
  const message = { id: "m1", goalId: goal.id, body: "Proposed test approach" };
  assert.throws(() => s.proposeCouncilMessage(agent(surveillance), message), /DENIED/);
  s.proposeCouncilMessage(agent(production), message);
  assert.equal(s.readCouncilMessages(agent(visuals), { goalId: goal.id }).length, 0);
  assert.equal(s.readCouncilMessages(agent(production), { goalId: goal.id }).length, 1);
  assert.throws(() => s.reviewCouncilMessage(agent(production), approve(message.id)), /DENIED/);
  s.reviewCouncilMessage(overseer, approve(message.id));
  assert.equal(s.readCouncilMessages(agent(visuals), { goalId: goal.id })[0].body, message.body);
  s.proposeCouncilMessage(agent(production), { ...message, id: "m2" });
  s.reviewCouncilMessage(owner, { id: "m2", disposition: "rejected", reason: "Private" });
  assert.equal(s.readCouncilMessages(agent(visuals), { goalId: goal.id }).length, 1);
  assert.throws(() => s.readCouncilMessages(agent(surveillance), { goalId: goal.id }), /DENIED/);
});
test("supervisor hold revokes admissions and only owner releases owner hold; no automatic resurrection", t => {
  const f = fixture(t); let s = f.open(true); f.seed(s); f.admit(s);
  assert.throws(() => s.imposeWorkHold(agent(production), { agentId: production, reason: "Pause" }), /DENIED/);
  s.imposeWorkHold(owner, { agentId: production, reason: "Owner fixture hold" });
  assert.throws(() => f.admit(s, "a2"), /held/);
  assert.throws(() => s.releaseWorkHold(overseer, { agentId: production, reason: "Attempt" }), /DENIED/);
  s.close(); s = f.open();
  assert.equal(s.readWorkHold(agent(production), production).held, true);
  assert.equal(s.planningCandidates(overseer, { agentId: production }).candidates[0].disposition, "held");
  assert.equal(s.releaseWorkHold(owner, { agentId: production, reason: "Owner reviewed" }).executionAuthorized, false);
  f.evidence("queued");
  assert.throws(() => s.bindWorkAdmission(overseer, { id: "a1", taskId: "t1", payload }), /revoked/);
  assert.equal(f.admit(s, "a2").executionAuthorized, false);
});
test("development and relationship observations require confirmed own result and supervisory review", t => {
  const f = fixture(t); let s = f.open(true); f.seed(s);
  const development = { id: "d1", agentId: production, kind: "relationship", targetAgentId: visuals,
    note: "Prefer to request design feedback before prototype review", sourceAdmissionId: "a1" };
  assert.throws(() => s.proposeDevelopment(agent(production), development), /confirmed own result/);
  f.completed(s);
  assert.throws(() => s.proposeDevelopment(agent(visuals), development), /DENIED/);
  assert.throws(() => s.proposeDevelopment(owner, { ...development, targetAgentId: production }), /self relationship/);
  s.proposeDevelopment(agent(production), development);
  assert.throws(() => s.reviewDevelopment(agent(production), approve(development.id)), /DENIED/);
  s.reviewDevelopment(overseer, approve(development.id));
  s.close(); s = f.open();
  assert.equal(s.readDevelopment(agent(production), { agentId: production })[0].disposition, "approved");
  assert.throws(() => s.readDevelopment(agent(visuals), { agentId: production }), /DENIED/);
  assert.deepEqual(s.getIdentity(owner, production), FOUNDING_IDENTITIES[0]);
});
test("planning remains read-only and never authorizes or queues work", t => {
  const f = fixture(t), s = f.open(true); f.seed(s);
  const plan = s.planningCandidates(agent(production), { agentId: production });
  assert.equal(plan.candidates[0].disposition, "proposal-only");
  assert.equal(plan.executionAuthorized, false);
  assert.throws(() => s.planningCandidates(agent(visuals), { agentId: production }), /DENIED/);
  assert.equal(s.planningCandidates(agent(production), { agentId: production }).candidates[0].disposition, "proposal-only");
});
test("objective fulfillment requires confirmed own result and stops further admissions", t => {
  const f = fixture(t), s = f.open(true); f.seed(s);
  const resolution = { objectiveId: production + "-objective", disposition: "fulfilled", reason: "Reviewed", resultAdmissionId: "a1" };
  assert.throws(() => s.resolveObjective(overseer, resolution), /confirmed objective result/);
  f.completed(s);
  assert.throws(() => s.resolveObjective(agent(production), resolution), /DENIED/);
  assert.throws(() => s.resolveObjective(overseer, { ...resolution, objectiveId: visuals + "-objective" }), /confirmed objective result/);
  s.resolveObjective(overseer, resolution);
  assert.equal(s.readObjective(owner, resolution.objectiveId).status, "fulfilled");
  assert.equal(s.planningCandidates(owner, { agentId: production }).candidates[0].disposition, "fulfilled");
  assert.throws(() => f.admit(s, "another"), /resolved/);
});
test("model context binds exact protected identity, approved goal and reviewed messages without unpublished drafts", t => {
  const f = fixture(t), s = f.open(true); f.seed(s); f.openGoal(s);
  s.proposeCouncilMessage(agent(visuals), { id: "published", goalId: goal.id, body: "Reviewed design evidence" });
  s.reviewCouncilMessage(overseer, approve("published"));
  s.proposeCouncilMessage(agent(visuals), { id: "unpublished", goalId: goal.id, body: "Unpublished private draft" });
  const request = { agentId: production, objectiveId: production + "-objective", instruction: "Prepare report" };
  assert.throws(() => s.buildPlanningPayload(agent(visuals), request), /DENIED/);
  const result = s.buildPlanningPayload(agent(production), request);
  assert.equal(result.executionAuthorized, false);
  assert.equal(result.payloadDigest, genesisModelTaskDigest(result.payload));
  assert.match(result.payload.prompt, /Foundry Director/);
  assert.match(result.payload.prompt, /software-agent environment with an isometric pixel-art interface, not a physical settlement/);
  assert.match(result.payload.prompt, /no live observations are supplied/);
  assert.match(result.payload.prompt, /Distinguish a proposal from an observation/);
  assert.match(result.payload.prompt, /Reviewed design evidence/);
  assert.doesNotMatch(result.payload.prompt, /Unpublished private draft/);
  assert.equal(result.contextCounts.includedMessages, 1);
  assert.equal(result.payload.toolRequests.length, 0);
});
test("failed bound work requires independent terminal evidence and manual abandonment before a new admission", t => {
  const f = fixture(t), s = f.open(true); f.seed(s); f.admit(s);
  f.evidence("queued");
  s.bindWorkAdmission(overseer, { id: "a1", taskId: "t1", payload });
  assert.throws(() => f.admit(s, "a2"), /unresolved prior/);
  const abandon = { id: "a1", taskId: "t1", attemptOwner: "fixture-attempt", reason: "Supervisor reviewed failure" };
  f.evidence("running");
  assert.throws(() => s.abandonWork(overseer, abandon), /DENIED/);
  f.evidence("failed");
  assert.throws(() => s.abandonWork(agent(production), abandon), /DENIED/);
  assert.equal(s.abandonWork(overseer, abandon).resultState, "abandoned");
  assert.equal(s.planningCandidates(owner, { agentId: production }).candidates[0].disposition, "review-required");
  assert.equal(f.admit(s, "a2").executionAuthorized, false);
});
const blueprint = { kind: "agent-blueprint", candidateId: "fixture-researcher", department: "production",
  roleLabel: "Researcher", mission: "Propose evidence-based research", checks: ["Review bounded proposal"] };
const design = { kind: "village-design", surface: "village", goal: "Clarify activity", changes: ["Improve label placement"],
  checks: ["Preserve isometric composition"], preserveVillageArt: true };
const incident = { kind: "incident-review", reportedObservation: "Fixture observation", estimatedSeverity: "unknown",
  recommendedChecks: ["Request independent health evidence"], uncertainty: "No live evidence" };
test("department artifacts enforce distinct exact shapes and deny hidden capabilities or reserved creation", () => {
  assert.deepEqual(parseDepartmentProposal(production, blueprint), blueprint);
  assert.deepEqual(parseDepartmentProposal(visuals, design), design);
  assert.deepEqual(parseDepartmentProposal(surveillance, incident), incident);
  for (const [id, input] of [[production, design], [production, { ...blueprint, candidateId: "genesis-unapproved" }],
    [production, { ...blueprint, permissions: ["shell"] }], [visuals, { ...design, preserveVillageArt: false }],
    [surveillance, { ...incident, verified: true }]]) assert.throws(() => parseDepartmentProposal(id, input), /department proposal/);
});
test("Foundry blueprint persists as reviewed proposal, not agent creation or permission", t => {
  const f = fixture(t); let s = f.open(true); f.seed(s);
  const request = { id: "blueprint1", agentId: production, sourceAdmissionId: "a1", artifact: blueprint };
  assert.throws(() => s.proposeDepartmentArtifact(agent(production), request), /confirmed own result/);
  f.completed(s);
  assert.throws(() => s.proposeDepartmentArtifact(agent(visuals), request), /DENIED/);
  s.proposeDepartmentArtifact(agent(production), request);
  assert.throws(() => s.reviewDepartmentArtifact(agent(production), approve(request.id)), /DENIED/);
  s.reviewDepartmentArtifact(overseer, approve(request.id));
  s.close(); s = f.open();
  const row = s.readDepartmentArtifact(owner, request.id);
  assert.equal(row.status, "approved");
  assert.equal(row.registrationAuthorized, false);
  assert.equal(row.executionAuthorized, false);
  assert.throws(() => s.readDepartmentArtifact(agent(visuals), request.id), /DENIED/);
});
test("V3 to V4 migration keeps Council state", t => {
  const f = fixture(t); let s = f.open(true); f.seed(s); f.openGoal(s); s.close();
  const db = new DatabaseSync(f.file);
  db.exec("DROP TABLE department_reviews; DROP TABLE department_proposals; PRAGMA user_version=3");
  db.close();
  assert.throws(() => f.open(), /explicit migration required/);
  s = f.open(false, { migrate: true });
  assert.equal(s.readCouncilGoal(owner, goal.id).status, "approved");
});
test("explicit additive V2 migration preserves existing objective and work admission", t => {
  const f = fixture(t); let s = f.open(true); f.seed(s); f.admit(s); s.close();
  const db = new DatabaseSync(f.file);
  db.exec(`DROP TABLE department_reviews; DROP TABLE department_proposals; DROP TABLE development_reviews; DROP TABLE development_proposals;
    DROP TABLE council_message_reviews; DROP TABLE council_messages; DROP TABLE objective_resolutions; DROP TABLE council_objectives;
    DROP TABLE council_closures; DROP TABLE council_reviews; DROP TABLE council_members; DROP TABLE council_goals;
    DROP TABLE work_holds; DROP TABLE work_abandonments; PRAGMA user_version=2`);
  db.close();
  const before = readFileSync(f.file);
  assert.throws(() => f.open(), /explicit migration required/);
  assert.deepEqual(readFileSync(f.file), before);
  s = f.open(false, { migrate: true });
  assert.equal(s.planningCandidates(owner, { agentId: production }).candidates[0].disposition, "unresolved-admission");
});
