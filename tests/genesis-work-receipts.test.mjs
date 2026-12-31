import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { openGenesisStore, genesisModelTaskDigest } from "../lib/genesis/protected-store.mjs";
import { FOUNDING_IDENTITIES, FOUNDING_IDENTITY_IDS } from "../lib/genesis/founding-identities.mjs";

const [production, visuals] = FOUNDING_IDENTITY_IDS;
const owner = { role: "owner", principalId: "fixture-owner" };
const overseer = { role: "overseer", principalId: "fixture-overseer" };
const agent = principalId => ({ role: "agent", principalId });
const payload = { executionMode: "model-only", prompt: "Draft an isolated test plan", toolRequests: [] };
const taskId = "fixture-task";
const attemptOwner = "fixture-runner:attempt-1";
const taskEvidence = { admissionId: "admission-1", taskId, agentId: production,
  payloadDigest: genesisModelTaskDigest(payload) };
function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "genesis-work-"));
  const file = path.join(dir, "genesis.sqlite");
  const stores = [];
  t.after(() => { for (const store of stores) store.close(); rmSync(dir, { recursive: true, force: true }); });
  let observed = null;
  let modelAvailable = true;
  const open = (create = false, extra = {}) => {
    const store = openGenesisStore({
      file, create,
      getInstalledModels: () => modelAvailable ? ["gemma3:4b"] : [],
      authorize: (context, request) => ({ ...request, ...context, allowed: true, expiresAt: Date.now() + 10000, decisionId: randomUUID() }),
      // Fixture evidence is set separately from the requested state. Do not
      // reflect input claims back as verification in a real adapter.
      verifyRuntimeEvidence: () => observed,
      ...extra,
    });
    stores.push(store);
    return store;
  };
  const setEvidence = (state, extra = {}) => { observed = {
    ...taskEvidence, taskState: state, verified: true, observedAt: Date.now(),
    evidenceId: randomUUID(), ...(state !== "queued" ? { attemptOwner } : {}),
    ...(state === "running" ? { leaseExpiresAt: Date.now() + 60000 } : {}), ...extra,
  }; };
  const seed = store => {
    store.seed(owner);
    for (const id of [production, visuals]) store.setModel(owner, { id, revision: 1, model: "gemma3:4b" });
    store.proposeObjective(agent(production), { id: "obj1", agentId: production, title: "Test", objective: "Perform controlled fixture" });
    store.decideObjective(overseer, { id: "obj1", disposition: "approved", reason: "Fixture only" });
  };
  const admission = { id: "admission-1", agentId: production, objectiveId: "obj1", payload, expiresAt: Date.now() + 60000 };
  const bind = { id: admission.id, taskId, payload };
  const check = { ...bind, attemptOwner };
  const issueAndBind = store => {
    store.issueWorkAdmission(overseer, admission);
    setEvidence("queued");
    store.bindWorkAdmission(overseer, bind);
  };
  return { file, open, seed, admission, bind, check, issueAndBind, setEvidence, removeModel: () => { modelAvailable = false; } };
}
test("canonical model-only digest rejects tools, extra keys, accessors and altered prompt", () => {
  assert.notEqual(genesisModelTaskDigest(payload), genesisModelTaskDigest({ ...payload, prompt: "different" }));
  for (const item of [
    { ...payload, toolRequests: [{ toolId: "unknown" }] },
    { ...payload, executionMode: "tool-only" },
    { ...payload, model: "another" },
    { ...payload, get prompt() { throw new Error("must not invoke"); } },
  ]) assert.throws(() => genesisModelTaskDigest(item), /GENESIS_INVALID/);
});
test("only owner/Overseer admits approved own objective with a current configured profile", t => {
  const f = fixture(t), s = f.open(true);
  f.seed(s);
  assert.throws(() => s.issueWorkAdmission(agent(production), f.admission), /DENIED/);
  assert.throws(() => s.issueWorkAdmission(overseer, { ...f.admission, agentId: visuals }), /own objective/);
  assert.throws(() => s.issueWorkAdmission(overseer, { ...f.admission, objectiveId: "unknown" }), /own objective/);
  assert.throws(() => s.issueWorkAdmission(overseer, { ...f.admission, expiresAt: Date.now() + 60 * 60_000 }), /lifetime/);
  const row = s.issueWorkAdmission(overseer, f.admission);
  assert.equal(row.executionAuthorized, false);
  assert.equal(row.taskId, null);
});
test("binding needs verified queued task evidence, exact payload and one-to-one task mapping", t => {
  const f = fixture(t), s = f.open(true);
  f.seed(s);
  s.issueWorkAdmission(overseer, f.admission);
  assert.throws(() => s.bindWorkAdmission(overseer, f.bind), /DENIED/);
  f.setEvidence("queued", { agentId: visuals });
  assert.throws(() => s.bindWorkAdmission(overseer, f.bind), /DENIED/);
  f.setEvidence("queued");
  assert.throws(() => s.bindWorkAdmission(overseer, { ...f.bind, payload: { ...payload, prompt: "changed" } }), /payload mismatch/);
  assert.equal(s.bindWorkAdmission(overseer, f.bind).taskId, taskId);
  assert.throws(() => s.bindWorkAdmission(overseer, f.bind), /already bound/);
  assert.throws(() => s.issueWorkAdmission(owner, { ...f.admission, id: "another" }), /unresolved prior admission/);
  s.proposeObjective(agent(production), { id: "obj2", agentId: production, title: "Test 2", objective: "Another objective" });
  s.decideObjective(overseer, { id: "obj2", disposition: "approved", reason: "Fixture" });
  s.issueWorkAdmission(owner, { ...f.admission, id: "another", objectiveId: "obj2" });
  f.setEvidence("queued", { admissionId: "another" });
  assert.throws(() => s.bindWorkAdmission(owner, { ...f.bind, id: "another" }), /UNIQUE/);
});
test("fresh running evidence, matching attempt and revocation are checked before work", t => {
  const f = fixture(t), s = f.open(true);
  f.seed(s); f.issueAndBind(s);
  f.setEvidence("running", { leaseExpiresAt: 0 });
  assert.throws(() => s.checkWorkAdmission(overseer, f.check), /DENIED/);
  f.setEvidence("running", { observedAt: Date.now() - 60000 });
  assert.throws(() => s.checkWorkAdmission(overseer, f.check), /DENIED/);
  f.setEvidence("running");
  assert.throws(() => s.checkWorkAdmission(overseer, { ...f.check, attemptOwner: "other" }), /DENIED/);
  assert.equal(s.checkWorkAdmission(overseer, f.check).executionAuthorized, false);
  assert.equal(s.revokeWorkAdmission(owner, { id: f.admission.id, reason: "Fixture cancellation" }).revoked, true);
  assert.throws(() => s.checkWorkAdmission(overseer, f.check), /revoked or expired/);
});
test("model/identity revision and inventory change invalidate admission", t => {
  const f = fixture(t), s = f.open(true);
  f.seed(s); f.issueAndBind(s);
  f.setEvidence("running");
  f.removeModel();
  assert.throws(() => s.checkWorkAdmission(overseer, f.check), /model unavailable/);
  s.reviseIdentity(owner, { ...FOUNDING_IDENTITIES[0], identityRevision: 2, roleLabel: "Revised" });
  assert.throws(() => s.checkWorkAdmission(overseer, f.check), /revision changed/);
});
test("result is staged before completion, survives reopen, then confirms only against completion evidence", t => {
  const f = fixture(t);
  let s = f.open(true);
  f.seed(s); f.issueAndBind(s);
  const result = { id: f.admission.id, taskId, attemptOwner, model: "gemma3:4b", text: "Fixture result", done: true };
  // Compute digest independently of the store, as the trusted runtime must.
  const resultDigest = createResultDigest(result);
  f.setEvidence("running", { resultDigest: "wrong" });
  assert.throws(() => s.stageWorkResult(overseer, result), /DENIED/);
  f.setEvidence("running", { resultDigest });
  assert.throws(() => s.stageWorkResult(overseer, { ...result, done: false }), /complete model result/);
  assert.throws(() => s.stageWorkResult(agent(production), result), /DENIED/);
  assert.equal(s.stageWorkResult(overseer, result).resultState, "staged");
  assert.throws(() => s.readWorkResult(agent(production), result.id), /DENIED/);
  s.close();
  s = f.open();
  assert.equal(s.readWorkResult(owner, result.id).text, result.text);
  const confirm = { id: result.id, taskId, attemptOwner, resultDigest };
  assert.throws(() => s.confirmWorkResult(overseer, confirm), /DENIED/);
  f.setEvidence("completed", { resultDigest });
  assert.equal(s.confirmWorkResult(overseer, confirm).resultState, "confirmed");
  assert.equal(s.readWorkResult(agent(production), result.id).text, result.text);
  assert.throws(() => s.readWorkResult(agent(visuals), result.id), /DENIED/);
  assert.throws(() => s.confirmWorkResult(overseer, confirm), /evidence replay/);
});
// Deliberately independent canonical digest of the result fields.
import { createHash } from "node:crypto";
function createResultDigest({ taskId, attemptOwner, model, text, done }) {
  return createHash("sha256").update(JSON.stringify({ taskId, attemptOwner, model, text, done })).digest("hex");
}
test("default fails closed on runtime evidence even when mutation authority exists", t => {
  const f = fixture(t), s = f.open(true, { verifyRuntimeEvidence: undefined });
  f.seed(s); s.issueWorkAdmission(owner, f.admission);
  f.setEvidence("queued");
  assert.throws(() => s.bindWorkAdmission(owner, f.bind), /DENIED/);
});
test("v1 state requires explicit additive migration and preserves prior identity/objective", t => {
  const f = fixture(t);
  let s = f.open(true);
  f.seed(s);
  s.close();
  // Exact v1 schema is the v2 schema without the additive work tables.
  const db = new DatabaseSync(f.file);
  db.exec(`DROP TABLE department_reviews; DROP TABLE department_proposals; DROP TABLE development_reviews; DROP TABLE development_proposals;
    DROP TABLE council_message_reviews; DROP TABLE council_messages; DROP TABLE objective_resolutions; DROP TABLE council_objectives;
    DROP TABLE council_closures; DROP TABLE council_reviews; DROP TABLE council_members; DROP TABLE council_goals;
    DROP TABLE work_holds; DROP TABLE work_abandonments; DROP TABLE work_result_confirmations; DROP TABLE work_results;
    DROP TABLE work_revocations; DROP TABLE work_bindings; DROP TABLE work_admissions; PRAGMA user_version=1`);
  db.close();
  const before = readFileSync(f.file);
  assert.throws(() => f.open(), /explicit migration required/);
  assert.deepEqual(readFileSync(f.file), before);
  s = f.open(false, { migrate: true });
  assert.equal(s.getIdentity(owner, production).stableId, production);
  assert.equal(s.readObjective(owner, "obj1").status, "approved");
  assert.equal(s.issueWorkAdmission(owner, f.admission).executionAuthorized, false);
});
