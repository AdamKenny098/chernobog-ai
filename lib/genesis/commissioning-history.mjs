/** Historical commissioning evidence only. No authority, mutation, or work dispatch. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { FOUNDING_IDENTITIES } from "./founding-identities.mjs";
import { parseProtectedIdentity, protectedIdentityDigest } from "./identity.mjs";
import { genesisModelTaskDigest } from "./protected-store.mjs";

const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function verifyCommissioningHistory({ db, getTask, expectedReceipts }) {
  assert.equal(typeof getTask, "function");
  assert.ok(expectedReceipts && Object.keys(expectedReceipts).length === FOUNDING_IDENTITIES.length);
  const receipts = [];
  for (const original of FOUNDING_IDENTITIES) {
    const id = original.stableId;
    assert.match(expectedReceipts[id], /^[a-f0-9]{64}$/);
    const originalIdentity = db.prepare("SELECT body,digest FROM identities WHERE agent_id=? AND revision=1").get(id);
    assert.ok(originalIdentity);
    const expectedIdentity = protectedIdentityDigest(original);
    assert.equal(protectedIdentityDigest(parseProtectedIdentity(JSON.parse(originalIdentity.body))), expectedIdentity);
    assert.equal(originalIdentity.digest, expectedIdentity);
    const originalProfile = db.prepare("SELECT model FROM profiles WHERE agent_id=? AND revision=1").get(id);
    assert.equal(originalProfile?.model, "gemma3:4b");
    const objectiveId = "commission-v1-objective-" + id;
    const admissionId = "commission-v1-admission-" + id;
    const objective = db.prepare("SELECT p.agent_id,d.disposition FROM objective_proposals p JOIN objective_decisions d ON d.proposal_id=p.id WHERE p.id=?").get(objectiveId);
    assert.equal(objective?.agent_id, id);
    assert.equal(objective.disposition, "approved");
    const row = db.prepare(`
      SELECT a.agent_id,a.objective_id,a.payload_digest,a.identity_revision,a.profile_revision,
             a.model AS admitted_model,b.task_id,r.attempt_owner,r.model AS result_model,
             r.body,r.result_digest
      FROM work_admissions a
      JOIN work_bindings b ON b.admission_id=a.id
      JOIN work_results r ON r.admission_id=a.id
      JOIN work_result_confirmations c ON c.admission_id=a.id
      WHERE a.id=?
    `).get(admissionId);
    assert.ok(row);
    assert.equal(row.agent_id,id);
    assert.equal(row.objective_id,objectiveId);
    assert.equal(row.identity_revision,1);
    assert.equal(row.profile_revision,1);
    assert.equal(row.admitted_model,"gemma3:4b");
    assert.equal(row.result_model,row.admitted_model);
    assert.ok(typeof row.body==="string" && row.body.trim()===row.body && row.body.length>0);
    assert.equal(digest({taskId:row.task_id,attemptOwner:row.attempt_owner,model:row.result_model,text:row.body,done:true}), row.result_digest);
    assert.equal(row.result_digest,expectedReceipts[id]);
    const task = await getTask(row.task_id);
    assert.equal(task?.id,row.task_id);
    assert.equal(task.assignedAgentId,id);
    assert.equal(task.status,"completed");
    assert.equal(task.execution.ownerId,row.attempt_owner);
    assert.equal(genesisModelTaskDigest(task.payload),row.payload_digest);
    receipts.push(Object.freeze({agentId:id,resultDigest:row.result_digest}));
  }
  // Later profile revisions, holds, objectives and results do not invalidate
  // historical facts. They require their own current operational checks.
  return Object.freeze(receipts);
}
