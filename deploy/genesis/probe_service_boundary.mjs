/**
 * Opt-in disposable systemd isolation rehearsal. Never uses production identity,
 * state, credentials, network or model inference. Run only inside a dedicated
 * transient DynamicUser unit with a private RuntimeDirectory.
 */
import assert from "node:assert/strict";
import { accessSync, constants, lstatSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openGenesisOwnerControlPlane } from "../../lib/genesis/owner-control-plane.mjs";
import { createGenesisOwnerHttpHandler } from "../../lib/genesis/owner-control-http.mjs";
import { FOUNDING_IDENTITY_IDS } from "../../lib/genesis/founding-identities.mjs";
import { readlinkSync } from "node:fs";

assert.equal(process.platform, "linux");
const uid = process.getuid(), gid = process.getgid();
assert.ok(uid > 0 && gid > 0);
const legacyUid = Number(process.env.GENESIS_EXPECTED_LEGACY_UID);
const gatewayUid = Number(process.env.GENESIS_EXPECTED_GATEWAY_UID);
assert.ok(Number.isInteger(legacyUid) && legacyUid > 0 && Number.isInteger(gatewayUid) && gatewayUid > 0);
assert.notEqual(uid, legacyUid);
assert.notEqual(uid, gatewayUid);
const runtime = process.env.RUNTIME_DIRECTORY;
assert.ok(typeof runtime === "string" && /^\/run\/genesis-probe-[a-f0-9]{8}$/.test(runtime));
assert.equal(realpathSync(runtime), runtime);
const dir = lstatSync(runtime);
assert.equal(dir.isDirectory(), true);
assert.equal(dir.uid, uid);
assert.equal(dir.mode & 0o777, 0o700);
assert.equal(process.umask() & 0o077, 0o077);
const status = readFileSync("/proc/self/status", "utf8");
assert.match(status, /^NoNewPrivs:\s+1$/m);
assert.match(status, /^CapEff:\s+0+$/m);
const hostNet = process.env.GENESIS_HOST_NETNS;
assert.ok(/^net:\[\d+\]$/.test(hostNet ?? ""));
assert.notEqual(readlinkSync("/proc/self/ns/net"), hostNet);
const source = fileURLToPath(import.meta.url);
assert.equal(lstatSync(source).uid, 0);
assert.throws(() => accessSync(source, constants.W_OK), /EACCES|EROFS/);
assert.throws(() => accessSync("/home/omen", constants.R_OK), /EACCES|ENOENT|EPERM/);
console.log("PASS: distinct UID, private 0700 runtime, no capabilities, no-new-privileges, isolated network and non-writable executable source.");

const file = path.join(runtime, "protected.sqlite");
const token = "Bearer fixture_" + "Z".repeat(32);
const agentId = FOUNDING_IDENTITY_IDS[0];
const env = { CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED: "1",
  CHERNOBOG_GENESIS_OWNER_DEVICES: "fixture-owner", CHERNOBOG_UNIFICATION_OWNER_DEVICES: "fixture-owner" };
const open = create => openGenesisOwnerControlPlane({
  file, create, env, getInstalledModels: () => ["gemma3:4b"],
  authenticate: async request => request.headers.get("authorization") === token ? { deviceId: "fixture-owner" } : null,
});
let plane = open(true);
const request = (route, body, auth = token) => new Request("http://127.0.0.1/internal/genesis/owner/" + route, {
  method: "POST", headers: { Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify(body),
});
let handle = createGenesisOwnerHttpHandler({ controlPlane: plane, enabled: true });
async function run(command) {
  const challenge = await handle(request("challenge", { command }));
  assert.equal(challenge.status, 200);
  const c = (await challenge.json()).data;
  const confirmation = { challengeId: c.id, command };
  const res = await handle(request("confirm", confirmation));
  assert.equal(res.status, 200);
  const data = (await res.json()).data;
  assert.equal(data.executionAuthorized, false);
  assert.equal((await handle(request("confirm", confirmation))).status, 403);
  return data.result;
}
try {
  assert.equal((await handle(request("challenge", { command: { kind: "seed-founders" } }, "Bearer " + "X".repeat(32)))).status, 403);
  assert.deepEqual(await run({ kind: "seed-founders" }), FOUNDING_IDENTITY_IDS);
  assert.equal((await run({ kind: "set-model", agentId, revision: 1, model: "gemma3:4b" })).model, "gemma3:4b");
  assert.equal((await run({ kind: "hold", agentId, reason: "Isolation rehearsal" })).held, true);
  plane.close(); plane = open(false);
  handle = createGenesisOwnerHttpHandler({ controlPlane: plane, enabled: true });
  assert.equal((await run({ kind: "release-hold", agentId, reason: "Fixture reopen" })).held, false);
  assert.equal(lstatSync(file).uid, uid);
  assert.equal(lstatSync(file).mode & 0o077, 0);
  console.log("PASS: typed owner controls and private database under isolated service UID; hold survived close and reopen.");
  console.log("GENESIS_ISOLATION_REHEARSAL_PASSED (fixture principals; no deployment or activation)");
} finally { plane.close(); }
