import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import { openGenesisOwnerControlPlane } from "../lib/genesis/owner-control-plane.mjs";
import { createGenesisOwnerUnixServer, relayGenesisOwner } from "../lib/genesis/owner-unix-transport.mjs";

test("Unix transport preserves credential, independently reauthenticates, and never authorizes execution", { skip: process.platform === "win32" }, async t => {
  const dir = mkdtempSync(join(tmpdir(), "genesis-unix-"));
  const socketPath = join(dir, "owner.sock");
  const token = "Bearer fixture_" + "A".repeat(32);
  const device = { deviceId: "fixture-owner" };
  let revoked = false, calls = 0;
  const authority = createServer((req, res) => {
    calls++;
    const valid = req.url === "/api/personal-assistance/mobile/session" && req.headers.authorization === token && !revoked;
    res.writeHead(valid ? 200 : 401, { "Content-Type": "application/json" });
    res.end(JSON.stringify(valid ? { ok: true, device: { ...device, status: "active", revokedAt: null } } : { ok: false }));
  });
  authority.listen(0, "127.0.0.1");
  await once(authority, "listening");
  const env = {
    CHERNOBOG_GENESIS_GATEWAY_ENABLED: "1", CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED: "1",
    CHERNOBOG_GENESIS_OWNER_DEVICES: device.deviceId, CHERNOBOG_UNIFICATION_OWNER_DEVICES: device.deviceId,
    CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN: "http://127.0.0.1:" + authority.address().port,
  };
  const plane = openGenesisOwnerControlPlane({ file: join(dir, "genesis.sqlite"), create: true, env, getInstalledModels: () => [] });
  const server = createGenesisOwnerUnixServer({ controlPlane: plane, enabled: true });
  server.listen(socketPath);
  await once(server, "listening");
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    authority.closeAllConnections();
    await new Promise(resolve => authority.close(resolve));
    plane.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const command = { kind: "seed-founders" };
  const relay = (route, body, auth = token, principal = device) => relayGenesisOwner(
    new Request("http://localhost/api/unification/v1/genesis/owner/" + route, {
      method: "POST", headers: { Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify(body),
    }), ["owner", route], principal, env, { socketPath });
  env.CHERNOBOG_GENESIS_GATEWAY_ENABLED = "0";
  assert.equal((await relay("challenge", { command })).status, 503);
  assert.equal(calls, 0);
  env.CHERNOBOG_GENESIS_GATEWAY_ENABLED = "1";
  assert.equal((await relay("challenge", { command }, token, { deviceId: "wrong" })).status, 403);
  assert.equal((await relay("execute", { command })).status, 404);
  assert.equal((await relay("challenge", { command: "A".repeat(5000) })).status, 400);
  assert.equal(calls, 0);
  assert.equal((await relay("challenge", { command }, "Bearer " + "X".repeat(32))).status, 403);
  assert.equal(calls, 1);
  const response = await relay("challenge", { command });
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.equal(data.executionAuthorized, false);
  revoked = true;
  assert.equal((await relay("confirm", { command, challengeId: data.id })).status, 403);
  revoked = false;
  assert.equal((await relay("confirm", { command, challengeId: data.id })).status, 403);
  const next = await (await relay("challenge", { command })).json();
  const result = await relay("confirm", { command, challengeId: next.data.id });
  assert.equal(result.status, 200);
  assert.equal((await result.json()).data.executionAuthorized, false);
  assert.equal((await relay("confirm", { command, challengeId: next.data.id })).status, 403);
});
