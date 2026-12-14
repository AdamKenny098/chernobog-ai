import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { handleGateway } from "../lib/unification/gateway.mjs";

test("the gateway honors existing Android pairing and device revocation", async t => {
  const temp = await mkdtemp(join(tmpdir(), "chernobog-pairing-"));
  await mkdir(join(temp, "data"));
  const oldData = process.env.CHERNOBOG_DATA_DIR;
  process.env.CHERNOBOG_DATA_DIR = join(temp, "data");
  const { closePersonalAssistancePersistence } = await import("../packages/personal-assistance/src/persistence");
  t.after(async () => {
    closePersonalAssistancePersistence();
    if (oldData === undefined) delete process.env.CHERNOBOG_DATA_DIR;
    else process.env.CHERNOBOG_DATA_DIR = oldData;
    await rm(temp, { recursive: true, force: true });
  });
  const pairing = await import("../packages/personal-assistance/src/mobile/store");
  const { authenticatePersonalAssistanceMobileRequest } = await import("../packages/personal-assistance/src/mobile/auth");
  const { pairingCode } = pairing.createPersonalAssistanceMobileEnrollment();
  const { device, token } = pairing.enrollPersonalAssistanceMobileDevice({
    pairingCode, installationId: randomUUID(), displayName: "Staging phone",
  });
  const request = () => handleGateway(
    new Request("https://gateway.invalid", { headers: { authorization: "Bearer " + token } }),
    ["ready"], authenticatePersonalAssistanceMobileRequest,
    { ...process.env, NODE_ENV: "test", CHERNOBOG_UNIFICATION_OWNER_DEVICES: device.deviceId },
  );
  assert.equal((await request()).status, 200);
  pairing.revokePersonalAssistanceMobileDevice(device.deviceId);
  assert.equal((await request()).status, 401);
});
