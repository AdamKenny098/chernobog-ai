import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createGenesisOwnerDeviceIssuer } from "../lib/genesis/owner-device-issuer.mjs";
import { openGenesisStore } from "../lib/genesis/protected-store.mjs";
import { FOUNDING_IDENTITIES, FOUNDING_IDENTITY_IDS } from "../lib/genesis/founding-identities.mjs";

const scope = { action: "identity.seed", target: "founding-set",
  requestDigest: createHash("sha256").update(JSON.stringify(FOUNDING_IDENTITIES)).digest("hex") };
const request = (device = "owner-A", method = "POST") => new Request("http://127.0.0.1/fixture", { method, headers: { "x-fixture-device": device } });
function fixture(extra = {}) {
  const env = {
    CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED: "1",
    CHERNOBOG_UNIFICATION_OWNER_DEVICES: "owner-A,owner-B",
    CHERNOBOG_GENESIS_OWNER_DEVICES: "owner-A,owner-B", ...extra,
  };
  const issuer = createGenesisOwnerDeviceIssuer({ env, allowedActions: ["identity.seed"],
    authenticate: async req => ({ deviceId: req.headers.get("x-fixture-device") }) });
  return { env, issuer };
}
test("owner confirmation opt-in and separate allowlist deny paired devices by default", async () => {
  const disabled = fixture({ CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED: "0" });
  await assert.rejects(disabled.issuer.challenge(request(), scope), /DENIED/);
  const external = fixture({ CHERNOBOG_GENESIS_OWNER_DEVICES: "owner-B" });
  await assert.rejects(external.issuer.challenge(request(), scope), /DENIED/);
  const f = fixture();
  await assert.rejects(f.issuer.challenge(request("not-owner"), scope), /DENIED/);
  await assert.rejects(f.issuer.challenge(request("owner-A", "GET"), scope), /DENIED/);
  await assert.rejects(f.issuer.challenge(request(), { ...scope, action: "work.bind" }), /DENIED/);
  assert.throws(() => createGenesisOwnerDeviceIssuer({ allowedActions: ["work.stage-result"] }), /DENIED/);
});
test("confirmation is bound to the exact device and request; cannot replay or clone", async () => {
  const { issuer } = fixture();
  const c = await issuer.challenge(request(), scope);
  await assert.rejects(issuer.confirm(request("owner-B"), c.id, scope), /DENIED/);
  const ticket = await issuer.confirm(request(), c.id, scope);
  assert.equal(issuer.authorize(structuredClone(ticket), scope).allowed, false);
  assert.equal(issuer.authorize(ticket, scope).allowed, true);
  assert.equal(issuer.authorize(ticket, scope).allowed, false);
  await assert.rejects(issuer.confirm(request(), c.id, scope), /DENIED/);
  const altered = await issuer.challenge(request(), scope);
  await assert.rejects(issuer.confirm(request(), altered.id, { ...scope, target: "another" }), /DENIED/);
  await assert.rejects(issuer.confirm(request(), altered.id, scope), /DENIED/);
});
test("revoked and disabled owner scope cannot mint or consume outstanding decisions", async () => {
  const f = fixture();
  const c = await f.issuer.challenge(request(), scope);
  f.env.CHERNOBOG_GENESIS_OWNER_DEVICES = "";
  await assert.rejects(f.issuer.confirm(request(), c.id, scope), /DENIED/);
  f.env.CHERNOBOG_GENESIS_OWNER_DEVICES = "owner-A";
  await assert.rejects(f.issuer.confirm(request(), c.id, scope), /DENIED/);
  const c2 = await f.issuer.challenge(request(), scope);
  const ticket = await f.issuer.confirm(request(), c2.id, scope);
  f.env.CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED = "0";
  assert.equal(f.issuer.authorize(ticket, scope).allowed, false);
  f.env.CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED = "1";
  const c3 = await f.issuer.challenge(request(), scope);
  f.issuer.revokeAll();
  await assert.rejects(f.issuer.confirm(request(), c3.id, scope), /DENIED/);
});
test("real gateway authentication mechanism against local session fixture gates protected store", async t => {
  const token = "fixture_" + "A".repeat(32);
  let active = true;
  const server = createServer((req, res) => {
    if (req.url !== "/api/personal-assistance/mobile/session" ||
        req.headers.authorization !== "Bearer " + token || !active) {
      res.writeHead(401).end(); return;
    }
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
      ok: true, device: { deviceId: "owner-A", status: "active", revokedAt: null },
    }));
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const env = { CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED: "1", CHERNOBOG_GENESIS_OWNER_DEVICES: "owner-A",
    CHERNOBOG_UNIFICATION_OWNER_DEVICES: "owner-A", CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN: "http://127.0.0.1:" + server.address().port };
  const issuer = createGenesisOwnerDeviceIssuer({ env, allowedActions: ["identity.seed"] });
  const dir = mkdtempSync(path.join(tmpdir(), "genesis-owner-device-"));
  const store = openGenesisStore({ file: path.join(dir, "protected.sqlite"), create: true, authorize: issuer.authorize });
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  const actual = () => new Request("http://127.0.0.1/fixture", { method: "POST", headers: { Authorization: "Bearer " + token } });
  await assert.rejects(issuer.challenge(request(), scope), /DENIED/);
  const revoked = await issuer.challenge(actual(), scope);
  active = false;
  await assert.rejects(issuer.confirm(actual(), revoked.id, scope), /DENIED/);
  active = true;
  await assert.rejects(issuer.confirm(actual(), revoked.id, scope), /DENIED/);
  const c = await issuer.challenge(actual(), scope);
  const ticket = await issuer.confirm(actual(), c.id, scope);
  assert.deepEqual(store.seed(ticket), FOUNDING_IDENTITY_IDS);
  assert.throws(() => store.seed(ticket), /DENIED/);
});
