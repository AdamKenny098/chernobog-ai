import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createGenesisAuthorityAdapter } from "../lib/genesis/authority-adapter.mjs";
import { openGenesisStore } from "../lib/genesis/protected-store.mjs";
import { FOUNDING_IDENTITIES, FOUNDING_IDENTITY_IDS } from "../lib/genesis/founding-identities.mjs";

const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const id = FOUNDING_IDENTITY_IDS[0];
const request = { action: "identity.read", target: id, requestDigest: digest({ id }) };
function fixture(role = "owner", principalId = "fixture-owner", patch = {}) {
  const credential = Object.freeze({});
  const adapter = createGenesisAuthorityAdapter({ verifyGrant: (context, scope) =>
    context === credential ? { ...scope, allowed: true, role, principalId, expiresAt: Date.now() + 10_000, ...patch } : null,
  });
  return { adapter, credential };
}

test("no verifier and fabricated approval or credentials cannot issue a ticket", () => {
  assert.throws(() => createGenesisAuthorityAdapter().issue({ approved: true }, request), /DENIED/);
  const { adapter } = fixture();
  for (const context of [{ role: "owner", allowed: true }, "yes", true, null]) {
    assert.throws(() => adapter.issue(context, request), /DENIED/);
    assert.equal(adapter.authorize(context, request).allowed, false);
  }
});

test("opaque ticket is instance-bound, exact and single-use including reads", () => {
  const { adapter, credential } = fixture();
  const ticket = adapter.issue(credential, request);
  assert.equal(adapter.authorize(structuredClone(ticket), request).allowed, false);
  assert.equal(fixture().adapter.authorize(ticket, request).allowed, false);
  assert.equal(adapter.authorize(ticket, request).allowed, true);
  assert.equal(adapter.authorize(ticket, request).allowed, false);
  for (const changed of [{ ...request, action: "model.read" }, { ...request, target: "another" }, { ...request, requestDigest: digest("changed") }]) {
    const next = adapter.issue(credential, request);
    assert.equal(adapter.authorize(next, changed).allowed, false);
    assert.equal(adapter.authorize(next, request).allowed, false);
  }
});

test("roles, scope, expiry and unknown operations fail closed", () => {
  for (const [role, principalId, patch] of [
    ["agent", id, {}], ["overseer", "fixture-overseer", {}], ["owner", "", {}],
    ["owner", "fixture-owner", { expiresAt: 1 }],
    ["owner", "fixture-owner", { expiresAt: Date.now() + 60_000 }],
    ["owner", "fixture-owner", { requestDigest: digest("different") }],
  ]) {
    const { adapter, credential } = fixture(role, principalId, patch);
    assert.throws(() => adapter.issue(credential, { action: "identity.seed", target: "founding-set", requestDigest: digest(FOUNDING_IDENTITIES) }), /DENIED/);
  }
  const f = fixture();
  assert.throws(() => f.adapter.issue(f.credential, { ...request, action: "shell.execute" }), /DENIED/);
  assert.throws(() => f.adapter.issue(f.credential, { ...request, requestDigest: "invalid" }), /DENIED/);
  const agent = fixture("agent", "not-a-founding-agent");
  assert.throws(() => agent.adapter.issue(agent.credential, request), /DENIED/);
});

test("revoked and expired tickets cannot authorize", async () => {
  const { adapter, credential } = fixture();
  let ticket = adapter.issue(credential, request);
  assert.equal(adapter.revoke(ticket), true);
  assert.equal(adapter.authorize(ticket, request).allowed, false);
  ticket = adapter.issue(credential, request);
  adapter.revokeAll();
  assert.equal(adapter.authorize(ticket, request).allowed, false);
  const short = fixture("owner", "test-owner", { expiresAt: Date.now() + 250 });
  const expiring = short.adapter.issue(short.credential, request);
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(short.adapter.authorize(expiring, request).allowed, false);
});

test("protected store accepts only a matching verified single-use ticket", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "genesis-auth-"));
  const f = fixture();
  const store = openGenesisStore({ file: path.join(dir, "genesis.sqlite"), create: true, authorize: f.adapter.authorize });
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  const seed = { action: "identity.seed", target: "founding-set", requestDigest: digest(FOUNDING_IDENTITIES) };
  assert.throws(() => store.seed({ role: "owner", allowed: true }), /DENIED/);
  const ticket = f.adapter.issue(f.credential, seed);
  assert.deepEqual(store.seed(ticket), FOUNDING_IDENTITY_IDS);
  assert.throws(() => store.seed(ticket), /DENIED/);
  const read = f.adapter.issue(f.credential, request);
  assert.equal(store.getIdentity(read, id).stableId, id);
  assert.throws(() => store.getIdentity(read, id), /DENIED/);
});
