import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openGenesisOwnerControlPlane } from "../lib/genesis/owner-control-plane.mjs";
import { createGenesisOwnerHttpHandler } from "../lib/genesis/owner-control-http.mjs";
import { FOUNDING_IDENTITY_IDS } from "../lib/genesis/founding-identities.mjs";
const token = "Bearer fixture_" + "A".repeat(32);
const seed = { kind: "seed-founders" };
function req(route, body, { auth = token, method = "POST", type = "application/json" } = {}) {
  return new Request("http://127.0.0.1/internal/genesis/owner/" + route, {
    method, headers: { Authorization: auth, "Content-Type": type },
    ...(method === "POST" ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
  });
}
function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "genesis-owner-http-"));
  const env = { CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED: "1",
    CHERNOBOG_GENESIS_OWNER_DEVICES: "fixture-owner", CHERNOBOG_UNIFICATION_OWNER_DEVICES: "fixture-owner" };
  const plane = openGenesisOwnerControlPlane({ file: path.join(dir, "protected.sqlite"), create: true, env,
    getInstalledModels: () => ["gemma3:4b"],
    authenticate: async request => request.headers.get("authorization") === token ? { deviceId: "fixture-owner" } : null });
  t.after(() => { plane.close(); rmSync(dir, { recursive: true, force: true }); });
  return { plane, env, handle: createGenesisOwnerHttpHandler({ controlPlane: plane, enabled: true }) };
}
test("owner endpoint default disabled; only exact POST routes supported", async t => {
  const f = fixture(t);
  const off = createGenesisOwnerHttpHandler({ controlPlane: f.plane });
  assert.equal((await off(req("challenge", { command: seed }))).status, 503);
  assert.equal((await f.handle(req("execute", { command: seed }))).status, 404);
  assert.equal((await f.handle(req("challenge?x=1", { command: seed }))).status, 400);
  assert.equal((await f.handle(req("challenge", null, { method: "GET" }))).status, 405);
});
test("bounded JSON, exact fields and real authentication checks reject invalid requests", async t => {
  const f = fixture(t);
  assert.equal((await f.handle(req("challenge", { command: seed }, { auth: "" }))).status, 401);
  assert.equal((await f.handle(req("challenge", { command: seed }, { auth: "Bearer " + "X".repeat(32) }))).status, 403);
  for (const input of ["not json", { command: seed, role: "owner" }, { command: "A".repeat(5000) }]) {
    assert.equal((await f.handle(req("challenge", input))).status, 400);
  }
  assert.equal((await f.handle(req("challenge", { command: seed }, { type: "text/plain" }))).status, 400);
  assert.equal((await f.handle(req("confirm", { challengeId: "bad", command: seed }))).status, 400);
});
test("exact owner HTTP confirmation changes protected state once, never activates", async t => {
  const f = fixture(t);
  const res = await f.handle(req("challenge", { command: seed }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const { data } = await res.json();
  assert.equal(data.executionAuthorized, false);
  assert.deepEqual(data.detail.foundingIds, FOUNDING_IDENTITY_IDS);
  const body = { challengeId: data.id, command: seed };
  const first = await f.handle(req("confirm", body));
  assert.equal(first.status, 200);
  const { data: result } = await first.json();
  assert.deepEqual(result.result, FOUNDING_IDENTITY_IDS);
  assert.equal(result.executionAuthorized, false);
  assert.equal((await f.handle(req("confirm", body))).status, 403);
});
test("owner scope revocation between challenge and confirm prevents protected mutation", async t => {
  const f = fixture(t);
  const { data } = await (await f.handle(req("challenge", { command: seed }))).json();
  f.env.CHERNOBOG_GENESIS_OWNER_DEVICES = "";
  assert.equal((await f.handle(req("confirm", { challengeId: data.id, command: seed }))).status, 403);
  f.env.CHERNOBOG_GENESIS_OWNER_DEVICES = "fixture-owner";
  assert.equal((await f.handle(req("confirm", { challengeId: data.id, command: seed }))).status, 403);
  const { data: next } = await (await f.handle(req("challenge", { command: seed }))).json();
  assert.equal((await f.handle(req("confirm", { challengeId: next.id, command: seed }))).status, 200);
});
