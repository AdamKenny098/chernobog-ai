import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { openGenesisStore } from "../lib/genesis/protected-store.mjs";
import { FOUNDING_IDENTITIES, FOUNDING_IDENTITY_IDS } from "../lib/genesis/founding-identities.mjs";

const [production, visuals, surveillance] = FOUNDING_IDENTITY_IDS;
// This adapter is TEST ONLY. A real host must authenticate opaque contexts
// rather than trusting role or identity fields supplied by a caller.
const owner = Object.freeze({ principalId: "fixture-owner", role: "owner" });
const overseer = Object.freeze({ principalId: "fixture-overseer", role: "overseer" });
const agent = principalId => ({ role: "agent", principalId });
const authorize = (context, request) => ({
  ...request, ...context, allowed: true, expiresAt: Date.now() + 1000, decisionId: randomUUID(),
});
function fixture(t, options = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "genesis-store-"));
  const file = path.join(dir, "genesis.sqlite");
  const stores = [];
  t.after(() => { for (const store of stores) store.close(); rmSync(dir, { recursive: true, force: true }); });
  const open = (create = false, extra = {}) => {
    const store = openGenesisStore({ file, create, authorize, getInstalledModels: () => ["gemma3:4b"], ...options, ...extra });
    stores.push(store);
    return store;
  };
  return { file, open };
}
test("identity, independent profiles and memory survive close and reopen for all three", t => {
  const { open } = fixture(t);
  let store = open(true);
  assert.deepEqual(store.seed(owner), FOUNDING_IDENTITY_IDS);
  for (const id of FOUNDING_IDENTITY_IDS) {
    store.setModel(owner, { id, revision: 1, model: "gemma3:4b" });
    store.appendMemory(agent(id), { id: id + "-note", agentId: id, scope: "private", body: "remember " + id, provenance: "fixture run" });
  }
  store.close();
  store = open();
  for (const identity of FOUNDING_IDENTITIES) {
    assert.deepEqual(store.getIdentity(overseer, identity.stableId), identity);
    assert.equal(store.getModel(agent(identity.stableId), identity.stableId).model, "gemma3:4b");
    assert.equal(store.readMemory(agent(identity.stableId), { agentId: identity.stableId, scope: "private" })[0].body, "remember " + identity.stableId);
  }
  assert.throws(() => store.seed(owner), /already seeded/);
});
test("default denies, and agent/Overseer cannot seed or change protected identity", t => {
  const { open } = fixture(t);
  let store = open(true, { authorize: undefined });
  assert.throws(() => store.seed(owner), /DENIED/);
  store.close();
  store = open();
  assert.throws(() => store.seed(overseer), /DENIED/);
  assert.throws(() => store.seed(agent(production)), /DENIED/);
  store.seed(owner);
  const updated = { ...FOUNDING_IDENTITIES[0], identityRevision: 2, roleLabel: "Revised role" };
  assert.throws(() => store.reviseIdentity(overseer, updated), /DENIED/);
  assert.throws(() => store.reviseIdentity(agent(production), updated), /DENIED/);
  assert.throws(() => store.getIdentity(agent(visuals), production), /DENIED/);
  assert.deepEqual(store.reviseIdentity(owner, updated), updated);
  assert.throws(() => store.reviseIdentity(owner, updated), /revision/);
  assert.throws(() => store.reviseIdentity(owner, { ...updated, identityRevision: 3, reportsTo: visuals }), /topology/);
});
test("scope isolation and explicitly supervised shared publication", t => {
  const { open } = fixture(t);
  const store = open(true);
  store.seed(owner);
  const record = { id: "p1", agentId: production, scope: "private", body: "private", provenance: "fixture" };
  store.appendMemory(agent(production), record);
  assert.throws(() => store.readMemory(agent(visuals), { agentId: production, scope: "private" }), /DENIED/);
  assert.throws(() => store.appendMemory(agent(visuals), { ...record, id: "p2" }), /DENIED/);
  const department = { ...record, id: "d1", scope: "department" };
  store.appendMemory(agent(production), department);
  assert.throws(() => store.readMemory(agent(surveillance), { agentId: production, scope: "department" }), /DENIED/);
  const shared = { ...record, id: "s1", scope: "shared", body: "approved shared note" };
  assert.throws(() => store.appendMemory(agent(production), shared), /DENIED/);
  store.appendMemory(overseer, shared);
  assert.equal(store.readMemory(agent(visuals), { agentId: production, scope: "shared" })[0].body, shared.body);
  assert.throws(() => store.appendMemory(owner, record), /UNIQUE/);
});
test("profiles require owner, exact trusted inventory and consecutive per-agent revision", t => {
  const { open } = fixture(t);
  const store = open(true);
  store.seed(owner);
  const profile = { id: production, revision: 1, model: "gemma3:4b" };
  assert.throws(() => store.setModel(agent(production), profile), /DENIED/);
  assert.throws(() => store.setModel(owner, { ...profile, model: "remote-model" }), /inventory/);
  assert.throws(() => store.setModel(owner, { ...profile, revision: 2 }), /revision/);
  store.setModel(owner, profile);
  assert.equal(store.getModel(overseer, visuals), null);
  assert.equal(store.getModel(overseer, production).revision, 1);
});
test("authorization must bind request, target, action, expiration and role", t => {
  const { open } = fixture(t);
  let override = {};
  const store = open(true, { authorize: (context, request) => ({ ...authorize(context, request), ...override }) });
  for (override of [
    { action: "wrong" }, { target: "wrong" }, { requestDigest: "wrong" }, { expiresAt: 0 }, { role: "agent" }, { allowed: false },
  ]) assert.throws(() => store.seed(owner), /DENIED/);
  override = {};
  store.seed(owner);
});
test("write decision reuse rolls back the second mutation", t => {
  const { open } = fixture(t);
  let fixed = null;
  const store = open(true, { authorize: (context, request) => ({ ...authorize(context, request), decisionId: fixed ?? randomUUID() }) });
  store.seed(owner);
  fixed = "used";
  store.setModel(owner, { id: production, revision: 1, model: "gemma3:4b" });
  assert.throws(() => store.setModel(owner, { id: visuals, revision: 1, model: "gemma3:4b" }), /UNIQUE/);
  assert.equal(store.getModel(owner, visuals), null);
});
test("foreign database refused and unchanged", t => {
  const { file, open } = fixture(t);
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE unrelated (id INTEGER)");
  db.close();
  const before = readFileSync(file);
  assert.throws(() => open(), /foreign/);
  assert.deepEqual(readFileSync(file), before);
});
test("tampered identity digest refused at reopen", t => {
  const { file, open } = fixture(t);
  const store = open(true);
  store.seed(owner);
  store.close();
  const db = new DatabaseSync(file);
  db.prepare("UPDATE identities SET digest=? WHERE agent_id=?").run("bad", production);
  db.close();
  assert.throws(() => open(), /integrity/);
});
test("durable objectives require independent review, never authorize execution", t => {
  const { open } = fixture(t);
  let store = open(true);
  store.seed(owner);
  const proposal = { id: "obj1", agentId: production, title: "Test restart", objective: "Inspect isolated restart fixture" };
  assert.throws(() => store.proposeObjective(agent(visuals), proposal), /DENIED/);
  assert.deepEqual(store.proposeObjective(agent(production), proposal),
    { id: "obj1", status: "pending", executionAuthorized: false });
  assert.throws(() => store.readObjective(agent(visuals), "obj1"), /DENIED/);
  const approval = { id: "obj1", disposition: "approved", reason: "Approved as objective only" };
  assert.throws(() => store.decideObjective(agent(production), approval), /DENIED/);
  assert.deepEqual(store.decideObjective(overseer, approval),
    { id: "obj1", status: "approved", executionAuthorized: false });
  assert.throws(() => store.decideObjective(owner, approval), /already reviewed/);
  store.close();
  store = open();
  const row = store.readObjective(agent(production), "obj1");
  assert.equal(row.status, "approved");
  assert.equal(row.executionAuthorized, false);
  assert.equal(row.objective, proposal.objective);
});
