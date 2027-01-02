/** One-shot, operator-approved staging commissioning. No production service or general grant API. */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { lstatSync, realpathSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openGenesisStore, genesisModelTaskDigest } from "../../lib/genesis/protected-store.mjs";
import { createGenesisAuthorityAdapter } from "../../lib/genesis/authority-adapter.mjs";
import { createGenesisModelInventory } from "../../lib/genesis/model-inventory.mjs";
import { FOUNDING_IDENTITY_IDS as ids } from "../../lib/genesis/founding-identities.mjs";
import { acquireRuntimeWriter } from "../../../village/runtime/genesis-staging/private-runtime-state.mjs";
import { createDurableTaskQueue } from "../../../village/runtime/genesis-staging/task-queue.mjs";
import { createAgentLifecycleStore } from "../../../village/runtime/genesis-staging/agent-lifecycle.mjs";
import { createControlledTaskRunner } from "../../../village/runtime/genesis-staging/controlled-task-runner.mjs";
import { createOllamaProvider } from "../../../village/runtime/genesis-staging/ollama-model-adapter.mjs";

const mode = process.argv[2];
assert.ok(process.argv.length === 3 && ["--run", "--verify"].includes(mode));
assert.ok(process.platform === "linux" && process.getuid() !== 0 && process.umask() === 0o077);
assert.equal(process.env.GENESIS_COMMISSIONING_APPROVED, "1");
const configured = process.env.STATE_DIRECTORY;
const permanent = configured === "/var/lib/chernobog-genesis";
if (permanent) assert.ok(mode === "--verify" && process.env.GENESIS_RESIDENT_VERIFY === "1");
else assert.match(configured ?? "", /^\/var\/lib\/genesis-stage-[a-f0-9]{8}$/);
const directory = realpathSync(configured);
assert.ok(directory === configured || directory === path.join("/var/lib/private", path.basename(configured)));
const stat = lstatSync(directory);
assert.ok(stat.isDirectory() && stat.uid === process.getuid() && (stat.mode & 0o777) === 0o700);
const file = path.join(directory, "genesis.sqlite");
const runtimeDir = path.join(directory, "commissioning-runtime");
const model = "gemma3:4b";
const objectives = Object.freeze({
  "genesis-production": "Propose one improvement to the software-agent template and registration process.",
  "genesis-visuals": "Propose one interface improvement preserving the isometric pixel-art Village style.",
  "genesis-surveillance": "Propose one improvement to software-agent monitoring and diagnostics."
});
const instruction = "Return three short bullets: Proposal, Evidence needed, Authority limit. Do not invent existing observations, faults, or completed work. No implementation or tools are allowed.";
const objectiveId = id => "commission-v1-objective-" + id;
const admissionId = id => "commission-v1-admission-" + id;
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const inventory = createGenesisModelInventory({ enabled: mode === "--run" });
const provider = createOllamaProvider({ id: "genesis-commissioning", url: "http://127.0.0.1:11434", model, required: true });
// This principal is the deterministic, operator-approved commissioning policy,
// NOT the existing Overseer chat process. It may not seed/revise identity or
// alter models. The adapter and grants are private; no network input exists.
const grants = new WeakMap();
const adapter = createGenesisAuthorityAdapter({ verifyGrant: (key, scope) => {
  const grant = grants.get(key);
  grants.delete(key);
  return grant && grant.action === scope.action && grant.target === scope.target &&
    grant.requestDigest === scope.requestDigest ? grant : null;
} });
const actions = new Set(["identity.read","model.read","objective.propose","objective.review",
  "planning.compose","work.admit","work.bind","work.check","work.stage-result","work.confirm-result","work.read-result"]);
function ticket(action, target, request, agent = null) {
  assert.ok(actions.has(action));
  assert.ok(ids.includes(target) || ids.some(id => [objectiveId(id), admissionId(id)].includes(target)));
  if (mode === "--verify") assert.ok(["identity.read","model.read","work.read-result"].includes(action));
  if (agent !== null) assert.ok(ids.includes(agent) && ["identity.read","model.read","work.read-result"].includes(action));
  const scope = { action, target, requestDigest: digest(request) };
  const key = Object.freeze({});
  grants.set(key, { ...scope, allowed: true, role: agent ? "agent" : "overseer",
    principalId: agent ?? "genesis-commissioning-operator-policy", expiresAt: Date.now() + 10000 });
  return adapter.issue(key, scope);
}
let evidence = null;
const store = openGenesisStore({ file, create: false, migrate: false,
  authorize: adapter.authorize, getInstalledModels: inventory.getInstalledModels,
  verifyRuntimeEvidence: request => {
    const row = evidence;
    evidence = null;
    return row && Object.entries(request).every(([key, value]) => row[key] === value) ? row : null;
  } });
let writer;
try {
  for (const id of ids) {
    const identity = store.getIdentity(ticket("identity.read",id,{id},id),id);
    const profile = store.getModel(ticket("model.read",id,{id},id),id);
    assert.equal(identity.stableId,id); assert.equal(identity.reportsTo,"overseer");
    assert.equal(profile.model,model); assert.equal(profile.revision,1);
  }
  const db = new DatabaseSync(file,{readOnly:true,allowExtension:false});
  try {
    const count = table => db.prepare("SELECT count(*) AS n FROM " + table).get().n;
    assert.equal(count("identities"),3); assert.equal(count("profiles"),3);
    assert.equal(count("work_holds"),0);
    if (mode === "--run") {
      assert.equal(count("audit"),4);
      assert.equal(count("objective_proposals"),0);
      assert.equal(count("work_admissions"),0);
    } else {
      assert.equal(count("objective_proposals"),3);
      assert.equal(count("work_result_confirmations"),3);
    }
  } finally { db.close(); }
  if (mode === "--run") mkdirSync(runtimeDir,{mode:0o700}); // refuse partial/repeated commissioning
  writer = await acquireRuntimeWriter(runtimeDir);
  const queue = createDurableTaskQueue({statePath:writer.taskStatePath});
  const lifecycle = createAgentLifecycleStore({statePath:writer.lifecycleStatePath});
  await queue.initialize(); await lifecycle.initialize();
  const taskAdmissions = new Map(), stagedDigests = new Map();
  async function freshModel() {
    assert.ok((await inventory.refresh()).includes(model), "commissioning model unavailable");
  }
  async function observe(taskId, resultDigest) {
    const row = await queue.getTask(taskId);
    assert.ok(row && taskAdmissions.get(taskId) === admissionId(row.assignedAgentId));
    evidence = {verified:true, observedAt:Date.now(), evidenceId:randomUUID(),
      admissionId:taskAdmissions.get(taskId),taskId,agentId:row.assignedAgentId,
      payloadDigest:genesisModelTaskDigest(row.payload),taskState:row.status,
      ...(row.execution.ownerId ? {attemptOwner:row.execution.ownerId} : {}),
      ...(row.execution.leaseExpiresAt ? {leaseExpiresAt:Date.parse(row.execution.leaseExpiresAt)} : {}),
      ...(resultDigest ? {resultDigest} : {})};
  }
  if (mode === "--run") {
    const runner = createControlledTaskRunner({
      queue,lifecycle,enabled:true,
      prepareTask:async () => ({ready:true}),
      beforeExecute:async ({task,ownerId}) => {
        await freshModel(); await observe(task.id);
        const id=taskAdmissions.get(task.id), req={id,taskId:task.id,payloadDigest:genesisModelTaskDigest(task.payload),attemptOwner:ownerId};
        return store.checkWorkAdmission(ticket("work.check",id,req),{id,taskId:task.id,payload:task.payload,attemptOwner:ownerId});
      },
      executeTask:async ({agentId,task}) => {
        assert.ok(ids.includes(agentId) && taskAdmissions.get(task.id)===admissionId(agentId));
        assert.equal(task.payload.executionMode,"model-only");
        assert.deepEqual(task.payload.toolRequests,[]);
        const execution = await provider.generate({model,prompt:task.payload.prompt,temperature:0.15,numPredict:256,timeoutMs:120000,keepAlive:"5m"});
        // Canonical outer whitespace only, before digesting the durable receipt.
        return {...execution,text:execution.text.trim()};
      },
      reviewTask:async ({execution}) => ({accepted:execution.done===true && execution.doneReason==="stop" &&
        execution.model===model && typeof execution.text==="string" && execution.text.trim()===execution.text &&
        execution.text.length>0 && execution.text.length<=8192}),
      stageReviewedResult:async ({task,ownerId,execution}) => {
        await freshModel();
        const id=taskAdmissions.get(task.id), body={taskId:task.id,attemptOwner:ownerId,model:execution.model,text:execution.text,done:execution.done};
        const resultDigest=digest(body);
        await observe(task.id,resultDigest);
        const req={id,taskId:task.id,attemptOwner:ownerId,model:execution.model,resultDigest};
        const row=store.stageWorkResult(ticket("work.stage-result",id,req),{id,...body});
        stagedDigests.set(task.id,row.resultDigest);
        return {id:row.id,digest:row.resultDigest,state:row.resultState};
      },
      confirmReviewedResult:async ({task,ownerId,receipt}) => {
        assert.equal(receipt.id,taskAdmissions.get(task.id)); assert.equal(receipt.digest,stagedDigests.get(task.id));
        await observe(task.id,receipt.digest);
        const req={id:receipt.id,taskId:task.id,attemptOwner:ownerId,resultDigest:receipt.digest};
        const row=store.confirmWorkResult(ticket("work.confirm-result",receipt.id,req),req);
        return {id:row.id,digest:row.resultDigest,state:row.resultState};
      }
    });
    for (const agentId of ids) {
      await freshModel();
      const id=objectiveId(agentId), proposal={id,agentId,title:"Commissioning department proposal",objective:objectives[agentId]};
      store.proposeObjective(ticket("objective.propose",agentId,proposal),proposal);
      const review={id,disposition:"approved",reason:"Operator-approved fixed model-only commissioning plan"};
      store.decideObjective(ticket("objective.review",id,review),review);
      const plan={agentId,objectiveId:id,instruction};
      const composed=store.buildPlanningPayload(ticket("planning.compose",agentId,plan),plan);
      assert.equal(composed.model,model);
      const admission={id:admissionId(agentId),agentId,objectiveId:id,payloadDigest:composed.payloadDigest,expiresAt:Date.now()+600000};
      store.issueWorkAdmission(ticket("work.admit",agentId,admission),{...admission,payload:composed.payload});
      const task=await queue.enqueue({title:"Commissioning departmental proposal",requester:"genesis-commissioning-operator-policy",assignedAgentId:agentId,payload:composed.payload});
      taskAdmissions.set(task.id,admission.id);
      await freshModel(); await observe(task.id);
      const binding={id:admission.id,taskId:task.id,payloadDigest:genesisModelTaskDigest(task.payload)};
      store.bindWorkAdmission(ticket("work.bind",admission.id,binding),{id:admission.id,taskId:task.id,payload:task.payload});
      const result=await runner.runNext(agentId);
      assert.equal(result.resultReceipt?.state,"confirmed");
      console.log("GENESIS_COMMISSIONING_RECEIPT",agentId);
    }
    console.log("GENESIS_COMMISSIONING_RUN_PASSED");
  } else {
    for (const agentId of ids) {
      const id=admissionId(agentId);
      const row=store.readWorkResult(ticket("work.read-result",id,{id},agentId),id);
      assert.equal(row.agentId,agentId); assert.equal(row.resultState,"confirmed");
      assert.ok(row.text.trim().length>0);
      assert.equal((await queue.getTask(row.taskId)).status,"completed");
      const other=ids.find(x=>x!==agentId);
      assert.throws(()=>store.readWorkResult(ticket("work.read-result",id,{id},other),id));
      console.log("GENESIS_COMMISSIONING_REOPEN",agentId,"confirmed",row.resultDigest);
    }
    console.log("GENESIS_COMMISSIONING_REOPEN_PASSED (no inference or replay)");
  }
} finally {
  adapter.revokeAll(); store.close(); if(writer) await writer.release();
}
