import assert from "node:assert/strict";
import { permitsObservatoryCapability as permits } from "./capabilities.mjs";

const owner = {id: "operator", kind: "owner"};
const device = {id: "operator", kind: "device"};
const agent = {id: "worker", kind: "agent"};
const grant = (identity, capability) => ({
  identityId: identity.id, identityKind: identity.kind, capability,
});

const reads = [grant(owner, "services.read"), grant(agent, "services.read")];
const writes = [grant(owner, "services.manage"), grant(device, "services.manage")];
assert.equal(permits(owner, "services.read", reads), true);
assert.equal(permits(device, "services.read", reads), false);
assert.equal(permits(owner, "logs.read", reads), false);
assert.equal(permits(agent, "services.read", reads), false);
assert.equal(permits(owner, "services.manage", writes), false);
assert.equal(permits(owner, "services.manage", writes, false), true);
assert.equal(permits(device, "services.manage", writes, false), false);
assert.equal(permits(owner, "unknown", [grant(owner, "unknown")], false), false);
console.log("8 capability assertions passed");
