import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { openGenesisStore, genesisModelTaskDigest } from "../lib/genesis/protected-store.mjs";
import { FOUNDING_IDENTITY_IDS } from "../lib/genesis/founding-identities.mjs";
import { verifyCommissioningHistory } from "../lib/genesis/commissioning-history.mjs";

const owner = Object.freeze({principalId:"fixture-owner",role:"owner"});
// TEST ONLY. No runtime authority uses this adapter.
const authorize = (context, scope) => ({...scope,...context,allowed:true,decisionId:randomUUID(),expiresAt:Date.now()+10000});
const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
function fixture(t) {
  const dir=mkdtempSync(path.join(tmpdir(),"genesis-history-"));
  const file=path.join(dir,"genesis.sqlite");
  const open=(create=false)=>openGenesisStore({file,create,authorize,getInstalledModels:()=>["gemma3:4b","test-model:1b"]});
  let store=open(true);
  try {
    store.seed(owner);
    for(const id of FOUNDING_IDENTITY_IDS) store.setModel(owner,{id,revision:1,model:"gemma3:4b"});
  } finally {store.close();}
  const db=new DatabaseSync(file,{allowExtension:false});
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  const tasks=new Map(), expectedReceipts={};
  const now=new Date().toISOString();
  // Synthetic history rows only, not a substitute for real runtime acceptance.
  for(const id of FOUNDING_IDENTITY_IDS) {
    const oid="commission-v1-objective-"+id, aid="commission-v1-admission-"+id, taskId="task-"+id;
    const payload={executionMode:"model-only",prompt:"Fixture proposal "+id,toolRequests:[]};
    const attemptOwner="attempt-"+id, model="gemma3:4b", text="Fixture result "+id;
    const resultDigest=digest({taskId,attemptOwner,model,text,done:true});
    db.prepare("INSERT INTO objective_proposals VALUES(?,?,?,?,?,?)").run(oid,id,"Fixture","Fixture objective","fixture",now);
    db.prepare("INSERT INTO objective_decisions VALUES(?,?,?,?,?)").run(oid,"approved","Fixture review","fixture-reviewer",now);
    db.prepare("INSERT INTO work_admissions VALUES(?,?,?,?,?,?,?,?,?,?)").run(aid,id,oid,genesisModelTaskDigest(payload),1,1,model,Date.now()+10000,"fixture",now);
    db.prepare("INSERT INTO work_bindings VALUES(?,?,?,?)").run(aid,taskId,"fixture",now);
    db.prepare("INSERT INTO work_results VALUES(?,?,?,?,?,?,?)").run(aid,attemptOwner,model,text,resultDigest,"stage-"+aid,now);
    db.prepare("INSERT INTO work_result_confirmations VALUES(?,?,?)").run(aid,"confirm-"+aid,now);
    tasks.set(taskId,{id:taskId,assignedAgentId:id,status:"completed",payload,execution:{ownerId:attemptOwner}});
    expectedReceipts[id]=resultDigest;
  }
  return {db,open,tasks,expectedReceipts,verify:()=>verifyCommissioningHistory({db,getTask:id=>tasks.get(id),expectedReceipts})};
}
test("history remains valid after a legitimate later model revision and owner hold",async t=>{
  const f=fixture(t);
  const before=await f.verify();
  const id=FOUNDING_IDENTITY_IDS[0], store=f.open();
  try {
    store.setModel(owner,{id,revision:2,model:"test-model:1b"});
    store.imposeWorkHold(owner,{agentId:id,reason:"Fixture pause"});
  } finally {store.close();}
  assert.deepEqual(await f.verify(),before);
});
test("rejects altered historical receipt body even if the stored digest is unchanged",async t=>{
  const f=fixture(t);
  f.db.prepare("UPDATE work_results SET body=? WHERE admission_id=?").run("tampered","commission-v1-admission-"+FOUNDING_IDENTITY_IDS[0]);
  await assert.rejects(f.verify());
});
test("rejects missing confirmation",async t=>{
  const f=fixture(t);
  f.db.prepare("DELETE FROM work_result_confirmations WHERE admission_id=?").run("commission-v1-admission-"+FOUNDING_IDENTITY_IDS[0]);
  await assert.rejects(f.verify());
});
test("rejects an incorrect completed task assignment or attempt",async t=>{
  const f=fixture(t);
  f.tasks.get("task-"+FOUNDING_IDENTITY_IDS[0]).execution.ownerId="wrong-attempt";
  await assert.rejects(f.verify());
});
test("rejects altered original model profile",async t=>{
  const f=fixture(t);
  const id=FOUNDING_IDENTITY_IDS[0];
  f.db.prepare("UPDATE profiles SET model=? WHERE agent_id=? AND revision=1").run("other:1b",id);
  await assert.rejects(f.verify());
});
test("rejects a replacement result even with internally consistent replacement hash",async t=>{
  const f=fixture(t);
  const id=FOUNDING_IDENTITY_IDS[0], text="different result", taskId="task-"+id, attemptOwner="attempt-"+id;
  f.db.prepare("UPDATE work_results SET body=?,result_digest=? WHERE admission_id=?").run(text,digest({taskId,attemptOwner,model:"gemma3:4b",text,done:true}),"commission-v1-admission-"+id);
  await assert.rejects(f.verify());
});
