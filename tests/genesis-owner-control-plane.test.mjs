import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openGenesisOwnerControlPlane } from "../lib/genesis/owner-control-plane.mjs";
import { FOUNDING_IDENTITY_IDS } from "../lib/genesis/founding-identities.mjs";

const agentId = FOUNDING_IDENTITY_IDS[0];
const request = () => new Request("http://127.0.0.1/fixture", { method: "POST" });
const seed = { kind: "seed-founders" };
const config = { kind: "set-model", agentId, revision: 1, model: "gemma3:4b" };
function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "genesis-owner-control-"));
  const file = path.join(dir, "protected.sqlite"), instances = [];
  const env = { CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED: "1",
    CHERNOBOG_GENESIS_OWNER_DEVICES: "fixture-owner", CHERNOBOG_UNIFICATION_OWNER_DEVICES: "fixture-owner" };
  const open = create => {
    const plane = openGenesisOwnerControlPlane({ file, create, env, getInstalledModels: () => ["gemma3:4b"],
      authenticate: async () => ({ deviceId: "fixture-owner" }) });
    instances.push(plane); return plane;
  };
  t.after(() => { for (const p of instances) p.close(); rmSync(dir, { recursive: true, force: true }); });
  const run = async (p, command) => {
    const c = await p.challenge(request(), command);
    assert.deepEqual(c.command, command);
    assert.equal(c.executionAuthorized, false);
    return p.confirm(request(), c.id, command);
  };
  return { file, env, open, run };
}
test("owner control plane disabled does not open or create state", t => {
  const f = fixture(t); f.env.CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED = "0";
  assert.throws(() => f.open(true), /DENIED/);
  assert.equal(existsSync(f.file), false);
});
test("typed owner confirmation seeds and configures only exact founding records", async t => {
  const f = fixture(t), p = f.open(true);
  assert.deepEqual((await f.run(p, seed)).result, FOUNDING_IDENTITY_IDS);
  const c = await p.challenge(request(), config);
  await assert.rejects(p.confirm(request(), c.id, { ...config, model: "not-installed" }), /DENIED/);
  await assert.rejects(p.confirm(request(), c.id, config), /DENIED/);
  const r = await f.run(p, config);
  assert.equal(r.result.model, "gemma3:4b");
  assert.equal(r.executionAuthorized, false);
  await assert.rejects(f.run(p, { ...config, revision: 2, model: "missing" }), /trusted local inventory/);
  await assert.rejects(f.run(p, config), /revision mismatch/);
});
test("owner hold survives reopen; exact confirmation required to release", async t => {
  const f = fixture(t); let p = f.open(true);
  await f.run(p, seed);
  const hold = { kind: "hold", agentId, reason: "Owner pauses work" };
  assert.equal((await f.run(p, hold)).result.held, true);
  const release = { kind: "release-hold", agentId, reason: "Owner reviewed" };
  const pending = await p.challenge(request(), release);
  p.close(); p = f.open(false);
  await assert.rejects(p.confirm(request(), pending.id, release), /DENIED/);
  assert.equal((await f.run(p, release)).result.held, false);
  await assert.rejects(f.run(p, release), /no active hold/);
});
test("unknown, malformed, executable or authority-bearing commands fail before challenge", async t => {
  const f = fixture(t), p = f.open(true);
  for (const command of [
    { kind: "activate", agentId }, { kind: "execute", agentId },
    { kind: "seed-founders", role: "owner" }, { ...config, role: "owner" },
    { ...config, agentId: "legacy" }, { ...config, revision: 0 },
    { get kind() { throw new Error("must not invoke"); } },
  ]) await assert.rejects(p.challenge(request(), command), /DENIED/);
  const c = await p.challenge(request(), seed);
  p.revokeOutstanding();
  await assert.rejects(p.confirm(request(), c.id, seed), /DENIED/);
});
